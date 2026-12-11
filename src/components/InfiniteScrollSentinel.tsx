import { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';

interface InfiniteScrollSentinelProps {
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  itemCount: number;
  hasError?: boolean;
  label?: string;
  loadingLabel?: string;
  onLoadMore: () => void;
}

export function InfiniteScrollSentinel({
  hasMore,
  isLoading,
  isLoadingMore,
  itemCount,
  hasError = false,
  label = 'Load More',
  loadingLabel = 'Loading more...',
  onLoadMore,
}: InfiniteScrollSentinelProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || isLoading || isLoadingMore || hasError) {
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    let triggered = false;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && entry.isIntersecting && !triggered) {
          triggered = true;
          onLoadMoreRef.current();
        }
      },
      {
        root: null,
        rootMargin: '0px 0px 420px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, isLoading, isLoadingMore, hasError, itemCount]);

  if (!hasMore && !isLoadingMore) {
    return null;
  }

  return (
    <div
      ref={sentinelRef}
      className="flex flex-col items-center justify-center gap-2.5 pt-4 pb-3"
    >
      {isLoadingMore ? (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex h-10 items-center gap-2.5 rounded-full border border-[#01B4E4]/25 bg-[#0F1D2E]/90 px-4 text-xs sm:text-sm font-medium text-slate-200 shadow-sm"
        >
          <Loader2
            className="h-4 w-4 animate-spin text-[#01B4E4]"
            aria-hidden="true"
          />
          <span>{loadingLabel}</span>
        </div>
      ) : hasMore ? (
        <button
          type="button"
          onClick={onLoadMore}
          className="inline-flex h-10 min-w-[170px] items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-[#0F1D2E] px-5 text-xs sm:text-sm font-semibold text-slate-200 transition-colors duration-150 hover:border-[#01B4E4]/60 hover:bg-[#13263B] hover:text-white touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
        >
          <span>{hasError ? 'Retry Loading More' : label}</span>
        </button>
      ) : null}
    </div>
  );
}
