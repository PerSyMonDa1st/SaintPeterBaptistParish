"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import {
  AdminWorkspaceBar,
  type WorkspaceSectionTab,
  useWorkspaceSection,
} from "@/components/admin/workspace-bar";
import { Card, StatusBadge } from "@/components/ui/card";
import {
  FormAlert,
  FormField,
  FormModal,
  Input,
  Select,
  Textarea,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  omitFieldError,
  parseApiFormError,
  parsePositiveCentavos,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";

const FINANCE_SECTIONS = ["summary", "expenses", "ledger", "receipts"] as const;

type ExpenseField = "fundId" | "category" | "paymentChannel" | "amountCentavos" | "description";
type ReasonField = "reason";
type AdjustmentField = "fundId" | "amountCentavos" | "category" | "paymentChannel" | "description";
type IssueReceiptField = "sourceType" | "fundId" | "payerName" | "amountCentavos" | "paymentMethod" | "description";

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
    adjustmentCentavos?: number;
    adjustmentFormatted?: string;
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
  report: ReportSummary | null;
  entries: LedgerEntryRow[];
  receipts: ReceiptRow[];
  funds: FundOption[];
  canRecordExpense: boolean;
  canIssueReceipt: boolean;
  canVoidReceipt: boolean;
}

export default function AdminFinancePage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canViewReports = sessionUser ? hasCapability(sessionUser.role, "finance:reports") : false;
  const canViewLedger =
    canViewReports || (sessionUser ? hasCapability(sessionUser.role, "finance:expenses") : false);
  const canViewReceipts = sessionUser ? hasCapability(sessionUser.role, "receipts:read") : false;
  const canRead = canViewReports || canViewLedger || canViewReceipts;
  const canRecordExpenseCap = sessionUser ? hasCapability(sessionUser.role, "finance:expenses") : false;
  const canIssueReceiptCap = sessionUser
    ? hasCapability(sessionUser.role, "giving:walkin") ||
      hasCapability(sessionUser.role, "finance:expenses")
    : false;
  const canVoidReceiptCap = sessionUser ? hasCapability(sessionUser.role, "receipts:void") : false;

  const [fromDate, setFromDate] = useState(() => `${todayPhtDateString().slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(() => todayPhtDateString());
  const defaultCache = canRead
    ? getCached<FinanceCacheData>(
        `admin:finance:${sessionUser?.role ?? "anon"}:${todayPhtDateString().slice(0, 7)}-01:${todayPhtDateString()}`
      )
    : undefined;

  const [report, setReport] = useState<ReportSummary | null>(() => defaultCache?.report ?? null);
  const [entries, setEntries] = useState<LedgerEntryRow[]>(() => defaultCache?.entries ?? []);
  const [receipts, setReceipts] = useState<ReceiptRow[]>(() => defaultCache?.receipts ?? []);
  const [funds, setFunds] = useState<FundOption[]>(() => defaultCache?.funds ?? []);
  const [canRecordExpense, setCanRecordExpense] = useState(
    () => defaultCache?.canRecordExpense ?? canRecordExpenseCap
  );
  const [canIssueReceipt, setCanIssueReceipt] = useState(
    () => defaultCache?.canIssueReceipt ?? canIssueReceiptCap
  );
  const [canVoidReceipt, setCanVoidReceipt] = useState(
    () => defaultCache?.canVoidReceipt ?? canVoidReceiptCap
  );
  const [loading, setLoading] = useState(canRead && !defaultCache);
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
  const [activeSection, selectSection] = useWorkspaceSection(FINANCE_SECTIONS);
  const [expError, setExpError] = useState<string | null>(null);
  const [expFieldErrors, setExpFieldErrors] = useState<FieldErrors<ExpenseField>>({});
  const [expNotice, setExpNotice] = useState<string | null>(null);
  const [ledgerNotice, setLedgerNotice] = useState<string | null>(null);
  const [receiptNotice, setReceiptNotice] = useState<string | null>(null);
  const [receiptPdfUrl, setReceiptPdfUrl] = useState<string | null>(null);

  // Reverse Expense modal
  const [reverseTarget, setReverseTarget] = useState<LedgerEntryRow | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseBusy, setReverseBusy] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [reverseFieldErrors, setReverseFieldErrors] = useState<FieldErrors<ReasonField>>({});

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
  const [adjFieldErrors, setAdjFieldErrors] = useState<FieldErrors<AdjustmentField>>({});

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
  const [issueFieldErrors, setIssueFieldErrors] = useState<FieldErrors<IssueReceiptField>>({});

  // Void Official Receipt modal
  const [voidTarget, setVoidTarget] = useState<ReceiptRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voidFieldErrors, setVoidFieldErrors] = useState<FieldErrors<ReasonField>>({});

  const resetAdjModal = useCallback(
    (fallbackFundId?: string) => {
      setAdjFundId(fallbackFundId ?? funds[0]?.id ?? "");
      setAdjCategory("RECONCILIATION");
      setAdjChannel("BANK_TRANSFER");
      setAdjDirection("CREDIT");
      setAdjPesos("");
      setAdjDesc("");
      setAdjError(null);
      setAdjFieldErrors({});
    },
    [funds]
  );

  const openAdjModal = useCallback(() => {
    resetAdjModal();
    setAdjOpen(true);
  }, [resetAdjModal]);

  const closeAdjModal = useCallback(() => {
    setAdjOpen(false);
    resetAdjModal();
  }, [resetAdjModal]);

  const resetIssueModal = useCallback(
    (fallbackFundId?: string) => {
      setIssueSourceType("SACRAMENT_FEE");
      setIssueFundId(fallbackFundId ?? funds[0]?.id ?? "");
      setIssuePayerName("");
      setIssuePesos("");
      setIssueMethod("CASH");
      setIssueDesc("");
      setIssueError(null);
      setIssueFieldErrors({});
    },
    [funds]
  );

  const openIssueModal = useCallback(() => {
    resetIssueModal();
    setIssueOpen(true);
  }, [resetIssueModal]);

  const closeIssueModal = useCallback(() => {
    setIssueOpen(false);
    resetIssueModal();
  }, [resetIssueModal]);

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      if (!canRead) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (canViewReports && fromDate && toDate && fromDate > toDate) {
        setLoadError("From Date cannot be later than To Date.");
        setLoading(false);
        setRefreshing(false);
        return;
      }
      setLoadError(null);
      const cacheKey = `admin:finance:${sessionUser?.role ?? "anon"}:${fromDate}:${toDate}`;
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
        const [rRes, lRes, rcptRes, fRes] = await Promise.all([
          canViewReports
            ? fetch(
                `/api/admin/reports/financial?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`,
                { signal }
              )
            : Promise.resolve(null),
          canViewLedger ? fetch("/api/admin/ledger/expenses", { signal }) : Promise.resolve(null),
          canViewReceipts && !canViewLedger
            ? fetch("/api/admin/receipts", { signal })
            : Promise.resolve(null),
          canViewLedger || canIssueReceiptCap
            ? fetch("/api/admin/funds", { signal })
            : Promise.resolve(null),
        ]);

        if ([rRes, lRes, rcptRes, fRes].some((r) => r?.status === 401)) {
          redirectToAdminLogin();
          return;
        }
        if (rRes && !rRes.ok) {
          const d = (await rRes.json().catch(() => ({}))) as { error?: string };
          setLoadError(d.error ?? "Failed to load financial report");
          return;
        }
        if (lRes && !lRes.ok) {
          const d = (await lRes.json().catch(() => ({}))) as { error?: string };
          setLoadError(d.error ?? "Failed to load ledger entries");
          return;
        }
        if (rcptRes && !rcptRes.ok) {
          const d = (await rcptRes.json().catch(() => ({}))) as { error?: string };
          setLoadError(d.error ?? "Failed to load official receipts");
          return;
        }
        if (fRes && !fRes.ok) {
          const d = (await fRes.json().catch(() => ({}))) as { error?: string };
          setLoadError(d.error ?? "Failed to load parish funds");
          return;
        }

        const rJson = rRes ? ((await rRes.json()) as ReportSummary) : null;
        const lJson = lRes
          ? ((await lRes.json()) as {
              entries: LedgerEntryRow[];
              receipts: ReceiptRow[];
              canRecordExpense?: boolean;
              canIssueReceipt?: boolean;
              canVoidReceipt?: boolean;
            })
          : null;
        const rcptJson = rcptRes
          ? ((await rcptRes.json()) as {
              receipts: ReceiptRow[];
              canIssueReceipt?: boolean;
              canVoidReceipt?: boolean;
            })
          : null;
        const fJson = fRes ? ((await fRes.json()) as { funds: FundOption[] }) : null;

        if (signal?.aborted) return;

        const activeFunds = fJson ? fJson.funds.filter((f) => f.isActive) : [];
        const payload: FinanceCacheData = {
          report: rJson,
          entries: lJson?.entries ?? [],
          receipts: lJson?.receipts ?? rcptJson?.receipts ?? [],
          funds: activeFunds,
          canRecordExpense: lJson?.canRecordExpense ?? canRecordExpenseCap,
          canIssueReceipt: lJson?.canIssueReceipt ?? rcptJson?.canIssueReceipt ?? canIssueReceiptCap,
          canVoidReceipt: lJson?.canVoidReceipt ?? rcptJson?.canVoidReceipt ?? canVoidReceiptCap,
        };
        setCached(cacheKey, payload);

        setReport(payload.report);
        setEntries(payload.entries);
        setReceipts(payload.receipts);
        setCanRecordExpense(payload.canRecordExpense);
        setCanIssueReceipt(payload.canIssueReceipt);
        setCanVoidReceipt(payload.canVoidReceipt);
        if (fJson) {
          setFunds(activeFunds);
          setExpFundId((prev) =>
            prev && activeFunds.some((f) => f.id === prev) ? prev : (activeFunds[0]?.id ?? "")
          );
          setAdjFundId((prev) =>
            prev && activeFunds.some((f) => f.id === prev) ? prev : (activeFunds[0]?.id ?? "")
          );
          setIssueFundId((prev) =>
            prev && activeFunds.some((f) => f.id === prev) ? prev : (activeFunds[0]?.id ?? "")
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError("Network error while loading finance workspace");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      canRead,
      canViewReports,
      canViewLedger,
      canViewReceipts,
      canRecordExpenseCap,
      canIssueReceiptCap,
      canVoidReceiptCap,
      fromDate,
      toDate,
      sessionUser?.role,
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);

  async function recordExpense(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (expSubmitting) return;
    const formEl = e.currentTarget;
    setExpError(null);
    setExpNotice(null);

    const trimmedCat = expCategory.trim();
    const trimmedDesc = expDesc.trim();
    const nextErrors: FieldErrors<ExpenseField> = {};

    if (!expFundId) {
      nextErrors.fundId = "Please select a fund designation.";
    }
    if (trimmedCat.length < 2 || trimmedCat.length > 48) {
      nextErrors.category = "Category must be 2 to 48 characters.";
    }
    const centavos = parsePositiveCentavos(expPesos, 1);
    if (centavos === null) {
      nextErrors.amountCentavos = "Expense amount must be greater than PHP 0.00.";
    }
    if (trimmedDesc.length < 3 || trimmedDesc.length > 500) {
      nextErrors.description = "Description must be 3 to 500 characters.";
    }

    if (Object.keys(nextErrors).length > 0 || centavos === null) {
      setExpFieldErrors(nextErrors);
      setExpError(
        nextErrors.amountCentavos ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setExpFieldErrors({});
    setExpSubmitting(true);
    try {
      const res = await fetch("/api/admin/ledger/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId: expFundId,
          category: trimmedCat,
          paymentChannel: expChannel,
          amountCentavos: centavos,
          description: trimmedDesc,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as {
          error?: string;
          details?: Record<string, string[]>;
        };
        const parsed = parseApiFormError<ExpenseField>(d, {
          fallback: "Failed to record expense",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            fundId: "fundId",
            category: "category",
            paymentChannel: "paymentChannel",
            amountCentavos: "amountCentavos",
            description: "description",
          },
        });
        setExpFieldErrors(parsed.fieldErrors);
        setExpError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setExpFieldErrors({});
      setExpPesos("");
      setExpDesc("");
      setExpNotice("Expense entry recorded in financial ledger.");
      toast.success("Expense entry recorded in financial ledger.");
      invalidateCache("admin:finance:");
      invalidateCache("admin:giving");
      invalidateCache("admin:audit");
      await loadAll();
    } catch {
      const msg = "Network error while recording expense";
      setExpError(msg);
      toast.error(msg);
    } finally {
      setExpSubmitting(false);
    }
  }

  async function submitReverseExpense(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reverseTarget || reverseBusy) return;
    const formEl = e.currentTarget;
    setReverseError(null);
    const trimmedReason = reverseReason.trim();
    if (trimmedReason.length < 5 || trimmedReason.length > 500) {
      const msg =
        trimmedReason.length < 5
          ? "Reversal reason must be at least 5 characters."
          : "Reversal reason must be 500 characters or fewer.";
      setReverseFieldErrors({ reason: msg });
      setReverseError(msg);
      focusFirstInvalidField(formEl);
      return;
    }

    setReverseFieldErrors({});
    setReverseBusy(true);
    try {
      const res = await fetch("/api/admin/ledger/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reverseEntryId: reverseTarget.id,
          reason: trimmedReason,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<ReasonField>(data, {
          fallback: "Failed to reverse expense entry",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: { reason: "reason" },
        });
        setReverseFieldErrors(parsed.fieldErrors);
        setReverseError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setReverseFieldErrors({});
      setReverseTarget(null);
      const msg = "Counterbalancing adjustment entry posted for reversed expense.";
      setLedgerNotice(msg);
      toast.success(msg);
      invalidateCache("admin:finance:");
      invalidateCache("admin:giving");
      invalidateCache("admin:audit");
      await loadAll();
    } catch {
      const msg = "Network error while reversing expense";
      setReverseError(msg);
      toast.error(msg);
    } finally {
      setReverseBusy(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (adjBusy) return;
    const formEl = e.currentTarget;
    setAdjError(null);

    const trimmedCat = adjCategory.trim();
    const trimmedDesc = adjDesc.trim();
    const nextErrors: FieldErrors<AdjustmentField> = {};

    if (!adjFundId) {
      nextErrors.fundId = "Please select a fund designation.";
    }
    const absCentavos = parsePositiveCentavos(adjPesos, 1);
    if (absCentavos === null) {
      nextErrors.amountCentavos = "Adjustment amount must be greater than PHP 0.00.";
    }
    if (trimmedCat.length < 2 || trimmedCat.length > 48) {
      nextErrors.category = "Category must be 2 to 48 characters.";
    }
    if (trimmedDesc.length < 5 || trimmedDesc.length > 500) {
      nextErrors.description = "Description must be 5 to 500 characters.";
    }

    if (Object.keys(nextErrors).length > 0 || absCentavos === null) {
      setAdjFieldErrors(nextErrors);
      setAdjError(
        nextErrors.amountCentavos ??
          nextErrors.description ??
          "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setAdjFieldErrors({});
    setAdjBusy(true);
    try {
      const signed = adjDirection === "DEBIT" ? -absCentavos : absCentavos;
      const res = await fetch("/api/admin/ledger/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId: adjFundId,
          category: trimmedCat,
          paymentChannel: adjChannel,
          amountCentavos: signed,
          description: trimmedDesc,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<AdjustmentField>(data, {
          fallback: "Failed to post adjustment",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            fundId: "fundId",
            amountCentavos: "amountCentavos",
            category: "category",
            paymentChannel: "paymentChannel",
            description: "description",
          },
        });
        setAdjFieldErrors(parsed.fieldErrors);
        setAdjError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      closeAdjModal();
      setLedgerNotice("Ledger adjustment entry posted.");
      toast.success("Ledger adjustment entry posted.");
      invalidateCache("admin:finance:");
      invalidateCache("admin:giving");
      invalidateCache("admin:audit");
      await loadAll();
    } catch {
      const msg = "Network error while posting ledger adjustment";
      setAdjError(msg);
      toast.error(msg);
    } finally {
      setAdjBusy(false);
    }
  }

  async function submitStandaloneReceipt(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (issueBusy) return;
    const formEl = e.currentTarget;
    setIssueError(null);

    const trimmedPayer = issuePayerName.trim();
    const trimmedDesc = issueDesc.trim();
    const nextErrors: FieldErrors<IssueReceiptField> = {};

    if (!issueFundId) {
      nextErrors.fundId = "Please select a fund designation.";
    }
    if (trimmedPayer.length < 2 || trimmedPayer.length > 160) {
      nextErrors.payerName = "Payer name must be 2 to 160 characters.";
    }
    const centavos = parsePositiveCentavos(issuePesos, 1);
    if (centavos === null) {
      nextErrors.amountCentavos = "Receipt amount must be greater than PHP 0.00.";
    }
    if (trimmedDesc.length > 300) {
      nextErrors.description = "Memo must be 300 characters or fewer.";
    }

    if (Object.keys(nextErrors).length > 0 || centavos === null) {
      setIssueFieldErrors(nextErrors);
      setIssueError(
        nextErrors.amountCentavos ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setIssueFieldErrors({});
    setIssueBusy(true);
    try {
      const res = await fetch("/api/admin/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: issueSourceType,
          fundId: issueFundId,
          payerName: trimmedPayer,
          amountCentavos: centavos,
          paymentMethod: issueMethod,
          description: trimmedDesc || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
        receipt?: { orNumber: string };
        receiptPdfUrl?: string;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<IssueReceiptField>(data, {
          fallback: "Failed to issue Official Receipt",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            sourceType: "sourceType",
            fundId: "fundId",
            payerName: "payerName",
            amountCentavos: "amountCentavos",
            paymentMethod: "paymentMethod",
            description: "description",
          },
        });
        setIssueFieldErrors(parsed.fieldErrors);
        setIssueError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      closeIssueModal();
      const msg = `Issued Official Receipt ${data.receipt?.orNumber ?? ""}.`;
      setReceiptNotice(msg);
      setReceiptPdfUrl(data.receiptPdfUrl ?? null);
      toast.success(msg);
      invalidateCache("admin:finance:");
      invalidateCache("admin:giving");
      invalidateCache("admin:audit");
      await loadAll();
    } catch {
      const msg = "Network error while issuing Official Receipt";
      setIssueError(msg);
      toast.error(msg);
    } finally {
      setIssueBusy(false);
    }
  }

  async function submitVoidReceipt(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!voidTarget || voidBusy) return;
    const formEl = e.currentTarget;
    setVoidError(null);
    const trimmedReason = voidReason.trim();
    if (trimmedReason.length < 5 || trimmedReason.length > 500) {
      const msg =
        trimmedReason.length < 5
          ? "Void reason must be at least 5 characters."
          : "Void reason must be 500 characters or fewer.";
      setVoidFieldErrors({ reason: msg });
      setVoidError(msg);
      focusFirstInvalidField(formEl);
      return;
    }

    setVoidFieldErrors({});
    setVoidBusy(true);
    try {
      const res = await fetch(`/api/admin/receipts/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: trimmedReason }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as {
          error?: string;
          details?: Record<string, string[]>;
        };
        const parsed = parseApiFormError<ReasonField>(d, {
          fallback: "Void failed",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: { reason: "reason" },
        });
        setVoidFieldErrors(parsed.fieldErrors);
        setVoidError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      const num = voidTarget.orNumber;
      setVoidFieldErrors({});
      setVoidTarget(null);
      const msg = `Official Receipt ${num} voided and reversed in ledger.`;
      setReceiptNotice(msg);
      setReceiptPdfUrl(null);
      toast.success(msg);
      invalidateCache("admin:finance:");
      invalidateCache("admin:giving");
      invalidateCache("admin:audit");
      await loadAll();
    } catch {
      const msg = "Network error while voiding Official Receipt";
      setVoidError(msg);
      toast.error(msg);
    } finally {
      setVoidBusy(false);
    }
  }

  if (!canRead) {
    return (
      <AccessRestrictedCard message="You do not have permission to access financial ledger reports or official receipts." />
    );
  }

  const financeSections: WorkspaceSectionTab[] = [
    ...(canViewReports ? [{ id: "summary", label: "Summary Report" }] : []),
    ...(canRecordExpense ? [{ id: "expenses", label: "Record Expense" }] : []),
    ...(canViewLedger ? [{ id: "ledger", label: "Ledger & Expenses", count: entries.length }] : []),
    ...(canViewReceipts || canViewLedger
      ? [{ id: "receipts", label: "Official Receipts", count: receipts.length }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <AdminWorkspaceBar
        eyebrow="Parish Accounting"
        title="Financial Reports, Ledger & Receipts"
        subtitle="Review Philippine-time fund summaries, record parish disbursements, audit ledger entries, and manage Official Receipts."
        activeSection={activeSection}
        onSelect={selectSection}
        sections={financeSections}
      />

      {loadError && <FormAlert tone="error">{loadError}</FormAlert>}

      {canViewReports && (activeSection === "all" || activeSection === "summary") && (
      <Card
        title="Financial Summary Report (Philippine Time)"
        action={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <InlineRefreshBadge visible={refreshing} />
            <a
              href={`/api/admin/reports/financial?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}&format=csv`}
              aria-disabled={dateRangeInvalid || undefined}
              onClick={(e) => {
                if (dateRangeInvalid) e.preventDefault();
              }}
              className={`inline-flex min-h-6 items-center whitespace-nowrap rounded-lg border border-chiseled bg-paper px-3 py-1.5 font-semibold text-ink transition-colors hover:bg-travertine ${
                dateRangeInvalid ? "cursor-not-allowed opacity-50" : ""
              }`}
            >
              Export CSV
            </a>
            <a
              href={`/api/admin/reports/financial?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}&format=pdf`}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={dateRangeInvalid || undefined}
              onClick={(e) => {
                if (dateRangeInvalid) e.preventDefault();
              }}
              className={`inline-flex min-h-6 items-center whitespace-nowrap rounded-lg bg-umber px-3 py-1.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover ${
                dateRangeInvalid ? "cursor-not-allowed opacity-50" : ""
              }`}
            >
              Print Summary PDF
            </a>
          </div>
        }
      >
        <div className="mb-5 flex flex-wrap items-start gap-3 text-sm">
          <FormField id="fin-from" label="From Date (PHT)">
            <Input
              id="fin-from"
              type="date"
              uiSize="sm"
              max={toDate || undefined}
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </FormField>
          <FormField
            id="fin-to"
            label="To Date (PHT)"
            error={dateRangeInvalid ? "To Date must be on or after From Date." : undefined}
          >
            <Input
              id="fin-to"
              type="date"
              uiSize="sm"
              min={fromDate || undefined}
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              invalid={dateRangeInvalid}
              aria-describedby={getFieldDescribedBy(
                "fin-to",
                dateRangeInvalid ? "To Date must be on or after From Date." : undefined
              )}
            />
          </FormField>
        </div>

        {loading && !report ? (
          <SectionLoader label="Loading financial summary..." rows={3} />
        ) : (
          report && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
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
              <div className="rounded-xl border border-chiseled bg-limestone p-4">
                <div className="text-xs font-medium text-muted-stone">Adjustments</div>
                <div className="tabular-nums mt-1 font-serif text-xl font-medium text-ink">
                  {report.totals.adjustmentFormatted ?? "PHP 0.00"}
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
      )}

      {canRecordExpense && (activeSection === "all" || activeSection === "expenses") && (
        <Card title="Record Parish Expense">
          <form
            onSubmit={recordExpense}
            noValidate
            className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-6"
          >
            <FormField
              id="exp-fund"
              label="Fund Designation"
              required
              className="lg:col-span-2"
              error={expFieldErrors.fundId}
            >
              <Select
                id="exp-fund"
                value={expFundId}
                onChange={(e) => {
                  setExpFundId(e.target.value);
                  setExpFieldErrors((prev) => omitFieldError(prev, "fundId"));
                }}
                required
                invalid={Boolean(expFieldErrors.fundId)}
                aria-describedby={getFieldDescribedBy("exp-fund", expFieldErrors.fundId)}
              >
                {funds.length === 0 && (
                  <option value="" disabled>
                    No active funds available
                  </option>
                )}
                {funds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              id="exp-cat"
              label="Category"
              required
              className="lg:col-span-2"
              error={expFieldErrors.category}
            >
              <Input
                id="exp-cat"
                type="text"
                required
                minLength={2}
                maxLength={48}
                placeholder="Category (UTILITIES)"
                value={expCategory}
                onChange={(e) => {
                  setExpCategory(e.target.value);
                  setExpFieldErrors((prev) => omitFieldError(prev, "category"));
                }}
                invalid={Boolean(expFieldErrors.category)}
                aria-describedby={getFieldDescribedBy("exp-cat", expFieldErrors.category)}
              />
            </FormField>

            <FormField
              id="exp-channel"
              label="Disbursement Channel"
              className="lg:col-span-2"
              error={expFieldErrors.paymentChannel}
            >
              <Select
                id="exp-channel"
                value={expChannel}
                onChange={(e) => {
                  setExpChannel(e.target.value as typeof expChannel);
                  setExpFieldErrors((prev) => omitFieldError(prev, "paymentChannel"));
                }}
                invalid={Boolean(expFieldErrors.paymentChannel)}
                aria-describedby={getFieldDescribedBy(
                  "exp-channel",
                  expFieldErrors.paymentChannel
                )}
              >
                <option value="CASH_DISBURSEMENT">Cash Disbursement</option>
                <option value="BANK_DISBURSEMENT">Bank Disbursement</option>
              </Select>
            </FormField>

            <FormField
              id="exp-pesos"
              label="Amount (PHP)"
              required
              className="lg:col-span-2"
              error={expFieldErrors.amountCentavos}
            >
              <Input
                id="exp-pesos"
                type="number"
                min="0.01"
                max={1_000_000_000}
                step="0.01"
                required
                leftAdornment="₱"
                hideNumberSpinners
                placeholder="Amount (PHP)"
                value={expPesos}
                onChange={(e) => {
                  setExpPesos(e.target.value);
                  setExpFieldErrors((prev) => omitFieldError(prev, "amountCentavos"));
                }}
                invalid={Boolean(expFieldErrors.amountCentavos)}
                aria-describedby={getFieldDescribedBy(
                  "exp-pesos",
                  expFieldErrors.amountCentavos
                )}
                className="tabular-nums"
              />
            </FormField>

            <FormField
              id="exp-desc"
              label="Description"
              required
              className="sm:col-span-2 lg:col-span-4"
              error={expFieldErrors.description}
            >
              <Input
                id="exp-desc"
                type="text"
                required
                minLength={3}
                maxLength={500}
                placeholder="Description"
                value={expDesc}
                onChange={(e) => {
                  setExpDesc(e.target.value);
                  setExpFieldErrors((prev) => omitFieldError(prev, "description"));
                }}
                invalid={Boolean(expFieldErrors.description)}
                aria-describedby={getFieldDescribedBy(
                  "exp-desc",
                  expFieldErrors.description
                )}
              />
            </FormField>

            <button
              type="submit"
              disabled={expSubmitting || funds.length === 0}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60 sm:col-span-2 lg:col-span-6 lg:justify-self-start"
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
            <FormAlert tone="error" className="mt-3">
              {expError}
            </FormAlert>
          )}
          {expNotice && (
            <FormAlert tone="success" className="mt-3">
              {expNotice}
            </FormAlert>
          )}
        </Card>
      )}

      {canViewLedger && (activeSection === "all" || activeSection === "ledger") && (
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
                onClick={openAdjModal}
                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-travertine"
              >
                Post Adjustment
              </button>
            )}
          </div>
        }
      >
        {ledgerNotice && (
          <FormAlert tone="success" className="mb-4">
            {ledgerNotice}
          </FormAlert>
        )}
        {loading ? (
          <SectionLoader label="Loading ledger entries..." rows={4} />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Ledger entries table">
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
                                setReverseFieldErrors({});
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
      )}

      {(canViewReceipts || canViewLedger) &&
        (activeSection === "all" || activeSection === "receipts") && (
      <Card
        title="Official Receipts (Append-Only; Void Only)"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <InlineRefreshBadge visible={refreshing} />
            {canIssueReceipt && (
              <button
                type="button"
                onClick={openIssueModal}
                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-umber px-4 py-1.5 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
              >
                Issue Official Receipt
              </button>
            )}
          </div>
        }
      >
        {receiptNotice && (
          <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            <span>{receiptNotice}</span>
            {receiptPdfUrl && (
              <a
                href={receiptPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="whitespace-nowrap rounded-lg bg-olive px-3 py-1 font-semibold text-walnut-ink hover:opacity-90"
              >
                Print PDF
              </a>
            )}
          </div>
        )}
        {loading ? (
          <SectionLoader label="Loading official receipts..." rows={4} />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Official receipts table">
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
              {receipts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-stone">
                    No official receipts issued yet.
                  </td>
                </tr>
              ) : (
              receipts.map((r) => (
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
                            setVoidFieldErrors({});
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
              ))
              )}
            </tbody>
          </table>
          </div>
        )}
      </Card>
      )}

      <FormModal
        open={reverseTarget !== null}
        title="Reverse Parish Expense"
        subtitle={
          reverseTarget
            ? `Posts a counterbalancing ADJUSTMENT credit of PHP ${(Math.abs(reverseTarget.amountCentavos) / 100).toFixed(2)} for ${reverseTarget.category} (${reverseTarget.description}).`
            : undefined
        }
        onClose={() => {
          setReverseFieldErrors({});
          setReverseError(null);
          setReverseTarget(null);
        }}
        busy={reverseBusy}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={reverseBusy}
              onClick={() => {
                setReverseFieldErrors({});
                setReverseError(null);
                setReverseTarget(null);
              }}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reverse-expense-form"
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
          </>
        }
      >
        <form
          id="reverse-expense-form"
          onSubmit={submitReverseExpense}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="reverse-exp-reason"
            label="Mandatory Reversal Reason"
            required
            hint="Minimum 5 characters."
            charCount={{ current: reverseReason.length, max: 500 }}
            error={reverseFieldErrors.reason}
          >
            <Textarea
              id="reverse-exp-reason"
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={reverseReason}
              onChange={(e) => {
                setReverseReason(e.target.value);
                setReverseFieldErrors((prev) => omitFieldError(prev, "reason"));
              }}
              invalid={Boolean(reverseFieldErrors.reason)}
              aria-describedby={getFieldDescribedBy(
                "reverse-exp-reason",
                reverseFieldErrors.reason,
                "Minimum 5 characters."
              )}
            />
          </FormField>

          {reverseError && <FormAlert tone="error">{reverseError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={adjOpen}
        title="Post Ledger Adjustment"
        onClose={closeAdjModal}
        busy={adjBusy}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={adjBusy}
              onClick={closeAdjModal}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="post-adj-form"
              disabled={adjBusy || funds.length === 0}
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
          </>
        }
      >
        <form
          id="post-adj-form"
          onSubmit={submitAdjustment}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="adj-fund"
            label="Fund Designation"
            required
            error={adjFieldErrors.fundId}
          >
            <Select
              id="adj-fund"
              value={adjFundId}
              onChange={(e) => {
                setAdjFundId(e.target.value);
                setAdjFieldErrors((prev) => omitFieldError(prev, "fundId"));
              }}
              required
              invalid={Boolean(adjFieldErrors.fundId)}
              aria-describedby={getFieldDescribedBy("adj-fund", adjFieldErrors.fundId)}
            >
              {funds.length === 0 && (
                <option value="" disabled>
                  No active funds available
                </option>
              )}
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="adj-dir" label="Direction">
              <Select
                id="adj-dir"
                value={adjDirection}
                onChange={(e) => setAdjDirection(e.target.value as "CREDIT" | "DEBIT")}
              >
                <option value="CREDIT">Credit (+)</option>
                <option value="DEBIT">Debit (-)</option>
              </Select>
            </FormField>

            <FormField
              id="adj-pesos"
              label="Amount (PHP)"
              required
              error={adjFieldErrors.amountCentavos}
            >
              <Input
                id="adj-pesos"
                type="number"
                min="0.01"
                max={1_000_000_000}
                step="0.01"
                required
                leftAdornment="₱"
                hideNumberSpinners
                value={adjPesos}
                onChange={(e) => {
                  setAdjPesos(e.target.value);
                  setAdjFieldErrors((prev) => omitFieldError(prev, "amountCentavos"));
                }}
                invalid={Boolean(adjFieldErrors.amountCentavos)}
                aria-describedby={getFieldDescribedBy(
                  "adj-pesos",
                  adjFieldErrors.amountCentavos
                )}
                className="tabular-nums"
              />
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="adj-cat"
              label="Category"
              required
              error={adjFieldErrors.category}
            >
              <Input
                id="adj-cat"
                type="text"
                required
                minLength={2}
                maxLength={48}
                value={adjCategory}
                onChange={(e) => {
                  setAdjCategory(e.target.value);
                  setAdjFieldErrors((prev) => omitFieldError(prev, "category"));
                }}
                invalid={Boolean(adjFieldErrors.category)}
                aria-describedby={getFieldDescribedBy("adj-cat", adjFieldErrors.category)}
              />
            </FormField>

            <FormField
              id="adj-channel"
              label="Channel"
              error={adjFieldErrors.paymentChannel}
            >
              <Select
                id="adj-channel"
                value={adjChannel}
                onChange={(e) => {
                  setAdjChannel(e.target.value as typeof adjChannel);
                  setAdjFieldErrors((prev) => omitFieldError(prev, "paymentChannel"));
                }}
                invalid={Boolean(adjFieldErrors.paymentChannel)}
                aria-describedby={getFieldDescribedBy(
                  "adj-channel",
                  adjFieldErrors.paymentChannel
                )}
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
                <option value="CASH_DISBURSEMENT">Cash Disbursement</option>
                <option value="BANK_DISBURSEMENT">Bank Disbursement</option>
              </Select>
            </FormField>
          </div>

          <FormField
            id="adj-desc"
            label="Adjustment Reason / Notes"
            required
            hint="Minimum 5 characters."
            charCount={{ current: adjDesc.length, max: 500 }}
            error={adjFieldErrors.description}
          >
            <Textarea
              id="adj-desc"
              rows={2}
              required
              minLength={5}
              maxLength={500}
              value={adjDesc}
              onChange={(e) => {
                setAdjDesc(e.target.value);
                setAdjFieldErrors((prev) => omitFieldError(prev, "description"));
              }}
              invalid={Boolean(adjFieldErrors.description)}
              aria-describedby={getFieldDescribedBy(
                "adj-desc",
                adjFieldErrors.description,
                "Minimum 5 characters."
              )}
            />
          </FormField>

          {adjError && <FormAlert tone="error">{adjError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={issueOpen}
        title="Issue Standalone Official Receipt"
        subtitle="Issues a sequential Official Receipt and posts income to the ledger for non-donation parish fees."
        onClose={closeIssueModal}
        busy={issueBusy}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={issueBusy}
              onClick={closeIssueModal}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="issue-or-form"
              disabled={issueBusy || funds.length === 0}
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
          </>
        }
      >
        <form
          id="issue-or-form"
          onSubmit={submitStandaloneReceipt}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField id="issue-or-source" label="Fee Source Type">
            <Select
              id="issue-or-source"
              value={issueSourceType}
              onChange={(e) => setIssueSourceType(e.target.value as typeof issueSourceType)}
            >
              <option value="SACRAMENT_FEE">Sacrament Stipend / Fee</option>
              <option value="FACILITY_FEE">Facility Reservation Fee</option>
              <option value="MASS_INTENTION">Mass Intention Stipend</option>
              <option value="CERTIFICATE_FEE">Certificate Issuance Fee</option>
            </Select>
          </FormField>

          <FormField
            id="issue-or-fund"
            label="Fund Designation"
            required
            error={issueFieldErrors.fundId}
          >
            <Select
              id="issue-or-fund"
              value={issueFundId}
              onChange={(e) => {
                setIssueFundId(e.target.value);
                setIssueFieldErrors((prev) => omitFieldError(prev, "fundId"));
              }}
              required
              invalid={Boolean(issueFieldErrors.fundId)}
              aria-describedby={getFieldDescribedBy(
                "issue-or-fund",
                issueFieldErrors.fundId
              )}
            >
              {funds.length === 0 && (
                <option value="" disabled>
                  No active funds available
                </option>
              )}
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            id="issue-or-payer"
            label="Payer Full Name"
            required
            error={issueFieldErrors.payerName}
          >
            <Input
              id="issue-or-payer"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={issuePayerName}
              onChange={(e) => {
                setIssuePayerName(e.target.value);
                setIssueFieldErrors((prev) => omitFieldError(prev, "payerName"));
              }}
              invalid={Boolean(issueFieldErrors.payerName)}
              aria-describedby={getFieldDescribedBy(
                "issue-or-payer",
                issueFieldErrors.payerName
              )}
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="issue-or-pesos"
              label="Amount (PHP)"
              required
              error={issueFieldErrors.amountCentavos}
            >
              <Input
                id="issue-or-pesos"
                type="number"
                min="0.01"
                max={1_000_000_000}
                step="0.01"
                required
                leftAdornment="₱"
                hideNumberSpinners
                value={issuePesos}
                onChange={(e) => {
                  setIssuePesos(e.target.value);
                  setIssueFieldErrors((prev) => omitFieldError(prev, "amountCentavos"));
                }}
                invalid={Boolean(issueFieldErrors.amountCentavos)}
                aria-describedby={getFieldDescribedBy(
                  "issue-or-pesos",
                  issueFieldErrors.amountCentavos
                )}
                className="tabular-nums"
              />
            </FormField>

            <FormField id="issue-or-method" label="Payment Method">
              <Select
                id="issue-or-method"
                value={issueMethod}
                onChange={(e) => setIssueMethod(e.target.value as typeof issueMethod)}
              >
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="GCASH">GCash</option>
                <option value="MAYA">Maya</option>
                <option value="QRPH">QRPh</option>
                <option value="CARD">Card</option>
              </Select>
            </FormField>
          </div>

          <FormField
            id="issue-or-desc"
            label="Memo"
            optionalLabel="optional"
            charCount={{ current: issueDesc.length, max: 300 }}
            error={issueFieldErrors.description}
          >
            <Input
              id="issue-or-desc"
              type="text"
              maxLength={300}
              value={issueDesc}
              onChange={(e) => {
                setIssueDesc(e.target.value);
                setIssueFieldErrors((prev) => omitFieldError(prev, "description"));
              }}
              invalid={Boolean(issueFieldErrors.description)}
              aria-describedby={getFieldDescribedBy(
                "issue-or-desc",
                issueFieldErrors.description
              )}
            />
          </FormField>

          {issueError && <FormAlert tone="error">{issueError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={voidTarget !== null}
        title={
          voidTarget ? `Void Official Receipt (${voidTarget.orNumber})` : "Void Official Receipt"
        }
        subtitle={
          voidTarget
            ? `Payer: ${voidTarget.payerName} · PHP ${(voidTarget.amountCentavos / 100).toFixed(2)}. This permanently voids the OR, reverses its income in the ledger, and voids any linked donation.`
            : undefined
        }
        onClose={() => {
          setVoidFieldErrors({});
          setVoidError(null);
          setVoidTarget(null);
        }}
        busy={voidBusy}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={voidBusy}
              onClick={() => {
                setVoidFieldErrors({});
                setVoidError(null);
                setVoidTarget(null);
              }}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="void-receipt-form"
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
          </>
        }
      >
        <form
          id="void-receipt-form"
          onSubmit={submitVoidReceipt}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="void-receipt-reason"
            label="Mandatory Void Reason"
            required
            hint="Minimum 5 characters."
            charCount={{ current: voidReason.length, max: 500 }}
            error={voidFieldErrors.reason}
          >
            <Textarea
              id="void-receipt-reason"
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={voidReason}
              onChange={(e) => {
                setVoidReason(e.target.value);
                setVoidFieldErrors((prev) => omitFieldError(prev, "reason"));
              }}
              invalid={Boolean(voidFieldErrors.reason)}
              aria-describedby={getFieldDescribedBy(
                "void-receipt-reason",
                voidFieldErrors.reason,
                "Minimum 5 characters."
              )}
            />
          </FormField>

          {voidError && <FormAlert tone="error">{voidError}</FormAlert>}
        </form>
      </FormModal>
    </div>
  );
}
