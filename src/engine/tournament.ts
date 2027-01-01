import { deriveInningsState, deriveMatchResult, formatOvers, getBallBreakdown, getTeamById } from './rules';
import {
  DrawMethod,
  LeaderboardBatter,
  LeaderboardBowler,
  Match,
  PointsTableRow,
  Team,
  Tournament,
  TournamentFixture,
  TournamentGroup,
  TournamentPointsSystem,
} from './types';

export const DEFAULT_POINTS_SYSTEM: TournamentPointsSystem = {
  win: 2,
  tie: 1,
  noResult: 1,
  loss: 0,
};

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getPointsSystem(tournament: Tournament): TournamentPointsSystem {
  return tournament.pointsSystem ?? DEFAULT_POINTS_SYSTEM;
}

export type GroupCount = 1 | 2 | 3 | 4 | 6 | 8;

/**
 * Valid group counts (1, 2, 3, 4, 6 or 8) limited so every group has at least 2 teams.
 */
export function getAllowedGroupCounts(teamCount: number): GroupCount[] {
  const candidates: GroupCount[] = [1, 2, 3, 4, 6, 8];
  return candidates.filter((g) => teamCount >= g * 2);
}

export function getMaxGroupCount(teamCount: number): number {
  return Math.max(0, Math.floor(teamCount / 2));
}

export function isValidGroupCount(groupCount: number, teamCount: number): boolean {
  return Number.isInteger(groupCount) && groupCount >= 1 && teamCount >= groupCount * 2;
}

/**
 * Valid qualifiers per group (1, 2 or 4) presets so total advancing teams fits cleanly
 * into a 2, 3, 4, 6, 8, 12 or 16-team knockout bracket (with byes for 3, 6 or 12)
 * and does not exceed the smallest group size.
 */
export function getAllowedQualifiersPerGroup(
  groupCount: number,
  minGroupSize?: number
): (1 | 2 | 4)[] {
  const totals = new Set([2, 3, 4, 6, 8, 12, 16]);
  const options: (1 | 2 | 4)[] = [1, 2, 4];
  return options.filter((q) => {
    const total = groupCount * q;
    if (!totals.has(total)) return false;
    if (minGroupSize !== undefined && q > minGroupSize) return false;
    return true;
  });
}

export function isValidQualifiersPerGroup(
  groupCount: number,
  qualifiers: number,
  minGroupSize: number
): boolean {
  if (!Number.isInteger(groupCount) || groupCount < 1) return false;
  if (!Number.isInteger(qualifiers) || qualifiers < 1) return false;
  if (qualifiers > minGroupSize) return false;
  const total = groupCount * qualifiers;
  return total >= 2 && total <= 32;
}

