"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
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
import {
  type FieldErrors,
  focusFirstInvalidField,
  isValidIsoDate,
  isValidTimeHhMm,
  omitFieldError,
  parseApiFormError,
} from "@/lib/form-validation";
import { parseAndSanitizeLivestreamUrl } from "@/lib/livestream/embed";
import {
  formatDatePht,
  formatTimePht,
  phtDateTimeToIso,
  todayPhtDateString,
} from "@/lib/time-slots";

type StreamField =
  | "title"
  | "platform"
  | "status"
  | "sourceUrl"
  | "celebrantName"
  | "massScheduleId"
  | "schedDate"
  | "schedTime";

function validateStreamUrl(platform: "YOUTUBE" | "FACEBOOK", rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return "Livestream source URL is required.";
  }
  try {
    parseAndSanitizeLivestreamUrl(platform, trimmed);
    return null;
  } catch (err) {
    return err instanceof Error
      ? err.message
      : "Enter a valid HTTPS YouTube or Facebook livestream URL.";
  }
}

interface ScheduleOption {
  id: string;
  title: string;
  startTimePht: string;
}

interface StreamRow {
  id: string;
  title: string;
  platform: "YOUTUBE" | "FACEBOOK";
  sourceUrl: string;
  status: "SCHEDULED" | "LIVE" | "ARCHIVED";
  massScheduleId: string | null;
  scheduledStartAt: string;
  celebrantName: string | null;
}

interface LivestreamsCacheData {
  streams: StreamRow[];
  schedules: ScheduleOption[];
}

const LIVESTREAMS_CACHE_KEY = "admin:livestreams";

