import {
  CURATED_MOVIE_COLLECTION_IDS,
  CURATED_US_PROVIDERS,
  FALLBACK_GENRES,
  HOLIDAY_CATEGORIES,
  TMDB_API_KEY,
  TMDB_BASE_URL,
  US_LANGUAGE,
  US_REGION,
  VALID_MPA_SET,
} from '../config/tmdb';
import type {
  AppSectionId,
  BrowseTabId,
  CastMember,
  CuratedStreamingProvider,
  EnrichedMovie,
  FilterState,
  Genre,
  HolidayCategoryId,
  MovieCollection,
  MovieCollectionRef,
  MovieCollectionsPageResult,
  MovieDetails,
  MoviePageResult,
  MovieTrailer,
  MPARating,
  SortDirection,
  SortField,
  TMDBMovieSummary,
  USWatchProviders,
  WatchProvider,
} from '../types/movie';

interface TMDBMovieListResponse {
  page: number;
  total_pages: number;
  total_results: number;
  results: TMDBMovieSummary[];
}

interface TMDBCollectionSearchItem {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
}

interface TMDBCollectionSearchResponse {
  page: number;
  total_pages: number;
  total_results: number;
  results: TMDBCollectionSearchItem[];
}

interface TMDBCollectionDetailRaw {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  parts: TMDBMovieSummary[];
}

interface TMDBReleaseDateItem {
  certification: string;
  release_date: string;
  type: number;
  note?: string;
}

interface TMDBReleaseDatesCountry {
  iso_3166_1: string;
  release_dates: TMDBReleaseDateItem[];
}

interface TMDBWatchProviderRegion {
  link?: string;
  flatrate?: WatchProvider[];
  free?: WatchProvider[];
  ads?: WatchProvider[];
  rent?: WatchProvider[];
  buy?: WatchProvider[];
}

interface TMDBWatchProvidersResponse {
  id: number;
  results?: Record<string, TMDBWatchProviderRegion>;
}

interface TMDBCastRaw {
  id: number;
  name: string;
  character?: string;
  profile_path: string | null;
  order?: number;
}

interface TMDBVideoRaw {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official?: boolean;
}

interface TMDBMovieDetailRaw {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string;
  vote_average: number;
  vote_count: number;
  popularity?: number;
  runtime: number | null;
  tagline: string;
  status: string;
  imdb_id: string | null;
  homepage: string | null;
  original_language: string;
  budget: number;
  revenue: number;
  genres: Genre[];
  belongs_to_collection?: {
    id: number;
    name: string;
    poster_path: string | null;
    backdrop_path: string | null;
  } | null;
  release_dates?: {
    results: TMDBReleaseDatesCountry[];
  };
  'watch/providers'?: {
    results?: Record<string, TMDBWatchProviderRegion>;
  };
  credits?: {
    cast?: TMDBCastRaw[];
  };
  videos?: {
    results?: TMDBVideoRaw[];
  };
}

interface TMDBMovieCollectionProbeRaw {
  id: number;
  runtime?: number | null;
  belongs_to_collection?: {
    id: number;
    name: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
  } | null;
}

// In-memory caches for instant navigation, pagination, and collection browsing
const rawMovieDetailCache = new Map<number, TMDBMovieDetailRaw>();
const watchProvidersCache = new Map<number, USWatchProviders>();
const collectionSummaryCache = new Map<number, MovieCollection | null>();
const collectionEnrichedCache = new Map<number, MovieCollection | null>();
const movieCollectionIdCache = new Map<number, number | null>();
const movieCollectionRefCache = new Map<number, MovieCollectionRef | null>();
const movieRuntimeCache = new Map<number, number | null>();
const opportunisticCollectionIds = new Set<number>();

let discoveredCollectionIdsCache: number[] | null = null;
let discoveryInFlightPromise: Promise<number[]> | null = null;
let loadedStoredCollectionRefs = false;
let loadedStoredRuntimes = false;
let runtimePersistTimer: number | null = null;

const DISCOVERED_COLLECTIONS_STORAGE_KEY = 'reeltrack_discovered_collections_v1';
const MOVIE_COLLECTION_REFS_STORAGE_KEY = 'reeltrack_movie_collection_refs_v1';
const MOVIE_RUNTIMES_STORAGE_KEY = 'reeltrack_movie_runtimes_v1';
const DISCOVERED_COLLECTIONS_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

let cachedMovieGenres: Genre[] | null = null;
let cachedUSProviders: CuratedStreamingProvider[] | null = null;

export function makeItemKey(id: number): string {
  return `movie:${id}`;
}

/**
 * Core TMDB v3 fetch wrapper enforcing strict US region lock
 * (`region=US` and `watch_region=US`) on every single movie request.
 */
async function tmdbFetch<T>(
  endpoint: string,
  params: Record<string, string | number | boolean | undefined> = {},
  signal?: AbortSignal
): Promise<T> {
  const url = new URL(`${TMDB_BASE_URL}${endpoint}`);
  url.searchParams.set('api_key', TMDB_API_KEY);
  url.searchParams.set('language', US_LANGUAGE);
  url.searchParams.set('region', US_REGION);
  url.searchParams.set('watch_region', US_REGION);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url.toString(), { signal });
  if (!response.ok) {
    throw new Error(`TMDB API error (${response.status}): ${response.statusText}`);
  }
  return (await response.json()) as T;
}

function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

