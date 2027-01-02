import {
  BOWLER_CREDITED_DISMISSALS,
  BallEvent,
  BattingStats,
  BowlingStats,
  DISMISSAL_LABELS,
  DerivedInningsState,
  DismissalType,
  ExtraType,
  FallOfWicket,
  InningsRecord,
  Match,
  MatchEvent,
  MatchResult,
  MatchSettings,
  OverBallDisplay,
  OverSummary,
  PartnershipInfo,
  PartnershipRecord,
  Player,
  Team,
} from './types';

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

export function formatRate(value: number): string {
  if (!Number.isFinite(value) || Number.isNaN(value)) return '0.00';
  return value.toFixed(2);
}

export function getTeamById(match: Match, teamId: string): Team {
  return match.teams[0].id === teamId ? match.teams[0] : match.teams[1];
}

export function getPlayerName(team: Team, playerId: string | null | undefined): string {
  if (!playerId) return 'Unknown';
  const found = team.players.find((p) => p.id === playerId);
  return found ? found.name : 'Unknown';
}

export function getPlayerFromTeams(teams: [Team, Team], playerId: string | null | undefined): Player | undefined {
  if (!playerId) return undefined;
  return teams[0].players.find((p) => p.id === playerId) || teams[1].players.find((p) => p.id === playerId);
}

