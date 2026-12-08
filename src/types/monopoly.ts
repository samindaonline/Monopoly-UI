export type PlayerTokenId =
  | 'top_hat'
  | 'racecar'
  | 'scottish_terrier'
  | 'battleship'
  | 'thimble'
  | 'boot'
  | 'wheelbarrow'
  | 'cat';

export interface TokenMeta {
  id: PlayerTokenId;
  label: string;
  color: string;
  bgClass: string;
  textClass: string;
}

export const PLAYER_TOKENS: TokenMeta[] = [
  { id: 'top_hat', label: 'Top Hat', color: '#059669', bgClass: 'bg-emerald-600', textClass: 'text-emerald-600' },
  { id: 'racecar', label: 'Racecar', color: '#E11D48', bgClass: 'bg-rose-600', textClass: 'text-rose-600' },
  { id: 'battleship', label: 'Ship', color: '#2563EB', bgClass: 'bg-blue-600', textClass: 'text-blue-600' },
  { id: 'scottish_terrier', label: 'Scottie', color: '#F59E0B', bgClass: 'bg-amber-500', textClass: 'text-amber-600' },
  { id: 'cat', label: 'Cat', color: '#7C3AED', bgClass: 'bg-violet-600', textClass: 'text-violet-600' },
  { id: 'boot', label: 'Boot', color: '#EA580C', bgClass: 'bg-orange-600', textClass: 'text-orange-600' },
  { id: 'thimble', label: 'Thimble', color: '#0D9488', bgClass: 'bg-teal-600', textClass: 'text-teal-600' },
  { id: 'wheelbarrow', label: 'Barrow', color: '#DB2777', bgClass: 'bg-pink-600', textClass: 'text-pink-600' },
];

export const MONOPOLY_BILLS = [500, 100, 50, 20, 10, 5, 1] as const;

export interface Player {
  id: string;
  name: string;
  token: PlayerTokenId;
  color: string;
  balance: number;
  isBanker: boolean;
  isBankrupt: boolean;
  isOnline: boolean;
  joinedAt: number;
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

export type LoanStatus = 'pending' | 'active' | 'repaid' | 'declined';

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
  createdAt: number;
  updatedAt: number;
}

export type AgreementStatus = 'pending' | 'active' | 'settled' | 'declined' | 'voided';
export type AgreementCashDirection = 'proposer_pays' | 'counterparty_pays' | 'none';

export interface Agreement {
  id: string;
  proposerId: string;
  proposerName: string;
  counterpartyId: string;
  counterpartyName: string;
  title: string;
  terms: string;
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
  targetPlayerId?: string;
  highlight: boolean;
  createdAt: number;
}

export interface RoomSettings {
  name: string;
  currencySymbol: string;
  startingCash: number;
  passGoAmount: number;
  unlimitedBank: boolean;
}

export interface RoomState {
  code: string;
  settings: RoomSettings;
  bankBalance: number;
  bankerId: string;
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
  transaction?: Transaction;
  loan?: Loan;
  agreement?: Agreement;
  notification?: RoomNotification;
  removedPlayerId?: string;
}

export interface SessionCredentials {
  code: string;
  playerId: string;
  sessionToken: string;
}

export type SidebarView = 'workspace' | 'history' | 'agreements' | 'loans' | 'economy';
export type BankerTab = 'banker' | 'money';
