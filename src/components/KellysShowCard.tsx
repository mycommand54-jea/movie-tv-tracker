import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpToLine,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Pin,
  Play,
  Plus,
  Star,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';
import {
  findNextUpcomingEpisode,
  formatSeasonEpisodeCode,
  formatShortAirDate,
  groupEpisodesBySeason,
} from '../services/tvmazeEpisodes';
import { isShowCaughtUp } from '../services/tvmazeSync';
import type { KellysShow, TvmazeEpisode } from '../types/movie';

interface KellysShowCardProps {
  show: KellysShow;
  positionIndex: number; // 1-based (#1, #2, ...)
  canMoveUp: boolean;
  canMoveDown: boolean;
  canMoveTop: boolean;
  isSelected: boolean;
  isHighlighted?: boolean;
  episodes: TvmazeEpisode[] | null;
  isLoadingEpisodes: boolean;
  availableFolders: string[];
  availableViewers: string[];
  onToggleSelect: (showId: number) => void;
  onTogglePin: (showId: number) => void;
  onOpenDetails: (show: KellysShow, initialTab?: 'overview' | 'seasons') => void;
  onSelectProgress: (showId: number, season: number, episode: number) => void;
  onIncrementEpisode: (showId: number) => void;
  onToggleWatchStatus: (showId: number) => void;
  onMoveToTop: (showId: number) => void;
  onMoveStep: (showId: number, direction: 'up' | 'down') => void;
  onUpdateViewers: (showId: number, viewers: string[]) => void;
  onUpdateFolder: (showId: number, folder: string) => void;
  onDelete: (showId: number) => void;
  onRequestEpisodes: (showId: number) => void;
}

export function getShowStatusPillClass(status: string): string {
  const lower = status.toLowerCase();
  if (lower === 'running') {
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  }
  if (lower.includes('determined') || lower.includes('development')) {
    return 'border-amber-400/45 bg-amber-400/15 text-amber-300';
  }
  if (lower === 'ended') {
    return 'border-rose-500/45 bg-rose-500/15 text-rose-300';
  }
  return 'border-white/[0.15] bg-white/[0.06] text-slate-300';
}

export function formatViewerTagLabel(tag: string): string {
  const lower = tag.trim().toLowerCase();
  if (lower === 'kellys' || lower === "kelly's") return "Kelly's";
  if (lower === 'mine') return 'Mine';
  if (lower === 'both') return 'Both';
  if (lower === 'family') return 'Family';
  if (!tag.trim()) return '';
  return tag.trim().charAt(0).toUpperCase() + tag.trim().slice(1);
}

function getViewerPillClass(tag: string): string {
  const lower = tag.trim().toLowerCase();
  if (lower === 'kellys' || lower === "kelly's") {
    return 'border-purple-400/45 bg-purple-500/20 text-purple-200';
  }
  if (lower === 'both') {
    return 'border-sky-400/40 bg-sky-500/15 text-sky-200';
  }
  if (lower === 'mine') {
    return 'border-amber-400/40 bg-amber-500/15 text-amber-200';
  }
  return 'border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200';
}

