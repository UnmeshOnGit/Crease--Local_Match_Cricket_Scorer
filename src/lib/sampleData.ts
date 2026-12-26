import { BallEvent, ChangeBowlerEvent, Match, MatchEvent, Team, Tournament } from '../engine/types';

function makeTeam(id: string, name: string, shortName: string, names: string[]): Team {
  return {
    id,
    name,
    shortName,
    players: names.map((pName, i) => ({
      id: `${id}_p${i + 1}`,
      name: pName,
      isCaptain: i === 0,
      isWicketkeeper: i === 1,
    })),
  };
}

function ball(
  id: string,
  strikerId: string,
  nonStrikerId: string,
  bowlerId: string,
  runsOffBat: number,
  extraType: BallEvent['extraType'] = 'none',
  extraRuns = 0,
  isBoundary = false,
  dismissal?: BallEvent['dismissal']
): BallEvent {
  return {
    kind: 'ball',
    id,
    timestamp: Date.now() - 1000 * 60 * 30,
    strikerId,
    nonStrikerId,
    bowlerId,
    runsOffBat,
    isBoundary,
    extraType,
    extraRuns,
    dismissal,
  };
}

function nextBowler(id: string, newBowlerId: string): ChangeBowlerEvent {
  return {
    kind: 'change_bowler',
    id,
    timestamp: Date.now() - 1000 * 60 * 25,
    newBowlerId,
    reason: 'over_complete',
  };
}

