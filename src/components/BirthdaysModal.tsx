import { useEffect, useState } from 'react';
import { Cake, Check, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import type {
  BearsGame,
  BearsGameLocation,
  CalendarBirthday,
  SyncStatus,
} from '../types/movie';
import {
  formatBearsGameLabel,
  formatBearsMatchupLine,
  formatBirthdayLabelForYear,
  formatShortCalendarDate,
  getBearsBadgeSubline,
  MONTH_NAMES,
} from '../utils/calendarDates';

interface BirthdaysModalProps {
  isOpen: boolean;
  previewYear?: number;
  birthdays: CalendarBirthday[];
  bearsGames: BearsGame[];
  bearsSyncStatus: SyncStatus;
  bearsLastSyncedAt: string | null;
  onClose: () => void;
  onAddBirthday: (
    name: string,
    month: number,
    day: number,
    startYear?: number
  ) => void;
  onUpdateBirthday: (
    birthdayId: string,
    updates: {
      name: string;
      month: number;
      day: number;
      startYear?: number;
    }
  ) => void;
  onDeleteBirthday: (birthdayId: string) => void;
  onAddBearsGame: (
    date: string,
    opponent: string,
    location: BearsGameLocation,
    kickoffTime: string,
    score?: string
  ) => void;
  onUpdateBearsGame: (
    gameId: string,
    updates: {
      date: string;
      opponent: string;
      location: BearsGameLocation;
      kickoffTime: string;
      score?: string;
    }
  ) => void;
  onDeleteBearsGame: (gameId: string) => void;
  onRefreshBearsSchedule: () => void;
}

const MAX_DAYS_BY_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const KICKOFF_PRESETS = ['12:00 PM', '3:25 PM', '7:20 PM', 'TBD'] as const;

function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function BirthdaysModal({
  isOpen,
  previewYear,
  birthdays,
  bearsGames,
  bearsSyncStatus,
  bearsLastSyncedAt,
  onClose,
  onAddBirthday,
  onUpdateBirthday,
  onDeleteBirthday,
  onAddBearsGame,
  onUpdateBearsGame,
  onDeleteBearsGame,
  onRefreshBearsSchedule,
}: BirthdaysModalProps) {
  const [activeTab, setActiveTab] = useState<'birthdays' | 'bears'>(
    'birthdays'
  );

  // Birthday form state
  const [editingBirthdayId, setEditingBirthdayId] = useState<string | null>(
    null
  );
  const [name, setName] = useState('');
  const [month, setMonth] = useState<number>(new Date().getMonth() + 1);
  const [day, setDay] = useState<number>(new Date().getDate());
  const [startYearInput, setStartYearInput] = useState('');

  // Chicago Bears Game form state
  const [editingGameId, setEditingGameId] = useState<string | null>(null);
  const [gameDate, setGameDate] = useState<string>(() => getTodayDateInput());
  const [opponent, setOpponent] = useState('');
  const [location, setLocation] = useState<BearsGameLocation>('home');
  const [kickoffTime, setKickoffTime] = useState('12:00 PM');
  const [gameScore, setGameScore] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const displayYear = previewYear ?? new Date().getFullYear();
  const maxDayForMonth = MAX_DAYS_BY_MONTH[month - 1] ?? 31;
  const clampedDay = Math.min(day, maxDayForMonth);

  const parsedStartYear = (() => {
    const trimmedYear = startYearInput.trim();
    if (!trimmedYear) return undefined;
    const num = Math.trunc(Number(trimmedYear));
    return Number.isFinite(num) && num >= 1800 && num <= 2200 ? num : undefined;
  })();

  const liveBirthdayPreview =
    name.trim() && typeof parsedStartYear === 'number'
      ? formatBirthdayLabelForYear(
          { name: name.trim(), startYear: parsedStartYear },
          displayYear
        )
      : null;

  function handleMonthChange(nextMonth: number) {
    setMonth(nextMonth);
    const nextMax = MAX_DAYS_BY_MONTH[nextMonth - 1] ?? 31;
    if (day > nextMax) {
      setDay(nextMax);
    }
  }

  function resetBirthdayForm() {
    setEditingBirthdayId(null);
    setName('');
    setStartYearInput('');
  }

  function handleStartEditBirthday(birthday: CalendarBirthday) {
    setActiveTab('birthdays');
    setEditingBirthdayId(birthday.id);
    setName(birthday.name);
    setMonth(birthday.month);
    setDay(birthday.day);
    setStartYearInput(
      typeof birthday.startYear === 'number' ? String(birthday.startYear) : ''
    );
  }

  function handleBirthdaySubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (editingBirthdayId) {
      onUpdateBirthday(editingBirthdayId, {
        name: trimmed,
        month,
        day: clampedDay,
        startYear: parsedStartYear,
      });
    } else {
      onAddBirthday(trimmed, month, clampedDay, parsedStartYear);
    }
    resetBirthdayForm();
  }

  function resetBearsForm() {
    setEditingGameId(null);
    setGameDate(getTodayDateInput());
    setOpponent('');
    setLocation('home');
    setKickoffTime('12:00 PM');
    setGameScore('');
  }

  function handleStartEditGame(game: BearsGame) {
    setActiveTab('bears');
    setEditingGameId(game.id);
    setGameDate(game.date);
    setOpponent(game.opponent);
    setLocation(game.location);
    setKickoffTime(game.kickoffTime);
    setGameScore(game.score ?? '');
  }

  function handleBearsSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedOpp = opponent.trim();
    const trimmedDate = gameDate.trim();
    if (!trimmedOpp || !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) return;
    const safeKickoff = kickoffTime.trim() || 'TBD';
    const trimmedScore = gameScore.trim();

    if (editingGameId) {
      onUpdateBearsGame(editingGameId, {
        date: trimmedDate,
        opponent: trimmedOpp,
        location,
        kickoffTime: safeKickoff,
        score: trimmedScore,
      });
    } else {
      onAddBearsGame(
        trimmedDate,
        trimmedOpp,
        location,
        safeKickoff,
        trimmedScore
      );
    }
    resetBearsForm();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manage Birthdays, Special Events, and Chicago Bears Games"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border-2 border-slate-500 bg-white text-black shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-500 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            {activeTab === 'bears' ? (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C83803] bg-[#0B162A] text-base">
                <span aria-hidden="true">🏈</span>
              </div>
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-800 bg-rose-700 text-white">
                <Cake className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
            )}
            <div>
              <h2 className="font-display text-base font-bold text-black">
                Manage Birthdays &amp; Events
              </h2>
              <p className="text-xs font-medium text-slate-700">
                {activeTab === 'bears'
                  ? 'Chicago Bears game badges appear alongside movies & TV shows'
                  : 'Recurring annual dates with 3 movie marathon slots'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-500 bg-slate-100 text-black transition-colors hover:bg-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Tabs: Birthdays & Events | Chicago Bears Games */}
        <div
          role="tablist"
          aria-label="Event manager sections"
          className="grid grid-cols-2 gap-2 border-b border-slate-500 bg-slate-900 px-5 py-2.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'birthdays'}
            onClick={() => setActiveTab('birthdays')}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors touch-manipulation ${
              activeTab === 'birthdays'
                ? 'border-rose-500 bg-rose-700 text-white'
                : 'border-slate-600 bg-slate-800 text-white hover:bg-slate-700'
            }`}
          >
            <Cake className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Birthdays &amp; Events</span>
            <span className="font-mono text-[11px] tabular-nums opacity-90">
              ({birthdays.length})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bears'}
            onClick={() => setActiveTab('bears')}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors touch-manipulation ${
              activeTab === 'bears'
                ? 'border-[#C83803] bg-[#0B162A] text-white'
                : 'border-slate-600 bg-slate-800 text-white hover:bg-slate-700'
            }`}
          >
            <span aria-hidden="true">🏈</span>
            <span>Chicago Bears Games</span>
            <span className="font-mono text-[11px] tabular-nums opacity-90">
              ({bearsGames.length})
            </span>
          </button>
        </div>

        {activeTab === 'birthdays' ? (
          <>
            {/* Add / Edit Recurring Birthday Form */}
            <form
              onSubmit={handleBirthdaySubmit}
              className="border-b border-slate-500 bg-slate-100 px-5 py-4 space-y-3"
            >
              {editingBirthdayId && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
                    Edit Birthday or Event
                  </span>
                  <button
                    type="button"
                    onClick={resetBirthdayForm}
                    className="text-xs font-bold text-slate-700 underline underline-offset-2 hover:text-black"
                  >
                    Cancel Edit
                  </button>
                </div>
              )}

              <div>
                <label
                  htmlFor="birthday-name-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                >
                  Birthday or Special Date Name
                </label>
                <input
                  id="birthday-name-input"
                  type="text"
                  maxLength={56}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mom's Birthday, Jose's Birthday, Emmanuel Passed Away"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-500 bg-white px-3 text-sm font-medium text-black placeholder:text-slate-500 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1fr_92px_118px_auto]">
                <div className="col-span-2 sm:col-span-1">
                  <label
                    htmlFor="birthday-month-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                  >
                    Month
                  </label>
                  <select
                    id="birthday-month-select"
                    value={month}
                    onChange={(e) => handleMonthChange(Number(e.target.value))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-500 bg-white px-3 text-sm font-medium text-black focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  >
                    {MONTH_NAMES.map((mName, idx) => (
                      <option key={mName} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="birthday-day-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                  >
                    Day
                  </label>
                  <select
                    id="birthday-day-select"
                    value={clampedDay}
                    onChange={(e) => setDay(Number(e.target.value))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-500 bg-white px-3 font-mono text-sm font-bold tabular-nums text-black focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  >
                    {Array.from(
                      { length: maxDayForMonth },
                      (_, i) => i + 1
                    ).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="birthday-start-year-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                  >
                    Start Year
                  </label>
                  <input
                    id="birthday-start-year-input"
                    type="number"
                    inputMode="numeric"
                    min={1800}
                    max={2200}
                    value={startYearInput}
                    onChange={(e) => setStartYearInput(e.target.value)}
                    placeholder="Optional"
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-500 bg-white px-2.5 font-mono text-sm font-bold tabular-nums text-black placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div className="col-span-2 sm:col-span-1 flex items-end">
                  <button
                    type="submit"
                    disabled={!name.trim()}
                    className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-rose-800 bg-rose-700 px-4 text-xs sm:text-sm font-bold text-white transition-colors hover:bg-rose-800 disabled:opacity-40 whitespace-nowrap shrink-0 touch-manipulation"
                  >
                    {editingBirthdayId ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Save</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Add Event</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {liveBirthdayPreview ? (
                <p className="text-xs font-semibold text-rose-900">
                  {displayYear} badge preview:{' '}
                  <span className="font-bold">{liveBirthdayPreview}</span>
                </p>
              ) : (
                <p className="text-[11px] font-medium text-slate-600">
                  Add a Start Year (optional) to automatically calculate ages or
                  years passed on every calendar year.
                </p>
              )}
            </form>

            {/* Saved Birthdays List */}
            <div className="flex-1 overflow-y-auto bg-white px-5 py-4 max-h-72">
              {birthdays.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-500 bg-slate-50 px-4 py-8 text-center">
                  <Cake
                    className="mx-auto h-7 w-7 text-slate-700"
                    aria-hidden="true"
                  />
                  <p className="mt-2 text-sm font-bold text-black">
                    No recurring birthdays added yet
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-700">
                    Add family or friend birthdays above and they will appear on
                    your calendar every year automatically.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-400 rounded-xl border border-slate-500 bg-white">
                  {birthdays.map((b) => {
                    const formattedForYear = formatBirthdayLabelForYear(
                      b,
                      displayYear
                    );
                    const hasDynamicLabel =
                      typeof b.startYear === 'number' &&
                      formattedForYear !== b.name;
                    const isEditing = editingBirthdayId === b.id;

                    return (
                      <li
                        key={b.id}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                          isEditing ? 'bg-rose-50' : 'hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-800 bg-rose-700 text-white">
                            <Cake className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-black">
                              {hasDynamicLabel ? formattedForYear : b.name}
                            </p>
                            <p className="text-xs font-medium text-slate-700">
                              <span className="font-mono font-bold tabular-nums text-rose-800">
                                {MONTH_NAMES[b.month - 1]} {b.day}
                                {typeof b.startYear === 'number'
                                  ? `, ${b.startYear}`
                                  : ''}
                              </span>{' '}
                              ·{' '}
                              {typeof b.startYear === 'number'
                                ? `Auto-calculates every year (${displayYear})`
                                : 'Repeats every year'}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              handleStartEditBirthday(b);
                            }}
                            aria-label={`Edit ${b.name}`}
                            title={`Edit ${b.name}`}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-500 bg-white text-slate-800 transition-colors hover:border-blue-800 hover:bg-blue-700 hover:text-white touch-manipulation"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              if (editingBirthdayId === b.id) {
                                resetBirthdayForm();
                              }
                              onDeleteBirthday(b.id);
                            }}
                            aria-label={`Delete ${b.name}`}
                            title={`Delete ${b.name}`}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-500 bg-white text-slate-800 transition-colors hover:border-rose-800 hover:bg-rose-700 hover:text-white touch-manipulation"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Add / Edit Chicago Bears Game Form */}
            <form
              onSubmit={handleBearsSubmit}
              className="border-b border-slate-500 bg-slate-100 px-5 py-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B162A]">
                  {editingGameId
                    ? 'Edit Chicago Bears Game'
                    : 'Add Chicago Bears Game'}
                </span>
                <div className="flex items-center gap-2">
                  {editingGameId && (
                    <button
                      type="button"
                      onClick={resetBearsForm}
                      className="text-xs font-bold text-slate-700 underline underline-offset-2 hover:text-black"
                    >
                      Cancel Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRefreshBearsSchedule}
                    disabled={bearsSyncStatus === 'syncing'}
                    title={
                      bearsLastSyncedAt
                        ? `Last synced from ESPN: ${new Date(bearsLastSyncedAt).toLocaleString()}`
                        : 'Refresh live schedule from ESPN'
                    }
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-500 bg-white px-2.5 text-[11px] font-bold text-[#0B162A] transition-colors hover:bg-slate-200 disabled:opacity-60 whitespace-nowrap touch-manipulation"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${
                        bearsSyncStatus === 'syncing' ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {bearsSyncStatus === 'syncing'
                        ? 'Syncing ESPN...'
                        : 'Refresh ESPN'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="bears-date-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                  >
                    Game Date
                  </label>
                  <input
                    id="bears-date-input"
                    type="date"
                    required
                    value={gameDate}
                    onChange={(e) => setGameDate(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-500 bg-white px-3 font-mono text-sm font-bold text-black focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="bears-opponent-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                  >
                    Opponent
                  </label>
                  <input
                    id="bears-opponent-input"
                    type="text"
                    maxLength={40}
                    required
                    value={opponent}
                    onChange={(e) => setOpponent(e.target.value)}
                    placeholder="e.g. Packers, 49ers, Eagles"
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-500 bg-white px-3 text-sm font-medium text-black placeholder:text-slate-500 focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[auto_1fr_auto]">
                <div>
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-800">
                    Home / Away
                  </span>
                  <div className="mt-1.5 inline-flex h-10 w-full sm:w-auto items-center rounded-lg border border-slate-500 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setLocation('home')}
                      className={`h-full flex-1 sm:flex-none rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                        location === 'home'
                          ? 'bg-[#0B162A] text-white'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      Home (vs.)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocation('away')}
                      className={`h-full flex-1 sm:flex-none rounded-md px-3 text-xs font-bold transition-colors whitespace-nowrap touch-manipulation ${
                        location === 'away'
                          ? 'bg-[#0B162A] text-white'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      Away (@)
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="bears-kickoff-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                  >
                    Kickoff Time
                  </label>
                  <input
                    id="bears-kickoff-input"
                    type="text"
                    maxLength={24}
                    value={kickoffTime}
                    onChange={(e) => setKickoffTime(e.target.value)}
                    placeholder="12:00 PM, 3:25 PM, 7:20 PM, TBD"
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-500 bg-white px-3 font-mono text-sm font-bold text-black placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={!opponent.trim() || !gameDate.trim()}
                    className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-[#C83803] bg-[#0B162A] px-4 text-xs sm:text-sm font-bold text-white transition-colors hover:bg-[#14274A] disabled:opacity-40 whitespace-nowrap shrink-0 touch-manipulation"
                  >
                    {editingGameId ? (
                      <>
                        <Check className="h-4 w-4 text-[#C83803]" aria-hidden="true" />
                        <span>Save Game</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4 text-[#C83803]" aria-hidden="true" />
                        <span>Add Game</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Optional Score Field + Kickoff Quick Presets */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto] sm:items-end">
                <div>
                  <label
                    htmlFor="bears-score-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-800"
                  >
                    Score (Optional)
                  </label>
                  <input
                    id="bears-score-input"
                    type="text"
                    maxLength={24}
                    value={gameScore}
                    onChange={(e) => setGameScore(e.target.value)}
                    placeholder="e.g. W 27-9, L 3-9, or LIVE 14-10 (leave blank for upcoming)"
                    className="mt-1 h-9 w-full rounded-lg border border-slate-500 bg-white px-3 font-mono text-xs font-bold text-black placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 focus:border-[#0B162A] focus:outline-none focus:ring-2 focus:ring-[#C83803]/25"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  <span className="text-[11px] font-bold text-slate-700">
                    Times:
                  </span>
                  {KICKOFF_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setKickoffTime(preset)}
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold transition-colors touch-manipulation ${
                        kickoffTime.trim() === preset
                          ? 'border-[#C83803] bg-[#0B162A] text-white'
                          : 'border-slate-500 bg-white text-black hover:bg-slate-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </form>

            {/* Saved Chicago Bears Games List */}
            <div className="flex-1 overflow-y-auto bg-white px-5 py-4 max-h-72">
              {bearsGames.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-500 bg-slate-50 px-4 py-8 text-center">
                  <span className="text-2xl" aria-hidden="true">
                    🏈
                  </span>
                  <p className="mt-2 text-sm font-bold text-black">
                    No Chicago Bears games scheduled
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-700">
                    Add regular-season, playoff, or preseason games above and
                    they will show directly on your calendar.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-400 rounded-xl border border-slate-500 bg-white">
                  {bearsGames.map((game) => {
                    const isEditing = editingGameId === game.id;
                    const subline = getBearsBadgeSubline(game);
                    const sublineBadgeClass =
                      subline.tone === 'win'
                        ? 'bg-emerald-700 text-white'
                        : subline.tone === 'loss'
                          ? 'bg-rose-700 text-white'
                          : subline.tone === 'live'
                            ? 'bg-amber-400 text-black animate-pulse'
                            : 'bg-[#0B162A] text-[#FF8C42]';
                    const sourceLabel =
                      game.source === 'custom'
                        ? 'Custom'
                        : game.seasonType === 'pre'
                          ? 'Preseason'
                          : game.seasonType === 'post'
                            ? 'Playoffs'
                            : game.source === 'espn'
                              ? 'ESPN Live'
                              : 'Regular Season';
                    return (
                      <li
                        key={game.id}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                          isEditing ? 'bg-amber-50' : 'hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-l-4 border-[#C83803] bg-[#0B162A] text-sm">
                            <span aria-hidden="true">🏈</span>
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-bold text-black">
                                {formatBearsMatchupLine(game)}
                              </p>
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums ${sublineBadgeClass}`}
                              >
                                {subline.text}
                              </span>
                            </div>
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-700">
                              <span className="font-mono font-bold tabular-nums text-[#0B162A]">
                                {formatShortCalendarDate(game.date)}
                              </span>
                              <span>·</span>
                              <span>
                                {game.location === 'home' ? 'Home' : 'Away'}
                              </span>
                              <span>·</span>
                              <span className="font-semibold text-slate-800">
                                {sourceLabel}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditGame(game)}
                            aria-label={`Edit ${formatBearsGameLabel(game)}`}
                            title="Edit game"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-500 bg-white text-black transition-colors hover:border-[#C83803] hover:bg-[#0B162A] hover:text-white touch-manipulation"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              if (editingGameId === game.id) {
                                resetBearsForm();
                              }
                              onDeleteBearsGame(game.id);
                            }}
                            aria-label={`Delete ${formatBearsGameLabel(game)}`}
                            title="Delete game"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-500 bg-white text-slate-800 transition-colors hover:border-rose-800 hover:bg-rose-700 hover:text-white touch-manipulation"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-500 bg-slate-100 px-5 py-3">
          <span className="text-xs font-medium text-slate-700">
            {activeTab === 'bears' ? (
              <>
                <span className="font-mono font-bold tabular-nums text-black">
                  {bearsGames.length}
                </span>{' '}
                Chicago Bears {bearsGames.length === 1 ? 'game' : 'games'} synced
              </>
            ) : (
              <>
                <span className="font-mono font-bold tabular-nums text-black">
                  {birthdays.length}
                </span>{' '}
                {birthdays.length === 1 ? 'annual date' : 'annual dates'} synced
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg border border-slate-900 bg-slate-900 px-4 text-xs font-bold text-white transition-colors hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
