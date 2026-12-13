import { useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Cake,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Sparkles,
  Trophy,
  Tv,
} from 'lucide-react';
import { getPosterUrl } from '../config/tmdb';
import type {
  BearsGame,
  CalendarBirthday,
  EnrichedMovie,
  Genre,
  ScheduledDayPlan,
  ScheduledMovieSlot,
  ScheduledShowSlot,
  TvmazeShow,
  WatchlistFolder,
} from '../types/movie';
import {
  BEARS_GAME_DURATION_MINUTES,
  buildFolderRuntimeMap,
  buildWeekCalendarGrid,
  formatBearsMatchupLine,
  formatShortCalendarDate,
  formatWeekRangeLabel,
  getBearsBadgeSubline,
  getSpecialBadgesForDate,
  getTodayDateKey,
  isBearsGameCountedAsWatched,
  MONTH_NAMES,
  resolveSlotRuntime,
  type SpecialDayBadge,
} from '../utils/calendarDates';

interface CalendarStatsViewProps {
  viewYear: number;
  viewMonth: number; // 1-12
  onChangeMonthYear: (year: number, month: number) => void;
  scheduledDates: Record<string, ScheduledDayPlan>;
  bearsGames: BearsGame[];
  folders: WatchlistFolder[];
  activeShows: TvmazeShow[];
  birthdays: CalendarBirthday[];
  genres: Genre[];
  onSelectMovie?: (movie: EnrichedMovie) => void;
}

interface PeriodCategoryTotals {
  movieMinutes: number;
  movieCount: number;
  tvMinutes: number;
  episodeCount: number;
  footballMinutes: number;
  footballCount: number;
  totalMinutes: number;
  totalItems: number;
}

type LogCategoryFilter = 'all' | 'movies' | 'shows' | 'football';

type MonthlyLogItem =
  | {
      kind: 'movie';
      id: string;
      title: string;
      posterPath: string | null;
      mpaRating: string | null;
      minutes: number;
      movie: EnrichedMovie | null;
    }
  | {
      kind: 'show';
      id: string;
      name: string;
      imageMedium: string | null;
      episodeLabel: string | null;
      network: string;
      minutes: number;
    }
  | {
      kind: 'football';
      id: string;
      matchup: string;
      subline: string;
      tone: 'win' | 'loss' | 'tie' | 'live' | 'upcoming';
      minutes: number;
    };

interface MonthlyLogDay {
  dateKey: string;
  badges: SpecialDayBadge[];
  totalMinutes: number;
  items: MonthlyLogItem[];
}

const DEFAULT_EPISODE_MINUTES = 45;

function formatWatchDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h 0m`;
  return `${hours}h ${mins}m`;
}

function formatFootballHours(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function formatYearDaysConversion(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const totalDays = safe / 1440;
  if (totalDays >= 365) {
    const years = Math.floor(totalDays / 365);
    const remainingDays = Math.floor(totalDays % 365);
    return `= ${years} ${years === 1 ? 'yr' : 'yrs'}, ${remainingDays} ${
      remainingDays === 1 ? 'day' : 'days'
    }`;
  }
  const wholeDays = Math.floor(safe / 1440);
  const remainingHours = Math.floor((safe % 1440) / 60);
  const decimalDays = totalDays.toFixed(1);
  return `= ${decimalDays} ${decimalDays === '1.0' ? 'day' : 'days'} (${wholeDays} ${
    wholeDays === 1 ? 'day' : 'days'
  }, ${remainingHours} ${remainingHours === 1 ? 'hr' : 'hrs'})`;
}

function resolveShowSlotMinutes(showSlot: ScheduledShowSlot): number {
  if (
    typeof showSlot.runtime === 'number' &&
    Number.isFinite(showSlot.runtime) &&
    showSlot.runtime > 0
  ) {
    return Math.round(showSlot.runtime);
  }
  return DEFAULT_EPISODE_MINUTES;
}

function formatShowEpisodeTag(slot: ScheduledShowSlot): string | null {
  if (slot.season !== null && slot.episode !== null) {
    return `S${slot.season} E${slot.episode}`;
  }
  if (slot.season !== null) return `S${slot.season}`;
  if (slot.episode !== null) return `E${slot.episode}`;
  return null;
}

function createEmptyPeriodTotals(): PeriodCategoryTotals {
  return {
    movieMinutes: 0,
    movieCount: 0,
    tvMinutes: 0,
    episodeCount: 0,
    footballMinutes: 0,
    footballCount: 0,
    totalMinutes: 0,
    totalItems: 0,
  };
}

function getBadgeChipStyle(kind: SpecialDayBadge['kind']): string {
  switch (kind) {
    case 'birthday':
      return 'bg-rose-700 text-white border-rose-800';
    case 'holiday':
      return 'bg-amber-400 text-black border-amber-700';
    case 'fifteenth':
      return 'bg-purple-700 text-white border-purple-800';
    case 'friday':
    default:
      return 'bg-blue-700 text-white border-blue-800';
  }
}

function renderPeriodBreakdownCard(options: {
  title: string;
  badgeText: string;
  icon: ReactNode;
  accentBorderClass: string;
  titleColorClass: string;
  badgeClass: string;
  grandTotalBgClass: string;
  grandTotalSubtitle?: string;
  totals: PeriodCategoryTotals;
}) {
  const {
    title,
    badgeText,
    icon,
    accentBorderClass,
    titleColorClass,
    badgeClass,
    grandTotalBgClass,
    grandTotalSubtitle,
    totals,
  } = options;

  return (
    <div
      className={`flex flex-col justify-between rounded-xl bg-white p-4 space-y-3 shadow-xs ${accentBorderClass}`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <span
          className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-wide ${titleColorClass}`}
        >
          {icon}
          <span>{title}</span>
        </span>
        <span
          className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${badgeClass}`}
        >
          {badgeText}
        </span>
      </div>

      {/* 3 Category Breakdown Rows */}
      <div className="space-y-2 text-xs sm:text-sm">
        {/* 1. Movies */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <Film
              className="h-4 w-4 shrink-0 text-blue-700"
              aria-hidden="true"
            />
            <span>Movies</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-black">
            {formatWatchDuration(totals.movieMinutes)}{' '}
            <span className="font-sans text-xs font-medium text-slate-600">
              ({totals.movieCount}{' '}
              {totals.movieCount === 1 ? 'movie' : 'movies'})
            </span>
          </span>
        </div>

        {/* 2. TV Shows */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <Tv
              className="h-4 w-4 shrink-0 text-slate-900"
              aria-hidden="true"
            />
            <span>TV Shows</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-black">
            {formatWatchDuration(totals.tvMinutes)}{' '}
            <span className="font-sans text-xs font-medium text-slate-600">
              ({totals.episodeCount}{' '}
              {totals.episodeCount === 1 ? 'ep' : 'eps'})
            </span>
          </span>
        </div>

        {/* 3. Football (Chicago Bears) */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B162A]">
            <span className="text-sm leading-none" aria-hidden="true">
              🏈
            </span>
            <span>Football</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-[#0B162A]">
            {formatFootballHours(totals.footballMinutes)}{' '}
            <span className="font-sans text-xs font-medium text-[#C83803]">
              ({totals.footballCount}{' '}
              {totals.footballCount === 1 ? 'game' : 'games'})
            </span>
          </span>
        </div>
      </div>

      {/* 4. Combined Grand Total */}
      <div className={`rounded-lg border px-3 py-2 ${grandTotalBgClass}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wide">
            Grand Total
          </span>
          <span className="font-mono text-base sm:text-lg font-extrabold tabular-nums">
            {formatWatchDuration(totals.totalMinutes)}
          </span>
        </div>
        {grandTotalSubtitle && (
          <p className="mt-0.5 text-right font-mono text-xs font-bold tabular-nums opacity-90">
            {grandTotalSubtitle}
          </p>
        )}
      </div>
    </div>
  );
}

