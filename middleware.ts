import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { locales, defaultLocale } from "@/i18n/config";
import { isAllowedAdminEmail } from "@/lib/auth-helpers";

const STATIC_ASSET_RE = /\.(?:ico|png|jpg|jpeg|gif|webp|svg|css|js|map|txt|xml|woff2?)$/i;

function redirectWithCookies(targetUrl: URL, sourceResponse: NextResponse): NextResponse {
  const res = NextResponse.redirect(targetUrl);
  if (sourceResponse.cookies?.getAll) {
    for (const cookie of sourceResponse.cookies.getAll()) {
      res.cookies.set(cookie);
    }
  }
  return res;
}

function getLocaleFromRequest(request: NextRequest): string {
  const pathnameLocale = request.nextUrl.pathname.split("/")[1];
  if (locales.includes(pathnameLocale as (typeof locales)[number])) return pathnameLocale;
  const accept = request.headers.get("accept-language") ?? "";
  if (accept.toLowerCase().includes("en")) return "en";
  return defaultLocale;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Skip static assets
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/supabase") ||
    STATIC_ASSET_RE.test(pathname)
  ) {
    return NextResponse.next();
  }

  // Locale handling – redirect if missing locale prefix
  const hasLocale = locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (!hasLocale && pathname !== "/") {
    const locale = getLocaleFromRequest(request);
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}${pathname}`;
    return NextResponse.redirect(url);
  }
  if (pathname === "/") {
    const locale = getLocaleFromRequest(request);
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}`;
    return NextResponse.redirect(url);
  }

  // Auth gate for admin routes – allow /[locale]/login and /[locale]/unauthorized
  const segments = pathname.split("/");
  const locale = segments[1];
  const isLogin = pathname === `/${locale}/login`;
  const isUnauthorized = pathname === `/${locale}/unauthorized`;

  // Single Supabase round-trip: update session and retrieve authenticated user
  const { response, user } = await updateSession(request);

  if (isLogin || isUnauthorized) return response;

  // Check auth for all other /[locale]/* routes
  if (hasLocale) {
    if (!user) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = `/${locale}/login`;
      loginUrl.search = "";
      loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
      return redirectWithCookies(loginUrl, response);
    }
    if (!isAllowedAdminEmail(user.email, process.env.ADMIN_EMAILS)) {
      const url2 = request.nextUrl.clone();
      url2.pathname = `/${locale}/unauthorized`;
      url2.search = "";
      return redirectWithCookies(url2, response);
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
