"use client";

import { Plus, Printer, Search, Trash2 } from "lucide-react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { formatFullDateLabel } from "@/lib/office/utils";

interface FieldDef {
  key: string;
  label: string;
  type?: "text" | "date" | "number" | "textarea";
  span2?: boolean;
}

const BOOK_META: Record<
  string,
  { title: string; subtitle: string; certTitle: string; hasPurpose: boolean; fields: FieldDef[] }
> = {
  baptism: {
    title: "Liber Baptismorum",
    subtitle: "Baptismal Registry",
    certTitle: "Certificate of Baptism",
    hasPurpose: true,
    fields: [
      { key: "fullName", label: "Full Name" },
      { key: "birthdate", label: "Date of Birth", type: "date" },
      { key: "bornin", label: "Place of Birth" },
      { key: "bapdate", label: "Date of Baptism", type: "date" },
      { key: "father", label: "Father" },
      { key: "mother", label: "Mother" },
      { key: "sponsor_1", label: "Sponsor 1" },
      { key: "sponsor_2", label: "Sponsor 2" },
      { key: "minister", label: "Officiating Minister" },
      { key: "reg_no", label: "Book #", type: "number" },
      { key: "reg_page", label: "Page #", type: "number" },
      { key: "reg_line", label: "Line #", type: "number" },
      { key: "remarks", label: "Remarks", span2: true },
    ],
  },
  confirmation: {
    title: "Liber Confirmorum",
    subtitle: "Confirmation Registry",
    certTitle: "Certificate of Confirmation",
    hasPurpose: true,
    fields: [
      { key: "fullName", label: "Full Name" },
      { key: "confirmDate", label: "Date of Confirmation", type: "date" },
      { key: "father", label: "Father" },
      { key: "mother", label: "Mother" },
      { key: "sponsor_1", label: "Sponsor 1" },
      { key: "sponsor_2", label: "Sponsor 2" },
      { key: "minister", label: "Confirming Minister" },
      { key: "reg_no", label: "Book #", type: "number" },
      { key: "reg_page", label: "Page #", type: "number" },
      { key: "reg_line", label: "Line #", type: "number" },
      { key: "remarks", label: "Remarks", span2: true },
    ],
  },
  marriage: {
    title: "Liber Matrimoniorum",
    subtitle: "Matrimony Registry",
    certTitle: "Certificate of Marriage",
    hasPurpose: true,
    fields: [
      { key: "marriageDate", label: "Date of Marriage", type: "date" },
      { key: "minister", label: "Officiating Minister" },
      { key: "groom", label: "Groom" },
      { key: "groomAge", label: "Groom Age", type: "number" },
      { key: "groomFather", label: "Groom's Father" },
      { key: "groomMother", label: "Groom's Mother" },
      { key: "bride", label: "Bride" },
      { key: "brideAge", label: "Bride Age", type: "number" },
      { key: "brideFather", label: "Bride's Father" },
      { key: "brideMother", label: "Bride's Mother" },
      { key: "sponsor_1", label: "Sponsor 1" },
      { key: "sponsor_2", label: "Sponsor 2" },
      { key: "reg_no", label: "Book #", type: "number" },
      { key: "reg_page", label: "Page #", type: "number" },
      { key: "reg_line", label: "Line #", type: "number" },
      { key: "remarks", label: "Remarks", span2: true },
    ],
  },
  death: {
    title: "Liber Defunctorum",
    subtitle: "Death & Burial Registry",
    certTitle: "Certificate of Death / Burial",
    hasPurpose: false,
    fields: [
      { key: "fullName", label: "Full Name" },
      { key: "residence", label: "Residence" },
      { key: "status", label: "Civil Status" },
      { key: "age", label: "Age", type: "number" },
      { key: "father", label: "Father" },
      { key: "mother", label: "Mother" },
      { key: "marriedto", label: "Spouse (Married to)" },
      { key: "deathDate", label: "Date of Death", type: "date" },
      { key: "burialDate", label: "Date of Burial", type: "date" },
      { key: "cemetery", label: "Cemetery" },
      { key: "cause", label: "Cause of Death" },
      { key: "sacrament", label: "Received Sacraments" },
      { key: "reg_no", label: "Book #", type: "number" },
      { key: "reg_page", label: "Page #", type: "number" },
      { key: "remarks", label: "Remarks", span2: true },
    ],
  },
};

