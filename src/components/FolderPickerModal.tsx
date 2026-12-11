import { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Film,
  Folder,
  FolderPlus,
  Layers,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import {
  FOLDER_ACCENTS,
  getPosterUrl,
  HOLIDAY_TAG_OPTIONS,
} from '../config/tmdb';
import { formatUSDate } from '../services/tmdb';
import type {
  EnrichedMovie,
  FolderAccent,
  MovieCollection,
  WatchlistFolder,
} from '../types/movie';

interface FolderPickerModalProps {
  movie: EnrichedMovie | null;
  batchCollection?: MovieCollection | null;
  folders: WatchlistFolder[];
  onClose: () => void;
  onToggleFolder: (
    folderId: string,
    movie: EnrichedMovie,
    extra?: { watchedDate?: string; holiday?: string }
  ) => void;
  onAddCollectionToFolder?: (
    folderId: string,
    collection: MovieCollection
  ) => void;
  onUpdateMetadata: (
    folderId: string,
    itemKey: string,
    updates: { watchedDate?: string; holiday?: string }
  ) => void;
  onCreateAndAdd: (
    name: string,
    accent: FolderAccent,
    movie: EnrichedMovie
  ) => void;
  onCreateAndAddCollection?: (
    name: string,
    accent: FolderAccent,
    collection: MovieCollection
  ) => void;
}

function getSwatchClass(accent: FolderAccent): string {
  return (
    FOLDER_ACCENTS.find((a) => a.id === accent)?.swatchClass ?? 'bg-[#01B4E4]'
  );
}

export function FolderPickerModal({
  movie,
  batchCollection = null,
  folders,
  onClose,
  onToggleFolder,
  onAddCollectionToFolder,
  onUpdateMetadata,
  onCreateAndAdd,
  onCreateAndAddCollection,
}: FolderPickerModalProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAccent, setNewAccent] = useState<FolderAccent>('cyan');

  const isOpen = Boolean(movie || batchCollection);

  useEffect(() => {
    if (!isOpen) return;
    setIsCreating(false);
    setNewName('');
    setNewAccent('cyan');

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, movie, batchCollection, onClose]);

  if (!isOpen) return null;

  const isBatchMode = Boolean(batchCollection && !movie);
  const posterUrl = movie
    ? getPosterUrl(movie.posterPath, 'w342')
    : batchCollection
      ? getPosterUrl(
          batchCollection.posterPath || batchCollection.movies[0]?.posterPath,
          'w342'
        )
      : null;

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    if (batchCollection && onCreateAndAddCollection && !movie) {
      onCreateAndAddCollection(trimmed, newAccent, batchCollection);
      setNewName('');
      setIsCreating(false);
      onClose();
      return;
    }

    if (movie) {
      onCreateAndAdd(trimmed, newAccent, movie);
      setNewName('');
      setIsCreating(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-picker-title"
      className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-t-3xl sm:rounded-2xl border border-white/[0.1] bg-[#0D1A2B] shadow-2xl"
      >
        {/* Header with compact preview */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] p-5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/[0.1] bg-[#08121E]">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  {isBatchMode ? (
                    <Layers
                      className="h-4 w-4 text-[#01B4E4]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Film
                      className="h-4 w-4 text-slate-500"
                      aria-hidden="true"
                    />
                  )}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="folder-picker-title"
                className="font-display text-base font-bold text-white truncate"
              >
                {isBatchMode ? 'Add All Movies to Folder' : 'Save to Folder'}
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-400">
                {isBatchMode && batchCollection
                  ? `${batchCollection.name} · ${batchCollection.movies.length} movies`
                  : movie
                    ? `${movie.title} · ${formatUSDate(movie.usReleaseDate)}`
                    : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close folder picker"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Folder List */}
        <div className="max-h-[55vh] overflow-y-auto p-4 space-y-2">
          {folders.map((folder) => {
            if (isBatchMode && batchCollection) {
              const savedCount = batchCollection.movies.filter((m) =>
                folder.items.some((entry) => entry.itemKey === m.itemKey)
              ).length;
              const allSaved = savedCount === batchCollection.movies.length;

              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    onAddCollectionToFolder?.(folder.id, batchCollection);
                  }}
                  className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] ${
                    allSaved
                      ? 'border-[#01B4E4]/60 bg-[#01B4E4]/10 text-white'
                      : 'border-white/[0.08] bg-[#08121E]/75 text-slate-200 hover:border-[#01B4E4]/50 hover:bg-[#112236]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${getSwatchClass(
                        folder.accent
                      )}`}
                      aria-hidden="true"
                    />
                    <Folder
                      className={`h-4 w-4 shrink-0 ${
                        allSaved ? 'text-[#7CE3FF]' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {folder.name}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-slate-400">
                        {allSaved
                          ? `All ${batchCollection.movies.length} movies saved`
                          : savedCount > 0
                            ? `${savedCount} of ${batchCollection.movies.length} already saved`
                            : `Add ${batchCollection.movies.length} movies`}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center justify-center rounded-lg px-2.5 py-1 text-xs font-semibold shrink-0 ${
                      allSaved
                        ? 'bg-[#01B4E4]/20 text-[#7CE3FF]'
                        : 'bg-[#01B4E4] text-[#05121D]'
                    }`}
                  >
                    {allSaved ? (
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    ) : (
                      'Add All'
                    )}
                  </span>
                </button>
              );
            }

            if (!movie) return null;

            const savedEntry = folder.items.find(
              (entry) => entry.itemKey === movie.itemKey
            );
            const isSaved = Boolean(savedEntry);
            const isWatchedFolder =
              folder.id === 'watched' ||
              folder.name.toLowerCase() === 'watched';
            const isHolidaysFolder =
              folder.id === 'holidays' ||
              folder.name.toLowerCase() === 'holidays';

            return (
              <div
                key={folder.id}
                className={`overflow-hidden rounded-xl border transition-colors duration-150 ${
                  isSaved
                    ? 'border-[#01B4E4]/60 bg-[#01B4E4]/10'
                    : 'border-white/[0.08] bg-[#08121E]/75'
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isSaved}
                  onClick={() => onToggleFolder(folder.id, movie)}
                  className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-slate-200 transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${getSwatchClass(
                        folder.accent
                      )}`}
                      aria-hidden="true"
                    />
                    <Folder
                      className={`h-4 w-4 shrink-0 ${
                        isSaved ? 'text-[#7CE3FF]' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {folder.name}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-slate-400">
                        {folder.items.length}{' '}
                        {folder.items.length === 1 ? 'movie' : 'movies'}
                      </div>
                    </div>
                  </div>

                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      isSaved
                        ? 'border-[#01B4E4] bg-[#01B4E4] text-[#05121D]'
                        : 'border-white/20 bg-transparent text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                </button>

                {isSaved && savedEntry && (isWatchedFolder || isHolidaysFolder) && (
                  <div className="border-t border-white/[0.06] bg-[#08121E]/70 px-3.5 py-2.5 space-y-2">
                    {isWatchedFolder && (
                      <label className="flex items-center gap-2 text-xs text-slate-300">
                        <Calendar
                          className="h-3.5 w-3.5 text-[#01B4E4] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="whitespace-nowrap text-slate-400">
                          Watched:
                        </span>
                        <input
                          type="date"
                          value={savedEntry.watchedDate}
                          onChange={(e) =>
                            onUpdateMetadata(folder.id, movie.itemKey, {
                              watchedDate: e.target.value,
                            })
                          }
                          className="h-8 flex-1 rounded-md border border-white/[0.1] bg-[#0D1A2B] px-2 font-mono text-xs text-white focus:border-[#01B4E4] focus:outline-none"
                        />
                      </label>
                    )}

                    {isHolidaysFolder && (
                      <label className="flex items-center gap-2 text-xs text-slate-300">
                        <Sparkles
                          className="h-3.5 w-3.5 text-rose-300 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="whitespace-nowrap text-slate-400">
                          Holiday:
                        </span>
                        <select
                          value={savedEntry.holiday}
                          onChange={(e) =>
                            onUpdateMetadata(folder.id, movie.itemKey, {
                              holiday: e.target.value,
                            })
                          }
                          className="h-8 flex-1 rounded-md border border-white/[0.1] bg-[#0D1A2B] px-2 text-xs text-white focus:border-[#01B4E4] focus:outline-none"
                        >
                          <option value="">None</option>
                          {HOLIDAY_TAG_OPTIONS.map((tag) => (
                            <option key={tag} value={tag}>
                              {tag}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Inline Create New Folder */}
        <div className="border-t border-white/[0.08] bg-[#0A1624] p-4">
          {!isCreating ? (
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsCreating(true)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.12] bg-[#0F1D2E] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
              >
                <FolderPlus className="h-4 w-4 text-[#01B4E4]" aria-hidden="true" />
                <span>New Folder</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#01B4E4] px-5 py-2 text-xs font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreateSubmit} className="space-y-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-300">
                  New Folder Name
                </span>
                <input
                  type="text"
                  autoFocus
                  maxLength={40}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={
                    isBatchMode && batchCollection
                      ? `e.g. ${batchCollection.name.replace(' Collection', '')} Marathon`
                      : 'e.g. Date Night, Sci-Fi Marathon...'
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-white/[0.12] bg-[#08121E] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25"
                />
              </label>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {FOLDER_ACCENTS.map((accent) => (
                    <button
                      key={accent.id}
                      type="button"
                      onClick={() => setNewAccent(accent.id)}
                      aria-label={`Color ${accent.label}`}
                      aria-pressed={newAccent === accent.id}
                      className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform ${
                        newAccent === accent.id
                          ? 'border-white scale-110'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`h-4 w-4 rounded-full ${accent.swatchClass}`}
                      />
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCreating(false)}
                    className="min-h-[38px] rounded-lg px-3 text-xs font-medium text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newName.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#01B4E4] px-3.5 text-xs font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isBatchMode ? 'Create & Add All' : 'Create & Save'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
