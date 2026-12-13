import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cake,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  GripVertical,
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
  Genre,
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
  buildWeekCalendarGrid,
  calculateDayWatchedAndPlannedRuntime,
  formatBearsGameLabel,
  formatBearsMatchupLine,
  formatLongCalendarDate,
  formatTotalMarathonRuntime,
  formatWeekRangeLabel,
  getBearsBadgeSubline,
  getBearsSublineColorClass,
  getRecommendedFolderIdForDate,
  getTodayDateKey,
  isBearsGameCompleted,
  isBearsGameCountedAsWatched,
  MONTH_NAMES,
  parseDateKey,
  pickAutoFillMoviesForDate,
  resolveSlotRuntime,
  resolveUnifiedDaySlots,
  shiftDateKeyByDays,
  WEEKDAY_SHORT,
  type CalendarDayCell,
  type SpecialDayBadge,
  type UnifiedCalendarSlot,
} from '../utils/calendarDates';
import { BirthdaysModal } from './BirthdaysModal';
import { CalendarDayModal } from './CalendarDayModal';

interface CalendarViewProps {
  viewYear: number;
  viewMonth: number;
  onChangeMonthYear: (year: number, month: number) => void;
  folders: WatchlistFolder[];
  activeShows: TvmazeShow[];
  scheduledDates: Record<string, ScheduledDayPlan>;
  birthdays: CalendarBirthday[];
  bearsGames: BearsGame[];
  bearsSyncStatus: SyncStatus;
  bearsLastSyncedAt: string | null;
  genres: Genre[];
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
  onMoveCalendarItem: (
    kind: 'movie' | 'show',
    fromDateKey: string,
    fromSlotIndex: number,
    toDateKey: string
  ) => boolean;
  onAutoFillDay: (
    dateKey: string,
    picks: Array<{ movie: EnrichedMovie; sourceFolderId?: string }>
  ) => number;
  onMarkSlotWatched: (dateKey: string, slotIndex: number) => void;
  onAddBirthday: (
    name: string,
    month: number,
    day: number,
    startYear?: number
  ) => void;
  onUpdateBirthday: (
    birthdayId: string,
    updates: {
      name: string;
      month: number;
      day: number;
      startYear?: number;
    }
  ) => void;
  onDeleteBirthday: (birthdayId: string) => void;
  onAddBearsGame: (
    date: string,
    opponent: string,
    location: BearsGameLocation,
    kickoffTime: string,
    score?: string
  ) => void;
  onUpdateBearsGame: (
    gameId: string,
    updates: {
      date: string;
      opponent: string;
      location: BearsGameLocation;
      kickoffTime: string;
      score?: string;
    }
  ) => void;
  onToggleBearsGameWatched: (gameId: string) => void;
  onDeleteBearsGame: (gameId: string) => void;
  onRefreshBearsSchedule: () => void;
  onSelectMovie: (movie: EnrichedMovie) => void;
  onNotify: (message: string) => void;
}

type CalendarDisplayMode = 'agenda' | 'week' | 'month';

interface DraggedCalendarItem {
  kind: 'movie' | 'show';
  fromDateKey: string;
  fromSlotIndex: number;
  title: string;
}

const CALENDAR_DRAG_MIME = 'application/x-reeltrack-calendar-item';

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

function getShowEpisodeTag(showSlot: ScheduledShowSlot): string | null {
  if (showSlot.season !== null && showSlot.episode !== null) {
    return `S${showSlot.season} E${showSlot.episode}`;
  }
  if (showSlot.season !== null) {
    return `S${showSlot.season}`;
  }
  if (showSlot.episode !== null) {
    return `E${showSlot.episode}`;
  }
  return null;
}

