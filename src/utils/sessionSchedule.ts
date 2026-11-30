import type {
  FixtureSide,
  FixtureStage,
  Tournament,
  TournamentCategory,
  TournamentFixture
} from '../data/tournament';
import { isByeFixture, rulesForCategory } from './tournament';

/**
 * Session-based scheduler for the Schedule tab: puts a date, time and court
 * on every match inside the playing sessions (e.g. Fri evening, Sat/Sun
 * morning + evening), so that
 *  - nobody plays back to back: a player (in any category — singles, doubles,
 *    combination) gets at least `restMinutes` between matches, and at most
 *    `maxPerSession` matches in one session;
 *  - kids' matches go only in Saturday/Sunday evening sessions;
 *  - a player never plays when marked unavailable (a whole day, a day's
 *    morning/evening, or every morning/evening);
 *  - knockout rounds come after the pool stage (and each round after the
 *    previous one), with finals on the last day when `finalsOnLastDay`, and
 *    in an evening session when `finalsInEvening` (relaxed to any session of
 *    that day only if the evening can't hold them all);
 *  - matches are spread over the sessions by their length, so the later
 *    weekend is used as well as the first one rather than the early sessions
 *    being packed full and the last ones left thin.
 * It tries many orders and keeps the one that fits the most matches, then
 * evens out how full each session is. Matches that don't fit keep an empty
 * date/time.
 */

export interface Session {
  /** YYYY-MM-DD */
  date: string;
  /** Minutes from midnight. */
  start: number;
  end: number;
}

export interface SessionScheduleOptions {
  sessions: Session[];
  courts: string[];
  adultMinutes: number;
  kidsMinutes: number;
  /** Matches played as a full set (e.g. adult finals). */
  setMinutes: number;
  /** Changeover between matches on a court. */
  gapMinutes: number;
  restMinutes: number;
  maxPerSession: number;
  kidsWeekendEveningsOnly: boolean;
  finalsOnLastDay: boolean;
  /** Finals in an evening session (when residents are around to watch). */
  finalsInEvening?: boolean;
  /** Players who can't play on some dates (name = full name, or first name). */
  unavailable?: Unavailable[];
  /** Matches already on the timetable that stay where they are. */
  fixed?: TournamentFixture[];
  attempts?: number;
}

export interface SessionScheduleResult {
  fixtures: TournamentFixture[];
  placed: number;
  unplaced: TournamentFixture[];
}

const STAGE_RANK: Record<FixtureStage, number> = { pool: 0, quarterfinal: 1, semifinal: 2, final: 3 };

export const toMinutes = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v < 24 * 60 ? v : null;
};
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const weekday = (iso: string) => new Date(`${iso}T12:00:00`).getDay(); // 0 Sun … 6 Sat
const isEvening = (s: Session) => s.start >= 12 * 60;
const isWeekendEvening = (s: Session) => isEvening(s) && (weekday(s.date) === 0 || weekday(s.date) === 6);

/** "2026-12-04 17:00-21:30" lines → sessions (sorted). Throws on a bad line. */
export function parseSessions(text: string): Session[] {
  const out: Session[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/.exec(line);
    const start = m ? toMinutes(m[2]) : null;
    const end = m ? toMinutes(m[3]) : null;
    if (!m || start === null || end === null || end <= start) {
      throw new Error(`Session line ${i + 1} should look like "2026-12-05 17:00-21:30".`);
    }
    out.push({ date: m[1], start, end });
  });
  if (out.length === 0) throw new Error('Add at least one session.');
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

/** When a player can't play: a date and/or a part of the day (both optional, not both missing). */
export interface Blocked {
  date?: string;
  part?: 'am' | 'pm';
}
export interface Unavailable {
  name: string;
  blocked: Blocked[];
}

