import {
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getCurrentDeedRent,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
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
import { formatMoney } from './format';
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
  roomCode: string;
  roomName: string;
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
]);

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

function isPropertyRelatedTransaction(tx: Transaction): boolean {
  const note = (tx.note || '').trim();
  return (
    note.startsWith('Mortgaged ') ||
    note.startsWith('Unmortgaged ') ||
    note.startsWith('Auction Won: ') ||
    note.startsWith('Bought Title Deed: ') ||
    note.startsWith('Title Deed: ') ||
    note === 'Paid Jail bail' ||
    (note.startsWith('Sold ') && note.endsWith(' to Bank')) ||
    (note.startsWith('Sold ') && (note.includes('House on ') || note.includes('Hotel on '))) ||
    note.startsWith('House #') ||
    note.startsWith('Hotel on ')
  );
}

const MILESTONE_STEP = 10000;

function getBeatLabel(beat: ArticleBeat): string {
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
  currency: string
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  let kicker = 'Property Market';
  let headline = ntf.title;
  let deck = ntf.message;
  let body = ntf.message;
  let score = 70;

  switch (ntf.title) {
    case 'Hotel Built': {
      kicker = 'Grand Development';
      headline = amountStr
        ? `Luxury Hotel Opens Following ${amountStr} Capital Outlay`
        : 'Flagship Hotel Completion Reshapes Local Rent Schedule';
      deck = ntf.message;
      body = `${ntf.message} By returning four residential houses back to the Bank inventory, ownership locks in peak hospitality rental tariffs across the block.`;
      score = 96;
      break;
    }
    case 'House Built': {
      kicker = 'Residential Expansion';
      headline = amountStr
        ? `New Residential Construction Priced at ${amountStr}`
        : 'Developer Expands Housing Stock on Monopoly Holding';
      deck = ntf.message;
      body = `${ntf.message} Additional residential capacity tightens housing supply at the Bank while raising landing costs for rival investors.`;
      score = 78;
      break;
    }
    case 'Property Deed Transferred': {
      kicker = 'Private Acquisition';
      headline = 'Private Title Deed Changes Hands in Direct Negotiation';
      deck = ntf.message;
      body = `${ntf.message} Market observers note that direct player-to-player deed transfers frequently precede color-group consolidation and new building sprees.`;
      score = 91;
      break;
    }
    case 'Title Deed Issued': {
      kicker = 'Deed Registry';
      headline = amountStr
        ? `Treasury Issues New Title Deed in ${amountStr} Closing`
        : 'Bank Treasury Assigns Title Deed to Active Portfolio';
      deck = ntf.message;
      body = `${ntf.message} With the deed formally recorded in the registry, rival players landing on the parcel now face direct rent obligations.`;
      score = 84;
      break;
    }
    case 'Property Auction Won': {
      kicker = 'Auction Result';
      headline = amountStr
        ? `Final Auction Result: Deed Sold for ${amountStr}`
        : 'Final Auction Result: Title Deed Awarded to High Bidder';
      deck = ntf.message;
      body = `${ntf.message} After floor bidding closed, the final hammer settled ownership directly into private hands.`;
      score = 90;
      break;
    }
    case 'Auction Ended Unsold': {
      kicker = 'Auction Result';
      headline = 'Final Auction Result: Property Closes Without Buyer';
      deck = ntf.message;
      body = `${ntf.message} With no qualifying bid accepted before the close, the Title Deed stays in the Central Bank stack at list terms.`;
      score = 74;
      break;
    }
    case 'Property Mortgaged': {
      kicker = 'Liquidity Watch';
      headline = amountStr
        ? `Owner Raises ${amountStr} Liquidity via Deed Mortgage`
        : 'Property Placed Under Bank Mortgage';
      deck = ntf.message;
      body = `${ntf.message} While under mortgage, rental collections on the parcel are suspended until full principal is repaid to the Bank.`;
      score = 76;
      break;
    }
    case 'Property Unmortgaged': {
      kicker = 'Debt Redemption';
      headline = amountStr
        ? `Parcel Redeemed From Mortgage in ${amountStr} Buyback`
        : 'Owner Restores Full Rental Status to Redeemed Deed';
      deck = ntf.message;
      body = `${ntf.message} Clearing the Bank lien immediately restores active rent collection and future development eligibility.`;
      score = 74;
      break;
    }
    case 'Property Sold to Bank': {
      kicker = 'Asset Liquidation';
      headline = amountStr
        ? `Title Deed Returned to Bank Stack for ${amountStr}`
        : 'Owner Divests Title Deed Back to Bank Reserve';
      deck = ntf.message;
      body = `${ntf.message} The deed re-enters the open Bank stack and becomes available for future acquisition across the table.`;
      score = 82;
      break;
    }
    case 'Hotel Sold to Bank':
    case 'House Sold to Bank': {
      kicker = 'De-Development';
      headline = amountStr
        ? `Building Liquidated Back to Bank for ${amountStr}`
        : 'Developer Trims Structural Inventory to Raise Cash';
      deck = ntf.message;
      body = `${ntf.message} Released structures replenish the Bank's finite building pool, easing scarcity for competing developers.`;
      score = 72;
      break;
    }
    case 'Hotel Transferred':
    case 'House Transferred': {
      kicker = 'Structural Deal';
      headline = `${ntf.title} Between Competing Portfolios`;
      deck = ntf.message;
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
    byline: getBeatLabel('real_estate'),
    amount,
    playersInvolved: [],
    score,
    createdAt: ntf.createdAt,
  };
}

function buildJailArticleFromNotification(
  ntf: RoomNotification,
  currency: string
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const actorMatch = ntf.message.match(/^(.+?)\s+(?:landed|drew|was|rolled|used|paid|sent)\b/i);
  const actor = actorMatch ? actorMatch[1].trim() : 'Contender';

  let kicker = 'Jail & Courts';
  let headline = ntf.title;
  const deck = ntf.message;
  let body = ntf.message;
  let score = 84;

  switch (ntf.title) {
    case 'Go to Jail': {
      kicker = 'Board Detention';
      headline = `${actor} Sent to Jail After Landing on Space #30`;
      body = `${ntf.message} Movement ends immediately and rent operations pause at the Jail block until release via doubles, bail, or a Get Out of Jail Free card.`;
      score = 87;
      break;
    }
    case 'Go to Jail Card': {
      kicker = 'Court Summons';
      headline = `${actor} Ordered Straight to Jail on Card Draw`;
      body = `${ntf.message} Without passing GO or collecting stipends, the contender relocated directly to Jail pending bail or doubles.`;
      score = 88;
      break;
    }
    case 'Sent to Jail': {
      kicker = 'Banker Warrant';
      headline = `Banker Places ${actor} Under Jail Detention`;
      body = `${ntf.message} The table Banker formally recorded Jail custody for ${actor} until bail or pardon terms are met.`;
      score = 88;
      break;
    }
    case 'Escaped Jail': {
      kicker = 'Jail Release';
      headline = `${actor} Walks Free From Jail`;
      body = `${ntf.message} Released from custody, ${actor} resumes normal board turns across all districts.`;
      score = 85;
      break;
    }
    case 'Paid Jail Bail': {
      kicker = 'Bail Posted';
      headline = amountStr
        ? `${actor} Posts ${amountStr} Bail to Clear Jail`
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
    byline: getBeatLabel('civic_jail'),
    amount,
    playersInvolved: actor ? [actor] : [],
    score,
    createdAt: ntf.createdAt,
  };
}

function buildGdpArticleFromNotification(
  ntf: RoomNotification,
  currency: string
): NewspaperArticle {
  const isHigh = ntf.title === 'Higher GDP Report';
  const amount = ntf.amount;
  const avgStr = amount ? formatMoney(amount, currency) : null;

  return {
    id: `ntf-${ntf.id}`,
    beat: 'transfers_treasury',
    kicker: isHigh ? 'GDP Surge' : 'GDP Slowdown',
    headline: isHigh
      ? avgStr
        ? `Table Average GDP Climbs to ${avgStr} on Strong Round Output`
        : 'Higher GDP Milestone Recorded Across Table Circuits'
      : avgStr
        ? `Table Average GDP Eases to ${avgStr} in Subdued Circuit Pace`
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
  };
}

function buildTransactionArticle(tx: Transaction, currency: string): NewspaperArticle | null {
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

  if (tx.type === 'bank_pay') {
    return {
      id: `tx-${tx.id}`,
      beat: 'transfers_treasury',
      kicker: 'Treasury Disbursement',
      headline: `Central Bank Releases ${amt} Payout to ${tx.toName}`,
      deck: tx.note ? `Reference: ${tx.note}` : 'Official Bank treasury distribution.',
      body: `The Banker authorized a ${amt} disbursement to ${tx.toName}${noteSuffix}.`,
      byline: getBeatLabel('transfers_treasury'),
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
    byline: getBeatLabel('transfers_treasury'),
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
  } = params;

  const currency = settings?.currencySymbol || '$';
  const banker = players.find((p) => p.isBanker);
  const bankerName = banker?.name || 'Table Banker';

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
      groupLabel: groupMeta.label,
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
        ? Array.from(prop.monopolies).map((g) => COLOR_GROUP_META[g].label.replace(' Group', ''))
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

  for (const ntf of notifications) {
    if (PROPERTY_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildPropertyArticleFromNotification(ntf, currency));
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
      articles.push(buildJailArticleFromNotification(ntf, currency));
      jailNotifTimestamps.push(ntf.createdAt);
    } else if (GDP_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildGdpArticleFromNotification(ntf, currency));
      hasGdpNotification = true;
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

    if (
      summaryLower.includes('ended with no bids') ||
      summaryLower.includes('ended with no sale')
    ) {
      const hasNearUnsoldNotif = auctionUnsoldNotifTimestamps.some(
        (ts) => Math.abs(ts - entry.createdAt) < 15000
      );
      if (hasNearUnsoldNotif) continue;
      articles.push({
        id: `log-auction-unsold-${entry.id}`,
        beat: 'real_estate',
        kicker: 'Auction Result',
        headline: `Final Auction Result: ${entry.summary.replace(/\.$/, '')}`,
        deck: entry.summary,
        body: `${entry.summary} With no qualifying bid accepted before the close, the Title Deed stays in the Central Bank stack at list terms.`,
        byline: getBeatLabel('real_estate'),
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
        kicker: 'Board Dispatch',
        headline: entry.summary.replace(/\.$/, ''),
        deck: `Logged by ${entry.actorName} on the active board ledger.`,
        body: entry.summary,
        byline: getBeatLabel('real_estate'),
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
        kicker: 'Jail & Courts',
        headline: entry.summary.replace(/\.$/, ''),
        deck: `Logged on the board docket involving ${entry.actorName}.`,
        body: entry.summary,
        byline: getBeatLabel('civic_jail'),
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
      const propertyName = trimmedNote.slice('Auction Won: '.length).trim() || 'Property Deed';
      const propLower = propertyName.toLowerCase();
      const hasMatchingNotif = auctionWonNotifs.some(
        (n) =>
          Math.abs(n.createdAt - tx.createdAt) < 15000 &&
          (n.amount === undefined || n.amount === tx.amount) &&
          (!n.messageLower || n.messageLower.includes(propLower))
      );
      if (!hasMatchingNotif) {
        const amt = formatMoney(tx.amount, currency);
        articles.push({
          id: `tx-auction-won-${tx.id}`,
          beat: 'real_estate',
          kicker: 'Auction Result',
          headline: `Final Auction Result: ${propertyName} Sold for ${amt}`,
          deck: `${tx.fromName} won the auction for ${propertyName} at ${amt}.`,
          body: `${tx.fromName} secured ${propertyName} in a completed auction with a winning bid of ${amt}. After floor bidding closed, the final hammer settled ownership directly into private hands.`,
          byline: getBeatLabel('real_estate'),
          amount: tx.amount,
          playersInvolved: [tx.fromName].filter(Boolean),
          score: 90,
          createdAt: tx.createdAt,
        });
      }
      continue;
    }

    const art = buildTransactionArticle(tx, currency);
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
          kicker: 'GO Milestone',
          headline: `${nextName} Crosses ${milestoneStr} in Total GO Collections`,
          deck: `Cumulative Pass GO payouts reach ${totalStr} across ${nextCount} ${nextCount === 1 ? 'collection' : 'collections'}.`,
          body: `${nextName} reached the ${milestoneStr} Pass GO collection milestone after collecting ${formatMoney(tx.amount, currency)} from the Central Bank, bringing total GO payouts to ${totalStr}.`,
          byline: getBeatLabel('transfers_treasury'),
          amount: milestone,
          playersInvolved: [nextName],
          score: 76,
          createdAt: tx.createdAt,
        });
      }
      continue;
    }

    if (tx.type === 'bank_collect' && !isPropertyRelatedTransaction(tx)) {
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
          kicker: 'Remit Milestone',
          headline: `${nextName} Surpasses ${milestoneStr} in Bank Remits`,
          deck: `Cumulative remits reach ${totalStr} across ${nextCount} ${nextCount === 1 ? 'remittance' : 'remittances'}.`,
          body: `${nextName} crossed ${milestoneStr} in cumulative remits to the Central Bank after paying ${formatMoney(tx.amount, currency)}${noteSuffix}, bringing total Bank remits to ${totalStr}.`,
          byline: getBeatLabel('transfers_treasury'),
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
      !isPropertyRelatedTransaction(tx)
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
      kicker: 'Record Transfer',
      headline: `Highest Transfer in Game: ${topTransfer.fromName} Wires ${amt} to ${topTransfer.toName}`,
      deck: topTransfer.note
        ? `Memo: ${topTransfer.note} · Largest player-to-player transfer recorded.`
        : 'Largest player-to-player transfer recorded in the game.',
      body: `${topTransfer.fromName} remitted ${amt} directly to ${topTransfer.toName}${noteSuffix}, setting the highest single player-to-player transfer recorded in the game.`,
      byline: getBeatLabel('transfers_treasury'),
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

  for (const standing of wealthRankings) {
    if (standing.monopolies.length > 0) {
      articles.push({
        id: `monopoly-watch-${standing.playerId}`,
        beat: 'real_estate',
        kicker: 'Monopoly Watch',
        headline: `${standing.playerName} Controls Full ${standing.monopolies.join(' & ')} Color ${standing.monopolies.length > 1 ? 'Groups' : 'Group'}`,
        deck: `Doubled base rents and vertical building rights active across ${standing.deedsCount} owned deeds.`,
        body: `Holding every title deed in the ${standing.monopolies.join(' and ')} district gives ${standing.playerName} exclusive construction authority for houses and hotels, pushing net worth to ${formatMoney(standing.netWorth, currency)}.`,
        byline: 'Market Analysis Desk',
        amount: standing.netWorth,
        playersInvolved: [standing.playerName],
        score: 94,
        createdAt: publishedAt - 1000,
        isEditorialSynthesis: true,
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
      activeRate !== null ? ` (${formatGrowthRate(activeRate)} growth rate)` : '';
    articles.push({
      id: `editorial-gdp-${tableGdp.regime}-${tableGdp.totalRoundsCompleted}`,
      beat: 'transfers_treasury',
      kicker: isHigh ? 'GDP Surge' : 'GDP Slowdown',
      headline: isHigh
        ? `Higher GDP Reading: Table Average Reaches ${avgFormatted}${rateNote}`
        : `Low GDP Reading: Table Average Holds at ${avgFormatted}${rateNote}`,
      deck: `Whole-table average calculated across ${tableGdp.totalRoundsCompleted} completed ${tableGdp.totalRoundsCompleted === 1 ? 'round' : 'rounds'}.`,
      body: isHigh
        ? `Aggregate round output across active players averages ${avgFormatted}${rateNote}, signaling elevated rent turnover and robust liquidity circulation.`
        : `Aggregate round output across active players averages ${avgFormatted}${rateNote}, reflecting cautious spending and minimal rent extraction per circuit.`,
      byline: 'Macroeconomic Desk',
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
    const leaderText =
      players.length > 0
        ? `${players.length} ${players.length === 1 ? 'player is' : 'players are'} seated at "${settings.name || roomCode}" with ${formatMoney(settings.startingCash, currency)} opening capital each.`
        : `Table "${settings.name || roomCode}" has opened for business.`;

    leadStory = {
      id: 'opening-bell',
      beat: 'real_estate',
      kicker: 'Opening Bell Edition',
      headline: `Global Markets Open at ${settings.name || 'Table ' + roomCode} With Full Deed Stack`,
      deck: `${leaderText} All 28 title deeds and 32 residential houses await first acquisition.`,
      body: `Trading has commenced under the stewardship of ${bankerName}. The Central Bank opens with ${settings.unlimitedBank ? 'unlimited reserve backing' : `${formatMoney(bankBalance, currency)} in treasury vaults`} and a ${formatMoney(settings.passGoAmount, currency)} Pass GO dividend. As players acquire city deeds, win auctions, reach major collection milestones, and raise hotels, every market move will appear in these pages.`,
      byline: 'Chief Financial Desk',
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

  return {
    editionNumber,
    publishedAt,
    roomCode,
    roomName: settings?.name || `Table ${roomCode}`,
    bankerName,
    currency,
    bankBalance,
    unlimitedBank: Boolean(settings?.unlimitedBank),
    leadStory,
    featureStories,
    wireBriefs,
    allArticles: allByTime.length > 0 ? allByTime : [leadStory],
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
  };
}
