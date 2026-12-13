import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  Film,
  GripVertical,
  Pin,
  Play,
  Star,
  Trash2,
} from 'lucide-react';
import { getPosterUrl, getProviderLogoUrl } from '../config/tmdb';
import {
  formatOriginalLanguageName,
  formatRuntime,
  formatUSDate,
  getCachedMovieRuntime,
} from '../services/tmdb';
import type { EnrichedMovie, Genre, WatchlistFolder } from '../types/movie';

export interface FolderCardControls {
  folderId: string;
  folderName: string;
  pinned: boolean;
  watchedDate: string;
  holiday: string;
  isSelected: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canMoveToTop: boolean;
  isDragging?: boolean;
  isDragOver?: boolean;
  onToggleSelect: () => void;
  onTogglePin: () => void;
  onMoveToTop: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onDragStart: (e: React.DragEvent<HTMLElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLElement>) => void;
  onDragLeave: (e: React.DragEvent<HTMLElement>) => void;
  onDrop: (e: React.DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}

interface MovieCardProps {
  movie: EnrichedMovie;
  allFolders: WatchlistFolder[];
  savedFolders?: WatchlistFolder[];
  isPinnedAnywhere?: boolean;
  genreCatalog?: Genre[];
  onSelectMovie: (movie: EnrichedMovie) => void;
  onQuickMove: (movie: EnrichedMovie, targetFolderId: string) => void;
  onQuickTogglePin?: (movie: EnrichedMovie) => void;
  onQuickDelete?: (movie: EnrichedMovie) => void;
  onDismissMovie?: (movie: EnrichedMovie) => void;
  folderControls?: FolderCardControls;
}

function resolveGenreNames(
  movie: EnrichedMovie,
  genreCatalog: Genre[]
): string[] {
  if (movie.genres && movie.genres.length > 0) {
    return movie.genres.map((g) => g.name).slice(0, 3);
  }
  if (movie.genreIds && movie.genreIds.length > 0 && genreCatalog.length > 0) {
    const map = new Map(genreCatalog.map((g) => [g.id, g.name]));
    return movie.genreIds
      .map((id) => map.get(id))
      .filter((name): name is string => Boolean(name))
      .slice(0, 3);
  }
  return [];
}

export function MovieCard({
  movie,
  allFolders,
  savedFolders = [],
  isPinnedAnywhere = false,
  genreCatalog = [],
  onSelectMovie,
  onQuickMove,
  onQuickTogglePin,
  onQuickDelete,
  onDismissMovie,
  folderControls,
}: MovieCardProps) {
  const [posterFailed, setPosterFailed] = useState(false);
  const posterUrl = getPosterUrl(movie.posterPath, 'w500');

  const isPinned = folderControls ? folderControls.pinned : isPinnedAnywhere;
  const isSaved = savedFolders.length > 0 || Boolean(folderControls);
  const currentFolderId = folderControls
    ? folderControls.folderId
    : savedFolders[0]?.id ?? '';

  const formattedDate = formatUSDate(movie.usReleaseDate);
  const resolvedRuntime =
    typeof movie.runtime === 'number' && movie.runtime > 0
      ? movie.runtime
      : getCachedMovieRuntime(movie.id) ?? null;
  const formattedRuntime = formatRuntime(resolvedRuntime);
  const genreNames = resolveGenreNames(movie, genreCatalog);
  const ratingDisplay =
    movie.voteAverage > 0 ? movie.voteAverage.toFixed(1) : 'NR';

  const streamProviders = movie.watchProviders.stream;
  const visibleStreams = streamProviders.slice(0, 4);
  const extraStreamCount = Math.max(0, streamProviders.length - 4);
  const hasRentOrBuy =
    movie.watchProviders.rent.length > 0 || movie.watchProviders.buy.length > 0;

  function handlePinClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (folderControls) {
      folderControls.onTogglePin();
    } else {
      onQuickTogglePin?.(movie);
    }
  }

