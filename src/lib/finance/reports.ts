import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import { funds, ledgerEntries } from "@/db/schema/finance";
import { formatPhp } from "./centavos";

export interface FinancialReportFilter {
  fromDate: string;
  toDate: string;
  fundId?: string | null;
}

export interface FinancialReportSummary {
  fromDate: string;
  toDate: string;
  totals: {
    incomeCentavos: number;
    voidReversalCentavos: number;
    expenseCentavos: number;
    netCentavos: number;
    incomeFormatted: string;
    voidReversalFormatted: string;
    expenseFormatted: string;
    netFormatted: string;
  };
  byFund: Array<{
    fundId: string;
    fundCode: string;
    fundName: string;
    netCentavos: number;
    netFormatted: string;
  }>;
  byChannel: Array<{
    paymentChannel: string;
    entryType: string;
    totalCentavos: number;
    totalFormatted: string;
  }>;
}

export async function generateFinancialReport(
  db: AppDb,
  filter: FinancialReportFilter
): Promise<FinancialReportSummary> {
  const conditions = [
    gte(ledgerEntries.entryDate, filter.fromDate),
    lte(ledgerEntries.entryDate, filter.toDate),
  ];
  if (filter.fundId) {
    conditions.push(eq(ledgerEntries.fundId, filter.fundId));
  }

  const byType = await db
    .select({
      entryType: ledgerEntries.entryType,
      total: sql<number>`COALESCE(SUM(${ledgerEntries.amountCentavos}), 0)::bigint`,
    })
    .from(ledgerEntries)
    .where(and(...conditions))
    .groupBy(ledgerEntries.entryType);

  let incomeCentavos = 0;
  let voidReversalCentavos = 0;
  let expenseCentavos = 0;
  let adjustmentCentavos = 0;

  for (const r of byType) {
    const val = Number(r.total);
    if (r.entryType === "INCOME") incomeCentavos += val;
    else if (r.entryType === "VOID_REVERSAL") voidReversalCentavos += val;
    else if (r.entryType === "EXPENSE") expenseCentavos += val;
    else adjustmentCentavos += val;
  }

  const netCentavos = incomeCentavos + voidReversalCentavos + expenseCentavos + adjustmentCentavos;

  const byFundRows = await db
    .select({
      fundId: funds.id,
      fundCode: funds.code,
      fundName: funds.name,
      total: sql<number>`COALESCE(SUM(${ledgerEntries.amountCentavos}), 0)::bigint`,
    })
    .from(ledgerEntries)
    .innerJoin(funds, eq(ledgerEntries.fundId, funds.id))
    .where(and(...conditions))
    .groupBy(funds.id, funds.code, funds.name);

  const byChannelRows = await db
    .select({
      paymentChannel: ledgerEntries.paymentChannel,
      entryType: ledgerEntries.entryType,
      total: sql<number>`COALESCE(SUM(${ledgerEntries.amountCentavos}), 0)::bigint`,
    })
    .from(ledgerEntries)
    .where(and(...conditions))
    .groupBy(ledgerEntries.paymentChannel, ledgerEntries.entryType);

  return {
    fromDate: filter.fromDate,
    toDate: filter.toDate,
    totals: {
      incomeCentavos,
      voidReversalCentavos,
      expenseCentavos,
      netCentavos,
      incomeFormatted: formatPhp(incomeCentavos),
      voidReversalFormatted: formatPhp(voidReversalCentavos),
      expenseFormatted: formatPhp(expenseCentavos),
      netFormatted: formatPhp(netCentavos),
    },
    byFund: byFundRows.map((r) => {
      const n = Number(r.total);
      return {
        fundId: r.fundId,
        fundCode: r.fundCode,
        fundName: r.fundName,
        netCentavos: n,
        netFormatted: formatPhp(n),
      };
    }),
    byChannel: byChannelRows.map((r) => {
      const n = Number(r.total);
      return {
        paymentChannel: r.paymentChannel,
        entryType: r.entryType,
        totalCentavos: n,
        totalFormatted: formatPhp(n),
      };
    }),
  };
}

export function financialReportToCsv(report: FinancialReportSummary): string {
  const lines = [
    "Section,Label,Sublabel,AmountCentavos,AmountPHP",
    `Summary,Total Income,,${report.totals.incomeCentavos},"${report.totals.incomeFormatted}"`,
    `Summary,Void Reversals,,${report.totals.voidReversalCentavos},"${report.totals.voidReversalFormatted}"`,
    `Summary,Expenses,,${report.totals.expenseCentavos},"${report.totals.expenseFormatted}"`,
    `Summary,Net Balance,,${report.totals.netCentavos},"${report.totals.netFormatted}"`,
  ];
  for (const f of report.byFund) {
    lines.push(`Fund,"${f.fundName}",${f.fundCode},${f.netCentavos},"${f.netFormatted}"`);
  }
  for (const c of report.byChannel) {
    lines.push(`Channel,${c.paymentChannel},${c.entryType},${c.totalCentavos},"${c.totalFormatted}"`);
  }
  return lines.join("\n");
}
