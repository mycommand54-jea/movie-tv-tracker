import type { TvmazeEpisode, TvmazeSeasonGroup } from '../types/movie';

const EPISODES_CACHE_STORAGE_KEY = 'reeltrack_tvmaze_episodes_cache_v1';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_CACHED_SHOWS = 140;

interface CachedShowEpisodes {
  fetchedAt: number;
  episodes: TvmazeEpisode[];
}

type EpisodesCacheStore = Record<string, CachedShowEpisodes>;

const memoryCache = new Map<number, CachedShowEpisodes>();
const inflightRequests = new Map<number, Promise<TvmazeEpisode[]>>();
let storageHydrated = false;

function hydrateMemoryCache(): void {
  if (storageHydrated) return;
  storageHydrated = true;
  try {
    const raw = window.localStorage.getItem(EPISODES_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    const now = Date.now();
    for (const [key, value] of Object.entries(parsed as EpisodesCacheStore)) {
      const showId = Number(key);
      if (
        !Number.isFinite(showId) ||
        showId <= 0 ||
        !value ||
        typeof value !== 'object' ||
        !Array.isArray(value.episodes) ||
        typeof value.fetchedAt !== 'number'
      ) {
        continue;
      }
      if (now - value.fetchedAt < CACHE_TTL_MS * 4) {
        memoryCache.set(showId, value);
      }
    }
  } catch {
    // Ignore corrupt localStorage cache
  }
}

function persistMemoryCache(): void {
  try {
    const entries = Array.from(memoryCache.entries())
      .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt)
      .slice(0, MAX_CACHED_SHOWS);
    const out: EpisodesCacheStore = {};
    for (const [showId, data] of entries) {
      out[String(showId)] = data;
    }
    window.localStorage.setItem(EPISODES_CACHE_STORAGE_KEY, JSON.stringify(out));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedShowEpisodes(showId: number): TvmazeEpisode[] | null {
  hydrateMemoryCache();
  const entry = memoryCache.get(showId);
  if (!entry) return null;
  return entry.episodes;
}

export function isShowEpisodesCacheFresh(
  showId: number,
  maxAgeMs = CACHE_TTL_MS
): boolean {
  hydrateMemoryCache();
  const entry = memoryCache.get(showId);
  if (!entry) return false;
  return Date.now() - entry.fetchedAt < maxAgeMs;
}

function normalizeEpisodeList(raw: unknown): TvmazeEpisode[] {
  if (!Array.isArray(raw)) return [];
  const episodes: TvmazeEpisode[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = Number(r.id);
    const season = Number(r.season);
    const number = Number(r.number);
    if (
      !Number.isFinite(id) ||
      !Number.isFinite(season) ||
      season <= 0 ||
      !Number.isFinite(number) ||
      number <= 0
    ) {
      continue;
    }
    const name =
      typeof r.name === 'string' && r.name.trim()
        ? r.name.trim()
        : `Episode ${Math.trunc(number)}`;
    const rawAirdate = typeof r.airdate === 'string' ? r.airdate.trim() : '';
    const airdate = /^\d{4}-\d{2}-\d{2}$/.test(rawAirdate) ? rawAirdate : null;
    const rawRuntime = Number(r.runtime);
    const runtime =
      Number.isFinite(rawRuntime) && rawRuntime > 0
        ? Math.round(rawRuntime)
        : null;

    episodes.push({
      id: Math.trunc(id),
      season: Math.trunc(season),
      number: Math.trunc(number),
      name,
      airdate,
      runtime,
    });
  }
  episodes.sort((a, b) => {
    if (a.season !== b.season) return a.season - b.season;
    return a.number - b.number;
  });
  return episodes;
}

export async function fetchShowEpisodesFromTvmaze(
  showId: number,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<TvmazeEpisode[]> {
  hydrateMemoryCache();
  if (!options?.force && isShowEpisodesCacheFresh(showId)) {
    return memoryCache.get(showId)?.episodes ?? [];
  }

  const existingPromise = inflightRequests.get(showId);
  if (existingPromise) {
    return existingPromise;
  }

  const requestPromise = (async () => {
    const url = `https://api.tvmaze.com/shows/${showId}/episodes`;
    let attempt = 0;
    while (attempt < 2) {
      attempt += 1;
      const response = await fetch(url, {
        method: 'GET',
        signal: options?.signal,
      });

      if (response.status === 429 && attempt < 2) {
        await new Promise((resolve) => window.setTimeout(resolve, 1100));
        continue;
      }

      if (!response.ok) {
        const cached = memoryCache.get(showId);
        if (cached) return cached.episodes;
        throw new Error(`TVmaze episodes fetch failed (${response.status})`);
      }

      const raw: unknown = await response.json();
      const episodes = normalizeEpisodeList(raw);
      memoryCache.set(showId, {
        fetchedAt: Date.now(),
        episodes,
      });
      persistMemoryCache();
      return episodes;
    }

    return memoryCache.get(showId)?.episodes ?? [];
  })();

  inflightRequests.set(showId, requestPromise);
  try {
    return await requestPromise;
  } finally {
    if (inflightRequests.get(showId) === requestPromise) {
      inflightRequests.delete(showId);
    }
  }
}

export function getTodayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function groupEpisodesBySeason(
  episodes: TvmazeEpisode[]
): TvmazeSeasonGroup[] {
  const map = new Map<number, TvmazeEpisode[]>();
  for (const ep of episodes) {
    const list = map.get(ep.season);
    if (list) {
      list.push(ep);
    } else {
      map.set(ep.season, [ep]);
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([season, eps]) => ({
      season,
      episodes: eps.sort((a, b) => a.number - b.number),
    }));
}

export function formatSeasonEpisodeCode(
  season: number | null,
  episode: number | null
): string {
  const s = season && season > 0 ? String(season).padStart(2, '0') : '01';
  const e = episode && episode > 0 ? String(episode).padStart(2, '0') : '01';
  return `S${s}E${e}`;
}

export function formatShortAirDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function findLatestAiredEpisode(
  episodes: TvmazeEpisode[],
  todayIso = getTodayLocalISO()
): TvmazeEpisode | null {
  if (episodes.length === 0) return null;
  let latest: TvmazeEpisode | null = null;
  for (const ep of episodes) {
    if (ep.airdate && ep.airdate <= todayIso) {
      latest = ep;
    }
  }
  if (latest) return latest;
  // If no episodes carry an airdate in the past, fallback to the final episode if all airdates are missing
  const anyDated = episodes.some((ep) => Boolean(ep.airdate));
  if (!anyDated) {
    return episodes[episodes.length - 1] ?? null;
  }
  return episodes[0] ?? null;
}

/**
 * Strictly returns the latest episode whose airdate is on or before today (`airdate <= todayIso`).
 * Never falls back to future or undated episodes, preventing false new-episode alerts.
 */
export function findLatestStrictlyAiredEpisode(
  episodes: TvmazeEpisode[],
  todayIso = getTodayLocalISO()
): TvmazeEpisode | null {
  if (episodes.length === 0) return null;
  let latest: TvmazeEpisode | null = null;
  for (const ep of episodes) {
    if (!ep.airdate || ep.airdate > todayIso) continue;
    if (
      !latest ||
      ep.season > latest.season ||
      (ep.season === latest.season && ep.number > latest.number)
    ) {
      latest = ep;
    }
  }
  return latest;
}

export function findNextUpcomingEpisode(
  episodes: TvmazeEpisode[],
  todayIso = getTodayLocalISO()
): TvmazeEpisode | null {
  if (episodes.length === 0) return null;
  for (const ep of episodes) {
    if (ep.airdate && ep.airdate >= todayIso) {
      return ep;
    }
  }
  return null;
}

export function findNextEpisodeStep(
  episodes: TvmazeEpisode[],
  currentSeason: number | null,
  currentEpisode: number | null
): { season: number; episode: number } {
  const s = currentSeason && currentSeason > 0 ? currentSeason : 1;
  const e = currentEpisode && currentEpisode > 0 ? currentEpisode : 0;

  if (episodes.length === 0) {
    return { season: s, episode: e + 1 };
  }

  const currentIdx = episodes.findIndex(
    (ep) => ep.season === s && ep.number === e
  );
  if (currentIdx >= 0) {
    const nextEp = episodes[currentIdx + 1];
    if (nextEp) {
      return { season: nextEp.season, episode: nextEp.number };
    }
    return { season: s, episode: e };
  }

  // Find the first episode strictly after (s, e)
  const after = episodes.find(
    (ep) => ep.season > s || (ep.season === s && ep.number > e)
  );
  if (after) {
    return { season: after.season, episode: after.number };
  }

  return { season: s, episode: e + 1 };
}
