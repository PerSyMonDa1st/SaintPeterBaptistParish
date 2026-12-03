"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
import {
  formatTstzRangePht,
  phtDateTimeToIso,
  todayPhtDateString,
  tstzRangeToPhtInputs,
} from "@/lib/time-slots";

interface VenueOption {
  id: string;
  name: string;
  capacity: number | null;
}

interface CelebrantOption {
  id: string;
  fullName: string;
  role: string;
}

interface SacReq {
  id: string;
  trackingCode: string;
  requestKind: string;
  sacramentType: string;
  status: string;
  applicantName: string;
  applicantEmail: string | null;
  applicantPhone: string;
  subjectDetails: Record<string, unknown>;
  preferredSlot: string | null;
  confirmedSlot: string | null;
  venueId: string | null;
  venueName: string | null;
  celebrantId: string | null;
  celebrantName: string | null;
  stipendCentavos: number;
  officialReceiptId: string | null;
  publicStatusNote: string | null;
  attachments: Array<{
    id: string;
    documentLabel: string;
    originalFilename: string;
  }>;
}

interface SacramentsCacheData {
  requests: SacReq[];
  venues: VenueOption[];
  celebrants: CelebrantOption[];
}

const SACRAMENTS_CACHE_KEY = "admin:sacraments";

