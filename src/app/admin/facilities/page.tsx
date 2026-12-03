"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
import {
  formatDatePht,
  formatTimePht,
  formatTstzRangePht,
  isoToPhtInputs,
  phtDateTimeToIso,
  todayPhtDateString,
  tstzRangeToPhtInputs,
} from "@/lib/time-slots";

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

function formatPhp(centavos: number): string {
  return `PHP ${(centavos / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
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
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<FacilitiesCacheData>(FACILITIES_CACHE_KEY);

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
  const [canManage, setCanManage] = useState(() => initialCached?.canManage ?? true);
  const [canRequestOwn, setCanRequestOwn] = useState(
    () => initialCached?.canRequestOwn ?? false
  );
  const [userMinistryId, setUserMinistryId] = useState<string | null>(
    () => initialCached?.userMinistryId ?? null
  );
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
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

  // Edit Facility modal
  const [editingFac, setEditingFac] = useState<FacilityRow | null>(null);
  const [editFacName, setEditFacName] = useState("");
  const [editFacCapacity, setEditFacCapacity] = useState("");
  const [editFacFeePhp, setEditFacFeePhp] = useState("0");
  const [editFacPublic, setEditFacPublic] = useState(true);
  const [editFacBusy, setEditFacBusy] = useState(false);
  const [editFacError, setEditFacError] = useState<string | null>(null);

  // Create Event form
  const [eventTitle, setEventTitle] = useState("");
  const [eventDesc, setEventDesc] = useState("");
  const [eventDate, setEventDate] = useState(() => todayPhtDateString());
  const [eventStart, setEventStart] = useState("09:00");
  const [eventEnd, setEventEnd] = useState("11:00");
  const [eventFacilityId, setEventFacilityId] = useState("");
  const [eventMinistryId, setEventMinistryId] = useState("");
  const [eventPublic, setEventPublic] = useState(true);
  const [eventCreating, setEventCreating] = useState(false);

  // Edit Event modal
  const [editingEvent, setEditingEvent] = useState<ParishEventRow | null>(null);
  const [editEventTitle, setEditEventTitle] = useState("");
  const [editEventDesc, setEditEventDesc] = useState("");
  const [editEventDate, setEditEventDate] = useState(() => todayPhtDateString());
  const [editEventStart, setEditEventStart] = useState("09:00");
  const [editEventEnd, setEditEventEnd] = useState("11:00");
  const [editEventFacilityId, setEditEventFacilityId] = useState("");
  const [editEventMinistryId, setEditEventMinistryId] = useState("");
  const [editEventPublic, setEditEventPublic] = useState(true);
  const [editEventBusy, setEditEventBusy] = useState(false);
  const [editEventError, setEditEventError] = useState<string | null>(null);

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
  const [resStart, setResStart] = useState("09:00");
  const [resEnd, setResEnd] = useState("11:00");
  const [resApproveNow, setResApproveNow] = useState(false);
  const [resCreating, setResCreating] = useState(false);

  // Approve Reservation modal
  const [approvingRes, setApprovingRes] = useState<ReservationRow | null>(null);
  const [approveDate, setApproveDate] = useState(() => todayPhtDateString());
  const [approveStart, setApproveStart] = useState("09:00");
  const [approveEnd, setApproveEnd] = useState("11:00");
  const [approveBusy, setApproveBusy] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);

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
        router.push("/admin/login");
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
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editingFac && !editingEvent && !approvingRes) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingFac && !editFacBusy) setEditingFac(null);
        if (editingEvent && !editEventBusy) setEditingEvent(null);
        if (approvingRes && !approveBusy) setApprovingRes(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingFac, editFacBusy, editingEvent, editEventBusy, approvingRes, approveBusy]);

  async function handleCreateFacility(e: React.FormEvent) {
    e.preventDefault();
    if (facCreating) return;
    setFacError(null);
    setFacNotice(null);

    const feePhp = Number(facFeePhp || "0");
    if (Number.isNaN(feePhp) || feePhp < 0) {
      setFacError("Suggested fee must be a valid non-negative number.");
      return;
    }
    const capacityVal = facCapacity.trim() ? Number(facCapacity.trim()) : null;
    if (capacityVal !== null && (!Number.isInteger(capacityVal) || capacityVal <= 0)) {
      setFacError("Capacity must be a positive whole number.");
      return;
    }

    setFacCreating(true);
    try {
      const res = await fetch("/api/admin/facilities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: facName,
          capacity: capacityVal,
          suggestedFeeCentavos: Math.round(feePhp * 100),
          isPublicBookable: facPublic,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to create facility";
        setFacError(msg);
        toast.error(msg);
        return;
      }
      setFacName("");
      setFacCapacity("");
      setFacFeePhp("0");
      setFacPublic(true);
      setFacNotice("Parish facility added.");
      toast.success("Parish facility added.");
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
    setEditingFac(f);
  }

  async function submitEditFacility(e: React.FormEvent) {
    e.preventDefault();
    if (!editingFac || editFacBusy) return;
    setEditFacError(null);

    const feePhp = Number(editFacFeePhp || "0");
    if (Number.isNaN(feePhp) || feePhp < 0) {
      setEditFacError("Suggested fee must be a non-negative number.");
      return;
    }
    const cap = editFacCapacity.trim() ? Number(editFacCapacity.trim()) : null;
    if (cap !== null && (!Number.isInteger(cap) || cap <= 0)) {
      setEditFacError("Capacity must be a positive whole number.");
      return;
    }

    setEditFacBusy(true);
    try {
      const res = await fetch(`/api/admin/facilities/${editingFac.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editFacName,
          capacity: cap,
          suggestedFeeCentavos: Math.round(feePhp * 100),
          isPublicBookable: editFacPublic,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update facility";
        setEditFacError(msg);
        toast.error(msg);
        return;
      }
      setEditingFac(null);
      setFacError(null);
      setFacNotice("Facility updated.");
      toast.success("Facility updated.");
      await load();
    } finally {
      setEditFacBusy(false);
    }
  }

  async function publishEvent(e: React.FormEvent) {
    e.preventDefault();
    if (eventCreating) return;
    setEventError(null);
    setEventNotice(null);

    const startsAt = phtDateTimeToIso(eventDate, eventStart);
    const endsAt = phtDateTimeToIso(eventDate, eventEnd);
    if (!startsAt || !endsAt) {
      setEventError("Enter a valid PHT date and start/end time for the parish event.");
      return;
    }
    if (new Date(endsAt) <= new Date(startsAt)) {
      setEventError("Event end time must be strictly after start time.");
      return;
    }

    setEventCreating(true);
    try {
      const res = await fetch("/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: eventTitle,
          description: eventDesc,
          startsAt,
          endsAt,
          facilityId: eventFacilityId || null,
          ministryId: eventMinistryId || null,
          isPublic: eventPublic,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to publish parish event";
        setEventError(msg);
        toast.error(msg);
        return;
      }
      setEventTitle("");
      setEventDesc("");
      setEventNotice("Parish event published.");
      toast.success("Parish event published.");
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
    setEditEventStart(inputs.startTime);
    setEditEventEnd(inputs.endTime);
    setEditEventFacilityId(ev.facilityId ?? "");
    setEditEventMinistryId(ev.ministryId ?? "");
    setEditEventPublic(ev.isPublic);
    setEditEventError(null);
    setEditingEvent(ev);
  }

  async function submitEditEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEvent || editEventBusy) return;
    setEditEventError(null);

    const startsAt = phtDateTimeToIso(editEventDate, editEventStart);
    const endsAt = phtDateTimeToIso(editEventDate, editEventEnd);
    if (!startsAt || !endsAt) {
      setEditEventError("Enter a valid PHT date and start/end time.");
      return;
    }
    if (new Date(endsAt) <= new Date(startsAt)) {
      setEditEventError("Event end time must be strictly after start time.");
      return;
    }

    setEditEventBusy(true);
    try {
      const res = await fetch(`/api/admin/events/${editingEvent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editEventTitle,
          description: editEventDesc,
          startsAt,
          endsAt,
          facilityId: editEventFacilityId || null,
          ministryId: editEventMinistryId || null,
          isPublic: editEventPublic,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update parish event";
        setEditEventError(msg);
        toast.error(msg);
        return;
      }
      setEditingEvent(null);
      setEventError(null);
      setEventNotice("Parish event updated.");
      toast.success("Parish event updated.");
      await load();
    } finally {
      setEditEventBusy(false);
    }
  }

  async function handleCreateReservation(e: React.FormEvent) {
    e.preventDefault();
    if (resCreating) return;
    setResError(null);
    setResNotice(null);

    const startIso = phtDateTimeToIso(resDate, resStart);
    const endIso = phtDateTimeToIso(resDate, resEnd);
    if (!startIso || !endIso) {
      setResError("Enter a valid PHT date and start/end time for the reservation.");
      return;
    }
    if (new Date(endIso) <= new Date(startIso)) {
      setResError("Reservation end time must be strictly after start time.");
      return;
    }

    setResCreating(true);
    try {
      const res = await fetch("/api/admin/facilities/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId: resFacilityId,
          ministryId: resMinistryId || null,
          requesterName: resRequesterName,
          requesterPhone: resRequesterPhone,
          requesterEmail: resRequesterEmail.trim() || null,
          purpose: resPurpose,
          startIso,
          endIso,
          approveImmediately: canManage ? resApproveNow : false,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        reservation?: { trackingCode: string; status: string };
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to create facility reservation";
        setResError(msg);
        toast.error(msg);
        return;
      }
      setResRequesterName("");
      setResRequesterPhone("");
      setResRequesterEmail("");
      setResPurpose("");
      setResApproveNow(false);
      const msg = `Reservation ${data.reservation?.trackingCode ?? ""} created (${data.reservation?.status ?? "PENDING_APPROVAL"}).`;
      setResNotice(msg);
      toast.success(msg);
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
    setApproveStart(inputs.startTime);
    setApproveEnd(inputs.endTime);
    setApproveError(null);
    setApprovingRes(r);
  }

  async function submitApproveReservation(e: React.FormEvent) {
    e.preventDefault();
    if (!approvingRes || approveBusy) return;
    setApproveError(null);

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
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to approve facility reservation";
        setApproveError(msg);
        toast.error(msg);
        return;
      }
      const code = approvingRes.trackingCode;
      setApprovingRes(null);
      setResError(null);
      const msg = `Reservation ${code} approved and slot locked.`;
      setResNotice(msg);
      toast.success(msg);
      await load();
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
      await load();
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

  return (
    <div className="space-y-8">
      {loadError && (
        <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
          {loadError}
        </p>
      )}

      <Card
        eyebrow="Venues & Spaces"
        title="Parish Facilities & Venues"
        subtitle="Configure parish halls, chapels, capacity, suggested fees, and public booking availability."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form onSubmit={handleCreateFacility} className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="fac-name" className="mb-1 block text-xs font-medium text-ink">
                Facility Name
              </label>
              <input
                id="fac-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="Facility Name"
                value={facName}
                onChange={(e) => setFacName(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="fac-capacity" className="mb-1 block text-xs font-medium text-ink">
                Capacity (optional)
              </label>
              <input
                id="fac-capacity"
                type="number"
                min="1"
                step="1"
                placeholder="Capacity"
                value={facCapacity}
                onChange={(e) => setFacCapacity(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="fac-fee" className="mb-1 block text-xs font-medium text-ink">
                Suggested Fee (PHP)
              </label>
              <input
                id="fac-fee"
                type="number"
                min="0"
                step="0.01"
                value={facFeePhp}
                onChange={(e) => setFacFeePhp(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div className="flex items-end pb-2.5">
              <label htmlFor="fac-public" className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  id="fac-public"
                  type="checkbox"
                  checked={facPublic}
                  onChange={(e) => setFacPublic(e.target.checked)}
                  className="h-4 w-4 rounded border-chiseled"
                />
                Publicly Bookable
              </label>
            </div>
            <div className="flex items-end">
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
            {facError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                {facError}
              </p>
            )}
            {facNotice && (
              <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
                {facNotice}
              </p>
            )}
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

      <Card
        eyebrow="Parish Calendar"
        title="Parish Events"
        subtitle="Publish and manage liturgical and community events shown on the public Facilities & Events page."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form onSubmit={publishEvent} className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="event-title" className="mb-1 block text-xs font-medium text-ink">
                Event Title
              </label>
              <input
                id="event-title"
                type="text"
                required
                minLength={2}
                placeholder="Event Title"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="event-date" className="mb-1 block text-xs font-medium text-ink">
                Event Date (PHT)
              </label>
              <input
                id="event-date"
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="event-start" className="mb-1 block text-xs font-medium text-ink">
                Start Time (PHT)
              </label>
              <input
                id="event-start"
                type="time"
                required
                value={eventStart}
                onChange={(e) => setEventStart(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="event-end" className="mb-1 block text-xs font-medium text-ink">
                End Time (PHT)
              </label>
              <input
                id="event-end"
                type="time"
                required
                value={eventEnd}
                onChange={(e) => setEventEnd(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="event-facility" className="mb-1 block text-xs font-medium text-ink">
                Venue (optional)
              </label>
              <select
                id="event-facility"
                value={eventFacilityId}
                onChange={(e) => setEventFacilityId(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                <option value="">No specific venue</option>
                {activeFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="event-ministry" className="mb-1 block text-xs font-medium text-ink">
                Host Ministry (optional)
              </label>
              <select
                id="event-ministry"
                value={eventMinistryId}
                onChange={(e) => setEventMinistryId(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                <option value="">Parish-wide</option>
                {ministries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="event-desc" className="mb-1 block text-xs font-medium text-ink">
                Event Description
              </label>
              <input
                id="event-desc"
                type="text"
                required
                minLength={2}
                placeholder="Description"
                value={eventDesc}
                onChange={(e) => setEventDesc(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label htmlFor="event-public" className="flex items-center gap-2 pb-2 text-xs font-medium text-ink">
                <input
                  id="event-public"
                  type="checkbox"
                  checked={eventPublic}
                  onChange={(e) => setEventPublic(e.target.checked)}
                  className="h-4 w-4 rounded border-chiseled"
                />
                Public
              </label>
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
            {eventError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                {eventError}
              </p>
            )}
            {eventNotice && (
              <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
                {eventNotice}
              </p>
            )}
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
              const timeSummary =
                !Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())
                  ? `${formatDatePht(s)} · ${formatTimePht(s)}–${formatTimePht(e)} PHT`
                  : ev.startsAt;
              return (
                <li key={ev.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-medium text-ink">{ev.title}</strong>
                      <StatusBadge status={ev.isPublic ? "ACTIVE" : "PENDING"} />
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

      <Card
        eyebrow="Venue Queue"
        title="Facility Reservations Queue (Conflict-Protected)"
        subtitle="Create walk-in or ministry reservations and approve, complete, decline, cancel, or remove bookings safely."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {(canManage || canRequestOwn) && (
          <form onSubmit={handleCreateReservation} className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="res-facility" className="mb-1 block text-xs font-medium text-ink">
                Facility Venue
              </label>
              <select
                id="res-facility"
                required
                value={resFacilityId}
                onChange={(e) => setResFacilityId(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                {activeFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="res-ministry" className="mb-1 block text-xs font-medium text-ink">
                Ministry (optional)
              </label>
              <select
                id="res-ministry"
                disabled={!canManage}
                value={!canManage ? (userMinistryId ?? "") : resMinistryId}
                onChange={(e) => setResMinistryId(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5 disabled:bg-limestone"
              >
                {canManage && <option value="">Personal / Parishioner Request</option>}
                {ministries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="res-requester" className="mb-1 block text-xs font-medium text-ink">
                Requester Name
              </label>
              <input
                id="res-requester"
                type="text"
                required
                minLength={2}
                placeholder="Requester Full Name"
                value={resRequesterName}
                onChange={(e) => setResRequesterName(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="res-phone" className="mb-1 block text-xs font-medium text-ink">
                Requester Phone
              </label>
              <input
                id="res-phone"
                type="tel"
                required
                minLength={5}
                placeholder="+63 917 000 0000"
                value={resRequesterPhone}
                onChange={(e) => setResRequesterPhone(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="res-email" className="mb-1 block text-xs font-medium text-ink">
                Requester Email (optional)
              </label>
              <input
                id="res-email"
                type="email"
                placeholder="requester@example.com"
                value={resRequesterEmail}
                onChange={(e) => setResRequesterEmail(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="res-date" className="mb-1 block text-xs font-medium text-ink">
                Reservation Date (PHT)
              </label>
              <input
                id="res-date"
                type="date"
                required
                value={resDate}
                onChange={(e) => setResDate(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="res-start" className="mb-1 block text-xs font-medium text-ink">
                Start Time (PHT)
              </label>
              <input
                id="res-start"
                type="time"
                required
                value={resStart}
                onChange={(e) => setResStart(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="res-end" className="mb-1 block text-xs font-medium text-ink">
                End Time (PHT)
              </label>
              <input
                id="res-end"
                type="time"
                required
                value={resEnd}
                onChange={(e) => setResEnd(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="res-purpose" className="mb-1 block text-xs font-medium text-ink">
                Purpose
              </label>
              <input
                id="res-purpose"
                type="text"
                required
                minLength={3}
                placeholder="Reservation Purpose"
                value={resPurpose}
                onChange={(e) => setResPurpose(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            {canManage && (
              <div className="flex items-end pb-2">
                <label htmlFor="res-approve-now" className="flex items-center gap-2 text-xs font-medium text-ink">
                  <input
                    id="res-approve-now"
                    type="checkbox"
                    checked={resApproveNow}
                    onChange={(e) => setResApproveNow(e.target.checked)}
                    className="h-4 w-4 rounded border-chiseled"
                  />
                  Approve immediately
                </label>
              </div>
            )}
            <div className="flex items-end">
              <button
                type="submit"
                disabled={resCreating || activeFacilities.length === 0}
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
            {resError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                {resError}
              </p>
            )}
            {resNotice && (
              <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
                {resNotice}
              </p>
            )}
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
                  const isTerminal = r.status === "COMPLETED";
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
                          {isTerminal ? (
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

      {editingFac && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editFacBusy) setEditingFac(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-facility-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-facility-title" className="font-serif text-xl font-normal text-ink">
              Edit Facility
            </h2>
            <form onSubmit={submitEditFacility} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-fac-name" className="mb-1 block text-xs font-medium text-ink">
                  Facility Name
                </label>
                <input
                  id="edit-fac-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={editFacName}
                  onChange={(e) => setEditFacName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-fac-capacity" className="mb-1 block text-xs font-medium text-ink">
                    Capacity (optional)
                  </label>
                  <input
                    id="edit-fac-capacity"
                    type="number"
                    min="1"
                    step="1"
                    value={editFacCapacity}
                    onChange={(e) => setEditFacCapacity(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fac-fee" className="mb-1 block text-xs font-medium text-ink">
                    Suggested Fee (PHP)
                  </label>
                  <input
                    id="edit-fac-fee"
                    type="number"
                    min="0"
                    step="0.01"
                    value={editFacFeePhp}
                    onChange={(e) => setEditFacFeePhp(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <label htmlFor="edit-fac-public" className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  id="edit-fac-public"
                  type="checkbox"
                  checked={editFacPublic}
                  onChange={(e) => setEditFacPublic(e.target.checked)}
                  className="h-4 w-4 rounded border-chiseled"
                />
                Publicly Bookable
              </label>

              {editFacError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {editFacError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editFacBusy}
                  onClick={() => setEditingFac(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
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
          </div>
        </div>
      )}

      {editingEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editEventBusy) setEditingEvent(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-event-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-event-title" className="font-serif text-xl font-normal text-ink">
              Edit Parish Event
            </h2>
            <form onSubmit={submitEditEvent} className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="edit-ev-title" className="mb-1 block text-xs font-medium text-ink">
                  Event Title
                </label>
                <input
                  id="edit-ev-title"
                  type="text"
                  required
                  minLength={2}
                  value={editEventTitle}
                  onChange={(e) => setEditEventTitle(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-ev-date" className="mb-1 block text-xs font-medium text-ink">
                  Event Date (PHT)
                </label>
                <input
                  id="edit-ev-date"
                  type="date"
                  required
                  value={editEventDate}
                  onChange={(e) => setEditEventDate(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="edit-ev-start" className="mb-1 block text-xs font-medium text-ink">
                    Start (PHT)
                  </label>
                  <input
                    id="edit-ev-start"
                    type="time"
                    required
                    value={editEventStart}
                    onChange={(e) => setEditEventStart(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="edit-ev-end" className="mb-1 block text-xs font-medium text-ink">
                    End (PHT)
                  </label>
                  <input
                    id="edit-ev-end"
                    type="time"
                    required
                    value={editEventEnd}
                    onChange={(e) => setEditEventEnd(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="edit-ev-facility" className="mb-1 block text-xs font-medium text-ink">
                  Venue (optional)
                </label>
                <select
                  id="edit-ev-facility"
                  value={editEventFacilityId}
                  onChange={(e) => setEditEventFacilityId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="">No specific venue</option>
                  {activeFacilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-ev-ministry" className="mb-1 block text-xs font-medium text-ink">
                  Ministry (optional)
                </label>
                <select
                  id="edit-ev-ministry"
                  value={editEventMinistryId}
                  onChange={(e) => setEditEventMinistryId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="">Parish-wide</option>
                  {ministries.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="edit-ev-desc" className="mb-1 block text-xs font-medium text-ink">
                  Description
                </label>
                <textarea
                  id="edit-ev-desc"
                  rows={3}
                  required
                  minLength={2}
                  value={editEventDesc}
                  onChange={(e) => setEditEventDesc(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <label htmlFor="edit-ev-public" className="flex items-center gap-2 text-xs font-medium text-ink sm:col-span-2">
                <input
                  id="edit-ev-public"
                  type="checkbox"
                  checked={editEventPublic}
                  onChange={(e) => setEditEventPublic(e.target.checked)}
                  className="h-4 w-4 rounded border-chiseled"
                />
                Publicly Visible
              </label>

              {editEventError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep sm:col-span-2"
                >
                  {editEventError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
                <button
                  type="button"
                  disabled={editEventBusy}
                  onClick={() => setEditingEvent(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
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
          </div>
        </div>
      )}

      {approvingRes && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!approveBusy) setApprovingRes(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-res-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="approve-res-title" className="font-serif text-xl font-normal text-ink">
              Approve Facility Reservation ({approvingRes.trackingCode})
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              {approvingRes.facilityName ?? "Facility"} · {approvingRes.requesterName}
            </p>
            <form onSubmit={submitApproveReservation} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="approve-res-date" className="mb-1 block text-xs font-medium text-ink">
                  Confirmed Date (PHT)
                </label>
                <input
                  id="approve-res-date"
                  type="date"
                  required
                  value={approveDate}
                  onChange={(e) => setApproveDate(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="approve-res-start" className="mb-1 block text-xs font-medium text-ink">
                    Start Time (PHT)
                  </label>
                  <input
                    id="approve-res-start"
                    type="time"
                    required
                    value={approveStart}
                    onChange={(e) => setApproveStart(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="approve-res-end" className="mb-1 block text-xs font-medium text-ink">
                    End Time (PHT)
                  </label>
                  <input
                    id="approve-res-end"
                    type="time"
                    required
                    value={approveEnd}
                    onChange={(e) => setApproveEnd(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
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
                  onClick={() => setApprovingRes(null)}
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
                      <span>Saving...</span>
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
