import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  Film,
  Play,
  ShoppingBag,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  Tv,
  User,
  X,
} from 'lucide-react';
import {
  getBackdropUrl,
  getPosterUrl,
  getProfileUrl,
  getProviderLogoUrl,
  HOLIDAY_TAG_OPTIONS,
} from '../config/tmdb';
import {
  fetchMovieModalDetails,
  formatOriginalLanguageName,
  formatRuntime,
  formatUSDate,
} from '../services/tmdb';
import type {
  EnrichedMovie,
  MovieDetails,
  SavedFolderItem,
  WatchlistFolder,
  WatchProvider,
} from '../types/movie';

interface MovieDetailsModalProps {
  movie: EnrichedMovie | null;
  allFolders: WatchlistFolder[];
  savedFolders: WatchlistFolder[];
  savedEntry?: SavedFolderItem | null;
  onClose: () => void;
  onQuickMove: (movie: EnrichedMovie, targetFolderId: string) => void;
  onUpdateMetadata: (
    movie: EnrichedMovie,
    updates: { watchedDate?: string; holiday?: string }
  ) => void;
  onDeleteMovie: (movie: EnrichedMovie) => void;
  onMovieDetailsLoaded?: (details: MovieDetails) => void;
}

interface ProviderGroupProps {
  title: string;
  providers: WatchProvider[];
  icon: 'stream' | 'rent' | 'buy';
}