function groupLetter(index: number): string {
  if (index < 26) return String.fromCharCode(65 + index); // A..Z
  const first = Math.floor(index / 26) - 1;
  const second = index % 26;
  return `${String.fromCharCode(65 + first)}${String.fromCharCode(65 + second)}`;
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function rankLabel(rank: number, groupLabel: string): string {
  if (rank === 1) return `Winner ${groupLabel}`;
  if (rank === 2) return `Runner-up ${groupLabel}`;
  return `${ordinal(rank)} ${groupLabel}`;
}

/**
 * Assigns teams into equal-sized groups using random draw, seeded snake draft, or manual initial distribution.
 */
export function assignTeamsToGroups(
  teams: Team[],
  groupCount: number,
  method: DrawMethod,
  seedOrder?: string[],
  rng: () => number = Math.random
): TournamentGroup[] {
  const count = Math.max(1, Math.min(groupCount, Math.floor(teams.length / 2) || 1));
  const groups: TournamentGroup[] = Array.from({ length: count }, (_, idx) => {
    const code = groupLetter(idx);
    return {
      id: `grp_${code.toLowerCase()}`,
      label: `Group ${code}`,
      shortCode: code,
      teamIds: [],
    };
  });

  if (teams.length === 0) return groups;

  let orderedTeams: Team[];
  if (method === 'random') {
    orderedTeams = shuffleArray(teams, rng);
  } else if (seedOrder && seedOrder.length > 0) {
    const byId = new Map(teams.map((t) => [t.id, t]));
    orderedTeams = [];
    for (const id of seedOrder) {
      const t = byId.get(id);
      if (t) {
        orderedTeams.push(t);
        byId.delete(id);
      }
    }
    orderedTeams.push(...byId.values());
  } else {
    orderedTeams = [...teams];
  }

  if (method === 'seeded') {
    // Serpentine (snake) draft keeps groups strength-balanced and sizes within 1
    let row = 0;
    let idx = 0;
    while (idx < orderedTeams.length) {
      const forward = row % 2 === 0;
      for (let g = 0; g < count && idx < orderedTeams.length; g++) {
        const targetGroup = forward ? g : count - 1 - g;
        groups[targetGroup].teamIds.push(orderedTeams[idx++].id);
      }
      row++;
    }
  } else {
    // Round-robin deal keeps sizes as equal as possible
    orderedTeams.forEach((t, i) => {
      groups[i % count].teamIds.push(t.id);
    });
  }

  return groups;
}

/**
 * Generates round-robin fixtures using the circle method, arranged in rounds so no team
 * plays twice in a single round. Odd-sized groups receive a bye entry in each round.
 */
export function generateRoundRobinFixtures(
  teams: Team[],
  doubleRoundRobin: boolean,
  options?: { groupId?: string; groupLabel?: string; defaultVenue?: string; includeByes?: boolean }
): TournamentFixture[] {
  if (teams.length < 2) return [];
  const list: (string | null)[] = teams.map((t) => t.id);
  const hasOdd = list.length % 2 === 1;
  if (hasOdd) {
    list.push(null); // bye slot
  }
  const n = list.length;
  const roundsPerLeg = n - 1;
  const half = n / 2;
  const fixtures: TournamentFixture[] = [];

  const runLeg = (swapHomeAway: boolean, roundOffset: number) => {
    let rotation = [...list];
    for (let r = 0; r < roundsPerLeg; r++) {
      const roundNumber = roundOffset + r + 1;
      const roundLabel = options?.groupLabel
        ? `${options.groupLabel} · Round ${roundNumber}`
        : `Round ${roundNumber}`;

      for (let i = 0; i < half; i++) {
        const t1 = rotation[i];
        const t2 = rotation[n - 1 - i];
        if (t1 && t2) {
          fixtures.push({
            id: makeId('fix'),
            round: 'group',
            roundNumber,
            roundLabel,
            groupId: options?.groupId,
            label: options?.groupLabel
              ? `${options.groupLabel} · R${roundNumber}`
              : `Round ${roundNumber}`,
            teamAId: swapHomeAway ? t2 : t1,
            teamBId: swapHomeAway ? t1 : t2,
            matchId: null,
            completed: false,
            venue: options?.defaultVenue,
          });
        } else if (options?.includeByes && (t1 || t2)) {
          const byeId = (t1 || t2)!;
          fixtures.push({
            id: makeId('bye'),
            round: 'group',
            roundNumber,
            roundLabel,
            groupId: options?.groupId,
            label: options?.groupLabel
              ? `${options.groupLabel} · R${roundNumber} Bye`
              : `Round ${roundNumber} Bye`,
            teamAId: byeId,
            teamBId: null,
            matchId: null,
            completed: true,
            isBye: true,
            byeTeamId: byeId,
          });
        }
      }

      // Circle rotation keeping index 0 fixed
      const fixed = rotation[0];
      const rest = rotation.slice(1);
      rest.unshift(rest.pop()!);
      rotation = [fixed, ...rest];
    }
  };

  runLeg(false, 0);
  if (doubleRoundRobin) {
    runLeg(true, roundsPerLeg);
  }

  return fixtures;
}

/**
 * Generates grouped round-robin fixtures across all groups, ordered by round number so
 * each round shows matches from every group without any team playing twice.
 */
export function generateGroupedRoundRobinFixtures(
  teams: Team[],
  groups: TournamentGroup[],
  doubleRoundRobin: boolean,
  defaultVenue?: string
): TournamentFixture[] {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const all: TournamentFixture[] = [];

  for (const grp of groups) {
    const grpTeams = grp.teamIds
      .map((id) => teamMap.get(id))
      .filter((t): t is Team => Boolean(t));
    const grpFixtures = generateRoundRobinFixtures(grpTeams, doubleRoundRobin, {
      groupId: grp.id,
      groupLabel: grp.label,
      defaultVenue,
      includeByes: true,
    });
    all.push(...grpFixtures);
  }

  return all.sort((a, b) => {
    const ra = a.roundNumber ?? 0;
    const rb = b.roundNumber ?? 0;
    if (ra !== rb) return ra - rb;
    return (a.groupId ?? '').localeCompare(b.groupId ?? '');
  });
}

function getKnockoutRoundMeta(
  size: number
): { round: TournamentFixture['round']; roundLabel: string; shortPrefix: string } {
  if (size === 2) return { round: 'final', roundLabel: 'Final', shortPrefix: 'Final' };
  if (size === 4) return { round: 'semi_final', roundLabel: 'Semi-Finals', shortPrefix: 'SF' };
  if (size === 8) return { round: 'quarter_final', roundLabel: 'Quarter-Finals', shortPrefix: 'QF' };
  if (size === 16) return { round: 'round_of_16', roundLabel: 'Round of 16', shortPrefix: 'R16' };
  return { round: 'round_of_16', roundLabel: `Round of ${size}`, shortPrefix: `R${size}` };
}

/**
 * Builds connected knockout bracket fixtures given first-round pairing specs.
 */
function buildBracketFromFirstRound(
  firstRoundPairs: Array<{
    teamAId: string | null;
    teamBId: string | null;
    placeholderA?: string;
    placeholderB?: string;
    isBye?: boolean;
    byeTeamId?: string | null;
  }>,
  includeThirdPlace: boolean,
  defaultVenue?: string
): TournamentFixture[] {
  const firstRoundTeamCount = firstRoundPairs.length * 2;
  if (firstRoundTeamCount < 2) return [];

  const rounds: TournamentFixture[][] = [];
  let teamCount = firstRoundTeamCount;
  let roundNum = 1;

  while (teamCount >= 2) {
    const meta = getKnockoutRoundMeta(teamCount);
    const matchCount = teamCount / 2;
    const col: TournamentFixture[] = [];

    for (let i = 0; i < matchCount; i++) {
      const label =
        meta.round === 'final' ? 'Final' : `${meta.shortPrefix} ${i + 1}`;
      const base: TournamentFixture = {
        id: makeId('ko'),
        round: meta.round,
        roundNumber: roundNum,
        roundLabel: meta.roundLabel,
        bracketIndex: i,
        label,
        teamAId: null,
        teamBId: null,
        matchId: null,
        completed: false,
        venue: defaultVenue,
      };

      if (roundNum === 1) {
        const pair = firstRoundPairs[i];
        base.teamAId = pair.teamAId;
        base.teamBId = pair.teamBId;
        base.placeholderA = pair.placeholderA;
        base.placeholderB = pair.placeholderB;
        if (pair.isBye) {
          base.isBye = true;
          base.completed = Boolean(pair.byeTeamId);
          if (pair.byeTeamId) {
            base.byeTeamId = pair.byeTeamId;
            base.winnerTeamId = pair.byeTeamId;
          }
        }
      } else {
        const prevMeta = getKnockoutRoundMeta(teamCount * 2);
        base.placeholderA = `Winner ${prevMeta.shortPrefix} ${i * 2 + 1}`;
        base.placeholderB = `Winner ${prevMeta.shortPrefix} ${i * 2 + 2}`;
      }

      col.push(base);
    }

    rounds.push(col);
    teamCount = teamCount / 2;
    roundNum++;
  }

  // Link winners forward
  for (let r = 0; r < rounds.length - 1; r++) {
    const current = rounds[r];
    const next = rounds[r + 1];
    for (let i = 0; i < current.length; i++) {
      const target = next[Math.floor(i / 2)];
      current[i].nextFixtureId = target.id;
      current[i].nextSlot = i % 2 === 0 ? 'A' : 'B';
    }
  }

  // Optional 3rd-place match fed by Semi-Final losers
  let thirdPlaceFixture: TournamentFixture | null = null;
  if (includeThirdPlace && firstRoundTeamCount >= 4 && rounds.length >= 2) {
    const sfRound = rounds[rounds.length - 2];
    const finalRound = rounds[rounds.length - 1][0];
    thirdPlaceFixture = {
      id: makeId('ko'),
      round: 'third_place',
      roundNumber: finalRound.roundNumber,
      roundLabel: '3rd Place',
      bracketIndex: 1,
      label: '3rd Place Match',
      teamAId: null,
      teamBId: null,
      placeholderA: 'Loser SF 1',
      placeholderB: 'Loser SF 2',
      matchId: null,
      completed: false,
      venue: defaultVenue,
    };
    if (sfRound.length === 2) {
      sfRound[0].loserNextFixtureId = thirdPlaceFixture.id;
      sfRound[0].loserNextSlot = 'A';
      sfRound[1].loserNextFixtureId = thirdPlaceFixture.id;
      sfRound[1].loserNextSlot = 'B';
    }
  }

  // Auto-advance any round-1 bye winners into round 2
  const all = rounds.flat();
  const byId = new Map(all.map((f) => [f.id, f]));
  for (const fix of rounds[0]) {
    if (fix.isBye && fix.winnerTeamId && fix.nextFixtureId && fix.nextSlot) {
      const next = byId.get(fix.nextFixtureId);
      if (next) {
        if (fix.nextSlot === 'A') next.teamAId = fix.winnerTeamId;
        else next.teamBId = fix.winnerTeamId;
      }
    }
  }

  if (thirdPlaceFixture) all.push(thirdPlaceFixture);
  return all;
}

/**
 * Generates cross-group knockout pairings avoiding same-group rematches in the first knockout round.
 */
export function generateCrossGroupKnockoutFixtures(
  groups: TournamentGroup[],
  qualifiersPerGroup: number,
  includeThirdPlace: boolean,
  defaultVenue?: string
): TournamentFixture[] {
  const gCount = groups.length;
  const total = gCount * qualifiersPerGroup;

  const slot = (groupIdx: number, rank: number) => ({
    groupIdx,
    rank,
    label: rankLabel(rank, groups[groupIdx].label),
    code: `${groups[groupIdx].shortCode}${rank}`,
  });

  // Explicit bracket maps so same-group teams avoid round-1 rematches where possible
  // (and group winners / top seeds are balanced across halves, with byes for 3, 6, or 12 teams).
  type PairingSpec = [number, number, number | null, number | null];
  // tuple: [groupAIdx, rankA, groupBIdx (or null for Bye), rankB (or null for Bye)]
  let rawPairs: PairingSpec[] = [];

  if (gCount === 1 && qualifiersPerGroup === 2) {
    rawPairs = [[0, 1, 0, 2]];
  } else if (gCount === 1 && qualifiersPerGroup === 4) {
    rawPairs = [
      [0, 1, 0, 4],
      [0, 2, 0, 3],
    ];
  } else if (gCount === 2 && qualifiersPerGroup === 1) {
    rawPairs = [[0, 1, 1, 1]];
  } else if (gCount === 2 && qualifiersPerGroup === 2) {
    rawPairs = [
      [0, 1, 1, 2],
      [1, 1, 0, 2],
    ];
  } else if (gCount === 2 && qualifiersPerGroup === 4) {
    rawPairs = [
      [0, 1, 1, 4],
      [1, 2, 0, 3],
      [1, 1, 0, 4],
      [0, 2, 1, 3],
    ];
  } else if (gCount === 3 && qualifiersPerGroup === 1) {
    // 3 qualifiers -> 4-slot bracket (1 bye)
    rawPairs = [
      [0, 1, null, null],
      [1, 1, 2, 1],
    ];
  } else if (gCount === 3 && qualifiersPerGroup === 2) {
    // 6 qualifiers -> 8-slot bracket (2 byes, zero same-group round-1 rematches)
    rawPairs = [
      [0, 1, null, null],
      [2, 1, 1, 2],
      [1, 1, null, null],
      [0, 2, 2, 2],
    ];
  } else if (gCount === 3 && qualifiersPerGroup === 4) {
    // 12 qualifiers -> 16-slot bracket (4 byes, zero same-group round-1 rematches)
    rawPairs = [
      [0, 1, null, null],
      [1, 2, 2, 4],
      [0, 2, null, null],
      [0, 3, 1, 4],
      [1, 1, null, null],
      [2, 2, 0, 4],
      [2, 1, null, null],
      [1, 3, 2, 3],
    ];
  } else if (gCount === 4 && qualifiersPerGroup === 1) {
    rawPairs = [
      [0, 1, 3, 1],
      [1, 1, 2, 1],
    ];
  } else if (gCount === 4 && qualifiersPerGroup === 2) {
    rawPairs = [
      [0, 1, 1, 2],
      [2, 1, 3, 2],
      [1, 1, 0, 2],
      [3, 1, 2, 2],
    ];
  } else if (gCount === 4 && qualifiersPerGroup === 4) {
    rawPairs = [
      [0, 1, 1, 4],
      [2, 2, 3, 3],
      [1, 1, 0, 4],
      [3, 2, 2, 3],
      [2, 1, 3, 4],
      [0, 2, 1, 3],
      [3, 1, 2, 4],
      [1, 2, 0, 3],
    ];
  } else if (gCount === 6 && qualifiersPerGroup === 1) {
    // 6 qualifiers -> 8-slot bracket (2 byes)
    rawPairs = [
      [0, 1, null, null],
      [2, 1, 5, 1],
      [1, 1, null, null],
      [3, 1, 4, 1],
    ];
  } else if (gCount === 6 && qualifiersPerGroup === 2) {
    // 12 qualifiers -> 16-slot bracket (4 byes, zero same-group round-1 rematches)
    rawPairs = [
      [0, 1, null, null],
      [2, 2, 5, 2],
      [3, 1, null, null],
      [4, 1, 1, 2],
      [1, 1, null, null],
      [3, 2, 4, 2],
      [2, 1, null, null],
      [5, 1, 0, 2],
    ];
  } else if (gCount === 8 && qualifiersPerGroup === 1) {
    rawPairs = [
      [0, 1, 7, 1],
      [3, 1, 4, 1],
      [1, 1, 6, 1],
      [2, 1, 5, 1],
    ];
  } else if (gCount === 8 && qualifiersPerGroup === 2) {
    rawPairs = [
      [0, 1, 1, 2],
      [2, 1, 3, 2],
      [4, 1, 5, 2],
      [6, 1, 7, 2],
      [1, 1, 0, 2],
      [3, 1, 2, 2],
      [5, 1, 4, 2],
      [7, 1, 6, 2],
    ];
  } else if (total >= 2) {
    // General seeded bracket builder for any custom group count / qualifiers per group.
    // Assigns seeds rank-by-rank (all 1st-place teams, then all 2nd-place teams, etc.)
    // into standard bracket positions so top finishers receive byes when total is not a power of 2.
    const seeds: Array<{ g: number; r: number }> = [];
    for (let r = 1; r <= qualifiersPerGroup; r++) {
      for (let g = 0; g < gCount; g++) {
        seeds.push({ g, r });
      }
    }
    const bracketSize = nextPowerOfTwo(total);
    const seedPositions = buildStandardSeedOrder(bracketSize);
    const slots: Array<{ g: number; r: number } | null> = seedPositions.map((seedNum) =>
      seedNum <= seeds.length ? seeds[seedNum - 1] : null
    );

    // Avoid same-group round-1 rematches where possible when there are multiple groups
    if (gCount >= 2) {
      for (let i = 0; i < bracketSize; i += 2) {
        const a = slots[i];
        const b = slots[i + 1];
        if (!a || !b || a.g !== b.g) continue;
        for (let j = i + 2; j < bracketSize; j += 2) {
          const c = slots[j];
          const d = slots[j + 1];
          if (!c || !d) continue;
          if (a.g !== d.g && c.g !== b.g) {
            slots[i + 1] = d;
            slots[j + 1] = b;
            break;
          }
          if (a.g !== c.g && d.g !== b.g) {
            slots[i + 1] = c;
            slots[j] = b;
            break;
          }
        }
      }
    }

    for (let i = 0; i < bracketSize; i += 2) {
      const a = slots[i];
      const b = slots[i + 1];
      if (a && !b) {
        rawPairs.push([a.g, a.r, null, null]);
      } else if (!a && b) {
        rawPairs.push([b.g, b.r, null, null]);
      } else if (a && b) {
        rawPairs.push([a.g, a.r, b.g, b.r]);
      }
    }
  }

  const firstRoundPairs = rawPairs.map(([ga, ra, gb, rb]) => {
    const a = slot(ga, ra);
    if (gb === null || rb === null) {
      return {
        teamAId: null,
        teamBId: null,
        placeholderA: a.label,
        placeholderB: 'Bye',
        isBye: true,
        byeTeamId: null,
      };
    }
    const b = slot(gb, rb);
    return {
      teamAId: null,
      teamBId: null,
      placeholderA: a.label,
      placeholderB: b.label,
    };
  });

  return buildBracketFromFirstRound(firstRoundPairs, includeThirdPlace, defaultVenue);
}

/**
 * Standard tournament bracket seed order for a power-of-2 bracket size.
 * Ensures Seed 1 & 2 are on opposite halves and top seeds receive byes first.
 */
function buildStandardSeedOrder(bracketSize: number): number[] {
  let order = [1, 2];
  while (order.length < bracketSize) {
    const nextSize = order.length * 2;
    const expanded: number[] = [];
    for (const seed of order) {
      expanded.push(seed);
      expanded.push(nextSize + 1 - seed);
    }
    order = expanded;
  }
  return order;
}

export function nextPowerOfTwo(n: number): number {
  let p = 2;
  while (p < n) p *= 2;
  return p;
}

/**
 * Generates a straight knockout bracket (Format B) with random, seeded, or manual draw.
 * Non-power-of-2 team counts award byes to the top seeds (or random teams in a random draw).
 */
export function generateStraightKnockoutFixtures(
  teams: Team[],
  method: DrawMethod,
  options?: {
    seedOrder?: string[];
    manualSlots?: (string | null)[];
    includeThirdPlace?: boolean;
    defaultVenue?: string;
    rng?: () => number;
  }
): TournamentFixture[] {
  if (teams.length < 2) return [];
  const bracketSize = nextPowerOfTwo(teams.length);
  const seedPositions = buildStandardSeedOrder(bracketSize);

  let slotTeamIds: (string | null)[];

  if (method === 'manual' && options?.manualSlots && options.manualSlots.length === bracketSize) {
    slotTeamIds = [...options.manualSlots];
  } else {
    let ordered: Team[];
    if (method === 'random') {
      ordered = shuffleArray(teams, options?.rng);
    } else if (options?.seedOrder && options.seedOrder.length > 0) {
      const byId = new Map(teams.map((t) => [t.id, t]));
      ordered = [];
      for (const id of options.seedOrder) {
        const found = byId.get(id);
        if (found) {
          ordered.push(found);
          byId.delete(id);
        }
      }
      ordered.push(...byId.values());
    } else {
      ordered = [...teams];
    }

    // Seed positions 1..teams.length get real teams; positions > teams.length are BYE slots,
    // which automatically pair against Seed 1, Seed 2, ...!
    slotTeamIds = seedPositions.map((seedNum) =>
      seedNum <= ordered.length ? ordered[seedNum - 1].id : null
    );
  }

  const firstRoundPairs = [];
  for (let i = 0; i < bracketSize; i += 2) {
    const a = slotTeamIds[i];
    const b = slotTeamIds[i + 1];
    if (a && !b) {
      firstRoundPairs.push({
        teamAId: a,
        teamBId: null,
        placeholderB: 'Bye',
        isBye: true,
        byeTeamId: a,
      });
    } else if (!a && b) {
      firstRoundPairs.push({
        teamAId: null,
        teamBId: b,
        placeholderA: 'Bye',
        isBye: true,
        byeTeamId: b,
      });
    } else {
      firstRoundPairs.push({
        teamAId: a,
        teamBId: b,
      });
    }
  }

  return buildBracketFromFirstRound(
    firstRoundPairs,
    Boolean(options?.includeThirdPlace),
    options?.defaultVenue
  );
}

/**
 * Legacy helper kept for backward compatibility with older single-group tournaments.
 */
export function generateKnockoutFixtures(
  standings: PointsTableRow[]
): TournamentFixture[] {
  const fixtures: TournamentFixture[] = [];
  if (standings.length >= 4) {
    const sf1Id = makeId('ko');
    const sf2Id = makeId('ko');
    const finalId = makeId('ko');
    fixtures.push({
      id: sf1Id,
      round: 'semi_final',
      roundNumber: 1,
      roundLabel: 'Semi-Finals',
      bracketIndex: 0,
      label: 'Semi-Final 1',
      teamAId: standings[0].teamId,
      teamBId: standings[3].teamId,
      matchId: null,
      completed: false,
      nextFixtureId: finalId,
      nextSlot: 'A',
    });
    fixtures.push({
      id: sf2Id,
      round: 'semi_final',
      roundNumber: 1,
      roundLabel: 'Semi-Finals',
      bracketIndex: 1,
      label: 'Semi-Final 2',
      teamAId: standings[1].teamId,
      teamBId: standings[2].teamId,
      matchId: null,
      completed: false,
      nextFixtureId: finalId,
      nextSlot: 'B',
    });
    fixtures.push({
      id: finalId,
      round: 'final',
      roundNumber: 2,
      roundLabel: 'Final',
      bracketIndex: 0,
      label: 'Final',
      teamAId: null,
      teamBId: null,
      placeholderA: 'Winner Semi-Final 1',
      placeholderB: 'Winner Semi-Final 2',
      matchId: null,
      completed: false,
    });
  } else if (standings.length >= 2) {
    fixtures.push({
      id: makeId('ko'),
      round: 'final',
      roundNumber: 1,
      roundLabel: 'Final',
      bracketIndex: 0,
      label: 'Final',
      teamAId: standings[0].teamId,
      teamBId: standings[1].teamId,
      matchId: null,
      completed: false,
    });
  }
  return fixtures;
}

export interface ResolvedFixtureOutcome {
  status: 'scheduled' | 'in_progress' | 'completed' | 'tied' | 'no_result' | 'bye';
  winnerTeamId: string | null;
  loserTeamId: string | null;
  summary: string;
  needsOrganiserDecision: boolean;
  decisionApplied: boolean;
  isManualResult: boolean;
}

export function resolveFixtureOutcome(
  fixture: TournamentFixture,
  linkedMatch: Match | null | undefined,
  superOverEnabled = true
): ResolvedFixtureOutcome {
  if (fixture.isBye) {
    const winner = fixture.byeTeamId ?? fixture.teamAId ?? fixture.teamBId ?? null;
    return {
      status: 'bye',
      winnerTeamId: winner,
      loserTeamId: null,
      summary: 'Bye',
      needsOrganiserDecision: false,
      decisionApplied: false,
      isManualResult: false,
    };
  }

  let status: ResolvedFixtureOutcome['status'] = 'scheduled';
  let winnerTeamId: string | null = null;
  let loserTeamId: string | null = null;
  let summary = '';
  let isManualResult = false;

  if (fixture.manualResult) {
    isManualResult = true;
    const m = fixture.manualResult;
    if (m.outcome === 'teamA' && fixture.teamAId) {
      status = 'completed';
      winnerTeamId = fixture.teamAId;
      loserTeamId = fixture.teamBId;
      summary = m.summary || 'Result updated by organiser';
    } else if (m.outcome === 'teamB' && fixture.teamBId) {
      status = 'completed';
      winnerTeamId = fixture.teamBId;
      loserTeamId = fixture.teamAId;
      summary = m.summary || 'Result updated by organiser';
    } else if (m.outcome === 'tie') {
      status = 'tied';
      summary = m.summary || 'Match tied';
    } else if (m.outcome === 'no_result') {
      status = 'no_result';
      summary = m.summary || 'No result';
    }
  } else if (linkedMatch) {
    const res = deriveMatchResult(linkedMatch);
    if (res.status === 'in_progress') {
      status = 'in_progress';
      summary = 'Match in progress';
    } else if (res.status === 'completed' && res.winnerTeamId) {
      status = 'completed';
      winnerTeamId = res.winnerTeamId;
      loserTeamId =
        fixture.teamAId && fixture.teamBId
          ? res.winnerTeamId === fixture.teamAId
            ? fixture.teamBId
            : fixture.teamAId
          : null;
      summary = res.summary;
    } else if (res.status === 'tied') {
      status = 'tied';
      summary = res.summary;
    } else if (res.status === 'no_result') {
      status = 'no_result';
      summary = res.summary;
    }
  }

  const isKnockout = fixture.round !== 'group';
  let decisionApplied = false;
  let needsOrganiserDecision = false;

  if (isKnockout && (status === 'tied' || status === 'no_result')) {
    if (
      fixture.decisionWinnerTeamId &&
      (fixture.decisionWinnerTeamId === fixture.teamAId ||
        fixture.decisionWinnerTeamId === fixture.teamBId)
    ) {
      winnerTeamId = fixture.decisionWinnerTeamId;
      loserTeamId =
        fixture.teamAId && fixture.teamBId
          ? winnerTeamId === fixture.teamAId
            ? fixture.teamBId
            : fixture.teamAId
          : null;
      decisionApplied = true;
      summary = `${summary} · Advanced by organiser decision`;
    } else {
      // No result always needs decision; tied needs decision if Super Over is off OR Super Over already played & tied
      const superOverAlreadyTied =
        linkedMatch &&
        linkedMatch.innings.some((i) => i.isSuperOver) &&
        deriveMatchResult(linkedMatch).summary === 'Super Over tied';
      if (status === 'no_result' || !superOverEnabled || superOverAlreadyTied || fixture.manualResult?.outcome === 'tie') {
        needsOrganiserDecision = true;
      }
    }
  }

  return {
    status,
    winnerTeamId,
    loserTeamId,
    summary,
    needsOrganiserDecision,
    decisionApplied,
    isManualResult,
  };
}

/**
 * Head-to-head points earned exclusively in matches between a subset of tied team IDs.
 */
function computeHeadToHeadPoints(
  tiedIds: Set<string>,
  groupFixtures: TournamentFixture[],
  matchMap: Map<string, Match>,
  pointsSystem: TournamentPointsSystem
): Map<string, number> {
  const h2h = new Map<string, number>();
  for (const id of tiedIds) h2h.set(id, 0);

  for (const fix of groupFixtures) {
    if (fix.isBye || !fix.teamAId || !fix.teamBId) continue;
    if (!tiedIds.has(fix.teamAId) || !tiedIds.has(fix.teamBId)) continue;
    const outcome = resolveFixtureOutcome(fix, fix.matchId ? matchMap.get(fix.matchId) : null);
    if (outcome.status === 'completed' && outcome.winnerTeamId && outcome.loserTeamId) {
      h2h.set(outcome.winnerTeamId, (h2h.get(outcome.winnerTeamId) ?? 0) + pointsSystem.win);
      h2h.set(outcome.loserTeamId, (h2h.get(outcome.loserTeamId) ?? 0) + pointsSystem.loss);
    } else if (outcome.status === 'tied') {
      h2h.set(fix.teamAId, (h2h.get(fix.teamAId) ?? 0) + pointsSystem.tie);
      h2h.set(fix.teamBId, (h2h.get(fix.teamBId) ?? 0) + pointsSystem.tie);
    } else if (outcome.status === 'no_result') {
      h2h.set(fix.teamAId, (h2h.get(fix.teamAId) ?? 0) + pointsSystem.noResult);
      h2h.set(fix.teamBId, (h2h.get(fix.teamBId) ?? 0) + pointsSystem.noResult);
    }
  }
  return h2h;
}

/**
 * Calculates a points table (either for a specific groupId, or all group fixtures for legacy tournaments).
 * Ranking order: Points → NRR → Head-to-head → Manual tie-break decision.
 */
export function calculatePointsTable(
  tournament: Tournament,
  matches: Match[],
  groupId?: string
): PointsTableRow[] {
  const pointsSystem = getPointsSystem(tournament);
  const targetGroup = groupId
    ? tournament.groups?.find((g) => g.id === groupId)
    : undefined;
  const targetTeamIds = targetGroup
    ? new Set(targetGroup.teamIds)
    : new Set(tournament.teams.map((t) => t.id));

  const rows = new Map<string, PointsTableRow>();
  for (const team of tournament.teams) {
    if (!targetTeamIds.has(team.id)) continue;
    rows.set(team.id, {
      teamId: team.id,
      teamName: team.name,
      shortName: team.shortName,
      groupId,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      noResult: 0,
      points: 0,
      runsFor: 0,
      oversFor: 0,
      runsAgainst: 0,
      oversAgainst: 0,
      nrr: 0,
    });
  }

  const matchMap = new Map(matches.map((m) => [m.id, m]));
  const groupFixtures = tournament.fixtures.filter(
    (f) =>
      f.round === 'group' &&
      !f.isBye &&
      (!groupId || f.groupId === groupId)
  );

  // Track which match IDs were processed through fixtures so legacy matches without fixture link still work
  const processedMatchIds = new Set<string>();

  const applyScoreNRR = (
    teamAId: string,
    teamBId: string,
    runsA: number,
    oversA: number,
    runsB: number,
    oversB: number
  ) => {
    const rA = rows.get(teamAId);
    const rB = rows.get(teamBId);
    if (!rA || !rB) return;
    rA.runsFor += runsA;
    rA.oversFor += oversA;
    rA.runsAgainst += runsB;
    rA.oversAgainst += oversB;
    rB.runsFor += runsB;
    rB.oversFor += oversB;
    rB.runsAgainst += runsA;
    rB.oversAgainst += oversA;
  };

  for (const fix of groupFixtures) {
    if (!fix.teamAId || !fix.teamBId) continue;
    if (!rows.has(fix.teamAId) || !rows.has(fix.teamBId)) continue;
    const linked = fix.matchId ? matchMap.get(fix.matchId) : null;
    if (linked) processedMatchIds.add(linked.id);

    const outcome = resolveFixtureOutcome(fix, linked, tournament.settings.superOverForTies);
    if (outcome.status === 'scheduled' || outcome.status === 'in_progress') continue;

    const rA = rows.get(fix.teamAId)!;
    const rB = rows.get(fix.teamBId)!;
    rA.played += 1;
    rB.played += 1;

    if (outcome.status === 'no_result') {
      rA.noResult += 1;
      rB.noResult += 1;
      rA.points += pointsSystem.noResult;
      rB.points += pointsSystem.noResult;
      continue;
    }

    if (outcome.status === 'tied') {
      rA.tied += 1;
      rB.tied += 1;
      rA.points += pointsSystem.tie;
      rB.points += pointsSystem.tie;
    } else if (outcome.winnerTeamId) {
      const wRow = rows.get(outcome.winnerTeamId);
      const lRow = rows.get(
        outcome.winnerTeamId === fix.teamAId ? fix.teamBId : fix.teamAId
      );
      if (wRow) {
        wRow.won += 1;
        wRow.points += pointsSystem.win;
      }
      if (lRow) {
        lRow.lost += 1;
        lRow.points += pointsSystem.loss;
      }
    }

    // NRR calculation: manual override scores first, otherwise linked match main innings
    const mr = fix.manualResult;
    if (
      mr &&
      mr.teamARuns !== undefined &&
      mr.teamBRuns !== undefined &&
      mr.teamAOvers !== undefined &&
      mr.teamBOvers !== undefined
    ) {
      const oA = mr.teamAAllOut ? tournament.settings.overs : mr.teamAOvers;
      const oB = mr.teamBAllOut ? tournament.settings.overs : mr.teamBOvers;
      applyScoreNRR(fix.teamAId, fix.teamBId, mr.teamARuns, oA, mr.teamBRuns, oB);
    } else if (linked && linked.innings.length >= 2) {
      const inn1 = deriveInningsState(
        linked.innings[0],
        getTeamById(linked, linked.innings[0].battingTeamId),
        getTeamById(linked, linked.innings[0].bowlingTeamId),
        linked.settings
      );
      const inn2 = deriveInningsState(
        linked.innings[1],
        getTeamById(linked, linked.innings[1].battingTeamId),
        getTeamById(linked, linked.innings[1].bowlingTeamId),
        linked.settings
      );
      const o1 = inn1.isAllOut ? inn1.maxOvers : inn1.legalBalls / 6;
      const o2 = inn2.isAllOut ? inn2.maxOvers : inn2.legalBalls / 6;
      applyScoreNRR(
        inn1.battingTeamId,
        inn2.battingTeamId,
        inn1.totalRuns,
        o1,
        inn2.totalRuns,
        o2
      );
    }
  }

  // Legacy support: include tournament-linked matches not bound to a specific fixture ID
  if (!groupId) {
    for (const match of matches) {
      if (match.tournamentId !== tournament.id || processedMatchIds.has(match.id)) continue;
      const res = deriveMatchResult(match);
      if (res.status === 'in_progress') continue;
      const rA = rows.get(match.teams[0].id);
      const rB = rows.get(match.teams[1].id);
      if (!rA || !rB) continue;
      rA.played += 1;
      rB.played += 1;
      if (res.status === 'no_result') {
        rA.noResult += 1;
        rB.noResult += 1;
        rA.points += pointsSystem.noResult;
        rB.points += pointsSystem.noResult;
      } else if (res.status === 'tied') {
        rA.tied += 1;
        rB.tied += 1;
        rA.points += pointsSystem.tie;
        rB.points += pointsSystem.tie;
      } else if (res.winnerTeamId) {
        const w = rows.get(res.winnerTeamId);
        const l = rows.get(
          res.winnerTeamId === match.teams[0].id ? match.teams[1].id : match.teams[0].id
        );
        if (w) {
          w.won += 1;
          w.points += pointsSystem.win;
        }
        if (l) {
          l.lost += 1;
          l.points += pointsSystem.loss;
        }
      }
      if (match.innings.length >= 2) {
        const inn1 = deriveInningsState(
          match.innings[0],
          getTeamById(match, match.innings[0].battingTeamId),
          getTeamById(match, match.innings[0].bowlingTeamId),
          match.settings
        );
        const inn2 = deriveInningsState(
          match.innings[1],
          getTeamById(match, match.innings[1].battingTeamId),
          getTeamById(match, match.innings[1].bowlingTeamId),
          match.settings
        );
        applyScoreNRR(
          inn1.battingTeamId,
          inn2.battingTeamId,
          inn1.totalRuns,
          inn1.isAllOut ? inn1.maxOvers : inn1.legalBalls / 6,
          inn2.totalRuns,
          inn2.isAllOut ? inn2.maxOvers : inn2.legalBalls / 6
        );
      }
    }
  }

  // Compute NRR
  const list = Array.from(rows.values()).map((r) => {
    const forRate = r.oversFor > 0 ? r.runsFor / r.oversFor : 0;
    const againstRate = r.oversAgainst > 0 ? r.runsAgainst / r.oversAgainst : 0;
    return {
      ...r,
      nrr: r.oversFor > 0 || r.oversAgainst > 0 ? forRate - againstRate : 0,
      isTiedOnCriteria: false,
    };
  });

  // Sort by Points -> NRR -> Head-to-Head -> Manual decision -> Name
  const manualOrder = tournament.manualTiebreakOrder?.[groupId ?? 'default'] ?? [];
  const manualRank = (teamId: string) => {
    const idx = manualOrder.indexOf(teamId);
    return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
  };

  // Pre-group by (points, nrr bucket) to compute exact head-to-head only among those tied
  const h2hScores = new Map<string, number>();
  const buckets = new Map<string, PointsTableRow[]>();
  for (const row of list) {
    const key = `${row.points}::${row.nrr.toFixed(6)}`;
    const b = buckets.get(key) ?? [];
    b.push(row);
    buckets.set(key, b);
  }
  for (const bucket of buckets.values()) {
    if (bucket.length > 1) {
      const tiedIds = new Set(bucket.map((r) => r.teamId));
      const h2h = computeHeadToHeadPoints(tiedIds, groupFixtures, matchMap, pointsSystem);
      for (const [id, score] of h2h.entries()) {
        h2hScores.set(id, score);
      }
    }
  }

  list.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (Math.abs(b.nrr - a.nrr) > 1e-6) return b.nrr - a.nrr;
    const ha = h2hScores.get(a.teamId) ?? 0;
    const hb = h2hScores.get(b.teamId) ?? 0;
    if (hb !== ha) return hb - ha;
    const ma = manualRank(a.teamId);
    const mb = manualRank(b.teamId);
    if (ma !== mb) return ma - mb;
    return a.teamName.localeCompare(b.teamName);
  });

  // Mark rows still deadlocked on points, NRR, and head-to-head so organiser knows manual order matters
  for (let i = 0; i < list.length; i++) {
    const curr = list[i];
    const prev = list[i - 1];
    const next = list[i + 1];
    const tiedWith = (other?: PointsTableRow) =>
      Boolean(
        other &&
          other.points === curr.points &&
          Math.abs(other.nrr - curr.nrr) <= 1e-6 &&
          (h2hScores.get(other.teamId) ?? 0) === (h2hScores.get(curr.teamId) ?? 0)
      );
    curr.isTiedOnCriteria = tiedWith(prev) || tiedWith(next);
  }

  return list;
}

