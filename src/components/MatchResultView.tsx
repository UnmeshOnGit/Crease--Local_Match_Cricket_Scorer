import React, { useEffect, useState } from 'react';
import { Award, ClipboardList, Gavel, Home, Play, RotateCcw, Trophy } from 'lucide-react';
import { deriveMatchState, getTeamById, isUnderlyingMatchTie } from '../engine/rules';
import { Match, MatchTieDecision } from '../engine/types';

interface MatchResultViewProps {
  match: Match;
  onViewScorecard: () => void;
  onStartSuperOver: () => void;
  onFinishTie: () => void;
  onDecideTie?: (decision: MatchTieDecision) => void;
  onUndoLastBall?: () => void;
  lastBallLabel?: string;
  onGoHome: () => void;
  onOpenTournament?: () => void;
}

export const MatchResultView: React.FC<MatchResultViewProps> = ({
  match,
  onViewScorecard,
  onStartSuperOver,
  onFinishTie,
  onDecideTie,
  onUndoLastBall,
  lastBallLabel,
  onGoHome,
  onOpenTournament,
}) => {
  const { inningsStates, result } = deriveMatchState(match);
  const canStartSuperOver =
    result.status === 'tied' && match.settings.superOverForTies;
  const isRawTie = isUnderlyingMatchTie(match, inningsStates);
  const canOrganiserDecideTie =
    !match.settings.superOverForTies && isRawTie && Boolean(onDecideTie);
  const needsDecision = canOrganiserDecideTie && match.status !== 'completed';

  const [editingDecision, setEditingDecision] = useState(needsDecision);
  const [decisionReason, setDecisionReason] = useState(match.tieDecision?.reason ?? '');

  useEffect(() => {
    setDecisionReason(match.tieDecision?.reason ?? '');
  }, [match.id, match.tieDecision?.reason]);

  useEffect(() => {
    if (needsDecision) {
      setEditingDecision(true);
    }
  }, [needsDecision]);

  const submitTieDecision = (outcome: 'winner' | 'tie', winnerTeamId: string | null) => {
    if (!onDecideTie) return;
    const cleanReason = decisionReason.trim().slice(0, 80);
    onDecideTie({
      outcome,
      winnerTeamId: outcome === 'winner' ? winnerTeamId : null,
      ...(cleanReason ? { reason: cleanReason } : {}),
      decidedAt: Date.now(),
    });
    setEditingDecision(false);
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 pb-20">
      <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 sm:p-8 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
          <Award className="w-7 h-7" />
        </div>
        <p className="mt-4 text-xs font-semibold text-[var(--ink-muted)]">
          {match.venue} · {match.dateISO}
        </p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">
          {result.summary}
        </h1>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
          {inningsStates.slice(0, 2).map((st, idx) => {
            const team = getTeamById(match, st.battingTeamId);
            const isWinner = result.winnerTeamId === team.id;
            return (
              <div
                key={idx}
                className={`rounded-2xl p-4 border ${
                  isWinner
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                }`}
              >
                <p className="text-xs font-semibold text-[var(--ink-muted)]">{team.name}</p>
                <p className="mt-1 font-display text-3xl font-extrabold text-[var(--ink)] tabular-nums">
                  {st.totalRuns}/{st.wickets}
                </p>
                <p className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                  {st.oversText} overs
                </p>
              </div>
            );
          })}
        </div>

        {/* Super Over summary if played */}
        {inningsStates.length > 2 && (
          <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] text-xs font-mono text-[var(--ink-muted)] tabular-nums space-y-1">
            {inningsStates.slice(2).map((st, idx) => {
              const inn = match.innings[idx + 2];
              const t = getTeamById(match, st.battingTeamId);
              return (
                <p key={idx}>
                  Super Over {inn?.superOverRound ?? 1} · {t.name}: {st.totalRuns}/{st.wickets} ({st.oversText} ov)
                </p>
              );
            })}
          </div>
        )}

        {/* Organiser Tie Decision Panel (when Super Over is disabled) */}
        {canOrganiserDecideTie && (needsDecision || editingDecision) && (
          <div className="mt-6 rounded-2xl border border-[var(--amber)]/50 bg-[var(--amber-soft)]/50 p-4 sm:p-5 text-left">
            <div className="flex items-start gap-2.5">
              <Gavel className="w-5 h-5 text-[var(--amber)] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-extrabold text-[var(--ink)]">
                  Organiser decision — choose final result
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Super Over is turned off for this match. Pick the winning team or keep the match tied.
                </p>
              </div>
            </div>

            <div className="mt-3.5">
              <label
                htmlFor="tie-decision-reason"
                className="block text-[11px] font-bold text-[var(--ink-muted)] uppercase tracking-wide mb-1.5"
              >
                Reason (optional)
              </label>
              <input
                id="tie-decision-reason"
                type="text"
                maxLength={80}
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder="e.g. Boundary count, coin toss, bowl-out, higher NRR"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {match.teams.map((team) => {
                const isSelected =
                  match.tieDecision?.outcome === 'winner' &&
                  match.tieDecision.winnerTeamId === team.id;
                return (
                  <button
                    key={team.id}
                    type="button"
                    onClick={() => submitTieDecision('winner', team.id)}
                    className={`min-h-[48px] px-4 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--accent)]/50 bg-[var(--surface)] text-[var(--accent)] hover:bg-[var(--accent-soft)]'
                    }`}
                  >
                    <Trophy className="w-4 h-4 shrink-0" />
                    <span className="truncate">{team.name} wins</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => submitTieDecision('tie', null)}
              className={`mt-2.5 w-full min-h-[44px] px-4 rounded-xl border text-sm font-bold transition-colors ${
                match.tieDecision?.outcome === 'tie'
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              Keep match as a tie
            </button>

            {!needsDecision && (
              <button
                type="button"
                onClick={() => {
                  setDecisionReason(match.tieDecision?.reason ?? '');
                  setEditingDecision(false);
                }}
                className="mt-2 w-full py-1.5 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        <div className="mt-7 flex flex-col gap-2.5">
          {canStartSuperOver && (
            <button
              type="button"
              onClick={onStartSuperOver}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--amber)] text-white text-sm font-bold hover:opacity-90"
            >
              <Play className="w-4 h-4" />
              Start Super Over
            </button>
          )}
          {canStartSuperOver && match.status !== 'completed' && (
            <button
              type="button"
              onClick={onFinishTie}
              className="w-full min-h-[46px] rounded-xl border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]"
            >
              Keep match as a tie
            </button>
          )}
          {canOrganiserDecideTie && !needsDecision && !editingDecision && (
            <button
              type="button"
              onClick={() => {
                setDecisionReason(match.tieDecision?.reason ?? '');
                setEditingDecision(true);
              }}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--amber)]/50 bg-[var(--amber-soft)]/50 text-[var(--amber)] text-sm font-bold hover:opacity-90 transition-opacity"
            >
              <Gavel className="w-4 h-4" />
              Change tie decision
            </button>
          )}
          <button
            type="button"
            onClick={onViewScorecard}
            className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold"
          >
            <ClipboardList className="w-4 h-4" />
            View full scorecard
          </button>
          {onUndoLastBall && (
            <button
              type="button"
              onClick={onUndoLastBall}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--amber)]/50 bg-[var(--amber-soft)]/70 text-[var(--amber)] text-sm font-bold hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Undo last {lastBallLabel || 'ball'} &amp; resume scoring</span>
            </button>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {onOpenTournament && (
              <button
                type="button"
                onClick={onOpenTournament}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <Trophy className="w-4 h-4" />
                Tournament table
              </button>
            )}
            <button
              type="button"
              onClick={onGoHome}
              className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] ${
                onOpenTournament ? '' : 'sm:col-span-2'
              }`}
            >
              <Home className="w-4 h-4" />
              Back to home
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
