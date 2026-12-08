import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  parseStickerParams,
  buildStickersUrl,
  resolveStickerStoragePath,
  formatDurationMs,
  ratingLabel,
  countActiveFilters,
  hasActiveFilters,
  applyStickerFilters,
  type StickerFilterableQuery,
} from "@/lib/stickers";

describe("parseStickerParams", () => {
  it("returns defaults for empty params", () => {
    const result = parseStickerParams({});
    expect(result).toEqual({
      q: "",
      status: "all",
      provider: "all",
      model: "all",
      rating: "all",
      flagged: "all",
      date_from: "",
      date_to: "",
      sort: "created_at",
      order: "desc",
      page: 1,
    });
  });

  it("parses valid sort/order/page", () => {
    const result = parseStickerParams({ sort: "cost", order: "asc", page: "3" });
    expect(result.sort).toBe("cost");
    expect(result.order).toBe("asc");
    expect(result.page).toBe(3);
  });

  it("falls back sort and page on unknown/negative values", () => {
    const result = parseStickerParams({ sort: "hacked", page: "-2" });
    expect(result.sort).toBe("created_at");
    expect(result.page).toBe(1);
  });
});

describe("buildStickersUrl + resolveStickerStoragePath", () => {
  it("omits 'all' and empty values, preserves non-default keys", () => {
    const url = buildStickersUrl("id", { q: "cat", status: "all", page: 2 });
    expect(url).toBe("/id/stickers?q=cat&page=2");
  });

  it("resolves image_png_path priority over image_url", () => {
    const result = resolveStickerStoragePath({ image_png_path: "u1/a.png", image_url: "u1/a.webp" });
    expect(result).toEqual({ path: "u1/a.png", isAbsoluteUrl: false });
  });

  it("returns absolute URL unchanged when png_path is null", () => {
    const result = resolveStickerStoragePath({ image_png_path: null, image_url: "https://x/y.png" });
    expect(result).toEqual({ path: "https://x/y.png", isAbsoluteUrl: true });
  });

  it("strips 'stickers/' prefix from bucket paths", () => {
    const result = resolveStickerStoragePath({ image_png_path: null, image_url: "stickers/u1/a.png" });
    expect(result).toEqual({ path: "u1/a.png", isAbsoluteUrl: false });
  });

  it("returns null path for null inputs", () => {
    const result = resolveStickerStoragePath({ image_png_path: null, image_url: null });
    expect(result.path).toBeNull();
  });
});

describe("formatDurationMs + ratingLabel", () => {
  it("formats ms correctly for null/short/long", () => {
    expect(formatDurationMs(null)).toBe("—");
    expect(formatDurationMs(500)).toBe("500 ms");
    expect(formatDurationMs(16747)).toBe("16.7 s");
  });

  it("labels ratings correctly", () => {
    expect(ratingLabel(1)).toBe("up");
    expect(ratingLabel(-1)).toBe("down");
    expect(ratingLabel(null)).toBe("unrated");
  });
});

describe("countActiveFilters + hasActiveFilters", () => {
  const empty = { q: "", status: "all", provider: "all", model: "all", rating: "all", flagged: "all", date_from: "", date_to: "" };

  it("returns 0 for all defaults", () => {
    expect(countActiveFilters(empty)).toBe(0);
  });

  it("counts q and status as 2 active", () => {
    expect(countActiveFilters({ ...empty, q: "cat", status: "success" })).toBe(2);
  });

  it("does not count model when value is 'all'", () => {
    expect(countActiveFilters({ ...empty, model: "all" })).toBe(0);
  });

  it("returns true/false for hasActiveFilters", () => {
    expect(hasActiveFilters(empty)).toBe(false);
    expect(hasActiveFilters({ ...empty, q: "x" })).toBe(true);
  });
});

