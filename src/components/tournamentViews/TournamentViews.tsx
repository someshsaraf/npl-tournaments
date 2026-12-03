import { useMemo, useState } from 'react';
import { Trophy, Users } from 'lucide-react';
import type { MatchState } from '../../data/tournamentData';
import {
  STAGE_LABEL,
  categoryLabel,
  type FixtureStage,
  type TournamentCategory
} from '../../data/tournament';
import {
  compareFixtureTime,
  fixtureStatus,
  formatFixtureDate,
  isByeFixture,
  isPoolComplete,
  poolStandings,
  resolveSide,
  resolvedKnockoutStart,
  resultFor,
  winnerSideOf,
  type FixtureStatus,
  type StandingRow,
  type TournamentContext
} from '../../utils/tournament';
import { PlayerLink } from './PlayerCard';
import { describeTennisRules } from '../../utils/tennisScoring';
import { FixtureCard } from './FixtureCard';

type StatusFilter = 'all' | 'upcoming' | 'live' | 'completed';

const STATUS_FILTERS: ReadonlyArray<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'live', label: 'Live' },
  { key: 'completed', label: 'Completed' }
];

function CategoryPicker({
  categories,
  value,
  onChange,
  allowAll = true
}: {
  categories: TournamentCategory[];
  value: string;
  onChange: (id: string) => void;
  allowAll?: boolean;
}) {
  const options = allowAll ? [{ id: 'all', label: 'All categories' }] : [];
  for (const c of categories) options.push({ id: c.id, label: categoryLabel(c) });
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
            value === o.id ? 'bg-emerald-600 text-white' : 'bg-white border border-line text-ink-soft hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Day-by-day schedule with upcoming / live / completed filtering. */
export function TournamentScheduleView({ ctx, live }: { ctx: TournamentContext; live: MatchState | null }) {
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');

  const withStatus = useMemo(
    () =>
      ctx.tournament.fixtures
        .filter((f) => !isByeFixture(f))
        .map((f) => ({ f, s: fixtureStatus(ctx, f, live) as FixtureStatus }))
        .sort((x, y) => compareFixtureTime(x.f, y.f)),
    [ctx, live]
  );

  const counts = useMemo(() => {
    const c = { all: 0, upcoming: 0, live: 0, completed: 0 };
    for (const { f, s } of withStatus) {
      if (category !== 'all' && f.categoryId !== category) continue;
      c.all += 1;
      if (s === 'upcoming' || s === 'live' || s === 'completed') c[s] += 1;
    }
    return c;
  }, [withStatus, category]);

  const byDate = useMemo(() => {
    const map = new Map<string, typeof withStatus>();
    for (const row of withStatus) {
      if (category !== 'all' && row.f.categoryId !== category) continue;
      if (status !== 'all' && row.s !== status) continue;
      const key = row.f.date;
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return [...map.entries()];
  }, [withStatus, category, status]);

  return (
    <div className="space-y-4">
      <CategoryPicker
        categories={ctx.tournament.categories.filter((c) => ctx.tournament.fixtures.some((f) => f.categoryId === c.id))}
        value={category}
        onChange={setCategory}
      />
      <div className="inline-flex items-center gap-1 rounded-full border border-line bg-white p-1">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setStatus(s.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              status === s.key ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {s.label}
            <span className="ml-1 opacity-60 tabular-nums">{counts[s.key]}</span>
          </button>
        ))}
      </div>

      {byDate.length === 0 ? (
        <p className="text-sm text-slate-500 text-center py-12 rounded-2xl border border-line bg-paper-soft">
          No {status === 'all' ? '' : `${status} `}matches here.
        </p>
      ) : (
        byDate.map(([date, rows]) => (
          <section key={date || 'tbd'} className="space-y-2">
            <h3 className="sticky top-16 z-10 -mx-1 px-1 py-1.5 bg-white/90 backdrop-blur text-xs font-black uppercase tracking-[0.14em] text-ink">
              {formatFixtureDate(date)}
              <span className="ml-2 font-semibold text-slate-400 normal-case tracking-normal">
                {rows.length} match{rows.length === 1 ? '' : 'es'}
              </span>
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {rows.map(({ f }) => (
                <FixtureCard key={f.id} ctx={ctx} fixture={f} live={live} showCategory={category === 'all'} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

/** Pool tables + each pool's matches. */
/**
 * Who's playing: every category with its players, pairs or teams — no pool
 * split (pools are an organisers' detail until play starts).
 */
export function TournamentPlayersView({ ctx }: { ctx: TournamentContext }) {
  const cats = ctx.tournament.categories
    .map((c) => ({
      id: c.id,
      label: categoryLabel(c),
      format: c.format,
      entries: c.pools
        .filter((p) => !p.listOnly)
        .flatMap((p) => p.entries)
        .sort((a, b) => a.name.localeCompare(b.name))
    }))
    .filter((c) => c.entries.length > 0);
  if (cats.length === 0) return <Empty text="Players will appear here once the draw is published." />;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {cats.map((c) => (
        <section key={c.id} className="rounded-2xl border border-line bg-white overflow-hidden">
          <header className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-emerald-700 to-emerald-600 text-white">
            <h3 className="portal-display text-2xl tracking-wide leading-none">{c.label}</h3>
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">
              {c.entries.length} {c.format === 'doubles' ? 'pairs' : c.format === 'team' ? 'teams' : 'players'}
            </span>
          </header>
          <ol className="divide-y divide-line">
            {c.entries.map((e, i) => (
              <li key={e.id} className="flex items-baseline gap-3 px-4 py-2">
                <span className="w-5 shrink-0 text-right text-xs font-bold tabular-nums text-slate-400">{i + 1}</span>
                <span className="min-w-0">
                  <PlayerLink name={e.name} players={e.players} className="block text-sm font-bold text-ink" />
                  {c.format === 'team' && e.players.length ? (
                    <span className="block text-xs text-slate-500">{e.players.join(', ')}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

/**
 * Where each entry stands in its pool, worked out from points so far and the
 * matches still to play: through (can't drop out of the qualifying places),
 * out (can't reach them), or still in it.
 */
function poolOutlook(ctx: TournamentContext, poolId: string, rows: StandingRow[], places: number) {
  const ppw = ctx.tournament.pointsPerWin;
  const left = new Map(rows.map((r) => [r.entry.id, 0]));
  for (const f of ctx.tournament.fixtures) {
    if (f.stage !== 'pool' || f.poolId !== poolId || resultFor(ctx, f.id)) continue;
    for (const sd of [f.sideA, f.sideB]) if (sd.kind === 'entry' && left.has(sd.entryId)) left.set(sd.entryId, left.get(sd.entryId)! + 1);
  }
  const max = (r: StandingRow) => r.points + (left.get(r.entry.id) ?? 0) * ppw;
  const complete = [...left.values()].every((n) => n === 0);
  const out = new Map<string, 'through' | 'out' | null>();
  rows.forEach((r, i) => {
    if (complete) return out.set(r.entry.id, i < places ? 'through' : 'out');
    const others = rows.filter((o) => o !== r);
    if (others.filter((o) => max(o) >= r.points).length < places) out.set(r.entry.id, 'through');
    else if (others.filter((o) => o.points > max(r)).length >= places) out.set(r.entry.id, 'out');
    else out.set(r.entry.id, null);
  });
  return { status: out, left };
}

/** An entry's pool results in time order: true = won. */
function poolForm(ctx: TournamentContext, poolId: string, entryId: string, entryName: string): boolean[] {
  return ctx.tournament.fixtures
    .filter((f) => f.stage === 'pool' && f.poolId === poolId)
    .sort(compareFixtureTime)
    .flatMap((f) => {
      const res = resultFor(ctx, f.id);
      if (!res || f.sideA.kind !== 'entry' || f.sideB.kind !== 'entry') return [];
      const onA = f.sideA.entryId === entryId;
      if (!onA && f.sideB.entryId !== entryId) return [];
      const other = resolveSide(ctx, onA ? f.sideB : f.sideA).label;
      const w = onA ? winnerSideOf(res, entryName, other) : winnerSideOf(res, other, entryName);
      return [w === 1];
    });
}

/** Live pool tables: update the moment a score is saved, with who's through and who's out. */
export function TournamentPoolsView({ ctx, live }: { ctx: TournamentContext; live: MatchState | null }) {
  // Entry lists (e.g. "Finalists") aren't pools — no table for them.
  const cats = ctx.tournament.categories
    .map((c) => ({ ...c, pools: c.pools.filter((p) => !p.listOnly) }))
    .filter((c) => c.pools.length > 0);
  const [category, setCategory] = useState(cats[0]?.id ?? '');
  const cat = cats.find((c) => c.id === category) ?? cats[0];
  if (!cat) {
    return <Empty text="No pool stage in this tournament." />;
  }
  const decides = resolvedKnockoutStart(cat) === 'none';
  const places = decides ? 1 : cat.qualifiersPerPool;
  const liveFixture = live ? ctx.fixturesById.get(live.currentMatchId ?? '') : undefined;
  const liveIds = new Set(
    liveFixture && fixtureStatus(ctx, liveFixture, live) === 'live'
      ? [liveFixture.sideA, liveFixture.sideB].flatMap((sd) => (sd.kind === 'entry' ? [sd.entryId] : []))
      : []
  );
  return (
    <div className="space-y-4">
      <CategoryPicker categories={cats} value={cat.id} onChange={setCategory} allowAll={false} />
      <p className="text-xs text-slate-500">
        {ctx.tournament.pointsPerWin} points per win. Ties broken on game difference, then games won, then
        head-to-head.{' '}
        {decides
          ? 'Top of the table is the champion.'
          : `Top ${places === 1 ? 'finisher' : `${places} finishers`} of each pool advance.`}{' '}
        Tables update as soon as a score is saved.
      </p>
      <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">{decides ? 'WIN' : 'Q'}</span>
          {decides ? 'Champion' : 'Through'} — can't be caught
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded bg-slate-300 px-1.5 py-0.5 text-[9px] font-black text-slate-700">OUT</span>
          Can't reach the top {places === 1 ? 'spot' : `${places}`}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="npl-glow-pulse size-2 rounded-full bg-rose-500" aria-hidden /> On court now
        </span>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {cat.pools.map((pool) => {
          const rows = poolStandings(ctx, pool.id);
          const complete = isPoolComplete(ctx, pool.id);
          const matches = ctx.tournament.fixtures
            .filter((f) => f.stage === 'pool' && f.poolId === pool.id)
            .sort(compareFixtureTime);
          const { status, left } = poolOutlook(ctx, pool.id, rows, places);
          const liveHere = matches.some((m) => fixtureStatus(ctx, m, live) === 'live');
          return (
            <section key={pool.id} className={`rounded-2xl border bg-white overflow-hidden ${liveHere ? 'border-rose-300 ring-2 ring-rose-100' : 'border-line'}`}>
              <header className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-emerald-700 to-emerald-600 text-white">
                <h3 className="portal-display text-2xl tracking-wide leading-none">{pool.name}</h3>
                <span className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                  {liveHere ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2 py-0.5 text-white">
                      <span className="npl-glow-pulse size-1.5 rounded-full bg-white" aria-hidden /> Live
                    </span>
                  ) : null}
                  {complete ? 'Complete' : `${matches.filter((m) => fixtureStatus(ctx, m, live) === 'completed').length}/${matches.length} played`}
                </span>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-slate-500 border-b border-line">
                      <th className="text-left font-bold px-4 py-2">{cat.format === 'team' ? 'Team' : cat.format === 'doubles' ? 'Pair' : 'Player'}</th>
                      <th className="font-bold px-2 py-2 w-8">P</th>
                      <th className="font-bold px-2 py-2 w-8">W</th>
                      <th className="font-bold px-2 py-2 w-8">L</th>
                      <th className="font-bold px-2 py-2 w-12" title="Games won–lost">Games</th>
                      <th className="font-bold px-2 py-2 hidden sm:table-cell">Form</th>
                      <th className="font-bold px-3 py-2 w-10">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const st = status.get(r.entry.id);
                      const inPlaces = i < places && r.played > 0;
                      const form = poolForm(ctx, pool.id, r.entry.id, r.entry.name);
                      return (
                        <tr
                          key={r.entry.id}
                          className={`border-b border-line/60 last:border-0 transition-colors ${
                            st === 'through' ? 'bg-emerald-50' : st === 'out' ? 'bg-slate-50/80 text-slate-400' : inPlaces ? 'bg-lime-50' : ''
                          }`}
                        >
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`tabular-nums text-xs w-4 ${inPlaces ? 'text-emerald-700 font-black' : 'text-slate-400'}`}>{i + 1}</span>
                              <PlayerLink name={r.entry.name} players={r.entry.players} className={`truncate font-semibold ${st === 'out' ? 'text-slate-400' : 'text-ink'}`} />
                              {liveIds.has(r.entry.id) ? <span className="npl-glow-pulse size-2 shrink-0 rounded-full bg-rose-500" aria-label="On court now" /> : null}
                              {st === 'through' ? (
                                <span className="shrink-0 rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">{decides ? 'WIN' : 'Q'}</span>
                              ) : st === 'out' ? (
                                <span className="shrink-0 rounded bg-slate-300 px-1.5 py-0.5 text-[9px] font-black text-slate-700">OUT</span>
                              ) : null}
                            </div>
                            {cat.format === 'team' && r.entry.players.length > 0 ? (
                              <p className="pl-6 text-[11px] text-slate-500 truncate">{r.entry.players.join(', ')}</p>
                            ) : null}
                            {!complete && (left.get(r.entry.id) ?? 0) > 0 ? (
                              <p className="pl-6 text-[10px] text-slate-400">{left.get(r.entry.id)} to play</p>
                            ) : null}
                          </td>
                          <td className="text-center tabular-nums text-slate-600">{r.played}</td>
                          <td className="text-center tabular-nums text-slate-600">{r.won}</td>
                          <td className="text-center tabular-nums text-slate-600">{r.lost}</td>
                          <td className="text-center tabular-nums text-slate-600">
                            {r.gamesFor}–{r.gamesAgainst}
                          </td>
                          <td className="px-2 hidden sm:table-cell">
                            <div className="flex justify-center gap-0.5">
                              {form.slice(-5).map((w, j) => (
                                <span
                                  key={j}
                                  className={`grid size-4 place-items-center rounded-sm text-[8px] font-black text-white ${w ? 'bg-emerald-600' : 'bg-rose-400'}`}
                                >
                                  {w ? 'W' : 'L'}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="text-center tabular-nums font-black text-ink px-3">{r.points}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {matches.length > 0 ? (
                <div className="p-3 border-t border-line bg-paper-soft grid gap-2">
                  {matches.map((f) => (
                    <FixtureCard key={f.id} ctx={ctx} fixture={f} live={live} showCategory={false} compact />
                  ))}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const KO_ORDER: FixtureStage[] = ['quarterfinal', 'semifinal', 'final'];

/** Knockout bracket — one column per round. */
export function TournamentBracketView({ ctx, live }: { ctx: TournamentContext; live: MatchState | null }) {
  const cats = ctx.tournament.categories.filter((c) =>
    ctx.tournament.fixtures.some((f) => f.categoryId === c.id && f.stage !== 'pool')
  );
  const [category, setCategory] = useState(cats[0]?.id ?? '');
  const cat = cats.find((c) => c.id === category) ?? cats[0];
  if (!cat) return <Empty text="Knockout rounds will appear once the draw is made." />;

  const rounds = KO_ORDER.map((stage) => ({
    stage,
    fixtures: ctx.tournament.fixtures
      .filter((f) => f.categoryId === cat.id && f.stage === stage)
      .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
  })).filter((r) => r.fixtures.length > 0);

  const final = rounds.find((r) => r.stage === 'final')?.fixtures[0];
  const champion = final
    ? resolveSide(ctx, { kind: 'winnerOf', fixtureId: final.id })
    : null;

  return (
    <div className="space-y-4">
      <CategoryPicker categories={cats} value={cat.id} onChange={setCategory} allowAll={false} />
      {champion?.entry ? (
        <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-amber-300 via-yellow-200 to-lime-200 px-4 py-3 shadow">
          <Trophy className="size-7 text-amber-700 shrink-0" aria-hidden />
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-800">
              {categoryLabel(cat)} champion
            </p>
            <p className="portal-display text-3xl text-slate-900 tracking-wide leading-none">{champion.entry.name}</p>
          </div>
        </div>
      ) : null}
      <div className="overflow-x-auto pb-2">
        <div className="flex gap-4 min-w-max">
          {rounds.map((round) => (
            <div key={round.stage} className="w-64 flex flex-col">
              <h3 className="text-xs font-black uppercase tracking-[0.14em] text-ink mb-2">{STAGE_LABEL[round.stage]}</h3>
              <div className="flex-1 flex flex-col justify-around gap-3">
                {round.fixtures.map((f) => (
                  <div key={f.id}>
                    <FixtureCard ctx={ctx} fixture={f} live={live} showCategory={false} compact />
                    {f.date ? (
                      <p className="mt-1 text-[10px] text-slate-400 font-mono">{formatFixtureDate(f.date)}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Tournament rules generated from the admin's configuration. */
export function TournamentRulesView({ ctx }: { ctx: TournamentContext }) {
  const t = ctx.tournament;
  const stages: Array<{ key: keyof typeof t.rules; label: string; hint: string }> = [
    { key: 'pool', label: 'Pool (qualifier) matches', hint: 'Everyone plays everyone in their pool.' },
    { key: 'quarterfinal', label: 'Quarterfinals', hint: '' },
    { key: 'semifinal', label: 'Semifinals', hint: '' },
    { key: 'final', label: 'Finals', hint: '' }
  ];
  const usedStages = new Set(t.fixtures.map((f) => f.stage));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-2xl border border-line bg-white p-5 space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-ink">
          <Trophy className="size-4 text-emerald-600" aria-hidden /> Match format
        </h3>
        <ul className="space-y-3">
          {stages
            .filter((s) => s.key === 'pool' || usedStages.has(s.key as FixtureStage) || usedStages.size === 0)
            .map((s) => (
              <li key={s.key} className="space-y-0.5">
                <p className="text-sm font-bold text-ink">{s.label}</p>
                <p className="text-sm text-ink-soft">
                  {t.sport === 'badminton'
                    ? `Race to ${t.badmintonRules[s.key].maxPoints} points · ${t.badmintonRules[s.key].bestOf === 3 ? 'best of 3 games' : 'one game'}`
                    : describeTennisRules(t.rules[s.key])}
                </p>
                {s.hint ? <p className="text-xs text-slate-500">{s.hint}</p> : null}
              </li>
            ))}
        </ul>
        {t.sport === 'tennis'
          ? t.categories
              .filter((c) => c.customRules && c.rules)
              .map((c) => {
                const shown = stages.filter(
                  (s) => s.key === 'pool' || usedStages.has(s.key as FixtureStage) || usedStages.size === 0
                );
                // Collapse stages with identical rules into one line.
                const groups: Array<{ labels: string[]; text: string }> = [];
                for (const s of shown) {
                  const text = describeTennisRules(c.rules![s.key]);
                  const g = groups.find((x) => x.text === text);
                  if (g) g.labels.push(s.label);
                  else groups.push({ labels: [s.label], text });
                }
                return (
                  <div key={c.id} className="space-y-0.5 border-t border-line pt-3">
                    <p className="text-sm font-bold text-ink">{categoryLabel(c)}</p>
                    {groups.map((g) => (
                      <p key={g.text} className="text-sm text-ink-soft">
                        {groups.length > 1 ? <span className="text-slate-500">{g.labels.join(', ')}: </span> : null}
                        {g.text}
                      </p>
                    ))}
                  </div>
                );
              })
          : null}
        {t.sport === 'tennis' ? (
          <p className="text-xs text-slate-500 border-t border-line pt-3">
            "First to 4" means at 3-3 in games, whoever wins the next game wins the match. A golden point is
            sudden death: whoever wins that point wins the game. Deuces are counted from the first time the score comes
            back to 40-40 after an advantage — the first 40-40 of a game doesn't count.
          </p>
        ) : null}
      </section>
      <section className="rounded-2xl border border-line bg-white p-5 space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-ink">
          <Users className="size-4 text-emerald-600" aria-hidden /> Categories &amp; qualifying
        </h3>
        <ul className="space-y-2 text-sm text-ink-soft">
          {t.categories.map((c) => {
            const pools = c.pools.filter((p) => !p.listOnly).length;
            return (
            <li key={c.id}>
              <span className="font-bold text-ink">{categoryLabel(c)}</span> —{' '}
              {pools === 0
                ? 'knockout only'
                : pools === 1
                  ? `round robin (everyone plays everyone)${
                      { none: ', top of the table wins', final: ', top 2 play the final', semifinal: ', top 4 play semifinals', quarterfinal: ', top 8 play quarterfinals' }[
                        resolvedKnockoutStart(c)
                      ]
                    }`
                  : `${pools} pools, top ${c.qualifiersPerPool} per pool advance`}
              {c.format === 'team' ? (c.pools.some((p) => p.entries.length) ? '.' : '. Teams to be formed by chit draw.') : '.'}
            </li>
            );
          })}
        </ul>
        <p className="text-xs text-slate-500 border-t border-line pt-3">
          Each match won earns {t.pointsPerWin} points in the pool table.
        </p>
      </section>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="text-sm text-slate-500 text-center py-12 rounded-2xl border border-line bg-paper-soft">{text}</p>
  );
}
