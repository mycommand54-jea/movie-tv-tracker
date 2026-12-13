import { useCallback, useEffect, useRef, useState } from 'react';
import { CURATED_US_PROVIDERS, FALLBACK_GENRES } from '../config/tmdb';
import {
  clearDiscoveryCaches,
  fetchCuratedUSProviders,
  fetchUSGenres,
  queryMovieCollections,
  queryUSCatalog,
} from '../services/tmdb';
import type {
  AppSectionId,
  BatchSize,
  BrowseTabId,
  CuratedStreamingProvider,
  EnrichedMovie,
  FilterState,
  Genre,
  HolidayCategoryId,
  MovieCollection,
  SortDirection,
  SortField,
} from '../types/movie';

const INITIAL_FILTERS: FilterState = {
  genreId: null,
  providerId: null,
  contentRating: null,
  year: null,
  month: null,
  holidayTag: null,
  runtimeFilter: null,
  justAddedStreaming: false,
};

const BATCH_SIZE_STORAGE_KEY = 'reeltrack_batch_size_v1';
const MAX_TMDB_PAGES_PER_BATCH = 12;
const MAX_TMDB_PAGES_PER_MONTH_SCAN_BATCH = 60;
const SERIES_PAGE_CHUNK = 30;

function loadStoredBatchSize(): BatchSize {
  try {
    const raw = window.localStorage.getItem(BATCH_SIZE_STORAGE_KEY);
    if (raw === '30') return 30;
    if (raw === '100') return 100;
  } catch {
    // Ignore storage read errors
  }
  return 60;
}

interface UseMoviesOptions {
  savedMovieIds: Set<number>;
  dismissedMovieIds: Set<number>;
  showAlreadySaved: boolean;
}