export function getAllowedDismissals(
  extraType: ExtraType,
  isFreeHit: boolean,
  isNonStrikerRunOutBeforeBall = false
): DismissalType[] {
  if (isNonStrikerRunOutBeforeBall) {
    return ['run_out'];
  }

  const all: DismissalType[] = [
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

  const noBallOrFreeHitAllowed: DismissalType[] = [
    'run_out',
    'obstructing_field',
    'hit_ball_twice',
  ];

  const wideAllowed: DismissalType[] = [
    'run_out',
    'stumped',
    'hit_wicket',
    'obstructing_field',
  ];

  if ((extraType === 'no_ball' || isFreeHit) && extraType === 'wide') {
    return noBallOrFreeHitAllowed.filter((d) => wideAllowed.includes(d));
  }

  if (extraType === 'no_ball' || isFreeHit) {
    return noBallOrFreeHitAllowed;
  }

  if (extraType === 'wide') {
    return wideAllowed;
  }

  return all;
}

export function dismissalNeedsFielder(kind: DismissalType): boolean {
  return kind === 'caught' || kind === 'stumped' || kind === 'run_out';
}

export function dismissalCreditsBowler(kind: DismissalType): boolean {
  return BOWLER_CREDITED_DISMISSALS.has(kind);
}

/**
 * Pure helper to determine pre-over-swap batting positions after a run out (or obstructing the field).
 * Places the incoming batsman at the vacated end (`brokenEnd`) and the surviving batsman at the other end.
 */
export function computeRunOutPositions(params: {
  strikerId: string;
  nonStrikerId: string;
  outBatsmanId: string;
  completedRuns: number;
  batsmenCrossed: boolean;
  brokenEnd: 'striker' | 'non_striker';
  nextBatsmanId: string | null;
  isEndOfOver: boolean;
}): {
  preOverStrikerId: string | null;
  preOverNonStrikerId: string | null;
  postOverStrikerId: string | null;
  postOverNonStrikerId: string | null;
} {
  const { strikerId, nonStrikerId, outBatsmanId, brokenEnd, nextBatsmanId, isEndOfOver } = params;
  const survivingId = outBatsmanId === strikerId ? nonStrikerId : strikerId;

  const preOverStrikerId = brokenEnd === 'striker' ? nextBatsmanId : survivingId;
  const preOverNonStrikerId = brokenEnd === 'non_striker' ? nextBatsmanId : survivingId;

  if (isEndOfOver) {
    return {
      preOverStrikerId,
      preOverNonStrikerId,
      postOverStrikerId: preOverNonStrikerId,
      postOverNonStrikerId: preOverStrikerId,
    };
  }

  return {
    preOverStrikerId,
    preOverNonStrikerId,
    postOverStrikerId: preOverStrikerId,
    postOverNonStrikerId: preOverNonStrikerId,
  };
}

/**
 * Suggests which end was broken based on completed runs and whether batsmen crossed on the unfinished run.
 */
export function suggestRunOutBrokenEnd(params: {
  strikerId: string;
  nonStrikerId: string;
  outBatsmanId: string;
  completedRuns: number;
  batsmenCrossed: boolean;
}): 'striker' | 'non_striker' {
  const { strikerId, outBatsmanId, completedRuns, batsmenCrossed } = params;
  // After completed runs, determine which end each batter started from for the unfinished run.
  const startedAtStriker =
    completedRuns % 2 === 0 ? outBatsmanId === strikerId : outBatsmanId !== strikerId;
  // If they had NOT crossed, the out batter is closer to their starting end; if they HAD crossed,
  // they are running toward the opposite end.
  if (batsmenCrossed) {
    return startedAtStriker ? 'non_striker' : 'striker';
  }
  return startedAtStriker ? 'non_striker' : 'striker';
}

export function formatDismissalText(params: {
  kind: DismissalType;
  bowlerName: string;
  fielderName?: string;
}): string {
  const { kind, bowlerName, fielderName } = params;
  switch (kind) {
    case 'bowled':
      return `b ${bowlerName}`;
    case 'caught':
      if (fielderName && fielderName === bowlerName) {
        return `c & b ${bowlerName}`;
      }
      return fielderName ? `c ${fielderName} b ${bowlerName}` : `c b ${bowlerName}`;
    case 'lbw':
      return `lbw b ${bowlerName}`;
    case 'stumped':
      return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
    case 'hit_wicket':
      return `hit wkt b ${bowlerName}`;
    case 'run_out':
      return fielderName ? `run out (${fielderName})` : 'run out';
    case 'obstructing_field':
      return 'obstructing the field';
    case 'hit_ball_twice':
      return 'hit the ball twice';
    case 'timed_out':
      return 'timed out';
    case 'retired_out':
      return 'retired out';
    default:
      return DISMISSAL_LABELS[kind];
  }
}

export function getBallBreakdown(
  event: BallEvent,
  settings: MatchSettings
): {
  totalRuns: number;
  batsmanRuns: number;
  bowlerRuns: number;
  widesAdded: number;
  noBallsAdded: number;
  byesAdded: number;
  legByesAdded: number;
  isLegal: boolean;
  isBallFaced: boolean;
  completedRunsForStrike: number;
  isFour: boolean;
  isSix: boolean;
  isDotForBowler: boolean;
  isWicket: boolean;
  isBowlerWicket: boolean;
  nextBallFreeHit: boolean;
  label: string;
  displayKind: OverBallDisplay['kind'];
} {
  const isNonBallRO = Boolean(event.isNonStrikerRunOutBeforeBall);
  const isWicket = Boolean(event.dismissal);
  const isBowlerWicket =
    Boolean(event.dismissal) &&
    !isNonBallRO &&
    dismissalCreditsBowler(event.dismissal!.kind);

  if (isNonBallRO) {
    return {
      totalRuns: 0,
      batsmanRuns: 0,
      bowlerRuns: 0,
      widesAdded: 0,
      noBallsAdded: 0,
      byesAdded: 0,
      legByesAdded: 0,
      isLegal: false,
      isBallFaced: false,
      completedRunsForStrike: 0,
      isFour: false,
      isSix: false,
      isDotForBowler: false,
      isWicket: true,
      isBowlerWicket: false,
      nextBallFreeHit: false, // caller preserves previous free hit state for non-balls
      label: 'W',
      displayKind: 'wicket',
    };
  }

  let totalRuns = 0;
  let batsmanRuns = 0;
  let bowlerRuns = 0;
  let widesAdded = 0;
  let noBallsAdded = 0;
  let byesAdded = 0;
  let legByesAdded = 0;
  let isLegal = true;
  let isBallFaced = true;
  let completedRunsForStrike = 0;
  let isFour = false;
  let isSix = false;
  let nextBallFreeHit = false;
  let label = '0';
  let displayKind: OverBallDisplay['kind'] = 'dot';

  if (event.extraType === 'wide') {
    const penalty = settings.widePenaltyRuns;
    const extra = event.extraRuns;
    widesAdded = penalty + extra;
    totalRuns = widesAdded;
    bowlerRuns = widesAdded;
    isLegal = false;
    isBallFaced = false;
    // Penalty runs NEVER swap strike. Boundaries do NOT swap strike.
    completedRunsForStrike = event.isBoundary ? 0 : extra;
    label = extra > 0 ? `${extra}Wd` : 'Wd';
    if (isWicket) label = `${label}+W`;
    displayKind = isWicket ? 'wicket' : 'wide';
  } else if (event.extraType === 'no_ball') {
    const penalty = settings.noBallPenaltyRuns;
    const subType = event.noBallSubType ?? 'bat';
    noBallsAdded = penalty;
    bowlerRuns = penalty;
    isLegal = false;
    isBallFaced = true; // MCC Law: ball faced on no ball
    nextBallFreeHit = settings.freeHitEnabled;

    if (subType === 'bye') {
      byesAdded = event.extraRuns;
      totalRuns = penalty + event.extraRuns;
      completedRunsForStrike = event.isBoundary ? 0 : event.extraRuns;
      label = event.extraRuns > 0 ? `${event.extraRuns}Nb+B` : 'Nb';
    } else if (subType === 'leg_bye') {
      legByesAdded = event.extraRuns;
      totalRuns = penalty + event.extraRuns;
      completedRunsForStrike = event.isBoundary ? 0 : event.extraRuns;
      label = event.extraRuns > 0 ? `${event.extraRuns}Nb+Lb` : 'Nb';
    } else {
      batsmanRuns = event.runsOffBat;
      bowlerRuns = penalty + event.runsOffBat;
      totalRuns = penalty + event.runsOffBat;
      if (event.isBoundary && event.runsOffBat === 4) isFour = true;
      if (event.isBoundary && event.runsOffBat === 6) isSix = true;
      completedRunsForStrike = event.isBoundary ? 0 : event.runsOffBat;
      label = event.runsOffBat > 0 ? `${event.runsOffBat}Nb` : 'Nb';
    }
    if (isWicket) label = `${label}+W`;
    displayKind = isWicket ? 'wicket' : 'no_ball';
  } else if (event.extraType === 'bye') {
    byesAdded = event.extraRuns;
    totalRuns = event.extraRuns;
    bowlerRuns = 0;
    isLegal = true;
    isBallFaced = true;
    completedRunsForStrike = event.isBoundary ? 0 : event.extraRuns;
    label = event.extraRuns > 0 ? `${event.extraRuns}B` : 'B';
    if (isWicket) label = `${label}+W`;
    displayKind = isWicket ? 'wicket' : 'bye';
  } else if (event.extraType === 'leg_bye') {
    legByesAdded = event.extraRuns;
    totalRuns = event.extraRuns;
    bowlerRuns = 0;
    isLegal = true;
    isBallFaced = true;
    completedRunsForStrike = event.isBoundary ? 0 : event.extraRuns;
    label = event.extraRuns > 0 ? `${event.extraRuns}Lb` : 'Lb';
    if (isWicket) label = `${label}+W`;
    displayKind = isWicket ? 'wicket' : 'leg_bye';
  } else {
    batsmanRuns = event.runsOffBat;
    totalRuns = event.runsOffBat;
    bowlerRuns = event.runsOffBat;
    isLegal = true;
    isBallFaced = true;
    if (event.isBoundary && event.runsOffBat === 4) isFour = true;
    if (event.isBoundary && event.runsOffBat === 6) isSix = true;
    completedRunsForStrike = event.isBoundary ? 0 : event.runsOffBat;
    if (isWicket) {
      label = event.runsOffBat > 0 ? `${event.runsOffBat}+W` : 'W';
      displayKind = 'wicket';
    } else if (event.runsOffBat === 0) {
      label = '•';
      displayKind = 'dot';
    } else if (isFour) {
      label = '4';
      displayKind = 'four';
    } else if (isSix) {
      label = '6';
      displayKind = 'six';
    } else {
      label = String(event.runsOffBat);
      displayKind = 'run';
    }
  }

  // Timed out / retired out shouldn't advance ball count if recorded on a ball event without runs
  if (
    isWicket &&
    (event.dismissal!.kind === 'timed_out' || event.dismissal!.kind === 'retired_out')
  ) {
    isLegal = false;
    isBallFaced = false;
    label = event.dismissal!.kind === 'timed_out' ? 'TO' : 'RO';
    displayKind = 'wicket';
  }

  const isDotForBowler = isLegal && bowlerRuns === 0;

  return {
    totalRuns,
    batsmanRuns,
    bowlerRuns,
    widesAdded,
    noBallsAdded,
    byesAdded,
    legByesAdded,
    isLegal,
    isBallFaced,
    completedRunsForStrike,
    isFour,
    isSix,
    isDotForBowler,
    isWicket,
    isBowlerWicket,
    nextBallFreeHit,
    label,
    displayKind,
  };
}

export function deriveInningsState(
  innings: InningsRecord,
  battingTeam: Team,
  bowlingTeam: Team,
  settings: MatchSettings
): DerivedInningsState {
  const maxBalls = innings.maxOvers * 6;
  const maxWickets = innings.maxWickets;

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;

  const extras = {
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    penalties: 0,
    total: 0,
  };

  let strikerId: string | null = innings.openingStrikerId;
  let nonStrikerId: string | null = innings.openingNonStrikerId;
  let currentBowlerId: string | null = innings.openingBowlerId;
  let lastCompletedOverBowlerId: string | null = null;
  let isFreeHit = false;
  let needsNextBowler = false;
  let needsNextBatsmanSlot: 'striker' | 'non_striker' | null = null;
  let isEnded = false;
  let endReason: DerivedInningsState['endReason'] = null;
  let lastBallEventId: string | null = null;

  const battingOrderMap = new Map<string, number>();
  let nextBatOrder = 1;
  const battingMap = new Map<string, BattingStats>();

  const ensureBatter = (playerId: string | null): BattingStats | null => {
    if (!playerId) return null;
    let stat = battingMap.get(playerId);
    if (!stat) {
      battingOrderMap.set(playerId, nextBatOrder++);
      stat = {
        playerId,
        name: getPlayerName(battingTeam, playerId),
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        status: 'not_out',
        dismissalText: 'not out',
        battingOrder: battingOrderMap.get(playerId)!,
      };
      battingMap.set(playerId, stat);
    }
    return stat;
  };

  // Pre-seed openers
  ensureBatter(strikerId);
  ensureBatter(nonStrikerId);

  const bowlingMap = new Map<string, BowlingStats>();
  let nextBowlOrder = 1;

  const ensureBowler = (playerId: string | null): BowlingStats | null => {
    if (!playerId) return null;
    let stat = bowlingMap.get(playerId);
    if (!stat) {
      stat = {
        playerId,
        name: getPlayerName(bowlingTeam, playerId),
        legalBalls: 0,
        oversText: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        dots: 0,
        fours: 0,
        sixes: 0,
        bowlingOrder: nextBowlOrder++,
      };
      bowlingMap.set(playerId, stat);
    }
    return stat;
  };

  ensureBowler(currentBowlerId);

  const outOrRetiredOutIds = new Set<string>();
  const retiredHurtIds = new Set<string>();
  const hasBattedIds = new Set<string>();
  if (strikerId) hasBattedIds.add(strikerId);
  if (nonStrikerId) hasBattedIds.add(nonStrikerId);

  const fallOfWickets: FallOfWicket[] = [];
  const overs: OverSummary[] = [];

  let activeOver: OverSummary = {
    overNumber: 1,
    bowlerIds: currentBowlerId ? [currentBowlerId] : [],
    runs: 0,
    runsChargedToBowler: 0,
    wickets: 0,
    legalBalls: 0,
    isMaiden: false,
    isComplete: false,
    isSplitBowler: false,
    balls: [],
  };

  const resetPartnership = (b1: string | null, b2: string | null): PartnershipInfo => ({
    batter1Id: b1,
    batter2Id: b2,
    runs: 0,
    balls: 0,
    batter1Runs: 0,
    batter1Balls: 0,
    batter2Runs: 0,
    batter2Balls: 0,
  });

  let partnership: PartnershipInfo = resetPartnership(strikerId, nonStrikerId);
  const partnerships: PartnershipRecord[] = [];
  let currentPartnershipCommitted = false;

  const commitPartnership = (
    endReasonValue: PartnershipRecord['endReason'],
    wicketNumber?: number
  ) => {
    if (currentPartnershipCommitted) return;
    if (!partnership.batter1Id || !partnership.batter2Id) return;
    const extrasRuns = Math.max(
      0,
      partnership.runs - (partnership.batter1Runs + partnership.batter2Runs)
    );
    partnerships.push({
      ...partnership,
      index: partnerships.length + 1,
      wicketNumber,
      endReason: endReasonValue,
      endScore: totalRuns,
      extras: extrasRuns,
    });
    currentPartnershipCommitted = true;
  };

  const startFreshPartnership = (b1: string | null, b2: string | null) => {
    partnership = resetPartnership(b1, b2);
    currentPartnershipCommitted = false;
  };

  const addPartnershipContribution = (
    activeStrikerId: string | null,
    runsToTotal: number,
    runsToBatter: number,
    countsBall: boolean
  ) => {
    partnership.runs += runsToTotal;
    if (countsBall) partnership.balls += 1;
    if (activeStrikerId) {
      if (partnership.batter1Id === activeStrikerId) {
        partnership.batter1Runs += runsToBatter;
        if (countsBall) partnership.batter1Balls += 1;
      } else if (partnership.batter2Id === activeStrikerId) {
        partnership.batter2Runs += runsToBatter;
        if (countsBall) partnership.batter2Balls += 1;
      }
    }
  };

  const finalizeInningsCheck = () => {
    if (isEnded) return;
    if (innings.target !== null && totalRuns >= innings.target) {
      isEnded = true;
      endReason = 'target_reached';
      needsNextBowler = false;
      needsNextBatsmanSlot = null;
    } else if (wickets >= maxWickets) {
      isEnded = true;
      endReason = 'all_out';
      needsNextBowler = false;
      needsNextBatsmanSlot = null;
    } else if (legalBalls >= maxBalls) {
      isEnded = true;
      endReason = 'overs';
      needsNextBowler = false;
      needsNextBatsmanSlot = null;
    }
  };

  for (const event of innings.events) {
    if (isEnded) break;

    if (event.kind === 'swap_strike') {
      const tmp = strikerId;
      strikerId = nonStrikerId;
      nonStrikerId = tmp;
      continue;
    }

    if (event.kind === 'set_positions') {
      strikerId = event.strikerId;
      nonStrikerId = event.nonStrikerId;
      ensureBatter(strikerId);
      ensureBatter(nonStrikerId);
      continue;
    }

    if (event.kind === 'new_batsman') {
      if (event.slot === 'striker') strikerId = event.batsmanId;
      else nonStrikerId = event.batsmanId;
      retiredHurtIds.delete(event.batsmanId);
      hasBattedIds.add(event.batsmanId);
      const bStat = ensureBatter(event.batsmanId);
      if (bStat) {
        bStat.status = 'not_out';
        bStat.dismissalText = 'not out';
      }
      needsNextBatsmanSlot = null;
      startFreshPartnership(strikerId, nonStrikerId);
      continue;
    }

    if (event.kind === 'change_bowler') {
      currentBowlerId = event.newBowlerId;
      ensureBowler(currentBowlerId);
      if (event.reason === 'over_complete' || activeOver.isComplete) {
        activeOver = {
          overNumber: overs.length + 1,
          bowlerIds: [currentBowlerId],
          runs: 0,
          runsChargedToBowler: 0,
          wickets: 0,
          legalBalls: 0,
          isMaiden: false,
          isComplete: false,
          isSplitBowler: false,
          balls: [],
        };
        needsNextBowler = false;
      } else {
        // Mid-over injury/manual bowler change: mark split bowler so neither gets a maiden
        if (!activeOver.bowlerIds.includes(currentBowlerId)) {
          activeOver.bowlerIds.push(currentBowlerId);
        }
        if (activeOver.bowlerIds.length > 1) {
          activeOver.isSplitBowler = true;
        }
      }
      continue;
    }

    if (event.kind === 'penalty') {
      totalRuns += event.runs;
      extras.penalties += event.runs;
      extras.total += event.runs;
      activeOver.runs += event.runs;
      activeOver.balls.push({
        eventId: event.id,
        label: `+${event.runs}P`,
        kind: 'penalty',
        runs: event.runs,
        isWicket: false,
        isFreeHit,
        isLegal: false,
      });
      finalizeInningsCheck();
      continue;
    }

    if (event.kind === 'retire') {
      const bStat = ensureBatter(event.outBatsmanId);
      const wasStriker = strikerId === event.outBatsmanId;

      if (event.retireType === 'out') {
        wickets += 1;
        outOrRetiredOutIds.add(event.outBatsmanId);
        if (bStat) {
          bStat.status = 'out';
          bStat.dismissalType = 'retired_out';
          bStat.dismissalText = 'retired out';
        }
        fallOfWickets.push({
          wicketNumber: wickets,
          score: totalRuns,
          oversText: formatOvers(legalBalls),
          legalBalls,
          outBatsmanId: event.outBatsmanId,
          outBatsmanName: getPlayerName(battingTeam, event.outBatsmanId),
          dismissalType: 'retired_out',
          dismissalText: 'retired out',
        });
      } else {
        retiredHurtIds.add(event.outBatsmanId);
        if (bStat) {
          bStat.status = 'retired_hurt';
          bStat.dismissalText = 'retired hurt';
        }
      }

      commitPartnership(
        event.retireType === 'out' ? 'wicket' : 'retired_hurt',
        event.retireType === 'out' ? wickets : undefined
      );

      if (event.nextBatsmanId) {
        if (wasStriker) strikerId = event.nextBatsmanId;
        else nonStrikerId = event.nextBatsmanId;
        retiredHurtIds.delete(event.nextBatsmanId);
        hasBattedIds.add(event.nextBatsmanId);
        const nb = ensureBatter(event.nextBatsmanId);
        if (nb) {
          nb.status = 'not_out';
          nb.dismissalText = 'not out';
        }
        needsNextBatsmanSlot = null;
        startFreshPartnership(strikerId, nonStrikerId);
      } else if (wickets < maxWickets) {
        if (wasStriker) {
          strikerId = null;
          needsNextBatsmanSlot = 'striker';
        } else {
          nonStrikerId = null;
          needsNextBatsmanSlot = 'non_striker';
        }
      }

      finalizeInningsCheck();
      continue;
    }

    if (event.kind === 'end_innings') {
      isEnded = true;
      endReason = 'manual';
      needsNextBowler = false;
      needsNextBatsmanSlot = null;
      continue;
    }

    // event.kind === 'ball'
    lastBallEventId = event.id;
    const activeStrikerId = strikerId ?? event.strikerId;
    const activeNonStrikerId = nonStrikerId ?? event.nonStrikerId;
    const activeBowlerId = currentBowlerId ?? event.bowlerId;

    if (!activeOver.bowlerIds.includes(activeBowlerId)) {
      if (activeOver.legalBalls > 0 || activeOver.balls.length > 0) {
        activeOver.bowlerIds.push(activeBowlerId);
        activeOver.isSplitBowler = activeOver.bowlerIds.length > 1;
      } else {
        activeOver.bowlerIds = [activeBowlerId];
      }
    }

    const strikerStat = ensureBatter(activeStrikerId);
    ensureBatter(activeNonStrikerId);
    hasBattedIds.add(activeStrikerId);
    hasBattedIds.add(activeNonStrikerId);
    const bowlerStat = ensureBowler(activeBowlerId);

    const ballWasFreeHit: boolean = isFreeHit;
    const breakdown = getBallBreakdown(event, settings);

    // Update totals & extras
    totalRuns += breakdown.totalRuns;
    extras.wides += breakdown.widesAdded;
    extras.noBalls += breakdown.noBallsAdded;
    extras.byes += breakdown.byesAdded;
    extras.legByes += breakdown.legByesAdded;
    extras.total = extras.wides + extras.noBalls + extras.byes + extras.legByes + extras.penalties;

    // Update batsman stats
    if (strikerStat) {
      strikerStat.runs += breakdown.batsmanRuns;
      if (breakdown.isBallFaced) strikerStat.balls += 1;
      if (breakdown.isFour) strikerStat.fours += 1;
      if (breakdown.isSix) strikerStat.sixes += 1;
    }

    // Update bowler stats
    if (bowlerStat) {
      bowlerStat.runs += breakdown.bowlerRuns;
      bowlerStat.wides += breakdown.widesAdded;
      bowlerStat.noBalls += breakdown.noBallsAdded;
      if (breakdown.isLegal) bowlerStat.legalBalls += 1;
      if (breakdown.isDotForBowler) bowlerStat.dots += 1;
      if (breakdown.isFour) bowlerStat.fours += 1;
      if (breakdown.isSix) bowlerStat.sixes += 1;
      if (breakdown.isBowlerWicket) bowlerStat.wickets += 1;
    }

    // Update legal balls & active over
    if (breakdown.isLegal) {
      legalBalls += 1;
      activeOver.legalBalls += 1;
    }
    activeOver.runs += breakdown.totalRuns;
    activeOver.runsChargedToBowler += breakdown.bowlerRuns;
    if (breakdown.isWicket) activeOver.wickets += 1;

    activeOver.balls.push({
      eventId: event.id,
      label: breakdown.label,
      kind: breakdown.displayKind,
      runs: breakdown.totalRuns,
      isWicket: breakdown.isWicket,
      isFreeHit: ballWasFreeHit,
      isLegal: breakdown.isLegal,
    });

    // Update partnership before dismissal check
    if (!event.isNonStrikerRunOutBeforeBall) {
      addPartnershipContribution(
        activeStrikerId,
        breakdown.totalRuns,
        breakdown.batsmanRuns,
        breakdown.isBallFaced
      );
    }

    // Update free hit state
    if (event.isNonStrikerRunOutBeforeBall) {
      isFreeHit = ballWasFreeHit;
    } else if (
      event.dismissal &&
      (event.dismissal.kind === 'timed_out' || event.dismissal.kind === 'retired_out')
    ) {
      isFreeHit = ballWasFreeHit;
    } else if (event.extraType === 'no_ball') {
      isFreeHit = settings.freeHitEnabled;
    } else if (event.extraType === 'wide') {
      // If current ball was free hit, wide carries it over
      isFreeHit = ballWasFreeHit && settings.freeHitEnabled;
    } else {
      // Legal ball consumes free hit
      isFreeHit = false;
    }

    const isEndOfOver = breakdown.isLegal && activeOver.legalBalls === 6;

    // Handle wicket or normal strike rotation
    if (event.dismissal) {
      const d = event.dismissal;
      wickets += 1;
      outOrRetiredOutIds.add(d.outBatsmanId);

      const outStat = ensureBatter(d.outBatsmanId);
      const bowlerName = getPlayerName(bowlingTeam, activeBowlerId);
      const fielderName = d.fielderId ? getPlayerName(bowlingTeam, d.fielderId) : undefined;
      const dismissalText = formatDismissalText({ kind: d.kind, bowlerName, fielderName });

      if (outStat) {
        outStat.status = 'out';
        outStat.dismissalType = d.kind;
        outStat.dismissalText = dismissalText;
        outStat.fielderId = d.fielderId;
        if (breakdown.isBowlerWicket) outStat.bowlerId = activeBowlerId;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        score: totalRuns,
        oversText: formatOvers(legalBalls),
        legalBalls,
        outBatsmanId: d.outBatsmanId,
        outBatsmanName: getPlayerName(battingTeam, d.outBatsmanId),
        dismissalType: d.kind,
        dismissalText,
      });

      const nextBatter = d.nextBatsmanId ?? null;
      const survivingId = d.outBatsmanId === activeStrikerId ? activeNonStrikerId : activeStrikerId;

      if (d.overrideStrikerId || d.overrideNonStrikerId) {
        strikerId = d.overrideStrikerId ?? null;
        nonStrikerId = d.overrideNonStrikerId ?? null;
      } else if (event.isNonStrikerRunOutBeforeBall) {
        strikerId = activeStrikerId;
        nonStrikerId = nextBatter;
      } else if (d.kind === 'caught') {
        // MCC Law: incoming batsman takes strike even if batsmen crossed (unless end of over swaps ends after)
        strikerId = nextBatter;
        nonStrikerId = survivingId;
      } else if (d.kind === 'run_out' || d.kind === 'obstructing_field') {
        const computed = computeRunOutPositions({
          strikerId: activeStrikerId,
          nonStrikerId: activeNonStrikerId,
          outBatsmanId: d.outBatsmanId,
          completedRuns: d.completedRuns ?? breakdown.completedRunsForStrike,
          batsmenCrossed: Boolean(d.batsmenCrossed),
          brokenEnd: d.brokenEnd ?? 'non_striker',
          nextBatsmanId: nextBatter,
          isEndOfOver: false, // apply end of over below uniformly
        });
        strikerId = computed.preOverStrikerId;
        nonStrikerId = computed.preOverNonStrikerId;
      } else if (d.kind === 'timed_out' || d.kind === 'retired_out') {
        if (d.outBatsmanId === activeStrikerId) {
          strikerId = nextBatter;
          nonStrikerId = activeNonStrikerId;
        } else {
          strikerId = activeStrikerId;
          nonStrikerId = nextBatter;
        }
      } else {
        // Bowled, LBW, Stumped, Hit Wicket, Hit Ball Twice: incoming batter replaces striker
        strikerId = nextBatter;
        nonStrikerId = survivingId;
      }

      if (nextBatter) {
        retiredHurtIds.delete(nextBatter);
        hasBattedIds.add(nextBatter);
        const nb = ensureBatter(nextBatter);
        if (nb) {
          nb.status = 'not_out';
          nb.dismissalText = 'not out';
        }
        needsNextBatsmanSlot = null;
      } else if (wickets < maxWickets) {
        if (strikerId === null) needsNextBatsmanSlot = 'striker';
        else if (nonStrikerId === null) needsNextBatsmanSlot = 'non_striker';
      }

      commitPartnership('wicket', wickets);
      startFreshPartnership(strikerId, nonStrikerId);
    } else {
      // No dismissal: swap strike on odd completed runs (penalty runs & boundaries never swap)
      if (breakdown.completedRunsForStrike % 2 === 1) {
        const tmp = strikerId;
        strikerId = nonStrikerId;
        nonStrikerId = tmp;
      }
    }

    // Complete over if 6 legal balls
    if (isEndOfOver) {
      activeOver.isComplete = true;
      activeOver.isMaiden =
        !activeOver.isSplitBowler &&
        activeOver.bowlerIds.length === 1 &&
        activeOver.runsChargedToBowler === 0;

      if (activeOver.isMaiden && bowlerStat) {
        bowlerStat.maidens += 1;
      }

      overs.push(activeOver);
      lastCompletedOverBowlerId = activeBowlerId;

      // End of over: ends ALWAYS change AFTER any swap from the last ball
      const tmp = strikerId;
      strikerId = nonStrikerId;
      nonStrikerId = tmp;
      if (needsNextBatsmanSlot === 'striker') needsNextBatsmanSlot = 'non_striker';
      else if (needsNextBatsmanSlot === 'non_striker') needsNextBatsmanSlot = 'striker';

      // Start fresh over container for next bowler selection
      activeOver = {
        overNumber: overs.length + 1,
        bowlerIds: [],
        runs: 0,
        runsChargedToBowler: 0,
        wickets: 0,
        legalBalls: 0,
        isMaiden: false,
        isComplete: false,
        isSplitBowler: false,
        balls: [],
      };
      needsNextBowler = true;
    }

    finalizeInningsCheck();
  }

  // Include active / unbeaten partnership at the end of innings replay
  if (
    !currentPartnershipCommitted &&
    partnership.batter1Id &&
    partnership.batter2Id &&
    (partnership.runs > 0 || partnership.balls > 0 || legalBalls > 0 || innings.events.length > 0)
  ) {
    commitPartnership(isEnded ? 'unbroken' : 'current');
  }

  // Build complete batting stats list including Did Not Bat
  const battingStats: BattingStats[] = Array.from(battingMap.values())
    .sort((a, b) => a.battingOrder - b.battingOrder)
    .map((b) => ({
      ...b,
      strikeRate: b.balls > 0 ? (b.runs / b.balls) * 100 : 0,
    }));

  const didNotBatIds = battingTeam.players
    .filter((p) => !hasBattedIds.has(p.id))
    .map((p) => p.id);

  // Build bowling stats list
  const bowlingStats: BowlingStats[] = Array.from(bowlingMap.values())
    .filter((b) => b.legalBalls > 0 || b.runs > 0 || b.wides > 0 || b.noBalls > 0 || b.wickets > 0 || b.playerId === currentBowlerId)
    .sort((a, b) => a.bowlingOrder - b.bowlingOrder)
    .map((b) => ({
      ...b,
      oversText: formatOvers(b.legalBalls),
      economy: b.legalBalls > 0 ? (b.runs / b.legalBalls) * 6 : 0,
    }));

  const oversFloat = legalBalls / 6;
  const currentRunRate = legalBalls > 0 ? (totalRuns / legalBalls) * 6 : 0;
  const ballsLeft = Math.max(0, maxBalls - legalBalls);
  const runsNeeded = innings.target !== null ? Math.max(0, innings.target - totalRuns) : null;
  const requiredRunRate =
    innings.target !== null && ballsLeft > 0 && runsNeeded !== null && runsNeeded > 0
      ? (runsNeeded / ballsLeft) * 6
      : innings.target !== null && runsNeeded === 0
      ? 0
      : null;

  // Determine current over balls to display cleanly
  // When just waiting for next bowler right after finishing an over, show the just-completed over balls!
  const displayOver =
    activeOver.balls.length === 0 && needsNextBowler && overs.length > 0
      ? overs[overs.length - 1]
      : activeOver;

  const isAllOut = wickets >= maxWickets;

  return {
    inningsNumber: innings.number,
    battingTeamId: innings.battingTeamId,
    bowlingTeamId: innings.bowlingTeamId,
    totalRuns,
    wickets,
    legalBalls,
    oversText: formatOvers(legalBalls),
    oversFloat,
    maxOvers: innings.maxOvers,
    maxBalls,
    maxWickets,
    target: innings.target,
    runsNeeded,
    ballsLeft,
    currentRunRate,
    requiredRunRate,
    extras,
    strikerId,
    nonStrikerId,
    currentBowlerId: needsNextBowler ? null : currentBowlerId,
    lastCompletedOverBowlerId,
    currentOverBowlerIds: activeOver.bowlerIds,
    isFreeHit,
    needsNextBowler: isEnded ? false : needsNextBowler,
    needsNextBatsmanSlot: isEnded ? null : needsNextBatsmanSlot,
    isEnded,
    endReason,
    isAllOut,
    battingStats,
    bowlingStats,
    didNotBatIds,
    fallOfWickets,
    overs: activeOver.balls.length > 0 ? [...overs, activeOver] : overs,
    currentOverBalls: displayOver.balls,
    currentOverRuns: displayOver.runs,
    currentOverWickets: displayOver.wickets,
    partnership,
    partnerships,
    lastWicket: fallOfWickets.length > 0 ? fallOfWickets[fallOfWickets.length - 1] : null,
    outOrRetiredOutIds,
    retiredHurtIds,
    hasBattedIds,
    eventCount: innings.events.length,
    lastBallEventId,
  };
}

