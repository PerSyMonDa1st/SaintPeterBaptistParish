"use client";

import { Plus, Trash2 } from "lucide-react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

const SECTION_META: Record<string, { title: string; subtitle: string; nameCol: string }> = {
  barangays: {
    title: "Barangays, Zones & BECs",
    subtitle: "Manage parish barangays from parishdb (laybrgy).",
    nameCol: "nameBrgy",
  },
  organizations: {
    title: "Religious Organizations & Ministries",
    subtitle: "Manage parish organizations and ministries.",
    nameCol: "orgName",
  },
  programs: {
    title: "Programs, Formations & Activities",
    subtitle: "Manage parish formation programs and activities.",
    nameCol: "formName",
  },
  registration: {
    title: "Parishioners — Source of Living",
    subtitle: "Setup items for parishioner registration.",
    nameCol: "livingItems",
  },
};

export default function OfficeParishionersPage() {
  const params = useParams<{ section: string }>();
  const section = params.section in SECTION_META ? params.section : "barangays";
  const meta = SECTION_META[section];

  const [available, setAvailable] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/office/parishioners?section=${section}`);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed loading data.");
      return;
    }
    setAvailable(Boolean(data.available));
    setNote(data.note || null);
    setRows(data.rows || []);
  }, [section]);

  useEffect(() => {
    load();
  }, [load]);

  const mutate = async (payload: Record<string, unknown>, msg: string) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/office/parishioners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Action failed.");
      return;
    }
    setNotice(msg);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
          {meta.title}
        </h1>
        <p className="mt-1 text-sm text-muted-stone">{meta.subtitle}</p>
      </div>

      {note && (
        <div className="rounded-xl border border-brass/30 bg-brass-wash px-4 py-3 text-xs text-brass-deep">
          {note}
        </div>
      )}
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

      <section className="rounded-2xl border border-chiseled bg-paper p-6 shadow-xs space-y-4">
        {available && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              mutate({ action: "create", name: newName.trim() }, "Entry added.");
              setNewName("");
            }}
            className="flex gap-3"
          >
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`Add new ${meta.title.toLowerCase()} entry...`}
              className="flex-1 rounded-xl border border-chiseled px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-sm font-semibold text-walnut-ink"
            >
              <Plus className="h-4 w-4" />
              <span>Save</span>
            </button>
          </form>
        )}

        <div className="overflow-x-auto rounded-xl border border-chiseled">
          <table className="w-full text-left text-sm">
            <thead className="bg-parchment text-xs font-semibold text-ink-secondary">
              <tr>
                <th className="w-12 px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="w-28 px-3 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-muted-stone">
                    No entries recorded yet.
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={String(r.ID)}>
                    <td className="px-3 py-2.5 tabular-nums text-muted-stone">{i + 1}</td>
                    <td className="px-3 py-2.5">
                      <input
                        defaultValue={String(r[meta.nameCol] ?? "")}
                        onBlur={(e) => {
                          if (e.target.value !== String(r[meta.nameCol] ?? "")) {
                            mutate({ action: "update", id: Number(r.ID), name: e.target.value }, "Updated.");
                          }
                        }}
                        className="w-full rounded-lg border border-transparent px-2 py-1 hover:border-chiseled focus:border-umber"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => mutate({ action: "delete", id: Number(r.ID) }, "Deleted.")}
                        className="inline-flex items-center gap-1 rounded-lg border border-crimson/25 bg-crimson-wash px-2.5 py-1 text-xs font-semibold text-crimson-deep"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Del</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
