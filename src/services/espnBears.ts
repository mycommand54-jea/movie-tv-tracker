import type { BearsGame, BearsGameLocation } from '../types/movie';
import { DEFAULT_BEARS_GAMES } from '../utils/calendarDates';

export const ESPN_BEARS_SCHEDULE_BASE_URL =
  'https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/chi/schedule';

export const ESPN_BEARS_CACHE_KEY = 'reeltrack_espn_bears_schedule_v1';

interface EspnBearsCachePayload {
  fetchedAt: string;
  games: BearsGame[];
}

interface EspnCompetitor {
  id?: string;
  homeAway?: string;
  team?: {
    id?: string;
    abbreviation?: string;
    shortDisplayName?: string;
    nickname?: string;
    name?: string;
    displayName?: string;
  };
}

interface EspnCompetition {
  id?: string;
  date?: string;
  timeValid?: boolean;
  competitors?: EspnCompetitor[];
  status?: {
    type?: {
      shortDetail?: string;
      detail?: string;
    };
  };
}

interface EspnEvent {
  id?: string;
  date?: string;
  timeValid?: boolean;
  seasonType?: {
    type?: number;
    abbreviation?: string;
  };
  competitions?: EspnCompetition[];
}

interface EspnScheduleResponse {
  events?: EspnEvent[];
}

const chicagoDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const easternDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const chicagoTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function extractYmdFromParts(
  parts: Intl.DateTimeFormatPart[]
): string | null {
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) return null;
  return `${year}-${month}-${day}`;
}

/**
 * Converts an ESPN ISO UTC event timestamp into a US Central Time (`America/Chicago`)
 * calendar date (`YYYY-MM-DD`) and formatted kickoff time (`12:00 PM`, `7:20 PM`, or `TBD`).
 *
 * When `timeValid` is `false` (unscheduled / flex Week 18 or playoff TBD games), ESPN
 * anchors the ISO timestamp to midnight US Eastern (`05:00Z` / `04:00Z`), so we read
 * the calendar day in `America/New_York` to prevent shifting backward by 1 day into Saturday.
 */
export function parseEspnCentralDateTime(
  isoDate: string,
  timeValid: boolean,
  statusShortDetail?: string
): { date: string; kickoffTime: string } | null {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;

  const isTbd =
    !timeValid ||
    (typeof statusShortDetail === 'string' &&
      statusShortDetail.trim().toUpperCase() === 'TBD');

  if (isTbd) {
    const dateKey =
      extractYmdFromParts(easternDateFormatter.formatToParts(parsed)) ??
      isoDate.slice(0, 10);
    return {
      date: dateKey,
      kickoffTime: 'TBD',
    };
  }

  const dateKey = extractYmdFromParts(
    chicagoDateFormatter.formatToParts(parsed)
  );
  if (!dateKey) return null;

  const kickoffTime = chicagoTimeFormatter
    .format(parsed)
    .replace(/\s+/g, ' ')
    .trim();

  return {
    date: dateKey,
    kickoffTime: kickoffTime || 'TBD',
  };
}

