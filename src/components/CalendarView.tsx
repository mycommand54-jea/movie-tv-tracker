import { useMemo, useState } from 'react';
import {
  Cake,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  List,
  Plus,
  Sparkles,
  Tv,
  Wand2,
} from 'lucide-react';
import { getPosterUrl } from '../config/tmdb';
import type {
  BearsGame,
  BearsGameLocation,
  CalendarBirthday,
  CuratedStreamingProvider,
  EnrichedMovie,
  ScheduledDayPlan,
  ScheduledMovieSlot,
  ScheduledShowSlot,
  SyncStatus,
  TvmazeShow,
  WatchlistFolder,
} from '../types/movie';
import {
  buildFolderRuntimeMap,
  buildMonthCalendarGrid,
  buildUpcomingAgenda,
  calculateDayTotalRuntime,
  formatBearsGameLabel,
  formatTotalMarathonRuntime,
  getRecommendedFolderIdForDate,
  isCalendarMovieDay,
  MONTH_NAMES,
  parseDateKey,
  pickAutoFillMoviesForDate,
  resolveDayShows,
  WEEKDAY_SHORT,
  type SpecialDayBadge,
} from '../utils/calendarDates';
import { BirthdaysModal } from './BirthdaysModal';
import { CalendarDayModal } from './CalendarDayModal';

interface CalendarViewProps {
  folders: WatchlistFolder[];
  activeShows: TvmazeShow[];
  scheduledDates: Record<string, ScheduledDayPlan>;
  birthdays: CalendarBirthday[];
  bearsGames: BearsGame[];
  bearsSyncStatus: SyncStatus;
  bearsLastSyncedAt: string | null;
  providers: CuratedStreamingProvider[];
  onSetSlot: (
    dateKey: string,
    slotIndex: number,
    movie: EnrichedMovie,
    sourceFolderId?: string
  ) => void;
  onClearSlot: (dateKey: string, slotIndex: number) => void;
  onClearDay: (dateKey: string) => void;
  onSetShowSlot: (
    dateKey: string,
    slotIndex: number,
    show: TvmazeShow
  ) => void;
  onUpdateShowSlotEpisode: (
    dateKey: string,
    slotIndex: number,
    updates: { season?: number | null; episode?: number | null }
  ) => void;
  onToggleShowSlotWatched: (dateKey: string, slotIndex: number) => void;
  onClearShowSlot: (dateKey: string, slotIndex: number) => void;
  onSwitchDayToMovies: (dateKey: string) => void;
  onSwitchDayToShows: (dateKey: string) => void;
  onAutoFillDay: (
    dateKey: string,
    picks: Array<{ movie: EnrichedMovie; sourceFolderId?: string }>
  ) => number;
  onMarkSlotWatched: (dateKey: string, slotIndex: number) => void;
  onAddBirthday: (name: string, month: number, day: number) => void;
  onDeleteBirthday: (birthdayId: string) => void;
  onAddBearsGame: (
    date: string,
    opponent: string,
    location: BearsGameLocation,
    kickoffTime: string
  ) => void;
  onUpdateBearsGame: (
    gameId: string,
    updates: {
      date: string;
      opponent: string;
      location: BearsGameLocation;
      kickoffTime: string;
    }
  ) => void;
  onDeleteBearsGame: (gameId: string) => void;
  onRefreshBearsSchedule: () => void;
  onSelectMovie: (movie: EnrichedMovie) => void;
  onNotify: (message: string) => void;
}

type CalendarDisplayMode = 'month' | 'agenda';

function getBadgeStyle(kind: SpecialDayBadge['kind']): string {
  switch (kind) {
    case 'birthday':
      return 'bg-rose-700 text-white border-rose-800 font-semibold';
    case 'holiday':
      return 'bg-amber-400 text-black border-amber-700 font-bold';
    case 'fifteenth':
      return 'bg-purple-700 text-white border-purple-800 font-semibold';
    case 'friday':
    default:
      return 'bg-blue-700 text-white border-blue-800 font-semibold';
  }
}