/**
 * Checks whether any match in the tournament has already started or been decided.
 */
export function hasPlayedTournamentMatches(tournament: Tournament, matches: Match[]): boolean {
  const matchMap = new Map(matches.map((m) => [m.id, m]));
  return tournament.fixtures.some((f) => {
    if (f.isBye) return false;
    if (f.manualResult || f.completed || f.decisionWinnerTeamId) return true;
    if (f.matchId) {
      const m = matchMap.get(f.matchId);
      if (m && (m.status === 'completed' || m.innings.some((i) => i.events.length > 0))) {
        return true;
      }
    }
    return false;
  });
}

function resolvePlaceholderTeamId(
  placeholder: string | undefined,
  groups: TournamentGroup[],
  groupTables: Map<string, PointsTableRow[]>,
  completedGroupIds: Set<string>
): string | null {
  if (!placeholder) return null;
  for (const grp of groups) {
    if (!completedGroupIds.has(grp.id)) continue;
    const table = groupTables.get(grp.id);
    if (!table) continue;
    if (placeholder === `Winner ${grp.label}`) return table[0]?.teamId ?? null;
    if (placeholder === `Runner-up ${grp.label}`) return table[1]?.teamId ?? null;
    const escaped = grp.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = placeholder.match(new RegExp(`^(\\d+)(?:st|nd|rd|th) ${escaped}$`));
    if (match) {
      const rank = parseInt(match[1], 10);
      if (rank >= 1) return table[rank - 1]?.teamId ?? null;
    }
  }
  return null;
}