export function CalendarView({
  viewYear,
  viewMonth,
  onChangeMonthYear,
  folders,
  activeShows,
  scheduledDates,
  birthdays,
  bearsGames,
  bearsSyncStatus,
  bearsLastSyncedAt,
  genres,
  providers,
  onSetSlot,
  onClearSlot,
  onClearDay,
  onSetShowSlot,
  onUpdateShowSlotEpisode,
  onToggleShowSlotWatched,
  onClearShowSlot,
  onMoveCalendarItem,
  onAutoFillDay,
  onMarkSlotWatched,
  onAddBirthday,
  onUpdateBirthday,
  onDeleteBirthday,
  onAddBearsGame,
  onUpdateBearsGame,
  onToggleBearsGameWatched,
  onDeleteBearsGame,
  onRefreshBearsSchedule,
  onSelectMovie,
  onNotify,
}: CalendarViewProps) {
  const [weekAnchorDateKey, setWeekAnchorDateKey] = useState<string>(() =>
    getTodayDateKey()
  );
  // Default to Upcoming Agenda on iPhone (< 768px), Month Grid on iPad/Desktop (>= 768px)
  const [displayMode, setDisplayMode] = useState<CalendarDisplayMode>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'agenda';
    }
    return 'month';
  });
  const hasManualModeChoiceRef = useRef(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [isBirthdaysOpen, setIsBirthdaysOpen] = useState(false);

  // Drag-and-drop state for moving movies & TV shows between calendar dates
  const [draggingItem, setDraggingItem] =
    useState<DraggedCalendarItem | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);
  const justDraggedRef = useRef(false);

  // Sync default display mode if viewport crosses 768px before user manually chooses a view
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(max-width: 767px)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (hasManualModeChoiceRef.current) return;
      setDisplayMode(e.matches ? 'agenda' : 'month');
    };
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);

  function handleSelectDisplayMode(mode: CalendarDisplayMode) {
    hasManualModeChoiceRef.current = true;
    setDisplayMode(mode);
  }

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

  const weekCells = useMemo(
    () => buildWeekCalendarGrid(weekAnchorDateKey, birthdays, bearsGames),
    [weekAnchorDateKey, birthdays, bearsGames]
  );

  const weekRangeLabel = useMemo(
    () => formatWeekRangeLabel(weekCells),
    [weekCells]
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
      const filled = plan.slots.filter((s): s is ScheduledMovieSlot =>
        Boolean(s)
      );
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
        totalWatched += filledShowsInDay.filter((s) =>
          Boolean(s.watched)
        ).length;
      }
    }

    return { daysWithMovies, totalMovies, totalWatched, totalShows };
  }, [scheduledDates, viewYear, viewMonth, watchedKeys]);

  const weekStats = useMemo(() => {
    let totalMovies = 0;
    let totalShows = 0;
    let totalBears = 0;

    for (const cell of weekCells) {
      totalBears += cell.bearsGames.length;
      const plan = scheduledDates[cell.dateKey];
      if (!plan) continue;
      totalMovies += plan.slots.filter(Boolean).length;
      if (plan.showSlots) {
        totalShows += plan.showSlots.filter(Boolean).length;
      }
    }

    return { totalMovies, totalShows, totalBears };
  }, [weekCells, scheduledDates]);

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

  function handleJumpToday() {
    const today = new Date();
    onChangeMonthYear(today.getFullYear(), today.getMonth() + 1);
    setWeekAnchorDateKey(getTodayDateKey());
  }

  function handleShiftWeek(deltaDays: number) {
    const nextAnchor = shiftDateKeyByDays(weekAnchorDateKey, deltaDays);
    setWeekAnchorDateKey(nextAnchor);
    const parsed = parseDateKey(nextAnchor);
    onChangeMonthYear(parsed.year, parsed.month);
  }

  function handleQuickAutoFillFromAgenda(dateKey: string) {
    const existingPlan = scheduledDates[dateKey] ?? null;
    const unified = resolveUnifiedDaySlots(existingPlan, activeShows);
    const emptyCount = unified.filter((s) => !s).length;
    if (emptyCount === 0) return;

    const alreadyKeys = new Set(
      unified
        .filter(
          (s): s is Extract<UnifiedCalendarSlot, { kind: 'movie' }> =>
            Boolean(s && s.kind === 'movie')
        )
        .map((s) => s.slot.itemKey)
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

  function handleOpenDateModal(dateKey: string) {
    if (justDraggedRef.current) return;
    setSelectedDateKey(dateKey);
  }

  function handleDragStartCalendarItem(
    e: React.DragEvent,
    payload: DraggedCalendarItem
  ) {
    e.stopPropagation();
    justDraggedRef.current = true;
    setDraggingItem(payload);
    e.dataTransfer.effectAllowed = 'move';
    try {
      const serialized = JSON.stringify(payload);
      e.dataTransfer.setData(CALENDAR_DRAG_MIME, serialized);
      e.dataTransfer.setData('text/plain', serialized);
    } catch {
      // Fallback to React state if browser restricts custom MIME dataTransfer
    }
  }

  function handleDragEndCalendarItem() {
    setDraggingItem(null);
    setDragOverDateKey(null);
    window.setTimeout(() => {
      justDraggedRef.current = false;
    }, 60);
  }

  function handleDragOverCalendarDate(e: React.DragEvent, targetDateKey: string) {
    if (
      !draggingItem &&
      !Array.from(e.dataTransfer.types).includes(CALENDAR_DRAG_MIME)
    ) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggingItem && draggingItem.fromDateKey === targetDateKey) {
      if (dragOverDateKey === targetDateKey) setDragOverDateKey(null);
      return;
    }
    if (dragOverDateKey !== targetDateKey) {
      setDragOverDateKey(targetDateKey);
    }
  }

  function handleDragLeaveCalendarDate(
    e: React.DragEvent,
    targetDateKey: string
  ) {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragOverDateKey === targetDateKey) {
      setDragOverDateKey(null);
    }
  }

  function handleDropOnCalendarDate(e: React.DragEvent, targetDateKey: string) {
    e.preventDefault();
    e.stopPropagation();

    let payload: DraggedCalendarItem | null = draggingItem;
    if (!payload) {
      try {
        const raw =
          e.dataTransfer.getData(CALENDAR_DRAG_MIME) ||
          e.dataTransfer.getData('text/plain');
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<DraggedCalendarItem>;
          if (
            (parsed.kind === 'movie' || parsed.kind === 'show') &&
            typeof parsed.fromDateKey === 'string' &&
            typeof parsed.fromSlotIndex === 'number'
          ) {
            payload = {
              kind: parsed.kind,
              fromDateKey: parsed.fromDateKey,
              fromSlotIndex: parsed.fromSlotIndex,
              title: typeof parsed.title === 'string' ? parsed.title : '',
            };
          }
        }
      } catch {
        payload = null;
      }
    }

    setDraggingItem(null);
    setDragOverDateKey(null);
    window.setTimeout(() => {
      justDraggedRef.current = false;
    }, 60);

    if (!payload || payload.fromDateKey === targetDateKey) return;
    onMoveCalendarItem(
      payload.kind,
      payload.fromDateKey,
      payload.fromSlotIndex,
      targetDateKey
    );
  }

  /**
   * Shared renderer for a calendar day cell used by both the 7-column Month Grid
   * and the responsive Week View. Uses multi-line wrapping (`whitespace-normal break-words leading-snug`)
   * with readable >= 12px text and auto-expanding height (`min-h-[120px] h-auto`) so titles never clip.
   */
  function renderCalendarDayCell(
    cell: CalendarDayCell,
    variant: 'month' | 'week'
  ) {
    const plan = scheduledDates[cell.dateKey] ?? null;
    const unifiedSlots = resolveUnifiedDaySlots(plan, activeShows);
    const filledUnified = unifiedSlots.filter(
      (entry): entry is UnifiedCalendarSlot => Boolean(entry)
    );
    const movieSlots = filledUnified
      .filter(
        (entry): entry is Extract<UnifiedCalendarSlot, { kind: 'movie' }> =>
          entry.kind === 'movie'
      )
      .map((entry) => entry.slot);
    const showSlots = filledUnified
      .filter(
        (entry): entry is Extract<UnifiedCalendarSlot, { kind: 'show' }> =>
          entry.kind === 'show'
      )
      .map((entry) => entry.slot);

    const totalFilled = filledUnified.length;
    const isSpecialDay = cell.badges.length > 0;
    const dayWatchSummary = calculateDayWatchedAndPlannedRuntime({
      movieSlots,
      showSlots,
      bearsGames: cell.bearsGames,
      folderRuntimeByKey,
    });
    const formattedWatchedRuntime = formatTotalMarathonRuntime(
      dayWatchSummary.watchedMinutes
    );
    const formattedPlannedRuntime = formatTotalMarathonRuntime(
      dayWatchSummary.plannedMinutes
    );

    const weekdayLabel = WEEKDAY_SHORT[cell.dayOfWeek];
    const monthShort = MONTH_NAMES[cell.month - 1].slice(0, 3);
    const isDropTarget =
      dragOverDateKey === cell.dateKey &&
      Boolean(draggingItem) &&
      draggingItem?.fromDateKey !== cell.dateKey;

    return (
      <div
        key={cell.dateKey}
        role="button"
        tabIndex={0}
        onClick={() => handleOpenDateModal(cell.dateKey)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenDateModal(cell.dateKey);
          }
        }}
        onDragOver={(e) => handleDragOverCalendarDate(e, cell.dateKey)}
        onDragLeave={(e) => handleDragLeaveCalendarDate(e, cell.dateKey)}
        onDrop={(e) => handleDropOnCalendarDate(e, cell.dateKey)}
        className={`group flex min-h-[130px] h-auto cursor-pointer flex-col justify-between p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 touch-manipulation ${
          isDropTarget
            ? 'ring-4 ring-inset ring-blue-600 bg-blue-50'
            : variant === 'week'
              ? cell.isToday
                ? 'rounded-xl xl:rounded-none border-2 xl:border-0 border-blue-700 xl:ring-2 xl:ring-inset xl:ring-blue-700 bg-white hover:bg-slate-50'
                : 'rounded-xl xl:rounded-none border xl:border-0 border-slate-500 bg-white hover:bg-slate-50'
              : !cell.isCurrentMonth
                ? 'bg-slate-200 text-slate-600 hover:bg-slate-300/80'
                : cell.isToday
                  ? 'bg-white ring-2 ring-inset ring-blue-700 hover:bg-slate-50'
                  : 'bg-white hover:bg-slate-50'
        }`}
      >
        {/* Top Row: Day Number (plus Weekday/Month in Week View) + Progress / Runtime */}
        <div className="w-full space-y-1.5">
          {isDropTarget && draggingItem && (
            <div className="rounded bg-blue-700 px-2 py-1 text-xs font-bold leading-snug text-white whitespace-normal break-words">
              Drop to move “{draggingItem.title}” here
            </div>
          )}
          <div className="flex flex-wrap items-start justify-between gap-1.5">
            {variant === 'week' ? (
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 font-mono text-base font-bold leading-none tabular-nums ${
                    cell.isToday
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-900 text-white'
                  }`}
                >
                  {cell.day}
                </span>
                <div className="leading-tight">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-black">
                    {weekdayLabel} · {monthShort}
                  </div>
                  {cell.isToday && (
                    <span className="text-xs font-bold text-blue-700">
                      Today
                    </span>
                  )}
                </div>
              </div>
            ) : (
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
            )}

            {formattedWatchedRuntime || formattedPlannedRuntime ? (
              <div className="flex flex-wrap items-center justify-end gap-1">
                {formattedWatchedRuntime ? (
                  <span
                    className="inline-flex items-center gap-1 rounded border border-emerald-800 bg-emerald-50 px-1.5 py-0.5 font-mono text-xs font-bold leading-snug tabular-nums text-emerald-950"
                    title={`Total watched on this day: ${formattedWatchedRuntime}`}
                  >
                    <Clock
                      className="h-3 w-3 shrink-0 text-emerald-800"
                      aria-hidden="true"
                    />
                    <span>{formattedWatchedRuntime} watched</span>
                  </span>
                ) : formattedPlannedRuntime ? (
                  <span
                    className="inline-flex items-center gap-1 rounded border border-slate-500 bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-bold leading-snug tabular-nums text-slate-900"
                    title={`Planned runtime: ${formattedPlannedRuntime}`}
                  >
                    <Clock
                      className="h-3 w-3 shrink-0 text-slate-700"
                      aria-hidden="true"
                    />
                    <span>Planned: {formattedPlannedRuntime}</span>
                  </span>
                ) : null}
              </div>
            ) : totalFilled === 0 ? (
              <span className="text-slate-600 opacity-70 transition-opacity group-hover:opacity-100">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </span>
            ) : null}
          </div>

          {/* Solid High-Contrast Special Day Badges (Multi-line wrapping, >= 12px) */}
          {cell.badges.length > 0 && (
            <div className="flex flex-col gap-1">
              {cell.badges.map((badge, bIdx) => (
                <span
                  key={`${badge.kind}-${bIdx}`}
                  className={`inline-flex items-start gap-1 rounded border px-1.5 py-0.5 text-xs leading-snug whitespace-normal break-words ${getBadgeStyle(
                    badge.kind
                  )}`}
                  title={badge.label}
                >
                  {badge.kind === 'birthday' && (
                    <Cake
                      className="mt-0.5 h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  {badge.kind === 'holiday' && (
                    <Sparkles
                      className="mt-0.5 h-3 w-3 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="whitespace-normal break-words leading-snug">
                    {variant === 'week' ? badge.label : badge.shortLabel}
                  </span>
                </span>
              ))}
            </div>
          )}

          {/* Two-Line Stacked Chicago Bears Game Badges (Navy & Orange, never replaces movie/TV slots) */}
          {cell.bearsGames.length > 0 && (
            <div className="flex flex-col gap-1">
              {cell.bearsGames.map((game) => {
                const fullLabel = formatBearsGameLabel(game);
                const matchup = formatBearsMatchupLine(game);
                const subline = getBearsBadgeSubline(game);
                const sublineColor = getBearsSublineColorClass(subline.tone);
                const isCompletedOrMarked =
                  isBearsGameCompleted(game) ||
                  typeof game.watched === 'boolean';
                const isCountedWatched = isBearsGameCountedAsWatched(game);
                return (
                  <div
                    key={game.id}
                    title={fullLabel}
                    className={`flex flex-col rounded border-l-4 px-2 py-1 text-xs leading-snug text-white whitespace-normal break-words ${
                      game.watched === false
                        ? 'border-slate-500 bg-slate-800/85 opacity-75'
                        : 'border-[#C83803] bg-[#0B162A]'
                    }`}
                  >
                    <span
                      className={`font-bold whitespace-normal break-words leading-snug ${
                        game.watched === false
                          ? 'line-through text-slate-300'
                          : 'text-white'
                      }`}
                    >
                      <span className="mr-1" aria-hidden="true">
                        🏈
                      </span>
                      {matchup}
                    </span>
                    <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1">
                      <span
                        className={`font-mono text-xs leading-snug tabular-nums whitespace-normal break-words ${sublineColor}`}
                      >
                        {subline.text}
                      </span>
                      {isCompletedOrMarked && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleBearsGameWatched(game.id);
                          }}
                          title={
                            isCountedWatched
                              ? 'Counted in Football stats (3h) — click to mark Skipped'
                              : 'Excluded from Football stats — click to mark Watched (+3h)'
                          }
                          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors touch-manipulation ${
                            isCountedWatched
                              ? 'bg-emerald-600/30 text-emerald-200 hover:bg-emerald-600/45'
                              : 'bg-slate-600/70 text-slate-200 hover:bg-slate-500'
                          }`}
                        >
                          <span>{isCountedWatched ? '✓ 3h' : 'Skipped'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Area: Draggable Multi-Line High-Contrast Movie & TV Show Rows */}
        <div className="mt-2.5 w-full">
          {filledUnified.length > 0 ? (
            <div className="space-y-1.5">
              {filledUnified.map((entry) => {
                if (entry.kind === 'movie') {
                  const { slotIdx, slot } = entry;
                  const thumb = getPosterUrl(slot.posterPath, 'w342');
                  const isWatched =
                    slot.watched || watchedKeys.has(slot.itemKey);
                  const runtimeMinutes = resolveSlotRuntime(
                    slot,
                    folderRuntimeByKey
                  );
                  const formattedRuntime =
                    formatTotalMarathonRuntime(runtimeMinutes);
                  const isBeingDragged =
                    draggingItem?.kind === 'movie' &&
                    draggingItem.fromDateKey === cell.dateKey &&
                    draggingItem.fromSlotIndex === slotIdx;
                  return (
                    <div
                      key={`${cell.dateKey}-movie-${slotIdx}-${slot.itemKey}`}
                      draggable={true}
                      onDragStart={(e) =>
                        handleDragStartCalendarItem(e, {
                          kind: 'movie',
                          fromDateKey: cell.dateKey,
                          fromSlotIndex: slotIdx,
                          title: slot.title,
                        })
                      }
                      onDragEnd={handleDragEndCalendarItem}
                      title={`Drag to move “${slot.title}” to another date`}
                      className={`flex items-start gap-1.5 rounded border border-l-4 px-1.5 py-1.5 transition-all cursor-grab active:cursor-grabbing select-none ${
                        isBeingDragged
                          ? 'opacity-45 ring-2 ring-blue-700'
                          : ''
                      } ${
                        isWatched
                          ? 'border-emerald-700 border-l-emerald-700 bg-emerald-100 text-black hover:bg-emerald-200'
                          : 'border-slate-500 border-l-blue-700 bg-slate-100 text-black hover:bg-slate-200'
                      }`}
                    >
                      <GripVertical
                        className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-600"
                        aria-hidden="true"
                      />
                      <div className="mt-0.5 h-8 w-5.5 shrink-0 overflow-hidden rounded-[2px] border border-slate-500 bg-slate-200">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={slot.title}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            className="h-full w-full object-cover pointer-events-none"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-700">
                            <Film className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <span
                          className={`block text-xs font-semibold leading-snug whitespace-normal break-words ${
                            isWatched
                              ? 'text-emerald-950 line-through'
                              : 'text-black'
                          }`}
                        >
                          {slot.title}
                        </span>
                        {(formattedRuntime || isWatched) && (
                          <div className="flex flex-wrap items-center gap-1">
                            {formattedRuntime && (
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 font-mono text-xs font-bold leading-none tabular-nums ${
                                  isWatched
                                    ? 'bg-emerald-800 text-white'
                                    : 'bg-blue-700 text-white'
                                }`}
                              >
                                {formattedRuntime}
                              </span>
                            )}
                            {isWatched && (
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0 text-emerald-800"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                const { slotIdx, slot: showSlot } = entry;
                const isShowWatched = Boolean(showSlot.watched);
                const epTag = getShowEpisodeTag(showSlot);
                const isBeingDragged =
                  draggingItem?.kind === 'show' &&
                  draggingItem.fromDateKey === cell.dateKey &&
                  draggingItem.fromSlotIndex === slotIdx;
                return (
                  <div
                    key={
                      showSlot.slotId || `${cell.dateKey}-show-${slotIdx}`
                    }
                    draggable={true}
                    onDragStart={(e) =>
                      handleDragStartCalendarItem(e, {
                        kind: 'show',
                        fromDateKey: cell.dateKey,
                        fromSlotIndex: slotIdx,
                        title: epTag
                          ? `${showSlot.name} (${epTag})`
                          : showSlot.name,
                      })
                    }
                    onDragEnd={handleDragEndCalendarItem}
                    title={`Drag to move “${showSlot.name}”${
                      epTag ? ` (${epTag})` : ''
                    } to another date`}
                    className={`flex items-start gap-1.5 rounded border border-l-4 px-1.5 py-1.5 transition-all cursor-grab active:cursor-grabbing select-none ${
                      isBeingDragged ? 'opacity-45 ring-2 ring-blue-700' : ''
                    } ${
                      isShowWatched
                        ? 'border-emerald-700 border-l-emerald-700 bg-emerald-100 text-black hover:bg-emerald-200'
                        : 'border-slate-500 border-l-slate-900 bg-slate-100 text-black hover:bg-slate-200'
                    }`}
                  >
                    <GripVertical
                      className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-600"
                      aria-hidden="true"
                    />
                    <div className="mt-0.5 h-8 w-5.5 shrink-0 overflow-hidden rounded-[2px] border border-slate-500 bg-slate-200">
                      {showSlot.imageMedium ? (
                        <img
                          src={showSlot.imageMedium}
                          alt={showSlot.name}
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-full w-full object-cover pointer-events-none"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-700">
                          <Tv className="h-3 w-3" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <span
                        className={`block text-xs font-semibold leading-snug whitespace-normal break-words ${
                          isShowWatched
                            ? 'text-emerald-950 line-through'
                            : 'text-black'
                        }`}
                      >
                        {showSlot.name}
                      </span>
                      {(epTag || isShowWatched) && (
                        <div className="flex flex-wrap items-center gap-1">
                          {epTag && (
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 font-mono text-xs font-bold leading-none tabular-nums ${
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
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p
              className={`text-xs font-medium leading-snug whitespace-normal break-words ${
                cell.isCurrentMonth
                  ? 'text-slate-700 group-hover:text-black'
                  : 'text-slate-600'
              }`}
            >
              {isSpecialDay
                ? '0/3 · Plan 3 movies'
                : '0/3 · Plan movies or shows'}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-slate-500 bg-white p-3 sm:p-5 text-black shadow-sm space-y-4">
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
              ) : displayMode === 'week' ? (
                <span className="tabular-nums">{weekRangeLabel}</span>
              ) : (
                'Upcoming Movie & TV Schedule'
              )}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-700 leading-snug">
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
              ) : displayMode === 'week' ? (
                <>
                  <span className="font-mono font-bold tabular-nums text-black">
                    {weekStats.totalMovies}
                  </span>{' '}
                  {weekStats.totalMovies === 1 ? 'movie' : 'movies'}
                  {' · '}
                  <span className="font-mono font-bold tabular-nums text-black">
                    {weekStats.totalShows}
                  </span>{' '}
                  {weekStats.totalShows === 1 ? 'TV show' : 'TV shows'}
                  {weekStats.totalBears > 0 && (
                    <>
                      {' · '}
                      <span className="font-mono font-bold tabular-nums text-[#C83803]">
                        {weekStats.totalBears}{' '}
                        {weekStats.totalBears === 1
                          ? 'Bears game'
                          : 'Bears games'}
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

        {/* Right Controls: Date Navigation + Agenda/Week/Month Toggle + Birthdays Manager */}
        <div className="flex flex-wrap items-center gap-2">
          {(displayMode === 'month' || displayMode === 'week') && (
            <div className="inline-flex items-center rounded-lg border border-slate-500 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={
                  displayMode === 'month'
                    ? handlePrevMonth
                    : () => handleShiftWeek(-7)
                }
                aria-label={
                  displayMode === 'month' ? 'Previous month' : 'Previous week'
                }
                title={
                  displayMode === 'month' ? 'Previous month' : 'Previous week'
                }
                className="flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] items-center justify-center rounded-md text-black transition-colors hover:bg-white touch-manipulation"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="min-h-[44px] sm:min-h-[36px] rounded-md px-3 text-xs font-bold text-black transition-colors hover:bg-white whitespace-nowrap touch-manipulation"
              >
                {displayMode === 'week' ? 'This Week' : 'Today'}
              </button>
              <button
                type="button"
                onClick={
                  displayMode === 'month'
                    ? handleNextMonth
                    : () => handleShiftWeek(7)
                }
                aria-label={
                  displayMode === 'month' ? 'Next month' : 'Next week'
                }
                title={displayMode === 'month' ? 'Next month' : 'Next week'}
                className="flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] items-center justify-center rounded-md text-black transition-colors hover:bg-white touch-manipulation"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Agenda / Week / Month Grid Segmented Switcher */}
          <div
            role="tablist"
            aria-label="Calendar display mode"
            className="inline-flex items-center rounded-lg border border-slate-500 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'agenda'}
              onClick={() => handleSelectDisplayMode('agenda')}
              className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 touch-manipulation ${
                displayMode === 'agenda'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-800 hover:bg-white hover:text-black'
              }`}
            >
              <List className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Agenda</span>
              <span className="hidden sm:inline">Upcoming Agenda</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'week'}
              onClick={() => handleSelectDisplayMode('week')}
              className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 touch-manipulation ${
                displayMode === 'week'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-800 hover:bg-white hover:text-black'
              }`}
            >
              <CalendarRange
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>Week</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'month'}
              onClick={() => handleSelectDisplayMode('month')}
              className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 touch-manipulation ${
                displayMode === 'month'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-800 hover:bg-white hover:text-black'
              }`}
            >
              <CalendarDays
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>Month Grid</span>
            </button>
          </div>

          {/* Manage Birthdays & Events Button */}
          <button
            type="button"
            onClick={() => setIsBirthdaysOpen(true)}
            className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-800 bg-rose-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-rose-800 whitespace-nowrap shrink-0 touch-manipulation"
          >
            <Cake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Manage Birthdays & Events</span>
            {birthdays.length > 0 && (
              <span className="font-mono text-xs font-bold tabular-nums text-rose-100">
                ({birthdays.length})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Special Days Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-blue-800 bg-blue-700 px-2 py-0.5 text-xs font-semibold text-white">
            Fridays · Jose&apos;s gone X weeks (3 Movies)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-purple-800 bg-purple-700 px-2 py-0.5 text-xs font-semibold text-white">
            15th · Jose&apos;s gone X months (3 Movies)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-amber-700 bg-amber-400 px-2 py-0.5 text-xs font-bold text-black">
            US Holiday
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-rose-800 bg-rose-700 px-2 py-0.5 text-xs font-semibold text-white">
            Birthday / Event
          </span>
          <span className="inline-flex items-center gap-1 rounded border-l-4 border-[#C83803] bg-[#0B162A] px-2 py-0.5 text-xs font-bold text-white">
            <span aria-hidden="true">🏈</span>
            <span>Chicago Bears Game</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">
            <Tv className="h-3 w-3 text-white" aria-hidden="true" />
            <span>Regular Day (Movies or TV Shows)</span>
          </span>
        </div>
        <span className="text-xs font-medium text-slate-700">
          Drag movies or shows between dates · Tap any date to plan or move
        </span>
      </div>

      {/* MONTHLY CALENDAR GRID VIEW */}
      {displayMode === 'month' ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700 lg:hidden">
            Swipe sideways to view all 7 days · Or switch to Week / Agenda for
            larger cards
          </p>
          <div className="overflow-x-auto rounded-xl border-2 border-slate-500 bg-white">
            <div className="min-w-[950px]">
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
                {monthCells.map((cell) => renderCalendarDayCell(cell, 'month'))}
              </div>
            </div>
          </div>
        </div>
      ) : displayMode === 'week' ? (
        /* RESPONSIVE WEEK VIEW (1-col iPhone, 2-col iPad, 7-col Desktop) */
        <div className="xl:overflow-hidden xl:rounded-xl xl:border-2 xl:border-slate-500 xl:bg-white">
          {/* Desktop 7-Col Weekday Header Bar */}
          <div className="hidden xl:grid xl:grid-cols-7 divide-x divide-slate-700 border-b border-slate-500 bg-slate-900">
            {WEEKDAY_SHORT.map((dayName) => (
              <div
                key={dayName}
                className="px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-white"
              >
                {dayName}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7 xl:gap-px xl:bg-slate-500">
            {weekCells.map((cell) => renderCalendarDayCell(cell, 'week'))}
          </div>
        </div>
      ) : (
        /* UPCOMING AGENDA LIST VIEW (Default on iPhone < 768px) */
        <div className="space-y-3.5">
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
                Switch to Week or Month Grid to schedule movies or TV shows on
                any date.
              </p>
            </div>
          ) : (
            upcomingAgenda.map((item) => {
              const { month, day, date } = parseDateKey(item.dateKey);
              const weekdayShort = WEEKDAY_SHORT[date.getDay()];
              const monthShort = MONTH_NAMES[month - 1].slice(0, 3);
              const longDateTitle = formatLongCalendarDate(item.dateKey);
              const isSpecialDay = item.badges.length > 0;
              const unifiedSlots = resolveUnifiedDaySlots(
                item.plan,
                activeShows
              );
              const movieSlots = unifiedSlots
                .filter(
                  (
                    entry
                  ): entry is Extract<UnifiedCalendarSlot, { kind: 'movie' }> =>
                    Boolean(entry && entry.kind === 'movie')
                )
                .map((entry) => entry.slot);
              const showSlots = unifiedSlots
                .filter(
                  (
                    entry
                  ): entry is Extract<UnifiedCalendarSlot, { kind: 'show' }> =>
                    Boolean(entry && entry.kind === 'show')
                )
                .map((entry) => entry.slot);
              const movieCount = movieSlots.length;
              const showCount = showSlots.length;
              const totalFilled = movieCount + showCount;
              const dayWatchSummary = calculateDayWatchedAndPlannedRuntime({
                movieSlots,
                showSlots,
                bearsGames: item.bearsGames,
                folderRuntimeByKey,
              });
              const formattedWatchedRuntime = formatTotalMarathonRuntime(
                dayWatchSummary.watchedMinutes
              );
              const formattedPlannedRuntime = formatTotalMarathonRuntime(
                dayWatchSummary.plannedMinutes
              );
              const showQuickAutoFill =
                totalFilled < 3 && (isSpecialDay || showCount === 0);

              const isAgendaDropTarget =
                dragOverDateKey === item.dateKey &&
                Boolean(draggingItem) &&
                draggingItem?.fromDateKey !== item.dateKey;

              return (
                <article
                  key={item.dateKey}
                  onDragOver={(e) => handleDragOverCalendarDate(e, item.dateKey)}
                  onDragLeave={(e) =>
                    handleDragLeaveCalendarDate(e, item.dateKey)
                  }
                  onDrop={(e) => handleDropOnCalendarDate(e, item.dateKey)}
                  className={`flex flex-col gap-3.5 rounded-xl border p-4 transition-colors ${
                    isAgendaDropTarget
                      ? 'border-2 border-blue-600 ring-4 ring-blue-600/25 bg-blue-50'
                      : item.isToday
                        ? 'border-2 border-blue-700 bg-white'
                        : 'border-slate-500 bg-white hover:bg-slate-50/70'
                  }`}
                >
                  {isAgendaDropTarget && draggingItem && (
                    <div className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white">
                      Drop to move “{draggingItem.title}” to {longDateTitle}
                    </div>
                  )}
                  {/* Top Section: Full Date Header + Status + Quick Actions */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSelectedDateKey(item.dateKey)}
                        aria-label={`Open lineup for ${longDateTitle}`}
                        className={`flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-xl border text-center touch-manipulation ${
                          item.isToday
                            ? 'border-blue-800 bg-blue-700 text-white'
                            : 'border-slate-500 bg-slate-900 text-white'
                        }`}
                      >
                        <span className="text-xs font-bold uppercase tracking-wider opacity-90">
                          {weekdayShort}
                        </span>
                        <span className="font-mono text-xl font-extrabold leading-none tabular-nums">
                          {day}
                        </span>
                        <span className="text-xs font-semibold uppercase opacity-90">
                          {monthShort}
                        </span>
                      </button>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-base sm:text-lg font-extrabold leading-snug text-black whitespace-normal break-words">
                              {longDateTitle}
                            </h2>
                            {item.isToday && (
                              <span className="rounded bg-blue-700 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-white">
                                Today
                              </span>
                            )}
                          </div>

                          {/* Daily Watch-Time Pill */}
                          {(formattedWatchedRuntime ||
                            formattedPlannedRuntime) && (
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              {formattedWatchedRuntime ? (
                                <span
                                  className="inline-flex items-center gap-1 rounded border border-emerald-800 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-emerald-950"
                                  title={`Total watched on this day: ${formattedWatchedRuntime}`}
                                >
                                  <Clock
                                    className="h-3.5 w-3.5 shrink-0 text-emerald-800"
                                    aria-hidden="true"
                                  />
                                  <span>{formattedWatchedRuntime} watched</span>
                                </span>
                              ) : formattedPlannedRuntime ? (
                                <span
                                  className="inline-flex items-center gap-1 rounded border border-slate-500 bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-slate-900"
                                  title={`Planned runtime: ${formattedPlannedRuntime}`}
                                >
                                  <Clock
                                    className="h-3.5 w-3.5 shrink-0 text-slate-700"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Planned: {formattedPlannedRuntime}
                                  </span>
                                </span>
                              ) : null}
                            </div>
                          )}
                        </div>

                        {/* Event Badges & Chicago Bears Game Badges (Multi-line, never truncated) */}
                        {(item.badges.length > 0 ||
                          item.bearsGames.length > 0) && (
                          <div className="flex flex-wrap items-start gap-1.5">
                            {item.badges.map((badge, idx) => (
                              <span
                                key={`${badge.kind}-${idx}`}
                                className={`inline-flex items-start gap-1.5 rounded border px-2 py-1 text-xs leading-snug whitespace-normal break-words ${getBadgeStyle(
                                  badge.kind
                                )}`}
                              >
                                {badge.kind === 'birthday' && (
                                  <Cake
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                {badge.kind === 'holiday' && (
                                  <Sparkles
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="whitespace-normal break-words leading-snug">
                                  {badge.label}
                                </span>
                              </span>
                            ))}
                            {item.bearsGames.map((game) => {
                              const fullLabel = formatBearsGameLabel(game);
                              const matchup = formatBearsMatchupLine(game);
                              const subline = getBearsBadgeSubline(game);
                              const sublineColor = getBearsSublineColorClass(
                                subline.tone
                              );
                              const isCompletedOrMarked =
                                isBearsGameCompleted(game) ||
                                typeof game.watched === 'boolean';
                              const isCountedWatched =
                                isBearsGameCountedAsWatched(game);
                              return (
                                <div
                                  key={game.id}
                                  title={fullLabel}
                                  className={`flex flex-col rounded border-l-4 px-2.5 py-1.5 text-xs leading-snug text-white whitespace-normal break-words ${
                                    game.watched === false
                                      ? 'border-slate-500 bg-slate-800/85 opacity-75'
                                      : 'border-[#C83803] bg-[#0B162A]'
                                  }`}
                                >
                                  <span
                                    className={`font-bold whitespace-normal break-words leading-snug ${
                                      game.watched === false
                                        ? 'line-through text-slate-300'
                                        : 'text-white'
                                    }`}
                                  >
                                    <span className="mr-1" aria-hidden="true">
                                      🏈
                                    </span>
                                    {matchup}
                                  </span>
                                  <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
                                    <span
                                      className={`font-mono text-xs leading-snug tabular-nums whitespace-normal break-words ${sublineColor}`}
                                    >
                                      {subline.text}
                                    </span>
                                    {isCompletedOrMarked && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onToggleBearsGameWatched(game.id)
                                        }
                                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors touch-manipulation ${
                                          isCountedWatched
                                            ? 'bg-emerald-600/30 text-emerald-200 hover:bg-emerald-600/45'
                                            : 'bg-slate-600/70 text-slate-200 hover:bg-slate-500'
                                        }`}
                                      >
                                        <span>
                                          {isCountedWatched
                                            ? 'Watched ✓ (3h)'
                                            : 'Skipped'}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Desktop/Tablet Top-Right Quick Actions */}
                    <div className="hidden sm:flex items-center gap-2 shrink-0">
                      {showQuickAutoFill && (
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickAutoFillFromAgenda(item.dateKey)
                          }
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-800 bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap touch-manipulation"
                        >
                          <Wand2
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Auto-Fill 3</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedDateKey(item.dateKey)}
                        className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-500 bg-white px-3.5 text-xs font-bold text-black transition-colors hover:bg-slate-100 whitespace-nowrap touch-manipulation"
                      >
                        Manage
                      </button>
                    </div>
                  </div>

                  {/* 3-Slot Unified Movie & TV Show Lineup (1-col stacked on iPhone, 3-col on iPad/Desktop) */}
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    {unifiedSlots.map((entry, sIdx) => {
                      if (!entry) {
                        return (
                          <button
                            key={`agenda-empty-${sIdx}`}
                            type="button"
                            onClick={() => setSelectedDateKey(item.dateKey)}
                            className="flex min-h-[52px] md:min-h-[68px] items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-500 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-700 hover:bg-slate-100 hover:text-black touch-manipulation"
                          >
                            <Plus
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {isSpecialDay
                                ? `Add Movie ${sIdx + 1}`
                                : `Add Movie or Show`}
                            </span>
                          </button>
                        );
                      }

                      if (entry.kind === 'movie') {
                        const slot = entry.slot;
                        const thumb = getPosterUrl(slot.posterPath, 'w342');
                        const isWatched =
                          slot.watched || watchedKeys.has(slot.itemKey);
                        const runtimeMinutes = resolveSlotRuntime(
                          slot,
                          folderRuntimeByKey
                        );
                        const formattedRuntime =
                          formatTotalMarathonRuntime(runtimeMinutes);
                        const isBeingDragged =
                          draggingItem?.kind === 'movie' &&
                          draggingItem.fromDateKey === item.dateKey &&
                          draggingItem.fromSlotIndex === sIdx;

                        return (
                          <div
                            key={`agenda-movie-${sIdx}-${slot.itemKey}`}
                            role="button"
                            tabIndex={0}
                            draggable={true}
                            onDragStart={(e) =>
                              handleDragStartCalendarItem(e, {
                                kind: 'movie',
                                fromDateKey: item.dateKey,
                                fromSlotIndex: sIdx,
                                title: slot.title,
                              })
                            }
                            onDragEnd={handleDragEndCalendarItem}
                            onClick={() => handleOpenDateModal(item.dateKey)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenDateModal(item.dateKey);
                              }
                            }}
                            title={`Drag to move “${slot.title}” or tap to manage`}
                            className={`flex min-h-[68px] h-auto items-start gap-2.5 rounded-lg border border-l-4 px-2.5 py-2.5 text-left transition-all cursor-grab active:cursor-grabbing select-none touch-manipulation ${
                              isBeingDragged
                                ? 'opacity-45 ring-2 ring-blue-700'
                                : ''
                            } ${
                              isWatched
                                ? 'border-emerald-700 border-l-emerald-700 bg-emerald-100 hover:bg-emerald-200'
                                : 'border-slate-500 border-l-blue-700 bg-slate-100 hover:bg-slate-200'
                            }`}
                          >
                            <GripVertical
                              className="mt-1 h-4 w-4 shrink-0 text-slate-600"
                              aria-hidden="true"
                            />
                            <div className="h-14 w-10 md:h-12 md:w-8 shrink-0 overflow-hidden rounded border border-slate-500 bg-slate-200">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={slot.title}
                                  referrerPolicy="no-referrer"
                                  draggable={false}
                                  className="h-full w-full object-cover pointer-events-none"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-700">
                                  <Film className="h-4 w-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex items-start gap-1.5">
                                <p
                                  className={`min-w-0 flex-1 text-sm md:text-xs font-bold leading-snug whitespace-normal break-words ${
                                    isWatched
                                      ? 'text-emerald-950 line-through'
                                      : 'text-black'
                                  }`}
                                >
                                  {slot.title}
                                </p>
                                {isWatched && (
                                  <CheckCircle2
                                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-700 leading-snug">
                                {formattedRuntime && (
                                  <span
                                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-bold leading-none tabular-nums ${
                                      isWatched
                                        ? 'bg-emerald-800 text-white'
                                        : 'bg-blue-700 text-white'
                                    }`}
                                  >
                                    {formattedRuntime}
                                  </span>
                                )}
                                {isWatched ? (
                                  <span className="font-bold text-emerald-800">
                                    Watched
                                  </span>
                                ) : (
                                  <span>Movie · Slot {sIdx + 1}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      const showSlot = entry.slot;
                      const isShowWatched = Boolean(showSlot.watched);
                      const epTag = getShowEpisodeTag(showSlot);
                      const isBeingDragged =
                        draggingItem?.kind === 'show' &&
                        draggingItem.fromDateKey === item.dateKey &&
                        draggingItem.fromSlotIndex === sIdx;

                      return (
                        <div
                          key={showSlot.slotId || `agenda-show-${sIdx}`}
                          role="button"
                          tabIndex={0}
                          draggable={true}
                          onDragStart={(e) =>
                            handleDragStartCalendarItem(e, {
                              kind: 'show',
                              fromDateKey: item.dateKey,
                              fromSlotIndex: sIdx,
                              title: epTag
                                ? `${showSlot.name} (${epTag})`
                                : showSlot.name,
                            })
                          }
                          onDragEnd={handleDragEndCalendarItem}
                          onClick={() => handleOpenDateModal(item.dateKey)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenDateModal(item.dateKey);
                            }
                          }}
                          title={`Drag to move “${showSlot.name}” or tap to manage`}
                          className={`flex min-h-[68px] h-auto items-start gap-2.5 rounded-lg border border-l-4 px-2.5 py-2.5 text-left transition-all cursor-grab active:cursor-grabbing select-none touch-manipulation ${
                            isBeingDragged
                              ? 'opacity-45 ring-2 ring-blue-700'
                              : ''
                          } ${
                            isShowWatched
                              ? 'border-emerald-700 border-l-emerald-700 bg-emerald-100 hover:bg-emerald-200'
                              : 'border-slate-500 border-l-slate-900 bg-slate-100 hover:bg-slate-200'
                          }`}
                        >
                          <GripVertical
                            className="mt-1 h-4 w-4 shrink-0 text-slate-600"
                            aria-hidden="true"
                          />
                          <div className="h-14 w-10 md:h-12 md:w-8 shrink-0 overflow-hidden rounded border border-slate-500 bg-slate-200">
                            {showSlot.imageMedium ? (
                              <img
                                src={showSlot.imageMedium}
                                alt={showSlot.name}
                                referrerPolicy="no-referrer"
                                draggable={false}
                                className="h-full w-full object-cover pointer-events-none"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-700">
                                <Tv className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-start gap-1.5">
                              <p
                                className={`min-w-0 flex-1 text-sm md:text-xs font-bold leading-snug whitespace-normal break-words ${
                                  isShowWatched
                                    ? 'text-emerald-950 line-through'
                                    : 'text-black'
                                }`}
                              >
                                {showSlot.name}
                              </p>
                              {isShowWatched && (
                                <CheckCircle2
                                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-700 leading-snug">
                              {epTag && (
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-bold leading-none tabular-nums ${
                                    isShowWatched
                                      ? 'bg-emerald-800 text-white'
                                      : 'bg-slate-900 text-white'
                                  }`}
                                >
                                  {epTag}
                                </span>
                              )}
                              {isShowWatched ? (
                                <span className="font-bold text-emerald-800">
                                  Watched
                                </span>
                              ) : showSlot.network ? (
                                <span className="whitespace-normal break-words">
                                  {showSlot.network}
                                </span>
                              ) : !epTag ? (
                                <span>TV Show · Slot {sIdx + 1}</span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Mobile Full-Width Touch Action Bar */}
                  <div className="flex sm:hidden items-center gap-2 pt-1">
                    {showQuickAutoFill && (
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickAutoFillFromAgenda(item.dateKey)
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-blue-800 bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap touch-manipulation"
                      >
                        <Wand2
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Auto-Fill 3</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(item.dateKey)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-slate-500 bg-white px-3 text-xs font-bold text-black transition-colors hover:bg-slate-100 whitespace-nowrap touch-manipulation"
                    >
                      Manage Day
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Day Lineup Modal */}
      <CalendarDayModal
        dateKey={selectedDateKey}
        plan={
          selectedDateKey ? (scheduledDates[selectedDateKey] ?? null) : null
        }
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
        onMoveCalendarItem={onMoveCalendarItem}
        onAutoFillDay={onAutoFillDay}
        onMarkSlotWatched={onMarkSlotWatched}
        onAddBearsGame={onAddBearsGame}
        onUpdateBearsGame={onUpdateBearsGame}
        onToggleBearsGameWatched={onToggleBearsGameWatched}
        onDeleteBearsGame={onDeleteBearsGame}
        onSelectMovie={onSelectMovie}
        onNotify={onNotify}
      />

      {/* Recurring Birthdays, Events & Chicago Bears Games Modal */}
      <BirthdaysModal
        isOpen={isBirthdaysOpen}
        previewYear={viewYear}
        birthdays={birthdays}
        bearsGames={bearsGames}
        bearsSyncStatus={bearsSyncStatus}
        bearsLastSyncedAt={bearsLastSyncedAt}
        onClose={() => setIsBirthdaysOpen(false)}
        onAddBirthday={onAddBirthday}
        onUpdateBirthday={onUpdateBirthday}
        onDeleteBirthday={onDeleteBirthday}
        onAddBearsGame={onAddBearsGame}
        onUpdateBearsGame={onUpdateBearsGame}
        onDeleteBearsGame={onDeleteBearsGame}
        onRefreshBearsSchedule={onRefreshBearsSchedule}
      />
    </div>
  );
}
