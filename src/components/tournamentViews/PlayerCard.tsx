import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CalendarPlus, Trophy, X } from 'lucide-react';
import type { MatchState } from '../../data/tournamentData';
import { categoryLabel } from '../../data/tournament';
import { downloadIcs } from '../../utils/calendar';
import { formatFixtureDate, type TournamentContext } from '../../utils/tournament';
import { calendarEvents, playerSummary, type PlayerMatch } from './players';

/**
 * Player card: tap a player's name anywhere on the resident pages to see
 * their events, pool positions, record (played / won / lost, games) and every
 * match — results so far and what's next — with "Add to calendar".
 */

const OpenCard = createContext<((name: string) => void) | null>(null);

export function PlayerCardProvider({ ctx, live, children }: { ctx: TournamentContext | null; live: MatchState | null; children: ReactNode }) {
  const [name, setName] = useState<string | null>(null);
  return (
    <OpenCard.Provider value={ctx ? setName : null}>
      {children}
      {ctx && name ? <PlayerCardDialog ctx={ctx} live={live} name={name} onClose={() => setName(null)} /> : null}
    </OpenCard.Provider>
  );
}

/**
 * A player's name (or a pair "A & B") that opens their card. Pass the entry's
 * `players` (full names) when the shown name is shortened. Plain text outside
 * a provider.
 */
export function PlayerLink({ name, players, className = '' }: { name: string; players?: string[]; className?: string }) {
  const open = useContext(OpenCard);
  const parts = name.split(/\s*&\s*|\s*\/\s*/).filter(Boolean);
  if (!open) return <span className={className}>{name}</span>;
  const target = (i: number) => (players && players.length === parts.length ? players[i] : players?.length === 1 ? players[0] : parts[i]);
  return (
    <span className={className}>
      {parts.map((p, i) => (
        <span key={`${p}-${i}`}>
          {i > 0 ? ' & ' : null}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              open(target(i));
            }}
            className="underline decoration-dotted decoration-slate-300 underline-offset-4 hover:decoration-emerald-600 hover:text-emerald-800 text-left"
          >
            {p}
          </button>
        </span>
      ))}
    </span>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
const ROUND = { pool: 'Group', quarterfinal: 'QF', semifinal: 'SF', final: 'Final' } as const;

function PlayerCardDialog({ ctx, live, name, onClose }: { ctx: TournamentContext; live: MatchState | null; name: string; onClose: () => void }) {
  const s = useMemo(() => playerSummary(ctx, live, name), [ctx, live, name]);
  const upcoming = s.matches.filter((m) => m.status === 'upcoming' && m.f.date && m.f.time);
  const winPct = s.played ? Math.round((s.won / s.played) * 100) : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const addToCalendar = () =>
    downloadIcs(
      calendarEvents(ctx, upcoming.map((m) => m.f)),
      `${name.replace(/[^\w]+/g, '-')}-matches`,
      `${name} · ${ctx.tournament.title}`
    );

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${name} — player card`}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {/* Header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-emerald-900 to-emerald-700 px-5 pb-5 pt-6 text-white">
          <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-lime-300/10" aria-hidden />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <X className="size-4" aria-hidden />
          </button>
          <div className="flex items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-lime-300 text-2xl font-black text-slate-900 shadow-lg">
              {initials(name)}
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-300">Player card</p>
              <h2 className="portal-display text-3xl sm:text-4xl leading-none tracking-wide truncate">{name}</h2>
              <p className="mt-1 text-xs text-emerald-100">
                {s.events.length} {s.events.length === 1 ? 'event' : 'events'} · {s.matches.length} {s.matches.length === 1 ? 'match' : 'matches'}
              </p>
            </div>
          </div>
          {/* Record */}
          <div className="mt-5 grid grid-cols-4 gap-2 text-center">
            {[
              ['Played', s.played],
              ['Won', s.won],
              ['Lost', s.lost],
              ['Win %', winPct === null ? '–' : `${winPct}%`]
            ].map(([label, v]) => (
              <div key={label} className="rounded-xl bg-white/10 px-1 py-2">
                <p className="portal-display text-2xl leading-none tabular-nums">{v}</p>
                <p className="mt-0.5 text-[9px] font-black uppercase tracking-widest text-emerald-100">{label}</p>
              </div>
            ))}
          </div>
          {s.played ? (
            <p className="mt-2 text-center text-[11px] text-emerald-100">
              Games {s.gamesFor}–{s.gamesAgainst}
            </p>
          ) : null}
        </div>

        <div className="space-y-5 p-5">
          {/* Events */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">Events</h3>
            {s.events.length === 0 ? <p className="text-sm text-slate-500">Not in the draw.</p> : null}
            {s.events.map((e) => (
              <div key={`${e.category.id}-${e.entry.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-ink">{categoryLabel(e.category)}</p>
                  <p className="truncate text-xs text-slate-500">
                    {e.partners.length ? `with ${e.partners.join(' & ')} · ` : ''}
                    {e.poolName}
                  </p>
                </div>
                {e.standing && e.standing.played > 0 ? (
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-black text-emerald-800">
                      {ordinal(e.place)} <span className="font-semibold text-slate-400">of {e.poolSize}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {e.standing.won}W {e.standing.lost}L · {e.standing.points} pts
                    </p>
                  </div>
                ) : (
                  <span className="shrink-0 text-[11px] font-bold text-slate-400">Yet to play</span>
                )}
              </div>
            ))}
          </section>

          {/* Matches */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">Matches</h3>
              {upcoming.length ? (
                <button
                  type="button"
                  onClick={addToCalendar}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <CalendarPlus className="size-3.5" aria-hidden /> Add {upcoming.length} to calendar
                </button>
              ) : null}
            </div>
            {s.matches.length === 0 ? <p className="text-sm text-slate-500">No matches scheduled yet.</p> : null}
            <ol className="space-y-1.5">
              {s.matches.map((m) => (
                <MatchLine key={m.f.id} m={m} />
              ))}
            </ol>
            <p className="text-[11px] text-slate-400">Semifinals and finals appear here once they qualify.</p>
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
}

function MatchLine({ m }: { m: PlayerMatch }) {
  const big = m.f.stage === 'final' || m.f.stage === 'semifinal';
  const when = m.f.date ? `${formatFixtureDate(m.f.date)}${m.f.time ? `, ${m.f.time}` : ''}` : 'Time to be set';
  return (
    <li className={`flex items-center gap-3 rounded-2xl border px-3 py-2 ${m.status === 'live' ? 'border-rose-300 bg-rose-50' : big ? 'border-amber-200 bg-amber-50/50' : 'border-line'}`}>
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-xl text-xs font-black ${
          m.won === true
            ? 'bg-emerald-600 text-white'
            : m.won === false
              ? 'bg-slate-200 text-slate-500'
              : m.status === 'live'
                ? 'bg-rose-500 text-white'
                : 'bg-slate-900 text-white'
        }`}
      >
        {m.won === true ? 'W' : m.won === false ? 'L' : m.status === 'live' ? 'LIVE' : big ? <Trophy className="size-4 text-amber-300" aria-hidden /> : 'vs'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-ink">vs {m.opponent}</p>
        <p className="truncate text-[11px] text-slate-500">
          {m.category ? categoryLabel(m.category) : ''} · {ROUND[m.f.stage]} · {m.status === 'completed' ? formatFixtureDate(m.f.date) || 'Played' : when}
        </p>
      </div>
      {m.gamesFor !== '' ? (
        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 font-mono text-sm font-black tabular-nums text-ink">
          {m.gamesFor}–{m.gamesAgainst}
        </span>
      ) : null}
    </li>
  );
}
