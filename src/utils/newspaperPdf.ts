import { jsPDF } from 'jspdf';
import { formatMoney } from './format';
import type { NewspaperArticle, NewspaperEdition } from './newspaperEngine';
import {
  EDITORIAL_IMAGES,
  loadEditorialPhotoDataUrls,
  selectEditorialPhotoForArticle,
  type EditorialImageId,
  type EditorialPhotoMeta,
} from './newspaperImages';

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

function formatEditorialDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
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

function measurePhotoBlockHeight(
  doc: jsPDF,
  photo: EditorialPhotoMeta,
  figureNum: number,
  width: number
): { imgHeight: number; captionLines: string[]; totalHeight: number } {
  const imgHeight = width * 0.75; // strict 4:3 aspect ratio
  doc.setFont('times', 'italic');
  doc.setFontSize(8.2);
  const captionText = `Fig. ${figureNum}. ${photo.caption} (${photo.credit})`;
  const captionLines = doc.splitTextToSize(sanitizePdfText(captionText), width) as string[];
  const totalHeight = imgHeight + 11 + captionLines.length * 10 + 10;
  return { imgHeight, captionLines, totalHeight };
}

function renderPhotoBlock(
  doc: jsPDF,
  photo: EditorialPhotoMeta,
  dataUrl: string | undefined,
  figureNum: number,
  x: number,
  y: number,
  width: number
): number {
  const { imgHeight, captionLines } = measurePhotoBlockHeight(doc, photo, figureNum, width);

  // Subtle archival frame
  doc.setFillColor(235, 230, 223);
  doc.rect(x, y, width, imgHeight, 'F');

  if (dataUrl) {
    try {
      doc.addImage(dataUrl, 'JPEG', x, y, width, imgHeight, undefined, 'FAST');
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(87, 83, 78);
      doc.text(
        sanitizePdfText(photo.credit.toUpperCase()),
        x + width / 2,
        y + imgHeight / 2,
        { align: 'center' }
      );
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(87, 83, 78);
    doc.text(
      sanitizePdfText(photo.credit.toUpperCase()),
      x + width / 2,
      y + imgHeight / 2,
      { align: 'center' }
    );
  }

  doc.setDrawColor(199, 191, 174);
  doc.setLineWidth(0.7);
  doc.rect(x, y, width, imgHeight, 'S');

  let cy = y + imgHeight + 11;
  doc.setFont('times', 'italic');
  doc.setFontSize(8.2);
  doc.setTextColor(87, 83, 78);
  for (const line of captionLines) {
    doc.text(line, x, cy);
    cy += 10;
  }

  return cy + 6;
}

function measureArticleHeight(
  doc: jsPDF,
  article: NewspaperArticle,
  colWidth: number,
  currency: string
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

  const valueHeight = article.amount ? 11 : 0;
  return (
    12 + // kicker line
    headlineLines.length * 13.5 +
    (deckLines.length > 0 ? deckLines.length * 11 + 2 : 0) +
    11 + // byline
    valueHeight +
    bodyLines.length * 11.8 +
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
  photos: Array<{ meta: EditorialPhotoMeta; figureNum: number }>;
}

export async function exportNewspaperToPdf(
  edition: NewspaperEdition
): Promise<string> {
  const photoDataUrls = await loadEditorialPhotoDataUrls();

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
  // PAGE 1 — FRONT PAGE (Masthead, Market Pulse, Lead Story + Image, Tables)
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
  doc.text('THE MONO CHRONICLE', pageWidth / 2, y, { align: 'center' });

  y += 13;
  doc.setFont('times', 'italic');
  doc.setFontSize(9.2);
  doc.setTextColor(87, 83, 78);
  doc.text(
    sanitizePdfText(
      'Front Page · Real Estate Desk · Loans & Treaties · Central Bank Treasury'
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
  doc.text(sanitizePdfText(formatEditorialDate(edition.publishedAt)), marginX, y);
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

  // Market Pulse 5-cell Ledger Strip (fits cleanly within A4 margins)
  y += 11;
  const pulse = edition.marketPulse;
  const pulseCells = [
    {
      label: 'TOTAL NET WORTH',
      value: formatMoney(pulse.totalMarketNetWorth, edition.currency),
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
      value: `${pulse.remainingHouses}H / ${pulse.remainingHotels} HTL`,
    },
  ];
  const cellWidth = contentWidth / pulseCells.length;
  pulseCells.forEach((cell, idx) => {
    const cx = marginX + idx * cellWidth;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(120, 113, 108);
    doc.text(truncateTextToWidth(doc, cell.label, cellWidth - 6), cx, y);

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(28, 25, 23);
    doc.text(truncateTextToWidth(doc, cell.value, cellWidth - 6), cx, y + 10);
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
  const leadPhotoMeta = selectEditorialPhotoForArticle(lead, 'all');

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
  leftY += 11;

  // Lead Story 4:3 Photo (sized harmoniously for Front Page A4 column)
  const leadPhotoWidth = Math.min(leftColWidth, 236);
  leftY = renderPhotoBlock(
    doc,
    leadPhotoMeta,
    photoDataUrls[leadPhotoMeta.id],
    1,
    marginX,
    leftY,
    leadPhotoWidth
  );
  leftY += 4;

  // Lead Body
  doc.setFont('times', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(28, 25, 23);
  leftY = renderWrappedText(doc, lead.body, marginX, leftY, leftColWidth, 13.2);

  leftY += 8;
  drawHorizontalRule(doc, marginX, marginX + leftColWidth, leftY, 0.8, [28, 25, 23]);
  leftY += 14;

  // Front Page secondary highlights (only if they fit comfortably above bottomLimit)
  for (const story of edition.featureStories.slice(0, 2)) {
    const needed = measureArticleHeight(doc, story, leftColWidth, edition.currency);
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
  rightY += 11;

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
    doc.text('NET WORTH', rightColX + rightColWidth, rightY, { align: 'right' });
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
      const subParts = [`Cash ${formatMoney(row.cash, edition.currency)}`];
      if (row.hotelsCount > 0) subParts.push(`${row.hotelsCount} HTL`);
      if (row.housesCount > 0) subParts.push(`${row.housesCount} HSE`);
      if (row.activeDebt > 0) {
        subParts.push(`Debt ${formatMoney(row.activeDebt, edition.currency)}`);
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
            : asset.groupLabel === 'Utility'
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
        const buildText =
          asset.ownershipStatus === 'mortgaged'
            ? 'Mortgaged'
            : asset.hasHotel
              ? 'Hotel'
              : asset.houses > 0
                ? `${asset.houses} ${asset.houses === 1 ? 'House' : 'Houses'}`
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
  if (rightY + 68 <= bottomLimit) {
    rightY += 6;
    doc.setFillColor(247, 244, 238);
    doc.setDrawColor(214, 206, 190);
    doc.setLineWidth(0.7);
    doc.rect(rightColX, rightY, rightColWidth, 62, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(87, 83, 78);
    doc.text('COMPLETE EDITION INDEX', rightColX + 8, rightY + 13);

    doc.setFont('times', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(41, 37, 36);
    const indexLines = [
      'Sec. I    Front Page & Wealth Tables',
      'Sec. II   Real Estate & Development Desk',
      'Sec. III  Loans, Credit & Bilateral Treaties',
      'Sec. IV   Central Bank Treasury & Transfers',
    ];
    indexLines.forEach((line, i) => {
      doc.text(line, rightColX + 8, rightY + 25 + i * 9.5);
    });
    rightY += 66;
  }

  const maxFrontY = Math.min(bottomLimit, Math.max(leftY, rightY));
  drawVerticalRule(doc, frontDividerX, gridTopY, maxFrontY, 0.6, [214, 206, 190]);

  // =========================================================================
  // PAGES 2+: ALL STRUCTURED DESK SECTIONS (II, III, IV) IN 2-COLUMN A4
  // =========================================================================
  const realEstateArticles = edition.allArticles.filter(
    (a) => a.beat === 'real_estate'
  );
  const capitalLoanArticles = edition.allArticles.filter(
    (a) => a.beat === 'capital_loans'
  );
  const treasuryArticles = edition.allArticles.filter(
    (a) => a.beat === 'transfers_treasury'
  );

  const deskSections: DeskSectionSpec[] = [
    {
      roman: 'SECTION II',
      title: 'REAL ESTATE & DEVELOPMENT DESK',
      subtitle:
        'Title deed closings, residential builds, luxury hotels, mortgages, and monopoly watches.',
      accentRgb: [20, 83, 45],
      articles: realEstateArticles,
      emptyHeadline: 'Deed Registry Awaits First Closing',
      emptyBody:
        'All 28 title deeds currently remain untouched in the Bank vault. Property purchases, transfers, mortgages, and hotel completions will file under this desk automatically.',
      photos: [
        { meta: EDITORIAL_IMAGES.luxury_hotel, figureNum: 2 },
        { meta: EDITORIAL_IMAGES.global_airport, figureNum: 3 },
      ],
    },
    {
      roman: 'SECTION III',
      title: 'LOANS, CREDIT & TREATIES DESK',
      subtitle:
        'Central Bank financing lines, peer-to-peer loans, interest obligations, and bilateral accords.',
      accentRgb: [30, 58, 138],
      articles: capitalLoanArticles,
      emptyHeadline: 'No Active Credit Lines or Treaties Filed',
      emptyBody: `Currently ${pulse.activeLoansCount} active loans and ${pulse.activeAgreementsCount} bilateral treaties are registered. Proposed credit terms and commercial agreements appear here as issued.`,
      photos: [],
    },
    {
      roman: 'SECTION IV',
      title: 'CENTRAL BANK TREASURY & TRANSFERS',
      subtitle:
        'Peer wire settlements, Pass GO stipends, tax levies, and official Central Bank ledger adjustments.',
      accentRgb: [154, 52, 18],
      articles: treasuryArticles,
      emptyHeadline: 'Treasury Ledger Quiet at Press Time',
      emptyBody: `Opening treasury holds ${edition.unlimitedBank ? 'unlimited liquidity' : formatMoney(edition.bankBalance, edition.currency)} alongside ${formatMoney(pulse.totalCashInFlow, edition.currency)} circulating across player accounts.`,
      photos: [{ meta: EDITORIAL_IMAGES.bank_treasury, figureNum: 4 }],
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

    // Embed editorial photos inside this section cleanly
    if (section.photos.length === 2) {
      // Place Fig. 2 in Column 0 and Fig. 3 in Column 1 for balanced editorial spread
      const pLeft = section.photos[0];
      const pRight = section.photos[1];
      const mLeft = measurePhotoBlockHeight(doc, pLeft.meta, pLeft.figureNum, deskColWidth);
      const mRight = measurePhotoBlockHeight(doc, pRight.meta, pRight.figureNum, deskColWidth);
      const maxPhotoH = Math.max(mLeft.totalHeight, mRight.totalHeight);

      if (curY + maxPhotoH > bottomLimit) {
        startFreshDeskPage(runningLabel);
      }

      const photoTopY = curY;
      const endLeftY = renderPhotoBlock(
        doc,
        pLeft.meta,
        photoDataUrls[pLeft.meta.id],
        pLeft.figureNum,
        marginX,
        photoTopY,
        deskColWidth
      );
      const endRightY = renderPhotoBlock(
        doc,
        pRight.meta,
        photoDataUrls[pRight.meta.id],
        pRight.figureNum,
        marginX + deskColWidth + colGap,
        photoTopY,
        deskColWidth
      );

      // Continue 2-column flow neatly below the two-photo spread
      const afterPhotosY = Math.max(endLeftY, endRightY) + 6;
      drawVerticalRule(
        doc,
        deskDividerX,
        photoTopY,
        afterPhotosY - 6,
        0.6,
        [214, 206, 190]
      );
      colStartY = afterPhotosY;
      col0MaxY = afterPhotosY;
      col1MaxY = afterPhotosY;
      colIndex = 0;
      curY = afterPhotosY;
    } else if (section.photos.length === 1) {
      const p = section.photos[0];
      const m = measurePhotoBlockHeight(doc, p.meta, p.figureNum, deskColWidth);
      ensureSpaceForBlock(m.totalHeight, runningLabel);
      const activeX = marginX + colIndex * (deskColWidth + colGap);
      curY = renderPhotoBlock(
        doc,
        p.meta,
        photoDataUrls[p.meta.id],
        p.figureNum,
        activeX,
        curY,
        deskColWidth
      );
      if (colIndex === 0) col0MaxY = Math.max(col0MaxY, curY);
      else col1MaxY = Math.max(col1MaxY, curY);
    }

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
        deskColWidth,
        edition.currency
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
        const needed = measureArticleHeight(doc, art, deskColWidth, edition.currency);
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
        `The Mono Chronicle · Room ${edition.roomCode} · Edition #${edition.editionNumber}`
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
  const filename = `the-mono-chronicle-${safeCode}-ed${edition.editionNumber}.pdf`;
  doc.save(filename);
  return filename;
}
