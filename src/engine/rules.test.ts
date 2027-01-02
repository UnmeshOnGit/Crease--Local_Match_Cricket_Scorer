import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRunOutPositions,
  deriveInningsState,
  deriveMatchResult,
  getAllowedDismissals,
  isUnderlyingMatchTie,
  undoLastEvent,
} from './rules';
import { calculatePointsTable } from './tournament';
import { BallEvent, InningsRecord, Match, MatchSettings, Team, Tournament } from './types';

const defaultSettings: MatchSettings = {
  overs: 5,
  maxOversPerBowler: 1,
  freeHitEnabled: true,
  widePenaltyRuns: 1,
  noBallPenaltyRuns: 1,
  superOverForTies: true,
};

function makeTeam(id: string, name: string, count = 6): Team {
  return {
    id,
    name,
    shortName: name.slice(0, 3).toUpperCase(),
    players: Array.from({ length: count }, (_, i) => ({
      id: `${id}_p${i + 1}`,
      name: `${name} P${i + 1}`,
      isCaptain: i === 0,
      isWicketkeeper: i === 1,
    })),
  };
}

function makeInnings(batting: Team, bowling: Team, overrides?: Partial<InningsRecord>): InningsRecord {
  return {
    number: 1,
    battingTeamId: batting.id,
    bowlingTeamId: bowling.id,
    openingStrikerId: batting.players[0].id,
    openingNonStrikerId: batting.players[1].id,
    openingBowlerId: bowling.players[0].id,
    maxOvers: defaultSettings.overs,
    maxWickets: batting.players.length - 1,
    target: null,
    events: [],
    ...overrides,
  };
}

function ball(
  id: string,
  strikerId: string,
  nonStrikerId: string,
  bowlerId: string,
  partial: Partial<BallEvent> = {}
): BallEvent {
  return {
    kind: 'ball',
    id,
    timestamp: Date.now(),
    strikerId,
    nonStrikerId,
    bowlerId,
    runsOffBat: 0,
    isBoundary: false,
    extraType: 'none',
    extraRuns: 0,
    ...partial,
  };
}

// TEST 1: 1 run off ball 6: the same batsman keeps strike for the next over.
test('1. 1 run off ball 6: the same batsman keeps strike for the next over', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b2', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b3', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b4', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b5', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b6', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 1 }),
    ],
  });

  const state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.totalRuns, 1);
  assert.equal(state.oversText, '1.0');
  assert.equal(state.needsNextBowler, true);
  // Ball 6 odd run swaps p1<->p2, then end-of-over swaps back -> p1 keeps strike!
  assert.equal(state.strikerId, 't1_p1');
  assert.equal(state.nonStrikerId, 't1_p2');
});

// TEST 2: Wide plus 1 run: total +2, strike swaps, ball not counted.
test('2. Wide plus 1 run: total +2, strike swaps, ball not counted', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', {
        extraType: 'wide',
        extraRuns: 1,
        isBoundary: false,
      }),
    ],
  });

  const state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.totalRuns, 2);
  assert.equal(state.extras.wides, 2);
  assert.equal(state.legalBalls, 0);
  assert.equal(state.oversText, '0.0');
  assert.equal(state.strikerId, 't1_p2');
  assert.equal(state.nonStrikerId, 't1_p1');
  const p1 = state.battingStats.find((b) => b.playerId === 't1_p1')!;
  assert.equal(p1.balls, 0, 'Wide must not count as a ball faced');
  const bw1 = state.bowlingStats.find((b) => b.playerId === 't2_p1')!;
  assert.equal(bw1.runs, 2);
  assert.equal(bw1.wides, 2);
  assert.equal(bw1.legalBalls, 0);
});

