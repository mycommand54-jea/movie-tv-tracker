import { getCachedMovieRuntime } from '../services/tmdb';
import type {
  BearsGame,
  CalendarBirthday,
  EnrichedMovie,
  ScheduledDayPlan,
  ScheduledMovieSlot,
  ScheduledShowSlot,
  TvmazeShow,
  WatchlistFolder,
} from '../types/movie';

export type SpecialDayKind = 'birthday' | 'holiday' | 'fifteenth' | 'friday';

export interface SpecialDayBadge {
  kind: SpecialDayKind;
  label: string;
  shortLabel: string;
  holidayTag?: string;
  birthdayId?: string;
}

export const DEFAULT_BEARS_GAMES: BearsGame[] = [
  // Preseason (2026)
  {
    id: 'bears-2026-08-15',
    date: '2026-08-15',
    opponent: 'Browns',
    location: 'home',
    kickoffTime: '12:00 PM',
    score: 'W 34-10',
    status: 'final',
    seasonType: 'pre',
    source: 'fallback',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-08-22',
    date: '2026-08-22',
    opponent: 'Bengals',
    location: 'away',
    kickoffTime: '6:00 PM',
    score: 'L 9-27',
    status: 'final',
    seasonType: 'pre',
    source: 'fallback',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-08-29',
    date: '2026-08-29',
    opponent: 'Titans',
    location: 'away',
    kickoffTime: '5:00 PM',
    score: 'W 24-15',
    status: 'final',
    seasonType: 'pre',
    source: 'fallback',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  // Regular Season — Completed (10–2)
  {
    id: 'bears-2026-09-13',
    date: '2026-09-13',
    opponent: 'Panthers',
    location: 'away',
    kickoffTime: '12:00 PM',
    score: 'W 59-37',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-09-20',
    date: '2026-09-20',
    opponent: 'Vikings',
    location: 'home',
    kickoffTime: '12:00 PM',
    score: 'L 3-9',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-09-28',
    date: '2026-09-28',
    opponent: 'Eagles',
    location: 'home',
    kickoffTime: '7:15 PM',
    score: 'W 27-7',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-10-04',
    date: '2026-10-04',
    opponent: 'Jets',
    location: 'home',
    kickoffTime: '12:00 PM',
    score: 'W 23-12',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-10-11',
    date: '2026-10-11',
    opponent: 'Packers',
    location: 'away',
    kickoffTime: '3:25 PM',
    score: 'L 7-31',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-10-18',
    date: '2026-10-18',
    opponent: 'Falcons',
    location: 'away',
    kickoffTime: '12:00 PM',
    score: 'W 31-23',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-10-22',
    date: '2026-10-22',
    opponent: 'Patriots',
    location: 'home',
    kickoffTime: '7:15 PM',
    score: 'W 30-24',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-11-02',
    date: '2026-11-02',
    opponent: 'Seahawks',
    location: 'away',
    kickoffTime: '7:15 PM',
    score: 'W 34-17',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-11-08',
    date: '2026-11-08',
    opponent: 'Buccaneers',
    location: 'home',
    kickoffTime: '12:00 PM',
    score: 'W 27-24',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-11-22',
    date: '2026-11-22',
    opponent: 'Saints',
    location: 'home',
    kickoffTime: '12:00 PM',
    score: 'W 21-13',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-11-26',
    date: '2026-11-26',
    opponent: 'Lions',
    location: 'away',
    kickoffTime: '11:30 AM',
    score: 'W 39-35',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-12-06',
    date: '2026-12-06',
    opponent: 'Jaguars',
    location: 'home',
    kickoffTime: '12:00 PM',
    score: 'W 27-9',
    status: 'final',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-09-01T00:00:00.000Z',
  },
  // Regular Season — Upcoming
  {
    id: 'bears-2026-12-13',
    date: '2026-12-13',
    opponent: 'Dolphins',
    location: 'away',
    kickoffTime: '12:00 PM',
    status: 'upcoming',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-12-19',
    date: '2026-12-19',
    opponent: 'Bills',
    location: 'away',
    kickoffTime: '7:20 PM',
    status: 'upcoming',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'bears-2026-12-25',
    date: '2026-12-25',
    opponent: 'Packers',
    location: 'home',
    kickoffTime: '12:00 PM',
    status: 'upcoming',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'bears-2027-01-03',
    date: '2027-01-03',
    opponent: 'Lions',
    location: 'home',
    kickoffTime: '3:25 PM',
    status: 'upcoming',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'bears-2027-01-10',
    date: '2027-01-10',
    opponent: 'Vikings',
    location: 'away',
    kickoffTime: '12:00 PM',
    status: 'upcoming',
    seasonType: 'reg',
    source: 'fallback',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
];

export function createDefaultBearsGames(): BearsGame[] {
  return DEFAULT_BEARS_GAMES.map((g) => ({ ...g }));
}

export function formatBearsMatchupLine(game: BearsGame): string {
  const sep = game.location === 'home' ? 'vs.' : '@';
  return `Bears ${sep} ${game.opponent}`;
}

export type BearsSublineTone = 'win' | 'loss' | 'tie' | 'live' | 'upcoming';

export function getBearsBadgeSubline(game: BearsGame): {
  text: string;
  tone: BearsSublineTone;
} {
  const rawScore = (game.score ?? '').trim();
  if (rawScore) {
    const upper = rawScore.toUpperCase();
    if (game.status === 'live' || upper.startsWith('LIVE')) {
      return {
        text: upper.startsWith('LIVE') ? rawScore : `LIVE ${rawScore}`,
        tone: 'live',
      };
    }
    if (upper.startsWith('W ') || upper === 'W') {
      return { text: rawScore, tone: 'win' };
    }
    if (upper.startsWith('L ') || upper === 'L') {
      return { text: rawScore, tone: 'loss' };
    }
    if (upper.startsWith('T ') || upper === 'T') {
      return { text: rawScore, tone: 'tie' };
    }
    return { text: rawScore, tone: 'win' };
  }

  return {
    text: game.kickoffTime.trim() || 'TBD',
    tone: 'upcoming',
  };
}

export function getBearsSublineColorClass(tone: BearsSublineTone): string {
  switch (tone) {
    case 'win':
      return 'text-emerald-300 font-bold';
    case 'loss':
      return 'text-rose-300 font-bold';
    case 'live':
      return 'text-amber-300 font-bold animate-pulse';
    case 'tie':
      return 'text-slate-200 font-bold';
    case 'upcoming':
    default:
      return 'text-[#FF8C42] font-bold';
  }
}

export function formatBearsGameLabel(game: BearsGame): string {
  const matchup = formatBearsMatchupLine(game);
  const subline = getBearsBadgeSubline(game).text;
  return `${matchup} · ${subline}`;
}

export const BEARS_GAME_DURATION_MINUTES = 180; // 3 hours per completed Bears game

export function isBearsGameCompleted(
  game: BearsGame,
  todayDateKey: string = getTodayDateKey()
): boolean {
  if (game.deleted) return false;
  if (game.status === 'final') return true;
  const trimmedScore = (game.score ?? '').trim();
  if (/^(W|L|T)\b/i.test(trimmedScore)) return true;
  if (game.date && /^\d{4}-\d{2}-\d{2}$/.test(game.date) && game.date < todayDateKey) {
    return true;
  }
  return false;
}

export function isBearsGameCountedAsWatched(
  game: BearsGame,
  todayDateKey: string = getTodayDateKey()
): boolean {
  if (game.deleted) return false;
  if (game.watched === false) return false;
  if (game.watched === true) return true;
  return isBearsGameCompleted(game, todayDateKey);
}

export function getBearsGamesForDate(
  dateKey: string,
  bearsGames: BearsGame[]
): BearsGame[] {
  return bearsGames.filter((g) => g.date === dateKey);
}

export interface CalendarDayCell {
  dateKey: string; // YYYY-MM-DD
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  isCurrentMonth: boolean;
  isToday: boolean;
  badges: SpecialDayBadge[];
  bearsGames: BearsGame[];
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getTodayDateKey(): string {
  const now = new Date();
  return formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parseDateKey(dateKey: string): {
  year: number;
  month: number;
  day: number;
  date: Date;
} {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || 1;
  const day = Number(dStr) || 1;
  // Use local noon to completely avoid DST / UTC midnight date-shift issues
  const date = new Date(year, month - 1, day, 12, 0, 0);
  return { year, month, day, date };
}

export function formatLongCalendarDate(dateKey: string): string {
  const { date } = parseDateKey(dateKey);
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortCalendarDate(dateKey: string): string {
  const { date } = parseDateKey(dateKey);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getDaysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

/**
 * Anonymous Gregorian algorithm (Meeus/Jones/Butcher) for Easter Sunday.
 */
function computeEasterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

/**
 * 4th Thursday of November for US Thanksgiving.
 */
function computeUSThanksgiving(year: number): { month: number; day: number } {
  const nov1DayOfWeek = new Date(year, 10, 1, 12, 0, 0).getDay(); // 0=Sun..4=Thu
  const firstThursdayOffset = (4 - nov1DayOfWeek + 7) % 7;
  const day = 1 + firstThursdayOffset + 21; // 4th Thursday
  return { month: 11, day };
}

interface USHolidayEntry {
  dateKey: string;
  name: string;
  shortName: string;
  holidayTag: string;
}

const holidaysByYearCache = new Map<number, Map<string, USHolidayEntry>>();

export function getUSHolidaysMapForYear(
  year: number
): Map<string, USHolidayEntry> {
  const cached = holidaysByYearCache.get(year);
  if (cached) return cached;

  const easter = computeEasterSunday(year);
  const thanksgiving = computeUSThanksgiving(year);

  const list: USHolidayEntry[] = [
    {
      dateKey: formatDateKey(year, 1, 1),
      name: "New Year's Day",
      shortName: "New Year's",
      holidayTag: "New Year's",
    },
    {
      dateKey: formatDateKey(year, 2, 14),
      name: "Valentine's Day",
      shortName: "Valentine's",
      holidayTag: "Valentine's Day",
    },
    {
      dateKey: formatDateKey(year, 3, 17),
      name: "St. Patrick's Day",
      shortName: "St. Patrick's",
      holidayTag: "St. Patrick's Day",
    },
    {
      dateKey: formatDateKey(year, easter.month, easter.day),
      name: 'Easter Sunday',
      shortName: 'Easter',
      holidayTag: 'Easter',
    },
    {
      dateKey: formatDateKey(year, 7, 4),
      name: '4th of July',
      shortName: '4th of July',
      holidayTag: '4th of July',
    },
    {
      dateKey: formatDateKey(year, 10, 31),
      name: 'Halloween',
      shortName: 'Halloween',
      holidayTag: 'Halloween',
    },
    {
      dateKey: formatDateKey(year, thanksgiving.month, thanksgiving.day),
      name: 'Thanksgiving',
      shortName: 'Thanksgiving',
      holidayTag: 'Thanksgiving',
    },
    {
      dateKey: formatDateKey(year, 12, 25),
      name: 'Christmas Day',
      shortName: 'Christmas',
      holidayTag: 'Christmas',
    },
  ];

  const map = new Map<string, USHolidayEntry>();
  for (const h of list) {
    map.set(h.dateKey, h);
  }
  holidaysByYearCache.set(year, map);
  return map;
}

export interface DefaultCalendarBirthdaySeed {
  id: string;
  name: string;
  month: number;
  day: number;
  startYear: number;
}

export const DEFAULT_CALENDAR_BIRTHDAYS: ReadonlyArray<DefaultCalendarBirthdaySeed> =
  [
    {
      id: 'default-bday-jose-05-07',
      name: "Jose's Birthday",
      month: 5,
      day: 7,
      startYear: 2002,
    },
    {
      id: 'default-bday-emmanuel-07-13',
      name: "Emmanuel's Birthday",
      month: 7,
      day: 13,
      startYear: 2009,
    },
    {
      id: 'default-memorial-emmanuel-10-12',
      name: 'Emmanuel Passed Away',
      month: 10,
      day: 12,
      startYear: 2009,
    },
    {
      id: 'default-bday-angel-10-27',
      name: "Angel's Birthday",
      month: 10,
      day: 27,
      startYear: 2014,
    },
  ];

export function formatOrdinalNumber(value: number): string {
  const abs = Math.abs(Math.trunc(value));
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 13) {
    return `${value}th`;
  }
  switch (abs % 10) {
    case 1:
      return `${value}st`;
    case 2:
      return `${value}nd`;
    case 3:
      return `${value}rd`;
    default:
      return `${value}th`;
  }
}

export function normalizeBirthdayMatchKey(
  name: string,
  month: number,
  day: number
): string {
  const normalized = name
    .toLowerCase()
    .replace(/\b\d+(?:st|nd|rd|th)\s+(birthday|anniversary)\b/g, '$1')
    .replace(/\bpassed\s+away(?:\s+\d+\s+years?\s+ago)?\b/g, 'passed away')
    .replace(/\s+/g, ' ')
    .trim();
  return `${month}-${day}|${normalized}`;
}

/**
 * Formats a recurring birthday or memorial entry for a specific calendar year
 * using its optional `startYear`:
 * - "... Birthday" -> "... {ordinalAge} Birthday" (e.g., "Jose's 24th Birthday")
 * - "... Passed Away" -> "... Passed away {yearsAgo} Years ago"
 * - "... Anniversary" -> "... {ordinalYears} Anniversary"
 * - Other events with a startYear -> "{name} ({years} years)"
 */
export function formatBirthdayLabelForYear(
  birthday: Pick<CalendarBirthday, 'name' | 'startYear'>,
  year: number
): string {
  const trimmedName = birthday.name.trim();
  if (
    typeof birthday.startYear !== 'number' ||
    !Number.isFinite(birthday.startYear)
  ) {
    return trimmedName;
  }

  const diff = year - Math.trunc(birthday.startYear);
  if (diff <= 0) {
    return trimmedName;
  }

  // Birthday pattern (e.g., "Jose's Birthday" -> "Jose's 24th Birthday")
  if (/\bbirthday\b/i.test(trimmedName)) {
    const ordinal = formatOrdinalNumber(diff);
    if (/\b\d+(?:st|nd|rd|th)\s+birthday\b/i.test(trimmedName)) {
      return trimmedName.replace(
        /\b\d+(?:st|nd|rd|th)\s+(birthday)\b/i,
        `${ordinal} $1`
      );
    }
    return trimmedName.replace(/\b(birthday)\b/i, `${ordinal} $1`);
  }

  // "Passed away" memorial pattern (e.g., "Emmanuel Passed Away" -> "Emmanuel Passed away 17 Years ago")
  if (/\bpassed\s+away\b/i.test(trimmedName)) {
    const unit = diff === 1 ? 'Year' : 'Years';
    return trimmedName.replace(
      /\bpassed\s+away(?:\s+\d+\s+years?\s+ago)?\b/i,
      `Passed away ${diff} ${unit} ago`
    );
  }

  // Anniversary pattern (e.g., "Wedding Anniversary" -> "Wedding 10th Anniversary")
  if (/\banniversary\b/i.test(trimmedName)) {
    const ordinal = formatOrdinalNumber(diff);
    if (/\b\d+(?:st|nd|rd|th)\s+anniversary\b/i.test(trimmedName)) {
      return trimmedName.replace(
        /\b\d+(?:st|nd|rd|th)\s+(anniversary)\b/i,
        `${ordinal} $1`
      );
    }
    return trimmedName.replace(/\b(anniversary)\b/i, `${ordinal} $1`);
  }

  return `${trimmedName} (${diff} ${diff === 1 ? 'year' : 'years'})`;
}

export function getSpecialBadgesForDate(
  dateKey: string,
  birthdays: CalendarBirthday[]
): SpecialDayBadge[] {
  const { year, month, day, date } = parseDateKey(dateKey);
  const badges: SpecialDayBadge[] = [];

  // 1. Custom Recurring Annual Birthdays & Memorial Events
  for (const b of birthdays) {
    if (b.month === month && b.day === day) {
      const displayLabel = formatBirthdayLabelForYear(b, year);
      badges.push({
        kind: 'birthday',
        label: displayLabel,
        shortLabel: displayLabel,
        birthdayId: b.id,
      });
    }
  }

  // 2. Major US Holidays
  const holiday = getUSHolidaysMapForYear(year).get(dateKey);
  if (holiday) {
    badges.push({
      kind: 'holiday',
      label: holiday.name,
      shortLabel: holiday.shortName,
      holidayTag: holiday.holidayTag,
    });
  }

  const joseAnchorUTC = Date.UTC(2016, 6, 15);
  const cellDateUTC = Date.UTC(year, month - 1, day);
  const msPerWeek = 7 * 24 * 60 * 60 * 1000;

  // 3. 15th of Every Month (July 15 displays yearly count after 2016; all other 15ths show monthly count)
  if (day === 15) {
    if (month === 7 && year > 2016) {
      const yearsGone = year - 2016;
      const label = `Jose's gone ${yearsGone} ${yearsGone === 1 ? 'year' : 'years'}`;
      badges.push({
        kind: 'fifteenth',
        label,
        shortLabel: label,
      });
    } else if (cellDateUTC >= joseAnchorUTC) {
      const months = (year - 2016) * 12 + (month - 7);
      const label = `Jose's gone ${months} ${months === 1 ? 'month' : 'months'}`;
      badges.push({
        kind: 'fifteenth',
        label,
        shortLabel: label,
      });
    } else {
      badges.push({
        kind: 'fifteenth',
        label: '15th Marathon (3 Movies)',
        shortLabel: '15th Marathon',
      });
    }
  }

  // 4. Every Friday on or after July 15, 2016 (always stacks alongside Birthdays, US Holidays, or 15th badges)
  if (date.getDay() === 5 && cellDateUTC >= joseAnchorUTC) {
    const weeks = Math.floor((cellDateUTC - joseAnchorUTC) / msPerWeek);
    const label = `Jose's gone ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
    badges.push({
      kind: 'friday',
      label,
      shortLabel: label,
    });
  }

  return badges;
}

export function buildMonthCalendarGrid(
  year: number,
  month1Based: number,
  birthdays: CalendarBirthday[],
  bearsGames: BearsGame[] = []
): CalendarDayCell[] {
  const todayKey = getTodayDateKey();
  const firstOfMonth = new Date(year, month1Based - 1, 1, 12, 0, 0);
  const startWeekday = firstOfMonth.getDay(); // 0 (Sun) - 6 (Sat)
  const daysInMonth = getDaysInMonth(year, month1Based);

  const totalCells = startWeekday + daysInMonth <= 35 ? 35 : 42;
  const cells: CalendarDayCell[] = [];

  for (let idx = 0; idx < totalCells; idx++) {
    const dayOffset = idx - startWeekday;
    const cellDate = new Date(year, month1Based - 1, 1 + dayOffset, 12, 0, 0);
    const cYear = cellDate.getFullYear();
    const cMonth = cellDate.getMonth() + 1;
    const cDay = cellDate.getDate();
    const dateKey = formatDateKey(cYear, cMonth, cDay);

    cells.push({
      dateKey,
      year: cYear,
      month: cMonth,
      day: cDay,
      dayOfWeek: cellDate.getDay(),
      isCurrentMonth: cMonth === month1Based && cYear === year,
      isToday: dateKey === todayKey,
      badges: getSpecialBadgesForDate(dateKey, birthdays),
      bearsGames: getBearsGamesForDate(dateKey, bearsGames),
    });
  }

  return cells;
}

export function shiftDateKeyByDays(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const shifted = new Date(year, month - 1, day + deltaDays, 12, 0, 0);
  return formatDateKey(
    shifted.getFullYear(),
    shifted.getMonth() + 1,
    shifted.getDate()
  );
}

/**
 * Builds the 7-day Sunday–Saturday calendar week containing `anchorDateKey`.
 */
export function buildWeekCalendarGrid(
  anchorDateKey: string,
  birthdays: CalendarBirthday[],
  bearsGames: BearsGame[] = []
): CalendarDayCell[] {
  const todayKey = getTodayDateKey();
  const { year, month, day, date } = parseDateKey(anchorDateKey);
  const startOfWeekOffset = -date.getDay(); // Back to Sunday (0)
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < 7; i++) {
    const cellDate = new Date(
      year,
      month - 1,
      day + startOfWeekOffset + i,
      12,
      0,
      0
    );
    const cYear = cellDate.getFullYear();
    const cMonth = cellDate.getMonth() + 1;
    const cDay = cellDate.getDate();
    const dateKey = formatDateKey(cYear, cMonth, cDay);

    cells.push({
      dateKey,
      year: cYear,
      month: cMonth,
      day: cDay,
      dayOfWeek: cellDate.getDay(),
      isCurrentMonth: true,
      isToday: dateKey === todayKey,
      badges: getSpecialBadgesForDate(dateKey, birthdays),
      bearsGames: getBearsGamesForDate(dateKey, bearsGames),
    });
  }

  return cells;
}

/**
 * Formats a 7-day week range label, e.g. "Dec 6 – Dec 12, 2026" or "Dec 27, 2026 – Jan 2, 2027".
 */
export function formatWeekRangeLabel(weekCells: CalendarDayCell[]): string {
  if (weekCells.length === 0) return '';
  const first = weekCells[0];
  const last = weekCells[weekCells.length - 1];
  const firstMonth = MONTH_NAMES[first.month - 1].slice(0, 3);
  const lastMonth = MONTH_NAMES[last.month - 1].slice(0, 3);

  if (first.year !== last.year) {
    return `${firstMonth} ${first.day}, ${first.year} – ${lastMonth} ${last.day}, ${last.year}`;
  }
  if (first.month !== last.month) {
    return `${firstMonth} ${first.day} – ${lastMonth} ${last.day}, ${last.year}`;
  }
  return `${firstMonth} ${first.day} – ${last.day}, ${last.year}`;
}

export interface UpcomingAgendaDay {
  dateKey: string;
  isToday: boolean;
  badges: SpecialDayBadge[];
  bearsGames: BearsGame[];
  plan: ScheduledDayPlan | null;
}

/**
 * Builds the upcoming agenda list for the next `daysAhead` days (default 120 days),
 * showing every Friday, 15th, US Holiday, Birthday, Chicago Bears game, and any custom
 * date with scheduled movies or TV shows.
 */
export function buildUpcomingAgenda(
  scheduledDates: Record<string, ScheduledDayPlan>,
  birthdays: CalendarBirthday[],
  bearsGames: BearsGame[] = [],
  daysAhead = 120
): UpcomingAgendaDay[] {
  const todayKey = getTodayDateKey();
  const { date: startDate } = parseDateKey(todayKey);
  const items: UpcomingAgendaDay[] = [];
  const seenKeys = new Set<string>();

  for (let offset = 0; offset <= daysAhead; offset++) {
    const d = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + offset,
      12,
      0,
      0
    );
    const dateKey = formatDateKey(
      d.getFullYear(),
      d.getMonth() + 1,
      d.getDate()
    );
    const badges = getSpecialBadgesForDate(dateKey, birthdays);
    const dayBearsGames = getBearsGamesForDate(dateKey, bearsGames);
    const plan = scheduledDates[dateKey] ?? null;
    const hasScheduledMovies = Boolean(plan && plan.slots.some(Boolean));
    const hasCustomShows = Boolean(plan?.showSlots && plan.showSlots.some(Boolean));
    const isExplicitMovies = plan?.mode === 'movies';

    if (
      dateKey === todayKey ||
      badges.length > 0 ||
      dayBearsGames.length > 0 ||
      hasScheduledMovies ||
      hasCustomShows ||
      isExplicitMovies
    ) {
      seenKeys.add(dateKey);
      items.push({
        dateKey,
        isToday: dateKey === todayKey,
        badges,
        bearsGames: dayBearsGames,
        plan,
      });
    }
  }

  // Also include any scheduled future dates beyond `daysAhead`
  for (const [dateKey, plan] of Object.entries(scheduledDates)) {
    if (seenKeys.has(dateKey)) continue;
    if (dateKey < todayKey) continue;
    const hasAny =
      plan.slots.some(Boolean) ||
      Boolean(plan.showSlots && plan.showSlots.some(Boolean)) ||
      plan.mode === 'movies';
    if (!hasAny) continue;
    seenKeys.add(dateKey);
    items.push({
      dateKey,
      isToday: dateKey === todayKey,
      badges: getSpecialBadgesForDate(dateKey, birthdays),
      bearsGames: getBearsGamesForDate(dateKey, bearsGames),
      plan,
    });
  }

  // Also include any future Bears games beyond `daysAhead`
  for (const game of bearsGames) {
    if (!game.date || game.date < todayKey || seenKeys.has(game.date)) continue;
    seenKeys.add(game.date);
    items.push({
      dateKey: game.date,
      isToday: game.date === todayKey,
      badges: getSpecialBadgesForDate(game.date, birthdays),
      bearsGames: getBearsGamesForDate(game.date, bearsGames),
      plan: scheduledDates[game.date] ?? null,
    });
  }

  return items.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

/**
 * Determines the recommended default watchlist folder ID for a given calendar date
 * (Holidays on US Holidays, 15th on the 15th, Want/New on Fridays, Birthdays, and other days).
 */
export function getRecommendedFolderIdForDate(
  dateKey: string,
  birthdays: CalendarBirthday[]
): { folderId: string; holidayTag?: string; reason: string } {
  const badges = getSpecialBadgesForDate(dateKey, birthdays);
  const holidayBadge = badges.find((b) => b.kind === 'holiday');
  if (holidayBadge) {
    return {
      folderId: 'holidays',
      holidayTag: holidayBadge.holidayTag,
      reason: `${holidayBadge.label} · Holidays folder`,
    };
  }
  const fifteenthBadge = badges.find((b) => b.kind === 'fifteenth');
  if (fifteenthBadge) {
    return {
      folderId: '15th',
      reason: `${fifteenthBadge.shortLabel} · 15th folder`,
    };
  }
  const birthdayBadge = badges.find((b) => b.kind === 'birthday');
  if (birthdayBadge) {
    return {
      folderId: 'want',
      reason: `${birthdayBadge.label} · Want & New folders`,
    };
  }
  const fridayBadge = badges.find((b) => b.kind === 'friday');
  if (fridayBadge) {
    return {
      folderId: 'want',
      reason: `${fridayBadge.shortLabel} · Want & New folders`,
    };
  }
  return {
    folderId: 'want',
    reason: 'Want & New folders',
  };
}

/**
 * Picks up to `neededCount` (default 3) unscheduled movies for Auto-Fill based on the
 * day's special type:
 * - Holiday -> matching holidayTag in Holidays folder -> other Holidays folder items -> Want / New
 * - 15th -> 15th folder -> Want / New
 * - Friday / Birthday / Other -> Want -> New
 */
export function pickAutoFillMoviesForDate(options: {
  dateKey: string;
  folders: WatchlistFolder[];
  scheduledDates: Record<string, ScheduledDayPlan>;
  birthdays: CalendarBirthday[];
  alreadyInDayKeys: Set<string>;
  neededCount: number;
}): Array<{ movie: EnrichedMovie; sourceFolderId: string }> {
  const {
    dateKey,
    folders,
    scheduledDates,
    birthdays,
    alreadyInDayKeys,
    neededCount,
  } = options;

  if (neededCount <= 0) return [];

  const rec = getRecommendedFolderIdForDate(dateKey, birthdays);
  const folderById = new Map(folders.map((f) => [f.id, f]));

  // Track movies already scheduled on OTHER dates so Auto-Fill prefers fresh unscheduled picks
  const scheduledElsewhere = new Set<string>();
  for (const [dKey, plan] of Object.entries(scheduledDates)) {
    if (dKey === dateKey) continue;
    for (const slot of plan.slots) {
      if (slot) scheduledElsewhere.add(slot.itemKey);
    }
  }

  const orderedPool: Array<{ movie: EnrichedMovie; sourceFolderId: string }> = [];
  const addedPoolKeys = new Set<string>();

  const pushEntries = (
    folder: WatchlistFolder | undefined,
    filterFn?: (entry: WatchlistFolder['items'][number]) => boolean
  ) => {
    if (!folder) return;
    for (const entry of folder.items) {
      if (alreadyInDayKeys.has(entry.itemKey) || addedPoolKeys.has(entry.itemKey)) {
        continue;
      }
      if (filterFn && !filterFn(entry)) continue;
      addedPoolKeys.add(entry.itemKey);
      orderedPool.push({ movie: entry.item, sourceFolderId: folder.id });
    }
  };

  if (rec.folderId === 'holidays') {
    const holidaysFolder = folderById.get('holidays');
    const tagLower = (rec.holidayTag || '').toLowerCase();
    if (tagLower) {
      // 1. Exact holiday tag match in Holidays folder (or title match)
      pushEntries(
        holidaysFolder,
        (e) =>
          e.holiday.trim().toLowerCase() === tagLower ||
          e.item.title.toLowerCase().includes(tagLower.replace("'s", ''))
      );
      // 2. Also check any other non-watched folder with that holiday tag
      for (const f of folders) {
        if (f.id === 'watched' || f.id === 'holidays') continue;
        pushEntries(f, (e) => e.holiday.trim().toLowerCase() === tagLower);
      }
    }
    // 3. Remaining movies in Holidays folder
    pushEntries(holidaysFolder);
    // 4. Fallback to Want & New
    pushEntries(folderById.get('want'));
    pushEntries(folderById.get('new'));
  } else if (rec.folderId === '15th') {
    pushEntries(folderById.get('15th'));
    pushEntries(folderById.get('want'));
    pushEntries(folderById.get('new'));
  } else {
    pushEntries(folderById.get('want'));
    pushEntries(folderById.get('new'));
    pushEntries(folderById.get('15th'));
    pushEntries(folderById.get('holidays'));
  }

  // Prefer unscheduled movies first; if fewer than neededCount remain, fall back to already scheduled elsewhere
  const freshUnscheduled = orderedPool.filter(
    (item) => !scheduledElsewhere.has(item.movie.itemKey)
  );
  const alreadyScheduledFallback = orderedPool.filter((item) =>
    scheduledElsewhere.has(item.movie.itemKey)
  );

  return [...freshUnscheduled, ...alreadyScheduledFallback].slice(
    0,
    neededCount
  );
}

/**
 * Builds a fast lookup map of `itemKey -> runtime (minutes)` from all saved folders.
 */
export function buildFolderRuntimeMap(
  folders: WatchlistFolder[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (const folder of folders) {
    for (const entry of folder.items) {
      if (typeof entry.item.runtime === 'number' && entry.item.runtime > 0) {
        map.set(entry.itemKey, Math.round(entry.item.runtime));
      }
    }
  }
  return map;
}

/**
 * Resolves a scheduled calendar slot's runtime in minutes from the slot itself,
 * its movie snapshot, saved watchlist folders, or the global runtime cache.
 */
export function resolveSlotRuntime(
  slot: ScheduledMovieSlot,
  folderRuntimeByKey?: Map<string, number>
): number {
  if (typeof slot.runtime === 'number' && Number.isFinite(slot.runtime) && slot.runtime > 0) {
    return Math.round(slot.runtime);
  }
  if (
    typeof slot.movieSnapshot?.runtime === 'number' &&
    Number.isFinite(slot.movieSnapshot.runtime) &&
    slot.movieSnapshot.runtime > 0
  ) {
    return Math.round(slot.movieSnapshot.runtime);
  }
  const fromFolder = folderRuntimeByKey?.get(slot.itemKey);
  if (typeof fromFolder === 'number' && fromFolder > 0) {
    return fromFolder;
  }
  const cached = getCachedMovieRuntime(slot.movieId);
  if (typeof cached === 'number' && cached > 0) {
    return cached;
  }
  return 0;
}

export const DEFAULT_TV_EPISODE_RUNTIME_MINUTES = 45;

/**
 * Resolves a TV episode slot's runtime in minutes (uses stored runtime or 45m default).
 */
export function resolveShowSlotRuntime(slot: ScheduledShowSlot): number {
  if (
    typeof slot.runtime === 'number' &&
    Number.isFinite(slot.runtime) &&
    slot.runtime > 0
  ) {
    return Math.round(slot.runtime);
  }
  return DEFAULT_TV_EPISODE_RUNTIME_MINUTES;
}

/**
 * Sums total runtime (in minutes) across all movies scheduled on a calendar day.
 */
export function calculateDayTotalRuntime(
  slots: Array<ScheduledMovieSlot | null>,
  folderRuntimeByKey?: Map<string, number>
): number {
  return slots.reduce(
    (sum, slot) => sum + (slot ? resolveSlotRuntime(slot, folderRuntimeByKey) : 0),
    0
  );
}

export interface DayWatchTimeSummary {
  watchedMinutes: number;
  plannedMinutes: number;
  watchedMovieMinutes: number;
  watchedShowMinutes: number;
  watchedFootballMinutes: number;
}

/**
 * Calculates a calendar day's total watched minutes (strictly watched === true movies,
 * watched === true TV episodes at stored runtime or 45m default, and completed/watched
 * Chicago Bears games at 180m each) alongside total planned runtime across scheduled items.
 */
export function calculateDayWatchedAndPlannedRuntime(params: {
  movieSlots: Array<ScheduledMovieSlot | null>;
  showSlots: Array<ScheduledShowSlot | null>;
  bearsGames: BearsGame[];
  folderRuntimeByKey?: Map<string, number>;
  todayDateKey?: string;
}): DayWatchTimeSummary {
  const {
    movieSlots,
    showSlots,
    bearsGames,
    folderRuntimeByKey,
    todayDateKey = getTodayDateKey(),
  } = params;

  let watchedMovieMinutes = 0;
  let watchedShowMinutes = 0;
  let watchedFootballMinutes = 0;
  let plannedMinutes = 0;

  for (const movieSlot of movieSlots) {
    if (!movieSlot) continue;
    const mins = resolveSlotRuntime(movieSlot, folderRuntimeByKey);
    plannedMinutes += mins;
    if (movieSlot.watched === true) {
      watchedMovieMinutes += mins;
    }
  }

  for (const showSlot of showSlots) {
    if (!showSlot) continue;
    const mins = resolveShowSlotRuntime(showSlot);
    plannedMinutes += mins;
    if (showSlot.watched === true) {
      watchedShowMinutes += mins;
    }
  }

  for (const game of bearsGames) {
    if (!game) continue;
    if (isBearsGameCountedAsWatched(game, todayDateKey)) {
      watchedFootballMinutes += BEARS_GAME_DURATION_MINUTES;
    }
  }

  return {
    watchedMinutes:
      watchedMovieMinutes + watchedShowMinutes + watchedFootballMinutes,
    plannedMinutes,
    watchedMovieMinutes,
    watchedShowMinutes,
    watchedFootballMinutes,
  };
}

/**
 * Formats a day's combined marathon runtime in minutes as `Xh Ym` (or `Ym` under 1 hour).
 * Examples: 342 -> "5h 42m", 120 -> "2h 0m", 55 -> "55m". Returns null when 0.
 */
export function formatTotalMarathonRuntime(totalMinutes: number): string | null {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return null;
  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

/**
 * Adds `totalMinutes` to a 24-hour `HH:MM` start time (e.g. `"18:00"`) and formats
 * the resulting clock time as 12-hour US time (e.g. `"11:42 PM"`).
 */
export function estimateMarathonEndTime(
  startTimeHHMM: string,
  totalMinutes: number
): string | null {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return null;
  const match = startTimeHHMM.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const startHours = Number(match[1]);
  const startMins = Number(match[2]);
  if (
    !Number.isFinite(startHours) ||
    !Number.isFinite(startMins) ||
    startHours < 0 ||
    startHours > 23 ||
    startMins < 0 ||
    startMins > 59
  ) {
    return null;
  }

  const totalEndMins = startHours * 60 + startMins + Math.round(totalMinutes);
  const dayMins = 24 * 60;
  const normalized = ((totalEndMins % dayMins) + dayMins) % dayMins;
  const endHour24 = Math.floor(normalized / 60);
  const endMin = normalized % 60;
  const period = endHour24 >= 12 ? 'PM' : 'AM';
  const endHour12 = endHour24 % 12 === 0 ? 12 : endHour24 % 12;
  return `${endHour12}:${String(endMin).padStart(2, '0')} ${period}`;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/**
 * Determines whether a calendar date is a Movie Marathon Day (Friday, 15th, Holiday, Birthday,
 * has manual movies assigned, or explicitly switched to 'movies' mode) vs. a regular TV Show Day.
 */
export function isCalendarMovieDay(
  badges: SpecialDayBadge[],
  plan: ScheduledDayPlan | null
): boolean {
  if (badges.length > 0) return true;
  if (plan?.slots.some(Boolean)) return true;
  if (plan?.mode === 'movies') return true;
  return false;
}

/**
 * Converts a live TVmaze show into a ScheduledShowSlot snapshot with optional slot overrides.
 */
export function buildScheduledShowSlot(
  show: TvmazeShow,
  overrides?: {
    slotId?: string;
    season?: number | null;
    episode?: number | null;
    watched?: boolean;
    watchedDate?: string;
  }
): ScheduledShowSlot {
  return {
    slotId: overrides?.slotId,
    showId: show.id,
    name: show.name,
    imageMedium: show.imageMedium,
    network: show.network,
    status: show.status,
    season:
      overrides?.season !== undefined ? overrides.season : (show.season ?? 1),
    episode:
      overrides?.episode !== undefined
        ? overrides.episode
        : (show.episode ?? 1),
    rating: show.rating,
    watched: overrides?.watched ?? false,
    watchedDate: overrides?.watchedDate,
  };
}

/**
 * Computes the default Season & Episode for adding `show` into `targetSlotIndex` on a day:
 * - If the same `show.id` already exists in an earlier slot (or another slot) on that date,
 *   auto-increments the highest episode number by +1 (e.g., S1 E1 -> S1 E2 -> S1 E3).
 * - Otherwise defaults to the show's current `season`/`episode` (falling back to S1 E1).
 */
export function computeNextEpisodeForShowInDay(
  show: TvmazeShow,
  existingShowSlots: Array<ScheduledShowSlot | null>,
  targetSlotIndex: number
): { season: number; episode: number } {
  const earlierMatches: ScheduledShowSlot[] = [];
  const otherMatches: ScheduledShowSlot[] = [];

  for (let i = 0; i < 3; i++) {
    if (i === targetSlotIndex) continue;
    const candidate = existingShowSlots[i];
    if (!candidate || candidate.showId !== show.id) continue;
    if (i < targetSlotIndex) {
      earlierMatches.push(candidate);
    }
    otherMatches.push(candidate);
  }

  const pool = earlierMatches.length > 0 ? earlierMatches : otherMatches;
  if (pool.length > 0) {
    let bestSeason = pool[0].season ?? show.season ?? 1;
    let bestEpisode = pool[0].episode ?? show.episode ?? 1;
    for (const s of pool) {
      const sNum = s.season ?? show.season ?? 1;
      const eNum = s.episode ?? show.episode ?? 1;
      if (
        sNum > bestSeason ||
        (sNum === bestSeason && eNum > bestEpisode)
      ) {
        bestSeason = sNum;
        bestEpisode = eNum;
      }
    }
    return {
      season: Math.max(1, bestSeason),
      episode: Math.max(1, bestEpisode + 1),
    };
  }

  return {
    season: Math.max(1, show.season ?? 1),
    episode: Math.max(1, show.episode ?? 1),
  };
}

/**
 * Checks whether a show has an upcoming or recent air date or schedule day matching `dateKey`.
 * Returns a match priority score (3 = exact date match, 2 = nextAirDate weekday match,
 * 1 = prevAirDate/scheduleDays weekday match, 0 = no match).
 */
export function getShowAirDayMatchScore(
  show: TvmazeShow,
  dateKey: string
): number {
  const { date } = parseDateKey(dateKey);
  const targetWeekday = date.getDay();
  const targetWeekdayLower = WEEKDAY_NAMES[targetWeekday].toLowerCase();

  if (show.nextAirDate === dateKey || show.prevAirDate === dateKey) {
    return 3;
  }
  if (show.nextAirDate) {
    const nextDate = parseDateKey(show.nextAirDate).date;
    if (nextDate.getDay() === targetWeekday) {
      return 2;
    }
  }
  if (show.prevAirDate) {
    const prevDate = parseDateKey(show.prevAirDate).date;
    if (prevDate.getDay() === targetWeekday) {
      return 1;
    }
  }
  if (
    show.scheduleDays.some(
      (dayName) => dayName.trim().toLowerCase() === targetWeekdayLower
    )
  ) {
    return 1;
  }
  return 0;
}

/**
 * Resolves manually scheduled TV show slots for a non-movie calendar day, refreshing live
 * poster/network/status/rating metadata from `allActiveShows` while strictly preserving each
 * slot's own `slotId`, `season`, `episode`, `watched`, and `watchedDate`.
 */
export function resolveDayShows(
  plan: ScheduledDayPlan | null,
  allActiveShows: TvmazeShow[]
): Array<ScheduledShowSlot | null> {
  if (!plan?.showSlots || !plan.showSlots.some(Boolean)) {
    return [null, null, null];
  }

  const liveById = new Map<number, TvmazeShow>(
    allActiveShows.map((s) => [s.id, s])
  );

  return [0, 1, 2].map((idx) => {
    const saved = plan.showSlots?.[idx] ?? null;
    if (!saved) return null;
    const live = liveById.get(saved.showId);
    const stableSlotId = saved.slotId || `${plan.date}-show-slot-${idx}`;
    if (!live) {
      return {
        ...saved,
        slotId: stableSlotId,
        watched: Boolean(saved.watched),
      };
    }
    return {
      ...saved,
      slotId: stableSlotId,
      name: live.name || saved.name,
      imageMedium: live.imageMedium ?? saved.imageMedium,
      network: live.network || saved.network,
      status: live.status || saved.status,
      rating: live.rating ?? saved.rating,
      season: saved.season ?? live.season ?? 1,
      episode: saved.episode ?? live.episode ?? 1,
      watched: Boolean(saved.watched),
      watchedDate: saved.watchedDate,
    };
  });
}

export type UnifiedCalendarSlot =
  | { kind: 'movie'; slotIdx: number; slot: ScheduledMovieSlot }
  | { kind: 'show'; slotIdx: number; slot: ScheduledShowSlot };

/**
 * Resolves a calendar date's 3 unified lineup slots (indices 0, 1, 2), supporting
 * any combination of movies and TV show episodes on the same day while preserving
 * exact slot indices for editing, marking watched, and drag-and-drop moves.
 */
export function resolveUnifiedDaySlots(
  plan: ScheduledDayPlan | null,
  allActiveShows: TvmazeShow[]
): Array<UnifiedCalendarSlot | null> {
  const resolvedShows = resolveDayShows(plan, allActiveShows);
  const result: Array<UnifiedCalendarSlot | null> = [null, null, null];
  const overflowShows: Array<{ slotIdx: number; slot: ScheduledShowSlot }> = [];

  for (let idx = 0; idx < 3; idx++) {
    const movieSlot = plan?.slots[idx] ?? null;
    const showSlot = resolvedShows[idx] ?? null;

    if (movieSlot) {
      result[idx] = { kind: 'movie', slotIdx: idx, slot: movieSlot };
      if (showSlot) {
        overflowShows.push({ slotIdx: idx, slot: showSlot });
      }
    } else if (showSlot) {
      result[idx] = { kind: 'show', slotIdx: idx, slot: showSlot };
    }
  }

  for (const extra of overflowShows) {
    const openIdx = result.findIndex((entry) => entry === null);
    if (openIdx !== -1) {
      result[openIdx] = {
        kind: 'show',
        slotIdx: extra.slotIdx,
        slot: extra.slot,
      };
    }
  }

  return result;
}


