export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type NoBallSubType = 'bat' | 'bye' | 'leg_bye';

export type DismissalType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'stumped'
  | 'hit_wicket'
  | 'run_out'
  | 'obstructing_field'
  | 'hit_ball_twice'
  | 'timed_out'
  | 'retired_out';

export const BOWLER_CREDITED_DISMISSALS: ReadonlySet<DismissalType> = new Set([
  'bowled',
  'caught',
  'lbw',
  'stumped',
  'hit_wicket',
]);

export const DISMISSAL_LABELS: Record<DismissalType, string> = {
  bowled: 'Bowled',
  caught: 'Caught',
  lbw: 'LBW',
  stumped: 'Stumped',
  hit_wicket: 'Hit Wicket',
  run_out: 'Run Out',
  obstructing_field: 'Obstructing the Field',
  hit_ball_twice: 'Hit the Ball Twice',
  timed_out: 'Timed Out',
  retired_out: 'Retired Out',
};

export interface Player {
  id: string;
  name: string;
  isCaptain?: boolean;
  isWicketkeeper?: boolean;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  players: Player[];
}

export interface MatchSettings {
  overs: number;
  maxOversPerBowler: number;
  freeHitEnabled: boolean;
  widePenaltyRuns: number;
  noBallPenaltyRuns: number;
  superOverForTies: boolean;
  /** Optional MCC 2026 / local club preference: allow consecutive-over bowler on small sides if no other option */
  allowLastOverBowlerIfNoAlternative?: boolean;
}

export interface TossInfo {
  winnerTeamId: string;
  decision: 'bat' | 'bowl';
}

export interface DismissalPayload {
  kind: DismissalType;
  outBatsmanId: string;
  fielderId?: string;
  completedRuns?: number;
  batsmenCrossed?: boolean;
  brokenEnd?: 'striker' | 'non_striker';
  nextBatsmanId?: string;
  /** Explicit post-ball (pre-over-swap) positions confirmed by scorer */
  overrideStrikerId?: string;
  overrideNonStrikerId?: string;
}

export interface BallEvent {
  kind: 'ball';
  id: string;
  timestamp: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsOffBat: number;
  isBoundary: boolean;
  extraType: ExtraType;
  extraRuns: number;
  noBallSubType?: NoBallSubType;
  dismissal?: DismissalPayload;
  isNonStrikerRunOutBeforeBall?: boolean;
  /** Optional note for unusual balls */
  note?: string;
}

export interface PenaltyEvent {
  kind: 'penalty';
  id: string;
  timestamp: number;
  runs: number;
  note?: string;
}

export interface SwapStrikeEvent {
  kind: 'swap_strike';
  id: string;
  timestamp: number;
}

export interface RetireEvent {
  kind: 'retire';
  id: string;
  timestamp: number;
  outBatsmanId: string;
  retireType: 'hurt' | 'out';
  nextBatsmanId?: string;
}

export interface ChangeBowlerEvent {
  kind: 'change_bowler';
  id: string;
  timestamp: number;
  newBowlerId: string;
  reason: 'injury' | 'over_complete' | 'manual';
}

export interface NewBatsmanEvent {
  kind: 'new_batsman';
  id: string;
  timestamp: number;
  batsmanId: string;
  slot: 'striker' | 'non_striker';
}

export interface SetPositionsEvent {
  kind: 'set_positions';
  id: string;
  timestamp: number;
  strikerId: string;
  nonStrikerId: string;
}

export interface EndInningsEvent {
  kind: 'end_innings';
  id: string;
  timestamp: number;
  reason: 'manual' | 'declared' | 'forfeited';
}

export type MatchEvent =
  | BallEvent
  | PenaltyEvent
  | SwapStrikeEvent
  | RetireEvent
  | ChangeBowlerEvent
  | NewBatsmanEvent
  | SetPositionsEvent
  | EndInningsEvent;

export interface InningsRecord {
  number: number; // 1, 2 (or 3, 4 for Super Over)
  battingTeamId: string;
  bowlingTeamId: string;
  openingStrikerId: string | null;
  openingNonStrikerId: string | null;
  openingBowlerId: string | null;
  maxOvers: number;
  maxWickets: number;
  target: number | null;
  isSuperOver?: boolean;
  superOverRound?: number;
  events: MatchEvent[];
}

