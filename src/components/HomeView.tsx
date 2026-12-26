import React, { useState } from 'react';
import {
  ChevronRight,
  Download,
  Play,
  Plus,
  Trash2,
  Trophy,
  ClipboardList,
} from 'lucide-react';
import { deriveMatchState, getTeamById } from '../engine/rules';
import { Match, Tournament } from '../engine/types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ConfirmModal } from './ConfirmModal';

interface HomeViewProps {
  matches: Match[];
  tournaments: Tournament[];
  onNewMatch: () => void;
  onResumeMatch: (matchId: string) => void;
  onViewScorecard: (matchId: string) => void;
  onDeleteMatch: (matchId: string) => void;
  onOpenTournaments: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  matches,
  tournaments,
  onNewMatch,
  onResumeMatch,
  onViewScorecard,
  onDeleteMatch,
  onOpenTournaments,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Match | null>(null);

  const liveMatches = matches.filter((m) => m.status !== 'completed');
  const pastMatches = matches.filter((m) => m.status === 'completed');
  const latestLive = liveMatches[0] ?? null;

  const renderScoreLine = (match: Match) => {
    const { inningsStates, result } = deriveMatchState(match);
    if (inningsStates.length === 0) return 'Opening selection pending';
    const parts = inningsStates.slice(0, 2).map((s) => {
      const t = getTeamById(match, s.battingTeamId);
      return `${t.shortName} ${s.totalRuns}/${s.wickets} (${s.oversText})`;
    });
    if (match.status === 'completed') {
      return `${parts.join('  ·  ')}  —  ${result.summary}`;
    }
    return parts.join('  ·  ');
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 sm:py-8 pb-24 sm:pb-12">
      {/* Hero / Primary Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <p className="text-sm font-medium text-[var(--ink-muted)]">
              Offline ball-by-ball scorer
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--ink)]">
              Score every ball cleanly, right from the boundary.
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[var(--ink-muted)] max-w-xl leading-relaxed">
              Automatic strike rotation, extras, free hits, run-out positioning, maidens,
              full scorecards, and tournament tables—saved locally on every tap.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onNewMatch}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New match
            </button>
            <button
              type="button"
              onClick={onOpenTournaments}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:opacity-90 text-[var(--ink)] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Trophy className="w-4 h-4" />
              Tournaments{tournaments.length > 0 ? ` (${tournaments.length})` : ''}
            </button>
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] text-[var(--ink)] text-sm font-semibold hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Install app
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSGuide(true)}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] text-[var(--ink)] text-sm font-semibold hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Install on iOS
              </button>
            )}
          </div>
        </div>

        {/* Resume Match Card */}
        <div className="lg:col-span-5 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 flex flex-col justify-between">
          {latestLive ? (
            <>
              <div>
                <p className="text-xs font-semibold text-[var(--accent)]">
                  Match in progress
                </p>
                <h2 className="mt-1.5 text-xl font-bold text-[var(--ink)]">
                  {latestLive.teams[0].name} vs {latestLive.teams[1].name}
                </h2>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  {latestLive.venue} · {latestLive.settings.overs} overs · {latestLive.dateISO}
                </p>
                <div className="mt-4 rounded-xl bg-[var(--surface-muted)] p-4">
                  <p className="font-mono text-sm font-semibold text-[var(--ink)] tabular-nums">
                    {renderScoreLine(latestLive)}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onResumeMatch(latestLive.id)}
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-sm font-bold hover:opacity-90 transition-opacity"
                >
                  <Play className="w-4 h-4" />
                  Resume match
                </button>
                <button
                  type="button"
                  onClick={() => onViewScorecard(latestLive.id)}
                  className="min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  Scorecard
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col justify-center h-full py-4">
              <p className="text-sm font-semibold text-[var(--ink)]">No active match</p>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Start a new limited-overs fixture or create a round-robin tournament.
                Every ball is stored locally so you can refresh or go offline anytime.
              </p>
              <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-4">
                <div>
                  <p className="font-mono text-2xl font-bold text-[var(--ink)] tabular-nums">
                    {matches.length}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">Saved matches</p>
                </div>
                <div>
                  <p className="font-mono text-2xl font-bold text-[var(--ink)] tabular-nums">
                    {tournaments.length}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">Tournaments</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Other live/unfinished matches */}
      {liveMatches.length > 1 && (
        <section className="mt-8">
          <h2 className="text-lg font-bold text-[var(--ink)]">Other active matches</h2>
          <div className="mt-3 divide-y divide-[var(--border-subtle)] rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
            {liveMatches.slice(1).map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 p-4 hover:bg-[var(--surface-muted)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onResumeMatch(m.id)}
                  className="flex-1 text-left min-w-0"
                >
                  <p className="text-sm font-bold text-[var(--ink)] truncate">
                    {m.teams[0].name} vs {m.teams[1].name}
                  </p>
                  <p className="mt-0.5 text-xs font-mono text-[var(--ink-muted)] tabular-nums truncate">
                    {renderScoreLine(m)}
                  </p>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResumeMatch(m.id)}
                    className="min-h-[44px] px-3 rounded-lg text-xs font-bold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(m)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--wicket)] hover:bg-[var(--wicket-soft)]"
                    aria-label={`Delete ${m.teams[0].name} vs ${m.teams[1].name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Past matches */}
      <section className="mt-8">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-[var(--ink)]">Past matches</h2>
          <span className="text-xs font-mono text-[var(--ink-muted)] tabular-nums">
            {pastMatches.length} completed
          </span>
        </div>

        {pastMatches.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-[var(--border-subtle)] p-8 text-center">
            <ClipboardList className="w-6 h-6 mx-auto text-[var(--ink-muted)]" />
            <p className="mt-2 text-sm font-semibold text-[var(--ink)]">
              No completed matches yet
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Finished scorecards and shareable match summaries will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-3 divide-y divide-[var(--border-subtle)] rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
            {pastMatches.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 p-4 hover:bg-[var(--surface-muted)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onViewScorecard(m.id)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-bold text-[var(--ink)]">
                      {m.teams[0].name} vs {m.teams[1].name}
                    </span>
                    <span className="text-xs text-[var(--ink-muted)]">
                      {m.venue} · {m.dateISO}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-mono text-[var(--ink-muted)] tabular-nums">
                    {renderScoreLine(m)}
                  </p>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(m)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--wicket)] hover:bg-[var(--wicket-soft)]"
                    aria-label="Delete match"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewScorecard(m.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[var(--ink-muted)]"
                    aria-label="View scorecard"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete match?"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.teams[0].name} vs ${deleteTarget.teams[1].name} and all recorded deliveries from this device.`
            : ''
        }
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteMatch(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[var(--ink)]">Install on iPhone or iPad</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
              1. Tap the <strong>Share</strong> button in Safari.
              <br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[46px] rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-sm font-bold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
