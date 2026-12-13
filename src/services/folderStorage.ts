import {
  CORE_FOLDER_DEFINITIONS,
  DEFAULT_SHEETS_WEB_APP_URL,
} from '../config/tmdb';
import type {
  BearsGame,
  BearsGameLocation,
  BearsGameSource,
  BearsGameStatus,
  CalendarBirthday,
  CalendarDayMode,
  CalendarSyncState,
  FolderAccent,
  MPARating,
  SavedFolderItem,
  ScheduledDayPlan,
  ScheduledMovieSlot,
  ScheduledShowSlot,
  WatchlistFolder,
} from '../types/movie';

export const FOLDERS_STORAGE_KEY = 'reeltrack_watchlist_folders_v2';
const LEGACY_FOLDERS_KEY = 'reeltrack_watchlist_folders_v1';
export const SHEETS_URL_STORAGE_KEY = 'reeltrack_sheets_webapp_url_v1';
export const CALENDAR_STORAGE_KEY = 'reeltrack_calendar_v1';
export const DISMISSED_STORAGE_KEY = 'reeltrack_dismissed_v1';

/**
 * Ensures pinned items always precede unpinned items, preserving relative order
 * within each group and normalizing sequential 0-based `sortOrder` values.
 */
export function normalizeFolderItems(
  items: SavedFolderItem[]
): SavedFolderItem[] {
  const pinned = items
    .filter((entry) => Boolean(entry.pinned))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const unpinned = items
    .filter((entry) => !entry.pinned)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return [...pinned, ...unpinned].map((entry, index) => ({
    ...entry,
    pinned: Boolean(entry.pinned),
    sortOrder: index,
    watchedDate: entry.watchedDate ?? '',
    holiday: entry.holiday ?? '',
    updatedAt: entry.updatedAt || entry.addedAt || new Date().toISOString(),
  }));
}

export function createDefaultFolders(): WatchlistFolder[] {
  const now = new Date().toISOString();
  return CORE_FOLDER_DEFINITIONS.map((def) => ({
    id: def.id,
    name: def.name,
    accent: def.accent,
    isDefault: true,
    createdAt: now,
    updatedAt: now,
    items: [],
  }));
}

function ensureCoreFolders(folders: WatchlistFolder[]): WatchlistFolder[] {
  const now = new Date().toISOString();
  const byId = new Map<string, WatchlistFolder>();
  const byNameLower = new Map<string, WatchlistFolder>();

  for (const folder of folders) {
    byId.set(folder.id.toLowerCase(), folder);
    byNameLower.set(folder.name.trim().toLowerCase(), folder);
  }

  const orderedCore: WatchlistFolder[] = [];
  const usedIds = new Set<string>();

  for (const def of CORE_FOLDER_DEFINITIONS) {
    const existing =
      byId.get(def.id) || byNameLower.get(def.name.toLowerCase());
    if (existing) {
      orderedCore.push({
        ...existing,
        id: def.id,
        name: def.name,
        isDefault: true,
        items: normalizeFolderItems(existing.items),
      });
      usedIds.add(existing.id);
    } else {
      orderedCore.push({
        id: def.id,
        name: def.name,
        accent: def.accent,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
        items: [],
      });
    }
  }

  const customFolders = folders
    .filter((f) => !usedIds.has(f.id))
    .map((f) => ({
      ...f,
      items: normalizeFolderItems(f.items),
    }));

  return [...orderedCore, ...customFolders];
}

