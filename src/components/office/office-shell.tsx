"use client";

import {
  ArrowLeftRight,
  ArrowRightLeft,
  BookHeart,
  BookMarked,
  BookOpen,
  BookText,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  DatabaseBackup,
  Edit3,
  ExternalLink,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  HeartHandshake,
  History,
  KeyRound,
  Landmark,
  Layers,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  Package,
  Printer,
  Receipt,
  Settings,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import type { OfficeUser } from "@/lib/office/session";
import { cn } from "@/lib/utils";

interface OfficeNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const OFFICE_GROUPS: Array<{ label: string; items: OfficeNavItem[] }> = [
  {
    label: "Transactions",
    items: [
      { href: "/office/transactions/receipts", label: "Cash Receipts", icon: Receipt },
      { href: "/office/transactions/disbursements", label: "Disbursements", icon: ArrowLeftRight },
      { href: "/office/transactions/edit-amount", label: "Edit Amount", icon: Edit3 },
      { href: "/office/transactions/intentions", label: "Print Intention", icon: Printer },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/office/reports/daily", label: "Daily Report", icon: CalendarDays },
      { href: "/office/reports/monthly", label: "Monthly Report", icon: CalendarRange },
      { href: "/office/reports/history", label: "Transaction History", icon: History },
      { href: "/office/reports/subsidiary", label: "Subsidiary Ledger", icon: Layers },
      { href: "/office/reports/annual", label: "Annual Report", icon: FileBarChart },
      { href: "/office/reports/remittance", label: "Encode Remittance", icon: FileSpreadsheet },
      { href: "/office/reports/curia", label: "Curia Report", icon: Landmark },
    ],
  },
  {
    label: "Books",
    items: [
      { href: "/office/books/baptism", label: "Liber Baptismorum", icon: BookOpen },
      { href: "/office/books/confirmation", label: "Liber Confirmorum", icon: BookMarked },
      { href: "/office/books/marriage", label: "Liber Matrimoniorum", icon: BookHeart },
      { href: "/office/books/death", label: "Liber Defunctorum", icon: BookText },
      { href: "/office/books/bonorum", label: "Index Bonorum", icon: Package },
    ],
  },
  {
    label: "Parishioners",
    items: [
      { href: "/office/parishioners/barangays", label: "Barangays & Zones", icon: MapPin },
      { href: "/office/parishioners/organizations", label: "Organizations", icon: Users },
      { href: "/office/parishioners/programs", label: "Programs & Formations", icon: ClipboardList },
      { href: "/office/parishioners/registration", label: "Source of Living", icon: HeartHandshake },
    ],
  },
  {
    label: "Configuration",
    items: [
      { href: "/office/config/parish", label: "Parish Info", icon: Building2 },
      { href: "/office/config/schedule", label: "Set Schedule", icon: CalendarClock },
      { href: "/office/config/finance", label: "Set Finance", icon: FileText },
      { href: "/office/config/accounts", label: "Chart of Accounts", icon: ListChecks },
      { href: "/office/config/cemeteries", label: "Add Cemetery", icon: Settings },
      { href: "/office/config/password", label: "Change Password", icon: KeyRound },
      { href: "/office/config/backup", label: "Backup", icon: DatabaseBackup },
    ],
  },
];

export function OfficeShell({
  user,
  parishName,
  oldGuiUrl,
  lastBackup,
  children,
}: {
  user: OfficeUser;
  parishName: string;
  oldGuiUrl: string;
  lastBackup: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [backupText, setBackupText] = useState<string | null>(lastBackup);

  useEffect(() => {
    setBackupText(lastBackup);
  }, [lastBackup]);

  const roleLower = user.position.trim().toLowerCase();
  const showPriestLink = roleLower === "parish priest";
  const showOeconomusLink = roleLower === "oeconomus";

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/office/auth/logout", { method: "POST" });
    } finally {
      router.push("/office/login");
      router.refresh();
    }
  };

  const navContent = (
    <nav aria-label="Local office navigation" className="space-y-5">
      {(showPriestLink || showOeconomusLink) && (
        <div className="space-y-1">
          <div className="px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-stone">
            Portal
          </div>
          {showPriestLink && (
            <Link
              href="/office/priest"
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                pathname === "/office/priest"
                  ? "bg-umber text-walnut-ink shadow-xs"
                  : "text-ink hover:bg-paper hover:text-umber"
              )}
            >
              <ArrowRightLeft className="h-4 w-4 shrink-0 opacity-85" />
              <span>Parish Priest Portal</span>
            </Link>
          )}
          {showOeconomusLink && (
            <Link
              href="/office/oeconomus"
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                pathname === "/office/oeconomus"
                  ? "bg-umber text-walnut-ink shadow-xs"
                  : "text-ink hover:bg-paper hover:text-umber"
              )}
            >
              <Landmark className="h-4 w-4 shrink-0 opacity-85" />
              <span>Oeconomus Portal</span>
            </Link>
          )}
        </div>
      )}

      {OFFICE_GROUPS.map((group) => (
        <div key={group.label} className="space-y-1">
          <div className="px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-stone">
            {group.label}
          </div>
          <div className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-umber text-walnut-ink shadow-xs"
                      : "text-ink hover:bg-paper hover:text-umber"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-limestone text-ink lg:flex">
      <aside className="office-no-print border-b border-chiseled bg-travertine lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-68 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2 p-5 lg:block">
          <Link href="/office" className="flex items-center gap-3 text-umber">
            <ParishEmblem priority className="h-10 w-10 shrink-0" />
            <div className="min-w-0">
              <div className="truncate font-serif text-base font-medium leading-tight text-ink">
                {parishName}
              </div>
              <div className="mt-0.5 text-xs text-muted-stone">Office Portal (parishdb)</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-chiseled bg-paper text-ink lg:hidden"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <div className="mt-3 hidden lg:block">
            <span className="inline-flex items-center rounded-full border border-brass/30 bg-brass-wash px-3 py-0.5 text-xs font-medium text-brass-deep">
              Local Office Node
            </span>
          </div>
        </div>

        <div className={cn("px-4 pb-5", mobileOpen ? "block" : "hidden lg:block")}>
          {navContent}
          <div className="mt-6 border-t border-chiseled pt-4 text-xs text-muted-stone">
            <div className="font-medium text-ink">parishdb · {user.parCode}</div>
            <div className="mt-0.5">Old Moriones, Ocampo (PHT)</div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="office-no-print sticky top-0 z-20 border-b border-chiseled bg-paper">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-7">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-umber/10 font-serif text-xs font-semibold text-umber">
                {user.fullName.trim().slice(0, 1).toUpperCase() || "S"}
              </span>
              <span className="font-semibold text-ink">
                {user.position} · {user.parCode}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-olive/25 bg-olive-wash px-2.5 py-0.5 font-medium text-olive">
                <span className="h-1.5 w-1.5 rounded-full bg-olive" aria-hidden="true" />
                MariaDB Live
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {backupText && (
                <span className="hidden rounded-full border border-chiseled bg-travertine px-3 py-1 text-muted-stone sm:inline-flex">
                  Last Backup: {backupText}
                </span>
              )}
              <a
                href={oldGuiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 font-semibold text-umber transition-colors hover:bg-travertine"
              >
                <span>Switch to Old GUI</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 font-semibold text-ink-secondary transition-colors hover:bg-travertine"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{loggingOut ? "Signing out..." : "Log Out"}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-6 sm:px-7">{children}</main>
      </div>
    </div>
  );
}
