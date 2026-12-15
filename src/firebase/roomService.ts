import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { store } from '../store';
import { clearRoomState } from '../store/actions';
import { setAgreementsList } from '../store/slices/agreementsSlice';
import { setLoansList } from '../store/slices/loansSlice';
import {
  hydrateReadIds,
  pushToast,
  setNotificationsList,
} from '../store/slices/notificationsSlice';
import {
  setConnectionStatus,
  setPlayersSnapshot,
  setRoomError,
  setRoomMeta,
  setSessionCredentials,
} from '../store/slices/roomSlice';
import { setTransactionsList } from '../store/slices/transactionsSlice';
import { setActionBannerError } from '../store/slices/uiSlice';
import {
  PLAYER_AVATAR_COLORS,
  type Agreement,
  type AgreementCashDirection,
  type AgreementClause,
  type Loan,
  type NotificationCategory,
  type Player,
  type RoomNotification,
  type RoomSettings,
  type RoomSummary,
  type SessionCredentials,
  type Transaction,
  type TransactionType,
} from '../types/monopoly';
import { playNotificationTone } from '../utils/soundEffects';
import { auth, db, handleFirestoreError, OperationType } from './client';

const SESSION_KEY = 'monovault_session_v2';
const READ_KEY_PREFIX = 'monovault_read_';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}

function tsToMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function formatMoneySimple(currency: string, amount: number): string {
  return `${currency}${Math.round(amount).toLocaleString('en-US')}`;
}

function getGooglePhotoUrl(): string | undefined {
  const raw = auth.currentUser?.photoURL;
  if (typeof raw === 'string' && raw.startsWith('https://') && raw.length <= 512) {
    return raw;
  }
  return undefined;
}

function normalizeAgreementClauses(raw: unknown): AgreementClause[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((c) => {
      const totalUses = Math.max(1, Math.min(100, Math.round(Number(c.totalUses ?? 1) || 1)));
      const usedCount = Math.max(0, Math.min(totalUses, Math.round(Number(c.usedCount ?? 0))));
      return {
        id: String(c.id || createSafeId('cls')),
        label: String(c.label || ''),
        providerId: String(c.providerId || ''),
        providerName: String(c.providerName || ''),
        beneficiaryId: String(c.beneficiaryId || ''),
        beneficiaryName: String(c.beneficiaryName || ''),
        totalUses,
        usedCount,
      };
    })
    .filter((c) => c.label.length > 0 && c.providerId && c.beneficiaryId);
}

function buildNotificationDoc(params: {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  amount?: number;
  highlight: boolean;
  createdBy: string;
}) {
  const base: Record<string, unknown> = {
    id: params.id,
    category: params.category,
    title: params.title.slice(0, 60),
    message: params.message.slice(0, 200),
    highlight: params.highlight,
    createdBy: params.createdBy,
    createdAt: serverTimestamp(),
  };
  if (params.amount !== undefined && Number.isFinite(params.amount)) {
    base.amount = Math.max(0, Math.round(params.amount));
  }
  return base;
}

class FirebaseRoomService {
  private activeRoomCode: string | null = null;
  private unsubscribers: Unsubscribe[] = [];