export function hydrateFolderList(rawList: unknown): WatchlistFolder[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return createDefaultFolders();
  }

  const now = new Date().toISOString();
  const parsedFolders: WatchlistFolder[] = rawList.map((folder: Record<string, unknown>) => {
    const rawItems = Array.isArray(folder.items) ? folder.items : [];
    const cleanedItems: SavedFolderItem[] = rawItems
      .filter(
        (entry: Record<string, unknown>) =>
          entry &&
          typeof entry.itemKey === 'string' &&
          entry.item &&
          typeof (entry.item as Record<string, unknown>).id === 'number'
      )
      .map((entry: Record<string, unknown>, idx: number) => ({
        itemKey: String(entry.itemKey),
        addedAt: typeof entry.addedAt === 'string' ? entry.addedAt : now,
        updatedAt:
          typeof entry.updatedAt === 'string'
            ? entry.updatedAt
            : typeof entry.addedAt === 'string'
              ? entry.addedAt
              : now,
        pinned: Boolean(entry.pinned),
        sortOrder: typeof entry.sortOrder === 'number' ? entry.sortOrder : idx,
        watchedDate: typeof entry.watchedDate === 'string' ? entry.watchedDate : '',
        holiday: typeof entry.holiday === 'string' ? entry.holiday : '',
        item: entry.item as SavedFolderItem['item'],
      }));

    return {
      id: String(folder.id || generateFolderId(String(folder.name || 'folder'))),
      name: String(folder.name || 'Untitled Folder'),
      accent: (folder.accent as FolderAccent) || 'cyan',
      isDefault: Boolean(folder.isDefault),
      createdAt: typeof folder.createdAt === 'string' ? folder.createdAt : now,
      updatedAt: typeof folder.updatedAt === 'string' ? folder.updatedAt : now,
      items: normalizeFolderItems(cleanedItems),
    };
  });

  return ensureCoreFolders(parsedFolders);
}

export function loadFoldersFromStorage(): WatchlistFolder[] {
  if (typeof window === 'undefined') {
    return createDefaultFolders();
  }

  try {
    const rawV2 = window.localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (rawV2) {
      return hydrateFolderList(JSON.parse(rawV2));
    }

    // Seamless migration if v1 data exists (map legacy "Watchlist" -> "Want")
    const rawV1 = window.localStorage.getItem(LEGACY_FOLDERS_KEY);
    if (rawV1) {
      const legacy = JSON.parse(rawV1);
      if (Array.isArray(legacy)) {
        const mapped = legacy.map((f: Record<string, unknown>) =>
          f.id === 'watchlist' ? { ...f, id: 'want', name: 'Want' } : f
        );
        const migrated = hydrateFolderList(mapped);
        saveFoldersToStorage(migrated);
        return migrated;
      }
    }

    const defaults = createDefaultFolders();
    saveFoldersToStorage(defaults);
    return defaults;
  } catch {
    return createDefaultFolders();
  }
}

export function saveFoldersToStorage(folders: WatchlistFolder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSheetsWebAppUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_SHEETS_WEB_APP_URL;
  try {
    const stored = window.localStorage.getItem(SHEETS_URL_STORAGE_KEY)?.trim();
    return stored || DEFAULT_SHEETS_WEB_APP_URL;
  } catch {
    return DEFAULT_SHEETS_WEB_APP_URL;
  }
}

export function saveSheetsWebAppUrl(url: string): string {
  const cleaned = url.trim() || DEFAULT_SHEETS_WEB_APP_URL;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SHEETS_URL_STORAGE_KEY, cleaned);
    } catch {
      // Ignore storage errors
    }
  }
  return cleaned;
}

