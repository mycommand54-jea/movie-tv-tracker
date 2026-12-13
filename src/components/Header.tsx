import { useRef } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Settings,
  Upload,
} from 'lucide-react';
import type { SyncStatus } from '../types/movie';

interface HeaderProps {
  syncStatus: SyncStatus;
  onOpenSyncSettings: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onResetHome: () => void;
}

function getSyncMeta(status: SyncStatus): {
  label: string;
  classes: string;
} {
  if (status === 'syncing') {
    return {
      label: 'Syncing...',
      classes: 'border-[#01B4E4]/50 bg-[#01B4E4]/15 text-[#7CE3FF]',
    };
  }
  if (status === 'error') {
    return {
      label: 'Sync Error',
      classes: 'border-rose-500/50 bg-rose-500/15 text-rose-300',
    };
  }
  if (status === 'synced') {
    return {
      label: 'Synced',
      classes: 'border-[#21D07A]/40 bg-[#21D07A]/12 text-[#6EE7B7]',
    };
  }
  return {
    label: 'Sync',
    classes: 'border-white/[0.12] bg-[#0F1D2E] text-slate-300 hover:text-white',
  };
}

export function Header({
  syncStatus,
  onOpenSyncSettings,
  onExportJson,
  onImportJsonFile,
  onResetHome,
}: HeaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncMeta = getSyncMeta(syncStatus);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    e.target.value = '';
  }

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-white/[0.08] bg-[#08121E]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 sm:gap-6 px-4 sm:px-6 lg:px-8">
        {/* Left: Single-line Brand Title */}
        <button
          type="button"
          onClick={onResetHome}
          className="font-display text-base sm:text-xl font-extrabold tracking-tight text-white transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#08121E] rounded whitespace-nowrap shrink-0"
        >
          Movie and TV <span className="text-[#01B4E4]">Tracker</span>
        </button>

        {/* Right: Live Synced Status Pill, Sync Settings, and Import / Export JSON */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSyncSettings}
            aria-label={`Google Sheets Sync Status: ${syncMeta.label}`}
            title="Google Sheets sync status"
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] ${syncMeta.classes}`}
          >
            {syncStatus === 'syncing' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : syncStatus === 'error' ? (
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            ) : syncStatus === 'synced' ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{syncMeta.label}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSyncSettings}
            aria-label="Sync Settings"
            title="Sync Settings"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0F1D2E] px-2.5 sm:px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/55 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
          >
            <Settings className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
            <span className="hidden md:inline">Sync Settings</span>
          </button>

          <div className="inline-flex items-center overflow-hidden rounded-lg border border-white/[0.1] bg-[#0F1D2E] shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Import JSON backup"
              title="Import JSON backup"
              className="inline-flex h-9 items-center gap-1.5 border-r border-white/[0.08] px-2.5 sm:px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.06] hover:text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
            >
              <Upload className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
              <span className="hidden sm:inline">Import</span>
            </button>

            <button
              type="button"
              onClick={onExportJson}
              aria-label="Export JSON backup"
              title="Export JSON backup"
              className="inline-flex h-9 items-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.06] hover:text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
            >
              <Download className="h-3.5 w-3.5 text-[#01B4E4]" aria-hidden="true" />
              <span className="hidden sm:inline">Export JSON</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      </div>
    </header>
  );
}