// TEST 3: No ball hit for 4: total +5, batsman +4, bowler charged 5, next ball is a free hit.
test('3. No ball hit for 4: total +5, batsman +4, bowler charged 5, next ball is a free hit', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', {
        extraType: 'no_ball',
        noBallSubType: 'bat',
        runsOffBat: 4,
        isBoundary: true,
      }),
    ],
  });

  const state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.totalRuns, 5);
  assert.equal(state.extras.noBalls, 1);
  assert.equal(state.legalBalls, 0);
  assert.equal(state.isFreeHit, true);
  // Boundary must NOT swap strike
  assert.equal(state.strikerId, 't1_p1');
  const p1 = state.battingStats.find((b) => b.playerId === 't1_p1')!;
  assert.equal(p1.runs, 4);
  assert.equal(p1.fours, 1);
  assert.equal(p1.balls, 1, 'No ball counts as a ball faced');
  const bw1 = state.bowlingStats.find((b) => b.playerId === 't2_p1')!;
  assert.equal(bw1.runs, 5);
  assert.equal(bw1.noBalls, 1);
  assert.equal(bw1.legalBalls, 0);
});

// TEST 4: Caught after crossing mid-over: new batsman is on strike.
test('4. Caught after crossing mid-over: new batsman is on strike', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', {
        dismissal: {
          kind: 'caught',
          outBatsmanId: 't1_p1',
          fielderId: 't2_p3',
          batsmenCrossed: true,
          nextBatsmanId: 't1_p3',
        },
      }),
    ],
  });

  const state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.wickets, 1);
  assert.equal(state.strikerId, 't1_p3', 'Incoming batsman takes strike even if crossed mid-over');
  assert.equal(state.nonStrikerId, 't1_p2');
  const bw1 = state.bowlingStats.find((b) => b.playerId === 't2_p1')!;
  assert.equal(bw1.wickets, 1);
});

// TEST 5: Run out on the second run: 1 run scored, positions match the scorer's answers.
test('5. Run out on the second run: 1 run scored, positions match the scorer answers', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');

  // Striker p1 hit ball, completed 1 run (so p1 now at non-striker's end, p2 at striker's end).
  // Attempting 2nd run: p1 run out at striker's end (vacated end = striker).
  const expectedPositions = computeRunOutPositions({
    strikerId: 't1_p1',
    nonStrikerId: 't1_p2',
    outBatsmanId: 't1_p1',
    completedRuns: 1,
    batsmenCrossed: false,
    brokenEnd: 'striker',
    nextBatsmanId: 't1_p3',
    isEndOfOver: false,
  });
  assert.equal(expectedPositions.postOverStrikerId, 't1_p3');
  assert.equal(expectedPositions.postOverNonStrikerId, 't1_p2');

  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', {
        runsOffBat: 1,
        dismissal: {
          kind: 'run_out',
          outBatsmanId: 't1_p1',
          fielderId: 't2_p4',
          completedRuns: 1,
          batsmenCrossed: false,
          brokenEnd: 'striker',
          nextBatsmanId: 't1_p3',
        },
      }),
    ],
  });

  const state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.totalRuns, 1);
  assert.equal(state.wickets, 1);
  assert.equal(state.strikerId, 't1_p3');
  assert.equal(state.nonStrikerId, 't1_p2');
  const bw1 = state.bowlingStats.find((b) => b.playerId === 't2_p1')!;
  assert.equal(bw1.wickets, 0, 'Run out must not credit bowler');
});

// TEST 6: Undo after the last ball of an over restores bowler, strike and statistics.
test('6. Undo after the last ball of an over restores bowler, strike and statistics', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b2', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b3', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b4', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
      ball('b5', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
    ],
  });

  const beforeState = deriveInningsState(inn, bat, bowl, defaultSettings);
  const afterBall6Inn: InningsRecord = {
    ...inn,
    events: [
      ...inn.events,
      ball('b6', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 0 }),
    ],
  };
  const afterBall6State = deriveInningsState(afterBall6Inn, bat, bowl, defaultSettings);
  assert.equal(afterBall6State.oversText, '1.0');
  assert.equal(afterBall6State.needsNextBowler, true);
  assert.equal(afterBall6State.strikerId, 't1_p2');
  assert.equal(afterBall6State.bowlingStats[0].maidens, 1);

  const undoneInn = undoLastEvent(afterBall6Inn);
  const undoneState = deriveInningsState(undoneInn, bat, bowl, defaultSettings);
  assert.equal(undoneState.oversText, beforeState.oversText);
  assert.equal(undoneState.legalBalls, 5);
  assert.equal(undoneState.needsNextBowler, false);
  assert.equal(undoneState.currentBowlerId, 't2_p1');
  assert.equal(undoneState.strikerId, 't1_p1');
  assert.equal(undoneState.nonStrikerId, 't1_p2');
  assert.equal(undoneState.bowlingStats[0].maidens, 0);
  assert.equal(undoneState.bowlingStats[0].legalBalls, 5);
});