const PART_WORDS: Record<string, 'am' | 'pm'> = {
  am: 'am', morning: 'am', mornings: 'am', morn: 'am',
  pm: 'pm', evening: 'pm', evenings: 'pm', eve: 'pm', night: 'pm', nights: 'pm'
};

/**
 * Availability lines → who can't play when. A line is a name, a colon, then
 * comma-separated times, each a date (YYYY-MM-DD), a part of the day
 * (morning / evening, am / pm) or both:
 *   Somesh: 2026-12-04                 whole day
 *   Anand: 2026-12-05 morning          that morning only
 *   Shyam: mornings                    every morning session
 *   Rajanish: 2026-12-05 evening, 2026-12-12 am
 * Throws on a line it can't read.
 */
export function parseUnavailable(text: string): Unavailable[] {
  const out: Unavailable[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const bad = () => new Error(`Availability line ${i + 1} should look like "Somesh: 2026-12-04", "Anand: 2026-12-05, evening" or "Shyam: mornings".`);
    const colon = line.indexOf(':');
    let name: string;
    let rest: string;
    if (colon > 0) {
      name = line.slice(0, colon);
      rest = line.slice(colon + 1);
    } else {
      // No colon: the name runs up to the first date or morning/evening word.
      const m = new RegExp(`\\s(?=\\d{4}-\\d{2}-\\d{2}|(?:${Object.keys(PART_WORDS).join('|')})\\b)`, 'i').exec(line);
      if (!m) throw bad();
      name = line.slice(0, m.index);
      rest = line.slice(m.index);
    }
    name = name.trim().replace(/\s+/g, ' ');
    const blocked: Blocked[] = [];
    for (const part of rest.split(/[,;]|\band\b/i)) {
      const words = part.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      const b: Blocked = {};
      for (const w of words) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(w)) b.date = w;
        else if (PART_WORDS[w]) b.part = PART_WORDS[w];
        else if (w !== 'all' && w !== 'every' && w !== 'day') throw bad();
      }
      if (!b.date && !b.part) throw bad();
      // "2026-12-05, evening" — a bare morning/evening right after a bare
      // date narrows that date rather than meaning every evening.
      const prev = blocked[blocked.length - 1];
      if (b.part && !b.date && prev?.date && !prev.part) prev.part = b.part;
      else blocked.push(b);
    }
    if (!name || blocked.length === 0) throw bad();
    out.push({ name, blocked });
  });
  return out;
}

/** Default sessions for match days: Mon–Fri evening; Sat/Sun morning + evening. */
export function defaultSessionsText(days: string[]): string {
  return days
    .flatMap((d) => {
      const wd = weekday(d);
      const evening = `${d} 17:00-21:30`;
      return wd === 0 || wd === 6 ? [`${d} 06:30-09:30`, evening] : [evening];
    })
    .join('\n');
}

