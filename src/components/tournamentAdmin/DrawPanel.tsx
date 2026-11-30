import { useEffect, useState } from 'react';
import { Pencil, Shuffle, Users, X } from 'lucide-react';
import {
  ENTRY_SIZE,
  categoryLabel,
  type TournamentFormat,
  type Tournament,
  type TournamentCategory,
  type KnockoutStart,
  type TournamentEntry,
  type TournamentPool
} from '../../data/tournament';
import { buildEntry, newId, redrawPools, resolvedKnockoutStart } from '../../utils/tournament';
import { isRegistrationKey, normalizeName, type RosterPlayer } from '../../data/registration';
import { Btn, ConfirmBtn, Notice, Panel, inputCls } from './ui';

/** buildEntry's hard cap on team size. */
const TEAM_HARD_MAX = 8;

const NOUN: Record<TournamentFormat, [string, string]> = {
  singles: ['player', 'players'],
  doubles: ['pair', 'pairs'],
  team: ['team', 'teams']
};

const countLabel = (format: TournamentFormat, n: number) => `${n} ${NOUN[format][n === 1 ? 0 : 1]}`;

/** Every entry in a category, whatever pools it was split into. */
const entriesOf = (cat: TournamentCategory) => cat.pools.filter((p) => !p.listOnly).flatMap((p) => p.entries);

type FinishOption = { key: string; label: string; qualifiers: number; start: Exclude<KnockoutStart, 'auto'> };

const STAGE_FOR: Array<[number, Exclude<KnockoutStart, 'auto' | 'none'>, string]> = [
  [2, 'final', 'a final'],
  [4, 'semifinal', 'semifinals, then a final'],
  [8, 'quarterfinal', 'quarterfinals, semifinals and a final']
];

/** What happens after the pool stage, for a category with `pools` pools. */
function finishOptions(pools: number): FinishOption[] {
  if (pools <= 1) {
    return [
      { key: 'none', label: 'Round robin decides — top of the table wins', qualifiers: 1, start: 'none' },
      { key: 'q2', label: 'Top 2 play a final', qualifiers: 2, start: 'final' },
      { key: 'q4', label: 'Top 4 play semifinals, then a final', qualifiers: 4, start: 'semifinal' }
    ];
  }
  const out: FinishOption[] = [{ key: 'none', label: 'No knockout — pool tables only', qualifiers: 1, start: 'none' }];
  for (const q of [1, 2]) {
    const total = pools * q;
    const stage = STAGE_FOR.find(([size]) => total <= size);
    if (!stage) continue;
    const byes = stage[0] - total;
    out.push({
      key: `q${q}`,
      label: `${q === 1 ? 'Pool winners' : `Top ${q} of each pool`} play ${stage[2]}${byes ? ` (${byes} bye${byes === 1 ? '' : 's'})` : ''}`,
      qualifiers: q,
      start: stage[1]
    });
  }
  return out;
}

/** The pools a category's entries live in; a category with none yet gets one empty round robin. */
function poolsOf(cat: TournamentCategory): TournamentPool[] {
  const real = cat.pools.filter((p) => !p.listOnly);
  return real.length ? real : [{ id: newId('p'), name: 'Round robin', entries: [] }];
}

const rrMatches = (n: number) => (n * (n - 1)) / 2;

/**
 * Who plays in each category, pool by pool. The number of pools is set on
 * the Setup tab (1 = a single round robin); each pool plays its own round
 * robin. The Team Championship's teams are added after the chit draw.
 */
