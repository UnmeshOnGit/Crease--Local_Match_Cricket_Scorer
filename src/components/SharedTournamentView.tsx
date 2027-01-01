import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  Moon,
  ShieldAlert,
  Sun,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { formatRate } from '../engine/rules';
import { formatNRR } from '../engine/tournament';
import { Tournament, TournamentFixture } from '../engine/types';
import {
  LoadedTournamentShare,
  SharedMatchSummary,
  subscribeToSharedTournament,
} from '../lib/firestoreSync';
import { BoundaryMilestoneData, BoundaryMilestoneModal } from './BoundaryMilestoneModal';
import { CricketBallIcon } from './BrandLogo';
import { OdometerScore } from './OdometerScore';
import { RunRateProjected } from './RunRateProjected';
import { SharedMatchView } from './SharedMatchView';

interface SharedTournamentViewProps {
  shareId: string;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onExit: () => void;
}

type HubTab = 'fixtures' | 'table' | 'bracket' | 'stats';

function formatUpdatedTime(ms: number | null): string | null {
  if (!ms) return null;
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return null;
  }
}

function getTeamLabel(tournament: Tournament, id: string | null, placeholder?: string): string {
  if (id) {
    const found = tournament.teams.find((t) => t.id === id);
    if (found) return found.name;
  }
  return placeholder || 'TBD';
}

function getTeamShort(tournament: Tournament, id: string | null, placeholder?: string): string {
  if (id) {
    const found = tournament.teams.find((t) => t.id === id);
    if (found) return found.shortName || found.name;
  }
  return placeholder || 'TBD';
}

function getFixtureResultLine(
  tournament: Tournament,
  fix: TournamentFixture,
  summary: SharedMatchSummary | undefined
): string | null {
  if (fix.manualResult) {
    if (fix.manualResult.summary) return fix.manualResult.summary;
    const teamA = getTeamLabel(tournament, fix.teamAId, fix.placeholderA);
    const teamB = getTeamLabel(tournament, fix.teamBId, fix.placeholderB);
    if (fix.manualResult.outcome === 'teamA') return `${teamA} won`;
    if (fix.manualResult.outcome === 'teamB') return `${teamB} won`;
    if (fix.manualResult.outcome === 'tie') return 'Match tied';
    return 'No result';
  }
  if (summary?.resultSummary) return summary.resultSummary;
  if (fix.decisionWinnerTeamId) {
    const winner = getTeamLabel(tournament, fix.decisionWinnerTeamId);
    return `${winner} advances${fix.decisionReason ? ` (${fix.decisionReason})` : ''}`;
  }
  if (summary?.status === 'live' || summary?.status === 'innings_break') {
    return summary.tossSummary || null;
  }
  return null;
}

function groupFixturesByRound(tournament: Tournament) {
  const groupOnly = tournament.fixtures.filter((f) => f.round === 'group');
  const koOnly = tournament.fixtures.filter((f) => f.round !== 'group');

  const sections: Array<{ key: string; title: string; items: TournamentFixture[] }> = [];

  if (groupOnly.length > 0) {
    const roundNumbers = Array.from(new Set(groupOnly.map((f) => f.roundNumber ?? 0))).sort(
      (a, b) => a - b
    );
    for (const rn of roundNumbers) {
      const items = groupOnly
        .filter((f) => (f.roundNumber ?? 0) === rn)
        .sort((a, b) => (a.groupId ?? '').localeCompare(b.groupId ?? ''));
      sections.push({
        key: `grp_r${rn}`,
        title: rn > 0 ? `Group stage · Round ${rn}` : 'Group stage',
        items,
      });
    }
  }

  if (koOnly.length > 0) {
    const koRounds = Array.from(new Set(koOnly.map((f) => f.roundNumber ?? 1))).sort(
      (a, b) => a - b
    );
    for (const rn of koRounds) {
      const items = koOnly
        .filter((f) => (f.roundNumber ?? 1) === rn)
        .sort((a, b) => (a.bracketIndex ?? 0) - (b.bracketIndex ?? 0));
      sections.push({
        key: `ko_r${rn}`,
        title:
          items.find((i) => i.round !== 'third_place')?.roundLabel ??
          items[0]?.roundLabel ??
          'Knockouts',
        items,
      });
    }
  }

  return sections;
}

