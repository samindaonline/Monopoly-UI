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
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BANK_TOTAL_HOTELS,
  BANK_TOTAL_HOUSES,
  BOARD_TOKENS,
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
  getColorGroupSpaces,
  getCurrentDeedRent,
  getSpaceTaxAmount,
  getUnmortgageCost,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { store } from '../store';
import { clearRoomState } from '../store/actions';
import { setAgreementsList } from '../store/slices/agreementsSlice';
import {
  setActiveAuction,
  setBoardCustomCards,
  setBoardDrawingCard,
  setBoardGameState,
  setBoardRolling,
  setBoardSpaceOverrides,
} from '../store/slices/boardSlice';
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
  setStandaloneDice,
} from '../store/slices/roomSlice';
import { setRentRequestsList, setTransactionsList } from '../store/slices/transactionsSlice';
import { setActionBannerError } from '../store/slices/uiSlice';
import {
  PLAYER_AVATAR_COLORS,
  type Agreement,
  type AgreementCashDirection,
  type AgreementClause,
  type BoardActivityEntry,
  type BoardCard,
  type BoardGameState,
  type BoardSpaceConfig,
  type BoardSpaceOverride,
  type CardDeckType,
  type DiceRollRecord,
  type DrawnCardState,
  type Loan,
  type NotificationCategory,
  type PendingLandingAction,
  type Player,
  type PropertyAuction,
  type RentRequest,
  type RentRequestStatus,
  type RoomNotification,
  type RoomSettings,
  type RoomSummary,
  type SessionCredentials,
  type StandaloneDiceRollEntry,
  type StandaloneDiceState,
  type Transaction,
  type TransactionType,
  type TurnPhase,
} from '../types/monopoly';
import {
  DEFAULT_THEME_NAME,
  buildFirestoreBoardCardDoc,
  type BoardSetupJson,
} from '../utils/boardSetupSchema';
import {
  DEFAULT_LOAN_TERM_ROUNDS,
  MAX_LOAN_TERM_ROUNDS,
  MAX_PLAYER_LOAN_RULES_LENGTH,
  MIN_LOAN_TERM_ROUNDS,
  calculateDynamicBankLoanQuote,
  calculatePlayerCreditProfile,
  getActivePledgedSpaceIndexes,
  planLoanDefaultSettlement,
} from '../utils/bankLoanCalculator';
import {
  executeCardAction,
  formatCardActionSummary,
  getCardCategoryForAction,
  normalizeCardActionType,
  sanitizeCardParams,
} from '../utils/cardActionEngine';
import { calculateBankruptcyEligibility } from '../utils/bankruptcyEligibility';
import { calculateTableGdp, evaluateGdpNewsAlert } from '../utils/gdpCalculator';
import {
  clampJailAttempts,
  getDevelopmentLabels,
  getJailBailFine,
  getMortgageDefaultRounds,
} from '../utils/format';
import { calculatePropertyRentForOwner, getSharedDoublesState } from '../utils/rentHelpers';
import { playNotificationTone } from '../utils/soundEffects';
import { auth, db, handleFirestoreError, logFirestoreError, OperationType } from './client';

const SESSION_KEY = 'monovault_session_v2';
const READ_KEY_PREFIX = 'monovault_read_';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}

class BoardServerUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BoardServerUnavailableError';
  }
}

function secureRandomInt(min: number, maxExclusive: number): number {
  const span = maxExclusive - min;
  if (span <= 1) return min;
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / span) * span;
    while (true) {
      window.crypto.getRandomValues(buf);
      if (buf[0] < limit) {
        return min + (buf[0] % span);
      }
    }
  }
  return min + Math.floor(Math.random() * span);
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
  const sep = currency.length > 1 ? ' ' : '';
  return `${currency}${sep}${Math.round(amount).toLocaleString('en-US')}`;
}

function getGooglePhotoUrl(): string | undefined {
  const raw = auth.currentUser?.photoURL;
  if (typeof raw === 'string' && /^https:\/\/[^\r\n]{1,500}$/.test(raw) && raw.length <= 512) {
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

function normalizeTradePropertyIndexes(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of raw) {
    const idx = Math.round(Number(item));
    if (!Number.isInteger(idx) || idx < 0 || idx > 39) continue;
    const base = MONOPOLY_GLOBAL_SPACES[idx];
    if (!base || !base.defaultDeed) continue;
    if (seen.has(idx)) continue;
    seen.add(idx);
    out.push(idx);
    if (out.length >= 28) break;
  }
  return out;
}

function resolveDeckLabel(
  deck: CardDeckType,
  settings?: Partial<RoomSettings> | null
): string {
  if (deck === 'chance') {
    return settings?.chanceDeckName?.trim() || 'Chance';
  }
  return settings?.communityChestDeckName?.trim() || 'Community Chest';
}

function resolveLiveSpaceName(
  spaceIndex: number,
  overrides?: Record<number, Partial<BoardSpaceOverride>> | null,
  settings?: Partial<RoomSettings> | null
): string {
  const base = MONOPOLY_GLOBAL_SPACES[spaceIndex];
  if (!base) return `Space #${spaceIndex}`;
  const ovName = overrides?.[spaceIndex]?.name?.trim();
  if (base.type === 'chance') {
    if (ovName && ovName.toLowerCase() !== 'chance') return ovName;
    return settings?.chanceDeckName?.trim() || ovName || base.name;
  }
  if (base.type === 'community_chest') {
    if (ovName && ovName.toLowerCase() !== 'community chest') return ovName;
    return settings?.communityChestDeckName?.trim() || ovName || base.name;
  }
  return ovName || base.name;
}

function buildThemeSpaces(
  overrides?: Record<number, Partial<BoardSpaceOverride>> | null,
  settings?: Partial<RoomSettings> | null
): BoardSpaceConfig[] {
  return MONOPOLY_GLOBAL_SPACES.map((space) => ({
    ...space,
    name: resolveLiveSpaceName(space.index, overrides, settings),
  }));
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
  private serverClockOffsetMs = 0;
  private lastServerClockSyncAt = 0;
  private clockSyncInFlight: Promise<void> | null = null;
  private permRetryTimer: number | null = null;
  private permRetryState: { code: string; count: number; lastAt: number } = {
    code: '',
    count: 0,
    lastAt: 0,
  };
  private standaloneDiceRollInFlight = false;

  public getSyncedNowMs(): number {
    return Date.now() + this.serverClockOffsetMs;
  }

  public getAuctionRemainingMs(
    auction: PropertyAuction | null | undefined,
    nowMs?: number
  ): number {
    if (!auction) return 0;
    const effectiveNow = nowMs ?? this.getSyncedNowMs();
    const rawRemaining = Math.max(0, Number(auction.endsAt) - effectiveNow);
    const totalWindow = Math.max(
      Number(auction.durationMs || 0),
      Number(auction.endsAt || 0) - Number(auction.startedAt || 0),
      1000
    );
    return Math.min(totalWindow, rawRemaining);
  }

  private updateClockOffset(serverNowMs: unknown, rttHalfMs = 0): void {
    if (typeof serverNowMs !== 'number' || !Number.isFinite(serverNowMs) || serverNowMs <= 0) {
      return;
    }
    const safeHalfRtt = Number.isFinite(rttHalfMs) && rttHalfMs > 0 ? Math.min(2500, rttHalfMs) : 0;
    this.serverClockOffsetMs = Math.round(serverNowMs + safeHalfRtt - Date.now());
    this.lastServerClockSyncAt = Date.now();
  }

  public async syncServerClock(force = false): Promise<void> {
    if (!force && this.lastServerClockSyncAt > 0 && Date.now() - this.lastServerClockSyncAt < 30000) {
      return;
    }
    if (this.clockSyncInFlight && !force) {
      return this.clockSyncInFlight;
    }

    const runSync = async () => {
      // Primary: fast unauthenticated /api/time endpoint (no auth token refresh delay)
      try {
        const t0 = Date.now();
        const res = await fetch('/api/time', {
          method: 'GET',
          cache: 'no-store',
        });
        const t1 = Date.now();
        if (res.ok) {
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const json = (await res.json().catch(() => null)) as { ok?: boolean; serverNowMs?: unknown } | null;
            if (json && typeof json.serverNowMs === 'number') {
              this.updateClockOffset(json.serverNowMs, Math.round((t1 - t0) / 2));
              return;
            }
          }
        }
      } catch {
        // Fall through to authenticated endpoint if needed
      }

      const user = auth.currentUser;
      if (!user) return;
      try {
        const idToken = await user.getIdToken();
        const t0 = Date.now();
        const res = await fetch('/api/board/time', {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        const t1 = Date.now();
        if (!res.ok) return;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return;
        const json = (await res.json().catch(() => null)) as { ok?: boolean; serverNowMs?: unknown } | null;
        if (json && typeof json.serverNowMs === 'number') {
          this.updateClockOffset(json.serverNowMs, Math.round((t1 - t0) / 2));
        }
      } catch {
        // Non-critical if offline or running without board backend
      }
    };

    const p = runSync().finally(() => {
      if (this.clockSyncInFlight === p) {
        this.clockSyncInFlight = null;
      }
    });
    this.clockSyncInFlight = p;
    return p;
  }

  private assertAvailableCashAfterCommittedBid(
    auctionData: Record<string, unknown> | null | undefined,
    spenderId: string,
    currentBalance: number,
    spendAmount: number,
    curr: string
  ): void {
    if (!auctionData || auctionData.status !== 'active') return;
    if (auctionData.highestBidderId !== spenderId) return;
    const committedBid = Math.max(0, Math.round(Number(auctionData.currentBid ?? 0)));
    if (committedBid <= 0) return;
    if (currentBalance - spendAmount < committedBid) {
      const spendable = Math.max(0, currentBalance - committedBid);
      throw new GameRuleError(
        `${formatMoneySimple(curr, committedBid)} is reserved for your leading bid on ${String(auctionData.propertyName || 'this property')} (${formatMoneySimple(curr, spendable)} spendable).`
      );
    }
  }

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
    const user = auth.currentUser;
    if (!user?.uid) {
      throw new GameRuleError('Please sign in with Google first.');
    }
    if (!user.emailVerified) {
      throw new GameRuleError('Your Google account email must be verified before joining or creating a table.');
    }
    return user.uid;
  }

  private extractFriendlyErrorMessage(error: unknown, fallback = 'Sync interrupted. Please try again.'): string {
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
      return 'Permission denied while syncing with the table. Please re-verify or rejoin the room.';
    }
    if (raw.includes('client is offline') || raw.includes('unavailable')) {
      return 'Network unavailable. Check your connection and try again.';
    }
    return fallback;
  }

  private detachListeners(): void {
    if (this.permRetryTimer !== null) {
      window.clearTimeout(this.permRetryTimer);
      this.permRetryTimer = null;
    }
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
    void this.syncServerClock(false);

    let playersInitialized = false;
    let notificationsInitialized = false;
    let currentBoardEnabled = false;
    let currentDiceEnabled = false;
    let fatalSyncHandled = false;

    const handleSubError = async (err: unknown, path: string, op: OperationType) => {
      if (this.activeRoomCode !== cleanedCode || fatalSyncHandled) return;
      const isBoardCardsPath = path.includes('/boardCards');
      if (isBoardCardsPath && !currentBoardEnabled) {
        detachBoardCardsListener();
        return;
      }
      const isDiceStatePath = path.includes('/diceState');
      if (isDiceStatePath && (currentBoardEnabled || !currentDiceEnabled)) {
        detachDiceStateListener();
        return;
      }

      const rawErr = err instanceof Error ? err.message : String(err);
      const isPermError =
        rawErr.includes('permission-denied') ||
        rawErr.includes('Missing or insufficient permissions');

      if (isPermError) {
        try {
          await auth.currentUser?.getIdToken(true);
          await auth.currentUser?.reload();
        } catch {
          // Ignore refresh failure and verify room membership below
        }
      }

      let membershipVerified = false;
      try {
        const roomSnap = await getDocFromServer(doc(db, 'rooms', cleanedCode));
        if (this.activeRoomCode !== cleanedCode || fatalSyncHandled) return;
        if (!roomSnap.exists()) {
          fatalSyncHandled = true;
          this.disconnectLocal('This room was deleted and cleared.');
          return;
        }
        const members = roomSnap.data()?.memberUids;
        if (Array.isArray(members) && !members.includes(uid)) {
          fatalSyncHandled = true;
          this.disconnectLocal('You were removed from the room.');
          return;
        }
        const playerSnap = await getDocFromServer(
          doc(db, 'rooms', cleanedCode, 'players', uid)
        );
        if (this.activeRoomCode !== cleanedCode || fatalSyncHandled) return;
        if (!playerSnap.exists()) {
          fatalSyncHandled = true;
          this.disconnectLocal(
            'Your player seat is no longer in this room. Join again with the room code.'
          );
          return;
        }
        membershipVerified = true;
      } catch {
        // Fall through to structured error logging + UI notification
      }
      if (this.activeRoomCode !== cleanedCode || fatalSyncHandled) return;

      if (membershipVerified && isPermError) {
        const now = Date.now();
        const isSameWindow =
          this.permRetryState.code === cleanedCode && now - this.permRetryState.lastAt < 15000;
        const nextCount = isSameWindow ? this.permRetryState.count + 1 : 1;
        if (nextCount <= 2) {
          this.permRetryState = { code: cleanedCode, count: nextCount, lastAt: now };
          fatalSyncHandled = true;
          store.dispatch(setConnectionStatus('connecting'));
          const retryDelayMs = nextCount === 1 ? 350 : 900;
          if (this.permRetryTimer !== null) {
            window.clearTimeout(this.permRetryTimer);
          }
          this.permRetryTimer = window.setTimeout(() => {
            this.permRetryTimer = null;
            if (this.activeRoomCode === cleanedCode) {
              try {
                this.subscribeToRoom(cleanedCode);
              } catch {
                // Handled by subscribe error path
              }
            }
          }, retryDelayMs);
          return;
        }
      }

      const friendly = this.extractFriendlyErrorMessage(
        err,
        'Live room sync encountered an error. Try reopening the table.'
      );
      store.dispatch(setConnectionStatus('error'));
      logFirestoreError(err, op, path);
      if (path === `rooms/${cleanedCode}`) {
        fatalSyncHandled = true;
        this.disconnectLocal(friendly);
      } else {
        store.dispatch(setActionBannerError(friendly));
      }
    };

    let boardCardsUnsub: Unsubscribe | null = null;
    const detachBoardCardsListener = () => {
      if (boardCardsUnsub) {
        try {
          boardCardsUnsub();
        } catch {
          // Ignore
        }
        boardCardsUnsub = null;
      }
    };

    const attachBoardCardsListener = () => {
      if (boardCardsUnsub || this.activeRoomCode !== cleanedCode) return;

      // 8. Board Custom Cards listener (gated behind boardEnabled)
      const boardCardsPath = `rooms/${cleanedCode}/boardCards`;
      boardCardsUnsub = onSnapshot(
        query(collection(db, boardCardsPath), limit(100)),
        (snap) => {
          if (this.activeRoomCode !== cleanedCode) return;
          const cards: BoardCard[] = snap.docs.map((d) => {
            const data = d.data();
            const actionType = normalizeCardActionType(data.actionType);
            const rawParams =
              data.params && typeof data.params === 'object'
                ? sanitizeCardParams(actionType, data.params as BoardCard['params'])
                : undefined;
            return {
              id: String(data.id || d.id),
              deck: data.deck === 'community_chest' ? 'community_chest' : 'chance',
              title: String(data.title || ''),
              description: String(data.description || ''),
              category: (data.category as BoardCard['category']) || getCardCategoryForAction(actionType),
              actionSummary: String(data.actionSummary || ''),
              actionType,
              ...(rawParams ? { params: rawParams } : {}),
              isPlaceholder: Boolean(data.isPlaceholder),
            };
          });
          store.dispatch(setBoardCustomCards(cards));
        },
        (err) => {
          void handleSubError(err, boardCardsPath, OperationType.LIST);
        }
      );
    };

    // 7. Board State listener (always active so Bank live auctions work without boardEnabled)
    const boardStatePath = `rooms/${cleanedCode}/boardState/current`;
    const unsubBoardState = onSnapshot(
      doc(db, 'rooms', cleanedCode, 'boardState', 'current'),
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        if (!snap.exists()) {
          store.dispatch(setBoardGameState(null));
          return;
        }
        const data = snap.data();
        const turnOrder = Array.isArray(data.turnOrder)
          ? data.turnOrder.map((v) => String(v))
          : [];
        const activityLog: BoardActivityEntry[] = Array.isArray(data.activityLog)
          ? data.activityLog
              .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
              .map((item) => {
                const rawSpaceIdx = Number(item.spaceIndex);
                const rawTargetIdx = Number(item.targetSpaceIndex);
                return {
                  id: String(item.id || ''),
                  actorId: String(item.actorId || ''),
                  actorName: String(item.actorName || ''),
                  summary: String(item.summary || ''),
                  kind: (item.kind as BoardActivityEntry['kind']) || 'move',
                  ...(Number.isInteger(rawSpaceIdx) && rawSpaceIdx >= 0 && rawSpaceIdx <= 39
                    ? { spaceIndex: rawSpaceIdx }
                    : {}),
                  ...(Number.isInteger(rawTargetIdx) && rawTargetIdx >= 0 && rawTargetIdx <= 39
                    ? { targetSpaceIndex: rawTargetIdx }
                    : {}),
                  ...(item.deck === 'chance' || item.deck === 'community_chest'
                    ? { deck: item.deck as CardDeckType }
                    : {}),
                  createdAt: Number(item.createdAt ?? Date.now()),
                };
              })
          : [];
        const rawDoubles =
          typeof data.doublesCount === 'number' && Number.isFinite(data.doublesCount)
            ? data.doublesCount
            : Number(data.consecutiveDoubles ?? 0);
        const safeDoubles = Math.max(0, Math.min(3, Math.round(Number.isFinite(rawDoubles) ? rawDoubles : 0)));
        const rawPendingCard =
          (data.pendingCard as DrawnCardState | undefined) ??
          (data.activeCard as DrawnCardState | undefined) ??
          null;
        const rawLanding = data.pendingLandingAction as Record<string, unknown> | undefined;
        const parsedLanding: PendingLandingAction | null =
          rawLanding && typeof rawLanding === 'object' && typeof rawLanding.actionId === 'string'
            ? {
                actionId: String(rawLanding.actionId),
                type: rawLanding.type === 'tax' ? 'tax' : 'rent',
                playerId: String(rawLanding.playerId || ''),
                spaceIndex: Math.max(0, Math.min(39, Math.round(Number(rawLanding.spaceIndex ?? 0)))),
                propertyName: String(rawLanding.propertyName || ''),
                amount: Math.max(0, Math.round(Number(rawLanding.amount ?? 0))),
                ...(typeof rawLanding.ownerId === 'string' && rawLanding.ownerId
                  ? { ownerId: rawLanding.ownerId }
                  : {}),
                ...(typeof rawLanding.ownerName === 'string' && rawLanding.ownerName
                  ? { ownerName: rawLanding.ownerName }
                  : {}),
                resolved: Boolean(rawLanding.resolved),
              }
            : null;
        const boardState: BoardGameState = {
          currentTurnPlayerId: String(data.currentTurnPlayerId || ''),
          turnOrder,
          turnSeq: Number(data.turnSeq ?? 1),
          turnPhase: (data.turnPhase as TurnPhase) || 'awaiting_roll',
          consecutiveDoubles: safeDoubles,
          doublesCount: safeDoubles,
          lastRollWasDouble:
            typeof data.lastRollWasDouble === 'boolean'
              ? data.lastRollWasDouble
              : Boolean(safeDoubles >= 1),
          lastRoll: (data.lastRoll as DiceRollRecord | undefined) ?? null,
          activeCard: (data.activeCard as DrawnCardState | undefined) ?? null,
          pendingCard: rawPendingCard,
          pendingLandingAction: parsedLanding,
          activeAuction: (data.activeAuction as PropertyAuction | undefined) ?? null,
          activityLog,
          updatedAt: tsToMillis(data.updatedAt),
        };
        if (boardState.turnPhase === 'auction_active') {
          void this.syncServerClock(false);
        }
        store.dispatch(setBoardGameState(boardState));
      },
      (err) => {
        void handleSubError(err, boardStatePath, OperationType.GET);
      }
    );

    // 7b. Standalone sidebar 3D dice state listener (gated behind !boardEnabled && diceEnabled)
    let diceStateUnsub: Unsubscribe | null = null;
    const detachDiceStateListener = () => {
      if (diceStateUnsub) {
        try {
          diceStateUnsub();
        } catch {
          // Ignore
        }
        diceStateUnsub = null;
      }
      store.dispatch(setStandaloneDice(null));
    };

    const attachDiceStateListener = () => {
      if (diceStateUnsub || this.activeRoomCode !== cleanedCode) return;
      const diceStatePath = `rooms/${cleanedCode}/diceState/current`;
      diceStateUnsub = onSnapshot(
        doc(db, 'rooms', cleanedCode, 'diceState', 'current'),
        (snap) => {
          if (this.activeRoomCode !== cleanedCode) return;
          if (!snap.exists()) {
            store.dispatch(setStandaloneDice(null));
            return;
          }
          const rawDice = snap.data() as Record<string, unknown>;
          const parsedDice: StandaloneDiceState | null =
            Number.isFinite(Number(rawDice.rollSeq)) &&
            Number(rawDice.die1) >= 1 &&
            Number(rawDice.die2) >= 1
              ? {
                  rollSeq: Number(rawDice.rollSeq),
                  die1: Number(rawDice.die1),
                  die2: Number(rawDice.die2),
                  total: Number(rawDice.total ?? Number(rawDice.die1) + Number(rawDice.die2)),
                  isDoubles: Boolean(rawDice.isDoubles ?? Number(rawDice.die1) === Number(rawDice.die2)),
                  rolledById: String(rawDice.rolledById || ''),
                  rolledByName: String(rawDice.rolledByName || 'Player'),
                  rolledByColor: String(rawDice.rolledByColor || '#10B981'),
                  rolledAt: tsToMillis(rawDice.rolledAt),
                  turnPhase:
                    rawDice.turnPhase === 'ready_to_end' ? 'ready_to_end' : 'awaiting_roll',
                  nextTurnPlayerId:
                    typeof rawDice.nextTurnPlayerId === 'string' && rawDice.nextTurnPlayerId
                      ? rawDice.nextTurnPlayerId
                      : undefined,
                  recentRolls: Array.isArray(rawDice.recentRolls)
                    ? rawDice.recentRolls
                        .slice(0, 10)
                        .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
                        .map((entry) => ({
                          rollSeq: Number(entry.rollSeq ?? 0),
                          die1: Number(entry.die1 ?? 1),
                          die2: Number(entry.die2 ?? 1),
                          total: Number(entry.total ?? 2),
                          isDoubles: Boolean(entry.isDoubles),
                          rolledById: String(entry.rolledById || ''),
                          rolledByName: String(entry.rolledByName || 'Player'),
                          rolledByColor: String(entry.rolledByColor || '#10B981'),
                          rolledAt: tsToMillis(entry.rolledAt),
                        }))
                        .filter((entry) => entry.rollSeq >= 1)
                    : [],
                }
              : null;
          store.dispatch(setStandaloneDice(parsedDice));
        },
        (err) => {
          void handleSubError(err, diceStatePath, OperationType.GET);
        }
      );
    };

    // 7c. Dedicated live property auction state listener (flat doc independent of boardEnabled)
    const auctionStatePath = `rooms/${cleanedCode}/auctionState/current`;
    const unsubAuctionState = onSnapshot(
      doc(db, 'rooms', cleanedCode, 'auctionState', 'current'),
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        if (!snap.exists()) {
          store.dispatch(setActiveAuction(null));
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        if (raw.status !== 'active') {
          store.dispatch(setActiveAuction(null));
          return;
        }
        const parsedAuction: PropertyAuction = {
          auctionId: String(raw.auctionId || ''),
          status: 'active',
          spaceIndex: Number(raw.spaceIndex ?? 0),
          propertyName: String(raw.propertyName || 'Property'),
          purchasePrice: Number(raw.purchasePrice ?? 0),
          startingBid: Number(raw.startingBid ?? 10),
          minIncrement: Number(raw.minIncrement ?? 10),
          currentBid: Number(raw.currentBid ?? 0),
          highestBidderId:
            typeof raw.highestBidderId === 'string' && raw.highestBidderId
              ? raw.highestBidderId
              : null,
          highestBidderName:
            typeof raw.highestBidderName === 'string' && raw.highestBidderName
              ? raw.highestBidderName
              : null,
          startedById: String(raw.startedById || ''),
          startedByName: String(raw.startedByName || 'Banker'),
          startedAt: Number(raw.startedAt ?? 0),
          endsAt: Number(raw.endsAt ?? 0),
          durationMs: Number(raw.durationMs ?? 25000),
          bidCount: Number(raw.bidCount ?? 0),
          passedPlayerIds: Array.isArray(raw.passedPlayerIds)
            ? raw.passedPlayerIds.map((id) => String(id)).filter(Boolean)
            : [],
          lastBidAt: raw.lastBidAt !== undefined ? Number(raw.lastBidAt) : undefined,
          returnPhase:
            raw.returnPhase === 'awaiting_roll' ||
            raw.returnPhase === 'awaiting_card' ||
            raw.returnPhase === 'awaiting_purchase_decision' ||
            raw.returnPhase === 'ready_to_end'
              ? raw.returnPhase
              : undefined,
        };
        const prevAuctionId = store.getState().board.activeAuction?.auctionId;
        void this.syncServerClock(prevAuctionId !== parsedAuction.auctionId);
        store.dispatch(setActiveAuction(parsedAuction));
      },
      (err) => {
        void handleSubError(err, auctionStatePath, OperationType.GET);
      }
    );

    // 1. Room metadata listener
    const roomRef = doc(db, 'rooms', cleanedCode);
    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        if (!snap.exists()) {
          if (snap.metadata.fromCache) return;
          detachBoardCardsListener();
          detachDiceStateListener();
          this.disconnectLocal('This room was deleted and cleared.');
          return;
        }
        const data = snap.data();
        const members: string[] = Array.isArray(data.memberUids) ? data.memberUids : [];
        if (!members.includes(uid)) {
          if (snap.metadata.fromCache) return;
          detachBoardCardsListener();
          detachDiceStateListener();
          this.disconnectLocal('You are no longer a member of this room.');
          return;
        }
        const boardEnabled = Boolean(data.boardEnabled);
        const diceEnabled = Boolean(data.diceEnabled) && !boardEnabled;
        currentBoardEnabled = boardEnabled;
        currentDiceEnabled = diceEnabled;
        if (!snap.metadata.fromCache) {
          if (this.permRetryState.code === cleanedCode && this.permRetryState.count > 0) {
            this.permRetryState = { code: '', count: 0, lastAt: 0 };
          }
          const existingBanner = store.getState().ui.actionBannerError;
          if (existingBanner && existingBanner.includes('Permission denied while syncing')) {
            store.dispatch(setActionBannerError(null));
          }
        }
        store.dispatch(
          setRoomMeta({
            code: String(data.code || cleanedCode),
            ownerUid: String(data.ownerUid || ''),
            settings: data.settings as RoomSettings,
            bankBalance: Number(data.bankBalance ?? 0),
            bankerId: String(data.ownerUid || data.bankerId || ''),
            boardEnabled,
            diceEnabled,
            diceOrderEnabled: Boolean(data.diceOrderEnabled),
            diceTurnOrder: Array.isArray(data.diceTurnOrder)
              ? data.diceTurnOrder.map((id: unknown) => String(id)).filter(Boolean)
              : [],
            loansEnabled: Boolean(data.loansEnabled),
            agreementsEnabled: Boolean(data.agreementsEnabled),
          })
        );
        if (boardEnabled) {
          attachBoardCardsListener();
        } else {
          detachBoardCardsListener();
        }
        if (diceEnabled) {
          attachDiceStateListener();
        } else {
          detachDiceStateListener();
        }
      },
      (err) => {
        detachBoardCardsListener();
        detachDiceStateListener();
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
          const rawPos = Number(data.boardPosition ?? 0);
          const boardPosition =
            Number.isFinite(rawPos) && rawPos >= 0 && rawPos <= 39 ? Math.round(rawPos) : 0;
          return {
            id,
            name: String(data.name || 'Player'),
            color: String(data.color || PLAYER_AVATAR_COLORS[0]),
            photoUrl,
            balance: id === uid ? rawBal : undefined,
            isBanker: Boolean(data.isBanker),
            isBankrupt: Boolean(data.isBankrupt),
            tokenId: typeof data.tokenId === 'string' && data.tokenId ? data.tokenId : undefined,
            boardPosition,
            inJail: Boolean(data.inJail),
            jailAttempts: clampJailAttempts(data.jailAttempts),
            jailFreeCards: Math.max(0, Math.round(Number(data.jailFreeCards ?? 0))),
            joinedAt: tsToMillis(data.joinedAt),
          };
        });
        const hasSelf = players.some((p) => p.id === uid);
        if (!hasSelf && !snap.metadata.fromCache) {
          this.disconnectLocal(
            playersInitialized
              ? 'You were removed from the room by the Banker.'
              : 'Your player seat was not found at this table. Join again with the room code.'
          );
          return;
        }
        if (hasSelf) {
          playersInitialized = true;
        }
        store.dispatch(setPlayersSnapshot({ players, totalCashInFlow }));
      },
      (err) => {
        void handleSubError(err, playersPath, OperationType.LIST);
      }
    );

    // 3. Transactions listener
    const txPath = `rooms/${cleanedCode}/transactions`;
    const txQ = query(collection(db, txPath), orderBy('createdAt', 'desc'), limit(500));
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
            isDynamicBankLoan: Boolean(data.isDynamicBankLoan),
            termRounds:
              typeof data.termRounds === 'number' ? data.termRounds : undefined,
            roundsRemaining:
              typeof data.roundsRemaining === 'number' ? data.roundsRemaining : undefined,
            riskTier:
              data.riskTier === 'low' ||
              data.riskTier === 'moderate' ||
              data.riskTier === 'elevated' ||
              data.riskTier === 'high'
                ? data.riskTier
                : undefined,
            collateralSpaceIndexes: Array.isArray(data.collateralSpaceIndexes)
              ? data.collateralSpaceIndexes.filter((n: unknown): n is number => typeof n === 'number')
              : undefined,
            collateralNames: Array.isArray(data.collateralNames)
              ? data.collateralNames.map((n: unknown) => String(n))
              : undefined,
            seizedPropertyNames: Array.isArray(data.seizedPropertyNames)
              ? data.seizedPropertyNames.map((n: unknown) => String(n))
              : undefined,
            seizedValue:
              typeof data.seizedValue === 'number' ? data.seizedValue : undefined,
            liquidatedBuildingNames: Array.isArray(data.liquidatedBuildingNames)
              ? data.liquidatedBuildingNames.map((n: unknown) => String(n))
              : undefined,
            buildingRefundTotal:
              typeof data.buildingRefundTotal === 'number' ? data.buildingRefundTotal : undefined,
            refundAppliedToDebt:
              typeof data.refundAppliedToDebt === 'number' ? data.refundAppliedToDebt : undefined,
            refundPaidToBorrower:
              typeof data.refundPaidToBorrower === 'number' ? data.refundPaidToBorrower : undefined,
            defaultedAt: data.defaultedAt ? tsToMillis(data.defaultedAt) : undefined,
            customTerms:
              typeof data.customTerms === 'string' ? data.customTerms : undefined,
            termsAcceptedByLender:
              typeof data.termsAcceptedByLender === 'boolean'
                ? data.termsAcceptedByLender
                : undefined,
            termsAcceptedAt: data.termsAcceptedAt
              ? tsToMillis(data.termsAcceptedAt)
              : undefined,
            createdBy: typeof data.createdBy === 'string' ? data.createdBy : undefined,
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

    // 5. Trades listener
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
        const agreements: Agreement[] = snap.docs
          .map((d) => {
            const data = d.data();
            const status = data.status as Agreement['status'];
            const proposerId = String(data.proposerId || '');
            const counterpartyId = String(data.counterpartyId || '');
            const pendingApprovalBy =
              typeof data.pendingApprovalBy === 'string' && data.pendingApprovalBy
                ? data.pendingApprovalBy
                : counterpartyId;
            const partyAApproved =
              typeof data.partyAApproved === 'boolean'
                ? data.partyAApproved
                : status === 'active' || status === 'settled' || pendingApprovalBy !== proposerId;
            const partyBApproved =
              typeof data.partyBApproved === 'boolean'
                ? data.partyBApproved
                : status === 'active' || status === 'settled' || pendingApprovalBy === proposerId;
            const partyAPropertyIndexes = normalizeTradePropertyIndexes(data.partyAPropertyIndexes);
            const partyBPropertyIndexes = normalizeTradePropertyIndexes(data.partyBPropertyIndexes);

            return {
              id: String(data.id || d.id),
              proposerId,
              proposerName: String(data.proposerName || ''),
              counterpartyId,
              counterpartyName: String(data.counterpartyName || ''),
              title: String(data.title || ''),
              terms: String(data.terms || ''),
              clauses: normalizeAgreementClauses(data.clauses),
              partyAApproved,
              partyBApproved,
              lastEditedBy:
                typeof data.lastEditedBy === 'string' && data.lastEditedBy
                  ? data.lastEditedBy
                  : undefined,
              partyAPropertyIndexes,
              partyBPropertyIndexes,
              deedsSettled: Boolean(data.deedsSettled),
              pendingApprovalBy,
              cancelRequestedBy:
                typeof data.cancelRequestedBy === 'string' && data.cancelRequestedBy
                  ? data.cancelRequestedBy
                  : undefined,
              cashTransferAmount: Number(data.cashTransferAmount ?? 0),
              cashDirection: data.cashDirection as AgreementCashDirection,
              settleOnAccept: Boolean(data.settleOnAccept),
              cashSettled: Boolean(data.cashSettled),
              status,
              createdAt: tsToMillis(data.createdAt),
              updatedAt: tsToMillis(data.updatedAt),
            };
          })
          .filter((ag) => ag.status !== 'declined' && ag.status !== 'voided');
        store.dispatch(setAgreementsList(agreements));
      },
      (err) => {
        void handleSubError(err, agreementsPath, OperationType.LIST);
      }
    );

    // 6. Notifications listener
    const ntfPath = `rooms/${cleanedCode}/notifications`;
    const ntfQ = query(collection(db, ntfPath), orderBy('createdAt', 'desc'), limit(25));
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

    // 7. Property Deed & Board Space Overrides listener (always active for Bank Deed Stack & Economic tab)
    const boardSpacesPath = `rooms/${cleanedCode}/boardSpaces`;
    const unsubBoardSpaces = onSnapshot(
      query(collection(db, boardSpacesPath), limit(40)),
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        const overrides: Record<number, BoardSpaceOverride> = {};
        for (const d of snap.docs) {
          const data = d.data();
          const idx = Number(data.index);
          if (!Number.isInteger(idx) || idx < 0 || idx > 39) continue;
          const hasHotel = Boolean(data.hasHotel);
          const rawHouses = Math.round(Number(data.houses ?? 0));
          overrides[idx] = {
            name: typeof data.name === 'string' ? data.name : undefined,
            groupName:
              typeof data.groupName === 'string' && data.groupName.trim()
                ? data.groupName.trim().slice(0, 40)
                : undefined,
            icon:
              typeof data.icon === 'string' && /^[a-z0-9_]{1,32}$/.test(data.icon.trim().toLowerCase())
                ? data.icon.trim().toLowerCase()
                : undefined,
            colorHex:
              typeof data.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(data.colorHex)
                ? data.colorHex
                : undefined,
            taxAmount:
              typeof data.taxAmount === 'number' && Number.isFinite(data.taxAmount) && data.taxAmount >= 0
                ? Math.round(data.taxAmount)
                : undefined,
            purchasePrice: Number(data.purchasePrice ?? 0),
            mortgageValue: Number(data.mortgageValue ?? 0),
            baseRent: Number(data.baseRent ?? 0),
            rent1House: Number(data.rent1House ?? 0),
            rent2Houses: Number(data.rent2Houses ?? 0),
            rent3Houses: Number(data.rent3Houses ?? 0),
            rent4Houses: Number(data.rent4Houses ?? 0),
            rentHotel: Number(data.rentHotel ?? 0),
            houseCost: Number(data.houseCost ?? 0),
            hotelCost: Number(data.hotelCost ?? 0),
            ownerId: typeof data.ownerId === 'string' && data.ownerId ? data.ownerId : null,
            ownerName: typeof data.ownerName === 'string' && data.ownerName ? data.ownerName : null,
            ownershipStatus:
              data.ownershipStatus === 'owned' || data.ownershipStatus === 'mortgaged'
                ? data.ownershipStatus
                : 'unowned',
            mortgageRoundsRemaining:
              typeof data.mortgageRoundsRemaining === 'number' &&
              Number.isFinite(data.mortgageRoundsRemaining)
                ? Math.max(0, Math.min(50, Math.round(data.mortgageRoundsRemaining)))
                : null,
            mortgagedAtRound:
              typeof data.mortgagedAtRound === 'number' &&
              Number.isFinite(data.mortgagedAtRound)
                ? Math.max(0, Math.round(data.mortgagedAtRound))
                : null,
            houses: hasHotel ? 0 : Math.max(0, Math.min(4, Number.isFinite(rawHouses) ? rawHouses : 0)),
            hasHotel,
            configStatus: data.configStatus === 'configured' ? 'configured' : 'placeholder',
          };
        }
        store.dispatch(setBoardSpaceOverrides(overrides));
      },
      (err) => {
        void handleSubError(err, boardSpacesPath, OperationType.LIST);
      }
    );

    // 8. Unified pending payment requests listener (Title Deed rent & Bank payment requests)
    const rentReqPath = `rooms/${cleanedCode}/rentRequests`;
    const rentReqQ = query(collection(db, rentReqPath), orderBy('createdAt', 'desc'), limit(30));
    const unsubRentRequests = onSnapshot(
      rentReqQ,
      (snap) => {
        if (this.activeRoomCode !== cleanedCode) return;
        const list: RentRequest[] = snap.docs.map((d) => {
          const data = d.data();
          const st = data.status;
          const status: RentRequestStatus =
            st === 'paid' || st === 'declined' || st === 'cancelled' ? st : 'pending';
          const isBankReq = data.requestType === 'bank_payment' || data.fromId === 'BANK';
          const hasSpaceIdx =
            typeof data.spaceIndex === 'number' && Number.isFinite(data.spaceIndex);
          return {
            id: String(data.id || d.id),
            requestType: isBankReq ? 'bank_payment' : 'rent',
            fromId: String(data.fromId || ''),
            fromName: String(data.fromName || (isBankReq ? 'Bank' : '')),
            toId: String(data.toId || ''),
            toName: String(data.toName || ''),
            spaceId: typeof data.spaceId === 'string' ? data.spaceId : undefined,
            spaceIndex: hasSpaceIdx
              ? Math.max(0, Math.min(39, Math.round(data.spaceIndex)))
              : undefined,
            propertyName: String(data.propertyName || (isBankReq ? 'Bank payment' : '')),
            colorHex:
              typeof data.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(data.colorHex)
                ? data.colorHex
                : undefined,
            amount: Math.max(0, Math.round(Number(data.amount ?? 0))),
            basisLabel: typeof data.basisLabel === 'string' ? data.basisLabel : undefined,
            reason: typeof data.reason === 'string' ? data.reason : undefined,
            note: typeof data.note === 'string' ? data.note : undefined,
            status,
            createdAt: tsToMillis(data.createdAt),
            updatedAt: data.updatedAt ? tsToMillis(data.updatedAt) : undefined,
          };
        });
        store.dispatch(setRentRequestsList(list));
      },
      (err) => {
        void handleSubError(err, rentReqPath, OperationType.LIST);
      }
    );

    this.unsubscribers = [
      unsubRoom,
      unsubPlayers,
      unsubTx,
      unsubLoans,
      unsubAgreements,
      unsubNtfs,
      unsubBoardSpaces,
      unsubBoardState,
      unsubAuctionState,
      unsubRentRequests,
      detachBoardCardsListener,
      detachDiceStateListener,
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
      if (!auth.currentUser?.emailVerified) {
        await auth.currentUser?.reload().catch(() => undefined);
        if (!auth.currentUser?.emailVerified) {
          return false;
        }
      }
      const roomRef = doc(db, 'rooms', cleaned);
      const playerRef = doc(db, 'rooms', cleaned, 'players', uid);
      const roomSnap = await getDocFromServer(roomRef).catch(() => getDoc(roomRef));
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
      const playerSnap = await getDocFromServer(playerRef).catch(() => getDoc(playerRef));
      if (!playerSnap.exists()) {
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
          currencySymbol: String(settings?.currencySymbol || 'LKR'),
          startingCash: Number(settings?.startingCash ?? 15000),
          passGoAmount: Number(settings?.passGoAmount ?? 2000),
          playerCount: members.length,
          isBanker: data.ownerUid ? data.ownerUid === uid : data.bankerId === uid,
          boardEnabled: Boolean(data.boardEnabled),
          diceEnabled: Boolean(data.diceEnabled),
          loansEnabled: Boolean(data.loansEnabled),
          agreementsEnabled: Boolean(data.agreementsEnabled),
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
        currencySymbol: String(settings?.currencySymbol || 'LKR'),
        startingCash: Number(settings?.startingCash ?? 15000),
        passGoAmount: Number(settings?.passGoAmount ?? 2000),
        playerCount: members.length,
        isBanker: data.ownerUid ? data.ownerUid === uid : data.bankerId === uid,
        boardEnabled: Boolean(data.boardEnabled),
        diceEnabled: Boolean(data.diceEnabled),
        loansEnabled: Boolean(data.loansEnabled),
        agreementsEnabled: Boolean(data.agreementsEnabled),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  public async createRoom(params: {
    hostName: string;
    settings: Partial<RoomSettings>;
    boardEnabled?: boolean;
  }): Promise<string> {
    const uid = this.requireUid();
    const trimmedName = params.hostName.trim().slice(0, 32);
    if (!trimmedName) {
      throw new GameRuleError('Enter your name to open a room as Banker.');
    }

    let code = '';
    for (let i = 0; i < 8; i += 1) {
      const candidate = generateRoomCode();
      const existing = await getDoc(doc(db, 'rooms', candidate));
      if (!existing.exists()) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new GameRuleError('Could not allocate a unique room code. Please try again.');
    }

    const startingCash = Math.max(0, Math.min(1000000, Math.round(params.settings.startingCash ?? 15000)));
    const passGoAmount = Math.max(0, Math.min(100000, Math.round(params.settings.passGoAmount ?? 2000)));
    const jailBailFine = getJailBailFine(params.settings);
    const mortgageDefaultRounds = getMortgageDefaultRounds(params.settings);
    const settings: RoomSettings = {
      name: (params.settings.name?.trim() || `${trimmedName}'s Table`).slice(0, 40),
      currencySymbol: (params.settings.currencySymbol?.trim() || 'LKR').slice(0, 4),
      startingCash,
      passGoAmount,
      jailBailFine,
      mortgageDefaultRounds,
      unlimitedBank: params.settings.unlimitedBank ?? true,
    };

    const startOnlineMode = Boolean(params.boardEnabled);
    const bankBalance = settings.unlimitedBank ? 0 : 205800;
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
      boardEnabled: startOnlineMode,
      diceEnabled: false,
      diceOrderEnabled: false,
      diceTurnOrder: [],
      loansEnabled: false,
      agreementsEnabled: false,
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
      boardPosition: 0,
      inJail: false,
      jailAttempts: 0,
      jailFreeCards: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoUrl) {
      playerDoc.photoUrl = photoUrl;
    }

    batch.set(playerRef, playerDoc);

    if (startOnlineMode) {
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      batch.set(boardStateRef, {
        id: 'current',
        currentTurnPlayerId: uid,
        turnOrder: [uid],
        turnSeq: 1,
        turnPhase: 'awaiting_roll',
        activityLog: [
          {
            id: createSafeId('act'),
            actorId: uid,
            actorName: trimmedName,
            summary: 'Online Mode interactive board initialized.',
            kind: 'config',
            createdAt: Date.now(),
          },
        ],
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(
      ntfRef,
      buildNotificationDoc({
        id: ntfId,
        category: 'room',
        title: 'Room Opened',
        message: `${trimmedName} opened "${settings.name}" as Banker (${startOnlineMode ? 'Online Mode' : 'Physical Mode'}).`,
        highlight: false,
        createdBy: uid,
      })
    );

    try {
      await batch.commit();
      if (startOnlineMode) {
        void this.callBoardApi('/api/board/sync-turn', {
          roomCode: code,
          boardEnabled: true,
          currentTurnPlayerId: uid,
          turnOrder: [uid],
          turnSeq: 1,
          turnPhase: 'awaiting_roll',
          bankerId: uid,
          ownerUid: uid,
          forceReset: true,
        }).catch(() => {});
      }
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
      let alreadyJoined = false;
      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found. Check the 6-character code.');
        }
        const roomData = roomSnap.data();
        const members: string[] = Array.isArray(roomData.memberUids) ? roomData.memberUids : [];
        const existingPlayerSnap = await tx.get(playerRef);

        if (members.includes(uid) && existingPlayerSnap.exists()) {
          alreadyJoined = true;
          return;
        }

        if (!members.includes(uid) && members.length >= 16) {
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
        const startingCash = Math.max(
          0,
          Math.min(100000000, Math.round(Number(settings?.startingCash ?? 15000)))
        );

        const isRoomCreator = uid === roomData.ownerUid;

        if (!existingPlayerSnap.exists()) {
          const playerDoc: Record<string, unknown> = {
            id: uid,
            name: trimmedName,
            color,
            balance: startingCash,
            isBanker: isRoomCreator,
            isBankrupt: false,
            boardPosition: 0,
            inJail: false,
            jailAttempts: 0,
            jailFreeCards: 0,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (photoUrl) {
            playerDoc.photoUrl = photoUrl;
          }

          tx.set(playerRef, playerDoc);
        } else if (!members.includes(uid)) {
          const resetDoc: Record<string, unknown> = {
            name: trimmedName,
            color,
            balance: startingCash,
            isBanker: isRoomCreator,
            isBankrupt: false,
            boardPosition: 0,
            inJail: false,
            jailAttempts: 0,
            jailFreeCards: 0,
            updatedAt: serverTimestamp(),
          };
          if (photoUrl) {
            resetDoc.photoUrl = photoUrl;
          }
          tx.update(playerRef, resetDoc);
        }
      });

      if (!alreadyJoined) {
        try {
          await setDoc(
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
        } catch {
          // Non-critical notification failure should not block joining
        }
      }

      // Now that uid is committed in room.memberUids, sync turnOrder if the board is already initialized
      try {
        const roomRefSnap = await getDoc(roomRef);
        const boardStateRef = doc(db, 'rooms', cleaned, 'boardState', 'current');
        let syncedTurnOrder: string[] | null = null;
        let syncedTurnMeta: {
          currentTurnPlayerId: string;
          turnSeq: number;
          turnPhase: TurnPhase;
        } | null = null;
        await runTransaction(db, async (tx) => {
          const boardSnap = await tx.get(boardStateRef);
          if (!boardSnap.exists()) return;
          const bs = boardSnap.data();
          const existingOrder: string[] = Array.isArray(bs.turnOrder)
            ? bs.turnOrder.map((v: unknown) => String(v))
            : [];
          if (!existingOrder.includes(uid) && existingOrder.length < 16) {
            const nextOrder = [...existingOrder, uid];
            tx.update(boardStateRef, {
              turnOrder: nextOrder,
              updatedAt: serverTimestamp(),
            });
            syncedTurnOrder = nextOrder;
            syncedTurnMeta = {
              currentTurnPlayerId: String(bs.currentTurnPlayerId || nextOrder[0]),
              turnSeq: Number(bs.turnSeq ?? 1),
              turnPhase: (bs.turnPhase as TurnPhase) || 'awaiting_roll',
            };
          }
        });
        if (syncedTurnOrder && syncedTurnMeta && roomRefSnap.exists() && roomRefSnap.data().boardEnabled) {
          const rd = roomRefSnap.data();
          void this.callBoardApi('/api/board/sync-turn', {
            roomCode: cleaned,
            boardEnabled: true,
            currentTurnPlayerId: (syncedTurnMeta as { currentTurnPlayerId: string }).currentTurnPlayerId,
            turnOrder: syncedTurnOrder,
            turnSeq: (syncedTurnMeta as { turnSeq: number }).turnSeq,
            turnPhase: (syncedTurnMeta as { turnPhase: TurnPhase }).turnPhase,
            bankerId: String(rd.bankerId || rd.ownerUid || ''),
            ownerUid: String(rd.ownerUid || rd.bankerId || ''),
          }).catch(() => {
            // Non-fatal: end-turn also reconciles turnOrder
          });
        }
      } catch {
        // Non-critical: Banker's board toggle / turn sync also reconciles missing players
      }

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
      store.dispatch(setActionBannerError(this.extractFriendlyErrorMessage(error)));
      const ctxErr = error as {
        __firestorePath?: string;
        __firestoreOp?: OperationType;
        __firestoreDiag?: string;
      };
      const basePath = ctxErr?.__firestorePath ?? `rooms/${code}/${pathLabel}`;
      logFirestoreError(
        error,
        ctxErr?.__firestoreOp ?? OperationType.WRITE,
        ctxErr?.__firestoreDiag ? `${basePath} [${ctxErr.__firestoreDiag}]` : basePath
      );
      return false;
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

      const snapshotState = store.getState();
      const prevPlayers = snapshotState.room.players;
      const prevTxs = snapshotState.transactions.items;

      // Pre-fetch borrower's active Bank & player loans, owned boardSpaces, and lender docs if Pass GO
      const passGoLoanRefs: Array<{ id: string; lenderId: string; ref: ReturnType<typeof doc> }> = [];
      const passGoSpaceRefs: Array<{ index: number; ref: ReturnType<typeof doc> }> = [];
      const passGoLenderRefs: Array<{ id: string; ref: ReturnType<typeof doc> }> = [];
      if (params.isPassGo) {
        const activeLoansSnap = await getDocs(
          query(
            collection(db, 'rooms', code, 'loans'),
            where('borrowerId', '==', params.toPlayerId),
            limit(30)
          )
        );
        const lenderIdSet = new Set<string>();
        for (const d of activeLoansSnap.docs) {
          const ld = d.data();
          if (
            ld.status === 'active' &&
            typeof ld.roundsRemaining === 'number' &&
            ld.roundsRemaining > 0
          ) {
            const lId = String(ld.lenderId || '');
            passGoLoanRefs.push({ id: d.id, lenderId: lId, ref: d.ref });
            if (lId && lId !== 'BANK') {
              lenderIdSet.add(lId);
            }
          }
        }
        const shouldCheckMortgages =
          !snapshotState.room.boardEnabled &&
          getMortgageDefaultRounds(snapshotState.room.settings) > 0;
        if (passGoLoanRefs.length > 0 || shouldCheckMortgages) {
          const spacesSnap = await getDocs(
            query(
              collection(db, 'rooms', code, 'boardSpaces'),
              where('ownerId', '==', params.toPlayerId),
              limit(40)
            )
          );
          for (const s of spacesSnap.docs) {
            const sd = s.data();
            if (sd.ownerId === params.toPlayerId && typeof sd.index === 'number') {
              passGoSpaceRefs.push({ index: sd.index, ref: s.ref });
            }
          }
        }
        if (passGoLoanRefs.length > 0) {
          for (const lId of lenderIdSet) {
            passGoLenderRefs.push({
              id: lId,
              ref: doc(db, 'rooms', code, 'players', lId),
            });
          }
        }
      }

      await runTransaction(db, async (tx) => {
        const [roomSnap, targetSnap, loanSnaps, spaceSnaps, lenderSnaps] = await Promise.all([
          tx.get(roomRef),
          tx.get(targetRef),
          Promise.all(passGoLoanRefs.map((entry) => tx.get(entry.ref))),
          Promise.all(passGoSpaceRefs.map((entry) => tx.get(entry.ref))),
          Promise.all(passGoLenderRefs.map((entry) => tx.get(entry.ref))),
        ]);
        if (!roomSnap.exists() || !targetSnap.exists()) {
          throw new GameRuleError('Player or room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can issue bank payouts.');
        }
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const targetData = targetSnap.data();

        let runningBankBalance = Number(roomData.bankBalance ?? 0);
        let bankBalanceChanged = false;
        if (!settings.unlimitedBank) {
          if (runningBankBalance < amount) {
            throw new GameRuleError('Insufficient funds in the Bank Vault.');
          }
          runningBankBalance -= amount;
          bankBalanceChanged = true;
        }

        let runningBorrowerBalance = Number(targetData.balance ?? 0) + amount;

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

        if (params.isPassGo) {
          const txSpaceOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
          const spaceRefByIndex = new Map<number, ReturnType<typeof doc>>();
          spaceSnaps.forEach((snap, i) => {
            if (!snap.exists()) return;
            const sd = snap.data();
            const idx = Number(sd.index ?? passGoSpaceRefs[i].index);
            txSpaceOverrides[idx] = sd as Partial<BoardSpaceOverride>;
            spaceRefByIndex.set(idx, passGoSpaceRefs[i].ref);
          });

          const seizedSpaceIndexes = new Set<number>();
          const liquidatedSpaceIndexes = new Set<number>();
          const pendingSpaceUpdates = new Map<number, Record<string, unknown>>();

          // Process active Bank & player loan round countdowns (and automatic liquidation/transfer if due)
          if (loanSnaps.length > 0) {
            const lenderStates = new Map<
              string,
              { ref: ReturnType<typeof doc>; name: string; balance: number; changed: boolean }
            >();
            lenderSnaps.forEach((snap, i) => {
              if (!snap.exists()) return;
              const ldData = snap.data();
              lenderStates.set(passGoLenderRefs[i].id, {
                ref: passGoLenderRefs[i].ref,
                name: String(ldData.name || 'Lender'),
                balance: Number(ldData.balance ?? 0),
                changed: false,
              });
            });

            for (let i = 0; i < loanSnaps.length; i += 1) {
              const lSnap = loanSnaps[i];
              if (!lSnap.exists()) continue;
              const ld = lSnap.data();
              if (
                ld.status !== 'active' ||
                typeof ld.roundsRemaining !== 'number' ||
                ld.roundsRemaining <= 0
              ) {
                continue;
              }
              const totalDue = Number(ld.totalDue ?? 0);
              const prevRepaid = Number(ld.amountRepaid ?? 0);
              const remainingDue = Math.max(0, totalDue - prevRepaid);
              if (remainingDue <= 0) continue;

              const loanLenderId = String(ld.lenderId || '');
              const isBankLoan = loanLenderId === 'BANK';
              const lenderState = !isBankLoan ? lenderStates.get(loanLenderId) : undefined;
              const lenderDisplayName = isBankLoan
                ? 'Bank'
                : lenderState?.name || String(ld.lenderName || 'Lender');

              const nextRounds = Math.max(0, Math.round(ld.roundsRemaining) - 1);
              const lRef = passGoLoanRefs[i].ref;

              if (nextRounds === 0) {
                const effectiveOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
                for (const [k, val] of Object.entries(txSpaceOverrides)) {
                  const idx = Number(k);
                  if (seizedSpaceIndexes.has(idx)) continue;
                  effectiveOverrides[idx] = liquidatedSpaceIndexes.has(idx)
                    ? { ...val, houses: 0, hasHotel: false }
                    : val;
                }

                const profile = calculatePlayerCreditProfile({
                  playerId: params.toPlayerId,
                  playerBalance: runningBorrowerBalance,
                  spaceOverrides: effectiveOverrides,
                  loans: [],
                });
                const collateralIndexes = Array.isArray(ld.collateralSpaceIndexes)
                  ? ld.collateralSpaceIndexes.filter((n: unknown): n is number => typeof n === 'number')
                  : [];
                const plan = planLoanDefaultSettlement({
                  remainingDue,
                  collateralSpaceIndexes: collateralIndexes,
                  ownedDeeds: profile.ownedDeeds,
                });

                const liquidatedNames: string[] = [];
                for (const deed of plan.liquidatedBuildingDeeds) {
                  if (!spaceRefByIndex.has(deed.spaceIndex)) continue;
                  liquidatedSpaceIndexes.add(deed.spaceIndex);
                  liquidatedNames.push(deed.propertyName);
                  const prevUpdate = pendingSpaceUpdates.get(deed.spaceIndex) || {};
                  pendingSpaceUpdates.set(deed.spaceIndex, {
                    ...prevUpdate,
                    houses: 0,
                    hasHotel: false,
                    updatedAt: serverTimestamp(),
                  });
                }

                const seizedNames: string[] = [];
                for (const deed of plan.seizedDeeds) {
                  if (!spaceRefByIndex.has(deed.spaceIndex)) continue;
                  seizedSpaceIndexes.add(deed.spaceIndex);
                  seizedNames.push(deed.propertyName);
                  if (isBankLoan) {
                    pendingSpaceUpdates.set(deed.spaceIndex, {
                      ownershipStatus: 'unowned',
                      ownerId: deleteField(),
                      ownerName: deleteField(),
                      houses: 0,
                      hasHotel: false,
                      mortgageRoundsRemaining: deleteField(),
                      mortgagedAtRound: deleteField(),
                      updatedAt: serverTimestamp(),
                    });
                  } else {
                    pendingSpaceUpdates.set(deed.spaceIndex, {
                      ownerId: loanLenderId,
                      ownerName: lenderDisplayName.slice(0, 40),
                      houses: 0,
                      hasHotel: false,
                      updatedAt: serverTimestamp(),
                    });
                  }
                }

                if (plan.buildingRefundTotal > 0) {
                  if (!settings.unlimitedBank) {
                    const bankCashOut = isBankLoan
                      ? plan.refundPaidToBorrower
                      : plan.buildingRefundTotal;
                    if (bankCashOut > 0) {
                      runningBankBalance = Math.max(0, runningBankBalance - bankCashOut);
                      bankBalanceChanged = true;
                    }
                  }
                  if (plan.refundAppliedToDebt > 0 && !isBankLoan && lenderState) {
                    lenderState.balance += plan.refundAppliedToDebt;
                    lenderState.changed = true;
                  }
                  if (plan.refundPaidToBorrower > 0) {
                    runningBorrowerBalance += plan.refundPaidToBorrower;
                  }

                  if (plan.refundAppliedToDebt > 0) {
                    const debtTxId = createSafeId('tx');
                    tx.set(doc(db, 'rooms', code, 'transactions', debtTxId), {
                      id: debtTxId,
                      type: 'loan_repay',
                      fromId: 'BANK',
                      fromName: 'Bank',
                      toId: isBankLoan ? 'BANK' : loanLenderId,
                      toName: isBankLoan ? 'Bank' : lenderDisplayName.slice(0, 40),
                      amount: plan.refundAppliedToDebt,
                      note: `50% bldg refund applied to ${targetData.name}'s loan`.slice(0, 100),
                      createdBy: uid,
                      createdAt: serverTimestamp(),
                    });
                  }
                  if (plan.refundPaidToBorrower > 0) {
                    const surplusTxId = createSafeId('tx');
                    tx.set(doc(db, 'rooms', code, 'transactions', surplusTxId), {
                      id: surplusTxId,
                      type: 'bank_pay',
                      fromId: 'BANK',
                      fromName: 'Bank',
                      toId: String(targetData.id),
                      toName: String(targetData.name).slice(0, 40),
                      amount: plan.refundPaidToBorrower,
                      note: '50% bldg liquidation surplus'.slice(0, 100),
                      createdBy: uid,
                      createdAt: serverTimestamp(),
                    });
                  }
                }

                const nextAmountRepaid = Math.min(totalDue, prevRepaid + plan.refundAppliedToDebt);
                const loanUpdatePayload: Record<string, unknown> = {
                  roundsRemaining: 0,
                  amountRepaid: nextAmountRepaid,
                  status: plan.settledByBuildingRefund ? 'repaid' : 'defaulted',
                  seizedPropertyNames: seizedNames,
                  seizedValue: plan.seizedTotal,
                  liquidatedBuildingNames: liquidatedNames,
                  buildingRefundTotal: plan.buildingRefundTotal,
                  refundAppliedToDebt: plan.refundAppliedToDebt,
                  refundPaidToBorrower: plan.refundPaidToBorrower,
                  updatedAt: serverTimestamp(),
                };
                if (!plan.settledByBuildingRefund) {
                  loanUpdatePayload.defaultedAt = serverTimestamp();
                }
                tx.update(lRef, loanUpdatePayload);

                const defaultNtfId = createSafeId('ntf');
                const bldgNote =
                  plan.buildingRefundTotal > 0
                    ? ` Buildings sold 50%: ${formatMoneySimple(curr, plan.buildingRefundTotal)}.`
                    : '';
                const seizedText = plan.settledByBuildingRefund
                  ? 'Debt cleared by building refund; deeds kept.'
                  : seizedNames.length > 0
                    ? `${isBankLoan ? 'To Bank' : `To ${lenderDisplayName}`}: ${seizedNames.join(', ')}.`
                    : 'No deeds available.';
                tx.set(
                  doc(db, 'rooms', code, 'notifications', defaultNtfId),
                  buildNotificationDoc({
                    id: defaultNtfId,
                    category: 'loan',
                    title: plan.settledByBuildingRefund
                      ? 'Loan Settled via Building Sale'
                      : isBankLoan
                        ? 'Bank Loan Defaulted'
                        : 'Player Loan Defaulted',
                    message: `${targetData.name}'s ${isBankLoan ? 'Bank' : lenderDisplayName} loan due.${bldgNote} ${seizedText}`.slice(0, 200),
                    amount: remainingDue,
                    highlight: true,
                    createdBy: uid,
                  })
                );
              } else {
                tx.update(lRef, {
                  roundsRemaining: nextRounds,
                  updatedAt: serverTimestamp(),
                });
                if (nextRounds === 1) {
                  const warnNtfId = createSafeId('ntf');
                  tx.set(
                    doc(db, 'rooms', code, 'notifications', warnNtfId),
                    buildNotificationDoc({
                      id: warnNtfId,
                      category: 'loan',
                      title: isBankLoan ? 'Bank Loan Due Next Round' : 'Player Loan Due Next Round',
                      message: `${targetData.name} has 1 round left to repay ${formatMoneySimple(curr, remainingDue)} to ${lenderDisplayName}.`.slice(0, 200),
                      amount: remainingDue,
                      highlight: true,
                      createdBy: uid,
                    })
                  );
                }
              }
            }

            // Flush updated lender player balances
            for (const lenderState of lenderStates.values()) {
              if (lenderState.changed) {
                tx.update(lenderState.ref, {
                  balance: lenderState.balance,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }

          // In non-board modes (Dice-only / Banking-only), Banker Pass GO also counts down mortgaged deed timers
          const effectiveMortgageDefaultRounds = getMortgageDefaultRounds(settings);
          if (
            !roomData.boardEnabled &&
            effectiveMortgageDefaultRounds > 0 &&
            spaceSnaps.length > 0
          ) {
            for (let i = 0; i < spaceSnaps.length; i += 1) {
              const sSnap = spaceSnaps[i];
              if (!sSnap.exists()) continue;
              const sData = sSnap.data();
              const spaceIdx = Number(sData.index ?? passGoSpaceRefs[i].index);
              if (
                sData.ownerId !== params.toPlayerId ||
                sData.ownershipStatus !== 'mortgaged' ||
                seizedSpaceIndexes.has(spaceIdx)
              ) {
                continue;
              }
              const hasTimer =
                typeof sData.mortgageRoundsRemaining === 'number' &&
                Number.isFinite(sData.mortgageRoundsRemaining);
              const rawCurrent = hasTimer
                ? Math.max(0, Math.round(sData.mortgageRoundsRemaining))
                : effectiveMortgageDefaultRounds;
              const clampedCurrent = Math.min(rawCurrent, effectiveMortgageDefaultRounds);
              const nextRemaining = clampedCurrent - 1;
              const hasBuildings = Boolean(sData.hasHotel) || Number(sData.houses ?? 0) > 0;
              const propName = String(sData.name || 'Property');
              const ownerLabel = String(sData.ownerName || targetData.name || 'Player');

              if (nextRemaining <= 0 && !hasBuildings) {
                pendingSpaceUpdates.set(spaceIdx, {
                  ownerId: deleteField(),
                  ownerName: deleteField(),
                  ownershipStatus: 'unowned',
                  houses: 0,
                  hasHotel: false,
                  mortgageRoundsRemaining: deleteField(),
                  mortgagedAtRound: deleteField(),
                  updatedAt: serverTimestamp(),
                });
                const defNtfId = createSafeId('ntf');
                tx.set(
                  doc(db, 'rooms', code, 'notifications', defNtfId),
                  buildNotificationDoc({
                    id: defNtfId,
                    category: 'room',
                    title: 'Mortgage Defaulted',
                    message: `${ownerLabel}'s mortgage on ${propName} defaulted. It now belongs to the Bank.`.slice(
                      0,
                      200
                    ),
                    highlight: true,
                    createdBy: uid,
                  })
                );
              } else if (nextRemaining >= 1) {
                const timerUpdate: Record<string, unknown> = {
                  mortgageRoundsRemaining: nextRemaining,
                  updatedAt: serverTimestamp(),
                };
                if (typeof sData.mortgagedAtRound !== 'number') {
                  timerUpdate.mortgagedAtRound = 0;
                }
                pendingSpaceUpdates.set(spaceIdx, timerUpdate);
              }
            }
          }

          // Flush deduplicated boardSpace updates (loan defaults + mortgage countdowns/foreclosures)
          for (const [spaceIdx, payload] of pendingSpaceUpdates.entries()) {
            const sRef = spaceRefByIndex.get(spaceIdx);
            if (sRef) tx.update(sRef, payload);
          }

          const prevGdp = calculateTableGdp(prevPlayers, prevTxs, settings);
          const syntheticPassGoTx: Transaction = {
            id: txId,
            type: 'pass_go',
            fromId: 'BANK',
            fromName: 'Bank',
            toId: String(targetData.id),
            toName: String(targetData.name),
            amount,
            note,
            createdAt: Date.now(),
          };
          const nextGdp = calculateTableGdp(
            prevPlayers,
            [syntheticPassGoTx, ...prevTxs],
            settings
          );
          const gdpAlert = evaluateGdpNewsAlert(prevGdp, nextGdp, curr);
          if (gdpAlert) {
            const gdpNtfId = createSafeId('ntf');
            const gdpNtfRef = doc(db, 'rooms', code, 'notifications', gdpNtfId);
            tx.set(
              gdpNtfRef,
              buildNotificationDoc({
                id: gdpNtfId,
                category: gdpAlert.kind === 'high' ? 'bank_payout' : 'room',
                title: gdpAlert.title,
                message: gdpAlert.message,
                amount: gdpAlert.amount,
                highlight: gdpAlert.kind === 'high',
                createdBy: uid,
              })
            );
          }
        }

        if (bankBalanceChanged) {
          tx.update(roomRef, {
            bankBalance: runningBankBalance,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(targetRef, {
          balance: runningBorrowerBalance,
          updatedAt: serverTimestamp(),
        });
      });
    }, 'bankPay');
  }

  public async bankPassGo(toPlayerId: string): Promise<boolean> {
    const passGo = store.getState().room.settings?.passGoAmount ?? 2000;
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
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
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
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const txId = createSafeId('tx');
      const txRef = doc(db, 'rooms', code, 'transactions', txId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const [roomSnap, senderSnap, auctionSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(senderRef),
          tx.get(auctionStateRef),
        ]);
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
        this.assertAvailableCashAfterCommittedBid(
          auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
          uid,
          senderBal,
          amount,
          curr
        );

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

  public async declareSelfBankruptcy(explicitAmountOwed = 0): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const state = store.getState();
      const player = state.room.players.find((p) => p.id === uid);
      if (!player) {
        throw new GameRuleError('Your player seat was not found.');
      }
      const eligibility = calculateBankruptcyEligibility({
        player,
        rentRequests: state.transactions.rentRequests,
        spaceOverrides: state.board.spaceOverrides,
        agreements: state.agreements.items,
        boardState: state.board.gameState,
        explicitAmountOwed,
      });
      if (!eligibility.isEligible) {
        throw new GameRuleError(eligibility.reason);
      }

      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);
      const currency = state.room.settings?.currencySymbol || '$';

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(playerRef);
        if (!snap.exists()) {
          throw new GameRuleError('Your player seat was not found.');
        }
        const liveData = snap.data();
        if (Boolean(liveData.isBankrupt)) {
          throw new GameRuleError('You have already declared bankruptcy.');
        }
        const liveCash = Math.max(0, Math.round(Number(liveData.balance ?? 0)));
        if (eligibility.totalAmountOwed <= liveCash) {
          throw new GameRuleError('Your current cash now covers all active obligations.');
        }
        const liveMaxLiquidatable =
          liveCash +
          eligibility.unmortgagedPropertyMortgageValue +
          eligibility.buildingLiquidationRefund +
          eligibility.activeAgreedCashAssets;
        if (liveMaxLiquidatable >= eligibility.totalAmountOwed) {
          throw new GameRuleError(
            'Your maximum liquidatable wealth can cover your obligations.'
          );
        }

        tx.update(playerRef, {
          isBankrupt: true,
          updatedAt: serverTimestamp(),
        });
        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Player Declared Bankrupt',
            message: `${String(liveData.name || player.name)} formally declared bankruptcy facing ${formatMoneySimple(currency, eligibility.totalAmountOwed)} owed against ${formatMoneySimple(currency, liveMaxLiquidatable)} max liquidatable assets.`.slice(0, 200),
            amount: Math.min(100000000, Math.max(0, Math.round(eligibility.totalAmountOwed))),
            highlight: true,
            createdBy: uid,
          })
        );
      });
    }, 'declareSelfBankruptcy');
  }

  public async managePlayer(params: {
    targetPlayerId: string;
    action:
      | 'remove_player'
      | 'set_balance'
      | 'send_to_jail'
      | 'release_from_jail'
      | 'set_jail_attempts'
      | 'grant_jail_free_card';
    amount?: number;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const targetRef = doc(db, 'rooms', code, 'players', params.targetPlayerId);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);
      const needsBoard =
        params.action === 'remove_player' ||
        params.action === 'send_to_jail' ||
        params.action === 'release_from_jail' ||
        params.action === 'set_jail_attempts' ||
        params.action === 'grant_jail_free_card';

      await runTransaction(db, async (tx) => {
        const [roomSnap, targetSnap, boardSnap, auctionSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(targetRef),
          needsBoard ? tx.get(boardStateRef) : Promise.resolve(null),
          params.action === 'remove_player' ? tx.get(auctionStateRef) : Promise.resolve(null),
        ]);
        if (!roomSnap.exists() || !targetSnap.exists()) {
          throw new GameRuleError('Player or room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can manage players.');
        }
        const targetData = targetSnap.data();
        const members: string[] = Array.isArray(roomData.memberUids) ? roomData.memberUids : [];

        if (params.action === 'remove_player') {
          if (
            targetData.id === uid ||
            targetData.isBanker ||
            (roomData.ownerUid && targetData.id === roomData.ownerUid)
          ) {
            throw new GameRuleError('The room creator remains the Banker until the room is deleted.');
          }
          const nextMembers = members.filter((m) => m !== targetData.id);
          tx.delete(targetRef);
          tx.update(roomRef, {
            memberUids: nextMembers,
            updatedAt: serverTimestamp(),
          });
          if (boardSnap && boardSnap.exists()) {
            const bs = boardSnap.data();
            const existingOrder: string[] = Array.isArray(bs.turnOrder)
              ? bs.turnOrder.map((v: unknown) => String(v))
              : [];
            const filteredOrder = existingOrder.filter((id) => id !== targetData.id);
            const fallbackOrder = filteredOrder.length > 0 ? filteredOrder : (nextMembers.length > 0 ? nextMembers : [uid]);
            const wasActiveTurn = String(bs.currentTurnPlayerId || '') === targetData.id;
            if (wasActiveTurn || filteredOrder.length !== existingOrder.length) {
              const removedIdx = existingOrder.indexOf(targetData.id);
              const nextTurnId = wasActiveTurn
                ? fallbackOrder[Math.max(0, removedIdx) % fallbackOrder.length]
                : String(bs.currentTurnPlayerId || fallbackOrder[0]);
              const aucData = auctionSnap && auctionSnap.exists() ? auctionSnap.data() : null;
              const aucIsActive = aucData?.status === 'active';
              const keepActiveAuction =
                aucIsActive &&
                typeof aucData?.highestBidderId === 'string' &&
                Boolean(aucData.highestBidderId) &&
                aucData.highestBidderId !== targetData.id;
              if (aucIsActive && !keepActiveAuction && (wasActiveTurn || aucData?.highestBidderId === targetData.id)) {
                tx.update(auctionStateRef, {
                  status: 'cancelled',
                  updatedAt: serverTimestamp(),
                });
              }
              tx.update(boardStateRef, {
                turnOrder: fallbackOrder,
                currentTurnPlayerId: nextTurnId,
                ...(wasActiveTurn
                  ? keepActiveAuction
                    ? {
                        turnSeq: Number(bs.turnSeq ?? 1) + 1,
                        activeCard: deleteField(),
                      }
                    : {
                        turnPhase: 'awaiting_roll',
                        turnSeq: Number(bs.turnSeq ?? 1) + 1,
                        activeCard: deleteField(),
                        activeAuction: deleteField(),
                      }
                  : {}),
                updatedAt: serverTimestamp(),
              });
            }
          } else if (
            auctionSnap &&
            auctionSnap.exists() &&
            auctionSnap.data().status === 'active' &&
            auctionSnap.data().highestBidderId === targetData.id
          ) {
            tx.update(auctionStateRef, {
              status: 'cancelled',
              updatedAt: serverTimestamp(),
            });
          }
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
          return;
        }

        if (params.action === 'send_to_jail') {
          tx.update(targetRef, {
            boardPosition: 10,
            inJail: true,
            jailAttempts: 0,
            updatedAt: serverTimestamp(),
          });
          if (boardSnap && boardSnap.exists()) {
            const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
              ? boardSnap.data().activityLog
              : [];
            const entry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: 'Banker',
              summary: `${targetData.name} was sent directly to Jail by the Banker.`.slice(0, 160),
              kind: 'move',
              spaceIndex: 10,
              createdAt: Date.now(),
            };
            tx.update(boardStateRef, {
              activityLog: [entry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
          }
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Sent to Jail',
              message: `${targetData.name} was sent directly to Jail by the Banker.`,
              highlight: true,
              createdBy: uid,
            })
          );
          return;
        }

        if (params.action === 'set_jail_attempts') {
          if (!targetData.inJail) {
            throw new GameRuleError(`${targetData.name} is not currently in Jail.`);
          }
          const nextAttempts = clampJailAttempts(params.amount);
          const settings = roomData.settings as RoomSettings;
          const curr = settings.currencySymbol || '$';
          const fine = getJailBailFine(settings);
          tx.update(targetRef, {
            jailAttempts: nextAttempts,
            updatedAt: serverTimestamp(),
          });
          if (boardSnap && boardSnap.exists()) {
            const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
              ? boardSnap.data().activityLog
              : [];
            const entry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: 'Banker',
              summary: `${targetData.name} jail dice attempt marked ${nextAttempts}/3 by the Banker.`.slice(0, 160),
              kind: 'roll',
              spaceIndex: 10,
              createdAt: Date.now(),
            };
            tx.update(boardStateRef, {
              activityLog: [entry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
          }
          if (nextAttempts >= 3) {
            tx.set(
              ntfRef,
              buildNotificationDoc({
                id: ntfId,
                category: 'room',
                title: 'Jail Bail Required',
                message: `${targetData.name} used all 3 dice attempts and must pay ${formatMoneySimple(curr, fine)} bail to be released.`.slice(0, 200),
                amount: fine,
                highlight: true,
                createdBy: uid,
              })
            );
          } else {
            tx.set(
              ntfRef,
              buildNotificationDoc({
                id: ntfId,
                category: 'room',
                title: 'Jail Dice Attempt Marked',
                message: `Banker marked ${targetData.name}'s Jail dice attempts at ${nextAttempts}/3.`,
                highlight: false,
                createdBy: uid,
              })
            );
          }
          return;
        }

        if (params.action === 'release_from_jail') {
          tx.update(targetRef, {
            inJail: false,
            jailAttempts: 0,
            updatedAt: serverTimestamp(),
          });
          if (boardSnap && boardSnap.exists()) {
            const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
              ? boardSnap.data().activityLog
              : [];
            const entry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: 'Banker',
              summary: `${targetData.name} was released from Jail by the Banker (fine waived).`.slice(0, 160),
              kind: 'move',
              spaceIndex: 10,
              createdAt: Date.now(),
            };
            tx.update(boardStateRef, {
              activityLog: [entry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
          }
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Released from Jail',
              message: `${targetData.name} was released from Jail by the Banker (fine waived).`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        if (params.action === 'grant_jail_free_card') {
          const curCards = Math.max(
            0,
            Math.round(Number(targetData.jailFreeCards ?? 0))
          );
          if (curCards >= 16) {
            throw new GameRuleError(`${targetData.name} already holds the maximum escape cards.`);
          }
          tx.update(targetRef, {
            jailFreeCards: curCards + 1,
            updatedAt: serverTimestamp(),
          });
          if (boardSnap && boardSnap.exists()) {
            const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
              ? boardSnap.data().activityLog
              : [];
            const entry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: 'Banker',
              summary: `${targetData.name} received a Get Out of Jail Free card from the Banker.`.slice(0, 160),
              kind: 'card',
              createdAt: Date.now(),
            };
            tx.update(boardStateRef, {
              activityLog: [entry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
          }
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Get Out of Jail Free',
              message: `${targetData.name} received a Get Out of Jail Free card from the Banker.`,
              highlight: true,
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
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can update room settings.');
        }

        const prev = roomData.settings as RoomSettings;
        const resolvedCurrencyCode = (updates.currencyCode?.trim() || prev.currencyCode?.trim() || '')
          .toUpperCase()
          .slice(0, 8);
        const resolvedThemeName = (updates.themeName?.trim() || prev.themeName?.trim() || '').slice(
          0,
          48
        );
        const resolvedBoardName = (updates.boardName?.trim() || prev.boardName?.trim() || '').slice(
          0,
          32
        );
        const resolvedEdition = (updates.edition?.trim() || prev.edition?.trim() || '').slice(
          0,
          36
        );
        const resolvedNewspaperName = (
          updates.newspaperName?.trim() ||
          prev.newspaperName?.trim() ||
          ''
        ).slice(0, 48);
        const resolvedChanceDeckName = (
          updates.chanceDeckName !== undefined
            ? updates.chanceDeckName.trim()
            : prev.chanceDeckName?.trim() || ''
        ).slice(0, 40);
        const resolvedChestDeckName = (
          updates.communityChestDeckName !== undefined
            ? updates.communityChestDeckName.trim()
            : prev.communityChestDeckName?.trim() || ''
        ).slice(0, 40);
        const resolvedDevUnitS = (
          updates.developmentUnitSingular !== undefined
            ? updates.developmentUnitSingular.trim()
            : prev.developmentUnitSingular?.trim() || ''
        ).slice(0, 24);
        const resolvedDevUnitP = (
          updates.developmentUnitPlural !== undefined
            ? updates.developmentUnitPlural.trim()
            : prev.developmentUnitPlural?.trim() || ''
        ).slice(0, 24);
        const resolvedDevMajorS = (
          updates.developmentMajorSingular !== undefined
            ? updates.developmentMajorSingular.trim()
            : prev.developmentMajorSingular?.trim() || ''
        ).slice(0, 24);
        const resolvedDevMajorP = (
          updates.developmentMajorPlural !== undefined
            ? updates.developmentMajorPlural.trim()
            : prev.developmentMajorPlural?.trim() || ''
        ).slice(0, 24);
        const rawAccent = (updates.boardAccentColor ?? prev.boardAccentColor ?? '').trim();
        const resolvedAccentColor = /^#[0-9A-Fa-f]{6}$/.test(rawAccent)
          ? rawAccent.toUpperCase()
          : '';
        const rawSurface = (updates.boardSurfaceColor ?? prev.boardSurfaceColor ?? '').trim();
        const resolvedSurfaceColor = /^#[0-9A-Fa-f]{6}$/.test(rawSurface)
          ? rawSurface.toUpperCase()
          : '';
        const nextSettings: RoomSettings = {
          name: (updates.name?.trim() || prev.name || DEFAULT_THEME_NAME).slice(0, 40),
          currencySymbol: (updates.currencySymbol?.trim() || prev.currencySymbol || '$').slice(0, 4),
          ...(resolvedCurrencyCode ? { currencyCode: resolvedCurrencyCode } : {}),
          ...(resolvedThemeName ? { themeName: resolvedThemeName } : {}),
          ...(resolvedBoardName ? { boardName: resolvedBoardName } : {}),
          ...(resolvedEdition ? { edition: resolvedEdition } : {}),
          ...(resolvedNewspaperName ? { newspaperName: resolvedNewspaperName } : {}),
          ...(resolvedChanceDeckName ? { chanceDeckName: resolvedChanceDeckName } : {}),
          ...(resolvedChestDeckName ? { communityChestDeckName: resolvedChestDeckName } : {}),
          ...(resolvedDevUnitS ? { developmentUnitSingular: resolvedDevUnitS } : {}),
          ...(resolvedDevUnitP ? { developmentUnitPlural: resolvedDevUnitP } : {}),
          ...(resolvedDevMajorS ? { developmentMajorSingular: resolvedDevMajorS } : {}),
          ...(resolvedDevMajorP ? { developmentMajorPlural: resolvedDevMajorP } : {}),
          ...(resolvedAccentColor ? { boardAccentColor: resolvedAccentColor } : {}),
          ...(resolvedSurfaceColor ? { boardSurfaceColor: resolvedSurfaceColor } : {}),
          startingCash:
            updates.startingCash !== undefined
              ? Math.max(0, Math.min(1000000, Math.round(updates.startingCash)))
              : prev.startingCash,
          passGoAmount:
            updates.passGoAmount !== undefined
              ? Math.max(0, Math.min(100000, Math.round(updates.passGoAmount)))
              : prev.passGoAmount,
          jailBailFine:
            updates.jailBailFine !== undefined
              ? Math.max(0, Math.min(100000, Math.round(updates.jailBailFine)))
              : getJailBailFine(prev),
          mortgageDefaultRounds:
            updates.mortgageDefaultRounds !== undefined
              ? Math.max(0, Math.min(50, Math.round(updates.mortgageDefaultRounds)))
              : getMortgageDefaultRounds(prev),
          unlimitedBank:
            updates.unlimitedBank !== undefined ? Boolean(updates.unlimitedBank) : prev.unlimitedBank,
        };

        let nextBankBalance = Number(roomData.bankBalance ?? 0);
        if (!nextSettings.unlimitedBank && updates.bankBalance !== undefined) {
          nextBankBalance = Math.max(0, Math.min(100000000, Math.round(updates.bankBalance)));
        } else if (!nextSettings.unlimitedBank && prev.unlimitedBank && nextBankBalance === 0) {
          nextBankBalance = 205800;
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

  public async setLoansEnabled(enabled: boolean): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) throw new GameRuleError('Room not found.');
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can enable or disable loans.');
        }

        tx.update(roomRef, {
          loansEnabled: enabled,
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: enabled ? 'Loans Enabled' : 'Loans Hidden',
            message: enabled
              ? 'Banker enabled the Loans section for everyone in this room.'
              : 'Banker disabled and hid the Loans section for this room.',
            highlight: enabled,
            createdBy: uid,
          })
        );
      });
    }, 'setLoansEnabled');
  }

  public async setAgreementsEnabled(enabled: boolean): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) throw new GameRuleError('Room not found.');
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can enable or disable trades.');
        }

        tx.update(roomRef, {
          agreementsEnabled: enabled,
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: enabled ? 'Trades Enabled' : 'Trades Hidden',
            message: enabled
              ? 'Banker enabled the Trades section for everyone in this room.'
              : 'Banker disabled and hid the Trades section for this room.',
            highlight: enabled,
            createdBy: uid,
          })
        );
      });
    }, 'setAgreementsEnabled');
  }

  public async createLoan(params: {
    lenderId: string;
    principal: number;
    interestPercent?: number;
    termRounds?: number;
    collateralSpaceIndexes?: number[];
    customTerms?: string;
    note?: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const principal = Math.round(params.principal);
      if (!Number.isFinite(principal) || principal <= 0) {
        throw new GameRuleError('Loan amount must be greater than zero.');
      }
      if (params.lenderId === uid) {
        throw new GameRuleError('You must apply to the Bank or another player.');
      }

      const isBankLoan = params.lenderId === 'BANK';
      const cleanCustomTerms = (params.customTerms || '').trim().slice(0, MAX_PLAYER_LOAN_RULES_LENGTH);

      const roomRef = doc(db, 'rooms', code);
      const borrowerRef = doc(db, 'rooms', code, 'players', uid);
      const lenderRef = !isBankLoan ? doc(db, 'rooms', code, 'players', params.lenderId) : null;
      const loanId = createSafeId('loan');
      const loanRef = doc(db, 'rooms', code, 'loans', loanId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      // Pre-fetch borrower's owned boardSpaces and ALL active/pending loans for mandatory collateral validation
      const spaceRefs: Array<{ index: number; ref: ReturnType<typeof doc> }> = [];
      const existingLoanRefs: Array<ReturnType<typeof doc>> = [];
      const [spacesSnap, loansSnap] = await Promise.all([
        getDocs(query(collection(db, 'rooms', code, 'boardSpaces'), limit(40))),
        getDocs(query(collection(db, 'rooms', code, 'loans'), limit(100))),
      ]);
      for (const s of spacesSnap.docs) {
        const sd = s.data();
        if (sd.ownerId === uid && typeof sd.index === 'number') {
          spaceRefs.push({ index: sd.index, ref: s.ref });
        }
      }
      for (const l of loansSnap.docs) {
        const ld = l.data();
        if (ld.status === 'active' || ld.status === 'pending') {
          existingLoanRefs.push(l.ref);
        }
      }

      await runTransaction(db, async (tx) => {
        const [roomSnap, borrowerSnap, lenderSnap, spaceSnaps, existingLoanSnaps] =
          await Promise.all([
            tx.get(roomRef),
            tx.get(borrowerRef),
            lenderRef ? tx.get(lenderRef) : Promise.resolve(null),
            Promise.all(spaceRefs.map((entry) => tx.get(entry.ref))),
            Promise.all(existingLoanRefs.map((r) => tx.get(r))),
          ]);

        if (!roomSnap.exists() || !borrowerSnap.exists()) {
          throw new GameRuleError('Borrower or room not found.');
        }
        const roomData = roomSnap.data();
        if (!roomData.loansEnabled) {
          throw new GameRuleError('Loans are currently disabled by the Banker.');
        }
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const borrowerData = borrowerSnap.data();

        let lenderName = 'Bank';
        if (lenderRef) {
          if (!lenderSnap || !lenderSnap.exists()) {
            throw new GameRuleError('Selected lending player not found.');
          }
          lenderName = String(lenderSnap.data().name);
        }

        const txSpaceOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
        spaceSnaps.forEach((snap, i) => {
          if (!snap.exists()) return;
          const sd = snap.data();
          txSpaceOverrides[Number(sd.index ?? spaceRefs[i].index)] =
            sd as Partial<BoardSpaceOverride>;
        });
        const txLoans: Loan[] = existingLoanSnaps
          .filter((s) => s.exists())
          .map((s) => {
            const d = s.data();
            return {
              id: String(d.id || s.id),
              lenderId: String(d.lenderId || ''),
              lenderName: String(d.lenderName || ''),
              borrowerId: String(d.borrowerId || ''),
              borrowerName: String(d.borrowerName || ''),
              principal: Number(d.principal ?? 0),
              interestPercent: Number(d.interestPercent ?? 0),
              totalDue: Number(d.totalDue ?? 0),
              amountRepaid: Number(d.amountRepaid ?? 0),
              status: d.status as Loan['status'],
              note: String(d.note || ''),
              collateralSpaceIndexes: Array.isArray(d.collateralSpaceIndexes)
                ? d.collateralSpaceIndexes.filter((n: unknown): n is number => typeof n === 'number')
                : undefined,
              createdAt: 0,
              updatedAt: 0,
            };
          });

        const profile = calculatePlayerCreditProfile({
          playerId: uid,
          playerBalance: Number(borrowerData.balance ?? 0),
          spaceOverrides: txSpaceOverrides,
          loans: txLoans,
        });

        const uniqueCollateral = Array.from(
          new Set(
            (params.collateralSpaceIndexes || []).filter(
              (n) => Number.isInteger(n) && n >= 0 && n < 40
            )
          )
        );
        if (isBankLoan && uniqueCollateral.length < 1) {
          throw new GameRuleError(
            'Select at least 1 unpledged property deed as collateral to apply for a Bank loan.'
          );
        }
        const collateralNames: string[] = [];
        let collateralValue = 0;
        for (const idx of uniqueCollateral) {
          const owned = profile.ownedDeeds.find((d) => d.spaceIndex === idx);
          if (!owned) {
            throw new GameRuleError('Selected collateral must be a property you currently own.');
          }
          if (owned.isPledgedOnActiveLoan) {
            throw new GameRuleError(
              `${owned.propertyName} is already pledged to another active or pending loan.`
            );
          }
          collateralNames.push(owned.propertyName);
          collateralValue += owned.totalValue;
        }

        const roomDefaultRounds = getMortgageDefaultRounds(settings);
        const maxConfiguredRounds = roomDefaultRounds > 0 ? roomDefaultRounds : MAX_LOAN_TERM_ROUNDS;
        const hasTermRounds =
          roomDefaultRounds > 0 &&
          (isBankLoan ||
            (params.termRounds !== undefined &&
              params.termRounds !== null &&
              Number.isFinite(Number(params.termRounds))));
        const safeRounds = hasTermRounds
          ? Math.max(
              MIN_LOAN_TERM_ROUNDS,
              Math.min(
                maxConfiguredRounds,
                Math.round(params.termRounds ?? roomDefaultRounds)
              )
            )
          : undefined;

        const baseLoanDoc: Record<string, unknown> = {
          id: loanId,
          lenderId: params.lenderId,
          lenderName,
          borrowerId: borrowerData.id,
          borrowerName: String(borrowerData.name),
          principal,
          amountRepaid: 0,
          status: 'pending',
          note: (params.note || '').trim().slice(0, 120),
          ...(safeRounds !== undefined
            ? { termRounds: safeRounds, roundsRemaining: safeRounds }
            : {}),
          ...(uniqueCollateral.length > 0
            ? { collateralSpaceIndexes: uniqueCollateral, collateralNames }
            : {}),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (isBankLoan) {
          if (profile.availableCredit <= 0) {
            throw new GameRuleError(
              'No Bank credit available based on your current wealth, properties, and active debt.'
            );
          }
          if (principal > profile.availableCredit) {
            throw new GameRuleError(
              `Requested amount exceeds your maximum available Bank credit (${formatMoneySimple(curr, profile.availableCredit)}).`
            );
          }

          const quote = calculateDynamicBankLoanQuote({
            principal,
            termRounds: safeRounds ?? DEFAULT_LOAN_TERM_ROUNDS,
            grossLimit: profile.grossLimit,
            existingBankDebt: profile.existingActiveBankDebt + profile.pendingBankPrincipal,
            collateralValue,
          });

          baseLoanDoc.interestPercent = quote.interestPercent;
          baseLoanDoc.totalDue = quote.totalDue;
          baseLoanDoc.isDynamicBankLoan = true;
          baseLoanDoc.riskTier = quote.riskTier;

          tx.set(loanRef, baseLoanDoc);
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'loan',
              title: 'Bank Loan Application',
              message: `${borrowerData.name} applied for ${formatMoneySimple(curr, principal)} (${quote.interestPercent}%, ${safeRounds !== undefined ? `${quote.termRounds} ${quote.termRounds === 1 ? 'round' : 'rounds'}, ` : ''}${uniqueCollateral.length} pledged).`.slice(0, 200),
              amount: principal,
              highlight: true,
              createdBy: uid,
            })
          );
        } else {
          const interest = Math.max(0, Math.min(200, Math.round(params.interestPercent ?? 0)));
          const totalDue = Math.round(principal * (1 + interest / 100));

          baseLoanDoc.interestPercent = interest;
          baseLoanDoc.totalDue = totalDue;
          if (cleanCustomTerms) {
            baseLoanDoc.customTerms = cleanCustomTerms;
          }
          baseLoanDoc.termsAcceptedByLender = false;

          tx.set(loanRef, baseLoanDoc);
          const detailParts: string[] = [];
          if (interest > 0) detailParts.push(`${interest}%`);
          if (safeRounds !== undefined) detailParts.push(`${safeRounds} rds`);
          if (uniqueCollateral.length > 0) detailParts.push(`${uniqueCollateral.length} pledged`);
          const detailSuffix = detailParts.length > 0 ? ` (${detailParts.join(', ')})` : '';
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'loan',
              title: 'Player Loan Request',
              message: `${borrowerData.name} requested ${formatMoneySimple(curr, principal)} from ${lenderName}${detailSuffix}.`.slice(0, 200),
              amount: principal,
              highlight: true,
              createdBy: uid,
            })
          );
        }
      });
    }, 'createLoan');
  }

  public async respondLoan(params: {
    loanId: string;
    decision: 'approve' | 'decline';
    acceptedTerms?: boolean;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const loanRef = doc(db, 'rooms', code, 'loans', params.loanId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      // Pre-fetch loan metadata to prepare any Bank underwriting reads before transaction
      const preLoanSnap = await getDoc(loanRef);
      if (!preLoanSnap.exists()) {
        throw new GameRuleError('Loan application not found.');
      }
      const preLoan = preLoanSnap.data();
      const isApproveDecision = params.decision === 'approve';
      const bankSpaceRefs: Array<{ index: number; ref: ReturnType<typeof doc> }> = [];
      const bankLoanRefs: Array<ReturnType<typeof doc>> = [];
      if (isApproveDecision) {
        const [spacesSnap, loansSnap] = await Promise.all([
          getDocs(query(collection(db, 'rooms', code, 'boardSpaces'), limit(40))),
          getDocs(query(collection(db, 'rooms', code, 'loans'), limit(100))),
        ]);
        for (const s of spacesSnap.docs) {
          const sd = s.data();
          if (sd.ownerId === String(preLoan.borrowerId) && typeof sd.index === 'number') {
            bankSpaceRefs.push({ index: sd.index, ref: s.ref });
          }
        }
        for (const l of loansSnap.docs) {
          if (l.id === params.loanId) continue;
          const ld = l.data();
          if (ld.status === 'active' || ld.status === 'pending') {
            bankLoanRefs.push(l.ref);
          }
        }
      }

      await runTransaction(db, async (tx) => {
        const [roomSnap, loanSnap, spaceSnaps, otherLoanSnaps] = await Promise.all([
          tx.get(roomRef),
          tx.get(loanRef),
          Promise.all(bankSpaceRefs.map((e) => tx.get(e.ref))),
          Promise.all(bankLoanRefs.map((r) => tx.get(r))),
        ]);
        if (!roomSnap.exists() || !loanSnap.exists()) {
          throw new GameRuleError('Loan or room not found.');
        }
        const roomData = roomSnap.data();
        const loanData = loanSnap.data();
        if (loanData.status !== 'pending') {
          throw new GameRuleError('Loan is no longer pending.');
        }

        const isRoomBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        const canApprove =
          loanData.lenderId === 'BANK' ? isRoomBanker : loanData.lenderId === uid;
        const canDecline =
          (loanData.lenderId === 'BANK' ? isRoomBanker : loanData.lenderId === uid) ||
          loanData.borrowerId === uid;

        if (params.decision === 'approve' && !canApprove) {
          throw new GameRuleError(
            loanData.lenderId === 'BANK'
              ? 'Only the Banker can approve Bank loan applications.'
              : 'Only the selected lending player can approve this loan request.'
          );
        }
        if (params.decision === 'decline' && !canDecline) {
          throw new GameRuleError('Not authorized to decline or cancel this loan.');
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
              title: loanData.borrowerId === uid ? 'Loan Cancelled' : 'Loan Declined',
              message: `Loan application of ${formatMoneySimple(curr, Number(loanData.principal))} for ${loanData.borrowerName} was ${loanData.borrowerId === uid ? 'cancelled' : 'declined'}.`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        // Approve flow — only require terms checkbox if borrower actually attached custom rules
        const hasCustomTerms =
          typeof loanData.customTerms === 'string' && loanData.customTerms.trim().length > 0;
        if (loanData.lenderId !== 'BANK' && hasCustomTerms && params.acceptedTerms !== true) {
          throw new GameRuleError(
            'You must agree to the loan rules & terms before approving.'
          );
        }

        const borrowerRef = doc(db, 'rooms', code, 'players', String(loanData.borrowerId));
        const lenderRef =
          loanData.lenderId !== 'BANK'
            ? doc(db, 'rooms', code, 'players', String(loanData.lenderId))
            : null;
        const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
        const [borrowerSnap, lenderSnap, auctionSnap] = await Promise.all([
          tx.get(borrowerRef),
          lenderRef ? tx.get(lenderRef) : Promise.resolve(null),
          tx.get(auctionStateRef),
        ]);
        if (!borrowerSnap.exists()) throw new GameRuleError('Borrower not found.');
        const borrowerData = borrowerSnap.data();
        const principal = Number(loanData.principal);

        // Re-verify borrower wealth & pledged collateral atomically upon approval (Bank or Player)
        const txSpaceOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
        spaceSnaps.forEach((snap, i) => {
          if (!snap.exists()) return;
          const sd = snap.data();
          txSpaceOverrides[Number(sd.index ?? bankSpaceRefs[i].index)] =
            sd as Partial<BoardSpaceOverride>;
        });
        const txOtherLoans: Loan[] = otherLoanSnaps
          .filter((s) => s.exists())
          .map((s) => {
            const d = s.data();
            return {
              id: String(d.id || s.id),
              lenderId: String(d.lenderId || ''),
              lenderName: String(d.lenderName || ''),
              borrowerId: String(d.borrowerId || ''),
              borrowerName: String(d.borrowerName || ''),
              principal: Number(d.principal ?? 0),
              interestPercent: Number(d.interestPercent ?? 0),
              totalDue: Number(d.totalDue ?? 0),
              amountRepaid: Number(d.amountRepaid ?? 0),
              status: d.status as Loan['status'],
              note: String(d.note || ''),
              collateralSpaceIndexes: Array.isArray(d.collateralSpaceIndexes)
                ? d.collateralSpaceIndexes.filter((n: unknown): n is number => typeof n === 'number')
                : undefined,
              createdAt: 0,
              updatedAt: 0,
            };
          });

        const profile = calculatePlayerCreditProfile({
          playerId: String(loanData.borrowerId),
          playerBalance: Number(borrowerData.balance ?? 0),
          spaceOverrides: txSpaceOverrides,
          loans: txOtherLoans,
          excludeLoanId: params.loanId,
        });

        const colIndexes = Array.isArray(loanData.collateralSpaceIndexes)
          ? loanData.collateralSpaceIndexes.filter((n: unknown): n is number => typeof n === 'number')
          : [];
        let collateralValue = 0;
        for (const idx of colIndexes) {
          const owned = profile.ownedDeeds.find((d) => d.spaceIndex === idx);
          if (!owned) {
            throw new GameRuleError(
              'Borrower no longer owns one or more pledged collateral deeds.'
            );
          }
          if (owned.isPledgedOnActiveLoan) {
            throw new GameRuleError(
              `${owned.propertyName} is already pledged to another active or pending loan.`
            );
          }
          collateralValue += owned.totalValue;
        }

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

          const approvalLimit = Math.max(0, profile.grossLimit - profile.existingActiveBankDebt);
          if (principal > approvalLimit) {
            throw new GameRuleError(
              `Borrower no longer qualifies for ${formatMoneySimple(curr, principal)}. Current max credit is ${formatMoneySimple(curr, approvalLimit)}.`
            );
          }

          const quote = calculateDynamicBankLoanQuote({
            principal,
            termRounds: Number(loanData.termRounds ?? DEFAULT_LOAN_TERM_ROUNDS),
            grossLimit: profile.grossLimit,
            existingBankDebt: profile.existingActiveBankDebt,
            collateralValue,
          });

          tx.update(loanRef, {
            status: 'active',
            interestPercent: quote.interestPercent,
            totalDue: quote.totalDue,
            riskTier: quote.riskTier,
            updatedAt: serverTimestamp(),
          });

          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: 'loan_disburse',
            fromId: 'BANK',
            fromName: 'Bank',
            toId: String(loanData.borrowerId),
            toName: String(loanData.borrowerName),
            amount: principal,
            note: `Bank loan approved (${quote.interestPercent}%, ${quote.termRounds} rds)`,
            createdBy: uid,
            createdAt: serverTimestamp(),
          });

          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'bank_payout',
              title: 'Bank Loan Approved',
              message: `Bank disbursed ${formatMoneySimple(curr, principal)} to ${loanData.borrowerName} (${quote.interestPercent}%, ${quote.termRounds} rds).`,
              amount: principal,
              highlight: true,
              createdBy: uid,
            })
          );
        } else {
          if (!lenderSnap || !lenderSnap.exists()) {
            throw new GameRuleError('Lender not found.');
          }
          const lenderData = lenderSnap.data();
          const lenderBal = Number(lenderData.balance ?? 0);
          if (lenderBal < principal) {
            throw new GameRuleError('You do not have enough funds to approve this loan.');
          }
          this.assertAvailableCashAfterCommittedBid(
            auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
            String(loanData.lenderId),
            lenderBal,
            principal,
            curr
          );
          tx.update(lenderRef!, {
            balance: lenderBal - principal,
            updatedAt: serverTimestamp(),
          });

          tx.update(loanRef, {
            status: 'active',
            termsAcceptedByLender: true,
            termsAcceptedAt: serverTimestamp(),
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
            note: `Player loan approved (${loanData.interestPercent}% interest)`,
            createdBy: uid,
            createdAt: serverTimestamp(),
          });

          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'loan',
              title: 'Player Loan Approved',
              message: `${loanData.lenderName} accepted rules and disbursed ${formatMoneySimple(curr, principal)} to ${loanData.borrowerName}.`,
              amount: principal,
              highlight: false,
              createdBy: uid,
            })
          );
        }

        tx.update(borrowerRef, {
          balance: Number(borrowerData.balance ?? 0) + principal,
          updatedAt: serverTimestamp(),
        });
      });
    }, 'respondLoan');
  }

  public async advanceLoanRound(loanId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const loanRef = doc(db, 'rooms', code, 'loans', loanId);

      const preLoanSnap = await getDoc(loanRef);
      if (!preLoanSnap.exists()) throw new GameRuleError('Loan not found.');
      const preLoan = preLoanSnap.data();
      const borrowerId = String(preLoan.borrowerId);
      const preLenderId = String(preLoan.lenderId || '');
      const isPrePlayerLoan = Boolean(preLenderId && preLenderId !== 'BANK');

      const borrowerRef = doc(db, 'rooms', code, 'players', borrowerId);
      const lenderRef = isPrePlayerLoan
        ? doc(db, 'rooms', code, 'players', preLenderId)
        : null;

      const spacesSnap = await getDocs(
        query(collection(db, 'rooms', code, 'boardSpaces'), limit(40))
      );
      const spaceRefs: Array<{ index: number; ref: ReturnType<typeof doc> }> = [];
      for (const s of spacesSnap.docs) {
        const sd = s.data();
        if (sd.ownerId === borrowerId && typeof sd.index === 'number') {
          spaceRefs.push({ index: sd.index, ref: s.ref });
        }
      }

      await runTransaction(db, async (tx) => {
        const [roomSnap, loanSnap, borrowerSnap, lenderSnap, spaceSnaps] = await Promise.all([
          tx.get(roomRef),
          tx.get(loanRef),
          tx.get(borrowerRef),
          lenderRef ? tx.get(lenderRef) : Promise.resolve(null),
          Promise.all(spaceRefs.map((e) => tx.get(e.ref))),
        ]);
        if (!roomSnap.exists() || !loanSnap.exists()) {
          throw new GameRuleError('Loan or room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can advance loan rounds.');
        }
        const ld = loanSnap.data();
        if (ld.status !== 'active') {
          throw new GameRuleError('Only active loans have round countdowns.');
        }
        const prevRounds = Number(ld.roundsRemaining ?? 0);
        if (prevRounds <= 0) {
          throw new GameRuleError('This loan already has 0 rounds remaining.');
        }

        const loanLenderId = String(ld.lenderId || '');
        const isBankLoan = loanLenderId === 'BANK';
        const lenderName = isBankLoan
          ? 'Bank'
          : lenderSnap?.exists()
            ? String(lenderSnap.data().name || ld.lenderName || 'Lender')
            : String(ld.lenderName || 'Lender');

        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const totalDue = Number(ld.totalDue ?? 0);
        const prevRepaid = Number(ld.amountRepaid ?? 0);
        const remainingDue = Math.max(0, totalDue - prevRepaid);
        const nextRounds = Math.max(0, Math.round(prevRounds) - 1);

        if (nextRounds === 0 && remainingDue > 0) {
          const txSpaceOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
          const spaceRefByIndex = new Map<number, ReturnType<typeof doc>>();
          spaceSnaps.forEach((snap, i) => {
            if (!snap.exists()) return;
            const sd = snap.data();
            const idx = Number(sd.index ?? spaceRefs[i].index);
            txSpaceOverrides[idx] = sd as Partial<BoardSpaceOverride>;
            spaceRefByIndex.set(idx, spaceRefs[i].ref);
          });

          const profile = calculatePlayerCreditProfile({
            playerId: borrowerId,
            playerBalance: borrowerSnap.exists() ? Number(borrowerSnap.data().balance ?? 0) : 0,
            spaceOverrides: txSpaceOverrides,
            loans: [],
          });
          const collateralIndexes = Array.isArray(ld.collateralSpaceIndexes)
            ? ld.collateralSpaceIndexes.filter((n: unknown): n is number => typeof n === 'number')
            : [];
          const plan = planLoanDefaultSettlement({
            remainingDue,
            collateralSpaceIndexes: collateralIndexes,
            ownedDeeds: profile.ownedDeeds,
          });

          const pendingSpaceUpdates = new Map<number, Record<string, unknown>>();
          const liquidatedNames: string[] = [];
          for (const deed of plan.liquidatedBuildingDeeds) {
            if (!spaceRefByIndex.has(deed.spaceIndex)) continue;
            liquidatedNames.push(deed.propertyName);
            pendingSpaceUpdates.set(deed.spaceIndex, {
              houses: 0,
              hasHotel: false,
              updatedAt: serverTimestamp(),
            });
          }

          const seizedNames: string[] = [];
          for (const deed of plan.seizedDeeds) {
            if (!spaceRefByIndex.has(deed.spaceIndex)) continue;
            seizedNames.push(deed.propertyName);
            if (isBankLoan) {
              pendingSpaceUpdates.set(deed.spaceIndex, {
                ownershipStatus: 'unowned',
                ownerId: deleteField(),
                ownerName: deleteField(),
                houses: 0,
                hasHotel: false,
                mortgageRoundsRemaining: deleteField(),
                mortgagedAtRound: deleteField(),
                updatedAt: serverTimestamp(),
              });
            } else {
              pendingSpaceUpdates.set(deed.spaceIndex, {
                ownerId: loanLenderId,
                ownerName: lenderName.slice(0, 40),
                houses: 0,
                hasHotel: false,
                updatedAt: serverTimestamp(),
              });
            }
          }

          for (const [spaceIdx, payload] of pendingSpaceUpdates.entries()) {
            const sRef = spaceRefByIndex.get(spaceIdx);
            if (sRef) tx.update(sRef, payload);
          }

          if (plan.buildingRefundTotal > 0) {
            if (!settings.unlimitedBank) {
              const bankCashOut = isBankLoan
                ? plan.refundPaidToBorrower
                : plan.buildingRefundTotal;
              if (bankCashOut > 0) {
                const curBankBal = Number(roomData.bankBalance ?? 0);
                tx.update(roomRef, {
                  bankBalance: Math.max(0, curBankBal - bankCashOut),
                  updatedAt: serverTimestamp(),
                });
              }
            }
            if (plan.refundAppliedToDebt > 0 && !isBankLoan && lenderRef && lenderSnap?.exists()) {
              tx.update(lenderRef, {
                balance: Number(lenderSnap.data().balance ?? 0) + plan.refundAppliedToDebt,
                updatedAt: serverTimestamp(),
              });
            }
            if (plan.refundPaidToBorrower > 0 && borrowerSnap.exists()) {
              tx.update(borrowerRef, {
                balance: Number(borrowerSnap.data().balance ?? 0) + plan.refundPaidToBorrower,
                updatedAt: serverTimestamp(),
              });
            }
            if (plan.refundAppliedToDebt > 0) {
              const debtTxId = createSafeId('tx');
              tx.set(doc(db, 'rooms', code, 'transactions', debtTxId), {
                id: debtTxId,
                type: 'loan_repay',
                fromId: 'BANK',
                fromName: 'Bank',
                toId: isBankLoan ? 'BANK' : loanLenderId,
                toName: isBankLoan ? 'Bank' : lenderName.slice(0, 40),
                amount: plan.refundAppliedToDebt,
                note: `50% bldg refund applied to ${ld.borrowerName}'s loan`.slice(0, 100),
                createdBy: uid,
                createdAt: serverTimestamp(),
              });
            }
            if (plan.refundPaidToBorrower > 0) {
              const surplusTxId = createSafeId('tx');
              tx.set(doc(db, 'rooms', code, 'transactions', surplusTxId), {
                id: surplusTxId,
                type: 'bank_pay',
                fromId: 'BANK',
                fromName: 'Bank',
                toId: borrowerId,
                toName: String(ld.borrowerName).slice(0, 40),
                amount: plan.refundPaidToBorrower,
                note: '50% bldg liquidation surplus'.slice(0, 100),
                createdBy: uid,
                createdAt: serverTimestamp(),
              });
            }
          }

          const nextAmountRepaid = Math.min(totalDue, prevRepaid + plan.refundAppliedToDebt);
          const loanUpdatePayload: Record<string, unknown> = {
            roundsRemaining: 0,
            amountRepaid: nextAmountRepaid,
            status: plan.settledByBuildingRefund ? 'repaid' : 'defaulted',
            seizedPropertyNames: seizedNames,
            seizedValue: plan.seizedTotal,
            liquidatedBuildingNames: liquidatedNames,
            buildingRefundTotal: plan.buildingRefundTotal,
            refundAppliedToDebt: plan.refundAppliedToDebt,
            refundPaidToBorrower: plan.refundPaidToBorrower,
            updatedAt: serverTimestamp(),
          };
          if (!plan.settledByBuildingRefund) {
            loanUpdatePayload.defaultedAt = serverTimestamp();
          }
          tx.update(loanRef, loanUpdatePayload);

          const ntfId = createSafeId('ntf');
          const bldgNote =
            plan.buildingRefundTotal > 0
              ? ` Buildings sold 50%: ${formatMoneySimple(curr, plan.buildingRefundTotal)}.`
              : '';
          const seizedText = plan.settledByBuildingRefund
            ? 'Debt cleared by building refund; deeds kept.'
            : seizedNames.length > 0
              ? `${isBankLoan ? 'To Bank' : `To ${lenderName}`}: ${seizedNames.join(', ')}.`
              : 'No deeds available.';
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'loan',
              title: plan.settledByBuildingRefund
                ? 'Loan Settled via Building Sale'
                : isBankLoan
                  ? 'Bank Loan Defaulted'
                  : 'Player Loan Defaulted',
              message: `${ld.borrowerName}'s ${isBankLoan ? 'Bank' : lenderName} loan due.${bldgNote} ${seizedText}`.slice(0, 200),
              amount: remainingDue,
              highlight: true,
              createdBy: uid,
            })
          );
        } else {
          tx.update(loanRef, {
            roundsRemaining: nextRounds,
            updatedAt: serverTimestamp(),
          });
          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'loan',
              title:
                nextRounds === 1
                  ? isBankLoan
                    ? 'Bank Loan Due Next Round'
                    : 'Player Loan Due Next Round'
                  : 'Loan Round Advanced',
              message: `${ld.borrowerName} has ${nextRounds} ${nextRounds === 1 ? 'round' : 'rounds'} left to repay ${formatMoneySimple(curr, remainingDue)} to ${lenderName}.`.slice(0, 200),
              amount: remainingDue,
              highlight: nextRounds === 1,
              createdBy: uid,
            })
          );
        }
      });
    }, 'advanceLoanRound');
  }

  public async advanceBankLoanRound(loanId: string): Promise<boolean> {
    return this.advanceLoanRound(loanId);
  }

  public async repayLoan(params: { loanId: string; amount: number }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const amount = Math.round(params.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new GameRuleError('Repayment amount must be greater than zero.');
      }

      const roomRef = doc(db, 'rooms', code);
      const loanRef = doc(db, 'rooms', code, 'loans', params.loanId);
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const [roomSnap, loanSnap, auctionSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(loanRef),
          tx.get(auctionStateRef),
        ]);
        if (!roomSnap.exists() || !loanSnap.exists()) {
          throw new GameRuleError('Loan or room not found.');
        }
        const roomData = roomSnap.data();
        const loanData = loanSnap.data();
        if (loanData.status !== 'active') {
          throw new GameRuleError('Only active loans can be repaid.');
        }
        const isRoomBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (loanData.borrowerId !== uid && !isRoomBanker) {
          throw new GameRuleError('Only the borrower or Banker can record a loan repayment.');
        }

        const remaining = Math.max(0, Number(loanData.totalDue) - Number(loanData.amountRepaid));
        if (amount > remaining) {
          throw new GameRuleError('Repayment exceeds remaining balance due.');
        }

        const borrowerRef = doc(db, 'rooms', code, 'players', String(loanData.borrowerId));
        const lenderRef =
          loanData.lenderId !== 'BANK'
            ? doc(db, 'rooms', code, 'players', String(loanData.lenderId))
            : null;

        // Read BOTH borrower and lender BEFORE executing any transaction writes (Firestore requirement)
        const [borrowerSnap, lenderSnap] = await Promise.all([
          tx.get(borrowerRef),
          lenderRef ? tx.get(lenderRef) : Promise.resolve(null),
        ]);
        if (!borrowerSnap.exists()) throw new GameRuleError('Borrower not found.');
        const borrowerData = borrowerSnap.data();
        const borrowerBal = Number(borrowerData.balance ?? 0);
        if (borrowerBal < amount) {
          throw new GameRuleError(`${borrowerData.name} does not have enough funds for this repayment.`);
        }

        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        this.assertAvailableCashAfterCommittedBid(
          auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
          String(loanData.borrowerId),
          borrowerBal,
          amount,
          curr
        );

        // --- All reads complete; execute writes atomically ---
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
        } else if (lenderRef && lenderSnap && lenderSnap.exists()) {
          tx.update(lenderRef, {
            balance: Number(lenderSnap.data().balance ?? 0) + amount,
            updatedAt: serverTimestamp(),
          });
        }

        const nextRepaid = Math.min(
          Number(loanData.totalDue),
          Number(loanData.amountRepaid) + amount
        );
        const nextStatus: Loan['status'] = nextRepaid >= Number(loanData.totalDue) ? 'repaid' : 'active';

        const loanRepayPayload: Record<string, unknown> = {
          amountRepaid: nextRepaid,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        };
        if (nextStatus === 'repaid' && typeof loanData.roundsRemaining === 'number') {
          loanRepayPayload.roundsRemaining = 0;
        }
        tx.update(loanRef, loanRepayPayload);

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
    cashTransferAmount?: number;
    cashDirection?: AgreementCashDirection;
    settleOnAccept?: boolean;
    partyAPropertyIndexes?: number[];
    partyBPropertyIndexes?: number[];
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const title = params.title.trim().slice(0, 60);
      const terms = params.terms.trim().slice(0, 240);

      const partyAPropertyIndexes = normalizeTradePropertyIndexes(params.partyAPropertyIndexes);
      const partyBPropertyIndexes = normalizeTradePropertyIndexes(params.partyBPropertyIndexes);
      const cashAmount = Math.max(0, Math.min(100000000, Math.round(params.cashTransferAmount ?? 0)));
      const direction: AgreementCashDirection =
        cashAmount > 0 && params.cashDirection && params.cashDirection !== 'none'
          ? params.cashDirection
          : 'none';

      if (!title) {
        throw new GameRuleError('Trade title is required.');
      }
      if (
        !terms &&
        cashAmount <= 0 &&
        partyAPropertyIndexes.length === 0 &&
        partyBPropertyIndexes.length === 0
      ) {
        throw new GameRuleError('Add at least one property, cash offer, or note.');
      }
      if (!params.counterpartyId || params.counterpartyId === uid) {
        throw new GameRuleError('Select another player for the trade.');
      }

      const overlap = partyAPropertyIndexes.some((idx) => partyBPropertyIndexes.includes(idx));
      if (overlap) {
        throw new GameRuleError('The same property cannot be offered by both players.');
      }

      const pledgedSet = getActivePledgedSpaceIndexes(store.getState().loans.items);
      for (const idx of [...partyAPropertyIndexes, ...partyBPropertyIndexes]) {
        if (pledgedSet.has(idx)) {
          const sp = MONOPOLY_GLOBAL_SPACES[idx];
          throw new GameRuleError(
            `${sp?.name || 'Selected property'} is pledged as loan collateral and cannot be traded.`
          );
        }
      }

      const roomRef = doc(db, 'rooms', code);
      const proposerRef = doc(db, 'rooms', code, 'players', uid);
      const counterpartyRef = doc(db, 'rooms', code, 'players', params.counterpartyId);
      const agreementId = createSafeId('trd');
      const agreementRef = doc(db, 'rooms', code, 'agreements', agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      const propRefsA = partyAPropertyIndexes.map((idx) => ({
        idx,
        ref: doc(db, 'rooms', code, 'boardSpaces', MONOPOLY_GLOBAL_SPACES[idx].id),
      }));
      const propRefsB = partyBPropertyIndexes.map((idx) => ({
        idx,
        ref: doc(db, 'rooms', code, 'boardSpaces', MONOPOLY_GLOBAL_SPACES[idx].id),
      }));

      await runTransaction(db, async (tx) => {
        const [roomSnap, proposerSnap, counterpartySnap, propSnapsA, propSnapsB] = await Promise.all([
          tx.get(roomRef),
          tx.get(proposerRef),
          tx.get(counterpartyRef),
          Promise.all(propRefsA.map((p) => tx.get(p.ref))),
          Promise.all(propRefsB.map((p) => tx.get(p.ref))),
        ]);
        if (!roomSnap.exists() || !proposerSnap.exists() || !counterpartySnap.exists()) {
          throw new GameRuleError('Player or room not found.');
        }
        const roomData = roomSnap.data();
        if (!roomData.agreementsEnabled) {
          throw new GameRuleError('Trades are currently disabled by the Banker.');
        }
        const proposerData = proposerSnap.data();
        const counterpartyData = counterpartySnap.data();
        if (Boolean(proposerData.isBankrupt) || Boolean(counterpartyData.isBankrupt)) {
          throw new GameRuleError('Bankrupt players cannot participate in trades.');
        }
        const proposerName = String(proposerData.name).slice(0, 40);
        const counterpartyId = String(counterpartyData.id);
        const counterpartyName = String(counterpartyData.name).slice(0, 40);

        for (let i = 0; i < propRefsA.length; i++) {
          const snap = propSnapsA[i];
          const base = MONOPOLY_GLOBAL_SPACES[propRefsA[i].idx];
          if (!snap.exists()) {
            throw new GameRuleError(`${base.name} is not owned by ${proposerName}.`);
          }
          const sd = snap.data();
          if (
            sd.ownerId !== uid ||
            (sd.ownershipStatus !== 'owned' && sd.ownershipStatus !== 'mortgaged')
          ) {
            throw new GameRuleError(`${String(sd.name || base.name)} is not owned by ${proposerName}.`);
          }
          if (Boolean(sd.hasHotel) || Number(sd.houses ?? 0) > 0) {
            throw new GameRuleError(
              `Sell houses or hotel on ${String(sd.name || base.name)} before including it in a trade.`
            );
          }
        }

        for (let i = 0; i < propRefsB.length; i++) {
          const snap = propSnapsB[i];
          const base = MONOPOLY_GLOBAL_SPACES[propRefsB[i].idx];
          if (!snap.exists()) {
            throw new GameRuleError(`${base.name} is not owned by ${counterpartyName}.`);
          }
          const sd = snap.data();
          if (
            sd.ownerId !== counterpartyId ||
            (sd.ownershipStatus !== 'owned' && sd.ownershipStatus !== 'mortgaged')
          ) {
            throw new GameRuleError(
              `${String(sd.name || base.name)} is not owned by ${counterpartyName}.`
            );
          }
          if (Boolean(sd.hasHotel) || Number(sd.houses ?? 0) > 0) {
            throw new GameRuleError(
              `Sell houses or hotel on ${String(sd.name || base.name)} before including it in a trade.`
            );
          }
        }

        tx.set(agreementRef, {
          id: agreementId,
          proposerId: uid,
          proposerName,
          counterpartyId,
          counterpartyName,
          title,
          terms,
          clauses: [],
          partyAApproved: true,
          partyBApproved: false,
          lastEditedBy: uid,
          partyAPropertyIndexes,
          partyBPropertyIndexes,
          deedsSettled: false,
          pendingApprovalBy: counterpartyId,
          cashTransferAmount: cashAmount,
          cashDirection: direction,
          settleOnAccept: cashAmount > 0,
          cashSettled: false,
          status: 'proposed',
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'New Trade Proposed',
            message: `${proposerName} proposed trade "${title}" to ${counterpartyName}.`,
            amount: cashAmount > 0 ? cashAmount : undefined,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'createAgreement');
  }

  public async updateTradeProposal(params: {
    agreementId: string;
    title: string;
    terms: string;
    cashTransferAmount: number;
    cashDirection: AgreementCashDirection;
    partyAPropertyIndexes: number[];
    partyBPropertyIndexes: number[];
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const title = params.title.trim().slice(0, 60);
      const terms = params.terms.trim().slice(0, 240);

      const partyAPropertyIndexes = normalizeTradePropertyIndexes(params.partyAPropertyIndexes);
      const partyBPropertyIndexes = normalizeTradePropertyIndexes(params.partyBPropertyIndexes);
      const cashAmount = Math.max(0, Math.min(100000000, Math.round(params.cashTransferAmount ?? 0)));
      const direction: AgreementCashDirection =
        cashAmount > 0 && params.cashDirection && params.cashDirection !== 'none'
          ? params.cashDirection
          : 'none';

      if (!title) {
        throw new GameRuleError('Trade title is required.');
      }
      if (
        !terms &&
        cashAmount <= 0 &&
        partyAPropertyIndexes.length === 0 &&
        partyBPropertyIndexes.length === 0
      ) {
        throw new GameRuleError('Add at least one property, cash offer, or note.');
      }
      if (partyAPropertyIndexes.some((idx) => partyBPropertyIndexes.includes(idx))) {
        throw new GameRuleError('The same property cannot be offered by both players.');
      }

      const pledgedSet = getActivePledgedSpaceIndexes(store.getState().loans.items);
      for (const idx of [...partyAPropertyIndexes, ...partyBPropertyIndexes]) {
        if (pledgedSet.has(idx)) {
          const sp = MONOPOLY_GLOBAL_SPACES[idx];
          throw new GameRuleError(
            `${sp?.name || 'Selected property'} is pledged as loan collateral and cannot be traded.`
          );
        }
      }

      const agreementRef = doc(db, 'rooms', code, 'agreements', params.agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);
      const propRefsA = partyAPropertyIndexes.map((idx) => ({
        idx,
        ref: doc(db, 'rooms', code, 'boardSpaces', MONOPOLY_GLOBAL_SPACES[idx].id),
      }));
      const propRefsB = partyBPropertyIndexes.map((idx) => ({
        idx,
        ref: doc(db, 'rooms', code, 'boardSpaces', MONOPOLY_GLOBAL_SPACES[idx].id),
      }));

      await runTransaction(db, async (tx) => {
        const [agrSnap, propSnapsA, propSnapsB] = await Promise.all([
          tx.get(agreementRef),
          Promise.all(propRefsA.map((p) => tx.get(p.ref))),
          Promise.all(propRefsB.map((p) => tx.get(p.ref))),
        ]);
        if (!agrSnap.exists()) {
          throw new GameRuleError('Trade proposal not found.');
        }
        const agr = agrSnap.data();
        if (agr.status !== 'proposed' && agr.status !== 'pending') {
          throw new GameRuleError('Only proposed trades can be edited.');
        }
        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this trade can edit its terms.');
        }

        const proposerName = String(agr.proposerName).slice(0, 40);
        const counterpartyName = String(agr.counterpartyName).slice(0, 40);

        for (let i = 0; i < propRefsA.length; i++) {
          const snap = propSnapsA[i];
          const base = MONOPOLY_GLOBAL_SPACES[propRefsA[i].idx];
          if (!snap.exists()) {
            throw new GameRuleError(`${base.name} is not owned by ${proposerName}.`);
          }
          const sd = snap.data();
          if (
            sd.ownerId !== proposerId ||
            (sd.ownershipStatus !== 'owned' && sd.ownershipStatus !== 'mortgaged')
          ) {
            throw new GameRuleError(`${String(sd.name || base.name)} is not owned by ${proposerName}.`);
          }
          if (Boolean(sd.hasHotel) || Number(sd.houses ?? 0) > 0) {
            throw new GameRuleError(
              `Sell houses or hotel on ${String(sd.name || base.name)} before trading.`
            );
          }
        }

        for (let i = 0; i < propRefsB.length; i++) {
          const snap = propSnapsB[i];
          const base = MONOPOLY_GLOBAL_SPACES[propRefsB[i].idx];
          if (!snap.exists()) {
            throw new GameRuleError(`${base.name} is not owned by ${counterpartyName}.`);
          }
          const sd = snap.data();
          if (
            sd.ownerId !== counterpartyId ||
            (sd.ownershipStatus !== 'owned' && sd.ownershipStatus !== 'mortgaged')
          ) {
            throw new GameRuleError(
              `${String(sd.name || base.name)} is not owned by ${counterpartyName}.`
            );
          }
          if (Boolean(sd.hasHotel) || Number(sd.houses ?? 0) > 0) {
            throw new GameRuleError(
              `Sell houses or hotel on ${String(sd.name || base.name)} before trading.`
            );
          }
        }

        const amPartyA = uid === proposerId;
        const actorName = amPartyA ? proposerName : counterpartyName;
        const otherId = amPartyA ? counterpartyId : proposerId;
        const otherName = amPartyA ? counterpartyName : proposerName;

        tx.update(agreementRef, {
          title,
          terms,
          clauses: [],
          cashTransferAmount: cashAmount,
          cashDirection: direction,
          settleOnAccept: cashAmount > 0,
          partyAPropertyIndexes,
          partyBPropertyIndexes,
          partyAApproved: amPartyA,
          partyBApproved: !amPartyA,
          lastEditedBy: uid,
          pendingApprovalBy: otherId,
          status: 'proposed',
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'Trade Proposal Updated',
            message: `${actorName} updated trade "${title}". Waiting for ${otherName} to approve.`,
            amount: cashAmount > 0 ? cashAmount : undefined,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'updateTradeProposal');
  }

  public async toggleTradeApproval(params: {
    agreementId: string;
    approve: boolean;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const agreementRef = doc(db, 'rooms', code, 'agreements', params.agreementId);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      const currentTrade = store.getState().agreements.items.find((a) => a.id === params.agreementId);
      const preA = normalizeTradePropertyIndexes(currentTrade?.partyAPropertyIndexes);
      const preB = normalizeTradePropertyIndexes(currentTrade?.partyBPropertyIndexes);
      const preSpaceIndexSet = new Set<number>([...preA, ...preB]);

      await runTransaction(db, async (tx) => {
        const [roomSnap, agrSnap, boardSnap, auctionSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(agreementRef),
          tx.get(boardStateRef),
          tx.get(auctionStateRef),
        ]);
        if (!roomSnap.exists() || !agrSnap.exists()) {
          throw new GameRuleError('Trade or room not found.');
        }

        const roomData = roomSnap.data();
        const agr = agrSnap.data();
        if (agr.status !== 'proposed' && agr.status !== 'pending') {
          throw new GameRuleError('This trade is no longer in proposed state.');
        }

        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this trade can approve it.');
        }

        const liveA = normalizeTradePropertyIndexes(agr.partyAPropertyIndexes);
        const liveB = normalizeTradePropertyIndexes(agr.partyBPropertyIndexes);
        for (const idx of [...liveA, ...liveB]) {
          preSpaceIndexSet.add(idx);
        }

        const proposerRef = doc(db, 'rooms', code, 'players', proposerId);
        const counterpartyRef = doc(db, 'rooms', code, 'players', counterpartyId);
        const allSpaceIndices = Array.from(preSpaceIndexSet);
        const spaceRefs = allSpaceIndices.map((idx) => ({
          idx,
          ref: doc(db, 'rooms', code, 'boardSpaces', MONOPOLY_GLOBAL_SPACES[idx].id),
        }));

        const [proposerSnap, counterpartySnap, spaceSnaps] = await Promise.all([
          tx.get(proposerRef),
          tx.get(counterpartyRef),
          Promise.all(spaceRefs.map((s) => tx.get(s.ref))),
        ]);

        if (!proposerSnap.exists() || !counterpartySnap.exists()) {
          throw new GameRuleError('Trade player not found.');
        }

        const prevPendingBy =
          typeof agr.pendingApprovalBy === 'string' && agr.pendingApprovalBy
            ? agr.pendingApprovalBy
            : counterpartyId;
        const existingPartyAApproved =
          typeof agr.partyAApproved === 'boolean'
            ? agr.partyAApproved
            : prevPendingBy !== proposerId;
        const existingPartyBApproved =
          typeof agr.partyBApproved === 'boolean'
            ? agr.partyBApproved
            : prevPendingBy === proposerId;

        const amPartyA = uid === proposerId;
        const nextPartyAApproved = amPartyA ? params.approve : existingPartyAApproved;
        const nextPartyBApproved = !amPartyA ? params.approve : existingPartyBApproved;

        // If only one (or zero) player has approved so far, update approval flags only
        if (!(nextPartyAApproved && nextPartyBApproved)) {
          const nextPendingBy = !nextPartyAApproved
            ? proposerId
            : !nextPartyBApproved
              ? counterpartyId
              : deleteField();

          tx.update(agreementRef, {
            partyAApproved: nextPartyAApproved,
            partyBApproved: nextPartyBApproved,
            pendingApprovalBy: nextPendingBy,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        // Both players have approved! Activate trade & atomically execute cash + property transfers.
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const proposerData = proposerSnap.data();
        const counterpartyData = counterpartySnap.data();
        const proposerName = String(proposerData.name || agr.proposerName).slice(0, 40);
        const counterpartyName = String(counterpartyData.name || agr.counterpartyName).slice(0, 40);

        if (Boolean(proposerData.isBankrupt) || Boolean(counterpartyData.isBankrupt)) {
          throw new GameRuleError('Bankrupt players cannot activate property or cash trades.');
        }

        const spaceMap = new Map<number, { ref: DocumentReference; data: Record<string, unknown> }>();
        for (let i = 0; i < spaceRefs.length; i++) {
          const snap = spaceSnaps[i];
          if (snap.exists()) {
            spaceMap.set(spaceRefs[i].idx, {
              ref: spaceRefs[i].ref,
              data: snap.data() as Record<string, unknown>,
            });
          }
        }

        const pledgedSet = getActivePledgedSpaceIndexes(store.getState().loans.items);

        // Validate & prepare property deed transfers
        const deedUpdates: Array<{
          idx: number;
          ref: DocumentReference;
          newOwnerId: string;
          newOwnerName: string;
          propName: string;
        }> = [];

        for (const idx of liveA) {
          const entry = spaceMap.get(idx);
          const base = MONOPOLY_GLOBAL_SPACES[idx];
          if (!entry) {
            throw new GameRuleError(`${base.name} is no longer owned by ${proposerName}.`);
          }
          const sd = entry.data;
          const propName = String(sd.name || base.name);
          if (
            sd.ownerId !== proposerId ||
            (sd.ownershipStatus !== 'owned' && sd.ownershipStatus !== 'mortgaged')
          ) {
            throw new GameRuleError(`${propName} is no longer owned by ${proposerName}.`);
          }
          if (Boolean(sd.hasHotel) || Number(sd.houses ?? 0) > 0) {
            throw new GameRuleError(
              `Sell houses or hotel on ${propName} before completing this trade.`
            );
          }
          if (pledgedSet.has(idx)) {
            throw new GameRuleError(`${propName} is pledged as loan collateral.`);
          }
          deedUpdates.push({
            idx,
            ref: entry.ref,
            newOwnerId: counterpartyId,
            newOwnerName: counterpartyName,
            propName,
          });
        }

        for (const idx of liveB) {
          const entry = spaceMap.get(idx);
          const base = MONOPOLY_GLOBAL_SPACES[idx];
          if (!entry) {
            throw new GameRuleError(`${base.name} is no longer owned by ${counterpartyName}.`);
          }
          const sd = entry.data;
          const propName = String(sd.name || base.name);
          if (
            sd.ownerId !== counterpartyId ||
            (sd.ownershipStatus !== 'owned' && sd.ownershipStatus !== 'mortgaged')
          ) {
            throw new GameRuleError(`${propName} is no longer owned by ${counterpartyName}.`);
          }
          if (Boolean(sd.hasHotel) || Number(sd.houses ?? 0) > 0) {
            throw new GameRuleError(
              `Sell houses or hotel on ${propName} before completing this trade.`
            );
          }
          if (pledgedSet.has(idx)) {
            throw new GameRuleError(`${propName} is pledged as loan collateral.`);
          }
          deedUpdates.push({
            idx,
            ref: entry.ref,
            newOwnerId: proposerId,
            newOwnerName: proposerName,
            propName,
          });
        }

        // Validate & execute immediate cash transfer if present
        const cashAmount = Math.max(0, Math.round(Number(agr.cashTransferAmount ?? 0)));
        const cashDir = agr.cashDirection as AgreementCashDirection;
        let cashSettled = Boolean(agr.cashSettled);

        if (cashAmount > 0 && !cashSettled && cashDir !== 'none') {
          const payerId = cashDir === 'proposer_pays' ? proposerId : counterpartyId;
          const receiverId = cashDir === 'proposer_pays' ? counterpartyId : proposerId;
          const payerRef = payerId === proposerId ? proposerRef : counterpartyRef;
          const receiverRef = receiverId === proposerId ? proposerRef : counterpartyRef;
          const payerData = payerId === proposerId ? proposerData : counterpartyData;
          const receiverData = receiverId === proposerId ? proposerData : counterpartyData;
          const payerName = payerId === proposerId ? proposerName : counterpartyName;
          const receiverName = receiverId === proposerId ? proposerName : counterpartyName;
          const payerBal = Number(payerData.balance ?? 0);

          if (payerBal < cashAmount) {
            throw new GameRuleError(
              `${payerName} does not have enough funds to complete this trade.`
            );
          }
          this.assertAvailableCashAfterCommittedBid(
            auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
            payerId,
            payerBal,
            cashAmount,
            curr
          );

          tx.update(payerRef, {
            balance: payerBal - cashAmount,
            updatedAt: serverTimestamp(),
          });
          tx.update(receiverRef, {
            balance: Number(receiverData.balance ?? 0) + cashAmount,
            updatedAt: serverTimestamp(),
          });

          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: 'agreement_settle',
            fromId: payerId,
            fromName: payerName,
            toId: receiverId,
            toName: receiverName,
            amount: cashAmount,
            note: `Trade: ${agr.title}`.slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
          cashSettled = true;
        }

        // Execute property deed ownership transfers atomically
        for (const du of deedUpdates) {
          tx.update(du.ref, {
            ownerId: du.newOwnerId,
            ownerName: du.newOwnerName,
            lastTradeId: params.agreementId,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(agreementRef, {
          status: 'active',
          partyAApproved: true,
          partyBApproved: true,
          cashSettled,
          deedsSettled: deedUpdates.length > 0 ? true : Boolean(agr.deedsSettled),
          pendingApprovalBy: deleteField(),
          updatedAt: serverTimestamp(),
        });

        const summaryMsg = `${proposerName} & ${counterpartyName} activated trade "${agr.title}".`;

        if (boardSnap.exists() && deedUpdates.length > 0) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const swappedNames = deedUpdates.map((d) => d.propName).slice(0, 3).join(', ');
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: amPartyA ? proposerName : counterpartyName,
            summary: `Trade "${agr.title}": swapped ${swappedNames}${deedUpdates.length > 3 ? ` +${deedUpdates.length - 3} more` : ''}.`.slice(
              0,
              160
            ),
            kind: 'config',
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'Trade Activated',
            message: summaryMsg.slice(0, 200),
            amount: cashAmount > 0 ? cashAmount : undefined,
            highlight: deedUpdates.length > 0 || cashAmount > 0,
            createdBy: uid,
          })
        );
      });
    }, 'toggleTradeApproval');
  }

  public async cancelTradeProposal(agreementId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const agreementRef = doc(db, 'rooms', code, 'agreements', agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const agrSnap = await tx.get(agreementRef);
        if (!agrSnap.exists()) {
          return;
        }
        const agr = agrSnap.data();
        if (agr.status !== 'proposed' && agr.status !== 'pending') {
          throw new GameRuleError('Both players must agree to cancel an active trade.');
        }
        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this trade can cancel it.');
        }
        const actorName =
          uid === proposerId ? String(agr.proposerName) : String(agr.counterpartyName);

        tx.delete(agreementRef);
        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'Trade Cancelled',
            message: `${actorName} cancelled trade proposal "${agr.title}".`,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'cancelTradeProposal');
  }

  public async requestAgreementCancel(agreementId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const agreementRef = doc(db, 'rooms', code, 'agreements', agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const agrSnap = await tx.get(agreementRef);
        if (!agrSnap.exists()) {
          throw new GameRuleError('Trade not found.');
        }
        const agr = agrSnap.data();
        if (agr.status !== 'active') {
          throw new GameRuleError('Only active trades require mutual cancellation.');
        }
        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this trade can request cancellation.');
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

        if (existingRequester && existingRequester !== uid) {
          tx.delete(agreementRef);
          tx.set(
            ntfRef,
            buildNotificationDoc({
              id: ntfId,
              category: 'agreement',
              title: 'Trade Cancelled',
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
            message: `${actorName} asked to cancel trade "${agr.title}". Waiting for ${otherName} to agree.`,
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
          throw new GameRuleError('Trade not found.');
        }
        const agr = agrSnap.data();
        if (agr.status !== 'active') {
          throw new GameRuleError('Trade is no longer active.');
        }
        const proposerId = String(agr.proposerId);
        const counterpartyId = String(agr.counterpartyId);
        if (uid !== proposerId && uid !== counterpartyId) {
          throw new GameRuleError('Only the two players in this trade can respond.');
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
              title: 'Trade Kept Active',
              message: `${actorName} declined to cancel "${agr.title}".`,
              highlight: false,
              createdBy: uid,
            })
          );
          return;
        }

        // 'agree' -> delete cancelled active trade cleanly
        tx.delete(agreementRef);
        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'agreement',
            title: 'Trade Cancelled',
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
    if (params.decision === 'accept') {
      return this.toggleTradeApproval({ agreementId: params.agreementId, approve: true });
    }
    if (params.decision === 'decline' || params.decision === 'void') {
      return this.cancelTradeProposal(params.agreementId);
    }

    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const agreementRef = doc(db, 'rooms', code, 'agreements', params.agreementId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        const agrSnap = await tx.get(agreementRef);
        if (!roomSnap.exists() || !agrSnap.exists()) {
          throw new GameRuleError('Trade or room not found.');
        }
        const roomData = roomSnap.data();
        const agr = agrSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const isParty = agr.proposerId === uid || agr.counterpartyId === uid;

        if (!isParty) {
          throw new GameRuleError('Only participants can update this trade.');
        }
        if (agr.status !== 'active') {
          throw new GameRuleError('Only active trades can be settled.');
        }

        const cashAmt = Number(agr.cashTransferAmount ?? 0);
        if (cashAmt > 0 && !Boolean(agr.cashSettled) && agr.cashDirection !== 'none') {
          const payerId =
            agr.cashDirection === 'proposer_pays'
              ? String(agr.proposerId)
              : String(agr.counterpartyId);
          const receiverId =
            agr.cashDirection === 'proposer_pays'
              ? String(agr.counterpartyId)
              : String(agr.proposerId);
          const payerRef = doc(db, 'rooms', code, 'players', payerId);
          const receiverRef = doc(db, 'rooms', code, 'players', receiverId);
          const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
          const [payerSnap, receiverSnap, auctionSnap] = await Promise.all([
            tx.get(payerRef),
            tx.get(receiverRef),
            tx.get(auctionStateRef),
          ]);
          if (!payerSnap.exists() || !receiverSnap.exists()) {
            throw new GameRuleError('Trade player not found.');
          }
          const payerData = payerSnap.data();
          const receiverData = receiverSnap.data();
          const payerBal = Number(payerData.balance ?? 0);
          if (payerBal < cashAmt) {
            throw new GameRuleError(
              `${payerData.name} does not have enough funds to settle this trade.`
            );
          }
          this.assertAvailableCashAfterCommittedBid(
            auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
            payerId,
            payerBal,
            cashAmt,
            curr
          );
          tx.update(payerRef, {
            balance: payerBal - cashAmt,
            updatedAt: serverTimestamp(),
          });
          tx.update(receiverRef, {
            balance: Number(receiverData.balance ?? 0) + cashAmt,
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
            amount: cashAmt,
            note: `Trade: ${agr.title}`.slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }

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
            title: 'Trade Completed',
            message:
              cashAmt > 0
                ? `Trade "${agr.title}" (${formatMoneySimple(curr, cashAmt)}) completed.`
                : `Trade "${agr.title}" marked completed.`,
            amount: cashAmt > 0 ? cashAmt : undefined,
            highlight: false,
            createdBy: uid,
          })
        );
      });
    }, 'respondAgreement');
  }

  private async callBoardApi<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const user = auth.currentUser;
    if (!user) {
      throw new GameRuleError('Please sign in first.');
    }
    const idToken = await user.getIdToken();
    let res: Response;
    const t0 = Date.now();
    try {
      res = await fetch(path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new BoardServerUnavailableError('Board server unreachable.');
    }
    const t1 = Date.now();

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const json = isJson
      ? ((await res.json().catch(() => ({}))) as { error?: string; serverNowMs?: unknown } & T)
      : ({} as { error?: string; serverNowMs?: unknown } & T);

    if (typeof json.serverNowMs === 'number') {
      this.updateClockOffset(json.serverNowMs, Math.round((t1 - t0) / 2));
    }

    if (
      res.status === 404 ||
      res.status === 405 ||
      res.status === 501 ||
      res.status === 502 ||
      res.status === 503 ||
      (!res.ok && !isJson)
    ) {
      throw new BoardServerUnavailableError(`Board server endpoint unavailable (${res.status}).`);
    }

    if (!res.ok) {
      throw new GameRuleError(json.error || `Board server request failed (${res.status}).`);
    }
    return json;
  }

  public async setBoardEnabled(enabled: boolean): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      const playersSnap = await getDocs(
        query(collection(db, 'rooms', code, 'players'), orderBy('joinedAt', 'asc'), limit(16))
      );
      const turnOrder = playersSnap.docs
        .map((d) => String(d.data().id || d.id))
        .filter(Boolean);

      let syncPayload: {
        currentTurnPlayerId: string;
        turnOrder: string[];
        turnSeq: number;
        turnPhase: TurnPhase;
        bankerId: string;
        ownerUid: string;
      } | null = null;

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the room creator (Banker) can enable or disable the board.');
        }

        const boardSnap = await tx.get(boardStateRef);
        const roomUpdate: Record<string, unknown> = {
          boardEnabled: enabled,
          updatedAt: serverTimestamp(),
        };
        // Mutual exclusion: enabling the full board automatically turns off standalone sidebar dice
        if (enabled && roomData.diceEnabled) {
          roomUpdate.diceEnabled = false;
        }
        tx.update(roomRef, roomUpdate);

        const safeOrder = turnOrder.length > 0 ? turnOrder : [uid];
        if (enabled && !boardSnap.exists()) {
          const initialTurn = safeOrder[0];
          const initLog: BoardActivityEntry[] = [
            {
              id: createSafeId('act'),
              actorId: uid,
              actorName: 'Banker',
              summary: 'Monopoly Global Edition board enabled for this table.',
              kind: 'config',
              createdAt: Date.now(),
            },
          ];
          tx.set(boardStateRef, {
            id: 'current',
            currentTurnPlayerId: initialTurn,
            turnOrder: safeOrder,
            turnSeq: 1,
            turnPhase: 'awaiting_roll',
            activityLog: initLog,
            updatedAt: serverTimestamp(),
          });
          syncPayload = {
            currentTurnPlayerId: initialTurn,
            turnOrder: safeOrder,
            turnSeq: 1,
            turnPhase: 'awaiting_roll',
            bankerId: String(roomData.bankerId),
            ownerUid: String(roomData.ownerUid),
          };
        } else if (enabled && boardSnap.exists()) {
          const bs = boardSnap.data();
          const currentOrder: string[] = Array.isArray(bs.turnOrder)
            ? bs.turnOrder.map((v: unknown) => String(v))
            : [];
          const activeIdSet = new Set(safeOrder);
          const mergedOrder = currentOrder.filter((pid) => activeIdSet.has(pid));
          for (const pid of safeOrder) {
            if (!mergedOrder.includes(pid) && mergedOrder.length < 16) {
              mergedOrder.push(pid);
            }
          }
          const finalOrder = mergedOrder.length > 0 ? mergedOrder : safeOrder;
          const activeTurn = finalOrder.includes(String(bs.currentTurnPlayerId))
            ? String(bs.currentTurnPlayerId)
            : finalOrder[0];
          tx.update(boardStateRef, {
            turnOrder: finalOrder,
            currentTurnPlayerId: activeTurn,
            updatedAt: serverTimestamp(),
          });
          syncPayload = {
            currentTurnPlayerId: activeTurn,
            turnOrder: finalOrder,
            turnSeq: Number(bs.turnSeq ?? 1),
            turnPhase: (bs.turnPhase as TurnPhase) || 'awaiting_roll',
            bankerId: String(roomData.bankerId),
            ownerUid: String(roomData.ownerUid),
          };
        }

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: enabled ? 'Online Mode Enabled' : 'Physical Mode Enabled',
            message: enabled
              ? 'Switched to Online Mode — the interactive 40-space board is now live for all players.'
              : 'Switched to Physical Mode — Monivo now serves as your companion bank, dice, and ledger.',
            highlight: enabled,
            createdBy: uid,
          })
        );
      });

      if (enabled && syncPayload) {
        await this.callBoardApi('/api/board/sync-turn', {
          roomCode: code,
          boardEnabled: true,
          ...(syncPayload as Record<string, unknown>),
          forceReset: true,
        }).catch(() => {
          // Non-fatal if tracker sync occurs lazily on first roll
        });
      }
    }, 'setBoardEnabled');
  }

  public async setDiceEnabled(enabled: boolean): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the room creator (Banker) can enable or disable Sidebar Roll Dice.');
        }
        if (enabled && roomData.boardEnabled) {
          throw new GameRuleError('Disable the Monopoly Board first before enabling Sidebar Roll Dice.');
        }

        tx.update(roomRef, {
          diceEnabled: enabled,
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: enabled ? 'Sidebar Roll Dice Enabled' : 'Sidebar Roll Dice Disabled',
            message: enabled
              ? 'Everyone in this room can now roll shared 3D dice from the sidebar.'
              : 'The Banker disabled Sidebar Roll Dice for this room.',
            highlight: enabled,
            createdBy: uid,
          })
        );
      });
    }, 'setDiceEnabled');
  }

  public async setDiceTurnOrder(
    orderEnabled: boolean,
    order: string[],
    resetToFirst = false
  ): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const diceRef = doc(db, 'rooms', code, 'diceState', 'current');
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const [roomSnap, diceSnap] = await Promise.all([tx.get(roomRef), tx.get(diceRef)]);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can configure the Roll Dice turn order.');
        }

        const members: string[] = Array.isArray(roomData.memberUids)
          ? roomData.memberUids.map((m: unknown) => String(m)).filter(Boolean)
          : [];
        const uniqueValid: string[] = [];
        for (const id of order) {
          if (members.includes(id) && !uniqueValid.includes(id) && uniqueValid.length < 16) {
            uniqueValid.push(id);
          }
        }
        for (const id of members) {
          if (!uniqueValid.includes(id) && uniqueValid.length < 16) {
            uniqueValid.push(id);
          }
        }

        tx.update(roomRef, {
          diceOrderEnabled: orderEnabled && uniqueValid.length > 0,
          diceTurnOrder: orderEnabled ? uniqueValid : [],
          updatedAt: serverTimestamp(),
        });

        if (diceSnap.exists()) {
          const prevDice = diceSnap.data() as Record<string, unknown>;
          if (orderEnabled && uniqueValid.length > 0) {
            const prevNext =
              typeof prevDice.nextTurnPlayerId === 'string' ? prevDice.nextTurnPlayerId : '';
            const nextTurnId =
              resetToFirst || !uniqueValid.includes(prevNext) ? uniqueValid[0] : prevNext;
            tx.update(diceRef, {
              turnPhase: resetToFirst
                ? 'awaiting_roll'
                : prevDice.turnPhase === 'ready_to_end'
                  ? 'ready_to_end'
                  : 'awaiting_roll',
              nextTurnPlayerId: nextTurnId,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(diceRef, {
              turnPhase: 'awaiting_roll',
              nextTurnPlayerId: deleteField(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: orderEnabled ? 'Dice Roll Order Updated' : 'Free Roll Mode Enabled',
            message: orderEnabled
              ? resetToFirst
                ? 'The Banker updated the roll order and restarted from #1.'
                : 'The Banker updated the player turn order for Sidebar Roll Dice.'
              : 'Roll order turned off. Any player can now roll the 3D dice anytime.',
            highlight: orderEnabled,
            createdBy: uid,
          })
        );
      });
    }, 'setDiceTurnOrder');
  }

  public async skipStandaloneDiceTurn(): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const diceRef = doc(db, 'rooms', code, 'diceState', 'current');

      await runTransaction(db, async (tx) => {
        const [roomSnap, diceSnap] = await Promise.all([tx.get(roomRef), tx.get(diceRef)]);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can skip a dice roll turn.');
        }
        if (!roomData.diceOrderEnabled) return;

        const members: string[] = Array.isArray(roomData.memberUids)
          ? roomData.memberUids.map((m: unknown) => String(m)).filter(Boolean)
          : [];
        const rawOrder: string[] = Array.isArray(roomData.diceTurnOrder)
          ? roomData.diceTurnOrder.map((id: unknown) => String(id)).filter((id) => members.includes(id))
          : [];
        const effectiveOrder = rawOrder.length > 0 ? rawOrder : members;
        if (effectiveOrder.length === 0) return;

        if (!diceSnap.exists()) {
          throw new GameRuleError('Roll once before skipping to the next player.');
        }
        const prevDice = diceSnap.data() as Record<string, unknown>;
        const prevRolledById =
          typeof prevDice.rolledById === 'string' ? prevDice.rolledById : '';
        const prevNextId =
          typeof prevDice.nextTurnPlayerId === 'string' ? prevDice.nextTurnPlayerId : '';
        const anchorId =
          prevDice.turnPhase === 'ready_to_end' && effectiveOrder.includes(prevRolledById)
            ? prevRolledById
            : effectiveOrder.includes(prevNextId)
              ? prevNextId
              : effectiveOrder[0];
        const idx = effectiveOrder.indexOf(anchorId);
        const nextTurnPlayerId = effectiveOrder[(idx + 1) % effectiveOrder.length];

        tx.update(diceRef, {
          turnPhase: 'awaiting_roll',
          nextTurnPlayerId,
          updatedAt: serverTimestamp(),
        });
      });
    }, 'skipStandaloneDiceTurn');
  }

  public async endStandaloneDiceRoll(): Promise<boolean> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      store.dispatch(setActionBannerError('No active room session.'));
      return false;
    }

    const roomRef = doc(db, 'rooms', code);
    const diceRef = doc(db, 'rooms', code, 'diceState', 'current');
    try {
      await runTransaction(db, async (tx) => {
        const [roomSnap, diceSnap] = await Promise.all([tx.get(roomRef), tx.get(diceRef)]);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found.');
        }
        const roomData = roomSnap.data();
        if (roomData.boardEnabled) {
          throw new GameRuleError('Disable the Monopoly Board first to use Sidebar Roll Dice.');
        }
        if (!roomData.diceEnabled) {
          throw new GameRuleError('Sidebar Roll Dice is currently disabled by the Banker.');
        }
        if (!diceSnap.exists()) {
          return;
        }

        const prevDice = diceSnap.data() as Record<string, unknown>;
        const prevPhase = prevDice.turnPhase === 'ready_to_end' ? 'ready_to_end' : 'awaiting_roll';
        if (prevPhase !== 'ready_to_end') {
          return;
        }

        const members: string[] = Array.isArray(roomData.memberUids)
          ? roomData.memberUids.map((m: unknown) => String(m)).filter(Boolean)
          : [];
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        const rolledById = typeof prevDice.rolledById === 'string' ? prevDice.rolledById : '';
        if (rolledById !== uid && !isCreatorBanker && members.includes(rolledById)) {
          throw new GameRuleError(
            `Only ${String(prevDice.rolledByName || 'the player who rolled')} or the Banker can end this roll.`
          );
        }

        const orderEnabled = Boolean(roomData.diceOrderEnabled);
        const rawOrder: string[] = Array.isArray(roomData.diceTurnOrder)
          ? roomData.diceTurnOrder.map((id: unknown) => String(id)).filter((id) => members.includes(id))
          : [];
        const effectiveOrder = [...rawOrder];
        for (const m of members) {
          if (!effectiveOrder.includes(m)) effectiveOrder.push(m);
        }

        if (orderEnabled && effectiveOrder.length > 0) {
          const prevNextId =
            typeof prevDice.nextTurnPlayerId === 'string' ? prevDice.nextTurnPlayerId : '';
          const anchorId = effectiveOrder.includes(rolledById)
            ? rolledById
            : effectiveOrder.includes(prevNextId)
              ? prevNextId
              : effectiveOrder[0];
          const curIdx = effectiveOrder.indexOf(anchorId);
          tx.update(diceRef, {
            turnPhase: 'awaiting_roll',
            nextTurnPlayerId: effectiveOrder[(curIdx + 1) % effectiveOrder.length],
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(diceRef, {
            turnPhase: 'awaiting_roll',
            nextTurnPlayerId: deleteField(),
            updatedAt: serverTimestamp(),
          });
        }
      });
      return true;
    } catch (error) {
      if (error instanceof GameRuleError) {
        store.dispatch(setActionBannerError(error.message));
        return false;
      }
      const errCode = (error as { code?: string })?.code;
      if (errCode === 'permission-denied') {
        const latestDice = store.getState().room.standaloneDice;
        if (!latestDice || latestDice.turnPhase !== 'ready_to_end') {
          return true;
        }
        store.dispatch(
          setActionBannerError('Wait for the active player or Banker to finish this roll.')
        );
        return false;
      }
      logFirestoreError(error, OperationType.WRITE, `rooms/${code}/diceState/current/endRoll`);
      store.dispatch(setActionBannerError('Could not end the roll right now. Please try again.'));
      return false;
    }
  }

  public async rollStandaloneDice(expectedRollSeq?: number): Promise<{
    ok: boolean;
    contested?: boolean;
    winnerName?: string;
    roll?: StandaloneDiceRollEntry;
  }> {
    if (this.standaloneDiceRollInFlight) {
      return { ok: false };
    }

    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      store.dispatch(setActionBannerError('No active room session.'));
      return { ok: false };
    }

    const state = store.getState();
    const room = state.room;
    const player = room.players.find((p) => p.id === uid);
    if (!player) {
      store.dispatch(setActionBannerError('Player record not found in this room.'));
      return { ok: false };
    }
    if (room.boardEnabled) {
      store.dispatch(
        setActionBannerError('Disable the Monopoly Board first to use Sidebar Roll Dice.')
      );
      return { ok: false };
    }
    if (!room.diceEnabled) {
      store.dispatch(
        setActionBannerError('Sidebar Roll Dice is currently disabled by the Banker.')
      );
      return { ok: false };
    }

    this.standaloneDiceRollInFlight = true;
    try {
      // Pre-generate cryptographic roll outside the transaction so retries stay side-effect free
      let die1 = 0;
      let die2 = 0;
      try {
        const apiRes = await this.callBoardApi<{
          ok: boolean;
          die1: number;
          die2: number;
          serverNowMs?: number;
        }>('/api/board/roll-standalone-dice', {
          roomCode: code,
          boardEnabled: room.boardEnabled,
          diceEnabled: room.diceEnabled,
        });
        if (
          Number.isInteger(apiRes.die1) &&
          apiRes.die1 >= 1 &&
          apiRes.die1 <= 6 &&
          Number.isInteger(apiRes.die2) &&
          apiRes.die2 >= 1 &&
          apiRes.die2 <= 6
        ) {
          die1 = apiRes.die1;
          die2 = apiRes.die2;
        }
        if (typeof apiRes.serverNowMs === 'number' && Number.isFinite(apiRes.serverNowMs)) {
          this.serverClockOffsetMs = apiRes.serverNowMs - Date.now();
          this.lastServerClockSyncAt = Date.now();
        }
      } catch (apiErr) {
        if (!(apiErr instanceof BoardServerUnavailableError)) {
          throw apiErr;
        }
      }
      if (die1 < 1 || die2 < 1) {
        die1 = secureRandomInt(1, 7);
        die2 = secureRandomInt(1, 7);
      }

      const safeName = (player.name || 'Player').trim().slice(0, 32) || 'Player';
      const safeColor = /^#[0-9A-Fa-f]{6}$/.test(player.color || '') ? player.color : '#10B981';
      const roomRef = doc(db, 'rooms', code);
      const diceRef = doc(db, 'rooms', code, 'diceState', 'current');

      let raceWinner: string | null = null;
      let committedRoll: StandaloneDiceRollEntry | null = null;

      await runTransaction(db, async (tx) => {
        const [roomSnap, diceSnap] = await Promise.all([tx.get(roomRef), tx.get(diceRef)]);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found.');
        }
        const roomData = roomSnap.data();
        if (roomData.boardEnabled) {
          throw new GameRuleError('Disable the Monopoly Board first to use Sidebar Roll Dice.');
        }
        if (!roomData.diceEnabled) {
          throw new GameRuleError('Sidebar Roll Dice is currently disabled by the Banker.');
        }

        const prev = diceSnap.exists() ? (diceSnap.data() as Record<string, unknown>) : undefined;
        const prevSeq =
          prev && Number.isFinite(Number(prev.rollSeq)) ? Number(prev.rollSeq) : 0;
        const prevPhase =
          prev && prev.turnPhase === 'ready_to_end' ? 'ready_to_end' : 'awaiting_roll';
        const prevRolledById =
          prev && typeof prev.rolledById === 'string' ? prev.rolledById : '';
        const prevName =
          prev && typeof prev.rolledByName === 'string'
            ? prev.rolledByName
            : 'Another player';

        // Guard 1: If a roll is still open (awaiting End Roll), lock out new rolls until ended
        if (prevPhase === 'ready_to_end') {
          if (prevRolledById === uid) {
            throw new GameRuleError('Click End Roll first to finish your current roll.');
          }
          raceWinner = prevName;
          return;
        }

        // Enforce optional Banker-configured turn order when enabled
        const orderEnabled = Boolean(roomData.diceOrderEnabled);
        const members: string[] = Array.isArray(roomData.memberUids)
          ? roomData.memberUids.map((m: unknown) => String(m)).filter(Boolean)
          : [];
        const rawOrder: string[] = Array.isArray(roomData.diceTurnOrder)
          ? roomData.diceTurnOrder.map((id: unknown) => String(id)).filter((id) => members.includes(id))
          : [];
        const effectiveOrder = [...rawOrder];
        for (const m of members) {
          if (!effectiveOrder.includes(m)) effectiveOrder.push(m);
        }

        if (orderEnabled && effectiveOrder.length > 0) {
          const prevNextId =
            prev && typeof prev.nextTurnPlayerId === 'string' ? prev.nextTurnPlayerId : '';
          const expectedRollerId = effectiveOrder.includes(prevNextId)
            ? prevNextId
            : effectiveOrder[0];

          if (expectedRollerId !== uid) {
            const expectedPlayer = store
              .getState()
              .room.players.find((p) => p.id === expectedRollerId);
            throw new GameRuleError(
              `It's ${expectedPlayer?.name || 'another player'}'s turn to roll right now.`
            );
          }
        }

        // Guard 2: Only report a race conflict if someone else rolled since this click started
        if (
          expectedRollSeq !== undefined &&
          prevSeq !== expectedRollSeq &&
          prevRolledById &&
          prevRolledById !== uid
        ) {
          raceWinner = prevName;
          return;
        }

        const safeDie1 = Math.max(1, Math.min(6, Math.round(die1)));
        const safeDie2 = Math.max(1, Math.min(6, Math.round(die2)));
        const nextSeq = Math.max(1, Math.round(prevSeq) + 1);
        const total = safeDie1 + safeDie2;
        const isDoubles = safeDie1 === safeDie2;
        const syncedNow = Math.max(0, Math.round(this.getSyncedNowMs()));
        const entry: StandaloneDiceRollEntry = {
          rollSeq: nextSeq,
          die1: safeDie1,
          die2: safeDie2,
          total,
          isDoubles,
          rolledById: uid,
          rolledByName: safeName,
          rolledByColor: safeColor,
          rolledAt: syncedNow,
        };

        const prevHistory: StandaloneDiceRollEntry[] =
          prev && Array.isArray(prev.recentRolls)
            ? prev.recentRolls
                .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
                .map((item) => {
                  const d1 = Math.max(1, Math.min(6, Math.round(Number(item.die1 ?? 1))));
                  const d2 = Math.max(1, Math.min(6, Math.round(Number(item.die2 ?? 1))));
                  const seq = Math.max(1, Math.round(Number(item.rollSeq ?? 0)));
                  const rawColor = typeof item.rolledByColor === 'string' ? item.rolledByColor : '';
                  const rawId = typeof item.rolledById === 'string' ? item.rolledById : '';
                  const rawName = typeof item.rolledByName === 'string' ? item.rolledByName.trim().slice(0, 32) : '';
                  return {
                    rollSeq: seq,
                    die1: d1,
                    die2: d2,
                    total: d1 + d2,
                    isDoubles: d1 === d2,
                    rolledById: rawId || uid,
                    rolledByName: rawName || 'Player',
                    rolledByColor: /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : '#10B981',
                    rolledAt: Math.max(0, Math.round(tsToMillis(item.rolledAt))),
                  };
                })
                .filter((item) => Number.isFinite(item.rollSeq) && item.rollSeq >= 1)
                .slice(0, 9)
            : [];

        const nextDiceDoc: Record<string, unknown> = {
          rollSeq: nextSeq,
          die1: safeDie1,
          die2: safeDie2,
          total,
          isDoubles,
          rolledById: uid,
          rolledByName: safeName,
          rolledByColor: safeColor,
          rolledAt: syncedNow,
          turnPhase: 'ready_to_end',
          nextTurnPlayerId: uid,
          recentRolls: [entry, ...prevHistory],
          updatedAt: serverTimestamp(),
        };

        tx.set(diceRef, nextDiceDoc);
        committedRoll = entry;
      });

      if (raceWinner !== null) {
        store.dispatch(
          pushToast({
            id: createSafeId('toast'),
            category: 'room',
            title: 'Roll in progress',
            message: `${raceWinner} is currently on their roll — wait for them to click End Roll.`,
            highlight: false,
            createdAt: Date.now(),
          })
        );
        return { ok: false, contested: true, winnerName: raceWinner };
      }

      return { ok: true, roll: committedRoll ?? undefined };
    } catch (error) {
      const errCode = (error as { code?: string })?.code;
      if (errCode === 'permission-denied') {
        try {
          const [freshRoomSnap, freshDiceSnap] = await Promise.all([
            getDocFromServer(doc(db, 'rooms', code)),
            getDocFromServer(doc(db, 'rooms', code, 'diceState', 'current')),
          ]);
          if (!freshRoomSnap.exists()) {
            store.dispatch(setActionBannerError('This room no longer exists.'));
            return { ok: false };
          }
          const fd = freshRoomSnap.data();
          const freshMembers: string[] = Array.isArray(fd.memberUids)
            ? fd.memberUids.map((m: unknown) => String(m))
            : [];
          if (!freshMembers.includes(uid)) {
            store.dispatch(setActionBannerError('You are no longer a member of this room.'));
            return { ok: false };
          }
          if (fd.boardEnabled) {
            store.dispatch(
              setActionBannerError('Disable the Monopoly Board first to use Sidebar Roll Dice.')
            );
            return { ok: false };
          }
          if (!fd.diceEnabled) {
            store.dispatch(
              setActionBannerError('Sidebar Roll Dice is currently disabled by the Banker.')
            );
            return { ok: false };
          }
          const freshDice = freshDiceSnap.exists()
            ? (freshDiceSnap.data() as Record<string, unknown>)
            : undefined;
          const freshPhase =
            freshDice && freshDice.turnPhase === 'ready_to_end' ? 'ready_to_end' : 'awaiting_roll';
          const freshRolledById =
            freshDice && typeof freshDice.rolledById === 'string' ? freshDice.rolledById : '';
          const freshRolledByName =
            freshDice && typeof freshDice.rolledByName === 'string'
              ? freshDice.rolledByName
              : 'Another player';
          if (freshPhase === 'ready_to_end') {
            if (freshRolledById === uid) {
              store.dispatch(
                setActionBannerError('Click End Roll first to finish your current roll.')
              );
              return { ok: false };
            }
            store.dispatch(
              pushToast({
                id: createSafeId('toast'),
                category: 'room',
                title: 'Roll in progress',
                message: `${freshRolledByName} is currently on their roll — wait for them to click End Roll.`,
                highlight: false,
                createdAt: Date.now(),
              })
            );
            return { ok: false, contested: true, winnerName: freshRolledByName };
          }
          if (fd.diceOrderEnabled && Array.isArray(fd.diceTurnOrder) && fd.diceTurnOrder.length > 0) {
            const freshNext =
              freshDice && typeof freshDice.nextTurnPlayerId === 'string'
                ? freshDice.nextTurnPlayerId
                : '';
            if (freshNext && freshNext !== uid && freshMembers.includes(freshNext)) {
              const expectedPlayer = store
                .getState()
                .room.players.find((p) => p.id === freshNext);
              store.dispatch(
                setActionBannerError(
                  `It's ${expectedPlayer?.name || 'another player'}'s turn to roll right now.`
                )
              );
              return { ok: false };
            }
          }
        } catch {
          // Ignore secondary diagnostic read failure
        }
        logFirestoreError(error, OperationType.WRITE, `rooms/${code}/diceState/current`);
        store.dispatch(setActionBannerError('Could not roll dice right now. Please try again.'));
        return { ok: false };
      }
      if (error instanceof GameRuleError) {
        store.dispatch(setActionBannerError(error.message));
        return { ok: false };
      }
      logFirestoreError(error, OperationType.WRITE, `rooms/${code}/diceState/current`);
      store.dispatch(setActionBannerError('Could not roll dice right now. Please try again.'));
      return { ok: false };
    } finally {
      this.standaloneDiceRollInFlight = false;
    }
  }

  public async selectBoardToken(tokenId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      if (!BOARD_TOKENS.some((t) => t.id === tokenId)) {
        throw new GameRuleError('Invalid Monopoly token selection.');
      }
      const playersSnap = await getDocs(
        query(collection(db, 'rooms', code, 'players'), limit(16))
      );
      const takenByOther = playersSnap.docs.find(
        (d) => d.id !== uid && d.data().tokenId === tokenId
      );
      if (takenByOther) {
        throw new GameRuleError(
          `${String(takenByOther.data().name || 'Another player')} already claimed that token.`
        );
      }
      await updateDoc(doc(db, 'rooms', code, 'players', uid), {
        tokenId,
        updatedAt: serverTimestamp(),
      });
    }, 'selectBoardToken');
  }

  public async rollBoardDice(): Promise<DiceRollRecord | null> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      store.dispatch(setActionBannerError('No active room session.'));
      return null;
    }

    const state = store.getState();
    const room = state.room;
    const board = state.board.gameState;
    const player = room.players.find((p) => p.id === uid);
    if (!room.boardEnabled || !board || !player) {
      store.dispatch(setActionBannerError('Board is not ready yet.'));
      return null;
    }
    if (player.isBankrupt) {
      store.dispatch(setActionBannerError('Bankrupt players cannot roll the dice.'));
      return null;
    }
    if (board.currentTurnPlayerId !== uid) {
      store.dispatch(setActionBannerError('Wait for your turn before rolling the dice.'));
      return null;
    }
    if (board.turnPhase !== 'awaiting_roll') {
      store.dispatch(setActionBannerError('Dice were already rolled this turn.'));
      return null;
    }

    store.dispatch(setBoardRolling(true));
    let apiRollSucceeded = false;
    try {
      let roll: DiceRollRecord;
      let nextPhase: TurnPhase;
      let serverConsecutiveDoubles: number | null = null;
      let serverTripleDoubles = false;
      const prevDoublesState = getSharedDoublesState(board);
      const prevClientDoubles = Math.max(0, Math.min(2, prevDoublesState.doublesCount));

      try {
        const apiRes = await this.callBoardApi<{
          ok: boolean;
          nextPhase: TurnPhase;
          consecutiveDoubles?: number;
          doublesCount?: number;
          lastRollWasDouble?: boolean;
          tripleDoublesJail?: boolean;
          roll: DiceRollRecord;
        }>('/api/board/roll-dice', {
          roomCode: code,
          expectedTurnSeq: board.turnSeq,
          currentTurnPlayerId: board.currentTurnPlayerId,
          currentPosition: player.boardPosition ?? 0,
          inJail: Boolean(player.inJail),
          isBankrupt: Boolean(player.isBankrupt),
          turnOrder: board.turnOrder,
          turnPhase: board.turnPhase,
          boardEnabled: room.boardEnabled,
          playerName: player.name,
          consecutiveDoubles: prevClientDoubles,
          doublesCount: prevClientDoubles,
          lastRollWasDouble: prevDoublesState.lastRollWasDouble,
        });
        roll = apiRes.roll;
        nextPhase = apiRes.nextPhase;
        const apiDoubles =
          typeof apiRes.doublesCount === 'number'
            ? apiRes.doublesCount
            : typeof apiRes.consecutiveDoubles === 'number'
              ? apiRes.consecutiveDoubles
              : null;
        if (apiDoubles !== null) {
          serverConsecutiveDoubles = Math.max(0, Math.min(3, Math.round(apiDoubles)));
        }
        serverTripleDoubles = Boolean(apiRes.tripleDoublesJail);
        apiRollSucceeded = true;
      } catch (apiErr) {
        if (!(apiErr instanceof BoardServerUnavailableError)) {
          throw apiErr;
        }
        // Fallback when /api/board/* is unavailable (e.g. static/shared preview returning 405)
        const die1 = secureRandomInt(1, 7);
        const die2 = secureRandomInt(1, 7);
        const total = die1 + die2;
        const isDoubles = die1 === die2;
        const wasInJail = Boolean(player.inJail);
        const fromPos = Number(player.boardPosition ?? 0);
        const safeFromPos =
          Number.isInteger(fromPos) && fromPos >= 0 && fromPos <= 39 ? fromPos : 0;

        let effectiveFrom = safeFromPos;
        let rawLanding = (safeFromPos + total) % 40;
        let landedSpace = MONOPOLY_GLOBAL_SPACES[rawLanding] ?? MONOPOLY_GLOBAL_SPACES[0];
        let sentToJail = landedSpace.type === 'corner_go_to_jail';
        let passedGo = !sentToJail && safeFromPos + total >= 40;
        let toPosition = sentToJail ? 10 : rawLanding;
        let freedFromJail = false;
        let stayedInJail = false;

        if (wasInJail) {
          effectiveFrom = 10;
          if (isDoubles) {
            freedFromJail = true;
            rawLanding = (10 + total) % 40;
            landedSpace = MONOPOLY_GLOBAL_SPACES[rawLanding] ?? MONOPOLY_GLOBAL_SPACES[0];
            sentToJail = landedSpace.type === 'corner_go_to_jail';
            passedGo = false;
            toPosition = sentToJail ? 10 : rawLanding;
            if (sentToJail) freedFromJail = false;
          } else {
            stayedInJail = true;
            sentToJail = false;
            passedGo = false;
            rawLanding = 10;
            toPosition = 10;
            landedSpace = MONOPOLY_GLOBAL_SPACES[10] ?? MONOPOLY_GLOBAL_SPACES[0];
          }
        }

        let nextDoubles = 0;
        if (!wasInJail && isDoubles) {
          const candidate = prevClientDoubles + 1;
          if (candidate >= 3) {
            serverTripleDoubles = true;
            sentToJail = true;
            passedGo = false;
            toPosition = 10;
            nextDoubles = 0;
          } else {
            nextDoubles = candidate;
          }
        }
        serverConsecutiveDoubles = nextDoubles;

        nextPhase =
          !stayedInJail &&
          !sentToJail &&
          (landedSpace.type === 'chance' || landedSpace.type === 'community_chest')
            ? 'awaiting_card'
            : !wasInJail && !sentToJail && nextDoubles >= 1
              ? 'awaiting_roll'
              : 'ready_to_end';

        roll = {
          rollId: createSafeId('roll'),
          die1,
          die2,
          total,
          isDoubles,
          rolledById: uid,
          rolledByName: (player.name || 'Player').slice(0, 32),
          fromPosition: effectiveFrom,
          toPosition,
          passedGo,
          sentToJail,
          freedFromJail,
          stayedInJail,
          landedSpaceIndex: rawLanding,
          landedSpaceName: landedSpace.name,
          landedSpaceType: landedSpace.type,
          signature: 'client_verified',
          rolledAt: Date.now(),
        };
      }

      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const landedSpaceConfig = MONOPOLY_GLOBAL_SPACES[roll.landedSpaceIndex];
      const landedSpaceRef =
        !roll.stayedInJail && !roll.sentToJail && landedSpaceConfig?.defaultDeed
          ? doc(db, 'rooms', code, 'boardSpaces', landedSpaceConfig.id)
          : null;

      await runTransaction(db, async (tx) => {
        const [roomSnap, playerSnap, bsSnap, landedSpaceSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(playerRef),
          tx.get(boardStateRef),
          landedSpaceRef ? tx.get(landedSpaceRef) : Promise.resolve(null),
        ]);
        if (!roomSnap.exists() || !playerSnap.exists() || !bsSnap.exists()) {
          throw new GameRuleError('Board state not found.');
        }
        const playerData = playerSnap.data();
        if (playerData.isBankrupt) {
          throw new GameRuleError('Bankrupt players cannot roll the dice.');
        }
        const bsData = bsSnap.data();
        if (bsData.currentTurnPlayerId !== uid) {
          throw new GameRuleError('Turn changed before roll completed.');
        }
        if (Number(bsData.turnSeq ?? 1) !== board.turnSeq) {
          throw new GameRuleError('Turn state changed. Please try again.');
        }
        if (bsData.turnPhase !== 'awaiting_roll') {
          throw new GameRuleError('Dice were already rolled this turn.');
        }

        const wasInJailTx = Boolean(playerData.inJail);
        const prevTxDoublesState = getSharedDoublesState(bsData as Partial<BoardGameState>);
        const prevTxDoubles = Math.max(0, Math.min(2, prevTxDoublesState.doublesCount));
        let finalConsecutiveDoubles = 0;
        let finalLastRollWasDouble = false;
        let finalTripleDoublesJail = serverTripleDoubles;
        if (!wasInJailTx && roll.isDoubles) {
          if (serverConsecutiveDoubles !== null) {
            finalConsecutiveDoubles = serverConsecutiveDoubles;
            finalLastRollWasDouble = !serverTripleDoubles && finalConsecutiveDoubles >= 1 && finalConsecutiveDoubles < 3;
          } else if (prevTxDoubles + 1 >= 3) {
            finalTripleDoublesJail = true;
            finalConsecutiveDoubles = 0;
            finalLastRollWasDouble = false;
          } else {
            finalConsecutiveDoubles = prevTxDoubles + 1;
            finalLastRollWasDouble = true;
          }
        }
        const effectiveSentToJail = Boolean(roll.sentToJail || finalTripleDoublesJail);
        const effectiveToPos = effectiveSentToJail ? 10 : roll.toPosition;
        const effectivePassedGo = effectiveSentToJail ? false : roll.passedGo;

        const roomData = roomSnap.data();
        const rollSettings = roomData.settings as RoomSettings;
        const liveOverrides = store.getState().board.spaceOverrides;
        const landedSnapName =
          landedSpaceSnap && landedSpaceSnap.exists() && typeof landedSpaceSnap.data().name === 'string'
            ? landedSpaceSnap.data().name.trim()
            : undefined;
        const liveLandedSpaceName =
          landedSnapName ||
          resolveLiveSpaceName(roll.landedSpaceIndex, liveOverrides, rollSettings);
        const effectiveRoll: DiceRollRecord = {
          ...roll,
          toPosition: effectiveToPos,
          sentToJail: effectiveSentToJail,
          passedGo: effectivePassedGo,
          landedSpaceName: liveLandedSpaceName,
        };

        let pendingLandingAction: PendingLandingAction | null = null;
        let resolvedPhase: TurnPhase = nextPhase;
        if (effectiveSentToJail) {
          resolvedPhase = 'ready_to_end';
          finalConsecutiveDoubles = 0;
          finalLastRollWasDouble = false;
        } else if (landedSpaceRef && landedSpaceConfig?.defaultDeed && !roll.stayedInJail) {
          const spaceData = landedSpaceSnap && landedSpaceSnap.exists() ? landedSpaceSnap.data() : null;
          const isUnowned =
            !spaceData || spaceData.ownershipStatus === 'unowned' || !spaceData.ownerId;
          if (isUnowned) {
            resolvedPhase = 'awaiting_purchase_decision';
          } else if (
            spaceData.ownershipStatus === 'owned' &&
            typeof spaceData.ownerId === 'string' &&
            spaceData.ownerId &&
            spaceData.ownerId !== uid
          ) {
            // Merge live space snapshot into current overrides for accurate rent calculation
            const overridesCopy: Record<number, BoardSpaceOverride> = {
              ...liveOverrides,
              [landedSpaceConfig.index]: {
                ...(liveOverrides[landedSpaceConfig.index] ?? {}),
                name: typeof spaceData.name === 'string' ? spaceData.name : landedSpaceConfig.name,
                colorHex:
                  typeof spaceData.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(spaceData.colorHex)
                    ? spaceData.colorHex
                    : undefined,
                purchasePrice: Number(spaceData.purchasePrice ?? 0),
                mortgageValue: Number(spaceData.mortgageValue ?? 0),
                baseRent: Number(spaceData.baseRent ?? 0),
                rent1House: Number(spaceData.rent1House ?? 0),
                rent2Houses: Number(spaceData.rent2Houses ?? 0),
                rent3Houses: Number(spaceData.rent3Houses ?? 0),
                rent4Houses: Number(spaceData.rent4Houses ?? 0),
                rentHotel: Number(spaceData.rentHotel ?? 0),
                houseCost: Number(spaceData.houseCost ?? 0),
                hotelCost: Number(spaceData.hotelCost ?? 0),
                ownerId: spaceData.ownerId,
                ownerName: typeof spaceData.ownerName === 'string' ? spaceData.ownerName : 'Owner',
                ownershipStatus: 'owned',
                houses: Boolean(spaceData.hasHotel) ? 0 : Math.max(0, Math.min(4, Math.round(Number(spaceData.houses ?? 0)))),
                hasHotel: Boolean(spaceData.hasHotel),
                configStatus: spaceData.configStatus === 'configured' ? 'configured' : 'placeholder',
              },
            };
            const rentCalc = calculatePropertyRentForOwner(
              landedSpaceConfig.index,
              spaceData.ownerId,
              overridesCopy,
              roll.total
            );
            if (rentCalc && rentCalc.amount > 0) {
              pendingLandingAction = {
                actionId: createSafeId('land'),
                type: 'rent',
                playerId: uid,
                spaceIndex: landedSpaceConfig.index,
                propertyName: rentCalc.deed.propertyName.slice(0, 48),
                amount: rentCalc.amount,
                ownerId: spaceData.ownerId,
                ownerName: String(spaceData.ownerName || 'Owner').slice(0, 40),
                resolved: false,
              };
              resolvedPhase = 'ready_to_end';
            } else if (!wasInJailTx && finalLastRollWasDouble && finalConsecutiveDoubles >= 1) {
              resolvedPhase = 'awaiting_roll';
            } else {
              resolvedPhase = 'ready_to_end';
            }
          } else if (!wasInJailTx && finalLastRollWasDouble && finalConsecutiveDoubles >= 1) {
            resolvedPhase = 'awaiting_roll';
          } else {
            resolvedPhase = 'ready_to_end';
          }
        } else if (!roll.stayedInJail && landedSpaceConfig?.type === 'tax') {
          const taxOverride = liveOverrides[landedSpaceConfig.index];
          const taxAmt = Math.max(0, Math.round(getSpaceTaxAmount(landedSpaceConfig, taxOverride)));
          if (taxAmt > 0) {
            pendingLandingAction = {
              actionId: createSafeId('land'),
              type: 'tax',
              playerId: uid,
              spaceIndex: landedSpaceConfig.index,
              propertyName: (taxOverride?.name || landedSpaceConfig.name).slice(0, 48),
              amount: taxAmt,
              resolved: false,
            };
            resolvedPhase = 'ready_to_end';
          } else if (!wasInJailTx && finalLastRollWasDouble && finalConsecutiveDoubles >= 1) {
            resolvedPhase = 'awaiting_roll';
          } else {
            resolvedPhase = 'ready_to_end';
          }
        } else if (
          !roll.stayedInJail &&
          !wasInJailTx &&
          finalLastRollWasDouble &&
          finalConsecutiveDoubles >= 1 &&
          resolvedPhase !== 'awaiting_card'
        ) {
          resolvedPhase = 'awaiting_roll';
        }

        const prevLog: BoardActivityEntry[] = Array.isArray(bsData.activityLog)
          ? bsData.activityLog
          : [];
        const moveText = roll.stayedInJail
          ? `${player.name} rolled ${roll.die1}+${roll.die2} (not doubles) and remains in Jail.`
          : roll.freedFromJail
            ? `${player.name} rolled doubles (${roll.die1}+${roll.die2}) to escape Jail → ${liveLandedSpaceName}.`
            : finalTripleDoublesJail
              ? `${player.name} rolled 3rd consecutive doubles (${roll.die1}+${roll.die2}) and was sent to Jail!`
              : effectiveSentToJail
                ? `${player.name} rolled ${roll.die1}+${roll.die2} (${roll.total}) and was sent to Jail.`
                : `${player.name} rolled ${roll.die1}+${roll.die2} (${roll.total}) → ${liveLandedSpaceName}${effectivePassedGo ? ' (Passed GO)' : ''}${finalConsecutiveDoubles >= 1 ? ' · Doubles! Roll again' : ''}.`;
        const entry: BoardActivityEntry = {
          id: createSafeId('act'),
          actorId: uid,
          actorName: player.name,
          summary: moveText.slice(0, 160),
          kind: 'roll',
          spaceIndex: effectiveToPos,
          createdAt: Date.now(),
        };

        const rollCurr = rollSettings?.currencySymbol || '$';
        const configuredPassGo = Math.max(0, Math.round(Number(rollSettings?.passGoAmount ?? 2000)));
        const actualGoPayout =
          effectivePassedGo && configuredPassGo > 0
            ? rollSettings?.unlimitedBank
              ? configuredPassGo
              : Math.min(configuredPassGo, Math.max(0, Number(roomData.bankBalance ?? 0)))
            : 0;
        const prevPlayerBalance = Number(playerData.balance ?? 0);

        const playerUpdatePayload: Record<string, unknown> = {
          boardPosition: effectiveToPos,
          inJail: effectiveSentToJail
            ? true
            : roll.freedFromJail
              ? false
              : Boolean(playerData.inJail),
          jailAttempts: effectiveSentToJail || roll.freedFromJail
            ? 0
            : roll.stayedInJail
              ? clampJailAttempts(Number(playerData.jailAttempts ?? 0) + 1)
              : clampJailAttempts(playerData.jailAttempts),
          updatedAt: serverTimestamp(),
        };
        if (actualGoPayout > 0) {
          playerUpdatePayload.balance = prevPlayerBalance + actualGoPayout;
        }
        tx.update(playerRef, playerUpdatePayload);

        if (actualGoPayout > 0) {
          if (!rollSettings?.unlimitedBank) {
            tx.update(roomRef, {
              bankBalance: Math.max(0, Number(roomData.bankBalance ?? 0) - actualGoPayout),
              updatedAt: serverTimestamp(),
            });
          }
          const passGoTxId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', passGoTxId), {
            id: passGoTxId,
            type: 'pass_go',
            fromId: 'BANK',
            fromName: 'Bank',
            toId: uid,
            toName: String(playerData.name || player.name).slice(0, 40),
            amount: actualGoPayout,
            note: 'Passed GO',
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
          const passGoNtfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', passGoNtfId),
            buildNotificationDoc({
              id: passGoNtfId,
              category: 'bank_payout',
              title: 'Pass GO Payout',
              message: `${player.name} passed GO and collected ${formatMoneySimple(rollCurr, actualGoPayout)} from the Bank.`,
              amount: actualGoPayout,
              highlight: true,
              createdBy: uid,
            })
          );
        }

        tx.update(boardStateRef, {
          lastRoll: effectiveRoll,
          turnPhase: resolvedPhase,
          consecutiveDoubles: finalConsecutiveDoubles,
          doublesCount: finalConsecutiveDoubles,
          lastRollWasDouble: finalLastRollWasDouble,
          pendingLandingAction: pendingLandingAction ?? deleteField(),
          activeAuction: deleteField(),
          activityLog: [entry, ...prevLog].slice(0, 25),
          updatedAt: serverTimestamp(),
        });

        if (finalTripleDoublesJail) {
          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: '3 Doubles — Go to Jail',
              message: `${player.name} rolled doubles 3 times in a row (${roll.die1}+${roll.die2}) and went straight to Jail!`,
              highlight: true,
              createdBy: uid,
            })
          );
        } else if (effectiveSentToJail) {
          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Go to Jail',
              message: `${player.name} landed on Go To Jail and moved directly to Jail.`,
              highlight: true,
              createdBy: uid,
            })
          );
        } else if (roll.freedFromJail) {
          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Escaped Jail',
              message: `${player.name} rolled doubles (${roll.die1}+${roll.die2}) to leave Jail.`,
              highlight: false,
              createdBy: uid,
            })
          );
        }
        roll = effectiveRoll;
      });

      return roll;
    } catch (error) {
      if (apiRollSucceeded) {
        void this.callBoardApi('/api/board/rollback-turn', {
          roomCode: code,
          turnSeq: board.turnSeq,
          currentTurnPlayerId: board.currentTurnPlayerId,
          turnPhase: board.turnPhase,
          turnOrder: board.turnOrder,
          bankerId: room.bankerId,
          ownerUid: room.ownerUid,
        }).catch(() => {});
      }
      if (error instanceof GameRuleError) {
        store.dispatch(setActionBannerError(error.message));
        return null;
      }
      store.dispatch(setActionBannerError(this.extractFriendlyErrorMessage(error)));
      logFirestoreError(error, OperationType.WRITE, `rooms/${code}/rollBoardDice`);
      return null;
    } finally {
      store.dispatch(setBoardRolling(false));
    }
  }

  public async drawBoardCard(deck: CardDeckType, spaceIndex: number): Promise<DrawnCardState | null> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      store.dispatch(setActionBannerError('No active room session.'));
      return null;
    }

    const state = store.getState();
    const room = state.room;
    const board = state.board.gameState;
    const customCards = state.board.customCards;
    const player = room.players.find((p) => p.id === uid);
    if (!board || !player) return null;

    if (board.currentTurnPlayerId !== uid) {
      store.dispatch(setActionBannerError('Only the active turn player can draw a card.'));
      return null;
    }

    const mergedDeck = customCards.filter((c) => c.deck === deck);
    const cardsPayload =
      mergedDeck.length > 0
        ? mergedDeck
        : deck === 'chance'
          ? DEFAULT_CHANCE_CARDS
          : DEFAULT_COMMUNITY_CHEST_CARDS;

    store.dispatch(setBoardDrawingCard(true));
    let apiDrawSucceeded = false;
    try {
      let drawn: DrawnCardState;
      let nextPhase: TurnPhase;

      try {
        const apiRes = await this.callBoardApi<{
          ok: boolean;
          nextPhase: TurnPhase;
          drawId: string;
          deck: CardDeckType;
          spaceIndex: number;
          card: BoardCard;
          drawnAt: number;
        }>('/api/board/draw-card', {
          roomCode: code,
          deck,
          spaceIndex,
          expectedTurnSeq: board.turnSeq,
          currentTurnPlayerId: board.currentTurnPlayerId,
          turnOrder: board.turnOrder,
          cards: cardsPayload,
        });

        nextPhase = apiRes.nextPhase;
        drawn = {
          drawId: apiRes.drawId,
          deck: apiRes.deck,
          card: apiRes.card,
          drawnById: uid,
          drawnByName: player.name,
          spaceIndex: apiRes.spaceIndex,
          drawnAt: apiRes.drawnAt,
        };
        apiDrawSucceeded = true;
      } catch (apiErr) {
        if (!(apiErr instanceof BoardServerUnavailableError)) {
          throw apiErr;
        }
        const picked = cardsPayload[secureRandomInt(0, cardsPayload.length)];
        const safeSpace =
          Number.isInteger(spaceIndex) && spaceIndex >= 0 && spaceIndex <= 39 ? spaceIndex : 0;
        nextPhase = 'ready_to_end';
        drawn = {
          drawId: createSafeId('card'),
          deck,
          card: picked,
          drawnById: uid,
          drawnByName: player.name,
          spaceIndex: safeSpace,
          drawnAt: Date.now(),
        };
      }

      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const playerRef = doc(db, 'rooms', code, 'players', uid);

      await runTransaction(db, async (tx) => {
        const [bsSnap, playerSnap] = await Promise.all([
          tx.get(boardStateRef),
          tx.get(playerRef),
        ]);
        if (!bsSnap.exists() || !playerSnap.exists()) {
          throw new GameRuleError('Board state not found.');
        }
        const bsData = bsSnap.data();
        if (bsData.currentTurnPlayerId !== uid) {
          throw new GameRuleError('Only the active turn player can draw a card.');
        }
        if (Number(bsData.turnSeq ?? 1) !== board.turnSeq) {
          throw new GameRuleError('Turn state changed. Please try again.');
        }
        if (bsData.turnPhase !== 'awaiting_card') {
          throw new GameRuleError('No card draw is pending on this turn.');
        }

        const prevLog: BoardActivityEntry[] = Array.isArray(bsData.activityLog)
          ? bsData.activityLog
          : [];
        const deckLabel = resolveDeckLabel(drawn.deck, room.settings);
        const entry: BoardActivityEntry = {
          id: createSafeId('act'),
          actorId: uid,
          actorName: player.name,
          summary: `${player.name} drew ${deckLabel}: "${drawn.card.title}".`.slice(0, 160),
          kind: 'card',
          spaceIndex: drawn.spaceIndex,
          deck: drawn.deck,
          createdAt: Date.now(),
        };

        const prevDoublesState = getSharedDoublesState(bsData as Partial<BoardGameState>);
        const prevDoubles = Math.max(0, Math.min(2, prevDoublesState.doublesCount));
        tx.update(boardStateRef, {
          activeCard: drawn,
          pendingCard: drawn,
          turnPhase: nextPhase,
          consecutiveDoubles: prevDoubles,
          doublesCount: prevDoubles,
          lastRollWasDouble: prevDoublesState.lastRollWasDouble,
          activityLog: [entry, ...prevLog].slice(0, 25),
          updatedAt: serverTimestamp(),
        });
      });

      return drawn;
    } catch (error) {
      if (apiDrawSucceeded) {
        void this.callBoardApi('/api/board/rollback-turn', {
          roomCode: code,
          turnSeq: board.turnSeq,
          currentTurnPlayerId: board.currentTurnPlayerId,
          turnPhase: board.turnPhase,
          turnOrder: board.turnOrder,
          bankerId: room.bankerId,
          ownerUid: room.ownerUid,
        }).catch(() => {});
      }
      if (error instanceof GameRuleError) {
        store.dispatch(setActionBannerError(error.message));
        return null;
      }
      store.dispatch(setActionBannerError(this.extractFriendlyErrorMessage(error)));
      logFirestoreError(error, OperationType.WRITE, `rooms/${code}/drawBoardCard`);
      return null;
    } finally {
      store.dispatch(setBoardDrawingCard(false));
    }
  }

  public async dismissBoardCard(): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const stateSnapshot = store.getState();
      const activeCard =
        stateSnapshot.board.gameState?.pendingCard ?? stateSnapshot.board.gameState?.activeCard;

      // Pre-fetch boardSpaces & players list for any automated card effects (repairs, peer payments, move-to-property)
      const [spacesSnap, playersSnap] = await Promise.all([
        getDocs(query(collection(db, 'rooms', code, 'boardSpaces'), limit(40))),
        getDocs(query(collection(db, 'rooms', code, 'players'), limit(16))),
      ]);
      const otherPlayerIds = activeCard
        ? playersSnap.docs
            .filter((d) => d.id !== activeCard.drawnById && !d.data().isBankrupt)
            .map((d) => d.id)
        : [];

      const spaceOverridesByIdx: Record<number, BoardSpaceOverride> = {};
      for (const s of spacesSnap.docs) {
        const d = s.data();
        const idx = Number(d.index);
        if (!Number.isInteger(idx) || idx < 0 || idx > 39) continue;
        spaceOverridesByIdx[idx] = {
          name: typeof d.name === 'string' ? d.name : undefined,
          purchasePrice: Number(d.purchasePrice ?? 0),
          mortgageValue: Number(d.mortgageValue ?? 0),
          baseRent: Number(d.baseRent ?? 0),
          rent1House: Number(d.rent1House ?? 0),
          rent2Houses: Number(d.rent2Houses ?? 0),
          rent3Houses: Number(d.rent3Houses ?? 0),
          rent4Houses: Number(d.rent4Houses ?? 0),
          rentHotel: Number(d.rentHotel ?? 0),
          houseCost: Number(d.houseCost ?? 0),
          hotelCost: Number(d.hotelCost ?? 0),
          ownerId: typeof d.ownerId === 'string' && d.ownerId ? d.ownerId : null,
          ownerName: typeof d.ownerName === 'string' && d.ownerName ? d.ownerName : null,
          ownershipStatus:
            d.ownershipStatus === 'owned' || d.ownershipStatus === 'mortgaged'
              ? d.ownershipStatus
              : 'unowned',
          houses: Boolean(d.hasHotel) ? 0 : Math.max(0, Math.min(4, Math.round(Number(d.houses ?? 0)))),
          hasHotel: Boolean(d.hasHotel),
          configStatus: d.configStatus === 'configured' ? 'configured' : 'placeholder',
        };
      }

      let cardErrorBanner: string | null = null;

      await runTransaction(db, async (tx) => {
        const [roomSnap, bsSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(boardStateRef),
        ]);
        if (!roomSnap.exists() || !bsSnap.exists()) return;
        const roomData = roomSnap.data();
        const bsData = bsSnap.data();
        const currentCard = (bsData.pendingCard ?? bsData.activeCard) as DrawnCardState | undefined;
        if (!currentCard) return;

        const isBanker = roomData.ownerUid ? roomData.ownerUid === uid : roomData.bankerId === uid;
        if (currentCard.drawnById !== uid && !isBanker) {
          throw new GameRuleError('Only the player who drew this card or the Banker can continue.');
        }

        const actorId = currentCard.drawnById;
        const actorRef = doc(db, 'rooms', code, 'players', actorId);
        const otherRefs = otherPlayerIds.map((pid) => ({
          id: pid,
          ref: doc(db, 'rooms', code, 'players', pid),
        }));

        // Read actor and all active other players BEFORE any writes
        const [preActorSnap, ...otherSnaps] = await Promise.all([
          tx.get(actorRef),
          ...otherRefs.map((entry) => tx.get(entry.ref)),
        ]);

        const actorData = preActorSnap.exists() ? preActorSnap.data() : null;
        if (!actorData) {
          tx.update(boardStateRef, {
            activeCard: deleteField(),
            pendingCard: deleteField(),
            turnPhase: 'ready_to_end',
            updatedAt: serverTimestamp(),
          });
          return;
        }

        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const passGoAmount = Math.max(0, Math.round(Number(settings.passGoAmount ?? 2000)));

        // Count actor's owned buildings from latest space overrides snapshot
        let ownedHouses = 0;
        let ownedHotels = 0;
        for (const s of spacesSnap.docs) {
          const sd = s.data();
          if (sd.ownerId === actorId) {
            if (sd.hasHotel) ownedHotels += 1;
            else ownedHouses += Math.max(0, Math.round(Number(sd.houses ?? 0)));
          }
        }

        const otherPlayers = otherRefs
          .map((entry, idx) => {
            const snap = otherSnaps[idx];
            if (!snap || !snap.exists()) return null;
            const d = snap.data();
            if (d.isBankrupt) return null;
            return {
              id: entry.id,
              name: String(d.name || 'Player').slice(0, 40),
              balance: Number(d.balance ?? 0),
            };
          })
          .filter((p): p is { id: string; name: string; balance: number } => Boolean(p));

        const themeSpaces = buildThemeSpaces(spaceOverridesByIdx, settings);
        const execution = executeCardAction(
          currentCard.card,
          {
            id: actorId,
            name: String(actorData.name || currentCard.drawnByName || 'Player').slice(0, 40),
            balance: Number(actorData.balance ?? 0),
            boardPosition: Number(actorData.boardPosition ?? 0),
            inJail: Boolean(actorData.inJail),
            jailAttempts: clampJailAttempts(actorData.jailAttempts),
            jailFreeCards: Math.max(0, Math.round(Number(actorData.jailFreeCards ?? 0))),
          },
          {
            spaces: themeSpaces,
            currencySymbol: curr,
            passGoAmount,
            otherPlayers,
            spaceOverrides: spaceOverridesByIdx,
            ownedBuildings: { houses: ownedHouses, hotels: ownedHotels },
            consecutiveDoubles: Math.max(
              0,
              Math.min(2, getSharedDoublesState(bsData as Partial<BoardGameState>).doublesCount)
            ),
            lastRoll: (bsData.lastRoll as DiceRollRecord | undefined) ?? null,
            devLabels: getDevelopmentLabels(settings),
          }
        );

        if (!execution.ok && execution.error) {
          cardErrorBanner = execution.error;
        }

        // Write actor updates (only changed fields, respecting firestore.rules)
        const jailStateChanged = execution.nextInJail !== Boolean(actorData.inJail);
        if (
          execution.balanceChanged ||
          execution.positionChanged ||
          jailStateChanged ||
          execution.jailFreeChanged
        ) {
          const playerUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
          if (execution.balanceChanged) {
            playerUpdate.balance = execution.nextBalance;
          }
          if (execution.positionChanged || jailStateChanged) {
            playerUpdate.boardPosition = execution.nextPosition;
            playerUpdate.inJail = execution.nextInJail;
            playerUpdate.jailAttempts = execution.nextJailAttempts;
          }
          if (execution.jailFreeChanged) {
            playerUpdate.jailFreeCards = execution.nextJailFreeCards;
          }
          tx.update(actorRef, playerUpdate);
        }

        // Write peer player balance updates
        const otherRefMap = new Map(otherRefs.map((entry) => [entry.id, entry.ref]));
        for (const peerUpdate of execution.peerBalanceUpdates) {
          const pRef = otherRefMap.get(peerUpdate.playerId);
          if (!pRef) continue;
          tx.update(pRef, {
            balance: peerUpdate.newBalance,
            updatedAt: serverTimestamp(),
          });
        }

        // Write Bank balance delta if finite bank
        if (execution.bankDelta !== 0 && !settings.unlimitedBank) {
          const nextBank = Math.max(0, Math.round(Number(roomData.bankBalance ?? 0) + execution.bankDelta));
          tx.update(roomRef, {
            bankBalance: nextBank,
            updatedAt: serverTimestamp(),
          });
        }

        // Write transactions
        for (const tr of execution.transactions) {
          if (tr.amount <= 0) continue;
          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: tr.type,
            fromId: tr.fromId,
            fromName: tr.fromName.slice(0, 40),
            toId: tr.toId,
            toName: tr.toName.slice(0, 40),
            amount: Math.round(tr.amount),
            note: tr.note.slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        // Write notifications (title strictly <= 60 chars, message <= 200 chars)
        for (const ntf of execution.notifications) {
          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: ntf.category,
              title: ntf.title.slice(0, 60),
              message: ntf.message.slice(0, 200),
              amount: ntf.amount,
              highlight: ntf.highlight,
              createdBy: uid,
            })
          );
        }

        const prevLog: BoardActivityEntry[] = Array.isArray(bsData.activityLog)
          ? bsData.activityLog
          : [];
        const cardRentShortfall =
          execution.rentTriggered && execution.rentTriggered.paid < execution.rentTriggered.owed
            ? execution.rentTriggered.owed - execution.rentTriggered.paid
            : 0;
        const cardPendingLanding: PendingLandingAction | null =
          cardRentShortfall > 0 && execution.rentTriggered
            ? {
                actionId: createSafeId('land'),
                type: 'rent',
                playerId: actorId,
                spaceIndex: execution.rentTriggered.spaceIndex,
                propertyName: execution.rentTriggered.propertyName.slice(0, 48),
                amount: Math.round(cardRentShortfall),
                ownerId: execution.rentTriggered.ownerId,
                ownerName: execution.rentTriggered.ownerName.slice(0, 40),
                resolved: false,
              }
            : null;
        const nextDoublesCount = execution.nextInJail ? 0 : execution.nextConsecutiveDoubles;
        const nextLastWasDouble = !execution.nextInJail && nextDoublesCount >= 1 && nextDoublesCount < 3;
        const boardUpdate: Record<string, unknown> = {
          activeCard: deleteField(),
          pendingCard: deleteField(),
          pendingLandingAction: cardPendingLanding ?? deleteField(),
          turnPhase: cardPendingLanding
            ? 'ready_to_end'
            : execution.nextInJail
              ? 'ready_to_end'
              : nextLastWasDouble
                ? 'awaiting_roll'
                : execution.nextTurnPhase,
          consecutiveDoubles: nextDoublesCount,
          doublesCount: nextDoublesCount,
          lastRollWasDouble: nextLastWasDouble,
          updatedAt: serverTimestamp(),
        };
        if (execution.nextLastRoll && execution.positionChanged) {
          boardUpdate.lastRoll = execution.nextLastRoll;
        }
        if (execution.summary) {
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId,
            actorName: String(actorData.name || currentCard.drawnByName || 'Player').slice(0, 40),
            summary: execution.summary.slice(0, 160),
            kind: execution.activityKind,
            ...(execution.targetSpaceIndex !== undefined
              ? { spaceIndex: execution.targetSpaceIndex }
              : typeof currentCard.spaceIndex === 'number'
                ? { spaceIndex: currentCard.spaceIndex }
                : {}),
            deck: currentCard.deck,
            createdAt: Date.now(),
          };
          boardUpdate.activityLog = [entry, ...prevLog].slice(0, 25);
        }
        tx.update(boardStateRef, boardUpdate);
      });

      if (cardErrorBanner) {
        store.dispatch(setActionBannerError(cardErrorBanner));
      }
    }, 'dismissBoardCard');
  }

  public async endBoardTurn(isBankerOverride = false): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const state = store.getState();
      const board = state.board.gameState;
      const room = state.room;
      if (!board) throw new GameRuleError('Board state not initialized.');

      const hasPendingCard = Boolean(board.pendingCard || board.activeCard);
      const hasUnresolvedLanding = Boolean(
        board.pendingLandingAction &&
          !board.pendingLandingAction.resolved &&
          board.pendingLandingAction.playerId === board.currentTurnPlayerId
      );

      if (!isBankerOverride) {
        if (hasPendingCard) {
          throw new GameRuleError('Apply your pending Action Card before ending your turn.');
        }
        if (hasUnresolvedLanding) {
          throw new GameRuleError(
            board.pendingLandingAction?.type === 'tax'
              ? 'Pay your tax to the Bank before ending your turn.'
              : 'Pay the rent owed before ending your turn.'
          );
        }
        if (board.turnPhase === 'awaiting_purchase_decision') {
          throw new GameRuleError('Buy the landed property or decline it to start the auction first.');
        }
        if (board.turnPhase === 'auction_active' || Boolean(state.board.activeAuction)) {
          throw new GameRuleError('Wait for the active property auction to finish before ending your turn.');
        }
      }

      const validOrder = board.turnOrder.filter((id) =>
        room.players.some((p) => p.id === id && !p.isBankrupt)
      );
      const effectiveOrder =
        validOrder.length > 0 ? validOrder : room.players.map((p) => p.id);

      const doublesInfo = getSharedDoublesState(board);
      const currentPlayerObj = room.players.find((p) => p.id === board.currentTurnPlayerId);
      const keepSamePlayerForDoubles =
        !isBankerOverride &&
        doublesInfo.canRollAgain &&
        !Boolean(currentPlayerObj?.inJail) &&
        !hasPendingCard &&
        !hasUnresolvedLanding;

      let nextTurnPlayerId: string;
      let nextTurnSeq: number;
      let nextPhase: TurnPhase;
      let apiEndSucceeded = false;

      try {
        const apiRes = await this.callBoardApi<{
          ok: boolean;
          nextTurnPlayerId: string;
          nextTurnSeq: number;
          nextPhase: TurnPhase;
        }>('/api/board/end-turn', {
          roomCode: code,
          expectedTurnSeq: board.turnSeq,
          currentTurnPlayerId: board.currentTurnPlayerId,
          turnOrder: effectiveOrder,
          bankerId: room.bankerId,
          ownerUid: room.ownerUid,
          isBankerOverride,
          doublesCount: keepSamePlayerForDoubles ? doublesInfo.doublesCount : 0,
          lastRollWasDouble: keepSamePlayerForDoubles,
        });
        nextTurnPlayerId = apiRes.nextTurnPlayerId;
        nextTurnSeq = apiRes.nextTurnSeq;
        nextPhase = apiRes.nextPhase;
        apiEndSucceeded = true;
      } catch (apiErr) {
        if (!(apiErr instanceof BoardServerUnavailableError)) {
          throw apiErr;
        }
        const isBanker = room.ownerUid ? room.ownerUid === uid : room.bankerId === uid;
        const canAdvance =
          board.currentTurnPlayerId === uid || (Boolean(isBankerOverride) && isBanker);
        if (!canAdvance) {
          throw new GameRuleError('Only the active player or the Banker can end this turn.');
        }
        if (effectiveOrder.length === 0) {
          throw new GameRuleError('Turn order cannot be empty.');
        }
        if (keepSamePlayerForDoubles) {
          nextTurnPlayerId = board.currentTurnPlayerId;
          nextTurnSeq = board.turnSeq;
          nextPhase = 'awaiting_roll';
        } else {
          const currentIdx = effectiveOrder.indexOf(board.currentTurnPlayerId);
          const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % effectiveOrder.length : 0;
          nextTurnPlayerId = effectiveOrder[nextIdx];
          nextTurnSeq = board.turnSeq + 1;
          nextPhase = 'awaiting_roll';
        }
      }

      const nextPlayer = room.players.find((p) => p.id === nextTurnPlayerId);
      const actor = room.players.find((p) => p.id === uid);
      const outgoingPlayerId = board.currentTurnPlayerId;
      const outgoingPlayerName =
        room.players.find((p) => p.id === outgoingPlayerId)?.name || 'Player';
      const roomRef = doc(db, 'rooms', code);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');

      // Pre-fetch the outgoing player's active loans, lenders, and owned boardSpaces for round countdowns
      const initialDefaultRounds = getMortgageDefaultRounds(room.settings);
      const turnLoanRefs: Array<{ id: string; lenderId: string; ref: ReturnType<typeof doc> }> = [];
      const turnLenderRefs: Array<{ id: string; ref: ReturnType<typeof doc> }> = [];
      let candidateSpaceRefs: Array<{ index: number; ref: ReturnType<typeof doc> }> = [];

      if (!keepSamePlayerForDoubles) {
        const activeLoansSnap = await getDocs(
          query(
            collection(db, 'rooms', code, 'loans'),
            where('borrowerId', '==', outgoingPlayerId),
            limit(30)
          )
        );
        const lenderIdSet = new Set<string>();
        for (const d of activeLoansSnap.docs) {
          const ld = d.data();
          if (
            ld.status === 'active' &&
            typeof ld.roundsRemaining === 'number' &&
            ld.roundsRemaining > 0
          ) {
            const lId = String(ld.lenderId || '');
            turnLoanRefs.push({ id: d.id, lenderId: lId, ref: d.ref });
            if (lId && lId !== 'BANK') {
              lenderIdSet.add(lId);
            }
          }
        }
        for (const lId of lenderIdSet) {
          turnLenderRefs.push({
            id: lId,
            ref: doc(db, 'rooms', code, 'players', lId),
          });
        }

        if (initialDefaultRounds > 0 || turnLoanRefs.length > 0) {
          const ownedSpacesSnap = await getDocs(
            query(
              collection(db, 'rooms', code, 'boardSpaces'),
              where('ownerId', '==', outgoingPlayerId),
              limit(40)
            )
          );
          candidateSpaceRefs = ownedSpacesSnap.docs
            .filter(
              (d) =>
                typeof d.data().index === 'number' &&
                (turnLoanRefs.length > 0 || d.data().ownershipStatus === 'mortgaged')
            )
            .map((d) => ({ index: Number(d.data().index), ref: d.ref }));
        }
      }

      const outgoingPlayerRef = doc(db, 'rooms', code, 'players', outgoingPlayerId);

      try {
        await runTransaction(db, async (tx) => {
          const [roomSnap, bsSnap, outgoingSnap, loanSnaps, spaceSnaps, lenderSnaps] = await Promise.all([
            tx.get(roomRef),
            tx.get(boardStateRef),
            tx.get(outgoingPlayerRef),
            Promise.all(turnLoanRefs.map((entry) => tx.get(entry.ref))),
            Promise.all(candidateSpaceRefs.map((entry) => tx.get(entry.ref))),
            Promise.all(turnLenderRefs.map((entry) => tx.get(entry.ref))),
          ]);
          if (!bsSnap.exists()) throw new GameRuleError('Board state not found.');
          const bsData = bsSnap.data();
          if (Number(bsData.turnSeq ?? 1) !== board.turnSeq) {
            throw new GameRuleError('Turn has already advanced.');
          }
          const prevLog: BoardActivityEntry[] = Array.isArray(bsData.activityLog)
            ? bsData.activityLog
            : [];
          const nowMs = Date.now();

          const txDoubles = getSharedDoublesState(bsData as Partial<BoardGameState>);
          const stayForDoublesTx =
            !isBankerOverride &&
            nextTurnPlayerId === outgoingPlayerId &&
            txDoubles.canRollAgain &&
            !Boolean(currentPlayerObj?.inJail);

          if (stayForDoublesTx) {
            const stayEntry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: actor?.name || 'Player',
              summary: `${actor?.name || 'Player'} rolled doubles — roll again!`.slice(0, 160),
              kind: 'turn',
              createdAt: nowMs,
            };
            tx.update(boardStateRef, {
              turnPhase: 'awaiting_roll',
              consecutiveDoubles: txDoubles.doublesCount,
              doublesCount: txDoubles.doublesCount,
              lastRollWasDouble: true,
              activityLog: [stayEntry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
            return;
          }

          const roomData = roomSnap.exists() ? roomSnap.data() : {};
          const settings = (roomData.settings || room.settings) as RoomSettings;
          const curr = settings?.currencySymbol || '$';
          const effectiveDefaultRounds = getMortgageDefaultRounds(settings);

          const foreclosureEntries: BoardActivityEntry[] = [];
          const seizedSpaceIndexes = new Set<number>();
          const liquidatedSpaceIndexes = new Set<number>();
          const pendingSpaceUpdates = new Map<number, Record<string, unknown>>();
          const txSpaceOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
          const spaceRefByIndex = new Map<number, ReturnType<typeof doc>>();

          spaceSnaps.forEach((snap, i) => {
            if (!snap.exists()) return;
            const sd = snap.data();
            const idx = Number(sd.index ?? candidateSpaceRefs[i].index);
            txSpaceOverrides[idx] = sd as Partial<BoardSpaceOverride>;
            spaceRefByIndex.set(idx, candidateSpaceRefs[i].ref);
          });

          let runningBankBalance = Number(roomData.bankBalance ?? 0);
          let bankBalanceChanged = false;
          let runningBorrowerBalance = outgoingSnap.exists()
            ? Number(outgoingSnap.data().balance ?? 0)
            : 0;
          let borrowerBalanceChanged = false;

          // 1. Tick outgoing player's active loans (when turn actually ends, not on doubles re-roll)
          if (loanSnaps.length > 0) {
            const lenderStates = new Map<
              string,
              { ref: ReturnType<typeof doc>; name: string; balance: number; changed: boolean }
            >();
            lenderSnaps.forEach((snap, i) => {
              if (!snap.exists()) return;
              const ldData = snap.data();
              lenderStates.set(turnLenderRefs[i].id, {
                ref: turnLenderRefs[i].ref,
                name: String(ldData.name || 'Lender'),
                balance: Number(ldData.balance ?? 0),
                changed: false,
              });
            });

            for (let i = 0; i < loanSnaps.length; i += 1) {
              const lSnap = loanSnaps[i];
              if (!lSnap.exists()) continue;
              const ld = lSnap.data();
              if (
                ld.status !== 'active' ||
                typeof ld.roundsRemaining !== 'number' ||
                ld.roundsRemaining <= 0
              ) {
                continue;
              }
              const totalDue = Number(ld.totalDue ?? 0);
              const prevRepaid = Number(ld.amountRepaid ?? 0);
              const remainingDue = Math.max(0, totalDue - prevRepaid);
              if (remainingDue <= 0) continue;

              const loanLenderId = String(ld.lenderId || '');
              const isBankLoan = loanLenderId === 'BANK';
              const lenderState = !isBankLoan ? lenderStates.get(loanLenderId) : undefined;
              const lenderDisplayName = isBankLoan
                ? 'Bank'
                : lenderState?.name || String(ld.lenderName || 'Lender');

              const nextRounds = Math.max(0, Math.round(ld.roundsRemaining) - 1);
              const lRef = turnLoanRefs[i].ref;

              if (nextRounds === 0) {
                const effectiveOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
                for (const [k, val] of Object.entries(txSpaceOverrides)) {
                  const idx = Number(k);
                  if (seizedSpaceIndexes.has(idx)) continue;
                  effectiveOverrides[idx] = liquidatedSpaceIndexes.has(idx)
                    ? { ...val, houses: 0, hasHotel: false }
                    : val;
                }

                const profile = calculatePlayerCreditProfile({
                  playerId: outgoingPlayerId,
                  playerBalance: runningBorrowerBalance,
                  spaceOverrides: effectiveOverrides,
                  loans: [],
                });
                const collateralIndexes = Array.isArray(ld.collateralSpaceIndexes)
                  ? ld.collateralSpaceIndexes.filter((n: unknown): n is number => typeof n === 'number')
                  : [];
                const plan = planLoanDefaultSettlement({
                  remainingDue,
                  collateralSpaceIndexes: collateralIndexes,
                  ownedDeeds: profile.ownedDeeds,
                });

                const liquidatedNames: string[] = [];
                for (const deed of plan.liquidatedBuildingDeeds) {
                  if (!spaceRefByIndex.has(deed.spaceIndex)) continue;
                  liquidatedSpaceIndexes.add(deed.spaceIndex);
                  liquidatedNames.push(deed.propertyName);
                  const prevUpdate = pendingSpaceUpdates.get(deed.spaceIndex) || {};
                  pendingSpaceUpdates.set(deed.spaceIndex, {
                    ...prevUpdate,
                    houses: 0,
                    hasHotel: false,
                    updatedAt: serverTimestamp(),
                  });
                }

                const seizedNames: string[] = [];
                for (const deed of plan.seizedDeeds) {
                  if (!spaceRefByIndex.has(deed.spaceIndex)) continue;
                  seizedSpaceIndexes.add(deed.spaceIndex);
                  seizedNames.push(deed.propertyName);
                  if (isBankLoan) {
                    pendingSpaceUpdates.set(deed.spaceIndex, {
                      ownershipStatus: 'unowned',
                      ownerId: deleteField(),
                      ownerName: deleteField(),
                      houses: 0,
                      hasHotel: false,
                      mortgageRoundsRemaining: deleteField(),
                      mortgagedAtRound: deleteField(),
                      updatedAt: serverTimestamp(),
                    });
                  } else {
                    pendingSpaceUpdates.set(deed.spaceIndex, {
                      ownerId: loanLenderId,
                      ownerName: lenderDisplayName.slice(0, 40),
                      houses: 0,
                      hasHotel: false,
                      updatedAt: serverTimestamp(),
                    });
                  }
                }

                if (plan.buildingRefundTotal > 0) {
                  if (!settings.unlimitedBank) {
                    const bankCashOut = isBankLoan
                      ? plan.refundPaidToBorrower
                      : plan.buildingRefundTotal;
                    if (bankCashOut > 0) {
                      runningBankBalance = Math.max(0, runningBankBalance - bankCashOut);
                      bankBalanceChanged = true;
                    }
                  }
                  if (plan.refundAppliedToDebt > 0 && !isBankLoan && lenderState) {
                    lenderState.balance += plan.refundAppliedToDebt;
                    lenderState.changed = true;
                  }
                  if (plan.refundPaidToBorrower > 0) {
                    runningBorrowerBalance += plan.refundPaidToBorrower;
                    borrowerBalanceChanged = true;
                  }

                  if (plan.refundAppliedToDebt > 0) {
                    const debtTxId = createSafeId('tx');
                    tx.set(doc(db, 'rooms', code, 'transactions', debtTxId), {
                      id: debtTxId,
                      type: 'loan_repay',
                      fromId: 'BANK',
                      fromName: 'Bank',
                      toId: isBankLoan ? 'BANK' : loanLenderId,
                      toName: isBankLoan ? 'Bank' : lenderDisplayName.slice(0, 40),
                      amount: plan.refundAppliedToDebt,
                      note: `50% bldg refund applied to ${outgoingPlayerName}'s loan`.slice(0, 100),
                      createdBy: uid,
                      createdAt: serverTimestamp(),
                    });
                  }
                  if (plan.refundPaidToBorrower > 0) {
                    const surplusTxId = createSafeId('tx');
                    tx.set(doc(db, 'rooms', code, 'transactions', surplusTxId), {
                      id: surplusTxId,
                      type: 'bank_pay',
                      fromId: 'BANK',
                      fromName: 'Bank',
                      toId: outgoingPlayerId,
                      toName: outgoingPlayerName.slice(0, 40),
                      amount: plan.refundPaidToBorrower,
                      note: '50% bldg liquidation surplus'.slice(0, 100),
                      createdBy: uid,
                      createdAt: serverTimestamp(),
                    });
                  }
                }

                const nextAmountRepaid = Math.min(totalDue, prevRepaid + plan.refundAppliedToDebt);
                const loanUpdatePayload: Record<string, unknown> = {
                  roundsRemaining: 0,
                  amountRepaid: nextAmountRepaid,
                  status: plan.settledByBuildingRefund ? 'repaid' : 'defaulted',
                  seizedPropertyNames: seizedNames,
                  seizedValue: plan.seizedTotal,
                  liquidatedBuildingNames: liquidatedNames,
                  buildingRefundTotal: plan.buildingRefundTotal,
                  refundAppliedToDebt: plan.refundAppliedToDebt,
                  refundPaidToBorrower: plan.refundPaidToBorrower,
                  updatedAt: serverTimestamp(),
                };
                if (!plan.settledByBuildingRefund) {
                  loanUpdatePayload.defaultedAt = serverTimestamp();
                }
                tx.update(lRef, loanUpdatePayload);

                const defaultNtfId = createSafeId('ntf');
                const bldgNote =
                  plan.buildingRefundTotal > 0
                    ? ` Buildings sold 50%: ${formatMoneySimple(curr, plan.buildingRefundTotal)}.`
                    : '';
                const seizedText = plan.settledByBuildingRefund
                  ? 'Debt cleared by building refund; deeds kept.'
                  : seizedNames.length > 0
                    ? `${isBankLoan ? 'To Bank' : `To ${lenderDisplayName}`}: ${seizedNames.join(', ')}.`
                    : 'No deeds available.';
                const loanSummary = `${outgoingPlayerName}'s ${isBankLoan ? 'Bank' : lenderDisplayName} loan due.${bldgNote} ${seizedText}`;
                tx.set(
                  doc(db, 'rooms', code, 'notifications', defaultNtfId),
                  buildNotificationDoc({
                    id: defaultNtfId,
                    category: 'loan',
                    title: plan.settledByBuildingRefund
                      ? 'Loan Settled via Building Sale'
                      : isBankLoan
                        ? 'Bank Loan Defaulted'
                        : 'Player Loan Defaulted',
                    message: loanSummary.slice(0, 200),
                    amount: remainingDue,
                    highlight: true,
                    createdBy: uid,
                  })
                );
                foreclosureEntries.push({
                  id: createSafeId('act'),
                  actorId: outgoingPlayerId,
                  actorName: outgoingPlayerName,
                  summary: loanSummary.slice(0, 160),
                  kind: 'config',
                  createdAt: nowMs,
                });
              } else {
                tx.update(lRef, {
                  roundsRemaining: nextRounds,
                  updatedAt: serverTimestamp(),
                });
                if (nextRounds === 1) {
                  const warnNtfId = createSafeId('ntf');
                  tx.set(
                    doc(db, 'rooms', code, 'notifications', warnNtfId),
                    buildNotificationDoc({
                      id: warnNtfId,
                      category: 'loan',
                      title: isBankLoan ? 'Bank Loan Due Next Round' : 'Player Loan Due Next Round',
                      message: `${outgoingPlayerName} has 1 round left to repay ${formatMoneySimple(curr, remainingDue)} to ${lenderDisplayName}.`.slice(0, 200),
                      amount: remainingDue,
                      highlight: true,
                      createdBy: uid,
                    })
                  );
                }
              }
            }

            for (const lenderState of lenderStates.values()) {
              if (lenderState.changed) {
                tx.update(lenderState.ref, {
                  balance: lenderState.balance,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }

          // 2. Tick outgoing player's mortgaged properties (skip any already seized on loan default)
          if (effectiveDefaultRounds > 0 && spaceSnaps.length > 0) {
            const currentRoundSeq = Math.max(
              0,
              Math.min(1000000, Math.round(Number(bsData.turnSeq ?? 1)))
            );
            for (let i = 0; i < spaceSnaps.length; i += 1) {
              const sSnap = spaceSnaps[i];
              if (!sSnap.exists()) continue;
              const sData = sSnap.data();
              const spaceIdx = Number(sData.index ?? candidateSpaceRefs[i].index);
              if (
                sData.ownerId !== outgoingPlayerId ||
                sData.ownershipStatus !== 'mortgaged' ||
                seizedSpaceIndexes.has(spaceIdx)
              ) {
                continue;
              }
              const hasTimer =
                typeof sData.mortgageRoundsRemaining === 'number' &&
                Number.isFinite(sData.mortgageRoundsRemaining);
              const rawCurrent = hasTimer
                ? Math.max(0, Math.round(sData.mortgageRoundsRemaining))
                : effectiveDefaultRounds;
              const clampedCurrent = Math.min(rawCurrent, effectiveDefaultRounds);
              const nextRemaining = clampedCurrent - 1;
              const hasBuildings = Boolean(sData.hasHotel) || Number(sData.houses ?? 0) > 0;
              const propName = String(sData.name || 'Property');
              const ownerLabel = String(sData.ownerName || outgoingPlayerName);

              if (nextRemaining <= 0 && !hasBuildings) {
                pendingSpaceUpdates.set(spaceIdx, {
                  ownerId: deleteField(),
                  ownerName: deleteField(),
                  ownershipStatus: 'unowned',
                  houses: 0,
                  hasHotel: false,
                  mortgageRoundsRemaining: deleteField(),
                  mortgagedAtRound: deleteField(),
                  updatedAt: serverTimestamp(),
                });
                const defaultSummary = `${ownerLabel}'s mortgage on ${propName} defaulted. It now belongs to the Bank.`.slice(
                  0,
                  160
                );
                foreclosureEntries.push({
                  id: createSafeId('act'),
                  actorId: outgoingPlayerId,
                  actorName: ownerLabel,
                  summary: defaultSummary,
                  kind: 'config',
                  spaceIndex: spaceIdx,
                  createdAt: nowMs,
                });
                const ntfId = createSafeId('ntf');
                tx.set(
                  doc(db, 'rooms', code, 'notifications', ntfId),
                  buildNotificationDoc({
                    id: ntfId,
                    category: 'room',
                    title: 'Mortgage Defaulted',
                    message: defaultSummary.slice(0, 200),
                    highlight: true,
                    createdBy: uid,
                  })
                );
              } else if (nextRemaining >= 1) {
                const timerUpdate: Record<string, unknown> = {
                  mortgageRoundsRemaining: nextRemaining,
                  updatedAt: serverTimestamp(),
                };
                if (typeof sData.mortgagedAtRound !== 'number') {
                  timerUpdate.mortgagedAtRound = currentRoundSeq;
                }
                pendingSpaceUpdates.set(spaceIdx, timerUpdate);
              }
            }
          }

          for (const [spaceIdx, payload] of pendingSpaceUpdates.entries()) {
            const sRef = spaceRefByIndex.get(spaceIdx);
            if (sRef) tx.update(sRef, payload);
          }
          if (bankBalanceChanged) {
            tx.update(roomRef, {
              bankBalance: runningBankBalance,
              updatedAt: serverTimestamp(),
            });
          }
          if (borrowerBalanceChanged && outgoingSnap.exists()) {
            tx.update(outgoingPlayerRef, {
              balance: runningBorrowerBalance,
              updatedAt: serverTimestamp(),
            });
          }

          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: actor?.name || 'Player',
            summary: `${isBankerOverride ? 'Banker advanced turn' : `${actor?.name || 'Player'} ended turn`} → ${nextPlayer?.name || 'Next player'}'s turn.`.slice(0, 160),
            kind: 'turn',
            createdAt: nowMs,
          };
          tx.update(boardStateRef, {
            currentTurnPlayerId: nextTurnPlayerId,
            turnOrder: effectiveOrder,
            turnSeq: nextTurnSeq,
            turnPhase: nextPhase,
            consecutiveDoubles: 0,
            doublesCount: 0,
            lastRollWasDouble: false,
            activeCard: deleteField(),
            pendingCard: deleteField(),
            pendingLandingAction: deleteField(),
            activeAuction: deleteField(),
            activityLog: [...foreclosureEntries, entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        });
      } catch (err) {
        if (apiEndSucceeded) {
          void this.callBoardApi('/api/board/rollback-turn', {
            roomCode: code,
            turnSeq: board.turnSeq,
            currentTurnPlayerId: board.currentTurnPlayerId,
            turnPhase: board.turnPhase,
            turnOrder: board.turnOrder,
            bankerId: room.bankerId,
            ownerUid: room.ownerUid,
          }).catch(() => {});
        }
        throw err;
      }
    }, 'endBoardTurn');
  }

  public async buyLandedProperty(): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const board = store.getState().board.gameState;
      const landedIndex = board?.lastRoll?.landedSpaceIndex;
      if (!board || board.turnPhase !== 'awaiting_purchase_decision' || landedIndex === undefined) {
        throw new GameRuleError('No landed property purchase is currently pending.');
      }
      const baseSpace = MONOPOLY_GLOBAL_SPACES[landedIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Selected space does not have a Title Deed.');
      }

      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      await runTransaction(db, async (tx) => {
        const [roomSnap, playerSnap, bsSnap, spaceSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(playerRef),
          tx.get(boardStateRef),
          tx.get(spaceRef),
        ]);
        if (!roomSnap.exists() || !playerSnap.exists() || !bsSnap.exists()) {
          throw new GameRuleError('Room or board state not found.');
        }
        const bsData = bsSnap.data();
        if (bsData.currentTurnPlayerId !== uid || bsData.turnPhase !== 'awaiting_purchase_decision') {
          throw new GameRuleError('Only the active turn player can buy this landed property.');
        }
        const existingData = spaceSnap.exists() ? spaceSnap.data() : null;
        if (
          existingData &&
          (existingData.ownershipStatus === 'owned' || existingData.ownershipStatus === 'mortgaged') &&
          existingData.ownerId
        ) {
          throw new GameRuleError('This property is already owned.');
        }

        const resolved = resolveSpaceDeed(
          baseSpace,
          existingData
            ? {
                name: typeof existingData.name === 'string' ? existingData.name : undefined,
                purchasePrice: Number(existingData.purchasePrice ?? 0),
                mortgageValue: Number(existingData.mortgageValue ?? 0),
                baseRent: Number(existingData.baseRent ?? 0),
                rent1House: Number(existingData.rent1House ?? 0),
                rent2Houses: Number(existingData.rent2Houses ?? 0),
                rent3Houses: Number(existingData.rent3Houses ?? 0),
                rent4Houses: Number(existingData.rent4Houses ?? 0),
                rentHotel: Number(existingData.rentHotel ?? 0),
                houseCost: Number(existingData.houseCost ?? 0),
                hotelCost: Number(existingData.hotelCost ?? 0),
                ownershipStatus: 'unowned',
                configStatus: existingData.configStatus === 'configured' ? 'configured' : 'placeholder',
              }
            : undefined
        );
        if (!resolved) throw new GameRuleError('Title Deed details not found.');

        const roomData = roomSnap.data();
        const playerData = playerSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const price = Math.max(0, Math.round(resolved.purchasePrice));
        const playerBal = Number(playerData.balance ?? 0);

        if (playerBal < price) {
          throw new GameRuleError(
            `You need ${formatMoneySimple(curr, price)} to buy ${resolved.propertyName}. Decline to send it to auction.`
          );
        }

        tx.update(playerRef, {
          balance: playerBal - price,
          updatedAt: serverTimestamp(),
        });

        if (price > 0 && !settings.unlimitedBank) {
          tx.update(roomRef, {
            bankBalance: Number(roomData.bankBalance ?? 0) + price,
            updatedAt: serverTimestamp(),
          });
        }

        if (spaceSnap.exists()) {
          tx.update(spaceRef, {
            ownerId: uid,
            ownerName: String(playerData.name).slice(0, 40),
            ownershipStatus: 'owned',
            houses: 0,
            hasHotel: false,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(spaceRef, {
            id: baseSpace.id,
            index: baseSpace.index,
            name: resolved.propertyName.slice(0, 48),
            purchasePrice: resolved.purchasePrice,
            mortgageValue: resolved.mortgageValue,
            baseRent: resolved.baseRent,
            rent1House: resolved.rent1House,
            rent2Houses: resolved.rent2Houses,
            rent3Houses: resolved.rent3Houses,
            rent4Houses: resolved.rent4Houses,
            rentHotel: resolved.rentHotel,
            houseCost: resolved.houseCost,
            hotelCost: resolved.hotelCost,
            ownerId: uid,
            ownerName: String(playerData.name).slice(0, 40),
            ownershipStatus: 'owned',
            houses: 0,
            hasHotel: false,
            configStatus: resolved.configStatus,
            updatedAt: serverTimestamp(),
          });
        }

        const txId = createSafeId('tx');
        tx.set(doc(db, 'rooms', code, 'transactions', txId), {
          id: txId,
          type: 'bank_collect',
          fromId: uid,
          fromName: String(playerData.name),
          toId: 'BANK',
          toName: 'Bank',
          amount: price,
          note: `Bought Title Deed: ${resolved.propertyName}`.slice(0, 100),
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'bank_collect',
            title: 'Title Deed Issued',
            message: `${playerData.name} bought ${resolved.propertyName} for ${formatMoneySimple(curr, price)}.`,
            amount: price,
            highlight: true,
            createdBy: uid,
          })
        );

        const prevLog: BoardActivityEntry[] = Array.isArray(bsData.activityLog)
          ? bsData.activityLog
          : [];
        const entry: BoardActivityEntry = {
          id: createSafeId('act'),
          actorId: uid,
          actorName: String(playerData.name),
          summary: `${playerData.name} bought ${resolved.propertyName} for ${formatMoneySimple(curr, price)}.`.slice(0, 160),
          kind: 'config',
          spaceIndex: baseSpace.index,
          createdAt: Date.now(),
        };

        const canRollAgain =
          !Boolean(playerData.inJail) &&
          getSharedDoublesState(bsData as Partial<BoardGameState>).canRollAgain;
        tx.update(boardStateRef, {
          turnPhase: canRollAgain ? 'awaiting_roll' : 'ready_to_end',
          activityLog: [entry, ...prevLog].slice(0, 25),
          updatedAt: serverTimestamp(),
        });
      });
    }, 'buyLandedProperty');
  }

  public async declinePropertyAndStartAuction(durationSeconds = 25): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const board = store.getState().board.gameState;
      const landedIndex = board?.lastRoll?.landedSpaceIndex;
      if (!board || board.turnPhase !== 'awaiting_purchase_decision' || landedIndex === undefined) {
        throw new GameRuleError('No landed property decision is currently pending.');
      }
      const baseSpace = MONOPOLY_GLOBAL_SPACES[landedIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Selected space cannot be auctioned.');
      }

      await this.syncServerClock(false);

      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      try {
        await runTransaction(db, async (tx) => {
          const [roomSnap, playerSnap, bsSnap, aucSnap, spaceSnap] = await Promise.all([
            tx.get(roomRef),
            tx.get(playerRef),
            tx.get(boardStateRef),
            tx.get(auctionStateRef),
            tx.get(spaceRef),
          ]);
          if (!roomSnap.exists() || !playerSnap.exists() || !bsSnap.exists()) {
            throw new GameRuleError('Room or board state not found.');
          }
          const bsData = bsSnap.data();
          if (bsData.currentTurnPlayerId !== uid || bsData.turnPhase !== 'awaiting_purchase_decision') {
            throw new GameRuleError('Only the active turn player can decline and open this auction.');
          }
          if (aucSnap.exists() && aucSnap.data().status === 'active') {
            throw new GameRuleError('Another auction is already live. Wait for it to finish.');
          }
          const existingData = spaceSnap.exists() ? spaceSnap.data() : null;
          if (
            existingData &&
            (existingData.ownershipStatus === 'owned' || existingData.ownershipStatus === 'mortgaged') &&
            existingData.ownerId
          ) {
            throw new GameRuleError('This property is already owned.');
          }

          const resolved = resolveSpaceDeed(
            baseSpace,
            existingData
              ? {
                  name: typeof existingData.name === 'string' ? existingData.name : undefined,
                  purchasePrice: Number(existingData.purchasePrice ?? 0),
                  configStatus: existingData.configStatus === 'configured' ? 'configured' : 'placeholder',
                }
              : undefined
          );
          if (!resolved) throw new GameRuleError('Title Deed details not found.');

          const playerData = playerSnap.data();
          const price = Math.max(0, Math.min(10000000, Math.round(resolved.purchasePrice)));
          const minIncrement = price >= 500 ? 50 : 10;
          const startingBid = price >= 500 ? 50 : 10;
          const durationMs = Math.max(10000, Math.min(120000, Math.round(durationSeconds * 1000)));
          const nowMs = Math.max(0, Math.round(this.getSyncedNowMs()));
          const safeActorName = (String(playerData.name || 'Player').trim() || 'Player').slice(0, 40);
          const safePropName = (resolved.propertyName.trim() || baseSpace.name).slice(0, 48);

          const auctionDoc: Record<string, unknown> = {
            auctionId: createSafeId('auc'),
            status: 'active',
            spaceIndex: baseSpace.index,
            propertyName: safePropName,
            purchasePrice: price,
            startingBid,
            minIncrement,
            currentBid: 0,
            startedById: uid,
            startedByName: safeActorName,
            startedAt: nowMs,
            endsAt: nowMs + durationMs,
            durationMs,
            bidCount: 0,
            passedPlayerIds: [],
            lastBidAt: nowMs,
            returnPhase:
              !Boolean(playerData.inJail) &&
              getSharedDoublesState(bsData as Partial<BoardGameState>).canRollAgain
                ? 'awaiting_roll'
                : 'ready_to_end',
            updatedAt: serverTimestamp(),
          };

          const prevLog: BoardActivityEntry[] = Array.isArray(bsData.activityLog)
            ? bsData.activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: safeActorName,
            summary: `${safeActorName} declined ${safePropName} — live auction started (${Math.round(durationMs / 1000)}s).`.slice(0, 160),
            kind: 'config',
            spaceIndex: baseSpace.index,
            createdAt: nowMs,
          };

          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Property Auction Started',
              message: `${safeActorName} declined ${safePropName}. Bidding is open for ${Math.round(durationMs / 1000)}s!`,
              highlight: true,
              createdBy: uid,
            })
          );

          tx.set(auctionStateRef, auctionDoc);
          tx.update(boardStateRef, {
            turnPhase: 'auction_active',
            activeAuction: deleteField(),
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        });
      } catch (err) {
        if ((err as { code?: string })?.code === 'permission-denied') {
          try {
            const [rSnap, bsS, aS] = await Promise.all([
              getDocFromServer(roomRef),
              getDocFromServer(boardStateRef),
              getDocFromServer(auctionStateRef),
            ]);
            const rd = rSnap.exists() ? rSnap.data() : null;
            const flags = `owner=${Boolean(rd?.ownerUid === uid)}&turnOk=${Boolean(bsS.exists() && bsS.data().currentTurnPlayerId === uid)}&bsPhase=${bsS.exists() ? String(bsS.data().turnPhase) : 'none'}&aucStatus=${aS.exists() ? String(aS.data().status) : 'none'}&verified=${Boolean(auth.currentUser?.emailVerified)}`;
            logFirestoreError(err, OperationType.WRITE, `rooms/${code}/auctionState/current?${flags}`);
          } catch {
            logFirestoreError(err, OperationType.WRITE, `rooms/${code}/auctionState/current`);
          }
        }
        throw err;
      }
    }, 'declinePropertyAndStartAuction');
  }

  public async startBankDeedAuction(params: {
    spaceIndex: number;
    durationSeconds?: number;
    startingBid?: number;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Selected Title Deed cannot be auctioned.');
      }

      await this.syncServerClock(false);

      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      try {
        await runTransaction(db, async (tx) => {
          const [roomSnap, playerSnap, aucSnap, bsSnap, spaceSnap] = await Promise.all([
            tx.get(roomRef),
            tx.get(playerRef),
            tx.get(auctionStateRef),
            tx.get(boardStateRef),
            tx.get(spaceRef),
          ]);
          if (!roomSnap.exists() || !playerSnap.exists()) {
            throw new GameRuleError('Room or player record not found.');
          }
          const roomData = roomSnap.data();
          const isCreator = roomData.ownerUid
            ? roomData.ownerUid === uid
            : roomData.bankerId === uid;
          if (!isCreator) {
            throw new GameRuleError('Only the Banker can start a live bank deed auction.');
          }
          if (aucSnap.exists() && aucSnap.data().status === 'active') {
            throw new GameRuleError('Another auction is already live. Wait for it to finish.');
          }
          const existingData = spaceSnap.exists() ? spaceSnap.data() : null;
          if (
            existingData &&
            (existingData.ownershipStatus === 'owned' || existingData.ownershipStatus === 'mortgaged') &&
            existingData.ownerId
          ) {
            throw new GameRuleError('Only unowned deeds in the Bank Stack can be auctioned.');
          }

          const resolved = resolveSpaceDeed(
            baseSpace,
            existingData
              ? {
                  name: typeof existingData.name === 'string' ? existingData.name : undefined,
                  purchasePrice: Number(existingData.purchasePrice ?? 0),
                  configStatus: existingData.configStatus === 'configured' ? 'configured' : 'placeholder',
                }
              : undefined
          );
          if (!resolved) {
            throw new GameRuleError('Title Deed details not found.');
          }

          const playerData = playerSnap.data();
          const price = Math.max(0, Math.min(10000000, Math.round(resolved.purchasePrice)));
          const minIncrement = price >= 500 ? 50 : 10;
          const requestedStart =
            params.startingBid !== undefined && Number.isFinite(Number(params.startingBid))
              ? Math.round(Number(params.startingBid))
              : undefined;
          const startingBid =
            requestedStart !== undefined && requestedStart >= 1
              ? Math.min(100000000, requestedStart)
              : price >= 500
                ? 50
                : 10;
          const durationMs = Math.max(
            10000,
            Math.min(120000, Math.round((params.durationSeconds ?? 25) * 1000))
          );
          const nowMs = Math.max(0, Math.round(this.getSyncedNowMs()));
          const safeActorName = (String(playerData.name || 'Banker').trim() || 'Banker').slice(0, 40);
          const safePropName = (resolved.propertyName.trim() || baseSpace.name).slice(0, 48);

          const boardEnabled = Boolean(roomData.boardEnabled);
          const existingBsData = bsSnap.exists() ? bsSnap.data() : null;
          const existingBsPhase = existingBsData
            ? (existingBsData.turnPhase as TurnPhase | undefined)
            : undefined;
          const landedIdx =
            existingBsData?.lastRoll &&
            typeof existingBsData.lastRoll === 'object' &&
            'landedSpaceIndex' in (existingBsData.lastRoll as Record<string, unknown>)
              ? Number((existingBsData.lastRoll as Record<string, unknown>).landedSpaceIndex)
              : -1;
          const returnPhase: Exclude<TurnPhase, 'auction_active'> =
            existingBsPhase === 'awaiting_purchase_decision' && landedIdx === baseSpace.index
              ? 'ready_to_end'
              : existingBsPhase === 'awaiting_roll' ||
                  existingBsPhase === 'awaiting_card' ||
                  existingBsPhase === 'awaiting_purchase_decision' ||
                  existingBsPhase === 'ready_to_end'
                ? existingBsPhase
                : 'ready_to_end';

          const auctionDoc: Record<string, unknown> = {
            auctionId: createSafeId('auc'),
            status: 'active',
            spaceIndex: baseSpace.index,
            propertyName: safePropName,
            purchasePrice: price,
            startingBid,
            minIncrement,
            currentBid: 0,
            startedById: uid,
            startedByName: safeActorName,
            startedAt: nowMs,
            endsAt: nowMs + durationMs,
            durationMs,
            bidCount: 0,
            passedPlayerIds: [],
            lastBidAt: nowMs,
            returnPhase,
            updatedAt: serverTimestamp(),
          };

          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Bank Auction Started',
              message: `${safeActorName} opened bidding for ${safePropName} (${Math.round(durationMs / 1000)}s)!`,
              highlight: true,
              createdBy: uid,
            })
          );

          tx.set(auctionStateRef, auctionDoc);

          if (boardEnabled && bsSnap.exists()) {
            const prevLog: BoardActivityEntry[] = Array.isArray(bsSnap.data().activityLog)
              ? bsSnap.data().activityLog
              : [];
            const entry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: safeActorName,
              summary: `${safeActorName} opened a live bank auction for ${safePropName} (${Math.round(durationMs / 1000)}s).`.slice(0, 160),
              kind: 'config',
              spaceIndex: baseSpace.index,
              createdAt: nowMs,
            };
            tx.update(boardStateRef, {
              turnPhase: 'auction_active',
              activeAuction: deleteField(),
              activityLog: [entry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (err) {
        if ((err as { code?: string })?.code === 'permission-denied') {
          try {
            const [rSnap, aS, bsS, spS] = await Promise.all([
              getDocFromServer(roomRef),
              getDocFromServer(auctionStateRef),
              getDocFromServer(boardStateRef),
              getDocFromServer(spaceRef),
            ]);
            const rd = rSnap.exists() ? rSnap.data() : null;
            const members: string[] = Array.isArray(rd?.memberUids)
              ? rd.memberUids.map((m: unknown) => String(m))
              : [];
            if (!rSnap.exists()) {
              throw new GameRuleError('This room no longer exists.');
            }
            if (!members.includes(uid)) {
              throw new GameRuleError('You are no longer a member of this room.');
            }
            if (rd?.ownerUid && rd.ownerUid !== uid) {
              throw new GameRuleError('Only the room creator (Banker) can start a Bank auction.');
            }
            if (aS.exists() && aS.data().status === 'active') {
              throw new GameRuleError('Another auction is already live. Wait for it to finish.');
            }
            const flags = `owner=${Boolean(rd?.ownerUid === uid)}&banker=${Boolean(rd?.bankerId === uid)}&member=${members.includes(uid)}&verified=${Boolean(auth.currentUser?.emailVerified)}&board=${Boolean(rd?.boardEnabled)}&hasAuc=${aS.exists()}&aucStatus=${aS.exists() ? String(aS.data().status) : 'none'}&hasBs=${bsS.exists()}&bsPhase=${bsS.exists() ? String(bsS.data().turnPhase) : 'none'}&spaceOwned=${Boolean(spS.exists() && spS.data().ownerId)}`;
            logFirestoreError(err, OperationType.WRITE, `rooms/${code}/auctionState/current?${flags}`);
          } catch (inner) {
            if (inner instanceof GameRuleError) throw inner;
            logFirestoreError(err, OperationType.WRITE, `rooms/${code}/auctionState/current`);
          }
        }
        throw err;
      }
    }, 'startBankDeedAuction');
  }

  public async placeAuctionBid(bidAmount: number): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const cleanBid = Math.round(Number(bidAmount) || 0);
      if (cleanBid <= 0 || cleanBid > 100000000) {
        throw new GameRuleError('Enter a valid bid amount.');
      }

      await this.syncServerClock(false);

      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');

      await runTransaction(db, async (tx) => {
        const [roomSnap, playerSnap, aucSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(playerRef),
          tx.get(auctionStateRef),
        ]);
        if (!roomSnap.exists() || !playerSnap.exists() || !aucSnap.exists()) {
          throw new GameRuleError('Room or auction state not found.');
        }

        const roomData = roomSnap.data();
        const playerData = playerSnap.data();
        const auction = aucSnap.data() as Record<string, unknown>;
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';

        if (playerData.isBankrupt) {
          throw new GameRuleError('Bankrupt players cannot bid in auctions.');
        }
        if (auction.status !== 'active') {
          throw new GameRuleError('This auction has already ended.');
        }

        const nowMs = Math.max(0, Math.round(this.getSyncedNowMs()));
        if (nowMs > Number(auction.endsAt)) {
          throw new GameRuleError('Time expired for this auction.');
        }
        if (auction.highestBidderId === uid) {
          throw new GameRuleError('You already hold the highest bid.');
        }
        const passedList = Array.isArray(auction.passedPlayerIds)
          ? auction.passedPlayerIds.map((id) => String(id))
          : [];
        if (passedList.includes(uid)) {
          throw new GameRuleError('You already passed on this auction.');
        }

        const minRequired =
          Number(auction.currentBid) > 0
            ? Number(auction.currentBid) + Number(auction.minIncrement)
            : Number(auction.startingBid);
        if (cleanBid < minRequired) {
          throw new GameRuleError(
            `Minimum bid is ${formatMoneySimple(curr, minRequired)}.`
          );
        }

        const playerBal = Number(playerData.balance ?? 0);
        if (playerBal < cleanBid) {
          throw new GameRuleError(
            `Insufficient funds. Your balance is ${formatMoneySimple(curr, playerBal)}.`
          );
        }

        const antiSnipeWindowMs = 8000;
        const nextEndsAt =
          Number(auction.endsAt) - nowMs < antiSnipeWindowMs
            ? nowMs + antiSnipeWindowMs
            : Number(auction.endsAt);

        const nextPassed = passedList.filter((id) => id !== uid);
        const safeBidderName = (String(playerData.name || 'Player').trim() || 'Player').slice(0, 40);

        tx.update(auctionStateRef, {
          currentBid: cleanBid,
          highestBidderId: uid,
          highestBidderName: safeBidderName,
          endsAt: nextEndsAt,
          bidCount: Number(auction.bidCount ?? 0) + 1,
          passedPlayerIds: nextPassed,
          lastBidAt: nowMs,
          updatedAt: serverTimestamp(),
        });
      });
    }, 'placeAuctionBid');
  }

  public async passPropertyAuction(): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const state = store.getState();
      const currentAuction = state.board.activeAuction;
      if (!currentAuction) return;

      await this.syncServerClock(false);

      const freshPlayersSnap = await getDocs(
        query(collection(db, 'rooms', code, 'players'), limit(16))
      );
      const activePlayers = freshPlayersSnap.docs
        .filter((d) => !d.data().isBankrupt)
        .map((d) => String(d.data().id || d.id))
        .filter(Boolean);

      const baseSpace = MONOPOLY_GLOBAL_SPACES[currentAuction.spaceIndex];
      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const spaceRef = baseSpace
        ? doc(db, 'rooms', code, 'boardSpaces', baseSpace.id)
        : null;

      await runTransaction(db, async (tx) => {
        const [roomSnap, playerSnap, aucSnap, bsSnap, spaceSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(playerRef),
          tx.get(auctionStateRef),
          tx.get(boardStateRef),
          spaceRef ? tx.get(spaceRef) : Promise.resolve(null),
        ]);
        if (!roomSnap.exists() || !playerSnap.exists() || !aucSnap.exists()) return;
        const auction = aucSnap.data() as Record<string, unknown>;
        if (auction.status !== 'active') return;

        const playerData = playerSnap.data();
        if (playerData.isBankrupt) {
          throw new GameRuleError('Bankrupt players cannot participate in auctions.');
        }

        const nowMs = Math.max(0, Math.round(this.getSyncedNowMs()));
        if (nowMs > Number(auction.endsAt)) {
          throw new GameRuleError('Time expired for this auction.');
        }
        if (auction.highestBidderId === uid) {
          throw new GameRuleError('You currently hold the highest bid and cannot pass.');
        }

        const prevPassed = Array.isArray(auction.passedPlayerIds)
          ? auction.passedPlayerIds.map((id) => String(id))
          : [];
        if (prevPassed.includes(uid)) {
          return;
        }
        const nextPassed = [...prevPassed, uid].slice(0, 16);

        const roomData = roomSnap.data();
        const freshMembers: string[] = Array.isArray(roomData.memberUids)
          ? roomData.memberUids.map((v: unknown) => String(v))
          : [];
        const baseEligibleIds: string[] =
          activePlayers.length > 0
            ? activePlayers
            : bsSnap.exists() && Array.isArray(bsSnap.data().turnOrder)
              ? bsSnap.data().turnOrder.map((v: unknown) => String(v))
              : [];
        const eligibleIds =
          freshMembers.length > 0
            ? baseEligibleIds.filter((pid) => freshMembers.includes(pid))
            : baseEligibleIds;

        const remainingActiveOtherBidders = eligibleIds.filter(
          (pid) => pid !== auction.highestBidderId && !nextPassed.includes(pid)
        );
        const allPlayersPassed = remainingActiveOtherBidders.length === 0;

        if (!allPlayersPassed) {
          tx.update(auctionStateRef, {
            passedPlayerIds: nextPassed,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        // All competing players passed — settle immediately!
        const nextTurnPhaseAfterAuction: Exclude<TurnPhase, 'auction_active'> =
          auction.returnPhase === 'awaiting_roll' ||
          auction.returnPhase === 'awaiting_card' ||
          auction.returnPhase === 'awaiting_purchase_decision' ||
          auction.returnPhase === 'ready_to_end'
            ? auction.returnPhase
            : 'ready_to_end';
        const propName = String(auction.propertyName || baseSpace?.name || 'Property').slice(0, 48);
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const winnerId =
          typeof auction.highestBidderId === 'string' && auction.highestBidderId
            ? auction.highestBidderId
            : null;
        const winningBid = Number(auction.currentBid ?? 0);

        if (winnerId && winningBid > 0 && baseSpace && spaceRef) {
          const winnerRef = doc(db, 'rooms', code, 'players', winnerId);
          const winnerSnap = await tx.get(winnerRef);
          const winnerData = winnerSnap.exists() ? winnerSnap.data() : null;
          const winnerBal = Number(winnerData?.balance ?? 0);
          const spaceData = spaceSnap && spaceSnap.exists() ? spaceSnap.data() : null;
          const spaceStillUnowned =
            !spaceData || spaceData.ownershipStatus === 'unowned' || !spaceData.ownerId;

          if (winnerData && !winnerData.isBankrupt && winnerBal >= winningBid && spaceStillUnowned) {
            const resolved = resolveSpaceDeed(baseSpace, undefined);
            tx.update(winnerRef, {
              balance: winnerBal - winningBid,
              updatedAt: serverTimestamp(),
            });
            if (!settings.unlimitedBank) {
              tx.update(roomRef, {
                bankBalance: Number(roomData.bankBalance ?? 0) + winningBid,
                updatedAt: serverTimestamp(),
              });
            }
            if (spaceSnap && spaceSnap.exists()) {
              tx.update(spaceRef, {
                ownerId: winnerId,
                ownerName: String(winnerData.name).slice(0, 40),
                ownershipStatus: 'owned',
                houses: 0,
                hasHotel: false,
                updatedAt: serverTimestamp(),
              });
            } else if (resolved) {
              tx.set(spaceRef, {
                id: baseSpace.id,
                index: baseSpace.index,
                name: propName,
                purchasePrice: resolved.purchasePrice,
                mortgageValue: resolved.mortgageValue,
                baseRent: resolved.baseRent,
                rent1House: resolved.rent1House,
                rent2Houses: resolved.rent2Houses,
                rent3Houses: resolved.rent3Houses,
                rent4Houses: resolved.rent4Houses,
                rentHotel: resolved.rentHotel,
                houseCost: resolved.houseCost,
                hotelCost: resolved.hotelCost,
                ownerId: winnerId,
                ownerName: String(winnerData.name).slice(0, 40),
                ownershipStatus: 'owned',
                houses: 0,
                hasHotel: false,
                configStatus: resolved.configStatus,
                updatedAt: serverTimestamp(),
              });
            }

            const txId = createSafeId('tx');
            tx.set(doc(db, 'rooms', code, 'transactions', txId), {
              id: txId,
              type: 'bank_collect',
              fromId: winnerId,
              fromName: String(winnerData.name),
              toId: 'BANK',
              toName: 'Bank',
              amount: winningBid,
              note: `Auction Won: ${propName}`.slice(0, 100),
              createdBy: uid,
              createdAt: serverTimestamp(),
            });

            const totalBids = Math.max(1, Number(auction.bidCount ?? 1));
            const bidSummary = totalBids > 1 ? ` after ${totalBids} bids` : '';
            const ntfId = createSafeId('ntf');
            tx.set(
              doc(db, 'rooms', code, 'notifications', ntfId),
              buildNotificationDoc({
                id: ntfId,
                category: 'bank_collect',
                title: 'Property Auction Won',
                message: `${winnerData.name} won ${propName} at auction for ${formatMoneySimple(curr, winningBid)}${bidSummary}!`,
                amount: winningBid,
                highlight: true,
                createdBy: uid,
              })
            );

            tx.update(auctionStateRef, {
              status: 'settled',
              updatedAt: serverTimestamp(),
            });

            if (bsSnap.exists() && bsSnap.data().turnPhase === 'auction_active') {
              const prevLog: BoardActivityEntry[] = Array.isArray(bsSnap.data().activityLog)
                ? bsSnap.data().activityLog
                : [];
              const entry: BoardActivityEntry = {
                id: createSafeId('act'),
                actorId: winnerId,
                actorName: String(winnerData.name),
                summary: `${winnerData.name} won ${propName} at auction for ${formatMoneySimple(curr, winningBid)}.`.slice(0, 160),
                kind: 'config',
                ...(baseSpace ? { spaceIndex: baseSpace.index } : {}),
                createdAt: nowMs,
              };
              tx.update(boardStateRef, {
                turnPhase: nextTurnPhaseAfterAuction,
                activeAuction: deleteField(),
                activityLog: [entry, ...prevLog].slice(0, 25),
                updatedAt: serverTimestamp(),
              });
            }
            return;
          }
        }

        // No bids placed or highest bidder could not complete purchase
        const hadWinningBid = Boolean(winnerId && winningBid > 0);
        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Auction Ended Unsold',
            message: hadWinningBid
              ? `Auction for ${propName} closed unsold because the top bidder could not complete payment.`
              : `No bids were placed for ${propName}. It remains in the Bank stack.`,
            highlight: false,
            createdBy: uid,
          })
        );

        tx.update(auctionStateRef, {
          status: 'settled',
          updatedAt: serverTimestamp(),
        });

        if (bsSnap.exists() && bsSnap.data().turnPhase === 'auction_active') {
          const prevLog: BoardActivityEntry[] = Array.isArray(bsSnap.data().activityLog)
            ? bsSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(playerData.name),
            summary: (hadWinningBid
              ? `Auction for ${propName} ended unsold (payment unavailable).`
              : `Auction for ${propName} ended with no bids.`
            ).slice(0, 160),
            kind: 'config',
            ...(baseSpace ? { spaceIndex: baseSpace.index } : {}),
            createdAt: nowMs,
          };
          tx.update(boardStateRef, {
            turnPhase: nextTurnPhaseAfterAuction,
            activeAuction: deleteField(),
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'passPropertyAuction');
  }

  public async finalizePropertyAuction(
    auctionId?: string,
    forceByBanker = false
  ): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const currentAuction = store.getState().board.activeAuction;
      const roomRef = doc(db, 'rooms', code);
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const hintSpaceIndex = currentAuction?.spaceIndex;
      const hintBaseSpace =
        hintSpaceIndex !== undefined ? MONOPOLY_GLOBAL_SPACES[hintSpaceIndex] : undefined;
      const hintSpaceRef = hintBaseSpace
        ? doc(db, 'rooms', code, 'boardSpaces', hintBaseSpace.id)
        : null;

      try {
        await runTransaction(db, async (tx) => {
          const [roomSnap, aucSnap, bsSnap] = await Promise.all([
            tx.get(roomRef),
            tx.get(auctionStateRef),
            tx.get(boardStateRef),
          ]);
          if (!roomSnap.exists() || !aucSnap.exists()) return;
          const auction = aucSnap.data() as Record<string, unknown>;
          if (auction.status !== 'active') {
            return; // Already settled by another client
          }

          if (auctionId && auction.auctionId !== auctionId) {
            return;
          }

          const roomData = roomSnap.data();
          const isCreatorBanker = roomData.ownerUid
            ? roomData.ownerUid === uid
            : roomData.bankerId === uid;
          if (forceByBanker && !isCreatorBanker) {
            throw new GameRuleError('Only the Banker can close an auction before time expires.');
          }

          const nowMs = Math.max(0, Math.round(this.getSyncedNowMs()));
          if (!forceByBanker && nowMs < Number(auction.endsAt)) {
            return;
          }

          const spaceIdx = Number(auction.spaceIndex ?? 0);
          const baseSpace = MONOPOLY_GLOBAL_SPACES[spaceIdx];
          const spaceRef =
            hintSpaceRef && hintBaseSpace?.index === spaceIdx
              ? hintSpaceRef
              : baseSpace
                ? doc(db, 'rooms', code, 'boardSpaces', baseSpace.id)
                : null;

          const winnerId =
            typeof auction.highestBidderId === 'string' && auction.highestBidderId
              ? auction.highestBidderId
              : null;
          const winningBid = Number(auction.currentBid ?? 0);
          const winnerRef = winnerId ? doc(db, 'rooms', code, 'players', winnerId) : null;

          const [spaceSnap, winnerSnap] = await Promise.all([
            spaceRef ? tx.get(spaceRef) : Promise.resolve(null),
            winnerRef ? tx.get(winnerRef) : Promise.resolve(null),
          ]);

          const settings = roomData.settings as RoomSettings;
          const curr = settings.currencySymbol || '$';
          const propName = String(auction.propertyName || baseSpace?.name || 'Property').slice(0, 48);
          const nextTurnPhaseAfterAuction: Exclude<TurnPhase, 'auction_active'> =
            auction.returnPhase === 'awaiting_roll' ||
            auction.returnPhase === 'awaiting_card' ||
            auction.returnPhase === 'awaiting_purchase_decision' ||
            auction.returnPhase === 'ready_to_end'
              ? auction.returnPhase
              : 'ready_to_end';

          const spaceData = spaceSnap && spaceSnap.exists() ? spaceSnap.data() : null;
          const spaceStillUnowned =
            !spaceData || spaceData.ownershipStatus === 'unowned' || !spaceData.ownerId;
          const winnerData = winnerSnap && winnerSnap.exists() ? winnerSnap.data() : null;
          const winnerBal = Number(winnerData?.balance ?? 0);

          if (
            winnerId &&
            winnerRef &&
            winnerData &&
            !winnerData.isBankrupt &&
            winningBid > 0 &&
            winnerBal >= winningBid &&
            baseSpace &&
            spaceRef &&
            spaceStillUnowned
          ) {
            const resolved = resolveSpaceDeed(baseSpace, undefined);
            tx.update(winnerRef, {
              balance: winnerBal - winningBid,
              updatedAt: serverTimestamp(),
            });
            if (!settings.unlimitedBank) {
              tx.update(roomRef, {
                bankBalance: Number(roomData.bankBalance ?? 0) + winningBid,
                updatedAt: serverTimestamp(),
              });
            }
            if (spaceSnap && spaceSnap.exists()) {
              tx.update(spaceRef, {
                ownerId: winnerId,
                ownerName: String(winnerData.name).slice(0, 40),
                ownershipStatus: 'owned',
                houses: 0,
                hasHotel: false,
                updatedAt: serverTimestamp(),
              });
            } else if (resolved) {
              tx.set(spaceRef, {
                id: baseSpace.id,
                index: baseSpace.index,
                name: propName,
                purchasePrice: resolved.purchasePrice,
                mortgageValue: resolved.mortgageValue,
                baseRent: resolved.baseRent,
                rent1House: resolved.rent1House,
                rent2Houses: resolved.rent2Houses,
                rent3Houses: resolved.rent3Houses,
                rent4Houses: resolved.rent4Houses,
                rentHotel: resolved.rentHotel,
                houseCost: resolved.houseCost,
                hotelCost: resolved.hotelCost,
                ownerId: winnerId,
                ownerName: String(winnerData.name).slice(0, 40),
                ownershipStatus: 'owned',
                houses: 0,
                hasHotel: false,
                configStatus: resolved.configStatus,
                updatedAt: serverTimestamp(),
              });
            }

            const txId = createSafeId('tx');
            tx.set(doc(db, 'rooms', code, 'transactions', txId), {
              id: txId,
              type: 'bank_collect',
              fromId: winnerId,
              fromName: String(winnerData.name),
              toId: 'BANK',
              toName: 'Bank',
              amount: winningBid,
              note: `Auction Won: ${propName}`.slice(0, 100),
              createdBy: uid,
              createdAt: serverTimestamp(),
            });

            const totalBids = Math.max(1, Number(auction.bidCount ?? 1));
            const bidSummary = totalBids > 1 ? ` after ${totalBids} bids` : '';
            const ntfId = createSafeId('ntf');
            tx.set(
              doc(db, 'rooms', code, 'notifications', ntfId),
              buildNotificationDoc({
                id: ntfId,
                category: 'bank_collect',
                title: 'Property Auction Won',
                message: `${winnerData.name} won ${propName} at auction for ${formatMoneySimple(curr, winningBid)}${bidSummary}!`,
                amount: winningBid,
                highlight: true,
                createdBy: uid,
              })
            );

            tx.update(auctionStateRef, {
              status: 'settled',
              updatedAt: serverTimestamp(),
            });

            if (bsSnap.exists() && bsSnap.data().turnPhase === 'auction_active') {
              const prevLog: BoardActivityEntry[] = Array.isArray(bsSnap.data().activityLog)
                ? bsSnap.data().activityLog
                : [];
              const entry: BoardActivityEntry = {
                id: createSafeId('act'),
                actorId: winnerId,
                actorName: String(winnerData.name),
                summary: `${winnerData.name} won ${propName} at auction for ${formatMoneySimple(curr, winningBid)}.`.slice(0, 160),
                kind: 'config',
                ...(baseSpace ? { spaceIndex: baseSpace.index } : {}),
                createdAt: nowMs,
              };
              tx.update(boardStateRef, {
                turnPhase: nextTurnPhaseAfterAuction,
                activeAuction: deleteField(),
                activityLog: [entry, ...prevLog].slice(0, 25),
                updatedAt: serverTimestamp(),
              });
            }
            return;
          }

          const hadWinningBid = Boolean(winnerId && winningBid > 0);
          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'room',
              title: 'Auction Ended Unsold',
              message: hadWinningBid
                ? `Auction for ${propName} closed unsold because the top bidder could not complete payment.`
                : `Auction for ${propName} closed without a winning sale.`,
              highlight: false,
              createdBy: uid,
            })
          );

          tx.update(auctionStateRef, {
            status: 'settled',
            updatedAt: serverTimestamp(),
          });

          if (bsSnap.exists() && bsSnap.data().turnPhase === 'auction_active') {
            const prevLog: BoardActivityEntry[] = Array.isArray(bsSnap.data().activityLog)
              ? bsSnap.data().activityLog
              : [];
            const entry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: String(auction.startedByName || 'Banker'),
              summary: (hadWinningBid
                ? `Auction for ${propName} ended unsold (payment unavailable).`
                : `Auction for ${propName} ended with no sale.`
              ).slice(0, 160),
              kind: 'config',
              ...(baseSpace ? { spaceIndex: baseSpace.index } : {}),
              createdAt: nowMs,
            };
            tx.update(boardStateRef, {
              turnPhase: nextTurnPhaseAfterAuction,
              activeAuction: deleteField(),
              activityLog: [entry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (err) {
        if (!forceByBanker) {
          const msg = err instanceof Error ? err.message : String(err);
          const isContentionOrSettled =
            msg.includes('aborted') ||
            msg.includes('failed-precondition') ||
            !store.getState().board.activeAuction;
          if (isContentionOrSettled) {
            return;
          }
        }
        throw err;
      }
    }, 'finalizePropertyAuction');
  }

  public async saveBoardSpaceConfig(params: {
    spaceIndex: number;
    name: string;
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
    ownershipStatus: BoardSpaceOverride['ownershipStatus'];
    ownerId: string | null;
    ownerName: string | null;
    houses?: number;
    hasHotel?: boolean;
    configStatus: BoardSpaceOverride['configStatus'];
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const room = store.getState().room;
      const isCreatorBanker = room.ownerUid ? room.ownerUid === uid : room.bankerId === uid;
      if (!isCreatorBanker) {
        throw new GameRuleError('Only the Banker can configure board spaces and deed values.');
      }
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace) {
        throw new GameRuleError('Invalid board space index.');
      }
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);
      const clampNum = (n: number) => Math.max(0, Math.min(10000000, Math.round(Number(n) || 0)));

      const existingOverride = store.getState().board.spaceOverrides[params.spaceIndex];
      const isUnowned = params.ownershipStatus === 'unowned' || !params.ownerId;
      const nextHasHotel = isUnowned
        ? false
        : Boolean(params.hasHotel ?? existingOverride?.hasHotel);
      const nextHouses = isUnowned || nextHasHotel
        ? 0
        : Math.max(0, Math.min(4, Math.round(params.houses ?? existingOverride?.houses ?? 0)));

      const payload: Record<string, unknown> = {
        id: baseSpace.id,
        index: baseSpace.index,
        name: (params.name.trim() || baseSpace.name).slice(0, 48),
        purchasePrice: clampNum(params.purchasePrice),
        mortgageValue: clampNum(params.mortgageValue),
        baseRent: clampNum(params.baseRent),
        rent1House: clampNum(params.rent1House),
        rent2Houses: clampNum(params.rent2Houses),
        rent3Houses: clampNum(params.rent3Houses),
        rent4Houses: clampNum(params.rent4Houses),
        rentHotel: clampNum(params.rentHotel),
        houseCost: clampNum(params.houseCost),
        hotelCost: clampNum(params.hotelCost),
        ownershipStatus: isUnowned ? 'unowned' : params.ownershipStatus,
        houses: nextHouses,
        hasHotel: nextHasHotel,
        configStatus: params.configStatus,
        updatedAt: serverTimestamp(),
      };
      if (existingOverride?.groupName && existingOverride.groupName.trim()) {
        payload.groupName = existingOverride.groupName.trim().slice(0, 40);
      }
      if (existingOverride?.icon && /^[a-z0-9_]{1,32}$/.test(existingOverride.icon.trim().toLowerCase())) {
        payload.icon = existingOverride.icon.trim().toLowerCase();
      }
      if (existingOverride?.colorHex && /^#[0-9A-Fa-f]{6}$/.test(existingOverride.colorHex)) {
        payload.colorHex = existingOverride.colorHex;
      }
      if (
        typeof existingOverride?.taxAmount === 'number' &&
        Number.isFinite(existingOverride.taxAmount) &&
        existingOverride.taxAmount >= 0
      ) {
        payload.taxAmount = Math.round(existingOverride.taxAmount);
      }
      if (!isUnowned && params.ownerId) {
        payload.ownerId = params.ownerId;
        payload.ownerName = (params.ownerName || 'Player').slice(0, 40);
      }
      if (!isUnowned && params.ownershipStatus === 'mortgaged') {
        const defaultRounds = getMortgageDefaultRounds(store.getState().room.settings);
        if (
          typeof existingOverride?.mortgageRoundsRemaining === 'number' &&
          Number.isFinite(existingOverride.mortgageRoundsRemaining)
        ) {
          payload.mortgageRoundsRemaining = Math.max(
            0,
            Math.min(50, Math.round(existingOverride.mortgageRoundsRemaining))
          );
          if (
            typeof existingOverride.mortgagedAtRound === 'number' &&
            Number.isFinite(existingOverride.mortgagedAtRound)
          ) {
            payload.mortgagedAtRound = Math.max(
              0,
              Math.min(1000000, Math.round(existingOverride.mortgagedAtRound))
            );
          }
        } else if (defaultRounds > 0) {
          payload.mortgageRoundsRemaining = defaultRounds;
          payload.mortgagedAtRound = Math.max(
            0,
            Math.min(1000000, Math.round(Number(store.getState().board.gameState?.turnSeq ?? 1)))
          );
        }
      }

      await setDoc(spaceRef, payload);
    }, 'saveBoardSpaceConfig');
  }

  public async sendDeedToPlayer(params: {
    spaceIndex: number;
    playerId: string;
    collectPayment: boolean;
    customAmount?: number;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Selected space does not have a Title Deed.');
      }

      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', params.playerId);
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      const txId = createSafeId('tx');
      const txRef = doc(db, 'rooms', code, 'transactions', txId);
      const ntfId = createSafeId('ntf');
      const ntfRef = doc(db, 'rooms', code, 'notifications', ntfId);

      await runTransaction(db, async (tx) => {
        const [roomSnap, playerSnap, spaceSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(playerRef),
          tx.get(spaceRef),
        ]);
        if (!roomSnap.exists() || !playerSnap.exists()) {
          throw new GameRuleError('Room or recipient player not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can issue Title Deeds from the Bank Stack.');
        }

        const existingData = spaceSnap.exists() ? spaceSnap.data() : null;
        if (
          existingData &&
          (existingData.ownershipStatus === 'owned' || existingData.ownershipStatus === 'mortgaged') &&
          existingData.ownerId
        ) {
          throw new GameRuleError(
            `${String(existingData.name || baseSpace.name)} is already owned by ${String(existingData.ownerName || 'another player')}.`
          );
        }
        const resolved = resolveSpaceDeed(
          baseSpace,
          existingData
            ? {
                name: typeof existingData.name === 'string' ? existingData.name : undefined,
                purchasePrice: Number(existingData.purchasePrice ?? 0),
                mortgageValue: Number(existingData.mortgageValue ?? 0),
                baseRent: Number(existingData.baseRent ?? 0),
                rent1House: Number(existingData.rent1House ?? 0),
                rent2Houses: Number(existingData.rent2Houses ?? 0),
                rent3Houses: Number(existingData.rent3Houses ?? 0),
                rent4Houses: Number(existingData.rent4Houses ?? 0),
                rentHotel: Number(existingData.rentHotel ?? 0),
                houseCost: Number(existingData.houseCost ?? 0),
                hotelCost: Number(existingData.hotelCost ?? 0),
                ownerId: typeof existingData.ownerId === 'string' ? existingData.ownerId : null,
                ownerName: typeof existingData.ownerName === 'string' ? existingData.ownerName : null,
                ownershipStatus:
                  existingData.ownershipStatus === 'owned' || existingData.ownershipStatus === 'mortgaged'
                    ? existingData.ownershipStatus
                    : 'unowned',
                configStatus: existingData.configStatus === 'configured' ? 'configured' : 'placeholder',
              }
            : undefined
        );
        if (!resolved) {
          throw new GameRuleError('Title Deed details not found.');
        }

        const playerData = playerSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const chargeAmount = params.collectPayment
          ? Math.max(0, Math.round(params.customAmount ?? resolved.purchasePrice))
          : 0;

        if (chargeAmount > 0) {
          const playerBal = Number(playerData.balance ?? 0);
          if (playerBal < chargeAmount) {
            throw new GameRuleError(
              `${playerData.name} does not have enough funds (${formatMoneySimple(curr, chargeAmount)}) to purchase ${resolved.propertyName}.`
            );
          }
          tx.update(playerRef, {
            balance: playerBal - chargeAmount,
            updatedAt: serverTimestamp(),
          });
          if (!settings.unlimitedBank) {
            tx.update(roomRef, {
              bankBalance: Number(roomData.bankBalance ?? 0) + chargeAmount,
              updatedAt: serverTimestamp(),
            });
          }
          tx.set(txRef, {
            id: txId,
            type: 'bank_collect',
            fromId: playerData.id,
            fromName: String(playerData.name),
            toId: 'BANK',
            toName: 'Bank',
            amount: chargeAmount,
            note: `Title Deed: ${resolved.propertyName}`.slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        tx.set(spaceRef, {
          id: baseSpace.id,
          index: baseSpace.index,
          name: resolved.propertyName.slice(0, 48),
          purchasePrice: resolved.purchasePrice,
          mortgageValue: resolved.mortgageValue,
          baseRent: resolved.baseRent,
          rent1House: resolved.rent1House,
          rent2Houses: resolved.rent2Houses,
          rent3Houses: resolved.rent3Houses,
          rent4Houses: resolved.rent4Houses,
          rentHotel: resolved.rentHotel,
          houseCost: resolved.houseCost,
          hotelCost: resolved.hotelCost,
          ownerId: String(playerData.id),
          ownerName: String(playerData.name).slice(0, 40),
          ownershipStatus: 'owned',
          houses: 0,
          hasHotel: false,
          configStatus: resolved.configStatus,
          updatedAt: serverTimestamp(),
        });

        tx.set(
          ntfRef,
          buildNotificationDoc({
            id: ntfId,
            category: chargeAmount > 0 ? 'bank_collect' : 'room',
            title: 'Title Deed Issued',
            message:
              chargeAmount > 0
                ? `${playerData.name} paid ${formatMoneySimple(curr, chargeAmount)} and received the ${resolved.propertyName} Title Deed.`
                : `Bank sent the ${resolved.propertyName} Title Deed to ${playerData.name}.`,
            amount: chargeAmount > 0 ? chargeAmount : undefined,
            highlight: true,
            createdBy: uid,
          })
        );
      });
    }, 'sendDeedToPlayer');
  }

  public async returnDeedToBank(spaceIndex: number): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const room = store.getState().room;
      const isCreatorBanker = room.ownerUid ? room.ownerUid === uid : room.bankerId === uid;
      if (!isCreatorBanker) {
        throw new GameRuleError('Only the Banker can return a Title Deed to the Bank Stack.');
      }
      const baseSpace = MONOPOLY_GLOBAL_SPACES[spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Invalid Title Deed space.');
      }
      const existing = store.getState().board.spaceOverrides[spaceIndex];
      const resolved = resolveSpaceDeed(baseSpace, existing);
      if (!resolved) return;

      await setDoc(doc(db, 'rooms', code, 'boardSpaces', baseSpace.id), {
        id: baseSpace.id,
        index: baseSpace.index,
        name: resolved.propertyName.slice(0, 48),
        ...(resolved.groupName ? { groupName: resolved.groupName.slice(0, 40) } : {}),
        ...(resolved.icon ? { icon: resolved.icon.slice(0, 32) } : {}),
        ...(resolved.colorHex && /^#[0-9A-Fa-f]{6}$/.test(resolved.colorHex)
          ? { colorHex: resolved.colorHex }
          : {}),
        purchasePrice: resolved.purchasePrice,
        mortgageValue: resolved.mortgageValue,
        baseRent: resolved.baseRent,
        rent1House: resolved.rent1House,
        rent2Houses: resolved.rent2Houses,
        rent3Houses: resolved.rent3Houses,
        rent4Houses: resolved.rent4Houses,
        rentHotel: resolved.rentHotel,
        houseCost: resolved.houseCost,
        hotelCost: resolved.hotelCost,
        ownershipStatus: 'unowned',
        houses: 0,
        hasHotel: false,
        configStatus: resolved.configStatus,
        updatedAt: serverTimestamp(),
      });
    }, 'returnDeedToBank');
  }

  public async buyPropertyBuilding(spaceIndex: number): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[spaceIndex];
      if (!baseSpace || baseSpace.type !== 'property' || !baseSpace.defaultDeed) {
        throw new GameRuleError('Buildings can only be purchased on color-group properties.');
      }

      const citySpaces = MONOPOLY_GLOBAL_SPACES.filter((s) => s.type === 'property');
      const colorGroup = baseSpace.defaultDeed.colorGroup;
      const groupSpaces = getColorGroupSpaces(colorGroup);

      const roomRef = doc(db, 'rooms', code);
      const buyerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const targetSpaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      await runTransaction(db, async (tx) => {
        const [roomSnap, buyerSnap, boardSnap, auctionSnap, ...citySnaps] = await Promise.all([
          tx.get(roomRef),
          tx.get(buyerRef),
          tx.get(boardStateRef),
          tx.get(auctionStateRef),
          ...citySpaces.map((s) => tx.get(doc(db, 'rooms', code, 'boardSpaces', s.id))),
        ]);

        if (!roomSnap.exists() || !buyerSnap.exists()) {
          throw new GameRuleError('Room or player not found.');
        }

        const roomData = roomSnap.data();
        const buyerData = buyerSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const devLabels = getDevelopmentLabels(settings);
        const unitS = devLabels.unitSingular;
        const unitP = devLabels.unitPlural;
        const unitSLower = devLabels.hasCustomUnit ? unitS : unitS.toLowerCase();
        const unitPLower = devLabels.hasCustomUnit ? unitP : unitP.toLowerCase();
        const majorS = devLabels.majorSingular;
        const majorPLower = devLabels.hasCustomMajor ? devLabels.majorPlural : devLabels.majorPlural.toLowerCase();

        const snapByIndex = new Map<number, Record<string, unknown> | null>();
        citySpaces.forEach((s, i) => {
          const snap = citySnaps[i];
          snapByIndex.set(s.index, snap.exists() ? snap.data() : null);
        });

        const targetData = snapByIndex.get(baseSpace.index);
        if (!targetData || targetData.ownershipStatus !== 'owned' || targetData.ownerId !== uid) {
          throw new GameRuleError(`Only the property owner can buy ${unitPLower} or ${majorPLower} here.`);
        }

        const ownsFullGroup = groupSpaces.every((gs) => {
          const gData = snapByIndex.get(gs.index);
          return Boolean(gData && gData.ownerId === uid && gData.ownershipStatus === 'owned');
        });
        if (!ownsFullGroup) {
          throw new GameRuleError(
            `You must own all unmortgaged properties in this color group before buying ${unitPLower}.`
          );
        }

        let usedHouses = 0;
        let usedHotels = 0;
        for (const cs of citySpaces) {
          const d = snapByIndex.get(cs.index);
          if (!d || d.ownershipStatus !== 'owned') continue;
          if (Boolean(d.hasHotel)) {
            usedHotels += 1;
          } else {
            usedHouses += Math.max(0, Math.min(4, Math.round(Number(d.houses ?? 0))));
          }
        }

        const currentHasHotel = Boolean(targetData.hasHotel);
        const currentHouses = currentHasHotel
          ? 0
          : Math.max(0, Math.min(4, Math.round(Number(targetData.houses ?? 0))));

        if (currentHasHotel) {
          throw new GameRuleError(`${String(targetData.name || baseSpace.name)} already has a ${majorS}.`);
        }

        const resolved = resolveSpaceDeed(baseSpace, {
          name: typeof targetData.name === 'string' ? targetData.name : undefined,
          purchasePrice: Number(targetData.purchasePrice ?? 0),
          mortgageValue: Number(targetData.mortgageValue ?? 0),
          baseRent: Number(targetData.baseRent ?? 0),
          rent1House: Number(targetData.rent1House ?? 0),
          rent2Houses: Number(targetData.rent2Houses ?? 0),
          rent3Houses: Number(targetData.rent3Houses ?? 0),
          rent4Houses: Number(targetData.rent4Houses ?? 0),
          rentHotel: Number(targetData.rentHotel ?? 0),
          houseCost: Number(targetData.houseCost ?? 0),
          hotelCost: Number(targetData.hotelCost ?? 0),
          configStatus: targetData.configStatus === 'configured' ? 'configured' : 'placeholder',
        });
        if (!resolved) {
          throw new GameRuleError('Title Deed details not found.');
        }

        const upgradingToHotel = currentHouses === 4;
        let nextHouses = currentHouses;
        let nextHasHotel = false;
        let cost = 0;
        let nextRent = resolved.baseRent;

        if (upgradingToHotel) {
          if (usedHotels >= BANK_TOTAL_HOTELS) {
            throw new GameRuleError(
              `No ${majorPLower} left in the Bank (all ${BANK_TOTAL_HOTELS} ${majorPLower} are in use).`
            );
          }
          nextHouses = 0; // Return all 4 units to the Bank
          nextHasHotel = true;
          cost = Math.max(0, Math.round(Number(targetData.hotelCost ?? 0)));
          nextRent = resolved.rentHotel;
        } else {
          if (usedHouses >= BANK_TOTAL_HOUSES) {
            throw new GameRuleError(
              `No ${unitPLower} left in the Bank (all ${BANK_TOTAL_HOUSES} ${unitPLower} are in use).`
            );
          }
          nextHouses = currentHouses + 1;
          nextHasHotel = false;
          cost = Math.max(0, Math.round(Number(targetData.houseCost ?? 0)));
          nextRent = getCurrentDeedRent(
            { ...resolved, houses: nextHouses, hasHotel: false },
            groupSpaces.length,
            true
          );
        }

        const buyerBal = Number(buyerData.balance ?? 0);
        if (cost > 0 && buyerBal < cost) {
          throw new GameRuleError(
            `Not enough funds. You need ${formatMoneySimple(curr, cost)} for ${
              upgradingToHotel ? `a ${majorS}` : `${unitS} #${nextHouses}`
            }.`
          );
        }
        if (cost > 0) {
          this.assertAvailableCashAfterCommittedBid(
            auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
            uid,
            buyerBal,
            cost,
            curr
          );
        }

        if (cost > 0) {
          tx.update(buyerRef, {
            balance: buyerBal - cost,
            updatedAt: serverTimestamp(),
          });
          if (!settings.unlimitedBank) {
            tx.update(roomRef, {
              bankBalance: Number(roomData.bankBalance ?? 0) + cost,
              updatedAt: serverTimestamp(),
            });
          }
          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: 'bank_collect',
            fromId: uid,
            fromName: String(buyerData.name),
            toId: 'BANK',
            toName: 'Bank',
            amount: cost,
            note: (upgradingToHotel
              ? `${majorS} on ${resolved.propertyName} (returned 4 ${unitPLower})`
              : `${unitS} #${nextHouses} on ${resolved.propertyName}`
            ).slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        tx.update(targetSpaceRef, {
          houses: nextHouses,
          hasHotel: nextHasHotel,
          updatedAt: serverTimestamp(),
        });

        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'bank_collect',
            title: upgradingToHotel ? `${majorS} Built` : `${unitS} Built`,
            message: upgradingToHotel
              ? `${buyerData.name} bought a ${majorS} on ${resolved.propertyName} (4 ${unitPLower} returned to Bank; rent ${formatMoneySimple(curr, nextRent)}).`
              : `${buyerData.name} bought ${unitS} #${nextHouses} on ${resolved.propertyName} (rent ${formatMoneySimple(curr, nextRent)}).`,
            amount: cost > 0 ? cost : undefined,
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const summaryText = upgradingToHotel
            ? `${buyerData.name} bought a ${majorS} on ${resolved.propertyName} (4 ${unitPLower} returned to Bank).`
            : `${buyerData.name} bought ${unitS} #${nextHouses} on ${resolved.propertyName}.`;
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(buyerData.name),
            summary: summaryText.slice(0, 160),
            kind: 'config',
            spaceIndex: baseSpace.index,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'buyPropertyBuilding');
  }

  public async sellPropertyBuilding(params: {
    spaceIndex: number;
    target: 'bank' | 'player';
    hotelBankMode?: 'downgrade_to_4_houses' | 'sell_all_buildings';
    targetPlayerId?: string;
    targetSpaceIndex?: number;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace || baseSpace.type !== 'property' || !baseSpace.defaultDeed) {
        throw new GameRuleError('Buildings can only be sold from color-group properties.');
      }

      if (params.target === 'player') {
        if (!params.targetPlayerId || params.targetPlayerId === uid) {
          throw new GameRuleError('Select another player to receive this building.');
        }
        if (params.targetSpaceIndex === undefined || params.targetSpaceIndex === params.spaceIndex) {
          throw new GameRuleError('Select a destination property owned by that player.');
        }
      }

      const citySpaces = MONOPOLY_GLOBAL_SPACES.filter((s) => s.type === 'property');
      const roomRef = doc(db, 'rooms', code);
      const sellerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const targetSpaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);
      const destPlayerRef =
        params.target === 'player' && params.targetPlayerId
          ? doc(db, 'rooms', code, 'players', params.targetPlayerId)
          : null;

      await runTransaction(db, async (tx) => {
        const [roomSnap, sellerSnap, boardSnap, destPlayerSnap, ...citySnaps] = await Promise.all([
          tx.get(roomRef),
          tx.get(sellerRef),
          tx.get(boardStateRef),
          destPlayerRef ? tx.get(destPlayerRef) : Promise.resolve(null),
          ...citySpaces.map((s) => tx.get(doc(db, 'rooms', code, 'boardSpaces', s.id))),
        ]);

        if (!roomSnap.exists() || !sellerSnap.exists()) {
          throw new GameRuleError('Room or player not found.');
        }

        const roomData = roomSnap.data();
        const sellerData = sellerSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const devLabels = getDevelopmentLabels(settings);
        const unitS = devLabels.unitSingular;
        const unitP = devLabels.unitPlural;
        const unitSLower = devLabels.hasCustomUnit ? unitS : unitS.toLowerCase();
        const unitPLower = devLabels.hasCustomUnit ? unitP : unitP.toLowerCase();
        const majorS = devLabels.majorSingular;
        const majorSLower = devLabels.hasCustomMajor ? majorS : majorS.toLowerCase();
        const majorPLower = devLabels.hasCustomMajor ? devLabels.majorPlural : devLabels.majorPlural.toLowerCase();

        const snapByIndex = new Map<number, Record<string, unknown> | null>();
        citySpaces.forEach((s, i) => {
          const snap = citySnaps[i];
          snapByIndex.set(s.index, snap.exists() ? snap.data() : null);
        });

        const sourceData = snapByIndex.get(baseSpace.index);
        if (!sourceData || sourceData.ownershipStatus !== 'owned' || sourceData.ownerId !== uid) {
          throw new GameRuleError(`Only the property owner can sell ${unitPLower} or ${majorPLower} here.`);
        }

        const currentHasHotel = Boolean(sourceData.hasHotel);
        const currentHouses = currentHasHotel
          ? 0
          : Math.max(0, Math.min(4, Math.round(Number(sourceData.houses ?? 0))));

        if (!currentHasHotel && currentHouses <= 0) {
          throw new GameRuleError(`No ${unitPLower} or ${majorSLower} on this property to sell.`);
        }

        const sourceName = String(sourceData.name || baseSpace.name);

        if (params.target === 'bank') {
          let usedHouses = 0;
          for (const cs of citySpaces) {
            const d = snapByIndex.get(cs.index);
            if (!d || d.ownershipStatus !== 'owned' || Boolean(d.hasHotel)) continue;
            usedHouses += Math.max(0, Math.min(4, Math.round(Number(d.houses ?? 0))));
          }
          const remainingHouses = Math.max(0, BANK_TOTAL_HOUSES - usedHouses);

          const houseCost = Math.max(0, Math.round(Number(sourceData.houseCost ?? 0)));
          const hotelCost = Math.max(0, Math.round(Number(sourceData.hotelCost ?? houseCost)));

          let nextHouses = currentHouses;
          let nextHasHotel = false;
          let refund = 0;
          let actionText = '';

          if (!currentHasHotel) {
            nextHouses = currentHouses - 1;
            nextHasHotel = false;
            refund = Math.round(houseCost / 2);
            actionText = `sold 1 ${unitSLower} on ${sourceName} to the Bank for ${formatMoneySimple(curr, refund)}`;
          } else if (params.hotelBankMode === 'sell_all_buildings') {
            nextHouses = 0;
            nextHasHotel = false;
            refund = Math.round((houseCost * 4 + hotelCost) / 2);
            actionText = `sold ${majorS} & all 4 ${unitPLower} on ${sourceName} to the Bank for ${formatMoneySimple(curr, refund)}`;
          } else {
            if (remainingHouses < 4) {
              throw new GameRuleError(
                `Only ${remainingHouses} ${unitPLower} left in the Bank (need 4 to downgrade). Choose "Sell ${majorS} & All Buildings" instead.`
              );
            }
            nextHouses = 4;
            nextHasHotel = false;
            refund = Math.round(hotelCost / 2);
            actionText = `sold ${majorS} on ${sourceName} to the Bank for ${formatMoneySimple(curr, refund)} (downgraded to 4 ${unitPLower})`;
          }

          if (refund > 0 && !settings.unlimitedBank) {
            const bankBal = Number(roomData.bankBalance ?? 0);
            if (bankBal < refund) {
              throw new GameRuleError('Insufficient funds in Bank Vault for this payout.');
            }
            tx.update(roomRef, {
              bankBalance: bankBal - refund,
              updatedAt: serverTimestamp(),
            });
          }

          if (refund > 0) {
            tx.update(sellerRef, {
              balance: Number(sellerData.balance ?? 0) + refund,
              updatedAt: serverTimestamp(),
            });
            const txId = createSafeId('tx');
            tx.set(doc(db, 'rooms', code, 'transactions', txId), {
              id: txId,
              type: 'bank_pay',
              fromId: 'BANK',
              fromName: 'Bank',
              toId: uid,
              toName: String(sellerData.name),
              amount: refund,
              note: `Sold ${currentHasHotel ? majorS : unitS} on ${sourceName}`.slice(0, 100),
              createdBy: uid,
              createdAt: serverTimestamp(),
            });
          }

          tx.update(targetSpaceRef, {
            houses: nextHouses,
            hasHotel: nextHasHotel,
            updatedAt: serverTimestamp(),
          });

          const ntfId = createSafeId('ntf');
          tx.set(
            doc(db, 'rooms', code, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'bank_payout',
              title: currentHasHotel ? `${majorS} Sold to Bank` : `${unitS} Sold to Bank`,
              message: `${sellerData.name} ${actionText}.`,
              amount: refund > 0 ? refund : undefined,
              highlight: true,
              createdBy: uid,
            })
          );

          if (boardSnap.exists()) {
            const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
              ? boardSnap.data().activityLog
              : [];
            const entry: BoardActivityEntry = {
              id: createSafeId('act'),
              actorId: uid,
              actorName: String(sellerData.name),
              summary: `${sellerData.name} ${actionText}.`.slice(0, 160),
              kind: 'config',
              spaceIndex: baseSpace.index,
              createdAt: Date.now(),
            };
            tx.update(boardStateRef, {
              activityLog: [entry, ...prevLog].slice(0, 25),
              updatedAt: serverTimestamp(),
            });
          }
          return;
        }

        // Player-to-player building transfer (no cash deducted; money collected separately)
        if (!destPlayerSnap || !destPlayerSnap.exists()) {
          throw new GameRuleError('Recipient player not found.');
        }
        const destPlayerData = destPlayerSnap.data();
        if (destPlayerData.isBankrupt) {
          throw new GameRuleError(`${destPlayerData.name} is bankrupt and cannot receive buildings.`);
        }

        const destSpace = MONOPOLY_GLOBAL_SPACES[params.targetSpaceIndex!];
        if (!destSpace || destSpace.type !== 'property') {
          throw new GameRuleError('Destination must be a color-group property.');
        }
        const destData = snapByIndex.get(destSpace.index);
        if (
          !destData ||
          destData.ownershipStatus !== 'owned' ||
          destData.ownerId !== params.targetPlayerId
        ) {
          throw new GameRuleError(
            `${destPlayerData.name} must own an unmortgaged destination property.`
          );
        }

        const destName = String(destData.name || destSpace.name);
        const destHasHotel = Boolean(destData.hasHotel);
        const destHouses = destHasHotel
          ? 0
          : Math.max(0, Math.min(4, Math.round(Number(destData.houses ?? 0))));

        const destSpaceRef = doc(db, 'rooms', code, 'boardSpaces', destSpace.id);

        if (!currentHasHotel) {
          if (destHasHotel || destHouses >= 4) {
            throw new GameRuleError(`${destName} cannot hold another ${unitSLower}.`);
          }
          tx.update(targetSpaceRef, {
            houses: currentHouses - 1,
            hasHotel: false,
            updatedAt: serverTimestamp(),
          });
          tx.update(destSpaceRef, {
            houses: destHouses + 1,
            hasHotel: false,
            updatedAt: serverTimestamp(),
          });
        } else {
          if (destHasHotel) {
            throw new GameRuleError(`${destName} already has a ${majorS}.`);
          }
          tx.update(targetSpaceRef, {
            houses: 0,
            hasHotel: false,
            updatedAt: serverTimestamp(),
          });
          tx.update(destSpaceRef, {
            houses: 0,
            hasHotel: true,
            updatedAt: serverTimestamp(),
          });
        }

        const buildingWord = currentHasHotel ? majorS : unitS;
        const summaryText = `${sellerData.name} sent 1 ${buildingWord} from ${sourceName} to ${destPlayerData.name}'s ${destName}.`;

        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: `${buildingWord} Transferred`,
            message: summaryText.slice(0, 200),
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(sellerData.name),
            summary: summaryText.slice(0, 160),
            kind: 'config',
            spaceIndex: baseSpace.index,
            targetSpaceIndex: destSpace.index,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'sellPropertyBuilding');
  }

  public async togglePropertyMortgage(spaceIndex: number): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Invalid Title Deed space.');
      }

      const roomRef = doc(db, 'rooms', code);
      const ownerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      await runTransaction(db, async (tx) => {
        const [roomSnap, ownerSnap, boardSnap, auctionSnap, spaceSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(ownerRef),
          tx.get(boardStateRef),
          tx.get(auctionStateRef),
          tx.get(spaceRef),
        ]);
        if (!roomSnap.exists() || !ownerSnap.exists() || !spaceSnap.exists()) {
          throw new GameRuleError('Room, player, or property record not found.');
        }

        const roomData = roomSnap.data();
        const ownerData = ownerSnap.data();
        const existingData = spaceSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';

        if (existingData.ownerId !== uid) {
          throw new GameRuleError('Only the property owner can mortgage or unmortgage this deed.');
        }
        if (existingData.ownershipStatus !== 'owned' && existingData.ownershipStatus !== 'mortgaged') {
          throw new GameRuleError('This property is not currently owned.');
        }
        if (Boolean(existingData.hasHotel) || Number(existingData.houses ?? 0) > 0) {
          throw new GameRuleError('Sell all houses or hotels on this property before mortgaging.');
        }

        const propertyName = String(existingData.name || baseSpace.name);
        const mortgageValue = Math.max(0, Math.round(Number(existingData.mortgageValue ?? 0)));
        const unmortgageCost = getUnmortgageCost(mortgageValue);
        const unmortgageInterest = Math.max(0, unmortgageCost - mortgageValue);
        const ownerBal = Number(ownerData.balance ?? 0);
        const willMortgage = existingData.ownershipStatus === 'owned';

        if (willMortgage) {
          if (mortgageValue > 0 && !settings.unlimitedBank) {
            const bankBal = Number(roomData.bankBalance ?? 0);
            if (bankBal < mortgageValue) {
              throw new GameRuleError('Insufficient funds in Bank Vault for this mortgage payout.');
            }
            tx.update(roomRef, {
              bankBalance: bankBal - mortgageValue,
              updatedAt: serverTimestamp(),
            });
          }
          if (mortgageValue > 0) {
            tx.update(ownerRef, {
              balance: ownerBal + mortgageValue,
              updatedAt: serverTimestamp(),
            });
            const txId = createSafeId('tx');
            tx.set(doc(db, 'rooms', code, 'transactions', txId), {
              id: txId,
              type: 'bank_pay',
              fromId: 'BANK',
              fromName: 'Bank',
              toId: uid,
              toName: String(ownerData.name),
              amount: mortgageValue,
              note: `Mortgaged ${propertyName}`.slice(0, 100),
              createdBy: uid,
              createdAt: serverTimestamp(),
            });
          }
        } else {
          if (ownerBal < unmortgageCost) {
            throw new GameRuleError(
              `Insufficient funds. Need ${formatMoneySimple(curr, unmortgageCost)} (${formatMoneySimple(curr, mortgageValue)} + ${formatMoneySimple(curr, unmortgageInterest)} interest) to unmortgage ${propertyName}.`
            );
          }
          if (unmortgageCost > 0) {
            this.assertAvailableCashAfterCommittedBid(
              auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
              uid,
              ownerBal,
              unmortgageCost,
              curr
            );
          }
          if (unmortgageCost > 0) {
            tx.update(ownerRef, {
              balance: ownerBal - unmortgageCost,
              updatedAt: serverTimestamp(),
            });
            if (!settings.unlimitedBank) {
              tx.update(roomRef, {
                bankBalance: Number(roomData.bankBalance ?? 0) + unmortgageCost,
                updatedAt: serverTimestamp(),
              });
            }
            const txId = createSafeId('tx');
            tx.set(doc(db, 'rooms', code, 'transactions', txId), {
              id: txId,
              type: 'bank_collect',
              fromId: uid,
              fromName: String(ownerData.name),
              toId: 'BANK',
              toName: 'Bank',
              amount: unmortgageCost,
              note: `Unmortgaged ${propertyName} (incl. 10% interest)`.slice(0, 100),
              createdBy: uid,
              createdAt: serverTimestamp(),
            });
          }
        }

        const mortgageDefaultRounds = getMortgageDefaultRounds(settings);
        const currentRoundSeq = boardSnap.exists()
          ? Math.max(0, Math.min(1000000, Math.round(Number(boardSnap.data().turnSeq ?? 1))))
          : 0;
        const spaceUpdatePayload: Record<string, unknown> = {
          ownershipStatus: willMortgage ? 'mortgaged' : 'owned',
          houses: 0,
          hasHotel: false,
          updatedAt: serverTimestamp(),
        };
        if (willMortgage && mortgageDefaultRounds > 0) {
          spaceUpdatePayload.mortgageRoundsRemaining = mortgageDefaultRounds;
          spaceUpdatePayload.mortgagedAtRound = currentRoundSeq;
        } else {
          spaceUpdatePayload.mortgageRoundsRemaining = deleteField();
          spaceUpdatePayload.mortgagedAtRound = deleteField();
        }
        tx.update(spaceRef, spaceUpdatePayload);

        const summaryText = willMortgage
          ? `${ownerData.name} mortgaged ${propertyName} for ${formatMoneySimple(curr, mortgageValue)}.`
          : `${ownerData.name} unmortgaged ${propertyName} for ${formatMoneySimple(curr, unmortgageCost)} (incl. 10% interest).`;

        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: willMortgage ? 'bank_payout' : 'bank_collect',
            title: willMortgage ? 'Property Mortgaged' : 'Property Unmortgaged',
            message: summaryText.slice(0, 200),
            amount: willMortgage
              ? mortgageValue > 0
                ? mortgageValue
                : undefined
              : unmortgageCost > 0
                ? unmortgageCost
                : undefined,
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(ownerData.name),
            summary: summaryText.slice(0, 160),
            kind: 'config',
            spaceIndex: baseSpace.index,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'togglePropertyMortgage');
  }

  public async sellPropertyToBank(spaceIndex: number): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Invalid Title Deed space.');
      }

      const roomRef = doc(db, 'rooms', code);
      const ownerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      await runTransaction(db, async (tx) => {
        const [roomSnap, ownerSnap, boardSnap, spaceSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(ownerRef),
          tx.get(boardStateRef),
          tx.get(spaceRef),
        ]);
        if (!roomSnap.exists() || !ownerSnap.exists() || !spaceSnap.exists()) {
          throw new GameRuleError('Room, player, or property record not found.');
        }

        const roomData = roomSnap.data();
        const ownerData = ownerSnap.data();
        const existingData = spaceSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';

        if (existingData.ownerId !== uid) {
          throw new GameRuleError('Only the property owner can sell this property to the Bank.');
        }
        if (existingData.ownershipStatus !== 'owned' && existingData.ownershipStatus !== 'mortgaged') {
          throw new GameRuleError('This property is not currently owned.');
        }
        if (Boolean(existingData.hasHotel) || Number(existingData.houses ?? 0) > 0) {
          throw new GameRuleError('Sell all houses or hotels before selling this property to the Bank.');
        }
        const pledgedOnSell = getActivePledgedSpaceIndexes(store.getState().loans.items);
        if (pledgedOnSell.has(spaceIndex)) {
          throw new GameRuleError(
            'This property is pledged as loan collateral and cannot be sold until the loan is repaid.'
          );
        }

        const propertyName = String(existingData.name || baseSpace.name);
        const payout =
          existingData.ownershipStatus === 'owned'
            ? Math.max(0, Math.round(Number(existingData.mortgageValue ?? 0)))
            : 0;

        if (payout > 0 && !settings.unlimitedBank) {
          const bankBal = Number(roomData.bankBalance ?? 0);
          if (bankBal < payout) {
            throw new GameRuleError('Insufficient funds in Bank Vault to buy back this deed.');
          }
          tx.update(roomRef, {
            bankBalance: bankBal - payout,
            updatedAt: serverTimestamp(),
          });
        }

        if (payout > 0) {
          tx.update(ownerRef, {
            balance: Number(ownerData.balance ?? 0) + payout,
            updatedAt: serverTimestamp(),
          });
          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: 'bank_pay',
            fromId: 'BANK',
            fromName: 'Bank',
            toId: uid,
            toName: String(ownerData.name),
            amount: payout,
            note: `Sold ${propertyName} to Bank`.slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        tx.update(spaceRef, {
          ownerId: deleteField(),
          ownerName: deleteField(),
          ownershipStatus: 'unowned',
          houses: 0,
          hasHotel: false,
          mortgageRoundsRemaining: deleteField(),
          mortgagedAtRound: deleteField(),
          updatedAt: serverTimestamp(),
        });

        const summaryText =
          payout > 0
            ? `${ownerData.name} sold ${propertyName} to the Bank for ${formatMoneySimple(curr, payout)}.`
            : `${ownerData.name} returned mortgaged ${propertyName} to the Bank Stack.`;

        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: payout > 0 ? 'bank_payout' : 'room',
            title: 'Property Sold to Bank',
            message: summaryText.slice(0, 200),
            amount: payout > 0 ? payout : undefined,
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(ownerData.name),
            summary: summaryText.slice(0, 160),
            kind: 'config',
            spaceIndex: baseSpace.index,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'sellPropertyToBank');
  }

  public async transferPropertyToPlayer(params: {
    spaceIndex: number;
    targetPlayerId: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Invalid Title Deed space.');
      }
      if (!params.targetPlayerId || params.targetPlayerId === uid) {
        throw new GameRuleError('Select another player to receive this Title Deed.');
      }

      const ownerRef = doc(db, 'rooms', code, 'players', uid);
      const targetRef = doc(db, 'rooms', code, 'players', params.targetPlayerId);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      await runTransaction(db, async (tx) => {
        const [ownerSnap, targetSnap, boardSnap, spaceSnap] = await Promise.all([
          tx.get(ownerRef),
          tx.get(targetRef),
          tx.get(boardStateRef),
          tx.get(spaceRef),
        ]);
        if (!ownerSnap.exists() || !targetSnap.exists() || !spaceSnap.exists()) {
          throw new GameRuleError('Player or property record not found.');
        }

        const ownerData = ownerSnap.data();
        const targetData = targetSnap.data();
        const existingData = spaceSnap.data();

        if (existingData.ownerId !== uid) {
          throw new GameRuleError('Only the property owner can transfer this Title Deed.');
        }
        if (existingData.ownershipStatus !== 'owned' && existingData.ownershipStatus !== 'mortgaged') {
          throw new GameRuleError('This property is not currently owned.');
        }
        if (Boolean(existingData.hasHotel) || Number(existingData.houses ?? 0) > 0) {
          throw new GameRuleError('Sell or transfer houses/hotels before transferring this property deed.');
        }
        if (targetData.isBankrupt) {
          throw new GameRuleError(`${targetData.name} is bankrupt and cannot receive properties.`);
        }
        const pledgedOnTransfer = getActivePledgedSpaceIndexes(store.getState().loans.items);
        if (pledgedOnTransfer.has(params.spaceIndex)) {
          throw new GameRuleError(
            'This property is pledged as loan collateral and cannot be transferred until the loan is repaid.'
          );
        }

        const propertyName = String(existingData.name || baseSpace.name);

        tx.update(spaceRef, {
          ownerId: params.targetPlayerId,
          ownerName: String(targetData.name).slice(0, 40),
          updatedAt: serverTimestamp(),
        });

        const summaryText = `${ownerData.name} transferred ${propertyName} Title Deed to ${targetData.name}.`;

        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Property Deed Transferred',
            message: summaryText.slice(0, 200),
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(ownerData.name),
            summary: summaryText.slice(0, 160),
            kind: 'config',
            spaceIndex: baseSpace.index,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'transferPropertyToPlayer');
  }

  public async bankerTransferDeed(params: {
    spaceIndex: number;
    targetPlayerId: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Invalid Title Deed space.');
      }
      if (!params.targetPlayerId) {
        throw new GameRuleError('Select a player to receive this Title Deed.');
      }

      const roomRef = doc(db, 'rooms', code);
      const targetRef = doc(db, 'rooms', code, 'players', params.targetPlayerId);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      await runTransaction(db, async (tx) => {
        const [roomSnap, targetSnap, boardSnap, spaceSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(targetRef),
          tx.get(boardStateRef),
          tx.get(spaceRef),
        ]);
        if (!roomSnap.exists() || !targetSnap.exists() || !spaceSnap.exists()) {
          throw new GameRuleError('Room, player, or property record not found.');
        }

        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can reassign issued Title Deeds.');
        }

        const targetData = targetSnap.data();
        const existingData = spaceSnap.data();
        if (existingData.ownershipStatus !== 'owned' && existingData.ownershipStatus !== 'mortgaged') {
          throw new GameRuleError('This Title Deed is currently unowned.');
        }
        if (existingData.ownerId === params.targetPlayerId) {
          throw new GameRuleError(`${targetData.name} already owns this Title Deed.`);
        }
        if (Boolean(existingData.hasHotel) || Number(existingData.houses ?? 0) > 0) {
          throw new GameRuleError('Clear houses or hotels before transferring this deed.');
        }
        if (targetData.isBankrupt) {
          throw new GameRuleError(`${targetData.name} is bankrupt and cannot receive properties.`);
        }

        const prevOwnerName = String(existingData.ownerName || 'Previous Owner');
        const propertyName = String(existingData.name || baseSpace.name);

        tx.update(spaceRef, {
          ownerId: params.targetPlayerId,
          ownerName: String(targetData.name).slice(0, 40),
          updatedAt: serverTimestamp(),
        });

        const summaryText = `Banker transferred ${propertyName} Title Deed from ${prevOwnerName} to ${targetData.name}.`;
        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Property Deed Transferred',
            message: summaryText.slice(0, 200),
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: 'Banker',
            summary: summaryText.slice(0, 160),
            kind: 'config',
            spaceIndex: baseSpace.index,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'bankerTransferDeed');
  }

  public async useJailFreeCard(): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');

      await runTransaction(db, async (tx) => {
        const [playerSnap, boardSnap] = await Promise.all([
          tx.get(playerRef),
          tx.get(boardStateRef),
        ]);
        if (!playerSnap.exists()) {
          throw new GameRuleError('Player record not found.');
        }
        const playerData = playerSnap.data();
        if (!playerData.inJail) {
          throw new GameRuleError('You are not currently in Jail.');
        }
        const cards = Math.max(0, Math.round(Number(playerData.jailFreeCards ?? 0)));
        if (cards < 1) {
          throw new GameRuleError('You do not have a Get Out of Jail Free card.');
        }

        tx.update(playerRef, {
          inJail: false,
          jailAttempts: 0,
          jailFreeCards: cards - 1,
          updatedAt: serverTimestamp(),
        });

        const summaryText = `${playerData.name} used a Get Out of Jail Free card and left Jail.`;
        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Escaped Jail',
            message: summaryText.slice(0, 200),
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(playerData.name),
            summary: summaryText.slice(0, 160),
            kind: 'move',
            spaceIndex: 10,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'useJailFreeCard');
  }

  public async payJailBail(): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const playerRef = doc(db, 'rooms', code, 'players', uid);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');

      await runTransaction(db, async (tx) => {
        const [roomSnap, playerSnap, boardSnap, auctionSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(playerRef),
          tx.get(boardStateRef),
          tx.get(auctionStateRef),
        ]);
        if (!roomSnap.exists() || !playerSnap.exists()) {
          throw new GameRuleError('Room or player record not found.');
        }

        const roomData = roomSnap.data();
        const playerData = playerSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';

        if (!playerData.inJail) {
          throw new GameRuleError('You are not currently in Jail.');
        }

        const bailAmount = getJailBailFine(settings);
        const playerBal = Number(playerData.balance ?? 0);
        if (playerBal < bailAmount) {
          throw new GameRuleError(
            `Insufficient funds. Bail costs ${formatMoneySimple(curr, bailAmount)}.`
          );
        }
        if (bailAmount > 0) {
          this.assertAvailableCashAfterCommittedBid(
            auctionSnap.exists() ? (auctionSnap.data() as Record<string, unknown>) : null,
            uid,
            playerBal,
            bailAmount,
            curr
          );
        }

        tx.update(playerRef, {
          balance: playerBal - bailAmount,
          inJail: false,
          jailAttempts: 0,
          updatedAt: serverTimestamp(),
        });

        if (bailAmount > 0 && !settings.unlimitedBank) {
          tx.update(roomRef, {
            bankBalance: Number(roomData.bankBalance ?? 0) + bailAmount,
            updatedAt: serverTimestamp(),
          });
        }

        const txId = createSafeId('tx');
        tx.set(doc(db, 'rooms', code, 'transactions', txId), {
          id: txId,
          type: 'bank_collect',
          fromId: uid,
          fromName: String(playerData.name),
          toId: 'BANK',
          toName: 'Bank',
          amount: bailAmount,
          note: 'Paid Jail bail',
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        const summaryText = `${playerData.name} paid ${formatMoneySimple(curr, bailAmount)} bail to leave Jail.`;
        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'bank_collect',
            title: 'Paid Jail Bail',
            message: summaryText.slice(0, 200),
            amount: bailAmount,
            highlight: false,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(playerData.name),
            summary: summaryText.slice(0, 160),
            kind: 'move',
            spaceIndex: 10,
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'payJailBail');
  }

  public async transferJailFreeCard(targetPlayerId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      if (!targetPlayerId || targetPlayerId === uid) {
        throw new GameRuleError('Select another player to send your Get Out of Jail Free card to.');
      }

      const senderRef = doc(db, 'rooms', code, 'players', uid);
      const targetRef = doc(db, 'rooms', code, 'players', targetPlayerId);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');

      await runTransaction(db, async (tx) => {
        const [senderSnap, targetSnap, boardSnap] = await Promise.all([
          tx.get(senderRef),
          tx.get(targetRef),
          tx.get(boardStateRef),
        ]);
        if (!senderSnap.exists() || !targetSnap.exists()) {
          throw new GameRuleError('Sender or recipient player not found.');
        }

        const senderData = senderSnap.data();
        const targetData = targetSnap.data();
        const senderCards = Math.max(0, Math.round(Number(senderData.jailFreeCards ?? 0)));
        if (senderCards < 1) {
          throw new GameRuleError('You do not have a Get Out of Jail Free card to send.');
        }
        if (targetData.isBankrupt) {
          throw new GameRuleError(`${targetData.name} is bankrupt and cannot receive cards.`);
        }
        const targetCards = Math.max(0, Math.round(Number(targetData.jailFreeCards ?? 0)));

        tx.update(senderRef, {
          jailFreeCards: senderCards - 1,
          updatedAt: serverTimestamp(),
        });
        tx.update(targetRef, {
          jailFreeCards: Math.min(16, targetCards + 1),
          updatedAt: serverTimestamp(),
        });

        const summaryText = `${senderData.name} sent a Get Out of Jail Free card to ${targetData.name}.`;
        const ntfId = createSafeId('ntf');
        tx.set(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Jail Card Transferred',
            message: summaryText.slice(0, 200),
            highlight: true,
            createdBy: uid,
          })
        );

        if (boardSnap.exists()) {
          const prevLog: BoardActivityEntry[] = Array.isArray(boardSnap.data().activityLog)
            ? boardSnap.data().activityLog
            : [];
          const entry: BoardActivityEntry = {
            id: createSafeId('act'),
            actorId: uid,
            actorName: String(senderData.name),
            summary: summaryText.slice(0, 160),
            kind: 'card',
            createdAt: Date.now(),
          };
          tx.update(boardStateRef, {
            activityLog: [entry, ...prevLog].slice(0, 25),
            updatedAt: serverTimestamp(),
          });
        }
      });
    }, 'transferJailFreeCard');
  }

  public async updateDeedState(params: {
    spaceIndex: number;
    houses: number;
    hasHotel: boolean;
    ownershipStatus: 'owned' | 'mortgaged';
    chargeAmount?: number;
    paymentNote?: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Invalid Title Deed space.');
      }

      const citySpaces = MONOPOLY_GLOBAL_SPACES.filter((s) => s.type === 'property');
      const roomRef = doc(db, 'rooms', code);
      const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
      const spaceRef = doc(db, 'rooms', code, 'boardSpaces', baseSpace.id);

      await runTransaction(db, async (tx) => {
        const [roomSnap, boardSnap, spaceSnap, ...citySnaps] = await Promise.all([
          tx.get(roomRef),
          tx.get(boardStateRef),
          tx.get(spaceRef),
          ...citySpaces.map((s) => tx.get(doc(db, 'rooms', code, 'boardSpaces', s.id))),
        ]);
        if (!roomSnap.exists()) {
          throw new GameRuleError('Room not found.');
        }
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          throw new GameRuleError('Only the Banker can update buildings or mortgage status.');
        }
        if (!spaceSnap.exists()) {
          throw new GameRuleError('Property must be owned before managing houses or hotels.');
        }
        const existingData = spaceSnap.data();
        const ownerId = typeof existingData.ownerId === 'string' ? existingData.ownerId : null;
        if (!ownerId || existingData.ownershipStatus === 'unowned') {
          throw new GameRuleError('Property must be owned before managing houses or hotels.');
        }

        const nextHasHotel = params.ownershipStatus === 'mortgaged' ? false : Boolean(params.hasHotel);
        const nextHouses =
          params.ownershipStatus === 'mortgaged' || nextHasHotel
            ? 0
            : Math.max(0, Math.min(4, Math.round(params.houses)));

        if (baseSpace.type === 'property' && params.ownershipStatus === 'owned') {
          let otherHouses = 0;
          let otherHotels = 0;
          citySpaces.forEach((s, i) => {
            if (s.index === baseSpace.index) return;
            const snap = citySnaps[i];
            if (!snap.exists()) return;
            const d = snap.data();
            if (d.ownershipStatus !== 'owned') return;
            if (Boolean(d.hasHotel)) {
              otherHotels += 1;
            } else {
              otherHouses += Math.max(0, Math.min(4, Math.round(Number(d.houses ?? 0))));
            }
          });
          const totalHousesAfter = otherHouses + (nextHasHotel ? 0 : nextHouses);
          const totalHotelsAfter = otherHotels + (nextHasHotel ? 1 : 0);
          const devLabelsDeed = getDevelopmentLabels(roomData.settings as RoomSettings);
          const unitPLowerDeed = devLabelsDeed.hasCustomUnit ? devLabelsDeed.unitPlural : 'houses';
          const majorPLowerDeed = devLabelsDeed.hasCustomMajor ? devLabelsDeed.majorPlural : 'hotels';
          if (totalHousesAfter > BANK_TOTAL_HOUSES) {
            throw new GameRuleError(
              `Bank ${unitPLowerDeed} limit reached (${BANK_TOTAL_HOUSES} ${unitPLowerDeed} max across the board).`
            );
          }
          if (totalHotelsAfter > BANK_TOTAL_HOTELS) {
            throw new GameRuleError(
              `Bank ${majorPLowerDeed} limit reached (${BANK_TOTAL_HOTELS} ${majorPLowerDeed} max across the board).`
            );
          }
        }

        const charge = Math.max(0, Math.round(params.chargeAmount || 0));
        if (charge > 0) {
          const ownerRef = doc(db, 'rooms', code, 'players', ownerId);
          const ownerSnap = await tx.get(ownerRef);
          if (!ownerSnap.exists()) {
            throw new GameRuleError('Property owner not found.');
          }
          const ownerData = ownerSnap.data();
          const ownerBal = Number(ownerData.balance ?? 0);
          const settings = roomData.settings as RoomSettings;
          const curr = settings.currencySymbol || '$';
          if (ownerBal < charge) {
            throw new GameRuleError(
              `${ownerData.name} does not have enough funds (${formatMoneySimple(curr, charge)}).`
            );
          }
          tx.update(ownerRef, {
            balance: ownerBal - charge,
            updatedAt: serverTimestamp(),
          });
          if (!settings.unlimitedBank) {
            tx.update(roomRef, {
              bankBalance: Number(roomData.bankBalance ?? 0) + charge,
              updatedAt: serverTimestamp(),
            });
          }
          const txId = createSafeId('tx');
          tx.set(doc(db, 'rooms', code, 'transactions', txId), {
            id: txId,
            type: 'bank_collect',
            fromId: ownerId,
            fromName: String(ownerData.name),
            toId: 'BANK',
            toName: 'Bank',
            amount: charge,
            note: (params.paymentNote || `Building update: ${existingData.name}`).slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        const deedUpdatePayload: Record<string, unknown> = {
          ownershipStatus: params.ownershipStatus,
          houses: nextHouses,
          hasHotel: nextHasHotel,
          updatedAt: serverTimestamp(),
        };
        if (params.ownershipStatus === 'mortgaged') {
          if (existingData.ownershipStatus !== 'mortgaged') {
            const defaultRounds = getMortgageDefaultRounds(roomData.settings as RoomSettings);
            if (defaultRounds > 0) {
              deedUpdatePayload.mortgageRoundsRemaining = defaultRounds;
              deedUpdatePayload.mortgagedAtRound = boardSnap.exists()
                ? Math.max(0, Math.min(1000000, Math.round(Number(boardSnap.data().turnSeq ?? 1))))
                : 0;
            } else {
              deedUpdatePayload.mortgageRoundsRemaining = deleteField();
              deedUpdatePayload.mortgagedAtRound = deleteField();
            }
          }
        } else {
          deedUpdatePayload.mortgageRoundsRemaining = deleteField();
          deedUpdatePayload.mortgagedAtRound = deleteField();
        }
        tx.update(spaceRef, deedUpdatePayload);
      });
    }, 'updateDeedState');
  }

  public async saveBoardCard(card: BoardCard): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const room = store.getState().room;
      const isCreatorBanker = room.ownerUid ? room.ownerUid === uid : room.bankerId === uid;
      if (!isCreatorBanker) {
        throw new GameRuleError('Only the Banker can manage Chance and Community Chest cards.');
      }
      const deck: CardDeckType = card.deck === 'community_chest' ? 'community_chest' : 'chance';
      const safeId = card.id && /^[a-zA-Z0-9_-]{1,64}$/.test(card.id)
        ? card.id
        : createSafeId('card');
      const passGoAmount = Math.max(
        0,
        Math.round(Number(room.settings?.passGoAmount ?? 2000))
      );
      const actionType = normalizeCardActionType(card.actionType);
      const params = sanitizeCardParams(actionType, card.params);
      const computedSummary = formatCardActionSummary(
        { actionType, params, actionSummary: card.actionSummary },
        passGoAmount,
        MONOPOLY_GLOBAL_SPACES,
        getDevelopmentLabels(room.settings)
      );
      const cardDoc = {
        id: safeId,
        deck,
        title: card.title.trim().slice(0, 80) || 'Untitled Card',
        description: card.description.trim().slice(0, 300) || 'Card instructions.',
        category: getCardCategoryForAction(actionType),
        actionSummary: (card.actionSummary.trim() || computedSummary).slice(0, 120),
        actionType,
        params,
        isPlaceholder: Boolean(card.isPlaceholder),
        updatedAt: serverTimestamp(),
      };

      const existingDeckCards = store
        .getState()
        .board.customCards.filter((c) => c.deck === deck);

      if (existingDeckCards.length === 0) {
        // Materialize all preloaded deck cards alongside the edit/addition so the other 15 cards remain active
        const defaults =
          deck === 'chance' ? DEFAULT_CHANCE_CARDS : DEFAULT_COMMUNITY_CHEST_CARDS;
        const batch = writeBatch(db);
        let replaced = false;
        for (const d of defaults) {
          if (d.id === safeId) {
            batch.set(doc(db, 'rooms', code, 'boardCards', safeId), cardDoc);
            replaced = true;
          } else {
            batch.set(doc(db, 'rooms', code, 'boardCards', d.id), {
              ...d,
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (!replaced) {
          batch.set(doc(db, 'rooms', code, 'boardCards', safeId), cardDoc);
        }
        await batch.commit();
        return;
      }

      await setDoc(doc(db, 'rooms', code, 'boardCards', safeId), cardDoc);
    }, 'saveBoardCard');
  }

  public async deleteBoardCard(cardId: string, deckHint?: CardDeckType): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const room = store.getState().room;
      const isCreatorBanker = room.ownerUid ? room.ownerUid === uid : room.bankerId === uid;
      if (!isCreatorBanker) {
        throw new GameRuleError('Only the Banker can delete cards.');
      }
      const customCards = store.getState().board.customCards;
      const customTarget = customCards.find((c) => c.id === cardId);
      const inferredDeck: CardDeckType | undefined =
        deckHint ??
        customTarget?.deck ??
        (DEFAULT_CHANCE_CARDS.some((c) => c.id === cardId)
          ? 'chance'
          : DEFAULT_COMMUNITY_CHEST_CARDS.some((c) => c.id === cardId)
            ? 'community_chest'
            : undefined);

      if (inferredDeck) {
        const existingDeckCards = customCards.filter((c) => c.deck === inferredDeck);
        if (existingDeckCards.length === 0) {
          const defaults =
            inferredDeck === 'chance' ? DEFAULT_CHANCE_CARDS : DEFAULT_COMMUNITY_CHEST_CARDS;
          const remaining = defaults.filter((d) => d.id !== cardId);
          if (remaining.length === 0) {
            throw new GameRuleError('At least one card must remain in the deck.');
          }
          const batch = writeBatch(db);
          for (const d of remaining) {
            batch.set(doc(db, 'rooms', code, 'boardCards', d.id), {
              ...d,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          return;
        }
        if (existingDeckCards.length <= 1 && customTarget) {
          throw new GameRuleError('At least one card must remain in the deck.');
        }
      }

      await deleteDoc(doc(db, 'rooms', code, 'boardCards', cardId));
    }, 'deleteBoardCard');
  }

  public async resetBoardDeckDefaults(deck: CardDeckType): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const room = store.getState().room;
      const isCreatorBanker = room.ownerUid ? room.ownerUid === uid : room.bankerId === uid;
      if (!isCreatorBanker) {
        throw new GameRuleError('Only the Banker can reset card decks.');
      }
      const existing = store.getState().board.customCards.filter((c) => c.deck === deck);
      const batch = writeBatch(db);
      for (const c of existing) {
        batch.delete(doc(db, 'rooms', code, 'boardCards', c.id));
      }
      const defaults =
        deck === 'chance' ? DEFAULT_CHANCE_CARDS : DEFAULT_COMMUNITY_CHEST_CARDS;
      for (const d of defaults) {
        batch.set(doc(db, 'rooms', code, 'boardCards', d.id), {
          ...d,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }, 'resetBoardDeckDefaults');
  }

  public async importBoardSetup(setup: BoardSetupJson): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const roomSnap = await getDocFromServer(roomRef);
      if (!roomSnap.exists()) throw new GameRuleError('Room not found.');
      const roomData = roomSnap.data();
      const isCreatorBanker = roomData.ownerUid
        ? roomData.ownerUid === uid
        : roomData.bankerId === uid;
      if (!isCreatorBanker) {
        throw new GameRuleError('Only the Banker can import a board setup or theme.');
      }

      const prevSettings = roomData.settings as RoomSettings;
      const clampMoney = (n: number | undefined, fallback: number) =>
        Math.max(0, Math.min(10000000, Math.round(Number.isFinite(n) ? Number(n) : fallback)));

      const rawPassGoCandidate =
        setup.settings?.passGoAmount ?? setup.meta.goSalary ?? prevSettings.passGoAmount;
      const nextPassGo = Math.max(
        0,
        Math.min(
          100000,
          Math.round(Number.isFinite(Number(rawPassGoCandidate)) ? Number(rawPassGoCandidate) : 2000)
        )
      );
      const importedChanceTileName = setup.tiles.find((t) => t.index === 7)?.name?.trim();
      const importedChestTileName = setup.tiles.find((t) => t.index === 2)?.name?.trim();
      const resolvedChanceDeckName = (
        setup.meta.chanceDeckName?.trim() ||
        (importedChanceTileName && importedChanceTileName.toLowerCase() !== 'chance'
          ? importedChanceTileName
          : prevSettings.chanceDeckName?.trim() || '')
      ).slice(0, 40);
      const resolvedChestDeckName = (
        setup.meta.communityChestDeckName?.trim() ||
        (importedChestTileName && importedChestTileName.toLowerCase() !== 'community chest'
          ? importedChestTileName
          : prevSettings.communityChestDeckName?.trim() || '')
      ).slice(0, 40);
      const hexRe = /^#[0-9A-Fa-f]{6}$/;
      const rawPrevAccent = typeof prevSettings.boardAccentColor === 'string' ? prevSettings.boardAccentColor.trim() : '';
      const rawPrevSurface = typeof prevSettings.boardSurfaceColor === 'string' ? prevSettings.boardSurfaceColor.trim() : '';
      const resolvedAccentColor =
        setup.meta.accentColor && hexRe.test(setup.meta.accentColor.trim())
          ? setup.meta.accentColor.trim().toUpperCase()
          : hexRe.test(rawPrevAccent)
            ? rawPrevAccent.toUpperCase()
            : '';
      const resolvedSurfaceColor =
        setup.meta.surfaceColor && hexRe.test(setup.meta.surfaceColor.trim())
          ? setup.meta.surfaceColor.trim().toUpperCase()
          : hexRe.test(rawPrevSurface)
            ? rawPrevSurface.toUpperCase()
            : '';
      const safePrevStartingCash =
        Number.isFinite(Number(prevSettings.startingCash))
          ? Math.max(0, Math.min(1000000, Math.round(Number(prevSettings.startingCash))))
          : 15000;
      const nextSettings: RoomSettings = {
        name: (prevSettings.name?.trim() || DEFAULT_THEME_NAME).slice(0, 40),
        currencySymbol: (setup.meta.currencySymbol?.trim() || prevSettings.currencySymbol?.trim() || '$').slice(
          0,
          4
        ),
        currencyCode: (
          setup.meta.currencyCode?.trim() ||
          prevSettings.currencyCode?.trim() ||
          setup.meta.currencySymbol?.trim() ||
          'USD'
        )
          .toUpperCase()
          .slice(0, 8),
        themeName: (setup.meta.themeName?.trim() || setup.meta.edition?.trim() || 'Custom Board').slice(0, 48),
        boardName: (setup.meta.boardName?.trim() || 'MONOPOLY').slice(0, 32),
        edition: (setup.meta.edition?.trim() || setup.meta.themeName?.trim() || DEFAULT_THEME_NAME).slice(0, 36),
        newspaperName: (setup.meta.newspaperName?.trim() || prevSettings.newspaperName?.trim() || 'The Mono Chronicle').slice(0, 48),
        ...(resolvedChanceDeckName ? { chanceDeckName: resolvedChanceDeckName } : {}),
        ...(resolvedChestDeckName ? { communityChestDeckName: resolvedChestDeckName } : {}),
        ...(setup.meta.developmentUnitSingular?.trim()
          ? { developmentUnitSingular: setup.meta.developmentUnitSingular.trim().slice(0, 24) }
          : {}),
        ...(setup.meta.developmentUnitPlural?.trim()
          ? { developmentUnitPlural: setup.meta.developmentUnitPlural.trim().slice(0, 24) }
          : {}),
        ...(setup.meta.developmentMajorSingular?.trim()
          ? { developmentMajorSingular: setup.meta.developmentMajorSingular.trim().slice(0, 24) }
          : {}),
        ...(setup.meta.developmentMajorPlural?.trim()
          ? { developmentMajorPlural: setup.meta.developmentMajorPlural.trim().slice(0, 24) }
          : {}),
        ...(resolvedAccentColor ? { boardAccentColor: resolvedAccentColor } : {}),
        ...(resolvedSurfaceColor ? { boardSurfaceColor: resolvedSurfaceColor } : {}),
        startingCash:
          setup.settings?.startingCash !== undefined && Number.isFinite(setup.settings.startingCash)
            ? Math.max(0, Math.min(1000000, Math.round(setup.settings.startingCash)))
            : safePrevStartingCash,
        passGoAmount: nextPassGo,
        jailBailFine:
          setup.settings?.jailBailFine !== undefined && Number.isFinite(setup.settings.jailBailFine)
            ? Math.max(0, Math.min(100000, Math.round(setup.settings.jailBailFine)))
            : Math.max(0, Math.min(100000, Math.round(getJailBailFine(prevSettings)))),
        mortgageDefaultRounds:
          setup.settings?.mortgageDefaultRounds !== undefined &&
          Number.isFinite(setup.settings.mortgageDefaultRounds)
            ? Math.max(0, Math.min(50, Math.round(setup.settings.mortgageDefaultRounds)))
            : Math.max(0, Math.min(50, Math.round(getMortgageDefaultRounds(prevSettings)))),
        unlimitedBank: Boolean(prevSettings.unlimitedBank),
      };

      const tagError = (err: unknown, path: string, op: OperationType, diag?: string): never => {
        if (err && typeof err === 'object') {
          (err as { __firestorePath?: string; __firestoreOp?: OperationType; __firestoreDiag?: string }).__firestorePath = path;
          (err as { __firestorePath?: string; __firestoreOp?: OperationType; __firestoreDiag?: string }).__firestoreOp = op;
          if (diag) {
            (err as { __firestoreDiag?: string }).__firestoreDiag = diag;
          }
        }
        throw err;
      };

      // Fetch current Firestore snapshots with safe bounds to preserve live ownership & clear obsolete cards
      const [spacesSnap, cardsSnap] = await Promise.all([
        getDocs(query(collection(db, 'rooms', code, 'boardSpaces'), limit(40))).catch((err) =>
          tagError(err, `rooms/${code}/boardSpaces`, OperationType.LIST)
        ),
        getDocs(query(collection(db, 'rooms', code, 'boardCards'), limit(120))).catch((err) =>
          tagError(err, `rooms/${code}/boardCards`, OperationType.LIST)
        ),
      ]);

      const existingSpacesById = new Map<string, Record<string, unknown>>();
      for (const d of spacesSnap.docs) {
        existingSpacesById.set(d.id, d.data());
      }

      // Step 1: Update room settings first so subsequent board writes see committed room metadata
      await updateDoc(roomRef, {
        settings: nextSettings,
        updatedAt: serverTimestamp(),
      }).catch(async (err) => {
        const idRe = /^[a-zA-Z0-9_-]{1,128}$/;
        const allowedRoomKeys = new Set([
          'code', 'ownerUid', 'bankerId', 'bankBalance', 'memberUids', 'settings',
          'boardEnabled', 'diceEnabled', 'diceOrderEnabled', 'diceTurnOrder',
          'loansEnabled', 'agreementsEnabled', 'standaloneDice', 'createdAt', 'updatedAt',
        ]);
        const allowedSetKeys = new Set([
          'name', 'currencySymbol', 'currencyCode', 'themeName', 'boardName', 'edition',
          'newspaperName', 'chanceDeckName', 'communityChestDeckName',
          'developmentUnitSingular', 'developmentUnitPlural',
          'developmentMajorSingular', 'developmentMajorPlural',
          'boardAccentColor', 'boardSurfaceColor',
          'startingCash', 'passGoAmount', 'jailBailFine', 'mortgageDefaultRounds', 'unlimitedBank',
        ]);
        const badRoom: string[] = [];
        if (roomData.code !== code) badRoom.push(`code:${String(roomData.code)}`);
        for (const k of Object.keys(roomData)) {
          if (!allowedRoomKeys.has(k)) badRoom.push(`extra:${k}`);
        }
        if (typeof roomData.bankBalance !== 'number' || !Number.isFinite(roomData.bankBalance) || roomData.bankBalance < 0 || roomData.bankBalance > 100000000) {
          badRoom.push(`bankBalance:${typeof roomData.bankBalance}:${String(roomData.bankBalance)}`);
        }
        if (!Array.isArray(roomData.memberUids) || roomData.memberUids.length < 1 || roomData.memberUids.length > 16 || typeof roomData.memberUids[0] !== 'string' || !idRe.test(roomData.memberUids[0])) {
          badRoom.push(`memberUids:${Array.isArray(roomData.memberUids) ? roomData.memberUids.length : typeof roomData.memberUids}`);
        }
        if (typeof roomData.ownerUid !== 'string' || !idRe.test(roomData.ownerUid)) badRoom.push('ownerUid');
        if (typeof roomData.bankerId !== 'string' || !idRe.test(roomData.bankerId)) badRoom.push('bankerId');
        if (roomData.boardEnabled !== undefined && typeof roomData.boardEnabled !== 'boolean') badRoom.push('boardEnabled');
        if (roomData.diceEnabled !== undefined && typeof roomData.diceEnabled !== 'boolean') badRoom.push('diceEnabled');
        if (roomData.boardEnabled === true && roomData.diceEnabled === true) badRoom.push('board+dice');
        if (roomData.diceOrderEnabled !== undefined && typeof roomData.diceOrderEnabled !== 'boolean') badRoom.push('diceOrderEnabled');
        if (roomData.diceTurnOrder !== undefined && roomData.diceTurnOrder !== null && !Array.isArray(roomData.diceTurnOrder)) badRoom.push('diceTurnOrder');
        if (roomData.loansEnabled !== undefined && typeof roomData.loansEnabled !== 'boolean') badRoom.push('loansEnabled');
        if (roomData.agreementsEnabled !== undefined && typeof roomData.agreementsEnabled !== 'boolean') badRoom.push('agreementsEnabled');
        if (roomData.standaloneDice !== undefined && roomData.standaloneDice !== null && typeof roomData.standaloneDice !== 'object') badRoom.push('standaloneDice');
        if (!roomData.createdAt || typeof roomData.createdAt.toDate !== 'function') badRoom.push('createdAt');
        if (!roomData.updatedAt || typeof roomData.updatedAt.toDate !== 'function') badRoom.push('updatedAt');
        const badSet: string[] = [];
        for (const k of Object.keys(nextSettings)) {
          if (!allowedSetKeys.has(k)) badSet.push(`extra:${k}`);
        }
        const chkStr = (k: keyof RoomSettings, max: number, rx?: RegExp) => {
          const v = nextSettings[k];
          if (v === undefined) return;
          if (typeof v !== 'string') { badSet.push(`${k}:t=${typeof v}`); return; }
          if (v.length < 1 || v.length > max) badSet.push(`${k}:len=${v.length}`);
          if (rx && !rx.test(v)) badSet.push(`${k}:rx`);
        };
        const chkNum = (k: keyof RoomSettings, max: number) => {
          const v = nextSettings[k];
          if (v === undefined) return;
          if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) badSet.push(`${k}:n=${String(v)}`);
        };
        chkStr('name', 40); chkStr('currencySymbol', 4); chkStr('currencyCode', 8);
        chkStr('themeName', 48); chkStr('boardName', 32); chkStr('edition', 36);
        chkStr('newspaperName', 48); chkStr('chanceDeckName', 40); chkStr('communityChestDeckName', 40);
        chkStr('developmentUnitSingular', 24); chkStr('developmentUnitPlural', 24);
        chkStr('developmentMajorSingular', 24); chkStr('developmentMajorPlural', 24);
        chkStr('boardAccentColor', 7, hexRe); chkStr('boardSurfaceColor', 7, hexRe);
        chkNum('startingCash', 1000000); chkNum('passGoAmount', 100000);
        chkNum('jailBailFine', 100000); chkNum('mortgageDefaultRounds', 50);
        if (typeof nextSettings.unlimitedBank !== 'boolean') badSet.push(`unlimitedBank:${typeof nextSettings.unlimitedBank}`);
        let tokenEV = 'unknown';
        try {
          const tr = await auth.currentUser?.getIdTokenResult();
          tokenEV = String(tr?.claims?.email_verified);
        } catch {
          tokenEV = 'err';
        }
        const diag = [
          `ownerMatch=${roomData.ownerUid === uid}`,
          `bankerMatch=${roomData.bankerId === uid}`,
          `tokenEV=${tokenEV}`,
          `badRoom=[${badRoom.join(',')}]`,
          `badSet=[${badSet.join(',')}]`,
          `errCode=${String((err as { code?: unknown })?.code ?? 'none')}`,
        ].join(';');
        tagError(err, `rooms/${code}`, OperationType.UPDATE, diag);
      });

      const importedOverrides: Record<number, Partial<BoardSpaceOverride>> = {};
      const spaceWrites: Array<{ id: string; payload: Record<string, unknown> }> = [];

      // Prepare all 40 board tiles while safely preserving active ownership/buildings on deed spaces
      for (const tile of setup.tiles) {
        const baseSpace = MONOPOLY_GLOBAL_SPACES[tile.index];
        if (!baseSpace) continue;
        const existing = existingSpacesById.get(baseSpace.id);
        const d = baseSpace.defaultDeed;
        const rentArr = tile.rent ?? [];
        const rawTileName = tile.name.trim() || baseSpace.name;
        const resolvedTileName =
          baseSpace.type === 'chance' &&
          rawTileName.toLowerCase() === 'chance' &&
          resolvedChanceDeckName
            ? resolvedChanceDeckName
            : baseSpace.type === 'community_chest' &&
                rawTileName.toLowerCase() === 'community chest' &&
                resolvedChestDeckName
              ? resolvedChestDeckName
              : rawTileName;
        importedOverrides[tile.index] = { name: resolvedTileName.slice(0, 48) };

        const payload: Record<string, unknown> = {
          id: baseSpace.id,
          index: baseSpace.index,
          name: resolvedTileName.slice(0, 48),
          purchasePrice: d ? clampMoney(tile.price, d.purchasePrice) : 0,
          mortgageValue: d
            ? clampMoney(
                tile.mortgageValue,
                tile.price !== undefined ? Math.round(tile.price / 2) : d.mortgageValue
              )
            : 0,
          baseRent: d ? clampMoney(rentArr[0], d.baseRent) : 0,
          rent1House: d ? clampMoney(rentArr[1], d.rent1House) : 0,
          rent2Houses: d ? clampMoney(rentArr[2], d.rent2Houses) : 0,
          rent3Houses: d ? clampMoney(rentArr[3], d.rent3Houses) : 0,
          rent4Houses: d ? clampMoney(rentArr[4], d.rent4Houses) : 0,
          rentHotel: d ? clampMoney(rentArr[5], d.rentHotel) : 0,
          houseCost: d ? clampMoney(tile.houseCost, d.houseCost) : 0,
          hotelCost: d ? clampMoney(tile.houseCost, d.hotelCost) : 0,
          ownershipStatus: 'unowned',
          houses: 0,
          hasHotel: false,
          configStatus: 'configured',
          updatedAt: serverTimestamp(),
        };

        if (tile.groupName && tile.groupName.trim()) {
          payload.groupName = tile.groupName.trim().slice(0, 40);
        }
        if (tile.icon && /^[a-z0-9_]{1,32}$/.test(tile.icon.trim().toLowerCase())) {
          payload.icon = tile.icon.trim().toLowerCase();
        }
        if (tile.colorGroup && /^#[0-9A-Fa-f]{6}$/.test(tile.colorGroup)) {
          payload.colorHex = tile.colorGroup.toUpperCase();
        }
        if (tile.type === 'tax' && typeof tile.taxAmount === 'number' && Number.isFinite(tile.taxAmount)) {
          payload.taxAmount = clampMoney(tile.taxAmount, baseSpace.index === 4 ? 2000 : 1000);
        }

        // Preserve live ownership, buildings, and mortgage countdown on deed tiles
        if (d && existing) {
          const prevStatus = existing.ownershipStatus;
          if (
            (prevStatus === 'owned' || prevStatus === 'mortgaged') &&
            typeof existing.ownerId === 'string' &&
            /^[a-zA-Z0-9_-]{1,128}$/.test(existing.ownerId)
          ) {
            payload.ownershipStatus = prevStatus;
            payload.ownerId = existing.ownerId;
            if (typeof existing.ownerName === 'string' && existing.ownerName) {
              payload.ownerName = existing.ownerName.slice(0, 40);
            }
            const hasHotel = Boolean(existing.hasHotel);
            payload.hasHotel = hasHotel;
            payload.houses = hasHotel
              ? 0
              : Math.max(0, Math.min(4, Math.round(Number(existing.houses ?? 0) || 0)));
            if (
              prevStatus === 'mortgaged' &&
              typeof existing.mortgageRoundsRemaining === 'number' &&
              Number.isFinite(existing.mortgageRoundsRemaining)
            ) {
              payload.mortgageRoundsRemaining = Math.max(
                0,
                Math.min(50, Math.round(existing.mortgageRoundsRemaining))
              );
            }
            if (
              prevStatus === 'mortgaged' &&
              typeof existing.mortgagedAtRound === 'number' &&
              Number.isFinite(existing.mortgagedAtRound)
            ) {
              payload.mortgagedAtRound = Math.max(
                0,
                Math.min(1000000, Math.round(existing.mortgagedAtRound))
              );
            }
          }
        }

        spaceWrites.push({ id: baseSpace.id, payload });
      }

      // Step 2: Commit boardSpaces in safe chunks of 20
      const CHUNK_SIZE = 20;
      for (let i = 0; i < spaceWrites.length; i += CHUNK_SIZE) {
        const chunk = spaceWrites.slice(i, i + CHUNK_SIZE);
        const spaceBatch = writeBatch(db);
        for (const item of chunk) {
          spaceBatch.set(doc(db, 'rooms', code, 'boardSpaces', item.id), item.payload);
        }
        await spaceBatch
          .commit()
          .catch((err) => tagError(err, `rooms/${code}/boardSpaces`, OperationType.WRITE));
      }

      const themeSpaces = buildThemeSpaces(importedOverrides, nextSettings);

      // Step 3: Replace Chance & Community Chest card decks cleanly in chunks of 20
      const allIncomingCards = [...setup.chanceCards, ...setup.communityChestCards].filter((c) =>
        /^[a-zA-Z0-9_-]{1,64}$/.test(c.id)
      );
      const incomingIds = new Set(allIncomingCards.map((c) => c.id));
      const cardOps: Array<
        | { kind: 'delete'; id: string }
        | { kind: 'set'; id: string; data: Record<string, unknown> }
      > = [];
      for (const existingCard of cardsSnap.docs) {
        if (!incomingIds.has(existingCard.id)) {
          cardOps.push({ kind: 'delete', id: existingCard.id });
        }
      }
      for (const card of allIncomingCards) {
        const cardDoc = buildFirestoreBoardCardDoc(card, nextPassGo, themeSpaces);
        cardOps.push({
          kind: 'set',
          id: card.id,
          data: {
            ...cardDoc,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (let i = 0; i < cardOps.length; i += CHUNK_SIZE) {
        const chunk = cardOps.slice(i, i + CHUNK_SIZE);
        const cardBatch = writeBatch(db);
        for (const op of chunk) {
          const ref = doc(db, 'rooms', code, 'boardCards', op.id);
          if (op.kind === 'delete') {
            cardBatch.delete(ref);
          } else {
            cardBatch.set(ref, op.data);
          }
        }
        await cardBatch
          .commit()
          .catch((err) => tagError(err, `rooms/${code}/boardCards`, OperationType.WRITE));
      }

      // Step 4: Broadcast notification to all players
      const ntfId = createSafeId('ntf');
      await setDoc(
        doc(db, 'rooms', code, 'notifications', ntfId),
        buildNotificationDoc({
          id: ntfId,
          category: 'room',
          title: 'Board Theme Imported',
          message: `Banker applied "${nextSettings.themeName}" (${nextSettings.currencySymbol}, ${setup.chanceCards.length} Chance / ${setup.communityChestCards.length} Chest cards).`.slice(
            0,
            200
          ),
          highlight: true,
          createdBy: uid,
        })
      ).catch((err) => tagError(err, `rooms/${code}/notifications/${ntfId}`, OperationType.CREATE));
    }, 'importBoardSetup');
  }

  public async resetBoardToDefault(): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const roomRef = doc(db, 'rooms', code);
      const roomSnap = await getDocFromServer(roomRef);
      if (!roomSnap.exists()) throw new GameRuleError('Room not found.');
      const roomData = roomSnap.data();
      const isCreatorBanker = roomData.ownerUid
        ? roomData.ownerUid === uid
        : roomData.bankerId === uid;
      if (!isCreatorBanker) {
        throw new GameRuleError('Only the Banker can reset the board to default.');
      }

      const prevSettings = roomData.settings as RoomSettings;
      const nextSettings: RoomSettings = {
        name: (prevSettings.name?.trim() || DEFAULT_THEME_NAME).slice(0, 40),
        currencySymbol: (prevSettings.currencySymbol?.trim() || 'LKR').slice(0, 4),
        themeName: DEFAULT_THEME_NAME,
        boardName: 'MONOPOLY',
        edition: DEFAULT_THEME_NAME,
        newspaperName: 'The Mono Chronicle',
        startingCash: Number.isFinite(Number(prevSettings.startingCash))
          ? Math.max(0, Math.min(1000000, Math.round(Number(prevSettings.startingCash))))
          : 15000,
        passGoAmount: Number.isFinite(Number(prevSettings.passGoAmount))
          ? Math.max(0, Math.min(100000, Math.round(Number(prevSettings.passGoAmount))))
          : 2000,
        jailBailFine: Math.max(0, Math.min(100000, Math.round(getJailBailFine(prevSettings)))),
        mortgageDefaultRounds: Math.max(
          0,
          Math.min(50, Math.round(getMortgageDefaultRounds(prevSettings)))
        ),
        unlimitedBank: Boolean(prevSettings.unlimitedBank),
      };

      const tagError = (err: unknown, path: string, op: OperationType, diag?: string): never => {
        if (err && typeof err === 'object') {
          (err as { __firestorePath?: string; __firestoreOp?: OperationType; __firestoreDiag?: string }).__firestorePath = path;
          (err as { __firestorePath?: string; __firestoreOp?: OperationType; __firestoreDiag?: string }).__firestoreOp = op;
          if (diag) {
            (err as { __firestoreDiag?: string }).__firestoreDiag = diag;
          }
        }
        throw err;
      };

      const [spacesSnap, cardsSnap] = await Promise.all([
        getDocs(query(collection(db, 'rooms', code, 'boardSpaces'), limit(40))).catch((err) =>
          tagError(err, `rooms/${code}/boardSpaces`, OperationType.LIST)
        ),
        getDocs(query(collection(db, 'rooms', code, 'boardCards'), limit(120))).catch((err) =>
          tagError(err, `rooms/${code}/boardCards`, OperationType.LIST)
        ),
      ]);

      const existingSpacesById = new Map<string, Record<string, unknown>>();
      for (const d of spacesSnap.docs) {
        existingSpacesById.set(d.id, d.data());
      }

      await updateDoc(roomRef, {
        settings: nextSettings,
        updatedAt: serverTimestamp(),
      }).catch(async (err) => {
        const idRe = /^[a-zA-Z0-9_-]{1,128}$/;
        const badRoom: string[] = [];
        if (typeof roomData.bankBalance !== 'number' || !Number.isFinite(roomData.bankBalance) || roomData.bankBalance < 0 || roomData.bankBalance > 100000000) {
          badRoom.push(`bankBalance:${typeof roomData.bankBalance}:${String(roomData.bankBalance)}`);
        }
        if (!Array.isArray(roomData.memberUids) || roomData.memberUids.length < 1 || roomData.memberUids.length > 16 || typeof roomData.memberUids[0] !== 'string' || !idRe.test(roomData.memberUids[0])) {
          badRoom.push(`memberUids:${Array.isArray(roomData.memberUids) ? roomData.memberUids.length : typeof roomData.memberUids}`);
        }
        if (typeof roomData.ownerUid !== 'string' || !idRe.test(roomData.ownerUid)) badRoom.push('ownerUid');
        if (typeof roomData.bankerId !== 'string' || !idRe.test(roomData.bankerId)) badRoom.push('bankerId');
        let tokenEV = 'unknown';
        try {
          const tr = await auth.currentUser?.getIdTokenResult();
          tokenEV = String(tr?.claims?.email_verified);
        } catch {
          tokenEV = 'err';
        }
        const diag = [
          `ownerMatch=${roomData.ownerUid === uid}`,
          `bankerMatch=${roomData.bankerId === uid}`,
          `tokenEV=${tokenEV}`,
          `badRoom=[${badRoom.join(',')}]`,
          `errCode=${String((err as { code?: unknown })?.code ?? 'none')}`,
        ].join(';');
        tagError(err, `rooms/${code}`, OperationType.UPDATE, diag);
      });

      const spaceWrites: Array<{ id: string; payload: Record<string, unknown> }> = [];
      for (const baseSpace of MONOPOLY_GLOBAL_SPACES) {
        const existing = existingSpacesById.get(baseSpace.id);
        const d = baseSpace.defaultDeed;
        const payload: Record<string, unknown> = {
          id: baseSpace.id,
          index: baseSpace.index,
          name: baseSpace.name,
          purchasePrice: d?.purchasePrice ?? 0,
          mortgageValue: d?.mortgageValue ?? 0,
          baseRent: d?.baseRent ?? 0,
          rent1House: d?.rent1House ?? 0,
          rent2Houses: d?.rent2Houses ?? 0,
          rent3Houses: d?.rent3Houses ?? 0,
          rent4Houses: d?.rent4Houses ?? 0,
          rentHotel: d?.rentHotel ?? 0,
          houseCost: d?.houseCost ?? 0,
          hotelCost: d?.hotelCost ?? 0,
          ownershipStatus: 'unowned',
          houses: 0,
          hasHotel: false,
          configStatus: 'configured',
          updatedAt: serverTimestamp(),
        };

        if (d && existing) {
          const prevStatus = existing.ownershipStatus;
          if (
            (prevStatus === 'owned' || prevStatus === 'mortgaged') &&
            typeof existing.ownerId === 'string' &&
            /^[a-zA-Z0-9_-]{1,128}$/.test(existing.ownerId)
          ) {
            payload.ownershipStatus = prevStatus;
            payload.ownerId = existing.ownerId;
            if (typeof existing.ownerName === 'string' && existing.ownerName) {
              payload.ownerName = existing.ownerName.slice(0, 40);
            }
            const hasHotel = Boolean(existing.hasHotel);
            payload.hasHotel = hasHotel;
            payload.houses = hasHotel
              ? 0
              : Math.max(0, Math.min(4, Math.round(Number(existing.houses ?? 0) || 0)));
            if (
              prevStatus === 'mortgaged' &&
              typeof existing.mortgageRoundsRemaining === 'number' &&
              Number.isFinite(existing.mortgageRoundsRemaining)
            ) {
              payload.mortgageRoundsRemaining = Math.max(
                0,
                Math.min(50, Math.round(existing.mortgageRoundsRemaining))
              );
            }
            if (
              prevStatus === 'mortgaged' &&
              typeof existing.mortgagedAtRound === 'number' &&
              Number.isFinite(existing.mortgagedAtRound)
            ) {
              payload.mortgagedAtRound = Math.max(
                0,
                Math.min(1000000, Math.round(existing.mortgagedAtRound))
              );
            }
          }
        }

        spaceWrites.push({ id: baseSpace.id, payload });
      }

      const CHUNK_SIZE = 20;
      for (let i = 0; i < spaceWrites.length; i += CHUNK_SIZE) {
        const chunk = spaceWrites.slice(i, i + CHUNK_SIZE);
        const spaceBatch = writeBatch(db);
        for (const item of chunk) {
          spaceBatch.set(doc(db, 'rooms', code, 'boardSpaces', item.id), item.payload);
        }
        await spaceBatch
          .commit()
          .catch((err) => tagError(err, `rooms/${code}/boardSpaces`, OperationType.WRITE));
      }

      const defaultCards = [...DEFAULT_CHANCE_CARDS, ...DEFAULT_COMMUNITY_CHEST_CARDS];
      const defaultIds = new Set(defaultCards.map((c) => c.id));
      const cardOps: Array<
        | { kind: 'delete'; id: string }
        | { kind: 'set'; id: string; data: Record<string, unknown> }
      > = [];
      for (const existingCard of cardsSnap.docs) {
        if (!defaultIds.has(existingCard.id)) {
          cardOps.push({ kind: 'delete', id: existingCard.id });
        }
      }
      for (const card of defaultCards) {
        cardOps.push({
          kind: 'set',
          id: card.id,
          data: {
            ...card,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (let i = 0; i < cardOps.length; i += CHUNK_SIZE) {
        const chunk = cardOps.slice(i, i + CHUNK_SIZE);
        const cardBatch = writeBatch(db);
        for (const op of chunk) {
          const ref = doc(db, 'rooms', code, 'boardCards', op.id);
          if (op.kind === 'delete') {
            cardBatch.delete(ref);
          } else {
            cardBatch.set(ref, op.data);
          }
        }
        await cardBatch
          .commit()
          .catch((err) => tagError(err, `rooms/${code}/boardCards`, OperationType.WRITE));
      }

      const ntfId = createSafeId('ntf');
      await setDoc(
        doc(db, 'rooms', code, 'notifications', ntfId),
        buildNotificationDoc({
          id: ntfId,
          category: 'room',
          title: 'Board Reset to Default',
          message: `Banker restored the default ${DEFAULT_THEME_NAME} board layout and card decks.`,
          highlight: true,
          createdBy: uid,
        })
      ).catch((err) => tagError(err, `rooms/${code}/notifications/${ntfId}`, OperationType.CREATE));
    }, 'resetBoardToDefault');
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
    const boardStateRef = doc(db, 'rooms', code, 'boardState', 'current');
    const auctionStateRef = doc(db, 'rooms', code, 'auctionState', 'current');

    try {
      const roomSnap = await getDoc(roomRef);
      if (roomSnap.exists()) {
        const roomData = roomSnap.data();
        const isCreatorBanker = roomData.ownerUid
          ? roomData.ownerUid === uid
          : roomData.bankerId === uid;
        if (!isCreatorBanker) {
          await runTransaction(db, async (tx) => {
            const [snap, boardSnap, aucSnap] = await Promise.all([
              tx.get(roomRef),
              tx.get(boardStateRef),
              tx.get(auctionStateRef),
            ]);
            if (!snap.exists()) return;
            const members: string[] = Array.isArray(snap.data().memberUids)
              ? snap.data().memberUids
              : [];
            const nextMembers = members.filter((m) => m !== uid);
            tx.update(roomRef, {
              memberUids: nextMembers,
              updatedAt: serverTimestamp(),
            });
            tx.delete(playerRef);
            if (boardSnap.exists()) {
              const bs = boardSnap.data();
              const existingOrder: string[] = Array.isArray(bs.turnOrder)
                ? bs.turnOrder.map((v: unknown) => String(v))
                : [];
              const filteredOrder = existingOrder.filter((id) => id !== uid);
              if (String(bs.currentTurnPlayerId || '') === uid) {
                const fallbackOrder =
                  filteredOrder.length > 0
                    ? filteredOrder
                    : nextMembers.length > 0
                      ? nextMembers
                      : [String(snap.data().bankerId || '')].filter(Boolean);
                if (fallbackOrder.length > 0) {
                  const oldIdx = existingOrder.indexOf(uid);
                  const nextTurnId = fallbackOrder[Math.max(0, oldIdx) % fallbackOrder.length];
                  const aucData = aucSnap.exists() ? aucSnap.data() : null;
                  const keepActiveAuction =
                    aucData?.status === 'active' &&
                    typeof aucData?.highestBidderId === 'string' &&
                    Boolean(aucData.highestBidderId) &&
                    aucData.highestBidderId !== uid;
                  if (keepActiveAuction) {
                    tx.update(boardStateRef, {
                      turnOrder: fallbackOrder,
                      currentTurnPlayerId: nextTurnId,
                      turnSeq: Number(bs.turnSeq ?? 1) + 1,
                      activeCard: deleteField(),
                      updatedAt: serverTimestamp(),
                    });
                  } else {
                    tx.update(boardStateRef, {
                      turnOrder: fallbackOrder,
                      currentTurnPlayerId: nextTurnId,
                      turnPhase: 'awaiting_roll',
                      turnSeq: Number(bs.turnSeq ?? 1) + 1,
                      activeCard: deleteField(),
                      activeAuction: deleteField(),
                      updatedAt: serverTimestamp(),
                    });
                  }
                }
              } else if (existingOrder.includes(uid) && filteredOrder.length > 0) {
                tx.update(boardStateRef, {
                  turnOrder: filteredOrder,
                  updatedAt: serverTimestamp(),
                });
              }
            }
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
    const isCreatorBanker = roomState.ownerUid
      ? roomState.ownerUid === uid
      : roomState.bankerId === uid;
    if (!isCreatorBanker) {
      store.dispatch(setActionBannerError('Only the room creator (Banker) can delete the room.'));
      return false;
    }

    // Detach live listeners first so cascading subcollection deletes don't trigger listener race errors
    this.detachListeners();

    try {
      const subcollections = [
        'players',
        'transactions',
        'loans',
        'agreements',
        'notifications',
        'boardState',
        'boardSpaces',
        'boardCards',
        'diceState',
        'auctionState',
        'rentRequests',
      ];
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

  public async payPendingLandingAction(): Promise<{
    ok: boolean;
    shortfall?: number;
    amountOwed?: number;
  }> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      store.dispatch(setActionBannerError('No active room session.'));
      return { ok: false };
    }
    const board = store.getState().board.gameState;
    const action = board?.pendingLandingAction;
    if (!action || action.resolved || action.playerId !== uid) {
      store.dispatch(setActionBannerError('No pending rent or tax action for you.'));
      return { ok: false };
    }
    const me = store.getState().room.players.find((p) => p.id === uid);
    const myBal = Number(me?.balance ?? 0);
    if (myBal < action.amount) {
      return {
        ok: false,
        shortfall: Math.max(0, Math.round(action.amount - myBal)),
        amountOwed: action.amount,
      };
    }

    let shortfallInfo: { shortfall: number; amountOwed: number } | null = null;
    const ok = await this.runRoomAction(async (rCode, rUid) => {
      const roomRef = doc(db, 'rooms', rCode);
      const boardStateRef = doc(db, 'rooms', rCode, 'boardState', 'current');
      const payerRef = doc(db, 'rooms', rCode, 'players', rUid);
      const ownerRef =
        action.type === 'rent' && action.ownerId
          ? doc(db, 'rooms', rCode, 'players', action.ownerId)
          : null;

      await runTransaction(db, async (tx) => {
        const [roomSnap, bsSnap, payerSnap, ownerSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(boardStateRef),
          tx.get(payerRef),
          ownerRef ? tx.get(ownerRef) : Promise.resolve(null),
        ]);
        if (!roomSnap.exists() || !bsSnap.exists() || !payerSnap.exists()) {
          throw new GameRuleError('Board state not found.');
        }
        const bsData = bsSnap.data();
        const liveAction = bsData.pendingLandingAction as PendingLandingAction | undefined;
        if (!liveAction || liveAction.resolved || liveAction.actionId !== action.actionId) {
          return;
        }
        if (liveAction.playerId !== rUid) {
          throw new GameRuleError('Only the landed player can complete this payment.');
        }

        const roomData = roomSnap.data();
        const payerData = payerSnap.data();
        const settings = roomData.settings as RoomSettings;
        const curr = settings.currencySymbol || '$';
        const amount = Math.max(0, Math.round(Number(liveAction.amount ?? 0)));
        const payerBal = Number(payerData.balance ?? 0);
        if (payerBal < amount) {
          shortfallInfo = { shortfall: Math.round(amount - payerBal), amountOwed: amount };
          return;
        }

        const payerName = String(payerData.name || 'Player').slice(0, 40);
        const propName = String(liveAction.propertyName || 'Property').slice(0, 48);

        if (amount > 0) {
          tx.update(payerRef, {
            balance: payerBal - amount,
            updatedAt: serverTimestamp(),
          });

          if (liveAction.type === 'rent' && ownerRef && ownerSnap?.exists()) {
            const ownerData = ownerSnap.data();
            const ownerName = String(ownerData.name || liveAction.ownerName || 'Owner').slice(0, 40);
            tx.update(ownerRef, {
              balance: Number(ownerData.balance ?? 0) + amount,
              updatedAt: serverTimestamp(),
            });
            const txId = createSafeId('tx');
            tx.set(doc(db, 'rooms', rCode, 'transactions', txId), {
              id: txId,
              type: 'peer_transfer',
              fromId: rUid,
              fromName: payerName,
              toId: liveAction.ownerId,
              toName: ownerName,
              amount,
              note: `Rent: ${propName}`.slice(0, 100),
              createdBy: rUid,
              createdAt: serverTimestamp(),
            });
            const ntfId = createSafeId('ntf');
            tx.set(
              doc(db, 'rooms', rCode, 'notifications', ntfId),
              buildNotificationDoc({
                id: ntfId,
                category: 'transfer',
                title: 'Rent Paid',
                message: `${payerName} paid ${formatMoneySimple(curr, amount)} rent to ${ownerName} for ${propName}.`,
                amount,
                highlight: true,
                createdBy: rUid,
              })
            );
          } else {
            if (!settings.unlimitedBank) {
              tx.update(roomRef, {
                bankBalance: Number(roomData.bankBalance ?? 0) + amount,
                updatedAt: serverTimestamp(),
              });
            }
            const txId = createSafeId('tx');
            tx.set(doc(db, 'rooms', rCode, 'transactions', txId), {
              id: txId,
              type: 'bank_collect',
              fromId: rUid,
              fromName: payerName,
              toId: 'BANK',
              toName: 'Bank',
              amount,
              note: `Tax: ${propName}`.slice(0, 100),
              createdBy: rUid,
              createdAt: serverTimestamp(),
            });
            const ntfId = createSafeId('ntf');
            tx.set(
              doc(db, 'rooms', rCode, 'notifications', ntfId),
              buildNotificationDoc({
                id: ntfId,
                category: 'bank_collect',
                title: 'Tax Paid',
                message: `${payerName} paid ${formatMoneySimple(curr, amount)} (${propName}) to the Bank.`,
                amount,
                highlight: true,
                createdBy: rUid,
              })
            );
          }
        }

        const doublesInfo = getSharedDoublesState(bsData as Partial<BoardGameState>);
        const canRollAgain = !Boolean(payerData.inJail) && doublesInfo.canRollAgain;
        const prevLog: BoardActivityEntry[] = Array.isArray(bsData.activityLog)
          ? bsData.activityLog
          : [];
        const entry: BoardActivityEntry = {
          id: createSafeId('act'),
          actorId: rUid,
          actorName: payerName,
          summary:
            liveAction.type === 'rent'
              ? `${payerName} paid ${formatMoneySimple(curr, amount)} rent for ${propName}${canRollAgain ? ' · Doubles! Roll again' : ''}.`.slice(0, 160)
              : `${payerName} paid ${formatMoneySimple(curr, amount)} tax (${propName})${canRollAgain ? ' · Doubles! Roll again' : ''}.`.slice(0, 160),
          kind: 'config',
          spaceIndex: liveAction.spaceIndex,
          createdAt: Date.now(),
        };

        tx.update(boardStateRef, {
          pendingLandingAction: deleteField(),
          turnPhase: canRollAgain ? 'awaiting_roll' : 'ready_to_end',
          doublesCount: doublesInfo.doublesCount,
          lastRollWasDouble: canRollAgain,
          activityLog: [entry, ...prevLog].slice(0, 25),
          updatedAt: serverTimestamp(),
        });
      });
    }, 'payPendingLandingAction');

    if (shortfallInfo) {
      return { ok: false, ...(shortfallInfo as { shortfall: number; amountOwed: number }) };
    }
    return { ok };
  }

  public async sendRentRequest(params: {
    toId: string;
    spaceIndex: number;
    note?: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      if (!params.toId || params.toId === uid || params.toId === 'BANK') {
        throw new GameRuleError('Select another player to request rent from.');
      }
      const state = store.getState();
      const target = state.room.players.find((p) => p.id === params.toId && !p.isBankrupt);
      const sender = state.room.players.find((p) => p.id === uid);
      if (!target || !sender) {
        throw new GameRuleError('Selected player is not available.');
      }
      const baseSpace = MONOPOLY_GLOBAL_SPACES[params.spaceIndex];
      if (!baseSpace || !baseSpace.defaultDeed) {
        throw new GameRuleError('Selected board space is not a valid Title Deed.');
      }
      const calc = calculatePropertyRentForOwner(
        params.spaceIndex,
        uid,
        state.board.spaceOverrides,
        state.board.gameState?.lastRoll?.total ?? state.room.standaloneDice?.total ?? 7
      );
      if (!calc) {
        throw new GameRuleError(
          'Select one of your owned, unmortgaged properties to request rent.'
        );
      }
      if (calc.amount <= 0) {
        throw new GameRuleError('Calculated rent amount must be greater than zero.');
      }
      const duplicate = state.transactions.rentRequests.some(
        (r) =>
          r.status === 'pending' &&
          (r.requestType ?? 'rent') === 'rent' &&
          r.fromId === uid &&
          r.toId === target.id &&
          r.spaceIndex === params.spaceIndex
      );
      if (duplicate) {
        throw new GameRuleError(
          `A pending rent request for ${calc.deed.propertyName} is already open for ${target.name}.`
        );
      }

      const curr = state.room.settings?.currencySymbol || '$';
      const reqId = createSafeId('rreq');
      const note = (params.note || '').trim().slice(0, 120);
      const batch = writeBatch(db);
      batch.set(doc(db, 'rooms', code, 'rentRequests', reqId), {
        id: reqId,
        requestType: 'rent',
        fromId: uid,
        fromName: sender.name.slice(0, 40),
        toId: target.id,
        toName: target.name.slice(0, 40),
        spaceId: baseSpace.id,
        spaceIndex: params.spaceIndex,
        propertyName: calc.deed.propertyName.slice(0, 48),
        colorHex: calc.colorHex,
        amount: calc.amount,
        basisLabel: calc.basisLabel.slice(0, 60),
        ...(note ? { note } : {}),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const ntfId = createSafeId('ntf');
      batch.set(
        doc(db, 'rooms', code, 'notifications', ntfId),
        buildNotificationDoc({
          id: ntfId,
          category: 'transfer',
          title: 'Payment Request',
          message: `${sender.name} requested ${formatMoneySimple(curr, calc.amount)} rent from ${target.name} for ${calc.deed.propertyName}. Check Pending Requests.`,
          amount: calc.amount,
          highlight: true,
          createdBy: uid,
        })
      );
      await batch.commit();
    }, 'sendRentRequest');
  }

  public async sendBankPaymentRequest(params: {
    toIds: string[];
    amount: number;
    reason?: string;
    note?: string;
  }): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const state = store.getState();
      const isBanker = state.room.ownerUid
        ? state.room.ownerUid === uid
        : state.room.bankerId === uid;
      if (!isBanker) {
        throw new GameRuleError('Only the Banker can send Bank payment requests.');
      }
      const amount = Math.round(Number(params.amount));
      if (!Number.isFinite(amount) || amount < 1 || amount > 10000000) {
        throw new GameRuleError('Enter a valid request amount between 1 and 10,000,000.');
      }
      const uniqueIds = Array.from(
        new Set(params.toIds.filter((id) => Boolean(id) && id !== 'BANK'))
      );
      const targets = uniqueIds
        .map((id) => state.room.players.find((p) => p.id === id && !p.isBankrupt))
        .filter((p): p is Player => Boolean(p));
      if (targets.length === 0) {
        throw new GameRuleError('Select at least one active player to request payment from.');
      }
      const safeReason = (params.reason || '').trim().slice(0, 48) || 'Bank payment';
      const note = (params.note || '').trim().slice(0, 120);
      const curr = state.room.settings?.currencySymbol || '$';

      const batch = writeBatch(db);
      for (const target of targets) {
        const reqId = createSafeId('breq');
        batch.set(doc(db, 'rooms', code, 'rentRequests', reqId), {
          id: reqId,
          requestType: 'bank_payment',
          fromId: 'BANK',
          fromName: 'Bank',
          toId: target.id,
          toName: target.name.slice(0, 40),
          propertyName: safeReason,
          reason: safeReason,
          amount,
          basisLabel: 'Bank payment request',
          ...(note ? { note } : {}),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const ntfId = createSafeId('ntf');
      const targetSummary =
        targets.length === 1 ? targets[0].name : `${targets.length} players`;
      batch.set(
        doc(db, 'rooms', code, 'notifications', ntfId),
        buildNotificationDoc({
          id: ntfId,
          category: 'bank_collect',
          title: 'Bank Payment Request',
          message: `Bank requested ${formatMoneySimple(curr, amount)} from ${targetSummary} (${safeReason}). Check Pending Requests.`,
          amount,
          highlight: true,
          createdBy: uid,
        })
      );
      await batch.commit();
    }, 'sendBankPaymentRequest');
  }

  public async payRentRequest(requestId: string): Promise<{
    ok: boolean;
    shortfall?: number;
    amountOwed?: number;
  }> {
    const code = this.activeRoomCode;
    const uid = auth.currentUser?.uid;
    if (!code || !uid) {
      store.dispatch(setActionBannerError('No active room session.'));
      return { ok: false };
    }
    const reqItem = store.getState().transactions.rentRequests.find((r) => r.id === requestId);
    if (!reqItem || reqItem.status !== 'pending' || reqItem.toId !== uid) {
      store.dispatch(setActionBannerError('This payment request is no longer pending for you.'));
      return { ok: false };
    }
    const me = store.getState().room.players.find((p) => p.id === uid);
    const myBal = Number(me?.balance ?? 0);
    if (myBal < reqItem.amount) {
      return {
        ok: false,
        shortfall: Math.max(0, Math.round(reqItem.amount - myBal)),
        amountOwed: reqItem.amount,
      };
    }

    let shortfallInfo: { shortfall: number; amountOwed: number } | null = null;
    const ok = await this.runRoomAction(async (rCode, rUid) => {
      const reqRef = doc(db, 'rooms', rCode, 'rentRequests', requestId);
      const payerRef = doc(db, 'rooms', rCode, 'players', rUid);
      const roomRef = doc(db, 'rooms', rCode);
      const preIsBank = reqItem.requestType === 'bank_payment' || reqItem.fromId === 'BANK';
      const ownerRef = preIsBank ? null : doc(db, 'rooms', rCode, 'players', reqItem.fromId);

      await runTransaction(db, async (tx) => {
        const [roomSnap, reqSnap, payerSnap, ownerSnap] = await Promise.all([
          tx.get(roomRef),
          tx.get(reqRef),
          tx.get(payerRef),
          ownerRef ? tx.get(ownerRef) : Promise.resolve(null),
        ]);
        if (!roomSnap.exists() || !reqSnap.exists() || !payerSnap.exists()) {
          throw new GameRuleError('Payment request or player account not found.');
        }
        const liveReq = reqSnap.data();
        if (liveReq.status !== 'pending') {
          return;
        }
        if (liveReq.toId !== rUid) {
          throw new GameRuleError('Only the requested player can pay this request.');
        }
        const isBankReq = liveReq.requestType === 'bank_payment' || liveReq.fromId === 'BANK';
        if (!isBankReq && (!ownerRef || !ownerSnap || !ownerSnap.exists())) {
          throw new GameRuleError('Recipient player account not found.');
        }
        const payerData = payerSnap.data();
        const amount = Math.max(0, Math.round(Number(liveReq.amount ?? 0)));
        const payerBal = Number(payerData.balance ?? 0);
        if (payerBal < amount) {
          shortfallInfo = { shortfall: Math.round(amount - payerBal), amountOwed: amount };
          return;
        }
        const roomData = roomSnap.data();
        const roomSettings = roomData.settings as RoomSettings;
        const curr = roomSettings.currencySymbol || '$';
        const payerName = String(payerData.name || 'Player').slice(0, 40);
        const label = String(liveReq.reason || liveReq.propertyName || (isBankReq ? 'Bank payment' : 'Property')).slice(0, 48);

        tx.update(payerRef, {
          balance: payerBal - amount,
          updatedAt: serverTimestamp(),
        });
        tx.update(reqRef, {
          status: 'paid',
          updatedAt: serverTimestamp(),
        });

        const txId = createSafeId('tx');
        const ntfId = createSafeId('ntf');

        if (isBankReq) {
          if (!roomSettings.unlimitedBank) {
            const nextBankBalance = Math.min(
              100000000,
              Math.max(0, Math.round(Number(roomData.bankBalance ?? 0)) + amount)
            );
            tx.update(roomRef, {
              bankBalance: nextBankBalance,
              updatedAt: serverTimestamp(),
            });
          }
          tx.set(doc(db, 'rooms', rCode, 'transactions', txId), {
            id: txId,
            type: 'bank_collect',
            fromId: rUid,
            fromName: payerName,
            toId: 'BANK',
            toName: 'Bank',
            amount,
            note: `Bank request: ${label}`.slice(0, 100),
            createdBy: rUid,
            createdAt: serverTimestamp(),
          });
          tx.set(
            doc(db, 'rooms', rCode, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'bank_collect',
              title: 'Bank Payment Completed',
              message: `${payerName} paid ${formatMoneySimple(curr, amount)} to the Bank (${label}).`,
              amount,
              highlight: true,
              createdBy: rUid,
            })
          );
        } else {
          const ownerData = ownerSnap!.data()!;
          const ownerName = String(ownerData.name || liveReq.fromName || 'Owner').slice(0, 40);
          tx.update(ownerRef!, {
            balance: Number(ownerData.balance ?? 0) + amount,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'rooms', rCode, 'transactions', txId), {
            id: txId,
            type: 'peer_transfer',
            fromId: rUid,
            fromName: payerName,
            toId: liveReq.fromId,
            toName: ownerName,
            amount,
            note: `Rent: ${label}`.slice(0, 100),
            createdBy: rUid,
            createdAt: serverTimestamp(),
          });
          tx.set(
            doc(db, 'rooms', rCode, 'notifications', ntfId),
            buildNotificationDoc({
              id: ntfId,
              category: 'transfer',
              title: 'Rent Paid',
              message: `${payerName} paid ${formatMoneySimple(curr, amount)} rent to ${ownerName} for ${label}.`,
              amount,
              highlight: true,
              createdBy: rUid,
            })
          );
        }
      });
    }, 'payRentRequest');

    if (shortfallInfo) {
      return { ok: false, ...(shortfallInfo as { shortfall: number; amountOwed: number }) };
    }
    return { ok };
  }

  public async declineRentRequest(requestId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const reqRef = doc(db, 'rooms', code, 'rentRequests', requestId);
      const snap = await getDoc(reqRef);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status !== 'pending') return;
      const roomState = store.getState().room;
      const isBanker = roomState.ownerUid ? roomState.ownerUid === uid : roomState.bankerId === uid;
      const isRecipient = data.toId === uid;
      if (!isRecipient && !isBanker) {
        throw new GameRuleError('Only the requested player or the Banker can decline this request.');
      }
      await updateDoc(reqRef, {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
      if (isBanker && !isRecipient) {
        const ntfId = createSafeId('ntf');
        const currency = roomState.settings?.currencySymbol || '$';
        const reqLabel =
          data.requestType === 'bank_payment' || data.fromId === 'BANK'
            ? String(data.reason || data.propertyName || 'Bank payment')
            : `${String(data.propertyName || 'Rent')} rent`;
        await setDoc(
          doc(db, 'rooms', code, 'notifications', ntfId),
          buildNotificationDoc({
            id: ntfId,
            category: 'room',
            title: 'Payment Request Declined',
            message: `Banker declined ${reqLabel} (${formatMoneySimple(currency, Number(data.amount || 0))}) from ${String(data.fromName || 'sender')} to ${String(data.toName || 'player')}.`.slice(0, 200),
            amount: Math.min(100000000, Math.max(0, Math.round(Number(data.amount || 0)))),
            highlight: false,
            createdBy: uid,
          })
        );
      }
    }, 'declineRentRequest');
  }

  public async cancelRentRequest(requestId: string): Promise<boolean> {
    return this.runRoomAction(async (code, uid) => {
      const reqRef = doc(db, 'rooms', code, 'rentRequests', requestId);
      const snap = await getDoc(reqRef);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status !== 'pending') return;
      const roomState = store.getState().room;
      const isBanker = roomState.ownerUid ? roomState.ownerUid === uid : roomState.bankerId === uid;
      if (data.fromId !== uid && !isBanker) {
        throw new GameRuleError('Only the sender or Banker can cancel this request.');
      }
      await updateDoc(reqRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
    }, 'cancelRentRequest');
  }
}

export const roomService = new FirebaseRoomService();
