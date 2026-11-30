import type { MatchState } from '../../data/tournamentData';
import type { TournamentFixture } from '../../data/tournament';
import { fixtureStatus, resultFor, winnerSideOf, type TournamentContext } from '../../utils/tournament';
import { formatTennisPointLabel } from '../../utils/tennisScoring';

/** Scores to show for each side (final, or live games · points) and who won. */
export function fixtureScore(
  ctx: TournamentContext,
  fixture: TournamentFixture,
  live: MatchState | null,
  aLabel: string,
  bLabel: string,
  status = fixtureStatus(ctx, fixture, live),
  result = resultFor(ctx, fixture.id)
): { gamesA: string | number; gamesB: string | number; winner: 1 | 2 | null } {
  const a = { label: aLabel };
  const b = { label: bLabel };
  let gamesA: string | number = '';
  let gamesB: string | number = '';
  let winner: 1 | 2 | null = null;
  if (status === 'completed' && result) {
    winner = winnerSideOf(result, a.label, b.label);
    const aIsP1 = result.player1.trim().toLowerCase() !== b.label.trim().toLowerCase();
    gamesA = aIsP1 ? result.score1 : result.score2;
    gamesB = aIsP1 ? result.score2 : result.score1;
  } else if (status === 'live' && live?.tennis) {
    const t = live.tennis;
    const aIsP1 = (live.player1 || '').trim().toLowerCase() !== b.label.trim().toLowerCase();
    const [ga, gb, pa, pb] = aIsP1
      ? [t.gamesWon1, t.gamesWon2, t.points1, t.points2]
      : [t.gamesWon2, t.gamesWon1, t.points2, t.points1];
    gamesA = `${ga} · ${formatTennisPointLabel(pa, pb, t.isTiebreak)}`;
    gamesB = `${gb} · ${formatTennisPointLabel(pb, pa, t.isTiebreak)}`;
  } else if (status === 'live' && live) {
    // Badminton: points in the current game (plus games won in best-of-3).
    const aIsP1 = (live.player1 || '').trim().toLowerCase() !== b.label.trim().toLowerCase();
    const [pa, pb, ga, gb] = aIsP1
      ? [live.score1, live.score2, live.gamesWon1, live.gamesWon2]
      : [live.score2, live.score1, live.gamesWon2, live.gamesWon1];
    gamesA = live.bestOf === 3 ? `${ga} · ${pa}` : pa;
    gamesB = live.bestOf === 3 ? `${gb} · ${pb}` : pb;
  }

  return { gamesA, gamesB, winner };
}

