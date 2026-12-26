import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { deriveMatchResult } from '../engine/rules';
import { InningsRecord, Match, MatchEvent, Tournament } from '../engine/types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { uid } from './storage';

export type SyncState = 'saved' | 'syncing' | 'offline';

type SyncListener = (state: SyncState) => void;
const syncListeners = new Set<SyncListener>();
let pendingOperations = 0;
let networkOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

// Registry of every active Firestore listener so logout/account-switch unsubscribes all cleanly
const activeFirestoreListeners = new Set<Unsubscribe>();

export function trackListener(unsub: Unsubscribe): Unsubscribe {
  activeFirestoreListeners.add(unsub);
  return () => {
    activeFirestoreListeners.delete(unsub);
    unsub();
  };
}

export function unsubscribeAllListeners(): void {
  activeFirestoreListeners.forEach((unsub) => {
    try {
      unsub();
    } catch {
      // Ignore cleanup errors
    }
  });
  activeFirestoreListeners.clear();
}

export function getPendingWriteCount(): number {
  return pendingOperations;
}

function emitSyncState() {
  const next: SyncState = !networkOnline
    ? 'offline'
    : pendingOperations > 0
    ? 'syncing'
    : 'saved';
  syncListeners.forEach((fn) => fn(next));
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    networkOnline = true;
    emitSyncState();
  });
  window.addEventListener('offline', () => {
    networkOnline = false;
    emitSyncState();
  });
}

export function subscribeSyncState(listener: SyncListener): () => void {
  syncListeners.add(listener);
  emitSyncState();
  return () => {
    syncListeners.delete(listener);
  };
}

async function trackWrite<T>(fn: () => Promise<T>): Promise<T> {
  pendingOperations += 1;
  emitSyncState();
  try {
    return await fn();
  } finally {
    pendingOperations = Math.max(0, pendingOperations - 1);
    emitSyncState();
  }
}

/**
 * Pure ownership guard verifying that a caller only targets the signed-in user's uid.
 */
export function validateOwnerAccess(currentUid: string | null | undefined, targetUid: string): void {
  if (!currentUid) {
    throw new Error('Authentication required to access private user data.');
  }
  if (!targetUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
    throw new Error('Invalid user identifier.');
  }
  if (currentUid !== targetUid) {
    throw new Error('Permission denied: cannot access another account’s data.');
  }
}

function assertCurrentUserUid(targetUid: string): void {
  validateOwnerAccess(auth.currentUser?.uid, targetUid);
}

const DEVICE_ID_KEY = 'crease_device_id_v1';
export const SCORING_LOCK_TTL_MS = 5 * 60 * 1000;

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const created = uid('dev');
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return uid('dev');
  }
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS device';
  if (/Android/i.test(ua)) return 'Android device';
  if (/Mac/i.test(ua)) return 'Mac browser';
  if (/Windows/i.test(ua)) return 'Windows browser';
  return 'Web browser';
}

export interface ScoringLockInfo {
  scoringDeviceId?: string;
  scoringDeviceLabel?: string;
  scoringLockAtMs?: number;
  shareId?: string;
}

export function isLockedByOtherDevice(
  lock: ScoringLockInfo | null | undefined,
  myDeviceId: string
): boolean {
  if (!lock?.scoringDeviceId || lock.scoringDeviceId === myDeviceId) return false;
  if (!lock.scoringLockAtMs) return false;
  return Date.now() - lock.scoringLockAtMs < SCORING_LOCK_TTL_MS;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function safeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || uid('doc');
}

function buildMatchMeta(match: Match): Record<string, unknown> {
  const stripped = stripUndefined({
    ...match,
    innings: match.innings.map((inn) => ({
      ...inn,
      events: [],
    })),
  });
  return stripped as unknown as Record<string, unknown>;
}

function buildMatchTitle(match: Match): string {
  return `${match.teams[0].name} vs ${match.teams[1].name}`.slice(0, 160);
}

function isNetworkOfflineError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('offline') || msg.includes('unavailable') || msg.includes('network');
}

// Per-uid scoped cache of cloud doc IDs known to exist (keys are `${userId}::${docId}`)
const knownCloudMatches = new Set<string>();
const knownCloudTournaments = new Set<string>();

