import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Plus,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { getShortTeamName } from '../engine/rules';
import {
  DEFAULT_POINTS_SYSTEM,
  assignTeamsToGroups,
  generateCrossGroupKnockoutFixtures,
  generateGroupedRoundRobinFixtures,
  generateStraightKnockoutFixtures,
  getAllowedGroupCounts,
  getAllowedQualifiersPerGroup,
  getMaxGroupCount,
  isValidGroupCount,
  isValidQualifiersPerGroup,
  nextPowerOfTwo,
} from '../engine/tournament';
import {
  DrawMethod,
  Team,
  Tournament,
  TournamentFixture,
  TournamentFormat,
  TournamentGroup,
  TournamentPointsSystem,
} from '../engine/types';
import { uid } from '../lib/storage';

function makeDefaultTeam(name: string, playerCount = 6): Team {
  const short = getShortTeamName(name);
  return {
    id: uid('team'),
    name,
    shortName: short,
    players: Array.from({ length: playerCount }, (_, i) => ({
      id: uid('p'),
      name: `${short} Player ${i + 1}`,
      isCaptain: i === 0,
      isWicketkeeper: i === 1,
    })),
  };
}

interface TournamentCreatorProps {
  venues: string[];
  onCancel: () => void;
  onCreate: (tournament: Tournament) => void;
  /** Optional: when regenerating fixtures for an existing tournament */
  existingTournament?: Tournament;
}

