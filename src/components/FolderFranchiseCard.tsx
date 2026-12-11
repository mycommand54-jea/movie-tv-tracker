import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  FolderInput,
  GripVertical,
  Layers,
  Pin,
  Star,
  Trash2,
} from 'lucide-react';
import { getPosterUrl } from '../config/tmdb';
import type { Genre, WatchlistFolder } from '../types/movie';
import type { FranchiseGroupCardItem } from '../utils/franchiseGrouping';

interface FolderFranchiseCardProps {
  group: FranchiseGroupCardItem;
  activeFolder: WatchlistFolder;
  allFolders: WatchlistFolder[];
  genreCatalog: Genre[];
  isSelected: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canMoveToTop: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onOpen: (group: FranchiseGroupCardItem) => void;
  onToggleSelect: () => void;
  onTogglePin: () => void;
  onMoveToTop: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onMoveSeriesToFolder: (targetFolderId: string) => void;
  onDeleteSeries: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}

function getSeriesGenreSummary(
  group: FranchiseGroupCardItem,
  genreCatalog: Genre[]
): string {
  const counts = new Map<number, number>();
  for (const entry of group.entries) {
    for (const gid of entry.item.genreIds) {
      counts.set(gid, (counts.get(gid) ?? 0) + 1);
    }
  }
  const genreMap = new Map(genreCatalog.map((g) => [g.id, g.name]));
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => genreMap.get(id))
    .filter((name): name is string => Boolean(name))
    .map((name) => (name === 'Science Fiction' ? 'Sci-Fi' : name))
    .slice(0, 2)
    .join(' · ');
}

