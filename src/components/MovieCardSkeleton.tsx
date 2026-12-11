export function MovieCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#0F1D2E] animate-pulse"
    >
      <div className="aspect-[2/3] w-full bg-[#15273D]" />
      <div className="px-3 pt-2.5 pb-2.5 space-y-2">
        <div className="h-4 w-4/5 rounded bg-[#182C45]" />
        <div className="h-3 w-2/3 rounded bg-[#15273D]" />
        <div className="h-3 w-3/4 rounded bg-[#132338]" />
        <div className="flex items-center gap-1.5 pt-1">
          <div className="h-5 w-5 rounded bg-[#182C45]" />
          <div className="h-5 w-5 rounded bg-[#182C45]" />
        </div>
      </div>
      <div className="border-t border-white/[0.06] bg-[#0A1624] p-2 space-y-1.5">
        <div className="h-8 w-full rounded-lg bg-[#132338]" />
        <div className="flex items-center gap-1.5">
          <div className="h-8 flex-1 rounded-lg bg-[#132338]" />
          <div className="h-8 w-8 rounded-lg bg-[#132338]" />
        </div>
      </div>
    </div>
  );
}
