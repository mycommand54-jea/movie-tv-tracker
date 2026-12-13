import {
  CORE_FOLDER_DEFINITIONS,
  CURATED_US_PROVIDERS,
  VALID_MPA_SET,
} from '../config/tmdb';
import type {
  CalendarSyncState,
  EnrichedMovie,
  MPARating,
  SavedFolderItem,
  SheetCalendarEventRecord,
  SheetMovieRecord,
  SheetSyncPayload,
  WatchlistFolder,
  WatchProvider,
} from '../types/movie';
import {
  createDefaultFolders,
  generateFolderId,
  hydrateCalendarState,
  hydrateDismissedIds,
  normalizeFolderItems,
} from './folderStorage';
import {
  DEFAULT_CALENDAR_BIRTHDAYS,
  normalizeBirthdayMatchKey,
} from '../utils/calendarDates';
import {
  cacheMovieRuntime,
  getCachedMovieRuntime,
  makeItemKey,
} from './tmdb';

/**
 * Serializes all local watchlist folders into the flat `{"movies":[...]}` JSON
 * payload expected by the Google Apps Script Web App.
 * Preserves all 13 required fields:
 * id, title, poster_path, release_date, vote_average, certification, providers,
 * folder, watchedDate, holiday, pinned, sortOrder, updatedAt.
 */
export function serializeFoldersToSheetPayload(
  folders: WatchlistFolder[],
  calendar?: CalendarSyncState,
  dismissedIds?: number[]
): SheetSyncPayload {
  const movies: SheetMovieRecord[] = [];

  for (const folder of folders) {
    const normalizedItems = normalizeFolderItems(folder.items);
    normalizedItems.forEach((entry, index) => {
      movies.push({
        id: entry.item.id,
        title: entry.item.title,
        poster_path: entry.item.posterPath,
        backdrop_path: entry.item.backdropPath,
        release_date:
          entry.item.usReleaseDate &&
          entry.item.usReleaseDate.toUpperCase() !== 'TBA'
            ? entry.item.usReleaseDate
            : '',
        vote_average: Number(entry.item.voteAverage.toFixed(1)),
        certification: entry.item.mpaRating ?? '',
        runtime:
          typeof entry.item.runtime === 'number' && entry.item.runtime > 0
            ? Math.round(entry.item.runtime)
            : null,
        providers: entry.item.watchProviders.stream.map((p) => ({
          provider_id: p.provider_id,
          provider_name: p.provider_name,
          logo_path: p.logo_path,
          display_priority: p.display_priority,
        })),
        folder: folder.name,
        watchedDate: entry.watchedDate || '',
        holiday: entry.holiday || '',
        pinned: Boolean(entry.pinned),
        sortOrder: index,
        updatedAt: entry.updatedAt || entry.addedAt || new Date().toISOString(),
      });
    });
  }

  // Serialize scheduled calendar lineups into a compact `calendarEvents` array sorted by date
  const calendarEvents: SheetCalendarEventRecord[] = [];
  if (calendar?.scheduledDates) {
    const sortedEntries = Object.entries(calendar.scheduledDates).sort(
      ([a], [b]) => a.localeCompare(b)
    );
    for (const [dateKey, plan] of sortedEntries) {
      const hasMovies = plan.slots.some(Boolean);
      const hasShows = Boolean(plan.showSlots && plan.showSlots.some(Boolean));
      const isExplicitMovieMode = plan.mode === 'movies';
      if (!hasMovies && !hasShows && !isExplicitMovieMode) continue;

      const serializedShowSlots = hasShows
        ? [0, 1, 2].map((idx) => {
            const s = plan.showSlots?.[idx];
            if (!s) return null;
            return {
              slotId: s.slotId,
              showId: s.showId,
              name: s.name,
              imageMedium: s.imageMedium,
              network: s.network,
              status: s.status,
              season: s.season,
              episode: s.episode,
              rating: s.rating,
              watched: Boolean(s.watched),
              watchedDate: s.watchedDate,
            };
          })
        : undefined;

      calendarEvents.push({
        date: plan.date || dateKey,
        mode: plan.mode,
        updatedAt: plan.updatedAt || new Date().toISOString(),
        slots: [0, 1, 2].map((idx) => {
          const slot = plan.slots[idx];
          if (!slot) return null;
          const resolvedRuntime =
            typeof slot.runtime === 'number' && slot.runtime > 0
              ? Math.round(slot.runtime)
              : typeof slot.movieSnapshot?.runtime === 'number' &&
                  slot.movieSnapshot.runtime > 0
                ? Math.round(slot.movieSnapshot.runtime)
                : getCachedMovieRuntime(slot.movieId) ?? null;
          return {
            movieId: slot.movieId,
            itemKey: slot.itemKey,
            title: slot.title,
            posterPath: slot.posterPath,
            usReleaseDate: slot.usReleaseDate,
            mpaRating: slot.mpaRating,
            voteAverage: slot.voteAverage,
            runtime: resolvedRuntime,
            watched: Boolean(slot.watched),
            watchedDate: slot.watchedDate,
            sourceFolderId: slot.sourceFolderId,
          };
        }),
        showSlots: serializedShowSlots,
      });
    }
  }

  const birthdays = (calendar?.birthdays ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    month: b.month,
    day: b.day,
    ...(typeof b.startYear === 'number' ? { startYear: b.startYear } : {}),
    createdAt: b.createdAt,
  }));

  const bearsGames = (calendar?.bearsGames ?? []).map((g) => ({
    id: g.id,
    date: g.date,
    opponent: g.opponent,
    location: g.location,
    kickoffTime: g.kickoffTime,
    ...(g.score ? { score: g.score } : {}),
    ...(g.status ? { status: g.status } : {}),
    createdAt: g.createdAt,
    ...(g.source ? { source: g.source } : {}),
    ...(g.espnEventId ? { espnEventId: g.espnEventId } : {}),
    ...(g.seasonType ? { seasonType: g.seasonType } : {}),
    ...(typeof g.watched === 'boolean' ? { watched: g.watched } : {}),
    ...(g.deleted ? { deleted: true } : {}),
  }));

  return {
    movies,
    calendarEvents,
    birthdays,
    bearsGames,
    dismissedIds: hydrateDismissedIds(dismissedIds ?? []),
  };
}

