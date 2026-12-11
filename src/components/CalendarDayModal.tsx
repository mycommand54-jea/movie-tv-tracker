import { useEffect, useMemo, useState } from 'react';
import {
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
import { getPosterUrl } from '../config/tmdb';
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
  ScheduledDayPlan,
  ScheduledMovieSlot,
  TvmazeShow,
  WatchlistFolder,
} from '../types/movie';
import {
  buildFolderRuntimeMap,
  calculateDayTotalRuntime,
  computeNextEpisodeForShowInDay,
  formatBearsGameLabel,
  formatLongCalendarDate,
  formatTotalMarathonRuntime,
  getBearsGamesForDate,
  getRecommendedFolderIdForDate,
  getShowAirDayMatchScore,
  getSpecialBadgesForDate,
  isCalendarMovieDay,
  pickAutoFillMoviesForDate,
  resolveDayShows,
  resolveSlotRuntime,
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
  onSwitchDayToMovies: (dateKey: string) => void;
  onSwitchDayToShows: (dateKey: string) => void;
  onAutoFillDay: (
    dateKey: string,
    picks: Array<{ movie: EnrichedMovie; sourceFolderId?: string }>
  ) => number;
  onMarkSlotWatched: (dateKey: string, slotIndex: number) => void;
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
};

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
  onSwitchDayToMovies,
  onSwitchDayToShows,
  onAutoFillDay,
  onMarkSlotWatched,
  onAddBearsGame,
  onUpdateBearsGame,
  onDeleteBearsGame,
  onSelectMovie,
  onNotify,
}: CalendarDayModalProps) {
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [activeShowSlotIdx, setActiveShowSlotIdx] = useState<number>(0);
  const [pickerTab, setPickerTab] = useState<'folders' | 'tmdb'>('folders');
  const [selectedFolderFilter, setSelectedFolderFilter] =
    useState<string>('want');
  const [folderQuery, setFolderQuery] = useState('');
  const [showQuery, setShowQuery] = useState('');
  const [showFolderFilter, setShowFolderFilter] = useState<string>('all');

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

  const isMovieDay = useMemo(
    () => isCalendarMovieDay(badges, plan),
    [badges, plan]
  );

  const isRegularWeekday = badges.length === 0;

  const showSlots = useMemo(
    () => (dateKey ? resolveDayShows(plan, activeShows) : [null, null, null]),
    [dateKey, plan, activeShows]
  );

  const scheduledShowCount = showSlots.filter(Boolean).length;
  const watchedShowCount = showSlots.filter((s) => Boolean(s?.watched)).length;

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
    const currentSlots = [
      plan?.slots[0] ?? null,
      plan?.slots[1] ?? null,
      plan?.slots[2] ?? null,
    ];
    const firstEmpty = currentSlots.findIndex((s) => !s);
    setActiveSlotIdx(firstEmpty === -1 ? 0 : firstEmpty);

    const currentShowSlots = [
      plan?.showSlots?.[0] ?? null,
      plan?.showSlots?.[1] ?? null,
      plan?.showSlots?.[2] ?? null,
    ];
    const firstEmptyShow = currentShowSlots.findIndex((s) => !s);
    setActiveShowSlotIdx(firstEmptyShow === -1 ? 0 : firstEmptyShow);

    setPickerTab('folders');
    setFolderQuery('');
    setShowQuery('');
    setShowFolderFilter('all');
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
      filters: EMPTY_FILTERS,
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
  }, [dateKey, pickerTab, debouncedTmdbQuery, providers]);

  const scheduledDayKeys = useMemo(() => {
    const set = new Set<string>();
    for (const s of slots) {
      if (s) set.add(s.itemKey);
    }
    return set;
  }, [slots]);

  const scheduledCount = slots.filter(Boolean).length;
  const watchedCount = slots.filter(
    (s) => s && (s.watched || watchedKeys.has(s.itemKey))
  ).length;

  const folderRuntimeByKey = useMemo(
    () => buildFolderRuntimeMap(folders),
    [folders]
  );

  const totalMarathonMinutes = useMemo(
    () => calculateDayTotalRuntime(slots, folderRuntimeByKey),
    [slots, folderRuntimeByKey]
  );

  const formattedTotalRuntime = formatTotalMarathonRuntime(totalMarathonMinutes);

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
    if (!q) return list;
    return list.filter(
      (c) =>
        c.movie.title.toLowerCase().includes(q) ||
        c.holiday.toLowerCase().includes(q) ||
        c.folderName.toLowerCase().includes(q)
    );
  }, [folders, selectedFolderFilter, folderQuery, recommendation.holidayTag]);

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

  function handleAssignShow(show: TvmazeShow) {
    if (!dateKey) return;
    onSetShowSlot(dateKey, activeShowSlotIdx, show);

    // Advance selection automatically to the next open show slot for fast 1-2-3 entry
    const simulated = [...showSlots];
    const nextEp = computeNextEpisodeForShowInDay(
      show,
      simulated,
      activeShowSlotIdx
    );
    simulated[activeShowSlotIdx] = {
      slotId: `${dateKey}-slot${activeShowSlotIdx}-pending`,
      showId: show.id,
      name: show.name,
      imageMedium: show.imageMedium,
      network: show.network,
      status: show.status,
      season: nextEp.season,
      episode: nextEp.episode,
      rating: show.rating,
      watched: false,
    };
    const nextOpen = simulated.findIndex((s) => !s);
    if (nextOpen !== -1) {
      setActiveShowSlotIdx(nextOpen);
    }
  }

  function handleAssignMovie(movie: EnrichedMovie, sourceFolderId?: string) {
    if (!dateKey) return;
    onSetSlot(dateKey, activeSlotIdx, movie, sourceFolderId);

    // Advance selection automatically to the next open slot for fast 3-movie queueing
    const simulated = [...slots];
    simulated[activeSlotIdx] = {
      movieId: movie.id,
      itemKey: movie.itemKey,
      title: movie.title,
      posterPath: movie.posterPath,
      usReleaseDate: movie.usReleaseDate,
      mpaRating: movie.mpaRating,
      voteAverage: movie.voteAverage,
      runtime: movie.runtime ?? getCachedMovieRuntime(movie.id) ?? null,
      watched: watchedKeys.has(movie.itemKey),
    };
    const nextOpen = simulated.findIndex((s) => !s);
    if (nextOpen !== -1) {
      setActiveSlotIdx(nextOpen);
    }
  }

  function handleAutoFill() {
    if (!dateKey) return;
    const emptyCount = slots.filter((s) => !s).length;
    if (emptyCount === 0) {
      onNotify('All 3 movie slots are already filled for this date');
      return;
    }

    const picks = pickAutoFillMoviesForDate({
      dateKey,
      folders,
      scheduledDates,
      birthdays,
      alreadyInDayKeys: scheduledDayKeys,
      neededCount: emptyCount,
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
    setIsBearsFormOpen(true);
  }

  function handleOpenEditBearsGame(game: BearsGame) {
    setEditingBearsGameId(game.id);
    setBearsDate(game.date);
    setBearsOpponent(game.opponent);
    setBearsLocation(game.location);
    setBearsKickoff(game.kickoffTime);
    setIsBearsFormOpen(true);
  }

  function handleCancelBearsForm() {
    setIsBearsFormOpen(false);
    setEditingBearsGameId(null);
    setBearsDate(dateKey ?? '');
    setBearsOpponent('');
    setBearsLocation('home');
    setBearsKickoff('12:00 PM');
  }

  function handleSaveBearsGame(e: React.FormEvent) {
    e.preventDefault();
    const trimmedOpp = bearsOpponent.trim();
    const trimmedDate = bearsDate.trim();
    if (!trimmedOpp || !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) return;
    const safeKickoff = bearsKickoff.trim() || 'TBD';

    if (editingBearsGameId) {
      onUpdateBearsGame(editingBearsGameId, {
        date: trimmedDate,
        opponent: trimmedOpp,
        location: bearsLocation,
        kickoffTime: safeKickoff,
      });
    } else {
      onAddBearsGame(trimmedDate, trimmedOpp, bearsLocation, safeKickoff);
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
              {isMovieDay ? (
                <>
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
                  {badges.length === 0 && (
                    <span className="inline-flex items-center gap-1 rounded border border-blue-800 bg-blue-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                      <Film className="h-3 w-3" aria-hidden="true" />
                      <span>Custom Movie Marathon</span>
                    </span>
                  )}
                  <span className="font-mono font-bold tabular-nums text-black">
                    {scheduledCount}/3 Scheduled
                  </span>
                  {watchedCount > 0 && (
                    <>
                      <span className="text-slate-500">·</span>
                      <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                        {watchedCount}/3 Watched
                      </span>
                    </>
                  )}
                  {formattedTotalRuntime && (
                    <>
                      <span className="text-slate-500">·</span>
                      <span className="inline-flex items-center gap-1 rounded border border-slate-500 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-black">
                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          Total Marathon Runtime: {formattedTotalRuntime}
                        </span>
                      </span>
                    </>
                  )}
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 rounded border border-slate-900 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                    <Tv className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>TV Show Day</span>
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono font-bold tabular-nums text-black">
                    {scheduledShowCount}/3 Scheduled
                  </span>
                  {watchedShowCount > 0 && (
                    <>
                      <span className="text-slate-500">·</span>
                      <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                        {watchedShowCount}/3 Watched
                      </span>
                    </>
                  )}
                </>
              )}
              {dayBearsGames.map((game) => (
                <span
                  key={game.id}
                  className="inline-flex items-center gap-1 rounded border-l-4 border-[#C83803] bg-[#0B162A] px-2 py-0.5 text-[11px] font-bold text-white"
                >
                  <span aria-hidden="true">🏈</span>
                  <span>{formatBearsGameLabel(game)}</span>
                </span>
              ))}
            </div>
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
          {/* Weekday Day Type Toggle (TV Shows vs 3-Movie Marathon) */}
          {isRegularWeekday && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-500 bg-slate-100 px-3.5 py-2.5">
              <div className="inline-flex items-center rounded-lg border border-slate-500 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    if (isMovieDay) {
                      onSwitchDayToShows(dateKey);
                      setActiveShowSlotIdx(0);
                      onNotify('Switched this date to TV Show Day');
                    }
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                    !isMovieDay
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-800 hover:text-black'
                  }`}
                >
                  <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>TV Shows (3)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isMovieDay) {
                      onSwitchDayToMovies(dateKey);
                      setActiveSlotIdx(0);
                      onNotify('Switched this date to a 3-Movie Marathon');
                    }
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                    isMovieDay
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-800 hover:text-black'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Movies (3)</span>
                </button>
              </div>
              <span className="text-xs font-medium text-slate-700">
                {!isMovieDay
                  ? 'Regular weekday · pick up to 3 TV shows or switch to movies'
                  : 'Overridden to 3-Movie Marathon · switch back anytime'}
              </span>
            </div>
          )}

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
                {dayBearsGames.map((game) => (
                  <div
                    key={game.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-l-4 border-[#C83803] bg-[#0B162A] px-3 py-2 text-white"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span aria-hidden="true">🏈</span>
                      <span className="truncate text-xs sm:text-sm font-bold">
                        {formatBearsGameLabel(game)}
                      </span>
                      <span className="rounded bg-[#C83803] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        {game.location === 'home' ? 'Home' : 'Away'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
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
                ))}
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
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
              </form>
            )}
          </div>

          {!isMovieDay ? (
            /* ================= TV SHOW DAY MODE ================= */
            <>
              {/* Quick Actions Bar for TV Shows */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <p className="text-xs font-medium text-slate-700">
                  Manually pick up to 3 TV shows from your active TVmaze list.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {scheduledShowCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearDay(dateKey);
                        setActiveShowSlotIdx(0);
                        onNotify('Cleared all TV show slots for this day');
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-500 bg-white px-3 text-xs font-bold text-black transition-colors hover:border-rose-800 hover:bg-rose-700 hover:text-white whitespace-nowrap shrink-0 touch-manipulation"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear Day</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 3 Scheduled TV Show Slot Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[0, 1, 2].map((idx) => {
                  const slot = showSlots[idx] ?? null;
                  const isSelected = activeShowSlotIdx === idx;
                  const liveShow = slot ? liveShowById.get(slot.showId) : undefined;
                  const airScore =
                    liveShow && dateKey
                      ? getShowAirDayMatchScore(liveShow, dateKey)
                      : 0;

                  if (!slot) {
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveShowSlotIdx(idx)}
                        className={`flex min-h-[136px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition-colors touch-manipulation ${
                          isSelected
                            ? 'border-blue-700 bg-blue-50 text-blue-900'
                            : 'border-slate-500 bg-slate-50 text-slate-700 hover:border-black hover:bg-slate-100 hover:text-black'
                        }`}
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-500 bg-white text-black">
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wider">
                            Show {idx + 1}
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium">
                            {isSelected
                              ? 'Pick a TV show below'
                              : 'Click to fill slot'}
                          </p>
                        </div>
                      </button>
                    );
                  }

                  const isSlotWatched = Boolean(slot.watched);

                  return (
                    <div
                      key={slot.slotId || `show-slot-${idx}`}
                      onClick={() => setActiveShowSlotIdx(idx)}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-2 border-blue-700 bg-white ring-1 ring-blue-700/20'
                          : isSlotWatched
                            ? 'border-emerald-700 bg-emerald-100'
                            : 'border-slate-500 bg-slate-100 hover:bg-slate-200/70'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start gap-2.5">
                          <div className="h-20 w-[54px] shrink-0 overflow-hidden rounded-lg border border-slate-500 bg-slate-200">
                            {slot.imageMedium ? (
                              <img
                                src={slot.imageMedium}
                                alt={slot.name}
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
                              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-700">
                                Show {idx + 1}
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
                                    onClearShowSlot(dateKey, idx);
                                    setActiveShowSlotIdx(idx);
                                  }}
                                  aria-label={`Remove ${slot.name} from Show ${idx + 1}`}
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
                              className={`mt-0.5 truncate text-xs sm:text-[13px] font-bold ${
                                isSlotWatched
                                  ? 'text-emerald-950 line-through'
                                  : 'text-black'
                              }`}
                              title={slot.name}
                            >
                              {slot.name}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                              {slot.network && (
                                <span className="rounded border border-slate-500 bg-white px-1.5 py-0.5 text-[10px] font-bold text-black truncate max-w-[120px]">
                                  {slot.network}
                                </span>
                              )}
                              {slot.rating !== null && (
                                <span className="inline-flex items-center gap-0.5 font-mono font-bold tabular-nums text-amber-800">
                                  <Star
                                    className="h-3 w-3 fill-amber-500 text-amber-700"
                                    aria-hidden="true"
                                  />
                                  {slot.rating.toFixed(1)}
                                </span>
                              )}
                            </div>

                            {slot.status && (
                              <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-700">
                                {slot.status}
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
                              aria-label={`Season for Show ${idx + 1}: ${slot.name}`}
                              value={slot.season ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                if (raw === '') {
                                  onUpdateShowSlotEpisode(dateKey, idx, {
                                    season: null,
                                  });
                                  return;
                                }
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 1) {
                                  onUpdateShowSlotEpisode(dateKey, idx, {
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
                              aria-label={`Episode for Show ${idx + 1}: ${slot.name}`}
                              value={slot.episode ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                if (raw === '') {
                                  onUpdateShowSlotEpisode(dateKey, idx, {
                                    episode: null,
                                  });
                                  return;
                                }
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 1) {
                                  onUpdateShowSlotEpisode(dateKey, idx, {
                                    episode: Math.trunc(parsed),
                                  });
                                }
                              }}
                              className="h-7 w-12 rounded-md border border-slate-500 bg-slate-50 px-1.5 text-center font-mono text-xs font-bold tabular-nums text-black focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                            />
                          </label>
                        </div>
                      </div>

                      {/* One-Click Mark Watched Toggle Button */}
                      <div className="pt-1.5 border-t border-slate-400">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            onToggleShowSlotWatched(dateKey, idx);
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
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* TVmaze Show Picker with Folder Filters */}
              <div className="rounded-xl border border-slate-500 bg-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-500 bg-slate-900 px-3.5 py-2.5 rounded-t-xl">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {showFolderFilterOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setShowFolderFilter(opt.id)}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                          showFolderFilter === opt.id
                            ? 'border-blue-500 bg-blue-700 text-white'
                            : 'border-slate-600 bg-slate-800 text-white hover:bg-slate-700'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            showFolderFilter === opt.id
                              ? 'text-blue-100'
                              : 'text-slate-300'
                          }`}
                        >
                          ({opt.count})
                        </span>
                      </button>
                    ))}
                  </div>

                  <span className="text-xs font-medium text-slate-200 shrink-0">
                    Adding to{' '}
                    <strong className="font-mono text-white">
                      Show {activeShowSlotIdx + 1}
                    </strong>
                  </span>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="relative">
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
                          activeShowSlotIdx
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
                              title={`Add ${show.name} S${nextEp.season} E${nextEp.episode} to Show ${activeShowSlotIdx + 1}`}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-900 bg-slate-900 px-2.5 text-xs font-bold text-white transition-colors hover:border-blue-800 hover:bg-blue-700 whitespace-nowrap touch-manipulation"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {countInDay > 0
                                  ? `S${nextEp.season} E${nextEp.episode}`
                                  : `Show ${activeShowSlotIdx + 1}`}
                              </span>
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* ================= 3-MOVIE MARATHON MODE ================= */
            <>
              {/* Quick Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <p className="text-xs font-medium text-slate-700">
                  Recommended pool:{' '}
                  <span className="font-bold text-black">
                    {recommendation.reason}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAutoFill}
                    disabled={scheduledCount >= 3}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-800 bg-blue-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap shrink-0 touch-manipulation"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {scheduledCount === 0
                        ? 'Auto-Fill 3 Movies'
                        : `Auto-Fill ${3 - scheduledCount} Open`}
                    </span>
                  </button>

                  {scheduledCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearDay(dateKey);
                        setActiveSlotIdx(0);
                        onNotify('Cleared all movie slots for this day');
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-500 bg-white px-3 text-xs font-bold text-black transition-colors hover:border-rose-800 hover:bg-rose-700 hover:text-white whitespace-nowrap shrink-0 touch-manipulation"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear Day</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 3 Movie Marathon Slots */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {slots.map((slot, idx) => {
                  const isSelectedSlot = activeSlotIdx === idx;
                  const isSlotWatched = Boolean(
                    slot && (slot.watched || watchedKeys.has(slot.itemKey))
                  );
                  const posterUrl = slot
                    ? getPosterUrl(slot.posterPath, 'w342')
                    : null;

                  if (!slot) {
                    return (
                      <button
                        key={idx}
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
                            Movie {idx + 1}
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium">
                            {isSelectedSlot
                              ? 'Pick a movie below'
                              : 'Click to fill slot'}
                          </p>
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={idx}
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
                            onSelectMovie(resolveMovieFromSlot(slot, folders));
                          }}
                          title={`View details for ${slot.title}`}
                          className="relative h-20 w-[54px] shrink-0 overflow-hidden rounded-lg border border-slate-500 bg-slate-200"
                        >
                          {posterUrl ? (
                            <img
                              src={posterUrl}
                              alt={slot.title}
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
                            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-700">
                              Movie {idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                onClearSlot(dateKey, idx);
                                setActiveSlotIdx(idx);
                              }}
                              aria-label={`Remove ${slot.title} from Movie ${idx + 1}`}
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
                                resolveMovieFromSlot(slot, folders)
                              );
                            }}
                            className={`mt-0.5 block w-full truncate text-left text-xs sm:text-[13px] font-bold hover:text-blue-700 ${
                              isSlotWatched
                                ? 'text-emerald-950 line-through'
                                : 'text-black'
                            }`}
                            title={slot.title}
                          >
                            {slot.title}
                          </button>

                          {(() => {
                            const slotRuntime = resolveSlotRuntime(
                              slot,
                              folderRuntimeByKey
                            );
                            const formattedSlotRuntime =
                              slotRuntime > 0
                                ? formatRuntime(slotRuntime)
                                : null;
                            return (
                              <>
                                <p className="mt-1 text-[11px] font-medium text-slate-700 truncate">
                                  {formatUSDate(slot.usReleaseDate)}
                                  {slot.mpaRating ? ` · ${slot.mpaRating}` : ''}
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
                                  {slot.voteAverage > 0 && (
                                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-amber-800">
                                      <Star
                                        className="h-3 w-3 fill-amber-500 text-amber-700"
                                        aria-hidden="true"
                                      />
                                      {slot.voteAverage.toFixed(1)}
                                    </span>
                                  )}
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </div>

                      {/* One-click Mark Watched Button */}
                      <div className="pt-1.5 border-t border-slate-400">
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
                              onMarkSlotWatched(dateKey, idx);
                            }}
                            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-white text-xs font-bold text-emerald-900 transition-colors hover:bg-emerald-700 hover:text-white whitespace-nowrap touch-manipulation"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Mark Watched</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Movie Picker Section */}
              <div className="rounded-xl border border-slate-500 bg-slate-100">
                {/* Picker Tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-500 bg-slate-900 px-3.5 py-2.5 rounded-t-xl">
                  <div className="inline-flex rounded-lg border border-slate-600 bg-slate-800 p-0.5">
                    <button
                      type="button"
                      onClick={() => setPickerTab('folders')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                        pickerTab === 'folders'
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      <FolderHeart className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>My Folders</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerTab('tmdb')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                        pickerTab === 'tmdb'
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Search TMDB (US)</span>
                    </button>
                  </div>

                  <span className="text-xs font-medium text-slate-200">
                    Assigning to{' '}
                    <strong className="font-mono text-white">
                      Movie {activeSlotIdx + 1}
                    </strong>
                  </span>
                </div>

                {pickerTab === 'folders' ? (
                  <div className="p-3.5 space-y-3">
                    {/* Folder Filter Selector + Quick Search */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="flex flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        <button
                          type="button"
                          onClick={() => setSelectedFolderFilter('all')}
                          className={`h-8 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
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
                              onClick={() => setSelectedFolderFilter(folder.id)}
                              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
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

                      <div className="relative sm:w-52 shrink-0">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-700"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={folderQuery}
                          onChange={(e) => setFolderQuery(e.target.value)}
                          placeholder="Filter folder movies..."
                          className="h-8 w-full rounded-lg border border-slate-500 bg-white pl-8 pr-2.5 text-xs font-medium text-black placeholder:text-slate-500 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        />
                      </div>
                    </div>

                    {/* Folder Candidates List */}
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-400 rounded-lg border border-slate-500 bg-white">
                      {folderCandidates.length === 0 ? (
                        <div className="px-4 py-8 text-center text-xs font-medium text-slate-700">
                          No movies found in this folder filter. Try{' '}
                          <button
                            type="button"
                            onClick={() => setPickerTab('tmdb')}
                            className="font-bold text-blue-700 underline-offset-2 hover:underline"
                          >
                            searching TMDB
                          </button>{' '}
                          to schedule any US movie.
                        </div>
                      ) : (
                        folderCandidates.slice(0, 80).map((cand) => {
                          const alreadyInDay = scheduledDayKeys.has(
                            cand.movie.itemKey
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
                                  <p className="truncate text-xs sm:text-sm font-bold text-black">
                                    {cand.movie.title}
                                  </p>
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
                                    : 'border border-slate-900 bg-slate-900 text-white hover:border-blue-800 hover:bg-blue-700'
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
                                    <span>Movie {activeSlotIdx + 1}</span>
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
                          TMDB catalog and drop it directly into Movie{' '}
                          {activeSlotIdx + 1}.
                        </div>
                      ) : tmdbResults.length === 0 ? (
                        <div className="px-4 py-8 text-center text-xs font-medium text-slate-700">
                          No US movies matched “{debouncedTmdbQuery}”.
                        </div>
                      ) : (
                        tmdbResults.map((movie) => {
                          const alreadyInDay = scheduledDayKeys.has(
                            movie.itemKey
                          );
                          const thumb = getPosterUrl(movie.posterPath, 'w342');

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
                                  <p className="truncate text-xs sm:text-sm font-bold text-black">
                                    {movie.title}
                                  </p>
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
                                    : 'border border-slate-900 bg-slate-900 text-white hover:border-blue-800 hover:bg-blue-700'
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
                                    <span>Movie {activeSlotIdx + 1}</span>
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
              </div>
            </>
          )}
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
