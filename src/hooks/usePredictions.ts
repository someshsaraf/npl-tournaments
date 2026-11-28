import { useEffect, useState } from 'react';
import { onValue, ref } from '../lib/realtime';
import { db } from '../db';
import {
  ballotCategories,
  predictionBallotPath,
  predictionTalliesPath,
  predictionsOpenPath,
  type PredictionCategory,
  type PredictionSport
} from '../data/predictions';

export interface PredictionState {
  /** { [categoryId]: { [entryId]: count } } */
  tallies: Record<string, Record<string, number>>;
  /** Category ids open for voting. */
  open: Set<string>;
  /** What residents vote on (categories and their players/teams). */
  ballot: PredictionCategory[];
}

function asCounts(raw: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [cat, counts] of Object.entries(raw as Record<string, unknown>)) {
    if (!counts || typeof counts !== 'object') continue;
    out[cat] = {};
    for (const [entry, n] of Object.entries(counts as Record<string, unknown>)) {
      if (typeof n === 'number' && n > 0) out[cat][entry] = n;
    }
  }
  return out;
}

/** Live vote counts, which categories are open and the ballot — community-readable, no villas. Null sport → nothing. */

/** Categories residents can see on the ballot: open for voting, or closed with votes to show. */
export function shownBallot(state: PredictionState) {
  return state.ballot.filter((c) => state.open.has(c.id) || state.tallies[c.id]);
}

export function usePredictions(sport: PredictionSport | null): PredictionState {
  const [tallies, setTallies] = useState<PredictionState['tallies']>({});
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [ballot, setBallot] = useState<PredictionCategory[]>([]);
  useEffect(() => {
    if (!sport) return;
    const u1 = onValue(ref(db, predictionTalliesPath(sport)), (snap) => setTallies(asCounts(snap.val())));
    const u2 = onValue(ref(db, predictionsOpenPath(sport)), (snap) => {
      const raw = snap.val();
      setOpen(
        new Set(raw && typeof raw === 'object' ? Object.keys(raw).filter((k) => (raw as Record<string, unknown>)[k] === true) : [])
      );
    });
    const u3 = onValue(ref(db, predictionBallotPath(sport)), (snap) => setBallot(ballotCategories(snap.val())));
    return () => {
      u1();
      u2();
      u3();
    };
  }, [sport]);
  return { tallies, open, ballot };
}
