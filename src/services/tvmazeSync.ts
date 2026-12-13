import { DEFAULT_TVMAZE_WEB_APP_URL } from '../config/tmdb';
import type {
  KellysShow,
  TvmazeShow,
  TvmazeWatchStatus,
} from '../types/movie';

const TVMAZE_URL_STORAGE_KEY = 'reeltrack_tvmaze_webapp_url_v1';
const ACTIVE_SHOWS_STORAGE_KEY = 'reeltrack_tvmaze_active_shows_v1';
const KELLYS_SHOWS_STORAGE_KEY = 'reeltrack_kellys_shows_v1';
const KELLYS_LAST_SYNCED_STORAGE_KEY = 'reeltrack_kellys_shows_last_synced_v1';
const TVMAZE_RAW_ENVELOPE_STORAGE_KEY = 'reeltrack_tvmaze_raw_envelope_v1';
const KELLYS_WATCH_STATUS_CACHE_KEY = 'reeltrack_kellys_watch_status_v1';

export interface TvmazeRawPayloadEnvelope {
  shows: Record<string, unknown>[];
  ignoredIds: number[];
  extraTopLevel: Record<string, unknown>;
  isNestedData?: boolean;
}

interface WatchStatusFallbackEntry {
  watchStatus: TvmazeWatchStatus;
  hasNewEpisode?: boolean;
  newEpisodeLabel?: string | null;
  updatedAt: string;
}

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

function parseExplicitWatchStatus(
  raw: Record<string, unknown>
): TvmazeWatchStatus | null {
  const strCandidate =
    typeof raw.watchStatus === 'string'
      ? raw.watchStatus
      : typeof raw.userStatus === 'string'
        ? raw.userStatus
        : '';
  if (strCandidate.trim()) {
    const lower = strCandidate.trim().toLowerCase();
    if (
      lower === 'caught_up' ||
      lower === 'caught up' ||
      lower === 'caughtup'
    ) {
      return 'caught_up';
    }
    if (lower === 'watching') {
      return 'watching';
    }
  }
  if (raw.isCaughtUp !== undefined && raw.isCaughtUp !== null && raw.isCaughtUp !== '') {
    return parseBoolean(raw.isCaughtUp) ? 'caught_up' : 'watching';
  }
  if (raw.caughtUp !== undefined && raw.caughtUp !== null && raw.caughtUp !== '') {
    return parseBoolean(raw.caughtUp) ? 'caught_up' : 'watching';
  }
  return null;
}

