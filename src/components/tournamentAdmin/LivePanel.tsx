import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { onValue, ref, remove, set } from '../../lib/realtime';
import { ExternalLink, Play, RotateCcw, Square } from 'lucide-react';
import { db, liveMatchPath, liveScoreDelayPath, youtubeLiveUrlPath } from '../../db';
import {
  BEST_OF_OPTIONS,
  INITIAL_MATCH,
  MAX_POINTS_OPTIONS,
  SPORT_LABEL,
  TENNIS_MATCH_TYPES,
  TENNIS_STAGES,
  type BestOf,
  type MatchState,
  type MaxPoints,
  type Sport,
  type TennisMatchType,
  type TennisStage
} from '../../data/tournamentData';
import {
  STAGE_LABEL,
  categoryLabel,
  matchTypeForFormat,
  tennisStageForFixture,
  type PublishedTournament,
  type TournamentFixture
} from '../../data/tournament';
import { sportSlug } from '../../data/sports';
import { buildCustomTennisMatchState } from '../../utils/tennisCustomMatch';
import { buildCustomMatchState } from '../../utils/customMatch';
import { formatTennisStageLabel } from '../../utils/tennisMatchState';
import { resetCompletedMatch } from '../../data/resetResult';
import { giveWalkover } from '../../data/matchEnd';
import {
  compareFixtureTime,
  fixtureStageLabel,
  rulesForCategory,
  fixtureStatus,
  formatFixtureDate,
  resolveSide,
  resultFor,
  type TournamentContext
} from '../../utils/tournament';
import { delayMsToSeconds, delaySecondsToMs, parseLiveScoreDelayMs } from '../../utils/liveScoreDelay';
import { isValidYouTubeLiveUrl } from '../../utils/youtube';
import { isMatchOnCourt } from '../../hooks/useSportLiveMatch';
import { hasSeriesWinner } from '../../utils/matchState';
import { useScoreDaypartAdsAdmin } from '../../hooks/useScoreDaypartAds';
import { LiveScoreBug } from '../tournament/LiveView';
import { Btn, Chip, ConfirmBtn, FieldLabel, Notice, Panel, inputCls } from './ui';

function screensFor(sport: Sport) {
  const slug = sportSlug(sport);
  return [
    { path: `/score/${slug}`, label: 'Court scoreboard', hint: 'Big-font scores for the screen at the court.' },
    { path: `/live/${slug}`, label: 'Stream overlay', hint: 'YouTube stream + score bug (for OBS / TV).' },
    { path: `/scorer/${slug}`, label: 'Scorer (tablet)', hint: 'Tap-to-score controls for the umpire.' },
    { path: `/admin/score?sport=${sport}`, label: 'Admin score desk', hint: 'Score + save results from here.' }
  ];
}

/**
 * Match-day control for one sport: court screen links, the stream URL, the
 * match on court, and the published schedule's next matches with Start
 * buttons (which load that stage's scoring rules onto the court).
 */
