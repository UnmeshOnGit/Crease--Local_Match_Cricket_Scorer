import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { Match, Tournament } from '../engine/types';
import {
  clearSyncCaches,
  trackListener,
  unsubscribeAllListeners,
  validateOwnerAccess,
} from './firestoreSync';
import {
  addVenue,
  clearGuestStorage,
  clearScopedStorage,
  clearUnclaimedLegacyData,
  DEFAULT_VENUES,
  deleteMatch,
  loadActiveMatchId,
  loadGuestDataForImport,
  loadMatches,
  loadTournaments,
  loadUnclaimedLegacyData,
  loadVenues,
  saveActiveMatchId,
  setStorageScope,
  upsertMatch,
  upsertTournament,
} from './storage';

// Lightweight in-memory localStorage mock for Node test runner
function installMockLocalStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  return store;
}

function makeMatch(id: string, teamA: string, teamB: string): Match {
  const now = Date.now();
  return {
    id,
    createdAt: now,
    updatedAt: now,
    venue: 'Main Oval',
    dateISO: '2026-12-25',
    teams: [
      { id: `${id}_a`, name: teamA, shortName: 'TMA', players: [] },
      { id: `${id}_b`, name: teamB, shortName: 'TMB', players: [] },
    ],
    settings: {
      overs: 10,
      maxOversPerBowler: 2,
      freeHitEnabled: true,
      widePenaltyRuns: 1,
      noBallPenaltyRuns: 1,
      superOverForTies: true,
    },
    toss: { winnerTeamId: `${id}_a`, decision: 'bat' },
    innings: [],
    status: 'setup',
    activeInningsIndex: 0,
  };
}

function makeTournament(id: string, name: string): Tournament {
  return {
    id,
    name,
    createdAt: Date.now(),
    venue: 'Main Oval',
    settings: {
      overs: 10,
      maxOversPerBowler: 2,
      freeHitEnabled: true,
      widePenaltyRuns: 1,
      noBallPenaltyRuns: 1,
      superOverForTies: true,
    },
    doubleRoundRobin: false,
    teams: [],
    fixtures: [],
  };
}

test('Account A and Account B localStorage data are strictly isolated by uid', () => {
  installMockLocalStorage();
  const uidA = 'user_alpha_123';
  const uidB = 'user_beta_456';

  // Account A writes match, tournament, venue, activeMatchId
  setStorageScope(uidA);
  upsertMatch(makeMatch('m_alpha', 'Alpha CC', 'Rivals'), uidA);
  upsertTournament(makeTournament('t_alpha', 'Alpha Cup'), uidA);
  addVenue('Alpha Ground', uidA);
  saveActiveMatchId('m_alpha', uidA);

  // Account B reads completely empty / default data (cannot see Account A)
  setStorageScope(uidB);
  assert.equal(loadMatches(uidB).length, 0);
  assert.equal(loadTournaments(uidB).length, 0);
  assert.deepEqual(loadVenues(uidB), DEFAULT_VENUES);
  assert.equal(loadActiveMatchId(uidB), null);

  // Account B cannot edit or delete Account A's match via its own scope
  upsertMatch(makeMatch('m_beta', 'Beta XI', 'Tigers'), uidB);
  deleteMatch('m_alpha', uidB);
  assert.equal(loadMatches(uidA).length, 1);
  assert.equal(loadMatches(uidA)[0].id, 'm_alpha');
  assert.equal(loadMatches(uidB).length, 1);
  assert.equal(loadMatches(uidB)[0].id, 'm_beta');

  // Clearing Account A on logout leaves Account B completely untouched
  clearScopedStorage(uidA);
  assert.equal(loadMatches(uidA).length, 0);
  assert.equal(loadMatches(uidB).length, 1);
  assert.equal(loadMatches(uidB)[0].id, 'm_beta');
});

test('Guest demo data stays strictly separate from signed-in accounts', () => {
  installMockLocalStorage();
  const uidA = 'user_alpha_123';

  upsertMatch(makeMatch('sample_guest', 'Guest CC', 'Demo XI'), 'guest');
  upsertMatch(makeMatch('m_alpha', 'Alpha CC', 'Omega CC'), uidA);

  assert.equal(loadMatches(uidA).some((m) => m.id === 'sample_guest'), false);
  assert.equal(loadMatches('guest').some((m) => m.id === 'm_alpha'), false);

  const guestImport = loadGuestDataForImport();
  assert.ok(guestImport);
  assert.equal(guestImport.source, 'guest');
  assert.equal(guestImport.matches.length, 1);
  assert.equal(guestImport.matches[0].id, 'sample_guest');

  clearGuestStorage();
  assert.equal(loadGuestDataForImport(), null);
  assert.equal(loadMatches(uidA).length, 1);
});

test('Signed-out scope returns empty data and refuses writes', () => {
  installMockLocalStorage();
  setStorageScope(null);
  upsertMatch(makeMatch('m_anon', 'NoOne', 'Nobody'));
  assert.equal(loadMatches().length, 0);
  assert.equal(loadTournaments().length, 0);
  assert.equal(loadActiveMatchId(), null);
});