/**
 * Synchronizes group qualifiers into first-round knockout slots, advances winners (and SF losers
 * for 3rd-place matches) through the bracket, and flags any already-played knockout match whose
 * participants changed due to an edited upstream result.
 */
export function syncTournamentBracket(
  tournament: Tournament,
  matches: Match[],
  options?: { markEditedFrom?: string }
): Tournament {
  const matchMap = new Map(matches.map((m) => [m.id, m]));
  const fixtures = tournament.fixtures.map((f) => ({ ...f }));
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const superOverEnabled = tournament.settings.superOverForTies;

  const isFixturePlayed = (f: TournamentFixture) => {
    if (f.isBye) return false;
    if (f.manualResult || f.completed || f.decisionWinnerTeamId) return true;
    if (f.matchId) {
      const m = matchMap.get(f.matchId);
      if (m && (m.status === 'completed' || m.innings.some((i) => i.events.length > 0))) {
        return true;
      }
    }
    return false;
  };

  // 1. Update group qualification into round-1 knockout placeholders (Format A)
  if (tournament.groups && tournament.groups.length > 0) {
    const groupTables = new Map<string, PointsTableRow[]>();
    const completedGroupIds = new Set<string>();

    for (const grp of tournament.groups) {
      const grpMatches = fixtures.filter((f) => f.round === 'group' && f.groupId === grp.id && !f.isBye);
      const allDone =
        grpMatches.length > 0 &&
        grpMatches.every((f) => {
          const out = resolveFixtureOutcome(f, f.matchId ? matchMap.get(f.matchId) : null, superOverEnabled);
          return out.status === 'completed' || out.status === 'tied' || out.status === 'no_result';
        });
      if (allDone) {
        completedGroupIds.add(grp.id);
        groupTables.set(grp.id, calculatePointsTable(tournament, matches, grp.id));
      }
    }

    const koRound1 = fixtures.filter((f) => f.round !== 'group' && f.roundNumber === 1);
    for (const fix of koRound1) {
      const nextA = fix.placeholderA
        ? resolvePlaceholderTeamId(fix.placeholderA, tournament.groups, groupTables, completedGroupIds)
        : fix.teamAId;
      const nextB = fix.placeholderB
        ? resolvePlaceholderTeamId(fix.placeholderB, tournament.groups, groupTables, completedGroupIds)
        : fix.teamBId;

      if (fix.placeholderA && nextA && nextA !== fix.teamAId) {
        if (isFixturePlayed(fix) && fix.teamAId) {
          fix.affectedByEdit = true;
          fix.affectedReason = `Group standings changed (${fix.placeholderA} is now updated).`;
        } else {
          fix.teamAId = nextA;
        }
      }
      if (fix.placeholderB && nextB && nextB !== fix.teamBId) {
        if (isFixturePlayed(fix) && fix.teamBId) {
          fix.affectedByEdit = true;
          fix.affectedReason = `Group standings changed (${fix.placeholderB} is now updated).`;
        } else {
          fix.teamBId = nextB;
        }
      }
    }
  }

  // 2. Refresh fixture completion/winner/loser & propagate through knockout bracket in round order
  const knockoutFixtures = fixtures
    .filter((f) => f.round !== 'group')
    .sort((a, b) => (a.roundNumber ?? 0) - (b.roundNumber ?? 0));

  for (const fix of fixtures.filter((f) => f.round === 'group' && !f.isBye)) {
    const out = resolveFixtureOutcome(fix, fix.matchId ? matchMap.get(fix.matchId) : null, superOverEnabled);
    fix.completed = out.status === 'completed' || out.status === 'tied' || out.status === 'no_result';
    fix.winnerTeamId = out.winnerTeamId;
    fix.loserTeamId = out.loserTeamId;
  }

  // Legacy tournament support: if final has no nextFixtureId links on semi-finals, wire them virtually
  const legacySF1 = knockoutFixtures.find((f) => f.round === 'semi_final' && f.label === 'Semi-Final 1' && !f.nextFixtureId);
  const legacySF2 = knockoutFixtures.find((f) => f.round === 'semi_final' && f.label === 'Semi-Final 2' && !f.nextFixtureId);
  const legacyFinal = knockoutFixtures.find((f) => f.round === 'final');
  if (legacySF1 && legacyFinal) {
    legacySF1.nextFixtureId = legacyFinal.id;
    legacySF1.nextSlot = 'A';
  }
  if (legacySF2 && legacyFinal) {
    legacySF2.nextFixtureId = legacyFinal.id;
    legacySF2.nextSlot = 'B';
  }

  for (const fix of knockoutFixtures) {
    const out = resolveFixtureOutcome(fix, fix.matchId ? matchMap.get(fix.matchId) : null, superOverEnabled);
    fix.completed =
      fix.isBye ||
      out.status === 'completed' ||
      out.decisionApplied ||
      ((out.status === 'tied' || out.status === 'no_result') && !out.needsOrganiserDecision);
    fix.winnerTeamId = out.winnerTeamId;
    fix.loserTeamId = out.loserTeamId;

    // Advance winner
    if (fix.nextFixtureId && fix.nextSlot) {
      const target = byId.get(fix.nextFixtureId);
      if (target) {
        const currentVal = fix.nextSlot === 'A' ? target.teamAId : target.teamBId;
        if (out.winnerTeamId && out.winnerTeamId !== currentVal) {
          if (isFixturePlayed(target) && currentVal) {
            target.affectedByEdit = true;
            target.affectedReason = `Winner of ${fix.label} changed after this match was already played.`;
          } else {
            if (fix.nextSlot === 'A') target.teamAId = out.winnerTeamId;
            else target.teamBId = out.winnerTeamId;
          }
        } else if (!out.winnerTeamId && currentVal && options?.markEditedFrom === fix.id) {
          if (isFixturePlayed(target)) {
            target.affectedByEdit = true;
            target.affectedReason = `Result of ${fix.label} was changed or cleared.`;
          } else {
            if (fix.nextSlot === 'A') target.teamAId = null;
            else target.teamBId = null;
          }
        }
      }
    }

    // Advance loser (3rd-place match)
    if (fix.loserNextFixtureId && fix.loserNextSlot) {
      const target = byId.get(fix.loserNextFixtureId);
      if (target) {
        const currentVal = fix.loserNextSlot === 'A' ? target.teamAId : target.teamBId;
        if (out.loserTeamId && out.loserTeamId !== currentVal) {
          if (isFixturePlayed(target) && currentVal) {
            target.affectedByEdit = true;
            target.affectedReason = `Loser of ${fix.label} changed after this match was already played.`;
          } else {
            if (fix.loserNextSlot === 'A') target.teamAId = out.loserTeamId;
            else target.teamBId = out.loserTeamId;
          }
        } else if (!out.loserTeamId && currentVal && options?.markEditedFrom === fix.id) {
          if (isFixturePlayed(target)) {
            target.affectedByEdit = true;
            target.affectedReason = `Result of ${fix.label} was changed or cleared.`;
          } else {
            if (fix.loserNextSlot === 'A') target.teamAId = null;
            else target.teamBId = null;
          }
        }
      }
    }
  }

  return { ...tournament, fixtures };
}

