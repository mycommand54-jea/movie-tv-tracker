import { DEFAULT_TVMAZE_WEB_APP_URL } from '../config/tmdb';
import type { KellysShow, TvmazeShow } from '../types/movie';

const TVMAZE_URL_STORAGE_KEY = 'reeltrack_tvmaze_webapp_url_v1';
const ACTIVE_SHOWS_STORAGE_KEY = 'reeltrack_tvmaze_active_shows_v1';
const KELLYS_SHOWS_STORAGE_KEY = 'reeltrack_kellys_shows_v1';
const KELLYS_LAST_SYNCED_STORAGE_KEY = 'reeltrack_kellys_shows_last_synced_v1';

/**
 * Safely strips HTML tags and decodes common HTML entities from TVmaze summary strings
 * so summaries render strictly as safe plain text.
 */
export function stripHtmlToPlainText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const withoutTags = trimmed
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');

  return withoutTags
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Validates that an external link uses an explicit http:// or https:// protocol.
 */
export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return null;
}

/**
 * Extracts a YouTube embed URL if `trailerUrl` points to a YouTube watch/short/embed link.
 */
export function getYouTubeEmbedUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.slice(1).split('/')[0] || null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || null;
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || null;
      }
    }
    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return `https://www.youtube.com/embed/${videoId}?rel=0`;
    }
  } catch {
    return null;
  }
  return null;
}

function parseNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function parsePositiveInt(val: unknown): number | null {
  const num = parseNullableNumber(val);
  if (num === null) return null;
  const intVal = Math.trunc(num);
  return intVal > 0 ? intVal : null;
}

function parseBoolean(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    return lower === 'true' || lower === '1' || lower === 'yes';
  }
  return false;
}

function parseRating(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Number(raw.toFixed(1));
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) return Number(num.toFixed(1));
  }
  if (raw && typeof raw === 'object') {
    const avg = (raw as Record<string, unknown>).average;
    return parseRating(avg);
  }
  return null;
}

