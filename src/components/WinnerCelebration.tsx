import type { ReactNode } from 'react';
import type { GameScore } from '../data/tournamentData';
import { formatWinnerFirstScore } from '../utils/matchState';
import { Link } from 'react-router-dom';
import { FireworksCanvas } from './FireworksCanvas';

type WinnerCelebrationProps = {
  winnerName: string;
  /** Losing side display name — shown under the winner */
  opponentName?: string;
  scoreLabel: string;
  onDismiss: () => void;
  /** Optional save action shown on the celebration screen */
  onSave?: () => void;
  isSaving?: boolean;
  alreadySaved?: boolean;
  /** Open the new-match form after a finished game */
  onNewMatch?: () => void;
  /** Continue to next game in a best-of-3 series */
  onNextGame?: () => void;
  /**
   * Scorer after the match: no Continue — the winner screen stays until the
   * next match is started from the admin Live page, then clears by itself.
   */
  waitForNextMatch?: boolean;
  /** Scorer tablet: only the winner, "def." opponent and the score — no buttons or extra lines. */
  minimal?: boolean;
  /** A link shown under the buttons (e.g. back to the admin Live tab) instead of the waiting note. */
  backLink?: { to: string; label: string };
  /** Larger type for audience /score displays */
  variant?: 'default' | 'audience';
  /** Optional subtitle (e.g. series status) */
  subtitle?: string;
  /**
   * Best-of-3 finished game scores — when provided (1–3 entries), shown as
   * large G1/G2/G3 instead of a single last-game score.
   */
  gameScores?: GameScore[];
  /** Series games won label, e.g. "2-1" */
  seriesLabel?: string;
  /** Match/series winner (1|2) — their games get a distinct background */
  matchWinner?: 1 | 2 | null;
  /** Extra links/actions under the primary buttons (e.g. Schedule / Rules / Admin) */
  extraActions?: ReactNode;
  /** Finals series win — champion chrome + gold fireworks */
  isFinal?: boolean;
};

/**
 * Full-viewport winner banner with canvas fireworks.
 * Audience variant: single vertical stack (label → winner → def. → score → actions)
 * so text never overlaps; opaque backdrop hides the live scoreboard.
 *
 * Concurrency: mount-local only; fireworks cleaned up on unmount.
 * Input validation: trims strings; ignores malformed game score entries.
 */
/** "Anand Veerasangaiah & Kshounis Bera" → ["Anand Veerasangaiah", "& Kshounis Bera"]; a single name stays one entry. */
function pairLines(name: string): string[] {
  const parts = name.split(/\s+&\s+/).filter(Boolean);
  return parts.length > 1 ? parts.map((p, i) => (i === 0 ? p : `& ${p}`)) : [name];
}