function deduplicateProviders(list: WatchProvider[] = []): WatchProvider[] {
  const map = new Map<number, WatchProvider>();
  for (const item of list) {
    if (!item || !item.provider_id || !item.logo_path) continue;
    const existing = map.get(item.provider_id);
    if (!existing || item.display_priority < existing.display_priority) {
      map.set(item.provider_id, item);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => a.display_priority - b.display_priority
  );
}

function normalizeUSProviders(
  regionData?: TMDBWatchProviderRegion
): USWatchProviders {
  if (!regionData) {
    return { stream: [], rent: [], buy: [] };
  }

  const streamCombined = [
    ...(regionData.flatrate ?? []),
    ...(regionData.free ?? []),
    ...(regionData.ads ?? []),
  ];

  return {
    link: regionData.link,
    stream: deduplicateProviders(streamCombined),
    rent: deduplicateProviders(regionData.rent),
    buy: deduplicateProviders(regionData.buy),
  };
}

const RELEASE_TYPE_PRIORITY = [3, 2, 4, 1, 5, 6];

const RELEASE_TYPE_LABELS: Record<number, string> = {
  1: 'US Premiere',
  2: 'US Limited Release',
  3: 'US Theatrical',
  4: 'US Digital',
  5: 'US Physical',
  6: 'US TV',
};

function extractUSMovieReleaseInfo(
  releaseDates?: { results: TMDBReleaseDatesCountry[] },
  preferredCertification?: MPARating | null
): {
  hasUSReleaseEntry: boolean;
  usTheatricalDate: string | null;
  usFallbackDate: string | null;
  usReleaseTypeLabel: string;
  mpaRating: MPARating | null;
} {
  const usCountry = releaseDates?.results?.find(
    (entry) => entry.iso_3166_1 === US_REGION
  );

  if (!usCountry || !usCountry.release_dates?.length) {
    return {
      hasUSReleaseEntry: false,
      usTheatricalDate: null,
      usFallbackDate: null,
      usReleaseTypeLabel: 'US Release',
      mpaRating: null,
    };
  }

  const sorted = [...usCountry.release_dates].sort((a, b) => {
    const aIdx = RELEASE_TYPE_PRIORITY.indexOf(a.type);
    const bIdx = RELEASE_TYPE_PRIORITY.indexOf(b.type);
    const aRank = aIdx === -1 ? 99 : aIdx;
    const bRank = bIdx === -1 ? 99 : bIdx;
    if (aRank !== bRank) return aRank - bRank;
    return (a.release_date || '').localeCompare(b.release_date || '');
  });

  let mpaRating: MPARating | null = null;
  if (preferredCertification) {
    const exactMatch = sorted.find(
      (item) => item.certification?.trim().toUpperCase() === preferredCertification
    );
    if (exactMatch) {
      mpaRating = preferredCertification;
    }
  }
  if (!mpaRating) {
    for (const item of sorted) {
      const cert = item.certification?.trim().toUpperCase();
      if (cert && VALID_MPA_SET.has(cert)) {
        mpaRating = cert as MPARating;
        break;
      }
    }
  }

  // Strictly check for US Theatrical release (type === 3) first
  const theatricalCandidates = usCountry.release_dates
    .filter(
      (item) =>
        item.type === 3 && item.release_date && item.release_date.length >= 10
    )
    .sort((a, b) => a.release_date.localeCompare(b.release_date));

  const usTheatricalDate =
    theatricalCandidates.length > 0
      ? theatricalCandidates[0].release_date.slice(0, 10)
      : null;

  let usFallbackDate: string | null = null;
  let usReleaseTypeLabel = usTheatricalDate ? 'US Theatrical' : 'US Release';

  if (!usTheatricalDate) {
    for (const item of sorted) {
      if (item.release_date && item.release_date.length >= 10) {
        usFallbackDate = item.release_date.slice(0, 10);
        usReleaseTypeLabel = RELEASE_TYPE_LABELS[item.type] || 'US Release';
        break;
      }
    }
  }

  return {
    hasUSReleaseEntry: true,
    usTheatricalDate,
    usFallbackDate,
    usReleaseTypeLabel,
    mpaRating,
  };
}

function buildMovieDetailsFromRaw(
  raw: TMDBMovieDetailRaw,
  options: {
    allowTBA?: boolean;
    allowDiscoverFallback?: boolean;
    preferredCertification?: MPARating | null;
  } = {}
): MovieDetails | null {
  const {
    allowTBA = false,
    allowDiscoverFallback = false,
    preferredCertification = null,
  } = options;
  const {
    hasUSReleaseEntry,
    usTheatricalDate,
    usFallbackDate,
    usReleaseTypeLabel,
    mpaRating,
  } = extractUSMovieReleaseInfo(raw.release_dates, preferredCertification);

  const watchProviders = normalizeUSProviders(
    raw['watch/providers']?.results?.[US_REGION]
  );

  const hasUSWatchPresence =
    watchProviders.stream.length > 0 ||
    watchProviders.rent.length > 0 ||
    watchProviders.buy.length > 0;

  const hasUSPresence = hasUSReleaseEntry || hasUSWatchPresence;
  const rawObjectDate =
    raw.release_date && raw.release_date.length >= 10
      ? raw.release_date.slice(0, 10)
      : null;

  // Prefer US theatrical date (type === 3), then other US release_dates,
  // then fall back to raw.release_date from the movie object when US-present,
  // part of a franchise collection, or returned directly by TMDB's US /discover/movie endpoint.
  const resolvedUSDate =
    usTheatricalDate ||
    usFallbackDate ||
    ((hasUSPresence || allowTBA || allowDiscoverFallback) && rawObjectDate
      ? rawObjectDate
      : null);

  const isFutureUnannounced = [
    'Planned',
    'In Production',
    'Post Production',
    'Rumored',
  ].includes(raw.status || '');

  if (
    !resolvedUSDate &&
    !(allowTBA && (hasUSPresence || allowDiscoverFallback || isFutureUnannounced))
  ) {
    return null;
  }

  const finalUSDate = resolvedUSDate ?? '';
  const finalUSYear = finalUSDate ? finalUSDate.slice(0, 4) : 'TBA';
  const finalTypeLabel = finalUSDate ? usReleaseTypeLabel : 'US Release TBA';

  const scorePercent =
    raw.vote_count > 0 ? Math.round(raw.vote_average * 10) : null;

  const cast: CastMember[] = (raw.credits?.cast ?? [])
    .slice(0, 10)
    .map((member) => ({
      id: member.id,
      name: member.name,
      character: member.character || '',
      profilePath: member.profile_path ?? null,
    }));

  const youtubeVideos = (raw.videos?.results ?? []).filter(
    (v) => v.site === 'YouTube' && Boolean(v.key)
  );
  const pickedVideo =
    youtubeVideos.find((v) => v.type === 'Trailer' && v.official) ||
    youtubeVideos.find((v) => v.type === 'Trailer') ||
    youtubeVideos.find((v) => v.type === 'Teaser' && v.official) ||
    youtubeVideos.find((v) => v.type === 'Teaser') ||
    youtubeVideos[0] ||
    null;

  const trailer: MovieTrailer | null = pickedVideo
    ? {
        id: pickedVideo.id,
        key: pickedVideo.key,
        name: pickedVideo.name,
        site: pickedVideo.site,
        type: pickedVideo.type,
        official: Boolean(pickedVideo.official),
      }
    : null;

  const details: MovieDetails = {
    id: raw.id,
    itemKey: makeItemKey(raw.id),
    title: raw.title,
    overview: raw.overview || '',
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    usReleaseDate: finalUSDate,
    usReleaseYear: finalUSYear,
    usReleaseTypeLabel: finalTypeLabel,
    voteAverage: raw.vote_average,
    voteCount: raw.vote_count,
    popularity: raw.popularity ?? 0,
    scorePercent,
    genreIds: (raw.genres ?? []).map((g) => g.id),
    genres: raw.genres ?? [],
    runtime: raw.runtime && raw.runtime > 0 ? raw.runtime : null,
    tagline: raw.tagline || '',
    mpaRating,
    watchProviders,
    belongsToCollection: raw.belongs_to_collection
      ? {
          id: raw.belongs_to_collection.id,
          name: raw.belongs_to_collection.name,
          posterPath: raw.belongs_to_collection.poster_path ?? null,
          backdropPath: raw.belongs_to_collection.backdrop_path ?? null,
        }
      : null,
    status: raw.status || '',
    imdbId: raw.imdb_id ?? null,
    homepage: raw.homepage ?? null,
    originalLanguage: raw.original_language || 'en',
    budget: raw.budget || 0,
    revenue: raw.revenue || 0,
    cast,
    trailer,
  };

  watchProvidersCache.set(raw.id, watchProviders);
  cacheMovieRuntime(raw.id, details.runtime);
  return details;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const current = index++;
      results[current] = await mapper(items[current]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}

export async function fetchEnrichedMovieById(
  id: number,
  signal?: AbortSignal,
  options: {
    allowTBA?: boolean;
    allowDiscoverFallback?: boolean;
    preferredCertification?: MPARating | null;
  } = {}
): Promise<MovieDetails | null> {
  const cachedRaw = rawMovieDetailCache.get(id);
  if (cachedRaw) {
    return buildMovieDetailsFromRaw(cachedRaw, options);
  }

  try {
    const raw = await tmdbFetch<TMDBMovieDetailRaw>(
      `/movie/${id}`,
      { append_to_response: 'release_dates,watch/providers,credits,videos' },
      signal
    );
    rawMovieDetailCache.set(id, raw);
    const colRef: MovieCollectionRef | null = raw.belongs_to_collection
      ? {
          id: raw.belongs_to_collection.id,
          name: raw.belongs_to_collection.name,
          posterPath: raw.belongs_to_collection.poster_path ?? null,
          backdropPath: raw.belongs_to_collection.backdrop_path ?? null,
        }
      : null;
    movieCollectionIdCache.set(id, colRef?.id ?? null);
    movieCollectionRefCache.set(id, colRef);
    if (colRef) {
      opportunisticCollectionIds.add(colRef.id);
    }
    return buildMovieDetailsFromRaw(raw, options);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

/**
 * Dedicated US Watch Providers endpoint: `/movie/{id}/watch/providers`
 */
export async function fetchUSWatchProviders(
  id: number,
  signal?: AbortSignal
): Promise<USWatchProviders> {
  if (watchProvidersCache.has(id)) {
    return watchProvidersCache.get(id)!;
  }

  const data = await tmdbFetch<TMDBWatchProvidersResponse>(
    `/movie/${id}/watch/providers`,
    {},
    signal
  );

  const normalized = normalizeUSProviders(data.results?.[US_REGION]);
  watchProvidersCache.set(id, normalized);
  return normalized;
}

/**
 * Fetch complete details for MovieDetailsModal, explicitly verifying US Watch Providers.
 */
export async function fetchMovieModalDetails(
  id: number,
  signal?: AbortSignal
): Promise<MovieDetails | null> {
  const [details, providers] = await Promise.all([
    fetchEnrichedMovieById(id, signal, { allowTBA: true }),
    fetchUSWatchProviders(id, signal),
  ]);

  if (!details) return null;
  return {
    ...details,
    watchProviders: providers,
  };
}

export async function fetchUSGenres(signal?: AbortSignal): Promise<Genre[]> {
  if (cachedMovieGenres) return cachedMovieGenres;

  try {
    const data = await tmdbFetch<{ genres: Genre[] }>(
      '/genre/movie/list',
      {},
      signal
    );
    cachedMovieGenres = data.genres?.length ? data.genres : FALLBACK_GENRES;
    return cachedMovieGenres;
  } catch {
    return FALLBACK_GENRES;
  }
}

export async function fetchCuratedUSProviders(
  signal?: AbortSignal
): Promise<CuratedStreamingProvider[]> {
  if (cachedUSProviders) return cachedUSProviders;

  try {
    const data = await tmdbFetch<{ results: WatchProvider[] }>(
      '/watch/providers/movie',
      {},
      signal
    );

    const byId = new Map<number, WatchProvider>();
    for (const p of data.results ?? []) {
      byId.set(p.provider_id, p);
    }

    cachedUSProviders = CURATED_US_PROVIDERS.map((curated) => {
      const matched =
        byId.get(curated.id) ||
        curated.aliasIds.map((id) => byId.get(id)).find(Boolean);

      return {
        ...curated,
        id: matched?.provider_id ?? curated.id,
        logoPath: matched?.logo_path ?? curated.logoPath,
      };
    });

    return cachedUSProviders;
  } catch {
    return CURATED_US_PROVIDERS;
  }
}

export function extractMonthMM(isoDate?: string | null): string | null {
  if (!isoDate) return null;
  const match = isoDate.trim().match(/^\d{4}-(\d{2})/);
  if (!match) return null;
  const monthNum = Number(match[1]);
  if (monthNum < 1 || monthNum > 12) return null;
  return match[1];
}

function getLastDayOfMonth(year: number, monthNum: number): number {
  return new Date(year, monthNum, 0).getDate();
}

function doesMonthOverlapRange(monthMM: string, start: Date, end: Date): boolean {
  const targetMonth = Number(monthMM);
  if (Number.isNaN(targetMonth) || targetMonth < 1 || targetMonth > 12) {
    return false;
  }
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const limit = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= limit) {
    if (cursor.getMonth() + 1 === targetMonth) {
      return true;
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return false;
}

function hasActiveFilters(filters: FilterState): boolean {
  return (
    filters.genreId !== null ||
    filters.providerId !== null ||
    filters.contentRating !== null ||
    filters.year !== null ||
    filters.month !== null
  );
}

function matchesClientFilters(
  item: EnrichedMovie,
  filters: FilterState,
  providersCatalog: CuratedStreamingProvider[]
): boolean {
  if (filters.genreId !== null && !item.genreIds.includes(filters.genreId)) {
    return false;
  }

  if (
    filters.contentRating !== null &&
    item.mpaRating !== filters.contentRating
  ) {
    return false;
  }

  if (filters.year !== null && item.usReleaseYear !== filters.year) {
    return false;
  }

  if (
    filters.month !== null &&
    extractMonthMM(item.usReleaseDate) !== filters.month
  ) {
    return false;
  }

  if (filters.providerId !== null) {
    const selectedProvider = providersCatalog.find(
      (p) => p.id === filters.providerId
    );
    const validIds = new Set<number>(
      selectedProvider
        ? [selectedProvider.id, ...selectedProvider.aliasIds]
        : [filters.providerId]
    );
    const isOnStream = item.watchProviders.stream.some((wp) =>
      validIds.has(wp.provider_id)
    );
    if (!isOnStream) return false;
  }

  return true;
}

function resolveProviderIdsParam(
  providerId: number,
  providersCatalog: CuratedStreamingProvider[]
): string {
  const selected = providersCatalog.find((p) => p.id === providerId);
  return selected
    ? Array.from(new Set([selected.id, ...selected.aliasIds])).join('|')
    : String(providerId);
}

function loadCachedDiscoveredCollectionIds(): number[] | null {
  if (discoveredCollectionIdsCache) return discoveredCollectionIdsCache;
  try {
    const raw = window.localStorage.getItem(DISCOVERED_COLLECTIONS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      ids?: unknown;
    };
    if (
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt < DISCOVERED_COLLECTIONS_TTL_MS &&
      Array.isArray(parsed.ids)
    ) {
      const valid = parsed.ids.filter(
        (id): id is number => typeof id === 'number' && Number.isFinite(id)
      );
      if (valid.length > 0) {
        discoveredCollectionIdsCache = valid;
        return valid;
      }
    }
  } catch {
    // Ignore storage read issues
  }
  return null;
}

function saveCachedDiscoveredCollectionIds(ids: number[]): void {
  discoveredCollectionIdsCache = ids;
  try {
    window.localStorage.setItem(
      DISCOVERED_COLLECTIONS_STORAGE_KEY,
      JSON.stringify({ savedAt: Date.now(), ids })
    );
  } catch {
    // Ignore storage quota issues
  }
}

function ensureStoredCollectionRefsLoaded(): void {
  if (loadedStoredCollectionRefs || typeof window === 'undefined') return;
  loadedStoredCollectionRefs = true;
  try {
    const raw = window.localStorage.getItem(MOVIE_COLLECTION_REFS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, MovieCollectionRef | null>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [idStr, ref] of Object.entries(parsed)) {
      const id = Number(idStr);
      if (!Number.isFinite(id)) continue;
      if (ref && typeof ref === 'object' && typeof ref.id === 'number' && typeof ref.name === 'string') {
        movieCollectionRefCache.set(id, {
          id: ref.id,
          name: ref.name,
          posterPath: ref.posterPath ?? null,
          backdropPath: ref.backdropPath ?? null,
        });
        movieCollectionIdCache.set(id, ref.id);
      } else if (ref === null) {
        movieCollectionRefCache.set(id, null);
        movieCollectionIdCache.set(id, null);
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistCollectionRefsToStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, MovieCollectionRef | null> = {};
    movieCollectionRefCache.forEach((value, key) => {
      obj[String(key)] = value;
    });
    window.localStorage.setItem(
      MOVIE_COLLECTION_REFS_STORAGE_KEY,
      JSON.stringify(obj)
    );
  } catch {
    // Ignore quota errors
  }
}

function ensureStoredRuntimesLoaded(): void {
  if (loadedStoredRuntimes || typeof window === 'undefined') return;
  loadedStoredRuntimes = true;
  try {
    const raw = window.localStorage.getItem(MOVIE_RUNTIMES_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [idStr, val] of Object.entries(parsed)) {
      const id = Number(idStr);
      if (!Number.isFinite(id) || id <= 0) continue;
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        movieRuntimeCache.set(id, Math.round(val));
      } else if (val === null) {
        movieRuntimeCache.set(id, null);
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistRuntimesNow(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, number | null> = {};
    movieRuntimeCache.forEach((value, key) => {
      obj[String(key)] = value;
    });
    window.localStorage.setItem(MOVIE_RUNTIMES_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota errors
  }
}

function schedulePersistRuntimes(): void {
  if (typeof window === 'undefined') return;
  if (runtimePersistTimer !== null) return;
  runtimePersistTimer = window.setTimeout(() => {
    runtimePersistTimer = null;
    persistRuntimesNow();
  }, 400);
}

/**
 * Returns the cached runtime in minutes for a movie ID (from memory or localStorage),
 * `null` if TMDB confirmed no runtime yet, or `undefined` if not yet cached.
 */
export function getCachedMovieRuntime(id: number): number | null | undefined {
  ensureStoredRuntimesLoaded();
  if (movieRuntimeCache.has(id)) {
    return movieRuntimeCache.get(id);
  }
  const cachedRaw = rawMovieDetailCache.get(id);
  if (cachedRaw) {
    const rt = cachedRaw.runtime && cachedRaw.runtime > 0 ? Math.round(cachedRaw.runtime) : null;
    movieRuntimeCache.set(id, rt);
    return rt;
  }
  return undefined;
}

/**
 * Caches a movie's runtime in memory and schedules persistence to localStorage.
 */
export function cacheMovieRuntime(id: number, runtime: number | null): void {
  if (!Number.isFinite(id) || id <= 0) return;
  ensureStoredRuntimesLoaded();
  const normalized =
    typeof runtime === 'number' && Number.isFinite(runtime) && runtime > 0
      ? Math.round(runtime)
      : null;
  const existing = movieRuntimeCache.get(id);
  // Don't overwrite a known positive runtime with null
  if (existing && existing > 0 && normalized === null) return;
  if (existing === normalized && movieRuntimeCache.has(id)) return;
  movieRuntimeCache.set(id, normalized);
  schedulePersistRuntimes();
}

/**
 * Fetches and caches TMDB `runtime` (in minutes) via `/movie/{id}` for any movie IDs
 * not already present in the memory + localStorage cache.
 */
export async function fetchMovieRuntimesBatch(
  movieIds: number[],
  signal?: AbortSignal
): Promise<Map<number, number | null>> {
  ensureStoredRuntimesLoaded();

  const uniqueIds = Array.from(new Set(movieIds.filter((id) => id > 0)));
  const result = new Map<number, number | null>();
  const toFetch: number[] = [];

  for (const id of uniqueIds) {
    if (movieRuntimeCache.has(id)) {
      result.set(id, movieRuntimeCache.get(id) ?? null);
      continue;
    }
    const cachedRaw = rawMovieDetailCache.get(id);
    if (cachedRaw) {
      const rt =
        cachedRaw.runtime && cachedRaw.runtime > 0
          ? Math.round(cachedRaw.runtime)
          : null;
      movieRuntimeCache.set(id, rt);
      result.set(id, rt);
      continue;
    }
    toFetch.push(id);
  }

  if (toFetch.length > 0) {
    let didUpdate = false;
    await mapWithConcurrency(toFetch, 10, async (movieId) => {
      try {
        const raw = await tmdbFetch<TMDBMovieCollectionProbeRaw>(
          `/movie/${movieId}`,
          {},
          signal
        );
        const rt =
          typeof raw.runtime === 'number' && Number.isFinite(raw.runtime) && raw.runtime > 0
            ? Math.round(raw.runtime)
            : null;
        movieRuntimeCache.set(movieId, rt);
        result.set(movieId, rt);
        didUpdate = true;

        // Opportunistically cache collection ref too when available
        if (raw.belongs_to_collection && !movieCollectionRefCache.has(movieId)) {
          const ref: MovieCollectionRef = {
            id: raw.belongs_to_collection.id,
            name: raw.belongs_to_collection.name,
            posterPath: raw.belongs_to_collection.poster_path ?? null,
            backdropPath: raw.belongs_to_collection.backdrop_path ?? null,
          };
          movieCollectionRefCache.set(movieId, ref);
          movieCollectionIdCache.set(movieId, ref.id);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        result.set(movieId, null);
      }
    });

    if (didUpdate) {
      persistRuntimesNow();
    }
  }

  return result;
}

/**
 * Resolves TMDB `belongs_to_collection` metadata for a batch of saved movie IDs
 * (used to group saved movies into Franchise Cards in the "15th" folder).
 * Uses memory + localStorage caching so subsequent visits are instantaneous.
 */
export async function fetchMovieCollectionRefsBatch(
  movieIds: number[],
  signal?: AbortSignal
): Promise<Map<number, MovieCollectionRef | null>> {
  ensureStoredCollectionRefsLoaded();

  const uniqueIds = Array.from(new Set(movieIds.filter((id) => id > 0)));
  const result = new Map<number, MovieCollectionRef | null>();
  const toFetch: number[] = [];

  for (const id of uniqueIds) {
    if (movieCollectionRefCache.has(id)) {
      result.set(id, movieCollectionRefCache.get(id) ?? null);
      continue;
    }
    const cachedRaw = rawMovieDetailCache.get(id);
    if (cachedRaw) {
      const ref: MovieCollectionRef | null = cachedRaw.belongs_to_collection
        ? {
            id: cachedRaw.belongs_to_collection.id,
            name: cachedRaw.belongs_to_collection.name,
            posterPath: cachedRaw.belongs_to_collection.poster_path ?? null,
            backdropPath: cachedRaw.belongs_to_collection.backdrop_path ?? null,
          }
        : null;
      movieCollectionRefCache.set(id, ref);
      movieCollectionIdCache.set(id, ref?.id ?? null);
      result.set(id, ref);
      continue;
    }
    toFetch.push(id);
  }

  if (toFetch.length > 0) {
    let didUpdate = false;
    await mapWithConcurrency(toFetch, 10, async (movieId) => {
      try {
        const raw = await tmdbFetch<TMDBMovieCollectionProbeRaw>(
          `/movie/${movieId}`,
          {},
          signal
        );
        const ref: MovieCollectionRef | null = raw.belongs_to_collection
          ? {
              id: raw.belongs_to_collection.id,
              name: raw.belongs_to_collection.name,
              posterPath: raw.belongs_to_collection.poster_path ?? null,
              backdropPath: raw.belongs_to_collection.backdrop_path ?? null,
            }
          : null;
        movieCollectionRefCache.set(movieId, ref);
        movieCollectionIdCache.set(movieId, ref?.id ?? null);
        result.set(movieId, ref);
        didUpdate = true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        result.set(movieId, null);
      }
    });

    if (didUpdate) {
      persistCollectionRefsToStorage();
    }
  }

  return result;
}

async function probeMovieBelongsToCollection(
  movieId: number,
  signal?: AbortSignal
): Promise<number | null> {
  ensureStoredCollectionRefsLoaded();
  if (movieCollectionIdCache.has(movieId)) {
    return movieCollectionIdCache.get(movieId) ?? null;
  }
  const cachedRaw = rawMovieDetailCache.get(movieId);
  if (cachedRaw) {
    const colId = cachedRaw.belongs_to_collection?.id ?? null;
    movieCollectionIdCache.set(movieId, colId);
    return colId;
  }

  try {
    const raw = await tmdbFetch<TMDBMovieCollectionProbeRaw>(
      `/movie/${movieId}`,
      {},
      signal
    );
    const ref: MovieCollectionRef | null = raw.belongs_to_collection
      ? {
          id: raw.belongs_to_collection.id,
          name: raw.belongs_to_collection.name,
          posterPath: raw.belongs_to_collection.poster_path ?? null,
          backdropPath: raw.belongs_to_collection.backdrop_path ?? null,
        }
      : null;
    movieCollectionRefCache.set(movieId, ref);
    movieCollectionIdCache.set(movieId, ref?.id ?? null);
    return ref?.id ?? null;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

/**
 * Automatic Dynamic Collection Discovery:
 * - Fetches pages 1–5 of `/movie/popular?region=US` and `/movie/top_rated?region=US`
 * - Inspects `belongs_to_collection` on the top movies returned (reusing caches)
 * - Deduplicates discovered collection IDs and caches them for 12 hours
 */
export async function discoverDynamicMovieCollectionIds(
  signal?: AbortSignal
): Promise<number[]> {
  const cached = loadCachedDiscoveredCollectionIds();
  if (cached) return cached;

  if (discoveryInFlightPromise) {
    return discoveryInFlightPromise;
  }

  const runDiscovery = async (): Promise<number[]> => {
    const pages = [1, 2, 3, 4, 5];
    const [popularPages, topRatedPages] = await Promise.all([
      Promise.all(
        pages.map((p) =>
          tmdbFetch<TMDBMovieListResponse>(
            '/movie/popular',
            { page: p },
            signal
          ).catch(() => ({
            page: p,
            total_pages: 0,
            total_results: 0,
            results: [],
          }))
        )
      ),
      Promise.all(
        pages.map((p) =>
          tmdbFetch<TMDBMovieListResponse>(
            '/movie/top_rated',
            { page: p },
            signal
          ).catch(() => ({
            page: p,
            total_pages: 0,
            total_results: 0,
            results: [],
          }))
        )
      ),
    ]);

    const popularMovies = popularPages.flatMap((res) => res.results ?? []);
    const topRatedMovies = topRatedPages.flatMap((res) => res.results ?? []);

    // Interleave popular & top-rated US movies so franchises across all eras & genres are discovered
    const seenMovieIds = new Set<number>();
    const candidateMovieIds: number[] = [];
    const maxLen = Math.max(popularMovies.length, topRatedMovies.length);

    for (let i = 0; i < maxLen; i++) {
      const pop = popularMovies[i];
      if (pop && !seenMovieIds.has(pop.id)) {
        seenMovieIds.add(pop.id);
        candidateMovieIds.push(pop.id);
      }
      const top = topRatedMovies[i];
      if (top && !seenMovieIds.has(top.id)) {
        seenMovieIds.add(top.id);
        candidateMovieIds.push(top.id);
      }
    }

    // Inspect top 100 unique popular/top-rated US movies in parallel batches
    const moviesToProbe = candidateMovieIds.slice(0, 100);
    const probedCollectionIds = await mapWithConcurrency(
      moviesToProbe,
      12,
      (movieId) => probeMovieBelongsToCollection(movieId, signal)
    );

    const curatedSet = new Set<number>(CURATED_MOVIE_COLLECTION_IDS);
    const discoveredSet = new Set<number>();
    const discoveredOrdered: number[] = [];

    for (const colId of probedCollectionIds) {
      if (colId !== null && !curatedSet.has(colId) && !discoveredSet.has(colId)) {
        discoveredSet.add(colId);
        discoveredOrdered.push(colId);
      }
    }

    saveCachedDiscoveredCollectionIds(discoveredOrdered);
    return discoveredOrdered;
  };

  discoveryInFlightPromise = runDiscovery().finally(() => {
    discoveryInFlightPromise = null;
  });

  return discoveryInFlightPromise;
}

async function getMergedCandidateCollectionIds(
  signal?: AbortSignal
): Promise<number[]> {
  let dynamicIds: number[] = [];
  try {
    dynamicIds = await discoverDynamicMovieCollectionIds(signal);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    dynamicIds = [];
  }

  const seen = new Set<number>();
  const merged: number[] = [];
  for (const id of [
    ...CURATED_MOVIE_COLLECTION_IDS,
    ...dynamicIds,
    ...Array.from(opportunisticCollectionIds),
  ]) {
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }
  return merged;
}

function mapCollectionPartToBaseMovie(part: TMDBMovieSummary): EnrichedMovie {
  const rawDate =
    part.release_date && part.release_date.length >= 10
      ? part.release_date.slice(0, 10)
      : '';
  const year = rawDate ? rawDate.slice(0, 4) : 'TBA';
  const genreIds = Array.isArray(part.genre_ids) ? part.genre_ids : [];
  const genreCatalog = cachedMovieGenres ?? FALLBACK_GENRES;
  const genreMap = new Map(genreCatalog.map((g) => [g.id, g]));

  return {
    id: part.id,
    itemKey: makeItemKey(part.id),
    title: part.title,
    overview: part.overview || '',
    posterPath: part.poster_path ?? null,
    backdropPath: part.backdrop_path ?? null,
    usReleaseDate: rawDate,
    usReleaseYear: year,
    usReleaseTypeLabel: rawDate ? 'US Release' : 'US Release TBA',
    voteAverage: part.vote_average ?? 0,
    voteCount: part.vote_count ?? 0,
    popularity: part.popularity ?? 0,
    scorePercent:
      (part.vote_count ?? 0) > 0 ? Math.round((part.vote_average ?? 0) * 10) : null,
    genreIds,
    genres: genreIds
      .map((gid) => genreMap.get(gid))
      .filter((g): g is Genre => Boolean(g)),
    runtime: null,
    tagline: '',
    mpaRating: null,
    watchProviders: watchProvidersCache.get(part.id) ?? {
      stream: [],
      rent: [],
      buy: [],
    },
  };
}

function sortCollectionMoviesChronologically(
  movies: EnrichedMovie[]
): EnrichedMovie[] {
  return [...movies].sort((a, b) => {
    if (!a.usReleaseDate && !b.usReleaseDate) return 0;
    if (!a.usReleaseDate) return 1;
    if (!b.usReleaseDate) return -1;
    return a.usReleaseDate.localeCompare(b.usReleaseDate);
  });
}

function extractCollectionGenreIds(movies: EnrichedMovie[]): number[] {
  const counts = new Map<number, number>();
  for (const m of movies) {
    for (const gid of m.genreIds) {
      counts.set(gid, (counts.get(gid) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([gid]) => gid);
}

/**
 * Fast TMDB Movie Collection summary fetch (`/collection/{collection_id}`):
 * - Single HTTP request per franchise (no N+1 per-part calls during grid browsing)
 * - Strictly enforces `parts.length >= 3`
 * - Sorts movies chronologically and extracts collection-level `genreIds`
 */
export async function fetchMovieCollectionSummaryById(
  collectionId: number,
  signal?: AbortSignal
): Promise<MovieCollection | null> {
  if (collectionEnrichedCache.has(collectionId)) {
    return collectionEnrichedCache.get(collectionId) ?? null;
  }
  if (collectionSummaryCache.has(collectionId)) {
    return collectionSummaryCache.get(collectionId) ?? null;
  }

  try {
    const raw = await tmdbFetch<TMDBCollectionDetailRaw>(
      `/collection/${collectionId}`,
      {},
      signal
    );

    const parts = Array.isArray(raw.parts) ? raw.parts : [];
    // Strict 3+ movies filter
    if (parts.length < 3) {
      collectionSummaryCache.set(collectionId, null);
      return null;
    }

    const collectionRef: MovieCollectionRef = {
      id: raw.id,
      name: raw.name,
      posterPath: raw.poster_path ?? null,
      backdropPath: raw.backdrop_path ?? null,
    };

    const seenIds = new Set<number>();
    const baseMovies: EnrichedMovie[] = [];

    for (const part of parts) {
      if (!part || !part.id || seenIds.has(part.id)) continue;
      seenIds.add(part.id);

      // Reuse already-enriched US details if this movie is already in rawMovieDetailCache
      const cachedRaw = rawMovieDetailCache.get(part.id);
      if (cachedRaw) {
        const built = buildMovieDetailsFromRaw(cachedRaw, { allowTBA: true });
        if (built) {
          baseMovies.push({
            ...built,
            belongsToCollection: built.belongsToCollection ?? collectionRef,
          });
          continue;
        }
      }
      const cachedRt = getCachedMovieRuntime(part.id);
      baseMovies.push({
        ...mapCollectionPartToBaseMovie(part),
        runtime: cachedRt ?? null,
        belongsToCollection: collectionRef,
      });
    }

    if (baseMovies.length < 3) {
      collectionSummaryCache.set(collectionId, null);
      return null;
    }

    const sortedMovies = sortCollectionMoviesChronologically(baseMovies);
    const collection: MovieCollection = {
      id: raw.id,
      name: raw.name,
      overview: raw.overview || '',
      posterPath: raw.poster_path,
      backdropPath: raw.backdrop_path,
      totalPartsCount: sortedMovies.length,
      genreIds: extractCollectionGenreIds(sortedMovies),
      isEnriched: false,
      movies: sortedMovies,
    };

    collectionSummaryCache.set(collectionId, collection);
    return collection;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

/**
 * Enriches every movie in a MovieCollection with full US theatrical release dates
 * (`release_dates` where `iso_3166_1 === 'US'` & `type === 3`), US MPA content ratings,
 * and US streaming/rental/purchase providers. Called automatically when opening a series,
 * saving a whole series to a folder, or filtering by US provider / MPAA rating.
 */
export async function enrichMovieCollection(
  collection: MovieCollection,
  signal?: AbortSignal
): Promise<MovieCollection> {
  if (collection.isEnriched) return collection;
  const cached = collectionEnrichedCache.get(collection.id);
  if (cached) return cached;

  const collectionRef: MovieCollectionRef = {
    id: collection.id,
    name: collection.name,
    posterPath: collection.posterPath ?? null,
    backdropPath: collection.backdropPath ?? null,
  };

  const enrichedParts = await mapWithConcurrency(collection.movies, 6, async (movie) => {
    const detailed = await fetchEnrichedMovieById(movie.id, signal, {
      allowTBA: true,
    });
    const resolved = detailed ?? movie;
    return {
      ...resolved,
      belongsToCollection: resolved.belongsToCollection ?? collectionRef,
    };
  });

  const sortedMovies = sortCollectionMoviesChronologically(enrichedParts);
  const enriched: MovieCollection = {
    ...collection,
    totalPartsCount: sortedMovies.length,
    genreIds: extractCollectionGenreIds(sortedMovies),
    isEnriched: true,
    movies: sortedMovies,
  };

  collectionEnrichedCache.set(collection.id, enriched);
  collectionSummaryCache.set(collection.id, enriched);
  return enriched;
}

/**
 * Legacy helper retained for direct full collection fetches by ID.
 */
export async function fetchMovieCollectionById(
  collectionId: number,
  signal?: AbortSignal
): Promise<MovieCollection | null> {
  const summary = await fetchMovieCollectionSummaryById(collectionId, signal);
  if (!summary) return null;
  return enrichMovieCollection(summary, signal);
}

function matchesCollectionSummaryFilters(
  collection: MovieCollection,
  filters: FilterState
): boolean {
  if (
    filters.genreId !== null &&
    !collection.genreIds.includes(filters.genreId)
  ) {
    return false;
  }
  if (filters.year !== null && filters.month !== null) {
    if (
      !collection.movies.some(
        (m) =>
          m.usReleaseYear === filters.year &&
          extractMonthMM(m.usReleaseDate) === filters.month
      )
    ) {
      return false;
    }
  } else {
    if (
      filters.year !== null &&
      !collection.movies.some((m) => m.usReleaseYear === filters.year)
    ) {
      return false;
    }
    if (
      filters.month !== null &&
      !collection.movies.some(
        (m) => extractMonthMM(m.usReleaseDate) === filters.month
      )
    ) {
      return false;
    }
  }
  return true;
}

function matchesCollectionEnrichedFilters(
  collection: MovieCollection,
  filters: FilterState,
  providersCatalog: CuratedStreamingProvider[]
): boolean {
  if (
    filters.contentRating !== null &&
    !collection.movies.some((m) => m.mpaRating === filters.contentRating)
  ) {
    return false;
  }

  if (filters.providerId !== null) {
    const selectedProvider = providersCatalog.find(
      (p) => p.id === filters.providerId
    );
    const validIds = new Set<number>(
      selectedProvider
        ? [selectedProvider.id, ...selectedProvider.aliasIds]
        : [filters.providerId]
    );
    const hasProvider = collection.movies.some((movie) =>
      movie.watchProviders.stream.some((wp) => validIds.has(wp.provider_id))
    );
    if (!hasProvider) return false;
  }

  return true;
}

/**
 * Movie Series & Trilogies query (strictly movies via `/search/collection` and `/collection/{id}`):
 * - Live Search: queries `/search/collection?query=...&region=US`, inspects all results on the page,
 *   and strictly keeps collections with 3+ movies.
 * - Default Browse: merges expanded curated 3+ movie franchises with dynamically discovered
 *   collections from `/movie/popular` and `/movie/top_rated` (pages 1–5).
 * - Genre / Year / Provider / MPAA filters scan across the full curated + discovered library
 *   while keeping every franchise's full movie lineup intact.
 */
export async function queryMovieCollections(options: {
  query: string;
  filters: FilterState;
  page: number;
  pageSize?: number;
  providersCatalog?: CuratedStreamingProvider[];
  signal?: AbortSignal;
}): Promise<MovieCollectionsPageResult> {
  const {
    query,
    filters,
    page,
    pageSize = 24,
    providersCatalog = CURATED_US_PROVIDERS,
    signal,
  } = options;

  const trimmedQuery = query.trim();
  const needsEnrichedFilter =
    filters.providerId !== null || filters.contentRating !== null;
  const needsSummaryFilter =
    filters.genreId !== null ||
    filters.year !== null ||
    filters.month !== null;
  const needsAnyFilter = needsSummaryFilter || needsEnrichedFilter;

  if (trimmedQuery.length > 0) {
    const searchRes = await tmdbFetch<TMDBCollectionSearchResponse>(
      '/search/collection',
      {
        query: trimmedQuery,
        page,
        include_adult: false,
      },
      signal
    );

    const searchIds = (searchRes.results ?? []).map((item) => item.id);
    const fetched = await mapWithConcurrency(searchIds, 10, (id) =>
      fetchMovieCollectionSummaryById(id, signal)
    );

    const seenColIds = new Set<number>();
    let validCollections = fetched.filter(
      (col): col is MovieCollection =>
        col !== null && col.movies.length >= 3 && !seenColIds.has(col.id) && (seenColIds.add(col.id), true)
    );

    if (needsSummaryFilter) {
      validCollections = validCollections.filter((col) =>
        matchesCollectionSummaryFilters(col, filters)
      );
    }

    if (needsEnrichedFilter && validCollections.length > 0) {
      const enrichedList = await mapWithConcurrency(validCollections, 4, (col) =>
        enrichMovieCollection(col, signal)
      );
      validCollections = enrichedList.filter((col) =>
        matchesCollectionEnrichedFilters(col, filters, providersCatalog)
      );
    }

    return {
      collections: validCollections,
      page,
      totalPages: Math.min(searchRes.total_pages, 20),
      totalCollections: searchRes.total_results,
    };
  }

  // Default Browse: Curated expanded list + dynamically discovered popular/top_rated collections
  const candidateIds = await getMergedCandidateCollectionIds(signal);

  if (!needsAnyFilter) {
    const totalPages = Math.max(1, Math.ceil(candidateIds.length / pageSize));
    const start = (page - 1) * pageSize;
    const sliceIds = candidateIds.slice(start, start + pageSize);

    const fetched = await mapWithConcurrency(sliceIds, 12, (id) =>
      fetchMovieCollectionSummaryById(id, signal)
    );

    const seenColIds = new Set<number>();
    const validCollections = fetched.filter(
      (col): col is MovieCollection =>
        col !== null &&
        col.movies.length >= 3 &&
        !seenColIds.has(col.id) &&
        (seenColIds.add(col.id), true)
    );

    return {
      collections: validCollections,
      page,
      totalPages,
      totalCollections: candidateIds.length,
    };
  }

  // Filtered Browse (Genre, Year, Streaming Provider, or MPAA Rating):
  // Fetch fast summaries across the full curated + discovered pool (1 call per collection, cached)
  // so Genre filters like Romance, Horror, Comedy, Animation immediately show every matching franchise!
  const allSummaries = await mapWithConcurrency(candidateIds, 14, (id) =>
    fetchMovieCollectionSummaryById(id, signal)
  );

  const seenColIds = new Set<number>();
  let matchingSummaries = allSummaries.filter(
    (col): col is MovieCollection =>
      col !== null &&
      col.movies.length >= 3 &&
      !seenColIds.has(col.id) &&
      (seenColIds.add(col.id), true) &&
      matchesCollectionSummaryFilters(col, filters)
  );

  if (needsEnrichedFilter) {
    // Enrich matching candidates in manageable batches (cap per page pass to stay snappy)
    const batchWindow = 30;
    const startIdx = (page - 1) * batchWindow;
    const windowSlice = matchingSummaries.slice(startIdx, startIdx + batchWindow);
    const enrichedWindow = await mapWithConcurrency(windowSlice, 4, (col) =>
      enrichMovieCollection(col, signal)
    );
    const filteredEnriched = enrichedWindow.filter((col) =>
      matchesCollectionEnrichedFilters(col, filters, providersCatalog)
    );

    return {
      collections: filteredEnriched,
      page,
      totalPages: Math.max(1, Math.ceil(matchingSummaries.length / batchWindow)),
      totalCollections: matchingSummaries.length,
    };
  }

  const totalMatching = matchingSummaries.length;
  const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
  const start = (page - 1) * pageSize;
  const pagedCollections = matchingSummaries.slice(start, start + pageSize);

  return {
    collections: pagedCollections,
    page,
    totalPages,
    totalCollections: totalMatching,
  };
}

/**
 * Unified US-locked movie catalog query supporting:
 * - Discover (Popular in US, Top Rated)
 * - In Theaters (US cinemas right now)
 * - Coming Soon (Upcoming US theatrical & digital releases)
 * - Holidays (Christmas, Halloween, Thanksgiving, Valentine's, New Year's)
 */
function resolveDiscoverSortBy(
  sortField: SortField,
  sortDirection: SortDirection,
  fallback = 'popularity.desc'
): string {
  const dir = sortDirection === 'asc' ? 'asc' : 'desc';
  if (sortField === 'release_date') return `primary_release_date.${dir}`;
  if (sortField === 'rating') return `vote_average.${dir}`;
  if (sortField === 'popularity') return `popularity.${dir}`;
  return fallback;
}

export async function queryUSCatalog(options: {
  section: Exclude<AppSectionId, 'folders' | 'series' | 'calendar' | 'kellys_shows'>;
  browseTab: BrowseTabId;
  holidayCategory: HolidayCategoryId;
  query: string;
  filters: FilterState;
  sortField?: SortField;
  sortDirection?: SortDirection;
  page: number;
  providersCatalog?: CuratedStreamingProvider[];
  signal?: AbortSignal;
}): Promise<MoviePageResult> {
  const {
    section,
    browseTab,
    holidayCategory,
    query,
    filters,
    sortField = 'popularity',
    sortDirection = 'desc',
    page,
    providersCatalog = CURATED_US_PROVIDERS,
    signal,
  } = options;

  const trimmedQuery = query.trim();
  const filtering = hasActiveFilters(filters);
  const customSorting =
    sortField !== 'popularity' || sortDirection !== 'desc';
  const hasExactYearMonth = filters.year !== null && filters.month !== null;
  const hasMonthAllYears = filters.month !== null && filters.year === null;

  let rawMovies: TMDBMovieListResponse;
  let usedDiscoverEndpoint = false;
  const today = new Date();

  const applyServerDiscoverFilters = (
    params: Record<string, string | number | boolean | undefined>
  ) => {
    params.region = US_REGION;
    params.watch_region = US_REGION;
    if (filters.genreId !== null) {
      params.with_genres = filters.genreId;
    }
    if (filters.providerId !== null) {
      params.with_watch_providers = resolveProviderIdsParam(
        filters.providerId,
        providersCatalog
      );
      params.with_watch_monetization_types = 'flatrate|free|ads';
    }
    if (filters.contentRating !== null) {
      params.certification_country = US_REGION;
      params.certification = filters.contentRating;
    }
    if (filters.year !== null && filters.month !== null) {
      const yearNum = Number(filters.year);
      const monthNum = Number(filters.month);
      if (
        Number.isFinite(yearNum) &&
        Number.isFinite(monthNum) &&
        monthNum >= 1 &&
        monthNum <= 12
      ) {
        const lastDay = String(getLastDayOfMonth(yearNum, monthNum)).padStart(
          2,
          '0'
        );
        params['primary_release_date.gte'] = `${filters.year}-${filters.month}-01`;
        params['primary_release_date.lte'] = `${filters.year}-${filters.month}-${lastDay}`;
      }
    } else if (filters.year !== null) {
      params.primary_release_year = filters.year;
    }
  };

  if (trimmedQuery.length > 0) {
    rawMovies = await tmdbFetch<TMDBMovieListResponse>(
      '/search/movie',
      {
        query: trimmedQuery,
        page,
        include_adult: false,
        primary_release_year: filters.year || undefined,
      },
      signal
    );
  } else if (section === 'holidays') {
    usedDiscoverEndpoint = true;
    const holidayDef =
      HOLIDAY_CATEGORIES.find((h) => h.id === holidayCategory) ??
      HOLIDAY_CATEGORIES[0];

    const holidayParams: Record<string, string | number | boolean | undefined> =
      {
        page,
        include_adult: false,
        include_video: false,
        sort_by: resolveDiscoverSortBy(
          sortField,
          sortDirection,
          'popularity.desc'
        ),
        with_keywords: holidayDef.keywordIds,
        // Relax vote_count floor when narrowing by genre, streaming service, year, month, or MPAA rating
        'vote_count.gte':
          sortField === 'rating' ? (filtering ? 20 : 100) : filtering ? undefined : 25,
      };

    applyServerDiscoverFilters(holidayParams);

    rawMovies = await tmdbFetch<TMDBMovieListResponse>(
      '/discover/movie',
      holidayParams,
      signal
    );
  } else if (section === 'in_theaters') {
    if (!filtering && !customSorting) {
      rawMovies = await tmdbFetch<TMDBMovieListResponse>(
        '/movie/now_playing',
        { page },
        signal
      );
    } else {
      usedDiscoverEndpoint = true;
      const windowStart = addDays(
        today,
        filters.providerId !== null ? -90 : -45
      );
      const selectedYearNum = filters.year ? Number(filters.year) : null;
      const yearFitsWindow =
        selectedYearNum === null ||
        selectedYearNum === today.getFullYear() ||
        selectedYearNum === windowStart.getFullYear();
      const monthFitsWindow =
        filters.month === null ||
        doesMonthOverlapRange(filters.month, windowStart, today);

      const theaterParams: Record<
        string,
        string | number | boolean | undefined
      > = {
        page,
        include_adult: false,
        include_video: false,
        sort_by: resolveDiscoverSortBy(
          sortField,
          sortDirection,
          'popularity.desc'
        ),
      };

      // Keep theatrical release type unless filtering by a streaming provider (many recent theater/PVOD titles stream via digital)
      if (filters.providerId === null) {
        theaterParams.with_release_type = '2|3';
      }

      // Only apply the rolling theater window when it does not conflict with an explicit Year or Month filter
      if (!hasExactYearMonth && yearFitsWindow && monthFitsWindow) {
        theaterParams['release_date.gte'] = formatDateISO(windowStart);
        theaterParams['release_date.lte'] = formatDateISO(today);
      }

      applyServerDiscoverFilters(theaterParams);

      rawMovies = await tmdbFetch<TMDBMovieListResponse>(
        '/discover/movie',
        theaterParams,
        signal
      );
    }
  } else if (section === 'coming_soon') {
    if (!filtering && !customSorting) {
      rawMovies = await tmdbFetch<TMDBMovieListResponse>(
        '/movie/upcoming',
        { page },
        signal
      );
    } else {
      usedDiscoverEndpoint = true;
      const windowStart = addDays(today, 1);
      const windowEnd = addDays(today, 180);
      const selectedYearNum = filters.year ? Number(filters.year) : null;
      const yearFitsWindow =
        selectedYearNum === null ||
        (selectedYearNum >= windowStart.getFullYear() &&
          selectedYearNum <= windowEnd.getFullYear());
      const monthFitsWindow =
        filters.month === null ||
        doesMonthOverlapRange(filters.month, windowStart, windowEnd);

      const upcomingParams: Record<
        string,
        string | number | boolean | undefined
      > = {
        page,
        include_adult: false,
        include_video: false,
        sort_by: resolveDiscoverSortBy(
          sortField,
          sortDirection,
          'popularity.desc'
        ),
      };

      // Keep theatrical release type unless filtering by a streaming provider (upcoming streaming originals)
      if (filters.providerId === null) {
        upcomingParams.with_release_type = '2|3';
      }

      // Only apply the 180-day upcoming window when it does not conflict with an explicit Year or Month filter
      if (!hasExactYearMonth) {
        if (yearFitsWindow && monthFitsWindow) {
          upcomingParams['release_date.gte'] = formatDateISO(windowStart);
          upcomingParams['release_date.lte'] = formatDateISO(windowEnd);
        } else if (
          selectedYearNum === null ||
          selectedYearNum >= today.getFullYear()
        ) {
          upcomingParams['release_date.gte'] = formatDateISO(windowStart);
        }
      }

      applyServerDiscoverFilters(upcomingParams);

      rawMovies = await tmdbFetch<TMDBMovieListResponse>(
        '/discover/movie',
        upcomingParams,
        signal
      );
    }
  } else {
    if (!filtering && !customSorting) {
      const endpointMap: Record<BrowseTabId, string> = {
        popular: '/movie/popular',
        now_playing: '/movie/now_playing',
        upcoming: '/movie/upcoming',
        top_rated: '/movie/top_rated',
      };
      rawMovies = await tmdbFetch<TMDBMovieListResponse>(
        endpointMap[browseTab],
        { page },
        signal
      );
    } else {
      usedDiscoverEndpoint = true;
      const discoverParams: Record<
        string,
        string | number | boolean | undefined
      > = {
        page,
        include_adult: false,
        include_video: false,
      };

      if (sortField === 'rating' || browseTab === 'top_rated') {
        discoverParams.sort_by = resolveDiscoverSortBy(
          sortField === 'popularity' && browseTab === 'top_rated'
            ? 'rating'
            : sortField,
          sortDirection,
          'vote_average.desc'
        );
        discoverParams['vote_count.gte'] = filtering ? 50 : 300;
      } else {
        discoverParams.sort_by = resolveDiscoverSortBy(
          sortField,
          sortDirection,
          'popularity.desc'
        );
      }

      applyServerDiscoverFilters(discoverParams);

      rawMovies = await tmdbFetch<TMDBMovieListResponse>(
        '/discover/movie',
        discoverParams,
        signal
      );
    }
  }

  const rawList = rawMovies.results ?? [];
  const rawReleaseYearById = new Map<number, string>();
  const rawReleaseMonthById = new Map<number, string>();
  for (const item of rawList) {
    if (item.release_date && item.release_date.length >= 4) {
      rawReleaseYearById.set(item.id, item.release_date.slice(0, 4));
    }
    const mm = extractMonthMM(item.release_date);
    if (mm) {
      rawReleaseMonthById.set(item.id, mm);
    }
  }

  // When filtering by Month across All Years (or search + month), pre-filter by TMDB's regional
  // release_date month before fetching per-movie details so multi-page parallel scanning stays fast.
  const candidatesToEnrich =
    hasMonthAllYears && filters.month !== null
      ? rawList.filter((item) => extractMonthMM(item.release_date) === filters.month)
      : rawList;

  const enrichedOrNull = await mapWithConcurrency(
    candidatesToEnrich,
    8,
    (item) =>
      fetchEnrichedMovieById(item.id, signal, {
        allowTBA: section === 'coming_soon',
        allowDiscoverFallback: usedDiscoverEndpoint,
        preferredCertification: filters.contentRating,
      })
  );

  let usMovies: EnrichedMovie[] = enrichedOrNull.filter(
    (movie): movie is MovieDetails => movie !== null
  );

  const seen = new Set<string>();
  usMovies = usMovies.filter((m) => {
    if (seen.has(m.itemKey)) return false;
    seen.add(m.itemKey);
    return true;
  });

  if (trimmedQuery.length > 0 && filtering) {
    usMovies = usMovies.filter((m) =>
      matchesClientFilters(m, filters, providersCatalog)
    );
  } else if (usedDiscoverEndpoint) {
    // TMDB /discover/movie already applied with_genres, with_watch_providers,
    // primary_release_year / primary_release_date.gte+lte, and certification_country=US&certification server-side.
    // Keep all valid US matches without falsely dropping global-vs-US date boundary titles.
    if (filters.contentRating !== null) {
      usMovies = usMovies
        .filter(
          (m) => m.mpaRating === null || m.mpaRating === filters.contentRating
        )
        .map((m) =>
          m.mpaRating === null
            ? { ...m, mpaRating: filters.contentRating }
            : m
        );
    }
    if (filters.year !== null) {
      usMovies = usMovies.filter(
        (m) =>
          m.usReleaseYear === filters.year ||
          rawReleaseYearById.get(m.id) === filters.year
      );
    }
    if (filters.month !== null) {
      usMovies = usMovies.filter(
        (m) =>
          extractMonthMM(m.usReleaseDate) === filters.month ||
          rawReleaseMonthById.get(m.id) === filters.month
      );
    }
  }

  return {
    movies: usMovies,
    rawCount: rawList.length,
    page: rawMovies.page,
    totalPages: Math.min(rawMovies.total_pages, 500),
    totalResults: rawMovies.total_results,
  };
}

export function formatUSDate(isoDate?: string | null): string {
  if (!isoDate) return 'TBA';
  const trimmed = isoDate.trim();
  if (!trimmed || trimmed.toUpperCase() === 'TBA') return 'TBA';

  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return /^\d{4}$/.test(trimmed) ? trimmed : 'TBA';
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return 'TBA';

  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return 'TBA';

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRuntime(minutes: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