function sanitizeSlot(raw: unknown): ScheduledMovieSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const movieId = Number(obj.movieId ?? obj.id);
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!Number.isFinite(movieId) || movieId <= 0 || !title) return null;

  const itemKey =
    typeof obj.itemKey === 'string' && obj.itemKey.trim()
      ? obj.itemKey.trim()
      : `movie:${movieId}`;

  const snapshot =
    obj.movieSnapshot && typeof obj.movieSnapshot === 'object'
      ? (obj.movieSnapshot as ScheduledMovieSlot['movieSnapshot'])
      : undefined;

  const rawRuntime = Number(obj.runtime);
  const snapshotRuntime = Number(snapshot?.runtime);
  const resolvedRuntime =
    Number.isFinite(rawRuntime) && rawRuntime > 0
      ? Math.round(rawRuntime)
      : Number.isFinite(snapshotRuntime) && snapshotRuntime > 0
        ? Math.round(snapshotRuntime)
        : null;

  return {
    movieId,
    itemKey,
    title,
    posterPath:
      typeof obj.posterPath === 'string' && obj.posterPath.trim()
        ? obj.posterPath.trim()
        : null,
    usReleaseDate:
      typeof obj.usReleaseDate === 'string' ? obj.usReleaseDate.trim() : '',
    mpaRating:
      typeof obj.mpaRating === 'string' && obj.mpaRating.trim()
        ? (obj.mpaRating.trim() as MPARating)
        : null,
    voteAverage:
      typeof obj.voteAverage === 'number' && Number.isFinite(obj.voteAverage)
        ? obj.voteAverage
        : 0,
    runtime: resolvedRuntime,
    watched: Boolean(obj.watched),
    watchedDate:
      typeof obj.watchedDate === 'string' ? obj.watchedDate.trim() : undefined,
    sourceFolderId:
      typeof obj.sourceFolderId === 'string' && obj.sourceFolderId.trim()
        ? obj.sourceFolderId.trim()
        : undefined,
    movieSnapshot: snapshot,
  };
}

function parseMaybeJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

function normalizeDateKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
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

function sanitizeShowSlot(raw: unknown): ScheduledShowSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const showId = Number(obj.showId ?? obj.id);
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!Number.isFinite(showId) || showId <= 0 || !name) return null;

  const seasonNum = Number(obj.season);
  const episodeNum = Number(obj.episode);
  const ratingNum = Number(obj.rating);

  return {
    slotId:
      typeof obj.slotId === 'string' && obj.slotId.trim()
        ? obj.slotId.trim()
        : undefined,
    showId: Math.trunc(showId),
    name,
    imageMedium:
      typeof obj.imageMedium === 'string' && obj.imageMedium.trim()
        ? obj.imageMedium.trim()
        : null,
    network: typeof obj.network === 'string' ? obj.network.trim() : '',
    status: typeof obj.status === 'string' ? obj.status.trim() : '',
    season:
      Number.isFinite(seasonNum) && seasonNum > 0 ? Math.trunc(seasonNum) : null,
    episode:
      Number.isFinite(episodeNum) && episodeNum > 0
        ? Math.trunc(episodeNum)
        : null,
    rating:
      Number.isFinite(ratingNum) && ratingNum > 0
        ? Number(ratingNum.toFixed(1))
        : null,
    watched: Boolean(obj.watched),
    watchedDate:
      typeof obj.watchedDate === 'string' && obj.watchedDate.trim()
        ? obj.watchedDate.trim()
        : undefined,
  };
}