export interface MatchTieDecision {
  outcome: 'winner' | 'tie';
  winnerTeamId: string | null;
  reason?: string;
  decidedAt: number;
}

export interface MatchResult {
  status: 'in_progress' | 'completed' | 'tied' | 'no_result';
  winnerTeamId: string | null;
  summary: string;
  winType?: 'runs' | 'wickets' | 'tie' | 'super_over' | 'no_result' | 'organiser_decision';
  margin?: number;
  ballsLeft?: number;
}

export interface Match {
  id: string;
  createdAt: number;
  updatedAt: number;
  venue: string;
  dateISO: string;
  teams: [Team, Team];
  settings: MatchSettings;
  toss: TossInfo;
  innings: InningsRecord[];
  status: 'setup' | 'opening' | 'live' | 'innings_break' | 'completed';
  activeInningsIndex: number;
  tournamentId?: string;
  fixtureId?: string;
  result?: MatchResult;
  noResult?: boolean;
  /** Organiser decision when a match finishes tied with Super Over disabled */
  tieDecision?: MatchTieDecision;
}

export interface BattingStats {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  status: 'not_out' | 'out' | 'retired_hurt' | 'did_not_bat';
  dismissalText: string;
  bowlerId?: string;
  fielderId?: string;
  dismissalType?: DismissalType;
  battingOrder: number;
}

export interface BowlingStats {
  playerId: string;
  name: string;
  legalBalls: number;
  oversText: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  dots: number;
  fours: number;
  sixes: number;
  bowlingOrder: number;
}

export interface OverBallDisplay {
  eventId: string;
  label: string;
  kind: 'dot' | 'run' | 'four' | 'six' | 'wide' | 'no_ball' | 'bye' | 'leg_bye' | 'wicket' | 'penalty';
  runs: number;
  isWicket: boolean;
  isFreeHit: boolean;
  isLegal: boolean;
}

export interface OverSummary {
  overNumber: number; // 1-indexed
  bowlerIds: string[];
  runs: number;
  runsChargedToBowler: number;
  wickets: number;
  legalBalls: number;
  isMaiden: boolean;
  isComplete: boolean;
  isSplitBowler: boolean;
  balls: OverBallDisplay[];
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  oversText: string;
  legalBalls: number;
  outBatsmanId: string;
  outBatsmanName: string;
  dismissalType: DismissalType;
  dismissalText: string;
}

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
  total: number;
}

export interface PartnershipInfo {
  batter1Id: string | null;
  batter2Id: string | null;
  runs: number;
  balls: number;
  batter1Runs: number;
  batter1Balls: number;
  batter2Runs: number;
  batter2Balls: number;
}

export interface PartnershipRecord extends PartnershipInfo {
  index: number;
  wicketNumber?: number;
  endReason: 'wicket' | 'retired_hurt' | 'unbroken' | 'current';
  endScore: number;
  extras: number;
}

export interface DerivedInningsState {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  oversText: string;
  oversFloat: number;
  maxOvers: number;
  maxBalls: number;
  maxWickets: number;
  target: number | null;
  runsNeeded: number | null;
  ballsLeft: number;
  currentRunRate: number;
  requiredRunRate: number | null;
  extras: ExtrasBreakdown;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  lastCompletedOverBowlerId: string | null;
  currentOverBowlerIds: string[];
  isFreeHit: boolean;
  needsNextBowler: boolean;
  needsNextBatsmanSlot: 'striker' | 'non_striker' | null;
  isEnded: boolean;
  endReason: 'overs' | 'all_out' | 'target_reached' | 'manual' | null;
  isAllOut: boolean;
  battingStats: BattingStats[];
  bowlingStats: BowlingStats[];
  didNotBatIds: string[];
  fallOfWickets: FallOfWicket[];
  overs: OverSummary[];
  currentOverBalls: OverBallDisplay[];
  currentOverRuns: number;
  currentOverWickets: number;
  partnership: PartnershipInfo;
  partnerships: PartnershipRecord[];
  lastWicket: FallOfWicket | null;
  outOrRetiredOutIds: Set<string>;
  retiredHurtIds: Set<string>;
  hasBattedIds: Set<string>;
  eventCount: number;
  lastBallEventId: string | null;
}

