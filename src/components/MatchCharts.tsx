import React, { useMemo, useState } from 'react';
import {
  BallOutcomeBreakdown,
  calculateBallOutcomes,
  formatRate,
  getPlayerName,
  getTeamById,
} from '../engine/rules';
import { DerivedInningsState, Match, Team } from '../engine/types';

interface MatchChartsProps {
  match: Match;
  inningsStates: DerivedInningsState[];
  selectedInningsIdx: number;
  onSelectInningsIdx: (idx: number) => void;
}

interface WormPoint {
  x: number; // overs float
  y: number; // cumulative runs
  wickets: number;
  isWicket: boolean;
  label?: string;
}

interface OverPoint {
  overNumber: number;
  cumRuns: number;
  cumWickets: number;
  cumLegalBalls: number;
  overRuns: number;
  overWickets: number;
  runRate: number;
}

const TEAM_1_COLOR = 'var(--accent)';
const TEAM_2_COLOR = '#2563eb';
const TEAM_2_DARK_CLASS = 'text-[#2563eb] dark:text-[#60a5fa]';
const TEAM_2_BG_CLASS = 'bg-[#2563eb] dark:bg-[#60a5fa]';
const TEAM_2_STROKE_CLASS = 'stroke-[#2563eb] dark:stroke-[#60a5fa]';
const TEAM_2_FILL_CLASS = 'fill-[#2563eb] dark:fill-[#60a5fa]';

const formatOrdinal = (n: number): string => {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
};

function niceStep(maxVal: number, targetTicks = 4): number {
  if (maxVal <= 0) return 5;
  const rough = maxVal / targetTicks;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const frac = rough / pow;
  let nice: number;
  if (frac <= 1) nice = 1;
  else if (frac <= 2) nice = 2;
  else if (frac <= 2.5) nice = 2.5;
  else if (frac <= 5) nice = 5;
  else nice = 10;
  return nice * pow;
}

function getOverTickStride(maxOvers: number): number {
  if (maxOvers <= 6) return 1;
  if (maxOvers <= 12) return 2;
  if (maxOvers <= 20) return 4;
  if (maxOvers <= 30) return 5;
  return 10;
}

function buildInningsSeries(state: DerivedInningsState): {
  worm: WormPoint[];
  overs: OverPoint[];
} {
  const worm: WormPoint[] = [{ x: 0, y: 0, wickets: 0, isWicket: false }];
  const overs: OverPoint[] = [];

  let cumRuns = 0;
  let cumWickets = 0;
  let cumLegalBalls = 0;

  for (const ov of state.overs) {
    let overRuns = 0;
    let overWickets = 0;

    for (const ball of ov.balls) {
      cumRuns += ball.runs;
      overRuns += ball.runs;
      if (ball.isLegal) {
        cumLegalBalls += 1;
      }
      if (ball.isWicket) {
        cumWickets += 1;
        overWickets += 1;
      }
      worm.push({
        x: cumLegalBalls / 6,
        y: cumRuns,
        wickets: cumWickets,
        isWicket: ball.isWicket,
        label: ball.isWicket ? `${cumRuns}/${cumWickets}` : undefined,
      });
    }

    overs.push({
      overNumber: ov.overNumber,
      cumRuns,
      cumWickets,
      cumLegalBalls,
      overRuns,
      overWickets,
      runRate: cumLegalBalls > 0 ? (cumRuns / cumLegalBalls) * 6 : 0,
    });
  }

  return { worm, overs };
}