  public saveSession(creds: SessionCredentials): void {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(creds));
    } catch {
      // Ignore storage quota errors
    }
  }

  public loadSavedSession(): SessionCredentials | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SessionCredentials;
      if (parsed?.code && parsed?.playerId) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  public clearSavedSession(code?: string): void {
    try {
      localStorage.removeItem(SESSION_KEY);
      if (code) {
        localStorage.removeItem(`${READ_KEY_PREFIX}${code}`);
      }
    } catch {
      // Ignore
    }
  }

  public clearAllLocalReadIds(): void {
    try {
      const keysToDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith(READ_KEY_PREFIX)) {
          keysToDelete.push(key);
        }
      }
      for (const k of keysToDelete) {
        localStorage.removeItem(k);
      }
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }
  }

  public loadReadIds(code: string): string[] {
    try {
      const raw = localStorage.getItem(`${READ_KEY_PREFIX}${code}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public saveReadIds(code: string, readIds: string[]): void {
    try {
      localStorage.setItem(`${READ_KEY_PREFIX}${code}`, JSON.stringify(readIds.slice(-150)));
    } catch {
      // Ignore
    }
  }

  private requireUid(): string {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      throw new GameRuleError('Please sign in with Google first.');
    }
    return uid;
  }

  private detachListeners(): void {
    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore
      }
    }
    this.unsubscribers = [];
    this.activeRoomCode = null;
  }

  public disconnectLocal(noticeMessage?: string): void {
    const prevCode = this.activeRoomCode || undefined;
    this.detachListeners();
    this.clearSavedSession(prevCode);
    store.dispatch(clearRoomState());
    if (noticeMessage) {
      store.dispatch(setRoomError(noticeMessage));
    }
  }

  private async syncCurrentUserPhoto(roomCode: string, uid: string): Promise<void> {
    const photoUrl = getGooglePhotoUrl();
    if (!photoUrl) return;
    try {
      const playerRef = doc(db, 'rooms', roomCode, 'players', uid);
      const snap = await getDoc(playerRef);
      if (snap.exists() && snap.data().photoUrl !== photoUrl) {
        await updateDoc(playerRef, {
          photoUrl,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-critical avatar sync failure should not block gameplay
    }
  }

  public subscribeToRoom(roomCode: string): void {
    const uid = this.requireUid();
    const cleanedCode = roomCode.trim().toUpperCase();
    this.detachListeners();
    this.activeRoomCode = cleanedCode;
    this.saveSession({ code: cleanedCode, playerId: uid });

    store.dispatch(setSessionCredentials({ code: cleanedCode, playerId: uid }));
    store.dispatch(setConnectionStatus('connecting'));
    store.dispatch(hydrateReadIds(this.loadReadIds(cleanedCode)));
    void this.syncCurrentUserPhoto(cleanedCode, uid);

    let playersInitialized = false;
    let notificationsInitialized = false;

    const handleSubError = async (err: unknown, path: string, op: OperationType) => {
      if (this.activeRoomCode !== cleanedCode) return;
      try {
        const roomSnap = await getDocFromServer(doc(db, 'rooms', cleanedCode));
        if (!roomSnap.exists()) {
          this.disconnectLocal('This room was deleted and cleared.');
          return;
        }
        const members = roomSnap.data()?.memberUids;
        if (Array.isArray(members) && !members.includes(uid)) {
          this.disconnectLocal('You were removed from the room.');
          return;
        }
      } catch {
        // Fall through to structured error handler
      }
      handleFirestoreError(err, op, path);
    };

    // 1. Room metadata listener
    const roomRef = doc(db, 'rooms', cleanedCode);
    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        if (!snap.exists()) {
          if (snap.metadata.fromCache) return;
          this.disconnectLocal('This room was deleted and cleared.');
          return;
        }
        const data = snap.data();
        const members: string[] = Array.isArray(data.memberUids) ? data.memberUids : [];
        if (!members.includes(uid)) {
          if (snap.metadata.fromCache) return;
          this.disconnectLocal('You are no longer a member of this room.');
          return;
        }
        store.dispatch(
          setRoomMeta({
            code: String(data.code || cleanedCode),
            ownerUid: String(data.ownerUid || ''),
            settings: data.settings as RoomSettings,
            bankBalance: Number(data.bankBalance ?? 0),
            bankerId: String(data.bankerId || ''),
          })
        );
      },
      (err) => {
        void handleSubError(err, `rooms/${cleanedCode}`, OperationType.GET);
      }
    );

    // 2. Players listener
    const playersPath = `rooms/${cleanedCode}/players`;
    const playersQ = query(
      collection(db, playersPath),
      orderBy('joinedAt', 'asc'),
      limit(16)
    );
    const unsubPlayers = onSnapshot(
      playersQ,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        let totalCashInFlow = 0;
        const players: Player[] = snap.docs.map((d) => {
          const data = d.data();
          const id = String(data.id || d.id);
          const rawBal = Number(data.balance ?? 0);
          totalCashInFlow += Number.isFinite(rawBal) ? rawBal : 0;
          const photoUrl =
            typeof data.photoUrl === 'string' && data.photoUrl.startsWith('https://')
              ? data.photoUrl
              : undefined;
          return {
            id,
            name: String(data.name || 'Player'),
            color: String(data.color || PLAYER_AVATAR_COLORS[0]),
            photoUrl,
            balance: id === uid ? rawBal : undefined,
            isBanker: Boolean(data.isBanker),
            isBankrupt: Boolean(data.isBankrupt),
            joinedAt: tsToMillis(data.joinedAt),
          };
        });
        if (playersInitialized && !players.some((p) => p.id === uid)) {
          this.disconnectLocal('You were removed from the room by the Banker.');
          return;
        }
        playersInitialized = true;
        store.dispatch(setPlayersSnapshot({ players, totalCashInFlow }));
      },
      (err) => {
        void handleSubError(err, playersPath, OperationType.LIST);
      }
    );

    // 3. Transactions listener
    const txPath = `rooms/${cleanedCode}/transactions`;
    const txQ = query(collection(db, txPath), orderBy('createdAt', 'desc'), limit(150));
    const unsubTx = onSnapshot(
      txQ,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        const txs: Transaction[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            type: data.type as TransactionType,
            fromId: String(data.fromId || ''),
            fromName: String(data.fromName || ''),
            toId: String(data.toId || ''),
            toName: String(data.toName || ''),
            amount: Number(data.amount ?? 0),
            note: String(data.note || ''),
            createdAt: tsToMillis(data.createdAt),
          };
        });
        store.dispatch(setTransactionsList(txs));
      },
      (err) => {
        void handleSubError(err, txPath, OperationType.LIST);
      }
    );

    // 4. Loans listener
    const loansPath = `rooms/${cleanedCode}/loans`;
    const loansQ = query(collection(db, loansPath), orderBy('createdAt', 'desc'), limit(100));
    const unsubLoans = onSnapshot(
      loansQ,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        const loans: Loan[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            lenderId: String(data.lenderId || ''),
            lenderName: String(data.lenderName || ''),
            borrowerId: String(data.borrowerId || ''),
            borrowerName: String(data.borrowerName || ''),
            principal: Number(data.principal ?? 0),
            interestPercent: Number(data.interestPercent ?? 0),
            totalDue: Number(data.totalDue ?? 0),
            amountRepaid: Number(data.amountRepaid ?? 0),
            status: data.status as Loan['status'],
            note: String(data.note || ''),
            createdAt: tsToMillis(data.createdAt),
            updatedAt: tsToMillis(data.updatedAt),
          };
        });
        store.dispatch(setLoansList(loans));
      },
      (err) => {
        void handleSubError(err, loansPath, OperationType.LIST);
      }
    );

    // 5. Agreements listener
    const agreementsPath = `rooms/${cleanedCode}/agreements`;
    const agreementsQ = query(
      collection(db, agreementsPath),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const unsubAgreements = onSnapshot(
      agreementsQ,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        const agreements: Agreement[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            proposerId: String(data.proposerId || ''),
            proposerName: String(data.proposerName || ''),
            counterpartyId: String(data.counterpartyId || ''),
            counterpartyName: String(data.counterpartyName || ''),
            title: String(data.title || ''),
            terms: String(data.terms || ''),
            clauses: normalizeAgreementClauses(data.clauses),
            pendingApprovalBy:
              typeof data.pendingApprovalBy === 'string' && data.pendingApprovalBy
                ? data.pendingApprovalBy
                : String(data.counterpartyId || ''),
            cancelRequestedBy:
              typeof data.cancelRequestedBy === 'string' && data.cancelRequestedBy
                ? data.cancelRequestedBy
                : undefined,
            cashTransferAmount: Number(data.cashTransferAmount ?? 0),
            cashDirection: data.cashDirection as AgreementCashDirection,
            settleOnAccept: Boolean(data.settleOnAccept),
            cashSettled: Boolean(data.cashSettled),
            status: data.status as Agreement['status'],
            createdAt: tsToMillis(data.createdAt),
            updatedAt: tsToMillis(data.updatedAt),
          };
        });
        store.dispatch(setAgreementsList(agreements));
      },
      (err) => {
        void handleSubError(err, agreementsPath, OperationType.LIST);
      }
    );

    // 6. Notifications listener
    const ntfPath = `rooms/${cleanedCode}/notifications`;
    const ntfQ = query(collection(db, ntfPath), orderBy('createdAt', 'desc'), limit(100));
    const unsubNtfs = onSnapshot(
      ntfQ,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        const ntfs: RoomNotification[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            category: data.category as NotificationCategory,
            title: String(data.title || ''),
            message: String(data.message || ''),
            amount: data.amount !== undefined ? Number(data.amount) : undefined,
            highlight: Boolean(data.highlight),
            createdAt: tsToMillis(data.createdAt),
          };
        });
        store.dispatch(setNotificationsList(ntfs));

        if (notificationsInitialized) {
          for (const change of snap.docChanges()) {
            if (change.type === 'added') {
              const data = change.doc.data();
              const category = data.category as NotificationCategory;
              store.dispatch(
                pushToast({
                  id: String(data.id || change.doc.id),
                  category,
                  title: String(data.title || ''),
                  message: String(data.message || ''),
                  amount: data.amount !== undefined ? Number(data.amount) : undefined,
                  highlight: Boolean(data.highlight),
                  createdAt: tsToMillis(data.createdAt),
                })
              );
              playNotificationTone(category);
            }
          }
        }
        notificationsInitialized = true;
      },
      (err) => {
        void handleSubError(err, ntfPath, OperationType.LIST);
      }
    );

    this.unsubscribers = [
      unsubRoom,
      unsubPlayers,
      unsubTx,
      unsubLoans,
      unsubAgreements,
      unsubNtfs,
    ];
  }

  public async tryRestoreSession(uid: string): Promise<boolean> {
    const saved = this.loadSavedSession();
    if (!saved || saved.playerId !== uid) return false;
    const cleaned = saved.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
      this.clearSavedSession();
      return false;
    }
    try {
      const roomSnap = await getDoc(doc(db, 'rooms', cleaned));
      if (!roomSnap.exists()) {
        this.clearSavedSession(cleaned);
        return false;
      }
      const members: string[] = Array.isArray(roomSnap.data().memberUids)
        ? roomSnap.data().memberUids
        : [];
      if (!members.includes(uid)) {
        this.clearSavedSession(cleaned);
        return false;
      }
      this.subscribeToRoom(cleaned);
      return true;
    } catch {
      this.clearSavedSession(cleaned);
      return false;
    }
  }

  public async listMyRooms(): Promise<RoomSummary[]> {
    const uid = this.requireUid();
    const path = 'rooms';
    try {
      const q = query(
        collection(db, path),
        where('memberUids', 'array-contains', uid),
        limit(12)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => {
        const data = d.data();
        const settings = data.settings as RoomSettings;
        const members = Array.isArray(data.memberUids) ? data.memberUids : [];
        return {
          code: String(data.code || d.id),
          name: String(settings?.name || 'Monopoly Table'),
          currencySymbol: String(settings?.currencySymbol || '$'),
          startingCash: Number(settings?.startingCash ?? 1500),
          passGoAmount: Number(settings?.passGoAmount ?? 200),
          playerCount: members.length,
          isBanker: data.bankerId === uid || data.ownerUid === uid,
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  public async previewRoom(code: string): Promise<RoomSummary | null> {
    const cleaned = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleaned)) return null;
    const uid = auth.currentUser?.uid;
    if (!uid) return null;
    const path = `rooms/${cleaned}`;
    try {
      const snap = await getDoc(doc(db, 'rooms', cleaned));
      if (!snap.exists()) return null;
      const data = snap.data();
      const settings = data.settings as RoomSettings;
      const members = Array.isArray(data.memberUids) ? data.memberUids : [];
      return {
        code: String(data.code || cleaned),
        name: String(settings?.name || 'Monopoly Table'),
        currencySymbol: String(settings?.currencySymbol || '$'),
        startingCash: Number(settings?.startingCash ?? 1500),
        passGoAmount: Number(settings?.passGoAmount ?? 200),
        playerCount: members.length,
        isBanker: data.bankerId === uid || data.ownerUid === uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  public async createRoom(params: {
    hostName: string;
    settings: Partial<RoomSettings>;
  }): Promise<string> {
    const uid = this.requireUid();
    const trimmedName = params.hostName.trim().slice(0, 32);
    if (!trimmedName) {
      throw new GameRuleError('Enter your name to open a room as Banker.');
    }

    let code = generateRoomCode();
    for (let i = 0; i < 6; i += 1) {
      const existing = await getDoc(doc(db, 'rooms', code));
      if (!existing.exists()) break;
      code = generateRoomCode();
    }

    const startingCash = Math.max(0, Math.min(1000000, Math.round(params.settings.startingCash ?? 1500)));
    const passGoAmount = Math.max(0, Math.min(100000, Math.round(params.settings.passGoAmount ?? 200)));
    const settings: RoomSettings = {
      name: (params.settings.name?.trim() || `${trimmedName}'s Table`).slice(0, 40),
      currencySymbol: (params.settings.currencySymbol || '$').slice(0, 4),
      startingCash,
      passGoAmount,
      unlimitedBank: params.settings.unlimitedBank ?? true,
    };

    const bankBalance = settings.unlimitedBank ? 0 : 20580;
    const batch = writeBatch(db);
    const roomRef = doc(db, 'rooms', code);
    const playerRef = doc(db, 'rooms', code, 'players', uid);
    const ntfId = createSafeId('ntf');
    const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

    batch.set(roomRef, {
      code,
      ownerUid: uid,
      bankerId: uid,
      bankBalance,
      memberUids: [uid],
      settings,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const photoUrl = getGooglePhotoUrl();
    const playerDoc: Record<string, unknown> = {
      id: uid,
      name: trimmedName,
      color: PLAYER_AVATAR_COLORS[0],
      balance: startingCash,
      isBanker: true,
      isBankrupt: false,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoUrl) {
      playerDoc.photoUrl = photoUrl;
    }

    batch.set(playerRef, playerDoc);

    batch.set(
      ntfRef,
      buildNotificationDoc({
        id: ntfId,
        category: 'room',
        title: 'Room Opened',
        message: `${trimmedName} opened "${settings.name}" as Banker.`,
        highlight: false,
        createdBy: uid,
      })
    );

    try {
      await batch.commit();
      this.subscribeToRoom(code);
      return code;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `rooms/${code}`);
    }
  }

  public async joinRoom(params: { code: string; playerName: string }): Promise<string> {
    const uid = this.requireUid();
    const cleaned = params.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
      throw new GameRuleError('Enter a valid 6-character room code.');
    }
    const trimmedName = params.playerName.trim().slice(0, 32);
    if (!trimmedName) {
      throw new GameRuleError('Enter your player name.');
    }

    const roomRef = doc(db, 'rooms', cleaned);
    const playerRef = doc(db, 'rooms', cleaned, 'players', uid);
    const ntfId = createSafeId('ntf');
    const ntfRef = doc(db, 'rooms', cleaned, 'notifications', ntfId);

    try {
      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found. Check the 6-character code.');
        }
        const roomData = roomSnap.data();
        const members: string[] = Array.isArray(roomData.memberUids) ? roomData.memberUids : [];
        if (members.includes(uid)) {
          const existingPlayerSnap = await tx.get(playerRef);
          if (existingPlayerSnap.exists()) {
            return;
          }
        }

        if (members.length >= 16) {
          throw new GameRuleError('This table is full (16 players max).');
        }

        const settings = roomData.settings as RoomSettings;
        const color = PLAYER_AVATAR_COLORS[members.length % PLAYER_AVATAR_COLORS.length];

        if (!members.includes(uid)) {
          tx.update(roomRef, {
            memberUids: [...members, uid],
            updatedAt: serverTimestamp(),
          });
        }

        const photoUrl = getGooglePhotoUrl();
        const playerDoc: Record<string, unknown> = {
          id: uid,
          name: trimmedName,
          color,
          balance: Number(settings?.startingCash ?? 1500),
          isBanker: false,
          isBankrupt: false,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (photoUrl) {
          playerDoc.photoUrl = photoUrl;
        }

        tx.set(playerRef, playerDoc);

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Player Joined',
            message: `${trimmedName} joined the table.`,
            highlight: false,
            createdBy: uid,
          })
        );
      });

      this.subscribeToRoom(cleaned);
      return cleaned;
    } catch (error) {
      if (error instanceof GameRuleError) throw error;
      handleFirestoreError(error, OperationType.WRITE, `rooms/${cleaned}`);
    }
  }

  private async runRoomAction(
    fn: (roomCode: string, uid: string) => Promise<void>,
    pathLabel: string
  ): Promise<boolean> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      store.dispatch(setActionBannerError('No active room session.'));
      return false;
    }
    try {
      await fn(code, uid);
      return true;
    } catch (error) {
      if (error instanceof GameRuleError) {
        store.dispatch(setActionBannerError(error.message));
        return false;
      }
      handleFirestoreError(error, OperationType.WRITE, `rooms/${code}/${pathLabel}`);
    }
  }

  public async bankPay(params: {
    toPlayerId: string;
    amount: number;
    note?: string;
    isPassGo?: boolean;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const amount = Math.round(params.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new GameRuleError('Amount must be greater than zero.');
      }

      const roomRef = doc(db, 'rooms', code);
      const targetRef = doc(db, 'rooms', code, 'players', params.toPlayerId);
      const txId = createSafeId('tx');
      const txRef = doc(db, 'rooms', code, 'transactions', txId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const targetSnap = await tx.get(targetRef);
        if (!roomSnap.exists() || !targetSnap.exists()) {
          throw new GameRuleError('Player or room not found.');
        }
        const roomData = roomSnap.data();
        if (roomData.bankerId !== uid) {
          throw new GameRuleError('Only the Banker can issue bank payouts.');
        }
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const targetData = targetSnap.data();

        if (!settings.unlimitedBank) {
          const currentBank = Number(roomData.bankBalance ?? 0);
          if (currentBank < amount) {
            throw new GameRuleError('Insufficient funds in the Bank Vault.');
          }
          tx.update(roomRef, {
            bankBalance: currentBank - amount,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(targetRef, {
          balance: Number(targetData.balance ?? 0) + amount,
          updatedAt: serverTimestamp(),
        });

        const note = (params.note || (params.isPassGo ? 'Passed GO' : 'Bank payout')).slice(0, 100);
        tx.set(txRef, {
          id: txId,
          type: params.isPassGo ? 'pass_go' : 'bank_pay',
          fromId: 'BANK',
          fromName: 'Bank',
          toId: targetData.id,
          toName: String(targetData.name),
          amount,
          note,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'bank_payout',
            title: params.isPassGo ? 'Pass GO Payout' : 'Bank Payment Sent',
            message: `Bank paid ${formatMoneySimple(curr, amount)} to ${targetData.name}${note ? ` (${note})` : ''}.`,
            amount,
            highlight: true,
            createdBy: uid,
          })
        );
      });
    }, 'bankPay');
  }

  public async bankPassGo(toPlayerId: string): Promise<boolean> {
    const passGo = store.getState().room.settings?.passGoAmount ?? 200;
    return this.bankPay({
      toPlayerId,
      amount: passGo,
      note: 'Passed GO',
      isPassGo: true,
    });
  }

  public async bankCollect(params: {
    fromPlayerId: string;
    amount: number;
    note?: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const amount = Math.round(params.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new GameRuleError('Amount must be greater than zero.');
      }

      const roomRef = doc(db, 'rooms', code);
      const payerRef = doc(db, 'rooms', code, 'players', params.fromPlayerId);
      const txId = createSafeId('tx');
      const txRef = doc(db, 'rooms', code, 'transactions', txId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const payerSnap = await tx.get(payerRef);
        if (!roomSnap.exists() || !payerSnap.exists()) {
          throw new GameRuleError('Player or room not found.');
        }
        const roomData = roomSnap.data();
        if (roomData.bankerId !== uid) {
          throw new GameRuleError('Only the Banker can collect funds for the Bank.');
        }
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const payerData = payerSnap.data();
        const payerBal = Number(payerData.balance ?? 0);
        if (payerBal < amount) {
          throw new GameRuleError(`${payerData.name} does not have enough funds for this collection.`);
        }

        tx.update(payerRef, {
          balance: payerBal - amount,
          updatedAt: serverTimestamp(),
        });

        if (!settings.unlimitedBank) {
          tx.update(roomRef, {
            bankBalance: Number(roomData.bankBalance ?? 0) + amount,
            updatedAt: serverTimestamp(),
          });
        }

        const note = (params.note || 'Bank collection').slice(0, 100);
        tx.set(txRef, {
          id: txId,
          type: 'bank_collect',
          fromId: payerData.id,
          fromName: String(payerData.name),
          toId: 'BANK',
          toName: 'Bank',
          amount,
          note,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'bank_collect',
            title: 'Bank Collection',
            message: `${payerData.name} paid ${formatMoneySimple(curr, amount)} to the Bank${note ? ` (${note})` : ''}.`,
            amount,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'bankCollect');
  }

  public async transferMoney(params: {
    toId: string;
    amount: number;
    note?: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const amount = Math.round(params.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new GameRuleError('Amount must be greater than zero.');
      }
      if (params.toId === uid) {
        throw new GameRuleError('Choose another player or the Bank.');
      }

      const roomRef = doc(db, 'rooms', code);
      const senderRef = doc(db, 'rooms', code, 'players', uid);
      const txId = createSafeId('tx');
      const txRef = doc(db, 'rooms', code, 'transactions', txId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const senderSnap = await tx.get(senderRef);
        if (!roomSnap.exists() || !senderSnap.exists()) {
          throw new GameRuleError('Player or room not found.');
        }
        const roomData = roomSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const senderData = senderSnap.data();

        if (senderData.isBankrupt) {
          throw new GameRuleError('Bankrupt players cannot send cash.');
        }

        const senderBal = Number(senderData.balance ?? 0);
        if (senderBal < amount) {
          throw new GameRuleError(`Insufficient funds (${formatMoneySimple(curr, senderBal)} available).`);
        }

        if (params.toId === 'BANK') {
          tx.update(senderRef, {
            balance: senderBal - amount,
            updatedAt: serverTimestamp(),
          });
          if (!settings.unlimitedBank) {
            tx.update(roomRef, {
              bankBalance: Number(roomData.bankBalance ?? 0) + amount,
              updatedAt: serverTimestamp(),
            });
          }
          const note = (params.note || 'Payment to Bank').slice(0, 100);
          tx.set(txRef, {
            id: txId,
            type: 'bank_collect',
            fromId: uid,
            fromName: String(senderData.name),
            toId: 'BANK',
            toName: 'Bank',
            amount,
            note,
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'bank_collect',
              title: 'Paid Bank',
              message: `${senderData.name} paid ${formatMoneySimple(curr, amount)} to the Bank${note ? ` (${note})` : ''}.`,
              amount,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        const recipientRef = doc(db, 'rooms', code, 'players', params.toId);
        const recipientSnap = await tx.get(recipientRef);
        if (!recipientSnap.exists()) {
          throw new GameRuleError('Recipient player not found.');
        }
        const recipientData = recipientSnap.data();

        tx.update(senderRef, {
          balance: senderBal - amount,
          updatedAt: serverTimestamp(),
        });
        tx.update(recipientRef, {
          balance: Number(recipientData.balance ?? 0) + amount,
          updatedAt: serverTimestamp(),
        });

        const note = (params.note || 'Player transfer').slice(0, 100);
        tx.set(txRef, {
          id: txId,
          type: 'peer_transfer',
          fromId: uid,
          fromName: String(senderData.name),
          toId: recipientData.id,
          toName: String(recipientData.name),
          amount,
          note,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'transfer',
            title: 'Player Transfer',
            message: `${senderData.name} sent ${formatMoneySimple(curr, amount)} to ${recipientData.name}${note ? ` (${note})` : ''}.`,
            amount,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'transferMoney');
  }

  public async managePlayer(params: {
    targetPlayerId: string;
    action: 'toggle_bankrupt' | 'transfer_banker' | 'remove_player' | 'set_balance';
    amount?: number;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const targetRef = doc(db, 'rooms', code, 'players', params.targetPlayerId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const targetSnap = await tx.get(targetRef);
        if (!roomSnap.exists() || !targetSnap.exists()) {
          throw new GameRuleError('Player or room not found.');
        }
        const roomData = roomSnap.data();
        if (roomData.bankerId !== uid) {
          throw new GameRuleError('Only the Banker can manage players.');
        }
        const targetData = targetSnap.data();
        const members: string[] = Array.isArray(roomData.memberUids) ? roomData.memberUids : [];

        if (params.action === 'toggle_bankrupt') {
          const next = !Boolean(targetData.isBankrupt);
          tx.update(targetRef, {
            isBankrupt: next,
            updatedAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: next ? 'Player Declared Bankrupt' : 'Player Restored',
              message: next
                ? `${targetData.name} was marked bankrupt by the Banker.`
                : `${targetData.name} is active again.`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        if (params.action === 'transfer_banker') {
          if (targetData.id === uid) {
            throw new GameRuleError('You are already the Banker.');
          }
          const currentBankerRef = doc(db, 'rooms', code, 'players', uid);
          tx.update(currentBankerRef, {
            isBanker: false,
            updatedAt: serverTimestamp(),
          });
          tx.update(targetRef, {
            isBanker: true,
            updatedAt: serverTimestamp(),
          });
          tx.update(roomRef, {
            bankerId: targetData.id,
            updatedAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'New Banker Assigned',
              message: `${targetData.name} is now the Banker.`,
              highlight: true,
              createdBy: uid,
            })
          );
          return;
        }

        if (params.action === 'remove_player') {
          if (targetData.id === uid || targetData.isBanker) {
            throw new GameRuleError('Transfer Banker role before removing yourself.');
          }
          tx.delete(targetRef);
          tx.update(roomRef, {
            memberUids: members.filter((m) => m !== targetData.id),
            updatedAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Player Removed',
              message: `${targetData.name} was removed from the table by the Banker.`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        if (params.action === 'set_balance') {
          const nextBal = Math.max(0, Math.min(100000000, Math.round(params.amount ?? 0)));
          const diff = nextBal - Number(targetData.balance ?? 0);
          tx.update(targetRef, {
            balance: nextBal,
            updatedAt: serverTimestamp(),
          });
          const txId = createSafeId('tx');
          const txRef = doc(db, 'rooms', code, 'transactions', txId);
          tx.set(txRef, {
            id: txId,
            type: 'bank_adjust',
            fromId: 'BANK',
            fromName: 'Bank',
            toId: targetData.id,
            toName: String(targetData.name),
            amount: Math.abs(diff),
            note: 'Balance adjusted by Banker',
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Balance Adjusted',
              message: `${targetData.name}'s balance was updated by the Banker.`,
              highlight: false,
              createdBy: uid,
            })
          );
        }
      });
    }, 'managePlayer');
  }

  public async updateSettings(
    updates: Partial<RoomSettings> & { bankBalance?: number }
  ): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) throw new GameRuleError('Room not found.');
        const roomData = roomSnap.data();
        if (roomData.bankerId !== uid) {
          throw new GameRuleError('Only the Banker can update room settings.');
        }

        const prev = roomData.settings as RoomSettings;
        const nextSettings: RoomSettings = {
          name: (updates.name?.trim() || prev.name).slice(0, 40),
          currencySymbol: (updates.currencySymbol || prev.currencySymbol).slice(0, 4),
          startingCash:
            updates.startingCash !== undefined
              ? Math.max(0, Math.min(1000000, Math.round(updates.startingCash)))
              : prev.startingCash,
          passGoAmount:
            updates.passGoAmount !== undefined
              ? Math.max(0, Math.min(100000, Math.round(updates.passGoAmount)))
              : prev.passGoAmount,
          unlimitedBank:
            updates.unlimitedBank !== undefined ? Boolean(updates.unlimitedBank) : prev.unlimitedBank,
        };

        let nextBankBalance = Number(roomData.bankBalance ?? 0);
        if (!nextSettings.unlimitedBank && updates.bankBalance !== undefined) {
          nextBankBalance = Math.max(0, Math.min(100000000, Math.round(updates.bankBalance)));
        } else if (!nextSettings.unlimitedBank && prev.unlimitedBank && nextBankBalance === 0) {
          nextBankBalance = 20580;
        }

        tx.update(roomRef, {
          settings: nextSettings,
          bankBalance: nextBankBalance,
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Settings Updated',
            message: `Banker updated table settings for "${nextSettings.name}".`,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'updateSettings');
  }

  public async createLoan(params: {
    lenderId: string;
    borrowerId: string;
    principal: number;
    interestPercent: number;
    note?: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const principal = Math.round(params.principal);
      const interest = Math.max(0, Math.min(200, Math.round(params.interestPercent)));
      if (!Number.isFinite(principal) || principal <= 0) {
        throw new GameRuleError('Loan principal must be greater than zero.');
      }
      if (params.lenderId === params.borrowerId) {
        throw new GameRuleError('Lender and borrower must be different.');
      }

      const roomRef = doc(db, 'rooms', code);
      const borrowerRef = doc(db, 'rooms', code, 'players', params.borrowerId);
      const loanId = createSafeId('loan');
      const loanRef = doc(db, 'rooms', code, 'loans', loanId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const borrowerSnap = await tx.get(borrowerRef);
        if (!roomSnap.exists() || !borrowerSnap.exists()) {
          throw new GameRuleError('Borrower or room not found.');
        }
        const roomData = roomSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const borrowerData = borrowerSnap.data();
        const isBanker = roomData.bankerId === uid;

        let lenderName = 'Bank';
        let lenderData: Record<string, unknown> | null = null;
        const lenderRef =
          params.lenderId !== 'BANK' ? doc(db, 'rooms', code, 'players', params.lenderId) : null;

        if (lenderRef) {
          const lenderSnap = await tx.get(lenderRef);
          if (!lenderSnap.exists()) throw new GameRuleError('Lender player not found.');
          lenderData = lenderSnap.data();
          lenderName = String(lenderData.name);
        }

        const totalDue = Math.round(principal * (1 + interest / 100));
        const canInstantDisburse =
          (params.lenderId === 'BANK' && isBanker && params.borrowerId === uid) ||
          (params.lenderId === uid && params.borrowerId === uid) ||
          (params.lenderId === 'BANK' && isBanker);

        if (canInstantDisburse && params.lenderId === 'BANK') {
          if (!settings.unlimitedBank) {
            const bankBal = Number(roomData.bankBalance ?? 0);
            if (bankBal < principal) {
              throw new GameRuleError('Insufficient funds in Bank Vault for this loan.');
            }
            tx.update(roomRef, {
              bankBalance: bankBal - principal,
              updatedAt: serverTimestamp(),
            });
          }
          tx.update(borrowerRef, {
            balance: Number(borrowerData.balance ?? 0) + principal,
            updatedAt: serverTimestamp(),
          });

          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: 'loan_disburse',
            fromId: 'BANK',
            fromName: 'Bank',
            toId: borrowerData.id,
            toName: String(borrowerData.name),
            amount: principal,
            note: `Loan issued (${interest}% interest)`,
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        const status: Loan['status'] = canInstantDisburse ? 'active' : 'pending';
        tx.set(loanRef, {
          id: loanId,
          lenderId: params.lenderId,
          lenderName,
          borrowerId: borrowerData.id,
          borrowerName: String(borrowerData.name),
          principal,
          interestPercent: interest,
          totalDue,
          amountRepaid: 0,
          status,
          note: (params.note || '').slice(0, 120),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: canInstantDisburse ? 'bank_payout' : 'loan',
            title: canInstantDisburse ? 'Bank Loan Issued' : 'Loan Request',
            message: canInstantDisburse
              ? `Bank issued a ${formatMoneySimple(curr, principal)} loan to ${borrowerData.name} (${interest}% interest).`
              : `${borrowerData.name} requested a ${formatMoneySimple(curr, principal)} loan from ${lenderName}.`,
            amount: principal,
            highlight: canInstantDisburse,
            createdBy: uid,
          })
        );
      });
    }, 'createLoan');
  }

  public async respondLoan(params: {
    loanId: string;
    decision: 'approve' | 'decline';
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const loanRef = doc(db, 'rooms', code, 'loans', params.loanId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const loanSnap = await tx.get(loanRef);
        if (!roomSnap.exists() || !loanSnap.exists()) {
          throw new GameRuleError('Loan or room not found.');
        }
        const roomData = roomSnap.data();
        const loanData = loanSnap.data();
        if (loanData.status !== 'pending') {
          throw new GameRuleError('Loan is no longer pending.');
        }

        const canApprove =
          loanData.lenderId === 'BANK' ? roomData.bankerId === uid : loanData.lenderId === uid;
        const canDecline = canApprove || loanData.borrowerId === uid;

        if (params.decision === 'approve' && !canApprove) {
          throw new GameRuleError('Only the lender can approve this loan.');
        }
        if (params.decision === 'decline' && !canDecline) {
          throw new GameRuleError('Not authorized to decline this loan.');
        }

        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';

        if (params.decision === 'decline') {
          tx.update(loanRef, {
            status: 'declined',
            updatedAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'loan',
              title: 'Loan Declined',
              message: `Loan of ${formatMoneySimple(curr, Number(loanData.principal))} for ${loanData.borrowerName} was declined.`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        const borrowerRef = doc(db, 'rooms', code, 'players', String(loanData.borrowerId));
        const borrowerSnap = await tx.get(borrowerRef);
        if (!borrowerSnap.exists()) throw new GameRuleError('Borrower not found.');
        const borrowerData = borrowerSnap.data();
        const principal = Number(loanData.principal);

        if (loanData.lenderId === 'BANK') {
          if (!settings.unlimitedBank) {
            const bankBal = Number(roomData.bankBalance ?? 0);
            if (bankBal < principal) {
              throw new GameRuleError('Insufficient funds in the Bank Vault.');
            }
            tx.update(roomRef, {
              bankBalance: bankBal - principal,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const lenderRef = doc(db, 'rooms', code, 'players', String(loanData.lenderId));
          const lenderSnap = await tx.get(lenderRef);
          if (!lenderSnap.exists()) throw new GameRuleError('Lender not found.');
          const lenderData = lenderSnap.data();
          const lenderBal = Number(lenderData.balance ?? 0);
          if (lenderBal < principal) {
            throw new GameRuleError('Lender does not have enough funds for this loan.');
          }
          tx.update(lenderRef, {
            balance: lenderBal - principal,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(borrowerRef, {
          balance: Number(borrowerData.balance ?? 0) + principal,
          updatedAt: serverTimestamp(),
        });

        tx.update(loanRef, {
          status: 'active',
          updatedAt: serverTimestamp(),
        });

        const txId = createSafeId('tx');
        tx.set(doc(db, 'rooms', code, 'transactions', txId), {
          id: txId,
          type: 'loan_disburse',
          fromId: String(loanData.lenderId),
          fromName: String(loanData.lenderName),
          toId: String(loanData.borrowerId),
          toName: String(loanData.borrowerName),
          amount: principal,
          note: `Loan approved (${loanData.interestPercent}% interest)`,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: loanData.lenderId === 'BANK' ? 'bank_payout' : 'loan',
            title: 'Loan Approved',
            message: `${loanData.lenderName} disbursed ${formatMoneySimple(curr, principal)} to ${loanData.borrowerName}.`,
            amount: principal,
            highlight: loanData.lenderId === 'BANK',
            createdBy: uid,
          })
        );
      });
    }, 'respondLoan');
  }

  public async repayLoan(params: { loanId: string; amount: number }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const amount = Math.round(params.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new GameRuleError('Repayment amount must be greater than zero.');
      }

      const roomRef = doc(db, 'rooms', code);
      const loanRef = doc(db, 'rooms', code, 'loans', params.loanId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const loanSnap = await tx.get(loanRef);
        if (!roomSnap.exists() || !loanSnap.exists()) {
          throw new GameRuleError('Loan or room not found.');
        }
        const roomData = roomSnap.data();
        const loanData = loanSnap.data();
        if (loanData.status !== 'active') {
          throw new GameRuleError('Only active loans can be repaid.');
        }
        if (loanData.borrowerId !== uid && roomData.bankerId !== uid) {
          throw new GameRuleError('Only the borrower or Banker can record a loan repayment.');
        }

        const remaining = Math.max(0, Number(loanData.totalDue) - Number(loanData.amountRepaid));
        if (amount > remaining) {
          throw new GameRuleError('Repayment exceeds remaining balance due.');
        }

        const borrowerRef = doc(db, 'rooms', code, 'players', String(loanData.borrowerId));
        const borrowerSnap = await tx.get(borrowerRef);
        if (!borrowerSnap.exists()) throw new GameRuleError('Borrower not found.');
        const borrowerData = borrowerSnap.data();
        const borrowerBal = Number(borrowerData.balance ?? 0);
        if (borrowerBal < amount) {
          throw new GameRuleError(`${borrowerData.name} does not have enough funds for this repayment.`);
        }

        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';

        tx.update(borrowerRef, {
          balance: borrowerBal - amount,
          updatedAt: serverTimestamp(),
        });

        if (loanData.lenderId === 'BANK') {
          if (!settings.unlimitedBank) {
            tx.update(roomRef, {
              bankBalance: Number(roomData.bankBalance ?? 0) + amount,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const lenderRef = doc(db, 'rooms', code, 'players', String(loanData.lenderId));
          const lenderSnap = await tx.get(lenderRef);
          if (lenderSnap.exists()) {
            tx.update(lenderRef, {
              balance: Number(lenderSnap.data().balance ?? 0) + amount,
              updatedAt: serverTimestamp(),
            });
          }
        }

        const nextRepaid = Number(loanData.amountRepaid) + amount;
        const nextStatus: Loan['status'] = nextRepaid >= Number(loanData.totalDue) ? 'repaid' : 'active';

        tx.update(loanRef, {
          amountRepaid: nextRepaid,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });

        const txId = createSafeId('tx');
        tx.set(doc(db, 'rooms', code, 'transactions', txId), {
          id: txId,
          type: 'loan_repay',
          fromId: String(loanData.borrowerId),
          fromName: String(loanData.borrowerName),
          toId: String(loanData.lenderId),
          toName: String(loanData.lenderName),
          amount,
          note: nextStatus === 'repaid' ? 'Loan repaid in full' : 'Loan partial repayment',
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'loan',
            title: nextStatus === 'repaid' ? 'Loan Repaid in Full' : 'Loan Payment',
            message: `${loanData.borrowerName} repaid ${formatMoneySimple(curr, amount)} to ${loanData.lenderName}.`,
            amount,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'repayLoan');
  }

  public async createAgreement(params: {
    counterpartyId: string;
    title: string;
    terms: string;
    clauses?: Array<{
      label: string;
      providerRole: 'proposer' | 'counterparty';
      totalUses: number;
    }>;
    cashTransferAmount?: number;
    cashDirection?: AgreementCashDirection;
    settleOnAccept?: boolean;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const title = params.title.trim().slice(0, 60);
      const terms = params.terms.trim().slice(0, 240);
      const rawClauses = Array.isArray(params.clauses) ? params.clauses.slice(0, 10) : [];
      const cleanClauses = rawClauses
        .map((c) => ({
          label: c.label.trim().slice(0, 80),
          providerRole: c.providerRole,
          totalUses: Math.max(1, Math.min(100, Math.round(Number(c.totalUses) || 1))),
        }))
        .filter((c) => c.label.length > 0);

      if (!title) {
        throw new GameRuleError('Agreement title is required.');
      }
      if (!terms && cleanClauses.length === 0) {
        throw new GameRuleError('Add at least one property clause or note.');
      }
      if (!params.counterpartyId || params.counterpartyId === uid) {
        throw new GameRuleError('Select another player for the agreement.');
      }

      const cashAmount = Math.max(0, Math.round(params.cashTransferAmount ?? 0));
      const direction: AgreementCashDirection =
        cashAmount > 0 && params.cashDirection ? params.cashDirection : 'none';

      const proposerRef = doc(db, 'rooms', code, 'players', uid);
      const counterpartyRef = doc(db, 'rooms', code, 'players', params.counterpartyId);
      const agreementId = createSafeId('agr');
      const agreementRef = doc(db, 'rooms', code, 'agreements', agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const proposerSnap = await tx.get(proposerRef);
        const counterpartySnap = await tx.get(counterpartyRef);
        if (!proposerSnap.exists() || !counterpartySnap.exists()) {
          throw new GameRuleError('Player not found.');
        }
        const proposerData = proposerSnap.data();
        const counterpartyData = counterpartySnap.data();
        const proposerName = String(proposerData.name).slice(0, 40);
        const counterpartyId = String(counterpartyData.id);
        const counterpartyName = String(counterpartyData.name).slice(0, 40);

        const clauses: AgreementClause[] = cleanClauses.map((c) => {
          const proposerGives = c.providerRole === 'proposer';
          return {
            id: createSafeId('cls'),
            label: c.label,
            providerId: proposerGives ? uid : counterpartyId,
            providerName: proposerGives ? proposerName : counterpartyName,
            beneficiaryId: proposerGives ? counterpartyId : uid,
            beneficiaryName: proposerGives ? counterpartyName : proposerName,
            totalUses: c.totalUses,
            usedCount: 0,
          };
        });

        tx.set(agreementRef, {
          id: agreementId,
          proposerId: uid,
          proposerName,
          counterpartyId,
          counterpartyName,
          title,
          terms,
          clauses,
          pendingApprovalBy: counterpartyId,
          cashTransferAmount: cashAmount,
          cashDirection: direction,
          settleOnAccept: cashAmount > 0 && Boolean(params.settleOnAccept),
          cashSettled: false,
          status: 'pending',
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'New Deal Proposed',
            message: `${proposerName} proposed "${title}" to ${counterpartyName}.`,
            amount: cashAmount > 0 ? cashAmount : undefined,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'createAgreement');
  }

  public async addAgreementClause(params: {
    agreementId: string;
    label: string;
    providerRole: 'proposer' | 'counterparty';
    totalUses: number;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const label = params.label.trim().slice(0, 80);
      if (!label) {
        throw new GameRuleError('Enter a property or perk name for the clause.');
      }
      const totalUses = Math.max(1, Math.min(100, Math.round(Number(params.totalUses) || 1)));

      const agreementRef = doc(db, 'rooms', code, 'agreements', params.agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const agrSnap = await tx.get(agreementRef);
        if (!agrSnap.exists()) {
          throw new GameRuleError('Agreement not found.');
        }
        const agr = agrSnap.data();
        if (agr.status !== 'pending') {
          throw new GameRuleError('Only pending agreements can be edited.');
        }
        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this agreement can add clauses.');
        }

        const existingClauses = normalizeAgreementClauses(agr.clauses);
        if (existingClauses.length >= 10) {
          throw new GameRuleError('Maximum of 10 clauses per agreement reached.');
        }

        const proposerName = String(agr.proposerName).slice(0, 40);
        const counterpartyName = String(agr.counterpartyName).slice(0, 40);
        const proposerGives = params.providerRole === 'proposer';
        const newClause: AgreementClause = {
          id: createSafeId('cls'),
          label,
          providerId: proposerGives ? proposerId : counterpartyId,
          providerName: proposerGives ? proposerName : counterpartyName,
          beneficiaryId: proposerGives ? counterpartyId : proposerId,
          beneficiaryName: proposerGives ? counterpartyName : proposerName,
          totalUses,
          usedCount: 0,
        };

        const nextApprover = uid === proposerId ? counterpartyId : proposerId;
        const actorName = uid === proposerId ? proposerName : counterpartyName;
        const usesText = `${totalUses}x free`;

        tx.update(agreementRef, {
          clauses: [...existingClauses, newClause],
          pendingApprovalBy: nextApprover,
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'Clause Added to Deal',
            message: `${actorName} added "${label}" (${usesText}) to "${agr.title}".`,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'addAgreementClause');
  }

  public async markAgreementClauseUsed(params: {
    agreementId: string;
    clauseId: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const agreementRef = doc(db, 'rooms', code, 'agreements', params.agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const agrSnap = await tx.get(agreementRef);
        if (!agrSnap.exists()) {
          throw new GameRuleError('Agreement not found.');
        }
        const agr = agrSnap.data();
        if (agr.status !== 'active') {
          throw new GameRuleError('Clauses can only be marked on active agreements.');
        }

        const clauses = normalizeAgreementClauses(agr.clauses);
        const targetIndex = clauses.findIndex((c) => c.id === params.clauseId);
        if (targetIndex === -1) {
          throw new GameRuleError('Clause not found.');
        }
        const target = clauses[targetIndex];
        if (target.providerId !== uid) {
          throw new GameRuleError(`Only ${target.providerName} can mark this clause as used.`);
        }
        if (target.usedCount >= target.totalUses) {
          throw new GameRuleError('All free uses for this clause have already been used.');
        }

        const nextUsed = target.usedCount + 1;
        const nextClauses = clauses.map((c, idx) =>
          idx === targetIndex ? { ...c, usedCount: nextUsed } : c
        );

        const cashPending =
          Number(agr.cashTransferAmount ?? 0) > 0 && !Boolean(agr.cashSettled);
        const allFiniteExhausted =
          !cashPending &&
          nextClauses.length > 0 &&
          nextClauses.every((c) => c.usedCount >= c.totalUses);

        tx.update(agreementRef, {
          clauses: nextClauses,
          status: allFiniteExhausted ? 'settled' : 'active',
          updatedAt: serverTimestamp(),
        });

        const statusDetail = `${Math.max(0, target.totalUses - nextUsed)}/${target.totalUses} left`;

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: allFiniteExhausted ? 'Agreement Completed' : 'Free Pass Used',
            message: `${target.providerName} marked "${target.label}" used for ${target.beneficiaryName} (${statusDetail}).`,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'markAgreementClauseUsed');
  }

  public async requestAgreementCancel(agreementId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const agreementRef = doc(db, 'rooms', code, 'agreements', agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const agrSnap = await tx.get(agreementRef);
        if (!agrSnap.exists()) {
          throw new GameRuleError('Agreement not found.');
        }
        const agr = agrSnap.data();
        if (agr.status !== 'active') {
          throw new GameRuleError('Only active agreements require cancellation agreement.');
        }
        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this agreement can request cancellation.');
        }

        const existingRequester =
          typeof agr.cancelRequestedBy === 'string' && agr.cancelRequestedBy
            ? agr.cancelRequestedBy
            : '';
        if (existingRequester === uid) {
          throw new GameRuleError('Waiting for the other player to agree to cancel.');
        }

        const actorName = uid === proposerId ? String(agr.proposerName) : String(agr.counterpartyName);
        const otherName = uid === proposerId ? String(agr.counterpartyName) : String(agr.proposerName);

        // If the other player had already requested cancellation, both players now agree -> void!
        if (existingRequester && existingRequester !== uid) {
          tx.update(agreementRef, {
            status: 'voided',
            cancelRequestedBy: deleteField(),
            updatedAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'agreement',
              title: 'Agreement Cancelled',
              message: `Both players agreed to cancel "${agr.title}".`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        tx.update(agreementRef, {
          cancelRequestedBy: uid,
          updatedAt: serverTimestamp(),
        });
        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'Cancel Requested',
            message: `${actorName} asked to cancel "${agr.title}". Waiting for ${otherName} to agree.`,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'requestAgreementCancel');
  }

  public async respondAgreementCancel(params: {
    agreementId: string;
    decision: 'agree' | 'keep' | 'withdraw';
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const agreementRef = doc(db, 'rooms', code, 'agreements', params.agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const agrSnap = await tx.get(agreementRef);
        if (!agrSnap.exists()) {
          throw new GameRuleError('Agreement not found.');
        }
        const agr = agrSnap.data();
        if (agr.status !== 'active') {
          throw new GameRuleError('Agreement is no longer active.');
        }
        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this agreement can respond.');
        }
        const requester =
          typeof agr.cancelRequestedBy === 'string' && agr.cancelRequestedBy
            ? agr.cancelRequestedBy
            : '';
        if (!requester) {
          throw new GameRuleError('No active cancellation request found.');
        }

        const actorName = uid === proposerId ? String(agr.proposerName) : String(agr.counterpartyName);

        if (params.decision === 'withdraw') {
          if (requester !== uid) {
            throw new GameRuleError('Only the player who requested cancellation can withdraw it.');
          }
          tx.update(agreementRef, {
            cancelRequestedBy: deleteField(),
            updatedAt: serverTimestamp(),
          });
          return;
        }

        if (requester === uid) {
          throw new GameRuleError('Waiting for the other player to agree.');
        }

        if (params.decision === 'keep') {
          tx.update(agreementRef, {
            cancelRequestedBy: deleteField(),
            updatedAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'agreement',
              title: 'Agreement Kept Active',
              message: `${actorName} declined to cancel "${agr.title}".`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        // 'agree'
        tx.update(agreementRef, {
          status: 'voided',
          cancelRequestedBy: deleteField(),
          updatedAt: serverTimestamp(),
        });
        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'Agreement Cancelled',
            message: `Both players agreed to cancel "${agr.title}".`,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'respondAgreementCancel');
  }

  public async respondAgreement(params: {
    agreementId: string;
    decision: 'accept' | 'decline' | 'settle' | 'void';
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const agreementRef = doc(db, 'rooms', code, 'agreements', params.agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const agrSnap = await tx.get(agreementRef);
        if (!roomSnap.exists() || !agrSnap.exists()) {
          throw new GameRuleError('Agreement or room not found.');
        }
        const roomData = roomSnap.data();
        const agr = agrSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const isBanker = roomData.bankerId === uid;
        const isParty = agr.proposerId === uid || agr.counterpartyId === uid;

        if (!isParty && !isBanker) {
          throw new GameRuleError('Only participants or the Banker can update this agreement.');
        }

        if (params.decision === 'decline') {
          if (agr.status !== 'pending') throw new GameRuleError('Agreement is no longer pending.');
          tx.update(agreementRef, { status: 'declined', updatedAt: serverTimestamp() });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'agreement',
              title: 'Deal Declined',
              message: `Agreement "${agr.title}" was declined.`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        if (params.decision === 'void') {
          if (agr.status !== 'pending') {
            throw new GameRuleError('Both players must agree to cancel an active agreement.');
          }
          tx.update(agreementRef, { status: 'voided', updatedAt: serverTimestamp() });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'agreement',
              title: 'Proposal Cancelled',
              message: `Proposal "${agr.title}" was cancelled.`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        const settleCashIfNeeded = async () => {
          const amount = Number(agr.cashTransferAmount ?? 0);
          if (amount <= 0 || agr.cashSettled || agr.cashDirection === 'none') return;
          const payerId =
            agr.cashDirection === 'proposer_pays' ? String(agr.proposerId) : String(agr.counterpartyId);
          const receiverId =
            agr.cashDirection === 'proposer_pays' ? String(agr.counterpartyId) : String(agr.proposerId);
          const payerRef = doc(db, 'rooms', code, 'players', payerId);
          const receiverRef = doc(db, 'rooms', code, 'players', receiverId);
          const payerSnap = await tx.get(payerRef);
          const receiverSnap = await tx.get(receiverRef);
          if (!payerSnap.exists() || !receiverSnap.exists()) {
            throw new GameRuleError('Agreement player not found.');
          }
          const payerData = payerSnap.data();
          const receiverData = receiverSnap.data();
          const payerBal = Number(payerData.balance ?? 0);
          if (payerBal < amount) {
            throw new GameRuleError(`${payerData.name} does not have enough funds to settle this deal.`);
          }
          tx.update(payerRef, {
            balance: payerBal - amount,
            updatedAt: serverTimestamp(),
          });
          tx.update(receiverRef, {
            balance: Number(receiverData.balance ?? 0) + amount,
            updatedAt: serverTimestamp(),
          });

          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: 'agreement_settle',
            fromId: payerId,
            fromName: String(payerData.name),
            toId: receiverId,
            toName: String(receiverData.name),
            amount,
            note: `Agreement: ${agr.title}`.slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        };

        if (params.decision === 'accept') {
          if (agr.status !== 'pending') throw new GameRuleError('Agreement is no longer pending.');
          const requiredApprover = String(agr.pendingApprovalBy || agr.counterpartyId);
          if (requiredApprover !== uid && !isBanker) {
            const approverName =
              requiredApprover === agr.proposerId ? agr.proposerName : agr.counterpartyName;
            throw new GameRuleError(`Waiting for ${approverName} to agree.`);
          }
          const clauses = normalizeAgreementClauses(agr.clauses);
          let cashSettled = Boolean(agr.cashSettled);
          let nextStatus: string = 'active';
          if (agr.settleOnAccept && Number(agr.cashTransferAmount) > 0) {
            await settleCashIfNeeded();
            cashSettled = true;
            if (clauses.length === 0) {
              nextStatus = 'settled';
            }
          }
          tx.update(agreementRef, {
            status: nextStatus,
            cashSettled,
            updatedAt: serverTimestamp(),
          });
          const acceptorName = uid === agr.proposerId ? agr.proposerName : agr.counterpartyName;
          const otherName = uid === agr.proposerId ? agr.counterpartyName : agr.proposerName;
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'agreement',
              title: 'Deal Agreed',
              message: `${acceptorName} agreed to "${agr.title}" with ${otherName}.`,
              amount: Number(agr.cashTransferAmount) > 0 ? Number(agr.cashTransferAmount) : undefined,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        if (params.decision === 'settle') {
          if (agr.status !== 'active') {
            throw new GameRuleError('Only active agreements can be settled.');
          }
          const clauses = normalizeAgreementClauses(agr.clauses);
          if (clauses.length > 0 && clauses.some((c) => c.usedCount < c.totalUses)) {
            throw new GameRuleError(
              'All pass counts must be marked used before completing this agreement.'
            );
          }
          const cashAmt = Number(agr.cashTransferAmount ?? 0);
          if (cashAmt <= 0 || Boolean(agr.cashSettled)) {
            throw new GameRuleError(
              'Both players must agree to cancel an agreement without pending counts.'
            );
          }
          await settleCashIfNeeded();
          tx.update(agreementRef, {
            status: 'settled',
            cashSettled: true,
            updatedAt: serverTimestamp(),
          });
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'agreement',
              title: 'Deal Settled',
              message: `Agreement "${agr.title}" (${formatMoneySimple(curr, cashAmt)}) settled.`,
              amount: cashAmt,
              highlight: false,
              createdBy: uid,
            })
          );
        }
      });
    }, 'respondAgreement');
  }

  public async leaveRoom(): Promise<void> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      this.disconnectLocal();
      return;
    }

    const roomRef = doc(db, 'rooms', code);
    const playerRef = doc(db, 'rooms', code, 'players', uid);

    try {
      const roomSnap = await getDoc(roomRef);
      if (roomSnap.exists()) {
        const roomData = roomSnap.data();
        if (roomData.bankerId !== uid) {
          await runTransaction(db, async (tx) => {
            const snap = await tx.get(roomRef);
            if (!snap.exists()) return;
            const members: string[] = Array.isArray(snap.data().memberUids)
              ? snap.data().memberUids
              : [];
            tx.update(roomRef, {
              memberUids: members.filter((m) => m !== uid),
              updatedAt: serverTimestamp(),
            });
            tx.delete(playerRef);
          });
        }
      }
    } catch {
      // Fall back cleanly to local disconnect
    } finally {
      this.disconnectLocal();
    }
  }

  public async deleteRoomAndClearStore(): Promise<boolean> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      this.clearAllLocalReadIds();
      store.dispatch(clearRoomState());
      return true;
    }

    const roomState = store.getState().room;
    if (roomState.bankerId !== uid && roomState.ownerUid !== uid) {
      store.dispatch(setActionBannerError('Only the Banker or room creator can delete the room.'));
      return false;
    }

    // Detach live listeners first so cascading subcollection deletes don't trigger listener race errors
    this.detachListeners();

    try {
      const subcollections = ['players', 'transactions', 'loans', 'agreements', 'notifications'];
      for (const sub of subcollections) {
        const snap = await getDocs(collection(db, 'rooms', code, sub));
        if (snap.empty) continue;
        let batch = writeBatch(db);
        let ops = 0;
        for (const d of snap.docs) {
          batch.delete(d.ref);
          ops += 1;
          if (ops >= 400) {
            await batch.commit();
            batch = writeBatch(db);
            ops = 0;
          }
        }
        if (ops > 0) {
          await batch.commit();
        }
      }

      await deleteDoc(doc(db, 'rooms', code));
      this.clearAllLocalReadIds();
      store.dispatch(clearRoomState());
      return true;
    } catch (error) {
      // Re-subscribe if deletion failed so UI stays in sync
      this.subscribeToRoom(code);
      handleFirestoreError(error, OperationType.DELETE, `rooms/${code}`);
    }
  }
}

export const roomService = new FirebaseRoomService();