const MONTH_OPTIONS = [
  ["01", "January"],
  ["02", "February"],
  ["03", "March"],
  ["04", "April"],
  ["05", "May"],
  ["06", "June"],
  ["07", "July"],
  ["08", "August"],
  ["09", "September"],
  ["10", "October"],
  ["11", "November"],
  ["12", "December"],
] as const;

const BOOK_PAGE_SIZE = 60;

type BookRecord = Record<string, string | number | null | undefined>;

export default function OfficeBooksPage() {
  const params = useParams<{ book: string }>();
  const bookKey = params.book in BOOK_META ? params.book : "baptism";
  const meta = BOOK_META[bookKey];

  const [records, setRecords] = useState<BookRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [parishName, setParishName] = useState("San Pedro Bautista Parish");
  const [parishAdd, setParishAdd] = useState("");
  const [signatories, setSignatories] = useState<string[]>([]);
  const [cemeteries, setCemeteries] = useState<string[]>([]);
  const [canDelete, setCanDelete] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [bookNoFilter, setBookNoFilter] = useState("");
  const [ministerFilter, setMinisterFilter] = useState("");
  const [cemeteryFilter, setCemeteryFilter] = useState("");
  const [page, setPage] = useState(1);
  const [filteredCount, setFilteredCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [filterOptions, setFilterOptions] = useState<{
    years: string[];
    bookNumbers: number[];
    ministers: string[];
  }>({ years: [], bookNumbers: [], ministers: [] });
  const [selected, setSelected] = useState<BookRecord | null>(null);
  const [editing, setEditing] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  const [formState, setFormState] = useState<BookRecord>({});

  const [purpose, setPurpose] = useState("For Marriage / Confirmation / Employment");
  const [signatory, setSignatory] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (
      q = "",
      opts?: {
        year?: string;
        month?: string;
        bookNo?: string;
        minister?: string;
        cemetery?: string;
        page?: number;
      }
    ) => {
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (q) qs.set("q", q);
        if (opts?.year) qs.set("year", opts.year);
        if (opts?.month) qs.set("month", opts.month);
        if (opts?.bookNo) qs.set("bookNo", opts.bookNo);
        if (opts?.minister) qs.set("minister", opts.minister);
        if (opts?.cemetery) qs.set("cemetery", opts.cemetery);
        qs.set("page", String(opts?.page ?? 1));
        qs.set("pageSize", String(BOOK_PAGE_SIZE));
        const res = await fetch(`/api/office/books/${bookKey}?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed loading records.");
        setRecords(data.records || []);
        const nextTotal = Number(data.totalCount ?? 0);
        setTotalCount(nextTotal);
        setFilteredCount(Number(data.filteredCount ?? nextTotal));
        setTotalPages(Math.max(1, Number(data.totalPages ?? 1)));
        if (typeof data.page === "number") setPage(data.page);
        if (data.parish?.parName) setParishName(data.parish.parName);
        if (data.parish?.parAdd) setParishAdd(data.parish.parAdd);
        const sigs: string[] = data.signatories || [];
        setSignatories(sigs);
        setSignatory((prev) => prev || sigs[0] || "Parish Priest");
        setCemeteries(data.cemeteries || []);
        if (data.filterOptions) setFilterOptions(data.filterOptions);
        setCanDelete(Boolean(data.canDelete));
        if (!addingNew && data.records?.length > 0) {
          setSelected((prev) => {
            if (prev && data.records.some((r: BookRecord) => r.id === prev.id)) return prev;
            return data.records[0];
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed loading records.");
      }
    },
    [bookKey, addingNew]
  );

  useEffect(() => {
    setSelected(null);
    setAddingNew(false);
    setEditing(false);
    setSearchQuery("");
    setYearFilter("");
    setMonthFilter("");
    setBookNoFilter("");
    setMinisterFilter("");
    setCemeteryFilter("");
    setPage(1);
  }, [bookKey]);

  useEffect(() => {
    const t = setTimeout(() => {
      load(searchQuery, {
        year: yearFilter,
        month: monthFilter,
        bookNo: bookNoFilter,
        minister: ministerFilter,
        cemetery: cemeteryFilter,
        page,
      });
    }, 200);
    return () => clearTimeout(t);
  }, [searchQuery, yearFilter, monthFilter, bookNoFilter, ministerFilter, cemeteryFilter, page, load]);

  const hasActiveFilter = Boolean(
    searchQuery || yearFilter || monthFilter || bookNoFilter || ministerFilter || cemeteryFilter
  );

  const clearFilters = () => {
    setSearchQuery("");
    setYearFilter("");
    setMonthFilter("");
    setBookNoFilter("");
    setMinisterFilter("");
    setCemeteryFilter("");
    setPage(1);
  };

  const currentRangeStart = filteredCount === 0 ? 0 : (page - 1) * BOOK_PAGE_SIZE + 1;
  const currentRangeEnd = Math.min(page * BOOK_PAGE_SIZE, filteredCount);

  const startAddNew = () => {
    setAddingNew(true);
    setEditing(true);
    setFormState({});
    setNotice(null);
    setError(null);
  };

  const startEdit = () => {
    if (!selected) return;
    setAddingNew(false);
    setEditing(true);
    setFormState({ ...selected });
    setNotice(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/office/books/${bookKey}`, {
        method: addingNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(addingNew ? formState : { ...formState, id: selected?.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed saving record.");
      setSelected(data.record);
      setAddingNew(false);
      setEditing(false);
      setNotice(addingNew ? "New record added." : "Record updated.");
      await load(searchQuery, {
        year: yearFilter,
        month: monthFilter,
        bookNo: bookNoFilter,
        minister: ministerFilter,
        cemetery: cemeteryFilter,
        page,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed saving record.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selected?.id) return;
    if (!confirm("Delete this record permanently from parishdb?")) return;
    const res = await fetch(`/api/office/books/${bookKey}?id=${selected.id}`, { method: "DELETE" });
    if (res.ok) {
      setSelected(null);
      setNotice("Record deleted.");
      await load(searchQuery, {
        year: yearFilter,
        month: monthFilter,
        bookNo: bookNoFilter,
        minister: ministerFilter,
        cemetery: cemeteryFilter,
        page,
      });
    } else {
      const data = await res.json();
      setError(data.error || "Delete failed.");
    }
  };

  const recordTitle = (r: BookRecord) => {
    if (bookKey === "marriage") return `${r.groom || "—"} & ${r.bride || "—"}`;
    return String(r.fullName || "Unnamed Record");
  };

  const recordCoords = (r: BookRecord) => {
    const parts = [
      r.reg_no ? `Bk ${r.reg_no}` : null,
      r.reg_page ? `Pg ${r.reg_page}` : null,
      r.reg_line ? `Ln ${r.reg_line}` : null,
    ].filter(Boolean);
    return parts.join(" · ") || "No coords";
  };

  const recordDate = (r: BookRecord) => {
    const raw =
      bookKey === "baptism"
        ? r.bapdate
        : bookKey === "confirmation"
          ? r.confirmDate
          : bookKey === "marriage"
            ? r.marriageDate
            : r.deathDate;
    return raw ? formatFullDateLabel(String(raw)) : "—";
  };

  return (
    <div className="space-y-5">
      <div className="office-no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
            {meta.title}
          </h1>
          <p className="mt-1 text-sm text-muted-stone tabular-nums">
            {meta.subtitle} ·{" "}
            {hasActiveFilter
              ? `Showing ${currentRangeStart}–${currentRangeEnd} of ${filteredCount} matching (${totalCount} total)`
              : `Showing ${currentRangeStart}–${currentRangeEnd} of ${totalCount} Records`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={startAddNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add New</span>
          </button>
          <button
            type="button"
            disabled={!selected}
            onClick={startEdit}
            className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
          >
            Edit Record
          </button>
          <button
            type="button"
            disabled={!selected}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brass/30 bg-brass-wash px-4 py-2 text-xs font-semibold text-brass-deep hover:bg-brass/20"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Certificate</span>
          </button>
        </div>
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

      <div className="office-no-print space-y-3 rounded-2xl border border-chiseled bg-paper p-3 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ash-stone" />
          <input
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by full name, parents, or remarks..."
            className="w-full rounded-xl border border-chiseled/70 py-2 pl-9 pr-4 text-sm focus:border-umber"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by year"
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-chiseled bg-paper px-3 py-1.5 text-xs font-medium text-ink"
          >
            <option value="">All Years</option>
            {filterOptions.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => {
              setMonthFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-chiseled bg-paper px-3 py-1.5 text-xs font-medium text-ink"
          >
            <option value="">All Months</option>
            {MONTH_OPTIONS.map(([val, lbl]) => (
              <option key={val} value={val}>
                {lbl}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by book number"
            value={bookNoFilter}
            onChange={(e) => {
              setBookNoFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-chiseled bg-paper px-3 py-1.5 text-xs font-medium text-ink"
          >
            <option value="">All Books</option>
            {filterOptions.bookNumbers.map((b) => (
              <option key={b} value={String(b)}>
                Book {b}
              </option>
            ))}
          </select>
          {bookKey === "death" ? (
            <select
              aria-label="Filter by cemetery"
              value={cemeteryFilter}
              onChange={(e) => {
                setCemeteryFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-chiseled bg-paper px-3 py-1.5 text-xs font-medium text-ink"
            >
              <option value="">All Cemeteries</option>
              {cemeteries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Filter by minister"
              value={ministerFilter}
              onChange={(e) => {
                setMinisterFilter(e.target.value);
                setPage(1);
              }}
              className="max-w-[240px] rounded-xl border border-chiseled bg-paper px-3 py-1.5 text-xs font-medium text-ink"
            >
              <option value="">All Ministers</option>
              {filterOptions.ministers.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          )}
          {hasActiveFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-xl border border-chiseled px-3 py-1.5 text-xs font-semibold text-umber hover:bg-travertine"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        {/* Left List */}
        <section className="office-no-print flex max-h-[680px] flex-col rounded-2xl border border-chiseled bg-paper shadow-xs">
          <div className="flex-1 overflow-y-auto">
            {records.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-stone">No matching records found.</p>
            ) : (
              <div className="divide-y divide-parchment">
                {records.map((r) => {
                  const active = !addingNew && selected?.id === r.id;
                  return (
                    <button
                      key={String(r.id)}
                      type="button"
                      onClick={() => {
                        setAddingNew(false);
                        setEditing(false);
                        setSelected(r);
                      }}
                      className={`flex w-full items-start justify-between gap-2 px-4 py-3.5 text-left transition-colors hover:bg-travertine/60 ${
                        active ? "border-l-4 border-l-umber bg-brass-wash/35" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink">
                          {recordTitle(r)}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-muted-stone">
                          {recordDate(r)}
                        </div>
                      </div>
                      <span className="shrink-0 whitespace-nowrap rounded-full border border-brass/30 bg-brass-wash px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-brass-deep">
                        {recordCoords(r)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 border-t border-chiseled bg-travertine/60 px-3 py-2 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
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
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-chiseled bg-paper px-2.5 py-1 font-semibold text-ink hover:bg-travertine disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </section>

        {/* Right Detail + Print Preview */}
        <div className="grid gap-6 lg:grid-cols-[1fr_290px]">
          <section className="office-no-print rounded-2xl border border-chiseled bg-paper p-6 shadow-xs">
            {!selected && !addingNew ? (
              <p className="py-12 text-center text-sm text-muted-stone">
                Select a record on the left or click Add New.
              </p>
            ) : editing ? (
              <form onSubmit={handleSave} className="space-y-4">
                <div className="flex items-center justify-between border-b border-parchment pb-3">
                  <h2 className="font-serif text-xl text-ink">
                    {addingNew ? `New ${meta.subtitle} Entry` : `Edit ${recordTitle(selected!)}`}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setAddingNew(false);
                    }}
                    className="text-xs font-semibold text-muted-stone hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {meta.fields.map((f) => (
                    <label
                      key={f.key}
                      className={`block space-y-1 text-xs font-medium text-muted-stone ${
                        f.span2 ? "sm:col-span-2" : ""
                      }`}
                    >
                      <span>{f.label}</span>
                      {f.key === "cemetery" && cemeteries.length > 0 ? (
                        <>
                          <input
                            list="cemetery-options"
                            value={String(formState[f.key] ?? "")}
                            onChange={(e) =>
                              setFormState((s) => ({ ...s, [f.key]: e.target.value }))
                            }
                            className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                          />
                          <datalist id="cemetery-options">
                            {cemeteries.map((c) => (
                              <option key={c} value={c} />
                            ))}
                          </datalist>
                        </>
                      ) : (
                        <input
                          type={f.type || "text"}
                          value={String(formState[f.key] ?? "")}
                          onChange={(e) =>
                            setFormState((s) => ({ ...s, [f.key]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                        />
                      )}
                    </label>
                  ))}
                </div>
                <div className="flex justify-end gap-2 border-t border-parchment pt-4">
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-umber px-5 py-2 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
                  >
                    {busy ? "Saving..." : "Save Record"}
                  </button>
                </div>
              </form>
            ) : (
              selected && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-parchment pb-4">
                    <div>
                      <h2 className="font-serif text-2xl font-medium text-ink">
                        {recordTitle(selected)}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <span className="rounded-full border border-olive/25 bg-olive-wash px-2.5 py-0.5 text-xs font-medium text-olive">
                          Verified
                        </span>
                        <span className="rounded-full border border-brass/30 bg-brass-wash px-2.5 py-0.5 text-xs font-medium tabular-nums text-brass-deep">
                          {recordCoords(selected)}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={startEdit}
                        className="rounded-xl border border-chiseled px-3.5 py-1.5 text-xs font-semibold hover:bg-travertine"
                      >
                        Inline Edit
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={handleDelete}
                          className="inline-flex items-center gap-1 rounded-xl border border-crimson/25 bg-crimson-wash px-3 py-1.5 text-xs font-semibold text-crimson-deep"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {meta.fields.map((f) => (
                      <div key={f.key} className={f.span2 ? "sm:col-span-2" : ""}>
                        <div className="text-[11px] font-medium text-muted-stone">{f.label}</div>
                        <div className="mt-0.5 rounded-lg border border-chiseled bg-limestone/45 px-3 py-1.5 text-sm text-ink">
                          {selected[f.key] ? String(selected[f.key]) : "—"}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-end gap-3 border-t border-parchment pt-4">
                    {meta.hasPurpose && (
                      <label className="min-w-[200px] flex-1 space-y-1 text-xs font-medium text-muted-stone">
                        <span>Purpose</span>
                        <input
                          value={purpose}
                          onChange={(e) => setPurpose(e.target.value)}
                          className="w-full rounded-xl border border-chiseled px-3 py-2 text-xs text-ink"
                        />
                      </label>
                    )}
                    <label className="w-48 space-y-1 text-xs font-medium text-muted-stone">
                      <span>Signatory</span>
                      <select
                        value={signatory}
                        onChange={(e) => setSignatory(e.target.value)}
                        className="w-full rounded-xl border border-chiseled px-3 py-2 text-xs text-ink"
                      >
                        {(signatories.length ? signatories : ["Parish Priest"]).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
                    >
                      Print {meta.certTitle}
                    </button>
                  </div>
                </div>
              )
            )}
          </section>

          {/* Docked Certificate Preview & Print Sheet */}
          <aside className="office-print-sheet rounded-2xl border border-chiseled bg-paper p-5 shadow-xs">
            <div className="office-no-print mb-3 flex items-center justify-between text-xs font-semibold text-ink-secondary">
              <span>Certificate Preview</span>
              <button
                type="button"
                onClick={() => window.print()}
                className="text-muted-stone hover:text-umber"
                aria-label="Print certificate"
              >
                <Printer className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl border-2 border-double border-brass/50 bg-limestone/40 p-5 text-center">
              <div className="flex justify-center">
                <ParishEmblem className="h-10 w-10" />
              </div>
              <div className="mt-2 font-serif text-xs font-semibold uppercase tracking-[0.14em] text-umber">
                {meta.certTitle}
              </div>
              <div className="mt-1 text-[11px] text-muted-stone">{parishName}</div>
              {parishAdd && <div className="text-[10px] text-ash-stone">{parishAdd}</div>}

              {selected ? (
                <div className="mt-4 space-y-2 text-xs text-ink">
                  <p className="italic text-muted-stone">This is to certify that</p>
                  <p className="font-serif text-lg font-semibold leading-tight">
                    {recordTitle(selected)}
                  </p>
                  <p className="text-[11px] text-ink-secondary">
                    Date: <strong>{recordDate(selected)}</strong>
                  </p>
                  <p className="text-[11px] text-muted-stone tabular-nums">
                    {recordCoords(selected)}
                  </p>
                  {meta.hasPurpose && (
                    <p className="pt-2 text-[10px] italic text-muted-stone">
                      Issued for: {purpose}
                    </p>
                  )}
                  <div className="pt-6">
                    <div className="mx-auto w-40 border-t border-ink pt-1 text-[11px] font-semibold">
                      {signatory || "Parish Priest"}
                    </div>
                    <div className="text-[10px] text-muted-stone">Authorized Signatory</div>
                  </div>
                </div>
              ) : (
                <p className="py-8 text-xs text-muted-stone">Select a record to preview.</p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
