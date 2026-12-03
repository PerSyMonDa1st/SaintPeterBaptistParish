"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
import { todayPhtDateString } from "@/lib/time-slots";

interface ScheduleRow {
  id: string;
  title: string;
  dayOfWeek: number | null;
  specialDate: string | null;
  startTimePht: string;
  language: string;
  isLivestreamed: boolean;
  isActive: boolean;
}

interface IntentionRow {
  id: string;
  trackingCode: string;
  massScheduleId: string | null;
  targetMassDate: string;
  targetMassTime: string;
  intentionType: string;
  offeredFor: string;
  requestedByName: string;
  requestedByEmail: string | null;
  stipendCentavos: number;
  donationId: string | null;
  status: string;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatScheduleTiming(s: ScheduleRow): string {
  const dayLabel =
    s.specialDate !== null
      ? `Special (${s.specialDate})`
      : s.dayOfWeek !== null
        ? WEEKDAYS[s.dayOfWeek] ?? `Day ${s.dayOfWeek}`
        : "Daily";
  return `${dayLabel} · ${s.startTimePht.slice(0, 5)} PHT · ${s.language}`;
}

interface MassesCacheData {
  schedules: ScheduleRow[];
  intentions: IntentionRow[];
  canManage: boolean;
}

const MASSES_CACHE_KEY = "admin:masses";

export default function AdminMassesPage() {
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<MassesCacheData>(MASSES_CACHE_KEY);

  const [schedules, setSchedules] = useState<ScheduleRow[]>(
    () => initialCached?.schedules ?? []
  );
  const [intentions, setIntentions] = useState<IntentionRow[]>(
    () => initialCached?.intentions ?? []
  );
  const [canManage, setCanManage] = useState(() => initialCached?.canManage ?? true);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [schedNotice, setSchedNotice] = useState<string | null>(null);
  const [intError, setIntError] = useState<string | null>(null);
  const [intNotice, setIntNotice] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  // Schedule create form
  const [schedTitle, setSchedTitle] = useState("");
  const [schedDay, setSchedDay] = useState<string>("0");
  const [schedSpecialDate, setSchedSpecialDate] = useState("");
  const [schedTime, setSchedTime] = useState("09:00");
  const [schedLanguage, setSchedLanguage] = useState("Tagalog");
  const [schedLivestreamed, setSchedLivestreamed] = useState(false);
  const [schedCreating, setSchedCreating] = useState(false);

  // Edit Schedule modal
  const [editingSched, setEditingSched] = useState<ScheduleRow | null>(null);
  const [editSchedTitle, setEditSchedTitle] = useState("");
  const [editSchedDay, setEditSchedDay] = useState<string>("");
  const [editSchedSpecialDate, setEditSchedSpecialDate] = useState("");
  const [editSchedTime, setEditSchedTime] = useState("09:00");
  const [editSchedLang, setEditSchedLang] = useState("Tagalog");
  const [editSchedLive, setEditSchedLive] = useState(false);
  const [editSchedBusy, setEditSchedBusy] = useState(false);
  const [editSchedError, setEditSchedError] = useState<string | null>(null);

  // Printable sheet filter
  const [sheetDate, setSheetDate] = useState(() => todayPhtDateString());
  const [sheetScheduleId, setSheetScheduleId] = useState("");

  // Walk-in Mass Intention form
  const [intScheduleId, setIntScheduleId] = useState("");
  const [intDate, setIntDate] = useState(() => todayPhtDateString());
  const [intTime, setIntTime] = useState("09:00");
  const [intType, setIntType] = useState("THANKSGIVING");
  const [intOfferedFor, setIntOfferedFor] = useState("");
  const [intRequester, setIntRequester] = useState("");
  const [intEmail, setIntEmail] = useState("");
  const [intStipendPhp, setIntStipendPhp] = useState("0");
  const [intConfirmNow, setIntConfirmNow] = useState(false);
  const [intCreating, setIntCreating] = useState(false);

  // Edit Intention modal
  const [editingInt, setEditingInt] = useState<IntentionRow | null>(null);
  const [editIntScheduleId, setEditIntScheduleId] = useState("");
  const [editIntDate, setEditIntDate] = useState("");
  const [editIntTime, setEditIntTime] = useState("09:00");
  const [editIntType, setEditIntType] = useState("THANKSGIVING");
  const [editIntOfferedFor, setEditIntOfferedFor] = useState("");
  const [editIntRequester, setEditIntRequester] = useState("");
  const [editIntEmail, setEditIntEmail] = useState("");
  const [editIntStipendPhp, setEditIntStipendPhp] = useState("0");
  const [editIntBusy, setEditIntBusy] = useState(false);
  const [editIntError, setEditIntError] = useState<string | null>(null);

  // Shared ConfirmDialog state
  const [confirmState, setConfirmState] = useState<
    | { kind: "TOGGLE_SCHEDULE"; sched: ScheduleRow }
    | { kind: "DELETE_SCHEDULE"; sched: ScheduleRow }
    | { kind: "OFFER_INTENTION"; item: IntentionRow }
    | { kind: "CANCEL_INTENTION"; item: IntentionRow }
    | { kind: "DELETE_INTENTION"; item: IntentionRow }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    if (getCached<MassesCacheData>(MASSES_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/masses/schedules");
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setLoadError(errJson.error ?? "Failed to load Mass schedules and intentions");
        return;
      }
      const data = (await res.json()) as {
        schedules: ScheduleRow[];
        intentions: IntentionRow[];
        canManage?: boolean;
      };
      const payload: MassesCacheData = {
        schedules: data.schedules ?? [],
        intentions: data.intentions ?? [],
        canManage: data.canManage ?? true,
      };
      setCached(MASSES_CACHE_KEY, payload);
      setSchedules(payload.schedules);
      setIntentions(payload.intentions);
      setCanManage(payload.canManage);
    } catch {
      setLoadError("Network error while loading Masses workspace");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editingSched && !editingInt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingSched && !editSchedBusy) setEditingSched(null);
        if (editingInt && !editIntBusy) setEditingInt(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingSched, editSchedBusy, editingInt, editIntBusy]);