export function createSampleMatch(): Match {
  const harbor = makeTeam('sample_harbor', 'Harbor CC', 'HCC', [
    'Arjun Nair',
    'Samir Patel',
    'Rohan Desai',
    'Kabir Gill',
    'David Brooks',
    'Nikhil Rao',
    'Tom Clarke',
    'Zain Ali',
    'Harsh Verma',
    'Ben Foster',
    'Karan Mehta',
  ]);
  const ridge = makeTeam('sample_ridge', 'Ridgeview XI', 'RGV', [
    'Liam Scott',
    'Dev Sharma',
    'Owen Hayes',
    'Imran Khan',
    'Marcus Cole',
    'Priya Singh',
    'Lucas Reed',
    'Adil Shah',
    'Ethan Ward',
    'Varun Iyer',
    'Jack Price',
  ]);

  const inn1Events: MatchEvent[] = [
    // Over 1 (RGV batting, HCC bowling)
    ball('s1_1', 'sample_ridge_p1', 'sample_ridge_p2', 'sample_harbor_p11', 4, 'none', 0, true),
    ball('s1_2', 'sample_ridge_p1', 'sample_ridge_p2', 'sample_harbor_p11', 1),
    ball('s1_3', 'sample_ridge_p2', 'sample_ridge_p1', 'sample_harbor_p11', 0),
    ball('s1_4', 'sample_ridge_p2', 'sample_ridge_p1', 'sample_harbor_p11', 6, 'none', 0, true),
    ball('s1_5', 'sample_ridge_p2', 'sample_ridge_p1', 'sample_harbor_p11', 0, 'wide', 1),
    ball('s1_6', 'sample_ridge_p2', 'sample_ridge_p1', 'sample_harbor_p11', 2),
    ball('s1_7', 'sample_ridge_p2', 'sample_ridge_p1', 'sample_harbor_p11', 0, 'none', 0, false, {
      kind: 'caught',
      outBatsmanId: 'sample_ridge_p2',
      fielderId: 'sample_harbor_p3',
      nextBatsmanId: 'sample_ridge_p3',
    }),
    nextBowler('s1_cb1', 'sample_harbor_p10'),
    // Over 2
    ball('s1_8', 'sample_ridge_p1', 'sample_ridge_p3', 'sample_harbor_p10', 1),
    ball('s1_9', 'sample_ridge_p3', 'sample_ridge_p1', 'sample_harbor_p10', 4, 'none', 0, true),
    ball('s1_10', 'sample_ridge_p3', 'sample_ridge_p1', 'sample_harbor_p10', 0),
    ball('s1_11', 'sample_ridge_p3', 'sample_ridge_p1', 'sample_harbor_p10', 2),
    ball('s1_12', 'sample_ridge_p3', 'sample_ridge_p1', 'sample_harbor_p10', 1),
    ball('s1_13', 'sample_ridge_p1', 'sample_ridge_p3', 'sample_harbor_p10', 4, 'none', 0, true),
    nextBowler('s1_cb2', 'sample_harbor_p9'),
    // Over 3
    ball('s1_14', 'sample_ridge_p3', 'sample_ridge_p1', 'sample_harbor_p9', 6, 'none', 0, true),
    ball('s1_15', 'sample_ridge_p3', 'sample_ridge_p1', 'sample_harbor_p9', 1),
    ball('s1_16', 'sample_ridge_p1', 'sample_ridge_p3', 'sample_harbor_p9', 4, 'none', 0, true),
    ball('s1_17', 'sample_ridge_p1', 'sample_ridge_p3', 'sample_harbor_p9', 0),
    ball('s1_18', 'sample_ridge_p1', 'sample_ridge_p3', 'sample_harbor_p9', 0, 'none', 0, false, {
      kind: 'bowled',
      outBatsmanId: 'sample_ridge_p1',
      nextBatsmanId: 'sample_ridge_p4',
    }),
    ball('s1_19', 'sample_ridge_p4', 'sample_ridge_p3', 'sample_harbor_p9', 2),
    nextBowler('s1_cb3', 'sample_harbor_p8'),
    // Over 4
    ball('s1_20', 'sample_ridge_p3', 'sample_ridge_p4', 'sample_harbor_p8', 4, 'none', 0, true),
    ball('s1_21', 'sample_ridge_p3', 'sample_ridge_p4', 'sample_harbor_p8', 0, 'no_ball', 1),
    ball('s1_22', 'sample_ridge_p3', 'sample_ridge_p4', 'sample_harbor_p8', 6, 'none', 0, true),
    ball('s1_23', 'sample_ridge_p3', 'sample_ridge_p4', 'sample_harbor_p8', 1),
    ball('s1_24', 'sample_ridge_p4', 'sample_ridge_p3', 'sample_harbor_p8', 2),
    ball('s1_25', 'sample_ridge_p4', 'sample_ridge_p3', 'sample_harbor_p8', 1),
    ball('s1_26', 'sample_ridge_p3', 'sample_ridge_p4', 'sample_harbor_p8', 0),
    nextBowler('s1_cb4', 'sample_harbor_p11'),
    // Over 5
    ball('s1_27', 'sample_ridge_p4', 'sample_ridge_p3', 'sample_harbor_p11', 4, 'none', 0, true),
    ball('s1_28', 'sample_ridge_p4', 'sample_ridge_p3', 'sample_harbor_p11', 0, 'leg_bye', 1),
    ball('s1_29', 'sample_ridge_p3', 'sample_ridge_p4', 'sample_harbor_p11', 1),
    ball('s1_30', 'sample_ridge_p4', 'sample_ridge_p3', 'sample_harbor_p11', 2),
    ball('s1_31', 'sample_ridge_p4', 'sample_ridge_p3', 'sample_harbor_p11', 0, 'none', 0, false, {
      kind: 'lbw',
      outBatsmanId: 'sample_ridge_p4',
      nextBatsmanId: 'sample_ridge_p5',
    }),
    ball('s1_32', 'sample_ridge_p5', 'sample_ridge_p3', 'sample_harbor_p11', 1),
  ];

  // Inn 1 total: 4+1+0+6+1+2+0 + 1+4+0+2+1+4 + 6+1+4+0+0+2 + 4+1+6+1+2+1+0 + 4+1+1+2+0+1 = 63/3 (5.0 ov)
  const inn2Events: MatchEvent[] = [
    // Over 1 (HCC chasing 64)
    ball('s2_1', 'sample_harbor_p1', 'sample_harbor_p2', 'sample_ridge_p11', 4, 'none', 0, true),
    ball('s2_2', 'sample_harbor_p1', 'sample_harbor_p2', 'sample_ridge_p11', 0),
    ball('s2_3', 'sample_harbor_p1', 'sample_harbor_p2', 'sample_ridge_p11', 2),
    ball('s2_4', 'sample_harbor_p1', 'sample_harbor_p2', 'sample_ridge_p11', 1),
    ball('s2_5', 'sample_harbor_p2', 'sample_harbor_p1', 'sample_ridge_p11', 6, 'none', 0, true),
    ball('s2_6', 'sample_harbor_p2', 'sample_harbor_p1', 'sample_ridge_p11', 1),
    nextBowler('s2_cb1', 'sample_ridge_p10'),
    // Over 2
    ball('s2_7', 'sample_harbor_p2', 'sample_harbor_p1', 'sample_ridge_p10', 4, 'none', 0, true),
    ball('s2_8', 'sample_harbor_p2', 'sample_harbor_p1', 'sample_ridge_p10', 0, 'none', 0, false, {
      kind: 'caught',
      outBatsmanId: 'sample_harbor_p2',
      fielderId: 'sample_ridge_p4',
      nextBatsmanId: 'sample_harbor_p3',
    }),
    ball('s2_9', 'sample_harbor_p3', 'sample_harbor_p1', 'sample_ridge_p10', 1),
    ball('s2_10', 'sample_harbor_p1', 'sample_harbor_p3', 'sample_ridge_p10', 4, 'none', 0, true),
    ball('s2_11', 'sample_harbor_p1', 'sample_harbor_p3', 'sample_ridge_p10', 0, 'wide', 1),
    ball('s2_12', 'sample_harbor_p1', 'sample_harbor_p3', 'sample_ridge_p10', 2),
    ball('s2_13', 'sample_harbor_p1', 'sample_harbor_p3', 'sample_ridge_p10', 1),
    nextBowler('s2_cb2', 'sample_ridge_p9'),
    // Over 3 in progress
    ball('s2_14', 'sample_harbor_p1', 'sample_harbor_p3', 'sample_ridge_p9', 6, 'none', 0, true),
    ball('s2_15', 'sample_harbor_p1', 'sample_harbor_p3', 'sample_ridge_p9', 1),
    ball('s2_16', 'sample_harbor_p3', 'sample_harbor_p1', 'sample_ridge_p9', 0, 'no_ball', 1),
  ];

  const now = Date.now();
  return {
    id: 'sample_match_guest_1',
    createdAt: now - 3600 * 1000,
    updatedAt: now,
    venue: 'Green Park Ground',
    dateISO: new Date(now).toISOString().slice(0, 10),
    teams: [harbor, ridge],
    settings: {
      overs: 5,
      maxOversPerBowler: 2,
      freeHitEnabled: true,
      widePenaltyRuns: 1,
      noBallPenaltyRuns: 1,
      superOverForTies: true,
    },
    toss: {
      winnerTeamId: ridge.id,
      decision: 'bat',
    },
    status: 'live',
    activeInningsIndex: 1,
    innings: [
      {
        number: 1,
        battingTeamId: ridge.id,
        bowlingTeamId: harbor.id,
        openingStrikerId: 'sample_ridge_p1',
        openingNonStrikerId: 'sample_ridge_p2',
        openingBowlerId: 'sample_harbor_p11',
        maxOvers: 5,
        maxWickets: 10,
        target: null,
        events: inn1Events,
      },
      {
        number: 2,
        battingTeamId: harbor.id,
        bowlingTeamId: ridge.id,
        openingStrikerId: 'sample_harbor_p1',
        openingNonStrikerId: 'sample_harbor_p2',
        openingBowlerId: 'sample_ridge_p11',
        maxOvers: 5,
        maxWickets: 10,
        target: 65,
        events: inn2Events,
      },
    ],
  };
}