test('Unclaimed legacy data never includes Account A scoped records and clears after claim', () => {
  const store = installMockLocalStorage();
  const uidA = 'user_alpha_123';
  const uidB = 'user_beta_456';

  // Account A's private data is in uid-scoped keys
  upsertMatch(makeMatch('m_alpha_private', 'Alpha CC', 'Private XI'), uidA);

  // Pre-isolation legacy unclaimed match exists
  store.set('crease_matches_v1', JSON.stringify([makeMatch('m_legacy', 'Legacy A', 'Legacy B')]));

  const unclaimedForA = loadUnclaimedLegacyData();
  assert.ok(unclaimedForA);
  assert.equal(unclaimedForA.matches.length, 1);
  assert.equal(unclaimedForA.matches[0].id, 'm_legacy');
  // Account A's scoped data is NOT in unclaimed bucket
  assert.equal(unclaimedForA.matches.some((m) => m.id === 'm_alpha_private'), false);

  // After Account A confirms import & claims it, legacy bucket is cleared so Account B never sees it
  clearUnclaimedLegacyData();
  assert.equal(loadUnclaimedLegacyData(), null);
  assert.equal(loadMatches(uidB).length, 0);
});

test('Ownership guard rejects Account A reading, editing, or deleting Account B data', () => {
  const accountA = 'uid_account_A';
  const accountB = 'uid_account_B';

  // Signed-in A can access own uid
  assert.doesNotThrow(() => validateOwnerAccess(accountA, accountA));

  // Unauthenticated cannot access any uid
  assert.throws(() => validateOwnerAccess(null, accountA), /Authentication required/);
  assert.throws(() => validateOwnerAccess(undefined, accountB), /Authentication required/);

  // Account A cannot access Account B's uid
  assert.throws(() => validateOwnerAccess(accountA, accountB), /Permission denied/);

  // Account B cannot access Account A's uid
  assert.throws(() => validateOwnerAccess(accountB, accountA), /Permission denied/);

  // Reject invalid/empty/path-traversal uids
  assert.throws(() => validateOwnerAccess(accountA, ''), /Invalid user identifier/);
  assert.throws(() => validateOwnerAccess(accountA, '../shares/abc'), /Invalid user identifier/);
});

test('Logout cleanup unsubscribes all active listeners and clears caches', () => {
  let unsubCount = 0;
  trackListener(() => {
    unsubCount += 1;
  });
  trackListener(() => {
    unsubCount += 1;
  });
  unsubscribeAllListeners();
  clearSyncCaches();
  assert.equal(unsubCount, 2);
});

test('Firestore security rules enforce strict request.auth.uid == userId and contain no open rules', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Must NEVER contain open test-mode rules
  assert.equal(/if\s+true\s*;/.test(rules), false, 'Found forbidden open "if true" rule!');

  // Must have global default deny
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/);

  // Must define isOwner verifying auth.uid == userId
  assert.match(rules, /function\s+isOwner\(userId\)\s*\{\s*return\s+isSignedIn\(\)\s*&&\s*request\.auth\.uid\s*==\s*userId;/);

  // Every private collection block must exist and enforce isOwner(userId)
  const requiredSubcollections = [
    'match /users/{userId}',
    'match /private/{docId}',
    'match /teams/{teamId}',
    'match /players/{playerId}',
    'match /venues/{venueId}',
    'match /tournaments/{tournamentId}',
    'match /matches/{matchId}',
    'match /deliveries/{deliveryId}',
  ];
  for (const block of requiredSubcollections) {
    assert.ok(rules.includes(block), `Missing rule block: ${block}`);
  }

  // Shares collection must disallow list, forbid PII fields, and require ownerId == request.auth.uid for writes
  const sharesSection = rules.slice(rules.indexOf('match /shares/{shareId}'));
  assert.match(sharesSection, /allow\s+list:\s*if\s+false;/);
  assert.match(sharesSection, /allow\s+get:\s*if\s+isValidId\(shareId\);/);
  assert.match(sharesSection, /incoming\(\)\.ownerId\s*==\s*request\.auth\.uid/);
  assert.match(sharesSection, /existing\(\)\.ownerId\s*==\s*request\.auth\.uid/);
  assert.ok(rules.includes("!('email' in data)"));
  assert.ok(rules.includes("!('ownerEmail' in data)"));
  assert.ok(rules.includes("!('password' in data)"));
  assert.ok(rules.includes("!('phone' in data)"));

  // Tournament shares collection must disallow list, forbid PII fields, and require ownerId == request.auth.uid for writes
  const tSharesIdx = rules.indexOf('match /tournamentShares/{shareId}');
  assert.ok(tSharesIdx > -1, 'Missing rule block: match /tournamentShares/{shareId}');
  const tSharesSection = rules.slice(tSharesIdx);
  assert.match(tSharesSection, /allow\s+list:\s*if\s+false;/);
  assert.match(tSharesSection, /allow\s+get:\s*if\s+isValidId\(shareId\);/);
  assert.match(tSharesSection, /incoming\(\)\.ownerId\s*==\s*request\.auth\.uid/);
  assert.match(tSharesSection, /existing\(\)\.ownerId\s*==\s*request\.auth\.uid/);
});
