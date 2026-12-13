import type {
  BrowseTabDefinition,
  CuratedStreamingProvider,
  FolderAccent,
  Genre,
  HolidayCategoryDefinition,
  MPARating,
  NavSectionDefinition,
  RuntimeFilterId,
} from '../types/movie';

export const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

// Strict US region lock parameters applied to every TMDB v3 request
export const US_REGION = 'US';
export const US_LANGUAGE = 'en-US';

export const TMDB_API_KEY: string =
  import.meta.env.VITE_TMDB_API_KEY || '4477f90a830c1baacc9d88f77888e3ae';

// Active default Google Apps Script Web App URL for two-way Google Sheets sync
export const DEFAULT_SHEETS_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbxQY-klNXoq1763o09UrhHv4wu0yQM7EKfqm_FVc3e5hYp7fSeqZ4Vv6BYaLWa4RnJ6mQ/exec';

// Active default Google Apps Script Web App URL for Kelly's TVmaze Tracker sync
export const DEFAULT_TVMAZE_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbxrP3Ue0Zk1LB51Gx2FGPVjcjB5WIKt6JvsrZ2gBmFUrXj3x_b-0pEirsSbyi62XGff8Q/exec';

export const CORE_FOLDER_DEFINITIONS: Array<{
  id: string;
  name: string;
  accent: FolderAccent;
}> = [
  { id: 'want', name: 'Want', accent: 'cyan' },
  { id: 'new', name: 'New', accent: 'indigo' },
  { id: 'watched', name: 'Watched', accent: 'emerald' },
  { id: '15th', name: '15th', accent: 'amber' },
  { id: 'holidays', name: 'Holidays', accent: 'rose' },
];

export const HOLIDAY_TAG_OPTIONS: string[] = [
  'Christmas',
  'Halloween',
  'Thanksgiving',
  "Valentine's Day",
  "New Year's",
  "St. Patrick's Day",
  'Easter',
  '4th of July',
  'Winter',
];

/**
 * Curated seed list of popular TMDB Movie Collections across all genres
 * (Romance/YA, Comedy, Horror, Animated/Family, Fantasy, Sci-Fi, Action/Adventure)
 * interleaved near the top for balanced multi-genre discovery, strictly verified for 3+ movies.
 * Automatically augmented at runtime with dynamically discovered collections from
 * TMDB /movie/popular and /movie/top_rated (pages 1-5).
 */
export const CURATED_MOVIE_COLLECTION_IDS: number[] = [
  // Core iconic & newly requested multi-genre highlights
  119, // The Lord of the Rings Collection
  1241, // Harry Potter Collection
  33514, // The Twilight Collection
  344830, // Fifty Shades Collection
  10, // Star Wars Collection
  404609, // John Wick Collection
  10194, // Toy Story Collection
  86119, // The Hangover Collection
  306008, // Pitch Perfect Collection
  283579, // The Divergent Collection
  295130, // The Maze Runner Collection
  702624, // After Collection
  391860, // Bridget Jones Collection
  131635, // The Hunger Games Collection
  228446, // Insidious Collection
  8864, // Final Destination Collection
  521226, // A Quiet Place Collection
  313086, // The Conjuring Collection
  8354, // Ice Age Collection
  87118, // Cars Collection
  185103, // Hotel Transylvania Collection
  167613, // Alvin and the Chipmunks Collection
  85943, // Night at the Museum Collection
  420, // The Chronicles of Narnia Collection
  14890, // Bad Boys Collection
  31562, // The Bourne Collection
  135483, // Taken Collection
  86055, // Men in Black Collection

  // Earlier curated franchises & additional cross-genre favorites
  230, // The Godfather Collection
  87359, // Mission: Impossible Collection
  2344, // The Matrix Collection
  328, // Jurassic Park Collection
  9485, // The Fast and the Furious Collection
  295, // Pirates of the Caribbean Collection
  86066, // Despicable Me Collection
  531241, // Spider-Man (MCU) Collection
  263, // The Dark Knight Collection
  84, // Indiana Jones Collection
  264, // Back to the Future Collection
  1575, // Rocky Collection
  748, // X-Men Collection
  8650, // Transformers Collection
  77816, // Kung Fu Panda Collection
  89137, // How to Train Your Dragon Collection
  2150, // Shrek Collection
  8091, // Alien Collection
  528, // The Terminator Collection
  2602, // Scream Collection
  656, // Saw Collection
  8945, // Mad Max Collection
  173710, // Planet of the Apes (Reboot) Collection
  86311, // The Avengers Collection
  121938, // The Hobbit Collection
  284433, // Guardians of the Galaxy Collection
  131292, // Iron Man Collection
  131295, // Captain America Collection
  131296, // Thor Collection
  448150, // Deadpool Collection
  645, // James Bond Collection
  1570, // Die Hard Collection
  304, // Ocean's Collection
  14740, // Madagascar Collection
  90863, // Rush Hour Collection
  2806, // American Pie Collection
  51509, // Meet the Parents Collection
  2980, // Ghostbusters Collection
  1733, // The Mummy Collection
  256322, // The Purge Collection
  41437, // Paranormal Activity Collection
  91361, // Halloween Collection
  9735, // Friday the 13th Collection
  8581, // A Nightmare on Elm Street Collection
  742919, // To All the Boys Collection
  123800, // The Before Collection
  316789, // Magic Mike Collection
];

