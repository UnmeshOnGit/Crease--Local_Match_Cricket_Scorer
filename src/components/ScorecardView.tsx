import React, { useState } from 'react';
import { ArrowLeft, BarChart3, Check, ClipboardList, Copy, FileDown, Pencil, Share2 } from 'lucide-react';
import {
  deriveMatchState,
  formatRate,
  getPlayerName,
  getTeamById,
} from '../engine/rules';
import { Match, Team } from '../engine/types';
import { buildMatchTextSummary, exportMatchPDF } from '../lib/export';
import { MatchCharts } from './MatchCharts';
import { RunRateProjected } from './RunRateProjected';
import { EditPlayersSheet } from './ScoringSheets';

interface ScorecardViewProps {
  match: Match;
  onBack: () => void;
  onUpdateTeams: (teams: [Team, Team]) => void;
}

export const ScorecardView: React.FC<ScorecardViewProps> = ({
  match,
  onBack,
  onUpdateTeams,
}) => {
  const { inningsStates, result } = deriveMatchState(match);
  const [viewSection, setViewSection] = useState<'scorecard' | 'charts'>('scorecard');
  const [selectedInningsIdx, setSelectedInningsIdx] = useState(
    Math.max(0, Math.min(inningsStates.length - 1, match.activeInningsIndex))
  );
  const [copied, setCopied] = useState(false);
  const [editNamesOpen, setEditNamesOpen] = useState(false);

  const activeState = inningsStates[selectedInningsIdx];
  const battingTeam = activeState ? getTeamById(match, activeState.battingTeamId) : null;
  const bowlingTeam = activeState ? getTeamById(match, activeState.bowlingTeamId) : null;

  const handleCopySummary = async () => {
    const text = buildMatchTextSummary(match);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShare = async () => {
    const text = buildMatchTextSummary(match);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${match.teams[0].name} vs ${match.teams[1].name}`,
          text,
        });
        return;
      } catch {
        // User cancelled or share unavailable — fallback to copy
      }
    }
    handleCopySummary();
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-5 pb-20">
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
          <button
            type="button"
            onClick={() => setEditNamesOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit names
          </button>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy text'}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
          <button
            type="button"
            onClick={() => exportMatchPDF(match)}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Match Header */}
      <div className="mt-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5">
        <p className="text-xs text-[var(--ink-muted)] font-medium">
          {match.venue} · {match.dateISO} · {match.settings.overs} overs
        </p>
        <h1 className="mt-1 text-xl sm:text-2xl font-extrabold text-[var(--ink)]">
          {match.teams[0].name} vs {match.teams[1].name}
        </h1>
        <p className="mt-1.5 text-sm font-bold text-[var(--accent)]">
          {result.summary}
        </p>
      </div>

      {/* Scorecard / Charts Section Switch */}
      <div
        role="tablist"
        aria-label="Scorecard sections"
        className="mt-5 grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={viewSection === 'scorecard'}
          onClick={() => setViewSection('scorecard')}
          className={`min-h-[42px] px-4 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
            viewSection === 'scorecard'
              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          Scorecard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewSection === 'charts'}
          onClick={() => setViewSection('charts')}
          className={`min-h-[42px] px-4 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
            viewSection === 'charts'
              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          Charts
        </button>
      </div>

      {viewSection === 'charts' ? (
        <div className="mt-5">
          <MatchCharts
            match={match}
            inningsStates={inningsStates}
            selectedInningsIdx={selectedInningsIdx}
            onSelectInningsIdx={setSelectedInningsIdx}
          />
        </div>
      ) : (
        <>
          {/* Innings Tabs */}
          <div className="mt-4 flex items-center gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] overflow-x-auto">
            {inningsStates.map((st, idx) => {
              const inn = match.innings[idx];
              const t = getTeamById(match, st.battingTeamId);
              const label = inn?.isSuperOver
                ? `SO${inn.superOverRound ?? 1} · ${t.shortName} ${st.totalRuns}/${st.wickets}`
                : `${t.shortName} ${st.totalRuns}/${st.wickets} (${st.oversText})`;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedInningsIdx(idx)}
                  className={`min-h-[42px] px-4 rounded-lg text-xs sm:text-sm font-bold font-mono tabular-nums whitespace-nowrap transition-colors ${
                    selectedInningsIdx === idx
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {activeState && battingTeam && bowlingTeam && (
            <div className="mt-5 space-y-5">
          {/* Batting Table */}
          <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-baseline justify-between gap-3">
              <h2 className="text-base font-bold text-[var(--ink)]">
                {battingTeam.name} batting
              </h2>
              <span className="font-mono text-sm font-bold text-[var(--ink)] tabular-nums">
                {activeState.totalRuns}/{activeState.wickets} ({activeState.oversText} ov)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4">Batter</th>
                    <th className="py-2.5 px-3 text-right">R</th>
                    <th className="py-2.5 px-3 text-right">B</th>
                    <th className="py-2.5 px-3 text-right">4s</th>
                    <th className="py-2.5 px-3 text-right">6s</th>
                    <th className="py-2.5 px-4 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {activeState.battingStats.map((b) => (
                    <tr key={b.playerId}>
                      <td className="py-2.5 px-4">
                        <p className="font-bold text-[var(--ink)]">{b.name}</p>
                        <p className="text-xs text-[var(--ink-muted)]">{b.dismissalText}</p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--ink)] tabular-nums">
                        {b.runs}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                        {b.balls}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                        {b.fours}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                        {b.sixes}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        {formatRate(b.strikeRate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 text-xs">
                    <td className="py-2.5 px-4 font-semibold text-[var(--ink)]" colSpan={2}>
                      Extras{' '}
                      <span className="font-normal text-[var(--ink-muted)] font-mono">
                        (wd {activeState.extras.wides}, nb {activeState.extras.noBalls}, b{' '}
                        {activeState.extras.byes}, lb {activeState.extras.legByes}, p{' '}
                        {activeState.extras.penalties})
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-[var(--ink)] tabular-nums" colSpan={4}>
                      {activeState.extras.total}
                    </td>
                  </tr>
                  <tr className="border-t border-[var(--border-subtle)] text-sm">
                    <td className="py-3 px-4 font-extrabold text-[var(--ink)]" colSpan={2}>
                      Total{' '}
                      <span className="text-xs font-normal text-[var(--ink-muted)] font-mono tabular-nums">
                        ({activeState.wickets} wkts, {activeState.oversText} ov,{' '}
                        <RunRateProjected
                          currentRunRate={activeState.currentRunRate}
                          maxOvers={activeState.maxOvers || match.settings.overs}
                          totalRuns={activeState.totalRuns}
                          legalBalls={activeState.legalBalls}
                          canProject={
                            match.status === 'live' &&
                            !activeState.isEnded &&
                            activeState.target === null
                          }
                          rateLabel="RR"
                        />
                        )
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-extrabold text-[var(--ink)] tabular-nums" colSpan={4}>
                      {activeState.totalRuns}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {activeState.didNotBatIds.length > 0 && (
              <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                <strong className="text-[var(--ink)]">Did not bat: </strong>
                {activeState.didNotBatIds.map((id) => getPlayerName(battingTeam, id)).join(', ')}
              </div>
            )}
          </section>

          {/* Fall of Wickets */}
          {activeState.fallOfWickets.length > 0 && (
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5">
              <h3 className="text-sm font-bold text-[var(--ink)] mb-2">Fall of wickets</h3>
              <p className="text-xs sm:text-sm font-mono text-[var(--ink-muted)] leading-relaxed tabular-nums">
                {activeState.fallOfWickets
                  .map(
                    (f) =>
                      `${f.wicketNumber}-${f.score} (${f.outBatsmanName}, ${f.oversText})`
                  )
                  .join('  ·  ')}
              </p>
            </section>
          )}

          {/* Bowling Table */}
          <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)]">
              <h2 className="text-base font-bold text-[var(--ink)]">
                {bowlingTeam.name} bowling
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4">Bowler</th>
                    <th className="py-2.5 px-2.5 text-right">O</th>
                    <th className="py-2.5 px-2.5 text-right">M</th>
                    <th className="py-2.5 px-2.5 text-right">R</th>
                    <th className="py-2.5 px-2.5 text-right">W</th>
                    <th className="py-2.5 px-2.5 text-right">Econ</th>
                    <th className="py-2.5 px-2.5 text-right">Wd</th>
                    <th className="py-2.5 px-4 text-right">Nb</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {activeState.bowlingStats.map((bw) => (
                    <tr key={bw.playerId}>
                      <td className="py-2.5 px-4 font-bold text-[var(--ink)]">{bw.name}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                        {bw.oversText}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-[var(--ink-muted)] tabular-nums">
                        {bw.maidens}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono font-bold text-[var(--ink)] tabular-nums">
                        {bw.runs}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono font-extrabold text-[var(--wicket)] tabular-nums">
                        {bw.wickets}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        {formatRate(bw.economy)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        {bw.wides}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        {bw.noBalls}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
            </div>
          )}
        </>
      )}

      {editNamesOpen && (
        <EditPlayersSheet
          teams={match.teams}
          onClose={() => setEditNamesOpen(false)}
          onSave={onUpdateTeams}
        />
      )}
    </div>
  );
};
