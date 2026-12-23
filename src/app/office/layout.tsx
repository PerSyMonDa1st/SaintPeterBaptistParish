import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DocumentShell } from "@/components/layout/document-shell";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { OfficeShell } from "@/components/office/office-shell";
import { getEnv } from "@/lib/env";
import { queryRows } from "@/lib/office/db";
import { getCurrentOfficeUser } from "@/lib/office/session";
import { getRoleHomePath } from "@/lib/office/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Local Office Portal — San Pedro Bautista Parish",
  robots: { index: false, follow: false },
};

export default async function OfficeLayout({ children }: { children: React.ReactNode }) {
  const env = getEnv();

  if (!env.PARISHDB_URL) {
    return (
      <DocumentShell lang="en">
        <div className="min-h-screen bg-limestone text-ink">
          <header className="border-b border-chiseled bg-paper">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
              <Link href="/" className="flex min-w-0 items-center gap-2.5 text-umber">
                <ParishEmblem priority className="h-9 w-9 shrink-0" />
                <span className="truncate font-serif text-base font-medium text-ink sm:text-lg">
                  {env.PARISH_NAME}
                </span>
              </Link>
              <span className="rounded-full border border-olive/25 bg-olive-wash px-3 py-1 text-xs font-medium text-olive">
                Cloud Node
              </span>
            </div>
          </header>
          <main className="mx-auto max-w-xl px-5 py-16 sm:px-8">
            <section className="rounded-3xl border border-chiseled bg-paper p-8 text-center shadow-xs">
              <p className="font-serif text-xs italic text-brass-deep">Local Office Only</p>
              <h1 className="mt-2 font-serif text-2xl font-normal tracking-[-0.015em] text-ink">
                CaceresSys Live Portal Runs on the Office PC
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-stone">
                Live AR receipt encoding and direct <code>parishdb</code> editing are only available
                on the parish office computer. Mirrored sacramental registers and financial reports
                are available 24/7 in the Cloud Admin Portal.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                  href="/admin/office/transactions/receipts"
                  className="rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  Open Mirrored Office Portal
                </Link>
                <Link
                  href="/admin"
                  className="rounded-xl border border-chiseled bg-paper px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-travertine"
                >
                  Cloud Admin Dashboard
                </Link>
              </div>
            </section>
          </main>
        </div>
      </DocumentShell>
    );
  }

  const user = await getCurrentOfficeUser();
  const reqHeaders = await headers();
  const pathname = reqHeaders.get("x-pathname") ?? "";

  if (user && pathname === "/office/login") {
    redirect(getRoleHomePath(user.position));
  }

  let parishName = env.PARISH_NAME;
  let lastBackup: string | null = null;

  if (env.PARISHDB_URL) {
    try {
      const [pRows, bRows] = await Promise.all([
        queryRows<{ parName: string }>("SELECT parName FROM tblparishsettings LIMIT 1"),
        queryRows<{ formatted: string | null }>(
          "SELECT DATE_FORMAT(date, '%M %d, %Y - %h:%i %p') AS formatted FROM tblbackup ORDER BY id DESC LIMIT 1"
        ),
      ]);
      if (pRows[0]?.parName) parishName = pRows[0].parName;
      lastBackup = bRows[0]?.formatted ?? null;
    } catch {
      // Fallback gracefully if MariaDB is temporarily unreachable
    }
  }

  if (!user) {
    if (pathname && pathname !== "/office/login") {
      redirect("/office/login");
    }
    return (
      <DocumentShell lang="en">
        <div className="min-h-screen bg-limestone text-ink">
          <header className="border-b border-chiseled bg-paper">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
              <Link href="/office/login" className="flex min-w-0 items-center gap-2.5 text-umber">
                <ParishEmblem priority className="h-9 w-9 shrink-0" />
                <span className="truncate font-serif text-base font-medium text-ink sm:text-lg">
                  {parishName}
                </span>
              </Link>
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-full border border-brass/30 bg-brass-wash px-3 py-1 font-medium text-brass-deep">
                  Local Office Node
                </span>
                <a
                  href={env.OLD_GUI_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden rounded-full border border-chiseled bg-paper px-3.5 py-1.5 font-semibold text-umber hover:bg-travertine sm:inline-flex"
                >
                  Open Old GUI
                </a>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">{children}</main>
        </div>
      </DocumentShell>
    );
  }

  return (
    <DocumentShell lang="en">
      <OfficeShell
        user={user}
        parishName={parishName}
        oldGuiUrl={env.OLD_GUI_URL}
        lastBackup={lastBackup}
      >
        {children}
      </OfficeShell>
    </DocumentShell>
  );
}
