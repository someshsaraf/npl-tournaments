import type { ReactNode } from 'react';
import type { MatchState } from '../data/tournamentData';
import { COURT } from '../utils/tennisCourtTheme';

/**
 * One half of the tennis score screen, drawn like a court: green (side 1)
 * or hard-court blue (side 2) with white court lines, the player's name,
 * their games as dots, and the point score in optic yellow. Used by the
 * court scoreboard, the scorer tablet and the admin score desk so all three
 * look the same.
 */
export function TennisCourtSide({
  match,
  side,
  name,
  team,
  serving,
  nameFontSize,
  pointFontSize,
  children,
  topSlot,
  cornerSlot,
  size = 'md'
}: {
  match: MatchState;
  side: 1 | 2;
  name: string;
  /** Team / club line shown above the name when it differs from it. */
  team?: string;
  serving: boolean;
  nameFontSize: string;
  pointFontSize: string;
  /** The point text ("40", "Ad", GOLDEN POINT…). */
  children: ReactNode;
  /** Centred above the name (e.g. the SERVING badge). */
  topSlot?: ReactNode;
  /** Top-right corner on tablets / TVs, above the name on phones. */
  cornerSlot?: ReactNode;
  size?: 'md' | 'lg';
}) {
  const surface = side === 1 ? COURT.green : COURT.blue;
  return (
    <section
      className="relative flex flex-col min-h-0 min-w-0 overflow-hidden"
      style={{ background: serving ? surface.serving : surface.base }}
    >
      {/* Court lines: outer line and the two singles sidelines. */}
      <div aria-hidden className="pointer-events-none absolute inset-2 sm:inset-3 rounded-sm border-2 border-white/25" />
      <div aria-hidden className="pointer-events-none absolute inset-y-2 sm:inset-y-3 left-[11%] border-l-2 border-white/10" />
      <div aria-hidden className="pointer-events-none absolute inset-y-2 sm:inset-y-3 right-[11%] border-r-2 border-white/10" />
      {serving ? (
        <div aria-hidden className="pointer-events-none absolute inset-2 sm:inset-3 rounded-sm ring-4 ring-[#e4ff3a]/60" />
      ) : null}

      <div className="relative z-10 shrink-0 px-4 sm:px-6 pt-4 sm:pt-5 flex flex-col items-center gap-1.5 sm:gap-2 text-center">
        {cornerSlot ? (
          <div className="order-first flex justify-center sm:absolute sm:right-5 sm:top-5">{cornerSlot}</div>
        ) : null}
        {topSlot}
        {team && team !== name ? (
          <p className="max-w-full truncate px-10 text-sm sm:text-base md:text-lg font-bold uppercase tracking-wide text-white/75">
            {team}
          </p>
        ) : null}
        <p
          className="w-full font-black text-white leading-[1.05] line-clamp-2 break-words px-1 sm:px-14 drop-shadow-[0_3px_10px_rgba(0,0,0,0.55)]"
          style={{ fontSize: nameFontSize }}
        >
          {name}
        </p>
        <GamesDots match={match} side={side} size={size} />
      </div>

      <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        <span
          className="font-black font-mono tabular-nums leading-none select-none"
          style={{ fontSize: pointFontSize, color: COURT.ball, textShadow: '0 6px 28px rgba(0,0,0,0.45)' }}
        >
          {children}
        </span>
      </div>
    </section>
  );
}

/** "GAMES ●●○○ 2": dots for a race (up to 8 games), the count for a full set. */
function GamesDots({ match, side, size }: { match: MatchState; side: 1 | 2; size: 'md' | 'lg' }) {
  const t = match.tennis;
  if (!t) return null;
  const won = side === 1 ? t.gamesWon1 : t.gamesWon2;
  const target = t.rules.gamesTarget;
  const dots = t.rules.format === 'race' && target > 0 && target <= 8;
  const dot = size === 'lg' ? 'size-3.5 sm:size-5' : 'size-3 sm:size-4';
  return (
    <div className="flex items-center gap-2 sm:gap-2.5 rounded-full bg-black/25 px-3 py-1" aria-label={`Games ${won}`}>
      <span
        className={`font-black uppercase tracking-[0.25em] text-white/70 ${size === 'lg' ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'}`}
      >
        Games
      </span>
      {dots
        ? Array.from({ length: target }, (_, i) => (
            <span
              key={i}
              className={`${dot} rounded-full border-2`}
              style={i < won ? { background: COURT.ball, borderColor: COURT.ball } : { borderColor: 'rgba(255,255,255,0.45)' }}
            />
          ))
        : null}
      <span className={`font-black font-mono text-white ${size === 'lg' ? 'text-xl sm:text-3xl' : 'text-lg sm:text-2xl'}`}>{won}</span>
    </div>
  );
}

/** The net between the two halves. */
export function TennisNet() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 z-20 -translate-x-1/2 flex flex-col items-center">
      <div className="h-full w-1.5 sm:w-2 bg-white/85 shadow-[0_0_12px_rgba(0,0,0,0.5)]" />
    </div>
  );
}
