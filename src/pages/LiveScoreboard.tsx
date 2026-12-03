import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ref, onValue } from '../lib/realtime';
import { db, liveMatchPath } from '../db';
import { useRouteSport } from '../hooks/useRouteSport';
import { CourtWaitingScreen } from '../components/CourtWaitingScreen';
import { INITIAL_MATCH, isFinalStage } from '../data/tournamentData';
import type { MatchState } from '../data/tournamentData';
import {
  formatGameScoresLine,
  formatGamesWonLabel,
  formatWinnerFirstScore,
  hasGameWinner,
  hasSeriesWinner,
  normalizeMatchState
} from '../utils/matchState';
import {
  enterNativeFullscreen,
  exitNativeFullscreen,
  isElementNativeFullscreen,
  setBodyScrollLocked,
  subscribeFullscreenChange
} from '../utils/fullscreen';
import { ServeRacket } from '../components/ServeRacket';
import { ServingBadge } from '../components/ServingBadge';
import { BrandBanner } from '../components/BrandBanner';
import { WinnerCelebration } from '../components/WinnerCelebration';
import { BetweenMatchAd } from '../components/BetweenMatchAd';
import { SeriesScoreStrip } from '../components/SeriesScoreStrip';
import { useMatchAnnouncer } from '../hooks/useMatchAnnouncer';
import { useBetweenMatchAd } from '../hooks/useBetweenMatchAd';
import { useVictoryJingle } from '../hooks/useVictoryJingle';
import { VictoryJinglePlayer } from '../components/VictoryJinglePlayer';
import { useScoreDaypartAds } from '../hooks/useScoreDaypartAds';
import { ScoreDaypartAdPlayer } from '../components/ScoreDaypartAdPlayer';
import { isGoldenPoint } from '../utils/scoring';
import {
  formatTennisPointLabel,
  isTennisDeuce,
  isTennisGoldenPointActive,
  isTennisTiebreak,
  tennisDeuceLabel,
  tennisGameJustWon,
  tennisMatchPoint
} from '../utils/tennisScoring';
import { TennisPointText } from '../components/TennisPointText';
import { TennisCourtSide, TennisNet } from '../components/TennisCourtSide';
import { COURT } from '../utils/tennisCourtTheme';
import { goldenPointFontSize } from '../utils/tennisScoring';
import {
  formatTennisGameLogLine,
  formatTennisGamesLabel,
  formatTennisStageLabel
} from '../utils/tennisMatchState';
import { TennisScoreDisplay } from '../components/TennisScoreDisplay';

/**
 * Full-viewport audience scoreboard (/score).
 * Large type for viewing from a distance; read-only the data store sync.
 * Concurrency: single onValue subscription; no shared mutable globals.
 */
/** Score text sized to its half of the screen: "40" stays huge, "Deuce" / "Ad" shrink to fit. */
function fitScore(text: string, cap: string): string {
  const len = Math.max(2, text.length);
  return `min(${cap}, ${(42 / (len * 0.62)).toFixed(2)}vw)`;
}

/**
 * Player/pair names sit above the score in their own row (never over the
 * digits). Long names step down in size and may wrap to two lines rather
 * than being cut off.
 */
function nameFontSize(name: string): string {
  const n = (name || '').length;
  const base = n <= 12 ? 'clamp(1.75rem, 5.5vw, 4.25rem)' : n <= 20 ? 'clamp(1.5rem, 4.2vw, 3.5rem)' : 'clamp(1.3rem, 3.3vw, 2.75rem)';
  // Each side is half the screen wide: keep the longest word on one line.
  const longest = Math.max(4, ...(name || '').split(/\s+/).map((w) => w.length));
  return `min(${base}, ${(34 / (longest * 0.62)).toFixed(2)}vw)`;
}

