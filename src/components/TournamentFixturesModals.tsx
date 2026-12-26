import React, { useState } from 'react';
import { X } from 'lucide-react';
import { FixtureManualResult, Tournament, TournamentFixture } from '../engine/types';

interface ModalWrapProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalWrap: React.FC<ModalWrapProps> = ({ title, subtitle, onClose, children }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
    onClick={onClose}
  >
    <div
      className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-[var(--ink)]">{title}</h3>
          {subtitle && (
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-w-[40px] min-h-[40px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="overflow-y-auto px-5 py-4 pb-safe">{children}</div>
    </div>
  </div>
);

export const FixtureScheduleModal: React.FC<{
  fixture: TournamentFixture;
  venues: string[];
  onAddVenue: (name: string) => void;
  onClose: () => void;
  onSave: (updates: { dateISO?: string; time?: string; venue?: string }) => void;
}> = ({ fixture, venues, onAddVenue, onClose, onSave }) => {
  const [dateISO, setDateISO] = useState(fixture.dateISO ?? '');
  const [time, setTime] = useState(fixture.time ?? '');
  const [venue, setVenue] = useState(fixture.venue ?? venues[0] ?? '');
  const [newVenue, setNewVenue] = useState('');

  const handleAddVenue = () => {
    const t = newVenue.trim();
    if (!t) return;
    onAddVenue(t);
    setVenue(t);
    setNewVenue('');
  };

  return (
    <ModalWrap
      title="Edit fixture details"
      subtitle={fixture.label}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
              Date
            </label>
            <input
              type="date"
              value={dateISO}
              onChange={(e) => setDateISO(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
              Time
            </label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
            Venue
          </label>
          <select
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--ink)]"
          >
            {venues.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
            {venue && !venues.includes(venue) && (
              <option value={venue}>{venue}</option>
            )}
          </select>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              value={newVenue}
              onChange={(e) => setNewVenue(e.target.value)}
              placeholder="Or add a new venue"
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
            />
            <button
              type="button"
              onClick={handleAddVenue}
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-xs font-bold"
            >
              Add
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onSave({
              dateISO: dateISO || undefined,
              time: time || undefined,
              venue: venue || undefined,
            });
            onClose();
          }}
          className="w-full min-h-[48px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold"
        >
          Save schedule
        </button>
      </div>
    </ModalWrap>
  );
};

export const FixtureResultModal: React.FC<{
  tournament: Tournament;
  fixture: TournamentFixture;
  onClose: () => void;
  onSave: (manualResult: FixtureManualResult | undefined) => void;
}> = ({ tournament, fixture, onClose, onSave }) => {
  const teamAName =
    tournament.teams.find((t) => t.id === fixture.teamAId)?.name ??
    fixture.placeholderA ??
    'Team A';
  const teamBName =
    tournament.teams.find((t) => t.id === fixture.teamBId)?.name ??
    fixture.placeholderB ??
    'Team B';

  const existing = fixture.manualResult;
  const [outcome, setOutcome] = useState<FixtureManualResult['outcome']>(
    existing?.outcome ?? 'teamA'
  );
  const [summary, setSummary] = useState(existing?.summary ?? '');
  const [includeScores, setIncludeScores] = useState(
    Boolean(
      existing &&
        existing.teamARuns !== undefined &&
        existing.teamBRuns !== undefined
    )
  );
  const [aRuns, setARuns] = useState(String(existing?.teamARuns ?? ''));
  const [aOvers, setAOvers] = useState(
    String(existing?.teamAOvers ?? tournament.settings.overs)
  );
  const [aAllOut, setAAllOut] = useState(Boolean(existing?.teamAAllOut));
  const [bRuns, setBRuns] = useState(String(existing?.teamBRuns ?? ''));
  const [bOvers, setBOvers] = useState(
    String(existing?.teamBOvers ?? tournament.settings.overs)
  );
  const [bAllOut, setBAllOut] = useState(Boolean(existing?.teamBAllOut));

  const isGroup = fixture.round === 'group';

  const handleSave = () => {
    const payload: FixtureManualResult = {
      outcome,
      summary: summary.trim() || undefined,
      updatedAt: Date.now(),
    };
    if (isGroup && includeScores && aRuns !== '' && bRuns !== '') {
      payload.teamARuns = Number(aRuns) || 0;
      payload.teamAOvers = Number(aOvers) || tournament.settings.overs;
      payload.teamAAllOut = aAllOut;
      payload.teamBRuns = Number(bRuns) || 0;
      payload.teamBOvers = Number(bOvers) || tournament.settings.overs;
      payload.teamBAllOut = bAllOut;
    }
    onSave(payload);
    onClose();
  };

  return (
    <ModalWrap
      title="Edit fixture result"
      subtitle={`${teamAName} vs ${teamBName}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold text-[var(--ink-muted)] mb-2">Outcome</p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'teamA', label: `${teamAName} won` },
                { id: 'teamB', label: `${teamBName} won` },
                { id: 'tie', label: 'Match tied' },
                { id: 'no_result', label: 'No result' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOutcome(opt.id)}
                className={`min-h-[46px] px-3 rounded-xl border text-xs font-bold truncate transition-colors ${
                  outcome === opt.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
            Result note (optional)
          </label>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="e.g. Walkover awarded, or won by 12 runs"
            className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
          />
        </div>

        {isGroup && outcome !== 'no_result' && (
          <div className="rounded-xl bg-[var(--surface-muted)] p-3.5 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Include scores for NRR calculation
              </span>
              <input
                type="checkbox"
                checked={includeScores}
                onChange={(e) => setIncludeScores(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
            </label>

            {includeScores && (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-[minmax(0,1fr)_64px_64px_auto] items-center gap-2">
                  <span className="font-semibold text-[var(--ink)] truncate">{teamAName}</span>
                  <input
                    type="number"
                    min={0}
                    value={aRuns}
                    onChange={(e) => setARuns(e.target.value)}
                    placeholder="Runs"
                    className="min-h-[38px] px-2 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    min={0.1}
                    step="0.1"
                    value={aOvers}
                    onChange={(e) => setAOvers(e.target.value)}
                    placeholder="Ov"
                    className="min-h-[38px] px-2 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] font-mono tabular-nums"
                  />
                  <label className="flex items-center gap-1 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={aAllOut}
                      onChange={(e) => setAAllOut(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    All out
                  </label>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_64px_64px_auto] items-center gap-2">
                  <span className="font-semibold text-[var(--ink)] truncate">{teamBName}</span>
                  <input
                    type="number"
                    min={0}
                    value={bRuns}
                    onChange={(e) => setBRuns(e.target.value)}
                    placeholder="Runs"
                    className="min-h-[38px] px-2 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    min={0.1}
                    step="0.1"
                    value={bOvers}
                    onChange={(e) => setBOvers(e.target.value)}
                    placeholder="Ov"
                    className="min-h-[38px] px-2 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] font-mono tabular-nums"
                  />
                  <label className="flex items-center gap-1 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={bAllOut}
                      onChange={(e) => setBAllOut(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    All out
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
          Updating a result refreshes tables and bracket progression. Any already-played knockout match affected by this change will be flagged.
        </p>

        <div className="flex items-center gap-2.5">
          {existing && (
            <button
              type="button"
              onClick={() => {
                onSave(undefined);
                onClose();
              }}
              className="min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] text-xs font-bold text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 min-h-[48px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold"
          >
            Update result
          </button>
        </div>
      </div>
    </ModalWrap>
  );
};

export const KnockoutDecisionModal: React.FC<{
  tournament: Tournament;
  fixture: TournamentFixture;
  onClose: () => void;
  onSave: (winnerTeamId: string, reason: string) => void;
}> = ({ tournament, fixture, onClose, onSave }) => {
  const teamA = tournament.teams.find((t) => t.id === fixture.teamAId);
  const teamB = tournament.teams.find((t) => t.id === fixture.teamBId);
  const [winnerId, setWinnerId] = useState(
    fixture.decisionWinnerTeamId ?? teamA?.id ?? ''
  );
  const [reason, setReason] = useState(fixture.decisionReason ?? '');

  const canSave = Boolean(winnerId && reason.trim());

  return (
    <ModalWrap
      title="Organiser decision"
      subtitle={`${fixture.label} — choose who advances and record the reason.`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {[teamA, teamB]
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setWinnerId(t.id)}
                className={`min-h-[50px] px-3 rounded-xl border text-sm font-bold truncate ${
                  winnerId === t.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] text-[var(--ink)]'
                }`}
              >
                {t.name}
              </button>
            ))}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
            Reason (required)
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Higher group-stage ranking after washed-out match, or coin toss after tied Super Over"
            className="w-full p-3 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] text-sm text-[var(--ink)]"
          />
        </div>

        <button
          type="button"
          disabled={!canSave}
          onClick={() => {
            onSave(winnerId, reason.trim());
            onClose();
          }}
          className="w-full min-h-[48px] rounded-xl bg-[var(--wicket)] text-white text-sm font-bold disabled:opacity-40"
        >
          Confirm advancing team
        </button>
      </div>
    </ModalWrap>
  );
};
