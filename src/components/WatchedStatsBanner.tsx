import { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  Sparkles,
  Tag,
  Tv,
} from 'lucide-react';
import { getProviderLogoUrl } from '../config/tmdb';
import { getCachedMovieRuntime } from '../services/tmdb';
import type {
  CuratedStreamingProvider,
  Genre,
  SavedFolderItem,
} from '../types/movie';

interface WatchedStatsBannerProps {
  entries: SavedFolderItem[];
  genres: Genre[];
  providers: CuratedStreamingProvider[];
  runtimeHydrationTick: number;
}

const COLLAPSE_STORAGE_KEY = 'reeltrack_watched_stats_collapsed_v1';

function loadCollapsedState(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function formatHoursAndMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h 0m`;
  return `${hours}h ${mins}m`;
}

function formatDaysEquivalent(totalMinutes: number): string {
  const days = totalMinutes / (60 * 24);
  if (days < 0.1) return '0.0 days';
  return `${days.toFixed(1)} ${days.toFixed(1) === '1.0' ? 'day' : 'days'}`;
}

function extractWatchedYear(watchedDate?: string): string | null {
  if (!watchedDate || typeof watchedDate !== 'string') return null;
  const trimmed = watchedDate.trim();
  const isoMatch = trimmed.match(/^(\d{4})/);
  if (isoMatch) return isoMatch[1];
  const fallbackMatch = trimmed.match(/\b(19\d{2}|20\d{2})\b/);
  return fallbackMatch ? fallbackMatch[1] : null;
}

export function WatchedStatsBanner({
  entries,
  genres,
  providers,
  runtimeHydrationTick,
}: WatchedStatsBannerProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(loadCollapsedState);
  const currentYear = String(new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState<string>(currentYear);

  function toggleCollapsed() {
    setIsCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(COLLAPSE_STORAGE_KEY, String(next));
        } catch {
          // Ignore storage write errors
        }
      }
      return next;
    });
  }

  const availableYears = useMemo(() => {
    const yrs = new Set<string>([currentYear]);
    for (const entry of entries) {
      const yr = extractWatchedYear(entry.watchedDate);
      if (yr) yrs.add(yr);
    }
    return Array.from(yrs).sort((a, b) => Number(b) - Number(a));
  }, [entries, currentYear]);

  const activeYear = availableYears.includes(selectedYear)
    ? selectedYear
    : currentYear;

  const stats = useMemo(() => {
    // Reference hydration tick so stats recalculate once TMDB runtimes finish hydrating
    void runtimeHydrationTick;

    const genreNameById = new Map<number, string>(
      genres.map((g) => [g.id, g.name])
    );

    // Map any provider alias ID to its canonical curated streaming platform
    const curatedByAliasId = new Map<number, CuratedStreamingProvider>();
    for (const p of providers) {
      curatedByAliasId.set(p.id, p);
      for (const aliasId of p.aliasIds) {
        curatedByAliasId.set(aliasId, p);
      }
    }

    let activeYearCount = 0;
    let activeYearMinutes = 0;
    let totalMinutes = 0;
    let moviesWithRuntimeCount = 0;

    const genreCounts = new Map<string, number>();
    const providerCounts = new Map<
      string,
      { name: string; logoPath: string | null; count: number }
    >();
    const holidayCounts = new Map<string, { label: string; count: number }>();

    for (const entry of entries) {
      const { item } = entry;
      const watchedYr = extractWatchedYear(entry.watchedDate);
      const isActiveYear = watchedYr === activeYear;
      if (isActiveYear) {
        activeYearCount += 1;
      }

      const rawRuntime =
        typeof item.runtime === 'number' && item.runtime > 0
          ? item.runtime
          : getCachedMovieRuntime(item.id) ?? null;

      if (typeof rawRuntime === 'number' && rawRuntime > 0) {
        totalMinutes += rawRuntime;
        moviesWithRuntimeCount += 1;
        if (isActiveYear) {
          activeYearMinutes += rawRuntime;
        }
      }

      // Genres (deduplicate per movie)
      const movieGenres = new Set<string>();
      if (Array.isArray(item.genres) && item.genres.length > 0) {
        for (const g of item.genres) {
          if (g?.name) movieGenres.add(g.name);
        }
      } else if (Array.isArray(item.genreIds) && item.genreIds.length > 0) {
        for (const gid of item.genreIds) {
          const name = genreNameById.get(gid);
          if (name) movieGenres.add(name);
        }
      }
      movieGenres.forEach((name) => {
        genreCounts.set(name, (genreCounts.get(name) ?? 0) + 1);
      });

      // Streaming services (deduplicate canonical service per movie)
      const movieProviders = new Map<
        string,
        { name: string; logoPath: string | null }
      >();
      const streamList = Array.isArray(item.watchProviders?.stream)
        ? item.watchProviders.stream
        : [];
      for (const wp of streamList) {
        if (!wp) continue;
        const curated = curatedByAliasId.get(wp.provider_id);
        const rawName =
          typeof wp.provider_name === 'string' ? wp.provider_name.trim() : '';
        if (!curated && !rawName) continue;
        const key = curated
          ? `curated:${curated.id}`
          : `name:${rawName.toLowerCase()}`;
        if (!movieProviders.has(key)) {
          movieProviders.set(key, {
            name: curated ? curated.shortName : rawName,
            logoPath: curated?.logoPath ?? wp.logo_path ?? null,
          });
        }
      }
      movieProviders.forEach((info, key) => {
        const existing = providerCounts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          providerCounts.set(key, { ...info, count: 1 });
        }
      });

      // Holiday tags
      const trimmedHoliday = (entry.holiday || '').trim();
      if (trimmedHoliday) {
        const lower = trimmedHoliday.toLowerCase();
        const existing = holidayCounts.get(lower);
        if (existing) {
          existing.count += 1;
        } else {
          holidayCounts.set(lower, { label: trimmedHoliday, count: 1 });
        }
      }
    }

    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([name, count]) => ({ name, count }));

    const topProviders = Array.from(providerCounts.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 3);

    const holidayBreakdown = Array.from(holidayCounts.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label)
    );

    const totalHolidayTagged = holidayBreakdown.reduce(
      (acc, h) => acc + h.count,
      0
    );

    const avgRuntimeMinutes =
      moviesWithRuntimeCount > 0
        ? Math.round(totalMinutes / moviesWithRuntimeCount)
        : 0;

    return {
      totalCount: entries.length,
      activeYearCount,
      activeYearMinutes,
      totalMinutes,
      moviesWithRuntimeCount,
      avgRuntimeMinutes,
      topGenres,
      topProviders,
      holidayBreakdown,
      totalHolidayTagged,
    };
  }, [entries, genres, providers, activeYear, runtimeHydrationTick]);

  return (
    <section
      aria-label="Watched movie statistics summary"
      className="rounded-xl border border-emerald-400/30 bg-[#0F1D2E] shadow-lg shadow-black/25 overflow-hidden"
    >
      {/* Compact Header Bar with Inline Quick Headline + Collapse Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] bg-[#0B1726] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-emerald-300">
            <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-extrabold tracking-tight text-white">
              Watched Stats &amp; Year-in-Review
            </h2>
          </div>

          <span
            className="hidden sm:inline text-slate-600"
            aria-hidden="true"
          >
            |
          </span>

          <p className="font-mono text-xs font-semibold tabular-nums text-emerald-300">
            {stats.totalCount}{' '}
            {stats.totalCount === 1 ? 'Movie' : 'Movies'}
            {stats.totalMinutes > 0
              ? ` · ${formatHoursAndMinutes(stats.totalMinutes)} Watched`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isCollapsed && availableYears.length > 1 && (
            <select
              aria-label="Select year for watched stats"
              value={activeYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="h-7 rounded-md border border-emerald-400/40 bg-[#08121E] px-2 font-mono text-xs font-semibold text-emerald-200 focus:border-emerald-300 focus:outline-none"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!isCollapsed}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/15 bg-[#08121E] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-400/55 hover:text-white cursor-pointer"
          >
            <span>{isCollapsed ? 'Show Stats' : 'Hide Stats'}</span>
            {isCollapsed ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible 4-Column Stats Summary */}
      {!isCollapsed && (
        <div className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {/* 1. Total Movies Watched (All-Time + Active Year) */}
          <div className="rounded-lg border border-white/[0.08] bg-[#08121E] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Film
                  className="h-3.5 w-3.5 text-emerald-400"
                  aria-hidden="true"
                />
                <span>Total Watched</span>
              </span>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                ALL-TIME
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
                {stats.totalCount}
              </span>
              <span className="text-xs font-semibold text-slate-300">
                {stats.totalCount === 1 ? 'movie' : 'movies'}
              </span>
            </div>

            <div className="border-t border-white/[0.07] pt-2 text-xs text-slate-300 flex items-center justify-between gap-2">
              <span className="font-medium text-slate-400">
                Watched in {activeYear}:
              </span>
              <span className="font-mono font-bold tabular-nums text-[#7CE3FF]">
                {stats.activeYearCount}{' '}
                {stats.activeYearCount === 1 ? 'movie' : 'movies'}
              </span>
            </div>
          </div>

          {/* 2. Total Watch Time (Hours/Minutes + Days) */}
          <div className="rounded-lg border border-white/[0.08] bg-[#08121E] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Clock
                  className="h-3.5 w-3.5 text-[#01B4E4]"
                  aria-hidden="true"
                />
                <span>Total Watch Time</span>
              </span>
              {stats.totalMinutes > 0 && (
                <span className="rounded bg-[#01B4E4]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#7CE3FF]">
                  {formatDaysEquivalent(stats.totalMinutes)}
                </span>
              )}
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
                {stats.totalMinutes > 0
                  ? formatHoursAndMinutes(stats.totalMinutes)
                  : '—'}
              </span>
              {stats.totalMinutes > 0 && (
                <span className="text-xs font-semibold text-slate-300">
                  total
                </span>
              )}
            </div>

            <div className="border-t border-white/[0.07] pt-2 text-xs text-slate-300 flex items-center justify-between gap-2">
              {stats.activeYearMinutes > 0 ? (
                <>
                  <span className="font-medium text-slate-400">
                    {activeYear} watch time:
                  </span>
                  <span className="font-mono font-bold tabular-nums text-emerald-300">
                    {formatHoursAndMinutes(stats.activeYearMinutes)}
                  </span>
                </>
              ) : stats.avgRuntimeMinutes > 0 ? (
                <>
                  <span className="font-medium text-slate-400">
                    Average movie length:
                  </span>
                  <span className="font-mono font-bold tabular-nums text-slate-200">
                    {formatHoursAndMinutes(stats.avgRuntimeMinutes)}
                  </span>
                </>
              ) : stats.totalCount === 0 ? (
                <span className="text-slate-400">
                  No watched movies recorded yet
                </span>
              ) : (
                <span className="text-slate-400">
                  Loading movie runtimes...
                </span>
              )}
            </div>
          </div>

          {/* 3. Top 3 Genres */}
          <div className="rounded-lg border border-white/[0.08] bg-[#08121E] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Sparkles
                  className="h-3.5 w-3.5 text-amber-400"
                  aria-hidden="true"
                />
                <span>Top 3 Genres</span>
              </span>
            </div>

            {stats.topGenres.length === 0 ? (
              <p className="text-xs text-slate-400 pt-1">
                Genre totals appear as movies are added to Watched.
              </p>
            ) : (
              <ol className="space-y-1.5">
                {stats.topGenres.map((genre, idx) => (
                  <li
                    key={genre.name}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold ${
                          idx === 0
                            ? 'bg-amber-400/20 text-amber-300'
                            : idx === 1
                              ? 'bg-slate-400/20 text-slate-200'
                              : 'bg-orange-500/20 text-orange-300'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <span className="truncate font-semibold text-white">
                        {genre.name}
                      </span>
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums text-emerald-300 shrink-0">
                      {genre.count}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* 4. Top Streaming Services & Holiday Marathons */}
          <div className="rounded-lg border border-white/[0.08] bg-[#08121E] p-3.5 space-y-2.5">
            {/* Streaming Platforms */}
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Tv
                  className="h-3.5 w-3.5 text-indigo-400"
                  aria-hidden="true"
                />
                <span>Top Streaming Services</span>
              </span>

              {stats.topProviders.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  No US streaming tags recorded yet
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {stats.topProviders.map((prov) => {
                    const logo = getProviderLogoUrl(prov.logoPath, 'w45');
                    return (
                      <span
                        key={prov.name}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#0F1D2E] px-2 py-1 text-[11px] font-semibold text-white"
                      >
                        {logo && (
                          <img
                            src={logo}
                            alt=""
                            aria-hidden="true"
                            className="h-3.5 w-3.5 rounded-sm object-cover"
                          />
                        )}
                        <span>{prov.name}</span>
                        <span className="font-mono text-[10px] font-bold tabular-nums text-[#7CE3FF]">
                          {prov.count}
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Holiday Marathons */}
            <div className="border-t border-white/[0.07] pt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <Tag
                    className="h-3.5 w-3.5 text-rose-400"
                    aria-hidden="true"
                  />
                  <span>Holiday Marathons</span>
                </span>
                {stats.totalHolidayTagged > 0 && (
                  <span className="font-mono text-[10px] font-bold tabular-nums text-rose-300">
                    {stats.totalHolidayTagged} total
                  </span>
                )}
              </div>

              {stats.holidayBreakdown.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  No holiday-tagged watched movies yet
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {stats.holidayBreakdown.slice(0, 5).map((h) => (
                    <span
                      key={h.label}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-400/35 bg-rose-500/12 px-2 py-0.5 text-[11px] font-semibold text-rose-200"
                    >
                      <span>{h.label}</span>
                      <span className="font-mono text-[10px] font-bold tabular-nums text-white">
                        {h.count}
                      </span>
                    </span>
                  ))}
                  {stats.holidayBreakdown.length > 5 && (
                    <span className="self-center font-mono text-[10px] font-semibold text-slate-400">
                      +{stats.holidayBreakdown.length - 5} more
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
