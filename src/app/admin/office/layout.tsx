import { getOfficeMirrorMeta, isOfficeMirrorMode } from "@/lib/office/db";
import { formatPhtDateTime } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AdminOfficeLayout({ children }: { children: React.ReactNode }) {
  const mirrorMode = isOfficeMirrorMode();
  const meta = mirrorMode ? await getOfficeMirrorMeta() : null;
  const lastSyncedLabel = meta?.lastSyncedAt ? formatPhtDateTime(meta.lastSyncedAt) : null;

  return (
    <div className="space-y-5">
      {mirrorMode && (
        <div className="office-no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brass/30 bg-brass-wash px-4 py-2.5 text-xs text-brass-deep">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-2 w-2 rounded-full bg-brass" aria-hidden="true" />
            <span className="font-semibold">Office Mirror (Read-Only on Cloud)</span>
            <span className="hidden text-brass-deep/80 sm:inline">
              — Print reports, certificates &amp; intentions 24/7. Encode new entries on the parish
              office PC.
            </span>
          </div>
          <span className="rounded-full border border-brass/25 bg-paper px-2.5 py-0.5 font-medium tabular-nums">
            {lastSyncedLabel
              ? `Last synced: ${lastSyncedLabel}`
              : "Awaiting first sync from the office PC"}
          </span>
        </div>
      )}
      {children}
    </div>
  );
}