export function isKidsCategory(cat: Pick<TournamentCategory, 'division' | 'name'>): boolean {
  return cat.division === 'kids' || /\bkids?\b|kid's|kids'/i.test(cat.name ?? '');
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
/**
 * One id per player across events, by first name: pairs are often entered
 * short ("Anand & Monika") while singles carry the full name ("Anand
 * Veerasangaiah"). First names are unique in the draw, so the rest rule and
 * availability treat them as the same person.
 */
const playerId = (s: string) => norm(s).split(' ')[0];

export function sessionSchedule(t: Tournament, fixtures: TournamentFixture[], o: SessionScheduleOptions): SessionScheduleResult {
  const courts = o.courts.map((c) => c.trim()).filter(Boolean);
  if (courts.length === 0) throw new Error('Add at least one court.');
  if (o.sessions.length === 0) throw new Error('Add at least one session.');
  const sessions = [...o.sessions].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const lastDate = sessions[sessions.length - 1].date;

  const cats = new Map(t.categories.map((c) => [c.id, c]));
  const poolPlayers = new Map<string, Set<string>>();
  const entryPlayers = new Map<string, Set<string>>();
  for (const c of t.categories) {
    for (const p of c.pools) {
      const set = new Set<string>();
      for (const e of p.entries) {
        const ps = new Set(e.players.map(playerId));
        entryPlayers.set(e.id, ps);
        ps.forEach((x) => set.add(x));
      }
      poolPlayers.set(p.id, set);
    }
  }
  const all = new Map([...t.fixtures, ...fixtures].map((f) => [f.id, f]));
  // Everyone who could be on a side — exact for pool matches, the possible
  // finishers for knockout placeholders (so they get rest too).
  const sidePlayers = (s: FixtureSide, depth = 0): Set<string> => {
    if (s.kind === 'entry') return entryPlayers.get(s.entryId) ?? new Set();
    if (s.kind === 'poolRank') return poolPlayers.get(s.poolId) ?? new Set();
    if (s.kind === 'winnerOf' && depth < 6) {
      const f = all.get(s.fixtureId);
      if (f) return new Set([...sidePlayers(f.sideA, depth + 1), ...sidePlayers(f.sideB, depth + 1)]);
    }
    return new Set();
  };
  const playersOf = (f: TournamentFixture) => [...new Set([...sidePlayers(f.sideA), ...sidePlayers(f.sideB)])];
  // Known players (entry sides) count toward the per-session limit; knockout
  // placeholders only "might" play, so they just get rest.
  const knownOf = (f: TournamentFixture) =>
    [f.sideA, f.sideB].flatMap((sd) => (sd.kind === 'entry' ? [...(entryPlayers.get(sd.entryId) ?? [])] : []));

  const durationOf = (f: TournamentFixture) => {
    const cat = cats.get(f.categoryId);
    if (cat && isKidsCategory(cat)) return o.kidsMinutes;
    return rulesForCategory(t, cat, f.stage).format === 'set' ? o.setMinutes : o.adultMinutes;
  };

  // Player → when they can't play. "Anand Veerasangaiah", "Anand" and "Anand V" are one player (see playerId).
  const away = new Map<string, Blocked[]>();
  for (const u of o.unavailable ?? []) {
    const p = playerId(u.name);
    away.set(p, [...(away.get(p) ?? []), ...u.blocked]);
  }


  const todo = fixtures.filter((f) => !isByeFixture(f));
  const info = new Map(
    todo.map((f) => {
      const cat = cats.get(f.categoryId);
      return [f.id, { players: playersOf(f), known: knownOf(f), dur: durationOf(f), kids: !!cat && isKidsCategory(cat) }];
    })
  );
  // Matches that must finish first: earlier stages of the same category.
  const before = (f: TournamentFixture) =>
    todo.filter((g) => g.categoryId === f.categoryId && STAGE_RANK[g.stage] < STAGE_RANK[f.stage]);
  const prereq = new Map(todo.map((f) => [f.id, before(f).map((g) => g.id)]));

  let finalsEvening = !!o.finalsInEvening;
  const allowedIn = (f: TournamentFixture, s: Session) => {
    const part = s.start < 12 * 60 ? 'am' : 'pm';
    const blockedHere = (b: Blocked) => (!b.date || b.date === s.date) && (!b.part || b.part === part);
    if (info.get(f.id)!.players.some((p) => away.get(p)?.some(blockedHere))) return false;
    if (o.kidsWeekendEveningsOnly && info.get(f.id)!.kids && !isWeekendEvening(s)) return false;
    if (o.finalsOnLastDay && f.stage === 'final' && s.date !== lastDate) return false;
    if (finalsEvening && f.stage === 'final' && !isEvening(s)) return false;
    return true;
  };
  const sessionCount = (f: TournamentFixture, fromIdx: number) =>
    sessions.slice(fromIdx).filter((s) => allowedIn(f, s)).length;
  const lengthOf = (s: Session) => (s.end - s.start) * courts.length;

  type Slot = { date: string; start: number; end: number; court: string; session: number };
  const fixedSlots: Array<{ f: TournamentFixture; slot: Slot }> = [];
  for (const f of o.fixed ?? []) {
    const start = toMinutes(f.time);
    if (!f.date || start === null) continue;
    const si = sessions.findIndex((s) => s.date === f.date && start >= s.start && start < s.end);
    fixedSlots.push({ f, slot: { date: f.date, start, end: start + durationOf(f), court: f.court || courts[0], session: si } });
  }

  const dependents = new Map<string, string[]>();
  for (const [id, pre] of prereq) for (const p of pre) dependents.set(p, [...(dependents.get(p) ?? []), id]);
  // Order of the last day's finals: kids first, then the tournament's category order.
  const catIndex = new Map(t.categories.map((c, i) => [c.id, i]));
  const finalOrder = (f: TournamentFixture) => (info.get(f.id)!.kids ? -1 : (catIndex.get(f.categoryId) ?? 99));

  const attempt = (seed: number) => {
    let r = seed * 2654435761 + 1;
    const rand = () => {
      r = (r * 1103515245 + 12345) & 0x7fffffff;
      return r / 0x7fffffff;
    };
    const busy = new Map<string, Array<[string, number, number]>>(); // player → [date, start, end]
    const perSession = new Map<string, number>(); // `${player}|${session}`
    const courtBusy = new Map<string, Array<[number, number]>>(); // `${date}|${court}`
    const done = new Map<string, Slot>();
    const book = (players: string[], known: string[], slot: Slot) => {
      for (const p of players) (busy.get(p) ?? busy.set(p, []).get(p)!).push([slot.date, slot.start, slot.end]);
      for (const p of known) {
        const k = `${p}|${slot.session}`;
        perSession.set(k, (perSession.get(k) ?? 0) + 1);
      }
      const ck = `${slot.date}|${slot.court}`;
      (courtBusy.get(ck) ?? courtBusy.set(ck, []).get(ck)!).push([slot.start, slot.end + o.gapMinutes]);
    };
    for (const { f, slot } of fixedSlots) book(playersOf(f), knownOf(f), slot);

    const restOk = (players: string[], date: string, start: number, end: number) =>
      players.every((p) =>
        (busy.get(p) ?? []).every(([d, s, e]) => d !== date || start >= e + o.restMinutes || end + o.restMinutes <= s)
      );
    const courtFree = (date: string, court: string, start: number, end: number) =>
      (courtBusy.get(`${date}|${court}`) ?? []).every(([s, e]) => end + o.gapMinutes <= s || start >= e);
    const finishedBefore = (f: TournamentFixture, date: string, start: number) =>
      prereq.get(f.id)!.every((id) => {
        const g = done.get(id);
        return g && (g.date < date || (g.date === date && g.end + o.restMinutes <= start));
      });
    // …and must end (with rest) before the later rounds already on the timetable.
    const endsBeforeDependents = (f: TournamentFixture, date: string, end: number) =>
      (dependents.get(f.id) ?? []).every((id) => {
        const g = done.get(id);
        return !g || g.date > date || (g.date === date && end + o.restMinutes <= g.start);
      });

    let left = [...todo].sort(() => rand() - 0.5);
    // Finals first: the climax of the last day, packed to the end of its
    // (evening) session so pool matches can't take their time. Finals that
    // don't fit there are planned with everything else.
    if (o.finalsOnLastDay) {
      const finals = left
        .filter((f) => f.stage === 'final')
        .sort((a, b) => finalOrder(a) - finalOrder(b) || rand() - 0.5);
      const si = sessions.map((_, i) => i).reverse().find((i) => sessions[i].date === lastDate && (!finalsEvening || isEvening(sessions[i])));
      if (si !== undefined) {
        const s = sessions[si];
        for (const court of courts) {
          let cursor = s.end;
          for (const f of [...finals].reverse()) {
            if (done.has(f.id) || !allowedIn(f, s)) continue;
            const { players, known, dur } = info.get(f.id)!;
            for (let start = cursor - dur; start >= s.start; start -= 5) {
              if (!courtFree(s.date, court, start, start + dur) || !restOk(players, s.date, start, start + dur)) continue;
              const slot: Slot = { date: s.date, start, end: start + dur, court, session: si };
              book(players, known, slot);
              done.set(f.id, slot);
              cursor = start - o.gapMinutes;
              break;
            }
          }
        }
        left = left.filter((f) => !done.has(f.id));
      }
    }
    sessions.forEach((s, si) => {
      for (const court of courts) {
        let cursor = s.start;
        while (cursor < s.end && left.length) {
          let best: TournamentFixture | null = null;
          let bestScore = -Infinity;
          for (const f of left) {
            const { players, known, dur } = info.get(f.id)!;
            const end = cursor + dur;
            if (end > s.end || !allowedIn(f, s)) continue;
            if (!courtFree(s.date, court, cursor, end)) continue;
            if (!finishedBefore(f, s.date, cursor) || !endsBeforeDependents(f, s.date, end)) continue;
            if (known.some((p) => (perSession.get(`${p}|${si}`) ?? 0) >= o.maxPerSession)) continue;
            if (!restOk(players, s.date, cursor, end)) continue;
            // Most urgent first: fewest sessions left where it may still go, earlier stages first.
            const urgency = 1 / Math.max(1, sessionCount(f, si)) - STAGE_RANK[f.stage] * 0.05 + rand() * 0.02;
            if (urgency > bestScore) {
              bestScore = urgency;
              best = f;
            }
          }
          if (!best) {
            cursor += 5;
            continue;
          }
          const slot: Slot = { date: s.date, start: cursor, end: cursor + info.get(best.id)!.dur, court, session: si };
          book(info.get(best.id)!.players, info.get(best.id)!.known, slot);
          done.set(best.id, slot);
          left = left.filter((f) => f.id !== best!.id);
          cursor = slot.end + o.gapMinutes;
        }
      }
    });
    return { done, left };
  };

  const search = () => {
    let found: ReturnType<typeof attempt> | null = null;
    for (let i = 0; i < (o.attempts ?? 60); i++) {
      const a = attempt(i + 1);
      if (!found || a.left.length < found.left.length) found = a;
      if (found.left.length === 0 && i >= 10) break;
    }
    return found!;
  };
  let best = search();
  // Evening finals are a wish: if they don't all fit there, let them use the
  // last day's other sessions rather than leave a final without a time.
  if (finalsEvening && best.left.some((f) => f.stage === 'final')) {
    finalsEvening = false;
    const relaxed = search();
    if (relaxed.left.length < best.left.length) best = relaxed;
    else finalsEvening = true;
  }

  const done = best.done;
  balance(done);
  const out = fixtures.map((f) => {
    const s = done.get(f.id);
    if (s) return { ...f, date: s.date, time: hhmm(s.start), court: s.court };
    return isByeFixture(f) ? f : { ...f, date: '', time: '', court: '' };
  });
  return { fixtures: out, placed: done.size, unplaced: best.left };

  /**
   * The greedy pass packs the first sessions full and leaves the last ones
   * thin. Even it out: keep moving one match from the fullest session (by
   * share of its minutes in use) into a gap in an emptier one, wherever every
   * rule still holds, then pull each session's matches up to close the gaps.
   */
  function balance(placed: Map<string, Slot>) {
    const byId = new Map(todo.map((f) => [f.id, f]));
    const fixedIds = new Set<string>();
    const all = new Map<string, Slot>(placed);
    for (const { f, slot } of fixedSlots) {
      all.set(f.id, slot);
      fixedIds.add(f.id);
      if (!info.has(f.id)) info.set(f.id, { players: playersOf(f), known: knownOf(f), dur: slot.end - slot.start, kids: false });
    }
    const fits = (id: string, slot: Slot) => {
      const f = byId.get(id)!;
      const s = sessions[slot.session];
      if (slot.start < s.start || slot.end > s.end || !allowedIn(f, s)) return false;
      const me = info.get(id)!;
      const known = new Map<string, number>();
      for (const [oid, os] of all) {
        if (oid === id || os.date !== slot.date) continue;
        if (os.court === slot.court && !(slot.end + o.gapMinutes <= os.start || slot.start >= os.end + o.gapMinutes)) return false;
        const other = info.get(oid)!;
        if (me.players.some((p) => other.players.includes(p)) && !(slot.start >= os.end + o.restMinutes || slot.end + o.restMinutes <= os.start))
          return false;
        if (os.session === slot.session) for (const p of other.known) known.set(p, (known.get(p) ?? 0) + 1);
      }
      if (me.known.some((p) => (known.get(p) ?? 0) >= o.maxPerSession)) return false;
      const ok = (a: Slot, b: Slot) => a.date < b.date || (a.date === b.date && a.end + o.restMinutes <= b.start);
      if (!prereq.get(id)!.every((pid) => all.has(pid) && ok(all.get(pid)!, slot))) return false;
      return (dependents.get(id) ?? []).every((did) => !all.has(did) || ok(slot, all.get(did)!));
    };
    /** Earliest start for `id` in session `si` (any court), or null. */
    const earliest = (id: string, si: number, before = Infinity): Slot | null => {
      const s = sessions[si];
      const dur = info.get(id)!.dur;
      for (let start = s.start; start + dur <= s.end && start < before; start += 5)
        for (const court of courts) {
          const slot = { date: s.date, start, end: start + dur, court, session: si };
          if (fits(id, slot)) return slot;
        }
      return null;
    };
    const used = () => {
      const u = sessions.map(() => 0);
      for (const sl of all.values()) if (sl.session >= 0) u[sl.session] += sl.end - sl.start + o.gapMinutes;
      return u;
    };
    const ratio = (u: number[], si: number) => u[si] / lengthOf(sessions[si]);

    for (let moves = 0; moves < 400; moves++) {
      const u = used();
      const order = sessions.map((_, i) => i).sort((a, b) => ratio(u, b) - ratio(u, a));
      let moved = false;
      // From the fullest sessions, into the emptiest ones that would stay emptier after the move.
      for (const from of order) {
        const ids = [...placed].filter(([id, sl]) => sl.session === from && !fixedIds.has(id) && byId.get(id)!.stage !== 'final').map(([id]) => id);
        for (const to of [...order].reverse()) {
          if (to === from) continue;
          for (const id of ids) {
            const cost = info.get(id)!.dur + o.gapMinutes;
            // Only if it narrows the gap between the two sessions.
            const after = [(u[from] - cost) / lengthOf(sessions[from]), (u[to] + cost) / lengthOf(sessions[to])];
            if (Math.abs(after[0] - after[1]) >= Math.abs(ratio(u, from) - ratio(u, to)) - 1e-9) continue;
            const slot = earliest(id, to);
            if (!slot) continue;
            placed.set(id, slot);
            all.set(id, slot);
            moved = true;
            break;
          }
          if (moved) break;
        }
        if (moved) break;
      }
      if (!moved) break;
    }
    // Close the gaps: pull each match as early as it can go in its own session.
    for (const [id] of [...placed].sort(([, a], [, b]) => a.date.localeCompare(b.date) || a.start - b.start)) {
      const cur = placed.get(id)!;
      if (o.finalsOnLastDay && byId.get(id)!.stage === 'final') continue; // finals stay at the end of the day
      const slot = earliest(id, cur.session, cur.start);
      if (slot) {
        placed.set(id, slot);
        all.set(id, slot);
      }
    }
  }
}
