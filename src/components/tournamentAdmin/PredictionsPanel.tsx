import { useEffect, useMemo, useState } from 'react';
import { db } from '../../db';
import { onValue, ref, remove, set, update } from '../../lib/realtime';
import {
  VILLA_MAX,
  VILLA_MIN,
  ballotValue,
  normalizeVilla,
  predictionBallotPath,
  predictionCategories,
  predictionVotes,
  predictionsOpenPath,
  predictionsPath,
  sameBallot,
  type PredictionCategory,
  type PredictionVote
} from '../../data/predictions';
import type { Tournament } from '../../data/tournament';
import type { Sport } from '../../data/tournamentData';
import { usePredictions } from '../../hooks/usePredictions';
import { Btn, ConfirmBtn, Notice, Panel, inputBaseCls } from './ui';

/**
 * Winner predictions for one sport: open/close voting per category, watch
 * the meter, and delete wrong votes (villa → pick is admin-only). Players and
 * teams come from the draft draw (Teams & Draw); opening a category copies
 * them to the ballot residents vote on, so the schedule needn't be published.
 */
export function PredictionsPanel({ sport, draft }: { sport: Sport; draft: Tournament }) {
  const categories = useMemo(() => predictionCategories(draft), [draft]);
  const { tallies, open, ballot } = usePredictions(sport);
  const [votes, setVotes] = useState<PredictionVote[]>([]);
  const onBallot = new Map(ballot.map((c) => [c.id, c]));
  // Everything with predictions or on the residents' ballot is listed — also categories no
  // longer in Teams & Draw (e.g. recreated after predictions opened), so no prediction is hidden.
  const draftIds = new Set(categories.map((c) => c.id));
  const listed: Array<PredictionCategory & { gone?: boolean }> = [
    ...categories,
    ...ballot.filter((c) => !draftIds.has(c.id)).map((c) => ({ ...c, gone: true }))
  ];
  for (const v of votes) {
    if (!listed.some((c) => c.id === v.categoryId)) listed.push({ id: v.categoryId, label: 'Removed category', candidates: [], gone: true });
  }
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onValue(ref(db, predictionsPath(sport)), (snap) => setVotes(predictionVotes(snap.val()))), [sport]);

  const fail = (err: unknown) => {
    console.error('Predictions update failed:', err);
    setError('Change failed — check your connection.');
  };
  // Opening (or refreshing) writes the category's current players/teams to the ballot first.
  const writeBallot = (cats: PredictionCategory[]) =>
    update(
      ref(db, predictionBallotPath(sport)),
      Object.fromEntries(cats.map((c) => [c.id, ballotValue(c, categories.findIndex((x) => x.id === c.id))]))
    );
  const setOpen = (c: PredictionCategory, on: boolean) =>
    (on ? writeBallot([c]) : Promise.resolve())
      .then(() => set(ref(db, `${predictionsOpenPath(sport)}/${c.id}`), on ? true : null))
      .catch(fail);
  const setAll = (on: boolean) =>
    (on ? writeBallot(categories) : Promise.resolve())
      .then(() =>
        update(
          ref(db, predictionsOpenPath(sport)),
          // Close everything listed; open only what's in Teams & Draw.
          Object.fromEntries((on ? categories : listed).map((c) => [c.id, on ? true : null]))
        )
      )
      .catch(fail);

  const needle = normalizeVilla(filter) ?? filter.trim().toUpperCase();

  return (
    <div className="space-y-6">
      <Panel
        title="Predictions"
        subtitle="Residents predict each category's winner — one prediction per villa number (3–149) in each category. Opening a category shows residents its players/pairs from Teams & Draw; nothing needs publishing. Residents see only the top prediction and its count. Predictions can't be changed by residents; delete one, a category's (Clear predictions) or all (Clear all predictions), and those villas can predict again. Villa numbers are only visible here."
        actions={
          listed.length ? (
            <>
              <Btn small onClick={() => setAll(true)}>
                Open all
              </Btn>
              <Btn small onClick={() => setAll(false)}>
                Close all
              </Btn>
              {votes.length > 0 ? (
                <ConfirmBtn
                  small
                  onConfirm={() => remove(ref(db, predictionsPath(sport))).catch(fail)}
                  confirmLabel={`Delete all ${votes.length} predictions?`}
                >
                  Clear all predictions
                </ConfirmBtn>
              ) : null}
            </>
          ) : undefined
        }
      >
        {categories.length === 0 ? (
          <Notice tone="warn">No category has two or more players/teams yet — add them on the Teams &amp; Draw tab.</Notice>
        ) : null}
        <label className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          Find villa
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="e.g. 42" className={`${inputBaseCls} w-32`} />
        </label>
        {error ? <Notice tone="error">{error}</Notice> : null}
      </Panel>

      {listed.map((c) => {
        const counts = tallies[c.id] ?? {};
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        const isOpen = open.has(c.id);
        const shown = onBallot.get(c.id);
        // Players changed on Teams & Draw since voting opened: residents still see the old list.
        const stale = isOpen && shown && !sameBallot(shown, c);
        const name = (id: string) =>
          c.candidates.find((x) => x.id === id)?.name ?? shown?.candidates.find((x) => x.id === id)?.name ?? '(no longer in draw)';
        const rows = votes.filter((v) => v.categoryId === c.id && (!needle || v.villa.includes(needle)));
        return (
          <Panel
            key={c.id}
            title={c.label}
            subtitle={`${total} prediction${total === 1 ? '' : 's'} · ${isOpen ? 'open' : 'closed'}`}
            actions={
              <>
                {c.gone && !isOpen ? null : (
                  <Btn small tone={isOpen ? 'neutral' : 'primary'} onClick={() => setOpen(c, !isOpen)}>
                    {isOpen ? 'Close predictions' : 'Open predictions'}
                  </Btn>
                )}
                {total > 0 ? (
                  <ConfirmBtn small onConfirm={() => remove(ref(db, `${predictionsPath(sport)}/${c.id}`)).catch(fail)} confirmLabel="Delete all predictions?">
                    Clear predictions
                  </ConfirmBtn>
                ) : null}
              </>
            }
          >
            {c.gone ? (
              <Notice tone="warn">
                Not in Teams &amp; Draw any more (removed or recreated after predictions opened). Its predictions are kept
                here so you can see, delete or clear them.
              </Notice>
            ) : null}
            {stale ? (
              <Notice tone="warn">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto">The players changed on Teams &amp; Draw since predictions opened — residents still see the old list.</span>
                  <Btn small tone="primary" onClick={() => writeBallot([c]).catch(fail)}>
                    Update residents' list
                  </Btn>
                </div>
              </Notice>
            ) : null}
            <ul className="space-y-1">
              {[...c.candidates]
                .sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0))
                .map((x) => {
                  const n = counts[x.id] ?? 0;
                  const pct = total ? Math.round((n / total) * 100) : 0;
                  return (
                    <li key={x.id} className="relative overflow-hidden rounded-lg bg-slate-800/60">
                      <span className="absolute inset-y-0 left-0 bg-lime-400/25" style={{ width: `${pct}%` }} aria-hidden />
                      <span className="relative flex justify-between gap-3 px-3 py-1.5 text-sm">
                        <span className="font-semibold text-slate-100">{x.name}</span>
                        <span className="tabular-nums text-slate-300">
                          {pct}% ({n})
                        </span>
                      </span>
                    </li>
                  );
                })}
            </ul>
            {shown ? <AddPrediction sport={sport} category={shown} /> : null}
            {rows.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                      <th className="py-1 pr-3">Villa</th>
                      <th className="py-1 pr-3">Pick</th>
                      <th className="py-1 pr-3">When</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((v) => (
                      <tr key={v.villa} className="border-t border-slate-800">
                        <td className="py-1.5 pr-3 font-bold text-slate-100">{v.villa}</td>
                        <td className="py-1.5 pr-3 text-slate-300">{name(v.pick)}</td>
                        <td className="py-1.5 pr-3 text-xs text-slate-500 whitespace-nowrap">
                          {v.at ? new Date(v.at).toLocaleString() : ''}
                        </td>
                        <td className="py-1.5 text-right">
                          <ConfirmBtn
                            small
                            onConfirm={() => remove(ref(db, `${predictionsPath(sport)}/${c.id}/${v.villa}`)).catch(fail)}
                            confirmLabel="Delete prediction?"
                          >
                            Delete
                          </ConfirmBtn>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : needle && total > 0 ? (
              <p className="text-xs text-slate-500">No prediction from villa {needle} here.</p>
            ) : null}
          </Panel>
        );
      })}
    </div>
  );
}

