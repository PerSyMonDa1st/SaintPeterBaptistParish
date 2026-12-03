"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
import { todayPhtDateString } from "@/lib/time-slots";

interface FundOption {
  id: string;
  name: string;
  isActive: boolean;
}

interface LedgerEntryRow {
  id: string;
  entryDate: string;
  entryType: string;
  category: string;
  fundId: string;
  fundName: string | null;
  paymentChannel: string;
  amountCentavos: number;
  description: string;
  isReversed: boolean;
}

interface ReceiptRow {
  id: string;
  orNumber: string;
  sourceType: string;
  fundName: string | null;
  payerName: string;
  amountCentavos: number;
  paymentMethod: string;
  status: string;
}

interface ReportSummary {
  fromDate: string;
  toDate: string;
  totals: {
    incomeFormatted: string;
    voidReversalFormatted: string;
    expenseFormatted: string;
    netFormatted: string;
  };
  byFund: Array<{ fundId: string; fundName: string; netFormatted: string }>;
  byChannel: Array<{ paymentChannel: string; entryType: string; totalFormatted: string }>;
}

function formatSignedPhp(centavos: number): string {
  const abs = (Math.abs(centavos) / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return centavos < 0 ? `-PHP ${abs}` : `PHP ${abs}`;
}

interface FinanceCacheData {
  report: ReportSummary;
  entries: LedgerEntryRow[];
  receipts: ReceiptRow[];
  funds: FundOption[];
  canRecordExpense: boolean;
  canIssueReceipt: boolean;
  canVoidReceipt: boolean;
}

export default function AdminFinancePage() {
  const router = useRouter();
  const toast = useToast();
  const [fromDate, setFromDate] = useState(() => `${todayPhtDateString().slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(() => todayPhtDateString());
  const defaultCache = getCached<FinanceCacheData>(
    `admin:finance:${todayPhtDateString().slice(0, 7)}-01:${todayPhtDateString()}`
  );

  const [report, setReport] = useState<ReportSummary | null>(() => defaultCache?.report ?? null);
  const [entries, setEntries] = useState<LedgerEntryRow[]>(() => defaultCache?.entries ?? []);
  const [receipts, setReceipts] = useState<ReceiptRow[]>(() => defaultCache?.receipts ?? []);
  const [funds, setFunds] = useState<FundOption[]>(() => defaultCache?.funds ?? []);
  const [canRecordExpense, setCanRecordExpense] = useState(
    () => defaultCache?.canRecordExpense ?? true
  );
  const [canIssueReceipt, setCanIssueReceipt] = useState(
    () => defaultCache?.canIssueReceipt ?? true
  );
  const [canVoidReceipt, setCanVoidReceipt] = useState(
    () => defaultCache?.canVoidReceipt ?? true
  );
  const [loading, setLoading] = useState(!defaultCache);
  const [refreshing, setRefreshing] = useState(false);

  // Record Expense form (FIRST form on page)
  const [expFundId, setExpFundId] = useState(() => defaultCache?.funds[0]?.id ?? "");
  const [expCategory, setExpCategory] = useState("UTILITIES");
  const [expChannel, setExpChannel] = useState<"CASH_DISBURSEMENT" | "BANK_DISBURSEMENT">(
    "CASH_DISBURSEMENT"
  );
  const [expPesos, setExpPesos] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [expSubmitting, setExpSubmitting] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [expError, setExpError] = useState<string | null>(null);
  const [expNotice, setExpNotice] = useState<string | null>(null);
  const [ledgerNotice, setLedgerNotice] = useState<string | null>(null);
  const [receiptNotice, setReceiptNotice] = useState<string | null>(null);

  // Reverse Expense modal
  const [reverseTarget, setReverseTarget] = useState<LedgerEntryRow | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseBusy, setReverseBusy] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);

  // Manual Adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjFundId, setAdjFundId] = useState(() => defaultCache?.funds[0]?.id ?? "");
  const [adjCategory, setAdjCategory] = useState("RECONCILIATION");
  const [adjChannel, setAdjChannel] = useState<
    "CASH" | "CASH_DISBURSEMENT" | "BANK_DISBURSEMENT" | "BANK_TRANSFER"
  >("BANK_TRANSFER");
  const [adjDirection, setAdjDirection] = useState<"CREDIT" | "DEBIT">("CREDIT");
  const [adjPesos, setAdjPesos] = useState("");
  const [adjDesc, setAdjDesc] = useState("");
  const [adjBusy, setAdjBusy] = useState(false);
  const [adjError, setAdjError] = useState<string | null>(null);

  // Standalone Issue OR modal
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueSourceType, setIssueSourceType] = useState<
    "SACRAMENT_FEE" | "FACILITY_FEE" | "MASS_INTENTION" | "CERTIFICATE_FEE"
  >("SACRAMENT_FEE");
  const [issueFundId, setIssueFundId] = useState(() => defaultCache?.funds[0]?.id ?? "");
  const [issuePayerName, setIssuePayerName] = useState("");
  const [issuePesos, setIssuePesos] = useState("");
  const [issueMethod, setIssueMethod] = useState<
    "CASH" | "GCASH" | "MAYA" | "QRPH" | "CARD" | "BANK_TRANSFER"
  >("CASH");
  const [issueDesc, setIssueDesc] = useState("");
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);

  // Void Official Receipt modal
  const [voidTarget, setVoidTarget] = useState<ReceiptRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoadError(null);
    const cacheKey = `admin:finance:${fromDate}:${toDate}`;
    const cached = getCached<FinanceCacheData>(cacheKey);
    if (cached) {
      setReport(cached.report);
      setEntries(cached.entries);
      setReceipts(cached.receipts);
      setFunds(cached.funds);
      setCanRecordExpense(cached.canRecordExpense);
      setCanIssueReceipt(cached.canIssueReceipt);
      setCanVoidReceipt(cached.canVoidReceipt);
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [rRes, lRes, fRes] = await Promise.all([
        fetch(
          `/api/admin/reports/financial?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`
        ),
        fetch("/api/admin/ledger/expenses"),
        fetch("/api/admin/funds"),
      ]);
      if (rRes.status === 401 || lRes.status === 401 || fRes.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!rRes.ok) {
        const d = (await rRes.json().catch(() => ({}))) as { error?: string };
        setLoadError(d.error ?? "Failed to load financial report");
        return;
      }
      if (!lRes.ok) {
        const d = (await lRes.json().catch(() => ({}))) as { error?: string };
        setLoadError(d.error ?? "Failed to load ledger entries");
        return;
      }
      if (!fRes.ok) {
        const d = (await fRes.json().catch(() => ({}))) as { error?: string };
        setLoadError(d.error ?? "Failed to load parish funds");
        return;
      }

      const rJson = (await rRes.json()) as ReportSummary;
      const lJson = (await lRes.json()) as {
        entries: LedgerEntryRow[];
        receipts: ReceiptRow[];
        canRecordExpense?: boolean;
        canIssueReceipt?: boolean;
        canVoidReceipt?: boolean;
      };
      const fJson = (await fRes.json()) as { funds: FundOption[] };

      const activeFunds = fJson.funds.filter((f) => f.isActive);
      const payload: FinanceCacheData = {
        report: rJson,
        entries: lJson.entries ?? [],
        receipts: lJson.receipts ?? [],
        funds: activeFunds,
        canRecordExpense: lJson.canRecordExpense ?? true,
        canIssueReceipt: lJson.canIssueReceipt ?? false,
        canVoidReceipt: lJson.canVoidReceipt ?? false,
      };
      setCached(cacheKey, payload);

      setReport(payload.report);
      setEntries(payload.entries);
      setReceipts(payload.receipts);
      setCanRecordExpense(payload.canRecordExpense);
      setCanIssueReceipt(payload.canIssueReceipt);
      setCanVoidReceipt(payload.canVoidReceipt);
      setFunds(payload.funds);
      setExpFundId((prev) =>
        prev && activeFunds.some((f) => f.id === prev) ? prev : (activeFunds[0]?.id ?? "")
      );
      setAdjFundId((prev) =>
        prev && activeFunds.some((f) => f.id === prev) ? prev : (activeFunds[0]?.id ?? "")
      );
      setIssueFundId((prev) =>
        prev && activeFunds.some((f) => f.id === prev) ? prev : (activeFunds[0]?.id ?? "")
      );
    } catch {
      setLoadError("Network error while loading finance workspace");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fromDate, toDate, router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!reverseTarget && !adjOpen && !issueOpen && !voidTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (reverseTarget && !reverseBusy) setReverseTarget(null);
        if (adjOpen && !adjBusy) setAdjOpen(false);
        if (issueOpen && !issueBusy) setIssueOpen(false);
        if (voidTarget && !voidBusy) setVoidTarget(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reverseTarget, reverseBusy, adjOpen, adjBusy, issueOpen, issueBusy, voidTarget, voidBusy]);

  async function recordExpense(e: React.FormEvent) {
    e.preventDefault();
    if (expSubmitting) return;
    setExpError(null);
    setExpNotice(null);

    const centavos = Math.round(Number(expPesos) * 100);
    if (!Number.isFinite(centavos) || centavos <= 0) {
      setExpError("Expense amount must be greater than PHP 0.00.");
      return;
    }

    setExpSubmitting(true);
    try {
      const res = await fetch("/api/admin/ledger/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId: expFundId,
          category: expCategory,
          paymentChannel: expChannel,
          amountCentavos: centavos,
          description: expDesc,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        const msg = d.error ?? "Failed to record expense";
        setExpError(msg);
        toast.error(msg);
        return;
      }
      setExpPesos("");
      setExpDesc("");
      setExpNotice("Expense entry recorded in financial ledger.");
      toast.success("Expense entry recorded in financial ledger.");
      await loadAll();
    } catch {
      const msg = "Network error while recording expense";
      setExpError(msg);
      toast.error(msg);
    } finally {
      setExpSubmitting(false);
    }
  }

  async function submitReverseExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!reverseTarget || reverseBusy) return;
    setReverseError(null);
    if (reverseReason.trim().length < 5) {
      setReverseError("Reversal reason must be at least 5 characters.");
      return;
    }

    setReverseBusy(true);
    try {
      const res = await fetch("/api/admin/ledger/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reverseEntryId: reverseTarget.id,
          reason: reverseReason.trim(),
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to reverse expense entry";
        setReverseError(msg);
        toast.error(msg);
        return;
      }
      setReverseTarget(null);
      const msg = "Counterbalancing adjustment entry posted for reversed expense.";
      setLedgerNotice(msg);
      toast.success(msg);
      await loadAll();
    } catch {
      const msg = "Network error while reversing expense";
      setReverseError(msg);
      toast.error(msg);
    } finally {
      setReverseBusy(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (adjBusy) return;
    setAdjError(null);
    const absCentavos = Math.round(Number(adjPesos) * 100);
    if (!Number.isFinite(absCentavos) || absCentavos <= 0) {
      setAdjError("Adjustment amount must be greater than PHP 0.00.");
      return;
    }
    if (adjDesc.trim().length < 5) {
      setAdjError("Description must be at least 5 characters.");
      return;
    }

    setAdjBusy(true);
    try {
      const signed = adjDirection === "DEBIT" ? -absCentavos : absCentavos;
      const res = await fetch("/api/admin/ledger/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId: adjFundId,
          category: adjCategory,
          paymentChannel: adjChannel,
          amountCentavos: signed,
          description: adjDesc.trim(),
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to post adjustment";
        setAdjError(msg);
        toast.error(msg);
        return;
      }
      setAdjOpen(false);
      setAdjPesos("");
      setAdjDesc("");
      setLedgerNotice("Ledger adjustment entry posted.");
      toast.success("Ledger adjustment entry posted.");
      await loadAll();
    } catch {
      const msg = "Network error while posting ledger adjustment";
      setAdjError(msg);
      toast.error(msg);
    } finally {
      setAdjBusy(false);
    }
  }

  async function submitStandaloneReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (issueBusy) return;
    setIssueError(null);

    const centavos = Math.round(Number(issuePesos) * 100);
    if (!Number.isFinite(centavos) || centavos <= 0) {
      setIssueError("Receipt amount must be greater than PHP 0.00.");
      return;
    }

    setIssueBusy(true);
    try {
      const res = await fetch("/api/admin/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: issueSourceType,
          fundId: issueFundId,
          payerName: issuePayerName,
          amountCentavos: centavos,
          paymentMethod: issueMethod,
          description: issueDesc.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        receipt?: { orNumber: string };
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to issue Official Receipt";
        setIssueError(msg);
        toast.error(msg);
        return;
      }
      setIssueOpen(false);
      setIssuePayerName("");
      setIssuePesos("");
      setIssueDesc("");
      const msg = `Issued Official Receipt ${data.receipt?.orNumber ?? ""}.`;
      setReceiptNotice(msg);
      toast.success(msg);
      await loadAll();
    } catch {
      const msg = "Network error while issuing Official Receipt";
      setIssueError(msg);
      toast.error(msg);
    } finally {
      setIssueBusy(false);
    }
  }

  async function submitVoidReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget || voidBusy) return;
    setVoidError(null);
    if (voidReason.trim().length < 5) {
      setVoidError("Void reason must be at least 5 characters.");
      return;
    }

    setVoidBusy(true);
    try {
      const res = await fetch(`/api/admin/receipts/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        const msg = d.error ?? "Void failed";
        setVoidError(msg);
        toast.error(msg);
        return;
      }
      const num = voidTarget.orNumber;
      setVoidTarget(null);
      const msg = `Official Receipt ${num} voided and reversed in ledger.`;
      setReceiptNotice(msg);
      toast.success(msg);
      await loadAll();
    } catch {
      const msg = "Network error while voiding Official Receipt";
      setVoidError(msg);
      toast.error(msg);
    } finally {
      setVoidBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
          {loadError}
        </p>
      )}

      <Card
        title="Financial Summary Report (Philippine Time)"
        action={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <InlineRefreshBadge visible={refreshing} />
            <a
              href={`/api/admin/reports/financial?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}&format=csv`}
              className="inline-flex min-h-6 items-center whitespace-nowrap rounded-lg border border-chiseled bg-paper px-3 py-1.5 font-semibold text-ink transition-colors hover:bg-travertine"
            >
              Export CSV
            </a>
            <a
              href={`/api/admin/reports/financial?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}&format=pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-6 items-center whitespace-nowrap rounded-lg bg-umber px-3 py-1.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
            >
              Print Summary PDF
            </a>
          </div>
        }
      >
        <div className="mb-5 flex flex-wrap items-end gap-3 text-sm">
          <div>
            <label htmlFor="fin-from" className="mb-1 block text-xs font-medium text-ink">
              From Date (PHT)
            </label>
            <input
              id="fin-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-xl border px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="fin-to" className="mb-1 block text-xs font-medium text-ink">
              To Date (PHT)
            </label>
            <input
              id="fin-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-xl border px-3 py-2"
            />
          </div>
        </div>

        {loading && !report ? (
          <SectionLoader label="Loading financial summary..." rows={3} />
        ) : (
          report && (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-olive/25 bg-olive-wash p-4">
                <div className="text-xs font-medium text-olive">Total Income</div>
                <div className="tabular-nums mt-1 font-serif text-xl font-medium text-olive">
                  {report.totals.incomeFormatted}
                </div>
              </div>
              <div className="rounded-xl border border-brass/30 bg-brass-wash p-4">
                <div className="text-xs font-medium text-brass-deep">Void Reversals</div>
                <div className="tabular-nums mt-1 font-serif text-xl font-medium text-brass-deep">
                  {report.totals.voidReversalFormatted}
                </div>
              </div>
              <div className="rounded-xl border border-crimson/25 bg-crimson-wash p-4">
                <div className="text-xs font-medium text-crimson-deep">Expenses</div>
                <div className="tabular-nums mt-1 font-serif text-xl font-medium text-crimson-deep">
                  {report.totals.expenseFormatted}
                </div>
              </div>
              <div className="rounded-xl border border-chiseled bg-travertine p-4">
                <div className="text-xs font-medium text-muted-stone">Net Balance</div>
                <div className="tabular-nums mt-1 font-serif text-xl font-medium text-ink">
                  {report.totals.netFormatted}
                </div>
              </div>
            </div>

            <div className="grid gap-6 text-xs md:grid-cols-2">
              <div className="rounded-xl border border-parchment bg-limestone p-4">
                <h3 className="mb-2.5 font-semibold text-ink-secondary">By Fund</h3>
                <ul className="divide-y divide-parchment">
                  {report.byFund.map((f) => (
                    <li key={f.fundId} className="flex justify-between py-2">
                      <span className="text-ink">{f.fundName}</span>
                      <span className="tabular-nums font-semibold text-ink">{f.netFormatted}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-parchment bg-limestone p-4">
                <h3 className="mb-2.5 font-semibold text-ink-secondary">By Channel</h3>
                <ul className="divide-y divide-parchment">
                  {report.byChannel.map((c, idx) => (
                    <li key={idx} className="flex justify-between py-2">
                      <span className="text-ink">
                        {c.paymentChannel} ({c.entryType})
                      </span>
                      <span className="tabular-nums font-semibold text-ink">{c.totalFormatted}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          )
        )}
      </Card>

      {canRecordExpense && (
        <Card title="Record Parish Expense">
          <form onSubmit={recordExpense} className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="exp-fund" className="mb-1 block text-xs font-medium text-ink">
                Fund Designation
              </label>
              <select
                id="exp-fund"
                value={expFundId}
                onChange={(e) => setExpFundId(e.target.value)}
                required
                className="w-full rounded-xl border px-3 py-2.5"
              >
                {funds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exp-cat" className="mb-1 block text-xs font-medium text-ink">
                Category
              </label>
              <input
                id="exp-cat"
                type="text"
                required
                minLength={2}
                maxLength={48}
                placeholder="Category (UTILITIES)"
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="w-full rounded-xl border px-3 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="exp-channel" className="mb-1 block text-xs font-medium text-ink">
                Disbursement Channel
              </label>
              <select
                id="exp-channel"
                value={expChannel}
                onChange={(e) => setExpChannel(e.target.value as typeof expChannel)}
                className="w-full rounded-xl border px-3 py-2.5"
              >
                <option value="CASH_DISBURSEMENT">Cash Disbursement</option>
                <option value="BANK_DISBURSEMENT">Bank Disbursement</option>
              </select>
            </div>
            <div>
              <label htmlFor="exp-pesos" className="mb-1 block text-xs font-medium text-ink">
                Amount (PHP)
              </label>
              <input
                id="exp-pesos"
                type="number"
                min="1"
                step="0.01"
                required
                placeholder="Amount (PHP)"
                value={expPesos}
                onChange={(e) => setExpPesos(e.target.value)}
                className="tabular-nums w-full rounded-xl border px-3 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="exp-desc" className="mb-1 block text-xs font-medium text-ink">
                Description
              </label>
              <input
                id="exp-desc"
                type="text"
                required
                minLength={3}
                maxLength={500}
                placeholder="Description"
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                className="w-full rounded-xl border px-3 py-2.5"
              />
            </div>
            <button
              type="submit"
              disabled={expSubmitting || funds.length === 0}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60 sm:col-span-2 lg:col-span-5 lg:justify-self-start"
            >
              {expSubmitting ? (
                <>
                  <Spinner className="h-4 w-4" />
                  <span>Posting...</span>
                </>
              ) : (
                "Post Expense"
              )}
            </button>
          </form>
          {expError && (
            <p role="alert" className="mt-3 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
              {expError}
            </p>
          )}
          {expNotice && (
            <p role="status" className="mt-3 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
              {expNotice}
            </p>
          )}
        </Card>
      )}

      <Card
        eyebrow="Append-Only Ledger"
        title="Ledger Entries & Expenses"
        subtitle="Audit every income, disbursement, void reversal, and adjustment entry. Expenses may only be corrected via counterbalancing reversal."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <InlineRefreshBadge visible={refreshing} />
            {canRecordExpense && (
              <button
                type="button"
                onClick={() => {
                  setAdjError(null);
                  setAdjOpen(true);
                }}
                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-travertine"
              >
                Post Adjustment
              </button>
            )}
          </div>
        }
      >
        {ledgerNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {ledgerNotice}
          </p>
        )}
        {loading ? (
          <SectionLoader label="Loading ledger entries..." rows={4} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-2.5 pr-4 font-semibold">Date</th>
                <th className="py-2.5 pr-4 font-semibold">Type</th>
                <th className="py-2.5 pr-4 font-semibold">Fund &amp; Channel</th>
                <th className="py-2.5 pr-4 font-semibold">Category &amp; Description</th>
                <th className="py-2.5 pr-4 font-semibold">Amount</th>
                {canRecordExpense && <th className="py-2.5 font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={canRecordExpense ? 6 : 5} className="py-8 text-center text-muted-stone">
                    No ledger entries recorded yet.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-limestone">
                    <td className="tabular-nums py-3 pr-4 whitespace-nowrap text-ink">
                      {entry.entryDate}
                    </td>
                    <td className="py-3 pr-4 font-medium text-ink">{entry.entryType}</td>
                    <td className="py-3 pr-4 text-ink-secondary">
                      <div>{entry.fundName ?? "Fund"}</div>
                      <div className="text-[11px] text-muted-stone">{entry.paymentChannel}</div>
                    </td>
                    <td className="py-3 pr-4 text-ink">
                      <span className="font-mono text-[11px] text-umber">{entry.category}</span>{" "}
                      <span>· {entry.description}</span>
                    </td>
                    <td
                      className={`tabular-nums py-3 pr-4 font-semibold ${
                        entry.amountCentavos < 0 ? "text-crimson-deep" : "text-olive"
                      }`}
                    >
                      {formatSignedPhp(entry.amountCentavos)}
                    </td>
                    {canRecordExpense && (
                      <td className="py-3">
                        {entry.entryType === "EXPENSE" ? (
                          entry.isReversed ? (
                            <span className="text-xs text-muted-stone">Reversed</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setReverseReason("");
                                setReverseError(null);
                                setReverseTarget(entry);
                              }}
                              className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-brass-deep px-3 py-1 text-xs font-semibold text-walnut-ink hover:opacity-90"
                            >
                              Reverse
                            </button>
                          )
                        ) : (
                          <span className="text-muted-stone">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        )}
      </Card>

      <Card
        title="Official Receipts (Append-Only; Void Only)"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <InlineRefreshBadge visible={refreshing} />
            {canIssueReceipt && (
              <button
                type="button"
                onClick={() => {
                  setIssueError(null);
                  setIssueOpen(true);
                }}
                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-umber px-4 py-1.5 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
              >
                Issue Official Receipt
              </button>
            )}
          </div>
        }
      >
        {receiptNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {receiptNotice}
          </p>
        )}
        {loading ? (
          <SectionLoader label="Loading official receipts..." rows={4} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-2.5 pr-4 font-semibold">OR Number</th>
                <th className="py-2.5 pr-4 font-semibold">Payer</th>
                <th className="py-2.5 pr-4 font-semibold">Source &amp; Fund</th>
                <th className="py-2.5 pr-4 font-semibold">Amount</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {receipts.map((r) => (
                <tr key={r.id} className="hover:bg-limestone">
                  <td className="tabular-nums py-3 pr-4 font-mono text-umber">{r.orNumber}</td>
                  <td className="py-3 pr-4 font-medium text-ink">{r.payerName}</td>
                  <td className="py-3 pr-4 text-muted-stone">
                    {r.sourceType}
                    {r.fundName ? ` · ${r.fundName}` : ""}
                  </td>
                  <td className="tabular-nums py-3 pr-4 font-medium">
                    PHP {(r.amountCentavos / 100).toFixed(2)}
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="py-3">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`/api/admin/receipts/${r.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-lg border border-chiseled bg-paper px-2.5 py-1 font-semibold text-ink transition-colors hover:bg-travertine"
                      >
                        PDF
                      </a>
                      {r.status === "ISSUED" && canVoidReceipt && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidReason("");
                            setVoidError(null);
                            setVoidTarget(r);
                          }}
                          className="inline-flex min-h-6 items-center whitespace-nowrap rounded-lg bg-crimson px-2.5 py-1 font-semibold text-walnut-ink transition-colors hover:bg-crimson-deep"
                        >
                          Void
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </Card>

      {reverseTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!reverseBusy) setReverseTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reverse-expense-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="reverse-expense-title" className="font-serif text-xl font-normal text-ink">
              Reverse Parish Expense
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              Posts a counterbalancing <span className="font-mono">ADJUSTMENT</span> credit of{" "}
              <strong className="text-ink">
                PHP {(Math.abs(reverseTarget.amountCentavos) / 100).toFixed(2)}
              </strong>{" "}
              for {reverseTarget.category} ({reverseTarget.description}).
            </p>
            <form onSubmit={submitReverseExpense} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="reverse-exp-reason" className="mb-1 block text-xs font-medium text-ink">
                  Mandatory Reversal Reason
                </label>
                <textarea
                  id="reverse-exp-reason"
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {reverseError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {reverseError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={reverseBusy}
                  onClick={() => setReverseTarget(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reverseBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {reverseBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Posting...</span>
                    </>
                  ) : (
                    "Confirm Reversal"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {adjOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!adjBusy) setAdjOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="post-adj-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="post-adj-title" className="font-serif text-xl font-normal text-ink">
              Post Ledger Adjustment
            </h2>
            <form onSubmit={submitAdjustment} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="adj-fund" className="mb-1 block text-xs font-medium text-ink">
                  Fund Designation
                </label>
                <select
                  id="adj-fund"
                  value={adjFundId}
                  onChange={(e) => setAdjFundId(e.target.value)}
                  required
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  {funds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="adj-dir" className="mb-1 block text-xs font-medium text-ink">
                    Direction
                  </label>
                  <select
                    id="adj-dir"
                    value={adjDirection}
                    onChange={(e) => setAdjDirection(e.target.value as "CREDIT" | "DEBIT")}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  >
                    <option value="CREDIT">Credit (+)</option>
                    <option value="DEBIT">Debit (-)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="adj-pesos" className="mb-1 block text-xs font-medium text-ink">
                    Amount (PHP)
                  </label>
                  <input
                    id="adj-pesos"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={adjPesos}
                    onChange={(e) => setAdjPesos(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="adj-cat" className="mb-1 block text-xs font-medium text-ink">
                    Category
                  </label>
                  <input
                    id="adj-cat"
                    type="text"
                    required
                    minLength={2}
                    value={adjCategory}
                    onChange={(e) => setAdjCategory(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="adj-channel" className="mb-1 block text-xs font-medium text-ink">
                    Channel
                  </label>
                  <select
                    id="adj-channel"
                    value={adjChannel}
                    onChange={(e) => setAdjChannel(e.target.value as typeof adjChannel)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  >
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="CASH_DISBURSEMENT">Cash Disbursement</option>
                    <option value="BANK_DISBURSEMENT">Bank Disbursement</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="adj-desc" className="mb-1 block text-xs font-medium text-ink">
                  Adjustment Reason / Notes
                </label>
                <textarea
                  id="adj-desc"
                  rows={2}
                  required
                  minLength={5}
                  value={adjDesc}
                  onChange={(e) => setAdjDesc(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {adjError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {adjError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={adjBusy}
                  onClick={() => setAdjOpen(false)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {adjBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Posting...</span>
                    </>
                  ) : (
                    "Save Adjustment"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {issueOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!issueBusy) setIssueOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="issue-or-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="issue-or-title" className="font-serif text-xl font-normal text-ink">
              Issue Standalone Official Receipt
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              Issues a sequential Official Receipt and posts income to the ledger for non-donation parish fees.
            </p>
            <form onSubmit={submitStandaloneReceipt} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="issue-or-source" className="mb-1 block text-xs font-medium text-ink">
                  Fee Source Type
                </label>
                <select
                  id="issue-or-source"
                  value={issueSourceType}
                  onChange={(e) => setIssueSourceType(e.target.value as typeof issueSourceType)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="SACRAMENT_FEE">Sacrament Stipend / Fee</option>
                  <option value="FACILITY_FEE">Facility Reservation Fee</option>
                  <option value="MASS_INTENTION">Mass Intention Stipend</option>
                  <option value="CERTIFICATE_FEE">Certificate Issuance Fee</option>
                </select>
              </div>
              <div>
                <label htmlFor="issue-or-fund" className="mb-1 block text-xs font-medium text-ink">
                  Fund Designation
                </label>
                <select
                  id="issue-or-fund"
                  value={issueFundId}
                  onChange={(e) => setIssueFundId(e.target.value)}
                  required
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  {funds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="issue-or-payer" className="mb-1 block text-xs font-medium text-ink">
                  Payer Full Name
                </label>
                <input
                  id="issue-or-payer"
                  type="text"
                  required
                  minLength={2}
                  value={issuePayerName}
                  onChange={(e) => setIssuePayerName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="issue-or-pesos" className="mb-1 block text-xs font-medium text-ink">
                    Amount (PHP)
                  </label>
                  <input
                    id="issue-or-pesos"
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={issuePesos}
                    onChange={(e) => setIssuePesos(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="issue-or-method" className="mb-1 block text-xs font-medium text-ink">
                    Payment Method
                  </label>
                  <select
                    id="issue-or-method"
                    value={issueMethod}
                    onChange={(e) => setIssueMethod(e.target.value as typeof issueMethod)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  >
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="GCASH">GCash</option>
                    <option value="MAYA">Maya</option>
                    <option value="QRPH">QRPh</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="issue-or-desc" className="mb-1 block text-xs font-medium text-ink">
                  Memo (optional)
                </label>
                <input
                  id="issue-or-desc"
                  type="text"
                  maxLength={300}
                  value={issueDesc}
                  onChange={(e) => setIssueDesc(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {issueError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {issueError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={issueBusy}
                  onClick={() => setIssueOpen(false)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issueBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {issueBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Issuing...</span>
                    </>
                  ) : (
                    "Issue Receipt"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {voidTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!voidBusy) setVoidTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="void-receipt-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="void-receipt-title" className="font-serif text-xl font-normal text-ink">
              Void Official Receipt ({voidTarget.orNumber})
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              Payer: <strong className="text-ink">{voidTarget.payerName}</strong> · PHP{" "}
              {(voidTarget.amountCentavos / 100).toFixed(2)}. This permanently voids the OR, reverses its income in the ledger, and voids any linked donation.
            </p>
            <form onSubmit={submitVoidReceipt} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="void-receipt-reason" className="mb-1 block text-xs font-medium text-ink">
                  Mandatory Void Reason
                </label>
                <textarea
                  id="void-receipt-reason"
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {voidError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {voidError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={voidBusy}
                  onClick={() => setVoidTarget(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={voidBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-crimson px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-crimson-deep disabled:opacity-60"
                >
                  {voidBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Voiding...</span>
                    </>
                  ) : (
                    "Confirm Void"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
