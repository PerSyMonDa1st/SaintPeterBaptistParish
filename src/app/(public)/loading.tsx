export default function PublicLoading() {
  return (
    <div className="w-full">
      <div className="h-[260px] w-full animate-pulse border-b border-chiseled bg-ink/85 sm:h-[300px]" />
      <div className="mx-auto max-w-7xl space-y-6 px-5 py-14 sm:px-8 sm:py-20">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-parchment" />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <div className="h-56 animate-pulse rounded-2xl border border-chiseled bg-paper" />
          <div className="h-56 animate-pulse rounded-2xl border border-chiseled bg-paper" />
          <div className="h-56 animate-pulse rounded-2xl border border-chiseled bg-paper" />
        </div>
      </div>
    </div>
  );
}