export function getAvailableIncomingBatters(
  state: DerivedInningsState,
  battingTeam: Team
): Player[] {
  const onCrease = new Set<string>();
  if (state.strikerId) onCrease.add(state.strikerId);
  if (state.nonStrikerId) onCrease.add(state.nonStrikerId);

  return battingTeam.players.filter(
    (p) => !state.outOrRetiredOutIds.has(p.id) && !onCrease.has(p.id)
  );
}

export function getEligibleBowlers(
  state: DerivedInningsState,
  bowlingTeam: Team,
  settings: MatchSettings,
  mode: 'new_over' | 'injury_change'
): { player: Player; eligible: boolean; reason?: string; oversText: string; ballsLeft: number }[] {
  const maxBallsPerBowler =
    state.maxOvers === 1 ? 6 : settings.maxOversPerBowler * 6;
  const statsById = new Map(state.bowlingStats.map((b) => [b.playerId, b]));

  const raw = bowlingTeam.players.map((player) => {
    const stat = statsById.get(player.id);
    const legalBalls = stat?.legalBalls ?? 0;
    const ballsLeft = Math.max(0, maxBallsPerBowler - legalBalls);

    let eligible = true;
    let reason: string | undefined;

    if (ballsLeft <= 0) {
      eligible = false;
      reason = 'Max overs reached';
    } else if (mode === 'injury_change' && player.id === state.currentBowlerId) {
      eligible = false;
      reason = 'Currently bowling';
    } else if (mode === 'injury_change' && player.id === state.lastCompletedOverBowlerId) {
      eligible = false;
      reason = 'Bowled previous over';
    } else if (mode === 'new_over' && player.id === state.lastCompletedOverBowlerId) {
      eligible = false;
      reason = 'Bowled last over';
    }

    return {
      player,
      eligible,
      reason,
      oversText: formatOvers(legalBalls),
      ballsLeft,
    };
  });

  // Fallback for tiny teams (e.g. 2-player squads) where nobody else is eligible
  const hasAnyEligible = raw.some((r) => r.eligible);
  if (!hasAnyEligible && settings.allowLastOverBowlerIfNoAlternative) {
    return raw.map((r) => {
      if (mode === 'injury_change' && r.player.id === state.currentBowlerId) return r;
      if (r.ballsLeft <= 0) return r;
      return { ...r, eligible: true, reason: 'Allowed (no alternative)' };
    });
  }

  return raw;
}

