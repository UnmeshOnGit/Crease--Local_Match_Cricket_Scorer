import React, { useEffect } from 'react';
import { Trophy, X } from 'lucide-react';

export interface CricketEventAnimData {
  id: string;
  kind: 'four' | 'six' | 'wicket';
  subtitle?: string;
  tournament?: {
    name: string;
    totalFours: number;
    totalSixes: number;
  };
}

interface CricketEventAnimationProps {
  event: CricketEventAnimData | null;
  onDismiss: () => void;
  durationMs?: number;
}

const BURST_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

const HappyDuckSVG: React.FC<{ isSix: boolean }> = ({ isSix }) => (
  <svg
    viewBox="0 0 120 112"
    className="w-24 h-22 sm:w-28 sm:h-26 overflow-visible drop-shadow-md"
    aria-hidden="true"
  >
    {/* Ground shadow */}
    <ellipse cx="60" cy="104" rx="28" ry="5.5" fill="rgba(0,0,0,0.18)" />

    {/* Animated sparkles around happy duck */}
    <g className="cea-sparkle-1">
      <path
        d="M18 28 L20.5 22 L23 28 L29 30.5 L23 33 L20.5 39 L18 33 L12 30.5 Z"
        fill={isSix ? '#fbbf24' : '#34d399'}
      />
    </g>
    <g className="cea-sparkle-2">
      <path
        d="M100 22 L102 17 L104 22 L109 24 L104 26 L102 31 L100 26 L95 24 Z"
        fill={isSix ? '#fde047' : '#6ee7b7'}
      />
    </g>

    <g className={isSix ? 'cea-duck-super' : 'cea-duck-happy'}>
      {/* Feet */}
      <ellipse cx="48" cy="96" rx="9" ry="4.5" fill="#f97316" />
      <ellipse cx="72" cy="96" rx="9" ry="4.5" fill="#f97316" />

      {/* Left wing (flapping) */}
      <g className="cea-wing-left">
        <path
          d="M36 62 C18 54 14 70 28 78 C35 82 40 76 41 68 Z"
          fill="#facc15"
          stroke="#ca8a04"
          strokeWidth="2"
        />
      </g>

      {/* Right wing (flapping) */}
      <g className="cea-wing-right">
        <path
          d="M84 62 C102 54 106 70 92 78 C85 82 80 76 79 68 Z"
          fill="#facc15"
          stroke="#ca8a04"
          strokeWidth="2"
        />
      </g>

      {/* Body */}
      <ellipse cx="60" cy="74" rx="26" ry="22" fill="#fde047" stroke="#ca8a04" strokeWidth="2" />
      {/* Belly highlight */}
      <ellipse cx="60" cy="78" rx="15" ry="12" fill="#fef9c3" />

      {/* Head */}
      <circle cx="60" cy="40" r="22" fill="#fde047" stroke="#ca8a04" strokeWidth="2" />
      {/* Head tuft */}
      <path
        d="M55 19 Q53 9 60 15 Q63 7 66 19"
        fill="#fde047"
        stroke="#ca8a04"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Rosy cheeks */}
      <ellipse cx="44" cy="45" rx="4.5" ry="3" fill="#fb7185" opacity="0.55" />
      <ellipse cx="76" cy="45" rx="4.5" ry="3" fill="#fb7185" opacity="0.55" />

      {/* Happy curved eyes */}
      <path
        d="M46 37 Q51 30 56 37"
        fill="none"
        stroke="#1e293b"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M64 37 Q69 30 74 37"
        fill="none"
        stroke="#1e293b"
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Smiling open beak */}
      <path
        d="M50 45 Q60 41 70 45 Q67 56 60 56 Q53 56 50 45 Z"
        fill="#f97316"
        stroke="#c2410c"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M53 47 Q60 52 67 47" fill="#dc2626" opacity="0.85" />
    </g>
  </svg>
);

