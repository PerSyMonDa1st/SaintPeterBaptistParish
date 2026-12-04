"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { StaffAvatar, StaffRoleBadge } from "@/components/admin/staff-identity-badge";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  FormAlert,
  FormField,
  FormModal,
  getFieldDescribedBy,
  Input,
  PasswordInput,
  Select,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import type { StaffRole } from "@/db/schema/common";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import {
  FieldErrors,
  focusFirstInvalidField,
  isValidEmail,
  omitFieldError,
  parseApiFormError,
} from "@/lib/form-validation";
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
  isActive?: boolean;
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
  const [createFieldErrors, setCreateFieldErrors] = useState<
    FieldErrors<"fullName" | "titleLabel" | "email" | "password" | "ministryId">
  >({});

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
  const [editFieldErrors, setEditFieldErrors] = useState<
    FieldErrors<"fullName" | "titleLabel" | "email" | "password" | "ministryId">
  >({});

  // Confirmation dialog state
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const currentUser: CurrentUser | null = sessionUser
    ? { id: sessionUser.id, role: sessionUser.role }
    : null;
  const canRead = sessionUser ? hasCapability(sessionUser.role, "staff:read") : false;
  const canManage = sessionUser ? hasCapability(sessionUser.role, "staff:manage") : false;

  const load = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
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

      if (staffRes.status === 401 || minRes.status === 401) {
        redirectToAdminLogin();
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
        nextMinistries = (minJson.ministries ?? []).filter((m) => m.isActive !== false);
      } else {
        const minErr = (await minRes.json().catch(() => ({}))) as { error?: string };
        setLoadError(minErr.error ?? "Warning: Failed to load ministries list.");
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
  }, [canRead]);

  useEffect(() => {
    void load();
  }, [load]);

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
    if (next !== "MINISTRY_LEAD") {
      setMinistryId("");
      setCreateFieldErrors((prev) => omitFieldError(prev, "ministryId"));
    }
    if (next === "PARISH_PRIEST") {
      if (!honorific) setHonorific("Rev. Fr.");
      if (!titleLabel) setTitleLabel("Parish Priest");
    } else {
      if (honorific === "Rev. Fr.") setHonorific("");
      if (titleLabel === "Parish Priest") setTitleLabel("");
    }
  }

  async function createStaff(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setCreateSuccess(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      "fullName" | "titleLabel" | "email" | "password" | "ministryId"
    > = {};
    const trimmedFullName = fullName.trim();
    const trimmedTitle = titleLabel.trim();
    const trimmedEmail = email.trim();

    if (trimmedFullName.length < 2 || trimmedFullName.length > 120) {
      errors.fullName = "Full name must be 2 to 120 characters.";
    }
    if (trimmedTitle.length > 80) {
      errors.titleLabel = "Designation cannot exceed 80 characters.";
    }
    if (!isValidEmail(trimmedEmail)) {
      errors.email = "Enter a valid staff email address.";
    }
    if (password.trim().length < 8 || password.length > 128) {
      errors.password = "Password must be 8 to 128 characters.";
    }
    if (role === "MINISTRY_LEAD" && !ministryId) {
      errors.ministryId = "Please select an assigned ministry for the MINISTRY_LEAD role.";
    }

    if (Object.keys(errors).length > 0) {
      setCreateFieldErrors(errors);
      setError(errors.ministryId ?? "Please review the highlighted staff account fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setCreateFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          fullName: trimmedFullName,
          honorific: honorific.trim() || null,
          titleLabel: trimmedTitle || null,
          password,
          role,
          ministryId: role === "MINISTRY_LEAD" ? ministryId || null : null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          "fullName" | "titleLabel" | "email" | "password" | "ministryId"
        >(data, {
          fallback: "Failed to create staff",
          fieldMap: {
            fullName: "fullName",
            titleLabel: "titleLabel",
            email: "email",
            password: "password",
            ministryId: "ministryId",
          },
        });
        setCreateFieldErrors(parsed.fieldErrors);
        setError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEmail("");
      setFullName("");
      setHonorific("");
      setTitleLabel("");
      setPassword("");
      setRole("SECRETARY_STAFF");
      setMinistryId("");
      setCreateFieldErrors({});
      setCreateSuccess("Staff account created.");
      toast.success("New parish staff account saved.");
      invalidateCache("admin:priests");
      invalidateCache("admin:sacraments");
      invalidateCache("admin:audit");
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
    setEditFieldErrors({});
  }

  async function submitEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing || editSubmitting) return;
    setEditError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      "fullName" | "titleLabel" | "email" | "password" | "ministryId"
    > = {};
    const trimmedFullName = editFullName.trim();
    const trimmedTitle = editTitleLabel.trim();
    const trimmedEmail = editEmail.trim();

    if (trimmedFullName.length < 2 || trimmedFullName.length > 120) {
      errors.fullName = "Full name must be 2 to 120 characters.";
    }
    if (trimmedTitle.length > 80) {
      errors.titleLabel = "Designation cannot exceed 80 characters.";
    }
    if (!isValidEmail(trimmedEmail)) {
      errors.email = "Enter a valid staff email address.";
    }
    if (editPassword.length > 0 && (editPassword.trim().length < 8 || editPassword.length > 128)) {
      errors.password = "New password must be 8 to 128 characters.";
    }
    if (editRole === "MINISTRY_LEAD" && !editMinistryId) {
      errors.ministryId = "Assigned ministry is required for MINISTRY_LEAD role.";
    }

    if (Object.keys(errors).length > 0) {
      setEditFieldErrors(errors);
      setEditError(errors.ministryId ?? "Please review the highlighted staff account fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFieldErrors({});
    setEditSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: trimmedFullName,
        honorific: editHonorific.trim() || null,
        titleLabel: trimmedTitle || null,
        email: trimmedEmail,
        role: editRole,
        ministryId: editRole === "MINISTRY_LEAD" ? editMinistryId || null : null,
        isActive: editIsActive,
      };
      if (editPassword.length > 0) {
        payload.password = editPassword;
      }

      const res = await fetch(`/api/admin/staff/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          "fullName" | "titleLabel" | "email" | "password" | "ministryId"
        >(data, {
          fallback: "Failed to update staff user.",
          fieldMap: {
            fullName: "fullName",
            titleLabel: "titleLabel",
            email: "email",
            password: "password",
            ministryId: "ministryId",
          },
        });
        setEditFieldErrors(parsed.fieldErrors);
        setEditError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }

      const editedSelf = editing.id === currentUser?.id;
      setEditing(null);
      const msg = "Staff account updated.";
      setDirectoryNotice(msg);
      toast.success(msg);
      invalidateCache("admin:priests");
      invalidateCache("admin:sacraments");
      invalidateCache("admin:audit");
      await load();
      if (editedSelf) {
        router.refresh();
      }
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
        redirectToAdminLogin();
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
      invalidateCache("admin:priests");
      invalidateCache("admin:sacraments");
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while updating staff account.";
      setConfirmError(msg);
      toast.error(msg);
    } finally {
      setConfirmBusy(false);
    }
  }

  if (!canRead) {
    return (
      <AccessRestrictedCard message="Only Super Admins and Parish Priests can view the parish staff directory." />
    );
  }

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
          <form noValidate onSubmit={createStaff} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="staff-role" label="Role">
              <Select
                id="staff-role"
                value={role}
                onChange={(e) => handleCreateRoleChange(e.target.value as StaffRole)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {STAFF_ROLE_META[r].label} ({r})
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField id="staff-honorific" label="Honorific (e.g. Rev. Fr.)">
              <Select
                id="staff-honorific"
                value={honorific}
                onChange={(e) => setHonorific(e.target.value)}
              >
                {STAFF_HONORIFIC_OPTIONS.map((h) => (
                  <option key={h || "none"} value={h}>
                    {h || "None"}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              id="staff-fullname"
              label="Full Name"
              required
              error={createFieldErrors.fullName}
            >
              <Input
                id="staff-fullname"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="Full Name"
                invalid={Boolean(createFieldErrors.fullName)}
                aria-describedby={getFieldDescribedBy(
                  "staff-fullname",
                  createFieldErrors.fullName
                )}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "fullName"));
                }}
              />
            </FormField>

            <FormField
              id="staff-title-label"
              label="Designation"
              optionalLabel="Optional"
              error={createFieldErrors.titleLabel}
            >
              <Input
                id="staff-title-label"
                type="text"
                maxLength={80}
                list={designationListId}
                placeholder={role === "PARISH_PRIEST" ? "Parish Priest" : "e.g. Head Secretary"}
                invalid={Boolean(createFieldErrors.titleLabel)}
                aria-describedby={getFieldDescribedBy(
                  "staff-title-label",
                  createFieldErrors.titleLabel
                )}
                value={titleLabel}
                onChange={(e) => {
                  setTitleLabel(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "titleLabel"));
                }}
              />
            </FormField>

            <FormField id="staff-email" label="Email" required error={createFieldErrors.email}>
              <Input
                id="staff-email"
                type="email"
                required
                placeholder="Email"
                invalid={Boolean(createFieldErrors.email)}
                aria-describedby={getFieldDescribedBy("staff-email", createFieldErrors.email)}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "email"));
                }}
              />
            </FormField>

            <FormField
              id="staff-password"
              label="Password"
              required
              error={createFieldErrors.password}
            >
              <PasswordInput
                id="staff-password"
                required
                minLength={8}
                maxLength={128}
                placeholder="Password (min 8)"
                showLabel="Show password"
                hideLabel="Hide password"
                invalid={Boolean(createFieldErrors.password)}
                aria-describedby={getFieldDescribedBy(
                  "staff-password",
                  createFieldErrors.password
                )}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "password"));
                }}
              />
            </FormField>

            {role === "MINISTRY_LEAD" && (
              <FormField
                id="staff-ministry"
                label="Assigned Ministry"
                required
                error={createFieldErrors.ministryId}
              >
                <Select
                  id="staff-ministry"
                  required
                  invalid={Boolean(createFieldErrors.ministryId)}
                  aria-describedby={getFieldDescribedBy(
                    "staff-ministry",
                    createFieldErrors.ministryId
                  )}
                  value={ministryId}
                  onChange={(e) => {
                    setMinistryId(e.target.value);
                    setCreateFieldErrors((prev) => omitFieldError(prev, "ministryId"));
                  }}
                >
                  <option value="">Select a ministry...</option>
                  {ministries.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}

            <div className="flex justify-end sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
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
            <div className="mt-3">
              <FormAlert tone="error">{error}</FormAlert>
            </div>
          )}
          {createSuccess && (
            <div className="mt-3">
              <FormAlert tone="success">{createSuccess}</FormAlert>
            </div>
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
          <div className="mb-4">
            <FormAlert tone="error">{loadError}</FormAlert>
          </div>
        )}
        {directoryNotice && (
          <div className="mb-4">
            <FormAlert tone="success">{directoryNotice}</FormAlert>
          </div>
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

      <FormModal
        open={editing !== null}
        title="Edit Staff Account"
        subtitle="Update honorific, designation, profile details, role assignment, or password."
        busy={editSubmitting}
        size="lg"
        onClose={() => setEditing(null)}
      >
        {editing && (
          <form noValidate onSubmit={submitEdit} className="space-y-4 text-sm">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField id="edit-staff-honorific" label="Honorific">
                <Select
                  id="edit-staff-honorific"
                  value={editHonorific}
                  onChange={(e) => setEditHonorific(e.target.value)}
                >
                  {STAFF_HONORIFIC_OPTIONS.map((h) => (
                    <option key={h || "none"} value={h}>
                      {h || "None"}
                    </option>
                  ))}
                  {editHonorific &&
                    !(STAFF_HONORIFIC_OPTIONS as readonly string[]).includes(editHonorific) && (
                      <option value={editHonorific}>{editHonorific}</option>
                    )}
                </Select>
              </FormField>

              <div className="sm:col-span-2">
                <FormField
                  id="edit-staff-fullname"
                  label="Full Name"
                  required
                  error={editFieldErrors.fullName}
                >
                  <Input
                    id="edit-staff-fullname"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    invalid={Boolean(editFieldErrors.fullName)}
                    aria-describedby={getFieldDescribedBy(
                      "edit-staff-fullname",
                      editFieldErrors.fullName
                    )}
                    value={editFullName}
                    onChange={(e) => {
                      setEditFullName(e.target.value);
                      setEditFieldErrors((prev) => omitFieldError(prev, "fullName"));
                    }}
                  />
                </FormField>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="edit-staff-title-label"
                label="Designation"
                optionalLabel="Optional"
                error={editFieldErrors.titleLabel}
              >
                <Input
                  id="edit-staff-title-label"
                  type="text"
                  maxLength={80}
                  list={designationListId}
                  placeholder="e.g. Parish Priest, Parochial Vicar"
                  invalid={Boolean(editFieldErrors.titleLabel)}
                  aria-describedby={getFieldDescribedBy(
                    "edit-staff-title-label",
                    editFieldErrors.titleLabel
                  )}
                  value={editTitleLabel}
                  onChange={(e) => {
                    setEditTitleLabel(e.target.value);
                    setEditFieldErrors((prev) => omitFieldError(prev, "titleLabel"));
                  }}
                />
              </FormField>

              <FormField
                id="edit-staff-email"
                label="Email"
                required
                error={editFieldErrors.email}
              >
                <Input
                  id="edit-staff-email"
                  type="email"
                  required
                  invalid={Boolean(editFieldErrors.email)}
                  aria-describedby={getFieldDescribedBy(
                    "edit-staff-email",
                    editFieldErrors.email
                  )}
                  value={editEmail}
                  onChange={(e) => {
                    setEditEmail(e.target.value);
                    setEditFieldErrors((prev) => omitFieldError(prev, "email"));
                  }}
                />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="edit-staff-role" label="Role">
                <Select
                  id="edit-staff-role"
                  value={editRole}
                  disabled={editing.id === currentUser?.id}
                  onChange={(e) => {
                    const next = e.target.value as StaffRole;
                    setEditRole(next);
                    if (next !== "MINISTRY_LEAD") {
                      setEditMinistryId("");
                      setEditFieldErrors((prev) => omitFieldError(prev, "ministryId"));
                    }
                    if (next === "PARISH_PRIEST") {
                      if (!editHonorific) setEditHonorific("Rev. Fr.");
                      if (!editTitleLabel) setEditTitleLabel("Parish Priest");
                    } else {
                      if (editHonorific === "Rev. Fr.") setEditHonorific("");
                      if (editTitleLabel === "Parish Priest") setEditTitleLabel("");
                    }
                  }}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {STAFF_ROLE_META[r].label} ({r})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField
                id="edit-staff-ministry"
                label="Assigned Ministry"
                required={editRole === "MINISTRY_LEAD"}
                hint={
                  editRole !== "MINISTRY_LEAD" ? "Required for Ministry Lead accounts" : undefined
                }
                error={editFieldErrors.ministryId}
              >
                <Select
                  id="edit-staff-ministry"
                  required={editRole === "MINISTRY_LEAD"}
                  disabled={editRole !== "MINISTRY_LEAD"}
                  invalid={Boolean(editFieldErrors.ministryId)}
                  aria-describedby={getFieldDescribedBy(
                    "edit-staff-ministry",
                    editFieldErrors.ministryId,
                    editRole !== "MINISTRY_LEAD"
                      ? "Required for Ministry Lead accounts"
                      : undefined
                  )}
                  value={editMinistryId}
                  onChange={(e) => {
                    setEditMinistryId(e.target.value);
                    setEditFieldErrors((prev) => omitFieldError(prev, "ministryId"));
                  }}
                >
                  <option value="">None (Parish-wide)</option>
                  {ministries.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                  {editing.ministryId &&
                    !ministries.some((m) => m.id === editing.ministryId) && (
                      <option value={editing.ministryId}>
                        {editing.ministryName ?? "Assigned Ministry"} (Inactive)
                      </option>
                    )}
                </Select>
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="edit-staff-status" label="Account Status">
                <Select
                  id="edit-staff-status"
                  value={editIsActive ? "ACTIVE" : "INACTIVE"}
                  disabled={editing.id === currentUser?.id}
                  onChange={(e) => setEditIsActive(e.target.value === "ACTIVE")}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </Select>
              </FormField>

              <FormField
                id="edit-staff-password"
                label="New Password"
                optionalLabel="Optional"
                error={editFieldErrors.password}
              >
                <PasswordInput
                  id="edit-staff-password"
                  minLength={8}
                  maxLength={128}
                  placeholder="Leave blank to keep current"
                  showLabel="Show password"
                  hideLabel="Hide password"
                  invalid={Boolean(editFieldErrors.password)}
                  aria-describedby={getFieldDescribedBy(
                    "edit-staff-password",
                    editFieldErrors.password
                  )}
                  value={editPassword}
                  onChange={(e) => {
                    setEditPassword(e.target.value);
                    setEditFieldErrors((prev) => omitFieldError(prev, "password"));
                  }}
                />
              </FormField>
            </div>

            {editError && <FormAlert tone="error">{editError}</FormAlert>}

            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={editSubmitting}
                onClick={() => setEditing(null)}
                className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSubmitting}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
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
        )}
      </FormModal>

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
