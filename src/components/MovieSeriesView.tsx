import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Film,
  FolderPlus,
  Layers,
  Loader2,
  Star,
} from 'lucide-react';
import { getBackdropUrl, getPosterUrl } from '../config/tmdb';
import { enrichMovieCollection } from '../services/tmdb';
import type {
  EnrichedMovie,
  Genre,
  MovieCollection,
  WatchlistFolder,
} from '../types/movie';
import { InfiniteScrollSentinel } from './InfiniteScrollSentinel';
import { MovieCard } from './MovieCard';
import { MovieCardSkeleton } from './MovieCardSkeleton';

interface MovieSeriesViewProps {
  collections: MovieCollection[];
  allFolders: WatchlistFolder[];
  genreCatalog: Genre[];
  savedMovieIds: Set<number>;
  dismissedMovieIds: Set<number>;
  showAlreadySaved: boolean;
  onToggleShowAlreadySaved: () => void;
  onCollectionEnriched: (enriched: MovieCollection) => void;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  loadMoreError?: string | null;
  isSearching: boolean;
  searchQuery: string;
  activeFilterCount: number;
  getFoldersForItem: (itemKey: string) => WatchlistFolder[];
  getIsPinnedAnywhere: (itemKey: string) => boolean;
  onSelectMovie: (movie: EnrichedMovie) => void;
  onQuickMove: (movie: EnrichedMovie, targetFolderId: string) => void;
  onQuickTogglePin: (movie: EnrichedMovie) => void;
  onQuickDelete: (movie: EnrichedMovie) => void;
  onDismissMovie?: (movie: EnrichedMovie) => void;
  onAddAllToFolderDirect: (folderId: string, collection: MovieCollection) => void;
  onAddAllToFolderModal: (collection: MovieCollection) => void;
  onLoadMore: () => void;
  onResetFilters: () => void;
  onClearSearch: () => void;
}

function getYearSpan(movies: EnrichedMovie[]): string | null {
  const years = movies
    .map((m) => Number(m.usReleaseYear))
    .filter((y) => Number.isFinite(y) && y > 1800);
  if (years.length === 0) return null;
  const min = Math.min(...years);
  const max = Math.max(...years);
  return min === max ? String(min) : `${min}–${max}`;
}

function getAverageRating(movies: EnrichedMovie[]): string | null {
  const rated = movies.filter((m) => m.voteAverage > 0);
  if (rated.length === 0) return null;
  const avg =
    rated.reduce((sum, m) => sum + m.voteAverage, 0) / rated.length;
  return avg.toFixed(1);
}

interface CollectionCardProps {
  collection: MovieCollection;
  allFolders: WatchlistFolder[];
  genreCatalog: Genre[];
  unsavedCount: number;
  showAlreadySaved: boolean;
  onOpen: (collection: MovieCollection) => void;
  onAddAllDirect: (folderId: string, collection: MovieCollection) => void;
  onAddAllModal: (collection: MovieCollection) => void;
}

function getCollectionGenreLabel(
  collection: MovieCollection,
  genreCatalog: Genre[]
): string {
  const map = new Map(genreCatalog.map((g) => [g.id, g.name]));
  const names = collection.genreIds
    .map((id) => map.get(id))
    .filter((n): n is string => Boolean(n))
    .map((n) => (n === 'Science Fiction' ? 'Sci-Fi' : n))
    .slice(0, 2);
  return names.join(' · ');
}

