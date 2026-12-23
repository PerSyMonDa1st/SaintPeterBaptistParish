"use client";

import { Printer } from "lucide-react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  formatFullDateLabel,
  formatMonthLabel,
  formatPeso,
  toManilaDateYYYYMMDD,
  toManilaMonthYYYYMM,
} from "@/lib/office/utils";

const REPORT_TITLES: Record<string, string> = {
  daily: "Daily Report",
  monthly: "Monthly Report",
  history: "Transaction History (General Ledger)",
  subsidiary: "Monthly Subsidiary Ledger",
  annual: "Annual Report",
  remittance: "Encode Remittance",
  curia: "Curia Report",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyReport = Record<string, any>;

export default function OfficeReportsPage() {
  const params = useParams<{ type: string }>();
  const reportType = params.type in REPORT_TITLES ? params.type : "daily";

  const [date, setDate] = useState(toManilaDateYYYYMMDD());
  const [month, setMonth] = useState(toManilaMonthYYYYMM());
  const [year, setYear] = useState(toManilaMonthYYYYMM().slice(0, 4));
  const [dailyScope, setDailyScope] = useState<"inc" | "dis" | "both" | "conso" | "all">("inc");
  const [historyMode, setHistoryMode] = useState<"day" | "month">("day");
  const [historyType, setHistoryType] = useState<"ALL" | "AR" | "CV">("ALL");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyShowAll, setHistoryShowAll] = useState(false);
  const [subCat, setSubCat] = useState<"inc" | "dis">("inc");
  const [subCode, setSubCode] = useState("");
  const [subItemId, setSubItemId] = useState("");

  const [data, setData] = useState<AnyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ type: reportType });
      if (reportType === "daily") {
        qs.set("date", date);
        qs.set("scope", dailyScope);
      } else if (reportType === "monthly" || reportType === "remittance" || reportType === "curia") {
        qs.set("month", month);
      } else if (reportType === "history") {
        qs.set("date", date);
        qs.set("mode", historyMode);
      } else if (reportType === "subsidiary") {
        qs.set("month", month);
        qs.set("category", subCat);
        if (subCode) qs.set("code", subCode);
        if (subItemId) qs.set("codeItemId", subItemId);
      } else if (reportType === "annual") {
        qs.set("year", year);
      }
      const res = await fetch(`/api/office/reports?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed loading report.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading report.");
    } finally {
      setLoading(false);
    }
  }, [reportType, date, month, year, dailyScope, historyMode, subCat, subCode, subItemId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRemitEdit = async (category: string, field: "details" | "amount", value: string) => {
    if (!data?.monRemit) return;
    setNotice(null);
    const res = await fetch("/api/office/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "saveRemitValue",
        monRemit: data.monRemit,
        month,
        category,
        field,
        value,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed saving remittance.");
      return;
    }
    setData(json);
    setNotice("Remittance updated.");
  };

  const handleIssueRemitVoucher = async () => {
    if (!data) return;
    if (!confirm(`Issue Curia Remittance voucher for ${formatMonthLabel(month)} (${formatPeso(data.grandTotal)})? This locks editing for the month.`)) {
      return;
    }
    setError(null);
    const res = await fetch("/api/office/disbursements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "postRemit",
        date: data.postDate,
        payee: "Oeconomus",
        amount: data.grandTotal,
        print: true,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed issuing remittance voucher.");
      return;
    }
    setNotice(`Issued Remittance Voucher CV #${json.committed.voucherNumber}.`);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="office-no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
            {REPORT_TITLES[reportType]}
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Live accounting report calculated directly from parishdb.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
        >
          <Printer className="h-4 w-4" />
          <span>Print Report</span>
        </button>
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

      {/* Controls Bar */}
      <div className="office-no-print flex flex-wrap items-end gap-3 rounded-2xl border border-chiseled bg-paper p-4 shadow-xs">
        {(reportType === "daily" || (reportType === "history" && historyMode === "day")) && (
          <label className="space-y-1 text-xs font-medium text-muted-stone">
            <span className="block">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setHistoryPage(1);
              }}
              className="rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
            />
          </label>
        )}
        {(reportType === "monthly" ||
          reportType === "subsidiary" ||
          reportType === "remittance" ||
          reportType === "curia") && (
          <label className="space-y-1 text-xs font-medium text-muted-stone">
            <span className="block">Month</span>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
            />
          </label>
        )}
        {reportType === "history" && historyMode === "month" && (
          <label className="space-y-1 text-xs font-medium text-muted-stone">
            <span className="block">Month</span>
            <input
              type="month"
              value={date.slice(0, 7)}
              onChange={(e) => {
                if (e.target.value) setDate(`${e.target.value}-01`);
                setHistoryPage(1);
              }}
              className="rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
            />
          </label>
        )}
        {reportType === "annual" && (
          <label className="space-y-1 text-xs font-medium text-muted-stone">
            <span className="block">Year</span>
            <input
              type="number"
              min="2017"
              max="2099"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-28 rounded-xl border border-chiseled px-3 py-2 text-sm tabular-nums text-ink"
            />
          </label>
        )}

        {reportType === "daily" && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["inc", "Cash Receipts"],
                ["dis", "Disbursements"],
                ["both", "Receipts & Disb."],
                ["conso", "Consolidated"],
                ["all", "All Transactions"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDailyScope(k)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                  dailyScope === k
                    ? "bg-umber text-walnut-ink"
                    : "border border-chiseled bg-paper text-ink hover:bg-travertine"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}

        {reportType === "history" && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHistoryMode("day");
                  setHistoryPage(1);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                  historyMode === "day" ? "bg-umber text-walnut-ink" : "border border-chiseled"
                }`}
              >
                Per Day
              </button>
              <button
                type="button"
                onClick={() => {
                  setHistoryMode("month");
                  setHistoryPage(1);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                  historyMode === "month" ? "bg-umber text-walnut-ink" : "border border-chiseled"
                }`}
              >
                Entire Month
              </button>
            </div>
            <div className="flex gap-1 rounded-xl border border-chiseled bg-travertine p-1">
              {(
                [
                  ["ALL", "All"],
                  ["AR", "AR Receipts"],
                  ["CV", "CV Vouchers"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setHistoryType(k);
                    setHistoryPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    historyType === k
                      ? "bg-paper text-umber shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="Filter history entries"
              value={historyQuery}
              onChange={(e) => {
                setHistoryQuery(e.target.value);
                setHistoryPage(1);
              }}
              placeholder="Filter ref, donor/payee, particulars..."
              className="min-w-[210px] rounded-xl border border-chiseled px-3 py-1.5 text-sm text-ink"
            />
          </div>
        )}

        {reportType === "subsidiary" && (
          <>
            <label className="space-y-1 text-xs font-medium text-muted-stone">
              <span className="block">Category</span>
              <select
                value={subCat}
                onChange={(e) => {
                  setSubCat(e.target.value as "inc" | "dis");
                  setSubCode("");
                  setSubItemId("");
                }}
                className="rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
              >
                <option value="inc">Receipts (inc)</option>
                <option value="dis">Disbursements (dis)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-muted-stone">
              <span className="block">Account Code</span>
              <select
                value={subCode}
                onChange={(e) => {
                  setSubCode(e.target.value);
                  setSubItemId("");
                }}
                className="rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
              >
                <option value="">All Codes</option>
                {(subCat === "inc" ? data?.incCodes : data?.disCodes)?.map((c: AnyReport) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.codeName}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-muted-stone">
              <span className="block">Sub-Item</span>
              <select
                value={subItemId}
                onChange={(e) => setSubItemId(e.target.value)}
                className="rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
              >
                <option value="">All Items</option>
                {(subCat === "inc" ? data?.incItems : data?.disItems)
                  ?.filter((it: AnyReport) => !subCode || it.codeID === subCode)
                  .map((it: AnyReport) => (
                    <option key={it.ID} value={it.ID}>
                      {it.codeID}-{it.subCode} {it.codeItemName}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
      </div>

      {/* Report Body */}
      <section className="office-print-sheet rounded-2xl border border-chiseled bg-paper p-6 shadow-xs sm:p-8">
        {loading || !data ? (
          <p className="py-10 text-center text-sm text-muted-stone">Loading report...</p>
        ) : (
          <div className="space-y-6">
            <div className="border-b border-chiseled pb-4 text-center">
              <div className="text-xs uppercase tracking-widest text-muted-stone">
                Archdiocese of Caceres
              </div>
              <div className="font-serif text-xl font-semibold text-ink">
                {data.parish?.parName}
              </div>
              <div className="text-xs text-muted-stone">{data.parish?.parAdd}</div>
              <div className="mt-2 font-semibold uppercase tracking-wide text-ink">
                {REPORT_TITLES[reportType]}
                {reportType === "daily" && ` — ${formatFullDateLabel(date)}`}
                {(reportType === "monthly" ||
                  reportType === "subsidiary" ||
                  reportType === "remittance" ||
                  reportType === "curia") &&
                  ` — ${formatMonthLabel(month)}`}
                {reportType === "annual" && ` — ${year}`}
              </div>
            </div>

            {reportType === "daily" && (
              <div className="space-y-6">
                {dailyScope !== "dis" && (
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-olive">
                      Acknowledgement Receipts
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-chiseled">
                      <table className="w-full text-xs">
                        <thead className="bg-parchment">
                          <tr>
                            <th className="px-2.5 py-2 text-left">AR #</th>
                            <th className="px-2.5 py-2 text-left">Donor</th>
                            <th className="px-2.5 py-2 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-parchment">
                          {data.receipts.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="px-3 py-5 text-center text-muted-stone">
                                No receipts on this date.
                              </td>
                            </tr>
                          ) : (
                            data.receipts.map((r: AnyReport) => (
                              <tr key={r.id}>
                                <td className="px-2.5 py-2 tabular-nums font-medium">
                                  {data.parish.parCode}-{r.receipt}
                                </td>
                                <td className="px-2.5 py-2">{r.donor}</td>
                                <td className="px-2.5 py-2 text-right tabular-nums">
                                  {formatPeso(r.total)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot className="bg-travertine font-semibold">
                          <tr>
                            <td colSpan={2} className="px-2.5 py-2 text-right">
                              TOTAL RECEIPTS
                            </td>
                            <td className="px-2.5 py-2 text-right tabular-nums text-olive">
                              {formatPeso(data.receiptGrandTotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}

                {dailyScope !== "inc" && (
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-crimson-deep">
                      Cash Disbursements
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-chiseled">
                      <table className="w-full text-xs">
                        <thead className="bg-parchment">
                          <tr>
                            <th className="px-2.5 py-2 text-left">CV #</th>
                            <th className="px-2.5 py-2 text-left">Payee</th>
                            <th className="px-2.5 py-2 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-parchment">
                          {data.disbursements.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="px-3 py-5 text-center text-muted-stone">
                                No disbursements on this date.
                              </td>
                            </tr>
                          ) : (
                            data.disbursements.map((v: AnyReport) => (
                              <tr key={v.id}>
                                <td className="px-2.5 py-2 tabular-nums font-medium">
                                  {data.parish.parCode}-{v.voucher}
                                </td>
                                <td className="px-2.5 py-2">{v.payee}</td>
                                <td className="px-2.5 py-2 text-right tabular-nums">
                                  {formatPeso(v.total)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot className="bg-travertine font-semibold">
                          <tr>
                            <td colSpan={2} className="px-2.5 py-2 text-right">
                              TOTAL DISBURSEMENTS
                            </td>
                            <td className="px-2.5 py-2 text-right tabular-nums text-crimson-deep">
                              {formatPeso(data.disburseGrandTotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {reportType === "monthly" && (
              <div className="space-y-6">
                {[
                  { label: "Acknowledgement Receipts", group: data.income, color: "text-olive" },
                  { label: "Disbursements", group: data.disbursements, color: "text-crimson-deep" },
                ].map((section) => (
                  <div key={section.label}>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-umber">
                      {section.label}
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-chiseled">
                      <table className="w-full text-xs">
                        <tbody className="divide-y divide-parchment">
                          {section.group.groups.map((g: AnyReport) => (
                            <>
                              <tr key={`g-${g.code}`} className="bg-travertine/70 font-semibold">
                                <td className="px-3 py-2" colSpan={2}>
                                  {g.code} - {g.codeName}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {g.total > 0 ? formatPeso(g.total) : "—"}
                                </td>
                              </tr>
                              {g.items
                                .filter((it: AnyReport) => it.amount > 0)
                                .map((it: AnyReport) => (
                                  <tr key={`it-${it.id}`}>
                                    <td className="w-12 px-3 py-1.5" />
                                    <td className="px-3 py-1.5 text-muted-stone">
                                      {it.subCode} - {it.codeItemName}
                                    </td>
                                    <td className="px-3 py-1.5 text-right tabular-nums">
                                      {formatPeso(it.amount)}
                                    </td>
                                  </tr>
                                ))}
                            </>
                          ))}
                        </tbody>
                        <tfoot className="border-t border-chiseled bg-parchment font-semibold">
                          <tr>
                            <td colSpan={2} className="px-3 py-2.5 text-right">
                              TOTAL {section.label.toUpperCase()}
                            </td>
                            <td className={`px-3 py-2.5 text-right tabular-nums ${section.color}`}>
                              {formatPeso(section.group.grandTotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {reportType === "history" && (() => {
              const HISTORY_PAGE_SIZE = 60;
              const hq = historyQuery.trim().toLowerCase();
              const filtered = (data.entries as AnyReport[]).filter((e: AnyReport) => {
                if (historyType !== "ALL" && e.kind !== historyType) return false;
                if (!hq) return true;
                return (
                  String(e.ref ?? "").toLowerCase().includes(hq) ||
                  String(e.party ?? "").toLowerCase().includes(hq) ||
                  String(e.particulars ?? "").toLowerCase().includes(hq)
                );
              });
              const totalHPages = Math.max(1, Math.ceil(filtered.length / HISTORY_PAGE_SIZE));
              const safeHPage = Math.min(Math.max(1, historyPage), totalHPages);
              const visible = historyShowAll
                ? filtered
                : filtered.slice((safeHPage - 1) * HISTORY_PAGE_SIZE, safeHPage * HISTORY_PAGE_SIZE);
              const hStart = filtered.length === 0 ? 0 : historyShowAll ? 1 : (safeHPage - 1) * HISTORY_PAGE_SIZE + 1;
              const hEnd = historyShowAll ? filtered.length : Math.min(safeHPage * HISTORY_PAGE_SIZE, filtered.length);
              return (
                <div className="space-y-3">
                  <div className="office-no-print flex flex-wrap items-center justify-between gap-2 text-xs text-muted-stone">
                    <span className="tabular-nums">
                      Showing {hStart}–{hEnd} of {filtered.length} entries
                      {(historyType !== "ALL" || hq) && ` (filtered from ${data.entries.length})`}
                    </span>
                    <div className="flex items-center gap-3">
                      {filtered.length > HISTORY_PAGE_SIZE && (
                        <button
                          type="button"
                          onClick={() => setHistoryShowAll((v) => !v)}
                          className="font-semibold text-umber hover:underline"
                        >
                          {historyShowAll ? "Paginate (60 / page)" : `Show All (${filtered.length})`}
                        </button>
                      )}
                      {(historyType !== "ALL" || hq) && (
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryType("ALL");
                            setHistoryQuery("");
                            setHistoryPage(1);
                          }}
                          className="font-semibold text-umber hover:underline"
                        >
                          Clear filter
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-chiseled">
                    <table className="w-full text-xs">
                      <thead className="bg-parchment">
                        <tr>
                          <th className="px-3 py-2 text-left">Type</th>
                          <th className="px-3 py-2 text-left">Date</th>
                          <th className="px-3 py-2 text-left">Reference</th>
                          <th className="px-3 py-2 text-left">Donor / Payee</th>
                          <th className="px-3 py-2 text-left">Particulars</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-parchment">
                        {visible.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-3 py-6 text-center text-muted-stone">
                              No entries match your filter.
                            </td>
                          </tr>
                        ) : (
                          visible.map((e: AnyReport) => (
                            <tr key={`${e.kind}-${e.id}`}>
                              <td className="px-3 py-2 font-semibold">{e.kind}</td>
                              <td className="px-3 py-2 tabular-nums">{e.date}</td>
                              <td className="px-3 py-2 tabular-nums">{e.ref}</td>
                              <td className="px-3 py-2">{e.party}</td>
                              <td className="px-3 py-2 text-muted-stone">{e.particulars}</td>
                              <td
                                className={`px-3 py-2 text-right tabular-nums font-medium ${
                                  e.kind === "AR" ? "text-olive" : "text-crimson-deep"
                                }`}
                              >
                                {formatPeso(e.amount)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  {!historyShowAll && totalHPages > 1 && (
                    <div className="office-no-print flex items-center justify-center gap-3 text-xs">
                      <button
                        type="button"
                        disabled={safeHPage <= 1}
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-chiseled bg-paper px-3 py-1.5 font-semibold text-ink hover:bg-travertine disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <span className="tabular-nums text-muted-stone">
                        Page {safeHPage} of {totalHPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeHPage >= totalHPages}
                        onClick={() => setHistoryPage((p) => Math.min(totalHPages, p + 1))}
                        className="rounded-lg border border-chiseled bg-paper px-3 py-1.5 font-semibold text-ink hover:bg-travertine disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {reportType === "subsidiary" && (
              <div className="overflow-x-auto rounded-xl border border-chiseled">
                <table className="w-full text-xs">
                  <thead className="bg-parchment">
                    <tr>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Ref #</th>
                      <th className="px-3 py-2 text-left">Code</th>
                      <th className="px-3 py-2 text-left">Party</th>
                      <th className="px-3 py-2 text-left">Particulars</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-parchment">
                    {data.rows.map((r: AnyReport) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 tabular-nums">{r.date}</td>
                        <td className="px-3 py-2 tabular-nums">{r.refNo}</td>
                        <td className="px-3 py-2">{r.code} ({r.codeItemName})</td>
                        <td className="px-3 py-2">{r.party}</td>
                        <td className="px-3 py-2 text-muted-stone">{r.particulars}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatPeso(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-travertine font-semibold">
                    <tr>
                      <td colSpan={5} className="px-3 py-2.5 text-right">
                        TOTAL
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatPeso(data.total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {reportType === "annual" && (
              <div className="space-y-6">
                {[
                  { label: "Annual Receipts", block: data.income },
                  { label: "Annual Disbursements", block: data.disbursements },
                ].map((sec) => (
                  <div key={sec.label} className="overflow-x-auto rounded-xl border border-chiseled">
                    <div className="bg-travertine px-3 py-2 text-xs font-semibold uppercase tracking-wide">
                      {sec.label} ({year})
                    </div>
                    <table className="w-full min-w-[900px] text-[11px]">
                      <thead className="bg-parchment">
                        <tr>
                          <th className="px-2 py-2 text-left">Account</th>
                          {data.months.map((m: string) => (
                            <th key={m} className="px-1.5 py-2 text-right tabular-nums">
                              {m}
                            </th>
                          ))}
                          <th className="px-2 py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-parchment">
                        {sec.block.rows.map((r: AnyReport) => (
                          <tr key={r.code}>
                            <td className="px-2 py-1.5 font-medium whitespace-nowrap">
                              {r.code} - {r.codeName}
                            </td>
                            {data.months.map((m: string) => (
                              <td key={m} className="px-1.5 py-1.5 text-right tabular-nums">
                                {r.byMonth[m] > 0 ? r.byMonth[m].toFixed(2) : "—"}
                              </td>
                            ))}
                            <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
                              {formatPeso(r.total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-travertine font-semibold">
                        <tr>
                          <td className="px-2 py-2">TOTAL</td>
                          {data.months.map((m: string) => (
                            <td key={m} className="px-1.5 py-2 text-right tabular-nums">
                              {sec.block.monthlyTotals[m] > 0
                                ? sec.block.monthlyTotals[m].toFixed(0)
                                : "—"}
                            </td>
                          ))}
                          <td className="px-2 py-2 text-right tabular-nums">
                            {formatPeso(sec.block.grandTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ))}
              </div>
            )}

            {reportType === "remittance" && (
              <div className="space-y-4">
                {data.voucherIssued && (
                  <div className="rounded-xl border border-brass/30 bg-brass-wash px-4 py-3 text-xs text-brass-deep">
                    Remittance voucher CV #{data.voucherIssued} has already been issued for this
                    month. Editing is locked.
                  </div>
                )}
                <div className="overflow-x-auto rounded-xl border border-chiseled">
                  <table className="w-full text-sm">
                    <thead className="bg-parchment text-xs font-semibold">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Item</th>
                        <th className="px-3 py-2.5 text-left">Details</th>
                        <th className="w-40 px-3 py-2.5 text-right">Amount (₱)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-parchment">
                      <tr>
                        <td className="px-3 py-2.5">15% of CODE I</td>
                        <td className="px-3 py-2.5 text-xs text-muted-stone tabular-nums">
                          Code I Total: {formatPeso(data.codeITotal)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatPeso(data.codeIShare)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2.5">Total of CODE IV</td>
                        <td />
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatPeso(data.codeIVTotal)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2.5">Total of CODE V</td>
                        <td />
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatPeso(data.codeVTotal)}
                        </td>
                      </tr>
                      {(
                        [
                          ["bination", "Binaciones Ad Intentionem", "No."],
                          ["confirmations", "Confirmations", "No."],
                          ["sepultura", "Sepultura (Net)", ""],
                          ["others1", "Others 1", "Specify"],
                          ["others2", "Others 2", "Specify"],
                          ["others3", "Others 3", "Specify"],
                        ] as const
                      ).map(([cat, label, hint]) => {
                        const row = data.manual[cat];
                        return (
                          <tr key={cat}>
                            <td className="px-3 py-2.5">{label}</td>
                            <td className="px-3 py-2.5">
                              {hint ? (
                                <input
                                  disabled={Boolean(data.voucherIssued)}
                                  defaultValue={row.details}
                                  placeholder={hint}
                                  onBlur={(e) => handleRemitEdit(cat, "details", e.target.value)}
                                  className="w-full max-w-xs rounded-lg border border-chiseled px-2.5 py-1 text-xs"
                                />
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <input
                                type="number"
                                step="0.01"
                                disabled={Boolean(data.voucherIssued)}
                                defaultValue={row.amount || ""}
                                onBlur={(e) => handleRemitEdit(cat, "amount", e.target.value)}
                                className="w-32 rounded-lg border border-chiseled px-2.5 py-1 text-right text-sm tabular-nums"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-travertine font-semibold">
                      <tr>
                        <td colSpan={2} className="px-3 py-3 text-right">
                          TOTAL REMITTANCE
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-umber">
                          {formatPeso(data.grandTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <div className="office-no-print flex justify-end">
                  <button
                    type="button"
                    disabled={!data.canIssueVoucher || data.grandTotal <= 0}
                    onClick={handleIssueRemitVoucher}
                    className="rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
                  >
                    Issue Curia Remittance Voucher ({data.postDate})
                  </button>
                </div>
              </div>
            )}

            {reportType === "curia" && (
              <div className="space-y-6">
                {[
                  { title: "A. General Fund Report", fund: data.generalFund },
                  { title: "B. Development Fund Report", fund: data.developmentFund },
                ].map((block) => (
                  <div key={block.title} className="overflow-x-auto rounded-xl border border-chiseled">
                    <div className="flex items-center justify-between bg-travertine px-4 py-2.5 text-xs font-semibold uppercase tracking-wide">
                      <span>{block.title}</span>
                      <span className="tabular-nums">
                        Beginning Balance: {formatPeso(block.fund.beginningBalance)}
                      </span>
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-parchment">
                        <tr className="bg-limestone/60 font-semibold">
                          <td colSpan={2} className="px-4 py-2">
                            CASH RECEIPTS
                          </td>
                        </tr>
                        {block.fund.receipts.map((r: AnyReport) => (
                          <tr key={`r-${r.code}`}>
                            <td className="px-4 py-1.5">
                              {r.code} - {r.codeName}
                            </td>
                            <td className="px-4 py-1.5 text-right tabular-nums">
                              {formatPeso(r.amount)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-olive-wash/60 font-semibold">
                          <td className="px-4 py-2">TOTAL RECEIPTS</td>
                          <td className="px-4 py-2 text-right tabular-nums text-olive">
                            {formatPeso(block.fund.totalReceipts)}
                          </td>
                        </tr>
                        <tr className="bg-limestone/60 font-semibold">
                          <td colSpan={2} className="px-4 py-2">
                            DISBURSEMENTS
                          </td>
                        </tr>
                        {block.fund.disbursements.map((d: AnyReport) => (
                          <tr key={`d-${d.code}`}>
                            <td className="px-4 py-1.5">
                              {d.code} - {d.codeName}
                            </td>
                            <td className="px-4 py-1.5 text-right tabular-nums">
                              {formatPeso(d.amount)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-crimson-wash/60 font-semibold">
                          <td className="px-4 py-2">TOTAL DISBURSEMENTS</td>
                          <td className="px-4 py-2 text-right tabular-nums text-crimson-deep">
                            ({formatPeso(block.fund.totalDisbursements)})
                          </td>
                        </tr>
                      </tbody>
                      <tfoot className="border-t border-chiseled bg-parchment font-semibold">
                        <tr>
                          <td className="px-4 py-3">ENDING BALANCE</td>
                          <td className="px-4 py-3 text-right text-sm tabular-nums text-ink">
                            {formatPeso(block.fund.endingBalance)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
