import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SHEETS_WEB_APP_URL } from '../config/tmdb';
import {
  buildFolderCsv,
  generateFolderId,
  hydrateCalendarState,
  hydrateDismissedIds,
  hydrateFolderList,
  loadCalendarFromStorage,
  loadDismissedIdsFromStorage,
  loadFoldersFromStorage,
  loadSheetsWebAppUrl,
  normalizeFolderItems,
  saveCalendarToStorage,
  saveDismissedIdsToStorage,
  saveFoldersToStorage,
  saveSheetsWebAppUrl,
} from '../services/folderStorage';
import {
  deserializeCalendarFromSheetPayload,
  deserializeDismissedIdsFromSheetPayload,
  deserializeSheetPayloadToFolders,
  pullMoviesFromSheet,
  pushMoviesToSheet,
  serializeFoldersToSheetPayload,
} from '../services/sheetsSync';
import {
  cacheMovieRuntime,
  fetchMovieRuntimesBatch,
  getCachedMovieRuntime,
} from '../services/tmdb';
import {
  buildScheduledShowSlot,
  computeNextEpisodeForShowInDay,
  DEFAULT_BEARS_GAMES,
  DEFAULT_CALENDAR_BIRTHDAYS,
  isBearsGameCountedAsWatched,
  normalizeBirthdayMatchKey,
} from '../utils/calendarDates';
import {
  buildMajorCrimesBackfillPlan,
  type MajorCrimesBackfillResult,
} from '../utils/majorCrimesBackfill';
import type {
  BearsGame,
  BearsGameLocation,
  CalendarBirthday,
  CalendarDayMode,
  CalendarSyncState,
  EnrichedMovie,
  FolderAccent,
  MovieCollectionRef,
  SavedFolderItem,
  ScheduledDayPlan,
  ScheduledMovieSlot,
  ScheduledShowSlot,
  SyncStatus,
  TvmazeShow,
  WatchlistFolder,
} from '../types/movie';

export interface DeletedItemBackup {
  title: string;
  entries: Array<{
    folderId: string;
    entry: SavedFolderItem;
  }>;
}

export interface QuickMoveUndoData {
  itemKey: string;
  targetFolderId: string;
  previousEntries: Array<{
    folderId: string;
    entry: SavedFolderItem;
  }>;
}

export interface BulkMoveUndoData {
  sourceFolderId: string;
  targetFolderId: string;
  movedEntries: SavedFolderItem[];
  addedTargetKeys: string[];
}

export interface MoveCalendarItemResult {
  ok: boolean;
  reason?:
    | 'same_date'
    | 'invalid_date'
    | 'not_found'
    | 'duplicate'
    | 'target_full';
  title?: string;
  fromDateKey: string;
  toDateKey: string;
}

function deriveCalendarDayMode(
  slots: Array<ScheduledMovieSlot | null>,
  showSlots: Array<ScheduledShowSlot | null>
): CalendarDayMode | undefined {
  const hasMovies = slots.some(Boolean);
  const hasShows = showSlots.some(Boolean);
  if (hasMovies && hasShows) return 'mixed';
  if (hasShows) return 'shows';
  if (hasMovies) return 'movies';
  return undefined;
}

function findFirstOpenCalendarSlot(
  slots: Array<ScheduledMovieSlot | null>,
  showSlots: Array<ScheduledShowSlot | null>
): number {
  for (let i = 0; i < 3; i++) {
    if (!slots[i] && !showSlots[i]) return i;
  }
  return -1;
}