  async function handleCreateSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (schedCreating) return;
    setSchedError(null);
    setSchedNotice(null);
    setSchedCreating(true);
    try {
      const res = await fetch("/api/admin/masses/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: schedTitle,
          dayOfWeek: schedDay === "" ? null : Number(schedDay),
          specialDate: schedSpecialDate.trim() || null,
          startTimePht: schedTime,
          language: schedLanguage,
          isLivestreamed: schedLivestreamed,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to create Mass schedule";
        setSchedError(msg);
        toast.error(msg);
        return;
      }
      setSchedTitle("");
      setSchedSpecialDate("");
      setSchedLivestreamed(false);
      setSchedNotice("Mass schedule added.");
      toast.success("Mass schedule added.");
      await load();
    } catch {
      const msg = "Network error while adding Mass schedule";
      setSchedError(msg);
      toast.error(msg);
    } finally {
      setSchedCreating(false);
    }
  }

  function openEditSchedule(s: ScheduleRow) {
    setEditSchedTitle(s.title);
    setEditSchedDay(s.dayOfWeek !== null ? String(s.dayOfWeek) : "");
    setEditSchedSpecialDate(s.specialDate ?? "");
    setEditSchedTime(s.startTimePht.slice(0, 5));
    setEditSchedLang(s.language);
    setEditSchedLive(s.isLivestreamed);
    setEditSchedError(null);
    setEditingSched(s);
  }

  async function submitEditSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSched || editSchedBusy) return;
    setEditSchedBusy(true);
    setEditSchedError(null);
    try {
      const res = await fetch(`/api/admin/masses/schedules/${editingSched.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editSchedTitle,
          dayOfWeek: editSchedDay === "" ? null : Number(editSchedDay),
          specialDate: editSchedSpecialDate.trim() || null,
          startTimePht: editSchedTime,
          language: editSchedLang,
          isLivestreamed: editSchedLive,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update Mass schedule";
        setEditSchedError(msg);
        toast.error(msg);
        return;
      }
      setEditingSched(null);
      setSchedError(null);
      setSchedNotice("Mass schedule updated.");
      toast.success("Mass schedule updated.");
      await load();
    } catch {
      const msg = "Network error while updating Mass schedule";
      setEditSchedError(msg);
      toast.error(msg);
    } finally {
      setEditSchedBusy(false);
    }
  }

  async function handleCreateIntention(e: React.FormEvent) {
    e.preventDefault();
    if (intCreating) return;
    setIntError(null);
    setIntNotice(null);

    const stipendNum = Number(intStipendPhp || "0");
    if (Number.isNaN(stipendNum) || stipendNum < 0) {
      setIntError("Stipend amount must be a valid non-negative number.");
      return;
    }

    setIntCreating(true);
    try {
      const res = await fetch("/api/admin/masses/intentions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          massScheduleId: intScheduleId || null,
          targetMassDate: intDate,
          targetMassTime: intTime,
          intentionType: intType,
          offeredFor: intOfferedFor,
          requestedByName: intRequester,
          requestedByEmail: intEmail.trim() || null,
          stipendCentavos: Math.round(stipendNum * 100),
          confirmImmediately: intConfirmNow,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        intention?: { trackingCode: string; status: string };
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to record Mass intention";
        setIntError(msg);
        toast.error(msg);
        return;
      }
      setIntOfferedFor("");
      setIntRequester("");
      setIntEmail("");
      setIntStipendPhp("0");
      setIntConfirmNow(false);
      const msg = `Mass intention ${data.intention?.trackingCode ?? ""} recorded.`;
      setIntNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while recording Mass intention";
      setIntError(msg);
      toast.error(msg);
    } finally {
      setIntCreating(false);
    }
  }

  async function confirmIntentionDirect(id: string) {
    if (busyRowId) return;
    setIntError(null);
    setIntNotice(null);
    setBusyRowId(id);
    try {
      const res = await fetch(`/api/admin/masses/intentions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CONFIRMED" }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to confirm Mass intention";
        setIntError(msg);
        toast.error(msg);
        return;
      }
      setIntNotice("Mass intention confirmed.");
      toast.success("Mass intention confirmed.");
      await load();
    } catch {
      const msg = "Network error while confirming Mass intention";
      setIntError(msg);
      toast.error(msg);
    } finally {
      setBusyRowId(null);
    }
  }

  function openEditIntention(item: IntentionRow) {
    setEditIntScheduleId(item.massScheduleId ?? "");
    setEditIntDate(item.targetMassDate);
    setEditIntTime(item.targetMassTime.slice(0, 5));
    setEditIntType(item.intentionType);
    setEditIntOfferedFor(item.offeredFor);
    setEditIntRequester(item.requestedByName);
    setEditIntEmail(item.requestedByEmail ?? "");
    setEditIntStipendPhp((item.stipendCentavos / 100).toFixed(2));
    setEditIntError(null);
    setEditingInt(item);
  }

  async function submitEditIntention(e: React.FormEvent) {
    e.preventDefault();
    if (!editingInt || editIntBusy) return;
    setEditIntError(null);

    const stipendNum = Number(editIntStipendPhp || "0");
    if (Number.isNaN(stipendNum) || stipendNum < 0) {
      setEditIntError("Stipend amount must be a valid non-negative number.");
      return;
    }

    setEditIntBusy(true);
    try {
      const res = await fetch(`/api/admin/masses/intentions/${editingInt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          massScheduleId: editIntScheduleId || null,
          targetMassDate: editIntDate,
          targetMassTime: editIntTime,
          intentionType: editIntType,
          offeredFor: editIntOfferedFor,
          requestedByName: editIntRequester,
          requestedByEmail: editIntEmail.trim() || null,
          stipendCentavos: Math.round(stipendNum * 100),
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update Mass intention";
        setEditIntError(msg);
        toast.error(msg);
        return;
      }
      setEditingInt(null);
      setIntError(null);
      setIntNotice("Mass intention updated.");
      toast.success("Mass intention updated.");
      await load();
    } catch {
      const msg = "Network error while updating Mass intention";
      setEditIntError(msg);
      toast.error(msg);
    } finally {
      setEditIntBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      let msg = "";
      let targetScope: "sched" | "int" = "int";

      if (confirmState.kind === "TOGGLE_SCHEDULE") {
        targetScope = "sched";
        const nextActive = !confirmState.sched.isActive;
        res = await fetch(`/api/admin/masses/schedules/${confirmState.sched.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextActive }),
        });
        msg = `Mass schedule "${confirmState.sched.title}" ${nextActive ? "enabled" : "disabled"}.`;
      } else if (confirmState.kind === "DELETE_SCHEDULE") {
        targetScope = "sched";
        res = await fetch(`/api/admin/masses/schedules/${confirmState.sched.id}`, {
          method: "DELETE",
        });
        msg = `Mass schedule "${confirmState.sched.title}" deleted.`;
      } else if (confirmState.kind === "DELETE_INTENTION") {
        res = await fetch(`/api/admin/masses/intentions/${confirmState.item.id}`, {
          method: "DELETE",
        });
        msg = `Mass intention ${confirmState.item.trackingCode} deleted.`;
      } else {
        const nextStatus = confirmState.kind === "OFFER_INTENTION" ? "OFFERED" : "CANCELLED";
        res = await fetch(`/api/admin/masses/intentions/${confirmState.item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        msg = `Mass intention ${confirmState.item.trackingCode} marked ${nextStatus.toLowerCase()}.`;
      }

      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const errMsg = data.error ?? "Operation failed";
        setConfirmError(errMsg);
        toast.error(errMsg);
        return;
      }
      setConfirmState(null);
      if (targetScope === "sched") {
        setSchedError(null);
        setSchedNotice(msg);
      } else {
        setIntError(null);
        setIntNotice(msg);
      }
      toast.success(msg);
      await load();
    } catch {
      const errMsg = "Network error while performing action";
      setConfirmError(errMsg);
      toast.error(errMsg);
    } finally {
      setConfirmBusy(false);
    }
  }

  const activeSchedules = schedules.filter((s) => s.isActive);
  const sheetPdfHref = `/api/admin/mass-intentions/sheet?date=${encodeURIComponent(sheetDate)}${
    sheetScheduleId ? `&massScheduleId=${encodeURIComponent(sheetScheduleId)}` : ""
  }&format=pdf`;

  let dialogTitle = "";
  let dialogDesc = "";
  let dialogConfirm = "Confirm";
  let dialogTone: "danger" | "primary" = "danger";

  if (confirmState?.kind === "TOGGLE_SCHEDULE") {
    dialogTitle = confirmState.sched.isActive ? "Disable Mass Schedule" : "Enable Mass Schedule";
    dialogDesc = confirmState.sched.isActive
      ? `Disable "${confirmState.sched.title}" from active parish Mass offerings?`
      : `Re-enable "${confirmState.sched.title}" on the active schedule?`;
    dialogConfirm = confirmState.sched.isActive ? "Confirm Disable" : "Confirm Enable";
    dialogTone = confirmState.sched.isActive ? "danger" : "primary";
  } else if (confirmState?.kind === "DELETE_SCHEDULE") {
    dialogTitle = "Delete Mass Schedule";
    dialogDesc = `Permanently delete "${confirmState.sched.title}"? Referenced schedules cannot be deleted.`;
    dialogConfirm = "Confirm Deletion";
  } else if (confirmState?.kind === "OFFER_INTENTION") {
    dialogTitle = "Mark Mass Intention Offered";
    dialogDesc = `Mark intention ${confirmState.item.trackingCode} ("${confirmState.item.offeredFor}") as OFFERED? Offered intentions are final.`;
    dialogConfirm = "Confirm Offered";
    dialogTone = "primary";
  } else if (confirmState?.kind === "CANCEL_INTENTION") {
    dialogTitle = "Cancel Mass Intention";
    dialogDesc = `Cancel intention ${confirmState.item.trackingCode} ("${confirmState.item.offeredFor}") and notify the requester?`;
    dialogConfirm = "Confirm Cancellation";
  } else if (confirmState?.kind === "DELETE_INTENTION") {
    dialogTitle = "Delete Mass Intention";
    dialogDesc = `Permanently delete intention ${confirmState.item.trackingCode} ("${confirmState.item.offeredFor}")?`;
    dialogConfirm = "Confirm Deletion";
  }

  return (
    <div className="space-y-8">
      {loadError && (
        <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
          {loadError}
        </p>
      )}

      <Card
        eyebrow="Liturgical Timetable"
        title="Mass Schedules"
        subtitle="Configure recurring weekly Masses or special liturgical feast dates shown across public schedules."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form onSubmit={handleCreateSchedule} className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label htmlFor="sched-title" className="mb-1 block text-xs font-medium text-ink">
                Schedule Title
              </label>
              <input
                id="sched-title"
                type="text"
                required
                minLength={2}
                placeholder="Sunday Solemn High Mass"
                value={schedTitle}
                onChange={(e) => setSchedTitle(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="sched-day" className="mb-1 block text-xs font-medium text-ink">
                Day of Week
              </label>
              <select
                id="sched-day"
                value={schedDay}
                onChange={(e) => setSchedDay(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                <option value="">Special / Date-Only</option>
                {WEEKDAYS.map((label, idx) => (
                  <option key={label} value={String(idx)}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sched-special-date" className="mb-1 block text-xs font-medium text-ink">
                Special Date (optional)
              </label>
              <input
                id="sched-special-date"
                type="date"
                value={schedSpecialDate}
                onChange={(e) => setSchedSpecialDate(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="sched-time" className="mb-1 block text-xs font-medium text-ink">
                Start Time (PHT)
              </label>
              <input
                id="sched-time"
                type="time"
                required
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="sched-language" className="mb-1 block text-xs font-medium text-ink">
                Language
              </label>
              <input
                id="sched-language"
                type="text"
                required
                minLength={2}
                value={schedLanguage}
                onChange={(e) => setSchedLanguage(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div className="flex items-end pb-2 lg:col-span-2">
              <label htmlFor="sched-live" className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  id="sched-live"
                  type="checkbox"
                  checked={schedLivestreamed}
                  onChange={(e) => setSchedLivestreamed(e.target.checked)}
                  className="h-4 w-4 rounded border-chiseled"
                />
                Typically Livestreamed
              </label>
            </div>
            <div className="flex items-end lg:col-span-4">
              <button
                type="submit"
                disabled={schedCreating}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {schedCreating ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Saving...</span>
                  </>
                ) : (
                  "Add Mass Schedule"
                )}
              </button>
            </div>
          </form>
        )}

        {(schedError || schedNotice) && (
          <div className="mb-4 space-y-2">
            {schedError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                {schedError}
              </p>
            )}
            {schedNotice && (
              <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
                {schedNotice}
              </p>
            )}
          </div>
        )}

        {loading ? (
          <SectionLoader label="Loading Mass schedules..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {schedules.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No Mass schedules configured yet.
            </li>
          ) : (
            schedules.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0 flex flex-wrap items-center gap-2">
                  <strong className="font-medium text-ink">{s.title}</strong>
                  <span className="text-xs text-muted-stone">· {formatScheduleTiming(s)}</span>
                  {s.isLivestreamed && (
                    <span className="rounded-full border border-chiseled bg-travertine px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                      Livestreamed
                    </span>
                  )}
                  <StatusBadge status={s.isActive ? "ACTIVE" : "INACTIVE"} />
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditSchedule(s)}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-travertine"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "TOGGLE_SCHEDULE", sched: s });
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-brass-deep px-3.5 py-1.5 text-xs font-semibold text-walnut-ink hover:opacity-90"
                    >
                      {s.isActive ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "DELETE_SCHEDULE", sched: s });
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
        eyebrow="Sacristy Printout"
        title="Printable Celebrant Mass Intention Sheet"
        subtitle="Export a clean PDF sheet grouped by Mass time for the altar celebrant."
      >
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <div>
            <label htmlFor="sheet-date" className="mb-1 block text-xs font-medium text-ink">
              Mass Date (PHT)
            </label>
            <input
              id="sheet-date"
              type="date"
              value={sheetDate}
              onChange={(e) => setSheetDate(e.target.value)}
              className="rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="sheet-schedule" className="mb-1 block text-xs font-medium text-ink">
              Mass Schedule Filter
            </label>
            <select
              id="sheet-schedule"
              value={sheetScheduleId}
              onChange={(e) => setSheetScheduleId(e.target.value)}
              className="rounded-xl border px-3.5 py-2.5"
            >
              <option value="">All Mass Times</option>
              {activeSchedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.startTimePht.slice(0, 5)})
                </option>
              ))}
            </select>
          </div>
          <a
            href={sheetPdfHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
          >
            Print Celebrant Sheet PDF
          </a>
        </div>
      </Card>

      <Card
        eyebrow="Liturgical Requests"
        title="Mass Intentions Queue"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form onSubmit={handleCreateIntention} className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="int-schedule" className="mb-1 block text-xs font-medium text-ink">
                Mass Schedule (optional)
              </label>
              <select
                id="int-schedule"
                value={intScheduleId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setIntScheduleId(sid);
                  const found = schedules.find((s) => s.id === sid);
                  if (found) setIntTime(found.startTimePht.slice(0, 5));
                }}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                <option value="">Custom Mass time</option>
                {activeSchedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.startTimePht.slice(0, 5)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="int-date" className="mb-1 block text-xs font-medium text-ink">
                Mass Date (PHT)
              </label>
              <input
                id="int-date"
                type="date"
                required
                value={intDate}
                onChange={(e) => setIntDate(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="int-time" className="mb-1 block text-xs font-medium text-ink">
                Mass Time (PHT)
              </label>
              <input
                id="int-time"
                type="time"
                required
                value={intTime}
                onChange={(e) => setIntTime(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="int-type" className="mb-1 block text-xs font-medium text-ink">
                Intention Type
              </label>
              <select
                id="int-type"
                value={intType}
                onChange={(e) => setIntType(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                <option value="THANKSGIVING">THANKSGIVING</option>
                <option value="SOUL">SOUL</option>
                <option value="PETITION">PETITION</option>
                <option value="HEALING">HEALING</option>
                <option value="BIRTHDAY">BIRTHDAY</option>
                <option value="ANNIVERSARY">ANNIVERSARY</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="int-offered-for" className="mb-1 block text-xs font-medium text-ink">
                Offered For
              </label>
              <input
                id="int-offered-for"
                type="text"
                required
                minLength={2}
                placeholder="Names / Intention Offered For"
                value={intOfferedFor}
                onChange={(e) => setIntOfferedFor(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="int-requester" className="mb-1 block text-xs font-medium text-ink">
                Requested By
              </label>
              <input
                id="int-requester"
                type="text"
                required
                minLength={2}
                placeholder="Requester Full Name"
                value={intRequester}
                onChange={(e) => setIntRequester(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="int-email" className="mb-1 block text-xs font-medium text-ink">
                Requester Email (optional)
              </label>
              <input
                id="int-email"
                type="email"
                placeholder="requester@example.com"
                value={intEmail}
                onChange={(e) => setIntEmail(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="int-stipend" className="mb-1 block text-xs font-medium text-ink">
                Stipend (PHP)
              </label>
              <input
                id="int-stipend"
                type="number"
                min="0"
                step="0.01"
                value={intStipendPhp}
                onChange={(e) => setIntStipendPhp(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div className="flex items-end pb-2 sm:col-span-2">
              <label htmlFor="int-confirm-now" className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  id="int-confirm-now"
                  type="checkbox"
                  checked={intConfirmNow}
                  onChange={(e) => setIntConfirmNow(e.target.checked)}
                  className="h-4 w-4 rounded border-chiseled"
                />
                Confirm intention immediately
              </label>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={intCreating}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {intCreating ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Saving...</span>
                  </>
                ) : (
                  "Add Mass Intention"
                )}
              </button>
            </div>
          </form>
        )}

        {(intError || intNotice) && (
          <div className="mb-4 space-y-2">
            {intError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                {intError}
              </p>
            )}
            {intNotice && (
              <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
                {intNotice}
              </p>
            )}
          </div>
        )}

        {loading ? (
          <SectionLoader label="Loading Mass intentions..." rows={3} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-3 pr-4 font-semibold">Date &amp; Time</th>
                <th className="py-3 pr-4 font-semibold">Type</th>
                <th className="py-3 pr-4 font-semibold">Offered For</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                {canManage && <th className="py-3 font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {intentions.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="py-8 text-center text-muted-stone">
                    No Mass intentions queued right now.
                  </td>
                </tr>
              ) : (
                intentions.map((i) => {
                  const isTerminal = i.status === "OFFERED";
                  const rowBusy = busyRowId === i.id;
                  return (
                    <tr key={i.id} className="transition-colors hover:bg-limestone">
                      <td className="tabular-nums py-3 pr-4 whitespace-nowrap text-ink">
                        <div>
                          {i.targetMassDate} {i.targetMassTime.slice(0, 5)}
                        </div>
                        <div className="font-mono text-[11px] text-muted-stone">{i.trackingCode}</div>
                      </td>
                      <td className="py-3 pr-4 font-medium text-umber">{i.intentionType}</td>
                      <td className="py-3 pr-4 text-ink">
                        {i.offeredFor}{" "}
                        <span className="text-muted-stone">({i.requestedByName})</span>
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={i.status} />
                      </td>
                      {canManage && (
                        <td className="py-3">
                          {isTerminal ? (
                            <span className="text-xs font-medium text-muted-stone">Finalized</span>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {(i.status === "PENDING_APPROVAL" || i.status === "CANCELLED") && (
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  onClick={() => void confirmIntentionDirect(i.id)}
                                  className="inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90 disabled:opacity-60"
                                >
                                  {rowBusy ? (
                                    <>
                                      <Spinner className="h-3 w-3" />
                                      <span>Confirming...</span>
                                    </>
                                  ) : (
                                    "Confirm"
                                  )}
                                </button>
                              )}
                              {i.status === "CONFIRMED" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmError(null);
                                    setConfirmState({ kind: "OFFER_INTENTION", item: i });
                                  }}
                                  className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                                >
                                  Mark Offered
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditIntention(i)}
                                className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                              >
                                Edit
                              </button>
                              {i.status !== "CANCELLED" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmError(null);
                                    setConfirmState({ kind: "CANCEL_INTENTION", item: i });
                                  }}
                                  className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                                >
                                  Cancel
                                </button>
                              )}
                              {i.donationId === null && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmError(null);
                                    setConfirmState({ kind: "DELETE_INTENTION", item: i });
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

      {editingSched && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editSchedBusy) setEditingSched(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-sched-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-sched-title" className="font-serif text-xl font-normal text-ink">
              Edit Mass Schedule
            </h2>
            <form onSubmit={submitEditSchedule} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-sched-title-input" className="mb-1 block text-xs font-medium text-ink">
                  Schedule Title
                </label>
                <input
                  id="edit-sched-title-input"
                  type="text"
                  required
                  minLength={2}
                  value={editSchedTitle}
                  onChange={(e) => setEditSchedTitle(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-sched-day" className="mb-1 block text-xs font-medium text-ink">
                    Day of Week
                  </label>
                  <select
                    id="edit-sched-day"
                    value={editSchedDay}
                    onChange={(e) => setEditSchedDay(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  >
                    <option value="">Special / Date-Only</option>
                    {WEEKDAYS.map((label, idx) => (
                      <option key={label} value={String(idx)}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-sched-date" className="mb-1 block text-xs font-medium text-ink">
                    Special Date (optional)
                  </label>
                  <input
                    id="edit-sched-date"
                    type="date"
                    value={editSchedSpecialDate}
                    onChange={(e) => setEditSchedSpecialDate(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-sched-time" className="mb-1 block text-xs font-medium text-ink">
                    Start Time (PHT)
                  </label>
                  <input
                    id="edit-sched-time"
                    type="time"
                    required
                    value={editSchedTime}
                    onChange={(e) => setEditSchedTime(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="edit-sched-lang" className="mb-1 block text-xs font-medium text-ink">
                    Language
                  </label>
                  <input
                    id="edit-sched-lang"
                    type="text"
                    required
                    minLength={2}
                    value={editSchedLang}
                    onChange={(e) => setEditSchedLang(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <label htmlFor="edit-sched-live" className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  id="edit-sched-live"
                  type="checkbox"
                  checked={editSchedLive}
                  onChange={(e) => setEditSchedLive(e.target.checked)}
                  className="h-4 w-4 rounded border-chiseled"
                />
                Typically Livestreamed
              </label>

              {editSchedError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {editSchedError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editSchedBusy}
                  onClick={() => setEditingSched(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSchedBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {editSchedBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    "Save Schedule"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingInt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editIntBusy) setEditingInt(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-int-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-int-title" className="font-serif text-xl font-normal text-ink">
              Edit Mass Intention ({editingInt.trackingCode})
            </h2>
            <form onSubmit={submitEditIntention} className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <label htmlFor="edit-int-date" className="mb-1 block text-xs font-medium text-ink">
                  Mass Date (PHT)
                </label>
                <input
                  id="edit-int-date"
                  type="date"
                  required
                  value={editIntDate}
                  onChange={(e) => setEditIntDate(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-int-time" className="mb-1 block text-xs font-medium text-ink">
                  Mass Time (PHT)
                </label>
                <input
                  id="edit-int-time"
                  type="time"
                  required
                  value={editIntTime}
                  onChange={(e) => setEditIntTime(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-int-type" className="mb-1 block text-xs font-medium text-ink">
                  Intention Type
                </label>
                <select
                  id="edit-int-type"
                  value={editIntType}
                  onChange={(e) => setEditIntType(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="THANKSGIVING">THANKSGIVING</option>
                  <option value="SOUL">SOUL</option>
                  <option value="PETITION">PETITION</option>
                  <option value="HEALING">HEALING</option>
                  <option value="BIRTHDAY">BIRTHDAY</option>
                  <option value="ANNIVERSARY">ANNIVERSARY</option>
                </select>
              </div>
              <div>
                <label htmlFor="edit-int-sched" className="mb-1 block text-xs font-medium text-ink">
                  Mass Schedule (optional)
                </label>
                <select
                  id="edit-int-sched"
                  value={editIntScheduleId}
                  onChange={(e) => setEditIntScheduleId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="">Custom Mass time</option>
                  {activeSchedules.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.startTimePht.slice(0, 5)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="edit-int-offered" className="mb-1 block text-xs font-medium text-ink">
                  Offered For
                </label>
                <input
                  id="edit-int-offered"
                  type="text"
                  required
                  minLength={2}
                  value={editIntOfferedFor}
                  onChange={(e) => setEditIntOfferedFor(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-int-requester" className="mb-1 block text-xs font-medium text-ink">
                  Requested By
                </label>
                <input
                  id="edit-int-requester"
                  type="text"
                  required
                  minLength={2}
                  value={editIntRequester}
                  onChange={(e) => setEditIntRequester(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-int-email" className="mb-1 block text-xs font-medium text-ink">
                  Requester Email (optional)
                </label>
                <input
                  id="edit-int-email"
                  type="email"
                  value={editIntEmail}
                  onChange={(e) => setEditIntEmail(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="edit-int-stipend" className="mb-1 block text-xs font-medium text-ink">
                  Stipend (PHP)
                </label>
                <input
                  id="edit-int-stipend"
                  type="number"
                  min="0"
                  step="0.01"
                  value={editIntStipendPhp}
                  onChange={(e) => setEditIntStipendPhp(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              {editIntError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep sm:col-span-2"
                >
                  {editIntError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
                <button
                  type="button"
                  disabled={editIntBusy}
                  onClick={() => setEditingInt(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editIntBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {editIntBusy ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    "Save Intention"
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
        description={dialogDesc}
        confirmLabel={dialogConfirm}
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
