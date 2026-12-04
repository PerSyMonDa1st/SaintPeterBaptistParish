"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { ClergyRoleBadge } from "@/components/admin/staff-identity-badge";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  FormAlert,
  FormField,
  FormModal,
  getFieldDescribedBy,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import type { StaffRole } from "@/db/schema/common";
import type { ClergyRole, PriestAssignmentStatus } from "@/db/schema/priests";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import {
  FieldErrors,
  focusFirstInvalidField,
  isValidPortraitUrl,
  omitFieldError,
  parseApiFormError,
} from "@/lib/form-validation";
import {
  CLERGY_HONORIFIC_OPTIONS,
  CLERGY_ROLE_META,
  formatPriestTerm,
  formatStaffDisplayName,
  getStaffInitials,
} from "@/lib/staff-identity";

interface PriestRow {
  id: string;
  honorific: string;
  fullName: string;
  clergyRole: ClergyRole;
  assignmentStatus: PriestAssignmentStatus;
  termStart: string;
  termEnd: string | null;
  ordinationYear: number | null;
  portraitUrl: string | null;
  bio: string | null;
  motto: string | null;
  sortOrder: number;
  staffUserId: string | null;
}

interface StaffPriestOption {
  id: string;
  fullName: string;
  honorific: string | null;
  role: StaffRole;
}

interface PriestsCacheData {
  priests: PriestRow[];
  staffPriests: StaffPriestOption[];
}

const CLERGY_ROLES: ClergyRole[] = [
  "PARISH_PRIEST",
  "PARISH_ADMINISTRATOR",
  "PAROCHIAL_VICAR",
  "RESIDENT_PRIEST",
  "GUEST_PRIEST",
];

const PRIESTS_CACHE_KEY = "admin:priests";

