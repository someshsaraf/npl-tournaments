import { isTennisGoldenPointActive } from '../utils/tennisScoring';
import type { MatchState } from '../data/tournamentData';

/**
 * The big point text in one half of a tennis score screen: "40", "Ad",
 * "Deuce" — and at the golden deuce "GOLDEN POINT" (two lines, amber), so
 * nobody on court misses that the next point decides the game.
 */
export function TennisPointText({ match, text }: { match: MatchState; text: string }) {
  if (!isTennisGoldenPointActive(match)) return <>{text}</>;
  return (
    <span className="flex flex-col items-center text-center text-amber-300 animate-pulse">
      <span>GOLDEN</span>
      <span>POINT</span>
    </span>
  );
}

