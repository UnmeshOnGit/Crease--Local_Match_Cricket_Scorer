import React, { useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import { getTeamById } from '../engine/rules';
import { InningsRecord, Match } from '../engine/types';

interface OpeningSelectionViewProps {
  match: Match;
  innings: InningsRecord;
  onStart: (strikerId: string, nonStrikerId: string, bowlerId: string) => void;
  onBack: () => void;
}

export const OpeningSelectionView: React.FC<OpeningSelectionViewProps> = ({
  match,
  innings,
  onStart,
  onBack,
}) => {
  const battingTeam = getTeamById(match, innings.battingTeamId);
  const bowlingTeam = getTeamById(match, innings.bowlingTeamId);

  const [strikerId, setStrikerId] = useState(
    innings.openingStrikerId ?? battingTeam.players[0]?.id ?? ''
  );
  const [nonStrikerId, setNonStrikerId] = useState(
    innings.openingNonStrikerId ?? battingTeam.players[1]?.id ?? ''
  );
  const [bowlerId, setBowlerId] = useState(
    innings.openingBowlerId ?? bowlingTeam.players[bowlingTeam.players.length - 1]?.id ?? ''
  );

  const canStart =
    strikerId &&
    nonStrikerId &&
    bowlerId &&
    strikerId !== nonStrikerId;

  const heading = innings.isSuperOver
    ? `Super Over ${innings.superOverRound ?? 1} — ${battingTeam.name}`
    : innings.number === 1
    ? 'Opening selection'
    : `2nd innings — ${battingTeam.name}`;

  const subtitle = innings.target
    ? `Target: ${innings.target} runs in ${innings.maxOvers} ${innings.maxOvers === 1 ? 'over' : 'overs'}`
    : `${battingTeam.name} batting first · ${innings.maxOvers} ${innings.maxOvers === 1 ? 'over' : 'overs'}`;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 pb-28">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <div className="mt-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">{heading}</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)] tabular-nums">{subtitle}</p>
      </div>

      <div className="mt-6 space-y-5">
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 space-y-4">
          <h2 className="text-sm font-bold text-[var(--ink)]">
            Opening batters ({battingTeam.name})
          </h2>

          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
              Striker (faces first ball)
            </label>
            <select
              value={strikerId}
              onChange={(e) => {
                const val = e.target.value;
                setStrikerId(val);
                if (val === nonStrikerId) {
                  const other = battingTeam.players.find((p) => p.id !== val);
                  if (other) setNonStrikerId(other.id);
                }
              }}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
            >
              {battingTeam.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.isCaptain ? ' (C)' : ''}
                  {p.isWicketkeeper ? ' (WK)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
              Non-striker
            </label>
            <select
              value={nonStrikerId}
              onChange={(e) => setNonStrikerId(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
            >
              {battingTeam.players.map((p) => (
                <option key={p.id} value={p.id} disabled={p.id === strikerId}>
                  {p.name}
                  {p.isCaptain ? ' (C)' : ''}
                  {p.isWicketkeeper ? ' (WK)' : ''}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5">
          <h2 className="text-sm font-bold text-[var(--ink)] mb-3">
            Opening bowler ({bowlingTeam.name})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {bowlingTeam.players.map((p) => {
              const active = bowlerId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setBowlerId(p.id)}
                  className={`min-h-[48px] px-4 rounded-xl border text-left text-sm font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  {p.name}
                  {p.isWicketkeeper ? ' (WK)' : ''}
                  {p.isCaptain ? ' (C)' : ''}
                </button>
              );
            })}
          </div>
        </section>

        {!canStart && (
          <p className="text-xs font-semibold text-[var(--wicket)]">
            Choose two different opening batters and an opening bowler.
          </p>
        )}

        <button
          type="button"
          disabled={!canStart}
          onClick={() => onStart(strikerId, nonStrikerId, bowlerId)}
          className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-base font-bold transition-colors"
        >
          <Play className="w-4 h-4" />
          Start scoring
        </button>
      </div>
    </div>
  );
};
