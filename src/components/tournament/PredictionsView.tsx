import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Crown, Home, Lock, Sparkles, Target } from 'lucide-react';
import { VILLA_MAX, VILLA_MIN, normalizeVilla, type PredictionCategory, type PredictionSport } from '../../data/predictions';
import { usePredictions } from '../../hooks/usePredictions';

const VILLA_KEY = 'npl:predictions:villa';
const votedKey = (sport: string) => `npl:predictions:voted:${sport}`;

/**
 * { ["categoryId:villa"]: { villa, pick } } — predictions made from this device, so it can show "Your pick"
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
 * category — and everyone sees the live prediction meter. Villa numbers go to
 * the server only; this page shows counts.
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
        <Target className="size-8 mx-auto text-emerald-600" aria-hidden />
        <p className="portal-display text-3xl text-ink tracking-wide">Predictions coming soon</p>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Once the players and teams are announced, each villa can predict the winner of every category here.
        </p>
      </div>
    );
  }

  const villaNo = normalizeVilla(villa);
  const onPredicted = (categoryId: string, villaNo: string, pick: string) => {
    const next = {
      ...voted,
      [`${categoryId}:${villaNo}`]: { villa: villaNo, pick }
    };
    setVoted(next);
    save(votedKey(sport), next);
  };

  return (
    <div className="space-y-4">
      {heading ? (
        <div className="flex items-center gap-2">
          <Target className="size-5 text-emerald-600" aria-hidden />
          <h2 className="portal-display text-3xl text-ink tracking-wide leading-none">Predict the champions</h2>
        </div>
      ) : null}
      {anyOpen ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5 space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-black text-ink">Who will win? Make your villa's prediction.</p>
            <p className="text-xs text-slate-600">
              One prediction per villa number in each category. Predictions can't be changed — if someone predicted for your villa by
              mistake, tell an organiser.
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
            onPredicted={onPredicted}
          />
        ))}
      </div>
    </div>
  );
}

/** One colour per player/pair (by draw order), shared by the meter segment, the dot and the row bar. */
const SWATCHES = [
  { seg: 'bg-emerald-500', soft: 'bg-emerald-100', text: 'text-emerald-700' },
  { seg: 'bg-sky-500', soft: 'bg-sky-100', text: 'text-sky-700' },
  { seg: 'bg-amber-400', soft: 'bg-amber-100', text: 'text-amber-700' },
  { seg: 'bg-rose-500', soft: 'bg-rose-100', text: 'text-rose-700' },
  { seg: 'bg-violet-500', soft: 'bg-violet-100', text: 'text-violet-700' },
  { seg: 'bg-teal-400', soft: 'bg-teal-100', text: 'text-teal-700' },
  { seg: 'bg-orange-500', soft: 'bg-orange-100', text: 'text-orange-700' },
  { seg: 'bg-fuchsia-500', soft: 'bg-fuchsia-100', text: 'text-fuchsia-700' }
] as const;

