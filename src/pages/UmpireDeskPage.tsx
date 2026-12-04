import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { BrandBanner } from '../components/BrandBanner';
import { LivePanel } from '../components/tournamentAdmin/LivePanel';
import { usePublishedTournament } from '../components/tournamentViews/useTournament';
import { SPORT_CARDS, sportFromParam } from '../data/sports';
import { SPORT_LABEL, type Sport } from '../data/tournamentData';

const SPORTS = SPORT_CARDS.filter((c): c is (typeof SPORT_CARDS)[number] & { sport: Sport } => c.sport !== null);

/**
 * Umpire match desk (/umpire/:sport), opened with the private umpire link:
 * every scheduled match with Start, an ad-hoc match, walkovers and the match
 * on court. Start opens the score page, which comes back here when the
 * match is over. An umpire pass can't reach any other admin page.
 */
export default function UmpireDeskPage() {
  const { sport: param } = useParams<{ sport?: string }>();
  const sport = sportFromParam(param);

  if (!param) {
    return (
      <Shell subtitle="Match desk">
        <div className="mx-auto grid max-w-xl gap-3 sm:grid-cols-2">
          {SPORTS.map((c) => (
            <Link
              key={c.slug}
              to={`/umpire/${c.slug}`}
              className="group flex items-center justify-between rounded-2xl border border-slate-700 bg-slate-900 px-5 py-4 hover:border-lime-400/60"
            >
              <span className="text-lg font-black text-white">{c.label}</span>
              <ArrowRight className="size-5 text-slate-500 group-hover:text-lime-300" aria-hidden />
            </Link>
          ))}
        </div>
      </Shell>
    );
  }
  if (!sport) return <Navigate to="/umpire" replace />;
  return <SportDesk sport={sport} />;
}

function SportDesk({ sport }: { sport: Sport }) {
  const { loaded, tournament, ctx, live } = usePublishedTournament(sport);
  return (
    <Shell subtitle={`${SPORT_LABEL[sport]} · Match desk`}>
      {SPORTS.length > 1 ? (
        <Link to="/umpire" className="text-emerald-400 hover:text-emerald-300 text-sm font-semibold">
          ← All sports
        </Link>
      ) : null}
      {loaded ? (
        <LivePanel sport={sport} published={tournament} ctx={ctx} live={live} umpire />
      ) : (
        <p className="text-sm text-slate-500">Loading…</p>
      )}
    </Shell>
  );
}

function Shell({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8 font-sans space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col items-center gap-2 border-b border-slate-800 pb-5 pt-1">
        <BrandBanner size="sm" subtitle={subtitle} />
        <p className="text-[10px] text-slate-500 font-mono tracking-wider uppercase">Umpire</p>
      </div>
      {children}
    </div>
  );
}
