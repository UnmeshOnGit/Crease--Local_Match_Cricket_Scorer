import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignTeamsToGroups,
  calculatePointsTable,
  generateCrossGroupKnockoutFixtures,
  generateGroupedRoundRobinFixtures,
  generateStraightKnockoutFixtures,
  getAllowedGroupCounts,
  getAllowedQualifiersPerGroup,
  syncTournamentBracket,
} from './tournament';
import { MatchSettings, Team, Tournament } from './types';

const settings: MatchSettings = {
  overs: 10,
  maxOversPerBowler: 2,
  freeHitEnabled: true,
  widePenaltyRuns: 1,
  noBallPenaltyRuns: 1,
  superOverForTies: true,
};

function makeTeams(count: number): Team[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Team ${i + 1}`,
    shortName: `T${i + 1}`,
    players: [
      { id: `t${i + 1}_p1`, name: `P${i + 1}-1` },
      { id: `t${i + 1}_p2`, name: `P${i + 1}-2` },
    ],
  }));
}

test('Allowed group counts and qualifiers per group respect limits', () => {
  assert.deepEqual(getAllowedGroupCounts(1), []);
  assert.deepEqual(getAllowedGroupCounts(2), [1]);
  assert.deepEqual(getAllowedGroupCounts(3), [1]);
  assert.deepEqual(getAllowedGroupCounts(4), [1, 2]);
  assert.deepEqual(getAllowedGroupCounts(6), [1, 2, 3]);
  assert.deepEqual(getAllowedGroupCounts(8), [1, 2, 3, 4]);
  assert.deepEqual(getAllowedGroupCounts(12), [1, 2, 3, 4, 6]);
  assert.deepEqual(getAllowedGroupCounts(16), [1, 2, 3, 4, 6, 8]);

  assert.deepEqual(getAllowedQualifiersPerGroup(1, 2), [2]);
  assert.deepEqual(getAllowedQualifiersPerGroup(1, 4), [2, 4]);
  assert.deepEqual(getAllowedQualifiersPerGroup(2, 3), [1, 2]);
  assert.deepEqual(getAllowedQualifiersPerGroup(2, 4), [1, 2, 4]);
  assert.deepEqual(getAllowedQualifiersPerGroup(3, 2), [1, 2]);
  assert.deepEqual(getAllowedQualifiersPerGroup(4, 2), [1, 2]);
  assert.deepEqual(getAllowedQualifiersPerGroup(6, 4), [1, 2]);
  assert.deepEqual(getAllowedQualifiersPerGroup(8, 2), [1, 2]);
});

test('1, 3, and 6 group formats generate valid knockout brackets without duplicate slots', () => {
  // Single group with Top 4 -> Semi-Finals (1v4, 2v3)
  const g1 = assignTeamsToGroups(makeTeams(6), 1, 'seeded');
  assert.equal(g1.length, 1);
  const ko1 = generateCrossGroupKnockoutFixtures(g1, 4, false);
  const r1Single = ko1.filter((f) => f.roundNumber === 1);
  assert.equal(r1Single.length, 2);
  assert.equal(r1Single[0].placeholderA, 'Winner Group A');
  assert.equal(r1Single[0].placeholderB, '4th Group A');

  // 3 groups, Top 2 -> 8-slot bracket with 2 byes and all 6 slots once
  const g3 = assignTeamsToGroups(makeTeams(6), 3, 'seeded');
  assert.equal(g3.length, 3);
  const ko3 = generateCrossGroupKnockoutFixtures(g3, 2, false);
  const r1Three = ko3.filter((f) => f.roundNumber === 1);
  assert.equal(r1Three.length, 4);
  assert.equal(r1Three.filter((f) => f.isBye).length, 2);
  const usedSlots3 = r1Three
    .flatMap((f) => [f.placeholderA, f.placeholderB])
    .filter((s) => s && s !== 'Bye');
  assert.equal(new Set(usedSlots3).size, 6);

  // 6 groups, Top 2 -> 16-slot bracket with 4 byes and all 12 slots once
  const g6 = assignTeamsToGroups(makeTeams(12), 6, 'seeded');
  assert.equal(g6.length, 6);
  const ko6 = generateCrossGroupKnockoutFixtures(g6, 2, false);
  const r1Six = ko6.filter((f) => f.roundNumber === 1);
  assert.equal(r1Six.length, 8);
  assert.equal(r1Six.filter((f) => f.isBye).length, 4);
  const usedSlots6 = r1Six
    .flatMap((f) => [f.placeholderA, f.placeholderB])
    .filter((s) => s && s !== 'Bye');
  assert.equal(new Set(usedSlots6).size, 12);
});

test('Custom group counts and qualifiers per group build valid brackets and resolve ordinal ranks', () => {
  // 1 group, 3 qualifiers -> 4-slot bracket with 1 bye
  const g1 = assignTeamsToGroups(makeTeams(5), 1, 'seeded');
  const ko1x3 = generateCrossGroupKnockoutFixtures(g1, 3, false);
  const r1_1x3 = ko1x3.filter((f) => f.roundNumber === 1);
  assert.equal(r1_1x3.length, 2);
  assert.equal(r1_1x3.filter((f) => f.isBye).length, 1);

  // 2 groups, 3 qualifiers -> 8-slot bracket with 2 byes and 6 unique slots
  const g2 = assignTeamsToGroups(makeTeams(8), 2, 'seeded');
  const ko2x3 = generateCrossGroupKnockoutFixtures(g2, 3, false);
  const r1_2x3 = ko2x3.filter((f) => f.roundNumber === 1);
  assert.equal(r1_2x3.length, 4);
  assert.equal(r1_2x3.filter((f) => f.isBye).length, 2);
  const used2x3 = r1_2x3
    .flatMap((f) => [f.placeholderA, f.placeholderB])
    .filter((s) => s && s !== 'Bye');
  assert.equal(new Set(used2x3).size, 6);

  // 5 groups, 2 qualifiers -> 16-slot bracket with 6 byes and 10 unique slots
  const g5 = assignTeamsToGroups(makeTeams(10), 5, 'seeded');
  assert.equal(g5.length, 5);
  const ko5x2 = generateCrossGroupKnockoutFixtures(g5, 2, false);
  const r1_5x2 = ko5x2.filter((f) => f.roundNumber === 1);
  assert.equal(r1_5x2.length, 8);
  assert.equal(r1_5x2.filter((f) => f.isBye).length, 6);
  const used5x2 = r1_5x2
    .flatMap((f) => [f.placeholderA, f.placeholderB])
    .filter((s) => s && s !== 'Bye');
  assert.equal(new Set(used5x2).size, 10);

  // 1 group, 5 qualifiers -> verify 5th Group A resolves correctly in syncTournamentBracket
  const teams5 = makeTeams(5);
  const g1_5 = assignTeamsToGroups(teams5, 1, 'seeded');
  const grpFix = generateGroupedRoundRobinFixtures(teams5, g1_5, false).map((f) => ({
    ...f,
    completed: true,
    manualResult: f.isBye
      ? undefined
      : {
          outcome: 'teamA' as const,
          teamARuns: 100,
          teamAOvers: 10,
          teamBRuns: 90,
          teamBOvers: 10,
          updatedAt: 1,
        },
  }));
  const ko1x5 = generateCrossGroupKnockoutFixtures(g1_5, 5, false);
  assert.ok(ko1x5.some((f) => f.placeholderA === '5th Group A' || f.placeholderB === '5th Group A'));
  const tour: Tournament = {
    id: 'custom_1x5',
    name: 'Custom 5Q',
    createdAt: 1,
    venue: 'Oval',
    settings,
    doubleRoundRobin: false,
    format: 'groups_knockout',
    groups: g1_5,
    qualifiersPerGroup: 5,
    teams: teams5,
    fixtures: [...grpFix, ...ko1x5],
  };
  const synced = syncTournamentBracket(tour, []);
  const fifthFixture = synced.fixtures.find(
    (f) => f.placeholderA === '5th Group A' || f.placeholderB === '5th Group A'
  )!;
  const resolvedTeam =
    fifthFixture.placeholderA === '5th Group A' ? fifthFixture.teamAId : fifthFixture.teamBId;
  assert.ok(resolvedTeam, '5th Group A placeholder must resolve after group stage completes');
});

test('Seeded & random group draws keep sizes equal within 1', () => {
  const teams = makeTeams(7);
  const seeded = assignTeamsToGroups(teams, 2, 'seeded');
  assert.equal(seeded.length, 2);
  assert.ok(Math.abs(seeded[0].teamIds.length - seeded[1].teamIds.length) <= 1);
  // Serpentine draft: T1 -> A, T2 -> B, T3 -> B, T4 -> A, T5 -> A, T6 -> B, T7 -> B
  assert.deepEqual(seeded[0].teamIds, ['t1', 't4', 't5']);
  assert.deepEqual(seeded[1].teamIds, ['t2', 't3', 't6', 't7']);
});

test('Grouped round-robin fixtures ensure no team plays twice in a round and odd groups get byes', () => {
  const teams = makeTeams(5);
  const groups = assignTeamsToGroups(teams, 2, 'seeded');
  const fixtures = generateGroupedRoundRobinFixtures(teams, groups, false, 'Main Oval');

  // Verify per group, per round: every team appears at most once (match or bye)
  for (const grp of groups) {
    const grpFix = fixtures.filter((f) => f.groupId === grp.id);
    const rounds = new Set(grpFix.map((f) => f.roundNumber));
    for (const r of rounds) {
      const seen = new Set<string>();
      const roundItems = grpFix.filter((f) => f.roundNumber === r);
      for (const f of roundItems) {
        if (f.teamAId) {
          assert.equal(seen.has(f.teamAId), false, `Team ${f.teamAId} appeared twice in round ${r}`);
          seen.add(f.teamAId);
        }
        if (f.teamBId) {
          assert.equal(seen.has(f.teamBId), false, `Team ${f.teamBId} appeared twice in round ${r}`);
          seen.add(f.teamBId);
        }
      }
      if (grp.teamIds.length % 2 === 1) {
        assert.equal(roundItems.filter((f) => f.isBye).length, 1, 'Odd-sized group must have 1 bye per round');
      }
    }
  }
});

test('Points table ranks by points -> NRR -> head-to-head -> manual decision', () => {
  const teams = makeTeams(4);
  const tour: Tournament = {
    id: 'tour_tie',
    name: 'Tie Test',
    createdAt: 1,
    venue: 'Oval',
    settings,
    doubleRoundRobin: false,
    format: 'groups_knockout',
    pointsSystem: { win: 3, tie: 1, noResult: 1, loss: 0 },
    groups: [{ id: 'grp_a', label: 'Group A', shortCode: 'A', teamIds: ['t1', 't2', 't3', 't4'] }],
    teams,
    fixtures: [
      // t1 beat t2 (equal overall NRR = 0)
      {
        id: 'f1',
        round: 'group',
        groupId: 'grp_a',
        label: 'M1',
        teamAId: 't1',
        teamBId: 't2',
        matchId: null,
        completed: true,
        manualResult: { outcome: 'teamA', teamARuns: 100, teamAOvers: 10, teamBRuns: 90, teamBOvers: 10, updatedAt: 1 },
      },
      // t2 beat t3
      {
        id: 'f2',
        round: 'group',
        groupId: 'grp_a',
        label: 'M2',
        teamAId: 't2',
        teamBId: 't3',
        matchId: null,
        completed: true,
        manualResult: { outcome: 'teamA', teamARuns: 100, teamAOvers: 10, teamBRuns: 90, teamBOvers: 10, updatedAt: 1 },
      },
      // t3 beat t1
      {
        id: 'f3',
        round: 'group',
        groupId: 'grp_a',
        label: 'M3',
        teamAId: 't3',
        teamBId: 't1',
        matchId: null,
        completed: true,
        manualResult: { outcome: 'teamA', teamARuns: 100, teamAOvers: 10, teamBRuns: 90, teamBOvers: 10, updatedAt: 1 },
      },
    ],
  };

  // All three (t1, t2, t3) have 3 pts, 0.000 NRR, and identical 3-way head-to-head -> deadlocked!
  let table = calculatePointsTable(tour, [], 'grp_a');
  assert.equal(table[0].points, 3);
  assert.equal(table[0].isTiedOnCriteria, true);

  // Apply manual tie-break putting t3 first
  const withManual: Tournament = {
    ...tour,
    manualTiebreakOrder: { grp_a: ['t3', 't2', 't1'] },
  };
  table = calculatePointsTable(withManual, [], 'grp_a');
  assert.deepEqual(
    table.slice(0, 3).map((r) => r.teamId),
    ['t3', 't2', 't1']
  );

  // Two-team head-to-head check (no scores -> NRR 0 for both, t1 beat t2)
  const h2hTour: Tournament = {
    ...tour,
    manualTiebreakOrder: undefined,
    fixtures: [
      {
        id: 'h1',
        round: 'group',
        groupId: 'grp_a',
        label: 'H1',
        teamAId: 't2',
        teamBId: 't1',
        matchId: null,
        completed: true,
        manualResult: { outcome: 'teamB', updatedAt: 1 }, // t1 beats t2
      },
      {
        id: 'h2',
        round: 'group',
        groupId: 'grp_a',
        label: 'H2',
        teamAId: 't2',
        teamBId: 't3',
        matchId: null,
        completed: true,
        manualResult: { outcome: 'teamA', updatedAt: 1 }, // t2 beats t3
      },
      {
        id: 'h3',
        round: 'group',
        groupId: 'grp_a',
        label: 'H3',
        teamAId: 't1',
        teamBId: 't4',
        matchId: null,
        completed: true,
        manualResult: { outcome: 'teamB', updatedAt: 1 }, // t4 beats t1
      },
    ],
  };
  const h2hTable = calculatePointsTable(h2hTour, [], 'grp_a');
  // t1, t2, t4 all on 3 pts (NRR 0). Head-to-head among {t1,t2,t4}: t4 beat t1 (3), t1 beat t2 (3), t2 (0).
  assert.equal(h2hTable[2].teamId, 't2');
});

test('Cross-group knockouts avoid same-group rematches and auto-fill after group stage', () => {
  const teams = makeTeams(4);
  const groups = assignTeamsToGroups(teams, 2, 'seeded'); // A: t1,t4; B: t2,t3
  const grpFix = generateGroupedRoundRobinFixtures(teams, groups, false);
  const koFix = generateCrossGroupKnockoutFixtures(groups, 2, true);

  assert.equal(koFix[0].placeholderA, 'Winner Group A');
  assert.equal(koFix[0].placeholderB, 'Runner-up Group B');
  assert.equal(koFix[1].placeholderA, 'Winner Group B');
  assert.equal(koFix[1].placeholderB, 'Runner-up Group A');
  assert.ok(koFix.some((f) => f.round === 'third_place'));

  // Finish both group games: t1 wins A, t2 wins B
  const finishedGrp = grpFix.map((f) => ({
    ...f,
    completed: true,
    manualResult: {
      outcome: 'teamA' as const,
      teamARuns: 120,
      teamAOvers: 10,
      teamBRuns: 90,
      teamBOvers: 10,
      updatedAt: 1,
    },
  }));

  const tour: Tournament = {
    id: 'tour_ko',
    name: 'Cup',
    createdAt: 1,
    venue: 'Oval',
    settings,
    doubleRoundRobin: false,
    format: 'groups_knockout',
    groups,
    qualifiersPerGroup: 2,
    includeThirdPlace: true,
    teams,
    fixtures: [...finishedGrp, ...koFix],
  };

  const synced = syncTournamentBracket(tour, []);
  const sf1 = synced.fixtures.find((f) => f.label === 'SF 1')!;
  const sf2 = synced.fixtures.find((f) => f.label === 'SF 2')!;
  assert.equal(sf1.teamAId, 't1'); // A1
  assert.equal(sf1.teamBId, 't3'); // B2
  assert.equal(sf2.teamAId, 't2'); // B1
  assert.equal(sf2.teamBId, 't4'); // A2
});

test('Straight knockout awards byes to top seeds and propagates SF losers to 3rd-place match', () => {
  const teams = makeTeams(5);
  const fixtures = generateStraightKnockoutFixtures(teams, 'seeded', {
    seedOrder: teams.map((t) => t.id),
    includeThirdPlace: true,
  });

  // 5 teams -> bracket of 8 -> 3 byes given to seeds 1, 2, 3 (t1, t2, t3)!
  const byes = fixtures.filter((f) => f.roundNumber === 1 && f.isBye);
  assert.equal(byes.length, 3);
  assert.deepEqual(byes.map((b) => b.byeTeamId).sort(), ['t1', 't2', 't3']);

  // Byes must already be advanced into Semi-Finals
  const sfs = fixtures.filter((f) => f.round === 'semi_final');
  const sfTeams = sfs.flatMap((s) => [s.teamAId, s.teamBId]).filter(Boolean);
  assert.ok(sfTeams.includes('t1') && sfTeams.includes('t2') && sfTeams.includes('t3'));

  // Play remaining QF1/play-in -> t4 advances; play both SFs -> winners to Final, losers to 3rd Place
  const qfLive = fixtures.find((f) => f.roundNumber === 1 && !f.isBye)!;
  const tour: Tournament = {
    id: 'sk1',
    name: 'Knockout',
    createdAt: 1,
    venue: 'Oval',
    settings,
    doubleRoundRobin: false,
    format: 'knockout',
    includeThirdPlace: true,
    teams,
    fixtures: fixtures.map((f) =>
      f.id === qfLive.id
        ? { ...f, manualResult: { outcome: 'teamA', updatedAt: 1 } }
        : f
    ),
  };

  let synced = syncTournamentBracket(tour, []);
  const sfUpdated = synced.fixtures.filter((f) => f.round === 'semi_final');
  assert.ok(sfUpdated.every((s) => s.teamAId && s.teamBId));

  // Complete both SFs
  synced = {
    ...synced,
    fixtures: synced.fixtures.map((f) =>
      f.round === 'semi_final'
        ? { ...f, manualResult: { outcome: 'teamA', updatedAt: 2 } }
        : f
    ),
  };
  synced = syncTournamentBracket(synced, []);
  const finalFix = synced.fixtures.find((f) => f.round === 'final')!;
  const thirdFix = synced.fixtures.find((f) => f.round === 'third_place')!;
  assert.ok(finalFix.teamAId && finalFix.teamBId);
  assert.ok(thirdFix.teamAId && thirdFix.teamBId);

  // Now simulate Final ALREADY played, then edit SF 1 result -> Final must be flagged affectedByEdit!
  synced = {
    ...synced,
    fixtures: synced.fixtures.map((f) =>
      f.id === finalFix.id
        ? { ...f, completed: true, manualResult: { outcome: 'teamA', updatedAt: 3 } }
        : f.label === 'SF 1'
        ? { ...f, manualResult: { outcome: 'teamB', updatedAt: 4 } }
        : f
    ),
  };
  const flagged = syncTournamentBracket(synced, []);
  const flaggedFinal = flagged.fixtures.find((f) => f.round === 'final')!;
  assert.equal(flaggedFinal.affectedByEdit, true);
});
