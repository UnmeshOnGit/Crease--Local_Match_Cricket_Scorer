import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Check,
  ClipboardList,
  Cloud,
  CloudOff,
  Home,
  Link2,
  Loader2,
  Lock,
  Moon,
  Sun,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CricketBallIcon } from './components/BrandLogo';
import { ConfirmModal } from './components/ConfirmModal';
import { EmailVerificationPage } from './components/EmailVerificationPage';
import { HomeView } from './components/HomeView';
import { LandingPage } from './components/LandingPage';
import { MatchResultView } from './components/MatchResultView';
import { MatchSetupView } from './components/MatchSetupView';
import { OpeningSelectionView } from './components/OpeningSelectionView';
import { PrivacyPolicyView } from './components/PrivacyPolicyView';
import { ProfileMenu } from './components/ProfileMenu';
import { ScorecardView } from './components/ScorecardView';
import { ScoringDashboard } from './components/ScoringDashboard';
import { SharedMatchView } from './components/SharedMatchView';
import { SharedTournamentView } from './components/SharedTournamentView';
import { TournamentsView } from './components/TournamentsView';
import {
  createNextSuperOverPair,
  describeEventForUndo,
  deriveInningsState,
  deriveMatchResult,
  getTeamById,
  isUnderlyingMatchTie,
  undoLastEvent,
} from './engine/rules';
import { calculateTournamentBoundaryTotals, syncTournamentBracket } from './engine/tournament';
import {
  InningsRecord,
  Match,
  MatchEvent,
  MatchTieDecision,
  Team,
  Tournament,
  TournamentFixture,
} from './engine/types';
import {
  clearVerificationUrl,
  getEmailVerificationUrlParams,
} from './lib/emailVerification';
import { auth, testConnection } from './lib/firebase';
import {
  appendDeliveryToCloud,
  claimScoringLock,
  clearSyncCaches,
  createOrUpdateShareLink,
  createOrUpdateTournamentShareLink,
  deleteDeliveryFromCloud,
  deleteMatchFromCloud,
  deleteTournamentFromCloud,
  getOrCreateDeviceId,
  importUnclaimedDataToCloud,
  isLockedByOtherDevice,
  loadCloudMatches,
  loadCloudTournaments,
  loadCloudVenues,
  saveMatchToCloud,
  saveTournamentToCloud,
  saveVenueToCloud,
  ScoringLockInfo,
  subscribeSyncState,
  subscribeToMatchLock,
  syncSharedSnapshotIfLinked,
  syncTournamentShareIfLinked,
  SyncState,
  unsubscribeAllListeners,
  upsertUserProfile,
} from './lib/firestoreSync';
import { createSampleMatch } from './lib/sampleData';
import {
  addVenue,
  clearGuestStorage,
  clearScopedStorage,
  clearUnclaimedLegacyData,
  DEFAULT_VENUES,
  deleteMatch,
  deleteTournament,
  loadActiveMatchId,
  loadGuestDataForImport,
  loadMatches,
  loadTheme,
  loadTournaments,
  loadUnclaimedLegacyData,
  loadVenues,
  saveActiveMatchId,
  saveMatches,
  saveTheme,
  saveTournaments,
  saveVenues,
  setStorageScope,
  UnclaimedDeviceData,
  upsertMatch,
  upsertTournament,
} from './lib/storage';

type Screen =
  | 'home'
  | 'setup'
  | 'opening'
  | 'scoring'
  | 'innings_break'
  | 'scorecard'
  | 'result'
  | 'tournaments';