describe("applyStickerFilters", () => {
  function createStrictMockClient() {
    const filterCalls: Array<{ column: string; operator: string; value: unknown }> = [];
    const orCalls: string[] = [];

    const filterBuilder: StickerFilterableQuery = {
      filter(column: string, operator: string, value: unknown) {
        filterCalls.push({ column, operator, value });
        return filterBuilder;
      },
      or(filters: string) {
        orCalls.push(filters);
        return filterBuilder;
      },
    };

    const client = {
      from(table: string) {
        void table;
        // Strictly expose ONLY select(), mirroring PostgrestQueryBuilder
        return {
          select(columns: string) {
            void columns;
            return filterBuilder;
          },
        };
      },
    };

    return { client, filterCalls, orCalls };
  }

  it("applies all active filters after select() with flagged=flagged", () => {
    const { client, filterCalls, orCalls } = createStrictMockClient();
    const filters = parseStickerParams({
      status: "success",
      provider: "openai",
      model: "gpt-image-1",
      flagged: "flagged",
      date_from: "2026-01-10",
      date_to: "2026-01-15",
      q: "cute cat",
    });

    applyStickerFilters(client.from("sticker_generations").select("*"), filters);

    expect(filterCalls).toEqual([
      { column: "status", operator: "eq", value: "success" },
      { column: "provider_name", operator: "eq", value: "openai" },
      { column: "model_name", operator: "eq", value: "gpt-image-1" },
      { column: "is_flagged", operator: "eq", value: true },
      { column: "created_at", operator: "gte", value: new Date("2026-01-10").toISOString() },
      {
        column: "created_at",
        operator: "lt",
        value: (() => {
          const d = new Date("2026-01-15");
          d.setDate(d.getDate() + 1);
          return d.toISOString();
        })(),
      },
    ]);
    expect(orCalls).toEqual([
      "user_prompt.ilike.%cute cat%,final_prompt.ilike.%cute cat%,preset_name.ilike.%cute cat%,provider_name.ilike.%cute cat%,model_name.ilike.%cute cat%",
    ]);
  });

  it("applies is_flagged=false when flagged=clean", () => {
    const { client, filterCalls } = createStrictMockClient();
    const filters = parseStickerParams({ flagged: "clean" });

    applyStickerFilters(client.from("sticker_generations").select("*"), filters);

    expect(filterCalls).toEqual([{ column: "is_flagged", operator: "eq", value: false }]);
  });

  it("invokes zero filter/or calls for default filters", () => {
    const { client, filterCalls, orCalls } = createStrictMockClient();
    const filters = parseStickerParams({});

    applyStickerFilters(client.from("sticker_generations").select("*"), filters);

    expect(filterCalls).toEqual([]);
    expect(orCalls).toEqual([]);
  });

  it("skips invalid date_from and date_to without throwing", () => {
    const { client, filterCalls, orCalls } = createStrictMockClient();
    const filters = parseStickerParams({ date_from: "not-a-date", date_to: "invalid-date" });

    expect(() => applyStickerFilters(client.from("sticker_generations").select("*"), filters)).not.toThrow();
    expect(filterCalls).toEqual([]);
    expect(orCalls).toEqual([]);
  });

  it("strips PostgREST delimiters and LIKE wildcards from q, and skips .or() if nothing remains", () => {
    const { client, orCalls } = createStrictMockClient();
    applyStickerFilters(
      client.from("sticker_generations").select("*"),
      parseStickerParams({ q: "cat,is_flagged.eq.true(%_*\\)" }),
    );
    expect(orCalls).toEqual([
      "user_prompt.ilike.%catisflagged.eq.true%,final_prompt.ilike.%catisflagged.eq.true%,preset_name.ilike.%catisflagged.eq.true%,provider_name.ilike.%catisflagged.eq.true%,model_name.ilike.%catisflagged.eq.true%",
    ]);

    const { client: client2, orCalls: orCalls2 } = createStrictMockClient();
    applyStickerFilters(
      client2.from("sticker_generations").select("*"),
      parseStickerParams({ q: ",()\\*%_" }),
    );
    expect(orCalls2).toEqual([]);
  });

  it("works at runtime with real @supabase/supabase-js PostgrestFilterBuilder", () => {
    const supabase = createClient("https://dummy-ref.supabase.co", "dummy-key", {
      auth: { persistSession: false },
    });
    const activeFilters = parseStickerParams({
      status: "failed",
      provider: "replicate",
      flagged: "flagged",
      q: "rocket",
    });

    const query = applyStickerFilters(
      supabase.from("sticker_generations").select("id", { count: "exact", head: true }),
      activeFilters,
    );

    const searchParams = (query as unknown as { url: URL }).url.searchParams;
    expect(searchParams.get("status")).toBe("eq.failed");
    expect(searchParams.get("provider_name")).toBe("eq.replicate");
    expect(searchParams.get("is_flagged")).toBe("eq.true");
    expect(searchParams.get("or")).toContain("user_prompt.ilike.%rocket%");
  });
});
