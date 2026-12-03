"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { Card } from "@/components/ui/card";
import { InlineRefreshBadge, Spinner } from "@/components/ui/spinner";
import { getCached, setCached } from "@/lib/client-cache";
import { formatPhtDateTime } from "@/lib/time";

interface AuditRow {
  id: string;
  actorId: string | null;
  actorRole: string;
  actorName: string | null;
  actorEmail: string | null;
  originNode: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

interface AuditResponse {
  logs?: AuditRow[];
  total?: number;
  limit?: number;
  offset?: number;
  entityTypes?: string[];
  canViewAll?: boolean;
  error?: string;
}

interface AuditCacheData {
  logs: AuditRow[];
  total: number;
  entityTypes: string[];
  canViewAll: boolean;
}

const PAGE_LIMIT = 50;
const AUDIT_DEFAULT_CACHE_KEY = "admin:audit:default";

function shortUuid(id: string): string {
  return id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

export default function AdminAuditPage() {
  const router = useRouter();
  const detailTitleId = useId();
  const initialCached = getCached<AuditCacheData>(AUDIT_DEFAULT_CACHE_KEY);

  const [logs, setLogs] = useState<AuditRow[]>(() => initialCached?.logs ?? []);
  const [total, setTotal] = useState(() => initialCached?.total ?? 0);
  const [entityTypes, setEntityTypes] = useState<string[]>(() => initialCached?.entityTypes ?? []);
  const [canViewAll, setCanViewAll] = useState(() => initialCached?.canViewAll ?? true);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Draft filter inputs
  const [qInput, setQInput] = useState("");
  const [entityTypeInput, setEntityTypeInput] = useState("");
  const [originNodeInput, setOriginNodeInput] = useState("");
  const [fromDateInput, setFromDateInput] = useState("");
  const [toDateInput, setToDateInput] = useState("");

  // Applied filter & pagination state
  const [appliedFilters, setAppliedFilters] = useState({
    q: "",
    entityType: "",
    originNode: "",
    fromDate: "",
    toDate: "",
    offset: 0,
  });

  const [selectedLog, setSelectedLog] = useState<AuditRow | null>(null);

  const loadLogs = useCallback(async () => {
    const isDefault =
      !appliedFilters.q &&
      !appliedFilters.entityType &&
      !appliedFilters.originNode &&
      !appliedFilters.fromDate &&
      !appliedFilters.toDate &&
      appliedFilters.offset === 0;
    const hasCached = isDefault && getCached<AuditCacheData>(AUDIT_DEFAULT_CACHE_KEY) !== undefined;
    if (hasCached) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", String(PAGE_LIMIT));
      params.set("offset", String(appliedFilters.offset));
      if (appliedFilters.q) params.set("q", appliedFilters.q);
      if (appliedFilters.entityType) params.set("entityType", appliedFilters.entityType);
      if (appliedFilters.originNode) params.set("originNode", appliedFilters.originNode);
      if (appliedFilters.fromDate) params.set("fromDate", appliedFilters.fromDate);
      if (appliedFilters.toDate) params.set("toDate", appliedFilters.toDate);

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as AuditResponse;
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to load audit logs.");
      }

      const nextLogs = data.logs ?? [];
      const nextTotal = Number(data.total ?? 0);
      const nextEntityTypes = data.entityTypes ?? [];
      const nextCanViewAll = Boolean(data.canViewAll ?? true);

      setLogs(nextLogs);
      setTotal(nextTotal);
      setEntityTypes(nextEntityTypes);
      setCanViewAll(nextCanViewAll);

      if (isDefault) {
        setCached<AuditCacheData>(AUDIT_DEFAULT_CACHE_KEY, {
          logs: nextLogs,
          total: nextTotal,
          entityTypes: nextEntityTypes,
          canViewAll: nextCanViewAll,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading audit logs.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [appliedFilters, router]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    if (!selectedLog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedLog(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedLog]);

  function handleApplyFilters(e: React.FormEvent) {
    e.preventDefault();
    setAppliedFilters({
      q: qInput.trim(),
      entityType: entityTypeInput,
      originNode: originNodeInput,
      fromDate: fromDateInput,
      toDate: toDateInput,
      offset: 0,
    });
  }

  function handleClearFilters() {
    setQInput("");
    setEntityTypeInput("");
    setOriginNodeInput("");
    setFromDateInput("");
    setToDateInput("");
    setAppliedFilters({
      q: "",
      entityType: "",
      originNode: "",
      fromDate: "",
      toDate: "",
      offset: 0,
    });
  }

  const startRow = total === 0 ? 0 : appliedFilters.offset + 1;
  const endRow = Math.min(total, appliedFilters.offset + logs.length);
  const hasPrev = appliedFilters.offset > 0;
  const hasNext = appliedFilters.offset + logs.length < total;

  return (
    <div className="space-y-6">
      <Card
        eyebrow="Security & Compliance"
        title="Immutable Audit Trail"
        subtitle={
          canViewAll
            ? "Every privileged action, approval, void, and certificate issuance."
            : "Financial audit trail scoped to donations, receipts, ledger, and offertory records."
        }
      >
        <form onSubmit={handleApplyFilters} className="mb-6 grid gap-3 rounded-2xl border border-chiseled bg-limestone p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2">
            <label htmlFor="audit-search" className="mb-1 block text-xs font-semibold text-ink-secondary">
              Search Action, Reason, Actor, or Entity ID
            </label>
            <input
              id="audit-search"
              type="text"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="e.g. BLOG_POST_CREATED, OR, name..."
              className="w-full rounded-xl border border-chiseled bg-paper px-3 py-2 text-xs text-ink"
            />
          </div>

          <div>
            <label htmlFor="audit-entity-type" className="mb-1 block text-xs font-semibold text-ink-secondary">
              Entity Type
            </label>
            <select
              id="audit-entity-type"
              value={entityTypeInput}
              onChange={(e) => setEntityTypeInput(e.target.value)}
              className="w-full rounded-xl border border-chiseled bg-paper px-3 py-2 text-xs text-ink"
            >
              <option value="">All Entities</option>
              {entityTypes.map((et) => (
                <option key={et} value={et}>
                  {et}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="audit-origin-node" className="mb-1 block text-xs font-semibold text-ink-secondary">
              Node
            </label>
            <select
              id="audit-origin-node"
              value={originNodeInput}
              onChange={(e) => setOriginNodeInput(e.target.value)}
              className="w-full rounded-xl border border-chiseled bg-paper px-3 py-2 text-xs text-ink"
            >
              <option value="">All Nodes</option>
              <option value="cloud">cloud</option>
              <option value="local">local</option>
            </select>
          </div>

          <div>
            <label htmlFor="audit-from-date" className="mb-1 block text-xs font-semibold text-ink-secondary">
              From Date (PHT)
            </label>
            <input
              id="audit-from-date"
              type="date"
              value={fromDateInput}
              onChange={(e) => setFromDateInput(e.target.value)}
              className="w-full rounded-xl border border-chiseled bg-paper px-3 py-2 text-xs text-ink"
            />
          </div>

          <div>
            <label htmlFor="audit-to-date" className="mb-1 block text-xs font-semibold text-ink-secondary">
              To Date (PHT)
            </label>
            <input
              id="audit-to-date"
              type="date"
              value={toDateInput}
              onChange={(e) => setToDateInput(e.target.value)}
              className="w-full rounded-xl border border-chiseled bg-paper px-3 py-2 text-xs text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-6">
            <button
              type="submit"
              disabled={loading || refreshing}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {(loading || refreshing) && <Spinner className="h-3.5 w-3.5" />}
              Apply Filters
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              disabled={loading || refreshing}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-60"
            >
              Clear
            </button>
            {refreshing && !loading && <InlineRefreshBadge label="Refreshing audit trail..." />}
          </div>
        </form>

        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-xs text-crimson-deep"
          >
            {error}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-3 pr-4 font-semibold">Time (PHT)</th>
                <th className="py-3 pr-4 font-semibold">Node</th>
                <th className="py-3 pr-4 font-semibold">Actor</th>
                <th className="py-3 pr-4 font-semibold">Action</th>
                <th className="py-3 pr-4 font-semibold">Entity</th>
                <th className="py-3 pr-4 font-semibold">Reason</th>
                <th className="py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-stone">
                    <span className="inline-flex items-center gap-2">
                      <Spinner className="h-4 w-4 text-umber" />
                      Loading audit events...
                    </span>
                  </td>
                </tr>
              ) : error && logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-crimson-deep">
                    Unable to display audit events while an error is active.
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-stone">
                    No matching audit events found.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="transition-colors hover:bg-limestone">
                    <td className="tabular-nums whitespace-nowrap py-3 pr-4 text-ink">
                      {formatPhtDateTime(l.createdAt)}
                    </td>
                    <td className="py-3 pr-4 text-muted-stone">{l.originNode}</td>
                    <td className="py-3 pr-4 text-ink-secondary">
                      <div className="font-medium text-ink">{l.actorName || "System / Automated"}</div>
                      <div className="text-[11px] text-muted-stone">{l.actorRole}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-umber">{l.action}</td>
                    <td className="py-3 pr-4 text-muted-stone">
                      <div className="font-medium text-ink-secondary">{l.entityType}</div>
                      <div className="font-mono text-[11px]">{shortUuid(l.entityId)}</div>
                    </td>
                    <td className="max-w-xs break-words py-3 pr-4 text-muted-stone">
                      {l.reason && l.reason.trim() ? l.reason : "—"}
                    </td>
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(l)}
                        className="whitespace-nowrap rounded-lg border border-chiseled bg-paper px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-parchment pt-4 text-xs text-muted-stone">
          <span>
            Showing {startRow}–{endRow} of {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasPrev || loading}
              onClick={() =>
                setAppliedFilters((prev) => ({
                  ...prev,
                  offset: Math.max(0, prev.offset - PAGE_LIMIT),
                }))
              }
              className="whitespace-nowrap rounded-lg border border-chiseled bg-paper px-3 py-1.5 font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!hasNext || loading}
              onClick={() =>
                setAppliedFilters((prev) => ({
                  ...prev,
                  offset: prev.offset + PAGE_LIMIT,
                }))
              }
              className="whitespace-nowrap rounded-lg border border-chiseled bg-paper px-3 py-1.5 font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </Card>

      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => setSelectedLog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={detailTitleId}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-parchment pb-4">
              <div>
                <p className="font-mono text-xs text-umber">{selectedLog.action}</p>
                <h2 id={detailTitleId} className="mt-1 font-serif text-xl font-normal text-ink">
                  Audit Entry Details
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
              >
                Close
              </button>
            </div>

            <dl className="mt-4 grid gap-3 rounded-2xl border border-chiseled bg-limestone p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-muted-stone">Audit ID</dt>
                <dd className="mt-0.5 break-all font-mono text-ink">{selectedLog.id}</dd>
              </div>
              <div>
                <dt className="font-semibold text-muted-stone">Timestamp (PHT)</dt>
                <dd className="mt-0.5 text-ink">{formatPhtDateTime(selectedLog.createdAt)}</dd>
              </div>
              <div>
                <dt className="font-semibold text-muted-stone">Actor</dt>
                <dd className="mt-0.5 text-ink">
                  {selectedLog.actorName || "System / Automated"}
                  {selectedLog.actorEmail ? ` (${selectedLog.actorEmail})` : ""} · {selectedLog.actorRole}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-muted-stone">Origin Node</dt>
                <dd className="mt-0.5 text-ink">{selectedLog.originNode}</dd>
              </div>
              <div>
                <dt className="font-semibold text-muted-stone">Entity</dt>
                <dd className="mt-0.5 break-all font-mono text-ink">
                  {selectedLog.entityType} / {selectedLog.entityId}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-muted-stone">Reason</dt>
                <dd className="mt-0.5 break-words text-ink">
                  {selectedLog.reason && selectedLog.reason.trim() ? selectedLog.reason : "—"}
                </dd>
              </div>
            </dl>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-chiseled bg-limestone p-4">
                <h3 className="text-xs font-semibold text-ink-secondary">Before State</h3>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-ink">
                  {selectedLog.beforeState
                    ? JSON.stringify(selectedLog.beforeState, null, 2)
                    : "None (created)"}
                </pre>
              </div>
              <div className="rounded-2xl border border-chiseled bg-limestone p-4">
                <h3 className="text-xs font-semibold text-ink-secondary">After State</h3>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-ink">
                  {selectedLog.afterState
                    ? JSON.stringify(selectedLog.afterState, null, 2)
                    : "None"}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
