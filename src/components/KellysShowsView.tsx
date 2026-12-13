import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  Check,
  Pin,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import {
  fetchShowEpisodesFromTvmaze,
  getCachedShowEpisodes,
  isShowEpisodesCacheFresh,
} from '../services/tvmazeEpisodes';
import { isShowCaughtUp, sortKellysShowsDefault } from '../services/tvmazeSync';
import type {
  KellysShow,
  KellysShowSortOption,
  SyncStatus,
  TvmazeEpisode,
  TvmazeWatchStatus,
} from '../types/movie';
import { KellysShowCard } from './KellysShowCard';
import { KellysShowDetailsModal } from './KellysShowDetailsModal';
import { MovieCardSkeleton } from './MovieCardSkeleton';

type WatchStateFilter = 'all' | 'watching' | 'caught_up';

interface KellysShowsViewProps {
  shows: KellysShow[];
  availableFolders: string[];
  availableViewers: string[];
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  onRefresh: () => Promise<void>;
  onImportJsonFile: (file: File) => void;
  onTogglePin: (showId: number) => void;
  onSelectProgress: (showId: number, season: number, episode: number) => void;
  onIncrementEpisode: (showId: number, episodes?: TvmazeEpisode[]) => void;
  onToggleWatchStatus: (showId: number, episodes?: TvmazeEpisode[]) => void;
  onMoveToTop: (showId: number) => void;
  onMoveStep: (showId: number, direction: 'up' | 'down') => void;
  onUpdateViewers: (showId: number, viewers: string[]) => void;
  onUpdateFolder: (showId: number, folder: string) => void;
  onDeleteShow: (showId: number) => void;
  onBulkSetWatchStatus: (
    showIds: number[],
    status: TvmazeWatchStatus,
    episodesMap?: Map<number, TvmazeEpisode[]>
  ) => void;
  onBulkSetPinned: (showIds: number[], pinned: boolean) => void;
  onBulkChangeFolder: (showIds: number[], folder: string) => void;
  onBulkDeleteShows: (showIds: number[]) => void;
  onHydrateEpisodeMeta: (showId: number, episodes: TvmazeEpisode[]) => void;
}

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently synced';
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function KellysShowsView({
  shows,
  availableFolders,
  availableViewers,
  syncStatus,
  lastSyncedAt,
  syncError,
  onRefresh,
  onImportJsonFile,
  onTogglePin,
  onSelectProgress,
  onIncrementEpisode,
  onToggleWatchStatus,
  onMoveToTop,
  onMoveStep,
  onUpdateViewers,
  onUpdateFolder,
  onDeleteShow,
  onBulkSetWatchStatus,
  onBulkSetPinned,
  onBulkChangeFolder,
  onBulkDeleteShows,
  onHydrateEpisodeMeta,
}: KellysShowsViewProps) {
  const [titleQuery, setTitleQuery] = useState('');
  const [sortOption, setSortOption] =
    useState<KellysShowSortOption>('tvmaze_order');
  const [selectedNetwork, setSelectedNetwork] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [watchStateFilter, setWatchStateFilter] =
    useState<WatchStateFilter>('all');

  const [selectedShowId, setSelectedShowId] = useState<number | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<
    'overview' | 'seasons'
  >('overview');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkFolderChoice, setBulkFolderChoice] = useState<string>('');
  const [dismissedAlertSignature, setDismissedAlertSignature] = useState<
    string | null
  >(null);
  const [highlightedShowId, setHighlightedShowId] = useState<number | null>(
    null
  );
  const highlightTimerRef = useRef<number | null>(null);

  // Episode map loaded from cache + TVmaze public API
  const [episodesByShowId, setEpisodesByShowId] = useState<
    Record<number, TvmazeEpisode[]>
  >(() => {
    const initial: Record<number, TvmazeEpisode[]> = {};
    for (const s of shows) {
      const cached = getCachedShowEpisodes(s.id);
      if (cached) initial[s.id] = cached;
    }
    return initial;
  });
  const [loadingEpisodeIds, setLoadingEpisodeIds] = useState<Set<number>>(
    new Set()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const episodesRef = useRef(episodesByShowId);
  episodesRef.current = episodesByShowId;

  // Keep selectedIds clean if shows are removed
  useEffect(() => {
    const validIds = new Set(shows.map((s) => s.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<number>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [shows]);

  // Seed episode map from localStorage cache whenever shows list changes
  useEffect(() => {
    setEpisodesByShowId((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of shows) {
        if (!next[s.id]) {
          const cached = getCachedShowEpisodes(s.id);
          if (cached) {
            next[s.id] = cached;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [shows]);

  const requestShowEpisodes = useCallback(
    async (showId: number) => {
      if (
        episodesRef.current[showId] &&
        isShowEpisodesCacheFresh(showId)
      ) {
        return;
      }
      setLoadingEpisodeIds((prev) => {
        if (prev.has(showId)) return prev;
        const next = new Set(prev);
        next.add(showId);
        return next;
      });
      try {
        const eps = await fetchShowEpisodesFromTvmaze(showId);
        setEpisodesByShowId((prev) => ({ ...prev, [showId]: eps }));
        onHydrateEpisodeMeta(showId, eps);
      } catch {
        // Silent fallback to sheet metadata
      } finally {
        setLoadingEpisodeIds((prev) => {
          if (!prev.has(showId)) return prev;
          const next = new Set(prev);
          next.delete(showId);
          return next;
        });
      }
    },
    [onHydrateEpisodeMeta]
  );

  // Polite concurrency-2 background TVmaze episode fetcher for Kelly's Shows
  const showIdsSignature = useMemo(
    () => shows.map((s) => s.id).join(','),
    [shows]
  );

  useEffect(() => {
    const idsToFetch = shows
      .map((s) => s.id)
      .filter((id) => !isShowEpisodesCacheFresh(id));
    if (idsToFetch.length === 0) return;

    let cancelled = false;
    const controller = new AbortController();
    let cursor = 0;

    async function worker() {
      while (!cancelled && cursor < idsToFetch.length) {
        const currentIdx = cursor;
        cursor += 1;
        const showId = idsToFetch[currentIdx];
        if (!showId) continue;

        try {
          const eps = await fetchShowEpisodesFromTvmaze(showId, {
            signal: controller.signal,
          });
          if (!cancelled) {
            setEpisodesByShowId((prev) => ({ ...prev, [showId]: eps }));
            onHydrateEpisodeMeta(showId, eps);
          }
        } catch {
          // Ignore individual fetch errors or abort
        }

        if (!cancelled && cursor < idsToFetch.length) {
          await new Promise((resolve) => window.setTimeout(resolve, 140));
        }
      }
    }

    const workers = [worker(), worker()];
    void Promise.all(workers);

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [showIdsSignature, onHydrateEpisodeMeta]); // eslint-disable-line react-hooks/exhaustive-deps

  const { watchingCount, caughtUpCount, newEpisodeShows } = useMemo(() => {
    let watching = 0;
    let caught = 0;
    const newlyAired: KellysShow[] = [];
    for (const s of shows) {
      if (isShowCaughtUp(s)) {
        caught += 1;
      } else {
        watching += 1;
        if (s.hasNewEpisode) {
          newlyAired.push(s);
        }
      }
    }
    return {
      watchingCount: watching,
      caughtUpCount: caught,
      newEpisodeShows: newlyAired,
    };
  }, [shows]);

  const newEpisodeAlertSignature = useMemo(
    () =>
      newEpisodeShows
        .map((s) => `${s.id}:${s.newEpisodeLabel ?? ''}`)
        .sort()
        .join('|'),
    [newEpisodeShows]
  );

  const showNewEpisodeBanner =
    newEpisodeShows.length > 0 &&
    dismissedAlertSignature !== newEpisodeAlertSignature;

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const handleJumpToNewEpisodeShow = useCallback((showId: number) => {
    setTitleQuery('');
    setSelectedNetwork('all');
    setSelectedStatus('all');
    setWatchStateFilter((prev) => (prev === 'caught_up' ? 'all' : prev));
    setSortOption('tvmaze_order');
    setHighlightedShowId(showId);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedShowId(null);
      highlightTimerRef.current = null;
    }, 2600);

    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        const el = document.getElementById(`kellys-show-card-${showId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 60);
    });
  }, []);

  const networkOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of shows) {
      if (s.network) set.add(s.network);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [shows]);

  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of shows) {
      if (s.status) set.add(s.status);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [shows]);

  // Compute tier index maps on the canonical Kelly's Shows list for accurate Top/Up/Down states
  const tierBoundsById = useMemo(() => {
    const ordered = sortKellysShowsDefault(shows);
    const pinnedWatching = ordered.filter(
      (s) => !isShowCaughtUp(s) && s.isPinned
    );
    const unpinnedWatching = ordered.filter(
      (s) => !isShowCaughtUp(s) && !s.isPinned
    );
    const caughtUp = ordered.filter((s) => isShowCaughtUp(s));

    const map = new Map<
      number,
      { canMoveTop: boolean; canMoveUp: boolean; canMoveDown: boolean }
    >();

    for (const group of [pinnedWatching, unpinnedWatching, caughtUp]) {
      group.forEach((s, idx) => {
        map.set(s.id, {
          canMoveTop: idx > 0,
          canMoveUp: idx > 0,
          canMoveDown: idx < group.length - 1,
        });
      });
    }
    return map;
  }, [shows]);

  const filteredAndSortedShows = useMemo(() => {
    const q = titleQuery.trim().toLowerCase();
    const filtered = shows.filter((show) => {
      if (watchStateFilter === 'watching' && isShowCaughtUp(show)) {
        return false;
      }
      if (watchStateFilter === 'caught_up' && !isShowCaughtUp(show)) {
        return false;
      }
      if (q) {
        const matchesTitle = show.name.toLowerCase().includes(q);
        const matchesGenre = show.genres.some((g) =>
          g.toLowerCase().includes(q)
        );
        const matchesNetwork = show.network.toLowerCase().includes(q);
        if (!matchesTitle && !matchesGenre && !matchesNetwork) return false;
      }
      if (selectedNetwork !== 'all' && show.network !== selectedNetwork) {
        return false;
      }
      if (selectedStatus !== 'all' && show.status !== selectedStatus) {
        return false;
      }
      return true;
    });

    if (sortOption === 'tvmaze_order') {
      return sortKellysShowsDefault(filtered);
    }

    return [...filtered].sort((a, b) => {
      if (sortOption === 'rating') {
        const ar = a.rating ?? -1;
        const br = b.rating ?? -1;
        if (br !== ar) return br - ar;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      if (sortOption === 'title') {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      const ad = a.premiered || '0000-00-00';
      const bd = b.premiered || '0000-00-00';
      if (bd !== ad) return bd.localeCompare(ad);
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [
    shows,
    titleQuery,
    selectedNetwork,
    selectedStatus,
    watchStateFilter,
    sortOption,
  ]);

  const hasActiveFilters =
    titleQuery.trim().length > 0 ||
    selectedNetwork !== 'all' ||
    selectedStatus !== 'all' ||
    watchStateFilter !== 'all';

  const isSyncing = syncStatus === 'syncing';
  const showInitialSkeleton = isSyncing && shows.length === 0;

  const selectedShow = useMemo(
    () => shows.find((s) => s.id === selectedShowId) ?? null,
    [shows, selectedShowId]
  );

  function handleResetFilters() {
    setTitleQuery('');
    setSelectedNetwork('all');
    setSelectedStatus('all');
    setWatchStateFilter('all');
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    e.target.value = '';
  }

  function handleToggleSelect(showId: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(showId)) next.delete(showId);
      else next.add(showId);
      return next;
    });
  }

  function handleSelectAllVisible() {
    setSelectedIds(new Set(filteredAndSortedShows.map((s) => s.id)));
  }

  function handleClearSelection() {
    setSelectedIds(new Set());
  }

  function handleOpenDetails(
    show: KellysShow,
    initialTab: 'overview' | 'seasons' = 'overview'
  ) {
    setModalInitialTab(initialTab);
    setSelectedShowId(show.id);
    if (initialTab === 'seasons') {
      void requestShowEpisodes(show.id);
    }
  }

  function handleReorderToTop(showId: number) {
    if (sortOption !== 'tvmaze_order') setSortOption('tvmaze_order');
    onMoveToTop(showId);
  }

  function handleReorderStep(showId: number, direction: 'up' | 'down') {
    if (sortOption !== 'tvmaze_order') setSortOption('tvmaze_order');
    onMoveStep(showId, direction);
  }

  const selectedIdArray = useMemo(() => Array.from(selectedIds), [selectedIds]);

  const episodesMapForBulk = useMemo(() => {
    const m = new Map<number, TvmazeEpisode[]>();
    for (const [k, v] of Object.entries(episodesByShowId)) {
      m.set(Number(k), v);
    }
    return m;
  }, [episodesByShowId]);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0F1D2E] px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Kelly&apos;s Shows
            </h1>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {shows.length} {shows.length === 1 ? 'show' : 'shows'}
              {shows.length > 0 && (
                <>
                  {' · '}
                  <span className="text-sky-300">{watchingCount} watching</span>
                  {' · '}
                  <span className="text-emerald-300">
                    {caughtUpCount} caught up
                  </span>
                </>
              )}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Synced two-way with TVmaze Tracker Google Sheet
            {lastSyncedAt && (
              <>
                {' · '}
                <span className="font-mono tabular-nums text-slate-300">
                  {isSyncing
                    ? 'Syncing...'
                    : `Updated ${formatSyncTimestamp(lastSyncedAt)}`}
                </span>
              </>
            )}
          </p>
        </div>

        {/* Refresh + Offline JSON Backup Import */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void onRefresh()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 text-xs font-bold text-[#07111D] transition-colors hover:bg-amber-300 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 touch-manipulation"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isSyncing ? 'Syncing...' : "Refresh Kelly's Shows"}
            </span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0A1624] px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-400/60 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 touch-manipulation"
          >
            <Upload className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>Import TVmaze JSON</span>
          </button>
        </div>
      </div>

      {/* Dismissible New Episode Alert Banner when 1+ Caught Up shows have newly aired episodes */}
      {showNewEpisodeBanner && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border-2 border-amber-400/80 bg-gradient-to-r from-[#13263D] via-[#152B44] to-[#0F2136] px-4 py-3 shadow-[0_0_24px_rgba(251,191,36,0.16)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm font-bold text-white">
              <span aria-hidden="true">🎉</span>
              <span>
                {newEpisodeShows.length === 1
                  ? 'New episode aired for:'
                  : 'New episodes aired for:'}
              </span>
              <span className="font-semibold text-amber-300">
                {newEpisodeShows
                  .map((s) =>
                    s.newEpisodeLabel
                      ? `${s.name} (${s.newEpisodeLabel})`
                      : s.name
                  )
                  .join(', ')}
              </span>
            </div>

            {newEpisodeShows.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {newEpisodeShows.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleJumpToNewEpisodeShow(s.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-cyan-400/50 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-bold text-cyan-100 transition-colors hover:border-amber-300 hover:bg-amber-400 hover:text-[#07111D] touch-manipulation"
                  >
                    <ArrowDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {s.name}
                      {s.newEpisodeLabel ? ` (${s.newEpisodeLabel})` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleJumpToNewEpisodeShow(newEpisodeShows[0].id)
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-400 px-3 text-xs font-extrabold text-[#07111D] transition-colors hover:bg-amber-300 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 touch-manipulation"
            >
              <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {newEpisodeShows.length === 1
                  ? 'Jump to Show'
                  : 'Jump to First'}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                setDismissedAlertSignature(newEpisodeAlertSignature)
              }
              aria-label="Dismiss new episode alert"
              title="Dismiss alert"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.15] bg-[#08121E]/80 text-slate-300 transition-colors hover:border-white/35 hover:text-white touch-manipulation"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Toolbar Filters */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#0F1D2E] p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {/* Filter by Title */}
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={titleQuery}
              onChange={(e) => setTitleQuery(e.target.value)}
              placeholder="Filter by title, genre, or network..."
              aria-label="Filter Kelly's shows by title"
              className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#08121E] pl-8 pr-8 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
            />
            {titleQuery && (
              <button
                type="button"
                onClick={() => setTitleQuery('')}
                aria-label="Clear title filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Segmented Watch State Filter (All / Watching / Caught Up) */}
          <div className="inline-flex h-9 items-center rounded-lg border border-white/[0.1] bg-[#08121E] p-0.5">
            {(
              [
                { id: 'all', label: `All (${shows.length})` },
                { id: 'watching', label: `Watching (${watchingCount})` },
                { id: 'caught_up', label: `Caught Up (${caughtUpCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWatchStateFilter(opt.id)}
                className={`h-full rounded-md px-2.5 text-[11.5px] font-semibold transition-colors whitespace-nowrap ${
                  watchStateFilter === opt.id
                    ? opt.id === 'caught_up'
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : opt.id === 'watching'
                        ? 'bg-sky-500/25 text-sky-200'
                        : 'bg-amber-400 text-[#07111D]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Sort Dropdown */}
          <select
            aria-label="Sort Kelly's shows"
            value={sortOption}
            onChange={(e) =>
              setSortOption(e.target.value as KellysShowSortOption)
            }
            className="h-9 rounded-lg border border-white/[0.1] bg-[#08121E] px-2.5 text-xs font-medium text-slate-200 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
          >
            <option value="tvmaze_order">
              Sort: TVmaze Order (Pinned &amp; SortOrder)
            </option>
            <option value="rating">Sort: Rating</option>
            <option value="title">Sort: Title</option>
            <option value="premiere_date">Sort: Premiere Date</option>
          </select>

          {/* All Networks Dropdown */}
          <select
            aria-label="Filter by network"
            value={selectedNetwork}
            onChange={(e) => setSelectedNetwork(e.target.value)}
            className="h-9 rounded-lg border border-white/[0.1] bg-[#08121E] px-2.5 text-xs font-medium text-slate-200 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
          >
            <option value="all">All Networks</option>
            {networkOptions.map((net) => (
              <option key={net} value={net}>
                {net}
              </option>
            ))}
          </select>

          {/* All Statuses Dropdown */}
          <select
            aria-label="Filter by status"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="h-9 rounded-lg border border-white/[0.1] bg-[#08121E] px-2.5 text-xs font-medium text-slate-200 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
          >
            <option value="all">All Statuses</option>
            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-amber-300 transition-colors hover:bg-white/[0.06] whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Filters</span>
            </button>
          )}
        </div>

        {/* Live Filtered Count */}
        <div className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
          {filteredAndSortedShows.length === shows.length
            ? `${shows.length} ${shows.length === 1 ? 'show' : 'shows'}`
            : `${filteredAndSortedShows.length} of ${shows.length} shows`}
        </div>
      </div>

      {/* Contextual Bulk Actions Bar when 1+ Shows Are Selected */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#01B4E4]/45 bg-[#0C2035] px-4 py-2.5">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-white">
            <span className="font-mono tabular-nums text-[#7CE3FF]">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={handleSelectAllVisible}
              className="text-slate-300 underline-offset-2 hover:text-white hover:underline"
            >
              Select all ({filteredAndSortedShows.length})
            </button>
            <button
              type="button"
              onClick={handleClearSelection}
              className="text-slate-400 underline-offset-2 hover:text-white hover:underline"
            >
              Clear
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onBulkSetWatchStatus(selectedIdArray, 'watching');
                handleClearSelection();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/20 px-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/30 whitespace-nowrap"
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>Watching</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onBulkSetWatchStatus(
                  selectedIdArray,
                  'caught_up',
                  episodesMapForBulk
                );
                handleClearSelection();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Caught Up</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onBulkSetPinned(selectedIdArray, true);
                handleClearSelection();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/25 whitespace-nowrap"
            >
              <Pin className="h-3 w-3" aria-hidden="true" />
              <span>Pin</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onBulkSetPinned(selectedIdArray, false);
                handleClearSelection();
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.14] bg-[#08121E] px-2.5 text-xs font-semibold text-slate-200 hover:text-white whitespace-nowrap"
            >
              <span>Unpin</span>
            </button>

            <select
              aria-label="Move selected shows to folder"
              value={bulkFolderChoice}
              onChange={(e) => {
                const folder = e.target.value;
                if (folder) {
                  onBulkChangeFolder(selectedIdArray, folder);
                  setBulkFolderChoice('');
                  handleClearSelection();
                }
              }}
              className="h-8 rounded-lg border border-white/[0.14] bg-[#08121E] px-2 text-xs font-semibold text-slate-200 focus:border-[#01B4E4] focus:outline-none"
            >
              <option value="">Set Folder...</option>
              {availableFolders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                onBulkDeleteShows(selectedIdArray);
                handleClearSelection();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Sync Error Notice when cached shows are visible */}
      {syncError && shows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>
              Sync notice ({syncError}). Showing your latest local changes.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="font-semibold text-white underline-offset-2 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading Skeletons */}
      {showInitialSkeleton ? (
        <div
          aria-label="Loading Kelly's shows"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {Array.from({ length: 8 }).map((_, idx) => (
            <MovieCardSkeleton key={idx} />
          ))}
        </div>
      ) : syncError && shows.length === 0 ? (
        /* Full Error State */
        <div className="mx-auto max-w-lg rounded-xl border border-rose-500/30 bg-[#0F1D2E] p-6 text-center">
          <AlertCircle
            className="mx-auto h-8 w-8 text-rose-400"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-display text-base font-bold text-white">
            Unable to load Kelly&apos;s Shows
          </h2>
          <p className="mt-1.5 text-sm text-slate-400">{syncError}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-400 px-4 text-xs sm:text-sm font-bold text-[#07111D] transition-colors hover:bg-amber-300"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-amber-400/60 hover:text-white"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Import TVmaze JSON</span>
            </button>
          </div>
        </div>
      ) : shows.length === 0 ? (
        /* Empty Catalog State */
        <div className="mx-auto max-w-lg rounded-xl border border-white/[0.08] bg-[#0F1D2E] px-6 py-12 text-center">
          <Tv
            className="mx-auto h-9 w-9 text-slate-500"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-display text-lg font-bold text-white">
            No TV shows found for Kelly yet
          </h2>
          <p className="mt-1.5 text-sm text-slate-400">
            Refresh from your TVmaze Tracker Google Sheet or import an exported
            TVmaze JSON backup file.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-400 px-4 text-xs sm:text-sm font-bold text-[#07111D] transition-colors hover:bg-amber-300"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Refresh Kelly&apos;s Shows</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-amber-400/60 hover:text-white"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Import TVmaze JSON</span>
            </button>
          </div>
        </div>
      ) : filteredAndSortedShows.length === 0 ? (
        /* Empty Filter Results State */
        <div className="mx-auto max-w-lg rounded-xl border border-white/[0.08] bg-[#0F1D2E] px-6 py-12 text-center">
          <Tv
            className="mx-auto h-9 w-9 text-slate-500"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-display text-lg font-bold text-white">
            No matching shows
          </h2>
          <p className="mt-1.5 text-sm text-slate-400">
            Try adjusting your title search, watch status, network, or status
            filter.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-amber-400 px-4 text-xs sm:text-sm font-bold text-[#07111D] transition-colors hover:bg-amber-300"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        /* Populated TVmaze Tracker Card Grid */
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredAndSortedShows.map((show, idx) => {
            const bounds = tierBoundsById.get(show.id) ?? {
              canMoveTop: idx > 0,
              canMoveUp: idx > 0,
              canMoveDown: idx < filteredAndSortedShows.length - 1,
            };
            const showEpisodes = episodesByShowId[show.id] ?? null;

            return (
              <KellysShowCard
                key={show.id}
                show={show}
                positionIndex={idx + 1}
                canMoveTop={bounds.canMoveTop}
                canMoveUp={bounds.canMoveUp}
                canMoveDown={bounds.canMoveDown}
                isSelected={selectedIds.has(show.id)}
                isHighlighted={highlightedShowId === show.id}
                episodes={showEpisodes}
                isLoadingEpisodes={loadingEpisodeIds.has(show.id)}
                availableFolders={availableFolders}
                availableViewers={availableViewers}
                onToggleSelect={handleToggleSelect}
                onTogglePin={onTogglePin}
                onOpenDetails={handleOpenDetails}
                onSelectProgress={onSelectProgress}
                onIncrementEpisode={(id) =>
                  onIncrementEpisode(id, episodesByShowId[id])
                }
                onToggleWatchStatus={(id) =>
                  onToggleWatchStatus(id, episodesByShowId[id])
                }
                onMoveToTop={handleReorderToTop}
                onMoveStep={handleReorderStep}
                onUpdateViewers={onUpdateViewers}
                onUpdateFolder={onUpdateFolder}
                onDelete={onDeleteShow}
                onRequestEpisodes={(id) => void requestShowEpisodes(id)}
              />
            );
          })}
        </div>
      )}

      {/* Details, Trailer & Seasons Breakdown Modal */}
      <KellysShowDetailsModal
        show={selectedShow}
        initialTab={modalInitialTab}
        episodes={
          selectedShow ? episodesByShowId[selectedShow.id] ?? null : null
        }
        isLoadingEpisodes={
          selectedShow ? loadingEpisodeIds.has(selectedShow.id) : false
        }
        onSelectProgress={onSelectProgress}
        onClose={() => setSelectedShowId(null)}
      />
    </div>
  );
}
