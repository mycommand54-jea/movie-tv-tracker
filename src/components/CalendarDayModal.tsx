import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Cake,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Film,
  FolderHeart,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Tv,
  Wand2,
  X,
} from 'lucide-react';
import {
  getPosterUrl,
  matchesRuntimeFilter,
  RUNTIME_FILTER_OPTIONS,
} from '../config/tmdb';
import {
  formatRuntime,
  formatUSDate,
  getCachedMovieRuntime,
  queryUSCatalog,
} from '../services/tmdb';
import { isKellysShow } from '../services/tvmazeSync';
import type {
  BearsGame,
  BearsGameLocation,
  CalendarBirthday,
  CuratedStreamingProvider,
  EnrichedMovie,
  FilterState,
  RuntimeFilterId,
  ScheduledDayPlan,
  ScheduledMovieSlot,
  TvmazeShow,
  WatchlistFolder,
} from '../types/movie';
import {
  buildFolderRuntimeMap,
  calculateDayTotalRuntime,
  calculateDayWatchedAndPlannedRuntime,
  computeNextEpisodeForShowInDay,
  estimateMarathonEndTime,
  formatBearsGameLabel,
  formatBearsMatchupLine,
  formatLongCalendarDate,
  formatShortCalendarDate,
  formatTotalMarathonRuntime,
  getBearsBadgeSubline,
  getBearsGamesForDate,
  getBearsSublineColorClass,
  getRecommendedFolderIdForDate,
  getShowAirDayMatchScore,
  getSpecialBadgesForDate,
  isBearsGameCountedAsWatched,
  pickAutoFillMoviesForDate,
  resolveDayShows,
  resolveShowSlotRuntime,
  resolveSlotRuntime,
  resolveUnifiedDaySlots,
  shiftDateKeyByDays,
} from '../utils/calendarDates';

interface CalendarDayModalProps {
  dateKey: string | null;
  plan: ScheduledDayPlan | null;
  folders: WatchlistFolder[];
  activeShows: TvmazeShow[];
  scheduledDates: Record<string, ScheduledDayPlan>;
  birthdays: CalendarBirthday[];
  bearsGames: BearsGame[];
  providers: CuratedStreamingProvider[];
  onClose: () => void;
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
  onSelectMovie: (movie: EnrichedMovie) => void;
  onNotify: (message: string) => void;
}

const EMPTY_FILTERS: FilterState = {
  genreId: null,
  providerId: null,
  contentRating: null,
  year: null,
  month: null,
  holidayTag: null,
  runtimeFilter: null,
};

const MARATHON_START_TIME_STORAGE_KEY = 'reeltrack_marathon_start_time_v1';
const DEFAULT_MARATHON_START_TIME = '18:00';
const DEFAULT_TV_EPISODE_MINUTES = 45;