export function WinnerCelebration({
  winnerName,
  opponentName,
  scoreLabel,
  onDismiss,
  waitForNextMatch = false,
  minimal = false,
  backLink,
  onSave,
  isSaving = false,
  alreadySaved = false,
  onNewMatch,
  onNextGame,
  variant = 'default',
  subtitle,
  gameScores,
  seriesLabel,
  matchWinner,
  extraActions,
  isFinal = false
}: WinnerCelebrationProps) {
  const safeName =
    typeof winnerName === 'string' && winnerName.trim() ? winnerName.trim() : 'Winner';
  const safeOpponent =
    typeof opponentName === 'string' && opponentName.trim() ? opponentName.trim() : '';
  const safeScore =
    typeof scoreLabel === 'string' && scoreLabel.trim() ? scoreLabel.trim() : '—';
  const safeSubtitle =
    typeof subtitle === 'string' && subtitle.trim() ? subtitle.trim() : '';
  const safeSeries =
    typeof seriesLabel === 'string' && seriesLabel.trim() ? seriesLabel.trim() : '';
  const bo3Scores = Array.isArray(gameScores)
    ? gameScores.filter(
        (g) =>
          g &&
          Number.isFinite(g.score1) &&
          Number.isFinite(g.score2)
      )
    : [];
  const showBo3Games = bo3Scores.length > 0;
  const canSaveOrShare = typeof onSave === 'function';
  const canNewMatch = typeof onNewMatch === 'function';
  const canNextGame = typeof onNextGame === 'function';
  const audience = variant === 'audience';
  const finals = isFinal === true;
  // Audience /score: hall-scale type. BO3 needs big name + big G1–G3 together.
  const titleSize = audience
    ? finals
      ? 'clamp(1.35rem, 3.4vw, 2.25rem)'
      : 'clamp(1.25rem, 3.2vw, 2rem)'
    : minimal
      ? 'clamp(1rem, min(2.6vw, 3.6dvh), 2.25rem)'
      : 'clamp(0.85rem, 2.5vw, 1.25rem)';
  const nameSize = audience
    ? showBo3Games
      ? 'clamp(4.5rem, min(15vw, 22dvh), 11rem)'
      : 'clamp(5rem, min(16vw, 24dvh), 12rem)'
    : minimal
      ? 'clamp(4rem, min(24vw, 34dvh), 22rem)'
      : showBo3Games
        ? 'clamp(3.5rem, min(20vw, 26dvh), 12rem)'
        : 'clamp(4rem, min(22vw, 32dvh), 14rem)';
  // Long names and pairs are sized to fit: a pair ("A & B") goes on two
  // lines, one partner per line; a long single name may wrap to two. The
  // font is set by the longest line's width and by the height the lines
  // need, so the name, opponent, score and buttons all stay on screen.
  // Short pairs ("Anand & Kshounis") stay on one line; long ones split at "&".
  const nameParts = safeName.length > 18 ? pairLines(safeName) : [safeName];
  const nameLen = safeName.length;
  const longestWord = Math.max(4, ...safeName.split(/\s+/).map((w) => w.length));
  const longestLine =
    nameParts.length > 1
      ? Math.max(longestWord, ...nameParts.map((l) => l.length))
      : nameLen > 12
        ? Math.max(longestWord, Math.ceil(nameLen / 2) + 1)
        : Math.max(4, nameLen);
  const nameLines = nameParts.length > 1 ? nameParts.length : nameLen > 12 ? 2 : 1;
  const nameFit = `${((audience ? 88 : minimal ? 92 : 86) / (longestLine * 0.6)).toFixed(2)}vw`;
  // The minimal screen (scorer) has no buttons, so the name and score get the room.
  const nameHeight = minimal
    ? nameLines === 1 ? '30dvh' : nameLines === 2 ? '17dvh' : '11dvh'
    : nameLines === 1 ? (audience ? '24dvh' : '26dvh') : nameLines === 2 ? (audience ? '13dvh' : '10.5dvh') : audience ? '9dvh' : '7.5dvh';
  const fittedNameSize = `min(${nameSize}, ${nameFit}, ${nameHeight})`;
  // A two-line name takes room from the score.
  const fittedScoreSize =
    nameLines >= 2
      ? audience
        ? 'clamp(4.5rem, min(24vw, 22dvh), 14rem)'
        : minimal
          ? 'min(clamp(4rem, 30vw, 26rem), 32dvh)'
          : 'min(clamp(3rem, 14vw, 9rem), 13dvh)'
      : null;
  // "DEF. Opponent": sized by its length too (up to two lines).
  const oppChars = safeOpponent.length + 5;
  const oppPerLine = oppChars > 18 ? Math.ceil(oppChars / 2) + 2 : oppChars;
  const oppFit = `${((audience ? 80 : 86) / (oppPerLine * 0.58)).toFixed(2)}vw`;
  const opponentSize = audience
    ? `min(clamp(1.35rem, min(4.2vw, 5.5dvh), 2.5rem), ${oppFit})`
    : minimal
      ? `min(clamp(2rem, min(10vw, 16dvh), 9rem), ${oppFit}, ${oppChars > 18 ? '8dvh' : '14dvh'}, calc(${fittedNameSize} * 0.6))`
      : showBo3Games
      ? `min(clamp(1.75rem, min(9vw, 12dvh), 5rem), ${oppFit}, ${oppChars > 18 ? '6dvh' : '12dvh'}, calc(${fittedNameSize} * 0.7))`
      : `min(clamp(2rem, min(10vw, 14dvh), 6rem), ${oppFit}, ${oppChars > 18 ? '6.5dvh' : '13dvh'}, calc(${fittedNameSize} * 0.7))`;
  const scoreSize = audience
    ? 'clamp(7rem, min(28vw, 34dvh), 16rem)'
    : minimal
      ? 'min(clamp(4rem, 34vw, 32rem), 42dvh)'
      : 'min(clamp(3rem, 14vw, 9rem), 22dvh)';
  const gameScoreSize = audience
    ? 'clamp(3.75rem, min(16vw, 20dvh), 9rem)'
    : 'clamp(1.75rem, min(11vw, 12dvh), 4.5rem)';
  const gameLabelSize = audience
    ? 'clamp(1rem, 2.4vw, 1.5rem)'
    : 'clamp(0.65rem, 1.5vw, 0.9rem)';
  const seriesSize = audience
    ? 'clamp(1.5rem, 3.5vw, 2.5rem)'
    : undefined;

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden"
      style={{
        // Fully opaque — never show live scoreboard through the celebration.
        background: audience || minimal
          ? finals
            ? 'radial-gradient(ellipse at center, #1c1408 0%, #020617 72%)'
            : '#020617'
          : 'radial-gradient(ellipse at center, rgba(15,23,42,0.72) 0%, rgba(2,6,23,0.94) 70%)',
        boxShadow: finals ? 'inset 0 0 0 3px rgba(245,158,11,0.5)' : undefined
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-celebration-title"
    >
      <FireworksCanvas palette={finals ? 'gold' : 'default'} intensity={finals ? 1.45 : 1} />

      <div
        className={
          audience
            ? 'relative z-10 flex h-full w-full max-w-[min(98vw,72rem)] flex-col items-center justify-center gap-2 sm:gap-3 px-3 sm:px-6 py-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-center'
            : 'relative z-10 flex max-h-full w-full flex-col items-center justify-center-safe gap-[min(1.5rem,2.2dvh)] overflow-y-auto px-4 py-[max(0.75rem,env(safe-area-inset-top))] text-center max-w-[96vw]'
        }
      >
        {finals ? (
          <p
            className="shrink-0 font-black uppercase tracking-[0.4em] text-amber-200/90"
            style={{ fontSize: 'clamp(0.7rem, 1.8vw, 1.1rem)' }}
          >
            NPL 2026 · Final
          </p>
        ) : null}
        <p
          className={`shrink-0 font-black uppercase tracking-[0.35em] ${
            finals ? 'text-amber-300' : 'text-amber-300'
          }`}
          style={{
            fontSize: titleSize,
            animation: 'winner-pulse 1.4s ease-in-out infinite',
            textShadow: finals ? '0 0 24px rgba(245,158,11,0.55)' : undefined
          }}
        >
          {finals ? 'Champion' : 'Winner'}
        </p>

        <h1
          id="winner-celebration-title"
          className="shrink-0 w-full font-black text-white leading-[1.02] px-1"
          style={{
            fontSize: fittedNameSize,
            textShadow: finals
              ? '0 0 56px rgba(245,158,11,0.6), 0 6px 28px rgba(0,0,0,0.65)'
              : '0 0 48px rgba(52,211,153,0.55), 0 6px 28px rgba(0,0,0,0.65)',
            animation: 'winner-pop 0.7s cubic-bezier(0.22, 1.2, 0.36, 1) both',
            display: audience ? '-webkit-box' : 'block',
            WebkitLineClamp: audience ? 3 : undefined,
            WebkitBoxOrient: audience ? ('vertical' as const) : undefined,
            overflow: audience ? 'hidden' : undefined
          }}
        >
          {nameParts.length > 1
            ? nameParts.map((line, i) => (
                <span key={i} className="block">
                  {line}
                </span>
              ))
            : safeName}
        </h1>

        {safeOpponent ? (
          <p
            className="shrink-0 w-full max-w-[92vw] font-semibold text-slate-300 leading-snug px-2"
            style={{
              fontSize: opponentSize,
              textShadow: '0 2px 12px rgba(0,0,0,0.8)',
              display: audience ? '-webkit-box' : 'block',
              WebkitLineClamp: audience ? 2 : undefined,
              WebkitBoxOrient: audience ? ('vertical' as const) : undefined,
              overflow: audience ? 'hidden' : undefined
            }}
          >
            <span className="uppercase tracking-[0.18em] text-amber-300/90 font-black mr-2">
              def.
            </span>
            {safeOpponent}
          </p>
        ) : null}

        {showBo3Games ? (
          <div
            className="shrink-0 flex w-full max-w-[min(98vw,80rem)] items-stretch justify-center gap-2 sm:gap-4"
            aria-label={`Game scores ${bo3Scores.map((g, i) => `G${i + 1} ${g.score1}-${g.score2}`).join(', ')}`}
          >
            {[0, 1, 2].map((i) => {
              const g = bo3Scores[i];
              const filled = !!g;
              const winnerSide =
                matchWinner === 1 || matchWinner === 2 ? matchWinner : null;
              const wonByMatchWinner =
                filled && winnerSide !== null && g.winner === winnerSide;
              const wonByOther =
                filled && winnerSide !== null && g.winner !== winnerSide;

              return (
                <div
                  key={`win-g${i + 1}`}
                  className={`flex min-w-0 flex-1 flex-col items-center justify-center rounded-2xl border px-2 py-3 sm:px-4 sm:py-5 ${
                    wonByMatchWinner
                      ? 'border-emerald-400 bg-emerald-500/30 shadow-lg shadow-emerald-500/25'
                      : wonByOther
                        ? 'border-slate-600/60 bg-slate-900/40 opacity-70'
                        : filled
                          ? 'border-amber-400/50 bg-slate-950/50'
                          : 'border-slate-700/40 bg-slate-950/20 opacity-35'
                  }`}
                  style={{
                    animation: filled
                      ? `winner-pop 0.7s ${0.08 + i * 0.1}s cubic-bezier(0.22, 1.2, 0.36, 1) both`
                      : undefined
                  }}
                >
                  <span
                    className={`font-black uppercase tracking-[0.2em] ${
                      wonByMatchWinner ? 'text-emerald-200' : 'text-slate-400'
                    }`}
                    style={{ fontSize: gameLabelSize }}
                  >
                    G{i + 1}
                    {wonByMatchWinner ? ' · W' : ''}
                  </span>
                  <span
                    className={`font-black font-mono tabular-nums leading-none ${
                      wonByMatchWinner
                        ? 'text-emerald-200'
                        : filled
                          ? 'text-amber-300'
                          : 'text-slate-600'
                    }`}
                    style={{
                      fontSize: gameScoreSize,
                      textShadow: filled
                        ? wonByMatchWinner
                          ? '0 0 36px rgba(52,211,153,0.55), 0 4px 16px rgba(0,0,0,0.5)'
                          : '0 0 36px rgba(251,191,36,0.45), 0 4px 16px rgba(0,0,0,0.5)'
                        : undefined
                    }}
                  >
                    {filled
                      ? formatWinnerFirstScore(g.score1, g.score2, g.winner)
                      : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p
            className="shrink-0 font-black font-mono tabular-nums text-amber-300 leading-none"
            style={{
              fontSize: fittedScoreSize ?? scoreSize,
              textShadow: '0 0 40px rgba(251,191,36,0.5), 0 4px 20px rgba(0,0,0,0.5)',
              animation: 'winner-pop 0.7s 0.12s cubic-bezier(0.22, 1.2, 0.36, 1) both'
            }}
          >
            {safeScore}
          </p>
        )}

        {safeSeries && !minimal ? (
          <p
            className={`shrink-0 font-black tracking-wide ${
              finals ? 'text-amber-300' : 'text-emerald-300'
            }`}
            style={{ fontSize: seriesSize ?? undefined }}
          >
            Games {safeSeries}
          </p>
        ) : null}
        {safeSubtitle && !showBo3Games && !minimal ? (
          <p className="shrink-0 text-xs sm:text-sm font-bold text-slate-300 max-w-[92vw] text-center px-2">
            {safeSubtitle}
          </p>
        ) : null}

        {minimal ? null : (
        <div
          className={
            audience
              ? 'mt-2 flex shrink-0 flex-wrap items-center justify-center gap-3'
              : 'mt-6 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3 w-full max-w-lg'
          }
        >
          {canNextGame && (
            <button
              type="button"
              onClick={onNextGame}
              disabled={isSaving}
              className="rounded-2xl bg-amber-400 text-slate-950 font-black text-sm sm:text-base px-8 py-3.5 active:scale-95 shadow-lg shadow-amber-400/30 disabled:opacity-50"
            >
              Next Game
            </button>
          )}
          {/* Results save automatically; this only appears if that save failed. */}
          {canSaveOrShare && !alreadySaved && (
            <button
              type="button"
              onClick={onSave}
              disabled={isSaving}
              className="rounded-2xl bg-emerald-500 text-slate-950 font-black text-sm sm:text-base px-8 py-3.5 active:scale-95 shadow-lg shadow-emerald-500/30 disabled:opacity-50"
            >
              {isSaving ? 'Saving…' : 'Save Result'}
            </button>
          )}
          {canNewMatch && (
            <button
              type="button"
              onClick={onNewMatch}
              disabled={isSaving}
              className="rounded-2xl bg-violet-500 text-slate-950 font-black text-sm sm:text-base px-8 py-3.5 active:scale-95 shadow-lg shadow-violet-500/30 disabled:opacity-50"
            >
              New Match
            </button>
          )}
          {/* Court scoreboard (/score): fireworks hold until the next match starts — no dismiss. */}
          {!audience && !waitForNextMatch ? (
            <button
              type="button"
              onClick={onDismiss}
              disabled={isSaving}
              className={
                audience
                  ? 'rounded-xl bg-slate-800/90 text-white font-bold text-xs sm:text-sm px-5 py-2.5 border border-slate-600 active:scale-95 disabled:opacity-50'
                  : 'rounded-2xl bg-slate-800 text-white font-black text-sm sm:text-base px-8 py-3.5 border border-slate-600 active:scale-95 disabled:opacity-50'
              }
            >
              Continue
            </button>
          ) : audience ? (
            <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-amber-200/80 text-center">
              Holding for next match
            </p>
          ) : backLink ? (
            <Link
              to={backLink.to}
              className="rounded-2xl border border-slate-500 bg-slate-800/80 px-8 py-3.5 text-sm sm:text-base font-black text-white active:scale-95"
            >
              {backLink.label}
            </Link>
          ) : null}
        </div>
        )}
        {extraActions && !minimal ? (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 w-full max-w-lg px-2">
            {extraActions}
          </div>
        ) : null}
      </div>

      <style>{`
        @keyframes winner-pop {
          from { opacity: 0; transform: scale(0.72) translateY(18px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes winner-pulse {
          0%, 100% { opacity: 0.7; letter-spacing: 0.35em; }
          50% { opacity: 1; letter-spacing: 0.45em; }
        }
      `}</style>
    </div>
  );
}

export default WinnerCelebration;