export default function AdminSacramentsPage() {
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<SacramentsCacheData>(SACRAMENTS_CACHE_KEY);

  const [requests, setRequests] = useState<SacReq[]>(() => initialCached?.requests ?? []);
  const [venues, setVenues] = useState<VenueOption[]>(() => initialCached?.venues ?? []);
  const [celebrants, setCelebrants] = useState<CelebrantOption[]>(
    () => initialCached?.celebrants ?? []
  );
  const [rowSelections, setRowSelections] = useState<
    Record<string, { venueId: string; celebrantId: string }>
  >(() => {
    const init: Record<string, { venueId: string; celebrantId: string }> = {};
    for (const r of initialCached?.requests ?? []) {
      init[r.id] = { venueId: r.venueId ?? "", celebrantId: r.celebrantId ?? "" };
    }
    return init;
  });

  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [walkInError, setWalkInError] = useState<string | null>(null);
  const [walkInNotice, setWalkInNotice] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  // Walk-in creation form
  const [requestKind, setRequestKind] = useState<"BOOKING" | "CERTIFICATE_COPY">("BOOKING");
  const [sacramentType, setSacramentType] = useState("BAPTISM");
  const [applicantName, setApplicantName] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [walkinVenueId, setWalkinVenueId] = useState("");
  const [walkinCelebrantId, setWalkinCelebrantId] = useState("");
  const [stipendPhp, setStipendPhp] = useState("0");
  const [approveImmediately, setApproveImmediately] = useState(false);
  const [walkinDate, setWalkinDate] = useState(() => todayPhtDateString());
  const [walkinStart, setWalkinStart] = useState("10:00");
  const [walkinEnd, setWalkinEnd] = useState("11:00");
  const [creating, setCreating] = useState(false);

  // Approve modal state
  const [approvingReq, setApprovingReq] = useState<SacReq | null>(null);
  const [approveDate, setApproveDate] = useState(() => todayPhtDateString());
  const [approveStart, setApproveStart] = useState("10:00");
  const [approveEnd, setApproveEnd] = useState("11:00");
  const [approveVenueId, setApproveVenueId] = useState("");
  const [approveCelebrantId, setApproveCelebrantId] = useState("");
  const [approveNote, setApproveNote] = useState("");
  const [approveBusy, setApproveBusy] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);

  // Missing Docs / Decline note modal state
  const [noteTarget, setNoteTarget] = useState<{
    req: SacReq;
    status: "MISSING_REQUIREMENTS" | "DECLINED";
  } | null>(null);
  const [statusNoteText, setStatusNoteText] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // Complete / Delete ConfirmDialog state
  const [confirmAction, setConfirmAction] = useState<{
    kind: "COMPLETE" | "DELETE";
    req: SacReq;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (getCached<SacramentsCacheData>(SACRAMENTS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/sacraments/requests");
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setQueueError(errJson.error ?? "Failed to load sacramental requests");
        return;
      }
      const json = (await res.json()) as {
        requests: SacReq[];
        venues: VenueOption[];
        celebrants: CelebrantOption[];
      };
      const payload: SacramentsCacheData = {
        requests: json.requests,
        venues: json.venues ?? [],
        celebrants: json.celebrants ?? [],
      };
      setCached(SACRAMENTS_CACHE_KEY, payload);
      setRequests(payload.requests);
      setVenues(payload.venues);
      setCelebrants(payload.celebrants);
      setRowSelections((prev) => {
        const next: Record<string, { venueId: string; celebrantId: string }> = {};
        for (const r of payload.requests) {
          next[r.id] = {
            venueId: r.venueId ?? prev[r.id]?.venueId ?? "",
            celebrantId: r.celebrantId ?? prev[r.id]?.celebrantId ?? "",
          };
        }
        return next;
      });
    } catch {
      setQueueError("Network error while loading sacramental requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!approvingReq && !noteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (approvingReq && !approveBusy) setApprovingReq(null);
        if (noteTarget && !noteBusy) setNoteTarget(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [approvingReq, approveBusy, noteTarget, noteBusy]);

  async function handleCreateWalkIn(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setWalkInError(null);
    setWalkInNotice(null);

    const stipendNum = Number(stipendPhp || "0");
    if (Number.isNaN(stipendNum) || stipendNum < 0) {
      setWalkInError("Stipend amount must be a valid non-negative number.");
      return;
    }

    let slotStartIso: string | null = null;
    let slotEndIso: string | null = null;
    if (approveImmediately && requestKind === "BOOKING") {
      slotStartIso = phtDateTimeToIso(walkinDate, walkinStart);
      slotEndIso = phtDateTimeToIso(walkinDate, walkinEnd);
      if (!slotStartIso || !slotEndIso) {
        setWalkInError("Enter a valid PHT date and start/end time.");
        return;
      }
      if (new Date(slotEndIso) <= new Date(slotStartIso)) {
        setWalkInError("Slot end time must be after start time.");
        return;
      }
    }

    setCreating(true);
    try {
      const res = await fetch("/api/admin/sacraments/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestKind,
          sacramentType,
          applicantName,
          applicantPhone,
          applicantEmail: applicantEmail.trim() || null,
          subjectDetails: { candidateName: subjectName.trim() },
          approveImmediately,
          venueId: walkinVenueId || null,
          celebrantId: walkinCelebrantId || null,
          slotStartIso,
          slotEndIso,
          stipendCentavos: Math.round(stipendNum * 100),
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        request?: { trackingCode: string; status: string };
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to create sacramental request";
        setWalkInError(msg);
        toast.error(msg);
        return;
      }

      setApplicantName("");
      setApplicantPhone("");
      setApplicantEmail("");
      setSubjectName("");
      setStipendPhp("0");
      setApproveImmediately(false);
      const msg = `Walk-in request ${data.request?.trackingCode ?? ""} created (${data.request?.status ?? "PENDING_APPROVAL"}).`;
      setWalkInNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while creating sacramental request.";
      setWalkInError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  }

  function openApproveModal(r: SacReq) {
    const slotInputs = tstzRangeToPhtInputs(
      r.confirmedSlot ?? r.preferredSlot,
      todayPhtDateString()
    );
    const sel = rowSelections[r.id];
    setApproveDate(slotInputs.date);
    setApproveStart(slotInputs.startTime);
    setApproveEnd(slotInputs.endTime);
    setApproveVenueId(sel?.venueId || r.venueId || "");
    setApproveCelebrantId(sel?.celebrantId || r.celebrantId || "");
    setApproveNote(
      r.requestKind === "BOOKING"
        ? `Confirmed for ${slotInputs.date} ${slotInputs.startTime}–${slotInputs.endTime} PHT.`
        : "Approved at parish office."
    );
    setApproveError(null);
    setApprovingReq(r);
  }

  async function submitApprove(e: React.FormEvent) {
    e.preventDefault();
    if (!approvingReq || approveBusy) return;
    setApproveError(null);

    const payload: Record<string, unknown> = {
      status: "APPROVED",
      venueId: approveVenueId || null,
      celebrantId: approveCelebrantId || null,
      publicStatusNote: approveNote.trim() || null,
    };

    if (approvingReq.requestKind === "BOOKING") {
      const startIso = phtDateTimeToIso(approveDate, approveStart);
      const endIso = phtDateTimeToIso(approveDate, approveEnd);
      if (!startIso || !endIso) {
        setApproveError("Enter a valid PHT date and start/end time.");
        return;
      }
      if (new Date(endIso) <= new Date(startIso)) {
        setApproveError("End time must be strictly after start time.");
        return;
      }
      payload.slotStartIso = startIso;
      payload.slotEndIso = endIso;
      if (!approveNote.trim()) {
        payload.publicStatusNote = `Confirmed for ${approveDate} ${approveStart}–${approveEnd} PHT.`;
      }
    }

    setApproveBusy(true);
    try {
      const res = await fetch(`/api/admin/sacraments/requests/${approvingReq.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setApproveError(data.error ?? "Failed to approve sacramental request");
        return;
      }
      const approvedCode = approvingReq.trackingCode;
      setApprovingReq(null);
      setQueueError(null);
      const msg = `Sacramental request ${approvedCode} approved.`;
      setQueueNotice(msg);
      toast.success(msg);
      await load();
    } finally {
      setApproveBusy(false);
    }
  }

  function openNoteModal(req: SacReq, status: "MISSING_REQUIREMENTS" | "DECLINED") {
    setStatusNoteText(
      status === "MISSING_REQUIREMENTS"
        ? "Please submit the remaining required canonical documents at the parish office."
        : "Declined by parish office."
    );
    setNoteError(null);
    setNoteTarget({ req, status });
  }

  async function submitNoteStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!noteTarget || noteBusy) return;
    setNoteError(null);

    const trimmed = statusNoteText.trim();
    if (trimmed.length < 3) {
      setNoteError("Please enter a short status note (at least 3 characters).");
      return;
    }

    setNoteBusy(true);
    try {
      const res = await fetch(`/api/admin/sacraments/requests/${noteTarget.req.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: noteTarget.status,
          publicStatusNote: trimmed,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setNoteError(data.error ?? "Failed to update request status");
        return;
      }
      const code = noteTarget.req.trackingCode;
      const nextStatus = noteTarget.status;
      setNoteTarget(null);
      setQueueError(null);
      const msg = `Request ${code} marked ${nextStatus === "MISSING_REQUIREMENTS" ? "Missing Requirements" : "Declined"}.`;
      setQueueNotice(msg);
      toast.success(msg);
      await load();
    } finally {
      setNoteBusy(false);
    }
  }

  async function executeConfirmAction() {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      const isComplete = confirmAction.kind === "COMPLETE";
      const res = await fetch(`/api/admin/sacraments/requests/${confirmAction.req.id}`, {
        method: isComplete ? "PATCH" : "DELETE",
        headers: isComplete ? { "Content-Type": "application/json" } : undefined,
        body: isComplete
          ? JSON.stringify({
              status: "COMPLETED",
              publicStatusNote: "Sacrament celebrated and recorded.",
            })
          : undefined,
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Action failed";
        setConfirmError(msg);
        toast.error(msg);
        return;
      }
      const code = confirmAction.req.trackingCode;
      setConfirmAction(null);
      setQueueError(null);
      const msg = isComplete
        ? `Sacramental request ${code} marked completed.`
        : `Sacramental request ${code} deleted.`;
      setQueueNotice(msg);
      toast.success(msg);
      await load();
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <Card
        eyebrow="Parish Office"
        title="Walk-In Sacramental Request"
        subtitle="Record walk-in sacrament bookings or certificate copy requests and optionally lock confirmed slots immediately."
      >
        <form onSubmit={handleCreateWalkIn} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="walkin-kind" className="mb-1 block text-xs font-medium text-ink">
              Request Kind
            </label>
            <select
              id="walkin-kind"
              value={requestKind}
              onChange={(e) => setRequestKind(e.target.value as "BOOKING" | "CERTIFICATE_COPY")}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="BOOKING">Sacrament Booking</option>
              <option value="CERTIFICATE_COPY">Certificate Copy</option>
            </select>
          </div>
          <div>
            <label htmlFor="walkin-sacrament" className="mb-1 block text-xs font-medium text-ink">
              Sacrament Type
            </label>
            <select
              id="walkin-sacrament"
              value={sacramentType}
              onChange={(e) => setSacramentType(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="BAPTISM">BAPTISM</option>
              <option value="MARRIAGE">MARRIAGE</option>
              <option value="CONFIRMATION">CONFIRMATION</option>
              <option value="FUNERAL">FUNERAL</option>
              <option value="ANOINTING">ANOINTING</option>
            </select>
          </div>
          <div>
            <label htmlFor="walkin-applicant" className="mb-1 block text-xs font-medium text-ink">
              Applicant Full Name
            </label>
            <input
              id="walkin-applicant"
              type="text"
              required
              minLength={2}
              placeholder="Applicant Full Name"
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="walkin-phone" className="mb-1 block text-xs font-medium text-ink">
              Applicant Phone
            </label>
            <input
              id="walkin-phone"
              type="tel"
              required
              minLength={5}
              placeholder="+63 917 000 0000"
              value={applicantPhone}
              onChange={(e) => setApplicantPhone(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="walkin-email" className="mb-1 block text-xs font-medium text-ink">
              Applicant Email (optional)
            </label>
            <input
              id="walkin-email"
              type="email"
              placeholder="applicant@example.com"
              value={applicantEmail}
              onChange={(e) => setApplicantEmail(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="walkin-subject" className="mb-1 block text-xs font-medium text-ink">
              Candidate / Subject Name
            </label>
            <input
              id="walkin-subject"
              type="text"
              required
              minLength={2}
              placeholder="Candidate / Subject Name"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="walkin-venue" className="mb-1 block text-xs font-medium text-ink">
              Venue / Chapel
            </label>
            <select
              id="walkin-venue"
              value={walkinVenueId}
              onChange={(e) => setWalkinVenueId(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="">Unassigned venue</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="walkin-celebrant" className="mb-1 block text-xs font-medium text-ink">
              Celebrant Priest
            </label>
            <select
              id="walkin-celebrant"
              value={walkinCelebrantId}
              onChange={(e) => setWalkinCelebrantId(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="">Unassigned celebrant</option>
              {celebrants.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="walkin-stipend" className="mb-1 block text-xs font-medium text-ink">
              Stipend (PHP)
            </label>
            <input
              id="walkin-stipend"
              type="number"
              min="0"
              step="0.01"
              value={stipendPhp}
              onChange={(e) => setStipendPhp(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div className="flex items-end pb-2 sm:col-span-2 lg:col-span-2">
            <label htmlFor="walkin-approve-now" className="flex items-center gap-2 text-xs font-medium text-ink">
              <input
                id="walkin-approve-now"
                type="checkbox"
                checked={approveImmediately}
                onChange={(e) => setApproveImmediately(e.target.checked)}
                className="h-4 w-4 rounded border-chiseled"
              />
              Approve and lock schedule immediately
            </label>
          </div>
          {approveImmediately && requestKind === "BOOKING" && (
            <>
              <div>
                <label htmlFor="walkin-date" className="mb-1 block text-xs font-medium text-ink">
                  Confirmed Date (PHT)
                </label>
                <input
                  id="walkin-date"
                  type="date"
                  required
                  value={walkinDate}
                  onChange={(e) => setWalkinDate(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="walkin-start" className="mb-1 block text-xs font-medium text-ink">
                  Start Time (PHT)
                </label>
                <input
                  id="walkin-start"
                  type="time"
                  required
                  value={walkinStart}
                  onChange={(e) => setWalkinStart(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="walkin-end" className="mb-1 block text-xs font-medium text-ink">
                  End Time (PHT)
                </label>
                <input
                  id="walkin-end"
                  type="time"
                  required
                  value={walkinEnd}
                  onChange={(e) => setWalkinEnd(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
            </>
          )}
          <div className="flex items-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {creating ? (
                <>
                  <Spinner className="h-4 w-4" />
                  <span>Creating...</span>
                </>
              ) : (
                "Create Walk-In Request"
              )}
            </button>
          </div>
        </form>
        {walkInError && (
          <p role="alert" className="mt-4 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
            {walkInError}
          </p>
        )}
        {walkInNotice && (
          <p role="status" className="mt-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-sm text-olive">
            {walkInNotice}
          </p>
        )}
      </Card>

      <Card
        eyebrow="Pastoral Desk"
        title="Sacramental Request Queue"
        subtitle="Approve and lock slots (conflict-protected by PostgreSQL GiST), inspect encrypted requirements, or request missing documents."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {queueError && (
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
            {queueError}
          </p>
        )}
        {queueNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-sm text-olive">
            {queueNotice}
          </p>
        )}
        {loading ? (
          <SectionLoader label="Loading sacramental requests..." rows={4} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-3 pr-4 font-semibold">Tracking</th>
                <th className="py-3 pr-4 font-semibold">Sacrament</th>
                <th className="py-3 pr-4 font-semibold">Applicant</th>
                <th className="py-3 pr-4 font-semibold">Slot, Venue &amp; Celebrant</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                <th className="py-3 pr-4 font-semibold">Requirements</th>
                <th className="py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-stone">
                    No sacramental requests in queue.
                  </td>
                </tr>
              ) : (
                requests.map((r) => {
                  const isTerminal = r.status === "COMPLETED";
                  const canAssign =
                    r.status === "PENDING_APPROVAL" ||
                    r.status === "MISSING_REQUIREMENTS" ||
                    r.status === "APPROVED";
                  const sel = rowSelections[r.id] ?? {
                    venueId: r.venueId ?? "",
                    celebrantId: r.celebrantId ?? "",
                  };
                  const candidateName =
                    typeof r.subjectDetails?.candidateName === "string"
                      ? r.subjectDetails.candidateName
                      : null;

                  return (
                    <tr key={r.id} className="transition-colors hover:bg-limestone">
                      <td className="py-3 pr-4 font-mono text-ink">{r.trackingCode}</td>
                      <td className="py-3 pr-4 font-medium text-ink">
                        <div>
                          {r.sacramentType} ({r.requestKind})
                        </div>
                        {candidateName && (
                          <div className="text-[11px] font-normal text-muted-stone">
                            Subject: {candidateName}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-ink-secondary">
                        <div>{r.applicantName}</div>
                        <div className="text-[11px] text-muted-stone">{r.applicantPhone}</div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="text-ink">
                          {formatTstzRangePht(r.confirmedSlot ?? r.preferredSlot)}
                        </div>
                        {canAssign ? (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <select
                              name={`venue-${r.id}`}
                              aria-label={`Venue for ${r.trackingCode}`}
                              value={sel.venueId}
                              onChange={(e) =>
                                setRowSelections((prev) => ({
                                  ...prev,
                                  [r.id]: { ...sel, venueId: e.target.value },
                                }))
                              }
                              className="min-h-6 rounded-lg border border-chiseled bg-paper px-2 py-1 text-[11px] text-ink"
                            >
                              <option value="">Unassigned venue</option>
                              {venues.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name}
                                </option>
                              ))}
                            </select>
                            <select
                              name={`celebrant-${r.id}`}
                              aria-label={`Celebrant for ${r.trackingCode}`}
                              value={sel.celebrantId}
                              onChange={(e) =>
                                setRowSelections((prev) => ({
                                  ...prev,
                                  [r.id]: { ...sel, celebrantId: e.target.value },
                                }))
                              }
                              className="min-h-6 rounded-lg border border-chiseled bg-paper px-2 py-1 text-[11px] text-ink"
                            >
                              <option value="">Unassigned celebrant</option>
                              {celebrants.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.fullName}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[11px] text-muted-stone">
                            {r.venueName ?? "Unassigned venue"} · {r.celebrantName ?? "Unassigned celebrant"}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-2">
                          {r.attachments.length === 0 ? (
                            <span className="text-muted-stone">—</span>
                          ) : (
                            r.attachments.map((a) => (
                              <a
                                key={a.id}
                                href={`/api/admin/documents/${a.id}/download`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-6 items-center font-medium text-umber underline decoration-brass underline-offset-4"
                              >
                                {a.originalFilename}
                              </a>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="py-3">
                        {isTerminal ? (
                          <span className="text-xs font-medium text-muted-stone">Finalized</span>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {r.status !== "APPROVED" && (
                              <button
                                type="button"
                                onClick={() => openApproveModal(r)}
                                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                              >
                                Approve
                              </button>
                            )}
                            {r.status === "APPROVED" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmError(null);
                                  setConfirmAction({ kind: "COMPLETE", req: r });
                                }}
                                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                              >
                                Complete
                              </button>
                            )}
                            {(r.status === "PENDING_APPROVAL" || r.status === "MISSING_REQUIREMENTS") && (
                              <button
                                type="button"
                                onClick={() => openNoteModal(r, "MISSING_REQUIREMENTS")}
                                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-brass-deep px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                              >
                                Missing Docs
                              </button>
                            )}
                            {r.status !== "DECLINED" && r.status !== "CANCELLED" && (
                              <button
                                type="button"
                                onClick={() => openNoteModal(r, "DECLINED")}
                                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                              >
                                Decline
                              </button>
                            )}
                            {r.officialReceiptId === null && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmError(null);
                                  setConfirmAction({ kind: "DELETE", req: r });
                                }}
                                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep transition-colors hover:bg-crimson-wash"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        )}
      </Card>

      {approvingReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!approveBusy) setApprovingReq(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-sacrament-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="approve-sacrament-title" className="font-serif text-xl font-normal text-ink">
              Approve Sacramental Request ({approvingReq.trackingCode})
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              {approvingReq.sacramentType} · {approvingReq.applicantName}
            </p>
            <form onSubmit={submitApprove} className="mt-5 space-y-4 text-sm">
              {approvingReq.requestKind === "BOOKING" ? (
                <>
                  <div>
                    <label htmlFor="approve-date" className="mb-1 block text-xs font-medium text-ink">
                      Confirmed Date (PHT)
                    </label>
                    <input
                      id="approve-date"
                      type="date"
                      required
                      value={approveDate}
                      onChange={(e) => setApproveDate(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2.5"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="approve-start" className="mb-1 block text-xs font-medium text-ink">
                        Start Time (PHT)
                      </label>
                      <input
                        id="approve-start"
                        type="time"
                        required
                        value={approveStart}
                        onChange={(e) => setApproveStart(e.target.value)}
                        className="w-full rounded-xl border px-3.5 py-2.5"
                      />
                    </div>
                    <div>
                      <label htmlFor="approve-end" className="mb-1 block text-xs font-medium text-ink">
                        End Time (PHT)
                      </label>
                      <input
                        id="approve-end"
                        type="time"
                        required
                        value={approveEnd}
                        onChange={(e) => setApproveEnd(e.target.value)}
                        className="w-full rounded-xl border px-3.5 py-2.5"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <p className="rounded-xl border border-chiseled bg-limestone p-3 text-xs text-muted-stone">
                  Certificate copy request — no liturgical venue/time slot lock required.
                </p>
              )}

              <div>
                <label htmlFor="approve-venue" className="mb-1 block text-xs font-medium text-ink">
                  Venue / Chapel (GiST conflict lock)
                </label>
                <select
                  id="approve-venue"
                  value={approveVenueId}
                  onChange={(e) => setApproveVenueId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="">Unassigned venue</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="approve-celebrant" className="mb-1 block text-xs font-medium text-ink">
                  Celebrant Priest (GiST conflict lock)
                </label>
                <select
                  id="approve-celebrant"
                  value={approveCelebrantId}
                  onChange={(e) => setApproveCelebrantId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="">Unassigned celebrant</option>
                  {celebrants.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="approve-note" className="mb-1 block text-xs font-medium text-ink">
                  Public Status Note
                </label>
                <input
                  id="approve-note"
                  type="text"
                  maxLength={500}
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {approveError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {approveError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={approveBusy}
                  onClick={() => setApprovingReq(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={approveBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-olive px-4 py-2 text-xs font-semibold text-walnut-ink hover:opacity-90 disabled:opacity-60"
                >
                  {approveBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Approving...</span>
                    </>
                  ) : (
                    "Confirm Approval"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {noteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!noteBusy) setNoteTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sacrament-note-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="sacrament-note-title" className="font-serif text-xl font-normal text-ink">
              {noteTarget.status === "MISSING_REQUIREMENTS"
                ? `Request Missing Documents (${noteTarget.req.trackingCode})`
                : `Decline Sacramental Request (${noteTarget.req.trackingCode})`}
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              {noteTarget.status === "DECLINED"
                ? "Declining releases any confirmed slot lock and notifies the applicant."
                : "Notify the applicant which canonical documents are still needed."}
            </p>
            <form onSubmit={submitNoteStatus} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="sacrament-note-input" className="mb-1 block text-xs font-medium text-ink">
                  Reason / Public Status Note
                </label>
                <textarea
                  id="sacrament-note-input"
                  rows={3}
                  required
                  minLength={3}
                  maxLength={500}
                  value={statusNoteText}
                  onChange={(e) => setStatusNoteText(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {noteError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {noteError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={noteBusy}
                  onClick={() => setNoteTarget(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={noteBusy}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-walnut-ink disabled:opacity-60 ${
                    noteTarget.status === "DECLINED"
                      ? "bg-crimson hover:bg-crimson-deep"
                      : "bg-brass-deep hover:opacity-90"
                  }`}
                >
                  {noteBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>
                        {noteTarget.status === "DECLINED" ? "Processing..." : "Sending..."}
                      </span>
                    </>
                  ) : noteTarget.status === "DECLINED" ? (
                    "Confirm Decline"
                  ) : (
                    "Send Missing Docs Notice"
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
          confirmAction?.kind === "COMPLETE"
            ? "Mark Sacramental Request Completed"
            : "Delete Sacramental Request"
        }
        description={
          confirmAction?.kind === "COMPLETE"
            ? `Mark ${confirmAction.req.trackingCode} (${confirmAction.req.applicantName}) as COMPLETED? Completed records become final.`
            : `Permanently delete ${confirmAction?.req.trackingCode ?? ""} (${confirmAction?.req.applicantName ?? ""})? This releases any held schedule slot.`
        }
        confirmLabel={
          confirmAction?.kind === "COMPLETE" ? "Confirm Completion" : "Confirm Deletion"
        }
        tone={confirmAction?.kind === "COMPLETE" ? "primary" : "danger"}
        busy={confirmBusy}
        error={confirmError}
        onCancel={() => {
          if (!confirmBusy) setConfirmAction(null);
        }}
        onConfirm={executeConfirmAction}
      />
    </div>
  );
}