export const PartnershipsChart: React.FC<{
  state: DerivedInningsState;
  battingTeam: Team;
}> = ({ state, battingTeam }) => {
  if (state.partnerships.length === 0) {
    return (
      <p className="text-xs text-[var(--ink-muted)] py-4 text-center">
        No partnerships recorded yet.
      </p>
    );
  }

  const maxSingleRuns = Math.max(
    1,
    ...state.partnerships.flatMap((p) => [p.batter1Runs, p.batter2Runs])
  );

  return (
    <div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {state.partnerships.map((p) => {
          const b1Name = getPlayerName(battingTeam, p.batter1Id);
          const b2Name = getPlayerName(battingTeam, p.batter2Id);
          const indTotal = p.batter1Runs + p.batter2Runs;
          const b1Pct = indTotal > 0 ? Math.round((p.batter1Runs / indTotal) * 100) : 0;
          const b2Pct = indTotal > 0 ? 100 - b1Pct : 0;
          const b1BarPct = (p.batter1Runs / maxSingleRuns) * 100;
          const b2BarPct = (p.batter2Runs / maxSingleRuns) * 100;

          const standLabel = p.wicketNumber
            ? `${formatOrdinal(p.wicketNumber)} wkt`
            : p.endReason === 'retired_hurt'
            ? 'Ret. hurt'
            : p.endReason === 'current'
            ? 'Live'
            : 'Unbroken';

          return (
            <div
              key={`${p.index}-${p.batter1Id}-${p.batter2Id}`}
              className="py-3 first:pt-0 last:pb-0"
            >
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2 mb-1.5">
                <span className="text-xs sm:text-sm font-bold text-[var(--ink)] truncate">
                  {b1Name}
                </span>
                <div className="text-center shrink-0 leading-tight">
                  <span className="font-mono text-xs sm:text-sm font-extrabold text-[var(--ink)] tabular-nums">
                    {p.runs}
                    {p.endReason === 'unbroken' || p.endReason === 'current' ? '*' : ''}
                    <span className="font-semibold text-[var(--ink-muted)] text-[11px]">
                      {' '}({p.balls})
                    </span>
                  </span>
                  <span className="block text-[10px] font-semibold text-[var(--ink-muted)]">
                    {standLabel}
                  </span>
                </div>
                <span className="text-xs sm:text-sm font-bold text-[var(--ink)] text-right truncate">
                  {b2Name}
                </span>
              </div>

              <div className="grid grid-cols-[62px_minmax(0,1fr)_62px] sm:grid-cols-[84px_minmax(0,1fr)_84px] items-center gap-2 sm:gap-3">
                <span className="font-mono text-[11px] sm:text-xs font-bold text-[var(--accent)] tabular-nums whitespace-nowrap">
                  {p.batter1Runs}
                  <span className="font-normal text-[var(--ink-muted)]"> ({p.batter1Balls})</span>
                </span>

                <div
                  className="relative grid grid-cols-2 items-center h-3 sm:h-3.5 rounded-full bg-[var(--surface-muted)] overflow-hidden"
                  role="img"
                  aria-label={`${b1Name} ${p.batter1Runs} runs (${b1Pct}%) and ${b2Name} ${p.batter2Runs} runs (${b2Pct}%), total ${p.runs} runs off ${p.balls} balls`}
                >
                  <div className="flex justify-end h-full pr-px">
                    <div
                      className="h-full bg-[var(--accent)] rounded-l-full transition-all duration-300"
                      style={{
                        width: `${b1BarPct}%`,
                        minWidth: p.batter1Runs > 0 ? '4px' : '0px',
                      }}
                    />
                  </div>
                  <div className="flex justify-start h-full pl-px">
                    <div
                      className="h-full bg-[var(--ink)] rounded-r-full transition-all duration-300"
                      style={{
                        width: `${b2BarPct}%`,
                        minWidth: p.batter2Runs > 0 ? '4px' : '0px',
                      }}
                    />
                  </div>
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-px bg-[var(--border-subtle)]"
                  />
                </div>

                <span className="font-mono text-[11px] sm:text-xs font-bold text-[var(--ink)] text-right tabular-nums whitespace-nowrap">
                  {p.batter2Runs}
                  <span className="font-normal text-[var(--ink-muted)]"> ({p.batter2Balls})</span>
                </span>
              </div>

              {(indTotal > 0 || p.extras > 0) && (
                <div className="mt-1 grid grid-cols-[62px_minmax(0,1fr)_62px] sm:grid-cols-[84px_minmax(0,1fr)_84px] items-center gap-2 sm:gap-3 text-[10px] font-mono text-[var(--ink-muted)] tabular-nums">
                  <span>{indTotal > 0 ? `${b1Pct}%` : ''}</span>
                  <span className="text-center">
                    {p.extras > 0 ? `Extras +${p.extras}` : ''}
                  </span>
                  <span className="text-right">{indTotal > 0 ? `${b2Pct}%` : ''}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface OutcomeSliceConfig {
  key: keyof Omit<BallOutcomeBreakdown, 'totalBalls'>;
  label: string;
  shortLabel: string;
  color: string;
}

const OUTCOME_SLICES: OutcomeSliceConfig[] = [
  { key: 'zeros', label: '0 runs (Dots)', shortLabel: '0s', color: '#94a3b8' },
  { key: 'ones', label: '1 run', shortLabel: '1s', color: '#2563eb' },
  { key: 'twos', label: '2 runs', shortLabel: '2s', color: '#0d9488' },
  { key: 'threes', label: '3 runs', shortLabel: '3s', color: '#7c3aed' },
  { key: 'fours', label: 'Fours (4)', shortLabel: '4s', color: '#145c38' },
  { key: 'sixes', label: 'Sixes (6)', shortLabel: '6s', color: '#d97706' },
  { key: 'others', label: 'Other (4+/5)', shortLabel: 'Oth', color: '#db2777' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildDonutArcPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const startOuter = polarToCartesian(cx, cy, outerR, endAngle);
  const endOuter = polarToCartesian(cx, cy, outerR, startAngle);
  const startInner = polarToCartesian(cx, cy, innerR, startAngle);
  const endInner = polarToCartesian(cx, cy, innerR, endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${startOuter.x.toFixed(2)} ${startOuter.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 0 ${endOuter.x.toFixed(2)} ${endOuter.y.toFixed(2)}`,
    `L ${startInner.x.toFixed(2)} ${startInner.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 1 ${endInner.x.toFixed(2)} ${endInner.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

const BallOutcomePieCard: React.FC<{ match: Match; inningsStates: DerivedInningsState[] }> = ({
  match,
  inningsStates,
}) => {
  // 'all' = combined across innings; number = index into match.innings
  const [scope, setScope] = useState<'all' | number>('all');
  const [activeKey, setActiveKey] = useState<OutcomeSliceConfig['key'] | null>(null);

  const effectiveScope: 'all' | number =
    typeof scope === 'number' && !match.innings[scope] ? 'all' : scope;

  const targetInnings = useMemo(() => {
    if (effectiveScope === 'all') {
      const reg = match.innings.filter((inn) => !inn.isSuperOver);
      return reg.length > 0 ? reg : match.innings;
    }
    const chosen = match.innings[effectiveScope];
    return chosen ? [chosen] : [];
  }, [match.innings, effectiveScope]);

  const breakdown = useMemo(
    () => calculateBallOutcomes(targetInnings, match.settings),
    [targetInnings, match.settings]
  );

  const tableRows = useMemo(() => {
    return OUTCOME_SLICES.filter((s) => s.key !== 'others' || breakdown.others > 0).map((cfg) => {
      const count = breakdown[cfg.key];
      const pct = breakdown.totalBalls > 0 ? (count / breakdown.totalBalls) * 100 : 0;
      return { ...cfg, count, pct };
    });
  }, [breakdown]);

  const slices = useMemo(() => {
    if (breakdown.totalBalls === 0) return [];
    let angle = 0;
    return tableRows
      .filter((r) => r.count > 0)
      .map((r) => {
        const sweep = (r.count / breakdown.totalBalls) * 360;
        const start = angle;
        const end = angle + sweep;
        angle = end;
        return { ...r, startAngle: start, endAngle: end };
      });
  }, [tableRows, breakdown.totalBalls]);

  const activeSlice = activeKey ? tableRows.find((r) => r.key === activeKey) ?? null : null;

  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const baseOuterR = 92;
  const innerR = 50;

  return (
    <section
      aria-label="Ball outcome pie chart"
      className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-[var(--ink)]">Ball outcomes</h3>
          <p className="text-xs text-[var(--ink-muted)]">
            Distribution of 0s, 1s, 2s, 3s, fours, and sixes (balls faced)
          </p>
        </div>
        <span className="font-mono text-xs font-bold text-[var(--ink-muted)] tabular-nums">
          {breakdown.totalBalls} ball{breakdown.totalBalls === 1 ? '' : 's'}
        </span>
      </div>

      {/* Scope Switcher: Both innings combined + each individual inning */}
      {match.innings.length > 0 && (
        <div className="mb-4 flex items-center gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] overflow-x-auto no-scrollbar">
          {match.innings.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setScope('all');
                setActiveKey(null);
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                effectiveScope === 'all'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Both innings
            </button>
          )}
          {match.innings.map((inn, idx) => {
            const st = inningsStates[idx];
            const team = getTeamById(match, inn.battingTeamId);
            const label = inn.isSuperOver
              ? `SO${inn.superOverRound ?? 1} · ${team.shortName}`
              : `${idx === 0 ? '1st' : '2nd'} · ${team.shortName}${
                  st ? ` (${st.totalRuns}/${st.wickets})` : ''
                }`;
            const isActive =
              match.innings.length === 1 ? true : effectiveScope === idx;
            return (
              <button
                key={`${inn.number}-${idx}`}
                type="button"
                onClick={() => {
                  setScope(idx);
                  setActiveKey(null);
                }}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold font-mono tabular-nums whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {breakdown.totalBalls === 0 ? (
        <p className="mt-4 mb-2 text-xs text-[var(--ink-muted)] text-center">
          Ball outcome chart will appear once deliveries are bowled.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
          {/* Interactive Donut / Pie Chart */}
          <div className="flex flex-col items-center justify-center">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full max-w-[220px] h-auto select-none"
              role="img"
              aria-label="Pie chart showing ball outcomes for 0, 1, 2, 3, fours, and sixes"
              onMouseLeave={() => setActiveKey(null)}
            >
              {slices.length === 1 ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={(baseOuterR + innerR) / 2}
                  fill="none"
                  stroke={slices[0].color}
                  strokeWidth={baseOuterR - innerR}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setActiveKey(slices[0].key)}
                  onClick={() =>
                    setActiveKey((prev) => (prev === slices[0].key ? null : slices[0].key))
                  }
                />
              ) : (
                slices.map((s) => {
                  const isActive = activeKey === s.key;
                  const outerR = isActive ? baseOuterR + 6 : baseOuterR;
                  const dimmed = activeKey !== null && !isActive;
                  return (
                    <path
                      key={s.key}
                      d={buildDonutArcPath(cx, cy, outerR, innerR, s.startAngle, s.endAngle)}
                      fill={s.color}
                      stroke="var(--surface)"
                      strokeWidth={2}
                      opacity={dimmed ? 0.35 : 1}
                      className="cursor-pointer transition-all duration-150"
                      onMouseEnter={() => setActiveKey(s.key)}
                      onClick={() => setActiveKey((prev) => (prev === s.key ? null : s.key))}
                    />
                  );
                })
              )}

              {/* Center metric readout */}
              <text
                x={cx}
                y={cy - 4}
                textAnchor="middle"
                className="fill-[var(--ink)] font-mono text-[28px] font-black"
              >
                {activeSlice ? activeSlice.count : breakdown.totalBalls}
              </text>
              <text
                x={cx}
                y={cy + 14}
                textAnchor="middle"
                className="fill-[var(--ink-muted)] text-[10px] font-bold uppercase tracking-wide"
              >
                {activeSlice
                  ? `${activeSlice.shortLabel} · ${activeSlice.pct.toFixed(1)}%`
                  : 'Total balls'}
              </text>
            </svg>
          </div>

          {/* Count & Share Summary Table */}
          <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[var(--surface-muted)] border-b border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--ink-muted)]">
                  <th className="py-2 px-3">Outcome</th>
                  <th className="py-2 px-3 text-right">Balls</th>
                  <th className="py-2 px-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {tableRows.map((row) => {
                  const isActive = activeKey === row.key;
                  return (
                    <tr
                      key={row.key}
                      onMouseEnter={() => setActiveKey(row.key)}
                      onMouseLeave={() => setActiveKey(null)}
                      onClick={() => setActiveKey((prev) => (prev === row.key ? null : row.key))}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-[var(--surface-muted)]' : 'hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <td className="py-2 px-3">
                        <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink)]">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: row.color }}
                            aria-hidden="true"
                          />
                          <span>{row.label}</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-extrabold text-[var(--ink)] tabular-nums">
                        {row.count}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        {row.pct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--surface-muted)]/60 border-t border-[var(--border-subtle)] font-bold">
                  <td className="py-2 px-3 text-[var(--ink)]">Total</td>
                  <td className="py-2 px-3 text-right font-mono text-[var(--ink)] tabular-nums">
                    {breakdown.totalBalls}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                    100%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};

export const MatchCharts: React.FC<MatchChartsProps> = ({
  match,
  inningsStates,
  selectedInningsIdx,
  onSelectInningsIdx,
}) => {
  const [hoveredOver, setHoveredOver] = useState<number | null>(null);
  const [hoveredRROver, setHoveredRROver] = useState<number | null>(null);
  const [hoveredManOver, setHoveredManOver] = useState<number | null>(null);

  // Use regulation innings (1st and 2nd) for comparison charts
  const mainInnings = useMemo(() => {
    const regs = inningsStates.filter((_, idx) => !match.innings[idx]?.isSuperOver).slice(0, 2);
    return regs.length > 0 ? regs : inningsStates.slice(0, 2);
  }, [inningsStates, match.innings]);

  const seriesList = useMemo(
    () =>
      mainInnings.map((st) => ({
        state: st,
        team: getTeamById(match, st.battingTeamId),
        ...buildInningsSeries(st),
      })),
    [mainInnings, match]
  );

  const hasAnyBalls = seriesList.some((s) => s.worm.length > 1);
  const maxOvers = Math.max(
    1,
    ...seriesList.map((s) => Math.max(s.state.maxOvers, s.overs.length))
  );
  const maxCompletedOver = Math.max(0, ...seriesList.map((s) => s.overs.length));

  // Shared SVG geometry
  const W = 600;
  const H = 250;
  const padL = 40;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const overTickStride = getOverTickStride(maxOvers);
  const xTicks: number[] = [];
  for (let o = 0; o <= maxOvers; o += overTickStride) xTicks.push(o);
  if (xTicks[xTicks.length - 1] !== maxOvers) xTicks.push(maxOvers);

  // Worm chart scales
  const rawMaxRuns = Math.max(10, ...seriesList.map((s) => s.state.totalRuns));
  const wormStep = niceStep(rawMaxRuns, 4);
  const wormYMax = Math.ceil(rawMaxRuns / wormStep) * wormStep;
  const wormYTicks: number[] = [];
  for (let v = 0; v <= wormYMax; v += wormStep) wormYTicks.push(v);

  const xPos = (overFloat: number) => padL + (Math.min(overFloat, maxOvers) / maxOvers) * plotW;
  const wormY = (runs: number) => padT + plotH - (runs / wormYMax) * plotH;

  // Run rate chart scales
  const rawMaxRR = Math.max(
    6,
    ...seriesList.flatMap((s) => s.overs.map((o) => o.runRate))
  );
  const rrStep = niceStep(rawMaxRR, 4);
  const rrYMax = Math.ceil(rawMaxRR / rrStep) * rrStep;
  const rrYTicks: number[] = [];
  for (let v = 0; v <= rrYMax; v += rrStep) rrYTicks.push(v);
  const rrY = (rate: number) => padT + plotH - (rate / rrYMax) * plotH;

  // Manhattan chart scales
  const manhattanOverCount = Math.max(1, maxCompletedOver);
  const rawMaxOverRuns = Math.max(
    6,
    ...seriesList.flatMap((s) => s.overs.map((o) => o.overRuns))
  );
  const manStep = niceStep(rawMaxOverRuns, 4);
  const manYMax = Math.ceil(rawMaxOverRuns / manStep) * manStep;
  const manYTicks: number[] = [];
  for (let v = 0; v <= manYMax; v += manStep) manYTicks.push(v);
  const manY = (runs: number) => padT + plotH - (runs / manYMax) * plotH;

  const selectedState = inningsStates[selectedInningsIdx] ?? inningsStates[0];
  const selectedTeam = selectedState ? getTeamById(match, selectedState.battingTeamId) : null;

  const getNearestOverSummary = (overNo: number) =>
    seriesList.map((s) => ({
      team: s.team,
      over: s.overs.find((o) => o.overNumber === overNo) ?? null,
    }));

  const activeWormHover = hoveredOver !== null ? getNearestOverSummary(hoveredOver) : null;
  const activeRRHover = hoveredRROver !== null ? getNearestOverSummary(hoveredRROver) : null;
  const activeManHover = hoveredManOver !== null ? getNearestOverSummary(hoveredManOver) : null;

  return (
    <div className="space-y-5">
      {/* 1. Worm Chart */}
      <section
        aria-label="Worm chart"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--ink)]">Worm chart</h3>
            <p className="text-xs text-[var(--ink-muted)]">Cumulative runs by over</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[var(--ink-muted)]">
            {seriesList.map((s, i) => (
              <span key={s.state.inningsNumber} className="inline-flex items-center gap-1.5">
                <span
                  className={`w-3 h-1 rounded-full ${i === 0 ? 'bg-[var(--accent)]' : TEAM_2_BG_CLASS}`}
                  aria-hidden="true"
                />
                <span className="text-[var(--ink)]">{s.team.shortName}</span>
                <span className="font-mono tabular-nums">
                  {s.state.totalRuns}/{s.state.wickets}
                </span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--wicket)]" aria-hidden="true" />
              Wkt
            </span>
          </div>
        </div>

        {!hasAnyBalls ? (
          <p className="mt-6 mb-4 text-xs text-[var(--ink-muted)] text-center">
            Deliveries will plot here once play begins.
          </p>
        ) : (
          <>
            <div className="mt-2 min-h-[20px] flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
              {activeWormHover && hoveredOver !== null ? (
                <>
                  <span className="font-bold text-[var(--ink)]">Over {hoveredOver}</span>
                  {activeWormHover.map(
                    (item, idx) =>
                      item.over && (
                        <span
                          key={item.team.id + idx}
                          className={idx === 0 ? 'text-[var(--accent)] font-bold' : `${TEAM_2_DARK_CLASS} font-bold`}
                        >
                          {item.team.shortName} {item.over.cumRuns}/{item.over.cumWickets}
                        </span>
                      )
                  )}
                </>
              ) : (
                <span>Tap or hover an over to compare scores.</span>
              )}
            </div>

            <div className="mt-2 w-full overflow-x-auto no-scrollbar">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full min-w-[300px] h-auto select-none"
                role="img"
                aria-label="Cumulative runs worm chart comparing both innings"
                onMouseLeave={() => setHoveredOver(null)}
              >
                {/* Horizontal gridlines */}
                {wormYTicks.map((val) => {
                  const y = wormY(val);
                  return (
                    <g key={val}>
                      <line
                        x1={padL}
                        x2={W - padR}
                        y1={y}
                        y2={y}
                        className="stroke-[var(--border-subtle)]"
                        strokeDasharray={val === 0 ? undefined : '3 4'}
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-[var(--ink-muted)] font-mono text-[10px]"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis ticks */}
                {xTicks.map((ov) => (
                  <text
                    key={ov}
                    x={xPos(ov)}
                    y={H - 12}
                    textAnchor="middle"
                    className="fill-[var(--ink-muted)] font-mono text-[10px]"
                  >
                    {ov}
                  </text>
                ))}
                <text
                  x={padL + plotW / 2}
                  y={H - 1}
                  textAnchor="middle"
                  className="fill-[var(--ink-muted)] text-[9.5px] font-semibold"
                >
                  Overs
                </text>

                {/* Active hover guide line */}
                {hoveredOver !== null && (
                  <line
                    x1={xPos(hoveredOver)}
                    x2={xPos(hoveredOver)}
                    y1={padT}
                    y2={padT + plotH}
                    className="stroke-[var(--ink-muted)]"
                    strokeDasharray="3 3"
                    strokeOpacity={0.6}
                    strokeWidth={1}
                  />
                )}

                {/* Worm lines */}
                {seriesList.map((s, idx) => {
                  const d = s.worm
                    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xPos(pt.x).toFixed(1)} ${wormY(pt.y).toFixed(1)}`)
                    .join(' ');
                  return (
                    <g key={s.state.inningsNumber}>
                      <path
                        d={d}
                        fill="none"
                        stroke={idx === 0 ? TEAM_1_COLOR : TEAM_2_COLOR}
                        className={idx === 1 ? TEAM_2_STROKE_CLASS : undefined}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Wicket markers */}
                      {s.worm
                        .filter((pt) => pt.isWicket)
                        .map((pt, wIdx) => (
                          <circle
                            key={wIdx}
                            cx={xPos(pt.x)}
                            cy={wormY(pt.y)}
                            r={4}
                            className="fill-[var(--wicket)] stroke-[var(--surface)]"
                            strokeWidth={1.5}
                          />
                        ))}
                      {/* End-of-line dot */}
                      {s.worm.length > 1 && (
                        <circle
                          cx={xPos(s.worm[s.worm.length - 1].x)}
                          cy={wormY(s.worm[s.worm.length - 1].y)}
                          r={3.5}
                          fill={idx === 0 ? TEAM_1_COLOR : TEAM_2_COLOR}
                          className={idx === 1 ? TEAM_2_FILL_CLASS : undefined}
                        />
                      )}
                    </g>
                  );
                })}

                {/* Interactive hover/tap hit bands per over */}
                {Array.from({ length: maxCompletedOver }, (_, i) => i + 1).map((ov) => {
                  const bandW = plotW / maxOvers;
                  return (
                    <rect
                      key={ov}
                      x={xPos(ov - 1)}
                      y={padT}
                      width={Math.max(8, bandW)}
                      height={plotH}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredOver(ov)}
                      onClick={() => setHoveredOver((prev) => (prev === ov ? null : ov))}
                    />
                  );
                })}
              </svg>
            </div>
          </>
        )}
      </section>

      {/* 2. Run Rate Progression */}
      <section
        aria-label="Run rate chart"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--ink)]">Run rate</h3>
            <p className="text-xs text-[var(--ink-muted)]">Scoring pace over by over</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[var(--ink-muted)]">
            {seriesList.map((s, i) => (
              <span key={s.state.inningsNumber} className="inline-flex items-center gap-1.5">
                <span
                  className={`w-3 h-1 rounded-full ${i === 0 ? 'bg-[var(--accent)]' : TEAM_2_BG_CLASS}`}
                  aria-hidden="true"
                />
                <span className="text-[var(--ink)]">{s.team.shortName}</span>
                <span className="font-mono tabular-nums">
                  {formatRate(s.state.currentRunRate)}
                </span>
              </span>
            ))}
          </div>
        </div>

        {!hasAnyBalls ? (
          <p className="mt-6 mb-4 text-xs text-[var(--ink-muted)] text-center">
            Run rate curve will appear after the first over.
          </p>
        ) : (
          <>
            <div className="mt-2 min-h-[20px] flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
              {activeRRHover && hoveredRROver !== null ? (
                <>
                  <span className="font-bold text-[var(--ink)]">Over {hoveredRROver}</span>
                  {activeRRHover.map(
                    (item, idx) =>
                      item.over && (
                        <span
                          key={item.team.id + idx}
                          className={idx === 0 ? 'text-[var(--accent)] font-bold' : `${TEAM_2_DARK_CLASS} font-bold`}
                        >
                          {item.team.shortName} {formatRate(item.over.runRate)} RR
                        </span>
                      )
                  )}
                </>
              ) : (
                <span>Tap or hover an over to inspect run rate.</span>
              )}
            </div>

            <div className="mt-2 w-full overflow-x-auto no-scrollbar">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full min-w-[300px] h-auto select-none"
                role="img"
                aria-label="Run rate comparison chart over by over"
                onMouseLeave={() => setHoveredRROver(null)}
              >
                {rrYTicks.map((val) => {
                  const y = rrY(val);
                  return (
                    <g key={val}>
                      <line
                        x1={padL}
                        x2={W - padR}
                        y1={y}
                        y2={y}
                        className="stroke-[var(--border-subtle)]"
                        strokeDasharray={val === 0 ? undefined : '3 4'}
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-[var(--ink-muted)] font-mono text-[10px]"
                      >
                        {Number.isInteger(val) ? val : val.toFixed(1)}
                      </text>
                    </g>
                  );
                })}

                {xTicks.map((ov) => (
                  <text
                    key={ov}
                    x={xPos(ov)}
                    y={H - 12}
                    textAnchor="middle"
                    className="fill-[var(--ink-muted)] font-mono text-[10px]"
                  >
                    {ov}
                  </text>
                ))}
                <text
                  x={padL + plotW / 2}
                  y={H - 1}
                  textAnchor="middle"
                  className="fill-[var(--ink-muted)] text-[9.5px] font-semibold"
                >
                  Overs
                </text>

                {hoveredRROver !== null && (
                  <line
                    x1={xPos(hoveredRROver)}
                    x2={xPos(hoveredRROver)}
                    y1={padT}
                    y2={padT + plotH}
                    className="stroke-[var(--ink-muted)]"
                    strokeDasharray="3 3"
                    strokeOpacity={0.6}
                    strokeWidth={1}
                  />
                )}

                {seriesList.map((s, idx) => {
                  if (s.overs.length === 0) return null;
                  const pts = s.overs.map((o) => ({
                    x: o.cumLegalBalls / 6,
                    y: o.runRate,
                    overNumber: o.overNumber,
                  }));
                  const d = pts
                    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xPos(pt.x).toFixed(1)} ${rrY(pt.y).toFixed(1)}`)
                    .join(' ');
                  return (
                    <g key={s.state.inningsNumber}>
                      <path
                        d={d}
                        fill="none"
                        stroke={idx === 0 ? TEAM_1_COLOR : TEAM_2_COLOR}
                        className={idx === 1 ? TEAM_2_STROKE_CLASS : undefined}
                        strokeWidth={2.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {pts.map((pt) => (
                        <circle
                          key={pt.overNumber}
                          cx={xPos(pt.x)}
                          cy={rrY(pt.y)}
                          r={hoveredRROver === pt.overNumber ? 4.5 : 2.5}
                          fill={idx === 0 ? TEAM_1_COLOR : TEAM_2_COLOR}
                          className={idx === 1 ? TEAM_2_FILL_CLASS : undefined}
                        />
                      ))}
                    </g>
                  );
                })}

                {Array.from({ length: maxCompletedOver }, (_, i) => i + 1).map((ov) => {
                  const bandW = plotW / maxOvers;
                  return (
                    <rect
                      key={ov}
                      x={xPos(ov - 0.5) - bandW / 2}
                      y={padT}
                      width={Math.max(8, bandW)}
                      height={plotH}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredRROver(ov)}
                      onClick={() => setHoveredRROver((prev) => (prev === ov ? null : ov))}
                    />
                  );
                })}
              </svg>
            </div>
          </>
        )}
      </section>

      {/* 3. Manhattan Chart (Runs per Over) */}
      <section
        aria-label="Runs per over chart"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--ink)]">Runs per over</h3>
            <p className="text-xs text-[var(--ink-muted)]">Over-by-over Manhattan breakdown</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[var(--ink-muted)]">
            {seriesList.map((s, i) => (
              <span key={s.state.inningsNumber} className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2.5 h-2.5 rounded-sm ${i === 0 ? 'bg-[var(--accent)]' : TEAM_2_BG_CLASS}`}
                  aria-hidden="true"
                />
                <span className="text-[var(--ink)]">{s.team.shortName}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--wicket)]" aria-hidden="true" />
              Wkt
            </span>
          </div>
        </div>

        {maxCompletedOver === 0 ? (
          <p className="mt-6 mb-4 text-xs text-[var(--ink-muted)] text-center">
            Runs per over bars will appear once play begins.
          </p>
        ) : (
          <>
            <div className="mt-2 min-h-[20px] flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
              {activeManHover && hoveredManOver !== null ? (
                <>
                  <span className="font-bold text-[var(--ink)]">Over {hoveredManOver}</span>
                  {activeManHover.map(
                    (item, idx) =>
                      item.over && (
                        <span
                          key={item.team.id + idx}
                          className={idx === 0 ? 'text-[var(--accent)] font-bold' : `${TEAM_2_DARK_CLASS} font-bold`}
                        >
                          {item.team.shortName} {item.over.overRuns}r
                          {item.over.overWickets > 0 ? ` (${item.over.overWickets}w)` : ''}
                        </span>
                      )
                  )}
                </>
              ) : (
                <span>Tap or hover an over bar to see details.</span>
              )}
            </div>

            <div className="mt-2 w-full overflow-x-auto no-scrollbar">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full min-w-[300px] h-auto select-none"
                role="img"
                aria-label="Manhattan chart showing runs scored in each over"
                onMouseLeave={() => setHoveredManOver(null)}
              >
                {manYTicks.map((val) => {
                  const y = manY(val);
                  return (
                    <g key={val}>
                      <line
                        x1={padL}
                        x2={W - padR}
                        y1={y}
                        y2={y}
                        className="stroke-[var(--border-subtle)]"
                        strokeDasharray={val === 0 ? undefined : '3 4'}
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-[var(--ink-muted)] font-mono text-[10px]"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {Array.from({ length: manhattanOverCount }, (_, i) => i + 1).map((ovNum) => {
                  const slotW = plotW / manhattanOverCount;
                  const groupPad = Math.max(2, slotW * 0.16);
                  const usableW = Math.max(4, slotW - groupPad * 2);
                  const barCount = Math.max(1, seriesList.length);
                  const barGap = barCount > 1 ? Math.min(2, usableW * 0.08) : 0;
                  const barW = Math.max(2, (usableW - barGap * (barCount - 1)) / barCount);
                  const slotX = padL + (ovNum - 1) * slotW;
                  const centerX = slotX + slotW / 2;
                  const isHighlighted = hoveredManOver === ovNum;
                  const showTick =
                    manhattanOverCount <= 12 ||
                    ovNum === 1 ||
                    ovNum === manhattanOverCount ||
                    ovNum % Math.ceil(manhattanOverCount / 10) === 0;

                  return (
                    <g
                      key={ovNum}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredManOver(ovNum)}
                      onClick={() => setHoveredManOver((prev) => (prev === ovNum ? null : ovNum))}
                    >
                      {isHighlighted && (
                        <rect
                          x={slotX}
                          y={padT}
                          width={slotW}
                          height={plotH}
                          className="fill-[var(--surface-muted)]"
                          opacity={0.7}
                        />
                      )}

                      {seriesList.map((s, sIdx) => {
                        const ovData = s.overs.find((o) => o.overNumber === ovNum);
                        if (!ovData) return null;
                        const barX = slotX + groupPad + sIdx * (barW + barGap);
                        const barTop = manY(ovData.overRuns);
                        const barH = Math.max(ovData.overRuns > 0 ? 2 : 0, padT + plotH - barTop);

                        return (
                          <g key={s.state.inningsNumber}>
                            {ovData.overRuns > 0 && (
                              <rect
                                x={barX}
                                y={barTop}
                                width={barW}
                                height={barH}
                                rx={Math.min(3, barW / 2)}
                                fill={sIdx === 0 ? TEAM_1_COLOR : TEAM_2_COLOR}
                                className={sIdx === 1 ? TEAM_2_FILL_CLASS : undefined}
                              />
                            )}
                            {/* Wicket dots stacked cleanly above bar */}
                            {Array.from({ length: ovData.overWickets }, (_, wIdx) => (
                              <circle
                                key={wIdx}
                                cx={barX + barW / 2}
                                cy={Math.max(padT - 6, barTop - 6 - wIdx * 7)}
                                r={Math.min(3.2, Math.max(2.2, barW / 2.6))}
                                className="fill-[var(--wicket)]"
                              />
                            ))}
                          </g>
                        );
                      })}

                      {/* Transparent hover hit zone */}
                      <rect
                        x={slotX}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        fill="transparent"
                      />

                      {showTick && (
                        <text
                          x={centerX}
                          y={H - 12}
                          textAnchor="middle"
                          className="fill-[var(--ink-muted)] font-mono text-[10px]"
                        >
                          {ovNum}
                        </text>
                      )}
                    </g>
                  );
                })}

                <text
                  x={padL + plotW / 2}
                  y={H - 1}
                  textAnchor="middle"
                  className="fill-[var(--ink-muted)] text-[9.5px] font-semibold"
                >
                  Over
                </text>
              </svg>
            </div>
          </>
        )}
      </section>

      {/* 4. Partnerships Horizontal Bar Graph */}
      <section
        aria-label="Partnerships chart"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--ink)]">Partnerships</h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Individual contribution in each stand
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--accent)]" aria-hidden="true" />
              Batter 1
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--ink)]" aria-hidden="true" />
              Batter 2
            </span>
          </div>
        </div>

        {/* Innings switcher for Partnerships */}
        {inningsStates.length > 1 && (
          <div className="mb-4 flex items-center gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] overflow-x-auto">
            {inningsStates.map((st, idx) => {
              const inn = match.innings[idx];
              const t = getTeamById(match, st.battingTeamId);
              const label = inn?.isSuperOver
                ? `SO${inn.superOverRound ?? 1} · ${t.shortName}`
                : `${t.shortName} ${st.totalRuns}/${st.wickets}`;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectInningsIdx(idx)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold font-mono tabular-nums whitespace-nowrap transition-colors ${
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
        )}

        {selectedState && selectedTeam && (
          <PartnershipsChart state={selectedState} battingTeam={selectedTeam} />
        )}
      </section>

      {/* 5. Ball Outcome Pie Chart & Summary Table (Combined + Individual Innings) */}
      <BallOutcomePieCard match={match} inningsStates={inningsStates} />
    </div>
  );
};
