import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  ClipboardList,
  Gavel,
  Link2,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { formatRate } from '../engine/rules';
import {
  calculatePointsTable,
  calculateTournamentBoundaryTotals,
  calculateTournamentLeaderboards,
  formatNRR,
  generateKnockoutFixtures,
  getPointsSystem,
  hasPlayedTournamentMatches,
  resolveFixtureOutcome,
  syncTournamentBracket,
} from '../engine/tournament';
import {
  FixtureManualResult,
  Match,
  PointsTableRow,
  Tournament,
  TournamentFixture,
  TournamentPointsSystem,
} from '../engine/types';
import { ConfirmModal } from './ConfirmModal';
import { TournamentBracket } from './TournamentBracket';
import { TournamentCreator } from './TournamentCreator';
import {
  FixtureResultModal,
  FixtureScheduleModal,
  KnockoutDecisionModal,
} from './TournamentFixturesModals';

interface TournamentsViewProps {
  tournaments: Tournament[];
  matches: Match[];
  venues: string[];
  onAddVenue: (venueName: string) => void;
  onSaveTournament: (t: Tournament) => void;
  onDeleteTournament: (id: string) => void;
  onStartFixture: (tournament: Tournament, fixture: TournamentFixture) => void;
  onOpenMatch: (matchId: string) => void;
  onShareTournament?: (tournament: Tournament) => void;
  tournamentShareBusy?: boolean;
  tournamentShareUrlCopied?: string;
  onBack: () => void;
}

