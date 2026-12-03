import { useState } from 'react';

/**
 * Score desk: end a match early (injury, light, …). The admin types why and
 * confirms who wins — by default the side ahead on games; when it's level
 * they must pick. The result is saved with the score as it stands.
 */
export function StopMatchDialog({
  name1,
  name2,
  games1,
  games2,
  scoreLine,
  busy,
  error,
  onCancel,
  onStop
}: {
  name1: string;
  name2: string;
  games1: number;
  games2: number;
  scoreLine: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onStop: (winner: 1 | 2, reason: string) => void;
}) {
  const leader: 1 | 2 | null = games1 > games2 ? 1 : games2 > games1 ? 2 : null;
  const [winner, setWinner] = useState<1 | 2 | null>(leader);
  const [reason, setReason] = useState('');
  const ready = !!winner && reason.trim().length > 0;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-labelledby="stop-match-title">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div>
          <h2 id="stop-match-title" className="text-lg font-black">
            Stop match
          </h2>
          <p className="text-sm text-slate-400">
            The match is recorded as finished at the current score ({scoreLine}) with your reason.
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Winner</p>
          <div className="grid grid-cols-2 gap-2">
            {([1, 2] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => setWinner(side)}
                aria-pressed={winner === side}
                className={`rounded-xl border px-3 py-2.5 text-left text-sm font-bold ${
                  winner === side ? 'border-lime-300 bg-lime-300 text-slate-950' : 'border-slate-600 bg-slate-800 text-slate-100'
                }`}
              >
                {side === 1 ? name1 : name2}
                <span className="block text-xs font-semibold opacity-70">
                  {side === 1 ? games1 : games2} {(side === 1 ? games1 : games2) === 1 ? 'game' : 'games'}
                </span>
              </button>
            ))}
          </div>
          {leader === null ? <p className="text-xs text-amber-300">Games are level — pick who wins.</p> : null}
        </div>

        <label className="block space-y-1.5" htmlFor="stop-reason">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Reason</span>
          <textarea
            id="stop-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            rows={3}
            placeholder="e.g. Anand injured his ankle and retired"
            className="w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-lime-300"
          />
        </label>

        {error ? <p className="text-sm font-semibold text-rose-300">{error}</p> : null}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="rounded-xl border border-slate-600 px-4 py-2 text-sm font-bold text-slate-200">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => winner && onStop(winner, reason)}
            disabled={!ready || busy}
            className="rounded-xl bg-rose-500 px-4 py-2 text-sm font-black text-white disabled:opacity-40"
          >
            {busy ? 'Saving…' : 'Stop & record result'}
          </button>
        </div>
      </div>
    </div>
  );
}
