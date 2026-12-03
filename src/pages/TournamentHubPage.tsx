import { useMemo, type ComponentType, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  Camera,
  ChevronRight,
  ClipboardPen,
  GitBranch,
  ListOrdered,
  Monitor,
  Radio,
  ScrollText,
  Sparkles,
  Trophy,
  Users,
  Video
} from 'lucide-react';
import { Reveal } from '../components/Reveal';
import { PastChampions } from '../components/PastChampions';
import { SportHero } from '../components/SportHero';
import { LiveView } from '../components/tournament/LiveView';
import { RecordingsView } from '../components/tournament/RecordingsView';
import { PredictionsView } from '../components/tournament/PredictionsView';
import { OrderOfPlay } from '../components/tournamentViews/OrderOfPlay';
import { shownBallot, usePredictions } from '../hooks/usePredictions';
import {
  TournamentBracketView,
  TournamentPlayersView,
  TournamentPoolsView,
  TournamentRulesView
} from '../components/tournamentViews/TournamentViews';
import { PlayerCardProvider } from '../components/tournamentViews/PlayerCard';
import { MatchOfDayCard } from '../components/tournamentViews/MatchOfDayCard';
import { matchOfDayShown, useMatchOfDay } from '../data/matchOfDay';
import { usePublishedTournament } from '../components/tournamentViews/useTournament';
import type { Sport } from '../data/tournamentData';
import { sportCardBySport, sportSlug } from '../data/sports';
import { useRegistrations } from '../hooks/useRegistrations';
import { RegisteredPlayers, RegistrationBanner } from '../components/RegistrationBanner';
import { useRegisteredCount } from '../hooks/useRegisteredCount';
import { usePastWinners } from '../hooks/usePastWinners';
import { isMatchOnCourt } from '../hooks/useSportLiveMatch';
import { compareFixtureTime, formatFixtureDate, isByeFixture, isPoolComplete, resultFor } from '../utils/tournament';
import { registrationOpen } from '../data/registration';

/** Extra sport-specific sections (e.g. Badminton's Results and Stats). */
export interface ExtraTab {
  key: string;
  label: string;
  render: () => ReactNode;
}

type Section = {
  key: string;
  title: string;
  /** One line of live detail on the tile ("21 players · 6 events"). */
  detail: string;
  icon: ComponentType<{ className?: string }>;
  /** Tile accent. */
  tone: 'emerald' | 'amber' | 'rose' | 'sky' | 'violet' | 'slate' | 'lime';
  badge?: string;
  /** Link elsewhere instead of a sub-page (Photos, Register). */
  href?: string;
  /** Hidden from the landing tiles (nothing to show yet) — its page still opens from a link. */
  hidden?: boolean;
  render?: () => ReactNode;
};

const TONE: Record<Section['tone'], { ring: string; icon: string; glow: string }> = {
  emerald: { ring: 'hover:border-emerald-400', icon: 'bg-emerald-600 text-white', glow: 'from-emerald-50' },
  amber: { ring: 'hover:border-amber-400', icon: 'bg-amber-500 text-slate-950', glow: 'from-amber-50' },
  rose: { ring: 'hover:border-rose-400', icon: 'bg-rose-500 text-white', glow: 'from-rose-50' },
  sky: { ring: 'hover:border-sky-400', icon: 'bg-sky-600 text-white', glow: 'from-sky-50' },
  violet: { ring: 'hover:border-violet-400', icon: 'bg-violet-600 text-white', glow: 'from-violet-50' },
  slate: { ring: 'hover:border-slate-400', icon: 'bg-slate-800 text-white', glow: 'from-slate-50' },
  lime: { ring: 'hover:border-lime-500', icon: 'bg-lime-400 text-slate-950', glow: 'from-lime-50' }
};

const clock12 = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};

/**
 * A sport's hub. /lawn-tennis is a landing page — the photo header and one
 * tile per section (players & categories, predictions, schedule, live, hall
 * of champions…), each with a line of live detail. A tile opens its own page
 * (/lawn-tennis/schedule …) with a link back. Tournament sections appear once
 * an admin publishes; predictions run on their own.
 */
