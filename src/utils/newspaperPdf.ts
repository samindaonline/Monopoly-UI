import { jsPDF } from 'jspdf';
import type { AppLanguage } from '../i18n/core';
import { applyCustomDevLabels, formatMoney, getDevelopmentLabels } from './format';
import { formatGrowthRate, getGdpRegimeLabel } from './gdpCalculator';
import type { NewspaperArticle, NewspaperEdition } from './newspaperEngine';

const SINHALA_CHAR_RE = /[\u0D80-\u0DFF]/;

function editionContainsSinhala(edition: NewspaperEdition): boolean {
  if (
    SINHALA_CHAR_RE.test(edition.newspaperName || '') ||
    SINHALA_CHAR_RE.test(edition.roomName || '') ||
    SINHALA_CHAR_RE.test(edition.bankerName || '') ||
    SINHALA_CHAR_RE.test(edition.devLabels?.unitSingular || '') ||
    SINHALA_CHAR_RE.test(edition.devLabels?.unitPlural || '') ||
    SINHALA_CHAR_RE.test(edition.devLabels?.majorSingular || '') ||
    SINHALA_CHAR_RE.test(edition.devLabels?.majorPlural || '')
  ) {
    return true;
  }
  for (const w of edition.wealthRankings) {
    if (SINHALA_CHAR_RE.test(w.playerName)) return true;
  }
  for (const a of edition.topAssets) {
    if (SINHALA_CHAR_RE.test(a.propertyName) || SINHALA_CHAR_RE.test(a.ownerName)) return true;
  }
  for (const art of edition.allArticles) {
    if (
      SINHALA_CHAR_RE.test(art.headline) ||
      SINHALA_CHAR_RE.test(art.deck || '') ||
      SINHALA_CHAR_RE.test(art.body) ||
      SINHALA_CHAR_RE.test(art.commentary || '')
    ) {
      return true;
    }
  }
  return false;
}

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, ' - ')
    .replace(/\u2013/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\xFF]/g, '');
}

function truncateTextToWidth(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = sanitizePdfText(text);
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  const ellipsis = '...';
  let trimmed = clean;
  while (trimmed.length > 0 && doc.getTextWidth(trimmed + ellipsis) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.trimEnd() + ellipsis;
}

function formatEditorialDate(ts: number, lang: AppLanguage = 'en'): string {
  return new Date(ts).toLocaleDateString(lang === 'si' ? 'si-LK' : undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatShortTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function paintNewsprintPage(doc: jsPDF, pageWidth: number, pageHeight: number) {
  doc.setFillColor(251, 249, 245); // #FBF9F5 warm archival newsprint
  doc.rect(0, 0, pageWidth, pageHeight, 'F');
}

function drawHorizontalRule(
  doc: jsPDF,
  x1: number,
  x2: number,
  y: number,
  weight = 0.6,
  rgb: [number, number, number] = [214, 206, 190]
) {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  doc.setLineWidth(weight);
  doc.line(x1, y, x2, y);
}

function drawVerticalRule(
  doc: jsPDF,
  x: number,
  y1: number,
  y2: number,
  weight = 0.6,
  rgb: [number, number, number] = [214, 206, 190]
) {
  if (y2 <= y1) return;
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  doc.setLineWidth(weight);
  doc.line(x, y1, x, y2);
}

function renderWrappedText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const lines = doc.splitTextToSize(sanitizePdfText(text), maxWidth) as string[];
  for (const line of lines) {
    doc.text(line, x, y);
    y += lineHeight;
  }
  return y;
}

function measureArticleHeight(
  doc: jsPDF,
  article: NewspaperArticle,
  colWidth: number
): number {
  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  const headlineLines = doc.splitTextToSize(
    sanitizePdfText(article.headline),
    colWidth
  ) as string[];

  doc.setFont('times', 'italic');
  doc.setFontSize(8.8);
  const deckLines = article.deck
    ? (doc.splitTextToSize(sanitizePdfText(article.deck), colWidth) as string[])
    : [];

  doc.setFont('times', 'normal');
  doc.setFontSize(9.2);
  const bodyLines = doc.splitTextToSize(
    sanitizePdfText(article.body),
    colWidth
  ) as string[];

  doc.setFont('times', 'italic');
  doc.setFontSize(8.2);
  const commentaryLines = article.commentary
    ? (doc.splitTextToSize(sanitizePdfText(article.commentary), colWidth - 10) as string[])
    : [];

  const valueHeight = article.amount ? 11 : 0;
  return (
    12 + // kicker line
    headlineLines.length * 13.5 +
    (deckLines.length > 0 ? deckLines.length * 11 + 2 : 0) +
    11 + // byline
    valueHeight +
    bodyLines.length * 11.8 +
    (commentaryLines.length > 0 ? commentaryLines.length * 10.2 + 9 : 0) +
    18 // bottom divider padding
  );
}

function renderArticleInColumn(
  doc: jsPDF,
  article: NewspaperArticle,
  x: number,
  y: number,
  colWidth: number,
  currency: string,
  kickerRgb: [number, number, number]
): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(kickerRgb[0], kickerRgb[1], kickerRgb[2]);
  doc.text(
    sanitizePdfText(`${article.kicker.toUpperCase()} · ${formatShortTime(article.createdAt)}`),
    x,
    y
  );
  y += 12;

  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(28, 25, 23);
  y = renderWrappedText(doc, article.headline, x, y, colWidth, 13.5);

  if (article.deck) {
    doc.setFont('times', 'italic');
    doc.setFontSize(8.8);
    doc.setTextColor(87, 83, 78);
    y = renderWrappedText(doc, article.deck, x, y + 1, colWidth, 11);
  }

  y += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(120, 113, 108);
  const bylineText = article.amount
    ? `${article.byline} · ${formatMoney(article.amount, currency)}`
    : article.byline;
  doc.text(truncateTextToWidth(doc, bylineText, colWidth), x, y);
  y += 12;

  doc.setFont('times', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(41, 37, 36);
  y = renderWrappedText(doc, article.body, x, y, colWidth, 11.8);

  if (article.commentary) {
    const startNoteY = y + 1;
    doc.setFont('times', 'italic');
    doc.setFontSize(8.2);
    doc.setTextColor(87, 83, 78);
    y = renderWrappedText(doc, article.commentary, x + 8, y + 5, colWidth - 10, 10.2);
    drawVerticalRule(doc, x + 2, startNoteY, y - 4, 1.4, kickerRgb);
    y += 2;
  }

  y += 6;
  drawHorizontalRule(doc, x, x + colWidth, y, 0.5, [214, 206, 190]);
  return y + 12;
}

interface DeskSectionSpec {
  roman: string;
  title: string;
  subtitle: string;
  accentRgb: [number, number, number];
  articles: NewspaperArticle[];
  emptyHeadline: string;
  emptyBody: string;
}

async function ensureSinhalaFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await document.fonts.ready;
    await Promise.allSettled([
      document.fonts.load('400 22px "Noto Sans Sinhala"'),
      document.fonts.load('600 22px "Noto Sans Sinhala"'),
      document.fonts.load('700 32px "Noto Sans Sinhala"'),
      document.fonts.load('800 48px "Noto Sans Sinhala"'),
    ]);
  } catch {
    // Proceed cleanly if font API partially resolves
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = (text || '').replace(/\r/g, '');
  if (!clean.trim()) return [];
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = '';
        }
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          // Break exceptionally long unbroken tokens safely
          let slice = '';
          for (const ch of Array.from(word)) {
            if (ctx.measureText(slice + ch).width > maxWidth && slice) {
              lines.push(slice);
              slice = ch;
            } else {
              slice += ch;
            }
          }
          current = slice;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const raw = text || '';
  if (ctx.measureText(raw).width <= maxWidth) return raw;
  const chars = Array.from(raw);
  while (chars.length > 0 && ctx.measureText(chars.join('') + '…').width > maxWidth) {
    chars.pop();
  }
  return chars.join('').trimEnd() + '…';
}

