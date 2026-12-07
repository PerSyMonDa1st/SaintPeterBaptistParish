"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { AdminWorkspaceBar, useWorkspaceSection } from "@/components/admin/workspace-bar";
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
  formatDatePht,
  formatTimePht,
  formatTstzRangePht,
  isoToPhtInputs,
  phtDateTimeToIso,
  todayPhtDateString,
  tstzRangeToPhtInputs,
} from "@/lib/time-slots";

const FACILITIES_SECTIONS = ["venues", "events", "reservations"] as const;

interface FacilityRow {
  id: string;
  name: string;
  capacity: number | null;
  suggestedFeeCentavos: number;
  isPublicBookable: boolean;
  isActive: boolean;
}

interface MinistryOption {
  id: string;
  name: string;
  category: string;
}

interface ReservationRow {
  id: string;
  trackingCode: string;
  facilityId: string;
  facilityName: string | null;
  ministryId: string | null;
  ministryName: string | null;
  requesterName: string;
  requesterEmail: string | null;
  requesterPhone: string;
  purpose: string;
  requestedSlot: string;
  confirmedSlot: string | null;
  status: string;
  officialReceiptId: string | null;
}

interface ParishEventRow {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  facilityId: string | null;
  facilityName: string | null;
  ministryId: string | null;
  ministryName: string | null;
  isPublic: boolean;
}

interface FacilitiesCacheData {
  facilities: FacilityRow[];
  reservations: ReservationRow[];
  ministries: MinistryOption[];
  events: ParishEventRow[];
  canManage: boolean;
  canRequestOwn: boolean;
  userMinistryId: string | null;
}

const FACILITIES_CACHE_KEY = "admin:facilities";

