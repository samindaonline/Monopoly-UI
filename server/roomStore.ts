import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Agreement,
  AgreementCashDirection,
  Loan,
  Player,
  PlayerTokenId,
  RoomEventPayload,
  RoomNotification,
  RoomSettings,
  RoomState,
  Transaction,
  TransactionType,
} from '../src/types/monopoly.ts';
import { PLAYER_TOKENS } from '../src/types/monopoly.ts';

interface StoredRoom {
  state: RoomState;
  tokens: Record<string, string>; // playerId -> sessionToken
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'rooms.json');
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const DEFAULT_FINITE_BANK = 20580;

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function generateRoomCode(existing: Map<string, StoredRoom>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) {
      return code;
    }
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function getTokenColor(token: PlayerTokenId): string {
  const found = PLAYER_TOKENS.find((t) => t.id === token);
  return found ? found.color : '#0F5132';
}

export class RoomStore {
  private rooms = new Map<string, StoredRoom>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(DATA_FILE)) return;
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, StoredRoom>;
      for (const [code, entry] of Object.entries(parsed)) {
        // Reset online flags until clients reconnect over WS
        entry.state.players = entry.state.players.map((p) => ({
          ...p,
          isOnline: false,
        }));
        this.rooms.set(code, entry);
      }
    } catch {
      // Ignore corrupt snapshot file on cold start
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushToDisk();
    }, 150);
  }

  private flushToDisk(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const serializable: Record<string, StoredRoom> = {};
      for (const [code, entry] of this.rooms.entries()) {
        serializable[code] = entry;
      }
      const tmpFile = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(serializable), 'utf-8');
      fs.renameSync(tmpFile, DATA_FILE);
    } catch {
      // Non-fatal disk persistence warning
    }
  }

  public getRoom(code: string): RoomState | null {
    const entry = this.rooms.get(code.trim().toUpperCase());
    return entry ? entry.state : null;
  }

  public verifySession(code: string, playerId: string, token: string): RoomState | null {
    const entry = this.rooms.get(code.trim().toUpperCase());
    if (!entry) return null;
    if (!entry.tokens[playerId] || entry.tokens[playerId] !== token) return null;
    const playerExists = entry.state.players.some((p) => p.id === playerId);
    return playerExists ? entry.state : null;
  }

  public createRoom(params: {
    hostName: string;
    token: PlayerTokenId;
    settings: Partial<RoomSettings>;
  }): { room: RoomState; playerId: string; sessionToken: string } {
    const cleanName = params.hostName.trim().slice(0, 28) || 'Banker';
    const code = generateRoomCode(this.rooms);
    const playerId = generateId('plr');
    const sessionToken = crypto.randomBytes(16).toString('hex');

    const startingCash = Math.max(0, Math.round(Number(params.settings.startingCash ?? 1500)));
    const passGoAmount = Math.max(0, Math.round(Number(params.settings.passGoAmount ?? 200)));
    const unlimitedBank = params.settings.unlimitedBank !== false;
    const currencySymbol = (params.settings.currencySymbol || '$').slice(0, 3);
    const roomName = (params.settings.name || `${cleanName}'s Table`).trim().slice(0, 40);

    const hostPlayer: Player = {
      id: playerId,
      name: cleanName,
      token: params.token || 'top_hat',
      color: getTokenColor(params.token || 'top_hat'),
      balance: startingCash,
      isBanker: true,
      isBankrupt: false,
      isOnline: true,
      joinedAt: Date.now(),
    };

    const initialNotification: RoomNotification = {
      id: generateId('ntf'),
      category: 'room',
      title: 'Room Opened',
      message: `${cleanName} opened ${roomName} as Banker with code ${code}.`,
      highlight: false,
      createdAt: Date.now(),
    };

    const initialBankBalance = unlimitedBank
      ? DEFAULT_FINITE_BANK
      : Math.max(DEFAULT_FINITE_BANK - startingCash, startingCash * 8);

    const state: RoomState = {
      code,
      settings: {
        name: roomName,
        currencySymbol,
        startingCash,
        passGoAmount,
        unlimitedBank,
      },
      bankBalance: initialBankBalance,
      bankerId: playerId,
      createdAt: Date.now(),
      players: [hostPlayer],
      transactions: [],
      loans: [],
      agreements: [],
      notifications: [initialNotification],
    };

    this.rooms.set(code, {
      state,
      tokens: { [playerId]: sessionToken },
    });
    this.scheduleSave();

    return { room: state, playerId, sessionToken };
  }

  public joinRoom(params: {
    code: string;
    playerName: string;
    token: PlayerTokenId;
  }):
    | { ok: true; room: RoomState; playerId: string; sessionToken: string; event: RoomEventPayload }
    | { ok: false; error: string } {
    const normalizedCode = params.code.trim().toUpperCase();
    const entry = this.rooms.get(normalizedCode);
    if (!entry) {
      return { ok: false, error: `Room "${normalizedCode}" was not found.` };
    }

    const cleanName = params.playerName.trim().slice(0, 28);
    if (!cleanName) {
      return { ok: false, error: 'Please enter a player name.' };
    }

    const duplicate = entry.state.players.some(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: `Player "${cleanName}" is already in this room.` };
    }

    if (entry.state.players.length >= 12) {
      return { ok: false, error: 'This room has reached the 12-player maximum.' };
    }

    const playerId = generateId('plr');
    const sessionToken = crypto.randomBytes(16).toString('hex');
    const startingCash = entry.state.settings.startingCash;

    if (!entry.state.settings.unlimitedBank && entry.state.bankBalance < startingCash) {
      return { ok: false, error: 'The Bank reserve does not have enough cash for a new player.' };
    }

    if (!entry.state.settings.unlimitedBank) {
      entry.state.bankBalance -= startingCash;
    }

    const newPlayer: Player = {
      id: playerId,
      name: cleanName,
      token: params.token || 'racecar',
      color: getTokenColor(params.token || 'racecar'),
      balance: startingCash,
      isBanker: false,
      isBankrupt: false,
      isOnline: true,
      joinedAt: Date.now(),
    };

    const notification: RoomNotification = {
      id: generateId('ntf'),
      category: 'room',
      title: 'Player Joined',
      message: `${cleanName} joined the table with ${entry.state.settings.currencySymbol}${startingCash.toLocaleString()}.`,
      targetPlayerId: playerId,
      highlight: false,
      createdAt: Date.now(),
    };

    entry.state.players.push(newPlayer);
    entry.state.notifications.unshift(notification);
    entry.state.notifications = entry.state.notifications.slice(0, 120);
    entry.tokens[playerId] = sessionToken;
    this.scheduleSave();

    return {
      ok: true,
      room: entry.state,
      playerId,
      sessionToken,
      event: {
        players: entry.state.players,
        bankBalance: entry.state.bankBalance,
        notification,
      },
    };
  }

  public setPlayerOnline(code: string, playerId: string, online: boolean): RoomEventPayload | null {
    const entry = this.rooms.get(code);
    if (!entry) return null;
    const player = entry.state.players.find((p) => p.id === playerId);
    if (!player || player.isOnline === online) return null;
    player.isOnline = online;
    this.scheduleSave();
    return { players: entry.state.players };
  }

  private pushTransaction(
    state: RoomState,
    params: {
      type: TransactionType;
      fromId: string;
      fromName: string;
      toId: string;
      toName: string;
      amount: number;
      note: string;
    }
  ): Transaction {
    const tx: Transaction = {
      id: generateId('tx'),
      type: params.type,
      fromId: params.fromId,
      fromName: params.fromName,
      toId: params.toId,
      toName: params.toName,
      amount: params.amount,
      note: params.note.trim().slice(0, 120),
      createdAt: Date.now(),
    };
    state.transactions.unshift(tx);
    state.transactions = state.transactions.slice(0, 300);
    return tx;
  }

  private pushNotification(
    state: RoomState,
    params: Omit<RoomNotification, 'id' | 'createdAt'>
  ): RoomNotification {
    const ntf: RoomNotification = {
      ...params,
      id: generateId('ntf'),
      createdAt: Date.now(),
    };
    state.notifications.unshift(ntf);
    state.notifications = state.notifications.slice(0, 120);
    return ntf;
  }

  private fmt(state: RoomState, amount: number): string {
    return `${state.settings.currencySymbol}${amount.toLocaleString()}`;
  }

  public bankPay(
    code: string,
    actorId: string,
    payload: { toPlayerId: string; amount: number; note?: string; isPassGo?: boolean }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;
    if (state.bankerId !== actorId) return { ok: false, error: 'Only the Banker can pay from the Bank.' };

    const amount = Math.round(Number(payload.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Amount must be greater than zero.' };
    }

    const recipient = state.players.find((p) => p.id === payload.toPlayerId);
    if (!recipient) return { ok: false, error: 'Recipient player not found.' };

    if (!state.settings.unlimitedBank && state.bankBalance < amount) {
      return { ok: false, error: 'Bank reserve is insufficient for this payout.' };
    }

    if (!state.settings.unlimitedBank) {
      state.bankBalance -= amount;
    }
    recipient.balance += amount;

    const note = payload.note?.trim() || (payload.isPassGo ? 'Passed GO' : 'Bank payout');
    const tx = this.pushTransaction(state, {
      type: payload.isPassGo ? 'pass_go' : 'bank_pay',
      fromId: 'BANK',
      fromName: 'Bank',
      toId: recipient.id,
      toName: recipient.name,
      amount,
      note,
    });

    const notification = this.pushNotification(state, {
      category: 'bank_payout',
      title: payload.isPassGo ? 'Pass GO Bank Payout' : 'Bank Paid Player',
      message: `Bank paid ${this.fmt(state, amount)} to ${recipient.name}${note ? ` — ${note}` : ''}.`,
      amount,
      targetPlayerId: recipient.id,
      highlight: true,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        players: state.players,
        bankBalance: state.bankBalance,
        transaction: tx,
        notification,
      },
    };
  }

  public bankCollect(
    code: string,
    actorId: string,
    payload: { fromPlayerId: string; amount: number; note?: string }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;
    if (state.bankerId !== actorId) return { ok: false, error: 'Only the Banker can collect to the Bank.' };

    const amount = Math.round(Number(payload.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Amount must be greater than zero.' };
    }

    const payer = state.players.find((p) => p.id === payload.fromPlayerId);
    if (!payer) return { ok: false, error: 'Player not found.' };
    if (payer.balance < amount) {
      return { ok: false, error: `${payer.name} has insufficient funds for this amount.` };
    }

    payer.balance -= amount;
    if (!state.settings.unlimitedBank) {
      state.bankBalance += amount;
    }

    const note = payload.note?.trim() || 'Collected by Bank';
    const tx = this.pushTransaction(state, {
      type: 'bank_collect',
      fromId: payer.id,
      fromName: payer.name,
      toId: 'BANK',
      toName: 'Bank',
      amount,
      note,
    });

    const notification = this.pushNotification(state, {
      category: 'bank_collect',
      title: 'Paid to Bank',
      message: `${payer.name} paid ${this.fmt(state, amount)} to the Bank (${note}).`,
      amount,
      targetPlayerId: payer.id,
      highlight: false,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        players: state.players,
        bankBalance: state.bankBalance,
        transaction: tx,
        notification,
      },
    };
  }

  public transferMoney(
    code: string,
    actorId: string,
    payload: { toId: string; amount: number; note?: string }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;

    const sender = state.players.find((p) => p.id === actorId);
    if (!sender) return { ok: false, error: 'Sender not found.' };
    if (sender.isBankrupt) return { ok: false, error: 'Bankrupt players cannot send cash.' };

    const amount = Math.round(Number(payload.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Amount must be greater than zero.' };
    }
    if (sender.balance < amount) {
      return { ok: false, error: `Insufficient funds (${this.fmt(state, sender.balance)} available).` };
    }

    if (payload.toId === 'BANK') {
      sender.balance -= amount;
      if (!state.settings.unlimitedBank) {
        state.bankBalance += amount;
      }
      const note = payload.note?.trim() || 'Payment to Bank';
      const tx = this.pushTransaction(state, {
        type: 'bank_collect',
        fromId: sender.id,
        fromName: sender.name,
        toId: 'BANK',
        toName: 'Bank',
        amount,
        note,
      });
      const notification = this.pushNotification(state, {
        category: 'bank_collect',
        title: 'Player Paid Bank',
        message: `${sender.name} paid ${this.fmt(state, amount)} to the Bank${note ? ` — ${note}` : ''}.`,
        amount,
        targetPlayerId: sender.id,
        highlight: false,
      });
      this.scheduleSave();
      return {
        ok: true,
        event: {
          players: state.players,
          bankBalance: state.bankBalance,
          transaction: tx,
          notification,
        },
      };
    }

    if (payload.toId === sender.id) {
      return { ok: false, error: 'Cannot transfer money to yourself.' };
    }

    const recipient = state.players.find((p) => p.id === payload.toId);
    if (!recipient) return { ok: false, error: 'Recipient not found.' };

    sender.balance -= amount;
    recipient.balance += amount;

    const note = payload.note?.trim() || 'Player transfer';
    const tx = this.pushTransaction(state, {
      type: 'peer_transfer',
      fromId: sender.id,
      fromName: sender.name,
      toId: recipient.id,
      toName: recipient.name,
      amount,
      note,
    });
    const notification = this.pushNotification(state, {
      category: 'transfer',
      title: 'Player Transfer',
      message: `${sender.name} sent ${this.fmt(state, amount)} to ${recipient.name}${note ? ` — ${note}` : ''}.`,
      amount,
      targetPlayerId: recipient.id,
      highlight: false,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        players: state.players,
        transaction: tx,
        notification,
      },
    };
  }

  public managePlayer(
    code: string,
    actorId: string,
    payload: {
      targetPlayerId: string;
      action: 'toggle_bankrupt' | 'transfer_banker' | 'remove_player' | 'set_balance';
      amount?: number;
    }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;
    if (state.bankerId !== actorId) return { ok: false, error: 'Only the Banker can manage players.' };

    const target = state.players.find((p) => p.id === payload.targetPlayerId);
    if (!target) return { ok: false, error: 'Player not found.' };

    if (payload.action === 'toggle_bankrupt') {
      target.isBankrupt = !target.isBankrupt;
      const notification = this.pushNotification(state, {
        category: 'room',
        title: target.isBankrupt ? 'Player Declared Bankrupt' : 'Player Restored',
        message: target.isBankrupt
          ? `${target.name} was marked bankrupt by the Banker.`
          : `${target.name} was restored to active play.`,
        targetPlayerId: target.id,
        highlight: false,
      });
      this.scheduleSave();
      return { ok: true, event: { players: state.players, notification } };
    }

    if (payload.action === 'transfer_banker') {
      if (target.id === state.bankerId) {
        return { ok: false, error: `${target.name} is already the Banker.` };
      }
      for (const p of state.players) {
        p.isBanker = p.id === target.id;
      }
      state.bankerId = target.id;
      const notification = this.pushNotification(state, {
        category: 'room',
        title: 'New Banker Assigned',
        message: `${target.name} is now the room Banker.`,
        targetPlayerId: target.id,
        highlight: false,
      });
      this.scheduleSave();
      return {
        ok: true,
        event: {
          players: state.players,
          bankerId: state.bankerId,
          notification,
        },
      };
    }

    if (payload.action === 'remove_player') {
      if (target.id === state.bankerId) {
        return { ok: false, error: 'Transfer the Banker role before removing yourself.' };
      }
      state.players = state.players.filter((p) => p.id !== target.id);
      delete entry.tokens[target.id];
      const notification = this.pushNotification(state, {
        category: 'room',
        title: 'Player Removed',
        message: `${target.name} left the table.`,
        highlight: false,
      });
      this.scheduleSave();
      return {
        ok: true,
        event: {
          players: state.players,
          removedPlayerId: target.id,
          notification,
        },
      };
    }

    if (payload.action === 'set_balance') {
      const nextBalance = Math.max(0, Math.round(Number(payload.amount ?? 0)));
      const diff = nextBalance - target.balance;
      target.balance = nextBalance;
      const tx = this.pushTransaction(state, {
        type: 'bank_adjust',
        fromId: diff >= 0 ? 'BANK' : target.id,
        fromName: diff >= 0 ? 'Bank' : target.name,
        toId: diff >= 0 ? target.id : 'BANK',
        toName: diff >= 0 ? target.name : 'Bank',
        amount: Math.abs(diff),
        note: 'Balance adjusted by Banker',
      });
      const notification = this.pushNotification(state, {
        category: diff > 0 ? 'bank_payout' : 'room',
        title: 'Balance Adjusted',
        message: `Banker adjusted ${target.name}'s balance.`,
        amount: Math.abs(diff),
        targetPlayerId: target.id,
        highlight: diff > 0,
      });
      this.scheduleSave();
      return { ok: true, event: { players: state.players, transaction: tx, notification } };
    }

    return { ok: false, error: 'Unsupported player action.' };
  }

  public updateSettings(
    code: string,
    actorId: string,
    payload: Partial<RoomSettings> & { bankBalance?: number }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;
    if (state.bankerId !== actorId) return { ok: false, error: 'Only the Banker can update room settings.' };

    if (payload.name !== undefined) {
      const cleaned = payload.name.trim().slice(0, 40);
      if (cleaned) state.settings.name = cleaned;
    }
    if (payload.currencySymbol !== undefined) {
      const sym = payload.currencySymbol.trim().slice(0, 3);
      if (sym) state.settings.currencySymbol = sym;
    }
    if (payload.passGoAmount !== undefined) {
      state.settings.passGoAmount = Math.max(0, Math.round(Number(payload.passGoAmount)));
    }
    if (payload.startingCash !== undefined) {
      state.settings.startingCash = Math.max(0, Math.round(Number(payload.startingCash)));
    }
    if (payload.unlimitedBank !== undefined) {
      state.settings.unlimitedBank = Boolean(payload.unlimitedBank);
    }
    if (payload.bankBalance !== undefined && !state.settings.unlimitedBank) {
      state.bankBalance = Math.max(0, Math.round(Number(payload.bankBalance)));
    }

    const notification = this.pushNotification(state, {
      category: 'room',
      title: 'Room Settings Updated',
      message: `Banker updated table settings (Pass GO ${this.fmt(state, state.settings.passGoAmount)}).`,
      highlight: false,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        settings: state.settings,
        bankBalance: state.bankBalance,
        notification,
      },
    };
  }

  public createLoan(
    code: string,
    actorId: string,
    payload: {
      lenderId: string;
      borrowerId: string;
      principal: number;
      interestPercent: number;
      note?: string;
    }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;

    const principal = Math.round(Number(payload.principal));
    const interestPercent = Math.max(0, Math.min(200, Math.round(Number(payload.interestPercent || 0))));
    if (!Number.isFinite(principal) || principal <= 0) {
      return { ok: false, error: 'Loan amount must be greater than zero.' };
    }

    const borrower = state.players.find((p) => p.id === payload.borrowerId);
    if (!borrower) return { ok: false, error: 'Borrower not found.' };
    if (payload.lenderId === borrower.id) {
      return { ok: false, error: 'Borrower and lender cannot be the same player.' };
    }

    let lenderName = 'Bank';
    if (payload.lenderId !== 'BANK') {
      const lender = state.players.find((p) => p.id === payload.lenderId);
      if (!lender) return { ok: false, error: 'Lender not found.' };
      lenderName = lender.name;
    }

    const totalDue = Math.round(principal * (1 + interestPercent / 100));
    const isBankerIssuingBankLoan = payload.lenderId === 'BANK' && actorId === state.bankerId;
    const isPeerLenderIssuing = payload.lenderId !== 'BANK' && actorId === payload.lenderId;

    const loan: Loan = {
      id: generateId('ln'),
      lenderId: payload.lenderId,
      lenderName,
      borrowerId: borrower.id,
      borrowerName: borrower.name,
      principal,
      interestPercent,
      totalDue,
      amountRepaid: 0,
      status: 'pending',
      note: (payload.note || '').trim().slice(0, 120),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    // If the lender themselves initiated the loan (e.g., Banker issuing Bank loan), disburse immediately
    if (isBankerIssuingBankLoan || isPeerLenderIssuing) {
      if (payload.lenderId === 'BANK') {
        if (!state.settings.unlimitedBank && state.bankBalance < principal) {
          return { ok: false, error: 'Bank reserve is insufficient for this loan.' };
        }
        if (!state.settings.unlimitedBank) state.bankBalance -= principal;
      } else {
        const lender = state.players.find((p) => p.id === payload.lenderId)!;
        if (lender.balance < principal) {
          return { ok: false, error: `${lender.name} has insufficient funds to fund this loan.` };
        }
        lender.balance -= principal;
      }

      borrower.balance += principal;
      loan.status = 'active';
      state.loans.unshift(loan);

      const tx = this.pushTransaction(state, {
        type: 'loan_disburse',
        fromId: payload.lenderId,
        fromName: lenderName,
        toId: borrower.id,
        toName: borrower.name,
        amount: principal,
        note: `Loan issued (${interestPercent}% interest)${loan.note ? `: ${loan.note}` : ''}`,
      });

      const isBankDisburse = payload.lenderId === 'BANK';
      const notification = this.pushNotification(state, {
        category: isBankDisburse ? 'bank_payout' : 'loan',
        title: isBankDisburse ? 'Bank Loan Disbursed' : 'Player Loan Issued',
        message: `${lenderName} issued a ${this.fmt(state, principal)} loan to ${borrower.name} (${this.fmt(state, totalDue)} due).`,
        amount: principal,
        targetPlayerId: borrower.id,
        highlight: isBankDisburse,
      });

      this.scheduleSave();
      return {
        ok: true,
        event: {
          players: state.players,
          bankBalance: state.bankBalance,
          loan,
          transaction: tx,
          notification,
        },
      };
    }

    // Otherwise queue as pending request for approval
    state.loans.unshift(loan);
    const notification = this.pushNotification(state, {
      category: 'loan',
      title: 'Loan Requested',
      message: `${borrower.name} requested a ${this.fmt(state, principal)} loan from ${lenderName} (${interestPercent}% interest).`,
      amount: principal,
      targetPlayerId: payload.lenderId === 'BANK' ? state.bankerId : payload.lenderId,
      highlight: false,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        loan,
        notification,
      },
    };
  }

  public respondLoan(
    code: string,
    actorId: string,
    payload: { loanId: string; decision: 'approve' | 'decline' }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;

    const loan = state.loans.find((l) => l.id === payload.loanId);
    if (!loan) return { ok: false, error: 'Loan not found.' };
    if (loan.status !== 'pending') return { ok: false, error: 'This loan is no longer pending.' };

    const isAuthorized =
      loan.lenderId === 'BANK' ? actorId === state.bankerId : actorId === loan.lenderId;
    if (!isAuthorized) {
      return { ok: false, error: 'Only the lender (or Banker for Bank loans) can respond.' };
    }

    if (payload.decision === 'decline') {
      loan.status = 'declined';
      loan.updatedAt = Date.now();
      const notification = this.pushNotification(state, {
        category: 'loan',
        title: 'Loan Declined',
        message: `${loan.lenderName} declined ${loan.borrowerName}'s ${this.fmt(state, loan.principal)} loan request.`,
        targetPlayerId: loan.borrowerId,
        highlight: false,
      });
      this.scheduleSave();
      return { ok: true, event: { loan, notification } };
    }

    const borrower = state.players.find((p) => p.id === loan.borrowerId);
    if (!borrower) return { ok: false, error: 'Borrower is no longer in the room.' };

    if (loan.lenderId === 'BANK') {
      if (!state.settings.unlimitedBank && state.bankBalance < loan.principal) {
        return { ok: false, error: 'Bank reserve is insufficient to fund this loan.' };
      }
      if (!state.settings.unlimitedBank) {
        state.bankBalance -= loan.principal;
      }
    } else {
      const lender = state.players.find((p) => p.id === loan.lenderId);
      if (!lender) return { ok: false, error: 'Lender not found.' };
      if (lender.balance < loan.principal) {
        return { ok: false, error: `${lender.name} has insufficient funds to fund this loan.` };
      }
      lender.balance -= loan.principal;
    }

    borrower.balance += loan.principal;
    loan.status = 'active';
    loan.updatedAt = Date.now();

    const tx = this.pushTransaction(state, {
      type: 'loan_disburse',
      fromId: loan.lenderId,
      fromName: loan.lenderName,
      toId: borrower.id,
      toName: borrower.name,
      amount: loan.principal,
      note: `Loan approved (${loan.interestPercent}% interest)`,
    });

    const isBankLoan = loan.lenderId === 'BANK';
    const notification = this.pushNotification(state, {
      category: isBankLoan ? 'bank_payout' : 'loan',
      title: isBankLoan ? 'Bank Loan Paid Out' : 'Loan Approved',
      message: `${loan.lenderName} disbursed ${this.fmt(state, loan.principal)} to ${borrower.name}.`,
      amount: loan.principal,
      targetPlayerId: borrower.id,
      highlight: isBankLoan,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        players: state.players,
        bankBalance: state.bankBalance,
        loan,
        transaction: tx,
        notification,
      },
    };
  }

  public repayLoan(
    code: string,
    actorId: string,
    payload: { loanId: string; amount: number }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;

    const loan = state.loans.find((l) => l.id === payload.loanId);
    if (!loan) return { ok: false, error: 'Loan not found.' };
    if (loan.status !== 'active') return { ok: false, error: 'Only active loans can be repaid.' };

    if (actorId !== loan.borrowerId && actorId !== state.bankerId) {
      return { ok: false, error: 'Only the borrower or Banker can record repayment.' };
    }

    const borrower = state.players.find((p) => p.id === loan.borrowerId);
    if (!borrower) return { ok: false, error: 'Borrower not found.' };

    const remaining = Math.max(0, loan.totalDue - loan.amountRepaid);
    const amount = Math.min(remaining, Math.round(Number(payload.amount)));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Repayment amount must be greater than zero.' };
    }
    if (borrower.balance < amount) {
      return { ok: false, error: `${borrower.name} has insufficient funds for this repayment.` };
    }

    borrower.balance -= amount;
    if (loan.lenderId === 'BANK') {
      if (!state.settings.unlimitedBank) state.bankBalance += amount;
    } else {
      const lender = state.players.find((p) => p.id === loan.lenderId);
      if (lender) lender.balance += amount;
    }

    loan.amountRepaid += amount;
    if (loan.amountRepaid >= loan.totalDue) {
      loan.status = 'repaid';
    }
    loan.updatedAt = Date.now();

    const tx = this.pushTransaction(state, {
      type: 'loan_repay',
      fromId: borrower.id,
      fromName: borrower.name,
      toId: loan.lenderId,
      toName: loan.lenderName,
      amount,
      note: loan.status === 'repaid' ? 'Loan repaid in full' : 'Partial loan repayment',
    });

    const notification = this.pushNotification(state, {
      category: 'loan',
      title: loan.status === 'repaid' ? 'Loan Repaid in Full' : 'Loan Payment Received',
      message: `${borrower.name} paid ${this.fmt(state, amount)} toward loan from ${loan.lenderName}.`,
      amount,
      highlight: false,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        players: state.players,
        bankBalance: state.bankBalance,
        loan,
        transaction: tx,
        notification,
      },
    };
  }

  public createAgreement(
    code: string,
    actorId: string,
    payload: {
      counterpartyId: string;
      title: string;
      terms: string;
      cashTransferAmount: number;
      cashDirection: AgreementCashDirection;
      settleOnAccept: boolean;
    }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;

    const proposer = state.players.find((p) => p.id === actorId);
    const counterparty = state.players.find((p) => p.id === payload.counterpartyId);
    if (!proposer || !counterparty) return { ok: false, error: 'Both agreement players must exist.' };
    if (proposer.id === counterparty.id) return { ok: false, error: 'Pick another player for the agreement.' };

    const title = payload.title.trim().slice(0, 60);
    const terms = payload.terms.trim().slice(0, 300);
    if (!title || !terms) {
      return { ok: false, error: 'Agreement title and terms are required.' };
    }

    const cashAmount = Math.max(0, Math.round(Number(payload.cashTransferAmount || 0)));
    const direction: AgreementCashDirection = cashAmount > 0 ? payload.cashDirection : 'none';

    const agreement: Agreement = {
      id: generateId('agr'),
      proposerId: proposer.id,
      proposerName: proposer.name,
      counterpartyId: counterparty.id,
      counterpartyName: counterparty.name,
      title,
      terms,
      cashTransferAmount: cashAmount,
      cashDirection: direction,
      settleOnAccept: Boolean(payload.settleOnAccept) && cashAmount > 0,
      cashSettled: false,
      status: 'pending',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    state.agreements.unshift(agreement);
    const notification = this.pushNotification(state, {
      category: 'agreement',
      title: 'New Agreement Proposed',
      message: `${proposer.name} proposed "${title}" to ${counterparty.name}.`,
      amount: cashAmount > 0 ? cashAmount : undefined,
      targetPlayerId: counterparty.id,
      highlight: false,
    });

    this.scheduleSave();
    return {
      ok: true,
      event: {
        agreement,
        notification,
      },
    };
  }

  public respondAgreement(
    code: string,
    actorId: string,
    payload: { agreementId: string; decision: 'accept' | 'decline' | 'settle' | 'void' }
  ): { ok: true; event: RoomEventPayload } | { ok: false; error: string } {
    const entry = this.rooms.get(code);
    if (!entry) return { ok: false, error: 'Room not found.' };
    const state = entry.state;

    const agreement = state.agreements.find((a) => a.id === payload.agreementId);
    if (!agreement) return { ok: false, error: 'Agreement not found.' };

    const isParticipant =
      actorId === agreement.proposerId || actorId === agreement.counterpartyId;
    const isBanker = actorId === state.bankerId;

    if (payload.decision === 'decline') {
      if (actorId !== agreement.counterpartyId) {
        return { ok: false, error: 'Only the counterparty can decline this proposal.' };
      }
      if (agreement.status !== 'pending') return { ok: false, error: 'Agreement is not pending.' };
      agreement.status = 'declined';
      agreement.updatedAt = Date.now();
      const notification = this.pushNotification(state, {
        category: 'agreement',
        title: 'Agreement Declined',
        message: `${agreement.counterpartyName} declined "${agreement.title}".`,
        targetPlayerId: agreement.proposerId,
        highlight: false,
      });
      this.scheduleSave();
      return { ok: true, event: { agreement, notification } };
    }

    if (payload.decision === 'void') {
      if (!isParticipant && !isBanker) {
        return { ok: false, error: 'Only participants or the Banker can void an agreement.' };
      }
      agreement.status = 'voided';
      agreement.updatedAt = Date.now();
      const notification = this.pushNotification(state, {
        category: 'agreement',
        title: 'Agreement Voided',
        message: `"${agreement.title}" between ${agreement.proposerName} & ${agreement.counterpartyName} was voided.`,
        highlight: false,
      });
      this.scheduleSave();
      return { ok: true, event: { agreement, notification } };
    }

    const executeCashIfNeeded = (): { ok: true; tx?: Transaction } | { ok: false; error: string } => {
      if (agreement.cashSettled || agreement.cashTransferAmount <= 0 || agreement.cashDirection === 'none') {
        return { ok: true };
      }
      const payerId =
        agreement.cashDirection === 'proposer_pays' ? agreement.proposerId : agreement.counterpartyId;
      const receiverId =
        agreement.cashDirection === 'proposer_pays' ? agreement.counterpartyId : agreement.proposerId;

      const payer = state.players.find((p) => p.id === payerId);
      const receiver = state.players.find((p) => p.id === receiverId);
      if (!payer || !receiver) return { ok: false, error: 'Agreement players not found.' };
      if (payer.balance < agreement.cashTransferAmount) {
        return {
          ok: false,
          error: `${payer.name} needs ${this.fmt(state, agreement.cashTransferAmount)} to settle this deal.`,
        };
      }

      payer.balance -= agreement.cashTransferAmount;
      receiver.balance += agreement.cashTransferAmount;
      agreement.cashSettled = true;

      const tx = this.pushTransaction(state, {
        type: 'agreement_settle',
        fromId: payer.id,
        fromName: payer.name,
        toId: receiver.id,
        toName: receiver.name,
        amount: agreement.cashTransferAmount,
        note: `Agreement: ${agreement.title}`,
      });
      return { ok: true, tx };
    };

    if (payload.decision === 'accept') {
      if (actorId !== agreement.counterpartyId) {
        return { ok: false, error: 'Only the counterparty can accept this proposal.' };
      }
      if (agreement.status !== 'pending') return { ok: false, error: 'Agreement is not pending.' };

      let tx: Transaction | undefined;
      if (agreement.settleOnAccept && agreement.cashTransferAmount > 0) {
        const res = executeCashIfNeeded();
        if (!res.ok) return res;
        tx = res.tx;
      }

      agreement.status = 'active';
      agreement.updatedAt = Date.now();
      const notification = this.pushNotification(state, {
        category: 'agreement',
        title: 'Agreement Accepted',
        message: `${agreement.counterpartyName} accepted "${agreement.title}" with ${agreement.proposerName}.`,
        amount: tx ? tx.amount : undefined,
        highlight: false,
      });
      this.scheduleSave();
      return {
        ok: true,
        event: {
          players: tx ? state.players : undefined,
          agreement,
          transaction: tx,
          notification,
        },
      };
    }

    if (payload.decision === 'settle') {
      if (!isParticipant && !isBanker) {
        return { ok: false, error: 'Only participants or the Banker can settle an agreement.' };
      }
      if (agreement.status !== 'active') {
        return { ok: false, error: 'Only active agreements can be settled.' };
      }
      const res = executeCashIfNeeded();
      if (!res.ok) return res;
      agreement.status = 'settled';
      agreement.updatedAt = Date.now();

      const notification = this.pushNotification(state, {
        category: 'agreement',
        title: 'Agreement Settled',
        message: `"${agreement.title}" was marked settled${res.tx ? ` (${this.fmt(state, res.tx.amount)} transferred)` : ''}.`,
        amount: res.tx?.amount,
        highlight: false,
      });
      this.scheduleSave();
      return {
        ok: true,
        event: {
          players: res.tx ? state.players : undefined,
          agreement,
          transaction: res.tx,
          notification,
        },
      };
    }

    return { ok: false, error: 'Invalid agreement action.' };
  }
}
