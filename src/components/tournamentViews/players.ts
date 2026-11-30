import type { MatchState } from '../../data/tournamentData';
import { categoryLabel, type TournamentCategory, type TournamentEntry, type TournamentFixture } from '../../data/tournament';
import type { CalendarEvent } from '../../utils/calendar';
import {
  compareFixtureTime,
  fixtureStatus,
  isByeFixture,
  poolStandings,
  resolveSide,
  resultFor,
  type StandingRow,
  type TournamentContext
} from '../../utils/tournament';
import { fixtureScore } from './fixtureScore';

/** Players in a tournament, by name: lists, a player's matches and record, calendar events. */

export const playerKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Everyone in the draw, A–Z. */
export function allPlayers(ctx: TournamentContext): string[] {
  const names = new Map<string, string>();
  for (const c of ctx.tournament.categories)
    for (const p of c.pools) for (const e of p.entries) for (const n of e.players) if (n.trim()) names.set(playerKey(n), n.trim());
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

/** Players on a match — once a knockout side is decided, its players count too. */
export function playersIn(ctx: TournamentContext, f: TournamentFixture): string[] {
  return [resolveSide(ctx, f.sideA).entry, resolveSide(ctx, f.sideB).entry].flatMap((e) => (e ? e.players.map(playerKey) : []));
}

export interface PlayerEvent {
  category: TournamentCategory;
  entry: TournamentEntry;
  /** Doubles partner(s). */
  partners: string[];
  poolName: string;
  /** Place in the pool table (1-based) and that row. */
  place: number;
  standing: StandingRow | null;
  poolSize: number;
}

export interface PlayerMatch {
  f: TournamentFixture;
  status: ReturnType<typeof fixtureStatus>;
  category: TournamentCategory | undefined;
  /** This player's side and the other side. */
  mine: string;
  opponent: string;
  /** Games for / against, once played (or live). */
  gamesFor: string | number;
  gamesAgainst: string | number;
  won: boolean | null;
}

export interface PlayerSummary {
  name: string;
  events: PlayerEvent[];
  matches: PlayerMatch[];
  played: number;
  won: number;
  lost: number;
  gamesFor: number;
  gamesAgainst: number;
}

export function playerSummary(ctx: TournamentContext, live: MatchState | null, name: string): PlayerSummary {
  const k = playerKey(name);
  const events: PlayerEvent[] = [];
  for (const c of ctx.tournament.categories) {
    for (const p of c.pools) {
      const entry = p.entries.find((e) => e.players.some((n) => playerKey(n) === k));
      if (!entry) continue;
      const table = p.listOnly ? [] : poolStandings(ctx, p.id);
      const idx = table.findIndex((r) => r.entry.id === entry.id);
      events.push({
        category: c,
        entry,
        partners: entry.players.filter((n) => playerKey(n) !== k),
        poolName: p.name,
        place: idx + 1,
        standing: idx >= 0 ? table[idx] : null,
        poolSize: p.entries.length
      });
    }
  }

  const matches: PlayerMatch[] = [];
  for (const f of [...ctx.tournament.fixtures].sort(compareFixtureTime)) {
    if (isByeFixture(f)) continue;
    const a = resolveSide(ctx, f.sideA);
    const b = resolveSide(ctx, f.sideB);
    const onA = !!a.entry?.players.some((n) => playerKey(n) === k);
    const onB = !!b.entry?.players.some((n) => playerKey(n) === k);
    if (!onA && !onB) continue;
    const status = fixtureStatus(ctx, f, live);
    const { gamesA, gamesB, winner } = fixtureScore(ctx, f, live, a.label, b.label, status, resultFor(ctx, f.id));
    matches.push({
      f,
      status,
      category: ctx.tournament.categories.find((c) => c.id === f.categoryId),
      mine: onA ? a.label : b.label,
      opponent: onA ? b.label : a.label,
      gamesFor: onA ? gamesA : gamesB,
      gamesAgainst: onA ? gamesB : gamesA,
      won: status === 'completed' && winner ? (winner === 1) === onA : null
    });
  }

  const done = matches.filter((m) => m.won !== null);
  const num = (v: string | number) => (typeof v === 'number' ? v : 0);
  return {
    name,
    events,
    matches,
    played: done.length,
    won: done.filter((m) => m.won).length,
    lost: done.filter((m) => m.won === false).length,
    gamesFor: done.reduce((n, m) => n + num(m.gamesFor), 0),
    gamesAgainst: done.reduce((n, m) => n + num(m.gamesAgainst), 0)
  };
}

const ROUND: Record<TournamentFixture['stage'], string> = {
  pool: 'Group stage',
  quarterfinal: 'Quarterfinal',
  semifinal: 'Semifinal',
  final: 'Final'
};

/** Timed, not-yet-played matches → calendar events. */
export function calendarEvents(ctx: TournamentContext, fixtures: TournamentFixture[]): CalendarEvent[] {
  const t = ctx.tournament;
  return fixtures
    .filter((f) => f.date && f.time && !isByeFixture(f) && !resultFor(ctx, f.id))
    .map((f) => {
      const cat = t.categories.find((c) => c.id === f.categoryId);
      const a = resolveSide(ctx, f.sideA).label;
      const b = resolveSide(ctx, f.sideB).label;
      const event = cat ? categoryLabel(cat) : t.title;
      return {
        uid: `${f.id}@${t.sport}-${t.year}`,
        title: `${a} vs ${b} · ${event}${f.stage === 'pool' ? '' : ` ${ROUND[f.stage]}`}`,
        date: f.date,
        time: f.time,
        minutes: f.stage === 'pool' ? 45 : 60,
        location: [t.venue, f.court ? `Court ${f.court}` : ''].filter(Boolean).join(', ') || undefined,
        description: `${t.title} — ${event}, ${ROUND[f.stage]}. Times can change; check the schedule on the site.`
      };
    });
}
