/** Which tournament's ruleset a match/fixture belongs to. */
export type Sport = 'badminton' | 'tennis';

export const SPORTS: readonly Sport[] = ['badminton', 'tennis'] as const;

export function isSport(value: unknown): value is Sport {
  return value === 'badminton' || value === 'tennis';
}

/** Defaults to 'badminton' — the sport all rows predate the `sport` field belonged to. */
export function resolveSport(value: unknown): Sport {
  return value === 'tennis' ? 'tennis' : 'badminton';
}

/**
 * Display labels. The `tennis` id is kept for the data store back-compat (existing
 * completedMatches rows) — residents see it as Lawn Tennis.
 */
export const SPORT_LABEL: Record<Sport, string> = {
  badminton: 'Badminton',
  tennis: 'Lawn Tennis'
};

/** Tennis stage — a label; the scoring rules themselves live on TennisRules. */
export type TennisStage = 'qualifier' | 'quarterfinal' | 'semifinal' | 'final';

export const TENNIS_STAGES: readonly TennisStage[] = [
  'qualifier',
  'quarterfinal',
  'semifinal',
  'final'
] as const;

export function isTennisStage(value: unknown): value is TennisStage {
  return (
    value === 'qualifier' || value === 'quarterfinal' || value === 'semifinal' || value === 'final'
  );
}

/** Label only — doesn't change rules. Doubles/team sides are combined strings, same as badminton. */
export type TennisMatchType = 'singles' | 'doubles' | 'team';

export const TENNIS_MATCH_TYPES: readonly TennisMatchType[] = ['singles', 'doubles', 'team'] as const;

export function isTennisMatchType(value: unknown): value is TennisMatchType {
  return value === 'singles' || value === 'doubles' || value === 'team';
}

/**
 * How a tennis match is won.
 * - `race`: first to `gamesTarget` games wins, no margin ("best of 4": at
 *   3-3 the next game decides — or, with `raceTiebreak`, a tiebreak does).
 * - `set`: a regular set — `gamesTarget` games with a 2-game margin, and a
 *   tiebreak at gamesTarget-all when `tiebreak` is on.
 * `goldenDeuce` = which deuce makes the next point sudden death (3 = third
 * deuce, counted as returns to 40-40 after an advantage — the first 40-40
 * of a game isn't counted); 0 keeps classic advantage play forever. (0, not null: the data
 * store drops nulls, which would bring the default back on reload.)
 */
export interface TennisRules {
  format: 'race' | 'set';
  gamesTarget: number;
  goldenDeuce: number;
  /** Set format only: tiebreak at gamesTarget-all. */
  tiebreak: boolean;
  /** Race format only: tiebreak at (gamesTarget-1)-all, e.g. 3-3 in first to 4. */
  raceTiebreak: boolean;
}

/** One finished game (or tiebreak) within a tennis match. */
export interface TennisPointGame {
  points1: number;
  points2: number;
  winner: 1 | 2;
  wasTiebreak: boolean;
  /** Deuce count when the game ended — lets undo reopen a game exactly. */
  deuceCount?: number;
  /** Game was decided on a golden point (the winning point isn't in points1/points2). */
  golden?: boolean;
}

/** Tennis-only mechanics, nested on MatchState.tennis when sport === 'tennis'. */
export interface TennisMatchState {
  tennisStage: TennisStage;
  matchType: TennisMatchType;
  /** Win condition + golden point rule for this match (set when the match starts). */
  rules: TennisRules;
  /** Raw point count in the current game (0,1,2,3,4…), or tiebreak points when isTiebreak. */
  points1: number;
  points2: number;
  isTiebreak: boolean;
  /** Number of times the current game has reached deuce; drives golden point in semifinals. */
  deuceCount: number;
  server: 1 | 2;
  /** Winner of the current game/tiebreak (transient; cleared when the next game starts). */
  gameWinner: 1 | 2 | null;
  gamesWon1: number;
  gamesWon2: number;
  gameLog: TennisPointGame[];
}

/** Allowed race-to point targets for a game. */
export type MaxPoints = 11 | 15 | 21;

export const MAX_POINTS_OPTIONS: readonly MaxPoints[] = [11, 15, 21] as const;

/** Scorer quick picks. */
export const SCORER_MAX_POINTS_OPTIONS: readonly MaxPoints[] = [11, 15, 21] as const;

/** Number of games in a match (best of 1 or best of 3). */
export type BestOf = 1 | 3;

export const BEST_OF_OPTIONS: readonly BestOf[] = [1, 3] as const;

export function isMaxPoints(value: unknown): value is MaxPoints {
  return value === 11 || value === 15 || value === 21;
}

export function isBestOf(value: unknown): value is BestOf {
  return value === 1 || value === 3;
}

/** Hard cap when deuce continues: win by 2 until both reach this score, then golden point. */
export function deuceCapForMaxPoints(max: MaxPoints): number {
  if (max === 11) return 15;
  if (max === 15) return 21;
  return 30;
}

