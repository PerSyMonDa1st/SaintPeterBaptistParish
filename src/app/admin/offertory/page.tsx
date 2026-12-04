"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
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
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isValidIsoDate,
  omitFieldError,
  parseApiFormError,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";

const DENOMS = [
  "1000",
  "500",
  "200",
  "100",
  "50",
  "20",
  "10",
  "5",
  "1",
  "0.25",
  "0.10",
  "0.05",
  "0.01",
] as const;

interface Fund {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

interface OffertoryRow {
  id: string;
  massDate: string;
  massTimeLabel: string;
  fundId: string;
  fundName: string | null;
  totalCentavos: number;
  witnessName: string;
  depositReference: string | null;
  status: string;
}

interface OffertoryCacheData {
  funds: Fund[];
  counts: OffertoryRow[];
  canCreate: boolean;
  canVoid: boolean;
}

type CountField = "fundId" | "massDate" | "massTimeLabel" | "witnessName";
type DepositField = "depositReference";
type VoidField = "reason";

const OFFERTORY_CACHE_KEY = "admin:offertory";

export default function AdminOffertoryPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canRead = sessionUser ? hasCapability(sessionUser.role, "offertory:read") : false;
  const canCreateCap = sessionUser ? hasCapability(sessionUser.role, "offertory:create") : false;
  const canVoidCap = sessionUser ? hasCapability(sessionUser.role, "receipts:void") : false;
  const initialCached = canRead ? getCached<OffertoryCacheData>(OFFERTORY_CACHE_KEY) : undefined;

  const [funds, setFunds] = useState<Fund[]>(() => initialCached?.funds ?? []);
  const [counts, setCounts] = useState<OffertoryRow[]>(() => initialCached?.counts ?? []);
  const [canCreate, setCanCreate] = useState(() => initialCached?.canCreate ?? canCreateCap);
  const [canVoid, setCanVoid] = useState(() => initialCached?.canVoid ?? canVoidCap);
  const [loading, setLoading] = useState(canRead && !initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [fundId, setFundId] = useState(() => initialCached?.funds[0]?.id ?? "");
  const [massDate, setMassDate] = useState(() => todayPhtDateString());
  const [massTimeLabel, setMassTimeLabel] = useState("08:00 AM Sunday Mass");
  const [witnessName, setWitnessName] = useState("");
  const [denominations, setDenominations] = useState<Record<string, number>>(
    Object.fromEntries(DENOMS.map((d) => [d, 0]))
  );
  const [submitting, setSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [countFieldErrors, setCountFieldErrors] = useState<FieldErrors<CountField>>({});
  const [countsNotice, setCountsNotice] = useState<string | null>(null);
  const [countsError, setCountsError] = useState<string | null>(null);

  // Mark Deposited modal
  const [depositTarget, setDepositTarget] = useState<OffertoryRow | null>(null);
  const [depositRef, setDepositRef] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositFieldErrors, setDepositFieldErrors] = useState<FieldErrors<DepositField>>({});

  // Void Offertory modal
  const [voidTarget, setVoidTarget] = useState<OffertoryRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voidFieldErrors, setVoidFieldErrors] = useState<FieldErrors<VoidField>>({});

