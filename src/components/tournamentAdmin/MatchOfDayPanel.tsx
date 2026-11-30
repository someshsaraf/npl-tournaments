import { useEffect, useState } from 'react';
import { categoryLabel, type Tournament } from '../../data/tournament';
import { setMatchOfDay, useMatchOfDay } from '../../data/matchOfDay';
import { compareFixtureTime, formatFixtureDate, isByeFixture, resolveSide, resultFor, type TournamentContext } from '../../utils/tournament';
import { Btn, FieldLabel, Notice, Panel, inputCls } from './ui';

const ROUND = { pool: 'Group', quarterfinal: 'QF', semifinal: 'SF', final: 'Final' } as const;

/**
 * Pick one match to spotlight on the residents' landing page, with an
 * optional line about it. Saved straight away (no Publish needed), but the
 * match itself must be in the published schedule for residents to see it.
 */
export function MatchOfDayPanel({ t, ctx }: { t: Tournament; ctx: TournamentContext }) {
  const current = useMatchOfDay(t.sport);
  const [fixtureId, setFixtureId] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // Start from what's saved.
  useEffect(() => {
    setFixtureId(current?.fixtureId ?? '');
    setNote(current?.note ?? '');
  }, [current?.fixtureId, current?.note]);

  const options = t.fixtures
    .filter((f) => !isByeFixture(f) && !resultFor(ctx, f.id))
    .sort(compareFixtureTime)
    .map((f) => {
      const cat = t.categories.find((c) => c.id === f.categoryId);
      const when = f.date ? `${formatFixtureDate(f.date)}${f.time ? ` ${f.time}` : ''}` : 'No date';
      return {
        id: f.id,
        label: `${when} · ${cat ? categoryLabel(cat) : ''} ${ROUND[f.stage]} · ${resolveSide(ctx, f.sideA).label} vs ${resolveSide(ctx, f.sideB).label}`
      };
    });
  const savedMissing = current && !t.fixtures.some((f) => f.id === current.fixtureId);

  const save = (id: string | null) =>
    setMatchOfDay(t.sport, id, note)
      .then(() => setMsg({ tone: 'ok', text: id ? 'Saved — it shows on the residents’ page now.' : 'Cleared.' }))
      .catch((e) => setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save.' }));

  return (
    <Panel
      title="Match of the day"
      subtitle="Spotlight one match on the residents' landing page — both players' records, your line about it, the time, then the live score and result. It shows until the end of that match's day. Saved straight away; the match must be in the published schedule."
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="block">
          <FieldLabel>Match</FieldLabel>
          <select value={fixtureId} onChange={(e) => setFixtureId(e.target.value)} className={inputCls}>
            <option value="">— None —</option>
            {current && !options.some((o) => o.id === current.fixtureId) && !savedMissing ? (
              <option value={current.fixtureId}>(Current — already played)</option>
            ) : null}
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <FieldLabel>Line about it (optional)</FieldLabel>
          <input
            value={note}
            maxLength={140}
            onChange={(e) => setNote(e.target.value)}
            className={inputCls}
            placeholder="e.g. Last year's finalists meet again"
          />
        </label>
        <div className="flex gap-2">
          <Btn tone="primary" onClick={() => save(fixtureId || null)} disabled={!fixtureId}>
            Save
          </Btn>
          {current ? (
            <Btn onClick={() => save(null)}>Clear</Btn>
          ) : null}
        </div>
      </div>
      {savedMissing ? <Notice tone="warn">The saved match of the day is no longer in the schedule — pick another or clear it.</Notice> : null}
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
    </Panel>
  );
}