/**
 * Curated Genre Filter dropdown options for the Movie Series toolbar.
 */
export const SERIES_GENRE_OPTIONS: Genre[] = [
  { id: 10749, name: 'Romance' },
  { id: 18, name: 'Drama' },
  { id: 28, name: 'Action' },
  { id: 12, name: 'Adventure' },
  { id: 35, name: 'Comedy' },
  { id: 27, name: 'Horror' },
  { id: 878, name: 'Sci-Fi' },
  { id: 14, name: 'Fantasy' },
  { id: 16, name: 'Animation' },
  { id: 53, name: 'Thriller' },
];

export const NAV_SECTIONS: NavSectionDefinition[] = [
  {
    id: 'discover',
    label: 'Discover',
    shortLabel: 'Discover',
    title: 'Discover US Movies',
    subtitle: 'Popular and top-rated United States theatrical and streaming releases',
  },
  {
    id: 'in_theaters',
    label: 'In Theaters',
    shortLabel: 'In Theaters',
    title: 'In US Theaters Now',
    subtitle: 'Movies currently playing across United States cinemas',
  },
  {
    id: 'coming_soon',
    label: 'Coming Soon',
    shortLabel: 'Coming Soon',
    title: 'Coming Soon to US',
    subtitle: 'Upcoming United States theatrical and digital premieres',
  },
  {
    id: 'holidays',
    label: 'Holidays',
    shortLabel: 'Holidays',
    title: 'US Holiday Movies',
    subtitle: 'Seasonal favorites for Christmas, Halloween, Thanksgiving, and more',
  },
  {
    id: 'series',
    label: 'Movie Series',
    shortLabel: 'Series',
    title: 'Movie Series & Trilogies',
    subtitle: 'Popular US movie franchises and collections with 3 or more films',
  },
  {
    id: 'calendar',
    label: 'Calendar',
    shortLabel: 'Calendar',
    title: 'Movie Marathon Calendar',
    subtitle: 'Schedule 3-movie marathons for Fridays, the 15th, US Holidays, and Birthdays',
  },
  {
    id: 'calendar_stats',
    label: 'Calendar Stats',
    shortLabel: 'Stats',
    title: 'Calendar Watch Stats',
    subtitle: 'Weekly, monthly, and yearly watch-time breakdowns across Movies, TV Shows, and Chicago Bears games',
  },
];

export const BROWSE_TABS: BrowseTabDefinition[] = [
  {
    id: 'newest',
    label: 'Newest US Releases',
    shortLabel: 'Newest',
    subtitle: 'Latest United States theatrical and streaming releases sorted newest first',
  },
  {
    id: 'popular',
    label: 'Popular in US',
    shortLabel: 'Popular',
    subtitle: 'Most popular theatrical and streaming releases in the United States',
  },
  {
    id: 'top_rated',
    label: 'Top Rated',
    shortLabel: 'Top Rated',
    subtitle: 'Highest-rated US releases on The Movie Database',
  },
];