export function isShowCaughtUp(show: TvmazeShow): boolean {
  return show.watchStatus === 'caught_up' || Boolean(show.isCaughtUp);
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
      const code = `S${String(s).padStart(2, '0')}E${String(e).padStart(2, '0')}`;
      nextEpisodeLabel = epName ? `${code} · ${epName}` : code;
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
 * Default sort for Kelly's / TVmaze shows:
 * 1. Caught Up shows ALWAYS sit at the very bottom (`watchStatus === 'caught_up'`)
 * 2. Among Watching shows: `isPinned` (`true` first)
 * 3. `sortOrder` ascending (`null` values last)
 * 4. `name` ascending
 */
export function sortKellysShowsDefault(shows: TvmazeShow[]): TvmazeShow[] {
  return [...shows].sort((a, b) => {
    const aCaught = isShowCaughtUp(a);
    const bCaught = isShowCaughtUp(b);
    if (aCaught !== bCaught) {
      return aCaught ? 1 : -1;
    }
    if (!aCaught && a.isPinned !== b.isPinned) {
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
    (Array.isArray(show.viewers) &&
      show.viewers.some((v) => v.toLowerCase() === 'kellys')) ||
    (typeof show.folder === 'string' &&
      show.folder.toLowerCase().includes("kelly's"))
  );
}

/**
 * Filters an active TVmaze show list down strictly to Kelly's shows.
 */
export function filterKellysShows(allActiveShows: TvmazeShow[]): KellysShow[] {
  return sortKellysShowsDefault(allActiveShows.filter(isKellysShow));
}

export function loadWatchStatusFallbackMap(): Record<
  string,
  WatchStatusFallbackEntry
> {
  try {
    const raw = window.localStorage.getItem(KELLYS_WATCH_STATUS_CACHE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, WatchStatusFallbackEntry>;
  } catch {
    return {};
  }
}

export function saveWatchStatusFallbackMap(
  shows: TvmazeShow[]
): void {
  try {
    const map: Record<string, WatchStatusFallbackEntry> = {};
    const now = new Date().toISOString();
    for (const s of shows) {
      if (isShowCaughtUp(s)) {
        map[String(s.id)] = {
          watchStatus: 'caught_up',
          hasNewEpisode: false,
          newEpisodeLabel: null,
          updatedAt: s.updatedAt || now,
        };
      } else if (s.hasNewEpisode) {
        map[String(s.id)] = {
          watchStatus: 'watching',
          hasNewEpisode: true,
          newEpisodeLabel: s.newEpisodeLabel ?? null,
          updatedAt: s.updatedAt || now,
        };
      }
    }
    window.localStorage.setItem(
      KELLYS_WATCH_STATUS_CACHE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage write errors
  }
}

export function extractRawEnvelope(payload: unknown): TvmazeRawPayloadEnvelope {
  if (Array.isArray(payload)) {
    return {
      shows: payload.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object'
      ),
      ignoredIds: [],
      extraTopLevel: {},
    };
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const nestedData =
      obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
        ? (obj.data as Record<string, unknown>)
        : null;
    const isNestedData = Boolean(
      !Array.isArray(obj.shows) && nestedData && Array.isArray(nestedData.shows)
    );
    const source = isNestedData && nestedData ? nestedData : obj;

    const shows = Array.isArray(source.shows)
      ? source.shows.filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === 'object'
        )
      : [];

    const rawIgnored = Array.isArray(source.ignoredIds)
      ? source.ignoredIds
      : [];
    const ignoredSet = new Set<number>();
    for (const id of rawIgnored) {
      const n = Number(id);
      if (Number.isFinite(n) && n > 0) ignoredSet.add(Math.trunc(n));
    }

    const extraTopLevel: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(source)) {
      if (k !== 'shows' && k !== 'ignoredIds') {
        extraTopLevel[k] = v;
      }
    }

    return {
      shows,
      ignoredIds: Array.from(ignoredSet),
      extraTopLevel,
      isNestedData,
    };
  }
  return { shows: [], ignoredIds: [], extraTopLevel: {} };
}

/**
 * Parses ALL active shows from a TVmaze Tracker payload (`{ shows: [...], ignoredIds: [...] }`):
 * - Excludes any show whose `id` is in `ignoredIds`
 * - Excludes any show whose `folder` is `"Stopped"` or `"Deleted"`
 * - Preserves `isPinned`, `sortOrder`, `watchStatus`, `nextAirDate`, `nextEpisode`, `scheduleDays`, etc.
 */
export function parseActiveShowsFromPayload(payload: unknown): TvmazeShow[] {
  const envelope = extractRawEnvelope(payload);
  const ignoredSet = new Set<number>(envelope.ignoredIds);
  const watchStatusFallback = loadWatchStatusFallbackMap();

  const byId = new Map<number, TvmazeShow>();

  for (const raw of envelope.shows) {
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
    const isPinnedRaw = parseBoolean(raw.isPinned);

    const explicitWatchStatus = parseExplicitWatchStatus(raw);
    const fallbackEntry = watchStatusFallback[String(id)];
    const fallbackWatch = fallbackEntry?.watchStatus;
    const resolvedWatchStatus: TvmazeWatchStatus =
      explicitWatchStatus ??
      (!isPinnedRaw && fallbackWatch === 'caught_up'
        ? 'caught_up'
        : 'watching');
    const isCaughtUp = resolvedWatchStatus === 'caught_up';

    const hasExplicitNewEpField =
      raw.hasNewEpisode !== undefined &&
      raw.hasNewEpisode !== null &&
      raw.hasNewEpisode !== '';
    const resolvedHasNewEpisode = isCaughtUp
      ? false
      : hasExplicitNewEpField
        ? parseBoolean(raw.hasNewEpisode)
        : Boolean(fallbackEntry?.hasNewEpisode);
    const rawNewEpLabel =
      typeof raw.newEpisodeLabel === 'string' && raw.newEpisodeLabel.trim()
        ? raw.newEpisodeLabel.trim()
        : null;
    const resolvedNewEpisodeLabel = resolvedHasNewEpisode
      ? rawNewEpLabel ?? fallbackEntry?.newEpisodeLabel ?? null
      : null;

    const show: TvmazeShow = {
      id,
      name,
      imageMedium,
      imageOriginal,
      isPinned: isCaughtUp ? false : isPinnedRaw,
      sortOrder: parseNullableNumber(raw.sortOrder),
      watchStatus: resolvedWatchStatus,
      isCaughtUp,
      hasNewEpisode: resolvedHasNewEpisode,
      newEpisodeLabel: resolvedNewEpisodeLabel,
      updatedAt:
        typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
          ? raw.updatedAt.trim()
          : undefined,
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
): Promise<{
  allActiveShows: TvmazeShow[];
  kellysShows: KellysShow[];
  rawEnvelope: TvmazeRawPayloadEnvelope;
}> {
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
    return {
      allActiveShows: [],
      kellysShows: [],
      rawEnvelope: { shows: [], ignoredIds: [], extraTopLevel: {} },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'TVmaze Apps Script returned invalid JSON. Verify the Web App deployment.'
    );
  }

  const rawEnvelope = extractRawEnvelope(parsed);
  const allActiveShows = parseActiveShowsFromPayload(parsed);
  return {
    allActiveShows,
    kellysShows: filterKellysShows(allActiveShows),
    rawEnvelope,
  };
}

export interface MergeTvmazeOptions {
  dirtyShowIds?: Set<number>;
  extraIgnoredIds?: number[];
  restoredShowIds?: number[];
}

/**
 * Builds a merged TVmaze payload preserving EVERY existing show from the TVmaze Google Sheet
 * (including `Ours`, `Jose's`, `Stopped`, and all untouched folders/fields verbatim) while
 * surgically merging updated fields (`season`, `episode`, `isPinned`, `sortOrder`,
 * `watchStatus`, `isCaughtUp`, `caughtUp`, `folder`, `viewers`, etc.) for modified shows.
 */
export function buildMergedTvmazePostPayload(
  allActiveShows: TvmazeShow[],
  rawEnvelope: TvmazeRawPayloadEnvelope,
  options?: MergeTvmazeOptions
): {
  payload: Record<string, unknown>;
  nextEnvelope: TvmazeRawPayloadEnvelope;
} {
  const activeById = new Map<number, TvmazeShow>(
    allActiveShows.map((s) => [s.id, s])
  );
  const dirtyIds = options?.dirtyShowIds;
  const restoredSet = new Set<number>(options?.restoredShowIds ?? []);
  const ignoredSet = new Set<number>(
    rawEnvelope.ignoredIds.filter((id) => !restoredSet.has(id))
  );
  for (const id of options?.extraIgnoredIds ?? []) {
    ignoredSet.add(id);
  }

  const seenIds = new Set<number>();
  const mergedShows: Record<string, unknown>[] = [];

  for (const rawShow of rawEnvelope.shows) {
    const id = parsePositiveInt(rawShow.id);
    if (id === null) {
      mergedShows.push(rawShow);
      continue;
    }
    seenIds.add(id);
    if (ignoredSet.has(id)) {
      continue;
    }

    // Only apply ReelTrack updates to shows explicitly edited in ReelTrack (or Kelly's shows on full push).
    // Every other show (`Ours`, `Jose's`, `Stopped`, etc.) is preserved 100% verbatim!
    const shouldMerge = dirtyIds ? dirtyIds.has(id) : false;
    const updated = shouldMerge ? activeById.get(id) : undefined;
    if (!updated) {
      mergedShows.push(rawShow);
      continue;
    }

    const caughtUp = isShowCaughtUp(updated);
    const hasNewEp = caughtUp ? false : Boolean(updated.hasNewEpisode);
    mergedShows.push({
      ...rawShow,
      isPinned: caughtUp ? false : Boolean(updated.isPinned),
      sortOrder: updated.sortOrder,
      watchStatus: caughtUp ? 'caught_up' : 'watching',
      isCaughtUp: caughtUp,
      caughtUp,
      hasNewEpisode: hasNewEp,
      newEpisodeLabel: hasNewEp ? updated.newEpisodeLabel ?? null : null,
      season: updated.season,
      episode: updated.episode,
      totalSeasons: updated.totalSeasons ?? rawShow.totalSeasons,
      totalEpisodes: updated.totalEpisodes ?? rawShow.totalEpisodes,
      folder: updated.folder,
      viewers: updated.viewers,
      nextAirDate: updated.nextAirDate ?? rawShow.nextAirDate,
      nextEpisodeLabel: updated.nextEpisodeLabel ?? rawShow.nextEpisodeLabel,
      updatedAt: updated.updatedAt ?? new Date().toISOString(),
    });
  }

  // Re-append any restored shows that were previously removed from `rawEnvelope.shows`
  for (const show of allActiveShows) {
    if (seenIds.has(show.id) || ignoredSet.has(show.id)) continue;
    const shouldInclude =
      restoredSet.has(show.id) || (dirtyIds ? dirtyIds.has(show.id) : false);
    if (!shouldInclude) continue;

    const caughtUp = isShowCaughtUp(show);
    const hasNewEp = caughtUp ? false : Boolean(show.hasNewEpisode);
    mergedShows.push({
      id: show.id,
      name: show.name,
      imageMedium: show.imageMedium,
      imageOriginal: show.imageOriginal,
      isPinned: caughtUp ? false : Boolean(show.isPinned),
      sortOrder: show.sortOrder,
      watchStatus: caughtUp ? 'caught_up' : 'watching',
      isCaughtUp: caughtUp,
      caughtUp,
      hasNewEpisode: hasNewEp,
      newEpisodeLabel: hasNewEp ? show.newEpisodeLabel ?? null : null,
      rating: show.rating,
      network: show.network,
      premiered: show.premiered,
      status: show.status,
      genres: show.genres,
      season: show.season,
      episode: show.episode,
      totalSeasons: show.totalSeasons,
      totalEpisodes: show.totalEpisodes,
      nextAirDate: show.nextAirDate,
      prevAirDate: show.prevAirDate,
      nextEpisodeLabel: show.nextEpisodeLabel,
      scheduleDays: show.scheduleDays,
      summary: show.summary,
      url: show.url,
      trailerUrl: show.trailerUrl,
      folder: show.folder,
      viewers: show.viewers,
      updatedAt: show.updatedAt ?? new Date().toISOString(),
    });
  }

  const finalIgnoredIds = Array.from(ignoredSet);
  const nextEnvelope: TvmazeRawPayloadEnvelope = {
    shows: mergedShows,
    ignoredIds: finalIgnoredIds,
    extraTopLevel: rawEnvelope.extraTopLevel,
    isNestedData: rawEnvelope.isNestedData,
  };

  const payload: Record<string, unknown> = {
    ...rawEnvelope.extraTopLevel,
    shows: mergedShows,
    ignoredIds: finalIgnoredIds,
  };

  return { payload, nextEnvelope };
}

/**
 * Two-way sync back to the TVmaze Google Apps Script Web App:
 * 1. Fetches the latest full `shows` list from the TVmaze Google Sheet first so changes
 *    made in other folders (`Ours`, `Jose's`, etc.) are NEVER lost or overwritten.
 * 2. Surgically merges only the modified Kelly's Shows fields into that full list.
 * 3. `POST`s the merged full payload back to the TVmaze Google Sheet.
 */
export async function pushTvmazeShowsToWebApp(
  webAppUrl: string,
  allActiveShows: TvmazeShow[],
  cachedEnvelope: TvmazeRawPayloadEnvelope | null,
  options?: MergeTvmazeOptions & { signal?: AbortSignal }
): Promise<TvmazeRawPayloadEnvelope> {
  const trimmed = webAppUrl.trim() || DEFAULT_TVMAZE_WEB_APP_URL;

  // Step 1: Pull the freshest full TVmaze sheet payload before writing
  let baseEnvelope: TvmazeRawPayloadEnvelope | null = null;
  try {
    const fresh = await fetchTvmazeShowsFromWebApp(trimmed, options?.signal);
    if (fresh.rawEnvelope.shows.length > 0) {
      baseEnvelope = fresh.rawEnvelope;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall back to cached full envelope only if it already holds the sheet's full show list
    baseEnvelope =
      cachedEnvelope && cachedEnvelope.shows.length > 0 ? cachedEnvelope : null;
  }

  if (!baseEnvelope || baseEnvelope.shows.length === 0) {
    throw new Error(
      'Unable to fetch full TVmaze sheet before saving. Refresh and try again.'
    );
  }

  // Step 2: Merge modified Kelly's Shows fields without touching Ours, Jose's, or other folders
  const { payload, nextEnvelope } = buildMergedTvmazePostPayload(
    allActiveShows,
    baseEnvelope,
    {
      dirtyShowIds: options?.dirtyShowIds,
      extraIgnoredIds: options?.extraIgnoredIds,
      restoredShowIds: options?.restoredShowIds,
    }
  );

  // Step 3: POST full merged payload back to TVmaze Google Sheet
  const response = await fetch(trimmed, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
    signal: options?.signal,
  });

  if (!response.ok) {
    throw new Error(`TVmaze sheet save failed (${response.status})`);
  }

  return nextEnvelope;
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

export function loadCachedRawEnvelope(): TvmazeRawPayloadEnvelope | null {
  try {
    const raw = window.localStorage.getItem(TVMAZE_RAW_ENVELOPE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Partial<TvmazeRawPayloadEnvelope>;
    if (!Array.isArray(obj.shows)) return null;
    return {
      shows: obj.shows.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object'
      ),
      ignoredIds: Array.isArray(obj.ignoredIds)
        ? obj.ignoredIds.filter((n): n is number => typeof n === 'number')
        : [],
      extraTopLevel:
        obj.extraTopLevel && typeof obj.extraTopLevel === 'object'
          ? (obj.extraTopLevel as Record<string, unknown>)
          : {},
      isNestedData: Boolean(obj.isNestedData),
    };
  } catch {
    return null;
  }
}

export function saveCachedRawEnvelope(
  envelope: TvmazeRawPayloadEnvelope
): void {
  try {
    window.localStorage.setItem(
      TVMAZE_RAW_ENVELOPE_STORAGE_KEY,
      JSON.stringify(envelope)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedActiveShows(): TvmazeShow[] {
  try {
    const raw = window.localStorage.getItem(ACTIVE_SHOWS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parseActiveShowsFromPayload(parsed);
    }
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
    saveWatchStatusFallbackMap(allActiveShows);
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