export default function App() {
  const shareIdParam = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('share');
    } catch {
      return null;
    }
  }, []);

  const tournamentShareIdParam = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('tournament');
    } catch {
      return null;
    }
  }, []);

  const [shareId, setShareId] = useState<string | null>(shareIdParam);
  const [tournamentShareId, setTournamentShareId] = useState<string | null>(
    tournamentShareIdParam
  );
  const [verifyParams, setVerifyParams] = useState(() => getEmailVerificationUrlParams());
  const [pendingVerificationOpen, setPendingVerificationOpen] = useState(false);
  const [verifySendState, setVerifySendState] = useState<{
    status?: 'sending' | 'sent' | 'error';
    message?: string;
  }>({});
  const [emailVerifiedOverride, setEmailVerifiedOverride] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [authViewOpen, setAuthViewOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup'>('login');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('saved');

  // Unclaimed device import state (ONLY legacy v1 unclaimed items or guest-mode upgrade, ALWAYS requires confirmation)
  const [pendingImport, setPendingImport] = useState<{
    data: UnclaimedDeviceData;
    cloudMatches: Match[];
    cloudTournaments: Tournament[];
  } | null>(null);
  const [importConfirmOpen, setImportConfirmOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState('');

  // Share link state for scorecard/result views
  const [shareBusy, setShareBusy] = useState(false);
  const [shareUrlCopied, setShareUrlCopied] = useState('');
  const [tourShareBusy, setTourShareBusy] = useState(false);
  const [tourShareUrlCopied, setTourShareUrlCopied] = useState('');

  // Single-device scoring lock
  const myDeviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [matchLock, setMatchLock] = useState<ScoringLockInfo | null>(null);

  // Start with EMPTY state until auth determines the active uid (or guest scope)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [matches, setMatches] = useState<Match[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [venues, setVenues] = useState<string[]>([...DEFAULT_VENUES]);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>('home');

  const [pendingFixture, setPendingFixture] = useState<{
    tournament: Tournament;
    fixture: TournamentFixture;
  } | null>(null);

  const [pendingFinishEvent, setPendingFinishEvent] = useState<{
    event: MatchEvent;
    idx: number;
    seq: number;
    finalMatch: Match;
    nextScreen: Screen;
    ballLabel: string;
    scorePreview: string;
    resultSummary: string;
  } | null>(null);

  const [scorecardReturnScreen, setScorecardReturnScreen] = useState<Screen>('home');
  const hydratedUidRef = useRef<string | null>(null);
  const activeUidRef = useRef<string | null>(null);
  const authSessionEpochRef = useRef(0);
  const upgradingFromGuestRef = useRef(false);

  const resetSessionState = useCallback((clearUidStorage?: string | null) => {
    unsubscribeAllListeners();
    clearSyncCaches();
    if (clearUidStorage) {
      clearScopedStorage(clearUidStorage);
    }
    setStorageScope(null);
    setMatches([]);
    setTournaments([]);
    setVenues([...DEFAULT_VENUES]);
    setActiveMatchId(null);
    setPendingFixture(null);
    setPendingFinishEvent(null);
    setPendingImport(null);
    setImportConfirmOpen(false);
    setImportNotice('');
    setMatchLock(null);
    setShareUrlCopied('');
    setPendingVerificationOpen(false);
    setVerifySendState({});
    setEmailVerifiedOverride(false);
    setScreen('home');
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    // Only persist activeMatchId inside the active uid (or guest) scope
    if (user?.uid) {
      saveActiveMatchId(activeMatchId, user.uid);
    } else if (guestMode) {
      saveActiveMatchId(activeMatchId, 'guest');
    }
  }, [activeMatchId, user, guestMode]);

  useEffect(() => {
    return subscribeSyncState(setSyncState);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      const epoch = ++authSessionEpochRef.current;
      const previousUid = activeUidRef.current;

      // Signed out
      if (!nextUser) {
        if (previousUid) {
          resetSessionState(previousUid);
        } else {
          unsubscribeAllListeners();
          clearSyncCaches();
          setMatchLock(null);
          setPendingImport(null);
          setImportConfirmOpen(false);
        }
        activeUidRef.current = null;
        hydratedUidRef.current = null;
        setUser(null);
        setAuthReady(true);
        return;
      }

      // Account switch (A -> B): tear down A's listeners, caches, and state BEFORE loading B
      if (previousUid && previousUid !== nextUser.uid) {
        resetSessionState(previousUid);
        hydratedUidRef.current = null;
      }

      activeUidRef.current = nextUser.uid;
      testConnection().catch(() => {});
      setUser(nextUser);
      setEmailVerifiedOverride(Boolean(nextUser.emailVerified));
      setAuthViewOpen(false);
      const cameFromGuest = upgradingFromGuestRef.current;
      upgradingFromGuestRef.current = false;
      setGuestMode(false);
      setStorageScope(nextUser.uid);

      if (hydratedUidRef.current === nextUser.uid) {
        setAuthReady(true);
        return;
      }
      hydratedUidRef.current = nextUser.uid;

      // Immediately hydrate ONLY this user's own scoped localStorage while cloud loads
      const ownLocalMatches = loadMatches(nextUser.uid);
      const ownLocalTours = loadTournaments(nextUser.uid);
      const ownLocalVenues = loadVenues(nextUser.uid);
      const ownActiveId = loadActiveMatchId(nextUser.uid);
      setMatches(ownLocalMatches);
      setTournaments(ownLocalTours);
      setVenues(ownLocalVenues);
      setActiveMatchId(ownActiveId);
      setAuthReady(true);

      try {
        if (epoch !== authSessionEpochRef.current || auth.currentUser?.uid !== nextUser.uid) {
          return;
        }
        await upsertUserProfile(nextUser);
        if (epoch !== authSessionEpochRef.current || auth.currentUser?.uid !== nextUser.uid) {
          return;
        }

        const [cloudMatches, cloudTournaments, cloudVenues] = await Promise.all([
          loadCloudMatches(nextUser.uid),
          loadCloudTournaments(nextUser.uid),
          loadCloudVenues(nextUser.uid),
        ]);
        if (epoch !== authSessionEpochRef.current || auth.currentUser?.uid !== nextUser.uid) {
          return;
        }

        // Merge ONLY this user's cloud data with this user's own uid-scoped offline cache
        const mergedMatchMap = new Map<string, Match>();
        for (const m of ownLocalMatches) mergedMatchMap.set(m.id, m);
        for (const m of cloudMatches) mergedMatchMap.set(m.id, m);
        const mergedMatches = Array.from(mergedMatchMap.values()).sort(
          (a, b) => b.updatedAt - a.updatedAt
        );
        setMatches(mergedMatches);
        saveMatches(mergedMatches, nextUser.uid);

        const mergedTourMap = new Map<string, Tournament>();
        for (const t of ownLocalTours) mergedTourMap.set(t.id, t);
        for (const t of cloudTournaments) mergedTourMap.set(t.id, t);
        const mergedTours = Array.from(mergedTourMap.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );
        setTournaments(mergedTours);
        saveTournaments(mergedTours, nextUser.uid);

        if (cloudVenues.length > 0) {
          const seen = new Set<string>();
          const mergedVenues: string[] = [];
          for (const v of [...cloudVenues, ...ownLocalVenues]) {
            const key = v.trim().toLowerCase();
            if (!key || seen.has(key)) continue;
            seen.add(key);
            mergedVenues.push(v.trim());
          }
          setVenues(mergedVenues);
          saveVenues(mergedVenues, nextUser.uid);
        }

        // Check ONLY unclaimed legacy data (or guest-mode data when upgrading directly from guest)
        // Never checks or imports another signed-in account's storage.
        const unclaimed = cameFromGuest
          ? loadGuestDataForImport() ?? loadUnclaimedLegacyData()
          : loadUnclaimedLegacyData();

        if (unclaimed) {
          const cloudMatchIds = new Set(cloudMatches.map((m) => m.id));
          const cloudTourIds = new Set(cloudTournaments.map((t) => t.id));
          const newMatches = unclaimed.matches.filter((m) => !cloudMatchIds.has(m.id));
          const newTours = unclaimed.tournaments.filter((t) => !cloudTourIds.has(t.id));
          if (newMatches.length > 0 || newTours.length > 0) {
            setPendingImport({
              data: {
                ...unclaimed,
                matches: newMatches,
                tournaments: newTours,
              },
              cloudMatches,
              cloudTournaments,
            });
          }
        }
      } catch (err) {
        if (epoch !== authSessionEpochRef.current || auth.currentUser?.uid !== nextUser.uid) {
          return;
        }
        console.error('Initial cloud sync failed:', err);
      }
    });

    return () => {
      unsub();
      unsubscribeAllListeners();
    };
  }, [resetSessionState]);

  // Subscribe to single-device scoring lock when signed in on scoring screen
  useEffect(() => {
    if (!user || screen !== 'scoring' || !activeMatchId) {
      setMatchLock(null);
      return;
    }
    const uidForListener = user.uid;
    const unsub = subscribeToMatchLock(uidForListener, activeMatchId, (lock) => {
      if (activeUidRef.current !== uidForListener) return;
      setMatchLock(lock);
    });
    return () => unsub();
  }, [user, screen, activeMatchId]);

  const activeMatch = activeMatchId
    ? matches.find((m) => m.id === activeMatchId) ?? null
    : null;

  const lockedByOther = Boolean(
    user && screen === 'scoring' && isLockedByOtherDevice(matchLock, myDeviceId)
  );

  const currentScope = user ? user.uid : guestMode ? 'guest' : null;

  const handleConfirmImport = async () => {
    if (!user || !pendingImport) return;
    const targetUid = user.uid;
    setImporting(true);
    setImportConfirmOpen(false);
    setImportNotice('');
    try {
      const { importedMatches, importedTournaments } = await importUnclaimedDataToCloud(
        targetUid,
        pendingImport.data.matches,
        pendingImport.cloudMatches,
        pendingImport.data.tournaments,
        pendingImport.cloudTournaments,
        pendingImport.data.venues
      );

      // Update ONLY this user's state and uid-scoped cache
      let nextMatches = loadMatches(targetUid);
      for (const m of pendingImport.data.matches) {
        nextMatches = upsertMatch(m, targetUid);
      }
      setMatches(nextMatches);

      let nextTours = loadTournaments(targetUid);
      for (const t of pendingImport.data.tournaments) {
        nextTours = upsertTournament(t, targetUid);
      }
      setTournaments(nextTours);

      if (pendingImport.data.venues.length > 0) {
        let nextV = loadVenues(targetUid);
        for (const v of pendingImport.data.venues) {
          nextV = addVenue(v, targetUid);
        }
        setVenues(nextV);
      }

      // Remove claimed data from unclaimed bucket so no other account is ever offered it
      if (pendingImport.data.source === 'guest') {
        clearGuestStorage();
      } else {
        clearUnclaimedLegacyData();
      }

      setPendingImport(null);
      setImportNotice(
        `Imported ${importedMatches} ${importedMatches === 1 ? 'match' : 'matches'}${
          importedTournaments > 0 ? ` and ${importedTournaments} tournament(s)` : ''
        } into your account.`
      );
      window.setTimeout(() => setImportNotice(''), 5000);
    } catch {
      setImportNotice('Could not finish importing right now. Please try again.');
    } finally {
      setImporting(false);
    }
  };

  const handleSkipImport = () => {
    setImportConfirmOpen(false);
    setPendingImport(null);
  };

  const handleTryProduct = () => {
    resetSessionState();
    setStorageScope('guest');
    const existing = loadMatches('guest');
    const sample = existing.find((m) => m.id === 'sample_match_guest_1');
    const hasBowlerChanges = Boolean(
      sample?.innings[1]?.events.some((e) => e.kind === 'change_bowler')
    );
    let nextMatches: Match[];
    let targetMatchId: string;
    if (!sample || !hasBowlerChanges) {
      const created = createSampleMatch();
      nextMatches = upsertMatch(created, 'guest');
      targetMatchId = created.id;
    } else {
      nextMatches = existing;
      targetMatchId = sample.id;
    }
    setMatches(nextMatches);
    setTournaments(loadTournaments('guest'));
    setVenues(loadVenues('guest'));
    setActiveMatchId(targetMatchId);
    setGuestMode(true);
    setAuthViewOpen(false);
    setScreen('scoring');
  };

  const commitMatch = (
    nextMatch: Match,
    cloudOptions?: { syncAllDeliveries?: boolean; claimLock?: boolean; skipCloudMatch?: boolean }
  ) => {
    if (!currentScope) return;
    const nextList = upsertMatch(nextMatch, currentScope);
    setMatches(nextList);

    if (user && !cloudOptions?.skipCloudMatch) {
      saveMatchToCloud(user.uid, nextMatch, {
        syncAllDeliveries: cloudOptions?.syncAllDeliveries,
        claimLock: cloudOptions?.claimLock,
      }).catch(() => {});
    }

    if (user) {
      const tourForStats = nextMatch.tournamentId
        ? tournaments.find((t) => t.id === nextMatch.tournamentId)
        : undefined;
      const tourBoundaryStats = tourForStats
        ? (() => {
            const totals = calculateTournamentBoundaryTotals(tourForStats.id, nextList);
            return {
              tournamentId: tourForStats.id,
              tournamentName: tourForStats.name,
              fours: totals.fours,
              sixes: totals.sixes,
            };
          })()
        : undefined;
      syncSharedSnapshotIfLinked(user.uid, nextMatch, {
        immediate: nextMatch.status === 'completed' || nextMatch.status === 'innings_break',
        tournamentStats: tourBoundaryStats,
      });
    }

    if (nextMatch.tournamentId && nextMatch.fixtureId) {
      const tour = tournaments.find((t) => t.id === nextMatch.tournamentId);
      if (tour) {
        const res = deriveMatchResult(nextMatch);
        const updatedFixtures = tour.fixtures.map((f) =>
          f.id === nextMatch.fixtureId
            ? {
                ...f,
                matchId: nextMatch.id,
                completed: nextMatch.status === 'completed',
                winnerTeamId: res.winnerTeamId,
              }
            : f
        );
        const updatedTour = syncTournamentBracket(
          { ...tour, fixtures: updatedFixtures },
          nextList
        );
        setTournaments(upsertTournament(updatedTour, currentScope));
        if (user) {
          saveTournamentToCloud(user.uid, updatedTour).catch(() => {});
          syncTournamentShareIfLinked(user.uid, updatedTour, nextList, {
            immediate: nextMatch.status === 'completed' || nextMatch.status === 'innings_break',
          });
        }
      }
    }
  };

  const evaluateInningsTransition = (match: Match): { match: Match; nextScreen: Screen } => {
    const idx = match.activeInningsIndex;
    const inn = match.innings[idx];
    if (!inn) return { match, nextScreen: 'home' };

    const st = deriveInningsState(
      inn,
      getTeamById(match, inn.battingTeamId),
      getTeamById(match, inn.bowlingTeamId),
      match.settings
    );

    if (!st.isEnded) {
      return { match: { ...match, status: 'live' }, nextScreen: 'scoring' };
    }

    const isFirstOfPair = idx === 0 || (inn.isSuperOver && idx % 2 === 0);

    if (isFirstOfPair) {
      const target = st.totalRuns + 1;
      const existsNext = Boolean(match.innings[idx + 1]);
      let nextInningsList: InningsRecord[];

      if (existsNext) {
        nextInningsList = match.innings.map((item, i) =>
          i === idx + 1 ? { ...item, target } : item
        );
      } else {
        const nextBatTeam = getTeamById(match, inn.bowlingTeamId);
        const nextBowlTeam = getTeamById(match, inn.battingTeamId);
        nextInningsList = [
          ...match.innings,
          {
            number: match.innings.length + 1,
            battingTeamId: nextBatTeam.id,
            bowlingTeamId: nextBowlTeam.id,
            openingStrikerId: null,
            openingNonStrikerId: null,
            openingBowlerId: null,
            maxOvers: match.settings.overs,
            maxWickets: nextBatTeam.players.length - 1,
            target,
            events: [],
          },
        ];
      }

      return {
        match: {
          ...match,
          innings: nextInningsList,
          activeInningsIndex: idx + 1,
          status: 'innings_break',
        },
        nextScreen: 'innings_break',
      };
    }

    const res = deriveMatchResult(match);
    const shouldAutoComplete = res.status === 'completed';

    return {
      match: {
        ...match,
        result: res,
        status: shouldAutoComplete ? 'completed' : 'live',
      },
      nextScreen: 'result',
    };
  };

  const handleCreateMatch = (match: Match) => {
    setPendingFixture(null);
    setActiveMatchId(match.id);
    commitMatch(match, { syncAllDeliveries: true, claimLock: true });
    setScreen('opening');
  };

  const handleStartInnings = (strikerId: string, nonStrikerId: string, bowlerId: string) => {
    if (!activeMatch) return;
    const idx = activeMatch.activeInningsIndex;
    const nextInnings = activeMatch.innings.map((inn, i) =>
      i === idx
        ? {
            ...inn,
            openingStrikerId: strikerId,
            openingNonStrikerId: nonStrikerId,
            openingBowlerId: bowlerId,
          }
        : inn
    );
    const updated: Match = {
      ...activeMatch,
      innings: nextInnings,
      status: 'live',
    };
    commitMatch(updated, { claimLock: true });
    setScreen('scoring');
  };

  const commitAppendedEvent = (
    event: MatchEvent,
    idx: number,
    seq: number,
    finalMatch: Match,
    nextScreen: Screen
  ) => {
    commitMatch(finalMatch, { skipCloudMatch: true });
    if (user) {
      appendDeliveryToCloud(user.uid, finalMatch, idx, seq, event).catch(() => {});
    }
    setScreen(nextScreen);
  };

  const handleAppendEvent = (event: MatchEvent) => {
    if (!activeMatch || lockedByOther) return;
    const idx = activeMatch.activeInningsIndex;
    const seq = activeMatch.innings[idx]?.events.length ?? 0;
    const nextInnings = activeMatch.innings.map((inn, i) =>
      i === idx ? { ...inn, events: [...inn.events, event] } : inn
    );
    const tentative: Match = { ...activeMatch, innings: nextInnings };
    const { match: finalMatch, nextScreen } = evaluateInningsTransition(tentative);

    // Ask for confirmation before committing a match-ending ball in the 2nd innings / Super Over chase
    if (nextScreen === 'result' && event.kind !== 'end_innings') {
      const innAfter = finalMatch.innings[idx];
      const batTeam = innAfter ? getTeamById(finalMatch, innAfter.battingTeamId) : null;
      const bowlTeam = innAfter ? getTeamById(finalMatch, innAfter.bowlingTeamId) : null;
      const finalSt =
        innAfter && batTeam && bowlTeam
          ? deriveInningsState(innAfter, batTeam, bowlTeam, finalMatch.settings)
          : null;
      const scorePreview =
        finalSt && batTeam
          ? `${batTeam.shortName} ${finalSt.totalRuns}/${finalSt.wickets} (${finalSt.oversText} ov)`
          : '';
      setPendingFinishEvent({
        event,
        idx,
        seq,
        finalMatch,
        nextScreen,
        ballLabel: describeEventForUndo(event, activeMatch.settings),
        scorePreview,
        resultSummary: finalMatch.result?.summary || 'The match will end.',
      });
      return;
    }

    commitAppendedEvent(event, idx, seq, finalMatch, nextScreen);
  };

  const handleConfirmFinishEvent = () => {
    if (!pendingFinishEvent) return;
    const { event, idx, seq, finalMatch, nextScreen } = pendingFinishEvent;
    setPendingFinishEvent(null);
    commitAppendedEvent(event, idx, seq, finalMatch, nextScreen);
  };

  const handleUndo = () => {
    if (!activeMatch || lockedByOther) return;
    const idx = activeMatch.activeInningsIndex;
    const currentEvents = activeMatch.innings[idx]?.events ?? [];
    const removedEvent = currentEvents[currentEvents.length - 1];
    const nextInnings = activeMatch.innings.map((inn, i) =>
      i === idx ? undoLastEvent(inn) : inn
    );
    const { result: _clearedResult, tieDecision: _clearedTieDecision, ...baseMatch } = activeMatch;
    void _clearedResult;
    void _clearedTieDecision;
    const updated: Match = {
      ...baseMatch,
      innings: nextInnings,
      status: 'live',
    };
    commitMatch(updated, { skipCloudMatch: true });
    if (user && removedEvent) {
      deleteDeliveryFromCloud(user.uid, updated, idx, removedEvent.id).catch(() => {});
    }
    setScreen('scoring');
  };

  const handleUpdateTeams = (teams: [Team, Team]) => {
    if (!activeMatch) return;
    commitMatch({ ...activeMatch, teams }, { syncAllDeliveries: true });
  };

  const handleStartSuperOver = () => {
    if (!activeMatch) return;
    const pair = createNextSuperOverPair(activeMatch);
    const updated: Match = {
      ...activeMatch,
      innings: [...activeMatch.innings, ...pair],
      activeInningsIndex: activeMatch.innings.length,
      status: 'opening',
    };
    commitMatch(updated, { claimLock: true });
    setScreen('opening');
  };

  const handleFinishTie = () => {
    if (!activeMatch) return;
    const res = deriveMatchResult(activeMatch);
    commitMatch({ ...activeMatch, result: res, status: 'completed' });
  };

  const handleDecideTie = (decision: MatchTieDecision) => {
    if (!activeMatch || lockedByOther) return;
    const withDecision: Match = {
      ...activeMatch,
      tieDecision: decision,
    };
    const res = deriveMatchResult(withDecision);
    const updated: Match = {
      ...withDecision,
      result: res,
      status: 'completed',
    };
    commitMatch(updated);
  };

  const handleResumeMatch = (matchId: string) => {
    const found = matches.find((m) => m.id === matchId);
    if (!found) return;
    setActiveMatchId(found.id);
    if (found.status === 'completed') {
      setScorecardReturnScreen('home');
      setScreen('scorecard');
    } else if (isUnderlyingMatchTie(found) || deriveMatchResult(found).status === 'tied') {
      setScreen('result');
    } else if (found.status === 'opening' || found.status === 'innings_break') {
      setScreen('opening');
    } else {
      const inn = found.innings[found.activeInningsIndex];
      if (!inn?.openingStrikerId || !inn?.openingBowlerId) {
        setScreen('opening');
      } else {
        setScreen('scoring');
      }
    }
  };

  const handleViewScorecard = (matchId: string, returnTo: Screen = 'home') => {
    setActiveMatchId(matchId);
    setScorecardReturnScreen(returnTo);
    setScreen('scorecard');
  };

  const handleDeleteMatch = (matchId: string) => {
    if (!currentScope) return;
    setMatches(deleteMatch(matchId, currentScope));
    if (user) {
      deleteMatchFromCloud(user.uid, matchId).catch(() => {});
    }
    if (activeMatchId === matchId) {
      setActiveMatchId(null);
      setScreen('home');
    }
  };

  const handleStartFixture = (tournament: Tournament, fixture: TournamentFixture) => {
    if (!fixture.teamAId || !fixture.teamBId) return;
    setPendingFixture({ tournament, fixture });
    setScreen('setup');
  };

  const handleAddVenue = (v: string) => {
    if (!currentScope) return;
    setVenues(addVenue(v, currentScope));
    if (user) {
      saveVenueToCloud(user.uid, v).catch(() => {});
    }
  };

  const handleSaveTournament = (t: Tournament) => {
    if (!currentScope) return;
    setTournaments(upsertTournament(t, currentScope));
    if (user) {
      saveTournamentToCloud(user.uid, t).catch(() => {});
      syncTournamentShareIfLinked(user.uid, t, matches);
    }
  };

  const handleDeleteTournament = (id: string) => {
    if (!currentScope) return;
    setTournaments(deleteTournament(id, currentScope));
    if (user) {
      deleteTournamentFromCloud(user.uid, id).catch(() => {});
    }
  };

  const handleCreateShareLink = async (match: Match) => {
    if (!user) {
      upgradingFromGuestRef.current = guestMode;
      setAuthInitialMode('signup');
      setAuthViewOpen(true);
      return;
    }
    setShareBusy(true);
    try {
      const tourForShare = match.tournamentId
        ? tournaments.find((t) => t.id === match.tournamentId)
        : undefined;
      const shareTournamentStats = tourForShare
        ? (() => {
            const totals = calculateTournamentBoundaryTotals(tourForShare.id, matches);
            return {
              tournamentId: tourForShare.id,
              tournamentName: tourForShare.name,
              fours: totals.fours,
              sixes: totals.sixes,
            };
          })()
        : undefined;
      const sid = await createOrUpdateShareLink(user.uid, match, shareTournamentStats);
      const url = `${window.location.origin}${window.location.pathname}?share=${sid}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // Ignore clipboard failure
      }
      setShareUrlCopied(url);
      window.setTimeout(() => setShareUrlCopied(''), 6000);
    } finally {
      setShareBusy(false);
    }
  };

  const handleCreateTournamentShareLink = async (tournament: Tournament) => {
    if (!user) {
      upgradingFromGuestRef.current = guestMode;
      setAuthInitialMode('signup');
      setAuthViewOpen(true);
      return;
    }
    setTourShareBusy(true);
    try {
      const sid = await createOrUpdateTournamentShareLink(user.uid, tournament, matches);
      const url = `${window.location.origin}${window.location.pathname}?tournament=${sid}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // Ignore clipboard failure
      }
      setTourShareUrlCopied(url);
      window.setTimeout(() => setTourShareUrlCopied(''), 6000);
    } finally {
      setTourShareBusy(false);
    }
  };

  // Public shared tournament hub route (no auth needed)
  if (tournamentShareId) {
    return (
      <SharedTournamentView
        shareId={tournamentShareId}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onExit={() => {
          setTournamentShareId(null);
          const url = new URL(window.location.href);
          url.searchParams.delete('tournament');
          window.history.replaceState({}, '', url.toString());
        }}
      />
    );
  }

  // Public shared scorecard route (no auth needed)
  if (shareId) {
    return (
      <SharedMatchView
        shareId={shareId}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onExit={() => {
          setShareId(null);
          const url = new URL(window.location.href);
          url.searchParams.delete('share');
          window.history.replaceState({}, '', url.toString());
        }}
      />
    );
  }

  if (privacyOpen) {
    return <PrivacyPolicyView onBack={() => setPrivacyOpen(false)} />;
  }

  // Custom email verification route (clicked from mail app — auto-verifies with zero clicks)
  if (verifyParams.isVerifyRoute && (verifyParams.oobCode || verifyParams.isVerifiedRedirect)) {
    return (
      <EmailVerificationPage
        oobCode={verifyParams.oobCode}
        verifiedRedirect={verifyParams.isVerifiedRedirect}
        user={user}
        onVerified={() => setEmailVerifiedOverride(true)}
        onContinue={() => {
          clearVerificationUrl();
          setVerifyParams({
            mode: null,
            oobCode: null,
            isVerifyRoute: false,
            isVerifiedRedirect: false,
          });
          setPendingVerificationOpen(false);
          setScreen('home');
        }}
        onGoToSignIn={() => {
          clearVerificationUrl();
          setVerifyParams({
            mode: null,
            oobCode: null,
            isVerifyRoute: false,
            isVerifiedRedirect: false,
          });
          setPendingVerificationOpen(false);
          setAuthInitialMode('login');
          setAuthViewOpen(true);
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
      </div>
    );
  }

  // Custom animated waiting page right after email/password sign-up
  if (user && pendingVerificationOpen) {
    return (
      <EmailVerificationPage
        user={user}
        initialSendStatus={verifySendState.status}
        initialSendMessage={verifySendState.message}
        onVerified={() => setEmailVerifiedOverride(true)}
        onContinue={() => {
          setPendingVerificationOpen(false);
          setScreen('home');
        }}
        onGoToSignIn={() => {
          setPendingVerificationOpen(false);
          setAuthInitialMode('login');
          setAuthViewOpen(true);
        }}
        onSignOut={() => {
          const prevUid = user.uid;
          resetSessionState(prevUid);
          activeUidRef.current = null;
          hydratedUidRef.current = null;
          auth.signOut().catch(() => {});
        }}
      />
    );
  }

  if (authViewOpen && !user) {
    return (
      <AuthScreen
        initialMode={authInitialMode}
        onBack={() => setAuthViewOpen(false)}
        onTryGuest={handleTryProduct}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onVerificationPending={(pending) => setPendingVerificationOpen(pending)}
        onVerificationSendStatus={(status, message) =>
          setVerifySendState({ status, message })
        }
      />
    );
  }

  if (!user && !guestMode) {
    return (
      <LandingPage
        onGetStarted={() => {
          upgradingFromGuestRef.current = false;
          setAuthInitialMode('login');
          setAuthViewOpen(true);
        }}
        onTryProduct={handleTryProduct}
        onOpenPrivacy={() => setPrivacyOpen(true)}
      />
    );
  }

  const activeInnings = activeMatch?.innings[activeMatch.activeInningsIndex] ?? null;

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col">
      {/* Compact single-row top bar */}
      <header className="sticky top-0 z-30 h-[52px] shrink-0 bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
        <button
          type="button"
          onClick={() => setScreen('home')}
          className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-[var(--accent)] whitespace-nowrap shrink-0"
        >
          <CricketBallIcon className="w-5 h-5 shrink-0" />
          <span>Crease</span>
        </button>

        <nav className="flex items-center gap-1 sm:gap-2">
          {user && (
            <span
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-semibold text-[var(--ink-muted)]"
              title="Cloud sync status"
            >
              {syncState === 'saved' && (
                <>
                  <Cloud className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Saved</span>
                </>
              )}
              {syncState === 'syncing' && (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--amber)]" />
                  <span>Syncing</span>
                </>
              )}
              {syncState === 'offline' && (
                <>
                  <CloudOff className="w-3.5 h-3.5" />
                  <span>Offline</span>
                </>
              )}
            </span>
          )}

          <button
            type="button"
            onClick={() => setScreen('home')}
            className={`min-h-[40px] px-2.5 sm:px-3 rounded-lg inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              screen === 'home'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Home className="w-4 h-4" />
            <span className="hidden sm:inline">Home</span>
          </button>

          {activeMatch && (screen === 'scoring' || screen === 'scorecard') && (
            <button
              type="button"
              onClick={() => {
                if (screen === 'scoring') {
                  setScorecardReturnScreen('scoring');
                  setScreen('scorecard');
                } else {
                  handleResumeMatch(activeMatch.id);
                }
              }}
              className="min-h-[40px] px-2.5 sm:px-3 rounded-lg inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)]"
            >
              <ClipboardList className="w-4 h-4" />
              <span className="hidden sm:inline">
                {screen === 'scoring' ? 'Scorecard' : 'Scorer'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setScreen('tournaments')}
            className={`min-h-[40px] px-2.5 sm:px-3 rounded-lg inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              screen === 'tournaments'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span className="hidden sm:inline">Tournaments</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)]"
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {user ? (
            <ProfileMenu
              user={user}
              emailVerified={Boolean(user.emailVerified || emailVerifiedOverride)}
              syncState={syncState}
              onOpenPrivacy={() => setPrivacyOpen(true)}
              onOpenVerificationPage={() => {
                setVerifySendState({});
                setPendingVerificationOpen(true);
              }}
              onEmailVerified={() => setEmailVerifiedOverride(true)}
              onBeforeLogout={(prevUid) => {
                resetSessionState(prevUid);
                activeUidRef.current = null;
                hydratedUidRef.current = null;
              }}
              onAccountDeleted={(prevUid) => {
                resetSessionState(prevUid);
                activeUidRef.current = null;
                hydratedUidRef.current = null;
                setUser(null);
                setGuestMode(false);
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                upgradingFromGuestRef.current = true;
                setAuthInitialMode('signup');
                setAuthViewOpen(true);
              }}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold whitespace-nowrap"
            >
              Sign in
            </button>
          )}
        </nav>
      </header>

      {/* Guest mode save prompt */}
      {!user && guestMode && (
        <div className="bg-[var(--accent-soft)] border-b border-[var(--accent)]/20 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--accent)]">
            Guest mode — stored separately on this device only.
          </span>
          <button
            type="button"
            onClick={() => {
              upgradingFromGuestRef.current = true;
              setAuthInitialMode('signup');
              setAuthViewOpen(true);
            }}
            className="font-bold text-[var(--accent)] underline hover:opacity-80"
          >
            Create account to save
          </button>
        </div>
      )}

      {/* Unclaimed device matches import prompt (requires explicit confirmation) */}
      {user && pendingImport && (
        <div className="bg-[var(--accent-soft)] border-b border-[var(--accent)]/25 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[var(--accent)]">
            <Upload className="w-4 h-4 shrink-0" />
            <span>
              {pendingImport.data.source === 'guest'
                ? `Found ${pendingImport.data.matches.length} guest demo match(es) on this device.`
                : `Found ${pendingImport.data.matches.length} unclaimed match(es) on this device.`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={() => setImportConfirmOpen(true)}
              className="min-h-[30px] px-3 rounded-lg bg-[var(--accent)] text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {importing && <Loader2 className="w-3 h-3 animate-spin" />}
              Review &amp; import
            </button>
            <button
              type="button"
              onClick={handleSkipImport}
              aria-label="Dismiss import prompt"
              className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {importNotice && (
        <div className="bg-[var(--surface)] border-b border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--accent)] text-center">
          {importNotice}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {screen === 'home' && (
          <HomeView
            matches={matches}
            tournaments={tournaments}
            onNewMatch={() => {
              setPendingFixture(null);
              setScreen('setup');
            }}
            onResumeMatch={handleResumeMatch}
            onViewScorecard={(id) => handleViewScorecard(id, 'home')}
            onDeleteMatch={handleDeleteMatch}
            onOpenTournaments={() => setScreen('tournaments')}
          />
        )}

        {screen === 'setup' && (
          <MatchSetupView
            venues={venues}
            onAddVenue={handleAddVenue}
            onCancel={() => {
              setPendingFixture(null);
              setScreen(pendingFixture ? 'tournaments' : 'home');
            }}
            onCreateMatch={handleCreateMatch}
            initialTeams={
              pendingFixture
                ? [
                    pendingFixture.tournament.teams.find(
                      (t) => t.id === pendingFixture.fixture.teamAId
                    )!,
                    pendingFixture.tournament.teams.find(
                      (t) => t.id === pendingFixture.fixture.teamBId
                    )!,
                  ]
                : undefined
            }
            initialVenue={pendingFixture?.fixture.venue || pendingFixture?.tournament.venue}
            initialSettings={pendingFixture?.tournament.settings}
            tournamentId={pendingFixture?.tournament.id}
            fixtureId={pendingFixture?.fixture.id}
            fixtureLabel={pendingFixture?.fixture.label}
          />
        )}

        {(screen === 'opening' || screen === 'innings_break') &&
          activeMatch &&
          activeInnings && (
            <OpeningSelectionView
              match={activeMatch}
              innings={activeInnings}
              onStart={handleStartInnings}
              onBack={() => setScreen('home')}
            />
          )}

        {screen === 'scoring' && activeMatch && activeInnings && (() => {
          const activeTournament = activeMatch.tournamentId
            ? tournaments.find((t) => t.id === activeMatch.tournamentId)
            : undefined;
          const activeFixture = activeTournament
            ? activeTournament.fixtures.find(
                (f) =>
                  (activeMatch.fixtureId && f.id === activeMatch.fixtureId) ||
                  f.matchId === activeMatch.id
              )
            : undefined;
          const playableFixtures = activeTournament
            ? activeTournament.fixtures.filter((f) => !f.isBye)
            : [];
          const matchNumber =
            activeFixture && !activeFixture.isBye
              ? playableFixtures.findIndex((f) => f.id === activeFixture.id) + 1
              : undefined;
          const tournamentInfo = activeTournament
            ? {
                tournamentName: activeTournament.name,
                matchNumber: matchNumber && matchNumber > 0 ? matchNumber : undefined,
                fixtureLabel: activeFixture?.label,
                boundaries: calculateTournamentBoundaryTotals(activeTournament.id, matches),
              }
            : undefined;

          return (
            <div>
              {lockedByOther && (
                <div className="mx-auto max-w-6xl px-4 pt-3">
                  <div className="rounded-xl bg-[var(--amber-soft)] border border-[var(--amber)]/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                    <div className="flex items-center gap-2 font-semibold text-[var(--amber)]">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>
                        Another device ({matchLock?.scoringDeviceLabel || 'device'}) is actively scoring this match.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => user && claimScoringLock(user.uid, activeMatch.id)}
                      className="min-h-[34px] px-3.5 rounded-lg bg-[var(--amber)] text-white text-xs font-bold"
                    >
                      Take over scoring here
                    </button>
                  </div>
                </div>
              )}
              <div className={lockedByOther ? 'pointer-events-none opacity-60' : ''}>
                <ScoringDashboard
                  match={activeMatch}
                  tournamentInfo={tournamentInfo}
                  onAppendEvent={handleAppendEvent}
                  onUndo={handleUndo}
                  onUpdateTeams={handleUpdateTeams}
                  onOpenScorecard={() => {
                    setScorecardReturnScreen('scoring');
                    setScreen('scorecard');
                  }}
                />
              </div>
            </div>
          );
        })()}

        {screen === 'scorecard' && activeMatch && (
          <div>
            {user && (
              <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-3 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={() => handleCreateShareLink(activeMatch)}
                  className="min-h-[36px] px-3.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-60"
                >
                  {shareBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : shareUrlCopied ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  {shareUrlCopied ? 'Share link copied' : 'Create read-only share link'}
                </button>
              </div>
            )}
            <ScorecardView
              match={activeMatch}
              onBack={() => setScreen(scorecardReturnScreen)}
              onUpdateTeams={handleUpdateTeams}
            />
          </div>
        )}

        {screen === 'result' && activeMatch && (
          <div>
            {user && (
              <div className="mx-auto max-w-2xl px-4 pt-5 flex justify-end">
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={() => handleCreateShareLink(activeMatch)}
                  className="min-h-[36px] px-3.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-60"
                >
                  {shareBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : shareUrlCopied ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  {shareUrlCopied ? 'Share link copied' : 'Create read-only share link'}
                </button>
              </div>
            )}
            <MatchResultView
              match={activeMatch}
              onViewScorecard={() => {
                setScorecardReturnScreen('result');
                setScreen('scorecard');
              }}
              onStartSuperOver={handleStartSuperOver}
              onFinishTie={handleFinishTie}
              onDecideTie={!lockedByOther ? handleDecideTie : undefined}
              onUndoLastBall={
                !lockedByOther &&
                (activeMatch.innings[activeMatch.activeInningsIndex]?.events.length ?? 0) > 0
                  ? handleUndo
                  : undefined
              }
              lastBallLabel={(() => {
                const evs = activeMatch.innings[activeMatch.activeInningsIndex]?.events ?? [];
                const last = evs[evs.length - 1];
                return last ? describeEventForUndo(last, activeMatch.settings) : undefined;
              })()}
              onGoHome={() => setScreen('home')}
              onOpenTournament={
                activeMatch.tournamentId ? () => setScreen('tournaments') : undefined
              }
            />
          </div>
        )}

        {screen === 'tournaments' && (
          <TournamentsView
            tournaments={tournaments}
            matches={matches}
            venues={venues}
            onAddVenue={handleAddVenue}
            onSaveTournament={handleSaveTournament}
            onDeleteTournament={handleDeleteTournament}
            onStartFixture={handleStartFixture}
            onOpenMatch={handleResumeMatch}
            onShareTournament={handleCreateTournamentShareLink}
            tournamentShareBusy={tourShareBusy}
            tournamentShareUrlCopied={tourShareUrlCopied}
            onBack={() => setScreen('home')}
          />
        )}
      </main>

      {/* Explicit Confirmation Modal for Unclaimed Import */}
      <ConfirmModal
        open={Boolean(importConfirmOpen && user && pendingImport)}
        title={
          pendingImport?.data.source === 'guest'
            ? 'Import guest matches into your account?'
            : 'Import unclaimed device matches?'
        }
        description={
          pendingImport && user
            ? `Copy ${pendingImport.data.matches.length} match(es) and ${pendingImport.data.tournaments.length} tournament(s) into ${user.email || 'your account'}? Once imported, they will be removed from unclaimed device storage so no other account on this device receives them.`
            : ''
        }
        confirmLabel="Confirm import"
        cancelLabel="Cancel"
        onCancel={() => setImportConfirmOpen(false)}
        onConfirm={handleConfirmImport}
      />

      {/* Final Match-Ending Ball Confirmation Modal */}
      <ConfirmModal
        open={Boolean(pendingFinishEvent)}
        title="Confirm final ball?"
        description={
          pendingFinishEvent
            ? `Record ${pendingFinishEvent.ballLabel}${
                pendingFinishEvent.scorePreview ? ` → ${pendingFinishEvent.scorePreview}` : ''
              }? ${pendingFinishEvent.resultSummary}`
            : ''
        }
        confirmLabel="Confirm & finish match"
        cancelLabel="Cancel"
        onCancel={() => setPendingFinishEvent(null)}
        onConfirm={handleConfirmFinishEvent}
      />
    </div>
  );
}