export function useMovies({
  savedMovieIds,
  dismissedMovieIds,
  showAlreadySaved,
}: UseMoviesOptions) {
  const [activeSection, setActiveSection] = useState<AppSectionId>('discover');
  const [browseTab, setBrowseTab] = useState<BrowseTabId>('newest');
  const [holidayCategory, setHolidayCategory] =
    useState<HolidayCategoryId>('all');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [sortField, setSortFieldState] = useState<SortField>('release_date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [batchSize, setBatchSizeState] = useState<BatchSize>(loadStoredBatchSize);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [genres, setGenres] = useState<Genre[]>(FALLBACK_GENRES);
  const [providers, setProviders] =
    useState<CuratedStreamingProvider[]>(CURATED_US_PROVIDERS);

  // Standard movie grid state (Discover, In Theaters, Coming Soon, Holidays)
  const [movies, setMovies] = useState<EnrichedMovie[]>([]);
  // Movie Series & Trilogies collections state (3+ movies per franchise)
  const [collections, setCollections] = useState<MovieCollection[]>([]);

  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const isFetchingRef = useRef(false);

  // Live refs so saving/hiding movies never forces a full grid reload, while every batch
  // accurately accounts for already-saved and dismissed movies.
  const savedMovieIdsRef = useRef<Set<number>>(savedMovieIds);
  savedMovieIdsRef.current = savedMovieIds;

  const dismissedMovieIdsRef = useRef<Set<number>>(dismissedMovieIds);
  dismissedMovieIdsRef.current = dismissedMovieIds;

  const showAlreadySavedRef = useRef<boolean>(showAlreadySaved);
  showAlreadySavedRef.current = showAlreadySaved;

  const batchSizeRef = useRef<BatchSize>(batchSize);
  batchSizeRef.current = batchSize;

  const moviesRef = useRef<EnrichedMovie[]>(movies);
  moviesRef.current = movies;

  const collectionsRef = useRef<MovieCollection[]>(collections);
  collectionsRef.current = collections;

  const pageRef = useRef<number>(page);
  pageRef.current = page;

  const totalPagesRef = useRef<number>(totalPages);
  totalPagesRef.current = totalPages;

  const providersRef = useRef<CuratedStreamingProvider[]>(providers);
  providersRef.current = providers;

  // Hydrate official US movie genres and US streaming provider logos on mount
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchUSGenres(controller.signal),
      fetchCuratedUSProviders(controller.signal),
    ])
      .then(([loadedGenres, loadedProviders]) => {
        setGenres(loadedGenres);
        setProviders(loadedProviders);
      })
      .catch(() => {
        // Fallback catalogs are already initialized
      });
    return () => controller.abort();
  }, []);

  // Debounce real-time search input (250ms) for live TMDB search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  /**
   * Fetches multiple TMDB pages in parallel (`Promise.all`) until at least `targetNewVisible`
   * new unsaved movies (or collections in Movie Series) are available, capped at
   * `MAX_TMDB_PAGES_PER_BATCH` (12) TMDB pages per batch.
   */
  const loadBatch = useCallback(
    async (
      startPage: number,
      append: boolean,
      targetNewVisible: number,
      forceFresh = false
    ) => {
      if (
        activeSection === 'folders' ||
        activeSection === 'calendar' ||
        activeSection === 'calendar_stats' ||
        activeSection === 'kellys_shows'
      ) {
        isFetchingRef.current = false;
        setIsLoading(false);
        setIsLoadingMore(false);
        return;
      }

      if (append && isFetchingRef.current) {
        return;
      }

      if (!append) {
        abortRef.current?.abort();
      }

      const controller = new AbortController();
      abortRef.current = controller;
      isFetchingRef.current = true;

      if (append) {
        setIsLoadingMore(true);
        setLoadMoreError(null);
      } else {
        setIsLoading(true);
        setIsLoadingMore(false);
        setError(null);
        setLoadMoreError(null);
        // Reset pagination & clear stale results immediately when starting a fresh page-1 query
        pageRef.current = 0;
        totalPagesRef.current = 1;
        setPage(0);
        setTotalPages(1);
        setTotalResults(0);
        if (activeSection === 'series') {
          collectionsRef.current = [];
          setCollections([]);
        } else {
          moviesRef.current = [];
          setMovies([]);
        }
      }

      const safeTarget = Math.max(1, targetNewVisible);

      try {
        if (activeSection === 'series') {
          const isSearchMode = debouncedQuery.trim().length > 0;
          const pageChunkSize = SERIES_PAGE_CHUNK;

          const seenIds = new Set<number>(
            append ? collectionsRef.current.map((c) => c.id) : []
          );
          let accumulated: MovieCollection[] = append
            ? [...collectionsRef.current]
            : [];
          let newVisibleCount = 0;
          let nextPage = startPage;
          let pagesFetched = 0;
          let knownTotalPages = append
            ? Math.max(totalPagesRef.current, startPage)
            : Number.MAX_SAFE_INTEGER;
          let lastCompletedPage = append ? pageRef.current : 0;
          let latestTotalResults = 0;
          let hasRenderedFirstWave = append;

          while (
            newVisibleCount < safeTarget &&
            pagesFetched < MAX_TMDB_PAGES_PER_BATCH &&
            nextPage <= knownTotalPages
          ) {
            if (controller.signal.aborted) return;

            const remaining = safeTarget - newVisibleCount;
            const estimatedPerPage = isSearchMode ? 6 : 24;
            const desiredPages = Math.ceil(remaining / estimatedPerPage);
            const maxWave = isSearchMode ? 4 : 2;
            const pagesBudget = MAX_TMDB_PAGES_PER_BATCH - pagesFetched;
            const availablePages =
              knownTotalPages === Number.MAX_SAFE_INTEGER
                ? maxWave
                : Math.max(1, knownTotalPages - nextPage + 1);
            const waveCount = Math.min(
              Math.max(1, desiredPages),
              maxWave,
              pagesBudget,
              availablePages
            );

            const wavePageNums = Array.from(
              { length: waveCount },
              (_, idx) => nextPage + idx
            );

            const waveResults = await Promise.all(
              wavePageNums.map((p) =>
                queryMovieCollections({
                  query: debouncedQuery,
                  filters,
                  page: p,
                  pageSize: pageChunkSize,
                  forceFresh,
                  providersCatalog: providersRef.current,
                  signal: controller.signal,
                })
              )
            );

            if (controller.signal.aborted) return;

            let waveAddedAny = false;
            for (const res of waveResults) {
              knownTotalPages = Math.min(
                knownTotalPages,
                Math.max(1, res.totalPages)
              );
              latestTotalResults = Math.max(
                latestTotalResults,
                res.totalCollections
              );
              if (res.page <= knownTotalPages) {
                lastCompletedPage = Math.max(lastCompletedPage, res.page);
              }

              for (const col of res.collections) {
                if (seenIds.has(col.id)) continue;
                seenIds.add(col.id);
                accumulated.push(col);
                waveAddedAny = true;

                const isVisible =
                  showAlreadySavedRef.current ||
                  col.movies.some(
                    (m) =>
                      !savedMovieIdsRef.current.has(m.id) &&
                      !dismissedMovieIdsRef.current.has(m.id)
                  );
                if (isVisible) {
                  newVisibleCount += 1;
                }
              }
            }

            nextPage += waveCount;
            pagesFetched += waveCount;

            const resolvedTotalPages =
              knownTotalPages === Number.MAX_SAFE_INTEGER
                ? Math.max(1, lastCompletedPage)
                : knownTotalPages;

            collectionsRef.current = accumulated;
            pageRef.current = lastCompletedPage;
            totalPagesRef.current = resolvedTotalPages;

            setCollections([...accumulated]);
            setPage(lastCompletedPage);
            setTotalPages(resolvedTotalPages);
            setTotalResults(latestTotalResults);

            // Show wave 1 immediately so large 60/100 batches paint fast while wave 2 finishes
            if (!hasRenderedFirstWave && accumulated.length > 0) {
              hasRenderedFirstWave = true;
              setIsLoading(false);
              if (
                newVisibleCount < safeTarget &&
                pagesFetched < MAX_TMDB_PAGES_PER_BATCH &&
                nextPage <= resolvedTotalPages
              ) {
                setIsLoadingMore(true);
              }
            }

            if (!waveAddedAny && nextPage > resolvedTotalPages) {
              break;
            }
            if (!waveAddedAny && !isSearchMode) {
              break;
            }
          }
        } else {
          // Standard Discovery Tabs: Discover, In Theaters, Coming Soon, Holidays
          const isMonthOnlyScan =
            filters.month !== null && filters.year === null;
          const maxPagesForBatch = isMonthOnlyScan
            ? MAX_TMDB_PAGES_PER_MONTH_SCAN_BATCH
            : MAX_TMDB_PAGES_PER_BATCH;

          const seenKeys = new Set<string>(
            append ? moviesRef.current.map((m) => m.itemKey) : []
          );
          let accumulated: EnrichedMovie[] = append ? [...moviesRef.current] : [];
          let newVisibleCount = 0;
          let nextPage = startPage;
          let pagesFetched = 0;
          let knownTotalPages = append
            ? Math.max(totalPagesRef.current, startPage)
            : Number.MAX_SAFE_INTEGER;
          let lastCompletedPage = append ? pageRef.current : 0;
          let latestTotalResults = 0;
          let hasRenderedFirstWave = append;

          while (
            newVisibleCount < safeTarget &&
            pagesFetched < maxPagesForBatch &&
            nextPage <= knownTotalPages
          ) {
            if (controller.signal.aborted) return;

            const remaining = safeTarget - newVisibleCount;
            // When filtering by Month across All Years, ~1-2 movies per TMDB page match;
            // scan wider parallel waves (up to 8 lightweight pages at once) so full 60-movie batches fill quickly.
            const estimatedPerPage = isMonthOnlyScan ? 2 : 16;
            const desiredPages = Math.ceil(remaining / estimatedPerPage);
            const maxWave = isMonthOnlyScan ? 8 : 4;
            const pagesBudget = maxPagesForBatch - pagesFetched;
            const availablePages =
              knownTotalPages === Number.MAX_SAFE_INTEGER
                ? maxWave
                : Math.max(1, knownTotalPages - nextPage + 1);
            const waveCount = Math.min(
              Math.max(1, desiredPages),
              maxWave,
              pagesBudget,
              availablePages
            );

            const wavePageNums = Array.from(
              { length: waveCount },
              (_, idx) => nextPage + idx
            );

            const waveResults = await Promise.all(
              wavePageNums.map((p) =>
                queryUSCatalog({
                  section: activeSection,
                  browseTab,
                  holidayCategory,
                  query: debouncedQuery,
                  filters,
                  sortField,
                  sortDirection,
                  page: p,
                  providersCatalog: providersRef.current,
                  signal: controller.signal,
                })
              )
            );

            if (controller.signal.aborted) return;

            let waveRawCount = 0;
            for (const res of waveResults) {
              knownTotalPages = Math.min(
                knownTotalPages,
                Math.max(1, res.totalPages)
              );
              latestTotalResults = Math.max(
                latestTotalResults,
                res.totalResults
              );
              if (res.page <= knownTotalPages) {
                lastCompletedPage = Math.max(lastCompletedPage, res.page);
              }

              waveRawCount += res.rawCount;
              for (const movie of res.movies) {
                if (seenKeys.has(movie.itemKey)) continue;
                seenKeys.add(movie.itemKey);
                accumulated.push(movie);

                const isVisible =
                  !dismissedMovieIdsRef.current.has(movie.id) &&
                  (showAlreadySavedRef.current ||
                    !savedMovieIdsRef.current.has(movie.id));
                if (isVisible) {
                  newVisibleCount += 1;
                }
              }
            }

            nextPage += waveCount;
            pagesFetched += waveCount;

            const resolvedTotalPages =
              knownTotalPages === Number.MAX_SAFE_INTEGER
                ? Math.max(1, lastCompletedPage)
                : knownTotalPages;

            // Maintain strict chronological order across merged multi-page waves on release-date sorts
            if (
              !debouncedQuery.trim() &&
              sortField === 'release_date' &&
              (activeSection === 'in_theaters' ||
                activeSection === 'coming_soon' ||
                Boolean(filters.justAddedStreaming))
            ) {
              if (sortDirection === 'asc') {
                accumulated.sort((a, b) =>
                  (a.usReleaseDate || '9999-99-99').localeCompare(
                    b.usReleaseDate || '9999-99-99'
                  )
                );
              } else {
                accumulated.sort((a, b) =>
                  (b.usReleaseDate || '0000-00-00').localeCompare(
                    a.usReleaseDate || '0000-00-00'
                  )
                );
              }
            }

            moviesRef.current = accumulated;
            pageRef.current = lastCompletedPage;
            totalPagesRef.current = resolvedTotalPages;

            setMovies([...accumulated]);
            setPage(lastCompletedPage);
            setTotalPages(resolvedTotalPages);
            setTotalResults(latestTotalResults);

            // Progressive paint: show first wave right away once visible movies exist while extra waves top up to 60/100
            if (!hasRenderedFirstWave && newVisibleCount > 0) {
              hasRenderedFirstWave = true;
              setIsLoading(false);
              if (
                newVisibleCount < safeTarget &&
                pagesFetched < maxPagesForBatch &&
                nextPage <= resolvedTotalPages
              ) {
                setIsLoadingMore(true);
              }
            }

            if (waveRawCount === 0) {
              break;
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to load United States movie catalog from TMDB.';
        if (append) {
          setLoadMoreError(message);
        } else {
          setError(message);
        }
      } finally {
        if (abortRef.current === controller) {
          isFetchingRef.current = false;
        }
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [
      activeSection,
      browseTab,
      holidayCategory,
      debouncedQuery,
      filters,
      sortField,
      sortDirection,
    ]
  );

  useEffect(() => {
    void loadBatch(1, false, batchSizeRef.current);
    return () => {
      abortRef.current?.abort();
      isFetchingRef.current = false;
    };
  }, [loadBatch]);

  const setBatchSize = useCallback(
    (nextSize: BatchSize) => {
      setBatchSizeState(nextSize);
      batchSizeRef.current = nextSize;
      try {
        window.localStorage.setItem(BATCH_SIZE_STORAGE_KEY, String(nextSize));
      } catch {
        // Ignore storage errors
      }

      if (
        activeSection === 'folders' ||
        activeSection === 'calendar' ||
        activeSection === 'calendar_stats' ||
        activeSection === 'kellys_shows' ||
        isFetchingRef.current
      ) {
        return;
      }

      // If user raises the batch size (e.g. 30 -> 60 or 60 -> 100), seamlessly top up
      // the current grid without discarding already loaded cards.
      if (activeSection === 'series') {
        const currentVisible = showAlreadySavedRef.current
          ? collectionsRef.current.length
          : collectionsRef.current.filter((c) =>
              c.movies.some(
                (m) =>
                  !savedMovieIdsRef.current.has(m.id) &&
                  !dismissedMovieIdsRef.current.has(m.id)
              )
            ).length;
        const deficit = nextSize - currentVisible;
        if (deficit > 0 && pageRef.current < totalPagesRef.current) {
          void loadBatch(pageRef.current + 1, true, deficit);
        }
      } else {
        const currentVisible = moviesRef.current.filter(
          (m) =>
            !dismissedMovieIdsRef.current.has(m.id) &&
            (showAlreadySavedRef.current ||
              !savedMovieIdsRef.current.has(m.id))
        ).length;
        const deficit = nextSize - currentVisible;
        if (deficit > 0 && pageRef.current < totalPagesRef.current) {
          void loadBatch(pageRef.current + 1, true, deficit);
        }
      }
    },
    [activeSection, loadBatch]
  );

  const handleSelectSection = useCallback((section: AppSectionId) => {
    setActiveSection(section);
    if (section === 'discover') {
      setBrowseTab('newest');
      setSortFieldState('release_date');
      setSortDirection('desc');
    } else if (section === 'in_theaters') {
      setSortFieldState('release_date');
      setSortDirection('desc');
    } else if (section === 'coming_soon') {
      setSortFieldState('release_date');
      setSortDirection('asc');
    } else if (section === 'holidays') {
      setSortFieldState('release_date');
      setSortDirection('desc');
    } else if (section === 'series') {
      setFilters((prev) =>
        prev.justAddedStreaming ? { ...prev, justAddedStreaming: false } : prev
      );
    }
    if (section !== 'folders' && section !== 'kellys_shows') {
      setSearchInput('');
      setDebouncedQuery('');
    }
  }, []);

  const handleSelectBrowseTab = useCallback((tab: BrowseTabId) => {
    setBrowseTab(tab);
    if (tab === 'newest') {
      setSortFieldState('release_date');
      setSortDirection('desc');
    } else if (tab === 'popular') {
      setSortFieldState('popularity');
      setSortDirection('desc');
    } else if (tab === 'top_rated') {
      setSortFieldState('rating');
      setSortDirection('desc');
    }
    setSearchInput('');
    setDebouncedQuery('');
  }, []);

  const setSortField = useCallback(
    (field: SortField) => {
      setSortFieldState(field);
      if (activeSection === 'discover') {
        if (field === 'release_date') setBrowseTab('newest');
        else if (field === 'popularity') setBrowseTab('popular');
        else if (field === 'rating') setBrowseTab('top_rated');
      }
    },
    [activeSection]
  );

  const handleSelectHolidayCategory = useCallback((cat: HolidayCategoryId) => {
    setHolidayCategory(cat);
    setSearchInput('');
    setDebouncedQuery('');
  }, []);

  const setFilterValue = useCallback(
    <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
      setFilters((prev) => {
        const next: FilterState = {
          ...prev,
          [key]: value,
        };
        if (key === 'justAddedStreaming' && value === true) {
          next.year = null;
          next.month = null;
        }
        return next;
      });
    },
    []
  );

  const toggleJustAddedStreaming = useCallback(() => {
    setFilters((prev) => {
      const nextActive = !prev.justAddedStreaming;
      return {
        ...prev,
        justAddedStreaming: nextActive,
        year: nextActive ? null : prev.year,
        month: nextActive ? null : prev.month,
      };
    });
    setSortFieldState('release_date');
    setSortDirection('desc');
  }, []);

  const toggleSortDirection = useCallback(() => {
    setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
    setHolidayCategory('all');
  }, []);

  const clearSearch = useCallback(() => {
    setSearchInput('');
    setDebouncedQuery('');
  }, []);

  const loadMore = useCallback(() => {
    if (
      isFetchingRef.current ||
      pageRef.current >= totalPagesRef.current ||
      activeSection === 'folders' ||
      activeSection === 'calendar' ||
      activeSection === 'calendar_stats' ||
      activeSection === 'kellys_shows'
    ) {
      return;
    }
    void loadBatch(pageRef.current + 1, true, batchSizeRef.current);
  }, [activeSection, loadBatch]);

  const retry = useCallback(() => {
    void loadBatch(1, false, batchSizeRef.current);
  }, [loadBatch]);

  const refreshCatalog = useCallback(async () => {
    if (
      activeSection === 'folders' ||
      activeSection === 'calendar' ||
      activeSection === 'calendar_stats' ||
      activeSection === 'kellys_shows'
    ) {
      return;
    }
    setIsRefreshing(true);
    clearDiscoveryCaches();
    try {
      await loadBatch(1, false, batchSizeRef.current, true);
    } finally {
      setIsRefreshing(false);
    }
  }, [activeSection, loadBatch]);

  const replaceCollection = useCallback((updated: MovieCollection) => {
    setCollections((prev) => {
      const next = prev.map((col) => (col.id === updated.id ? updated : col));
      collectionsRef.current = next;
      return next;
    });
  }, []);

  const activeFilterCount =
    (filters.genreId !== null ? 1 : 0) +
    (filters.providerId !== null ? 1 : 0) +
    (filters.contentRating !== null ? 1 : 0) +
    (filters.year !== null ? 1 : 0) +
    (filters.month !== null ? 1 : 0) +
    (filters.runtimeFilter ? 1 : 0) +
    (filters.justAddedStreaming ? 1 : 0) +
    (activeSection === 'holidays' && holidayCategory !== 'all' ? 1 : 0);

  return {
    activeSection,
    browseTab,
    holidayCategory,
    searchInput,
    debouncedQuery,
    filters,
    sortField,
    sortDirection,
    batchSize,
    genres,
    providers,
    movies,
    collections,
    page,
    totalPages,
    totalResults,
    isLoading,
    isLoadingMore,
    isRefreshing,
    error,
    loadMoreError,
    activeFilterCount,
    hasMore: page > 0 && page < totalPages,
    setSearchInput,
    setSortField,
    setSortDirection,
    setBatchSize,
    toggleSortDirection,
    toggleJustAddedStreaming,
    handleSelectSection,
    handleSelectBrowseTab,
    handleSelectHolidayCategory,
    setFilterValue,
    resetFilters,
    clearSearch,
    loadMore,
    retry,
    refreshCatalog,
    replaceCollection,
  };
}
