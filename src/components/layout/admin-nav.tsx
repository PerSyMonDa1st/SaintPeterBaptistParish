"use client";

import {
  ArrowLeftRight,
  BookHeart,
  BookMarked,
  BookOpen,
  BookText,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Church,
  ClipboardList,
  Coins,
  DatabaseBackup,
  Edit3,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  HeartHandshake,
  History,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Newspaper,
  Package,
  Printer,
  Radio,
  Receipt,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  AnimatedBackground,
  Disclosure,
  DisclosureContent,
  DisclosureTrigger,
} from "@/components/motion-primitives";
import { useNavigationPending } from "@/components/ui/navigation-progress";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  requiredAny?: string[];
}

const OFFICE_FINANCE_CAPS = ["finance:reports", "receipts:read", "finance:expenses"];
const OFFICE_BOOK_CAPS = ["sacraments:register_cert", "sacraments:manage"];

const ADMIN_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Overview",
    items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Transactions",
    items: [
      { href: "/admin/office/transactions/receipts", label: "Cash Receipts", icon: Receipt, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/transactions/disbursements", label: "Disbursements", icon: ArrowLeftRight, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/transactions/edit-amount", label: "Edit Amount", icon: Edit3, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/transactions/intentions", label: "Print Intention", icon: Printer, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/giving", label: "Online Giving & Cash OR", icon: HeartHandshake, requiredAny: ["giving:read"] },
      { href: "/admin/offertory", label: "Offertory Count", icon: Coins, requiredAny: ["offertory:read"] },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/admin/office/reports/daily", label: "Daily Report", icon: CalendarDays, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/reports/monthly", label: "Monthly Report", icon: CalendarRange, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/reports/history", label: "Transaction History", icon: History, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/reports/subsidiary", label: "Subsidiary Ledger", icon: Layers, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/reports/annual", label: "Annual Report", icon: FileBarChart, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/reports/remittance", label: "Encode Remittance", icon: FileSpreadsheet, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/reports/curia", label: "Curia Report", icon: Landmark, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/finance", label: "Cloud Finance & Reports", icon: FileSpreadsheet, requiredAny: OFFICE_FINANCE_CAPS },
    ],
  },
  {
    label: "Books",
    items: [
      { href: "/admin/office/books/baptism", label: "Liber Baptismorum", icon: BookOpen, requiredAny: OFFICE_BOOK_CAPS },
      { href: "/admin/office/books/confirmation", label: "Liber Confirmorum", icon: BookMarked, requiredAny: OFFICE_BOOK_CAPS },
      { href: "/admin/office/books/marriage", label: "Liber Matrimoniorum", icon: BookHeart, requiredAny: OFFICE_BOOK_CAPS },
      { href: "/admin/office/books/death", label: "Liber Defunctorum", icon: BookText, requiredAny: OFFICE_BOOK_CAPS },
      { href: "/admin/office/books/bonorum", label: "Index Bonorum", icon: Package, requiredAny: OFFICE_BOOK_CAPS },
      { href: "/admin/sacraments", label: "Sacramental Requests", icon: ScrollText, requiredAny: ["sacraments:manage"] },
      { href: "/admin/sacraments/registers", label: "Cloud Registers", icon: BookOpen, requiredAny: ["sacraments:register_cert"] },
    ],
  },
  {
    label: "Parishioners",
    items: [
      { href: "/admin/office/parishioners/barangays", label: "Barangays & Zones", icon: MapPin, requiredAny: ["registry:read", "registry:own_ministry"] },
      { href: "/admin/office/parishioners/organizations", label: "Organizations", icon: Users, requiredAny: ["registry:read", "registry:own_ministry"] },
      { href: "/admin/office/parishioners/programs", label: "Programs & Formations", icon: ClipboardList, requiredAny: ["registry:read", "registry:own_ministry"] },
      { href: "/admin/office/parishioners/registration", label: "Source of Living", icon: HeartHandshake, requiredAny: ["registry:read", "registry:own_ministry"] },
      { href: "/admin/registry", label: "Parishioner Directory", icon: Users, requiredAny: ["registry:read", "registry:own_ministry"] },
      { href: "/admin/priests", label: "Clergy & Priests", icon: Church, requiredAny: ["priests:manage"] },
    ],
  },
  {
    label: "Website & Ministry",
    items: [
      { href: "/admin/masses", label: "Masses & Sheets", icon: CalendarClock, requiredAny: ["masses:read"] },
      { href: "/admin/livestreams", label: "Livestreams", icon: Radio, requiredAny: ["livestream:manage"] },
      { href: "/admin/blogs", label: "Parish Journal (Blogs)", icon: Newspaper, requiredAny: ["blogs:manage"] },
      { href: "/admin/facilities", label: "Facilities & Events", icon: Building2, requiredAny: ["facilities:read"] },
    ],
  },
  {
    label: "Configuration",
    items: [
      { href: "/admin/office/config/parish", label: "Parish Info", icon: Building2, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/config/schedule", label: "Set Schedule", icon: CalendarClock, requiredAny: ["masses:read", ...OFFICE_FINANCE_CAPS] },
      { href: "/admin/office/config/finance", label: "Set Finance", icon: FileText, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/config/accounts", label: "Chart of Accounts", icon: ListChecks, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/config/cemeteries", label: "Add Cemetery", icon: Settings, requiredAny: OFFICE_BOOK_CAPS },
      { href: "/admin/office/config/password", label: "Change Password", icon: KeyRound, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/office/config/backup", label: "Backup", icon: DatabaseBackup, requiredAny: OFFICE_FINANCE_CAPS },
      { href: "/admin/staff", label: "Staff Accounts", icon: UserCog, requiredAny: ["staff:read"] },
      { href: "/admin/audit", label: "Audit Logs", icon: ShieldCheck, requiredAny: ["audit:all", "audit:finance"] },
      { href: "/admin/sync", label: "Sync Monitor", icon: RefreshCw, requiredAny: ["sync:read"] },
    ],
  },
];

export function AdminNav({ capabilities }: { capabilities?: readonly string[] }) {
  const pathname = usePathname();
  const { pendingPath } = useNavigationPending();
  const [mobileOpen, setMobileOpen] = useState(false);

  const capSet = capabilities ? new Set(capabilities) : null;
  const visibleGroups = ADMIN_GROUPS.map((group) => ({
    label: group.label,
    items: group.items.filter(
      (item) => !capSet || !item.requiredAny || item.requiredAny.some((cap) => capSet.has(cap))
    ),
  })).filter((group) => group.items.length > 0);

  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin";
    if (href.startsWith("/admin/office/")) return pathname === href;
    return (
      pathname === href ||
      (href !== "/admin/sacraments" && pathname.startsWith(`${href}/`))
    );
  };

  const allVisibleItems = visibleGroups.flatMap((g) => g.items);
  const activeHref = allVisibleItems.find((item) => isActive(item.href))?.href ?? "/admin";
  const pendingHref =
    pendingPath && allVisibleItems.some((item) => item.href === pendingPath)
      ? pendingPath
      : null;
  const effectiveHref = pendingHref ?? activeHref;

  const renderGroupLinks = (items: NavItem[], onSelect?: () => void) => (
    <div className="flex flex-col gap-0.5">
      <AnimatedBackground
        value={items.some((i) => i.href === effectiveHref) ? effectiveHref : ""}
        className="rounded-xl bg-umber shadow-xs"
        transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
      >
        {items.map((item) => {
          const isPending = pendingHref === item.href && item.href !== activeHref;
          const active = item.href === effectiveHref;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              data-id={item.href}
              href={item.href}
              prefetch={true}
              onClick={onSelect}
              aria-current={item.href === activeHref ? "page" : undefined}
              className={cn(
                "w-full justify-start rounded-xl px-3.5 py-2 text-sm font-medium transition-colors",
                active ? "text-walnut-ink" : "text-ink hover:bg-paper hover:text-umber"
              )}
            >
              {isPending ? (
                <Spinner className="h-4 w-4 shrink-0" />
              ) : (
                <Icon className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
              )}
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </AnimatedBackground>
    </div>
  );

  return (
    <>
      <div className="lg:hidden">
        <Disclosure open={mobileOpen} onOpenChange={setMobileOpen}>
          <DisclosureTrigger className="inline-flex w-full items-center justify-between rounded-xl border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-limestone">
            <span>{mobileOpen ? "Hide navigation" : "Open staff navigation"}</span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-muted-stone transition-transform duration-300",
                mobileOpen && "rotate-180"
              )}
              aria-hidden="true"
            />
          </DisclosureTrigger>
          <DisclosureContent>
            <nav aria-label="Mobile admin navigation" className="mt-4 space-y-5">
              {visibleGroups.map((group) => (
                <div key={group.label} className="space-y-1.5">
                  <div className="px-3 text-xs font-semibold text-muted-stone">{group.label}</div>
                  {renderGroupLinks(group.items, () => setMobileOpen(false))}
                </div>
              ))}
            </nav>
          </DisclosureContent>
        </Disclosure>
      </div>

      <nav aria-label="Admin navigation" className="hidden space-y-5 lg:block">
        {visibleGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className="px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-stone">
              {group.label}
            </div>
            {renderGroupLinks(group.items)}
          </div>
        ))}
      </nav>
    </>
  );
}
