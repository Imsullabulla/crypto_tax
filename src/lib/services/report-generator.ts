// ============================================================================
// PDF Tax Report Generator — Danish Skat (Boks 20 / Boks 58 / Boks 346)
// ============================================================================

import jsPDF from 'jspdf';
import type { TaxYearSummary, Transaction, DisposalResult } from '@/lib/types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PAGE_WIDTH = 210; // A4 mm
const PAGE_HEIGHT = 297;
const MARGIN_LEFT = 20;
const MARGIN_RIGHT = 20;
const MARGIN_TOP = 25;
const MARGIN_BOTTOM = 20;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

type RGB = [number, number, number];

const COLOR_PRIMARY: RGB = [30, 58, 95];       // Dark navy
const COLOR_ACCENT: RGB = [0, 102, 153];        // Danish blue
const COLOR_GAIN: RGB = [0, 128, 0];            // Green
const COLOR_LOSS: RGB = [180, 0, 0];             // Red
const COLOR_BLUE: RGB = [0, 102, 204];            // Blue for Box 346
const COLOR_GRAY: RGB = [100, 100, 100];
const COLOR_LIGHT_BG: RGB = [245, 247, 250];
const COLOR_TABLE_HEADER: RGB = [30, 58, 95];
const COLOR_WHITE: RGB = [255, 255, 255];

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/** Format number as Danish kroner: 1.234,56 kr. */
function formatDKK(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('da-DK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = amount < 0 ? '-' : '';
  return `${sign}${formatted} kr.`;
}

/** Format number with Danish decimal separator (no currency) */
function formatNumber(n: number, decimals = 2): string {
  return n.toLocaleString('da-DK', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Format a Date as dd.mm.yyyy */
function formatDate(date: Date): string {
  const d = new Date(date);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

// ---------------------------------------------------------------------------
// PDF drawing helpers
// ---------------------------------------------------------------------------

function addPageFooter(doc: jsPDF, pageNum: number, totalPages: number): void {
  const y = PAGE_HEIGHT - MARGIN_BOTTOM + 5;
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_GRAY);
  doc.text(
    `Genereret af DK CryptoSkat \u2014 ${formatDate(new Date())}`,
    MARGIN_LEFT,
    y,
  );
  doc.text(`Side ${pageNum} / ${totalPages}`, PAGE_WIDTH - MARGIN_RIGHT, y, {
    align: 'right',
  });
}

function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > PAGE_HEIGHT - MARGIN_BOTTOM) {
    doc.addPage();
    return MARGIN_TOP;
  }
  return y;
}

function drawBox(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  valueColor: RGB = COLOR_PRIMARY,
): number {
  // Box background
  doc.setFillColor(...COLOR_LIGHT_BG);
  doc.roundedRect(x, y, w, h, 2, 2, 'F');

  // Border
  doc.setDrawColor(...COLOR_ACCENT);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2, 2, 'S');

  // Label
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_GRAY);
  doc.text(label, x + 5, y + 8);

  // Value
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...valueColor);
  doc.text(value, x + 5, y + 20);
  doc.setFont('helvetica', 'normal');

  return y + h + 5;
}

// ---------------------------------------------------------------------------
// Page 1: Summary
// ---------------------------------------------------------------------------

