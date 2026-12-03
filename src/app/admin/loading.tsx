import { Spinner } from "@/components/ui/spinner";

export default function AdminLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <div className="inline-flex items-center gap-2 rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-medium text-muted-stone">
        <Spinner className="h-3.5 w-3.5 text-umber" />
        <span>Loading workspace...</span>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-28 animate-pulse rounded-3xl border border-chiseled bg-paper" />
        <div className="h-28 animate-pulse rounded-3xl border border-chiseled bg-paper" />
        <div className="h-28 animate-pulse rounded-3xl border border-chiseled bg-paper" />
        <div className="h-28 animate-pulse rounded-3xl border border-chiseled bg-paper" />
      </div>
      <div className="h-72 animate-pulse rounded-3xl border border-chiseled bg-paper" />
    </div>
  );
}