export function deriveMatchState(match: Match): {
  inningsStates: DerivedInningsState[];
  activeState: DerivedInningsState | null;
  result: MatchResult;
} {
  const inningsStates = match.innings.map((inn) => {
    const battingTeam = getTeamById(match, inn.battingTeamId);
    const bowlingTeam = getTeamById(match, inn.bowlingTeamId);
    return deriveInningsState(inn, battingTeam, bowlingTeam, match.settings);
  });

  const activeState = inningsStates[match.activeInningsIndex] ?? null;
  const result = deriveMatchResult(match, inningsStates);

  return { inningsStates, activeState, result };
}

export function isUnderlyingMatchTie(
  match: Match,
  inningsStates?: DerivedInningsState[]
): boolean {
  if (match.noResult) return false;
  const { tieDecision: _ignored, ...rawMatch } = match;
  void _ignored;
  return deriveMatchResult(rawMatch, inningsStates).status === 'tied';
}

function applyTieDecision(match: Match, baseSummary: string): MatchResult {
  const td = match.tieDecision;
  if (td && !match.settings.superOverForTies) {
    const cleanReason = td.reason?.trim();
    if (td.outcome === 'winner' && td.winnerTeamId) {
      const validTeam = match.teams.find((t) => t.id === td.winnerTeamId);
      if (validTeam) {
        return {
          status: 'completed',
          winnerTeamId: validTeam.id,
          winType: 'organiser_decision',
          summary: cleanReason
            ? `${validTeam.name} won (organiser decision · ${cleanReason})`
            : `${validTeam.name} won (organiser decision)`,
        };
      }
    }
    if (td.outcome === 'tie') {
      return {
        status: 'tied',
        winnerTeamId: null,
        winType: 'tie',
        summary: cleanReason ? `${baseSummary} (${cleanReason})` : baseSummary,
      };
    }
  }
  return {
    status: 'tied',
    winnerTeamId: null,
    winType: 'tie',
    summary: baseSummary,
  };
}