function CollectionCard({
  collection,
  allFolders,
  genreCatalog,
  unsavedCount,
  showAlreadySaved,
  onOpen,
  onAddAllDirect,
  onAddAllModal,
}: CollectionCardProps) {
  const [posterFailed, setPosterFailed] = useState(false);

  const posterPath =
    collection.posterPath ||
    collection.movies.find((m) => m.posterPath)?.posterPath ||
    null;
  const posterUrl = getPosterUrl(posterPath, 'w500');
  const yearSpan = getYearSpan(collection.movies);
  const avgRating = getAverageRating(collection.movies);
  const genreLabel = getCollectionGenreLabel(collection, genreCatalog);
  const totalCount = collection.movies.length;
  const isPartiallySaved =
    !showAlreadySaved && unsavedCount > 0 && unsavedCount < totalCount;
  const isFullySaved = unsavedCount === 0;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0F1D2E] transition-all duration-150 hover:border-[#01B4E4]/55">
      {/* Clickable Poster with Overlays */}
      <button
        type="button"
        onClick={() => onOpen(collection)}
        aria-label={`Open ${collection.name} (${totalCount} movies)`}
        className="relative aspect-[2/3] w-full overflow-hidden bg-[#0A1624] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
      >
        {posterUrl && !posterFailed ? (
          <img
            src={posterUrl}
            alt={`${collection.name} poster`}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setPosterFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#132338] to-[#08121E] p-4 text-center">
            <Layers className="h-8 w-8 text-slate-600" aria-hidden="true" />
            <span className="line-clamp-3 font-display text-xs font-semibold text-slate-400">
              {collection.name}
            </span>
          </div>
        )}

        {/* Measured bottom scrim for legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#060E18]/90 via-[#060E18]/35 to-transparent"
        />

        {/* Top-Right Movie Count Badge */}
        <div className="pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-md border border-[#01B4E4]/50 bg-[#08121E]/90 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#7CE3FF] backdrop-blur-sm shadow">
          <Layers className="h-3 w-3" aria-hidden="true" />
          <span>
            {isPartiallySaved
              ? `${unsavedCount} of ${totalCount} Left`
              : `${totalCount} ${totalCount === 1 ? 'Movie' : 'Movies'}`}
          </span>
        </div>

        {/* Saved Badge when showing already-saved franchises */}
        {showAlreadySaved && isFullySaved && (
          <div className="pointer-events-none absolute left-2 top-2 z-10 inline-flex items-center gap-1 rounded-md border border-emerald-400/50 bg-[#08121E]/90 px-2 py-0.5 text-[10px] font-bold text-emerald-300 backdrop-blur-sm shadow">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>Saved</span>
          </div>
        )}

        {/* Bottom-Right Average Rating Badge */}
        {avgRating && (
          <div className="pointer-events-none absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#08121E]/90 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-white backdrop-blur-sm shadow">
            <Star
              className="h-3 w-3 fill-amber-400 text-amber-400"
              aria-hidden="true"
            />
            <span>{avgRating}</span>
          </div>
        )}
      </button>

      {/* Collection Metadata */}
      <div className="flex flex-1 flex-col px-3 pt-2.5 pb-2.5">
        <button
          type="button"
          onClick={() => onOpen(collection)}
          className="text-left focus-visible:outline-none focus-visible:underline"
        >
          <h3 className="line-clamp-2 font-display text-[13px] sm:text-sm font-bold leading-snug text-white transition-colors group-hover:text-[#7CE3FF]">
            {collection.name}
          </h3>
        </button>

        {/* Movie Count + Year Span */}
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-300 truncate">
          <span className="font-mono font-semibold tabular-nums text-[#7CE3FF] whitespace-nowrap">
            {totalCount} {totalCount === 1 ? 'Movie' : 'Movies'}
          </span>
          {yearSpan && (
            <>
              <span aria-hidden="true" className="text-slate-500">
                •
              </span>
              <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap">
                {yearSpan}
              </span>
            </>
          )}
        </div>

        <p className="mt-1 truncate text-[11px] text-slate-400">
          {genreLabel
            ? genreLabel
            : isPartiallySaved
              ? `${unsavedCount} unsaved ${unsavedCount === 1 ? 'movie' : 'movies'} remaining`
              : `Click to view all ${totalCount} movies`}
        </p>
      </div>

      {/* Bottom 1-Tap "Add All to Folder" Dropdown */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-auto border-t border-white/[0.07] bg-[#0A1624] p-2"
      >
        <div className="relative flex items-center">
          <FolderPlus
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#01B4E4]"
            aria-hidden="true"
          />
          <select
            aria-label={`Add ${isPartiallySaved ? `${unsavedCount} unsaved` : `all ${totalCount}`} movies in ${collection.name} to folder`}
            value=""
            onChange={(e) => {
              const val = e.target.value;
              if (!val) return;
              if (val === '__new__') {
                onAddAllModal(collection);
              } else {
                onAddAllDirect(val, collection);
              }
            }}
            className="h-8 w-full rounded-lg border border-[#01B4E4]/40 bg-[#102135] pl-8 pr-2 text-[11px] font-semibold text-[#7CE3FF] transition-colors hover:border-[#01B4E4] hover:bg-[#132942] focus:border-[#01B4E4] focus:outline-none cursor-pointer"
          >
            <option value="" className="bg-[#08121E] text-slate-200">
              {isPartiallySaved
                ? `Add ${unsavedCount} Unsaved to Folder...`
                : 'Add All to Folder...'}
            </option>
            {allFolders.map((folder) => (
              <option
                key={folder.id}
                value={folder.id}
                className="bg-[#08121E] text-slate-100"
              >
                Add {isPartiallySaved ? `${unsavedCount} Unsaved` : 'All'} to{' '}
                {folder.name}
              </option>
            ))}
            <option value="__new__" className="bg-[#08121E] text-[#7CE3FF]">
              + Create New Folder...
            </option>
          </select>
        </div>
      </div>
    </article>
  );
}

export function MovieSeriesView({
  collections,
  allFolders,
  genreCatalog,
  savedMovieIds,
  dismissedMovieIds,
  showAlreadySaved,
  onToggleShowAlreadySaved,
  onCollectionEnriched,
  isLoading,
  isLoadingMore,
  hasMore,
  loadMoreError = null,
  isSearching,
  searchQuery,
  activeFilterCount,
  getFoldersForItem,
  getIsPinnedAnywhere,
  onSelectMovie,
  onQuickMove,
  onQuickTogglePin,
  onQuickDelete,
  onDismissMovie,
  onAddAllToFolderDirect,
  onAddAllToFolderModal,
  onLoadMore,
  onResetFilters,
  onClearSearch,
}: MovieSeriesViewProps) {
  const [openedCollectionId, setOpenedCollectionId] = useState<number | null>(
    null
  );
  const [isEnrichingOpened, setIsEnrichingOpened] = useState(false);

  // Return to the collection grid automatically when a new search query is submitted
  useEffect(() => {
    setOpenedCollectionId(null);
  }, [searchQuery]);

  // Keep openedCollection resolved from full collections array so saving the last film inside
  // an opened collection renders a clean completion state instead of abruptly jumping away.
  const openedCollection =
    openedCollectionId !== null
      ? collections.find((c) => c.id === openedCollectionId) ?? null
      : null;

  // Automatically enrich US theatrical release dates, MPAA ratings, and US watch providers
  // as soon as the user opens a franchise collection.
  useEffect(() => {
    if (!openedCollection || openedCollection.isEnriched) {
      setIsEnrichingOpened(false);
      return;
    }

    const controller = new AbortController();
    setIsEnrichingOpened(true);

    enrichMovieCollection(openedCollection, controller.signal)
      .then((enriched) => {
        if (!controller.signal.aborted) {
          onCollectionEnriched(enriched);
        }
      })
      .catch(() => {
        // Fallback summary movies remain visible
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsEnrichingOpened(false);
        }
      });

    return () => controller.abort();
  }, [openedCollection, onCollectionEnriched]);

  const visibleCollections = useMemo(() => {
    if (showAlreadySaved) {
      return collections.filter((c) =>
        c.movies.some((m) => !dismissedMovieIds.has(m.id))
      );
    }
    return collections.filter((c) =>
      c.movies.some(
        (m) => !savedMovieIds.has(m.id) && !dismissedMovieIds.has(m.id)
      )
    );
  }, [collections, savedMovieIds, dismissedMovieIds, showAlreadySaved]);

  if (isLoading) {
    return (
      <div
        aria-label="Loading movie series collections"
        className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4"
      >
        {Array.from({ length: 12 }).map((_, cardIdx) => (
          <MovieCardSkeleton key={cardIdx} />
        ))}
      </div>
    );
  }

  if (collections.length === 0) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-white/[0.08] bg-[#0F1D2E] px-6 py-12 text-center">
        <Film className="mx-auto h-9 w-9 text-slate-500" aria-hidden="true" />
        <h2 className="mt-3 font-display text-lg font-bold text-white">
          No movie series with 3+ films found
        </h2>
        <p className="mt-1.5 text-sm text-slate-400">
          {isSearching
            ? `No TMDB movie collections matching “${searchQuery}” have 3 or more United States releases${activeFilterCount > 0 ? ' with the current filters' : ''}.`
            : 'Try adjusting your US streaming provider, genre, year, or MPAA rating filter.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
            >
              Clear All Filters
            </button>
          )}
          {isSearching && (
            <button
              type="button"
              onClick={onClearSearch}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
            >
              Clear search
            </button>
          )}
        </div>
      </div>
    );
  }

  // Expanded Franchise Detail Sub-View (when a collection card is clicked)
  if (openedCollection) {
    const visibleMovies = showAlreadySaved
      ? openedCollection.movies.filter((m) => !dismissedMovieIds.has(m.id))
      : openedCollection.movies.filter(
          (m) => !savedMovieIds.has(m.id) && !dismissedMovieIds.has(m.id)
        );
    const savedInCollectionCount =
      openedCollection.movies.length -
      openedCollection.movies.filter((m) => !savedMovieIds.has(m.id)).length;
    const yearSpan = getYearSpan(openedCollection.movies);
    const avgRating = getAverageRating(openedCollection.movies);
    const backdropUrl = getBackdropUrl(
      openedCollection.backdropPath ||
        openedCollection.movies[0]?.backdropPath,
      'w1280'
    );
    const posterUrl = getPosterUrl(
      openedCollection.posterPath || openedCollection.movies[0]?.posterPath,
      'w342'
    );

    return (
      <div className="space-y-5">
        {/* Top Back Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setOpenedCollectionId(null)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0F1D2E] px-3.5 text-xs sm:text-sm font-semibold text-slate-100 transition-colors hover:border-[#01B4E4]/60 hover:text-[#7CE3FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to All Series</span>
          </button>

          {/* Header Quick Add All to Folder Dropdown */}
          {visibleMovies.length > 0 && (
            <div className="relative inline-flex items-center">
              <FolderPlus
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#05121D]"
                aria-hidden="true"
              />
              <select
                aria-label={`Add ${visibleMovies.length} movies in ${openedCollection.name} to folder`}
                value=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  if (val === '__new__') {
                    onAddAllToFolderModal(openedCollection);
                  } else {
                    onAddAllToFolderDirect(val, openedCollection);
                  }
                }}
                className="h-9 rounded-lg bg-[#01B4E4] pl-9 pr-3 text-xs sm:text-sm font-bold text-[#05121D] transition-colors hover:bg-[#2BC7F2] focus:outline-none focus:ring-2 focus:ring-[#01B4E4] cursor-pointer"
              >
                <option value="" className="bg-[#08121E] text-slate-100">
                  {!showAlreadySaved &&
                  visibleMovies.length < openedCollection.movies.length
                    ? `Add ${visibleMovies.length} Unsaved to Folder...`
                    : `Add All ${visibleMovies.length} Movies to Folder...`}
                </option>
                {allFolders.map((folder) => (
                  <option
                    key={folder.id}
                    value={folder.id}
                    className="bg-[#08121E] text-slate-100"
                  >
                    Add{' '}
                    {!showAlreadySaved &&
                    visibleMovies.length < openedCollection.movies.length
                      ? `${visibleMovies.length} Unsaved`
                      : 'All'}{' '}
                    to {folder.name}
                  </option>
                ))}
                <option value="__new__" className="bg-[#08121E] text-[#7CE3FF]">
                  + Create New Folder...
                </option>
              </select>
            </div>
          )}
        </div>

        {/* Franchise Summary Banner */}
        <div className="relative overflow-hidden rounded-xl border border-white/[0.1] bg-[#0F1D2E]">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top opacity-25"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#08121E]/95 via-[#0D1A2B]/85 to-[#0D1A2B]/70"
          />

          <div className="relative flex flex-col sm:flex-row items-start gap-4 p-4 sm:p-5">
            {posterUrl && (
              <div className="hidden sm:block h-28 w-[76px] shrink-0 overflow-hidden rounded-lg border border-white/[0.14] bg-[#08121E] shadow-lg">
                <img
                  src={posterUrl}
                  alt={`${openedCollection.name} poster`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                {openedCollection.name}
              </h2>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-300">
                <span className="font-mono font-semibold tabular-nums text-[#7CE3FF]">
                  {openedCollection.movies.length}{' '}
                  {openedCollection.movies.length === 1 ? 'Movie' : 'Movies'}
                </span>
                {savedInCollectionCount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-300">
                      {savedInCollectionCount} saved
                    </span>
                  </>
                )}
                {yearSpan && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="font-mono tabular-nums">{yearSpan}</span>
                  </>
                )}
                {avgRating && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-amber-300">
                      <Star
                        className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                        aria-hidden="true"
                      />
                      {avgRating} avg
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-500">
                  •
                </span>
                <span className="text-slate-400">
                  Chronological US release order
                </span>
                {isEnrichingOpened && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#7CE3FF]">
                    <Loader2
                      className="h-3 w-3 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Loading US dates & ratings...</span>
                  </span>
                )}
              </div>

              {openedCollection.overview && (
                <p className="max-w-3xl text-xs sm:text-sm leading-relaxed text-slate-300 line-clamp-3">
                  {openedCollection.overview}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Franchise Movies in Chronological Release Order (Full TVmaze-Style Movie Cards) */}
        {visibleMovies.length === 0 ? (
          <div className="mx-auto max-w-lg rounded-xl border border-emerald-500/25 bg-[#0F1D2E] px-6 py-10 text-center">
            <CheckCircle2
              className="mx-auto h-9 w-9 text-emerald-400"
              aria-hidden="true"
            />
            <h3 className="mt-3 font-display text-lg font-bold text-white">
              All movies in {openedCollection.name} are saved
            </h3>
            <p className="mt-1.5 text-sm text-slate-400">
              Every movie in this series is already sorted into your folders.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setOpenedCollectionId(null)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back to All Series</span>
              </button>
              <button
                type="button"
                onClick={onToggleShowAlreadySaved}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:text-white"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span>Show Already Saved</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
            {visibleMovies.map((movie) => (
              <MovieCard
                key={movie.itemKey}
                movie={movie}
                allFolders={allFolders}
                savedFolders={getFoldersForItem(movie.itemKey)}
                isPinnedAnywhere={getIsPinnedAnywhere(movie.itemKey)}
                genreCatalog={genreCatalog}
                onSelectMovie={onSelectMovie}
                onQuickMove={onQuickMove}
                onQuickTogglePin={onQuickTogglePin}
                onQuickDelete={onQuickDelete}
                onDismissMovie={onDismissMovie}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // All loaded movie series are already saved while Show Already Saved is off
  if (visibleCollections.length === 0) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-emerald-500/25 bg-[#0F1D2E] px-6 py-12 text-center">
        <CheckCircle2
          className="mx-auto h-9 w-9 text-emerald-400"
          aria-hidden="true"
        />
        <h2 className="mt-3 font-display text-lg font-bold text-white">
          All loaded movie series are already saved
        </h2>
        <p className="mt-1.5 text-sm text-slate-400">
          Every movie in the {collections.length} loaded{' '}
          {collections.length === 1 ? 'collection' : 'collections'} is already
          in your folders.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {hasMore && (
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={onLoadMore}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] disabled:opacity-60"
            >
              {isLoadingMore ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Loading movie series...</span>
                </>
              ) : (
                <span>Load More Movie Series</span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleShowAlreadySaved}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:text-white"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>Show Already Saved</span>
          </button>
        </div>
      </div>
    );
  }

  // Default Collection Grid View (Single Card per 3+ Movie Franchise)
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
        {visibleCollections.map((collection) => {
          const unsavedCount = collection.movies.filter(
            (m) => !savedMovieIds.has(m.id) && !dismissedMovieIds.has(m.id)
          ).length;
          return (
            <CollectionCard
              key={collection.id}
              collection={collection}
              allFolders={allFolders}
              genreCatalog={genreCatalog}
              unsavedCount={unsavedCount}
              showAlreadySaved={showAlreadySaved}
              onOpen={(col) => {
                setOpenedCollectionId(col.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onAddAllDirect={onAddAllToFolderDirect}
              onAddAllModal={onAddAllToFolderModal}
            />
          );
        })}
      </div>

      {/* Automatic Infinite Scroll Sentinel + Manual Fallback */}
      <InfiniteScrollSentinel
        hasMore={hasMore}
        isLoading={isLoading}
        isLoadingMore={isLoadingMore}
        itemCount={visibleCollections.length}
        hasError={Boolean(loadMoreError)}
        label="Load More Movie Series"
        loadingLabel="Loading more movie series..."
        onLoadMore={onLoadMore}
      />
    </div>
  );
}