export const TournamentCreator: React.FC<TournamentCreatorProps> = ({
  venues,
  onCancel,
  onCreate,
  existingTournament,
}) => {
  const [step, setStep] = useState<'config' | 'preview'>('config');

  const [name, setName] = useState(existingTournament?.name ?? '');
  const [venue, setVenue] = useState(existingTournament?.venue ?? venues[0] ?? 'Main Oval');
  const [overs, setOvers] = useState(existingTournament?.settings.overs ?? 10);
  const [format, setFormat] = useState<TournamentFormat>(
    existingTournament?.format ?? 'groups_knockout'
  );
  const [doubleRR, setDoubleRR] = useState(existingTournament?.doubleRoundRobin ?? false);
  const [superOver, setSuperOver] = useState(
    existingTournament?.settings.superOverForTies ?? true
  );
  const [includeThirdPlace, setIncludeThirdPlace] = useState(
    existingTournament?.includeThirdPlace ?? false
  );
  const [pointsSystem, setPointsSystem] = useState<TournamentPointsSystem>(
    existingTournament?.pointsSystem ?? { ...DEFAULT_POINTS_SYSTEM }
  );

  const [teams, setTeams] = useState<Team[]>(
    existingTournament?.teams ?? [
      makeDefaultTeam('Rovers XI'),
      makeDefaultTeam('Strikers CC'),
      makeDefaultTeam('Vanguard'),
      makeDefaultTeam('Harbour'),
      makeDefaultTeam('Royals'),
      makeDefaultTeam('Titans'),
    ]
  );
  const [newTeamName, setNewTeamName] = useState('');

  const allowedGroupCounts = useMemo(
    () => getAllowedGroupCounts(teams.length),
    [teams.length]
  );

  const maxGroupCount = useMemo(
    () => getMaxGroupCount(teams.length),
    [teams.length]
  );

  const [groupCount, setGroupCount] = useState<number>(() => {
    const existing = existingTournament?.groups?.length;
    if (existing && existing >= 1) return existing;
    return 2;
  });
  const effectiveGroupCount = isValidGroupCount(groupCount, teams.length)
    ? groupCount
    : allowedGroupCounts[0] ?? 1;

  const minExpectedGroupSize =
    effectiveGroupCount >= 1 ? Math.floor(teams.length / effectiveGroupCount) : 0;
  const maxQualifiersPerGroup = useMemo(() => {
    if (effectiveGroupCount < 1) return 0;
    return Math.max(0, Math.min(minExpectedGroupSize, Math.floor(32 / effectiveGroupCount)));
  }, [effectiveGroupCount, minExpectedGroupSize]);

  const allowedQualifiers = useMemo(
    () => getAllowedQualifiersPerGroup(effectiveGroupCount, minExpectedGroupSize),
    [effectiveGroupCount, minExpectedGroupSize]
  );

  const [qualifiersPerGroup, setQualifiersPerGroup] = useState<number>(
    existingTournament?.qualifiersPerGroup ?? 2
  );
  const effectiveQualifiers = isValidQualifiersPerGroup(
    effectiveGroupCount,
    qualifiersPerGroup,
    minExpectedGroupSize
  )
    ? qualifiersPerGroup
    : allowedQualifiers[0] ?? (minExpectedGroupSize >= 2 && effectiveGroupCount === 1 ? 2 : 1);

  const totalAdvancing = effectiveGroupCount * effectiveQualifiers;
  const knockoutBracketSize = totalAdvancing >= 2 ? nextPowerOfTwo(totalAdvancing) : 0;
  const knockoutByes = totalAdvancing >= 2 ? knockoutBracketSize - totalAdvancing : 0;

  const [drawMethod, setDrawMethod] = useState<DrawMethod>(
    existingTournament?.drawMethod ?? 'seeded'
  );

  // Preview state
  const [previewGroups, setPreviewGroups] = useState<TournamentGroup[]>([]);
  const [previewKnockouts, setPreviewKnockouts] = useState<TournamentFixture[]>([]);
  const [dragTeamId, setDragTeamId] = useState<string | null>(null);
  const [selectedMoveTeamId, setSelectedMoveTeamId] = useState<string | null>(null);
  const [swapSlotPick, setSwapSlotPick] = useState<{ fixId: string; slot: 'A' | 'B' } | null>(
    null
  );

  const teamById = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams]
  );

  const handleAddTeam = () => {
    const trimmed = newTeamName.trim();
    if (!trimmed) return;
    setTeams((prev) => [...prev, makeDefaultTeam(trimmed)]);
    setNewTeamName('');
  };

  const moveSeed = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= teams.length) return;
    setTeams((prev) => {
      const copy = [...prev];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      return copy;
    });
  };

  const buildPreview = (overrideMethod?: DrawMethod) => {
    const method = overrideMethod ?? drawMethod;
    const seedOrder = teams.map((t) => t.id);

    if (format === 'groups_knockout') {
      const groups = assignTeamsToGroups(teams, effectiveGroupCount, method, seedOrder);
      setPreviewGroups(groups);
      setPreviewKnockouts(
        generateCrossGroupKnockoutFixtures(
          groups,
          effectiveQualifiers,
          includeThirdPlace,
          venue
        )
      );
    } else {
      const ko = generateStraightKnockoutFixtures(teams, method, {
        seedOrder,
        includeThirdPlace,
        defaultVenue: venue,
      });
      setPreviewKnockouts(ko);
    }
    setSelectedMoveTeamId(null);
    setSwapSlotPick(null);
    setStep('preview');
  };

  const moveTeamToGroup = (teamId: string, targetGroupId: string) => {
    setPreviewGroups((prev) => {
      const source = prev.find((g) => g.teamIds.includes(teamId));
      if (!source || source.id === targetGroupId) return prev;
      return prev.map((g) => {
        if (g.id === source.id) {
          return { ...g, teamIds: g.teamIds.filter((id) => id !== teamId) };
        }
        if (g.id === targetGroupId) {
          return { ...g, teamIds: [...g.teamIds, teamId] };
        }
        return g;
      });
    });
    setSelectedMoveTeamId(null);
  };

  const handleManualSlotSwap = (fixId: string, slot: 'A' | 'B') => {
    if (!swapSlotPick) {
      setSwapSlotPick({ fixId, slot });
      return;
    }
    if (swapSlotPick.fixId === fixId && swapSlotPick.slot === slot) {
      setSwapSlotPick(null);
      return;
    }
    // Rebuild round 1 manualSlots from current previewKnockouts
    const r1 = previewKnockouts
      .filter((f) => f.roundNumber === 1)
      .sort((a, b) => (a.bracketIndex ?? 0) - (b.bracketIndex ?? 0));
    const slots: (string | null)[] = [];
    for (const f of r1) {
      slots.push(f.teamAId);
      slots.push(f.teamBId);
    }
    const idx1 =
      r1.findIndex((f) => f.id === swapSlotPick.fixId) * 2 +
      (swapSlotPick.slot === 'B' ? 1 : 0);
    const idx2 = r1.findIndex((f) => f.id === fixId) * 2 + (slot === 'B' ? 1 : 0);
    if (idx1 >= 0 && idx2 >= 0) {
      [slots[idx1], slots[idx2]] = [slots[idx2], slots[idx1]];
      setPreviewKnockouts(
        generateStraightKnockoutFixtures(teams, 'manual', {
          manualSlots: slots,
          includeThirdPlace,
          defaultVenue: venue,
        })
      );
    }
    setSwapSlotPick(null);
  };

  const groupSizesValid = useMemo(() => {
    if (format !== 'groups_knockout') return teams.length >= 2;
    if (previewGroups.length === 0) return false;
    const sizes = previewGroups.map((g) => g.teamIds.length);
    return Math.min(...sizes) >= Math.max(2, effectiveQualifiers);
  }, [format, teams.length, previewGroups, effectiveQualifiers]);

  const handleConfirm = () => {
    const tName = name.trim() || existingTournament?.name || 'Club Cup';
    const seedOrder = teams.map((t) => t.id);

    let fixtures: TournamentFixture[];
    if (format === 'groups_knockout') {
      const grpFixtures = generateGroupedRoundRobinFixtures(
        teams,
        previewGroups,
        doubleRR,
        venue
      );
      const koFixtures = generateCrossGroupKnockoutFixtures(
        previewGroups,
        effectiveQualifiers,
        includeThirdPlace,
        venue
      );
      fixtures = [...grpFixtures, ...koFixtures];
    } else {
      fixtures = previewKnockouts;
    }

    const tournament: Tournament = {
      id: existingTournament?.id ?? uid('tour'),
      name: tName,
      createdAt: existingTournament?.createdAt ?? Date.now(),
      venue,
      settings: {
        overs,
        maxOversPerBowler: Math.ceil(overs / 5),
        freeHitEnabled: existingTournament?.settings.freeHitEnabled ?? true,
        widePenaltyRuns: existingTournament?.settings.widePenaltyRuns ?? 1,
        noBallPenaltyRuns: existingTournament?.settings.noBallPenaltyRuns ?? 1,
        superOverForTies: superOver,
        allowLastOverBowlerIfNoAlternative: true,
      },
      doubleRoundRobin: format === 'groups_knockout' ? doubleRR : false,
      teams,
      fixtures,
      format,
      drawMethod,
      groups: format === 'groups_knockout' ? previewGroups : undefined,
      qualifiersPerGroup: format === 'groups_knockout' ? effectiveQualifiers : undefined,
      includeThirdPlace,
      pointsSystem,
      seedOrder,
      manualTiebreakOrder: {},
    };

    onCreate(tournament);
  };

  const canProceedToPreview =
    teams.length >= 2 &&
    (format === 'knockout' ||
      (isValidGroupCount(effectiveGroupCount, teams.length) &&
        isValidQualifiersPerGroup(
          effectiveGroupCount,
          effectiveQualifiers,
          minExpectedGroupSize
        )));

  if (step === 'preview') {
    const r1Knockout = previewKnockouts
      .filter((f) => f.roundNumber === 1)
      .sort((a, b) => (a.bracketIndex ?? 0) - (b.bracketIndex ?? 0));

    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-6 pb-24">
        <button
          type="button"
          onClick={() => setStep('config')}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to settings
        </button>

        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">
              {format === 'groups_knockout' ? 'Preview groups & draw' : 'Preview knockout draw'}
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {format === 'groups_knockout'
                ? effectiveGroupCount === 1
                  ? 'Single round-robin group — review the teams and knockout matchups before confirming.'
                  : 'Drag teams between groups (or tap a team to move on phones) before confirming.'
                : 'Tap any two first-round slots to swap matchups, or re-roll the random draw.'}
            </p>
          </div>
          {drawMethod === 'random' && (
            <button
              type="button"
              onClick={() => buildPreview('random')}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
            >
              <Shuffle className="w-4 h-4" />
              Re-draw
            </button>
          )}
        </div>

        {format === 'groups_knockout' ? (
          <div className="mt-5 space-y-5">
            <div
              className={`grid grid-cols-1 gap-4 ${
                previewGroups.length > 1 ? 'md:grid-cols-2' : ''
              }`}
            >
              {previewGroups.map((grp) => (
                <section
                  key={grp.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragTeamId) {
                      moveTeamToGroup(dragTeamId, grp.id);
                      setDragTeamId(null);
                    }
                  }}
                  className={`rounded-2xl bg-[var(--surface)] border p-4 transition-colors ${
                    selectedMoveTeamId &&
                    !grp.teamIds.includes(selectedMoveTeamId)
                      ? 'border-[var(--accent)] border-dashed'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                    <h2 className="text-sm font-extrabold text-[var(--ink)]">{grp.label}</h2>
                    <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                      {grp.teamIds.length} team{grp.teamIds.length === 1 ? '' : 's'}
                      {grp.teamIds.length % 2 === 1 ? ' · bye/round' : ''}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2 min-h-[60px]">
                    {grp.teamIds.map((tId) => {
                      const t = teamById.get(tId);
                      if (!t) return null;
                      const selected = selectedMoveTeamId === tId;
                      return (
                        <div
                          key={tId}
                          draggable
                          onDragStart={() => setDragTeamId(tId)}
                          onDragEnd={() => setDragTeamId(null)}
                          className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition-colors ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
                          }`}
                        >
                          <span className="text-sm font-semibold text-[var(--ink)] truncate">
                            {t.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedMoveTeamId(selected ? null : tId)
                            }
                            className="min-h-[32px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink)] shrink-0"
                          >
                            {selected ? 'Cancel' : 'Move'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {selectedMoveTeamId && !grp.teamIds.includes(selectedMoveTeamId) && (
                    <button
                      type="button"
                      onClick={() => moveTeamToGroup(selectedMoveTeamId, grp.id)}
                      className="mt-3 w-full min-h-[40px] rounded-xl bg-[var(--accent)] text-white text-xs font-bold"
                    >
                      Move here ({grp.label})
                    </button>
                  )}
                </section>
              ))}
            </div>

            {!groupSizesValid && (
              <p className="text-sm font-semibold text-[var(--wicket)]">
                Every group must have at least {Math.max(2, effectiveQualifiers)} teams.
              </p>
            )}

            {/* Knockout pairings preview */}
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5">
              <h2 className="text-sm font-bold text-[var(--ink)]">
                Opening knockout pairings ({effectiveGroupCount * effectiveQualifiers} teams advance)
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                {effectiveGroupCount === 1
                  ? 'Top finishers from the group advance to the knockouts.'
                  : 'Cross-group matchups avoid same-group rematches in the first knockout round.'}
                {includeThirdPlace ? ' Includes 3rd-place match.' : ''}
              </p>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {r1Knockout.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)]"
                  >
                    <span className="font-mono text-[var(--ink-muted)] mr-2">{f.label}:</span>
                    {f.isBye
                      ? `${f.placeholderA} (Bye)`
                      : `${f.placeholderA} vs ${f.placeholderB}`}
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            <p className="text-xs text-[var(--ink-muted)]">
              Bracket size: {nextPowerOfTwo(teams.length)} slots · Byes awarded:{' '}
              {nextPowerOfTwo(teams.length) - teams.length}
              {drawMethod === 'seeded' ? ' (to top seeds)' : drawMethod === 'random' ? ' (random)' : ''}
              {includeThirdPlace ? ' · Includes 3rd-place match' : ''}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {r1Knockout.map((fix) => (
                <div
                  key={fix.id}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--ink-muted)]">{fix.label}</span>
                    {fix.isBye && (
                      <span className="font-bold text-[var(--accent)]">Auto-advance (Bye)</span>
                    )}
                  </div>
                  {(['A', 'B'] as const).map((slot) => {
                    const tId = slot === 'A' ? fix.teamAId : fix.teamBId;
                    const tName = tId ? teamById.get(tId)?.name ?? 'TBD' : 'Bye';
                    const isPicked =
                      swapSlotPick?.fixId === fix.id && swapSlotPick?.slot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleManualSlotSwap(fix.id, slot)}
                        className={`w-full min-h-[44px] px-3 rounded-xl border text-left text-sm font-semibold flex items-center justify-between transition-colors ${
                          isPicked
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : tId
                            ? 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--ink)]'
                            : 'border-dashed border-[var(--border-subtle)] text-[var(--ink-muted)] italic'
                        }`}
                      >
                        <span className="truncate">{tName}</span>
                        <span className="text-[10px] font-bold opacity-70">
                          {isPicked ? 'Selected' : 'Swap'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => setStep('config')}
            className="min-h-[50px] px-5 rounded-xl border border-[var(--border-subtle)] text-sm font-bold text-[var(--ink)]"
          >
            Edit teams &amp; settings
          </button>
          <button
            type="button"
            disabled={!groupSizesValid}
            onClick={handleConfirm}
            className="flex-1 min-h-[50px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-base font-bold disabled:opacity-40"
          >
            {existingTournament ? 'Confirm & regenerate fixtures' : 'Confirm & generate fixtures'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 pb-24">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">
        {existingTournament ? `Regenerate: ${existingTournament.name}` : 'New tournament'}
      </h1>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">
        Choose a group stage with knockouts or a straight knockout bracket.
      </p>

      <div className="mt-5 space-y-5">
        {/* Format Picker */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[var(--ink)]">Tournament format</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setFormat('groups_knockout')}
              className={`min-h-[76px] p-4 rounded-xl border text-left transition-colors ${
                format === 'groups_knockout'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
              }`}
            >
              <p className="text-sm font-extrabold text-[var(--ink)]">
                A) Group stage, then knockouts
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Round-robin groups with points tables and cross-group knockouts.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setFormat('knockout')}
              className={`min-h-[76px] p-4 rounded-xl border text-left transition-colors ${
                format === 'knockout'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
              }`}
            >
              <p className="text-sm font-extrabold text-[var(--ink)]">
                B) Straight knockout
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Elimination bracket from Round 1 with automatic byes if needed.
              </p>
            </button>
          </div>
        </section>

        {/* Details */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
              Tournament name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Weekend Premier League"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
                Default overs
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={overs}
                onChange={(e) => setOvers(Math.max(1, parseInt(e.target.value, 10) || 5))}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
                Default venue
              </label>
              <select
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
              >
                {venues.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[var(--ink)]">Super Over for ties</p>
                <p className="text-xs text-[var(--ink-muted)]">Used in tied knockout matches</p>
              </div>
              <input
                type="checkbox"
                checked={superOver}
                onChange={(e) => setSuperOver(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[var(--ink)]">3rd-place match</p>
                <p className="text-xs text-[var(--ink-muted)]">Semi-final losers play for 3rd</p>
              </div>
              <input
                type="checkbox"
                checked={includeThirdPlace}
                onChange={(e) => setIncludeThirdPlace(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>
          </div>
        </section>

        {/* Teams & Seeding */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--ink)]">
              Teams ({teams.length})
            </h2>
            <span className="text-xs text-[var(--ink-muted)]">
              Top = Seed 1
            </span>
          </div>
          <div className="space-y-2">
            {teams.map((team, idx) => (
              <div key={team.id} className="flex items-center gap-1.5 sm:gap-2">
                <span className="w-6 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={team.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTeams((prev) =>
                      prev.map((t) =>
                        t.id === team.id
                          ? { ...t, name: val, shortName: getShortTeamName(val) }
                          : t
                      )
                    );
                  }}
                  className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveSeed(idx, -1)}
                  className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-25"
                  aria-label="Move seed up"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={idx === teams.length - 1}
                  onClick={() => moveSeed(idx, 1)}
                  className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-25"
                  aria-label="Move seed down"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={teams.length <= 2}
                  onClick={() => setTeams((prev) => prev.filter((t) => t.id !== team.id))}
                  className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--wicket)] disabled:opacity-25"
                  aria-label="Remove team"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddTeam();
                }
              }}
              placeholder="Add team name"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
            />
            <button
              type="button"
              onClick={handleAddTeam}
              className="inline-flex items-center gap-1 min-h-[44px] px-4 rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </div>
        </section>

        {/* Format-Specific Settings */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-4">
          <h2 className="text-sm font-bold text-[var(--ink)]">
            {format === 'groups_knockout' ? 'Group stage & draw' : 'Knockout draw'}
          </h2>

          {format === 'groups_knockout' && (
            <>
              {maxGroupCount < 1 ? (
                <p className="text-sm font-semibold text-[var(--wicket)]">
                  Format A requires at least 2 teams. Add more teams or pick straight knockout.
                </p>
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <p className="text-xs font-semibold text-[var(--ink-muted)]">
                        Number of groups
                      </p>
                      <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                        1–{maxGroupCount} allowed ({teams.length} teams)
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {([1, 2, 3, 4, 6, 8] as const).map((gc) => {
                        const enabled = isValidGroupCount(gc, teams.length);
                        return (
                          <button
                            key={gc}
                            type="button"
                            disabled={!enabled}
                            title={
                              enabled
                                ? `${gc} group${gc === 1 ? '' : 's'}`
                                : `Needs at least ${gc * 2} teams`
                            }
                            onClick={() => setGroupCount(gc)}
                            className={`min-h-[44px] rounded-xl border font-mono text-sm font-bold transition-colors ${
                              effectiveGroupCount === gc
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                : enabled
                                ? 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                                : 'border-[var(--border-subtle)]/50 text-[var(--ink-muted)] opacity-35 cursor-not-allowed'
                            }`}
                          >
                            {gc}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <label
                        htmlFor="custom-group-count"
                        className="text-xs font-semibold text-[var(--ink-muted)] whitespace-nowrap"
                      >
                        Custom groups
                      </label>
                      <input
                        id="custom-group-count"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={maxGroupCount}
                        value={effectiveGroupCount}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val)) {
                            setGroupCount(Math.max(1, Math.min(maxGroupCount, val)));
                          }
                        }}
                        className="w-24 min-h-[40px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <p className="text-xs font-semibold text-[var(--ink-muted)]">
                        Qualifiers per group
                      </p>
                      <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {totalAdvancing} advancing
                        {knockoutByes > 0 ? ` · ${knockoutByes} bye${knockoutByes === 1 ? '' : 's'}` : ''}
                      </span>
                    </div>
                    {allowedQualifiers.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {allowedQualifiers.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setQualifiersPerGroup(q)}
                            className={`flex-1 min-w-[96px] min-h-[44px] rounded-xl border text-xs font-bold transition-colors ${
                              effectiveQualifiers === q
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                : 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                            }`}
                          >
                            Top {q} ({effectiveGroupCount * q})
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <label
                        htmlFor="custom-qualifiers"
                        className="text-xs font-semibold text-[var(--ink-muted)] whitespace-nowrap"
                      >
                        Custom qualifiers
                      </label>
                      <input
                        id="custom-qualifiers"
                        type="number"
                        inputMode="numeric"
                        min={effectiveGroupCount === 1 ? 2 : 1}
                        max={Math.max(effectiveGroupCount === 1 ? 2 : 1, maxQualifiersPerGroup)}
                        value={effectiveQualifiers}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val)) {
                            const minQ = effectiveGroupCount === 1 ? 2 : 1;
                            const maxQ = Math.max(minQ, maxQualifiersPerGroup);
                            setQualifiersPerGroup(Math.max(minQ, Math.min(maxQ, val)));
                          }
                        }}
                        className="w-24 min-h-[40px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
                      />
                      <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {effectiveGroupCount === 1 ? 2 : 1}–{Math.max(effectiveGroupCount === 1 ? 2 : 1, maxQualifiersPerGroup)} per group
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] cursor-pointer">
                <div>
                  <p className="text-sm font-semibold text-[var(--ink)]">Double round-robin</p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Each team plays every other team in its group twice
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={doubleRR}
                  onChange={(e) => setDoubleRR(e.target.checked)}
                  className="w-5 h-5 accent-[var(--accent)]"
                />
              </label>

              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
                  Points system (editable)
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      { key: 'win', label: 'Win' },
                      { key: 'tie', label: 'Tie' },
                      { key: 'noResult', label: 'NR' },
                      { key: 'loss', label: 'Loss' },
                    ] as const
                  ).map((item) => (
                    <div key={item.key}>
                      <label className="block text-[11px] text-[var(--ink-muted)] mb-1 text-center">
                        {item.label}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={pointsSystem[item.key]}
                        onChange={(e) =>
                          setPointsSystem((prev) => ({
                            ...prev,
                            [item.key]: Math.max(0, parseInt(e.target.value, 10) || 0),
                          }))
                        }
                        className="w-full min-h-[42px] text-center rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <div>
            <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
              Draw method
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'random', label: 'Random' },
                  { id: 'seeded', label: 'Seeded' },
                  { id: 'manual', label: 'Manual' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDrawMethod(m.id)}
                  className={`min-h-[44px] rounded-xl border text-sm font-bold ${
                    drawMethod === m.id
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                      : 'border-[var(--border-subtle)] text-[var(--ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <button
          type="button"
          disabled={!canProceedToPreview}
          onClick={() => buildPreview()}
          className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-base font-bold disabled:opacity-40"
        >
          Preview draw &amp; fixtures
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
