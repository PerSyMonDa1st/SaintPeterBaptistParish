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
  phtDateTimeToIso,
  todayPhtDateString,
} from "@/lib/time-slots";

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
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<LivestreamsCacheData>(LIVESTREAMS_CACHE_KEY);

  const [streams, setStreams] = useState<StreamRow[]>(() => initialCached?.streams ?? []);
  const [schedules, setSchedules] = useState<ScheduleOption[]>(
    () => initialCached?.schedules ?? []
  );
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);

  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<"YOUTUBE" | "FACEBOOK">("YOUTUBE");
  const [sourceUrl, setSourceUrl] = useState("");
  const [celebrantName, setCelebrantName] = useState("");
  const [status, setStatus] = useState<"LIVE" | "SCHEDULED" | "ARCHIVED">("LIVE");
  const [massScheduleId, setMassScheduleId] = useState("");
  const [schedDate, setSchedDate] = useState(() => todayPhtDateString());
  const [schedTime, setSchedTime] = useState("09:00");
  const [publishing, setPublishing] = useState(false);

  const [publishError, setPublishError] = useState<string | null>(null);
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

  // ConfirmDialog for Set LIVE / Archive / Delete
  const [confirmState, setConfirmState] = useState<
    | { kind: "SET_LIVE"; stream: StreamRow }
    | { kind: "ARCHIVE"; stream: StreamRow }
    | { kind: "DELETE"; stream: StreamRow }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (getCached<LivestreamsCacheData>(LIVESTREAMS_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/livestreams");
      if (res.status === 401) {
        router.push("/admin/login");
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
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editingStream) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editBusy) {
        setEditingStream(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingStream, editBusy]);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (publishing) return;
    setPublishError(null);
    setPublishNotice(null);

    const scheduledStartAt = phtDateTimeToIso(schedDate, schedTime);
    if (!scheduledStartAt) {
      setPublishError("Enter a valid PHT date and broadcast time.");
      return;
    }

    setPublishing(true);
    try {
      const res = await fetch("/api/admin/livestreams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          platform,
          sourceUrl,
          celebrantName: celebrantName.trim() || null,
          massScheduleId: massScheduleId || null,
          scheduledStartAt,
          status,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to publish stream";
        setPublishError(msg);
        toast.error(msg);
        return;
      }
      setTitle("");
      setSourceUrl("");
      setCelebrantName("");
      const msg = "Broadcast session published.";
      setPublishNotice(msg);
      toast.success(msg);
      await load();
    } catch {
      const msg = "Network error while publishing livestream";
      setPublishError(msg);
      toast.error(msg);
    } finally {
      setPublishing(false);
    }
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
    setEditingStream(s);
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStream || editBusy) return;
    setEditError(null);

    const scheduledStartAt = phtDateTimeToIso(editDate, editTime);
    if (!scheduledStartAt) {
      setEditError("Enter a valid PHT date and broadcast time.");
      return;
    }

    setEditBusy(true);
    try {
      const res = await fetch(`/api/admin/livestreams/${editingStream.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          platform: editPlatform,
          sourceUrl: editSourceUrl,
          celebrantName: editCelebrant.trim() || null,
          massScheduleId: editScheduleId || null,
          scheduledStartAt,
          status: editStatus,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(data.error ?? "Failed to update livestream session");
        return;
      }
      setEditingStream(null);
      setSessionsError(null);
      const msg = "Livestream session updated.";
      setSessionsNotice(msg);
      toast.success(msg);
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
        router.push("/admin/login");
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

  if (confirmState?.kind === "SET_LIVE") {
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

  return (
    <div className="space-y-8">
      <Card
        eyebrow="Sanctuary Broadcast"
        title="Publish YouTube Live or Facebook Live Mass"
        subtitle="Only validated YouTube and Facebook embed URLs are permitted."
      >
        <form onSubmit={publish} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="stream-title" className="mb-1 block text-xs font-medium text-ink">
              Mass Title
            </label>
            <input
              id="stream-title"
              type="text"
              required
              minLength={2}
              placeholder="Mass Title (e.g. Sunday 9AM Mass)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="stream-platform" className="mb-1 block text-xs font-medium text-ink">
              Platform
            </label>
            <select
              id="stream-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as typeof platform)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="YOUTUBE">YouTube Live</option>
              <option value="FACEBOOK">Facebook Live</option>
            </select>
          </div>
          <div>
            <label htmlFor="stream-status" className="mb-1 block text-xs font-medium text-ink">
              Broadcast Status
            </label>
            <select
              id="stream-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="LIVE">Go Live Now</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="stream-url" className="mb-1 block text-xs font-medium text-ink">
              Livestream Source URL
            </label>
            <input
              id="stream-url"
              type="url"
              required
              placeholder="https://www.youtube.com/watch?v=..."
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="stream-celebrant" className="mb-1 block text-xs font-medium text-ink">
              Celebrant Name (optional)
            </label>
            <input
              id="stream-celebrant"
              type="text"
              placeholder="Celebrant Name (optional)"
              value={celebrantName}
              onChange={(e) => setCelebrantName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="stream-schedule" className="mb-1 block text-xs font-medium text-ink">
              Linked Mass Schedule (optional)
            </label>
            <select
              id="stream-schedule"
              value={massScheduleId}
              onChange={(e) => setMassScheduleId(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="">Standalone broadcast</option>
              {schedules.map((sch) => (
                <option key={sch.id} value={sch.id}>
                  {sch.title} ({sch.startTimePht.slice(0, 5)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="stream-date" className="mb-1 block text-xs font-medium text-ink">
              Scheduled Date (PHT)
            </label>
            <input
              id="stream-date"
              type="date"
              required
              value={schedDate}
              onChange={(e) => setSchedDate(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="stream-time" className="mb-1 block text-xs font-medium text-ink">
              Scheduled Time (PHT)
            </label>
            <input
              id="stream-time"
              type="time"
              required
              value={schedTime}
              onChange={(e) => setSchedTime(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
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
          <p role="alert" className="mt-3 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {publishError}
          </p>
        )}
        {publishNotice && (
          <p role="status" className="mt-3 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {publishNotice}
          </p>
        )}
      </Card>

      <Card
        eyebrow="Broadcast History"
        title="Broadcast Sessions"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {sessionsError && (
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {sessionsError}
          </p>
        )}
        {sessionsNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {sessionsNotice}
          </p>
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

      {editingStream && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editBusy) setEditingStream(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-stream-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-stream-title" className="font-serif text-xl font-normal text-ink">
              Edit Livestream Session
            </h2>
            <form onSubmit={submitEdit} className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="edit-stream-title-input" className="mb-1 block text-xs font-medium text-ink">
                  Mass Title
                </label>
                <input
                  id="edit-stream-title-input"
                  type="text"
                  required
                  minLength={2}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-stream-platform" className="mb-1 block text-xs font-medium text-ink">
                  Platform
                </label>
                <select
                  id="edit-stream-platform"
                  value={editPlatform}
                  onChange={(e) => setEditPlatform(e.target.value as "YOUTUBE" | "FACEBOOK")}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="YOUTUBE">YouTube Live</option>
                  <option value="FACEBOOK">Facebook Live</option>
                </select>
              </div>
              <div>
                <label htmlFor="edit-stream-status" className="mb-1 block text-xs font-medium text-ink">
                  Status
                </label>
                <select
                  id="edit-stream-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as "LIVE" | "SCHEDULED" | "ARCHIVED")}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="LIVE">LIVE</option>
                  <option value="SCHEDULED">Scheduled</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="edit-stream-url" className="mb-1 block text-xs font-medium text-ink">
                  Source URL
                </label>
                <input
                  id="edit-stream-url"
                  type="url"
                  required
                  value={editSourceUrl}
                  onChange={(e) => setEditSourceUrl(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-stream-date" className="mb-1 block text-xs font-medium text-ink">
                  Scheduled Date (PHT)
                </label>
                <input
                  id="edit-stream-date"
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-stream-time" className="mb-1 block text-xs font-medium text-ink">
                  Scheduled Time (PHT)
                </label>
                <input
                  id="edit-stream-time"
                  type="time"
                  required
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-stream-celebrant" className="mb-1 block text-xs font-medium text-ink">
                  Celebrant Name (optional)
                </label>
                <input
                  id="edit-stream-celebrant"
                  type="text"
                  value={editCelebrant}
                  onChange={(e) => setEditCelebrant(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-stream-schedule" className="mb-1 block text-xs font-medium text-ink">
                  Mass Schedule (optional)
                </label>
                <select
                  id="edit-stream-schedule"
                  value={editScheduleId}
                  onChange={(e) => setEditScheduleId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="">Standalone broadcast</option>
                  {schedules.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.title} ({sch.startTimePht.slice(0, 5)})
                    </option>
                  ))}
                </select>
              </div>

              {editError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep sm:col-span-2"
                >
                  {editError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
                <button
                  type="button"
                  disabled={editBusy}
                  onClick={() => setEditingStream(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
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
