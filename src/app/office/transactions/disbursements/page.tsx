"use client";

import { Plus, Printer, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatPeso } from "@/lib/office/utils";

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

interface VoucherLine {
  ID: number;
  code: string;
  codeItemNameID: number;
  subCode: number | null;
  codeItemName: string | null;
  particulars: string;
  amount: number;
}

interface VoucherDetail {
  header: {
    ID: number;
    date: string | null;
    parCode: string;
    voucher: number;
    payee: string | null;
    approved: string | null;
  };
  lines: VoucherLine[];
  total: number;
}

interface VoucherSummary {
  ID: number;
  date: string;
  voucher: number;
  payee: string;
  total: number;
}

export default function OfficeDisbursementsPage() {
  const [parName, setParName] = useState("San Pedro Bautista Parish");
  const [parAdd, setParAdd] = useState("");
  const [parCode, setParCode] = useState("spbp");
  const [staffName, setStaffName] = useState("");
  const [parishPriest, setParishPriest] = useState("");
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [codeItems, setCodeItems] = useState<CodeItemRow[]>([]);

  const [draft, setDraft] = useState<VoucherDetail | null>(null);
  const [nextVoucher, setNextVoucher] = useState(1);
  const [allowLastMonth, setAllowLastMonth] = useState(false);
  const [lastMonth28th, setLastMonth28th] = useState("");
  const [recordLastMonth, setRecordLastMonth] = useState(false);
  const [monthVouchers, setMonthVouchers] = useState<VoucherSummary[]>([]);

  const [payee, setPayee] = useState("");
  const [selectedCode, setSelectedCode] = useState("III");
  const [selectedItemId, setSelectedItemId] = useState(0);
  const [particulars, setParticulars] = useState("");
  const [amount, setAmount] = useState("");

  const [previewModal, setPreviewModal] = useState<VoucherDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const disCodes = useMemo(() => codes.filter((c) => c.category === "dis"), [codes]);
  const filteredItems = useMemo(
    () => codeItems.filter((i) => i.category === "dis" && i.codeID === selectedCode),
    [codeItems, selectedCode]
  );

  useEffect(() => {
    if (filteredItems.length > 0 && !filteredItems.some((i) => i.ID === selectedItemId)) {
      setSelectedItemId(filteredItems[0].ID);
    }
  }, [filteredItems, selectedItemId]);

  const loadAll = useCallback(async () => {
    try {
      const [bRes, dRes] = await Promise.all([
        fetch("/api/office/bootstrap"),
        fetch("/api/office/disbursements"),
      ]);
      const b = await bRes.json();
      const d = await dRes.json();
      if (!bRes.ok) throw new Error(b.error || "Failed loading bootstrap.");
      if (!dRes.ok) throw new Error(d.error || "Failed loading disbursements.");

      setParName(b.parishSettings?.parName || "San Pedro Bautista Parish");
      setParAdd(b.parishSettings?.parAdd || "");
      setParCode(b.user?.parCode || "spbp");
      setStaffName(b.user?.fullName || "");
      setCodes(b.codes || []);
      setCodeItems(b.codeItems || []);

      setDraft(d.draft || null);
      setPayee(d.draft?.header?.payee || "");
      setNextVoucher(d.nextVoucher || 1);
      setParishPriest(d.parishPriest || "");
      setAllowLastMonth(Boolean(d.allowLastMonth));
      setLastMonth28th(d.lastMonth28th || "");
      setMonthVouchers(d.monthVouchers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading page.");
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const postAction = async (payload: Record<string, unknown>) => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/office/disbursements", {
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
    if (selectedCode === "IX") {
      setError("Go to Reports -> Encode Remittance to issue a Curia Remittance voucher.");
      return;
    }
    const data = await postAction({
      action: "addLine",
      code: selectedCode,
      codeItemNameID: selectedItemId,
      payee,
      particulars,
      amount,
    });
    if (data?.draft) {
      setDraft(data.draft);
      setParticulars("");
      setAmount("");
      setNotice("Line item added to draft voucher.");
    }
  };

  const handlePost = async (printNow: boolean) => {
    setNotice(null);
    const data = await postAction({
      action: "postVoucher",
      print: printNow,
      recordLastMonth,
    });
    if (data?.committed) {
      setNotice(`Posted Cash Voucher CV #${data.committed.voucherNumber}.`);
      if (printNow && data.voucher) {
        setPreviewModal(data.voucher);
        setTimeout(() => window.print(), 250);
      }
      setDraft(null);
      setPayee("");
      setRecordLastMonth(false);
      await loadAll();
    }
  };

  const openPrintVoucher = async (id: number) => {
    const res = await fetch(`/api/office/disbursements?voucherId=${id}`);
    if (res.ok) {
      const data = await res.json();
      setPreviewModal(data.voucher);
    }
  };

  return (
    <div className="space-y-6">
      <div className="office-no-print">
        <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
          Disbursements (Cash Vouchers)
        </h1>
        <p className="mt-1 text-sm text-muted-stone">
          Record expenses and print official Cash Vouchers directly in parishdb.
        </p>
      </div>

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
            <h2 className="mb-4 text-sm font-semibold text-ink">Voucher Details</h2>
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-stone">Payee</span>
                <input
                  value={payee}
                  onChange={(e) => setPayee(e.target.value)}
                  onBlur={() => {
                    if (draft?.header?.ID) {
                      postAction({ action: "updatePayee", voucherId: draft.header.ID, payee });
                    }
                  }}
                  placeholder="Enter payee name..."
                  className="w-full rounded-xl border border-chiseled px-3 py-2.5 text-sm"
                />
              </label>
              <div className="space-y-1">
                <span className="block text-xs font-medium text-muted-stone">Next CV #</span>
                <div className="inline-flex h-[42px] items-center rounded-xl border border-brass/30 bg-brass-wash px-4 font-semibold tabular-nums text-brass-deep">
                  CV #{nextVoucher}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-ink">Add Expense Line</h2>
            <form onSubmit={handleAddLine} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-stone">Account Category</span>
                  <select
                    value={selectedCode}
                    onChange={(e) => setSelectedCode(e.target.value)}
                    className="w-full rounded-xl border border-chiseled px-3 py-2.5 text-sm"
                  >
                    {disCodes.map((c) => (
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
                    placeholder="Optional custom explanation"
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
                    className="inline-flex h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-5 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-ink">Voucher Line Items</h2>
            <div className="overflow-x-auto rounded-xl border border-chiseled">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead className="border-b border-chiseled bg-parchment text-xs font-semibold text-ink-secondary">
                  <tr>
                    <th className="w-24 px-3 py-2.5">Code</th>
                    <th className="px-3 py-2.5">Particulars</th>
                    <th className="w-32 px-3 py-2.5 text-right">Amount</th>
                    <th className="w-24 px-3 py-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-parchment">
                  {!draft?.lines?.length ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-muted-stone">
                        No disbursement items yet.
                      </td>
                    </tr>
                  ) : (
                    draft.lines.map((line) => (
                      <tr key={line.ID}>
                        <td className="px-3 py-3 font-medium tabular-nums">
                          {line.code}-{line.subCode ?? "?"}
                        </td>
                        <td className="px-3 py-3">
                          <input
                            defaultValue={line.particulars}
                            onBlur={(e) => {
                              if (e.target.value !== line.particulars) {
                                postAction({
                                  action: "updateLine",
                                  id: line.ID,
                                  particulars: e.target.value,
                                }).then((d) => d?.voucher && setDraft(d.voucher));
                              }
                            }}
                            className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm hover:border-chiseled focus:border-umber focus:bg-paper"
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            defaultValue={line.amount || ""}
                            onBlur={(e) => {
                              if (Number(e.target.value) !== line.amount) {
                                postAction({
                                  action: "updateLine",
                                  id: line.ID,
                                  amount: e.target.value,
                                }).then((d) => d?.voucher && setDraft(d.voucher));
                              }
                            }}
                            className="w-24 rounded-lg border border-transparent bg-transparent px-2 py-1 text-right text-sm tabular-nums hover:border-chiseled focus:border-umber focus:bg-paper"
                          />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              postAction({ action: "deleteLine", id: line.ID }).then(
                                (d) => d?.voucher && setDraft(d.voucher)
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-crimson/20 bg-crimson-wash px-2.5 py-1 text-xs font-semibold text-crimson-deep"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="border-t border-chiseled bg-travertine">
                  <tr>
                    <td colSpan={2} className="px-4 py-3 font-semibold">
                      Grand Total
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-crimson-deep">
                      {formatPeso(draft?.total ?? 0)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>

            {allowLastMonth && (
              <label className="mt-4 flex items-center gap-2 rounded-xl border border-brass/30 bg-brass-wash px-3.5 py-2.5 text-xs text-brass-deep">
                <input
                  type="checkbox"
                  checked={recordLastMonth}
                  onChange={(e) => setRecordLastMonth(e.target.checked)}
                  className="accent-umber"
                />
                <span>
                  Record this for previous month? (Allowed days 1–7 only; saved as {lastMonth28th})
                </span>
              </label>
            )}

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy || !draft?.lines?.length || (draft?.total ?? 0) <= 0}
                onClick={() => handlePost(true)}
                className="rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
              >
                Post &amp; Print Voucher
              </button>
              <button
                type="button"
                disabled={!draft?.lines?.length}
                onClick={() => setPreviewModal(draft)}
                className="rounded-xl border border-chiseled bg-paper px-5 py-2.5 text-sm font-semibold text-ink hover:bg-travertine"
              >
                Print Preview
              </button>
              <button
                type="button"
                disabled={busy || !draft?.lines?.length || (draft?.total ?? 0) <= 0}
                onClick={() => handlePost(false)}
                className="rounded-xl border border-chiseled bg-paper px-5 py-2.5 text-sm font-semibold text-muted-stone hover:bg-travertine"
              >
                Post Without Printing
              </button>
            </div>
          </section>
        </div>

        <section className="rounded-2xl border border-chiseled bg-paper p-5 shadow-xs sm:p-6">
          <h2 className="mb-3 text-sm font-semibold text-ink">This Month&apos;s Vouchers</h2>
          {monthVouchers.length === 0 ? (
            <p className="text-xs text-muted-stone">No vouchers issued this month yet.</p>
          ) : (
            <div className="max-h-[540px] divide-y divide-parchment overflow-y-auto">
              {monthVouchers.map((v) => (
                <div key={v.ID} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0 pr-2">
                    <div className="font-semibold tabular-nums">
                      {parCode}-{v.voucher}
                    </div>
                    <div className="truncate text-xs text-muted-stone">
                      {v.payee || "—"} · {v.date}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums text-crimson-deep">
                      {formatPeso(v.total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openPrintVoucher(v.ID)}
                      className="rounded-lg border border-chiseled px-2 py-1 text-xs font-semibold hover:bg-travertine"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 office-print-sheet">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-chiseled bg-paper p-6 shadow-lg office-print-sheet">
            <div className="office-no-print mb-4 flex items-center justify-between border-b border-parchment pb-3">
              <h3 className="font-serif text-lg text-ink">Cash Voucher Print View</h3>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded-lg p-1 text-muted-stone hover:bg-travertine"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="text-center">
                <div className="text-xs uppercase tracking-widest text-muted-stone">
                  Archdiocese of Caceres
                </div>
                <div className="font-serif text-xl font-semibold">{parName}</div>
                <div className="text-xs text-muted-stone">{parAdd}</div>
                <div className="mt-2 font-semibold uppercase tracking-wide">Cash Disbursement</div>
              </div>
              <div className="flex justify-between border-y border-chiseled py-2 text-xs">
                <span>
                  CV No.:{" "}
                  <strong className="tabular-nums">
                    {parCode}-{previewModal.header.voucher || "DRAFT"}
                  </strong>
                </span>
                <span>Date: {previewModal.header.date || (recordLastMonth ? lastMonth28th : "Today")}</span>
              </div>
              <div className="text-xs">
                PAY TO: <strong>{previewModal.header.payee || "—"}</strong>
              </div>
              <table className="w-full border border-chiseled text-xs">
                <thead className="bg-parchment">
                  <tr>
                    <th className="border-b border-chiseled px-2.5 py-1.5 text-left">Code</th>
                    <th className="border-b border-chiseled px-2.5 py-1.5 text-left">Explanation</th>
                    <th className="border-b border-chiseled px-2.5 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {previewModal.lines.map((l) => (
                    <tr key={l.ID} className="border-b border-parchment">
                      <td className="px-2.5 py-2 tabular-nums">
                        {l.code}-{l.subCode}
                      </td>
                      <td className="px-2.5 py-2">{l.particulars}</td>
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
              <div className="grid grid-cols-3 gap-6 pt-8 text-center text-xs">
                <div>
                  <div className="border-t border-ink pt-1">{staffName || "—"}</div>
                  <div className="text-[11px] text-muted-stone">Prepared by</div>
                </div>
                <div>
                  <div className="border-t border-ink pt-1">
                    {previewModal.header.approved || parishPriest || "—"}
                  </div>
                  <div className="text-[11px] text-muted-stone">Approved by (Parish Priest)</div>
                </div>
                <div>
                  <div className="border-t border-ink pt-1">&nbsp;</div>
                  <div className="text-[11px] text-muted-stone">Received by / Date</div>
                </div>
              </div>
            </div>

            <div className="office-no-print mt-6 flex justify-end gap-2 border-t border-parchment pt-4">
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded-xl border border-chiseled px-4 py-2 text-xs font-semibold hover:bg-travertine"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
