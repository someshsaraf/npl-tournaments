import { useState } from 'react';
import { CheckCircle2, Crown, Home, Lock, Sparkles } from 'lucide-react';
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
 * category. Everyone sees only the leading prediction and its count;
 * the full list of players/pairs shows while picking. Villa numbers go to
 * the server only.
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

  const villaNo = normalizeVilla(villa);
  const onVoted = (categoryId: string, villaNo: string, pick: string) => {
    const next = { ...voted, [`${categoryId}:${villaNo}`]: { villa: villaNo, pick } };
    setVoted(next);
    save(votedKey(sport), next);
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
            mine={villaNo ? (voted[`${c.id}:${villaNo}`] ?? (voted[c.id]?.villa === villaNo ? voted[c.id] : undefined)) : undefined}
            onVoted={onVoted}
          />
        ))}
      </div>
    </div>
  );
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
  const top = Math.max(0, ...Object.values(counts));
  // Only the leading prediction is shown (all of them when tied).
  const leaders = top > 0 ? category.candidates.filter((c) => (counts[c.id] ?? 0) === top) : [];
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

  return (
    <section className="rounded-2xl border border-line bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-ink">{category.label}</h3>
          <p className="text-xs text-slate-500 tabular-nums">
            {total} {total === 1 ? 'prediction' : 'predictions'} so far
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

      {/* The meter: just the top prediction and how many villas made it. */}
      <div className="rounded-xl bg-gradient-to-r from-amber-50 to-yellow-50 border border-amber-200 px-3.5 py-3">
        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-amber-700">
          {isOpen ? 'Top prediction' : 'Residents predicted'}
        </p>
        {leaders.length ? (
          <div className="mt-1 flex items-end justify-between gap-3">
            <p className="min-w-0 text-lg font-black leading-tight text-ink">
              <Crown className="inline size-4 mr-1.5 -mt-1 text-amber-500" aria-hidden />
              {leaders.map((c) => c.name).join(' · ')}
              {leaders.length > 1 ? <span className="ml-1.5 text-xs font-bold text-amber-700">(tied)</span> : null}
            </p>
            <p className="shrink-0 text-right leading-none">
              <span className="portal-display text-3xl text-amber-600 tabular-nums">{top}</span>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {top === 1 ? 'prediction' : 'predictions'}
              </span>
            </p>
          </div>
        ) : (
          <p className="mt-1 text-sm text-slate-500">No predictions yet — be the first.</p>
        )}
      </div>

      {canVote ? (
        <ul className="space-y-1.5" role="radiogroup" aria-label={`Pick the ${category.label} winner`}>
          {category.candidates.map((c) => {
            const selected = pick === c.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPick(c.id)}
                  className={`w-full rounded-xl border px-3 py-2 text-left text-sm font-bold text-ink transition-colors ${
                    selected ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-300' : 'border-line hover:border-emerald-300'
                  }`}
                >
                  {c.name}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {mine ? (
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="size-3.5" aria-hidden />
          Villa {mine.villa} predicted {category.candidates.find((c) => c.id === mine.pick)?.name ?? 'a winner'}.
        </p>
      ) : canVote ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={submit}
            disabled={!pick || busy}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-black uppercase tracking-wide text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
          >
            <Sparkles className="size-3.5" aria-hidden />
            {busy ? 'Saving…' : villaNo ? `Predict as villa ${villaNo}` : 'Predict'}
          </button>
          {!pick ? <span className="text-xs text-slate-500">Tap a name to pick your winner.</span> : null}
        </div>
      ) : null}
      {error ? <p className="text-xs font-semibold text-rose-600">{error}</p> : null}
    </section>
  );
}
