import { useMemo, useState } from 'react';
import { CalendarDays, CalendarPlus, Check, ChevronDown, Clock, Download, Loader2, MapPin, Moon, Search, Star, Sun, Trophy, User, X } from 'lucide-react';
import type { MatchState } from '../../data/tournamentData';
import { categoryLabel, type TournamentFixture } from '../../data/tournament';
import {
  compareFixtureTime,
  fixtureStatus,
  isByeFixture,
  resolveSide,
  resultFor,
  type TournamentContext
} from '../../utils/tournament';
import { fixtureScore } from './fixtureScore';
import { PlayerLink } from './PlayerCard';
import { allPlayers, calendarEvents, playerKey as key, playersIn } from './players';
import { downloadIcs } from '../../utils/calendar';

/**
 * Residents' schedule as an "Order of Play", the way the big tournaments
 * publish it: pick a day from the strip, then that day's matches session
 * by session (morning / evening), each with its time, court, round, both
 * players and the score once it's on. Pools stay hidden — pool matches show
 * as "Group stage". Picking a player lists every match they're in, across
 * all days.
 */

type Row = { f: TournamentFixture; status: ReturnType<typeof fixtureStatus> };

const TBD = 'tbd';
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayParts = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return {
    weekday: d.toLocaleDateString('en-GB', { weekday: 'short' }),
    day: d.getDate(),
    month: d.toLocaleDateString('en-GB', { month: 'short' }),
    long: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  };
};
const clock12 = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return { time: hhmm, ampm: '' };
  const h = Number(m[1]);
  return { time: `${((h + 11) % 12) + 1}:${m[2]}`, ampm: h < 12 ? 'AM' : 'PM' };
};
const ROUND: Record<TournamentFixture['stage'], string> = {
  pool: 'Group stage',
  quarterfinal: 'Quarterfinal',
  semifinal: 'Semifinal',
  final: 'Final'
};
const initials = (name: string) =>
  name
    .split(/\s*&\s*|\s*\/\s*/)
    .map((part) => part.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join(''))
    .join('·')
    .toUpperCase()
    .slice(0, 5);
const AVATAR = ['bg-emerald-600', 'bg-sky-600', 'bg-amber-500', 'bg-rose-500', 'bg-violet-600', 'bg-teal-600', 'bg-orange-500', 'bg-indigo-600'];
const avatarColour = (name: string) => AVATAR[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR.length];

