import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAccessSession, getAdminSession } from './_lib/session.js';
import { getAdminDb } from './_lib/db.js';
import {
  VILLA_MAX,
  VILLA_MIN,
  ballotCategories,
  isPredictionSport,
  normalizeVilla,
  predictionBallotPath,
  predictionsOpenPath,
  predictionsPath
} from '../src/data/predictions.js';

/**
 * GET /api/predictions?sport=tennis&villa=76  → { villa, categories: [categoryId] }
 *
 * Which categories a villa has predicted in — never the pick — so a phone
 * that remembers predicting (e.g. after an admin removed it) can tell the
 * prediction is gone and let the villa predict again.
 *
 * POST /api/predictions  { sport, categoryId, villa, pick }
 *
 * A villa's predicted winner for one category. Needs the community (or
 * admin) code. Stored at predictions/{sport}/{categoryId}/{villa} — admins
 * only (server/rules.ts); residents see just the counts, which the server
 * keeps at predictionTallies/{sport} (server/predictionTallies.ts).
 *
 * - The category must be open for voting and `pick` one of its players or
 *   teams on the ballot (predictionBallot/{sport}, copied from the draw when
 *   an admin opens voting — the schedule doesn't need to be published).
 * - One vote per villa per category, and it can't be changed — an admin
 *   deletes a wrong vote so the villa can vote again.
 * - One phone may vote for several villas (e.g. helping a neighbour) — only
 *   the villa number is limited.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const [access, admin] = await Promise.all([getAccessSession(req), getAdminSession(req)]);
  if (!access && !admin) {
    res.status(401).json({ error: 'Enter the community access code first.' });
    return;
  }
  if (req.method === 'GET') {
    await handleVillaStatus(req, res);
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const sport = isPredictionSport(body.sport) ? body.sport : null;
  const categoryId = typeof body.categoryId === 'string' ? body.categoryId : '';
  const pick = typeof body.pick === 'string' ? body.pick : '';
  const villa = normalizeVilla(body.villa);
  if (!sport) {
    res.status(400).json({ error: 'Unknown sport.' });
    return;
  }
  if (!villa) {
    res.status(400).json({ error: `Please enter a valid villa number (${VILLA_MIN} to ${VILLA_MAX}).` });
    return;
  }

  const db = getAdminDb();
  const ballot = (await db.ref(predictionBallotPath(sport)).get()).val();
  const category = ballotCategories(ballot).find((c) => c.id === categoryId);
  if (!category) {
    res.status(400).json({ error: 'This category is not open for predictions.' });
    return;
  }
  const open = (await db.ref(`${predictionsOpenPath(sport)}/${category.id}`).get()).val() === true;
  // Staff can add a prediction by hand (e.g. one a villa made that went missing) even when closed.
  if (!open && !admin) {
    res.status(403).json({ error: `Predictions for ${category.label} are closed.` });
    return;
  }
  const candidate = category.candidates.find((c) => c.id === pick);
  if (!candidate) {
    res.status(400).json({ error: 'Please pick one of the listed players or teams.' });
    return;
  }

  const catRef = db.ref(`${predictionsPath(sport)}/${category.id}`);
  let refusal: { status: number; error: string } | null = null;
  // Single-threaded store → the check and the write happen together.
  await catRef.transaction((current) => {
    const votes = (current && typeof current === 'object' && !Array.isArray(current) ? current : {}) as Record<
      string,
      unknown
    >;
    if (votes[villa]) {
      refusal = {
        status: 409,
        error: `Villa ${villa} has already made a prediction in ${category.label}. If that wasn't you, ask an organiser to remove it.`
      };
      return undefined;
    }
    return { ...votes, [villa]: { pick: candidate.id, at: new Date().toISOString() } };
  });
  if (refusal) {
    const { status, error } = refusal;
    res.status(status).json({ error });
    return;
  }
  res.status(200).json({ ok: true, villa, pick: candidate.name, category: category.label });
}

async function handleVillaStatus(req: ApiRequest, res: ApiResponse) {
  const sport = isPredictionSport(req.query.sport) ? req.query.sport : null;
  const villa = normalizeVilla(req.query.villa);
  if (!sport || !villa) {
    res.status(400).json({ error: 'Unknown sport or villa.' });
    return;
  }
  const all = ((await getAdminDb().ref(predictionsPath(sport)).get()).val() ?? {}) as Record<string, Record<string, unknown> | null>;
  const categories = Object.entries(all)
    .filter(([, villas]) => villas && typeof villas === 'object' && villas[villa])
    .map(([categoryId]) => categoryId);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ villa, categories });
}