/**
 * Extracts `calendarEvents` (or legacy `scheduledDates`), `birthdays`, and `bearsGames`
 * from the Google Apps Script GET response `{ movies, calendarEvents, birthdays, bearsGames }`.
 * If the Apps Script response omits any of those keys completely, preserves local
 * calendar state so pulling movies never wipes scheduled lineups, birthdays, or Bears games.
 */
export function deserializeCalendarFromSheetPayload(
  rawData: unknown,
  existingCalendar: CalendarSyncState
): CalendarSyncState {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return existingCalendar;
  }

  const obj = rawData as Record<string, unknown>;
  const hasRemoteCalendarEvents = Object.prototype.hasOwnProperty.call(
    obj,
    'calendarEvents'
  );
  const hasRemoteLegacyScheduled = Object.prototype.hasOwnProperty.call(
    obj,
    'scheduledDates'
  );
  const hasRemoteBirthdays = Object.prototype.hasOwnProperty.call(
    obj,
    'birthdays'
  );
  const hasRemoteBearsGames = Object.prototype.hasOwnProperty.call(
    obj,
    'bearsGames'
  );

  if (
    !hasRemoteCalendarEvents &&
    !hasRemoteLegacyScheduled &&
    !hasRemoteBirthdays &&
    !hasRemoteBearsGames
  ) {
    return existingCalendar;
  }

  const remoteEventsSource = hasRemoteCalendarEvents
    ? obj.calendarEvents
    : hasRemoteLegacyScheduled
      ? obj.scheduledDates
      : existingCalendar.scheduledDates;

  const hydrated = hydrateCalendarState(
    remoteEventsSource,
    hasRemoteBirthdays ? obj.birthdays : existingCalendar.birthdays,
    hasRemoteBearsGames ? obj.bearsGames : existingCalendar.bearsGames
  );

  // Preserve any cached movieSnapshot and runtime from local slots when matching movieId
  const localSnapshotById = new Map<number, EnrichedMovie>();
  const localRuntimeById = new Map<number, number>();
  for (const plan of Object.values(existingCalendar.scheduledDates)) {
    for (const slot of plan.slots) {
      if (!slot) continue;
      if (slot.movieSnapshot) {
        localSnapshotById.set(slot.movieId, slot.movieSnapshot);
      }
      const rt =
        typeof slot.runtime === 'number' && slot.runtime > 0
          ? Math.round(slot.runtime)
          : typeof slot.movieSnapshot?.runtime === 'number' &&
              slot.movieSnapshot.runtime > 0
            ? Math.round(slot.movieSnapshot.runtime)
            : 0;
      if (rt > 0) {
        localRuntimeById.set(slot.movieId, rt);
      }
    }
  }

  for (const plan of Object.values(hydrated.scheduledDates)) {
    plan.slots = plan.slots.map((slot) => {
      if (!slot) return null;
      const remoteRt =
        typeof slot.runtime === 'number' && slot.runtime > 0
          ? Math.round(slot.runtime)
          : null;
      if (remoteRt) {
        cacheMovieRuntime(slot.movieId, remoteRt);
      }
      const finalRuntime =
        remoteRt ??
        localRuntimeById.get(slot.movieId) ??
        getCachedMovieRuntime(slot.movieId) ??
        null;
      const snapshot = slot.movieSnapshot ?? localSnapshotById.get(slot.movieId);
      return {
        ...slot,
        runtime: finalRuntime,
        movieSnapshot:
          snapshot && finalRuntime && snapshot.runtime !== finalRuntime
            ? { ...snapshot, runtime: finalRuntime }
            : snapshot,
      };
    });
  }

  // Preserve local or default startYear on birthdays if remote sheet schema omits startYear
  const localStartYearById = new Map<string, number>();
  const localStartYearByMatchKey = new Map<string, number>();
  for (const seed of DEFAULT_CALENDAR_BIRTHDAYS) {
    localStartYearById.set(seed.id, seed.startYear);
    localStartYearByMatchKey.set(
      normalizeBirthdayMatchKey(seed.name, seed.month, seed.day),
      seed.startYear
    );
  }
  for (const existing of existingCalendar.birthdays) {
    if (typeof existing.startYear === 'number') {
      localStartYearById.set(existing.id, existing.startYear);
      localStartYearByMatchKey.set(
        normalizeBirthdayMatchKey(existing.name, existing.month, existing.day),
        existing.startYear
      );
    }
  }
  hydrated.birthdays = hydrated.birthdays.map((b) => {
    if (typeof b.startYear === 'number') return b;
    const recovered =
      localStartYearById.get(b.id) ??
      localStartYearByMatchKey.get(
        normalizeBirthdayMatchKey(b.name, b.month, b.day)
      );
    return typeof recovered === 'number' ? { ...b, startYear: recovered } : b;
  });

  return hydrated;
}

