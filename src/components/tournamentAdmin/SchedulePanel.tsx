import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  STAGE_LABEL,
  categoryLabel,
  type FixtureSide,
  type FixtureStage,
  type Tournament,
  type TournamentCategory,
  type TournamentFixture
} from '../../data/tournament';
import {
  compareFixtureTime,
  formatFixtureDate,
  fixtureStageLabel,
  generateCategoryFixtures,
  isByeFixture,
  newId,
  resolveSide,
  resultFor,
  type TournamentContext
} from '../../utils/tournament';
import { Btn, CommitInput, ConfirmBtn, FieldLabel, Notice, Panel, inputBaseCls, inputCls } from './ui';
import { defaultSessionsText, parseSessions, parseUnavailable, sessionSchedule, type Session, type SessionScheduleOptions } from '../../utils/sessionSchedule';
import { useRegistrations } from '../../hooks/useRegistrations';
import { MatchOfDayPanel } from './MatchOfDayPanel';
import { isRegistrationKey } from '../../data/registration';

/** Timetable settings shared by Generate and "Plan times". */
interface PlanSettings {
  sessions: string;
  /** "Somesh: 2026-12-04", "Anand: 2026-12-05 morning", "Shyam: mornings" per line. */
  unavailable: string;
  courts: string;
  adult: string;
  kids: string;
  set: string;
  gap: string;
  rest: string;
  perSession: string;
  kidsWeekendEvenings: boolean;
  finalsLastDay: boolean;
  finalsEvening: boolean;
}

function planOptions(p: PlanSettings): Omit<SessionScheduleOptions, 'fixed'> {
  const num = (v: string, label: string, min = 0) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < min) throw new Error(`${label} must be a number (at least ${min}).`);
    return Math.round(n);
  };
  return {
    sessions: parseSessions(p.sessions),
    courts: p.courts.split(','),
    adultMinutes: num(p.adult, 'Adult match minutes', 5),
    kidsMinutes: num(p.kids, 'Kids match minutes', 5),
    setMinutes: num(p.set, 'Full-set minutes', 5),
    gapMinutes: num(p.gap, 'Changeover minutes'),
    restMinutes: num(p.rest, 'Rest minutes'),
    maxPerSession: num(p.perSession, 'Matches per session', 1),
    kidsWeekendEveningsOnly: p.kidsWeekendEvenings,
    finalsOnLastDay: p.finalsLastDay,
    finalsInEvening: p.finalsEvening,
    unavailable: parseUnavailable(p.unavailable)
  };
}

/** "Per day: Sat 5 Dec 14 (morning 5, evening 9) · …" — shows at a glance where matches went. */
function matchesPerDay(fixtures: TournamentFixture[], sessions: Session[]): string {
  const days = [...new Set(sessions.map((s) => s.date))].sort();
  const parts = days.map((d) => {
    const ofDay = fixtures.filter((f) => f.date === d && f.time && !isByeFixture(f));
    const am = ofDay.filter((f) => f.time < '12:00').length;
    const hasAm = sessions.some((s) => s.date === d && s.start < 12 * 60);
    const hasPm = sessions.some((s) => s.date === d && s.start >= 12 * 60);
    const label = new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const split = hasAm && hasPm ? ` (morning ${am}, evening ${ofDay.length - am})` : hasAm ? ' (morning only)' : ' (evening only)';
    return `${label} ${ofDay.length}${split}`;
  });
  return `Per day: ${parts.join(' · ')}.`;
}

const STAGES: FixtureStage[] = ['pool', 'quarterfinal', 'semifinal', 'final'];

