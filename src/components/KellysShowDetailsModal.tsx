import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Layers,
  Loader2,
  Pin,
  Play,
  Star,
  Tv,
  X,
} from 'lucide-react';
import {
  formatSeasonEpisodeCode,
  formatShortAirDate,
  groupEpisodesBySeason,
} from '../services/tvmazeEpisodes';
import { getYouTubeEmbedUrl, isShowCaughtUp } from '../services/tvmazeSync';
import type { KellysShow, TvmazeEpisode } from '../types/movie';
import {
  formatViewerTagLabel,
  getShowStatusPillClass,
} from './KellysShowCard';

interface KellysShowDetailsModalProps {
  show: KellysShow | null;
  initialTab?: 'overview' | 'seasons';
  episodes: TvmazeEpisode[] | null;
  isLoadingEpisodes: boolean;
  onSelectProgress?: (showId: number, season: number, episode: number) => void;
  onClose: () => void;
}

function formatTotalsLine(
  show: KellysShow,
  episodes: TvmazeEpisode[] | null
): string | null {
  const seasonsCount =
    episodes && episodes.length > 0
      ? groupEpisodesBySeason(episodes).length
      : show.totalSeasons;
  const episodesCount =
    episodes && episodes.length > 0 ? episodes.length : show.totalEpisodes;

  const parts: string[] = [];
  if (seasonsCount !== null) {
    parts.push(`${seasonsCount} ${seasonsCount === 1 ? 'Season' : 'Seasons'}`);
  }
  if (episodesCount !== null) {
    parts.push(
      `${episodesCount} ${episodesCount === 1 ? 'Episode' : 'Episodes'}`
    );
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function KellysShowDetailsModal({
  show,
  initialTab = 'overview',
  episodes,
  isLoadingEpisodes,
  onSelectProgress,
  onClose,
}: KellysShowDetailsModalProps) {
  const [posterFailed, setPosterFailed] = useState(false);
  const [showEmbeddedTrailer, setShowEmbeddedTrailer] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'seasons'>(initialTab);
  const [expandedSeason, setExpandedSeason] = useState<number | null>(null);

  useEffect(() => {
    setPosterFailed(false);
    setShowEmbeddedTrailer(false);
    setActiveTab(initialTab);
    setExpandedSeason(show?.season ?? 1);
  }, [show?.id, initialTab, show?.season]);

  useEffect(() => {
    if (!show) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [show, onClose]);

  const seasonGroups = useMemo(
    () => (episodes && episodes.length > 0 ? groupEpisodesBySeason(episodes) : []),
    [episodes]
  );

  if (!show) return null;

  const posterUrl = show.imageOriginal ?? show.imageMedium;
  const premiereYear = show.premiered ? show.premiered.slice(0, 4) : '';
  const hasProgress = show.season !== null && show.episode !== null;
  const totalsLine = formatTotalsLine(show, episodes);
  const youtubeEmbed = getYouTubeEmbedUrl(show.trailerUrl);
  const caughtUp = isShowCaughtUp(show);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kellys-show-details-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040A12]/80 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-white/[0.12] bg-[#0D1A2B] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="kellys-show-details-title"
                className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white"
              >
                {show.name}
              </h2>
              {show.isPinned && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-[#07111D]">
                  <Pin className="h-3 w-3 fill-[#07111D]" aria-hidden="true" />
                  <span>Pinned</span>
                </span>
              )}
              {caughtUp && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Caught Up</span>
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
              {show.network && (
                <span className="font-semibold text-slate-200">
                  {show.network}
                </span>
              )}
              {show.network && premiereYear && (
                <span className="text-slate-600" aria-hidden="true">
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
                    <span className="text-slate-600" aria-hidden="true">
                      •
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold leading-none ${getShowStatusPillClass(
                      show.status
                    )}`}
                  >
                    {show.status}
                  </span>
                </>
              )}
              {show.rating !== null && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    •
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-300 font-semibold">
                    <Star
                      className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                      aria-hidden="true"
                    />
                    {show.rating.toFixed(1)}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close show details"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#091422] text-slate-400 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Sub-Navigation Tabs: Overview / Trailer vs. Seasons Breakdown */}
        <div className="flex items-center gap-2 border-b border-white/[0.08] bg-[#091422] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'overview'
                ? 'bg-[#01B4E4] text-[#05121D]'
                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Overview &amp; Trailer</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('seasons')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'seasons'
                ? 'bg-amber-400 text-[#07111D]'
                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Seasons Breakdown
              {seasonGroups.length > 0 ? ` (${seasonGroups.length})` : ''}
            </span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'overview' ? (
            <>
              <div className="flex flex-col gap-5 sm:flex-row">
                {/* Poster */}
                <div className="mx-auto w-36 sm:mx-0 sm:w-40 shrink-0">
                  <div className="aspect-[2/3] overflow-hidden rounded-xl border border-white/[0.1] bg-[#08121E]">
                    {posterUrl && !posterFailed ? (
                      <img
                        src={posterUrl}
                        alt={`${show.name} poster`}
                        referrerPolicy="no-referrer"
                        onError={() => setPosterFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#112236] to-[#08121E] p-3 text-center">
                        <Tv className="h-8 w-8 text-slate-500" aria-hidden="true" />
                        <span className="text-xs font-semibold text-slate-400 line-clamp-3">
                          {show.name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Metadata + Summary */}
                <div className="min-w-0 flex-1 space-y-3.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-300">
                    {show.genres.length > 0 && (
                      <span>{show.genres.join(' · ')}</span>
                    )}
                    {show.viewers.map((v) => (
                      <span
                        key={v}
                        className="rounded-full border border-purple-400/45 bg-purple-500/20 px-2 py-0.5 text-[10.5px] font-semibold text-purple-200"
                      >
                        {formatViewerTagLabel(v)}
                      </span>
                    ))}
                  </div>

                  {(hasProgress || totalsLine) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-white/[0.08] bg-[#091422] px-3 py-2 text-xs">
                      {hasProgress && (
                        <span className="font-mono font-bold tabular-nums text-amber-300">
                          {formatSeasonEpisodeCode(show.season, show.episode)}
                        </span>
                      )}
                      {hasProgress && totalsLine && (
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                      )}
                      {totalsLine && (
                        <span className="font-mono tabular-nums text-slate-300">
                          {totalsLine}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-slate-400">
                      Summary
                    </h3>
                    {show.summary ? (
                      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-200">
                        {show.summary}
                      </p>
                    ) : (
                      <p className="text-sm italic text-slate-500">
                        No summary available for this show yet.
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {show.trailerUrl && youtubeEmbed && (
                      <button
                        type="button"
                        onClick={() => setShowEmbeddedTrailer((prev) => !prev)}
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] whitespace-nowrap"
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                        <span>
                          {showEmbeddedTrailer ? 'Hide Trailer' : 'Play Trailer'}
                        </span>
                      </button>
                    )}

                    {show.trailerUrl && (
                      <a
                        href={show.trailerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                          youtubeEmbed
                            ? 'border border-white/[0.14] bg-[#091422] text-slate-200 hover:border-[#01B4E4]/60 hover:text-white'
                            : 'bg-[#01B4E4] text-[#05121D] hover:bg-[#2BC7F2]'
                        }`}
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        <span>Open Trailer</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}

                    {show.url && (
                      <a
                        href={show.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#091422] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:text-white whitespace-nowrap"
                      >
                        <span>View on TVmaze</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Embedded YouTube Trailer Player */}
              {showEmbeddedTrailer && youtubeEmbed && (
                <div className="overflow-hidden rounded-xl border border-white/[0.1] bg-black">
                  <div className="aspect-video w-full">
                    <iframe
                      src={youtubeEmbed}
                      title={`${show.name} trailer`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full"
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Seasons & Episodes Breakdown Tab */
            <div className="space-y-3">
              {isLoadingEpisodes && seasonGroups.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-400">
                  <Loader2 className="h-6 w-6 animate-spin text-amber-400" aria-hidden="true" />
                  <p className="text-sm">Loading seasons &amp; episodes from TVmaze...</p>
                </div>
              ) : seasonGroups.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#08121E] px-4 py-10 text-center text-sm text-slate-400">
                  No episode list returned from TVmaze for this show yet.
                </div>
              ) : (
                seasonGroups.map((group) => {
                  const isOpen = expandedSeason === group.season;
                  const firstAir = group.episodes[0]?.airdate;
                  const lastAir = group.episodes[group.episodes.length - 1]?.airdate;
                  const isCurrentSeason = show.season === group.season;

                  return (
                    <div
                      key={group.season}
                      className={`overflow-hidden rounded-xl border ${
                        isCurrentSeason
                          ? 'border-amber-400/40 bg-[#0A1728]'
                          : 'border-white/[0.08] bg-[#08121E]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSeason(isOpen ? null : group.season)
                        }
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03]"
                      >
                        <div className="flex items-center gap-2.5">
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                          )}
                          <span className="font-display text-sm font-bold text-white">
                            Season {group.season}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-slate-400">
                            {group.episodes.length}{' '}
                            {group.episodes.length === 1 ? 'Episode' : 'Episodes'}
                          </span>
                          {isCurrentSeason && (
                            <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              Current
                            </span>
                          )}
                        </div>
                        {firstAir && (
                          <span className="font-mono text-[11px] tabular-nums text-slate-400">
                            {firstAir.slice(0, 4)}
                            {lastAir && lastAir.slice(0, 4) !== firstAir.slice(0, 4)
                              ? `–${lastAir.slice(0, 4)}`
                              : ''}
                          </span>
                        )}
                      </button>

                      {isOpen && (
                        <div className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
                          {group.episodes.map((ep) => {
                            const isCurrentEp =
                              show.season === ep.season &&
                              show.episode === ep.number;
                            return (
                              <div
                                key={ep.id}
                                className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs ${
                                  isCurrentEp ? 'bg-amber-400/10' : ''
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-bold tabular-nums text-amber-300 shrink-0">
                                      {formatSeasonEpisodeCode(
                                        ep.season,
                                        ep.number
                                      )}
                                    </span>
                                    <span className="truncate font-medium text-slate-100">
                                      {ep.name}
                                    </span>
                                  </div>
                                  {ep.airdate && (
                                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                                      Aired: {formatShortAirDate(ep.airdate)}
                                      {ep.runtime ? ` · ${ep.runtime}m` : ''}
                                    </p>
                                  )}
                                </div>

                                {onSelectProgress && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSelectProgress(
                                        show.id,
                                        ep.season,
                                        ep.number
                                      )
                                    }
                                    className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                      isCurrentEp
                                        ? 'border-amber-400 bg-amber-400 text-[#07111D]'
                                        : 'border-white/[0.12] bg-[#0D1A2B] text-slate-200 hover:border-amber-400/60 hover:text-amber-300'
                                    }`}
                                  >
                                    {isCurrentEp ? (
                                      <>
                                        <Check className="h-3 w-3" aria-hidden="true" />
                                        <span>Current</span>
                                      </>
                                    ) : (
                                      <span>Set Progress</span>
                                    )}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
