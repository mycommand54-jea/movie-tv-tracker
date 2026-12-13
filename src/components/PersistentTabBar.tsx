import { useState } from 'react';
import { BarChart3, CalendarDays, FolderPlus, Plus, Tv, X } from 'lucide-react';
import { FOLDER_ACCENTS, NAV_SECTIONS } from '../config/tmdb';
import type {
  AppSectionId,
  FolderAccent,
  WatchlistFolder,
} from '../types/movie';

interface PersistentTabBarProps {
  activeSection: AppSectionId;
  activeFolderId: string | null;
  folders: WatchlistFolder[];
  kellysShowsCount: number;
  onSelectDiscoveryTab: (
    section: Exclude<AppSectionId, 'folders' | 'kellys_shows'>
  ) => void;
  onSelectFolderTab: (folderId: string) => void;
  onSelectKellysShowsTab: () => void;
  onCreateFolder: (name: string, accent: FolderAccent) => WatchlistFolder | null;
}

function getAccentDotClass(accent: FolderAccent): string {
  return (
    FOLDER_ACCENTS.find((a) => a.id === accent)?.swatchClass ?? 'bg-[#01B4E4]'
  );
}

export function PersistentTabBar({
  activeSection,
  activeFolderId,
  folders,
  kellysShowsCount,
  onSelectDiscoveryTab,
  onSelectFolderTab,
  onSelectKellysShowsTab,
  onCreateFolder,
}: PersistentTabBarProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAccent, setNewAccent] = useState<FolderAccent>('cyan');

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const created = onCreateFolder(trimmed, newAccent);
    if (created) {
      onSelectFolderTab(created.id);
      setNewName('');
      setNewAccent('cyan');
      setIsCreating(false);
    }
  }

  return (
    <div className="border-b border-white/[0.08] bg-[#0B1624]/95">
      <div
        role="tablist"
        aria-label="Views, Watchlist Folders, and Kelly's Shows"
        className="mx-auto max-w-[1440px] space-y-2 px-4 py-2.5 sm:px-6 lg:px-8"
      >
        {/* Row 1: Discovery & Calendar Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {NAV_SECTIONS.map((section) => {
            const isActive = activeSection === section.id;
            const isCalendar = section.id === 'calendar';
            const isCalendarStats = section.id === 'calendar_stats';
            return (
              <button
                key={section.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onSelectDiscoveryTab(section.id)}
                className={`inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-full border px-3 sm:px-3.5 text-xs sm:text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] ${
                  isActive
                    ? 'border-[#01B4E4] bg-[#01B4E4] text-[#05121D]'
                    : 'border-white/[0.08] bg-[#0F1D2E] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {isCalendar && (
                  <CalendarDays
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                {isCalendarStats && (
                  <BarChart3
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>{section.label}</span>
              </button>
            );
          })}
        </div>

        {/* Row 2: Watchlist Folders & Kelly's Shows */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
          {/* Watchlist Folder Pill Tabs with Live Counts */}
          {folders.map((folder) => {
            const isActive =
              activeSection === 'folders' && activeFolderId === folder.id;
            return (
              <button
                key={folder.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onSelectFolderTab(folder.id)}
                className={`inline-flex h-8 sm:h-9 items-center gap-1.5 sm:gap-2 rounded-full border px-3 sm:px-3.5 text-xs sm:text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] ${
                  isActive
                    ? 'border-[#01B4E4] bg-[#01B4E4]/20 text-white ring-1 ring-[#01B4E4]/50'
                    : 'border-white/[0.08] bg-[#0F1D2E] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full shrink-0 ${getAccentDotClass(
                    folder.accent
                  )}`}
                />
                <span>{folder.name}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isActive ? 'text-[#7CE3FF]' : 'text-slate-400'
                  }`}
                >
                  ({folder.items.length})
                </span>
              </button>
            );
          })}

          {/* Quick + New Folder Trigger */}
          {!isCreating ? (
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              aria-label="Create custom folder"
              title="Create custom folder"
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-full border border-dashed border-white/[0.18] bg-transparent px-3 text-xs font-medium text-slate-400 transition-colors hover:border-[#01B4E4]/60 hover:text-[#7CE3FF] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New</span>
            </button>
          ) : (
            <form
              onSubmit={handleCreateSubmit}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#01B4E4]/60 bg-[#0F1D2E] pl-3 pr-1.5 py-0.5 shrink-0"
            >
              <input
                type="text"
                autoFocus
                maxLength={32}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Folder name..."
                aria-label="New folder name"
                className="h-7 w-28 sm:w-36 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
              <div className="hidden sm:flex items-center gap-1">
                {FOLDER_ACCENTS.slice(0, 5).map((accent) => (
                  <button
                    key={accent.id}
                    type="button"
                    onClick={() => setNewAccent(accent.id)}
                    aria-label={`Color ${accent.label}`}
                    className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                      newAccent === accent.id
                        ? 'border-white'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full ${accent.swatchClass}`}
                    />
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={!newName.trim()}
                aria-label="Add folder"
                className="inline-flex h-7 items-center gap-1 rounded-full bg-[#01B4E4] px-2.5 text-[11px] font-semibold text-[#05121D] hover:bg-[#2BC7F2] disabled:opacity-40 whitespace-nowrap"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setNewName('');
                }}
                aria-label="Cancel new folder"
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          )}

          {/* Subtle Divider between Movie Folders & Kelly's TV Shows */}
          <span
            aria-hidden="true"
            className="hidden sm:inline-block mx-1 h-5 w-px bg-white/[0.12] shrink-0"
          />

          {/* Dedicated Kelly's Shows (TVmaze) Tab */}
          <button
            role="tab"
            type="button"
            aria-selected={activeSection === 'kellys_shows'}
            onClick={onSelectKellysShowsTab}
            className={`inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-full border px-3 sm:px-3.5 text-xs sm:text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] ${
              activeSection === 'kellys_shows'
                ? 'border-fuchsia-400 bg-fuchsia-500/20 text-white ring-1 ring-fuchsia-400/50'
                : 'border-white/[0.08] bg-[#0F1D2E] text-slate-300 hover:border-fuchsia-400/45 hover:text-white'
            }`}
          >
            <Tv
              className={`h-3.5 w-3.5 shrink-0 ${
                activeSection === 'kellys_shows'
                  ? 'text-fuchsia-300'
                  : 'text-fuchsia-400/80'
              }`}
              aria-hidden="true"
            />
            <span>Kelly&apos;s Shows</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                activeSection === 'kellys_shows'
                  ? 'text-fuchsia-200'
                  : 'text-slate-400'
              }`}
            >
              ({kellysShowsCount})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
