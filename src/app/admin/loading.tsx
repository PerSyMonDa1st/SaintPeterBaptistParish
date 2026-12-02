export default function AdminLoading() {
  return (
    <div className="space-y-6">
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