export default function AdminLivestreamsPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canManage = sessionUser ? hasCapability(sessionUser.role, "livestream:manage") : false;
  const initialCached = canManage ? getCached<LivestreamsCacheData>(LIVESTREAMS_CACHE_KEY) : undefined;

  const [streams, setStreams] = useState<StreamRow[]>(() => initialCached?.streams ?? []);
  const [schedules, setSchedules] = useState<ScheduleOption[]>(
    () => initialCached?.schedules ?? []
  );
  const [loading, setLoading] = useState(canManage && !initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<"YOUTUBE" | "FACEBOOK">("YOUTUBE");
  const [sourceUrl, setSourceUrl] = useState("");
  const [celebrantName, setCelebrantName] = useState("");
  const [status, setStatus] = useState<"LIVE" | "SCHEDULED" | "ARCHIVED">("SCHEDULED");
  const [massScheduleId, setMassScheduleId] = useState("");
  const [schedDate, setSchedDate] = useState(() => todayPhtDateString());
  const [schedTime, setSchedTime] = useState("09:00");
  const [publishing, setPublishing] = useState(false);

  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishFieldErrors, setPublishFieldErrors] = useState<FieldErrors<StreamField>>({});
  const [publishNotice, setPublishNotice] = useState<string | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsNotice, setSessionsNotice] = useState<string | null>(null);

  // Edit Livestream modal
  const [editingStream, setEditingStream] = useState<StreamRow | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPlatform, setEditPlatform] = useState<"YOUTUBE" | "FACEBOOK">("YOUTUBE");
  const [editSourceUrl, setEditSourceUrl] = useState("");
  const [editCelebrant, setEditCelebrant] = useState("");
  const [editStatus, setEditStatus] = useState<"LIVE" | "SCHEDULED" | "ARCHIVED">("SCHEDULED");
  const [editScheduleId, setEditScheduleId] = useState("");
  const [editDate, setEditDate] = useState(() => todayPhtDateString());
  const [editTime, setEditTime] = useState("09:00");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<FieldErrors<StreamField>>({});

  // ConfirmDialog for Set LIVE / Archive / Delete
  const [confirmState, setConfirmState] = useState<
    | { kind: "CONFIRM_PUBLISH_LIVE"; activeLiveTitle: string; scheduledStartAt: string }
    | { kind: "SET_LIVE"; stream: StreamRow }
    | { kind: "ARCHIVE"; stream: StreamRow }
    | { kind: "DELETE"; stream: StreamRow }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setSessionsError(null);
    if (getCached<LivestreamsCacheData>(LIVESTREAMS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/livestreams");
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setSessionsError(errJson.error ?? "Failed to load livestream sessions");
        return;
      }
      const json = (await res.json()) as {
        streams: StreamRow[];
        schedules?: ScheduleOption[];
      };
      const payload: LivestreamsCacheData = {
        streams: json.streams ?? [],
        schedules: json.schedules ?? [],
      };
      setCached(LIVESTREAMS_CACHE_KEY, payload);
      setStreams(payload.streams);
      setSchedules(payload.schedules);
    } catch {
      setSessionsError("Network error while loading livestream sessions");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function executePublish(
    scheduledStartAt: string,
    formEl?: HTMLFormElement | null
  ): Promise<string | null> {
    setPublishing(true);
    try {
      const res = await fetch("/api/admin/livestreams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          platform,
          sourceUrl: sourceUrl.trim(),
          celebrantName: celebrantName.trim() || null,
          massScheduleId: massScheduleId || null,
          scheduledStartAt,
          status,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return "Session expired. Redirecting to sign in.";
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<StreamField>(data, {
          fallback: "Failed to publish stream",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            title: "title",
            platform: "platform",
            status: "status",
            sourceUrl: "sourceUrl",
            celebrantName: "celebrantName",
            massScheduleId: "massScheduleId",
            scheduledStartAt: "schedDate",
          },
        });
        setPublishFieldErrors(parsed.fieldErrors);
        setPublishError(parsed.formError);
        toast.error(parsed.formError);
        if (formEl && Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return parsed.formError;
      }
      setPublishFieldErrors({});
      setTitle("");
      setSourceUrl("");
      setCelebrantName("");
      const msg = "Broadcast session published.";
      setPublishNotice(msg);
      toast.success(msg);
      invalidateCache("public:livestream");
      invalidateCache("admin:audit");
      await load();
      return null;
    } catch {
      const msg = "Network error while publishing livestream";
      setPublishError(msg);
      toast.error(msg);
      return msg;
    } finally {
      setPublishing(false);
    }
  }

  async function publish(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (publishing) return;
    const formEl = e.currentTarget;
    setPublishError(null);
    setPublishNotice(null);

    const trimmedTitle = title.trim();
    const trimmedCelebrant = celebrantName.trim();
    const nextErrors: FieldErrors<StreamField> = {};

    if (trimmedTitle.length < 2 || trimmedTitle.length > 160) {
      nextErrors.title = "Mass title must be 2 to 160 characters.";
    }
    const urlError = validateStreamUrl(platform, sourceUrl);
    if (urlError) {
      nextErrors.sourceUrl = urlError;
    }
    if (trimmedCelebrant.length > 160) {
      nextErrors.celebrantName = "Celebrant name must be 160 characters or fewer.";
    }
    if (!isValidIsoDate(schedDate)) {
      nextErrors.schedDate = "Enter a valid PHT date.";
    }
    if (!isValidTimeHhMm(schedTime)) {
      nextErrors.schedTime = "Enter a valid PHT time (HH:MM).";
    }
    const scheduledStartAt = phtDateTimeToIso(schedDate, schedTime);
    if (!scheduledStartAt && !nextErrors.schedDate && !nextErrors.schedTime) {
      nextErrors.schedDate = "Enter a valid PHT date and broadcast time.";
    }

    if (Object.keys(nextErrors).length > 0 || !scheduledStartAt) {
      setPublishFieldErrors(nextErrors);
      setPublishError(
        nextErrors.sourceUrl ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setPublishFieldErrors({});

    if (status === "LIVE") {
      const currentLive = streams.find((s) => s.status === "LIVE");
      if (currentLive) {
        setConfirmError(null);
        setConfirmState({
          kind: "CONFIRM_PUBLISH_LIVE",
          activeLiveTitle: currentLive.title,
          scheduledStartAt,
        });
        return;
      }
    }

    await executePublish(scheduledStartAt, formEl);
  }

  function openEditModal(s: StreamRow) {
    const dt = new Date(s.scheduledStartAt);
    const valid = !Number.isNaN(dt.getTime());
    setEditTitle(s.title);
    setEditPlatform(s.platform);
    setEditSourceUrl(s.sourceUrl);
    setEditCelebrant(s.celebrantName ?? "");
    setEditStatus(s.status);
    setEditScheduleId(s.massScheduleId ?? "");
    setEditDate(valid ? formatDatePht(dt) : todayPhtDateString());
    setEditTime(valid ? formatTimePht(dt) : "09:00");
    setEditError(null);
    setEditFieldErrors({});
    setEditingStream(s);
  }

  async function submitEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingStream || editBusy) return;
    const formEl = e.currentTarget;
    setEditError(null);

    const trimmedTitle = editTitle.trim();
    const trimmedCelebrant = editCelebrant.trim();
    const nextErrors: FieldErrors<StreamField> = {};

    if (trimmedTitle.length < 2 || trimmedTitle.length > 160) {
      nextErrors.title = "Mass title must be 2 to 160 characters.";
    }
    const urlError = validateStreamUrl(editPlatform, editSourceUrl);
    if (urlError) {
      nextErrors.sourceUrl = urlError;
    }
    if (trimmedCelebrant.length > 160) {
      nextErrors.celebrantName = "Celebrant name must be 160 characters or fewer.";
    }
    if (!isValidIsoDate(editDate)) {
      nextErrors.schedDate = "Enter a valid PHT date.";
    }
    if (!isValidTimeHhMm(editTime)) {
      nextErrors.schedTime = "Enter a valid PHT time (HH:MM).";
    }
    const scheduledStartAt = phtDateTimeToIso(editDate, editTime);
    if (!scheduledStartAt && !nextErrors.schedDate && !nextErrors.schedTime) {
      nextErrors.schedDate = "Enter a valid PHT date and broadcast time.";
    }

    if (Object.keys(nextErrors).length > 0 || !scheduledStartAt) {
      setEditFieldErrors(nextErrors);
      setEditError(nextErrors.sourceUrl ?? "Please review the highlighted fields below.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFieldErrors({});
    setEditBusy(true);
    try {
      const res = await fetch(`/api/admin/livestreams/${editingStream.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          platform: editPlatform,
          sourceUrl: editSourceUrl.trim(),
          celebrantName: trimmedCelebrant || null,
          massScheduleId: editScheduleId || null,
          scheduledStartAt,
          status: editStatus,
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
        const parsed = parseApiFormError<StreamField>(data, {
          fallback: "Failed to update livestream session",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            title: "title",
            platform: "platform",
            status: "status",
            sourceUrl: "sourceUrl",
            celebrantName: "celebrantName",
            massScheduleId: "massScheduleId",
            scheduledStartAt: "schedDate",
          },
        });
        setEditFieldErrors(parsed.fieldErrors);
        setEditError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setEditFieldErrors({});
      setEditingStream(null);
      setSessionsError(null);
      const msg = "Livestream session updated.";
      setSessionsNotice(msg);
      toast.success(msg);
      invalidateCache("public:livestream");
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while updating livestream session";
      setEditError(msg);
      toast.error(msg);
    } finally {
      setEditBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState || confirmBusy) return;
    if (confirmState.kind === "CONFIRM_PUBLISH_LIVE") {
      setConfirmBusy(true);
      setConfirmError(null);
      try {
        const errMsg = await executePublish(confirmState.scheduledStartAt);
        if (!errMsg) {
          setConfirmState(null);
        } else {
          setConfirmError(errMsg);
        }
      } finally {
        setConfirmBusy(false);
      }
      return;
    }

    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      let msg = "";

      if (confirmState.kind === "DELETE") {
        res = await fetch(`/api/admin/livestreams/${confirmState.stream.id}`, {
          method: "DELETE",
        });
        msg = `Broadcast "${confirmState.stream.title}" deleted.`;
      } else {
        const nextStatus = confirmState.kind === "SET_LIVE" ? "LIVE" : "ARCHIVED";
        res = await fetch(`/api/admin/livestreams/${confirmState.stream.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        msg = `Broadcast "${confirmState.stream.title}" is now ${nextStatus}.`;
      }

      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const errMsg = data.error ?? "Action failed";
        setConfirmError(errMsg);
        toast.error(errMsg);
        return;
      }
      setConfirmState(null);
      setSessionsError(null);
      setSessionsNotice(msg);
      toast.success(msg);
      invalidateCache("public:livestream");
      invalidateCache("admin:audit");
      await load();
    } catch {
      const errMsg = "Network error while updating broadcast";
      setConfirmError(errMsg);
      toast.error(errMsg);
    } finally {
      setConfirmBusy(false);
    }
  }

  let dialogTitle = "";
  let dialogDesc = "";
  let dialogConfirm = "Confirm";
  let dialogTone: "danger" | "primary" = "danger";

  if (confirmState?.kind === "CONFIRM_PUBLISH_LIVE") {
    dialogTitle = "Replace Current LIVE Broadcast";
    dialogDesc = `"${confirmState.activeLiveTitle}" is currently LIVE. Publishing "${title}" as LIVE will automatically archive the active broadcast.`;
    dialogConfirm = "Confirm Go LIVE";
    dialogTone = "primary";
  } else if (confirmState?.kind === "SET_LIVE") {
    dialogTitle = "Set Broadcast LIVE";
    dialogDesc = `Set "${confirmState.stream.title}" LIVE on the public /live page? Any currently LIVE stream will be automatically archived across nodes.`;
    dialogConfirm = "Confirm Go LIVE";
    dialogTone = "primary";
  } else if (confirmState?.kind === "ARCHIVE") {
    dialogTitle = "Archive Livestream Session";
    dialogDesc = `Archive "${confirmState.stream.title}"? If currently live, this ends the active public broadcast immediately.`;
    dialogConfirm = "Confirm Archive";
  } else if (confirmState?.kind === "DELETE") {
    dialogTitle = "Delete Livestream Session";
    dialogDesc = `Permanently delete "${confirmState.stream.title}"? Active LIVE broadcasts must be archived first.`;
    dialogConfirm = "Confirm Deletion";
  }

  if (!canManage) {
    return (
      <AccessRestrictedCard message="You do not have permission to manage parish livestream broadcasts." />
    );
  }

  return (
    <div className="space-y-8">
      <Card
        eyebrow="Sanctuary Broadcast"
        title="Publish YouTube Live or Facebook Live Mass"
        subtitle="Only validated YouTube and Facebook embed URLs are permitted."
      >
        <form
          onSubmit={publish}
          noValidate
          className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4"
        >
          <FormField
            id="stream-title"
            label="Mass Title"
            required
            className="sm:col-span-2"
            error={publishFieldErrors.title}
          >
            <Input
              id="stream-title"
              type="text"
              required
              minLength={2}
              maxLength={160}
              placeholder="Mass Title (e.g. Sunday 9AM Mass)"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setPublishFieldErrors((prev) => omitFieldError(prev, "title"));
              }}
              invalid={Boolean(publishFieldErrors.title)}
              aria-describedby={getFieldDescribedBy("stream-title", publishFieldErrors.title)}
            />
          </FormField>

          <FormField
            id="stream-platform"
            label="Platform"
            error={publishFieldErrors.platform}
          >
            <Select
              id="stream-platform"
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value as typeof platform);
                setPublishFieldErrors((prev) =>
                  omitFieldError(prev, "platform", "sourceUrl")
                );
              }}
              invalid={Boolean(publishFieldErrors.platform)}
              aria-describedby={getFieldDescribedBy(
                "stream-platform",
                publishFieldErrors.platform
              )}
            >
              <option value="YOUTUBE">YouTube</option>
              <option value="FACEBOOK">Facebook</option>
            </Select>
          </FormField>

          <FormField
            id="stream-status"
            label="Broadcast Status"
            error={publishFieldErrors.status}
          >
            <Select
              id="stream-status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as typeof status);
                setPublishFieldErrors((prev) => omitFieldError(prev, "status"));
              }}
              invalid={Boolean(publishFieldErrors.status)}
              aria-describedby={getFieldDescribedBy("stream-status", publishFieldErrors.status)}
            >
              <option value="LIVE">Live</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </FormField>

          <FormField
            id="stream-url"
            label="Livestream Source URL"
            required
            className="sm:col-span-2"
            hint={
              platform === "YOUTUBE"
                ? "HTTPS YouTube watch, live, embed, shorts, or youtu.be link."
                : "HTTPS Facebook video, share (/share/v/...), reel, watch, live, or fb.watch link."
            }
            error={publishFieldErrors.sourceUrl}
          >
            <Input
              id="stream-url"
              type="url"
              required
              placeholder={
                platform === "YOUTUBE"
                  ? "https://www.youtube.com/watch?v=..."
                  : "https://www.facebook.com/.../videos/..."
              }
              value={sourceUrl}
              onChange={(e) => {
                setSourceUrl(e.target.value);
                setPublishFieldErrors((prev) => omitFieldError(prev, "sourceUrl"));
              }}
              invalid={Boolean(publishFieldErrors.sourceUrl)}
              aria-describedby={getFieldDescribedBy(
                "stream-url",
                publishFieldErrors.sourceUrl,
                platform === "YOUTUBE"
                  ? "HTTPS YouTube watch, live, embed, shorts, or youtu.be link."
                  : "HTTPS Facebook video, share (/share/v/...), reel, watch, live, or fb.watch link."
              )}
            />
          </FormField>

          <FormField
            id="stream-celebrant"
            label="Celebrant Name"
            optionalLabel="optional"
            error={publishFieldErrors.celebrantName}
          >
            <Input
              id="stream-celebrant"
              type="text"
              maxLength={160}
              placeholder="Celebrant Name (optional)"
              value={celebrantName}
              onChange={(e) => {
                setCelebrantName(e.target.value);
                setPublishFieldErrors((prev) => omitFieldError(prev, "celebrantName"));
              }}
              invalid={Boolean(publishFieldErrors.celebrantName)}
              aria-describedby={getFieldDescribedBy(
                "stream-celebrant",
                publishFieldErrors.celebrantName
              )}
            />
          </FormField>

          <FormField
            id="stream-schedule"
            label="Linked Mass Schedule"
            optionalLabel="optional"
            error={publishFieldErrors.massScheduleId}
          >
            <Select
              id="stream-schedule"
              value={massScheduleId}
              onChange={(e) => {
                setMassScheduleId(e.target.value);
                setPublishFieldErrors((prev) => omitFieldError(prev, "massScheduleId"));
              }}
              invalid={Boolean(publishFieldErrors.massScheduleId)}
              aria-describedby={getFieldDescribedBy(
                "stream-schedule",
                publishFieldErrors.massScheduleId
              )}
            >
              <option value="">Standalone broadcast</option>
              {schedules.map((sch) => (
                <option key={sch.id} value={sch.id}>
                  {sch.title} ({sch.startTimePht.slice(0, 5)})
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            id="stream-date"
            label="Scheduled Date (PHT)"
            required
            error={publishFieldErrors.schedDate}
          >
            <Input
              id="stream-date"
              type="date"
              required
              value={schedDate}
              onChange={(e) => {
                setSchedDate(e.target.value);
                setPublishFieldErrors((prev) => omitFieldError(prev, "schedDate"));
              }}
              invalid={Boolean(publishFieldErrors.schedDate)}
              aria-describedby={getFieldDescribedBy("stream-date", publishFieldErrors.schedDate)}
            />
          </FormField>

          <FormField
            id="stream-time"
            label="Scheduled Time (PHT)"
            required
            error={publishFieldErrors.schedTime}
          >
            <Input
              id="stream-time"
              type="time"
              required
              value={schedTime}
              onChange={(e) => {
                setSchedTime(e.target.value);
                setPublishFieldErrors((prev) => omitFieldError(prev, "schedTime"));
              }}
              invalid={Boolean(publishFieldErrors.schedTime)}
              aria-describedby={getFieldDescribedBy("stream-time", publishFieldErrors.schedTime)}
            />
          </FormField>

          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={publishing}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {publishing ? (
                <>
                  <Spinner className="h-4 w-4" />
                  <span>Publishing...</span>
                </>
              ) : (
                "Publish Stream"
              )}
            </button>
          </div>
        </form>
        {publishError && (
          <FormAlert tone="error" className="mt-3">
            {publishError}
          </FormAlert>
        )}
        {publishNotice && (
          <FormAlert tone="success" className="mt-3">
            {publishNotice}
          </FormAlert>
        )}
      </Card>

      <Card
        eyebrow="Broadcast History"
        title="Broadcast Sessions"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {sessionsError && (
          <FormAlert tone="error" className="mb-4">
            {sessionsError}
          </FormAlert>
        )}
        {sessionsNotice && (
          <FormAlert tone="success" className="mb-4">
            {sessionsNotice}
          </FormAlert>
        )}
        {loading ? (
          <SectionLoader label="Loading broadcast sessions..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {streams.length === 0 ? (
            <li className="py-8 text-center text-xs text-muted-stone">
              No broadcast sessions configured yet.
            </li>
          ) : (
            streams.map((s) => {
              const dt = new Date(s.scheduledStartAt);
              const when = !Number.isNaN(dt.getTime())
                ? `${formatDatePht(dt)} · ${formatTimePht(dt)} PHT`
                : s.scheduledStartAt;
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0 flex flex-wrap items-center gap-2.5">
                    <strong className="font-medium text-ink">{s.title}</strong>
                    <span className="text-xs text-muted-stone">
                      ({s.platform} · {when}
                      {s.celebrantName ? ` · ${s.celebrantName}` : ""})
                    </span>
                    <StatusBadge status={s.status} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                    >
                      Edit
                    </button>
                    {s.status !== "LIVE" && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setConfirmState({ kind: "SET_LIVE", stream: s });
                        }}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                      >
                        Set LIVE
                      </button>
                    )}
                    {s.status !== "ARCHIVED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setConfirmState({ kind: "ARCHIVE", stream: s });
                        }}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-ink-secondary px-3 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                      >
                        Archive
                      </button>
                    )}
                    {s.status !== "LIVE" && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setConfirmState({ kind: "DELETE", stream: s });
                        }}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                      >
                        Delete
                      </button>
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
        open={editingStream !== null}
        title="Edit Livestream Session"
        onClose={() => {
          setEditFieldErrors({});
          setEditError(null);
          setEditingStream(null);
        }}
        busy={editBusy}
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={editBusy}
              onClick={() => {
                setEditFieldErrors({});
                setEditError(null);
                setEditingStream(null);
              }}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-stream-form"
              disabled={editBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
            >
              {editBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Broadcast"
              )}
            </button>
          </>
        }
      >
        <form
          id="edit-stream-form"
          onSubmit={submitEdit}
          noValidate
          className="grid gap-4 text-sm sm:grid-cols-2"
        >
          <FormField
            id="edit-stream-title-input"
            label="Mass Title"
            required
            className="sm:col-span-2"
            error={editFieldErrors.title}
          >
            <Input
              id="edit-stream-title-input"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={editTitle}
              onChange={(e) => {
                setEditTitle(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "title"));
              }}
              invalid={Boolean(editFieldErrors.title)}
              aria-describedby={getFieldDescribedBy(
                "edit-stream-title-input",
                editFieldErrors.title
              )}
            />
          </FormField>

          <FormField id="edit-stream-platform" label="Platform">
            <Select
              id="edit-stream-platform"
              value={editPlatform}
              onChange={(e) => {
                setEditPlatform(e.target.value as "YOUTUBE" | "FACEBOOK");
                setEditFieldErrors((prev) => omitFieldError(prev, "sourceUrl"));
              }}
            >
              <option value="YOUTUBE">YouTube</option>
              <option value="FACEBOOK">Facebook</option>
            </Select>
          </FormField>

          <FormField id="edit-stream-status" label="Status">
            <Select
              id="edit-stream-status"
              value={editStatus}
              onChange={(e) =>
                setEditStatus(e.target.value as "LIVE" | "SCHEDULED" | "ARCHIVED")
              }
            >
              <option value="LIVE">Live</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </FormField>

          <FormField
            id="edit-stream-url"
            label="Source URL"
            required
            className="sm:col-span-2"
            error={editFieldErrors.sourceUrl}
          >
            <Input
              id="edit-stream-url"
              type="url"
              required
              placeholder={
                editPlatform === "YOUTUBE"
                  ? "https://www.youtube.com/watch?v=..."
                  : "https://www.facebook.com/.../videos/..."
              }
              value={editSourceUrl}
              onChange={(e) => {
                setEditSourceUrl(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "sourceUrl"));
              }}
              invalid={Boolean(editFieldErrors.sourceUrl)}
              aria-describedby={getFieldDescribedBy(
                "edit-stream-url",
                editFieldErrors.sourceUrl
              )}
            />
          </FormField>

          <FormField
            id="edit-stream-date"
            label="Scheduled Date (PHT)"
            required
            error={editFieldErrors.schedDate}
          >
            <Input
              id="edit-stream-date"
              type="date"
              required
              value={editDate}
              onChange={(e) => {
                setEditDate(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "schedDate"));
              }}
              invalid={Boolean(editFieldErrors.schedDate)}
              aria-describedby={getFieldDescribedBy(
                "edit-stream-date",
                editFieldErrors.schedDate
              )}
            />
          </FormField>

          <FormField
            id="edit-stream-time"
            label="Scheduled Time (PHT)"
            required
            error={editFieldErrors.schedTime}
          >
            <Input
              id="edit-stream-time"
              type="time"
              required
              value={editTime}
              onChange={(e) => {
                setEditTime(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "schedTime"));
              }}
              invalid={Boolean(editFieldErrors.schedTime)}
              aria-describedby={getFieldDescribedBy(
                "edit-stream-time",
                editFieldErrors.schedTime
              )}
            />
          </FormField>

          <FormField
            id="edit-stream-celebrant"
            label="Celebrant Name"
            optionalLabel="optional"
            error={editFieldErrors.celebrantName}
          >
            <Input
              id="edit-stream-celebrant"
              type="text"
              maxLength={160}
              value={editCelebrant}
              onChange={(e) => {
                setEditCelebrant(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "celebrantName"));
              }}
              invalid={Boolean(editFieldErrors.celebrantName)}
              aria-describedby={getFieldDescribedBy(
                "edit-stream-celebrant",
                editFieldErrors.celebrantName
              )}
            />
          </FormField>

          <FormField
            id="edit-stream-schedule"
            label="Mass Schedule"
            optionalLabel="optional"
          >
            <Select
              id="edit-stream-schedule"
              value={editScheduleId}
              onChange={(e) => setEditScheduleId(e.target.value)}
            >
              <option value="">Standalone broadcast</option>
              {schedules.map((sch) => (
                <option key={sch.id} value={sch.id}>
                  {sch.title} ({sch.startTimePht.slice(0, 5)})
                </option>
              ))}
            </Select>
          </FormField>

          {editError && (
            <div className="sm:col-span-2">
              <FormAlert tone="error">{editError}</FormAlert>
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
