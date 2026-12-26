import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  deriveMatchState,
  formatRate,
  getPlayerName,
  getTeamById,
} from '../engine/rules';
import { Match, PartnershipRecord, Team } from '../engine/types';

function formatOrdinal(n: number): string {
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
}

function truncateToWidth(doc: jsPDF, text: string, maxWidth: number): string {
  if (doc.getTextWidth(text) <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && doc.getTextWidth(`${out}...`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

function drawPartnershipsSection(
  doc: jsPDF,
  partnerships: PartnershipRecord[],
  battingTeam: Team,
  startY: number,
  pageWidth: number,
  pageHeight: number
): number {
  if (partnerships.length === 0) return startY;

  const marginX = 40;
  const contentW = pageWidth - marginX * 2;
  const centerX = marginX + contentW / 2;
  const scoreColW = 58;
  const barAreaX = marginX + scoreColW + 8;
  const barAreaW = contentW - (scoreColW + 8) * 2;
  const halfBarW = barAreaW / 2;
  const barH = 8.5;
  const maxSingleRuns = Math.max(
    1,
    ...partnerships.flatMap((p) => [p.batter1Runs, p.batter2Runs])
  );

  let y = startY;

  const drawHeader = () => {
    doc.setFillColor(241, 245, 243);
    doc.rect(marginX, y, contentW, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 19);
    doc.text('Partnerships', marginX + 6, y + 13.5);

    // Compact legend
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(75, 85, 99);
    const leg2Text = 'Batter 2';
    const leg1Text = 'Batter 1';
    const leg2TextW = doc.getTextWidth(leg2Text);
    const leg1TextW = doc.getTextWidth(leg1Text);
    const rightEdge = marginX + contentW - 6;

    doc.text(leg2Text, rightEdge, y + 13, { align: 'right' });
    doc.setFillColor(30, 41, 36);
    doc.rect(rightEdge - leg2TextW - 10, y + 7, 6.5, 6.5, 'F');

    const leg1Right = rightEdge - leg2TextW - 22;
    doc.text(leg1Text, leg1Right, y + 13, { align: 'right' });
    doc.setFillColor(20, 92, 56);
    doc.rect(leg1Right - leg1TextW - 10, y + 7, 6.5, 6.5, 'F');

    y += 24;
  };

  if (y + 68 > pageHeight - 40) {
    doc.addPage();
    y = 40;
  }

  drawHeader();

  for (let idx = 0; idx < partnerships.length; idx++) {
    const p = partnerships[idx];
    const indTotal = p.batter1Runs + p.batter2Runs;
    const hasFooterLine = indTotal > 0 || p.extras > 0;
    const rowH = hasFooterLine ? 40 : 31;

    if (y + rowH > pageHeight - 40) {
      doc.addPage();
      y = 40;
      drawHeader();
    }

    const b1Name = getPlayerName(battingTeam, p.batter1Id);
    const b2Name = getPlayerName(battingTeam, p.batter2Id);
    const b1Pct = indTotal > 0 ? Math.round((p.batter1Runs / indTotal) * 100) : 0;
    const b2Pct = indTotal > 0 ? 100 - b1Pct : 0;
    const isUnbroken = p.endReason === 'unbroken' || p.endReason === 'current';
    const standLabel = p.wicketNumber
      ? `${formatOrdinal(p.wicketNumber)} wkt`
      : p.endReason === 'retired_hurt'
      ? 'Ret. hurt'
      : p.endReason === 'current'
      ? 'Live'
      : 'Unbroken';
    const centerText = `${standLabel}  -  ${p.runs}${isUnbroken ? '*' : ''} (${p.balls})`;

    // Top row: player names and stand total
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 19);
    const centerTextW = doc.getTextWidth(centerText);
    const maxNameW = Math.max(60, (contentW - centerTextW) / 2 - 14);

    doc.text(truncateToWidth(doc, b1Name, maxNameW), marginX + 2, y + 10);
    doc.text(centerText, centerX, y + 10, { align: 'center' });
    doc.text(truncateToWidth(doc, b2Name, maxNameW), marginX + contentW - 2, y + 10, {
      align: 'right',
    });

    // Middle row: scores + diverging horizontal bar
    const barY = y + 15;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(20, 92, 56);
    doc.text(`${p.batter1Runs} (${p.batter1Balls})`, marginX + 2, barY + 7);

    doc.setTextColor(15, 23, 19);
    doc.text(`${p.batter2Runs} (${p.batter2Balls})`, marginX + contentW - 2, barY + 7, {
      align: 'right',
    });

    // Track background
    doc.setFillColor(235, 240, 236);
    doc.roundedRect(barAreaX, barY, barAreaW, barH, 3.5, 3.5, 'F');

    // Left bar (Batter 1, growing left from center)
    if (p.batter1Runs > 0) {
      const b1W = Math.max(3, (p.batter1Runs / maxSingleRuns) * (halfBarW - 1));
      doc.setFillColor(20, 92, 56);
      doc.rect(centerX - 0.75 - b1W, barY, b1W, barH, 'F');
    }

    // Right bar (Batter 2, growing right from center)
    if (p.batter2Runs > 0) {
      const b2W = Math.max(3, (p.batter2Runs / maxSingleRuns) * (halfBarW - 1));
      doc.setFillColor(30, 41, 36);
      doc.rect(centerX + 0.75, barY, b2W, barH, 'F');
    }

    // Center divider tick
    doc.setDrawColor(190, 200, 194);
    doc.setLineWidth(0.75);
    doc.line(centerX, barY - 1, centerX, barY + barH + 1);

    // Optional footer row: % shares and extras
    if (hasFooterLine) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(90, 102, 95);
      if (indTotal > 0) {
        doc.text(`${b1Pct}%`, marginX + 2, barY + 17);
        doc.text(`${b2Pct}%`, marginX + contentW - 2, barY + 17, { align: 'right' });
      }
      if (p.extras > 0) {
        doc.text(`Extras +${p.extras}`, centerX, barY + 17, { align: 'center' });
      }
    }

    y += rowH;

    // Hairline separator between rows
    if (idx < partnerships.length - 1) {
      doc.setDrawColor(213, 221, 215);
      doc.setLineWidth(0.5);
      doc.line(marginX, y - 1, marginX + contentW, y - 1);
      y += 2;
    }
  }

  // Closing rule under section
  doc.setDrawColor(213, 221, 215);
  doc.setLineWidth(0.6);
  doc.line(marginX, y + 2, marginX + contentW, y + 2);

  return y + 12;
}

export function buildMatchTextSummary(match: Match): string {
  const { inningsStates, result } = deriveMatchState(match);
  const lines: string[] = [];

  lines.push(`${match.teams[0].name} vs ${match.teams[1].name}`);
  lines.push(`Venue: ${match.venue} | Date: ${match.dateISO} | ${match.settings.overs} overs`);
  const tossWinner = getTeamById(match, match.toss.winnerTeamId);
  lines.push(`Toss: ${tossWinner.name} won and chose to ${match.toss.decision}`);
  lines.push('');

  for (const state of inningsStates) {
    const batTeam = getTeamById(match, state.battingTeamId);
    const innRecord = match.innings[state.inningsNumber - 1];
    const innTitle = innRecord?.isSuperOver
      ? `Super Over ${innRecord.superOverRound ?? 1} — ${batTeam.name}`
      : `${batTeam.name} Innings`;

    lines.push(`${innTitle}: ${state.totalRuns}/${state.wickets} (${state.oversText} ov)`);
    lines.push(`Run Rate: ${formatRate(state.currentRunRate)}`);
    if (state.extras.total > 0) {
      lines.push(
        `Extras: ${state.extras.total} (wd ${state.extras.wides}, nb ${state.extras.noBalls}, b ${state.extras.byes}, lb ${state.extras.legByes}, p ${state.extras.penalties})`
      );
    }

    const topBat = [...state.battingStats]
      .filter((b) => b.balls > 0 || b.runs > 0 || b.status === 'out')
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 4);
    if (topBat.length > 0) {
      lines.push(
        'Batting: ' +
          topBat
            .map((b) => `${b.name} ${b.runs}${b.status !== 'out' ? '*' : ''} (${b.balls})`)
            .join(', ')
      );
    }

    const topBowl = [...state.bowlingStats]
      .filter((bw) => bw.legalBalls > 0 || bw.runs > 0)
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
      .slice(0, 4);
    if (topBowl.length > 0) {
      lines.push(
        'Bowling: ' +
          topBowl
            .map((bw) => `${bw.name} ${bw.wickets}/${bw.runs} (${bw.oversText})`)
            .join(', ')
      );
    }

    if (state.fallOfWickets.length > 0) {
      lines.push(
        'FoW: ' +
          state.fallOfWickets
            .map((f) => `${f.wicketNumber}-${f.score} (${f.outBatsmanName}, ${f.oversText})`)
            .join(', ')
      );
    }
    lines.push('');
  }

  lines.push(`Result: ${result.summary}`);
  return lines.join('\n');
}

