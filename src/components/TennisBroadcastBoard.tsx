import type { CSSProperties, ReactNode } from 'react';
import type { MatchState } from '../data/tournamentData';
import { isTennisGoldenPointActive } from '../utils/tennisScoring';
import { BROADCAST } from '../utils/tennisCourtTheme';

const DISPLAY: CSSProperties = { fontFamily: '"Bebas Neue", "Arial Narrow", Impact, sans-serif', fontWeight: 400 };

export interface BroadcastSide {
  /** Plain name, or an editable field on the admin desk. */
  name: ReactNode;
  /** The name as text, for sizing. */
  nameText: string;
  /** Point text: "40", "Ad", "Deuce"… */
  point: string;
  /** The name is a one-line edit box (admin desk): size it to fit on one line. */
  singleLine?: boolean;
}

/**
 * Tennis score board in a TV-graphic style: one row per player (colour
 * stripe, name, games won as boxes, a big point tile) with optional + / −
 * beside each score for the scorer. The leading score lights up in ball
 * yellow; at the golden deuce both tiles read GOLDEN POINT. Shared by the
 * court screen (no buttons), the scorer tablet and the admin score desk.
 */
export function TennisBroadcastBoard({
  match,
  sides,
  server,
  showServing,
  onPlus,
  onMinus,
  plusDisabled,
  onSetServer,
  size = 'md'
}: {
  match: MatchState;
  sides: [BroadcastSide, BroadcastSide];
  server: 1 | 2;
  showServing: boolean;
  onPlus?: (side: 1 | 2) => void;
  onMinus?: (side: 1 | 2) => void;
  plusDisabled?: boolean;
  /** Scorer: a small "Set serve" button on the side that isn't serving. */
  onSetServer?: (side: 1 | 2) => void;
  size?: 'md' | 'lg';
}) {
  const t = match.tennis;
  const golden = isTennisGoldenPointActive(match);
  const p1 = t?.points1 ?? 0;
  const p2 = t?.points2 ?? 0;
  const leader: 1 | 2 | null = p1 > p2 ? 1 : p2 > p1 ? 2 : null;
  const controls = !!onPlus;

  return (
    <main className="flex-1 min-h-0 grid grid-rows-2 gap-[3px]" style={{ background: BROADCAST.bg }}>
      {([1, 2] as const).map((side) => {
        const s = sides[side - 1];
        const serving = showServing && server === side;
        const won = side === 1 ? (t?.gamesWon1 ?? 0) : (t?.gamesWon2 ?? 0);
        const target = t?.rules.gamesTarget ?? 0;
        const boxes = t?.rules.format === 'race' && target > 0 && target <= 8 ? target : 0;
        const lit = !golden && leader === side;
        return (
          <section
            key={side}
            className="relative min-h-0 min-w-0 overflow-hidden grid items-center gap-x-[2.2vw] gap-y-[1.2dvh] py-[1.6dvh] pl-[3.4vw] pr-[2vw] grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)] sm:grid-rows-1 sm:grid-cols-[minmax(0,1fr)_auto]"
            style={{ background: side === 1 ? BROADCAST.row1 : BROADCAST.row2 }}
          >
            {/* Player colour stripe */}
            <span
              aria-hidden
              className="absolute left-[1.1vw] top-[14%] bottom-[14%] w-[0.9vw] min-w-[5px] rounded-full"
              style={{ background: side === 1 ? BROADCAST.stripe1 : BROADCAST.stripe2 }}
            />

            {/* Name, serve marker, games */}
            <div className="col-span-2 sm:col-span-1 min-w-0 flex flex-col justify-center gap-[1.4dvh]">
              <div className="flex items-center gap-[1.4vw] min-w-0">
                {serving ? (
                  <span
                    title="Serving"
                    aria-label="Serving"
                    className="shrink-0 rounded-full"
                    style={{
                      width: 'clamp(14px, 2.4vw, 34px)',
                      height: 'clamp(14px, 2.4vw, 34px)',
                      background: `radial-gradient(circle at 35% 35%, #f4ff8a, ${BROADCAST.ball} 60%, #93b81a)`,
                      boxShadow: `0 0 18px ${BROADCAST.ball}99`
                    }}
                  />
                ) : null}
                <div
                  className="min-w-0 flex-1 uppercase leading-[0.95] text-white line-clamp-2 break-words"
                  style={{ ...DISPLAY, fontSize: nameSize(s.nameText, size, s.singleLine), letterSpacing: '0.02em' }}
                >
                  {typeof s.name === 'string' ? pairLines(s.name).map((line, i) => (
                    <span key={i} className="block">
                      {line}
                    </span>
                  )) : s.name}
                </div>
              </div>
              <div className="flex items-center gap-[1vw] flex-wrap">
                {boxes ? (
                  Array.from({ length: boxes }, (_, i) => (
                    <span
                      key={i}
                      className="rounded-[4px] border-[3px]"
                      style={{
                        width: 'clamp(14px, 2.6vw, 34px)',
                        height: 'clamp(14px, 2.6vw, 34px)',
                        ...(i < won
                          ? { background: BROADCAST.ball, borderColor: BROADCAST.ball }
                          : { borderColor: 'rgba(255,255,255,0.35)' })
                      }}
                    />
                  ))
                ) : null}
                <span className="text-white/70 font-black uppercase tracking-[0.2em]" style={{ fontSize: 'clamp(0.7rem, 1.4vw, 1.1rem)' }}>
                  {boxes ? `${won} ${won === 1 ? 'game' : 'games'}` : `Games ${won}`}
                </span>
                {serving ? (
                  <span className="font-black uppercase tracking-[0.2em]" style={{ color: BROADCAST.ball, fontSize: 'clamp(0.7rem, 1.4vw, 1.1rem)' }}>
                    · Serving
                  </span>
                ) : onSetServer && showServing ? (
                  <button
                    type="button"
                    onClick={() => onSetServer(side)}
                    className="rounded-md border border-white/25 bg-white/10 px-2 py-1 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-white/80 active:scale-95"
                  >
                    Set serve
                  </button>
                ) : null}
              </div>
            </div>

            {/* Point tile (+ buttons) */}
            <div className="col-span-2 sm:col-span-1 flex h-full min-h-0 items-stretch justify-end gap-[1.2vw] sm:h-[84%]">
              <div
                className="relative flex-1 sm:flex-none min-h-0 grid place-items-center rounded-[1.2vw] overflow-hidden"
                style={{
                  width: controls ? 'clamp(9rem, 24vw, 22rem)' : 'clamp(10rem, 30vw, 30rem)',
                  containerType: 'size',
                  background: golden ? '#191408' : lit ? BROADCAST.ball : BROADCAST.tile,
                  boxShadow: golden ? `inset 0 0 0 3px ${BROADCAST.gold}` : lit ? `0 0 34px ${BROADCAST.ball}55` : undefined,
                  color: '#0f1216'
                }}
              >
                {golden ? (
                  <span
                    className="flex flex-col items-center leading-[0.9] animate-pulse"
                    style={{ ...DISPLAY, color: BROADCAST.gold, fontSize: 'min(40cqh, 26cqw)' }}
                  >
                    <span>Golden</span>
                    <span>Point</span>
                  </span>
                ) : (
                  <span
                    className="leading-none tabular-nums"
                    style={{ ...DISPLAY, fontSize: `min(92cqh, ${(150 / Math.max(2, s.point.length)).toFixed(1)}cqw)`, paddingTop: '0.06em' }}
                  >
                    {s.point}
                  </span>
                )}
              </div>
              {controls ? (
                <div className="grid w-[clamp(4.5rem,13vw,10rem)] grid-rows-[2fr_1fr] gap-[1.2dvh]">
                  <button
                    type="button"
                    onClick={() => onPlus?.(side)}
                    disabled={plusDisabled}
                    aria-label={`Point to ${s.nameText}`}
                    className="rounded-[1.2vw] font-black leading-none active:scale-95 disabled:opacity-35"
                    style={{ background: BROADCAST.ball, color: '#0f1216', fontSize: 'clamp(2rem, 5.5vw, 4.5rem)' }}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => onMinus?.(side)}
                    aria-label={`Undo point for ${s.nameText}`}
                    className="rounded-[1.2vw] bg-white/10 text-white font-black leading-none active:scale-95"
                    style={{ fontSize: 'clamp(1.5rem, 3.5vw, 2.75rem)' }}
                  >
                    −
                  </button>
                </div>
              ) : null}
            </div>
          </section>
        );
      })}
    </main>
  );
}

