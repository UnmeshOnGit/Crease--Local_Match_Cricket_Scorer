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
import { deriveMatchResult, deriveMatchState, getTeamById } from '../engine/rules';
import {
  calculatePointsTable,
  calculateTournamentBoundaryTotals,
  calculateTournamentLeaderboards,
  syncTournamentBracket,
} from '../engine/tournament';
import {
  InningsRecord,
  LeaderboardBatter,
  LeaderboardBowler,
  Match,
  MatchEvent,
  PointsTableRow,
  Tournament,
} from '../engine/types';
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

function isStaleSessionError(targetUid: string): boolean {
  return auth.currentUser?.uid !== targetUid;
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
const knownMatchShareIds = new Map<string, string>();
const knownTournamentShareIds = new Map<string, string>();
const pendingShareSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
export interface SharedTournamentBoundaryStats {
  tournamentId: string;
  tournamentName: string;
  fours: number;
  sixes: number;
}

const pendingShareSyncLatest = new Map<
  string,
  { userId: string; match: Match; tournamentStats?: SharedTournamentBoundaryStats }
>();
const pendingTournamentShareTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingTournamentShareLatest = new Map<
  string,
  { userId: string; tournament: Tournament; matches: Match[] }
>();
const docWriteQueues = new Map<string, Promise<unknown>>();

function enqueueDocWrite<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = docWriteQueues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  docWriteQueues.set(
    key,
    next.finally(() => {
      if (docWriteQueues.get(key) === next) {
        docWriteQueues.delete(key);
      }
    })
  );
  return next;
}

function cacheKey(userId: string, docId: string): string {
  return `${userId}::${docId}`;
}

function generateShareId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(22);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let token = 'sh_';
  for (let i = 0; i < bytes.length; i++) {
    token += alphabet[bytes[i] % alphabet.length];
  }
  return safeDocId(token);
}

export function clearSyncCaches(): void {
  knownCloudMatches.clear();
  knownCloudTournaments.clear();
  knownMatchShareIds.clear();
  knownTournamentShareIds.clear();
  docWriteQueues.clear();
  pendingShareSyncTimers.forEach((timer) => clearTimeout(timer));
  pendingShareSyncTimers.clear();
  pendingShareSyncLatest.clear();
  pendingTournamentShareTimers.forEach((timer) => clearTimeout(timer));
  pendingTournamentShareTimers.clear();
  pendingTournamentShareLatest.clear();
}

export function getKnownShareId(userId: string, matchId: string): string | null {
  return knownMatchShareIds.get(cacheKey(userId, safeDocId(matchId))) ?? null;
}