function groupKnockoutRounds(tournament: Tournament) {
  const koOnly = tournament.fixtures.filter((f) => f.round !== 'group');
  const koRounds = Array.from(new Set(koOnly.map((f) => f.roundNumber ?? 1))).sort(
    (a, b) => a - b
  );
  return koRounds.map((rn) => {
    const items = koOnly
      .filter((f) => (f.roundNumber ?? 1) === rn)
      .sort((a, b) => (a.bracketIndex ?? 0) - (b.bracketIndex ?? 0));
    return {
      key: `ko_${rn}`,
      title:
        items.find((i) => i.round !== 'third_place')?.roundLabel ??
        items[0]?.roundLabel ??
        'Knockouts',
      items,
    };
  });
}

export const SharedTournamentView: React.FC<SharedTournamentViewProps> = ({
  shareId,
  theme,
  onToggleTheme,
  onExit,
}) => {
  const [data, setData] = useState<LoadedTournamentShare | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connectionLost, setConnectionLost] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [tab, setTab] = useState<HubTab>('fixtures');
  const [openMatchShareId, setOpenMatchShareId] = useState<string | null>(null);
  const [justUpdated, setJustUpdated] = useState(false);
  const [boundaryMilestone, setBoundaryMilestone] = useState<BoundaryMilestoneData | null>(null);

  const prevUpdatedAtRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevBoundariesRef = useRef<{ fours: number; sixes: number } | null>(null);
  const openMatchShareIdRef = useRef<string | null>(openMatchShareId);
  openMatchShareIdRef.current = openMatchShareId;

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    prevUpdatedAtRef.current = null;
    setLoading(true);
    setError('');
    setConnectionLost(false);

    const unsubscribe = subscribeToSharedTournament(
      shareId,
      (res) => {
        if (!active) return;
        setLoading(false);
        setConnectionLost(false);

        if (!res) {
          setData(null);
          setError('This shared tournament link does not exist or has been removed.');
          return;
        }

        setError('');
        setData(res);

        const prevB = prevBoundariesRef.current;
        if (prevB && !openMatchShareIdRef.current) {
          const addedSixes = res.boundaryTotals.sixes - prevB.sixes;
          const addedFours = res.boundaryTotals.fours - prevB.fours;
          if (addedSixes > 0 || addedFours > 0) {
            setBoundaryMilestone({
              id: `${res.shareId}_${res.boundaryTotals.fours}_${res.boundaryTotals.sixes}_${Date.now()}`,
              kind: addedSixes > 0 ? 'six' : 'four',
              tournamentName: res.name,
              totalFours: res.boundaryTotals.fours,
              totalSixes: res.boundaryTotals.sixes,
            });
          }
        }
        prevBoundariesRef.current = {
          fours: res.boundaryTotals.fours,
          sixes: res.boundaryTotals.sixes,
        };

        if (
          prevUpdatedAtRef.current !== null &&
          res.updatedAtMs !== null &&
          res.updatedAtMs !== prevUpdatedAtRef.current
        ) {
          setJustUpdated(true);
          if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
          pulseTimerRef.current = setTimeout(() => setJustUpdated(false), 1800);
        }
        prevUpdatedAtRef.current = res.updatedAtMs;
      },
      () => {
        if (!active) return;
        setLoading(false);
        setData((prev) => {
          if (!prev) {
            setError('Could not load this shared tournament right now.');
          } else {
            setConnectionLost(true);
          }
          return prev;
        });
      }
    );

    return () => {
      active = false;
      unsubscribe();
      if (pulseTimerRef.current) {
        clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = null;
      }
    };
  }, [shareId]);

  const liveFixtures = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const list: Array<{ fixture: TournamentFixture; summary: SharedMatchSummary }> = [];
    for (const fix of data.tournament.fixtures) {
      if (!fix.matchId || seen.has(fix.matchId)) continue;
      const summary = data.matchSummaries[fix.matchId];
      if (summary && (summary.status === 'live' || summary.status === 'innings_break')) {
        seen.add(fix.matchId);
        list.push({ fixture: fix, summary });
      }
    }
    return list;
  }, [data]);

  const roundSections = useMemo(
    () => (data ? groupFixturesByRound(data.tournament) : []),
    [data]
  );

  const knockoutRounds = useMemo(
    () => (data ? groupKnockoutRounds(data.tournament) : []),
    [data]
  );

  // If viewer tapped into a specific match scorecard, render the live SharedMatchView seamlessly
  if (openMatchShareId) {
    return (
      <SharedMatchView
        shareId={openMatchShareId}
        backLabel="Back to tournament"
        tournamentStatsOverride={
          data
            ? {
                tournamentId: data.tournamentId,
                tournamentName: data.name,
                fours: data.boundaryTotals.fours,
                sixes: data.boundaryTotals.sixes,
              }
            : undefined
        }
        theme={theme}
        onToggleTheme={onToggleTheme}
        onExit={() => setOpenMatchShareId(null)}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
        <p className="text-sm font-semibold text-[var(--ink-muted)]">
          Connecting to tournament hub…
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 text-center">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--wicket-soft)] text-[var(--wicket)] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold">Tournament unavailable</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">{error}</p>
          <button
            type="button"
            onClick={onExit}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            Go to Crease
          </button>
        </div>
      </div>
    );
  }

  const { tournament, matchShares, matchSummaries, groupTables, leaderboards, boundaryTotals } = data;
  const updatedTimeText = formatUpdatedTime(data.updatedAtMs);
  const showOfflineBanner = !isOnline || connectionLost || Boolean(data.fromCache);
  const hasAnyLive = liveFixtures.length > 0 || data.hasLiveMatch;
  const nonByeFixtures = tournament.fixtures.filter((f) => !f.isBye);
  const allCompleted =
    nonByeFixtures.length > 0 &&
    nonByeFixtures.every((f) => f.completed || Boolean(f.manualResult));

  const formatSummary =
    tournament.format === 'knockout'
      ? 'Straight knockout'
      : tournament.groups && tournament.groups.length > 0
      ? `${tournament.groups.length} groups · Top ${tournament.qualifiersPerGroup ?? 2} qualify`
      : 'Round robin';

  const hasKnockouts = knockoutRounds.length > 0;
  const availableTabs: Array<{ id: HubTab; label: string }> = [
    { id: 'fixtures', label: 'Fixtures' },
    ...(groupTables.length > 0 ? [{ id: 'table' as const, label: 'Points Table' }] : []),
    ...(hasKnockouts ? [{ id: 'bracket' as const, label: 'Bracket' }] : []),
    { id: 'stats', label: 'Top Performers' },
  ];
  const activeTab: HubTab = availableTabs.some((t) => t.id === tab) ? tab : 'fixtures';

  const renderMatchScoreLines = (summary: SharedMatchSummary | undefined) => {
    if (!summary || summary.inningsScores.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[var(--ink)]">
        {summary.inningsScores.map((inn, idx) => (
          <span key={`${summary.matchId}_${idx}`} className="inline-flex items-baseline gap-1.5">
            <span className="font-semibold text-[var(--ink-muted)]">{inn.shortName}</span>
            <span className="font-extrabold">
              <OdometerScore runs={inn.runs} wickets={inn.wickets} />
            </span>
            <span className="text-[var(--ink-muted)]">({inn.oversText})</span>
          </span>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)]">
      <header className="sticky top-0 z-20 h-[52px] bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-2 text-sm font-extrabold font-display text-[var(--accent)] hover:opacity-85 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-[var(--ink-muted)]" />
          <CricketBallIcon className="w-4 h-4 shrink-0" />
          <span>Crease</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          {showOfflineBanner ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--amber)] shrink-0">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{isOnline ? 'Reconnecting…' : 'Offline'}</span>
            </span>
          ) : hasAnyLive ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--accent)] shrink-0">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--accent)]" />
              </span>
              <span>Live</span>
            </span>
          ) : allCompleted ? (
            <span className="text-xs font-bold text-[var(--ink-muted)] shrink-0">Completed</span>
          ) : (
            <span className="text-xs font-bold text-[var(--ink-muted)] shrink-0">Fixtures</span>
          )}
          <span className="text-[var(--border-subtle)] hidden sm:inline" aria-hidden="true">
            |
          </span>
          <span className="text-xs font-semibold text-[var(--ink-muted)] hidden sm:inline truncate">
            Read-only
          </span>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors shrink-0"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-3.5 sm:px-6 py-4 sm:py-6 pb-16 space-y-5">
        {/* Tournament Hero */}
        <section
          className={`rounded-2xl bg-[var(--surface)] border p-4 sm:p-5 transition-colors duration-500 ${
            justUpdated ? 'border-[var(--accent)]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)]">
                <Trophy className="w-3.5 h-3.5" />
                <span>Tournament hub</span>
              </div>
              <h1 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--ink)]">
                {data.name}
              </h1>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                {formatSummary} · {tournament.teams.length} teams · {tournament.settings.overs}{' '}
                overs
                {data.venue ? ` · ${data.venue}` : ''}
              </p>
            </div>
            {updatedTimeText && (
              <span
                className={`text-[11px] font-mono tabular-nums shrink-0 transition-colors ${
                  justUpdated ? 'text-[var(--accent)] font-bold' : 'text-[var(--ink-muted)]'
                }`}
              >
                {justUpdated ? 'Updated just now' : `Updated ${updatedTimeText}`}
              </span>
            )}
          </div>
        </section>

        {/* Dedicated Live Now Section */}
        {liveFixtures.length > 0 && (
          <section aria-label="Live matches" className="space-y-2.5">
            <div className="flex items-center gap-2 px-1">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--accent)]" />
              </span>
              <h2 className="text-sm font-extrabold text-[var(--ink)]">Live now</h2>
              <span className="text-xs font-mono font-semibold text-[var(--ink-muted)] tabular-nums">
                ({liveFixtures.length})
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {liveFixtures.map(({ fixture: fix, summary }) => {
                const matchShareId = fix.matchId ? matchShares[fix.matchId] : undefined;
                const isBreak = summary.status === 'innings_break';
                const teamA = getTeamLabel(tournament, fix.teamAId, fix.placeholderA);
                const teamB = getTeamLabel(tournament, fix.teamBId, fix.placeholderB);

                return (
                  <button
                    key={fix.id}
                    type="button"
                    disabled={!matchShareId}
                    onClick={() => matchShareId && setOpenMatchShareId(matchShareId)}
                    className={`w-full text-left rounded-2xl bg-[var(--surface)] border p-4 transition-colors ${
                      matchShareId
                        ? 'border-[var(--accent)]/60 hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/25 cursor-pointer'
                        : 'border-[var(--border-subtle)] cursor-default'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--ink-muted)] truncate">
                        {fix.label}
                        {fix.venue || summary.venue ? ` · ${fix.venue || summary.venue}` : ''}
                      </p>
                      <span
                        className={`text-[11px] font-extrabold shrink-0 ${
                          isBreak ? 'text-[var(--amber)]' : 'text-[var(--accent)]'
                        }`}
                      >
                        {isBreak ? 'Innings break' : 'Live'}
                      </span>
                    </div>

                    <p className="mt-1 text-base font-extrabold text-[var(--ink)]">
                      {teamA} vs {teamB}
                    </p>

                    <div className="mt-2.5 space-y-1.5">
                      {summary.inningsScores.map((inn, idx) => {
                        const isActiveInn = idx === summary.activeInningsIndex;
                        return (
                          <div
                            key={`${summary.matchId}_live_${idx}`}
                            className="flex items-baseline justify-between gap-2"
                          >
                            <span
                              className={`text-sm font-bold ${
                                isActiveInn ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {inn.shortName}
                            </span>
                            <span className="font-mono tabular-nums text-sm sm:text-base">
                              <span
                                className={
                                  isActiveInn
                                    ? 'font-extrabold text-[var(--ink)]'
                                    : 'font-bold text-[var(--ink-muted)]'
                                }
                              >
                                <OdometerScore runs={inn.runs} wickets={inn.wickets} />
                              </span>
                              <span className="text-xs text-[var(--ink-muted)] ml-1.5">
                                ({inn.oversText} ov)
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3 font-mono font-bold tabular-nums text-[var(--ink-muted)]">
                        {summary.currentRunRate !== null && (
                          <RunRateProjected
                            currentRunRate={summary.currentRunRate}
                            maxOvers={tournament.settings.overs}
                            canProject={summary.status === 'live' && summary.target === null}
                            rateLabel="CRR"
                          />
                        )}
                        {summary.requiredRunRate !== null && summary.target !== null && (
                          <span className="text-[var(--accent)]">
                            RRR {formatRate(summary.requiredRunRate)} · Target {summary.target}
                          </span>
                        )}
                      </div>
                      {matchShareId && (
                        <span className="inline-flex items-center gap-1 font-bold text-[var(--accent)] shrink-0">
                          <span>View live scorecard</span>
                          <ChevronRight className="w-4 h-4" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] overflow-x-auto w-fit max-w-full">
          {availableTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
                activeTab === item.id
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* FIXTURES TAB */}
        {activeTab === 'fixtures' && (
          <div className="space-y-6">
            {roundSections.length === 0 ? (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--ink-muted)]">
                No fixtures have been published yet.
              </div>
            ) : (
              roundSections.map((section) => (
                <section key={section.key} className="space-y-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-muted)] px-1">
                    {section.title}
                  </h2>

                  <div className="grid grid-cols-1 gap-3">
                    {section.items.map((fix) => {
                      if (fix.isBye) {
                        return (
                          <div
                            key={fix.id}
                            className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-muted)]/50 px-4 py-3 flex items-center justify-between gap-2 text-sm"
                          >
                            <span className="font-semibold text-[var(--ink-muted)]">
                              {fix.label}
                            </span>
                            <span className="font-bold text-[var(--ink)]">
                              {getTeamLabel(tournament, fix.byeTeamId ?? fix.teamAId)} — Bye
                            </span>
                          </div>
                        );
                      }

                      const summary = fix.matchId ? matchSummaries[fix.matchId] : undefined;
                      const matchShareId = fix.matchId ? matchShares[fix.matchId] : undefined;
                      const isLive =
                        summary?.status === 'live' || summary?.status === 'innings_break';
                      const isDone =
                        fix.completed ||
                        Boolean(fix.manualResult) ||
                        summary?.status === 'completed';
                      const resultLine = getFixtureResultLine(tournament, fix, summary);
                      const scheduleMeta = [fix.dateISO, fix.time, fix.venue]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <div
                          key={fix.id}
                          onClick={
                            matchShareId ? () => setOpenMatchShareId(matchShareId) : undefined
                          }
                          role={matchShareId ? 'button' : undefined}
                          tabIndex={matchShareId ? 0 : undefined}
                          onKeyDown={
                            matchShareId
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setOpenMatchShareId(matchShareId);
                                  }
                                }
                              : undefined
                          }
                          className={`rounded-2xl bg-[var(--surface)] border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            isLive
                              ? 'border-[var(--accent)]/60'
                              : 'border-[var(--border-subtle)]'
                          } ${
                            matchShareId
                              ? 'cursor-pointer hover:border-[var(--accent)]/70'
                              : ''
                          }`}
                        >
                          <div className="min-w-0 space-y-1.5 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-semibold text-[var(--ink-muted)]">
                                {fix.label}
                                {fix.round !== 'group' ? ' · Knockout' : ''}
                                {scheduleMeta ? ` · ${scheduleMeta}` : ''}
                              </span>
                              {isLive ? (
                                <span
                                  className={`font-extrabold ${
                                    summary?.status === 'innings_break'
                                      ? 'text-[var(--amber)]'
                                      : 'text-[var(--accent)]'
                                  }`}
                                >
                                  {summary?.status === 'innings_break' ? 'Innings break' : 'Live'}
                                </span>
                              ) : isDone ? (
                                <span className="font-bold text-[var(--ink-muted)]">Final</span>
                              ) : (
                                <span className="font-semibold text-[var(--ink-muted)]">
                                  Upcoming
                                </span>
                              )}
                            </div>

                            <p className="text-base font-bold text-[var(--ink)]">
                              {getTeamLabel(tournament, fix.teamAId, fix.placeholderA)} vs{' '}
                              {getTeamLabel(tournament, fix.teamBId, fix.placeholderB)}
                            </p>

                            {renderMatchScoreLines(summary)}

                            {resultLine && (
                              <p
                                className={`text-xs font-semibold ${
                                  isLive ? 'text-[var(--ink-muted)]' : 'text-[var(--accent)]'
                                }`}
                              >
                                {resultLine}
                              </p>
                            )}
                          </div>

                          {matchShareId && (
                            <div className="shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMatchShareId(matchShareId);
                                }}
                                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors ${
                                  isLive
                                    ? 'bg-[var(--accent)] text-white'
                                    : 'bg-[var(--surface-muted)] text-[var(--ink)] border border-[var(--border-subtle)] hover:border-[var(--ink-muted)]'
                                }`}
                              >
                                <ClipboardList className="w-3.5 h-3.5" />
                                <span>{isLive ? 'Live scorecard' : 'Scorecard'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        )}

        {/* POINTS TABLE TAB */}
        {activeTab === 'table' && (
          <div className="space-y-5">
            {groupTables.map((group) => (
              <section
                key={group.id}
                className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-[var(--ink)]">{group.label}</h2>
                  {tournament.groups && tournament.qualifiersPerGroup && (
                    <span className="text-[11px] font-semibold text-[var(--accent)]">
                      Top {tournament.qualifiersPerGroup} advance
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)]">
                        <th className="py-2.5 px-4">#</th>
                        <th className="py-2.5 px-2">Team</th>
                        <th className="py-2.5 px-2 text-right">P</th>
                        <th className="py-2.5 px-2 text-right">W</th>
                        <th className="py-2.5 px-2 text-right">L</th>
                        <th className="py-2.5 px-2 text-right">T</th>
                        <th className="py-2.5 px-2 text-right">NR</th>
                        <th className="py-2.5 px-2 text-right">Pts</th>
                        <th className="py-2.5 px-4 text-right">NRR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                      {group.rows.map((row, idx) => {
                        const qualifies = Boolean(
                          tournament.groups &&
                            tournament.qualifiersPerGroup &&
                            idx < tournament.qualifiersPerGroup
                        );
                        return (
                          <tr
                            key={row.teamId}
                            className={qualifies ? 'bg-[var(--accent-soft)]/40' : ''}
                          >
                            <td className="py-3 px-4 font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-2 font-bold text-[var(--ink)] whitespace-nowrap">
                              {row.teamName}
                            </td>
                            <td className="py-3 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                              {row.played}
                            </td>
                            <td className="py-3 px-2 text-right font-mono text-[var(--ink)] tabular-nums">
                              {row.won}
                            </td>
                            <td className="py-3 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                              {row.lost}
                            </td>
                            <td className="py-3 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                              {row.tied}
                            </td>
                            <td className="py-3 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                              {row.noResult}
                            </td>
                            <td className="py-3 px-2 text-right font-mono font-extrabold text-[var(--accent)] tabular-nums">
                              {row.points}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[var(--ink)] tabular-nums">
                              {formatNRR(row.nrr)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}

        {/* READ-ONLY BRACKET TAB */}
        {activeTab === 'bracket' && (
          <div className="space-y-5">
            {knockoutRounds.map((round) => (
              <section key={round.key} className="space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-muted)] px-1">
                  {round.title}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {round.items.map((fix) => {
                    const summary = fix.matchId ? matchSummaries[fix.matchId] : undefined;
                    const matchShareId = fix.matchId ? matchShares[fix.matchId] : undefined;
                    const isLive =
                      summary?.status === 'live' || summary?.status === 'innings_break';
                    const winnerId = fix.winnerTeamId ?? fix.decisionWinnerTeamId ?? null;
                    const scoreForTeam = (teamId: string | null) => {
                      if (!summary || !teamId) return null;
                      return summary.inningsScores.find((s) => s.teamId === teamId) ?? null;
                    };
                    const scoreA = scoreForTeam(fix.teamAId);
                    const scoreB = scoreForTeam(fix.teamBId);
                    const resultLine = getFixtureResultLine(tournament, fix, summary);

                    return (
                      <div
                        key={fix.id}
                        onClick={
                          matchShareId ? () => setOpenMatchShareId(matchShareId) : undefined
                        }
                        role={matchShareId ? 'button' : undefined}
                        tabIndex={matchShareId ? 0 : undefined}
                        onKeyDown={
                          matchShareId
                            ? (e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setOpenMatchShareId(matchShareId);
                                }
                              }
                            : undefined
                        }
                        className={`rounded-2xl bg-[var(--surface)] border p-4 space-y-2.5 transition-colors ${
                          isLive
                            ? 'border-[var(--accent)]/60'
                            : 'border-[var(--border-subtle)]'
                        } ${
                          matchShareId ? 'cursor-pointer hover:border-[var(--accent)]' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--ink-muted)]">
                            {fix.label}
                          </span>
                          {isLive ? (
                            <span className="font-extrabold text-[var(--accent)]">
                              {summary?.status === 'innings_break' ? 'Innings break' : 'Live'}
                            </span>
                          ) : fix.completed || fix.manualResult ? (
                            <span className="font-bold text-[var(--ink-muted)]">Final</span>
                          ) : null}
                        </div>

                        <div className="space-y-1.5 text-sm">
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`truncate ${
                                winnerId && winnerId === fix.teamAId
                                  ? 'font-extrabold text-[var(--accent)]'
                                  : 'font-bold text-[var(--ink)]'
                              }`}
                            >
                              {getTeamShort(tournament, fix.teamAId, fix.placeholderA)}
                            </span>
                            {scoreA && (
                              <span className="font-mono text-xs font-bold tabular-nums text-[var(--ink)] shrink-0 inline-flex items-baseline gap-1">
                                <OdometerScore runs={scoreA.runs} wickets={scoreA.wickets} />
                                <span className="text-[var(--ink-muted)]">({scoreA.oversText})</span>
                              </span>
                            )}
                          </div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`truncate ${
                                winnerId && winnerId === fix.teamBId
                                  ? 'font-extrabold text-[var(--accent)]'
                                  : 'font-bold text-[var(--ink)]'
                              }`}
                            >
                              {getTeamShort(tournament, fix.teamBId, fix.placeholderB)}
                            </span>
                            {scoreB && (
                              <span className="font-mono text-xs font-bold tabular-nums text-[var(--ink)] shrink-0 inline-flex items-baseline gap-1">
                                <OdometerScore runs={scoreB.runs} wickets={scoreB.wickets} />
                                <span className="text-[var(--ink-muted)]">({scoreB.oversText})</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {(resultLine || matchShareId) && (
                          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
                            <span className="text-[var(--ink-muted)] truncate">
                              {resultLine || 'Match scorecard available'}
                            </span>
                            {matchShareId && (
                              <span className="font-bold text-[var(--accent)] shrink-0">
                                {isLive ? 'Live →' : 'View →'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* TOP PERFORMERS TAB */}
        {activeTab === 'stats' && (
          <div className="space-y-4">
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)] mb-3">
                Tournament boundaries
              </h2>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-3 py-2.5 text-center">
                  <p className="font-mono text-2xl font-black text-[var(--accent)] tabular-nums leading-none">
                    {boundaryTotals.fours}
                  </p>
                  <p className="mt-1 text-[11px] font-bold text-[var(--ink-muted)]">Fours (4s)</p>
                </div>
                <div className="rounded-xl bg-[var(--amber-soft)] border border-[var(--amber)]/30 px-3 py-2.5 text-center">
                  <p className="font-mono text-2xl font-black text-[var(--amber)] tabular-nums leading-none">
                    {boundaryTotals.sixes}
                  </p>
                  <p className="mt-1 text-[11px] font-bold text-[var(--ink-muted)]">Sixes (6s)</p>
                </div>
                <div className="rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-3 py-2.5 text-center">
                  <p className="font-mono text-2xl font-black text-[var(--ink)] tabular-nums leading-none">
                    {boundaryTotals.fours + boundaryTotals.sixes}
                  </p>
                  <p className="mt-1 text-[11px] font-bold text-[var(--ink-muted)]">Total</p>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
                <h2 className="text-sm font-bold text-[var(--ink)]">Top run scorers</h2>
              </div>
              {leaderboards.batters.length === 0 ? (
                <p className="p-5 text-xs text-[var(--ink-muted)]">No innings played yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)]">
                        <th className="py-2 px-4">Batter</th>
                        <th className="py-2 px-2 text-right">R</th>
                        <th className="py-2 px-2 text-right">Inn</th>
                        <th className="py-2 px-2 text-right">HS</th>
                        <th className="py-2 px-4 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {leaderboards.batters.slice(0, 10).map((b) => (
                        <tr key={`${b.teamId}_${b.playerId}`}>
                          <td className="py-2.5 px-4">
                            <p className="font-bold text-[var(--ink)]">{b.playerName}</p>
                            <p className="text-[11px] text-[var(--ink-muted)]">{b.teamName}</p>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-extrabold text-[var(--ink)] tabular-nums">
                            {b.runs}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                            {b.innings}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                            {b.highestScore}
                            {b.highestNotOut ? '*' : ''}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                            {formatRate(b.strikeRate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
                <h2 className="text-sm font-bold text-[var(--ink)]">Top wicket takers</h2>
              </div>
              {leaderboards.bowlers.length === 0 ? (
                <p className="p-5 text-xs text-[var(--ink-muted)]">No overs bowled yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)]">
                        <th className="py-2 px-4">Bowler</th>
                        <th className="py-2 px-2 text-right">W</th>
                        <th className="py-2 px-2 text-right">O</th>
                        <th className="py-2 px-2 text-right">Best</th>
                        <th className="py-2 px-4 text-right">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {leaderboards.bowlers.slice(0, 10).map((bw) => (
                        <tr key={`${bw.teamId}_${bw.playerId}`}>
                          <td className="py-2.5 px-4">
                            <p className="font-bold text-[var(--ink)]">{bw.playerName}</p>
                            <p className="text-[11px] text-[var(--ink-muted)]">{bw.teamName}</p>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-extrabold text-[var(--wicket)] tabular-nums">
                            {bw.wickets}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                            {bw.oversText}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                            {bw.bestWickets}/{bw.bestRuns}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                            {formatRate(bw.economy)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            </div>
          </div>
        )}
      </main>
      <BoundaryMilestoneModal
        milestone={boundaryMilestone}
        onDismiss={() => setBoundaryMilestone(null)}
        durationMs={3500}
      />
    </div>
  );
};