const CryingDuckSVG: React.FC = () => (
  <svg
    viewBox="0 0 120 112"
    className="w-24 h-22 sm:w-28 sm:h-26 overflow-visible drop-shadow-md"
    aria-hidden="true"
  >
    {/* Tear puddle under duck */}
    <ellipse cx="60" cy="104" rx="34" ry="6" fill="rgba(56,189,248,0.45)" />
    <ellipse cx="60" cy="104" rx="22" ry="3.5" fill="rgba(14,165,233,0.4)" />

    <g className="cea-duck-sad">
      {/* Drooping feet */}
      <ellipse cx="48" cy="96" rx="8.5" ry="4" fill="#ea580c" />
      <ellipse cx="72" cy="96" rx="8.5" ry="4" fill="#ea580c" />

      {/* Drooping wings tucked low */}
      <path
        d="M36 66 C22 72 23 86 35 84 C39 83 41 76 40 68 Z"
        fill="#eab308"
        stroke="#a16207"
        strokeWidth="2"
      />
      <path
        d="M84 66 C98 72 97 86 85 84 C81 83 79 76 80 68 Z"
        fill="#eab308"
        stroke="#a16207"
        strokeWidth="2"
      />

      {/* Body */}
      <ellipse cx="60" cy="76" rx="25" ry="21" fill="#fde047" stroke="#a16207" strokeWidth="2" />
      <ellipse cx="60" cy="80" rx="14" ry="11" fill="#fef9c3" />

      {/* Head slightly tilted down */}
      <g transform="translate(0, 3)">
        <circle cx="60" cy="40" r="22" fill="#fde047" stroke="#a16207" strokeWidth="2" />
        {/* Drooping head tuft */}
        <path
          d="M55 19 Q50 13 56 17 Q58 11 63 18"
          fill="#fde047"
          stroke="#a16207"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Sad slanted eyebrows */}
        <line x1="45" y1="30" x2="54" y2="26" stroke="#713f12" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="75" y1="30" x2="66" y2="26" stroke="#713f12" strokeWidth="2.4" strokeLinecap="round" />

        {/* Squeezed crying eyes */}
        <path
          d="M45 36 Q50 41 55 36"
          fill="none"
          stroke="#1e293b"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M65 36 Q70 41 75 36"
          fill="none"
          stroke="#1e293b"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Animated teardrop streams */}
        <g className="cea-tear-l">
          <path
            d="M47 41 C43 47 43 52 47 52 C51 52 51 47 47 41 Z"
            fill="#38bdf8"
            stroke="#0284c7"
            strokeWidth="1"
          />
        </g>
        <g className="cea-tear-r">
          <path
            d="M73 41 C69 47 69 52 73 52 C77 52 77 47 73 41 Z"
            fill="#38bdf8"
            stroke="#0284c7"
            strokeWidth="1"
          />
        </g>
        {/* Teary cheek glistening */}
        <ellipse cx="47" cy="43" rx="3.2" ry="5" fill="#7dd3fc" opacity="0.7" />
        <ellipse cx="73" cy="43" rx="3.2" ry="5" fill="#7dd3fc" opacity="0.7" />

        {/* Wobbly sad open beak */}
        <path
          d="M50 51 Q60 44 70 51 Q66 56 60 54 Q54 56 50 51 Z"
          fill="#f97316"
          stroke="#c2410c"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </g>
    </g>
  </svg>
);

