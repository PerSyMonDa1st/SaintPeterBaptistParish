"use client";

import { Printer } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatPeso, toManilaMonthYYYYMM } from "@/lib/office/utils";

interface BonorumItem {
  tbldisburseID: number;
  date: string;
  payee: string;
  particulars: string;
  amount: number;
  location: string;
  quantity: number;
  description: string;
  donation: string;
  remarks: string;
}

export default function OfficeBonorumPage() {
  const [tab, setTab] = useState<"update" | "listAll">("update");
  const [mon, setMon] = useState(toManilaMonthYYYYMM());
  const [items, setItems] = useState<BonorumItem[]>([]);
  const [selected, setSelected] = useState<BonorumItem | null>(null);
  const [form, setForm] = useState<Partial<BonorumItem>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const qs = tab === "listAll" ? `mode=listAll&mon=${mon}` : "mode=update";
    const res = await fetch(`/api/office/books/bonorum?${qs}`);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed loading Index Bonorum.");
      return;
    }
    setItems(data.items || []);
  }, [tab, mon]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setNotice(null);
    setError(null);
    const res = await fetch("/api/office/books/bonorum", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, tbldisburseID: selected.tbldisburseID }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed saving asset.");
      return;
    }
    setNotice("Fixed asset record updated.");
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="office-no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
            Index Bonorum
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Fixed assets inventory linked to Disbursement Code IV.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("update")}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === "update"
                ? "bg-umber text-walnut-ink"
                : "border border-chiseled bg-paper text-ink hover:bg-travertine"
            }`}
          >
            Update Item
          </button>
          <button
            type="button"
            onClick={() => setTab("listAll")}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === "listAll"
                ? "bg-umber text-walnut-ink"
                : "border border-chiseled bg-paper text-ink hover:bg-travertine"
            }`}
          >
            Display All Fixed Assets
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

      {tab === "update" ? (
        <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
          <section className="max-h-[560px] overflow-y-auto rounded-2xl border border-chiseled bg-paper shadow-xs">
            {items.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-stone">
                No Code IV fixed asset purchases found.
              </p>
            ) : (
              <div className="divide-y divide-parchment">
                {items.map((it) => (
                  <button
                    key={it.tbldisburseID}
                    type="button"
                    onClick={() => {
                      setSelected(it);
                      setForm({ ...it });
                    }}
                    className={`block w-full px-4 py-3 text-left hover:bg-travertine/60 ${
                      selected?.tbldisburseID === it.tbldisburseID ? "bg-brass-wash/40" : ""
                    }`}
                  >
                    <div className="text-sm font-semibold text-ink">{it.particulars}</div>
                    <div className="text-xs text-muted-stone">
                      {it.date} · {formatPeso(it.amount)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-chiseled bg-paper p-6 shadow-xs">
            {!selected ? (
              <p className="py-12 text-center text-sm text-muted-stone">
                Select a fixed asset item on the left to update details.
              </p>
            ) : (
              <form onSubmit={handleSave} className="space-y-4">
                <div className="text-xs text-muted-stone">Date of Purchase: {selected.date}</div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-medium text-muted-stone">
                    <span>Location</span>
                    <input
                      value={form.location ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                      className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-muted-stone">
                    <span>Quantity</span>
                    <input
                      type="number"
                      value={form.quantity ?? 1}
                      onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                      className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-muted-stone">
                    <span>Name</span>
                    <input
                      value={form.particulars ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, particulars: e.target.value }))}
                      className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-muted-stone">
                    <span>Donation / Purchased?</span>
                    <select
                      value={form.donation ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, donation: e.target.value }))}
                      className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                    >
                      <option value="">Please select</option>
                      <option value="Donated">Donated</option>
                      <option value="Purchased">Purchased</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-muted-stone sm:col-span-2">
                    <span>Description</span>
                    <textarea
                      rows={3}
                      value={form.description ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-muted-stone sm:col-span-2">
                    <span>Remarks</span>
                    <textarea
                      rows={3}
                      value={form.remarks ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
                      className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="rounded-xl bg-umber px-5 py-2 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
                >
                  Save Asset Details
                </button>
              </form>
            )}
          </section>
        </div>
      ) : (
        <section className="office-print-sheet space-y-4 rounded-2xl border border-chiseled bg-paper p-6 shadow-xs">
          <div className="office-no-print flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-muted-stone">
              <span>Month:</span>
              <input
                type="month"
                value={mon}
                onChange={(e) => setMon(e.target.value)}
                className="rounded-xl border border-chiseled px-3 py-1.5 text-sm text-ink"
              />
            </label>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-chiseled">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-chiseled bg-parchment text-xs font-semibold text-ink-secondary">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Location</th>
                  <th className="px-3 py-2.5 text-center">Qty</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Description</th>
                  <th className="px-3 py-2.5">Source</th>
                  <th className="px-3 py-2.5">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-parchment">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-stone">
                      No fixed assets logged for {mon}.
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => (
                    <tr key={it.tbldisburseID}>
                      <td className="px-3 py-2.5 tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2.5">{it.location}</td>
                      <td className="px-3 py-2.5 text-center tabular-nums">{it.quantity}</td>
                      <td className="px-3 py-2.5 font-medium">{it.particulars}</td>
                      <td className="px-3 py-2.5 text-muted-stone">{it.description}</td>
                      <td className="px-3 py-2.5">{it.donation}</td>
                      <td className="px-3 py-2.5 text-muted-stone">{it.remarks}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
