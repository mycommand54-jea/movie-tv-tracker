import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Film,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { CalendarView } from './components/CalendarView';
import { FilterToolbar } from './components/FilterToolbar';
import { FolderPickerModal } from './components/FolderPickerModal';
import { FoldersView } from './components/FoldersView';
import { Header } from './components/Header';
import { InfiniteScrollSentinel } from './components/InfiniteScrollSentinel';
import { KellysShowsView } from './components/KellysShowsView';
import { MovieCard } from './components/MovieCard';
import { MovieCardSkeleton } from './components/MovieCardSkeleton';
import { MovieDetailsModal } from './components/MovieDetailsModal';
import { MovieSeriesView } from './components/MovieSeriesView';
import { MovieTableView } from './components/MovieTableView';
import { PersistentTabBar } from './components/PersistentTabBar';
import { SyncSettingsModal } from './components/SyncSettingsModal';
import { Toast } from './components/Toast';
import { BROWSE_TABS, HOLIDAY_CATEGORIES, NAV_SECTIONS } from './config/tmdb';
import { useBearsSchedule } from './hooks/useBearsSchedule';
import { useFolders, type DeletedItemBackup } from './hooks/useFolders';
import { useKellysShows } from './hooks/useKellysShows';
import { useMovies } from './hooks/useMovies';
import { mergeBearsGames } from './services/espnBears';
import { enrichMovieCollection } from './services/tmdb';
import {
  formatBearsGameLabel,
  formatShortCalendarDate,
  MONTH_NAMES,
} from './utils/calendarDates';
import type {
  AppSectionId,
  BearsGameLocation,
  EnrichedMovie,
  FolderAccent,
  MovieCollection,
  ViewMode,
  WatchlistFolder,
} from './types/movie';

interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

const DISCOVERY_YEAR_OPTIONS: string[] = (() => {
  const current = new Date().getFullYear();
  const list: string[] = [];
  for (let y = current + 2; y >= 1970; y--) {
    list.push(String(y));
  }
  return list;
})();

