import { Link } from 'react-router-dom';
import { CalendarPlus, ChevronRight, Star } from 'lucide-react';
import type { MatchState } from '../../data/tournamentData';
import { categoryLabel, type FixtureSide } from '../../data/tournament';
import type { MatchOfDay } from '../../data/matchOfDay';
import { downloadIcs } from '../../utils/calendar';
import {
  fixtureStatus,
  formatFixtureDate,
  poolStandings,
  resolveSide,
  resultFor,
  type TournamentContext
} from '../../utils/tournament';
import { fixtureScore } from './fixtureScore';
import { PlayerLink } from './PlayerCard';
import { calendarEvents } from './players';

/**
 * The admin's "Match of the day" on the sport's landing page: both sides with
 * their record so far, the organisers' line about it, and the time — or the
 * live score, or the result. Shown until the end of the match's day.
 */

const ROUND = { pool: 'Group stage', quarterfinal: 'Quarterfinal', semifinal: 'Semifinal', final: 'Final' } as const;

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clock12 = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
const initials = (name: string) =>
  name
    .split(/\s*&\s*|\s*\/\s*/)
    .map((part) => part.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join(''))
    .join('·')
    .toUpperCase()
    .slice(0, 5);

export function MatchOfDayCard({ ctx, live, motd, scheduleHref }: { ctx: TournamentContext; live: MatchState | null; motd: MatchOfDay; scheduleHref: string }) {
  const f = ctx.fixturesById.get(motd.fixtureId);
  if (!f) return null;
  const category = ctx.tournament.categories.find((c) => c.id === f.categoryId);
  const a = resolveSide(ctx, f.sideA);
  const b = resolveSide(ctx, f.sideB);
  const status = fixtureStatus(ctx, f, live);
  const { gamesA, gamesB, winner } = fixtureScore(ctx, f, live, a.label, b.label, status, resultFor(ctx, f.id));

  /** "3W 1L in Pool A" for a pool entry. */
  const record = (side: FixtureSide) => {
    if (side.kind !== 'entry') return '';
    for (const c of ctx.tournament.categories)
      for (const p of c.pools) {
        if (!p.entries.some((e) => e.id === side.entryId)) continue;
        const row = poolStandings(ctx, p.id).find((r) => r.entry.id === side.entryId);
        return row && row.played ? `${row.won}W ${row.lost}L in the group` : '';
      }
    return '';
  };

  const sideBlock = (s: typeof a, raw: FixtureSide, score: string | number, won: boolean) => (
    <div className={`flex min-w-0 flex-1 flex-col items-center gap-2 text-center ${status === 'completed' && !won ? 'opacity-60' : ''}`}>
      <span className={`grid size-14 sm:size-16 place-items-center rounded-2xl text-lg font-black shadow-lg ${s.entry ? 'bg-white text-violet-800' : 'bg-white/20 text-white'}`}>
        {s.entry ? initials(s.label) : '?'}
      </span>
      <p className={`portal-display text-xl sm:text-3xl leading-none tracking-wide ${s.entry ? '' : 'italic opacity-80'}`}>
        {s.entry ? <PlayerLink name={s.label} players={s.entry.players} /> : s.label}
      </p>
      <p className="text-[11px] font-semibold text-violet-100">{record(raw)}</p>
      {score !== '' ? (
        <span className={`rounded-lg px-3 py-1 font-mono text-lg font-black tabular-nums ${won ? 'bg-lime-300 text-slate-900' : 'bg-white/15'}`}>{score}</span>
      ) : null}
    </div>
  );

  const upcoming = status === 'upcoming' && f.date && f.time;

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-800 via-fuchsia-800 to-amber-600 p-5 sm:p-7 text-white shadow-xl">
      <div className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full bg-white/10 blur-2xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-20 -right-10 size-64 rounded-full bg-amber-300/20 blur-3xl" aria-hidden />
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.22em] text-amber-200">
          <Star className="size-4 fill-current" aria-hidden /> Match of the day
        </p>
        <p className="text-[11px] font-black uppercase tracking-wider text-violet-100">
          {category ? categoryLabel(category) : ''} · {ROUND[f.stage]}
        </p>
      </div>

      <div className="relative mt-5 flex items-start gap-3 sm:gap-6">
        {sideBlock(a, f.sideA, gamesA, winner === 1)}
        <div className="flex shrink-0 flex-col items-center gap-1 pt-4">
          {status === 'live' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider">
              <span className="npl-glow-pulse size-1.5 rounded-full bg-white" aria-hidden /> Live
            </span>
          ) : (
            <span className="portal-display text-3xl sm:text-4xl text-amber-200">VS</span>
          )}
        </div>
        {sideBlock(b, f.sideB, gamesB, winner === 2)}
      </div>

      {motd.note ? <p className="relative mt-5 text-center text-sm sm:text-base font-semibold italic text-white/95">“{motd.note}”</p> : null}

      <div className="relative mt-5 flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold">
          {status === 'completed'
            ? 'Final score'
            : status === 'live'
              ? 'On court now'
              : f.date
                ? `${f.date === todayIso() ? 'Today' : formatFixtureDate(f.date)}${f.time ? ` · ${clock12(f.time)}` : ''}${f.court ? ` · Court ${f.court}` : ''}`
                : 'Time to be announced'}
        </span>
        {upcoming ? (
          <button
            type="button"
            onClick={() => downloadIcs(calendarEvents(ctx, [f]), 'match-of-the-day', ctx.tournament.title)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-black text-violet-800 hover:bg-amber-100"
          >
            <CalendarPlus className="size-3.5" aria-hidden /> Add to calendar
          </button>
        ) : null}
        <Link to={scheduleHref} className="inline-flex items-center gap-1 rounded-full border border-white/40 px-3.5 py-1.5 text-xs font-bold hover:bg-white/10">
          Full schedule <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
