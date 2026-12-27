import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, AlertTriangle, Check, X } from 'lucide-react';
import {
  computeRunOutPositions,
  dismissalNeedsFielder,
  getAllowedDismissals,
  getAvailableIncomingBatters,
  getEligibleBowlers,
  getPlayerName,
  suggestRunOutBrokenEnd,
} from '../engine/rules';
import {
  DISMISSAL_LABELS,
  DerivedInningsState,
  DismissalPayload,
  DismissalType,
  ExtraType,
  MatchSettings,
  NoBallSubType,
  Team,
} from '../engine/types';

const ALL_DISMISSALS: DismissalType[] = [
  'bowled',
  'caught',
  'lbw',
  'stumped',
  'hit_wicket',
  'run_out',
  'obstructing_field',
  'hit_ball_twice',
  'timed_out',
  'retired_out',
];

interface SheetShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  hideClose?: boolean;
  children: React.ReactNode;
}

const SheetShell: React.FC<SheetShellProps> = ({
  title,
  subtitle,
  onClose,
  hideClose = false,
  children,
}) => {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const getControls = (): HTMLElement[] => {
      const root = bodyRef.current;
      if (!root) return [];
      const raw = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]):not([aria-label="Close"]), select:not([disabled]), input:not([disabled]), textarea:not([disabled])'
        )
      );
      return raw.filter((el) => el.offsetParent !== null);
    };

    const frame = window.requestAnimationFrame(() => {
      const controls = getControls();
      const initial =
        controls.find((el) => el.matches('[data-kb-option="true"][aria-pressed="true"]')) ??
        controls.find((el) => el.matches('[data-kb-option="true"]')) ??
        controls[0];
      initial?.focus({ preventScroll: false });
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!hideClose) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      const root = bodyRef.current;
      if (!root) return;
      const active = document.activeElement as HTMLElement | null;

      // Arrow keys navigate smoothly across selectable options and controls
      if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowLeft'
      ) {
        const tag = active?.tagName;
        // Let native dropdown selection keep Up/Down arrows
        if (tag === 'SELECT' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          return;
        }
        // Let text/number inputs keep Left/Right cursor editing
        if (
          (tag === 'INPUT' || tag === 'TEXTAREA') &&
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        ) {
          return;
        }
        // Let textarea keep Up/Down line movement
        if (tag === 'TEXTAREA') return;

        const controls = getControls();
        if (controls.length === 0) return;

        e.preventDefault();
        e.stopPropagation();

        const idx = active ? controls.indexOf(active) : -1;
        const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx =
          idx === -1
            ? delta > 0
              ? 0
              : controls.length - 1
            : (idx + delta + controls.length) % controls.length;
        const nextEl = controls[nextIdx];
        nextEl.focus({ preventScroll: false });
        nextEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }

      // Enter selects an unfocused/unselected option first, or triggers the primary submit button
      if (e.key === 'Enter' && !e.shiftKey) {
        if (active?.tagName === 'TEXTAREA') return;

        const submitBtn = root.querySelector<HTMLButtonElement>(
          '[data-modal-submit="true"]:not([disabled])'
        );

        // If focus is on an explicit button inside the modal:
        if (active && root.contains(active) && active.tagName === 'BUTTON') {
          const isOption = active.getAttribute('data-kb-option') === 'true';
          const isPressed = active.getAttribute('aria-pressed');

          if (isOption) {
            e.preventDefault();
            e.stopPropagation();
            if (isPressed === 'false') {
              // First Enter selects the highlighted option
              active.click();
            } else if (submitBtn) {
              // Second Enter (or Enter on already-selected option) submits/continues
              submitBtn.click();
            } else {
              active.click();
            }
            return;
          }

          // For Cancel, Close, Swap, + Wicket, bowler rows, or Submit itself -> click that button
          return;
        }

        // If focus is on input, select, or modal container -> submit/continue via primary button
        if (submitBtn) {
          e.preventDefault();
          e.stopPropagation();
          submitBtn.click();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [hideClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={hideClose ? undefined : onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--border-subtle)] mx-auto mt-2.5 shrink-0" />
        <div className="flex items-start justify-between gap-3 px-5 pt-3.5 pb-3 border-b border-[var(--border-subtle)] shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-[var(--ink)]">{title}</h3>
            {subtitle && (
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          {!hideClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        <div
          ref={bodyRef}
          className="overflow-y-auto px-5 py-4 pb-safe [&_button:focus]:outline-none [&_button:focus]:ring-2 [&_button:focus]:ring-[var(--accent)] [&_button:focus]:ring-offset-1 [&_button:focus]:ring-offset-[var(--surface)] [&_select:focus]:outline-none [&_select:focus]:ring-2 [&_select:focus]:ring-[var(--accent)] [&_input:focus]:outline-none [&_input:focus]:ring-2 [&_input:focus]:ring-[var(--accent)]"
        >
          {children}
        </div>
      </div>
    </div>
  );
};

// 1. EXTRAS SHEET (Wide, No Ball, Bye, Leg Bye)
interface ExtrasSheetProps {
  extraType: Exclude<ExtraType, 'none'>;
  settings: MatchSettings;
  isFreeHit: boolean;
  onCancel: () => void;
  onSubmit: (payload: {
    extraType: Exclude<ExtraType, 'none'>;
    runsOffBat: number;
    extraRuns: number;
    noBallSubType?: NoBallSubType;
    isBoundary: boolean;
  }) => void;
  onWithWicket: (payload: {
    extraType: Exclude<ExtraType, 'none'>;
    runsOffBat: number;
    extraRuns: number;
    noBallSubType?: NoBallSubType;
    isBoundary: boolean;
  }) => void;
}

export const ExtrasSheet: React.FC<ExtrasSheetProps> = ({
  extraType,
  settings,
  isFreeHit,
  onCancel,
  onSubmit,
  onWithWicket,
}) => {
  const [runs, setRuns] = useState(0);
  const [isBoundary, setIsBoundary] = useState(false);
  const [noBallSubType, setNoBallSubType] = useState<NoBallSubType>('bat');

  const titleMap = {
    wide: `Wide (+${settings.widePenaltyRuns} penalty)`,
    no_ball: `No ball (+${settings.noBallPenaltyRuns} penalty)`,
    bye: 'Byes',
    leg_bye: 'Leg byes',
  };

  const handleSelectRuns = (r: number) => {
    setRuns(r);
    setIsBoundary(r === 4 || r === 6);
  };

  const buildPayload = () => {
    if (extraType === 'no_ball' && noBallSubType === 'bat') {
      return {
        extraType,
        runsOffBat: runs,
        extraRuns: 0,
        noBallSubType,
        isBoundary: runs > 0 && isBoundary,
      };
    }
    return {
      extraType,
      runsOffBat: 0,
      extraRuns: runs,
      noBallSubType: extraType === 'no_ball' ? noBallSubType : undefined,
      isBoundary: runs > 0 && isBoundary,
    };
  };

  const totalPreview =
    extraType === 'wide'
      ? settings.widePenaltyRuns + runs
      : extraType === 'no_ball'
      ? settings.noBallPenaltyRuns + runs
      : runs;

  const canBeZero = extraType === 'wide' || extraType === 'no_ball';
  const validRuns = canBeZero ? runs >= 0 : runs >= 1;

  return (
    <SheetShell
      title={titleMap[extraType]}
      subtitle={
        extraType === 'no_ball'
          ? 'Penalty charged to bowler. Next ball is a free hit.'
          : extraType === 'wide'
          ? isFreeHit
            ? 'Free hit carries over. Wide penalty does not swap strike.'
            : 'All wide runs charged to bowler. Penalty never swaps strike.'
          : 'Legal delivery. Not charged to the bowler.'
      }
      onClose={onCancel}
    >
      <div className="space-y-4">
        {extraType === 'no_ball' && (
          <div>
            <p className="text-xs font-semibold text-[var(--ink-muted)] mb-2">
              Additional runs were
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'bat', label: 'Off the bat' },
                  { id: 'bye', label: 'Byes' },
                  { id: 'leg_bye', label: 'Leg byes' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-kb-option="true"
                  aria-pressed={noBallSubType === opt.id}
                  onClick={() => setNoBallSubType(opt.id)}
                  className={`min-h-[44px] px-2 rounded-xl border text-xs font-bold transition-colors ${
                    noBallSubType === opt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-xs font-semibold text-[var(--ink-muted)] mb-2">
            {canBeZero ? 'Additional runs' : 'Runs taken'}
          </p>
          <div className="grid grid-cols-4 gap-2">
            {(canBeZero ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6]).map((r) => (
              <button
                key={r}
                type="button"
                data-kb-option="true"
                aria-pressed={runs === r}
                onClick={() => handleSelectRuns(r)}
                className={`min-h-[52px] rounded-xl border font-mono text-lg font-extrabold tabular-nums transition-colors ${
                  runs === r
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--ink)] hover:opacity-90'
                }`}
              >
                {canBeZero ? `+${r}` : r}
              </button>
            ))}
          </div>
        </div>

        {runs > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-kb-option="true"
              aria-pressed={!isBoundary}
              onClick={() => setIsBoundary(false)}
              className={`min-h-[46px] rounded-xl border text-sm font-semibold transition-colors ${
                !isBoundary
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                  : 'border-[var(--border-subtle)] text-[var(--ink)]'
              }`}
            >
              Run (swaps if odd)
            </button>
            <button
              type="button"
              data-kb-option="true"
              aria-pressed={isBoundary}
              onClick={() => setIsBoundary(true)}
              className={`min-h-[46px] rounded-xl border text-sm font-semibold transition-colors ${
                isBoundary
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                  : 'border-[var(--border-subtle)] text-[var(--ink)]'
              }`}
            >
              Boundary (no swap)
            </button>
          </div>
        )}

        <div className="rounded-xl bg-[var(--surface-muted)] px-4 py-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--ink-muted)]">Total added</span>
          <span className="font-mono text-lg font-extrabold text-[var(--ink)] tabular-nums">
            +{totalPreview} {totalPreview === 1 ? 'run' : 'runs'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={!validRuns}
            onClick={() => onWithWicket(buildPayload())}
            className="min-h-[50px] rounded-xl border border-[var(--wicket)] text-[var(--wicket)] bg-[var(--wicket-soft)] text-sm font-bold hover:opacity-90 disabled:opacity-40"
          >
            + Wicket on this ball
          </button>
          <button
            type="button"
            data-modal-submit="true"
            disabled={!validRuns}
            onClick={() => onSubmit(buildPayload())}
            className="min-h-[50px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold disabled:opacity-40"
          >
            Record {titleMap[extraType].split(' ')[0]}
          </button>
        </div>
      </div>
    </SheetShell>
  );
};

// 2. WICKET SHEET (with strict MCC dismissal rules, run-out positioning & confirmation)
interface WicketSheetProps {
  state: DerivedInningsState;
  battingTeam: Team;
  bowlingTeam: Team;
  settings: MatchSettings;
  presetDelivery?: {
    extraType: ExtraType;
    runsOffBat: number;
    extraRuns: number;
    noBallSubType?: NoBallSubType;
    isBoundary: boolean;
  };
  onCancel: () => void;
  onConfirm: (payload: {
    extraType: ExtraType;
    runsOffBat: number;
    extraRuns: number;
    noBallSubType?: NoBallSubType;
    isBoundary: boolean;
    isNonStrikerRunOutBeforeBall: boolean;
    dismissal: DismissalPayload;
  }) => void;
}

export const WicketSheet: React.FC<WicketSheetProps> = ({
  state,
  battingTeam,
  bowlingTeam,
  presetDelivery,
  onCancel,
  onConfirm,
}) => {
  const [deliveryMode, setDeliveryMode] = useState<'normal' | 'wide' | 'no_ball' | 'before_ball'>(
    presetDelivery?.extraType === 'wide'
      ? 'wide'
      : presetDelivery?.extraType === 'no_ball'
      ? 'no_ball'
      : 'normal'
  );
  const extraType: ExtraType =
    deliveryMode === 'wide'
      ? 'wide'
      : deliveryMode === 'no_ball'
      ? 'no_ball'
      : presetDelivery?.extraType === 'bye' || presetDelivery?.extraType === 'leg_bye'
      ? presetDelivery.extraType
      : 'none';
  const isBeforeBall = deliveryMode === 'before_ball';

  const allowedDismissals = useMemo(
    () => getAllowedDismissals(extraType, state.isFreeHit, isBeforeBall),
    [extraType, state.isFreeHit, isBeforeBall]
  );

  const [kind, setKind] = useState<DismissalType>(
    allowedDismissals.includes('caught') ? 'caught' : allowedDismissals[0]
  );

  useEffect(() => {
    if (!allowedDismissals.includes(kind)) {
      setKind(allowedDismissals[0]);
    }
  }, [allowedDismissals, kind]);

  const strikerId = state.strikerId ?? '';
  const nonStrikerId = state.nonStrikerId ?? '';
  const strikerName = getPlayerName(battingTeam, strikerId);
  const nonStrikerName = getPlayerName(battingTeam, nonStrikerId);

  const [outBatsmanId, setOutBatsmanId] = useState<string>(
    isBeforeBall ? nonStrikerId : strikerId
  );
  useEffect(() => {
    if (isBeforeBall) setOutBatsmanId(nonStrikerId);
    else if (kind !== 'run_out' && kind !== 'obstructing_field' && kind !== 'timed_out' && kind !== 'retired_out') {
      setOutBatsmanId(strikerId);
    }
  }, [isBeforeBall, kind, strikerId, nonStrikerId]);

  const [fielderId, setFielderId] = useState<string>(
    bowlingTeam.players.find((p) => p.isWicketkeeper)?.id ?? bowlingTeam.players[0]?.id ?? ''
  );

  const [completedRuns, setCompletedRuns] = useState<number>(
    presetDelivery
      ? presetDelivery.runsOffBat + presetDelivery.extraRuns
      : 0
  );
  const [batsmenCrossed, setBatsmenCrossed] = useState(false);
  const [brokenEnd, setBrokenEnd] = useState<'striker' | 'non_striker'>('non_striker');
  const [manualBrokenEnd, setManualBrokenEnd] = useState(false);

  useEffect(() => {
    if (!manualBrokenEnd && strikerId && nonStrikerId && outBatsmanId) {
      setBrokenEnd(
        suggestRunOutBrokenEnd({
          strikerId,
          nonStrikerId,
          outBatsmanId,
          completedRuns,
          batsmenCrossed,
        })
      );
    }
  }, [manualBrokenEnd, strikerId, nonStrikerId, outBatsmanId, completedRuns, batsmenCrossed]);

  const availableIncoming = useMemo(
    () => getAvailableIncomingBatters(state, battingTeam),
    [state, battingTeam]
  );

  const isLastWicket = state.wickets + 1 >= state.maxWickets;
  const [nextBatsmanId, setNextBatsmanId] = useState<string>(
    isLastWicket ? '' : availableIncoming[0]?.id ?? ''
  );

  const isLegalBallWicket =
    !isBeforeBall &&
    extraType !== 'wide' &&
    extraType !== 'no_ball' &&
    kind !== 'timed_out' &&
    kind !== 'retired_out';
  const willEndOver = isLegalBallWicket && (state.legalBalls + 1) % 6 === 0;

  // Compute default pre-over-swap positions
  const defaultPositions = useMemo(() => {
    const survivingId = outBatsmanId === strikerId ? nonStrikerId : strikerId;
    const incoming = isLastWicket ? null : nextBatsmanId || null;

    if (isBeforeBall) {
      return { preStriker: strikerId, preNonStriker: incoming };
    }
    if (kind === 'run_out' || kind === 'obstructing_field') {
      const calc = computeRunOutPositions({
        strikerId,
        nonStrikerId,
        outBatsmanId,
        completedRuns,
        batsmenCrossed,
        brokenEnd,
        nextBatsmanId: incoming,
        isEndOfOver: false,
      });
      return { preStriker: calc.preOverStrikerId, preNonStriker: calc.preOverNonStrikerId };
    }
    if (kind === 'timed_out' || kind === 'retired_out') {
      return outBatsmanId === strikerId
        ? { preStriker: incoming, preNonStriker: nonStrikerId }
        : { preStriker: strikerId, preNonStriker: incoming };
    }
    // Caught, Bowled, LBW, Stumped, Hit Wicket, Hit Ball Twice: incoming batter takes striker's end
    return { preStriker: incoming, preNonStriker: survivingId };
  }, [
    outBatsmanId,
    strikerId,
    nonStrikerId,
    isLastWicket,
    nextBatsmanId,
    isBeforeBall,
    kind,
    completedRuns,
    batsmenCrossed,
    brokenEnd,
  ]);

  const [swapOverride, setSwapOverride] = useState(false);

  const preStriker = swapOverride ? defaultPositions.preNonStriker : defaultPositions.preStriker;
  const preNonStriker = swapOverride ? defaultPositions.preStriker : defaultPositions.preNonStriker;
  const postOverStriker = willEndOver ? preNonStriker : preStriker;
  const postOverNonStriker = willEndOver ? preStriker : preNonStriker;

  const needsFielder = dismissalNeedsFielder(kind);
  const canConfirm = isLastWicket || Boolean(nextBatsmanId) || availableIncoming.length === 0;

  const handleConfirm = () => {
    const runsOffBat =
      isBeforeBall || kind === 'timed_out' || kind === 'retired_out' || kind === 'hit_ball_twice'
        ? 0
        : extraType === 'wide' || extraType === 'bye' || extraType === 'leg_bye'
        ? 0
        : presetDelivery?.noBallSubType === 'bye' || presetDelivery?.noBallSubType === 'leg_bye'
        ? 0
        : completedRuns;

    const extraRuns =
      isBeforeBall || kind === 'timed_out' || kind === 'retired_out' || kind === 'hit_ball_twice'
        ? 0
        : extraType === 'wide' || extraType === 'bye' || extraType === 'leg_bye'
        ? completedRuns
        : presetDelivery?.noBallSubType === 'bye' || presetDelivery?.noBallSubType === 'leg_bye'
        ? completedRuns
        : presetDelivery?.extraRuns ?? 0;

    onConfirm({
      extraType,
      runsOffBat,
      extraRuns,
      noBallSubType: presetDelivery?.noBallSubType,
      isBoundary: false,
      isNonStrikerRunOutBeforeBall: isBeforeBall,
      dismissal: {
        kind,
        outBatsmanId,
        fielderId: needsFielder ? fielderId || undefined : undefined,
        completedRuns: kind === 'run_out' || kind === 'obstructing_field' ? completedRuns : undefined,
        batsmenCrossed:
          kind === 'run_out' || kind === 'obstructing_field' || kind === 'caught'
            ? batsmenCrossed
            : undefined,
        brokenEnd: kind === 'run_out' || kind === 'obstructing_field' ? brokenEnd : undefined,
        nextBatsmanId: isLastWicket ? undefined : nextBatsmanId || undefined,
        overrideStrikerId: swapOverride ? preStriker ?? undefined : undefined,
        overrideNonStrikerId: swapOverride ? preNonStriker ?? undefined : undefined,
      },
    });
  };

  const disabledReason = () => {
    if (isBeforeBall) return 'Not a ball';
    if (extraType === 'no_ball') return 'No ball';
    if (state.isFreeHit) return 'Free hit';
    if (extraType === 'wide') return 'Wide';
    return 'Not allowed';
  };

  return (
    <SheetShell
      title="Confirm wicket"
      subtitle={
        state.isFreeHit
          ? 'FREE HIT active — only Run Out, Obstructing, Hit Twice allowed.'
          : isLastWicket
          ? 'This is the final wicket (all out).'
          : undefined
      }
      onClose={onCancel}
    >
      <div className="space-y-4">
        {/* Delivery Context */}
        {!presetDelivery && (
          <div>
            <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">Delivery</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'normal', label: 'Legal' },
                  { id: 'wide', label: 'Wide' },
                  { id: 'no_ball', label: 'No Ball' },
                  { id: 'before_ball', label: 'Before Ball' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-kb-option="true"
                  aria-pressed={deliveryMode === opt.id}
                  onClick={() => setDeliveryMode(opt.id)}
                  className={`min-h-[42px] px-2 rounded-xl border text-xs font-bold transition-colors ${
                    deliveryMode === opt.id
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                      : 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Dismissal Type */}
        <div>
          <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">How out</p>
          <div className="grid grid-cols-2 gap-1.5">
            {ALL_DISMISSALS.map((d) => {
              const allowed = allowedDismissals.includes(d);
              const active = kind === d;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!allowed}
                  data-kb-option="true"
                  aria-pressed={active}
                  onClick={() => {
                    setKind(d);
                    setSwapOverride(false);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl border text-left text-xs font-bold transition-colors flex items-center justify-between gap-1 ${
                    active
                      ? 'border-[var(--wicket)] bg-[var(--wicket)] text-white'
                      : allowed
                      ? 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                      : 'border-dashed border-[var(--border-subtle)] text-[var(--ink-muted)] opacity-45 cursor-not-allowed'
                  }`}
                >
                  <span className="truncate">{DISMISSAL_LABELS[d]}</span>
                  {!allowed && <span className="text-[10px] shrink-0">{disabledReason()}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Who is out (for run out, obstructing, timed out, retired out) */}
        {(kind === 'run_out' ||
          kind === 'obstructing_field' ||
          kind === 'timed_out' ||
          kind === 'retired_out') &&
          !isBeforeBall && (
            <div>
              <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
                Batsman out
              </p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: strikerId, name: strikerName, role: 'Striker' },
                  { id: nonStrikerId, name: nonStrikerName, role: 'Non-striker' },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    data-kb-option="true"
                    aria-pressed={outBatsmanId === b.id}
                    onClick={() => {
                      setOutBatsmanId(b.id);
                      setSwapOverride(false);
                    }}
                    className={`min-h-[48px] px-3 rounded-xl border text-left transition-colors ${
                      outBatsmanId === b.id
                        ? 'border-[var(--wicket)] bg-[var(--wicket-soft)] text-[var(--wicket)]'
                        : 'border-[var(--border-subtle)] text-[var(--ink)]'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">{b.name}</p>
                    <p className="text-[10px] opacity-80">{b.role}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

        {/* Run Out / Obstructing detailed position answers */}
        {(kind === 'run_out' || kind === 'obstructing_field') && !isBeforeBall && (
          <div className="space-y-3 rounded-xl bg-[var(--surface-muted)] p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
                Completed runs before wicket
              </p>
              <div className="grid grid-cols-5 gap-1.5">
                {[0, 1, 2, 3, 4].map((r) => (
                  <button
                    key={r}
                    type="button"
                    data-kb-option="true"
                    aria-pressed={completedRuns === r}
                    onClick={() => {
                      setCompletedRuns(r);
                      setSwapOverride(false);
                    }}
                    className={`min-h-[42px] rounded-lg border font-mono text-sm font-bold tabular-nums ${
                      completedRuns === r
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink)]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
                  Crossed on unfinished run?
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {([false, true] as const).map((val) => (
                    <button
                      key={String(val)}
                      type="button"
                      data-kb-option="true"
                      aria-pressed={batsmenCrossed === val}
                      onClick={() => {
                        setBatsmenCrossed(val);
                        setSwapOverride(false);
                      }}
                      className={`min-h-[40px] rounded-lg border text-xs font-bold ${
                        batsmenCrossed === val
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink)]'
                      }`}
                    >
                      {val ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
                  Wicket broken at
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'striker', label: "Striker's" },
                      { id: 'non_striker', label: "Bowler's" },
                    ] as const
                  ).map((end) => (
                    <button
                      key={end.id}
                      type="button"
                      data-kb-option="true"
                      aria-pressed={brokenEnd === end.id}
                      onClick={() => {
                        setManualBrokenEnd(true);
                        setBrokenEnd(end.id);
                        setSwapOverride(false);
                      }}
                      className={`min-h-[40px] rounded-lg border text-xs font-bold ${
                        brokenEnd === end.id
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink)]'
                      }`}
                    >
                      {end.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Caught crossed toggle (informational — incoming batter still takes strike mid-over) */}
        {kind === 'caught' && (
          <div className="rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--ink-muted)]">
              {willEndOver
                ? 'Last ball of over: incoming batter goes to non-striker end after over swap.'
                : 'New batter takes strike even if batsmen crossed (MCC Law).'}
            </span>
          </div>
        )}

        {/* Fielder selector */}
        {needsFielder && (
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
              Fielder ({kind === 'caught' ? 'caught by' : kind === 'stumped' ? 'stumped by' : 'run out by'})
            </label>
            <select
              value={fielderId}
              onChange={(e) => setFielderId(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
            >
              {bowlingTeam.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.isWicketkeeper ? ' (WK)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Incoming Batsman */}
        {!isLastWicket && (
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
              New batsman
            </label>
            <select
              value={nextBatsmanId}
              onChange={(e) => setNextBatsmanId(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
            >
              {availableIncoming.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {state.retiredHurtIds.has(p.id) ? ' (returning)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Live Position Confirmation / Override */}
        {!isLastWicket && (
          <div className="rounded-xl border border-[var(--border-subtle)] p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-bold text-[var(--ink)]">
                {willEndOver ? 'Next over starts with' : 'New crease positions'}
              </p>
              <button
                type="button"
                onClick={() => setSwapOverride((v) => !v)}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-[var(--surface-muted)] text-xs font-semibold text-[var(--ink)] hover:opacity-80"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Swap
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-2">
                <p className="text-[10px] font-bold text-[var(--accent)]">On strike</p>
                <p className="font-semibold text-[var(--ink)] truncate">
                  {getPlayerName(battingTeam, postOverStriker)}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--surface-muted)] px-2.5 py-2">
                <p className="text-[10px] font-bold text-[var(--ink-muted)]">Non-striker</p>
                <p className="font-semibold text-[var(--ink)] truncate">
                  {getPlayerName(battingTeam, postOverNonStriker)}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[50px] rounded-xl border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
          >
            Cancel
          </button>
          <button
            type="button"
            data-modal-submit="true"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className="min-h-[50px] rounded-xl bg-[var(--wicket)] text-white text-sm font-bold hover:opacity-90 disabled:opacity-40"
          >
            Confirm wicket
          </button>
        </div>
      </div>
    </SheetShell>
  );
};

// 3. SELECT BOWLER MODAL (end of over or injury change)
interface SelectBowlerSheetProps {
  mode: 'new_over' | 'injury_change';
  state: DerivedInningsState;
  bowlingTeam: Team;
  settings: MatchSettings;
  onSelect: (bowlerId: string) => void;
  onCancel?: () => void;
  onUndoLastBall?: () => void;
}

export const SelectBowlerSheet: React.FC<SelectBowlerSheetProps> = ({
  mode,
  state,
  bowlingTeam,
  settings,
  onSelect,
  onCancel,
  onUndoLastBall,
}) => {
  const options = getEligibleBowlers(state, bowlingTeam, settings, mode);

  return (
    <SheetShell
      title={mode === 'new_over' ? `Over ${Math.floor(state.legalBalls / 6) + 1} — Select bowler` : 'Change bowler (injury)'}
      subtitle={
        mode === 'new_over'
          ? 'Cannot bowl consecutive overs or exceed bowler limit.'
          : 'Neither bowler will be credited a maiden for this split over.'
      }
      onClose={() => onCancel?.()}
      hideClose={mode === 'new_over'}
    >
      <div className="space-y-2">
        {options.map(({ player, eligible, reason, oversText, ballsLeft }) => (
          <button
            key={player.id}
            type="button"
            disabled={!eligible}
            onClick={() => onSelect(player.id)}
            className={`w-full min-h-[56px] px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors ${
              eligible
                ? 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]'
                : 'border-dashed border-[var(--border-subtle)] bg-[var(--surface-muted)] opacity-55 cursor-not-allowed'
            }`}
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--ink)] truncate">
                {player.name}
                {player.isWicketkeeper ? ' (WK)' : ''}
              </p>
              <p className="text-xs text-[var(--ink-muted)]">
                {eligible
                  ? `${Math.ceil(ballsLeft / 6)} ov limit left`
                  : reason}
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums shrink-0">
              {oversText} ov
            </span>
          </button>
        ))}

        {mode === 'new_over' && onUndoLastBall && (
          <button
            type="button"
            onClick={onUndoLastBall}
            className="w-full mt-3 min-h-[46px] rounded-xl border border-[var(--border-subtle)] text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]"
          >
            Undo last ball of previous over
          </button>
        )}
      </div>
    </SheetShell>
  );
};

// 4. PENALTY RUNS SHEET
export const PenaltySheet: React.FC<{
  onCancel: () => void;
  onConfirm: (runs: number, note: string) => void;
}> = ({ onCancel, onConfirm }) => {
  const [runs, setRuns] = useState(5);
  const [note, setNote] = useState('');

  return (
    <SheetShell
      title="Penalty runs"
      subtitle="Added to batting team extras only. Not charged to bowler or batter."
      onClose={onCancel}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-2">
          {[1, 2, 5, 10].map((r) => (
            <button
              key={r}
              type="button"
              data-kb-option="true"
              aria-pressed={runs === r}
              onClick={() => setRuns(r)}
              className={`min-h-[48px] rounded-xl border font-mono text-base font-extrabold tabular-nums ${
                runs === r
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--ink)]'
              }`}
            >
              +{r}
            </button>
          ))}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
            Reason (optional)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Ball struck helmet"
            className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
          />
        </div>
        <button
          type="button"
          data-modal-submit="true"
          onClick={() => onConfirm(runs, note.trim())}
          className="w-full min-h-[50px] rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
        >
          Award +{runs} penalty {runs === 1 ? 'run' : 'runs'}
        </button>
      </div>
    </SheetShell>
  );
};

// 5. RETIRE BATSMAN SHEET
export const RetireSheet: React.FC<{
  state: DerivedInningsState;
  battingTeam: Team;
  onCancel: () => void;
  onConfirm: (outBatsmanId: string, retireType: 'hurt' | 'out', nextBatsmanId?: string) => void;
}> = ({ state, battingTeam, onCancel, onConfirm }) => {
  const strikerId = state.strikerId ?? '';
  const nonStrikerId = state.nonStrikerId ?? '';
  const [selectedId, setSelectedId] = useState(strikerId);
  const [retireType, setRetireType] = useState<'hurt' | 'out'>('hurt');
  const incoming = useMemo(() => getAvailableIncomingBatters(state, battingTeam), [state, battingTeam]);
  const [nextId, setNextId] = useState(incoming[0]?.id ?? '');

  return (
    <SheetShell
      title="Retire batsman"
      subtitle="Retired hurt can return later. Retired out counts as a wicket."
      onClose={onCancel}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: strikerId, label: getPlayerName(battingTeam, strikerId), sub: 'Striker' },
            { id: nonStrikerId, label: getPlayerName(battingTeam, nonStrikerId), sub: 'Non-striker' },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              data-kb-option="true"
              aria-pressed={selectedId === b.id}
              onClick={() => setSelectedId(b.id)}
              className={`min-h-[52px] px-3 rounded-xl border text-left ${
                selectedId === b.id
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                  : 'border-[var(--border-subtle)] text-[var(--ink)]'
              }`}
            >
              <p className="text-sm font-bold truncate">{b.label}</p>
              <p className="text-[11px] opacity-75">{b.sub}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-kb-option="true"
            aria-pressed={retireType === 'hurt'}
            onClick={() => setRetireType('hurt')}
            className={`min-h-[46px] rounded-xl border text-sm font-bold ${
              retireType === 'hurt'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] text-[var(--ink)]'
            }`}
          >
            Retired Hurt
          </button>
          <button
            type="button"
            data-kb-option="true"
            aria-pressed={retireType === 'out'}
            onClick={() => setRetireType('out')}
            className={`min-h-[46px] rounded-xl border text-sm font-bold ${
              retireType === 'out'
                ? 'border-[var(--wicket)] bg-[var(--wicket-soft)] text-[var(--wicket)]'
                : 'border-[var(--border-subtle)] text-[var(--ink)]'
            }`}
          >
            Retired Out
          </button>
        </div>

        {incoming.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
              Replacement batsman
            </label>
            <select
              value={nextId}
              onChange={(e) => setNextId(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
            >
              {incoming.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          type="button"
          data-modal-submit="true"
          onClick={() => onConfirm(selectedId, retireType, nextId || undefined)}
          className={`w-full min-h-[50px] rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 ${
            retireType === 'out' ? 'bg-[var(--wicket)]' : 'bg-[var(--accent)]'
          }`}
        >
          {retireType === 'out' && <AlertTriangle className="w-4 h-4" />}
          Confirm retire {retireType}
        </button>
      </div>
    </SheetShell>
  );
};

// 6. EDIT PLAYER NAMES SHEET (usable at any time during match or scorecard)
export const EditPlayersSheet: React.FC<{
  teams: [Team, Team];
  onClose: () => void;
  onSave: (teams: [Team, Team]) => void;
}> = ({ teams, onClose, onSave }) => {
  const [tab, setTab] = useState<0 | 1>(0);
  const [draft, setDraft] = useState<[Team, Team]>([
    { ...teams[0], players: teams[0].players.map((p) => ({ ...p })) },
    { ...teams[1], players: teams[1].players.map((p) => ({ ...p })) },
  ]);

  const activeTeam = draft[tab];

  return (
    <SheetShell
      title="Edit player names"
      subtitle="Changes update live scoreboards, scorecards, and exports immediately."
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)]">
          {[0, 1].map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setTab(idx as 0 | 1)}
              className={`flex-1 min-h-[40px] rounded-lg text-sm font-bold truncate px-2 ${
                tab === idx
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)]'
              }`}
            >
              {draft[idx].name}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {activeTeam.players.map((p, i) => (
            <div key={p.id} className="flex items-center gap-2">
              <span className="w-6 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                {i + 1}.
              </span>
              <input
                type="text"
                value={p.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => {
                    const next: [Team, Team] = [prev[0], prev[1]];
                    next[tab] = {
                      ...prev[tab],
                      players: prev[tab].players.map((pl) =>
                        pl.id === p.id ? { ...pl, name: val } : pl
                      ),
                    };
                    return next;
                  });
                }}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-medium text-[var(--ink)]"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          data-modal-submit="true"
          onClick={() => {
            const cleaned: [Team, Team] = [
              {
                ...draft[0],
                players: draft[0].players.map((p, idx) => ({
                  ...p,
                  name: p.name.trim() || `Player ${idx + 1}`,
                })),
              },
              {
                ...draft[1],
                players: draft[1].players.map((p, idx) => ({
                  ...p,
                  name: p.name.trim() || `Player ${idx + 1}`,
                })),
              },
            ];
            onSave(cleaned);
            onClose();
          }}
          className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
        >
          <Check className="w-4 h-4" />
          Save names
        </button>
      </div>
    </SheetShell>
  );
};