function CategoryMeter({
  sport,
  category,
  counts,
  isOpen,
  villa,
  mine,
  onPredicted
}: {
  sport: PredictionSport;
  category: PredictionCategory;
  counts: Record<string, number>;
  isOpen: boolean;
  villa: string;
  mine?: { villa: string; pick: string };
  onPredicted: (categoryId: string, villa: string, pick: string) => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...Object.values(counts));
  const swatch = new Map(category.candidates.map((c, i) => [c.id, SWATCHES[i % SWATCHES.length]]));
  const rows = [...category.candidates].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
  const leaders = rows.filter((c) => top > 0 && (counts[c.id] ?? 0) === top);
  const canPredict = isOpen && !mine;
  const villaNo = normalizeVilla(villa);
  const pctOf = (id: string) => (total ? Math.round(((counts[id] ?? 0) / total) * 100) : 0);

  // A new prediction landed (from anyone): flash the meter and float a "+1".
  const prevTotal = useRef(total);
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (total > prevTotal.current) setFlash((f) => f + 1);
    prevTotal.current = total;
  }, [total]);

  const submit = async () => {
    if (!pick) return;
    if (!villaNo) {
      setError(
        villa.trim() ? `Villa numbers are ${VILLA_MIN} to ${VILLA_MAX} — check the number above.` : 'Enter your villa number above first.'
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/predictions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sport,
          categoryId: category.id,
          villa: villaNo,
          pick
        })
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        villa?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Prediction failed — please try again.');
        return;
      }
      onPredicted(category.id, data.villa ?? villaNo, pick);
      setPick(null);
    } catch {
      setError('Prediction failed — check your connection.');
    } finally {
      setBusy(false);
    }
  };

  // Two contenders → a tug-of-war; more → a stacked share bar. Segments keep draw order so colours don't jump.
  const duel = category.candidates.length === 2 ? category.candidates : null;
  const segments = category.candidates.filter((c) => (counts[c.id] ?? 0) > 0);

  return (
    <section className="rounded-2xl border border-line bg-white p-4 sm:p-5 shadow-sm space-y-3">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-ink">{category.label}</h3>
          <p className="relative text-xs text-slate-500 tabular-nums">
            {total} {total === 1 ? 'villa has' : 'villas have'} predicted
            {flash ? (
              <span key={flash} className="npl-plus-one absolute left-full ml-2 whitespace-nowrap font-black text-emerald-600">
                +1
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

      {/* The prediction meter */}
      <div className="rounded-xl bg-slate-50 p-3 space-y-2" aria-live="polite">
        <div className="flex items-center justify-between gap-2 text-xs">
          {total === 0 ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-500">
              <Sparkles className="size-3.5 text-amber-500" aria-hidden /> No predictions yet — be the first!
            </span>
          ) : leaders.length > 1 ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <Sparkles className="size-3.5 text-amber-500" aria-hidden /> Neck and neck at {pctOf(leaders[0].id)}% each
            </span>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-1.5 font-bold text-slate-700">
              <Crown className="size-3.5 shrink-0 text-amber-500" aria-hidden />
              <span className="truncate">
                Crowd favourite: <span className={swatch.get(leaders[0].id)?.text}>{leaders[0].name}</span>
              </span>
            </span>
          )}
          {total > 0 && leaders.length === 1 ? (
            <span className="shrink-0 text-lg font-black leading-none tabular-nums text-ink">{pctOf(leaders[0].id)}%</span>
          ) : null}
        </div>

        <div className="relative">
          {flash ? <span key={flash} className="npl-meter-flash pointer-events-none absolute inset-0 rounded-full" aria-hidden /> : null}
          <div
            className="relative flex h-4 w-full overflow-hidden rounded-full bg-slate-200"
            role="img"
            aria-label={total ? rows.map((c) => `${c.name} ${pctOf(c.id)}%`).join(', ') : 'No predictions yet'}
          >
            {segments.map((c) => (
              <span
                key={c.id}
                className={`h-full transition-[width] duration-700 ease-out ${swatch.get(c.id)?.seg} ${
                  leaders.length === 1 && leaders[0].id === c.id ? '' : 'opacity-80'
                }`}
                style={{ width: `${((counts[c.id] ?? 0) / total) * 100}%` }}
              />
            ))}
            {duel ? <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/90" aria-hidden /> : null}
          </div>
        </div>

        {duel ? (
          <div className="flex items-start justify-between gap-3 text-xs font-bold">
            {duel.map((c, i) => (
              <span key={c.id} className={`min-w-0 truncate ${swatch.get(c.id)?.text} ${i === 1 ? 'text-right' : ''}`}>
                {i === 0 ? `${pctOf(c.id)}% · ${c.name}` : `${c.name} · ${pctOf(c.id)}%`}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <ul
        className="space-y-1.5"
        role={canPredict ? 'radiogroup' : undefined}
        aria-label={canPredict ? `Pick the ${category.label} winner` : undefined}
      >
        {rows.map((c) => {
          const n = counts[c.id] ?? 0;
          const pct = pctOf(c.id);
          const sw = swatch.get(c.id) ?? SWATCHES[0];
          const leading = n > 0 && n === top;
          const selected = pick === c.id;
          const isMine = mine?.pick === c.id;
          const inner = (
            <>
              <span
                className={`absolute inset-y-0 left-0 rounded-xl transition-[width] duration-700 ease-out ${sw.soft}`}
                style={{ width: `${pct}%` }}
                aria-hidden
              />
              <span className="relative flex items-center justify-between gap-3 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink">
                  <span className={`size-2.5 shrink-0 rounded-full ${sw.seg}`} aria-hidden />
                  {isMine ? <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-label="Your pick" /> : null}
                  <span className="truncate">{c.name}</span>
                  {leading && leaders.length === 1 ? <Crown className="size-3.5 shrink-0 text-amber-500" aria-label="Leading" /> : null}
                </span>
                <span className="shrink-0 text-xs font-bold tabular-nums text-slate-600">
                  {pct}% <span className="font-normal text-slate-400">({n})</span>
                </span>
              </span>
            </>
          );
          return (
            <li key={c.id}>
              {canPredict ? (
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPick(c.id)}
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
        <p className="text-xs font-semibold text-emerald-700">
          Villa {mine.villa} predicted {category.candidates.find((c) => c.id === mine.pick)?.name ?? 'a winner'}.
        </p>
      ) : canPredict ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={submit}
            disabled={!pick || busy}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-black uppercase tracking-wide text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
          >
            <Target className="size-3.5" aria-hidden />
            {busy ? 'Predicting…' : villaNo ? `Predict as villa ${villaNo}` : 'Predict'}
          </button>
          {!pick ? <span className="text-xs text-slate-500">Tap a name to pick your winner.</span> : null}
        </div>
      ) : null}
      {error ? <p className="text-xs font-semibold text-rose-600">{error}</p> : null}
    </section>
  );
}