export function getKnownTournamentShareId(userId: string, tournamentId: string): string | null {
  return knownTournamentShareIds.get(cacheKey(userId, safeDocId(tournamentId))) ?? null;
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
      if (!isNetworkOfflineError(error) && !isStaleSessionError(user.uid)) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
      return;
    }

    if (isStaleSessionError(user.uid)) return;

    if (user.email) {
      try {
        const privRef = doc(db, 'users', user.uid, 'private', 'account');
        const privSnap = await getDoc(privRef);
        if (isStaleSessionError(user.uid)) return;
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
        if (!isNetworkOfflineError(error) && !isStaleSessionError(user.uid)) {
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
    if (isNetworkOfflineError(error) || isStaleSessionError(userId)) return [];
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

  await trackWrite(() =>
    enqueueDocWrite(`match::${cKey}`, async () => {
      let currentPath = path;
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

        const updatePayload = {
          title: buildMatchTitle(match),
          venue: (match.venue || '').slice(0, 120),
          dateISO: (match.dateISO || '').slice(0, 20),
          status: match.status,
          activeInningsIndex: match.activeInningsIndex,
          meta,
          ...lockFields,
          updatedAt: serverTimestamp(),
        };

        if (!exists) {
          try {
            await setDoc(matchRef, {
              ownerId: userId,
              ...updatePayload,
              createdAt: serverTimestamp(),
            });
            knownCloudMatches.add(cKey);
          } catch (createErr) {
            // Another tab/device may have created this match concurrently; fall back to update
            const retrySnap = await getDoc(matchRef).catch(() => null);
            if (retrySnap?.exists()) {
              knownCloudMatches.add(cKey);
              await updateDoc(matchRef, updatePayload);
            } else {
              throw createErr;
            }
          }
        } else {
          await updateDoc(matchRef, updatePayload);
        }

        if (options?.syncAllDeliveries) {
          const hasEvents = match.innings.some((inn) => inn.events.length > 0);
          if (hasEvents) {
            const deliveriesCol = collection(db, 'users', userId, 'matches', matchDocId, 'deliveries');
            currentPath = `users/${userId}/matches/${matchDocId}/deliveries`;
            const existingDelivSnap = await getDocs(deliveriesCol);
            const existingDelivIds = new Set(existingDelivSnap.docs.map((d) => d.id));

            const ops: Array<{
              id: string;
              isExisting: boolean;
              data: Record<string, unknown>;
            }> = [];
            match.innings.forEach((inn, innIdx) => {
              inn.events.forEach((ev, seq) => {
                const delivId = safeDocId(`${innIdx}_${ev.id}`);
                const cleanEvent = stripUndefined(ev) as unknown as Record<string, unknown>;
                const isExisting = existingDelivIds.has(delivId);
                ops.push({
                  id: delivId,
                  isExisting,
                  data: isExisting
                    ? {
                        inningsIndex: innIdx,
                        sequence: seq,
                        kind: ev.kind.slice(0, 32),
                        event: cleanEvent,
                      }
                    : {
                        ownerId: userId,
                        inningsIndex: innIdx,
                        sequence: seq,
                        eventId: ev.id.slice(0, 128),
                        kind: ev.kind.slice(0, 32),
                        event: cleanEvent,
                        createdAt: serverTimestamp(),
                      },
                });
              });
            });

            for (let i = 0; i < ops.length; i += 400) {
              const chunk = ops.slice(i, i + 400);
              const batch = writeBatch(db);
              for (const op of chunk) {
                const dRef = doc(deliveriesCol, op.id);
                if (op.isExisting) {
                  batch.update(dRef, op.data);
                } else {
                  batch.set(dRef, op.data);
                }
              }
              await batch.commit();
            }
          }

          syncTeamsAndPlayers(userId, match).catch(() => {});
        }
      } catch (error) {
        if (!isNetworkOfflineError(error) && !isStaleSessionError(userId)) {
          handleFirestoreError(error, OperationType.WRITE, currentPath);
        }
      }
    })
  );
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

  await trackWrite(() =>
    enqueueDocWrite(`match::${cKey}`, async () => {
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

        const existingDeliv = await getDoc(delivRef).catch(() => null);
        const cleanEvent = stripUndefined(event) as unknown as Record<string, unknown>;
        if (existingDeliv?.exists()) {
          batch.update(delivRef, {
            inningsIndex,
            sequence,
            kind: event.kind.slice(0, 32),
            event: cleanEvent,
          });
        } else {
          batch.set(delivRef, {
            ownerId: userId,
            inningsIndex,
            sequence,
            eventId: event.id.slice(0, 128),
            kind: event.kind.slice(0, 32),
            event: cleanEvent,
            createdAt: serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (error) {
        if (!isNetworkOfflineError(error) && !isStaleSessionError(userId)) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }
    })
  );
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
      if (isStaleSessionError(userId)) return [];
      knownCloudMatches.add(cacheKey(userId, d.id));
      const data = d.data() as { meta?: Match; shareId?: string };
      if (data.shareId && typeof data.shareId === 'string') {
        knownMatchShareIds.set(cacheKey(userId, d.id), data.shareId);
      }
      if (!data.meta || !Array.isArray(data.meta.innings)) continue;

      const delivSnap = await getDocs(
        collection(db, 'users', userId, 'matches', d.id, 'deliveries')
      );
      if (isStaleSessionError(userId)) return [];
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
    if (isNetworkOfflineError(error) || isStaleSessionError(userId)) return [];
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
      knownMatchShareIds.delete(cKey);
      const pendingTimer = pendingShareSyncTimers.get(cKey);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingShareSyncTimers.delete(cKey);
      }
      pendingShareSyncLatest.delete(cKey);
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
      if (data.shareId && typeof data.shareId === 'string') {
        knownMatchShareIds.set(cacheKey(userId, matchDocId), data.shareId);
      }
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
  await trackWrite(() =>
    enqueueDocWrite(`tour::${cKey}`, async () => {
      try {
        const ref = doc(db, 'users', userId, 'tournaments', tDocId);
        let exists = knownCloudTournaments.has(cKey);
        if (!exists) {
          const snap = await getDoc(ref);
          exists = snap.exists();
          if (exists) knownCloudTournaments.add(cKey);
        }
        const data = stripUndefined(tournament) as unknown as Record<string, unknown>;
        const updatePayload = {
          name: (tournament.name || 'Tournament').slice(0, 120),
          venue: (tournament.venue || '').slice(0, 120),
          data,
          updatedAt: serverTimestamp(),
        };
        if (!exists) {
          try {
            await setDoc(ref, {
              ownerId: userId,
              ...updatePayload,
              createdAt: serverTimestamp(),
            });
            knownCloudTournaments.add(cKey);
          } catch (createErr) {
            const retrySnap = await getDoc(ref).catch(() => null);
            if (retrySnap?.exists()) {
              knownCloudTournaments.add(cKey);
              await updateDoc(ref, updatePayload);
            } else {
              throw createErr;
            }
          }
        } else {
          await updateDoc(ref, updatePayload);
        }
      } catch (error) {
        if (!isNetworkOfflineError(error) && !isStaleSessionError(userId)) {
          handleFirestoreError(error, OperationType.WRITE, path);
        }
      }
    })
  );
}

export async function loadCloudTournaments(userId: string): Promise<Tournament[]> {
  assertCurrentUserUid(userId);
  const path = `users/${userId}/tournaments`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'tournaments'));
    const list: Tournament[] = [];
    snap.forEach((d) => {
      knownCloudTournaments.add(cacheKey(userId, d.id));
      const data = d.data() as { data?: Tournament; shareId?: string };
      if (data.shareId && typeof data.shareId === 'string') {
        knownTournamentShareIds.set(cacheKey(userId, d.id), data.shareId);
      }
      if (data.data && data.data.id) {
        list.push(data.data);
      }
    });
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  } catch (error) {
    if (isNetworkOfflineError(error) || isStaleSessionError(userId)) return [];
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
      const tourRef = doc(db, 'users', userId, 'tournaments', tDocId);
      const tourSnap = await getDoc(tourRef);
      const shareId = tourSnap.exists()
        ? (tourSnap.data() as { shareId?: string }).shareId
        : knownTournamentShareIds.get(cKey);
      if (shareId) {
        await deleteDoc(doc(db, 'tournamentShares', safeDocId(shareId))).catch(() => {});
      }
      await deleteDoc(tourRef);
      knownCloudTournaments.delete(cKey);
      knownTournamentShareIds.delete(cKey);
      const pendingTimer = pendingTournamentShareTimers.get(cKey);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTournamentShareTimers.delete(cKey);
      }
      pendingTournamentShareLatest.delete(cKey);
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
export async function createOrUpdateShareLink(
  userId: string,
  match: Match,
  tournamentStats?: SharedTournamentBoundaryStats
): Promise<string> {
  assertCurrentUserUid(userId);
  const matchDocId = safeDocId(match.id);
  const cKey = cacheKey(userId, matchDocId);
  const matchRef = doc(db, 'users', userId, 'matches', matchDocId);
  let shareId = '';

  try {
    const matchSnap = await getDoc(matchRef);
    if (matchSnap.exists()) {
      knownCloudMatches.add(cKey);
      const existingShareId = (matchSnap.data() as { shareId?: string }).shareId;
      if (existingShareId) {
        shareId = existingShareId;
        knownMatchShareIds.set(cKey, existingShareId);
      }
    }
  } catch (error) {
    if (!isNetworkOfflineError(error)) {
      handleFirestoreError(error, OperationType.GET, `users/${userId}/matches/${matchDocId}`);
    }
  }

  if (!shareId) {
    shareId = generateShareId();
  }

  const res = deriveMatchResult(match);
  const cleanSnapshot = stripUndefined(
    tournamentStats ? { ...match, tournamentStats } : match
  ) as unknown as Record<string, unknown>;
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
      knownMatchShareIds.set(cKey, shareId);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, sharePath);
    }
  });

  return shareId;
}

