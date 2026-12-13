import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Film,
  FolderInput,
  Pencil,
  Pin,
  Star,
  Trash2,
} from 'lucide-react';
import {
  FOLDER_ACCENTS,
  getBackdropUrl,
  getPosterUrl,
  matchesRuntimeFilter,
} from '../config/tmdb';
import {
  extractMonthMM,
  fetchMovieCollectionRefsBatch,
  fetchMovieRuntimesBatch,
  getCachedMovieRuntime,
} from '../services/tmdb';
import type {
  AppSectionId,
  CuratedStreamingProvider,
  EnrichedMovie,
  FilterState,
  FolderAccent,
  Genre,
  MovieCollectionRef,
  SortDirection,
  SortField,
  ViewMode,
  WatchlistFolder,
} from '../types/movie';
import {
  buildFolderGroupedGridItems,
  matchFallbackFranchisePrefix,
  type FolderGroupedGridItem,
  type FranchiseGroupCardItem,
} from '../utils/franchiseGrouping';
import { FilterToolbar } from './FilterToolbar';
import { FolderFranchiseCard } from './FolderFranchiseCard';
import { MovieCard } from './MovieCard';
import {
  MovieTableView,
  type TableRowFolderMeta,
} from './MovieTableView';
import { WatchedStatsBanner } from './WatchedStatsBanner';

interface FoldersViewProps {
  activeFolder: WatchlistFolder;
  allFolders: WatchlistFolder[];
  genres: Genre[];
  providers: CuratedStreamingProvider[];
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  getFoldersForItem: (itemKey: string) => WatchlistFolder[];
  getIsPinnedAnywhere: (itemKey: string) => boolean;
  onRenameFolder: (
    folderId: string,
    newName: string,
    accent: FolderAccent
  ) => void;
  onDeleteFolder: (folderId: string) => void;
  onTogglePin: (folderId: string, itemKey: string) => void;
  onMoveToTop: (folderId: string, itemKey: string) => void;
  onMoveStep: (
    folderId: string,
    itemKey: string,
    direction: 'up' | 'down'
  ) => void;
  onReorderDrag: (
    folderId: string,
    sourceKey: string,
    targetKey: string
  ) => void;
  onTogglePinGroup: (folderId: string, itemKeys: string[]) => void;
  onMoveGroupToTop: (folderId: string, itemKeys: string[]) => void;
  onReorderBlocks: (folderId: string, orderedBlockKeys: string[][]) => void;
  onHydrateCollectionRefs: (
    folderId: string,
    refsMap: Map<number, MovieCollectionRef | null>
  ) => void;
  onQuickMoveFromFolder: (
    movie: EnrichedMovie,
    targetFolderId: string,
    sourceFolderId: string
  ) => void;
  onDeleteItem: (itemKey: string) => void;
  onBulkMove: (
    sourceFolderId: string,
    itemKeys: string[],
    targetFolderId: string
  ) => void;
  onBulkDelete: (itemKeys: string[], label?: string) => void;
  onExportCsv: (folder: WatchlistFolder) => void;
  onSelectMovie: (movie: EnrichedMovie) => void;
  onNavigateDiscovery: (
    section: Exclude<AppSectionId, 'folders' | 'kellys_shows'>
  ) => void;
}

const INITIAL_FOLDER_FILTERS: FilterState = {
  genreId: null,
  providerId: null,
  contentRating: null,
  year: null,
  month: null,
  holidayTag: null,
  runtimeFilter: null,
};

