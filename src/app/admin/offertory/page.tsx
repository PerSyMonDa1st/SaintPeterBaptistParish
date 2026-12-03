"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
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

const OFFERTORY_CACHE_KEY = "admin:offertory";

export default function AdminOffertoryPage() {
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<OffertoryCacheData>(OFFERTORY_CACHE_KEY);

  const [funds, setFunds] = useState<Fund[]>(() => initialCached?.funds ?? []);
  const [counts, setCounts] = useState<OffertoryRow[]>(() => initialCached?.counts ?? []);
  const [canCreate, setCanCreate] = useState(() => initialCached?.canCreate ?? true);
  const [canVoid, setCanVoid] = useState(() => initialCached?.canVoid ?? true);
  const [loading, setLoading] = useState(!initialCached);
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
  const [countsNotice, setCountsNotice] = useState<string | null>(null);
  const [countsError, setCountsError] = useState<string | null>(null);

  // Mark Deposited modal
  const [depositTarget, setDepositTarget] = useState<OffertoryRow | null>(null);
  const [depositRef, setDepositRef] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);

  // Void Offertory modal
  const [voidTarget, setVoidTarget] = useState<OffertoryRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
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
        router.push("/admin/login");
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
        canCreate: cj.canCreate ?? true,
        canVoid: cj.canVoid ?? false,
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
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!depositTarget && !voidTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (depositTarget && !depositBusy) setDepositTarget(null);
        if (voidTarget && !voidBusy) setVoidTarget(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [depositTarget, depositBusy, voidTarget, voidBusy]);

  const totalCentavos = DENOMS.reduce(
    (sum, d) => sum + Math.round(Number(d) * 100) * (denominations[d] ?? 0),
    0
  );

  async function submitCount(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    setFormNotice(null);

    if (totalCentavos <= 0) {
      setFormError("Please enter at least one bill or coin denomination before posting.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/offertory-counts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId,
          massDate,
          massTimeLabel,
          witnessName,
          denominations,
          clientTotalCentavos: totalCentavos,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to record offertory count";
        setFormError(msg);
        toast.error(msg);
        return;
      }
      const msg = `Recorded PHP ${(totalCentavos / 100).toFixed(2)} to financial ledger.`;
      setFormNotice(msg);
      toast.success(msg);
      setDenominations(Object.fromEntries(DENOMS.map((d) => [d, 0])));
      setWitnessName("");
      await loadData();
    } catch {
      const msg = "Network error while recording offertory count";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!depositTarget || depositBusy) return;
    setDepositError(null);

    if (depositRef.trim().length < 2) {
      setDepositError("Deposit reference must be at least 2 characters.");
      return;
    }

    setDepositBusy(true);
    try {
      const res = await fetch(`/api/admin/offertory-counts/${depositTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "DEPOSITED",
          depositReference: depositRef.trim(),
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to mark offertory deposited";
        setDepositError(msg);
        toast.error(msg);
        return;
      }
      setDepositTarget(null);
      setCountsError(null);
      const msg = "Offertory count marked DEPOSITED.";
      setCountsNotice(msg);
      toast.success(msg);
      await loadData();
    } catch {
      const msg = "Network error while updating offertory count";
      setDepositError(msg);
      toast.error(msg);
    } finally {
      setDepositBusy(false);
    }
  }

  async function submitVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget || voidBusy) return;
    setVoidError(null);

    if (voidReason.trim().length < 5) {
      setVoidError("Void reason must be at least 5 characters.");
      return;
    }

    setVoidBusy(true);
    try {
      const res = await fetch(`/api/admin/offertory-counts/${voidTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "VOIDED",
          reason: voidReason.trim(),
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to void offertory count";
        setVoidError(msg);
        toast.error(msg);
        return;
      }
      setVoidTarget(null);
      setCountsError(null);
      const msg = "Offertory count voided and reversing ledger entry posted.";
      setCountsNotice(msg);
      toast.success(msg);
      await loadData();
    } catch {
      const msg = "Network error while voiding offertory count";
      setVoidError(msg);
      toast.error(msg);
    } finally {
      setVoidBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card
        title="Mass Offertory Basket Count"
        subtitle="Record anonymous Mass collections with denomination breakdown and dual-custody witness."
      >
        {canCreate ? (
          <form onSubmit={submitCount} className="space-y-5 text-sm">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="off-fund" className="mb-1 block text-xs font-medium text-ink">
                  Fund Designation
                </label>
                <select
                  id="off-fund"
                  value={fundId}
                  onChange={(e) => setFundId(e.target.value)}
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
                <label htmlFor="off-date" className="mb-1 block text-xs font-medium text-ink">
                  Mass Date (PHT)
                </label>
                <input
                  id="off-date"
                  type="date"
                  required
                  value={massDate}
                  onChange={(e) => setMassDate(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="off-label" className="mb-1 block text-xs font-medium text-ink">
                  Mass Label
                </label>
                <input
                  id="off-label"
                  type="text"
                  required
                  minLength={2}
                  value={massTimeLabel}
                  onChange={(e) => setMassTimeLabel(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                  placeholder="Mass label"
                />
              </div>
              <div>
                <label htmlFor="off-witness" className="mb-1 block text-xs font-medium text-ink">
                  Second Counter / Witness
                </label>
                <input
                  id="off-witness"
                  type="text"
                  required
                  minLength={2}
                  value={witnessName}
                  onChange={(e) => setWitnessName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                  placeholder="Second Counter / Witness"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {DENOMS.map((d) => (
                <label
                  key={d}
                  className="flex flex-col rounded-xl border border-chiseled bg-limestone p-3"
                >
                  <span className="tabular-nums text-xs font-semibold text-muted-stone">PHP {d}</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={denominations[d] ?? 0}
                    onChange={(e) => {
                      const raw = Math.floor(Number(e.target.value));
                      setDenominations((prev) => ({
                        ...prev,
                        [d]: Number.isFinite(raw) && raw > 0 ? raw : 0,
                      }));
                    }}
                    className="tabular-nums mt-1.5 rounded-lg border bg-paper px-2.5 py-1.5 text-sm font-medium"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brass/30 bg-brass-wash p-4">
              <span className="tabular-nums font-serif text-xl font-medium text-umber">
                Total: PHP {(totalCentavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
              </span>
              <button
                type="submit"
                disabled={totalCentavos <= 0 || submitting || funds.length === 0}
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
            {formError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2 text-xs text-crimson-deep">
                {formError}
              </p>
            )}
            {formNotice && (
              <p role="status" className="rounded-xl border border-olive/25 bg-olive-wash px-3.5 py-2 text-xs font-medium text-olive">
                {formNotice}
              </p>
            )}
          </form>
        ) : (
          <p className="text-xs text-muted-stone">Read-only access to offertory counts.</p>
        )}
      </Card>

      <Card title="Recent Offertory Counts" action={<InlineRefreshBadge visible={refreshing} />}>
        {countsError && (
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2 text-xs text-crimson-deep">
            {countsError}
          </p>
        )}
        {countsNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/25 bg-olive-wash px-3.5 py-2 text-xs font-medium text-olive">
            {countsNotice}
          </p>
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

      {depositTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!depositBusy) setDepositTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deposit-offertory-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="deposit-offertory-title" className="font-serif text-xl font-normal text-ink">
              Mark Offertory Deposited
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              {depositTarget.massDate} · {depositTarget.massTimeLabel} · PHP{" "}
              {(depositTarget.totalCentavos / 100).toFixed(2)}
            </p>
            <form onSubmit={submitDeposit} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="deposit-ref-input" className="mb-1 block text-xs font-medium text-ink">
                  Bank Deposit Slip / Validation Reference
                </label>
                <input
                  id="deposit-ref-input"
                  type="text"
                  required
                  minLength={2}
                  maxLength={128}
                  placeholder="BPI-2026-00123"
                  value={depositRef}
                  onChange={(e) => setDepositRef(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {depositError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {depositError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={depositBusy}
                  onClick={() => setDepositTarget(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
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
            aria-labelledby="void-offertory-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="void-offertory-title" className="font-serif text-xl font-normal text-ink">
              Void Offertory Count
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              Voiding {voidTarget.massDate} ({voidTarget.massTimeLabel}, PHP{" "}
              {(voidTarget.totalCentavos / 100).toFixed(2)}) permanently posts a reversing{" "}
              <span className="font-mono">VOID_REVERSAL</span> entry in the ledger.
            </p>
            <form onSubmit={submitVoid} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="void-off-reason" className="mb-1 block text-xs font-medium text-ink">
                  Mandatory Void Reason
                </label>
                <textarea
                  id="void-off-reason"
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
