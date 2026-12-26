import React, { useState } from 'react';
import { ArrowLeft, Plus, Trash2, Coins, ArrowRight } from 'lucide-react';
import { getShortTeamName } from '../engine/rules';
import { Match, MatchSettings, Player, Team } from '../engine/types';
import { uid } from '../lib/storage';

interface MatchSetupViewProps {
  venues: string[];
  onAddVenue: (venueName: string) => void;
  onCancel: () => void;
  onCreateMatch: (match: Match) => void;
  initialTeams?: [Team, Team];
  initialVenue?: string;
  initialSettings?: MatchSettings;
  tournamentId?: string;
  fixtureId?: string;
  fixtureLabel?: string;
}

function makeDefaultPlayers(prefix: string, count: number): Player[] {
  return Array.from({ length: count }, (_, i) => ({
    id: uid('p'),
    name: `${prefix} ${i + 1}`,
    isCaptain: i === 0,
    isWicketkeeper: i === 1,
  }));
}

export const MatchSetupView: React.FC<MatchSetupViewProps> = ({
  venues,
  onAddVenue,
  onCancel,
  onCreateMatch,
  initialTeams,
  initialVenue,
  initialSettings,
  tournamentId,
  fixtureId,
  fixtureLabel,
}) => {
  const lockedTeams = Boolean(initialTeams);

  const [teamAName, setTeamAName] = useState(initialTeams?.[0].name ?? 'Team A');
  const [teamBName, setTeamBName] = useState(initialTeams?.[1].name ?? 'Team B');
  const [teamAPlayers, setTeamAPlayers] = useState<Player[]>(
    initialTeams?.[0].players ?? makeDefaultPlayers('Player A', 6)
  );
  const [teamBPlayers, setTeamBPlayers] = useState<Player[]>(
    initialTeams?.[1].players ?? makeDefaultPlayers('Player B', 6)
  );
  const [activeSquadTab, setActiveSquadTab] = useState<'A' | 'B'>('A');

  const [venue, setVenue] = useState(initialVenue || venues[0] || 'Main Oval');
  const [newVenue, setNewVenue] = useState('');
  const [overs, setOvers] = useState(initialSettings?.overs ?? 20);
  const [maxOversPerBowler, setMaxOversPerBowler] = useState(
    initialSettings?.maxOversPerBowler ?? Math.ceil((initialSettings?.overs ?? 20) / 5)
  );
  const [customMaxBowler, setCustomMaxBowler] = useState(false);

  const [freeHitEnabled, setFreeHitEnabled] = useState(initialSettings?.freeHitEnabled ?? true);
  const [widePenaltyRuns, setWidePenaltyRuns] = useState(initialSettings?.widePenaltyRuns ?? 1);
  const [noBallPenaltyRuns, setNoBallPenaltyRuns] = useState(initialSettings?.noBallPenaltyRuns ?? 1);
  const [superOverForTies, setSuperOverForTies] = useState(initialSettings?.superOverForTies ?? true);
  const [allowLastOverFallback, setAllowLastOverFallback] = useState(
    initialSettings?.allowLastOverBowlerIfNoAlternative ?? true
  );

  // Toss
  const [tossWinner, setTossWinner] = useState<'A' | 'B'>('A');
  const [tossDecision, setTossDecision] = useState<'bat' | 'bowl'>('bat');
  const [coinFlipping, setCoinFlipping] = useState(false);
  const [coinFace, setCoinFace] = useState<'HEADS' | 'TAILS' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleOversChange = (val: number) => {
    const clean = Math.max(1, Math.min(100, val || 1));
    setOvers(clean);
    if (!customMaxBowler) {
      setMaxOversPerBowler(Math.ceil(clean / 5));
    }
  };

  const handleFlipCoin = () => {
    if (coinFlipping) return;
    setCoinFlipping(true);
    setCoinFace(null);
    const resultFace: 'HEADS' | 'TAILS' = Math.random() < 0.5 ? 'HEADS' : 'TAILS';
    const winner: 'A' | 'B' = resultFace === 'HEADS' ? 'A' : 'B';
    window.setTimeout(() => {
      setCoinFace(resultFace);
      setTossWinner(winner);
      setCoinFlipping(false);
    }, 1150);
  };

  const updatePlayerList = (
    side: 'A' | 'B',
    updater: (prev: Player[]) => Player[]
  ) => {
    if (side === 'A') setTeamAPlayers(updater);
    else setTeamBPlayers(updater);
  };

  const handleAddPlayer = (side: 'A' | 'B') => {
    updatePlayerList(side, (prev) => {
      if (prev.length >= 11) return prev;
      const label = side === 'A' ? 'Player A' : 'Player B';
      return [...prev, { id: uid('p'), name: `${label} ${prev.length + 1}` }];
    });
  };

  const handleRemovePlayer = (side: 'A' | 'B', id: string) => {
    updatePlayerList(side, (prev) => {
      if (prev.length <= 2) return prev;
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleToggleCaptain = (side: 'A' | 'B', id: string) => {
    updatePlayerList(side, (prev) =>
      prev.map((p) => ({ ...p, isCaptain: p.id === id ? !p.isCaptain : false }))
    );
  };

  const handleToggleWK = (side: 'A' | 'B', id: string) => {
    updatePlayerList(side, (prev) =>
      prev.map((p) => ({ ...p, isWicketkeeper: p.id === id ? !p.isWicketkeeper : false }))
    );
  };

  const handleAddVenue = () => {
    const trimmed = newVenue.trim();
    if (!trimmed) return;
    onAddVenue(trimmed);
    setVenue(trimmed);
    setNewVenue('');
  };

  const handleSubmit = () => {
    const aName = teamAName.trim();
    const bName = teamBName.trim();
    if (!aName || !bName) {
      setErrorMsg('Please enter both team names.');
      return;
    }
    if (teamAPlayers.length < 2 || teamBPlayers.length < 2) {
      setErrorMsg('Each team needs at least 2 players.');
      return;
    }
    if (teamAPlayers.some((p) => !p.name.trim()) || teamBPlayers.some((p) => !p.name.trim())) {
      setErrorMsg('Please fill in all player names.');
      return;
    }
    setErrorMsg(null);

    const teamA: Team = {
      id: initialTeams?.[0].id ?? uid('team'),
      name: aName,
      shortName: getShortTeamName(aName),
      players: teamAPlayers.map((p) => ({ ...p, name: p.name.trim() })),
    };
    const teamB: Team = {
      id: initialTeams?.[1].id ?? uid('team'),
      name: bName,
      shortName: getShortTeamName(bName),
      players: teamBPlayers.map((p) => ({ ...p, name: p.name.trim() })),
    };

    const winnerTeam = tossWinner === 'A' ? teamA : teamB;
    const loserTeam = tossWinner === 'A' ? teamB : teamA;
    const battingFirst = tossDecision === 'bat' ? winnerTeam : loserTeam;
    const bowlingFirst = battingFirst.id === teamA.id ? teamB : teamA;

    const settings: MatchSettings = {
      overs,
      maxOversPerBowler: Math.max(1, Math.min(overs, maxOversPerBowler)),
      freeHitEnabled,
      widePenaltyRuns,
      noBallPenaltyRuns,
      superOverForTies,
      allowLastOverBowlerIfNoAlternative: allowLastOverFallback,
    };

    const match: Match = {
      id: uid('match'),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      venue: venue.trim() || 'Main Oval',
      dateISO: new Date().toISOString().slice(0, 10),
      teams: [teamA, teamB],
      settings,
      toss: { winnerTeamId: winnerTeam.id, decision: tossDecision },
      status: 'opening',
      activeInningsIndex: 0,
      tournamentId,
      fixtureId,
      innings: [
        {
          number: 1,
          battingTeamId: battingFirst.id,
          bowlingTeamId: bowlingFirst.id,
          openingStrikerId: null,
          openingNonStrikerId: null,
          openingBowlerId: null,
          maxOvers: settings.overs,
          maxWickets: battingFirst.players.length - 1,
          target: null,
          events: [],
        },
      ],
    };

    onCreateMatch(match);
  };

  const activePlayers = activeSquadTab === 'A' ? teamAPlayers : teamBPlayers;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-6 pb-28">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <div className="mt-1 mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">
          {fixtureLabel ? `Setup: ${fixtureLabel}` : 'New match'}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Configure squads (2–11 players), overs, venue, rules, and toss.
        </p>
      </div>

      <div className="space-y-5">
        {/* Teams & Players */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
                Team 1 name
              </label>
              <input
                type="text"
                value={teamAName}
                disabled={lockedTeams}
                onChange={(e) => setTeamAName(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)] disabled:opacity-70"
                placeholder="e.g. Rovers XI"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
                Team 2 name
              </label>
              <input
                type="text"
                value={teamBName}
                disabled={lockedTeams}
                onChange={(e) => setTeamBName(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)] disabled:opacity-70"
                placeholder="e.g. Strikers CC"
              />
            </div>
          </div>

          <div className="mt-5 flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] w-fit">
            <button
              type="button"
              onClick={() => setActiveSquadTab('A')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                activeSquadTab === 'A'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)]'
              }`}
            >
              {teamAName || 'Team 1'} ({teamAPlayers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSquadTab('B')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                activeSquadTab === 'B'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)]'
              }`}
            >
              {teamBName || 'Team 2'} ({teamBPlayers.length})
            </button>
          </div>

          <div className="mt-4 space-y-2">
            {activePlayers.map((player, idx) => (
              <div key={player.id} className="flex items-center gap-2">
                <span className="w-6 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={player.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    updatePlayerList(activeSquadTab, (prev) =>
                      prev.map((p) => (p.id === player.id ? { ...p, name: val } : p))
                    );
                  }}
                  className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-medium text-[var(--ink)]"
                />
                <button
                  type="button"
                  onClick={() => handleToggleCaptain(activeSquadTab, player.id)}
                  className={`min-h-[44px] min-w-[44px] rounded-xl border text-xs font-bold transition-colors shrink-0 ${
                    player.isCaptain
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]'
                  }`}
                  title="Captain"
                >
                  C
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleWK(activeSquadTab, player.id)}
                  className={`min-h-[44px] min-w-[44px] rounded-xl border text-xs font-bold transition-colors shrink-0 ${
                    player.isWicketkeeper
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                      : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]'
                  }`}
                  title="Wicketkeeper"
                >
                  WK
                </button>
                <button
                  type="button"
                  disabled={activePlayers.length <= 2}
                  onClick={() => handleRemovePlayer(activeSquadTab, player.id)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--ink-muted)] hover:text-[var(--wicket)] hover:bg-[var(--wicket-soft)] disabled:opacity-25 shrink-0"
                  aria-label="Remove player"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={activePlayers.length >= 11}
              onClick={() => handleAddPlayer(activeSquadTab)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-dashed border-[var(--border-subtle)] text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
              Add player ({activePlayers.length}/11)
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const label = activeSquadTab === 'A' ? 'Player A' : 'Player B';
                  updatePlayerList(activeSquadTab, (prev) => {
                    if (prev.length >= 11) return prev;
                    const extras = Array.from({ length: 11 - prev.length }, (_, i) => ({
                      id: uid('p'),
                      name: `${label} ${prev.length + i + 1}`,
                    }));
                    return [...prev, ...extras];
                  });
                }}
                className="min-h-[40px] px-3 rounded-lg text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]"
              >
                Fill to 11
              </button>
            </div>
          </div>
        </section>

        {/* Venue & Overs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[var(--ink)]">Venue</h2>
            <select
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
            >
              {venues.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newVenue}
                onChange={(e) => setNewVenue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddVenue();
                  }
                }}
                placeholder="Add new venue"
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={handleAddVenue}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-sm font-semibold shrink-0"
              >
                Add
              </button>
            </div>
          </section>

          <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-4">
            <h2 className="text-sm font-bold text-[var(--ink)]">Overs & bowler limit</h2>
            <div className="flex flex-wrap gap-2">
              {[5, 10, 20, 50].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleOversChange(preset)}
                  className={`min-h-[44px] px-4 rounded-xl border text-sm font-bold font-mono tabular-nums transition-colors ${
                    overs === preset
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
                  Custom overs
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={overs}
                  onChange={(e) => handleOversChange(parseInt(e.target.value, 10))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
                  Max overs/bowler
                </label>
                <input
                  type="number"
                  min={1}
                  max={overs}
                  value={maxOversPerBowler}
                  onChange={(e) => {
                    setCustomMaxBowler(true);
                    setMaxOversPerBowler(Math.max(1, parseInt(e.target.value, 10) || 1));
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Toss */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink)]">Toss</h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                Flip a coin or record the winner manually.
              </p>
            </div>
            <button
              type="button"
              onClick={handleFlipCoin}
              disabled={coinFlipping}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-sm font-bold hover:opacity-90 disabled:opacity-60"
            >
              <Coins className="w-4 h-4" />
              {coinFlipping ? 'Flipping...' : 'Flip coin'}
            </button>
          </div>

          <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
            <div
              className={`w-20 h-20 rounded-full border-4 border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber)] flex flex-col items-center justify-center shrink-0 font-mono text-xs font-extrabold select-none ${
                coinFlipping ? 'animate-coin-spin' : ''
              }`}
            >
              <span>{coinFlipping ? '•••' : coinFace ?? 'TOSS'}</span>
              {!coinFlipping && coinFace && (
                <span className="text-[10px] mt-0.5 opacity-80">
                  {coinFace === 'HEADS' ? 'T1' : 'T2'}
                </span>
              )}
            </div>

            <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">Winner</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['A', 'B'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setTossWinner(side)}
                      className={`min-h-[46px] px-3 rounded-xl border text-sm font-semibold truncate transition-colors ${
                        tossWinner === side
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                      }`}
                    >
                      {side === 'A' ? teamAName || 'Team 1' : teamBName || 'Team 2'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)] mb-1.5">Chose to</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['bat', 'bowl'] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => setTossDecision(choice)}
                      className={`min-h-[46px] px-3 rounded-xl border text-sm font-semibold capitalize transition-colors ${
                        tossDecision === choice
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                      }`}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Rule Toggles */}
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-4">
          <h2 className="text-sm font-bold text-[var(--ink)]">Playing conditions</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] cursor-pointer min-h-[54px]">
              <div>
                <p className="text-sm font-semibold text-[var(--ink)]">Free hit after no ball</p>
                <p className="text-xs text-[var(--ink-muted)]">Carries over on wide or no ball</p>
              </div>
              <input
                type="checkbox"
                checked={freeHitEnabled}
                onChange={(e) => setFreeHitEnabled(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] cursor-pointer min-h-[54px]">
              <div>
                <p className="text-sm font-semibold text-[var(--ink)]">Super Over for ties</p>
                <p className="text-xs text-[var(--ink-muted)]">1-over tie-breaker (2 wickets)</p>
              </div>
              <input
                type="checkbox"
                checked={superOverForTies}
                onChange={(e) => setSuperOverForTies(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] min-h-[54px]">
              <div>
                <p className="text-sm font-semibold text-[var(--ink)]">Wide penalty runs</p>
                <p className="text-xs text-[var(--ink-muted)]">Default: 1 run</p>
              </div>
              <input
                type="number"
                min={0}
                max={4}
                value={widePenaltyRuns}
                onChange={(e) => setWidePenaltyRuns(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-16 min-h-[40px] px-2 text-center rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] min-h-[54px]">
              <div>
                <p className="text-sm font-semibold text-[var(--ink)]">No ball penalty runs</p>
                <p className="text-xs text-[var(--ink-muted)]">Default: 1 run</p>
              </div>
              <input
                type="number"
                min={0}
                max={4}
                value={noBallPenaltyRuns}
                onChange={(e) => setNoBallPenaltyRuns(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-16 min-h-[40px] px-2 text-center rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] font-mono text-sm font-bold text-[var(--ink)] tabular-nums"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-muted)] cursor-pointer min-h-[54px]">
            <div>
              <p className="text-sm font-semibold text-[var(--ink)]">
                Allow consecutive bowler on 2-player sides
              </p>
              <p className="text-xs text-[var(--ink-muted)]">
                Local rule fallback when no other eligible bowler exists
              </p>
            </div>
            <input
              type="checkbox"
              checked={allowLastOverFallback}
              onChange={(e) => setAllowLastOverFallback(e.target.checked)}
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>
        </section>

        {errorMsg && (
          <p className="text-sm font-semibold text-[var(--wicket)]">{errorMsg}</p>
        )}

        <button
          type="button"
          onClick={handleSubmit}
          className="w-full min-h-[54px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-base font-bold transition-colors"
        >
          Continue to opening selection
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
