"use client";

import { Plus, Printer, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatPeso, toManilaDateYYYYMMDD } from "@/lib/office/utils";

interface CodeRow {
  ID: number;
  category: string;
  code: string;
  codeName: string;
}

interface CodeItemRow {
  ID: number;
  category: string;
  codeID: string;
  subCode: number;
  codeItemName: string;
}

interface SchedRow {
  ID: number;
  item: string;
  value: string;
}

interface ReceiptTime {
  ID: number;
  date: string;
  time: string;
  label: string;
}

interface ReceiptLine {
  ID: number;
  code: string;
  codeItemNameID: number;
  subCode: number | null;
  codeItemName: string | null;
  particulars: string;
  amount: number;
  times: ReceiptTime[];
}

interface ReceiptDetail {
  header: {
    ID: number;
    parCode: string;
    date: string | null;
    receipt: number;
    donor: string | null;
  };
  lines: ReceiptLine[];
  total: number;
}

interface SummaryReceipt {
  ID: number;
  date: string;
  receipt: number;
  donor: string;
  total: number;
}

function slotsForDate(isoDate: string, schedules: SchedRow[]): string[] {
  const special = schedules.find((s) => s.item === isoDate);
  if (special?.value) return special.value.split(",").map((x) => x.trim()).filter(Boolean);
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3) return [];
  const dow = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  const key = dow === 0 ? "Sundays" : dow === 6 ? "Saturdays" : "Weekdays";
  const row = schedules.find((s) => s.item === key);
  return row?.value ? row.value.split(",").map((x) => x.trim()).filter(Boolean) : [];
}