const WhiteLeatherBallSVG: React.FC<{ kind: 'four' | 'six' | 'wicket' }> = ({ kind }) => {
  const accentStroke =
    kind === 'six' ? '#d97706' : kind === 'wicket' ? '#b91c1c' : '#145c38';
  const symbol = kind === 'six' ? '6' : kind === 'wicket' ? 'W' : '4';

  return (
    <svg
      viewBox="0 0 160 160"
      className="w-36 h-36 sm:w-44 sm:h-44 overflow-visible drop-shadow-[0_16px_30px_rgba(0,0,0,0.42)]"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="whiteBallLeather" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#f1f5f3" />
          <stop offset="86%" stopColor="#d7dfdb" />
          <stop offset="100%" stopColor="#b0bbb6" />
        </radialGradient>
        <radialGradient id="whiteBallGloss" cx="32%" cy="24%" r="32%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <clipPath id="ballClip">
          <circle cx="80" cy="80" r="68" />
        </clipPath>
      </defs>

      {/* Main white leather sphere */}
      <circle cx="80" cy="80" r="68" fill="url(#whiteBallLeather)" />

      {/* Spinning seam group */}
      <g clipPath="url(#ballClip)" className="cea-seam-spin">
        {/* Leather seam groove */}
        <path
          d="M 10 112 Q 80 34 150 46"
          fill="none"
          stroke="#991b1b"
          strokeWidth="9"
          strokeOpacity="0.16"
        />
        {/* Primary red cricket seam line */}
        <path
          d="M 10 112 Q 80 34 150 46"
          fill="none"
          stroke="#b91c1c"
          strokeWidth="3.2"
        />
        {/* Upper white/red stitch marks */}
        <path
          d="M 10 105 Q 80 27 150 39"
          fill="none"
          stroke="#dc2626"
          strokeWidth="2.4"
          strokeDasharray="5 5"
        />
        {/* Lower white/red stitch marks */}
        <path
          d="M 10 119 Q 80 41 150 53"
          fill="none"
          stroke="#dc2626"
          strokeWidth="2.4"
          strokeDasharray="5 5"
        />
      </g>

      {/* Specular glossy shine */}
      <ellipse cx="58" cy="52" rx="34" ry="22" fill="url(#whiteBallGloss)" transform="rotate(-24 58 52)" />

      {/* Subtle rim */}
      <circle cx="80" cy="80" r="68" fill="none" stroke="rgba(15,23,19,0.12)" strokeWidth="2" />

      {/* Crisp center badge stamping 4, 6, or W */}
      <g className="cea-badge-pop">
        <circle
          cx="80"
          cy="80"
          r="33"
          fill={accentStroke}
          stroke="#ffffff"
          strokeWidth="4"
        />
        <text
          x="80"
          y="96"
          textAnchor="middle"
          fontFamily="var(--font-display)"
          fontSize="44"
          fontWeight="900"
          fill="#ffffff"
        >
          {symbol}
        </text>
      </g>
    </svg>
  );
};

