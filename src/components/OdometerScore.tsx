import React, { useEffect, useRef, useState } from 'react';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

interface OdometerDigitProps {
  digit: number;
  /** Place value from the right (0 = ones, 1 = tens, 2 = hundreds) for subtle wave stagger */
  placeIndex: number;
  /** Roll in from 0 when a brand-new place value appears after initial mount (e.g. 9 -> 10) */
  rollOnMount: boolean;
}

const OdometerDigit: React.FC<OdometerDigitProps> = ({
  digit,
  placeIndex,
  rollOnMount,
}) => {
  const safeDigit = Math.max(0, Math.min(9, Math.floor(digit)));
  const [displayedDigit, setDisplayedDigit] = useState<number>(rollOnMount ? 0 : safeDigit);
  const [hasTransition, setHasTransition] = useState<boolean>(!rollOnMount);

  useEffect(() => {
    if (rollOnMount) {
      // Trigger a roll from 0 to target digit on the next animation frame
      const frame = window.requestAnimationFrame(() => {
        setHasTransition(true);
        setDisplayedDigit(safeDigit);
      });
      return () => window.cancelAnimationFrame(frame);
    }
    setHasTransition(true);
    setDisplayedDigit(safeDigit);
  }, [safeDigit, rollOnMount]);

  const delayMs = Math.min(placeIndex * 45, 180);

  return (
    <span
      className="relative inline-block overflow-hidden h-[1.12em] leading-[1.12em] align-bottom"
      aria-hidden="true"
    >
      {/* Invisible spacer locks exact font width for this digit */}
      <span className="invisible block leading-[1.12em] tabular-nums">
        {safeDigit}
      </span>
      <span
        className={`absolute top-0 left-0 right-0 flex flex-col will-change-transform motion-reduce:transition-none ${
          hasTransition
            ? 'transition-transform duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
            : ''
        }`}
        style={{
          transform: `translateY(-${displayedDigit * 10}%)`,
          transitionDelay: hasTransition ? `${delayMs}ms` : '0ms',
        }}
      >
        {DIGITS.map((d) => (
          <span
            key={d}
            className="block h-[1.12em] leading-[1.12em] text-center tabular-nums"
          >
            {d}
          </span>
        ))}
      </span>
    </span>
  );
};

interface OdometerNumberProps {
  value: number;
  className?: string;
}

export const OdometerNumber: React.FC<OdometerNumberProps> = ({ value, className = '' }) => {
  const safeVal = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  const chars = String(safeVal).split('').map(Number);

  // Track initial mount so numbers don't spin on first page load,
  // while newly added digits after mount (e.g. 9 -> 10, 99 -> 100) smoothly roll into place.
  const prevLenRef = useRef<number | null>(null);
  const prevLen = prevLenRef.current;

  useEffect(() => {
    prevLenRef.current = chars.length;
  }, [chars.length]);

  return (
    <span
      className={`inline-flex items-baseline tabular-nums leading-[1.12em] ${className}`}
      aria-label={String(safeVal)}
    >
      {chars.map((digit, idx) => {
        const placeIndex = chars.length - 1 - idx;
        const isNewPlaceAfterMount = prevLen !== null && placeIndex >= prevLen;
        return (
          <OdometerDigit
            key={`p-${placeIndex}`}
            digit={digit}
            placeIndex={placeIndex}
            rollOnMount={isNewPlaceAfterMount}
          />
        );
      })}
    </span>
  );
};

interface OdometerScoreProps {
  runs: number;
  wickets: number;
  className?: string;
  slashClassName?: string;
}

/**
 * Broadcast-style rolling digit odometer for cricket match scores (runs/wickets).
 * Renders immediately on initial load, then rolls each changed digit smoothly into place on updates.
 */
export const OdometerScore: React.FC<OdometerScoreProps> = ({
  runs,
  wickets,
  className = '',
  slashClassName = 'opacity-80',
}) => {
  const safeRuns = Math.max(0, Math.floor(Number.isFinite(runs) ? runs : 0));
  const safeWickets = Math.max(0, Math.floor(Number.isFinite(wickets) ? wickets : 0));

  return (
    <span
      className={`inline-flex items-baseline font-mono tabular-nums leading-[1.12em] ${className}`}
      aria-label={`${safeRuns}/${safeWickets}`}
    >
      <OdometerNumber value={safeRuns} />
      <span aria-hidden="true" className={`leading-[1.12em] ${slashClassName}`}>
        /
      </span>
      <OdometerNumber value={safeWickets} />
    </span>
  );
};