export const TournamentsView: React.FC<TournamentsViewProps> = ({
  tournaments,
  matches,
  venues,
  onAddVenue,
  onSaveTournament,
  onDeleteTournament,
  onStartFixture,
  onOpenMatch,
  onShareTournament,
  tournamentShareBusy = false,
  tournamentShareUrlCopied = '',
  onBack,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(tournaments[0]?.id ?? null);
  const [creating, setCreating] = useState(tournaments.length === 0);
  const [regenerating, setRegenerating] = useState(false);
  const [regenWarnOpen, setRegenWarnOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'table' | 'fixtures' | 'bracket' | 'stats'>('fixtures');
  const [deleteTarget, setDeleteTarget] = useState<Tournament | null>(null);
  const [showPointsEditor, setShowPointsEditor] = useState(false);

  const [scheduleTarget, setScheduleTarget] = useState<TournamentFixture | null>(null);
  const [resultTarget, setResultTarget] = useState<TournamentFixture | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<TournamentFixture | null>(null);

  const rawSelected = tournaments.find((t) => t.id === selectedId) ?? null;

  // Always derive synced bracket projection for display without mutating saved match data
  const selected = useMemo(
    () => (rawSelected ? syncTournamentBracket(rawSelected, matches) : null),
    [rawSelected, matches]
  );

  const matchMap = useMemo(() => new Map(matches.map((m) => [m.id, m])), [matches]);

  const groupTables = useMemo(() => {
    if (!selected) return [] as Array<{ id: string; label: string; rows: PointsTableRow[] }>;
    if (selected.format === 'knockout') return [];
    if (selected.groups && selected.groups.length > 0) {
      return selected.groups.map((grp) => ({
        id: grp.id,
        label: grp.label,
        rows: calculatePointsTable(selected, matches, grp.id),
      }));
    }
    return [
      {
        id: 'default',
        label: 'Points Table',
        rows: calculatePointsTable(selected, matches),
      },
    ];
  }, [selected, matches]);

  const leaderboards = useMemo(
    () =>
      selected
        ? calculateTournamentLeaderboards(selected, matches)
        : { batters: [], bowlers: [] },
    [selected, matches]
  );

  const boundaryTotals = useMemo(
    () =>
      selected ? calculateTournamentBoundaryTotals(selected.id, matches) : { fours: 0, sixes: 0 },
    [selected, matches]
  );

  const persistTournamentWithSync = (draft: Tournament, markEditedFrom?: string) => {
    const synced = syncTournamentBracket(draft, matches, { markEditedFrom });
    onSaveTournament(synced);
  };

  const handleUpdateSchedule = (
    fixtureId: string,
    updates: { dateISO?: string; time?: string; venue?: string }
  ) => {
    if (!rawSelected) return;
    const nextFixtures = rawSelected.fixtures.map((f) =>
      f.id === fixtureId ? { ...f, ...updates } : f
    );
    persistTournamentWithSync({ ...rawSelected, fixtures: nextFixtures });
  };

  const handleUpdateResult = (
    fixtureId: string,
    manualResult: FixtureManualResult | undefined
  ) => {
    if (!rawSelected) return;
    const nextFixtures = rawSelected.fixtures.map((f) =>
      f.id === fixtureId
        ? {
            ...f,
            manualResult,
            // Clearing manual result also clears stale decision if result changes to a win
            decisionWinnerTeamId:
              manualResult?.outcome === 'teamA' || manualResult?.outcome === 'teamB'
                ? undefined
                : f.decisionWinnerTeamId,
            decisionReason:
              manualResult?.outcome === 'teamA' || manualResult?.outcome === 'teamB'
                ? undefined
                : f.decisionReason,
          }
        : f
    );
    persistTournamentWithSync({ ...rawSelected, fixtures: nextFixtures }, fixtureId);
  };

  const handleRecordDecision = (
    fixtureId: string,
    winnerTeamId: string,
    reason: string
  ) => {
    if (!rawSelected) return;
    const nextFixtures = rawSelected.fixtures.map((f) =>
      f.id === fixtureId
        ? { ...f, decisionWinnerTeamId: winnerTeamId, decisionReason: reason }
        : f
    );
    persistTournamentWithSync({ ...rawSelected, fixtures: nextFixtures }, fixtureId);
  };

  const handleDismissAffectedFlag = (fixtureId: string) => {
    if (!rawSelected) return;
    const nextFixtures = rawSelected.fixtures.map((f) =>
      f.id === fixtureId
        ? { ...f, affectedByEdit: false, affectedReason: undefined }
        : f
    );
    onSaveTournament({ ...rawSelected, fixtures: nextFixtures });
  };

  const handleUpdatePointsSystem = (nextSystem: TournamentPointsSystem) => {
    if (!rawSelected) return;
    persistTournamentWithSync({ ...rawSelected, pointsSystem: nextSystem });
  };

  const handleManualTiebreakMove = (
    groupId: string,
    currentRows: PointsTableRow[],
    idx: number,
    dir: -1 | 1
  ) => {
    if (!rawSelected) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= currentRows.length) return;
    const orderedIds = currentRows.map((r) => r.teamId);
    [orderedIds[idx], orderedIds[nextIdx]] = [orderedIds[nextIdx], orderedIds[idx]];
    const nextMap = {
      ...(rawSelected.manualTiebreakOrder ?? {}),
      [groupId]: orderedIds,
    };
    persistTournamentWithSync({ ...rawSelected, manualTiebreakOrder: nextMap });
  };

  const handleLegacyGenerateKnockouts = () => {
    if (!selected || !rawSelected) return;
    const existingGroup = rawSelected.fixtures.filter((f) => f.round === 'group');
    const overall = calculatePointsTable(selected, matches);
    const ko = generateKnockoutFixtures(overall);
    persistTournamentWithSync({ ...rawSelected, fixtures: [...existingGroup, ...ko] });
    setDetailTab('bracket');
  };

  const requestRegenerate = () => {
    if (!rawSelected) return;
    if (hasPlayedTournamentMatches(rawSelected, matches)) {
      setRegenWarnOpen(true);
    } else {
      setRegenerating(true);
    }
  };

  const getTeamLabel = (t: Tournament, id: string | null, placeholder?: string) => {
    if (id) {
      const found = t.teams.find((x) => x.id === id);
      if (found) return found.name;
    }
    return placeholder || 'TBD';
  };

  if (creating) {
    return (
      <TournamentCreator
        venues={venues}
        onCancel={() => (tournaments.length > 0 ? setCreating(false) : onBack())}
        onCreate={(tour) => {
          onSaveTournament(tour);
          setSelectedId(tour.id);
          setCreating(false);
          setDetailTab(tour.format === 'knockout' ? 'bracket' : 'fixtures');
        }}
      />
    );
  }

  if (regenerating && rawSelected) {
    return (
      <TournamentCreator
        venues={venues}
        existingTournament={rawSelected}
        onCancel={() => setRegenerating(false)}
        onCreate={(tour) => {
          onSaveTournament(tour);
          setRegenerating(false);
          setDetailTab(tour.format === 'knockout' ? 'bracket' : 'fixtures');
        }}
      />
    );
  }

  const groupFixturesByRound = () => {
    if (!selected) return [];
    const groupOnly = selected.fixtures.filter((f) => f.round === 'group');
    const koOnly = selected.fixtures.filter((f) => f.round !== 'group');

    const sections: Array<{ key: string; title: string; items: TournamentFixture[] }> = [];

    if (groupOnly.length > 0) {
      const roundNumbers = Array.from(
        new Set(groupOnly.map((f) => f.roundNumber ?? 0))
      ).sort((a, b) => a - b);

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
      const koRounds = Array.from(
        new Set(koOnly.map((f) => f.roundNumber ?? 1))
      ).sort((a, b) => a - b);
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
  };

  const hasKnockouts = selected?.fixtures.some((f) => f.round !== 'group') ?? false;
  const affectedCount =
    selected?.fixtures.filter((f) => f.affectedByEdit).length ?? 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-5 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {selected && (
            <>
              {onShareTournament && (
                <button
                  type="button"
                  disabled={tournamentShareBusy}
                  onClick={() => onShareTournament(selected)}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold hover:opacity-90 disabled:opacity-60"
                >
                  {tournamentShareBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : tournamentShareUrlCopied ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>{tournamentShareUrlCopied ? 'Link copied' : 'Share tournament'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={requestRegenerate}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(selected)}
                className="min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] text-xs font-semibold text-[var(--wicket)] hover:bg-[var(--wicket-soft)]"
              >
                Delete
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            New tournament
          </button>
        </div>
      </div>

      {/* Tournament Switcher */}
      {tournaments.length > 1 && (
        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
          {tournaments.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSelectedId(t.id);
                setDetailTab(t.format === 'knockout' ? 'bracket' : 'fixtures');
              }}
              className={`min-h-[40px] px-4 rounded-xl border text-xs font-bold whitespace-nowrap ${
                selected?.id === t.id
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink)]'
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}

      {selected ? (
        <div className="mt-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">
                {selected.name}
              </h1>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                {selected.format === 'knockout'
                  ? 'Straight knockout'
                  : selected.groups && selected.groups.length > 0
                  ? `${selected.groups.length} groups · Top ${selected.qualifiersPerGroup ?? 2} qualify`
                  : 'Round robin'}{' '}
                · {selected.teams.length} teams · {selected.settings.overs} overs · {selected.venue}
              </p>
            </div>
            {!hasKnockouts && selected.format !== 'knockout' && (
              <button
                type="button"
                onClick={handleLegacyGenerateKnockouts}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)] text-xs font-bold"
              >
                Generate knockouts
              </button>
            )}
          </div>

          {tournamentShareUrlCopied && (
            <div className="mt-4 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-[var(--accent)]">
                  Live tournament link copied — updates automatically as matches are scored.
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--ink)] truncate">
                  {tournamentShareUrlCopied}
                </p>
              </div>
            </div>
          )}

          {affectedCount > 0 && (
            <div className="mt-4 rounded-2xl bg-[var(--amber-soft)] border border-[var(--amber)]/40 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-[var(--amber)]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {affectedCount} played knockout {affectedCount === 1 ? 'match was' : 'matches were'} affected by an edited result. Review flagged matches in the Bracket or Fixtures tab.
              </span>
            </div>
          )}

          {/* Section Tabs */}
          <div className="mt-5 flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] overflow-x-auto w-fit max-w-full">
            {(
              [
                ...(selected.format !== 'knockout'
                  ? [{ id: 'table', label: 'Points Table' } as const]
                  : []),
                { id: 'fixtures', label: 'Fixtures' } as const,
                { id: 'bracket', label: 'Bracket' } as const,
                { id: 'stats', label: 'Top Performers' } as const,
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailTab(tab.id)}
                className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
                  detailTab === tab.id
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* POINTS TABLE(S) */}
          {detailTab === 'table' && selected.format !== 'knockout' && (
            <div className="mt-4 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--ink-muted)]">
                  Ranked by: Points → NRR → Head-to-head → Manual order.
                </p>
                <button
                  type="button"
                  onClick={() => setShowPointsEditor((v) => !v)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)]"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Points ({getPointsSystem(selected).win}/{getPointsSystem(selected).tie}/
                  {getPointsSystem(selected).noResult}/{getPointsSystem(selected).loss})
                </button>
              </div>

              {showPointsEditor && (
                <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
                  <p className="text-xs font-bold text-[var(--ink)] mb-2.5">
                    Edit points awarded
                  </p>
                  <div className="grid grid-cols-4 gap-2 max-w-md">
                    {(
                      [
                        { key: 'win', label: 'Win' },
                        { key: 'tie', label: 'Tie' },
                        { key: 'noResult', label: 'NR' },
                        { key: 'loss', label: 'Loss' },
                      ] as const
                    ).map((item) => {
                      const ps = getPointsSystem(selected);
                      return (
                        <div key={item.key}>
                          <label className="block text-[11px] text-[var(--ink-muted)] mb-1 text-center">
                            {item.label}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={ps[item.key]}
                            onChange={(e) =>
                              handleUpdatePointsSystem({
                                ...ps,
                                [item.key]: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className="w-full min-h-[40px] text-center rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-5">
                {groupTables.map((group) => (
                  <section
                    key={group.id}
                    className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                      <h2 className="text-sm font-extrabold text-[var(--ink)]">
                        {group.label}
                      </h2>
                      {selected.groups && selected.qualifiersPerGroup && (
                        <span className="text-[11px] font-semibold text-[var(--accent)]">
                          Top {selected.qualifiersPerGroup} advance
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
                            <th className="py-2.5 px-3 text-right">NRR</th>
                            <th className="py-2.5 px-3 text-right">Order</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                          {group.rows.map((row, idx) => {
                            const qualifies = Boolean(
                              selected.groups &&
                                selected.qualifiersPerGroup &&
                                idx < selected.qualifiersPerGroup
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
                                  {row.isTiedOnCriteria && (
                                    <span className="ml-2 text-[10px] font-semibold text-[var(--amber)]">
                                      Tied
                                    </span>
                                  )}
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
                                <td className="py-3 px-3 text-right font-mono text-xs font-bold text-[var(--ink)] tabular-nums">
                                  {formatNRR(row.nrr)}
                                </td>
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  {row.isTiedOnCriteria ? (
                                    <div className="inline-flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() =>
                                          handleManualTiebreakMove(group.id, group.rows, idx, -1)
                                        }
                                        className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink)] disabled:opacity-25"
                                        aria-label="Rank higher"
                                        title="Manual tie-break: move up"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === group.rows.length - 1}
                                        onClick={() =>
                                          handleManualTiebreakMove(group.id, group.rows, idx, 1)
                                        }
                                        className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink)] disabled:opacity-25"
                                        aria-label="Rank lower"
                                        title="Manual tie-break: move down"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-[var(--ink-muted)]">—</span>
                                  )}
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
            </div>
          )}

          {/* FIXTURES LIST (grouped by rounds) */}
          {detailTab === 'fixtures' && (
            <div className="mt-4 space-y-6">
              {groupFixturesByRound().map((section) => (
                <section key={section.key}>
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-muted)] mb-2.5 px-0.5">
                    {section.title}
                  </h2>
                  <div className="space-y-2.5">
                    {section.items.map((fix) => {
                      const linked = fix.matchId ? matchMap.get(fix.matchId) : null;
                      const outcome = resolveFixtureOutcome(
                        fix,
                        linked,
                        selected.settings.superOverForTies
                      );
                      const readyToPlay = Boolean(!fix.isBye && fix.teamAId && fix.teamBId);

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
                              {getTeamLabel(selected, fix.byeTeamId ?? fix.teamAId)} — Bye
                            </span>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={fix.id}
                          className={`rounded-2xl bg-[var(--surface)] border p-4 flex flex-col gap-3 ${
                            fix.affectedByEdit
                              ? 'border-[var(--amber)]'
                              : outcome.needsOrganiserDecision
                              ? 'border-[var(--wicket)]'
                              : 'border-[var(--border-subtle)]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[var(--ink-muted)]">
                                {fix.label}
                                {fix.round !== 'group' ? ' · Knockout' : ''}
                                {fix.dateISO || fix.time || fix.venue
                                  ? ` · ${[fix.dateISO, fix.time, fix.venue]
                                      .filter(Boolean)
                                      .join(' · ')}`
                                  : ''}
                              </p>
                              <p className="mt-0.5 text-base font-bold text-[var(--ink)] truncate">
                                {getTeamLabel(selected, fix.teamAId, fix.placeholderA)} vs{' '}
                                {getTeamLabel(selected, fix.teamBId, fix.placeholderB)}
                              </p>
                              {outcome.summary && (
                                <p className="mt-0.5 text-xs font-semibold text-[var(--accent)]">
                                  {outcome.summary}
                                  {outcome.isManualResult ? ' (edited)' : ''}
                                </p>
                              )}
                              {fix.decisionReason && (
                                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                                  Decision reason: {fix.decisionReason}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setScheduleTarget(fix)}
                                className="min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] inline-flex items-center gap-1.5"
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                Schedule
                              </button>
                              <button
                                type="button"
                                onClick={() => setResultTarget(fix)}
                                className="min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)] inline-flex items-center gap-1.5"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Result
                              </button>
                              {outcome.needsOrganiserDecision && (
                                <button
                                  type="button"
                                  onClick={() => setDecisionTarget(fix)}
                                  className="min-h-[42px] px-3.5 rounded-xl bg-[var(--wicket)] text-white text-xs font-bold inline-flex items-center gap-1.5"
                                >
                                  <Gavel className="w-3.5 h-3.5" />
                                  Decide winner
                                </button>
                              )}
                              {linked ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenMatch(linked.id)}
                                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-xs font-bold"
                                >
                                  <ClipboardList className="w-3.5 h-3.5" />
                                  {linked.status === 'completed' ? 'Scorecard' : 'Resume'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!readyToPlay}
                                  onClick={() => onStartFixture(selected, fix)}
                                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-white text-xs font-bold disabled:opacity-40"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  {readyToPlay ? 'Start Match' : 'Awaiting teams'}
                                </button>
                              )}
                            </div>
                          </div>

                          {fix.affectedByEdit && (
                            <div className="rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber)] flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                {fix.affectedReason || 'Affected by an edited earlier result.'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDismissAffectedFlag(fix.id)}
                                className="font-bold underline"
                              >
                                Mark reviewed
                              </button>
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

          {/* KNOCKOUT BRACKET */}
          {detailTab === 'bracket' && (
            <TournamentBracket
              tournament={selected}
              matches={matches}
              onStartFixture={onStartFixture}
              onOpenMatch={onOpenMatch}
              onEditSchedule={(fix) => setScheduleTarget(fix)}
              onEditResult={(fix) => setResultTarget(fix)}
              onRecordDecision={(fix) => setDecisionTarget(fix)}
              onDismissFlag={handleDismissAffectedFlag}
            />
          )}

          {/* TOP PERFORMERS */}
          {detailTab === 'stats' && (
            <div className="mt-4 space-y-4">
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

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
                  <h2 className="text-sm font-bold text-[var(--ink)]">Top run scorers</h2>
                </div>
                {leaderboards.batters.length === 0 ? (
                  <p className="p-5 text-xs text-[var(--ink-muted)]">
                    No innings completed yet.
                  </p>
                ) : (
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
                            {b.highestScore}{b.highestNotOut ? '*' : ''}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                            {formatRate(b.strikeRate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
                  <h2 className="text-sm font-bold text-[var(--ink)]">Top wicket takers</h2>
                </div>
                {leaderboards.bowlers.length === 0 ? (
                  <p className="p-5 text-xs text-[var(--ink-muted)]">
                    No overs bowled yet.
                  </p>
                ) : (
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
                )}
              </section>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Modals */}
      {scheduleTarget && (
        <FixtureScheduleModal
          fixture={scheduleTarget}
          venues={venues}
          onAddVenue={onAddVenue}
          onClose={() => setScheduleTarget(null)}
          onSave={(updates) => handleUpdateSchedule(scheduleTarget.id, updates)}
        />
      )}

      {resultTarget && selected && (
        <FixtureResultModal
          tournament={selected}
          fixture={resultTarget}
          onClose={() => setResultTarget(null)}
          onSave={(mr) => handleUpdateResult(resultTarget.id, mr)}
        />
      )}

      {decisionTarget && selected && (
        <KnockoutDecisionModal
          tournament={selected}
          fixture={decisionTarget}
          onClose={() => setDecisionTarget(null)}
          onSave={(winnerId, reason) =>
            handleRecordDecision(decisionTarget.id, winnerId, reason)
          }
        />
      )}

      <ConfirmModal
        open={regenWarnOpen}
        title="Regenerate fixtures?"
        description="One or more matches in this tournament have already been played or have recorded results. Regenerating fixtures will replace the current fixture list and bracket (saved match scorecards remain intact)."
        confirmLabel="Continue & edit draw"
        danger
        onCancel={() => setRegenWarnOpen(false)}
        onConfirm={() => {
          setRegenWarnOpen(false);
          setRegenerating(true);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete tournament?"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.name} and its fixtures. Individual match scorecards remain saved.`
            : ''
        }
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteTournament(deleteTarget.id);
            setSelectedId(tournaments.find((t) => t.id !== deleteTarget.id)?.id ?? null);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
