export const PLAYER_AVATAR_COLORS = [
  '#059669', // Emerald
  '#2563EB', // Cobalt Blue
  '#E11D48', // Rose
  '#F59E0B', // Amber
  '#7C3AED', // Violet
  '#EA580C', // Orange
  '#0D9488', // Teal
  '#DB2777', // Pink
] as const;

export const MONOPOLY_BILLS = [500, 100, 50, 20, 10, 5, 1] as const;

export const DEFAULT_JAIL_BAIL_FINE = 500;
export const MAX_JAIL_ATTEMPTS = 3;
export const DEFAULT_MORTGAGE_DEFAULT_ROUNDS = 6; // default 6 rounds (0 = disabled)
export const MAX_MORTGAGE_DEFAULT_ROUNDS = 50;

export interface Player {
  id: string;
  name: string;
  color: string;
  photoUrl?: string;
  balance?: number;
  isBanker: boolean;
  isBankrupt: boolean;
  joinedAt: number;
  tokenId?: string;
  boardPosition?: number;
  inJail?: boolean;
  jailAttempts?: number;
  jailFreeCards?: number;
}

export type TransactionType =
  | 'bank_pay'
  | 'bank_collect'
  | 'pass_go'
  | 'peer_transfer'
  | 'loan_disburse'
  | 'loan_repay'
  | 'agreement_settle'
  | 'bank_adjust';

export interface Transaction {
  id: string;
  type: TransactionType;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
  note: string;
  createdAt: number;
}

export type LoanStatus = 'pending' | 'active' | 'repaid' | 'declined' | 'defaulted';
export type BankLoanRiskTier = 'low' | 'moderate' | 'elevated' | 'high';

export interface Loan {
  id: string;
  lenderId: string;
  lenderName: string;
  borrowerId: string;
  borrowerName: string;
  principal: number;
  interestPercent: number;
  totalDue: number;
  amountRepaid: number;
  status: LoanStatus;
  note: string;
  isDynamicBankLoan?: boolean;
  termRounds?: number;
  roundsRemaining?: number;
  riskTier?: BankLoanRiskTier;
  collateralSpaceIndexes?: number[];
  collateralNames?: string[];
  seizedPropertyNames?: string[];
  seizedValue?: number;
  liquidatedBuildingNames?: string[];
  buildingRefundTotal?: number;
  refundAppliedToDebt?: number;
  refundPaidToBorrower?: number;
  defaultedAt?: number;
  customTerms?: string;
  termsAcceptedByLender?: boolean;
  termsAcceptedAt?: number;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
}

export type AgreementStatus =
  | 'proposed'
  | 'pending'
  | 'active'
  | 'settled'
  | 'declined'
  | 'voided';
export type AgreementCashDirection = 'proposer_pays' | 'counterparty_pays' | 'none';

export function isProposedTradeStatus(status: AgreementStatus): boolean {
  return status === 'proposed' || status === 'pending';
}

export interface AgreementClause {
  id: string;
  label: string;
  providerId: string;
  providerName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  totalUses: number; // Finite number of free uses (1..100)
  usedCount: number;
}

export interface Agreement {
  id: string;
  proposerId: string;
  proposerName: string;
  counterpartyId: string;
  counterpartyName: string;
  title: string;
  terms: string;
  clauses: AgreementClause[];
  partyAApproved?: boolean;
  partyBApproved?: boolean;
  lastEditedBy?: string;
  partyAPropertyIndexes?: number[];
  partyBPropertyIndexes?: number[];
  deedsSettled?: boolean;
  pendingApprovalBy?: string;
  cancelRequestedBy?: string;
  cashTransferAmount: number;
  cashDirection: AgreementCashDirection;
  settleOnAccept: boolean;
  cashSettled: boolean;
  status: AgreementStatus;
  createdAt: number;
  updatedAt: number;
}

export type NotificationCategory =
  | 'bank_payout'
  | 'bank_collect'
  | 'transfer'
  | 'loan'
  | 'agreement'
  | 'room';

export interface RoomNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  amount?: number;
  highlight: boolean;
  createdAt: number;
}

export type RentRequestStatus = 'pending' | 'paid' | 'declined' | 'cancelled';
export type PaymentRequestType = 'rent' | 'bank_payment';

export interface RentRequest {
  id: string;
  requestType?: PaymentRequestType;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  spaceId?: string;
  spaceIndex?: number;
  propertyName: string;
  colorHex?: string;
  amount: number;
  basisLabel?: string;
  reason?: string;
  note?: string;
  status: RentRequestStatus;
  createdAt: number;
  updatedAt?: number;
}