/**
 * Staff: record a villa's prediction by hand (e.g. one that went missing).
 * Goes through the same API as residents, so the one-per-villa rule and the
 * counts stay right; works while the category is closed too.
 */
function AddPrediction({ sport, category }: { sport: Sport; category: PredictionCategory }) {
  const [villa, setVilla] = useState('');
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const villaNo = normalizeVilla(villa);

  const add = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/predictions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sport, categoryId: category.id, villa: villaNo, pick })
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; pick?: string; villa?: string };
      if (!res.ok) {
        setMsg({ tone: 'error', text: data.error ?? 'Could not add the prediction.' });
        return;
      }
      setMsg({ tone: 'ok', text: `Added: villa ${data.villa ?? villaNo} → ${data.pick ?? ''}.` });
      setVilla('');
      setPick('');
    } catch {
      setMsg({ tone: 'error', text: 'Could not add the prediction — check your connection.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5 border-t border-slate-800 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Add a prediction</span>
        <input
          value={villa}
          onChange={(e) => setVilla(e.target.value)}
          placeholder={`Villa ${VILLA_MIN}–${VILLA_MAX}`}
          inputMode="numeric"
          className={`${inputBaseCls} w-28`}
          aria-label="Villa number"
        />
        <select value={pick} onChange={(e) => setPick(e.target.value)} className={`${inputBaseCls} w-52`} aria-label="Predicted winner">
          <option value="">Pick a player / pair…</option>
          {category.candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Btn small tone="primary" disabled={!villaNo || !pick || busy} onClick={() => void add()}>
          {busy ? 'Adding…' : 'Add'}
        </Btn>
      </div>
      {villa.trim() && !villaNo ? <p className="text-[11px] text-amber-300">Villa numbers are {VILLA_MIN} to {VILLA_MAX}.</p> : null}
      {msg ? <p className={`text-[11px] ${msg.tone === 'ok' ? 'text-emerald-300' : 'text-amber-300'}`}>{msg.text}</p> : null}
    </div>
  );
}