function renderSummaryPage(
  doc: jsPDF,
  summary: TaxYearSummary,
  transactions: Transaction[],
): void {
  let y = MARGIN_TOP;

  // Header
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_PRIMARY);
  doc.text(`Kryptoskat Rapport ${summary.year}`, MARGIN_LEFT, y);
  y += 4;

  // Subtle underline
  doc.setDrawColor(...COLOR_ACCENT);
  doc.setLineWidth(0.8);
  doc.line(MARGIN_LEFT, y, MARGIN_LEFT + 80, y);
  y += 12;

  // Subtitle
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_GRAY);
  doc.text(
    `Skatteperiode: 1. januar \u2013 31. december ${summary.year}  |  Antal transaktioner: ${summary.transactionCount}`,
    MARGIN_LEFT,
    y,
  );
  y += 12;

  // Key figure boxes
  const boxW = (CONTENT_WIDTH - 10) / 3;
  const boxH = 28;

  drawBox(
    doc,
    MARGIN_LEFT,
    y,
    boxW,
    boxH,
    'Boks 20 (Gevinst)',
    formatDKK(summary.totalGains),
    COLOR_GAIN,
  );

  drawBox(
    doc,
    MARGIN_LEFT + boxW + 5,
    y,
    boxW,
    boxH,
    'Boks 58 (Tab)',
    formatDKK(Math.abs(summary.totalLosses)),
    COLOR_LOSS,
  );

  drawBox(
    doc,
    MARGIN_LEFT + (boxW + 5) * 2,
    y,
    boxW,
    boxH,
    'Boks 346 (Finansielle kontrakter)',
    formatDKK(0),
    COLOR_BLUE,
  );

  y += boxH + 8;

  // Airdrop/staking income line
  if (summary.incomeFromAirdrops > 0) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_GRAY);
    doc.text(`Indkomst fra airdrops/staking: ${formatDKK(summary.incomeFromAirdrops)}`, MARGIN_LEFT, y);
    y += 7;
  }

  y += 5;

  // Per-asset summary table
  y = renderAssetSummaryTable(doc, y, summary, transactions);

  // Warnings
  if (summary.warnings.length > 0) {
    y = ensureSpace(doc, y, 20);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...COLOR_PRIMARY);
    doc.text('Advarsler', MARGIN_LEFT, y);
    y += 6;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    for (const w of summary.warnings.slice(0, 10)) {
      y = ensureSpace(doc, y, 5);
      const icon =
        w.severity === 'error' ? '!' : w.severity === 'warning' ? '?' : 'i';
      doc.setTextColor(...(w.severity === 'error' ? COLOR_LOSS : COLOR_GRAY));
      doc.text(`[${icon}] ${w.message}`, MARGIN_LEFT + 2, y);
      y += 4;
    }
  }
}

function renderAssetSummaryTable(
  doc: jsPDF,
  startY: number,
  summary: TaxYearSummary,
  transactions: Transaction[],
): number {
  let y = startY;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_PRIMARY);
  doc.text('Oversigt pr. aktiv', MARGIN_LEFT, y);
  y += 7;

  // Aggregate per asset
  const assetMap = new Map<
    string,
    { bought: number; sold: number; gainLoss: number }
  >();

  for (const tx of transactions) {
    if (tx.type === 'buy') {
      const entry = assetMap.get(tx.asset) ?? { bought: 0, sold: 0, gainLoss: 0 };
      entry.bought += tx.totalDKK;
      assetMap.set(tx.asset, entry);
    }
  }
  for (const d of summary.disposals) {
    const entry = assetMap.get(d.asset) ?? { bought: 0, sold: 0, gainLoss: 0 };
    entry.sold += d.proceedsDKK;
    entry.gainLoss += d.gainLossDKK;
    assetMap.set(d.asset, entry);
  }

  // Table header
  const cols = [
    { label: 'Aktiv', x: MARGIN_LEFT, w: 25 },
    { label: 'Samlet k\u00f8bt', x: MARGIN_LEFT + 25, w: 40 },
    { label: 'Samlet solgt', x: MARGIN_LEFT + 65, w: 40 },
    { label: 'Gevinst/Tab', x: MARGIN_LEFT + 105, w: 40 },
  ];

  // Header row
  doc.setFillColor(...COLOR_TABLE_HEADER);
  doc.rect(MARGIN_LEFT, y, CONTENT_WIDTH, 7, 'F');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_WHITE);
  for (const col of cols) {
    doc.text(col.label, col.x + 2, y + 5);
  }
  y += 7;

  // Data rows
  doc.setFont('helvetica', 'normal');
  let rowIndex = 0;
  for (const [asset, data] of Array.from(assetMap.entries())) {
    y = ensureSpace(doc, y, 7);

    if (rowIndex % 2 === 0) {
      doc.setFillColor(...COLOR_LIGHT_BG);
      doc.rect(MARGIN_LEFT, y, CONTENT_WIDTH, 6, 'F');
    }

    doc.setFontSize(8);
    doc.setTextColor(...COLOR_PRIMARY);
    doc.text(asset, cols[0]!.x + 2, y + 4);
    doc.setTextColor(...COLOR_GRAY);
    doc.text(formatDKK(data.bought), cols[1]!.x + 2, y + 4);
    doc.text(formatDKK(data.sold), cols[2]!.x + 2, y + 4);

    doc.setTextColor(...(data.gainLoss >= 0 ? COLOR_GAIN : COLOR_LOSS));
    doc.text(formatDKK(data.gainLoss), cols[3]!.x + 2, y + 4);

    y += 6;
    rowIndex++;
  }

  return y + 5;
}