export default function TournamentHubPage({ sport, extraTabs = [] }: { sport: Sport; extraTabs?: ExtraTab[] }) {
  const { section: sectionKey } = useParams();
  const card = sportCardBySport(sport);
  const slug = sportSlug(sport);
  const { loaded, tournament, ctx, live } = usePublishedTournament(sport);
  const registrations = useRegistrations();
  const registration = registrations.shown[sport];
  // The Players page lists sign-ups even once registration is hidden from the hub.
  const signups = registration ?? registrations.all[sport];
  const regStats = useRegisteredCount(sport);
  const onCourt = isMatchOnCourt(live);
  const predictions = usePredictions(sport);
  const champions = usePastWinners(sport).winners.filter((w) => w.winner);
  const published = !!tournament && !!ctx;
  const motd = useMatchOfDay(sport);

  const dateRange = useMemo(() => {
    const dates = (tournament?.fixtures ?? []).map((f) => f.date).filter(Boolean).sort();
    if (dates.length === 0) return '';
    const first = formatFixtureDate(dates[0]);
    const last = formatFixtureDate(dates[dates.length - 1]);
    return first === last ? first : `${first} – ${last}`;
  }, [tournament]);
  const meta = [dateRange, tournament?.venue].filter(Boolean).join(' · ');

  // Tile details.
  const fixtures = (tournament?.fixtures ?? []).filter((f) => !isByeFixture(f));
  const nowKey = (() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  })();
  const next = [...fixtures].sort(compareFixtureTime).find((f) => f.date && f.time && `${f.date} ${f.time}` >= nowKey);
  const entries = (tournament?.categories ?? []).reduce((n, c) => n + c.pools.filter((p) => !p.listOnly).reduce((m, p) => m + p.entries.length, 0), 0);
  const ballotShown = shownBallot(predictions);
  const predictionsOpen = predictions.ballot.some((c) => predictions.open.has(c.id));
  const predictionCount = Object.values(predictions.tallies).reduce((n, c) => n + Object.values(c).reduce((a, b) => a + b, 0), 0);
  const year = tournament?.year ?? new Date().getFullYear();
  // Pool tables tile: how far the group stage has got.
  const poolIds = (tournament?.categories ?? []).flatMap((c) => c.pools.filter((p) => !p.listOnly && p.entries.length > 1).map((p) => p.id));
  const hasPools = published && poolIds.length > 0;
  const poolMatches = fixtures.filter((f) => f.stage === 'pool');
  const poolPlayed = ctx ? poolMatches.filter((f) => resultFor(ctx, f.id)).length : 0;
  const poolsDone = !!ctx && poolIds.every((id) => isPoolComplete(ctx, id));
  const poolsLive = onCourt && !!live && poolMatches.some((f) => f.id === live.currentMatchId);
  const poolDetail = poolsDone ? 'Group stage complete' : poolPlayed ? `Live standings · ${poolPlayed}/${poolMatches.length} played` : 'Live standings';

  const sections: Section[] = [
    ...(registration && registrationOpen(registration)
      ? [
          {
            key: 'register',
            title: 'Register now',
            detail: `${regStats?.count ?? 0} registered so far`,
            icon: ClipboardPen,
            tone: 'lime' as const,
            badge: 'Open',
            href: `/${slug}/register`
          }
        ]
      : []),
    {
      key: 'players',
      title: `${year} Players & Categories`,
      detail: [
        regStats?.count ? `${regStats.count} registered` : '',
        published ? `${tournament!.categories.length} events · ${entries} players & pairs` : ''
      ]
        .filter(Boolean)
        .join(' · ') || "Who's playing",
      icon: Users,
      tone: 'emerald',
      render: () => (
        <div className="space-y-8">
          {signups ? (
            <section className="space-y-3">
              <SubHeading
                title="Registered players"
                note={regStats ? `${regStats.count} registered${regStats.groups.length ? ` · ${regStats.groups.map((g) => `${g.count} ${g.group}`).join(' · ')}` : ''}` : ''}
              />
              <RegisteredPlayers config={signups} stats={regStats} />
            </section>
          ) : null}
          {ctx ? (
            <section className="space-y-3">
              <SubHeading title="Tournament categories" note={`${tournament!.categories.length} events · ${entries} players & pairs`} />
              <TournamentPlayersView ctx={ctx} />
            </section>
          ) : null}
          {!ctx && !signups ? <ComingSoon loaded={loaded} /> : null}
        </div>
      )
    },
    {
      key: 'predictions',
      title: 'Predict the Champions',
      detail: predictionsOpen ? `Open now · ${predictionCount} predictions` : `Closed · ${predictionCount} predictions`,
      icon: Sparkles,
      tone: 'violet',
      badge: predictionsOpen ? 'Open' : undefined,
      hidden: !(ballotShown.length || predictionsOpen),
      render: () => <PredictionsView sport={sport} />
    },
    {
      key: 'schedule',
      title: 'Schedule',
      detail: next ? `Next: ${formatFixtureDate(next.date)}, ${clock12(next.time)}` : published ? `${fixtures.length} matches` : 'Coming soon',
      icon: CalendarDays,
      tone: 'sky',
      render: () => (ctx ? <OrderOfPlay ctx={ctx} live={live} featuredId={motd?.fixtureId} /> : <ComingSoon loaded={loaded} />)
    },
    {
      key: 'standings',
      title: 'Pool tables',
      detail: poolDetail,
      icon: ListOrdered,
      tone: 'lime',
      badge: poolsLive ? 'Live' : undefined,
      hidden: !hasPools,
      render: () => (ctx ? <TournamentPoolsView ctx={ctx} live={live} /> : <ComingSoon loaded={loaded} />)
    },
    {
      key: 'live',
      title: 'Live',
      detail: onCourt ? 'A match is on court now' : 'Live score & stream',
      icon: Radio,
      tone: 'rose',
      badge: onCourt ? 'Live' : undefined,
      // Opens the full stream overlay (video + score bug), same as /live/:sport.
      href: `/live/${slug}`,
      render: () => <LiveView sport={sport} />
    },
    {
      key: 'champions',
      title: 'Hall of Champions',
      detail: `${champions.length} past champions`,
      icon: Trophy,
      tone: 'amber',
      hidden: champions.length === 0,
      render: () => (champions.length ? <PastChampions sport={sport} /> : <ComingSoon loaded={loaded} />)
    },
    {
      key: 'knockouts',
      title: 'Knockouts',
      detail: 'Semifinals & finals',
      icon: GitBranch,
      tone: 'slate',
      hidden: !published,
      render: () => (ctx ? <TournamentBracketView ctx={ctx} live={live} /> : <ComingSoon loaded={loaded} />)
    },
    ...extraTabs.map((t) => ({ key: t.key, title: t.label, detail: '', icon: ScrollText, tone: 'slate' as const, render: t.render })),
    { key: 'recordings', title: 'Recordings', detail: 'Watch past matches', icon: Video, tone: 'slate', render: () => <RecordingsView sport={sport} /> },
    {
      key: 'rules',
      title: 'Rules',
      detail: 'Scoring & format',
      icon: ScrollText,
      tone: 'slate',
      hidden: !published,
      render: () => (ctx ? <TournamentRulesView ctx={ctx} /> : <ComingSoon loaded={loaded} />)
    },
    { key: 'photos', title: 'Photos', detail: 'From the courts', icon: Camera, tone: 'slate', href: `/photos?sport=${slug}` }
  ];

  const current = sectionKey ? sections.find((s) => s.key === sectionKey && s.render) : undefined;

  // ── Sub-page ────────────────────────────────────────────────────────────
  if (sectionKey) {
    return (
      <PlayerCardProvider ctx={ctx} live={live}>
      <div className="relative space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/${slug}`}
            className="group inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-black uppercase tracking-wide text-emerald-800 shadow-sm hover:border-emerald-400"
          >
            <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" aria-hidden />
            {card.label}
          </Link>
          {onCourt && sectionKey !== 'live' ? (
            <Link to={`/${slug}/live`} className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-1.5 text-[11px] font-black uppercase tracking-wide text-white">
              <span className="npl-glow-pulse size-1.5 rounded-full bg-white" aria-hidden /> Live now
            </Link>
          ) : null}
        </div>
        {current ? (
          <>
            <header className="flex items-center gap-3">
              <span className={`grid size-11 place-items-center rounded-2xl ${TONE[current.tone].icon}`}>
                <current.icon className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-700">{tournament?.title ?? card.label}</p>
                <h1 className="portal-display text-4xl sm:text-5xl text-ink tracking-wide leading-none">{current.title}</h1>
              </div>
            </header>
            <Reveal>{current.render!()}</Reveal>
          </>
        ) : (
          <p className="rounded-2xl border border-line bg-paper-soft px-6 py-12 text-center text-sm text-slate-500">
            This page isn't available yet. <Link to={`/${slug}`} className="font-bold text-emerald-700">Back to {card.label}</Link>
          </p>
        )}
      </div>
      </PlayerCardProvider>
    );
  }

  // ── Landing ─────────────────────────────────────────────────────────────
  return (
    <PlayerCardProvider ctx={ctx} live={live}>
    <div className="relative space-y-6">
      <Reveal className="relative z-10">
        <SportHero
          card={card}
          eyebrow={tournament ? `Season ${tournament.year}` : card.label}
          title={tournament?.title ?? card.label}
          meta={meta || registration?.shortDates || undefined}
          live={onCourt}
          actions={
            <Link
              to={`/score/${slug}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 text-white border border-white/30 font-bold text-xs uppercase tracking-wide px-4 py-2.5 backdrop-blur-sm hover:bg-white/20"
            >
              <Monitor className="size-3.5" aria-hidden />
              Court scoreboard
            </Link>
          }
        />
      </Reveal>

      {registration && registrationOpen(registration) ? (
        <Reveal delayMs={60} className="relative z-10">
          <RegistrationBanner config={registration} slug={slug} sport={sport} />
        </Reveal>
      ) : null}

      {ctx && motd && matchOfDayShown(ctx, motd) ? (
        <Reveal delayMs={70} className="relative z-10">
          <MatchOfDayCard ctx={ctx} live={live} motd={motd} scheduleHref={`/${slug}/schedule`} />
        </Reveal>
      ) : null}

      <Reveal delayMs={80} className="relative z-10">
        <nav aria-label={`${card.label} sections`} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {sections
            .filter((s) => s.key !== 'register' && !s.hidden)
            .map((s, i) => (
              <SectionTile key={s.key} s={s} to={s.href ?? `/${slug}/${s.key}`} featured={i < 2} />
            ))}
        </nav>
      </Reveal>

      <Reveal delayMs={120} className="relative z-10">
        <PhotoStrip images={card.galleryImages} slug={slug} />
      </Reveal>
    </div>
    </PlayerCardProvider>
  );
}

function SubHeading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b-2 border-ink pb-2">
      <h2 className="portal-display text-3xl text-ink tracking-wide leading-none">{title}</h2>
      {note ? <p className="text-sm font-semibold text-slate-500">{note}</p> : null}
    </div>
  );
}

function SectionTile({ s, to, featured }: { s: Section; to: string; featured: boolean }) {
  const tone = TONE[s.tone];
  const live = s.badge === 'Live';
  return (
    <Link
      to={to}
      className={`group relative flex flex-col justify-between gap-4 overflow-hidden rounded-3xl border bg-gradient-to-br ${tone.glow} to-white p-4 sm:p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg ${
        live ? 'border-rose-300 ring-2 ring-rose-200' : 'border-line'
      } ${tone.ring} ${featured ? 'min-h-[9.5rem] sm:min-h-[11rem]' : 'min-h-[7.5rem] sm:min-h-[9rem]'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`grid size-10 sm:size-12 place-items-center rounded-2xl shadow-sm ${tone.icon}`}>
          <s.icon className="size-5 sm:size-6" aria-hidden />
        </span>
        {s.badge ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
              live ? 'bg-rose-500 text-white' : 'bg-emerald-600 text-white'
            }`}
          >
            {live ? <span className="npl-glow-pulse size-1.5 rounded-full bg-white" aria-hidden /> : null}
            {s.badge}
          </span>
        ) : null}
      </div>
      <div className="space-y-0.5">
        <p className={`portal-display leading-none tracking-wide text-ink ${featured ? 'text-2xl sm:text-4xl' : 'text-xl sm:text-3xl'}`}>{s.title}</p>
        <p className="flex items-center gap-1 text-xs font-semibold text-slate-500">
          <span className="truncate">{s.detail}</span>
          <ChevronRight className="ml-auto size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </p>
      </div>
    </Link>
  );
}

function PhotoStrip({ images, slug }: { images: string[]; slug: string }) {
  if (images.length === 0) return null;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-black uppercase tracking-[0.14em] text-ink">On court</h2>
        <Link to={`/photos?sport=${slug}`} className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 hover:text-emerald-800">
          All photos →
        </Link>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
        {images.map((src) => (
          <img
            key={src}
            src={src}
            alt=""
            loading="lazy"
            className="h-40 sm:h-48 w-auto aspect-[4/3] object-cover rounded-2xl border border-line shadow-sm snap-start"
          />
        ))}
      </div>
    </section>
  );
}

function ComingSoon({ loaded }: { loaded: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-paper-soft px-6 py-12 text-center space-y-2">
      <CalendarClock className="size-8 mx-auto text-emerald-600" aria-hidden />
      <p className="portal-display text-3xl text-ink tracking-wide">
        {loaded ? 'Draw coming soon' : 'Loading…'}
      </p>
      {loaded ? (
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Pools and the match schedule will appear here as soon as the organisers publish them.
        </p>
      ) : null}
    </div>
  );
}