// Additional edge-case tests
test('Free hit carries over on wide and no ball, consumed by legal delivery', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', { extraType: 'no_ball' }),
      ball('b2', 't1_p1', 't1_p2', 't2_p1', { extraType: 'wide' }),
    ],
  });
  let state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.isFreeHit, true, 'Wide on free hit must carry over free hit');

  state = deriveInningsState(
    { ...inn, events: [...inn.events, ball('b3', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 2 })] },
    bat,
    bowl,
    defaultSettings
  );
  assert.equal(state.isFreeHit, false, 'Legal ball consumes free hit');
});

test('Byes off a no ball are not charged to bowler', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', {
        extraType: 'no_ball',
        noBallSubType: 'bye',
        extraRuns: 2,
      }),
    ],
  });
  const state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.totalRuns, 3);
  assert.equal(state.extras.noBalls, 1);
  assert.equal(state.extras.byes, 2);
  assert.equal(state.bowlingStats[0].runs, 1, 'Only no-ball penalty charged to bowler');
});

test('Allowed dismissals restrict invalid modes on no ball, free hit, and wide', () => {
  assert.deepEqual(getAllowedDismissals('no_ball', false), [
    'run_out',
    'obstructing_field',
    'hit_ball_twice',
  ]);
  assert.deepEqual(getAllowedDismissals('none', true), [
    'run_out',
    'obstructing_field',
    'hit_ball_twice',
  ]);
  assert.deepEqual(getAllowedDismissals('wide', false), [
    'run_out',
    'stumped',
    'hit_wicket',
    'obstructing_field',
  ]);
  assert.deepEqual(getAllowedDismissals('wide', true), ['run_out', 'obstructing_field']);
});

test('Split-bowler injury over awards no maiden to either bowler', () => {
  const bat = makeTeam('t1', 'Alpha');
  const bowl = makeTeam('t2', 'Beta');
  const inn = makeInnings(bat, bowl, {
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1'),
      ball('b2', 't1_p1', 't1_p2', 't2_p1'),
      { kind: 'change_bowler', id: 'cb', timestamp: 1, newBowlerId: 't2_p2', reason: 'injury' },
      ball('b3', 't1_p1', 't1_p2', 't2_p2'),
      ball('b4', 't1_p1', 't1_p2', 't2_p2'),
      ball('b5', 't1_p1', 't1_p2', 't2_p2'),
      ball('b6', 't1_p1', 't1_p2', 't2_p2'),
    ],
  });
  const state = deriveInningsState(inn, bat, bowl, defaultSettings);
  assert.equal(state.oversText, '1.0');
  assert.equal(state.overs[0].isMaiden, false);
  assert.equal(state.bowlingStats[0].maidens, 0);
  assert.equal(state.bowlingStats[1].maidens, 0);
});

