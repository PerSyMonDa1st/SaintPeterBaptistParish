"use client";

import { DatabaseBackup, Plus } from "lucide-react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatPeso } from "@/lib/office/utils";

const TITLES: Record<string, string> = {
  parish: "Parish Info",
  schedule: "Set Mass Schedule",
  finance: "Set Finance",
  accounts: "Chart of Accounts",
  cemeteries: "Add Cemetery",
  password: "Change Password",
  backup: "Backup Database",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

export default function OfficeConfigPage() {
  const params = useParams<{ section: string }>();
  const section = params.section in TITLES ? params.section : "parish";

  const [data, setData] = useState<AnyRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Local form states
  const [pp, setPp] = useState("");
  const [vic1, setVic1] = useState("");
  const [vic2, setVic2] = useState("");
  const [vic3, setVic3] = useState("");
  const [newSchedDate, setNewSchedDate] = useState("");
  const [newSchedTimes, setNewSchedTimes] = useState("");
  const [cemeteryName, setCemeteryName] = useState("");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const load = useCallback(async () => {
    setError(null);
    if (section === "password") return;
    const res = await fetch(`/api/office/config?section=${section}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed loading configuration.");
      return;
    }
    setData(json);
    if (section === "parish" && json.settings) {
      setPp(json.settings.pp || "");
      setVic1(json.settings.vic1 || "");
      setVic2(json.settings.vic2 || "");
      setVic3(json.settings.vic3 || "");
    }
  }, [section]);

  useEffect(() => {
    setNotice(null);
    load();
  }, [load]);

  const post = async (payload: Record<string, unknown>, successMsg: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/office/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Action failed.");
      setNotice(successMsg);
      await load();
      return json;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
          {TITLES[section]}
        </h1>
        <p className="mt-1 text-sm text-muted-stone">
          Configuration stored directly in MariaDB parishdb.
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

      <section className="rounded-2xl border border-chiseled bg-paper p-6 shadow-xs">
        {section === "parish" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              post({ action: "saveParishInfo", pp, vic1, vic2, vic3 }, "Parish clergy saved.");
            }}
            className="max-w-xl space-y-4"
          >
            <div className="text-sm">
              <div className="text-xs text-muted-stone">Parish Name</div>
              <div className="font-serif text-xl">{data?.settings?.parName || "—"}</div>
              <div className="text-xs text-muted-stone">{data?.settings?.parAdd || ""}</div>
            </div>
            {[
              ["Parish Priest", pp, setPp],
              ["Vicar 1", vic1, setVic1],
              ["Vicar 2", vic2, setVic2],
              ["Vicar 3", vic3, setVic3],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="block space-y-1 text-xs font-medium text-muted-stone">
                <span>{label as string}</span>
                <input
                  value={val as string}
                  onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                  className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                />
              </label>
            ))}
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-umber px-5 py-2 text-sm font-semibold text-walnut-ink"
            >
              Save Parish Info
            </button>
          </form>
        )}

        {section === "schedule" && (
          <div className="space-y-6">
            <p className="text-xs text-muted-stone">
              Format times separated by comma, e.g. <strong>6:00 AM, 8:30 AM, 5:30 PM</strong>.
            </p>
            <div className="space-y-3">
              {(data?.schedules || []).map((s: AnyRecord) => (
                <div key={s.ID} className="grid gap-2 sm:grid-cols-[160px_1fr]">
                  <div className="flex items-center text-sm font-semibold text-ink">{s.item}</div>
                  <input
                    defaultValue={s.value}
                    onBlur={(e) => {
                      if (e.target.value !== s.value) {
                        post(
                          { action: "saveSchedule", id: s.ID, item: s.item, value: e.target.value },
                          `Updated ${s.item} schedule.`
                        );
                      }
                    }}
                    className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newSchedDate) return;
                post(
                  { action: "saveSchedule", item: newSchedDate, value: newSchedTimes },
                  "Special date schedule added."
                );
                setNewSchedDate("");
                setNewSchedTimes("");
              }}
              className="flex flex-wrap items-end gap-3 border-t border-parchment pt-4"
            >
              <label className="space-y-1 text-xs font-medium text-muted-stone">
                <span className="block">Special Date</span>
                <input
                  type="date"
                  value={newSchedDate}
                  onChange={(e) => setNewSchedDate(e.target.value)}
                  className="rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                />
              </label>
              <label className="flex-1 min-w-[200px] space-y-1 text-xs font-medium text-muted-stone">
                <span className="block">Times (comma-separated)</span>
                <input
                  value={newSchedTimes}
                  onChange={(e) => setNewSchedTimes(e.target.value)}
                  placeholder="6:00 AM, 9:00 AM"
                  className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
                />
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-sm font-semibold text-walnut-ink"
              >
                <Plus className="h-4 w-4" />
                <span>Add Date</span>
              </button>
            </form>
          </div>
        )}

        {section === "finance" && data?.settings && (
          <div className="max-w-lg space-y-4">
            <p className="text-xs text-brass-deep rounded-xl border border-brass/30 bg-brass-wash px-3.5 py-2.5">
              Starting AR #, CV #, General Fund, and Construction Fund lock once set to a non-zero
              value (matching CaceresSys safety rules).
            </p>
            {(
              [
                ["arStart", "AR Start #", data.settings.arStart],
                ["cvStart", "CV Start #", data.settings.cvStart],
                ["genFund", "Starting General Fund", data.settings.genFund],
                ["conFund", "Starting Construction Fund", data.settings.conFund],
              ] as const
            ).map(([field, label, val]) => {
              const locked = Number(val ?? 0) !== 0;
              return (
                <div key={field} className="flex items-center justify-between gap-4 border-b border-parchment pb-3">
                  <span className="text-sm font-medium text-ink">{label}</span>
                  {locked ? (
                    <span className="rounded-lg border border-chiseled bg-travertine px-3 py-1.5 text-sm font-semibold tabular-nums text-ink-secondary">
                      {field.includes("Fund") ? formatPeso(val) : String(val)}
                    </span>
                  ) : (
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Set value..."
                      onBlur={(e) => {
                        if (Number(e.target.value) > 0) {
                          post({ action: "saveFinance", field, value: e.target.value }, `${label} saved.`);
                        }
                      }}
                      className="w-40 rounded-xl border border-chiseled px-3 py-1.5 text-right text-sm tabular-nums"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {section === "accounts" && (
          <div className="space-y-6">
            {(["inc", "dis"] as const).map((cat) => (
              <div key={cat} className="overflow-x-auto rounded-xl border border-chiseled">
                <div className="bg-travertine px-4 py-2.5 text-xs font-semibold uppercase tracking-wide">
                  {cat === "inc" ? "Acknowledgement Receipts (inc)" : "Disbursements (dis)"}
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-parchment">
                    {(data?.codes || [])
                      .filter((c: AnyRecord) => c.category === cat)
                      .map((c: AnyRecord) => (
                        <>
                          <tr key={`${cat}-${c.code}`} className="bg-limestone/70 font-semibold">
                            <td colSpan={3} className="px-4 py-2">
                              {c.code} - {c.codeName}
                            </td>
                          </tr>
                          {(data?.items || [])
                            .filter((it: AnyRecord) => it.category === cat && it.codeID === c.code)
                            .map((it: AnyRecord) => (
                              <tr key={`it-${it.ID}`}>
                                <td className="w-16 px-4 py-1.5" />
                                <td className="w-72 px-4 py-1.5 font-medium">
                                  {it.subCode} - {it.codeItemName}
                                </td>
                                <td className="px-4 py-1.5 text-muted-stone">{it.descriptions}</td>
                              </tr>
                            ))}
                        </>
                      ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}

        {section === "cemeteries" && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!cemeteryName.trim()) return;
                post({ action: "addCemetery", name: cemeteryName.trim() }, "Cemetery added.");
                setCemeteryName("");
              }}
              className="flex max-w-lg gap-3"
            >
              <input
                value={cemeteryName}
                onChange={(e) => setCemeteryName(e.target.value)}
                placeholder="Name of cemetery..."
                className="flex-1 rounded-xl border border-chiseled px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-xl bg-umber px-5 py-2 text-sm font-semibold text-walnut-ink"
              >
                Save
              </button>
            </form>
            <ol className="grid gap-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {(data?.cemeteries || []).map((c: AnyRecord, idx: number) => (
                <li
                  key={c.id}
                  className="rounded-lg border border-parchment bg-limestone/40 px-3 py-1.5"
                >
                  <span className="mr-2 text-xs tabular-nums text-muted-stone">{idx + 1}.</span>
                  {c.cemetery}
                </li>
              ))}
            </ol>
          </div>
        )}

        {section === "password" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await post(
                { action: "changePassword", oldPassword, newPassword, confirmPassword },
                "Password changed successfully."
              );
              if (res) {
                setOldPassword("");
                setNewPassword("");
                setConfirmPassword("");
              }
            }}
            className="max-w-md space-y-4"
          >
            <label className="block space-y-1 text-xs font-medium text-muted-stone">
              <span>Current Password</span>
              <input
                required
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-stone">
              <span>New Password</span>
              <input
                required
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-stone">
              <span>Confirm New Password</span>
              <input
                required
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm text-ink"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-umber px-5 py-2 text-sm font-semibold text-walnut-ink"
            >
              Update Password
            </button>
          </form>
        )}

        {section === "backup" && (
          <div className="max-w-xl space-y-4">
            <div className="rounded-xl border border-chiseled bg-travertine/60 p-4 text-sm">
              <div>
                Last Backup: <strong>{data?.lastBackup ?? "Not recorded"}</strong>
              </div>
              <div className="mt-1 text-xs text-muted-stone">
                Saves to: {data?.backupDir}\{data?.expectedFilename}
              </div>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-stone">
              <li>All parishdb tables are exported: settings, receipts, disbursements, canonical books.</li>
              <li>Copy the generated SQL file to a USB/external drive regularly (especially after Curia Report).</li>
            </ul>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const res = await post({ action: "backup" }, "Backup completed!");
                if (res?.savedTo) {
                  setNotice(`Backup saved to ${res.savedTo} (${Math.round(res.sizeBytes / 1024)} KB).`);
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-umber px-6 py-2.5 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
            >
              <DatabaseBackup className="h-4 w-4" />
              <span>{busy ? "Creating backup..." : "Click to Backup"}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
