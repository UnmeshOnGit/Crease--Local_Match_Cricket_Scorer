import { Match, Tournament } from '../engine/types';

export const DEFAULT_VENUES = ['Main Oval', 'Green Park Ground', 'City Cricket Stadium'];

const THEME_KEY = 'crease_theme_v1';

// Legacy v1 keys written before per-account isolation existed.
// Only ever read by explicit unclaimed-data import confirmation; never written to by signed-in accounts.
const LEGACY_KEYS = {
  matches: 'crease_matches_v1',
  tournaments: 'crease_tournaments_v1',
  venues: 'crease_venues_v1',
  activeMatchId: 'crease_active_match_v1',
};

const GUEST_SCOPE = 'guest';

let activeScope: string | null = null;

function sanitizeScope(scope: string): string {
  return scope.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function scopedKeys(scope: string) {
  const safe = sanitizeScope(scope);
  return {
    matches: `crease_u_${safe}_matches_v2`,
    tournaments: `crease_u_${safe}_tournaments_v2`,
    venues: `crease_u_${safe}_venues_v2`,
    activeMatchId: `crease_u_${safe}_active_match_v2`,
  };
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors silently
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function setStorageScope(scope: string | null): void {
  activeScope = scope ? sanitizeScope(scope) : null;
}

export function getStorageScope(): string | null {
  return activeScope;
}

function resolveScope(explicitScope?: string | null): string | null {
  if (explicitScope !== undefined) {
    return explicitScope ? sanitizeScope(explicitScope) : null;
  }
  return activeScope;
}

export function clearScopedStorage(scope: string): void {
  const keys = scopedKeys(scope);
  safeRemove(keys.matches);
  safeRemove(keys.tournaments);
  safeRemove(keys.venues);
  safeRemove(keys.activeMatchId);
}

export function clearGuestStorage(): void {
  clearScopedStorage(GUEST_SCOPE);
}

export function loadMatches(explicitScope?: string | null): Match[] {
  const scope = resolveScope(explicitScope);
  if (!scope) return [];
  const list = safeRead<Match[]>(scopedKeys(scope).matches, []);
  return Array.isArray(list) ? [...list].sort((a, b) => b.updatedAt - a.updatedAt) : [];
}

export function saveMatches(matches: Match[], explicitScope?: string | null): void {
  const scope = resolveScope(explicitScope);
  if (!scope) return;
  safeWrite(scopedKeys(scope).matches, matches);
}

export function upsertMatch(match: Match, explicitScope?: string | null): Match[] {
  const scope = resolveScope(explicitScope);
  if (!scope) return [match];
  const current = loadMatches(scope);
  const updated: Match = { ...match, updatedAt: Date.now() };
  const idx = current.findIndex((m) => m.id === updated.id);
  const next = idx >= 0 ? current.map((m, i) => (i === idx ? updated : m)) : [updated, ...current];
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  saveMatches(next, scope);
  return next;
}

export function deleteMatch(matchId: string, explicitScope?: string | null): Match[] {
  const scope = resolveScope(explicitScope);
  if (!scope) return [];
  const next = loadMatches(scope).filter((m) => m.id !== matchId);
  saveMatches(next, scope);
  return next;
}

export function loadTournaments(explicitScope?: string | null): Tournament[] {
  const scope = resolveScope(explicitScope);
  if (!scope) return [];
  const list = safeRead<Tournament[]>(scopedKeys(scope).tournaments, []);
  return Array.isArray(list) ? [...list].sort((a, b) => b.createdAt - a.createdAt) : [];
}

export function saveTournaments(tournaments: Tournament[], explicitScope?: string | null): void {
  const scope = resolveScope(explicitScope);
  if (!scope) return;
  safeWrite(scopedKeys(scope).tournaments, tournaments);
}

export function upsertTournament(
  tournament: Tournament,
  explicitScope?: string | null
): Tournament[] {
  const scope = resolveScope(explicitScope);
  if (!scope) return [tournament];
  const current = loadTournaments(scope);
  const idx = current.findIndex((t) => t.id === tournament.id);
  const next =
    idx >= 0 ? current.map((t, i) => (i === idx ? tournament : t)) : [tournament, ...current];
  saveTournaments(next, scope);
  return next;
}

export function deleteTournament(
  tournamentId: string,
  explicitScope?: string | null
): Tournament[] {
  const scope = resolveScope(explicitScope);
  if (!scope) return [];
  const next = loadTournaments(scope).filter((t) => t.id !== tournamentId);
  saveTournaments(next, scope);
  return next;
}

export function loadVenues(explicitScope?: string | null): string[] {
  const scope = resolveScope(explicitScope);
  if (!scope) return [...DEFAULT_VENUES];
  const list = safeRead<string[]>(scopedKeys(scope).venues, DEFAULT_VENUES);
  return Array.isArray(list) && list.length > 0 ? list : [...DEFAULT_VENUES];
}

export function saveVenues(venues: string[], explicitScope?: string | null): void {
  const scope = resolveScope(explicitScope);
  if (!scope) return;
  safeWrite(scopedKeys(scope).venues, venues);
}

export function addVenue(venueName: string, explicitScope?: string | null): string[] {
  const scope = resolveScope(explicitScope);
  const trimmed = venueName.trim();
  const current = loadVenues(scope);
  if (!scope || !trimmed) return current;
  if (current.some((v) => v.toLowerCase() === trimmed.toLowerCase())) return current;
  const next = [trimmed, ...current];
  safeWrite(scopedKeys(scope).venues, next);
  return next;
}

export function loadActiveMatchId(explicitScope?: string | null): string | null {
  const scope = resolveScope(explicitScope);
  if (!scope) return null;
  try {
    return localStorage.getItem(scopedKeys(scope).activeMatchId);
  } catch {
    return null;
  }
}

export function saveActiveMatchId(id: string | null, explicitScope?: string | null): void {
  const scope = resolveScope(explicitScope);
  if (!scope) return;
  const key = scopedKeys(scope).activeMatchId;
  if (id) {
    try {
      localStorage.setItem(key, id);
    } catch {
      // Ignore
    }
  } else {
    safeRemove(key);
  }
}

// Read-only access to unclaimed legacy v1 localStorage records (pre-auth / pre-isolation).
export interface UnclaimedDeviceData {
  source: 'legacy' | 'guest';
  matches: Match[];
  tournaments: Tournament[];
  venues: string[];
}

export function loadUnclaimedLegacyData(): UnclaimedDeviceData | null {
  const rawMatches = safeRead<Match[]>(LEGACY_KEYS.matches, []);
  const rawTours = safeRead<Tournament[]>(LEGACY_KEYS.tournaments, []);
  const rawVenues = safeRead<string[]>(LEGACY_KEYS.venues, []);
  const matches = Array.isArray(rawMatches) ? rawMatches : [];
  const tournaments = Array.isArray(rawTours) ? rawTours : [];
  const venues = Array.isArray(rawVenues) ? rawVenues : [];
  if (matches.length === 0 && tournaments.length === 0) {
    return null;
  }
  return {
    source: 'legacy',
    matches,
    tournaments,
    venues,
  };
}

export function clearUnclaimedLegacyData(): void {
  safeRemove(LEGACY_KEYS.matches);
  safeRemove(LEGACY_KEYS.tournaments);
  safeRemove(LEGACY_KEYS.venues);
  safeRemove(LEGACY_KEYS.activeMatchId);
}

export function loadGuestDataForImport(): UnclaimedDeviceData | null {
  const matches = loadMatches(GUEST_SCOPE);
  const tournaments = loadTournaments(GUEST_SCOPE);
  const venues = loadVenues(GUEST_SCOPE).filter(
    (v) => !DEFAULT_VENUES.some((d) => d.toLowerCase() === v.toLowerCase())
  );
  if (matches.length === 0 && tournaments.length === 0) {
    return null;
  }
  return {
    source: 'guest',
    matches,
    tournaments,
    venues,
  };
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === 'dark' || raw === 'light') return raw;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}