test('Tournament NRR counts an all-out team as having faced full overs', () => {
  const t1 = makeTeam('t1', 'Alpha', 3); // all out at 2 wickets
  const t2 = makeTeam('t2', 'Beta', 3);
  const settings: MatchSettings = { ...defaultSettings, overs: 2, maxOversPerBowler: 1 };
  const match: Match = {
    id: 'm1',
    createdAt: 1,
    updatedAt: 1,
    venue: 'Main Oval',
    dateISO: '2026-12-24',
    teams: [t1, t2],
    settings,
    toss: { winnerTeamId: t1.id, decision: 'bat' },
    status: 'completed',
    activeInningsIndex: 1,
    tournamentId: 'tour1',
    innings: [
      makeInnings(t1, t2, {
        maxOvers: 2,
        events: [
          ball('b1', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 6, isBoundary: true }),
          ball('b2', 't1_p1', 't1_p2', 't2_p1', {
            dismissal: { kind: 'bowled', outBatsmanId: 't1_p1', nextBatsmanId: 't1_p3' },
          }),
          ball('b3', 't1_p3', 't1_p2', 't2_p1', {
            dismissal: { kind: 'bowled', outBatsmanId: 't1_p3' },
          }),
        ],
      }),
      makeInnings(t2, t1, {
        number: 2,
        maxOvers: 2,
        target: 7,
        events: [
          ball('c1', 't2_p1', 't2_p2', 't1_p1', { runsOffBat: 4, isBoundary: true }),
          ball('c2', 't2_p1', 't2_p2', 't1_p1', { runsOffBat: 4, isBoundary: true }),
        ],
      }),
    ],
  };

  const res = deriveMatchResult(match);
  assert.equal(res.summary, 'Beta won by 2 wickets (10 balls left)');

  const tournament: Tournament = {
    id: 'tour1',
    name: 'Cup',
    createdAt: 1,
    venue: 'Main Oval',
    settings,
    doubleRoundRobin: false,
    teams: [t1, t2],
    fixtures: [
      { id: 'f1', round: 'group', label: 'M1', teamAId: t1.id, teamBId: t2.id, matchId: 'm1', completed: true },
    ],
  };
  const table = calculatePointsTable(tournament, [match]);
  const beta = table.find((r) => r.teamId === t2.id)!;
  const alpha = table.find((r) => r.teamId === t1.id)!;
  // Alpha was bowled out for 6 in 0.3 overs -> counts as 2 full overs (run rate = 3.0)
  assert.equal(alpha.oversFor, 2);
  assert.equal(beta.oversAgainst, 2);
  assert.equal(beta.oversFor, 2 / 6);
  // Beta NRR = (8 / (2/6)) - (6 / 2) = 24 - 3 = +21.000
  assert.ok(Math.abs(beta.nrr - 21) < 1e-6);
  assert.ok(Math.abs(alpha.nrr + 21) < 1e-6);
});

test('deriveInningsState records all partnerships with individual runs, balls, extras, and end reasons', () => {
  const t1 = makeTeam('t1', 'Alpha', 4);
  const t2 = makeTeam('t2', 'Beta', 4);
  const innings = makeInnings(t1, t2, {
    maxOvers: 2,
    events: [
      ball('b1', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 4, isBoundary: true }),
      ball('b2', 't1_p1', 't1_p2', 't2_p1', { extraType: 'wide', extraRuns: 0 }), // +1 wide extra
      ball('b3', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 1 }), // swap strike -> p2 faces
      ball('b4', 't1_p2', 't1_p1', 't2_p1', { runsOffBat: 2 }),
      ball('b5', 't1_p2', 't1_p1', 't2_p1', {
        dismissal: { kind: 'bowled', outBatsmanId: 't1_p2', nextBatsmanId: 't1_p3' },
      }),
      // p3 and p1 bat unbroken until retired hurt
      ball('b6', 't1_p3', 't1_p1', 't2_p1', { runsOffBat: 6, isBoundary: true }),
      {
        kind: 'retire',
        id: 'r1',
        timestamp: 2,
        outBatsmanId: 't1_p3',
        retireType: 'hurt',
        nextBatsmanId: 't1_p4',
      },
      // End of over swap happens after b6 (t1_p1 is striker, t1_p4 non-striker)
      { kind: 'change_bowler', id: 'cb1', timestamp: 3, newBowlerId: 't2_p2', reason: 'over_complete' },
      ball('b7', 't1_p1', 't1_p4', 't2_p2', { runsOffBat: 3 }),
      ball('b8', 't1_p4', 't1_p1', 't2_p2', { runsOffBat: 4, isBoundary: true }),
      { kind: 'end_innings', id: 'e1', timestamp: 4, reason: 'manual' },
    ],
  });

  const state = deriveInningsState(innings, t1, t2, { ...defaultSettings, overs: 2, maxOversPerBowler: 1 });
  assert.equal(state.partnerships.length, 3);

  const p1 = state.partnerships[0];
  assert.equal(p1.batter1Id, 't1_p1');
  assert.equal(p1.batter2Id, 't1_p2');
  assert.equal(p1.batter1Runs, 5);
  assert.equal(p1.batter1Balls, 2);
  assert.equal(p1.batter2Runs, 2);
  assert.equal(p1.batter2Balls, 2);
  assert.equal(p1.extras, 1);
  assert.equal(p1.runs, 8);
  assert.equal(p1.balls, 4);
  assert.equal(p1.endReason, 'wicket');
  assert.equal(p1.wicketNumber, 1);

  const p2 = state.partnerships[1];
  assert.equal(p2.endReason, 'retired_hurt');
  assert.equal(p2.runs, 6);
  assert.equal(p2.balls, 1);

  const p3 = state.partnerships[2];
  assert.equal(p3.endReason, 'unbroken');
  assert.equal(p3.runs, 7);
  assert.equal(p3.balls, 2);
});