export function deriveMatchResult(
  match: Match,
  inningsStates?: DerivedInningsState[]
): MatchResult {
  if (match.noResult) {
    return {
      status: 'no_result',
      winnerTeamId: null,
      winType: 'no_result',
      summary: 'No result',
    };
  }

  const states =
    inningsStates ??
    match.innings.map((inn) =>
      deriveInningsState(
        inn,
        getTeamById(match, inn.battingTeamId),
        getTeamById(match, inn.bowlingTeamId),
        match.settings
      )
    );

  // Check if any Super Over pair has completed
  const superOverStates = states.filter((_, idx) => match.innings[idx]?.isSuperOver);
  if (superOverStates.length >= 2) {
    // Evaluate latest completed Super Over pair
    for (let i = superOverStates.length - 1; i >= 1; i -= 2) {
      const so2 = superOverStates[i];
      const so1 = superOverStates[i - 1];
      if (so2.isEnded && so1.isEnded) {
        const t1 = getTeamById(match, so1.battingTeamId);
        const t2 = getTeamById(match, so2.battingTeamId);
        if (so2.totalRuns > so1.totalRuns) {
          return {
            status: 'completed',
            winnerTeamId: t2.id,
            winType: 'super_over',
            summary: `${t2.name} won the Super Over`,
          };
        }
        if (so1.totalRuns > so2.totalRuns) {
          return {
            status: 'completed',
            winnerTeamId: t1.id,
            winType: 'super_over',
            summary: `${t1.name} won the Super Over`,
          };
        }
        return applyTieDecision(match, 'Super Over tied');
      }
    }
  }

  if (states.length < 2) {
    return { status: 'in_progress', winnerTeamId: null, summary: 'In progress' };
  }

  const inn1 = states[0];
  const inn2 = states[1];
  if (!inn2.isEnded) {
    return { status: 'in_progress', winnerTeamId: null, summary: 'In progress' };
  }

  const team1 = getTeamById(match, inn1.battingTeamId);
  const team2 = getTeamById(match, inn2.battingTeamId);

  if (inn2.totalRuns > inn1.totalRuns) {
    const wicketsLeft = Math.max(0, inn2.maxWickets - inn2.wickets);
    const ballsLeft = inn2.ballsLeft;
    const wWord = wicketsLeft === 1 ? 'wicket' : 'wickets';
    const bWord = ballsLeft === 1 ? 'ball' : 'balls';
    return {
      status: 'completed',
      winnerTeamId: team2.id,
      winType: 'wickets',
      margin: wicketsLeft,
      ballsLeft,
      summary: `${team2.name} won by ${wicketsLeft} ${wWord} (${ballsLeft} ${bWord} left)`,
    };
  }

  if (inn1.totalRuns > inn2.totalRuns) {
    const runsMargin = inn1.totalRuns - inn2.totalRuns;
    const rWord = runsMargin === 1 ? 'run' : 'runs';
    return {
      status: 'completed',
      winnerTeamId: team1.id,
      winType: 'runs',
      margin: runsMargin,
      summary: `${team1.name} won by ${runsMargin} ${rWord}`,
    };
  }

  return applyTieDecision(match, 'Match tied');
}

