import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Loader2,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  DEFAULT_SHEETS_WEB_APP_URL,
  DEFAULT_TVMAZE_WEB_APP_URL,
} from '../config/tmdb';
import type { SyncStatus, WatchlistFolder } from '../types/movie';

interface SyncSettingsModalProps {
  isOpen: boolean;
  webAppUrl: string;
  tvmazeWebAppUrl: string;
  syncStatus: SyncStatus;
  tvmazeSyncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  folders: WatchlistFolder[];
  totalSyncRowCount: number;
  calendarEventCount: number;
  birthdayCount: number;
  dismissedCount: number;
  kellysShowsCount: number;
  onClose: () => void;
  onSaveUrl: (url: string) => void;
  onResetUrl: () => void;
  onSaveTvmazeUrl: (url: string) => void;
  onResetTvmazeUrl: () => void;
  onClearDismissed: () => void;
  onPullNow: (overrideTvmazeUrl?: string) => Promise<boolean>;
  onForcePush: () => Promise<boolean>;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently synced';
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function SyncSettingsModal({
  isOpen,
  webAppUrl,
  tvmazeWebAppUrl,
  syncStatus,
  tvmazeSyncStatus,
  lastSyncedAt,
  syncError,
  folders,
  totalSyncRowCount,
  calendarEventCount,
  birthdayCount,
  dismissedCount,
  kellysShowsCount,
  onClose,
  onSaveUrl,
  onResetUrl,
  onSaveTvmazeUrl,
  onResetTvmazeUrl,
  onClearDismissed,
  onPullNow,
  onForcePush,
}: SyncSettingsModalProps) {
  const [urlInput, setUrlInput] = useState(webAppUrl);
  const [urlSavedNotice, setUrlSavedNotice] = useState(false);
  const [tvmazeUrlInput, setTvmazeUrlInput] = useState(tvmazeWebAppUrl);
  const [tvmazeUrlSavedNotice, setTvmazeUrlSavedNotice] = useState(false);

  useEffect(() => {
    setUrlInput(webAppUrl);
    setUrlSavedNotice(false);
  }, [webAppUrl, isOpen]);

  useEffect(() => {
    setTvmazeUrlInput(tvmazeWebAppUrl);
    setTvmazeUrlSavedNotice(false);
  }, [tvmazeWebAppUrl, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isSyncing = syncStatus === 'syncing' || tvmazeSyncStatus === 'syncing';
  const isCustomUrl = webAppUrl !== DEFAULT_SHEETS_WEB_APP_URL;
  const hasUnsavedUrl = urlInput.trim() !== webAppUrl;
  const isCustomTvmazeUrl = tvmazeWebAppUrl !== DEFAULT_TVMAZE_WEB_APP_URL;
  const hasUnsavedTvmazeUrl = tvmazeUrlInput.trim() !== tvmazeWebAppUrl;

  function handleSaveSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSaveUrl(urlInput);
    setUrlSavedNotice(true);
    window.setTimeout(() => setUrlSavedNotice(false), 2400);
  }

  function handleSaveTvmazeSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSaveTvmazeUrl(tvmazeUrlInput);
    setTvmazeUrlSavedNotice(true);
    window.setTimeout(() => setTvmazeUrlSavedNotice(false), 2400);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-settings-title"
      className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/[0.1] bg-[#0D1A2B] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] p-5">
          <div>
            <h2
              id="sync-settings-title"
              className="font-display text-lg font-bold text-white"
            >
              Google Sheets Two-Way Sync
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Movie and TV Tracker changes auto-save locally and sync to your
              Google Sheet after 1 second.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync settings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Live Sync Status Summary */}
          <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#08121E] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              {syncStatus === 'syncing' && (
                <Loader2
                  className="mt-0.5 h-5 w-5 animate-spin text-[#01B4E4] shrink-0"
                  aria-hidden="true"
                />
              )}
              {syncStatus === 'synced' && (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 text-[#21D07A] shrink-0"
                  aria-hidden="true"
                />
              )}
              {syncStatus === 'error' && (
                <AlertCircle
                  className="mt-0.5 h-5 w-5 text-rose-400 shrink-0"
                  aria-hidden="true"
                />
              )}
              {syncStatus === 'idle' && (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 text-slate-400 shrink-0"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">
                  {syncStatus === 'syncing'
                    ? 'Syncing with Google Sheets...'
                    : syncStatus === 'synced'
                      ? 'Synced'
                      : syncStatus === 'error'
                        ? 'Sync Error'
                        : 'Ready to Sync'}
                </div>
                <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                  {syncStatus === 'error' && syncError
                    ? syncError
                    : `Last sync: ${formatSyncTime(lastSyncedAt)}`}
                </div>
              </div>
            </div>

            <div className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
              {totalSyncRowCount}{' '}
              {totalSyncRowCount === 1 ? 'record' : 'records'}
            </div>
          </div>

          {/* Manual Sync Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => {
                if (hasUnsavedUrl) onSaveUrl(urlInput);
                const nextTvmazeUrl = hasUnsavedTvmazeUrl
                  ? tvmazeUrlInput.trim()
                  : undefined;
                if (hasUnsavedTvmazeUrl) onSaveTvmazeUrl(tvmazeUrlInput);
                onPullNow(nextTvmazeUrl);
              }}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#01B4E4] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
            >
              <CloudDownload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sync Now / Pull from Sheet</span>
            </button>

            <button
              type="button"
              disabled={isSyncing}
              onClick={() => {
                if (hasUnsavedUrl) onSaveUrl(urlInput);
                onForcePush();
              }}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/[0.14] bg-[#0F1D2E] px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-100 transition-colors hover:border-[#01B4E4]/60 hover:bg-[#13263B] hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
            >
              <CloudUpload
                className="h-4 w-4 text-[#01B4E4] shrink-0"
                aria-hidden="true"
              />
              <span>Force Push to Sheet</span>
            </button>
          </div>

          {/* Web App URL Configuration */}
          <form
            onSubmit={handleSaveSubmit}
            className="space-y-3 border-t border-white/[0.08] pt-5"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sheets-webapp-url"
                className="text-xs font-semibold text-slate-300"
              >
                Google Apps Script Web App URL
              </label>
              {isCustomUrl && (
                <span className="text-[11px] text-[#7CE3FF]">Custom URL</span>
              )}
            </div>

            <input
              id="sheets-webapp-url"
              type="url"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={DEFAULT_SHEETS_WEB_APP_URL}
              className="h-11 w-full rounded-xl border border-white/[0.12] bg-[#08121E] px-3.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetUrl();
                  setUrlInput(DEFAULT_SHEETS_WEB_APP_URL);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset to Default URL</span>
              </button>

              <div className="flex items-center gap-2.5">
                {urlSavedNotice && (
                  <span className="text-xs font-medium text-[#21D07A]">
                    URL saved
                  </span>
                )}
                <button
                  type="submit"
                  disabled={!hasUnsavedUrl || !urlInput.trim()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0F1D2E] px-3.5 text-xs font-semibold text-slate-100 transition-colors hover:border-[#01B4E4]/60 hover:text-white disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
                  <span>Save URL</span>
                </button>
              </div>
            </div>
          </form>

          {/* TVmaze Sheet Web App URL Configuration (Kelly's Shows) */}
          <form
            onSubmit={handleSaveTvmazeSubmit}
            className="space-y-3 border-t border-white/[0.08] pt-5"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="tvmaze-webapp-url"
                className="text-xs font-semibold text-slate-300"
              >
                TVmaze Sheet Web App URL (Kelly&apos;s Shows)
              </label>
              {isCustomTvmazeUrl && (
                <span className="text-[11px] text-fuchsia-300">Custom URL</span>
              )}
            </div>

            <input
              id="tvmaze-webapp-url"
              type="url"
              required
              value={tvmazeUrlInput}
              onChange={(e) => setTvmazeUrlInput(e.target.value)}
              placeholder={DEFAULT_TVMAZE_WEB_APP_URL}
              className="h-11 w-full rounded-xl border border-white/[0.12] bg-[#08121E] px-3.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetTvmazeUrl();
                  setTvmazeUrlInput(DEFAULT_TVMAZE_WEB_APP_URL);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset TVmaze URL</span>
              </button>

              <div className="flex items-center gap-2.5">
                {tvmazeUrlSavedNotice && (
                  <span className="text-xs font-medium text-[#21D07A]">
                    TVmaze URL saved
                  </span>
                )}
                <button
                  type="submit"
                  disabled={!hasUnsavedTvmazeUrl || !tvmazeUrlInput.trim()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0F1D2E] px-3.5 text-xs font-semibold text-slate-100 transition-colors hover:border-[#01B4E4]/60 hover:text-white disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
                  <span>Save TVmaze URL</span>
                </button>
              </div>
            </div>
          </form>

          {/* Synced Data Breakdown */}
          <div className="border-t border-white/[0.08] pt-4 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-400">
                Synced Folders
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                {folders.map((folder) => (
                  <span key={folder.id} className="inline-flex items-center gap-1.5">
                    <span>{folder.name}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      ({folder.items.length})
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-400">
                Synced Calendar & Discovery Data
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span>Scheduled Days</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    ({calendarEventCount})
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span>Birthdays</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    ({birthdayCount})
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span>Hidden Movies</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    ({dismissedCount})
                  </span>
                  {dismissedCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearDismissed}
                      className="ml-1 text-[11px] font-semibold text-[#7CE3FF] underline-offset-2 hover:underline"
                    >
                      Restore all
                    </button>
                  )}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span>Kelly&apos;s Shows (TVmaze)</span>
                  <span className="font-mono tabular-nums text-fuchsia-300">
                    ({kellysShowsCount})
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
