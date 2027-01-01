import React, { useEffect, useMemo } from 'react';
import { Award, Crown, PartyPopper, Trophy, X } from 'lucide-react';
import { getTeamById } from '../engine/rules';
import { calculateMatchBoundaryTotals } from '../engine/tournament';
import { DerivedInningsState, Match, MatchResult } from '../engine/types';

interface MatchResultModalProps {
  open: boolean;
  match: Match;
  inningsStates: DerivedInningsState[];
  result: MatchResult;
  onClose: () => void;
}

interface FireworkBurst {
  id: string;
  left: string;
  top: string;
  color: string;
  accent: string;
  delay: string;
  dur: string;
  dist: string;
}

const FIREWORK_BURSTS: FireworkBurst[] = [
  { id: 'fw1', left: '16%', top: '16%', color: '#fbbf24', accent: '#fef08a', delay: '0s', dur: '1.9s', dist: '78px' },
  { id: 'fw2', left: '84%', top: '18%', color: '#34d399', accent: '#a7f3d0', delay: '0.45s', dur: '2.1s', dist: '84px' },
  { id: 'fw3', left: '50%', top: '11%', color: '#f97316', accent: '#fed7aa', delay: '0.9s', dur: '2.0s', dist: '72px' },
  { id: 'fw4', left: '12%', top: '54%', color: '#38bdf8', accent: '#bae6fd', delay: '1.2s', dur: '2.2s', dist: '68px' },
  { id: 'fw5', left: '88%', top: '56%', color: '#fb7185', accent: '#fecdd3', delay: '0.7s', dur: '2.0s', dist: '72px' },
  { id: 'fw6', left: '26%', top: '82%', color: '#a78bfa', accent: '#ddd6fe', delay: '1.45s', dur: '2.2s', dist: '62px' },
  { id: 'fw7', left: '76%', top: '80%', color: '#facc15', accent: '#fef9c3', delay: '0.25s', dur: '2.15s', dist: '64px' },
];

const SPARK_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

const CONFETTI_PIECES = [
  { left: '6%', color: '#fbbf24', delay: '0s', dur: '4.1s', w: 8, h: 12 },
  { left: '14%', color: '#34d399', delay: '0.8s', dur: '4.7s', w: 7, h: 11 },
  { left: '23%', color: '#fb7185', delay: '1.4s', dur: '3.9s', w: 9, h: 6 },
  { left: '34%', color: '#38bdf8', delay: '0.3s', dur: '4.5s', w: 7, h: 13 },
  { left: '46%', color: '#facc15', delay: '1.9s', dur: '4.2s', w: 8, h: 8 },
  { left: '57%', color: '#34d399', delay: '0.5s', dur: '4.8s', w: 9, h: 6 },
  { left: '67%', color: '#f97316', delay: '1.2s', dur: '4.0s', w: 7, h: 12 },
  { left: '76%', color: '#a78bfa', delay: '2.1s', dur: '4.4s', w: 8, h: 10 },
  { left: '85%', color: '#fbbf24', delay: '0.6s', dur: '3.8s', w: 9, h: 7 },
  { left: '93%', color: '#fb7185', delay: '1.6s', dur: '4.6s', w: 7, h: 11 },
];

interface PlayerImpact {
  key: string;
  name: string;
  teamId: string;
  teamShort: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  notOut: boolean;
  wickets: number;
  bowlerRuns: number;
  oversText: string;
  maidens: number;
  score: number;
}