export function CalendarStatsView({
  viewYear,
  viewMonth,
  onChangeMonthYear,
  scheduledDates,
  bearsGames,
  folders,
  activeShows,
  birthdays,
  genres,
  onSelectMovie,
}: CalendarStatsViewProps) {
  const [logFilter, setLogFilter] = useState<LogCategoryFilter>('all');

  const monthName = MONTH_NAMES[viewMonth - 1] ?? '';
  const monthShort = monthName.slice(0, 3);
  const monthPrefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}-`;
  const yearPrefix = `${viewYear}-`;
  const todayDateKey = getTodayDateKey();

  const currentWeekInfo = useMemo(() => {
    const cells = buildWeekCalendarGrid(todayDateKey, [], []);
    return {
      dateKeys: new Set(cells.map((c) => c.dateKey)),
      rangeLabel: formatWeekRangeLabel(cells),
    };
  }, [todayDateKey]);

  const folderRuntimeByKey = useMemo(
    () => buildFolderRuntimeMap(folders),
    [folders]
  );

  const lookups = useMemo(() => {
    const genreNameById = new Map<number, string>(
      genres.map((g) => [g.id, g.name])
    );
    const movieByItemKey = new Map<string, EnrichedMovie>();
    const movieById = new Map<number, EnrichedMovie>();
    for (const folder of folders) {
      for (const entry of folder.items) {
        if (!movieByItemKey.has(entry.itemKey)) {
          movieByItemKey.set(entry.itemKey, entry.item);
        }
        if (entry.item.id > 0 && !movieById.has(entry.item.id)) {
          movieById.set(entry.item.id, entry.item);
        }
      }
    }
    const showById = new Map<number, TvmazeShow>(
      activeShows.map((s) => [s.id, s])
    );
    const showByLowerName = new Map<string, TvmazeShow>(
      activeShows.map((s) => [s.name.trim().toLowerCase(), s])
    );

    return { genreNameById, movieByItemKey, movieById, showById, showByLowerName };
  }, [genres, folders, activeShows]);

  const stats = useMemo(() => {
    const thisWeek = createEmptyPeriodTotals();
    const selectedMonth = createEmptyPeriodTotals();
    const selectedYear = createEmptyPeriodTotals();

    const monthGenreCounts = new Map<string, number>();
    const marathonCompleted = {
      friday: 0,
      fifteenth: 0,
      holiday: 0,
      birthday: 0,
      totalNights: 0,
    };

    const logByDate = new Map<string, MonthlyLogItem[]>();

    const pushLogItem = (dateKey: string, item: MonthlyLogItem) => {
      const existing = logByDate.get(dateKey);
      if (existing) {
        existing.push(item);
      } else {
        logByDate.set(dateKey, [item]);
      }
    };

    const addMovie = (target: PeriodCategoryTotals, minutes: number) => {
      target.movieMinutes += minutes;
      target.movieCount += 1;
      target.totalMinutes += minutes;
      target.totalItems += 1;
    };

    const addEpisode = (target: PeriodCategoryTotals, minutes: number) => {
      target.tvMinutes += minutes;
      target.episodeCount += 1;
      target.totalMinutes += minutes;
      target.totalItems += 1;
    };

    const addFootball = (target: PeriodCategoryTotals, minutes: number) => {
      target.footballMinutes += minutes;
      target.footballCount += 1;
      target.totalMinutes += minutes;
      target.totalItems += 1;
    };

    const resolveMovieForSlot = (
      slot: ScheduledMovieSlot
    ): EnrichedMovie | null => {
      return (
        slot.movieSnapshot ??
        lookups.movieByItemKey.get(slot.itemKey) ??
        (slot.movieId > 0 ? lookups.movieById.get(slot.movieId) : undefined) ??
        null
      );
    };

    const extractMovieGenres = (slot: ScheduledMovieSlot): string[] => {
      const resolvedMovie = resolveMovieForSlot(slot);
      if (!resolvedMovie) return [];
      const set = new Set<string>();
      if (
        Array.isArray(resolvedMovie.genres) &&
        resolvedMovie.genres.length > 0
      ) {
        for (const g of resolvedMovie.genres) {
          if (g?.name) set.add(g.name);
        }
      } else if (
        Array.isArray(resolvedMovie.genreIds) &&
        resolvedMovie.genreIds.length > 0
      ) {
        for (const gid of resolvedMovie.genreIds) {
          const name = lookups.genreNameById.get(gid);
          if (name) set.add(name);
        }
      }
      return Array.from(set);
    };

    // 1. Movies & TV Shows from Calendar Events (strictly watched === true)
    for (const [dateKey, plan] of Object.entries(scheduledDates)) {
      if (!plan) continue;
      const inCurrentWeek = currentWeekInfo.dateKeys.has(dateKey);
      const inSelectedMonth = dateKey.startsWith(monthPrefix);
      const inSelectedYear = dateKey.startsWith(yearPrefix);

      if (!inCurrentWeek && !inSelectedMonth && !inSelectedYear) {
        continue;
      }

      const filledMovies = (plan.slots ?? []).filter(
        (s): s is ScheduledMovieSlot => Boolean(s)
      );
      const filledShows = (plan.showSlots ?? []).filter(
        (s): s is ScheduledShowSlot => Boolean(s)
      );

      let watchedMoviesOnDay = 0;
      let watchedShowsOnDay = 0;

      filledMovies.forEach((movieSlot, idx) => {
        if (movieSlot.watched !== true) return;
        watchedMoviesOnDay += 1;
        const mins = resolveSlotRuntime(movieSlot, folderRuntimeByKey);

        if (inCurrentWeek) addMovie(thisWeek, mins);
        if (inSelectedMonth) {
          addMovie(selectedMonth, mins);
          for (const gName of extractMovieGenres(movieSlot)) {
            monthGenreCounts.set(
              gName,
              (monthGenreCounts.get(gName) ?? 0) + 1
            );
          }
          pushLogItem(dateKey, {
            kind: 'movie',
            id: `movie-${dateKey}-${idx}-${movieSlot.itemKey}`,
            title: movieSlot.title,
            posterPath: movieSlot.posterPath,
            mpaRating: movieSlot.mpaRating,
            minutes: mins,
            movie: resolveMovieForSlot(movieSlot),
          });
        }
        if (inSelectedYear) addMovie(selectedYear, mins);
      });

      filledShows.forEach((showSlot, idx) => {
        if (showSlot.watched !== true) return;
        watchedShowsOnDay += 1;
        const mins = resolveShowSlotMinutes(showSlot);

        if (inCurrentWeek) addEpisode(thisWeek, mins);
        if (inSelectedMonth) {
          addEpisode(selectedMonth, mins);
          const showMeta =
            lookups.showById.get(showSlot.showId) ??
            lookups.showByLowerName.get(showSlot.name.trim().toLowerCase());
          if (showMeta && Array.isArray(showMeta.genres)) {
            const seenGenres = new Set<string>();
            for (const g of showMeta.genres) {
              const trimmed = typeof g === 'string' ? g.trim() : '';
              if (trimmed && !seenGenres.has(trimmed)) {
                seenGenres.add(trimmed);
                monthGenreCounts.set(
                  trimmed,
                  (monthGenreCounts.get(trimmed) ?? 0) + 1
                );
              }
            }
          }
          pushLogItem(dateKey, {
            kind: 'show',
            id: showSlot.slotId ?? `show-${dateKey}-${idx}-${showSlot.showId}`,
            name: showSlot.name,
            imageMedium: showSlot.imageMedium ?? showMeta?.imageMedium ?? null,
            episodeLabel: formatShowEpisodeTag(showSlot),
            network: showSlot.network || showMeta?.network || '',
            minutes: mins,
          });
        }
        if (inSelectedYear) addEpisode(selectedYear, mins);
      });

      // Completed marathon nights for the selected month
      if (inSelectedMonth) {
        const totalScheduledOnDay = filledMovies.length + filledShows.length;
        const totalWatchedOnDay = watchedMoviesOnDay + watchedShowsOnDay;
        if (
          totalScheduledOnDay > 0 &&
          totalWatchedOnDay === totalScheduledOnDay
        ) {
          const dayBadges = getSpecialBadgesForDate(dateKey, birthdays);
          if (dayBadges.length > 0) {
            marathonCompleted.totalNights += 1;
            const seenKinds = new Set<string>();
            for (const b of dayBadges) {
              if (seenKinds.has(b.kind)) continue;
              seenKinds.add(b.kind);
              if (b.kind === 'friday') marathonCompleted.friday += 1;
              else if (b.kind === 'fifteenth') marathonCompleted.fifteenth += 1;
              else if (b.kind === 'holiday') marathonCompleted.holiday += 1;
              else if (b.kind === 'birthday') marathonCompleted.birthday += 1;
            }
          }
        }
      }
    }

    // 2. Football (Completed Chicago Bears games = 3 hours / 180 mins each)
    for (const game of bearsGames) {
      if (!game || !game.date) continue;
      if (!isBearsGameCountedAsWatched(game, todayDateKey)) continue;

      const inCurrentWeek = currentWeekInfo.dateKeys.has(game.date);
      const inSelectedMonth = game.date.startsWith(monthPrefix);
      const inSelectedYear = game.date.startsWith(yearPrefix);

      if (inCurrentWeek) addFootball(thisWeek, BEARS_GAME_DURATION_MINUTES);
      if (inSelectedMonth) {
        addFootball(selectedMonth, BEARS_GAME_DURATION_MINUTES);
        const sub = getBearsBadgeSubline(game);
        pushLogItem(game.date, {
          kind: 'football',
          id: `bears-${game.id}`,
          matchup: formatBearsMatchupLine(game),
          subline: sub.text,
          tone: sub.tone,
          minutes: BEARS_GAME_DURATION_MINUTES,
        });
      }
      if (inSelectedYear)
        addFootball(selectedYear, BEARS_GAME_DURATION_MINUTES);
    }

    const topMonthGenres = Array.from(monthGenreCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));

    // Build chronological daily watch log for the selected month
    const monthlyLogDays: MonthlyLogDay[] = Array.from(logByDate.entries())
      .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
      .map(([dateKey, items]) => ({
        dateKey,
        badges: getSpecialBadgesForDate(dateKey, birthdays),
        totalMinutes: items.reduce((sum, it) => sum + it.minutes, 0),
        items,
      }));

    return {
      thisWeek,
      selectedMonth,
      selectedYear,
      topMonthGenres,
      marathonCompleted,
      monthlyLogDays,
    };
  }, [
    scheduledDates,
    bearsGames,
    todayDateKey,
    currentWeekInfo,
    monthPrefix,
    yearPrefix,
    folderRuntimeByKey,
    lookups,
    birthdays,
  ]);

  const filteredLogDays = useMemo(() => {
    if (logFilter === 'all') return stats.monthlyLogDays;
    return stats.monthlyLogDays
      .map((day) => {
        const items = day.items.filter((item) => {
          if (logFilter === 'movies') return item.kind === 'movie';
          if (logFilter === 'shows') return item.kind === 'show';
          return item.kind === 'football';
        });
        return {
          ...day,
          items,
          totalMinutes: items.reduce((sum, it) => sum + it.minutes, 0),
        };
      })
      .filter((day) => day.items.length > 0);
  }, [stats.monthlyLogDays, logFilter]);

  function handlePrevMonth() {
    if (viewMonth === 1) {
      onChangeMonthYear(viewYear - 1, 12);
    } else {
      onChangeMonthYear(viewYear, viewMonth - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonth === 12) {
      onChangeMonthYear(viewYear + 1, 1);
    } else {
      onChangeMonthYear(viewYear, viewMonth + 1);
    }
  }

  function handleJumpCurrentMonth() {
    const now = new Date();
    onChangeMonthYear(now.getFullYear(), now.getMonth() + 1);
  }

  return (
    <div className="rounded-2xl border-2 border-slate-500 bg-white p-3 sm:p-5 text-black shadow-sm space-y-5">
      {/* Header & Month/Year Selector */}
      <div className="flex flex-col gap-3 border-b border-slate-400 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3
              className="h-5 w-5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-black">
              Calendar Watch Stats
            </h1>
          </div>
          <p className="mt-0.5 text-xs font-medium text-slate-700">
            Live watch-time breakdowns synced directly from your Calendar
            schedule, watched episodes, and Chicago Bears games.
          </p>
        </div>

        {/* Month & Year Selector (< November 2026 >) + This Month */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-500 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              title="Previous month"
              className="flex min-h-[42px] min-w-[42px] sm:min-h-[36px] sm:min-w-[36px] items-center justify-center rounded-md text-black transition-colors hover:bg-white touch-manipulation cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[148px] px-3 text-center font-display text-sm sm:text-base font-extrabold text-black whitespace-nowrap">
              {monthName}{' '}
              <span className="font-mono tabular-nums text-slate-700">
                {viewYear}
              </span>
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              title="Next month"
              className="flex min-h-[42px] min-w-[42px] sm:min-h-[36px] sm:min-w-[36px] items-center justify-center rounded-md text-black transition-colors hover:bg-white touch-manipulation cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleJumpCurrentMonth}
            className="min-h-[42px] sm:min-h-[38px] rounded-lg border border-slate-500 bg-slate-100 px-3 text-xs font-bold text-black transition-colors hover:bg-slate-200 whitespace-nowrap touch-manipulation cursor-pointer"
          >
            This Month
          </button>
        </div>
      </div>

      {/* Three Period Summary Cards: This Week, Selected Month Total, Selected Year Total */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {renderPeriodBreakdownCard({
          title: 'This Week',
          badgeText: currentWeekInfo.rangeLabel,
          icon: (
            <Clock
              className="h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
          ),
          accentBorderClass: 'border border-slate-400',
          titleColorClass: 'text-slate-900',
          badgeClass: 'bg-slate-200 text-slate-800',
          grandTotalBgClass:
            'border-emerald-700/35 bg-emerald-50 text-emerald-950',
          totals: stats.thisWeek,
        })}

        {renderPeriodBreakdownCard({
          title: `${monthName} ${viewYear} Total`,
          badgeText: 'MONTH',
          icon: (
            <CalendarDays
              className="h-4 w-4 shrink-0 text-blue-700"
              aria-hidden="true"
            />
          ),
          accentBorderClass: 'border-2 border-blue-700',
          titleColorClass: 'text-blue-800',
          badgeClass: 'bg-blue-700 text-white',
          grandTotalBgClass: 'border-blue-700 bg-blue-700 text-white',
          totals: stats.selectedMonth,
        })}

        {renderPeriodBreakdownCard({
          title: `${viewYear} Total`,
          badgeText: 'YEAR',
          icon: (
            <Trophy
              className="h-4 w-4 shrink-0 text-purple-700"
              aria-hidden="true"
            />
          ),
          accentBorderClass: 'border border-slate-400',
          titleColorClass: 'text-slate-900',
          badgeClass: 'bg-purple-700 text-white',
          grandTotalBgClass:
            'border-purple-700/35 bg-purple-50 text-purple-950',
          grandTotalSubtitle: formatYearDaysConversion(
            stats.selectedYear.totalMinutes
          ),
          totals: stats.selectedYear,
        })}
      </div>

      {/* Monthly Breakdowns: Top Watched Genres + Completed Marathons */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Top Watched Genres */}
        <section className="rounded-xl border border-slate-400 bg-slate-50 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-wide text-slate-900">
              <Film
                className="h-4 w-4 shrink-0 text-blue-700"
                aria-hidden="true"
              />
              <span>
                {monthShort} {viewYear} Top Watched Genres
              </span>
            </h2>
            <span className="font-mono text-xs font-semibold text-slate-600">
              {stats.topMonthGenres.length}{' '}
              {stats.topMonthGenres.length === 1 ? 'genre' : 'genres'}
            </span>
          </div>

          {stats.topMonthGenres.length === 0 ? (
            <p className="text-xs font-medium text-slate-600">
              No watched movies or TV shows logged in {monthName} {viewYear}.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {stats.topMonthGenres.map((g) => (
                <span
                  key={g.name}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-2.5 py-1 text-xs font-bold text-black"
                >
                  <span>{g.name}</span>
                  <span className="font-mono text-xs font-extrabold tabular-nums text-blue-800">
                    {g.count}
                  </span>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Completed Marathons */}
        <section className="rounded-xl border border-slate-400 bg-slate-50 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-wide text-slate-900">
              <Sparkles
                className="h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>
                {monthShort} {viewYear} Completed Marathons
              </span>
            </h2>
            <span className="font-mono text-xs font-bold tabular-nums text-emerald-800">
              {stats.marathonCompleted.totalNights}{' '}
              {stats.marathonCompleted.totalNights === 1 ? 'night' : 'nights'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-800 bg-blue-700 px-2.5 py-1 text-xs font-bold text-white">
              <span>Fridays</span>
              <span className="font-mono tabular-nums text-blue-100">
                {stats.marathonCompleted.friday}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-purple-800 bg-purple-700 px-2.5 py-1 text-xs font-bold text-white">
              <span>15th</span>
              <span className="font-mono tabular-nums text-purple-100">
                {stats.marathonCompleted.fifteenth}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-700 bg-amber-400 px-2.5 py-1 text-xs font-bold text-black">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Holidays</span>
              <span className="font-mono tabular-nums">
                {stats.marathonCompleted.holiday}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-800 bg-rose-700 px-2.5 py-1 text-xs font-bold text-white">
              <Cake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Birthdays</span>
              <span className="font-mono tabular-nums text-rose-100">
                {stats.marathonCompleted.birthday}
              </span>
            </span>
          </div>
        </section>
      </div>

      {/* Chronological Watch Log for Selected Month */}
      <section className="rounded-xl border border-slate-400 bg-slate-50 overflow-hidden">
        <div className="flex flex-col gap-2.5 border-b border-slate-400 bg-slate-900 px-4 py-3 text-white sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-sm sm:text-base font-extrabold tracking-tight text-white">
              {monthName} {viewYear} Watched Log
            </h2>
            <p className="text-xs text-slate-300">
              Chronological record of watched movies, TV episodes, and Chicago
              Bears games ({stats.selectedMonth.totalItems}{' '}
              {stats.selectedMonth.totalItems === 1 ? 'entry' : 'entries'} ·{' '}
              {formatWatchDuration(stats.selectedMonth.totalMinutes)})
            </p>
          </div>

          {/* Category Filter Switcher */}
          <div
            role="tablist"
            aria-label="Filter watched log by category"
            className="flex flex-wrap items-center gap-1"
          >
            {(
              [
                {
                  id: 'all',
                  label: `All (${stats.selectedMonth.totalItems})`,
                },
                {
                  id: 'movies',
                  label: `Movies (${stats.selectedMonth.movieCount})`,
                },
                {
                  id: 'shows',
                  label: `TV Shows (${stats.selectedMonth.episodeCount})`,
                },
                {
                  id: 'football',
                  label: `Football (${stats.selectedMonth.footballCount})`,
                },
              ] as const
            ).map((tab) => {
              const active = logFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setLogFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#01B4E4] text-[#05121D]'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredLogDays.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-bold text-slate-800">
              No watched{' '}
              {logFilter === 'all'
                ? 'movies, TV episodes, or Bears games'
                : logFilter === 'movies'
                  ? 'movies'
                  : logFilter === 'shows'
                    ? 'TV episodes'
                    : 'Chicago Bears games'}{' '}
              in {monthName} {viewYear}.
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Use the month arrows above to view another month, or mark items
              watched on the Calendar tab.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-300">
            {filteredLogDays.map((day) => (
              <div key={day.dateKey} className="bg-white p-3.5 sm:p-4 space-y-2.5">
                {/* Date Row Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs sm:text-sm font-extrabold text-black">
                      {formatShortCalendarDate(day.dateKey)}
                    </span>
                    {day.badges.map((badge, bIdx) => (
                      <span
                        key={`${badge.kind}-${bIdx}`}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-bold ${getBadgeChipStyle(
                          badge.kind
                        )}`}
                      >
                        {badge.shortLabel}
                      </span>
                    ))}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded border border-slate-400 bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-black">
                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{formatWatchDuration(day.totalMinutes)}</span>
                  </span>
                </div>

                {/* Watched Items List for This Date */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {day.items.map((item) => {
                    if (item.kind === 'movie') {
                      const posterUrl = getPosterUrl(item.posterPath, 'w342');
                      const clickable = Boolean(item.movie && onSelectMovie);
                      return (
                        <div
                          key={item.id}
                          onClick={
                            clickable && item.movie && onSelectMovie
                              ? () => onSelectMovie(item.movie!)
                              : undefined
                          }
                          role={clickable ? 'button' : undefined}
                          tabIndex={clickable ? 0 : undefined}
                          onKeyDown={
                            clickable && item.movie && onSelectMovie
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onSelectMovie(item.movie!);
                                  }
                                }
                              : undefined
                          }
                          className={`flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-2 ${
                            clickable
                              ? 'cursor-pointer transition-colors hover:border-blue-500 hover:bg-blue-50'
                              : ''
                          }`}
                        >
                          <div className="h-11 w-7.5 shrink-0 overflow-hidden rounded border border-slate-400 bg-slate-200">
                            {posterUrl ? (
                              <img
                                src={posterUrl}
                                alt={item.title}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-blue-800">
                                <Film className="h-3.5 w-3.5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-black leading-snug break-words">
                              {item.title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                Movie
                              </span>
                              {item.mpaRating && (
                                <span className="rounded border border-slate-400 bg-white px-1 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                                  {item.mpaRating}
                                </span>
                              )}
                              <span className="font-mono text-[11px] font-bold tabular-nums text-slate-700">
                                {formatWatchDuration(item.minutes)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (item.kind === 'show') {
                      return (
                        <div
                          key={item.id}
                          className="flex items-center gap-2.5 rounded-lg border border-emerald-300 bg-emerald-50/70 p-2"
                        >
                          <div className="h-11 w-7.5 shrink-0 overflow-hidden rounded border border-slate-400 bg-slate-200">
                            {item.imageMedium ? (
                              <img
                                src={item.imageMedium}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-emerald-900">
                                <Tv className="h-3.5 w-3.5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-black leading-snug break-words">
                              {item.name}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {item.episodeLabel && (
                                <span className="rounded bg-emerald-800 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-white">
                                  {item.episodeLabel}
                                </span>
                              )}
                              {item.network && (
                                <span className="text-[11px] font-medium text-slate-600">
                                  {item.network}
                                </span>
                              )}
                              <span className="font-mono text-[11px] font-bold tabular-nums text-slate-700">
                                {formatWatchDuration(item.minutes)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // Football (Chicago Bears)
                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-2.5 rounded-lg border-l-4 border-[#C83803] bg-[#0B162A] p-2.5 text-white"
                      >
                        <span
                          className="text-base leading-none shrink-0"
                          aria-hidden="true"
                        >
                          🏈
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-extrabold text-white leading-snug">
                            {item.matchup}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span
                              className={`font-mono text-[11px] font-bold ${
                                item.tone === 'win'
                                  ? 'text-emerald-300'
                                  : item.tone === 'loss'
                                    ? 'text-rose-300'
                                    : 'text-[#FF8C42]'
                              }`}
                            >
                              {item.subline}
                            </span>
                            <span className="font-mono text-[11px] font-bold tabular-nums text-slate-300">
                              {formatFootballHours(item.minutes)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
