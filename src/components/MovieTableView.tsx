import {
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  Film,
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
import type {
  EnrichedMovie,
  Genre,
  SavedFolderItem,
  WatchlistFolder,
} from '../types/movie';

export interface TableRowFolderMeta {
  entry: SavedFolderItem;
  isSelected: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canMoveToTop: boolean;
  onToggleSelect: () => void;
  onTogglePin: () => void;
  onMoveToTop: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

interface MovieTableViewProps {
  movies: EnrichedMovie[];
  allFolders: WatchlistFolder[];
  genreCatalog: Genre[];
  getFoldersForItem: (itemKey: string) => WatchlistFolder[];
  getIsPinnedAnywhere: (itemKey: string) => boolean;
  folderRowMetaMap?: Map<string, TableRowFolderMeta>;
  activeFolderId?: string;
  onSelectMovie: (movie: EnrichedMovie) => void;
  onQuickMove: (movie: EnrichedMovie, targetFolderId: string) => void;
  onQuickTogglePin: (movie: EnrichedMovie) => void;
  onQuickDelete: (movie: EnrichedMovie) => void;
  onDismissMovie?: (movie: EnrichedMovie) => void;
}

function getGenreListText(movie: EnrichedMovie, genreCatalog: Genre[]): string {
  if (movie.genres && movie.genres.length > 0) {
    return movie.genres
      .map((g) => g.name)
      .slice(0, 3)
      .join(' · ');
  }
  if (movie.genreIds && movie.genreIds.length > 0) {
    const map = new Map(genreCatalog.map((g) => [g.id, g.name]));
    return movie.genreIds
      .map((id) => map.get(id))
      .filter((n): n is string => Boolean(n))
      .slice(0, 3)
      .join(' · ');
  }
  return '—';
}

export function MovieTableView({
  movies,
  allFolders,
  genreCatalog,
  getFoldersForItem,
  getIsPinnedAnywhere,
  folderRowMetaMap,
  activeFolderId,
  onSelectMovie,
  onQuickMove,
  onQuickTogglePin,
  onQuickDelete,
  onDismissMovie,
}: MovieTableViewProps) {
  const isFolderMode = Boolean(folderRowMetaMap && activeFolderId);

  return (
    <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0F1D2E]">
      <table className="w-full min-w-[820px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-white/[0.08] bg-[#0B1726] text-[11px] font-semibold text-slate-400">
            {isFolderMode && <th className="w-10 px-3 py-2.5 text-center">Sel</th>}
            <th className="px-3 py-2.5">Movie</th>
            <th className="px-3 py-2.5 whitespace-nowrap">US Release</th>
            <th className="px-3 py-2.5 whitespace-nowrap">MPAA</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Runtime</th>
            <th className="px-3 py-2.5 text-right whitespace-nowrap">Rating</th>
            <th className="px-3 py-2.5 whitespace-nowrap">US Streaming</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Folder</th>
            <th className="px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {movies.map((movie) => {
            const rowMeta = folderRowMetaMap?.get(movie.itemKey);
            const savedFolders = getFoldersForItem(movie.itemKey);
            const isSaved = savedFolders.length > 0 || Boolean(rowMeta);
            const isPinned = rowMeta
              ? rowMeta.entry.pinned
              : getIsPinnedAnywhere(movie.itemKey);
            const currentFolderId =
              activeFolderId ?? savedFolders[0]?.id ?? '';
            const posterUrl = getPosterUrl(movie.posterPath, 'w342');
            const genreText = getGenreListText(movie, genreCatalog);
            const visibleStreams = movie.watchProviders.stream.slice(0, 3);
            const resolvedRuntime =
              typeof movie.runtime === 'number' && movie.runtime > 0
                ? movie.runtime
                : getCachedMovieRuntime(movie.id) ?? null;
            const formattedRuntime = formatRuntime(resolvedRuntime);

            return (
              <tr
                key={movie.itemKey}
                className={`transition-colors hover:bg-white/[0.03] ${
                  rowMeta?.isSelected
                    ? 'bg-[#01B4E4]/10'
                    : isPinned
                      ? 'bg-amber-500/[0.04]'
                      : ''
                }`}
              >
                {isFolderMode && rowMeta && (
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={rowMeta.isSelected}
                      onChange={rowMeta.onToggleSelect}
                      aria-label={`Select ${movie.title}`}
                      className="h-4 w-4 rounded border-white/25 bg-[#08121E] accent-[#01B4E4] cursor-pointer"
                    />
                  </td>
                )}

                {/* Poster + Title + Genres */}
                <td className="px-3 py-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMovie(movie)}
                      className="h-12 w-8 shrink-0 overflow-hidden rounded border border-white/[0.1] bg-[#08121E]"
                    >
                      {posterUrl ? (
                        <img
                          src={posterUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Film
                            className="h-3.5 w-3.5 text-slate-600"
                            aria-hidden="true"
                          />
                        </div>
                      )}
                    </button>

                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectMovie(movie)}
                        className="block truncate font-display text-sm font-bold text-white hover:text-[#7CE3FF] text-left max-w-[260px]"
                      >
                        {movie.title}
                      </button>
                      <div className="truncate text-[11px] text-slate-400 max-w-[260px]">
                        {genreText}
                        {rowMeta?.entry.watchedDate
                          ? ` · Watched ${formatUSDate(rowMeta.entry.watchedDate)}`
                          : ''}
                        {rowMeta?.entry.holiday
                          ? ` · ${rowMeta.entry.holiday}`
                          : ''}
                      </div>
                      {movie.isInternationalEnglishDub && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="inline-flex items-center rounded border border-white/[0.12] bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            {formatOriginalLanguageName(movie.originalLanguage)}
                          </span>
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#01B4E4]/35 bg-[#01B4E4]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#7CE3FF]">
                            <span aria-hidden="true">🌐</span>
                            <span>English Dub / Audio</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </td>

                {/* Full Formatted US Release Date */}
                <td className="px-3 py-2 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                  {formatUSDate(movie.usReleaseDate)}
                </td>

                {/* MPAA */}
                <td className="px-3 py-2 font-mono font-semibold text-slate-300 whitespace-nowrap">
                  {movie.mpaRating ?? '—'}
                </td>

                {/* Runtime */}
                <td className="px-3 py-2 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                  {formattedRuntime ?? '—'}
                </td>

                {/* Rating */}
                <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-white whitespace-nowrap">
                  <span className="inline-flex items-center justify-end gap-1">
                    <Star
                      className={`h-3 w-3 ${
                        movie.voteAverage >= 7
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    {movie.voteAverage > 0 ? movie.voteAverage.toFixed(1) : 'NR'}
                  </span>
                </td>

                {/* US Streaming Providers */}
                <td className="px-3 py-2 whitespace-nowrap">
                  {visibleStreams.length > 0 ? (
                    <div className="flex items-center gap-1">
                      {visibleStreams.map((p) => {
                        const logo = getProviderLogoUrl(p.logo_path, 'w45');
                        if (!logo) return null;
                        return (
                          <img
                            key={p.provider_id}
                            src={logo}
                            alt={p.provider_name}
                            title={p.provider_name}
                            referrerPolicy="no-referrer"
                            className="h-5 w-5 rounded object-cover bg-slate-800"
                          />
                        );
                      })}
                      {movie.watchProviders.stream.length > 3 && (
                        <span className="font-mono text-[10px] text-slate-400">
                          +{movie.watchProviders.stream.length - 3}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      {movie.watchProviders.rent.length > 0 ||
                      movie.watchProviders.buy.length > 0
                        ? 'Rent / Buy'
                        : 'Theaters / TBA'}
                    </span>
                  )}
                </td>

                {/* Direct Folder Quick-Move Dropdown */}
                <td className="px-3 py-2 whitespace-nowrap">
                  <select
                    aria-label={`Folder for ${movie.title}`}
                    value={currentFolderId}
                    onChange={(e) => {
                      if (e.target.value) {
                        onQuickMove(movie, e.target.value);
                      }
                    }}
                    className={`h-8 rounded-lg border px-2 text-[11px] font-semibold focus:border-[#01B4E4] focus:outline-none ${
                      currentFolderId
                        ? 'border-[#01B4E4]/45 bg-[#01B4E4]/12 text-[#7CE3FF]'
                        : 'border-white/[0.1] bg-[#08121E] text-slate-200'
                    }`}
                  >
                    {!currentFolderId && <option value="">+ Add...</option>}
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
                </td>

                {/* Quick Row Actions */}
                <td className="px-3 py-2 whitespace-nowrap">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        rowMeta
                          ? rowMeta.onTogglePin()
                          : onQuickTogglePin(movie)
                      }
                      aria-pressed={isPinned}
                      title={isPinned ? 'Unpin' : 'Pin to top'}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                        isPinned
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                          : 'border-white/[0.08] bg-[#08121E] text-slate-300 hover:border-amber-400/40 hover:text-amber-200'
                      }`}
                    >
                      <Pin
                        className={`h-3.5 w-3.5 ${
                          isPinned ? 'fill-amber-300' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {rowMeta && (
                      <>
                        <button
                          type="button"
                          disabled={!rowMeta.canMoveToTop}
                          onClick={rowMeta.onMoveToTop}
                          title="Move to top"
                          className="flex h-8 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#08121E] text-slate-300 hover:text-white disabled:opacity-25"
                        >
                          <ChevronsUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={!rowMeta.canMoveUp}
                          onClick={rowMeta.onMoveUp}
                          title="Move up"
                          className="flex h-8 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#08121E] text-slate-300 hover:text-white disabled:opacity-25"
                        >
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={!rowMeta.canMoveDown}
                          onClick={rowMeta.onMoveDown}
                          title="Move down"
                          className="flex h-8 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#08121E] text-slate-300 hover:text-white disabled:opacity-25"
                        >
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectMovie(movie)}
                      title="Details & Trailer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#102135] px-2.5 text-[11px] font-semibold text-slate-200 hover:border-[#01B4E4]/55 hover:text-[#7CE3FF]"
                    >
                      <Play className="h-3 w-3 text-[#01B4E4]" aria-hidden="true" />
                      <span>Details</span>
                    </button>

                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (rowMeta) {
                          rowMeta.onDelete();
                        } else if (isSaved) {
                          onQuickDelete(movie);
                        } else if (onDismissMovie) {
                          onDismissMovie(movie);
                        }
                      }}
                      title={
                        isSaved
                          ? 'Delete from saved folders'
                          : 'Hide from discovery'
                      }
                      aria-label={
                        isSaved
                          ? `Delete ${movie.title} from saved folders`
                          : `Hide ${movie.title} from discovery`
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#08121E] text-rose-300 transition-colors hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200 touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