export function OrderOfPlay({ ctx, live, featuredId }: { ctx: TournamentContext; live: MatchState | null; featuredId?: string }) {
  const [category, setCategory] = useState('all');
  const [player, setPlayer] = useState('');
  const rows = useMemo<Row[]>(
    () =>
      ctx.tournament.fixtures
        .filter((f) => !isByeFixture(f))
        .sort(compareFixtureTime)
        .map((f) => ({ f, status: fixtureStatus(ctx, f, live) })),
    [ctx, live]
  );
  const players = useMemo(() => allPlayers(ctx), [ctx]);
  // A match's number in its session's order of play (the same whatever is filtered).
  const orderOf = useMemo(() => {
    const map = new Map<string, number>();
    const count = new Map<string, number>();
    for (const r of rows) {
      const k = `${r.f.date}|${Number(r.f.time.slice(0, 2)) < 12 ? 'am' : 'pm'}`;
      count.set(k, (count.get(k) ?? 0) + 1);
      map.set(r.f.id, count.get(k)!);
    }
    return map;
  }, [rows]);
  const shown = rows.filter(
    (r) => (category === 'all' || r.f.categoryId === category) && (!player || playersIn(ctx, r.f).includes(key(player)))
  );

  const days = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of shown) {
      const key = r.f.date && r.f.time ? r.f.date : TBD;
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return [...map.entries()].sort(([a], [b]) => (a === TBD ? 1 : b === TBD ? -1 : a.localeCompare(b)));
  }, [shown]);

  // Open on today, else the next day with matches, else the last day.
  const today = todayIso();
  const defaultDay =
    days.find(([d]) => d !== TBD && d >= today)?.[0] ?? days.filter(([d]) => d !== TBD).at(-1)?.[0] ?? days[0]?.[0] ?? '';
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && days.some(([d]) => d === picked) ? picked : defaultDay;
  const dayRows = days.find(([d]) => d === day)?.[1] ?? [];

  const sessions =
    day === TBD
      ? [{ key: 'tbd', label: 'Date and time to be announced', icon: CalendarDays, rows: dayRows }]
      : [
          { key: 'am', label: 'Morning session', icon: Sun, rows: dayRows.filter((r) => Number(r.f.time.slice(0, 2)) < 12) },
          { key: 'pm', label: 'Evening session', icon: Moon, rows: dayRows.filter((r) => Number(r.f.time.slice(0, 2)) >= 12) }
        ].filter((x) => x.rows.length);

  const categories = ctx.tournament.categories.filter((c) => rows.some((r) => r.f.categoryId === c.id));
  const nextUp = rows.find((r) => r.status === 'upcoming' && r.f.date === today);
  const matchRow = (r: Row) => (
    <MatchRow
      key={r.f.id}
      ctx={ctx}
      row={r}
      live={live}
      order={orderOf.get(r.f.id) ?? 0}
      isNext={nextUp?.f.id === r.f.id}
      featured={featuredId === r.f.id}
    />
  );

  const [pdfBusy, setPdfBusy] = useState(false);
  const downloadDayPdf = async () => {
    setPdfBusy(true);
    try {
      const { downloadDaySchedulePdf } = await import('../../utils/schedulePdf');
      const cat = ctx.tournament.categories.find((c) => c.id === category);
      downloadDaySchedulePdf({
        title: ctx.tournament.title,
        venue: ctx.tournament.venue,
        dayLabel: day === TBD ? 'To be scheduled' : dayParts(day).long,
        filterLabel: cat ? `${categoryLabel(cat)} only` : undefined,
        sessions: sessions.map((sess) => ({
          label: sess.label,
          rows: sess.rows.map((r) => {
            const a = resolveSide(ctx, r.f.sideA);
            const b = resolveSide(ctx, r.f.sideB);
            const t = clock12(r.f.time);
            const c = ctx.tournament.categories.find((x) => x.id === r.f.categoryId);
            const sc = fixtureScore(ctx, r.f, live, a.label, b.label, r.status, resultFor(ctx, r.f.id));
            return {
              order: orderOf.get(r.f.id) ?? 0,
              time: r.f.time ? `${t.time} ${t.ampm}` : 'TBD',
              court: r.f.court ? `C${r.f.court}` : '',
              event: c ? categoryLabel(c) : '',
              round: ROUND[r.f.stage],
              sideA: a.label,
              sideB: b.label,
              score: r.status === 'live' ? 'Live' : r.status === 'completed' ? `${sc.gamesA}-${sc.gamesB}` : ''
            };
          })
        })),
        fileName: `order-of-play-${day === TBD ? 'tbd' : day}${cat ? `-${categoryLabel(cat).replace(/[^\w]+/g, '-').toLowerCase()}` : ''}`
      });
    } finally {
      setPdfBusy(false);
    }
  };

  if (rows.length === 0) {
    return (
      <p className="text-sm text-slate-500 text-center py-12 rounded-2xl border border-line bg-paper-soft">
        The order of play will appear here once the schedule is out.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {/* Player filter — "Find your matches" */}
      {players.length ? (
        <div
          className={`flex flex-wrap items-center gap-3 rounded-2xl border-2 p-3 sm:p-4 shadow-sm ${
            player ? 'border-emerald-600 bg-emerald-50' : 'border-lime-400 bg-gradient-to-r from-lime-50 to-white'
          }`}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-700 text-white shadow">
            <Search className="size-5" aria-hidden />
          </span>
          <label className="min-w-0 flex-1 basis-56">
            <span className="block text-sm font-black text-ink">Find your matches</span>
            <span className="block text-xs text-slate-500">Pick a player to see all their matches and add them to your calendar</span>
            <span className="relative mt-2 block">
              <User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-emerald-700" aria-hidden />
              <select
                value={player}
                onChange={(e) => setPlayer(e.target.value)}
                className={`w-full appearance-none rounded-xl border-2 py-2.5 pl-9 pr-9 text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-300 ${
                  player ? 'border-emerald-600 bg-white text-emerald-900' : 'border-emerald-200 bg-white text-ink'
                }`}
              >
                <option value="">Choose a player…</option>
                {players.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-emerald-700" aria-hidden />
            </span>
          </label>
          {player ? (
            <button
              type="button"
              onClick={() => setPlayer('')}
              className="inline-flex shrink-0 items-center gap-1 self-end rounded-xl border-2 border-emerald-200 bg-white px-3 py-2.5 text-xs font-bold text-emerald-800 hover:border-emerald-400"
            >
              <X className="size-3.5" aria-hidden /> Show everyone
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Category filter */}
      {categories.length > 1 ? (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {[{ id: 'all', label: 'All events' }, ...categories.map((c) => ({ id: c.id, label: categoryLabel(c) }))].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                category === c.id ? 'bg-ink text-white' : 'bg-white text-ink-soft border border-line hover:text-ink'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : null}

      {player ? (
        <PlayerMatches
          name={player}
          days={days}
          render={matchRow}
          onCalendar={() =>
            downloadIcs(
              calendarEvents(ctx, shown.map((r) => r.f)),
              `${player.replace(/[^\w]+/g, '-')}-matches`,
              `${player} · ${ctx.tournament.title}`
            )
          }
          canCalendar={shown.some((r) => r.status === 'upcoming' && r.f.date && r.f.time)}
        />
      ) : (
        <>
      {/* Day strip */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 snap-x" role="tablist" aria-label="Match days">
        {days.map(([d, list]) => {
          const active = d === day;
          const p = d === TBD ? null : dayParts(d);
          const liveNow = list.some((r) => r.status === 'live');
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPicked(d)}
              className={`relative shrink-0 snap-start w-[4.6rem] rounded-2xl border px-2 py-2 text-center transition-all ${
                active
                  ? 'border-emerald-700 bg-gradient-to-b from-emerald-700 to-emerald-800 text-white shadow-lg shadow-emerald-900/20'
                  : 'border-line bg-white text-ink hover:border-emerald-300'
              }`}
            >
              {liveNow ? <span className="npl-glow-pulse absolute right-1.5 top-1.5 size-2 rounded-full bg-rose-500" aria-label="Live" /> : null}
              {p ? (
                <>
                  <span className={`block text-[10px] font-black uppercase tracking-widest ${active ? 'text-emerald-100' : 'text-slate-500'}`}>
                    {d === today ? 'Today' : p.weekday}
                  </span>
                  <span className="block portal-display text-3xl leading-none">{p.day}</span>
                  <span className={`block text-[10px] font-bold uppercase ${active ? 'text-emerald-100' : 'text-slate-500'}`}>{p.month}</span>
                </>
              ) : (
                <span className="block py-1.5 text-[11px] font-black uppercase leading-tight">To be set</span>
              )}
              <span className={`mt-1 block text-[10px] font-bold ${active ? 'text-lime-300' : 'text-emerald-700'}`}>
                {list.length} {list.length === 1 ? 'match' : 'matches'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Day header */}
      <header className="flex flex-wrap items-end justify-between gap-2 rounded-2xl bg-gradient-to-r from-slate-900 to-emerald-900 px-4 py-3 text-white">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-300">Order of play</p>
          <p className="portal-display text-2xl sm:text-3xl tracking-wide leading-none">
            {day === TBD ? 'To be scheduled' : dayParts(day).long}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {ctx.tournament.venue ? (
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-200">
              <MapPin className="size-3.5" aria-hidden /> {ctx.tournament.venue}
            </p>
          ) : null}
          {dayRows.length ? (
            <button
              type="button"
              onClick={() => void downloadDayPdf()}
              disabled={pdfBusy}
              className="inline-flex items-center gap-1.5 rounded-full bg-lime-300 px-3.5 py-2 text-xs font-black text-slate-900 hover:bg-lime-200 disabled:opacity-60"
            >
              {pdfBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
              Download PDF
            </button>
          ) : null}
        </div>
      </header>

      {sessions.map((s) => (
        <section key={s.key} className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-ink">
            <s.icon className="size-4 text-amber-500" aria-hidden />
            {s.label}
            {s.key !== 'tbd' ? (
              <span className="font-semibold normal-case tracking-normal text-slate-500">
                from {clock12(s.rows[0].f.time).time} {clock12(s.rows[0].f.time).ampm}
              </span>
            ) : null}
            <span className="h-px flex-1 bg-line" aria-hidden />
          </h3>
          <ol className="space-y-2">{s.rows.map(matchRow)}</ol>
        </section>
      ))}
        </>
      )}
    </div>
  );
}

/** One player's matches, every day, in time order. */
function PlayerMatches({
  name,
  days,
  render,
  onCalendar,
  canCalendar
}: {
  name: string;
  days: Array<[string, Row[]]>;
  render: (r: Row) => React.ReactNode;
  onCalendar: () => void;
  canCalendar: boolean;
}) {
  const total = days.reduce((n, [, list]) => n + list.length, 0);
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl bg-gradient-to-r from-slate-900 to-emerald-900 px-4 py-3 text-white">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-300">Player schedule</p>
          <p className="portal-display text-2xl sm:text-3xl tracking-wide leading-none">
            <PlayerLink name={name} />
          </p>
          <p className="mt-1 text-xs text-slate-200">
            {total ? `${total} ${total === 1 ? 'match' : 'matches'}` : 'No matches yet'}
            {total ? ' · finals and semifinals appear once they reach them' : ''}
          </p>
        </div>
        {canCalendar ? (
          <button
            type="button"
            onClick={onCalendar}
            className="inline-flex items-center gap-1.5 rounded-full bg-lime-300 px-3.5 py-2 text-xs font-black text-slate-900 hover:bg-lime-200"
          >
            <CalendarPlus className="size-4" aria-hidden /> Add to calendar
          </button>
        ) : null}
      </header>
      {days.map(([d, list]) => (
        <section key={d} className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-ink">
            <CalendarDays className="size-4 text-amber-500" aria-hidden />
            {d === TBD ? 'Date and time to be announced' : dayParts(d).long}
            <span className="h-px flex-1 bg-line" aria-hidden />
          </h3>
          <ol className="space-y-2">{list.map(render)}</ol>
        </section>
      ))}
    </div>
  );
}

function MatchRow({
  ctx,
  row,
  live,
  order,
  isNext,
  featured
}: {
  ctx: TournamentContext;
  row: Row;
  live: MatchState | null;
  order: number;
  isNext: boolean;
  featured: boolean;
}) {
  const { f, status } = row;
  const a = resolveSide(ctx, f.sideA);
  const b = resolveSide(ctx, f.sideB);
  const result = resultFor(ctx, f.id);
  const { gamesA, gamesB, winner } = fixtureScore(ctx, f, live, a.label, b.label, status, result);
  const category = ctx.tournament.categories.find((c) => c.id === f.categoryId);
  const big = f.stage === 'final' || f.stage === 'semifinal';
  const t = clock12(f.time);
  const isLive = status === 'live';
  const done = status === 'completed';

  const side = (label: string, players: string[] | undefined, won: boolean, score: string | number) => {
    const known = !!players;
    return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-full text-[10px] font-black text-white ${
          known ? avatarColour(label) : 'bg-slate-300'
        } ${done && !won ? 'opacity-50' : ''}`}
        aria-hidden
      >
        {known ? initials(label) : '?'}
      </span>
      <span
        className={`min-w-0 truncate text-[15px] ${
          won ? 'font-black text-ink' : done ? 'text-slate-400' : known ? 'font-bold text-ink' : 'italic text-slate-400'
        }`}
      >
        {known ? <PlayerLink name={label} players={players} /> : label}
      </span>
      {won ? <Check className="size-4 shrink-0 text-emerald-600" aria-label="Winner" /> : null}
      {score !== '' ? (
        <span
          className={`ml-auto shrink-0 min-w-[2.25rem] rounded-md px-2 py-0.5 text-center font-mono text-sm font-black tabular-nums ${
            isLive ? 'bg-rose-50 text-rose-600' : won ? 'bg-ink text-white' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {score}
        </span>
      ) : null}
    </div>
    );
  };

  return (
    <li
      className={`group relative flex overflow-hidden rounded-2xl border bg-white shadow-sm transition-shadow hover:shadow-md ${
        isLive ? 'border-rose-300 ring-2 ring-rose-200' : featured ? 'border-violet-300 ring-2 ring-violet-200' : big ? 'border-amber-300' : 'border-line'
      }`}
    >
      {/* Time column */}
      <div
        className={`flex w-[4.5rem] sm:w-24 shrink-0 flex-col items-center justify-center gap-0.5 px-2 py-3 text-center ${
          isLive ? 'bg-rose-600 text-white' : big ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950' : 'bg-slate-900 text-white'
        }`}
      >
        <span className="text-[9px] font-black uppercase tracking-widest opacity-70">#{order}</span>
        {f.time ? (
          <>
            <span className="portal-display text-2xl leading-none tabular-nums">{t.time}</span>
            <span className="text-[10px] font-black tracking-widest opacity-80">{t.ampm}</span>
          </>
        ) : (
          <Clock className="size-5 opacity-70" aria-label="Time to be set" />
        )}
      </div>

      {/* Match */}
      <div className="min-w-0 flex-1 p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
          <span className="text-emerald-800">{category ? categoryLabel(category) : ''}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
              big ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {big ? <Trophy className="size-3" aria-hidden /> : null}
            {ROUND[f.stage]}
          </span>
          {f.court ? <span className="text-slate-400">Court {f.court}</span> : null}
          {featured ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-600 px-2 py-0.5 text-white">
              <Star className="size-3 fill-current" aria-hidden /> Match of the day
            </span>
          ) : null}
          <span className="ml-auto">
            {isLive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2 py-0.5 text-white">
                <span className="npl-glow-pulse size-1.5 rounded-full bg-white" aria-hidden /> Live
              </span>
            ) : done ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">Final score</span>
            ) : isNext ? (
              <span className="rounded-full bg-lime-300 px-2 py-0.5 text-slate-900">Up next</span>
            ) : null}
          </span>
        </div>
        <div className="space-y-1.5">
          {side(a.label, a.entry?.players, winner === 1, gamesA)}
          <div className="flex items-center gap-2 pl-10" aria-hidden>
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-300">vs</span>
            <span className="h-px flex-1 bg-slate-100" />
          </div>
          {side(b.label, b.entry?.players, winner === 2, gamesB)}
        </div>
      </div>
    </li>
  );
}
