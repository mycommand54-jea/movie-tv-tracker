import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Pin,
  Play,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { getYouTubeEmbedUrl } from '../services/tvmazeSync';
import type { KellysShow } from '../types/movie';

interface KellysShowDetailsModalProps {
  show: KellysShow | null;
  onClose: () => void;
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

export function KellysShowDetailsModal({
  show,
  onClose,
}: KellysShowDetailsModalProps) {
  const [posterFailed, setPosterFailed] = useState(false);
  const [showEmbeddedTrailer, setShowEmbeddedTrailer] = useState(false);

  useEffect(() => {
    setPosterFailed(false);
    setShowEmbeddedTrailer(false);
  }, [show?.id]);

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

  if (!show) return null;

  const posterUrl = show.imageOriginal ?? show.imageMedium;
  const premiereYear = show.premiered ? show.premiered.slice(0, 4) : '';
  const hasProgress = show.season !== null && show.episode !== null;
  const totalsLine = formatTotalsLine(show);
  const youtubeEmbed = getYouTubeEmbedUrl(show.trailerUrl);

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
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  <span>Pinned</span>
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
                    className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${getStatusPillClass(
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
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
              {show.genres.length > 0 && (
                <p className="text-xs font-medium text-slate-300">
                  {show.genres.join(' · ')}
                </p>
              )}

              {(hasProgress || totalsLine) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-white/[0.08] bg-[#091422] px-3 py-2 text-xs">
                  {hasProgress && (
                    <span className="font-mono font-bold tabular-nums text-[#7CE3FF]">
                      S{show.season} E{show.episode}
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
        </div>
      </div>
    </div>
  );
}
