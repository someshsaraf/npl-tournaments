import { get, ref, remove } from '../lib/realtime';
import { db, liveMatchPath } from '../db';
import { resolveSport, type Sport } from './tournamentData';
import { completedMatchStorageKey } from '../utils/completedMatches';

/**
 * Delete a match's result so it can be played again. If that match is still
 * on court (its winner screen), the court is cleared too — otherwise an open
 * scorer or score desk would save the finished match again on reload and the
 * result would come back.
 */
export async function resetCompletedMatch(fixtureId: string, sport: Sport | string | undefined): Promise<void> {
  const id = fixtureId.trim();
  if (!id) throw new Error('Missing match id.');
  const livePath = liveMatchPath(resolveSport(sport));
  const live = (await get(ref(db, livePath))).val() as { currentMatchId?: unknown } | null;
  const onCourt = typeof live?.currentMatchId === 'string' && live.currentMatchId.trim() === id;
  await Promise.all([
    remove(ref(db, `completedMatches/${completedMatchStorageKey(id)}`)),
    onCourt ? remove(ref(db, livePath)) : Promise.resolve()
  ]);
}
