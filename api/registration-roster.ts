import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSession } from './_lib/session.js';
import { getAdminDb } from './_lib/db.js';
import {
  isRegistrationKey,
  normalizeName,
  registrationCategories,
  registrationsPath,
  type RosterPlayer
} from '../src/data/registration.js';
import { playerInfoFromCsv } from '../server/registrationCsv.js';

/**
 * GET /api/registration-roster?sport=tennis → { players: RosterPlayer[] }
 *
 * Everyone registered, with singles / doubles from their registration and
 * Category (Men / Women / Kid) and Level (A / B) looked up by name in the
 * organisers' CSV. For picking players in Teams & Draw. Admins only.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!(await getAdminSession(req))) {
    res.status(401).json({ error: 'Admins only.' });
    return;
  }
  const sport = isRegistrationKey(req.query.sport) ? req.query.sport : null;
  if (!sport) {
    res.status(400).json({ error: 'Unknown sport.' });
    return;
  }
  const raw = ((await getAdminDb().ref(registrationsPath(sport)).get()).val() ?? {}) as Record<string, unknown>;
  const info = playerInfoFromCsv(sport);
  const seen = new Set<string>();
  const players: RosterPlayer[] = [];
  for (const v of Object.values(raw)) {
    if (!v || typeof v !== 'object') continue;
    const row = v as { name?: unknown; categories?: unknown; category?: unknown };
    const name = typeof row.name === 'string' ? row.name.trim().replace(/\s+/g, ' ') : '';
    const key = normalizeName(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const cats = registrationCategories(row);
    const csv = info.get(key);
    players.push({
      name,
      group: csv?.group ?? (cats.some((c) => c.startsWith('kids')) ? 'kids' : null),
      level: csv?.level ?? '',
      singles: cats.some((c) => c.endsWith('singles')),
      doubles: cats.some((c) => c.endsWith('doubles'))
    });
  }
  players.sort((a, b) => a.name.localeCompare(b.name));
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ players });
}