// ---------------------------------------------------------------------------
// Page 2+: Disposal details (audit trail)
// ---------------------------------------------------------------------------

function renderDisposalPages(
  doc: jsPDF,
  disposals: DisposalResult[],
): void {
  doc.addPage();
  let y = MARGIN_TOP;

  // Section header
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_PRIMARY);
  doc.text('Detaljeret FIFO-afregning', MARGIN_LEFT, y);
  y += 10;

  // Table header
  const cols = [
    { label: 'Salgsdato', x: MARGIN_LEFT, w: 22 },
    { label: 'Aktiv', x: MARGIN_LEFT + 22, w: 14 },
    { label: 'M\u00e6ngde', x: MARGIN_LEFT + 36, w: 24 },
    { label: 'Salgspris', x: MARGIN_LEFT + 60, w: 30 },
    { label: 'Kostpris', x: MARGIN_LEFT + 90, w: 30 },
    { label: 'Gevinst/Tab', x: MARGIN_LEFT + 120, w: 30 },
  ];

  function drawTableHeader(): number {
    doc.setFillColor(...COLOR_TABLE_HEADER);
    doc.rect(MARGIN_LEFT, y, CONTENT_WIDTH, 7, 'F');
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...COLOR_WHITE);
    for (const col of cols) {
      doc.text(col.label, col.x + 1.5, y + 5);
    }
    return y + 7;
  }

  y = drawTableHeader();

  for (let i = 0; i < disposals.length; i++) {
    const d = disposals[i]!;
    const neededHeight = 7 + d.lotMatches.length * 4.5;

    if (y + neededHeight > PAGE_HEIGHT - MARGIN_BOTTOM) {
      doc.addPage();
      y = MARGIN_TOP;
      y = drawTableHeader();
    }

    // Zebra stripe
    if (i % 2 === 0) {
      doc.setFillColor(...COLOR_LIGHT_BG);
      doc.rect(MARGIN_LEFT, y, CONTENT_WIDTH, 6, 'F');
    }

    // Main disposal row
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...COLOR_PRIMARY);
    doc.text(formatDate(d.date), cols[0]!.x + 1.5, y + 4);
    doc.text(d.asset, cols[1]!.x + 1.5, y + 4);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_GRAY);
    doc.text(formatNumber(d.amountSold, 6), cols[2]!.x + 1.5, y + 4);
    doc.text(formatDKK(d.proceedsDKK), cols[3]!.x + 1.5, y + 4);
    doc.text(formatDKK(d.costBasisDKK), cols[4]!.x + 1.5, y + 4);

    doc.setTextColor(...(d.gainLossDKK >= 0 ? COLOR_GAIN : COLOR_LOSS));
    doc.setFont('helvetica', 'bold');
    doc.text(formatDKK(d.gainLossDKK), cols[5]!.x + 1.5, y + 4);

    y += 6;

    // Lot match sub-rows
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    for (const lot of d.lotMatches) {
      if (y + 4.5 > PAGE_HEIGHT - MARGIN_BOTTOM) {
        doc.addPage();
        y = MARGIN_TOP;
        y = drawTableHeader();
      }
      doc.setTextColor(...COLOR_GRAY);
      const lotText =
        `  Lot fra ${formatDate(lot.lotDate)}: ` +
        `${formatNumber(lot.amountUsed, 6)} \u00d7 ${formatDKK(lot.costPerUnit)} = ${formatDKK(lot.costBasisUsed)}`;
      doc.text(lotText, MARGIN_LEFT + 3, y + 3);
      y += 4.5;
    }

    // Thin separator line
    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_LEFT, y, MARGIN_LEFT + CONTENT_WIDTH, y);
    y += 1;
  }
}