export const LiveScoreboard: React.FC = () => {
  const sport = useRouteSport();
  const [match, setMatch] = useState<MatchState>(INITIAL_MATCH);
  /** null until the first live snapshot arrives; then whether a match exists. */
  const [hasLiveData, setHasLiveData] = useState<boolean | null>(null);
  const [celebration, setCelebration] = useState<{
    winnerName: string;
    opponentName: string;
    scoreLabel: string;
    subtitle: string;
    gameScores: { score1: number; score2: number; winner: 1 | 2 }[];
    seriesLabel: string;
    matchWinner: 1 | 2 | null;
  } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssImmersive, setCssImmersive] = useState(false);
  const promptedKeyRef = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cssImmersiveRef = useRef(false);
  const { audioEnabled, speechSupported, enableAudio, disableAudio } = useMatchAnnouncer(match);
  const { showAd, currentAd, dismissAd } =
    useBetweenMatchAd(match);

  /**
   * /score keeps the winner's fireworks up until the next match starts, so no
   * between-match ad takes over after the victory jingle.
   */
  const handleJingleEnded = useCallback(() => {}, []);

  const isFinalMatch = isFinalStage(match.stage);

  const { embedSrc: victoryJingleSrc, stopJingle } = useVictoryJingle({
    seriesOver: hasSeriesWinner(match) && !isFinalMatch,
    celebrationVisible:
      Boolean(celebration) && hasSeriesWinner(match) && !isFinalMatch,
    matchId: match.currentMatchId,
    onJingleEnded: handleJingleEnded
  });
  const { active: daypartAdsActive, ads: daypartAds } = useScoreDaypartAds();
  /** Finals: no daypart ads, no between-match ads, no victory music. */
  const allowAdsAndMusic = !isFinalMatch;

  useEffect(() => {
    const matchRef = ref(db, liveMatchPath(sport));
    const unsubscribe = onValue(matchRef, (snapshot) => {
      const data = snapshot.val();
      setHasLiveData(!!data);
      if (data) setMatch(normalizeMatchState(data));
    });
    return () => unsubscribe();
  }, [sport]);

  // The celebration stays until the next match starts (the effects below clear it then).

  useEffect(() => {
    const sync = () => {
      const root = rootRef.current;
      const native =
        isElementNativeFullscreen(root) ||
        isElementNativeFullscreen(document.documentElement);
      if (native) {
        cssImmersiveRef.current = false;
        setCssImmersive(false);
        setBodyScrollLocked(false);
        setIsFullscreen(true);
        return;
      }
      setIsFullscreen(cssImmersiveRef.current);
    };
    const unsub = subscribeFullscreenChange(sync);
    return () => {
      unsub();
      cssImmersiveRef.current = false;
      setBodyScrollLocked(false);
      void exitNativeFullscreen();
    };
  }, []);

  // Fireworks when a game ends (each game in BO3, or the match in BO1).
  useEffect(() => {
    if (!hasGameWinner(match)) {
      promptedKeyRef.current = null;
      setCelebration(null);
      return;
    }
    const key = `${match.currentMatchId}:g${match.gameNumber}:${match.score1}-${match.score2}:w${match.gameWinner}`;
    if (promptedKeyRef.current === key) return;
    promptedKeyRef.current = key;
    const side1 = match.player1 || match.teamA || 'Side A';
    const side2 = match.player2 || match.teamB || 'Side B';
    const winName = match.gameWinner === 1 ? side1 : side2;
    const oppName = match.gameWinner === 1 ? side2 : side1;
    const seriesOver = hasSeriesWinner(match);
    const gamesLine = formatGameScoresLine(match);
    const subtitle =
      match.bestOf === 3
        ? seriesOver
          ? `Match ${formatGamesWonLabel(match)}${gamesLine ? ` · ${gamesLine}` : ''}`
          : `Game won · Series ${formatGamesWonLabel(match)}${gamesLine ? ` · ${gamesLine}` : ''}`
        : '';
    const rawScores = Array.isArray(match.gameScores) ? match.gameScores : [];
    setCelebration({
      winnerName: winName,
      opponentName: oppName,
      scoreLabel: formatWinnerFirstScore(
        match.score1,
        match.score2,
        match.gameWinner
      ),
      subtitle,
      gameScores: match.bestOf === 3 ? rawScores : [],
      seriesLabel: match.bestOf === 3 ? formatGamesWonLabel(match) : '',
      matchWinner:
        match.matchWinner === 1 || match.matchWinner === 2
          ? match.matchWinner
          : seriesOver && (match.gameWinner === 1 || match.gameWinner === 2)
            ? match.gameWinner
            : null
    });
  }, [match]);

  // Tennis: celebrate only when the match (set / qualifier race) is decided —
  // individual games happen too often to celebrate each one.
  useEffect(() => {
    if (match.sport !== 'tennis') return;
    if (!hasSeriesWinner(match)) return;
    const key = `${match.currentMatchId}:tw${match.matchWinner}:${formatTennisGamesLabel(match)}`;
    if (promptedKeyRef.current === key) return;
    promptedKeyRef.current = key;
    const side1 = match.player1 || match.teamA || 'Side A';
    const side2 = match.player2 || match.teamB || 'Side B';
    const winName = match.matchWinner === 1 ? side1 : side2;
    const oppName = match.matchWinner === 1 ? side2 : side1;
    setCelebration({
      winnerName: winName,
      opponentName: oppName,
      scoreLabel: formatTennisGameLogLine(match) || formatTennisGamesLabel(match),
      subtitle: match.tennis ? `${formatTennisStageLabel(match.tennis.tennisStage)} won` : '',
      gameScores: [],
      seriesLabel: formatTennisGamesLabel(match),
      matchWinner: match.matchWinner
    });
  }, [match]);

  /**
   * Fullscreen the scoreboard root so scores stay visible.
   * Native API on desktop/Android/iPad; CSS immersive fallback (incl. iPhone).
   */
  const enterFullscreen = async (): Promise<void> => {
    const root = rootRef.current;
    if (!root) return;

    const mode = await enterNativeFullscreen(root);
    if (mode === 'native') {
      cssImmersiveRef.current = false;
      setCssImmersive(false);
      setBodyScrollLocked(false);
      setIsFullscreen(true);
      return;
    }

    cssImmersiveRef.current = true;
    setCssImmersive(true);
    setBodyScrollLocked(true);
    setIsFullscreen(true);
  };

  const exitFullscreen = async (): Promise<void> => {
    cssImmersiveRef.current = false;
    setCssImmersive(false);
    setBodyScrollLocked(false);
    await exitNativeFullscreen();
    setIsFullscreen(false);
  };

  const handleToggleFullscreen = () => {
    if (
      isFullscreen ||
      cssImmersiveRef.current ||
      isElementNativeFullscreen(rootRef.current)
    ) {
      void exitFullscreen();
      return;
    }
    void enterFullscreen();
  };

  const isTennis = match.sport === 'tennis';
  const activeServer = isTennis
    ? match.tennis?.server === 2
      ? 2
      : 1
    : match.server === 2
      ? 2
      : 1;
  const hasWinner = hasGameWinner(match);
  const seriesOver = hasSeriesWinner(match);
  const isFinal = isFinalMatch;
  const score1 = match.score1 ?? 0;
  const score2 = match.score2 ?? 0;
  const tennisDisplay1 = formatTennisPointLabel(
    match.tennis?.points1 ?? 0,
    match.tennis?.points2 ?? 0,
    !!match.tennis?.isTiebreak
  );
  const tennisDisplay2 = formatTennisPointLabel(
    match.tennis?.points2 ?? 0,
    match.tennis?.points1 ?? 0,
    !!match.tennis?.isTiebreak
  );
  const goldenActive = isTennis && isTennisGoldenPointActive(match);
  const gameWon = isTennis ? tennisGameJustWon(match) : null;
  const name1 = match.player1 || match.teamA || 'Side A';
  const name2 = match.player2 || match.teamB || 'Side B';
  const team1 = match.teamA || '';
  const team2 = match.teamB || '';
  const showWinnerTakeover = isTennis ? seriesOver : hasWinner;
  const winnerLabel = isTennis
    ? match.matchWinner === 1
      ? name1
      : name2
    : match.gameWinner === 1
      ? name1
      : name2;
  const opponentLabel = isTennis
    ? match.matchWinner === 1
      ? name2
      : name1
    : match.gameWinner === 1
      ? name2
      : name1;
  const showServing = isTennis ? !seriesOver : !hasWinner;
  const winnerFirstScore = formatWinnerFirstScore(score1, score2, match.gameWinner);
  const bo3GameScores =
    !isTennis && match.bestOf === 3 && Array.isArray(match.gameScores)
      ? match.gameScores.filter(
          (g) => g && Number.isFinite(g.score1) && Number.isFinite(g.score2)
        )
      : [];
  const showBo3Inline = bo3GameScores.length > 0;

  if (sport !== 'badminton' && hasLiveData !== true) {
    // Blank while loading, so the "next match" screen doesn't flash before the score.
    return hasLiveData === false ? <CourtWaitingScreen sport={sport} /> : <div className="fixed inset-0 bg-slate-950" />;
  }

  return (
    <div
      ref={rootRef}
      className={`${isTennis ? '' : 'bg-slate-950'} text-slate-100 font-sans overflow-hidden flex flex-col ${
        cssImmersive ? 'npl-live-immersive' : ''
      }`}
      style={{
        ...(isTennis ? { background: COURT.chrome } : {}),
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100dvh',
        maxHeight: '100dvh',
        ...(isFinal
          ? {
              boxShadow: 'inset 0 0 0 3px rgba(245, 158, 11, 0.55)'
            }
          : {})
      }}
    >
      {/* Brand — compact so scores dominate */}
      <div
        className={`shrink-0 flex flex-col items-center border-b ${isTennis ? 'bg-transparent' : 'bg-slate-950'} ${
          isFinal ? 'border-amber-500/40' : 'border-slate-800/80'
        }`}
        style={{
          paddingTop: 'max(0.25rem, env(safe-area-inset-top))',
          paddingBottom: '0.25rem'
        }}
      >
        <BrandBanner size="sm" />
        {isFinal ? (
          <p
            className="mt-0.5 font-black uppercase tracking-[0.35em] text-amber-300"
            style={{
              fontSize: 'clamp(0.65rem, 1.6vw, 0.95rem)',
              textShadow: '0 0 18px rgba(245,158,11,0.45)'
            }}
          >
            NPL 2026 · Final
          </p>
        ) : null}
      </div>

      {/* Match meta strip */}
      <header
        className={`shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 border-b ${isTennis ? 'bg-transparent' : 'bg-slate-950'} ${
          isFinal ? 'border-amber-500/35' : 'border-slate-800'
        }`}
        style={{
          paddingTop: '0.25rem',
          paddingBottom: '0.25rem',
          minHeight: '2.25rem'
        }}
      >
        <div className="min-w-0 overflow-hidden text-left">
          <span
            className={`text-sm sm:text-base md:text-lg font-bold tracking-wider uppercase truncate block ${
              isFinal ? 'text-amber-300' : isTennis ? 'text-white' : 'text-indigo-400'
            }`}
          >
            {match.category}
          </span>
          <span
            className={`text-xs sm:text-sm truncate block ${
              isFinal
                ? 'font-black uppercase tracking-[0.28em] text-amber-400/90'
                : 'text-slate-500'
            }`}
          >
            {isFinal ? 'Final' : match.stage}
          </span>
        </div>

        <div className="flex flex-col items-center justify-center gap-1 min-w-0">
          {isTennis && showWinnerTakeover && !celebration ? (
            <span className="text-sm sm:text-base md:text-lg font-black uppercase tracking-[0.2em] text-emerald-300">
              Match win
            </span>
          ) : isTennis && !showWinnerTakeover && gameWon ? (
            <span className="flex flex-col items-center gap-0.5">
              <span
                className={`font-black uppercase tracking-[0.18em] px-5 py-1.5 rounded-full border-2 shadow-lg ${
                  gameWon.golden
                    ? 'text-slate-950 bg-amber-400 border-amber-200 shadow-amber-500/50'
                    : 'text-slate-950 bg-emerald-400 border-emerald-200 shadow-emerald-500/40'
                }`}
                style={{ fontSize: 'clamp(0.9rem, 2.2vw, 1.6rem)' }}
              >
                {gameWon.golden ? 'Golden point won' : 'Game'}
              </span>
              <span className="text-sm sm:text-base md:text-lg font-black text-white truncate max-w-[40vw]">
                {gameWon.winner === 1 ? name1 : name2}
              </span>
              <span className="text-xs sm:text-sm font-mono font-bold text-amber-300/90">Games {formatTennisGamesLabel(match)}</span>
            </span>
          ) : isTennis && !showWinnerTakeover && tennisMatchPoint(match) ? (
            <span className="flex flex-col items-center gap-0.5">
              <span
                className="font-black uppercase tracking-[0.18em] text-white bg-rose-600 border-2 border-rose-300 px-5 py-1.5 rounded-full animate-pulse shadow-lg shadow-rose-500/50"
                style={{ fontSize: 'clamp(0.9rem, 2.2vw, 1.6rem)' }}
              >
                Match point
              </span>
              <span className="text-xs sm:text-sm font-bold text-rose-200 truncate max-w-[40vw]">
                {tennisMatchPoint(match) === 'both'
                  ? isTennisGoldenPointActive(match)
                    ? 'Golden point decides it'
                    : 'Next point wins'
                  : (tennisMatchPoint(match) === 1 ? match.player1 || match.teamA : match.player2 || match.teamB) ?? ''}
              </span>
            </span>
          ) : isTennis && !showWinnerTakeover && isTennisTiebreak(match) ? (
            <span className="text-sm sm:text-base font-black text-sky-300 bg-sky-500/20 border border-sky-400/50 px-4 py-1.5 rounded-full animate-pulse">
              TIEBREAK
            </span>
          ) : isTennis && !showWinnerTakeover && isTennisGoldenPointActive(match) ? (
            <span className="text-sm sm:text-base font-black text-amber-300 bg-amber-500/20 border border-amber-400/50 px-4 py-1.5 rounded-full animate-pulse">
              GOLDEN POINT
            </span>
          ) : isTennis && !showWinnerTakeover && isTennisDeuce(match) ? (
            <span className="text-sm sm:text-base font-black text-red-400 bg-red-500/20 border border-red-500/50 px-4 py-1.5 rounded-full animate-pulse">
              {tennisDeuceLabel(match)}
            </span>
          ) : isTennis && !showWinnerTakeover ? (
            <span className="text-sm sm:text-base font-mono text-amber-300/90 font-bold">
              Games {formatTennisGamesLabel(match)}
            </span>
          ) : hasWinner && !celebration ? (
            <span
              className={`text-sm sm:text-base md:text-lg font-black uppercase tracking-[0.2em] ${
                isFinal && seriesOver ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {seriesOver ? (isFinal ? 'Champion' : 'Match win') : 'Game win'}
            </span>
          ) : !hasWinner && isGoldenPoint(match) ? (
            <span className="text-sm sm:text-base font-black text-amber-300 bg-amber-500/20 border border-amber-400/50 px-4 py-1.5 rounded-full animate-pulse">
              GOLDEN POINT
            </span>
          ) : !hasWinner && match.deuceActive ? (
            <span className="text-sm sm:text-base font-black text-red-400 bg-red-500/20 border border-red-500/50 px-4 py-1.5 rounded-full animate-pulse">
              DEUCE
            </span>
          ) : !hasWinner && match.bestOf === 3 ? (
            isFinal ? (
              <span className="text-sm sm:text-base font-black uppercase tracking-[0.28em] text-amber-300 bg-amber-500/15 border border-amber-400/45 px-4 py-1.5 rounded-full">
                Final
              </span>
            ) : null
          ) : !hasWinner ? (
            isFinal ? (
              <span className="text-sm sm:text-base font-black uppercase tracking-[0.28em] text-amber-300 bg-amber-500/15 border border-amber-400/45 px-4 py-1.5 rounded-full">
                Final · Race to {match.maxPoints ?? 11}
              </span>
            ) : (
              <span className="text-sm sm:text-base font-mono text-amber-300/90 font-bold">
                Race to {match.maxPoints ?? 11}
              </span>
            )
          ) : null}
          {match.isTrump && !celebration && (
            <span className="text-[10px] sm:text-xs bg-amber-400/20 text-amber-300 border border-amber-400/40 px-3 py-0.5 rounded-full font-bold uppercase tracking-widest">
              ★ Trump ★
            </span>
          )}
        </div>

        <div className="min-w-0 flex items-center justify-end gap-2">
          <Link
            to="/sports"
            className="rounded-full px-3 py-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide shadow border bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 active:scale-95"
          >
            Portal
          </Link>
          <span className="hidden sm:inline text-xs sm:text-sm text-slate-500 font-mono">LIVE</span>
          {!isTennis && speechSupported && (
            <button
              type="button"
              onClick={() => (audioEnabled ? disableAudio() : enableAudio())}
              className={`rounded-full px-3 py-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide shadow border active:scale-95 ${
                audioEnabled
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700'
              }`}
              aria-pressed={audioEnabled}
              aria-label={audioEnabled ? 'Disable score announcements' : 'Enable score announcements'}
              title={
                audioEnabled
                  ? 'Announcements on — tap to mute'
                  : 'Tap to enable score announcements'
              }
            >
              {audioEnabled ? 'Audio On' : 'Audio'}
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className={`rounded-full px-3 py-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide shadow border active:scale-95 ${
              isFullscreen
                ? 'bg-indigo-500 text-white border-indigo-300'
                : 'bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700'
            }`}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          </button>
        </div>
      </header>

      {isTennis ? (
        <TennisScoreDisplay
          match={match}
          size="lg"
          className={`shrink-0 py-1.5 px-3 border-b bg-black/20 justify-center ${
            isFinal ? 'border-amber-500/30' : 'border-slate-800/80'
          }`}
        />
      ) : (
        <SeriesScoreStrip
          match={match}
          size="lg"
          className={`shrink-0 py-1.5 px-3 border-b bg-slate-950 ${
            isFinal ? 'border-amber-500/30' : 'border-slate-800/80'
          }`}
        />
      )}

      {/* After a win: winner-first hierarchy. During play: split live scores. */}
      {showWinnerTakeover ? (
        <main
          className={`flex-1 min-h-0 flex flex-col items-center justify-center gap-3 sm:gap-5 px-4 text-center ${isTennis ? '' : 'bg-slate-950'}`}
          aria-live="polite"
        >
          <p
            className={`font-black uppercase tracking-[0.28em] ${
              isFinal && seriesOver ? 'text-amber-300' : 'text-emerald-300'
            }`}
            style={{ fontSize: 'clamp(1.1rem, 2.8vw, 1.75rem)' }}
          >
            {isTennis ? 'Match winner' : seriesOver ? (isFinal ? 'Champion' : 'Match winner') : 'Game winner'}
          </p>
          <h2
            className="w-full max-w-[min(98vw,80rem)] font-black text-white leading-[1.02]"
            style={{
              fontSize: showBo3Inline
                ? 'clamp(4.5rem, min(15vw, 22dvh), 11rem)'
                : 'clamp(5rem, min(16vw, 24dvh), 12rem)',
              textShadow: isFinal
                ? '0 0 44px rgba(245,158,11,0.5)'
                : '0 0 40px rgba(52,211,153,0.4)'
            }}
          >
            {winnerLabel}
          </h2>
          {showBo3Inline ? (
            <div
              className="flex w-full max-w-[min(98vw,80rem)] items-stretch justify-center gap-2 sm:gap-4"
              aria-label={`Game scores ${bo3GameScores.map((g, i) => `G${i + 1} ${g.score1}-${g.score2}`).join(', ')}`}
            >
              {[0, 1, 2].map((i) => {
                const g = bo3GameScores[i];
                const filled = !!g;
                const winnerSide =
                  match.matchWinner === 1 || match.matchWinner === 2
                    ? match.matchWinner
                    : seriesOver && (match.gameWinner === 1 || match.gameWinner === 2)
                      ? match.gameWinner
                      : null;
                const wonByMatchWinner =
                  filled && winnerSide !== null && g.winner === winnerSide;
                return (
                  <div
                    key={`inline-g${i + 1}`}
                    className={`flex min-w-0 flex-1 flex-col items-center justify-center rounded-2xl border px-2 py-3 sm:px-4 sm:py-5 ${
                      wonByMatchWinner
                        ? 'border-emerald-400 bg-emerald-500/30'
                        : filled
                          ? 'border-amber-400/50 bg-slate-950/50'
                          : 'border-slate-700/40 bg-slate-950/20 opacity-35'
                    }`}
                  >
                    <span
                      className={`font-black uppercase tracking-[0.2em] ${
                        wonByMatchWinner ? 'text-emerald-200' : 'text-slate-400'
                      }`}
                      style={{ fontSize: 'clamp(1rem, 2.4vw, 1.5rem)' }}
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
                      style={{ fontSize: 'clamp(3.75rem, min(16vw, 20dvh), 9rem)' }}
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
              className="font-black font-mono tabular-nums text-amber-300 leading-none"
              style={{
                fontSize: 'clamp(7rem, min(28vw, 34dvh), 16rem)',
                textShadow: '0 0 36px rgba(251,191,36,0.45)'
              }}
            >
              {isTennis
                ? formatTennisGameLogLine(match) || formatTennisGamesLabel(match)
                : winnerFirstScore}
            </p>
          )}
          {showBo3Inline ? (
            <p
              className={`font-black tracking-wide ${
                isFinal && seriesOver ? 'text-amber-300' : 'text-emerald-300'
              }`}
              style={{ fontSize: 'clamp(1.5rem, 3.5vw, 2.5rem)' }}
            >
              Games {formatGamesWonLabel(match)}
            </p>
          ) : null}
          <p
            className="w-full max-w-[min(92vw,48rem)] font-semibold text-slate-400 leading-snug"
            style={{ fontSize: 'clamp(1.35rem, min(4.2vw, 5.5dvh), 2.5rem)' }}
          >
            <span className="uppercase tracking-[0.16em] text-amber-300/80 font-black mr-2">
              def.
            </span>
            {opponentLabel}
          </p>
        </main>
      ) : isTennis ? (
        <main className="flex-1 min-h-0 grid grid-cols-2 relative">
          {([1, 2] as const).map((side) => {
            const serving = showServing && activeServer === side;
            return (
              <TennisCourtSide
                key={side}
                match={match}
                side={side}
                name={side === 1 ? name1 : name2}
                team={side === 1 ? team1 : team2}
                serving={serving}
                size="lg"
                nameFontSize={nameFontSize(side === 1 ? name1 : name2)}
                pointFontSize={
                  goldenActive
                    ? goldenPointFontSize(40, 24)
                    : fitScore(String(side === 1 ? tennisDisplay1 : tennisDisplay2), 'clamp(5rem, min(34vw, 50dvh), 30rem)')
                }
                topSlot={serving ? <ServingBadge size="lg" /> : null}
                cornerSlot={
                  serving ? (
                    <span className="p-1.5 rounded-xl bg-black/30 ring-2 ring-[#e4ff3a]/70" title="Serving">
                      <ServeRacket active size={36} title="Serving" />
                    </span>
                  ) : null
                }
              >
                <TennisPointText match={match} text={String(side === 1 ? tennisDisplay1 : tennisDisplay2)} />
              </TennisCourtSide>
            );
          })}
          <TennisNet />
        </main>
      ) : (
      <main className="flex-1 min-h-0 grid grid-cols-2 relative">
        <section
          className="relative flex flex-col min-h-0 min-w-0"
          style={{
            background:
              showServing && activeServer === 1
                ? 'linear-gradient(180deg, rgba(67,56,202,0.4) 0%, rgba(2,6,23,1) 55%)'
                : 'rgba(2,6,23,1)',
            borderRight: '1px solid rgba(51,65,85,0.6)'
          }}
        >
          <div className="relative shrink-0 z-10 px-3 sm:px-5 pt-2 sm:pt-3 text-center pointer-events-none">
            {showServing && activeServer === 1 && (
              <div className="mb-2 flex justify-center">
                <ServingBadge size="lg" />
              </div>
            )}
            {showServing && activeServer === 1 && (
              <span
                className="pointer-events-auto absolute right-3 top-2 sm:right-4 sm:top-3 p-1.5 rounded-xl bg-emerald-500/25 ring-2 ring-emerald-400/70"
                title="Serving"
              >
                <ServeRacket active size={36} title="Serving" />
              </span>
            )}
            {team1 && team1 !== name1 && (
              <p className="text-sm sm:text-base md:text-lg font-bold text-indigo-300/90 uppercase tracking-wide truncate px-10 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                {team1}
              </p>
            )}
            <p
              className="font-black text-white leading-[1.05] line-clamp-2 break-words px-3 sm:px-4 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
              style={{ fontSize: nameFontSize(name1) }}
            >
              {name1}
            </p>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
            <span
              className="font-black font-mono tabular-nums leading-none select-none text-indigo-300"
              style={{ fontSize: isTennis ? goldenActive ? goldenPointFontSize(40, 24) : fitScore(String(tennisDisplay1), 'clamp(5rem, min(34vw, 54dvh), 30rem)') : 'clamp(8rem, min(45vw, 68dvh), 44rem)' }}
            >
              {isTennis ? <TennisPointText match={match} text={String(tennisDisplay1)} /> : score1}
            </span>
          </div>
        </section>

        <section
          className="relative flex flex-col min-h-0 min-w-0"
          style={{
            background:
              showServing && activeServer === 2
                ? 'linear-gradient(180deg, rgba(190,24,93,0.4) 0%, rgba(2,6,23,1) 55%)'
                : 'rgba(2,6,23,1)'
          }}
        >
          <div className="relative shrink-0 z-10 px-3 sm:px-5 pt-2 sm:pt-3 text-center pointer-events-none">
            {showServing && activeServer === 2 && (
              <div className="mb-2 flex justify-center">
                <ServingBadge size="lg" />
              </div>
            )}
            {showServing && activeServer === 2 && (
              <span
                className="pointer-events-auto absolute right-3 top-2 sm:right-4 sm:top-3 p-1.5 rounded-xl bg-emerald-500/25 ring-2 ring-emerald-400/70"
                title="Serving"
              >
                <ServeRacket active size={36} title="Serving" />
              </span>
            )}
            {team2 && team2 !== name2 && (
              <p className="text-sm sm:text-base md:text-lg font-bold text-rose-300/90 uppercase tracking-wide truncate px-10 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                {team2}
              </p>
            )}
            <p
              className="font-black text-white leading-[1.05] line-clamp-2 break-words px-3 sm:px-4 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
              style={{ fontSize: nameFontSize(name2) }}
            >
              {name2}
            </p>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
            <span
              className="font-black font-mono tabular-nums leading-none select-none text-rose-300"
              style={{ fontSize: isTennis ? goldenActive ? goldenPointFontSize(40, 24) : fitScore(String(tennisDisplay2), 'clamp(5rem, min(34vw, 54dvh), 30rem)') : 'clamp(8rem, min(45vw, 68dvh), 44rem)' }}
            >
              {isTennis ? <TennisPointText match={match} text={String(tennisDisplay2)} /> : score2}
            </span>
          </div>
        </section>

        <div className="pointer-events-none absolute inset-y-[18%] left-1/2 -translate-x-1/2 flex items-center">
          <span className="text-slate-600 font-black tracking-[0.35em] text-sm sm:text-xl md:text-2xl bg-slate-950/70 px-3 py-1.5 rounded-lg">
            VS
          </span>
        </div>
      </main>
      )}

      {celebration && !(showAd && allowAdsAndMusic) && (
        <WinnerCelebration
          winnerName={celebration.winnerName}
          opponentName={celebration.opponentName}
          scoreLabel={celebration.scoreLabel}
          subtitle={celebration.subtitle}
          gameScores={celebration.gameScores}
          seriesLabel={celebration.seriesLabel}
          matchWinner={celebration.matchWinner}
          isFinal={isFinal && seriesOver}
          onDismiss={() => {
            setCelebration(null);
          }}
          variant="audience"
        />
      )}

      {allowAdsAndMusic && showAd && currentAd && !daypartAdsActive && (
        <BetweenMatchAd
          ad={currentAd}
          onComplete={dismissAd}
          allowSkip={false}
          durationMs={8000}
        />
      )}

      {allowAdsAndMusic && daypartAdsActive ? (
        <ScoreDaypartAdPlayer ads={daypartAds} />
      ) : null}

      {allowAdsAndMusic && victoryJingleSrc && !daypartAdsActive ? (
        <VictoryJinglePlayer embedSrc={victoryJingleSrc} onClose={stopJingle} />
      ) : null}
    </div>
  );
};

export default LiveScoreboard;
