import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  ClipboardList,
  Coins,
  Flag,
  Keyboard,
  MapPin,
  Pencil,
  RotateCcw,
  ShieldAlert,
  Trophy,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  describeEventForUndo,
  deriveMatchState,
  formatRate,
  getBallBreakdown,
  getPlayerName,
  getTeamById,
} from '../engine/rules';
import {
  DismissalPayload,
  ExtraType,
  Match,
  MatchEvent,
  NoBallSubType,
  OverBallDisplay,
  Team,
} from '../engine/types';
import {
  formatKeyBadge,
  isEditableEventTarget,
  loadKeybindings,
  loadKeybindingsEnabled,
  normalizeKeyboardKey,
  saveKeybindings,
  saveKeybindingsEnabled,
  ScoringActionId,
  ScoringKeybindings,
} from '../lib/keybindings';
import { uid } from '../lib/storage';
import { BoundaryMilestoneData, BoundaryMilestoneModal } from './BoundaryMilestoneModal';
import { ConfirmModal } from './ConfirmModal';
import { KeybindingsModal } from './KeybindingsModal';
import { OdometerScore } from './OdometerScore';
import { RunRateProjected } from './RunRateProjected';
import {
  EditPlayersSheet,
  ExtrasSheet,
  PenaltySheet,
  RetireSheet,
  SelectBowlerSheet,
  WicketSheet,
} from './ScoringSheets';

export interface ScoringTournamentContext {
  tournamentName: string;
  matchNumber?: number;
  fixtureLabel?: string;
  boundaries?: {
    fours: number;
    sixes: number;
  };
}