export function CalendarView({
  folders,
  activeShows,
  scheduledDates,
  birthdays,
  bearsGames,
  bearsSyncStatus,
  bearsLastSyncedAt,
  providers,
  onSetSlot,
  onClearSlot,
  onClearDay,
  onSetShowSlot,
  onUpdateShowSlotEpisode,
  onToggleShowSlotWatched,
  onClearShowSlot,
  onSwitchDayToMovies,
  onSwitchDayToShows,
  onAutoFillDay,
  onMarkSlotWatched,
  onAddBirthday,
  onDeleteBirthday,
  onAddBearsGame,
  onUpdateBearsGame,
  onDeleteBearsGame,
  onRefreshBearsSchedule,
  onSelectMovie,
  onNotify,
}: CalendarViewProps) {
  const now = new Date();
  const [viewYear, setViewYear] = useState<number>(now.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(now.getMonth() + 1); // 1-12
  const [displayMode, setDisplayMode] = useState<CalendarDisplayMode>('month');
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [isBirthdaysOpen, setIsBirthdaysOpen] = useState(false);

  const watchedKeys = useMemo(() => {
    const watchedFolder = folders.find(
      (f) => f.id === 'watched' || f.name.toLowerCase() === 'watched'
    );
    return new Set(watchedFolder?.items.map((e) => e.itemKey) ?? []);
  }, [folders]);

  const folderRuntimeByKey = useMemo(
    () => buildFolderRuntimeMap(folders),
    [folders]
  );

  const monthCells = useMemo(
    () => buildMonthCalendarGrid(viewYear, viewMonth, birthdays, bearsGames),
    [viewYear, viewMonth, birthdays, bearsGames]
  );

  const upcomingAgenda = useMemo(
    () => buildUpcomingAgenda(scheduledDates, birthdays, bearsGames, 120),
    [scheduledDates, birthdays, bearsGames]
  );

  const monthStats = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}-`;
    let daysWithMovies = 0;
    let totalMovies = 0;
    let totalWatched = 0;
    let totalShows = 0;

    for (const [dKey, plan] of Object.entries(scheduledDates)) {
      if (!dKey.startsWith(prefix)) continue;
      const filled = plan.slots.filter((s): s is ScheduledMovieSlot => Boolean(s));
      if (filled.length > 0) {
        daysWithMovies += 1;
        totalMovies += filled.length;
        totalWatched += filled.filter(
          (s) => s.watched || watchedKeys.has(s.itemKey)
        ).length;
      }
      if (plan.showSlots) {
        const filledShowsInDay = plan.showSlots.filter(
          (s): s is ScheduledShowSlot => Boolean(s)
        );
        totalShows += filledShowsInDay.length;
        totalWatched += filledShowsInDay.filter((s) => Boolean(s.watched)).length;
      }
    }

    return { daysWithMovies, totalMovies, totalWatched, totalShows };
  }, [scheduledDates, viewYear, viewMonth, watchedKeys]);

  function handlePrevMonth() {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleJumpToday() {
    const today = new Date();
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth() + 1);
  }

  function handleQuickAutoFillFromAgenda(dateKey: string) {
    const existingPlan = scheduledDates[dateKey];
    const existingSlots = [
      existingPlan?.slots[0] ?? null,
      existingPlan?.slots[1] ?? null,
      existingPlan?.slots[2] ?? null,
    ];
    const emptyCount = existingSlots.filter((s) => !s).length;
    if (emptyCount === 0) return;

    const alreadyKeys = new Set(
      existingSlots
        .filter((s): s is ScheduledMovieSlot => Boolean(s))
        .map((s) => s.itemKey)
    );
    const picks = pickAutoFillMoviesForDate({
      dateKey,
      folders,
      scheduledDates,
      birthdays,
      alreadyInDayKeys: alreadyKeys,
      neededCount: emptyCount,
    });

    if (picks.length === 0) {
      onNotify(
        'No saved movies available to auto-fill — open the date to search TMDB'
      );
      return;
    }

    const filled = onAutoFillDay(dateKey, picks);
    const rec = getRecommendedFolderIdForDate(dateKey, birthdays);
    if (filled > 0) {
      onNotify(
        `Auto-filled ${filled} ${filled === 1 ? 'movie' : 'movies'} from ${rec.reason}`
      );
    }
  }

  return (
    <div className="rounded-2xl border-2 border-slate-500 bg-white p-4 sm:p-5 text-black shadow-sm space-y-4">
      {/* Header & Controls Toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-500 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-black">
              {displayMode === 'month' ? (
                <>
                  {MONTH_NAMES[viewMonth - 1]}{' '}
                  <span className="font-mono tabular-nums text-slate-700">
                    {viewYear}
                  </span>
                </>
              ) : (
                'Upcoming Movie & TV Schedule'
              )}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-700">
              {displayMode === 'month' ? (
                <>
                  <span className="font-mono font-bold tabular-nums text-black">
                    {monthStats.totalMovies}
                  </span>{' '}
                  {monthStats.totalMovies === 1 ? 'movie' : 'movies'} scheduled
                  across{' '}
                  <span className="font-mono font-bold tabular-nums text-black">
                    {monthStats.daysWithMovies}
                  </span>{' '}
                  {monthStats.daysWithMovies === 1 ? 'day' : 'days'}
                  {monthStats.totalShows > 0 && (
                    <>
                      {' · '}
                      <span className="font-mono font-bold tabular-nums text-black">
                        {monthStats.totalShows}{' '}
                        {monthStats.totalShows === 1 ? 'TV show' : 'TV shows'}
                      </span>
                    </>
                  )}
                  {monthStats.totalWatched > 0 && (
                    <>
                      {' · '}
                      <span className="font-mono font-bold tabular-nums text-emerald-800">
                        {monthStats.totalWatched} watched
                      </span>
                    </>
                  )}
                </>
              ) : (
                <>
                  Next 120 days of Fridays, 15th Marathons, US Holidays,
                  Birthdays, Chicago Bears Games, and scheduled lineups
                </>
              )}
            </p>
          </div>
        </div>

        {/* Right Controls: Month Navigation + Mode Toggle + Birthdays Manager */}
        <div className="flex flex-wrap items-center gap-2">
          {displayMode === 'month' && (
            <div className="inline-flex items-center rounded-lg border border-slate-500 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                title="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-md text-black transition-colors hover:bg-white touch-manipulation"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="h-8 rounded-md px-2.5 text-xs font-bold text-black transition-colors hover:bg-white whitespace-nowrap touch-manipulation"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                title="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-md text-black transition-colors hover:bg-white touch-manipulation"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Month / Upcoming Agenda Toggle */}
          <div
            role="tablist"
            aria-label="Calendar display mode"
            className="inline-flex items-center rounded-lg border border-slate-500 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'month'}
              onClick={() => setDisplayMode('month')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                displayMode === 'month'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-800 hover:bg-white hover:text-black'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Month</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'agenda'}
              onClick={() => setDisplayMode('agenda')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                displayMode === 'agenda'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-800 hover:bg-white hover:text-black'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upcoming Agenda</span>
            </button>
          </div>

          {/* Manage Birthdays & Events Button */}
          <button
            type="button"
            onClick={() => setIsBirthdaysOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-800 bg-rose-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-rose-800 whitespace-nowrap shrink-0 touch-manipulation"
          >
            <Cake className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Manage Birthdays & Events</span>
            {birthdays.length > 0 && (
              <span className="font-mono text-[11px] font-bold tabular-nums text-rose-100">
                ({birthdays.length})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Special Days Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-blue-800 bg-blue-700 px-2 py-0.5 text-[11px] font-semibold text-white">
            Friday Night (3 Movies)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-purple-800 bg-purple-700 px-2 py-0.5 text-[11px] font-semibold text-white">
            15th Marathon (3 Movies)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-amber-700 bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-black">
            US Holiday
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-rose-800 bg-rose-700 px-2 py-0.5 text-[11px] font-semibold text-white">
            Birthday / Event
          </span>
          <span className="inline-flex items-center gap-1 rounded border-l-4 border-[#C83803] bg-[#0B162A] px-2 py-0.5 text-[11px] font-bold text-white">
            <span aria-hidden="true">🏈</span>
            <span>Chicago Bears Game</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
            <Tv className="h-3 w-3 text-white" aria-hidden="true" />
            <span>TV Show Day (Manual 3 Shows)</span>
          </span>
        </div>
        <span className="text-[11px] font-medium text-slate-700">
          Click any date to plan movies, TV shows, or Bears games
        </span>
      </div>

      {/* MONTHLY CALENDAR GRID VIEW */}
      {displayMode === 'month' ? (
        <div className="overflow-x-auto rounded-xl border-2 border-slate-500 bg-white">
          <div className="min-w-[740px]">
            {/* Dark Charcoal Weekday Header Row */}
            <div className="grid grid-cols-7 divide-x divide-slate-700 border-b border-slate-500 bg-slate-900">
              {WEEKDAY_SHORT.map((dayName) => (
                <div
                  key={dayName}
                  className="px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-white"
                >
                  {dayName}
                </div>
              ))}
            </div>

            {/* Day Cells with crisp 1px dark slate-500 (#64748B) grid lines */}
            <div className="grid grid-cols-7 gap-px bg-slate-500">
              {monthCells.map((cell) => {
                const plan = scheduledDates[cell.dateKey] ?? null;
                const isMovieDay = isCalendarMovieDay(cell.badges, plan);
                const filledSlots = plan
                  ? plan.slots.filter((s): s is ScheduledMovieSlot => Boolean(s))
                  : [];
                const watchedCount = filledSlots.filter(
                  (s) => s.watched || watchedKeys.has(s.itemKey)
                ).length;
                const allWatched =
                  filledSlots.length === 3 && watchedCount === 3;
                const isSpecialDay = cell.badges.length > 0;
                const dayTotalMinutes = calculateDayTotalRuntime(
                  filledSlots,
                  folderRuntimeByKey
                );
                const formattedDayRuntime =
                  formatTotalMarathonRuntime(dayTotalMinutes);

                const showSlots = !isMovieDay
                  ? resolveDayShows(plan, activeShows)
                  : [null, null, null];
                const filledShows = showSlots.filter(
                  (s): s is ScheduledShowSlot => Boolean(s)
                );
                const watchedShowsCount = filledShows.filter((s) =>
                  Boolean(s.watched)
                ).length;
                const allFilledShowsWatched =
                  filledShows.length > 0 &&
                  watchedShowsCount === filledShows.length;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(cell.dateKey)}
                    className={`group flex min-h-[154px] flex-col justify-between p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 touch-manipulation ${
                      !cell.isCurrentMonth
                        ? 'bg-slate-200 text-slate-600 hover:bg-slate-300/80'
                        : cell.isToday
                          ? 'bg-white ring-2 ring-inset ring-blue-700 hover:bg-slate-50'
                          : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    {/* Top Row: Day Number + Movie Progress / TV Badge */}
                    <div className="w-full space-y-1.5">
                      <div className="flex items-start justify-between gap-1">
                        <span
                          className={`inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-base font-bold leading-none tabular-nums ${
                            cell.isToday
                              ? 'bg-blue-700 text-white'
                              : cell.isCurrentMonth
                                ? 'text-black'
                                : 'text-slate-600'
                          }`}
                        >
                          {cell.day}
                        </span>

                        {isMovieDay ? (
                          filledSlots.length > 0 ? (
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              <span
                                className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                                  allWatched ||
                                  (watchedCount === filledSlots.length &&
                                    watchedCount > 0)
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-blue-700 text-white'
                                }`}
                              >
                                {allWatched && (
                                  <CheckCircle2
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  {watchedCount === filledSlots.length &&
                                  watchedCount > 0
                                    ? `${watchedCount}/3 Watched`
                                    : `${filledSlots.length}/3`}
                                </span>
                              </span>
                              {formattedDayRuntime && (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded border border-slate-500 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-black"
                                  title={`Total marathon runtime: ${formattedDayRuntime}`}
                                >
                                  <Clock
                                    className="h-2.5 w-2.5 shrink-0 text-black"
                                    aria-hidden="true"
                                  />
                                  <span>{formattedDayRuntime}</span>
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="opacity-0 transition-opacity group-hover:opacity-100 text-slate-700">
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )
                        ) : filledShows.length > 0 ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                              allFilledShowsWatched
                                ? 'bg-emerald-700 text-white'
                                : 'bg-slate-900 text-white'
                            }`}
                            title={
                              allFilledShowsWatched
                                ? `${watchedShowsCount} of 3 TV shows watched`
                                : `${filledShows.length} of 3 TV shows scheduled`
                            }
                          >
                            {allFilledShowsWatched ? (
                              <CheckCircle2
                                className="h-2.5 w-2.5 shrink-0 text-white"
                                aria-hidden="true"
                              />
                            ) : (
                              <Tv
                                className="h-2.5 w-2.5 shrink-0 text-white"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {allFilledShowsWatched
                                ? `${watchedShowsCount}/3 Watched`
                                : `${filledShows.length}/3 Shows`}
                            </span>
                          </span>
                        ) : (
                          <span className="opacity-0 transition-opacity group-hover:opacity-100 text-slate-700">
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </div>

                      {/* Solid High-Contrast Special Day Badges (Friday, 15th, Holiday, Birthday) */}
                      {cell.badges.length > 0 && (
                        <div className="flex flex-col gap-1">
                          {cell.badges.map((badge, bIdx) => (
                            <span
                              key={`${badge.kind}-${bIdx}`}
                              className={`inline-flex items-center gap-1 truncate rounded border px-1.5 py-0.5 text-[10.5px] leading-tight ${getBadgeStyle(
                                badge.kind
                              )}`}
                              title={badge.label}
                            >
                              {badge.kind === 'birthday' && (
                                <Cake
                                  className="h-2.5 w-2.5 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              {badge.kind === 'holiday' && (
                                <Sparkles
                                  className="h-2.5 w-2.5 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="truncate">
                                {badge.shortLabel}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Custom Movie Marathon Day indicator on a regular weekday */}
                      {isMovieDay && !isSpecialDay && (
                        <span className="inline-flex items-center gap-1 truncate rounded border border-blue-800 bg-blue-700 px-1.5 py-0.5 text-[10.5px] font-semibold leading-tight text-white">
                          <Film
                            className="h-2.5 w-2.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Movie Night</span>
                        </span>
                      )}

                      {/* Chicago Bears Game Overlay Badges (Navy & Orange, never replaces movie/TV slots) */}
                      {cell.bearsGames.length > 0 && (
                        <div className="flex flex-col gap-1">
                          {cell.bearsGames.map((game) => {
                            const label = formatBearsGameLabel(game);
                            return (
                              <span
                                key={game.id}
                                title={label}
                                className="inline-flex items-center gap-1 truncate rounded border-l-4 border-[#C83803] bg-[#0B162A] px-1.5 py-0.5 text-[10.5px] font-bold leading-tight text-white"
                              >
                                <span
                                  className="shrink-0 text-[10px]"
                                  aria-hidden="true"
                                >
                                  🏈
                                </span>
                                <span className="truncate">{label}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Bottom Area: Crisp High-Contrast Movie & TV Show Rows on Pure White */}
                    <div className="mt-2 w-full">
                      {isMovieDay ? (
                        filledSlots.length > 0 ? (
                          <div className="space-y-1">
                            {filledSlots.map((slot) => {
                              const thumb = getPosterUrl(slot.posterPath, 'w342');
                              const isWatched =
                                slot.watched || watchedKeys.has(slot.itemKey);
                              return (
                                <div
                                  key={slot.itemKey}
                                  title={slot.title}
                                  className={`flex items-center gap-1.5 rounded border px-1.5 py-1 transition-colors ${
                                    isWatched
                                      ? 'border-emerald-700 bg-emerald-100 text-black hover:bg-emerald-200'
                                      : 'border-slate-500 bg-slate-100 text-black hover:bg-slate-200'
                                  }`}
                                >
                                  <div className="h-6 w-4 shrink-0 overflow-hidden rounded-[2px] border border-slate-500 bg-slate-200">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={slot.title}
                                        className="h-full w-full object-cover"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center text-slate-700">
                                        <Film className="h-2.5 w-2.5" />
                                      </div>
                                    )}
                                  </div>
                                  <span
                                    className={`min-w-0 flex-1 truncate text-[11px] font-semibold leading-tight ${
                                      isWatched
                                        ? 'text-emerald-950 line-through'
                                        : 'text-black'
                                    }`}
                                  >
                                    {slot.title}
                                  </span>
                                  {isWatched && (
                                    <CheckCircle2
                                      className="h-3.5 w-3.5 shrink-0 text-emerald-800"
                                      aria-hidden="true"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p
                            className={`text-[11px] font-medium ${
                              cell.isCurrentMonth
                                ? 'text-slate-700 group-hover:text-black'
                                : 'text-slate-600'
                            }`}
                          >
                            0/3 · Plan 3 movies
                          </p>
                        )
                      ) : filledShows.length > 0 ? (
                        <div className="space-y-1">
                          {filledShows.map((showSlot, sIdx) => {
                            const isShowWatched = Boolean(showSlot.watched);
                            const epTag =
                              showSlot.season !== null &&
                              showSlot.episode !== null
                                ? `S${showSlot.season} E${showSlot.episode}`
                                : showSlot.season !== null
                                  ? `S${showSlot.season}`
                                  : showSlot.episode !== null
                                    ? `E${showSlot.episode}`
                                    : null;
                            return (
                              <div
                                key={
                                  showSlot.slotId ||
                                  `${cell.dateKey}-show-${sIdx}`
                                }
                                title={`${showSlot.name}${
                                  epTag ? ` (${epTag})` : ''
                                }${isShowWatched ? ' · Watched' : ''}`}
                                className={`flex items-center gap-1.5 rounded border px-1.5 py-1 transition-colors ${
                                  isShowWatched
                                    ? 'border-emerald-700 bg-emerald-100 text-black hover:bg-emerald-200'
                                    : 'border-slate-500 bg-slate-100 text-black hover:bg-slate-200'
                                }`}
                              >
                                <div className="h-6 w-4 shrink-0 overflow-hidden rounded-[2px] border border-slate-500 bg-slate-200">
                                  {showSlot.imageMedium ? (
                                    <img
                                      src={showSlot.imageMedium}
                                      alt={showSlot.name}
                                      referrerPolicy="no-referrer"
                                      className="h-full w-full object-cover"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-slate-700">
                                      <Tv className="h-2.5 w-2.5" />
                                    </div>
                                  )}
                                </div>
                                <span
                                  className={`min-w-0 flex-1 truncate text-[11px] font-semibold leading-tight ${
                                    isShowWatched
                                      ? 'text-emerald-950 line-through'
                                      : 'text-black'
                                  }`}
                                >
                                  {showSlot.name}
                                </span>
                                {epTag && (
                                  <span
                                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums ${
                                      isShowWatched
                                        ? 'bg-emerald-800 text-white'
                                        : 'bg-slate-900 text-white'
                                    }`}
                                  >
                                    {epTag}
                                  </span>
                                )}
                                {isShowWatched && (
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 shrink-0 text-emerald-800"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p
                          className={`text-[11px] font-medium ${
                            cell.isCurrentMonth
                              ? 'text-slate-700 group-hover:text-black'
                              : 'text-slate-600'
                          }`}
                        >
                          0/3 · Plan 3 shows
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* UPCOMING AGENDA LIST VIEW */
        <div className="space-y-2.5">
          {upcomingAgenda.length === 0 ? (
            <div className="rounded-xl border border-slate-500 bg-slate-100 px-6 py-12 text-center">
              <CalendarDays
                className="mx-auto h-9 w-9 text-slate-700"
                aria-hidden="true"
              />
              <h2 className="mt-3 font-display text-lg font-bold text-black">
                No upcoming dates found
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-700">
                Switch to Month view to schedule movies or TV shows on any date.
              </p>
            </div>
          ) : (
            upcomingAgenda.map((item) => {
              const { month, day, date } = parseDateKey(item.dateKey);
              const weekdayShort = WEEKDAY_SHORT[date.getDay()];
              const monthShort = MONTH_NAMES[month - 1].slice(0, 3);
              const isMovieDay = isCalendarMovieDay(item.badges, item.plan);
              const slots = [
                item.plan?.slots[0] ?? null,
                item.plan?.slots[1] ?? null,
                item.plan?.slots[2] ?? null,
              ];
              const filledCount = slots.filter(Boolean).length;
              const watchedCount = slots.filter(
                (s) => s && (s.watched || watchedKeys.has(s.itemKey))
              ).length;
              const dayTotalMinutes = calculateDayTotalRuntime(
                slots,
                folderRuntimeByKey
              );
              const formattedDayRuntime =
                formatTotalMarathonRuntime(dayTotalMinutes);

              const showSlots = !isMovieDay
                ? resolveDayShows(item.plan, activeShows)
                : [null, null, null];
              const filledShowCount = showSlots.filter(Boolean).length;
              const watchedShowCount = showSlots.filter((s) =>
                Boolean(s?.watched)
              ).length;

              return (
                <div
                  key={item.dateKey}
                  className={`flex flex-col gap-3 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                    item.isToday
                      ? 'border-2 border-blue-700 bg-white'
                      : 'border-slate-500 bg-white hover:bg-slate-50'
                  }`}
                >
                  {/* Date Stamp + Badges */}
                  <div className="flex items-start gap-3.5 min-w-0 sm:w-64 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(item.dateKey)}
                      className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border text-center ${
                        item.isToday
                          ? 'border-blue-800 bg-blue-700 text-white'
                          : 'border-slate-500 bg-slate-900 text-white'
                      }`}
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                        {weekdayShort}
                      </span>
                      <span className="font-mono text-lg font-extrabold leading-none tabular-nums">
                        {day}
                      </span>
                      <span className="text-[10px] font-semibold uppercase opacity-90">
                        {monthShort}
                      </span>
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.isToday && (
                          <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            Today
                          </span>
                        )}
                        {isMovieDay ? (
                          <>
                            <span className="font-mono text-xs font-bold tabular-nums text-black">
                              {filledCount}/3 Scheduled
                            </span>
                            {formattedDayRuntime && (
                              <span
                                className="inline-flex items-center gap-1 rounded border border-slate-500 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-black"
                                title={`Total marathon runtime: ${formattedDayRuntime}`}
                              >
                                <Clock
                                  className="h-3 w-3 shrink-0 text-black"
                                  aria-hidden="true"
                                />
                                <span>{formattedDayRuntime}</span>
                              </span>
                            )}
                            {watchedCount > 0 && (
                              <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                                {watchedCount}/3 Watched
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                              <Tv className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>
                                {filledShowCount > 0
                                  ? `${filledShowCount}/3 Shows`
                                  : '0/3 · Plan 3 shows'}
                              </span>
                            </span>
                            {watchedShowCount > 0 && (
                              <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                                {watchedShowCount}/3 Watched
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {item.badges.map((badge, idx) => (
                          <span
                            key={`${badge.kind}-${idx}`}
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${getBadgeStyle(
                              badge.kind
                            )}`}
                          >
                            {badge.kind === 'birthday' && (
                              <Cake className="h-3 w-3" aria-hidden="true" />
                            )}
                            {badge.kind === 'holiday' && (
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{badge.label}</span>
                          </span>
                        ))}
                        {item.bearsGames.map((game) => {
                          const label = formatBearsGameLabel(game);
                          return (
                            <span
                              key={game.id}
                              title={label}
                              className="inline-flex items-center gap-1 rounded border-l-4 border-[#C83803] bg-[#0B162A] px-1.5 py-0.5 text-[11px] font-bold text-white"
                            >
                              <span aria-hidden="true">🏈</span>
                              <span>{label}</span>
                            </span>
                          );
                        })}
                        {!isMovieDay && (
                          <span className="inline-flex items-center gap-1 rounded border border-slate-900 bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                            <Tv className="h-3 w-3" aria-hidden="true" />
                            <span>TV Show Day</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 3-Slot Compact Lineup Preview */}
                  {isMovieDay ? (
                    <div className="grid flex-1 grid-cols-3 gap-2">
                      {slots.map((slot, sIdx) => {
                        if (!slot) {
                          return (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => setSelectedDateKey(item.dateKey)}
                              className="flex h-14 items-center justify-center gap-1 rounded-lg border border-dashed border-slate-500 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 transition-colors hover:border-blue-700 hover:bg-slate-100 hover:text-black touch-manipulation"
                            >
                              <Plus className="h-3 w-3 shrink-0" />
                              <span className="truncate">Movie {sIdx + 1}</span>
                            </button>
                          );
                        }

                        const thumb = getPosterUrl(slot.posterPath, 'w342');
                        const isWatched =
                          slot.watched || watchedKeys.has(slot.itemKey);

                        return (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => setSelectedDateKey(item.dateKey)}
                            className={`flex h-14 items-center gap-2 overflow-hidden rounded-lg border px-2 text-left transition-colors touch-manipulation ${
                              isWatched
                                ? 'border-emerald-700 bg-emerald-100 hover:bg-emerald-200'
                                : 'border-slate-500 bg-slate-100 hover:bg-slate-200'
                            }`}
                          >
                            <div className="h-10 w-7 shrink-0 overflow-hidden rounded border border-slate-500 bg-slate-200">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={slot.title}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-700">
                                  <Film className="h-3 w-3" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-xs font-semibold ${
                                  isWatched
                                    ? 'text-emerald-950 line-through'
                                    : 'text-black'
                                }`}
                              >
                                {slot.title}
                              </p>
                              <p className="text-[10.5px] font-medium text-slate-700">
                                {isWatched ? (
                                  <span className="font-bold text-emerald-800">
                                    Watched
                                  </span>
                                ) : (
                                  `Slot ${sIdx + 1}`
                                )}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid flex-1 grid-cols-3 gap-2">
                      {showSlots.map((showSlot, sIdx) => {
                        if (!showSlot) {
                          return (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => setSelectedDateKey(item.dateKey)}
                              className="flex h-14 items-center justify-center gap-1 rounded-lg border border-dashed border-slate-500 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 transition-colors hover:border-slate-900 hover:bg-slate-100 hover:text-black touch-manipulation"
                            >
                              <Plus className="h-3 w-3 shrink-0" />
                              <span className="truncate">Show {sIdx + 1}</span>
                            </button>
                          );
                        }

                        const isShowWatched = Boolean(showSlot.watched);
                        return (
                          <button
                            key={showSlot.slotId || `agenda-show-${sIdx}`}
                            type="button"
                            onClick={() => setSelectedDateKey(item.dateKey)}
                            className={`flex h-14 items-center gap-2 overflow-hidden rounded-lg border px-2 text-left transition-colors touch-manipulation ${
                              isShowWatched
                                ? 'border-emerald-700 bg-emerald-100 hover:bg-emerald-200'
                                : 'border-slate-500 bg-slate-100 hover:bg-slate-200'
                            }`}
                          >
                            <div className="h-10 w-7 shrink-0 overflow-hidden rounded border border-slate-500 bg-slate-200">
                              {showSlot.imageMedium ? (
                                <img
                                  src={showSlot.imageMedium}
                                  alt={showSlot.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-700">
                                  <Tv className="h-3 w-3" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                <p
                                  className={`truncate text-xs font-semibold ${
                                    isShowWatched
                                      ? 'text-emerald-950 line-through'
                                      : 'text-black'
                                  }`}
                                >
                                  {showSlot.name}
                                </p>
                                {isShowWatched && (
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 shrink-0 text-emerald-800"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] font-medium text-slate-700">
                                {showSlot.season !== null &&
                                showSlot.episode !== null ? (
                                  <span
                                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums ${
                                      isShowWatched
                                        ? 'bg-emerald-800 text-white'
                                        : 'bg-slate-900 text-white'
                                    }`}
                                  >
                                    S{showSlot.season} E{showSlot.episode}
                                  </span>
                                ) : null}
                                {isShowWatched ? (
                                  <span className="font-bold text-emerald-800">
                                    Watched
                                  </span>
                                ) : showSlot.network ? (
                                  <span className="truncate">
                                    {showSlot.network}
                                  </span>
                                ) : showSlot.season === null ? (
                                  <span>Show {sIdx + 1}</span>
                                ) : null}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick Actions */}
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {isMovieDay && filledCount < 3 && (
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickAutoFillFromAgenda(item.dateKey)
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-800 bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap touch-manipulation"
                      >
                        <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Auto-Fill 3</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(item.dateKey)}
                      className="inline-flex h-9 items-center rounded-lg border border-slate-500 bg-white px-3 text-xs font-bold text-black transition-colors hover:bg-slate-100 whitespace-nowrap touch-manipulation"
                    >
                      Manage
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Day Lineup Modal */}
      <CalendarDayModal
        dateKey={selectedDateKey}
        plan={selectedDateKey ? scheduledDates[selectedDateKey] ?? null : null}
        folders={folders}
        activeShows={activeShows}
        scheduledDates={scheduledDates}
        birthdays={birthdays}
        bearsGames={bearsGames}
        providers={providers}
        onClose={() => setSelectedDateKey(null)}
        onSetSlot={onSetSlot}
        onClearSlot={onClearSlot}
        onClearDay={onClearDay}
        onSetShowSlot={onSetShowSlot}
        onUpdateShowSlotEpisode={onUpdateShowSlotEpisode}
        onToggleShowSlotWatched={onToggleShowSlotWatched}
        onClearShowSlot={onClearShowSlot}
        onSwitchDayToMovies={onSwitchDayToMovies}
        onSwitchDayToShows={onSwitchDayToShows}
        onAutoFillDay={onAutoFillDay}
        onMarkSlotWatched={onMarkSlotWatched}
        onAddBearsGame={onAddBearsGame}
        onUpdateBearsGame={onUpdateBearsGame}
        onDeleteBearsGame={onDeleteBearsGame}
        onSelectMovie={onSelectMovie}
        onNotify={onNotify}
      />

      {/* Recurring Birthdays, Events & Chicago Bears Games Modal */}
      <BirthdaysModal
        isOpen={isBirthdaysOpen}
        birthdays={birthdays}
        bearsGames={bearsGames}
        bearsSyncStatus={bearsSyncStatus}
        bearsLastSyncedAt={bearsLastSyncedAt}
        onClose={() => setIsBirthdaysOpen(false)}
        onAddBirthday={onAddBirthday}
        onDeleteBirthday={onDeleteBirthday}
        onAddBearsGame={onAddBearsGame}
        onUpdateBearsGame={onUpdateBearsGame}
        onDeleteBearsGame={onDeleteBearsGame}
        onRefreshBearsSchedule={onRefreshBearsSchedule}
      />
    </div>
  );
}
