"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormAlert, FormField, Input, Select, Textarea } from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, setCached } from "@/lib/client-cache";
import { formatPhtDateTime } from "@/lib/time";

interface UnresolvedConflict {
  id: string;
  entityType: string;
  entityId: string;
  localSnapshot: Record<string, unknown>;
  remoteSnapshot: Record<string, unknown>;
  resolutionRule: string;
  createdAt: string;
}

interface ResolvedConflict {
  id: string;
  entityType: string;
  entityId: string;
  resolutionRule: string;
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

interface SyncStatusData {
  nodeOrigin: string;
  nodeId: string;
  checkpoint: {
    lastPushedSeqId: number;
    lastPulledSeqId: number;
    lastSyncedAt: string | null;
    lastError: string | null;
  } | null;
  pendingOutboxCount: number;
  pendingBlobCount: number;
  unresolvedConflictCount?: number;
  unresolvedConflicts: UnresolvedConflict[];
  recentResolvedConflicts?: ResolvedConflict[];
  canTrigger?: boolean;
  canResolve?: boolean;
}

interface NotificationRow {
  id: string;
  dedupeKey: string;
  channel: string;
  recipient: string;
  templateName: string;
  templateVars: Record<string, unknown>;
  status: string;
  attemptCount: number;
  lastError: string | null;
  sentAt: string | null;
  originNode: string;
  createdAt: string;
}

interface NotificationCounts {
  pending: number;
  sending: number;
  sent: number;
  failedPermanent: number;
  total: number;
}

function shortUuid(id: string): string {
  return id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function getEntityAdminLink(entityType: string): { href: string; label: string } | null {
  switch (entityType) {
    case "sacramental_requests":
      return { href: "/admin/sacraments", label: "Sacrament Requests" };
    case "sacramental_registers":
    case "sacramental_certificates":
      return { href: "/admin/sacraments/registers", label: "Sacramental Registers" };
    case "facility_reservations":
    case "parish_events":
    case "facilities":
      return { href: "/admin/facilities", label: "Facilities & Events" };
    case "donations":
    case "pledges":
    case "funds":
      return { href: "/admin/giving", label: "Giving & Funds" };
    case "official_receipts":
    case "receipt_voids":
    case "ledger_entries":
      return { href: "/admin/finance", label: "Finance & ORs" };
    case "mass_offertory_counts":
      return { href: "/admin/offertory", label: "Offertory Counts" };
    case "mass_schedules":
    case "mass_intentions":
      return { href: "/admin/masses", label: "Masses & Intentions" };
    case "livestream_sessions":
      return { href: "/admin/livestreams", label: "Livestreams" };
    case "parishioners":
    case "families":
    case "ministries":
    case "ministry_memberships":
      return { href: "/admin/registry", label: "Parish Registry" };
    case "staff_users":
      return { href: "/admin/staff", label: "Staff Accounts" };
    case "parish_priests":
      return { href: "/admin/priests", label: "Parish Clergy" };
    case "blog_posts":
      return { href: "/admin/blogs", label: "Bulletins & Blogs" };
    default:
      return null;
  }
}

function getDiffKeys(
  localSnap: Record<string, unknown>,
  remoteSnap: Record<string, unknown>
): Set<string> {
  const keys = new Set([...Object.keys(localSnap ?? {}), ...Object.keys(remoteSnap ?? {})]);
  const diffs = new Set<string>();
  for (const key of keys) {
    if (JSON.stringify(localSnap?.[key]) !== JSON.stringify(remoteSnap?.[key])) {
      diffs.add(key);
    }
  }
  return diffs;
}

function renderSnapshotEntries(
  snap: Record<string, unknown>,
  diffKeys: Set<string>,
  highlightClass: string
) {
  const entries = Object.entries(snap ?? {});
  if (entries.length === 0) {
    return <p className="text-xs text-muted-stone">Empty snapshot</p>;
  }
  return (
    <dl className="space-y-1.5 text-[11px]">
      {entries.map(([key, val]) => {
        const isDiff = diffKeys.has(key);
        const formatted = typeof val === "string" ? val : JSON.stringify(val);
        return (
          <div
            key={key}
            className={`rounded-lg px-2 py-1 ${isDiff ? highlightClass : "bg-paper"}`}
          >
            <dt className="font-mono font-semibold text-ink-secondary">{key}</dt>
            <dd className="break-all font-mono text-ink">{formatted}</dd>
          </div>
        );
      })}
    </dl>
  );
}

interface NotificationsCacheData {
  notifications: NotificationRow[];
  counts: NotificationCounts;
  canRetry: boolean;
}

const SYNC_CACHE_KEY = "admin:sync";
const NOTIF_DEFAULT_CACHE_KEY = "admin:notifications:default";

export default function AdminSyncPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canRead = sessionUser ? hasCapability(sessionUser.role, "sync:read") : false;
  const canTriggerCap = sessionUser ? hasCapability(sessionUser.role, "sync:trigger") : false;
  const canResolveCap = sessionUser ? hasCapability(sessionUser.role, "sync:resolve") : false;

  const initialSync = canRead ? getCached<SyncStatusData>(SYNC_CACHE_KEY) : undefined;
  const initialNotif = canRead ? getCached<NotificationsCacheData>(NOTIF_DEFAULT_CACHE_KEY) : undefined;

  const [data, setData] = useState<SyncStatusData | null>(() => initialSync ?? null);
  const [loadingSync, setLoadingSync] = useState(canRead && !initialSync);
  const [refreshingSync, setRefreshingSync] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [notifications, setNotifications] = useState<NotificationRow[]>(
    () => initialNotif?.notifications ?? []
  );
  const [notifCounts, setNotifCounts] = useState<NotificationCounts>(
    () =>
      initialNotif?.counts ?? {
        pending: 0,
        sending: 0,
        sent: 0,
        failedPermanent: 0,
        total: 0,
      }
  );
  const [canRetryNotif, setCanRetryNotif] = useState(
    () => initialNotif?.canRetry ?? canTriggerCap
  );
  const [loadingNotif, setLoadingNotif] = useState(canRead && !initialNotif);
  const [refreshingNotif, setRefreshingNotif] = useState(false);
  const [processingNotif, setProcessingNotif] = useState(false);

  // Notification filters
  const [statusInput, setStatusInput] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [appliedNotifFilter, setAppliedNotifFilter] = useState({ status: "ALL", q: "" });

  // Scoped card banners
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [notifNotice, setNotifNotice] = useState<string | null>(null);

  // Confirm dialogs
  const [resolvingConflict, setResolvingConflict] = useState<UnresolvedConflict | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [resolveBusy, setResolveBusy] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const [retryingNotif, setRetryingNotif] = useState<NotificationRow | null>(null);
  const [retryBusy, setRetryBusy] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const loadSyncStatus = useCallback(async () => {
    if (!canRead) {
      setLoadingSync(false);
      setRefreshingSync(false);
      return;
    }
    const hasCached = getCached<SyncStatusData>(SYNC_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshingSync(true);
    } else {
      setLoadingSync(true);
    }
    try {
      const res = await fetch("/api/admin/sync/status");
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as SyncStatusData & { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to load sync status.");
      }
      setData(json);
      setCached<SyncStatusData>(SYNC_CACHE_KEY, json);
      setSyncError(null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Failed to load sync status.");
    } finally {
      setLoadingSync(false);
      setRefreshingSync(false);
    }
  }, [canRead]);

  const loadNotifications = useCallback(async () => {
    if (!canRead) {
      setLoadingNotif(false);
      setRefreshingNotif(false);
      return;
    }
    const isDefault =
      (!appliedNotifFilter.status || appliedNotifFilter.status === "ALL") &&
      !appliedNotifFilter.q;
    const hasCached = isDefault && getCached<NotificationsCacheData>(NOTIF_DEFAULT_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshingNotif(true);
    } else {
      setLoadingNotif(true);
    }
    try {
      const params = new URLSearchParams();
      if (appliedNotifFilter.status && appliedNotifFilter.status !== "ALL") {
        params.set("status", appliedNotifFilter.status);
      }
      if (appliedNotifFilter.q) {
        params.set("q", appliedNotifFilter.q);
      }
      const url = `/api/admin/notifications${params.toString() ? `?${params.toString()}` : ""}`;
      const res = await fetch(url);
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as {
        notifications?: NotificationRow[];
        counts?: NotificationCounts;
        canRetry?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to load notification outbox.");
      }
      const nextNotifs = json.notifications ?? [];
      const nextCounts = json.counts ?? {
        pending: 0,
        sending: 0,
        sent: 0,
        failedPermanent: 0,
        total: 0,
      };
      const nextCanRetry = Boolean(json.canRetry ?? canTriggerCap);
      setNotifications(nextNotifs);
      setNotifCounts(nextCounts);
      setCanRetryNotif(nextCanRetry);
      setNotifError(null);
      if (isDefault) {
        setCached<NotificationsCacheData>(NOTIF_DEFAULT_CACHE_KEY, {
          notifications: nextNotifs,
          counts: nextCounts,
          canRetry: nextCanRetry,
        });
      }
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : "Failed to load notification outbox.");
    } finally {
      setLoadingNotif(false);
      setRefreshingNotif(false);
    }
  }, [canRead, canTriggerCap, appliedNotifFilter]);

  useEffect(() => {
    void loadSyncStatus();
  }, [loadSyncStatus]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function triggerSync() {
    setSyncing(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const res = await fetch("/api/admin/sync/trigger", { method: "POST" });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        summary?: {
          pushedEvents?: number;
          pulledEvents?: number;
          uploadedBlobs?: number;
          downloadedBlobs?: number;
          conflictsDetected?: number;
        };
      };
      if (!res.ok) throw new Error(json.error ?? "Sync trigger failed");
      const s = json.summary ?? {};
      const msg = `Sync complete: pushed ${s.pushedEvents ?? 0} event(s), pulled ${s.pulledEvents ?? 0} event(s), uploaded ${s.uploadedBlobs ?? 0} blob(s), downloaded ${s.downloadedBlobs ?? 0} blob(s), ${s.conflictsDetected ?? 0} conflict(s) detected.`;
      setSyncNotice(msg);
      toast.success(msg);
      await Promise.all([loadSyncStatus(), loadNotifications()]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Sync failed";
      setSyncError(errMsg);
      toast.error(errMsg);
    } finally {
      setSyncing(false);
    }
  }

  async function confirmResolveConflict() {
    if (!resolvingConflict) return;
    setResolveBusy(true);
    setResolveError(null);
    try {
      const res = await fetch(`/api/admin/sync/conflicts/${resolvingConflict.id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resolutionNotes: resolutionNotes.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to mark conflict as reviewed.");
      }
      const resolvedEntity = resolvingConflict.entityType;
      setResolvingConflict(null);
      setResolutionNotes("");
      const msg = `Conflict for ${resolvedEntity} marked as reviewed.`;
      setSyncNotice(msg);
      toast.success(msg);
      await loadSyncStatus();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to mark conflict as reviewed.";
      setResolveError(errMsg);
      toast.error(errMsg);
    } finally {
      setResolveBusy(false);
    }
  }

  async function confirmRetryNotification() {
    if (!retryingNotif) return;
    setRetryBusy(true);
    setRetryError(null);
    try {
      const res = await fetch(`/api/admin/notifications/${retryingNotif.id}/retry`, {
        method: "POST",
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to queue notification retry.");
      }
      const recipient = retryingNotif.recipient;
      setRetryingNotif(null);
      const msg = `Notification for ${recipient} re-queued for delivery.`;
      setNotifNotice(msg);
      toast.success(msg);
      await loadNotifications();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to queue notification retry.";
      setRetryError(errMsg);
      toast.error(errMsg);
    } finally {
      setRetryBusy(false);
    }
  }

  async function processPendingNotifications() {
    setProcessingNotif(true);
    setNotifError(null);
    setNotifNotice(null);
    try {
      const res = await fetch("/api/admin/notifications", { method: "POST" });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to process pending notifications.");
      }
      const msg = `Outbox cycle complete: ${json.sent ?? 0} sent, ${json.failed ?? 0} failed.`;
      setNotifNotice(msg);
      toast.success(msg);
      await loadNotifications();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to process pending notifications.";
      setNotifError(errMsg);
      toast.error(errMsg);
    } finally {
      setProcessingNotif(false);
    }
  }

  function applyNotificationFilters(e: React.FormEvent) {
    e.preventDefault();
    setAppliedNotifFilter({
      status: statusInput,
      q: searchInput.trim(),
    });
  }

  function clearNotificationFilters() {
    setStatusInput("ALL");
    setSearchInput("");
    setAppliedNotifFilter({ status: "ALL", q: "" });
  }

  if (!canRead) {
    return (
      <AccessRestrictedCard message="You do not have permission to view synchronization or notification outbox telemetry." />
    );
  }

  const monitorSubtitle =
    loadingSync && !data
      ? "Loading..."
      : data
        ? `Active node: ${data.nodeId} (${data.nodeOrigin})`
        : "Sync status unavailable";

  const canResolveConflicts = data?.canResolve ?? canResolveCap;

  return (
    <div className="space-y-6">
      <Card
        title="Local & Cloud Synchronization Monitor"
        subtitle={monitorSubtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingSync || refreshingSync || syncing}
              onClick={() => void Promise.all([loadSyncStatus(), loadNotifications()])}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-chiseled bg-paper px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-60"
            >
              {(refreshingSync || refreshingNotif) && <Spinner className="h-3.5 w-3.5" />}
              Refresh
            </button>
            {data?.nodeOrigin === "local" && (data.canTrigger ?? canTriggerCap) && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void triggerSync()}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {syncing && <Spinner className="h-3.5 w-3.5" />}
                {syncing ? "Syncing..." : "Sync Now"}
              </button>
            )}
          </div>
        }
      >
        {syncError && (
          <FormAlert tone="error" className="mb-4">
            {syncError}
          </FormAlert>
        )}
        {syncNotice && (
          <FormAlert tone="success" className="mb-4">
            {syncNotice}
          </FormAlert>
        )}
        {refreshingSync && !loadingSync && (
          <div className="mb-3 flex justify-end">
            <InlineRefreshBadge label="Refreshing sync monitor..." />
          </div>
        )}
        {loadingSync && !data ? (
          <SectionLoader label="Loading synchronization status..." rows={3} />
        ) : null}
        {data && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-chiseled bg-limestone p-4">
                <div className="text-xs font-medium text-muted-stone">Last Synced (PHT)</div>
                <div className="tabular-nums mt-1.5 text-sm font-semibold text-ink">
                  {data.checkpoint?.lastSyncedAt
                    ? formatPhtDateTime(data.checkpoint.lastSyncedAt)
                    : "Never"}
                </div>
              </div>
              <div className="rounded-xl border border-chiseled bg-limestone p-4">
                <div className="text-xs font-medium text-muted-stone">Pending Outbox Records</div>
                <div className="tabular-nums mt-1.5 font-serif text-2xl font-medium text-ink">
                  {data.pendingOutboxCount}
                </div>
              </div>
              <div className="rounded-xl border border-chiseled bg-limestone p-4">
                <div className="text-xs font-medium text-muted-stone">Pending Encrypted Blobs</div>
                <div className="tabular-nums mt-1.5 font-serif text-2xl font-medium text-ink">
                  {data.pendingBlobCount}
                </div>
              </div>
              <div className="rounded-xl border border-chiseled bg-limestone p-4">
                <div className="text-xs font-medium text-muted-stone">Unresolved Conflicts</div>
                <div className="tabular-nums mt-1.5 font-serif text-2xl font-medium text-ink">
                  {data.unresolvedConflictCount ?? data.unresolvedConflicts.length}
                </div>
              </div>
            </div>

            {data.checkpoint?.lastError && (
              <FormAlert tone="error">
                Last Sync Error: {data.checkpoint.lastError}
              </FormAlert>
            )}
          </div>
        )}
      </Card>

      <Card
        title="Sync Conflict Review Queue"
        subtitle="Compare local vs. remote state snapshots before marking a conflict as reviewed."
      >
        {loadingSync && !data ? (
          <div className="rounded-xl border border-dashed border-chiseled bg-limestone p-6 text-center text-sm text-muted-stone">
            Loading synchronization conflicts...
          </div>
        ) : !data ? (
          <div className="rounded-xl border border-dashed border-chiseled bg-limestone p-6 text-center text-sm text-muted-stone">
            Synchronization conflicts unavailable.
          </div>
        ) : data.unresolvedConflicts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-chiseled bg-limestone p-6 text-center text-sm text-muted-stone">
            No unresolved synchronization conflicts.
          </div>
        ) : (
          <ul className="space-y-4 text-sm">
            {data.unresolvedConflicts.map((c) => {
              const diffKeys = getDiffKeys(c.localSnapshot, c.remoteSnapshot);
              const entityLink = getEntityAdminLink(c.entityType);
              return (
                <li
                  key={c.id}
                  className="rounded-2xl border border-chiseled bg-limestone p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-umber">
                        {c.entityType}
                      </span>
                      <span className="font-mono text-xs text-muted-stone">
                        {shortUuid(c.entityId)}
                      </span>
                      <StatusBadge status={c.resolutionRule} />
                      <span className="tabular-nums text-xs text-muted-stone">
                        {formatPhtDateTime(c.createdAt)}
                      </span>
                      {entityLink && (
                        <Link
                          href={entityLink.href}
                          className="rounded-lg border border-chiseled bg-paper px-2.5 py-1 text-[11px] font-semibold text-umber hover:bg-travertine"
                        >
                          Open {entityLink.label}
                        </Link>
                      )}
                    </div>
                    {canResolveConflicts && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolveError(null);
                          setResolutionNotes("");
                          setResolvingConflict(c);
                        }}
                        className="whitespace-nowrap rounded-lg bg-umber px-3.5 py-1.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                      >
                        Mark Reviewed
                      </button>
                    )}
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-chiseled bg-travertine p-3">
                      <div className="mb-2 text-xs font-semibold text-ink-secondary">
                        Local Snapshot
                      </div>
                      {renderSnapshotEntries(
                        c.localSnapshot,
                        diffKeys,
                        "border border-brass/30 bg-brass-wash"
                      )}
                    </div>
                    <div className="rounded-xl border border-chiseled bg-travertine p-3">
                      <div className="mb-2 text-xs font-semibold text-ink-secondary">
                        Remote Snapshot
                      </div>
                      {renderSnapshotEntries(
                        c.remoteSnapshot,
                        diffKeys,
                        "border border-crimson/25 bg-crimson-wash"
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {data?.recentResolvedConflicts && data.recentResolvedConflicts.length > 0 && (
          <div className="mt-6 border-t border-parchment pt-4">
            <h3 className="mb-3 text-xs font-semibold text-ink-secondary">
              Recently Reviewed Conflicts
            </h3>
            <ul className="divide-y divide-parchment text-xs">
              {data.recentResolvedConflicts.map((rc) => (
                <li key={rc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-umber">{rc.entityType}</span>
                    <span className="font-mono text-muted-stone">{shortUuid(rc.entityId)}</span>
                    <StatusBadge status={rc.resolutionRule} />
                  </div>
                  <div className="tabular-nums text-muted-stone">
                    {rc.resolvedByName ?? "Staff"} ·{" "}
                    {rc.resolvedAt ? formatPhtDateTime(rc.resolvedAt) : "—"}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card
        title="Notification Outbox"
        subtitle="Track transactional parish emails and retry FAILED_PERMANENT deliveries."
        action={
          canRetryNotif && notifCounts.pending > 0 ? (
            <button
              type="button"
              disabled={processingNotif}
              onClick={() => void processPendingNotifications()}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-chiseled bg-paper px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-60"
            >
              {processingNotif && <Spinner className="h-3.5 w-3.5" />}
              {processingNotif ? "Processing..." : "Process Pending"}
            </button>
          ) : undefined
        }
      >
        {notifError && (
          <FormAlert tone="error" className="mb-4">
            {notifError}
          </FormAlert>
        )}
        {notifNotice && (
          <FormAlert tone="success" className="mb-4">
            {notifNotice}
          </FormAlert>
        )}
        {refreshingNotif && !loadingNotif && (
          <div className="mb-3 flex justify-end">
            <InlineRefreshBadge label="Refreshing notification outbox..." />
          </div>
        )}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-chiseled bg-limestone p-3.5">
            <div className="text-xs font-medium text-muted-stone">Pending</div>
            <div className="tabular-nums mt-1 font-serif text-xl text-ink">
              {notifCounts.pending}
            </div>
          </div>
          <div className="rounded-xl border border-chiseled bg-limestone p-3.5">
            <div className="text-xs font-medium text-muted-stone">Sending</div>
            <div className="tabular-nums mt-1 font-serif text-xl text-brass-deep">
              {notifCounts.sending}
            </div>
          </div>
          <div className="rounded-xl border border-chiseled bg-limestone p-3.5">
            <div className="text-xs font-medium text-muted-stone">Failed Permanent</div>
            <div className="tabular-nums mt-1 font-serif text-xl text-crimson-deep">
              {notifCounts.failedPermanent}
            </div>
          </div>
          <div className="rounded-xl border border-chiseled bg-limestone p-3.5">
            <div className="text-xs font-medium text-muted-stone">Sent</div>
            <div className="tabular-nums mt-1 font-serif text-xl text-olive">
              {notifCounts.sent}
            </div>
          </div>
          <div className="rounded-xl border border-chiseled bg-limestone p-3.5">
            <div className="text-xs font-medium text-muted-stone">Total Queued</div>
            <div className="tabular-nums mt-1 font-serif text-xl text-ink">
              {notifCounts.total}
            </div>
          </div>
        </div>

        <form
          onSubmit={applyNotificationFilters}
          noValidate
          className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-chiseled bg-limestone p-4"
        >
          <FormField
            id="notif-status-filter"
            label="Delivery Status"
            className="min-w-[170px] flex-1"
          >
            <Select
              id="notif-status-filter"
              uiSize="sm"
              value={statusInput}
              onChange={(e) => setStatusInput(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="FAILED_PERMANENT">Failed Permanent</option>
              <option value="PENDING">Pending</option>
              <option value="SENDING">Sending</option>
              <option value="SENT">Sent</option>
            </Select>
          </FormField>

          <FormField
            id="notif-search"
            label="Search Recipient, Template, or Error"
            className="min-w-[200px] flex-[2]"
          >
            <Input
              id="notif-search"
              type="text"
              uiSize="sm"
              maxLength={200}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="e.g. donor@email.com or SMTP"
            />
          </FormField>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={loadingNotif || refreshingNotif}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {(loadingNotif || refreshingNotif) && <Spinner className="h-3.5 w-3.5" />}
              Filter
            </button>
            <button
              type="button"
              onClick={clearNotificationFilters}
              disabled={loadingNotif || refreshingNotif}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-60"
            >
              Clear
            </button>
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-3 pr-4 font-semibold">Time (PHT)</th>
                <th className="py-3 pr-4 font-semibold">Channel</th>
                <th className="py-3 pr-4 font-semibold">Recipient</th>
                <th className="py-3 pr-4 font-semibold">Template</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                <th className="py-3 pr-4 font-semibold">Attempts</th>
                <th className="py-3 pr-4 font-semibold">Last Error</th>
                <th className="py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {loadingNotif ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-muted-stone">
                    <span className="inline-flex items-center gap-2">
                      <Spinner className="h-4 w-4 text-umber" />
                      Loading notification outbox...
                    </span>
                  </td>
                </tr>
              ) : notifications.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-muted-stone">
                    No notifications match the current filter.
                  </td>
                </tr>
              ) : (
                notifications.map((n) => {
                  const showRetry =
                    (canRetryNotif || canTriggerCap) &&
                    (n.status === "FAILED_PERMANENT" ||
                      n.status === "SENDING" ||
                      (n.status === "PENDING" && n.attemptCount > 0));
                  return (
                    <tr key={n.id} className="transition-colors hover:bg-limestone">
                      <td className="tabular-nums whitespace-nowrap py-3 pr-4 text-ink">
                        {formatPhtDateTime(n.createdAt)}
                      </td>
                      <td className="py-3 pr-4 text-muted-stone">{n.channel}</td>
                      <td className="py-3 pr-4 font-medium text-ink">{n.recipient}</td>
                      <td className="py-3 pr-4 font-mono text-umber">{n.templateName}</td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={n.status} />
                      </td>
                      <td className="tabular-nums py-3 pr-4 text-ink-secondary">
                        {n.attemptCount}
                      </td>
                      <td className="max-w-xs break-words py-3 pr-4 text-crimson-deep">
                        {n.lastError && n.lastError.trim() ? n.lastError : "—"}
                      </td>
                      <td className="py-3">
                        {showRetry ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRetryError(null);
                              setRetryingNotif(n);
                            }}
                            className="whitespace-nowrap rounded-lg bg-umber px-3 py-1.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                          >
                            Retry
                          </button>
                        ) : (
                          <span className="text-muted-stone">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(resolvingConflict)}
        title="Mark Sync Conflict as Reviewed"
        description={
          resolvingConflict
            ? `Confirm you reviewed local vs. remote snapshots for ${resolvingConflict.entityType} (${resolvingConflict.entityId}) resolved by ${resolvingConflict.resolutionRule}. This dismisses it from the unresolved queue.`
            : ""
        }
        confirmLabel="Confirm Reviewed"
        tone="primary"
        busy={resolveBusy}
        error={resolveError}
        onCancel={() => {
          if (!resolveBusy) {
            setResolvingConflict(null);
            setResolutionNotes("");
            setResolveError(null);
          }
        }}
        onConfirm={confirmResolveConflict}
      >
        <FormField
          id="resolve-conflict-notes"
          label="Review Notes"
          optionalLabel="optional"
          charCount={{ current: resolutionNotes.length, max: 500 }}
        >
          <Textarea
            id="resolve-conflict-notes"
            rows={2}
            uiSize="sm"
            maxLength={500}
            value={resolutionNotes}
            onChange={(e) => setResolutionNotes(e.target.value)}
            placeholder="Optional explanation of manual follow-up or verification..."
          />
        </FormField>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(retryingNotif)}
        title="Retry Notification Delivery"
        description={
          retryingNotif
            ? `Reset ${retryingNotif.templateName} notification to ${retryingNotif.recipient} back to PENDING (0 attempts)?${retryingNotif.lastError ? ` Previous error: ${retryingNotif.lastError}` : ""}`
            : ""
        }
        confirmLabel="Confirm Retry"
        tone="primary"
        busy={retryBusy}
        error={retryError}
        onCancel={() => {
          if (!retryBusy) {
            setRetryingNotif(null);
            setRetryError(null);
          }
        }}
        onConfirm={confirmRetryNotification}
      />
    </div>
  );
}
