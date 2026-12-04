"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  CheckboxCard,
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
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import { formatPhp } from "@/lib/finance/centavos";
import {
  FieldErrors,
  focusFirstInvalidField,
  isValidEmail,
  isValidFlexiblePhone,
  isValidIsoDate,
  isValidTimeHhMm,
  omitFieldError,
  parseApiFormError,
  parseNonNegativeCentavos,
} from "@/lib/form-validation";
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

function formatSubjectDetailsEntries(details: Record<string, unknown>): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(details ?? {})) {
    if (v === null || v === undefined || v === "") continue;
    const str = typeof v === "string" ? v.trim() : JSON.stringify(v);
    if (!str) continue;
    out.push([k, str]);
  }
  return out;
}

const SACRAMENTS_CACHE_KEY = "admin:sacraments";

export default function AdminSacramentsPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canManage = sessionUser ? hasCapability(sessionUser.role, "sacraments:manage") : false;
  const canViewDocs = sessionUser
    ? hasCapability(sessionUser.role, "sacraments:confidential_docs")
    : false;
  const initialCached = canManage ? getCached<SacramentsCacheData>(SACRAMENTS_CACHE_KEY) : undefined;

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

  const [loading, setLoading] = useState(canManage && !initialCached);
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
  const [walkInFieldErrors, setWalkInFieldErrors] = useState<
    FieldErrors<
      | "applicantName"
      | "applicantPhone"
      | "applicantEmail"
      | "subjectName"
      | "stipend"
      | "venueId"
      | "celebrantId"
      | "date"
      | "startTime"
      | "endTime"
    >
  >({});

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
  const [approveFieldErrors, setApproveFieldErrors] = useState<
    FieldErrors<"date" | "startTime" | "endTime" | "venueId" | "celebrantId" | "note">
  >({});

  // Missing Docs / Decline note modal state
  const [noteTarget, setNoteTarget] = useState<{
    req: SacReq;
    status: "MISSING_REQUIREMENTS" | "DECLINED";
  } | null>(null);
  const [statusNoteText, setStatusNoteText] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteFieldErrors, setNoteFieldErrors] = useState<FieldErrors<"note">>({});

  // Complete / Delete ConfirmDialog state
  const [confirmAction, setConfirmAction] = useState<{
    kind: "COMPLETE" | "DELETE";
    req: SacReq;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setQueueError(null);
    if (getCached<SacramentsCacheData>(SACRAMENTS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/sacraments/requests");
      if (res.status === 401) {
        redirectToAdminLogin();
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
  }, [canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateWalkIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (creating) return;
    setWalkInError(null);
    setWalkInNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      | "applicantName"
      | "applicantPhone"
      | "applicantEmail"
      | "subjectName"
      | "stipend"
      | "venueId"
      | "celebrantId"
      | "date"
      | "startTime"
      | "endTime"
    > = {};

    const trimmedApplicant = applicantName.trim();
    const trimmedPhone = applicantPhone.trim();
    const trimmedEmail = applicantEmail.trim();
    const trimmedSubject = subjectName.trim();

    if (trimmedApplicant.length < 2 || trimmedApplicant.length > 120) {
      errors.applicantName = "Applicant full name must be 2 to 120 characters.";
    }
    if (!isValidFlexiblePhone(trimmedPhone)) {
      errors.applicantPhone = "Enter a valid phone number (at least 5 digits).";
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      errors.applicantEmail = "Enter a valid email address.";
    }
    if (trimmedSubject.length < 2 || trimmedSubject.length > 120) {
      errors.subjectName = "Candidate or subject name must be 2 to 120 characters.";
    }

    const stipendCentavos = parseNonNegativeCentavos(stipendPhp || "0");
    if (stipendCentavos === null) {
      errors.stipend = "Stipend amount must be a valid non-negative PHP value.";
    }

    let slotStartIso: string | null = null;
    let slotEndIso: string | null = null;
    if (approveImmediately && requestKind === "BOOKING") {
      if (!isValidIsoDate(walkinDate)) {
        errors.date = "Enter a valid confirmed PHT date.";
      }
      if (!isValidTimeHhMm(walkinStart)) {
        errors.startTime = "Enter a valid start time.";
      }
      if (!isValidTimeHhMm(walkinEnd)) {
        errors.endTime = "Enter a valid end time.";
      }
      slotStartIso = phtDateTimeToIso(walkinDate, walkinStart);
      slotEndIso = phtDateTimeToIso(walkinDate, walkinEnd);
      if (slotStartIso && slotEndIso && new Date(slotEndIso) <= new Date(slotStartIso)) {
        errors.endTime = "Slot end time must be after start time.";
      } else if ((!slotStartIso || !slotEndIso) && !errors.date && !errors.startTime && !errors.endTime) {
        errors.date = "Enter a valid PHT date and start/end time.";
      }
      if (!walkinVenueId && !walkinCelebrantId) {
        errors.venueId = "Assign at least a venue or a celebrant before approving immediately.";
      }
    }

    if (Object.keys(errors).length > 0 || stipendCentavos === null) {
      setWalkInFieldErrors(errors);
      setWalkInError(
        errors.endTime ??
          errors.venueId ??
          "Please review the highlighted sacramental request fields."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setWalkInFieldErrors({});
    setCreating(true);
    try {
      const res = await fetch("/api/admin/sacraments/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestKind,
          sacramentType,
          applicantName: trimmedApplicant,
          applicantPhone: trimmedPhone,
          applicantEmail: trimmedEmail || null,
          subjectDetails: { candidateName: trimmedSubject },
          approveImmediately,
          venueId: requestKind === "BOOKING" ? walkinVenueId || null : null,
          celebrantId: requestKind === "BOOKING" ? walkinCelebrantId || null : null,
          slotStartIso,
          slotEndIso,
          stipendCentavos,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
        request?: { trackingCode: string; status: string };
      };
      if (!res.ok) {
        const parsed = parseApiFormError<
          | "applicantName"
          | "applicantPhone"
          | "applicantEmail"
          | "subjectName"
          | "stipend"
          | "venueId"
          | "celebrantId"
          | "date"
          | "startTime"
          | "endTime"
        >(data, {
          fallback: "Failed to create sacramental request",
          fieldMap: {
            applicantName: "applicantName",
            applicantPhone: "applicantPhone",
            applicantEmail: "applicantEmail",
            stipendCentavos: "stipend",
            venueId: "venueId",
            celebrantId: "celebrantId",
            slotStartIso: "date",
            slotEndIso: "endTime",
          },
        });
        setWalkInFieldErrors(parsed.fieldErrors);
        setWalkInError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }

      setApplicantName("");
      setApplicantPhone("");
      setApplicantEmail("");
      setSubjectName("");
      setStipendPhp("0");
      setApproveImmediately(false);
      setWalkInFieldErrors({});
      const msg = `Walk-in request ${data.request?.trackingCode ?? ""} created (${data.request?.status ?? "PENDING_APPROVAL"}).`;
      setWalkInNotice(msg);
      toast.success(msg);
      invalidateCache("admin:audit");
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
    setApproveVenueId(r.requestKind === "BOOKING" ? (sel?.venueId || r.venueId || "") : "");
    setApproveCelebrantId(
      r.requestKind === "BOOKING" ? (sel?.celebrantId || r.celebrantId || "") : ""
    );
    setApproveNote(
      r.requestKind === "BOOKING"
        ? `Confirmed for ${slotInputs.date} ${slotInputs.startTime}–${slotInputs.endTime} PHT.`
        : "Approved at parish office."
    );
    setApproveError(null);
    setApproveFieldErrors({});
    setApprovingReq(r);
  }

  async function submitApprove(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!approvingReq || approveBusy) return;
    setApproveError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"date" | "startTime" | "endTime" | "venueId" | "celebrantId" | "note"> =
      {};
    const trimmedNote = approveNote.trim();
    if (trimmedNote.length > 500) {
      errors.note = "Public status note cannot exceed 500 characters.";
    }

    const isBooking = approvingReq.requestKind === "BOOKING";
    const payload: Record<string, unknown> = {
      status: "APPROVED",
      venueId: isBooking ? approveVenueId || null : null,
      celebrantId: isBooking ? approveCelebrantId || null : null,
      publicStatusNote: trimmedNote || null,
    };

    if (isBooking) {
      if (!isValidIsoDate(approveDate)) {
        errors.date = "Enter a valid confirmed PHT date.";
      }
      if (!isValidTimeHhMm(approveStart)) {
        errors.startTime = "Enter a valid start time.";
      }
      if (!isValidTimeHhMm(approveEnd)) {
        errors.endTime = "Enter a valid end time.";
      }
      const startIso = phtDateTimeToIso(approveDate, approveStart);
      const endIso = phtDateTimeToIso(approveDate, approveEnd);
      if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
        errors.endTime = "End time must be strictly after start time.";
      } else if ((!startIso || !endIso) && !errors.date && !errors.startTime && !errors.endTime) {
        errors.date = "Enter a valid PHT date and start/end time.";
      }
      if (!approveVenueId && !approveCelebrantId) {
        errors.venueId = "Assign at least a venue or a celebrant priest before approving.";
      }
      if (startIso && endIso) {
        payload.slotStartIso = startIso;
        payload.slotEndIso = endIso;
      }
      if (!trimmedNote) {
        payload.publicStatusNote = `Confirmed for ${approveDate} ${approveStart}–${approveEnd} PHT.`;
      }
    }

    if (Object.keys(errors).length > 0) {
      setApproveFieldErrors(errors);
      setApproveError(
        errors.endTime ?? errors.venueId ?? "Please review the highlighted approval fields."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setApproveFieldErrors({});
    setApproveBusy(true);
    try {
      const res = await fetch(`/api/admin/sacraments/requests/${approvingReq.id}`, {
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
          "date" | "startTime" | "endTime" | "venueId" | "celebrantId" | "note"
        >(data, {
          fallback: "Failed to approve sacramental request",
          fieldMap: {
            venueId: "venueId",
            celebrantId: "celebrantId",
            slotStartIso: "date",
            slotEndIso: "endTime",
            publicStatusNote: "note",
          },
        });
        setApproveFieldErrors(parsed.fieldErrors);
        setApproveError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      const approvedCode = approvingReq.trackingCode;
      setApprovingReq(null);
      setQueueError(null);
      const msg = `Sacramental request ${approvedCode} approved.`;
      setQueueNotice(msg);
      toast.success(msg);
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while approving sacramental request";
      setApproveError(msg);
      toast.error(msg);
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
    setNoteFieldErrors({});
    setNoteTarget({ req, status });
  }

  async function submitNoteStatus(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!noteTarget || noteBusy) return;
    setNoteError(null);

    const formEl = e.currentTarget;
    const trimmed = statusNoteText.trim();
    if (trimmed.length < 3 || trimmed.length > 500) {
      setNoteFieldErrors({
        note: "Please enter a short status note (3 to 500 characters).",
      });
      setNoteError("Please enter a short status note (3 to 500 characters).");
      focusFirstInvalidField(formEl);
      return;
    }

    setNoteFieldErrors({});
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
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"note">(data, {
          fallback: "Failed to update request status",
          fieldMap: { publicStatusNote: "note" },
        });
        setNoteFieldErrors(parsed.fieldErrors);
        setNoteError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      const code = noteTarget.req.trackingCode;
      const nextStatus = noteTarget.status;
      setNoteTarget(null);
      setQueueError(null);
      const msg = `Request ${code} marked ${nextStatus === "MISSING_REQUIREMENTS" ? "Missing Requirements" : "Declined"}.`;
      setQueueNotice(msg);
      toast.success(msg);
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while updating request status";
      setNoteError(msg);
      toast.error(msg);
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
        redirectToAdminLogin();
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
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while executing sacramental action";
      setConfirmError(msg);
      toast.error(msg);
    } finally {
      setConfirmBusy(false);
    }
  }

  if (!canManage) {
    return (
      <AccessRestrictedCard message="You do not have permission to manage sacramental bookings or certificate requests." />
    );
  }

  return (
    <div className="space-y-8">
      <Card
        eyebrow="Parish Office"
        title="Walk-In Sacramental Request"
        subtitle="Record walk-in sacrament bookings or certificate copy requests and optionally lock confirmed slots immediately."
      >
        <form noValidate onSubmit={handleCreateWalkIn} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="walkin-kind" label="Request Kind">
            <Select
              id="walkin-kind"
              value={requestKind}
              onChange={(e) => {
                const nextKind = e.target.value as "BOOKING" | "CERTIFICATE_COPY";
                setRequestKind(nextKind);
                if (nextKind === "CERTIFICATE_COPY") {
                  if (sacramentType === "ANOINTING") setSacramentType("BAPTISM");
                  setWalkinVenueId("");
                  setWalkinCelebrantId("");
                  setWalkInFieldErrors((prev) =>
                    omitFieldError(prev, "venueId", "celebrantId", "date", "startTime", "endTime")
                  );
                }
              }}
            >
              <option value="BOOKING">Sacrament Booking</option>
              <option value="CERTIFICATE_COPY">Certificate Copy</option>
            </Select>
          </FormField>
          <FormField id="walkin-sacrament" label="Sacrament Type">
            <Select
              id="walkin-sacrament"
              value={sacramentType}
              onChange={(e) => setSacramentType(e.target.value)}
            >
              <option value="BAPTISM">Baptism</option>
              <option value="MARRIAGE">Marriage</option>
              <option value="CONFIRMATION">Confirmation</option>
              <option value="FUNERAL">Funeral</option>
              {requestKind !== "CERTIFICATE_COPY" && (
                <option value="ANOINTING">Anointing of the Sick</option>
              )}
            </Select>
          </FormField>
          <FormField
            id="walkin-applicant"
            label="Applicant Full Name"
            required
            error={walkInFieldErrors.applicantName}
          >
            <Input
              id="walkin-applicant"
              type="text"
              required
              minLength={2}
              maxLength={120}
              placeholder="Applicant Full Name"
              invalid={Boolean(walkInFieldErrors.applicantName)}
              aria-describedby={getFieldDescribedBy(
                "walkin-applicant",
                walkInFieldErrors.applicantName
              )}
              value={applicantName}
              onChange={(e) => {
                setApplicantName(e.target.value);
                setWalkInFieldErrors((prev) => omitFieldError(prev, "applicantName"));
              }}
            />
          </FormField>
          <FormField
            id="walkin-phone"
            label="Applicant Phone"
            required
            error={walkInFieldErrors.applicantPhone}
          >
            <Input
              id="walkin-phone"
              type="tel"
              required
              minLength={5}
              maxLength={40}
              placeholder="+63 917 000 0000"
              invalid={Boolean(walkInFieldErrors.applicantPhone)}
              aria-describedby={getFieldDescribedBy(
                "walkin-phone",
                walkInFieldErrors.applicantPhone
              )}
              value={applicantPhone}
              onChange={(e) => {
                setApplicantPhone(e.target.value);
                setWalkInFieldErrors((prev) => omitFieldError(prev, "applicantPhone"));
              }}
            />
          </FormField>
          <FormField
            id="walkin-email"
            label="Applicant Email"
            optionalLabel="Optional"
            error={walkInFieldErrors.applicantEmail}
          >
            <Input
              id="walkin-email"
              type="email"
              placeholder="applicant@example.com"
              invalid={Boolean(walkInFieldErrors.applicantEmail)}
              aria-describedby={getFieldDescribedBy(
                "walkin-email",
                walkInFieldErrors.applicantEmail
              )}
              value={applicantEmail}
              onChange={(e) => {
                setApplicantEmail(e.target.value);
                setWalkInFieldErrors((prev) => omitFieldError(prev, "applicantEmail"));
              }}
            />
          </FormField>
          <FormField
            id="walkin-subject"
            label="Candidate / Subject Name"
            required
            error={walkInFieldErrors.subjectName}
          >
            <Input
              id="walkin-subject"
              type="text"
              required
              minLength={2}
              maxLength={120}
              placeholder="Candidate / Subject Name"
              invalid={Boolean(walkInFieldErrors.subjectName)}
              aria-describedby={getFieldDescribedBy(
                "walkin-subject",
                walkInFieldErrors.subjectName
              )}
              value={subjectName}
              onChange={(e) => {
                setSubjectName(e.target.value);
                setWalkInFieldErrors((prev) => omitFieldError(prev, "subjectName"));
              }}
            />
          </FormField>
          {requestKind === "BOOKING" && (
            <>
              <FormField
                id="walkin-venue"
                label="Venue / Chapel"
                error={walkInFieldErrors.venueId}
              >
                <Select
                  id="walkin-venue"
                  invalid={Boolean(walkInFieldErrors.venueId)}
                  aria-describedby={getFieldDescribedBy(
                    "walkin-venue",
                    walkInFieldErrors.venueId
                  )}
                  value={walkinVenueId}
                  onChange={(e) => {
                    setWalkinVenueId(e.target.value);
                    setWalkInFieldErrors((prev) => omitFieldError(prev, "venueId", "celebrantId"));
                  }}
                >
                  <option value="">Unassigned venue</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField
                id="walkin-celebrant"
                label="Celebrant Priest"
                error={walkInFieldErrors.celebrantId}
              >
                <Select
                  id="walkin-celebrant"
                  invalid={Boolean(walkInFieldErrors.celebrantId)}
                  aria-describedby={getFieldDescribedBy(
                    "walkin-celebrant",
                    walkInFieldErrors.celebrantId
                  )}
                  value={walkinCelebrantId}
                  onChange={(e) => {
                    setWalkinCelebrantId(e.target.value);
                    setWalkInFieldErrors((prev) => omitFieldError(prev, "venueId", "celebrantId"));
                  }}
                >
                  <option value="">Unassigned celebrant</option>
                  {celebrants.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </Select>
              </FormField>
            </>
          )}
          <FormField id="walkin-stipend" label="Stipend (PHP)" error={walkInFieldErrors.stipend}>
            <Input
              id="walkin-stipend"
              type="number"
              min="0"
              step="0.01"
              leftAdornment="₱"
              hideNumberSpinners
              invalid={Boolean(walkInFieldErrors.stipend)}
              aria-describedby={getFieldDescribedBy("walkin-stipend", walkInFieldErrors.stipend)}
              value={stipendPhp}
              onChange={(e) => {
                setStipendPhp(e.target.value);
                setWalkInFieldErrors((prev) => omitFieldError(prev, "stipend"));
              }}
            />
          </FormField>
          <div className="flex items-end sm:col-span-2 lg:col-span-2">
            <CheckboxCard
              id="walkin-approve-now"
              label={
                requestKind === "BOOKING"
                  ? "Approve and lock schedule immediately"
                  : "Approve certificate request immediately"
              }
              checked={approveImmediately}
              onChange={(e) => {
                setApproveImmediately(e.target.checked);
                if (!e.target.checked) {
                  setWalkInFieldErrors((prev) =>
                    omitFieldError(prev, "venueId", "celebrantId", "date", "startTime", "endTime")
                  );
                }
              }}
            />
          </div>
          {approveImmediately && requestKind === "BOOKING" && (
            <>
              <FormField
                id="walkin-date"
                label="Confirmed Date (PHT)"
                required
                error={walkInFieldErrors.date}
              >
                <Input
                  id="walkin-date"
                  type="date"
                  required
                  invalid={Boolean(walkInFieldErrors.date)}
                  aria-describedby={getFieldDescribedBy("walkin-date", walkInFieldErrors.date)}
                  value={walkinDate}
                  onChange={(e) => {
                    setWalkinDate(e.target.value);
                    setWalkInFieldErrors((prev) => omitFieldError(prev, "date"));
                  }}
                />
              </FormField>
              <FormField
                id="walkin-start"
                label="Start Time (PHT)"
                required
                error={walkInFieldErrors.startTime}
              >
                <Input
                  id="walkin-start"
                  type="time"
                  required
                  invalid={Boolean(walkInFieldErrors.startTime)}
                  aria-describedby={getFieldDescribedBy("walkin-start", walkInFieldErrors.startTime)}
                  value={walkinStart}
                  onChange={(e) => {
                    setWalkinStart(e.target.value);
                    setWalkInFieldErrors((prev) => omitFieldError(prev, "startTime", "endTime"));
                  }}
                />
              </FormField>
              <FormField
                id="walkin-end"
                label="End Time (PHT)"
                required
                error={walkInFieldErrors.endTime}
              >
                <Input
                  id="walkin-end"
                  type="time"
                  required
                  invalid={Boolean(walkInFieldErrors.endTime)}
                  aria-describedby={getFieldDescribedBy("walkin-end", walkInFieldErrors.endTime)}
                  value={walkinEnd}
                  onChange={(e) => {
                    setWalkinEnd(e.target.value);
                    setWalkInFieldErrors((prev) => omitFieldError(prev, "endTime"));
                  }}
                />
              </FormField>
            </>
          )}
          <div className="flex justify-end sm:col-span-2 lg:col-span-4">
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
          <div className="mt-4">
            <FormAlert tone="error">{walkInError}</FormAlert>
          </div>
        )}
        {walkInNotice && (
          <div className="mt-4">
            <FormAlert tone="success">{walkInNotice}</FormAlert>
          </div>
        )}
      </Card>

      <Card
        eyebrow="Pastoral Desk"
        title="Sacramental Request Queue"
        subtitle="Approve and lock slots (conflict-protected by PostgreSQL GiST), inspect encrypted requirements, or request missing documents."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {queueError && (
          <div className="mb-4">
            <FormAlert tone="error">{queueError}</FormAlert>
          </div>
        )}
        {queueNotice && (
          <div className="mb-4">
            <FormAlert tone="success">{queueNotice}</FormAlert>
          </div>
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
                    r.status === "PENDING_APPROVAL" || r.status === "MISSING_REQUIREMENTS";
                  const sel = rowSelections[r.id] ?? {
                    venueId: r.venueId ?? "",
                    celebrantId: r.celebrantId ?? "",
                  };
                  const detailEntries = formatSubjectDetailsEntries(r.subjectDetails ?? {});

                  return (
                    <tr key={r.id} className="transition-colors hover:bg-limestone">
                      <td className="py-3 pr-4 font-mono text-ink">{r.trackingCode}</td>
                      <td className="py-3 pr-4 font-medium text-ink">
                        <div>
                          {r.sacramentType} ({r.requestKind})
                        </div>
                        {detailEntries.length > 0 && (
                          <div className="mt-0.5 space-y-0.5 text-[11px] font-normal text-muted-stone">
                            {detailEntries.map(([key, val]) => (
                              <div key={key}>
                                {key}: {val}
                              </div>
                            ))}
                          </div>
                        )}
                        {r.stipendCentavos > 0 && (
                          <div className="tabular-nums mt-0.5 text-[11px] font-normal text-olive">
                            Stipend: {formatPhp(r.stipendCentavos)}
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
                        {canAssign && r.requestKind === "BOOKING" ? (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <Select
                              uiSize="sm"
                              name={`venue-${r.id}`}
                              aria-label={`Venue for ${r.trackingCode}`}
                              value={sel.venueId}
                              onChange={(e) =>
                                setRowSelections((prev) => ({
                                  ...prev,
                                  [r.id]: { ...sel, venueId: e.target.value },
                                }))
                              }
                            >
                              <option value="">Unassigned venue</option>
                              {venues.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name}
                                </option>
                              ))}
                            </Select>
                            <Select
                              uiSize="sm"
                              name={`celebrant-${r.id}`}
                              aria-label={`Celebrant for ${r.trackingCode}`}
                              value={sel.celebrantId}
                              onChange={(e) =>
                                setRowSelections((prev) => ({
                                  ...prev,
                                  [r.id]: { ...sel, celebrantId: e.target.value },
                                }))
                              }
                            >
                              <option value="">Unassigned celebrant</option>
                              {celebrants.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.fullName}
                                </option>
                              ))}
                            </Select>
                          </div>
                        ) : r.requestKind !== "BOOKING" ? (
                          <div className="mt-0.5 text-[11px] text-muted-stone">
                            Office certificate copy (no venue/celebrant lock)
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
                          {r.attachments.length === 0 || !canViewDocs ? (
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
                              <>
                                <button
                                  type="button"
                                  onClick={() => openApproveModal(r)}
                                  className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                                >
                                  Edit Slot
                                </button>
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
                              </>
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

      <FormModal
        open={approvingReq !== null}
        title={
          approvingReq
            ? approvingReq.status === "APPROVED"
              ? `Update Approved Slot (${approvingReq.trackingCode})`
              : `Approve Sacramental Request (${approvingReq.trackingCode})`
            : "Approve Sacramental Request"
        }
        subtitle={
          approvingReq ? `${approvingReq.sacramentType} · ${approvingReq.applicantName}` : undefined
        }
        busy={approveBusy}
        size="md"
        onClose={() => setApprovingReq(null)}
      >
        <form noValidate onSubmit={submitApprove} className="space-y-4 text-sm">
          {approvingReq?.requestKind === "BOOKING" ? (
            <>
              <FormField
                id="approve-date"
                label="Confirmed Date (PHT)"
                required
                error={approveFieldErrors.date}
              >
                <Input
                  id="approve-date"
                  type="date"
                  required
                  invalid={Boolean(approveFieldErrors.date)}
                  aria-describedby={getFieldDescribedBy("approve-date", approveFieldErrors.date)}
                  value={approveDate}
                  onChange={(e) => {
                    setApproveDate(e.target.value);
                    setApproveFieldErrors((prev) => omitFieldError(prev, "date"));
                  }}
                />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id="approve-start"
                  label="Start Time (PHT)"
                  required
                  error={approveFieldErrors.startTime}
                >
                  <Input
                    id="approve-start"
                    type="time"
                    required
                    invalid={Boolean(approveFieldErrors.startTime)}
                    aria-describedby={getFieldDescribedBy(
                      "approve-start",
                      approveFieldErrors.startTime
                    )}
                    value={approveStart}
                    onChange={(e) => {
                      setApproveStart(e.target.value);
                      setApproveFieldErrors((prev) =>
                        omitFieldError(prev, "startTime", "endTime")
                      );
                    }}
                  />
                </FormField>
                <FormField
                  id="approve-end"
                  label="End Time (PHT)"
                  required
                  error={approveFieldErrors.endTime}
                >
                  <Input
                    id="approve-end"
                    type="time"
                    required
                    invalid={Boolean(approveFieldErrors.endTime)}
                    aria-describedby={getFieldDescribedBy("approve-end", approveFieldErrors.endTime)}
                    value={approveEnd}
                    onChange={(e) => {
                      setApproveEnd(e.target.value);
                      setApproveFieldErrors((prev) => omitFieldError(prev, "endTime"));
                    }}
                  />
                </FormField>
              </div>
              <FormField
                id="approve-venue"
                label="Venue / Chapel (GiST conflict lock)"
                error={approveFieldErrors.venueId}
              >
                <Select
                  id="approve-venue"
                  invalid={Boolean(approveFieldErrors.venueId)}
                  aria-describedby={getFieldDescribedBy(
                    "approve-venue",
                    approveFieldErrors.venueId
                  )}
                  value={approveVenueId}
                  onChange={(e) => {
                    setApproveVenueId(e.target.value);
                    setApproveFieldErrors((prev) => omitFieldError(prev, "venueId", "celebrantId"));
                  }}
                >
                  <option value="">Unassigned venue</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField
                id="approve-celebrant"
                label="Celebrant Priest (GiST conflict lock)"
                error={approveFieldErrors.celebrantId}
              >
                <Select
                  id="approve-celebrant"
                  invalid={Boolean(approveFieldErrors.celebrantId)}
                  aria-describedby={getFieldDescribedBy(
                    "approve-celebrant",
                    approveFieldErrors.celebrantId
                  )}
                  value={approveCelebrantId}
                  onChange={(e) => {
                    setApproveCelebrantId(e.target.value);
                    setApproveFieldErrors((prev) => omitFieldError(prev, "venueId", "celebrantId"));
                  }}
                >
                  <option value="">Unassigned celebrant</option>
                  {celebrants.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </Select>
              </FormField>
            </>
          ) : (
            <FormAlert tone="info">
              Certificate copy request — no liturgical venue/time slot lock required.
            </FormAlert>
          )}

          <FormField
            id="approve-note"
            label="Public Status Note"
            error={approveFieldErrors.note}
            charCount={{ current: approveNote.length, max: 500 }}
          >
            <Input
              id="approve-note"
              type="text"
              maxLength={500}
              invalid={Boolean(approveFieldErrors.note)}
              aria-describedby={getFieldDescribedBy("approve-note", approveFieldErrors.note)}
              value={approveNote}
              onChange={(e) => {
                setApproveNote(e.target.value);
                setApproveFieldErrors((prev) => omitFieldError(prev, "note"));
              }}
            />
          </FormField>

          {approveError && <FormAlert tone="error">{approveError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={approveBusy}
              onClick={() => setApprovingReq(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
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
      </FormModal>

      <FormModal
        open={noteTarget !== null}
        title={
          noteTarget
            ? noteTarget.status === "MISSING_REQUIREMENTS"
              ? `Request Missing Documents (${noteTarget.req.trackingCode})`
              : `Decline Sacramental Request (${noteTarget.req.trackingCode})`
            : "Update Sacramental Request"
        }
        subtitle={
          noteTarget?.status === "DECLINED"
            ? "Declining releases any confirmed slot lock and notifies the applicant."
            : "Notify the applicant which canonical documents are still needed."
        }
        busy={noteBusy}
        size="md"
        onClose={() => setNoteTarget(null)}
      >
        <form noValidate onSubmit={submitNoteStatus} className="space-y-4 text-sm">
          <FormField
            id="sacrament-note-input"
            label="Reason / Public Status Note"
            required
            error={noteFieldErrors.note}
            charCount={{ current: statusNoteText.length, max: 500 }}
          >
            <Textarea
              id="sacrament-note-input"
              rows={3}
              required
              minLength={3}
              maxLength={500}
              invalid={Boolean(noteFieldErrors.note)}
              aria-describedby={getFieldDescribedBy("sacrament-note-input", noteFieldErrors.note)}
              value={statusNoteText}
              onChange={(e) => {
                setStatusNoteText(e.target.value);
                setNoteFieldErrors((prev) => omitFieldError(prev, "note"));
              }}
            />
          </FormField>

          {noteError && <FormAlert tone="error">{noteError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={noteBusy}
              onClick={() => setNoteTarget(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={noteBusy}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-walnut-ink disabled:opacity-60 ${
                noteTarget?.status === "DECLINED"
                  ? "bg-crimson hover:bg-crimson-deep"
                  : "bg-brass-deep hover:opacity-90"
              }`}
            >
              {noteBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>{noteTarget?.status === "DECLINED" ? "Processing..." : "Sending..."}</span>
                </>
              ) : noteTarget?.status === "DECLINED" ? (
                "Confirm Decline"
              ) : (
                "Send Missing Docs Notice"
              )}
            </button>
          </div>
        </form>
      </FormModal>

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
