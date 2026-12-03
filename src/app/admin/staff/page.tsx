"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";

type StaffRole =
  | "SUPER_ADMIN"
  | "PARISH_PRIEST"
  | "SECRETARY_STAFF"
  | "TREASURER_FINANCE"
  | "MINISTRY_LEAD";

interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  role: StaffRole;
  ministryId: string | null;
  ministryName: string | null;
  isActive: boolean;
}

interface MinistryOption {
  id: string;
  name: string;
}

interface CurrentUser {
  id: string;
  role: StaffRole;
}

type ConfirmAction =
  | { kind: "SUSPEND"; staff: StaffRow }
  | { kind: "RESTORE"; staff: StaffRow }
  | { kind: "DELETE"; staff: StaffRow };

const ROLES: StaffRole[] = [
  "SUPER_ADMIN",
  "PARISH_PRIEST",
  "SECRETARY_STAFF",
  "TREASURER_FINANCE",
  "MINISTRY_LEAD",
];

interface StaffCacheData {
  staff: StaffRow[];
  ministries: MinistryOption[];
}

const STAFF_CACHE_KEY = "admin:staff";

export default function AdminStaffPage() {
  const router = useRouter();
  const toast = useToast();
  const sessionUser = useAdminSession();
  const editTitleId = useId();
  const initialCached = getCached<StaffCacheData>(STAFF_CACHE_KEY);

  const [staff, setStaff] = useState<StaffRow[]>(() => initialCached?.staff ?? []);
  const [ministries, setMinistries] = useState<MinistryOption[]>(
    () => initialCached?.ministries ?? []
  );
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create form state
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole>("SECRETARY_STAFF");
  const [ministryId, setMinistryId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [directoryNotice, setDirectoryNotice] = useState<string | null>(null);

  // Edit modal state
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<StaffRole>("SECRETARY_STAFF");
  const [editMinistryId, setEditMinistryId] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editPassword, setEditPassword] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Confirmation dialog state
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const currentUser: CurrentUser | null = sessionUser
    ? { id: sessionUser.id, role: sessionUser.role }
    : null;

  const load = useCallback(async () => {
    setLoadError(null);
    if (getCached<StaffCacheData>(STAFF_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [staffRes, minRes] = await Promise.all([
        fetch("/api/admin/staff"),
        fetch("/api/admin/registry/ministries"),
      ]);

      if (staffRes.status === 401) {
        router.replace("/admin/login");
        return;
      }

      if (!staffRes.ok) {
        const errJson = (await staffRes.json().catch(() => ({}))) as { error?: string };
        setLoadError(errJson.error ?? "Failed to load staff directory.");
        return;
      }

      const staffJson = (await staffRes.json()) as { staff: StaffRow[] };
      const nextStaff = staffJson.staff ?? [];
      let nextMinistries = getCached<StaffCacheData>(STAFF_CACHE_KEY)?.ministries ?? [];

      if (minRes.ok) {
        const minJson = (await minRes.json()) as { ministries?: MinistryOption[] };
        nextMinistries = minJson.ministries ?? [];
      }

      setCached(STAFF_CACHE_KEY, { staff: nextStaff, ministries: nextMinistries });
      setStaff(nextStaff);
      setMinistries(nextMinistries);
    } catch {
      setLoadError("Network error while loading staff directory.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editSubmitting) {
        setEditing(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, editSubmitting]);

  async function createStaff(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setCreateSuccess(null);

    if (role === "MINISTRY_LEAD" && !ministryId) {
      setError("Please select an assigned ministry for the MINISTRY_LEAD role.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          fullName,
          password,
          role,
          ministryId: role === "MINISTRY_LEAD" ? ministryId || null : null,
        }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to create staff";
        setError(msg);
        toast.error(msg);
        return;
      }
      setEmail("");
      setFullName("");
      setPassword("");
      setRole("SECRETARY_STAFF");
      setMinistryId("");
      const msg = "Staff account created.";
      setCreateSuccess(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while creating staff user.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function openEdit(row: StaffRow) {
    setEditing(row);
    setEditFullName(row.fullName);
    setEditEmail(row.email);
    setEditRole(row.role);
    setEditMinistryId(row.ministryId ?? "");
    setEditIsActive(row.isActive);
    setEditPassword("");
    setEditError(null);
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || editSubmitting) return;
    setEditError(null);

    if (editRole === "MINISTRY_LEAD" && !editMinistryId) {
      setEditError("Assigned ministry is required for MINISTRY_LEAD role.");
      return;
    }

    setEditSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: editFullName,
        email: editEmail,
        role: editRole,
        ministryId: editMinistryId || null,
        isActive: editIsActive,
      };
      if (editPassword.trim().length > 0) {
        payload.password = editPassword;
      }

      const res = await fetch(`/api/admin/staff/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(data.error ?? "Failed to update staff user.");
        return;
      }

      setEditing(null);
      const msg = "Staff account updated.";
      setDirectoryNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while updating staff user.";
      setEditError(msg);
      toast.error(msg);
    } finally {
      setEditSubmitting(false);
    }
  }

  async function executeConfirm() {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      if (confirmAction.kind === "DELETE") {
        res = await fetch(`/api/admin/staff/${confirmAction.staff.id}`, {
          method: "DELETE",
        });
      } else {
        res = await fetch(`/api/admin/staff/${confirmAction.staff.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: confirmAction.kind === "RESTORE" }),
        });
      }

      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Action failed.";
        setConfirmError(msg);
        toast.error(msg);
        return;
      }

      const doneMsg =
        confirmAction.kind === "DELETE"
          ? `Deleted staff account (${confirmAction.staff.email}).`
          : confirmAction.kind === "SUSPEND"
            ? `Deactivated staff account (${confirmAction.staff.email}).`
            : `Reactivated staff account (${confirmAction.staff.email}).`;

      setConfirmAction(null);
      setDirectoryNotice(doneMsg);
      toast.success(doneMsg);
      await load();
    } catch {
      const msg = "Network error while updating staff account.";
      setConfirmError(msg);
      toast.error(msg);
    } finally {
      setConfirmBusy(false);
    }
  }

  const canManage = currentUser?.role === "SUPER_ADMIN";

  return (
    <div className="space-y-8">
      {canManage && (
        <Card eyebrow="Access Control" title="Add Parish Staff User">
          <form onSubmit={createStaff} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="staff-email" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                required
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="staff-fullname" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Full Name
              </label>
              <input
                id="staff-fullname"
                type="text"
                required
                minLength={2}
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="staff-password" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Password
              </label>
              <input
                id="staff-password"
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>

            <div>
              <label htmlFor="staff-role" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Role
              </label>
              <select
                id="staff-role"
                value={role}
                onChange={(e) => {
                  const next = e.target.value as StaffRole;
                  setRole(next);
                  if (next !== "MINISTRY_LEAD") setMinistryId("");
                }}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {role === "MINISTRY_LEAD" && (
              <div>
                <label htmlFor="staff-ministry" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  Assigned Ministry
                </label>
                <select
                  id="staff-ministry"
                  required
                  value={ministryId}
                  onChange={(e) => setMinistryId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="">Select a ministry...</option>
                  {ministries.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
              >
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Creating...</span>
                  </>
                ) : (
                  "Create Staff"
                )}
              </button>
            </div>
          </form>

          {error && (
            <p role="alert" className="mt-3 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
              {error}
            </p>
          )}
          {createSuccess && (
            <p role="status" className="mt-3 rounded-xl border border-olive/25 bg-olive-wash p-3 text-xs font-medium text-olive">
              {createSuccess}
            </p>
          )}
        </Card>
      )}

      <Card
        eyebrow="Personnel"
        title="Staff Directory"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {loadError && (
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {loadError}
          </p>
        )}
        {directoryNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/25 bg-olive-wash p-3 text-xs font-medium text-olive">
            {directoryNotice}
          </p>
        )}

        {loading ? (
          <SectionLoader label="Loading staff directory..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
            {staff.length === 0 && !loadError ? (
              <li className="py-6 text-center text-xs text-muted-stone">No staff users found.</li>
            ) : (
              staff.map((s) => {
                const isSelf = s.id === currentUser?.id;
                return (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0">
                      <span className="text-ink">
                        <strong className="font-medium">{s.fullName}</strong>{" "}
                        {isSelf && (
                          <span className="text-xs font-semibold text-umber">(You)</span>
                        )}{" "}
                        <span className="text-xs text-muted-stone">
                          ({s.email}) · {s.role}
                        </span>
                      </span>
                      {s.ministryName && (
                        <div className="mt-0.5 text-xs text-muted-stone">
                          Ministry: {s.ministryName}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={s.isActive ? "ACTIVE" : "INACTIVE"} />
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            className="whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
                          >
                            Edit
                          </button>
                          {s.isActive ? (
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmAction({ kind: "SUSPEND", staff: s });
                              }}
                              className="whitespace-nowrap rounded-full bg-brass-deep px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmAction({ kind: "RESTORE", staff: s });
                              }}
                              className="whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Restore
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => {
                              setConfirmError(null);
                              setConfirmAction({ kind: "DELETE", staff: s });
                            }}
                            className="whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-colors hover:bg-crimson-deep"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        )}
      </Card>

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editSubmitting) setEditing(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={editTitleId}
            className="w-full max-w-lg rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={editTitleId} className="font-serif text-xl font-normal text-ink">
              Edit Staff Account
            </h2>
            <p className="mt-1 text-xs text-muted-stone">
              Update staff profile details, role assignment, or reset password.
            </p>

            <form onSubmit={submitEdit} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-staff-fullname" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Full Name
                </label>
                <input
                  id="edit-staff-fullname"
                  type="text"
                  required
                  minLength={2}
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="edit-staff-email" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Email
                </label>
                <input
                  id="edit-staff-email"
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-staff-role" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Role
                  </label>
                  <select
                    id="edit-staff-role"
                    value={editRole}
                    disabled={editing.id === currentUser?.id}
                    onChange={(e) => setEditRole(e.target.value as StaffRole)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-staff-ministry" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Assigned Ministry
                  </label>
                  <select
                    id="edit-staff-ministry"
                    required={editRole === "MINISTRY_LEAD"}
                    value={editMinistryId}
                    onChange={(e) => setEditMinistryId(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  >
                    <option value="">None (Parish-wide)</option>
                    {ministries.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-staff-status" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Account Status
                  </label>
                  <select
                    id="edit-staff-status"
                    value={editIsActive ? "ACTIVE" : "INACTIVE"}
                    disabled={editing.id === currentUser?.id}
                    onChange={(e) => setEditIsActive(e.target.value === "ACTIVE")}
                    className="w-full rounded-xl border px-3.5 py-2"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-staff-password" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    New Password (optional)
                  </label>
                  <input
                    id="edit-staff-password"
                    type="password"
                    minLength={8}
                    placeholder="Leave blank to keep current"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  />
                </div>
              </div>

              {editError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                  {editError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editSubmitting}
                  onClick={() => setEditing(null)}
                  className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  {editSubmitting ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.kind === "DELETE"
            ? "Delete Staff Account"
            : confirmAction?.kind === "SUSPEND"
              ? "Deactivate Staff Account"
              : "Reactivate Staff Account"
        }
        description={
          confirmAction?.kind === "DELETE"
            ? `Permanently delete ${confirmAction.staff.fullName} (${confirmAction.staff.email})? Accounts linked to historical parish transactions cannot be deleted and should be deactivated instead.`
            : confirmAction?.kind === "SUSPEND"
              ? `Deactivate ${confirmAction.staff.fullName} (${confirmAction.staff.email})? Active sessions will be revoked immediately and the user will no longer be able to sign in.`
              : confirmAction
                ? `Reactivate ${confirmAction.staff.fullName} (${confirmAction.staff.email}) so they can sign in again?`
                : ""
        }
        confirmLabel={
          confirmAction?.kind === "DELETE"
            ? "Confirm Delete"
            : confirmAction?.kind === "SUSPEND"
              ? "Confirm Deactivation"
              : "Confirm Reactivation"
        }
        tone={confirmAction?.kind === "RESTORE" ? "primary" : "danger"}
        busy={confirmBusy}
        error={confirmError}
        onConfirm={executeConfirm}
        onCancel={() => {
          if (!confirmBusy) {
            setConfirmError(null);
            setConfirmAction(null);
          }
        }}
      />
    </div>
  );
}