export function createSampleTournamentShowcase(): { tournament: Tournament; matches: Match[] } {
  const t1 = makeTeam('st_hcc', 'Harbor CC', 'HCC', ['Arjun Nair', 'Samir Patel', 'Rohan Desai', 'Kabir Gill']);
  const t2 = makeTeam('st_rgv', 'Ridgeview XI', 'RGV', ['Liam Scott', 'Dev Sharma', 'Owen Hayes', 'Imran Khan']);
  const t3 = makeTeam('st_oak', 'Oakwood Rovers', 'OAK', ['Noah Reid', 'Ravi Verma', 'Leo Grant', 'Omar Ali']);
  const t4 = makeTeam('st_bay', 'Bayside Strikers', 'BAY', ['Mia Patel', 'Chris Dale', 'Kunal Shah', 'Dan Ross']);

  const tournament: Tournament = {
    id: 'sample_tour_showcase',
    name: 'Weekend Club Cup',
    createdAt: Date.now() - 86400 * 1000 * 3,
    venue: 'Main Oval',
    doubleRoundRobin: false,
    format: 'groups_knockout',
    settings: {
      overs: 10,
      maxOversPerBowler: 2,
      freeHitEnabled: true,
      widePenaltyRuns: 1,
      noBallPenaltyRuns: 1,
      superOverForTies: true,
    },
    teams: [t1, t2, t3, t4],
    fixtures: [
      {
        id: 'sf_1',
        round: 'group',
        label: 'Match 1',
        teamAId: t1.id,
        teamBId: t2.id,
        matchId: null,
        completed: true,
        manualResult: {
          outcome: 'teamA',
          teamARuns: 112,
          teamAOvers: 10,
          teamBRuns: 94,
          teamBOvers: 10,
          updatedAt: Date.now(),
        },
      },
      {
        id: 'sf_2',
        round: 'group',
        label: 'Match 2',
        teamAId: t3.id,
        teamBId: t4.id,
        matchId: null,
        completed: true,
        manualResult: {
          outcome: 'teamA',
          teamARuns: 98,
          teamAOvers: 10,
          teamBRuns: 92,
          teamBOvers: 10,
          updatedAt: Date.now(),
        },
      },
      {
        id: 'sf_3',
        round: 'group',
        label: 'Match 3',
        teamAId: t1.id,
        teamBId: t3.id,
        matchId: null,
        completed: true,
        manualResult: {
          outcome: 'teamA',
          teamARuns: 105,
          teamAOvers: 9.2,
          teamBRuns: 101,
          teamBOvers: 10,
          updatedAt: Date.now(),
        },
      },
      {
        id: 'sf_4',
        round: 'group',
        label: 'Match 4',
        teamAId: t2.id,
        teamBId: t4.id,
        matchId: null,
        completed: true,
        manualResult: {
          outcome: 'teamA',
          teamARuns: 118,
          teamAOvers: 10,
          teamBRuns: 106,
          teamBOvers: 10,
          updatedAt: Date.now(),
        },
      },
    ],
  };

  return { tournament, matches: [] };
}
