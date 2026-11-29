import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Crown, Home, Lock, Sparkles, Target } from 'lucide-react';
import {
  VILLA_MAX,
  VILLA_MIN,
  normalizeVilla,
  type PredictionCategory,
  type PredictionSport
} from '../../data/predictions';
import { usePredictions } from '../../hooks/usePredictions';

const VILLA_KEY = 'npl:predictions:villa';
const votedKey = (sport: string) => `npl:predictions:voted:${sport}`;

/**
 * { ["categoryId:villa"]: { villa, pick } } — votes cast from this device, so it can show "You voted"
 * for the villa entered. (Older entries are keyed by category id alone.)
 */
type Voted = Record<string, { villa: string; pick: string }>;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    /* private mode — fine */
  }
}

/**
 * Residents predict each category's winner — one prediction per villa per
 * category, and everyone sees the live meter: the crowd favourite, a
 * stacked bar of every player's share, and each player's % and count.
 * Villa numbers go to the server only.
 */
export function PredictionsView({ sport, heading }: { sport: PredictionSport; heading?: boolean }) {
  // The ballot is copied from the draw when predictions open — no published schedule needed.
  const { tallies, open, ballot: categories } = usePredictions(sport);
  const [villa, setVilla] = useState(() => {
    try {
      return localStorage.getItem(VILLA_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [voted, setVoted] = useState<Voted>(() => load(votedKey(sport), {}));

  const villaNo = normalizeVilla(villa);
  // What the server says this villa has predicted in — refreshed whenever the counts change.
  const countsKey = JSON.stringify(tallies);
  const serverVoted = useVillaStatus(sport, villaNo, countsKey);
  const shown = categories.filter((c) => open.has(c.id) || tallies[c.id]);
  const anyOpen = shown.some((c) => open.has(c.id));

  if (shown.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-paper-soft px-6 py-12 text-center space-y-2">
        <Sparkles className="size-8 mx-auto text-emerald-600" aria-hidden />
        <p className="portal-display text-3xl text-ink tracking-wide">Predictions coming soon</p>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Once the players and teams are announced, each villa can predict the winner of every category here.
        </p>
      </div>
    );
  }

  const onVoted = (categoryId: string, villaNo: string, pick: string) => {
    const next = { ...voted, [`${categoryId}:${villaNo}`]: { villa: villaNo, pick } };
    setVoted(next);
    save(votedKey(sport), next);
  };

  // This phone's memory of a prediction counts only if the server still has it (an admin
  // may have removed it); a prediction made from another phone shows without the name.
  const mineFor = (categoryId: string): { villa: string; pick: string } | undefined => {
    if (!villaNo) return undefined;
    const local = voted[`${categoryId}:${villaNo}`] ?? (voted[categoryId]?.villa === villaNo ? voted[categoryId] : undefined);
    if (serverVoted === null) return local;
    if (!serverVoted.has(categoryId)) return undefined;
    return local ?? { villa: villaNo, pick: '' };
  };

  return (
    <div className="space-y-4">
      {heading ? (
        <div className="flex items-center gap-2">
          <Sparkles className="size-5 text-emerald-600" aria-hidden />
          <h2 className="portal-display text-3xl text-ink tracking-wide leading-none">Predict the champions</h2>
        </div>
      ) : null}
      {anyOpen ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5 space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-black text-ink">Who will win? Make your villa's prediction.</p>
            <p className="text-xs text-slate-600">
              One prediction per villa number in each category. Predictions can't be changed — if someone predicted for your
              villa by mistake, tell an organiser.
            </p>
          </div>
          <label className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800">
              <Home className="size-3.5" aria-hidden /> Your villa no.
            </span>
            <input
              value={villa}
              onChange={(e) => {
                setVilla(e.target.value);
                save(VILLA_KEY, e.target.value);
              }}
              placeholder={`${VILLA_MIN}–${VILLA_MAX}`}
              inputMode="numeric"
              maxLength={12}
              autoComplete="off"
              className="w-32 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-bold text-ink focus:outline-none focus:ring-2 focus:ring-emerald-400"
            />
            {villa.trim() && !villaNo ? (
              <span className="text-xs font-semibold text-rose-600">
                Villa numbers are {VILLA_MIN} to {VILLA_MAX}.
              </span>
            ) : null}
          </label>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {shown.map((c) => (
          <CategoryMeter
            key={c.id}
            sport={sport}
            category={c}
            counts={tallies[c.id] ?? {}}
            isOpen={open.has(c.id)}
            villa={villa}
            // Only the villa entered counts: one phone can predict for several villas.
            mine={mineFor(c.id)}
            onVoted={onVoted}
          />
        ))}
      </div>
    </div>
  );
}

/** Category ids the server has a prediction for from `villa` (null until known / no villa). */
function useVillaStatus(sport: PredictionSport, villa: string | null, refreshKey: string): Set<string> | null {
  const [state, setState] = useState<{ villa: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!villa) return;
    let live = true;
    fetch(`/api/predictions?sport=${sport}&villa=${encodeURIComponent(villa)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ categories?: string[] }>) : null))
      .then((d) => {
        if (live && d && Array.isArray(d.categories)) setState({ villa, ids: new Set(d.categories) });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [sport, villa, refreshKey]);
  return villa && state?.villa === villa ? state.ids : null;
}

/** One colour per player/pair, in ballot order (bar segment, dot and row fill). */
const PALETTE = [
  { bar: 'bg-emerald-400', dot: 'bg-emerald-500', fill: 'bg-emerald-100', text: 'text-emerald-700' },
  { bar: 'bg-sky-400', dot: 'bg-sky-500', fill: 'bg-sky-100', text: 'text-sky-700' },
  { bar: 'bg-amber-400', dot: 'bg-amber-500', fill: 'bg-amber-100', text: 'text-amber-700' },
  { bar: 'bg-rose-400', dot: 'bg-rose-500', fill: 'bg-rose-100', text: 'text-rose-700' },
  { bar: 'bg-violet-400', dot: 'bg-violet-500', fill: 'bg-violet-100', text: 'text-violet-700' },
  { bar: 'bg-teal-400', dot: 'bg-teal-500', fill: 'bg-teal-100', text: 'text-teal-700' },
  { bar: 'bg-orange-400', dot: 'bg-orange-500', fill: 'bg-orange-100', text: 'text-orange-700' },
  { bar: 'bg-indigo-400', dot: 'bg-indigo-500', fill: 'bg-indigo-100', text: 'text-indigo-700' }
];
const colour = (i: number) => PALETTE[i % PALETTE.length];

/** "+N" for a few seconds whenever new predictions arrive. */
function useRecentGain(total: number): number {
  const prev = useRef(total);
  const [gain, setGain] = useState(0);
  useEffect(() => {
    const diff = total - prev.current;
    prev.current = total;
    if (diff <= 0) return;
    setGain((g) => g + diff);
    const t = window.setTimeout(() => setGain(0), 4000);
    return () => window.clearTimeout(t);
  }, [total]);
  return gain;
}

function CategoryMeter({
  sport,
  category,
  counts,
  isOpen,
  villa,
  mine,
  onVoted
}: {
  sport: PredictionSport;
  category: PredictionCategory;
  counts: Record<string, number>;
  isOpen: boolean;
  villa: string;
  mine?: { villa: string; pick: string };
  onVoted: (categoryId: string, villa: string, pick: string) => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const gain = useRecentGain(total);
  const top = Math.max(0, ...Object.values(counts));
  const players = category.candidates.map((c, i) => {
    const n = counts[c.id] ?? 0;
    return { ...c, n, pct: total ? Math.round((n / total) * 100) : 0, colour: colour(i), leader: n > 0 && n === top };
  });
  const leaders = players.filter((p) => p.leader);
  const rows = [...players].sort((a, b) => b.n - a.n);
  const canVote = isOpen && !mine;
  const villaNo = normalizeVilla(villa);

  const submit = async () => {
    if (!pick) return;
    if (!villaNo) {
      setError(villa.trim() ? `Villa numbers are ${VILLA_MIN} to ${VILLA_MAX} — check the number above.` : 'Enter your villa number above first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/predictions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sport, categoryId: category.id, villa: villaNo, pick })
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; villa?: string };
      if (!res.ok) {
        setError(data.error ?? 'Prediction failed — please try again.');
        return;
      }
      onVoted(category.id, data.villa ?? villaNo, pick);
      setPick(null);
    } catch {
      setError('Prediction failed — check your connection.');
    } finally {
      setBusy(false);
    }
  };

  const two = players.length === 2 && total > 0;

  return (
    <section className="rounded-2xl border border-line bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-black text-ink">{category.label}</h3>
          <p className="text-xs text-slate-500 tabular-nums">
            {total} {total === 1 ? 'villa has' : 'villas have'} predicted
            {gain > 0 ? (
              <span key={total} className="npl-badge-pop ml-2 inline-block font-black text-emerald-600">
                +{gain}
              </span>
            ) : null}
          </p>
        </div>
        {isOpen ? (
          <span className="shrink-0 rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">
            Predictions open
          </span>
        ) : (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-600">
            <Lock className="size-3" aria-hidden /> Closed
          </span>
        )}
      </header>

      {/* Crowd favourite + every player's share in one stacked bar. */}
      <div className="rounded-xl bg-slate-50 px-3 py-2.5 space-y-2">
        {leaders.length ? (
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 text-xs font-bold text-slate-600">
              <Crown className="inline size-3.5 mr-1 -mt-0.5 text-amber-500" aria-hidden />
              {leaders.length > 1 ? 'Tied favourites: ' : 'Crowd favourite: '}
              {leaders.map((p, i) => (
                <span key={p.id} className={`font-black ${p.colour.text}`}>
                  {i > 0 ? ' · ' : ''}
                  {p.name}
                </span>
              ))}
            </p>
            <span className="shrink-0 text-lg font-black tabular-nums text-ink">{leaders[0].pct}%</span>
          </div>
        ) : (
          <p className="text-xs font-bold text-slate-500">
            <Sparkles className="inline size-3.5 mr-1 -mt-0.5 text-amber-500" aria-hidden />
            No predictions yet — be the first!
          </p>
        )}
        <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-200" aria-hidden>
          {total > 0
            ? players.map((p) =>
                p.n > 0 ? (
                  <span key={p.id} className={`${p.colour.bar} h-full transition-[width] duration-700 border-r border-white last:border-r-0`} style={{ width: `${(p.n / total) * 100}%` }} />
                ) : null
              )
            : null}
        </div>
        {two ? (
          <div className="flex justify-between gap-2 text-[11px] font-bold">
            <span className={players[0].colour.text}>
              {players[0].pct}% · {players[0].name}
            </span>
            <span className={players[1].colour.text}>
              {players[1].name} · {players[1].pct}%
            </span>
          </div>
        ) : null}
      </div>

      <ul className="space-y-1.5" role={canVote ? 'radiogroup' : undefined} aria-label={canVote ? `Pick the ${category.label} winner` : undefined}>
        {rows.map((p) => {
          const selected = pick === p.id;
          const isMine = mine?.pick === p.id;
          const inner = (
            <>
              <span
                className={`absolute inset-y-0 left-0 rounded-xl ${p.colour.fill} transition-[width] duration-700`}
                style={{ width: `${p.pct}%` }}
                aria-hidden
              />
              <span className="relative flex items-center justify-between gap-3 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink">
                  <span className={`size-2 shrink-0 rounded-full ${p.colour.dot}`} aria-hidden />
                  <span className="truncate">{p.name}</span>
                  {p.leader ? <Crown className="size-3.5 shrink-0 text-amber-500" aria-label="Crowd favourite" /> : null}
                  {isMine ? <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-label="Your prediction" /> : null}
                </span>
                <span className="shrink-0 text-xs font-bold tabular-nums text-slate-600">
                  {p.pct}% <span className="font-normal text-slate-400">({p.n})</span>
                </span>
              </span>
            </>
          );
          return (
            <li key={p.id}>
              {canVote ? (
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPick(p.id)}
                  className={`relative w-full overflow-hidden rounded-xl border text-left transition-colors ${
                    selected ? 'border-emerald-500 ring-2 ring-emerald-300' : 'border-line hover:border-emerald-300'
                  }`}
                >
                  {inner}
                </button>
              ) : (
                <div className={`relative overflow-hidden rounded-xl border ${isMine ? 'border-emerald-400' : 'border-line'}`}>{inner}</div>
              )}
            </li>
          );
        })}
      </ul>

      {mine ? (
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="size-3.5" aria-hidden />
          {category.candidates.find((c) => c.id === mine.pick)
            ? `Villa ${mine.villa} predicted ${category.candidates.find((c) => c.id === mine.pick)?.name}.`
            : `Villa ${mine.villa} has already predicted in this category.`}
        </p>
      ) : canVote ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={submit}
            disabled={!pick || busy}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-black uppercase tracking-wide text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
          >
            <Target className="size-3.5" aria-hidden />
            {busy ? 'Saving…' : pick && villaNo ? `Predict as villa ${villaNo}` : 'Predict'}
          </button>
          {!pick ? <span className="text-xs text-slate-500">Tap a name to pick your winner.</span> : null}
        </div>
      ) : null}
      {error ? <p className="text-xs font-semibold text-rose-600">{error}</p> : null}
    </section>
  );
}