export function FoldersView({
  activeFolder,
  allFolders,
  genres,
  providers,
  viewMode,
  onViewModeChange,
  getFoldersForItem,
  getIsPinnedAnywhere,
  onRenameFolder,
  onDeleteFolder,
  onTogglePin,
  onMoveToTop,
  onMoveStep,
  onReorderDrag,
  onTogglePinGroup,
  onMoveGroupToTop,
  onReorderBlocks,
  onHydrateCollectionRefs,
  onQuickMoveFromFolder,
  onDeleteItem,
  onBulkMove,
  onBulkDelete,
  onExportCsv,
  onSelectMovie,
  onNavigateDiscovery,
}: FoldersViewProps) {
  const [searchValue, setSearchValue] = useState('');
  const [filters, setFilters] = useState<FilterState>(INITIAL_FOLDER_FILTERS);
  const [sortField, setSortField] = useState<SortField>('custom');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Bulk selection state
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  // Custom folder inline rename / delete confirmation
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renameAccent, setRenameAccent] = useState<FolderAccent>('cyan');
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState(false);

  // Drag-and-Drop tracking state (itemKey for standard folders, blockId for 15th grouped grid)
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  // "15th" folder franchise grouping & expanded sub-view state
  const [resolvedCollectionRefs, setResolvedCollectionRefs] = useState<
    Map<number, MovieCollectionRef | null>
  >(() => new Map());
  const [openedSeriesBlockId, setOpenedSeriesBlockId] = useState<string | null>(
    null
  );
  const [runtimeHydrationTick, setRuntimeHydrationTick] = useState(0);

  const is15thFolder =
    activeFolder.id === '15th' ||
    activeFolder.name.trim().toLowerCase() === '15th';

  const isHolidaysFolder =
    activeFolder.id === 'holidays' ||
    activeFolder.name.toLowerCase() === 'holidays';

  const isWatchedFolder =
    activeFolder.id === 'watched' ||
    activeFolder.name.trim().toLowerCase() === 'watched';

  // Reset selection, inline editing, and opened series whenever user switches folder tabs
  useEffect(() => {
    setSelectedKeys(new Set());
    setIsRenaming(false);
    setConfirmDeleteFolder(false);
    setOpenedSeriesBlockId(null);
    setDraggedKey(null);
    setDragOverKey(null);
    setFilters((prev) => ({ ...prev, holidayTag: null }));
  }, [activeFolder.id]);

  // Automatically resolve TMDB `belongs_to_collection` metadata for any saved movies
  // in the "15th" folder (e.g. movies synced from Google Sheets or saved earlier)
  useEffect(() => {
    if (!is15thFolder || activeFolder.items.length === 0) return;

    const missingIds = activeFolder.items
      .filter((entry) => !entry.item.belongsToCollection)
      .map((entry) => entry.item.id);

    if (missingIds.length === 0) return;

    const controller = new AbortController();
    fetchMovieCollectionRefsBatch(missingIds, controller.signal)
      .then((refsMap) => {
        if (controller.signal.aborted) return;
        setResolvedCollectionRefs((prev) => {
          const next = new Map(prev);
          refsMap.forEach((val, key) => next.set(key, val));
          return next;
        });
        onHydrateCollectionRefs(activeFolder.id, refsMap);
      })
      .catch(() => {
        // Fallback prefix grouping continues working seamlessly
      });

    return () => controller.abort();
  }, [is15thFolder, activeFolder.id, activeFolder.items, onHydrateCollectionRefs]);

  // Hydrate missing movie runtimes from TMDB when viewing Watched stats or filtering by movie length
  useEffect(() => {
    if (!isWatchedFolder && !filters.runtimeFilter) return;
    const missingIds = activeFolder.items
      .filter((entry) => {
        const directRt = entry.item.runtime;
        if (typeof directRt === 'number' && directRt > 0) return false;
        return getCachedMovieRuntime(entry.item.id) === undefined;
      })
      .map((entry) => entry.item.id);

    if (missingIds.length === 0) return;

    const controller = new AbortController();
    fetchMovieRuntimesBatch(missingIds, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          setRuntimeHydrationTick((t) => t + 1);
        }
      })
      .catch(() => {
        // Ignore transient runtime hydration failures
      });

    return () => controller.abort();
  }, [isWatchedFolder, filters.runtimeFilter, activeFolder.items]);

  // Prune any selected keys that are no longer in the folder
  useEffect(() => {
    const validSet = new Set(activeFolder.items.map((e) => e.itemKey));
    setSelectedKeys((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((k) => {
        if (validSet.has(k)) {
          next.add(k);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [activeFolder.items]);

  const pinnedItems = useMemo(
    () => activeFolder.items.filter((e) => e.pinned),
    [activeFolder.items]
  );
  const unpinnedItems = useMemo(
    () => activeFolder.items.filter((e) => !e.pinned),
    [activeFolder.items]
  );

  // Populate year dropdown dynamically from items in this folder + recent years
  const yearOptions = useMemo(() => {
    const yrs = new Set<string>();
    for (const entry of activeFolder.items) {
      if (/^\d{4}$/.test(entry.item.usReleaseYear)) {
        yrs.add(entry.item.usReleaseYear);
      }
    }
    if (yrs.size === 0) {
      const current = new Date().getFullYear();
      for (let y = current + 1; y >= current - 30; y--) {
        yrs.add(String(y));
      }
    }
    return Array.from(yrs).sort((a, b) => Number(b) - Number(a));
  }, [activeFolder.items]);

  const filteredEntries = useMemo(() => {
    const q = searchValue.trim().toLowerCase();

    const matched = activeFolder.items.filter((entry) => {
      const { item, holiday } = entry;
      if (q) {
        const titleMatch = item.title.toLowerCase().includes(q);
        const holidayMatch = (holiday || '').toLowerCase().includes(q);
        const genreMatch = (item.genres ?? []).some((g) =>
          g.name.toLowerCase().includes(q)
        );
        const colRef =
          item.belongsToCollection ??
          resolvedCollectionRefs.get(item.id) ??
          null;
        const collectionMatch = (colRef?.name || '').toLowerCase().includes(q);
        const prefixMatch = (
          matchFallbackFranchisePrefix(item.title)?.name || ''
        )
          .toLowerCase()
          .includes(q);
        if (
          !titleMatch &&
          !holidayMatch &&
          !genreMatch &&
          !collectionMatch &&
          !prefixMatch
        ) {
          return false;
        }
      }

      if (
        filters.genreId !== null &&
        !item.genreIds.includes(filters.genreId) &&
        !(item.genres ?? []).some((g) => g.id === filters.genreId)
      ) {
        return false;
      }

      if (
        filters.contentRating !== null &&
        item.mpaRating !== filters.contentRating
      ) {
        return false;
      }

      if (filters.year !== null && item.usReleaseYear !== filters.year) {
        return false;
      }

      if (filters.month !== null) {
        const releaseMonth = extractMonthMM(item.usReleaseDate);
        const watchedMonth = isWatchedFolder
          ? extractMonthMM(entry.watchedDate)
          : null;
        if (releaseMonth !== filters.month && watchedMonth !== filters.month) {
          return false;
        }
      }

      if (filters.holidayTag !== null) {
        if ((holiday || '').toLowerCase() !== filters.holidayTag.toLowerCase()) {
          return false;
        }
      }

      if (filters.runtimeFilter) {
        const resolvedRuntime =
          typeof item.runtime === 'number' && item.runtime > 0
            ? item.runtime
            : getCachedMovieRuntime(item.id) ?? null;
        if (!matchesRuntimeFilter(resolvedRuntime, filters.runtimeFilter)) {
          return false;
        }
      }

      if (filters.providerId !== null) {
        const selectedProvider = providers.find(
          (p) => p.id === filters.providerId
        );
        const validIds = new Set<number>(
          selectedProvider
            ? [selectedProvider.id, ...selectedProvider.aliasIds]
            : [filters.providerId]
        );
        const isStreaming = item.watchProviders.stream.some((wp) =>
          validIds.has(wp.provider_id)
        );
        if (!isStreaming) return false;
      }

      return true;
    });

    if (sortField === 'custom') {
      const pinned = matched
        .filter((e) => e.pinned)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const unpinned = matched
        .filter((e) => !e.pinned)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      return [...pinned, ...unpinned];
    }

    const dirMultiplier = sortDirection === 'asc' ? 1 : -1;

    return [...matched].sort((a, b) => {
      // Pinned items remain anchored above unpinned items
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;

      if (sortField === 'rating') {
        return (a.item.voteAverage - b.item.voteAverage) * dirMultiplier;
      }
      if (sortField === 'release_date') {
        const aDate = a.item.usReleaseDate || '0000-00-00';
        const bDate = b.item.usReleaseDate || '0000-00-00';
        return aDate.localeCompare(bDate) * dirMultiplier;
      }
      if (sortField === 'popularity') {
        const aPop = a.item.popularity ?? a.item.voteCount ?? 0;
        const bPop = b.item.popularity ?? b.item.voteCount ?? 0;
        return (aPop - bPop) * dirMultiplier;
      }
      // recent (addedAt)
      return a.addedAt.localeCompare(b.addedAt) * dirMultiplier;
    });
  }, [
    activeFolder.items,
    isWatchedFolder,
    searchValue,
    filters,
    providers,
    sortField,
    sortDirection,
    resolvedCollectionRefs,
    runtimeHydrationTick,
  ]);

  // Grouped grid items (Franchise Cards + Standalone Movie Cards) for the "15th" folder
  const all15thGroupedItems = useMemo<FolderGroupedGridItem[]>(() => {
    if (!is15thFolder) return [];
    return buildFolderGroupedGridItems(
      activeFolder.items,
      resolvedCollectionRefs,
      'custom',
      'desc'
    );
  }, [is15thFolder, activeFolder.items, resolvedCollectionRefs]);

  const filtered15thGroupedItems = useMemo<FolderGroupedGridItem[]>(() => {
    if (!is15thFolder) return [];
    return buildFolderGroupedGridItems(
      filteredEntries,
      resolvedCollectionRefs,
      sortField,
      sortDirection
    );
  }, [
    is15thFolder,
    filteredEntries,
    resolvedCollectionRefs,
    sortField,
    sortDirection,
  ]);

  const seriesCountIn15th = useMemo(
    () => all15thGroupedItems.filter((item) => item.kind === 'series').length,
    [all15thGroupedItems]
  );

  // Resolve currently opened Franchise sub-view inside "15th"
  const openedSeriesGroup = useMemo<FranchiseGroupCardItem | null>(() => {
    if (!is15thFolder || !openedSeriesBlockId) return null;

    const exactSeries = all15thGroupedItems.find(
      (item): item is FranchiseGroupCardItem =>
        item.kind === 'series' && item.blockId === openedSeriesBlockId
    );
    if (exactSeries) return exactSeries;

    // If user moved/deleted items down to 1 remaining movie from this franchise, keep the
    // sub-view open with that final movie so they aren't abruptly kicked out mid-action.
    const matchingEntries = activeFolder.items.filter((entry) => {
      const ref =
        entry.item.belongsToCollection ??
        resolvedCollectionRefs.get(entry.item.id) ??
        null;
      if (ref && `col:${ref.id}` === openedSeriesBlockId) return true;
      const prefix = matchFallbackFranchisePrefix(entry.item.title);
      if (prefix && `prefix:${prefix.key}` === openedSeriesBlockId) return true;
      return false;
    });

    if (matchingEntries.length === 0) return null;

    const first = matchingEntries[0];
    const ref =
      first.item.belongsToCollection ??
      resolvedCollectionRefs.get(first.item.id) ??
      null;
    const prefix = matchFallbackFranchisePrefix(first.item.title);

    return {
      kind: 'series',
      blockId: openedSeriesBlockId,
      name: ref?.name || prefix?.name || first.item.title,
      posterPath: ref?.posterPath || first.item.posterPath || null,
      backdropPath: ref?.backdropPath || first.item.backdropPath || null,
      entries: matchingEntries,
      itemKeys: matchingEntries.map((e) => e.itemKey),
      pinned: matchingEntries.some((e) => e.pinned),
      minSortOrder: Math.min(...matchingEntries.map((e) => e.sortOrder)),
      yearSpan:
        first.item.usReleaseYear && first.item.usReleaseYear !== 'TBA'
          ? first.item.usReleaseYear
          : null,
      averageRating:
        first.item.voteAverage > 0 ? first.item.voteAverage.toFixed(1) : null,
      avgRatingValue: first.item.voteAverage,
      maxPopularity: first.item.popularity ?? 0,
      earliestReleaseDate: first.item.usReleaseDate || '0000-00-00',
      latestAddedAt: first.addedAt,
    };
  }, [
    is15thFolder,
    openedSeriesBlockId,
    all15thGroupedItems,
    activeFolder.items,
    resolvedCollectionRefs,
  ]);

  // Automatically close opened series sub-view when all movies in that series have been moved/deleted
  useEffect(() => {
    if (openedSeriesBlockId && !openedSeriesGroup) {
      setOpenedSeriesBlockId(null);
    }
  }, [openedSeriesBlockId, openedSeriesGroup]);

  const activeFilterCount =
    (filters.genreId !== null ? 1 : 0) +
    (filters.providerId !== null ? 1 : 0) +
    (filters.contentRating !== null ? 1 : 0) +
    (filters.year !== null ? 1 : 0) +
    (filters.month !== null ? 1 : 0) +
    (filters.runtimeFilter ? 1 : 0) +
    (filters.holidayTag !== null ? 1 : 0);

  const visibleKeys = useMemo(() => {
    if (openedSeriesGroup) {
      return openedSeriesGroup.itemKeys;
    }
    return filteredEntries.map((e) => e.itemKey);
  }, [openedSeriesGroup, filteredEntries]);

  const allVisibleSelected =
    visibleKeys.length > 0 && visibleKeys.every((k) => selectedKeys.has(k));

  function handleToggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(visibleKeys));
    }
  }

  function handleToggleSelectOne(itemKey: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) {
        next.delete(itemKey);
      } else {
        next.add(itemKey);
      }
      return next;
    });
  }

  function handleToggleSelectGroup(itemKeys: string[]) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      const allInGroupSelected =
        itemKeys.length > 0 && itemKeys.every((k) => next.has(k));
      if (allInGroupSelected) {
        itemKeys.forEach((k) => next.delete(k));
      } else {
        itemKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  }

  function handleFilterChange<K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function handleClearAllFilters() {
    setSearchValue('');
    setFilters(INITIAL_FOLDER_FILTERS);
  }

  function ensureCustomSort() {
    if (sortField !== 'custom') {
      setSortField('custom');
    }
  }

  function startRenaming() {
    setRenameValue(activeFolder.name);
    setRenameAccent(activeFolder.accent);
    setIsRenaming(true);
    setConfirmDeleteFolder(false);
  }

  function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renameValue.trim()) return;
    onRenameFolder(activeFolder.id, renameValue, renameAccent);
    setIsRenaming(false);
  }

  // Block-level reordering helpers for the mixed Franchise + Standalone grid in "15th"
  const pinned15thBlocks = useMemo(
    () => all15thGroupedItems.filter((b) => b.pinned),
    [all15thGroupedItems]
  );
  const unpinned15thBlocks = useMemo(
    () => all15thGroupedItems.filter((b) => !b.pinned),
    [all15thGroupedItems]
  );

  function handleMove15thBlockStep(
    blockId: string,
    direction: 'up' | 'down'
  ) {
    const pinnedIdx = pinned15thBlocks.findIndex((b) => b.blockId === blockId);
    const inPinned = pinnedIdx >= 0;
    const sectionList = inPinned
      ? [...pinned15thBlocks]
      : [...unpinned15thBlocks];
    const currentIdx = inPinned
      ? pinnedIdx
      : sectionList.findIndex((b) => b.blockId === blockId);
    if (currentIdx === -1) return;

    const targetIdx = direction === 'up' ? currentIdx - 1 : currentIdx + 1;
    if (targetIdx < 0 || targetIdx >= sectionList.length) return;

    const [moved] = sectionList.splice(currentIdx, 1);
    sectionList.splice(targetIdx, 0, moved);

    const nextOrderedBlocks = inPinned
      ? [...sectionList, ...unpinned15thBlocks]
      : [...pinned15thBlocks, ...sectionList];

    ensureCustomSort();
    onReorderBlocks(
      activeFolder.id,
      nextOrderedBlocks.map((b) => b.itemKeys)
    );
  }

  function handleDragReorder15thBlocks(
    sourceBlockId: string,
    targetBlockId: string
  ) {
    if (sourceBlockId === targetBlockId) return;
    const sourceBlock = all15thGroupedItems.find(
      (b) => b.blockId === sourceBlockId
    );
    const targetBlock = all15thGroupedItems.find(
      (b) => b.blockId === targetBlockId
    );
    if (!sourceBlock || !targetBlock) return;

    const nextPinned = [...pinned15thBlocks];
    const nextUnpinned = [...unpinned15thBlocks];

    if (sourceBlock.pinned) {
      const fromIdx = nextPinned.findIndex((b) => b.blockId === sourceBlockId);
      const [moved] = nextPinned.splice(fromIdx, 1);
      if (targetBlock.pinned) {
        const toIdx = nextPinned.findIndex((b) => b.blockId === targetBlockId);
        nextPinned.splice(toIdx >= 0 ? toIdx : nextPinned.length, 0, moved);
      } else {
        nextPinned.push(moved);
      }
    } else {
      const fromIdx = nextUnpinned.findIndex(
        (b) => b.blockId === sourceBlockId
      );
      const [moved] = nextUnpinned.splice(fromIdx, 1);
      if (!targetBlock.pinned) {
        const toIdx = nextUnpinned.findIndex(
          (b) => b.blockId === targetBlockId
        );
        nextUnpinned.splice(toIdx >= 0 ? toIdx : nextUnpinned.length, 0, moved);
      } else {
        nextUnpinned.unshift(moved);
      }
    }

    ensureCustomSort();
    onReorderBlocks(
      activeFolder.id,
      [...nextPinned, ...nextUnpinned].map((b) => b.itemKeys)
    );
  }

  const folderRowMetaMap = useMemo(() => {
    const map = new Map<string, TableRowFolderMeta>();
    for (const entry of filteredEntries) {
      const groupList = entry.pinned ? pinnedItems : unpinnedItems;
      const groupIndex = groupList.findIndex(
        (g) => g.itemKey === entry.itemKey
      );
      map.set(entry.itemKey, {
        entry,
        isSelected: selectedKeys.has(entry.itemKey),
        canMoveUp: groupIndex > 0,
        canMoveDown: groupIndex >= 0 && groupIndex < groupList.length - 1,
        canMoveToTop: groupIndex > 0,
        onToggleSelect: () => handleToggleSelectOne(entry.itemKey),
        onTogglePin: () => onTogglePin(activeFolder.id, entry.itemKey),
        onMoveToTop: () => {
          ensureCustomSort();
          onMoveToTop(activeFolder.id, entry.itemKey);
        },
        onMoveUp: () => {
          ensureCustomSort();
          onMoveStep(activeFolder.id, entry.itemKey, 'up');
        },
        onMoveDown: () => {
          ensureCustomSort();
          onMoveStep(activeFolder.id, entry.itemKey, 'down');
        },
        onDelete: () => onDeleteItem(entry.itemKey),
      });
    }
    return map;
  }, [
    filteredEntries,
    pinnedItems,
    unpinnedItems,
    selectedKeys,
    activeFolder.id,
    onTogglePin,
    onMoveToTop,
    onMoveStep,
    onDeleteItem,
  ]);

  // Expanded Franchise Detail Sub-View inside the "15th" folder
  if (is15thFolder && openedSeriesGroup) {
    const backdropUrl = getBackdropUrl(openedSeriesGroup.backdropPath, 'w1280');
    const posterUrl = getPosterUrl(openedSeriesGroup.posterPath, 'w342');
    const otherFolders = allFolders.filter((f) => f.id !== activeFolder.id);
    const seriesCount = openedSeriesGroup.entries.length;

    return (
      <section className="space-y-5">
        {/* Top Navigation + Whole-Series Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setOpenedSeriesBlockId(null)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0F1D2E] px-3.5 text-xs sm:text-sm font-semibold text-slate-100 transition-colors hover:border-[#01B4E4]/60 hover:text-[#7CE3FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to {activeFolder.name}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {/* Pin Entire Series Toggle */}
            <button
              type="button"
              onClick={() =>
                onTogglePinGroup(activeFolder.id, openedSeriesGroup.itemKeys)
              }
              aria-pressed={openedSeriesGroup.pinned}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                openedSeriesGroup.pinned
                  ? 'border-amber-400/70 bg-amber-400/15 text-amber-300'
                  : 'border-white/[0.12] bg-[#0F1D2E] text-slate-200 hover:border-amber-400/50 hover:text-amber-200'
              }`}
            >
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{openedSeriesGroup.pinned ? 'Pinned' : 'Pin Series'}</span>
            </button>

            {/* Move Entire Series Dropdown */}
            <div className="relative inline-flex items-center">
              <FolderInput
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#05121D]"
                aria-hidden="true"
              />
              <select
                aria-label={`Move all ${seriesCount} movies in ${openedSeriesGroup.name} to another folder`}
                value=""
                onChange={(e) => {
                  const targetId = e.target.value;
                  if (!targetId) return;
                  onBulkMove(
                    activeFolder.id,
                    openedSeriesGroup.itemKeys,
                    targetId
                  );
                  setOpenedSeriesBlockId(null);
                }}
                className="h-9 rounded-lg bg-[#01B4E4] pl-9 pr-3 text-xs sm:text-sm font-bold text-[#05121D] transition-colors hover:bg-[#2BC7F2] focus:outline-none focus:ring-2 focus:ring-[#01B4E4] cursor-pointer"
              >
                <option value="" className="bg-[#08121E] text-slate-100">
                  Move All {seriesCount} Movies to...
                </option>
                {otherFolders.map((folder) => (
                  <option
                    key={folder.id}
                    value={folder.id}
                    className="bg-[#08121E] text-slate-100"
                  >
                    Move All {seriesCount} to {folder.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Delete Entire Series Button */}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onBulkDelete(
                  openedSeriesGroup.itemKeys,
                  openedSeriesGroup.name
                );
                setOpenedSeriesBlockId(null);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-500/20 touch-manipulation cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Series</span>
            </button>
          </div>
        </div>

        {/* Franchise Summary Banner */}
        <div className="relative overflow-hidden rounded-xl border border-white/[0.1] bg-[#0F1D2E]">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top opacity-25"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#08121E]/95 via-[#0D1A2B]/85 to-[#0D1A2B]/70"
          />

          <div className="relative flex flex-col sm:flex-row items-start gap-4 p-4 sm:p-5">
            {posterUrl && (
              <div className="hidden sm:block h-28 w-[76px] shrink-0 overflow-hidden rounded-lg border border-white/[0.14] bg-[#08121E] shadow-lg">
                <img
                  src={posterUrl}
                  alt={`${openedSeriesGroup.name} poster`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  {openedSeriesGroup.name}
                </h2>
                <span className="rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                  Saved in {activeFolder.name}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-300">
                <span className="font-mono font-semibold tabular-nums text-[#7CE3FF]">
                  {seriesCount} {seriesCount === 1 ? 'Movie' : 'Movies'}
                </span>
                {openedSeriesGroup.yearSpan && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="font-mono tabular-nums">
                      {openedSeriesGroup.yearSpan}
                    </span>
                  </>
                )}
                {openedSeriesGroup.averageRating && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-amber-300">
                      <Star
                        className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                        aria-hidden="true"
                      />
                      {openedSeriesGroup.averageRating} avg
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-500">
                  •
                </span>
                <span className="text-slate-400">
                  Chronological US release order
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Individual Saved Movies in Chronological Release Order (Full TVmaze-Style Cards) */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
          {openedSeriesGroup.entries.map((entry) => {
            const groupList = entry.pinned ? pinnedItems : unpinnedItems;
            const groupIndex = groupList.findIndex(
              (g) => g.itemKey === entry.itemKey
            );
            const canMoveUp = groupIndex > 0;
            const canMoveDown =
              groupIndex >= 0 && groupIndex < groupList.length - 1;
            const canMoveToTop = groupIndex > 0;

            return (
              <MovieCard
                key={entry.itemKey}
                movie={entry.item}
                allFolders={allFolders}
                savedFolders={getFoldersForItem(entry.itemKey)}
                isPinnedAnywhere={entry.pinned}
                genreCatalog={genres}
                onSelectMovie={onSelectMovie}
                onQuickMove={(movie, targetFolderId) =>
                  onQuickMoveFromFolder(movie, targetFolderId, activeFolder.id)
                }
                folderControls={{
                  folderId: activeFolder.id,
                  folderName: activeFolder.name,
                  pinned: entry.pinned,
                  watchedDate: entry.watchedDate,
                  holiday: entry.holiday,
                  isSelected: selectedKeys.has(entry.itemKey),
                  canMoveUp,
                  canMoveDown,
                  canMoveToTop,
                  isDragging: draggedKey === entry.itemKey,
                  isDragOver:
                    dragOverKey === entry.itemKey &&
                    draggedKey !== entry.itemKey,
                  onToggleSelect: () => handleToggleSelectOne(entry.itemKey),
                  onTogglePin: () =>
                    onTogglePin(activeFolder.id, entry.itemKey),
                  onMoveToTop: () => {
                    ensureCustomSort();
                    onMoveToTop(activeFolder.id, entry.itemKey);
                  },
                  onMoveUp: () => {
                    ensureCustomSort();
                    onMoveStep(activeFolder.id, entry.itemKey, 'up');
                  },
                  onMoveDown: () => {
                    ensureCustomSort();
                    onMoveStep(activeFolder.id, entry.itemKey, 'down');
                  },
                  onDelete: () => onDeleteItem(entry.itemKey),
                  onDragStart: (e) => {
                    setDraggedKey(entry.itemKey);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', entry.itemKey);
                  },
                  onDragOver: (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverKey !== entry.itemKey) {
                      setDragOverKey(entry.itemKey);
                    }
                  },
                  onDragLeave: () => {
                    if (dragOverKey === entry.itemKey) {
                      setDragOverKey(null);
                    }
                  },
                  onDrop: (e) => {
                    e.preventDefault();
                    const sourceKey =
                      draggedKey || e.dataTransfer.getData('text/plain');
                    if (sourceKey && sourceKey !== entry.itemKey) {
                      ensureCustomSort();
                      onReorderDrag(activeFolder.id, sourceKey, entry.itemKey);
                    }
                    setDraggedKey(null);
                    setDragOverKey(null);
                  },
                  onDragEnd: () => {
                    setDraggedKey(null);
                    setDragOverKey(null);
                  },
                }}
              />
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {/* Compact Folder Heading + Folder Actions Row */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        {isRenaming ? (
          <form
            onSubmit={handleRenameSubmit}
            className="flex flex-wrap items-center gap-2 flex-1"
          >
            <input
              type="text"
              autoFocus
              maxLength={40}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="h-9 min-w-[180px] max-w-xs flex-1 rounded-lg border border-white/15 bg-[#0F1D2E] px-3 text-sm text-white focus:border-[#01B4E4] focus:outline-none"
            />
            <div className="flex items-center gap-1">
              {FOLDER_ACCENTS.map((accent) => (
                <button
                  key={accent.id}
                  type="button"
                  onClick={() => setRenameAccent(accent.id)}
                  aria-label={`Color ${accent.label}`}
                  className={`flex h-7 w-7 items-center justify-center rounded-full border ${
                    renameAccent === accent.id
                      ? 'border-white'
                      : 'border-transparent opacity-65'
                  }`}
                >
                  <span
                    className={`h-3.5 w-3.5 rounded-full ${accent.swatchClass}`}
                  />
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#01B4E4] px-3 text-xs font-semibold text-[#05121D]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={() => setIsRenaming(false)}
              className="h-9 rounded-lg px-2.5 text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              {activeFolder.name}
            </h1>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {activeFolder.items.length}{' '}
              {activeFolder.items.length === 1 ? 'movie' : 'movies'}
              {is15thFolder && seriesCountIn15th > 0
                ? ` · ${seriesCountIn15th} ${seriesCountIn15th === 1 ? 'series' : 'series'}`
                : ''}
              {pinnedItems.length > 0 ? ` · ${pinnedItems.length} pinned` : ''}
            </span>
          </div>
        )}

        {!isRenaming && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onExportCsv(activeFolder)}
              disabled={activeFolder.items.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0F1D2E] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/55 hover:text-white disabled:opacity-40 whitespace-nowrap"
            >
              <Download
                className="h-3.5 w-3.5 text-[#01B4E4]"
                aria-hidden="true"
              />
              <span>Export CSV</span>
            </button>

            {!activeFolder.isDefault && (
              <>
                <button
                  type="button"
                  onClick={startRenaming}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0F1D2E] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rename</span>
                </button>

                {confirmDeleteFolder ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1">
                    <span className="text-xs text-rose-200">Delete?</span>
                    <button
                      type="button"
                      onClick={() => onDeleteFolder(activeFolder.id)}
                      className="h-7 rounded px-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFolder(false)}
                      className="h-7 rounded px-2 text-xs text-slate-300 hover:text-white"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteFolder(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0F1D2E] px-3 text-xs font-semibold text-rose-300 transition-colors hover:border-rose-400/40 hover:bg-rose-500/10 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete Folder</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Year-in-Review & Watched Stats Banner (Watched folder only) */}
      {isWatchedFolder && (
        <WatchedStatsBanner
          entries={activeFolder.items}
          genres={genres}
          providers={providers}
          runtimeHydrationTick={runtimeHydrationTick}
        />
      )}

      {/* Always-Open Filter, Sort & Bulk Action Toolbar */}
      <FilterToolbar
        mode="folder"
        searchValue={searchValue}
        searchPlaceholder={
          is15thFolder
            ? 'Filter movies or franchise series in 15th...'
            : `Filter movies in ${activeFolder.name} by title...`
        }
        filters={filters}
        genres={genres}
        providers={providers}
        yearOptions={yearOptions}
        sortField={sortField}
        sortDirection={sortDirection}
        viewMode={viewMode}
        showViewToggle={true}
        showHolidayTagFilter={isHolidaysFolder}
        activeFilterCount={activeFilterCount}
        resultCount={
          is15thFolder && viewMode === 'grid'
            ? filtered15thGroupedItems.length
            : filteredEntries.length
        }
        resultLabel={
          is15thFolder && viewMode === 'grid'
            ? filtered15thGroupedItems.length === 1
              ? 'item'
              : 'items'
            : filteredEntries.length === 1
              ? 'movie'
              : 'movies'
        }
        onSearchChange={setSearchValue}
        onClearSearch={() => setSearchValue('')}
        onFilterChange={handleFilterChange}
        onSortFieldChange={setSortField}
        onToggleSortDirection={() =>
          setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'))
        }
        onViewModeChange={onViewModeChange}
        onClearAllFilters={handleClearAllFilters}
        bulkActions={{
          activeFolder,
          allFolders,
          visibleCount: filteredEntries.length,
          selectedCount: selectedKeys.size,
          allVisibleSelected,
          onToggleSelectAll: handleToggleSelectAll,
          onClearSelection: () => setSelectedKeys(new Set()),
          onBulkMove: (targetFolderId) => {
            const keys = Array.from(selectedKeys);
            onBulkMove(activeFolder.id, keys, targetFolderId);
            setSelectedKeys(new Set());
          },
          onBulkDelete: () => {
            const keys = Array.from(selectedKeys);
            onBulkDelete(keys);
            setSelectedKeys(new Set());
          },
        }}
      />

      {/* Empty Folder State */}
      {activeFolder.items.length === 0 ? (
        <div className="mx-auto max-w-lg rounded-xl border border-white/[0.08] bg-[#0F1D2E] px-6 py-12 text-center">
          <Film
            className="mx-auto h-9 w-9 text-slate-500"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-display text-lg font-bold text-white">
            “{activeFolder.name}” is empty
          </h2>
          <p className="mt-1.5 text-sm text-slate-400">
            Use the folder dropdown on any movie card in Discover, In Theaters,
            Coming Soon, Holidays, or Movie Series to save movies here in one
            click.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateDiscovery('discover')}
              className="inline-flex h-10 items-center rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
            >
              Browse Discover
            </button>
            <button
              type="button"
              onClick={() => onNavigateDiscovery('in_theaters')}
              className="inline-flex h-10 items-center rounded-lg border border-white/[0.12] bg-[#08121E] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-white/25 hover:text-white"
            >
              In Theaters
            </button>
            <button
              type="button"
              onClick={() => onNavigateDiscovery('series')}
              className="inline-flex h-10 items-center rounded-lg border border-white/[0.12] bg-[#08121E] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-white/25 hover:text-white"
            >
              Movie Series
            </button>
          </div>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0F1D2E] px-6 py-10 text-center">
          <p className="text-sm text-slate-400">
            No saved movies in “{activeFolder.name}” match your current filters.
          </p>
          <button
            type="button"
            onClick={handleClearAllFilters}
            className="mt-3 text-xs font-semibold text-[#01B4E4] hover:text-[#7CE3FF]"
          >
            Clear All Filters
          </button>
        </div>
      ) : viewMode === 'table' ? (
        <MovieTableView
          movies={filteredEntries.map((e) => e.item)}
          allFolders={allFolders}
          genreCatalog={genres}
          getFoldersForItem={getFoldersForItem}
          getIsPinnedAnywhere={getIsPinnedAnywhere}
          folderRowMetaMap={folderRowMetaMap}
          activeFolderId={activeFolder.id}
          onSelectMovie={onSelectMovie}
          onQuickMove={(movie, targetFolderId) =>
            onQuickMoveFromFolder(movie, targetFolderId, activeFolder.id)
          }
          onQuickTogglePin={(movie) =>
            onTogglePin(activeFolder.id, movie.itemKey)
          }
          onQuickDelete={(movie) => onDeleteItem(movie.itemKey)}
        />
      ) : is15thFolder ? (
        /* Grouped Franchise Cards + Standalone Movie Cards Grid inside "15th" */
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
          {filtered15thGroupedItems.map((block) => {
            const sectionBlocks = block.pinned
              ? pinned15thBlocks
              : unpinned15thBlocks;
            const blockIndex = sectionBlocks.findIndex(
              (b) => b.blockId === block.blockId
            );
            const canMoveUp = blockIndex > 0;
            const canMoveDown =
              blockIndex >= 0 && blockIndex < sectionBlocks.length - 1;
            const canMoveToTop = blockIndex > 0;

            if (block.kind === 'series') {
              const allInSeriesSelected = block.itemKeys.every((k) =>
                selectedKeys.has(k)
              );

              return (
                <FolderFranchiseCard
                  key={block.blockId}
                  group={block}
                  activeFolder={activeFolder}
                  allFolders={allFolders}
                  genreCatalog={genres}
                  isSelected={allInSeriesSelected}
                  canMoveUp={canMoveUp}
                  canMoveDown={canMoveDown}
                  canMoveToTop={canMoveToTop}
                  isDragging={draggedKey === block.blockId}
                  isDragOver={
                    dragOverKey === block.blockId &&
                    draggedKey !== block.blockId
                  }
                  onOpen={(group) => {
                    setOpenedSeriesBlockId(group.blockId);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onToggleSelect={() =>
                    handleToggleSelectGroup(block.itemKeys)
                  }
                  onTogglePin={() =>
                    onTogglePinGroup(activeFolder.id, block.itemKeys)
                  }
                  onMoveToTop={() => {
                    ensureCustomSort();
                    onMoveGroupToTop(activeFolder.id, block.itemKeys);
                  }}
                  onMoveUp={() => handleMove15thBlockStep(block.blockId, 'up')}
                  onMoveDown={() =>
                    handleMove15thBlockStep(block.blockId, 'down')
                  }
                  onMoveSeriesToFolder={(targetFolderId) =>
                    onBulkMove(activeFolder.id, block.itemKeys, targetFolderId)
                  }
                  onDeleteSeries={() => onBulkDelete(block.itemKeys, block.name)}
                  onDragStart={(e) => {
                    setDraggedKey(block.blockId);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', block.blockId);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverKey !== block.blockId) {
                      setDragOverKey(block.blockId);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverKey === block.blockId) {
                      setDragOverKey(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId =
                      draggedKey || e.dataTransfer.getData('text/plain');
                    if (sourceId && sourceId !== block.blockId) {
                      handleDragReorder15thBlocks(sourceId, block.blockId);
                    }
                    setDraggedKey(null);
                    setDragOverKey(null);
                  }}
                  onDragEnd={() => {
                    setDraggedKey(null);
                    setDragOverKey(null);
                  }}
                />
              );
            }

            // Standalone movie card inside "15th" with block-aware reordering
            const entry = block.entry;
            return (
              <MovieCard
                key={block.blockId}
                movie={entry.item}
                allFolders={allFolders}
                savedFolders={getFoldersForItem(entry.itemKey)}
                isPinnedAnywhere={entry.pinned}
                genreCatalog={genres}
                onSelectMovie={onSelectMovie}
                onQuickMove={(movie, targetFolderId) =>
                  onQuickMoveFromFolder(movie, targetFolderId, activeFolder.id)
                }
                folderControls={{
                  folderId: activeFolder.id,
                  folderName: activeFolder.name,
                  pinned: entry.pinned,
                  watchedDate: entry.watchedDate,
                  holiday: entry.holiday,
                  isSelected: selectedKeys.has(entry.itemKey),
                  canMoveUp,
                  canMoveDown,
                  canMoveToTop,
                  isDragging: draggedKey === block.blockId,
                  isDragOver:
                    dragOverKey === block.blockId &&
                    draggedKey !== block.blockId,
                  onToggleSelect: () => handleToggleSelectOne(entry.itemKey),
                  onTogglePin: () =>
                    onTogglePin(activeFolder.id, entry.itemKey),
                  onMoveToTop: () => {
                    ensureCustomSort();
                    onMoveGroupToTop(activeFolder.id, block.itemKeys);
                  },
                  onMoveUp: () => handleMove15thBlockStep(block.blockId, 'up'),
                  onMoveDown: () =>
                    handleMove15thBlockStep(block.blockId, 'down'),
                  onDelete: () => onDeleteItem(entry.itemKey),
                  onDragStart: (e) => {
                    setDraggedKey(block.blockId);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', block.blockId);
                  },
                  onDragOver: (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverKey !== block.blockId) {
                      setDragOverKey(block.blockId);
                    }
                  },
                  onDragLeave: () => {
                    if (dragOverKey === block.blockId) {
                      setDragOverKey(null);
                    }
                  },
                  onDrop: (e) => {
                    e.preventDefault();
                    const sourceId =
                      draggedKey || e.dataTransfer.getData('text/plain');
                    if (sourceId && sourceId !== block.blockId) {
                      handleDragReorder15thBlocks(sourceId, block.blockId);
                    }
                    setDraggedKey(null);
                    setDragOverKey(null);
                  },
                  onDragEnd: () => {
                    setDraggedKey(null);
                    setDragOverKey(null);
                  },
                }}
              />
            );
          })}
        </div>
      ) : (
        /* Standard Folder Movie Grid (Want, New, Watched, Holidays, Custom Folders) */
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
          {filteredEntries.map((entry) => {
            const groupList = entry.pinned ? pinnedItems : unpinnedItems;
            const groupIndex = groupList.findIndex(
              (g) => g.itemKey === entry.itemKey
            );
            const canMoveUp = groupIndex > 0;
            const canMoveDown =
              groupIndex >= 0 && groupIndex < groupList.length - 1;
            const canMoveToTop = groupIndex > 0;

            return (
              <MovieCard
                key={entry.itemKey}
                movie={entry.item}
                allFolders={allFolders}
                savedFolders={getFoldersForItem(entry.itemKey)}
                isPinnedAnywhere={entry.pinned}
                genreCatalog={genres}
                onSelectMovie={onSelectMovie}
                onQuickMove={(movie, targetFolderId) =>
                  onQuickMoveFromFolder(movie, targetFolderId, activeFolder.id)
                }
                folderControls={{
                  folderId: activeFolder.id,
                  folderName: activeFolder.name,
                  pinned: entry.pinned,
                  watchedDate: entry.watchedDate,
                  holiday: entry.holiday,
                  isSelected: selectedKeys.has(entry.itemKey),
                  canMoveUp,
                  canMoveDown,
                  canMoveToTop,
                  isDragging: draggedKey === entry.itemKey,
                  isDragOver:
                    dragOverKey === entry.itemKey &&
                    draggedKey !== entry.itemKey,
                  onToggleSelect: () => handleToggleSelectOne(entry.itemKey),
                  onTogglePin: () =>
                    onTogglePin(activeFolder.id, entry.itemKey),
                  onMoveToTop: () => {
                    ensureCustomSort();
                    onMoveToTop(activeFolder.id, entry.itemKey);
                  },
                  onMoveUp: () => {
                    ensureCustomSort();
                    onMoveStep(activeFolder.id, entry.itemKey, 'up');
                  },
                  onMoveDown: () => {
                    ensureCustomSort();
                    onMoveStep(activeFolder.id, entry.itemKey, 'down');
                  },
                  onDelete: () => onDeleteItem(entry.itemKey),
                  onDragStart: (e) => {
                    setDraggedKey(entry.itemKey);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', entry.itemKey);
                  },
                  onDragOver: (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverKey !== entry.itemKey) {
                      setDragOverKey(entry.itemKey);
                    }
                  },
                  onDragLeave: () => {
                    if (dragOverKey === entry.itemKey) {
                      setDragOverKey(null);
                    }
                  },
                  onDrop: (e) => {
                    e.preventDefault();
                    const sourceKey =
                      draggedKey || e.dataTransfer.getData('text/plain');
                    if (sourceKey && sourceKey !== entry.itemKey) {
                      ensureCustomSort();
                      onReorderDrag(activeFolder.id, sourceKey, entry.itemKey);
                    }
                    setDraggedKey(null);
                    setDragOverKey(null);
                  },
                  onDragEnd: () => {
                    setDraggedKey(null);
                    setDragOverKey(null);
                  },
                }}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