function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function useFolders() {
  const [folders, setFolders] = useState<WatchlistFolder[]>(() =>
    loadFoldersFromStorage()
  );
  const [calendarState, setCalendarState] = useState<CalendarSyncState>(() =>
    loadCalendarFromStorage()
  );
  const [dismissedIds, setDismissedIds] = useState<number[]>(() =>
    loadDismissedIdsFromStorage()
  );
  const [webAppUrl, setWebAppUrl] = useState<string>(() =>
    loadSheetsWebAppUrl()
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [hasCompletedInitialPull, setHasCompletedInitialPull] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Refs to coordinate debounced auto-push cleanly without stale closures or pull->push loops
  const foldersRef = useRef<WatchlistFolder[]>(folders);
  foldersRef.current = folders;

  const calendarRef = useRef<CalendarSyncState>(calendarState);
  calendarRef.current = calendarState;

  const dismissedIdsRef = useRef<number[]>(dismissedIds);
  dismissedIdsRef.current = dismissedIds;

  const webAppUrlRef = useRef<string>(webAppUrl);
  webAppUrlRef.current = webAppUrl;

  const pushTimerRef = useRef<number | null>(null);
  const activePullAbortRef = useRef<AbortController | null>(null);
  const activePushAbortRef = useRef<AbortController | null>(null);
  const mutationEpochRef = useRef<number>(0);

  // Always persist latest folders, calendar & dismissedIds to localStorage immediately
  useEffect(() => {
    saveFoldersToStorage(folders);
  }, [folders]);

  useEffect(() => {
    saveCalendarToStorage(calendarState);
  }, [calendarState]);

  useEffect(() => {
    saveDismissedIdsToStorage(dismissedIds);
  }, [dismissedIds]);

  const executePush = useCallback(
    async (
      targetFolders: WatchlistFolder[],
      targetCalendar: CalendarSyncState,
      targetDismissedIds: number[],
      targetUrl: string
    ) => {
      if (!targetUrl.trim()) return false;

      // Never allow a stale background pull or an older push to overwrite this save
      activePullAbortRef.current?.abort();
      activePullAbortRef.current = null;
      activePushAbortRef.current?.abort();

      const controller = new AbortController();
      activePushAbortRef.current = controller;
      const pushEpoch = mutationEpochRef.current;

      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const payload = serializeFoldersToSheetPayload(
          targetFolders,
          targetCalendar,
          targetDismissedIds
        );
        await pushMoviesToSheet(targetUrl, payload, controller.signal);
        if (
          !controller.signal.aborted &&
          mutationEpochRef.current === pushEpoch
        ) {
          setSyncStatus('synced');
          setLastSyncedAt(new Date().toISOString());
          setSyncError(null);
        }
        return true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return false;
        }
        if (mutationEpochRef.current === pushEpoch) {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Unable to save changes to Google Sheets.'
          );
        }
        return false;
      } finally {
        if (activePushAbortRef.current === controller) {
          activePushAbortRef.current = null;
        }
      }
    },
    []
  );

  // Debounced auto-save (1000ms) triggered on non-destructive folder/card/calendar/dismissal mutations
  const scheduleDebouncedPush = useCallback(() => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
    }
    setSyncStatus('syncing');
    pushTimerRef.current = window.setTimeout(() => {
      pushTimerRef.current = null;
      void executePush(
        foldersRef.current,
        calendarRef.current,
        dismissedIdsRef.current,
        webAppUrlRef.current
      );
    }, 1000);
  }, [executePush]);

  const pullFromSheet = useCallback(async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl ?? webAppUrlRef.current).trim();
    if (!targetUrl) return false;

    // Cancel any pending debounced push so remote pull isn't overwritten immediately
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }

    activePullAbortRef.current?.abort();
    const controller = new AbortController();
    activePullAbortRef.current = controller;
    const pullStartEpoch = mutationEpochRef.current;

    setSyncStatus('syncing');
    setSyncError(null);

    try {
      const rawData = await pullMoviesFromSheet(targetUrl, controller.signal);
      // If a local mutation (such as a delete or dismiss) occurred while this pull was in flight,
      // discard the stale pull response so deleted/hidden items never reappear.
      if (
        controller.signal.aborted ||
        mutationEpochRef.current !== pullStartEpoch
      ) {
        return false;
      }

      const hydrated = deserializeSheetPayloadToFolders(
        rawData,
        foldersRef.current
      );
      const hydratedCalendar = deserializeCalendarFromSheetPayload(
        rawData,
        calendarRef.current
      );
      const hydratedDismissed = deserializeDismissedIdsFromSheetPayload(
        rawData,
        dismissedIdsRef.current
      );

      foldersRef.current = hydrated;
      saveFoldersToStorage(hydrated);
      setFolders(hydrated);

      calendarRef.current = hydratedCalendar;
      saveCalendarToStorage(hydratedCalendar);
      setCalendarState(hydratedCalendar);

      dismissedIdsRef.current = hydratedDismissed;
      saveDismissedIdsToStorage(hydratedDismissed);
      setDismissedIds(hydratedDismissed);

      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      setSyncError(null);
      return true;
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        mutationEpochRef.current !== pullStartEpoch
      ) {
        return false;
      }
      setSyncStatus('error');
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Unable to pull data from Google Sheets.'
      );
      return false;
    } finally {
      if (activePullAbortRef.current === controller) {
        activePullAbortRef.current = null;
      }
    }
  }, []);

  const forcePushToSheet = useCallback(async () => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    return executePush(
      foldersRef.current,
      calendarRef.current,
      dismissedIdsRef.current,
      webAppUrlRef.current
    );
  }, [executePush]);

  // Auto-pull immediately when the app opens
  useEffect(() => {
    let active = true;
    void pullFromSheet().finally(() => {
      if (active) setHasCompletedInitialPull(true);
    });
    return () => {
      active = false;
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
      }
      activePullAbortRef.current?.abort();
      activePushAbortRef.current?.abort();
    };
  }, [pullFromSheet]);

  const updateWebAppUrl = useCallback((nextUrl: string) => {
    const saved = saveSheetsWebAppUrl(nextUrl);
    setWebAppUrl(saved);
    webAppUrlRef.current = saved;
    return saved;
  }, []);

  const resetWebAppUrl = useCallback(() => {
    const saved = saveSheetsWebAppUrl(DEFAULT_SHEETS_WEB_APP_URL);
    setWebAppUrl(saved);
    webAppUrlRef.current = saved;
    return saved;
  }, []);

  // Helper to apply a folder state mutation synchronously, cancel any in-flight background pull,
  // immediately persist to localStorage, and either push right away or schedule a 1s debounced POST.
  const mutateFolders = useCallback(
    (
      updater: (prev: WatchlistFolder[]) => WatchlistFolder[],
      options?: { immediateSync?: boolean }
    ) => {
      mutationEpochRef.current += 1;

      // Cancel any in-flight background pull immediately so it can never overwrite this change
      activePullAbortRef.current?.abort();
      activePullAbortRef.current = null;

      const next = updater(foldersRef.current);
      foldersRef.current = next;
      saveFoldersToStorage(next);
      setFolders(next);

      if (options?.immediateSync) {
        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
        void executePush(
          next,
          calendarRef.current,
          dismissedIdsRef.current,
          webAppUrlRef.current
        );
      } else {
        scheduleDebouncedPush();
      }
    },
    [executePush, scheduleDebouncedPush]
  );

  // Helper to apply a calendar state mutation synchronously and sync with Google Sheets.
  const mutateCalendar = useCallback(
    (
      updater: (prev: CalendarSyncState) => CalendarSyncState,
      options?: { immediateSync?: boolean }
    ) => {
      mutationEpochRef.current += 1;
      activePullAbortRef.current?.abort();
      activePullAbortRef.current = null;

      const next = updater(calendarRef.current);
      calendarRef.current = next;
      saveCalendarToStorage(next);
      setCalendarState(next);

      if (options?.immediateSync) {
        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
        void executePush(
          foldersRef.current,
          next,
          dismissedIdsRef.current,
          webAppUrlRef.current
        );
      } else {
        scheduleDebouncedPush();
      }
    },
    [executePush, scheduleDebouncedPush]
  );

  // Helper to apply a dismissedIds mutation synchronously and sync with Google Sheets.
  const mutateDismissedIds = useCallback(
    (
      updater: (prev: number[]) => number[],
      options?: { immediateSync?: boolean }
    ) => {
      mutationEpochRef.current += 1;
      activePullAbortRef.current?.abort();
      activePullAbortRef.current = null;

      const next = hydrateDismissedIds(updater(dismissedIdsRef.current));
      dismissedIdsRef.current = next;
      saveDismissedIdsToStorage(next);
      setDismissedIds(next);

      if (options?.immediateSync) {
        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
        void executePush(
          foldersRef.current,
          calendarRef.current,
          next,
          webAppUrlRef.current
        );
      } else {
        scheduleDebouncedPush();
      }
    },
    [executePush, scheduleDebouncedPush]
  );

  // Helper to atomically update folders, calendar, and optional dismissedIds in one push.
  const mutateFoldersAndCalendar = useCallback(
    (
      foldersUpdater: (prev: WatchlistFolder[]) => WatchlistFolder[],
      calendarUpdater: (prev: CalendarSyncState) => CalendarSyncState,
      options?: {
        immediateSync?: boolean;
        dismissedUpdater?: (prev: number[]) => number[];
      }
    ) => {
      mutationEpochRef.current += 1;
      activePullAbortRef.current?.abort();
      activePullAbortRef.current = null;

      const nextFolders = foldersUpdater(foldersRef.current);
      const nextCalendar = calendarUpdater(calendarRef.current);
      const nextDismissed = options?.dismissedUpdater
        ? hydrateDismissedIds(options.dismissedUpdater(dismissedIdsRef.current))
        : dismissedIdsRef.current;

      foldersRef.current = nextFolders;
      saveFoldersToStorage(nextFolders);
      setFolders(nextFolders);

      calendarRef.current = nextCalendar;
      saveCalendarToStorage(nextCalendar);
      setCalendarState(nextCalendar);

      if (options?.dismissedUpdater) {
        dismissedIdsRef.current = nextDismissed;
        saveDismissedIdsToStorage(nextDismissed);
        setDismissedIds(nextDismissed);
      }

      if (options?.immediateSync) {
        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
        void executePush(
          nextFolders,
          nextCalendar,
          nextDismissed,
          webAppUrlRef.current
        );
      } else {
        scheduleDebouncedPush();
      }
    },
    [executePush, scheduleDebouncedPush]
  );

  const createFolder = useCallback(
    (name: string, accent: FolderAccent = 'cyan'): WatchlistFolder | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;

      const now = new Date().toISOString();
      const newFolder: WatchlistFolder = {
        id: generateFolderId(trimmed),
        name: trimmed,
        accent,
        isDefault: false,
        createdAt: now,
        updatedAt: now,
        items: [],
      };

      mutateFolders((prev) => [...prev, newFolder]);
      return newFolder;
    },
    [mutateFolders]
  );

  const renameFolder = useCallback(
    (folderId: string, newName: string, newAccent?: FolderAccent) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      mutateFolders((prev) =>
        prev.map((folder) =>
          folder.id === folderId
            ? {
                ...folder,
                name: trimmed,
                accent: newAccent ?? folder.accent,
                updatedAt: new Date().toISOString(),
              }
            : folder
        )
      );
    },
    [mutateFolders]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      mutateFolders(
        (prev) =>
          prev.filter((folder) => folder.id !== folderId || folder.isDefault),
        { immediateSync: true }
      );
    },
    [mutateFolders]
  );

  const buildNewSavedEntry = (
    movie: EnrichedMovie,
    folder: WatchlistFolder,
    extra?: { watchedDate?: string; holiday?: string }
  ): SavedFolderItem => {
    const now = new Date().toISOString();
    const isWatchedFolder = folder.id === 'watched' || folder.name.toLowerCase() === 'watched';
    const existingRuntime =
      typeof movie.runtime === 'number' && movie.runtime > 0
        ? Math.round(movie.runtime)
        : null;
    if (existingRuntime) {
      cacheMovieRuntime(movie.id, existingRuntime);
    }
    const cachedRuntime = existingRuntime ?? getCachedMovieRuntime(movie.id) ?? null;
    const movieWithRuntime: EnrichedMovie =
      cachedRuntime && movie.runtime !== cachedRuntime
        ? { ...movie, runtime: cachedRuntime }
        : movie;

    return {
      itemKey: movieWithRuntime.itemKey,
      addedAt: now,
      updatedAt: now,
      pinned: false,
      sortOrder: -1, // Placed at top of unpinned items upon normalize
      watchedDate:
        extra?.watchedDate !== undefined
          ? extra.watchedDate
          : isWatchedFolder
            ? getTodayISO()
            : '',
      holiday: extra?.holiday ?? '',
      item: movieWithRuntime,
    };
  };

  const toggleItemInFolder = useCallback(
    (
      folderId: string,
      movie: EnrichedMovie,
      extra?: { watchedDate?: string; holiday?: string }
    ): boolean => {
      const currentFolder = foldersRef.current.find((f) => f.id === folderId);
      const alreadyExists = Boolean(
        currentFolder?.items.some((entry) => entry.itemKey === movie.itemKey)
      );

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const now = new Date().toISOString();
          if (alreadyExists) {
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems(
                folder.items.filter((entry) => entry.itemKey !== movie.itemKey)
              ),
            };
          }
          const newEntry = buildNewSavedEntry(movie, folder, extra);
          const pinned = folder.items.filter((i) => i.pinned);
          const unpinned = folder.items.filter((i) => !i.pinned);
          const nextItems = [...pinned, newEntry, ...unpinned].map((it, idx) => ({
            ...it,
            sortOrder: idx,
          }));
          return {
            ...folder,
            updatedAt: now,
            items: nextItems,
          };
        })
      );
      return !alreadyExists;
    },
    [mutateFolders]
  );

  const addItemToFolder = useCallback(
    (
      folderId: string,
      movie: EnrichedMovie,
      extra?: { watchedDate?: string; holiday?: string }
    ) => {
      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          if (folder.items.some((entry) => entry.itemKey === movie.itemKey)) {
            return folder;
          }
          const now = new Date().toISOString();
          const newEntry = buildNewSavedEntry(movie, folder, extra);
          const pinned = folder.items.filter((i) => i.pinned);
          const unpinned = folder.items.filter((i) => !i.pinned);
          const nextItems = [...pinned, newEntry, ...unpinned].map((it, idx) => ({
            ...it,
            sortOrder: idx,
          }));
          return {
            ...folder,
            updatedAt: now,
            items: nextItems,
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Batch-adds multiple movies (e.g. an entire Movie Series franchise in chronological order)
   * into a folder in one atomic state update + single debounced Google Sheets sync.
   * Returns both the count and exact itemKeys newly added so Undo can cleanly reverse it.
   */
  const addMultipleItemsToFolder = useCallback(
    (
      folderId: string,
      movies: EnrichedMovie[],
      extra?: { watchedDate?: string; holiday?: string }
    ): { addedCount: number; addedItemKeys: string[] } => {
      const targetFolder = foldersRef.current.find((f) => f.id === folderId);
      if (!targetFolder || movies.length === 0) {
        return { addedCount: 0, addedItemKeys: [] };
      }

      const existingKeys = new Set(targetFolder.items.map((e) => e.itemKey));
      const newMovies = movies.filter((m) => !existingKeys.has(m.itemKey));
      if (newMovies.length === 0) {
        return { addedCount: 0, addedItemKeys: [] };
      }

      const addedItemKeys = newMovies.map((m) => m.itemKey);

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const now = new Date().toISOString();
          const currentKeys = new Set(folder.items.map((e) => e.itemKey));
          const toAdd = movies
            .filter((m) => !currentKeys.has(m.itemKey))
            .map((movie) => buildNewSavedEntry(movie, folder, extra));

          if (toAdd.length === 0) return folder;

          const pinned = folder.items.filter((i) => i.pinned);
          const unpinned = folder.items.filter((i) => !i.pinned);
          // Preserve chronological order of the added franchise at the top of unpinned items
          const nextItems = [...pinned, ...toAdd, ...unpinned].map(
            (it, idx) => ({
              ...it,
              sortOrder: idx,
            })
          );
          return {
            ...folder,
            updatedAt: now,
            items: nextItems,
          };
        })
      );

      return { addedCount: addedItemKeys.length, addedItemKeys };
    },
    [mutateFolders]
  );

  const removeItemsFromFolder = useCallback(
    (folderId: string, itemKeys: string[]) => {
      if (itemKeys.length === 0) return;
      const removeSet = new Set(itemKeys);
      mutateFolders(
        (prev) =>
          prev.map((folder) => {
            if (folder.id !== folderId) return folder;
            const hadAny = folder.items.some((e) => removeSet.has(e.itemKey));
            if (!hadAny) return folder;
            return {
              ...folder,
              updatedAt: new Date().toISOString(),
              items: normalizeFolderItems(
                folder.items.filter((entry) => !removeSet.has(entry.itemKey))
              ),
            };
          }),
        { immediateSync: true }
      );
    },
    [mutateFolders]
  );

  const removeItemFromFolder = useCallback(
    (folderId: string, itemKey: string) => {
      mutateFolders(
        (prev) =>
          prev.map((folder) => {
            if (folder.id !== folderId) return folder;
            return {
              ...folder,
              updatedAt: new Date().toISOString(),
              items: normalizeFolderItems(
                folder.items.filter((entry) => entry.itemKey !== itemKey)
              ),
            };
          }),
        { immediateSync: true }
      );
    },
    [mutateFolders]
  );

  /**
   * Permanently removes a movie across all saved folders immediately, pushes the updated
   * list to Google Sheets right away, and returns a backup snapshot so the Undo toast can restore it.
   */
  const permanentlyDeleteItem = useCallback(
    (itemKey: string): DeletedItemBackup | null => {
      const entries: DeletedItemBackup['entries'] = [];
      let title = '';

      for (const folder of foldersRef.current) {
        const match = folder.items.find((entry) => entry.itemKey === itemKey);
        if (match) {
          entries.push({ folderId: folder.id, entry: match });
          if (!title) title = match.item.title;
        }
      }

      if (entries.length === 0) return null;

      mutateFolders(
        (prev) =>
          prev.map((folder) => {
            const hadItem = folder.items.some((e) => e.itemKey === itemKey);
            if (!hadItem) return folder;
            return {
              ...folder,
              updatedAt: new Date().toISOString(),
              items: normalizeFolderItems(
                folder.items.filter((entry) => entry.itemKey !== itemKey)
              ),
            };
          }),
        { immediateSync: true }
      );

      return { title, entries };
    },
    [mutateFolders]
  );

  const restoreDeletedItem = useCallback(
    (backup: DeletedItemBackup) => {
      const now = new Date().toISOString();
      const mapByFolder = new Map<string, SavedFolderItem>(
        backup.entries.map((e) => [e.folderId, e.entry])
      );

      mutateFolders(
        (prev) =>
          prev.map((folder) => {
            const restored = mapByFolder.get(folder.id);
            if (!restored) return folder;
            if (folder.items.some((e) => e.itemKey === restored.itemKey)) {
              return folder;
            }
            const combined = [...folder.items, { ...restored, updatedAt: now }];
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems(combined),
            };
          }),
        { immediateSync: true }
      );
    },
    [mutateFolders]
  );

  /**
   * Toggle Pin to Top (`pinned: true/false`).
   * Pinned items lock at the top of the folder and can be reordered among themselves.
   */
  const togglePinItem = useCallback(
    (folderId: string, itemKey: string) => {
      const now = new Date().toISOString();
      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const target = folder.items.find((e) => e.itemKey === itemKey);
          if (!target) return folder;

          const nextPinned = !target.pinned;
          const others = folder.items.filter((e) => e.itemKey !== itemKey);
          const pinnedOthers = others.filter((e) => e.pinned);
          const unpinnedOthers = others.filter((e) => !e.pinned);

          const updatedTarget: SavedFolderItem = {
            ...target,
            pinned: nextPinned,
            updatedAt: now,
          };

          const ordered = nextPinned
            ? [updatedTarget, ...pinnedOthers, ...unpinnedOthers]
            : [...pinnedOthers, updatedTarget, ...unpinnedOthers];

          return {
            ...folder,
            updatedAt: now,
            items: ordered.map((item, idx) => ({ ...item, sortOrder: idx })),
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Immediately moves an item to position #1 within its section:
   * - If pinned: index 0 (very top of pinned group)
   * - If unpinned: top of the unpinned list (right after pinned items, or index 0 if none pinned)
   */
  const moveItemToTop = useCallback(
    (folderId: string, itemKey: string) => {
      const now = new Date().toISOString();
      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const target = folder.items.find((e) => e.itemKey === itemKey);
          if (!target) return folder;

          const updatedTarget: SavedFolderItem = { ...target, updatedAt: now };
          const pinned = folder.items.filter(
            (e) => e.pinned && e.itemKey !== itemKey
          );
          const unpinned = folder.items.filter(
            (e) => !e.pinned && e.itemKey !== itemKey
          );

          const ordered = target.pinned
            ? [updatedTarget, ...pinned, ...unpinned]
            : [...pinned, updatedTarget, ...unpinned];

          return {
            ...folder,
            updatedAt: now,
            items: ordered.map((item, idx) => ({ ...item, sortOrder: idx })),
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Moves an item one slot up or down within its pin group (pinned or unpinned).
   */
  const moveItemStep = useCallback(
    (folderId: string, itemKey: string, direction: 'up' | 'down') => {
      const now = new Date().toISOString();
      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const pinned = folder.items.filter((e) => e.pinned);
          const unpinned = folder.items.filter((e) => !e.pinned);

          const inPinned = pinned.some((e) => e.itemKey === itemKey);
          const group = inPinned ? [...pinned] : [...unpinned];
          const currentIndex = group.findIndex((e) => e.itemKey === itemKey);
          if (currentIndex === -1) return folder;

          const targetIndex =
            direction === 'up' ? currentIndex - 1 : currentIndex + 1;
          if (targetIndex < 0 || targetIndex >= group.length) return folder;

          const [moved] = group.splice(currentIndex, 1);
          group.splice(targetIndex, 0, { ...moved, updatedAt: now });

          const ordered = inPinned
            ? [...group, ...unpinned]
            : [...pinned, ...group];

          return {
            ...folder,
            updatedAt: now,
            items: ordered.map((item, idx) => ({ ...item, sortOrder: idx })),
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Drag-and-drop reorder within a folder while keeping pinned cards locked above unpinned cards.
   */
  const reorderItemByDrag = useCallback(
    (folderId: string, sourceKey: string, targetKey: string) => {
      if (sourceKey === targetKey) return;
      const now = new Date().toISOString();

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const source = folder.items.find((e) => e.itemKey === sourceKey);
          const target = folder.items.find((e) => e.itemKey === targetKey);
          if (!source || !target) return folder;

          const pinned = folder.items.filter((e) => e.pinned);
          const unpinned = folder.items.filter((e) => !e.pinned);

          let nextPinned = [...pinned];
          let nextUnpinned = [...unpinned];

          if (source.pinned) {
            const fromIdx = nextPinned.findIndex((e) => e.itemKey === sourceKey);
            const [moved] = nextPinned.splice(fromIdx, 1);
            const updatedMoved = { ...moved, updatedAt: now };

            if (target.pinned) {
              const toIdx = nextPinned.findIndex((e) => e.itemKey === targetKey);
              nextPinned.splice(toIdx >= 0 ? toIdx : nextPinned.length, 0, updatedMoved);
            } else {
              // Dropped onto unpinned area -> keep pinned, place at end of pinned group
              nextPinned.push(updatedMoved);
            }
          } else {
            const fromIdx = nextUnpinned.findIndex((e) => e.itemKey === sourceKey);
            const [moved] = nextUnpinned.splice(fromIdx, 1);
            const updatedMoved = { ...moved, updatedAt: now };

            if (!target.pinned) {
              const toIdx = nextUnpinned.findIndex((e) => e.itemKey === targetKey);
              nextUnpinned.splice(toIdx >= 0 ? toIdx : nextUnpinned.length, 0, updatedMoved);
            } else {
              // Dropped onto pinned area -> keep unpinned, snap to top of unpinned list
              nextUnpinned.unshift(updatedMoved);
            }
          }

          const ordered = [...nextPinned, ...nextUnpinned].map((item, idx) => ({
            ...item,
            sortOrder: idx,
          }));

          return {
            ...folder,
            updatedAt: now,
            items: ordered,
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Atomically pins or unpins a group of items (e.g. an entire Franchise Card in "15th")
   * and syncs the updated order to Google Sheets.
   */
  const togglePinGroup = useCallback(
    (folderId: string, itemKeys: string[]) => {
      if (itemKeys.length === 0) return;
      const keySet = new Set(itemKeys);
      const now = new Date().toISOString();

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const groupEntries = folder.items.filter((e) => keySet.has(e.itemKey));
          if (groupEntries.length === 0) return folder;

          const allPinned = groupEntries.every((e) => e.pinned);
          const nextPinned = !allPinned;

          const updatedGroup = groupEntries.map((e) => ({
            ...e,
            pinned: nextPinned,
            updatedAt: now,
          }));
          const others = folder.items.filter((e) => !keySet.has(e.itemKey));
          const pinnedOthers = others.filter((e) => e.pinned);
          const unpinnedOthers = others.filter((e) => !e.pinned);

          const ordered = nextPinned
            ? [...updatedGroup, ...pinnedOthers, ...unpinnedOthers]
            : [...pinnedOthers, ...updatedGroup, ...unpinnedOthers];

          return {
            ...folder,
            updatedAt: now,
            items: ordered.map((item, idx) => ({ ...item, sortOrder: idx })),
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Moves an entire group of items (e.g. a Franchise Card in "15th") to position #1
   * within its pin section and syncs to Google Sheets.
   */
  const moveGroupToTop = useCallback(
    (folderId: string, itemKeys: string[]) => {
      if (itemKeys.length === 0) return;
      const keySet = new Set(itemKeys);
      const now = new Date().toISOString();

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const groupEntries = folder.items
            .filter((e) => keySet.has(e.itemKey))
            .map((e) => ({ ...e, updatedAt: now }));
          if (groupEntries.length === 0) return folder;

          const isGroupPinned = groupEntries.some((e) => e.pinned);
          const others = folder.items.filter((e) => !keySet.has(e.itemKey));
          const pinnedOthers = others.filter((e) => e.pinned);
          const unpinnedOthers = others.filter((e) => !e.pinned);

          const ordered = isGroupPinned
            ? [
                ...groupEntries.map((e) => ({ ...e, pinned: true })),
                ...pinnedOthers,
                ...unpinnedOthers,
              ]
            : [
                ...pinnedOthers,
                ...groupEntries.map((e) => ({ ...e, pinned: false })),
                ...unpinnedOthers,
              ];

          return {
            ...folder,
            updatedAt: now,
            items: ordered.map((item, idx) => ({ ...item, sortOrder: idx })),
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Reorders mixed Franchise Cards and Standalone Movie Cards in a folder (e.g. "15th")
   * from an ordered sequence of itemKey blocks while keeping pinned items above unpinned items.
   */
  const reorderFolderBlocks = useCallback(
    (folderId: string, orderedBlockKeys: string[][]) => {
      if (orderedBlockKeys.length === 0) return;
      const now = new Date().toISOString();

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const entryByKey = new Map(folder.items.map((e) => [e.itemKey, e]));
          const placedKeys = new Set<string>();
          const pinnedOrdered: SavedFolderItem[] = [];
          const unpinnedOrdered: SavedFolderItem[] = [];

          for (const block of orderedBlockKeys) {
            const blockEntries = block
              .map((k) => entryByKey.get(k))
              .filter((e): e is SavedFolderItem => Boolean(e));
            if (blockEntries.length === 0) continue;

            const blockPinned = blockEntries.some((e) => e.pinned);
            for (const entry of blockEntries) {
              placedKeys.add(entry.itemKey);
              const updated = { ...entry, pinned: blockPinned, updatedAt: now };
              if (blockPinned) {
                pinnedOrdered.push(updated);
              } else {
                unpinnedOrdered.push(updated);
              }
            }
          }

          // Preserve any items not currently visible (e.g. filtered out) in their pin section
          for (const entry of folder.items) {
            if (placedKeys.has(entry.itemKey)) continue;
            if (entry.pinned) {
              pinnedOrdered.push(entry);
            } else {
              unpinnedOrdered.push(entry);
            }
          }

          const finalItems = [...pinnedOrdered, ...unpinnedOrdered].map(
            (item, idx) => ({ ...item, sortOrder: idx })
          );

          return {
            ...folder,
            updatedAt: now,
            items: finalItems,
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Silently caches resolved TMDB `belongs_to_collection` metadata onto saved items
   * in localStorage without triggering an unnecessary Google Sheets write.
   */
  const hydrateFolderCollectionRefs = useCallback(
    (folderId: string, refsMap: Map<number, MovieCollectionRef | null>) => {
      if (refsMap.size === 0) return;
      setFolders((prev) => {
        let changed = false;
        const next = prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          const nextItems = folder.items.map((entry) => {
            if (entry.item.belongsToCollection) return entry;
            const resolved = refsMap.get(entry.item.id);
            if (!resolved) return entry;
            changed = true;
            return {
              ...entry,
              item: {
                ...entry.item,
                belongsToCollection: resolved,
              },
            };
          });
          return changed ? { ...folder, items: nextItems } : folder;
        });
        if (changed) {
          foldersRef.current = next;
          saveFoldersToStorage(next);
          return next;
        }
        return prev;
      });
    },
    []
  );

  /**
   * Caches resolved TMDB `runtime` (in minutes) onto scheduled calendar slots in state & localStorage
   * (and optionally triggers a debounced Google Sheets push when new runtimes are hydrated).
   */
  const hydrateCalendarSlotRuntimes = useCallback(
    (
      runtimesMap: Map<number, number | null>,
      options?: { syncToSheet?: boolean }
    ) => {
      if (runtimesMap.size === 0) return;
      let didChange = false;
      setCalendarState((prev) => {
        let changed = false;
        const nextScheduled: Record<string, ScheduledDayPlan> = {};

        for (const [dateKey, plan] of Object.entries(prev.scheduledDates)) {
          let planChanged = false;
          const nextSlots = plan.slots.map((slot) => {
            if (!slot) return null;
            const hasSlotRuntime =
              typeof slot.runtime === 'number' && slot.runtime > 0;
            const hasSnapshotRuntime =
              !slot.movieSnapshot ||
              (typeof slot.movieSnapshot.runtime === 'number' &&
                slot.movieSnapshot.runtime > 0);
            if (hasSlotRuntime && hasSnapshotRuntime) {
              return slot;
            }
            const resolved = runtimesMap.get(slot.movieId);
            if (!resolved || resolved <= 0) return slot;
            const rounded = Math.round(resolved);
            planChanged = true;
            changed = true;
            return {
              ...slot,
              runtime: rounded,
              movieSnapshot: slot.movieSnapshot
                ? { ...slot.movieSnapshot, runtime: rounded }
                : undefined,
            };
          });

          nextScheduled[dateKey] = planChanged
            ? { ...plan, slots: nextSlots }
            : plan;
        }

        if (changed) {
          didChange = true;
          const nextState: CalendarSyncState = {
            ...prev,
            scheduledDates: nextScheduled,
          };
          calendarRef.current = nextState;
          saveCalendarToStorage(nextState);
          return nextState;
        }
        return prev;
      });

      if (didChange && options?.syncToSheet) {
        scheduleDebouncedPush();
      }
    },
    [scheduleDebouncedPush]
  );

  /**
   * Caches resolved TMDB `runtime` (in minutes) onto saved folder items (and matching calendar slots)
   * in state & localStorage so cards and calendar totals immediately show movie length without re-fetching.
   */
  const hydrateSavedMovieRuntimes = useCallback(
    (runtimesMap: Map<number, number | null>) => {
      if (runtimesMap.size === 0) return;
      setFolders((prev) => {
        let changed = false;
        const next = prev.map((folder) => {
          let folderChanged = false;
          const nextItems = folder.items.map((entry) => {
            if (typeof entry.item.runtime === 'number' && entry.item.runtime > 0) {
              return entry;
            }
            const resolved = runtimesMap.get(entry.item.id);
            if (!resolved || resolved <= 0) return entry;
            folderChanged = true;
            changed = true;
            return {
              ...entry,
              item: {
                ...entry.item,
                runtime: Math.round(resolved),
              },
            };
          });
          return folderChanged ? { ...folder, items: nextItems } : folder;
        });
        if (changed) {
          foldersRef.current = next;
          saveFoldersToStorage(next);
          return next;
        }
        return prev;
      });
      hydrateCalendarSlotRuntimes(runtimesMap);
    },
    [hydrateCalendarSlotRuntimes]
  );

  // Track movie IDs we've already resolved/attempted this session so missing-runtime
  // unreleased titles are never re-requested in a loop.
  const attemptedRuntimeIdsRef = useRef<Set<number>>(new Set());
  const attemptedCalendarRuntimeIdsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const missingIds: number[] = [];
    for (const folder of folders) {
      for (const entry of folder.items) {
        const id = entry.item.id;
        if (
          id > 0 &&
          (!entry.item.runtime || entry.item.runtime <= 0) &&
          !attemptedRuntimeIdsRef.current.has(id)
        ) {
          missingIds.push(id);
        }
      }
    }

    if (missingIds.length === 0) return;
    const uniqueMissing = Array.from(new Set(missingIds));
    uniqueMissing.forEach((id) => attemptedRuntimeIdsRef.current.add(id));

    const controller = new AbortController();
    fetchMovieRuntimesBatch(uniqueMissing, controller.signal)
      .then((runtimesMap) => {
        if (!controller.signal.aborted) {
          hydrateSavedMovieRuntimes(runtimesMap);
        }
      })
      .catch(() => {
        // Allow retry later if request was aborted or transient network error occurred
        uniqueMissing.forEach((id) => attemptedRuntimeIdsRef.current.delete(id));
      });

    return () => controller.abort();
  }, [folders, hydrateSavedMovieRuntimes]);

  // Automatically fetch & cache runtime for any scheduled calendar movies missing runtime
  useEffect(() => {
    const cachedHits = new Map<number, number | null>();
    const missingIds: number[] = [];

    for (const plan of Object.values(calendarState.scheduledDates)) {
      for (const slot of plan.slots) {
        if (!slot || slot.movieId <= 0) continue;
        if (typeof slot.runtime === 'number' && slot.runtime > 0) continue;

        const fromSnapshot = slot.movieSnapshot?.runtime;
        if (typeof fromSnapshot === 'number' && fromSnapshot > 0) {
          cachedHits.set(slot.movieId, Math.round(fromSnapshot));
          continue;
        }

        const cached = getCachedMovieRuntime(slot.movieId);
        if (typeof cached === 'number' && cached > 0) {
          cachedHits.set(slot.movieId, Math.round(cached));
          continue;
        }

        if (!attemptedCalendarRuntimeIdsRef.current.has(slot.movieId)) {
          missingIds.push(slot.movieId);
        }
      }
    }

    if (cachedHits.size > 0) {
      hydrateCalendarSlotRuntimes(cachedHits, { syncToSheet: true });
    }

    if (missingIds.length === 0) return;
    const uniqueMissing = Array.from(new Set(missingIds));
    uniqueMissing.forEach((id) => attemptedCalendarRuntimeIdsRef.current.add(id));

    const controller = new AbortController();
    fetchMovieRuntimesBatch(uniqueMissing, controller.signal)
      .then((runtimesMap) => {
        if (!controller.signal.aborted) {
          hydrateCalendarSlotRuntimes(runtimesMap, { syncToSheet: true });
          hydrateSavedMovieRuntimes(runtimesMap);
        }
      })
      .catch(() => {
        uniqueMissing.forEach((id) =>
          attemptedCalendarRuntimeIdsRef.current.delete(id)
        );
      });

    return () => controller.abort();
  }, [
    calendarState.scheduledDates,
    hydrateCalendarSlotRuntimes,
    hydrateSavedMovieRuntimes,
  ]);

  /**
   * Updates `watchedDate` or `holiday` tag on a saved folder entry and triggers sync.
   */
  const updateItemMetadata = useCallback(
    (
      folderId: string,
      itemKey: string,
      updates: { watchedDate?: string; holiday?: string }
    ) => {
      const now = new Date().toISOString();
      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== folderId) return folder;
          return {
            ...folder,
            updatedAt: now,
            items: folder.items.map((entry) =>
              entry.itemKey === itemKey
                ? {
                    ...entry,
                    watchedDate:
                      updates.watchedDate !== undefined
                        ? updates.watchedDate
                        : entry.watchedDate,
                    holiday:
                      updates.holiday !== undefined
                        ? updates.holiday
                        : entry.holiday,
                    updatedAt: now,
                  }
                : entry
            ),
          };
        })
      );
    },
    [mutateFolders]
  );

  /**
   * 1-click Folder Quick-Move directly from any movie card or table row:
   * - If `sourceFolderId` is provided: moves the movie from `sourceFolderId` to `targetFolderId`
   *   preserving its metadata (watchedDate, holiday, pinned).
   * - If outside a folder view: adds or moves the movie cleanly into `targetFolderId`.
   * Returns an exact `undoData` snapshot so Undo reverses the action cleanly and syncs to Sheets.
   */
  const quickMoveMovie = useCallback(
    (
      movie: EnrichedMovie,
      targetFolderId: string,
      sourceFolderId?: string
    ): {
      targetFolderName: string;
      sourceFolderName: string | null;
      moved: boolean;
      wasAlreadySaved: boolean;
      undoData: QuickMoveUndoData | null;
    } => {
      const targetFolder = foldersRef.current.find(
        (f) => f.id === targetFolderId
      );
      if (!targetFolder) {
        return {
          targetFolderName: 'Folder',
          sourceFolderName: null,
          moved: false,
          wasAlreadySaved: false,
          undoData: null,
        };
      }
      if (sourceFolderId && sourceFolderId === targetFolderId) {
        return {
          targetFolderName: targetFolder.name,
          sourceFolderName: targetFolder.name,
          moved: false,
          wasAlreadySaved: true,
          undoData: null,
        };
      }

      const sourceFolderName = sourceFolderId
        ? foldersRef.current.find((f) => f.id === sourceFolderId)?.name ?? null
        : null;

      // Capture exact pre-move state for lossless Undo
      const previousEntries: QuickMoveUndoData['previousEntries'] = [];
      for (const folder of foldersRef.current) {
        const match = folder.items.find((e) => e.itemKey === movie.itemKey);
        if (match) {
          previousEntries.push({ folderId: folder.id, entry: match });
        }
      }

      const now = new Date().toISOString();
      const isTargetWatched =
        targetFolder.id === 'watched' ||
        targetFolder.name.toLowerCase() === 'watched';

      mutateFolders((prev) => {
        let carried: SavedFolderItem | null = null;
        if (sourceFolderId) {
          carried =
            prev
              .find((f) => f.id === sourceFolderId)
              ?.items.find((e) => e.itemKey === movie.itemKey) ?? null;
        } else {
          for (const f of prev) {
            const found = f.items.find((e) => e.itemKey === movie.itemKey);
            if (found) {
              carried = found;
              break;
            }
          }
        }

        return prev.map((folder) => {
          const shouldRemove = sourceFolderId
            ? folder.id === sourceFolderId
            : folder.id !== targetFolderId;

          if (shouldRemove) {
            const hadItem = folder.items.some(
              (e) => e.itemKey === movie.itemKey
            );
            if (!hadItem) return folder;
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems(
                folder.items.filter((e) => e.itemKey !== movie.itemKey)
              ),
            };
          }

          if (folder.id === targetFolderId) {
            if (folder.items.some((e) => e.itemKey === movie.itemKey)) {
              return folder;
            }
            const nextEntry: SavedFolderItem = carried
              ? {
                  ...carried,
                  item: movie,
                  updatedAt: now,
                  watchedDate:
                    carried.watchedDate || (isTargetWatched ? getTodayISO() : ''),
                }
              : buildNewSavedEntry(movie, folder);

            const pinned = folder.items.filter((i) => i.pinned);
            const unpinned = folder.items.filter((i) => !i.pinned);
            const nextItems = nextEntry.pinned
              ? [nextEntry, ...pinned, ...unpinned]
              : [...pinned, nextEntry, ...unpinned];

            return {
              ...folder,
              updatedAt: now,
              items: nextItems.map((it, idx) => ({ ...it, sortOrder: idx })),
            };
          }

          return folder;
        });
      });

      return {
        targetFolderName: targetFolder.name,
        sourceFolderName,
        moved: true,
        wasAlreadySaved: previousEntries.length > 0,
        undoData: {
          itemKey: movie.itemKey,
          targetFolderId,
          previousEntries,
        },
      };
    },
    [mutateFolders]
  );

  /**
   * Reverses a single quick-add or folder-to-folder move, restoring the exact
   * prior folder membership & order (or removing the movie completely if it was newly added).
   */
  const undoQuickMove = useCallback(
    (undoData: QuickMoveUndoData) => {
      const now = new Date().toISOString();
      const prevByFolder = new Map<string, SavedFolderItem>(
        undoData.previousEntries.map((p) => [p.folderId, p.entry])
      );

      mutateFolders((prev) =>
        prev.map((folder) => {
          const prevEntry = prevByFolder.get(folder.id);
          const hasCurrently = folder.items.some(
            (e) => e.itemKey === undoData.itemKey
          );

          if (prevEntry) {
            if (hasCurrently) {
              return {
                ...folder,
                updatedAt: now,
                items: normalizeFolderItems(
                  folder.items.map((e) =>
                    e.itemKey === undoData.itemKey
                      ? { ...prevEntry, updatedAt: now }
                      : e
                  )
                ),
              };
            }
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems([
                ...folder.items,
                { ...prevEntry, updatedAt: now },
              ]),
            };
          }

          if (hasCurrently && folder.id === undoData.targetFolderId) {
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems(
                folder.items.filter((e) => e.itemKey !== undoData.itemKey)
              ),
            };
          }

          return folder;
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Quick-Pin directly from any card overlay:
   * - Inside a folder: toggles pin in that folder.
   * - Outside a folder: if saved in a folder, toggles pin in its saved folder(s);
   *   if not yet saved anywhere, saves it to "Want" as pinned and returns undo data.
   */
  const togglePinMovieQuick = useCallback(
    (
      movie: EnrichedMovie,
      currentFolderId?: string
    ): {
      pinned: boolean;
      folderName: string;
      newlyAddedFolderId?: string;
    } => {
      if (currentFolderId) {
        const folder = foldersRef.current.find((f) => f.id === currentFolderId);
        const existing = folder?.items.find((e) => e.itemKey === movie.itemKey);
        togglePinItem(currentFolderId, movie.itemKey);
        return {
          pinned: !existing?.pinned,
          folderName: folder?.name ?? 'Folder',
        };
      }

      const savedIn = foldersRef.current.find((f) =>
        f.items.some((e) => e.itemKey === movie.itemKey)
      );

      if (savedIn) {
        const existing = savedIn.items.find((e) => e.itemKey === movie.itemKey);
        togglePinItem(savedIn.id, movie.itemKey);
        return { pinned: !existing?.pinned, folderName: savedIn.name };
      }

      // Not saved anywhere yet -> save to "Want" as pinned
      const defaultFolder =
        foldersRef.current.find((f) => f.id === 'want') ??
        foldersRef.current[0];
      if (!defaultFolder) return { pinned: false, folderName: 'Want' };

      const now = new Date().toISOString();
      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id !== defaultFolder.id) return folder;
          const entry: SavedFolderItem = {
            ...buildNewSavedEntry(movie, folder),
            pinned: true,
          };
          const nextItems = [entry, ...folder.items].map((it, idx) => ({
            ...it,
            sortOrder: idx,
          }));
          return {
            ...folder,
            updatedAt: now,
            items: nextItems,
          };
        })
      );

      return {
        pinned: true,
        folderName: defaultFolder.name,
        newlyAddedFolderId: defaultFolder.id,
      };
    },
    [mutateFolders, togglePinItem]
  );

  /**
   * Bulk move selected items from `sourceFolderId` to `targetFolderId` in one atomic update.
   * Returns count + exact Undo snapshot.
   */
  const bulkMoveItems = useCallback(
    (
      sourceFolderId: string,
      itemKeys: string[],
      targetFolderId: string
    ): { count: number; undoData: BulkMoveUndoData | null } => {
      if (sourceFolderId === targetFolderId || itemKeys.length === 0) {
        return { count: 0, undoData: null };
      }
      const source = foldersRef.current.find((f) => f.id === sourceFolderId);
      const target = foldersRef.current.find((f) => f.id === targetFolderId);
      if (!source || !target) return { count: 0, undoData: null };

      const keySet = new Set(itemKeys);
      const entriesToMove = source.items.filter((e) => keySet.has(e.itemKey));
      if (entriesToMove.length === 0) return { count: 0, undoData: null };

      const existingTargetKeys = new Set(target.items.map((e) => e.itemKey));
      const addedTargetKeys = entriesToMove
        .filter((e) => !existingTargetKeys.has(e.itemKey))
        .map((e) => e.itemKey);

      const now = new Date().toISOString();
      const isTargetWatched =
        target.id === 'watched' || target.name.toLowerCase() === 'watched';

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id === sourceFolderId) {
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems(
                folder.items.filter((e) => !keySet.has(e.itemKey))
              ),
            };
          }
          if (folder.id === targetFolderId) {
            const currentTargetKeys = new Set(
              folder.items.map((e) => e.itemKey)
            );
            const freshEntries = entriesToMove
              .filter((e) => !currentTargetKeys.has(e.itemKey))
              .map((e) => ({
                ...e,
                updatedAt: now,
                watchedDate:
                  e.watchedDate || (isTargetWatched ? getTodayISO() : ''),
              }));

            const pinned = folder.items.filter((i) => i.pinned);
            const unpinned = folder.items.filter((i) => !i.pinned);
            const freshPinned = freshEntries.filter((i) => i.pinned);
            const freshUnpinned = freshEntries.filter((i) => !i.pinned);
            const ordered = [
              ...freshPinned,
              ...pinned,
              ...freshUnpinned,
              ...unpinned,
            ].map((it, idx) => ({ ...it, sortOrder: idx }));

            return {
              ...folder,
              updatedAt: now,
              items: ordered,
            };
          }
          return folder;
        })
      );

      return {
        count: entriesToMove.length,
        undoData: {
          sourceFolderId,
          targetFolderId,
          movedEntries: entriesToMove,
          addedTargetKeys,
        },
      };
    },
    [mutateFolders]
  );

  const undoBulkMove = useCallback(
    (undoData: BulkMoveUndoData) => {
      const now = new Date().toISOString();
      const removeFromTargetSet = new Set(undoData.addedTargetKeys);

      mutateFolders((prev) =>
        prev.map((folder) => {
          if (folder.id === undoData.targetFolderId) {
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems(
                folder.items.filter((e) => !removeFromTargetSet.has(e.itemKey))
              ),
            };
          }
          if (folder.id === undoData.sourceFolderId) {
            const existingKeys = new Set(folder.items.map((e) => e.itemKey));
            const restored = undoData.movedEntries
              .filter((e) => !existingKeys.has(e.itemKey))
              .map((e) => ({ ...e, updatedAt: now }));
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems([...folder.items, ...restored]),
            };
          }
          return folder;
        })
      );
    },
    [mutateFolders]
  );

  /**
   * Bulk delete selected items permanently across all folders, returning backups for Undo.
   */
  const bulkDeleteItems = useCallback(
    (itemKeys: string[]): DeletedItemBackup[] => {
      if (itemKeys.length === 0) return [];
      const keySet = new Set(itemKeys);
      const backupsByKey = new Map<string, DeletedItemBackup>();

      for (const folder of foldersRef.current) {
        for (const entry of folder.items) {
          if (keySet.has(entry.itemKey)) {
            const existing = backupsByKey.get(entry.itemKey);
            if (existing) {
              existing.entries.push({ folderId: folder.id, entry });
            } else {
              backupsByKey.set(entry.itemKey, {
                title: entry.item.title,
                entries: [{ folderId: folder.id, entry }],
              });
            }
          }
        }
      }

      const backups = Array.from(backupsByKey.values());
      if (backups.length === 0) return [];

      const now = new Date().toISOString();
      mutateFolders(
        (prev) =>
          prev.map((folder) => {
            const hasAny = folder.items.some((e) => keySet.has(e.itemKey));
            if (!hasAny) return folder;
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems(
                folder.items.filter((e) => !keySet.has(e.itemKey))
              ),
            };
          }),
        { immediateSync: true }
      );

      return backups;
    },
    [mutateFolders]
  );

  const restoreMultipleDeletedItems = useCallback(
    (backups: DeletedItemBackup[]) => {
      if (backups.length === 0) return;
      const now = new Date().toISOString();
      const additionsByFolder = new Map<string, SavedFolderItem[]>();

      for (const backup of backups) {
        for (const { folderId, entry } of backup.entries) {
          const list = additionsByFolder.get(folderId) ?? [];
          list.push({ ...entry, updatedAt: now });
          additionsByFolder.set(folderId, list);
        }
      }

      mutateFolders(
        (prev) =>
          prev.map((folder) => {
            const additions = additionsByFolder.get(folder.id);
            if (!additions || additions.length === 0) return folder;
            const existingKeys = new Set(folder.items.map((e) => e.itemKey));
            const uniqueAdds = additions.filter(
              (e) => !existingKeys.has(e.itemKey)
            );
            if (uniqueAdds.length === 0) return folder;
            return {
              ...folder,
              updatedAt: now,
              items: normalizeFolderItems([...folder.items, ...uniqueAdds]),
            };
          }),
        { immediateSync: true }
      );
    },
    [mutateFolders]
  );

  /**
   * Updates watchedDate / holiday metadata for a movie across all folders containing it
   * (or saves it into Watched / Holidays automatically if not yet saved in any folder).
   */
  const updateMovieMetadataGlobal = useCallback(
    (
      movie: EnrichedMovie,
      updates: { watchedDate?: string; holiday?: string }
    ) => {
      const now = new Date().toISOString();
      const existsAnywhere = foldersRef.current.some((f) =>
        f.items.some((e) => e.itemKey === movie.itemKey)
      );

      if (!existsAnywhere) {
        const autoFolderId =
          updates.holiday && updates.holiday.trim()
            ? 'holidays'
            : updates.watchedDate
              ? 'watched'
              : 'want';
        addItemToFolder(autoFolderId, movie, updates);
        return;
      }

      mutateFolders((prev) =>
        prev.map((folder) => {
          const hasMovie = folder.items.some(
            (e) => e.itemKey === movie.itemKey
          );
          if (!hasMovie) return folder;
          return {
            ...folder,
            updatedAt: now,
            items: folder.items.map((entry) =>
              entry.itemKey === movie.itemKey
                ? {
                    ...entry,
                    watchedDate:
                      updates.watchedDate !== undefined
                        ? updates.watchedDate
                        : entry.watchedDate,
                    holiday:
                      updates.holiday !== undefined
                        ? updates.holiday
                        : entry.holiday,
                    updatedAt: now,
                  }
                : entry
            ),
          };
        })
      );
    },
    [addItemToFolder, mutateFolders]
  );

  const getFoldersForItem = useCallback(
    (itemKey: string): WatchlistFolder[] => {
      return folders.filter((folder) =>
        folder.items.some((entry) => entry.itemKey === itemKey)
      );
    },
    [folders]
  );

  const getSavedEntryForItem = useCallback(
    (folderId: string, itemKey: string): SavedFolderItem | undefined => {
      return folders
        .find((f) => f.id === folderId)
        ?.items.find((entry) => entry.itemKey === itemKey);
    },
    [folders]
  );

  const getPrimarySavedEntry = useCallback(
    (
      itemKey: string
    ): { folder: WatchlistFolder; entry: SavedFolderItem } | null => {
      for (const folder of folders) {
        const entry = folder.items.find((e) => e.itemKey === itemKey);
        if (entry) return { folder, entry };
      }
      return null;
    },
    [folders]
  );

  const exportFolderCsv = useCallback((folder: WatchlistFolder) => {
    const csv = buildFolderCsv(folder);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = folder.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    a.href = url;
    a.download = `movie-and-tv-tracker-${safeName || 'folder'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  /**
   * Calendar: build a ScheduledMovieSlot snapshot from an EnrichedMovie,
   * preserving `runtime` (in minutes) from the movie or runtime cache.
   */
  const buildScheduledSlot = (
    movie: EnrichedMovie,
    sourceFolderId?: string,
    watchedAlready = false,
    watchedDate?: string
  ): ScheduledMovieSlot => {
    const cachedRuntime = getCachedMovieRuntime(movie.id);
    const resolvedRuntime =
      typeof movie.runtime === 'number' && movie.runtime > 0
        ? Math.round(movie.runtime)
        : typeof cachedRuntime === 'number' && cachedRuntime > 0
          ? Math.round(cachedRuntime)
          : null;
    if (resolvedRuntime !== null) {
      cacheMovieRuntime(movie.id, resolvedRuntime);
    }

    const movieSnapshot =
      resolvedRuntime !== null && movie.runtime !== resolvedRuntime
        ? { ...movie, runtime: resolvedRuntime }
        : movie;

    return {
      movieId: movie.id,
      itemKey: movie.itemKey,
      title: movie.title,
      posterPath: movie.posterPath,
      usReleaseDate: movie.usReleaseDate,
      mpaRating: movie.mpaRating,
      voteAverage: Number(movie.voteAverage.toFixed(1)),
      runtime: resolvedRuntime,
      watched: watchedAlready,
      watchedDate: watchedDate || undefined,
      sourceFolderId,
      movieSnapshot,
    };
  };

  /**
   * Assigns a movie to a specific slot (0, 1, or 2) on `dateKey` (YYYY-MM-DD),
   * preserving any TV show episodes scheduled in the other slots on the same day.
   */
  const setCalendarSlot = useCallback(
    (
      dateKey: string,
      slotIndex: number,
      movie: EnrichedMovie,
      sourceFolderId?: string
    ) => {
      if (slotIndex < 0 || slotIndex > 2) return;
      const now = new Date().toISOString();
      const watchedFolder = foldersRef.current.find((f) => f.id === 'watched');
      const watchedEntry = watchedFolder?.items.find(
        (e) => e.itemKey === movie.itemKey
      );

      mutateCalendar((prev) => {
        const existingPlan = prev.scheduledDates[dateKey];
        const nextSlots: Array<ScheduledMovieSlot | null> = [
          existingPlan?.slots[0] ?? null,
          existingPlan?.slots[1] ?? null,
          existingPlan?.slots[2] ?? null,
        ];
        const nextShowSlots: Array<ScheduledShowSlot | null> = [
          existingPlan?.showSlots?.[0] ?? null,
          existingPlan?.showSlots?.[1] ?? null,
          existingPlan?.showSlots?.[2] ?? null,
        ];

        // If this movie is already in another slot on the same day, clear the duplicate slot
        for (let i = 0; i < 3; i++) {
          if (i !== slotIndex && nextSlots[i]?.itemKey === movie.itemKey) {
            nextSlots[i] = null;
          }
        }

        // Replace only this slot index (clears any TV show previously in this exact slot)
        nextShowSlots[slotIndex] = null;
        nextSlots[slotIndex] = buildScheduledSlot(
          movie,
          sourceFolderId,
          Boolean(watchedEntry),
          watchedEntry?.watchedDate || undefined
        );

        const hasAnyShows = nextShowSlots.some(Boolean);
        return {
          ...prev,
          scheduledDates: {
            ...prev.scheduledDates,
            [dateKey]: {
              date: dateKey,
              mode: deriveCalendarDayMode(nextSlots, nextShowSlots),
              slots: nextSlots,
              showSlots: hasAnyShows ? nextShowSlots : undefined,
              updatedAt: now,
            },
          },
        };
      });
    },
    [mutateCalendar]
  );

  /**
   * Clears a single movie slot (0, 1, or 2) on `dateKey` while preserving any
   * TV shows in the other slots, and syncs immediately.
   */
  const clearCalendarSlot = useCallback(
    (dateKey: string, slotIndex: number) => {
      if (slotIndex < 0 || slotIndex > 2) return;
      const now = new Date().toISOString();

      mutateCalendar(
        (prev) => {
          const existingPlan = prev.scheduledDates[dateKey];
          if (!existingPlan) return prev;
          const nextSlots: Array<ScheduledMovieSlot | null> = [
            existingPlan.slots[0] ?? null,
            existingPlan.slots[1] ?? null,
            existingPlan.slots[2] ?? null,
          ];
          nextSlots[slotIndex] = null;

          const existingShowSlots: Array<ScheduledShowSlot | null> = [
            existingPlan.showSlots?.[0] ?? null,
            existingPlan.showSlots?.[1] ?? null,
            existingPlan.showSlots?.[2] ?? null,
          ];
          const hasAnyMovies = nextSlots.some(Boolean);
          const hasAnyShows = existingShowSlots.some(Boolean);

          const nextScheduled = { ...prev.scheduledDates };
          if (!hasAnyMovies && !hasAnyShows) {
            delete nextScheduled[dateKey];
          } else {
            nextScheduled[dateKey] = {
              date: dateKey,
              mode: deriveCalendarDayMode(nextSlots, existingShowSlots),
              slots: nextSlots,
              showSlots: hasAnyShows ? existingShowSlots : undefined,
              updatedAt: now,
            };
          }

          return {
            ...prev,
            scheduledDates: nextScheduled,
          };
        },
        { immediateSync: true }
      );
    },
    [mutateCalendar]
  );

  /**
   * Clears all 3 slots for `dateKey` (movies and TV shows) and syncs immediately.
   */
  const clearCalendarDay = useCallback(
    (dateKey: string) => {
      mutateCalendar(
        (prev) => {
          if (!prev.scheduledDates[dateKey]) return prev;
          const nextScheduled = { ...prev.scheduledDates };
          delete nextScheduled[dateKey];
          return {
            ...prev,
            scheduledDates: nextScheduled,
          };
        },
        { immediateSync: true }
      );
    },
    [mutateCalendar]
  );

  /**
   * Manually sets a single TV show slot (0, 1, or 2) on any calendar day,
   * preserving any movies scheduled in the other slots on the same date.
   * Allows scheduling the same TV show multiple times on the same date (up to 3 slots),
   * assigning a unique `slotId` and automatically incrementing the episode number (+1)
   * when that show already exists in another slot on the same date.
   */
  const setCalendarShowSlot = useCallback(
    (dateKey: string, slotIndex: number, show: TvmazeShow) => {
      if (slotIndex < 0 || slotIndex > 2) return;
      const now = new Date().toISOString();

      mutateCalendar(
        (prev) => {
          const existingPlan = prev.scheduledDates[dateKey];
          const nextSlots: Array<ScheduledMovieSlot | null> = [
            existingPlan?.slots[0] ?? null,
            existingPlan?.slots[1] ?? null,
            existingPlan?.slots[2] ?? null,
          ];
          const nextShowSlots: Array<ScheduledShowSlot | null> = [
            existingPlan?.showSlots?.[0] ?? null,
            existingPlan?.showSlots?.[1] ?? null,
            existingPlan?.showSlots?.[2] ?? null,
          ];

          const { season, episode } = computeNextEpisodeForShowInDay(
            show,
            nextShowSlots,
            slotIndex
          );
          const uniqueSlotId = `${dateKey}-slot${slotIndex}-${Date.now().toString(36)}-${Math.random()
            .toString(36)
            .slice(2, 6)}`;

          // Replace only this slot index (clears any movie previously in this exact slot)
          nextSlots[slotIndex] = null;
          nextShowSlots[slotIndex] = buildScheduledShowSlot(show, {
            slotId: uniqueSlotId,
            season,
            episode,
            watched: false,
          });

          return {
            ...prev,
            scheduledDates: {
              ...prev.scheduledDates,
              [dateKey]: {
                date: dateKey,
                mode: deriveCalendarDayMode(nextSlots, nextShowSlots),
                slots: nextSlots,
                showSlots: nextShowSlots,
                updatedAt: now,
              },
            },
          };
        },
        { immediateSync: true }
      );
    },
    [mutateCalendar]
  );

  /**
   * Updates only the Season (`S`) and/or Episode (`E`) numbers of a single TV show slot
   * without affecting any other slots on that day, persisting locally and syncing to Sheets.
   */
  const updateCalendarShowEpisode = useCallback(
    (
      dateKey: string,
      slotIndex: number,
      updates: { season?: number | null; episode?: number | null }
    ) => {
      if (slotIndex < 0 || slotIndex > 2) return;
      const now = new Date().toISOString();

      mutateCalendar((prev) => {
        const existingPlan = prev.scheduledDates[dateKey];
        const target = existingPlan?.showSlots?.[slotIndex];
        if (!existingPlan || !target) return prev;

        const nextShowSlots: Array<ScheduledShowSlot | null> = [
          existingPlan.showSlots?.[0] ?? null,
          existingPlan.showSlots?.[1] ?? null,
          existingPlan.showSlots?.[2] ?? null,
        ];

        const normalizeVal = (val: number | null | undefined, fallback: number | null) => {
          if (val === undefined) return fallback;
          if (val === null) return null;
          const intVal = Math.trunc(val);
          return Number.isFinite(intVal) && intVal >= 1 ? intVal : 1;
        };

        nextShowSlots[slotIndex] = {
          ...target,
          season: normalizeVal(updates.season, target.season),
          episode: normalizeVal(updates.episode, target.episode),
        };

        return {
          ...prev,
          scheduledDates: {
            ...prev.scheduledDates,
            [dateKey]: {
              ...existingPlan,
              showSlots: nextShowSlots,
              updatedAt: now,
            },
          },
        };
      });
    },
    [mutateCalendar]
  );

  /**
   * Toggles the watched status on an individual scheduled TV show episode slot,
   * persists to localStorage, syncs immediately to Google Sheets, and returns the
   * updated slot metadata so caller can also update the show's tracked S/E progress.
   */
  const toggleCalendarShowWatched = useCallback(
    (
      dateKey: string,
      slotIndex: number
    ): {
      showId: number;
      name: string;
      season: number | null;
      episode: number | null;
      watched: boolean;
    } | null => {
      if (slotIndex < 0 || slotIndex > 2) return null;
      const existingPlan = calendarRef.current.scheduledDates[dateKey];
      const currentSlot = existingPlan?.showSlots?.[slotIndex];
      if (!existingPlan || !currentSlot) return null;

      const nextWatched = !Boolean(currentSlot.watched);
      const now = new Date().toISOString();

      mutateCalendar(
        (prev) => {
          const curPlan = prev.scheduledDates[dateKey];
          const target = curPlan?.showSlots?.[slotIndex];
          if (!curPlan || !target) return prev;

          const nextShowSlots: Array<ScheduledShowSlot | null> = [
            curPlan.showSlots?.[0] ?? null,
            curPlan.showSlots?.[1] ?? null,
            curPlan.showSlots?.[2] ?? null,
          ];

          nextShowSlots[slotIndex] = {
            ...target,
            watched: nextWatched,
            watchedDate: nextWatched ? dateKey : undefined,
          };

          return {
            ...prev,
            scheduledDates: {
              ...prev.scheduledDates,
              [dateKey]: {
                ...curPlan,
                showSlots: nextShowSlots,
                updatedAt: now,
              },
            },
          };
        },
        { immediateSync: true }
      );

      return {
        showId: currentSlot.showId,
        name: currentSlot.name,
        season: currentSlot.season,
        episode: currentSlot.episode,
        watched: nextWatched,
      };
    },
    [mutateCalendar]
  );

  /**
   * Removes a single manually scheduled TV show from slot 0, 1, or 2 on `dateKey`.
   * If all 3 show slots are empty, removes the empty calendar entry cleanly.
   */
  const clearCalendarShowSlot = useCallback(
    (dateKey: string, slotIndex: number) => {
      if (slotIndex < 0 || slotIndex > 2) return;
      const now = new Date().toISOString();

      mutateCalendar(
        (prev) => {
          const existingPlan = prev.scheduledDates[dateKey];
          if (!existingPlan?.showSlots) return prev;

          const nextShowSlots: Array<ScheduledShowSlot | null> = [
            existingPlan.showSlots[0] ?? null,
            existingPlan.showSlots[1] ?? null,
            existingPlan.showSlots[2] ?? null,
          ];
          nextShowSlots[slotIndex] = null;

          const existingMovieSlots: Array<ScheduledMovieSlot | null> = [
            existingPlan.slots[0] ?? null,
            existingPlan.slots[1] ?? null,
            existingPlan.slots[2] ?? null,
          ];
          const hasAnyShows = nextShowSlots.some(Boolean);
          const hasAnyMovies = existingMovieSlots.some(Boolean);
          const nextScheduled = { ...prev.scheduledDates };

          if (!hasAnyShows && !hasAnyMovies) {
            delete nextScheduled[dateKey];
          } else {
            nextScheduled[dateKey] = {
              date: dateKey,
              mode: deriveCalendarDayMode(existingMovieSlots, nextShowSlots),
              slots: existingMovieSlots,
              showSlots: hasAnyShows ? nextShowSlots : undefined,
              updatedAt: now,
            };
          }

          return {
            ...prev,
            scheduledDates: nextScheduled,
          };
        },
        { immediateSync: true }
      );
    },
    [mutateCalendar]
  );

  /**
   * Atomically moves a scheduled movie or TV show from one calendar date to another,
   * supporting mixed movie + TV show days on both source and target dates.
   * Saves immediately to localStorage and triggers an immediate Google Sheets push.
   */
  const moveCalendarItem = useCallback(
    (
      kind: 'movie' | 'show',
      fromDateKey: string,
      fromSlotIndex: number,
      toDateKey: string
    ): MoveCalendarItemResult => {
      const targetDate = toDateKey.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        return {
          ok: false,
          reason: 'invalid_date',
          fromDateKey,
          toDateKey: targetDate,
        };
      }
      if (fromDateKey === targetDate) {
        return {
          ok: false,
          reason: 'same_date',
          fromDateKey,
          toDateKey: targetDate,
        };
      }
      if (fromSlotIndex < 0 || fromSlotIndex > 2) {
        return {
          ok: false,
          reason: 'not_found',
          fromDateKey,
          toDateKey: targetDate,
        };
      }

      const currentState = calendarRef.current;
      const sourcePlan = currentState.scheduledDates[fromDateKey];
      const targetPlan = currentState.scheduledDates[targetDate] ?? null;

      const targetSlots: Array<ScheduledMovieSlot | null> = [
        targetPlan?.slots[0] ?? null,
        targetPlan?.slots[1] ?? null,
        targetPlan?.slots[2] ?? null,
      ];
      const targetShows: Array<ScheduledShowSlot | null> = [
        targetPlan?.showSlots?.[0] ?? null,
        targetPlan?.showSlots?.[1] ?? null,
        targetPlan?.showSlots?.[2] ?? null,
      ];

      if (kind === 'movie') {
        const movedMovie = sourcePlan?.slots[fromSlotIndex] ?? null;
        if (!sourcePlan || !movedMovie) {
          return {
            ok: false,
            reason: 'not_found',
            fromDateKey,
            toDateKey: targetDate,
          };
        }

        if (targetSlots.some((s) => s?.itemKey === movedMovie.itemKey)) {
          return {
            ok: false,
            reason: 'duplicate',
            title: movedMovie.title,
            fromDateKey,
            toDateKey: targetDate,
          };
        }

        const openSlotIdx = findFirstOpenCalendarSlot(targetSlots, targetShows);
        if (openSlotIdx === -1) {
          return {
            ok: false,
            reason: 'target_full',
            title: movedMovie.title,
            fromDateKey,
            toDateKey: targetDate,
          };
        }

        const now = new Date().toISOString();
        mutateCalendar(
          (prev) => {
            const curSource = prev.scheduledDates[fromDateKey];
            const curMoved = curSource?.slots[fromSlotIndex] ?? null;
            if (!curSource || !curMoved) return prev;

            const nextSourceSlots: Array<ScheduledMovieSlot | null> = [
              curSource.slots[0] ?? null,
              curSource.slots[1] ?? null,
              curSource.slots[2] ?? null,
            ];
            const nextSourceShows: Array<ScheduledShowSlot | null> = [
              curSource.showSlots?.[0] ?? null,
              curSource.showSlots?.[1] ?? null,
              curSource.showSlots?.[2] ?? null,
            ];
            nextSourceSlots[fromSlotIndex] = null;

            const curTarget = prev.scheduledDates[targetDate];
            const nextTargetSlots: Array<ScheduledMovieSlot | null> = [
              curTarget?.slots[0] ?? null,
              curTarget?.slots[1] ?? null,
              curTarget?.slots[2] ?? null,
            ];
            const nextTargetShows: Array<ScheduledShowSlot | null> = [
              curTarget?.showSlots?.[0] ?? null,
              curTarget?.showSlots?.[1] ?? null,
              curTarget?.showSlots?.[2] ?? null,
            ];
            const destIdx = findFirstOpenCalendarSlot(
              nextTargetSlots,
              nextTargetShows
            );
            if (destIdx === -1) return prev;
            nextTargetSlots[destIdx] = { ...curMoved };

            const nextScheduled = { ...prev.scheduledDates };
            const sourceHasMovies = nextSourceSlots.some(Boolean);
            const sourceHasShows = nextSourceShows.some(Boolean);
            if (!sourceHasMovies && !sourceHasShows) {
              delete nextScheduled[fromDateKey];
            } else {
              nextScheduled[fromDateKey] = {
                date: fromDateKey,
                mode: deriveCalendarDayMode(nextSourceSlots, nextSourceShows),
                slots: nextSourceSlots,
                showSlots: sourceHasShows ? nextSourceShows : undefined,
                updatedAt: now,
              };
            }

            const targetHasShows = nextTargetShows.some(Boolean);
            nextScheduled[targetDate] = {
              date: targetDate,
              mode: deriveCalendarDayMode(nextTargetSlots, nextTargetShows),
              slots: nextTargetSlots,
              showSlots: targetHasShows ? nextTargetShows : undefined,
              updatedAt: now,
            };

            return {
              ...prev,
              scheduledDates: nextScheduled,
            };
          },
          { immediateSync: true }
        );

        return {
          ok: true,
          title: movedMovie.title,
          fromDateKey,
          toDateKey: targetDate,
        };
      }

      // kind === 'show'
      const movedShow = sourcePlan?.showSlots?.[fromSlotIndex] ?? null;
      if (!sourcePlan || !movedShow) {
        return {
          ok: false,
          reason: 'not_found',
          fromDateKey,
          toDateKey: targetDate,
        };
      }

      const openShowIdx = findFirstOpenCalendarSlot(targetSlots, targetShows);
      if (openShowIdx === -1) {
        return {
          ok: false,
          reason: 'target_full',
          title: movedShow.name,
          fromDateKey,
          toDateKey: targetDate,
        };
      }

      const now = new Date().toISOString();
      mutateCalendar(
        (prev) => {
          const curSource = prev.scheduledDates[fromDateKey];
          const curMoved = curSource?.showSlots?.[fromSlotIndex] ?? null;
          if (!curSource || !curMoved) return prev;

          const nextSourceSlots: Array<ScheduledMovieSlot | null> = [
            curSource.slots[0] ?? null,
            curSource.slots[1] ?? null,
            curSource.slots[2] ?? null,
          ];
          const nextSourceShows: Array<ScheduledShowSlot | null> = [
            curSource.showSlots?.[0] ?? null,
            curSource.showSlots?.[1] ?? null,
            curSource.showSlots?.[2] ?? null,
          ];
          nextSourceShows[fromSlotIndex] = null;

          const curTarget = prev.scheduledDates[targetDate];
          const nextTargetSlots: Array<ScheduledMovieSlot | null> = [
            curTarget?.slots[0] ?? null,
            curTarget?.slots[1] ?? null,
            curTarget?.slots[2] ?? null,
          ];
          const nextTargetShows: Array<ScheduledShowSlot | null> = [
            curTarget?.showSlots?.[0] ?? null,
            curTarget?.showSlots?.[1] ?? null,
            curTarget?.showSlots?.[2] ?? null,
          ];
          const destIdx = findFirstOpenCalendarSlot(
            nextTargetSlots,
            nextTargetShows
          );
          if (destIdx === -1) return prev;

          nextTargetShows[destIdx] = {
            ...curMoved,
            slotId: `${targetDate}-slot${destIdx}-${Date.now().toString(36)}-${Math.random()
              .toString(36)
              .slice(2, 6)}`,
          };

          const nextScheduled = { ...prev.scheduledDates };
          const sourceHasMovies = nextSourceSlots.some(Boolean);
          const sourceHasShows = nextSourceShows.some(Boolean);
          if (!sourceHasMovies && !sourceHasShows) {
            delete nextScheduled[fromDateKey];
          } else {
            nextScheduled[fromDateKey] = {
              date: fromDateKey,
              mode: deriveCalendarDayMode(nextSourceSlots, nextSourceShows),
              slots: nextSourceSlots,
              showSlots: sourceHasShows ? nextSourceShows : undefined,
              updatedAt: now,
            };
          }

          nextScheduled[targetDate] = {
            date: targetDate,
            mode: deriveCalendarDayMode(nextTargetSlots, nextTargetShows),
            slots: nextTargetSlots,
            showSlots: nextTargetShows,
            updatedAt: now,
          };

          return {
            ...prev,
            scheduledDates: nextScheduled,
          };
        },
        { immediateSync: true }
      );

      return {
        ok: true,
        title: movedShow.name,
        fromDateKey,
        toDateKey: targetDate,
      };
    },
    [mutateCalendar]
  );

  /**
   * Fills any open slots (where neither a movie nor a TV show is scheduled, up to 3 total)
   * on `dateKey` with the provided movie picks in one atomic save.
   */
  const autoFillCalendarDay = useCallback(
    (
      dateKey: string,
      picks: Array<{ movie: EnrichedMovie; sourceFolderId?: string }>
    ): number => {
      if (picks.length === 0) return 0;
      const now = new Date().toISOString();
      const watchedFolder = foldersRef.current.find((f) => f.id === 'watched');
      const watchedKeys = new Set(
        watchedFolder?.items.map((e) => e.itemKey) ?? []
      );
      let filledCount = 0;

      mutateCalendar((prev) => {
        const existingPlan = prev.scheduledDates[dateKey];
        const nextSlots: Array<ScheduledMovieSlot | null> = [
          existingPlan?.slots[0] ?? null,
          existingPlan?.slots[1] ?? null,
          existingPlan?.slots[2] ?? null,
        ];
        const existingShowSlots: Array<ScheduledShowSlot | null> = [
          existingPlan?.showSlots?.[0] ?? null,
          existingPlan?.showSlots?.[1] ?? null,
          existingPlan?.showSlots?.[2] ?? null,
        ];
        const existingKeys = new Set(
          nextSlots
            .filter((s): s is ScheduledMovieSlot => Boolean(s))
            .map((s) => s.itemKey)
        );

        let pickIdx = 0;
        for (let slotIdx = 0; slotIdx < 3 && pickIdx < picks.length; slotIdx++) {
          if (nextSlots[slotIdx] || existingShowSlots[slotIdx]) continue;
          while (
            pickIdx < picks.length &&
            existingKeys.has(picks[pickIdx].movie.itemKey)
          ) {
            pickIdx++;
          }
          if (pickIdx >= picks.length) break;

          const chosen = picks[pickIdx++];
          existingKeys.add(chosen.movie.itemKey);
          nextSlots[slotIdx] = buildScheduledSlot(
            chosen.movie,
            chosen.sourceFolderId,
            watchedKeys.has(chosen.movie.itemKey)
          );
          filledCount += 1;
        }

        if (filledCount === 0) return prev;

        const hasAnyShows = existingShowSlots.some(Boolean);
        return {
          ...prev,
          scheduledDates: {
            ...prev.scheduledDates,
            [dateKey]: {
              date: dateKey,
              mode: deriveCalendarDayMode(nextSlots, existingShowSlots),
              slots: nextSlots,
              showSlots: hasAnyShows ? existingShowSlots : undefined,
              updatedAt: now,
            },
          },
        };
      });

      return filledCount;
    },
    [mutateCalendar]
  );

  /**
   * One-click Major Crimes history backfill:
   * Populates all 105 episodes (S1 E1–S6 E13) across eligible non-restricted nights,
   * marks every Major Crimes episode watched (45m each), saves to localStorage,
   * and triggers immediate Google Sheets sync.
   */
  const backfillMajorCrimesHistory = useCallback(
    (
      activeShows: TvmazeShow[],
      allBearsGames: BearsGame[]
    ): MajorCrimesBackfillResult => {
      const current = calendarRef.current;
      const planResult = buildMajorCrimesBackfillPlan({
        scheduledDates: current.scheduledDates,
        birthdays: current.birthdays,
        bearsGames: allBearsGames,
        activeShows,
      });

      if (
        planResult.addedEpisodesCount > 0 ||
        planResult.markedExistingWatchedCount > 0
      ) {
        mutateCalendar(
          (prev) => {
            const latestPlan = buildMajorCrimesBackfillPlan({
              scheduledDates: prev.scheduledDates,
              birthdays: prev.birthdays,
              bearsGames: allBearsGames,
              activeShows,
            });
            return {
              ...prev,
              scheduledDates: latestPlan.nextScheduledDates,
            };
          },
          { immediateSync: true }
        );
      }

      return planResult;
    },
    [mutateCalendar]
  );

  /**
   * One-click "Mark Watched" on any movie in a scheduled calendar day:
   * Atomically marks the calendar slot watched with `watchedDate = dateKey` AND
   * moves (or adds) the movie into the "Watched" folder with `watchedDate = dateKey`.
   */
  const markCalendarSlotWatched = useCallback(
    (
      dateKey: string,
      slotIndex: number
    ): { title: string; dateKey: string } | null => {
      const plan = calendarRef.current.scheduledDates[dateKey];
      const slot = plan?.slots[slotIndex];
      if (!slot) return null;

      // Resolve fullest EnrichedMovie available across folders or slot snapshot
      let resolvedMovie: EnrichedMovie | null = null;
      for (const folder of foldersRef.current) {
        const found = folder.items.find((e) => e.itemKey === slot.itemKey);
        if (found) {
          resolvedMovie = found.item;
          break;
        }
      }
      if (!resolvedMovie && slot.movieSnapshot) {
        resolvedMovie = slot.movieSnapshot;
      }
      if (!resolvedMovie) {
        resolvedMovie = {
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
          scorePercent:
            slot.voteAverage > 0 ? Math.round(slot.voteAverage * 10) : null,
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

      const now = new Date().toISOString();
      const movieForFolder = resolvedMovie;

      mutateFoldersAndCalendar(
        (prevFolders) => {
          let carried: SavedFolderItem | null = null;
          for (const f of prevFolders) {
            const match = f.items.find((e) => e.itemKey === slot.itemKey);
            if (match) {
              carried = match;
              break;
            }
          }

          return prevFolders.map((folder) => {
            const isWatchedFolder =
              folder.id === 'watched' ||
              folder.name.toLowerCase() === 'watched';

            if (!isWatchedFolder) {
              const hadMovie = folder.items.some(
                (e) => e.itemKey === slot.itemKey
              );
              if (!hadMovie) return folder;
              return {
                ...folder,
                updatedAt: now,
                items: normalizeFolderItems(
                  folder.items.filter((e) => e.itemKey !== slot.itemKey)
                ),
              };
            }

            const existingInWatched = folder.items.find(
              (e) => e.itemKey === slot.itemKey
            );
            if (existingInWatched) {
              return {
                ...folder,
                updatedAt: now,
                items: folder.items.map((e) =>
                  e.itemKey === slot.itemKey
                    ? { ...e, watchedDate: dateKey, updatedAt: now }
                    : e
                ),
              };
            }

            const newEntry: SavedFolderItem = carried
              ? {
                  ...carried,
                  item: movieForFolder,
                  watchedDate: dateKey,
                  updatedAt: now,
                }
              : buildNewSavedEntry(movieForFolder, folder, {
                  watchedDate: dateKey,
                });

            const pinned = folder.items.filter((i) => i.pinned);
            const unpinned = folder.items.filter((i) => !i.pinned);
            const ordered = newEntry.pinned
              ? [newEntry, ...pinned, ...unpinned]
              : [...pinned, newEntry, ...unpinned];

            return {
              ...folder,
              updatedAt: now,
              items: ordered.map((it, idx) => ({ ...it, sortOrder: idx })),
            };
          });
        },
        (prevCalendar) => {
          const curPlan = prevCalendar.scheduledDates[dateKey];
          if (!curPlan) return prevCalendar;
          const nextSlots: Array<ScheduledMovieSlot | null> = [
            curPlan.slots[0] ?? null,
            curPlan.slots[1] ?? null,
            curPlan.slots[2] ?? null,
          ];
          const curSlot = nextSlots[slotIndex];
          if (!curSlot) return prevCalendar;

          nextSlots[slotIndex] = {
            ...curSlot,
            runtime:
              typeof movieForFolder.runtime === 'number' &&
              movieForFolder.runtime > 0
                ? Math.round(movieForFolder.runtime)
                : curSlot.runtime ?? null,
            watched: true,
            watchedDate: dateKey,
            movieSnapshot: movieForFolder,
          };

          return {
            ...prevCalendar,
            scheduledDates: {
              ...prevCalendar.scheduledDates,
              [dateKey]: {
                ...curPlan,
                slots: nextSlots,
                updatedAt: now,
              },
            },
          };
        },
        { immediateSync: true }
      );

      return { title: slot.title, dateKey };
    },
    [mutateFoldersAndCalendar]
  );

  /**
   * Adds a recurring annual birthday / special event (with optional startYear) and syncs immediately.
   */
  const addBirthday = useCallback(
    (
      name: string,
      month: number,
      day: number,
      startYear?: number
    ): CalendarBirthday | null => {
      const trimmed = name.trim();
      const safeMonth = Math.min(12, Math.max(1, Math.trunc(month)));
      const safeDay = Math.min(31, Math.max(1, Math.trunc(day)));
      if (!trimmed) return null;

      const safeStartYear =
        typeof startYear === 'number' &&
        Number.isFinite(startYear) &&
        Math.trunc(startYear) >= 1800 &&
        Math.trunc(startYear) <= 2200
          ? Math.trunc(startYear)
          : undefined;

      const created: CalendarBirthday = {
        id: `bday-${safeMonth}-${safeDay}-${Date.now().toString(36)}`,
        name: trimmed,
        month: safeMonth,
        day: safeDay,
        ...(typeof safeStartYear === 'number'
          ? { startYear: safeStartYear }
          : {}),
        createdAt: new Date().toISOString(),
      };

      mutateCalendar(
        (prev) => {
          const createdKey = normalizeBirthdayMatchKey(
            created.name,
            created.month,
            created.day
          );
          const filtered = prev.birthdays.filter(
            (b) =>
              normalizeBirthdayMatchKey(b.name, b.month, b.day) !== createdKey
          );
          const nextBirthdays = [...filtered, created].sort(
            (a, b) =>
              a.month - b.month ||
              a.day - b.day ||
              a.name.localeCompare(b.name)
          );
          return {
            ...prev,
            birthdays: nextBirthdays,
          };
        },
        { immediateSync: true }
      );

      return created;
    },
    [mutateCalendar]
  );

  /**
   * Updates an existing recurring annual birthday / special event and syncs immediately.
   */
  const updateBirthday = useCallback(
    (
      birthdayId: string,
      updates: {
        name: string;
        month: number;
        day: number;
        startYear?: number;
      }
    ): CalendarBirthday | null => {
      const existing =
        calendarRef.current.birthdays.find((b) => b.id === birthdayId) ?? null;
      const trimmed = updates.name.trim();
      if (!existing || !trimmed) return null;

      const safeMonth = Math.min(12, Math.max(1, Math.trunc(updates.month)));
      const safeDay = Math.min(31, Math.max(1, Math.trunc(updates.day)));
      const safeStartYear =
        typeof updates.startYear === 'number' &&
        Number.isFinite(updates.startYear) &&
        Math.trunc(updates.startYear) >= 1800 &&
        Math.trunc(updates.startYear) <= 2200
          ? Math.trunc(updates.startYear)
          : undefined;

      const updated: CalendarBirthday = {
        id: existing.id,
        name: trimmed,
        month: safeMonth,
        day: safeDay,
        ...(typeof safeStartYear === 'number'
          ? { startYear: safeStartYear }
          : {}),
        createdAt: existing.createdAt,
      };

      mutateCalendar(
        (prev) => {
          const nextBirthdays = prev.birthdays
            .map((b) => (b.id === birthdayId ? updated : b))
            .sort(
              (a, b) =>
                a.month - b.month ||
                a.day - b.day ||
                a.name.localeCompare(b.name)
            );
          return {
            ...prev,
            birthdays: nextBirthdays,
          };
        },
        { immediateSync: true }
      );

      return updated;
    },
    [mutateCalendar]
  );

  /**
   * One-time pre-population of default recurring birthdays & memorial dates.
   * Deduplicates by id and normalized title+date, upgrades missing startYear on matching entries,
   * and syncs immediately to Google Sheets only if entries were added or updated.
   */
  const seedDefaultBirthdays = useCallback((): number => {
    const existing = calendarRef.current.birthdays;
    let changedCount = 0;
    const now = new Date().toISOString();

    const nextList: CalendarBirthday[] = existing.map((b) => ({ ...b }));
    const indexById = new Map<string, number>();
    const indexByMatchKey = new Map<string, number>();

    nextList.forEach((b, idx) => {
      indexById.set(b.id, idx);
      indexByMatchKey.set(
        normalizeBirthdayMatchKey(b.name, b.month, b.day),
        idx
      );
    });

    for (const seed of DEFAULT_CALENDAR_BIRTHDAYS) {
      const seedKey = normalizeBirthdayMatchKey(
        seed.name,
        seed.month,
        seed.day
      );
      const existingIdx =
        indexById.get(seed.id) ?? indexByMatchKey.get(seedKey);

      if (existingIdx !== undefined) {
        const current = nextList[existingIdx];
        if (typeof current.startYear !== 'number') {
          nextList[existingIdx] = {
            ...current,
            startYear: seed.startYear,
          };
          changedCount += 1;
        }
      } else {
        const newEntry: CalendarBirthday = {
          id: seed.id,
          name: seed.name,
          month: seed.month,
          day: seed.day,
          startYear: seed.startYear,
          createdAt: now,
        };
        const newIdx = nextList.length;
        nextList.push(newEntry);
        indexById.set(newEntry.id, newIdx);
        indexByMatchKey.set(seedKey, newIdx);
        changedCount += 1;
      }
    }

    if (changedCount > 0) {
      nextList.sort(
        (a, b) =>
          a.month - b.month || a.day - b.day || a.name.localeCompare(b.name)
      );
      mutateCalendar(
        (prev) => ({
          ...prev,
          birthdays: nextList,
        }),
        { immediateSync: true }
      );
    }

    return changedCount;
  }, [mutateCalendar]);

  /**
   * Deletes a recurring annual birthday immediately (no window.confirm) and syncs.
   */
  const deleteBirthday = useCallback(
    (birthdayId: string): CalendarBirthday | null => {
      const removed =
        calendarRef.current.birthdays.find((b) => b.id === birthdayId) ?? null;
      if (!removed) return null;

      mutateCalendar(
        (prev) => ({
          ...prev,
          birthdays: prev.birthdays.filter((b) => b.id !== birthdayId),
        }),
        { immediateSync: true }
      );

      return removed;
    },
    [mutateCalendar]
  );

  /**
   * Adds a custom Chicago Bears game overlay badge on a specific date (YYYY-MM-DD) and syncs immediately.
   */
  const addBearsGame = useCallback(
    (
      date: string,
      opponent: string,
      location: BearsGameLocation,
      kickoffTime: string,
      score?: string
    ): BearsGame | null => {
      const trimmedDate = date.trim();
      const trimmedOpponent = opponent.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) || !trimmedOpponent) {
        return null;
      }
      const safeLocation: BearsGameLocation =
        location === 'away' ? 'away' : 'home';
      const safeKickoff = kickoffTime.trim() || 'TBD';
      const trimmedScore = (score ?? '').trim();
      const derivedStatus: BearsGame['status'] = trimmedScore
        ? trimmedScore.toUpperCase().startsWith('LIVE')
          ? 'live'
          : 'final'
        : 'upcoming';

      const created: BearsGame = {
        id: `bears-custom-${trimmedDate}-${Date.now().toString(36)}`,
        date: trimmedDate,
        opponent: trimmedOpponent,
        location: safeLocation,
        kickoffTime: safeKickoff,
        ...(trimmedScore ? { score: trimmedScore } : {}),
        status: derivedStatus,
        createdAt: new Date().toISOString(),
        source: 'custom',
      };

      mutateCalendar(
        (prev) => {
          const nextGames = [...prev.bearsGames, created].sort(
            (a, b) =>
              a.date.localeCompare(b.date) ||
              a.kickoffTime.localeCompare(b.kickoffTime) ||
              a.opponent.localeCompare(b.opponent)
          );
          return {
            ...prev,
            bearsGames: nextGames,
          };
        },
        { immediateSync: true }
      );

      return created;
    },
    [mutateCalendar]
  );

  /**
   * Updates any Chicago Bears game (custom, fallback, or live ESPN synced) by upserting
   * a custom override record so the edit persists locally and across Google Sheets sync.
   */
  const updateBearsGame = useCallback(
    (
      gameId: string,
      updates: {
        date: string;
        opponent: string;
        location: BearsGameLocation;
        kickoffTime: string;
        score?: string;
      },
      baseGameSnapshot?: BearsGame
    ): BearsGame | null => {
      const existing =
        calendarRef.current.bearsGames.find((g) => g.id === gameId) ?? null;
      const anchor = existing ?? baseGameSnapshot ?? null;
      if (!anchor) return null;

      const trimmedDate = updates.date.trim();
      const trimmedOpponent = updates.opponent.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) || !trimmedOpponent) {
        return null;
      }

      const trimmedScore = (updates.score ?? '').trim();
      const derivedStatus: BearsGame['status'] = trimmedScore
        ? trimmedScore.toUpperCase().startsWith('LIVE')
          ? 'live'
          : 'final'
        : 'upcoming';

      const updated: BearsGame = {
        ...anchor,
        id: gameId,
        date: trimmedDate,
        opponent: trimmedOpponent,
        location: updates.location === 'away' ? 'away' : 'home',
        kickoffTime: updates.kickoffTime.trim() || 'TBD',
        score: trimmedScore || undefined,
        status: derivedStatus,
        source: 'custom',
        deleted: undefined,
      };

      mutateCalendar(
        (prev) => {
          const hasExisting = prev.bearsGames.some((g) => g.id === gameId);
          const nextGames = (
            hasExisting
              ? prev.bearsGames.map((g) => (g.id === gameId ? updated : g))
              : [...prev.bearsGames, updated]
          ).sort(
            (a, b) =>
              a.date.localeCompare(b.date) ||
              a.kickoffTime.localeCompare(b.kickoffTime) ||
              a.opponent.localeCompare(b.opponent)
          );
          return {
            ...prev,
            bearsGames: nextGames,
          };
        },
        { immediateSync: true }
      );

      return updated;
    },
    [mutateCalendar]
  );

  /**
   * Toggles whether a Chicago Bears game counts toward Football watch time
   * (completed games default to watched; users can toggle to Skipped or back to Watched).
   */
  const toggleBearsGameWatched = useCallback(
    (gameId: string, baseGameSnapshot?: BearsGame): BearsGame | null => {
      const existing =
        calendarRef.current.bearsGames.find((g) => g.id === gameId) ?? null;
      const anchor = existing ?? baseGameSnapshot ?? null;
      if (!anchor) return null;

      const currentlyCounted = isBearsGameCountedAsWatched(anchor);
      const nextWatched = !currentlyCounted;

      const updated: BearsGame = {
        ...anchor,
        id: gameId,
        watched: nextWatched,
        deleted: undefined,
      };

      mutateCalendar(
        (prev) => {
          const hasExisting = prev.bearsGames.some((g) => g.id === gameId);
          const nextGames = (
            hasExisting
              ? prev.bearsGames.map((g) => (g.id === gameId ? updated : g))
              : [...prev.bearsGames, updated]
          ).sort(
            (a, b) =>
              a.date.localeCompare(b.date) ||
              a.kickoffTime.localeCompare(b.kickoffTime) ||
              a.opponent.localeCompare(b.opponent)
          );
          return {
            ...prev,
            bearsGames: nextGames,
          };
        },
        { immediateSync: true }
      );

      return updated;
    },
    [mutateCalendar]
  );

  /**
   * Deletes any Chicago Bears game (custom, fallback, or live ESPN synced) immediately
   * without window.confirm. Purely custom games are removed outright; ESPN or fallback
   * games record a lightweight `deleted: true` tombstone so re-syncing never resurrects them.
   */
  const deleteBearsGame = useCallback(
    (gameId: string, baseGameSnapshot?: BearsGame): BearsGame | null => {
      const existing =
        calendarRef.current.bearsGames.find((g) => g.id === gameId) ?? null;
      const target = existing ?? baseGameSnapshot ?? null;
      if (!target) return null;

      const isFallbackId = DEFAULT_BEARS_GAMES.some((d) => d.id === gameId);
      const isSyncedOrFallback =
        Boolean(target.espnEventId) ||
        gameId.startsWith('espn-') ||
        isFallbackId ||
        target.source === 'espn' ||
        target.source === 'fallback';

      mutateCalendar(
        (prev) => {
          if (!isSyncedOrFallback) {
            return {
              ...prev,
              bearsGames: prev.bearsGames.filter((g) => g.id !== gameId),
            };
          }

          const tombstone: BearsGame = {
            ...target,
            id: gameId,
            deleted: true,
          };
          const hasExisting = prev.bearsGames.some((g) => g.id === gameId);
          return {
            ...prev,
            bearsGames: hasExisting
              ? prev.bearsGames.map((g) => (g.id === gameId ? tombstone : g))
              : [...prev.bearsGames, tombstone],
          };
        },
        { immediateSync: true }
      );

      return target;
    },
    [mutateCalendar]
  );

  /**
   * Hides a discovery movie across all devices by adding its TMDB ID to `dismissedIds`
   * and immediately pushing `{ movies, calendarEvents, birthdays, dismissedIds }` to Google Sheets.
   */
  const dismissMovie = useCallback(
    (movieId: number): boolean => {
      const id = Math.trunc(movieId);
      if (!Number.isFinite(id) || id <= 0) return false;
      if (dismissedIdsRef.current.includes(id)) return false;

      mutateDismissedIds((prev) => [...prev, id], { immediateSync: true });
      return true;
    },
    [mutateDismissedIds]
  );

  /**
   * Restores a single hidden discovery movie (used by the Undo toast) and syncs immediately.
   */
  const undismissMovie = useCallback(
    (movieId: number) => {
      const id = Math.trunc(movieId);
      if (!dismissedIdsRef.current.includes(id)) return;
      mutateDismissedIds((prev) => prev.filter((item) => item !== id), {
        immediateSync: true,
      });
    },
    [mutateDismissedIds]
  );

  /**
   * Restores all hidden discovery movies and syncs immediately.
   */
  const clearAllDismissedMovies = useCallback((): number => {
    const count = dismissedIdsRef.current.length;
    if (count === 0) return 0;
    mutateDismissedIds(() => [], { immediateSync: true });
    return count;
  }, [mutateDismissedIds]);

  /**
   * Exports all folders, sheet-compatible movie records, scheduled marathon dates,
   * recurring birthdays, and dismissed discovery movie IDs as a JSON backup file.
   */
  const exportAllJson = useCallback(() => {
    const sheetPayload = serializeFoldersToSheetPayload(
      foldersRef.current,
      calendarRef.current,
      dismissedIdsRef.current
    );
    const backup = {
      app: 'Movie and TV Tracker',
      version: 5,
      exportedAt: new Date().toISOString(),
      folders: foldersRef.current,
      movies: sheetPayload.movies,
      calendarEvents: sheetPayload.calendarEvents,
      birthdays: sheetPayload.birthdays,
      bearsGames: sheetPayload.bearsGames,
      dismissedIds: sheetPayload.dismissedIds,
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `movie-and-tv-tracker-backup-${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  /**
   * Imports a ReelTrack JSON backup (`{ folders, movies, calendarEvents, birthdays, dismissedIds }`),
   * updates localStorage immediately, and triggers Google Sheets sync.
   */
  const importFromJson = useCallback(
    (rawJsonText: string): { ok: boolean; count: number; error?: string } => {
      try {
        const parsed: unknown = JSON.parse(rawJsonText);
        let nextFolders: WatchlistFolder[];

        if (
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          Array.isArray((parsed as Record<string, unknown>).folders)
        ) {
          nextFolders = hydrateFolderList(
            (parsed as Record<string, unknown>).folders
          );
        } else {
          nextFolders = deserializeSheetPayloadToFolders(
            parsed,
            foldersRef.current
          );
        }

        let nextCalendar = calendarRef.current;
        let nextDismissed = dismissedIdsRef.current;
        let hasImportedDismissed = false;

        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const obj = parsed as Record<string, unknown>;
          const hasCalendarEvents = Object.prototype.hasOwnProperty.call(
            obj,
            'calendarEvents'
          );
          const hasLegacyScheduled = Object.prototype.hasOwnProperty.call(
            obj,
            'scheduledDates'
          );
          const hasBirthdays = Object.prototype.hasOwnProperty.call(
            obj,
            'birthdays'
          );
          const hasBearsGames = Object.prototype.hasOwnProperty.call(
            obj,
            'bearsGames'
          );
          if (
            hasCalendarEvents ||
            hasLegacyScheduled ||
            hasBirthdays ||
            hasBearsGames
          ) {
            nextCalendar = hydrateCalendarState(
              hasCalendarEvents
                ? obj.calendarEvents
                : hasLegacyScheduled
                  ? obj.scheduledDates
                  : calendarRef.current.scheduledDates,
              hasBirthdays ? obj.birthdays : calendarRef.current.birthdays,
              hasBearsGames ? obj.bearsGames : calendarRef.current.bearsGames
            );
          }

          if (Object.prototype.hasOwnProperty.call(obj, 'dismissedIds')) {
            nextDismissed = hydrateDismissedIds(obj.dismissedIds);
            hasImportedDismissed = true;
          }
        }

        const totalImported = nextFolders.reduce(
          (sum, f) => sum + f.items.length,
          0
        );

        mutateFoldersAndCalendar(
          () => nextFolders,
          () => nextCalendar,
          {
            immediateSync: true,
            dismissedUpdater: hasImportedDismissed
              ? () => nextDismissed
              : undefined,
          }
        );
        return { ok: true, count: totalImported };
      } catch (err) {
        return {
          ok: false,
          count: 0,
          error:
            err instanceof Error
              ? err.message
              : 'Invalid JSON file format.',
        };
      }
    },
    [mutateFoldersAndCalendar]
  );

  const totalUniqueSavedCount = useMemo(() => {
    const keys = new Set<string>();
    for (const folder of folders) {
      for (const entry of folder.items) {
        keys.add(entry.itemKey);
      }
    }
    return keys.size;
  }, [folders]);

  const totalSyncRowCount = useMemo(() => {
    return folders.reduce((sum, folder) => sum + folder.items.length, 0);
  }, [folders]);

  return {
    folders,
    scheduledDates: calendarState.scheduledDates,
    birthdays: calendarState.birthdays,
    bearsGames: calendarState.bearsGames,
    dismissedIds,
    totalUniqueSavedCount,
    totalSyncRowCount,
    webAppUrl,
    syncStatus,
    hasCompletedInitialPull,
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
    removeItemFromFolder,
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
    moveCalendarItem,
    autoFillCalendarDay,
    backfillMajorCrimesHistory,
    markCalendarSlotWatched,
    addBirthday,
    updateBirthday,
    seedDefaultBirthdays,
    deleteBirthday,
    addBearsGame,
    updateBearsGame,
    toggleBearsGameWatched,
    deleteBearsGame,
    dismissMovie,
    undismissMovie,
    clearAllDismissedMovies,
    getFoldersForItem,
    getSavedEntryForItem,
    getPrimarySavedEntry,
    exportFolderCsv,
    exportAllJson,
    importFromJson,
    updateWebAppUrl,
    resetWebAppUrl,
    pullFromSheet,
    forcePushToSheet,
  };
}