export default function App() {
  const {
    folders,
    scheduledDates,
    birthdays,
    bearsGames,
    dismissedIds,
    totalSyncRowCount,
    webAppUrl,
    syncStatus,
    lastSyncedAt,
    syncError,
    createFolder,
    renameFolder,
    deleteFolder,
    toggleItemInFolder,
    addItemToFolder,
    addMultipleItemsToFolder,
    removeItemsFromFolder,
    quickMoveMovie,
    undoQuickMove,
    togglePinMovieQuick,
    bulkMoveItems,
    undoBulkMove,
    bulkDeleteItems,
    restoreMultipleDeletedItems,
    permanentlyDeleteItem,
    restoreDeletedItem,
    togglePinItem,
    moveItemToTop,
    moveItemStep,
    reorderItemByDrag,
    togglePinGroup,
    moveGroupToTop,
    reorderFolderBlocks,
    hydrateFolderCollectionRefs,
    hydrateSavedMovieRuntimes,
    updateItemMetadata,
    updateMovieMetadataGlobal,
    setCalendarSlot,
    clearCalendarSlot,
    clearCalendarDay,
    setCalendarShowSlot,
    updateCalendarShowEpisode,
    toggleCalendarShowWatched,
    clearCalendarShowSlot,
    switchCalendarDayToMovies,
    switchCalendarDayToShows,
    autoFillCalendarDay,
    markCalendarSlotWatched,
    addBirthday,
    deleteBirthday,
    addBearsGame,
    updateBearsGame,
    deleteBearsGame,
    dismissMovie,
    undismissMovie,
    clearAllDismissedMovies,
    getFoldersForItem,
    getPrimarySavedEntry,
    exportFolderCsv,
    exportAllJson,
    importFromJson,
    updateWebAppUrl,
    resetWebAppUrl,
    pullFromSheet,
    forcePushToSheet,
  } = useFolders();

  const {
    shows: kellysShows,
    allActiveShows,
    tvmazeWebAppUrl,
    syncStatus: tvmazeSyncStatus,
    lastSyncedAt: kellysLastSyncedAt,
    syncError: kellysSyncError,
    refreshKellysShows,
    updateTvmazeWebAppUrl,
    resetTvmazeWebAppUrl,
    importTvmazeJson,
    updateShowProgress,
  } = useKellysShows();

  const {
    espnGames,
    bearsSyncStatus,
    bearsLastSyncedAt,
    refreshBearsSchedule,
  } = useBearsSchedule();

  const mergedBearsGames = useMemo(
    () => mergeBearsGames(espnGames, bearsGames),
    [espnGames, bearsGames]
  );

  const [activeFolderId, setActiveFolderId] = useState<string>('want');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showAlreadySaved, setShowAlreadySaved] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState<EnrichedMovie | null>(null);
  const [folderPickerCollection, setFolderPickerCollection] =
    useState<MovieCollection | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastCounterRef = useRef(0);

  const savedMovieIds = useMemo(() => {
    const ids = new Set<number>();
    for (const folder of folders) {
      for (const entry of folder.items) {
        ids.add(entry.item.id);
      }
    }
    return ids;
  }, [folders]);

  const dismissedMovieIds = useMemo(
    () => new Set<number>(dismissedIds),
    [dismissedIds]
  );

  const {
    activeSection,
    browseTab,
    holidayCategory,
    searchInput,
    debouncedQuery,
    filters,
    sortField,
    sortDirection,
    batchSize,
    genres,
    providers,
    movies,
    collections,
    isLoading,
    isLoadingMore,
    error,
    loadMoreError,
    activeFilterCount,
    hasMore,
    setSearchInput,
    setSortField,
    setBatchSize,
    toggleSortDirection,
    handleSelectSection,
    handleSelectBrowseTab,
    handleSelectHolidayCategory,
    setFilterValue,
    resetFilters,
    clearSearch,
    loadMore,
    retry,
    replaceCollection,
  } = useMovies({
    savedMovieIds,
    dismissedMovieIds,
    showAlreadySaved,
  });

  const showToast = useCallback((next: Omit<ToastState, 'id'>) => {
    toastCounterRef.current += 1;
    setToast({ id: toastCounterRef.current, ...next });
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === activeFolderId) ?? folders[0] ?? null,
    [folders, activeFolderId]
  );

  const getIsPinnedAnywhere = useCallback(
    (itemKey: string): boolean => {
      return folders.some((f) =>
        f.items.some((e) => e.itemKey === itemKey && e.pinned)
      );
    },
    [folders]
  );

  const handleSelectDiscoveryTab = useCallback(
    (section: Exclude<AppSectionId, 'folders' | 'kellys_shows'>) => {
      handleSelectSection(section);
    },
    [handleSelectSection]
  );

  const handleSelectFolderTab = useCallback(
    (folderId: string) => {
      setActiveFolderId(folderId);
      handleSelectSection('folders');
    },
    [handleSelectSection]
  );

  const handleSelectKellysShowsTab = useCallback(() => {
    handleSelectSection('kellys_shows');
  }, [handleSelectSection]);

  const handleResetHome = useCallback(() => {
    handleSelectSection('discover');
    handleSelectBrowseTab('popular');
    resetFilters();
    clearSearch();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [handleSelectSection, handleSelectBrowseTab, resetFilters, clearSearch]);

  const handleQuickMoveDiscovery = useCallback(
    (movie: EnrichedMovie, targetFolderId: string) => {
      const result = quickMoveMovie(movie, targetFolderId);
      if (result.moved) {
        const verb = result.wasAlreadySaved ? 'Moved' : 'Added';
        const undoData = result.undoData;
        showToast({
          message: `${verb} “${movie.title}” to ${result.targetFolderName}`,
          actionLabel: undoData ? 'Undo' : undefined,
          onAction: undoData ? () => undoQuickMove(undoData) : undefined,
        });
      }
    },
    [quickMoveMovie, undoQuickMove, showToast]
  );

  const handleQuickMoveFromFolder = useCallback(
    (movie: EnrichedMovie, targetFolderId: string, sourceFolderId: string) => {
      const result = quickMoveMovie(movie, targetFolderId, sourceFolderId);
      if (result.moved) {
        const undoData = result.undoData;
        showToast({
          message: result.sourceFolderName
            ? `Moved “${movie.title}” from ${result.sourceFolderName} to ${result.targetFolderName}`
            : `Moved “${movie.title}” to ${result.targetFolderName}`,
          actionLabel: undoData ? 'Undo' : undefined,
          onAction: undoData ? () => undoQuickMove(undoData) : undefined,
        });
      }
    },
    [quickMoveMovie, undoQuickMove, showToast]
  );

  const handleQuickTogglePin = useCallback(
    (movie: EnrichedMovie) => {
      const res = togglePinMovieQuick(movie);
      if (res.newlyAddedFolderId) {
        const addedFolderId = res.newlyAddedFolderId;
        showToast({
          message: `Added & pinned “${movie.title}” in ${res.folderName}`,
          actionLabel: 'Undo',
          onAction: () => removeItemsFromFolder(addedFolderId, [movie.itemKey]),
        });
      } else {
        showToast({
          message: res.pinned
            ? `Pinned “${movie.title}” in ${res.folderName}`
            : `Unpinned “${movie.title}”`,
        });
      }
    },
    [togglePinMovieQuick, removeItemsFromFolder, showToast]
  );

  const handleDeleteItem = useCallback(
    (itemKey: string) => {
      const backup: DeletedItemBackup | null = permanentlyDeleteItem(itemKey);
      if (!backup) return;

      showToast({
        message: `Deleted “${backup.title}” from saved folders`,
        actionLabel: 'Undo',
        onAction: () => {
          restoreDeletedItem(backup);
        },
      });
    },
    [permanentlyDeleteItem, restoreDeletedItem, showToast]
  );

  const handleQuickDeleteMovie = useCallback(
    (movie: EnrichedMovie) => {
      handleDeleteItem(movie.itemKey);
    },
    [handleDeleteItem]
  );

  const handleDismissMovie = useCallback(
    (movie: EnrichedMovie) => {
      const movieId = Number(movie.id);
      const dismissed = dismissMovie(movieId);
      if (!dismissed) return;
      showToast({
        message: `Hidden '${movie.title}'`,
        actionLabel: 'Undo',
        onAction: () => {
          undismissMovie(movieId);
        },
      });
    },
    [dismissMovie, undismissMovie, showToast]
  );

  const handleClearDismissedMovies = useCallback(() => {
    const restored = clearAllDismissedMovies();
    if (restored > 0) {
      showToast({
        message: `Restored ${restored} hidden discovery ${restored === 1 ? 'movie' : 'movies'}`,
      });
    }
  }, [clearAllDismissedMovies, showToast]);

  const handleBulkMove = useCallback(
    (sourceFolderId: string, itemKeys: string[], targetFolderId: string) => {
      const { count, undoData } = bulkMoveItems(
        sourceFolderId,
        itemKeys,
        targetFolderId
      );
      if (count > 0) {
        const targetName =
          folders.find((f) => f.id === targetFolderId)?.name ?? 'folder';
        showToast({
          message: `Moved ${count} ${count === 1 ? 'movie' : 'movies'} to ${targetName}`,
          actionLabel: undoData ? 'Undo' : undefined,
          onAction: undoData ? () => undoBulkMove(undoData) : undefined,
        });
      }
    },
    [bulkMoveItems, undoBulkMove, folders, showToast]
  );

  const handleBulkDelete = useCallback(
    (itemKeys: string[], label?: string) => {
      const backups = bulkDeleteItems(itemKeys);
      if (backups.length === 0) return;

      const movieCountLabel = `${backups.length} ${backups.length === 1 ? 'movie' : 'movies'}`;
      showToast({
        message: label
          ? `Deleted “${label}” (${movieCountLabel})`
          : `Deleted ${movieCountLabel} from saved folders`,
        actionLabel: 'Undo',
        onAction: () => {
          restoreMultipleDeletedItems(backups);
        },
      });
    },
    [bulkDeleteItems, restoreMultipleDeletedItems, showToast]
  );

  const handleAddCollectionToFolder = useCallback(
    async (folderId: string, collection: MovieCollection) => {
      const folderName =
        folders.find((f) => f.id === folderId)?.name ?? 'Folder';

      let targetCollection = collection;
      if (!collection.isEnriched) {
        try {
          targetCollection = await enrichMovieCollection(collection);
          replaceCollection(targetCollection);
        } catch {
          targetCollection = collection;
        }
      }

      const moviesToAdd = showAlreadySaved
        ? targetCollection.movies
        : targetCollection.movies.filter((m) => !savedMovieIds.has(m.id));
      const { addedCount, addedItemKeys } = addMultipleItemsToFolder(
        folderId,
        moviesToAdd
      );

      if (addedCount > 0) {
        showToast({
          message: `Added ${addedCount} ${addedCount === 1 ? 'movie' : 'movies'} from ${targetCollection.name} to ${folderName}`,
          actionLabel: 'Undo',
          onAction: () => removeItemsFromFolder(folderId, addedItemKeys),
        });
      } else {
        showToast({
          message: `All movies from ${targetCollection.name} are already in ${folderName}`,
        });
      }
    },
    [
      folders,
      showAlreadySaved,
      savedMovieIds,
      replaceCollection,
      addMultipleItemsToFolder,
      removeItemsFromFolder,
      showToast,
    ]
  );

  const handleCreateFolderAndAddCollection = useCallback(
    async (name: string, accent: FolderAccent, collection: MovieCollection) => {
      const created = createFolder(name, accent);
      if (!created) return;

      let targetCollection = collection;
      if (!collection.isEnriched) {
        try {
          targetCollection = await enrichMovieCollection(collection);
          replaceCollection(targetCollection);
        } catch {
          targetCollection = collection;
        }
      }

      const unsaved = targetCollection.movies.filter(
        (m) => !savedMovieIds.has(m.id)
      );
      const moviesToAdd =
        !showAlreadySaved && unsaved.length > 0
          ? unsaved
          : targetCollection.movies;
      const { addedCount, addedItemKeys } = addMultipleItemsToFolder(
        created.id,
        moviesToAdd
      );
      showToast({
        message: `Created “${created.name}” with ${addedCount} ${addedCount === 1 ? 'movie' : 'movies'} from ${targetCollection.name}`,
        actionLabel: addedItemKeys.length > 0 ? 'Undo' : undefined,
        onAction:
          addedItemKeys.length > 0
            ? () => removeItemsFromFolder(created.id, addedItemKeys)
            : undefined,
      });
    },
    [
      createFolder,
      savedMovieIds,
      showAlreadySaved,
      replaceCollection,
      addMultipleItemsToFolder,
      removeItemsFromFolder,
      showToast,
    ]
  );

  const handleCreateFolderFromTabBar = useCallback(
    (name: string, accent: FolderAccent) => {
      const created = createFolder(name, accent);
      if (created) {
        showToast({ message: `Created folder “${created.name}”` });
      }
      return created;
    },
    [createFolder, showToast]
  );

  const handleDeleteCustomFolder = useCallback(
    (folderId: string) => {
      const target = folders.find((f) => f.id === folderId);
      deleteFolder(folderId);
      const fallback = folders.find((f) => f.id !== folderId);
      if (fallback) {
        setActiveFolderId(fallback.id);
      }
      if (target) {
        showToast({ message: `Deleted folder “${target.name}”` });
      }
    },
    [folders, deleteFolder, showToast]
  );

  const handleExportCsv = useCallback(
    (folder: WatchlistFolder) => {
      exportFolderCsv(folder);
      showToast({ message: `Exported “${folder.name}” as CSV` });
    },
    [exportFolderCsv, showToast]
  );

  const handleExportJson = useCallback(() => {
    exportAllJson();
    showToast({ message: 'Exported ReelTrack JSON backup' });
  }, [exportAllJson, showToast]);

  const handleImportJsonFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const res = importFromJson(text);
        if (res.ok) {
          showToast({
            message: `Imported ${res.count} saved ${res.count === 1 ? 'movie' : 'movies'} from JSON & syncing to Sheets`,
          });
        } else {
          showToast({
            message: res.error || 'Could not import JSON file',
          });
        }
      };
      reader.onerror = () => {
        showToast({ message: 'Failed to read selected JSON file' });
      };
      reader.readAsText(file);
    },
    [importFromJson, showToast]
  );

  const handlePullNow = useCallback(
    async (overrideTvmazeUrl?: string) => {
      const [moviesOk, kellysRes] = await Promise.all([
        pullFromSheet(),
        refreshKellysShows(overrideTvmazeUrl),
      ]);
      if (moviesOk && kellysRes.ok) {
        showToast({
          message: `Synced movies, calendar, and Kelly's Shows (${kellysRes.count})`,
        });
      } else if (moviesOk) {
        showToast({
          message:
            'Synced movies & calendar (Kelly’s Shows TVmaze refresh failed)',
        });
      } else if (kellysRes.ok) {
        showToast({
          message: `Refreshed Kelly's Shows (${kellysRes.count}), but movie sheet pull failed`,
        });
      } else {
        showToast({
          message: 'Unable to pull from Google Sheets — check URLs & deployment',
        });
      }
      return moviesOk;
    },
    [pullFromSheet, refreshKellysShows, showToast]
  );

  const handleRefreshKellysShows = useCallback(async () => {
    const res = await refreshKellysShows();
    showToast({
      message: res.ok
        ? `Refreshed Kelly's Shows (${res.count} ${res.count === 1 ? 'show' : 'shows'})`
        : res.error || "Unable to refresh Kelly's Shows from TVmaze sheet",
    });
  }, [refreshKellysShows, showToast]);

  const handleImportTvmazeJsonFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const res = importTvmazeJson(text);
        if (res.ok) {
          showToast({
            message: `Imported ${res.count} Kelly's ${res.count === 1 ? 'show' : 'shows'} from TVmaze JSON`,
          });
        } else {
          showToast({
            message: res.error || 'Could not import TVmaze JSON file',
          });
        }
      };
      reader.onerror = () => {
        showToast({ message: 'Failed to read selected TVmaze JSON file' });
      };
      reader.readAsText(file);
    },
    [importTvmazeJson, showToast]
  );

  const handleForcePush = useCallback(async () => {
    const ok = await forcePushToSheet();
    showToast({
      message: ok
        ? 'Pushed movies, calendar events, birthdays & Bears games to Google Sheets'
        : 'Unable to push to Google Sheets — check URL & deployment',
    });
    return ok;
  }, [forcePushToSheet, showToast]);

  const handleMarkCalendarSlotWatched = useCallback(
    (dateKey: string, slotIndex: number) => {
      const result = markCalendarSlotWatched(dateKey, slotIndex);
      if (result) {
        showToast({
          message: `Marked “${result.title}” watched (${formatShortCalendarDate(
            result.dateKey
          )}) & moved to Watched`,
        });
      }
    },
    [markCalendarSlotWatched, showToast]
  );

  const handleToggleCalendarShowWatched = useCallback(
    (dateKey: string, slotIndex: number) => {
      const result = toggleCalendarShowWatched(dateKey, slotIndex);
      if (!result) return;
      if (result.watched) {
        updateShowProgress(result.showId, result.season, result.episode);
      }
      const epTag =
        result.season !== null && result.episode !== null
          ? ` S${result.season} E${result.episode}`
          : '';
      showToast({
        message: result.watched
          ? `Marked “${result.name}”${epTag} watched`
          : `Unmarked “${result.name}”${epTag}`,
      });
    },
    [toggleCalendarShowWatched, updateShowProgress, showToast]
  );

  const handleAddBirthday = useCallback(
    (name: string, month: number, day: number) => {
      const created = addBirthday(name, month, day);
      if (created) {
        showToast({
          message: `Added recurring date “${created.name}” (${MONTH_NAMES[created.month - 1]} ${created.day})`,
        });
      }
    },
    [addBirthday, showToast]
  );

  const handleDeleteBirthday = useCallback(
    (birthdayId: string) => {
      const removed = deleteBirthday(birthdayId);
      if (removed) {
        showToast({
          message: `Removed “${removed.name}” from calendar`,
        });
      }
    },
    [deleteBirthday, showToast]
  );

  const handleAddBearsGame = useCallback(
    (
      date: string,
      opponent: string,
      location: BearsGameLocation,
      kickoffTime: string
    ) => {
      const created = addBearsGame(date, opponent, location, kickoffTime);
      if (created) {
        showToast({
          message: `Added 🏈 ${formatBearsGameLabel(created)} (${formatShortCalendarDate(created.date)})`,
        });
      }
    },
    [addBearsGame, showToast]
  );

  const handleUpdateBearsGame = useCallback(
    (
      gameId: string,
      updates: {
        date: string;
        opponent: string;
        location: BearsGameLocation;
        kickoffTime: string;
      }
    ) => {
      const existing = mergedBearsGames.find((g) => g.id === gameId);
      const updated = updateBearsGame(gameId, updates, existing);
      if (updated) {
        showToast({
          message: `Updated 🏈 ${formatBearsGameLabel(updated)} (${formatShortCalendarDate(updated.date)})`,
        });
      }
    },
    [mergedBearsGames, updateBearsGame, showToast]
  );

  const handleDeleteBearsGame = useCallback(
    (gameId: string) => {
      const existing = mergedBearsGames.find((g) => g.id === gameId);
      const removed = deleteBearsGame(gameId, existing);
      if (removed) {
        showToast({
          message: `Removed 🏈 ${formatBearsGameLabel(removed)} from calendar`,
        });
      }
    },
    [mergedBearsGames, deleteBearsGame, showToast]
  );

  const handleRefreshBearsSchedule = useCallback(async () => {
    const res = await refreshBearsSchedule();
    showToast({
      message: res.ok
        ? `Refreshed live Chicago Bears schedule from ESPN (${res.count} ${res.count === 1 ? 'game' : 'games'})`
        : 'Unable to reach ESPN — showing cached & built-in Bears schedule',
    });
  }, [refreshBearsSchedule, showToast]);

  const isSearching = debouncedQuery.length > 0;
  const isSeriesSection = activeSection === 'series';
  const isCalendarSection = activeSection === 'calendar';
  const isFolderSection = activeSection === 'folders';
  const isKellysShowsSection = activeSection === 'kellys_shows';

  // Client-side sort fallback for TMDB search results (TMDB /search/movie doesn't accept sort_by)
  const sortedDiscoveryMovies = useMemo(() => {
    if (!isSearching) return movies;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...movies].sort((a, b) => {
      if (sortField === 'rating') {
        return (a.voteAverage - b.voteAverage) * dir;
      }
      if (sortField === 'release_date') {
        const ad = a.usReleaseDate || '0000-00-00';
        const bd = b.usReleaseDate || '0000-00-00';
        return ad.localeCompare(bd) * dir;
      }
      return ((a.popularity ?? 0) - (b.popularity ?? 0)) * dir;
    });
  }, [movies, isSearching, sortField, sortDirection]);

  // Auto-hide movies already saved in any folder (or dismissed) unless "Show Already Saved" is toggled on
  const displayedDiscoveryMovies = useMemo(() => {
    if (showAlreadySaved) {
      return sortedDiscoveryMovies.filter((m) => !dismissedMovieIds.has(m.id));
    }
    return sortedDiscoveryMovies.filter(
      (m) => !savedMovieIds.has(m.id) && !dismissedMovieIds.has(m.id)
    );
  }, [
    sortedDiscoveryMovies,
    showAlreadySaved,
    savedMovieIds,
    dismissedMovieIds,
  ]);

  const hiddenDiscoverySavedCount = useMemo(
    () =>
      sortedDiscoveryMovies.filter(
        (m) => savedMovieIds.has(m.id) || dismissedMovieIds.has(m.id)
      ).length,
    [sortedDiscoveryMovies, savedMovieIds, dismissedMovieIds]
  );

  const hiddenSeriesSavedCount = useMemo(
    () =>
      collections.filter(
        (c) =>
          c.movies.length > 0 &&
          c.movies.every(
            (m) => savedMovieIds.has(m.id) || dismissedMovieIds.has(m.id)
          )
      ).length,
    [collections, savedMovieIds, dismissedMovieIds]
  );

  const visibleSeriesCount = showAlreadySaved
    ? collections.length
    : collections.length - hiddenSeriesSavedCount;

  const activeSectionMeta =
    NAV_SECTIONS.find((s) => s.id === activeSection) ?? NAV_SECTIONS[0];
  const currentBrowseMeta =
    BROWSE_TABS.find((t) => t.id === browseTab) ?? BROWSE_TABS[0];
  const currentHolidayMeta =
    HOLIDAY_CATEGORIES.find((h) => h.id === holidayCategory) ??
    HOLIDAY_CATEGORIES[0];

  let discoveryHeading = activeSectionMeta.title;
  if (isSearching) {
    discoveryHeading = isSeriesSection
      ? `Movie series matching “${debouncedQuery}”`
      : `US movie results for “${debouncedQuery}”`;
  } else if (activeSection === 'discover') {
    discoveryHeading = currentBrowseMeta.label;
  } else if (activeSection === 'holidays') {
    discoveryHeading =
      holidayCategory === 'all'
        ? 'US Holiday Movies'
        : `${currentHolidayMeta.label} Movies (US)`;
  }

  const selectedMoviePrimary = selectedMovie
    ? getPrimarySavedEntry(selectedMovie.itemKey)
    : null;

  const allDiscoveryMoviesHidden =
    !showAlreadySaved &&
    sortedDiscoveryMovies.length > 0 &&
    displayedDiscoveryMovies.length === 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#08121E] text-slate-100">
      {/* Top Header: Brand on Left, Synced Pill + Sync Settings + Import/Export JSON on Right */}
      <Header
        syncStatus={syncStatus}
        onOpenSyncSettings={() => setIsSyncModalOpen(true)}
        onExportJson={handleExportJson}
        onImportJsonFile={handleImportJsonFile}
        onResetHome={handleResetHome}
      />

      {/* Always-Visible Persistent View & Folder Tabs Bar directly below Header */}
      <PersistentTabBar
        activeSection={activeSection}
        activeFolderId={activeFolder?.id ?? null}
        folders={folders}
        kellysShowsCount={kellysShows.length}
        onSelectDiscoveryTab={handleSelectDiscoveryTab}
        onSelectFolderTab={handleSelectFolderTab}
        onSelectKellysShowsTab={handleSelectKellysShowsTab}
        onCreateFolder={handleCreateFolderFromTabBar}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:px-8 space-y-4">
        {isFolderSection && activeFolder ? (
          <FoldersView
            activeFolder={activeFolder}
            allFolders={folders}
            genres={genres}
            providers={providers}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            getFoldersForItem={getFoldersForItem}
            getIsPinnedAnywhere={getIsPinnedAnywhere}
            onRenameFolder={(id, newName, accent) => {
              renameFolder(id, newName, accent);
              showToast({ message: `Renamed folder to “${newName.trim()}”` });
            }}
            onDeleteFolder={handleDeleteCustomFolder}
            onTogglePin={togglePinItem}
            onMoveToTop={moveItemToTop}
            onMoveStep={moveItemStep}
            onReorderDrag={reorderItemByDrag}
            onTogglePinGroup={togglePinGroup}
            onMoveGroupToTop={moveGroupToTop}
            onReorderBlocks={reorderFolderBlocks}
            onHydrateCollectionRefs={hydrateFolderCollectionRefs}
            onQuickMoveFromFolder={handleQuickMoveFromFolder}
            onDeleteItem={handleDeleteItem}
            onBulkMove={handleBulkMove}
            onBulkDelete={handleBulkDelete}
            onExportCsv={handleExportCsv}
            onSelectMovie={setSelectedMovie}
            onNavigateDiscovery={handleSelectDiscoveryTab}
          />
        ) : isCalendarSection ? (
          <CalendarView
            folders={folders}
            activeShows={allActiveShows}
            scheduledDates={scheduledDates}
            birthdays={birthdays}
            bearsGames={mergedBearsGames}
            bearsSyncStatus={bearsSyncStatus}
            bearsLastSyncedAt={bearsLastSyncedAt}
            providers={providers}
            onSetSlot={setCalendarSlot}
            onClearSlot={clearCalendarSlot}
            onClearDay={clearCalendarDay}
            onSetShowSlot={setCalendarShowSlot}
            onUpdateShowSlotEpisode={updateCalendarShowEpisode}
            onToggleShowSlotWatched={handleToggleCalendarShowWatched}
            onClearShowSlot={clearCalendarShowSlot}
            onSwitchDayToMovies={switchCalendarDayToMovies}
            onSwitchDayToShows={switchCalendarDayToShows}
            onAutoFillDay={autoFillCalendarDay}
            onMarkSlotWatched={handleMarkCalendarSlotWatched}
            onAddBirthday={handleAddBirthday}
            onDeleteBirthday={handleDeleteBirthday}
            onAddBearsGame={handleAddBearsGame}
            onUpdateBearsGame={handleUpdateBearsGame}
            onDeleteBearsGame={handleDeleteBearsGame}
            onRefreshBearsSchedule={handleRefreshBearsSchedule}
            onSelectMovie={setSelectedMovie}
            onNotify={(message) => showToast({ message })}
          />
        ) : isKellysShowsSection ? (
          <KellysShowsView
            shows={kellysShows}
            syncStatus={tvmazeSyncStatus}
            lastSyncedAt={kellysLastSyncedAt}
            syncError={kellysSyncError}
            onRefresh={handleRefreshKellysShows}
            onImportJsonFile={handleImportTvmazeJsonFile}
          />
        ) : (
          <>
            {/* Compact Discovery Title Line */}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  {discoveryHeading}
                </h1>
                <span className="text-xs text-slate-400">
                  {isSeriesSection
                    ? '3+ movie US franchises · curated & auto-discovered · chronological order'
                    : 'United States releases only'}
                </span>
              </div>
            </div>

            {/* Always-Open Filter, Sort & View Toolbar */}
            <FilterToolbar
              mode={isSeriesSection ? 'series' : 'discovery'}
              searchValue={searchInput}
              searchPlaceholder={
                isSeriesSection
                  ? 'Search movie series on TMDB (e.g. Twilight, Fifty Shades, Star Wars, Batman)...'
                  : 'Search or filter US movies by title (press /)...'
              }
              filters={filters}
              genres={genres}
              providers={providers}
              yearOptions={DISCOVERY_YEAR_OPTIONS}
              sortField={
                sortField === 'custom' || sortField === 'recent'
                  ? 'popularity'
                  : sortField
              }
              sortDirection={sortDirection}
              viewMode={viewMode}
              showViewToggle={!isSeriesSection}
              showHolidayDiscoverySelect={activeSection === 'holidays'}
              holidayCategory={holidayCategory}
              showDiscoverSubTabs={activeSection === 'discover'}
              browseTab={browseTab}
              activeFilterCount={activeFilterCount}
              resultCount={
                isSeriesSection
                  ? visibleSeriesCount
                  : displayedDiscoveryMovies.length
              }
              resultLabel={
                isSeriesSection
                  ? visibleSeriesCount === 1
                    ? 'collection'
                    : 'collections'
                  : displayedDiscoveryMovies.length === 1
                    ? 'movie'
                    : 'movies'
              }
              isLoading={isLoading}
              showAlreadySaved={showAlreadySaved}
              hiddenSavedCount={
                isSeriesSection
                  ? hiddenSeriesSavedCount
                  : hiddenDiscoverySavedCount
              }
              onToggleShowAlreadySaved={() =>
                setShowAlreadySaved((prev) => !prev)
              }
              batchSize={batchSize}
              onBatchSizeChange={setBatchSize}
              onSearchChange={setSearchInput}
              onClearSearch={clearSearch}
              onFilterChange={setFilterValue}
              onHolidayCategoryChange={handleSelectHolidayCategory}
              onBrowseTabChange={handleSelectBrowseTab}
              onSortFieldChange={setSortField}
              onToggleSortDirection={toggleSortDirection}
              onViewModeChange={setViewMode}
              onClearAllFilters={() => {
                resetFilters();
                clearSearch();
              }}
            />

            {/* Error State */}
            {error && !isLoading && (
              <div className="mx-auto max-w-lg rounded-xl border border-rose-500/30 bg-[#0F1D2E] p-6 text-center">
                <AlertCircle
                  className="mx-auto h-8 w-8 text-rose-400"
                  aria-hidden="true"
                />
                <h2 className="mt-3 font-display text-base font-bold text-white">
                  Unable to load US movie catalog
                </h2>
                <p className="mt-1.5 text-sm text-slate-400">{error}</p>
                <button
                  type="button"
                  onClick={retry}
                  className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-5 text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Try again</span>
                </button>
              </div>
            )}

            {/* Movie Series & Trilogies View (Single Franchise Cards -> Chronological Sub-View) */}
            {!error && isSeriesSection && (
              <MovieSeriesView
                collections={collections}
                allFolders={folders}
                genreCatalog={genres}
                savedMovieIds={savedMovieIds}
                dismissedMovieIds={dismissedMovieIds}
                showAlreadySaved={showAlreadySaved}
                onToggleShowAlreadySaved={() =>
                  setShowAlreadySaved((prev) => !prev)
                }
                onCollectionEnriched={replaceCollection}
                isLoading={isLoading}
                isLoadingMore={isLoadingMore}
                hasMore={hasMore}
                loadMoreError={loadMoreError}
                isSearching={isSearching}
                searchQuery={debouncedQuery}
                activeFilterCount={activeFilterCount}
                getFoldersForItem={getFoldersForItem}
                getIsPinnedAnywhere={getIsPinnedAnywhere}
                onSelectMovie={setSelectedMovie}
                onQuickMove={handleQuickMoveDiscovery}
                onQuickTogglePin={handleQuickTogglePin}
                onQuickDelete={handleQuickDeleteMovie}
                onDismissMovie={handleDismissMovie}
                onAddAllToFolderDirect={handleAddCollectionToFolder}
                onAddAllToFolderModal={setFolderPickerCollection}
                onLoadMore={loadMore}
                onResetFilters={resetFilters}
                onClearSearch={clearSearch}
              />
            )}

            {/* Standard Discovery Loading Skeletons */}
            {!isSeriesSection && isLoading && (
              <div
                aria-label="Loading US movies"
                className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4"
              >
                {Array.from({ length: 12 }).map((_, index) => (
                  <MovieCardSkeleton key={index} />
                ))}
              </div>
            )}

            {/* Standard Discovery Empty State (All Loaded Already Saved vs. No TMDB Matches) */}
            {!isSeriesSection &&
              !isLoading &&
              !error &&
              displayedDiscoveryMovies.length === 0 && (
                allDiscoveryMoviesHidden ? (
                  <div className="mx-auto max-w-lg rounded-xl border border-emerald-500/25 bg-[#0F1D2E] px-6 py-12 text-center">
                    <CheckCircle2
                      className="mx-auto h-9 w-9 text-emerald-400"
                      aria-hidden="true"
                    />
                    <h2 className="mt-3 font-display text-lg font-bold text-white">
                      All movies on this page are already saved
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-400">
                      Every loaded movie ({hiddenDiscoverySavedCount}) is
                      already sorted into your watchlist folders.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      {hasMore && (
                        <button
                          type="button"
                          disabled={isLoadingMore}
                          onClick={loadMore}
                          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] disabled:opacity-60"
                        >
                          {isLoadingMore ? (
                            <>
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden="true"
                              />
                              <span>Loading US movies...</span>
                            </>
                          ) : (
                            <span>Load More Movies</span>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowAlreadySaved(true)}
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/60 hover:text-white"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        <span>Show Already Saved</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto max-w-lg rounded-xl border border-white/[0.08] bg-[#0F1D2E] px-6 py-12 text-center">
                    <Film
                      className="mx-auto h-9 w-9 text-slate-500"
                      aria-hidden="true"
                    />
                    <h2 className="mt-3 font-display text-lg font-bold text-white">
                      No matching US movies found
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-400">
                      {isSearching
                        ? `No United States movies matched “${debouncedQuery}” with the current filters.`
                        : 'Try adjusting your US streaming service, genre, year, month, or MPAA rating filter.'}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      {activeFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#01B4E4] px-4 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2]"
                        >
                          Clear All Filters
                        </button>
                      )}
                      {isSearching && (
                        <button
                          type="button"
                          onClick={clearSearch}
                          className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0A1624] px-4 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  </div>
                )
              )}

            {/* Standard Discovery Populated Grid or Table */}
            {!isSeriesSection &&
              !isLoading &&
              !error &&
              displayedDiscoveryMovies.length > 0 && (
                <>
                  {viewMode === 'table' ? (
                    <MovieTableView
                      movies={displayedDiscoveryMovies}
                      allFolders={folders}
                      genreCatalog={genres}
                      getFoldersForItem={getFoldersForItem}
                      getIsPinnedAnywhere={getIsPinnedAnywhere}
                      onSelectMovie={setSelectedMovie}
                      onQuickMove={handleQuickMoveDiscovery}
                      onQuickTogglePin={handleQuickTogglePin}
                      onQuickDelete={handleQuickDeleteMovie}
                      onDismissMovie={handleDismissMovie}
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
                      {displayedDiscoveryMovies.map((movie) => (
                        <MovieCard
                          key={movie.itemKey}
                          movie={movie}
                          allFolders={folders}
                          savedFolders={getFoldersForItem(movie.itemKey)}
                          isPinnedAnywhere={getIsPinnedAnywhere(movie.itemKey)}
                          genreCatalog={genres}
                          onSelectMovie={setSelectedMovie}
                          onQuickMove={handleQuickMoveDiscovery}
                          onQuickTogglePin={handleQuickTogglePin}
                          onQuickDelete={handleQuickDeleteMovie}
                          onDismissMovie={handleDismissMovie}
                        />
                      ))}
                    </div>
                  )}

                  <InfiniteScrollSentinel
                    hasMore={hasMore}
                    isLoading={isLoading}
                    isLoadingMore={isLoadingMore}
                    itemCount={displayedDiscoveryMovies.length}
                    hasError={Boolean(loadMoreError)}
                    label="Load More Movies"
                    loadingLabel="Loading more US movies..."
                    onLoadMore={loadMore}
                  />
                </>
              )}
          </>
        )}
      </main>

      {/* Quiet Attribution Footer */}
      <footer className="mt-10 border-t border-white/[0.06] py-5">
        <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>
            ReelTrack · United States movie releases, MPAA ratings, and US watch
            availability
          </p>
          <p>
            Movie data powered by{' '}
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
            >
              TMDB
            </a>{' '}
            · US streaming availability via JustWatch
          </p>
        </div>
      </footer>

      {/* Movie Details & Trailer Modal (with Cast & Editable Watched Date / Holiday Tag) */}
      <MovieDetailsModal
        movie={selectedMovie}
        allFolders={folders}
        savedFolders={
          selectedMovie ? getFoldersForItem(selectedMovie.itemKey) : []
        }
        savedEntry={selectedMoviePrimary?.entry ?? null}
        onClose={() => setSelectedMovie(null)}
        onQuickMove={(movie, targetFolderId) => {
          if (isFolderSection && activeFolder) {
            handleQuickMoveFromFolder(movie, targetFolderId, activeFolder.id);
          } else {
            handleQuickMoveDiscovery(movie, targetFolderId);
          }
        }}
        onUpdateMetadata={(movie, updates) => {
          updateMovieMetadataGlobal(movie, updates);
          showToast({
            message: `Updated tracking info for “${movie.title}”`,
          });
        }}
        onDeleteMovie={(movie) => {
          handleDeleteItem(movie.itemKey);
          setSelectedMovie(null);
        }}
        onMovieDetailsLoaded={(fullDetails) => {
          if (fullDetails.runtime && fullDetails.runtime > 0) {
            hydrateSavedMovieRuntimes(
              new Map([[fullDetails.id, fullDetails.runtime]])
            );
          }
        }}
      />

      {/* Batch Franchise Folder Picker Modal ("Add All to Folder" in Movie Series) */}
      <FolderPickerModal
        movie={null}
        batchCollection={folderPickerCollection}
        folders={folders}
        onClose={() => setFolderPickerCollection(null)}
        onToggleFolder={toggleItemInFolder}
        onAddCollectionToFolder={handleAddCollectionToFolder}
        onUpdateMetadata={updateItemMetadata}
        onCreateAndAdd={(name, accent, movie) => {
          const created = createFolder(name, accent);
          if (created) addItemToFolder(created.id, movie);
        }}
        onCreateAndAddCollection={handleCreateFolderAndAddCollection}
      />

      {/* Google Sheets Sync & Settings Modal */}
      <SyncSettingsModal
        isOpen={isSyncModalOpen}
        webAppUrl={webAppUrl}
        tvmazeWebAppUrl={tvmazeWebAppUrl}
        syncStatus={syncStatus}
        tvmazeSyncStatus={tvmazeSyncStatus}
        lastSyncedAt={lastSyncedAt}
        syncError={syncError}
        folders={folders}
        totalSyncRowCount={totalSyncRowCount}
        calendarEventCount={Object.keys(scheduledDates).length}
        birthdayCount={birthdays.length}
        dismissedCount={dismissedIds.length}
        kellysShowsCount={kellysShows.length}
        onClose={() => setIsSyncModalOpen(false)}
        onSaveUrl={(url) => {
          updateWebAppUrl(url);
          showToast({ message: 'Saved Google Sheets Web App URL' });
        }}
        onResetUrl={() => {
          resetWebAppUrl();
          showToast({ message: 'Reset Web App URL to default' });
        }}
        onSaveTvmazeUrl={(url) => {
          updateTvmazeWebAppUrl(url);
          void refreshKellysShows(url);
          showToast({ message: 'Saved TVmaze Sheet Web App URL & refreshing' });
        }}
        onResetTvmazeUrl={() => {
          resetTvmazeWebAppUrl();
          void refreshKellysShows();
          showToast({ message: 'Reset TVmaze Web App URL to default' });
        }}
        onClearDismissed={handleClearDismissedMovies}
        onPullNow={handlePullNow}
        onForcePush={handleForcePush}
      />

      {/* Ephemeral Toast with optional 5-second Undo */}
      <Toast
        toastKey={toast?.id}
        message={toast?.message ?? null}
        actionLabel={toast?.actionLabel}
        onAction={toast?.onAction}
        onDismiss={dismissToast}
      />
    </div>
  );
}