export const CricketEventAnimation: React.FC<CricketEventAnimationProps> = ({
  event,
  onDismiss,
  durationMs = 3400,
}) => {
  useEffect(() => {
    if (!event) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [event, durationMs, onDismiss]);

  if (!event) return null;

  const isSix = event.kind === 'six';
  const isWicket = event.kind === 'wicket';

  const ringColor = isSix
    ? 'border-amber-400'
    : isWicket
    ? 'border-red-500'
    : 'border-emerald-400';

  const particleColor = (idx: number) => {
    if (isSix) return idx % 2 === 0 ? '#fbbf24' : '#34d399';
    if (isWicket) return idx % 2 === 0 ? '#ef4444' : '#f8fafc';
    return idx % 2 === 0 ? '#34d399' : '#facc15';
  };

  const titleText = isSix ? 'MAXIMUM · SIX!' : isWicket ? 'WICKET!' : 'BOUNDARY · FOUR!';
  const ribbonStyle = isSix
    ? 'bg-[var(--amber)] text-white border-amber-300/60'
    : isWicket
    ? 'bg-[var(--wicket)] text-white border-red-300/60'
    : 'bg-[var(--accent)] text-white border-emerald-300/60';

  return (
    <div
      key={event.id}
      onClick={onDismiss}
      role="status"
      aria-live="assertive"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-4 bg-black/45 dark:bg-black/60 backdrop-blur-[3px] cea-backdrop cursor-pointer select-none overflow-hidden"
    >
      {/* Top-right close button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
        aria-label="Close event animation"
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
      >
        <X className="w-5 h-5" />
      </button>

      {/* Main Graphic Stage */}
      <div className="relative flex flex-col items-center justify-center">
        {/* Expanding shockwave rings */}
        <div
          className={`pointer-events-none absolute w-40 h-40 sm:w-48 sm:h-48 rounded-full border-4 ${ringColor} cea-ring`}
          aria-hidden="true"
        />
        <div
          className={`pointer-events-none absolute w-40 h-40 sm:w-48 sm:h-48 rounded-full border-2 ${ringColor} cea-ring-delay`}
          aria-hidden="true"
        />

        {/* Radial burst confetti / sparks */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          {BURST_ANGLES.map((deg, idx) => (
            <span
              key={deg}
              className="cea-particle absolute left-1/2 top-1/2 rounded-full"
              style={
                {
                  width: isSix ? (idx % 2 === 0 ? '14px' : '8px') : '10px',
                  height: isSix ? (idx % 2 === 0 ? '6px' : '8px') : '6px',
                  backgroundColor: particleColor(idx),
                  '--ang': `${deg}deg`,
                  '--dist': `${isSix ? 128 + (idx % 3) * 26 : 108 + (idx % 2) * 22}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Flying bails graphic on wicket */}
        {isWicket && (
          <div className="pointer-events-none absolute -top-4 inset-x-0 flex justify-center gap-8" aria-hidden="true">
            <div className="w-9 h-2 rounded-full bg-amber-200 border border-amber-700/50 cea-bail-left shadow" />
            <div className="w-9 h-2 rounded-full bg-amber-200 border border-amber-700/50 cea-bail-right shadow" />
          </div>
        )}

        {/* White Leather Cricket Ball easing into the center */}
        <div className="relative z-10 cea-ball-enter">
          <div className="cea-ball-float">
            <WhiteLeatherBallSVG kind={event.kind} />
          </div>
        </div>

        {/* Animated Duck Mascot (Crying duck for Wicket, Happy duck for 4 / 6) */}
        <div className="relative z-20 -mt-5 cea-duck-enter">
          {isWicket ? <CryingDuckSVG /> : <HappyDuckSVG isSix={isSix} />}
        </div>

        {/* Label Ribbon */}
        <div className="relative z-20 mt-1 flex flex-col items-center gap-2 cea-ribbon-up">
          <span
            className={`px-5 py-1.5 rounded-full border font-display text-lg sm:text-2xl font-black tracking-wide shadow-lg ${ribbonStyle}`}
          >
            {titleText}
          </span>

          {event.subtitle && (
            <span className="px-3.5 py-1 rounded-full bg-black/55 text-white text-xs sm:text-sm font-bold backdrop-blur-sm">
              {event.subtitle}
            </span>
          )}

          {/* Tournament total fours & sixes chip (when watching a tournament match) */}
          {event.tournament && !isWicket && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-1 rounded-2xl bg-[var(--surface)]/95 border border-[var(--border-subtle)] px-4 py-2 shadow-xl flex flex-col items-center gap-1 min-w-[210px]"
            >
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <Trophy className="w-3 h-3 text-[var(--accent)]" />
                <span className="truncate max-w-[200px]">{event.tournament.name}</span>
              </span>
              <div className="flex items-center gap-4 font-mono tabular-nums">
                <span className="text-sm font-black text-[var(--accent)]">
                  {event.tournament.totalFours}{' '}
                  <span className="text-[11px] font-bold text-[var(--ink-muted)]">4s</span>
                </span>
                <span className="text-[var(--border-subtle)]">|</span>
                <span className="text-sm font-black text-[var(--amber)]">
                  {event.tournament.totalSixes}{' '}
                  <span className="text-[11px] font-bold text-[var(--ink-muted)]">6s</span>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom auto-dismiss progress bar */}
      <div className="fixed bottom-0 inset-x-0 h-1.5 bg-white/15 overflow-hidden">
        <div
          className={`h-full w-full animate-boundary-timer ${
            isSix ? 'bg-amber-400' : isWicket ? 'bg-red-500' : 'bg-emerald-400'
          }`}
          style={{ animationDuration: `${durationMs}ms` }}
        />
      </div>
    </div>
  );
};