export function createNextSuperOverPair(match: Match): InningsRecord[] {
  const existingRounds = match.innings.filter((i) => i.isSuperOver).length / 2;
  const round = Math.floor(existingRounds) + 1;
  // Per ICC rules, team batting 2nd in the main match bats first in the Super Over
  const mainInn2 = match.innings[1];
  const mainInn1 = match.innings[0];
  const firstBattingId = round % 2 === 1 ? mainInn2.battingTeamId : mainInn1.battingTeamId;
  const secondBattingId = firstBattingId === mainInn1.battingTeamId ? mainInn2.battingTeamId : mainInn1.battingTeamId;
  const baseNumber = match.innings.length;

  return [
    {
      number: baseNumber + 1,
      battingTeamId: firstBattingId,
      bowlingTeamId: secondBattingId,
      openingStrikerId: null,
      openingNonStrikerId: null,
      openingBowlerId: null,
      maxOvers: 1,
      maxWickets: Math.min(2, getTeamById(match, firstBattingId).players.length - 1),
      target: null,
      isSuperOver: true,
      superOverRound: round,
      events: [],
    },
    {
      number: baseNumber + 2,
      battingTeamId: secondBattingId,
      bowlingTeamId: firstBattingId,
      openingStrikerId: null,
      openingNonStrikerId: null,
      openingBowlerId: null,
      maxOvers: 1,
      maxWickets: Math.min(2, getTeamById(match, secondBattingId).players.length - 1),
      target: null,
      isSuperOver: true,
      superOverRound: round,
      events: [],
    },
  ];
}