/**
 * Extracts `dismissedIds` from the Google Apps Script GET response
 * `{ movies, calendarEvents, birthdays, dismissedIds }`.
 * If the response omits `dismissedIds`, preserves local dismissed IDs so pulling
 * never wipes hidden discovery movies.
 */
export function deserializeDismissedIdsFromSheetPayload(
  rawData: unknown,
  existingDismissedIds: number[]
): number[] {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return existingDismissedIds;
  }

  const obj = rawData as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(obj, 'dismissedIds')) {
    return existingDismissedIds;
  }

  return hydrateDismissedIds(obj.dismissedIds);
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

function parseNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function parseProviders(raw: unknown): WatchProvider[] {
  let candidate: unknown = raw;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        candidate = JSON.parse(trimmed);
      } catch {
        candidate = trimmed
          .split(/[,|]/)
          .map((s) => s.trim())
          .filter(Boolean);
      }
    } else {
      candidate = trimmed
        .split(/[,|]/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  if (!Array.isArray(candidate)) return [];

  const result: WatchProvider[] = [];
  candidate.forEach((entry, idx) => {
    if (typeof entry === 'string') {
      const matched = CURATED_US_PROVIDERS.find(
        (p) =>
          p.name.toLowerCase() === entry.toLowerCase() ||
          p.shortName.toLowerCase() === entry.toLowerCase()
      );
      if (matched && matched.logoPath) {
        result.push({
          provider_id: matched.id,
          provider_name: matched.name,
          logo_path: matched.logoPath,
          display_priority: idx,
        });
      }
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const providerId = parseNumber(obj.provider_id ?? obj.id, 0);
      const providerName = String(obj.provider_name ?? obj.name ?? '').trim();
      const logoPath = String(obj.logo_path ?? obj.logoPath ?? '').trim();
      if (providerId && providerName && logoPath) {
        result.push({
          provider_id: providerId,
          provider_name: providerName,
          logo_path: logoPath,
          display_priority: parseNumber(obj.display_priority, idx),
        });
      }
    }
  });

  return result;
}

function parseCertification(raw: unknown): MPARating | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  if (VALID_MPA_SET.has(upper)) {
    return upper as MPARating;
  }
  return null;
}