export default function AdminPriestsPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canManagePriests = sessionUser ? hasCapability(sessionUser.role, "priests:manage") : false;
  const initialCached = canManagePriests
    ? getCached<PriestsCacheData>(PRIESTS_CACHE_KEY)
    : undefined;

  const [priests, setPriests] = useState<PriestRow[]>(() => initialCached?.priests ?? []);
  const [staffPriests, setStaffPriests] = useState<StaffPriestOption[]>(
    () => initialCached?.staffPriests ?? []
  );
  const [brokenPortraitIds, setBrokenPortraitIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(canManagePriests && !initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create form state
  const [honorific, setHonorific] = useState("Rev. Fr.");
  const [fullName, setFullName] = useState("");
  const [clergyRole, setClergyRole] = useState<ClergyRole>("PARISH_PRIEST");
  const [assignmentStatus, setAssignmentStatus] = useState<PriestAssignmentStatus>("CURRENT");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [ordinationYear, setOrdinationYear] = useState("");
  const [portraitUrl, setPortraitUrl] = useState("");
  const [motto, setMotto] = useState("");
  const [bio, setBio] = useState("");
  const [sortOrder, setSortOrder] = useState("1");
  const [staffUserId, setStaffUserId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [listNotice, setListNotice] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<
    FieldErrors<
      | "fullName"
      | "termStart"
      | "termEnd"
      | "ordinationYear"
      | "portraitUrl"
      | "sortOrder"
      | "motto"
      | "bio"
    >
  >({});

  // Edit modal state
  const [editing, setEditing] = useState<PriestRow | null>(null);
  const [editHonorific, setEditHonorific] = useState("Rev. Fr.");
  const [editFullName, setEditFullName] = useState("");
  const [editClergyRole, setEditClergyRole] = useState<ClergyRole>("PARISH_PRIEST");
  const [editStatus, setEditStatus] = useState<PriestAssignmentStatus>("CURRENT");
  const [editTermStart, setEditTermStart] = useState("");
  const [editTermEnd, setEditTermEnd] = useState("");
  const [editOrdinationYear, setEditOrdinationYear] = useState("");
  const [editPortraitUrl, setEditPortraitUrl] = useState("");
  const [editMotto, setEditMotto] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editSortOrder, setEditSortOrder] = useState("0");
  const [editStaffUserId, setEditStaffUserId] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<
    FieldErrors<
      | "fullName"
      | "termStart"
      | "termEnd"
      | "ordinationYear"
      | "portraitUrl"
      | "sortOrder"
      | "motto"
      | "bio"
    >
  >({});

  // ConfirmDialog state
  const [confirmState, setConfirmState] = useState<
    | { kind: "TOGGLE_STATUS"; priest: PriestRow }
    | { kind: "DELETE"; priest: PriestRow }
    | null
  >(null);
  const [toggleTermEnd, setToggleTermEnd] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canManagePriests) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setLoadError(null);
    if (getCached<PriestsCacheData>(PRIESTS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/priests");
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setLoadError(d.error ?? "Failed to load parish priests directory.");
        return;
      }
      const data = (await res.json()) as {
        priests: PriestRow[];
        staffPriests: StaffPriestOption[];
      };
      const nextPriests = data.priests ?? [];
      const nextStaffPriests = data.staffPriests ?? [];
      setCached(PRIESTS_CACHE_KEY, { priests: nextPriests, staffPriests: nextStaffPriests });
      setPriests(nextPriests);
      setStaffPriests(nextStaffPriests);
      setBrokenPortraitIds({});
    } catch {
      setLoadError("Network error while loading parish priests directory.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canManagePriests]);

  useEffect(() => {
    void load();
  }, [load]);

  const currentPriests = useMemo(
    () => priests.filter((p) => p.assignmentStatus === "CURRENT"),
    [priests]
  );
  const pastPriests = useMemo(
    () => priests.filter((p) => p.assignmentStatus === "PAST"),
    [priests]
  );

  async function createPriest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setCreateError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      | "fullName"
      | "termStart"
      | "termEnd"
      | "ordinationYear"
      | "portraitUrl"
      | "sortOrder"
      | "motto"
      | "bio"
    > = {};

    const trimmedFullName = fullName.trim();
    const trimmedTermStart = termStart.trim();
    const trimmedTermEnd = termEnd.trim();
    const trimmedPortrait = portraitUrl.trim();
    const trimmedMotto = motto.trim();
    const trimmedBio = bio.trim();

    if (trimmedFullName.length < 2 || trimmedFullName.length > 120) {
      errors.fullName = "Full name must be 2 to 120 characters.";
    }
    if (trimmedTermStart.length < 2 || trimmedTermStart.length > 32) {
      errors.termStart = "Term start must be 2 to 32 characters.";
    }
    if (trimmedTermEnd.length > 32) {
      errors.termEnd = "Term end cannot exceed 32 characters.";
    }
    const parsedOrdination = ordinationYear.trim() ? Number(ordinationYear.trim()) : null;
    if (
      parsedOrdination !== null &&
      (!Number.isInteger(parsedOrdination) || parsedOrdination < 1940 || parsedOrdination > 2100)
    ) {
      errors.ordinationYear = "Ordination year must be between 1940 and 2100.";
    }
    if (trimmedPortrait && !isValidPortraitUrl(trimmedPortrait)) {
      errors.portraitUrl = "Enter a /images/... path or https://... URL (max 255 chars).";
    }
    const parsedSort = sortOrder.trim() === "" ? 0 : Number(sortOrder.trim());
    if (!Number.isInteger(parsedSort) || parsedSort < 0 || parsedSort > 9999) {
      errors.sortOrder = "Display order must be a whole number between 0 and 9,999.";
    }
    if (trimmedMotto.length > 200) {
      errors.motto = "Pastoral motto cannot exceed 200 characters.";
    }
    if (trimmedBio.length > 2500) {
      errors.bio = "Biography notes cannot exceed 2,500 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setCreateFieldErrors(errors);
      setCreateError("Please review the highlighted priest directory fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setCreateFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/priests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          honorific: honorific.trim() || "Rev. Fr.",
          fullName: trimmedFullName,
          clergyRole,
          assignmentStatus,
          termStart: trimmedTermStart,
          termEnd: trimmedTermEnd || null,
          ordinationYear: parsedOrdination,
          portraitUrl: trimmedPortrait || null,
          motto: trimmedMotto || null,
          bio: trimmedBio || null,
          sortOrder: parsedSort,
          staffUserId: staffUserId || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          | "fullName"
          | "termStart"
          | "termEnd"
          | "ordinationYear"
          | "portraitUrl"
          | "sortOrder"
          | "motto"
          | "bio"
        >(data, {
          fallback: "Failed to record priest assignment.",
          fieldMap: {
            fullName: "fullName",
            termStart: "termStart",
            termEnd: "termEnd",
            ordinationYear: "ordinationYear",
            portraitUrl: "portraitUrl",
            sortOrder: "sortOrder",
            motto: "motto",
            bio: "bio",
          },
        });
        setCreateFieldErrors(parsed.fieldErrors);
        setCreateError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }

      setFullName("");
      setTermStart("");
      setTermEnd("");
      setOrdinationYear("");
      setPortraitUrl("");
      setMotto("");
      setBio("");
      setStaffUserId("");
      setCreateFieldErrors({});
      const msg = "Priest assignment saved and published.";
      setListNotice(msg);
      toast.success(msg);
      invalidateCache(PRIESTS_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while saving priest assignment.";
      setCreateError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function openEdit(p: PriestRow) {
    setEditing(p);
    setEditHonorific(p.honorific);
    setEditFullName(p.fullName);
    setEditClergyRole(p.clergyRole);
    setEditStatus(p.assignmentStatus);
    setEditTermStart(p.termStart);
    setEditTermEnd(p.termEnd ?? "");
    setEditOrdinationYear(p.ordinationYear ? String(p.ordinationYear) : "");
    setEditPortraitUrl(p.portraitUrl ?? "");
    setEditMotto(p.motto ?? "");
    setEditBio(p.bio ?? "");
    setEditSortOrder(String(p.sortOrder));
    setEditStaffUserId(p.staffUserId ?? "");
    setEditError(null);
    setEditFieldErrors({});
  }

  async function submitEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing || editBusy) return;
    setEditError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      | "fullName"
      | "termStart"
      | "termEnd"
      | "ordinationYear"
      | "portraitUrl"
      | "sortOrder"
      | "motto"
      | "bio"
    > = {};

    const trimmedFullName = editFullName.trim();
    const trimmedTermStart = editTermStart.trim();
    const trimmedTermEnd = editTermEnd.trim();
    const trimmedPortrait = editPortraitUrl.trim();
    const trimmedMotto = editMotto.trim();
    const trimmedBio = editBio.trim();

    if (trimmedFullName.length < 2 || trimmedFullName.length > 120) {
      errors.fullName = "Full name must be 2 to 120 characters.";
    }
    if (trimmedTermStart.length < 2 || trimmedTermStart.length > 32) {
      errors.termStart = "Term start must be 2 to 32 characters.";
    }
    if (trimmedTermEnd.length > 32) {
      errors.termEnd = "Term end cannot exceed 32 characters.";
    }
    const parsedOrdination = editOrdinationYear.trim() ? Number(editOrdinationYear.trim()) : null;
    if (
      parsedOrdination !== null &&
      (!Number.isInteger(parsedOrdination) || parsedOrdination < 1940 || parsedOrdination > 2100)
    ) {
      errors.ordinationYear = "Ordination year must be between 1940 and 2100.";
    }
    if (trimmedPortrait && !isValidPortraitUrl(trimmedPortrait)) {
      errors.portraitUrl = "Enter a /images/... path or https://... URL (max 255 chars).";
    }
    const parsedSort = editSortOrder.trim() === "" ? 0 : Number(editSortOrder.trim());
    if (!Number.isInteger(parsedSort) || parsedSort < 0 || parsedSort > 9999) {
      errors.sortOrder = "Display order must be a whole number between 0 and 9,999.";
    }
    if (trimmedMotto.length > 200) {
      errors.motto = "Pastoral motto cannot exceed 200 characters.";
    }
    if (trimmedBio.length > 2500) {
      errors.bio = "Biography notes cannot exceed 2,500 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setEditFieldErrors(errors);
      setEditError("Please review the highlighted priest directory fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFieldErrors({});
    setEditBusy(true);
    try {
      const res = await fetch(`/api/admin/priests/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          honorific: editHonorific.trim() || "Rev. Fr.",
          fullName: trimmedFullName,
          clergyRole: editClergyRole,
          assignmentStatus: editStatus,
          termStart: trimmedTermStart,
          termEnd: trimmedTermEnd || null,
          ordinationYear: parsedOrdination,
          portraitUrl: trimmedPortrait || null,
          motto: trimmedMotto || null,
          bio: trimmedBio || null,
          sortOrder: parsedSort,
          staffUserId: editStaffUserId || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          | "fullName"
          | "termStart"
          | "termEnd"
          | "ordinationYear"
          | "portraitUrl"
          | "sortOrder"
          | "motto"
          | "bio"
        >(data, {
          fallback: "Failed to update priest record.",
          fieldMap: {
            fullName: "fullName",
            termStart: "termStart",
            termEnd: "termEnd",
            ordinationYear: "ordinationYear",
            portraitUrl: "portraitUrl",
            sortOrder: "sortOrder",
            motto: "motto",
            bio: "bio",
          },
        });
        setEditFieldErrors(parsed.fieldErrors);
        setEditError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditing(null);
      const msg = "Priest assignment updated.";
      setListNotice(msg);
      toast.success(msg);
      invalidateCache(PRIESTS_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while updating priest record.";
      setEditError(msg);
      toast.error(msg);
    } finally {
      setEditBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      let msg = "";
      if (confirmState.kind === "DELETE") {
        res = await fetch(`/api/admin/priests/${confirmState.priest.id}`, {
          method: "DELETE",
        });
        msg = `Removed ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific)} from the priests roll.`;
      } else {
        const nextStatus: PriestAssignmentStatus =
          confirmState.priest.assignmentStatus === "CURRENT" ? "PAST" : "CURRENT";
        const nextTermEnd =
          nextStatus === "PAST" ? toggleTermEnd.trim() || confirmState.priest.termEnd || null : null;
        res = await fetch(`/api/admin/priests/${confirmState.priest.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assignmentStatus: nextStatus,
            termEnd: nextTermEnd,
          }),
        });
        msg =
          nextStatus === "PAST"
            ? `Moved ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific)} to Past Assigned Priests.`
            : `Restored ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific)} to Currently Assigned Clergy.`;
      }

      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const errMsg = data.error ?? "Action failed.";
        setConfirmError(errMsg);
        toast.error(errMsg);
        return;
      }

      setConfirmState(null);
      setToggleTermEnd("");
      setListNotice(msg);
      toast.success(msg);
      invalidateCache(PRIESTS_CACHE_KEY);
      await load();
    } catch {
      setConfirmError("Network error while updating priest record.");
    } finally {
      setConfirmBusy(false);
    }
  }

  function renderPriestCard(p: PriestRow) {
    const displayName = formatStaffDisplayName(p.fullName, p.honorific, "PARISH_PRIEST");
    const termLabel = formatPriestTerm(p.termStart, p.termEnd, p.assignmentStatus);

    return (
      <li
        key={p.id}
        className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-chiseled border-l-4 border-l-brass bg-paper p-4"
      >
        <div className="flex min-w-0 flex-1 items-start gap-4">
          {p.portraitUrl && !brokenPortraitIds[p.id] ? (
            <img
              src={p.portraitUrl}
              alt={displayName}
              onError={() =>
                setBrokenPortraitIds((prev) => (prev[p.id] ? prev : { ...prev, [p.id]: true }))
              }
              className="h-14 w-14 shrink-0 rounded-full border border-chiseled object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-umber font-serif text-base font-medium text-walnut-ink ring-2 ring-brass/50"
            >
              {getStaffInitials(displayName)}
            </span>
          )}

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-serif text-lg font-medium text-ink">{displayName}</strong>
              <ClergyRoleBadge clergyRole={p.clergyRole} />
              <StatusBadge status={p.assignmentStatus === "CURRENT" ? "ACTIVE" : "COMPLETED"} />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-stone">
              <span>Term: {termLabel}</span>
              {p.ordinationYear && <span>Ordained: {p.ordinationYear}</span>}
              <span>Display Order: {p.sortOrder}</span>
            </div>

            {p.motto && (
              <p className="font-serif text-xs italic text-umber">“{p.motto}”</p>
            )}

            {p.bio && (
              <p className="text-xs leading-relaxed text-ink-secondary">{p.bio}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openEdit(p)}
            className="whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmError(null);
              setToggleTermEnd(p.termEnd ?? "");
              setConfirmState({ kind: "TOGGLE_STATUS", priest: p });
            }}
            className="whitespace-nowrap rounded-full border border-chiseled bg-travertine px-3 py-1 text-xs font-semibold text-umber transition-colors hover:border-brass"
          >
            {p.assignmentStatus === "CURRENT" ? "Move to Past" : "Mark Current"}
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmError(null);
              setConfirmState({ kind: "DELETE", priest: p });
            }}
            className="whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-colors hover:bg-crimson-deep"
          >
            Delete
          </button>
        </div>
      </li>
    );
  }

  if (!canManagePriests) {
    return (
      <AccessRestrictedCard
        title="Assigned Priests Directory"
        message="Your staff role does not include permission to manage the Assigned Priests Directory."
      />
    );
  }

  return (
    <div className="space-y-8">
      <Card
        eyebrow="Clergy & Pastoral Succession"
        title="Add Assigned Priest"
        subtitle="Record priests currently serving or historically assigned to San Pedro Bautista Parish."
        action={
          <Link
            href="/priests"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-chiseled bg-travertine px-4 py-1.5 text-xs font-semibold text-umber transition-colors hover:border-brass"
          >
            <span>View Public /priests Page</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        }
      >
        <form noValidate onSubmit={createPriest} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="priest-honorific" label="Clergy Honorific">
            <Select
              id="priest-honorific"
              value={honorific}
              onChange={(e) => setHonorific(e.target.value)}
            >
              {CLERGY_HONORIFIC_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="sm:col-span-2">
            <FormField
              id="priest-fullname"
              label="Full Name"
              required
              error={createFieldErrors.fullName}
            >
              <Input
                id="priest-fullname"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Emmanuel G. Mojica"
                invalid={Boolean(createFieldErrors.fullName)}
                aria-describedby={getFieldDescribedBy(
                  "priest-fullname",
                  createFieldErrors.fullName
                )}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "fullName"));
                }}
              />
            </FormField>
          </div>

          <FormField id="priest-role" label="Pastoral Assignment">
            <Select
              id="priest-role"
              value={clergyRole}
              onChange={(e) => setClergyRole(e.target.value as ClergyRole)}
            >
              {CLERGY_ROLES.map((r) => (
                <option key={r} value={r}>
                  {CLERGY_ROLE_META[r].label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="priest-status" label="Assignment Status">
            <Select
              id="priest-status"
              value={assignmentStatus}
              onChange={(e) => setAssignmentStatus(e.target.value as PriestAssignmentStatus)}
            >
              <option value="CURRENT">Currently Assigned</option>
              <option value="PAST">Past Assigned</option>
            </Select>
          </FormField>

          <FormField
            id="priest-term-start"
            label="Term Start (Year or Date)"
            required
            error={createFieldErrors.termStart}
          >
            <Input
              id="priest-term-start"
              type="text"
              required
              minLength={2}
              maxLength={32}
              placeholder="e.g. 2021 or Aug 1996"
              invalid={Boolean(createFieldErrors.termStart)}
              aria-describedby={getFieldDescribedBy(
                "priest-term-start",
                createFieldErrors.termStart
              )}
              value={termStart}
              onChange={(e) => {
                setTermStart(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "termStart"));
              }}
            />
          </FormField>

          <FormField
            id="priest-term-end"
            label="Term End (blank if present)"
            error={createFieldErrors.termEnd}
          >
            <Input
              id="priest-term-end"
              type="text"
              maxLength={32}
              placeholder="e.g. 2024 or Present"
              invalid={Boolean(createFieldErrors.termEnd)}
              aria-describedby={getFieldDescribedBy("priest-term-end", createFieldErrors.termEnd)}
              value={termEnd}
              onChange={(e) => {
                setTermEnd(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "termEnd"));
              }}
            />
          </FormField>

          <FormField
            id="priest-ordination"
            label="Ordination Year"
            optionalLabel="Optional"
            error={createFieldErrors.ordinationYear}
          >
            <Input
              id="priest-ordination"
              type="number"
              min={1940}
              max={2100}
              placeholder="e.g. 2005"
              hideNumberSpinners
              invalid={Boolean(createFieldErrors.ordinationYear)}
              aria-describedby={getFieldDescribedBy(
                "priest-ordination",
                createFieldErrors.ordinationYear
              )}
              value={ordinationYear}
              onChange={(e) => {
                setOrdinationYear(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "ordinationYear"));
              }}
            />
          </FormField>

          <div className="sm:col-span-2">
            <FormField
              id="priest-portrait"
              label="Portrait Image URL"
              optionalLabel="Optional"
              error={createFieldErrors.portraitUrl}
            >
              <Input
                id="priest-portrait"
                type="text"
                maxLength={255}
                placeholder="/images/... or https://..."
                invalid={Boolean(createFieldErrors.portraitUrl)}
                aria-describedby={getFieldDescribedBy(
                  "priest-portrait",
                  createFieldErrors.portraitUrl
                )}
                value={portraitUrl}
                onChange={(e) => {
                  setPortraitUrl(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "portraitUrl"));
                }}
              />
            </FormField>
          </div>

          <FormField
            id="priest-sort-order"
            label="Display Order"
            error={createFieldErrors.sortOrder}
          >
            <Input
              id="priest-sort-order"
              type="number"
              min={0}
              max={9999}
              hideNumberSpinners
              invalid={Boolean(createFieldErrors.sortOrder)}
              aria-describedby={getFieldDescribedBy(
                "priest-sort-order",
                createFieldErrors.sortOrder
              )}
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "sortOrder"));
              }}
            />
          </FormField>

          <FormField id="priest-staff-link" label="Linked Staff Account" optionalLabel="Optional">
            <Select
              id="priest-staff-link"
              value={staffUserId}
              onChange={(e) => setStaffUserId(e.target.value)}
            >
              <option value="">None</option>
              {staffPriests.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {formatStaffDisplayName(sp.fullName, sp.honorific, sp.role)}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="sm:col-span-2 lg:col-span-4">
            <FormField
              id="priest-motto"
              label="Pastoral Motto / Scripture Quote"
              optionalLabel="Optional"
              error={createFieldErrors.motto}
              charCount={{ current: motto.length, max: 200 }}
            >
              <Input
                id="priest-motto"
                type="text"
                maxLength={200}
                placeholder="e.g. Peace and Good (Pax et Bonum)"
                invalid={Boolean(createFieldErrors.motto)}
                aria-describedby={getFieldDescribedBy("priest-motto", createFieldErrors.motto)}
                value={motto}
                onChange={(e) => {
                  setMotto(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "motto"));
                }}
              />
            </FormField>
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <FormField
              id="priest-bio"
              label="Biography / Assignment Notes"
              optionalLabel="Optional"
              error={createFieldErrors.bio}
              charCount={{ current: bio.length, max: 2500 }}
            >
              <Textarea
                id="priest-bio"
                rows={2}
                maxLength={2500}
                placeholder="Short pastoral profile, parish milestones, or ministry focus..."
                invalid={Boolean(createFieldErrors.bio)}
                aria-describedby={getFieldDescribedBy("priest-bio", createFieldErrors.bio)}
                value={bio}
                onChange={(e) => {
                  setBio(e.target.value);
                  setCreateFieldErrors((prev) => omitFieldError(prev, "bio"));
                }}
              />
            </FormField>
          </div>

          <div className="flex justify-end sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Spinner className="h-4 w-4" />
                  <span>Saving...</span>
                </>
              ) : (
                "Add Priest Record"
              )}
            </button>
          </div>
        </form>

        {createError && (
          <div className="mt-3">
            <FormAlert tone="error">{createError}</FormAlert>
          </div>
        )}
      </Card>

      {loadError && <FormAlert tone="error">{loadError}</FormAlert>}
      {listNotice && <FormAlert tone="success">{listNotice}</FormAlert>}

      <Card
        eyebrow="Active Clergy"
        title="Currently Assigned Priests"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {loading ? (
          <SectionLoader label="Loading assigned priests..." rows={2} />
        ) : (
          <ul className="space-y-3">
            {currentPriests.length === 0 ? (
              <li className="rounded-2xl border border-dashed border-chiseled py-8 text-center text-xs text-muted-stone">
                No currently assigned priests recorded yet.
              </li>
            ) : (
              currentPriests.map(renderPriestCard)
            )}
          </ul>
        )}
      </Card>

      <Card
        eyebrow="Parish Succession Roll"
        title="Past Assigned Priests"
        subtitle="Historical record of pastors, parochial vicars, and administrators who served the parish."
      >
        {loading ? (
          <SectionLoader label="Loading historical priests..." rows={2} />
        ) : (
          <ul className="space-y-3">
            {pastPriests.length === 0 ? (
              <li className="rounded-2xl border border-dashed border-chiseled py-8 text-center text-xs text-muted-stone">
                No past assigned priests recorded yet. Use the form above to add historical parish pastors since 1996.
              </li>
            ) : (
              pastPriests.map(renderPriestCard)
            )}
          </ul>
        )}
      </Card>

      <FormModal
        open={editing !== null}
        title="Edit Priest Assignment"
        subtitle="Update honorific, term dates, role, portrait, or biography shown on the public /priests page."
        busy={editBusy}
        size="lg"
        onClose={() => setEditing(null)}
      >
        <form noValidate onSubmit={submitEdit} className="grid gap-4 text-sm sm:grid-cols-2">
          <FormField id="edit-priest-honorific" label="Clergy Honorific">
            <Select
              id="edit-priest-honorific"
              value={editHonorific}
              onChange={(e) => setEditHonorific(e.target.value)}
            >
              {CLERGY_HONORIFIC_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
              {editHonorific &&
                !(CLERGY_HONORIFIC_OPTIONS as readonly string[]).includes(editHonorific) && (
                  <option value={editHonorific}>{editHonorific}</option>
                )}
            </Select>
          </FormField>

          <FormField
            id="edit-priest-fullname"
            label="Full Name"
            required
            error={editFieldErrors.fullName}
          >
            <Input
              id="edit-priest-fullname"
              type="text"
              required
              minLength={2}
              maxLength={120}
              invalid={Boolean(editFieldErrors.fullName)}
              aria-describedby={getFieldDescribedBy(
                "edit-priest-fullname",
                editFieldErrors.fullName
              )}
              value={editFullName}
              onChange={(e) => {
                setEditFullName(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "fullName"));
              }}
            />
          </FormField>

          <FormField id="edit-priest-role" label="Pastoral Assignment">
            <Select
              id="edit-priest-role"
              value={editClergyRole}
              onChange={(e) => setEditClergyRole(e.target.value as ClergyRole)}
            >
              {CLERGY_ROLES.map((r) => (
                <option key={r} value={r}>
                  {CLERGY_ROLE_META[r].label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="edit-priest-status" label="Assignment Status">
            <Select
              id="edit-priest-status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as PriestAssignmentStatus)}
            >
              <option value="CURRENT">Currently Assigned</option>
              <option value="PAST">Past Assigned</option>
            </Select>
          </FormField>

          <FormField
            id="edit-priest-term-start"
            label="Term Start"
            required
            error={editFieldErrors.termStart}
          >
            <Input
              id="edit-priest-term-start"
              type="text"
              required
              minLength={2}
              maxLength={32}
              invalid={Boolean(editFieldErrors.termStart)}
              aria-describedby={getFieldDescribedBy(
                "edit-priest-term-start",
                editFieldErrors.termStart
              )}
              value={editTermStart}
              onChange={(e) => {
                setEditTermStart(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "termStart"));
              }}
            />
          </FormField>

          <FormField
            id="edit-priest-term-end"
            label="Term End"
            optionalLabel="Optional"
            error={editFieldErrors.termEnd}
          >
            <Input
              id="edit-priest-term-end"
              type="text"
              maxLength={32}
              invalid={Boolean(editFieldErrors.termEnd)}
              aria-describedby={getFieldDescribedBy(
                "edit-priest-term-end",
                editFieldErrors.termEnd
              )}
              value={editTermEnd}
              onChange={(e) => {
                setEditTermEnd(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "termEnd"));
              }}
            />
          </FormField>

          <FormField
            id="edit-priest-ordination"
            label="Ordination Year"
            error={editFieldErrors.ordinationYear}
          >
            <Input
              id="edit-priest-ordination"
              type="number"
              min={1940}
              max={2100}
              hideNumberSpinners
              invalid={Boolean(editFieldErrors.ordinationYear)}
              aria-describedby={getFieldDescribedBy(
                "edit-priest-ordination",
                editFieldErrors.ordinationYear
              )}
              value={editOrdinationYear}
              onChange={(e) => {
                setEditOrdinationYear(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "ordinationYear"));
              }}
            />
          </FormField>

          <FormField
            id="edit-priest-sort"
            label="Display Order"
            error={editFieldErrors.sortOrder}
          >
            <Input
              id="edit-priest-sort"
              type="number"
              min={0}
              max={9999}
              hideNumberSpinners
              invalid={Boolean(editFieldErrors.sortOrder)}
              aria-describedby={getFieldDescribedBy(
                "edit-priest-sort",
                editFieldErrors.sortOrder
              )}
              value={editSortOrder}
              onChange={(e) => {
                setEditSortOrder(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "sortOrder"));
              }}
            />
          </FormField>

          <FormField
            id="edit-priest-portrait"
            label="Portrait Image URL"
            error={editFieldErrors.portraitUrl}
          >
            <Input
              id="edit-priest-portrait"
              type="text"
              maxLength={255}
              placeholder="/images/... or https://..."
              invalid={Boolean(editFieldErrors.portraitUrl)}
              aria-describedby={getFieldDescribedBy(
                "edit-priest-portrait",
                editFieldErrors.portraitUrl
              )}
              value={editPortraitUrl}
              onChange={(e) => {
                setEditPortraitUrl(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "portraitUrl"));
              }}
            />
          </FormField>

          <FormField id="edit-priest-staff" label="Linked Staff Account">
            <Select
              id="edit-priest-staff"
              value={editStaffUserId}
              onChange={(e) => setEditStaffUserId(e.target.value)}
            >
              <option value="">None</option>
              {staffPriests.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {formatStaffDisplayName(sp.fullName, sp.honorific, sp.role)}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="sm:col-span-2">
            <FormField
              id="edit-priest-motto"
              label="Pastoral Motto"
              error={editFieldErrors.motto}
              charCount={{ current: editMotto.length, max: 200 }}
            >
              <Input
                id="edit-priest-motto"
                type="text"
                maxLength={200}
                invalid={Boolean(editFieldErrors.motto)}
                aria-describedby={getFieldDescribedBy(
                  "edit-priest-motto",
                  editFieldErrors.motto
                )}
                value={editMotto}
                onChange={(e) => {
                  setEditMotto(e.target.value);
                  setEditFieldErrors((prev) => omitFieldError(prev, "motto"));
                }}
              />
            </FormField>
          </div>

          <div className="sm:col-span-2">
            <FormField
              id="edit-priest-bio"
              label="Biography / Assignment Notes"
              error={editFieldErrors.bio}
              charCount={{ current: editBio.length, max: 2500 }}
            >
              <Textarea
                id="edit-priest-bio"
                rows={3}
                maxLength={2500}
                invalid={Boolean(editFieldErrors.bio)}
                aria-describedby={getFieldDescribedBy("edit-priest-bio", editFieldErrors.bio)}
                value={editBio}
                onChange={(e) => {
                  setEditBio(e.target.value);
                  setEditFieldErrors((prev) => omitFieldError(prev, "bio"));
                }}
              />
            </FormField>
          </div>

          {editError && (
            <div className="sm:col-span-2">
              <FormAlert tone="error">{editError}</FormAlert>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
            <button
              type="button"
              disabled={editBusy}
              onClick={() => setEditing(null)}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editBusy}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {editBusy ? (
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
      </FormModal>

      <ConfirmDialog
        open={confirmState !== null}
        title={
          confirmState?.kind === "DELETE"
            ? "Delete Priest Record"
            : confirmState?.priest.assignmentStatus === "CURRENT"
              ? "Move to Past Assigned Priests"
              : "Restore to Currently Assigned"
        }
        description={
          confirmState?.kind === "DELETE"
            ? `Permanently delete ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific, "PARISH_PRIEST")} from the parish priests directory?`
            : confirmState
              ? confirmState.priest.assignmentStatus === "CURRENT"
                ? `Move ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific, "PARISH_PRIEST")} to the Past Assigned Priests roll?`
                : `Mark ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific, "PARISH_PRIEST")} as currently assigned?`
              : ""
        }
        confirmLabel={
          confirmState?.kind === "DELETE"
            ? "Confirm Delete"
            : confirmState?.priest.assignmentStatus === "CURRENT"
              ? "Move to Past"
              : "Mark Current"
        }
        tone={confirmState?.kind === "DELETE" ? "danger" : "primary"}
        busy={confirmBusy}
        error={confirmError}
        onConfirm={executeConfirm}
        onCancel={() => {
          if (!confirmBusy) {
            setConfirmError(null);
            setToggleTermEnd("");
            setConfirmState(null);
          }
        }}
      >
        {confirmState?.kind === "TOGGLE_STATUS" &&
          confirmState.priest.assignmentStatus === "CURRENT" && (
            <FormField
              id="toggle-priest-term-end"
              label="Term Ended (e.g. 2026 or June 2026)"
              optionalLabel="Optional"
            >
              <Input
                id="toggle-priest-term-end"
                type="text"
                uiSize="sm"
                maxLength={32}
                placeholder="Leave blank if open-ended"
                value={toggleTermEnd}
                onChange={(e) => setToggleTermEnd(e.target.value)}
              />
            </FormField>
          )}
      </ConfirmDialog>
    </div>
  );
}