const SHARE_SYNC_DEBOUNCE_MS = 800;

async function flushSharedSnapshot(cKey: string): Promise<void> {
  const entry = pendingShareSyncLatest.get(cKey);
  pendingShareSyncLatest.delete(cKey);
  pendingShareSyncTimers.delete(cKey);
  if (!entry) return;

  const { userId, match, tournamentStats } = entry;
  if (auth.currentUser?.uid !== userId) return;
  const shareId = knownMatchShareIds.get(cKey);
  if (!shareId) return;

  const res = deriveMatchResult(match);
  const cleanSnapshot = stripUndefined(
    tournamentStats ? { ...match, tournamentStats } : match
  ) as unknown as Record<string, unknown>;
  const shareRef = doc(db, 'shares', safeDocId(shareId));

  try {
    await updateDoc(shareRef, {
      title: buildMatchTitle(match),
      venue: (match.venue || '').slice(0, 120),
      dateISO: (match.dateISO || '').slice(0, 20),
      resultSummary: (res.summary || '').slice(0, 200),
      snapshot: cleanSnapshot,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isNetworkOfflineError(error) || isStaleSessionError(userId)) return;
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    // If share link was removed remotely, drop from cache so we do not keep retrying
    if (msg.includes('no document to update') || msg.includes('not-found')) {
      knownMatchShareIds.delete(cKey);
      return;
    }
    console.warn('Live share sync skipped:', error);
  }
}

/**
 * Automatically keeps an existing read-only share snapshot updated in real time
 * as the scorer records deliveries, undoes, or updates match details.
 * Never creates a new share link on its own and debounces rapid taps.
 */
export function syncSharedSnapshotIfLinked(
  userId: string,
  match: Match,
  options?: { immediate?: boolean; tournamentStats?: SharedTournamentBoundaryStats }
): void {
  if (!userId || auth.currentUser?.uid !== userId) return;
  const matchDocId = safeDocId(match.id);
  const cKey = cacheKey(userId, matchDocId);
  if (!knownMatchShareIds.has(cKey)) return;

  pendingShareSyncLatest.set(cKey, {
    userId,
    match,
    tournamentStats: options?.tournamentStats,
  });

  const existingTimer = pendingShareSyncTimers.get(cKey);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingShareSyncTimers.delete(cKey);
  }

  if (options?.immediate) {
    void flushSharedSnapshot(cKey);
    return;
  }

  const timer = setTimeout(() => {
    void flushSharedSnapshot(cKey);
  }, SHARE_SYNC_DEBOUNCE_MS);
  pendingShareSyncTimers.set(cKey, timer);
}

