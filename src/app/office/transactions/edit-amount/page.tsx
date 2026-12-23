"use client";

import { Ban, Printer, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatPeso, mmddyyyyToIso } from "@/lib/office/utils";

interface SearchResult {
  ID: number;
  date: string;
  receipt: number;
  donor: string;
  total: number;
}

interface ReceiptDetail {
  header: {
    ID: number;
    parCode: string;
    date: string;
    receipt: number;
    donor: string;
  };
  lines: Array<{
    ID: number;
    code: string;
    subCode: number | null;
    particulars: string;
    amount: number;
  }>;
  total: number;
}

const RECEIPT_PAGE_SIZE = 60;

export default function OfficeEditAmountPage() {
  const [query, setQuery] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [codeFilter, setCodeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [incCodes, setIncCodes] = useState<Array<{ code: string; codeName: string }>>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState<ReceiptDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/office/bootstrap")
      .then((r) => r.json())
      .then((b) => {
        const codes = Array.isArray(b.codes) ? b.codes : [];
        setIncCodes(codes.filter((c: { category?: string }) => c.category === "inc"));
      })
      .catch(() => undefined);
  }, []);

  const runSearch = useCallback(async (q: string, m: string, c: string, p = 1) => {
    setError(null);
    const qs = new URLSearchParams({
      search: q,
      page: String(p),
      pageSize: String(RECEIPT_PAGE_SIZE),
    });
    if (m) qs.set("month", m);
    if (c) qs.set("code", c);
    const res = await fetch(`/api/office/receipts?${qs.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Search failed.");
      return;
    }
    const nextResults: SearchResult[] = data.results || [];
    setResults(nextResults);
    setTotalCount(Number(data.totalCount ?? nextResults.length));
    setTotalPages(Math.max(1, Number(data.totalPages ?? 1)));
    setPage(Number(data.page ?? p));
  }, []);

  useEffect(() => {
    runSearch(query, monthFilter, codeFilter, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthFilter, codeFilter, runSearch]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await runSearch(query, monthFilter, codeFilter, 1);
  };

  const clearFilters = () => {
    setQuery("");
    setMonthFilter("");
    setCodeFilter("");
    setPage(1);
    runSearch("", "", "", 1);
  };

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * RECEIPT_PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * RECEIPT_PAGE_SIZE, totalCount);

  const openReceipt = async (id: number) => {
    setNotice(null);
    setError(null);
    const res = await fetch(`/api/office/receipts?receiptId=${id}`);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed loading receipt.");
      return;
    }
    setSelected(data.receipt);
  };

  const post = async (payload: Record<string, unknown>, msg: string) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/office/receipts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Update failed.");
      return;
    }
    if (data.receipt) setSelected(data.receipt);
    setNotice(msg);
    await runSearch(query, monthFilter, codeFilter, page);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
          Edit Receipt Amount &amp; Entries
        </h1>
        <p className="mt-1 text-sm text-muted-stone">
          Search any posted Acknowledgement Receipt to adjust amounts, donor, date, or cancel entries.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-crimson/30 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-olive/30 bg-olive-wash px-4 py-3 text-sm text-olive">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleSearch}
        className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-chiseled bg-paper p-4 shadow-xs"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ash-stone" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by AR number, donor name, date (MM-DD-YYYY), or particulars..."
            className="w-full rounded-xl border border-chiseled py-2.5 pl-9 pr-3 text-sm"
          />
        </div>
        <input
          type="month"
          aria-label="Filter by month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="rounded-xl border border-chiseled bg-paper px-3 py-2.5 text-sm text-ink"
        />
        <select
          aria-label="Filter by account code"
          value={codeFilter}
          onChange={(e) => setCodeFilter(e.target.value)}
          className="max-w-[220px] rounded-xl border border-chiseled bg-paper px-3 py-2.5 text-sm text-ink"
        >
          <option value="">All Codes</option>
          {incCodes.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.codeName}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
        >
          Search
        </button>
        {(query || monthFilter || codeFilter) && (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-xl border border-chiseled px-4 py-2.5 text-sm font-semibold text-umber hover:bg-travertine"
          >
            Clear
          </button>
        )}
      </form>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="flex max-h-[680px] flex-col rounded-2xl border border-chiseled bg-paper p-4 shadow-xs">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide tabular-nums text-muted-stone">
            Search Results ({totalCount > 0 ? `Showing ${rangeStart}–${rangeEnd} of ${totalCount}` : "0"})
          </h2>
          <div className="flex-1 overflow-y-auto">
            {results.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-stone">
                No matching receipts found.
              </p>
            ) : (
              <div className="divide-y divide-parchment">
                {results.map((r) => (
                  <button
                    key={r.ID}
                    type="button"
                    onClick={() => openReceipt(r.ID)}
                    className={`flex w-full items-center justify-between py-3 text-left text-sm transition-colors hover:bg-travertine/60 px-2 rounded-lg ${
                      selected?.header.ID === r.ID ? "bg-brass-wash/50" : ""
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold tabular-nums">AR #{r.receipt}</div>
                      <div className="truncate text-xs text-muted-stone">
                        {r.donor || "—"} · {r.date}
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-olive">
                      {formatPeso(r.total)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-parchment pt-3 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => runSearch(query, monthFilter, codeFilter, Math.max(1, page - 1))}
                className="rounded-lg border border-chiseled bg-paper px-2.5 py-1 font-semibold text-ink hover:bg-travertine disabled:opacity-40"
              >
                Prev
              </button>
              <span className="tabular-nums text-muted-stone">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() =>
                  runSearch(query, monthFilter, codeFilter, Math.min(totalPages, page + 1))
                }
                className="rounded-lg border border-chiseled bg-paper px-2.5 py-1 font-semibold text-ink hover:bg-travertine disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-chiseled bg-paper p-6 shadow-xs lg:col-span-2">
          {!selected ? (
            <p className="py-12 text-center text-sm text-muted-stone">
              Select a receipt from the results list to edit its entries.
            </p>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-parchment pb-4">
                <div>
                  <h2 className="font-serif text-2xl text-ink tabular-nums">
                    {selected.header.parCode}-{selected.header.receipt}
                  </h2>
                  <p className="text-xs text-muted-stone">Recorded on {selected.header.date}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-chiseled px-3.5 py-2 text-xs font-semibold hover:bg-travertine"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Cancel all entries on AR #${selected.header.receipt}? Amounts will be set to 0.`)) {
                        post(
                          { action: "cancelReceipt", receiptId: selected.header.ID },
                          `Cancelled AR #${selected.header.receipt}.`
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2 text-xs font-semibold text-crimson-deep"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>Cancel Receipt</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-stone">Donor</span>
                  <input
                    key={`donor-${selected.header.ID}`}
                    defaultValue={selected.header.donor || ""}
                    onBlur={(e) =>
                      post(
                        {
                          action: "updateDonor",
                          receiptId: selected.header.ID,
                          donor: e.target.value,
                        },
                        "Donor updated."
                      )
                    }
                    className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-stone">Date</span>
                  <input
                    key={`date-${selected.header.ID}`}
                    type="date"
                    defaultValue={mmddyyyyToIso(selected.header.date || "")}
                    onBlur={(e) =>
                      post(
                        {
                          action: "updateDate",
                          receiptId: selected.header.ID,
                          date: e.target.value,
                        },
                        "Date updated."
                      )
                    }
                    className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="overflow-x-auto rounded-xl border border-chiseled">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-chiseled bg-parchment text-xs font-semibold text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2.5">Code</th>
                      <th className="px-3 py-2.5">Particulars</th>
                      <th className="w-36 px-3 py-2.5 text-right">Amount (₱)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-parchment">
                    {selected.lines.map((l) => (
                      <tr key={l.ID}>
                        <td className="px-3 py-2.5 tabular-nums font-medium">
                          {l.code}-{l.subCode}
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            defaultValue={l.particulars}
                            onBlur={(e) => {
                              if (e.target.value !== l.particulars) {
                                post(
                                  { action: "updateLine", id: l.ID, particulars: e.target.value },
                                  "Particulars updated."
                                );
                              }
                            }}
                            className="w-full rounded-lg border border-chiseled px-2.5 py-1.5 text-sm"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            step="0.01"
                            defaultValue={l.amount}
                            onBlur={(e) => {
                              if (Number(e.target.value) !== l.amount) {
                                post(
                                  { action: "updateLine", id: l.ID, amount: e.target.value },
                                  "Amount updated."
                                );
                              }
                            }}
                            className="w-28 rounded-lg border border-chiseled px-2.5 py-1.5 text-right text-sm tabular-nums"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-chiseled bg-travertine">
                    <tr>
                      <td colSpan={2} className="px-3 py-3 text-right font-semibold">
                        Total
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-olive">
                        {formatPeso(selected.total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
