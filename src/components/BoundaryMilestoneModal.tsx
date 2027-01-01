import React, { useEffect } from 'react';
import { Trophy, X } from 'lucide-react';

export interface BoundaryMilestoneData {
  id: string;
  kind: 'four' | 'six';
  tournamentName: string;
  totalFours: number;
  totalSixes: number;
}

interface BoundaryMilestoneModalProps {
  milestone: BoundaryMilestoneData | null;
  onDismiss: () => void;
  durationMs?: number;
}

export const BoundaryMilestoneModal: React.FC<BoundaryMilestoneModalProps> = ({
  milestone,
  onDismiss,
  durationMs = 3500,
}) => {
  useEffect(() => {
    if (!milestone) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [milestone, durationMs, onDismiss]);

  if (!milestone) return null;

  const isSix = milestone.kind === 'six';

  return (
    <div
      className="fixed inset-x-0 top-14 sm:top-16 z-50 flex justify-center px-3 sm:px-6 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div
        key={milestone.id}
        className={`pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-2xl border shadow-2xl bg-[var(--surface)] animate-boundary-pop ${
          isSix ? 'border-[var(--amber)]/60' : 'border-[var(--accent)]/60'
        }`}
      >
        <div
          className={`px-4 pt-3.5 pb-3 flex items-start justify-between gap-3 ${
            isSix
              ? 'bg-gradient-to-br from-[var(--amber)]/15 via-transparent to-transparent'
              : 'bg-gradient-to-br from-[var(--accent)]/15 via-transparent to-transparent'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center font-display text-2xl font-black text-white shadow-sm shrink-0 ${
                isSix ? 'bg-[var(--amber)]' : 'bg-[var(--accent)]'
              }`}
            >
              {isSix ? '6' : '4'}
            </div>
            <div className="min-w-0">
              <p
                className={`font-display text-lg font-black tracking-tight leading-none ${
                  isSix ? 'text-[var(--amber)]' : 'text-[var(--accent)]'
                }`}
              >
                {isSix ? 'SIX!' : 'FOUR!'}
              </p>
              <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)] truncate">
                <Trophy className="w-3 h-3 shrink-0" />
                <span className="truncate">{milestone.tournamentName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss boundary popup"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pb-3.5 pt-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)] mb-2">
            Tournament total boundaries
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <div
              className={`rounded-xl border px-3 py-2 flex items-baseline justify-between gap-2 ${
                !isSix
                  ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
              }`}
            >
              <span className="text-xs font-bold text-[var(--ink-muted)]">Fours</span>
              <span
                className={`font-mono text-2xl font-black tabular-nums leading-none ${
                  !isSix ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                }`}
              >
                {milestone.totalFours}
              </span>
            </div>
            <div
              className={`rounded-xl border px-3 py-2 flex items-baseline justify-between gap-2 ${
                isSix
                  ? 'border-[var(--amber)]/50 bg-[var(--amber-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
              }`}
            >
              <span className="text-xs font-bold text-[var(--ink-muted)]">Sixes</span>
              <span
                className={`font-mono text-2xl font-black tabular-nums leading-none ${
                  isSix ? 'text-[var(--amber)]' : 'text-[var(--ink)]'
                }`}
              >
                {milestone.totalSixes}
              </span>
            </div>
          </div>
        </div>

        <div className="h-1 w-full bg-[var(--surface-muted)] overflow-hidden">
          <div
            className={`h-full w-full animate-boundary-timer ${
              isSix ? 'bg-[var(--amber)]' : 'bg-[var(--accent)]'
            }`}
            style={{ animationDuration: `${durationMs}ms` }}
          />
        </div>
      </div>
    </div>
  );
};