export interface LoadedShare {
  shareId: string;
  title: string;
  venue: string;
  dateISO: string;
  resultSummary: string;
  match: Match;
  tournamentStats?: SharedTournamentBoundaryStats;
  updatedAtMs: number | null;
  fromCache?: boolean;
}

function parseLoadedShare(
  cleanId: string,
  data: Record<string, unknown>,
  fromCache?: boolean
): LoadedShare | null {
  const rawSnapshot = data.snapshot as (Match & { tournamentStats?: unknown }) | undefined;
  if (!rawSnapshot || !Array.isArray(rawSnapshot.innings) || !Array.isArray(rawSnapshot.teams)) {
    return null;
  }

  let tournamentStats: SharedTournamentBoundaryStats | undefined;
  const rawTs = rawSnapshot.tournamentStats;
  if (rawTs && typeof rawTs === 'object') {
    const obj = rawTs as Record<string, unknown>;
    if (
      typeof obj.tournamentId === 'string' &&
      typeof obj.tournamentName === 'string' &&
      typeof obj.fours === 'number' &&
      typeof obj.sixes === 'number'
    ) {
      tournamentStats = {
        tournamentId: obj.tournamentId,
        tournamentName: obj.tournamentName,
        fours: obj.fours,
        sixes: obj.sixes,
      };
    }
  }

  const { tournamentStats: _ignored, ...cleanMatch } = rawSnapshot;
  void _ignored;

  const ts = data.updatedAt as { toMillis?: () => number } | undefined;
  const updatedAtMs =
    typeof ts?.toMillis === 'function'
      ? ts.toMillis()
      : typeof cleanMatch.updatedAt === 'number'
      ? cleanMatch.updatedAt
      : null;

  return {
    shareId: cleanId,
    title: typeof data.title === 'string' ? data.title : buildMatchTitle(cleanMatch),
    venue: typeof data.venue === 'string' ? data.venue : cleanMatch.venue || '',
    dateISO: typeof data.dateISO === 'string' ? data.dateISO : cleanMatch.dateISO || '',
    resultSummary: typeof data.resultSummary === 'string' ? data.resultSummary : '',
    match: cleanMatch,
    tournamentStats,
    updatedAtMs,
    fromCache,
  };
}