/** Long names and pairs step down so they fit in two lines beside the score. */
function nameSize(name: string, size: 'md' | 'lg', singleLine = false): string {
  const n = (name || '').length;
  if (singleLine) {
    // One line in roughly half the screen width.
    const fit = 50 / (Math.max(6, n) * 0.42);
    return `clamp(1.4rem, min(${Math.min(size === 'lg' ? 10 : 9, fit).toFixed(2)}vw, ${size === 'lg' ? 14 : 12}dvh), 12rem)`;
  }
  const longest = Math.max(4, ...(name || '').split(/\s+/).map((w) => w.length));
  // Bebas Neue is narrow (~0.42em per capital), so names can run large.
  const base = size === 'lg' ? 10 : 9;
  const byLength = n <= 14 ? base : n <= 22 ? base * 0.82 : base * 0.66;
  const byWord = 58 / (longest * 0.42);
  return `clamp(1.9rem, min(${Math.min(byLength, byWord).toFixed(2)}vw, ${size === 'lg' ? 14 : 12}dvh), 12rem)`;
}

/** "A & B" → ["A", "& B"], so a pair breaks between partners; a single name stays whole. */
function pairLines(name: string): string[] {
  const parts = name.split(/\s+&\s+/).filter(Boolean);
  return parts.length > 1 ? parts.map((p, i) => (i === 0 ? p : `& ${p}`)) : [name];
}
