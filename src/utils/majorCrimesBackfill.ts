import type {
  BearsGame,
  CalendarBirthday,
  ScheduledDayPlan,
  ScheduledShowSlot,
  TvmazeShow,
} from '../types/movie';
import {
  DEFAULT_BEARS_GAMES,
  formatDateKey,
  getUSHolidaysMapForYear,
  parseDateKey,
  shiftDateKeyByDays,
} from './calendarDates';

/**
 * Official Major Crimes season episode counts (105 total episodes across 6 seasons).
 */
export const MAJOR_CRIMES_SEASON_COUNTS: ReadonlyArray<{
  season: number;
  episodes: number;
}> = [
  { season: 1, episodes: 10 },
  { season: 2, episodes: 19 },
  { season: 3, episodes: 19 },
  { season: 4, episodes: 23 },
  { season: 5, episodes: 21 },
  { season: 6, episodes: 13 },
];

export const MAJOR_CRIMES_TOTAL_EPISODES = 105;
export const MAJOR_CRIMES_EPISODE_RUNTIME_MINUTES = 45;
const FALLBACK_MAJOR_CRIMES_TVMAZE_ID = 185;

export interface MajorCrimesEpisodeRef {
  season: number;
  episode: number;
}

export interface MajorCrimesBackfillResult {
  nextScheduledDates: Record<string, ScheduledDayPlan>;
  addedEpisodesCount: number;
  addedDaysCount: number;
  markedExistingWatchedCount: number;
  totalLoggedEpisodes: number;
  earliestAddedDateKey: string | null;
  latestAddedDateKey: string | null;
  finalTripleDateKey: string | null;
  majorCrimesShowId: number;
}