export default function OfficeCashReceiptsPage() {
  const pathname = usePathname();
  const editAmountHref = pathname?.startsWith("/admin/office")
    ? "/admin/office/transactions/edit-amount"
    : "/office/transactions/edit-amount";
  const [parName, setParName] = useState("San Pedro Bautista Parish");
  const [parAdd, setParAdd] = useState("");
  const [parCode, setParCode] = useState("spbp");
  const [staffName, setStaffName] = useState("");
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [codeItems, setCodeItems] = useState<CodeItemRow[]>([]);
  const [schedules, setSchedules] = useState<SchedRow[]>([]);

  const [draft, setDraft] = useState<ReceiptDetail | null>(null);
  const [nextReceipt, setNextReceipt] = useState<number>(1);
  const [curiaLocked, setCuriaLocked] = useState(false);
  const [todayReceipts, setTodayReceipts] = useState<SummaryReceipt[]>([]);
  const [monthReceipts, setMonthReceipts] = useState<SummaryReceipt[]>([]);

  const [donor, setDonor] = useState("");
  const [donorSuggestions, setDonorSuggestions] = useState<string[]>([]);
  const [txDate, setTxDate] = useState(toManilaDateYYYYMMDD());

  const [selectedCode, setSelectedCode] = useState("I");
  const [selectedItemId, setSelectedItemId] = useState<number>(0);
  const [particulars, setParticulars] = useState("");
  const [amount, setAmount] = useState("");

  const [schedDate, setSchedDate] = useState(toManilaDateYYYYMMDD());
  const [activeLineId, setActiveLineId] = useState<number | null>(null);
  const [customTime, setCustomTime] = useState("");
  const [showCustomTime, setShowCustomTime] = useState(false);

  const [previewModal, setPreviewModal] = useState<ReceiptDetail | null>(null);
  const [showTodayDrawer, setShowTodayDrawer] = useState(false);
  const [showPrintAgain, setShowPrintAgain] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const incCodes = useMemo(
    () =>
      codes.filter(
        (c) =>
          c.category === "inc" &&
          !(curiaLocked && ["I", "IV", "V"].includes(c.code))
      ),
    [codes, curiaLocked]
  );

  const filteredItems = useMemo(
    () => codeItems.filter((i) => i.category === "inc" && i.codeID === selectedCode),
    [codeItems, selectedCode]
  );

  useEffect(() => {
    if (filteredItems.length > 0 && !filteredItems.some((i) => i.ID === selectedItemId)) {
      setSelectedItemId(filteredItems[0].ID);
    }
  }, [filteredItems, selectedItemId]);

  const loadAll = useCallback(async () => {
    try {
      const [bRes, rRes] = await Promise.all([
        fetch("/api/office/bootstrap"),
        fetch("/api/office/receipts"),
      ]);
      const b = await bRes.json();
      const r = await rRes.json();
      if (!bRes.ok) throw new Error(b.error || "Failed loading parish settings.");
      if (!rRes.ok) throw new Error(r.error || "Failed loading receipts.");

      setParName(b.parishSettings?.parName || "San Pedro Bautista Parish");
      setParAdd(b.parishSettings?.parAdd || "");
      setParCode(b.user?.parCode || "spbp");
      setStaffName(b.user?.fullName || "");
      setCodes(b.codes || []);
      setCodeItems(b.codeItems || []);
      setSchedules(b.schedules || []);

      setDraft(r.draft || null);
      setDonor(r.draft?.header?.donor || "");
      setNextReceipt(r.nextReceipt || 1);
      setCuriaLocked(Boolean(r.curiaLockedForMonth));
      setTodayReceipts(r.todayReceipts || []);
      setMonthReceipts(r.monthReceipts || []);

      if (r.draft?.lines?.length) {
        const lastMass = [...r.draft.lines]
          .reverse()
          .find((l: ReceiptLine) => l.codeItemName === "Mass Stipend");
        setActiveLineId((prev) => prev ?? lastMass?.ID ?? r.draft.lines[0].ID);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading page.");
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!donor.trim() || donor.trim().length < 2) {
      setDonorSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/office/receipts?donorQuery=${encodeURIComponent(donor.trim())}`
        );
        if (res.ok) {
          const data = await res.json();
          setDonorSuggestions(data.donors || []);
        }
      } catch {
        // ignore autocomplete errors
      }
    }, 250);
    return () => clearTimeout(t);
  }, [donor]);

  const timeSlots = useMemo(() => slotsForDate(schedDate, schedules), [schedDate, schedules]);

  const postAction = async (payload: Record<string, unknown>) => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/office/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed.");
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleAddLine = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const data = await postAction({
      action: "addLine",
      code: selectedCode,
      codeItemNameID: selectedItemId,
      donor,
      particulars,
      amount,
    });
    if (data?.draft) {
      setDraft(data.draft);
      setActiveLineId(data.lineId ?? null);
      setParticulars("");
      setAmount("");
      setNotice("Line item added to draft receipt.");
    }
  };

  const handleUpdateDonorBlur = async () => {
    if (!draft?.header?.ID) return;
    await postAction({ action: "updateDonor", receiptId: draft.header.ID, donor });
  };

  const handleUpdateLine = async (id: number, patch: { particulars?: string; amount?: string }) => {
    const data = await postAction({ action: "updateLine", id, ...patch });
    if (data?.receipt) setDraft(data.receipt);
  };

  const handleDeleteLine = async (id: number) => {
    const data = await postAction({ action: "deleteLine", id });
    if (data?.receipt) {
      setDraft(data.receipt);
      if (activeLineId === id) setActiveLineId(null);
    }
  };

  const handleToggleTimeSlot = async (time: string) => {
    const targetId = activeLineId ?? draft?.lines?.[draft.lines.length - 1]?.ID;
    if (!targetId) {
      setError("Add a Mass Stipend line item first, then click a schedule time.");
      return;
    }
    const data = await postAction({
      action: "addTime",
      tblincomeID: targetId,
      date: schedDate,
      time,
    });
    if (data?.receipt) {
      setDraft(data.receipt);
      setNotice(`Scheduled ${schedDate} @ ${time}`);
    }
  };

  const handleDeleteTime = async (timeId: number) => {
    const data = await postAction({ action: "deleteTime", timeId });
    if (data?.receipt) setDraft(data.receipt);
  };

  const handleCommit = async (printNow: boolean) => {
    setNotice(null);
    const data = await postAction({
      action: "commitReceipt",
      date: txDate,
      print: printNow,
    });
    if (data?.committed) {
      setNotice(`Posted Acknowledgement Receipt AR #${data.committed.receiptNumber}.`);
      if (printNow && data.receipt) {
        setPreviewModal(data.receipt);
        setTimeout(() => window.print(), 250);
      }
      setDraft(null);
      setDonor("");
      setActiveLineId(null);
      await loadAll();
    }
  };

  const openPrintReceipt = async (receiptId: number) => {
    const res = await fetch(`/api/office/receipts?receiptId=${receiptId}`);
    if (res.ok) {
      const data = await res.json();
      setPreviewModal(data.receipt);
    }
  };

  return (
    <div className="space-y-6">
      <div className="office-no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
            Acknowledgement Receipts
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Live AR encoding synced directly with CaceresSys (parishdb)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowTodayDrawer(true)}
            className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
          >
            Edit Today&apos;s Entries ({todayReceipts.length})
          </button>
          <button
            type="button"
            onClick={() => setShowPrintAgain(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print Again</span>
          </button>
        </div>
      </div>

      {curiaLocked && (
        <div className="office-no-print rounded-xl border border-brass/30 bg-brass-wash px-4 py-3 text-xs text-brass-deep">
          Curia Remittance voucher has already been issued for this month. Codes I, IV, and V are locked.
        </div>
      )}
      {error && (
        <div className="office-no-print rounded-xl border border-crimson/30 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
          {error}
        </div>
      )}
      {notice && (
        <div className="office-no-print rounded-xl border border-olive/30 bg-olive-wash px-4 py-3 text-sm text-olive">
          {notice}
        </div>
      )}

      <div className="office-no-print grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-ink">Receipt Details</h2>
            <div className="grid gap-4 sm:grid-cols-[1fr_180px_auto]">
              <div className="relative space-y-1">
                <label className="block text-xs font-medium text-muted-stone" htmlFor="donor-input">
                  Donor Name
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ash-stone" />
                  <input
                    id="donor-input"
                    list="donor-suggestions"
                    value={donor}
                    onChange={(e) => setDonor(e.target.value)}
                    onBlur={handleUpdateDonorBlur}
                    placeholder="Enter or search donor name..."
                    className="w-full rounded-xl border border-chiseled py-2.5 pl-9 pr-3 text-sm"
                  />
                  <datalist id="donor-suggestions">
                    {donorSuggestions.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-stone">Transaction Date</span>
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full rounded-xl border border-chiseled px-3 py-2.5 text-sm"
                />
              </label>
              <div className="space-y-1">
                <span className="block text-xs font-medium text-muted-stone">Next AR #</span>
                <div className="inline-flex h-[42px] items-center rounded-xl border border-brass/30 bg-brass-wash px-4 font-semibold tabular-nums text-brass-deep">
                  AR #{nextReceipt}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-ink">Add Line Item</h2>
            <form onSubmit={handleAddLine} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-stone">Account Category</span>
                  <select
                    value={selectedCode}
                    onChange={(e) => setSelectedCode(e.target.value)}
                    className="w-full rounded-xl border border-chiseled px-3 py-2.5 text-sm"
                  >
                    {incCodes.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.codeName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-stone">Sub-Item</span>
                  <select
                    value={selectedItemId}
                    onChange={(e) => setSelectedItemId(Number(e.target.value))}
                    className="w-full rounded-xl border border-chiseled px-3 py-2.5 text-sm"
                  >
                    {filteredItems.map((it) => (
                      <option key={it.ID} value={it.ID}>
                        {it.subCode}. {it.codeItemName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_160px_auto]">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-stone">Particulars</span>
                  <input
                    value={particulars}
                    onChange={(e) => setParticulars(e.target.value)}
                    placeholder="e.g. TY - Thanksgiving Family"
                    className="w-full rounded-xl border border-chiseled px-3 py-2.5 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-stone">Amount (₱)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-chiseled px-3 py-2.5 text-right text-sm tabular-nums"
                  />
                </label>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex h-[42px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add Line</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-ink">Receipt Line Items</h2>
            <div className="overflow-x-auto rounded-xl border border-chiseled">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-chiseled bg-parchment text-xs font-semibold text-ink-secondary">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center">#</th>
                    <th className="w-20 px-3 py-2.5">Code</th>
                    <th className="px-3 py-2.5">Particulars</th>
                    <th className="px-3 py-2.5">Schedule</th>
                    <th className="w-32 px-3 py-2.5 text-right">Amount</th>
                    <th className="w-24 px-3 py-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-parchment">
                  {!draft?.lines?.length ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-stone">
                        No line items yet. Select an account category above and click Add Line.
                      </td>
                    </tr>
                  ) : (
                    draft.lines.map((line, idx) => (
                      <tr
                        key={line.ID}
                        onClick={() => setActiveLineId(line.ID)}
                        className={activeLineId === line.ID ? "bg-brass-wash/35" : ""}
                      >
                        <td className="px-3 py-3 text-center tabular-nums text-muted-stone">
                          <input
                            type="radio"
                            name="activeReceiptLine"
                            checked={activeLineId === line.ID}
                            onChange={() => setActiveLineId(line.ID)}
                            className="mr-1.5 accent-umber"
                          />
                          {idx + 1}
                        </td>
                        <td className="px-3 py-3 font-medium tabular-nums text-ink-secondary">
                          {line.code}-{line.subCode ?? "?"}
                        </td>
                        <td className="px-3 py-3">
                          <input
                            defaultValue={line.particulars}
                            onBlur={(e) => {
                              if (e.target.value !== line.particulars) {
                                handleUpdateLine(line.ID, { particulars: e.target.value });
                              }
                            }}
                            className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm hover:border-chiseled focus:border-umber focus:bg-paper"
                          />
                        </td>
                        <td className="px-3 py-3">
                          {line.times.length === 0 ? (
                            <span className="text-xs text-ash-stone">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {line.times.map((t) => (
                                <span
                                  key={t.ID}
                                  className="inline-flex items-center gap-1 rounded-full border border-chiseled bg-travertine px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary"
                                >
                                  <span>{t.label}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteTime(t.ID);
                                    }}
                                    className="text-muted-stone hover:text-crimson"
                                    aria-label="Remove schedule slot"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            defaultValue={line.amount || ""}
                            onBlur={(e) => {
                              if (Number(e.target.value) !== line.amount) {
                                handleUpdateLine(line.ID, { amount: e.target.value });
                              }
                            }}
                            className="w-24 rounded-lg border border-transparent bg-transparent px-2 py-1 text-right text-sm tabular-nums hover:border-chiseled focus:border-umber focus:bg-paper"
                          />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteLine(line.ID);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-crimson/20 bg-crimson-wash px-2.5 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson/15"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="border-t border-chiseled bg-travertine">
                  <tr>
                    <td colSpan={4} className="px-4 py-3 text-sm font-semibold text-ink">
                      Grand Total
                    </td>
                    <td className="px-3 py-3 text-right text-base font-semibold tabular-nums text-olive">
                      {formatPeso(draft?.total ?? 0)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
            <h2 className="text-sm font-semibold text-ink">Mass Intention Schedule</h2>
            <p className="mt-1 text-xs text-muted-stone">
              Select a line item on the left, then click a Mass slot to attach it.
            </p>
            <div className="mt-4 space-y-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-stone">Date</span>
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm"
                />
              </label>

              <div>
                <div className="mb-2 text-xs font-medium text-muted-stone">Available Times</div>
                {timeSlots.length === 0 ? (
                  <p className="text-xs text-ash-stone">No preset times for this date.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {timeSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleToggleTimeSlot(slot)}
                        className="rounded-xl border border-chiseled bg-paper px-3 py-1.5 text-xs font-semibold tabular-nums text-ink transition-colors hover:border-umber hover:bg-brass-wash"
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!showCustomTime ? (
                <button
                  type="button"
                  onClick={() => setShowCustomTime(true)}
                  className="rounded-xl border border-dashed border-chiseled px-3 py-1.5 text-xs font-medium text-muted-stone hover:border-umber hover:text-ink"
                >
                  + Add Time?
                </button>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="time"
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    className="flex-1 rounded-xl border border-chiseled px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customTime) {
                        handleToggleTimeSlot(customTime);
                        setCustomTime("");
                        setShowCustomTime(false);
                      }
                    }}
                    className="rounded-xl bg-umber px-3 py-1.5 text-xs font-semibold text-walnut-ink"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-ink">Receipt Actions</h2>
            <div className="space-y-3">
              <button
                type="button"
                disabled={busy || !draft?.lines?.length || (draft?.total ?? 0) <= 0}
                onClick={() => handleCommit(true)}
                className="w-full rounded-xl bg-umber px-4 py-2.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
              >
                Post &amp; Print Receipt
              </button>
              <button
                type="button"
                disabled={!draft?.lines?.length}
                onClick={() => setPreviewModal(draft)}
                className="w-full rounded-xl border border-chiseled bg-paper px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-travertine"
              >
                Print Preview
              </button>
              <button
                type="button"
                disabled={busy || !draft?.lines?.length || (draft?.total ?? 0) <= 0}
                onClick={() => handleCommit(false)}
                className="w-full py-1.5 text-center text-xs font-semibold text-muted-stone hover:text-umber hover:underline"
              >
                Save Without Printing
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Print Preview & Actual Print Sheet */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 office-print-sheet">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-chiseled bg-paper p-6 shadow-lg office-print-sheet">
            <div className="office-no-print mb-4 flex items-center justify-between border-b border-parchment pb-3">
              <h3 className="font-serif text-lg text-ink">Acknowledgement Receipt Preview</h3>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded-lg p-1 text-muted-stone hover:bg-travertine hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-ink">
              <div className="text-center">
                <div className="text-xs uppercase tracking-widest text-muted-stone">
                  Archdiocese of Caceres
                </div>
                <div className="font-serif text-xl font-semibold">{parName}</div>
                <div className="text-xs text-muted-stone">{parAdd}</div>
                <div className="mt-2 font-semibold uppercase tracking-wide">
                  Acknowledgement Receipt
                </div>
              </div>

              <div className="flex justify-between border-y border-chiseled py-2 text-xs">
                <span>
                  AR No.:{" "}
                  <strong className="tabular-nums">
                    {parCode}-{previewModal.header.receipt || "DRAFT"}
                  </strong>
                </span>
                <span>Date: {previewModal.header.date || txDate}</span>
              </div>

              <div className="text-xs">
                Received from: <strong>{previewModal.header.donor || "—"}</strong>
              </div>

              <table className="w-full border border-chiseled text-xs">
                <thead className="bg-parchment">
                  <tr>
                    <th className="border-b border-chiseled px-2.5 py-1.5 text-left">Code</th>
                    <th className="border-b border-chiseled px-2.5 py-1.5 text-left">Particulars</th>
                    <th className="border-b border-chiseled px-2.5 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {previewModal.lines.map((l) => (
                    <tr key={l.ID} className="border-b border-parchment">
                      <td className="px-2.5 py-2 tabular-nums">
                        {l.code}-{l.subCode}
                      </td>
                      <td className="px-2.5 py-2">
                        <div>{l.particulars}</div>
                        {l.times.length > 0 && (
                          <div className="text-[10px] text-muted-stone">
                            {l.times.map((t) => t.label).join(", ")}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums">
                        {formatPeso(l.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-travertine font-semibold">
                    <td colSpan={2} className="px-2.5 py-2 text-right">
                      TOTAL
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums">
                      {formatPeso(previewModal.total)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              <div className="pt-4 text-right text-xs">
                <div className="inline-block min-w-44 border-t border-ink pt-1 text-center">
                  {staffName || "Authorized Representative"}
                </div>
              </div>
            </div>

            <div className="office-no-print mt-6 flex justify-end gap-2 border-t border-parchment pt-4">
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded-xl border border-chiseled px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Today's Entries Drawer */}
      {showTodayDrawer && (
        <div className="office-no-print fixed inset-0 z-40 flex justify-end bg-ink/30">
          <div className="h-full w-full max-w-md overflow-y-auto border-l border-chiseled bg-paper p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-parchment pb-3">
              <h3 className="font-serif text-lg text-ink">Today&apos;s Posted Receipts</h3>
              <button
                type="button"
                onClick={() => setShowTodayDrawer(false)}
                className="rounded-lg p-1 text-muted-stone hover:bg-travertine"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {todayReceipts.length === 0 ? (
              <p className="text-sm text-muted-stone">No receipts posted today yet.</p>
            ) : (
              <div className="divide-y divide-parchment">
                {todayReceipts.map((r) => (
                  <div key={r.ID} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <div className="font-semibold tabular-nums text-ink">
                        {parCode}-{r.receipt}
                      </div>
                      <div className="text-xs text-muted-stone">{r.donor || "—"}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums text-olive">
                        {formatPeso(r.total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowTodayDrawer(false);
                          openPrintReceipt(r.ID);
                        }}
                        className="rounded-lg border border-chiseled px-2.5 py-1 text-xs font-semibold hover:bg-travertine"
                      >
                        Print
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-5 border-t border-parchment pt-4">
              <Link
                href={editAmountHref}
                className="inline-flex w-full items-center justify-center rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
              >
                Open Edit Amount Tool
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Print Again Modal */}
      {showPrintAgain && (
        <div className="office-no-print fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-chiseled bg-paper p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-parchment pb-3">
              <h3 className="font-serif text-lg text-ink">Reprint Month Receipts</h3>
              <button
                type="button"
                onClick={() => setShowPrintAgain(false)}
                className="rounded-lg p-1 text-muted-stone hover:bg-travertine"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="divide-y divide-parchment">
              {monthReceipts.map((r) => (
                <div key={r.ID} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-semibold tabular-nums">
                      {parCode}-{r.receipt}{" "}
                      <span className="ml-1 text-xs font-normal text-muted-stone">{r.date}</span>
                    </div>
                    <div className="text-xs text-muted-stone">{r.donor || "—"}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-xs font-semibold text-olive">
                      {formatPeso(r.total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPrintAgain(false);
                        openPrintReceipt(r.ID);
                      }}
                      className="rounded-lg border border-chiseled px-2.5 py-1 text-xs font-semibold hover:bg-travertine"
                    >
                      View / Print
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
