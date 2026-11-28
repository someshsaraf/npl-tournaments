/**
 * Winner predictions: each villa picks who it thinks will win a category.
 * Shared by the browser and the server — no imports, so the server can use
 * it as-is.
 *
 * Data (see server/rules.ts):
 *   predictions/{sport}/{categoryId}/{villa}   { pick: entryId, at }  admins only
 *                                              (villa → pick; residents vote via
 *                                              POST /api/predictions)
 *   predictionTallies/{sport}/{categoryId}     { [entryId]: count }   everyone
 *                                              (kept in step by the server)
 *   predictionsOpen/{sport}/{categoryId}       true while voting is open (admins)
 *   predictionBallot/{sport}/{categoryId}      { label, order, candidates: [{ id, name }] }
 *                                              what residents vote on: a copy of the
 *                                              draw's players/teams, taken when an admin
 *                                              opens voting — so voting doesn't need the
 *                                              schedule published (admins write, everyone reads)
 *
 * One vote per villa per category; a vote can't be changed — an admin
 * deletes a wrong one and the villa votes again. Villa numbers are typed
 * in on trust (everyone shares one access code), so they stay admin-only.
 */

export type PredictionSport = 'badminton' | 'tennis';

export function isPredictionSport(v: unknown): v is PredictionSport {
  return v === 'badminton' || v === 'tennis';
}

export const PREDICTIONS_TOP = 'predictions';
export const PREDICTION_TALLIES_TOP = 'predictionTallies';
export const PREDICTIONS_OPEN_TOP = 'predictionsOpen';
export const PREDICTION_BALLOT_TOP = 'predictionBallot';

export const predictionsPath = (sport: PredictionSport) => `${PREDICTIONS_TOP}/${sport}`;
export const predictionTalliesPath = (sport: PredictionSport) => `${PREDICTION_TALLIES_TOP}/${sport}`;
export const predictionsOpenPath = (sport: PredictionSport) => `${PREDICTIONS_OPEN_TOP}/${sport}`;
export const predictionBallotPath = (sport: PredictionSport) => `${PREDICTION_BALLOT_TOP}/${sport}`;

/** Villa numbers in the community: 3 to 149. */
export const VILLA_MIN = 3;
export const VILLA_MAX = 149;

/**
 * " 042 " → "42". A whole number from VILLA_MIN to VILLA_MAX; anything else
 * (letters, 0–2, 150+) → null.
 */
export function normalizeVilla(raw: unknown): string | null {
  const v = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!/^\d{1,4}$/.test(v)) return null;
  const n = Number(v);
  return n >= VILLA_MIN && n <= VILLA_MAX ? String(n) : null;
}

export interface PredictionCandidate {
  id: string;
  name: string;
}

export interface PredictionCategory {
  id: string;
  label: string;
  candidates: PredictionCandidate[];
}

function list(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  return v && typeof v === 'object' ? Object.values(v) : [];
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

const FORMAT: Record<string, string> = { singles: 'Singles', doubles: 'Doubles', team: 'Team Championship' };
const DIVISION: Record<string, string> = { kids: 'Kids', adults: 'Adults', women: 'Women' };

/**
 * Categories with announced players/teams, from a tournament (the admin's
 * draft when opening voting; raw data-store value, so the server can read it
 * too). A category needs at least two entries to be votable.
 */
export function predictionCategories(published: unknown): PredictionCategory[] {
  if (!published || typeof published !== 'object') return [];
  const out: PredictionCategory[] = [];
  for (const c of list((published as Record<string, unknown>).categories)) {
    if (!c || typeof c !== 'object') continue;
    const cat = c as Record<string, unknown>;
    const id = str(cat.id);
    if (!id) continue;
    const format = str(cat.format);
    const division = str(cat.division);
    const label =
      str(cat.name) || (format === 'team' || !division ? FORMAT[format] ?? 'Category' : `${DIVISION[division] ?? division} ${FORMAT[format] ?? format}`);
    const seen = new Set<string>();
    const candidates: PredictionCandidate[] = [];
    for (const p of list(cat.pools)) {
      for (const e of list((p as Record<string, unknown> | null)?.entries)) {
        const entry = (e ?? {}) as Record<string, unknown>;
        const eid = str(entry.id);
        const name = str(entry.name);
        if (!eid || !name || seen.has(eid)) continue;
        seen.add(eid);
        candidates.push({ id: eid, name });
      }
    }
    if (candidates.length >= 2) out.push({ id, label, candidates });
  }
  return out;
}

/** predictions/{sport} → { [categoryId]: { [entryId]: count } } (numbers only). */
export function predictionTallies(rawVotes: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (!rawVotes || typeof rawVotes !== 'object') return out;
  for (const [catId, villas] of Object.entries(rawVotes as Record<string, unknown>)) {
    if (!villas || typeof villas !== 'object') continue;
    const counts: Record<string, number> = {};
    for (const v of Object.values(villas as Record<string, unknown>)) {
      const pick = v && typeof v === 'object' ? str((v as Record<string, unknown>).pick) : '';
      if (pick) counts[pick] = (counts[pick] ?? 0) + 1;
    }
    if (Object.keys(counts).length) out[catId] = counts;
  }
  return out;
}

/** Vote rows for the admin list: villa → pick per category, newest first. */
export interface PredictionVote {
  categoryId: string;
  villa: string;
  pick: string;
  at: string;
}

export function predictionVotes(rawVotes: unknown): PredictionVote[] {
  const out: PredictionVote[] = [];
  if (!rawVotes || typeof rawVotes !== 'object') return out;
  for (const [categoryId, villas] of Object.entries(rawVotes as Record<string, unknown>)) {
    if (!villas || typeof villas !== 'object') continue;
    for (const [villa, v] of Object.entries(villas as Record<string, unknown>)) {
      const r = (v ?? {}) as Record<string, unknown>;
      out.push({ categoryId, villa, pick: str(r.pick), at: str(r.at) });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** A ballot entry to store at predictionBallot/{sport}/{categoryId}. */
export function ballotValue(c: PredictionCategory, order: number): { label: string; order: number; candidates: PredictionCandidate[] } {
  return { label: c.label, order, candidates: c.candidates.map(({ id, name }) => ({ id, name })) };
}

/** predictionBallot/{sport} → the categories residents vote on, in draw order. */
export function ballotCategories(raw: unknown): PredictionCategory[] {
  if (!raw || typeof raw !== 'object') return [];
  const out: Array<PredictionCategory & { order: number }> = [];
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    const label = str(r.label);
    const candidates: PredictionCandidate[] = [];
    for (const c of list(r.candidates)) {
      const cr = (c ?? {}) as Record<string, unknown>;
      const cid = str(cr.id);
      const name = str(cr.name);
      if (cid && name) candidates.push({ id: cid, name });
    }
    if (label && candidates.length >= 2) out.push({ id, label, candidates, order: typeof r.order === 'number' ? r.order : 0 });
  }
  return out.sort((a, b) => a.order - b.order).map(({ id, label, candidates }) => ({ id, label, candidates }));
}

/** Same label and the same players/teams (in any order)? */
export function sameBallot(a: PredictionCategory, b: PredictionCategory): boolean {
  if (a.label !== b.label || a.candidates.length !== b.candidates.length) return false;
  const names = new Map(a.candidates.map((c) => [c.id, c.name]));
  return b.candidates.every((c) => names.get(c.id) === c.name);
}