export function exportMatchPDF(match: Match): void {
  const { inningsStates, result } = deriveMatchState(match);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = 40;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(`${match.teams[0].name} vs ${match.teams[1].name}`, 40, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(75, 85, 99);
  const tossWinner = getTeamById(match, match.toss.winnerTeamId);
  doc.text(
    `${match.venue}  ·  ${match.dateISO}  ·  ${match.settings.overs} overs  ·  Toss: ${tossWinner.name} (${match.toss.decision})`,
    40,
    y
  );
  y += 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(21, 97, 59);
  doc.text(result.summary, 40, y);
  y += 20;

  doc.setTextColor(15, 23, 19);

  for (let i = 0; i < inningsStates.length; i++) {
    const state = inningsStates[i];
    const innRecord = match.innings[i];
    const batTeam = getTeamById(match, state.battingTeamId);
    const bowlTeam = getTeamById(match, state.bowlingTeamId);

    if (y > 680) {
      doc.addPage();
      y = 40;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    const heading = innRecord?.isSuperOver
      ? `Super Over ${innRecord.superOverRound ?? 1}: ${batTeam.name}`
      : `${batTeam.name} Innings`;
    doc.text(heading, 40, y);
    doc.text(`${state.totalRuns}/${state.wickets} (${state.oversText} ov)`, pageWidth - 40, y, {
      align: 'right',
    });
    y += 10;

    autoTable(doc, {
      startY: y,
      head: [['Batter', 'Dismissal', 'R', 'B', '4s', '6s', 'SR']],
      body: state.battingStats.map((b) => [
        b.name,
        b.dismissalText,
        String(b.runs),
        String(b.balls),
        String(b.fours),
        String(b.sixes),
        formatRate(b.strikeRate),
      ]),
      foot: [
        [
          'Extras',
          `wd ${state.extras.wides}, nb ${state.extras.noBalls}, b ${state.extras.byes}, lb ${state.extras.legByes}, p ${state.extras.penalties}`,
          String(state.extras.total),
          '',
          '',
          '',
          '',
        ],
      ],
      styles: { fontSize: 8.5, cellPadding: 4 },
      headStyles: { fillColor: [21, 97, 59], textColor: 255 },
      footStyles: { fillColor: [241, 245, 243], textColor: [15, 23, 19], fontStyle: 'bold' },
      margin: { left: 40, right: 40 },
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 12;

    if (state.didNotBatIds.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(75, 85, 99);
      const dnbNames = state.didNotBatIds.map((id) => getPlayerName(batTeam, id)).join(', ');
      const wrapped = doc.splitTextToSize(`Did not bat: ${dnbNames}`, pageWidth - 80);
      doc.text(wrapped, 40, y);
      y += wrapped.length * 11 + 4;
    }

    if (state.fallOfWickets.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(75, 85, 99);
      const fowText = state.fallOfWickets
        .map((f) => `${f.wicketNumber}-${f.score} (${f.outBatsmanName}, ${f.oversText})`)
        .join(', ');
      const wrapped = doc.splitTextToSize(`Fall of wickets: ${fowText}`, pageWidth - 80);
      doc.text(wrapped, 40, y);
      y += wrapped.length * 11 + 8;
    }

    if (state.partnerships.length > 0) {
      y = drawPartnershipsSection(doc, state.partnerships, batTeam, y, pageWidth, pageHeight);
    }

    if (y > pageHeight - 100) {
      doc.addPage();
      y = 40;
    }

    doc.setTextColor(15, 23, 19);
    autoTable(doc, {
      startY: y,
      head: [[`Bowling (${bowlTeam.name})`, 'O', 'M', 'R', 'W', 'Econ', 'Wd', 'Nb']],
      body: state.bowlingStats.map((bw) => [
        bw.name,
        bw.oversText,
        String(bw.maidens),
        String(bw.runs),
        String(bw.wickets),
        formatRate(bw.economy),
        String(bw.wides),
        String(bw.noBalls),
      ]),
      styles: { fontSize: 8.5, cellPadding: 4 },
      headStyles: { fillColor: [30, 41, 36], textColor: 255 },
      margin: { left: 40, right: 40 },
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 24;
  }

  const fileSafe = `${match.teams[0].shortName}_vs_${match.teams[1].shortName}_${match.dateISO}`
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${fileSafe}.pdf`);
}