interface ScoringDashboardProps {
  match: Match;
  tournamentInfo?: ScoringTournamentContext;
  onAppendEvent: (event: MatchEvent) => void;
  onUndo: () => void;
  onUpdateTeams: (teams: [Team, Team]) => void;
  onOpenScorecard: () => void;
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

export const ScoringDashboard: React.FC<ScoringDashboardProps> = ({
  match,
  tournamentInfo,
  onAppendEvent,
  onUndo,
  onUpdateTeams,
  onOpenScorecard,
}) => {
  const { inningsStates, activeState } = deriveMatchState(match);
  const inningsRecord = match.innings[match.activeInningsIndex];

  const [extrasSheetType, setExtrasSheetType] = useState<Exclude<ExtraType, 'none'> | null>(null);
  const [wicketPreset, setWicketPreset] = useState<
    | {
        extraType: ExtraType;
        runsOffBat: number;
        extraRuns: number;
        noBallSubType?: NoBallSubType;
        isBoundary: boolean;
      }
    | undefined
  >(undefined);
  const [wicketOpen, setWicketOpen] = useState(false);
  const [injuryBowlerOpen, setInjuryBowlerOpen] = useState(false);
  const [penaltyOpen, setPenaltyOpen] = useState(false);
  const [retireOpen, setRetireOpen] = useState(false);
  const [endInningsConfirmOpen, setEndInningsConfirmOpen] = useState(false);
  const [editNamesOpen, setEditNamesOpen] = useState(false);
  const [runFourNotBoundaryMode, setRunFourNotBoundaryMode] = useState(false);
  const [boundaryMilestone, setBoundaryMilestone] = useState<BoundaryMilestoneData | null>(null);
  const prevEventsRef = useRef<{ key: string; count: number; lastId: string | null } | null>(null);

  useEffect(() => {
    const key = `${match.id}:${match.activeInningsIndex}`;
    const events = inningsRecord.events;
    const lastEv = events[events.length - 1] ?? null;
    const prev = prevEventsRef.current;

    if (!prev || prev.key !== key) {
      prevEventsRef.current = { key, count: events.length, lastId: lastEv?.id ?? null };
      return;
    }

    if (
      events.length > prev.count &&
      lastEv &&
      lastEv.id !== prev.lastId &&
      lastEv.kind === 'ball' &&
      tournamentInfo?.boundaries
    ) {
      const breakdown = getBallBreakdown(lastEv, match.settings);
      if (breakdown.isFour || breakdown.isSix) {
        setBoundaryMilestone({
          id: lastEv.id,
          kind: breakdown.isSix ? 'six' : 'four',
          tournamentName: tournamentInfo.tournamentName,
          totalFours: tournamentInfo.boundaries.fours,
          totalSixes: tournamentInfo.boundaries.sixes,
        });
      }
    }

    prevEventsRef.current = { key, count: events.length, lastId: lastEv?.id ?? null };
  }, [
    match.id,
    match.activeInningsIndex,
    match.settings,
    inningsRecord.events,
    tournamentInfo?.tournamentName,
    tournamentInfo?.boundaries?.fours,
    tournamentInfo?.boundaries?.sixes,
  ]);

  // Customizable keyboard controls (device-local preferences)
  const [keybindings, setKeybindings] = useState<ScoringKeybindings>(() => loadKeybindings());
  const [kbEnabled, setKbEnabled] = useState<boolean>(() => loadKeybindingsEnabled());
  const [keybindingsOpen, setKeybindingsOpen] = useState(false);
  const [flashAction, setFlashAction] = useState<ScoringActionId | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const actionHandlerRef = useRef<((actionId: ScoringActionId) => void) | null>(null);
  const keybindingsRef = useRef(keybindings);
  keybindingsRef.current = keybindings;

  const anyModalOpen = Boolean(
    keybindingsOpen ||
      extrasSheetType ||
      wicketOpen ||
      injuryBowlerOpen ||
      penaltyOpen ||
      retireOpen ||
      endInningsConfirmOpen ||
      editNamesOpen ||
      (activeState && activeState.needsNextBowler && !activeState.isEnded)
  );
  const anyModalOpenRef = useRef(anyModalOpen);
  anyModalOpenRef.current = anyModalOpen;

  useEffect(() => {
    if (!kbEnabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpenRef.current) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableEventTarget(e.target)) return;

      const pressed = normalizeKeyboardKey(e.key);
      if (!pressed) return;

      const bindings = keybindingsRef.current;
      const matchedEntry = (Object.entries(bindings) as Array<[ScoringActionId, string]>).find(
        ([, assigned]) => assigned && assigned === pressed
      );
      if (!matchedEntry) return;

      const [actionId] = matchedEntry;
      e.preventDefault();
      actionHandlerRef.current?.(actionId);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [kbEnabled]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  if (!activeState || !inningsRecord) return null;

  const battingTeam = getTeamById(match, activeState.battingTeamId);
  const bowlingTeam = getTeamById(match, activeState.bowlingTeamId);
  const tossWinner = getTeamById(match, match.toss.winnerTeamId);
  const inningsLabel = inningsRecord.isSuperOver
    ? `Super Over ${inningsRecord.superOverRound ?? 1}`
    : inningsRecord.number === 1
    ? '1st Innings'
    : '2nd Innings';
  const venueLabel = match.venue?.trim() || 'Venue not set';
  const tossDecisionLabel = match.toss.decision === 'bat' ? 'bat' : 'bowl';

  const strikerStat = activeState.battingStats.find((b) => b.playerId === activeState.strikerId);
  const nonStrikerStat = activeState.battingStats.find((b) => b.playerId === activeState.nonStrikerId);
  const bowlerStat = activeState.bowlingStats.find((b) => b.playerId === activeState.currentBowlerId);

  // First innings total (or previous paired innings in Super Over)
  const prevInningsState =
    inningsRecord.isSuperOver && match.activeInningsIndex > 0 && match.innings[match.activeInningsIndex - 1]?.isSuperOver
      ? inningsStates[match.activeInningsIndex - 1]
      : match.activeInningsIndex === 1
      ? inningsStates[0]
      : null;

  const inputsDisabled =
    activeState.isEnded || activeState.needsNextBowler || !activeState.strikerId || !activeState.nonStrikerId;

  const handleRunTap = (runs: number) => {
    if (inputsDisabled || !activeState.strikerId || !activeState.nonStrikerId || !activeState.currentBowlerId) {
      return;
    }
    const isBoundary =
      (runs === 4 && !runFourNotBoundaryMode) || (runs === 6 && !runFourNotBoundaryMode);
    onAppendEvent({
      kind: 'ball',
      id: uid('ev'),
      timestamp: Date.now(),
      strikerId: activeState.strikerId,
      nonStrikerId: activeState.nonStrikerId,
      bowlerId: activeState.currentBowlerId,
      runsOffBat: runs,
      isBoundary,
      extraType: 'none',
      extraRuns: 0,
    });
    if (runFourNotBoundaryMode) setRunFourNotBoundaryMode(false);
  };

  const handleExtrasSubmit = (payload: {
    extraType: Exclude<ExtraType, 'none'>;
    runsOffBat: number;
    extraRuns: number;
    noBallSubType?: NoBallSubType;
    isBoundary: boolean;
  }) => {
    if (inputsDisabled || !activeState.strikerId || !activeState.nonStrikerId || !activeState.currentBowlerId) {
      return;
    }
    onAppendEvent({
      kind: 'ball',
      id: uid('ev'),
      timestamp: Date.now(),
      strikerId: activeState.strikerId,
      nonStrikerId: activeState.nonStrikerId,
      bowlerId: activeState.currentBowlerId,
      runsOffBat: payload.runsOffBat,
      isBoundary: payload.isBoundary,
      extraType: payload.extraType,
      extraRuns: payload.extraRuns,
      noBallSubType: payload.noBallSubType,
    });
    setExtrasSheetType(null);
  };

  const handleWicketConfirm = (payload: {
    extraType: ExtraType;
    runsOffBat: number;
    extraRuns: number;
    noBallSubType?: NoBallSubType;
    isBoundary: boolean;
    isNonStrikerRunOutBeforeBall: boolean;
    dismissal: DismissalPayload;
  }) => {
    if (!activeState.strikerId || !activeState.nonStrikerId || !activeState.currentBowlerId) {
      return;
    }
    onAppendEvent({
      kind: 'ball',
      id: uid('ev'),
      timestamp: Date.now(),
      strikerId: activeState.strikerId,
      nonStrikerId: activeState.nonStrikerId,
      bowlerId: activeState.currentBowlerId,
      runsOffBat: payload.runsOffBat,
      isBoundary: payload.isBoundary,
      extraType: payload.extraType,
      extraRuns: payload.extraRuns,
      noBallSubType: payload.noBallSubType,
      isNonStrikerRunOutBeforeBall: payload.isNonStrikerRunOutBeforeBall,
      dismissal: payload.dismissal,
    });
    setWicketOpen(false);
    setWicketPreset(undefined);
  };

  const triggerKeyFlash = (actionId: ScoringActionId) => {
    setFlashAction(actionId);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashAction(null), 170);
  };

  actionHandlerRef.current = (actionId: ScoringActionId) => {
    switch (actionId) {
      case 'run_0':
      case 'run_1':
      case 'run_2':
      case 'run_3':
      case 'run_4':
      case 'run_5':
      case 'run_6': {
        if (inputsDisabled) return;
        const runs = Number(actionId.slice(-1));
        handleRunTap(runs);
        triggerKeyFlash(actionId);
        return;
      }
      case 'wicket':
        if (inputsDisabled) return;
        setWicketPreset(undefined);
        setWicketOpen(true);
        triggerKeyFlash(actionId);
        return;
      case 'wide':
      case 'no_ball':
      case 'bye':
      case 'leg_bye':
        if (inputsDisabled) return;
        setExtrasSheetType(actionId);
        triggerKeyFlash(actionId);
        return;
      case 'undo':
        if (inningsRecord.events.length === 0) return;
        onUndo();
        triggerKeyFlash(actionId);
        return;
      case 'swap_strike':
        if (inputsDisabled) return;
        onAppendEvent({ kind: 'swap_strike', id: uid('ev'), timestamp: Date.now() });
        triggerKeyFlash(actionId);
        return;
      case 'no_boundary_mode':
        if (inputsDisabled) return;
        setRunFourNotBoundaryMode((v) => !v);
        triggerKeyFlash(actionId);
        return;
      case 'penalty':
        if (activeState.isEnded) return;
        setPenaltyOpen(true);
        triggerKeyFlash(actionId);
        return;
      case 'retire':
        if (inputsDisabled) return;
        setRetireOpen(true);
        triggerKeyFlash(actionId);
        return;
      case 'change_bowler':
        if (inputsDisabled) return;
        setInjuryBowlerOpen(true);
        triggerKeyFlash(actionId);
        return;
      case 'edit_names':
        setEditNamesOpen(true);
        triggerKeyFlash(actionId);
        return;
      case 'end_innings':
        if (activeState.isEnded) return;
        setEndInningsConfirmOpen(true);
        triggerKeyFlash(actionId);
        return;
      case 'open_scorecard':
        onOpenScorecard();
        triggerKeyFlash(actionId);
        return;
    }
  };

  const renderKeyCap = (actionId: ScoringActionId, tone: 'default' | 'accent' | 'inverted' = 'default') => {
    if (!kbEnabled) return null;
    const label = formatKeyBadge(keybindings[actionId]);
    if (!label) return null;
    const toneClass =
      tone === 'inverted'
        ? 'bg-white/20 text-white border-white/25'
        : tone === 'accent'
        ? 'bg-[var(--surface)]/80 text-[var(--accent)] border-[var(--accent)]/35'
        : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--border-subtle)]';
    return (
      <span
        aria-hidden="true"
        className={`hidden sm:inline-flex items-center justify-center absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded text-[9px] font-mono font-bold leading-none border ${toneClass}`}
      >
        {label}
      </span>
    );
  };

  const flashClass = (actionId: ScoringActionId) =>
    flashAction === actionId ? 'ring-2 ring-[var(--accent)] scale-[0.96]' : '';

  const lastEvent = inningsRecord.events[inningsRecord.events.length - 1];
  const undoLabel = describeEventForUndo(lastEvent, match.settings);

  return (
    <div className="mx-auto w-full max-w-6xl px-2.5 sm:px-6 pt-2 pb-0 lg:py-5 h-[calc(100dvh-52px)] lg:h-auto lg:min-h-0 flex flex-col gap-0 lg:grid lg:grid-cols-12 lg:gap-x-6 lg:gap-y-4 overflow-hidden lg:overflow-visible">
      <BoundaryMilestoneModal
        milestone={boundaryMilestone}
        onDismiss={() => setBoundaryMilestone(null)}
        durationMs={3500}
      />
      {/* Scrollable middle area on mobile (unwrapped into grid on desktop via lg:contents) */}
      <div className="flex-1 min-h-0 overflow-y-auto sleek-scroll -mr-1.5 pr-1.5 pb-2.5 flex flex-col gap-2 sm:gap-3.5 lg:contents">
        {/* TOP MATCH INFO CARD */}
        <section
          aria-label="Match information"
          className="lg:col-span-12 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] px-3 py-2 sm:px-5 sm:py-3.5 shrink-0"
        >
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1">
            {tournamentInfo && (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-[var(--accent)] mb-0.5">
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                {tournamentInfo.matchNumber ? (
                  <span className="font-mono font-extrabold tabular-nums">
                    Match {tournamentInfo.matchNumber}
                  </span>
                ) : null}
                {tournamentInfo.matchNumber && <span aria-hidden="true">·</span>}
                <span className="truncate max-w-[180px] sm:max-w-none">
                  {tournamentInfo.tournamentName}
                </span>
                {tournamentInfo.fixtureLabel && (
                  <>
                    <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
                    <span className="text-[var(--ink-muted)] font-medium">
                      {tournamentInfo.fixtureLabel}
                    </span>
                  </>
                )}
              </div>
            )}
            <h1 className="text-sm sm:text-lg font-extrabold text-[var(--ink)] tracking-tight leading-snug truncate">
              {match.teams[0].name}{' '}
              <span className="text-[var(--ink-muted)] font-semibold text-xs sm:text-sm">vs</span>{' '}
              {match.teams[1].name}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px] sm:text-xs font-mono font-bold tabular-nums">
            <span className="text-[var(--ink)]">{match.settings.overs} ov</span>
            <span aria-hidden="true" className="text-[var(--border-subtle)]">|</span>
            <span className={inningsRecord.isSuperOver ? 'text-[var(--amber)]' : 'text-[var(--accent)]'}>
              {inningsLabel}
            </span>
          </div>
        </div>

        <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 text-[11px] sm:text-xs text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1 min-w-0">
            <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-[var(--accent)]" />
            <span className="truncate max-w-[150px] sm:max-w-[240px] text-[var(--ink)] font-medium">
              {venueLabel}
            </span>
          </span>

          <span className="inline-flex items-center gap-1 min-w-0">
            <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-[var(--amber)]" />
            <span className="truncate">
              Toss:{' '}
              <strong className="text-[var(--ink)] font-semibold">{tossWinner.name}</strong>{' '}
              ({tossDecisionLabel} first)
            </span>
          </span>

          <span className="inline-flex items-center gap-1 shrink-0 font-mono tabular-nums">
            <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>{match.dateISO}</span>
          </span>

          <span className="hidden sm:inline-flex items-center gap-1 shrink-0 font-mono tabular-nums">
            Max {match.settings.maxOversPerBowler} ov/bowler
          </span>

          {match.settings.freeHitEnabled && (
            <span className="hidden sm:inline-flex items-center shrink-0">
              Free Hit on
            </span>
          )}
        </div>
      </section>

      {/* LEFT / TOP: Scoreboard, Batters, Bowler, This Over */}
      <div className="lg:col-span-7 flex flex-col gap-2 sm:gap-3.5 shrink-0 min-w-0">
        {/* Free Hit Prominent Banner */}
        {activeState.isFreeHit && (
          <div
            role="status"
            className="rounded-xl bg-[var(--amber)] text-white px-3 py-1.5 flex items-center justify-between gap-2 shadow-sm"
          >
            <span className="font-display text-xs sm:text-sm font-extrabold tracking-wide">
              FREE HIT
            </span>
            <span className="text-[11px] font-semibold truncate">
              Only Run Out, Obstructing, Hit Twice
            </span>
          </div>
        )}

        {/* Main Scoreboard Panel */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] px-3.5 py-2.5 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] font-semibold">
                <span className="truncate text-[var(--ink)]">{battingTeam.name}</span>
                {inningsRecord.isSuperOver && (
                  <span className="text-[var(--amber)] font-bold shrink-0">
                    Super Over {inningsRecord.superOverRound ?? 1}
                  </span>
                )}
                {prevInningsState && (
                  <span className="font-mono tabular-nums shrink-0">
                    · {getTeamById(match, prevInningsState.battingTeamId).shortName}{' '}
                    {prevInningsState.totalRuns}/{prevInningsState.wickets} ({prevInningsState.oversText})
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--ink)] tabular-nums leading-none">
                  <OdometerScore runs={activeState.totalRuns} wickets={activeState.wickets} />
                </span>
                <span className="font-mono text-sm sm:text-lg font-bold text-[var(--ink-muted)] tabular-nums">
                  ({activeState.oversText}/{activeState.maxOvers})
                </span>
              </div>
            </div>

            <div className="text-right shrink-0 min-w-[54px]">
              <RunRateProjected
                currentRunRate={activeState.currentRunRate}
                maxOvers={activeState.maxOvers || match.settings.overs}
                totalRuns={activeState.totalRuns}
                legalBalls={activeState.legalBalls}
                canProject={
                  match.status === 'live' &&
                  !activeState.isEnded &&
                  activeState.target === null
                }
                variant="stacked"
                rateLabel="CRR"
              />
              <p className="text-[10px] sm:text-xs font-mono text-[var(--ink-muted)] tabular-nums">
                Ext {activeState.extras.total}
              </p>
            </div>
          </div>

          {/* Chase Bar */}
          {activeState.target !== null && (
            <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs font-mono tabular-nums">
              <span className="font-bold text-[var(--accent)]">
                Target {activeState.target} · Need {activeState.runsNeeded} off {activeState.ballsLeft}b
              </span>
              <span className="font-semibold text-[var(--ink-muted)]">
                RRR {activeState.requiredRunRate !== null ? formatRate(activeState.requiredRunRate) : '—'}
              </span>
            </div>
          )}
        </section>

        {/* Batters & Bowler Table */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_32px_32px_26px_26px_46px] sm:grid-cols-[minmax(0,1fr)_42px_42px_36px_36px_58px] items-center px-3 py-1 text-[10px] sm:text-xs font-semibold text-[var(--ink-muted)] border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]">
            <span>Batter</span>
            <span className="text-right">R</span>
            <span className="text-right">B</span>
            <span className="text-right">4s</span>
            <span className="text-right">6s</span>
            <span className="text-right">SR</span>
          </div>

          {[
            { stat: strikerStat, onStrike: true, id: activeState.strikerId },
            { stat: nonStrikerStat, onStrike: false, id: activeState.nonStrikerId },
          ].map(({ stat, onStrike, id }, idx) => (
            <button
              key={id ?? idx}
              type="button"
              onClick={() => setEditNamesOpen(true)}
              className={`w-full grid grid-cols-[minmax(0,1fr)_32px_32px_26px_26px_46px] sm:grid-cols-[minmax(0,1fr)_42px_42px_36px_36px_58px] items-center px-3 py-1.5 sm:py-2.5 text-left border-b border-[var(--border-subtle)] transition-colors ${
                onStrike
                  ? 'bg-[var(--accent-soft)]/70'
                  : 'bg-transparent hover:bg-[var(--surface-muted)]'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0 pr-1">
                <span
                  className={`text-xs sm:text-sm truncate ${
                    onStrike ? 'font-extrabold text-[var(--ink)]' : 'font-semibold text-[var(--ink-muted)]'
                  }`}
                >
                  {stat ? stat.name : getPlayerName(battingTeam, id)}
                  {onStrike ? ' *' : ''}
                </span>
              </span>
              <span className="font-mono text-xs sm:text-sm font-bold text-right text-[var(--ink)] tabular-nums">
                {stat?.runs ?? 0}
              </span>
              <span className="font-mono text-xs sm:text-sm text-right text-[var(--ink-muted)] tabular-nums">
                {stat?.balls ?? 0}
              </span>
              <span className="font-mono text-xs sm:text-sm text-right text-[var(--ink-muted)] tabular-nums">
                {stat?.fours ?? 0}
              </span>
              <span className="font-mono text-xs sm:text-sm text-right text-[var(--ink-muted)] tabular-nums">
                {stat?.sixes ?? 0}
              </span>
              <span className="font-mono text-[11px] sm:text-xs text-right text-[var(--ink-muted)] tabular-nums">
                {stat && stat.balls > 0 ? stat.strikeRate.toFixed(0) : '0'}
              </span>
            </button>
          ))}

          {/* Current Bowler Row */}
          <button
            type="button"
            onClick={() => setEditNamesOpen(true)}
            className="w-full grid grid-cols-[minmax(0,1fr)_36px_26px_32px_28px_46px] sm:grid-cols-[minmax(0,1fr)_48px_36px_42px_36px_58px] items-center px-3 py-1.5 sm:py-2.5 text-left hover:bg-[var(--surface-muted)] transition-colors"
          >
            <span className="text-xs sm:text-sm font-bold text-[var(--ink)] truncate pr-1">
              {bowlerStat
                ? bowlerStat.name
                : activeState.needsNextBowler
                ? 'Select next bowler'
                : getPlayerName(bowlingTeam, activeState.currentBowlerId)}
            </span>
            <span className="font-mono text-xs text-right text-[var(--ink-muted)] tabular-nums">
              {bowlerStat?.oversText ?? '0.0'}
            </span>
            <span className="font-mono text-xs text-right text-[var(--ink-muted)] tabular-nums">
              {bowlerStat?.maidens ?? 0}
            </span>
            <span className="font-mono text-xs font-bold text-right text-[var(--ink)] tabular-nums">
              {bowlerStat?.runs ?? 0}
            </span>
            <span className="font-mono text-xs font-extrabold text-right text-[var(--wicket)] tabular-nums">
              {bowlerStat?.wickets ?? 0}
            </span>
            <span className="font-mono text-[11px] sm:text-xs text-right text-[var(--ink-muted)] tabular-nums">
              {bowlerStat && bowlerStat.legalBalls > 0 ? formatRate(bowlerStat.economy) : '0.00'}
            </span>
          </button>
          <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_48px_36px_42px_36px_58px] px-3 py-1 text-[10px] text-[var(--ink-muted)] border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]">
            <span>Bowler figures</span>
            <span className="text-right">O</span>
            <span className="text-right">M</span>
            <span className="text-right">R</span>
            <span className="text-right">W</span>
            <span className="text-right">Econ</span>
          </div>
        </section>

        {/* This Over + Partnership + Last Wicket */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] px-3 py-2 sm:p-4">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-semibold text-[var(--ink-muted)] shrink-0">
              Over
            </span>
            <div className="flex items-center gap-1.5 min-w-0">
              {activeState.currentOverBalls.length === 0 ? (
                <span className="text-xs text-[var(--ink-muted)]">No balls yet</span>
              ) : (
                activeState.currentOverBalls.map((b) => (
                  <span
                    key={b.eventId}
                    className={`inline-flex items-center justify-center min-w-[28px] h-7 px-1.5 rounded-full border font-mono text-[11px] font-bold tabular-nums shrink-0 ${BALL_CHIP_STYLES[b.kind]}`}
                  >
                    {b.label}
                  </span>
                ))
              )}
            </div>
            <span className="ml-auto font-mono text-xs font-bold text-[var(--ink-muted)] tabular-nums shrink-0">
              {activeState.currentOverRuns}r
            </span>
          </div>

          <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
            <span className="font-mono tabular-nums truncate">
              P&apos;ship: <strong className="text-[var(--ink)]">{activeState.partnership.runs} ({activeState.partnership.balls})</strong>
            </span>
            {activeState.lastWicket ? (
              <span className="truncate font-mono tabular-nums">
                Last wkt: <strong className="text-[var(--ink)]">{activeState.lastWicket.outBatsmanName}</strong>{' '}
                {activeState.lastWicket.score}/{activeState.lastWicket.wicketNumber}
              </span>
            ) : (
              <span className="truncate">No wickets yet</span>
            )}
          </div>
        </section>

        {/* Recent Overs History (visible on mobile & desktop) */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-3 sm:p-4 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-[var(--ink)]">Recent overs</h3>
            <button
              type="button"
              onClick={onOpenScorecard}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Full scorecard
            </button>
          </div>
          {activeState.overs.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">Deliveries will appear here ball by ball.</p>
          ) : (
            <div className="space-y-2 max-h-44 lg:max-h-48 overflow-y-auto pr-1.5 sleek-scroll">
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
          )}
        </section>
      </div>
      </div>

      {/* RIGHT / BOTTOM: Thumb-Zone Scoring Keypad (anchored to bottom on mobile) */}
      <div className="lg:col-span-5 shrink-0 -mx-2.5 px-2.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 pt-2 pb-safe lg:pt-0 lg:pb-0 border-t border-[var(--border-subtle)] bg-[var(--canvas)]/95 backdrop-blur-sm lg:border-t-0 lg:bg-transparent lg:backdrop-blur-none flex flex-col gap-2 sm:gap-2.5">
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-2.5 sm:p-4 space-y-2 sm:space-y-2.5">
          {/* Keypad Header with Keyboard Controls trigger */}
          <div className="flex items-center justify-between gap-2 pb-0.5">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">
              {kbEnabled ? 'Tap or press assigned key' : 'Scoring keypad'}
            </span>
            <button
              type="button"
              onClick={() => setKeybindingsOpen(true)}
              className={`inline-flex items-center gap-1.5 min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold transition-colors ${
                kbEnabled
                  ? 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              title="Customize keyboard controls"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Keys</span>
            </button>
          </div>

          {/* Primary Runs Grid */}
          <div className="grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((r) => {
              const actionId = `run_${r}` as ScoringActionId;
              return (
                <button
                  key={r}
                  type="button"
                  disabled={inputsDisabled}
                  onClick={() => handleRunTap(r)}
                  className={`relative min-h-[50px] sm:min-h-[62px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[var(--accent)] active:scale-[0.97] text-xl sm:text-2xl font-mono font-extrabold text-[var(--ink)] tabular-nums transition-all disabled:opacity-40 ${flashClass(actionId)}`}
                >
                  {renderKeyCap(actionId)}
                  {r}
                </button>
              );
            })}

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => handleRunTap(4)}
              className={`relative min-h-[50px] sm:min-h-[62px] rounded-xl border active:scale-[0.97] flex flex-col items-center justify-center transition-all disabled:opacity-40 ${
                runFourNotBoundaryMode
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                  : 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              } ${flashClass('run_4')}`}
            >
              {renderKeyCap('run_4', runFourNotBoundaryMode ? 'inverted' : 'accent')}
              <span className="text-xl sm:text-2xl font-mono font-extrabold leading-none tabular-nums">
                4
              </span>
              <span className="text-[10px] font-bold mt-0.5 leading-none">
                {runFourNotBoundaryMode ? 'Run' : 'Four'}
              </span>
            </button>

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => handleRunTap(5)}
              className={`relative min-h-[50px] sm:min-h-[62px] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[var(--accent)] active:scale-[0.97] text-xl sm:text-2xl font-mono font-extrabold text-[var(--ink)] tabular-nums transition-all disabled:opacity-40 ${flashClass('run_5')}`}
            >
              {renderKeyCap('run_5')}
              5
            </button>

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => handleRunTap(6)}
              className={`relative min-h-[50px] sm:min-h-[62px] rounded-xl border active:scale-[0.97] flex flex-col items-center justify-center transition-all disabled:opacity-40 border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)] ${flashClass('run_6')}`}
            >
              {renderKeyCap('run_6', 'inverted')}
              <span className="text-xl sm:text-2xl font-mono font-extrabold leading-none tabular-nums">
                6
              </span>
              <span className="text-[10px] font-bold mt-0.5 leading-none opacity-85">
                {runFourNotBoundaryMode ? 'Run' : 'Six'}
              </span>
            </button>

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => {
                setWicketPreset(undefined);
                setWicketOpen(true);
              }}
              className={`relative min-h-[50px] sm:min-h-[62px] rounded-xl bg-[var(--wicket)] hover:opacity-90 active:scale-[0.97] text-white text-sm sm:text-base font-extrabold transition-all disabled:opacity-40 ${flashClass('wicket')}`}
            >
              {renderKeyCap('wicket', 'inverted')}
              Wicket
            </button>
          </div>

          {/* Extras Row */}
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { id: 'wide', label: 'Wide' },
                { id: 'no_ball', label: 'No Ball' },
                { id: 'bye', label: 'Bye' },
                { id: 'leg_bye', label: 'Leg Bye' },
              ] as const
            ).map((ex) => (
              <button
                key={ex.id}
                type="button"
                disabled={inputsDisabled}
                onClick={() => setExtrasSheetType(ex.id)}
                className={`relative min-h-[46px] sm:min-h-[52px] rounded-xl border text-xs sm:text-sm font-bold active:scale-[0.97] transition-all disabled:opacity-40 whitespace-nowrap ${
                  ex.id === 'wide' || ex.id === 'no_ball'
                    ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--ink)]'
                } ${flashClass(ex.id)}`}
              >
                {renderKeyCap(ex.id)}
                {ex.label}
              </button>
            ))}
          </div>

          {/* Utility Actions Grid (compact 4-col so everything stays accessible with 0 scroll!) */}
          <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              disabled={inningsRecord.events.length === 0}
              onClick={onUndo}
              title={`Undo ${undoLabel}`}
              className={`relative min-h-[42px] px-1 rounded-xl border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-all ${flashClass('undo')}`}
            >
              {renderKeyCap('undo')}
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() =>
                onAppendEvent({ kind: 'swap_strike', id: uid('ev'), timestamp: Date.now() })
              }
              className={`relative min-h-[42px] px-1 rounded-xl border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-all ${flashClass('swap_strike')}`}
            >
              {renderKeyCap('swap_strike')}
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap</span>
            </button>

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => setRunFourNotBoundaryMode((v) => !v)}
              className={`relative min-h-[42px] px-1 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-35 ${
                runFourNotBoundaryMode
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                  : 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              } ${flashClass('no_boundary_mode')}`}
            >
              {renderKeyCap('no_boundary_mode', runFourNotBoundaryMode ? 'inverted' : 'default')}
              <span className="font-mono text-xs leading-none">4r</span>
              <span className="leading-none">No Bnd</span>
            </button>

            <button
              type="button"
              disabled={activeState.isEnded}
              onClick={() => setPenaltyOpen(true)}
              className={`relative min-h-[42px] px-1 rounded-xl border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-all ${flashClass('penalty')}`}
            >
              {renderKeyCap('penalty')}
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Penalty</span>
            </button>

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => setRetireOpen(true)}
              className={`relative min-h-[42px] px-1 rounded-xl border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-all ${flashClass('retire')}`}
            >
              {renderKeyCap('retire')}
              <UserMinus className="w-3.5 h-3.5" />
              <span>Retire</span>
            </button>

            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => setInjuryBowlerOpen(true)}
              className={`relative min-h-[42px] px-1 rounded-xl border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-all ${flashClass('change_bowler')}`}
            >
              {renderKeyCap('change_bowler')}
              <Users className="w-3.5 h-3.5" />
              <span>Bowler</span>
            </button>

            <button
              type="button"
              onClick={() => setEditNamesOpen(true)}
              className={`relative min-h-[42px] px-1 rounded-xl border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)] flex flex-col items-center justify-center gap-0.5 transition-all ${flashClass('edit_names')}`}
            >
              {renderKeyCap('edit_names')}
              <Pencil className="w-3.5 h-3.5" />
              <span>Names</span>
            </button>

            <button
              type="button"
              disabled={activeState.isEnded}
              onClick={() => setEndInningsConfirmOpen(true)}
              className={`relative min-h-[42px] px-1 rounded-xl border border-[var(--wicket)]/40 text-[11px] font-bold text-[var(--wicket)] hover:bg-[var(--wicket-soft)] disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-all ${flashClass('end_innings')}`}
            >
              {renderKeyCap('end_innings')}
              <Flag className="w-3.5 h-3.5" />
              <span>End Inn.</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Sheets & Modals */}
      <KeybindingsModal
        open={keybindingsOpen}
        enabled={kbEnabled}
        bindings={keybindings}
        onToggleEnabled={(nextEnabled) => {
          setKbEnabled(nextEnabled);
          saveKeybindingsEnabled(nextEnabled);
        }}
        onChangeBindings={(nextBindings) => {
          setKeybindings(nextBindings);
          saveKeybindings(nextBindings);
        }}
        onClose={() => setKeybindingsOpen(false)}
      />

      {extrasSheetType && (
        <ExtrasSheet
          extraType={extrasSheetType}
          settings={match.settings}
          isFreeHit={activeState.isFreeHit}
          onCancel={() => setExtrasSheetType(null)}
          onSubmit={handleExtrasSubmit}
          onWithWicket={(preset) => {
            setExtrasSheetType(null);
            setWicketPreset(preset);
            setWicketOpen(true);
          }}
        />
      )}

      {wicketOpen && (
        <WicketSheet
          state={activeState}
          battingTeam={battingTeam}
          bowlingTeam={bowlingTeam}
          settings={match.settings}
          presetDelivery={wicketPreset}
          onCancel={() => {
            setWicketOpen(false);
            setWicketPreset(undefined);
          }}
          onConfirm={handleWicketConfirm}
        />
      )}

      {/* Mandatory Next Bowler Modal after over completion */}
      {activeState.needsNextBowler && !activeState.isEnded && (
        <SelectBowlerSheet
          mode="new_over"
          state={activeState}
          bowlingTeam={bowlingTeam}
          settings={match.settings}
          onSelect={(bowlerId) =>
            onAppendEvent({
              kind: 'change_bowler',
              id: uid('ev'),
              timestamp: Date.now(),
              newBowlerId: bowlerId,
              reason: 'over_complete',
            })
          }
          onUndoLastBall={onUndo}
        />
      )}

      {/* Mid-over Injury Bowler Change */}
      {injuryBowlerOpen && (
        <SelectBowlerSheet
          mode="injury_change"
          state={activeState}
          bowlingTeam={bowlingTeam}
          settings={match.settings}
          onCancel={() => setInjuryBowlerOpen(false)}
          onSelect={(bowlerId) => {
            onAppendEvent({
              kind: 'change_bowler',
              id: uid('ev'),
              timestamp: Date.now(),
              newBowlerId: bowlerId,
              reason: 'injury',
            });
            setInjuryBowlerOpen(false);
          }}
        />
      )}

      {penaltyOpen && (
        <PenaltySheet
          onCancel={() => setPenaltyOpen(false)}
          onConfirm={(runs, note) => {
            onAppendEvent({
              kind: 'penalty',
              id: uid('ev'),
              timestamp: Date.now(),
              runs,
              note,
            });
            setPenaltyOpen(false);
          }}
        />
      )}

      {retireOpen && (
        <RetireSheet
          state={activeState}
          battingTeam={battingTeam}
          onCancel={() => setRetireOpen(false)}
          onConfirm={(outBatsmanId, retireType, nextBatsmanId) => {
            onAppendEvent({
              kind: 'retire',
              id: uid('ev'),
              timestamp: Date.now(),
              outBatsmanId,
              retireType,
              nextBatsmanId,
            });
            setRetireOpen(false);
          }}
        />
      )}

      {editNamesOpen && (
        <EditPlayersSheet
          teams={match.teams}
          onClose={() => setEditNamesOpen(false)}
          onSave={onUpdateTeams}
        />
      )}

      <ConfirmModal
        open={endInningsConfirmOpen}
        title="End this innings?"
        description={`Close ${battingTeam.name}'s innings at ${activeState.totalRuns}/${activeState.wickets} (${activeState.oversText} ov). You can undo this later if needed.`}
        confirmLabel="End innings"
        danger
        onCancel={() => setEndInningsConfirmOpen(false)}
        onConfirm={() => {
          setEndInningsConfirmOpen(false);
          onAppendEvent({
            kind: 'end_innings',
            id: uid('ev'),
            timestamp: Date.now(),
            reason: 'manual',
          });
        }}
      />
    </div>
  );
};
