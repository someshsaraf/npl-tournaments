import { ref, remove, set } from '../lib/realtime';
import { db, liveMatchPath } from '../db';
import { resolveSport, type CompletedMatch, type MatchState } from './tournamentData';
import {
  STAGE_LABEL,
  categoryLabel,
  matchTypeForFormat,
  tennisStageForFixture,
  type PublishedTournament,
  type TournamentFixture
} from './tournament';
import {
  buildCompletedMatch,
  completedMatchStorageKey,
  formatMatchDate,
  formatMatchTime,
  toFirebaseWritable
} from '../utils/completedMatches';
import { fixtureStageLabel, resolveSide, rulesForCategory, type TournamentContext } from '../utils/tournament';

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Stop a match early (an injury, say): it's recorded as completed with the
 * score as it stands, the winner the admin picked and their reason, and the
 * court is cleared for the next match.
 */
export async function stopMatchWithResult(match: MatchState, winnerSide: 1 | 2, reason: string): Promise<CompletedMatch> {
  const why = reason.trim();
  if (!why) throw new Error('Enter a reason for stopping the match.');
  const id = typeof match.currentMatchId === 'string' ? match.currentMatchId.trim() : '';
  if (!id) throw new Error('This match has no id, so its result can’t be saved.');
  const ended: MatchState = { ...match, matchWinner: winnerSide };
  const base = buildCompletedMatch(ended, undefined, new Date());
  const row: CompletedMatch = {
    ...base,
    result: `${base.result} · stopped (${clip(why, 40)})`,
    endReason: clip(why, 200)
  };
  await set(ref(db, `completedMatches/${completedMatchStorageKey(id)}`), toFirebaseWritable(row));
  await remove(ref(db, liveMatchPath(resolveSport(match.sport))));
  return row;
}

/**
 * A walkover for a scheduled match: the side that turned up wins without
 * play and gets the usual win points; games are recorded as a clean win
 * (e.g. 4-0 in a race to 4) so pool tables rank it like a won match.
 */
export async function giveWalkover(
  published: PublishedTournament,
  ctx: TournamentContext,
  f: TournamentFixture,
  winnerSide: 1 | 2,
  note: string
): Promise<CompletedMatch> {
  const a = resolveSide(ctx, f.sideA);
  const b = resolveSide(ctx, f.sideB);
  if (!a.entry || !b.entry) throw new Error('Both sides must be known before a walkover can be given.');
  const cat = published.categories.find((c) => c.id === f.categoryId);
  const nameA = a.entry.name;
  const nameB = b.entry.name;
  const tennis = published.sport === 'tennis';
  const target = tennis ? rulesForCategory(published, cat, f.stage).gamesTarget : published.badmintonRules[f.stage].maxPoints;
  const [s1, s2] = winnerSide === 1 ? [target, 0] : [0, target];
  const why = note.trim() ? clip(note.trim(), 200) : `${winnerSide === 1 ? nameB : nameA} not available`;
  const now = new Date();
  const row: CompletedMatch = {
    id: f.id,
    fixtureId: f.id,
    category: cat ? categoryLabel(cat) : '',
    stage: f.stage === 'pool' ? fixtureStageLabel(ctx, f) : STAGE_LABEL[f.stage],
    details: `${nameA} vs ${nameB}`,
    scheduledDate: f.date,
    scheduledTime: f.time,
    teamA: nameA,
    teamB: nameB,
    player1: nameA,
    player2: nameB,
    score1: s1,
    score2: s2,
    maxPoints: tennis ? 11 : published.badmintonRules[f.stage].maxPoints,
    winnerSide,
    winnerName: winnerSide === 1 ? nameA : nameB,
    result: 'Walkover',
    status: 'completed',
    completedAt: now.toISOString(),
    completedDate: formatMatchDate(now),
    completedTime: formatMatchTime(now),
    isTrump: false,
    sport: published.sport,
    walkover: true,
    endReason: why,
    ...(tennis && cat
      ? {
          tennis: {
            tennisStage: tennisStageForFixture(f.stage),
            matchType: matchTypeForFormat(cat.format),
            gamesWon1: s1,
            gamesWon2: s2,
            gameLog: []
          }
        }
      : {})
  };
  await set(ref(db, `completedMatches/${completedMatchStorageKey(f.id)}`), toFirebaseWritable(row));
  return row;
}
