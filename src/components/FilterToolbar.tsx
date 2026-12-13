import { useEffect, useRef } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Eye,
  EyeOff,
  FolderInput,
  LayoutGrid,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  BROWSE_TABS,
  HOLIDAY_CATEGORIES,
  HOLIDAY_TAG_OPTIONS,
  MONTH_FILTER_OPTIONS,
  MPA_RATINGS,
  RUNTIME_FILTER_OPTIONS,
  SERIES_GENRE_OPTIONS,
} from '../config/tmdb';
import type {
  BatchSize,
  BrowseTabId,
  CuratedStreamingProvider,
  FilterState,
  Genre,
  HolidayCategoryId,
  MPARating,
  RuntimeFilterId,
  SortDirection,
  SortField,
  ViewMode,
  WatchlistFolder,
} from '../types/movie';

interface BulkActionsProps {
  activeFolder: WatchlistFolder;
  allFolders: WatchlistFolder[];
  visibleCount: number;
  selectedCount: number;
  allVisibleSelected: boolean;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onBulkMove: (targetFolderId: string) => void;
  onBulkDelete: () => void;
}

interface FilterToolbarProps {
  mode: 'discovery' | 'series' | 'folder';
  searchValue: string;
  searchPlaceholder: string;
  filters: FilterState;
  genres: Genre[];
  providers: CuratedStreamingProvider[];
  yearOptions: string[];
  sortField: SortField;
  sortDirection: SortDirection;
  viewMode: ViewMode;
  showViewToggle?: boolean;
  showHolidayDiscoverySelect?: boolean;
  holidayCategory?: HolidayCategoryId;
  showHolidayTagFilter?: boolean;
  showDiscoverSubTabs?: boolean;
  browseTab?: BrowseTabId;
  activeFilterCount: number;
  resultCount: number;
  resultLabel: string;
  isLoading?: boolean;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onFilterChange: <K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) => void;
  onHolidayCategoryChange?: (cat: HolidayCategoryId) => void;
  onBrowseTabChange?: (tab: BrowseTabId) => void;
  onSortFieldChange: (field: SortField) => void;
  onToggleSortDirection: () => void;
  onViewModeChange: (mode: ViewMode) => void;
  onClearAllFilters: () => void;
  showAlreadySaved?: boolean;
  hiddenSavedCount?: number;
  onToggleShowAlreadySaved?: () => void;
  batchSize?: BatchSize;
  onBatchSizeChange?: (size: BatchSize) => void;
  showJustAddedStreamingToggle?: boolean;
  onToggleJustAddedStreaming?: () => void;
  isRefreshing?: boolean;
  onRefreshCatalog?: () => void;
  sortDirectionLabels?: { desc: string; asc: string };
  bulkActions?: BulkActionsProps;
}

