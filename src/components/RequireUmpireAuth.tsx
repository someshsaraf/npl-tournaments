import { Outlet } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

/**
 * Gates the umpire match desk (/umpire/*): an umpire pass (private umpire
 * link) or a staff pass. The server enforces what an umpire may change
 * (server/rules.ts), so this is the UI half.
 */
export function RequireUmpireAuth() {
  const { admin, umpire, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden />
      </div>
    );
  }

  if (!admin && !umpire) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-2 text-center">
          <h1 className="text-lg font-bold text-white">Umpires only</h1>
          <p className="text-sm text-slate-400">Open the umpire link you were given on this device to use the match desk.</p>
        </div>
      </div>
    );
  }

  return <Outlet />;
}

export default RequireUmpireAuth;