function parseEspnScheduleEvents(
  payload: unknown,
  fallbackSeasonType: 'reg' | 'post'
): BearsGame[] {
  if (!payload || typeof payload !== 'object') return [];
  const events = (payload as EspnScheduleResponse).events;
  if (!Array.isArray(events)) return [];

  const games: BearsGame[] = [];
  const now = new Date().toISOString();

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const comp = Array.isArray(ev.competitions) ? ev.competitions[0] : undefined;
    const isoDate =
      (typeof comp?.date === 'string' && comp.date) ||
      (typeof ev.date === 'string' && ev.date) ||
      '';
    if (!isoDate) continue;

    const competitors = Array.isArray(comp?.competitors)
      ? comp.competitors
      : [];
    if (competitors.length < 2) continue;

    const bearsComp = competitors.find(
      (c) =>
        c?.id === '3' ||
        c?.team?.id === '3' ||
        c?.team?.abbreviation?.toUpperCase() === 'CHI'
    );
    if (!bearsComp) continue;

    const oppComp = competitors.find((c) => c !== bearsComp);
    const opponent =
      oppComp?.team?.shortDisplayName?.trim() ||
      oppComp?.team?.nickname?.trim() ||
      oppComp?.team?.name?.trim() ||
      oppComp?.team?.displayName?.trim() ||
      'TBD';

    const location: BearsGameLocation =
      bearsComp.homeAway === 'away' ? 'away' : 'home';

    const timeValid =
      comp?.timeValid !== undefined
        ? Boolean(comp.timeValid)
        : ev.timeValid !== undefined
          ? Boolean(ev.timeValid)
          : true;

    const parsedDateTime = parseEspnCentralDateTime(
      isoDate,
      timeValid,
      comp?.status?.type?.shortDetail
    );
    if (!parsedDateTime) continue;

    const espnEventId = String(ev.id ?? comp?.id ?? '').trim();
    const id = espnEventId
      ? `espn-${espnEventId}`
      : `espn-${parsedDateTime.date}-${opponent.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

    const seasonType: 'reg' | 'post' =
      ev.seasonType?.type === 3 || fallbackSeasonType === 'post'
        ? 'post'
        : 'reg';

    games.push({
      id,
      espnEventId: espnEventId || undefined,
      date: parsedDateTime.date,
      opponent,
      location,
      kickoffTime: parsedDateTime.kickoffTime,
      createdAt: now,
      source: 'espn',
      seasonType,
    });
  }

  return games;
}

/**
 * Fetches live Chicago Bears regular-season and playoff schedules from ESPN's public
 * NFL team schedule API across the current NFL season and next NFL season, caching
 * the normalized games in `localStorage` for instant loads and offline resilience.
 */
export async function fetchEspnBearsSchedule(
  signal?: AbortSignal
): Promise<{ games: BearsGame[]; fetchedAt: string }> {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-12
  // NFL seasons span Sept (year N) through Feb (year N+1)
  const activeNflSeason = currentMonth <= 2 ? currentYear - 1 : currentYear;

  const queries: Array<{ season: number; seasontype: 2 | 3 }> = [
    { season: activeNflSeason, seasontype: 2 },
    { season: activeNflSeason, seasontype: 3 },
    { season: activeNflSeason + 1, seasontype: 2 },
    { season: activeNflSeason + 1, seasontype: 3 },
  ];

  const settled = await Promise.allSettled(
    queries.map(async ({ season, seasontype }) => {
      const url = `${ESPN_BEARS_SCHEDULE_BASE_URL}?season=${season}&seasontype=${seasontype}`;
      const res = await fetch(url, { signal });
      if (!res.ok) {
        throw new Error(`ESPN API returned ${res.status}`);
      }
      const data: unknown = await res.json();
      return parseEspnScheduleEvents(data, seasontype === 3 ? 'post' : 'reg');
    })
  );

  let anySucceeded = false;
  const byId = new Map<string, BearsGame>();

  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    anySucceeded = true;
    for (const game of result.value) {
      byId.set(game.id, game);
    }
  }

  if (!anySucceeded) {
    throw new Error('Unable to reach ESPN schedule API');
  }

  const games = Array.from(byId.values()).sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.kickoffTime.localeCompare(b.kickoffTime) ||
      a.opponent.localeCompare(b.opponent)
  );

  const fetchedAt = new Date().toISOString();
  saveCachedEspnBearsGames(games, fetchedAt);

  return { games, fetchedAt };
}

export function loadCachedEspnBearsGames(): {
  games: BearsGame[];
  fetchedAt: string | null;
} {
  if (typeof window === 'undefined') {
    return { games: [], fetchedAt: null };
  }
  try {
    const raw = window.localStorage.getItem(ESPN_BEARS_CACHE_KEY);
    if (!raw) return { games: [], fetchedAt: null };
    const parsed = JSON.parse(raw) as Partial<EspnBearsCachePayload>;
    if (!Array.isArray(parsed.games)) {
      return { games: [], fetchedAt: null };
    }
    const valid = parsed.games.filter(
      (g): g is BearsGame =>
        Boolean(g) &&
        typeof g.id === 'string' &&
        typeof g.date === 'string' &&
        typeof g.opponent === 'string'
    );
    return {
      games: valid,
      fetchedAt: typeof parsed.fetchedAt === 'string' ? parsed.fetchedAt : null,
    };
  } catch {
    return { games: [], fetchedAt: null };
  }
}

export function saveCachedEspnBearsGames(
  games: BearsGame[],
  fetchedAt: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: EspnBearsCachePayload = { fetchedAt, games };
    window.localStorage.setItem(ESPN_BEARS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function makeDateOpponentKey(date: string, opponent: string): string {
  return `${date}|${opponent.trim().toLowerCase()}`;
}

/**
 * Checks if a legacy stored `BearsGame` entry (saved before live ESPN sync existed)
 * is an unmodified copy of one of the 5 built-in fallback games.
 */
export function isUnmodifiedDefaultBearsGame(game: BearsGame): boolean {
  if (game.deleted || game.source === 'custom') return false;
  return DEFAULT_BEARS_GAMES.some(
    (def) =>
      def.id === game.id &&
      def.date === game.date &&
      def.opponent.toLowerCase() === game.opponent.trim().toLowerCase() &&
      def.location === game.location &&
      def.kickoffTime.trim() === game.kickoffTime.trim()
  );
}

/**
 * Merges three layers cleanly into the final sorted list of visible Chicago Bears games:
 * 1. Live ESPN schedule games (from API or offline localStorage cache)
 * 2. Built-in 2026–2027 fallback games (included for any date/matchup not already covered by ESPN)
 * 3. User custom games, edits, and deletions (`userOverrides` persisted in localStorage & Google Sheets)
 *
 * User edits override matching ESPN/fallback games, user deletions suppress them persistently
 * across reloads and devices, and unmodified legacy fallback copies never duplicate ESPN games.
 */
export function mergeBearsGames(
  espnGames: BearsGame[],
  userOverrides: BearsGame[]
): BearsGame[] {
  // Step 1: Build base schedule from live ESPN games + any uncovered built-in fallback games
  const baseGames: BearsGame[] = espnGames.map((g) => ({
    ...g,
    source: 'espn',
  }));
  const espnKeySet = new Set<string>(
    baseGames.map((g) => makeDateOpponentKey(g.date, g.opponent))
  );
  const espnDateSet = new Set<string>(baseGames.map((g) => g.date));

  for (const fallback of DEFAULT_BEARS_GAMES) {
    const key = makeDateOpponentKey(fallback.date, fallback.opponent);
    if (!espnKeySet.has(key) && !espnDateSet.has(fallback.date)) {
      baseGames.push({ ...fallback, source: 'fallback' });
    }
  }

  // Step 2: Index user overrides (ignore unmodified legacy default copies so live ESPN stays fresh)
  const activeOverrides = userOverrides.filter(
    (g) => !isUnmodifiedDefaultBearsGame(g)
  );

  const overrideById = new Map<string, BearsGame>();
  const overrideByEspnId = new Map<string, BearsGame>();
  const overrideByDateOpp = new Map<string, BearsGame>();

  for (const ov of activeOverrides) {
    overrideById.set(ov.id, ov);
    if (ov.espnEventId) {
      overrideByEspnId.set(ov.espnEventId, ov);
    }
    overrideByDateOpp.set(makeDateOpponentKey(ov.date, ov.opponent), ov);
  }

  // Step 3: Apply user overrides/deletions onto base games
  const result: BearsGame[] = [];
  const consumedOverrideIds = new Set<string>();

  for (const base of baseGames) {
    const matchedOverride =
      overrideById.get(base.id) ??
      (base.espnEventId ? overrideByEspnId.get(base.espnEventId) : undefined) ??
      overrideByDateOpp.get(makeDateOpponentKey(base.date, base.opponent));

    if (matchedOverride) {
      consumedOverrideIds.add(matchedOverride.id);
      if (!matchedOverride.deleted) {
        result.push({
          ...matchedOverride,
          source: matchedOverride.source ?? 'custom',
        });
      }
    } else {
      result.push(base);
    }
  }

  // Step 4: Append all remaining custom (user-added) games that aren't deleted
  for (const ov of activeOverrides) {
    if (consumedOverrideIds.has(ov.id)) continue;
    if (ov.deleted) continue;
    result.push({
      ...ov,
      source: ov.source ?? 'custom',
    });
  }

  result.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.kickoffTime.localeCompare(b.kickoffTime) ||
      a.opponent.localeCompare(b.opponent)
  );

  return result;
}