export default function AdminFacilitiesPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canRead = sessionUser ? hasCapability(sessionUser.role, "facilities:read") : false;
  const canManageCap = sessionUser ? hasCapability(sessionUser.role, "facilities:manage") : false;
  const canRequestOwnCap = sessionUser
    ? hasCapability(sessionUser.role, "facilities:request_own")
    : false;
  const initialCached = canRead ? getCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY) : undefined;

  const [facilities, setFacilities] = useState<FacilityRow[]>(
    () => initialCached?.facilities ?? []
  );
  const [reservations, setReservations] = useState<ReservationRow[]>(
    () => initialCached?.reservations ?? []
  );
  const [ministries, setMinistries] = useState<MinistryOption[]>(
    () => initialCached?.ministries ?? []
  );
  const [events, setEvents] = useState<ParishEventRow[]>(() => initialCached?.events ?? []);
  const [canManage, setCanManage] = useState(() => initialCached?.canManage ?? canManageCap);
  const [canRequestOwn, setCanRequestOwn] = useState(
    () => initialCached?.canRequestOwn ?? canRequestOwnCap
  );
  const [userMinistryId, setUserMinistryId] = useState<string | null>(
    () => initialCached?.userMinistryId ?? sessionUser?.ministryId ?? null
  );
  const [loading, setLoading] = useState(canRead && !initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, selectSection] = useWorkspaceSection(FACILITIES_SECTIONS);
  const [facError, setFacError] = useState<string | null>(null);
  const [facNotice, setFacNotice] = useState<string | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);
  const [eventNotice, setEventNotice] = useState<string | null>(null);
  const [resError, setResError] = useState<string | null>(null);
  const [resNotice, setResNotice] = useState<string | null>(null);

  // Create Facility form
  const [facName, setFacName] = useState("");
  const [facCapacity, setFacCapacity] = useState("");
  const [facFeePhp, setFacFeePhp] = useState("0");
  const [facPublic, setFacPublic] = useState(true);
  const [facCreating, setFacCreating] = useState(false);
  const [facFieldErrors, setFacFieldErrors] = useState<FieldErrors<"name" | "capacity" | "fee">>({});

  // Edit Facility modal
  const [editingFac, setEditingFac] = useState<FacilityRow | null>(null);
  const [editFacName, setEditFacName] = useState("");
  const [editFacCapacity, setEditFacCapacity] = useState("");
  const [editFacFeePhp, setEditFacFeePhp] = useState("0");
  const [editFacPublic, setEditFacPublic] = useState(true);
  const [editFacBusy, setEditFacBusy] = useState(false);
  const [editFacError, setEditFacError] = useState<string | null>(null);
  const [editFacFieldErrors, setEditFacFieldErrors] = useState<FieldErrors<"name" | "capacity" | "fee">>({});

  // Create Event form
  const [eventTitle, setEventTitle] = useState("");
  const [eventDesc, setEventDesc] = useState("");
  const [eventDate, setEventDate] = useState(() => todayPhtDateString());
  const [eventEndDate, setEventEndDate] = useState(() => todayPhtDateString());
  const [eventEndDateCustom, setEventEndDateCustom] = useState(false);
  const [eventStart, setEventStart] = useState("09:00");
  const [eventEnd, setEventEnd] = useState("11:00");
  const [eventFacilityId, setEventFacilityId] = useState("");
  const [eventMinistryId, setEventMinistryId] = useState("");
  const [eventPublic, setEventPublic] = useState(true);
  const [eventCreating, setEventCreating] = useState(false);
  const [eventFieldErrors, setEventFieldErrors] = useState<
    FieldErrors<"title" | "startDate" | "endDate" | "startTime" | "endTime" | "description">
  >({});

  // Edit Event modal
  const [editingEvent, setEditingEvent] = useState<ParishEventRow | null>(null);
  const [editEventTitle, setEditEventTitle] = useState("");
  const [editEventDesc, setEditEventDesc] = useState("");
  const [editEventDate, setEditEventDate] = useState(() => todayPhtDateString());
  const [editEventEndDate, setEditEventEndDate] = useState(() => todayPhtDateString());
  const [editEventStart, setEditEventStart] = useState("09:00");
  const [editEventEnd, setEditEventEnd] = useState("11:00");
  const [editEventFacilityId, setEditEventFacilityId] = useState("");
  const [editEventMinistryId, setEditEventMinistryId] = useState("");
  const [editEventPublic, setEditEventPublic] = useState(true);
  const [editEventBusy, setEditEventBusy] = useState(false);
  const [editEventError, setEditEventError] = useState<string | null>(null);
  const [editEventFieldErrors, setEditEventFieldErrors] = useState<
    FieldErrors<"title" | "startDate" | "endDate" | "startTime" | "endTime" | "description">
  >({});

  // Walk-in / Ministry Reservation form
  const [resFacilityId, setResFacilityId] = useState(
    () => initialCached?.facilities.find((f) => f.isActive)?.id ?? ""
  );
  const [resMinistryId, setResMinistryId] = useState(() =>
    initialCached && !initialCached.canManage && initialCached.userMinistryId
      ? initialCached.userMinistryId
      : ""
  );
  const [resRequesterName, setResRequesterName] = useState("");
  const [resRequesterPhone, setResRequesterPhone] = useState("");
  const [resRequesterEmail, setResRequesterEmail] = useState("");
  const [resPurpose, setResPurpose] = useState("");
  const [resDate, setResDate] = useState(() => todayPhtDateString());
  const [resEndDate, setResEndDate] = useState(() => todayPhtDateString());
  const [resEndDateCustom, setResEndDateCustom] = useState(false);
  const [resStart, setResStart] = useState("09:00");
  const [resEnd, setResEnd] = useState("11:00");
  const [resApproveNow, setResApproveNow] = useState(false);
  const [resCreating, setResCreating] = useState(false);
  const [resFieldErrors, setResFieldErrors] = useState<
    FieldErrors<
      | "facilityId"
      | "ministryId"
      | "requesterName"
      | "requesterPhone"
      | "requesterEmail"
      | "startDate"
      | "endDate"
      | "startTime"
      | "endTime"
      | "purpose"
    >
  >({});

  // Approve Reservation modal
  const [approvingRes, setApprovingRes] = useState<ReservationRow | null>(null);
  const [approveDate, setApproveDate] = useState(() => todayPhtDateString());
  const [approveEndDate, setApproveEndDate] = useState(() => todayPhtDateString());
  const [approveStart, setApproveStart] = useState("09:00");
  const [approveEnd, setApproveEnd] = useState("11:00");
  const [approveBusy, setApproveBusy] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [approveFieldErrors, setApproveFieldErrors] = useState<
    FieldErrors<"startDate" | "endDate" | "startTime" | "endTime">
  >({});

  // Shared ConfirmDialog for Facility Toggle/Delete, Event Delete, Reservation Complete/Decline/Cancel/Delete
  const [confirmState, setConfirmState] = useState<
    | { kind: "TOGGLE_FACILITY"; fac: FacilityRow }
    | { kind: "DELETE_FACILITY"; fac: FacilityRow }
    | { kind: "DELETE_EVENT"; ev: ParishEventRow }
    | { kind: "COMPLETE_RES"; res: ReservationRow }
    | { kind: "DECLINE_RES"; res: ReservationRow }
    | { kind: "CANCEL_RES"; res: ReservationRow }
    | { kind: "DELETE_RES"; res: ReservationRow }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setLoadError(null);
    if (getCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [fRes, eRes] = await Promise.all([
        fetch("/api/admin/facilities"),
        fetch("/api/admin/events"),
      ]);
      if (fRes.status === 401 || eRes.status === 401) {
        redirectToAdminLogin();
        return;
      }
      if (!fRes.ok) {
        const errJson = (await fRes.json().catch(() => ({}))) as { error?: string };
        setLoadError(errJson.error ?? "Failed to load facilities and reservations");
        return;
      }
      if (!eRes.ok) {
        const errJson = (await eRes.json().catch(() => ({}))) as { error?: string };
        setLoadError(errJson.error ?? "Failed to load parish events");
        return;
      }

      const fJson = (await fRes.json()) as {
        facilities: FacilityRow[];
        reservations: ReservationRow[];
        ministries: MinistryOption[];
        canManage: boolean;
        canRequestOwn: boolean;
        userMinistryId: string | null;
      };
      const eJson = (await eRes.json()) as { events: ParishEventRow[] };

      const payload: FacilitiesCacheData = {
        facilities: fJson.facilities,
        reservations: fJson.reservations,
        ministries: fJson.ministries ?? [],
        events: eJson.events,
        canManage: fJson.canManage,
        canRequestOwn: fJson.canRequestOwn,
        userMinistryId: fJson.userMinistryId,
      };
      setCached(FACILITIES_CACHE_KEY, payload);

      setFacilities(payload.facilities);
      setReservations(payload.reservations);
      setMinistries(payload.ministries);
      setCanManage(payload.canManage);
      setCanRequestOwn(payload.canRequestOwn);
      setUserMinistryId(payload.userMinistryId);
      setEvents(payload.events);

      const firstActive = payload.facilities.find((f) => f.isActive);
      setResFacilityId((prev) =>
        prev && payload.facilities.some((f) => f.id === prev && f.isActive)
          ? prev
          : (firstActive?.id ?? "")
      );
      if (!payload.canManage && payload.userMinistryId) {
        setResMinistryId(payload.userMinistryId);
      }
    } catch {
      setLoadError("Network error while loading facilities workspace");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canRead]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateFacility(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (facCreating) return;
    setFacError(null);
    setFacNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"name" | "capacity" | "fee"> = {};
    const trimmedName = facName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.name = "Facility name must be 2 to 120 characters.";
    }
    const capacityVal = facCapacity.trim() ? Number(facCapacity.trim()) : null;
    if (capacityVal !== null && (!Number.isInteger(capacityVal) || capacityVal < 1 || capacityVal > 100000)) {
      errors.capacity = "Capacity must be a whole number between 1 and 100,000.";
    }
    const feeCentavos = parseNonNegativeCentavos(facFeePhp);
    if (feeCentavos === null) {
      errors.fee = "Suggested fee must be a valid amount (0 or higher).";
    }

    if (Object.keys(errors).length > 0 || feeCentavos === null) {
      setFacFieldErrors(errors);
      setFacError("Please review the highlighted facility fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setFacFieldErrors({});
    setFacCreating(true);
    try {
      const res = await fetch("/api/admin/facilities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          capacity: capacityVal,
          suggestedFeeCentavos: feeCentavos,
          isPublicBookable: facPublic,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"name" | "capacity" | "fee">(data, {
          fallback: "Failed to create facility",
          fieldMap: { name: "name", capacity: "capacity", suggestedFeeCentavos: "fee" },
        });
        setFacFieldErrors(parsed.fieldErrors);
        setFacError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setFacName("");
      setFacCapacity("");
      setFacFeePhp("0");
      setFacPublic(true);
      setFacFieldErrors({});
      setFacNotice("Parish facility added.");
      toast.success("Parish facility added.");
      invalidateCache(FACILITIES_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while creating facility";
      setFacError(msg);
      toast.error(msg);
    } finally {
      setFacCreating(false);
    }
  }

  function openEditFacility(f: FacilityRow) {
    setEditFacName(f.name);
    setEditFacCapacity(f.capacity !== null ? String(f.capacity) : "");
    setEditFacFeePhp((f.suggestedFeeCentavos / 100).toFixed(2));
    setEditFacPublic(f.isPublicBookable);
    setEditFacError(null);
    setEditFacFieldErrors({});
    setEditingFac(f);
  }

  async function submitEditFacility(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingFac || editFacBusy) return;
    setEditFacError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"name" | "capacity" | "fee"> = {};
    const trimmedName = editFacName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.name = "Facility name must be 2 to 120 characters.";
    }
    const cap = editFacCapacity.trim() ? Number(editFacCapacity.trim()) : null;
    if (cap !== null && (!Number.isInteger(cap) || cap < 1 || cap > 100000)) {
      errors.capacity = "Capacity must be a whole number between 1 and 100,000.";
    }
    const feeCentavos = parseNonNegativeCentavos(editFacFeePhp);
    if (feeCentavos === null) {
      errors.fee = "Suggested fee must be a valid amount (0 or higher).";
    }

    if (Object.keys(errors).length > 0 || feeCentavos === null) {
      setEditFacFieldErrors(errors);
      setEditFacError("Please review the highlighted facility fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFacFieldErrors({});
    setEditFacBusy(true);
    try {
      const res = await fetch(`/api/admin/facilities/${editingFac.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          capacity: cap,
          suggestedFeeCentavos: feeCentavos,
          isPublicBookable: editFacPublic,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"name" | "capacity" | "fee">(data, {
          fallback: "Failed to update facility",
          fieldMap: { name: "name", capacity: "capacity", suggestedFeeCentavos: "fee" },
        });
        setEditFacFieldErrors(parsed.fieldErrors);
        setEditFacError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditingFac(null);
      setFacError(null);
      setFacNotice("Facility updated.");
      toast.success("Facility updated.");
      invalidateCache(FACILITIES_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while updating facility";
      setEditFacError(msg);
      toast.error(msg);
    } finally {
      setEditFacBusy(false);
    }
  }

  async function publishEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (eventCreating) return;
    setEventError(null);
    setEventNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"title" | "startDate" | "endDate" | "startTime" | "endTime" | "description"> = {};
    const trimmedTitle = eventTitle.trim();
    const trimmedDesc = eventDesc.trim();
    const effectiveEndDate = eventEndDate || eventDate;

    if (trimmedTitle.length < 2 || trimmedTitle.length > 140) {
      errors.title = "Event title must be 2 to 140 characters.";
    }
    if (!isValidIsoDate(eventDate)) {
      errors.startDate = "Enter a valid start date.";
    }
    if (!isValidIsoDate(effectiveEndDate)) {
      errors.endDate = "Enter a valid end date.";
    } else if (isValidIsoDate(eventDate) && effectiveEndDate < eventDate) {
      errors.endDate = "End date cannot be before start date.";
    }
    if (!isValidTimeHhMm(eventStart)) {
      errors.startTime = "Enter a valid start time.";
    }
    if (!isValidTimeHhMm(eventEnd)) {
      errors.endTime = "Enter a valid end time.";
    }
    if (trimmedDesc.length < 2 || trimmedDesc.length > 2000) {
      errors.description = "Event description must be 2 to 2,000 characters.";
    }

    const startsAt = phtDateTimeToIso(eventDate, eventStart);
    const endsAt = phtDateTimeToIso(effectiveEndDate, eventEnd);
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      if (!errors.endTime) {
        errors.endTime = "Event end time must be strictly after start time.";
      }
    } else if ((!startsAt || !endsAt) && Object.keys(errors).length === 0) {
      errors.startDate = "Enter a valid PHT date and start/end time for the parish event.";
    }

    if (Object.keys(errors).length > 0 || !startsAt || !endsAt) {
      setEventFieldErrors(errors);
      setEventError(errors.endTime ?? errors.endDate ?? "Please review the highlighted event fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEventFieldErrors({});
    setEventCreating(true);
    try {
      const res = await fetch("/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          description: trimmedDesc,
          startsAt,
          endsAt,
          facilityId: eventFacilityId || null,
          ministryId: eventMinistryId || null,
          isPublic: eventPublic,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          "title" | "startDate" | "endDate" | "startTime" | "endTime" | "description"
        >(data, {
          fallback: "Failed to publish parish event",
          fieldMap: { title: "title", description: "description", startsAt: "startDate", endsAt: "endDate" },
        });
        setEventFieldErrors(parsed.fieldErrors);
        setEventError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEventTitle("");
      setEventDesc("");
      setEventEndDate(eventDate);
      setEventEndDateCustom(false);
      setEventFieldErrors({});
      setEventNotice("Parish event published.");
      toast.success("Parish event published.");
      invalidateCache(FACILITIES_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while publishing parish event";
      setEventError(msg);
      toast.error(msg);
    } finally {
      setEventCreating(false);
    }
  }

  function openEditEvent(ev: ParishEventRow) {
    const inputs = isoToPhtInputs(ev.startsAt, ev.endsAt, todayPhtDateString());
    setEditEventTitle(ev.title);
    setEditEventDesc(ev.description);
    setEditEventDate(inputs.date);
    setEditEventEndDate(inputs.endDate);
    setEditEventStart(inputs.startTime);
    setEditEventEnd(inputs.endTime);
    setEditEventFacilityId(ev.facilityId ?? "");
    setEditEventMinistryId(ev.ministryId ?? "");
    setEditEventPublic(ev.isPublic);
    setEditEventError(null);
    setEditEventFieldErrors({});
    setEditingEvent(ev);
  }

  async function submitEditEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingEvent || editEventBusy) return;
    setEditEventError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"title" | "startDate" | "endDate" | "startTime" | "endTime" | "description"> = {};
    const trimmedTitle = editEventTitle.trim();
    const trimmedDesc = editEventDesc.trim();
    const effectiveEndDate = editEventEndDate || editEventDate;

    if (trimmedTitle.length < 2 || trimmedTitle.length > 140) {
      errors.title = "Event title must be 2 to 140 characters.";
    }
    if (!isValidIsoDate(editEventDate)) {
      errors.startDate = "Enter a valid start date.";
    }
    if (!isValidIsoDate(effectiveEndDate)) {
      errors.endDate = "Enter a valid end date.";
    } else if (isValidIsoDate(editEventDate) && effectiveEndDate < editEventDate) {
      errors.endDate = "End date cannot be before start date.";
    }
    if (!isValidTimeHhMm(editEventStart)) {
      errors.startTime = "Enter a valid start time.";
    }
    if (!isValidTimeHhMm(editEventEnd)) {
      errors.endTime = "Enter a valid end time.";
    }
    if (trimmedDesc.length < 2 || trimmedDesc.length > 2000) {
      errors.description = "Event description must be 2 to 2,000 characters.";
    }

    const startsAt = phtDateTimeToIso(editEventDate, editEventStart);
    const endsAt = phtDateTimeToIso(effectiveEndDate, editEventEnd);
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      if (!errors.endTime) {
        errors.endTime = "Event end time must be strictly after start time.";
      }
    } else if ((!startsAt || !endsAt) && Object.keys(errors).length === 0) {
      errors.startDate = "Enter a valid PHT date and start/end time.";
    }

    if (Object.keys(errors).length > 0 || !startsAt || !endsAt) {
      setEditEventFieldErrors(errors);
      setEditEventError(errors.endTime ?? errors.endDate ?? "Please review the highlighted event fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditEventFieldErrors({});
    setEditEventBusy(true);
    try {
      const res = await fetch(`/api/admin/events/${editingEvent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          description: trimmedDesc,
          startsAt,
          endsAt,
          facilityId: editEventFacilityId || null,
          ministryId: editEventMinistryId || null,
          isPublic: editEventPublic,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          "title" | "startDate" | "endDate" | "startTime" | "endTime" | "description"
        >(data, {
          fallback: "Failed to update parish event",
          fieldMap: { title: "title", description: "description", startsAt: "startDate", endsAt: "endDate" },
        });
        setEditEventFieldErrors(parsed.fieldErrors);
        setEditEventError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditingEvent(null);
      setEventError(null);
      setEventNotice("Parish event updated.");
      toast.success("Parish event updated.");
      invalidateCache(FACILITIES_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while updating parish event";
      setEditEventError(msg);
      toast.error(msg);
    } finally {
      setEditEventBusy(false);
    }
  }

  async function handleCreateReservation(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (resCreating) return;
    setResError(null);
    setResNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      | "facilityId"
      | "ministryId"
      | "requesterName"
      | "requesterPhone"
      | "requesterEmail"
      | "startDate"
      | "endDate"
      | "startTime"
      | "endTime"
      | "purpose"
    > = {};

    const effectiveEndDate = resEndDate || resDate;
    const trimmedRequester = resRequesterName.trim();
    const trimmedPhone = resRequesterPhone.trim();
    const trimmedEmail = resRequesterEmail.trim();
    const trimmedPurpose = resPurpose.trim();

    if (!resFacilityId) {
      errors.facilityId = "Select an active facility venue.";
    }
    if (!canManage && !userMinistryId) {
      errors.ministryId = "Your account needs an assigned ministry before creating requests.";
    }
    if (trimmedRequester.length < 2 || trimmedRequester.length > 120) {
      errors.requesterName = "Requester name must be 2 to 120 characters.";
    }
    if (!isValidFlexiblePhone(trimmedPhone)) {
      errors.requesterPhone = "Enter a valid phone number (at least 5 digits).";
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      errors.requesterEmail = "Enter a valid email address.";
    }
    if (!isValidIsoDate(resDate)) {
      errors.startDate = "Enter a valid start date.";
    }
    if (!isValidIsoDate(effectiveEndDate)) {
      errors.endDate = "Enter a valid end date.";
    } else if (isValidIsoDate(resDate) && effectiveEndDate < resDate) {
      errors.endDate = "End date cannot be before start date.";
    }
    if (!isValidTimeHhMm(resStart)) {
      errors.startTime = "Enter a valid start time.";
    }
    if (!isValidTimeHhMm(resEnd)) {
      errors.endTime = "Enter a valid end time.";
    }
    if (trimmedPurpose.length < 3 || trimmedPurpose.length > 500) {
      errors.purpose = "Purpose must be 3 to 500 characters.";
    }

    const startIso = phtDateTimeToIso(resDate, resStart);
    const endIso = phtDateTimeToIso(effectiveEndDate, resEnd);
    if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
      if (!errors.endTime) {
        errors.endTime = "Reservation end time must be strictly after start time.";
      }
    } else if ((!startIso || !endIso) && Object.keys(errors).length === 0) {
      errors.startDate = "Enter a valid PHT date and start/end time for the reservation.";
    }

    if (Object.keys(errors).length > 0 || !startIso || !endIso) {
      setResFieldErrors(errors);
      setResError(errors.endTime ?? errors.endDate ?? "Please review the highlighted reservation fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setResFieldErrors({});
    setResCreating(true);
    try {
      const res = await fetch("/api/admin/facilities/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId: resFacilityId,
          ministryId: canManage ? (resMinistryId || null) : userMinistryId,
          requesterName: trimmedRequester,
          requesterPhone: trimmedPhone,
          requesterEmail: trimmedEmail || null,
          purpose: trimmedPurpose,
          startIso,
          endIso,
          approveImmediately: canManage ? resApproveNow : false,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
        reservation?: { trackingCode: string; status: string };
      };
      if (!res.ok) {
        const parsed = parseApiFormError<
          | "facilityId"
          | "ministryId"
          | "requesterName"
          | "requesterPhone"
          | "requesterEmail"
          | "startDate"
          | "endDate"
          | "startTime"
          | "endTime"
          | "purpose"
        >(data, {
          fallback: "Failed to create facility reservation",
          fieldMap: {
            facilityId: "facilityId",
            ministryId: "ministryId",
            requesterName: "requesterName",
            requesterPhone: "requesterPhone",
            requesterEmail: "requesterEmail",
            startIso: "startDate",
            endIso: "endDate",
            purpose: "purpose",
          },
        });
        setResFieldErrors(parsed.fieldErrors);
        setResError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setResRequesterName("");
      setResRequesterPhone("");
      setResRequesterEmail("");
      setResPurpose("");
      setResApproveNow(false);
      setResEndDate(resDate);
      setResEndDateCustom(false);
      setResFieldErrors({});
      const msg = `Reservation ${data.reservation?.trackingCode ?? ""} created (${data.reservation?.status ?? "PENDING_APPROVAL"}).`;
      setResNotice(msg);
      toast.success(msg);
      invalidateCache(FACILITIES_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while creating facility reservation";
      setResError(msg);
      toast.error(msg);
    } finally {
      setResCreating(false);
    }
  }

  function openApproveReservationModal(r: ReservationRow) {
    const inputs = tstzRangeToPhtInputs(r.confirmedSlot ?? r.requestedSlot, todayPhtDateString());
    setApproveDate(inputs.date);
    setApproveEndDate(inputs.endDate);
    setApproveStart(inputs.startTime);
    setApproveEnd(inputs.endTime);
    setApproveError(null);
    setApproveFieldErrors({});
    setApprovingRes(r);
  }

  async function submitApproveReservation(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!approvingRes || approveBusy) return;
    setApproveError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"startDate" | "endDate" | "startTime" | "endTime"> = {};
    const effectiveEndDate = approveEndDate || approveDate;

    if (!isValidIsoDate(approveDate)) {
      errors.startDate = "Enter a valid start date.";
    }
    if (!isValidIsoDate(effectiveEndDate)) {
      errors.endDate = "Enter a valid end date.";
    } else if (isValidIsoDate(approveDate) && effectiveEndDate < approveDate) {
      errors.endDate = "End date cannot be before start date.";
    }
    if (!isValidTimeHhMm(approveStart)) {
      errors.startTime = "Enter a valid start time.";
    }
    if (!isValidTimeHhMm(approveEnd)) {
      errors.endTime = "Enter a valid end time.";
    }

    const startIso = phtDateTimeToIso(approveDate, approveStart);
    const endIso = phtDateTimeToIso(effectiveEndDate, approveEnd);
    if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
      if (!errors.endTime) {
        errors.endTime = "End time must be strictly after start time.";
      }
    } else if ((!startIso || !endIso) && Object.keys(errors).length === 0) {
      errors.startDate = "Enter a valid PHT date and start/end time.";
    }

    if (Object.keys(errors).length > 0 || !startIso || !endIso) {
      setApproveFieldErrors(errors);
      setApproveError(errors.endTime ?? errors.endDate ?? "Please review the highlighted schedule fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setApproveFieldErrors({});
    setApproveBusy(true);
    try {
      const res = await fetch(`/api/admin/facilities/reservations/${approvingRes.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "APPROVED",
          startIso,
          endIso,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"startDate" | "endDate" | "startTime" | "endTime">(data, {
          fallback: "Failed to approve facility reservation",
          fieldMap: { startIso: "startDate", endIso: "endDate" },
        });
        setApproveFieldErrors(parsed.fieldErrors);
        setApproveError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      const code = approvingRes.trackingCode;
      setApprovingRes(null);
      setResError(null);
      const msg = `Reservation ${code} approved and slot locked.`;
      setResNotice(msg);
      toast.success(msg);
      invalidateCache(FACILITIES_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while approving facility reservation";
      setApproveError(msg);
      toast.error(msg);
    } finally {
      setApproveBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      let successMsg = "";
      let scope: "fac" | "event" | "res" = "res";

      if (confirmState.kind === "TOGGLE_FACILITY") {
        scope = "fac";
        const nextActive = !confirmState.fac.isActive;
        res = await fetch(`/api/admin/facilities/${confirmState.fac.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextActive }),
        });
        successMsg = `Facility ${confirmState.fac.name} ${nextActive ? "enabled" : "disabled"}.`;
      } else if (confirmState.kind === "DELETE_FACILITY") {
        scope = "fac";
        res = await fetch(`/api/admin/facilities/${confirmState.fac.id}`, {
          method: "DELETE",
        });
        successMsg = `Facility ${confirmState.fac.name} deleted.`;
      } else if (confirmState.kind === "DELETE_EVENT") {
        scope = "event";
        res = await fetch(`/api/admin/events/${confirmState.ev.id}`, {
          method: "DELETE",
        });
        successMsg = `Event "${confirmState.ev.title}" deleted.`;
      } else if (confirmState.kind === "DELETE_RES") {
        res = await fetch(`/api/admin/facilities/reservations/${confirmState.res.id}`, {
          method: "DELETE",
        });
        successMsg = `Reservation ${confirmState.res.trackingCode} deleted.`;
      } else {
        const nextStatus =
          confirmState.kind === "COMPLETE_RES"
            ? "COMPLETED"
            : confirmState.kind === "DECLINE_RES"
              ? "DECLINED"
              : "CANCELLED";
        res = await fetch(`/api/admin/facilities/reservations/${confirmState.res.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        successMsg = `Reservation ${confirmState.res.trackingCode} marked ${nextStatus.toLowerCase()}.`;
      }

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

      setConfirmState(null);
      if (scope === "fac") {
        setFacError(null);
        setFacNotice(successMsg);
      } else if (scope === "event") {
        setEventError(null);
        setEventNotice(successMsg);
      } else {
        setResError(null);
        setResNotice(successMsg);
      }
      toast.success(successMsg);
      invalidateCache(FACILITIES_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while completing action";
      setConfirmError(msg);
      toast.error(msg);
    } finally {
      setConfirmBusy(false);
    }
  }

  const activeFacilities = facilities.filter((f) => f.isActive);

  let dialogTitle = "";
  let dialogDescription = "";
  let dialogConfirmLabel = "Confirm";
  let dialogTone: "danger" | "primary" = "danger";

  if (confirmState?.kind === "TOGGLE_FACILITY") {
    dialogTitle = confirmState.fac.isActive ? "Deactivate Facility" : "Activate Facility";
    dialogDescription = confirmState.fac.isActive
      ? `Disable "${confirmState.fac.name}" so it is no longer offered for new reservations?`
      : `Re-enable "${confirmState.fac.name}" for reservations?`;
    dialogConfirmLabel = confirmState.fac.isActive ? "Confirm Deactivation" : "Confirm Activation";
    dialogTone = confirmState.fac.isActive ? "danger" : "primary";
  } else if (confirmState?.kind === "DELETE_FACILITY") {
    dialogTitle = "Delete Facility";
    dialogDescription = `Permanently delete "${confirmState.fac.name}"? Facilities referenced by reservations, events, or sacraments cannot be deleted.`;
    dialogConfirmLabel = "Confirm Deletion";
  } else if (confirmState?.kind === "DELETE_EVENT") {
    dialogTitle = "Delete Parish Event";
    dialogDescription = `Permanently remove "${confirmState.ev.title}" from the parish calendar?`;
    dialogConfirmLabel = "Confirm Deletion";
  } else if (confirmState?.kind === "COMPLETE_RES") {
    dialogTitle = "Mark Reservation Completed";
    dialogDescription = `Mark ${confirmState.res.trackingCode} (${confirmState.res.requesterName}) as COMPLETED?`;
    dialogConfirmLabel = "Confirm Completion";
    dialogTone = "primary";
  } else if (confirmState?.kind === "DECLINE_RES") {
    dialogTitle = "Decline Facility Reservation";
    dialogDescription = `Decline reservation ${confirmState.res.trackingCode} (${confirmState.res.requesterName})?`;
    dialogConfirmLabel = "Confirm Decline";
  } else if (confirmState?.kind === "CANCEL_RES") {
    dialogTitle = "Cancel Approved Reservation";
    dialogDescription = `Cancel ${confirmState.res.trackingCode} (${confirmState.res.requesterName}) and release its locked facility slot?`;
    dialogConfirmLabel = "Confirm Cancellation";
  } else if (confirmState?.kind === "DELETE_RES") {
    dialogTitle = "Delete Facility Reservation";
    dialogDescription = `Permanently delete reservation ${confirmState.res.trackingCode} (${confirmState.res.requesterName})?`;
    dialogConfirmLabel = "Confirm Deletion";
  }

  if (!canRead) {
    return (
      <AccessRestrictedCard
        title="Facilities & Parish Events"
        message="Your staff role does not include access to the Parish Facilities & Events module."
      />
    );
  }

  const pendingReservations = reservations.filter((r) => r.status === "PENDING_APPROVAL").length;

  return (
    <div className="space-y-8">
      <AdminWorkspaceBar
        eyebrow="Parish Spaces & Calendar"
        title="Facilities, Events & Reservations"
        subtitle="Configure parish halls and chapels, publish public calendar events, and approve conflict-protected reservations."
        activeSection={activeSection}
        onSelect={selectSection}
        sections={[
          { id: "venues", label: "Venues", count: facilities.length },
          { id: "events", label: "Parish Events", count: events.length },
          {
            id: "reservations",
            label: "Reservations Queue",
            count: reservations.length,
            tone: pendingReservations > 0 ? "alert" : "default",
          },
        ]}
      />

      {loadError && <FormAlert tone="error">{loadError}</FormAlert>}

      {(activeSection === "all" || activeSection === "venues") && (
      <Card
        eyebrow="Venues & Spaces"
        title="Parish Facilities & Venues"
        subtitle="Configure parish halls, chapels, capacity, suggested fees, and public booking availability."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form noValidate onSubmit={handleCreateFacility} className="mb-6 space-y-4 text-sm">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                id="fac-name"
                label="Facility Name"
                required
                error={facFieldErrors.name}
                charCount={{ current: facName.length, max: 120 }}
              >
                <Input
                  id="fac-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="Facility Name"
                  invalid={Boolean(facFieldErrors.name)}
                  aria-describedby={getFieldDescribedBy("fac-name", facFieldErrors.name)}
                  value={facName}
                  onChange={(e) => {
                    setFacName(e.target.value);
                    setFacFieldErrors((prev) => omitFieldError(prev, "name"));
                  }}
                />
              </FormField>
              <FormField id="fac-capacity" label="Capacity" optionalLabel="Optional" error={facFieldErrors.capacity}>
                <Input
                  id="fac-capacity"
                  type="number"
                  min={1}
                  max={100000}
                  step="1"
                  placeholder="Capacity"
                  hideNumberSpinners
                  invalid={Boolean(facFieldErrors.capacity)}
                  aria-describedby={getFieldDescribedBy("fac-capacity", facFieldErrors.capacity)}
                  value={facCapacity}
                  onChange={(e) => {
                    setFacCapacity(e.target.value);
                    setFacFieldErrors((prev) => omitFieldError(prev, "capacity"));
                  }}
                />
              </FormField>
              <FormField id="fac-fee" label="Suggested Fee (PHP)" error={facFieldErrors.fee}>
                <Input
                  id="fac-fee"
                  type="number"
                  min="0"
                  step="0.01"
                  leftAdornment="₱"
                  hideNumberSpinners
                  invalid={Boolean(facFieldErrors.fee)}
                  aria-describedby={getFieldDescribedBy("fac-fee", facFieldErrors.fee)}
                  value={facFeePhp}
                  onChange={(e) => {
                    setFacFeePhp(e.target.value);
                    setFacFieldErrors((prev) => omitFieldError(prev, "fee"));
                  }}
                />
              </FormField>
              <div className="flex flex-col justify-end gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-stretch lg:justify-end">
                <CheckboxCard
                  id="fac-public"
                  label="Publicly Bookable"
                  checked={facPublic}
                  onChange={(e) => setFacPublic(e.target.checked)}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={facCreating}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {facCreating ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Adding...</span>
                  </>
                ) : (
                  "Add Facility"
                )}
              </button>
            </div>
          </form>
        )}

        {(facError || facNotice) && (
          <div className="mb-4 space-y-2">
            {facError && <FormAlert tone="error">{facError}</FormAlert>}
            {facNotice && <FormAlert tone="success">{facNotice}</FormAlert>}
          </div>
        )}

        {loading ? (
          <SectionLoader label="Loading parish facilities..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {facilities.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No facilities configured yet.
            </li>
          ) : (
            facilities.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0 flex flex-wrap items-center gap-2">
                  <strong className="font-medium text-ink">{f.name}</strong>
                  <span className="text-xs text-muted-stone">
                    · {f.capacity !== null ? `${f.capacity} seats` : "No cap limit"} ·{" "}
                    {formatPhp(f.suggestedFeeCentavos)} ·{" "}
                    {f.isPublicBookable ? "Public" : "Internal"}
                  </span>
                  <StatusBadge status={f.isActive ? "ACTIVE" : "INACTIVE"} />
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditFacility(f)}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-travertine"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "TOGGLE_FACILITY", fac: f });
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-brass-deep px-3.5 py-1.5 text-xs font-semibold text-walnut-ink hover:opacity-90"
                    >
                      {f.isActive ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "DELETE_FACILITY", fac: f });
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3.5 py-1.5 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </li>
            ))
          )}
          </ul>
        )}
      </Card>
      )}

      {(activeSection === "all" || activeSection === "events") && (
      <Card
        eyebrow="Parish Calendar"
        title="Parish Events"
        subtitle="Publish and manage liturgical and community events shown on the public Facilities & Events page."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form noValidate onSubmit={publishEvent} className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="event-title" label="Event Title" required error={eventFieldErrors.title}>
              <Input
                id="event-title"
                type="text"
                required
                minLength={2}
                maxLength={140}
                placeholder="Event Title"
                invalid={Boolean(eventFieldErrors.title)}
                aria-describedby={getFieldDescribedBy("event-title", eventFieldErrors.title)}
                value={eventTitle}
                onChange={(e) => {
                  setEventTitle(e.target.value);
                  setEventFieldErrors((prev) => omitFieldError(prev, "title"));
                }}
              />
            </FormField>
            <FormField id="event-date" label="Start Date (PHT)" required error={eventFieldErrors.startDate}>
              <Input
                id="event-date"
                type="date"
                required
                invalid={Boolean(eventFieldErrors.startDate)}
                aria-describedby={getFieldDescribedBy("event-date", eventFieldErrors.startDate)}
                value={eventDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setEventDate(next);
                  if (!eventEndDateCustom) setEventEndDate(next);
                  setEventFieldErrors((prev) => omitFieldError(prev, "startDate", "endDate"));
                }}
              />
            </FormField>
            <FormField id="event-end-date" label="End Date (PHT)" required error={eventFieldErrors.endDate}>
              <Input
                id="event-end-date"
                type="date"
                required
                min={eventDate}
                invalid={Boolean(eventFieldErrors.endDate)}
                aria-describedby={getFieldDescribedBy("event-end-date", eventFieldErrors.endDate)}
                value={eventEndDate}
                onChange={(e) => {
                  setEventEndDate(e.target.value);
                  setEventEndDateCustom(e.target.value !== eventDate);
                  setEventFieldErrors((prev) => omitFieldError(prev, "endDate"));
                }}
              />
            </FormField>
            <FormField id="event-start" label="Start Time (PHT)" required error={eventFieldErrors.startTime}>
              <Input
                id="event-start"
                type="time"
                required
                invalid={Boolean(eventFieldErrors.startTime)}
                aria-describedby={getFieldDescribedBy("event-start", eventFieldErrors.startTime)}
                value={eventStart}
                onChange={(e) => {
                  setEventStart(e.target.value);
                  setEventFieldErrors((prev) => omitFieldError(prev, "startTime", "endTime"));
                }}
              />
            </FormField>
            <FormField id="event-end" label="End Time (PHT)" required error={eventFieldErrors.endTime}>
              <Input
                id="event-end"
                type="time"
                required
                invalid={Boolean(eventFieldErrors.endTime)}
                aria-describedby={getFieldDescribedBy("event-end", eventFieldErrors.endTime)}
                value={eventEnd}
                onChange={(e) => {
                  setEventEnd(e.target.value);
                  setEventFieldErrors((prev) => omitFieldError(prev, "endTime"));
                }}
              />
            </FormField>
            <FormField id="event-facility" label="Venue" optionalLabel="Optional">
              <Select
                id="event-facility"
                value={eventFacilityId}
                onChange={(e) => setEventFacilityId(e.target.value)}
              >
                <option value="">No specific venue</option>
                {activeFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="event-ministry" label="Host Ministry" optionalLabel="Optional">
              <Select
                id="event-ministry"
                value={eventMinistryId}
                onChange={(e) => setEventMinistryId(e.target.value)}
              >
                <option value="">Parish-wide</option>
                {ministries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <div className="sm:col-span-2 lg:col-span-4">
              <FormField
                id="event-desc"
                label="Event Description"
                required
                error={eventFieldErrors.description}
                charCount={{ current: eventDesc.length, max: 2000 }}
              >
                <Textarea
                  id="event-desc"
                  rows={2}
                  required
                  minLength={2}
                  maxLength={2000}
                  placeholder="Description"
                  invalid={Boolean(eventFieldErrors.description)}
                  aria-describedby={getFieldDescribedBy("event-desc", eventFieldErrors.description)}
                  value={eventDesc}
                  onChange={(e) => {
                    setEventDesc(e.target.value);
                    setEventFieldErrors((prev) => omitFieldError(prev, "description"));
                  }}
                />
              </FormField>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
              <CheckboxCard
                id="event-public"
                label="Public"
                checked={eventPublic}
                onChange={(e) => setEventPublic(e.target.checked)}
              />
              <button
                type="submit"
                disabled={eventCreating}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {eventCreating ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  "Publish Event"
                )}
              </button>
            </div>
          </form>
        )}

        {(eventError || eventNotice) && (
          <div className="mb-4 space-y-2">
            {eventError && <FormAlert tone="error">{eventError}</FormAlert>}
            {eventNotice && <FormAlert tone="success">{eventNotice}</FormAlert>}
          </div>
        )}

        {loading ? (
          <SectionLoader label="Loading parish events..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {events.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No parish events published yet.
            </li>
          ) : (
            events.map((ev) => {
              const s = new Date(ev.startsAt);
              const e = new Date(ev.endsAt);
              const startDatePht = formatDatePht(s);
              const endDatePht = formatDatePht(e);
              const timeSummary =
                !Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())
                  ? startDatePht === endDatePht
                    ? `${startDatePht} · ${formatTimePht(s)}–${formatTimePht(e)} PHT`
                    : `${startDatePht} ${formatTimePht(s)} – ${endDatePht} ${formatTimePht(e)} PHT`
                  : ev.startsAt;
              return (
                <li key={ev.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-medium text-ink">{ev.title}</strong>
                      <StatusBadge
                        status={ev.isPublic ? "ACTIVE" : "PENDING"}
                        label={ev.isPublic ? "Public" : "Internal"}
                      />
                      <span className="text-xs text-muted-stone">
                        {timeSummary}
                        {ev.facilityName ? ` · ${ev.facilityName}` : ""}
                        {ev.ministryName ? ` · ${ev.ministryName}` : ""}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">{ev.description}</p>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        aria-label={`Edit Event: ${ev.title}`}
                        onClick={() => openEditEvent(ev)}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-travertine"
                      >
                        Edit Event
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete Event: ${ev.title}`}
                        onClick={() => {
                          setConfirmError(null);
                          setConfirmState({ kind: "DELETE_EVENT", ev });
                        }}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3.5 py-1.5 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                      >
                        Delete Event
                      </button>
                    </div>
                  )}
                </li>
              );
            })
          )}
          </ul>
        )}
      </Card>
      )}

      {(activeSection === "all" || activeSection === "reservations") && (
      <Card
        eyebrow="Venue Queue"
        title="Facility Reservations Queue (Conflict-Protected)"
        subtitle="Create walk-in or ministry reservations and approve, complete, decline, cancel, or remove bookings safely."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {(canManage || canRequestOwn) && (
          <form noValidate onSubmit={handleCreateReservation} className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="res-facility" label="Facility Venue" required error={resFieldErrors.facilityId}>
              <Select
                id="res-facility"
                required
                invalid={Boolean(resFieldErrors.facilityId)}
                aria-describedby={getFieldDescribedBy("res-facility", resFieldErrors.facilityId)}
                value={resFacilityId}
                onChange={(e) => {
                  setResFacilityId(e.target.value);
                  setResFieldErrors((prev) => omitFieldError(prev, "facilityId"));
                }}
              >
                <option value="">Select facility venue...</option>
                {activeFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField
              id="res-ministry"
              label="Ministry"
              optionalLabel={canManage ? "Optional" : undefined}
              error={
                resFieldErrors.ministryId ??
                (!canManage && !userMinistryId
                  ? "Your Ministry Lead account has no assigned ministry yet. Ask a Parish Admin to assign one before requesting rooms."
                  : undefined)
              }
            >
              <Select
                id="res-ministry"
                disabled={!canManage}
                invalid={Boolean(resFieldErrors.ministryId)}
                aria-describedby={getFieldDescribedBy("res-ministry", resFieldErrors.ministryId)}
                value={!canManage ? (userMinistryId ?? "") : resMinistryId}
                onChange={(e) => {
                  setResMinistryId(e.target.value);
                  setResFieldErrors((prev) => omitFieldError(prev, "ministryId"));
                }}
              >
                {canManage ? (
                  <option value="">Personal / Parishioner Request</option>
                ) : !userMinistryId ? (
                  <option value="">No assigned ministry</option>
                ) : null}
                {ministries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="res-requester" label="Requester Name" required error={resFieldErrors.requesterName}>
              <Input
                id="res-requester"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="Requester Full Name"
                invalid={Boolean(resFieldErrors.requesterName)}
                aria-describedby={getFieldDescribedBy("res-requester", resFieldErrors.requesterName)}
                value={resRequesterName}
                onChange={(e) => {
                  setResRequesterName(e.target.value);
                  setResFieldErrors((prev) => omitFieldError(prev, "requesterName"));
                }}
              />
            </FormField>
            <FormField id="res-phone" label="Requester Phone" required error={resFieldErrors.requesterPhone}>
              <Input
                id="res-phone"
                type="tel"
                required
                minLength={5}
                maxLength={40}
                placeholder="+63 917 000 0000"
                invalid={Boolean(resFieldErrors.requesterPhone)}
                aria-describedby={getFieldDescribedBy("res-phone", resFieldErrors.requesterPhone)}
                value={resRequesterPhone}
                onChange={(e) => {
                  setResRequesterPhone(e.target.value);
                  setResFieldErrors((prev) => omitFieldError(prev, "requesterPhone"));
                }}
              />
            </FormField>
            <FormField id="res-email" label="Requester Email" optionalLabel="Optional" error={resFieldErrors.requesterEmail}>
              <Input
                id="res-email"
                type="email"
                placeholder="requester@example.com"
                invalid={Boolean(resFieldErrors.requesterEmail)}
                aria-describedby={getFieldDescribedBy("res-email", resFieldErrors.requesterEmail)}
                value={resRequesterEmail}
                onChange={(e) => {
                  setResRequesterEmail(e.target.value);
                  setResFieldErrors((prev) => omitFieldError(prev, "requesterEmail"));
                }}
              />
            </FormField>
            <FormField id="res-date" label="Start Date (PHT)" required error={resFieldErrors.startDate}>
              <Input
                id="res-date"
                type="date"
                required
                invalid={Boolean(resFieldErrors.startDate)}
                aria-describedby={getFieldDescribedBy("res-date", resFieldErrors.startDate)}
                value={resDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setResDate(next);
                  if (!resEndDateCustom) setResEndDate(next);
                  setResFieldErrors((prev) => omitFieldError(prev, "startDate", "endDate"));
                }}
              />
            </FormField>
            <FormField id="res-end-date" label="End Date (PHT)" required error={resFieldErrors.endDate}>
              <Input
                id="res-end-date"
                type="date"
                required
                min={resDate}
                invalid={Boolean(resFieldErrors.endDate)}
                aria-describedby={getFieldDescribedBy("res-end-date", resFieldErrors.endDate)}
                value={resEndDate}
                onChange={(e) => {
                  setResEndDate(e.target.value);
                  setResEndDateCustom(e.target.value !== resDate);
                  setResFieldErrors((prev) => omitFieldError(prev, "endDate"));
                }}
              />
            </FormField>
            <FormField id="res-start" label="Start Time (PHT)" required error={resFieldErrors.startTime}>
              <Input
                id="res-start"
                type="time"
                required
                invalid={Boolean(resFieldErrors.startTime)}
                aria-describedby={getFieldDescribedBy("res-start", resFieldErrors.startTime)}
                value={resStart}
                onChange={(e) => {
                  setResStart(e.target.value);
                  setResFieldErrors((prev) => omitFieldError(prev, "startTime", "endTime"));
                }}
              />
            </FormField>
            <FormField id="res-end" label="End Time (PHT)" required error={resFieldErrors.endTime}>
              <Input
                id="res-end"
                type="time"
                required
                invalid={Boolean(resFieldErrors.endTime)}
                aria-describedby={getFieldDescribedBy("res-end", resFieldErrors.endTime)}
                value={resEnd}
                onChange={(e) => {
                  setResEnd(e.target.value);
                  setResFieldErrors((prev) => omitFieldError(prev, "endTime"));
                }}
              />
            </FormField>
            <div className="sm:col-span-2 lg:col-span-3">
              <FormField
                id="res-purpose"
                label="Purpose"
                required
                error={resFieldErrors.purpose}
                charCount={{ current: resPurpose.length, max: 500 }}
              >
                <Input
                  id="res-purpose"
                  type="text"
                  required
                  minLength={3}
                  maxLength={500}
                  placeholder="Reservation Purpose"
                  invalid={Boolean(resFieldErrors.purpose)}
                  aria-describedby={getFieldDescribedBy("res-purpose", resFieldErrors.purpose)}
                  value={resPurpose}
                  onChange={(e) => {
                    setResPurpose(e.target.value);
                    setResFieldErrors((prev) => omitFieldError(prev, "purpose"));
                  }}
                />
              </FormField>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
              {canManage ? (
                <CheckboxCard
                  id="res-approve-now"
                  label="Approve immediately"
                  checked={resApproveNow}
                  onChange={(e) => setResApproveNow(e.target.checked)}
                />
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={resCreating || activeFacilities.length === 0 || (!canManage && !userMinistryId)}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {resCreating ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Creating...</span>
                  </>
                ) : (
                  "Create Reservation"
                )}
              </button>
            </div>
          </form>
        )}

        {(resError || resNotice) && (
          <div className="mb-4 space-y-2">
            {resError && <FormAlert tone="error">{resError}</FormAlert>}
            {resNotice && <FormAlert tone="success">{resNotice}</FormAlert>}
          </div>
        )}

        {loading ? (
          <SectionLoader label="Loading facility reservations..." rows={4} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-3 pr-4 font-semibold">Tracking</th>
                <th className="py-3 pr-4 font-semibold">Facility</th>
                <th className="py-3 pr-4 font-semibold">Slot (PHT)</th>
                <th className="py-3 pr-4 font-semibold">Requester</th>
                <th className="py-3 pr-4 font-semibold">Purpose</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                {canManage && <th className="py-3 font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {reservations.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="py-8 text-center text-muted-stone">
                    No facility reservation requests in queue.
                  </td>
                </tr>
              ) : (
                reservations.map((r) => {
                  const isTerminal =
                    r.status === "COMPLETED" ||
                    r.status === "CANCELLED" ||
                    r.status === "DECLINED";
                  const isFinalized =
                    r.status === "COMPLETED" || (isTerminal && r.officialReceiptId !== null);
                  return (
                    <tr key={r.id} className="transition-colors hover:bg-limestone">
                      <td className="py-3 pr-4 font-mono text-ink">{r.trackingCode}</td>
                      <td className="py-3 pr-4 font-medium text-ink">
                        <div>{r.facilityName ?? "Unknown Facility"}</div>
                        {r.ministryName && (
                          <div className="text-[11px] font-normal text-muted-stone">
                            {r.ministryName}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-ink-secondary">
                        {formatTstzRangePht(r.confirmedSlot ?? r.requestedSlot)}
                      </td>
                      <td className="py-3 pr-4 font-medium text-ink">
                        <div>{r.requesterName}</div>
                        <div className="text-[11px] font-normal text-muted-stone">
                          {r.requesterPhone}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-muted-stone">{r.purpose}</td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={r.status} />
                      </td>
                      {canManage && (
                        <td className="py-3">
                          {isFinalized ? (
                            <span className="text-xs font-medium text-muted-stone">Finalized</span>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {r.status === "PENDING_APPROVAL" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openApproveReservationModal(r)}
                                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmError(null);
                                      setConfirmState({ kind: "DECLINE_RES", res: r });
                                    }}
                                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                                  >
                                    Decline
                                  </button>
                                </>
                              )}
                              {r.status === "APPROVED" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmError(null);
                                      setConfirmState({ kind: "COMPLETE_RES", res: r });
                                    }}
                                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                                  >
                                    Complete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmError(null);
                                      setConfirmState({ kind: "CANCEL_RES", res: r });
                                    }}
                                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                                  >
                                    Cancel Booking
                                  </button>
                                </>
                              )}
                              {r.officialReceiptId === null && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmError(null);
                                    setConfirmState({ kind: "DELETE_RES", res: r });
                                  }}
                                  className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        )}
      </Card>
      )}

      <FormModal
        open={editingFac !== null}
        title="Edit Facility"
        busy={editFacBusy}
        size="md"
        onClose={() => setEditingFac(null)}
      >
        <form noValidate onSubmit={submitEditFacility} className="space-y-4 text-sm">
          <FormField
            id="edit-fac-name"
            label="Facility Name"
            required
            error={editFacFieldErrors.name}
            charCount={{ current: editFacName.length, max: 120 }}
          >
            <Input
              id="edit-fac-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              invalid={Boolean(editFacFieldErrors.name)}
              aria-describedby={getFieldDescribedBy("edit-fac-name", editFacFieldErrors.name)}
              value={editFacName}
              onChange={(e) => {
                setEditFacName(e.target.value);
                setEditFacFieldErrors((prev) => omitFieldError(prev, "name"));
              }}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-fac-capacity"
              label="Capacity"
              optionalLabel="Optional"
              error={editFacFieldErrors.capacity}
            >
              <Input
                id="edit-fac-capacity"
                type="number"
                min={1}
                max={100000}
                step="1"
                hideNumberSpinners
                invalid={Boolean(editFacFieldErrors.capacity)}
                aria-describedby={getFieldDescribedBy("edit-fac-capacity", editFacFieldErrors.capacity)}
                value={editFacCapacity}
                onChange={(e) => {
                  setEditFacCapacity(e.target.value);
                  setEditFacFieldErrors((prev) => omitFieldError(prev, "capacity"));
                }}
              />
            </FormField>
            <FormField id="edit-fac-fee" label="Suggested Fee (PHP)" error={editFacFieldErrors.fee}>
              <Input
                id="edit-fac-fee"
                type="number"
                min="0"
                step="0.01"
                leftAdornment="₱"
                hideNumberSpinners
                invalid={Boolean(editFacFieldErrors.fee)}
                aria-describedby={getFieldDescribedBy("edit-fac-fee", editFacFieldErrors.fee)}
                value={editFacFeePhp}
                onChange={(e) => {
                  setEditFacFeePhp(e.target.value);
                  setEditFacFieldErrors((prev) => omitFieldError(prev, "fee"));
                }}
              />
            </FormField>
          </div>
          <CheckboxCard
            id="edit-fac-public"
            label="Publicly Bookable"
            checked={editFacPublic}
            onChange={(e) => setEditFacPublic(e.target.checked)}
          />

          {editFacError && <FormAlert tone="error">{editFacError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={editFacBusy}
              onClick={() => setEditingFac(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editFacBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
            >
              {editFacBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Facility"
              )}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        open={editingEvent !== null}
        title="Edit Parish Event"
        busy={editEventBusy}
        size="lg"
        onClose={() => setEditingEvent(null)}
      >
        <form noValidate onSubmit={submitEditEvent} className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormField id="edit-ev-title" label="Event Title" required error={editEventFieldErrors.title}>
              <Input
                id="edit-ev-title"
                type="text"
                required
                minLength={2}
                maxLength={140}
                invalid={Boolean(editEventFieldErrors.title)}
                aria-describedby={getFieldDescribedBy("edit-ev-title", editEventFieldErrors.title)}
                value={editEventTitle}
                onChange={(e) => {
                  setEditEventTitle(e.target.value);
                  setEditEventFieldErrors((prev) => omitFieldError(prev, "title"));
                }}
              />
            </FormField>
          </div>
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
            <FormField id="edit-ev-date" label="Start Date (PHT)" required error={editEventFieldErrors.startDate}>
              <Input
                id="edit-ev-date"
                type="date"
                required
                invalid={Boolean(editEventFieldErrors.startDate)}
                aria-describedby={getFieldDescribedBy("edit-ev-date", editEventFieldErrors.startDate)}
                value={editEventDate}
                onChange={(e) => {
                  const prevDate = editEventDate;
                  const nextDate = e.target.value;
                  setEditEventDate(nextDate);
                  if (editEventEndDate === prevDate) {
                    setEditEventEndDate(nextDate);
                  }
                  setEditEventFieldErrors((prev) => omitFieldError(prev, "startDate", "endDate"));
                }}
              />
            </FormField>
            <FormField id="edit-ev-end-date" label="End Date (PHT)" required error={editEventFieldErrors.endDate}>
              <Input
                id="edit-ev-end-date"
                type="date"
                required
                min={editEventDate}
                invalid={Boolean(editEventFieldErrors.endDate)}
                aria-describedby={getFieldDescribedBy("edit-ev-end-date", editEventFieldErrors.endDate)}
                value={editEventEndDate}
                onChange={(e) => {
                  setEditEventEndDate(e.target.value);
                  setEditEventFieldErrors((prev) => omitFieldError(prev, "endDate"));
                }}
              />
            </FormField>
          </div>
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
            <FormField id="edit-ev-start" label="Start (PHT)" required error={editEventFieldErrors.startTime}>
              <Input
                id="edit-ev-start"
                type="time"
                required
                invalid={Boolean(editEventFieldErrors.startTime)}
                aria-describedby={getFieldDescribedBy("edit-ev-start", editEventFieldErrors.startTime)}
                value={editEventStart}
                onChange={(e) => {
                  setEditEventStart(e.target.value);
                  setEditEventFieldErrors((prev) => omitFieldError(prev, "startTime", "endTime"));
                }}
              />
            </FormField>
            <FormField id="edit-ev-end" label="End (PHT)" required error={editEventFieldErrors.endTime}>
              <Input
                id="edit-ev-end"
                type="time"
                required
                invalid={Boolean(editEventFieldErrors.endTime)}
                aria-describedby={getFieldDescribedBy("edit-ev-end", editEventFieldErrors.endTime)}
                value={editEventEnd}
                onChange={(e) => {
                  setEditEventEnd(e.target.value);
                  setEditEventFieldErrors((prev) => omitFieldError(prev, "endTime"));
                }}
              />
            </FormField>
          </div>
          <FormField id="edit-ev-facility" label="Venue" optionalLabel="Optional">
            <Select
              id="edit-ev-facility"
              value={editEventFacilityId}
              onChange={(e) => setEditEventFacilityId(e.target.value)}
            >
              <option value="">No specific venue</option>
              {editEventFacilityId &&
                !activeFacilities.some((f) => f.id === editEventFacilityId) &&
                (() => {
                  const inactiveFac = facilities.find((f) => f.id === editEventFacilityId);
                  return inactiveFac ? (
                    <option key={inactiveFac.id} value={inactiveFac.id}>
                      {inactiveFac.name} (Inactive)
                    </option>
                  ) : null;
                })()}
              {activeFacilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField id="edit-ev-ministry" label="Ministry" optionalLabel="Optional">
            <Select
              id="edit-ev-ministry"
              value={editEventMinistryId}
              onChange={(e) => setEditEventMinistryId(e.target.value)}
            >
              <option value="">Parish-wide</option>
              {ministries.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="sm:col-span-2">
            <FormField
              id="edit-ev-desc"
              label="Description"
              required
              error={editEventFieldErrors.description}
              charCount={{ current: editEventDesc.length, max: 2000 }}
            >
              <Textarea
                id="edit-ev-desc"
                rows={3}
                required
                minLength={2}
                maxLength={2000}
                invalid={Boolean(editEventFieldErrors.description)}
                aria-describedby={getFieldDescribedBy("edit-ev-desc", editEventFieldErrors.description)}
                value={editEventDesc}
                onChange={(e) => {
                  setEditEventDesc(e.target.value);
                  setEditEventFieldErrors((prev) => omitFieldError(prev, "description"));
                }}
              />
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <CheckboxCard
              id="edit-ev-public"
              label="Publicly Visible"
              checked={editEventPublic}
              onChange={(e) => setEditEventPublic(e.target.checked)}
            />
          </div>

          {editEventError && (
            <div className="sm:col-span-2">
              <FormAlert tone="error">{editEventError}</FormAlert>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
            <button
              type="button"
              disabled={editEventBusy}
              onClick={() => setEditingEvent(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editEventBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
            >
              {editEventBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Event"
              )}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        open={approvingRes !== null}
        title={
          approvingRes
            ? `Approve Facility Reservation (${approvingRes.trackingCode})`
            : "Approve Facility Reservation"
        }
        subtitle={
          approvingRes
            ? `${approvingRes.facilityName ?? "Facility"} · ${approvingRes.requesterName}`
            : undefined
        }
        busy={approveBusy}
        size="md"
        onClose={() => setApprovingRes(null)}
      >
        <form noValidate onSubmit={submitApproveReservation} className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="approve-res-date" label="Start Date (PHT)" required error={approveFieldErrors.startDate}>
              <Input
                id="approve-res-date"
                type="date"
                required
                invalid={Boolean(approveFieldErrors.startDate)}
                aria-describedby={getFieldDescribedBy("approve-res-date", approveFieldErrors.startDate)}
                value={approveDate}
                onChange={(e) => {
                  const prevDate = approveDate;
                  const nextDate = e.target.value;
                  setApproveDate(nextDate);
                  if (approveEndDate === prevDate) {
                    setApproveEndDate(nextDate);
                  }
                  setApproveFieldErrors((prev) => omitFieldError(prev, "startDate", "endDate"));
                }}
              />
            </FormField>
            <FormField id="approve-res-end-date" label="End Date (PHT)" required error={approveFieldErrors.endDate}>
              <Input
                id="approve-res-end-date"
                type="date"
                required
                min={approveDate}
                invalid={Boolean(approveFieldErrors.endDate)}
                aria-describedby={getFieldDescribedBy("approve-res-end-date", approveFieldErrors.endDate)}
                value={approveEndDate}
                onChange={(e) => {
                  setApproveEndDate(e.target.value);
                  setApproveFieldErrors((prev) => omitFieldError(prev, "endDate"));
                }}
              />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="approve-res-start" label="Start Time (PHT)" required error={approveFieldErrors.startTime}>
              <Input
                id="approve-res-start"
                type="time"
                required
                invalid={Boolean(approveFieldErrors.startTime)}
                aria-describedby={getFieldDescribedBy("approve-res-start", approveFieldErrors.startTime)}
                value={approveStart}
                onChange={(e) => {
                  setApproveStart(e.target.value);
                  setApproveFieldErrors((prev) => omitFieldError(prev, "startTime", "endTime"));
                }}
              />
            </FormField>
            <FormField id="approve-res-end" label="End Time (PHT)" required error={approveFieldErrors.endTime}>
              <Input
                id="approve-res-end"
                type="time"
                required
                invalid={Boolean(approveFieldErrors.endTime)}
                aria-describedby={getFieldDescribedBy("approve-res-end", approveFieldErrors.endTime)}
                value={approveEnd}
                onChange={(e) => {
                  setApproveEnd(e.target.value);
                  setApproveFieldErrors((prev) => omitFieldError(prev, "endTime"));
                }}
              />
            </FormField>
          </div>

          {approveError && <FormAlert tone="error">{approveError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={approveBusy}
              onClick={() => setApprovingRes(null)}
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
                  <span>Saving...</span>
                </>
              ) : (
                "Confirm Approval"
              )}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmDialog
        open={confirmState !== null}
        title={dialogTitle}
        description={dialogDescription}
        confirmLabel={dialogConfirmLabel}
        tone={dialogTone}
        busy={confirmBusy}
        error={confirmError}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
        onConfirm={executeConfirm}
      />
    </div>
  );
}