export function FilterToolbar({
  mode,
  searchValue,
  searchPlaceholder,
  filters,
  genres,
  providers,
  yearOptions,
  sortField,
  sortDirection,
  viewMode,
  showViewToggle = true,
  showHolidayDiscoverySelect = false,
  holidayCategory = 'all',
  showHolidayTagFilter = false,
  showDiscoverSubTabs = false,
  browseTab = 'popular',
  activeFilterCount,
  resultCount,
  resultLabel,
  isLoading = false,
  onSearchChange,
  onClearSearch,
  onFilterChange,
  onHolidayCategoryChange,
  onBrowseTabChange,
  onSortFieldChange,
  onToggleSortDirection,
  onViewModeChange,
  onClearAllFilters,
  showAlreadySaved = false,
  hiddenSavedCount = 0,
  onToggleShowAlreadySaved,
  batchSize,
  onBatchSizeChange,
  showJustAddedStreamingToggle = false,
  onToggleJustAddedStreaming,
  isRefreshing = false,
  onRefreshCatalog,
  sortDirectionLabels,
  bulkActions,
}: FilterToolbarProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const hasAnyActiveFilter =
    activeFilterCount > 0 || searchValue.trim().length > 0;

  const isCustomSort = sortField === 'custom';

  return (
    <section
      aria-label="Filter, sort, and bulk actions"
      className="rounded-xl border border-white/[0.08] bg-[#0D1A2B] p-3 sm:p-3.5 space-y-2.5"
    >
      {/* Row 1: Search Input + Sort Dropdown + Asc/Desc Toggle + Grid/Table Toggle */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        {/* Search / Filter by Title */}
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#08121E] pl-9 pr-9 text-xs sm:text-sm text-white placeholder:text-slate-400 transition-colors focus:border-[#01B4E4] focus:outline-none focus:ring-2 focus:ring-[#01B4E4]/25 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchValue.length > 0 && (
            <button
              type="button"
              onClick={onClearSearch}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Sort + Direction + Grid/Table Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showDiscoverSubTabs && onBrowseTabChange && !searchValue.trim() && (
            <div
              role="group"
              aria-label="Discover list"
              className="inline-flex h-10 items-center rounded-lg border border-white/[0.1] bg-[#08121E] p-0.5 shrink-0"
            >
              {BROWSE_TABS.map((tab) => {
                const active = browseTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onBrowseTabChange(tab.id)}
                    className={`h-8 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#01B4E4] text-[#05121D]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab.shortLabel}
                  </button>
                );
              })}
            </div>
          )}

          {/* Sort Field Select */}
          {mode !== 'series' && (
            <select
              aria-label="Sort movies by"
              value={sortField}
              onChange={(e) => onSortFieldChange(e.target.value as SortField)}
              className="h-10 rounded-lg border border-white/[0.1] bg-[#08121E] px-3 text-xs font-semibold text-slate-100 focus:border-[#01B4E4] focus:outline-none"
            >
              {mode === 'folder' && (
                <option value="custom">Custom / Pinned Order</option>
              )}
              <option value="popularity">Sort: Popularity</option>
              <option value="release_date">Sort: Release Date</option>
              <option value="rating">Sort: Rating</option>
              {mode === 'folder' && (
                <option value="recent">Sort: Recently Added</option>
              )}
            </select>
          )}

          {/* High-Low / Newest-Oldest Toggle */}
          {mode !== 'series' && (
            <button
              type="button"
              disabled={isCustomSort}
              onClick={onToggleSortDirection}
              aria-label={
                sortDirection === 'desc'
                  ? 'Descending order. Click for Ascending.'
                  : 'Ascending order. Click for Descending.'
              }
              title={
                isCustomSort
                  ? 'Custom / Pinned order uses manual card sequence'
                  : sortField === 'release_date'
                    ? sortDirection === 'desc'
                      ? (sortDirectionLabels?.desc ?? 'Newest First')
                      : (sortDirectionLabels?.asc ?? 'Oldest First')
                    : sortDirection === 'desc'
                      ? 'High–Low (Descending)'
                      : 'Low–High (Ascending)'
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#08121E] px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-[#01B4E4]/55 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
            >
              {sortDirection === 'desc' ? (
                <>
                  <ArrowDownWideNarrow
                    className="h-3.5 w-3.5 text-[#01B4E4]"
                    aria-hidden="true"
                  />
                  <span>
                    {sortField === 'release_date'
                      ? (sortDirectionLabels?.desc ?? 'Newest First')
                      : 'High–Low'}
                  </span>
                </>
              ) : (
                <>
                  <ArrowUpNarrowWide
                    className="h-3.5 w-3.5 text-[#01B4E4]"
                    aria-hidden="true"
                  />
                  <span>
                    {sortField === 'release_date'
                      ? (sortDirectionLabels?.asc ?? 'Oldest First')
                      : 'Low–High'}
                  </span>
                </>
              )}
            </button>
          )}

          {/* Batch Size Selector (Load: 30 / 60 / 100) for Discovery & Movie Series */}
          {mode !== 'folder' && batchSize && onBatchSizeChange && (
            <select
              aria-label="Movies per load batch"
              title="Items loaded per batch"
              value={batchSize}
              onChange={(e) =>
                onBatchSizeChange(Number(e.target.value) as BatchSize)
              }
              className="h-10 rounded-lg border border-white/[0.1] bg-[#08121E] px-2.5 font-mono text-xs font-semibold text-slate-100 transition-colors hover:border-[#01B4E4]/55 focus:border-[#01B4E4] focus:outline-none cursor-pointer shrink-0"
            >
              <option value={30}>Load: 30</option>
              <option value={60}>Load: 60</option>
              <option value={100}>Load: 100</option>
            </select>
          )}

          {/* One-Click Refresh / Check New Movies Button (next to Batch Size selector) */}
          {mode !== 'folder' && onRefreshCatalog && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={onRefreshCatalog}
              title="Clear cached discovery pages, recalculate today's date, and fetch the newest movies from TMDB"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#01B4E4]/45 bg-[#08121E] px-3 text-xs font-semibold text-[#7CE3FF] transition-colors hover:border-[#01B4E4] hover:bg-[#01B4E4]/15 hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#01B4E4] ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>
                {isRefreshing ? 'Checking...' : 'Refresh / Check New Movies'}
              </span>
            </button>
          )}

          {/* Grid / Table View Toggle */}
          {showViewToggle && (
            <div
              role="group"
              aria-label="View layout"
              className="inline-flex h-10 items-center rounded-lg border border-white/[0.1] bg-[#08121E] p-0.5 shrink-0"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                onClick={() => onViewModeChange('grid')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'grid'
                    ? 'bg-[#01B4E4] text-[#05121D]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'table'}
                onClick={() => onViewModeChange('table')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-[#01B4E4] text-[#05121D]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Table</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Always-Open Inline Dropdown Filters + Clear All Filters */}
      <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2.5">
        {/* Genre Filter (prominent first dropdown in Movie Series mode) */}
        {mode === 'series' && (
          <select
            aria-label="Filter movie series by genre"
            value={filters.genreId ?? ''}
            onChange={(e) =>
              onFilterChange(
                'genreId',
                e.target.value ? Number(e.target.value) : null
              )
            }
            className={`h-9 rounded-lg border bg-[#08121E] px-2.5 text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
              filters.genreId !== null
                ? 'border-[#01B4E4]/65 text-[#7CE3FF]'
                : 'border-white/[0.1] text-slate-200'
            }`}
          >
            <option value="">All Genres</option>
            {SERIES_GENRE_OPTIONS.map((genre) => (
              <option key={genre.id} value={genre.id}>
                {genre.name}
              </option>
            ))}
          </select>
        )}

        {/* All Streaming Services */}
        <select
          aria-label="Filter by US streaming service"
          value={filters.providerId ?? ''}
          onChange={(e) =>
            onFilterChange(
              'providerId',
              e.target.value ? Number(e.target.value) : null
            )
          }
          className={`h-9 rounded-lg border bg-[#08121E] px-2.5 text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
            filters.providerId !== null
              ? 'border-[#01B4E4]/65 text-[#7CE3FF]'
              : 'border-white/[0.1] text-slate-200'
          }`}
        >
          <option value="">All Streaming Services</option>
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>

        {/* Just Added to Streaming (Last 30 Days) Quick Toggle */}
        {showJustAddedStreamingToggle && onToggleJustAddedStreaming && (
          <button
            type="button"
            aria-pressed={Boolean(filters.justAddedStreaming)}
            onClick={onToggleJustAddedStreaming}
            title="Show movies released in the last 30 days on major US streaming services (or the selected streaming service)"
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#21D07A] ${
              filters.justAddedStreaming
                ? 'border-[#21D07A]/75 bg-[#21D07A]/15 text-[#6EE7B7]'
                : 'border-white/[0.1] bg-[#08121E] text-slate-200 hover:border-[#21D07A]/55 hover:text-white'
            }`}
          >
            <Sparkles
              className={`h-3.5 w-3.5 ${
                filters.justAddedStreaming ? 'text-[#21D07A]' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
            <span>Just Added to Streaming</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none ${
                filters.justAddedStreaming
                  ? 'bg-[#21D07A] text-[#05121D]'
                  : 'bg-white/[0.08] text-slate-300'
              }`}
            >
              30d
            </span>
          </button>
        )}

        {/* All Genres (Discovery & Folder modes) */}
        {mode !== 'series' && (
          <select
            aria-label="Filter by genre"
            value={filters.genreId ?? ''}
            onChange={(e) =>
              onFilterChange(
                'genreId',
                e.target.value ? Number(e.target.value) : null
              )
            }
            className={`h-9 rounded-lg border bg-[#08121E] px-2.5 text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
              filters.genreId !== null
                ? 'border-[#01B4E4]/65 text-[#7CE3FF]'
                : 'border-white/[0.1] text-slate-200'
            }`}
          >
            <option value="">All Genres</option>
            {genres.map((genre) => (
              <option key={genre.id} value={genre.id}>
                {genre.name}
              </option>
            ))}
          </select>
        )}

        {/* All Years */}
        <select
          aria-label="Filter by US release year"
          value={filters.year ?? ''}
          onChange={(e) =>
            onFilterChange('year', e.target.value ? e.target.value : null)
          }
          className={`h-9 rounded-lg border bg-[#08121E] px-2.5 font-mono text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
            filters.year !== null
              ? 'border-[#01B4E4]/65 text-[#7CE3FF]'
              : 'border-white/[0.1] text-slate-200'
          }`}
        >
          <option value="">All Years</option>
          {yearOptions.map((yr) => (
            <option key={yr} value={yr}>
              {yr}
            </option>
          ))}
        </select>

        {/* All Months */}
        <select
          aria-label="Filter by release month"
          value={filters.month ?? ''}
          onChange={(e) =>
            onFilterChange('month', e.target.value ? e.target.value : null)
          }
          className={`h-9 rounded-lg border bg-[#08121E] px-2.5 text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
            filters.month !== null
              ? 'border-[#01B4E4]/65 text-[#7CE3FF]'
              : 'border-white/[0.1] text-slate-200'
          }`}
        >
          <option value="">All Months</option>
          {MONTH_FILTER_OPTIONS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        {/* All MPAA Ratings */}
        <select
          aria-label="Filter by US MPAA rating"
          value={filters.contentRating ?? ''}
          onChange={(e) =>
            onFilterChange(
              'contentRating',
              e.target.value ? (e.target.value as MPARating) : null
            )
          }
          className={`h-9 rounded-lg border bg-[#08121E] px-2.5 font-mono text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
            filters.contentRating !== null
              ? 'border-[#01B4E4]/65 text-[#7CE3FF]'
              : 'border-white/[0.1] text-slate-200'
          }`}
        >
          <option value="">All MPAA Ratings</option>
          {MPA_RATINGS.map((rating) => (
            <option key={rating} value={rating}>
              {rating}
            </option>
          ))}
        </select>

        {/* All Lengths (Runtime Filter) */}
        <select
          aria-label="Filter by movie length"
          value={filters.runtimeFilter ?? ''}
          onChange={(e) =>
            onFilterChange(
              'runtimeFilter',
              e.target.value ? (e.target.value as RuntimeFilterId) : null
            )
          }
          className={`h-9 rounded-lg border bg-[#08121E] px-2.5 text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
            filters.runtimeFilter
              ? 'border-[#01B4E4]/65 text-[#7CE3FF]'
              : 'border-white/[0.1] text-slate-200'
          }`}
        >
          <option value="">All Lengths</option>
          {RUNTIME_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Holiday Discovery Dropdown (when on Holidays discovery tab) */}
        {showHolidayDiscoverySelect && onHolidayCategoryChange && (
          <select
            aria-label="Filter by holiday category"
            value={holidayCategory}
            onChange={(e) =>
              onHolidayCategoryChange(e.target.value as HolidayCategoryId)
            }
            className={`h-9 rounded-lg border bg-[#08121E] px-2.5 text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
              holidayCategory !== 'all'
                ? 'border-rose-400/65 text-rose-200'
                : 'border-white/[0.1] text-slate-200'
            }`}
          >
            {HOLIDAY_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        )}

        {/* Holiday Tag Dropdown (when inside Holidays watchlist folder) */}
        {showHolidayTagFilter && (
          <select
            aria-label="Filter by holiday tag"
            value={filters.holidayTag ?? ''}
            onChange={(e) =>
              onFilterChange(
                'holidayTag',
                e.target.value ? e.target.value : null
              )
            }
            className={`h-9 rounded-lg border bg-[#08121E] px-2.5 text-xs font-medium focus:border-[#01B4E4] focus:outline-none ${
              filters.holidayTag !== null
                ? 'border-rose-400/65 text-rose-200'
                : 'border-white/[0.1] text-slate-200'
            }`}
          >
            <option value="">All Holiday Tags</option>
            {HOLIDAY_TAG_OPTIONS.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        )}

        {/* Show Already Saved Toggle (Discovery & Movie Series tabs) */}
        {mode !== 'folder' && onToggleShowAlreadySaved && (
          <button
            type="button"
            aria-pressed={showAlreadySaved}
            onClick={onToggleShowAlreadySaved}
            title={
              showAlreadySaved
                ? 'Showing movies already saved in your folders — click to hide them'
                : 'Hiding movies already saved in your folders — click to show them'
            }
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4] ${
              showAlreadySaved
                ? 'border-[#01B4E4]/65 bg-[#01B4E4]/15 text-[#7CE3FF]'
                : 'border-white/[0.1] bg-[#08121E] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            {showAlreadySaved ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            )}
            <span>
              Show Already Saved
              {!showAlreadySaved && hiddenSavedCount > 0
                ? ` (${hiddenSavedCount} hidden)`
                : ''}
            </span>
          </button>
        )}

        {/* Clear All Filters */}
        <button
          type="button"
          disabled={!hasAnyActiveFilter}
          onClick={onClearAllFilters}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#08121E] px-3 text-xs font-semibold text-slate-300 transition-colors hover:border-[#01B4E4]/55 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01B4E4]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear All Filters</span>
        </button>

        {/* Quiet inline result count pushed right on wider screens */}
        {!isLoading && (
          <div className="ml-auto hidden xl:flex items-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums">
            <span className="text-slate-200 font-semibold">{resultCount}</span>
            <span>{resultLabel}</span>
          </div>
        )}
      </div>

      {/* Row 3: Bulk Selection Bar (Inside Watchlist Folders) */}
      {bulkActions && bulkActions.visibleCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.08] pt-2.5">
          {/* Left: Select All Visible Checkbox + Count */}
          <div className="flex items-center gap-3">
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200 select-none">
              <input
                type="checkbox"
                checked={bulkActions.allVisibleSelected}
                onChange={bulkActions.onToggleSelectAll}
                className="h-4 w-4 rounded border-white/25 bg-[#08121E] accent-[#01B4E4] cursor-pointer"
              />
              <span>Select All Visible ({bulkActions.visibleCount})</span>
            </label>

            {bulkActions.selectedCount > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono font-semibold tabular-nums text-[#7CE3FF]">
                  {bulkActions.selectedCount} selected
                </span>
                <button
                  type="button"
                  onClick={bulkActions.onClearSelection}
                  className="text-slate-400 underline-offset-2 hover:text-white hover:underline"
                >
                  Deselect
                </button>
              </div>
            )}
          </div>

          {/* Right: Bulk Move to Folder + Bulk Delete Selected */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative inline-flex items-center">
              <FolderInput
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#01B4E4]"
                aria-hidden="true"
              />
              <select
                aria-label="Bulk move selected movies to folder"
                disabled={bulkActions.selectedCount === 0}
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    bulkActions.onBulkMove(e.target.value);
                  }
                }}
                className="h-9 rounded-lg border border-[#01B4E4]/40 bg-[#08121E] pl-8 pr-3 text-xs font-semibold text-slate-100 transition-colors hover:border-[#01B4E4] disabled:border-white/[0.08] disabled:text-slate-500 disabled:opacity-50 focus:border-[#01B4E4] focus:outline-none"
              >
                <option value="">
                  {bulkActions.selectedCount > 0
                    ? `Bulk Move (${bulkActions.selectedCount}) to Folder...`
                    : 'Bulk Move to Folder...'}
                </option>
                {bulkActions.allFolders
                  .filter((f) => f.id !== bulkActions.activeFolder.id)
                  .map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      Move to {folder.name} ({folder.items.length})
                    </option>
                  ))}
              </select>
            </div>

            <button
              type="button"
              disabled={bulkActions.selectedCount === 0}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                bulkActions.onBulkDelete();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-500/20 disabled:border-white/[0.08] disabled:bg-[#08121E] disabled:text-slate-500 disabled:opacity-50 whitespace-nowrap shrink-0 touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Bulk Delete
                {bulkActions.selectedCount > 0
                  ? ` (${bulkActions.selectedCount})`
                  : ''}
              </span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