function ingestCalendarPlanObject(
  dateKey: string,
  planObj: Record<string, unknown>,
  scheduledDates: Record<string, ScheduledDayPlan>,
  now: string
): void {
  if (!dateKey) return;

  const rawMode =
    planObj.mode === 'movies' ||
    planObj.mode === 'shows' ||
    planObj.mode === 'mixed'
      ? (planObj.mode as CalendarDayMode)
      : undefined;

  const parsedShowSlotsRaw = parseMaybeJson(planObj.showSlots);
  const showSlots: Array<ScheduledShowSlot | null> | undefined = Array.isArray(
    parsedShowSlotsRaw
  )
    ? [
        sanitizeShowSlot(parseMaybeJson(parsedShowSlotsRaw[0])),
        sanitizeShowSlot(parseMaybeJson(parsedShowSlotsRaw[1])),
        sanitizeShowSlot(parseMaybeJson(parsedShowSlotsRaw[2])),
      ]
    : undefined;
  const hasAnyShowSlots = Boolean(showSlots && showSlots.some(Boolean));

  // Support both { date, slots: [...], showSlots?: [...], mode?: ... } and flat slot rows
  const parsedSlotsRaw = parseMaybeJson(planObj.slots);
  if (Array.isArray(parsedSlotsRaw) || hasAnyShowSlots || rawMode === 'movies') {
    const slots: Array<ScheduledMovieSlot | null> = Array.isArray(parsedSlotsRaw)
      ? [
          sanitizeSlot(parseMaybeJson(parsedSlotsRaw[0])),
          sanitizeSlot(parseMaybeJson(parsedSlotsRaw[1])),
          sanitizeSlot(parseMaybeJson(parsedSlotsRaw[2])),
        ]
      : [null, null, null];

    const hasAnyMovieSlots = slots.some(Boolean);
    if (!hasAnyMovieSlots && !hasAnyShowSlots && rawMode !== 'movies') return;

    const derivedMode: CalendarDayMode | undefined =
      hasAnyMovieSlots && hasAnyShowSlots
        ? 'mixed'
        : hasAnyShowSlots
          ? 'shows'
          : hasAnyMovieSlots || rawMode === 'movies'
            ? 'movies'
            : rawMode;

    scheduledDates[dateKey] = {
      date: dateKey,
      mode: derivedMode,
      slots,
      showSlots: hasAnyShowSlots ? showSlots : undefined,
      updatedAt:
        typeof planObj.updatedAt === 'string' && planObj.updatedAt.trim()
          ? planObj.updatedAt.trim()
          : now,
    };
    return;
  }

  // Support flattened single-slot row shape: { date, slotIndex, movieId, title, ... }
  const singleSlot = sanitizeSlot(planObj);
  if (singleSlot) {
    const existing = scheduledDates[dateKey] ?? {
      date: dateKey,
      slots: [null, null, null],
      updatedAt: now,
    };
    const nextSlots: Array<ScheduledMovieSlot | null> = [
      existing.slots[0] ?? null,
      existing.slots[1] ?? null,
      existing.slots[2] ?? null,
    ];
    const requestedIdx = Number(planObj.slotIndex ?? planObj.slot);
    if (
      Number.isInteger(requestedIdx) &&
      requestedIdx >= 0 &&
      requestedIdx <= 2
    ) {
      nextSlots[requestedIdx] = singleSlot;
    } else {
      const openIdx = nextSlots.findIndex((s) => !s);
      if (openIdx !== -1) nextSlots[openIdx] = singleSlot;
    }
    scheduledDates[dateKey] = {
      date: dateKey,
      slots: nextSlots,
      updatedAt:
        typeof planObj.updatedAt === 'string' && planObj.updatedAt.trim()
          ? planObj.updatedAt.trim()
          : existing.updatedAt,
    };
  }
}

