"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card } from "@/components/ui/card";
import {
  FormAlert,
  FormField,
  FormModal,
  Input,
  Select,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, Spinner } from "@/components/ui/spinner";
import type { StaffRole } from "@/db/schema/common";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, setCached } from "@/lib/client-cache";
import { isValidIsoDate } from "@/lib/form-validation";
import { formatStaffDisplayName } from "@/lib/staff-identity";
import { formatPhtDateTime } from "@/lib/time";

interface AuditRow {
  id: string;
  actorId: string | null;
  actorRole: string;
  actorName: string | null;
  actorHonorific: string | null;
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
  const sessionUser = useAdminSession();
  const canAllCap = sessionUser ? hasCapability(sessionUser.role, "audit:all") : false;
  const canFinanceCap = sessionUser ? hasCapability(sessionUser.role, "audit:finance") : false;
  const canAccessAudit = canAllCap || canFinanceCap;
  const initialCached = canAccessAudit
    ? getCached<AuditCacheData>(AUDIT_DEFAULT_CACHE_KEY)
    : undefined;

  const [logs, setLogs] = useState<AuditRow[]>(() => initialCached?.logs ?? []);
  const [total, setTotal] = useState(() => initialCached?.total ?? 0);
  const [entityTypes, setEntityTypes] = useState<string[]>(() => initialCached?.entityTypes ?? []);
  const [canViewAll, setCanViewAll] = useState(() => initialCached?.canViewAll ?? canAllCap);
  const [loading, setLoading] = useState(canAccessAudit && !initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Draft filter inputs
  const [qInput, setQInput] = useState("");
  const [entityTypeInput, setEntityTypeInput] = useState("");
  const [originNodeInput, setOriginNodeInput] = useState("");
  const [fromDateInput, setFromDateInput] = useState("");
  const [toDateInput, setToDateInput] = useState("");
  const [filterDateError, setFilterDateError] = useState<string | null>(null);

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

  const loadLogs = useCallback(
    async (signal?: AbortSignal) => {
      if (!canAccessAudit) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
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

        const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, { signal });
        if (signal?.aborted) return;
        if (res.status === 401) {
          redirectToAdminLogin();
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
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "Network error loading audit logs.");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [appliedFilters, canAccessAudit]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLogs(controller.signal);
    return () => controller.abort();
  }, [loadLogs]);

  function handleApplyFilters(e: React.FormEvent) {
    e.preventDefault();
    if (fromDateInput && toDateInput) {
      if (!isValidIsoDate(fromDateInput) || !isValidIsoDate(toDateInput)) {
        setFilterDateError("Please enter valid calendar dates.");
        return;
      }
      if (fromDateInput > toDateInput) {
        setFilterDateError("To Date must be on or after From Date.");
        return;
      }
    }
    setFilterDateError(null);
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
    setFilterDateError(null);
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

  if (!canAccessAudit) {
    return (
      <AccessRestrictedCard
        title="Immutable Audit Trail"
        message="Your staff role does not include access to parish or financial audit logs."
      />
    );
  }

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
        <form
          onSubmit={handleApplyFilters}
          noValidate
          className="mb-6 grid gap-3 rounded-2xl border border-chiseled bg-limestone p-4 sm:grid-cols-2 lg:grid-cols-12"
        >
          <FormField
            id="audit-search"
            label="Search Action, Reason, Actor, or Entity ID"
            className="sm:col-span-2 lg:col-span-6"
          >
            <Input
              id="audit-search"
              type="text"
              uiSize="sm"
              maxLength={200}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="e.g. BLOG_POST_CREATED, OR, name..."
            />
          </FormField>

          <FormField
            id="audit-entity-type"
            label="Entity Type"
            className="lg:col-span-3"
          >
            <Select
              id="audit-entity-type"
              uiSize="sm"
              value={entityTypeInput}
              onChange={(e) => setEntityTypeInput(e.target.value)}
            >
              <option value="">All Entities</option>
              {entityTypes.map((et) => (
                <option key={et} value={et}>
                  {et}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="audit-origin-node" label="Node" className="lg:col-span-3">
            <Select
              id="audit-origin-node"
              uiSize="sm"
              value={originNodeInput}
              onChange={(e) => setOriginNodeInput(e.target.value)}
            >
              <option value="">All Nodes</option>
              <option value="cloud">Cloud</option>
              <option value="local">Local</option>
            </Select>
          </FormField>

          <FormField
            id="audit-from-date"
            label="From Date (PHT)"
            className="lg:col-span-3"
          >
            <Input
              id="audit-from-date"
              type="date"
              uiSize="sm"
              max={toDateInput || undefined}
              value={fromDateInput}
              onChange={(e) => {
                setFromDateInput(e.target.value);
                setFilterDateError(null);
              }}
            />
          </FormField>

          <FormField
            id="audit-to-date"
            label="To Date (PHT)"
            className="lg:col-span-3"
            error={filterDateError}
          >
            <Input
              id="audit-to-date"
              type="date"
              uiSize="sm"
              min={fromDateInput || undefined}
              value={toDateInput}
              onChange={(e) => {
                setToDateInput(e.target.value);
                setFilterDateError(null);
              }}
              invalid={Boolean(filterDateError)}
              aria-describedby={getFieldDescribedBy("audit-to-date", filterDateError)}
            />
          </FormField>

          <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2 lg:col-span-6 lg:self-end lg:pb-0.5">
            {refreshing && !loading && <InlineRefreshBadge label="Refreshing audit trail..." />}
            <button
              type="button"
              onClick={handleClearFilters}
              disabled={loading || refreshing}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine disabled:opacity-60"
            >
              Clear
            </button>
            <button
              type="submit"
              disabled={loading || refreshing}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {(loading || refreshing) && <Spinner className="h-3.5 w-3.5" />}
              Apply Filters
            </button>
          </div>
        </form>

        {error && (
          <FormAlert tone="error" className="mb-4">
            {error}
          </FormAlert>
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
                      {formatPhtDateTime(l.createdAt, { includeSeconds: true })}
                    </td>
                    <td className="py-3 pr-4 text-muted-stone">{l.originNode}</td>
                    <td className="py-3 pr-4 text-ink-secondary">
                      <div className="font-medium text-ink">
                        {l.actorName
                          ? formatStaffDisplayName(
                              l.actorName,
                              l.actorHonorific,
                              l.actorRole as StaffRole
                            )
                          : "System / Automated"}
                      </div>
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

      <FormModal
        open={selectedLog !== null}
        title="Audit Entry Details"
        subtitle={selectedLog?.action}
        onClose={() => setSelectedLog(null)}
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setSelectedLog(null)}
            className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
          >
            Close
          </button>
        }
      >
        {selectedLog && (
          <div className="space-y-5">
            <dl className="grid gap-3 rounded-2xl border border-chiseled bg-limestone p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-muted-stone">Audit ID</dt>
                <dd className="mt-0.5 break-all font-mono text-ink">{selectedLog.id}</dd>
              </div>
              <div>
                <dt className="font-semibold text-muted-stone">Timestamp (PHT)</dt>
                <dd className="mt-0.5 text-ink">
                  {formatPhtDateTime(selectedLog.createdAt, { includeSeconds: true })}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-muted-stone">Actor</dt>
                <dd className="mt-0.5 text-ink">
                  {selectedLog.actorName
                    ? formatStaffDisplayName(
                        selectedLog.actorName,
                        selectedLog.actorHonorific,
                        selectedLog.actorRole as StaffRole
                      )
                    : "System / Automated"}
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

            <div className="grid gap-4 sm:grid-cols-2">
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
        )}
      </FormModal>
    </div>
  );
}