// ---------------------------------------------------------------------------
// Last page: Methodology
// ---------------------------------------------------------------------------

function renderMethodologyPage(doc: jsPDF): void {
  doc.addPage();
  let y = MARGIN_TOP;

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_PRIMARY);
  doc.text('Beregningsmetode og noter', MARGIN_LEFT, y);
  y += 12;

  const notes = [
    'Beregningsmetode: FIFO (First-In, First-Out) i overensstemmelse med Skattestyrelsens retningslinjer.',
    'Alle bel\u00f8b er angivet i danske kroner (DKK).',
    'Overf\u00f8rsler mellem egne wallets er ikke medregnet som skattepligtige h\u00e6ndelser.',
    'Gebyr er medregnet i kostprisen ved k\u00f8b og fratrukket salgsprovenuet ved salg.',
    'Kryptovaluta beskattes efter lagerprincippet for n\u00e6ringsvirksomhed eller realisationsprincippet for privatpersoner. Denne rapport anvender realisationsprincippet med FIFO-metoden.',
    'Finansielle kontrakter (futures, perpetuals) beskattes efter lagerprincippet (Kursgevinstloven \u00a729). Urealiserede gevinster/tab opg\u00f8res ved \u00e5rsafslutning.',
    'Rapporten er genereret automatisk og b\u00f8r gennemg\u00e5s af en skatter\u00e5dgiver f\u00f8r indberetning.',
  ];

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_GRAY);

  for (const note of notes) {
    y = ensureSpace(doc, y, 12);
    // Bullet
    doc.setFillColor(...COLOR_ACCENT);
    doc.circle(MARGIN_LEFT + 2, y - 1.2, 1, 'F');
    // Text (wrap within content area)
    const lines = doc.splitTextToSize(note, CONTENT_WIDTH - 10);
    doc.text(lines as string[], MARGIN_LEFT + 7, y);
    y += (lines as string[]).length * 4.5 + 3;
  }

  // Disclaimer box
  y += 5;
  y = ensureSpace(doc, y, 25);
  doc.setFillColor(255, 250, 240);
  doc.setDrawColor(200, 150, 50);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_LEFT, y, CONTENT_WIDTH, 18, 2, 2, 'FD');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(150, 100, 0);
  doc.text('Ansvarsfraskrivelse', MARGIN_LEFT + 5, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  const disclaimer =
    'Denne rapport er udelukkende vejledende og udg\u00f8r ikke skatter\u00e5dgivning. ' +
    'Brugeren er selv ansvarlig for korrekt indberetning til Skattestyrelsen. ' +
    'DK CryptoSkat p\u00e5tager sig intet ansvar for eventuelle fejl eller mangler.';
  const disclaimerLines = doc.splitTextToSize(disclaimer, CONTENT_WIDTH - 12);
  doc.text(disclaimerLines as string[], MARGIN_LEFT + 5, y + 11);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate and trigger download of a Danish crypto tax PDF report.
 *
 * @param summary       The computed TaxYearSummary from the FIFO engine
 * @param transactions  All transactions for the year (used for per-asset aggregation)
 */
export function generateTaxReport(
  summary: TaxYearSummary,
  transactions: Transaction[],
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // Page 1: Summary
  renderSummaryPage(doc, summary, transactions);

  // Page 2+: Disposal details
  if (summary.disposals.length > 0) {
    renderDisposalPages(doc, summary.disposals);
  }

  // Last page: Methodology
  renderMethodologyPage(doc);

  // Add page footers to all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    addPageFooter(doc, i, totalPages);
  }

  // Trigger download
  doc.save(`kryptoskat-rapport-${summary.year}.pdf`);
}