export function hydrateBearsGames(rawBearsGames: unknown): BearsGame[] {
  if (rawBearsGames === undefined || rawBearsGames === null) {
    return [];
  }

  const parsed = parseMaybeJson(rawBearsGames);
  if (!Array.isArray(parsed)) {
    return [];
  }

  const now = new Date().toISOString();
  const games: BearsGame[] = [];
  const seenIds = new Set<string>();

  parsed.forEach((raw, idx) => {
    const item = parseMaybeJson(raw);
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const obj = item as Record<string, unknown>;
    const date = normalizeDateKey(obj.date ?? obj.dateKey);
    const opponent = typeof obj.opponent === 'string' ? obj.opponent.trim() : '';
    if (!date || !opponent) return;

    const rawLoc = String(obj.location ?? 'home').trim().toLowerCase();
    const location: BearsGameLocation =
      rawLoc === 'away' || rawLoc === '@' ? 'away' : 'home';

    const kickoffTime =
      typeof obj.kickoffTime === 'string' && obj.kickoffTime.trim()
        ? obj.kickoffTime.trim()
        : typeof obj.time === 'string' && obj.time.trim()
          ? obj.time.trim()
          : 'TBD';

    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `bears-${date}-${idx}`;
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const rawSource = typeof obj.source === 'string' ? obj.source.trim() : '';
    const source: BearsGameSource | undefined =
      rawSource === 'espn' || rawSource === 'fallback' || rawSource === 'custom'
        ? rawSource
        : undefined;

    const espnEventId =
      typeof obj.espnEventId === 'string' && obj.espnEventId.trim()
        ? obj.espnEventId.trim()
        : undefined;

    const seasonType =
      obj.seasonType === 'pre' ||
      obj.seasonType === 'reg' ||
      obj.seasonType === 'post'
        ? obj.seasonType
        : undefined;

    const score =
      typeof obj.score === 'string' && obj.score.trim()
        ? obj.score.trim()
        : undefined;

    const rawStatus =
      typeof obj.status === 'string' ? obj.status.trim().toLowerCase() : '';
    const status: BearsGameStatus | undefined =
      rawStatus === 'upcoming' || rawStatus === 'live' || rawStatus === 'final'
        ? (rawStatus as BearsGameStatus)
        : undefined;

    const watched =
      typeof obj.watched === 'boolean' ? obj.watched : undefined;
    const deleted = Boolean(obj.deleted);

    games.push({
      id,
      date,
      opponent,
      location,
      kickoffTime,
      ...(score ? { score } : {}),
      ...(status ? { status } : {}),
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt.trim()
          ? obj.createdAt.trim()
          : now,
      ...(source ? { source } : {}),
      ...(espnEventId ? { espnEventId } : {}),
      ...(seasonType ? { seasonType } : {}),
      ...(typeof watched === 'boolean' ? { watched } : {}),
      ...(deleted ? { deleted: true } : {}),
    });
  });

  games.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.kickoffTime.localeCompare(b.kickoffTime) ||
      a.opponent.localeCompare(b.opponent)
  );

  return games;
}

export function hydrateCalendarState(
  rawScheduled: unknown,
  rawBirthdays: unknown,
  rawBearsGames?: unknown
): CalendarSyncState {
  const scheduledDates: Record<string, ScheduledDayPlan> = {};
  const now = new Date().toISOString();

  const parsedScheduled = parseMaybeJson(rawScheduled);

  if (Array.isArray(parsedScheduled)) {
    for (const rawEntry of parsedScheduled) {
      const entry = parseMaybeJson(rawEntry);
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const obj = entry as Record<string, unknown>;
      const dateKey = normalizeDateKey(obj.date ?? obj.dateKey);
      ingestCalendarPlanObject(dateKey, obj, scheduledDates, now);
    }
  } else if (parsedScheduled && typeof parsedScheduled === 'object') {
    for (const [rawKey, value] of Object.entries(
      parsedScheduled as Record<string, unknown>
    )) {
      const dateKey = normalizeDateKey(rawKey);
      const parsedVal = parseMaybeJson(value);
      if (!dateKey || !parsedVal || typeof parsedVal !== 'object') continue;
      ingestCalendarPlanObject(
        dateKey,
        parsedVal as Record<string, unknown>,
        scheduledDates,
        now
      );
    }
  }

  const birthdays: CalendarBirthday[] = [];
  const seenBirthdayIds = new Set<string>();
  const seenBirthdayKeys = new Set<string>();
  const parsedBirthdays = parseMaybeJson(rawBirthdays);

  if (Array.isArray(parsedBirthdays)) {
    parsedBirthdays.forEach((raw, idx) => {
      const item = parseMaybeJson(raw);
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      const month = Math.trunc(Number(obj.month));
      const day = Math.trunc(Number(obj.day));
      if (!name || month < 1 || month > 12 || day < 1 || day > 31) return;

      const rawStartYear = obj.startYear;
      const parsedStartYear =
        rawStartYear !== undefined &&
        rawStartYear !== null &&
        String(rawStartYear).trim() !== ''
          ? Math.trunc(Number(rawStartYear))
          : NaN;
      const startYear =
        Number.isFinite(parsedStartYear) &&
        parsedStartYear >= 1800 &&
        parsedStartYear <= 2200
          ? parsedStartYear
          : undefined;

      const id =
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : `bday-${month}-${day}-${idx}`;
      const dedupeKey = `${month}-${day}|${name.toLowerCase().replace(/\s+/g, ' ')}`;
      if (seenBirthdayIds.has(id) || seenBirthdayKeys.has(dedupeKey)) return;
      seenBirthdayIds.add(id);
      seenBirthdayKeys.add(dedupeKey);

      birthdays.push({
        id,
        name,
        month,
        day,
        ...(typeof startYear === 'number' ? { startYear } : {}),
        createdAt:
          typeof obj.createdAt === 'string' && obj.createdAt.trim()
            ? obj.createdAt.trim()
            : now,
      });
    });
  }

  birthdays.sort(
    (a, b) => a.month - b.month || a.day - b.day || a.name.localeCompare(b.name)
  );

  const bearsGames = hydrateBearsGames(rawBearsGames);

  return { scheduledDates, birthdays, bearsGames };
}