function getNthWeekdayOfMonth(
  year: number,
  month1Based: number,
  weekday0Sun: number,
  nth: number
): string {
  const firstDow = new Date(year, month1Based - 1, 1, 12, 0, 0).getDay();
  const offset = (weekday0Sun - firstDow + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return formatDateKey(year, month1Based, day);
}

function getLastWeekdayOfMonth(
  year: number,
  month1Based: number,
  weekday0Sun: number
): string {
  const lastDate = new Date(year, month1Based, 0, 12, 0, 0);
  const lastDow = lastDate.getDay();
  const backOffset = (lastDow - weekday0Sun + 7) % 7;
  const day = lastDate.getDate() - backOffset;
  return formatDateKey(year, month1Based, day);
}

const extendedHolidaysCache = new Map<number, Set<string>>();

/**
 * Full set of US Holidays (calendar holidays + US federal holidays) for a given year:
 * New Year's Day, MLK Day, Valentine's Day, Presidents' Day, St. Patrick's Day,
 * Easter Sunday, Memorial Day, Juneteenth, 4th of July, Labor Day,
 * Columbus / Indigenous Peoples' Day (2nd Mon Oct), Halloween (Oct 31),
 * Veterans Day (Nov 11), Thanksgiving (4th Thu Nov), and Christmas Day (Dec 25).
 */
export function getExtendedUSHolidaysSetForYear(year: number): Set<string> {
  const cached = extendedHolidaysCache.get(year);
  if (cached) return cached;

  const set = new Set<string>(getUSHolidaysMapForYear(year).keys());
  // MLK Jr. Day: 3rd Monday of January
  set.add(getNthWeekdayOfMonth(year, 1, 1, 3));
  // Presidents' Day: 3rd Monday of February
  set.add(getNthWeekdayOfMonth(year, 2, 1, 3));
  // Memorial Day: Last Monday of May
  set.add(getLastWeekdayOfMonth(year, 5, 1));
  // Juneteenth: June 19
  set.add(formatDateKey(year, 6, 19));
  // Labor Day: 1st Monday of September
  set.add(getNthWeekdayOfMonth(year, 9, 1, 1));
  // Columbus Day / Indigenous Peoples' Day: 2nd Monday of October
  set.add(getNthWeekdayOfMonth(year, 10, 1, 2));
  // Veterans Day: November 11
  set.add(formatDateKey(year, 11, 11));

  extendedHolidaysCache.set(year, set);
  return set;
}

function isMajorCrimesSlot(
  slot: ScheduledShowSlot | null | undefined,
  knownShowId: number | null
): slot is ScheduledShowSlot {
  if (!slot) return false;
  if (knownShowId !== null && slot.showId === knownShowId) return true;
  return slot.name.trim().toLowerCase() === 'major crimes';
}

function episodeKey(season: number, episode: number): string {
  return `S${season}E${episode}`;
}

function buildAllMajorCrimesTriples(): MajorCrimesEpisodeRef[][] {
  const allEpisodes: MajorCrimesEpisodeRef[] = [];
  for (const { season, episodes } of MAJOR_CRIMES_SEASON_COUNTS) {
    for (let ep = 1; ep <= episodes; ep++) {
      allEpisodes.push({ season, episode: ep });
    }
  }
  const triples: MajorCrimesEpisodeRef[][] = [];
  for (let i = 0; i < allEpisodes.length; i += 3) {
    triples.push(allEpisodes.slice(i, i + 3));
  }
  return triples;
}

interface ResolvedShowMeta {
  showId: number;
  name: string;
  imageMedium: string | null;
  network: string;
  status: string;
  rating: number | null;
}

function resolveMajorCrimesMeta(
  activeShows: TvmazeShow[],
  scheduledDates: Record<string, ScheduledDayPlan>
): ResolvedShowMeta {
  const fromActive = activeShows.find(
    (s) => s.name.trim().toLowerCase() === 'major crimes'
  );
  if (fromActive) {
    return {
      showId: fromActive.id,
      name: fromActive.name,
      imageMedium: fromActive.imageMedium ?? null,
      network: fromActive.network || 'TNT',
      status: fromActive.status || 'Ended',
      rating: fromActive.rating ?? null,
    };
  }

  // Fallback to any existing Major Crimes calendar slot to preserve exact showId & poster
  for (const plan of Object.values(scheduledDates)) {
    if (!plan?.showSlots) continue;
    for (const slot of plan.showSlots) {
      if (slot && slot.name.trim().toLowerCase() === 'major crimes') {
        return {
          showId: slot.showId,
          name: slot.name,
          imageMedium: slot.imageMedium ?? null,
          network: slot.network || 'TNT',
          status: slot.status || 'Ended',
          rating: slot.rating ?? null,
        };
      }
    }
  }

  return {
    showId: FALLBACK_MAJOR_CRIMES_TVMAZE_ID,
    name: 'Major Crimes',
    imageMedium: null,
    network: 'TNT',
    status: 'Ended',
    rating: 7.7,
  };
}

function buildMajorCrimesSlot(
  dateKey: string,
  slotIndex: number,
  ep: MajorCrimesEpisodeRef,
  meta: ResolvedShowMeta
): ScheduledShowSlot {
  return {
    slotId: `${dateKey}-slot${slotIndex}-mc-s${ep.season}e${ep.episode}`,
    showId: meta.showId,
    name: meta.name,
    imageMedium: meta.imageMedium,
    network: meta.network,
    status: meta.status,
    season: ep.season,
    episode: ep.episode,
    rating: meta.rating,
    runtime: MAJOR_CRIMES_EPISODE_RUNTIME_MINUTES,
    watched: true,
    watchedDate: dateKey,
  };
}

/**
 * Builds the complete backfilled `scheduledDates` map for Major Crimes (all 105 episodes):
 * - Anchors `2026-11-29` at `S5 E14–E16` and `2026-11-28` at `S5 E11–E13`.
 * - Walks backward from `2026-11-28` down to `S1 E1` (84 episodes across 28 eligible nights,
 *   3 episodes per night in chronological order).
 * - Also fills `S6 E11, S6 E12, S6 E13` on `2026-12-06` (or the next eligible non-restricted
 *   day after Dec 5) and any missing episodes between Nov 29 and Dec 5 so all 105 episodes
 *   are logged and marked `watched: true` with `45m` runtime each.
 * - Strictly skips Fridays, the 15th of any month, US Holidays, Chicago Bears Game Days,
 *   Birthdays, and any date that already has movies or shows scheduled.
 */
export function buildMajorCrimesBackfillPlan(params: {
  scheduledDates: Record<string, ScheduledDayPlan>;
  birthdays: CalendarBirthday[];
  bearsGames: BearsGame[];
  activeShows: TvmazeShow[];
}): MajorCrimesBackfillResult {
  const { scheduledDates, birthdays, bearsGames, activeShows } = params;
  const nowIso = new Date().toISOString();
  const meta = resolveMajorCrimesMeta(activeShows, scheduledDates);

  // Build quick lookup sets for restricted dates (always include non-deleted DEFAULT_BEARS_GAMES)
  const deletedBearsDates = new Set<string>();
  const bearsGameDates = new Set<string>();
  for (const game of bearsGames) {
    if (!game || !game.date) continue;
    if (game.deleted) {
      deletedBearsDates.add(game.date);
    } else {
      bearsGameDates.add(game.date);
    }
  }
  for (const defGame of DEFAULT_BEARS_GAMES) {
    if (defGame.date && !deletedBearsDates.has(defGame.date)) {
      bearsGameDates.add(defGame.date);
    }
  }

  const birthdayMonthDays = new Set<string>();
  for (const b of birthdays) {
    birthdayMonthDays.add(`${b.month}-${b.day}`);
  }

  // Clone scheduledDates, mark all existing Major Crimes slots as watched (45m),
  // and record which (season, episode) pairs already exist on the calendar.
  const nextScheduledDates: Record<string, ScheduledDayPlan> = {};
  const existingEpisodeDates = new Map<string, string>();
  let markedExistingWatchedCount = 0;

  for (const [dateKey, plan] of Object.entries(scheduledDates)) {
    if (!plan) continue;
    let planModified = false;
    const nextShowSlots = plan.showSlots
      ? plan.showSlots.map((slot) => {
          if (!isMajorCrimesSlot(slot, meta.showId)) return slot;
          if (slot.season !== null && slot.episode !== null) {
            existingEpisodeDates.set(
              episodeKey(slot.season, slot.episode),
              dateKey
            );
          }
          const needsWatch = slot.watched !== true;
          const needsRuntime =
            typeof slot.runtime !== 'number' || slot.runtime <= 0;
          const needsWatchedDate = !slot.watchedDate;
          if (needsWatch || needsRuntime || needsWatchedDate) {
            planModified = true;
            if (needsWatch) markedExistingWatchedCount += 1;
            return {
              ...slot,
              runtime: needsRuntime
                ? MAJOR_CRIMES_EPISODE_RUNTIME_MINUTES
                : slot.runtime,
              watched: true,
              watchedDate: slot.watchedDate || dateKey,
            };
          }
          return slot;
        })
      : undefined;

    nextScheduledDates[dateKey] = planModified
      ? {
          ...plan,
          showSlots: nextShowSlots,
          updatedAt: nowIso,
        }
      : plan;
  }

  const hasAnyScheduledContent = (dateKey: string): boolean => {
    const plan = nextScheduledDates[dateKey];
    if (!plan) return false;
    if (plan.slots.some(Boolean)) return true;
    if (plan.showSlots && plan.showSlots.some(Boolean)) return true;
    return false;
  };

  const isRestrictedDate = (dateKey: string): boolean => {
    const { year, month, day, date } = parseDateKey(dateKey);
    // 1. Fridays
    if (date.getDay() === 5) return true;
    // 2. 15th of any month
    if (day === 15) return true;
    // 3. Any US Holiday (calendar + federal holidays)
    if (getExtendedUSHolidaysSetForYear(year).has(dateKey)) return true;
    // 4. Any Chicago Bears Game Day
    if (bearsGameDates.has(dateKey)) return true;
    // 5. Any Birthday
    if (birthdayMonthDays.has(`${month}-${day}`)) return true;
    // 6. Any date that already has movies or shows scheduled
    if (hasAnyScheduledContent(dateKey)) return true;
    return false;
  };

  let addedEpisodesCount = 0;
  let addedDaysCount = 0;
  let earliestAddedDateKey: string | null = null;
  let latestAddedDateKey: string | null = null;
  let finalTripleDateKey: string | null = null;

  const assignEpisodesToDate = (
    dateKey: string,
    episodes: MajorCrimesEpisodeRef[]
  ) => {
    const showSlots: Array<ScheduledShowSlot | null> = [null, null, null];
    for (let i = 0; i < Math.min(3, episodes.length); i++) {
      const ep = episodes[i];
      showSlots[i] = buildMajorCrimesSlot(dateKey, i, ep, meta);
      existingEpisodeDates.set(episodeKey(ep.season, ep.episode), dateKey);
    }

    nextScheduledDates[dateKey] = {
      date: dateKey,
      mode: 'shows',
      slots: [null, null, null],
      showSlots,
      updatedAt: nowIso,
    };

    addedDaysCount += 1;
    addedEpisodesCount += Math.min(3, episodes.length);
    if (!earliestAddedDateKey || dateKey < earliestAddedDateKey) {
      earliestAddedDateKey = dateKey;
    }
    if (!latestAddedDateKey || dateKey > latestAddedDateKey) {
      latestAddedDateKey = dateKey;
    }
  };

  const findNextEligibleDate = (
    startDateKey: string,
    stepDays: -1 | 1,
    maxSteps = 400
  ): string | null => {
    let candidate = startDateKey;
    for (let i = 0; i < maxSteps; i++) {
      if (!isRestrictedDate(candidate)) {
        return candidate;
      }
      candidate = shiftDateKeyByDays(candidate, stepDays);
    }
    return null;
  };

  const triples = buildAllMajorCrimesTriples();
  // triples[0..27]  => 28 nights (84 eps): S1 E1–E3 through S5 E11–E13
  // triples[28]     => Anchor Nov 29, 2026: S5 E14–E16
  // triples[29..33] => S5 E17–E19 through S6 E8–E10
  // triples[34]     => Finale triple: S6 E11–E13 (Dec 6, 2026 or next eligible day after Dec 5)

  // 1. Anchor Nov 29, 2026 (S5 E14, S5 E15, S5 E16) if missing
  const anchorNov29Triple = triples[28];
  const missingNov29 = anchorNov29Triple.filter(
    (ep) => !existingEpisodeDates.has(episodeKey(ep.season, ep.episode))
  );
  if (missingNov29.length > 0) {
    const targetNov29 = findNextEligibleDate('2026-11-29', 1, 60);
    if (targetNov29) {
      assignEpisodesToDate(targetNov29, missingNov29);
    }
  }

  // 2. Walk backward day-by-day from 2026-11-28 (S5 E11–E13) down to S1 E1–E3
  let backwardCursor = '2026-11-28';
  for (let idx = 27; idx >= 0; idx--) {
    const triple = triples[idx];
    const missing = triple.filter(
      (ep) => !existingEpisodeDates.has(episodeKey(ep.season, ep.episode))
    );

    if (missing.length === 0) {
      // Triple already exists on calendar; keep cursor strictly before its earliest date
      for (const ep of triple) {
        const existingDate = existingEpisodeDates.get(
          episodeKey(ep.season, ep.episode)
        );
        if (existingDate && existingDate <= backwardCursor) {
          backwardCursor = shiftDateKeyByDays(existingDate, -1);
        }
      }
      continue;
    }

    const assignedDate = findNextEligibleDate(backwardCursor, -1, 400);
    if (!assignedDate) break;
    assignEpisodesToDate(assignedDate, missing);
    backwardCursor = shiftDateKeyByDays(assignedDate, -1);
  }

  // 3. Walk forward after Nov 29 for S5 E17–E19 through S6 E11–E13
  let forwardCursor = '2026-11-30';
  for (let idx = 29; idx < triples.length; idx++) {
    const triple = triples[idx];
    const isFinalTriple = idx === triples.length - 1; // S6 E11, S6 E12, S6 E13
    const missing = triple.filter(
      (ep) => !existingEpisodeDates.has(episodeKey(ep.season, ep.episode))
    );

    if (missing.length === 0) {
      for (const ep of triple) {
        const existingDate = existingEpisodeDates.get(
          episodeKey(ep.season, ep.episode)
        );
        if (existingDate) {
          if (isFinalTriple) {
            finalTripleDateKey = existingDate;
          }
          const dayAfter = shiftDateKeyByDays(existingDate, 1);
          if (dayAfter > forwardCursor) {
            forwardCursor = dayAfter;
          }
        }
      }
      continue;
    }

    // For S6 E11–E13, start on Dec 6, 2026 (or next eligible non-restricted day after Dec 5)
    if (isFinalTriple && forwardCursor < '2026-12-06') {
      forwardCursor = '2026-12-06';
    }

    const assignedDate = findNextEligibleDate(forwardCursor, 1, 180);
    if (!assignedDate) break;
    assignEpisodesToDate(assignedDate, missing);
    if (isFinalTriple) {
      finalTripleDateKey = assignedDate;
    }
    forwardCursor = shiftDateKeyByDays(assignedDate, 1);
  }

  return {
    nextScheduledDates,
    addedEpisodesCount,
    addedDaysCount,
    markedExistingWatchedCount,
    totalLoggedEpisodes: existingEpisodeDates.size,
    earliestAddedDateKey,
    latestAddedDateKey,
    finalTripleDateKey,
    majorCrimesShowId: meta.showId,
  };
}
