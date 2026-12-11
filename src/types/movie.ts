export type AppSectionId =
  | 'discover'
  | 'in_theaters'
  | 'coming_soon'
  | 'holidays'
  | 'series'
  | 'calendar'
  | 'folders'
  | 'kellys_shows';

export type BrowseTabId = 'popular' | 'now_playing' | 'upcoming' | 'top_rated';

export type HolidayCategoryId =
  | 'all'
  | 'christmas'
  | 'halloween'
  | 'thanksgiving'
  | 'valentines'
  | 'new_years';

export type MPARating = 'G' | 'PG' | 'PG-13' | 'R' | 'NC-17';

export interface Genre {
  id: number;
  name: string;
}

export interface WatchProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string;
  display_priority: number;
}

export interface CuratedStreamingProvider {
  id: number;
  aliasIds: number[];
  name: string;
  shortName: string;
  logoPath: string | null;
}

export interface USWatchProviders {
  link?: string;
  stream: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}

export interface FilterState {
  genreId: number | null;
  providerId: number | null;
  contentRating: MPARating | null;
  year: string | null;
  month: string | null;
  holidayTag: string | null;
}

export type SortField =
  | 'custom'
  | 'popularity'
  | 'release_date'
  | 'rating'
  | 'recent';

export type SortDirection = 'desc' | 'asc';

export type ViewMode = 'grid' | 'table';

export type BatchSize = 30 | 60 | 100;

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string | null;
}

export interface MovieTrailer {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
}

export interface TMDBMovieSummary {
  id: number;
  title: string;
  original_title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string;
  vote_average: number;
  vote_count: number;
  popularity: number;
  genre_ids: number[];
  adult: boolean;
}

export interface MovieCollectionRef {
  id: number;
  name: string;
  posterPath: string | null;
  backdropPath: string | null;
}

export interface EnrichedMovie {
  id: number;
  itemKey: string; // e.g. "movie:123"
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  usReleaseDate: string; // YYYY-MM-DD (US theatrical/digital release)
  usReleaseYear: string;
  usReleaseTypeLabel: string;
  voteAverage: number;
  voteCount: number;
  popularity?: number;
  scorePercent: number | null; // null when voteCount === 0
  genreIds: number[];
  genres: Genre[];
  runtime: number | null;
  tagline: string;
  mpaRating: MPARating | null;
  watchProviders: USWatchProviders;
  belongsToCollection?: MovieCollectionRef | null;
}

export interface MovieDetails extends EnrichedMovie {
  status: string;
  imdbId: string | null;
  homepage: string | null;
  originalLanguage: string;
  budget: number;
  revenue: number;
  cast: CastMember[];
  trailer: MovieTrailer | null;
}

export interface MoviePageResult {
  movies: EnrichedMovie[];
  rawCount: number;
  page: number;
  totalPages: number;
  totalResults: number;
}

/**
 * TMDB Movie Franchise / Collection strictly verified to contain 3+ movies.
 */
export interface MovieCollection {
  id: number;
  name: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  totalPartsCount: number;
  genreIds: number[]; // Unique union of genre IDs across movies in this collection
  isEnriched?: boolean; // True once individual parts have US theatrical release dates, MPAA ratings, and US watch providers
  movies: EnrichedMovie[]; // Chronologically sorted by release_date ascending
}

export interface MovieCollectionsPageResult {
  collections: MovieCollection[];
  page: number;
  totalPages: number;
  totalCollections: number;
}

export interface BrowseTabDefinition {
  id: BrowseTabId;
  label: string;
  shortLabel: string;
  subtitle: string;
}

export interface HolidayCategoryDefinition {
  id: HolidayCategoryId;
  label: string;
  keywordIds: string;
  description: string;
}

export interface NavSectionDefinition {
  id: Exclude<AppSectionId, 'folders' | 'kellys_shows'>;
  label: string;
  shortLabel: string;
  title: string;
  subtitle: string;
}

export type FolderAccent =
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'indigo'
  | 'slate';

export interface SavedFolderItem {
  itemKey: string;
  addedAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  pinned: boolean;
  sortOrder: number;
  watchedDate: string; // YYYY-MM-DD or ''
  holiday: string; // e.g. 'Christmas', 'Halloween', etc. or ''
  item: EnrichedMovie;
}