function parseNetworkName(rawShow: Record<string, unknown>): string {
  const network = rawShow.network;
  if (typeof network === 'string' && network.trim()) {
    return network.trim();
  }
  if (network && typeof network === 'object') {
    const name = (network as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  const webChannel = rawShow.webChannel;
  if (typeof webChannel === 'string' && webChannel.trim()) {
    return webChannel.trim();
  }
  if (webChannel && typeof webChannel === 'object') {
    const name = (webChannel as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  return '';
}

function parseImageUrl(
  rawShow: Record<string, unknown>,
  field: 'medium' | 'original'
): string | null {
  const flatKey = field === 'medium' ? 'imageMedium' : 'imageOriginal';
  const direct = sanitizeHttpUrl(rawShow[flatKey]);
  if (direct) return direct;

  if (rawShow.image && typeof rawShow.image === 'object') {
    const nested = sanitizeHttpUrl(
      (rawShow.image as Record<string, unknown>)[field]
    );
    if (nested) return nested;
  }
  return null;
}

function parseStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof val === 'string' && val.trim()) {
    const trimmed = val.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((item): item is string => typeof item === 'string')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      } catch {
        // Fall through
      }
    }
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function parseISODateString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const isoMatch = trimmed.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[0];
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

function parseAirDateInfo(raw: Record<string, unknown>): {
  nextAirDate: string | null;
  prevAirDate: string | null;
  nextEpisodeLabel: string | null;
  scheduleDays: string[];
} {
  const embedded =
    raw._embedded && typeof raw._embedded === 'object'
      ? (raw._embedded as Record<string, unknown>)
      : null;

  const nextEpObj =
    raw.nextEpisode && typeof raw.nextEpisode === 'object'
      ? (raw.nextEpisode as Record<string, unknown>)
      : raw.nextepisode && typeof raw.nextepisode === 'object'
        ? (raw.nextepisode as Record<string, unknown>)
        : embedded?.nextepisode && typeof embedded.nextepisode === 'object'
          ? (embedded.nextepisode as Record<string, unknown>)
          : null;

  const prevEpObj =
    raw.prevEpisode && typeof raw.prevEpisode === 'object'
      ? (raw.prevEpisode as Record<string, unknown>)
      : raw.previousEpisode && typeof raw.previousEpisode === 'object'
        ? (raw.previousEpisode as Record<string, unknown>)
        : raw.previousepisode && typeof raw.previousepisode === 'object'
          ? (raw.previousepisode as Record<string, unknown>)
          : embedded?.previousepisode &&
              typeof embedded.previousepisode === 'object'
            ? (embedded.previousepisode as Record<string, unknown>)
            : null;

  const nextAirDate =
    parseISODateString(raw.nextAirDate) ??
    parseISODateString(raw.nextEpisodeAirDate) ??
    parseISODateString(nextEpObj?.airdate) ??
    parseISODateString(nextEpObj?.airDate) ??
    parseISODateString(nextEpObj?.airstamp) ??
    (typeof raw.nextEpisode === 'string'
      ? parseISODateString(raw.nextEpisode)
      : null);

  const prevAirDate =
    parseISODateString(raw.prevAirDate) ??
    parseISODateString(raw.lastAirDate) ??
    parseISODateString(prevEpObj?.airdate) ??
    parseISODateString(prevEpObj?.airDate) ??
    parseISODateString(prevEpObj?.airstamp);

  let nextEpisodeLabel: string | null = null;
  if (typeof raw.nextEpisodeLabel === 'string' && raw.nextEpisodeLabel.trim()) {
    nextEpisodeLabel = raw.nextEpisodeLabel.trim();
  } else if (typeof raw.nextEpisode === 'string' && raw.nextEpisode.trim()) {
    nextEpisodeLabel = raw.nextEpisode.trim();
  } else if (nextEpObj) {
    const s = parsePositiveInt(nextEpObj.season);
    const e = parsePositiveInt(nextEpObj.number ?? nextEpObj.episode);
    const epName =
      typeof nextEpObj.name === 'string' && nextEpObj.name.trim()
        ? nextEpObj.name.trim()
        : '';
    if (s !== null && e !== null) {
      nextEpisodeLabel = epName ? `S${s} E${e} · ${epName}` : `S${s} E${e}`;
    } else if (epName) {
      nextEpisodeLabel = epName;
    }
  }

  let scheduleDays: string[] = [];
  if (Array.isArray(raw.scheduleDays)) {
    scheduleDays = parseStringArray(raw.scheduleDays);
  } else if (Array.isArray(raw.airDays)) {
    scheduleDays = parseStringArray(raw.airDays);
  } else if (raw.schedule && typeof raw.schedule === 'object') {
    scheduleDays = parseStringArray(
      (raw.schedule as Record<string, unknown>).days
    );
  }

  return {
    nextAirDate,
    prevAirDate,
    nextEpisodeLabel,
    scheduleDays,
  };
}

/**
 * Default sort for TVmaze shows:
 * 1. `isPinned` (`true` first)
 * 2. `sortOrder` ascending (`null` values last)
 * 3. `name` ascending
 */
export function sortKellysShowsDefault(shows: TvmazeShow[]): TvmazeShow[] {
  return [...shows].sort((a, b) => {
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    const aOrder = a.sortOrder;
    const bOrder = b.sortOrder;
    if (aOrder !== null && bOrder !== null && aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    if (aOrder !== null && bOrder === null) return -1;
    if (aOrder === null && bOrder !== null) return 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

/**
 * Checks whether an active TVmaze show belongs strictly to Kelly's Shows tab.
 */
export function isKellysShow(show: TvmazeShow): boolean {
  return (
    (Array.isArray(show.viewers) && show.viewers.includes('kellys')) ||
    (typeof show.folder === 'string' && show.folder.includes("Kelly's"))
  );
}

/**
 * Filters an active TVmaze show list down strictly to Kelly's shows.
 */
export function filterKellysShows(allActiveShows: TvmazeShow[]): KellysShow[] {
  return sortKellysShowsDefault(allActiveShows.filter(isKellysShow));
}

/**
 * Parses ALL active shows from a TVmaze Tracker payload (`{ shows: [...], ignoredIds: [...] }`):
 * - Excludes any show whose `id` is in `ignoredIds`
 * - Excludes any show whose `folder` is `"Stopped"` or `"Deleted"`
 * - Preserves `isPinned`, `sortOrder`, `nextAirDate`, `nextEpisode`, `scheduleDays`, etc.
 */
export function parseActiveShowsFromPayload(payload: unknown): TvmazeShow[] {
  let rawShows: unknown[] = [];
  let rawIgnored: unknown[] = [];

  if (Array.isArray(payload)) {
    rawShows = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.shows)) {
      rawShows = obj.shows;
    } else if (
      obj.data &&
      typeof obj.data === 'object' &&
      Array.isArray((obj.data as Record<string, unknown>).shows)
    ) {
      rawShows = (obj.data as Record<string, unknown>).shows as unknown[];
    }
    if (Array.isArray(obj.ignoredIds)) {
      rawIgnored = obj.ignoredIds;
    } else if (
      obj.data &&
      typeof obj.data === 'object' &&
      Array.isArray((obj.data as Record<string, unknown>).ignoredIds)
    ) {
      rawIgnored = (obj.data as Record<string, unknown>)
        .ignoredIds as unknown[];
    }
  }

  const ignoredSet = new Set<number>();
  for (const rawId of rawIgnored) {
    const num = Number(rawId);
    if (Number.isFinite(num) && num > 0) {
      ignoredSet.add(Math.trunc(num));
    }
  }

  const byId = new Map<number, TvmazeShow>();

  for (const item of rawShows) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;

    const id = parsePositiveInt(raw.id);
    if (id === null) continue;
    if (ignoredSet.has(id)) continue;

    const folder = typeof raw.folder === 'string' ? raw.folder.trim() : '';
    if (folder === 'Stopped' || folder === 'Deleted') continue;

    const viewersRaw = Array.isArray(raw.viewers)
      ? raw.viewers
      : parseStringArray(raw.viewers);

    const name =
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim()
        : typeof raw.title === 'string' && raw.title.trim()
          ? raw.title.trim()
          : '';
    if (!name) continue;

    const imageMedium =
      parseImageUrl(raw, 'medium') ?? parseImageUrl(raw, 'original');
    const imageOriginal = parseImageUrl(raw, 'original') ?? imageMedium;
    const airInfo = parseAirDateInfo(raw);

    const show: TvmazeShow = {
      id,
      name,
      imageMedium,
      imageOriginal,
      isPinned: parseBoolean(raw.isPinned),
      sortOrder: parseNullableNumber(raw.sortOrder),
      rating: parseRating(raw.rating),
      network: parseNetworkName(raw),
      premiered: typeof raw.premiered === 'string' ? raw.premiered.trim() : '',
      status: typeof raw.status === 'string' ? raw.status.trim() : '',
      genres: parseStringArray(raw.genres),
      season: parsePositiveInt(raw.season),
      episode: parsePositiveInt(raw.episode),
      totalSeasons: parsePositiveInt(raw.totalSeasons),
      totalEpisodes: parsePositiveInt(raw.totalEpisodes),
      nextAirDate: airInfo.nextAirDate,
      prevAirDate: airInfo.prevAirDate,
      nextEpisodeLabel: airInfo.nextEpisodeLabel,
      scheduleDays: airInfo.scheduleDays,
      summary: stripHtmlToPlainText(raw.summary),
      url: sanitizeHttpUrl(raw.url),
      trailerUrl: sanitizeHttpUrl(raw.trailerUrl),
      folder,
      viewers: viewersRaw.filter((v): v is string => typeof v === 'string'),
    };

    byId.set(id, show);
  }

  return sortKellysShowsDefault(Array.from(byId.values()));
}

/**
 * Parses a raw TVmaze Tracker payload and filters strictly to Kelly's active shows.
 */
export function parseKellysShowsFromPayload(payload: unknown): KellysShow[] {
  return filterKellysShows(parseActiveShowsFromPayload(payload));
}

export async function fetchTvmazeShowsFromWebApp(
  webAppUrl: string,
  signal?: AbortSignal
): Promise<{ allActiveShows: TvmazeShow[]; kellysShows: KellysShow[] }> {
  const trimmed = webAppUrl.trim() || DEFAULT_TVMAZE_WEB_APP_URL;
  const separator = trimmed.includes('?') ? '&' : '?';
  const cacheBustUrl = `${trimmed}${separator}_ts=${Date.now()}`;

  const response = await fetch(cacheBustUrl, {
    method: 'GET',
    redirect: 'follow',
    signal,
  });

  if (!response.ok) {
    throw new Error(`TVmaze sheet sync failed (${response.status})`);
  }

  const text = await response.text();
  if (!text.trim()) {
    return { allActiveShows: [], kellysShows: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'TVmaze Apps Script returned invalid JSON. Verify the Web App deployment.'
    );
  }

  const allActiveShows = parseActiveShowsFromPayload(parsed);
  return {
    allActiveShows,
    kellysShows: filterKellysShows(allActiveShows),
  };
}

export function loadTvmazeWebAppUrl(): string {
  try {
    const stored = window.localStorage.getItem(TVMAZE_URL_STORAGE_KEY);
    if (stored && stored.trim().startsWith('http')) {
      return stored.trim();
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_TVMAZE_WEB_APP_URL;
}

export function saveTvmazeWebAppUrl(url: string): string {
  const cleaned = url.trim() || DEFAULT_TVMAZE_WEB_APP_URL;
  try {
    window.localStorage.setItem(TVMAZE_URL_STORAGE_KEY, cleaned);
  } catch {
    // Ignore storage write errors
  }
  return cleaned;
}

export function loadCachedActiveShows(): TvmazeShow[] {
  try {
    const raw = window.localStorage.getItem(ACTIVE_SHOWS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parseActiveShowsFromPayload(parsed);
    }
    // Fallback to previously cached Kelly's shows if active cache not yet populated
    const legacy = window.localStorage.getItem(KELLYS_SHOWS_STORAGE_KEY);
    if (legacy) {
      const parsed: unknown = JSON.parse(legacy);
      if (Array.isArray(parsed)) return parseActiveShowsFromPayload(parsed);
    }
  } catch {
    return [];
  }
  return [];
}

export function saveCachedActiveShows(allActiveShows: TvmazeShow[]): void {
  try {
    window.localStorage.setItem(
      ACTIVE_SHOWS_STORAGE_KEY,
      JSON.stringify(allActiveShows)
    );
    window.localStorage.setItem(
      KELLYS_SHOWS_STORAGE_KEY,
      JSON.stringify(filterKellysShows(allActiveShows))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadKellysLastSyncedAt(): string | null {
  try {
    return window.localStorage.getItem(KELLYS_LAST_SYNCED_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveKellysLastSyncedAt(iso: string): void {
  try {
    window.localStorage.setItem(KELLYS_LAST_SYNCED_STORAGE_KEY, iso);
  } catch {
    // Ignore storage errors
  }
}
