import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, eq, isNull } from "drizzle-orm";
import {
  AdminDashboardMetrics,
  type AdminMetricItem,
} from "@/components/admin/admin-dashboard-metrics";
import { StaffRoleBadge } from "@/components/admin/staff-identity-badge";
import { InView } from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import { getDb } from "@/db";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { donations } from "@/db/schema/finance";
import { sacramentalRequests } from "@/db/schema/sacraments";
import { syncConflicts } from "@/db/schema/sync";
import { hasCapability, type Capability } from "@/lib/auth/rbac";
import { getCurrentStaffUser } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { formatStaffDisplayName } from "@/lib/staff-identity";

export const dynamic = "force-dynamic";

interface WorkspaceShortcut {
  href: string;
  title: string;
  detail: string;
  requiredAny: Capability[];
}

const WORKSPACE_SHORTCUTS: readonly WorkspaceShortcut[] = [
  {
    href: "/admin/giving",
    title: "Walk-In Giving & Cash OR",
    detail: "Record walk-in cash and verify manual bank transfer proofs.",
    requiredAny: ["giving:read"],
  },
  {
    href: "/admin/offertory",
    title: "Mass Offertory Counts",
    detail: "Denomination breakdown and dual-custody witness log.",
    requiredAny: ["offertory:read"],
  },
  {
    href: "/admin/finance",
    title: "Finance & Reports",
    detail: "Expenses, receipt voids, and daily Philippine Time financial reports.",
    requiredAny: ["finance:reports", "receipts:read", "finance:expenses"],
  },
  {
    href: "/admin/sacraments",
    title: "Sacramental Queue",
    detail: "Approve calendar slots, view encrypted requirements, and issue certificates.",
    requiredAny: ["sacraments:manage"],
  },
  {
    href: "/admin/masses",
    title: "Masses & Intention Sheets",
    detail: "Confirm Mass intentions and print celebrant liturgy sheets.",
    requiredAny: ["masses:read"],
  },
  {
    href: "/admin/facilities",
    title: "Facilities & Parish Events",
    detail: "Manage venue reservations, ministry room requests, and parish calendar events.",
    requiredAny: ["facilities:read"],
  },
  {
    href: "/admin/blogs",
    title: "Parish Journal",
    detail: "Publish parish articles, homily reflections, and pastoral advisories.",
    requiredAny: ["blogs:manage"],
  },
  {
    href: "/admin/registry",
    title: "Parishioners & Ministries",
    detail: "Manage parishioner households, ministries, and volunteer rosters.",
    requiredAny: ["registry:read", "registry:own_ministry"],
  },
  {
    href: "/admin/priests",
    title: "Clergy & Assigned Priests",
    detail: "Maintain current and past priests assigned to San Pedro Bautista Parish.",
    requiredAny: ["priests:manage"],
  },
  {
    href: "/admin/sync",
    title: "Local & Cloud Sync",
    detail: "Monitor outbox queue, encrypted blobs, and conflict resolution.",
    requiredAny: ["sync:read"],
  },
];