export function FolderFranchiseCard({
  group,
  activeFolder,
  allFolders,
  genreCatalog,
  isSelected,
  canMoveUp,
  canMoveDown,
  canMoveToTop,
  isDragging,
  isDragOver,
  onOpen,
  onToggleSelect,
  onTogglePin,
  onMoveToTop,
  onMoveUp,
  onMoveDown,
  onMoveSeriesToFolder,
  onDeleteSeries,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: FolderFranchiseCardProps) {
  const [posterFailed, setPosterFailed] = useState(false);

  const posterUrl = getPosterUrl(group.posterPath, 'w500');
  const genreSummary = getSeriesGenreSummary(group, genreCatalog);
  const count = group.entries.length;
  const otherFolders = allFolders.filter((f) => f.id !== activeFolder.id);

  function stopInteractiveEvent(e: React.SyntheticEvent) {
    e.stopPropagation();
  }

  function blockDragOnControl(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  function handleCardDragStart(e: React.DragEvent<HTMLElement>) {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('button, select, input, a, label, [data-no-drag="true"]')
    ) {
      e.preventDefault();
      return;
    }
    onDragStart(e);
  }

  return (
    <article
      draggable
      onDragStart={handleCardDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-[#0F1D2E] transition-all duration-150 ${
        isDragOver
          ? 'border-[#01B4E4] ring-2 ring-[#01B4E4]/50 scale-[1.01]'
          : isSelected
            ? 'border-[#01B4E4]/80 ring-1 ring-[#01B4E4]/40'
            : group.pinned
              ? 'border-amber-400/50 hover:border-amber-400/75'
              : 'border-white/[0.08] hover:border-[#01B4E4]/55'
      } ${isDragging ? 'opacity-45' : ''}`}
    >
      {/* Clickable Poster + Corner Overlays */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0A1624]">
        <button
          type="button"
          onClick={() => onOpen(group)}
          aria-label={`Open ${group.name} (${count} saved movies)`}
          className="block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#01B4E4]"
        >
          {posterUrl && !posterFailed ? (
            <img
              src={posterUrl}
              alt={`${group.name} poster`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setPosterFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#132338] to-[#08121E] p-4 text-center">
              <Layers className="h-8 w-8 text-slate-600" aria-hidden="true" />
              <span className="line-clamp-3 font-display text-xs font-semibold text-slate-400">
                {group.name}
              </span>
            </div>
          )}
        </button>

        {/* Bottom Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#060E18]/90 via-[#060E18]/35 to-transparent"
        />

        {/* Top-Left: Bulk Selection Checkbox + Pin Button */}
        <div
          data-no-drag="true"
          onClick={stopInteractiveEvent}
          onPointerDown={stopInteractiveEvent}
          onMouseDown={stopInteractiveEvent}
          onTouchStart={stopInteractiveEvent}
          onDragStart={blockDragOnControl}
          className="absolute left-2 top-2 z-10 flex items-center gap-1.5"
        >
          <button
            type="button"
            draggable={false}
            role="checkbox"
            aria-checked={isSelected}
            aria-label={
              isSelected
                ? `Deselect all ${count} movies in ${group.name}`
                : `Select all ${count} movies in ${group.name}`
            }
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleSelect();
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-md border backdrop-blur-sm transition-colors touch-manipulation cursor-pointer ${
              isSelected
                ? 'border-[#01B4E4] bg-[#01B4E4] text-[#05121D]'
                : 'border-white/25 bg-[#08121E]/80 text-white hover:border-[#01B4E4]'
            }`}
          >
            <span
              className={`h-3 w-3 rounded-[3px] border ${
                isSelected
                  ? 'border-[#05121D] bg-[#05121D]'
                  : 'border-white/70 bg-transparent'
              }`}
            />
          </button>

          <button
            type="button"
            draggable={false}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onTogglePin();
            }}
            aria-pressed={group.pinned}
            aria-label={
              group.pinned
                ? `Unpin ${group.name}`
                : `Pin ${group.name} to top`
            }
            title={group.pinned ? 'Unpin series' : 'Pin series to top'}
            className={`flex h-7 w-7 items-center justify-center rounded-md border backdrop-blur-sm transition-colors touch-manipulation cursor-pointer ${
              group.pinned
                ? 'border-amber-400/75 bg-amber-400 text-[#08121E]'
                : 'border-white/20 bg-[#08121E]/80 text-slate-200 hover:border-amber-400/60 hover:text-amber-300'
            }`}
          >
            <Pin className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Top-Right: Saved Movie Count Badge */}
        <div className="pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-md border border-[#01B4E4]/50 bg-[#08121E]/90 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#7CE3FF] backdrop-blur-sm shadow">
          <Layers className="h-3 w-3" aria-hidden="true" />
          <span>
            {count} {count === 1 ? 'Movie' : 'Movies'}
          </span>
        </div>

        {/* Bottom-Left: Pinned Badge when pinned */}
        {group.pinned && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-10 inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-[#08121E]/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 backdrop-blur-sm shadow">
            <Pin className="h-2.5 w-2.5" aria-hidden="true" />
            <span>Pinned</span>
          </div>
        )}

        {/* Bottom-Right: Average Rating */}
        {group.averageRating && (
          <div className="pointer-events-none absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#08121E]/90 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-white backdrop-blur-sm shadow">
            <Star
              className="h-3 w-3 fill-amber-400 text-amber-400"
              aria-hidden="true"
            />
            <span>{group.averageRating}</span>
          </div>
        )}
      </div>

      {/* Franchise Metadata */}
      <div className="flex flex-1 flex-col px-3 pt-2.5 pb-2">
        <button
          type="button"
          onClick={() => onOpen(group)}
          className="text-left focus-visible:outline-none focus-visible:underline"
        >
          <h3 className="line-clamp-2 font-display text-[13px] sm:text-sm font-bold leading-snug text-white transition-colors group-hover:text-[#7CE3FF]">
            {group.name}
          </h3>
        </button>

        {/* Saved Movie Count + Year Span */}
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-300 truncate">
          <span className="font-mono font-semibold tabular-nums text-[#7CE3FF] whitespace-nowrap">
            {count} {count === 1 ? 'Movie' : 'Movies'}
          </span>
          {group.yearSpan && (
            <>
              <span aria-hidden="true" className="text-slate-500">
                •
              </span>
              <span className="font-mono tabular-nums text-slate-300 whitespace-nowrap">
                {group.yearSpan}
              </span>
            </>
          )}
        </div>

        <p className="mt-1 truncate text-[11px] text-slate-400">
          {genreSummary || `Click to view all ${count} saved movies`}
        </p>
      </div>

      {/* Bottom Controls: Move Entire Series Dropdown + Delete Series + Reorder Bar */}
      <div
        onClick={stopInteractiveEvent}
        className="mt-auto border-t border-white/[0.07] bg-[#0A1624] p-2 space-y-1.5"
      >
        <div
          data-no-drag="true"
          onPointerDown={stopInteractiveEvent}
          onMouseDown={stopInteractiveEvent}
          onTouchStart={stopInteractiveEvent}
          onDragStart={blockDragOnControl}
          className="flex items-center gap-1.5"
        >
          <div className="relative flex-1 min-w-0">
            <FolderInput
              className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#01B4E4]"
              aria-hidden="true"
            />
            <select
              aria-label={`Move all ${count} movies in ${group.name} to another folder`}
              value=""
              onChange={(e) => {
                const targetId = e.target.value;
                if (targetId) {
                  onMoveSeriesToFolder(targetId);
                }
              }}
              className="h-8 w-full rounded-lg border border-[#01B4E4]/40 bg-[#102135] pl-7 pr-2 text-[11px] font-semibold text-[#7CE3FF] transition-colors hover:border-[#01B4E4] hover:bg-[#132942] focus:border-[#01B4E4] focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-[#08121E] text-slate-200">
                Move Series to...
              </option>
              {otherFolders.map((folder) => (
                <option
                  key={folder.id}
                  value={folder.id}
                  className="bg-[#08121E] text-slate-100"
                >
                  Move all {count} to {folder.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            draggable={false}
            data-no-drag="true"
            onPointerDown={stopInteractiveEvent}
            onMouseDown={stopInteractiveEvent}
            onTouchStart={stopInteractiveEvent}
            onDragStart={blockDragOnControl}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDeleteSeries();
            }}
            aria-label={`Delete all ${count} movies in ${group.name}`}
            title={`Delete all ${count} movies in ${group.name}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0F1D2E] text-rose-300 transition-colors hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200 touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Reorder Controls: Drag Handle + Move to Top / Up / Down */}
        <div className="flex items-center justify-between gap-1 pt-0.5 text-slate-400">
          <span
            className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 cursor-grab active:cursor-grabbing select-none"
            title="Drag card to reorder series"
          >
            <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Drag</span>
          </span>

          <div
            data-no-drag="true"
            onPointerDown={stopInteractiveEvent}
            onMouseDown={stopInteractiveEvent}
            onTouchStart={stopInteractiveEvent}
            onDragStart={blockDragOnControl}
            className="flex items-center gap-1"
          >
            <button
              type="button"
              draggable={false}
              disabled={!canMoveToTop}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMoveToTop();
              }}
              aria-label={`Move ${group.name} to top`}
              title="Move series to top"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#0F1D2E] text-slate-300 transition-colors hover:border-[#01B4E4]/55 hover:text-[#7CE3FF] disabled:opacity-35 touch-manipulation cursor-pointer"
            >
              <ArrowUpToLine className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              draggable={false}
              disabled={!canMoveUp}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMoveUp();
              }}
              aria-label={`Move ${group.name} up`}
              title="Move series up"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#0F1D2E] text-slate-300 transition-colors hover:border-[#01B4E4]/55 hover:text-[#7CE3FF] disabled:opacity-35 touch-manipulation cursor-pointer"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              draggable={false}
              disabled={!canMoveDown}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMoveDown();
              }}
              aria-label={`Move ${group.name} down`}
              title="Move series down"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#0F1D2E] text-slate-300 transition-colors hover:border-[#01B4E4]/55 hover:text-[#7CE3FF] disabled:opacity-35 touch-manipulation cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