export function loadCalendarFromStorage(): CalendarSyncState {
  if (typeof window === 'undefined') {
    return {
      scheduledDates: {},
      birthdays: [],
      bearsGames: [],
    };
  }
  try {
    const raw = window.localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (!raw) {
      return {
        scheduledDates: {},
        birthdays: [],
        bearsGames: [],
      };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return hydrateCalendarState(
      parsed.scheduledDates,
      parsed.birthdays,
      parsed.bearsGames
    );
  } catch {
    return {
      scheduledDates: {},
      birthdays: [],
      bearsGames: [],
    };
  }
}

export function saveCalendarToStorage(state: CalendarSyncState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CALENDAR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function hydrateDismissedIds(raw: unknown): number[] {
  let candidate: unknown = parseMaybeJson(raw);

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed) return [];
    candidate = trimmed
      .split(/[\s,|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  if (!Array.isArray(candidate)) return [];

  const seen = new Set<number>();
  const result: number[] = [];

  for (const entry of candidate) {
    let idNum = NaN;
    if (typeof entry === 'number') {
      idNum = entry;
    } else if (typeof entry === 'string' && entry.trim() !== '') {
      idNum = Number(entry.trim());
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      idNum = Number(obj.id ?? obj.movieId ?? obj.tmdbId);
    }

    const intId = Math.trunc(idNum);
    if (Number.isFinite(intId) && intId > 0 && !seen.has(intId)) {
      seen.add(intId);
      result.push(intId);
    }
  }

  return result;
}

export function loadDismissedIdsFromStorage(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return [];
    return hydrateDismissedIds(raw);
  } catch {
    return [];
  }
}

export function saveDismissedIdsToStorage(ids: number[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function generateFolderId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 24);
  return `${slug || 'folder'}-${Date.now().toString(36)}`;
}

export function buildFolderCsv(folder: WatchlistFolder): string {
  const headers = [
    'Title',
    'TMDB ID',
    'Folder',
    'Pinned',
    'Sort Order',
    'US Release Date',
    'MPA Rating',
    'TMDB Score (%)',
    'Watched Date',
    'Holiday Tag',
    'US Streaming Providers',
    'Updated At',
  ];

  const escapeCsv = (value: string | number | boolean | null | undefined): string => {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = folder.items.map((entry) => [
    entry.item.title,
    entry.item.id,
    folder.name,
    entry.pinned ? 'TRUE' : 'FALSE',
    entry.sortOrder,
    entry.item.usReleaseDate,
    entry.item.mpaRating ?? 'NR',
    entry.item.scorePercent ?? '',
    entry.watchedDate,
    entry.holiday,
    entry.item.watchProviders.stream.map((p) => p.provider_name).join(' | '),
    entry.updatedAt,
  ]);

  return [
    headers.map(escapeCsv).join(','),
    ...rows.map((row) => row.map(escapeCsv).join(',')),
  ].join('\n');
}
