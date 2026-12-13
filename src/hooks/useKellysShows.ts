import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_TVMAZE_WEB_APP_URL } from '../config/tmdb';
import {
  fetchShowEpisodesFromTvmaze,
  findLatestAiredEpisode,
  findLatestStrictlyAiredEpisode,
  findNextEpisodeStep,
  findNextUpcomingEpisode,
  formatSeasonEpisodeCode,
  getCachedShowEpisodes,
  groupEpisodesBySeason,
  isShowEpisodesCacheFresh,
} from '../services/tvmazeEpisodes';
import {
  extractRawEnvelope,
  fetchTvmazeShowsFromWebApp,
  filterKellysShows,
  isKellysShow,
  isShowCaughtUp,
  loadCachedActiveShows,
  loadCachedRawEnvelope,
  loadKellysLastSyncedAt,
  loadTvmazeWebAppUrl,
  parseActiveShowsFromPayload,
  pushTvmazeShowsToWebApp,
  saveCachedActiveShows,
  saveCachedRawEnvelope,
  saveKellysLastSyncedAt,
  saveTvmazeWebAppUrl,
  sortKellysShowsDefault,
  type TvmazeRawPayloadEnvelope,
} from '../services/tvmazeSync';
import type {
  SyncStatus,
  TvmazeEpisode,
  TvmazeShow,
  TvmazeWatchStatus,
} from '../types/movie';

interface KellysTiers {
  pinnedWatching: TvmazeShow[];
  unpinnedWatching: TvmazeShow[];
  caughtUp: TvmazeShow[];
}

function splitKellysTiers(kellysShows: TvmazeShow[]): KellysTiers {
  const ordered = sortKellysShowsDefault(kellysShows);
  const pinnedWatching: TvmazeShow[] = [];
  const unpinnedWatching: TvmazeShow[] = [];
  const caughtUp: TvmazeShow[] = [];

  for (const show of ordered) {
    if (isShowCaughtUp(show)) {
      caughtUp.push({
        ...show,
        isPinned: false,
        watchStatus: 'caught_up',
        isCaughtUp: true,
        hasNewEpisode: false,
        newEpisodeLabel: null,
      });
    } else if (show.isPinned) {
      pinnedWatching.push({ ...show, watchStatus: 'watching', isCaughtUp: false });
    } else {
      unpinnedWatching.push({ ...show, watchStatus: 'watching', isCaughtUp: false });
    }
  }
  return { pinnedWatching, unpinnedWatching, caughtUp };
}

function mergeKellysTiersIntoAll(
  allActiveShows: TvmazeShow[],
  tiers: KellysTiers
): TvmazeShow[] {
  const orderedKellys = [
    ...tiers.pinnedWatching,
    ...tiers.unpinnedWatching,
    ...tiers.caughtUp,
  ].map((show, idx) => ({
    ...show,
    sortOrder: idx,
  }));

  const updatedById = new Map<number, TvmazeShow>(
    orderedKellys.map((s) => [s.id, s])
  );

  return allActiveShows.map((show) => updatedById.get(show.id) ?? show);
}

