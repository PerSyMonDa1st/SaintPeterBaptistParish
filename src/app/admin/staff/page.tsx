"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { StaffAvatar, StaffRoleBadge } from "@/components/admin/staff-identity-badge";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import type { StaffRole } from "@/db/schema/common";
import { getCached, setCached } from "@/lib/client-cache";
import {
  CLERGY_DESIGNATION_PRESETS,
  formatStaffDisplayName,
  STAFF_HONORIFIC_OPTIONS,
  STAFF_ROLE_META,
} from "@/lib/staff-identity";
import { cn } from "@/lib/utils";

interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  honorific: string | null;
  titleLabel: string | null;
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
  "PARISH_PRIEST",
  "SUPER_ADMIN",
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
  const designationListId = useId();
  const initialCached = getCached<StaffCacheData>(STAFF_CACHE_KEY);

  const [staff, setStaff] = useState<StaffRow[]>(() => initialCached?.staff ?? []);
  const [ministries, setMinistries] = useState<MinistryOption[]>(
    () => initialCached?.ministries ?? []
  );
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<StaffRole | "ALL">("ALL");

  // Create form state
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [honorific, setHonorific] = useState("");
  const [titleLabel, setTitleLabel] = useState("");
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
  const [editHonorific, setEditHonorific] = useState("");
  const [editTitleLabel, setEditTitleLabel] = useState("");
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

  const roleCounts = useMemo(() => {
    const counts: Record<StaffRole, number> = {
      PARISH_PRIEST: 0,
      SUPER_ADMIN: 0,
      SECRETARY_STAFF: 0,
      TREASURER_FINANCE: 0,
      MINISTRY_LEAD: 0,
    };
    for (const s of staff) {
      counts[s.role] = (counts[s.role] ?? 0) + 1;
    }
    return counts;
  }, [staff]);

  const visibleStaff = useMemo(
    () => (roleFilter === "ALL" ? staff : staff.filter((s) => s.role === roleFilter)),
    [staff, roleFilter]
  );

  function handleCreateRoleChange(next: StaffRole) {
    setRole(next);
    if (next !== "MINISTRY_LEAD") setMinistryId("");
    if (next === "PARISH_PRIEST") {
      if (!honorific) setHonorific("Rev. Fr.");
      if (!titleLabel) setTitleLabel("Parish Priest");
    } else {
      if (honorific === "Rev. Fr.") setHonorific("");
      if (titleLabel === "Parish Priest") setTitleLabel("");
    }
  }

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
          honorific: honorific.trim() || null,
          titleLabel: titleLabel.trim() || null,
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
      setHonorific("");
      setTitleLabel("");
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
    setEditHonorific(row.honorific ?? (row.role === "PARISH_PRIEST" ? "Rev. Fr." : ""));
    setEditTitleLabel(row.titleLabel ?? "");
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
        honorific: editHonorific.trim() || null,
        titleLabel: editTitleLabel.trim() || null,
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
      <datalist id={designationListId}>
        {CLERGY_DESIGNATION_PRESETS.map((preset) => (
          <option key={preset} value={preset} />
        ))}
      </datalist>

      {canManage && (
        <Card
          eyebrow="Access Control & Clergy Credentials"
          title="Add Parish Staff User"
          subtitle="Assign distinct roles, clergy honorifics (Rev. Fr.), and ministry scopes across the parish team."
        >
          <form onSubmit={createStaff} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="staff-role" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Role
              </label>
              <select
                id="staff-role"
                value={role}
                onChange={(e) => handleCreateRoleChange(e.target.value as StaffRole)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {STAFF_ROLE_META[r].label} ({r})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="staff-honorific" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Honorific (e.g. Rev. Fr.)
              </label>
              <select
                id="staff-honorific"
                value={honorific}
                onChange={(e) => setHonorific(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                {STAFF_HONORIFIC_OPTIONS.map((h) => (
                  <option key={h || "none"} value={h}>
                    {h || "None"}
                  </option>
                ))}
              </select>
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
              <label htmlFor="staff-title-label" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                Designation (optional)
              </label>
              <input
                id="staff-title-label"
                type="text"
                maxLength={80}
                list={designationListId}
                placeholder={role === "PARISH_PRIEST" ? "Parish Priest" : "e.g. Head Secretary"}
                value={titleLabel}
                onChange={(e) => setTitleLabel(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>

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
        eyebrow="Personnel & Clergy"
        title="Staff Directory"
        subtitle="Filter by parish role to review access scopes, clerical credentials, and active accounts."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        <div className="mb-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRoleFilter("ALL")}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              roleFilter === "ALL"
                ? "border-umber bg-umber text-walnut-ink"
                : "border-chiseled bg-limestone text-ink-secondary hover:border-brass"
            )}
          >
            <span>All Personnel</span>
            <span className="tabular-nums opacity-85">({staff.length})</span>
          </button>

          {ROLES.map((r) => {
            const meta = STAFF_ROLE_META[r];
            const active = roleFilter === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-umber bg-umber text-walnut-ink"
                    : "border-chiseled bg-paper text-ink-secondary hover:border-brass"
                )}
              >
                <span>{meta.label}</span>
                <span className="tabular-nums opacity-85">({roleCounts[r]})</span>
              </button>
            );
          })}
        </div>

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
          <ul className="space-y-3 text-sm">
            {visibleStaff.length === 0 && !loadError ? (
              <li className="rounded-2xl border border-dashed border-chiseled py-8 text-center text-xs text-muted-stone">
                No staff users found for this filter.
              </li>
            ) : (
              visibleStaff.map((s) => {
                const isSelf = s.id === currentUser?.id;
                const meta = STAFF_ROLE_META[s.role];
                const displayName = formatStaffDisplayName(s.fullName, s.honorific, s.role);

                return (
                  <li
                    key={s.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-chiseled p-4 transition-colors",
                      meta.cardAccentClass,
                      meta.cardSurfaceClass
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <StaffAvatar
                        fullName={s.fullName}
                        honorific={s.honorific}
                        role={s.role}
                        size="md"
                      />

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong
                            className={cn(
                              "text-base text-ink",
                              s.role === "PARISH_PRIEST" ? "font-serif font-medium" : "font-semibold"
                            )}
                          >
                            {displayName}
                          </strong>
                          {isSelf && (
                            <span className="rounded-full bg-umber px-2 py-0.5 text-[11px] font-semibold text-walnut-ink">
                              You
                            </span>
                          )}
                          <span className="text-xs text-muted-stone">({s.email})</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <StaffRoleBadge role={s.role} titleLabel={s.titleLabel} showCode />
                          {s.ministryName && (
                            <span className="rounded-full border border-chiseled bg-travertine px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                              Ministry: {s.ministryName}
                            </span>
                          )}
                        </div>

                        <p className="text-xs leading-relaxed text-muted-stone">
                          {meta.scopeSummary}
                        </p>
                      </div>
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
              Update honorific, designation, profile details, role assignment, or password.
            </p>

            <form onSubmit={submitEdit} className="mt-5 space-y-4 text-sm">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="edit-staff-honorific" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Honorific
                  </label>
                  <select
                    id="edit-staff-honorific"
                    value={editHonorific}
                    onChange={(e) => setEditHonorific(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2"
                  >
                    {STAFF_HONORIFIC_OPTIONS.map((h) => (
                      <option key={h || "none"} value={h}>
                        {h || "None"}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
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
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-staff-title-label" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Designation (optional)
                  </label>
                  <input
                    id="edit-staff-title-label"
                    type="text"
                    maxLength={80}
                    list={designationListId}
                    placeholder="e.g. Parish Priest, Parochial Vicar"
                    value={editTitleLabel}
                    onChange={(e) => setEditTitleLabel(e.target.value)}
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
                    onChange={(e) => {
                      const next = e.target.value as StaffRole;
                      setEditRole(next);
                      if (next === "PARISH_PRIEST" && !editHonorific) {
                        setEditHonorific("Rev. Fr.");
                      }
                    }}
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
            ? `Permanently delete ${formatStaffDisplayName(confirmAction.staff.fullName, confirmAction.staff.honorific, confirmAction.staff.role)} (${confirmAction.staff.email})? Accounts linked to historical parish transactions cannot be deleted and should be deactivated instead.`
            : confirmAction?.kind === "SUSPEND"
              ? `Deactivate ${formatStaffDisplayName(confirmAction.staff.fullName, confirmAction.staff.honorific, confirmAction.staff.role)} (${confirmAction.staff.email})? Active sessions will be revoked immediately and the user will no longer be able to sign in.`
              : confirmAction
                ? `Reactivate ${formatStaffDisplayName(confirmAction.staff.fullName, confirmAction.staff.honorific, confirmAction.staff.role)} (${confirmAction.staff.email}) so they can sign in again?`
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
