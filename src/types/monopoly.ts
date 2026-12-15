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

export interface Player {
  id: string;
  name: string;
  color: string;
  photoUrl?: string;
  balance?: number;
  isBanker: boolean;
  isBankrupt: boolean;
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

export interface RoomSettings {
  name: string;
  currencySymbol: string;
  startingCash: number;
  passGoAmount: number;
  unlimitedBank: boolean;
}

export interface RoomSummary {
  code: string;
  name: string;
  currencySymbol: string;
  startingCash: number;
  passGoAmount: number;
  playerCount: number;
  isBanker: boolean;
}

export interface RoomState {
  code: string;
  ownerUid: string;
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
}

export type SidebarView =
  | 'workspace'
  | 'bank'
  | 'history'
  | 'agreements'
  | 'loans'
  | 'economy'
  | 'settings';
export type BankerTab = 'banker' | 'money';