export const HOLIDAY_CATEGORIES: HolidayCategoryDefinition[] = [
  {
    id: 'all',
    label: 'All Holidays',
    keywordIds: '207317|3335|4543|65',
    description: 'Christmas, Halloween, Thanksgiving, and festive seasonal US releases',
  },
  {
    id: 'christmas',
    label: 'Christmas & Winter',
    keywordIds: '207317|65',
    description: 'Christmas classics, holiday comedies, and winter family releases',
  },
  {
    id: 'halloween',
    label: 'Halloween',
    keywordIds: '3335',
    description: 'Halloween thrillers, horror staples, and spooky seasonal favorites',
  },
  {
    id: 'thanksgiving',
    label: 'Thanksgiving',
    keywordIds: '4543',
    description: 'Thanksgiving gatherings, comedies, and autumn holiday features',
  },
  {
    id: 'valentines',
    label: "Valentine's Day",
    keywordIds: '160404|9840',
    description: "Valentine's Day romances and date-night comedies",
  },
  {
    id: 'new_years',
    label: "New Year's",
    keywordIds: '613',
    description: "New Year's Eve celebrations and fresh-start stories",
  },
];

export const MPA_RATINGS: MPARating[] = ['G', 'PG', 'PG-13', 'R', 'NC-17'];

export const VALID_MPA_SET = new Set<string>(MPA_RATINGS);

export const MONTH_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '01', label: 'January (01)' },
  { value: '02', label: 'February (02)' },
  { value: '03', label: 'March (03)' },
  { value: '04', label: 'April (04)' },
  { value: '05', label: 'May (05)' },
  { value: '06', label: 'June (06)' },
  { value: '07', label: 'July (07)' },
  { value: '08', label: 'August (08)' },
  { value: '09', label: 'September (09)' },
  { value: '10', label: 'October (10)' },
  { value: '11', label: 'November (11)' },
  { value: '12', label: 'December (12)' },
];

export interface RuntimeFilterOption {
  value: RuntimeFilterId;
  label: string;
  gte?: number;
  lte?: number;
}

export const RUNTIME_FILTER_OPTIONS: RuntimeFilterOption[] = [
  {
    value: 'under_90',
    label: 'Under 90 mins (≤ 1h 30m)',
    lte: 90,
  },
  {
    value: 'under_120',
    label: 'Under 2 Hours (≤ 2h 0m)',
    lte: 120,
  },
  {
    value: '120_to_150',
    label: '2 to 2.5 Hours (2h – 2h 30m)',
    gte: 120,
    lte: 150,
  },
  {
    value: 'over_150',
    label: 'Over 2.5 Hours (> 2h 30m)',
    gte: 151,
  },
];

export function matchesRuntimeFilter(
  runtime: number | null | undefined,
  filter: RuntimeFilterId | null | undefined
): boolean {
  if (!filter) return true;
  if (typeof runtime !== 'number' || !Number.isFinite(runtime) || runtime <= 0) {
    return false;
  }
  switch (filter) {
    case 'under_90':
      return runtime <= 90;
    case 'under_120':
      return runtime <= 120;
    case '120_to_150':
      return runtime >= 120 && runtime <= 150;
    case 'over_150':
      return runtime > 150;
    default:
      return true;
  }
}

export const FOLDER_ACCENTS: Array<{
  id: FolderAccent;
  label: string;
  swatchClass: string;
  badgeClass: string;
}> = [
  {
    id: 'cyan',
    label: 'Cyan',
    swatchClass: 'bg-[#01B4E4]',
    badgeClass: 'text-[#7CE3FF] border-[#01B4E4]/40 bg-[#01B4E4]/10',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    swatchClass: 'bg-[#21D07A]',
    badgeClass: 'text-[#6EE7B7] border-[#21D07A]/40 bg-[#21D07A]/10',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatchClass: 'bg-amber-400',
    badgeClass: 'text-amber-300 border-amber-400/40 bg-amber-400/10',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatchClass: 'bg-rose-400',
    badgeClass: 'text-rose-300 border-rose-400/40 bg-rose-400/10',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    swatchClass: 'bg-indigo-400',
    badgeClass: 'text-indigo-300 border-indigo-400/40 bg-indigo-400/10',
  },
  {
    id: 'slate',
    label: 'Slate',
    swatchClass: 'bg-slate-400',
    badgeClass: 'text-slate-300 border-slate-400/40 bg-slate-400/10',
  },
];