export function undoLastEvent(innings: InningsRecord): InningsRecord {
  if (innings.events.length === 0) return innings;
  return {
    ...innings,
    events: innings.events.slice(0, -1),
  };
}

export function describeEventForUndo(event: MatchEvent | undefined, settings: MatchSettings): string {
  if (!event) return 'Nothing to undo';
  if (event.kind === 'ball') {
    const b = getBallBreakdown(event, settings);
    return `ball (${b.label})`;
  }
  if (event.kind === 'penalty') return `penalty (+${event.runs})`;
  if (event.kind === 'swap_strike') return 'strike swap';
  if (event.kind === 'retire') return event.retireType === 'hurt' ? 'retired hurt' : 'retired out';
  if (event.kind === 'change_bowler') return 'bowler change';
  if (event.kind === 'new_batsman') return 'new batter';
  if (event.kind === 'set_positions') return 'position change';
  if (event.kind === 'end_innings') return 'end innings';
  return 'last action';
}

export function getShortTeamName(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'TM';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join('');
  }
  return cleaned.slice(0, 3).toUpperCase();
}

export interface BallOutcomeBreakdown {
  zeros: number;
  ones: number;
  twos: number;
  threes: number;
  fours: number;
  sixes: number;
  others: number;
  totalBalls: number;
}

