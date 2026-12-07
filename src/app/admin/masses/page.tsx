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
  Input,
  Select,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import { formatPhp } from "@/lib/finance/centavos";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isValidEmail,
  isValidIsoDate,
  isValidTimeHhMm,
  omitFieldError,
  parseApiFormError,
  parseNonNegativeCentavos,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";

type ScheduleField = "title" | "dayOfWeek" | "specialDate" | "startTimePht" | "language";
type IntentionField =
  | "massScheduleId"
  | "targetMassDate"
  | "targetMassTime"
  | "intentionType"
  | "offeredFor"
  | "requestedByName"
  | "requestedByEmail"
  | "stipendCentavos";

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
  paymentStatus?: string;
  donationId: string | null;
  donationStatus?: string | null;
  externalPaymentRef?: string | null;
  receiptId?: string | null;
  orNumber?: string | null;
  receiptStatus?: string | null;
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
const MASSES_SECTIONS = ["schedules", "sheet", "intentions"] as const;

export default function AdminMassesPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canRead = sessionUser ? hasCapability(sessionUser.role, "masses:read") : false;
  const canManageCap = sessionUser ? hasCapability(sessionUser.role, "masses:manage") : false;
  const initialCached = canRead ? getCached<MassesCacheData>(MASSES_CACHE_KEY) : undefined;

  const [schedules, setSchedules] = useState<ScheduleRow[]>(
    () => initialCached?.schedules ?? []
  );
  const [intentions, setIntentions] = useState<IntentionRow[]>(
    () => initialCached?.intentions ?? []
  );
  const [canManage, setCanManage] = useState(() => initialCached?.canManage ?? canManageCap);
  const [loading, setLoading] = useState(canRead && !initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, selectSection] = useWorkspaceSection(MASSES_SECTIONS);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [schedNotice, setSchedNotice] = useState<string | null>(null);
  const [intError, setIntError] = useState<string | null>(null);
  const [intNotice, setIntNotice] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  // Schedule create form
  const [schedTitle, setSchedTitle] = useState("");
  const [schedMode, setSchedMode] = useState<"WEEKLY" | "SPECIAL">("WEEKLY");
  const [schedDay, setSchedDay] = useState<string>("0");
  const [schedSpecialDate, setSchedSpecialDate] = useState("");
  const [schedTime, setSchedTime] = useState("09:00");
  const [schedLanguage, setSchedLanguage] = useState("Tagalog");
  const [schedLivestreamed, setSchedLivestreamed] = useState(false);
  const [schedCreating, setSchedCreating] = useState(false);
  const [schedFieldErrors, setSchedFieldErrors] = useState<FieldErrors<ScheduleField>>({});

  // Edit Schedule modal
  const [editingSched, setEditingSched] = useState<ScheduleRow | null>(null);
  const [editSchedTitle, setEditSchedTitle] = useState("");
  const [editSchedMode, setEditSchedMode] = useState<"WEEKLY" | "SPECIAL">("WEEKLY");
  const [editSchedDay, setEditSchedDay] = useState<string>("");
  const [editSchedSpecialDate, setEditSchedSpecialDate] = useState("");
  const [editSchedTime, setEditSchedTime] = useState("09:00");
  const [editSchedLang, setEditSchedLang] = useState("Tagalog");
  const [editSchedLive, setEditSchedLive] = useState(false);
  const [editSchedBusy, setEditSchedBusy] = useState(false);
  const [editSchedError, setEditSchedError] = useState<string | null>(null);
  const [editSchedFieldErrors, setEditSchedFieldErrors] = useState<FieldErrors<ScheduleField>>({});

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
  const [intIssueCashReceipt, setIntIssueCashReceipt] = useState(false);
  const [showAwaitingPayment, setShowAwaitingPayment] = useState(false);
  const [intCreating, setIntCreating] = useState(false);
  const [intFieldErrors, setIntFieldErrors] = useState<FieldErrors<IntentionField>>({});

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
  const [editIntFieldErrors, setEditIntFieldErrors] = useState<FieldErrors<IntentionField>>({});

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
    if (!canRead) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setLoadError(null);
    if (getCached<MassesCacheData>(MASSES_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/masses/schedules");
      if (res.status === 401) {
        redirectToAdminLogin();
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
        canManage: data.canManage ?? canManageCap,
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
  }, [canRead, canManageCap]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateSchedule(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (schedCreating) return;
    const formEl = e.currentTarget;
    setSchedError(null);
    setSchedNotice(null);

    const trimmedTitle = schedTitle.trim();
    const trimmedLang = schedLanguage.trim();
    const trimmedSpecial = schedSpecialDate.trim();
    const nextErrors: FieldErrors<ScheduleField> = {};

    if (trimmedTitle.length < 2 || trimmedTitle.length > 120) {
      nextErrors.title = "Schedule title must be 2 to 120 characters.";
    }
    if (schedMode === "SPECIAL") {
      if (!isValidIsoDate(trimmedSpecial)) {
        nextErrors.specialDate = "Please choose a valid Special Date.";
      }
    }
    if (!isValidTimeHhMm(schedTime)) {
      nextErrors.startTimePht = "Please enter a valid start time (HH:MM).";
    }
    if (trimmedLang.length < 2 || trimmedLang.length > 40) {
      nextErrors.language = "Language must be 2 to 40 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setSchedFieldErrors(nextErrors);
      setSchedError(nextErrors.specialDate ?? "Please review the highlighted fields below.");
      focusFirstInvalidField(formEl);
      return;
    }

    setSchedFieldErrors({});
    setSchedCreating(true);
    try {
      const res = await fetch("/api/admin/masses/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          dayOfWeek: schedMode === "WEEKLY" ? Number(schedDay || "0") : null,
          specialDate: schedMode === "SPECIAL" ? trimmedSpecial : null,
          startTimePht: schedTime.trim(),
          language: trimmedLang,
          isLivestreamed: schedLivestreamed,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<ScheduleField>(data, {
          fallback: "Failed to create Mass schedule",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            title: "title",
            dayOfWeek: "dayOfWeek",
            specialDate: "specialDate",
            startTimePht: "startTimePht",
            language: "language",
          },
        });
        setSchedFieldErrors(parsed.fieldErrors);
        setSchedError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setSchedFieldErrors({});
      setSchedTitle("");
      setSchedSpecialDate("");
      setSchedLivestreamed(false);
      setSchedNotice("Mass schedule added.");
      toast.success("Mass schedule added.");
      invalidateCache("admin:livestreams");
      invalidateCache("admin:audit");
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
    const isSpecial = Boolean(s.specialDate);
    setEditSchedMode(isSpecial ? "SPECIAL" : "WEEKLY");
    setEditSchedDay(s.dayOfWeek !== null ? String(s.dayOfWeek) : "0");
    setEditSchedSpecialDate(s.specialDate ?? "");
    setEditSchedTime(s.startTimePht.slice(0, 5));
    setEditSchedLang(s.language);
    setEditSchedLive(s.isLivestreamed);
    setEditSchedError(null);
    setEditSchedFieldErrors({});
    setEditingSched(s);
  }

  async function submitEditSchedule(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingSched || editSchedBusy) return;
    const formEl = e.currentTarget;
    setEditSchedError(null);

    const trimmedTitle = editSchedTitle.trim();
    const trimmedLang = editSchedLang.trim();
    const trimmedSpecial = editSchedSpecialDate.trim();
    const nextErrors: FieldErrors<ScheduleField> = {};

    if (trimmedTitle.length < 2 || trimmedTitle.length > 120) {
      nextErrors.title = "Schedule title must be 2 to 120 characters.";
    }
    if (editSchedMode === "SPECIAL") {
      if (!isValidIsoDate(trimmedSpecial)) {
        nextErrors.specialDate = "Please choose a valid Special Date.";
      }
    }
    if (!isValidTimeHhMm(editSchedTime)) {
      nextErrors.startTimePht = "Please enter a valid start time (HH:MM).";
    }
    if (trimmedLang.length < 2 || trimmedLang.length > 40) {
      nextErrors.language = "Language must be 2 to 40 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setEditSchedFieldErrors(nextErrors);
      setEditSchedError(
        nextErrors.specialDate ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setEditSchedFieldErrors({});
    setEditSchedBusy(true);
    try {
      const res = await fetch(`/api/admin/masses/schedules/${editingSched.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          dayOfWeek: editSchedMode === "WEEKLY" ? Number(editSchedDay || "0") : null,
          specialDate: editSchedMode === "SPECIAL" ? trimmedSpecial : null,
          startTimePht: editSchedTime.trim(),
          language: trimmedLang,
          isLivestreamed: editSchedLive,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<ScheduleField>(data, {
          fallback: "Failed to update Mass schedule",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            title: "title",
            dayOfWeek: "dayOfWeek",
            specialDate: "specialDate",
            startTimePht: "startTimePht",
            language: "language",
          },
        });
        setEditSchedFieldErrors(parsed.fieldErrors);
        setEditSchedError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setEditSchedFieldErrors({});
      setEditingSched(null);
      setSchedError(null);
      setSchedNotice("Mass schedule updated.");
      toast.success("Mass schedule updated.");
      invalidateCache("admin:livestreams");
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while updating Mass schedule";
      setEditSchedError(msg);
      toast.error(msg);
    } finally {
      setEditSchedBusy(false);
    }
  }

  async function handleCreateIntention(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (intCreating) return;
    const formEl = e.currentTarget;
    setIntError(null);
    setIntNotice(null);

    const trimmedOffered = intOfferedFor.trim();
    const trimmedReq = intRequester.trim();
    const trimmedEmail = intEmail.trim();
    const nextErrors: FieldErrors<IntentionField> = {};

    if (!isValidIsoDate(intDate)) {
      nextErrors.targetMassDate = "Please enter a valid Mass date.";
    }
    if (!isValidTimeHhMm(intTime)) {
      nextErrors.targetMassTime = "Please enter a valid Mass time (HH:MM).";
    }
    if (trimmedOffered.length < 2 || trimmedOffered.length > 500) {
      nextErrors.offeredFor = "Offered For must be 2 to 500 characters.";
    }
    if (trimmedReq.length < 2 || trimmedReq.length > 160) {
      nextErrors.requestedByName = "Requester name must be 2 to 160 characters.";
    }
    if (trimmedEmail) {
      if (trimmedEmail.length > 255) {
        nextErrors.requestedByEmail = "Email must be 255 characters or fewer.";
      } else if (!isValidEmail(trimmedEmail)) {
        nextErrors.requestedByEmail = "Please enter a valid email address.";
      }
    }
    const stipendCentavos = parseNonNegativeCentavos(intStipendPhp);
    if (stipendCentavos === null) {
      nextErrors.stipendCentavos = "Stipend amount must be a valid non-negative PHP value.";
    }

    if (Object.keys(nextErrors).length > 0 || stipendCentavos === null) {
      setIntFieldErrors(nextErrors);
      setIntError(
        nextErrors.stipendCentavos ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setIntFieldErrors({});
    setIntCreating(true);
    try {
      const res = await fetch("/api/admin/masses/intentions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          massScheduleId: intScheduleId || null,
          targetMassDate: intDate.trim(),
          targetMassTime: intTime.trim(),
          intentionType: intType,
          offeredFor: trimmedOffered,
          requestedByName: trimmedReq,
          requestedByEmail: trimmedEmail || null,
          stipendCentavos,
          confirmImmediately: intConfirmNow,
          issueCashReceipt: intIssueCashReceipt && stipendCentavos > 0,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
        intention?: { trackingCode: string; status: string };
      };
      if (!res.ok) {
        const parsed = parseApiFormError<IntentionField>(data, {
          fallback: "Failed to record Mass intention",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            massScheduleId: "massScheduleId",
            targetMassDate: "targetMassDate",
            targetMassTime: "targetMassTime",
            intentionType: "intentionType",
            offeredFor: "offeredFor",
            requestedByName: "requestedByName",
            requestedByEmail: "requestedByEmail",
            stipendCentavos: "stipendCentavos",
          },
        });
        setIntFieldErrors(parsed.fieldErrors);
        setIntError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setIntFieldErrors({});
      setIntOfferedFor("");
      setIntRequester("");
      setIntEmail("");
      setIntStipendPhp("0");
      setIntConfirmNow(false);
      setIntIssueCashReceipt(false);
      const msg = `Mass intention ${data.intention?.trackingCode ?? ""} recorded.`;
      setIntNotice(msg);
      toast.success(msg);
      invalidateCache("admin:audit");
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
        redirectToAdminLogin();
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
      invalidateCache("admin:audit");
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
    setEditIntFieldErrors({});
    setEditingInt(item);
  }

  async function submitEditIntention(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingInt || editIntBusy) return;
    const formEl = e.currentTarget;
    setEditIntError(null);

    const trimmedOffered = editIntOfferedFor.trim();
    const trimmedReq = editIntRequester.trim();
    const trimmedEmail = editIntEmail.trim();
    const nextErrors: FieldErrors<IntentionField> = {};

    if (!isValidIsoDate(editIntDate)) {
      nextErrors.targetMassDate = "Please enter a valid Mass date.";
    }
    if (!isValidTimeHhMm(editIntTime)) {
      nextErrors.targetMassTime = "Please enter a valid Mass time (HH:MM).";
    }
    if (trimmedOffered.length < 2 || trimmedOffered.length > 500) {
      nextErrors.offeredFor = "Offered For must be 2 to 500 characters.";
    }
    if (trimmedReq.length < 2 || trimmedReq.length > 160) {
      nextErrors.requestedByName = "Requester name must be 2 to 160 characters.";
    }
    if (trimmedEmail) {
      if (trimmedEmail.length > 255) {
        nextErrors.requestedByEmail = "Email must be 255 characters or fewer.";
      } else if (!isValidEmail(trimmedEmail)) {
        nextErrors.requestedByEmail = "Please enter a valid email address.";
      }
    }
    const stipendCentavos = parseNonNegativeCentavos(editIntStipendPhp);
    if (stipendCentavos === null) {
      nextErrors.stipendCentavos = "Stipend amount must be a valid non-negative PHP value.";
    }

    if (Object.keys(nextErrors).length > 0 || stipendCentavos === null) {
      setEditIntFieldErrors(nextErrors);
      setEditIntError(
        nextErrors.stipendCentavos ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setEditIntFieldErrors({});
    setEditIntBusy(true);
    try {
      const res = await fetch(`/api/admin/masses/intentions/${editingInt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          massScheduleId: editIntScheduleId || null,
          targetMassDate: editIntDate.trim(),
          targetMassTime: editIntTime.trim(),
          intentionType: editIntType,
          offeredFor: trimmedOffered,
          requestedByName: trimmedReq,
          requestedByEmail: trimmedEmail || null,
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
      };
      if (!res.ok) {
        const parsed = parseApiFormError<IntentionField>(data, {
          fallback: "Failed to update Mass intention",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            massScheduleId: "massScheduleId",
            targetMassDate: "targetMassDate",
            targetMassTime: "targetMassTime",
            intentionType: "intentionType",
            offeredFor: "offeredFor",
            requestedByName: "requestedByName",
            requestedByEmail: "requestedByEmail",
            stipendCentavos: "stipendCentavos",
          },
        });
        setEditIntFieldErrors(parsed.fieldErrors);
        setEditIntError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setEditIntFieldErrors({});
      setEditingInt(null);
      setIntError(null);
      setIntNotice("Mass intention updated.");
      toast.success("Mass intention updated.");
      invalidateCache("admin:audit");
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
        redirectToAdminLogin();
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
        invalidateCache("admin:livestreams");
      } else {
        setIntError(null);
        setIntNotice(msg);
      }
      invalidateCache("admin:audit");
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
  const sheetDateValid = isValidIsoDate(sheetDate);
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

  if (!canRead) {
    return (
      <AccessRestrictedCard message="You do not have permission to view parish Mass schedules or intentions." />
    );
  }

  const pendingIntentions = intentions.filter(
    (i) => i.status === "PENDING_APPROVAL" || i.status === "PENDING_REVIEW"
  ).length;

  return (
    <div className="space-y-8">
      <AdminWorkspaceBar
        eyebrow="Liturgy & Schedules"
        title="Mass Schedules & Intentions"
        subtitle="Manage weekly and special feast Mass times, print celebrant altar sheets, and review Mass intentions."
        activeSection={activeSection}
        onSelect={selectSection}
        sections={[
          { id: "schedules", label: "Mass Schedules", count: schedules.length },
          { id: "sheet", label: "Celebrant Sheet" },
          {
            id: "intentions",
            label: "Mass Intentions",
            count: intentions.length,
            tone: pendingIntentions > 0 ? "alert" : "default",
          },
        ]}
      />

      {loadError && <FormAlert tone="error">{loadError}</FormAlert>}

      {(activeSection === "all" || activeSection === "schedules") && (
      <Card
        eyebrow="Liturgical Timetable"
        title="Mass Schedules"
        subtitle="Configure recurring weekly Masses or special liturgical feast dates shown across public schedules."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form
            onSubmit={handleCreateSchedule}
            noValidate
            className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3"
          >
            <FormField
              id="sched-title"
              label="Schedule Title"
              required
              className="sm:col-span-2"
              error={schedFieldErrors.title}
            >
              <Input
                id="sched-title"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="Sunday Solemn High Mass"
                value={schedTitle}
                onChange={(e) => {
                  setSchedTitle(e.target.value);
                  setSchedFieldErrors((prev) => omitFieldError(prev, "title"));
                }}
                invalid={Boolean(schedFieldErrors.title)}
                aria-describedby={getFieldDescribedBy("sched-title", schedFieldErrors.title)}
              />
            </FormField>

            <FormField id="sched-mode" label="Schedule Type">
              <Select
                id="sched-mode"
                value={schedMode}
                onChange={(e) => {
                  const next = e.target.value as "WEEKLY" | "SPECIAL";
                  setSchedMode(next);
                  setSchedFieldErrors((prev) => omitFieldError(prev, "specialDate"));
                  if (next === "WEEKLY") {
                    setSchedSpecialDate("");
                    if (!schedDay) setSchedDay("0");
                  } else {
                    setSchedDay("");
                  }
                }}
              >
                <option value="WEEKLY">Recurring Weekly</option>
                <option value="SPECIAL">Special Date</option>
              </Select>
            </FormField>

            {schedMode === "WEEKLY" ? (
              <FormField
                id="sched-day"
                label="Day of Week"
                required
                error={schedFieldErrors.dayOfWeek}
              >
                <Select
                  id="sched-day"
                  value={schedDay}
                  onChange={(e) => {
                    setSchedDay(e.target.value);
                    setSchedFieldErrors((prev) => omitFieldError(prev, "dayOfWeek"));
                  }}
                  required
                  invalid={Boolean(schedFieldErrors.dayOfWeek)}
                  aria-describedby={getFieldDescribedBy("sched-day", schedFieldErrors.dayOfWeek)}
                >
                  {WEEKDAYS.map((label, idx) => (
                    <option key={label} value={String(idx)}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : (
              <FormField
                id="sched-special-date"
                label="Special Date"
                required
                error={schedFieldErrors.specialDate}
              >
                <Input
                  id="sched-special-date"
                  type="date"
                  required
                  value={schedSpecialDate}
                  onChange={(e) => {
                    setSchedSpecialDate(e.target.value);
                    setSchedFieldErrors((prev) => omitFieldError(prev, "specialDate"));
                  }}
                  invalid={Boolean(schedFieldErrors.specialDate)}
                  aria-describedby={getFieldDescribedBy(
                    "sched-special-date",
                    schedFieldErrors.specialDate
                  )}
                />
              </FormField>
            )}

            <FormField
              id="sched-time"
              label="Start Time (PHT)"
              required
              error={schedFieldErrors.startTimePht}
            >
              <Input
                id="sched-time"
                type="time"
                required
                value={schedTime}
                onChange={(e) => {
                  setSchedTime(e.target.value);
                  setSchedFieldErrors((prev) => omitFieldError(prev, "startTimePht"));
                }}
                invalid={Boolean(schedFieldErrors.startTimePht)}
                aria-describedby={getFieldDescribedBy("sched-time", schedFieldErrors.startTimePht)}
              />
            </FormField>

            <FormField
              id="sched-language"
              label="Language"
              required
              error={schedFieldErrors.language}
            >
              <Input
                id="sched-language"
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={schedLanguage}
                onChange={(e) => {
                  setSchedLanguage(e.target.value);
                  setSchedFieldErrors((prev) => omitFieldError(prev, "language"));
                }}
                invalid={Boolean(schedFieldErrors.language)}
                aria-describedby={getFieldDescribedBy(
                  "sched-language",
                  schedFieldErrors.language
                )}
              />
            </FormField>

            <CheckboxCard
              id="sched-live"
              label="Typically Livestreamed"
              wrapperClassName="sm:col-span-2"
              checked={schedLivestreamed}
              onChange={(e) => setSchedLivestreamed(e.target.checked)}
            />

            <div className="flex items-end justify-end sm:col-span-2 lg:col-span-1">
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
            {schedError && <FormAlert tone="error">{schedError}</FormAlert>}
            {schedNotice && <FormAlert tone="success">{schedNotice}</FormAlert>}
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
      )}

      {(activeSection === "all" || activeSection === "sheet") && (
      <Card
        eyebrow="Sacristy Printout"
        title="Printable Celebrant Mass Intention Sheet"
        subtitle="Export a clean PDF sheet grouped by Mass time for the altar celebrant."
      >
        <div className="flex flex-wrap items-start gap-3 text-sm">
          <FormField
            id="sheet-date"
            label="Mass Date (PHT)"
            error={!sheetDateValid ? "Select a valid date to print." : undefined}
          >
            <Input
              id="sheet-date"
              type="date"
              uiSize="sm"
              value={sheetDate}
              onChange={(e) => setSheetDate(e.target.value)}
              invalid={!sheetDateValid}
              aria-describedby={getFieldDescribedBy(
                "sheet-date",
                !sheetDateValid ? "Select a valid date to print." : undefined
              )}
            />
          </FormField>

          <FormField id="sheet-schedule" label="Mass Schedule Filter">
            <Select
              id="sheet-schedule"
              uiSize="sm"
              value={sheetScheduleId}
              onChange={(e) => setSheetScheduleId(e.target.value)}
            >
              <option value="">All Mass Times</option>
              {activeSchedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.startTimePht.slice(0, 5)})
                </option>
              ))}
            </Select>
          </FormField>

          <div className="pt-6">
            <a
              href={sheetPdfHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!sheetDateValid || undefined}
              onClick={(e) => {
                if (!sheetDateValid) e.preventDefault();
              }}
              className={`inline-flex min-h-10 items-center whitespace-nowrap rounded-full bg-umber px-5 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover ${
                !sheetDateValid ? "cursor-not-allowed opacity-50" : ""
              }`}
            >
              Print Celebrant Sheet PDF
            </a>
          </div>
        </div>
      </Card>
      )}

      {(activeSection === "all" || activeSection === "intentions") && (
      <Card
        eyebrow="Liturgical Requests"
        title="Mass Intentions Queue"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canManage && (
          <form
            onSubmit={handleCreateIntention}
            noValidate
            className="mb-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4"
          >
            <FormField
              id="int-schedule"
              label="Mass Schedule"
              optionalLabel="optional"
              error={intFieldErrors.massScheduleId}
            >
              <Select
                id="int-schedule"
                value={intScheduleId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setIntScheduleId(sid);
                  setIntFieldErrors((prev) => omitFieldError(prev, "massScheduleId"));
                  const found = schedules.find((s) => s.id === sid);
                  if (found) {
                    setIntTime(found.startTimePht.slice(0, 5));
                    setIntFieldErrors((prev) => omitFieldError(prev, "targetMassTime"));
                  }
                }}
                invalid={Boolean(intFieldErrors.massScheduleId)}
                aria-describedby={getFieldDescribedBy(
                  "int-schedule",
                  intFieldErrors.massScheduleId
                )}
              >
                <option value="">Custom Mass time</option>
                {activeSchedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.startTimePht.slice(0, 5)})
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              id="int-date"
              label="Mass Date (PHT)"
              required
              error={intFieldErrors.targetMassDate}
            >
              <Input
                id="int-date"
                type="date"
                required
                value={intDate}
                onChange={(e) => {
                  setIntDate(e.target.value);
                  setIntFieldErrors((prev) => omitFieldError(prev, "targetMassDate"));
                }}
                invalid={Boolean(intFieldErrors.targetMassDate)}
                aria-describedby={getFieldDescribedBy("int-date", intFieldErrors.targetMassDate)}
              />
            </FormField>

            <FormField
              id="int-time"
              label="Mass Time (PHT)"
              required
              error={intFieldErrors.targetMassTime}
            >
              <Input
                id="int-time"
                type="time"
                required
                value={intTime}
                onChange={(e) => {
                  setIntTime(e.target.value);
                  setIntFieldErrors((prev) => omitFieldError(prev, "targetMassTime"));
                }}
                invalid={Boolean(intFieldErrors.targetMassTime)}
                aria-describedby={getFieldDescribedBy("int-time", intFieldErrors.targetMassTime)}
              />
            </FormField>

            <FormField
              id="int-type"
              label="Intention Type"
              error={intFieldErrors.intentionType}
            >
              <Select
                id="int-type"
                value={intType}
                onChange={(e) => {
                  setIntType(e.target.value);
                  setIntFieldErrors((prev) => omitFieldError(prev, "intentionType"));
                }}
                invalid={Boolean(intFieldErrors.intentionType)}
                aria-describedby={getFieldDescribedBy("int-type", intFieldErrors.intentionType)}
              >
                <option value="THANKSGIVING">Thanksgiving</option>
                <option value="SOUL">Soul (Deceased)</option>
                <option value="PETITION">Petition</option>
                <option value="HEALING">Healing</option>
                <option value="BIRTHDAY">Birthday</option>
                <option value="ANNIVERSARY">Anniversary</option>
              </Select>
            </FormField>

            <FormField
              id="int-offered-for"
              label="Offered For"
              required
              className="sm:col-span-2"
              error={intFieldErrors.offeredFor}
            >
              <Input
                id="int-offered-for"
                type="text"
                required
                minLength={2}
                maxLength={500}
                placeholder="Names / Intention Offered For"
                value={intOfferedFor}
                onChange={(e) => {
                  setIntOfferedFor(e.target.value);
                  setIntFieldErrors((prev) => omitFieldError(prev, "offeredFor"));
                }}
                invalid={Boolean(intFieldErrors.offeredFor)}
                aria-describedby={getFieldDescribedBy(
                  "int-offered-for",
                  intFieldErrors.offeredFor
                )}
              />
            </FormField>

            <FormField
              id="int-requester"
              label="Requested By"
              required
              error={intFieldErrors.requestedByName}
            >
              <Input
                id="int-requester"
                type="text"
                required
                minLength={2}
                maxLength={160}
                placeholder="Requester Full Name"
                value={intRequester}
                onChange={(e) => {
                  setIntRequester(e.target.value);
                  setIntFieldErrors((prev) => omitFieldError(prev, "requestedByName"));
                }}
                invalid={Boolean(intFieldErrors.requestedByName)}
                aria-describedby={getFieldDescribedBy(
                  "int-requester",
                  intFieldErrors.requestedByName
                )}
              />
            </FormField>

            <FormField
              id="int-email"
              label="Requester Email"
              optionalLabel="optional"
              error={intFieldErrors.requestedByEmail}
            >
              <Input
                id="int-email"
                type="email"
                maxLength={255}
                placeholder="requester@example.com"
                value={intEmail}
                onChange={(e) => {
                  setIntEmail(e.target.value);
                  setIntFieldErrors((prev) => omitFieldError(prev, "requestedByEmail"));
                }}
                invalid={Boolean(intFieldErrors.requestedByEmail)}
                aria-describedby={getFieldDescribedBy(
                  "int-email",
                  intFieldErrors.requestedByEmail
                )}
              />
            </FormField>

            <FormField
              id="int-stipend"
              label="Stipend (PHP)"
              error={intFieldErrors.stipendCentavos}
            >
              <Input
                id="int-stipend"
                type="number"
                min="0"
                max={1_000_000_000}
                step="0.01"
                leftAdornment="₱"
                hideNumberSpinners
                value={intStipendPhp}
                onChange={(e) => {
                  setIntStipendPhp(e.target.value);
                  setIntFieldErrors((prev) => omitFieldError(prev, "stipendCentavos"));
                }}
                invalid={Boolean(intFieldErrors.stipendCentavos)}
                aria-describedby={getFieldDescribedBy(
                  "int-stipend",
                  intFieldErrors.stipendCentavos
                )}
                className="tabular-nums"
              />
            </FormField>

            <CheckboxCard
              id="int-confirm-now"
              label="Confirm intention immediately"
              wrapperClassName="sm:col-span-2"
              checked={intConfirmNow}
              onChange={(e) => setIntConfirmNow(e.target.checked)}
            />

            {Number(intStipendPhp) > 0 && (
              <CheckboxCard
                id="int-issue-receipt"
                label="Issue walk-in Cash Official Receipt"
                wrapperClassName="sm:col-span-2"
                checked={intIssueCashReceipt}
                onChange={(e) => setIntIssueCashReceipt(e.target.checked)}
              />
            )}

            <div className="flex items-end justify-end sm:col-span-2 lg:col-span-1">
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
            {intError && <FormAlert tone="error">{intError}</FormAlert>}
            {intNotice && <FormAlert tone="success">{intNotice}</FormAlert>}
          </div>
        )}

        {(() => {
          const awaitingCount = intentions.filter((i) => i.status === "AWAITING_PAYMENT").length;
          const visibleIntentions = showAwaitingPayment
            ? intentions
            : intentions.filter((i) => i.status !== "AWAITING_PAYMENT");
          return loading ? (
            <SectionLoader label="Loading Mass intentions..." rows={3} />
          ) : (
            <div className="space-y-3">
              {awaitingCount > 0 && (
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAwaitingPayment((v) => !v)}
                    className="rounded-full border border-chiseled bg-limestone px-3 py-1 text-xs font-medium text-muted-stone transition-colors hover:text-ink"
                  >
                    {showAwaitingPayment
                      ? `Hide awaiting payment (${awaitingCount})`
                      : `Show awaiting payment (${awaitingCount})`}
                  </button>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-chiseled text-muted-stone">
                    <tr>
                      <th className="py-3 pr-4 font-semibold">Date &amp; Time</th>
                      <th className="py-3 pr-4 font-semibold">Type</th>
                      <th className="py-3 pr-4 font-semibold">Offered For</th>
                      <th className="py-3 pr-4 font-semibold">Stipend / Payment</th>
                      <th className="py-3 pr-4 font-semibold">Status</th>
                      {canManage && <th className="py-3 font-semibold">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-parchment">
                    {visibleIntentions.length === 0 ? (
                      <tr>
                        <td colSpan={canManage ? 6 : 5} className="py-8 text-center text-muted-stone">
                          No Mass intentions queued right now.
                        </td>
                      </tr>
                    ) : (
                      visibleIntentions.map((i) => {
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
                            <td className="py-3 pr-4 whitespace-nowrap">
                              {i.stipendCentavos > 0 ? (
                                <div className="space-y-1">
                                  <div className="tabular-nums font-semibold text-ink">
                                    {formatPhp(i.stipendCentavos)}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {i.paymentStatus && i.paymentStatus !== "NOT_REQUIRED" && (
                                      <StatusBadge status={i.paymentStatus} />
                                    )}
                                    {i.receiptId && i.orNumber && (
                                      <a
                                        href={`/api/admin/receipts/${i.receiptId}/pdf`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-mono text-[11px] font-semibold text-olive underline decoration-olive/50 underline-offset-2 hover:text-ink"
                                      >
                                        {i.orNumber} PDF
                                      </a>
                                    )}
                                  </div>
                                  {i.externalPaymentRef && (
                                    <div className="font-mono text-[10px] text-muted-stone">
                                      Ref: {i.externalPaymentRef}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-stone">Free</span>
                              )}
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
                                    {(i.status === "PENDING_APPROVAL" ||
                                      i.status === "PENDING_REVIEW" ||
                                      i.status === "CANCELLED") && (
                                      <button
                                        type="button"
                                        disabled={Boolean(busyRowId)}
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
                                        disabled={Boolean(busyRowId)}
                                        onClick={() => {
                                          setConfirmError(null);
                                          setConfirmState({ kind: "OFFER_INTENTION", item: i });
                                        }}
                                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90 disabled:opacity-60"
                                      >
                                        Mark Offered
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={Boolean(busyRowId)}
                                      onClick={() => openEditIntention(i)}
                                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
                                    >
                                      Edit
                                    </button>
                                    {i.status !== "CANCELLED" && (
                                      <button
                                        type="button"
                                        disabled={Boolean(busyRowId)}
                                        onClick={() => {
                                          setConfirmError(null);
                                          setConfirmState({ kind: "CANCEL_INTENTION", item: i });
                                        }}
                                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90 disabled:opacity-60"
                                      >
                                        Cancel
                                      </button>
                                    )}
                                    {i.donationId === null && (
                                      <button
                                        type="button"
                                        disabled={Boolean(busyRowId)}
                                        onClick={() => {
                                          setConfirmError(null);
                                          setConfirmState({ kind: "DELETE_INTENTION", item: i });
                                        }}
                                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash disabled:opacity-60"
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
            </div>
          );
        })()}
      </Card>
      )}

      <FormModal
        open={editingSched !== null}
        title="Edit Mass Schedule"
        onClose={() => {
          setEditSchedFieldErrors({});
          setEditSchedError(null);
          setEditingSched(null);
        }}
        busy={editSchedBusy}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={editSchedBusy}
              onClick={() => {
                setEditSchedFieldErrors({});
                setEditSchedError(null);
                setEditingSched(null);
              }}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-sched-form"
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
          </>
        }
      >
        <form
          id="edit-sched-form"
          onSubmit={submitEditSchedule}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="edit-sched-title-input"
            label="Schedule Title"
            required
            error={editSchedFieldErrors.title}
          >
            <Input
              id="edit-sched-title-input"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={editSchedTitle}
              onChange={(e) => {
                setEditSchedTitle(e.target.value);
                setEditSchedFieldErrors((prev) => omitFieldError(prev, "title"));
              }}
              invalid={Boolean(editSchedFieldErrors.title)}
              aria-describedby={getFieldDescribedBy(
                "edit-sched-title-input",
                editSchedFieldErrors.title
              )}
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="edit-sched-mode" label="Schedule Type">
              <Select
                id="edit-sched-mode"
                value={editSchedMode}
                onChange={(e) => {
                  const next = e.target.value as "WEEKLY" | "SPECIAL";
                  setEditSchedMode(next);
                  setEditSchedFieldErrors((prev) => omitFieldError(prev, "specialDate"));
                  if (next === "WEEKLY") {
                    setEditSchedSpecialDate("");
                    if (!editSchedDay) setEditSchedDay("0");
                  } else {
                    setEditSchedDay("");
                  }
                }}
              >
                <option value="WEEKLY">Recurring Weekly</option>
                <option value="SPECIAL">Special Date</option>
              </Select>
            </FormField>

            {editSchedMode === "WEEKLY" ? (
              <FormField
                id="edit-sched-day"
                label="Day of Week"
                required
                error={editSchedFieldErrors.dayOfWeek}
              >
                <Select
                  id="edit-sched-day"
                  value={editSchedDay}
                  onChange={(e) => {
                    setEditSchedDay(e.target.value);
                    setEditSchedFieldErrors((prev) => omitFieldError(prev, "dayOfWeek"));
                  }}
                  required
                  invalid={Boolean(editSchedFieldErrors.dayOfWeek)}
                  aria-describedby={getFieldDescribedBy(
                    "edit-sched-day",
                    editSchedFieldErrors.dayOfWeek
                  )}
                >
                  {WEEKDAYS.map((label, idx) => (
                    <option key={label} value={String(idx)}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : (
              <FormField
                id="edit-sched-date"
                label="Special Date"
                required
                error={editSchedFieldErrors.specialDate}
              >
                <Input
                  id="edit-sched-date"
                  type="date"
                  required
                  value={editSchedSpecialDate}
                  onChange={(e) => {
                    setEditSchedSpecialDate(e.target.value);
                    setEditSchedFieldErrors((prev) => omitFieldError(prev, "specialDate"));
                  }}
                  invalid={Boolean(editSchedFieldErrors.specialDate)}
                  aria-describedby={getFieldDescribedBy(
                    "edit-sched-date",
                    editSchedFieldErrors.specialDate
                  )}
                />
              </FormField>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-sched-time"
              label="Start Time (PHT)"
              required
              error={editSchedFieldErrors.startTimePht}
            >
              <Input
                id="edit-sched-time"
                type="time"
                required
                value={editSchedTime}
                onChange={(e) => {
                  setEditSchedTime(e.target.value);
                  setEditSchedFieldErrors((prev) => omitFieldError(prev, "startTimePht"));
                }}
                invalid={Boolean(editSchedFieldErrors.startTimePht)}
                aria-describedby={getFieldDescribedBy(
                  "edit-sched-time",
                  editSchedFieldErrors.startTimePht
                )}
              />
            </FormField>

            <FormField
              id="edit-sched-lang"
              label="Language"
              required
              error={editSchedFieldErrors.language}
            >
              <Input
                id="edit-sched-lang"
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={editSchedLang}
                onChange={(e) => {
                  setEditSchedLang(e.target.value);
                  setEditSchedFieldErrors((prev) => omitFieldError(prev, "language"));
                }}
                invalid={Boolean(editSchedFieldErrors.language)}
                aria-describedby={getFieldDescribedBy(
                  "edit-sched-lang",
                  editSchedFieldErrors.language
                )}
              />
            </FormField>
          </div>

          <CheckboxCard
            id="edit-sched-live"
            label="Typically Livestreamed"
            checked={editSchedLive}
            onChange={(e) => setEditSchedLive(e.target.checked)}
          />

          {editSchedError && <FormAlert tone="error">{editSchedError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={editingInt !== null}
        title={
          editingInt
            ? `Edit Mass Intention (${editingInt.trackingCode})`
            : "Edit Mass Intention"
        }
        onClose={() => {
          setEditIntFieldErrors({});
          setEditIntError(null);
          setEditingInt(null);
        }}
        busy={editIntBusy}
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={editIntBusy}
              onClick={() => {
                setEditIntFieldErrors({});
                setEditIntError(null);
                setEditingInt(null);
              }}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-int-form"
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
          </>
        }
      >
        <form
          id="edit-int-form"
          onSubmit={submitEditIntention}
          noValidate
          className="grid gap-4 text-sm sm:grid-cols-2"
        >
          <FormField
            id="edit-int-date"
            label="Mass Date (PHT)"
            required
            error={editIntFieldErrors.targetMassDate}
          >
            <Input
              id="edit-int-date"
              type="date"
              required
              value={editIntDate}
              onChange={(e) => {
                setEditIntDate(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "targetMassDate"));
              }}
              invalid={Boolean(editIntFieldErrors.targetMassDate)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-date",
                editIntFieldErrors.targetMassDate
              )}
            />
          </FormField>

          <FormField
            id="edit-int-time"
            label="Mass Time (PHT)"
            required
            error={editIntFieldErrors.targetMassTime}
          >
            <Input
              id="edit-int-time"
              type="time"
              required
              value={editIntTime}
              onChange={(e) => {
                setEditIntTime(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "targetMassTime"));
              }}
              invalid={Boolean(editIntFieldErrors.targetMassTime)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-time",
                editIntFieldErrors.targetMassTime
              )}
            />
          </FormField>

          <FormField
            id="edit-int-type"
            label="Intention Type"
            error={editIntFieldErrors.intentionType}
          >
            <Select
              id="edit-int-type"
              value={editIntType}
              onChange={(e) => {
                setEditIntType(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "intentionType"));
              }}
              invalid={Boolean(editIntFieldErrors.intentionType)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-type",
                editIntFieldErrors.intentionType
              )}
            >
              <option value="THANKSGIVING">Thanksgiving</option>
              <option value="SOUL">Soul (Deceased)</option>
              <option value="PETITION">Petition</option>
              <option value="HEALING">Healing</option>
              <option value="BIRTHDAY">Birthday</option>
              <option value="ANNIVERSARY">Anniversary</option>
            </Select>
          </FormField>

          <FormField
            id="edit-int-sched"
            label="Mass Schedule"
            optionalLabel="optional"
            error={editIntFieldErrors.massScheduleId}
          >
            <Select
              id="edit-int-sched"
              value={editIntScheduleId}
              onChange={(e) => {
                setEditIntScheduleId(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "massScheduleId"));
              }}
              invalid={Boolean(editIntFieldErrors.massScheduleId)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-sched",
                editIntFieldErrors.massScheduleId
              )}
            >
              <option value="">Custom Mass time</option>
              {editingInt &&
                schedules
                  .filter((s) => s.isActive || s.id === editingInt.massScheduleId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.startTimePht.slice(0, 5)}){s.isActive ? "" : " — Inactive"}
                    </option>
                  ))}
            </Select>
          </FormField>

          <FormField
            id="edit-int-offered"
            label="Offered For"
            required
            className="sm:col-span-2"
            error={editIntFieldErrors.offeredFor}
          >
            <Input
              id="edit-int-offered"
              type="text"
              required
              minLength={2}
              maxLength={500}
              value={editIntOfferedFor}
              onChange={(e) => {
                setEditIntOfferedFor(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "offeredFor"));
              }}
              invalid={Boolean(editIntFieldErrors.offeredFor)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-offered",
                editIntFieldErrors.offeredFor
              )}
            />
          </FormField>

          <FormField
            id="edit-int-requester"
            label="Requested By"
            required
            error={editIntFieldErrors.requestedByName}
          >
            <Input
              id="edit-int-requester"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={editIntRequester}
              onChange={(e) => {
                setEditIntRequester(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "requestedByName"));
              }}
              invalid={Boolean(editIntFieldErrors.requestedByName)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-requester",
                editIntFieldErrors.requestedByName
              )}
            />
          </FormField>

          <FormField
            id="edit-int-email"
            label="Requester Email"
            optionalLabel="optional"
            error={editIntFieldErrors.requestedByEmail}
          >
            <Input
              id="edit-int-email"
              type="email"
              maxLength={255}
              value={editIntEmail}
              onChange={(e) => {
                setEditIntEmail(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "requestedByEmail"));
              }}
              invalid={Boolean(editIntFieldErrors.requestedByEmail)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-email",
                editIntFieldErrors.requestedByEmail
              )}
            />
          </FormField>

          <FormField
            id="edit-int-stipend"
            label="Stipend (PHP)"
            className="sm:col-span-2"
            error={editIntFieldErrors.stipendCentavos}
          >
            <Input
              id="edit-int-stipend"
              type="number"
              min="0"
              max={1_000_000_000}
              step="0.01"
              leftAdornment="₱"
              hideNumberSpinners
              value={editIntStipendPhp}
              onChange={(e) => {
                setEditIntStipendPhp(e.target.value);
                setEditIntFieldErrors((prev) => omitFieldError(prev, "stipendCentavos"));
              }}
              invalid={Boolean(editIntFieldErrors.stipendCentavos)}
              aria-describedby={getFieldDescribedBy(
                "edit-int-stipend",
                editIntFieldErrors.stipendCentavos
              )}
              className="tabular-nums"
            />
          </FormField>

          {editIntError && (
            <div className="sm:col-span-2">
              <FormAlert tone="error">{editIntError}</FormAlert>
            </div>
          )}
        </form>
      </FormModal>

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