/** Team Championship uses golden point at race-to score (e.g. 15-15), not the extended cap. */
export function isTeamChampionshipCategory(category: unknown): boolean {
  if (typeof category !== 'string') return false;
  return category.trim().toLowerCase() === 'team championship';
}

/** True when stage is a Final (case-insensitive; trims whitespace). */
export function isFinalStage(stage: unknown): boolean {
  if (typeof stage !== 'string') return false;
  return stage.trim().toLowerCase() === 'final';
}

/**
 * Deuce/golden cap for this match.
 * Team Championship: golden at max-max (15-15 for race-to-15).
 * Others: extended cap via deuceCapForMaxPoints.
 */
export function deuceCapForMatch(category: unknown, maxPoints: MaxPoints): number {
  if (!isMaxPoints(maxPoints)) {
    throw new Error('deuceCapForMatch: maxPoints must be 11, 15, or 21');
  }
  if (isTeamChampionshipCategory(category)) {
    return maxPoints;
  }
  return deuceCapForMaxPoints(maxPoints);
}

/** One finished game within a best-of series. */
export interface GameScore {
  score1: number;
  score2: number;
  winner: 1 | 2;
}

export interface Team {
  id: string;
  name: string;
  players: string[];
}

export interface Fixture {
  id: string;
  date: string;
  time: string;
  category: string;
  stage: string;
  details: string;
  /** Defaults to 'badminton' when absent (all existing fixtures predate this field). */
  sport?: Sport;
  teamA?: string;
  teamB?: string;
  /** Runtime fields merged from the data store when the match has been completed */
  status?: 'scheduled' | 'completed';
  result?: string;
  winnerName?: string;
  completedAt?: string;
  completedDate?: string;
  completedTime?: string;
  finalScore1?: number;
  finalScore2?: number;
}

/** Persisted finished-match row (the data store `completedMatches/{fixtureId}`). */
export interface CompletedMatch {
  id: string;
  fixtureId: string;
  category: string;
  stage: string;
  details: string;
  scheduledDate: string;
  scheduledTime: string;
  /** When it actually started (ISO), if started from the schedule. */
  startedAt?: string;
  teamA: string;
  teamB: string;
  player1: string;
  player2: string;
  score1: number;
  score2: number;
  maxPoints: MaxPoints;
  winnerSide: 1 | 2;
  winnerName: string;
  result: string;
  status: 'completed';
  completedAt: string;
  completedDate: string;
  completedTime: string;
  isTrump: boolean;
  /** Best of 1 or 3 (defaults to 1 when missing). */
  bestOf?: BestOf;
  gamesWon1?: number;
  gamesWon2?: number;
  gameScores?: GameScore[];
  /** Match ended early (stopped from the score desk) or a walkover: why, as the admin typed it. */
  endReason?: string;
  /** Awarded without play — the other side wasn't available. */
  walkover?: boolean;
  /** Public URL of score snapshot image in Storage `photos/` (optional). */
  snapshotUrl?: string;
  /** Storage object path, e.g. `photos/f-12-….png` (optional). */
  snapshotPath?: string;
  /** Defaults to 'badminton' when absent (all existing rows predate this field). */
  sport?: Sport;
  /** Present only when sport === 'tennis'. */
  tennis?: {
    tennisStage: TennisStage;
    matchType: TennisMatchType;
    gamesWon1: number;
    gamesWon2: number;
    gameLog: TennisPointGame[];
  };
}

export interface MatchState {
  currentMatchId: string;
  category: string;
  stage: string;
  teamA: string;
  teamB: string;
  player1: string;
  player2: string;
  score1: number;
  score2: number;
  maxPoints: MaxPoints;
  server: 1 | 2; // 1 = Team A serving, 2 = Team B serving
  servingSide: 'right' | 'left'; // Service court; updates on service over (even=right, odd=left)
  deuceActive: boolean;
  /** Winner of the current game (points race). */
  gameWinner: 1 | 2 | null;
  /** Best of 1 or best of 3 games. */
  bestOf: BestOf;
  /** 1-based index of the game currently being played. */
  gameNumber: number;
  /** Completed games in this series (final scores). */
  gameScores: GameScore[];
  gamesWon1: number;
  gamesWon2: number;
  /** Winner of the match/series (BO1: same as game; BO3: first to 2 games; tennis: the set/race winner). */
  matchWinner: 1 | 2 | null;
  isTrump: boolean;
  trumpTeam: 1 | 2 | null;
  /** YouTube live (or VOD) URL consumed by the /live page */
  youtubeLiveUrl: string;
  /** Defaults to 'badminton' for back-compat with existing the data store rows. */
  sport: Sport;
  /** Present only when sport === 'tennis'; badminton fields above are unused in that case. */
  tennis?: TennisMatchState;
  /** When the match was on the schedule (YYYY-MM-DD / HH:MM), for a scheduled match. */
  scheduledDate?: string;
  scheduledTime?: string;
  /** When an admin started it on court (ISO) — may be a different day from the schedule. */
  startedAt?: string;
}