export function LivePanel({
  sport,
  published,
  ctx,
  live,
  umpire = false
}: {
  sport: Sport;
  published: PublishedTournament | null;
  ctx: TournamentContext | null;
  live: MatchState | null;
  /** Umpire match desk: just the court, the schedule and ad-hoc start (no screens, stream, ads or result deletion). */
  umpire?: boolean;
}) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const onCourt = isMatchOnCourt(live);
  const deskPath = umpire ? `/umpire/score?sport=${sport}` : `/admin/score?sport=${sport}`;

  /** `when` = the schedule slot, for a scheduled match; the actual start time is recorded either way. */
  const startMatch = (next: MatchState, when?: { date: string; time: string }) => {
    setError(null);
    set(ref(db, liveMatchPath(sport)), {
      ...next,
      scheduledDate: when?.date ?? '',
      scheduledTime: when?.time ?? '',
      startedAt: new Date().toISOString()
    })
      .then(() => navigate(deskPath))
      .catch((err: unknown) => {
        console.error('Failed to start match:', err);
        setError('Could not start the match — check your connection.');
      });
  };

  /**
   * Stop: take the match off court without a result. Clearing the live match
   * puts the court scoreboard, scorer and score desk back on "waiting for the
   * next match", and the fixture goes back to the queue to start again later.
   */
  const stopMatch = () => {
    setError(null);
    remove(ref(db, liveMatchPath(sport))).catch((err: unknown) => {
      console.error('Failed to stop match:', err);
      setError('Could not stop the match — check your connection.');
    });
  };
  /**
   * Reset (for testing / a match that must be replayed): clear the court AND
   * delete this match's saved result, so it goes back to the queue as unplayed.
   */
  const resetMatch = () => {
    setError(null);
    const id = typeof live?.currentMatchId === 'string' ? live.currentMatchId.trim() : '';
    Promise.all([
      remove(ref(db, liveMatchPath(sport))),
      id ? resetCompletedMatch(id, sport) : Promise.resolve()
    ]).catch((err: unknown) => {
      console.error('Failed to reset match:', err);
      setError('Could not reset the match — check your connection.');
    });
  };
  const finished = hasSeriesWinner(live);
  const resultSaved = !!live && !!ctx && !!live.currentMatchId && !!resultFor(ctx, live.currentMatchId);

  const startFixture = (f: TournamentFixture) => {
    if (!published || !ctx) return;
    const cat = published.categories.find((c) => c.id === f.categoryId);
    const a = resolveSide(ctx, f.sideA);
    const b = resolveSide(ctx, f.sideB);
    if (!cat || !a.entry || !b.entry) {
      setError('Both sides must be known before this match can start (finish the earlier round, or set the sides on the Schedule tab).');
      return;
    }
    const stage = f.stage === 'pool' ? fixtureStageLabel(ctx, f) : STAGE_LABEL[f.stage];
    try {
      if (sport === 'tennis') {
        startMatch(
          buildCustomTennisMatchState(live ?? INITIAL_MATCH, {
            sideA: a.entry.name,
            sideB: b.entry.name,
            tennisStage: tennisStageForFixture(f.stage),
            matchType: matchTypeForFormat(cat.format),
            category: categoryLabel(cat),
            stage,
            rules: rulesForCategory(published, cat, f.stage),
            matchId: f.id
          }),
          { date: f.date, time: f.time }
        );
      } else {
        const rules = published.badmintonRules[f.stage];
        startMatch(
          buildCustomMatchState(live ?? INITIAL_MATCH, {
            sideA: a.entry.name,
            sideB: b.entry.name,
            maxPoints: rules.maxPoints,
            bestOf: rules.bestOf,
            category: categoryLabel(cat),
            stage,
            matchId: f.id
          }),
          { date: f.date, time: f.time }
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start match.');
    }
  };

  const played = useMemo(() => {
    if (!published || !ctx) return [];
    return published.fixtures
      .filter((f) => fixtureStatus(ctx, f, live) === 'completed')
      .sort(compareFixtureTime);
  }, [published, ctx, live]);
  const [resetMsg, setResetMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const resetPlayed = (f: TournamentFixture) => {
    setResetMsg(null);
    resetCompletedMatch(f.id, sport)
      .then(() => setResetMsg({ tone: 'ok', text: 'Result deleted — the match is back in the list above and can be started again.' }))
      .catch((err: unknown) =>
        setResetMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not reset the match — check your connection.' })
      );
  };

  // Walkover: one side wasn't available — the other wins without play.
  const [walkoverFor, setWalkoverFor] = useState<string | null>(null);
  const [walkoverSide, setWalkoverSide] = useState<1 | 2 | null>(null);
  const [walkoverNote, setWalkoverNote] = useState('');
  const [walkoverBusy, setWalkoverBusy] = useState(false);
  const [walkoverMsg, setWalkoverMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const openWalkover = (id: string) => {
    setWalkoverFor(id);
    setWalkoverSide(null);
    setWalkoverNote('');
    setWalkoverMsg(null);
  };
  const saveWalkover = (f: TournamentFixture) => {
    if (!published || !ctx || !walkoverSide) return;
    setWalkoverBusy(true);
    giveWalkover(published, ctx, f, walkoverSide, walkoverNote)
      .then((row) => {
        setWalkoverFor(null);
        setWalkoverMsg({ tone: 'ok', text: `Walkover recorded: ${row.winnerName} gets the win. ${umpire ? 'If it was a mistake, ask an organiser to reset it.' : 'Reset it under Played matches if it was a mistake.'}` });
      })
      .catch((err: unknown) => setWalkoverMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not record the walkover.' }))
      .finally(() => setWalkoverBusy(false));
  };

  // "Start a scheduled match" filter: one category, or all.
  const [queueCat, setQueueCat] = useState('');

  const queue = useMemo(() => {
    if (!published || !ctx) return [];
    return published.fixtures
      .filter((f) => {
        const s = fixtureStatus(ctx, f, live);
        return s === 'upcoming' || s === 'live';
      })
      .sort(compareFixtureTime);
  }, [published, ctx, live]);

  return (
    <div className="space-y-6">
      {umpire ? null : (
      <Panel title="Court screens" subtitle={`Open these on the court TV, the streaming PC and the umpire's tablet. They only show ${SPORT_LABEL[sport]}.`}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {screensFor(sport).map((s) => (
            <a
              key={s.path}
              href={s.path}
              target="_blank"
              rel="noreferrer"
              className="group rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2.5 hover:border-lime-400/60"
            >
              <p className="flex items-center gap-1.5 text-sm font-bold text-slate-100">
                {s.label}
                <ExternalLink className="size-3 text-slate-500 group-hover:text-lime-300" aria-hidden />
              </p>
              <p className="text-[11px] font-mono text-lime-300/80 truncate">{s.path}</p>
              <p className="text-[11px] text-slate-500">{s.hint}</p>
            </a>
          ))}
        </div>
      </Panel>
      )}

      {umpire ? null : <StreamSettings sport={sport} />}

      <Panel title="On court now">
        {live ? (
          <div className="flex flex-wrap items-center gap-4">
            <LiveScoreBug match={live} large />
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                {live.category} · {live.stage} {onCourt ? '' : '(not started / finished)'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Btn tone="primary" onClick={() => navigate(deskPath)}>
                  Open score desk
                </Btn>
                {finished ? (
                  <ConfirmBtn
                    onConfirm={stopMatch}
                    confirmLabel={resultSaved ? 'Clear the court?' : 'Result not saved — clear anyway?'}
                  >
                    <Square className="size-3" aria-hidden /> Clear court
                  </ConfirmBtn>
                ) : (
                  <ConfirmBtn onConfirm={stopMatch} confirmLabel="Stop — score won't be saved?">
                    <Square className="size-3" aria-hidden /> Stop match
                  </ConfirmBtn>
                )}
                <ConfirmBtn onConfirm={resetMatch} confirmLabel="Reset — clears court + deletes result?">
                  <RotateCcw className="size-3" aria-hidden /> Reset match
                </ConfirmBtn>
              </div>
              <p className="max-w-sm text-[11px] text-slate-500">
                {finished
                  ? 'Clears the winner screen; the court screens wait for the next match.'
                  : 'Stops this match without a result. The court screens wait for the next match, and it goes back to the list below to start again later (from 0-0).'}{' '}
                Reset match also deletes this match's saved result, so it can be played again from scratch.
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No {SPORT_LABEL[sport]} match loaded yet.</p>
        )}
      </Panel>

      <Panel
        title="Start a scheduled match"
        subtitle="Any match from the published schedule, whatever day it's down for — players' availability decides. Starting loads the stage's scoring rules, shows the players on the scorer and court scoreboard, and the result keeps both the scheduled time and when it was actually played."
      >
        {!published || !ctx ? (
          <Notice tone="warn">Publish the schedule first — matches start from the published copy.</Notice>
        ) : queue.length === 0 ? (
          <p className="text-sm text-slate-500">Every scheduled match has a result.</p>
        ) : (
          <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Show matches for category">
            <Chip active={!queueCat} onClick={() => setQueueCat('')}>
              All ({queue.length})
            </Chip>
            {published.categories
              .map((c) => ({ c, n: queue.filter((f) => f.categoryId === c.id).length }))
              .filter((x) => x.n > 0)
              .map(({ c, n }) => (
                <Chip key={c.id} active={queueCat === c.id} onClick={() => setQueueCat(c.id)}>
                  {categoryLabel(c)} ({n})
                </Chip>
              ))}
          </div>
          <ul className="divide-y divide-slate-800">
            {queue.filter((f) => !queueCat || f.categoryId === queueCat).map((f) => {
              const a = resolveSide(ctx, f.sideA);
              const b = resolveSide(ctx, f.sideB);
              const cat = published.categories.find((c) => c.id === f.categoryId);
              const isLive = live?.currentMatchId === f.id;
              const ready = !!a.entry && !!b.entry;
              return (
                <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                  <div className="flex basis-full sm:basis-0 sm:flex-1 min-w-0 items-start gap-3">
                  <div className="w-20 sm:w-28 shrink-0 text-xs font-mono text-slate-400">
                    {f.date ? formatFixtureDate(f.date) : 'TBD'}
                    <br />
                    {f.time || '--:--'}
                    {f.court ? ` · C${f.court}` : ''}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-lime-300/80">
                      {cat ? categoryLabel(cat) : ''} · {fixtureStageLabel(ctx, f)}
                    </p>
                    <p className={`text-sm break-words ${ready ? 'text-slate-100 font-semibold' : 'text-slate-500 italic'}`}>
                      <span className="block sm:inline">{a.label}</span>{' '}
                      <span className="block sm:inline text-slate-500 font-normal text-xs sm:text-sm">vs</span>{' '}
                      <span className="block sm:inline">{b.label}</span>
                    </p>
                  </div>
                  </div>
                  <div className="ml-auto flex shrink-0 gap-2">
                  {!isLive && ready ? (
                    <Btn small onClick={() => (walkoverFor === f.id ? setWalkoverFor(null) : openWalkover(f.id))}>
                      Walkover
                    </Btn>
                  ) : null}
                  {isLive ? (
                    <Btn small onClick={() => navigate(deskPath)}>
                      Resume
                    </Btn>
                  ) : onCourt ? (
                    <ConfirmBtn small tone="primary" disabled={!ready} onConfirm={() => startFixture(f)} confirmLabel="Replace match on court?">
                      <Play className="size-3" aria-hidden /> Start
                    </ConfirmBtn>
                  ) : (
                    <Btn small tone="primary" disabled={!ready} onClick={() => startFixture(f)}>
                      <Play className="size-3" aria-hidden /> Start
                    </Btn>
                  )}
                  </div>
                  {walkoverFor === f.id ? (
                    <div className="basis-full space-y-2 rounded-lg border border-slate-700 bg-slate-900/70 p-3">
                      <p className="text-xs text-slate-400">
                        Who gets the walkover? They win without play and get the win points; games are recorded as a clean win.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {([1, 2] as const).map((side) => (
                          <Chip key={side} active={walkoverSide === side} onClick={() => setWalkoverSide(side)}>
                            {side === 1 ? a.label : b.label}
                          </Chip>
                        ))}
                      </div>
                      <input
                        id={`walkover-note-${f.id}`}
                        value={walkoverNote}
                        onChange={(e) => setWalkoverNote(e.target.value)}
                        maxLength={200}
                        placeholder={`Reason (optional), e.g. ${walkoverSide === 1 ? b.label : a.label} not available`}
                        className={inputCls}
                      />
                      <div className="flex gap-2">
                        <Btn small tone="primary" disabled={!walkoverSide || walkoverBusy} onClick={() => saveWalkover(f)}>
                          {walkoverBusy ? 'Saving…' : 'Give walkover'}
                        </Btn>
                        <Btn small onClick={() => setWalkoverFor(null)}>
                          Cancel
                        </Btn>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          </>
        )}
        {walkoverMsg ? <Notice tone={walkoverMsg.tone}>{walkoverMsg.text}</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
      </Panel>

      {published && ctx && played.length > 0 ? (
        <Panel
          title="Played matches"
          subtitle={umpire ? 'Results recorded so far. To replay one, ask an organiser to reset it.' : "Reset deletes a match's result (and clears it from court if it's still showing), so it goes back to the list above and can be started again from 0-0. Pool tables and brackets update straight away."}
        >
          <ul className="divide-y divide-slate-800">
            {played.map((f) => {
              const a = resolveSide(ctx, f.sideA);
              const b = resolveSide(ctx, f.sideB);
              const cat = published.categories.find((c) => c.id === f.categoryId);
              const r = resultFor(ctx, f.id);
              const winner = r ? (r.winnerSide === 1 ? a.label : b.label) : '';
              return (
                <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                  <div className="flex basis-full sm:basis-0 sm:flex-1 min-w-0 items-start gap-3">
                  <div className="w-20 sm:w-28 shrink-0 text-xs font-mono text-slate-400">
                    {f.date ? formatFixtureDate(f.date) : 'TBD'}
                    <br />
                    {f.time || '--:--'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-lime-300/80">
                      {cat ? categoryLabel(cat) : ''} · {fixtureStageLabel(ctx, f)}
                    </p>
                    <p className="text-sm break-words text-slate-100 font-semibold">
                      <span className="block sm:inline">{a.label}</span>{' '}
                      <span className="block sm:inline text-slate-500 font-normal text-xs sm:text-sm">vs</span>{' '}
                      <span className="block sm:inline">{b.label}</span>
                    </p>
                    {r ? (
                      <p className="text-xs text-emerald-300/90">
                        {r.walkover ? `${winner} — walkover${r.endReason ? ` (${r.endReason})` : ''}` : `${winner} won ${r.result}`}
                      </p>
                    ) : null}
                  </div>
                  </div>
                  {umpire ? null : (
                    <div className="ml-auto shrink-0">
                      <ConfirmBtn small onConfirm={() => resetPlayed(f)} confirmLabel="Delete result & allow restart?">
                        <RotateCcw className="size-3" aria-hidden /> Reset
                      </ConfirmBtn>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {resetMsg ? <Notice tone={resetMsg.tone}>{resetMsg.text}</Notice> : null}
        </Panel>
      ) : null}

      <AdHocMatch sport={sport} published={published} live={live} onStart={startMatch} />
      {umpire ? null : <CourtAdsPanel />}
    </div>
  );
}

function StreamSettings({ sport }: { sport: Sport }) {
  const [url, setUrl] = useState('');
  const [delay, setDelay] = useState('0');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const u1 = onValue(ref(db, youtubeLiveUrlPath(sport)), (snap) => {
      const v = snap.val();
      setUrl(typeof v === 'string' ? v : '');
    });
    const u2 = onValue(ref(db, liveScoreDelayPath(sport)), (snap) => {
      setDelay(String(delayMsToSeconds(parseLiveScoreDelayMs(snap.val()))));
    });
    return () => {
      u1();
      u2();
    };
  }, [sport]);

  const save = async () => {
    const trimmed = url.trim();
    if (trimmed && !isValidYouTubeLiveUrl(trimmed)) {
      setMsg('Enter a valid YouTube watch, live, or share URL.');
      return;
    }
    const seconds = Number(delay);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 30) {
      setMsg('Delay must be between 0 and 30 seconds.');
      return;
    }
    try {
      await set(ref(db, youtubeLiveUrlPath(sport)), trimmed);
      await set(ref(db, liveScoreDelayPath(sport)), delaySecondsToMs(seconds));
      setMsg(trimmed ? `Saved — the ${SPORT_LABEL[sport]} Live tab and overlay now use this stream.` : 'Stream cleared.');
    } catch (err) {
      console.error('Failed to save stream settings:', err);
      setMsg('Save failed — check your connection.');
    }
  };

  return (
    <Panel title="YouTube Live" subtitle={`${SPORT_LABEL[sport]} has its own stream, separate from the other sports.`}>
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem_auto] items-end">
        <label className="block">
          <FieldLabel>Live URL</FieldLabel>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/live/…" className={inputCls} />
        </label>
        <label className="block">
          <FieldLabel>Score delay (s)</FieldLabel>
          <input type="number" min={0} max={30} value={delay} onChange={(e) => setDelay(e.target.value)} className={inputCls} />
        </label>
        <Btn tone="primary" onClick={() => void save()}>
          Save
        </Btn>
      </div>
      <p className="text-[11px] text-slate-500">
        The delay holds the overlay score back so it matches the stream's broadcast lag.
      </p>
      {msg ? <p className="text-xs text-lime-300">{msg}</p> : null}
    </Panel>
  );
}

/** Friendly / exhibition match outside the schedule — result saves under a custom-* id. */
function AdHocMatch({
  sport,
  published,
  live,
  onStart
}: {
  sport: Sport;
  published: PublishedTournament | null;
  live: MatchState | null;
  onStart: (m: MatchState) => void;
}) {
  const [sideA, setSideA] = useState('');
  const [sideB, setSideB] = useState('');
  const [stage, setStage] = useState<TennisStage>('qualifier');
  const [matchType, setMatchType] = useState<TennisMatchType>('singles');
  const [maxPoints, setMaxPoints] = useState<MaxPoints>(21);
  const [bestOf, setBestOf] = useState<BestOf>(1);
  const [categoryId, setCategoryId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const categories = published?.categories ?? [];
  const cat = categories.find((c) => c.id === categoryId) ?? null;

  /** Picking a category sets singles / doubles to match it. */
  const pickCategory = (id: string) => {
    setCategoryId(id);
    const c = categories.find((x) => x.id === id);
    if (c && sport === 'tennis') setMatchType(matchTypeForFormat(c.format));
  };

  const start = () => {
    try {
      if (sport === 'tennis') {
        const stageKey = stage === 'qualifier' ? 'pool' : stage;
        onStart(
          buildCustomTennisMatchState(live ?? INITIAL_MATCH, {
            sideA,
            sideB,
            tennisStage: stage,
            matchType,
            category: cat ? categoryLabel(cat) : `Friendly ${matchType === 'team' ? 'Team' : matchType === 'doubles' ? 'Doubles' : 'Singles'}`,
            stage: formatTennisStageLabel(stage),
            // The category's own scoring rules when it has them, else the tournament's.
            ...(published ? { rules: rulesForCategory(published, cat, stageKey) } : {})
          })
        );
      } else {
        onStart(
          buildCustomMatchState(live ?? INITIAL_MATCH, {
            sideA,
            sideB,
            maxPoints,
            bestOf,
            category: cat ? categoryLabel(cat) : 'Friendly',
            stage: 'Exhibition'
          })
        );
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start match.');
    }
  };

  return (
    <Panel title="Ad-hoc match" subtitle="Not on the schedule — e.g. an exhibition or a friendly.">
      <div className="grid gap-3 sm:grid-cols-2">
        <input value={sideA} onChange={(e) => setSideA(e.target.value)} maxLength={80} placeholder="Side A (e.g. Rahul & Priya)" className={inputCls} />
        <input value={sideB} onChange={(e) => setSideB(e.target.value)} maxLength={80} placeholder="Side B" className={inputCls} />
      </div>
      {categories.length > 0 ? (
        <div className="space-y-1.5">
          <FieldLabel>Category</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Chip active={!categoryId} onClick={() => setCategoryId('')}>
              Friendly
            </Chip>
            {categories.map((c) => (
              <Chip key={c.id} active={categoryId === c.id} onClick={() => pickCategory(c.id)}>
                {categoryLabel(c)}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {sport === 'tennis' ? (
          <>
            {TENNIS_STAGES.map((s) => (
              <Chip key={s} active={stage === s} onClick={() => setStage(s)}>
                {formatTennisStageLabel(s)}
              </Chip>
            ))}
            <span className="w-px h-6 bg-slate-700 mx-1" aria-hidden />
            {TENNIS_MATCH_TYPES.map((m) => (
              <Chip key={m} active={matchType === m} onClick={() => setMatchType(m)}>
                <span className="capitalize">{m}</span>
              </Chip>
            ))}
          </>
        ) : (
          <>
            {MAX_POINTS_OPTIONS.map((p) => (
              <Chip key={p} active={maxPoints === p} onClick={() => setMaxPoints(p)}>
                {p} points
              </Chip>
            ))}
            <span className="w-px h-6 bg-slate-700 mx-1" aria-hidden />
            {BEST_OF_OPTIONS.map((b) => (
              <Chip key={b} active={bestOf === b} onClick={() => setBestOf(b)}>
                {b === 3 ? 'Best of 3' : 'Single game'}
              </Chip>
            ))}
          </>
        )}
        <Btn tone="primary" onClick={start}>
          <Play className="size-3" aria-hidden /> Start
        </Btn>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Panel>
  );
}

/** Daytime poster rotation on /score and /live — shared by every sport. */
function CourtAdsPanel() {
  const { stoppedToday, inWindow, stopAds, resumeAds, busy, message } = useScoreDaypartAdsAdmin();
  return (
    <Panel
      title="Court-screen posters"
      subtitle="Between 1 and 4 PM the court scoreboard and stream overlay rotate community posters full-screen. Stop them for today if they get in the way."
    >
      <p className="text-xs text-slate-300">
        {inWindow ? (stoppedToday ? '● Stopped for today' : '● Showing now (1–4 PM)') : '● Outside 1–4 PM'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => void stopAds()} disabled={busy || stoppedToday}>
          {busy ? 'Saving…' : 'Stop for today'}
        </Btn>
        <Btn onClick={() => void resumeAds()} disabled={busy || !stoppedToday}>
          Resume
        </Btn>
        <a
          href="/ads"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold uppercase tracking-wide text-slate-100 hover:bg-slate-700"
        >
          Preview
        </a>
      </div>
      {message ? <p className={`text-[11px] ${message.startsWith('Failed') ? 'text-red-400' : 'text-emerald-400'}`}>{message}</p> : null}
    </Panel>
  );
}