test('Organiser tie decision applies only when Super Over is disabled and match is tied', () => {
  const t1 = makeTeam('t1', 'Alpha', 4);
  const t2 = makeTeam('t2', 'Beta', 4);
  const settings: MatchSettings = { ...defaultSettings, overs: 1, superOverForTies: false };

  const inn1 = makeInnings(t1, t2, {
    number: 1,
    maxOvers: 1,
    events: [
      ball('a1', 't1_p1', 't1_p2', 't2_p1', { runsOffBat: 6, isBoundary: true }),
      { kind: 'end_innings', id: 'ae', timestamp: 2, reason: 'manual' },
    ],
  });
  const inn2 = makeInnings(t2, t1, {
    number: 2,
    maxOvers: 1,
    target: 7,
    events: [
      ball('b1', 't2_p1', 't2_p2', 't1_p1', { runsOffBat: 6, isBoundary: true }),
      { kind: 'end_innings', id: 'be', timestamp: 4, reason: 'manual' },
    ],
  });

  const baseMatch: Match = {
    id: 'm_tie',
    createdAt: 1,
    updatedAt: 2,
    venue: 'Main Ground',
    dateISO: '2027-01-02',
    teams: [t1, t2],
    settings,
    toss: { winnerTeamId: t1.id, decision: 'bat' },
    innings: [inn1, inn2],
    status: 'live',
    activeInningsIndex: 1,
  };

  assert.equal(isUnderlyingMatchTie(baseMatch), true);
  assert.equal(deriveMatchResult(baseMatch).status, 'tied');

  const winnerMatch: Match = {
    ...baseMatch,
    tieDecision: { outcome: 'winner', winnerTeamId: t2.id, reason: 'Coin toss', decidedAt: 10 },
  };
  const winRes = deriveMatchResult(winnerMatch);
  assert.equal(winRes.status, 'completed');
  assert.equal(winRes.winnerTeamId, t2.id);
  assert.equal(winRes.winType, 'organiser_decision');
  assert.match(winRes.summary, /Beta won.*Coin toss/);
  assert.equal(isUnderlyingMatchTie(winnerMatch), true);

  const keptTieMatch: Match = {
    ...baseMatch,
    tieDecision: { outcome: 'tie', winnerTeamId: null, decidedAt: 11 },
  };
  const tieRes = deriveMatchResult(keptTieMatch);
  assert.equal(tieRes.status, 'tied');
  assert.equal(tieRes.winnerTeamId, null);
  assert.equal(tieRes.winType, 'tie');

  const superOverOnMatch: Match = {
    ...winnerMatch,
    settings: { ...settings, superOverForTies: true },
  };
  assert.equal(deriveMatchResult(superOverOnMatch).status, 'tied');
  assert.equal(deriveMatchResult(superOverOnMatch).winnerTeamId, null);
});