  function handleDeleteClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (folderControls) {
      folderControls.onDelete();
    } else if (isSaved) {
      onQuickDelete?.(movie);
    } else if (onDismissMovie) {
      onDismissMovie(movie);
    }
  }

  function stopInteractiveEvent(e: React.SyntheticEvent) {
    e.stopPropagation();
  }

  function blockDragOnControl(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  function handleCardDragStart(e: React.DragEvent<HTMLElement>) {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('button, select, input, a, label, [data-no-drag="true"]')
    ) {
      e.preventDefault();
      return;
    }
    folderControls?.onDragStart(e);
  }

  return (
    <article
      draggable={Boolean(folderControls)}
      onDragStart={folderControls ? handleCardDragStart : undefined}
      onDragOver={folderControls?.onDragOver}
      onDragLeave={folderControls?.onDragLeave}
      onDrop={folderControls?.onDrop}
      onDragEnd={folderControls?.onDragEnd}
      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-[#0F1D2E] transition-all duration-150 ${
        folderControls?.isDragOver
          ? 'border-[#01B4E4] ring-2 ring-[#01B4E4] scale-[1.01]'
          : folderControls?.isSelected
            ? 'border-[#01B4E4] ring-2 ring-[#01B4E4]/60'
            : isPinned
              ? 'border-amber-400/50 hover:border-amber-300/75'
              : 'border-white/[0.08] hover:border-[#01B4E4]/45'
      } ${folderControls?.isDragging ? 'opacity-45' : 'opacity-100'}`}
    >
      {/* Poster Container with TVmaze-Style Overlays */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0A1624]">
        <button
          type="button"
          onClick={() => onSelectMovie(movie)}
          aria-label={`Open details for ${movie.title}`}
          className="block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
        >
          {posterUrl && !posterFailed ? (
            <img
              src={posterUrl}
              alt={`${movie.title} poster`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setPosterFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#132338] to-[#08121E] p-4 text-center">
              <Film className="h-8 w-8 text-slate-600" aria-hidden="true" />
              <span className="line-clamp-3 font-display text-xs font-semibold text-slate-400">
                {movie.title}
              </span>
            </div>
          )}

          {/* Measured bottom scrim for high-contrast rating overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#060E18]/90 via-[#060E18]/35 to-transparent"
          />
        </button>

        {/* Top-Left Overlay: Bulk Selection Checkbox (inside folders) */}
        {folderControls && (
          <label
            data-no-drag="true"
            onClick={stopInteractiveEvent}
            onPointerDown={stopInteractiveEvent}
            onMouseDown={stopInteractiveEvent}
            onTouchStart={stopInteractiveEvent}
            onDragStart={blockDragOnControl}
            className="absolute left-1.5 top-1.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-[#08121E]/80 backdrop-blur-sm transition-colors hover:border-[#01B4E4] touch-manipulation"
            title={
              folderControls.isSelected
                ? `Deselect ${movie.title}`
                : `Select ${movie.title}`
            }
          >
            <input
              type="checkbox"
              checked={folderControls.isSelected}
              onChange={folderControls.onToggleSelect}
              aria-label={`Select ${movie.title}`}
              className="h-4 w-4 rounded border-white/30 bg-[#08121E] accent-[#01B4E4] cursor-pointer"
            />
          </label>
        )}

        {/* Top-Right Overlay: Pin Button */}
        <button
          type="button"
          draggable={false}
          data-no-drag="true"
          onPointerDown={stopInteractiveEvent}
          onMouseDown={stopInteractiveEvent}
          onTouchStart={stopInteractiveEvent}
          onDragStart={blockDragOnControl}
          onClick={handlePinClick}
          aria-pressed={isPinned}
          aria-label={
            isPinned ? `Unpin ${movie.title}` : `Pin ${movie.title} to top`
          }
          title={isPinned ? 'Pinned — click to unpin' : 'Pin to top'}
          className={`absolute right-1.5 top-1.5 z-20 inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold backdrop-blur-sm transition-colors touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] ${
            isPinned
              ? 'border-amber-400/70 bg-amber-500/90 text-[#08121E] shadow'
              : 'border-white/20 bg-[#08121E]/80 text-slate-200 hover:border-amber-400/60 hover:text-amber-200'
          }`}
        >
          <Pin
            className={`h-3 w-3 ${isPinned ? 'fill-[#08121E]' : ''}`}
            aria-hidden="true"
          />
          <span>{isPinned ? 'Pinned' : 'Pin'}</span>
        </button>

        {/* Bottom-Left subtle Drag Handle inside folders */}
        {folderControls && (
          <div
            title="Drag card to reorder"
            aria-hidden="true"
            className="absolute bottom-2 left-2 z-20 flex h-6 w-6 cursor-grab items-center justify-center rounded-md border border-white/15 bg-[#08121E]/75 text-slate-300 backdrop-blur-sm active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>
        )}

        {/* Bottom-Right Overlay: ★ Rating Badge */}
        <div
          aria-label={
            movie.voteAverage > 0
              ? `TMDB rating ${ratingDisplay} out of 10`
              : 'Not yet rated'
          }
          className="pointer-events-none absolute bottom-2 right-2 z-20 inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#08121E]/90 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-white backdrop-blur-sm shadow"
        >
          <Star
            className={`h-3 w-3 ${
              movie.voteAverage >= 7
                ? 'fill-amber-400 text-amber-400'
                : movie.voteAverage > 0
                  ? 'fill-slate-300 text-slate-300'
                  : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
          <span>{ratingDisplay}</span>
        </div>
      </div>

      {/* Compact Card Metadata */}
      <div className="flex flex-1 flex-col px-3 pt-2.5 pb-2.5">
        <button
          type="button"
          onClick={() => onSelectMovie(movie)}
          className="text-left focus-visible:outline-none focus-visible:underline"
        >
          <h3 className="line-clamp-2 font-display text-[13px] sm:text-sm font-bold leading-snug text-white transition-colors group-hover:text-[#7CE3FF]">
            {movie.title}
          </h3>
        </button>

        {/* Full US Release Date • MPAA Rating • Runtime */}
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-300">
          <span className="font-mono tabular-nums whitespace-nowrap">
            {formattedDate}
          </span>
          {movie.mpaRating && (
            <>
              <span aria-hidden="true" className="text-slate-500">
                •
              </span>
              <span
                aria-label={`Rated ${movie.mpaRating}`}
                className="font-mono font-semibold text-slate-200 whitespace-nowrap"
              >
                {movie.mpaRating}
              </span>
            </>
          )}
          {formattedRuntime && (
            <>
              <span aria-hidden="true" className="text-slate-500">
                •
              </span>
              <span
                aria-label={`Runtime ${formattedRuntime}`}
                className="font-mono tabular-nums text-slate-300 whitespace-nowrap"
              >
                {formattedRuntime}
              </span>
            </>
          )}
        </div>

        {/* Genres List (clean unboxed text) */}
        <p className="mt-1 truncate text-[11px] text-slate-400">
          {genreNames.length > 0 ? genreNames.join(' · ') : 'Feature Film'}
        </p>

        {/* International Netflix/Prime English Dub / Audio indicator */}
        {movie.isInternationalEnglishDub && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="inline-flex items-center rounded border border-white/[0.12] bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
              {formatOriginalLanguageName(movie.originalLanguage)}
            </span>
            <span className="inline-flex items-center gap-0.5 rounded border border-[#01B4E4]/35 bg-[#01B4E4]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#7CE3FF]">
              <span aria-hidden="true">🌐</span>
              <span>English Dub / Audio</span>
            </span>
          </div>
        )}

        {/* Quiet Saved Tracking Info (Watched Date / Holiday Tag) */}
        {folderControls &&
          (folderControls.watchedDate || folderControls.holiday) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#7CE3FF] truncate">
              {folderControls.watchedDate && (
                <span className="font-mono tabular-nums">
                  Watched {formatUSDate(folderControls.watchedDate)}
                </span>
              )}
              {folderControls.watchedDate && folderControls.holiday && (
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
              )}
              {folderControls.holiday && (
                <span className="text-rose-300">{folderControls.holiday}</span>
              )}
            </div>
          )}

        {/* Streaming Service Badges / Theatrical Status */}
        <div className="mt-2 flex min-h-[22px] items-center gap-1.5">
          {visibleStreams.length > 0 ? (
            <>
              {visibleStreams.map((provider) => {
                const logo = getProviderLogoUrl(provider.logo_path, 'w45');
                if (!logo) return null;
                return (
                  <img
                    key={provider.provider_id}
                    src={logo}
                    alt={provider.provider_name}
                    title={`Stream on ${provider.provider_name} (US)`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded object-cover ring-1 ring-white/10 bg-slate-800 shrink-0"
                  />
                );
              })}
              {extraStreamCount > 0 && (
                <span className="font-mono text-[10px] font-medium tabular-nums text-slate-400">
                  +{extraStreamCount}
                </span>
              )}
            </>
          ) : (
            <span className="text-[11px] text-slate-500 truncate">
              {hasRentOrBuy
                ? 'US Rent / Buy'
                : movie.usReleaseTypeLabel === 'US Theatrical'
                  ? 'US Theatrical'
                  : 'Theaters / TBA'}
            </span>
          )}
        </div>
      </div>

      {/* Folder Reorder Controls Strip (Inside Watchlist Folders: Top ↑↑, Up ↑, Down ↓) */}
      {folderControls && (
        <div
          data-no-drag="true"
          onClick={stopInteractiveEvent}
          onPointerDown={stopInteractiveEvent}
          onMouseDown={stopInteractiveEvent}
          onTouchStart={stopInteractiveEvent}
          onDragStart={blockDragOnControl}
          role="toolbar"
          aria-label={`Reorder ${movie.title}`}
          className="grid grid-cols-3 gap-1 border-t border-white/[0.06] bg-[#0B1726] px-2 py-1"
        >
          <button
            type="button"
            draggable={false}
            disabled={!folderControls.canMoveToTop}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              folderControls.onMoveToTop();
            }}
            aria-label={`Move ${movie.title} to top`}
            title="Move to top"
            className="flex h-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-25 touch-manipulation cursor-pointer"
          >
            <ChevronsUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            draggable={false}
            disabled={!folderControls.canMoveUp}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              folderControls.onMoveUp();
            }}
            aria-label={`Move ${movie.title} up`}
            title="Move up"
            className="flex h-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-25 touch-manipulation cursor-pointer"
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            draggable={false}
            disabled={!folderControls.canMoveDown}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              folderControls.onMoveDown();
            }}
            aria-label={`Move ${movie.title} down`}
            title="Move down"
            className="flex h-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-25 touch-manipulation cursor-pointer"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Bottom High-Action Bar on Every Card: Details/Trailer + Direct Folder Quick-Move + Trash */}
      <div
        data-no-drag="true"
        onClick={stopInteractiveEvent}
        onPointerDown={stopInteractiveEvent}
        onMouseDown={stopInteractiveEvent}
        onTouchStart={stopInteractiveEvent}
        onDragStart={blockDragOnControl}
        className="mt-auto border-t border-white/[0.07] bg-[#0A1624] p-2 space-y-1.5"
      >
        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onSelectMovie(movie);
          }}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#102135] px-2.5 text-[11px] font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/55 hover:text-[#7CE3FF] touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
        >
          <Play className="h-3 w-3 text-[#01B4E4]" aria-hidden="true" />
          <span>Details / Trailer</span>
        </button>

        <div className="flex items-center gap-1.5">
          <select
            aria-label={`Folder for ${movie.title}`}
            value={currentFolderId}
            onChange={(e) => {
              if (e.target.value) {
                onQuickMove(movie, e.target.value);
              }
            }}
            className={`h-8 min-w-0 flex-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors focus:border-[#01B4E4] focus:outline-none ${
              currentFolderId
                ? 'border-[#01B4E4]/45 bg-[#01B4E4]/12 text-[#7CE3FF]'
                : 'border-white/[0.1] bg-[#08121E] text-slate-200 hover:border-white/25'
            }`}
          >
            {!currentFolderId && <option value="">+ Add to Folder</option>}
            {allFolders.map((folder) => (
              <option
                key={folder.id}
                value={folder.id}
                className="bg-[#08121E] text-slate-100"
              >
                {folder.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            draggable={false}
            data-no-drag="true"
            onPointerDown={stopInteractiveEvent}
            onMouseDown={stopInteractiveEvent}
            onTouchStart={stopInteractiveEvent}
            onDragStart={blockDragOnControl}
            onClick={handleDeleteClick}
            aria-label={
              isSaved
                ? `Delete ${movie.title} from saved folders`
                : `Hide ${movie.title} from discovery`
            }
            title={
              isSaved
                ? 'Delete from saved folders'
                : 'Hide from discovery'
            }
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#08121E] text-rose-300 transition-colors hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200 touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
