import { useCallback, useEffect, useState } from 'react';
import {
  fetchEspnBearsSchedule,
  loadCachedEspnBearsGames,
} from '../services/espnBears';
import type { BearsGame, SyncStatus } from '../types/movie';

export function useBearsSchedule() {
  const [espnGames, setEspnGames] = useState<BearsGame[]>(
    () => loadCachedEspnBearsGames().games
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    () => loadCachedEspnBearsGames().fetchedAt
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);

  const refreshBearsSchedule = useCallback(async (signal?: AbortSignal) => {
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const { games, fetchedAt } = await fetchEspnBearsSchedule(signal);
      if (signal?.aborted) return { ok: false, count: 0 };
      setEspnGames(games);
      setLastSyncedAt(fetchedAt);
      setSyncStatus('synced');
      setSyncError(null);
      return { ok: true, count: games.length };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, count: 0 };
      }
      setSyncStatus('error');
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch live Chicago Bears schedule from ESPN.'
      );
      return { ok: false, count: 0 };
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshBearsSchedule(controller.signal);
    return () => controller.abort();
  }, [refreshBearsSchedule]);

  return {
    espnGames,
    bearsSyncStatus: syncStatus,
    bearsLastSyncedAt: lastSyncedAt,
    bearsSyncError: syncError,
    refreshBearsSchedule,
  };
}