export function useKellysShows() {
  const [allActiveShows, setAllActiveShows] = useState<TvmazeShow[]>(() =>
    loadCachedActiveShows()
  );
  const [tvmazeWebAppUrl, setTvmazeWebAppUrl] = useState<string>(() =>
    loadTvmazeWebAppUrl()
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [hasCompletedInitialPull, setHasCompletedInitialPull] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() =>
    loadKellysLastSyncedAt()
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const allShowsRef = useRef<TvmazeShow[]>(allActiveShows);
  allShowsRef.current = allActiveShows;

  const rawEnvelopeRef = useRef<TvmazeRawPayloadEnvelope | null>(
    loadCachedRawEnvelope()
  );
  const dirtyShowIdsRef = useRef<Set<number>>(new Set());
  const extraIgnoredIdsRef = useRef<Set<number>>(new Set());
  const restoredShowIdsRef = useRef<Set<number>>(new Set());

  const urlRef = useRef(tvmazeWebAppUrl);
  urlRef.current = tvmazeWebAppUrl;

  const pullAbortRef = useRef<AbortController | null>(null);
  const pushAbortRef = useRef<AbortController | null>(null);
  const newEpCheckAbortRef = useRef<AbortController | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const mutationEpochRef = useRef<number>(0);

  // Strictly filtered Kelly's Shows list for the Kelly's Shows tab
  const shows = useMemo(
    () => filterKellysShows(allActiveShows),
    [allActiveShows]
  );

  // Collect all known TVmaze folders across all active shows
  const availableFolders = useMemo(() => {
    const defaults = [
      "Kelly's",
      'Watching',
      'Want to Watch',
      'Upcoming',
      'Ended',
    ];
    const set = new Set<string>(defaults);
    for (const s of allActiveShows) {
      if (s.folder && s.folder.trim()) {
        set.add(s.folder.trim());
      }
    }
    return Array.from(set);
  }, [allActiveShows]);

  // Collect all known viewer tags across all active shows
  const availableViewers = useMemo(() => {
    const defaults = ['kellys', 'mine', 'both', 'family'];
    const set = new Set<string>(defaults);
    for (const s of allActiveShows) {
      for (const v of s.viewers) {
        if (v.trim()) set.add(v.trim());
      }
    }
    return Array.from(set);
  }, [allActiveShows]);

  const executePush = useCallback(
    async (
      targetShows: TvmazeShow[],
      targetUrl: string,
      includeAllKellys = false
    ): Promise<boolean> => {
      const cleanedUrl = targetUrl.trim() || DEFAULT_TVMAZE_WEB_APP_URL;
      if (!cleanedUrl) return false;

      const dirtySnapshot = new Set<number>(dirtyShowIdsRef.current);
      if (includeAllKellys) {
        for (const s of targetShows) {
          if (isKellysShow(s)) dirtySnapshot.add(s.id);
        }
      }
      const ignoredSnapshot = Array.from(extraIgnoredIdsRef.current);
      const restoredSnapshot = Array.from(restoredShowIdsRef.current);

      if (
        dirtySnapshot.size === 0 &&
        ignoredSnapshot.length === 0 &&
        restoredSnapshot.length === 0
      ) {
        return true;
      }

      pullAbortRef.current?.abort();
      pullAbortRef.current = null;
      pushAbortRef.current?.abort();

      const controller = new AbortController();
      pushAbortRef.current = controller;
      const pushEpoch = mutationEpochRef.current;

      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const nextEnvelope = await pushTvmazeShowsToWebApp(
          cleanedUrl,
          targetShows,
          rawEnvelopeRef.current,
          {
            dirtyShowIds: dirtySnapshot,
            extraIgnoredIds: ignoredSnapshot,
            restoredShowIds: restoredSnapshot,
            signal: controller.signal,
          }
        );

        rawEnvelopeRef.current = nextEnvelope;
        saveCachedRawEnvelope(nextEnvelope);

        if (
          !controller.signal.aborted &&
          mutationEpochRef.current === pushEpoch
        ) {
          dirtyShowIdsRef.current.clear();
          extraIgnoredIdsRef.current.clear();
          restoredShowIdsRef.current.clear();

          const nowIso = new Date().toISOString();
          setLastSyncedAt(nowIso);
          saveKellysLastSyncedAt(nowIso);
          setSyncStatus('synced');
          setSyncError(null);
        }
        return true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return false;
        }
        if (mutationEpochRef.current === pushEpoch) {
          const message =
            err instanceof Error
              ? err.message
              : 'Unable to save Kelly’s Shows to TVmaze Google Sheet.';
          setSyncStatus('error');
          setSyncError(message);
        }
        return false;
      } finally {
        if (pushAbortRef.current === controller) {
          pushAbortRef.current = null;
        }
      }
    },
    []
  );

  const scheduleDebouncedPush = useCallback(() => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
    }
    setSyncStatus('syncing');
    pushTimerRef.current = window.setTimeout(() => {
      pushTimerRef.current = null;
      void executePush(allShowsRef.current, urlRef.current);
    }, 650);
  }, [executePush]);

  const mutateActiveShows = useCallback(
    (
      updater: (prev: TvmazeShow[]) => TvmazeShow[],
      options?: { immediateSync?: boolean; skipSync?: boolean }
    ) => {
      if (!options?.skipSync) {
        mutationEpochRef.current += 1;
        pullAbortRef.current?.abort();
        pullAbortRef.current = null;
      }

      const prev = allShowsRef.current;
      const next = updater(prev);

      if (!options?.skipSync) {
        const prevById = new Map<number, TvmazeShow>(
          prev.map((s) => [s.id, s])
        );
        for (const s of next) {
          if (prevById.get(s.id) !== s) {
            dirtyShowIdsRef.current.add(s.id);
          }
        }
      }

      allShowsRef.current = next;
      saveCachedActiveShows(next);
      setAllActiveShows(next);

      if (options?.skipSync) return;

      if (options?.immediateSync) {
        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
        void executePush(next, urlRef.current);
      } else {
        scheduleDebouncedPush();
      }
    },
    [executePush, scheduleDebouncedPush]
  );

  /**
   * Checks TVmaze aired episodes (`airdate <= today`) for every show currently marked
   * `✓ Caught Up`. Any show with a newly aired episode ahead of its saved `(season, episode)`
   * is automatically promoted back to `Watching`, flagged with `hasNewEpisode: true` &
   * `newEpisodeLabel` (e.g. `S02E07`), moved out of the bottom caught-up section right
   * below pinned shows, and immediately synced back to the TVmaze Google Sheet.
   */
  const checkCaughtUpShowsForNewEpisodes = useCallback(
    async (
      showsSnapshot: TvmazeShow[],
      options?: { forceFetch?: boolean }
    ): Promise<Array<{ id: number; name: string; newEpisodeLabel: string }>> => {
      const caughtUpCandidates = showsSnapshot.filter(
        (s) =>
          isShowCaughtUp(s) &&
          typeof s.season === 'number' &&
          s.season > 0
      );
      if (caughtUpCandidates.length === 0) return [];

      newEpCheckAbortRef.current?.abort();
      const controller = new AbortController();
      newEpCheckAbortRef.current = controller;

      const checkFreshnessMs = 5 * 60 * 1000; // 5 minutes for automatic app-load checks
      interface DetectedPromotion {
        id: number;
        name: string;
        newEpisodeLabel: string;
        totalSeasons: number | null;
        totalEpisodes: number | null;
        nextAirDate: string | null;
        nextEpisodeLabel: string | null;
      }

      const promotions: DetectedPromotion[] = [];
      let cursor = 0;

      async function worker() {
        while (!controller.signal.aborted && cursor < caughtUpCandidates.length) {
          const idx = cursor;
          cursor += 1;
          const candidate = caughtUpCandidates[idx];
          if (!candidate) continue;

          try {
            const force =
              Boolean(options?.forceFetch) ||
              !isShowEpisodesCacheFresh(candidate.id, checkFreshnessMs);
            const episodes = await fetchShowEpisodesFromTvmaze(candidate.id, {
              force,
              signal: controller.signal,
            });
            if (controller.signal.aborted || episodes.length === 0) continue;

            // Re-read latest show state in case the user manually changed it while fetching
            const latestShow = allShowsRef.current.find(
              (s) => s.id === candidate.id
            );
            if (!latestShow || !isShowCaughtUp(latestShow)) continue;

            const savedSeason = latestShow.season ?? 0;
            const savedEpisode = latestShow.episode ?? 0;
            if (savedSeason <= 0) continue;

            const latestAired = findLatestStrictlyAiredEpisode(episodes);
            if (!latestAired) continue;

            const hasNewerAired =
              latestAired.season > savedSeason ||
              (latestAired.season === savedSeason &&
                latestAired.number > savedEpisode);

            if (hasNewerAired) {
              const seasons = groupEpisodesBySeason(episodes);
              const nextUpcoming = findNextUpcomingEpisode(episodes);
              promotions.push({
                id: latestShow.id,
                name: latestShow.name,
                newEpisodeLabel: formatSeasonEpisodeCode(
                  latestAired.season,
                  latestAired.number
                ),
                totalSeasons: seasons.length || latestShow.totalSeasons,
                totalEpisodes: episodes.length || latestShow.totalEpisodes,
                nextAirDate: nextUpcoming?.airdate ?? null,
                nextEpisodeLabel: nextUpcoming
                  ? formatSeasonEpisodeCode(
                      nextUpcoming.season,
                      nextUpcoming.number
                    )
                  : null,
              });
            }
          } catch {
            // Ignore individual TVmaze fetch errors or abort
          }

          if (!controller.signal.aborted && cursor < caughtUpCandidates.length) {
            await new Promise((resolve) => window.setTimeout(resolve, 110));
          }
        }
      }

      try {
        await Promise.all([worker(), worker()]);
      } finally {
        if (newEpCheckAbortRef.current === controller) {
          newEpCheckAbortRef.current = null;
        }
      }

      if (controller.signal.aborted || promotions.length === 0) {
        return [];
      }

      const promoById = new Map<number, DetectedPromotion>(
        promotions.map((p) => [p.id, p])
      );
      const now = new Date().toISOString();

      mutateActiveShows(
        (prev) => {
          // 1. Promote Kelly's caught-up shows right below pinned shows (top of unpinnedWatching)
          const tiers = splitKellysTiers(prev.filter(isKellysShow));
          const promotedKellys: TvmazeShow[] = [];

          tiers.caughtUp = tiers.caughtUp.filter((s) => {
            const promo = promoById.get(s.id);
            if (!promo) return true;
            promotedKellys.push({
              ...s,
              isPinned: false,
              watchStatus: 'watching',
              isCaughtUp: false,
              hasNewEpisode: true,
              newEpisodeLabel: promo.newEpisodeLabel,
              totalSeasons: promo.totalSeasons ?? s.totalSeasons,
              totalEpisodes: promo.totalEpisodes ?? s.totalEpisodes,
              nextAirDate: promo.nextAirDate ?? s.nextAirDate,
              nextEpisodeLabel: promo.nextEpisodeLabel ?? s.nextEpisodeLabel,
              updatedAt: now,
            });
            return false;
          });

          if (promotedKellys.length > 0) {
            tiers.unpinnedWatching = [
              ...promotedKellys,
              ...tiers.unpinnedWatching,
            ];
          }

          const mergedKellys = mergeKellysTiersIntoAll(prev, tiers);

          // 2. Also promote any non-Kelly's caught-up TVmaze shows so the full sheet stays in sync
          return mergedKellys.map((s) => {
            if (isKellysShow(s)) return s;
            const promo = promoById.get(s.id);
            if (!promo || !isShowCaughtUp(s)) return s;
            return {
              ...s,
              isPinned: false,
              watchStatus: 'watching',
              isCaughtUp: false,
              hasNewEpisode: true,
              newEpisodeLabel: promo.newEpisodeLabel,
              totalSeasons: promo.totalSeasons ?? s.totalSeasons,
              totalEpisodes: promo.totalEpisodes ?? s.totalEpisodes,
              nextAirDate: promo.nextAirDate ?? s.nextAirDate,
              nextEpisodeLabel: promo.nextEpisodeLabel ?? s.nextEpisodeLabel,
              updatedAt: now,
            };
          });
        },
        { immediateSync: true }
      );

      return promotions.map((p) => ({
        id: p.id,
        name: p.name,
        newEpisodeLabel: p.newEpisodeLabel,
      }));
    },
    [mutateActiveShows]
  );

  const refreshKellysShows = useCallback(
    async (
      overrideUrl?: string,
      options?: { forceEpisodeCheck?: boolean }
    ): Promise<{
      ok: boolean;
      count: number;
      totalActiveCount: number;
      newlyAiredShows: Array<{ id: number; name: string; newEpisodeLabel: string }>;
      error?: string;
    }> => {
      const targetUrl =
        (overrideUrl ?? urlRef.current).trim() || DEFAULT_TVMAZE_WEB_APP_URL;

      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }

      pullAbortRef.current?.abort();
      newEpCheckAbortRef.current?.abort();
      const controller = new AbortController();
      pullAbortRef.current = controller;
      const pullStartEpoch = mutationEpochRef.current;

      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const {
          allActiveShows: fetchedAll,
          kellysShows: fetchedKellys,
          rawEnvelope,
        } = await fetchTvmazeShowsFromWebApp(targetUrl, controller.signal);

        if (
          controller.signal.aborted ||
          mutationEpochRef.current !== pullStartEpoch
        ) {
          return {
            ok: false,
            count: 0,
            totalActiveCount: 0,
            newlyAiredShows: [],
          };
        }

        const nowIso = new Date().toISOString();
        rawEnvelopeRef.current = rawEnvelope;
        saveCachedRawEnvelope(rawEnvelope);
        dirtyShowIdsRef.current.clear();
        extraIgnoredIdsRef.current.clear();
        restoredShowIdsRef.current.clear();

        allShowsRef.current = fetchedAll;
        setAllActiveShows(fetchedAll);
        saveCachedActiveShows(fetchedAll);
        setLastSyncedAt(nowIso);
        saveKellysLastSyncedAt(nowIso);
        setSyncStatus('synced');
        setSyncError(null);

        // Immediately check every Caught Up show against TVmaze for newly aired episodes
        const newlyAiredShows = await checkCaughtUpShowsForNewEpisodes(
          fetchedAll,
          { forceFetch: Boolean(options?.forceEpisodeCheck) }
        );

        return {
          ok: true,
          count: fetchedKellys.length,
          totalActiveCount: fetchedAll.length,
          newlyAiredShows,
        };
      } catch (err) {
        if (
          (err instanceof DOMException && err.name === 'AbortError') ||
          mutationEpochRef.current !== pullStartEpoch
        ) {
          return {
            ok: false,
            count: 0,
            totalActiveCount: 0,
            newlyAiredShows: [],
          };
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to sync shows from TVmaze Google Sheet.';
        setSyncStatus('error');
        setSyncError(message);
        return {
          ok: false,
          count: 0,
          totalActiveCount: 0,
          newlyAiredShows: [],
          error: message,
        };
      } finally {
        if (pullAbortRef.current === controller) {
          pullAbortRef.current = null;
        }
      }
    },
    [checkCaughtUpShowsForNewEpisodes]
  );

  // Automatically fetch live TVmaze shows & check Caught Up shows for newly aired episodes on app open / refresh
  useEffect(() => {
    let active = true;
    void refreshKellysShows().finally(() => {
      if (active) setHasCompletedInitialPull(true);
    });
    return () => {
      active = false;
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
      }
      pullAbortRef.current?.abort();
      pushAbortRef.current?.abort();
      newEpCheckAbortRef.current?.abort();
    };
  }, [refreshKellysShows]);

  const forcePushKellysShows = useCallback(async () => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    return executePush(allShowsRef.current, urlRef.current, true);
  }, [executePush]);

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
        const envelope = extractRawEnvelope(parsed);
        const activeShows = parseActiveShowsFromPayload(parsed);
        const kellysOnly = filterKellysShows(activeShows);
        const nowIso = new Date().toISOString();

        rawEnvelopeRef.current = envelope;
        saveCachedRawEnvelope(envelope);
        dirtyShowIdsRef.current.clear();
        extraIgnoredIdsRef.current.clear();
        restoredShowIdsRef.current.clear();

        allShowsRef.current = activeShows;
        setAllActiveShows(activeShows);
        saveCachedActiveShows(activeShows);
        setLastSyncedAt(nowIso);
        saveKellysLastSyncedAt(nowIso);
        setSyncStatus('synced');
        setSyncError(null);
        void checkCaughtUpShowsForNewEpisodes(activeShows, {
          forceFetch: false,
        });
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
    [checkCaughtUpShowsForNewEpisodes]
  );

  /**
   * Updates season/episode progress on a show (also called from Calendar when marking an episode watched).
   * If the show was Caught Up, automatically switches it back to Watching and moves it above Caught Up shows.
   * If already Watching, keeps its current sortOrder untouched.
   */
  const updateShowProgress = useCallback(
    (showId: number, season: number | null, episode: number | null) => {
      if (!showId || (season === null && episode === null)) return;
      const now = new Date().toISOString();

      mutateActiveShows((prev) => {
        const target = prev.find((s) => s.id === showId);
        if (!target) return prev;

        const nextSeason = season !== null ? season : target.season;
        const nextEpisode = episode !== null ? episode : target.episode;
        const wasCaughtUp = isShowCaughtUp(target);

        if (
          !wasCaughtUp &&
          !target.hasNewEpisode &&
          target.season === nextSeason &&
          target.episode === nextEpisode
        ) {
          return prev;
        }

        if (!wasCaughtUp) {
          // Keep current position & sortOrder untouched, and clear any 🆕 New Episode badge
          return prev.map((show) =>
            show.id === showId
              ? {
                  ...show,
                  season: nextSeason,
                  episode: nextEpisode,
                  watchStatus: 'watching',
                  isCaughtUp: false,
                  hasNewEpisode: false,
                  newEpisodeLabel: null,
                  updatedAt: now,
                }
              : show
          );
        }

        // Was Caught Up -> switch back to Watching and move above Caught Up shows
        if (!isKellysShow(target)) {
          return prev.map((show) =>
            show.id === showId
              ? {
                  ...show,
                  season: nextSeason,
                  episode: nextEpisode,
                  watchStatus: 'watching',
                  isCaughtUp: false,
                  hasNewEpisode: false,
                  newEpisodeLabel: null,
                  updatedAt: now,
                }
              : show
          );
        }

        const tiers = splitKellysTiers(prev.filter(isKellysShow));
        const idx = tiers.caughtUp.findIndex((s) => s.id === showId);
        if (idx >= 0) {
          const [moved] = tiers.caughtUp.splice(idx, 1);
          tiers.unpinnedWatching.push({
            ...moved,
            season: nextSeason,
            episode: nextEpisode,
            isPinned: false,
            watchStatus: 'watching',
            isCaughtUp: false,
            hasNewEpisode: false,
            newEpisodeLabel: null,
            updatedAt: now,
          });
        }
        return mergeKellysTiersIntoAll(prev, tiers);
      });
    },
    [mutateActiveShows]
  );

  /**
   * Called when the user clicks "Mark Watched" on a TV episode slot in the Calendar:
   * - Only moves progress forward (or equal): if the calendar episode is behind the show's
   *   current (season, episode), leaves the show untouched.
   * - Checks TVmaze episodes to see if this watched episode is the final aired episode.
   *   If so, automatically switches to Caught Up, unpins, and moves to the bottom of Kelly's Shows.
   *   Otherwise keeps status as Watching (and moves back above Caught Up if it was Caught Up).
   * - Immediately triggers the two-way Pull-Merge-Push POST sync to the TVmaze Google Sheet.
   */
  const markShowWatchedFromCalendar = useCallback(
    async (
      showId: number,
      season: number | null,
      episode: number | null
    ): Promise<{
      updated: boolean;
      skippedOlder?: boolean;
      currentSeason?: number | null;
      currentEpisode?: number | null;
      caughtUp?: boolean;
    }> => {
      if (!showId || season === null || episode === null) {
        return { updated: false };
      }

      const initialTarget = allShowsRef.current.find((s) => s.id === showId);
      if (!initialTarget) {
        return { updated: false };
      }

      const curS = initialTarget.season ?? 0;
      const curE = initialTarget.episode ?? 0;
      const isForwardOrEqual =
        season > curS || (season === curS && episode >= curE);

      if (!isForwardOrEqual) {
        return {
          updated: false,
          skippedOlder: true,
          currentSeason: initialTarget.season,
          currentEpisode: initialTarget.episode,
        };
      }

      // Resolve TVmaze episodes so we know accurately whether this is the final aired episode
      let episodes = getCachedShowEpisodes(showId);
      if (!episodes) {
        try {
          episodes = await fetchShowEpisodesFromTvmaze(showId);
        } catch {
          episodes = null;
        }
      }

      const latestAired = episodes ? findLatestAiredEpisode(episodes) : null;
      const reachedFinalAired = Boolean(
        latestAired &&
          (season > latestAired.season ||
            (season === latestAired.season && episode >= latestAired.number))
      );

      // Re-check latest state in case another edit occurred while fetching episodes
      const latestTarget = allShowsRef.current.find((s) => s.id === showId);
      if (!latestTarget) {
        return { updated: false };
      }
      const latestCurS = latestTarget.season ?? 0;
      const latestCurE = latestTarget.episode ?? 0;
      if (
        season < latestCurS ||
        (season === latestCurS && episode < latestCurE)
      ) {
        return {
          updated: false,
          skippedOlder: true,
          currentSeason: latestTarget.season,
          currentEpisode: latestTarget.episode,
        };
      }

      const now = new Date().toISOString();
      const seasonCount =
        episodes && episodes.length > 0
          ? groupEpisodesBySeason(episodes).length
          : null;
      const totalEpCount =
        episodes && episodes.length > 0 ? episodes.length : null;

      mutateActiveShows(
        (prev) => {
          const target = prev.find((s) => s.id === showId);
          if (!target) return prev;

          const nextTotalSeasons = seasonCount || target.totalSeasons;
          const nextTotalEpisodes = totalEpCount || target.totalEpisodes;

          if (reachedFinalAired) {
            if (!isKellysShow(target)) {
              return prev.map((s) =>
                s.id === showId
                  ? {
                      ...s,
                      season,
                      episode,
                      totalSeasons: nextTotalSeasons,
                      totalEpisodes: nextTotalEpisodes,
                      isPinned: false,
                      watchStatus: 'caught_up',
                      isCaughtUp: true,
                      hasNewEpisode: false,
                      newEpisodeLabel: null,
                      updatedAt: now,
                    }
                  : s
              );
            }

            const tiers = splitKellysTiers(prev.filter(isKellysShow));
            let moved: TvmazeShow | null = null;
            for (const list of [
              tiers.pinnedWatching,
              tiers.unpinnedWatching,
              tiers.caughtUp,
            ]) {
              const idx = list.findIndex((s) => s.id === showId);
              if (idx >= 0) {
                [moved] = list.splice(idx, 1);
                break;
              }
            }
            if (moved) {
              tiers.caughtUp.push({
                ...moved,
                season,
                episode,
                totalSeasons: nextTotalSeasons,
                totalEpisodes: nextTotalEpisodes,
                isPinned: false,
                watchStatus: 'caught_up',
                isCaughtUp: true,
                hasNewEpisode: false,
                newEpisodeLabel: null,
                updatedAt: now,
              });
            }
            return mergeKellysTiersIntoAll(prev, tiers);
          }

          // Not final aired episode -> keep status as Watching and clear any new episode badge
          const wasCaughtUp = isShowCaughtUp(target);
          if (!wasCaughtUp || !isKellysShow(target)) {
            return prev.map((s) =>
              s.id === showId
                ? {
                    ...s,
                    season,
                    episode,
                    totalSeasons: nextTotalSeasons,
                    totalEpisodes: nextTotalEpisodes,
                    watchStatus: 'watching',
                    isCaughtUp: false,
                    hasNewEpisode: false,
                    newEpisodeLabel: null,
                    updatedAt: now,
                  }
                : s
            );
          }

          // Was Caught Up in Kelly's Shows -> switch back to Watching & move above Caught Up
          const tiers = splitKellysTiers(prev.filter(isKellysShow));
          const cIdx = tiers.caughtUp.findIndex((s) => s.id === showId);
          if (cIdx >= 0) {
            const [moved] = tiers.caughtUp.splice(cIdx, 1);
            tiers.unpinnedWatching.push({
              ...moved,
              season,
              episode,
              totalSeasons: nextTotalSeasons,
              totalEpisodes: nextTotalEpisodes,
              isPinned: false,
              watchStatus: 'watching',
              isCaughtUp: false,
              hasNewEpisode: false,
              newEpisodeLabel: null,
              updatedAt: now,
            });
          }
          return mergeKellysTiersIntoAll(prev, tiers);
        },
        { immediateSync: true }
      );

      return {
        updated: true,
        caughtUp: reachedFinalAired,
      };
    },
    [mutateActiveShows]
  );

  /**
   * Explicitly marks a show (matched by showId or case-insensitive name) as ✓ Caught Up
   * at a specific (season, episode), unpins it, moves it to the bottom of Kelly's Shows,
   * saves to localStorage, and syncs immediately to the TVmaze Google Sheet.
   */
  const markShowCaughtUpAtEpisode = useCallback(
    (
      match: { showId?: number; name: string },
      season: number,
      episode: number,
      totals?: { totalSeasons?: number; totalEpisodes?: number }
    ): boolean => {
      const lowerName = match.name.trim().toLowerCase();
      const existing = allShowsRef.current.find(
        (s) =>
          (match.showId !== undefined && s.id === match.showId) ||
          s.name.trim().toLowerCase() === lowerName
      );
      if (!existing) return false;

      const targetId = existing.id;
      const now = new Date().toISOString();

      mutateActiveShows(
        (prev) => {
          const target = prev.find((s) => s.id === targetId);
          if (!target) return prev;

          const nextTotalSeasons = totals?.totalSeasons ?? target.totalSeasons;
          const nextTotalEpisodes =
            totals?.totalEpisodes ?? target.totalEpisodes;

          if (!isKellysShow(target)) {
            return prev.map((s) =>
              s.id === targetId
                  ? {
                      ...s,
                      season,
                      episode,
                      totalSeasons: nextTotalSeasons,
                      totalEpisodes: nextTotalEpisodes,
                      isPinned: false,
                      watchStatus: 'caught_up',
                      isCaughtUp: true,
                      hasNewEpisode: false,
                      newEpisodeLabel: null,
                      updatedAt: now,
                    }
                  : s
              );
            }

            const tiers = splitKellysTiers(prev.filter(isKellysShow));
            let moved: TvmazeShow | null = null;
            for (const list of [
              tiers.pinnedWatching,
              tiers.unpinnedWatching,
              tiers.caughtUp,
            ]) {
              const idx = list.findIndex((s) => s.id === targetId);
              if (idx >= 0) {
                [moved] = list.splice(idx, 1);
                break;
              }
            }
            if (moved) {
              tiers.caughtUp.push({
                ...moved,
                season,
                episode,
                totalSeasons: nextTotalSeasons,
                totalEpisodes: nextTotalEpisodes,
                isPinned: false,
                watchStatus: 'caught_up',
                isCaughtUp: true,
                hasNewEpisode: false,
                newEpisodeLabel: null,
                updatedAt: now,
              });
            }
            return mergeKellysTiersIntoAll(prev, tiers);
          },
          { immediateSync: true }
        );

      return true;
    },
    [mutateActiveShows]
  );

  /**
   * Increments episode by +1 using TVmaze episode data when available.
   * If currently Caught Up, switches back to Watching and moves above Caught Up shows.
   * If already Watching, keeps sortOrder untouched.
   */
  const incrementShowEpisode = useCallback(
    async (
      showId: number,
      episodesOverride?: TvmazeEpisode[]
    ): Promise<{ season: number; episode: number } | null> => {
      const current = allShowsRef.current.find((s) => s.id === showId);
      if (!current) return null;

      let episodes = episodesOverride ?? getCachedShowEpisodes(showId) ?? [];
      if (episodes.length === 0) {
        try {
          episodes = await fetchShowEpisodesFromTvmaze(showId);
        } catch {
          episodes = [];
        }
      }

      const step = findNextEpisodeStep(
        episodes,
        current.season,
        current.episode
      );
      updateShowProgress(showId, step.season, step.episode);
      return step;
    },
    [updateShowProgress]
  );

  /**
   * Two-state Watching <-> Caught Up toggle that ALWAYS keeps the show inside Kelly's Shows:
   * - Watching -> Caught Up: advances (season, episode) to latest aired episode, unpins if pinned,
   *   and moves the card to the very bottom of Kelly's Shows.
   * - Caught Up -> Watching: switches back to Watching and moves card back above Caught Up shows.
   */
  const toggleShowWatchStatus = useCallback(
    async (
      showId: number,
      episodesOverride?: TvmazeEpisode[]
    ): Promise<{
      status: TvmazeWatchStatus;
      season: number | null;
      episode: number | null;
      showName: string;
    } | null> => {
      const current = allShowsRef.current.find((s) => s.id === showId);
      if (!current) return null;

      const wasCaughtUp = isShowCaughtUp(current);
      const nextStatus: TvmazeWatchStatus = wasCaughtUp
        ? 'watching'
        : 'caught_up';
      const now = new Date().toISOString();

      if (nextStatus === 'watching') {
        mutateActiveShows((prev) => {
          const tiers = splitKellysTiers(prev.filter(isKellysShow));
          const caughtIdx = tiers.caughtUp.findIndex((s) => s.id === showId);
          if (caughtIdx >= 0) {
            const [moved] = tiers.caughtUp.splice(caughtIdx, 1);
            tiers.unpinnedWatching.push({
              ...moved,
              isPinned: false,
              watchStatus: 'watching',
              isCaughtUp: false,
              updatedAt: now,
            });
          }
          return mergeKellysTiersIntoAll(prev, tiers);
        });

        return {
          status: 'watching',
          season: current.season,
          episode: current.episode,
          showName: current.name,
        };
      }

      // Switching Watching -> Caught Up
      let episodes = episodesOverride ?? getCachedShowEpisodes(showId);
      let latestAired = episodes ? findLatestAiredEpisode(episodes) : null;

      const targetSeason =
        latestAired?.season ?? current.totalSeasons ?? current.season ?? 1;
      const targetEpisode = latestAired?.number ?? current.episode ?? 1;

      // Apply immediate optimistic state: unpin, mark Caught Up, advance to latest known aired ep, move to very bottom
      mutateActiveShows((prev) => {
        const tiers = splitKellysTiers(prev.filter(isKellysShow));
        let target: TvmazeShow | null = null;

        const pIdx = tiers.pinnedWatching.findIndex((s) => s.id === showId);
        if (pIdx >= 0) {
          [target] = tiers.pinnedWatching.splice(pIdx, 1);
        }
        if (!target) {
          const uIdx = tiers.unpinnedWatching.findIndex((s) => s.id === showId);
          if (uIdx >= 0) {
            [target] = tiers.unpinnedWatching.splice(uIdx, 1);
          }
        }
        if (!target) {
          const cIdx = tiers.caughtUp.findIndex((s) => s.id === showId);
          if (cIdx >= 0) {
            [target] = tiers.caughtUp.splice(cIdx, 1);
          }
        }

        if (target) {
          tiers.caughtUp.push({
            ...target,
            season: targetSeason,
            episode: targetEpisode,
            isPinned: false,
            watchStatus: 'caught_up',
            isCaughtUp: true,
            hasNewEpisode: false,
            newEpisodeLabel: null,
            updatedAt: now,
          });
        }
        return mergeKellysTiersIntoAll(prev, tiers);
      });

      // If episodes weren't cached yet, fetch exact latest aired episode from TVmaze and refine progress
      if (!episodes) {
        try {
          const fetchedEpisodes = await fetchShowEpisodesFromTvmaze(showId);
          latestAired = findLatestAiredEpisode(fetchedEpisodes);
          if (
            latestAired &&
            (latestAired.season !== targetSeason ||
              latestAired.number !== targetEpisode)
          ) {
            const refinedSeason = latestAired.season;
            const refinedEpisode = latestAired.number;
            const seasonCount = groupEpisodesBySeason(fetchedEpisodes).length;
            mutateActiveShows((prev) =>
              prev.map((s) =>
                s.id === showId && isShowCaughtUp(s)
                  ? {
                      ...s,
                      season: refinedSeason,
                      episode: refinedEpisode,
                      totalSeasons: seasonCount || s.totalSeasons,
                      totalEpisodes: fetchedEpisodes.length || s.totalEpisodes,
                      updatedAt: new Date().toISOString(),
                    }
                  : s
              )
            );
            return {
              status: 'caught_up',
              season: refinedSeason,
              episode: refinedEpisode,
              showName: current.name,
            };
          }
        } catch {
          // Keep optimistic fallback
        }
      }

      return {
        status: 'caught_up',
        season: targetSeason,
        episode: targetEpisode,
        showName: current.name,
      };
    },
    [mutateActiveShows]
  );

  /**
   * Toggle Pin status on a Kelly's show.
   * Pinning moves the show to the top of pinned Watching shows (and switches Caught Up back to Watching).
   * Unpinning moves the show to the top of unpinned Watching shows.
   */
  const togglePinShow = useCallback(
    (showId: number): { pinned: boolean; showName: string } | null => {
      const current = allShowsRef.current.find((s) => s.id === showId);
      if (!current) return null;
      const nextPinned = !current.isPinned;
      const now = new Date().toISOString();

      mutateActiveShows((prev) => {
        const tiers = splitKellysTiers(prev.filter(isKellysShow));
        let target: TvmazeShow | null = null;

        for (const list of [
          tiers.pinnedWatching,
          tiers.unpinnedWatching,
          tiers.caughtUp,
        ]) {
          const idx = list.findIndex((s) => s.id === showId);
          if (idx >= 0) {
            [target] = list.splice(idx, 1);
            break;
          }
        }

        if (target) {
          const updated: TvmazeShow = {
            ...target,
            isPinned: nextPinned,
            watchStatus: 'watching',
            isCaughtUp: false,
            updatedAt: now,
          };
          if (nextPinned) {
            tiers.pinnedWatching.unshift(updated);
          } else {
            tiers.unpinnedWatching.unshift(updated);
          }
        }

        return mergeKellysTiersIntoAll(prev, tiers);
      });

      return { pinned: nextPinned, showName: current.name };
    },
    [mutateActiveShows]
  );

  const moveShowToTop = useCallback(
    (showId: number) => {
      const now = new Date().toISOString();
      mutateActiveShows((prev) => {
        const tiers = splitKellysTiers(prev.filter(isKellysShow));
        for (const list of [
          tiers.pinnedWatching,
          tiers.unpinnedWatching,
          tiers.caughtUp,
        ]) {
          const idx = list.findIndex((s) => s.id === showId);
          if (idx > 0) {
            const [moved] = list.splice(idx, 1);
            list.unshift({ ...moved, updatedAt: now });
            break;
          }
        }
        return mergeKellysTiersIntoAll(prev, tiers);
      });
    },
    [mutateActiveShows]
  );

  const moveShowStep = useCallback(
    (showId: number, direction: 'up' | 'down') => {
      const now = new Date().toISOString();
      mutateActiveShows((prev) => {
        const tiers = splitKellysTiers(prev.filter(isKellysShow));
        for (const list of [
          tiers.pinnedWatching,
          tiers.unpinnedWatching,
          tiers.caughtUp,
        ]) {
          const idx = list.findIndex((s) => s.id === showId);
          if (idx >= 0) {
            const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
            if (targetIdx < 0 || targetIdx >= list.length) return prev;
            const [moved] = list.splice(idx, 1);
            list.splice(targetIdx, 0, { ...moved, updatedAt: now });
            break;
          }
        }
        return mergeKellysTiersIntoAll(prev, tiers);
      });
    },
    [mutateActiveShows]
  );

  const updateShowViewers = useCallback(
    (showId: number, viewers: string[]) => {
      const cleaned = Array.from(
        new Set(viewers.map((v) => v.trim()).filter(Boolean))
      );
      const now = new Date().toISOString();
      mutateActiveShows((prev) =>
        prev.map((s) =>
          s.id === showId ? { ...s, viewers: cleaned, updatedAt: now } : s
        )
      );
    },
    [mutateActiveShows]
  );

  const updateShowFolder = useCallback(
    (showId: number, folder: string) => {
      const trimmed = folder.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      mutateActiveShows((prev) =>
        prev.map((s) =>
          s.id === showId ? { ...s, folder: trimmed, updatedAt: now } : s
        )
      );
    },
    [mutateActiveShows]
  );

  const deleteShows = useCallback(
    (showIds: number[]): TvmazeShow[] => {
      if (showIds.length === 0) return [];
      const idSet = new Set(showIds);
      const removed = allShowsRef.current.filter((s) => idSet.has(s.id));
      if (removed.length === 0) return [];

      for (const id of idSet) {
        extraIgnoredIdsRef.current.add(id);
      }

      mutateActiveShows(
        (prev) => {
          const remaining = prev.filter((s) => !idSet.has(s.id));
          const tiers = splitKellysTiers(remaining.filter(isKellysShow));
          return mergeKellysTiersIntoAll(remaining, tiers);
        },
        { immediateSync: true }
      );

      return removed;
    },
    [mutateActiveShows]
  );

  const restoreDeletedShows = useCallback(
    (restoredShows: TvmazeShow[]) => {
      if (restoredShows.length === 0) return;
      for (const s of restoredShows) {
        extraIgnoredIdsRef.current.delete(s.id);
        restoredShowIdsRef.current.add(s.id);
        dirtyShowIdsRef.current.add(s.id);
      }
      const now = new Date().toISOString();

      mutateActiveShows(
        (prev) => {
          const existingIds = new Set(prev.map((s) => s.id));
          const toAdd = restoredShows
            .filter((s) => !existingIds.has(s.id))
            .map((s) => ({ ...s, updatedAt: now }));
          const combined = [...prev, ...toAdd];
          const tiers = splitKellysTiers(combined.filter(isKellysShow));
          return mergeKellysTiersIntoAll(combined, tiers);
        },
        { immediateSync: true }
      );
    },
    [mutateActiveShows]
  );

  const bulkSetWatchStatus = useCallback(
    (
      showIds: number[],
      status: TvmazeWatchStatus,
      episodesMap?: Map<number, TvmazeEpisode[]>
    ) => {
      if (showIds.length === 0) return;
      const idSet = new Set(showIds);
      const now = new Date().toISOString();

      mutateActiveShows((prev) => {
        const tiers = splitKellysTiers(prev.filter(isKellysShow));

        if (status === 'caught_up') {
          const moved: TvmazeShow[] = [];
          tiers.pinnedWatching = tiers.pinnedWatching.filter((s) => {
            if (!idSet.has(s.id)) return true;
            moved.push(s);
            return false;
          });
          tiers.unpinnedWatching = tiers.unpinnedWatching.filter((s) => {
            if (!idSet.has(s.id)) return true;
            moved.push(s);
            return false;
          });
          for (const show of moved) {
            const eps = episodesMap?.get(show.id) ?? getCachedShowEpisodes(show.id);
            const latest = eps ? findLatestAiredEpisode(eps) : null;
            tiers.caughtUp.push({
              ...show,
              season: latest?.season ?? show.totalSeasons ?? show.season ?? 1,
              episode: latest?.number ?? show.episode ?? 1,
              isPinned: false,
              watchStatus: 'caught_up',
              isCaughtUp: true,
              hasNewEpisode: false,
              newEpisodeLabel: null,
              updatedAt: now,
            });
          }
        } else {
          const moved: TvmazeShow[] = [];
          tiers.caughtUp = tiers.caughtUp.filter((s) => {
            if (!idSet.has(s.id)) return true;
            moved.push(s);
            return false;
          });
          for (const show of moved) {
            tiers.unpinnedWatching.push({
              ...show,
              isPinned: false,
              watchStatus: 'watching',
              isCaughtUp: false,
              updatedAt: now,
            });
          }
        }

        return mergeKellysTiersIntoAll(prev, tiers);
      });
    },
    [mutateActiveShows]
  );

  const bulkSetPinned = useCallback(
    (showIds: number[], pinned: boolean) => {
      if (showIds.length === 0) return;
      const idSet = new Set(showIds);
      const now = new Date().toISOString();

      mutateActiveShows((prev) => {
        const tiers = splitKellysTiers(prev.filter(isKellysShow));
        const selected: TvmazeShow[] = [];

        tiers.pinnedWatching = tiers.pinnedWatching.filter((s) => {
          if (!idSet.has(s.id)) return true;
          selected.push(s);
          return false;
        });
        tiers.unpinnedWatching = tiers.unpinnedWatching.filter((s) => {
          if (!idSet.has(s.id)) return true;
          selected.push(s);
          return false;
        });
        tiers.caughtUp = tiers.caughtUp.filter((s) => {
          if (!idSet.has(s.id)) return true;
          selected.push(s);
          return false;
        });

        const updatedSelected = selected.map((s) => ({
          ...s,
          isPinned: pinned,
          watchStatus: 'watching' as const,
          isCaughtUp: false,
          updatedAt: now,
        }));

        if (pinned) {
          tiers.pinnedWatching = [...updatedSelected, ...tiers.pinnedWatching];
        } else {
          tiers.unpinnedWatching = [
            ...updatedSelected,
            ...tiers.unpinnedWatching,
          ];
        }

        return mergeKellysTiersIntoAll(prev, tiers);
      });
    },
    [mutateActiveShows]
  );

  const bulkChangeFolder = useCallback(
    (showIds: number[], folder: string) => {
      const trimmed = folder.trim();
      if (showIds.length === 0 || !trimmed) return;
      const idSet = new Set(showIds);
      const now = new Date().toISOString();
      mutateActiveShows((prev) =>
        prev.map((s) =>
          idSet.has(s.id) ? { ...s, folder: trimmed, updatedAt: now } : s
        )
      );
    },
    [mutateActiveShows]
  );

  /**
   * Silently enriches a show's totalSeasons, totalEpisodes, nextAirDate, and nextEpisodeLabel
   * from fetched TVmaze episode lists. If a `✓ Caught Up` show has a strictly aired episode
   * ahead of its saved progress, also promotes it back to Watching with the `🆕` badge and syncs.
   */
  const hydrateShowEpisodeMeta = useCallback(
    (showId: number, episodes: TvmazeEpisode[]) => {
      if (episodes.length === 0) return;
      const seasons = groupEpisodesBySeason(episodes);
      const nextEp = findNextUpcomingEpisode(episodes);
      const nextAirDate = nextEp?.airdate ?? null;
      const nextEpisodeLabel = nextEp
        ? formatSeasonEpisodeCode(nextEp.season, nextEp.number)
        : null;

      // Check whether this show is Caught Up and now has a newly aired episode
      const existingShow = allShowsRef.current.find((s) => s.id === showId);
      const latestAired = findLatestStrictlyAiredEpisode(episodes);
      const shouldPromoteNewEp = Boolean(
        existingShow &&
          isShowCaughtUp(existingShow) &&
          typeof existingShow.season === 'number' &&
          existingShow.season > 0 &&
          latestAired &&
          (latestAired.season > existingShow.season ||
            (latestAired.season === existingShow.season &&
              latestAired.number > (existingShow.episode ?? 0)))
      );

      if (shouldPromoteNewEp && latestAired) {
        const promoLabel = formatSeasonEpisodeCode(
          latestAired.season,
          latestAired.number
        );
        const now = new Date().toISOString();
        mutateActiveShows(
          (prev) => {
            const target = prev.find((s) => s.id === showId);
            if (!target || !isShowCaughtUp(target)) return prev;

            const totalSeasons = seasons.length || target.totalSeasons;
            const totalEpisodes = episodes.length || target.totalEpisodes;
            const resolvedNextAir = nextAirDate ?? target.nextAirDate;
            const resolvedNextLabel =
              nextEpisodeLabel ?? target.nextEpisodeLabel;

            if (!isKellysShow(target)) {
              return prev.map((s) =>
                s.id === showId
                  ? {
                      ...s,
                      isPinned: false,
                      watchStatus: 'watching',
                      isCaughtUp: false,
                      hasNewEpisode: true,
                      newEpisodeLabel: promoLabel,
                      totalSeasons,
                      totalEpisodes,
                      nextAirDate: resolvedNextAir,
                      nextEpisodeLabel: resolvedNextLabel,
                      updatedAt: now,
                    }
                  : s
              );
            }

            const tiers = splitKellysTiers(prev.filter(isKellysShow));
            const cIdx = tiers.caughtUp.findIndex((s) => s.id === showId);
            if (cIdx >= 0) {
              const [moved] = tiers.caughtUp.splice(cIdx, 1);
              tiers.unpinnedWatching.unshift({
                ...moved,
                isPinned: false,
                watchStatus: 'watching',
                isCaughtUp: false,
                hasNewEpisode: true,
                newEpisodeLabel: promoLabel,
                totalSeasons,
                totalEpisodes,
                nextAirDate: resolvedNextAir,
                nextEpisodeLabel: resolvedNextLabel,
                updatedAt: now,
              });
            }
            return mergeKellysTiersIntoAll(prev, tiers);
          },
          { immediateSync: true }
        );
        return;
      }

      mutateActiveShows(
        (prev) => {
          let changed = false;
          const next = prev.map((show) => {
            if (show.id !== showId) return show;
            const totalSeasons = seasons.length || show.totalSeasons;
            const totalEpisodes = episodes.length || show.totalEpisodes;
            const resolvedNextAir = nextAirDate ?? show.nextAirDate;
            const resolvedNextLabel = nextEpisodeLabel ?? show.nextEpisodeLabel;

            if (
              show.totalSeasons === totalSeasons &&
              show.totalEpisodes === totalEpisodes &&
              show.nextAirDate === resolvedNextAir &&
              show.nextEpisodeLabel === resolvedNextLabel
            ) {
              return show;
            }
            changed = true;
            return {
              ...show,
              totalSeasons,
              totalEpisodes,
              nextAirDate: resolvedNextAir,
              nextEpisodeLabel: resolvedNextLabel,
            };
          });
          return changed ? next : prev;
        },
        { skipSync: true }
      );
    },
    [mutateActiveShows]
  );

  return {
    shows,
    allActiveShows,
    availableFolders,
    availableViewers,
    tvmazeWebAppUrl,
    syncStatus,
    hasCompletedInitialPull,
    lastSyncedAt,
    syncError,
    refreshKellysShows,
    forcePushKellysShows,
    updateTvmazeWebAppUrl,
    resetTvmazeWebAppUrl,
    importTvmazeJson,
    updateShowProgress,
    markShowWatchedFromCalendar,
    markShowCaughtUpAtEpisode,
    incrementShowEpisode,
    toggleShowWatchStatus,
    togglePinShow,
    moveShowToTop,
    moveShowStep,
    updateShowViewers,
    updateShowFolder,
    deleteShows,
    restoreDeletedShows,
    bulkSetWatchStatus,
    bulkSetPinned,
    bulkChangeFolder,
    hydrateShowEpisodeMeta,
  };
}