export const TEAMS: Team[] = [
  {
    id: 'team-a',
    name: 'Team A',
    players: ['Nitin Verma', 'Prateek Anand', 'Rup Chitrak', 'Anirudh', 'Manmohan']
  },
  {
    id: 'team-b',
    name: 'Team B',
    players: ['Sambit Mahapatra', 'Vinamara', 'Kumar Abhishek', 'Rumit Sehlot', 'Dinesh']
  },
  {
    id: 'team-c',
    name: 'Team C',
    players: ['Shaunak', 'Sanchit', 'Samik', 'Mayank Sehlot', 'Deepti Bapat']
  },
  {
    id: 'team-d',
    name: 'Team D',
    players: ['Abhishek Modi', 'Satish', 'Vishwajeet', 'Manila', 'Naman']
  },
  {
    id: 'team-e',
    name: 'Team E',
    players: ['Vikash Srivastava', 'Anupam', 'Ramakrishna', 'Sujata']
  }
];

/** NPL 2026 finals only — from Fixtures for finals.pdf (9 Aug). */
export const FIXTURES: Fixture[] = [
  { id: 'f-final-1', date: '9-Aug-26', time: '16:00', category: 'Boys Singles', stage: 'Final', details: 'Agam vs Kushagra', teamA: 'Agam', teamB: 'Kushagra' },
  { id: 'f-final-2', date: '9-Aug-26', time: '16:15', category: 'Girls Singles', stage: 'Final', details: 'Asavari vs Ananya SG', teamA: 'Asavari', teamB: 'Ananya SG' },
  { id: 'f-final-3', date: '9-Aug-26', time: '16:30', category: 'Boys Doubles', stage: 'Final', details: 'Anvik & Atharva vs Agam & Smaran', teamA: 'Anvik & Atharva', teamB: 'Agam & Smaran' },
  { id: 'f-final-4', date: '9-Aug-26', time: '16:45', category: 'Girls Doubles', stage: 'Final', details: 'Ananya SG & Stuthi vs Meher & Sadhana', teamA: 'Ananya SG & Stuthi', teamB: 'Meher & Sadhana' },
  { id: 'f-final-5', date: '9-Aug-26', time: '17:00', category: "Women's Singles", stage: 'Final', details: 'Manila vs Shila', teamA: 'Manila', teamB: 'Shila' },
  { id: 'f-final-6', date: '9-Aug-26', time: '17:15', category: "Women's Doubles", stage: 'Final', details: 'Shila & Ashritha vs Dhanya & Deepthi', teamA: 'Shila & Ashritha', teamB: 'Dhanya & Deepthi' },
  { id: 'f-final-7', date: '9-Aug-26', time: '17:30', category: "Men's Singles <35", stage: 'Final', details: 'Ishan vs Sambit', teamA: 'Ishan', teamB: 'Sambit' },
  { id: 'f-final-8', date: '9-Aug-26', time: '17:45', category: "Men's Singles >35", stage: 'Final', details: 'Nitin vs Vikash', teamA: 'Nitin', teamB: 'Vikash' },
  { id: 'f-final-9', date: '9-Aug-26', time: '18:00', category: 'Team Championship', stage: 'Final', details: "Sambit's Team vs Vikash's Team", teamA: "Sambit's Team", teamB: "Vikash's Team" },
  { id: 'f-final-10', date: '9-Aug-26', time: '18:15', category: "Men's Doubles B", stage: 'Final', details: 'TBD', teamA: 'TBD', teamB: 'TBD' },
  { id: 'f-final-11', date: '9-Aug-26', time: '18:30', category: "Men's Doubles A", stage: 'Final', details: 'Sambit & Shaunak vs Ishan & Abhishek Modi', teamA: 'Sambit & Shaunak', teamB: 'Ishan & Abhishek Modi' },
];

export const FIXTURE_DATES: string[] = Array.from(
  new Set(FIXTURES.map((f) => f.date))
);

export const INITIAL_MATCH: MatchState = {
  currentMatchId: 'f-final-1',
  category: 'Boys Singles',
  stage: 'Final',
  teamA: 'Agam',
  teamB: 'Kushagra',
  player1: 'Agam',
  player2: 'Kushagra',
  score1: 0,
  score2: 0,
  maxPoints: 11,
  server: 1,
  servingSide: 'right',
  deuceActive: false,
  gameWinner: null,
  bestOf: 1,
  gameNumber: 1,
  gameScores: [],
  gamesWon1: 0,
  gamesWon2: 0,
  matchWinner: null,
  isTrump: false,
  trumpTeam: null,
  youtubeLiveUrl: '',
  sport: 'badminton'
};
