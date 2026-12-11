import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Info,
  Pin,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import { sortKellysShowsDefault } from '../services/tvmazeSync';
import type {
  KellysShow,
  KellysShowSortOption,
  SyncStatus,
} from '../types/movie';
import { KellysShowDetailsModal } from './KellysShowDetailsModal';
import { MovieCardSkeleton } from './MovieCardSkeleton';

interface KellysShowsViewProps {
  shows: KellysShow[];
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  onRefresh: () => Promise<void>;
  onImportJsonFile: (file: File) => void;
}

function getStatusPillClass(status: string): string {
  const lower = status.toLowerCase();
  if (lower === 'running') {
    return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300';
  }
  if (lower.includes('determined') || lower.includes('development')) {
    return 'border-amber-500/35 bg-amber-500/15 text-amber-300';
  }
  if (lower === 'ended') {
    return 'border-slate-500/35 bg-slate-500/15 text-slate-300';
  }
  return 'border-white/[0.12] bg-white/[0.06] text-slate-300';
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

function formatTotalsLine(show: KellysShow): string | null {
  const parts: string[] = [];
  if (show.totalSeasons !== null) {
    parts.push(
      `${show.totalSeasons} ${show.totalSeasons === 1 ? 'Season' : 'Seasons'}`
    );
  }
  if (show.totalEpisodes !== null) {
    parts.push(
      `${show.totalEpisodes} ${show.totalEpisodes === 1 ? 'Episode' : 'Episodes'}`
    );
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

interface KellysShowCardProps {
  show: KellysShow;
  onOpenDetails: (show: KellysShow) => void;
}

function KellysShowCard({ show, onOpenDetails }: KellysShowCardProps) {
  const [posterFailed, setPosterFailed] = useState(false);

  const premiereYear = show.premiered ? show.premiered.slice(0, 4) : '';
  const hasProgress = show.season !== null && show.episode !== null;
  const totalsLine = formatTotalsLine(show);
  const genresText = show.genres.join(' · ');

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0F1D2E] transition-colors duration-150 hover:border-white/[0.18]">
      {/* Poster Frame */}
      <button
        type="button"
        onClick={() => onOpenDetails(show)}
        aria-label={`View details for ${show.name}`}
        className="relative aspect-[2/3] w-full overflow-hidden bg-[#08121E] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
      >
        {show.imageMedium && !posterFailed ? (
          <img
            src={show.imageMedium}
            alt={`${show.name} poster`}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setPosterFailed(true)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#13253A] to-[#08121E] p-4 text-center">
            <Tv className="h-8 w-8 text-slate-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-300 line-clamp-3">
              {show.name}
            </span>
          </div>
        )}

        {/* Top Contrast Scrim for Badges */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/75 via-black/30 to-transparent"
        />

        {/* Pinned Badge (Top-Left) */}
        {show.isPinned && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-[#08121E]/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-sm">
            <Pin className="h-2.5 w-2.5 fill-amber-300/30" aria-hidden="true" />
            <span>Pinned</span>
          </span>
        )}

        {/* Star Rating Badge (Top-Right) */}
        {show.rating !== null && (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border border-white/[0.15] bg-[#08121E]/90 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-amber-300 backdrop-blur-sm">
            <Star
              className="h-3 w-3 fill-amber-400 text-amber-400"
              aria-hidden="true"
            />
            <span>{show.rating.toFixed(1)}</span>
          </span>
        )}
      </button>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
        <div className="space-y-1.5">
          {/* Show Title */}
          <button
            type="button"
            onClick={() => onOpenDetails(show)}
            title={show.name}
            className="block w-full text-left font-display text-sm font-bold leading-snug text-white transition-colors hover:text-[#7CE3FF] line-clamp-2 focus-visible:outline-none focus-visible:text-[#7CE3FF]"
          >
            {show.name}
          </button>

          {/* Network • Premiere Year • Status Pill */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-300">
            {show.network && (
              <span className="truncate max-w-[120px] font-medium text-slate-200">
                {show.network}
              </span>
            )}
            {show.network && premiereYear && (
              <span className="text-slate-600" aria-hidden="true">
                •
              </span>
            )}
            {premiereYear && (
              <span className="font-mono tabular-nums text-slate-400">
                {premiereYear}
              </span>
            )}
            {show.status && (
              <>
                {(show.network || premiereYear) && (
                  <span className="text-slate-600" aria-hidden="true">
                    •
                  </span>
                )}
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${getStatusPillClass(
                    show.status
                  )}`}
                >
                  {show.status}
                </span>
              </>
            )}
          </div>

          {/* Genres */}
          {genresText && (
            <p
              title={genresText}
              className="truncate text-[11px] text-slate-400"
            >
              {genresText}
            </p>
          )}

          {/* Watch Progress & Totals Line */}
          {(hasProgress || totalsLine) && (
            <div className="space-y-0.5 pt-0.5 text-[11px]">
              {hasProgress && (
                <p className="font-mono font-semibold tabular-nums text-[#7CE3FF]">
                  S{show.season} E{show.episode}
                </p>
              )}
              {totalsLine && (
                <p className="truncate font-mono text-[10.5px] tabular-nums text-slate-400">
                  {totalsLine}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Details / Trailer Action Button */}
        <button
          type="button"
          onClick={() => onOpenDetails(show)}
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0A1624] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:bg-[#10243A] hover:text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] touch-manipulation"
        >
          {show.trailerUrl ? (
            <Play className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
          ) : (
            <Info className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
          )}
          <span>Details / Trailer</span>
        </button>
      </div>
    </article>
  );
}

export function KellysShowsView({
  shows,
  syncStatus,
  lastSyncedAt,
  syncError,
  onRefresh,
  onImportJsonFile,
}: KellysShowsViewProps) {
  const [titleQuery, setTitleQuery] = useState('');
  const [sortOption, setSortOption] =
    useState<KellysShowSortOption>('tvmaze_order');
  const [selectedNetwork, setSelectedNetwork] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedShow, setSelectedShow] = useState<KellysShow | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const filteredAndSortedShows = useMemo(() => {
    const q = titleQuery.trim().toLowerCase();
    const filtered = shows.filter((show) => {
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
      // premiere_date (newest first)
      const ad = a.premiered || '0000-00-00';
      const bd = b.premiered || '0000-00-00';
      if (bd !== ad) return bd.localeCompare(ad);
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [shows, titleQuery, selectedNetwork, selectedStatus, sortOption]);

  const hasActiveFilters =
    titleQuery.trim().length > 0 ||
    selectedNetwork !== 'all' ||
    selectedStatus !== 'all';

  const isSyncing = syncStatus === 'syncing';
  const showInitialSkeleton = isSyncing && shows.length === 0;

  function handleResetFilters() {
    setTitleQuery('');
    setSelectedNetwork('all');
    setSelectedStatus('all');
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    e.target.value = '';
  }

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
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Synced live from TVmaze Tracker Google Sheet
            {lastSyncedAt && (
              <>
                {' · '}
                <span className="font-mono tabular-nums text-slate-300">
                  Updated {formatSyncTimestamp(lastSyncedAt)}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#01B4E4] px-3.5 text-xs font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] touch-manipulation"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isSyncing ? 'Refreshing...' : "Refresh Kelly's Shows"}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0A1624] px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] touch-manipulation"
          >
            <Upload className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
            <span>Import TVmaze JSON</span>
          </button>
        </div>
      </div>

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
              placeholder="Filter by title..."
              aria-label="Filter Kelly's shows by title"
              className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#08121E] pl-8 pr-8 text-xs text-white placeholder:text-slate-500 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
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

          {/* Sort Dropdown */}
          <select
            aria-label="Sort Kelly's shows"
            value={sortOption}
            onChange={(e) =>
              setSortOption(e.target.value as KellysShowSortOption)
            }
            className="h-9 rounded-lg border border-white/[0.1] bg-[#08121E] px-2.5 text-xs font-medium text-slate-200 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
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
            className="h-9 rounded-lg border border-white/[0.1] bg-[#08121E] px-2.5 text-xs font-medium text-slate-200 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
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
            className="h-9 rounded-lg border border-white/[0.1] bg-[#08121E] px-2.5 text-xs font-medium text-slate-200 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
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
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#7CE3FF] transition-colors hover:bg-white/[0.06] whitespace-nowrap"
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

      {/* Non-blocking Sync Error Notice when cached shows are visible */}
      {syncError && shows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>
              Live refresh failed ({syncError}). Showing your last cached list.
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
          className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4"
        >
          {Array.from({ length: 12 }).map((_, idx) => (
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
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:text-white"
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
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Refresh Kelly&apos;s Shows</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:text-white"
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
            Try adjusting your title search, network, or status filter.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        /* Populated Poster Grid */
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
          {filteredAndSortedShows.map((show) => (
            <KellysShowCard
              key={show.id}
              show={show}
              onOpenDetails={setSelectedShow}
            />
          ))}
        </div>
      )}

      {/* Details & Trailer Modal */}
      <KellysShowDetailsModal
        show={selectedShow}
        onClose={() => setSelectedShow(null)}
      />
    </div>
  );
}
