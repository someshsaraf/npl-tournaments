import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { adminLinkLogin, umpireLinkLogin } from '../utils/authClient';

/**
 * Private links: /admin/key#<key> (staff) and /umpire/key#<key> (umpire). The key is after "#", so it never
 * reaches the server logs or other sites; it's wiped from the address bar
 * straight away, swapped for the normal staff pass, and the admin opens.
 */
export default function AdminKeyPage({ kind = 'admin' }: { kind?: 'admin' | 'umpire' }) {
  const umpire = kind === 'umpire';
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const key = decodeURIComponent(window.location.hash.replace(/^#/, '')).trim();
    // Drop the key from the address bar and history before anything else.
    window.history.replaceState(null, '', umpire ? '/umpire/key' : '/admin/key');
    if (!key) {
      setError('This link is incomplete.');
      return;
    }
    void (async () => {
      try {
        await (umpire ? umpireLinkLogin(key) : adminLinkLogin(key));
        await refresh();
        navigate(umpire ? '/umpire' : '/admin/sports', { replace: true });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not open the admin.');
      }
    })();
  }, [navigate, refresh, umpire]);

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3 text-center">
        {error ? (
          <>
            <p className="text-sm text-red-400 font-medium" role="alert">
              {error}
            </p>
            {umpire ? (
              <p className="text-xs text-slate-400">Ask the organisers for the current umpire link.</p>
            ) : (
              <Link to="/admin/login" className="inline-block text-sm font-bold text-indigo-300 hover:text-indigo-200">
                Use the admin code instead
              </Link>
            )}
          </>
        ) : (
          <p className="inline-flex items-center gap-2 text-sm text-slate-300">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {umpire ? 'Opening match desk…' : 'Opening admin…'}
          </p>
        )}
      </div>
    </div>
  );
}