export interface WatchlistFolder {
  id: string;
  name: string;
  accent: FolderAccent;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
  items: SavedFolderItem[];
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

/**
 * Exact Google Sheets Web App payload record format preserving all 13 required fields.
 */
export interface SheetMovieRecord {
  id: number;
  title: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  release_date: string;
  vote_average: number;
  certification: string;
  runtime?: number | null;
  providers: WatchProvider[];
  folder: string;
  watchedDate: string;
  holiday: string;
  pinned: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface CalendarBirthday {
  id: string;
  name: string;
  month: number; // 1-12
  day: number; // 1-31
  createdAt: string;
}

export type BearsGameLocation = 'home' | 'away';

export type BearsGameSource = 'espn' | 'fallback' | 'custom';

export interface BearsGame {
  id: string;
  date: string; // YYYY-MM-DD (America/Chicago)
  opponent: string; // e.g. 'Dolphins', 'Bills', 'Packers', 'Lions', 'Vikings'
  location: BearsGameLocation; // 'home' => 'vs.', 'away' => '@'
  kickoffTime: string; // e.g. '12:00 PM', '7:20 PM', '3:25 PM', 'TBD'
  createdAt: string;
  source?: BearsGameSource;
  espnEventId?: string;
  seasonType?: 'reg' | 'post';
  deleted?: boolean;
}

export interface ScheduledMovieSlot {
  movieId: number;
  itemKey: string;
  title: string;
  posterPath: string | null;
  usReleaseDate: string;
  mpaRating: MPARating | null;
  voteAverage: number;
  runtime?: number | null;
  watched: boolean;
  watchedDate?: string;
  sourceFolderId?: string;
  movieSnapshot?: EnrichedMovie;
}

export type CalendarDayMode = 'movies' | 'shows';

export interface ScheduledShowSlot {
  slotId?: string;
  showId: number;
  name: string;
  imageMedium: string | null;
  network: string;
  status: string;
  season: number | null;
  episode: number | null;
  rating: number | null;
  watched?: boolean;
  watchedDate?: string;
}

export interface ScheduledDayPlan {
  date: string; // YYYY-MM-DD
  mode?: CalendarDayMode; // Optional override: 'movies' on a regular weekday or 'shows' for custom TV lineup
  slots: Array<ScheduledMovieSlot | null>; // Fixed 3 movie slots: [Movie 1, Movie 2, Movie 3]
  showSlots?: Array<ScheduledShowSlot | null>; // Fixed 3 TV show slots when customized on a non-movie day
  updatedAt: string;
}

export interface CalendarSyncState {
  scheduledDates: Record<string, ScheduledDayPlan>;
  birthdays: CalendarBirthday[];
  bearsGames: BearsGame[];
}

export interface SheetCalendarEventRecord {
  date: string; // YYYY-MM-DD
  mode?: CalendarDayMode;
  slots: Array<ScheduledMovieSlot | null>; // Fixed 3 movie slots: [Movie 1, Movie 2, Movie 3]
  showSlots?: Array<ScheduledShowSlot | null>; // Fixed 3 custom TV show slots
  updatedAt: string;
}

export interface SheetSyncPayload {
  movies: SheetMovieRecord[];
  calendarEvents: SheetCalendarEventRecord[];
  birthdays: CalendarBirthday[];
  bearsGames: BearsGame[];
  dismissedIds: number[];
}

export interface TvmazeShow {
  id: number;
  name: string;
  imageMedium: string | null;
  imageOriginal: string | null;
  isPinned: boolean;
  sortOrder: number | null;
  rating: number | null;
  network: string;
  premiered: string;
  status: string;
  genres: string[];
  season: number | null;
  episode: number | null;
  totalSeasons: number | null;
  totalEpisodes: number | null;
  nextAirDate: string | null;
  prevAirDate: string | null;
  nextEpisodeLabel: string | null;
  scheduleDays: string[];
  summary: string;
  url: string | null;
  trailerUrl: string | null;
  folder: string;
  viewers: string[];
}

export type KellysShow = TvmazeShow;

export type KellysShowSortOption =
  | 'tvmaze_order'
  | 'rating'
  | 'title'
  | 'premiere_date';