export function DrawPanel({
  t,
  onChange
}: {
  t: Tournament;
  onChange: (next: Tournament) => void;
}) {
  const [categoryId, setCategoryId] = useState(t.categories[0]?.id ?? '');
  const roster = useRoster(t.sport);
  // Everyone who opted for singles, with any singles category they're already in.
  const singlesIn = new Map<string, string>();
  for (const c of t.categories) {
    if (c.format !== 'singles') continue;
    for (const e of entriesOf(c)) for (const pl of e.players) singlesIn.set(normalizeName(pl), categoryLabel(c));
  }
  const singlesChoices: Choice[] = roster
    .filter((p) => p.singles)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({
      name: p.name,
      note: [
        [p.group ? GROUP_LABEL[p.group] : '', p.level].filter(Boolean).join(' ') || 'not in CSV',
        singlesIn.get(normalizeName(p.name))
      ]
        .filter(Boolean)
        .join(' · ')
    }));
  const cat = t.categories.find((c) => c.id === categoryId) ?? t.categories[0];

  if (!cat) {
    return (
      <Panel title="Teams & Draw">
        <p className="text-sm text-slate-400">Pick formats and divisions on the Setup tab first.</p>
      </Panel>
    );
  }

  const setCat = (next: TournamentCategory) =>
    onChange({ ...t, categories: t.categories.map((c) => (c.id === next.id ? next : c)) });

  const fixtureEntryIds = new Set(
    t.fixtures
      .filter((f) => f.categoryId === cat.id)
      .flatMap((f) => [f.sideA, f.sideB])
      .flatMap((s) => (s.kind === 'entry' ? [s.entryId] : []))
  );
  const hasFixtures = t.fixtures.some((f) => f.categoryId === cat.id);
  const allEntryIds = cat.pools.flatMap((p) => p.entries.map((e) => e.id));
  const poolOfEntry = new Map(cat.pools.flatMap((p) => p.entries.map((e) => [e.id, p.id] as const)));
  const movedBetweenPools = t.fixtures.some(
    (f) =>
      f.categoryId === cat.id &&
      f.stage === 'pool' &&
      [f.sideA, f.sideB].some((sd) => sd.kind === 'entry' && poolOfEntry.has(sd.entryId) && poolOfEntry.get(sd.entryId) !== f.poolId)
  );
  const poolIds = new Set(cat.pools.map((p) => p.id));
  const fixturesInMissingPool = t.fixtures.some((f) => f.categoryId === cat.id && f.poolId && !poolIds.has(f.poolId));
  const drawChangedSinceFixtures =
    hasFixtures &&
    (allEntryIds.some((id) => !fixtureEntryIds.has(id)) ||
      [...fixtureEntryIds].some((id) => !allEntryIds.includes(id)) ||
      movedBetweenPools ||
      fixturesInMissingPool);

  return (
    <div className="space-y-6">
      <Panel
        title="Players by category"
        subtitle="Each pool is a round robin — everyone in it plays everyone else. Set the number of pools per category on the Setup tab. Click a category to edit it."
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {t.categories.map((c) => (
            <CategoryCard key={c.id} cat={c} active={c.id === cat.id} onSelect={() => setCategoryId(c.id)} />
          ))}
        </div>
      </Panel>

      {drawChangedSinceFixtures ? (
        <Notice tone="warn">
          The players or pools in {categoryLabel(cat)} changed after fixtures were generated. Regenerate its fixtures
          on the Schedule tab so everyone is scheduled in the right pool.
        </Notice>
      ) : null}

      <PoolsEditor cat={cat} choices={cat.format === 'singles' ? singlesChoices : []} onChange={setCat} />
    </div>
  );
}

const GROUP_LABEL = { kids: 'Kid', women: 'Women', men: 'Men' } as const;

/** A registered player offered in the singles "Add player" dropdown; note = level and any singles category they're in. */
type Choice = { name: string; note: string };