export default async function AdminDashboardPage() {
  const user = await getCurrentStaffUser();
  if (!user) redirect("/admin/login");

  const env = getEnv();

  const canBank = hasCapability(user.role, "giving:read");
  const canSacraments = hasCapability(user.role, "sacraments:manage");
  const canFacilities = hasCapability(user.role, "facilities:read");
  const canSync = hasCapability(user.role, "sync:read");

  let pendingBankCount = 0;
  let pendingSacramentCount = 0;
  let pendingFacilityCount = 0;
  let unresolvedConflictCount = 0;
  let dbError: string | null = null;

  try {
    const db = getDb();

    const queryFacilityCount = async (): Promise<number> => {
      if (!canFacilities) return 0;
      if (user.role === "MINISTRY_LEAD") {
        if (!user.ministryId) return 0;
        const rows = await db
          .select({ value: count() })
          .from(facilityReservations)
          .where(
            and(
              eq(facilityReservations.status, "PENDING_APPROVAL"),
              eq(facilityReservations.ministryId, user.ministryId)
            )
          );
        return Number(rows[0]?.value ?? 0);
      }
      const rows = await db
        .select({ value: count() })
        .from(facilityReservations)
        .where(eq(facilityReservations.status, "PENDING_APPROVAL"));
      return Number(rows[0]?.value ?? 0);
    };

    const [bankVal, sacVal, facVal, conflictVal] = await Promise.all([
      canBank
        ? db
            .select({ value: count() })
            .from(donations)
            .where(eq(donations.status, "PENDING_VERIFICATION"))
            .then((r) => Number(r[0]?.value ?? 0))
        : Promise.resolve(0),
      canSacraments
        ? db
            .select({ value: count() })
            .from(sacramentalRequests)
            .where(eq(sacramentalRequests.status, "PENDING_APPROVAL"))
            .then((r) => Number(r[0]?.value ?? 0))
        : Promise.resolve(0),
      queryFacilityCount(),
      canSync
        ? db
            .select({ value: count() })
            .from(syncConflicts)
            .where(isNull(syncConflicts.resolvedAt))
            .then((r) => Number(r[0]?.value ?? 0))
        : Promise.resolve(0),
    ]);

    pendingBankCount = bankVal;
    pendingSacramentCount = sacVal;
    pendingFacilityCount = facVal;
    unresolvedConflictCount = conflictVal;
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Failed to load dashboard metrics.";
  }

  const metrics: AdminMetricItem[] = [];
  if (canBank) {
    metrics.push({
      label: "Pending Bank Verifications",
      value: pendingBankCount,
      href: "/admin/giving",
      kind: "bank",
      tone:
        pendingBankCount > 0
          ? "border-brass/30 bg-brass-wash text-brass-deep"
          : "border-chiseled bg-paper text-ink",
    });
  }
  if (canSacraments) {
    metrics.push({
      label: "Sacramental Queue",
      value: pendingSacramentCount,
      href: "/admin/sacraments",
      kind: "sacrament",
      tone:
        pendingSacramentCount > 0
          ? "border-brass/30 bg-brass-wash text-brass-deep"
          : "border-chiseled bg-paper text-ink",
    });
  }
  if (canFacilities) {
    metrics.push({
      label: "Facility Requests",
      value: pendingFacilityCount,
      href: "/admin/facilities",
      kind: "facility",
      tone:
        pendingFacilityCount > 0
          ? "border-brass/30 bg-brass-wash text-brass-deep"
          : "border-chiseled bg-paper text-ink",
    });
  }
  if (canSync) {
    metrics.push({
      label: "Unresolved Sync Conflicts",
      value: unresolvedConflictCount,
      href: "/admin/sync",
      kind: "sync",
      tone:
        unresolvedConflictCount > 0
          ? "border-crimson/25 bg-crimson-wash text-crimson-deep"
          : "border-olive/25 bg-olive-wash text-olive",
    });
  }

  const visibleShortcuts = WORKSPACE_SHORTCUTS.filter((item) =>
    item.requiredAny.some((cap) => hasCapability(user.role, cap))
  );

  return (
    <div className="space-y-8">
      {dbError && (
        <p
          role="alert"
          className="rounded-2xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep"
        >
          Unable to load live parish counters: {dbError}
        </p>
      )}

      {!dbError && metrics.length > 0 && <AdminDashboardMetrics metrics={metrics} />}

      <InView>
        <Card
          eyebrow="Parish Staff Desk"
          title={`Welcome, ${formatStaffDisplayName(user.fullName, user.honorific, user.role)}`}
          subtitle={`Active workspace on ${env.NODE_ID} (${env.NODE_ORIGIN} node)`}
          action={<StaffRoleBadge role={user.role} titleLabel={user.titleLabel} />}
        >
          <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {visibleShortcuts.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex flex-col justify-between rounded-2xl border border-chiseled bg-limestone p-5 transition-colors hover:border-brass hover:bg-paper"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 font-semibold text-ink">
                    <span>{item.title}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-ash-stone transition-colors group-hover:text-umber" aria-hidden="true" />
                  </div>
                  <div className="mt-1.5 text-xs leading-relaxed text-muted-stone">
                    {item.detail}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      </InView>
    </div>
  );
}
