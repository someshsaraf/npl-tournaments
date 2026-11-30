import { useEffect, useState } from 'react';
import { onValue, ref, set } from '../lib/realtime';
import { db } from '../db';
import type { Sport } from './tournamentData';
import type { TournamentContext } from '../utils/tournament';

/**
 * Match of the day: one match an admin puts in the spotlight, with an
 * optional line about it ("Last year's finalists meet again").
 *
 *   matchOfDay/{sport}   { fixtureId, note, at }   admins write, everyone reads
 */

export interface MatchOfDay {
  fixtureId: string;
  note: string;
  at: number;
}

export const matchOfDayPath = (sport: Sport) => `matchOfDay/${sport}`;

function parse(raw: unknown): MatchOfDay | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.fixtureId !== 'string' || !v.fixtureId) return null;
  return { fixtureId: v.fixtureId, note: typeof v.note === 'string' ? v.note : '', at: typeof v.at === 'number' ? v.at : 0 };
}

export function useMatchOfDay(sport: Sport): MatchOfDay | null {
  const [value, setValue] = useState<MatchOfDay | null>(null);
  useEffect(() => onValue(ref(db, matchOfDayPath(sport)), (snap) => setValue(parse(snap.val()))), [sport]);
  return value;
}

/** Admins only (the server checks). Null fixture clears it. */
export function setMatchOfDay(sport: Sport, fixtureId: string | null, note = ''): Promise<void> {
  return set(ref(db, matchOfDayPath(sport)), fixtureId ? { fixtureId, note: note.trim().slice(0, 140), at: Date.now() } : null);
}

/** Should the spotlight show today? (A match from an earlier day has had its moment.) */
export function matchOfDayShown(ctx: TournamentContext | null, motd: MatchOfDay | null): boolean {
  if (!ctx || !motd) return false;
  const f = ctx.fixturesById.get(motd.fixtureId);
  if (!f) return false;
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return !f.date || f.date >= today;
}