export const CURATED_US_PROVIDERS: CuratedStreamingProvider[] = [
  {
    id: 8,
    aliasIds: [8, 1796],
    name: 'Netflix',
    shortName: 'Netflix',
    logoPath: '/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg',
  },
  {
    id: 9,
    aliasIds: [9, 119, 2100],
    name: 'Amazon Prime Video',
    shortName: 'Prime Video',
    logoPath: '/pvske1MyAoymrs5bguRfVqYiM9a.jpg',
  },
  {
    id: 15,
    aliasIds: [15],
    name: 'Hulu',
    shortName: 'Hulu',
    logoPath: '/bxBlRPEPpMVDc4jMhSrTf2339DW.jpg',
  },
  {
    id: 1899,
    aliasIds: [1899, 384, 1825],
    name: 'Max',
    shortName: 'Max',
    logoPath: '/jbe4gVSfRlbPTdESXhEKpornsfu.jpg',
  },
  {
    id: 337,
    aliasIds: [337],
    name: 'Disney+',
    shortName: 'Disney+',
    logoPath: '/97yvRBw1GzX7fXprcF80er19ot.jpg',
  },
  {
    id: 386,
    aliasIds: [386, 387],
    name: 'Peacock',
    shortName: 'Peacock',
    logoPath: '/2aGrp1xw3qhwCYvNGAJZPdjfeeX.jpg',
  },
  {
    id: 531,
    aliasIds: [531, 1853, 582],
    name: 'Paramount+',
    shortName: 'Paramount+',
    logoPath: '/h5DcR0J2EESLitnhR8xLG1QymTE.jpg',
  },
  {
    id: 350,
    aliasIds: [350],
    name: 'Apple TV+',
    shortName: 'Apple TV+',
    logoPath: '/2E03IAZsX4ZaUqM7tXlctEPMGWS.jpg',
  },
];

// Netflix (8), Prime Video (9), Disney+ (337), Hulu (15), Max (1899), Peacock (386), Paramount+ (531), Apple TV+ (350)
export const MAJOR_US_STREAMING_PROVIDER_IDS = '8|9|337|15|1899|386|531|350';

// Netflix (8, 1796) and Amazon Prime Video (9, 119, 2100) English-audio exception set
export const NETFLIX_PRIME_PROVIDER_IDS = new Set<number>([8, 1796, 9, 119, 2100]);

export const FALLBACK_GENRES: Genre[] = [
  { id: 28, name: 'Action' },
  { id: 12, name: 'Adventure' },
  { id: 16, name: 'Animation' },
  { id: 35, name: 'Comedy' },
  { id: 80, name: 'Crime' },
  { id: 99, name: 'Documentary' },
  { id: 18, name: 'Drama' },
  { id: 10751, name: 'Family' },
  { id: 14, name: 'Fantasy' },
  { id: 36, name: 'History' },
  { id: 27, name: 'Horror' },
  { id: 10402, name: 'Music' },
  { id: 9648, name: 'Mystery' },
  { id: 10749, name: 'Romance' },
  { id: 878, name: 'Sci-Fi' },
  { id: 53, name: 'Thriller' },
  { id: 10752, name: 'War' },
  { id: 37, name: 'Western' },
];

export function getPosterUrl(
  path: string | null | undefined,
  size: 'w342' | 'w500' | 'w780' = 'w500'
): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getBackdropUrl(
  path: string | null | undefined,
  size: 'w780' | 'w1280' | 'original' = 'w1280'
): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getProviderLogoUrl(
  path: string | null | undefined,
  size: 'w45' | 'w92' | 'original' = 'w92'
): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getProfileUrl(
  path: string | null | undefined,
  size: 'w185' | 'h632' = 'w185'
): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}