export type TournamentFormat = 'groups_knockout' | 'knockout';
export type DrawMethod = 'random' | 'seeded' | 'manual';

export interface TournamentPointsSystem {
  win: number;
  tie: number;
  noResult: number;
  loss: number;
}

export interface TournamentGroup {
  id: string;
  label: string; // e.g. "Group A"
  shortCode: string; // e.g. "A"
  teamIds: string[];
}

export interface FixtureManualResult {
  outcome: 'teamA' | 'teamB' | 'tie' | 'no_result';
  summary?: string;
  /** Optional score override for group NRR when organiser edits a result manually */
  teamARuns?: number;
  teamAOvers?: number;
  teamAAllOut?: boolean;
  teamBRuns?: number;
  teamBOvers?: number;
  teamBAllOut?: boolean;
  updatedAt: number;
}

export interface TournamentFixture {
  id: string;
  round: 'group' | 'round_of_16' | 'quarter_final' | 'semi_final' | 'third_place' | 'final';
  label: string;
  roundNumber?: number; // 1-indexed round within group or knockout bracket
  roundLabel?: string; // e.g. "Round 1", "Quarter-Finals"
  bracketIndex?: number; // position within knockout round column
  groupId?: string;
  teamAId: string | null;
  teamBId: string | null;
  placeholderA?: string; // e.g. "Winner Group A"
  placeholderB?: string; // e.g. "Runner-up Group B"
  matchId: string | null;
  completed: boolean;
  winnerTeamId?: string | null;
  loserTeamId?: string | null;
  isBye?: boolean;
  byeTeamId?: string | null;
  /** Next fixture slot that the winner advances into */
  nextFixtureId?: string | null;
  nextSlot?: 'A' | 'B';
  /** Optional next fixture slot that the loser drops into (for 3rd-place match) */
  loserNextFixtureId?: string | null;
  loserNextSlot?: 'A' | 'B';
  /** Editable schedule metadata */
  dateISO?: string;
  time?: string;
  venue?: string;
  /** Organiser override for fixture result */
  manualResult?: FixtureManualResult;
  /** Organiser decision for tied/no-result knockout matches */
  decisionWinnerTeamId?: string | null;
  decisionReason?: string;
  /** Flagged when an earlier result edit changed teams entering an already-played knockout match */
  affectedByEdit?: boolean;
  affectedReason?: string;
}

export interface Tournament {
  id: string;
  name: string;
  createdAt: number;
  venue: string;
  settings: MatchSettings;
  doubleRoundRobin: boolean;
  teams: Team[];
  fixtures: TournamentFixture[];
  /** Optional new fields (legacy tournaments default to Format A single table) */
  format?: TournamentFormat;
  drawMethod?: DrawMethod;
  groups?: TournamentGroup[];
  qualifiersPerGroup?: number;
  includeThirdPlace?: boolean;
  pointsSystem?: TournamentPointsSystem;
  /** Seed ordering of team IDs (index 0 = seed 1) */
  seedOrder?: string[];
  /** Organiser manual tie-breaker ordering per groupId (or 'default' for legacy) */
  manualTiebreakOrder?: Record<string, string[]>;
}

export interface PointsTableRow {
  teamId: string;
  teamName: string;
  shortName: string;
  groupId?: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  runsFor: number;
  oversFor: number;
  runsAgainst: number;
  oversAgainst: number;
  nrr: number;
  /** True when row shares identical points, NRR, and head-to-head with an adjacent team */
  isTiedOnCriteria?: boolean;
}

export interface LeaderboardBatter {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  innings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  highestScore: number;
  highestNotOut: boolean;
  dismissals: number;
  average: number | null;
  strikeRate: number;
}

export interface LeaderboardBowler {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  innings: number;
  legalBalls: number;
  oversText: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  bestWickets: number;
  bestRuns: number;
}