/** The organisers' CSV roster (admins only); empty when there's none. */
function useRoster(sport: string): RosterPlayer[] {
  const [roster, setRoster] = useState<RosterPlayer[]>([]);
  useEffect(() => {
    if (!isRegistrationKey(sport)) return;
    let live = true;
    fetch(`/api/registration-roster?sport=${sport}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { players: [] }))
      .then((d: { players?: RosterPlayer[] }) => live && setRoster(Array.isArray(d.players) ? d.players : []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [sport]);
  return roster;
}

/** Overview card: a category and the names in it. */
function CategoryCard({ cat, active, onSelect }: { cat: TournamentCategory; active: boolean; onSelect: () => void }) {
  const entries = entriesOf(cat);
  const pendingTeams = cat.format === 'team' && entries.length === 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`text-left rounded-xl border p-3 space-y-2 transition-colors ${
        active ? 'border-lime-400 bg-slate-800/80' : 'border-slate-700 bg-slate-950/50 hover:border-slate-500'
      }`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-black text-lime-300">{categoryLabel(cat)}</p>
        <span className="text-[10px] font-bold text-slate-500 shrink-0">{countLabel(cat.format, entries.length)}</span>
      </div>
      {pendingTeams ? (
        <p className="inline-flex items-center gap-1.5 text-xs text-amber-300">
          <Users className="size-3.5" aria-hidden /> Teams by chit draw — pending
        </p>
      ) : entries.length === 0 ? (
        <p className="text-xs text-slate-500">No {NOUN[cat.format][1]} yet</p>
      ) : (
        poolsOf(cat).map((pool, _i, all) => (
          <div key={pool.id} className="space-y-0.5">
            {all.length > 1 ? (
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {pool.name} · {pool.entries.length}
              </p>
            ) : null}
            <ul className="space-y-0.5">
              {pool.entries.map((e) => (
                <li key={e.id} className="text-sm text-slate-200 leading-snug">
                  {e.name}
                  {cat.format === 'team' && e.players.length ? (
                    <span className="block text-[11px] text-slate-400">{e.players.join(', ')}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </button>
  );
}

/** Add, edit, remove and move a category's entries pool by pool, and choose how it finishes. */
function PoolsEditor({
  cat,
  choices,
  onChange
}: {
  cat: TournamentCategory;
  choices: Choice[];
  onChange: (c: TournamentCategory) => void;
}) {
  const label = categoryLabel(cat);
  const pools = poolsOf(cat);
  const many = pools.length > 1;
  const entries = pools.flatMap((p) => p.entries);
  const n = entries.length;
  const matches = pools.reduce((sum, p) => sum + rrMatches(p.entries.length), 0);

  // Reuse existing pool ids so fixture links survive edits.
  const setPools = (next: TournamentPool[]) => onChange({ ...cat, pools: [...next, ...cat.pools.filter((p) => p.listOnly)] });
  const setPoolEntries = (poolId: string, next: TournamentEntry[]) =>
    setPools(pools.map((p) => (p.id === poolId ? { ...p, entries: next } : p)));
  const moveEntry = (entry: TournamentEntry, toPoolId: string) =>
    setPools(
      pools.map((p) =>
        p.id === toPoolId
          ? { ...p, entries: [...p.entries.filter((e) => e.id !== entry.id), entry] }
          : { ...p, entries: p.entries.filter((e) => e.id !== entry.id) }
      )
    );

  const options = finishOptions(pools.length);
  const start = resolvedKnockoutStart(cat);
  const current =
    options.find((o) => o.start === start && o.qualifiers === cat.qualifiersPerPool) ??
    options.find((o) => o.start === start) ??
    options[0];
  const smallestPool = Math.min(...pools.map((p) => p.entries.length));
  // Players already in this category (any pool) aren't offered again.
  const freeChoices = choices.filter((c) => !entries.some((e) => e.players.some((pl) => normalizeName(pl) === normalizeName(c.name))));

  return (
    <Panel
      title={label}
      subtitle={`${many ? `${pools.length} pools, a round robin in each` : 'Round robin'} · ${countLabel(cat.format, n)}${
        matches ? ` · ${matches} match${matches === 1 ? '' : 'es'} before any knockout` : ''
      }`}
    >
      {cat.format === 'team' && n === 0 ? (
        <Notice tone="warn">
          Teams will be formed by chit draw. After the draw, add each team here with its name and players.
        </Notice>
      ) : null}

      {many && n >= 2 ? (
        <div className="flex flex-wrap items-center gap-2">
          <ConfirmBtn small onConfirm={() => onChange(redrawPools(cat))} confirmLabel={`Shuffle all ${n} into ${pools.length} pools?`}>
            <Shuffle className="size-3.5" aria-hidden /> Redraw pools
          </ConfirmBtn>
          <span className="text-[11px] text-slate-500">
            Random draw — every {NOUN[cat.format][0]} is shuffled and dealt evenly into the {pools.length} pools. You can still move
            anyone by hand afterwards.
          </span>
        </div>
      ) : null}

      <div className={many ? 'grid gap-4 lg:grid-cols-2' : ''}>
        {pools.map((pool) => (
          <div key={pool.id} className={many ? 'rounded-xl border border-slate-700 bg-slate-950/40 p-3 space-y-2' : 'space-y-2'}>
            {many ? (
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-black text-slate-100">{pool.name}</span>
                <span className="text-[11px] text-slate-400">
                  {countLabel(cat.format, pool.entries.length)}
                  {pool.entries.length >= 2 ? ` · ${rrMatches(pool.entries.length)} matches` : ''}
                </span>
              </p>
            ) : null}
            <ul className="space-y-1.5">
              {pool.entries.map((entry) => (
                <EntryRow
                  key={entry.id}
                  format={cat.format}
                  entry={entry}
                  pools={many ? pools.map((p) => ({ id: p.id, name: p.name })) : undefined}
                  poolId={pool.id}
                  onMove={(toPoolId) => moveEntry(entry, toPoolId)}
                  onSave={(next) => setPoolEntries(pool.id, pool.entries.map((e) => (e.id === entry.id ? next : e)))}
                  onRemove={() => setPoolEntries(pool.id, pool.entries.filter((e) => e.id !== entry.id))}
                />
              ))}
            </ul>
            <AddEntryForm
              format={cat.format}
              label={many ? `to ${pool.name}` : undefined}
              choices={freeChoices}
              onAdd={(entry) => setPoolEntries(pool.id, [...pool.entries, entry])}
            />
          </div>
        ))}
      </div>

      <label className="flex flex-wrap items-center gap-2 text-sm text-slate-300 border-t border-slate-800 pt-4">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          After the {many ? 'pools' : 'round robin'}
        </span>
        <select
          value={current.key}
          onChange={(e) => {
            const o = options.find((x) => x.key === e.target.value) ?? options[0];
            onChange({ ...cat, qualifiersPerPool: o.qualifiers, knockoutStart: o.start });
          }}
          className={`${inputCls} sm:w-auto`}
        >
          {options.map((o) => (
            <option key={o.key} value={o.key} disabled={o.start !== 'none' && n > 0 && smallestPool > 0 && smallestPool < o.qualifiers}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </Panel>
  );
}

function EntryRow({
  format,
  entry,
  pools,
  poolId,
  onMove,
  onSave,
  onRemove
}: {
  format: TournamentFormat;
  entry: TournamentEntry;
  /** Set when the category has several pools: offers "move to another pool". */
  pools?: Array<{ id: string; name: string }>;
  poolId?: string;
  onMove?: (toPoolId: string) => void;
  onSave: (e: TournamentEntry) => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(format === 'team' && entry.players.length === 0);
  if (editing) {
    return (
      <li>
        <EntryForm
          format={format}
          initial={entry}
          submitLabel="Save"
          onSubmit={(next) => {
            onSave({ ...next, id: entry.id });
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }
  const { min, max } = ENTRY_SIZE.team;
  const teamShort = format === 'team' && (entry.players.length < min || entry.players.length > max);
  return (
    <li className="group flex items-start gap-2 rounded-lg bg-slate-800/60 px-2.5 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-100 truncate">{entry.name}</p>
        {format === 'team' ? (
          <p className={`text-[11px] truncate ${teamShort ? 'text-amber-400' : 'text-slate-400'}`}>
            {entry.players.length > 0 ? entry.players.join(', ') : 'No players yet'}
            {teamShort ? ` · ${entry.players.length}/${min}-${max}` : ''}
          </p>
        ) : null}
      </div>
      {pools && onMove ? (
        <select
          value={poolId}
          onChange={(e) => onMove(e.target.value)}
          className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-300"
          aria-label={`Move ${entry.name} to another pool`}
          title="Move to another pool"
        >
          {pools.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      ) : null}
      <button type="button" onClick={() => setEditing(true)} className="text-slate-400 hover:text-white p-1" aria-label={`Edit ${entry.name}`}>
        <Pencil className="size-3.5" />
      </button>
      <button type="button" onClick={onRemove} className="text-slate-500 hover:text-red-300 p-1" aria-label={`Remove ${entry.name}`}>
        <X className="size-3.5" />
      </button>
    </li>
  );
}

function AddEntryForm({
  format,
  label,
  choices,
  onAdd
}: {
  format: TournamentFormat;
  /** e.g. "to Pool A". */
  label?: string;
  choices: Choice[];
  onAdd: (e: TournamentEntry) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-lg border border-dashed border-slate-700 py-1.5 text-xs font-bold text-slate-400 hover:text-lime-300 hover:border-lime-400/50"
      >
        + Add {format === 'team' ? 'team' : format === 'doubles' ? 'pair' : 'player'}
        {label ? ` ${label}` : ''}
      </button>
    );
  }
  return (
    <EntryForm
      format={format}
      choices={choices}
      submitLabel="Add"
      keepOpen
      onSubmit={(e) => onAdd(e)}
      onCancel={() => setOpen(false)}
    />
  );
}

/** Player inputs sized to the format: 1 (singles), 2 (doubles), team name + up to 6 players. */
function EntryForm({
  format,
  choices = [],
  initial,
  submitLabel,
  keepOpen,
  onSubmit,
  onCancel
}: {
  format: TournamentFormat;
  /** Singles: registered players to pick from (a typed name still works). */
  choices?: Choice[];
  initial?: TournamentEntry;
  submitLabel: string;
  keepOpen?: boolean;
  onSubmit: (e: TournamentEntry) => void;
  onCancel: () => void;
}) {
  const slots = format === 'team' ? Math.max(ENTRY_SIZE.team.max, initial?.players.length ?? 0) : ENTRY_SIZE[format].max;
  const blank = () => Array.from({ length: slots }, (_, i) => initial?.players[i] ?? '');
  const [players, setPlayers] = useState<string[]>(blank);
  const [teamName, setTeamName] = useState(initial?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const pickList = format === 'singles' && choices.length > 0;
  const [typing, setTyping] = useState(!pickList);

  const submit = (picked?: string) => {
    try {
      const entry = buildEntry(format, picked ? [picked] : players, teamName);
      onSubmit(entry);
      setError(null);
      if (keepOpen) {
        setPlayers(Array.from({ length: slots }, () => ''));
        setTeamName('');
        setTyping(!pickList);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid entry');
    }
  };

  return (
    <div
      className="rounded-lg border border-lime-400/40 bg-slate-900 p-2.5 space-y-2"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (typing || !pickList)) submit();
        if (e.key === 'Escape') onCancel();
      }}
    >
      {format === 'team' ? (
        <input
          autoFocus
          value={teamName}
          onChange={(e) => setTeamName(e.target.value)}
          placeholder="Team name"
          maxLength={60}
          className={inputCls}
        />
      ) : null}
      {pickList && !typing ? (
        <select
          autoFocus
          value=""
          onChange={(e) => {
            if (e.target.value === '\u0000other') setTyping(true);
            else if (e.target.value) submit(e.target.value);
          }}
          className={inputCls}
          aria-label="Registered singles player"
        >
          <option value="">Pick a registered singles player…</option>
          {choices.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
              {c.note ? ` — ${c.note}` : ''}
            </option>
          ))}
          <option value={'\u0000other'}>Someone else (type a name)…</option>
        </select>
      ) : (
      <div className={`grid gap-2 ${format === 'singles' ? '' : 'grid-cols-2'}`}>
        {players.map((p, i) => (
          <input
            key={i}
            autoFocus={format !== 'team' && i === 0}
            value={p}
            onChange={(e) => setPlayers(players.map((x, j) => (j === i ? e.target.value : x)))}
            placeholder={format === 'team' ? `Player ${i + 1}${i >= ENTRY_SIZE.team.min ? ' (optional)' : ''}` : `Player ${i + 1}`}
            maxLength={60}
            className={inputCls}
          />
        ))}
      </div>
      )}
      {format === 'team' && players.length < TEAM_HARD_MAX ? (
        <button
          type="button"
          onClick={() => setPlayers([...players, ''])}
          className="text-[11px] font-bold text-slate-400 hover:text-lime-300"
        >
          + another player
        </button>
      ) : null}
      {error ? <p className="text-[11px] text-amber-300">{error}</p> : null}
      <div className="flex gap-2">
        {pickList && !typing ? null : (
          <Btn tone="primary" small onClick={() => submit()}>
            {submitLabel}
          </Btn>
        )}
        <Btn small onClick={onCancel}>
          {keepOpen ? 'Done' : 'Cancel'}
        </Btn>
      </div>
    </div>
  );
}