function cacheKey(userId: string, docId: string): string {
  return `${userId}::${docId}`;
}

export function clearSyncCaches(): void {
  knownCloudMatches.clear();
  knownCloudTournaments.clear();
}

export async function upsertUserProfile(user: User): Promise<void> {
  assertCurrentUserUid(user.uid);
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/account`;
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Scorer').slice(0, 120);
  const deviceId = getOrCreateDeviceId();

  await trackWrite(async () => {
    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const payload: Record<string, unknown> = {
          ownerId: user.uid,
          displayName,
          activeDeviceId: deviceId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (user.photoURL) payload.photoURL = user.photoURL.slice(0, 500);
        await setDoc(userRef, payload);
      } else {
        const updates: Record<string, unknown> = {
          displayName,
          activeDeviceId: deviceId,
          updatedAt: serverTimestamp(),
        };
        if (user.photoURL) updates.photoURL = user.photoURL.slice(0, 500);
        await updateDoc(userRef, updates);
      }
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
    }

    if (user.email) {
      try {
        const privRef = doc(db, 'users', user.uid, 'private', 'account');
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            ownerId: user.uid,
            email: user.email.slice(0, 254),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(privRef, {
            email: user.email.slice(0, 254),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        if (!isNetworkOfflineError(error)) {
          handleFirestoreError(error, OperationType.WRITE, privatePath);
        }
      }
    }
  });
}

async function syncTeamsAndPlayers(userId: string, match: Match): Promise<void> {
  assertCurrentUserUid(userId);
  const batch = writeBatch(db);
  for (const team of match.teams) {
    const teamDocId = safeDocId(team.id);
    const teamRef = doc(db, 'users', userId, 'teams', teamDocId);
    batch.set(
      teamRef,
      {
        ownerId: userId,
        name: (team.name || 'Team').slice(0, 80),
        shortName: (team.shortName || 'TM').slice(0, 12),
        playerCount: Math.min(11, Math.max(0, team.players.length)),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    for (const player of team.players.slice(0, 11)) {
      const pRef = doc(db, 'users', userId, 'players', safeDocId(`${team.id}_${player.id}`));
      batch.set(
        pRef,
        {
          ownerId: userId,
          teamId: teamDocId,
          name: (player.name || 'Player').slice(0, 80),
          isCaptain: Boolean(player.isCaptain),
          isWicketkeeper: Boolean(player.isWicketkeeper),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  }
  await batch.commit();
}

export async function saveVenueToCloud(userId: string, venueName: string): Promise<void> {
  assertCurrentUserUid(userId);
  const trimmed = venueName.trim().slice(0, 120);
  if (!trimmed) return;
  const venueId = safeDocId(trimmed.toLowerCase());
  const path = `users/${userId}/venues/${venueId}`;
  await trackWrite(async () => {
    try {
      const vRef = doc(db, 'users', userId, 'venues', venueId);
      const snap = await getDoc(vRef);
      if (!snap.exists()) {
        await setDoc(vRef, {
          ownerId: userId,
          name: trimmed,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }
  });
}

export async function loadCloudVenues(userId: string): Promise<string[]> {
  assertCurrentUserUid(userId);
  const path = `users/${userId}/venues`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'venues'));
    return snap.docs
      .map((d) => String((d.data() as { name?: string }).name || ''))
      .filter(Boolean);
  } catch (error) {
    if (isNetworkOfflineError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMatchToCloud(
  userId: string,
  match: Match,
  options?: { claimLock?: boolean; syncAllDeliveries?: boolean }
): Promise<void> {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(match.id);
  const cKey = cacheKey(userId, matchDocId);
  const path = `users/${userId}/matches/${matchDocId}`;
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();

  await trackWrite(async () => {
    try {
      const matchRef = doc(db, 'users', userId, 'matches', matchDocId);
      let exists = knownCloudMatches.has(cKey);
      if (!exists) {
        const snap = await getDoc(matchRef);
        exists = snap.exists();
        if (exists) knownCloudMatches.add(cKey);
      }

      const meta = buildMatchMeta(match);
      const lockFields = options?.claimLock
        ? {
            scoringDeviceId: deviceId,
            scoringDeviceLabel: deviceLabel,
            scoringLockAtMs: Date.now(),
          }
        : {};

      if (!exists) {
        await setDoc(matchRef, {
          ownerId: userId,
          title: buildMatchTitle(match),
          venue: (match.venue || '').slice(0, 120),
          dateISO: (match.dateISO || '').slice(0, 20),
          status: match.status,
          activeInningsIndex: match.activeInningsIndex,
          meta,
          ...lockFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownCloudMatches.add(cKey);
      } else {
        await updateDoc(matchRef, {
          title: buildMatchTitle(match),
          venue: (match.venue || '').slice(0, 120),
          dateISO: (match.dateISO || '').slice(0, 20),
          status: match.status,
          activeInningsIndex: match.activeInningsIndex,
          meta,
          ...lockFields,
          updatedAt: serverTimestamp(),
        });
      }

      if (options?.syncAllDeliveries) {
        const deliveriesCol = collection(db, 'users', userId, 'matches', matchDocId, 'deliveries');
        const ops: Array<{ id: string; data: Record<string, unknown> }> = [];
        match.innings.forEach((inn, innIdx) => {
          inn.events.forEach((ev, seq) => {
            const delivId = safeDocId(`${innIdx}_${ev.id}`);
            ops.push({
              id: delivId,
              data: {
                ownerId: userId,
                inningsIndex: innIdx,
                sequence: seq,
                eventId: ev.id.slice(0, 128),
                kind: ev.kind.slice(0, 32),
                event: stripUndefined(ev) as unknown as Record<string, unknown>,
                createdAt: serverTimestamp(),
              },
            });
          });
        });

        for (let i = 0; i < ops.length; i += 400) {
          const chunk = ops.slice(i, i + 400);
          const batch = writeBatch(db);
          for (const op of chunk) {
            batch.set(doc(deliveriesCol, op.id), op.data);
          }
          await batch.commit();
        }

        syncTeamsAndPlayers(userId, match).catch(() => {});
      }
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
  });
}

export async function appendDeliveryToCloud(
  userId: string,
  match: Match,
  inningsIndex: number,
  sequence: number,
  event: MatchEvent
): Promise<void> {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(match.id);
  const cKey = cacheKey(userId, matchDocId);
  const delivId = safeDocId(`${inningsIndex}_${event.id}`);
  const path = `users/${userId}/matches/${matchDocId}/deliveries/${delivId}`;

  await trackWrite(async () => {
    try {
      const matchRef = doc(db, 'users', userId, 'matches', matchDocId);
      const delivRef = doc(db, 'users', userId, 'matches', matchDocId, 'deliveries', delivId);
      const deviceId = getOrCreateDeviceId();
      const deviceLabel = getDeviceLabel();

      const batch = writeBatch(db);
      if (!knownCloudMatches.has(cKey)) {
        const snap = await getDoc(matchRef);
        if (!snap.exists()) {
          batch.set(matchRef, {
            ownerId: userId,
            title: buildMatchTitle(match),
            venue: (match.venue || '').slice(0, 120),
            dateISO: (match.dateISO || '').slice(0, 20),
            status: match.status,
            activeInningsIndex: match.activeInningsIndex,
            meta: buildMatchMeta(match),
            scoringDeviceId: deviceId,
            scoringDeviceLabel: deviceLabel,
            scoringLockAtMs: Date.now(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(matchRef, {
            title: buildMatchTitle(match),
            venue: (match.venue || '').slice(0, 120),
            dateISO: (match.dateISO || '').slice(0, 20),
            status: match.status,
            activeInningsIndex: match.activeInningsIndex,
            meta: buildMatchMeta(match),
            scoringDeviceId: deviceId,
            scoringDeviceLabel: deviceLabel,
            scoringLockAtMs: Date.now(),
            updatedAt: serverTimestamp(),
          });
        }
        knownCloudMatches.add(cKey);
      } else {
        batch.update(matchRef, {
          title: buildMatchTitle(match),
          venue: (match.venue || '').slice(0, 120),
          dateISO: (match.dateISO || '').slice(0, 20),
          status: match.status,
          activeInningsIndex: match.activeInningsIndex,
          meta: buildMatchMeta(match),
          scoringDeviceId: deviceId,
          scoringDeviceLabel: deviceLabel,
          scoringLockAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(delivRef, {
        ownerId: userId,
        inningsIndex,
        sequence,
        eventId: event.id.slice(0, 128),
        kind: event.kind.slice(0, 32),
        event: stripUndefined(event) as unknown as Record<string, unknown>,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }
  });
}

export async function deleteDeliveryFromCloud(
  userId: string,
  match: Match,
  inningsIndex: number,
  removedEventId: string
): Promise<void> {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(match.id);
  const delivId = safeDocId(`${inningsIndex}_${removedEventId}`);
  const path = `users/${userId}/matches/${matchDocId}/deliveries/${delivId}`;

  await trackWrite(async () => {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', userId, 'matches', matchDocId, 'deliveries', delivId));
      batch.update(doc(db, 'users', userId, 'matches', matchDocId), {
        status: match.status,
        activeInningsIndex: match.activeInningsIndex,
        meta: buildMatchMeta(match),
        scoringDeviceId: getOrCreateDeviceId(),
        scoringDeviceLabel: getDeviceLabel(),
        scoringLockAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  });
}

export async function loadCloudMatches(userId: string): Promise<Match[]> {
  assertCurrentUserUid(userId);
  const path = `users/${userId}/matches`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'matches'));
    const reconstructed: Match[] = [];

    for (const d of snap.docs) {
      knownCloudMatches.add(cacheKey(userId, d.id));
      const data = d.data() as { meta?: Match; shareId?: string };
      if (!data.meta || !Array.isArray(data.meta.innings)) continue;

      const delivSnap = await getDocs(
        collection(db, 'users', userId, 'matches', d.id, 'deliveries')
      );
      const eventsByInnings = new Map<number, Array<{ seq: number; event: MatchEvent }>>();
      delivSnap.forEach((delivDoc) => {
        const dd = delivDoc.data() as {
          inningsIndex: number;
          sequence: number;
          event: MatchEvent;
        };
        if (!dd.event || typeof dd.inningsIndex !== 'number') return;
        const arr = eventsByInnings.get(dd.inningsIndex) ?? [];
        arr.push({ seq: dd.sequence ?? 0, event: dd.event });
        eventsByInnings.set(dd.inningsIndex, arr);
      });

      const innings: InningsRecord[] = data.meta.innings.map((inn, idx) => {
        const arr = eventsByInnings.get(idx) ?? [];
        arr.sort((a, b) => a.seq - b.seq);
        return {
          ...inn,
          events: arr.map((x) => x.event),
        };
      });

      reconstructed.push({
        ...data.meta,
        innings,
      });
    }

    reconstructed.sort((a, b) => b.updatedAt - a.updatedAt);
    return reconstructed;
  } catch (error) {
    if (isNetworkOfflineError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteMatchFromCloud(userId: string, matchId: string): Promise<void> {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(matchId);
  const cKey = cacheKey(userId, matchDocId);
  const path = `users/${userId}/matches/${matchDocId}`;
  await trackWrite(async () => {
    try {
      const matchRef = doc(db, 'users', userId, 'matches', matchDocId);
      const matchSnap = await getDoc(matchRef);
      const shareId = matchSnap.exists()
        ? (matchSnap.data() as { shareId?: string }).shareId
        : undefined;
      if (shareId) {
        await deleteDoc(doc(db, 'shares', safeDocId(shareId))).catch(() => {});
      }

      const delivSnap = await getDocs(
        collection(db, 'users', userId, 'matches', matchDocId, 'deliveries')
      );
      const docsToDelete = delivSnap.docs.map((d) => d.ref);
      for (let i = 0; i < docsToDelete.length; i += 400) {
        const batch = writeBatch(db);
        for (const ref of docsToDelete.slice(i, i + 400)) {
          batch.delete(ref);
        }
        await batch.commit();
      }
      await deleteDoc(matchRef);
      knownCloudMatches.delete(cKey);
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  });
}

// Single-device scoring lock
export async function claimScoringLock(userId: string, matchId: string): Promise<void> {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(matchId);
  const path = `users/${userId}/matches/${matchDocId}`;
  try {
    const matchRef = doc(db, 'users', userId, 'matches', matchDocId);
    const snap = await getDoc(matchRef);
    if (!snap.exists()) return;
    knownCloudMatches.add(cacheKey(userId, matchDocId));
    await updateDoc(matchRef, {
      scoringDeviceId: getOrCreateDeviceId(),
      scoringDeviceLabel: getDeviceLabel(),
      scoringLockAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (!isNetworkOfflineError(error)) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export function subscribeToMatchLock(
  userId: string,
  matchId: string,
  onLockChange: (lock: ScoringLockInfo | null) => void
): Unsubscribe {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(matchId);
  const path = `users/${userId}/matches/${matchDocId}`;
  const rawUnsub = onSnapshot(
    doc(db, 'users', userId, 'matches', matchDocId),
    (snap) => {
      if (auth.currentUser?.uid !== userId) {
        onLockChange(null);
        return;
      }
      if (!snap.exists()) {
        onLockChange(null);
        return;
      }
      const data = snap.data() as ScoringLockInfo;
      onLockChange({
        scoringDeviceId: data.scoringDeviceId,
        scoringDeviceLabel: data.scoringDeviceLabel,
        scoringLockAtMs: data.scoringLockAtMs,
        shareId: data.shareId,
      });
    },
    (error) => {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
  return trackListener(rawUnsub);
}

// Tournaments
export async function saveTournamentToCloud(
  userId: string,
  tournament: Tournament
): Promise<void> {
  assertCurrentUserUid(userId);
  const tDocId = safeDocId(tournament.id);
  const cKey = cacheKey(userId, tDocId);
  const path = `users/${userId}/tournaments/${tDocId}`;
  await trackWrite(async () => {
    try {
      const ref = doc(db, 'users', userId, 'tournaments', tDocId);
      let exists = knownCloudTournaments.has(cKey);
      if (!exists) {
        const snap = await getDoc(ref);
        exists = snap.exists();
        if (exists) knownCloudTournaments.add(cKey);
      }
      const data = stripUndefined(tournament) as unknown as Record<string, unknown>;
      if (!exists) {
        await setDoc(ref, {
          ownerId: userId,
          name: (tournament.name || 'Tournament').slice(0, 120),
          venue: (tournament.venue || '').slice(0, 120),
          data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownCloudTournaments.add(cKey);
      } else {
        await updateDoc(ref, {
          name: (tournament.name || 'Tournament').slice(0, 120),
          venue: (tournament.venue || '').slice(0, 120),
          data,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
  });
}

export async function loadCloudTournaments(userId: string): Promise<Tournament[]> {
  assertCurrentUserUid(userId);
  const path = `users/${userId}/tournaments`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'tournaments'));
    const list: Tournament[] = [];
    snap.forEach((d) => {
      knownCloudTournaments.add(cacheKey(userId, d.id));
      const data = d.data() as { data?: Tournament };
      if (data.data && data.data.id) {
        list.push(data.data);
      }
    });
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  } catch (error) {
    if (isNetworkOfflineError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteTournamentFromCloud(
  userId: string,
  tournamentId: string
): Promise<void> {
  assertCurrentUserUid(userId);
  const tDocId = safeDocId(tournamentId);
  const cKey = cacheKey(userId, tDocId);
  const path = `users/${userId}/tournaments/${tDocId}`;
  await trackWrite(async () => {
    try {
      await deleteDoc(doc(db, 'users', userId, 'tournaments', tDocId));
      knownCloudTournaments.delete(cKey);
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  });
}

// Import ONLY unclaimed matches/tournaments (confirmed by user) without duplicates
export async function importUnclaimedDataToCloud(
  userId: string,
  unclaimedMatches: Match[],
  cloudMatches: Match[],
  unclaimedTournaments: Tournament[],
  cloudTournaments: Tournament[],
  unclaimedVenues: string[]
): Promise<{ importedMatches: number; importedTournaments: number }> {
  assertCurrentUserUid(userId);
  const existingMatchIds = new Set(cloudMatches.map((m) => m.id));
  const existingTourIds = new Set(cloudTournaments.map((t) => t.id));

  let importedMatches = 0;
  for (const m of unclaimedMatches) {
    if (existingMatchIds.has(m.id)) continue;
    await saveMatchToCloud(userId, m, { syncAllDeliveries: true });
    importedMatches += 1;
  }

  let importedTournaments = 0;
  for (const t of unclaimedTournaments) {
    if (existingTourIds.has(t.id)) continue;
    await saveTournamentToCloud(userId, t);
    importedTournaments += 1;
  }

  for (const v of unclaimedVenues) {
    await saveVenueToCloud(userId, v);
  }

  return { importedMatches, importedTournaments };
}

// Public read-only share snapshots (NO email addresses, passwords, or private account data)
export async function createOrUpdateShareLink(userId: string, match: Match): Promise<string> {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(match.id);
  const cKey = cacheKey(userId, matchDocId);
  const matchRef = doc(db, 'users', userId, 'matches', matchDocId);
  let shareId = '';

  try {
    const matchSnap = await getDoc(matchRef);
    if (matchSnap.exists()) {
      const existingShareId = (matchSnap.data() as { shareId?: string }).shareId;
      if (existingShareId) shareId = existingShareId;
    }
  } catch (error) {
    if (!isNetworkOfflineError(error)) {
      handleFirestoreError(error, OperationType.GET, `users/${userId}/matches/${matchDocId}`);
    }
  }

  if (!shareId) {
    shareId = safeDocId(`sh_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`);
  }

  const res = deriveMatchResult(match);
  const cleanSnapshot = stripUndefined(match) as unknown as Record<string, unknown>;
  const sharePath = `shares/${shareId}`;

  await trackWrite(async () => {
    try {
      if (!knownCloudMatches.has(cKey)) {
        await saveMatchToCloud(userId, match, { syncAllDeliveries: true });
      }

      const shareRef = doc(db, 'shares', shareId);
      const shareSnap = await getDoc(shareRef);
      if (!shareSnap.exists()) {
        await setDoc(shareRef, {
          ownerId: userId,
          matchId: matchDocId,
          title: buildMatchTitle(match),
          venue: (match.venue || '').slice(0, 120),
          dateISO: (match.dateISO || '').slice(0, 20),
          resultSummary: (res.summary || '').slice(0, 200),
          snapshot: cleanSnapshot,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(shareRef, {
          title: buildMatchTitle(match),
          venue: (match.venue || '').slice(0, 120),
          dateISO: (match.dateISO || '').slice(0, 20),
          resultSummary: (res.summary || '').slice(0, 200),
          snapshot: cleanSnapshot,
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(matchRef, {
        shareId,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, sharePath);
    }
  });

  return shareId;
}

export interface LoadedShare {
  shareId: string;
  title: string;
  venue: string;
  dateISO: string;
  resultSummary: string;
  match: Match;
}

export async function loadSharedMatch(shareId: string): Promise<LoadedShare | null> {
  const cleanId = safeDocId(shareId);
  const path = `shares/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'shares', cleanId));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      title: string;
      venue: string;
      dateISO: string;
      resultSummary: string;
      snapshot: Match;
    };
    return {
      shareId: cleanId,
      title: data.title,
      venue: data.venue,
      dateISO: data.dateISO,
      resultSummary: data.resultSummary,
      match: data.snapshot,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteAllUserCloudData(userId: string): Promise<void> {
  assertCurrentUserUid(userId);

  const deleteCollectionDocs = async (colPath: string) => {
    const snap = await getDocs(collection(db, colPath));
    const refs = snap.docs.map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
  };

  // Delete matches, their delivery subcollections, and their referenced read-only shares directly by ID
  const matchesSnap = await getDocs(collection(db, `users/${userId}/matches`));
  for (const m of matchesSnap.docs) {
    const shareId = (m.data() as { shareId?: string }).shareId;
    if (shareId) {
      await deleteDoc(doc(db, 'shares', safeDocId(shareId))).catch(() => {});
    }
    await deleteCollectionDocs(`users/${userId}/matches/${m.id}/deliveries`);
    await deleteDoc(m.ref);
  }

  await deleteCollectionDocs(`users/${userId}/teams`);
  await deleteCollectionDocs(`users/${userId}/players`);
  await deleteCollectionDocs(`users/${userId}/venues`);
  await deleteCollectionDocs(`users/${userId}/tournaments`);
  await deleteCollectionDocs(`users/${userId}/private`);
  await deleteDoc(doc(db, 'users', userId));

  clearSyncCaches();
}