function ProviderGroup({ title, providers, icon }: ProviderGroupProps) {
  if (providers.length === 0) return null;

  const IconComp =
    icon === 'stream' ? Tv : icon === 'rent' ? Ticket : ShoppingBag;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
        <IconComp className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
        <span>{title}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {providers.map((provider) => {
          const logoUrl = getProviderLogoUrl(provider.logo_path, 'w92');
          return (
            <div
              key={provider.provider_id}
              className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#08121E] px-2.5 py-1.5"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={provider.provider_name}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded object-cover bg-slate-800 shrink-0"
                />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded bg-slate-800 text-xs font-bold text-slate-300 shrink-0">
                  {provider.provider_name.slice(0, 2)}
                </span>
              )}
              <span className="text-xs font-medium text-slate-200 pr-1">
                {provider.provider_name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function isMovieDetails(
  item: MovieDetails | EnrichedMovie
): item is MovieDetails {
  return 'cast' in item;
}

export function MovieDetailsModal({
  movie,
  allFolders,
  savedFolders,
  savedEntry = null,
  onClose,
  onQuickMove,
  onUpdateMetadata,
  onDeleteMovie,
  onMovieDetailsLoaded,
}: MovieDetailsModalProps) {
  const [details, setDetails] = useState<MovieDetails | EnrichedMovie | null>(
    movie
  );
  const [isLoadingExtras, setIsLoadingExtras] = useState(false);
  const [showTrailerPlayer, setShowTrailerPlayer] = useState(false);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  const onMovieDetailsLoadedRef = useRef(onMovieDetailsLoaded);
  onMovieDetailsLoadedRef.current = onMovieDetailsLoaded;

  useEffect(() => {
    setDetails(movie);
    setBackdropFailed(false);
    setPosterFailed(false);
    setShowTrailerPlayer(false);
    if (!movie) return;

    const controller = new AbortController();
    setIsLoadingExtras(true);

    fetchMovieModalDetails(movie.id, controller.signal)
      .then((fullDetails) => {
        if (fullDetails && !controller.signal.aborted) {
          setDetails(fullDetails);
          onMovieDetailsLoadedRef.current?.(fullDetails);
        }
      })
      .catch(() => {
        // Keep initial movie metadata on error
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingExtras(false);
        }
      });

    return () => controller.abort();
  }, [movie]);

  useEffect(() => {
    if (!movie) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [movie, onClose]);

  if (!movie || !details) return null;

  const backdropUrl = getBackdropUrl(details.backdropPath, 'w1280');
  const posterUrl = getPosterUrl(details.posterPath, 'w500');
  const runtimeStr = formatRuntime(details.runtime);
  const formattedUSDate = formatUSDate(details.usReleaseDate);
  const { stream, rent, buy, link } = details.watchProviders;
  const hasAnyWatchOption =
    stream.length > 0 || rent.length > 0 || buy.length > 0;

  const fullCast = isMovieDetails(details) ? details.cast : [];
  const trailer = isMovieDetails(details) ? details.trailer : null;

  const currentFolderId = savedFolders[0]?.id ?? '';
  const isSaved = savedFolders.length > 0;
  const watchedDateVal = savedEntry?.watchedDate ?? '';
  const holidayVal = savedEntry?.holiday ?? '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="movie-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/[0.1] bg-[#0D1A2B] shadow-2xl"
      >
        {/* Top Backdrop Banner */}
        <div className="relative h-44 sm:h-60 md:h-64 w-full overflow-hidden bg-[#08121E]">
          {backdropUrl && !backdropFailed ? (
            <img
              src={backdropUrl}
              alt={`${details.title} backdrop`}
              referrerPolicy="no-referrer"
              onError={() => setBackdropFailed(true)}
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#132942] via-[#0D1A2B] to-[#08121E]" />
          )}

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0D1A2B] via-[#0D1A2B]/65 to-[#08121E]/35"
          />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close movie details"
            className="absolute right-3 top-3 sm:right-4 sm:top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#08121E]/85 text-slate-200 backdrop-blur-md transition-colors hover:bg-[#08121E] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Main Content Body */}
        <div className="relative -mt-20 sm:-mt-24 px-5 pb-8 sm:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row gap-5 sm:gap-6">
            {/* Poster */}
            <div className="w-28 sm:w-40 md:w-44 shrink-0 overflow-hidden rounded-xl border border-white/[0.12] bg-[#0A1624] shadow-xl self-start">
              <div className="aspect-[2/3] w-full">
                {posterUrl && !posterFailed ? (
                  <img
                    src={posterUrl}
                    alt={`${details.title} poster`}
                    referrerPolicy="no-referrer"
                    onError={() => setPosterFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
                    <Film className="h-7 w-7 text-slate-600" aria-hidden="true" />
                    <span className="text-xs font-medium text-slate-400">
                      {details.title}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Title, Metadata, Rating, Trailer CTA & Overview */}
            <div className="min-w-0 flex-1 sm:pt-8">
              <h2
                id="movie-modal-title"
                className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]"
              >
                {details.title}{' '}
                <span className="font-mono text-lg sm:text-xl font-medium text-slate-400 tabular-nums">
                  ({details.usReleaseYear || 'TBA'})
                </span>
              </h2>

              {/* US Release Date, MPAA, Runtime, Genres, Rating */}
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs sm:text-sm text-slate-300">
                <span className="inline-flex items-center gap-1 font-mono font-bold tabular-nums text-amber-300">
                  <Star
                    className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                    aria-hidden="true"
                  />
                  {details.voteAverage > 0
                    ? details.voteAverage.toFixed(1)
                    : 'NR'}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  •
                </span>
                <span className="font-mono tabular-nums text-slate-200">
                  {details.usReleaseDate
                    ? `${formattedUSDate} (US)`
                    : 'US Release TBA'}
                </span>
                {details.mpaRating && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      •
                    </span>
                    <span
                      aria-label={`US MPA Rating ${details.mpaRating}`}
                      className="font-mono font-semibold text-slate-100"
                    >
                      {details.mpaRating}
                    </span>
                  </>
                )}
                {runtimeStr && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      •
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {runtimeStr}
                    </span>
                  </>
                )}
              </div>

              {details.genres.length > 0 && (
                <p className="mt-1.5 text-xs sm:text-sm text-slate-400">
                  {details.genres.map((g) => g.name).join(' · ')}
                </p>
              )}

              {details.isInternationalEnglishDub && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded border border-white/[0.12] bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-slate-200">
                    {formatOriginalLanguageName(details.originalLanguage)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-[#01B4E4]/35 bg-[#01B4E4]/12 px-2 py-0.5 text-[11px] font-semibold text-[#7CE3FF]">
                    <span aria-hidden="true">🌐</span>
                    <span>English Dub / Audio</span>
                  </span>
                </div>
              )}

              {/* Trailer + Quick Folder Action Strip */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {trailer ? (
                  <button
                    type="button"
                    onClick={() => setShowTrailerPlayer((prev) => !prev)}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-bold text-[#05121D] transition-colors hover:bg-[#2BC7F2] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
                  >
                    <Play
                      className="h-4 w-4 fill-[#05121D]"
                      aria-hidden="true"
                    />
                    <span>
                      {showTrailerPlayer ? 'Hide Trailer' : 'Watch Trailer'}
                    </span>
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">
                    {isLoadingExtras
                      ? 'Checking official trailer...'
                      : 'No official YouTube trailer listed'}
                  </span>
                )}

                {trailer && (
                  <a
                    href={`https://www.youtube.com/watch?v=${trailer.key}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#08121E] px-3 text-xs font-semibold text-slate-200 hover:border-[#01B4E4]/55 hover:text-white whitespace-nowrap"
                  >
                    <span>YouTube</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              {details.tagline && (
                <p className="mt-4 text-sm italic text-slate-400">
                  “{details.tagline}”
                </p>
              )}

              {/* Overview */}
              <div className="mt-3">
                <h3 className="text-xs font-semibold text-slate-400">
                  Overview
                </h3>
                <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-slate-200">
                  {details.overview ||
                    'No synopsis is currently available for this United States release.'}
                </p>
              </div>
            </div>
          </div>

          {/* Embedded Official YouTube Trailer Player */}
          {trailer && showTrailerPlayer && (
            <div className="overflow-hidden rounded-xl border border-white/[0.1] bg-black">
              <div className="aspect-video w-full">
                <iframe
                  src={`https://www.youtube.com/embed/${trailer.key}?autoplay=1&rel=0`}
                  title={trailer.name}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
            </div>
          )}

          {/* Editable Tracking Panel: Folder, Watched Date & Holiday Tag */}
          <div className="rounded-xl border border-white/[0.08] bg-[#091524] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-white">
                Folder &amp; Personal Tracking
              </h3>
              {isSaved && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onDeleteMovie(details);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 touch-manipulation cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove from Saved</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Direct Folder Assignment */}
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-400">
                  Watchlist Folder
                </span>
                <select
                  value={currentFolderId}
                  onChange={(e) => {
                    if (e.target.value) {
                      onQuickMove(details, e.target.value);
                    }
                  }}
                  className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0D1A2B] px-3 text-xs font-semibold text-white focus:border-[#01B4E4] focus:outline-none"
                >
                  {!currentFolderId && (
                    <option value="">+ Select a folder...</option>
                  )}
                  {allFolders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>

              {/* Editable Watched Date */}
              <label className="block space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <Calendar
                    className="h-3.5 w-3.5 text-[#01B4E4]"
                    aria-hidden="true"
                  />
                  <span>Watched Date</span>
                </span>
                <input
                  type="date"
                  value={watchedDateVal}
                  onChange={(e) =>
                    onUpdateMetadata(details, { watchedDate: e.target.value })
                  }
                  className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0D1A2B] px-3 font-mono text-xs text-white focus:border-[#01B4E4] focus:outline-none"
                />
              </label>

              {/* Editable Holiday Tag */}
              <label className="block space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <Sparkles
                    className="h-3.5 w-3.5 text-rose-300"
                    aria-hidden="true"
                  />
                  <span>Holiday Tag</span>
                </span>
                <select
                  value={holidayVal}
                  onChange={(e) =>
                    onUpdateMetadata(details, { holiday: e.target.value })
                  }
                  className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0D1A2B] px-3 text-xs text-white focus:border-[#01B4E4] focus:outline-none"
                >
                  <option value="">None</option>
                  {HOLIDAY_TAG_OPTIONS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Top Billed Cast */}
          <div className="border-t border-white/[0.08] pt-5">
            <h3 className="font-display text-sm sm:text-base font-bold text-white">
              Top Billed Cast
            </h3>

            {fullCast.length > 0 ? (
              <div className="mt-3 flex gap-3 overflow-x-auto no-scrollbar pb-1">
                {fullCast.map((member) => {
                  const photoUrl = getProfileUrl(member.profilePath, 'w185');
                  return (
                    <div
                      key={member.id}
                      className="w-24 shrink-0 overflow-hidden rounded-lg border border-white/[0.08] bg-[#08121E]"
                    >
                      <div className="aspect-[2/3] w-full bg-[#0F1D2E]">
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt={member.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover object-top"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <User
                              className="h-7 w-7 text-slate-600"
                              aria-hidden="true"
                            />
                          </div>
                        )}
                      </div>
                      <div className="p-2">
                        <div className="truncate text-[11px] font-bold text-white">
                          {member.name}
                        </div>
                        {member.character && (
                          <div className="truncate text-[10px] text-slate-400">
                            {member.character}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : isLoadingExtras ? (
              <p className="mt-2 text-xs text-slate-400">
                Loading cast credits...
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Cast information is not available for this release yet.
              </p>
            )}
          </div>

          {/* Dedicated Where to Watch (US) Section */}
          <div className="border-t border-white/[0.08] pt-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-white">
                  Where to Watch (US)
                </h3>
                <p className="text-xs text-slate-400">
                  United States streaming, rental, and purchase availability via
                  TMDB &amp; JustWatch
                </p>
              </div>

              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 text-xs font-semibold text-[#01B4E4] transition-colors hover:text-[#7CE3FF] whitespace-nowrap shrink-0"
                >
                  <span>Full US Watch Guide</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            <div className="mt-4">
              {hasAnyWatchOption ? (
                <div className="space-y-4">
                  <ProviderGroup
                    title="Stream"
                    providers={stream}
                    icon="stream"
                  />
                  <ProviderGroup title="Rent" providers={rent} icon="rent" />
                  <ProviderGroup title="Buy" providers={buy} icon="buy" />
                </div>
              ) : isLoadingExtras ? (
                <div className="flex items-center gap-3 py-3 text-xs text-slate-400">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#01B4E4] border-t-transparent" />
                  <span>Checking United States watch providers...</span>
                </div>
              ) : (
                <div className="rounded-xl border border-white/[0.06] bg-[#08121E]/70 px-4 py-3 text-xs text-slate-400">
                  No United States streaming, rental, or digital purchase
                  providers are currently listed for this movie.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