export interface RoomSettings {
  name: string;
  currencySymbol: string;
  currencyCode?: string;
  themeName?: string;
  boardName?: string;
  edition?: string;
  newspaperName?: string;
  chanceDeckName?: string;
  communityChestDeckName?: string;
  developmentUnitSingular?: string;
  developmentUnitPlural?: string;
  developmentMajorSingular?: string;
  developmentMajorPlural?: string;
  boardAccentColor?: string;
  boardSurfaceColor?: string;
  startingCash: number;
  passGoAmount: number;
  jailBailFine?: number;
  mortgageDefaultRounds?: number;
  unlimitedBank: boolean;
}

export interface StandaloneDiceRollEntry {
  rollSeq: number;
  die1: number;
  die2: number;
  total: number;
  isDoubles: boolean;
  rolledById: string;
  rolledByName: string;
  rolledByColor: string;
  rolledAt: number;
}

export type StandaloneDiceTurnPhase = 'awaiting_roll' | 'ready_to_end';

export interface StandaloneDiceState {
  rollSeq: number;
  die1: number;
  die2: number;
  total: number;
  isDoubles: boolean;
  rolledById: string;
  rolledByName: string;
  rolledByColor: string;
  rolledAt: number;
  turnPhase?: StandaloneDiceTurnPhase;
  nextTurnPlayerId?: string;
  recentRolls: StandaloneDiceRollEntry[];
}

export interface RoomSummary {
  code: string;
  name: string;
  currencySymbol: string;
  startingCash: number;
  passGoAmount: number;
  playerCount: number;
  isBanker: boolean;
  boardEnabled?: boolean;
  diceEnabled?: boolean;
  loansEnabled?: boolean;
  agreementsEnabled?: boolean;
}

export interface RoomState {
  code: string;
  ownerUid: string;
  settings: RoomSettings;
  bankBalance: number;
  bankerId: string;
  boardEnabled: boolean;
  diceEnabled: boolean;
  diceOrderEnabled: boolean;
  diceTurnOrder: string[];
  loansEnabled: boolean;
  agreementsEnabled: boolean;
  standaloneDice: StandaloneDiceState | null;
  createdAt: number;
  players: Player[];
  transactions: Transaction[];
  loans: Loan[];
  agreements: Agreement[];
  notifications: RoomNotification[];
}

export interface RoomEventPayload {
  players?: Player[];
  settings?: RoomSettings;
  bankBalance?: number;
  bankerId?: string;
  boardEnabled?: boolean;
  diceEnabled?: boolean;
  diceOrderEnabled?: boolean;
  diceTurnOrder?: string[];
  loansEnabled?: boolean;
  agreementsEnabled?: boolean;
  standaloneDice?: StandaloneDiceState | null;
  transaction?: Transaction;
  loan?: Loan;
  agreement?: Agreement;
  notification?: RoomNotification;
  removedPlayerId?: string;
}

export interface SessionCredentials {
  code: string;
  playerId: string;
}

export type SidebarView =
  | 'workspace'
  | 'board'
  | 'dice'
  | 'bank'
  | 'history'
  | 'agreements'
  | 'loans'
  | 'economy'
  | 'newspaper'
  | 'rules'
  | 'settings';
export type BankerTab = 'banker' | 'money';

// Monopoly Global Edition Board Types

export type BoardSpaceType =
  | 'corner_go'
  | 'corner_jail'
  | 'corner_free_parking'
  | 'corner_go_to_jail'
  | 'property'
  | 'railroad'
  | 'utility'
  | 'chance'
  | 'community_chest'
  | 'tax';

export type PropertyColorGroup =
  | 'brown'
  | 'light_blue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'dark_blue'
  | 'railroad'
  | 'utility';

export type SpaceConfigStatus = 'placeholder' | 'configured';

export type PropertyOwnershipStatus = 'unowned' | 'owned' | 'mortgaged';

export interface PropertyDeedData {
  id: string;
  propertyName: string;
  colorGroup: PropertyColorGroup;
  colorHex?: string;
  groupName?: string;
  icon?: string;
  purchasePrice: number;
  mortgageValue: number;
  baseRent: number;
  rent1House: number;
  rent2Houses: number;
  rent3Houses: number;
  rent4Houses: number;
  rentHotel: number;
  houseCost: number;
  hotelCost: number;
  ownerId: string | null;
  ownerName: string | null;
  ownershipStatus: PropertyOwnershipStatus;
  mortgageRoundsRemaining?: number | null;
  mortgagedAtRound?: number | null;
  houses: number;
  hasHotel: boolean;
  configStatus: SpaceConfigStatus;
}

export interface BoardSpaceConfig {
  id: string;
  index: number; // 0..39
  name: string;
  subtitle?: string;
  type: BoardSpaceType;
  colorGroup?: PropertyColorGroup;
  deedRef?: string;
  icon: string;
  configStatus: SpaceConfigStatus;
  defaultDeed?: Omit<PropertyDeedData, 'ownerId' | 'ownerName' | 'ownershipStatus'>;
}

