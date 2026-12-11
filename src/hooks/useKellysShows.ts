import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_TVMAZE_WEB_APP_URL } from '../config/tmdb';
import {
  fetchTvmazeShowsFromWebApp,
  filterKellysShows,
  loadCachedActiveShows,
  loadKellysLastSyncedAt,
  loadTvmazeWebAppUrl,
  parseActiveShowsFromPayload,
  saveCachedActiveShows,
  saveKellysLastSyncedAt,
  saveTvmazeWebAppUrl,
} from '../services/tvmazeSync';
import type { SyncStatus, TvmazeShow } from '../types/movie';

export function useKellysShows() {
  const [allActiveShows, setAllActiveShows] = useState<TvmazeShow[]>(() =>
    loadCachedActiveShows()
  );
  const [tvmazeWebAppUrl, setTvmazeWebAppUrl] = useState<string>(() =>
    loadTvmazeWebAppUrl()
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() =>
    loadKellysLastSyncedAt()
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const urlRef = useRef(tvmazeWebAppUrl);
  urlRef.current = tvmazeWebAppUrl;

  const abortRef = useRef<AbortController | null>(null);

  // Strictly filtered Kelly's Shows list for the Kelly's Shows tab
  const shows = useMemo(
    () => filterKellysShows(allActiveShows),
    [allActiveShows]
  );

  const refreshKellysShows = useCallback(
    async (
      overrideUrl?: string
    ): Promise<{
      ok: boolean;
      count: number;
      totalActiveCount: number;
      error?: string;
    }> => {
      const targetUrl =
        (overrideUrl ?? urlRef.current).trim() || DEFAULT_TVMAZE_WEB_APP_URL;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const { allActiveShows: fetchedAll, kellysShows: fetchedKellys } =
          await fetchTvmazeShowsFromWebApp(targetUrl, controller.signal);
        if (controller.signal.aborted) {
          return { ok: false, count: 0, totalActiveCount: 0 };
        }

        const nowIso = new Date().toISOString();
        setAllActiveShows(fetchedAll);
        saveCachedActiveShows(fetchedAll);
        setLastSyncedAt(nowIso);
        saveKellysLastSyncedAt(nowIso);
        setSyncStatus('synced');
        setSyncError(null);
        return {
          ok: true,
          count: fetchedKellys.length,
          totalActiveCount: fetchedAll.length,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { ok: false, count: 0, totalActiveCount: 0 };
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to sync shows from TVmaze Google Sheet.';
        setSyncStatus('error');
        setSyncError(message);
        return { ok: false, count: 0, totalActiveCount: 0, error: message };
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    []
  );

  // Automatically fetch live TVmaze shows on app open / page refresh
  useEffect(() => {
    void refreshKellysShows();
    return () => {
      abortRef.current?.abort();
    };
  }, [refreshKellysShows]);

  const updateTvmazeWebAppUrl = useCallback((nextUrl: string) => {
    const saved = saveTvmazeWebAppUrl(nextUrl);
    setTvmazeWebAppUrl(saved);
    urlRef.current = saved;
  }, []);

  const resetTvmazeWebAppUrl = useCallback(() => {
    const saved = saveTvmazeWebAppUrl(DEFAULT_TVMAZE_WEB_APP_URL);
    setTvmazeWebAppUrl(saved);
    urlRef.current = saved;
  }, []);

  const importTvmazeJson = useCallback(
    (
      rawJsonText: string
    ): {
      ok: boolean;
      count: number;
      totalActiveCount: number;
      error?: string;
    } => {
      try {
        const parsed: unknown = JSON.parse(rawJsonText);
        const activeShows = parseActiveShowsFromPayload(parsed);
        const kellysOnly = filterKellysShows(activeShows);
        const nowIso = new Date().toISOString();
        setAllActiveShows(activeShows);
        saveCachedActiveShows(activeShows);
        setLastSyncedAt(nowIso);
        saveKellysLastSyncedAt(nowIso);
        setSyncStatus('synced');
        setSyncError(null);
        return {
          ok: true,
          count: kellysOnly.length,
          totalActiveCount: activeShows.length,
        };
      } catch (err) {
        return {
          ok: false,
          count: 0,
          totalActiveCount: 0,
          error:
            err instanceof Error
              ? err.message
              : 'Invalid TVmaze JSON file format.',
        };
      }
    },
    []
  );

  const updateShowProgress = useCallback(
    (showId: number, season: number | null, episode: number | null) => {
      if (!showId || (season === null && episode === null)) return;
      setAllActiveShows((prev) => {
        let changed = false;
        const next = prev.map((show) => {
          if (show.id !== showId) return show;
          const nextSeason = season !== null ? season : show.season;
          const nextEpisode = episode !== null ? episode : show.episode;
          if (show.season === nextSeason && show.episode === nextEpisode) {
            return show;
          }
          changed = true;
          return {
            ...show,
            season: nextSeason,
            episode: nextEpisode,
          };
        });
        if (changed) {
          saveCachedActiveShows(next);
          return next;
        }
        return prev;
      });
    },
    []
  );

  return {
    shows,
    allActiveShows,
    tvmazeWebAppUrl,
    syncStatus,
    lastSyncedAt,
    syncError,
    refreshKellysShows,
    updateTvmazeWebAppUrl,
    resetTvmazeWebAppUrl,
    importTvmazeJson,
    updateShowProgress,
  };
}