function loadStoredMarathonStartTime(): string {
  if (typeof window === 'undefined') return DEFAULT_MARATHON_START_TIME;
  try {
    const raw = window.localStorage.getItem(MARATHON_START_TIME_STORAGE_KEY);
    if (raw && /^\d{2}:\d{2}$/.test(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_MARATHON_START_TIME;
}

interface ShowFolderFilterOption {
  id: string;
  label: string;
  count: number;
}

function matchesShowFolderFilter(show: TvmazeShow, filterId: string): boolean {
  if (filterId === 'all') return true;
  if (filterId === 'pinned') return Boolean(show.isPinned);

  const folderLower = (show.folder || '').trim().toLowerCase();
  const viewersLower = (show.viewers || []).map((v) => v.trim().toLowerCase());

  switch (filterId) {
    case 'ours':
      return (
        folderLower.includes('ours') ||
        viewersLower.some((v) => v === 'ours' || v === 'both' || v === 'shared')
      );
    case 'kellys':
      return isKellysShow(show);
    case 'joses':
      return (
        folderLower.includes('jose') ||
        viewersLower.some((v) => v.includes('jose'))
      );
    case 'next':
      return folderLower.includes('next');
    case 'want':
      return folderLower.includes('want');
    default:
      if (filterId.startsWith('folder:')) {
        const target = filterId.slice('folder:'.length).toLowerCase();
        return folderLower === target;
      }
      return true;
  }
}

function resolveMovieFromSlot(
  slot: ScheduledMovieSlot,
  folders: WatchlistFolder[]
): EnrichedMovie {
  for (const folder of folders) {
    const match = folder.items.find((e) => e.itemKey === slot.itemKey);
    if (match) return match.item;
  }
  if (slot.movieSnapshot) return slot.movieSnapshot;
  return {
    id: slot.movieId,
    itemKey: slot.itemKey,
    title: slot.title,
    overview: '',
    posterPath: slot.posterPath,
    backdropPath: null,
    usReleaseDate: slot.usReleaseDate,
    usReleaseYear: slot.usReleaseDate ? slot.usReleaseDate.slice(0, 4) : '',
    usReleaseTypeLabel: 'US Release',
    voteAverage: slot.voteAverage,
    voteCount: slot.voteAverage > 0 ? 10 : 0,
    scorePercent: slot.voteAverage > 0 ? Math.round(slot.voteAverage * 10) : null,
    genreIds: [],
    genres: [],
    runtime:
      typeof slot.runtime === 'number' && slot.runtime > 0
        ? Math.round(slot.runtime)
        : getCachedMovieRuntime(slot.movieId) ?? null,
    tagline: '',
    mpaRating: slot.mpaRating,
    watchProviders: { stream: [], rent: [], buy: [] },
  };
}

export function CalendarDayModal({
  dateKey,
  plan,
  folders,
  activeShows,
  scheduledDates,
  birthdays,
  bearsGames,
  providers,
  onClose,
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
  onAddBearsGame,
  onUpdateBearsGame,
  onToggleBearsGameWatched,
  onDeleteBearsGame,
  onSelectMovie,
  onNotify,
}: CalendarDayModalProps) {
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [pickerKind, setPickerKind] = useState<'movie' | 'show'>('movie');
  const [pickerTab, setPickerTab] = useState<'folders' | 'tmdb'>('folders');
  const [selectedFolderFilter, setSelectedFolderFilter] =
    useState<string>('want');
  const [folderQuery, setFolderQuery] = useState('');
  const [runtimeFilter, setRuntimeFilter] = useState<RuntimeFilterId | null>(
    null
  );
  const [showAlreadyScheduled, setShowAlreadyScheduled] = useState(false);
  const [showQuery, setShowQuery] = useState('');
  const [showFolderFilter, setShowFolderFilter] = useState<string>('all');

  // Inline "Move to Date..." state for touch-friendly moving of any movie or TV show slot
  const [movingSlotTarget, setMovingSlotTarget] = useState<{
    kind: 'movie' | 'show';
    slotIdx: number;
  } | null>(null);
  const [moveToDateValue, setMoveToDateValue] = useState<string>('');
  const [marathonStartTime, setMarathonStartTime] = useState<string>(() =>
    loadStoredMarathonStartTime()
  );

  function handleChangeMarathonStartTime(nextValue: string) {
    const safeValue = /^\d{2}:\d{2}$/.test(nextValue)
      ? nextValue
      : DEFAULT_MARATHON_START_TIME;
    setMarathonStartTime(safeValue);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MARATHON_START_TIME_STORAGE_KEY, safeValue);
      } catch {
        // Ignore storage write errors
      }
    }
  }

  // Inline Chicago Bears Game add/edit state
  const [isBearsFormOpen, setIsBearsFormOpen] = useState(false);
  const [editingBearsGameId, setEditingBearsGameId] = useState<string | null>(
    null
  );
  const [bearsDate, setBearsDate] = useState<string>(dateKey ?? '');
  const [bearsOpponent, setBearsOpponent] = useState('');
  const [bearsLocation, setBearsLocation] =
    useState<BearsGameLocation>('home');
  const [bearsKickoff, setBearsKickoff] = useState('12:00 PM');
  const [bearsScore, setBearsScore] = useState('');

  // Live US TMDB search state
  const [tmdbQuery, setTmdbQuery] = useState('');
  const [debouncedTmdbQuery, setDebouncedTmdbQuery] = useState('');
  const [tmdbResults, setTmdbResults] = useState<EnrichedMovie[]>([]);
  const [isSearchingTmdb, setIsSearchingTmdb] = useState(false);
  const [tmdbError, setTmdbError] = useState<string | null>(null);

  const slots: Array<ScheduledMovieSlot | null> = useMemo(
    () => [plan?.slots[0] ?? null, plan?.slots[1] ?? null, plan?.slots[2] ?? null],
    [plan]
  );

  const watchedKeys = useMemo(() => {
    const watchedFolder = folders.find(
      (f) => f.id === 'watched' || f.name.toLowerCase() === 'watched'
    );
    return new Set(watchedFolder?.items.map((e) => e.itemKey) ?? []);
  }, [folders]);

  const badges = useMemo(
    () => (dateKey ? getSpecialBadgesForDate(dateKey, birthdays) : []),
    [dateKey, birthdays]
  );

  const dayBearsGames = useMemo(
    () => (dateKey ? getBearsGamesForDate(dateKey, bearsGames) : []),
    [dateKey, bearsGames]
  );

  const isSpecialMarathonDay = badges.length > 0;

  const showSlots = useMemo(
    () => (dateKey ? resolveDayShows(plan, activeShows) : [null, null, null]),
    [dateKey, plan, activeShows]
  );

  const unifiedSlots = useMemo(
    () =>
      dateKey ? resolveUnifiedDaySlots(plan, activeShows) : [null, null, null],
    [dateKey, plan, activeShows]
  );

  const scheduledShowCount = unifiedSlots.filter(
    (s) => s?.kind === 'show'
  ).length;
  const watchedShowCount = unifiedSlots.filter(
    (s) => s?.kind === 'show' && Boolean(s.slot.watched)
  ).length;

  const liveShowById = useMemo(
    () => new Map<number, TvmazeShow>(activeShows.map((s) => [s.id, s])),
    [activeShows]
  );

  const scheduledShowCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const s of showSlots) {
      if (s) {
        counts.set(s.showId, (counts.get(s.showId) ?? 0) + 1);
      }
    }
    return counts;
  }, [showSlots]);

  // Build TVmaze folder filter chips: All, Ours, Kelly's, Jose's, Next, Want (+ Pinned & any extra custom folders)
  const showFolderFilterOptions = useMemo<ShowFolderFilterOption[]>(() => {
    const coreOptions: Array<{ id: string; label: string }> = [
      { id: 'all', label: 'All' },
      { id: 'ours', label: 'Ours' },
      { id: 'kellys', label: "Kelly's" },
      { id: 'joses', label: "Jose's" },
      { id: 'next', label: 'Next' },
      { id: 'want', label: 'Want' },
    ];

    const list: ShowFolderFilterOption[] = coreOptions.map((opt) => ({
      id: opt.id,
      label: opt.label,
      count: activeShows.filter((s) => matchesShowFolderFilter(s, opt.id))
        .length,
    }));

    // Discover any additional non-empty TVmaze folders beyond the core presets
    const extraFolderMap = new Map<string, { label: string; count: number }>();
    for (const show of activeShows) {
      const folderTrimmed = (show.folder || '').trim();
      if (!folderTrimmed) continue;
      const lower = folderTrimmed.toLowerCase();
      if (
        lower.includes('ours') ||
        lower.includes('kelly') ||
        lower.includes('jose') ||
        lower.includes('next') ||
        lower.includes('want')
      ) {
        continue;
      }
      const existing = extraFolderMap.get(lower);
      if (existing) {
        existing.count += 1;
      } else {
        extraFolderMap.set(lower, { label: folderTrimmed, count: 1 });
      }
    }

    for (const [lower, info] of extraFolderMap.entries()) {
      list.push({
        id: `folder:${lower}`,
        label: info.label,
        count: info.count,
      });
    }

    const pinnedCount = activeShows.filter((s) => s.isPinned).length;
    if (pinnedCount > 0) {
      list.push({ id: 'pinned', label: 'Pinned', count: pinnedCount });
    }

    return list;
  }, [activeShows]);

  const recommendation = useMemo(
    () =>
      dateKey
        ? getRecommendedFolderIdForDate(dateKey, birthdays)
        : { folderId: 'want', reason: 'Want & New folders' },
    [dateKey, birthdays]
  );

  // Reset picker defaults whenever a new date is opened
  useEffect(() => {
    if (!dateKey) return;
    const currentUnified = resolveUnifiedDaySlots(plan, activeShows);
    const firstEmpty = currentUnified.findIndex((s) => !s);
    setActiveSlotIdx(firstEmpty === -1 ? 0 : firstEmpty);

    const hasMoviesNow = currentUnified.some((s) => s?.kind === 'movie');
    const hasShowsNow = currentUnified.some((s) => s?.kind === 'show');
    if (badges.length > 0) {
      setPickerKind('movie');
    } else if (hasShowsNow && !hasMoviesNow) {
      setPickerKind('show');
    } else {
      setPickerKind('movie');
    }

    setPickerTab('folders');
    setFolderQuery('');
    setRuntimeFilter(null);
    setShowAlreadyScheduled(false);
    setShowQuery('');
    setShowFolderFilter('all');
    setMovingSlotTarget(null);
    setMoveToDateValue('');
    setTmdbQuery('');
    setDebouncedTmdbQuery('');
    setTmdbResults([]);
    setTmdbError(null);
    setIsBearsFormOpen(false);
    setEditingBearsGameId(null);
    setBearsDate(dateKey);
    setBearsOpponent('');
    setBearsLocation('home');
    setBearsKickoff('12:00 PM');
    setBearsScore('');

    const recFolder = folders.find((f) => f.id === recommendation.folderId);
    if (recFolder && recFolder.items.length > 0) {
      setSelectedFolderFilter(recFolder.id);
    } else {
      setSelectedFolderFilter('all');
    }
    // Only reset when dateKey changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey]);

  // Escape to close
  useEffect(() => {
    if (!dateKey) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dateKey, onClose]);

  // Debounce TMDB search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedTmdbQuery(tmdbQuery.trim());
    }, 320);
    return () => window.clearTimeout(timer);
  }, [tmdbQuery]);

  // Execute strict-US TMDB movie search when user types in Search TMDB tab
  useEffect(() => {
    if (!dateKey || pickerTab !== 'tmdb') return;
    if (!debouncedTmdbQuery) {
      setTmdbResults([]);
      setIsSearchingTmdb(false);
      setTmdbError(null);
      return;
    }

    const controller = new AbortController();
    setIsSearchingTmdb(true);
    setTmdbError(null);

    queryUSCatalog({
      section: 'discover',
      browseTab: 'popular',
      holidayCategory: 'all',
      query: debouncedTmdbQuery,
      filters: {
        ...EMPTY_FILTERS,
        runtimeFilter,
      },
      sortField: 'popularity',
      sortDirection: 'desc',
      page: 1,
      providersCatalog: providers,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setTmdbResults(res.movies);
          setIsSearchingTmdb(false);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setTmdbError(
            err instanceof Error ? err.message : 'Unable to search TMDB.'
          );
          setIsSearchingTmdb(false);
        }
      });

    return () => controller.abort();
  }, [dateKey, pickerTab, debouncedTmdbQuery, providers, runtimeFilter]);

  const scheduledDayKeys = useMemo(() => {
    const set = new Set<string>();
    for (const s of slots) {
      if (s) set.add(s.itemKey);
    }
    return set;
  }, [slots]);

  // Index every movie scheduled on ANY date across the calendar so picker hides duplicates by default
  const scheduledAcrossCalendar = useMemo(() => {
    const byItemKey = new Map<string, string>();
    const byMovieId = new Map<number, string>();
    for (const [dKey, dayPlan] of Object.entries(scheduledDates)) {
      for (const s of dayPlan.slots) {
        if (!s) continue;
        if (!byItemKey.has(s.itemKey) || dKey === dateKey) {
          byItemKey.set(s.itemKey, dKey);
        }
        if (s.movieId > 0 && (!byMovieId.has(s.movieId) || dKey === dateKey)) {
          byMovieId.set(s.movieId, dKey);
        }
      }
    }
    return { byItemKey, byMovieId };
  }, [scheduledDates, dateKey]);

  const scheduledMovieCount = unifiedSlots.filter(
    (s) => s?.kind === 'movie'
  ).length;
  const watchedMovieCount = unifiedSlots.filter(
    (s) =>
      s?.kind === 'movie' &&
      (s.slot.watched || watchedKeys.has(s.slot.itemKey))
  ).length;
  const totalScheduledCount = scheduledMovieCount + scheduledShowCount;
  const totalWatchedCount = watchedMovieCount + watchedShowCount;
  const openSlotCount = 3 - totalScheduledCount;

  const folderRuntimeByKey = useMemo(
    () => buildFolderRuntimeMap(folders),
    [folders]
  );

  const movieRuntimeMinutes = useMemo(
    () => calculateDayTotalRuntime(slots, folderRuntimeByKey),
    [slots, folderRuntimeByKey]
  );

  const showRuntimeMinutes = useMemo(
    () =>
      showSlots.reduce(
        (sum, s) => sum + (s ? resolveShowSlotRuntime(s) : 0),
        0
      ),
    [showSlots]
  );
  const totalMarathonMinutes = movieRuntimeMinutes + showRuntimeMinutes;

  const dayWatchSummary = useMemo(
    () =>
      calculateDayWatchedAndPlannedRuntime({
        movieSlots: slots,
        showSlots,
        bearsGames: dayBearsGames,
        folderRuntimeByKey,
      }),
    [slots, showSlots, dayBearsGames, folderRuntimeByKey]
  );

  const formattedWatchedToday = formatTotalMarathonRuntime(
    dayWatchSummary.watchedMinutes
  );

  const formattedTotalRuntime =
    totalScheduledCount > 0
      ? formatTotalMarathonRuntime(totalMarathonMinutes)
      : null;

  const estimatedEndTime = useMemo(
    () =>
      totalMarathonMinutes > 0
        ? estimateMarathonEndTime(marathonStartTime, totalMarathonMinutes)
        : null,
    [marathonStartTime, totalMarathonMinutes]
  );

  // Build filtered folder candidate list
  const folderCandidates = useMemo(() => {
    const targetFolders =
      selectedFolderFilter === 'all'
        ? folders
        : folders.filter((f) => f.id === selectedFolderFilter);

    const seen = new Set<string>();
    const list: Array<{
      movie: EnrichedMovie;
      folderId: string;
      folderName: string;
      holiday: string;
    }> = [];

    for (const folder of targetFolders) {
      for (const entry of folder.items) {
        if (seen.has(entry.itemKey)) continue;
        seen.add(entry.itemKey);
        list.push({
          movie: entry.item,
          folderId: folder.id,
          folderName: folder.name,
          holiday: entry.holiday,
        });
      }
    }

    // If on a Holiday and viewing Holidays folder, boost matching holiday tags to the top
    if (recommendation.holidayTag) {
      const targetTag = recommendation.holidayTag.toLowerCase();
      list.sort((a, b) => {
        const aMatch =
          a.holiday.trim().toLowerCase() === targetTag ||
          a.movie.title.toLowerCase().includes(targetTag.replace("'s", ''))
            ? 1
            : 0;
        const bMatch =
          b.holiday.trim().toLowerCase() === targetTag ||
          b.movie.title.toLowerCase().includes(targetTag.replace("'s", ''))
            ? 1
            : 0;
        return bMatch - aMatch;
      });
    }

    const q = folderQuery.trim().toLowerCase();
    return list.filter((c) => {
      if (runtimeFilter) {
        const resolvedRuntime =
          typeof c.movie.runtime === 'number' && c.movie.runtime > 0
            ? c.movie.runtime
            : getCachedMovieRuntime(c.movie.id) ?? null;
        if (!matchesRuntimeFilter(resolvedRuntime, runtimeFilter)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        c.movie.title.toLowerCase().includes(q) ||
        c.holiday.toLowerCase().includes(q) ||
        c.folderName.toLowerCase().includes(q)
      );
    });
  }, [
    folders,
    selectedFolderFilter,
    folderQuery,
    runtimeFilter,
    recommendation.holidayTag,
  ]);

  const visibleFolderCandidates = useMemo(() => {
    if (showAlreadyScheduled) return folderCandidates;
    return folderCandidates.filter(
      (c) =>
        !scheduledAcrossCalendar.byItemKey.has(c.movie.itemKey) &&
        !scheduledAcrossCalendar.byMovieId.has(c.movie.id)
    );
  }, [folderCandidates, showAlreadyScheduled, scheduledAcrossCalendar]);

  const hiddenFolderScheduledCount =
    folderCandidates.length - visibleFolderCandidates.length;

  const runtimeFilteredTmdbResults = useMemo(() => {
    if (!runtimeFilter) return tmdbResults;
    return tmdbResults.filter((m) =>
      matchesRuntimeFilter(
        m.runtime ?? getCachedMovieRuntime(m.id) ?? null,
        runtimeFilter
      )
    );
  }, [tmdbResults, runtimeFilter]);

  const visibleTmdbResults = useMemo(() => {
    if (showAlreadyScheduled) return runtimeFilteredTmdbResults;
    return runtimeFilteredTmdbResults.filter(
      (m) =>
        !scheduledAcrossCalendar.byItemKey.has(m.itemKey) &&
        !scheduledAcrossCalendar.byMovieId.has(m.id)
    );
  }, [
    runtimeFilteredTmdbResults,
    showAlreadyScheduled,
    scheduledAcrossCalendar,
  ]);

  const hiddenTmdbScheduledCount =
    runtimeFilteredTmdbResults.length - visibleTmdbResults.length;

  const activeHiddenScheduledCount =
    pickerTab === 'folders'
      ? hiddenFolderScheduledCount
      : hiddenTmdbScheduledCount;

  // Filtered TVmaze shows candidate list for TV Show Days
  const filteredShowCandidates = useMemo(() => {
    const q = showQuery.trim().toLowerCase();
    return activeShows.filter((show) => {
      if (!matchesShowFolderFilter(show, showFolderFilter)) return false;
      if (!q) return true;
      return (
        show.name.toLowerCase().includes(q) ||
        show.network.toLowerCase().includes(q) ||
        show.folder.toLowerCase().includes(q) ||
        show.genres.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [activeShows, showFolderFilter, showQuery]);

  if (!dateKey) return null;

  function getScheduledDateForMovie(movie: EnrichedMovie): string | null {
    return (
      scheduledAcrossCalendar.byItemKey.get(movie.itemKey) ??
      scheduledAcrossCalendar.byMovieId.get(movie.id) ??
      null
    );
  }

  function handleOpenMoveSlot(kind: 'movie' | 'show', slotIdx: number) {
    if (!dateKey) return;
    if (
      movingSlotTarget?.kind === kind &&
      movingSlotTarget.slotIdx === slotIdx
    ) {
      setMovingSlotTarget(null);
      return;
    }
    setMovingSlotTarget({ kind, slotIdx });
    setMoveToDateValue(shiftDateKeyByDays(dateKey, 1));
  }

  function handleConfirmMoveSlot(kind: 'movie' | 'show', slotIdx: number) {
    if (!dateKey || !moveToDateValue.trim()) return;
    const moved = onMoveCalendarItem(kind, dateKey, slotIdx, moveToDateValue);
    if (moved) {
      setMovingSlotTarget(null);
      setMoveToDateValue('');
    }
  }

  function handleAssignShow(show: TvmazeShow) {
    if (!dateKey) return;
    onSetShowSlot(dateKey, activeSlotIdx, show);

    // Advance selection automatically to the next open unified slot for fast 1-2-3 mixed entry
    const simulatedFilled = unifiedSlots.map((entry, idx) =>
      idx === activeSlotIdx ? true : Boolean(entry)
    );
    const nextOpen = simulatedFilled.findIndex((filled) => !filled);
    if (nextOpen !== -1) {
      setActiveSlotIdx(nextOpen);
    }
  }

  function handleAssignMovie(movie: EnrichedMovie, sourceFolderId?: string) {
    if (!dateKey) return;
    onSetSlot(dateKey, activeSlotIdx, movie, sourceFolderId);

    // Advance selection automatically to the next open unified slot for fast 1-2-3 entry
    const simulatedFilled = unifiedSlots.map((entry, idx) => {
      if (idx === activeSlotIdx) return true;
      if (entry?.kind === 'movie' && entry.slot.itemKey === movie.itemKey) {
        return false;
      }
      return Boolean(entry);
    });
    const nextOpen = simulatedFilled.findIndex((filled) => !filled);
    if (nextOpen !== -1) {
      setActiveSlotIdx(nextOpen);
    }
  }

  function handleAutoFill() {
    if (!dateKey) return;
    if (openSlotCount === 0) {
      onNotify('All 3 slots are already filled for this date');
      return;
    }

    const picks = pickAutoFillMoviesForDate({
      dateKey,
      folders,
      scheduledDates,
      birthdays,
      alreadyInDayKeys: scheduledDayKeys,
      neededCount: openSlotCount,
    });

    if (picks.length === 0) {
      onNotify(
        'No saved movies available to auto-fill — add movies to your folders or search TMDB below'
      );
      return;
    }

    const filled = onAutoFillDay(dateKey, picks);
    if (filled > 0) {
      onNotify(
        `Auto-filled ${filled} ${filled === 1 ? 'movie' : 'movies'} from ${recommendation.reason}`
      );
    }
  }

  function handleOpenAddBearsGame() {
    if (!dateKey) return;
    setEditingBearsGameId(null);
    setBearsDate(dateKey);
    setBearsOpponent('');
    setBearsLocation('home');
    setBearsKickoff('12:00 PM');
    setBearsScore('');
    setIsBearsFormOpen(true);
  }

  function handleOpenEditBearsGame(game: BearsGame) {
    setEditingBearsGameId(game.id);
    setBearsDate(game.date);
    setBearsOpponent(game.opponent);
    setBearsLocation(game.location);
    setBearsKickoff(game.kickoffTime);
    setBearsScore(game.score ?? '');
    setIsBearsFormOpen(true);
  }

  function handleCancelBearsForm() {
    setIsBearsFormOpen(false);
    setEditingBearsGameId(null);
    setBearsDate(dateKey ?? '');
    setBearsOpponent('');
    setBearsLocation('home');
    setBearsKickoff('12:00 PM');
    setBearsScore('');
  }

  function handleSaveBearsGame(e: React.FormEvent) {
    e.preventDefault();
    const trimmedOpp = bearsOpponent.trim();
    const trimmedDate = bearsDate.trim();
    if (!trimmedOpp || !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) return;
    const safeKickoff = bearsKickoff.trim() || 'TBD';
    const trimmedScore = bearsScore.trim();

    if (editingBearsGameId) {
      onUpdateBearsGame(editingBearsGameId, {
        date: trimmedDate,
        opponent: trimmedOpp,
        location: bearsLocation,
        kickoffTime: safeKickoff,
        score: trimmedScore,
      });
    } else {
      onAddBearsGame(
        trimmedDate,
        trimmedOpp,
        bearsLocation,
        safeKickoff,
        trimmedScore
      );
    }
    handleCancelBearsForm();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Lineup for ${formatLongCalendarDate(dateKey)}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border-2 border-slate-500 bg-white text-black shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-500 bg-white px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarDays
                className="h-4 w-4 text-blue-700 shrink-0"
                aria-hidden="true"
              />
              <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-black">
                {formatLongCalendarDate(dateKey)}
              </h2>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              {badges.map((b, i) => (
                <span
                  key={`${b.kind}-${i}`}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                    b.kind === 'birthday'
                      ? 'border-rose-800 bg-rose-700 text-white font-semibold'
                      : b.kind === 'holiday'
                        ? 'border-amber-700 bg-amber-400 text-black font-bold'
                        : b.kind === 'fifteenth'
                          ? 'border-purple-800 bg-purple-700 text-white font-semibold'
                          : 'border-blue-800 bg-blue-700 text-white font-semibold'
                  }`}
                >
                  {b.kind === 'birthday' && (
                    <Cake className="h-3 w-3" aria-hidden="true" />
                  )}
                  {b.kind === 'holiday' && (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{b.label}</span>
                </span>
              ))}
              {!isSpecialMarathonDay && (
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold text-white ${
                    scheduledMovieCount > 0 && scheduledShowCount === 0
                      ? 'border-blue-800 bg-blue-700'
                      : 'border-slate-900 bg-slate-900'
                  }`}
                >
                  {scheduledMovieCount > 0 && scheduledShowCount === 0 ? (
                    <Film className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <Tv className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {scheduledMovieCount > 0 && scheduledShowCount > 0
                      ? 'Movies & TV Shows'
                      : scheduledShowCount > 0
                        ? 'TV Shows'
                        : scheduledMovieCount > 0
                          ? 'Movies'
                          : 'Movies or TV Shows'}
                  </span>
                </span>
              )}
              <span className="font-mono font-bold tabular-nums text-black">
                {totalScheduledCount}/3 Scheduled
              </span>
              {totalWatchedCount > 0 && (
                <>
                  <span className="text-slate-500">·</span>
                  <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                    {totalWatchedCount}/3 Watched
                  </span>
                </>
              )}
              {dayBearsGames.map((game) => {
                const subline = getBearsBadgeSubline(game);
                const sublineColor = getBearsSublineColorClass(subline.tone);
                return (
                  <span
                    key={game.id}
                    className="inline-flex items-center gap-1.5 rounded border-l-4 border-[#C83803] bg-[#0B162A] px-2 py-0.5 text-[11px] font-bold text-white"
                  >
                    <span aria-hidden="true">🏈</span>
                    <span>{formatBearsMatchupLine(game)}</span>
                    <span className={`font-mono tabular-nums ${sublineColor}`}>
                      {subline.text}
                    </span>
                  </span>
                );
              })}
            </div>

            {/* Total Watched Today + Planned Marathon Runtime + Start Time Picker + Live Estimated End Time */}
            {(formattedWatchedToday || formattedTotalRuntime) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {formattedWatchedToday && (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800 bg-emerald-700 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-white"
                    title="Total watched on this date across watched movies, watched TV episodes, and completed Chicago Bears games"
                  >
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-emerald-100"
                      aria-hidden="true"
                    />
                    <span>Total Watched Today: {formattedWatchedToday}</span>
                  </span>
                )}

                {formattedTotalRuntime && (
                  <>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-500 bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-black"
                      title={
                        scheduledShowCount > 0
                          ? `Includes stored episode runtimes (or ${DEFAULT_TV_EPISODE_MINUTES}m default per TV episode)`
                          : undefined
                      }
                    >
                      <Clock
                        className="h-3.5 w-3.5 shrink-0 text-blue-700"
                        aria-hidden="true"
                      />
                      <span>
                        {formattedWatchedToday
                          ? `Lineup Runtime: ${formattedTotalRuntime}`
                          : `Planned: ${formattedTotalRuntime}`}
                        {scheduledShowCount > 0 ? ' (est.)' : ''}
                      </span>
                    </span>

                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-500 bg-white px-2 py-0.5 text-xs font-bold text-black">
                      <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                        Start Time
                      </span>
                      <input
                        type="time"
                        aria-label="Marathon start time"
                        value={marathonStartTime}
                        onChange={(e) =>
                          handleChangeMarathonStartTime(e.target.value)
                        }
                        className="h-7 rounded border border-slate-400 bg-slate-50 px-1.5 font-mono text-xs font-bold tabular-nums text-black focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                      />
                    </label>

                    {estimatedEndTime && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-blue-800 bg-blue-700 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-white">
                        <span>Ends around {estimatedEndTime}</span>
                      </span>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close day lineup"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-500 bg-slate-100 text-black transition-colors hover:bg-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto bg-white px-5 py-4 space-y-5">

          {/* Chicago Bears Game Overlay Panel (Add / Edit / Delete games without affecting 3-slot lineup) */}
          <div className="rounded-xl border border-[#C83803] bg-slate-50 px-3.5 py-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#C83803] bg-[#0B162A] text-xs">
                  <span aria-hidden="true">🏈</span>
                </span>
                <span className="text-xs font-bold text-[#0B162A]">
                  Chicago Bears Game
                </span>
                {dayBearsGames.length === 0 && !isBearsFormOpen && (
                  <span className="text-xs font-medium text-slate-700">
                    · Overlay badge (keeps your 3-slot lineup intact)
                  </span>
                )}
              </div>
              {!isBearsFormOpen && (
                <button
                  type="button"
                  onClick={handleOpenAddBearsGame}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#C83803] bg-[#0B162A] px-3 text-xs font-bold text-white transition-colors hover:bg-[#14274A] whitespace-nowrap shrink-0 touch-manipulation"
                >
                  <Plus className="h-3.5 w-3.5 text-[#C83803]" aria-hidden="true" />
                  <span>Add Chicago Bears Game</span>
                </button>
              )}
            </div>

            {dayBearsGames.length > 0 && (
              <div className="space-y-1.5">
                {dayBearsGames.map((game) => {
                  const subline = getBearsBadgeSubline(game);
                  const sublineColor = getBearsSublineColorClass(subline.tone);
                  const isCountedWatched = isBearsGameCountedAsWatched(game);
                  return (
                    <div
                      key={game.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border-l-4 px-3 py-2 text-white ${
                        game.watched === false
                          ? 'border-slate-500 bg-slate-800 opacity-85'
                          : 'border-[#C83803] bg-[#0B162A]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span aria-hidden="true">🏈</span>
                        <span
                          className={`text-xs sm:text-sm font-bold leading-snug whitespace-normal break-words ${
                            game.watched === false
                              ? 'line-through text-slate-300'
                              : 'text-white'
                          }`}
                        >
                          {formatBearsMatchupLine(game)}
                        </span>
                        <span
                          className={`font-mono text-xs tabular-nums ${sublineColor}`}
                        >
                          {subline.text}
                        </span>
                        <span className="rounded bg-[#C83803] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          {game.location === 'home' ? 'Home' : 'Away'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleBearsGameWatched(game.id)}
                          aria-pressed={isCountedWatched}
                          title={
                            isCountedWatched
                              ? 'Counted in Football watch time (3h) — click to mark Skipped'
                              : 'Excluded from Football watch time — click to mark Watched (+3h)'
                          }
                          className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-bold transition-colors touch-manipulation ${
                            isCountedWatched
                              ? 'border-emerald-400/60 bg-emerald-700 text-white hover:bg-emerald-600'
                              : 'border-slate-400/50 bg-slate-700 text-slate-200 hover:bg-slate-600'
                          }`}
                        >
                          <CheckCircle2
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          <span>
                            {isCountedWatched ? 'Watched (3h)' : 'Skipped'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditBearsGame(game)}
                          aria-label={`Edit ${formatBearsGameLabel(game)}`}
                          className="inline-flex h-7 items-center gap-1 rounded border border-white/25 bg-white/10 px-2 text-[11px] font-bold text-white transition-colors hover:bg-white/20 touch-manipulation"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingBearsGameId === game.id) {
                              handleCancelBearsForm();
                            }
                            onDeleteBearsGame(game.id);
                          }}
                          aria-label={`Delete ${formatBearsGameLabel(game)}`}
                          className="inline-flex h-7 items-center gap-1 rounded border border-rose-400/50 bg-rose-700 px-2 text-[11px] font-bold text-white transition-colors hover:bg-rose-800 touch-manipulation"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {isBearsFormOpen && (
              <form
                onSubmit={handleSaveBearsGame}
                className="rounded-lg border border-slate-500 bg-white p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B162A]">
                    {editingBearsGameId
                      ? 'Edit Chicago Bears Game'
                      : 'Add Chicago Bears Game'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelBearsForm}
                    className="text-xs font-bold text-slate-700 hover:text-black"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label
                      htmlFor="day-bears-date"
                      className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-800"
                    >
                      Date
                    </label>
                    <input
                      id="day-bears-date"
                      type="date"
                      required
                      value={bearsDate}
                      onChange={(e) => setBearsDate(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-500 bg-white px-2.5 font-mono text-xs font-bold text-black focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="day-bears-opponent"
                      className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-800"
                    >
                      Opponent
                    </label>
                    <input
                      id="day-bears-opponent"
                      type="text"
                      maxLength={40}
                      required
                      value={bearsOpponent}
                      onChange={(e) => setBearsOpponent(e.target.value)}
                      placeholder="e.g. Packers, 49ers"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-500 bg-white px-2.5 text-xs font-medium text-black placeholder:text-slate-500 focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                    />
                  </div>

                  <div>
                    <span className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-800">
                      Home / Away
                    </span>
                    <div className="mt-1 grid h-9 grid-cols-2 rounded-lg border border-slate-500 bg-slate-100 p-0.5">
                      <button
                        type="button"
                        onClick={() => setBearsLocation('home')}
                        className={`rounded-md text-[11px] font-bold transition-colors touch-manipulation ${
                          bearsLocation === 'home'
                            ? 'bg-[#0B162A] text-white'
                            : 'text-slate-800 hover:bg-white'
                        }`}
                      >
                        vs. Home
                      </button>
                      <button
                        type="button"
                        onClick={() => setBearsLocation('away')}
                        className={`rounded-md text-[11px] font-bold transition-colors touch-manipulation ${
                          bearsLocation === 'away'
                            ? 'bg-[#0B162A] text-white'
                            : 'text-slate-800 hover:bg-white'
                        }`}
                      >
                        @ Away
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="day-bears-kickoff"
                      className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-800"
                    >
                      Kickoff Time
                    </label>
                    <input
                      id="day-bears-kickoff"
                      type="text"
                      maxLength={24}
                      value={bearsKickoff}
                      onChange={(e) => setBearsKickoff(e.target.value)}
                      placeholder="12:00 PM or TBD"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-500 bg-white px-2.5 font-mono text-xs font-bold text-black placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div>
                    <label
                      htmlFor="day-bears-score"
                      className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-800"
                    >
                      Score (Optional)
                    </label>
                    <input
                      id="day-bears-score"
                      type="text"
                      maxLength={24}
                      value={bearsScore}
                      onChange={(e) => setBearsScore(e.target.value)}
                      placeholder="e.g. W 27-9, L 3-9, LIVE 14-10 (blank for upcoming)"
                      className="mt-1 h-8 w-full rounded-lg border border-slate-500 bg-white px-2.5 font-mono text-xs font-bold text-black placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {(['12:00 PM', '3:25 PM', '7:20 PM', 'TBD'] as const).map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setBearsKickoff(preset)}
                            className={`rounded border px-2 py-0.5 font-mono text-[10.5px] font-bold transition-colors touch-manipulation ${
                              bearsKickoff.trim() === preset
                                ? 'border-[#C83803] bg-[#0B162A] text-white'
                                : 'border-slate-500 bg-slate-100 text-black hover:bg-slate-200'
                            }`}
                          >
                            {preset}
                          </button>
                        )
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={!bearsOpponent.trim() || !bearsDate.trim()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#C83803] bg-[#0B162A] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#14274A] disabled:opacity-40 whitespace-nowrap touch-manipulation"
                    >
                      {editingBearsGameId ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-[#C83803]"
                            aria-hidden="true"
                          />
                          <span>Save Changes</span>
                        </>
                      ) : (
                        <>
                          <Plus
                            className="h-3.5 w-3.5 text-[#C83803]"
                            aria-hidden="true"
                          />
                          <span>Save Bears Game</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* ================= UNIFIED 3-SLOT MIXED DAY LINEUP ================= */}
          <>
            {/* Quick Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-xs font-medium text-slate-700">
                {isSpecialMarathonDay ? (
                  <>
                    Recommended pool:{' '}
                    <span className="font-bold text-black">
                      {recommendation.reason}
                    </span>
                  </>
                ) : (
                  'Mix movies and TV show episodes freely across your 3 slots.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {(isSpecialMarathonDay || pickerKind === 'movie') && (
                  <button
                    type="button"
                    onClick={handleAutoFill}
                    disabled={openSlotCount <= 0}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-800 bg-blue-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap shrink-0 touch-manipulation"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {totalScheduledCount === 0
                        ? 'Auto-Fill 3 Movies'
                        : `Auto-Fill ${openSlotCount} Open`}
                    </span>
                  </button>
                )}

                {totalScheduledCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearDay(dateKey);
                      setActiveSlotIdx(0);
                      onNotify('Cleared all slots for this day');
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-500 bg-white px-3 text-xs font-bold text-black transition-colors hover:border-rose-800 hover:bg-rose-700 hover:text-white whitespace-nowrap shrink-0 touch-manipulation"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear Day</span>
                  </button>
                )}
              </div>
            </div>

            {/* 3 Unified Lineup Slots (Movies & TV Shows side by side) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[0, 1, 2].map((idx) => {
                const entry = unifiedSlots[idx] ?? null;
                const isSelectedSlot = activeSlotIdx === idx;

                if (!entry) {
                  return (
                    <button
                      key={`empty-${idx}`}
                      type="button"
                      onClick={() => setActiveSlotIdx(idx)}
                      className={`flex min-h-[144px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition-colors touch-manipulation ${
                        isSelectedSlot
                          ? 'border-blue-700 bg-blue-50 text-blue-900'
                          : 'border-slate-500 bg-slate-50 text-slate-700 hover:border-black hover:bg-slate-100 hover:text-black'
                      }`}
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-500 bg-white text-black">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider">
                          {isSpecialMarathonDay
                            ? `Movie ${idx + 1}`
                            : `Slot ${idx + 1}`}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium">
                          {isSelectedSlot
                            ? pickerKind === 'movie'
                              ? 'Pick a movie below'
                              : 'Pick a TV show below'
                            : isSpecialMarathonDay
                              ? 'Click to fill slot'
                              : 'Movie or TV show'}
                        </p>
                      </div>
                    </button>
                  );
                }

                if (entry.kind === 'show') {
                  const showSlot = entry.slot;
                  const slotIdx = entry.slotIdx;
                  const liveShow = liveShowById.get(showSlot.showId);
                  const airScore =
                    liveShow && dateKey
                      ? getShowAirDayMatchScore(liveShow, dateKey)
                      : 0;
                  const isSlotWatched = Boolean(showSlot.watched);

                  return (
                    <div
                      key={showSlot.slotId || `show-slot-${slotIdx}`}
                      onClick={() => setActiveSlotIdx(idx)}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors cursor-pointer ${
                        isSelectedSlot
                          ? 'border-2 border-blue-700 bg-white ring-1 ring-blue-700/20'
                          : isSlotWatched
                            ? 'border-emerald-700 bg-emerald-100'
                            : 'border-slate-500 bg-slate-100 hover:bg-slate-200/70'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start gap-2.5">
                          <div className="h-20 w-[54px] shrink-0 overflow-hidden rounded-lg border border-slate-500 bg-slate-200">
                            {showSlot.imageMedium ? (
                              <img
                                src={showSlot.imageMedium}
                                alt={showSlot.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-700">
                                <Tv className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                                <Tv className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Slot {idx + 1} · TV</span>
                              </span>
                              <div className="flex items-center gap-1">
                                {airScore >= 2 && (
                                  <span className="rounded bg-emerald-700 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                                    {airScore === 3 ? 'Airs Date' : 'Air Day'}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    onClearShowSlot(dateKey, slotIdx);
                                    setActiveSlotIdx(idx);
                                  }}
                                  aria-label={`Remove ${showSlot.name} from Slot ${idx + 1}`}
                                  title="Remove from slot"
                                  className="flex h-6 w-6 items-center justify-center rounded text-slate-700 transition-colors hover:bg-rose-700 hover:text-white touch-manipulation"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>

                            <p
                              className={`mt-1 truncate text-xs sm:text-[13px] font-bold ${
                                isSlotWatched
                                  ? 'text-emerald-950 line-through'
                                  : 'text-black'
                              }`}
                              title={showSlot.name}
                            >
                              {showSlot.name}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                              {showSlot.network && (
                                <span className="rounded border border-slate-500 bg-white px-1.5 py-0.5 text-[10px] font-bold text-black truncate max-w-[120px]">
                                  {showSlot.network}
                                </span>
                              )}
                              {showSlot.rating !== null && (
                                <span className="inline-flex items-center gap-0.5 font-mono font-bold tabular-nums text-amber-800">
                                  <Star
                                    className="h-3 w-3 fill-amber-500 text-amber-700"
                                    aria-hidden="true"
                                  />
                                  {showSlot.rating.toFixed(1)}
                                </span>
                              )}
                            </div>

                            {showSlot.status && (
                              <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-700">
                                {showSlot.status}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Compact Editable Season (S) & Episode (E) Inputs */}
                        <div
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-500 bg-white px-2.5 py-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <label className="inline-flex items-center gap-1 text-[11px] font-bold text-black">
                            <span className="rounded bg-slate-900 px-1 py-0.5 font-mono text-[10px] font-bold text-white">
                              S
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              inputMode="numeric"
                              aria-label={`Season for Slot ${idx + 1}: ${showSlot.name}`}
                              value={showSlot.season ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                if (raw === '') {
                                  onUpdateShowSlotEpisode(dateKey, slotIdx, {
                                    season: null,
                                  });
                                  return;
                                }
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 1) {
                                  onUpdateShowSlotEpisode(dateKey, slotIdx, {
                                    season: Math.trunc(parsed),
                                  });
                                }
                              }}
                              className="h-7 w-12 rounded-md border border-slate-500 bg-slate-50 px-1.5 text-center font-mono text-xs font-bold tabular-nums text-black focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                            />
                          </label>
                          <label className="inline-flex items-center gap-1 text-[11px] font-bold text-black">
                            <span className="rounded bg-slate-900 px-1 py-0.5 font-mono text-[10px] font-bold text-white">
                              E
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              inputMode="numeric"
                              aria-label={`Episode for Slot ${idx + 1}: ${showSlot.name}`}
                              value={showSlot.episode ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                if (raw === '') {
                                  onUpdateShowSlotEpisode(dateKey, slotIdx, {
                                    episode: null,
                                  });
                                  return;
                                }
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 1) {
                                  onUpdateShowSlotEpisode(dateKey, slotIdx, {
                                    episode: Math.trunc(parsed),
                                  });
                                }
                              }}
                              className="h-7 w-12 rounded-md border border-slate-500 bg-slate-50 px-1.5 text-center font-mono text-xs font-bold tabular-nums text-black focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                            />
                          </label>
                        </div>
                      </div>

                      {/* One-Click Mark Watched + Move to Date Controls */}
                      <div
                        className="pt-1.5 border-t border-slate-400 space-y-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            onToggleShowSlotWatched(dateKey, slotIdx);
                          }}
                          className={`inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                            isSlotWatched
                              ? 'border-emerald-800 bg-emerald-700 text-white hover:bg-emerald-800'
                              : 'border-emerald-700 bg-white text-emerald-900 hover:bg-emerald-700 hover:text-white'
                          }`}
                        >
                          {isSlotWatched ? (
                            <>
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Watched</span>
                            </>
                          ) : (
                            <>
                              <Check
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Mark Watched</span>
                            </>
                          )}
                        </button>

                        {movingSlotTarget?.kind === 'show' &&
                        movingSlotTarget.slotIdx === slotIdx ? (
                          <div className="rounded-lg border border-blue-700 bg-blue-50 p-2 space-y-1.5">
                            <label className="block text-[11px] font-bold text-blue-950">
                              Move to Date
                            </label>
                            <input
                              type="date"
                              value={moveToDateValue}
                              onChange={(e) =>
                                setMoveToDateValue(e.target.value)
                              }
                              aria-label={`New date for ${showSlot.name}`}
                              className="h-9 w-full rounded-md border border-slate-500 bg-white px-2 font-mono text-xs font-bold text-black focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/25"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={
                                  !moveToDateValue ||
                                  moveToDateValue === dateKey
                                }
                                onClick={() =>
                                  handleConfirmMoveSlot('show', slotIdx)
                                }
                                className="inline-flex h-8 flex-1 items-center justify-center rounded-md bg-blue-700 px-2 text-xs font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-40 touch-manipulation"
                              >
                                Move
                              </button>
                              <button
                                type="button"
                                onClick={() => setMovingSlotTarget(null)}
                                className="inline-flex h-8 items-center justify-center rounded-md border border-slate-500 bg-white px-2 text-xs font-bold text-slate-800 hover:bg-slate-100 touch-manipulation"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenMoveSlot('show', slotIdx)}
                            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-500 bg-white text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700 hover:bg-blue-50 hover:text-blue-900 whitespace-nowrap touch-manipulation"
                          >
                            <ArrowRightLeft
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Move to Date...</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                // entry.kind === 'movie'
                const movieSlot = entry.slot;
                const slotIdx = entry.slotIdx;
                const isSlotWatched = Boolean(
                  movieSlot.watched || watchedKeys.has(movieSlot.itemKey)
                );
                const posterUrl = getPosterUrl(movieSlot.posterPath, 'w342');
                const slotRuntime = resolveSlotRuntime(
                  movieSlot,
                  folderRuntimeByKey
                );
                const formattedSlotRuntime =
                  slotRuntime > 0 ? formatRuntime(slotRuntime) : null;

                return (
                  <div
                    key={`movie-slot-${slotIdx}-${movieSlot.itemKey}`}
                    onClick={() => setActiveSlotIdx(idx)}
                    className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors cursor-pointer ${
                      isSelectedSlot
                        ? 'border-2 border-blue-700 bg-white ring-1 ring-blue-700/20'
                        : isSlotWatched
                          ? 'border-emerald-700 bg-emerald-100'
                          : 'border-slate-500 bg-slate-100 hover:bg-slate-200/70'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMovie(
                            resolveMovieFromSlot(movieSlot, folders)
                          );
                        }}
                        title={`View details for ${movieSlot.title}`}
                        className="relative h-20 w-[54px] shrink-0 overflow-hidden rounded-lg border border-slate-500 bg-slate-200"
                      >
                        {posterUrl ? (
                          <img
                            src={posterUrl}
                            alt={movieSlot.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-700">
                            <Film className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 rounded bg-blue-700 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                            <Film className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Slot {idx + 1} · Movie</span>
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              onClearSlot(dateKey, slotIdx);
                              setActiveSlotIdx(idx);
                            }}
                            aria-label={`Remove ${movieSlot.title} from Slot ${idx + 1}`}
                            title="Remove from slot"
                            className="flex h-6 w-6 items-center justify-center rounded text-slate-700 transition-colors hover:bg-rose-700 hover:text-white touch-manipulation"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectMovie(
                              resolveMovieFromSlot(movieSlot, folders)
                            );
                          }}
                          className={`mt-1 block w-full truncate text-left text-xs sm:text-[13px] font-bold hover:text-blue-700 ${
                            isSlotWatched
                              ? 'text-emerald-950 line-through'
                              : 'text-black'
                          }`}
                          title={movieSlot.title}
                        >
                          {movieSlot.title}
                        </button>

                        <p className="mt-1 text-[11px] font-medium text-slate-700 truncate">
                          {formatUSDate(movieSlot.usReleaseDate)}
                          {movieSlot.mpaRating
                            ? ` · ${movieSlot.mpaRating}`
                            : ''}
                        </p>

                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {formattedSlotRuntime && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-black">
                              <Clock
                                className="h-3 w-3 text-blue-700"
                                aria-hidden="true"
                              />
                              <span>{formattedSlotRuntime}</span>
                            </span>
                          )}
                          {movieSlot.voteAverage > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-amber-800">
                              <Star
                                className="h-3 w-3 fill-amber-500 text-amber-700"
                                aria-hidden="true"
                              />
                              {movieSlot.voteAverage.toFixed(1)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* One-click Mark Watched + Move to Date Controls */}
                    <div
                      className="pt-1.5 border-t border-slate-400 space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isSlotWatched ? (
                        <div className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-800 bg-emerald-700 text-xs font-bold text-white">
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Watched</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            onMarkSlotWatched(dateKey, slotIdx);
                          }}
                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-white text-xs font-bold text-emerald-900 transition-colors hover:bg-emerald-700 hover:text-white whitespace-nowrap touch-manipulation"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Mark Watched</span>
                        </button>
                      )}

                      {movingSlotTarget?.kind === 'movie' &&
                      movingSlotTarget.slotIdx === slotIdx ? (
                        <div className="rounded-lg border border-blue-700 bg-blue-50 p-2 space-y-1.5">
                          <label className="block text-[11px] font-bold text-blue-950">
                            Move to Date
                          </label>
                          <input
                            type="date"
                            value={moveToDateValue}
                            onChange={(e) =>
                              setMoveToDateValue(e.target.value)
                            }
                            aria-label={`New date for ${movieSlot.title}`}
                            className="h-9 w-full rounded-md border border-slate-500 bg-white px-2 font-mono text-xs font-bold text-black focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/25"
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={
                                !moveToDateValue || moveToDateValue === dateKey
                              }
                              onClick={() =>
                                handleConfirmMoveSlot('movie', slotIdx)
                              }
                              className="inline-flex h-8 flex-1 items-center justify-center rounded-md bg-blue-700 px-2 text-xs font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-40 touch-manipulation"
                            >
                              Move
                            </button>
                            <button
                              type="button"
                              onClick={() => setMovingSlotTarget(null)}
                              className="inline-flex h-8 items-center justify-center rounded-md border border-slate-500 bg-white px-2 text-xs font-bold text-slate-800 hover:bg-slate-100 touch-manipulation"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenMoveSlot('movie', slotIdx)}
                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-500 bg-white text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700 hover:bg-blue-50 hover:text-blue-900 whitespace-nowrap touch-manipulation"
                        >
                          <ArrowRightLeft
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Move to Date...</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Unified Picker Section: "+ Add Movie" & "+ Add TV Show" */}
            <div className="rounded-xl border border-slate-500 bg-slate-100">
              {/* Primary Picker Toggle Header (+ Add Movie / + Add TV Show) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-500 bg-slate-900 px-3.5 py-2.5 rounded-t-xl">
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPickerKind('movie')}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                      pickerKind === 'movie'
                        ? 'border-blue-500 bg-blue-700 text-white'
                        : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>+ Add Movie</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerKind('show')}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                      pickerKind === 'show'
                        ? 'border-white bg-white text-black'
                        : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>+ Add TV Show</span>
                  </button>
                </div>

                <span className="text-xs font-medium text-slate-200 shrink-0">
                  Adding to{' '}
                  <strong className="font-mono text-white">
                    Slot {activeSlotIdx + 1}
                  </strong>
                </span>
              </div>

              {pickerKind === 'show' ? (
                /* ================= TV SHOW PICKER ================= */
                <div className="p-3.5 space-y-3">
                  {/* Row 1: Wrapping TVmaze Folder Filter Chips + Row 2: Full-Width Show Search */}
                  <div className="flex flex-col gap-2.5">
                    <div className="flex w-full flex-wrap items-center gap-1.5">
                      {showFolderFilterOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setShowFolderFilter(opt.id)}
                          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                            showFolderFilter === opt.id
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-500 bg-white text-black hover:bg-slate-200'
                          }`}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`font-mono text-[10px] tabular-nums ${
                              showFolderFilter === opt.id
                                ? 'text-slate-200'
                                : 'text-slate-700'
                            }`}
                          >
                            ({opt.count})
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-700"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={showQuery}
                        onChange={(e) => setShowQuery(e.target.value)}
                        placeholder="Search TVmaze shows by title, network, folder, or genre..."
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white pl-8 pr-8 text-xs font-medium text-black placeholder:text-slate-500 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                      />
                      {showQuery && (
                        <button
                          type="button"
                          onClick={() => setShowQuery('')}
                          aria-label="Clear show search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-700 hover:text-black"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-400 rounded-lg border border-slate-500 bg-white">
                    {activeShows.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs font-medium text-slate-700">
                        No active TV shows synced from TVmaze yet. Open the
                        Kelly&apos;s Shows tab or Sync Settings to refresh.
                      </div>
                    ) : filteredShowCandidates.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs font-medium text-slate-700">
                        No TVmaze shows matched this folder or search filter.
                      </div>
                    ) : (
                      filteredShowCandidates.map((show) => {
                        const countInDay = scheduledShowCounts.get(show.id) ?? 0;
                        const nextEp = computeNextEpisodeForShowInDay(
                          show,
                          showSlots,
                          activeSlotIdx
                        );
                        return (
                          <div
                            key={show.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-100 transition-colors"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="h-11 w-8 shrink-0 overflow-hidden rounded border border-slate-500 bg-slate-200">
                                {show.imageMedium ? (
                                  <img
                                    src={show.imageMedium}
                                    alt={show.name}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-slate-700">
                                    <Tv className="h-3.5 w-3.5" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-xs sm:text-sm font-bold text-black">
                                    {show.name}
                                  </p>
                                  {show.isPinned && (
                                    <Pin
                                      className="h-3 w-3 shrink-0 text-amber-700"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {countInDay > 0 && (
                                    <span className="shrink-0 rounded bg-blue-700 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-white">
                                      {countInDay}× today
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-[11px] font-medium text-slate-700">
                                  {show.season !== null &&
                                  show.episode !== null ? (
                                    <span className="mr-1 inline-block rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                      S{show.season} E{show.episode}
                                    </span>
                                  ) : null}
                                  {show.network}
                                  {show.folder ? ` · ${show.folder}` : ''}
                                  {show.status ? ` · ${show.status}` : ''}
                                  {show.rating !== null
                                    ? ` · ★ ${show.rating.toFixed(1)}`
                                    : ''}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAssignShow(show)}
                              title={`Add ${show.name} S${nextEp.season} E${nextEp.episode} to Slot ${activeSlotIdx + 1}`}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-900 bg-slate-900 px-2.5 text-xs font-bold text-white transition-colors hover:border-blue-800 hover:bg-blue-700 whitespace-nowrap touch-manipulation"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {countInDay > 0
                                  ? `S${nextEp.season} E${nextEp.episode}`
                                  : `Slot ${activeSlotIdx + 1}`}
                              </span>
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                /* ================= MOVIE PICKER (MY FOLDERS + SEARCH TMDB) ================= */
                <>
                  {/* Movie Sub-Tabs + Show Already Scheduled Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400 bg-slate-200 px-3.5 py-2">
                    <div className="inline-flex rounded-lg border border-slate-500 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => setPickerTab('folders')}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                          pickerTab === 'folders'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-800 hover:text-black'
                        }`}
                      >
                        <FolderHeart
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>My Folders</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerTab('tmdb')}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                          pickerTab === 'tmdb'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-800 hover:text-black'
                        }`}
                      >
                        <Search className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Search TMDB (US)</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        aria-label="Filter movies by length"
                        value={runtimeFilter ?? ''}
                        onChange={(e) =>
                          setRuntimeFilter(
                            e.target.value
                              ? (e.target.value as RuntimeFilterId)
                              : null
                          )
                        }
                        className={`h-8 rounded-lg border bg-white px-2 text-xs font-bold focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 ${
                          runtimeFilter
                            ? 'border-blue-700 text-blue-800'
                            : 'border-slate-500 text-black'
                        }`}
                      >
                        <option value="">All Lengths</option>
                        {RUNTIME_FILTER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-black select-none">
                        <input
                          type="checkbox"
                          checked={showAlreadyScheduled}
                          onChange={(e) =>
                            setShowAlreadyScheduled(e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded border-slate-500 accent-blue-700 cursor-pointer"
                        />
                        <span>
                          Show Already Scheduled
                          {!showAlreadyScheduled &&
                            activeHiddenScheduledCount > 0 && (
                              <span className="ml-1 font-mono text-[11px] text-slate-700 tabular-nums">
                                ({activeHiddenScheduledCount})
                              </span>
                            )}
                        </span>
                      </label>
                    </div>
                  </div>

                  {pickerTab === 'folders' ? (
                    <div className="p-3.5 space-y-3">
                      {/* Row 1: Wrapping Folder Filter Pills + Row 2: Full-Width Search Input */}
                      <div className="flex flex-col gap-2.5">
                        <div className="flex w-full flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedFolderFilter('all')}
                            className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                              selectedFolderFilter === 'all'
                                ? 'border-blue-800 bg-blue-700 text-white'
                                : 'border-slate-500 bg-white text-black hover:bg-slate-200'
                            }`}
                          >
                            All Saved
                          </button>
                          {folders.map((folder) => {
                            const isRec = folder.id === recommendation.folderId;
                            return (
                              <button
                                key={folder.id}
                                type="button"
                                onClick={() =>
                                  setSelectedFolderFilter(folder.id)
                                }
                                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                                  selectedFolderFilter === folder.id
                                    ? 'border-blue-800 bg-blue-700 text-white'
                                    : 'border-slate-500 bg-white text-black hover:bg-slate-200'
                                }`}
                              >
                                <span>{folder.name}</span>
                                <span
                                  className={`font-mono text-[10px] tabular-nums ${
                                    selectedFolderFilter === folder.id
                                      ? 'text-blue-100'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  ({folder.items.length})
                                </span>
                                {isRec && (
                                  <span
                                    className={`text-[10px] font-bold ${
                                      selectedFolderFilter === folder.id
                                        ? 'text-amber-300'
                                        : 'text-blue-700'
                                    }`}
                                    title="Recommended for this date"
                                  >
                                    ★
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        <div className="relative w-full">
                          <Search
                            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-700"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={folderQuery}
                            onChange={(e) => setFolderQuery(e.target.value)}
                            placeholder="Filter folder movies..."
                            className="h-9 w-full rounded-lg border border-slate-500 bg-white pl-8 pr-8 text-xs font-medium text-black placeholder:text-slate-500 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          />
                          {folderQuery && (
                            <button
                              type="button"
                              onClick={() => setFolderQuery('')}
                              aria-label="Clear folder movie search"
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-700 hover:text-black"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Folder Candidates List */}
                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-400 rounded-lg border border-slate-500 bg-white">
                        {visibleFolderCandidates.length === 0 ? (
                          <div className="px-4 py-8 text-center text-xs font-medium text-slate-700 space-y-2">
                            {hiddenFolderScheduledCount > 0 &&
                            !showAlreadyScheduled ? (
                              <>
                                <p>
                                  All {hiddenFolderScheduledCount} matching{' '}
                                  {hiddenFolderScheduledCount === 1
                                    ? 'movie is'
                                    : 'movies are'}{' '}
                                  already scheduled on your calendar.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setShowAlreadyScheduled(true)}
                                  className="font-bold text-blue-700 underline-offset-2 hover:underline"
                                >
                                  Show Already Scheduled
                                </button>
                              </>
                            ) : (
                              <p>
                                No movies found in this folder filter. Try{' '}
                                <button
                                  type="button"
                                  onClick={() => setPickerTab('tmdb')}
                                  className="font-bold text-blue-700 underline-offset-2 hover:underline"
                                >
                                  searching TMDB
                                </button>{' '}
                                to schedule any US movie.
                              </p>
                            )}
                          </div>
                        ) : (
                          visibleFolderCandidates.slice(0, 80).map((cand) => {
                            const alreadyInDay = scheduledDayKeys.has(
                              cand.movie.itemKey
                            );
                            const scheduledOnDate = getScheduledDateForMovie(
                              cand.movie
                            );
                            const thumb = getPosterUrl(
                              cand.movie.posterPath,
                              'w342'
                            );

                            return (
                              <div
                                key={`${cand.folderId}-${cand.movie.itemKey}`}
                                className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-100 transition-colors"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded border border-slate-500 bg-slate-200">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={cand.movie.title}
                                        className="h-full w-full object-cover"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center text-slate-700">
                                        <Film className="h-3.5 w-3.5" />
                                      </div>
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="truncate text-xs sm:text-sm font-bold text-black">
                                        {cand.movie.title}
                                      </p>
                                      {scheduledOnDate &&
                                        scheduledOnDate !== dateKey && (
                                          <span className="shrink-0 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                            Scheduled{' '}
                                            {formatShortCalendarDate(
                                              scheduledOnDate
                                            )}
                                          </span>
                                        )}
                                    </div>
                                    <p className="truncate text-[11px] font-medium text-slate-700">
                                      {formatUSDate(cand.movie.usReleaseDate)}
                                      {cand.movie.mpaRating
                                        ? ` · ${cand.movie.mpaRating}`
                                        : ''}
                                      {(() => {
                                        const rt = formatRuntime(
                                          cand.movie.runtime ??
                                            getCachedMovieRuntime(
                                              cand.movie.id
                                            ) ??
                                            null
                                        );
                                        return rt ? ` · ${rt}` : '';
                                      })()}
                                      {' · '}
                                      <span className="font-bold text-black">
                                        {cand.folderName}
                                      </span>
                                      {cand.holiday ? ` · ${cand.holiday}` : ''}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAssignMovie(cand.movie, cand.folderId)
                                  }
                                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                                    alreadyInDay
                                      ? 'border border-emerald-800 bg-emerald-700 text-white'
                                      : 'border border-blue-800 bg-blue-700 text-white hover:bg-blue-800'
                                  }`}
                                >
                                  {alreadyInDay ? (
                                    <>
                                      <Check
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>In Lineup</span>
                                    </>
                                  ) : (
                                    <>
                                      <Plus
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>Slot {activeSlotIdx + 1}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Search TMDB (US) Tab */
                    <div className="p-3.5 space-y-3">
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-700"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={tmdbQuery}
                          onChange={(e) => setTmdbQuery(e.target.value)}
                          placeholder="Search any US movie on TMDB (e.g. Home Alone, Die Hard, John Wick)..."
                          className="h-10 w-full rounded-lg border border-slate-500 bg-white pl-9 pr-9 text-sm font-medium text-black placeholder:text-slate-500 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        />
                        {tmdbQuery && (
                          <button
                            type="button"
                            onClick={() => setTmdbQuery('')}
                            aria-label="Clear search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-700 hover:text-black"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-400 rounded-lg border border-slate-500 bg-white">
                        {isSearchingTmdb ? (
                          <div className="flex items-center justify-center gap-2 py-8 text-xs font-medium text-slate-700">
                            <Loader2
                              className="h-4 w-4 animate-spin text-blue-700"
                              aria-hidden="true"
                            />
                            <span>Searching US movies on TMDB...</span>
                          </div>
                        ) : tmdbError ? (
                          <div className="px-4 py-8 text-center text-xs font-bold text-rose-700">
                            {tmdbError}
                          </div>
                        ) : !debouncedTmdbQuery ? (
                          <div className="px-4 py-8 text-center text-xs font-medium text-slate-700">
                            Type a movie title above to search the United States
                            TMDB catalog and drop it directly into Slot{' '}
                            {activeSlotIdx + 1}.
                          </div>
                        ) : visibleTmdbResults.length === 0 ? (
                          <div className="px-4 py-8 text-center text-xs font-medium text-slate-700 space-y-2">
                            {hiddenTmdbScheduledCount > 0 &&
                            !showAlreadyScheduled ? (
                              <>
                                <p>
                                  All {hiddenTmdbScheduledCount} matching TMDB{' '}
                                  {hiddenTmdbScheduledCount === 1
                                    ? 'movie is'
                                    : 'movies are'}{' '}
                                  already scheduled on your calendar.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setShowAlreadyScheduled(true)}
                                  className="font-bold text-blue-700 underline-offset-2 hover:underline"
                                >
                                  Show Already Scheduled
                                </button>
                              </>
                            ) : (
                              <p>
                                No US movies matched “{debouncedTmdbQuery}”.
                              </p>
                            )}
                          </div>
                        ) : (
                          visibleTmdbResults.map((movie) => {
                            const alreadyInDay = scheduledDayKeys.has(
                              movie.itemKey
                            );
                            const scheduledOnDate =
                              getScheduledDateForMovie(movie);
                            const thumb = getPosterUrl(
                              movie.posterPath,
                              'w342'
                            );

                            return (
                              <div
                                key={movie.itemKey}
                                className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-100 transition-colors"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded border border-slate-500 bg-slate-200">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={movie.title}
                                        className="h-full w-full object-cover"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center text-slate-700">
                                        <Film className="h-3.5 w-3.5" />
                                      </div>
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="truncate text-xs sm:text-sm font-bold text-black">
                                        {movie.title}
                                      </p>
                                      {scheduledOnDate &&
                                        scheduledOnDate !== dateKey && (
                                          <span className="shrink-0 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                            Scheduled{' '}
                                            {formatShortCalendarDate(
                                              scheduledOnDate
                                            )}
                                          </span>
                                        )}
                                    </div>
                                    <p className="truncate text-[11px] font-medium text-slate-700">
                                      {formatUSDate(movie.usReleaseDate)}
                                      {movie.mpaRating
                                        ? ` · ${movie.mpaRating}`
                                        : ''}
                                      {(() => {
                                        const rt = formatRuntime(
                                          movie.runtime ??
                                            getCachedMovieRuntime(movie.id) ??
                                            null
                                        );
                                        return rt ? ` · ${rt}` : '';
                                      })()}
                                      {movie.voteAverage > 0
                                        ? ` · ★ ${movie.voteAverage.toFixed(1)}`
                                        : ''}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleAssignMovie(movie)}
                                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                                    alreadyInDay
                                      ? 'border border-emerald-800 bg-emerald-700 text-white'
                                      : 'border border-blue-800 bg-blue-700 text-white hover:bg-blue-800'
                                  }`}
                                >
                                  {alreadyInDay ? (
                                    <>
                                      <Check
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>In Lineup</span>
                                    </>
                                  ) : (
                                    <>
                                      <Plus
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>Slot {activeSlotIdx + 1}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-500 bg-slate-100 px-5 py-3">
          <span className="text-xs font-medium text-slate-700">
            Changes save immediately and sync to Google Sheets
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg border border-slate-900 bg-slate-900 px-4 text-xs font-bold text-white transition-colors hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
