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
  'Mortgage Defaulted',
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
  const match = trimmed.match(/^(.+?)\s+(?:landed|drew|was|rolled|used|paid|sent|mortgaged|sold|won|formally|agreed)\b/i);
  return match ? match[1].trim() : null;
}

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
  currency: string,
  players: Player[],
  isDistressSale: boolean,
  lowCashThreshold: number
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const actor = extractLeadingActor(ntf.message || '', players);
  const actorPlayer = actor ? players.find((p) => p.name === actor) : undefined;
  let kicker = 'Property Market';
  let headline = ntf.title;
  const deck = ntf.message;
  let body = ntf.message;
  let score = 70;
  let commentary: string | undefined;

  switch (ntf.title) {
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
    byline: getBeatLabel('real_estate'),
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
  players: Player[]
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const isSettled = ntf.title === 'Trade Completed' || ntf.title === 'Deal Settled';
  const involved = players
    .filter((p) => p.name && (ntf.message || '').includes(p.name))
    .map((p) => p.name);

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
    byline: getBeatLabel('transfers_treasury'),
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
  players: Player[]
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const actor = extractLeadingActor(ntf.message || '', players) || 'Contender';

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
  players: Player[]
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
  const actor = extractLeadingActor(ntf.message || '', players) || 'Borrower';
  const isBuildingSettled = ntf.title === 'Loan Settled via Building Sale';
  const isBankLoan = ntf.title === 'Bank Loan Defaulted';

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
    byline: getBeatLabel('transfers_treasury'),
    amount,
    playersInvolved: players
      .filter((p) => p.name && (ntf.message || '').includes(p.name))
      .map((p) => p.name),
    score: isBuildingSettled ? 91 : 96,
    createdAt: ntf.createdAt,
    commentary:
      'Desk Note: Loan round countdowns are visible across active loan cards, title deeds, and board tiles—repay before hitting zero rounds to protect pledged assets.',
  };
}

function buildJailArticleFromNotification(
  ntf: RoomNotification,
  currency: string
): NewspaperArticle {
  const amount = ntf.amount;
  const amountStr = amount ? formatMoney(amount, currency) : null;
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;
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
  const seed = ntf.id || `${ntf.title}-${ntf.createdAt}`;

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

  const lowCashThreshold = Math.max(1, settings?.passGoAmount ?? 200);
  const LIQUIDATION_TITLES = new Set([
    'Property Mortgaged',
    'House Sold to Bank',
    'Hotel Sold to Bank',
    'Property Sold to Bank',
  ]);
  const liquidationEvents = notifications
    .filter((n) => LIQUIDATION_TITLES.has(n.title))
    .map((n) => ({
      actor: extractLeadingActor(n.message || '', players) || '',
      createdAt: n.createdAt,
    }));

  for (const ntf of notifications) {
    if (PROPERTY_NOTIFICATION_TITLES.has(ntf.title)) {
      let isDistressSale = false;
      if (LIQUIDATION_TITLES.has(ntf.title)) {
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
          lowCashThreshold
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
      articles.push(buildJailArticleFromNotification(ntf, currency));
      jailNotifTimestamps.push(ntf.createdAt);
    } else if (GDP_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildGdpArticleFromNotification(ntf, currency));
      hasGdpNotification = true;
    } else if (DEAL_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildDealArticleFromNotification(ntf, currency, players));
    } else if (BANKRUPTCY_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildBankruptcyArticleFromNotification(ntf, currency, players));
    } else if (LOAN_DEFAULT_NOTIFICATION_TITLES.has(ntf.title)) {
      articles.push(buildLoanDefaultArticleFromNotification(ntf, currency, players));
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
      const lowLiquidity = standing.cash < lowCashThreshold && !standing.isBankrupt;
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
        commentary: lowLiquidity
          ? `Desk Note: Low liquidity alert—${standing.playerName} owns a full monopoly while holding only ${formatMoney(standing.cash, currency)} cash on hand.`
          : standing.housesCount === 0 && standing.hotelsCount === 0
            ? 'Desk Note: Base rents are doubled, though vertical building has not begun yet.'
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
    newspaperName: settings?.newspaperName?.trim() || 'The Mono Chronicle',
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