function normalizeDateString(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === 'TBA') return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  if (/^\d{4}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

/**
 * Hydrates WatchlistFolder[] from the Google Apps Script `{"movies":[...]}` GET response,
 * merging with any richer local TMDB movie metadata when available.
 */
export function deserializeSheetPayloadToFolders(
  rawData: unknown,
  existingFolders: WatchlistFolder[]
): WatchlistFolder[] {
  let rawRecords: unknown[] = [];

  if (Array.isArray(rawData)) {
    rawRecords = rawData;
  } else if (rawData && typeof rawData === 'object') {
    const obj = rawData as Record<string, unknown>;
    if (Array.isArray(obj.movies)) {
      rawRecords = obj.movies;
    } else if (Array.isArray(obj.data)) {
      rawRecords = obj.data;
    } else if (Array.isArray(obj.items)) {
      rawRecords = obj.items;
    }
  }

  const localByIdLookup = new Map<number, EnrichedMovie>();
  for (const folder of existingFolders) {
    for (const entry of folder.items) {
      localByIdLookup.set(entry.item.id, entry.item);
    }
  }

  const folderMap = new Map<string, WatchlistFolder>();
  const now = new Date().toISOString();

  for (const def of CORE_FOLDER_DEFINITIONS) {
    const prev = existingFolders.find(
      (f) => f.id === def.id || f.name.toLowerCase() === def.name.toLowerCase()
    );
    folderMap.set(def.name.toLowerCase(), {
      id: def.id,
      name: def.name,
      accent: prev?.accent ?? def.accent,
      isDefault: true,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      items: [],
    });
  }

  for (const existing of existingFolders) {
    const key = existing.name.trim().toLowerCase();
    if (!folderMap.has(key)) {
      folderMap.set(key, {
        ...existing,
        items: [],
      });
    }
  }

  rawRecords.forEach((rec, index) => {
    if (!rec || typeof rec !== 'object') return;
    const r = rec as Record<string, unknown>;

    const id = parseNumber(r.id, 0);
    const title = String(r.title ?? '').trim();
    if (!id || !title) return;

    const cert = parseCertification(r.certification);
    const cachedLocal = localByIdLookup.get(id);
    const resolvedItemKey = makeItemKey(id);

    const releaseDate =
      normalizeDateString(r.release_date) ||
      normalizeDateString(cachedLocal?.usReleaseDate) ||
      '';
    const releaseYear = releaseDate.length >= 4 ? releaseDate.slice(0, 4) : 'TBA';
    const voteAverage = parseNumber(
      r.vote_average,
      cachedLocal?.voteAverage ?? 0
    );
    const scorePercent =
      voteAverage > 0
        ? Math.round(voteAverage * 10)
        : cachedLocal?.scorePercent ?? null;

    const parsedProviders = parseProviders(r.providers);
    const streamProviders =
      parsedProviders.length > 0
        ? parsedProviders
        : cachedLocal?.watchProviders.stream ?? [];

    const posterPath =
      typeof r.poster_path === 'string' && r.poster_path.trim()
        ? r.poster_path.trim()
        : cachedLocal?.posterPath ?? null;

    const backdropPath =
      typeof r.backdrop_path === 'string' && r.backdrop_path.trim()
        ? r.backdrop_path.trim()
        : cachedLocal?.backdropPath ?? null;

    const enriched: EnrichedMovie = {
      id,
      itemKey: resolvedItemKey,
      title,
      overview: cachedLocal?.overview ?? '',
      posterPath,
      backdropPath,
      usReleaseDate: releaseDate,
      usReleaseYear: releaseYear,
      usReleaseTypeLabel: cachedLocal?.usReleaseTypeLabel ?? 'US Release',
      voteAverage,
      voteCount: cachedLocal?.voteCount ?? (voteAverage > 0 ? 1 : 0),
      scorePercent,
      genreIds: cachedLocal?.genreIds ?? [],
      genres: cachedLocal?.genres ?? [],
      runtime: (() => {
        const parsedRt = parseNumber(r.runtime, 0);
        if (parsedRt > 0) {
          const rounded = Math.round(parsedRt);
          cacheMovieRuntime(id, rounded);
          return rounded;
        }
        return cachedLocal?.runtime ?? getCachedMovieRuntime(id) ?? null;
      })(),
      tagline: cachedLocal?.tagline ?? '',
      mpaRating: cert ?? cachedLocal?.mpaRating ?? null,
      watchProviders: {
        link: cachedLocal?.watchProviders.link,
        stream: streamProviders,
        rent: cachedLocal?.watchProviders.rent ?? [],
        buy: cachedLocal?.watchProviders.buy ?? [],
      },
      belongsToCollection: cachedLocal?.belongsToCollection ?? null,
    };

    const folderNameRaw = String(r.folder ?? 'Want').trim() || 'Want';
    const folderKey = folderNameRaw.toLowerCase();

    let targetFolder = folderMap.get(folderKey);
    if (!targetFolder) {
      targetFolder = {
        id: generateFolderId(folderNameRaw),
        name: folderNameRaw,
        accent: 'slate',
        isDefault: false,
        createdAt: now,
        updatedAt: now,
        items: [],
      };
      folderMap.set(folderKey, targetFolder);
    }

    const updatedAt =
      typeof r.updatedAt === 'string' && r.updatedAt.trim()
        ? r.updatedAt.trim()
        : now;

    const savedEntry: SavedFolderItem = {
      itemKey: resolvedItemKey,
      addedAt: updatedAt,
      updatedAt,
      pinned: parseBoolean(r.pinned),
      sortOrder: parseNumber(r.sortOrder, index),
      watchedDate: normalizeDateString(r.watchedDate),
      holiday: typeof r.holiday === 'string' ? r.holiday.trim() : '',
      item: enriched,
    };

    const existingIdx = targetFolder.items.findIndex(
      (it) => it.itemKey === resolvedItemKey
    );
    if (existingIdx >= 0) {
      targetFolder.items[existingIdx] = savedEntry;
    } else {
      targetFolder.items.push(savedEntry);
    }
  });

  const hydrated = Array.from(folderMap.values()).map((folder) => ({
    ...folder,
    items: normalizeFolderItems(folder.items),
  }));

  return hydrated.length > 0 ? hydrated : createDefaultFolders();
}

export async function pullMoviesFromSheet(
  webAppUrl: string,
  signal?: AbortSignal
): Promise<unknown> {
  const separator = webAppUrl.includes('?') ? '&' : '?';
  const cacheBustUrl = `${webAppUrl}${separator}_ts=${Date.now()}`;

  const response = await fetch(cacheBustUrl, {
    method: 'GET',
    redirect: 'follow',
    signal,
  });

  if (!response.ok) {
    throw new Error(`Sheet pull failed (${response.status})`);
  }

  const text = await response.text();
  if (!text.trim()) {
    return { movies: [], calendarEvents: [], birthdays: [], dismissedIds: [] };
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      'Google Apps Script returned invalid JSON. Verify the Web App deployment.'
    );
  }
}

export async function pushMoviesToSheet(
  webAppUrl: string,
  payload: SheetSyncPayload,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(webAppUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Sheet save failed (${response.status})`);
  }
}
