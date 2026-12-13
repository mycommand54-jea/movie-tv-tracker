import { useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Cake,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  Sparkles,
  Trophy,
  Tv,
} from 'lucide-react';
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
  formatWeekRangeLabel,
  getSpecialBadgesForDate,
  getTodayDateKey,
  isBearsGameCountedAsWatched,
  MONTH_NAMES,
  resolveSlotRuntime,
} from '../utils/calendarDates';

interface CalendarWatchStatsBannerProps {
  viewYear: number;
  viewMonth: number; // 1-12
  scheduledDates: Record<string, ScheduledDayPlan>;
  bearsGames: BearsGame[];
  folders: WatchlistFolder[];
  activeShows: TvmazeShow[];
  birthdays: CalendarBirthday[];
  genres: Genre[];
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

const DEFAULT_EPISODE_MINUTES = 45;
const COLLAPSE_STORAGE_KEY = 'reeltrack_calendar_watch_stats_collapsed_v1';

function loadCollapsedPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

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
      className={`flex flex-col justify-between rounded-lg bg-white p-3 space-y-2 ${accentBorderClass}`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide ${titleColorClass}`}
        >
          {icon}
          <span>{title}</span>
        </span>
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${badgeClass}`}
        >
          {badgeText}
        </span>
      </div>

