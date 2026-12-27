import React, { useEffect, useState } from 'react';
import { formatRate } from '../engine/rules';

const CYCLE_INTERVAL_MS = 2000;

export function calculateProjectedScore(
  currentRunRate: number,
  maxOvers: number,
  totalRuns?: number,
  legalBalls?: number
): number {
  if (!Number.isFinite(maxOvers) || maxOvers <= 0) return 0;
  if (
    typeof totalRuns === 'number' &&
    typeof legalBalls === 'number' &&
    Number.isFinite(totalRuns) &&
    Number.isFinite(legalBalls) &&
    legalBalls > 0
  ) {
    return Math.max(0, Math.round((totalRuns / legalBalls) * maxOvers * 6));
  }
  if (!Number.isFinite(currentRunRate) || currentRunRate <= 0) return 0;
  return Math.max(0, Math.round(currentRunRate * maxOvers));
}

interface RunRateProjectedProps {
  currentRunRate: number;
  maxOvers: number;
  totalRuns?: number;
  legalBalls?: number;
  /** Only alternate with projected score when the 1st innings is actively in progress */
  canProject: boolean;
  /** Visual layout: stacked (ScoringDashboard hero) or inline (scorecards & live cards) */
  variant?: 'inline' | 'stacked';
  /** Prefix label for inline run rate, e.g. "CRR" or "RR" */
  rateLabel?: string;
  className?: string;
}

export const RunRateProjected: React.FC<RunRateProjectedProps> = ({
  currentRunRate,
  maxOvers,
  totalRuns,
  legalBalls,
  canProject,
  variant = 'inline',
  rateLabel = 'CRR',
  className = '',
}) => {
  const [showProjected, setShowProjected] = useState(false);

  const shouldCycle =
    canProject &&
    maxOvers > 0 &&
    (typeof legalBalls === 'number' ? legalBalls > 0 : currentRunRate > 0);

  useEffect(() => {
    if (!shouldCycle) {
      setShowProjected(false);
      return;
    }

    const timer = window.setInterval(() => {
      setShowProjected((prev) => !prev);
    }, CYCLE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [shouldCycle]);

  const rateText = formatRate(currentRunRate);
  const projectedScore = calculateProjectedScore(currentRunRate, maxOvers, totalRuns, legalBalls);

  if (!shouldCycle) {
    if (variant === 'stacked') {
      return (
        <div className={className}>
          <p className="text-[11px] font-semibold text-[var(--ink-muted)]">{rateLabel}</p>
          <p className="font-mono text-base sm:text-xl font-bold text-[var(--ink)] tabular-nums leading-tight">
            {rateText}
          </p>
        </div>
      );
    }
    return (
      <span className={className}>
        {rateLabel} {rateText}
      </span>
    );
  }

  if (variant === 'stacked') {
    return (
      <div
        className={`grid ${className}`}
        title={`${rateLabel} ${rateText} · Projected score ${projectedScore}`}
      >
        <div
          className={`col-start-1 row-start-1 transition-opacity duration-200 ${
            showProjected ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
          aria-hidden={showProjected}
        >
          <p className="text-[11px] font-semibold text-[var(--ink-muted)]">{rateLabel}</p>
          <p className="font-mono text-base sm:text-xl font-bold text-[var(--ink)] tabular-nums leading-tight">
            {rateText}
          </p>
        </div>
        <div
          className={`col-start-1 row-start-1 transition-opacity duration-200 ${
            showProjected ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          aria-hidden={!showProjected}
        >
          <p className="text-[11px] font-semibold text-[var(--accent)]">Proj</p>
          <p className="font-mono text-base sm:text-xl font-bold text-[var(--accent)] tabular-nums leading-tight">
            {projectedScore}
          </p>
        </div>
      </div>
    );
  }

  return (
    <span
      className={`inline-grid align-baseline ${className}`}
      title={`${rateLabel} ${rateText} · Projected score ${projectedScore}`}
    >
      <span
        className={`col-start-1 row-start-1 whitespace-nowrap transition-opacity duration-200 ${
          showProjected ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        aria-hidden={showProjected}
      >
        {rateLabel} {rateText}
      </span>
      <span
        className={`col-start-1 row-start-1 whitespace-nowrap text-[var(--accent)] transition-opacity duration-200 ${
          showProjected ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!showProjected}
      >
        Proj {projectedScore}
      </span>
    </span>
  );
};