/** Generate fixtures per category, lay them on a timetable, and hand-edit any of it. */
export function SchedulePanel({
  t,
  ctx,
  onChange
}: {
  t: Tournament;
  ctx: TournamentContext;
  onChange: (next: Tournament) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'date' | 'category'>('date');
  const [planMsg, setPlanMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const registrations = useRegistrations();
  const matchDays = isRegistrationKey(t.sport) ? (registrations.all[t.sport]?.weekends.flat() ?? []) : [];
  // Saved with the draft (admin-only), so sessions and availability survive a reload.
  // Sessions default to the tournament's match days until edited.
  const saved = t.timetable ?? {};
  const str = (k: keyof PlanSettings, d: string) => (typeof saved[k] === 'string' ? (saved[k] as string) : d);
  const bool = (k: keyof PlanSettings, d: boolean) => (typeof saved[k] === 'boolean' ? (saved[k] as boolean) : d);
  const plan: PlanSettings = {
    sessions: str('sessions', defaultSessionsText(matchDays)),
    unavailable: str('unavailable', ''),
    courts: str('courts', '1'),
    adult: str('adult', '30'),
    kids: str('kids', '20'),
    set: str('set', '60'),
    gap: str('gap', '5'),
    rest: str('rest', '30'),
    perSession: str('perSession', '2'),
    kidsWeekendEvenings: bool('kidsWeekendEvenings', true),
    finalsLastDay: bool('finalsLastDay', true),
    finalsEvening: bool('finalsEvening', true)
  };
  const updatePlan = (next: PlanSettings) => onChange({ ...t, timetable: { ...next } });

  /** Put date/time/court on `todo`, around the matches in `keep` that already have times. */
  const lay = (base: Tournament, todo: TournamentFixture[], keep: TournamentFixture[]) => {
    const result = sessionSchedule(base, todo, { ...planOptions(plan), fixed: keep.filter((f) => f.date && f.time) });
    const real = todo.filter((f) => !isByeFixture(f)).length;
    const perDay = matchesPerDay([...keep, ...result.fixtures], planOptions(plan).sessions);
    setPlanMsg(
      result.unplaced.length
        ? {
            tone: 'warn',
            text: `Timed ${result.placed} of ${real} matches. ${result.unplaced.length} don't fit these sessions with the rest rules — they're left without a date/time (add a session, a court, or loosen the rules and plan again). ${perDay}`
          }
        : { tone: 'ok', text: `All ${real} matches have a date, time and court. ${perDay}` }
    );
    return result.fixtures;
  };

  const regenerate = (cats: TournamentCategory[]) => {
    try {
      const ids = new Set(cats.map((c) => c.id));
      const fresh = cats.flatMap((c) => generateCategoryFixtures(c));
      const others = t.fixtures.filter((f) => !ids.has(f.categoryId));
      let timed = fresh;
      try {
        timed = lay({ ...t, fixtures: [...others, ...fresh] }, fresh, others);
      } catch (err) {
        // Still create the matches; they just wait for times.
        setPlanMsg({ tone: 'warn', text: `Matches created without times: ${err instanceof Error ? err.message : 'check the timetable settings'}` });
      }
      onChange({ ...t, fixtures: [...others, ...timed] });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate fixtures.');
    }
  };

  const replan = (onlyUntimed: boolean) => {
    try {
      const todo = t.fixtures.filter((f) => !onlyUntimed || !f.date || !f.time);
      const keep = t.fixtures.filter((f) => !todo.includes(f));
      const timed = new Map(lay(t, todo, keep).map((f) => [f.id, f]));
      onChange({ ...t, fixtures: t.fixtures.map((f) => timed.get(f.id) ?? f) });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not plan the times.');
    }
  };

  const setFixture = (id: string, patch: Partial<TournamentFixture>) =>
    onChange({ ...t, fixtures: t.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)) });

  const drawn = t.categories.filter((c) => c.pools.some((p) => p.entries.length > 0));

  return (
    <div className="space-y-6">
      <Panel
        title="Generate fixtures"
        subtitle="Round robin inside every pool, then knockout rounds fed by pool finishers. Matches get a date, time and court straight away from the timetable settings below (other categories keep their times). Regenerating a category replaces its fixtures."
        actions={
          drawn.length > 1 ? (
            <ConfirmBtn
              tone="primary"
              onConfirm={() => regenerate(drawn)}
              confirmLabel="Replace all fixtures?"
              disabled={drawn.length === 0}
            >
              Generate all
            </ConfirmBtn>
          ) : null
        }
      >
        {drawn.length === 0 ? (
          <p className="text-sm text-slate-400">Add entries on the Draw tab first.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {drawn.map((c) => {
              const existing = t.fixtures.filter((f) => f.categoryId === c.id);
              const withResults = existing.filter((f) => resultFor(ctx, f.id)).length;
              return (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/60 border border-slate-700 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-100 truncate">{categoryLabel(c)}</p>
                    <p className="text-[11px] text-slate-400">
                      {existing.length === 0 ? 'No fixtures' : `${existing.filter((f) => !isByeFixture(f)).length} matches`}
                      {withResults > 0 ? <span className="text-amber-400"> · {withResults} played</span> : null}
                    </p>
                  </div>
                  {existing.length === 0 ? (
                    <Btn small tone="primary" onClick={() => regenerate([c])}>
                      Generate
                    </Btn>
                  ) : (
                    <ConfirmBtn
                      small
                      tone="neutral"
                      onConfirm={() => regenerate([c])}
                      confirmLabel={withResults > 0 ? `Drop ${withResults} results?` : 'Replace?'}
                    >
                      Regenerate
                    </ConfirmBtn>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {error ? <Notice tone="error">{error}</Notice> : null}
        {planMsg ? <Notice tone={planMsg.tone === 'ok' ? 'ok' : 'warn'}>{planMsg.text}</Notice> : null}
      </Panel>

      <TimetablePanel plan={plan} setPlan={updatePlan} hasFixtures={t.fixtures.length > 0} onReplan={replan} />
      {t.fixtures.length > 0 ? <MatchOfDayPanel t={t} ctx={ctx} /> : null}

      {t.fixtures.length > 0 ? (
        <div className="inline-flex rounded-full border border-slate-700 bg-slate-900 p-1" role="tablist" aria-label="Schedule view">
          {(
            [
              ['date', 'By date & time'],
              ['category', 'By category']
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => setView(key)}
              className={`rounded-full px-4 py-1.5 text-xs font-bold ${view === key ? 'bg-lime-400 text-slate-950' : 'text-slate-300 hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {view === 'date' ? (
        <ChronologicalFixtures t={t} ctx={ctx} onChange={onChange} setFixture={setFixture} />
      ) : (
        t.categories.map((c) => <CategoryFixtures key={c.id} t={t} ctx={ctx} cat={c} onChange={onChange} setFixture={setFixture} />)
      )}
    </div>
  );
}

function TimetablePanel({
  plan,
  setPlan,
  hasFixtures,
  onReplan
}: {
  plan: PlanSettings;
  setPlan: (p: PlanSettings) => void;
  hasFixtures: boolean;
  onReplan: (onlyUntimed: boolean) => void;
}) {
  const set = (patch: Partial<PlanSettings>) => setPlan({ ...plan, ...patch });
  const numField = (key: keyof PlanSettings, label: string) => (
    <label className="block">
      <FieldLabel>{label}</FieldLabel>
      <input type="number" min={0} step={5} value={plan[key] as string} onChange={(e) => set({ [key]: e.target.value })} className={inputCls} />
    </label>
  );
  return (
    <Panel
      title="Timetable"
      subtitle="Used when fixtures are generated and by Plan times. Nobody plays back to back: every player (across singles, doubles and combination) gets the rest below between matches. Knockouts come after the pools."
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <label className="block">
          <FieldLabel>Sessions (one per line: date start-end)</FieldLabel>
          <textarea
            value={plan.sessions}
            onChange={(e) => set({ sessions: e.target.value })}
            rows={10}
            spellCheck={false}
            className={`${inputCls} font-mono text-xs`}
            placeholder={'2026-12-05 06:30-09:30\n2026-12-05 17:00-21:30'}
          />
          <span className="mt-3 block">
            <FieldLabel>Players not available (one per line: name: when)</FieldLabel>
          </span>
          <textarea
            value={plan.unavailable}
            onChange={(e) => set({ unavailable: e.target.value })}
            rows={4}
            spellCheck={false}
            className={`${inputCls} font-mono text-xs`}
            placeholder={'Somesh: 2026-12-04\nAnand: 2026-12-05, evening\nShyam: mornings'}
          />
          <span className="text-[11px] text-slate-500">
            First name or full name (matched on first name, so "Anand Veerasangaiah" also covers "Anand &amp; Monika"), then a date (whole day), a date + morning/evening, or just mornings / evenings
            (every one). Separate several with commas. Their singles, doubles and combination matches avoid those times.
          </span>
        </label>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 content-start">
          {numField('adult', 'Adult match (min)')}
          {numField('kids', 'Kids match (min)')}
          {numField('set', 'Full-set match (min)')}
          {numField('gap', 'Changeover (min)')}
          {numField('rest', 'Rest between a player\'s matches (min)')}
          {numField('perSession', 'Max matches per player per session')}
          <label className="block col-span-2 sm:col-span-3">
            <FieldLabel>Courts (comma)</FieldLabel>
            <input value={plan.courts} onChange={(e) => set({ courts: e.target.value })} className={inputCls} placeholder="1" />
          </label>
          <label className="col-span-2 sm:col-span-3 inline-flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={plan.kidsWeekendEvenings} onChange={(e) => set({ kidsWeekendEvenings: e.target.checked })} className="accent-lime-400" />
            Kids matches only in Saturday / Sunday evening sessions
          </label>
          <label className="col-span-2 sm:col-span-3 inline-flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={plan.finalsLastDay} onChange={(e) => set({ finalsLastDay: e.target.checked })} className="accent-lime-400" />
            Finals on the last day
          </label>
          <label className="col-span-2 sm:col-span-3 inline-flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={plan.finalsEvening} onChange={(e) => set({ finalsEvening: e.target.checked })} className="accent-lime-400" />
            Finals in the evening (when residents can watch)
          </label>
        </div>
      </div>
      {hasFixtures ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
          <ConfirmBtn tone="primary" onConfirm={() => onReplan(false)} confirmLabel="Replace every match's date/time?">
            Plan all times again
          </ConfirmBtn>
          <Btn onClick={() => onReplan(true)}>Plan only matches without a time</Btn>
          <span className="text-[11px] text-slate-500">"Only without a time" keeps times you set by hand and fits the rest around them.</span>
        </div>
      ) : null}
    </Panel>
  );
}

function sideKey(s: FixtureSide): string {
  return s.kind === 'entry' ? `entry:${s.entryId}` : 'auto';
}

/** Every match in one timetable: day by day, in time order (matches without a time at the end). */
function ChronologicalFixtures({
  t,
  ctx,
  onChange,
  setFixture
}: {
  t: Tournament;
  ctx: TournamentContext;
  onChange: (next: Tournament) => void;
  setFixture: (id: string, patch: Partial<TournamentFixture>) => void;
}) {
  const cats = new Map(t.categories.map((c) => [c.id, c]));
  const [player, setPlayer] = useState('');
  const all = useMemo(
    () => t.fixtures.filter((f) => cats.has(f.categoryId) && !isByeFixture(f)).sort(compareFixtureTime),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t.fixtures, t.categories]
  );
  const players = useMemo(() => {
    const names = new Map<string, string>();
    for (const c of t.categories) for (const p of c.pools) for (const e of p.entries) for (const n of e.players) if (n.trim()) names.set(n.trim().toLowerCase(), n.trim());
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }, [t.categories]);
  if (all.length === 0) return null;
  const want = player.trim().toLowerCase();
  // Matches with that player on a side (a knockout side counts once it's decided).
  const rows = want
    ? all.filter((f) =>
        [resolveSide(ctx, f.sideA).entry, resolveSide(ctx, f.sideB).entry].some((e) => e?.players.some((n) => n.trim().toLowerCase() === want))
      )
    : all;
  const groups: Array<{ date: string; rows: TournamentFixture[] }> = [];
  for (const f of rows) {
    const last = groups[groups.length - 1];
    if (last && last.date === f.date) last.rows.push(f);
    else groups.push({ date: f.date, rows: [f] });
  }
  const played = rows.filter((f) => resultFor(ctx, f.id)).length;
  return (
    <Panel title="Schedule" subtitle={`${rows.length} matches in date and time order · ${played} played. Edit any date, time or court here.`}>
      <div className="flex flex-wrap items-center gap-2">
        <select value={player} onChange={(e) => setPlayer(e.target.value)} className={`${inputCls} sm:w-72`} aria-label="Filter by player">
          <option value="">All players</option>
          {players.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        {player ? (
          <>
            <span className="text-xs text-slate-400">
              {rows.length} {rows.length === 1 ? 'match' : 'matches'} for {player}
            </span>
            <Btn small onClick={() => setPlayer('')}>
              Clear
            </Btn>
          </>
        ) : null}
      </div>
      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-sm min-w-[960px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-slate-500 text-left">
              <th className="py-2 px-1 w-40">Category</th>
              <th className="py-2 px-1 w-20">Round</th>
              <th className="py-2 px-1">Side A</th>
              <th className="py-2 px-1">Side B</th>
              <th className="py-2 px-1 w-36">Date</th>
              <th className="py-2 px-1 w-28">Time</th>
              <th className="py-2 px-1 w-20">Court</th>
              <th className="py-2 px-1 w-10" />
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.date || 'none'}>
              <tr>
                <td colSpan={8} className="pt-4 pb-1 px-1 text-xs font-black uppercase tracking-wider text-lime-300">
                  {g.date ? formatFixtureDate(g.date) : 'No date yet'}
                  <span className="ml-2 font-bold text-slate-500 normal-case tracking-normal">{g.rows.length} matches</span>
                </td>
              </tr>
              {g.rows.map((f) => (
                <FixtureRow key={f.id} t={t} ctx={ctx} cat={cats.get(f.categoryId)!} f={f} onChange={onChange} setFixture={setFixture} showCategory />
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Panel>
  );
}

function CategoryFixtures({
  t,
  ctx,
  cat,
  onChange,
  setFixture
}: {
  t: Tournament;
  ctx: TournamentContext;
  cat: TournamentCategory;
  onChange: (next: Tournament) => void;
  setFixture: (id: string, patch: Partial<TournamentFixture>) => void;
}) {
  const fixtures = useMemo(
    () =>
      t.fixtures
        .filter((f) => f.categoryId === cat.id)
        .sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || compareFixtureTime(a, b)),
    [t.fixtures, cat.id]
  );
  if (fixtures.length === 0) return null;

  return (
    <Panel
      title={categoryLabel(cat)}
      subtitle={`${fixtures.filter((f) => !isByeFixture(f)).length} matches · ${fixtures.filter((f) => resultFor(ctx, f.id)).length} played`}
    >
      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-sm min-w-[820px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-slate-500 text-left">
              <th className="py-2 px-1 w-20">Round</th>
              <th className="py-2 px-1">Side A</th>
              <th className="py-2 px-1">Side B</th>
              <th className="py-2 px-1 w-36">Date</th>
              <th className="py-2 px-1 w-28">Time</th>
              <th className="py-2 px-1 w-20">Court</th>
              <th className="py-2 px-1 w-10" />
            </tr>
          </thead>
          <tbody>
            {fixtures.map((f) => (
              <FixtureRow key={f.id} t={t} ctx={ctx} cat={cat} f={f} onChange={onChange} setFixture={setFixture} />
            ))}
          </tbody>
        </table>
      </div>
      <AddMatchRow
        cat={cat}
        onAdd={(f) => onChange({ ...t, fixtures: [...t.fixtures, f] })}
        nextOrder={Math.max(0, ...t.fixtures.map((f) => f.order)) + 1}
      />
    </Panel>
  );
}

/** One editable match row: players (pool swap / knockout pin), date, time, court, delete. */
function FixtureRow({
  t,
  ctx,
  cat,
  f,
  onChange,
  setFixture,
  showCategory
}: {
  t: Tournament;
  ctx: TournamentContext;
  cat: TournamentCategory;
  f: TournamentFixture;
  onChange: (next: Tournament) => void;
  setFixture: (id: string, patch: Partial<TournamentFixture>) => void;
  showCategory?: boolean;
}) {
  const entries = cat.pools.flatMap((p) => p.entries);

  /** Pin a knockout side to an entry, or restore the generated placeholder ("auto"). */
  const pinSide = (f: TournamentFixture, which: 'A' | 'B', value: string) => {
    const sideKeyName = which === 'A' ? 'sideA' : 'sideB';
    const autoKeyName = which === 'A' ? 'autoSideA' : 'autoSideB';
    const auto = f[autoKeyName] ?? f[sideKeyName];
    if (value === 'auto') {
      const next: TournamentFixture = { ...f, [sideKeyName]: auto };
      delete next[autoKeyName];
      onChange({ ...t, fixtures: t.fixtures.map((x) => (x.id === f.id ? next : x)) });
      return;
    }
    const entryId = value.replace(/^entry:/, '');
    setFixture(f.id, { [sideKeyName]: { kind: 'entry', entryId }, [autoKeyName]: auto });
  };

  const result = resultFor(ctx, f.id);
  const bye = isByeFixture(f);
  const sideCell = (which: 'A' | 'B') => {
    const side = which === 'A' ? f.sideA : f.sideB;
    const auto = (which === 'A' ? f.autoSideA : f.autoSideB) ?? side;
    const resolved = resolveSide(ctx, side);
    if (bye) {
      return <span className={side.kind === 'bye' ? 'text-slate-500 italic' : 'text-slate-100'}>{resolved.label}</span>;
    }
    if (f.stage === 'pool') {
      // Pool matches: swap in any entry from the same pool.
      const choices = cat.pools.find((p) => p.id === f.poolId)?.entries ?? entries;
      const key = which === 'A' ? 'sideA' : 'sideB';
      return (
        <select
          value={side.kind === 'entry' ? side.entryId : ''}
          onChange={(e) =>
            setFixture(f.id, { [key]: e.target.value ? { kind: 'entry', entryId: e.target.value } : { kind: 'tbd' } })
          }
          className={`${inputCls} py-1.5`}
          aria-label={`${fixtureStageLabel(ctx, f)} side ${which}`}
        >
          <option value="">TBD</option>
          {choices.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      );
    }
    const autoLabel = resolveSide(ctx, auto).label;
    return (
      <select
        value={side.kind === 'entry' && (which === 'A' ? f.autoSideA : f.autoSideB) ? sideKey(side) : 'auto'}
        onChange={(e) => pinSide(f, which, e.target.value)}
        className={`${inputCls} py-1.5`}
        aria-label={`${fixtureStageLabel(ctx, f)} side ${which}`}
      >
        <option value="auto">Auto: {autoLabel}</option>
        {entries.map((e) => (
          <option key={e.id} value={`entry:${e.id}`}>
            {e.name}
          </option>
        ))}
      </select>
    );
  };
  return (
    <tr className={`border-t border-slate-800 ${result ? 'bg-emerald-950/20' : ''}`}>
      {showCategory ? <td className="py-2 px-1 text-xs font-bold text-slate-200">{categoryLabel(cat)}</td> : null}
      <td className="py-2 px-1">
        <span className="text-xs font-black text-lime-300">{fixtureStageLabel(ctx, f)}</span>
        {result ? <p className="text-[10px] text-emerald-300">{result.result}</p> : null}
      </td>
      <td className="py-2 px-1">{sideCell('A')}</td>
      <td className="py-2 px-1">{sideCell('B')}</td>
      {bye ? (
        <td colSpan={3} className="py-2 px-1 text-xs text-slate-500">
          Walkover — {resolveSide(ctx, f.sideA).isBye ? 'Side B' : 'Side A'} advances
        </td>
      ) : (
        <>
          <td className="py-2 px-1">
            <input
              type="date"
              value={f.date}
              onChange={(e) => setFixture(f.id, { date: e.target.value })}
              className={`${inputCls} py-1.5`}
              aria-label="Date"
            />
          </td>
          <td className="py-2 px-1">
            <input
              type="time"
              value={f.time}
              onChange={(e) => setFixture(f.id, { time: e.target.value })}
              className={`${inputCls} py-1.5`}
              aria-label="Time"
            />
          </td>
          <td className="py-2 px-1">
            <CommitInput
              value={f.court}
              maxLength={30}
              onCommit={(v) => setFixture(f.id, { court: v.trim() })}
              className={`${inputCls} py-1.5`}
              aria-label="Court"
            />
          </td>
        </>
      )}
      <td className="py-2 px-1 text-right">
        <ConfirmBtn
          small
          onConfirm={() => onChange({ ...t, fixtures: t.fixtures.filter((x) => x.id !== f.id) })}
          confirmLabel="Delete?"
        >
          <Trash2 className="size-3" aria-label="Delete match" />
        </ConfirmBtn>
      </td>
    </tr>
  );
}

/** Manually add an extra match (e.g. a play-off or a rescheduled tie). */
function AddMatchRow({
  cat,
  onAdd,
  nextOrder
}: {
  cat: TournamentCategory;
  onAdd: (f: TournamentFixture) => void;
  nextOrder: number;
}) {
  const entries = cat.pools.flatMap((p) => p.entries.map((e) => ({ e, pool: p })));
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [stage, setStage] = useState<FixtureStage>('pool');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    if (!a || !b || a === b) {
      setError('Pick two different entries.');
      return;
    }
    const poolA = entries.find((x) => x.e.id === a)?.pool;
    const poolB = entries.find((x) => x.e.id === b)?.pool;
    if (stage === 'pool' && poolA?.id !== poolB?.id) {
      setError('A pool match needs two entries from the same pool.');
      return;
    }
    onAdd({
      id: newId(`lt-${cat.id}`),
      categoryId: cat.id,
      stage,
      ...(stage === 'pool' && poolA ? { poolId: poolA.id } : {}),
      sideA: { kind: 'entry', entryId: a },
      sideB: { kind: 'entry', entryId: b },
      date: '',
      time: '',
      court: '',
      order: nextOrder
    });
    setA('');
    setB('');
    setError(null);
  };

  if (entries.length < 2) return null;
  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-slate-800 pt-3">
      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider pb-2">Add match</span>
      <select value={stage} onChange={(e) => setStage(e.target.value as FixtureStage)} className={`${inputBaseCls} w-36`} aria-label="Round">
        {STAGES.map((s) => (
          <option key={s} value={s}>
            {STAGE_LABEL[s]}
          </option>
        ))}
      </select>
      {[
        [a, setA],
        [b, setB]
      ].map(([value, set], i) => (
        <select
          key={i}
          value={value as string}
          onChange={(e) => (set as (v: string) => void)(e.target.value)}
          className={`${inputBaseCls} w-52`}
          aria-label={i === 0 ? 'Side A' : 'Side B'}
        >
          <option value="">{i === 0 ? 'Side A…' : 'Side B…'}</option>
          {entries.map(({ e, pool }) => (
            <option key={e.id} value={e.id}>
              {e.name} ({pool.name})
            </option>
          ))}
        </select>
      ))}
      <Btn small onClick={add}>
        Add
      </Btn>
      {error ? <span className="text-[11px] text-amber-300 pb-2">{error}</span> : null}
    </div>
  );
}
