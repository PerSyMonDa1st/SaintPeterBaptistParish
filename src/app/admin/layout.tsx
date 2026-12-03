import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminSessionProvider } from "@/components/admin/admin-session-context";
import { AdminNav } from "@/components/layout/admin-nav";
import { AdminSignOutButton } from "@/components/layout/admin-sign-out-button";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { getRoleCapabilities } from "@/lib/auth/rbac";
import { getCurrentStaffUser } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

function formatRoleLabel(role: string): string {
  return role
    .toLowerCase()
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentStaffUser();
  const env = getEnv();

  const nodePillClass =
    env.NODE_ORIGIN === "local"
      ? "border-brass/30 bg-brass-wash text-brass-deep"
      : "border-olive/25 bg-olive-wash text-olive";

  const nodeLabel = env.NODE_ORIGIN === "local" ? "Local Office Node" : "Cloud Node";

  if (!user) {
    const pathname = (await headers()).get("x-pathname") ?? "";
    if (pathname && pathname !== "/admin/login") {
      redirect("/admin/login");
    }
    return (
      <div className="min-h-screen bg-limestone text-ink">
        <header className="border-b border-chiseled bg-paper">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
            <Link href="/" className="flex min-w-0 items-center gap-2.5 text-umber">
              <ParishEmblem className="h-7 w-7 shrink-0" />
              <span className="truncate font-serif text-base font-medium text-ink sm:text-lg">
                {env.PARISH_NAME}
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-2 text-xs sm:gap-3">
              <span className={`whitespace-nowrap rounded-full border px-2.5 py-1 font-medium sm:px-3 ${nodePillClass}`}>
                {nodeLabel}
              </span>
              <Link
                href="/"
                className="hidden whitespace-nowrap rounded-full border border-chiseled bg-paper px-4 py-1.5 font-semibold text-umber transition-colors hover:bg-travertine sm:inline-flex"
              >
                Public Site
              </Link>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-limestone text-ink lg:flex">
      <aside className="border-b border-chiseled bg-travertine p-5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:shrink-0 lg:flex-col lg:justify-between lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-2 lg:block">
            <Link href="/admin" className="flex items-center gap-3 text-umber">
              <ParishEmblem className="h-8 w-8 shrink-0" />
              <div className="min-w-0">
                <div className="font-serif text-base font-medium leading-tight text-ink">
                  {env.PARISH_NAME}
                </div>
                <div className="mt-0.5 text-xs text-muted-stone">Staff Portal</div>
              </div>
            </Link>
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium lg:mt-3 ${nodePillClass}`}
            >
              {nodeLabel}
            </span>
          </div>

          <AdminNav capabilities={getRoleCapabilities(user.role)} />
        </div>

        <div className="hidden border-t border-chiseled pt-4 text-xs text-muted-stone lg:block">
          <div className="font-medium text-ink">{env.NODE_ID}</div>
          <div className="mt-0.5">Old Moriones, Ocampo (PHT)</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-chiseled bg-paper">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-semibold text-ink">{user.fullName}</span>
              <span className="rounded-full border border-chiseled bg-limestone px-3 py-1 font-medium text-muted-stone">
                {formatRoleLabel(user.role)}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-xs">
              <Link
                href="/"
                className="whitespace-nowrap rounded-full border border-chiseled bg-paper px-4 py-1.5 font-semibold text-umber transition-colors hover:bg-travertine"
              >
                Public Site
              </Link>
              <AdminSignOutButton />
            </div>
          </div>
        </header>

        <AdminSessionProvider
          user={{
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            ministryId: user.ministryId,
          }}
        >
          <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8">{children}</main>
        </AdminSessionProvider>
      </div>
    </div>
  );
}