export interface BoardSpaceOverride {
  name?: string;
  groupName?: string;
  icon?: string;
  colorHex?: string;
  taxAmount?: number;
  purchasePrice?: number;
  mortgageValue?: number;
  baseRent?: number;
  rent1House?: number;
  rent2Houses?: number;
  rent3Houses?: number;
  rent4Houses?: number;
  rentHotel?: number;
  houseCost?: number;
  hotelCost?: number;
  ownerId?: string | null;
  ownerName?: string | null;
  ownershipStatus?: PropertyOwnershipStatus;
  mortgageRoundsRemaining?: number | null;
  mortgagedAtRound?: number | null;
  houses?: number;
  hasHotel?: boolean;
  lastTradeId?: string;
  configStatus?: SpaceConfigStatus;
}

export type CardDeckType = 'chance' | 'community_chest';

export type BoardCardCategory = 'cash' | 'move' | 'jail' | 'special';

export type CardActionType =
  | 'move_to_tile'
  | 'move_relative'
  | 'collect_from_bank'
  | 'pay_to_bank'
  | 'collect_from_all_players'
  | 'pay_all_players'
  | 'go_to_jail'
  | 'get_out_of_jail_free'
  | 'repairs'
  | 'none';

export interface BoardCardParams {
  /** Target board space ID (e.g. 'space_00_go', 'space_25_hong_kong_airport') or dynamic target ('nearest_airport' | 'nearest_utility'). */
  targetTileId?: string;
  /** Whether to award the Pass GO bonus when passing or landing on GO (default false unless enabled). */
  passGoBonus?: boolean;
  /** Relative number of steps to move (negative for backward, e.g. -3). */
  steps?: number;
  /** Cash amount for bank or player-to-player transfers. */
  amount?: number;
  /** Repair cost charged per owned house. */
  houseCost?: number;
  /** Repair cost charged per owned hotel. */
  hotelCost?: number;
}

export interface BoardCard {
  id: string;
  deck: CardDeckType;
  title: string;
  description: string;
  category: BoardCardCategory;
  actionSummary: string;
  /** Standardized data-driven action type. Missing values are treated as 'none' for backward compatibility. */
  actionType?: CardActionType;
  /** Structured dynamic payload matching actionType. */
  params?: BoardCardParams;
  isPlaceholder: boolean;
}

export interface DiceRollRecord {
  rollId: string;
  die1: number;
  die2: number;
  total: number;
  isDoubles: boolean;
  rolledById: string;
  rolledByName: string;
  fromPosition: number;
  toPosition: number;
  passedGo: boolean;
  sentToJail: boolean;
  freedFromJail?: boolean;
  stayedInJail?: boolean;
  landedSpaceIndex: number;
  landedSpaceName: string;
  landedSpaceType: BoardSpaceType;
  signature: string;
  rolledAt: number;
}

export type TurnPhase =
  | 'awaiting_roll'
  | 'awaiting_card'
  | 'awaiting_purchase_decision'
  | 'auction_active'
  | 'ready_to_end';

export interface PropertyAuction {
  auctionId: string;
  status?: 'active' | 'settled' | 'cancelled';
  spaceIndex: number;
  propertyName: string;
  purchasePrice: number;
  startingBid: number;
  minIncrement: number;
  currentBid: number;
  highestBidderId: string | null;
  highestBidderName: string | null;
  startedById: string;
  startedByName: string;
  startedAt: number;
  endsAt: number;
  durationMs: number;
  bidCount: number;
  passedPlayerIds: string[];
  lastBidAt?: number;
  returnPhase?: Exclude<TurnPhase, 'auction_active'>;
}

export interface DrawnCardState {
  drawId: string;
  deck: CardDeckType;
  card: BoardCard;
  drawnById: string;
  drawnByName: string;
  spaceIndex: number;
  drawnAt: number;
}

export interface BoardActivityEntry {
  id: string;
  actorId: string;
  actorName: string;
  summary: string;
  kind: 'roll' | 'move' | 'card' | 'turn' | 'token' | 'config';
  spaceIndex?: number;
  targetSpaceIndex?: number;
  deck?: CardDeckType;
  createdAt: number;
}

export interface PendingLandingAction {
  actionId: string;
  type: 'rent' | 'tax';
  playerId: string;
  spaceIndex: number;
  propertyName: string;
  amount: number;
  ownerId?: string;
  ownerName?: string;
  resolved: boolean;
}

export interface BoardGameState {
  currentTurnPlayerId: string;
  turnOrder: string[];
  turnSeq: number;
  turnPhase: TurnPhase;
  consecutiveDoubles?: number;
  doublesCount?: number;
  lastRollWasDouble?: boolean;
  lastRoll: DiceRollRecord | null;
  activeCard: DrawnCardState | null;
  pendingCard?: DrawnCardState | null;
  pendingLandingAction?: PendingLandingAction | null;
  activeAuction: PropertyAuction | null;
  activityLog: BoardActivityEntry[];
  updatedAt: number;
}

