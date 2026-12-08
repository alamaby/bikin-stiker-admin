import { redirect } from "next/navigation";
import AdminShell from "@/layout/AdminShell";
import { isAdminEmail } from "@/env";
import { createClient } from "@/lib/supabase/server";
import { getHeaderNotifications } from "@/lib/header-notifications";

export default async function AdminGroupLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect(`/${locale}/login`);
  }

  if (!isAdminEmail(user.email)) {
    redirect(`/${locale}/unauthorized`);
  }

  const notifications = await getHeaderNotifications(locale);

  return (
    <AdminShell locale={locale} userEmail={user.email ?? null} notifications={notifications}>
      {children}
    </AdminShell>
  );
}
