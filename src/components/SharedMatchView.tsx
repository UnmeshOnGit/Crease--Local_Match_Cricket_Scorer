import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  ClipboardList,
  Loader2,
  Moon,
  ShieldAlert,
  Sun,
  Trophy,
  WifiOff,
} from 'lucide-react';
import {
  deriveMatchState,
  formatRate,
  getBallBreakdown,
  getPlayerName,
  getTeamById,
} from '../engine/rules';
import { OverBallDisplay } from '../engine/types';
import {
  LoadedShare,
  SharedTournamentBoundaryStats,
  subscribeToSharedMatch,
} from '../lib/firestoreSync';
import { CricketBallIcon } from './BrandLogo';
import { CricketEventAnimData, CricketEventAnimation } from './CricketEventAnimation';
import { MatchCharts } from './MatchCharts';
import { MatchResultModal } from './MatchResultModal';
import { OdometerScore } from './OdometerScore';
import { RunRateProjected } from './RunRateProjected';

interface SharedMatchViewProps {
  shareId: string;
  backLabel?: string;
  tournamentStatsOverride?: SharedTournamentBoundaryStats;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onExit: () => void;
}

const BALL_CHIP_STYLES: Record<OverBallDisplay['kind'], string> = {
  dot: 'bg-[var(--surface-muted)] text-[var(--ink-muted)] border-[var(--border-subtle)]',
  run: 'bg-[var(--surface)] text-[var(--ink)] border-[var(--border-subtle)]',
  four: 'bg-[var(--accent)] text-white border-[var(--accent)]',
  six: 'bg-[var(--ink)] text-[var(--canvas)] border-[var(--ink)]',
  wide: 'bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber)]',
  no_ball: 'bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber)]',
  bye: 'bg-[var(--surface-muted)] text-[var(--ink)] border-[var(--border-subtle)]',
  leg_bye: 'bg-[var(--surface-muted)] text-[var(--ink)] border-[var(--border-subtle)]',
  wicket: 'bg-[var(--wicket)] text-white border-[var(--wicket)]',
  penalty: 'bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber)]',
};

function formatUpdatedTime(ms: number | null): string | null {
  if (!ms) return null;
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return null;
  }
}