export async function loadSharedMatch(shareId: string): Promise<LoadedShare | null> {
  const cleanId = safeDocId(shareId);
  const path = `shares/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'shares', cleanId));
    if (!snap.exists()) return null;
    return parseLoadedShare(cleanId, snap.data() as Record<string, unknown>, snap.metadata.fromCache);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Subscribes to real-time updates for a single read-only shared scorecard document.
 * Does not require sign-in and never exposes private user account fields.
 */
export function subscribeToSharedMatch(
  shareId: string,
  onUpdate: (data: LoadedShare | null) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  let cleanId: string;
  try {
    cleanId = safeDocId(shareId);
  } catch (error) {
    onError(error);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'shares', cleanId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const parsed = parseLoadedShare(
        cleanId,
        snap.data() as Record<string, unknown>,
        snap.metadata.fromCache
      );
      onUpdate(parsed);
    },
    (error) => {
      onError(error);
    }
  );
}

export interface SharedMatchSummary {
  matchId: string;
  status: Match['status'];
  title: string;
  venue: string;
  dateISO: string;
  activeInningsIndex: number;
  teamAShort: string;
  teamBShort: string;
  inningsScores: Array<{
    teamId: string;
    shortName: string;
    runs: number;
    wickets: number;
    oversText: string;
  }>;
  currentRunRate: number | null;
  requiredRunRate: number | null;
  target: number | null;
  resultSummary: string;
  tossSummary: string;
  updatedAtMs: number;
}

export interface SharedGroupTable {
  id: string;
  label: string;
  rows: PointsTableRow[];
}

export interface LoadedTournamentShare {
  shareId: string;
  tournamentId: string;
  name: string;
  venue: string;
  tournament: Tournament;
  matchShares: Record<string, string>;
  matchSummaries: Record<string, SharedMatchSummary>;
  groupTables: SharedGroupTable[];
  leaderboards: {
    batters: LeaderboardBatter[];
    bowlers: LeaderboardBowler[];
  };
  boundaryTotals: {
    fours: number;
    sixes: number;
  };
  hasLiveMatch: boolean;
  updatedAtMs: number | null;
  fromCache?: boolean;
}

function buildCompactMatchSummary(match: Match): SharedMatchSummary {
  const { inningsStates, activeState, result } = deriveMatchState(match);
  const tossWinner = getTeamById(match, match.toss.winnerTeamId);
  return {
    matchId: match.id,
    status: match.status,
    title: buildMatchTitle(match),
    venue: (match.venue || '').slice(0, 120),
    dateISO: (match.dateISO || '').slice(0, 20),
    activeInningsIndex: match.activeInningsIndex,
    teamAShort: match.teams[0].shortName,
    teamBShort: match.teams[1].shortName,
    inningsScores: inningsStates.map((st) => ({
      teamId: st.battingTeamId,
      shortName: getTeamById(match, st.battingTeamId).shortName,
      runs: st.totalRuns,
      wickets: st.wickets,
      oversText: st.oversText,
    })),
    currentRunRate: activeState ? Number(activeState.currentRunRate.toFixed(2)) : null,
    requiredRunRate:
      activeState && activeState.requiredRunRate !== null
        ? Number(activeState.requiredRunRate.toFixed(2))
        : null,
    target: activeState?.target ?? null,
    resultSummary: (result.summary || '').slice(0, 200),
    tossSummary: `${tossWinner.name} chose to ${match.toss.decision} first`.slice(0, 140),
    updatedAtMs: Date.now(),
  };
}

function buildTournamentShareData(
  tournament: Tournament,
  allMatches: Match[],
  matchShares: Record<string, string>
) {
  const synced = syncTournamentBracket(tournament, allMatches);
  const matchMap = new Map(allMatches.map((m) => [m.id, m]));
  const tourMatches: Match[] = [];
  const seenIds = new Set<string>();

  for (const fix of synced.fixtures) {
    if (fix.matchId && !seenIds.has(fix.matchId)) {
      const m = matchMap.get(fix.matchId);
      if (m) {
        tourMatches.push(m);
        seenIds.add(m.id);
      }
    }
  }
  for (const m of allMatches) {
    if (m.tournamentId === synced.id && !seenIds.has(m.id)) {
      tourMatches.push(m);
      seenIds.add(m.id);
    }
  }

  const matchSummaries: Record<string, SharedMatchSummary> = {};
  let hasLiveMatch = false;
  for (const m of tourMatches) {
    matchSummaries[m.id] = buildCompactMatchSummary(m);
    if (m.status === 'live' || m.status === 'innings_break') {
      hasLiveMatch = true;
    }
  }

  const groupTables: SharedGroupTable[] =
    synced.format === 'knockout'
      ? []
      : synced.groups && synced.groups.length > 0
      ? synced.groups.slice(0, 16).map((grp) => ({
          id: grp.id,
          label: grp.label,
          rows: calculatePointsTable(synced, allMatches, grp.id),
        }))
      : [
          {
            id: 'default',
            label: 'Points Table',
            rows: calculatePointsTable(synced, allMatches),
          },
        ];

  const lb = calculateTournamentLeaderboards(synced, allMatches);
  const boundaryTotals = calculateTournamentBoundaryTotals(synced.id, allMatches);
  const leaderboards = {
    batters: lb.batters.slice(0, 15),
    bowlers: lb.bowlers.slice(0, 15),
    boundaryTotals,
  };

  return {
    synced,
    tourMatches,
    name: (synced.name || 'Tournament').slice(0, 120),
    venue: (synced.venue || '').slice(0, 120),
    tournament: stripUndefined(synced) as unknown as Record<string, unknown>,
    matchShares: stripUndefined(matchShares) as unknown as Record<string, unknown>,
    matchSummaries: stripUndefined(matchSummaries) as unknown as Record<string, unknown>,
    groupTables: stripUndefined(groupTables) as unknown as Array<Record<string, unknown>>,
    leaderboards: stripUndefined(leaderboards) as unknown as Record<string, unknown>,
    hasLiveMatch,
  };
}

/**
 * Creates or updates a single public read-only link for an entire tournament.
 * Automatically publishes/updates read-only share snapshots for all linked tournament matches
 * so viewers can open any live or completed match scorecard from one shared link.
 */
export async function createOrUpdateTournamentShareLink(
  userId: string,
  tournament: Tournament,
  allMatches: Match[]
): Promise<string> {
  assertCurrentUserUid(userId);
  const tDocId = safeDocId(tournament.id);
  const cKey = cacheKey(userId, tDocId);
  const tourRef = doc(db, 'users', userId, 'tournaments', tDocId);

  let shareId = knownTournamentShareIds.get(cKey) || '';
  if (!shareId) {
    try {
      const tourSnap = await getDoc(tourRef);
      if (tourSnap.exists()) {
        const existing = (tourSnap.data() as { shareId?: string }).shareId;
        if (existing) shareId = existing;
      }
    } catch (error) {
      if (!isNetworkOfflineError(error)) {
        handleFirestoreError(error, OperationType.GET, `users/${userId}/tournaments/${tDocId}`);
      }
    }
  }
  if (!shareId) {
    shareId = generateShareId();
  }

  const sharePath = `tournamentShares/${shareId}`;
  await trackWrite(async () => {
    try {
      if (!knownCloudTournaments.has(cKey)) {
        await saveTournamentToCloud(userId, tournament);
      }

      // Ensure every match in this tournament has a linked read-only share snapshot
      const relatedMatches = allMatches.filter(
        (m) =>
          m.tournamentId === tournament.id ||
          tournament.fixtures.some((f) => f.matchId === m.id)
      );
      const initialTotals = calculateTournamentBoundaryTotals(tournament.id, allMatches);
      const tournamentBoundaryStats: SharedTournamentBoundaryStats = {
        tournamentId: tournament.id,
        tournamentName: tournament.name,
        fours: initialTotals.fours,
        sixes: initialTotals.sixes,
      };
      const matchShares: Record<string, string> = {};
      for (const m of relatedMatches) {
        if (auth.currentUser?.uid !== userId) return;
        const mShareId = await createOrUpdateShareLink(userId, m, tournamentBoundaryStats);
        matchShares[m.id] = mShareId;
      }

      const payload = buildTournamentShareData(tournament, allMatches, matchShares);
      const shareRef = doc(db, 'tournamentShares', safeDocId(shareId));
      const shareSnap = await getDoc(shareRef);

      if (!shareSnap.exists()) {
        await setDoc(shareRef, {
          ownerId: userId,
          tournamentId: tDocId,
          name: payload.name,
          venue: payload.venue,
          tournament: payload.tournament,
          matchShares: payload.matchShares,
          matchSummaries: payload.matchSummaries,
          groupTables: payload.groupTables,
          leaderboards: payload.leaderboards,
          hasLiveMatch: payload.hasLiveMatch,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(shareRef, {
          name: payload.name,
          venue: payload.venue,
          tournament: payload.tournament,
          matchShares: payload.matchShares,
          matchSummaries: payload.matchSummaries,
          groupTables: payload.groupTables,
          leaderboards: payload.leaderboards,
          hasLiveMatch: payload.hasLiveMatch,
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(tourRef, {
        shareId,
        updatedAt: serverTimestamp(),
      });
      knownTournamentShareIds.set(cKey, shareId);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, sharePath);
    }
  });

  return shareId;
}

const TOURNAMENT_SHARE_SYNC_DEBOUNCE_MS = 900;

async function flushTournamentShare(cKey: string): Promise<void> {
  const entry = pendingTournamentShareLatest.get(cKey);
  pendingTournamentShareLatest.delete(cKey);
  pendingTournamentShareTimers.delete(cKey);
  if (!entry) return;

  const { userId, tournament, matches } = entry;
  if (auth.currentUser?.uid !== userId) return;
  const shareId = knownTournamentShareIds.get(cKey);
  if (!shareId) return;

  try {
    // Ensure every match linked to this shared tournament has a read-only share ID
    const relatedMatches = matches.filter(
      (m) =>
        m.tournamentId === tournament.id ||
        tournament.fixtures.some((f) => f.matchId === m.id)
    );
    const flushTotals = calculateTournamentBoundaryTotals(tournament.id, matches);
    const flushBoundaryStats: SharedTournamentBoundaryStats = {
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      fours: flushTotals.fours,
      sixes: flushTotals.sixes,
    };
    const matchShares: Record<string, string> = {};
    for (const m of relatedMatches) {
      if (auth.currentUser?.uid !== userId) return;
      const existingMatchShareId = getKnownShareId(userId, m.id);
      if (existingMatchShareId) {
        matchShares[m.id] = existingMatchShareId;
      } else {
        // Brand-new match started in a shared tournament -> auto-publish its read-only share link!
        const created = await createOrUpdateShareLink(userId, m, flushBoundaryStats);
        matchShares[m.id] = created;
      }
    }

    const payload = buildTournamentShareData(tournament, matches, matchShares);
    await updateDoc(doc(db, 'tournamentShares', safeDocId(shareId)), {
      name: payload.name,
      venue: payload.venue,
      tournament: payload.tournament,
      matchShares: payload.matchShares,
      matchSummaries: payload.matchSummaries,
      groupTables: payload.groupTables,
      leaderboards: payload.leaderboards,
      hasLiveMatch: payload.hasLiveMatch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isNetworkOfflineError(error) || isStaleSessionError(userId)) return;
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('no document to update') || msg.includes('not-found')) {
      knownTournamentShareIds.delete(cKey);
      return;
    }
    console.warn('Live tournament share sync skipped:', error);
  }
}

/**
 * Automatically keeps an existing shared tournament hub updated in real time
 * when fixtures, standings, or any tournament match changes.
 * Never creates a tournament share link unless the organiser already created one.
 */
export function syncTournamentShareIfLinked(
  userId: string,
  tournament: Tournament,
  allMatches: Match[],
  options?: { immediate?: boolean }
): void {
  if (!userId || auth.currentUser?.uid !== userId) return;
  const tDocId = safeDocId(tournament.id);
  const cKey = cacheKey(userId, tDocId);
  if (!knownTournamentShareIds.has(cKey)) return;

  pendingTournamentShareLatest.set(cKey, { userId, tournament, matches: allMatches });

  const existingTimer = pendingTournamentShareTimers.get(cKey);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingTournamentShareTimers.delete(cKey);
  }

  if (options?.immediate) {
    void flushTournamentShare(cKey);
    return;
  }

  const timer = setTimeout(() => {
    void flushTournamentShare(cKey);
  }, TOURNAMENT_SHARE_SYNC_DEBOUNCE_MS);
  pendingTournamentShareTimers.set(cKey, timer);
}

function parseLoadedTournamentShare(
  cleanId: string,
  data: Record<string, unknown>,
  fromCache?: boolean
): LoadedTournamentShare | null {
  const tournament = data.tournament as Tournament | undefined;
  if (!tournament || !Array.isArray(tournament.fixtures) || !Array.isArray(tournament.teams)) {
    return null;
  }
  const ts = data.updatedAt as { toMillis?: () => number } | undefined;
  const updatedAtMs = typeof ts?.toMillis === 'function' ? ts.toMillis() : null;

  const parsedBatters =
    data.leaderboards &&
    typeof data.leaderboards === 'object' &&
    Array.isArray((data.leaderboards as { batters?: unknown }).batters)
      ? (data.leaderboards as { batters: LeaderboardBatter[] }).batters
      : [];
  const parsedBowlers =
    data.leaderboards &&
    typeof data.leaderboards === 'object' &&
    Array.isArray((data.leaderboards as { bowlers?: unknown }).bowlers)
      ? (data.leaderboards as { bowlers: LeaderboardBowler[] }).bowlers
      : [];
  const rawBoundaries =
    data.leaderboards && typeof data.leaderboards === 'object'
      ? (data.leaderboards as { boundaryTotals?: unknown }).boundaryTotals
      : undefined;
  const boundaryTotals =
    rawBoundaries &&
    typeof rawBoundaries === 'object' &&
    typeof (rawBoundaries as { fours?: unknown }).fours === 'number' &&
    typeof (rawBoundaries as { sixes?: unknown }).sixes === 'number'
      ? {
          fours: (rawBoundaries as { fours: number }).fours,
          sixes: (rawBoundaries as { sixes: number }).sixes,
        }
      : {
          fours: parsedBatters.reduce((sum, b) => sum + (b.fours || 0), 0),
          sixes: parsedBatters.reduce((sum, b) => sum + (b.sixes || 0), 0),
        };

  return {
    shareId: cleanId,
    tournamentId: typeof data.tournamentId === 'string' ? data.tournamentId : tournament.id,
    name: typeof data.name === 'string' ? data.name : tournament.name || 'Tournament',
    venue: typeof data.venue === 'string' ? data.venue : tournament.venue || '',
    tournament,
    matchShares:
      data.matchShares && typeof data.matchShares === 'object'
        ? (data.matchShares as Record<string, string>)
        : {},
    matchSummaries:
      data.matchSummaries && typeof data.matchSummaries === 'object'
        ? (data.matchSummaries as Record<string, SharedMatchSummary>)
        : {},
    groupTables: Array.isArray(data.groupTables) ? (data.groupTables as SharedGroupTable[]) : [],
    leaderboards: {
      batters: parsedBatters,
      bowlers: parsedBowlers,
    },
    boundaryTotals,
    hasLiveMatch: data.hasLiveMatch === true,
    updatedAtMs,
    fromCache,
  };
}

/**
 * Subscribes to real-time updates for a single read-only shared tournament hub document.
 * Does not require sign-in and never exposes private user account fields.
 */
export function subscribeToSharedTournament(
  shareId: string,
  onUpdate: (data: LoadedTournamentShare | null) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  let cleanId: string;
  try {
    cleanId = safeDocId(shareId);
  } catch (error) {
    onError(error);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'tournamentShares', cleanId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const parsed = parseLoadedTournamentShare(
        cleanId,
        snap.data() as Record<string, unknown>,
        snap.metadata.fromCache
      );
      onUpdate(parsed);
    },
    (error) => {
      onError(error);
    }
  );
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

  // Delete tournaments and their referenced read-only tournament share links
  const toursSnap = await getDocs(collection(db, `users/${userId}/tournaments`));
  for (const t of toursSnap.docs) {
    const shareId = (t.data() as { shareId?: string }).shareId;
    if (shareId) {
      await deleteDoc(doc(db, 'tournamentShares', safeDocId(shareId))).catch(() => {});
    }
    await deleteDoc(t.ref);
  }

  await deleteCollectionDocs(`users/${userId}/teams`);
  await deleteCollectionDocs(`users/${userId}/players`);
  await deleteCollectionDocs(`users/${userId}/venues`);
  await deleteCollectionDocs(`users/${userId}/private`);
  await deleteDoc(doc(db, 'users', userId));

  clearSyncCaches();
}
