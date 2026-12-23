"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, StatusBadge } from "@/components/ui/card";

interface StaffRow {
  ID: number;
  parCode: string;
  username: string;
  fullName: string;
  position: string;
  approved: number;
}

export function OfficeStaffPortal({ mode }: { mode: "priest" | "oeconomus" }) {
  const [users, setUsers] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pwInputs, setPwInputs] = useState<Record<number, string>>({});

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [position, setPosition] = useState(mode === "oeconomus" ? "Parish Priest" : "Secretary");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/office/config?section=staff");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed loading accounts.");
      setUsers(data.users ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpdate = async (u: StaffRow, nextApproved: number) => {
    setNotice(null);
    setError(null);
    const res = await fetch("/api/office/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "staffUpdate",
        id: u.ID,
        approved: nextApproved,
        newPassword: pwInputs[u.ID] || "",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Update failed.");
      return;
    }
    setPwInputs((p) => ({ ...p, [u.ID]: "" }));
    setNotice(`Updated ${u.fullName}.`);
    await load();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    const res = await fetch("/api/office/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "staffCreate", fullName, username, position, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Create failed.");
      return;
    }
    setFullName("");
    setUsername("");
    setPassword("");
    setConfirmPassword("");
    setNotice("Account saved.");
    await load();
  };

  const title = mode === "oeconomus" ? "Oeconomus Portal" : "Parish Priest Portal";
  const subtitle =
    mode === "oeconomus"
      ? "Assign Parish Priests, manage access approvals, and reset login passwords."
      : "Approve parish staff accounts, revoke access, and reset passwords.";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">{title}</h1>
        <p className="mt-1 text-sm text-muted-stone">{subtitle}</p>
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

      <Card title="Registered Accounts" subtitle="Updates write directly to parishdb.admin.">
        {loading ? (
          <p className="text-sm text-muted-stone">Loading accounts...</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-chiseled">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-chiseled bg-parchment text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Full Name</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Position</th>
                  <th className="px-4 py-3">Reset Password</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-parchment bg-paper">
                {users.map((u) => (
                  <tr key={u.ID}>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={Number(u.approved) === 1 ? "ACTIVE" : "REVOKED"}
                        label={Number(u.approved) === 1 ? "Approved" : "No Access"}
                      />
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">{u.fullName}</td>
                    <td className="px-4 py-3 text-muted-stone">{u.username}</td>
                    <td className="px-4 py-3 text-ink-secondary">{u.position}</td>
                    <td className="px-4 py-3">
                      <input
                        type="password"
                        placeholder="Optional new password"
                        value={pwInputs[u.ID] ?? ""}
                        onChange={(e) => setPwInputs((p) => ({ ...p, [u.ID]: e.target.value }))}
                        className="w-44 rounded-lg border border-chiseled px-2.5 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleUpdate(u, Number(u.approved) === 1 ? 0 : 1)}
                          className="rounded-lg border border-chiseled bg-paper px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:bg-travertine"
                        >
                          {Number(u.approved) === 1 ? "Revoke" : "Approve"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdate(u, Number(u.approved))}
                          className="rounded-lg bg-umber px-3 py-1.5 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
                        >
                          Save
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={mode === "oeconomus" ? "Assign Parish Priest" : "Add Staff Account"}>
        <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block space-y-1 text-xs font-medium text-ink-secondary">
            <span>Full Name</span>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-chiseled px-3 py-2 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-ink-secondary">
            <span>Username</span>
            <input
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-chiseled px-3 py-2 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-ink-secondary">
            <span>Position</span>
            <input
              required
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="w-full rounded-lg border border-chiseled px-3 py-2 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-ink-secondary">
            <span>Password</span>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-chiseled px-3 py-2 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-ink-secondary">
            <span>Confirm Password</span>
            <input
              required
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-chiseled px-3 py-2 text-sm"
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full rounded-xl bg-umber px-4 py-2 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
            >
              Save Account
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