function computePlayerOfMatch(
  match: Match,
  inningsStates: DerivedInningsState[],
  winnerTeamId: string | null
): PlayerImpact | null {
  const map = new Map<string, PlayerImpact>();

  const ensure = (teamId: string, playerId: string, name: string): PlayerImpact => {
    const key = `${teamId}::${playerId}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        key,
        name,
        teamId,
        teamShort: getTeamById(match, teamId).shortName,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        notOut: false,
        wickets: 0,
        bowlerRuns: 0,
        oversText: '0.0',
        maidens: 0,
        score: 0,
      };
      map.set(key, entry);
    }
    return entry;
  };

  for (const st of inningsStates) {
    for (const b of st.battingStats) {
      if (b.status === 'did_not_bat' && b.runs === 0 && b.balls === 0) continue;
      const p = ensure(st.battingTeamId, b.playerId, b.name);
      p.runs += b.runs;
      p.balls += b.balls;
      p.fours += b.fours;
      p.sixes += b.sixes;
      if (b.status === 'not_out') p.notOut = true;
    }
    for (const bw of st.bowlingStats) {
      if (bw.legalBalls === 0 && bw.runs === 0 && bw.wickets === 0) continue;
      const p = ensure(st.bowlingTeamId, bw.playerId, bw.name);
      p.wickets += bw.wickets;
      p.bowlerRuns += bw.runs;
      p.maidens += bw.maidens;
      p.oversText = bw.oversText;
    }
  }

  let best: PlayerImpact | null = null;
  for (const p of map.values()) {
    const batPts = p.runs + p.fours * 1 + p.sixes * 2 + (p.notOut && p.runs >= 20 ? 5 : 0);
    const bowlPts = p.wickets * 20 + p.maidens * 8;
    const winBonus = winnerTeamId && p.teamId === winnerTeamId ? 10 : 0;
    p.score = batPts + bowlPts + winBonus;
    if (!best || p.score > best.score) best = p;
  }

  return best && best.score > 0 ? best : null;
}

export const MatchResultModal: React.FC<MatchResultModalProps> = ({
  open,
  match,
  inningsStates,
  result,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const summary = useMemo(() => {
    const mainInnings = inningsStates.filter((_, idx) => !match.innings[idx]?.isSuperOver);
    const superOverInnings = inningsStates.filter((_, idx) => Boolean(match.innings[idx]?.isSuperOver));
    const displayInnings = mainInnings.length > 0 ? mainInnings : inningsStates;

    const totalRuns = inningsStates.reduce((acc, s) => acc + s.totalRuns, 0);
    const totalWickets = inningsStates.reduce((acc, s) => acc + s.wickets, 0);
    const boundaries = calculateMatchBoundaryTotals(match);
    const potm = computePlayerOfMatch(match, displayInnings, result.winnerTeamId);

    return {
      displayInnings,
      superOverInnings,
      totalRuns,
      totalWickets,
      boundaries,
      potm,
    };
  }, [match, inningsStates, result.winnerTeamId]);

  if (!open) return null;

  const isTie = result.status === 'tied';
  const isNoResult = result.status === 'no_result';
  const winnerTeam = result.winnerTeamId ? getTeamById(match, result.winnerTeamId) : null;
  const showFireworks = !isNoResult;

  const potmLine = summary.potm
    ? [
        summary.potm.runs > 0 || summary.potm.balls > 0
          ? `${summary.potm.runs}${summary.potm.notOut ? '*' : ''} (${summary.potm.balls}b)`
          : '',
        summary.potm.wickets > 0
          ? `${summary.potm.wickets}/${summary.potm.bowlerRuns} (${summary.potm.oversText})`
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Match result"
      onClick={onClose}
    >
      {/* Firecrackers & Confetti layer behind the card */}
      {showFireworks && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {FIREWORK_BURSTS.map((fw) => (
            <div
              key={fw.id}
              className="absolute w-0 h-0"
              style={{ left: fw.left, top: fw.top }}
            >
              <div
                className="mr-fw-core absolute -left-3 -top-3 w-6 h-6 rounded-full"
                style={
                  {
                    background: `radial-gradient(circle, ${fw.accent} 0%, ${fw.color} 55%, transparent 100%)`,
                    '--delay': fw.delay,
                    '--dur': fw.dur,
                  } as React.CSSProperties
                }
              />
              {SPARK_ANGLES.map((deg, idx) => (
                <span
                  key={deg}
                  className="mr-fw-spark absolute left-0 top-0 rounded-full"
                  style={
                    {
                      width: idx % 2 === 0 ? '14px' : '8px',
                      height: idx % 2 === 0 ? '4px' : '4px',
                      backgroundColor: idx % 2 === 0 ? fw.color : fw.accent,
                      boxShadow: `0 0 8px ${fw.color}`,
                      '--ang': `${deg}deg`,
                      '--dist': fw.dist,
                      '--delay': fw.delay,
                      '--dur': fw.dur,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          ))}

          {CONFETTI_PIECES.map((c, idx) => (
            <span
              key={idx}
              className="mr-confetti absolute -top-4 rounded-sm"
              style={
                {
                  left: c.left,
                  width: `${c.w}px`,
                  height: `${c.h}px`,
                  backgroundColor: c.color,
                  '--delay': c.delay,
                  '--dur': c.dur,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Result Card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden mr-card-enter max-h-[92dvh] flex flex-col"
      >
        {/* Top Hero Banner */}
        <div
          className={`relative px-5 pt-6 pb-5 text-center border-b border-[var(--border-subtle)] ${
            isNoResult
              ? 'bg-[var(--surface-muted)]'
              : isTie
              ? 'bg-gradient-to-b from-amber-500/20 via-amber-500/5 to-transparent'
              : 'bg-gradient-to-b from-[var(--accent)]/20 via-[var(--accent)]/5 to-transparent'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close match result"
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div
            className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-lg mr-trophy-float ${
              isNoResult
                ? 'bg-[var(--ink-muted)]'
                : isTie
                ? 'bg-amber-500'
                : 'bg-[var(--accent)]'
            }`}
          >
            {isNoResult ? (
              <Award className="w-7 h-7" />
            ) : (
              <Trophy className="w-7 h-7" />
            )}
          </div>

          <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-[var(--ink-muted)]">
            {showFireworks && <PartyPopper className="w-3.5 h-3.5 text-[var(--amber)]" />}
            <span>Match Result</span>
          </p>

          <h2 className="mt-1 font-display text-xl sm:text-2xl font-black tracking-tight text-[var(--ink)] leading-snug">
            {result.summary ||
              (winnerTeam
                ? `${winnerTeam.name} won!`
                : isTie
                ? 'Match Tied!'
                : 'Match Complete')}
          </h2>

          <p className="mt-1 text-xs font-medium text-[var(--ink-muted)]">
            {match.venue || 'Match venue'} · {match.dateISO} · {match.settings.overs} overs
          </p>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto sleek-scroll">
          {/* Both Teams' Scores */}
          <div className="grid grid-cols-2 gap-2.5">
            {summary.displayInnings.map((st, idx) => {
              const team = getTeamById(match, st.battingTeamId);
              const isWinner = Boolean(result.winnerTeamId && result.winnerTeamId === team.id);
              return (
                <div
                  key={`${st.battingTeamId}_${idx}`}
                  className={`relative rounded-2xl border p-3.5 text-center transition-colors ${
                    isWinner
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]/60'
                  }`}
                >
                  {isWinner && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 mb-1.5 rounded-full bg-[var(--accent)] text-white text-[9px] font-extrabold uppercase tracking-wider">
                      <Crown className="w-2.5 h-2.5" />
                      Winner
                    </span>
                  )}
                  <p className="text-xs font-extrabold text-[var(--ink)] truncate" title={team.name}>
                    {team.name}
                  </p>
                  <p
                    className={`mt-1 font-mono text-2xl sm:text-[26px] font-black tabular-nums leading-none ${
                      isWinner ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                    }`}
                  >
                    {st.totalRuns}/{st.wickets}
                  </p>
                  <p className="mt-1 font-mono text-[11px] font-semibold text-[var(--ink-muted)] tabular-nums">
                    ({st.oversText} ov)
                  </p>
                </div>
              );
            })}
          </div>

          {/* Super Over Scores if played */}
          {summary.superOverInnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-[var(--amber-soft)]/60 px-3 py-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
              <span className="font-extrabold uppercase tracking-wider text-[var(--amber)] text-[10px]">
                Super Over
              </span>
              {summary.superOverInnings.map((st, idx) => {
                const t = getTeamById(match, st.battingTeamId);
                return (
                  <span
                    key={`so_${idx}`}
                    className="font-mono font-bold text-[var(--ink)] tabular-nums"
                  >
                    {t.shortName} {st.totalRuns}/{st.wickets} ({st.oversText})
                  </span>
                );
              })}
            </div>
          )}

          {/* Player of the Match highlight */}
          {summary.potm && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-muted)]/70 px-3.5 py-2.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[var(--amber)] flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  Star Performer
                </p>
                <p className="text-sm font-extrabold text-[var(--ink)] truncate">
                  {summary.potm.name}{' '}
                  <span className="text-xs font-semibold text-[var(--ink-muted)]">
                    ({summary.potm.teamShort})
                  </span>
                </p>
              </div>
              {potmLine && (
                <span className="font-mono text-xs font-bold text-[var(--ink)] tabular-nums shrink-0 text-right">
                  {potmLine}
                </span>
              )}
            </div>
          )}

          {/* Compact Match Highlights Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[var(--surface-muted)]/55 border border-[var(--border-subtle)] py-2 px-2 text-center">
              <p className="font-mono text-lg font-black text-[var(--ink)] tabular-nums leading-none">
                {summary.totalRuns}
              </p>
              <p className="mt-1 text-[10px] font-bold text-[var(--ink-muted)] uppercase">Runs</p>
            </div>
            <div className="rounded-xl bg-[var(--surface-muted)]/55 border border-[var(--border-subtle)] py-2 px-2 text-center">
              <p className="font-mono text-lg font-black text-[var(--wicket)] tabular-nums leading-none">
                {summary.totalWickets}
              </p>
              <p className="mt-1 text-[10px] font-bold text-[var(--ink-muted)] uppercase">Wickets</p>
            </div>
            <div className="rounded-xl bg-[var(--surface-muted)]/55 border border-[var(--border-subtle)] py-2 px-2 text-center">
              <p className="font-mono text-lg font-black text-[var(--accent)] tabular-nums leading-none">
                {summary.boundaries.fours}·{summary.boundaries.sixes}
              </p>
              <p className="mt-1 text-[10px] font-bold text-[var(--ink-muted)] uppercase">4s · 6s</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-extrabold transition-colors shadow-sm"
          >
            View full scorecard
          </button>
        </div>
      </div>
    </div>
  );
};
