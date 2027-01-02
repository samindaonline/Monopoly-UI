import {
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getCurrentDeedRent,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import type { AppLanguage } from '../i18n/core';
import type {
  Agreement,
  BoardActivityEntry,
  BoardSpaceOverride,
  Loan,
  Player,
  PropertyColorGroup,
  RoomNotification,
  RoomSettings,
  Transaction,
} from '../types/monopoly';
import {
  applyCustomDevLabels,
  formatMoney,
  getDevelopmentLabels,
  type DevelopmentLabels,
} from './format';
import {
  calculateTableGdp,
  formatGrowthRate,
  type GdpGrowthTrend,
  type GdpRegime,
} from './gdpCalculator';

export type NewspaperBeat =
  | 'all'
  | 'real_estate'
  | 'transfers_treasury'
  | 'civic_jail';

export type ArticleBeat = Exclude<NewspaperBeat, 'all'>;

export interface NewspaperArticle {
  id: string;
  beat: ArticleBeat;
  kicker: string;
  headline: string;
  deck: string;
  body: string;
  byline: string;
  amount?: number;
  playersInvolved: string[];
  score: number;
  createdAt: number;
  isEditorialSynthesis?: boolean;
  commentary?: string;
}

export interface PlayerWealthStanding {
  rank: number;
  playerId: string;
  playerName: string;
  color: string;
  isBanker: boolean;
  isBankrupt: boolean;
  cash: number;
  propertyEquity: number;
  buildingValue: number;
  activeDebt: number;
  netWorth: number;
  deedsCount: number;
  mortgagedCount: number;
  housesCount: number;
  hotelsCount: number;
  monopolies: string[];
}

export interface TopAssetEntry {
  spaceIndex: number;
  propertyName: string;
  colorGroup: PropertyColorGroup;
  groupLabel: string;
  groupHex: string;
  ownerId: string;
  ownerName: string;
  ownershipStatus: 'owned' | 'mortgaged';
  houses: number;
  hasHotel: boolean;
  ownsFullGroup: boolean;
  activeRent: number;
  purchasePrice: number;
}

export interface NewspaperEdition {
  editionNumber: number;
  publishedAt: number;
  lang: AppLanguage;
  roomCode: string;
  roomName: string;
  newspaperName: string;
  bankerName: string;
  currency: string;
  bankBalance: number;
  unlimitedBank: boolean;
  leadStory: NewspaperArticle;
  featureStories: NewspaperArticle[];
  wireBriefs: NewspaperArticle[];
  allArticles: NewspaperArticle[];
  wealthRankings: PlayerWealthStanding[];
  topAssets: TopAssetEntry[];
  marketPulse: {
    totalMarketNetWorth: number;
    totalCashInFlow: number;
    totalActiveDebt: number;
    averageGdp: number;
    gdpRegime: GdpRegime;
    gdpCompletedRounds: number;
    gdpGrowthRatePercent: number | null;
    gdpBaselineGrowthPercent: number | null;
    gdpGrowthTrend: GdpGrowthTrend;
    peakAverageGdp: number;
    ownedDeedsCount: number;
    totalDeedsCount: number;
    mortgagedDeedsCount: number;
    remainingHouses: number;
    remainingHotels: number;
    activeAgreementsCount: number;
    activeLoansCount: number;
  };
  devLabels: DevelopmentLabels;
}

export interface BuildNewspaperParams {
  roomCode: string;
  settings: RoomSettings;
  bankBalance: number;
  players: Player[];
  transactions: Transaction[];
  loans: Loan[];
  agreements: Agreement[];
  notifications: RoomNotification[];
  spaceOverrides: Record<number, BoardSpaceOverride>;
  activityLog: BoardActivityEntry[];
  lang?: AppLanguage;
}

const PROPERTY_NOTIFICATION_TITLES = new Set([
  'Title Deed Issued',
  'Property Auction Won',
  'Auction Ended Unsold',
  'Hotel Built',
  'House Built',
  'Hotel Sold to Bank',
  'House Sold to Bank',
  'Hotel Transferred',
  'House Transferred',
  'Property Mortgaged',
  'Property Unmortgaged',
  'Property Sold to Bank',
  'Property Deed Transferred',
  'Mortgage Defaulted',
]);

function normalizePropertyNotificationTitle(
  title: string,
  devLabels: DevelopmentLabels
): string {
  if (PROPERTY_NOTIFICATION_TITLES.has(title)) return title;
  if (title === `${devLabels.majorSingular} Built`) return 'Hotel Built';
  if (title === `${devLabels.unitSingular} Built`) return 'House Built';
  if (title === `${devLabels.majorSingular} Sold to Bank`) return 'Hotel Sold to Bank';
  if (title === `${devLabels.unitSingular} Sold to Bank`) return 'House Sold to Bank';
  if (title === `${devLabels.majorSingular} Transferred`) return 'Hotel Transferred';
  if (title === `${devLabels.unitSingular} Transferred`) return 'House Transferred';
  return title;
}

function isPropertyNotificationTitle(
  title: string,
  devLabels: DevelopmentLabels
): boolean {
  if (PROPERTY_NOTIFICATION_TITLES.has(title)) return true;
  const normalized = normalizePropertyNotificationTitle(title, devLabels);
  return PROPERTY_NOTIFICATION_TITLES.has(normalized);
}

const JAIL_NOTIFICATION_TITLES = new Set([
  'Go to Jail',
  'Go to Jail Card',
  'Sent to Jail',
  'Escaped Jail',
  'Paid Jail Bail',
  'Released from Jail',
  'Get Out of Jail Free',
  'Jail Card Transferred',
]);

const GDP_NOTIFICATION_TITLES = new Set([
  'Higher GDP Report',
  'Low GDP Report',
]);

const DEAL_NOTIFICATION_TITLES = new Set([
  'Trade Activated',
  'Trade Completed',
  'Deal Agreed',
  'Deal Settled',
]);

const BANKRUPTCY_NOTIFICATION_TITLES = new Set([
  'Player Declared Bankrupt',
]);

const LOAN_DEFAULT_NOTIFICATION_TITLES = new Set([
  'Bank Loan Defaulted',
  'Player Loan Defaulted',
  'Loan Settled via Building Sale',
]);

const COLOR_GROUP_SI_LABELS: Record<PropertyColorGroup, string> = {
  brown: 'දුඹුරු',
  light_blue: 'ලා නිල්',
  pink: 'දම්',
  orange: 'තැඹිලි',
  red: 'රතු',
  yellow: 'කහ',
  green: 'කොළ',
  dark_blue: 'තද නිල්',
  railroad: 'ගුවන්තොටුපළ',
  utility: 'උපයෝගිතා',
};

function getColorGroupDisplayLabel(
  group: PropertyColorGroup,
  lang: AppLanguage
): string {
  if (lang === 'si') {
    return COLOR_GROUP_SI_LABELS[group] || COLOR_GROUP_META[group].label;
  }
  return COLOR_GROUP_META[group].label;
}

function pickTemplate(seed: string, templates: string[]): string {
  if (templates.length === 0) return '';
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = Math.abs(hash) % templates.length;
  return templates[index];
}

function extractLeadingActor(message: string, players: Player[]): string | null {
  const trimmed = (message || '').trim();
  const sorted = [...players].sort((a, b) => b.name.length - a.name.length);
  for (const player of sorted) {
    if (player.name && trimmed.toLowerCase().startsWith(player.name.toLowerCase())) {
      return player.name;
    }
  }
  const match = trimmed.match(
    /^(.+?)\s+(?:landed|drew|was|rolled|used|paid|sent|mortgaged|unmortgaged|sold|won|formally|agreed|built|bought|activated|completed|transferred|defaulted)\b/i
  );
  return match ? match[1].trim() : null;
}

function extractMentionedPlayers(message: string, players: Player[]): string[] {
  const lower = (message || '').toLowerCase();
  return players
    .filter((p) => p.name && lower.includes(p.name.toLowerCase()))
    .map((p) => p.name);
}

function extractMentionedPropertyName(
  message: string,
  spaceOverrides: Record<number, BoardSpaceOverride>
): string | null {
  const text = (message || '').trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  // Check active theme names first (longest match wins), then default names mapped back to active theme
  const candidates: Array<{ matchLower: string; resolved: string }> = [];
  for (const space of MONOPOLY_GLOBAL_SPACES) {
    const activeName = (spaceOverrides[space.index]?.name || space.name || '').trim();
    if (activeName.length >= 3) {
      candidates.push({ matchLower: activeName.toLowerCase(), resolved: activeName });
    }
    if (space.name && space.name.trim().toLowerCase() !== activeName.toLowerCase()) {
      candidates.push({
        matchLower: space.name.trim().toLowerCase(),
        resolved: activeName || space.name.trim(),
      });
    }
  }
  candidates.sort((a, b) => b.matchLower.length - a.matchLower.length);
  for (const cand of candidates) {
    if (lower.includes(cand.matchLower)) {
      return cand.resolved;
    }
  }
  return null;
}

function resolveSpaceDisplayName(
  spaceIndex: number | undefined,
  spaceOverrides: Record<number, BoardSpaceOverride>,
  chanceDeckName: string,
  chestDeckName: string,
  fallback?: string
): string | null {
  if (typeof spaceIndex !== 'number') return fallback || null;
  const space = MONOPOLY_GLOBAL_SPACES.find((s) => s.index === spaceIndex);
  if (!space) return fallback || null;
  const overrideName = spaceOverrides[spaceIndex]?.name?.trim();
  if (overrideName) return overrideName;
  if (space.type === 'chance') return chanceDeckName;
  if (space.type === 'community_chest') return chestDeckName;
  return space.name || fallback || null;
}

function isPropertyRelatedTransaction(
  tx: Transaction,
  devLabels?: DevelopmentLabels
): boolean {
  const note = (tx.note || '').trim();
  const unitS = devLabels?.unitSingular || 'House';
  const majorS = devLabels?.majorSingular || 'Hotel';
  return (
    note.startsWith('Mortgaged ') ||
    note.startsWith('Unmortgaged ') ||
    note.startsWith('Auction Won: ') ||
    note.startsWith('Bought Title Deed: ') ||
    note.startsWith('Title Deed: ') ||
    note === 'Paid Jail bail' ||
    (note.startsWith('Sold ') && note.endsWith(' to Bank')) ||
    (note.startsWith('Sold ') &&
      (note.includes('House on ') ||
        note.includes('Hotel on ') ||
        note.includes(`${unitS} on `) ||
        note.includes(`${majorS} on `))) ||
    note.startsWith('House #') ||
    note.startsWith('Hotel on ') ||
    note.startsWith(`${unitS} #`) ||
    note.startsWith(`${majorS} on `)
  );
}

const MILESTONE_STEP = 10000;

function getBeatLabel(beat: ArticleBeat, lang: AppLanguage): string {
  if (lang === 'si') {
    switch (beat) {
      case 'real_estate':
        return 'දේපළ වෙළඳපොළ අංශය';
      case 'transfers_treasury':
        return 'භාණ්ඩාගාර සහ වෙළඳපොළ අංශය';
      case 'civic_jail':
        return 'සිවිල් සහ අධිකරණ අංශය';
    }
  }
  switch (beat) {
    case 'real_estate':
      return 'Real Estate Desk';
    case 'transfers_treasury':
      return 'Treasury & Markets Desk';
    case 'civic_jail':
      return 'Civic & Courts Desk';
  }
}

function buildPropertyArticleFromNotification(
  ntf: RoomNotification,
  currency: string,
  players: Player[],
  isDistressSale: boolean,
  lowCashThreshold: number,
  spaceOverrides: Record<number, BoardSpaceOverride>,
  lang: AppLanguage,
  devLabels: DevelopmentLabels
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const actor = extractLeadingActor(ntf.message || '', players);
  const actorPlayer = actor ? players.find((p) => p.name === actor) : undefined;
  const propName = extractMentionedPropertyName(ntf.message || '', spaceOverrides);
  const canonicalTitle = normalizePropertyNotificationTitle(ntf.title, devLabels);
  const siUnitS = devLabels.hasCustomUnit ? devLabels.unitSingular : 'නිවස';
  const siUnitP = devLabels.hasCustomUnit ? devLabels.unitPlural : 'නිවාස';
  const siMajorS = devLabels.hasCustomMajor ? devLabels.majorSingular : 'හෝටලය';

  if (lang === 'si') {
    const actorLabel = actor || 'ආයෝජකයා';
    const propLabel = propName || 'දේපළ';
    let kicker = 'දේපළ වෙළඳපොළ';
    let headline = ntf.title;
    let deck = ntf.message;
    let body = ntf.message;
    let score = 70;
    let commentary: string | undefined;

    switch (canonicalTitle) {
      case 'Hotel Built': {
        kicker = 'මහා සංවර්ධන';
        headline = amountStr
          ? pickTemplate(seed, [
              `${propLabel} හි ${amountStr}ක නව ${siMajorS} විවෘත වේ`,
              `${actorLabel} ${propLabel} මත ${amountStr}ට ${siMajorS} ඉදිකරයි`,
              `නව ${siMajorS} සමඟ ${propLabel} කුලී අගය උපරිමයට (${amountStr})`,
            ])
          : `${actorLabel} ${propLabel} මත නව ${siMajorS} ඉදිකරයි`;
        deck = `${actorLabel} විසින් ${propLabel} හි ${siUnitP} 4 ${siMajorS} බවට උසස් කරන ලදී${amountStr ? ` (${amountStr})` : ''}.`;
        body = `${actorLabel} ${propLabel} මත නව ${siMajorS} ඉදිකරමින් ${siUnitP} 4 බැංකු තොගයට ආපසු ලබා දුන්නේය. මෙමඟින් අදාළ දේපළ සඳහා උපරිම කුලී ගාස්තු සක්‍රීය වේ.`;
        score = 96;
        if (actorPlayer && (actorPlayer.balance ?? 0) < lowCashThreshold) {
          commentary = `පුවත්පත් සටහන: මෙම ඉදිකිරීමෙන් පසු ${actorPlayer.name} සතුව ඇති මුදල් ${formatMoney(lowCashThreshold, currency)}ට වඩා අඩුය — ඉහළ කුලියක් ගෙවීමට සිදුවුවහොත් උකස් කිරීමට සිදුවිය හැක.`;
        } else {
          commentary = `පුවත්පත් සටහන: ${siMajorS} ඉදිකිරීමෙන් උපරිම කුලී ආදායම ලැබෙන අතර බැංකුවේ ${siUnitP} 4ක් නිදහස් වේ.`;
        }
        break;
      }
      case 'House Built': {
        kicker = 'නේවාසික ව්‍යාප්තිය';
        headline = amountStr
          ? pickTemplate(seed, [
              `${propLabel} හි ${amountStr}ට නව ${siUnitS} ඉදිකෙරේ`,
              `${actorLabel} ${propLabel} සංවර්ධනය සඳහා ${amountStr}ක් ආයෝජනය කරයි`,
            ])
          : `${actorLabel} ${propLabel} මත නව ${siUnitS} ඉදිකරයි`;
        deck = `${actorLabel} ${propLabel} මත නව ${siUnitS} එක් කළේය${amountStr ? ` (${amountStr})` : ''}.`;
        body = `${actorLabel} විසින් ${propLabel} දේපළෙහි ${siUnitS} ඉදිකිරීමත් සමඟ බැංකු ${siUnitP} තොගය අඩු වී ප්‍රතිවාදී ක්‍රීඩකයන්ගේ කුලී බර ඉහළ ගොස් ඇත.`;
        score = 78;
        break;
      }
      case 'Property Deed Transferred': {
        kicker = 'පෞද්ගලික හිමිකම් මාරුව';
        headline = pickTemplate(seed, [
          `${propLabel} ඔප්පුව සෘජු සාකච්ඡාවකින් අත් මාරු වේ`,
          `${propLabel} හිමිකාරිත්වය ක්‍රීඩකයන් අතර පැවරේ`,
        ]);
        deck = `${propLabel} හිමිකම් ඔප්පුව නව හිමිකරු වෙත මාරු කරන ලදී.`;
        body = `${propLabel} ඔප්පුව ක්‍රීඩකයන් අතර සෘජුවම පැවරීම වර්ණ කාණ්ඩ ඒකාධිකාර ගොඩනැගීමේ සහ නව ඉදිකිරීම්වල පෙරනිමිත්තක් බව වෙළඳපොළ විශ්ලේෂකයෝ පවසති.`;
        score = 91;
        break;
      }
      case 'Title Deed Issued': {
        kicker = 'ඔප්පු ලේඛනාගාරය';
        headline = amountStr
          ? pickTemplate(seed, [
              `${actorLabel} ${amountStr}ට ${propLabel} ඔප්පුව ලබාගනී`,
              `${propLabel} හිමිකම් ඔප්පුව ${amountStr}කට පෞද්ගලික හිමිකාරිත්වයට`,
            ])
          : `${actorLabel} ${propLabel} ඔප්පුව ලබාගනී`;
        deck = `${actorLabel} විසින් ${propLabel} දේපළ ලියාපදිංචි කරන ලදී${amountStr ? ` (${amountStr})` : ''}.`;
        body = `බැංකු සංචිතයෙන් ${propLabel} ඔප්පුව ${actorLabel} වෙත නිල වශයෙන් නිකුත් කිරීමත් සමඟ එහි ගොඩබසින අනෙක් ක්‍රීඩකයන්ට කුලී ගෙවීම අනිවාර්ය වේ.`;
        score = 84;
        break;
      }
      case 'Property Auction Won': {
        const bidCountMatch = (ntf.message || '').match(/after\s+(\d+)\s+bids?/i);
        const bidCount = bidCountMatch ? Number(bidCountMatch[1]) : 0;
        const isBiddingWar = bidCount >= 2;
        kicker = isBiddingWar ? 'තියුණු වෙන්දේසි සටන' : 'වෙන්දේසි ප්‍රතිඵලය';
        headline = isBiddingWar && amountStr
          ? `${propLabel} වෙන්දේසිය ලංසු ${bidCount}කින් පසු ${amountStr}ට ${actorLabel} දිනාගනී`
          : amountStr
            ? `${propLabel} වෙන්දේසිය ${amountStr}ට ${actorLabel} හට හිමිවේ`
            : `${actorLabel} ${propLabel} වෙන්දේසිය ජයග්‍රහණය කරයි`;
        deck = isBiddingWar
          ? `ලංසු ${bidCount}ක තරඟයකින් අනතුරුව ${actorLabel} ${amountStr || ''}ට ${propLabel} ලබාගත්තේය.`
          : `වෙන්දේසි අවසානයේ ${actorLabel} ${propLabel} හිමිකාරිත්වය දිනාගත්තේය.`;
        body = isBiddingWar
          ? `තරඟකාරී ලංසු ${bidCount}ක් ඉදිරිපත් වීමෙන් පසු අවසන් මිටිය ${actorLabel}ගේ නමින් වැදී ${propLabel} ඔප්පුව පෞද්ගලික අතට පත් විය.`
          : `වෙන්දේසි කාලය අවසන් වීමත් සමඟ ${actorLabel} විසින් ${propLabel} හිමිකම් ඔප්පුව නිල වශයෙන් හිමිකර ගත්තේය.`;
        score = isBiddingWar ? 94 : 90;
        if (isBiddingWar) {
          commentary = `පුවත්පත් සටහන: අඛණ්ඩ ලංසු ${bidCount}ක උණුසුම් තරඟය හේතුවෙන් දේපළ වටිනාකම ඉහළ මට්ටමක රැඳුණි.`;
        }
        break;
      }
      case 'Auction Ended Unsold': {
        kicker = 'වෙන්දේසි ප්‍රතිඵලය';
        headline = `${propLabel} වෙන්දේසිය ගැනුම්කරුවෙකු නොමැතිව අවසන් වේ`;
        deck = `ලංසු නොමැති වීමෙන් ${propLabel} නැවත බැංකු තොගයේ රැඳේ.`;
        body = `වෙන්දේසිය අවසන් වන තෙක් සුදුසු ලංසුවක් නොලැබුණු බැවින් ${propLabel} ඔප්පුව ලැයිස්තු කොන්දේසි යටතේ බැංකුව සතුව පවතී.`;
        score = 74;
        break;
      }
      case 'Property Mortgaged': {
        kicker = isDistressSale ? 'ද්‍රවශීලතා අර්බුදය · හදිසි උකස' : 'ද්‍රවශීලතා පුවත්';
        headline = isDistressSale
          ? amountStr
            ? `මුදල් හිඟය මත ${actorLabel} ${propLabel} ${amountStr}ට උකස් කරයි`
            : `මුදල් අවශ්‍යතාව මත ${actorLabel} ${propLabel} උකස් කරයි`
          : amountStr
            ? `${actorLabel} ${propLabel} උකස් කර ${amountStr}ක් රැස් කරයි`
            : `${actorLabel} ${propLabel} බැංකුවට උකස් කරයි`;
        deck = `${actorLabel} ${propLabel} උකස් කිරීමෙන් මුදල් රැස් කළේය${amountStr ? ` (${amountStr})` : ''}.`;
        body = `උකස් කාලසීමාව තුළ ${propLabel} දේපළ සඳහා කුලී අය කිරීම අත්හිටුවනු ලබන අතර සම්පූර්ණ මුදල පියවන තෙක් ඉදිකිරීම් සිදු කළ නොහැක.`;
        score = isDistressSale ? 89 : 76;
        if (isDistressSale) {
          commentary = 'පුවත්පත් සටහන: අඩු මුදල් සංචිත සහ හදිසි උකස් කිරීම් ආර්ථික පීඩනයක් පෙන්නුම් කරයි — උකස් වට ටයිමරය කෙරෙහි අවධානය යොමු කරන්න.';
        }
        break;
      }
      case 'Mortgage Defaulted': {
        kicker = 'සින්න වීමේ දැනුම්දීම';
        headline = `උකස් කාලය අවසන්: ${propLabel} නැවත බැංකුවට සින්න වේ`;
        deck = `වට සීමාව බිංදු වීම නිසා ${actorLabel}ගේ ${propLabel} බැංකුව පවරා ගත්තේය.`;
        body = `උකස බේරීමේ වට ගණන් කිරීම අවසන් වීමත් සමඟ බැංකුව උකස් බැඳීම ඉවත් කර ${propLabel} ඔප්පුව නැවත බැංකු තොගයට ලබා ගත්තේය.`;
        score = 95;
        commentary = 'පුවත්පත් සටහන: සින්න වූ දේපළ නැවත බැංකු තොගයට පැමිණීමෙන් වර්ණ කාණ්ඩ තරඟය නැවත විවෘත වේ.';
        break;
      }
      case 'Property Unmortgaged': {
        kicker = 'උකස බේරීම';
        headline = amountStr
          ? `${actorLabel} ${amountStr} ගෙවා ${propLabel} උකසෙන් නිදහස් කරගනී`
          : `${actorLabel} ${propLabel} උකස බේරා ගනී`;
        deck = `${propLabel} මත කුලී අය කිරීම වහාම යථා තත්ත්වයට පත් විය.`;
        body = `බැංකුවට අදාළ උකස් මුදල සහ පොලිය පියවීමෙන් පසු ${propLabel} නැවත කුලී ලැබෙන සක්‍රීය දේපළක් බවට පත්විය.`;
        score = 74;
        break;
      }
      case 'Property Sold to Bank': {
        kicker = isDistressSale ? 'හදිසි විකිණීම' : 'වත්කම් විකිණීම';
        headline = amountStr
          ? `${actorLabel} ${propLabel} ඔප්පුව ${amountStr}ට බැංකුවට විකුණයි`
          : `${actorLabel} ${propLabel} ඔප්පුව බැංකුවට ආපසු දෙයි`;
        deck = `${propLabel} නැවත බැංකු ඔප්පු තොගයට එක් විය.`;
        body = `${actorLabel} විසින් ${propLabel} ඔප්පුව බැංකුවට විකුණා දැමීමත් සමඟ එය නැවත ඕනෑම ක්‍රීඩකයෙකුට මිලදී ගැනීමට විවෘත විය.`;
        score = isDistressSale ? 88 : 82;
        break;
      }
      case 'Hotel Sold to Bank':
      case 'House Sold to Bank': {
        const isHotel = canonicalTitle === 'Hotel Sold to Bank';
        kicker = isDistressSale ? 'ද්‍රවශීලතා පීඩනය' : 'ඉදිකිරීම් විකිණීම';
        headline = amountStr
          ? `${actorLabel} ${propLabel} හි ${isHotel ? siMajorS : siUnitS} ${amountStr}ට බැංකුවට විකුණයි`
          : `${actorLabel} ${propLabel} හි ${isHotel ? siMajorS : siUnitS} බැංකුවට විකුණයි`;
        deck = `${isHotel ? siMajorS : siUnitS} විකිණීමෙන් ${amountStr || ''}ක මුදලක් රැස් කෙරිණි.`;
        body = `බැංකුවට 50% වටිනාකමින් ආපසු විකුණූ ඉදිකිරීම් නිසා බැංකු සංචිතයේ ගොඩනැගිලි තොගය නැවත ඉහළ ගොස් ඇත.`;
        score = isDistressSale ? 87 : 72;
        if (isDistressSale) {
          commentary = `පුවත්පත් සටහන: අඩ මිලට ඉදිකිරීම් විකිණීම මුදල් අවශ්‍යතාවයේ සලකුණකි — නිදහස් වූ ${siUnitP} අනෙක් ඉදිකිරීම්කරුවන්ට ප්‍රයෝජනවත් වේ.`;
        }
        break;
      }
      case 'Hotel Transferred':
      case 'House Transferred': {
        const isHotel = canonicalTitle === 'Hotel Transferred';
        kicker = 'සෘජු ඉදිකිරීම් හුවමාරුව';
        headline = `${propLabel} වෙත ${isHotel ? siMajorS : siUnitS} සෘජුව පැවරේ`;
        deck = `ක්‍රීඩකයන් අතර සෘජු ගනුදෙනුවකින් ${isHotel ? siMajorS : siUnitS} මාරු විය.`;
        body = `බැංකු වෙන්දේසියෙන් පිටත සෘජුවම ඉදිකිරීම් හුවමාරු වීමෙන් අදාළ කලාපයේ කුලී බලය වෙනස් වී ඇත.`;
        score = 86;
        break;
      }
    }

    return {
      id: `ntf-${ntf.id}`,
      beat: 'real_estate',
      kicker,
      headline,
      deck,
      body,
      byline: getBeatLabel('real_estate', lang),
      amount,
      playersInvolved: actor ? [actor] : [],
      score,
      createdAt: ntf.createdAt,
      commentary,
    };
  }

  let kicker = 'Property Market';
  let headline = ntf.title;
  const deck = ntf.message;
  let body = ntf.message;
  let score = 70;
  let commentary: string | undefined;

  switch (canonicalTitle) {
    case 'Hotel Built': {
      kicker = 'Grand Development';
      headline = amountStr
        ? pickTemplate(seed, [
            `Luxury Hotel Opens Following ${amountStr} Capital Outlay`,
            `${amountStr} Flagship Hotel Raises the Stakes Across the Block`,
            `Skyline Shift: New Hotel Debuts After ${amountStr} Build`,
            `Peak Hospitality Arrives With ${amountStr} Hotel Completion`,
          ])
        : pickTemplate(seed, [
            'Flagship Hotel Completion Reshapes Local Rent Schedule',
            'Developer Elevates Block to Peak Hotel Tariffs',
            'New Hotel Towers Over Competing City Holdings',
          ]);
      body = `${ntf.message} By returning four residential houses back to the Bank inventory, ownership locks in peak hospitality rental tariffs across the block.`;
      score = 96;
      if (actorPlayer && (actorPlayer.balance ?? 0) < lowCashThreshold) {
        commentary = `Desk Note: ${actorPlayer.name} holds under ${formatMoney(lowCashThreshold, currency)} in cash reserves after this upgrade—one heavy rent landing could trigger a quick mortgage.`;
      } else {
        commentary = 'Desk Note: Hotel upgrades maximize per-landing rent while freeing four houses back to the Bank supply for rival builders.';
      }
      break;
    }
    case 'House Built': {
      kicker = 'Residential Expansion';
      headline = amountStr
        ? pickTemplate(seed, [
            `New Residential Construction Priced at ${amountStr}`,
            `Housing Stock Tightens After ${amountStr} Build`,
            `Developer Adds Fresh Residential Unit for ${amountStr}`,
          ])
        : pickTemplate(seed, [
            'Developer Expands Housing Stock on Monopoly Holding',
            'New Residential Build Lifts District Rent Pressure',
            'Fresh Construction Deepens Owner Leverage',
          ]);
      body = `${ntf.message} Additional residential capacity tightens housing supply at the Bank while raising landing costs for rival investors.`;
      score = 78;
      break;
    }
    case 'Property Deed Transferred': {
      kicker = 'Private Acquisition';
      headline = pickTemplate(seed, [
        'Private Title Deed Changes Hands in Direct Negotiation',
        'Backroom Closing: Deed Shifts Between Active Portfolios',
        'Direct Transfer Alters Color-Group Balance Across the Table',
      ]);
      body = `${ntf.message} Market observers note that direct player-to-player deed transfers frequently precede color-group consolidation and new building sprees.`;
      score = 91;
      break;
    }
    case 'Title Deed Issued': {
      kicker = 'Deed Registry';
      headline = amountStr
        ? pickTemplate(seed, [
            `Treasury Issues New Title Deed in ${amountStr} Closing`,
            `Fresh Parcel Claimed From Bank Vault for ${amountStr}`,
            `${amountStr} Registry Filing Moves Another Deed Off the Stack`,
          ])
        : pickTemplate(seed, [
            'Bank Treasury Assigns Title Deed to Active Portfolio',
            'New Deed Enters Private Hands at the Registry',
            'Bank Stack Shrinks Following Latest Deed Closing',
          ]);
      body = `${ntf.message} With the deed formally recorded in the registry, rival players landing on the parcel now face direct rent obligations.`;
      score = 84;
      break;
    }
    case 'Property Auction Won': {
      const bidCountMatch = (ntf.message || '').match(/after\s+(\d+)\s+bids?/i);
      const bidCount = bidCountMatch ? Number(bidCountMatch[1]) : 0;
      const isBiddingWar = bidCount >= 2;
      kicker = isBiddingWar ? 'Bidding War Result' : 'Auction Result';
      headline = isBiddingWar && amountStr
        ? pickTemplate(seed, [
            `Bidding War Ends: Deed Hammers at ${amountStr} After ${bidCount} Bids`,
            `${bidCount}-Bid Floor Battle Closes at ${amountStr}`,
            `Heated Auction Decides Ownership in ${bidCount} Rounds (${amountStr})`,
            `Hammer Drops at ${amountStr} After ${bidCount} Contested Bids`,
          ])
        : amountStr
          ? pickTemplate(seed, [
              `Final Auction Result: Deed Sold for ${amountStr}`,
              `Gavel Falls on ${amountStr} Winning Auction Bid`,
              `Competitive Closing Awards Deed at ${amountStr}`,
            ])
          : pickTemplate(seed, [
              'Final Auction Result: Title Deed Awarded to High Bidder',
              'Floor Bidding Concludes With New Deed Owner',
              'Auction Hammer Settles Disputed Property Ownership',
            ]);
      body = isBiddingWar
        ? `${ntf.message} Intermediate floor bids were condensed for clarity—${bidCount} competing offers drove the final hammer price before ownership settled into private hands.`
        : `${ntf.message} After floor bidding closed, the final hammer settled ownership directly into private hands.`;
      score = isBiddingWar ? 94 : 90;
      if (isBiddingWar) {
        commentary = `Desk Note: Sustained ${bidCount}-bid tension kept pricing active without cluttering the feed with intermediate offers.`;
      }
      break;
    }
    case 'Auction Ended Unsold': {
      kicker = 'Auction Result';
      headline = pickTemplate(seed, [
        'Final Auction Result: Property Closes Without Buyer',
        'No Takers on Floor as Deed Returns to Bank Stack',
        'Auction Bell Rings Quietly With Zero Winning Bids',
      ]);
      body = `${ntf.message} With no qualifying bid accepted before the close, the Title Deed stays in the Central Bank stack at list terms.`;
      score = 74;
      break;
    }
    case 'Property Mortgaged': {
      kicker = isDistressSale ? 'Liquidity Crisis · Fire Sale' : 'Liquidity Watch';
      headline = isDistressSale
        ? amountStr
          ? pickTemplate(seed, [
              `Fire Sale Watch: Deed Mortgaged for ${amountStr} Cash Relief`,
              `Cash Crunch Forces ${amountStr} Mortgage Under Pressure`,
              `Liquidity Squeeze Triggers ${amountStr} Emergency Mortgage`,
            ])
          : pickTemplate(seed, [
              'Fire Sale Watch: Owner Mortgages Deed to Stay Solvent',
              'Cash Crunch Forces Emergency Mortgage Filing',
              'Distress Liquidity Move Suspends Rent on Key Deed',
            ])
        : amountStr
          ? pickTemplate(seed, [
              `Owner Raises ${amountStr} Liquidity via Deed Mortgage`,
              `Short-Term Cash Move: ${amountStr} Raised on Property Lien`,
              `Balance Sheet Shifted via ${amountStr} Bank Mortgage`,
            ])
          : 'Property Placed Under Bank Mortgage';
      body = `${ntf.message} While under mortgage, rental collections on the parcel are suspended until full principal is repaid to the Bank.`;
      score = isDistressSale ? 89 : 76;
      if (isDistressSale) {
        commentary = 'Desk Note: Rapid asset pledges or thin cash reserves signal acute balance-sheet strain—watch mortgage countdown rounds closely.';
      }
      break;
    }
    case 'Mortgage Defaulted': {
      kicker = 'Foreclosure Notice';
      headline = pickTemplate(seed, [
        'Foreclosure Notice: Defaulted Deed Seized Back by Bank',
        'Mortgage Clock Expires—Property Reverts to Bank Reserve',
        'Bank Reclaims Defaulted Collateral After Missed Redemption',
        'Foreclosure Filed as Unpaid Mortgage Hits Zero Rounds',
      ]);
      body = `${ntf.message} With the redemption countdown exhausted, the Central Bank cleared the lien and reclaimed the title deed for future acquisition.`;
      score = 95;
      commentary = 'Desk Note: Foreclosure permanently wipes out prior equity—reclaimed deeds reset the board economy and reopen competition for color groups.';
      break;
    }
    case 'Property Unmortgaged': {
      kicker = 'Debt Redemption';
      headline = amountStr
        ? pickTemplate(seed, [
            `Parcel Redeemed From Mortgage in ${amountStr} Buyback`,
            `Owner Clears Bank Lien With ${amountStr} Payoff`,
            `Rent Restored After ${amountStr} Mortgage Redemption`,
          ])
        : 'Owner Restores Full Rental Status to Redeemed Deed';
      body = `${ntf.message} Clearing the Bank lien immediately restores active rent collection and future development eligibility.`;
      score = 74;
      break;
    }
    case 'Property Sold to Bank': {
      kicker = isDistressSale ? 'Liquidity Crisis · Fire Sale' : 'Asset Liquidation';
      headline = amountStr
        ? pickTemplate(seed, [
            `Title Deed Returned to Bank Stack for ${amountStr}`,
            `Portfolio Trimmed: Deed Liquidated Back for ${amountStr}`,
            `Bank Buys Back Deed in ${amountStr} Cash Settlement`,
          ])
        : 'Owner Divests Title Deed Back to Bank Reserve';
      body = `${ntf.message} The deed re-enters the open Bank stack and becomes available for future acquisition across the table.`;
      score = isDistressSale ? 88 : 82;
      break;
    }
    case 'Hotel Sold to Bank':
    case 'House Sold to Bank': {
      kicker = isDistressSale ? 'Liquidity Crisis · Fire Sale' : 'De-Development';
      headline = isDistressSale
        ? amountStr
          ? pickTemplate(seed, [
              `Fire Sale: Building Liquidated for ${amountStr} Emergency Cash`,
              `Forced Downgrade Releases ${amountStr} From Property Portfolio`,
              `Cash Squeeze Strips Building Stock in ${amountStr} Buyback`,
            ])
          : pickTemplate(seed, [
              'Fire Sale: Structures Sold Back to Cover Obligations',
              'Emergency De-Development Releases Building Inventory',
              'Owner Dismantles Upgrades Under Liquidity Pressure',
            ])
        : amountStr
          ? pickTemplate(seed, [
              `Building Liquidated Back to Bank for ${amountStr}`,
              `Developer Releases Structure to Vault for ${amountStr}`,
              `Vertical Assets Trimmed in ${amountStr} Bank Buyback`,
            ])
          : 'Developer Trims Structural Inventory to Raise Cash';
      body = `${ntf.message} Released structures replenish the Bank's finite building pool, easing scarcity for competing developers.`;
      score = isDistressSale ? 87 : 72;
      if (isDistressSale) {
        commentary = 'Desk Note: Selling buildings back at half cost is a classic distress signal—released units immediately ease Bank supply constraints.';
      }
      break;
    }
    case 'Hotel Transferred':
    case 'House Transferred': {
      kicker = 'Structural Deal';
      headline = pickTemplate(seed, [
        `${ntf.title} Between Competing Portfolios`,
        `Private Upgrade Swap: ${ntf.title} Recorded`,
        `Direct Deal Shifts Vertical Density (${ntf.title})`,
      ]);
      body = `${ntf.message} Shifting vertical structures directly between estates alters rental leverage without passing through the Bank auction.`;
      score = 86;
      break;
    }
  }

  return {
    id: `ntf-${ntf.id}`,
    beat: 'real_estate',
    kicker,
    headline,
    deck,
    body,
    byline: getBeatLabel('real_estate', lang),
    amount,
    playersInvolved: actor ? [actor] : [],
    score,
    createdAt: ntf.createdAt,
    commentary,
  };
}

function buildDealArticleFromNotification(
  ntf: RoomNotification,
  currency: string,
  players: Player[],
  lang: AppLanguage
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const isSettled = ntf.title === 'Trade Completed' || ntf.title === 'Deal Settled';
  const involved = extractMentionedPlayers(ntf.message || '', players);

  if (lang === 'si') {
    const partyLabel = involved.length >= 2 ? `${involved[0]} සහ ${involved[1]}` : involved[0] || 'ක්‍රීඩකයන්';
    return {
      id: `ntf-${ntf.id}`,
      beat: 'transfers_treasury',
      kicker: isSettled ? 'හුවමාරුව සම්පූර්ණයි' : 'හුවමාරුව ක්‍රියාත්මකයි',
      headline: isSettled
        ? amountStr
          ? `${partyLabel} අතර හුවමාරුව ${amountStr}කින් අවසන් වේ`
          : `${partyLabel} අතර සක්‍රීය හුවමාරුව සම්පූර්ණ කෙරේ`
        : amountStr
          ? `${partyLabel} අතර ${amountStr} මුදල් වගන්තියක් සමඟ හුවමාරුවක් අත්සන් වේ`
          : `${partyLabel} අතර නව දේපළ සහ මුදල් හුවමාරුවක් ක්‍රියාත්මක වේ`,
      deck: isSettled
        ? `${partyLabel} සියලු කොන්දේසි සම්පූර්ණ කර හුවමාරුව අවසන් කළේය.`
        : `${partyLabel} එකඟ වූ හුවමාරුව වහාම බලාත්මක විය${amountStr ? ` (${amountStr})` : ''}.`,
      body: isSettled
        ? `${partyLabel} අතර පැවති හුවමාරුවේ සියලුම වගකීම් පියවා නිල වශයෙන් අවසන් කරන ලදී.`
        : `${partyLabel} දෙපාර්ශවයේම අනුමැතියෙන් ක්‍රියාත්මක වූ හුවමාරුව යටතේ අදාළ හිමිකම් ඔප්පු සහ මුදල් ශේෂයන් වහාම යාවත්කාලීන විය.`,
      byline: getBeatLabel('transfers_treasury', lang),
      amount,
      playersInvolved: involved,
      score: isSettled ? 83 : 86,
      createdAt: ntf.createdAt,
      commentary: !isSettled
        ? 'පුවත්පත් සටහන: හුවමාරු කළ ඔප්පු සහ මුදල් ශේෂයන් ඉදිරි වට කිහිපයේදී වර්ණ කාණ්ඩ බලතුලනය වෙනස් කරන ආකාරය නිරීක්ෂණය කරන්න.'
        : undefined,
    };
  }

  return {
    id: `ntf-${ntf.id}`,
    beat: 'transfers_treasury',
    kicker: isSettled ? 'Trade Completed' : 'Trade Executed',
    headline: isSettled
      ? amountStr
        ? pickTemplate(seed, [
            `Trade Fulfilled: Multi-Term Exchange Closes at ${amountStr}`,
            `Final Settlement Reached on Table Trade (${amountStr})`,
            `Active Trade Concludes With ${amountStr} Settlement`,
          ])
        : pickTemplate(seed, [
            'Table Trade Fulfilled and Formally Closed',
            'Active Player Trade Reaches Completion',
            'Parties Close Out Final Terms of Private Trade',
          ])
      : amountStr
        ? pickTemplate(seed, [
            `Trade Sealed: Private Exchange Carries ${amountStr} Cash Term`,
            `New Player Trade Activated With ${amountStr} Stake`,
            `Table Trade Executed Across ${amountStr} Settlement Term`,
          ])
        : pickTemplate(seed, [
            'Trade Sealed: Players Activate Mutual Exchange',
            'Private Trade Executed Between Active Portfolios',
            'New Table Trade Transfers Deeds & Terms Across Portfolios',
          ]),
    deck: ntf.message,
    body: isSettled
      ? `${ntf.message} With every remaining obligation satisfied, the trade moved off the active ledger.`
      : `${ntf.message} Executed trades update deed ownership and cash balances across the table immediately.`,
    byline: getBeatLabel('transfers_treasury', lang),
    amount,
    playersInvolved: involved,
    score: isSettled ? 83 : 86,
    createdAt: ntf.createdAt,
    commentary: !isSettled
      ? 'Desk Note: Watch how swapped title deeds and cash settlements reshape monopoly pressure over the next few turns.'
      : undefined,
  };
}

function buildBankruptcyArticleFromNotification(
  ntf: RoomNotification,
  currency: string,
  players: Player[],
  lang: AppLanguage
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const actor = extractLeadingActor(ntf.message || '', players) || (lang === 'si' ? 'ක්‍රීඩකයෙක්' : 'Contender');

  if (lang === 'si') {
    return {
      id: `ntf-${ntf.id}`,
      beat: 'transfers_treasury',
      kicker: 'බංකොලොත් ප්‍රකාශනය',
      headline: amountStr
        ? `${amountStr}ක හිඟය හමුවේ ${actor} නිල වශයෙන් බංකොලොත් භාවය ප්‍රකාශ කරයි`
        : `${actor} නිල වශයෙන් බංකොලොත් භාවය ප්‍රකාශ කර ක්‍රීඩාවෙන් ඉවත් වේ`,
      deck: `${actor}ගේ මුළු ද්‍රවශීල වත්කම්වලින් ගෙවිය යුතු ණය පියවිය නොහැකි විය.`,
      body: `මේසයේ ද්‍රවශීලතා නීති යටතේ අත ඇති මුදල්, උකස් අගයන් සහ ගොඩනැගිලි විකිණීමෙන් ලැබෙන මුදලින් වත්මන් වගකීම් පියවිය නොහැකි බැවින් ${actor} බංකොලොත් භාවය ගොනු කළේය.`,
      byline: 'මුල් පිටුව · භාණ්ඩාගාර අංශය',
      amount,
      playersInvolved: [actor],
      score: 99,
      createdAt: ntf.createdAt,
      commentary: `පුවත්පත් සටහන: ${actor} ඉවත් වීමෙන් මේසයේ තරඟකරුවන් අඩු වේ — ඉතිරි ක්‍රීඩකයන් වෙන්දේසිවලදී මුදල් සංචිත පිළිබඳව සැලකිලිමත් විය යුතුය.`,
    };
  }

  return {
    id: `ntf-${ntf.id}`,
    beat: 'transfers_treasury',
    kicker: 'Bankruptcy Filing',
    headline: amountStr
      ? pickTemplate(seed, [
          `Bankruptcy Filing: ${actor} Exits Under ${amountStr} Shortfall`,
          `${actor} Formally Declares Bankruptcy Facing ${amountStr} Due`,
          `Insolvency at the Table: ${actor} Files Bankruptcy (${amountStr})`,
          `End of the Line: ${actor} Enters Bankruptcy After ${amountStr} Crunch`,
        ])
      : pickTemplate(seed, [
          `Bankruptcy Filing: ${actor} Formally Exits Active Play`,
          `${actor} Declares Insolvency Under Unpayable Obligations`,
          `Table Shake-Up as ${actor} Enters Self-Declared Bankruptcy`,
        ]),
    deck: ntf.message,
    body: `${ntf.message} Under table solvency rules, self-declared bankruptcy is unlocked strictly when a player's maximum liquidatable cash, unmortgaged mortgage values, building refunds, and active receivables cannot cover current obligations.`,
    byline: 'Front Page · Treasury Desk',
    amount,
    playersInvolved: [actor],
    score: 99,
    createdAt: ntf.createdAt,
    commentary: `Desk Note: ${actor}'s exit narrows active competition at the table—remaining contenders should reassess cash cushions before bidding aggressively.`,
  };
}

function buildLoanDefaultArticleFromNotification(
  ntf: RoomNotification,
  currency: string,
  players: Player[],
  lang: AppLanguage,
  devLabels: DevelopmentLabels
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const actor = extractLeadingActor(ntf.message || '', players) || (lang === 'si' ? 'ණයගැතියා' : 'Borrower');
  const isBuildingSettled = ntf.title === 'Loan Settled via Building Sale';
  const isBankLoan = ntf.title === 'Bank Loan Defaulted';
  const involved = extractMentionedPlayers(ntf.message || '', players);
  const siBuildingsPhrase =
    devLabels.hasCustomUnit || devLabels.hasCustomMajor
      ? `${devLabels.unitPlural} සහ ${devLabels.majorPlural}`
      : 'නිවාස සහ හෝටල්';

  if (lang === 'si') {
    return {
      id: `ntf-${ntf.id}`,
      beat: 'transfers_treasury',
      kicker: isBuildingSettled ? 'අනිවාර්ය ගොඩනැගිලි විකිණීම' : 'ණය පැහැරහැරීමේ දැනුම්දීම',
      headline: isBuildingSettled
        ? amountStr
          ? `ගොඩනැගිලි 50%ට විකුණා ${actor} ${amountStr}ක කල් ඉකුත් ණය පියවයි`
          : `ගොඩනැගිලි විකිණීමෙන් ${actor}ගේ කල් ඉකුත් ණය පියවේ`
        : amountStr
          ? `${actor} ${amountStr}ක ${isBankLoan ? 'බැංකු' : 'ක්‍රීඩක'} ණයක් පැහැරහරී — ඇප දේපළ පවරා ගැනේ`
          : `${actor}ගේ ණය කාලසීමාව අවසන් වී ඇප දේපළ පවරා ගැනේ`,
      deck: isBuildingSettled
        ? `වර්ණ කාණ්ඩ ගොඩනැගිලි මුදලින් ණය පියවුණු බැවින් ඔප්පු ආරක්ෂා විය.`
        : `වට සීමාව බිංදු වීමෙන් පසු ඇප තැබූ ඔප්පු ${isBankLoan ? 'බැංකුව' : 'ණයහිමියා'} වෙත පැවරිණි.`,
      body: isBuildingSettled
        ? `මේසයේ පැහැරහැරීමේ නීති යටතේ වර්ණ කාණ්ඩ ${siBuildingsPhrase} 50% මිලට බැංකුවට විකිණීමෙන් ${actor}ගේ ණය සම්පූර්ණයෙන් පියවුණු අතර හිස් ඔප්පු ඔහු සතුව රැඳුණි.`
        : `ආපසු ගෙවීමේ වට කාලසීමාව අවසන් වීම නිසා නොගෙවූ මූලික මුදල සහ පොලිය පියවීමට ඇප තැබූ ඔප්පු සහ දේපළ පවරා ගන්නා ලදී.`,
      byline: getBeatLabel('transfers_treasury', lang),
      amount,
      playersInvolved: involved,
      score: isBuildingSettled ? 91 : 96,
      createdAt: ntf.createdAt,
      commentary:
        'පුවත්පත් සටහන: ණය වට ගණන් කිරීම ණය කාඩ්පත්, ඔප්පු සහ පුවරුව මත සෑම දෙනාටම පෙනේ — වට 0ට පැමිණීමට පෙර ගෙවා ඇප දේපළ රැකගන්න.',
    };
  }

  return {
    id: `ntf-${ntf.id}`,
    beat: 'transfers_treasury',
    kicker: isBuildingSettled ? 'Forced Liquidation' : 'Loan Default Notice',
    headline: isBuildingSettled
      ? amountStr
        ? pickTemplate(seed, [
            `Buildings Liquidated: ${actor} Clears ${amountStr} Overdue Loan`,
            `${actor} Avoids Deed Seizure With 50% Structure Sell-Off (${amountStr})`,
          ])
        : `Buildings Sold at 50% to Settle ${actor}'s Overdue Loan`
      : amountStr
        ? pickTemplate(seed, [
            `Loan Default Notice: ${actor} Misses ${amountStr} ${isBankLoan ? 'Bank' : 'Table'} Deadline`,
            `Collateral Seized as ${actor}'s ${amountStr} Loan Hits Zero Rounds`,
            `${isBankLoan ? 'Bank' : 'Lender'} Claims Pledged Assets on ${actor}'s ${amountStr} Default`,
          ])
        : `Loan Default Notice: ${actor}'s Overdue Obligation Enters Collateral Seizure`,
    deck: ntf.message,
    body: isBuildingSettled
      ? `${ntf.message} Under table default protection, color-group houses and hotels liquidated back to the Bank at half cost covered the overdue balance in full, keeping underlying title deeds intact.`
      : `${ntf.message} With the repayment round limit exhausted, pledged collateral and eligible holdings were seized to satisfy unpaid principal and interest.`,
    byline: getBeatLabel('transfers_treasury', lang),
    amount,
    playersInvolved: involved,
    score: isBuildingSettled ? 91 : 96,
    createdAt: ntf.createdAt,
    commentary:
      'Desk Note: Loan round countdowns are visible across active loan cards, title deeds, and board tiles—repay before hitting zero rounds to protect pledged assets.',
  };
}

function buildJailArticleFromNotification(
  ntf: RoomNotification,
  currency: string,
  players: Player[],
  lang: AppLanguage
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const actor =
    extractLeadingActor(ntf.message || '', players) ||
    (lang === 'si' ? 'ක්‍රීඩකයා' : 'Contender');

  if (lang === 'si') {
    let kicker = 'සිරගෙදර සහ අධිකරණය';
    let headline = ntf.title;
    let deck = `${actor} සම්බන්ධ සිවිල් අධිකරණ වාර්තාව.`;
    let body = ntf.message;
    let score = 84;
    const involved = extractMentionedPlayers(ntf.message || '', players);

    switch (ntf.title) {
      case 'Go to Jail': {
        kicker = 'පුවරු අත්අඩංගුව';
        headline = `${actor} #30 කොටුවට පැමිණ සිරභාරයට යයි`;
        deck = `වාරය වහාම අවසන් වී ${actor} සිරගෙදරට යොමු කෙරිණි.`;
        body = `${actor}ගේ ගමන වහාම නතර වූ අතර සමාන දාදු, ඇප ගෙවීමක් හෝ නිදහස් කාඩ්පතක් මඟින් නිදහස් වන තෙක් සිරභාරයේ රැඳී සිටී.`;
        score = 87;
        break;
      }
      case 'Go to Jail Card': {
        kicker = 'අධිකරණ කැඳවීම';
        headline = `කාඩ්පත් නියෝගයෙන් ${actor} කෙලින්ම සිරගෙදරට`;
        deck = `GO වැටුපකින් තොරව ${actor} සිරභාරයට යවන ලදී.`;
        body = `විශේෂ කාඩ්පත් නියෝගයක් මත GO පසු කිරීමකින් හෝ මුදල් ලැබීමකින් තොරව ${actor} කෙලින්ම සිරභාරයට පත් විය.`;
        score = 88;
        break;
      }
      case 'Sent to Jail': {
        kicker = 'බැංකුකරු වරෙන්තුව';
        headline = `බැංකුකරු නියෝගයෙන් ${actor} සිරභාරයට පත් කෙරේ`;
        deck = `මේස බැංකුකරු විසින් ${actor} සිරගෙදරට යොමු කරන ලදී.`;
        body = `මේසයේ බැංකුකරු විසින් ${actor} සඳහා නිල සිරභාර සටහනක් තබා ඇති අතර ඇප හෝ නිදහස ලැබෙන තෙක් ක්‍රීඩා ගමන නතර වේ.`;
        score = 88;
        break;
      }
      case 'Escaped Jail': {
        kicker = 'සිරෙන් නිදහස';
        headline = `${actor} සිරභාරයෙන් නිදහස් වී නැවත පුවරුවට එයි`;
        deck = `${actor} සාමාන්‍ය ක්‍රීඩා වටයට යළි එක් විය.`;
        body = `සිරභාරයෙන් නිදහස් වීමත් සමඟ ${actor} නැවතත් පුවරුවේ සියලු කලාප හරහා සාමාන්‍ය ගමන් අරඹා ඇත.`;
        score = 85;
        break;
      }
      case 'Paid Jail Bail': {
        kicker = 'ඇප තැන්පතුව';
        headline = amountStr
          ? `${actor} ${amountStr}ක ඇප ගෙවා සිරගෙදරින් නිදහස් වේ`
          : `${actor} නිල ඇප මුදල ගෙවා නිදහස් වේ`;
        deck = `බැංකු භාණ්ඩාගාරය ${actor}ගේ ඇප ගෙවීම පිළිගත්තේය.`;
        body = `භාණ්ඩාගාර නිලධාරීන් ඇප ගෙවීම සටහන් කර ${actor} නැවත සක්‍රීය ක්‍රීඩක තත්ත්වයට පත් කරන ලදී.`;
        score = 84;
        break;
      }
      case 'Released from Jail': {
        kicker = 'නිල නිදහස';
        headline = `බැංකුකරු ${actor} සිරභාරයෙන් නිදහස් කරයි`;
        deck = `දඩයකින් තොරව ${actor} හට නිදහස හිමිවිය.`;
        body = `බැංකු කවුළුවේ නිල අනුමැතිය මත ${actor} සිරභාරයෙන් නිදහස් වී සාමාන්‍ය ක්‍රීඩාවට එක් විය.`;
        score = 83;
        break;
      }
      case 'Get Out of Jail Free': {
        kicker = 'නිදහස් බලපත්‍රය';
        headline = `${actor} සිරෙන් නොමිලේ නිදහස් වීමේ කාඩ්පතක් ලබාගනී`;
        deck = `මෙම කාඩ්පත ඕනෑම සිරභාර අවස්ථාවක භාවිත කළ හැක.`;
        body = `සිරෙන් නිදහස් වීමේ කාඩ්පත ${actor} සතුව පවතින අතර එය භාවිත කිරීමට හෝ වෙනත් ක්‍රීඩකයෙකුට පැවරීමට හැකියාව ඇත.`;
        score = 82;
        break;
      }
      case 'Jail Card Transferred': {
        kicker = 'නිදහස් කාඩ්පත් මාරුව';
        headline = `${involved.length >= 2 ? `${involved[0]} සිට ${involved[1]} වෙත` : actor} නිදහස් කාඩ්පත පැවරේ`;
        deck = `සිරෙන් නිදහස් වීමේ කාඩ්පත නව හිමිකරු වෙත මාරු විය.`;
        body = `නිදහස් කාඩ්පත පෞද්ගලිකව පැවරීමෙන් නව හිමිකරුට ඉදිරි සිරභාර අවදානම්වලින් ආරක්ෂාව හිමිවේ.`;
        score = 81;
        break;
      }
    }

    return {
      id: `ntf-${ntf.id}`,
      beat: 'civic_jail',
      kicker,
      headline,
      deck,
      body,
      byline: getBeatLabel('civic_jail', lang),
      amount,
      playersInvolved: involved.length > 0 ? involved : [actor],
      score,
      createdAt: ntf.createdAt,
    };
  }

  let kicker = 'Jail & Courts';
  let headline = ntf.title;
  const deck = ntf.message;
  let body = ntf.message;
  let score = 84;

  switch (ntf.title) {
    case 'Go to Jail': {
      kicker = 'Board Detention';
      headline = pickTemplate(seed, [
        `${actor} Sent to Jail After Landing on Space #30`,
        `Detention Ordered: ${actor} Booked Directly Into Jail`,
        `Turn Halted as ${actor} Moves Behind Bars`,
      ]);
      body = `${ntf.message} Movement ends immediately and rent operations pause at the Jail block until release via doubles, bail, or a Get Out of Jail Free card.`;
      score = 87;
      break;
    }
    case 'Go to Jail Card': {
      kicker = 'Court Summons';
      headline = pickTemplate(seed, [
        `${actor} Ordered Straight to Jail on Card Draw`,
        `Bad Draw Sends ${actor} Directly to Detention`,
        `Surprise Writ Locks ${actor} Inside the Jail Block`,
      ]);
      body = `${ntf.message} Without passing GO or collecting stipends, the contender relocated directly to Jail pending bail or doubles.`;
      score = 88;
      break;
    }
    case 'Sent to Jail': {
      kicker = 'Banker Warrant';
      headline = pickTemplate(seed, [
        `Banker Places ${actor} Under Jail Detention`,
        `Official Warrant Confines ${actor} to Jail`,
        `Executive Order Halts ${actor}'s Board Movement`,
      ]);
      body = `${ntf.message} The table Banker formally recorded Jail custody for ${actor} until bail or pardon terms are met.`;
      score = 88;
      break;
    }
    case 'Escaped Jail': {
      kicker = 'Jail Release';
      headline = pickTemplate(seed, [
        `${actor} Walks Free From Jail`,
        `Custody Ends: ${actor} Returns to Open Play`,
        `${actor} Clears Jail and Rejoins Board Circuit`,
      ]);
      body = `${ntf.message} Released from custody, ${actor} resumes normal board turns across all districts.`;
      score = 85;
      break;
    }
    case 'Paid Jail Bail': {
      kicker = 'Bail Posted';
      headline = amountStr
        ? pickTemplate(seed, [
            `${actor} Posts ${amountStr} Bail to Clear Jail`,
            `${amountStr} Cash Bail Frees ${actor} Immediately`,
            `Treasury Accepts ${amountStr} Release Bond From ${actor}`,
          ])
        : `${actor} Posts Official Bail for Jail Release`;
      body = `${ntf.message} Treasury clerks cleared the bail settlement and restored ${actor} to active standing.`;
      score = 84;
      break;
    }
    case 'Released from Jail': {
      kicker = 'Executive Release';
      headline = `Banker Releases ${actor} From Jail`;
      body = `${ntf.message} Following official clearance from the Bank desk, ${actor} is free to continue play without detention.`;
      score = 83;
      break;
    }
    case 'Get Out of Jail Free': {
      kicker = 'Pardon Writ';
      headline = `${actor} Secures Get Out of Jail Free Card`;
      body = `${ntf.message} This transferable pardon writ may be redeemed immediately upon detention or traded privately to another contender.`;
      score = 82;
      break;
    }
    case 'Jail Card Transferred': {
      kicker = 'Pardon Transfer';
      headline = ntf.message.replace(/\.$/, '');
      body = `${ntf.message} Private custody of the Get Out of Jail Free card gives its new holder guaranteed protection against future detention.`;
      score = 81;
      break;
    }
  }

  return {
    id: `ntf-${ntf.id}`,
    beat: 'civic_jail',
    kicker,
    headline,
    deck,
    body,
    byline: getBeatLabel('civic_jail', lang),
    amount,
    playersInvolved: actor ? [actor] : [],
    score,
    createdAt: ntf.createdAt,
  };
}

function buildGdpArticleFromNotification(
  ntf: RoomNotification,
  currency: string,
  lang: AppLanguage
): NewspaperArticle {
  const isHigh = ntf.title === 'Higher GDP Report';
  const amount = ntf.amount;
  const avgStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;

  if (lang === 'si') {
    return {
      id: `ntf-${ntf.id}`,
      beat: 'transfers_treasury',
      kicker: isHigh ? 'GDP වර්ධනය' : 'GDP මන්දගාමී වීම',
      headline: isHigh
        ? avgStr
          ? `ශක්තිමත් වට නිමැවුම මත මේසයේ සාමාන්‍ය GDP ${avgStr} දක්වා ඉහළට`
          : 'මේසයේ ඉහළ GDP වර්ධනයක් වාර්තා වේ'
        : avgStr
          ? `ප්‍රවේශම් වියදම් මත මේසයේ සාමාන්‍ය GDP ${avgStr} මට්ටමේ`
          : 'මේසයේ GDP වේගය මන්දගාමී මට්ටමක',
      deck: avgStr
        ? `සම්පූර්ණ වට අනුව මේසයේ සාමාන්‍ය ආර්ථික නිමැවුම ${avgStr} ලෙස සටහන් විය.`
        : 'සම්පූර්ණ කළ වට අනුව ආර්ථික වාර්තාව නිකුත් කෙරිණි.',
      body: isHigh
        ? 'සක්‍රීය ක්‍රීඩකයන්ගේ වට ආදායම් සාමාන්‍යය මඟින් මැන බලන විට වේගවත් කුලී ගෙවීම් සහ භාණ්ඩාගාර මුදල් සංසරණය ඉහළ ආර්ථික ප්‍රසාරණයක් පෙන්නුම් කරයි.'
        : 'සම්පූර්ණ වූ ක්‍රීඩක වට හරහා අඩු කුලී ගනුදෙනු සහ ප්‍රවේශම් සහගත මුදල් භාවිතය හේතුවෙන් ආර්ථික නිමැවුම මූලික මට්ටම ආසන්නයේ පවතී.',
      byline: 'සාර්ව ආර්ථික අංශය',
      amount,
      playersInvolved: [],
      score: isHigh ? 92 : 88,
      createdAt: ntf.createdAt,
      commentary: isHigh
        ? 'පුවත්පත් සටහන: ඉහළ GDP අවධියේදී සක්‍රීය ඒකාධිකාර සහ ගොඩනැගිලි සහිත දේපළ හිමිකරුවන්ට වැඩි වාසි හිමිවේ.'
        : 'පුවත්පත් සටහන: මන්දගාමී GDP අවධියේදී හදිසි ඉහළ කුලී ගෙවීම්වලට මුහුණ දීම සඳහා මුදල් ද්‍රවශීලතාව රැකගැනීම වැදගත් වේ.',
    };
  }

  return {
    id: `ntf-${ntf.id}`,
    beat: 'transfers_treasury',
    kicker: isHigh ? 'GDP Surge' : 'GDP Slowdown',
    headline: isHigh
      ? avgStr
        ? pickTemplate(seed, [
            `Table Average GDP Climbs to ${avgStr} on Strong Round Output`,
            `Expansion Signal: Average GDP Hits ${avgStr} Across Circuits`,
            `Brisk Rent Flow Lifts Table GDP Average to ${avgStr}`,
          ])
        : 'Higher GDP Milestone Recorded Across Table Circuits'
      : avgStr
        ? pickTemplate(seed, [
            `Table Average GDP Eases to ${avgStr} in Subdued Circuit Pace`,
            `Cautious Spending Holds Average GDP Near ${avgStr}`,
            `Slower Rent Turnover Pulls Table GDP Down to ${avgStr}`,
          ])
        : 'Low GDP Pace Signals Cautious Spending Across Table',
    deck: ntf.message,
    body: isHigh
      ? `${ntf.message} Measured from total productive round inflows averaged across active contenders, aggregate table velocity reflects brisk rent settlements and treasury circulation.`
      : `${ntf.message} Averaged across completed player circuits, subdued rent collections and conservative cash flow kept aggregate round production near baseline levels.`,
    byline: 'Macroeconomic Desk',
    amount,
    playersInvolved: [],
    score: isHigh ? 92 : 88,
    createdAt: ntf.createdAt,
    commentary: isHigh
      ? 'Desk Note: Strong table-wide output favors property owners with active monopolies and developed color groups.'
      : 'Desk Note: During softer GDP phases, preserving cash liquidity cushions players against sudden high-rent landings.',
  };
}

function buildTransactionArticle(
  tx: Transaction,
  currency: string,
  lang: AppLanguage
): NewspaperArticle | null {
  if (
    tx.type === 'loan_disburse' ||
    tx.type === 'loan_repay' ||
    tx.type === 'agreement_settle' ||
    tx.type === 'peer_transfer' ||
    tx.type === 'pass_go' ||
    tx.type === 'bank_collect' ||
    isPropertyRelatedTransaction(tx)
  ) {
    return null;
  }

  const amt = formatMoney(tx.amount, currency);
  const noteSuffix = tx.note ? ` (${tx.note})` : '';

  if (lang === 'si') {
    if (tx.type === 'bank_pay') {
      return {
        id: `tx-${tx.id}`,
        beat: 'transfers_treasury',
        kicker: 'භාණ්ඩාගාර ගෙවීම',
        headline: `මහ බැංකුව ${tx.toName} හට ${amt}ක් ගෙවයි`,
        deck: tx.note ? `සටහන: ${tx.note}` : 'නිල බැංකු භාණ්ඩාගාර ගෙවීම.',
        body: `බැංකුකරු විසින් ${tx.toName} වෙත ${amt}ක භාණ්ඩාගාර ගෙවීමක් අනුමත කරන ලදී${noteSuffix}.`,
        byline: getBeatLabel('transfers_treasury', lang),
        amount: tx.amount,
        playersInvolved: [tx.toName],
        score: tx.amount >= 1500 ? 75 : 58,
        createdAt: tx.createdAt,
      };
    }

    const targetName = tx.toName === 'Bank' ? tx.fromName : tx.toName;
    return {
      id: `tx-${tx.id}`,
      beat: 'transfers_treasury',
      kicker: 'භාණ්ඩාගාර සැකසුම',
      headline: `${targetName} සඳහා බැංකු ශේෂය ${amt}කින් සැකසේ`,
      deck: tx.note ? `සටහන: ${tx.note}` : 'බැංකුකරුගේ ගිණුම් ගැළපුම.',
      body: `මේස ගිණුම් ලේඛනයේ ${amt}ක පරිපාලන ශේෂ සැකසුමක් සටහන් කෙරිණි${noteSuffix}.`,
      byline: getBeatLabel('transfers_treasury', lang),
      amount: tx.amount,
      playersInvolved: [tx.fromName, tx.toName].filter((n) => n && n !== 'Bank'),
      score: 52,
      createdAt: tx.createdAt,
    };
  }

  if (tx.type === 'bank_pay') {
    return {
      id: `tx-${tx.id}`,
      beat: 'transfers_treasury',
      kicker: 'Treasury Disbursement',
      headline: `Central Bank Releases ${amt} Payout to ${tx.toName}`,
      deck: tx.note ? `Reference: ${tx.note}` : 'Official Bank treasury distribution.',
      body: `The Banker authorized a ${amt} disbursement to ${tx.toName}${noteSuffix}.`,
      byline: getBeatLabel('transfers_treasury', lang),
      amount: tx.amount,
      playersInvolved: [tx.toName],
      score: tx.amount >= 1500 ? 75 : 58,
      createdAt: tx.createdAt,
    };
  }

  return {
    id: `tx-${tx.id}`,
    beat: 'transfers_treasury',
    kicker: 'Treasury Audit',
    headline: `Bank Ledger Adjusted for ${tx.toName === 'Bank' ? tx.fromName : tx.toName} (${amt})`,
    deck: tx.note ? `Audit memo: ${tx.note}` : 'Banker ledger reconciliation entry.',
    body: `An administrative adjustment of ${amt} was posted on the table ledger${noteSuffix}.`,
    byline: getBeatLabel('transfers_treasury', lang),
    amount: tx.amount,
    playersInvolved: [tx.fromName, tx.toName].filter((n) => n && n !== 'Bank'),
    score: 52,
    createdAt: tx.createdAt,
  };
}

export function buildNewspaperEdition(params: BuildNewspaperParams): NewspaperEdition {
  const {
    roomCode,
    settings,
    bankBalance,
    players,
    transactions,
    loans,
    agreements,
    notifications,
    spaceOverrides,
    activityLog,
    lang = 'en',
  } = params;

  const devLabels = getDevelopmentLabels(settings);
  const currency = settings?.currencySymbol || '$';
  const banker = players.find((p) => p.isBanker);
  const bankerName = banker?.name || (lang === 'si' ? 'මේස බැංකුකරු' : 'Table Banker');
  const chanceDeckName = settings?.chanceDeckName?.trim() || 'Chance';
  const chestDeckName = settings?.communityChestDeckName?.trim() || 'Community Chest';

  // 1. Compute real-estate ownership, equity, active monopolies & top assets
  const groupOwnedCounts = new Map<string, number>();
  const rawDeeds: Array<{
    space: (typeof MONOPOLY_GLOBAL_SPACES)[number];
    deed: NonNullable<ReturnType<typeof resolveSpaceDeed>>;
  }> = [];

  for (const space of MONOPOLY_GLOBAL_SPACES) {
    if (!space.defaultDeed) continue;
    const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
    if (!deed || deed.ownershipStatus === 'unowned' || !deed.ownerId) continue;
    rawDeeds.push({ space, deed });
    if (deed.ownershipStatus === 'owned') {
      const key = `${deed.ownerId}:${deed.colorGroup}`;
      groupOwnedCounts.set(key, (groupOwnedCounts.get(key) || 0) + 1);
    }
  }

  const playerPropertyStats = new Map<
    string,
    {
      propertyEquity: number;
      buildingValue: number;
      deedsCount: number;
      mortgagedCount: number;
      housesCount: number;
      hotelsCount: number;
      monopolies: Set<PropertyColorGroup>;
    }
  >();

  const topAssets: TopAssetEntry[] = [];
  let mortgagedDeedsCount = 0;

  for (const { space, deed } of rawDeeds) {
    const ownerId = deed.ownerId!;
    const stat = playerPropertyStats.get(ownerId) || {
      propertyEquity: 0,
      buildingValue: 0,
      deedsCount: 0,
      mortgagedCount: 0,
      housesCount: 0,
      hotelsCount: 0,
      monopolies: new Set<PropertyColorGroup>(),
    };

    const isMortgaged = deed.ownershipStatus === 'mortgaged';
    if (isMortgaged) mortgagedDeedsCount += 1;

    stat.deedsCount += 1;
    if (isMortgaged) stat.mortgagedCount += 1;
    stat.propertyEquity += isMortgaged ? deed.mortgageValue : deed.purchasePrice;
    stat.housesCount += deed.houses || 0;
    stat.hotelsCount += deed.hasHotel ? 1 : 0;

    if (deed.houseCost > 0) {
      stat.buildingValue += (deed.houses || 0) * deed.houseCost;
      if (deed.hasHotel) {
        stat.buildingValue += 4 * deed.houseCost + (deed.hotelCost || deed.houseCost);
      }
    }

    const ownsFullGroup =
      space.type === 'property' &&
      doesOwnerHoldFullColorGroup(deed.colorGroup, ownerId, spaceOverrides);
    if (ownsFullGroup) {
      stat.monopolies.add(deed.colorGroup);
    }
    playerPropertyStats.set(ownerId, stat);

    const ownedInGroup = groupOwnedCounts.get(`${ownerId}:${deed.colorGroup}`) || 0;
    const activeRent = getCurrentDeedRent(deed, ownedInGroup, ownsFullGroup);
    const groupMeta = COLOR_GROUP_META[deed.colorGroup];
    const ownerPlayer = players.find((p) => p.id === ownerId);

    topAssets.push({
      spaceIndex: space.index,
      propertyName: deed.propertyName,
      colorGroup: deed.colorGroup,
      groupLabel: getColorGroupDisplayLabel(deed.colorGroup, lang),
      groupHex: groupMeta.hex,
      ownerId,
      ownerName: ownerPlayer?.name || deed.ownerName || 'Owner',
      ownershipStatus: isMortgaged ? 'mortgaged' : 'owned',
      houses: deed.houses || 0,
      hasHotel: Boolean(deed.hasHotel),
      ownsFullGroup,
      activeRent,
      purchasePrice: deed.purchasePrice,
    });
  }

  topAssets.sort((a, b) => {
    if (a.ownershipStatus !== b.ownershipStatus) {
      return a.ownershipStatus === 'owned' ? -1 : 1;
    }
    if (b.activeRent !== a.activeRent) return b.activeRent - a.activeRent;
    return b.purchasePrice - a.purchasePrice;
  });

  // 2. Player Net Worth Leaderboard
  const activeDebtByPlayer = new Map<string, number>();
  let totalActiveDebt = 0;
  for (const loan of loans) {
    if (loan.status === 'active') {
      const due = Math.max(0, loan.totalDue - loan.amountRepaid);
      totalActiveDebt += due;
      activeDebtByPlayer.set(
        loan.borrowerId,
        (activeDebtByPlayer.get(loan.borrowerId) || 0) + due
      );
    }
  }

  let totalCashInFlow = 0;
  let totalMarketNetWorth = 0;

  const wealthRaw: Omit<PlayerWealthStanding, 'rank'>[] = players.map((player) => {
    const cash = player.balance ?? 0;
    totalCashInFlow += cash;
    const prop = playerPropertyStats.get(player.id);
    const activeDebt = activeDebtByPlayer.get(player.id) || 0;
    const propertyEquity = prop?.propertyEquity || 0;
    const buildingValue = prop?.buildingValue || 0;
    const netWorth = cash + propertyEquity + buildingValue - activeDebt;
    totalMarketNetWorth += netWorth;

    return {
      playerId: player.id,
      playerName: player.name,
      color: player.color,
      isBanker: player.isBanker,
      isBankrupt: player.isBankrupt,
      cash,
      propertyEquity,
      buildingValue,
      activeDebt,
      netWorth,
      deedsCount: prop?.deedsCount || 0,
      mortgagedCount: prop?.mortgagedCount || 0,
      housesCount: prop?.housesCount || 0,
      hotelsCount: prop?.hotelsCount || 0,
      monopolies: prop
        ? Array.from(prop.monopolies).map((g) =>
            lang === 'si'
              ? getColorGroupDisplayLabel(g, 'si')
              : COLOR_GROUP_META[g].label.replace(' Group', '')
          )
        : [],
    };
  });

  wealthRaw.sort((a, b) => {
    if (a.isBankrupt !== b.isBankrupt) return a.isBankrupt ? 1 : -1;
    if (b.netWorth !== a.netWorth) return b.netWorth - a.netWorth;
    return b.cash - a.cash;
  });

  const wealthRankings: PlayerWealthStanding[] = wealthRaw.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  // 3. Collect & synthesize journalistic articles
  const tableGdp = calculateTableGdp(players, transactions, settings);
  const articles: NewspaperArticle[] = [];
  const propertyNotifTimestamps: number[] = [];
  const jailNotifTimestamps: number[] = [];
  const auctionWonNotifs: Array<{ createdAt: number; amount?: number; messageLower: string }> = [];
  const auctionUnsoldNotifTimestamps: number[] = [];
  let hasGdpNotification = false;

  const lowCashThreshold = Math.max(1, settings?.passGoAmount ?? 200);
  const LIQUIDATION_CANONICAL_TITLES = new Set([
    'Property Mortgaged',
    'House Sold to Bank',
    'Hotel Sold to Bank',
    'Property Sold to Bank',
  ]);
  const liquidationEvents = notifications
    .filter((n) => LIQUIDATION_CANONICAL_TITLES.has(normalizePropertyNotificationTitle(n.title, devLabels)))
    .map((n) => ({
      actor: extractLeadingActor(n.message || '', players) || '',
      createdAt: n.createdAt,
    }));

  for (const ntf of notifications) {
    if (isPropertyNotificationTitle(ntf.title, devLabels)) {
      const canonical = normalizePropertyNotificationTitle(ntf.title, devLabels);
      let isDistressSale = false;
      if (LIQUIDATION_CANONICAL_TITLES.has(canonical)) {
        const actor = extractLeadingActor(ntf.message || '', players) || '';
        const actorPlayer = actor ? players.find((p) => p.name === actor) : undefined;
        const burstCount = actor
          ? liquidationEvents.filter(
              (ev) =>
                ev.actor === actor &&
                Math.abs(ev.createdAt - ntf.createdAt) <= 5 * 60 * 1000
            ).length
          : 0;
        isDistressSale =
          burstCount >= 2 ||
          Boolean(actorPlayer && (actorPlayer.balance ?? 0) < lowCashThreshold);
      }
      articles.push(
        buildPropertyArticleFromNotification(
          ntf,
          currency,
          players,
          isDistressSale,
          lowCashThreshold,
          spaceOverrides,
          lang,
          devLabels
        )
      );
      propertyNotifTimestamps.push(ntf.createdAt);
      if (ntf.title === 'Property Auction Won') {
        auctionWonNotifs.push({
          createdAt: ntf.createdAt,
          amount: ntf.amount,
          messageLower: (ntf.message || '').toLowerCase(),
        });
      } else if (ntf.title === 'Auction Ended Unsold') {
        auctionUnsoldNotifTimestamps.push(ntf.createdAt);
      }
    } else if (JAIL_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildJailArticleFromNotification(ntf, currency, players, lang));
      jailNotifTimestamps.push(ntf.createdAt);
    } else if (GDP_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildGdpArticleFromNotification(ntf, currency, lang));
      hasGdpNotification = true;
    } else if (DEAL_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildDealArticleFromNotification(ntf, currency, players, lang));
    } else if (BANKRUPTCY_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildBankruptcyArticleFromNotification(ntf, currency, players, lang));
    } else if (LOAN_DEFAULT_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildLoanDefaultArticleFromNotification(ntf, currency, players, lang, devLabels));
    }
  }

  // Fallback for board config / final auction / jail activityLog items (never include individual bids)
  for (const entry of activityLog) {
    const summaryLower = entry.summary.toLowerCase();
    const isIntermediateBidOrPass =
      summaryLower.includes(' bid ') ||
      summaryLower.includes(' passed on ') ||
      summaryLower.includes(' opened an auction') ||
      summaryLower.includes(' opened a live bank auction') ||
      summaryLower.includes(' declined to buy ');
    if (isIntermediateBidOrPass) continue;

    const resolvedTileName = resolveSpaceDisplayName(
      entry.targetSpaceIndex ?? entry.spaceIndex,
      spaceOverrides,
      chanceDeckName,
      chestDeckName,
      extractMentionedPropertyName(entry.summary, spaceOverrides) || undefined
    );

    if (
      summaryLower.includes('ended with no bids') ||
      summaryLower.includes('ended with no sale')
    ) {
      const hasNearUnsoldNotif = auctionUnsoldNotifTimestamps.some(
        (ts) => Math.abs(ts - entry.createdAt) < 15000
      );
      if (hasNearUnsoldNotif) continue;
      const tileLabel = resolvedTileName || (lang === 'si' ? 'දේපළ' : 'Property');
      articles.push({
        id: `log-auction-unsold-${entry.id}`,
        beat: 'real_estate',
        kicker: lang === 'si' ? 'වෙන්දේසි ප්‍රතිඵලය' : 'Auction Result',
        headline:
          lang === 'si'
            ? `${tileLabel} වෙන්දේසිය ලංසු නොමැතිව අවසන් වේ`
            : `Final Auction Result: ${entry.summary.replace(/\.$/, '')}`,
        deck:
          lang === 'si'
            ? `ලංසු නොලැබීම නිසා ${tileLabel} නැවත බැංකු තොගයේ පවතී.`
            : entry.summary,
        body:
          lang === 'si'
            ? `වෙන්දේසිය අවසන් වන තෙක් සුදුසු ලංසුවක් නොලැබුණු බැවින් ${tileLabel} ඔප්පුව මහ බැංකු තොගයේ රැඳී පවතී.`
            : `${entry.summary} With no qualifying bid accepted before the close, the Title Deed stays in the Central Bank stack at list terms.`,
        byline: getBeatLabel('real_estate', lang),
        playersInvolved: entry.actorName ? [entry.actorName] : [],
        score: 74,
        createdAt: entry.createdAt,
      });
      continue;
    }

    if (entry.kind === 'config') {
      const hasNearNotif = propertyNotifTimestamps.some(
        (ts) => Math.abs(ts - entry.createdAt) < 5000
      );
      if (hasNearNotif) continue;
      articles.push({
        id: `log-${entry.id}`,
        beat: 'real_estate',
        kicker: lang === 'si' ? 'පුවරු සටහන' : 'Board Dispatch',
        headline:
          lang === 'si'
            ? `${entry.actorName} ${resolvedTileName ? `${resolvedTileName} ` : ''}පුවරු වින්‍යාසය යාවත්කාලීන කරයි`
            : entry.summary.replace(/\.$/, ''),
        deck:
          lang === 'si'
            ? `${entry.actorName} විසින් සක්‍රීය පුවරු ලේඛනයේ සටහන් කරන ලදී.`
            : `Logged by ${entry.actorName} on the active board ledger.`,
        body:
          lang === 'si'
            ? `${entry.actorName} විසින් ${resolvedTileName ? `${resolvedTileName} ඇතුළු ` : ''}සක්‍රීය පුවරු සැකසුම් යාවත්කාලීන කරන ලදී.`
            : entry.summary,
        byline: getBeatLabel('real_estate', lang),
        playersInvolved: [entry.actorName],
        score: 70,
        createdAt: entry.createdAt,
      });
      continue;
    }

    const isJailSummary =
      summaryLower.includes('jail') &&
      !summaryLower.includes('remains in jail');
    if (isJailSummary) {
      const hasNearJailNotif = jailNotifTimestamps.some(
        (ts) => Math.abs(ts - entry.createdAt) < 5000
      );
      if (hasNearJailNotif) continue;
      articles.push({
        id: `log-jail-${entry.id}`,
        beat: 'civic_jail',
        kicker: lang === 'si' ? 'සිරගෙදර සහ අධිකරණය' : 'Jail & Courts',
        headline:
          lang === 'si'
            ? `${entry.actorName} සම්බන්ධ සිරභාර තීරණය වාර්තා වේ`
            : entry.summary.replace(/\.$/, ''),
        deck:
          lang === 'si'
            ? `${entry.actorName} සම්බන්ධ පුවරු අධිකරණ සටහන.`
            : `Logged on the board docket involving ${entry.actorName}.`,
        body:
          lang === 'si'
            ? `මේසයේ පුවරු ලේඛනයේ ${entry.actorName} පිළිබඳ සිරභාර ක්‍රියාවලියක් සටහන් කරන ලදී.`
            : entry.summary,
        byline: getBeatLabel('civic_jail', lang),
        playersInvolved: [entry.actorName],
        score: 82,
        createdAt: entry.createdAt,
      });
    }
  }

  // Ensure EVERY final won auction in the transaction ledger is reported (even after 25+ notifications)
  for (const tx of transactions) {
    const trimmedNote = (tx.note || '').trim();
    if (trimmedNote.startsWith('Auction Won: ')) {
      const rawPropertyName = trimmedNote.slice('Auction Won: '.length).trim() || 'Property Deed';
      const propertyName =
        extractMentionedPropertyName(rawPropertyName, spaceOverrides) || rawPropertyName;
      const propLower = propertyName.toLowerCase();
      const rawLower = rawPropertyName.toLowerCase();
      const hasMatchingNotif = auctionWonNotifs.some(
        (n) =>
          Math.abs(n.createdAt - tx.createdAt) < 15000 &&
          (n.amount === undefined || n.amount === tx.amount) &&
          (!n.messageLower || n.messageLower.includes(propLower) || n.messageLower.includes(rawLower))
      );
      if (!hasMatchingNotif) {
        const amt = formatMoney(tx.amount, currency);
        articles.push({
          id: `tx-auction-won-${tx.id}`,
          beat: 'real_estate',
          kicker: lang === 'si' ? 'වෙන්දේසි ප්‍රතිඵලය' : 'Auction Result',
          headline:
            lang === 'si'
              ? `${propertyName} වෙන්දේසිය ${amt}ට ${tx.fromName} දිනාගනී`
              : `Final Auction Result: ${propertyName} Sold for ${amt}`,
          deck:
            lang === 'si'
              ? `${tx.fromName} ${amt}ක ලංසුවෙන් ${propertyName} ලබාගත්තේය.`
              : `${tx.fromName} won the auction for ${propertyName} at ${amt}.`,
          body:
            lang === 'si'
              ? `සම්පූර්ණ වූ වෙන්දේසියකදී ${amt}ක ජයග්‍රාහී ලංසුවක් තබමින් ${tx.fromName} විසින් ${propertyName} ඔප්පුව හිමිකර ගන්නා ලදී.`
              : `${tx.fromName} secured ${propertyName} in a completed auction with a winning bid of ${amt}. After floor bidding closed, the final hammer settled ownership directly into private hands.`,
          byline: getBeatLabel('real_estate', lang),
          amount: tx.amount,
          playersInvolved: [tx.fromName].filter(Boolean),
          score: 90,
          createdAt: tx.createdAt,
        });
      }
      continue;
    }

    const art = buildTransactionArticle(tx, currency, lang);
    if (art) articles.push(art);
  }

  // Report Pass GO & Bank remit cumulative 10,000 milestones chronologically per player
  const chronologicalTxs = [...transactions].sort((a, b) => a.createdAt - b.createdAt);
  const passGoTotals = new Map<string, { total: number; count: number; name: string }>();
  const remitTotals = new Map<string, { total: number; count: number; name: string }>();

  for (const tx of chronologicalTxs) {
    if (tx.amount <= 0) continue;

    if (tx.type === 'pass_go') {
      const key = tx.toId || tx.toName || 'player';
      const prev = passGoTotals.get(key) || { total: 0, count: 0, name: tx.toName || 'Player' };
      const prevStep = Math.floor(prev.total / MILESTONE_STEP);
      const nextTotal = prev.total + tx.amount;
      const nextCount = prev.count + 1;
      const nextName = tx.toName || prev.name;
      const nextStep = Math.floor(nextTotal / MILESTONE_STEP);
      passGoTotals.set(key, { total: nextTotal, count: nextCount, name: nextName });

      for (let step = prevStep + 1; step <= nextStep; step += 1) {
        const milestone = step * MILESTONE_STEP;
        const milestoneStr = formatMoney(milestone, currency);
        const totalStr = formatMoney(nextTotal, currency);
        articles.push({
          id: `pass-go-milestone-${key}-${milestone}`,
          beat: 'transfers_treasury',
          kicker: lang === 'si' ? 'GO සන්ධිස්ථානය' : 'GO Milestone',
          headline:
            lang === 'si'
              ? `${nextName} මුළු GO වැටුප් ${milestoneStr} සීමාව ඉක්මවයි`
              : `${nextName} Crosses ${milestoneStr} in Total GO Collections`,
          deck:
            lang === 'si'
              ? `වාර ${nextCount}කදී ලැබුණු සමුච්චිත GO වැටුප ${totalStr}කි.`
              : `Cumulative Pass GO payouts reach ${totalStr} across ${nextCount} ${nextCount === 1 ? 'collection' : 'collections'}.`,
          body:
            lang === 'si'
              ? `මහ බැංකුවෙන් ${formatMoney(tx.amount, currency)}ක් ලබාගැනීමත් සමඟ ${nextName} මුළු GO වැටුප් ලෙස ${milestoneStr} සීමාව පසු කර ${totalStr} දක්වා ළඟා විය.`
              : `${nextName} reached the ${milestoneStr} Pass GO collection milestone after collecting ${formatMoney(tx.amount, currency)} from the Central Bank, bringing total GO payouts to ${totalStr}.`,
          byline: getBeatLabel('transfers_treasury', lang),
          amount: milestone,
          playersInvolved: [nextName],
          score: 76,
          createdAt: tx.createdAt,
        });
      }
      continue;
    }

    if (tx.type === 'bank_collect' && !isPropertyRelatedTransaction(tx, devLabels)) {
      const key = tx.fromId || tx.fromName || 'player';
      const prev = remitTotals.get(key) || { total: 0, count: 0, name: tx.fromName || 'Player' };
      const prevStep = Math.floor(prev.total / MILESTONE_STEP);
      const nextTotal = prev.total + tx.amount;
      const nextCount = prev.count + 1;
      const nextName = tx.fromName || prev.name;
      const nextStep = Math.floor(nextTotal / MILESTONE_STEP);
      remitTotals.set(key, { total: nextTotal, count: nextCount, name: nextName });

      for (let step = prevStep + 1; step <= nextStep; step += 1) {
        const milestone = step * MILESTONE_STEP;
        const milestoneStr = formatMoney(milestone, currency);
        const totalStr = formatMoney(nextTotal, currency);
        const noteSuffix = tx.note ? ` (${tx.note})` : '';
        articles.push({
          id: `remit-milestone-${key}-${milestone}`,
          beat: 'transfers_treasury',
          kicker: lang === 'si' ? 'බැංකු ගෙවීම් සන්ධිස්ථානය' : 'Remit Milestone',
          headline:
            lang === 'si'
              ? `${nextName} බැංකුවට ගෙවූ මුළු මුදල ${milestoneStr} ඉක්මවයි`
              : `${nextName} Surpasses ${milestoneStr} in Bank Remits`,
          deck:
            lang === 'si'
              ? `වාර ${nextCount}ක් පුරා මුළු බැංකු ගෙවීම් ${totalStr}කි.`
              : `Cumulative remits reach ${totalStr} across ${nextCount} ${nextCount === 1 ? 'remittance' : 'remittances'}.`,
          body:
            lang === 'si'
              ? `${formatMoney(tx.amount, currency)}ක් ගෙවීමත් සමඟ ${nextName} මහ බැංකුවට ගෙවූ මුළු මුදල ${milestoneStr} ඉක්මවා ${totalStr} දක්වා ඉහළ ගියේය${noteSuffix}.`
              : `${nextName} crossed ${milestoneStr} in cumulative remits to the Central Bank after paying ${formatMoney(tx.amount, currency)}${noteSuffix}, bringing total Bank remits to ${totalStr}.`,
          byline: getBeatLabel('transfers_treasury', lang),
          amount: milestone,
          playersInvolved: [nextName],
          score: 75,
          createdAt: tx.createdAt,
        });
      }
    }
  }

  // Report ONLY the highest-amount peer transfer in the game (most recent if tied)
  const peerTransfers = transactions.filter(
    (tx) =>
      tx.type === 'peer_transfer' &&
      tx.amount > 0 &&
      !isPropertyRelatedTransaction(tx, devLabels)
  );
  if (peerTransfers.length > 0) {
    const topTransfer = peerTransfers.reduce((best, cur) => {
      if (cur.amount > best.amount) return cur;
      if (cur.amount === best.amount && cur.createdAt > best.createdAt) return cur;
      return best;
    });
    const amt = formatMoney(topTransfer.amount, currency);
    const noteSuffix = topTransfer.note ? ` (${topTransfer.note})` : '';
    articles.push({
      id: `tx-top-transfer-${topTransfer.id}`,
      beat: 'transfers_treasury',
      kicker: lang === 'si' ? 'වාර්තාගත හුවමාරුව' : 'Record Transfer',
      headline:
        lang === 'si'
          ? `ක්‍රීඩාවේ ඉහළම හුවමාරුව: ${topTransfer.fromName}, ${topTransfer.toName} වෙත ${amt}ක් යවයි`
          : `Highest Transfer in Game: ${topTransfer.fromName} Wires ${amt} to ${topTransfer.toName}`,
      deck:
        lang === 'si'
          ? topTransfer.note
            ? `සටහන: ${topTransfer.note} · ක්‍රීඩාවේ විශාලතම ක්‍රීඩක මුදල් හුවමාරුව.`
            : 'ක්‍රීඩාවේ මෙතෙක් වාර්තා වූ විශාලතම ක්‍රීඩක මුදල් හුවමාරුව.'
          : topTransfer.note
            ? `Memo: ${topTransfer.note} · Largest player-to-player transfer recorded.`
            : 'Largest player-to-player transfer recorded in the game.',
      body:
        lang === 'si'
          ? `${topTransfer.fromName} විසින් ${topTransfer.toName} වෙත ${amt}ක් සෘජුවම යවමින් ක්‍රීඩාවේ මෙතෙක් වාර්තා වූ ඉහළම තනි මුදල් හුවමාරුව සනිටුහන් කළේය${noteSuffix}.`
          : `${topTransfer.fromName} remitted ${amt} directly to ${topTransfer.toName}${noteSuffix}, setting the highest single player-to-player transfer recorded in the game.`,
      byline: getBeatLabel('transfers_treasury', lang),
      amount: topTransfer.amount,
      playersInvolved: [topTransfer.fromName, topTransfer.toName],
      score: 91,
      createdAt: topTransfer.createdAt,
    });
  }

  // Synthesize live Monopoly Watch & Market Leader editorial pieces
  const publishedAt = Math.max(
    Date.now(),
    ...articles.map((a) => a.createdAt || 0)
  );

  const siBuildingsPhrase =
    devLabels.hasCustomUnit || devLabels.hasCustomMajor
      ? `${devLabels.unitPlural} සහ ${devLabels.majorPlural}`
      : 'නිවාස සහ හෝටල්';
  const siUnitP = devLabels.hasCustomUnit ? devLabels.unitPlural : 'නිවාස';
  const siMajorP = devLabels.hasCustomMajor ? devLabels.majorPlural : 'හෝටල්';

  for (const standing of wealthRankings) {
    if (standing.monopolies.length > 0) {
      const lowLiquidity = standing.cash < lowCashThreshold && !standing.isBankrupt;
      articles.push({
        id: `monopoly-watch-${standing.playerId}`,
        beat: 'real_estate',
        kicker: lang === 'si' ? 'ඒකාධිකාර පුවත්' : 'Monopoly Watch',
        headline:
          lang === 'si'
            ? `${standing.playerName} ${standing.monopolies.join(' සහ ')} වර්ණ කාණ්ඩ${standing.monopolies.length > 1 ? 'වල' : 'යේ'} පූර්ණ හිමිකම තහවුරු කරයි`
            : `${standing.playerName} Controls Full ${standing.monopolies.join(' & ')} Color ${standing.monopolies.length > 1 ? 'Groups' : 'Group'}`,
        deck:
          lang === 'si'
            ? `හිමි ඔප්පු ${standing.deedsCount}ක් හරහා දෙගුණ කළ මූලික කුලී සහ ගොඩනැගිලි ඉදිකිරීමේ අයිතිය සක්‍රීයයි.`
            : `Doubled base rents and vertical building rights active across ${standing.deedsCount} owned deeds.`,
        body:
          lang === 'si'
            ? `${standing.monopolies.join(' සහ ')} කලාපයේ සියලුම ඔප්පු හිමිකර ගැනීමෙන් ${standing.playerName} හට ${siBuildingsPhrase} ඉදිකිරීමේ අනන්‍ය බලය හිමිවී ඇති අතර මුළු ශුද්ධ වත්කම ${formatMoney(standing.netWorth, currency)} දක්වා ඉහළ ගොස් තිබේ.`
            : `Holding every title deed in the ${standing.monopolies.join(' and ')} district gives ${standing.playerName} exclusive construction authority for houses and hotels, pushing net worth to ${formatMoney(standing.netWorth, currency)}.`,
        byline: lang === 'si' ? 'වෙළඳපොළ විශ්ලේෂණ අංශය' : 'Market Analysis Desk',
        amount: standing.netWorth,
        playersInvolved: [standing.playerName],
        score: 94,
        createdAt: publishedAt - 1000,
        isEditorialSynthesis: true,
        commentary: lowLiquidity
          ? lang === 'si'
            ? `පුවත්පත් සටහන: අඩු මුදල් අනතුරු ඇඟවීම — පූර්ණ ඒකාධිකාරයක් සතු වුවද ${standing.playerName} අත ඇත්තේ ${formatMoney(standing.cash, currency)}ක් පමණි.`
            : `Desk Note: Low liquidity alert—${standing.playerName} owns a full monopoly while holding only ${formatMoney(standing.cash, currency)} cash on hand.`
          : standing.housesCount === 0 && standing.hotelsCount === 0
            ? lang === 'si'
              ? `පුවත්පත් සටහන: මූලික කුලී දෙගුණ වී ඇතත් තවම ${siUnitP} ඉදිකිරීම් ආරම්භ කර නැත.`
              : 'Desk Note: Base rents are doubled, though vertical building has not begun yet.'
            : undefined,
      });
    }
  }

  if (
    !hasGdpNotification &&
    tableGdp.totalRoundsCompleted > 0 &&
    (tableGdp.regime === 'high' || tableGdp.regime === 'low')
  ) {
    const isHigh = tableGdp.regime === 'high';
    const avgFormatted = formatMoney(tableGdp.averageGdp, currency);
    const activeRate = tableGdp.growthRatePercent ?? tableGdp.baselineGrowthPercent;
    const rateNote =
      activeRate !== null
        ? lang === 'si'
          ? ` (වර්ධනය ${formatGrowthRate(activeRate)})`
          : ` (${formatGrowthRate(activeRate)} growth rate)`
        : '';
    articles.push({
      id: `editorial-gdp-${tableGdp.regime}-${tableGdp.totalRoundsCompleted}`,
      beat: 'transfers_treasury',
      kicker:
        lang === 'si'
          ? isHigh
            ? 'GDP වර්ධනය'
            : 'GDP මන්දගාමී වීම'
          : isHigh
            ? 'GDP Surge'
            : 'GDP Slowdown',
      headline:
        lang === 'si'
          ? isHigh
            ? `ඉහළ GDP අගය: මේස සාමාන්‍යය ${avgFormatted}${rateNote} දක්වා ඉහළට`
            : `අඩු GDP අගය: මේස සාමාන්‍යය ${avgFormatted}${rateNote} මට්ටමේ`
          : isHigh
            ? `Higher GDP Reading: Table Average Reaches ${avgFormatted}${rateNote}`
            : `Low GDP Reading: Table Average Holds at ${avgFormatted}${rateNote}`,
      deck:
        lang === 'si'
          ? `සම්පූර්ණ වට ${tableGdp.totalRoundsCompleted}ක් පුරා මේසයේ සාමාන්‍යය ගණනය කෙරිණි.`
          : `Whole-table average calculated across ${tableGdp.totalRoundsCompleted} completed ${tableGdp.totalRoundsCompleted === 1 ? 'round' : 'rounds'}.`,
      body:
        lang === 'si'
          ? isHigh
            ? `සක්‍රීය ක්‍රීඩකයන්ගේ සමස්ත වට නිමැවුම් සාමාන්‍යය ${avgFormatted}${rateNote} වන අතර එය ඉහළ කුලී සංසරණය සහ ශක්තිමත් ද්‍රවශීලතාව පෙන්නුම් කරයි.`
            : `සක්‍රීය ක්‍රීඩකයන්ගේ සමස්ත වට නිමැවුම් සාමාන්‍යය ${avgFormatted}${rateNote} වන අතර එය ප්‍රවේශම් වියදම් සහ අඩු කුලී ගනුදෙනු පෙන්නුම් කරයි.`
          : isHigh
            ? `Aggregate round output across active players averages ${avgFormatted}${rateNote}, signaling elevated rent turnover and robust liquidity circulation.`
            : `Aggregate round output across active players averages ${avgFormatted}${rateNote}, reflecting cautious spending and minimal rent extraction per circuit.`,
      byline: lang === 'si' ? 'සාර්ව ආර්ථික අංශය' : 'Macroeconomic Desk',
      amount: tableGdp.averageGdp,
      playersInvolved: [],
      score: isHigh ? 90 : 86,
      createdAt: publishedAt - 1500,
      isEditorialSynthesis: true,
    });
  }

  // Sort strictly newest-first for wire, but pick Lead Story from top significance among recent items
  const allByTime = [...articles].sort((a, b) => b.createdAt - a.createdAt);

  let leadStory: NewspaperArticle;
  if (allByTime.length === 0) {
    const roomLabel = settings.name || (lang === 'si' ? `මේසය ${roomCode}` : `Table ${roomCode}`);
    const leaderText =
      lang === 'si'
        ? players.length > 0
          ? `"${roomLabel}" මේසයේ ක්‍රීඩකයන් ${players.length} දෙනෙකු එක් අයෙකුට ${formatMoney(settings.startingCash, currency)} බැගින් ආරම්භක ප්‍රාග්ධනය සමඟ සූදානම්ය.`
          : `"${roomLabel}" මේසය ගනුදෙනු සඳහා විවෘත කර ඇත.`
        : players.length > 0
          ? `${players.length} ${players.length === 1 ? 'player is' : 'players are'} seated at "${roomLabel}" with ${formatMoney(settings.startingCash, currency)} opening capital each.`
          : `Table "${roomLabel}" has opened for business.`;

    leadStory = {
      id: 'opening-bell',
      beat: 'real_estate',
      kicker: lang === 'si' ? 'ආරම්භක සංස්කරණය' : 'Opening Bell Edition',
      headline:
        lang === 'si'
          ? `${roomLabel} මේසයේ නව වෙළඳපොළ සම්පූර්ණ ඔප්පු තොගය සමඟ ඇරඹේ`
          : `Global Markets Open at ${settings.name || 'Table ' + roomCode} With Full Deed Stack`,
      deck:
        lang === 'si'
          ? `${leaderText} සියලුම හිමිකම් ඔප්පු 28 සහ ${siUnitP} 32 පළමු ආයෝජකයන් අපේක්ෂාවෙන් පවතී.`
          : `${leaderText} All 28 title deeds and 32 residential houses await first acquisition.`,
      body:
        lang === 'si'
          ? `බැංකුකරු ${bankerName}ගේ අධීක්ෂණය යටතේ ගනුදෙනු ආරම්භ වී ඇත. මහ බැංකුව ${settings.unlimitedBank ? 'අසීමිත මුදල් සංචිතයක්' : `${formatMoney(bankBalance, currency)}ක භාණ්ඩාගාර සංචිතයක්`} සහ ${formatMoney(settings.passGoAmount, currency)}ක GO වැටුපක් සමඟ විවෘත වේ. ක්‍රීඩකයන් ඔප්පු මිලදී ගන්නා විට, වෙන්දේසි දිනන විට සහ ${siMajorP} ඉදිකරන විට සෑම වෙළඳපොළ පුවතක්ම මෙහි පළ වනු ඇත.`
          : `Trading has commenced under the stewardship of ${bankerName}. The Central Bank opens with ${settings.unlimitedBank ? 'unlimited reserve backing' : `${formatMoney(bankBalance, currency)} in treasury vaults`} and a ${formatMoney(settings.passGoAmount, currency)} Pass GO dividend. As players acquire city deeds, win auctions, reach major collection milestones, and raise hotels, every market move will appear in these pages.`,
      byline: lang === 'si' ? 'ප්‍රධාන මූල්‍ය අංශය' : 'Chief Financial Desk',
      playersInvolved: players.map((p) => p.name),
      score: 100,
      createdAt: publishedAt,
      isEditorialSynthesis: true,
    };
  } else {
    // Score favors both high significance and recency
    const newestTs = allByTime[0].createdAt;
    const scored = allByTime.map((art, idx) => {
      const ageMinutes = Math.max(0, (newestTs - art.createdAt) / 60000);
      const recencyBonus = Math.max(0, 18 - idx * 2 - ageMinutes * 0.4);
      return { art, rankScore: art.score + recencyBonus };
    });
    scored.sort((a, b) => b.rankScore - a.rankScore);
    leadStory = scored[0].art;
  }

  const remaining = allByTime.filter((a) => a.id !== leadStory.id);
  const featureStories = remaining.slice(0, 4);
  const wireBriefs = remaining.slice(4, 30);

  const bankSupply = getBankBuildingSupply(spaceOverrides);
  const totalDeedsCount = MONOPOLY_GLOBAL_SPACES.filter((s) => Boolean(s.defaultDeed)).length;
  const editionNumber = Math.max(1, transactions.length + loans.length + agreements.length + rawDeeds.length);

  const hasCustomDev = devLabels.hasCustomUnit || devLabels.hasCustomMajor;
  const personalizeArticle = (art: NewspaperArticle): NewspaperArticle =>
    hasCustomDev
      ? {
          ...art,
          kicker: applyCustomDevLabels(art.kicker, devLabels),
          headline: applyCustomDevLabels(art.headline, devLabels),
          deck: applyCustomDevLabels(art.deck, devLabels),
          body: applyCustomDevLabels(art.body, devLabels),
          commentary: art.commentary
            ? applyCustomDevLabels(art.commentary, devLabels)
            : undefined,
        }
      : art;

  const finalLead = personalizeArticle(leadStory);
  const finalFeatures = featureStories.map(personalizeArticle);
  const finalWire = wireBriefs.map(personalizeArticle);
  const finalAll = allByTime.length > 0 ? allByTime.map(personalizeArticle) : [finalLead];

  return {
    editionNumber,
    publishedAt,
    lang,
    roomCode,
    roomName: settings?.name || (lang === 'si' ? `මේසය ${roomCode}` : `Table ${roomCode}`),
    newspaperName: settings?.newspaperName?.trim() || 'The Mono Chronicle',
    bankerName,
    currency,
    bankBalance,
    unlimitedBank: Boolean(settings?.unlimitedBank),
    leadStory: finalLead,
    featureStories: finalFeatures,
    wireBriefs: finalWire,
    allArticles: finalAll,
    wealthRankings,
    topAssets: topAssets.slice(0, 8),
    marketPulse: {
      totalMarketNetWorth,
      totalCashInFlow,
      totalActiveDebt,
      averageGdp: tableGdp.averageGdp,
      gdpRegime: tableGdp.regime,
      gdpCompletedRounds: tableGdp.totalRoundsCompleted,
      gdpGrowthRatePercent: tableGdp.growthRatePercent,
      gdpBaselineGrowthPercent: tableGdp.baselineGrowthPercent,
      gdpGrowthTrend: tableGdp.growthTrend,
      peakAverageGdp: tableGdp.peakAverageGdp,
      ownedDeedsCount: rawDeeds.length,
      totalDeedsCount,
      mortgagedDeedsCount,
      remainingHouses: bankSupply.remainingHouses,
      remainingHotels: bankSupply.remainingHotels,
      activeAgreementsCount: agreements.filter((a) => a.status === 'active').length,
      activeLoansCount: loans.filter((l) => l.status === 'active').length,
    },
    devLabels,
  };
}