export function calculateTournamentLeaderboards(
  tournament: Tournament,
  matches: Match[]
): { batters: LeaderboardBatter[]; bowlers: LeaderboardBowler[] } {
  const battersMap = new Map<string, LeaderboardBatter>();
  const bowlersMap = new Map<string, LeaderboardBowler>();

  const tournamentMatches = matches.filter((m) => m.tournamentId === tournament.id);

  for (const match of tournamentMatches) {
    const mainInnings = match.innings.filter((i) => !i.isSuperOver);
    for (const inn of mainInnings) {
      const battingTeam = getTeamById(match, inn.battingTeamId);
      const bowlingTeam = getTeamById(match, inn.bowlingTeamId);
      const state = deriveInningsState(inn, battingTeam, bowlingTeam, match.settings);

      for (const b of state.battingStats) {
        if (b.balls === 0 && b.runs === 0 && b.status === 'did_not_bat') continue;
        const key = `${battingTeam.id}::${b.playerId}`;
        const existing = battersMap.get(key) ?? {
          playerId: b.playerId,
          playerName: b.name,
          teamId: battingTeam.id,
          teamName: battingTeam.name,
          innings: 0,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          highestScore: 0,
          highestNotOut: false,
          dismissals: 0,
          average: null,
          strikeRate: 0,
        };
        existing.playerName = b.name;
        existing.innings += 1;
        existing.runs += b.runs;
        existing.balls += b.balls;
        existing.fours += b.fours;
        existing.sixes += b.sixes;
        if (b.status === 'out') existing.dismissals += 1;
        if (
          b.runs > existing.highestScore ||
          (b.runs === existing.highestScore && b.status !== 'out' && !existing.highestNotOut)
        ) {
          existing.highestScore = b.runs;
          existing.highestNotOut = b.status !== 'out';
        }
        battersMap.set(key, existing);
      }

      for (const bw of state.bowlingStats) {
        if (bw.legalBalls === 0 && bw.runs === 0 && bw.wides === 0 && bw.noBalls === 0) continue;
        const key = `${bowlingTeam.id}::${bw.playerId}`;
        const existing = bowlersMap.get(key) ?? {
          playerId: bw.playerId,
          playerName: bw.name,
          teamId: bowlingTeam.id,
          teamName: bowlingTeam.name,
          innings: 0,
          legalBalls: 0,
          oversText: '0.0',
          maidens: 0,
          runs: 0,
          wickets: 0,
          economy: 0,
          bestWickets: -1,
          bestRuns: 9999,
        };
        existing.playerName = bw.name;
        existing.innings += 1;
        existing.legalBalls += bw.legalBalls;
        existing.maidens += bw.maidens;
        existing.runs += bw.runs;
        existing.wickets += bw.wickets;
        if (
          bw.wickets > existing.bestWickets ||
          (bw.wickets === existing.bestWickets && bw.runs < existing.bestRuns)
        ) {
          existing.bestWickets = bw.wickets;
          existing.bestRuns = bw.runs;
        }
        bowlersMap.set(key, existing);
      }
    }
  }

  const batters = Array.from(battersMap.values())
    .map((b) => ({
      ...b,
      average: b.dismissals > 0 ? b.runs / b.dismissals : null,
      strikeRate: b.balls > 0 ? (b.runs / b.balls) * 100 : 0,
    }))
    .sort((a, b) => {
      if (b.runs !== a.runs) return b.runs - a.runs;
      return b.strikeRate - a.strikeRate;
    });

  const bowlers = Array.from(bowlersMap.values())
    .map((bw) => ({
      ...bw,
      oversText: formatOvers(bw.legalBalls),
      economy: bw.legalBalls > 0 ? (bw.runs / bw.legalBalls) * 6 : 0,
      bestWickets: Math.max(0, bw.bestWickets),
      bestRuns: bw.bestRuns === 9999 ? 0 : bw.bestRuns,
    }))
    .sort((a, b) => {
      if (b.wickets !== a.wickets) return b.wickets - a.wickets;
      return a.economy - b.economy;
    });

  return { batters, bowlers };
}

export function formatNRR(nrr: number): string {
  const sign = nrr >= 0 ? '+' : '';
  return `${sign}${nrr.toFixed(3)}`;
}

export interface BoundaryTotals {
  fours: number;
  sixes: number;
}

export function calculateMatchBoundaryTotals(match: Match): BoundaryTotals {
  let fours = 0;
  let sixes = 0;
  for (const inn of match.innings) {
    for (const ev of inn.events) {
      if (ev.kind !== 'ball') continue;
      const b = getBallBreakdown(ev, match.settings);
      if (b.isFour) fours += 1;
      if (b.isSix) sixes += 1;
    }
  }
  return { fours, sixes };
}

export function calculateTournamentBoundaryTotals(
  tournamentId: string,
  matches: Match[]
): BoundaryTotals {
  let fours = 0;
  let sixes = 0;
  for (const m of matches) {
    if (m.tournamentId !== tournamentId) continue;
    const t = calculateMatchBoundaryTotals(m);
    fours += t.fours;
    sixes += t.sixes;
  }
  return { fours, sixes };
}