export function KellysShowCard({
  show,
  positionIndex,
  canMoveUp,
  canMoveDown,
  canMoveTop,
  isSelected,
  isHighlighted = false,
  episodes,
  isLoadingEpisodes,
  availableFolders,
  availableViewers,
  onToggleSelect,
  onTogglePin,
  onOpenDetails,
  onSelectProgress,
  onIncrementEpisode,
  onToggleWatchStatus,
  onMoveToTop,
  onMoveStep,
  onUpdateViewers,
  onUpdateFolder,
  onDelete,
  onRequestEpisodes,
}: KellysShowCardProps) {
  const [posterFailed, setPosterFailed] = useState(false);
  const [isViewersOpen, setIsViewersOpen] = useState(false);
  const [customViewerInput, setCustomViewerInput] = useState('');
  const viewersPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPosterFailed(false);
  }, [show.id, show.imageMedium]);

  useEffect(() => {
    if (!isViewersOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (
        viewersPopoverRef.current &&
        !viewersPopoverRef.current.contains(event.target as Node)
      ) {
        setIsViewersOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isViewersOpen]);

  const caughtUp = isShowCaughtUp(show);
  const premiereYear = show.premiered ? show.premiered.slice(0, 4) : '';
  const genresText = show.genres.join(' · ');

  const seasonGroups = useMemo(
    () => (episodes && episodes.length > 0 ? groupEpisodesBySeason(episodes) : []),
    [episodes]
  );

  const activeSeason = show.season && show.season > 0 ? show.season : 1;
  const activeEpisode = show.episode && show.episode > 0 ? show.episode : 1;

  // Fallback season options when TVmaze episodes are still loading
  const fallbackSeasonCount = Math.max(
    show.totalSeasons ?? 1,
    activeSeason,
    1
  );

  const currentSeasonEpisodes = useMemo(() => {
    const found = seasonGroups.find((g) => g.season === activeSeason);
    return found?.episodes ?? [];
  }, [seasonGroups, activeSeason]);

  const currentEpisodeObj = useMemo(
    () =>
      currentSeasonEpisodes.find((ep) => ep.number === activeEpisode) ?? null,
    [currentSeasonEpisodes, activeEpisode]
  );

  const fallbackEpisodeCount = Math.max(activeEpisode, 24);

  const totalSeasonsDisplay =
    seasonGroups.length > 0 ? seasonGroups.length : show.totalSeasons;
  const totalEpisodesDisplay =
    episodes && episodes.length > 0 ? episodes.length : show.totalEpisodes;

  // Next upcoming episode banner info
  const nextEpisodeDisplay = useMemo(() => {
    if (episodes && episodes.length > 0) {
      const upcoming = findNextUpcomingEpisode(episodes);
      if (upcoming && upcoming.airdate) {
        return {
          dateLabel: formatShortAirDate(upcoming.airdate),
          codeLabel: formatSeasonEpisodeCode(upcoming.season, upcoming.number),
        };
      }
    }
    if (show.nextAirDate) {
      const codeMatch = show.nextEpisodeLabel?.match(/S\d+\s*E\d+/i);
      const formattedCode = codeMatch
        ? codeMatch[0].replace(/\s+/g, '').toUpperCase()
        : show.nextEpisodeLabel || '';
      return {
        dateLabel: formatShortAirDate(show.nextAirDate),
        codeLabel: formattedCode,
      };
    }
    return null;
  }, [episodes, show.nextAirDate, show.nextEpisodeLabel]);

  // Ensure Kelly's viewer badge displays if this show is in Kelly's Shows
  const displayViewers = useMemo(() => {
    if (show.viewers.length > 0) return show.viewers;
    if (show.folder.toLowerCase().includes("kelly's")) return ['kellys'];
    return [];
  }, [show.viewers, show.folder]);

  const folderOptions = useMemo(() => {
    const set = new Set<string>(availableFolders);
    if (show.folder && show.folder.trim()) {
      set.add(show.folder.trim());
    }
    return Array.from(set);
  }, [availableFolders, show.folder]);

  const viewerOptions = useMemo(() => {
    const set = new Set<string>(availableViewers);
    for (const v of show.viewers) {
      if (v.trim()) set.add(v.trim());
    }
    return Array.from(set);
  }, [availableViewers, show.viewers]);

  function handleSeasonChange(nextSeasonNum: number) {
    if (!Number.isFinite(nextSeasonNum) || nextSeasonNum <= 0) return;
    const seasonObj = seasonGroups.find((g) => g.season === nextSeasonNum);
    const firstEpNum = seasonObj?.episodes[0]?.number ?? 1;
    onSelectProgress(show.id, nextSeasonNum, firstEpNum);
  }

  function handleEpisodeChange(nextEpisodeNum: number) {
    if (!Number.isFinite(nextEpisodeNum) || nextEpisodeNum <= 0) return;
    onSelectProgress(show.id, activeSeason, nextEpisodeNum);
  }

  function handleToggleViewerTag(tag: string) {
    const lower = tag.toLowerCase();
    const exists = show.viewers.some((v) => v.toLowerCase() === lower);
    const next = exists
      ? show.viewers.filter((v) => v.toLowerCase() !== lower)
      : [...show.viewers, tag];
    onUpdateViewers(show.id, next);
  }

  function handleAddCustomViewer(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = customViewerInput.trim();
    if (!trimmed) return;
    if (!show.viewers.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
      onUpdateViewers(show.id, [...show.viewers, trimmed]);
    }
    setCustomViewerInput('');
  }

  const hasNewEpisodeAlert = Boolean(show.hasNewEpisode) && !caughtUp;

  const cardBorderClass = isSelected
    ? 'border-2 border-[#01B4E4] shadow-[0_0_20px_rgba(1,180,228,0.18)]'
    : show.isPinned && !caughtUp
      ? 'border-2 border-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.16)]'
      : hasNewEpisodeAlert
        ? 'border-2 border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.22)]'
        : caughtUp
          ? 'border border-emerald-500/30 bg-[#0B1624]/95'
          : 'border border-white/[0.1] hover:border-white/[0.2]';

  const currentCode = formatSeasonEpisodeCode(activeSeason, activeEpisode);

  return (
    <article
      id={`kellys-show-card-${show.id}`}
      className={`group relative flex flex-col overflow-hidden rounded-2xl bg-[#0D1A2A] transition-all duration-150 scroll-mt-24 ${cardBorderClass} ${
        isHighlighted
          ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-[#07111D]'
          : ''
      }`}
    >
      {/* Poster Header */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#07111D]">
        <button
          type="button"
          onClick={() => onOpenDetails(show, 'overview')}
          aria-label={`View details for ${show.name}`}
          className="block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
        >
          {show.imageMedium && !posterFailed ? (
            <img
              src={show.imageOriginal ?? show.imageMedium}
              alt={`${show.name} poster`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setPosterFailed(true)}
              className={`h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02] ${
                caughtUp ? 'opacity-80' : ''
              }`}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#13253A] to-[#07111D] p-4 text-center">
              <Tv className="h-9 w-9 text-slate-500" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-300 line-clamp-3">
                {show.name}
              </span>
            </div>
          )}
        </button>

        {/* Top & Bottom Measured Scrims */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/75 via-black/30 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
        />

        {/* Top-Left Selection Checkbox */}
        <label
          onClick={(e) => e.stopPropagation()}
          className="absolute left-2.5 top-2.5 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/25 bg-[#07111D]/80 backdrop-blur-sm transition-colors hover:border-[#01B4E4]"
          title={isSelected ? 'Deselect show' : 'Select show'}
        >
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect(show.id)}
            aria-label={`Select ${show.name}`}
            className="sr-only"
          />
          <span
            className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
              isSelected
                ? 'border-[#01B4E4] bg-[#01B4E4] text-[#05121D]'
                : 'border-slate-300/70 bg-transparent text-transparent'
            }`}
          >
            <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
          </span>
        </label>

        {/* Top-Right Gold Pinned Pill Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(show.id);
          }}
          aria-pressed={show.isPinned}
          title={show.isPinned ? 'Unpin show' : 'Pin show to top'}
          className={`absolute right-2.5 top-2.5 z-10 inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 touch-manipulation ${
            show.isPinned
              ? 'border-amber-300 bg-amber-400 text-[#07111D] shadow-md hover:bg-amber-300'
              : 'border-white/25 bg-[#07111D]/80 text-slate-200 backdrop-blur-sm hover:border-amber-400/70 hover:text-amber-300'
          }`}
        >
          <Pin
            className={`h-3 w-3 shrink-0 ${
              show.isPinned ? 'fill-[#07111D]' : ''
            }`}
            aria-hidden="true"
          />
          <span>{show.isPinned ? 'Pinned' : 'Pin'}</span>
        </button>

        {/* Bottom-Right ★ Rating Badge */}
        {show.rating !== null && (
          <span className="pointer-events-none absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-[#07111D]/90 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-amber-300 backdrop-blur-sm">
            <Star
              className="h-3 w-3 fill-amber-400 text-amber-400"
              aria-hidden="true"
            />
            <span>{show.rating.toFixed(1)}</span>
          </span>
        )}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
        {/* Top Info Stack */}
        <div className="space-y-2">
          {/* Bright High-Contrast New Episode Badge (auto-cleared on +1, episode change, or ✓ Caught Up) */}
          {hasNewEpisodeAlert && (
            <div className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border border-amber-200 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-300 px-2.5 py-1 text-[11px] font-extrabold leading-none text-[#07111D] shadow-[0_0_14px_rgba(251,191,36,0.35)]">
              <span aria-hidden="true">🆕</span>
              <span className="truncate font-mono tracking-tight">
                New Episode
                {show.newEpisodeLabel ? `: ${show.newEpisodeLabel}` : ''}
              </span>
            </div>
          )}

          {/* Bold White Title */}
          <button
            type="button"
            onClick={() => onOpenDetails(show, 'overview')}
            title={show.name}
            className="block w-full text-left font-display text-base font-extrabold leading-snug text-white transition-colors hover:text-amber-300 line-clamp-2 focus-visible:outline-none focus-visible:text-amber-300"
          >
            {show.name}
          </button>

          {/* Network • Premiere Year • Status Pill */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-300">
            {show.network && (
              <span className="font-semibold text-slate-200">
                {show.network}
              </span>
            )}
            {show.network && premiereYear && (
              <span className="text-slate-500" aria-hidden="true">
                •
              </span>
            )}
            {premiereYear && (
              <span className="font-mono tabular-nums text-slate-300">
                {premiereYear}
              </span>
            )}
            {show.status && (
              <>
                {(show.network || premiereYear) && (
                  <span className="text-slate-500" aria-hidden="true">
                    •
                  </span>
                )}
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-none whitespace-nowrap ${getShowStatusPillClass(
                    show.status
                  )}`}
                >
                  {show.status}
                </span>
              </>
            )}
          </div>

          {/* Genres + Purple Kelly's Viewer Tag Pill(s) */}
          {(genresText || displayViewers.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-400">
              {genresText && (
                <span className="text-slate-400">{genresText}</span>
              )}
              {displayViewers.map((tag) => (
                <span
                  key={tag}
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none whitespace-nowrap ${getViewerPillClass(
                    tag
                  )}`}
                >
                  {formatViewerTagLabel(tag)}
                </span>
              ))}
            </div>
          )}

          {/* Season & Episode Totals + Seasons Breakdown & Details/Trailer Buttons */}
          <div className="space-y-1.5 pt-0.5">
            {(totalSeasonsDisplay !== null || totalEpisodesDisplay !== null) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11.5px] font-medium tabular-nums text-slate-300">
                {totalSeasonsDisplay !== null && (
                  <span>
                    {totalSeasonsDisplay}{' '}
                    {totalSeasonsDisplay === 1 ? 'Season' : 'Seasons'}
                  </span>
                )}
                {totalEpisodesDisplay !== null && (
                  <span>
                    {totalEpisodesDisplay}{' '}
                    {totalEpisodesDisplay === 1 ? 'Episode' : 'Episodes'}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onRequestEpisodes(show.id);
                  onOpenDetails(show, 'seasons');
                }}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#08121E] px-2.5 text-[11.5px] font-semibold text-slate-200 transition-colors hover:border-amber-400/50 hover:bg-[#112238] hover:text-amber-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 touch-manipulation"
              >
                <Layers className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span>Seasons</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenDetails(show, 'overview')}
                className="inline-flex h-8 flex-[1.35] items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#08121E] px-2.5 text-[11.5px] font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:bg-[#10243A] hover:text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] touch-manipulation"
              >
                <Play className="h-3 w-3 fill-[#01B4E4] text-[#01B4E4] shrink-0" aria-hidden="true" />
                <span>Details / Trailer</span>
              </button>
            </div>
          </div>

          {/* Next Upcoming Episode Info Box */}
          {nextEpisodeDisplay && (
            <div className="flex items-center gap-2 rounded-lg border border-sky-400/25 bg-sky-500/[0.08] px-2.5 py-1.5 text-[11.5px] text-sky-200">
              <CalendarClock
                className="h-3.5 w-3.5 shrink-0 text-sky-400"
                aria-hidden="true"
              />
              <span className="truncate font-medium">
                <span className="font-bold text-sky-300">Next:</span>{' '}
                <span className="font-mono tabular-nums">
                  {nextEpisodeDisplay.dateLabel}
                </span>
                {nextEpisodeDisplay.codeLabel && (
                  <>
                    {' • '}
                    <span className="font-mono font-bold tabular-nums text-white">
                      {nextEpisodeDisplay.codeLabel}
                    </span>
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Interactive Watch Progress Box */}
        <div className="space-y-2 rounded-xl border border-white/[0.09] bg-[#08121E] p-2.5">
          {/* Watch Progress Header */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-400">
              Watch Progress
            </span>
            <span
              className={`rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                caughtUp
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-400/35 bg-amber-400/15 text-amber-300'
              }`}
            >
              {currentCode}
            </span>
          </div>

          {/* Season Dropdown + Episode Dropdown + Quick +1 Button */}
          <div className="flex items-center gap-1.5">
            {/* Season Dropdown */}
            <select
              aria-label={`Season for ${show.name}`}
              value={activeSeason}
              onFocus={() => onRequestEpisodes(show.id)}
              onChange={(e) => handleSeasonChange(Number(e.target.value))}
              className="h-8 w-[84px] shrink-0 rounded-lg border border-white/[0.12] bg-[#0F1E31] px-1.5 font-mono text-[11px] font-semibold tabular-nums text-white focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
            >
              {seasonGroups.length > 0
                ? seasonGroups.map((group) => (
                    <option key={group.season} value={group.season}>
                      S{group.season} ({group.episodes.length})
                    </option>
                  ))
                : Array.from(
                    { length: fallbackSeasonCount },
                    (_, idx) => idx + 1
                  ).map((sNum) => (
                    <option key={sNum} value={sNum}>
                      S{sNum}
                    </option>
                  ))}
            </select>

            {/* Episode Dropdown */}
            <select
              aria-label={`Episode for ${show.name}`}
              value={activeEpisode}
              onFocus={() => onRequestEpisodes(show.id)}
              onChange={(e) => handleEpisodeChange(Number(e.target.value))}
              className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-[#0F1E31] px-2 text-[11px] font-medium text-slate-100 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
            >
              {currentSeasonEpisodes.length > 0
                ? currentSeasonEpisodes.map((ep) => (
                    <option key={ep.id} value={ep.number}>
                      Ep {ep.number}: {ep.name}
                    </option>
                  ))
                : Array.from(
                    { length: fallbackEpisodeCount },
                    (_, idx) => idx + 1
                  ).map((epNum) => (
                    <option key={epNum} value={epNum}>
                      Ep {epNum}
                    </option>
                  ))}
            </select>

            {/* Quick +1 Button */}
            <button
              type="button"
              onClick={() => onIncrementEpisode(show.id)}
              title="Advance to next episode (+1)"
              aria-label={`Advance ${show.name} by 1 episode`}
              className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 font-mono text-xs font-extrabold tabular-nums text-amber-300 transition-colors hover:border-amber-300 hover:bg-amber-400 hover:text-[#07111D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 touch-manipulation"
            >
              +1
            </button>
          </div>

          {/* Aired Date & Episode Title Line */}
          <div className="min-h-[16px] truncate text-[11px] text-slate-400">
            {currentEpisodeObj ? (
              <span
                title={
                  currentEpisodeObj.airdate
                    ? `Aired: ${formatShortAirDate(currentEpisodeObj.airdate)} — ${currentEpisodeObj.name}`
                    : currentEpisodeObj.name
                }
              >
                {currentEpisodeObj.airdate ? (
                  <>
                    <span className="font-semibold text-slate-300">Aired:</span>{' '}
                    <span className="font-mono tabular-nums text-slate-300">
                      {formatShortAirDate(currentEpisodeObj.airdate)}
                    </span>
                    <span className="mx-1.5 text-slate-600" aria-hidden="true">
                      ·
                    </span>
                  </>
                ) : null}
                <span className="text-slate-400">{currentEpisodeObj.name}</span>
              </span>
            ) : isLoadingEpisodes ? (
              <span className="text-slate-500">Loading episode details...</span>
            ) : (
              <span className="text-slate-500">
                Season {activeSeason}, Episode {activeEpisode}
              </span>
            )}
          </div>

          {/* Full-Width Two-State Watching / ✓ Caught Up Toggle Button */}
          <button
            type="button"
            onClick={() => onToggleWatchStatus(show.id)}
            aria-pressed={caughtUp}
            title={
              caughtUp
                ? "Switch back to Watching (moves above Caught Up shows)"
                : "Mark ✓ Caught Up (advances to latest aired episode, unpins & moves to bottom of Kelly's Shows)"
            }
            className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 touch-manipulation ${
              caughtUp
                ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-200 hover:border-emerald-300 hover:bg-emerald-500/35 focus-visible:ring-emerald-400'
                : 'border-teal-400/60 bg-gradient-to-r from-sky-500/25 to-teal-500/25 text-sky-100 hover:border-teal-300 hover:from-sky-500/35 hover:to-teal-500/35 focus-visible:ring-teal-400'
            }`}
          >
            {caughtUp ? (
              <>
                <Check className="h-3.5 w-3.5 stroke-[3] text-emerald-300" aria-hidden="true" />
                <span>Caught Up</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-teal-300 text-teal-300" aria-hidden="true" />
                <span>Watching</span>
              </>
            )}
          </button>
        </div>

        {/* Bottom Reorder & Folder Footer */}
        <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
          {/* Row 1: #Position + Top / Up / Down Reorder Buttons */}
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex h-7 items-center rounded-md border border-white/[0.1] bg-[#08121E] px-2 font-mono text-[11px] font-bold tabular-nums text-slate-300">
              #{positionIndex}
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canMoveTop}
                onClick={() => onMoveToTop(show.id)}
                title="Move to Top"
                aria-label={`Move ${show.name} to top`}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-white/[0.1] bg-[#08121E] px-2 text-[11px] font-semibold text-slate-300 transition-colors hover:border-amber-400/50 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap touch-manipulation"
              >
                <ArrowUpToLine className="h-3 w-3" aria-hidden="true" />
                <span>Top</span>
              </button>

              <button
                type="button"
                disabled={!canMoveUp}
                onClick={() => onMoveStep(show.id, 'up')}
                title="Move Up"
                aria-label={`Move ${show.name} up`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#08121E] text-slate-300 transition-colors hover:border-amber-400/50 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35 touch-manipulation"
              >
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={!canMoveDown}
                onClick={() => onMoveStep(show.id, 'down')}
                title="Move Down"
                aria-label={`Move ${show.name} down`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#08121E] text-slate-300 transition-colors hover:border-amber-400/50 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35 touch-manipulation"
              >
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Row 2: Viewers Button + Folder Dropdown + Delete Icon */}
          <div className="relative flex items-center gap-1.5">
            {/* Viewers Popover Trigger */}
            <div ref={viewersPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setIsViewersOpen((prev) => !prev)}
                aria-expanded={isViewersOpen}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-purple-400/30 bg-purple-500/10 px-2.5 text-[11px] font-semibold text-purple-200 transition-colors hover:border-purple-400/60 hover:bg-purple-500/20 whitespace-nowrap touch-manipulation"
              >
                <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Viewers</span>
              </button>

              {isViewersOpen && (
                <div className="absolute bottom-10 left-0 z-30 w-56 rounded-xl border border-white/[0.15] bg-[#0A1626] p-3 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-white">
                      Viewer Tags
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsViewersOpen(false)}
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      Done
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {viewerOptions.map((tag) => {
                      const active = show.viewers.some(
                        (v) => v.toLowerCase() === tag.toLowerCase()
                      );
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleToggleViewerTag(tag)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? getViewerPillClass(tag)
                              : 'border-white/[0.1] bg-[#08121E] text-slate-400 hover:border-white/25 hover:text-slate-200'
                          }`}
                        >
                          {active && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                          <span>{formatViewerTagLabel(tag)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <form
                    onSubmit={handleAddCustomViewer}
                    className="mt-2.5 flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={customViewerInput}
                      onChange={(e) => setCustomViewerInput(e.target.value)}
                      placeholder="Add viewer..."
                      className="h-7 min-w-0 flex-1 rounded-md border border-white/[0.12] bg-[#07111D] px-2 text-[11px] text-white placeholder:text-slate-500 focus:border-purple-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Add viewer tag"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-purple-500/25 text-purple-200 hover:bg-purple-500/40"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Folder Dropdown */}
            <select
              aria-label={`Folder for ${show.name}`}
              value={show.folder || "Kelly's"}
              onChange={(e) => onUpdateFolder(show.id, e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-[#08121E] px-2 text-[11px] font-semibold text-slate-200 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
            >
              {folderOptions.map((folderName) => (
                <option key={folderName} value={folderName}>
                  {folderName}
                </option>
              ))}
            </select>

            {/* Delete Icon Button */}
            <button
              type="button"
              onClick={() => onDelete(show.id)}
              title={`Delete ${show.name}`}
              aria-label={`Delete ${show.name}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#08121E] text-slate-400 transition-colors hover:border-rose-500/50 hover:bg-rose-500/15 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 touch-manipulation"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
