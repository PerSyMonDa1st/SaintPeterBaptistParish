"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { ClergyRoleBadge } from "@/components/admin/staff-identity-badge";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import type { ClergyRole, PriestAssignmentStatus } from "@/db/schema/priests";
import { getCached, setCached } from "@/lib/client-cache";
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
  role: string;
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
  const router = useRouter();
  const toast = useToast();
  const editTitleId = useId();
  const initialCached = getCached<PriestsCacheData>(PRIESTS_CACHE_KEY);

  const [priests, setPriests] = useState<PriestRow[]>(() => initialCached?.priests ?? []);
  const [staffPriests, setStaffPriests] = useState<StaffPriestOption[]>(
    () => initialCached?.staffPriests ?? []
  );
  const [loading, setLoading] = useState(!initialCached);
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

  // ConfirmDialog state
  const [confirmState, setConfirmState] = useState<
    | { kind: "TOGGLE_STATUS"; priest: PriestRow }
    | { kind: "DELETE"; priest: PriestRow }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    if (getCached<PriestsCacheData>(PRIESTS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/priests");
      if (res.status === 401) {
        router.replace("/admin/login");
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
    } catch {
      setLoadError("Network error while loading parish priests directory.");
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
      if (e.key === "Escape" && !editBusy) {
        setEditing(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, editBusy]);

  const currentPriests = useMemo(
    () => priests.filter((p) => p.assignmentStatus === "CURRENT"),
    [priests]
  );
  const pastPriests = useMemo(
    () => priests.filter((p) => p.assignmentStatus === "PAST"),
    [priests]
  );

  async function createPriest(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setCreateError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/priests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          honorific: honorific.trim() || "Rev. Fr.",
          fullName,
          clergyRole,
          assignmentStatus,
          termStart,
          termEnd: termEnd.trim() || null,
          ordinationYear: ordinationYear.trim() ? Number(ordinationYear) : null,
          portraitUrl: portraitUrl.trim() || null,
          motto: motto.trim() || null,
          bio: bio.trim() || null,
          sortOrder: Number(sortOrder) || 0,
          staffUserId: staffUserId || null,
        }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to record priest assignment.";
        setCreateError(msg);
        toast.error(msg);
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
      const msg = "Priest assignment saved and published.";
      setListNotice(msg);
      toast.success(msg);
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
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || editBusy) return;
    setEditBusy(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/admin/priests/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          honorific: editHonorific.trim() || "Rev. Fr.",
          fullName: editFullName,
          clergyRole: editClergyRole,
          assignmentStatus: editStatus,
          termStart: editTermStart,
          termEnd: editTermEnd.trim() || null,
          ordinationYear: editOrdinationYear.trim() ? Number(editOrdinationYear) : null,
          portraitUrl: editPortraitUrl.trim() || null,
          motto: editMotto.trim() || null,
          bio: editBio.trim() || null,
          sortOrder: Number(editSortOrder) || 0,
          staffUserId: editStaffUserId || null,
        }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(data.error ?? "Failed to update priest record.");
        return;
      }
      setEditing(null);
      const msg = "Priest assignment updated.";
      setListNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      setEditError("Network error while updating priest record.");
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
        res = await fetch(`/api/admin/priests/${confirmState.priest.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignmentStatus: nextStatus }),
        });
        msg =
          nextStatus === "PAST"
            ? `Moved ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific)} to Past Assigned Priests.`
            : `Restored ${formatStaffDisplayName(confirmState.priest.fullName, confirmState.priest.honorific)} to Currently Assigned Clergy.`;
      }

      if (res.status === 401) {
        router.replace("/admin/login");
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
      setListNotice(msg);
      toast.success(msg);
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
          {p.portraitUrl ? (
            <img
              src={p.portraitUrl}
              alt={displayName}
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
        <form onSubmit={createPriest} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="priest-honorific" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Clergy Honorific
            </label>
            <select
              id="priest-honorific"
              value={honorific}
              onChange={(e) => setHonorific(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              {CLERGY_HONORIFIC_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="priest-fullname" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Full Name
            </label>
            <input
              id="priest-fullname"
              type="text"
              required
              minLength={2}
              placeholder="e.g. Emmanuel G. Mojica"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div>
            <label htmlFor="priest-role" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Pastoral Assignment
            </label>
            <select
              id="priest-role"
              value={clergyRole}
              onChange={(e) => setClergyRole(e.target.value as ClergyRole)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              {CLERGY_ROLES.map((r) => (
                <option key={r} value={r}>
                  {CLERGY_ROLE_META[r].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="priest-status" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Assignment Status
            </label>
            <select
              id="priest-status"
              value={assignmentStatus}
              onChange={(e) => setAssignmentStatus(e.target.value as PriestAssignmentStatus)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="CURRENT">Currently Assigned</option>
              <option value="PAST">Past Assigned</option>
            </select>
          </div>

          <div>
            <label htmlFor="priest-term-start" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Term Start (Year or Date)
            </label>
            <input
              id="priest-term-start"
              type="text"
              required
              minLength={2}
              placeholder="e.g. 2021 or Aug 1996"
              value={termStart}
              onChange={(e) => setTermStart(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div>
            <label htmlFor="priest-term-end" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Term End (blank if present)
            </label>
            <input
              id="priest-term-end"
              type="text"
              placeholder="e.g. 2024 or Present"
              value={termEnd}
              onChange={(e) => setTermEnd(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div>
            <label htmlFor="priest-ordination" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Ordination Year (optional)
            </label>
            <input
              id="priest-ordination"
              type="number"
              min={1940}
              max={2100}
              placeholder="e.g. 2005"
              value={ordinationYear}
              onChange={(e) => setOrdinationYear(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="priest-portrait" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Portrait Image URL (optional)
            </label>
            <input
              id="priest-portrait"
              type="text"
              placeholder="/images/... or https://..."
              value={portraitUrl}
              onChange={(e) => setPortraitUrl(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div>
            <label htmlFor="priest-sort-order" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Display Order
            </label>
            <input
              id="priest-sort-order"
              type="number"
              min={0}
              max={9999}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div>
            <label htmlFor="priest-staff-link" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Linked Staff Account (optional)
            </label>
            <select
              id="priest-staff-link"
              value={staffUserId}
              onChange={(e) => setStaffUserId(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="">None</option>
              {staffPriests.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {formatStaffDisplayName(sp.fullName, sp.honorific, "PARISH_PRIEST")}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="priest-motto" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Pastoral Motto / Scripture Quote (optional)
            </label>
            <input
              id="priest-motto"
              type="text"
              maxLength={200}
              placeholder="e.g. Peace and Good (Pax et Bonum)"
              value={motto}
              onChange={(e) => setMotto(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="priest-bio" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Biography / Assignment Notes (optional)
            </label>
            <textarea
              id="priest-bio"
              rows={2}
              maxLength={2500}
              placeholder="Short pastoral profile, parish milestones, or ministry focus..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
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
          <p role="alert" className="mt-3 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {createError}
          </p>
        )}
      </Card>

      {loadError && (
        <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
          {loadError}
        </p>
      )}
      {listNotice && (
        <p role="status" className="rounded-xl border border-olive/25 bg-olive-wash p-3 text-xs font-medium text-olive">
          {listNotice}
        </p>
      )}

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

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editBusy) setEditing(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={editTitleId}
            className="w-full max-w-2xl rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={editTitleId} className="font-serif text-xl font-normal text-ink">
              Edit Priest Assignment
            </h2>
            <p className="mt-1 text-xs text-muted-stone">
              Update honorific, term dates, role, portrait, or biography shown on the public /priests page.
            </p>

            <form onSubmit={submitEdit} className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <label htmlFor="edit-priest-honorific" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Clergy Honorific
                </label>
                <select
                  id="edit-priest-honorific"
                  value={editHonorific}
                  onChange={(e) => setEditHonorific(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  {CLERGY_HONORIFIC_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-priest-fullname" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Full Name
                </label>
                <input
                  id="edit-priest-fullname"
                  type="text"
                  required
                  minLength={2}
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="edit-priest-role" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Pastoral Assignment
                </label>
                <select
                  id="edit-priest-role"
                  value={editClergyRole}
                  onChange={(e) => setEditClergyRole(e.target.value as ClergyRole)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  {CLERGY_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {CLERGY_ROLE_META[r].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-priest-status" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Assignment Status
                </label>
                <select
                  id="edit-priest-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as PriestAssignmentStatus)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="CURRENT">Currently Assigned</option>
                  <option value="PAST">Past Assigned</option>
                </select>
              </div>

              <div>
                <label htmlFor="edit-priest-term-start" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Term Start
                </label>
                <input
                  id="edit-priest-term-start"
                  type="text"
                  required
                  value={editTermStart}
                  onChange={(e) => setEditTermStart(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="edit-priest-term-end" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Term End (optional)
                </label>
                <input
                  id="edit-priest-term-end"
                  type="text"
                  value={editTermEnd}
                  onChange={(e) => setEditTermEnd(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="edit-priest-ordination" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Ordination Year
                </label>
                <input
                  id="edit-priest-ordination"
                  type="number"
                  min={1940}
                  max={2100}
                  value={editOrdinationYear}
                  onChange={(e) => setEditOrdinationYear(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="edit-priest-sort" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Display Order
                </label>
                <input
                  id="edit-priest-sort"
                  type="number"
                  min={0}
                  max={9999}
                  value={editSortOrder}
                  onChange={(e) => setEditSortOrder(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="edit-priest-portrait" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Portrait Image URL
                </label>
                <input
                  id="edit-priest-portrait"
                  type="text"
                  placeholder="/images/... or https://..."
                  value={editPortraitUrl}
                  onChange={(e) => setEditPortraitUrl(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div>
                <label htmlFor="edit-priest-staff" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Linked Staff Account
                </label>
                <select
                  id="edit-priest-staff"
                  value={editStaffUserId}
                  onChange={(e) => setEditStaffUserId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="">None</option>
                  {staffPriests.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {formatStaffDisplayName(sp.fullName, sp.honorific, "PARISH_PRIEST")}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="edit-priest-motto" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Pastoral Motto
                </label>
                <input
                  id="edit-priest-motto"
                  type="text"
                  maxLength={200}
                  value={editMotto}
                  onChange={(e) => setEditMotto(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="edit-priest-bio" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Biography / Assignment Notes
                </label>
                <textarea
                  id="edit-priest-bio"
                  rows={3}
                  maxLength={2500}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              {editError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep sm:col-span-2">
                  {editError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
                <button
                  type="button"
                  disabled={editBusy}
                  onClick={() => setEditing(null)}
                  className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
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
          </div>
        </div>
      )}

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
            setConfirmState(null);
          }
        }}
      />
    </div>
  );
}