  const loadData = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setCountsError(null);
    if (getCached<OffertoryCacheData>(OFFERTORY_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [fRes, cRes] = await Promise.all([
        fetch("/api/admin/funds"),
        fetch("/api/admin/offertory-counts"),
      ]);
      if (fRes.status === 401 || cRes.status === 401) {
        redirectToAdminLogin();
        return;
      }
      if (!fRes.ok) {
        const errJson = (await fRes.json().catch(() => ({}))) as { error?: string };
        setCountsError(errJson.error ?? "Failed to load parish funds");
        return;
      }
      if (!cRes.ok) {
        const errJson = (await cRes.json().catch(() => ({}))) as { error?: string };
        setCountsError(errJson.error ?? "Failed to load offertory counts");
        return;
      }

      const fj = (await fRes.json()) as { funds: Fund[] };
      const cj = (await cRes.json()) as {
        counts: OffertoryRow[];
        canCreate?: boolean;
        canVoid?: boolean;
      };
      const activeFunds = fj.funds.filter((f) => f.isActive);
      const payload: OffertoryCacheData = {
        funds: activeFunds,
        counts: cj.counts ?? [],
        canCreate: cj.canCreate ?? canCreateCap,
        canVoid: cj.canVoid ?? canVoidCap,
      };
      setCached(OFFERTORY_CACHE_KEY, payload);
      setFunds(payload.funds);
      setFundId((prev) =>
        prev && activeFunds.some((f) => f.id === prev) ? prev : (activeFunds[0]?.id ?? "")
      );
      setCounts(payload.counts);
      setCanCreate(payload.canCreate);
      setCanVoid(payload.canVoid);
    } catch {
      setCountsError("Network error while loading offertory counts");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canRead, canCreateCap, canVoidCap]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalCentavos = DENOMS.reduce(
    (sum, d) => sum + Math.round(Number(d) * 100) * (denominations[d] ?? 0),
    0
  );

  async function submitCount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const formEl = e.currentTarget;
    setFormError(null);
    setFormNotice(null);

    const trimmedLabel = massTimeLabel.trim();
    const trimmedWitness = witnessName.trim();
    const nextErrors: FieldErrors<CountField> = {};

    if (!fundId) {
      nextErrors.fundId = "Please select an active fund designation.";
    }
    if (!isValidIsoDate(massDate)) {
      nextErrors.massDate = "Please enter a valid Mass date.";
    }
    if (trimmedLabel.length < 2) {
      nextErrors.massTimeLabel = "Mass label must be at least 2 characters.";
    } else if (trimmedLabel.length > 40) {
      nextErrors.massTimeLabel = "Mass label must be 40 characters or fewer.";
    }
    if (trimmedWitness.length < 2) {
      nextErrors.witnessName = "Second counter / witness name must be at least 2 characters.";
    } else if (trimmedWitness.length > 160) {
      nextErrors.witnessName = "Witness name must be 160 characters or fewer.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setCountFieldErrors(nextErrors);
      setFormError("Please review the highlighted fields below.");
      focusFirstInvalidField(formEl);
      return;
    }

    setCountFieldErrors({});

    if (totalCentavos <= 0) {
      setFormError("Please enter at least one bill or coin denomination before posting.");
      return;
    }
    if (totalCentavos > MAX_CENTAVOS) {
      setFormError("Offertory count total exceeds the maximum permitted amount.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/offertory-counts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId,
          massDate: massDate.trim(),
          massTimeLabel: trimmedLabel,
          witnessName: trimmedWitness,
          denominations,
          clientTotalCentavos: totalCentavos,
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
        const parsed = parseApiFormError<CountField>(data, {
          fallback: "Failed to record offertory count",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            fundId: "fundId",
            massDate: "massDate",
            massTimeLabel: "massTimeLabel",
            witnessName: "witnessName",
          },
        });
        setCountFieldErrors(parsed.fieldErrors);
        setFormError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      const msg = `Recorded PHP ${(totalCentavos / 100).toFixed(2)} to financial ledger.`;
      setFormNotice(msg);
      toast.success(msg);
      setCountFieldErrors({});
      setDenominations(Object.fromEntries(DENOMS.map((d) => [d, 0])));
      setWitnessName("");
      invalidateCache("admin:finance:");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while recording offertory count";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitDeposit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!depositTarget || depositBusy) return;
    const formEl = e.currentTarget;
    setDepositError(null);

    const trimmedRef = depositRef.trim();
    if (trimmedRef.length < 2 || trimmedRef.length > 128) {
      const msg =
        trimmedRef.length < 2
          ? "Deposit reference must be at least 2 characters."
          : "Deposit reference must be 128 characters or fewer.";
      setDepositFieldErrors({ depositReference: msg });
      setDepositError(msg);
      focusFirstInvalidField(formEl);
      return;
    }
    setDepositFieldErrors({});

    setDepositBusy(true);
    try {
      const res = await fetch(`/api/admin/offertory-counts/${depositTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "DEPOSITED",
          depositReference: trimmedRef,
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
        const parsed = parseApiFormError<DepositField>(data, {
          fallback: "Failed to mark offertory deposited",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: { depositReference: "depositReference" },
        });
        setDepositFieldErrors(parsed.fieldErrors);
        setDepositError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setDepositTarget(null);
      setDepositFieldErrors({});
      setCountsError(null);
      const msg = "Offertory count marked DEPOSITED.";
      setCountsNotice(msg);
      toast.success(msg);
      invalidateCache("admin:finance:");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while updating offertory count";
      setDepositError(msg);
      toast.error(msg);
    } finally {
      setDepositBusy(false);
    }
  }

  async function submitVoid(e: React.FormEvent<HTMLFormElement>) {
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
      const res = await fetch(`/api/admin/offertory-counts/${voidTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "VOIDED",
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
        const parsed = parseApiFormError<VoidField>(data, {
          fallback: "Failed to void offertory count",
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
      setVoidTarget(null);
      setVoidFieldErrors({});
      setCountsError(null);
      const msg = "Offertory count voided and reversing ledger entry posted.";
      setCountsNotice(msg);
      toast.success(msg);
      invalidateCache("admin:finance:");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while voiding offertory count";
      setVoidError(msg);
      toast.error(msg);
    } finally {
      setVoidBusy(false);
    }
  }

  if (!canRead) {
    return (
      <AccessRestrictedCard message="You do not have permission to view or record Mass offertory counts." />
    );
  }

  return (
    <div className="space-y-6">
      <Card
        title="Mass Offertory Basket Count"
        subtitle="Record anonymous Mass collections with denomination breakdown and dual-custody witness."
      >
        {canCreate ? (
          <form onSubmit={submitCount} noValidate className="space-y-5 text-sm">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                id="off-fund"
                label="Fund Designation"
                required
                error={countFieldErrors.fundId}
              >
                <Select
                  id="off-fund"
                  value={fundId}
                  onChange={(e) => {
                    setFundId(e.target.value);
                    setCountFieldErrors((prev) => omitFieldError(prev, "fundId"));
                  }}
                  required
                  invalid={Boolean(countFieldErrors.fundId)}
                  aria-describedby={getFieldDescribedBy("off-fund", countFieldErrors.fundId)}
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
                id="off-date"
                label="Mass Date (PHT)"
                required
                error={countFieldErrors.massDate}
              >
                <Input
                  id="off-date"
                  type="date"
                  required
                  value={massDate}
                  onChange={(e) => {
                    setMassDate(e.target.value);
                    setCountFieldErrors((prev) => omitFieldError(prev, "massDate"));
                  }}
                  invalid={Boolean(countFieldErrors.massDate)}
                  aria-describedby={getFieldDescribedBy("off-date", countFieldErrors.massDate)}
                />
              </FormField>

              <FormField
                id="off-label"
                label="Mass Label"
                required
                charCount={{ current: massTimeLabel.length, max: 40 }}
                error={countFieldErrors.massTimeLabel}
              >
                <Input
                  id="off-label"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={massTimeLabel}
                  onChange={(e) => {
                    setMassTimeLabel(e.target.value);
                    setCountFieldErrors((prev) => omitFieldError(prev, "massTimeLabel"));
                  }}
                  placeholder="Mass label"
                  invalid={Boolean(countFieldErrors.massTimeLabel)}
                  aria-describedby={getFieldDescribedBy(
                    "off-label",
                    countFieldErrors.massTimeLabel
                  )}
                />
              </FormField>

              <FormField
                id="off-witness"
                label="Second Counter / Witness"
                required
                error={countFieldErrors.witnessName}
              >
                <Input
                  id="off-witness"
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={witnessName}
                  onChange={(e) => {
                    setWitnessName(e.target.value);
                    setCountFieldErrors((prev) => omitFieldError(prev, "witnessName"));
                  }}
                  placeholder="Second Counter / Witness"
                  invalid={Boolean(countFieldErrors.witnessName)}
                  aria-describedby={getFieldDescribedBy(
                    "off-witness",
                    countFieldErrors.witnessName
                  )}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {DENOMS.map((d) => (
                <label
                  key={d}
                  htmlFor={`denom-${d}`}
                  className="flex flex-col rounded-xl border border-chiseled bg-limestone p-3"
                >
                  <span className="tabular-nums text-xs font-semibold text-muted-stone">
                    PHP {d}
                  </span>
                  <Input
                    id={`denom-${d}`}
                    type="number"
                    uiSize="sm"
                    inputMode="numeric"
                    min={0}
                    max={1000000}
                    step={1}
                    hideNumberSpinners
                    value={denominations[d] ?? 0}
                    onChange={(e) => {
                      const raw = Math.floor(Number(e.target.value));
                      const clamped =
                        Number.isFinite(raw) && raw > 0 ? Math.min(1_000_000, raw) : 0;
                      setDenominations((prev) => ({
                        ...prev,
                        [d]: clamped,
                      }));
                    }}
                    className="tabular-nums mt-1.5 font-medium"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brass/30 bg-brass-wash p-4">
              <span className="tabular-nums font-serif text-xl font-medium text-umber">
                Total: PHP{" "}
                {(totalCentavos / 100).toLocaleString("en-PH", {
                  minimumFractionDigits: 2,
                })}
              </span>
              <button
                type="submit"
                disabled={submitting || funds.length === 0}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Posting...</span>
                  </>
                ) : (
                  "Post Offertory Count"
                )}
              </button>
            </div>
            {formError && <FormAlert tone="error">{formError}</FormAlert>}
            {formNotice && <FormAlert tone="success">{formNotice}</FormAlert>}
          </form>
        ) : (
          <p className="text-xs text-muted-stone">Read-only access to offertory counts.</p>
        )}
      </Card>

      <Card title="Recent Offertory Counts" action={<InlineRefreshBadge visible={refreshing} />}>
        {countsError && (
          <FormAlert tone="error" className="mb-4">
            {countsError}
          </FormAlert>
        )}
        {countsNotice && (
          <FormAlert tone="success" className="mb-4">
            {countsNotice}
          </FormAlert>
        )}
        {loading ? (
          <SectionLoader label="Loading offertory counts..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {counts.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No offertory counts recorded yet.
            </li>
          ) : (
            counts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0 flex flex-wrap items-center gap-2">
                  <span className="tabular-nums font-medium text-ink">{c.massDate}</span>
                  <span className="text-muted-stone">
                    · {c.massTimeLabel}
                    {c.fundName ? ` · ${c.fundName}` : ""} · Witness: {c.witnessName}
                  </span>
                  {c.depositReference && (
                    <span className="font-mono text-xs text-umber">
                      (Deposit: {c.depositReference})
                    </span>
                  )}
                  <StatusBadge status={c.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="tabular-nums font-semibold text-olive">
                    PHP {(c.totalCentavos / 100).toFixed(2)}
                  </span>
                  {c.status === "RECORDED" && canCreate && (
                    <button
                      type="button"
                      onClick={() => {
                        setDepositRef("");
                        setDepositError(null);
                        setDepositFieldErrors({});
                        setDepositTarget(c);
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink hover:opacity-90"
                    >
                      Mark Deposited
                    </button>
                  )}
                  {c.status !== "VOIDED" && canVoid && (
                    <button
                      type="button"
                      onClick={() => {
                        setVoidReason("");
                        setVoidError(null);
                        setVoidFieldErrors({});
                        setVoidTarget(c);
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink hover:bg-crimson-deep"
                    >
                      Void
                    </button>
                  )}
                </div>
              </li>
            ))
          )}
          </ul>
        )}
      </Card>

      <FormModal
        open={depositTarget !== null}
        title="Mark Offertory Deposited"
        subtitle={
          depositTarget
            ? `${depositTarget.massDate} · ${depositTarget.massTimeLabel} · PHP ${(depositTarget.totalCentavos / 100).toFixed(2)}`
            : undefined
        }
        onClose={() => {
          setDepositFieldErrors({});
          setDepositError(null);
          setDepositTarget(null);
        }}
        busy={depositBusy}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={depositBusy}
              onClick={() => {
                setDepositFieldErrors({});
                setDepositError(null);
                setDepositTarget(null);
              }}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="deposit-offertory-form"
              disabled={depositBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-olive px-4 py-2 text-xs font-semibold text-walnut-ink hover:opacity-90 disabled:opacity-60"
            >
              {depositBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </>
              ) : (
                "Confirm Deposit"
              )}
            </button>
          </>
        }
      >
        <form
          id="deposit-offertory-form"
          onSubmit={submitDeposit}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="deposit-ref-input"
            label="Bank Deposit Slip / Validation Reference"
            required
            charCount={{ current: depositRef.length, max: 128 }}
            error={depositFieldErrors.depositReference}
          >
            <Input
              id="deposit-ref-input"
              type="text"
              required
              minLength={2}
              maxLength={128}
              placeholder="BPI-2026-00123"
              value={depositRef}
              onChange={(e) => {
                setDepositRef(e.target.value);
                setDepositFieldErrors((prev) => omitFieldError(prev, "depositReference"));
              }}
              invalid={Boolean(depositFieldErrors.depositReference)}
              aria-describedby={getFieldDescribedBy(
                "deposit-ref-input",
                depositFieldErrors.depositReference
              )}
            />
          </FormField>

          {depositError && <FormAlert tone="error">{depositError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={voidTarget !== null}
        title="Void Offertory Count"
        subtitle={
          voidTarget
            ? `Voiding ${voidTarget.massDate} (${voidTarget.massTimeLabel}, PHP ${(voidTarget.totalCentavos / 100).toFixed(2)}) permanently posts a reversing VOID_REVERSAL entry in the ledger.`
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
              form="void-offertory-form"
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
          id="void-offertory-form"
          onSubmit={submitVoid}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="void-off-reason"
            label="Mandatory Void Reason"
            required
            hint="Minimum 5 characters."
            charCount={{ current: voidReason.length, max: 500 }}
            error={voidFieldErrors.reason}
          >
            <Textarea
              id="void-off-reason"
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
                "void-off-reason",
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
