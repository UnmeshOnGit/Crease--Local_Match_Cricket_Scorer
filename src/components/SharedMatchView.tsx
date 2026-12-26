import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, ShieldAlert } from 'lucide-react';
import { deriveMatchState, formatRate, getPlayerName, getTeamById } from '../engine/rules';
import { LoadedShare, loadSharedMatch } from '../lib/firestoreSync';
import { CricketBallIcon } from './BrandLogo';

interface SharedMatchViewProps {
  shareId: string;
  onExit: () => void;
}

export const SharedMatchView: React.FC<SharedMatchViewProps> = ({ shareId, onExit }) => {
  const [data, setData] = useState<LoadedShare | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    loadSharedMatch(shareId)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setError('This shared scorecard link does not exist or has been removed.');
        } else {
          setData(res);
          setSelectedIdx(Math.max(0, res.match.activeInningsIndex));
        }
      })
      .catch(() => {
        if (!active) return;
        setError('Could not load this shared match right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareId]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
        <p className="text-sm font-semibold text-[var(--ink-muted)]">Loading shared scorecard…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 text-center">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--wicket-soft)] text-[var(--wicket)] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold">Scorecard unavailable</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">{error}</p>
          <button
            type="button"
            onClick={onExit}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            Go to Crease
          </button>
        </div>
      </div>
    );
  }

  const { match } = data;
  const { inningsStates, result } = deriveMatchState(match);
  const safeIdx = Math.max(0, Math.min(inningsStates.length - 1, selectedIdx));
  const activeState = inningsStates[safeIdx];
  const battingTeam = activeState ? getTeamById(match, activeState.battingTeamId) : null;
  const bowlingTeam = activeState ? getTeamById(match, activeState.bowlingTeamId) : null;

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)]">
      <header className="sticky top-0 z-20 h-[52px] bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-2 text-sm font-extrabold font-display text-[var(--accent)] hover:opacity-85"
        >
          <ArrowLeft className="w-4 h-4 text-[var(--ink-muted)]" />
          <CricketBallIcon className="w-4 h-4 shrink-0" />
          <span>Crease</span>
        </button>
        <span className="text-xs font-bold text-[var(--accent)]">Read-only scorecard</span>
      </header>

      <main className="mx-auto max-w-4xl px-4 sm:px-6 py-6 pb-16 space-y-5">
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5">
          <p className="text-xs text-[var(--ink-muted)] font-medium">
            {data.venue} · {data.dateISO} · {match.settings.overs} overs
          </p>
          <h1 className="mt-1 text-xl sm:text-2xl font-extrabold">{data.title}</h1>
          <p className="mt-1.5 text-sm font-bold text-[var(--accent)]">
            {result.summary || data.resultSummary}
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] overflow-x-auto">
          {inningsStates.map((st, idx) => {
            const t = getTeamById(match, st.battingTeamId);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                  safeIdx === idx
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                {t.shortName} {st.totalRuns}/{st.wickets} ({st.oversText})
              </button>
            );
          })}
        </div>

        {activeState && battingTeam && bowlingTeam && (
          <>
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-baseline justify-between">
                <h2 className="text-base font-bold">{battingTeam.name} batting</h2>
                <span className="font-mono text-sm font-bold tabular-nums">
                  {activeState.totalRuns}/{activeState.wickets} ({activeState.oversText} ov)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)]">
                      <th className="py-2.5 px-4">Batter</th>
                      <th className="py-2.5 px-3 text-right">R</th>
                      <th className="py-2.5 px-3 text-right">B</th>
                      <th className="py-2.5 px-3 text-right">4s</th>
                      <th className="py-2.5 px-3 text-right">6s</th>
                      <th className="py-2.5 px-4 text-right">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                    {activeState.battingStats.map((b) => (
                      <tr key={b.playerId}>
                        <td className="py-2.5 px-4">
                          <p className="font-bold">{b.name}</p>
                          <p className="text-xs text-[var(--ink-muted)]">{b.dismissalText}</p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">{b.runs}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">{b.balls}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">{b.fours}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">{b.sixes}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                          {formatRate(b.strikeRate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {activeState.didNotBatIds.length > 0 && (
                <div className="px-4 py-3 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                  <strong className="text-[var(--ink)]">Did not bat: </strong>
                  {activeState.didNotBatIds.map((id) => getPlayerName(battingTeam, id)).join(', ')}
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
                <h2 className="text-base font-bold">{bowlingTeam.name} bowling</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)]">
                      <th className="py-2.5 px-4">Bowler</th>
                      <th className="py-2.5 px-3 text-right">O</th>
                      <th className="py-2.5 px-3 text-right">M</th>
                      <th className="py-2.5 px-3 text-right">R</th>
                      <th className="py-2.5 px-3 text-right">W</th>
                      <th className="py-2.5 px-4 text-right">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                    {activeState.bowlingStats.map((bw) => (
                      <tr key={bw.playerId}>
                        <td className="py-2.5 px-4 font-bold">{bw.name}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">{bw.oversText}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">{bw.maidens}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">{bw.runs}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[var(--wicket)] tabular-nums">{bw.wickets}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                          {formatRate(bw.economy)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};