async function exportNewspaperCanvasPdf(
  edition: NewspaperEdition,
  lang: AppLanguage
): Promise<string> {
  await ensureSinhalaFontsReady();

  const isSi = lang === 'si';
  const FONT = isSi
    ? '"Noto Sans Sinhala", "Nirmala UI", sans-serif'
    : '"Source Serif 4", "Noto Sans Sinhala", Georgia, serif';
  const UI_FONT = isSi
    ? '"Noto Sans Sinhala", "Nirmala UI", sans-serif'
    : '"Plus Jakarta Sans", "Noto Sans Sinhala", sans-serif';

  // A4 @ ~150 DPI (matches 595.28 x 841.89 pt ratio cleanly)
  const W = 1240;
  const H = 1754;
  const M = 68;
  const CW = W - M * 2;
  const TOP_CONT_Y = 68;
  const BOTTOM_LIMIT = H - 82;
  const COL_GAP = 36;

  const pages: HTMLCanvasElement[] = [];

  const createPageCanvas = (): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#FBF9F5';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    pages.push(canvas);
    return { canvas, ctx };
  };

  const hRule = (
    ctx: CanvasRenderingContext2D,
    x1: number,
    x2: number,
    y: number,
    width = 1.2,
    color = '#D6CEBE'
  ) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  };

  const vRule = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y1: number,
    y2: number,
    width = 1.2,
    color = '#D6CEBE'
  ) => {
    if (y2 <= y1) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();
    ctx.restore();
  };

  const drawWrapped = (
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number
  ): number => {
    const lines = wrapCanvasText(ctx, text, maxWidth);
    for (const line of lines) {
      ctx.fillText(line, x, y);
      y += lineHeight;
    }
    return y;
  };

  const measureCanvasArticle = (
    ctx: CanvasRenderingContext2D,
    article: NewspaperArticle,
    colWidth: number
  ): number => {
    ctx.font = `700 22px ${FONT}`;
    const hLines = wrapCanvasText(ctx, article.headline, colWidth);
    ctx.font = `400 17px ${FONT}`;
    const dLines = article.deck ? wrapCanvasText(ctx, article.deck, colWidth) : [];
    ctx.font = `400 18px ${FONT}`;
    const bLines = wrapCanvasText(ctx, article.body, colWidth);
    ctx.font = `400 16px ${FONT}`;
    const cLines = article.commentary ? wrapCanvasText(ctx, article.commentary, colWidth - 20) : [];
    return (
      24 +
      hLines.length * 30 +
      (dLines.length > 0 ? dLines.length * 24 + 4 : 0) +
      24 +
      bLines.length * 26 +
      (cLines.length > 0 ? cLines.length * 22 + 16 : 0) +
      36
    );
  };

  const renderCanvasArticle = (
    ctx: CanvasRenderingContext2D,
    article: NewspaperArticle,
    x: number,
    y: number,
    colWidth: number,
    accentHex: string
  ): number => {
    ctx.font = `700 14px ${UI_FONT}`;
    ctx.fillStyle = accentHex;
    ctx.fillText(
      truncateCanvasText(ctx, `${article.kicker} · ${formatShortTime(article.createdAt)}`, colWidth),
      x,
      y
    );
    y += 26;

    ctx.font = `700 22px ${FONT}`;
    ctx.fillStyle = '#1C1917';
    y = drawWrapped(ctx, article.headline, x, y, colWidth, 30);

    if (article.deck) {
      ctx.font = `400 17px ${FONT}`;
      ctx.fillStyle = '#57534E';
      y = drawWrapped(ctx, article.deck, x, y + 2, colWidth, 24);
    }

    y += 4;
    ctx.font = `600 14px ${UI_FONT}`;
    ctx.fillStyle = '#78716C';
    const byline = article.amount
      ? `${article.byline} · ${formatMoney(article.amount, edition.currency)}`
      : article.byline;
    ctx.fillText(truncateCanvasText(ctx, byline, colWidth), x, y);
    y += 25;

    ctx.font = `400 18px ${FONT}`;
    ctx.fillStyle = '#292524';
    y = drawWrapped(ctx, article.body, x, y, colWidth, 26);

    if (article.commentary) {
      const startNoteY = y + 2;
      ctx.font = `400 16px ${FONT}`;
      ctx.fillStyle = '#57534E';
      y = drawWrapped(ctx, article.commentary, x + 16, y + 10, colWidth - 20, 22);
      vRule(ctx, x + 4, startNoteY, y - 8, 2.8, accentHex);
      y += 4;
    }

    y += 12;
    hRule(ctx, x, x + colWidth, y, 1, '#D6CEBE');
    return y + 24;
  };

  // =========================================================================
  // PAGE 1 — FRONT PAGE
  // =========================================================================
  const p1 = createPageCanvas().ctx;
  let y = 68;

  p1.font = `700 15px ${UI_FONT}`;
  p1.fillStyle = '#57534E';
  const topLeft = isSi
    ? `කාමරය ${edition.roomCode} · ${edition.roomName}`
    : `ROOM ${edition.roomCode} · ${edition.roomName.toUpperCase()}`;
  const topRight = isSi
    ? `කලාපය #${edition.editionNumber} · බැංකුකරු: ${edition.bankerName}`
    : `EDITION NO. ${edition.editionNumber} · BANKER: ${edition.bankerName.toUpperCase()}`;

  p1.fillText(truncateCanvasText(p1, topLeft, CW * 0.48), M, y);
  p1.textAlign = 'right';
  p1.fillText(truncateCanvasText(p1, topRight, CW * 0.48), W - M, y);
  p1.textAlign = 'left';

  y += 18;
  hRule(p1, M, W - M, y, 2.8, '#1C1917');

  // Masthead
  y += 64;
  p1.font = `800 56px ${FONT}`;
  p1.fillStyle = '#1C1917';
  p1.textAlign = 'center';
  p1.fillText(
    truncateCanvasText(p1, edition.newspaperName || (isSi ? 'මොනෝ ක්‍රොනිකල්' : 'The Mono Chronicle'), CW),
    W / 2,
    y
  );

  y += 28;
  p1.font = `400 18px ${FONT}`;
  p1.fillStyle = '#57534E';
  p1.fillText(
    isSi
      ? 'මුල් පිටුව · දේපළ වෙළඳපොළ · භාණ්ඩාගාරය · සිරගෙදර හා නගර'
      : 'Front Page · Real Estate · Treasury & Transfers · Jail & Civic',
    W / 2,
    y
  );
  p1.textAlign = 'left';

  // Dateline
  y += 20;
  hRule(p1, M, W - M, y, 1.4, '#1C1917');
  y += 25;
  p1.font = `400 16px ${UI_FONT}`;
  p1.fillStyle = '#44403C';
  p1.fillText(formatEditorialDate(edition.publishedAt, lang), M, y);
  p1.textAlign = 'right';
  const reserveLabel = isSi
    ? `බැංකු සංචිතය: ${edition.unlimitedBank ? 'සීමා රහිතයි' : formatMoney(edition.bankBalance, edition.currency)}`
    : `Bank Reserve: ${edition.unlimitedBank ? 'Unlimited' : formatMoney(edition.bankBalance, edition.currency)}`;
  p1.fillText(reserveLabel, W - M, y);
  p1.textAlign = 'left';
  y += 12;
  hRule(p1, M, W - M, y, 2.4, '#1C1917');
  y += 4;
  hRule(p1, M, W - M, y, 1.0, '#1C1917');

  // Market Pulse Strip
  y += 24;
  const pulse = edition.marketPulse;
  const devLabels = edition.devLabels ?? getDevelopmentLabels(null);
  const unitPulseLabel = devLabels.hasCustomUnit ? devLabels.unitPlural : 'නිවාස';
  const majorPulseLabel = devLabels.hasCustomMajor ? devLabels.majorPlural : 'හෝටල්';
  const unitStockEn = devLabels.hasCustomUnit ? `${pulse.remainingHouses} ${devLabels.unitPlural}` : `${pulse.remainingHouses}H`;
  const majorStockEn = devLabels.hasCustomMajor ? `${pulse.remainingHotels} ${devLabels.majorPlural}` : `${pulse.remainingHotels} HTL`;
  const pulseCells = isSi
    ? [
        { label: 'මුළු ශුද්ධ වත්කම', value: formatMoney(pulse.totalMarketNetWorth, edition.currency) },
        {
          label: `සාමාන්‍ය GDP (${getGdpRegimeLabel(pulse.gdpRegime, lang)})`,
          value: `${formatMoney(pulse.averageGdp, edition.currency)}${
            (pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent) !== null
              ? ` (${formatGrowthRate(pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent)})`
              : ''
          }`,
        },
        { label: 'සංසරණ මුදල්', value: formatMoney(pulse.totalCashInFlow, edition.currency) },
        { label: 'සක්‍රිය ණය', value: formatMoney(pulse.totalActiveDebt, edition.currency) },
        {
          label: 'ඔප්පු',
          value: `${pulse.ownedDeedsCount}/${pulse.totalDeedsCount} (උකස් ${pulse.mortgagedDeedsCount})`,
        },
        { label: 'බැංකු තොගය', value: `${unitPulseLabel} ${pulse.remainingHouses} / ${majorPulseLabel} ${pulse.remainingHotels}` },
      ]
    : [
        { label: 'TOTAL NET WORTH', value: formatMoney(pulse.totalMarketNetWorth, edition.currency) },
        {
          label: `AVG GDP (${getGdpRegimeLabel(pulse.gdpRegime, lang).toUpperCase()})`,
          value: `${formatMoney(pulse.averageGdp, edition.currency)}${
            (pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent) !== null
              ? ` (${formatGrowthRate(pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent)})`
              : ''
          }`,
        },
        { label: 'CASH IN FLOW', value: formatMoney(pulse.totalCashInFlow, edition.currency) },
        { label: 'ACTIVE DEBT', value: formatMoney(pulse.totalActiveDebt, edition.currency) },
        {
          label: 'TITLE DEEDS',
          value: `${pulse.ownedDeedsCount}/${pulse.totalDeedsCount} (${pulse.mortgagedDeedsCount} MORT)`,
        },
        { label: 'BANK STOCK', value: `${unitStockEn} / ${majorStockEn}` },
      ];

  const cellWidth = CW / pulseCells.length;
  pulseCells.forEach((cell, idx) => {
    const cx = M + idx * cellWidth;
    p1.font = `700 11.5px ${UI_FONT}`;
    p1.fillStyle = '#78716C';
    p1.fillText(truncateCanvasText(p1, cell.label, cellWidth - 10), cx, y);
    p1.font = `700 15px ${UI_FONT}`;
    p1.fillStyle = '#1C1917';
    p1.fillText(truncateCanvasText(p1, cell.value, cellWidth - 10), cx, y + 21);
  });

  y += 34;
  hRule(p1, M, W - M, y, 1.4, '#D6CEBE');
  y += 32;

  const gridTopY = y;
  const leftColW = CW * 0.58;
  const rightColX = M + leftColW + COL_GAP;
  const rightColW = CW - leftColW - COL_GAP;
  const frontDividerX = M + leftColW + COL_GAP / 2;

  let leftY = gridTopY;
  const lead = edition.leadStory;

  p1.font = `700 15px ${UI_FONT}`;
  p1.fillStyle = '#9A3412';
  p1.fillText(truncateCanvasText(p1, lead.kicker, leftColW), M, leftY);
  leftY += 30;

  p1.font = `700 34px ${FONT}`;
  p1.fillStyle = '#1C1917';
  leftY = drawWrapped(p1, lead.headline, M, leftY, leftColW, 44);

  if (lead.deck) {
    leftY += 4;
    p1.font = `400 19px ${FONT}`;
    p1.fillStyle = '#44403C';
    leftY = drawWrapped(p1, lead.deck, M, leftY, leftColW, 27);
  }

  leftY += 6;
  p1.font = `600 14.5px ${UI_FONT}`;
  p1.fillStyle = '#78716C';
  const leadMeta = lead.amount
    ? isSi
      ? `වාර්තාව: ${lead.byline} · ${formatShortTime(lead.createdAt)} · වටිනාකම ${formatMoney(lead.amount, edition.currency)}`
      : `By ${lead.byline} · ${formatShortTime(lead.createdAt)} · Value ${formatMoney(lead.amount, edition.currency)}`
    : isSi
      ? `වාර්තාව: ${lead.byline} · ${formatShortTime(lead.createdAt)}`
      : `By ${lead.byline} · ${formatShortTime(lead.createdAt)}`;
  p1.fillText(truncateCanvasText(p1, leadMeta, leftColW), M, leftY);
  leftY += 28;

  p1.font = `400 19px ${FONT}`;
  p1.fillStyle = '#1C1917';
  leftY = drawWrapped(p1, lead.body, M, leftY, leftColW, 28);

  if (lead.commentary) {
    const noteStart = leftY + 4;
    p1.font = `400 17px ${FONT}`;
    p1.fillStyle = '#57534E';
    leftY = drawWrapped(p1, lead.commentary, M + 18, leftY + 12, leftColW - 22, 24);
    vRule(p1, M + 4, noteStart, leftY - 8, 3, '#9A3412');
    leftY += 4;
  }

  leftY += 16;
  hRule(p1, M, M + leftColW, leftY, 1.6, '#1C1917');
  leftY += 28;

  for (const story of edition.featureStories.slice(0, 2)) {
    const needed = measureCanvasArticle(p1, story, leftColW);
    if (leftY + needed > BOTTOM_LIMIT) break;
    leftY = renderCanvasArticle(p1, story, M, leftY, leftColW, '#14532D');
  }

  // Right column: Rankings, Top Cities, Complete Edition Index
  let rightY = gridTopY;
  p1.font = `700 17px ${UI_FONT}`;
  p1.fillStyle = '#1C1917';
  p1.fillText(
    isSi ? 'වෙළඳපොළ ධන ශ්‍රේණිගත කිරීම' : 'MARKET WEALTH RANKINGS',
    rightColX,
    rightY
  );
  rightY += 12;
  hRule(p1, rightColX, rightColX + rightColW, rightY, 2, '#1C1917');
  rightY += 18;
  p1.font = `400 13px ${FONT}`;
  p1.fillStyle = '#78716C';
  p1.fillText(
    truncateCanvasText(
      p1,
      isSi
        ? 'මුළු ධනය = මුදල් + දේපළ වටිනාකම + ගොඩනැගිලි - ණය'
        : 'Total Wealth = Cash + Property Equity + Building Value - Active Debt',
      rightColW
    ),
    rightColX,
    rightY
  );
  rightY += 20;

  if (edition.wealthRankings.length === 0) {
    p1.font = `400 17px ${FONT}`;
    p1.fillStyle = '#57534E';
    p1.fillText(
      isSi ? 'තවමත් සක්‍රිය ක්‍රීඩකයින් නොමැත.' : 'No active players seated yet.',
      rightColX,
      rightY
    );
    rightY += 32;
  } else {
    p1.font = `700 13px ${UI_FONT}`;
    p1.fillStyle = '#78716C';
    p1.fillText(isSi ? '#  ක්‍රීඩකයා' : '#  PLAYER', rightColX, rightY);
    p1.textAlign = 'right';
    p1.fillText(isSi ? 'ඔප්පු' : 'DEEDS', rightColX + rightColW * 0.56, rightY);
    p1.fillText(isSi ? 'මුළු ධනය' : 'TOTAL WEALTH', rightColX + rightColW, rightY);
    p1.textAlign = 'left';
    rightY += 10;
    hRule(p1, rightColX, rightColX + rightColW, rightY, 1, '#D6CEBE');
    rightY += 22;

    for (const row of edition.wealthRankings.slice(0, 7)) {
      if (rightY + 54 > BOTTOM_LIMIT) break;
      p1.font = `700 17px ${FONT}`;
      p1.fillStyle = '#1C1917';
      const pLabel = `${row.rank}. ${row.playerName}${row.isBankrupt ? (isSi ? ' (බංකොලොත්)' : ' (BK)') : ''}`;
      p1.fillText(truncateCanvasText(p1, pLabel, rightColW * 0.48), rightColX, rightY);

      p1.font = `600 15px ${UI_FONT}`;
      p1.fillStyle = '#44403C';
      p1.textAlign = 'right';
      p1.fillText(String(row.deedsCount), rightColX + rightColW * 0.56, rightY);

      p1.font = `700 16px ${UI_FONT}`;
      p1.fillStyle = row.netWorth >= 0 ? '#14532D' : '#9A3412';
      p1.fillText(
        truncateCanvasText(p1, formatMoney(row.netWorth, edition.currency), rightColW * 0.39),
        rightColX + rightColW,
        rightY
      );
      p1.textAlign = 'left';

      rightY += 19;
      p1.font = `400 13px ${UI_FONT}`;
      p1.fillStyle = '#78716C';
      const subParts: string[] = [];
      if (row.propertyEquity > 0) subParts.push(`${isSi ? 'දේපළ' : 'Eq'} ${formatMoney(row.propertyEquity, edition.currency)}`);
      if (row.buildingValue > 0) subParts.push(`${isSi ? 'ගොඩනැගිලි' : 'Bldg'} ${formatMoney(row.buildingValue, edition.currency)}`);
      if (row.hotelsCount > 0) {
        const lbl = isSi
          ? (devLabels.hasCustomMajor ? (row.hotelsCount === 1 ? devLabels.majorSingular : devLabels.majorPlural) : 'හෝටල්')
          : (devLabels.hasCustomMajor ? (row.hotelsCount === 1 ? devLabels.majorSingular : devLabels.majorPlural) : 'HTL');
        subParts.push(`${row.hotelsCount} ${lbl}`);
      }
      if (row.housesCount > 0) {
        const lbl = isSi
          ? (devLabels.hasCustomUnit ? (row.housesCount === 1 ? devLabels.unitSingular : devLabels.unitPlural) : 'නිවාස')
          : (devLabels.hasCustomUnit ? (row.housesCount === 1 ? devLabels.unitSingular : devLabels.unitPlural) : 'HSE');
        subParts.push(`${row.housesCount} ${lbl}`);
      }
      if (row.activeDebt > 0) subParts.push(`${isSi ? 'ණය' : 'Debt'} ${formatMoney(row.activeDebt, edition.currency)}`);
      if (subParts.length === 0) subParts.push(isSi ? 'දේපළ හිමිකම් නැත' : 'No property holdings');
      p1.fillText(truncateCanvasText(p1, subParts.join(' · '), rightColW - 14), rightColX + 14, rightY);

      rightY += 12;
      hRule(p1, rightColX, rightColX + rightColW, rightY, 0.8, '#EBE6DF');
      rightY += 19;
    }
  }

  if (rightY + 110 < BOTTOM_LIMIT) {
    rightY += 14;
    p1.font = `700 17px ${UI_FONT}`;
    p1.fillStyle = '#1C1917';
    p1.fillText(
      isSi ? 'ප්‍රමුඛ දියුණු නගර සහ ඔප්පු' : 'TOP DEVELOPED CITIES & DEEDS',
      rightColX,
      rightY
    );
    rightY += 12;
    hRule(p1, rightColX, rightColX + rightColW, rightY, 2, '#1C1917');
    rightY += 22;

    if (edition.topAssets.length === 0) {
      p1.font = `400 17px ${FONT}`;
      p1.fillStyle = '#57534E';
      rightY = drawWrapped(
        p1,
        isSi
          ? 'සියලුම ඔප්පු 28 තවමත් මධ්‍යම බැංකු සුරක්ෂිතාගාරයේ පවතී.'
          : 'All 28 title deeds remain available in the Central Bank stack.',
        rightColX,
        rightY,
        rightColW,
        24
      );
      rightY += 8;
    } else {
      p1.font = `700 13px ${UI_FONT}`;
      p1.fillStyle = '#78716C';
      p1.fillText(isSi ? 'දේපළ / හිමිකරු' : 'PROPERTY / OWNER', rightColX, rightY);
      p1.textAlign = 'right';
      p1.fillText(isSi ? 'සක්‍රිය කුලිය' : 'ACTIVE RENT', rightColX + rightColW, rightY);
      p1.textAlign = 'left';
      rightY += 10;
      hRule(p1, rightColX, rightColX + rightColW, rightY, 1, '#D6CEBE');
      rightY += 22;

      for (const asset of edition.topAssets.slice(0, 6)) {
        if (rightY + 52 > BOTTOM_LIMIT) break;
        p1.font = `700 16.5px ${FONT}`;
        p1.fillStyle = '#1C1917';
        p1.fillText(truncateCanvasText(p1, asset.propertyName, rightColW * 0.65), rightColX, rightY);

        p1.font = `700 15.5px ${UI_FONT}`;
        p1.fillStyle = asset.ownershipStatus === 'mortgaged' ? '#9A3412' : '#1C1917';
        p1.textAlign = 'right';
        const rentDisplay =
          asset.ownershipStatus === 'mortgaged'
            ? isSi ? 'උකස්' : 'MORT'
            : asset.colorGroup === 'utility' || asset.groupLabel === 'Utility'
              ? isSi ? `දාදු × ${asset.activeRent}` : `${asset.activeRent}x Roll`
              : formatMoney(asset.activeRent, edition.currency);
        p1.fillText(truncateCanvasText(p1, rentDisplay, rightColW * 0.31), rightColX + rightColW, rightY);
        p1.textAlign = 'left';

        rightY += 19;
        p1.font = `400 13px ${UI_FONT}`;
        p1.fillStyle = '#78716C';
        const buildText =
          asset.ownershipStatus === 'mortgaged'
            ? isSi ? 'උකස්' : 'Mortgaged'
            : asset.hasHotel
              ? isSi ? (devLabels.hasCustomMajor ? devLabels.majorSingular : 'හෝටලය') : devLabels.majorSingular
              : asset.houses > 0
                ? isSi
                  ? `${devLabels.hasCustomUnit ? (asset.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural) : 'නිවාස'} ${asset.houses}`
                  : `${asset.houses} ${asset.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural}`
                : asset.ownsFullGroup
                  ? isSi ? 'සම්පූර්ණ කට්ටලය 2×' : 'Full Set 2x'
                  : asset.groupLabel.replace(' Group', '');
        p1.fillText(truncateCanvasText(p1, `${asset.ownerName} · ${buildText}`, rightColW), rightColX, rightY);

        rightY += 12;
        hRule(p1, rightColX, rightColX + rightColW, rightY, 0.8, '#EBE6DF');
        rightY += 19;
      }
    }
  }

  if (rightY + 156 <= BOTTOM_LIMIT) {
    rightY += 12;
    p1.save();
    p1.fillStyle = '#F7F4EE';
    p1.strokeStyle = '#D6CEBE';
    p1.lineWidth = 1.4;
    p1.fillRect(rightColX, rightY, rightColW, 146);
    p1.strokeRect(rightColX, rightY, rightColW, 146);
    p1.restore();

    p1.font = `700 14px ${UI_FONT}`;
    p1.fillStyle = '#57534E';
    p1.fillText(
      isSi ? 'සම්පූර්ණ කලාප පටුන' : 'COMPLETE EDITION INDEX',
      rightColX + 16,
      rightY + 26
    );

    p1.font = `400 15.5px ${FONT}`;
    p1.fillStyle = '#292524';
    const indexLines = isSi
      ? [
          'I කොටස   මුල් පිටුව සහ ධන වගු',
          'II කොටස  දේපළ සහ වෙන්දේසි වාර්තා',
          'III කොටස මධ්‍යම බැංකු භාණ්ඩාගාරය',
          'IV කොටස  සිරගෙදර හා නගර පුවත්',
        ]
      : [
          'Sec. I    Front Page & Wealth Tables',
          'Sec. II   Real Estate & Auction Results',
          'Sec. III  Central Bank Treasury & Transfers',
          'Sec. IV   Jail & Civic Court Dispatch',
        ];
    indexLines.forEach((line, idx) => {
      p1.fillText(truncateCanvasText(p1, line, rightColW - 32), rightColX + 16, rightY + 54 + idx * 23);
    });
    rightY += 154;
  }

  vRule(p1, frontDividerX, gridTopY, Math.min(BOTTOM_LIMIT, Math.max(leftY, rightY)), 1.2, '#D6CEBE');

  // =========================================================================
  // PAGES 2+ — DESK SECTIONS
  // =========================================================================
  const realEstateArticles = edition.allArticles.filter((a) => a.beat === 'real_estate');
  const treasuryArticles = edition.allArticles.filter((a) => a.beat === 'transfers_treasury');
  const civicJailArticles = edition.allArticles.filter((a) => a.beat === 'civic_jail');

  const deskSections: DeskSectionSpec[] = isSi
    ? [
        {
          roman: 'II කොටස',
          title: 'දේපළ වෙළඳපොළ සහ සංවර්ධන අංශය',
          subtitle: `ඔප්පු ගනුදෙනු, වෙන්දේසි ප්‍රතිඵල, ${unitPulseLabel} සහ ${majorPulseLabel} ඉදිකිරීම්, උකස් සහ ඒකාධිකාර නිරීක්ෂණ.`,
          accentRgb: [20, 83, 45],
          articles: realEstateArticles,
          emptyHeadline: 'ඔප්පු ලේඛනය පළමු ගනුදෙනුව අපේක්ෂාවෙන්',
          emptyBody: 'දේපළ ඔප්පු 28ම තවමත් බැංකු සුරක්ෂිතාගාරයේ පවතී. දේපළ මිලදී ගැනීම්, වෙන්දේසි, උකස් සහ ඉදිකිරීම් මෙහි ස්වයංක්‍රීයව වාර්තා වේ.',
        },
        {
          roman: 'III කොටස',
          title: 'මධ්‍යම බැංකු භාණ්ඩාගාරය සහ ගනුදෙනු',
          subtitle: 'විශාල මුදල් හුවමාරු, Pass GO සන්ධිස්ථාන, GDP දත්ත සහ භාණ්ඩාගාර යාවත්කාලීන.',
          accentRgb: [154, 52, 18],
          articles: treasuryArticles,
          emptyHeadline: 'මුද්‍රණ මොහොතේ භාණ්ඩාගාර ලේඛනය නිහඬයි',
          emptyBody: `ආරම්භක භාණ්ඩාගාර සංචිතය ${edition.unlimitedBank ? 'සීමා රහිතයි' : formatMoney(edition.bankBalance, edition.currency)} වන අතර ක්‍රීඩක ගිණුම්වල ${formatMoney(pulse.totalCashInFlow, edition.currency)} සංසරණය වේ.`,
        },
        {
          roman: 'IV කොටස',
          title: 'සිරගෙදර සහ නගර අධිකරණ පුවත්',
          subtitle: 'රඳවා තැබීම්, ඇප ගෙවීම්, සම දාදු වලින් නිදහස් වීම් සහ නිදහස් කාඩ්පත් හුවමාරු.',
          accentRgb: [120, 53, 15],
          articles: civicJailArticles,
          emptyHeadline: 'මෙම කලාපයේ සිරගෙදර වාර්තා නොමැත',
          emptyBody: 'සියලුම ක්‍රීඩකයින් නිදහසේ පුවරුවේ ගමන් කරයි. සිරගෙදර යෑම් සහ ඇප ගෙවීම් මෙහි වාර්තා වේ.',
        },
      ]
    : [
        {
          roman: 'SECTION II',
          title: 'REAL ESTATE & DEVELOPMENT DESK',
          subtitle: applyCustomDevLabels(
            'Title deed closings, final auction results, residential builds, hotels, mortgages, and monopoly watches.',
            devLabels
          ),
          accentRgb: [20, 83, 45],
          articles: realEstateArticles,
          emptyHeadline: 'Deed Registry Awaits First Closing',
          emptyBody: applyCustomDevLabels(
            'All 28 title deeds currently remain untouched in the Bank vault. Property purchases, final auction results, transfers, mortgages, and hotel completions will file under this desk automatically.',
            devLabels
          ),
        },
        {
          roman: 'SECTION III',
          title: 'CENTRAL BANK TREASURY & TRANSFERS',
          subtitle: 'Record game-high transfers, 10,000 Pass GO & remit milestones, GDP bulletins, and Central Bank treasury updates.',
          accentRgb: [154, 52, 18],
          articles: treasuryArticles,
          emptyHeadline: 'Treasury Ledger Quiet at Press Time',
          emptyBody: `Opening treasury holds ${edition.unlimitedBank ? 'unlimited liquidity' : formatMoney(edition.bankBalance, edition.currency)} alongside ${formatMoney(pulse.totalCashInFlow, edition.currency)} circulating across player accounts.`,
        },
        {
          roman: 'SECTION IV',
          title: 'JAIL & CIVIC COURT DISPATCH',
          subtitle: 'Detentions, bail postings, doubles escapes, Banker warrants, and Get Out of Jail Free card transfers.',
          accentRgb: [120, 53, 15],
          articles: civicJailArticles,
          emptyHeadline: 'No Jail Detentions Filed This Edition',
          emptyBody: 'All contenders remain free across the board. Go to Jail landings, Banker detentions, bail payments, and escape card uses or transfers appear on this docket as they happen.',
        },
      ];

  const deskColW = (CW - COL_GAP) / 2;
  const deskDividerX = M + deskColW + COL_GAP / 2;

  let activeCtx: CanvasRenderingContext2D | null = null;
  let curY = 0;
  let colIndex = 0;
  let colStartY = 0;
  let col0MaxY = 0;
  let col1MaxY = 0;

  const flushDivider = () => {
    if (!activeCtx) return;
    const endY = Math.min(BOTTOM_LIMIT, Math.max(col0MaxY, col1MaxY));
    vRule(activeCtx, deskDividerX, colStartY, endY, 1.2, '#D6CEBE');
  };

  const paintDeskHeader = (ctx: CanvasRenderingContext2D, runningLabel: string) => {
    ctx.font = `700 22px ${FONT}`;
    ctx.fillStyle = '#1C1917';
    ctx.fillText(
      truncateCanvasText(
        ctx,
        `${edition.newspaperName || (isSi ? 'මොනෝ ක්‍රොනිකල්' : 'THE MONO CHRONICLE')} — ${runningLabel}`,
        CW * 0.72
      ),
      M,
      TOP_CONT_Y
    );
    ctx.font = `400 15px ${UI_FONT}`;
    ctx.fillStyle = '#78716C';
    ctx.textAlign = 'right';
    ctx.fillText(
      isSi
        ? `කලාපය #${edition.editionNumber} · කාමරය ${edition.roomCode}`
        : `Edition #${edition.editionNumber} · Room ${edition.roomCode}`,
      W - M,
      TOP_CONT_Y
    );
    ctx.textAlign = 'left';
    hRule(ctx, M, W - M, TOP_CONT_Y + 14, 2, '#1C1917');
  };

  const startFreshDeskPage = (runningLabel: string) => {
    flushDivider();
    activeCtx = createPageCanvas().ctx;
    paintDeskHeader(activeCtx, runningLabel);
    colIndex = 0;
    colStartY = TOP_CONT_Y + 44;
    curY = colStartY;
    col0MaxY = colStartY;
    col1MaxY = colStartY;
  };

  const advanceCol = (runningLabel: string) => {
    if (colIndex === 0) {
      col0MaxY = Math.max(col0MaxY, curY);
      colIndex = 1;
      curY = colStartY;
    } else {
      col1MaxY = Math.max(col1MaxY, curY);
      startFreshDeskPage(runningLabel);
    }
  };

  const ensureCanvasBlock = (blockHeight: number, runningLabel: string) => {
    if (curY + blockHeight <= BOTTOM_LIMIT) return;
    advanceCol(runningLabel);
    if (curY + blockHeight > BOTTOM_LIMIT && colIndex === 1) {
      advanceCol(runningLabel);
    }
  };

  startFreshDeskPage(isSi ? 'සම්පූර්ණ අංශ වාර්තා' : 'COMPLETE DESK SECTIONS');

  for (let sIdx = 0; sIdx < deskSections.length; sIdx++) {
    const section = deskSections[sIdx];
    const runningLabel = `${section.roman}: ${section.title}`;
    const accentHex = `rgb(${section.accentRgb[0]}, ${section.accentRgb[1]}, ${section.accentRgb[2]})`;

    if (sIdx > 0 && activeCtx) {
      const prevEnd = Math.max(col0MaxY, col1MaxY, curY);
      vRule(activeCtx, deskDividerX, colStartY, prevEnd, 1.2, '#D6CEBE');
      const nextBannerTop = prevEnd + 32;
      if (nextBannerTop + 370 > BOTTOM_LIMIT) {
        activeCtx = createPageCanvas().ctx;
        paintDeskHeader(activeCtx, section.roman);
        curY = TOP_CONT_Y + 48;
      } else {
        curY = nextBannerTop;
      }
    } else {
      curY = TOP_CONT_Y + 48;
    }

    if (!activeCtx) continue;
    hRule(activeCtx, M, W - M, curY, 2.8, '#1C1917');
    curY += 28;

    activeCtx.font = `700 15px ${UI_FONT}`;
    activeCtx.fillStyle = accentHex;
    const dispatchText = isSi
      ? `${section.roman} · වාර්තා ${section.articles.length}`
      : `${section.roman} · ${section.articles.length} ${section.articles.length === 1 ? 'DISPATCH' : 'DISPATCHES'}`;
    activeCtx.fillText(dispatchText, M, curY);
    curY += 29;

    activeCtx.font = `700 30px ${FONT}`;
    activeCtx.fillStyle = '#1C1917';
    activeCtx.fillText(truncateCanvasText(activeCtx, section.title, CW), M, curY);
    curY += 26;

    activeCtx.font = `400 17px ${FONT}`;
    activeCtx.fillStyle = '#57534E';
    curY = drawWrapped(activeCtx, section.subtitle, M, curY, CW, 24);
    hRule(activeCtx, M, W - M, curY + 4, 1.2, '#D6CEBE');

    colIndex = 0;
    colStartY = curY + 32;
    curY = colStartY;
    col0MaxY = colStartY;
    col1MaxY = colStartY;

    const itemsToDraw: NewspaperArticle[] =
      section.articles.length > 0
        ? section.articles
        : [
            {
              id: `empty-${section.roman}`,
              beat: 'real_estate',
              kicker: isSi ? 'අංශ තත්ත්වය' : 'DESK STATUS',
              headline: section.emptyHeadline,
              deck: '',
              body: section.emptyBody,
              byline: section.title,
              playersInvolved: [],
              score: 0,
              createdAt: edition.publishedAt,
            },
          ];

    for (const art of itemsToDraw) {
      if (!activeCtx) break;
      const needed = measureCanvasArticle(activeCtx, art, deskColW);
      ensureCanvasBlock(needed, runningLabel);
      const activeX = M + colIndex * (deskColW + COL_GAP);
      curY = renderCanvasArticle(activeCtx, art, activeX, curY, deskColW, accentHex);
      if (colIndex === 0) col0MaxY = Math.max(col0MaxY, curY);
      else col1MaxY = Math.max(col1MaxY, curY);
    }
  }

  flushDivider();

  // Stamp uniform footers and build jsPDF document
  const totalPages = pages.length;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  pages.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      hRule(ctx, M, W - M, H - 62, 1, '#D6CEBE');
      ctx.font = `400 14.5px ${UI_FONT}`;
      ctx.fillStyle = '#78716C';
      const footerLeft = isSi
        ? `${edition.newspaperName || 'මොනෝ ක්‍රොනිකල්'} · Monivo by Lazarus · කාමරය ${edition.roomCode} · #${edition.editionNumber}`
        : `${edition.newspaperName || 'The Mono Chronicle'} · Monivo by Lazarus · Room ${edition.roomCode} · Edition #${edition.editionNumber}`;
      ctx.fillText(truncateCanvasText(ctx, footerLeft, CW * 0.78), M, H - 38);
      ctx.textAlign = 'right';
      ctx.fillText(
        isSi ? `පිටුව ${idx + 1} / ${totalPages}` : `Page ${idx + 1} of ${totalPages}`,
        W - M,
        H - 38
      );
      ctx.textAlign = 'left';
    }
    if (idx > 0) doc.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    doc.addImage(imgData, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
  });

  const safeCode = (edition.roomCode || 'table')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '');
  const safePaperSlug =
    (edition.newspaperName || 'the-mono-chronicle')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'the-mono-chronicle';
  const filename = `${safePaperSlug}-${safeCode}-ed${edition.editionNumber}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportNewspaperToPdf(
  edition: NewspaperEdition,
  lang?: AppLanguage
): Promise<string> {
  const activeLang: AppLanguage = lang || edition.lang || 'en';
  if (
    typeof document !== 'undefined' &&
    (activeLang === 'si' || editionContainsSinhala(edition))
  ) {
    return exportNewspaperCanvasPdf(edition, activeLang);
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 595.28pt
  const pageHeight = doc.internal.pageSize.getHeight(); // 841.89pt
  const marginX = 34;
  const contentWidth = pageWidth - marginX * 2; // 527.28pt
  const topContY = 34;
  const bottomLimit = pageHeight - 40; // ~801.89pt
  const colGap = 18;

  // =========================================================================
  // PAGE 1 — FRONT PAGE (Masthead, Market Pulse, Lead Story, Tables)
  // =========================================================================
  paintNewsprintPage(doc, pageWidth, pageHeight);

  let y = 34;

  // Top Micro Strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(87, 83, 78);
  const leftMeta = sanitizePdfText(
    `ROOM ${edition.roomCode} · ${edition.roomName.toUpperCase()}`
  );
  const rightMeta = sanitizePdfText(
    `EDITION NO. ${edition.editionNumber} · BANKER: ${edition.bankerName.toUpperCase()}`
  );
  doc.text(truncateTextToWidth(doc, leftMeta, contentWidth * 0.48), marginX, y);
  doc.text(
    truncateTextToWidth(doc, rightMeta, contentWidth * 0.48),
    pageWidth - marginX,
    y,
    { align: 'right' }
  );

  y += 9;
  drawHorizontalRule(doc, marginX, pageWidth - marginX, y, 1.4, [28, 25, 23]);

  // Masthead
  y += 32;
  doc.setFont('times', 'bold');
  doc.setFontSize(32);
  doc.setTextColor(28, 25, 23);
  doc.text(
    sanitizePdfText((edition.newspaperName || 'The Mono Chronicle').toUpperCase()),
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  y += 13;
  doc.setFont('times', 'italic');
  doc.setFontSize(9.2);
  doc.setTextColor(87, 83, 78);
  doc.text(
    sanitizePdfText(
      'Front Page · Real Estate · Treasury & Transfers · Jail & Civic'
    ),
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  // Double Dateline Rule
  y += 10;
  drawHorizontalRule(doc, marginX, pageWidth - marginX, y, 0.7, [28, 25, 23]);
  y += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(68, 64, 60);
  doc.text(sanitizePdfText(formatEditorialDate(edition.publishedAt, activeLang)), marginX, y);
  doc.text(
    sanitizePdfText(
      `Bank Reserve: ${
        edition.unlimitedBank
          ? 'Unlimited'
          : formatMoney(edition.bankBalance, edition.currency)
      }`
    ),
    pageWidth - marginX,
    y,
    { align: 'right' }
  );
  y += 6;
  drawHorizontalRule(doc, marginX, pageWidth - marginX, y, 1.2, [28, 25, 23]);
  y += 2;
  drawHorizontalRule(doc, marginX, pageWidth - marginX, y, 0.5, [28, 25, 23]);

  // Market Pulse 6-cell Ledger Strip (fits cleanly within A4 margins)
  y += 11;
  const pulse = edition.marketPulse;
  const pulseCells = [
    {
      label: 'TOTAL NET WORTH',
      value: formatMoney(pulse.totalMarketNetWorth, edition.currency),
    },
    {
      label: `AVG GDP (${getGdpRegimeLabel(pulse.gdpRegime, activeLang).toUpperCase()})`,
      value: `${formatMoney(pulse.averageGdp, edition.currency)}${
        (pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent) !== null
          ? ` (${formatGrowthRate(pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent)})`
          : ''
      }`,
    },
    {
      label: 'CASH IN FLOW',
      value: formatMoney(pulse.totalCashInFlow, edition.currency),
    },
    {
      label: 'ACTIVE DEBT',
      value: formatMoney(pulse.totalActiveDebt, edition.currency),
    },
    {
      label: 'TITLE DEEDS',
      value: `${pulse.ownedDeedsCount}/${pulse.totalDeedsCount} (${pulse.mortgagedDeedsCount} MORT)`,
    },
    {
      label: 'BANK STOCK',
      value: `${
        (edition.devLabels ?? getDevelopmentLabels(null)).hasCustomUnit
          ? `${pulse.remainingHouses} ${(edition.devLabels ?? getDevelopmentLabels(null)).unitPlural}`
          : `${pulse.remainingHouses}H`
      } / ${
        (edition.devLabels ?? getDevelopmentLabels(null)).hasCustomMajor
          ? `${pulse.remainingHotels} ${(edition.devLabels ?? getDevelopmentLabels(null)).majorPlural}`
          : `${pulse.remainingHotels} HTL`
      }`,
    },
  ];
  const cellWidth = contentWidth / pulseCells.length;
  pulseCells.forEach((cell, idx) => {
    const cx = marginX + idx * cellWidth;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(120, 113, 108);
    doc.text(truncateTextToWidth(doc, cell.label, cellWidth - 5), cx, y);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(28, 25, 23);
    doc.text(truncateTextToWidth(doc, cell.value, cellWidth - 5), cx, y + 10);
  });

  y += 16;
  drawHorizontalRule(doc, marginX, pageWidth - marginX, y, 0.7, [214, 206, 190]);

  // Front Page 2-Column Asymmetric Layout (Left 58% Lead + Highlights / Right 39% Rankings + Cities)
  y += 16;
  const gridTopY = y;
  const leftColWidth = contentWidth * 0.58;
  const rightColX = marginX + leftColWidth + colGap;
  const rightColWidth = contentWidth - leftColWidth - colGap;
  const frontDividerX = marginX + leftColWidth + colGap / 2;

  let leftY = gridTopY;
  const lead = edition.leadStory;

  // Lead Kicker
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(154, 52, 18);
  doc.text(sanitizePdfText(lead.kicker.toUpperCase()), marginX, leftY);
  leftY += 15;

  // Lead Headline
  doc.setFont('times', 'bold');
  doc.setFontSize(18.5);
  doc.setTextColor(28, 25, 23);
  leftY = renderWrappedText(doc, lead.headline, marginX, leftY, leftColWidth, 21.5);

  // Lead Deck
  leftY += 2;
  doc.setFont('times', 'italic');
  doc.setFontSize(10);
  doc.setTextColor(68, 64, 60);
  leftY = renderWrappedText(doc, lead.deck, marginX, leftY, leftColWidth, 13);

  // Lead Byline
  leftY += 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(120, 113, 108);
  const leadMetaLine = lead.amount
    ? `By ${lead.byline} · ${formatShortTime(lead.createdAt)} · Value ${formatMoney(lead.amount, edition.currency)}`
    : `By ${lead.byline} · ${formatShortTime(lead.createdAt)}`;
  doc.text(truncateTextToWidth(doc, leadMetaLine, leftColWidth), marginX, leftY);
  leftY += 13;

  // Lead Body
  doc.setFont('times', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(28, 25, 23);
  leftY = renderWrappedText(doc, lead.body, marginX, leftY, leftColWidth, 13.2);

  if (lead.commentary) {
    const noteStart = leftY + 2;
    doc.setFont('times', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(87, 83, 78);
    leftY = renderWrappedText(
      doc,
      lead.commentary,
      marginX + 9,
      leftY + 6,
      leftColWidth - 12,
      11
    );
    drawVerticalRule(doc, marginX + 2, noteStart, leftY - 4, 1.6, [154, 52, 18]);
    leftY += 2;
  }

  leftY += 8;
  drawHorizontalRule(doc, marginX, marginX + leftColWidth, leftY, 0.8, [28, 25, 23]);
  leftY += 14;

  // Front Page secondary highlights (only if they fit comfortably above bottomLimit)
  for (const story of edition.featureStories.slice(0, 2)) {
    const needed = measureArticleHeight(doc, story, leftColWidth);
    if (leftY + needed > bottomLimit) break;
    leftY = renderArticleInColumn(
      doc,
      story,
      marginX,
      leftY,
      leftColWidth,
      edition.currency,
      [20, 83, 45]
    );
  }

  // Right Column: Market Wealth Rankings + Top Cities + Edition Directory
  let rightY = gridTopY;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(28, 25, 23);
  doc.text('MARKET WEALTH RANKINGS', rightColX, rightY);
  rightY += 6;
  drawHorizontalRule(doc, rightColX, rightColX + rightColWidth, rightY, 1.0, [28, 25, 23]);
  rightY += 9;
  doc.setFont('times', 'italic');
  doc.setFontSize(6.5);
  doc.setTextColor(120, 113, 108);
  doc.text(
    sanitizePdfText('Total Wealth = Cash + Property Equity + Building Value - Active Debt'),
    rightColX,
    rightY
  );
  rightY += 9;

  if (edition.wealthRankings.length === 0) {
    doc.setFont('times', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(87, 83, 78);
    doc.text('No active players seated yet.', rightColX, rightY);
    rightY += 18;
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(120, 113, 108);
    doc.text('#  PLAYER', rightColX, rightY);
    doc.text('DEEDS', rightColX + rightColWidth * 0.56, rightY, { align: 'right' });
    doc.text('TOTAL WEALTH', rightColX + rightColWidth, rightY, { align: 'right' });
    rightY += 5;
    drawHorizontalRule(doc, rightColX, rightColX + rightColWidth, rightY, 0.5, [214, 206, 190]);
    rightY += 10;

    for (const row of edition.wealthRankings.slice(0, 8)) {
      if (rightY + 26 > bottomLimit) break;
      doc.setFont('times', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(28, 25, 23);
      const playerLabel = `${row.rank}. ${row.playerName}${row.isBankrupt ? ' (BK)' : ''}`;
      doc.text(
        truncateTextToWidth(doc, playerLabel, rightColWidth * 0.48),
        rightColX,
        rightY
      );

      doc.setFont('courier', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(68, 64, 60);
      doc.text(String(row.deedsCount), rightColX + rightColWidth * 0.56, rightY, {
        align: 'right',
      });

      doc.setFont('courier', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(
        row.netWorth >= 0 ? 20 : 154,
        row.netWorth >= 0 ? 83 : 52,
        row.netWorth >= 0 ? 45 : 18
      );
      doc.text(
        truncateTextToWidth(
          doc,
          formatMoney(row.netWorth, edition.currency),
          rightColWidth * 0.39
        ),
        rightColX + rightColWidth,
        rightY,
        { align: 'right' }
      );

      rightY += 9;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(120, 113, 108);
      const subParts: string[] = [];
      if (row.propertyEquity > 0) subParts.push(`Eq ${formatMoney(row.propertyEquity, edition.currency)}`);
      if (row.buildingValue > 0) subParts.push(`Bldg ${formatMoney(row.buildingValue, edition.currency)}`);
      const devLabelsPdf = edition.devLabels ?? getDevelopmentLabels(null);
      if (row.hotelsCount > 0) {
        subParts.push(
          `${row.hotelsCount} ${
            devLabelsPdf.hasCustomMajor
              ? (row.hotelsCount === 1 ? devLabelsPdf.majorSingular : devLabelsPdf.majorPlural)
              : 'HTL'
          }`
        );
      }
      if (row.housesCount > 0) {
        subParts.push(
          `${row.housesCount} ${
            devLabelsPdf.hasCustomUnit
              ? (row.housesCount === 1 ? devLabelsPdf.unitSingular : devLabelsPdf.unitPlural)
              : 'HSE'
          }`
        );
      }
      if (row.activeDebt > 0) {
        subParts.push(`Debt ${formatMoney(row.activeDebt, edition.currency)}`);
      }
      if (subParts.length === 0) {
        subParts.push('No property holdings');
      }
      doc.text(
        truncateTextToWidth(doc, subParts.join(' · '), rightColWidth - 8),
        rightColX + 8,
        rightY
      );

      rightY += 6;
      drawHorizontalRule(doc, rightColX, rightColX + rightColWidth, rightY, 0.4, [235, 230, 223]);
      rightY += 9;
    }
  }

  // Top Cities & Active Holdings Table
  if (rightY + 52 < bottomLimit) {
    rightY += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(28, 25, 23);
    doc.text('TOP DEVELOPED CITIES & DEEDS', rightColX, rightY);
    rightY += 6;
    drawHorizontalRule(doc, rightColX, rightColX + rightColWidth, rightY, 1.0, [28, 25, 23]);
    rightY += 11;

    if (edition.topAssets.length === 0) {
      doc.setFont('times', 'italic');
      doc.setFontSize(8.8);
      doc.setTextColor(87, 83, 78);
      rightY = renderWrappedText(
        doc,
        'All 28 title deeds remain available in the Central Bank stack.',
        rightColX,
        rightY,
        rightColWidth,
        11.5
      );
      rightY += 4;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(120, 113, 108);
      doc.text('PROPERTY / OWNER', rightColX, rightY);
      doc.text('ACTIVE RENT', rightColX + rightColWidth, rightY, { align: 'right' });
      rightY += 5;
      drawHorizontalRule(doc, rightColX, rightColX + rightColWidth, rightY, 0.5, [214, 206, 190]);
      rightY += 10;

      for (const asset of edition.topAssets.slice(0, 6)) {
        if (rightY + 25 > bottomLimit) break;
        doc.setFont('times', 'bold');
        doc.setFontSize(8.6);
        doc.setTextColor(28, 25, 23);
        doc.text(
          truncateTextToWidth(doc, asset.propertyName, rightColWidth * 0.66),
          rightColX,
          rightY
        );

        doc.setFont('courier', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(
          asset.ownershipStatus === 'mortgaged' ? 154 : 28,
          asset.ownershipStatus === 'mortgaged' ? 52 : 25,
          asset.ownershipStatus === 'mortgaged' ? 18 : 23
        );
        const rentDisplay =
          asset.ownershipStatus === 'mortgaged'
            ? 'MORT'
            : asset.colorGroup === 'utility' || asset.groupLabel === 'Utility'
              ? `${asset.activeRent}x Roll`
              : formatMoney(asset.activeRent, edition.currency);
        doc.text(
          truncateTextToWidth(doc, rentDisplay, rightColWidth * 0.3),
          rightColX + rightColWidth,
          rightY,
          { align: 'right' }
        );

        rightY += 9;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(120, 113, 108);
        const devLabelsPdfAsset = edition.devLabels ?? getDevelopmentLabels(null);
        const buildText =
          asset.ownershipStatus === 'mortgaged'
            ? 'Mortgaged'
            : asset.hasHotel
              ? devLabelsPdfAsset.majorSingular
              : asset.houses > 0
                ? `${asset.houses} ${asset.houses === 1 ? devLabelsPdfAsset.unitSingular : devLabelsPdfAsset.unitPlural}`
                : asset.ownsFullGroup
                  ? 'Full Set 2x'
                  : asset.groupLabel.replace(' Group', '');
        doc.text(
          truncateTextToWidth(doc, `${asset.ownerName} · ${buildText}`, rightColWidth),
          rightColX,
          rightY
        );

        rightY += 6;
        drawHorizontalRule(doc, rightColX, rightColX + rightColWidth, rightY, 0.4, [235, 230, 223]);
        rightY += 9;
      }
    }
  }

  // Front Page Desk Directory Box
  if (rightY + 78 <= bottomLimit) {
    rightY += 6;
    doc.setFillColor(247, 244, 238);
    doc.setDrawColor(214, 206, 190);
    doc.setLineWidth(0.7);
    doc.rect(rightColX, rightY, rightColWidth, 72, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(87, 83, 78);
    doc.text('COMPLETE EDITION INDEX', rightColX + 8, rightY + 13);

    doc.setFont('times', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(41, 37, 36);
    const indexLines = [
      'Sec. I    Front Page & Wealth Tables',
      'Sec. II   Real Estate & Auction Results',
      'Sec. III  Central Bank Treasury & Transfers',
      'Sec. IV   Jail & Civic Court Dispatch',
    ];
    indexLines.forEach((line, i) => {
      doc.text(line, rightColX + 8, rightY + 27 + i * 11);
    });
    rightY += 76;
  }

  const maxFrontY = Math.min(bottomLimit, Math.max(leftY, rightY));
  drawVerticalRule(doc, frontDividerX, gridTopY, maxFrontY, 0.6, [214, 206, 190]);

  // =========================================================================
  // PAGES 2+: ALL STRUCTURED DESK SECTIONS (II, III, IV) IN 2-COLUMN A4
  // =========================================================================
  const realEstateArticles = edition.allArticles.filter(
    (a) => a.beat === 'real_estate'
  );
  const treasuryArticles = edition.allArticles.filter(
    (a) => a.beat === 'transfers_treasury'
  );
  const civicJailArticles = edition.allArticles.filter(
    (a) => a.beat === 'civic_jail'
  );

  const deskSections: DeskSectionSpec[] = [
    {
      roman: 'SECTION II',
      title: 'REAL ESTATE & DEVELOPMENT DESK',
      subtitle: applyCustomDevLabels(
        'Title deed closings, final auction results, residential builds, hotels, mortgages, and monopoly watches.',
        edition.devLabels ?? getDevelopmentLabels(null)
      ),
      accentRgb: [20, 83, 45],
      articles: realEstateArticles,
      emptyHeadline: 'Deed Registry Awaits First Closing',
      emptyBody: applyCustomDevLabels(
        'All 28 title deeds currently remain untouched in the Bank vault. Property purchases, final auction results, transfers, mortgages, and hotel completions will file under this desk automatically.',
        edition.devLabels ?? getDevelopmentLabels(null)
      ),
    },
    {
      roman: 'SECTION III',
      title: 'CENTRAL BANK TREASURY & TRANSFERS',
      subtitle:
        'Record game-high transfers, 10,000 Pass GO & remit milestones, GDP bulletins, and Central Bank treasury updates.',
      accentRgb: [154, 52, 18],
      articles: treasuryArticles,
      emptyHeadline: 'Treasury Ledger Quiet at Press Time',
      emptyBody: `Opening treasury holds ${edition.unlimitedBank ? 'unlimited liquidity' : formatMoney(edition.bankBalance, edition.currency)} alongside ${formatMoney(pulse.totalCashInFlow, edition.currency)} circulating across player accounts.`,
    },
    {
      roman: 'SECTION IV',
      title: 'JAIL & CIVIC COURT DISPATCH',
      subtitle:
        'Detentions, bail postings, doubles escapes, Banker warrants, and Get Out of Jail Free card transfers.',
      accentRgb: [120, 53, 15],
      articles: civicJailArticles,
      emptyHeadline: 'No Jail Detentions Filed This Edition',
      emptyBody:
        'All contenders remain free across the board. Go to Jail landings, Banker detentions, bail payments, and escape card uses or transfers appear on this docket as they happen.',
    },
  ];

  const deskColWidth = (contentWidth - colGap) / 2;
  const deskDividerX = marginX + deskColWidth + colGap / 2;

  let curY = 0;
  let colIndex = 0;
  let colStartY = 0;
  let col0MaxY = 0;
  let col1MaxY = 0;
  let hasOpenDeskPage = false;

  const flushCurrentColumnDivider = () => {
    if (!hasOpenDeskPage) return;
    const endY = Math.min(bottomLimit, Math.max(col0MaxY, col1MaxY));
    drawVerticalRule(doc, deskDividerX, colStartY, endY, 0.6, [214, 206, 190]);
  };

  const startFreshDeskPage = (runningLabel: string) => {
    flushCurrentColumnDivider();
    doc.addPage();
    paintNewsprintPage(doc, pageWidth, pageHeight);
    hasOpenDeskPage = true;

    doc.setFont('times', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(28, 25, 23);
    doc.text(
      sanitizePdfText(`THE MONO CHRONICLE - ${runningLabel}`),
      marginX,
      topContY
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 113, 108);
    doc.text(
      sanitizePdfText(`Edition #${edition.editionNumber} · Room ${edition.roomCode}`),
      pageWidth - marginX,
      topContY,
      { align: 'right' }
    );
    drawHorizontalRule(doc, marginX, pageWidth - marginX, topContY + 7, 1.0, [28, 25, 23]);

    colIndex = 0;
    colStartY = topContY + 22;
    curY = colStartY;
    col0MaxY = colStartY;
    col1MaxY = colStartY;
  };

  const advanceDeskColumn = (runningLabel: string) => {
    if (colIndex === 0) {
      col0MaxY = Math.max(col0MaxY, curY);
      colIndex = 1;
      curY = colStartY;
    } else {
      col1MaxY = Math.max(col1MaxY, curY);
      startFreshDeskPage(runningLabel);
    }
  };

  const ensureSpaceForBlock = (blockHeight: number, runningLabel: string) => {
    if (curY + blockHeight <= bottomLimit) return;
    advanceDeskColumn(runningLabel);
    if (curY + blockHeight > bottomLimit && colIndex === 1) {
      advanceDeskColumn(runningLabel);
    }
  };

  // Start Section II cleanly on Page 2
  startFreshDeskPage('COMPLETE DESK SECTIONS');

  for (let sIdx = 0; sIdx < deskSections.length; sIdx++) {
    const section = deskSections[sIdx];
    const runningLabel = `${section.roman}: ${section.title}`;

    // Close previous 2-column block before drawing a full-width section banner
    if (sIdx > 0) {
      const prevEnd = Math.max(col0MaxY, col1MaxY, curY);
      drawVerticalRule(doc, deskDividerX, colStartY, prevEnd, 0.6, [214, 206, 190]);

      const nextBannerTop = prevEnd + 16;
      // Ensure room for banner + at least 140pt of content so headers are never orphaned
      if (nextBannerTop + 185 > bottomLimit) {
        doc.addPage();
        paintNewsprintPage(doc, pageWidth, pageHeight);
        doc.setFont('times', 'bold');
        doc.setFontSize(11.5);
        doc.setTextColor(28, 25, 23);
        doc.text(
          sanitizePdfText(`THE MONO CHRONICLE - ${section.roman}`),
          marginX,
          topContY
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(120, 113, 108);
        doc.text(
          sanitizePdfText(`Edition #${edition.editionNumber} · Room ${edition.roomCode}`),
          pageWidth - marginX,
          topContY,
          { align: 'right' }
        );
        drawHorizontalRule(doc, marginX, pageWidth - marginX, topContY + 7, 1.0, [28, 25, 23]);
        curY = topContY + 24;
      } else {
        curY = nextBannerTop;
      }
    } else {
      curY = topContY + 24;
    }

    // Full-Width Section Banner
    drawHorizontalRule(doc, marginX, pageWidth - marginX, curY, 1.4, [28, 25, 23]);
    curY += 14;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(
      section.accentRgb[0],
      section.accentRgb[1],
      section.accentRgb[2]
    );
    doc.text(
      sanitizePdfText(
        `${section.roman} · ${section.articles.length} ${section.articles.length === 1 ? 'DISPATCH' : 'DISPATCHES'}`
      ),
      marginX,
      curY
    );
    curY += 14;

    doc.setFont('times', 'bold');
    doc.setFontSize(15.5);
    doc.setTextColor(28, 25, 23);
    doc.text(sanitizePdfText(section.title), marginX, curY);
    curY += 12;

    doc.setFont('times', 'italic');
    doc.setFontSize(8.8);
    doc.setTextColor(87, 83, 78);
    curY = renderWrappedText(doc, section.subtitle, marginX, curY, contentWidth, 11.5);
    drawHorizontalRule(doc, marginX, pageWidth - marginX, curY + 2, 0.6, [214, 206, 190]);

    // Begin fresh 2-column region directly under banner
    colIndex = 0;
    colStartY = curY + 16;
    curY = colStartY;
    col0MaxY = colStartY;
    col1MaxY = colStartY;

    // Render all articles for this desk (or a clean empty-desk notice)
    if (section.articles.length === 0) {
      const emptyPlaceholder: NewspaperArticle = {
        id: `empty-${section.roman}`,
        beat: 'real_estate',
        kicker: 'DESK STATUS',
        headline: section.emptyHeadline,
        deck: '',
        body: section.emptyBody,
        byline: section.title,
        playersInvolved: [],
        score: 0,
        createdAt: edition.publishedAt,
      };
      const needed = measureArticleHeight(
        doc,
        emptyPlaceholder,
        deskColWidth
      );
      ensureSpaceForBlock(needed, runningLabel);
      const activeX = marginX + colIndex * (deskColWidth + colGap);
      curY = renderArticleInColumn(
        doc,
        emptyPlaceholder,
        activeX,
        curY,
        deskColWidth,
        edition.currency,
        section.accentRgb
      );
      if (colIndex === 0) col0MaxY = Math.max(col0MaxY, curY);
      else col1MaxY = Math.max(col1MaxY, curY);
    } else {
      for (const art of section.articles) {
        const needed = measureArticleHeight(doc, art, deskColWidth);
        ensureSpaceForBlock(needed, runningLabel);
        const activeX = marginX + colIndex * (deskColWidth + colGap);
        curY = renderArticleInColumn(
          doc,
          art,
          activeX,
          curY,
          deskColWidth,
          edition.currency,
          section.accentRgb
        );
        if (colIndex === 0) col0MaxY = Math.max(col0MaxY, curY);
        else col1MaxY = Math.max(col1MaxY, curY);
      }
    }
  }

  flushCurrentColumnDivider();

  // =========================================================================
  // STAMP UNIFORM "Page X of Y" FOOTERS ACROSS ALL A4 PAGES
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawHorizontalRule(
      doc,
      marginX,
      pageWidth - marginX,
      pageHeight - 31,
      0.5,
      [214, 206, 190]
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 113, 108);
    doc.text(
      sanitizePdfText(
        `${edition.newspaperName || 'The Mono Chronicle'} · Monivo by Lazarus · Room ${edition.roomCode} · Edition #${edition.editionNumber}`
      ),
      marginX,
      pageHeight - 19
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 19, {
      align: 'right',
    });
  }

  const safeCode = (edition.roomCode || 'table')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '');
  const safePaperSlug = (edition.newspaperName || 'the-mono-chronicle')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'the-mono-chronicle';
  const filename = `${safePaperSlug}-${safeCode}-ed${edition.editionNumber}.pdf`;
  doc.save(filename);
  return filename;
}
