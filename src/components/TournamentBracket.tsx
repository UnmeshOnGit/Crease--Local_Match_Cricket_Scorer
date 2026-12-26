import React from 'react';
import { AlertTriangle, Calendar, ClipboardList, Gavel, Pencil, Play } from 'lucide-react';
import { resolveFixtureOutcome } from '../engine/tournament';
import { Match, Tournament, TournamentFixture } from '../engine/types';

interface TournamentBracketProps {
  tournament: Tournament;
  matches: Match[];
  onStartFixture: (tournament: Tournament, fixture: TournamentFixture) => void;
  onOpenMatch: (matchId: string) => void;
  onEditSchedule: (fixture: TournamentFixture) => void;
  onEditResult: (fixture: TournamentFixture) => void;
  onRecordDecision: (fixture: TournamentFixture) => void;
  onDismissFlag: (fixtureId: string) => void;
}

export const TournamentBracket: React.FC<TournamentBracketProps> = ({
  tournament,
  matches,
  onStartFixture,
  onOpenMatch,
  onEditSchedule,
  onEditResult,
  onRecordDecision,
  onDismissFlag,
}) => {
  const matchMap = new Map(matches.map((m) => [m.id, m]));
  const koFixtures = tournament.fixtures.filter((f) => f.round !== 'group');

  if (koFixtures.length === 0) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-[var(--border-subtle)] p-8 text-center">
        <p className="text-sm font-bold text-[var(--ink)]">No knockout bracket yet</p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Generate knockouts to view the bracket and track advancing teams.
        </p>
      </div>
    );
  }

  const getTeamLabel = (teamId: string | null, placeholder?: string) => {
    if (teamId) {
      const t = tournament.teams.find((x) => x.id === teamId);
      if (t) return t.name;
    }
    return placeholder || 'TBD';
  };

  // Build ordered columns by roundNumber; keep 3rd place match inside final column beneath Final
  const roundNumbers = Array.from(
    new Set(koFixtures.map((f) => f.roundNumber ?? 1))
  ).sort((a, b) => a - b);

  const columns = roundNumbers.map((rn) => {
    const items = koFixtures
      .filter((f) => (f.roundNumber ?? 1) === rn)
      .sort((a, b) => {
        if (a.round === 'third_place') return 1;
        if (b.round === 'third_place') return -1;
        return (a.bracketIndex ?? 0) - (b.bracketIndex ?? 0);
      });
    const heading =
      items.find((i) => i.round !== 'third_place')?.roundLabel ??
      items[0]?.roundLabel ??
      `Round ${rn}`;
    return { roundNumber: rn, heading, items };
  });

  return (
    <div className="mt-4 overflow-x-auto pb-4">
      <div className="inline-flex items-stretch gap-5 min-w-full px-0.5">
        {columns.map((col, colIdx) => (
          <div
            key={col.roundNumber}
            className="w-[264px] sm:w-[280px] shrink-0 flex flex-col"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                {col.heading}
              </h3>
              <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                {col.items.filter((i) => !i.isBye).length} match
                {col.items.filter((i) => !i.isBye).length === 1 ? '' : 'es'}
              </span>
            </div>

            <div className="flex-1 flex flex-col justify-around gap-4">
              {col.items.map((fix) => {
                const linked = fix.matchId ? matchMap.get(fix.matchId) : null;
                const outcome = resolveFixtureOutcome(
                  fix,
                  linked,
                  tournament.settings.superOverForTies
                );
                const readyToPlay = Boolean(!fix.isBye && fix.teamAId && fix.teamBId);
                const isWinnerA = Boolean(fix.teamAId && outcome.winnerTeamId === fix.teamAId);
                const isWinnerB = Boolean(fix.teamBId && outcome.winnerTeamId === fix.teamBId);

                return (
                  <div
                    key={fix.id}
                    className={`rounded-2xl border bg-[var(--surface)] overflow-hidden transition-colors ${
                      fix.affectedByEdit
                        ? 'border-[var(--amber)]'
                        : outcome.needsOrganiserDecision
                        ? 'border-[var(--wicket)]'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    {/* Header row */}
                    <div className="px-3 py-2 bg-[var(--surface-muted)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--ink)] truncate">
                        {fix.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {fix.isBye && (
                          <span className="text-[10px] font-bold text-[var(--ink-muted)]">
                            Bye
                          </span>
                        )}
                        {!fix.isBye && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditSchedule(fix)}
                              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]"
                              aria-label={`Edit schedule for ${fix.label}`}
                              title="Edit date, time, venue"
                            >
                              <Calendar className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditResult(fix)}
                              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]"
                              aria-label={`Edit result for ${fix.label}`}
                              title="Edit result"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Team A & B rows */}
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {[
                        { id: fix.teamAId, placeholder: fix.placeholderA, win: isWinnerA },
                        { id: fix.teamBId, placeholder: fix.placeholderB, win: isWinnerB },
                      ].map((slot, sIdx) => (
                        <div
                          key={sIdx}
                          className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                            slot.win ? 'bg-[var(--accent-soft)]' : ''
                          }`}
                        >
                          <span
                            className={`text-sm truncate ${
                              slot.id
                                ? slot.win
                                  ? 'font-extrabold text-[var(--accent)]'
                                  : 'font-semibold text-[var(--ink)]'
                                : 'italic text-xs text-[var(--ink-muted)]'
                            }`}
                          >
                            {getTeamLabel(slot.id, slot.placeholder)}
                          </span>
                          {slot.win && (
                            <span className="text-[10px] font-bold text-[var(--accent)] shrink-0">
                              WIN
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Affected by upstream edit flag */}
                    {fix.affectedByEdit && (
                      <div className="px-3 py-2 bg-[var(--amber-soft)] border-t border-[var(--amber)]/30 text-[11px] text-[var(--amber)]">
                        <div className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-bold">Affected by result edit</p>
                            {fix.affectedReason && (
                              <p className="opacity-90 leading-snug">{fix.affectedReason}</p>
                            )}
                            <button
                              type="button"
                              onClick={() => onDismissFlag(fix.id)}
                              className="mt-1 font-bold underline"
                            >
                              Mark reviewed
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Meta + Actions */}
                    {!fix.isBye && (
                      <div className="px-3 py-2.5 border-t border-[var(--border-subtle)] space-y-2">
                        {(fix.dateISO || fix.time || fix.venue) && (
                          <p className="text-[10px] text-[var(--ink-muted)] font-mono truncate">
                            {[fix.dateISO, fix.time, fix.venue].filter(Boolean).join(' · ')}
                          </p>
                        )}

                        {outcome.summary && (
                          <p className="text-[11px] font-semibold text-[var(--accent)] leading-snug">
                            {outcome.summary}
                          </p>
                        )}

                        {fix.decisionReason && (
                          <p className="text-[10px] text-[var(--ink-muted)] leading-snug">
                            Reason: {fix.decisionReason}
                          </p>
                        )}

                        {outcome.needsOrganiserDecision && (
                          <button
                            type="button"
                            onClick={() => onRecordDecision(fix)}
                            className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--wicket)] text-white text-xs font-bold hover:opacity-90"
                          >
                            <Gavel className="w-3.5 h-3.5" />
                            Pick advancing team
                          </button>
                        )}

                        <div className="flex items-center gap-2">
                          {linked ? (
                            <button
                              type="button"
                              onClick={() => onOpenMatch(linked.id)}
                              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-xs font-bold"
                            >
                              <ClipboardList className="w-3.5 h-3.5" />
                              {linked.status === 'completed' ? 'Scorecard' : 'Resume'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!readyToPlay}
                              onClick={() => onStartFixture(tournament, fix)}
                              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-bold disabled:opacity-40"
                            >
                              <Play className="w-3.5 h-3.5" />
                              {readyToPlay ? 'Start Match' : 'Awaiting teams'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* subtle visual progression connector cue for desktop */}
                    {colIdx < columns.length - 1 && (
                      <div className="hidden" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