/**
 * Counts scoring outcomes across one or more innings using balls faced
 * (matches batters' 4s/6s tallies on the scorecard, excluding wides and non-balls).
 */
export function calculateBallOutcomes(
  inningsList: InningsRecord[],
  settings: MatchSettings
): BallOutcomeBreakdown {
  const counts: BallOutcomeBreakdown = {
    zeros: 0,
    ones: 0,
    twos: 0,
    threes: 0,
    fours: 0,
    sixes: 0,
    others: 0,
    totalBalls: 0,
  };

  for (const inn of inningsList) {
    for (const ev of inn.events) {
      if (ev.kind !== 'ball') continue;
      const b = getBallBreakdown(ev, settings);
      if (!b.isBallFaced) continue;

      counts.totalBalls += 1;
      if (b.isFour) {
        counts.fours += 1;
      } else if (b.isSix) {
        counts.sixes += 1;
      } else if (b.batsmanRuns === 0) {
        counts.zeros += 1;
      } else if (b.batsmanRuns === 1) {
        counts.ones += 1;
      } else if (b.batsmanRuns === 2) {
        counts.twos += 1;
      } else if (b.batsmanRuns === 3) {
        counts.threes += 1;
      } else {
        counts.others += 1;
      }
    }
  }

  return counts;
}