      {/* 3 Category Breakdown Rows */}
      <div className="space-y-1.5 text-xs">
        {/* 1. Movies */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <Film
              className="h-3.5 w-3.5 shrink-0 text-blue-700"
              aria-hidden="true"
            />
            <span>Movies</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-black">
            {formatWatchDuration(totals.movieMinutes)}{' '}
            <span className="font-sans text-[11px] font-medium text-slate-600">
              ({totals.movieCount}{' '}
              {totals.movieCount === 1 ? 'movie' : 'movies'})
            </span>
          </span>
        </div>

        {/* 2. TV Shows */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <Tv
              className="h-3.5 w-3.5 shrink-0 text-slate-900"
              aria-hidden="true"
            />
            <span>TV Shows</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-black">
            {formatWatchDuration(totals.tvMinutes)}{' '}
            <span className="font-sans text-[11px] font-medium text-slate-600">
              ({totals.episodeCount}{' '}
              {totals.episodeCount === 1 ? 'ep' : 'eps'})
            </span>
          </span>
        </div>

        {/* 3. Football (Chicago Bears) */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B162A]">
            <span className="text-xs leading-none" aria-hidden="true">
              🏈
            </span>
            <span>Football</span>
          </span>
          <span className="font-mono font-bold tabular-nums text-[#0B162A]">
            {formatFootballHours(totals.footballMinutes)}{' '}
            <span className="font-sans text-[11px] font-medium text-[#C83803]">
              ({totals.footballCount}{' '}
              {totals.footballCount === 1 ? 'game' : 'games'})
            </span>
          </span>
        </div>
      </div>

      {/* 4. Combined Grand Total */}
      <div
        className={`rounded-md border px-2.5 py-1.5 ${grandTotalBgClass}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wide">
            Total
          </span>
          <span className="font-mono text-sm sm:text-base font-extrabold tabular-nums">
            {formatWatchDuration(totals.totalMinutes)}
          </span>
        </div>
        {grandTotalSubtitle && (
          <p className="mt-0.5 text-right font-mono text-[11px] font-bold tabular-nums opacity-85">
            {grandTotalSubtitle}
          </p>
        )}
      </div>
    </div>
  );
}

export function CalendarWatchStatsBanner({
  viewYear,
  viewMonth,
  scheduledDates,
  bearsGames,
  folders,
  activeShows,
  birthdays,
  genres,
}: CalendarWatchStatsBannerProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(
    loadCollapsedPreference
  );

  function handleToggleCollapsed() {
    setIsCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(COLLAPSE_STORAGE_KEY, String(next));
        } catch {
          // Ignore storage write errors
        }
      }
      return next;
    });
  }

  const monthName = MONTH_NAMES[viewMonth - 1] ?? '';
  const monthShort = monthName.slice(0, 3);
  const monthPrefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}-`;
  const yearPrefix = `${viewYear}-`;
  const todayDateKey = getTodayDateKey();

  // Current week (Sunday–Saturday containing today)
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

  // Lookup maps for resolving movie & TV show genres cleanly
  const genreLookup = useMemo(() => {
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

    return { genreNameById, movieByItemKey, movieById, showById };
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

    const extractMovieGenres = (slot: ScheduledMovieSlot): string[] => {
      const resolvedMovie =
        slot.movieSnapshot ??
        genreLookup.movieByItemKey.get(slot.itemKey) ??
        (slot.movieId > 0 ? genreLookup.movieById.get(slot.movieId) : undefined);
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
          const name = genreLookup.genreNameById.get(gid);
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

      for (const movieSlot of filledMovies) {
        if (movieSlot.watched !== true) continue;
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
        }
        if (inSelectedYear) addMovie(selectedYear, mins);
      }

      for (const showSlot of filledShows) {
        if (showSlot.watched !== true) continue;
        watchedShowsOnDay += 1;
        const mins = resolveShowSlotMinutes(showSlot);

        if (inCurrentWeek) addEpisode(thisWeek, mins);
        if (inSelectedMonth) {
          addEpisode(selectedMonth, mins);
          const showMeta = genreLookup.showById.get(showSlot.showId);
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
        }
        if (inSelectedYear) addEpisode(selectedYear, mins);
      }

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

    // 2. Football (Completed Chicago Bears games = 3 hours / 180 mins each, respecting Watched/Skipped toggle)
    for (const game of bearsGames) {
      if (!game || !game.date) continue;
      if (!isBearsGameCountedAsWatched(game, todayDateKey)) continue;

      const inCurrentWeek = currentWeekInfo.dateKeys.has(game.date);
      const inSelectedMonth = game.date.startsWith(monthPrefix);
      const inSelectedYear = game.date.startsWith(yearPrefix);

      if (inCurrentWeek) addFootball(thisWeek, BEARS_GAME_DURATION_MINUTES);
      if (inSelectedMonth)
        addFootball(selectedMonth, BEARS_GAME_DURATION_MINUTES);
      if (inSelectedYear)
        addFootball(selectedYear, BEARS_GAME_DURATION_MINUTES);
    }

    const topMonthGenres = Array.from(monthGenreCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4)
      .map(([name, count]) => ({ name, count }));

    return {
      thisWeek,
      selectedMonth,
      selectedYear,
      topMonthGenres,
      marathonCompleted,
    };
  }, [
    scheduledDates,
    bearsGames,
    todayDateKey,
    currentWeekInfo,
    monthPrefix,
    yearPrefix,
    folderRuntimeByKey,
    genreLookup,
    birthdays,
  ]);

  return (
    <section
      aria-label="Calendar watch statistics"
      className="rounded-xl border border-slate-500 bg-slate-100 overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3.5 py-2 text-white">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-1.5">
            <BarChart3
              className="h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <h2 className="font-display text-xs sm:text-sm font-extrabold tracking-tight text-white">
              Calendar Watch Stats
            </h2>
          </div>

          <span className="hidden sm:inline text-slate-500" aria-hidden="true">
            |
          </span>

          <p className="font-mono text-xs font-semibold tabular-nums text-emerald-300">
            {monthName} {viewYear} Total:{' '}
            {formatWatchDuration(stats.selectedMonth.totalMinutes)}
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleCollapsed}
          aria-expanded={!isCollapsed}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-600 bg-slate-800 px-2.5 text-xs font-bold text-slate-100 transition-colors hover:border-white hover:bg-slate-700 cursor-pointer touch-manipulation"
        >
          <span>{isCollapsed ? 'Show Stats' : 'Hide Stats'}</span>
          {isCollapsed ? (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {!isCollapsed && (
        <div className="p-3 space-y-2.5">
          {/* 3 Period Summary Cards: This Week + Selected Month + Selected Year */}
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
            {renderPeriodBreakdownCard({
              title: 'This Week',
              badgeText: currentWeekInfo.rangeLabel,
              icon: (
                <Clock
                  className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
              ),
              accentBorderClass: 'border border-slate-400',
              titleColorClass: 'text-slate-800',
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
                  className="h-3.5 w-3.5 shrink-0 text-blue-700"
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
                  className="h-3.5 w-3.5 shrink-0 text-purple-700"
                  aria-hidden="true"
                />
              ),
              accentBorderClass: 'border border-slate-400',
              titleColorClass: 'text-slate-800',
              badgeClass: 'bg-purple-700 text-white',
              grandTotalBgClass:
                'border-purple-700/35 bg-purple-50 text-purple-950',
              grandTotalSubtitle: formatYearDaysConversion(
                stats.selectedYear.totalMinutes
              ),
              totals: stats.selectedYear,
            })}
          </div>

          {/* Compact Selected-Month Breakdown: Top Genres + Completed Marathon Nights */}
          <div className="flex flex-col gap-2 rounded-lg border border-slate-400 bg-white px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between">
            {/* Top Genres for Selected Month */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 font-extrabold text-slate-800 mr-1">
                <Film
                  className="h-3.5 w-3.5 text-blue-700"
                  aria-hidden="true"
                />
                <span>
                  {monthShort} {viewYear} Top Genres:
                </span>
              </span>
              {stats.topMonthGenres.length === 0 ? (
                <span className="font-medium text-slate-600">
                  No watched calendar items in {monthName} {viewYear}
                </span>
              ) : (
                stats.topMonthGenres.map((g) => (
                  <span
                    key={g.name}
                    className="inline-flex items-center gap-1 rounded border border-slate-400 bg-slate-100 px-2 py-0.5 text-xs font-bold text-black"
                  >
                    <span>{g.name}</span>
                    <span className="font-mono text-[11px] font-extrabold tabular-nums text-blue-800">
                      {g.count}
                    </span>
                  </span>
                ))
              )}
            </div>

            {/* Completed Marathon Nights for Selected Month */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs border-t border-slate-300 pt-2 lg:border-t-0 lg:pt-0">
              <span className="inline-flex items-center gap-1 font-extrabold text-slate-800 mr-1">
                <Tv
                  className="h-3.5 w-3.5 text-emerald-700"
                  aria-hidden="true"
                />
                <span>Completed Marathons:</span>
              </span>

              <span className="inline-flex items-center gap-1 rounded border border-blue-800 bg-blue-700 px-2 py-0.5 text-[11px] font-bold text-white">
                <span>Fridays</span>
                <span className="font-mono tabular-nums text-blue-100">
                  {stats.marathonCompleted.friday}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-purple-800 bg-purple-700 px-2 py-0.5 text-[11px] font-bold text-white">
                <span>15th</span>
                <span className="font-mono tabular-nums text-purple-100">
                  {stats.marathonCompleted.fifteenth}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-amber-700 bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-black">
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Holidays</span>
                <span className="font-mono tabular-nums">
                  {stats.marathonCompleted.holiday}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-rose-800 bg-rose-700 px-2 py-0.5 text-[11px] font-bold text-white">
                <Cake className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Birthdays</span>
                <span className="font-mono tabular-nums text-rose-100">
                  {stats.marathonCompleted.birthday}
                </span>
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