export const SharedMatchView: React.FC<SharedMatchViewProps> = ({
  shareId,
  backLabel = 'Crease',
  tournamentStatsOverride,
  theme,
  onToggleTheme,
  onExit,
}) => {
  const [data, setData] = useState<LoadedShare | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connectionLost, setConnectionLost] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [sectionTab, setSectionTab] = useState<'scorecard' | 'charts'>('scorecard');
  const [justUpdated, setJustUpdated] = useState(false);
  const [eventAnim, setEventAnim] = useState<CricketEventAnimData | null>(null);
  const [resultModalOpen, setResultModalOpen] = useState(false);

  const userPinnedInningsRef = useRef(false);
  const prevUpdatedAtRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultShownForMatchRef = useRef<string | null>(null);
  const prevEventsRef = useRef<{
    matchId: string;
    innIdx: number;
    count: number;
    lastId: string | null;
  } | null>(null);
  const overrideStatsRef = useRef<SharedTournamentBoundaryStats | undefined>(tournamentStatsOverride);
  overrideStatsRef.current = tournamentStatsOverride;

  // Show match result modal once match finishes, waiting for any final-ball animation to clear
  useEffect(() => {
    if (!data) return;
    if (data.match.status !== 'completed') {
      if (resultShownForMatchRef.current === data.match.id) {
        resultShownForMatchRef.current = null;
      }
      setResultModalOpen(false);
      return;
    }
    if (eventAnim) return;
    if (resultShownForMatchRef.current === data.match.id) return;

    const timer = window.setTimeout(() => {
      resultShownForMatchRef.current = data.match.id;
      setResultModalOpen(true);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [data, eventAnim]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    userPinnedInningsRef.current = false;
    prevUpdatedAtRef.current = null;
    setLoading(true);
    setError('');
    setConnectionLost(false);

    const unsubscribe = subscribeToSharedMatch(
      shareId,
      (res) => {
        if (!active) return;
        setLoading(false);
        setConnectionLost(false);

        if (!res) {
          setData(null);
          setError('This shared scorecard link does not exist or has been removed.');
          return;
        }

        setError('');
        setData(res);

        // Follow the live active innings automatically unless the viewer manually picked another innings
        if (!userPinnedInningsRef.current) {
          setSelectedIdx(Math.max(0, res.match.activeInningsIndex));
        }

        // Detect new live wicket, four, or six (also handles last-ball innings transition)
        const activeInnIdx = Math.max(0, res.match.activeInningsIndex);
        const prevEv = prevEventsRef.current;
        const inspectInnIdx =
          prevEv &&
          prevEv.matchId === res.match.id &&
          activeInnIdx > prevEv.innIdx &&
          res.match.innings[prevEv.innIdx]
            ? prevEv.innIdx
            : activeInnIdx;
        const inspectedInn = res.match.innings[inspectInnIdx];
        const inspectedEvs = inspectedInn?.events ?? [];
        const inspectedLastEv = inspectedEvs[inspectedEvs.length - 1] ?? null;

        if (
          prevEv &&
          prevEv.matchId === res.match.id &&
          prevEv.innIdx === inspectInnIdx &&
          inspectedEvs.length > prevEv.count &&
          inspectedLastEv &&
          inspectedLastEv.id !== prevEv.lastId &&
          inspectedLastEv.kind === 'ball'
        ) {
          const breakdown = getBallBreakdown(inspectedLastEv, res.match.settings);
          if (breakdown.isWicket || breakdown.isSix || breakdown.isFour) {
            const battingTeam = getTeamById(res.match, inspectedInn.battingTeamId);
            const stats = res.tournamentStats ?? overrideStatsRef.current;
            const kind: CricketEventAnimData['kind'] = breakdown.isWicket
              ? 'wicket'
              : breakdown.isSix
              ? 'six'
              : 'four';

            let subtitle: string | undefined;
            if (kind === 'wicket' && inspectedLastEv.dismissal) {
              const outName = getPlayerName(battingTeam, inspectedLastEv.dismissal.outBatsmanId);
              subtitle = outName ? `${outName} is OUT!` : undefined;
            } else {
              const strikerName = getPlayerName(battingTeam, inspectedLastEv.strikerId);
              subtitle = strikerName
                ? `${strikerName} ${kind === 'six' ? 'smashed a 6!' : 'hit a 4!'}`
                : undefined;
            }

            setEventAnim({
              id: inspectedLastEv.id,
              kind,
              subtitle,
              tournament: stats
                ? {
                    name: stats.tournamentName,
                    totalFours: stats.fours,
                    totalSixes: stats.sixes,
                  }
                : undefined,
            });
          }
        }

        const currentActiveInn = res.match.innings[activeInnIdx];
        const currentActiveEvs = currentActiveInn?.events ?? [];
        const currentActiveLast = currentActiveEvs[currentActiveEvs.length - 1] ?? null;
        prevEventsRef.current = {
          matchId: res.match.id,
          innIdx: activeInnIdx,
          count: currentActiveEvs.length,
          lastId: currentActiveLast?.id ?? null,
        };

        // Subtle live flash when a newer snapshot arrives from Firestore
        if (
          prevUpdatedAtRef.current !== null &&
          res.updatedAtMs !== null &&
          res.updatedAtMs !== prevUpdatedAtRef.current
        ) {
          setJustUpdated(true);
          if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
          pulseTimerRef.current = setTimeout(() => setJustUpdated(false), 1800);
        }
        prevUpdatedAtRef.current = res.updatedAtMs;
      },
      () => {
        if (!active) return;
        setLoading(false);
        setData((prev) => {
          if (!prev) {
            setError('Could not load this shared match right now.');
          } else {
            setConnectionLost(true);
          }
          return prev;
        });
      }
    );

    return () => {
      active = false;
      unsubscribe();
      if (pulseTimerRef.current) {
        clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = null;
      }
    };
  }, [shareId]);

  const handleSelectInnings = (idx: number, totalLiveIndex: number) => {
    userPinnedInningsRef.current = idx !== totalLiveIndex;
    setSelectedIdx(idx);
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
        <p className="text-sm font-semibold text-[var(--ink-muted)]">Connecting to live scorecard…</p>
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
  const { inningsStates, activeState: liveState, result } = deriveMatchState(match);
  const safeIdx = Math.max(0, Math.min(inningsStates.length - 1, selectedIdx));
  const activeState = inningsStates[safeIdx];
  const battingTeam = activeState ? getTeamById(match, activeState.battingTeamId) : null;
  const bowlingTeam = activeState ? getTeamById(match, activeState.bowlingTeamId) : null;
  const tossWinner = getTeamById(match, match.toss.winnerTeamId);
  const updatedTimeText = formatUpdatedTime(data.updatedAtMs);

  const isMatchLive = match.status === 'live';
  const showOfflineBanner = !isOnline || connectionLost || Boolean(data.fromCache);

  const liveBattingTeam = liveState ? getTeamById(match, liveState.battingTeamId) : null;
  const liveBowlingTeam = liveState ? getTeamById(match, liveState.bowlingTeamId) : null;
  const liveStriker = liveState?.battingStats.find((b) => b.playerId === liveState.strikerId);
  const liveNonStriker = liveState?.battingStats.find((b) => b.playerId === liveState.nonStrikerId);
  const liveBowler = liveState?.bowlingStats.find((b) => b.playerId === liveState.currentBowlerId);
  const currentOver =
    liveState && liveState.overs.length > 0 ? liveState.overs[liveState.overs.length - 1] : null;

  const effectiveTournamentStats = data.tournamentStats ?? tournamentStatsOverride;

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)]">
      <CricketEventAnimation
        event={eventAnim}
        onDismiss={() => setEventAnim(null)}
        durationMs={3400}
      />
      <MatchResultModal
        open={resultModalOpen && match.status === 'completed'}
        match={match}
        inningsStates={inningsStates}
        result={result}
        onClose={() => setResultModalOpen(false)}
      />
      <header className="sticky top-0 z-20 h-[52px] bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-2 text-sm font-extrabold font-display text-[var(--accent)] hover:opacity-85 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-[var(--ink-muted)]" />
          {backLabel === 'Crease' && <CricketBallIcon className="w-4 h-4 shrink-0" />}
          <span>{backLabel}</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          {showOfflineBanner ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--amber)] shrink-0">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{isOnline ? 'Reconnecting…' : 'Offline'}</span>
            </span>
          ) : isMatchLive ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--accent)] shrink-0">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--accent)]" />
              </span>
              <span>Live</span>
            </span>
          ) : match.status === 'innings_break' ? (
            <span className="text-xs font-bold text-[var(--amber)] shrink-0">Innings break</span>
          ) : (
            <span className="text-xs font-bold text-[var(--ink-muted)] shrink-0">Final</span>
          )}
          <span className="text-[var(--border-subtle)] hidden sm:inline" aria-hidden="true">|</span>
          <span className="text-xs font-semibold text-[var(--ink-muted)] hidden sm:inline truncate">
            Read-only
          </span>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors shrink-0"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 sm:px-6 py-4 sm:py-6 pb-16 space-y-4 sm:space-y-5">
        {/* Live Match Hero Card */}
        <section
          className={`rounded-2xl bg-[var(--surface)] border p-4 sm:p-5 transition-colors duration-500 ${
            justUpdated ? 'border-[var(--accent)]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-[var(--ink-muted)] font-medium">
                {data.venue || 'Venue not set'} · {data.dateISO} · {match.settings.overs} overs
              </p>
              {effectiveTournamentStats && (
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--accent)]">
                  {effectiveTournamentStats.tournamentName}
                </p>
              )}
              <h1 className="mt-1 text-lg sm:text-2xl font-extrabold tracking-tight">
                {data.title}
              </h1>
            </div>
            {updatedTimeText && (
              <span
                className={`text-[11px] font-mono tabular-nums shrink-0 transition-colors ${
                  justUpdated ? 'text-[var(--accent)] font-bold' : 'text-[var(--ink-muted)]'
                }`}
              >
                {justUpdated ? 'Updated just now' : `Updated ${updatedTimeText}`}
              </span>
            )}
          </div>

          {liveState && liveBattingTeam && (
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-sm font-bold text-[var(--ink-muted)]">
                  {liveBattingTeam.shortName}
                </span>
                <span className="font-mono text-3xl sm:text-4xl font-extrabold tabular-nums text-[var(--ink)]">
                  <OdometerScore runs={liveState.totalRuns} wickets={liveState.wickets} />
                </span>
                <span className="font-mono text-sm sm:text-base font-bold tabular-nums text-[var(--ink-muted)]">
                  ({liveState.oversText}/{match.settings.overs} ov)
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono font-bold tabular-nums text-[var(--ink-muted)]">
                <RunRateProjected
                  currentRunRate={liveState.currentRunRate}
                  maxOvers={liveState.maxOvers || match.settings.overs}
                  totalRuns={liveState.totalRuns}
                  legalBalls={liveState.legalBalls}
                  canProject={isMatchLive && !liveState.isEnded && liveState.target === null}
                  rateLabel="CRR"
                />
                {liveState.target !== null && liveState.requiredRunRate !== null && !liveState.isEnded && (
                  <span className="text-[var(--accent)]">
                    RRR {formatRate(liveState.requiredRunRate)}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-[var(--accent)]">
              {result.summary ||
                data.resultSummary ||
                `Toss: ${tossWinner.name} chose to ${match.toss.decision} first`}
            </p>
            {match.status === 'completed' && (
              <button
                type="button"
                onClick={() => setResultModalOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[30px] px-3 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-[var(--accent)] text-xs font-bold hover:opacity-90 transition-opacity shrink-0"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>View result</span>
              </button>
            )}
          </div>

          {liveState &&
            isMatchLive &&
            !liveState.isEnded &&
            liveBattingTeam &&
            liveBowlingTeam &&
            (liveStriker || liveNonStriker || liveBowler) && (
              <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                  <div className="space-y-1">
                    {liveStriker && (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-bold text-[var(--ink)] truncate">
                          {liveStriker.name} <span className="text-[var(--accent)]">*</span>
                        </span>
                        <span className="font-mono font-bold tabular-nums shrink-0">
                          {liveStriker.runs}
                          <span className="text-[var(--ink-muted)] font-normal">
                            {' '}
                            ({liveStriker.balls})
                          </span>
                        </span>
                      </div>
                    )}
                    {liveNonStriker && (
                      <div className="flex items-baseline justify-between gap-2 text-[var(--ink-muted)]">
                        <span className="font-semibold truncate">{liveNonStriker.name}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {liveNonStriker.runs} ({liveNonStriker.balls})
                        </span>
                      </div>
                    )}
                  </div>

                  {liveBowler && (
                    <div className="flex items-baseline justify-between gap-2 sm:border-l sm:border-[var(--border-subtle)] sm:pl-3">
                      <span className="font-bold text-[var(--ink)] truncate">
                        {liveBowler.name}{' '}
                        <span className="text-xs font-medium text-[var(--ink-muted)]">(bowl)</span>
                      </span>
                      <span className="font-mono font-bold tabular-nums shrink-0">
                        {liveBowler.wickets}-{liveBowler.runs}
                        <span className="text-[var(--ink-muted)] font-normal">
                          {' '}
                          ({liveBowler.oversText})
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                {currentOver && currentOver.balls.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="font-mono font-bold text-[var(--ink-muted)] shrink-0">
                      Ov {currentOver.overNumber}:
                    </span>
                    <div className="flex items-center gap-1 flex-wrap">
                      {currentOver.balls.map((b) => (
                        <span
                          key={b.eventId}
                          className={`inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full border font-mono text-[10px] font-bold tabular-nums ${BALL_CHIP_STYLES[b.kind]}`}
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                    <span className="font-mono font-bold text-[var(--ink)] ml-auto tabular-nums">
                      {currentOver.runs} runs
                    </span>
                  </div>
                )}
              </div>
            )}
        </section>

        {/* Individual 2nd-Innings Chase Status Card (slides below hero card with situation-based glow) */}
        {liveState &&
          liveState.target !== null &&
          !liveState.isEnded &&
          liveState.runsNeeded !== null &&
          liveState.runsNeeded > 0 &&
          (() => {
            const ballsTotal = (liveState.maxOvers || match.settings.overs) * 6;
            const ballsLeft = Math.max(0, liveState.ballsLeft ?? 0);
            const runsNeeded = Math.max(0, liveState.runsNeeded ?? 0);
            const target = liveState.target;
            const ballsProgress = ballsTotal > 0 ? liveState.legalBalls / ballsTotal : 0;
            const wicketsRatio =
              liveState.maxWickets > 0 ? liveState.wickets / liveState.maxWickets : 0;
            const initialRrr = ballsTotal > 0 ? (target / ballsTotal) * 6 : 6;
            const rrr = liveState.requiredRunRate ?? 0;
            const rrrRatio = initialRrr > 0 ? rrr / initialRrr : 1;
            const redBallsThreshold = Math.min(12, Math.max(3, Math.ceil(ballsTotal * 0.25)));

            const chaseTone: 'green' | 'amber' | 'red' =
              ballsLeft <= redBallsThreshold ||
              ballsProgress >= 0.78 ||
              wicketsRatio >= 0.75 ||
              rrr >= 12 ||
              rrrRatio >= 1.55
                ? 'red'
                : ballsProgress >= 0.42 || wicketsRatio >= 0.45 || rrrRatio >= 1.2 || rrr >= 9
                ? 'amber'
                : 'green';

            const toneStyles =
              chaseTone === 'red'
                ? {
                    card: 'chase-glow-card-red border-red-500/60 bg-red-500/10 dark:bg-red-950/45',
                    dot: 'bg-red-500',
                    label: 'text-red-700 dark:text-red-300',
                    value: 'text-red-950 dark:text-red-50',
                    bar: 'bg-red-500',
                    track: 'bg-red-500/20',
                    badge: 'bg-red-500/15 text-red-700 dark:text-red-200 border-red-500/35',
                  }
                : chaseTone === 'amber'
                ? {
                    card: 'chase-glow-card-amber border-amber-500/60 bg-amber-500/10 dark:bg-amber-950/40',
                    dot: 'bg-amber-500',
                    label: 'text-amber-800 dark:text-amber-300',
                    value: 'text-amber-950 dark:text-amber-50',
                    bar: 'bg-amber-500',
                    track: 'bg-amber-500/20',
                    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
                  }
                : {
                    card: 'chase-glow-card-green border-emerald-500/55 bg-emerald-500/10 dark:bg-emerald-950/40',
                    dot: 'bg-emerald-500',
                    label: 'text-emerald-800 dark:text-emerald-300',
                    value: 'text-emerald-950 dark:text-emerald-50',
                    bar: 'bg-emerald-500',
                    track: 'bg-emerald-500/20',
                    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
                  };

            const chasePct = Math.max(0, Math.min(100, Math.round((liveState.totalRuns / target) * 100)));

            return (
              <section
                aria-label="Second innings chase target"
                className={`rounded-2xl border overflow-hidden transition-colors duration-700 ${toneStyles.card}`}
              >
                <div className="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                        <span
                          className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${toneStyles.dot}`}
                        />
                        <span
                          className={`relative inline-flex rounded-full h-2.5 w-2.5 ${toneStyles.dot}`}
                        />
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border font-mono text-[11px] font-extrabold tabular-nums ${toneStyles.badge}`}
                      >
                        Target {target}
                      </span>
                      {liveBattingTeam && (
                        <span className={`text-[11px] font-bold uppercase tracking-wide ${toneStyles.label}`}>
                          {liveBattingTeam.shortName} Chase
                        </span>
                      )}
                    </div>

                    <p
                      className={`mt-1.5 font-display text-lg sm:text-2xl font-black tracking-tight tabular-nums leading-tight ${toneStyles.value}`}
                    >
                      Need {runsNeeded} off {ballsLeft}b
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    {liveState.requiredRunRate !== null && (
                      <p className={`font-mono text-sm sm:text-base font-black tabular-nums ${toneStyles.value}`}>
                        RRR {formatRate(liveState.requiredRunRate)}
                      </p>
                    )}
                    <p className={`text-[11px] font-mono font-semibold tabular-nums ${toneStyles.label}`}>
                      {ballsLeft <= 6
                        ? ballsLeft === 1
                          ? 'Last ball!'
                          : 'Final over'
                        : `${Math.floor(ballsLeft / 6)}.${ballsLeft % 6} ov left`}
                    </p>
                  </div>
                </div>

                {/* Progress bar from start to target */}
                <div className={`h-1.5 w-full ${toneStyles.track}`}>
                  <div
                    className={`h-full transition-all duration-700 ${toneStyles.bar}`}
                    style={{ width: `${chasePct}%` }}
                  />
                </div>
              </section>
            );
          })()}

        {/* Scorecard / Charts section toggle */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)]">
          <button
            type="button"
            onClick={() => setSectionTab('scorecard')}
            className={`flex-1 min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
              sectionTab === 'scorecard'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Scorecard</span>
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('charts')}
            className={`flex-1 min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
              sectionTab === 'charts'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Charts</span>
          </button>
        </div>

        {sectionTab === 'charts' ? (
          <MatchCharts
            match={match}
            inningsStates={inningsStates}
            selectedInningsIdx={safeIdx}
            onSelectInningsIdx={(idx) => handleSelectInnings(idx, match.activeInningsIndex)}
          />
        ) : (
          <>
            {/* Innings switcher */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] overflow-x-auto">
              {inningsStates.map((st, idx) => {
                const t = getTeamById(match, st.battingTeamId);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectInnings(idx, match.activeInningsIndex)}
                    className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                      safeIdx === idx
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {t.shortName}{' '}
                    <OdometerScore runs={st.totalRuns} wickets={st.wickets} /> ({st.oversText})
                  </button>
                );
              })}
            </div>

            {activeState && battingTeam && bowlingTeam && (
              <>
                <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-baseline justify-between gap-2">
                    <h2 className="text-base font-bold">{battingTeam.name} batting</h2>
                    <span className="font-mono text-sm font-bold tabular-nums shrink-0 inline-flex items-baseline gap-1">
                      <OdometerScore runs={activeState.totalRuns} wickets={activeState.wickets} />
                      <span>({activeState.oversText} ov)</span>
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
                        {activeState.battingStats.map((b) => {
                          const onStrike =
                            !activeState.isEnded && b.playerId === activeState.strikerId;
                          return (
                            <tr key={b.playerId}>
                              <td className="py-2.5 px-4">
                                <p className="font-bold">
                                  {b.name}
                                  {onStrike && (
                                    <span className="text-[var(--accent)] ml-1">*</span>
                                  )}
                                </p>
                                <p className="text-xs text-[var(--ink-muted)]">{b.dismissalText}</p>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                                {b.runs}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                                {b.balls}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                                {b.fours}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                                {b.sixes}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                                {formatRate(b.strikeRate)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                    <span>
                      <strong className="text-[var(--ink)]">Extras:</strong>{' '}
                      {activeState.extras.total} (wd {activeState.extras.wides}, nb{' '}
                      {activeState.extras.noBalls}, b {activeState.extras.byes}, lb{' '}
                      {activeState.extras.legByes}
                      {activeState.extras.penalties > 0 ? `, pen ${activeState.extras.penalties}` : ''})
                    </span>
                    <span className="font-mono font-bold text-[var(--ink)] tabular-nums inline-flex items-baseline gap-1">
                      <span>Total:</span>
                      <OdometerScore runs={activeState.totalRuns} wickets={activeState.wickets} />
                      <span>({activeState.oversText} ov)</span>
                    </span>
                  </div>

                  {activeState.didNotBatIds.length > 0 && (
                    <div className="px-4 py-3 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                      <strong className="text-[var(--ink)]">Did not bat: </strong>
                      {activeState.didNotBatIds
                        .map((id) => getPlayerName(battingTeam, id))
                        .join(', ')}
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
                            <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                              {bw.oversText}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                              {bw.maidens}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                              {bw.runs}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[var(--wicket)] tabular-nums">
                              {bw.wickets}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                              {formatRate(bw.economy)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {activeState.fallOfWickets.length > 0 && (
                  <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
                    <h2 className="text-sm font-bold mb-2">Fall of wickets</h2>
                    <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs font-mono tabular-nums text-[var(--ink-muted)]">
                      {activeState.fallOfWickets.map((fow) => (
                        <span key={fow.wicketNumber}>
                          <strong className="text-[var(--ink)]">
                            {fow.score}/{fow.wicketNumber}
                          </strong>{' '}
                          ({fow.outBatsmanName}, {fow.oversText})
                        </span>
                      ))}
                    </div>
                  </section>
                )}

                {activeState.overs.length > 0 && (
                  <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
                    <h2 className="text-sm font-bold mb-2.5">Recent overs</h2>
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {[...activeState.overs].reverse().map((ov) => (
                        <div
                          key={ov.overNumber}
                          className="flex items-center gap-3 text-xs py-1 border-b border-[var(--border-subtle)] last:border-b-0"
                        >
                          <span className="font-mono font-bold text-[var(--ink-muted)] w-10 tabular-nums shrink-0">
                            Ov {ov.overNumber}
                          </span>
                          <div className="flex items-center gap-1 flex-wrap flex-1 min-w-0">
                            {ov.balls.map((b) => (
                              <span
                                key={b.eventId}
                                className={`inline-flex items-center justify-center min-w-[24px] h-6 px-1 rounded-full border font-mono text-[10px] font-bold tabular-nums ${BALL_CHIP_STYLES[b.kind]}`}
                              >
                                {b.label}
                              </span>
                            ))}
                          </div>
                          <span className="font-mono font-bold text-[var(--ink)] tabular-nums shrink-0">
                            {ov.runs}r{ov.isMaiden ? ' M' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
};
