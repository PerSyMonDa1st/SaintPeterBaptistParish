import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import { donations, funds, pledges } from "@/db/schema/finance";

export interface PublicFundRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  goalCentavos: number | null;
}

export interface DonationStatRow {
  fundId: string;
  status: string;
  totalCentavos: number;
  count: number;
}

export interface PledgeStatRow {
  fundId: string;
  count: number;
  totalCentavos: number;
}

export interface PublicFundProgress extends PublicFundRow {
  confirmedCentavos: number;
  confirmedCount: number;
  pendingCentavos: number;
  pendingCount: number;
  activePledgeCount: number;
  activePledgeCentavos: number;
  goalProgressPercent: number | null;
}

export interface PublicFundsSummary {
  totalConfirmedCentavos: number;
  totalConfirmedCount: number;
  totalPendingCentavos: number;
  totalPendingCount: number;
  totalActivePledgeCount: number;
  updatedAt: string;
}

export interface PublicFundsResponse {
  funds: PublicFundProgress[];
  summary: PublicFundsSummary;
}

export function buildPublicFundsProgress(
  fundRows: readonly PublicFundRow[],
  donationStats: readonly DonationStatRow[],
  pledgeStats: readonly PledgeStatRow[],
  updatedAt: string = new Date().toISOString()
): PublicFundsResponse {
  const confirmedByFund = new Map<string, { centavos: number; count: number }>();
  const pendingByFund = new Map<string, { centavos: number; count: number }>();

  for (const row of donationStats) {
    const centavos = Number(row.totalCentavos) || 0;
    const count = Number(row.count) || 0;
    if (row.status === "CONFIRMED") {
      const prev = confirmedByFund.get(row.fundId) ?? { centavos: 0, count: 0 };
      confirmedByFund.set(row.fundId, {
        centavos: prev.centavos + centavos,
        count: prev.count + count,
      });
    } else if (row.status === "PENDING_VERIFICATION") {
      const prev = pendingByFund.get(row.fundId) ?? { centavos: 0, count: 0 };
      pendingByFund.set(row.fundId, {
        centavos: prev.centavos + centavos,
        count: prev.count + count,
      });
    }
  }

  const pledgesByFund = new Map<string, { count: number; centavos: number }>();
  for (const row of pledgeStats) {
    const count = Number(row.count) || 0;
    const centavos = Number(row.totalCentavos) || 0;
    const prev = pledgesByFund.get(row.fundId) ?? { count: 0, centavos: 0 };
    pledgesByFund.set(row.fundId, {
      count: prev.count + count,
      centavos: prev.centavos + centavos,
    });
  }

  let totalConfirmedCentavos = 0;
  let totalConfirmedCount = 0;
  let totalPendingCentavos = 0;
  let totalPendingCount = 0;
  let totalActivePledgeCount = 0;

  const enrichedFunds: PublicFundProgress[] = fundRows.map((fund) => {
    const confirmed = confirmedByFund.get(fund.id) ?? { centavos: 0, count: 0 };
    const pending = pendingByFund.get(fund.id) ?? { centavos: 0, count: 0 };
    const activePledges = pledgesByFund.get(fund.id) ?? { count: 0, centavos: 0 };
    const goalCentavos =
      fund.goalCentavos !== null && fund.goalCentavos > 0 ? fund.goalCentavos : null;

    totalConfirmedCentavos += confirmed.centavos;
    totalConfirmedCount += confirmed.count;
    totalPendingCentavos += pending.centavos;
    totalPendingCount += pending.count;
    totalActivePledgeCount += activePledges.count;

    const goalProgressPercent =
      goalCentavos !== null
        ? Math.round((confirmed.centavos / goalCentavos) * 1000) / 10
        : null;

    return {
      id: fund.id,
      code: fund.code,
      name: fund.name,
      description: fund.description,
      goalCentavos,
      confirmedCentavos: confirmed.centavos,
      confirmedCount: confirmed.count,
      pendingCentavos: pending.centavos,
      pendingCount: pending.count,
      activePledgeCount: activePledges.count,
      activePledgeCentavos: activePledges.centavos,
      goalProgressPercent,
    };
  });

  return {
    funds: enrichedFunds,
    summary: {
      totalConfirmedCentavos,
      totalConfirmedCount,
      totalPendingCentavos,
      totalPendingCount,
      totalActivePledgeCount,
      updatedAt,
    },
  };
}

export async function getPublicFundsWithProgress(db: AppDb): Promise<PublicFundsResponse> {
  const [fundRows, donationRows, pledgeRows] = await Promise.all([
    db
      .select({
        id: funds.id,
        code: funds.code,
        name: funds.name,
        description: funds.description,
        goalCentavos: funds.goalCentavos,
      })
      .from(funds)
      .where(and(eq(funds.isActive, true), eq(funds.isPublicGivingEnabled, true)))
      .orderBy(asc(funds.name)),
    db
      .select({
        fundId: donations.fundId,
        status: donations.status,
        totalCentavos: sql<number>`LEAST(COALESCE(SUM(${donations.amountCentavos}), 0), 9007199254740991)::bigint`,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(donations)
      .where(inArray(donations.status, ["CONFIRMED", "PENDING_VERIFICATION"]))
      .groupBy(donations.fundId, donations.status),
    db
      .select({
        fundId: pledges.fundId,
        count: sql<number>`COUNT(*)::int`,
        totalCentavos: sql<number>`LEAST(COALESCE(SUM(${pledges.amountCentavos}), 0), 9007199254740991)::bigint`,
      })
      .from(pledges)
      .where(eq(pledges.status, "ACTIVE"))
      .groupBy(pledges.fundId),
  ]);

  return buildPublicFundsProgress(fundRows, donationRows, pledgeRows);
}
