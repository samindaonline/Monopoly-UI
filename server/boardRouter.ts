import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
} from '../src/config/monopolyBoardConfig.ts';
import type { BoardCard, CardDeckType, TurnPhase } from '../src/types/monopoly.ts';

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadProjectId(): string | undefined {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (
      parsed.projectId &&
      parsed.projectId !== 'remixed-project-id' &&
      parsed.projectId.trim().length > 0
    ) {
      return parsed.projectId.trim();
    }
  } catch {
    // Config missing or unreadable
  }
  return process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || undefined;
}

const projectId = loadProjectId();
const adminApp = getApps().length
  ? getApp()
  : initializeApp(projectId ? { projectId } : {});
const adminAuth = getAuth(adminApp);

const SIGNING_SECRET =
  process.env.BOARD_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

interface ServerRoomTurnTracker {
  roomCode: string;
  boardEnabled: boolean;
  currentTurnPlayerId: string;
  turnOrder: string[];
  turnSeq: number;
  turnPhase: TurnPhase;
  consecutiveDoubles: number;
  lastRollWasDouble: boolean;
  updatedAt: number;
}

const roomTrackers = new Map<string, ServerRoomTurnTracker>();

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

function isValidRoomCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Z0-9]{6}$/.test(code);
}

function isValidUid(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function sanitizeTurnOrder(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (isValidUid(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
    if (out.length >= 16) break;
  }
  return out;
}

function signRollPayload(payload: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex').slice(0, 32);
}

async function verifyFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Firebase authorization token.' });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Empty authorization token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Invalid Firebase user token.' });
      return;
    }
    if (decoded.email_verified === false) {
      res.status(403).json({ error: 'Verified email is required for multiplayer board actions.' });
      return;
    }
    req.authUid = decoded.uid;
    req.authEmail = decoded.email;
    next();
  } catch (err) {
    console.error('Token verification failed:', err instanceof Error ? err.message : err);
    res.status(401).json({ error: 'Authentication verification failed. Please refresh and sign in again.' });
  }
}

function normalizeTurnPhase(raw: unknown): TurnPhase {
  if (
    raw === 'awaiting_card' ||
    raw === 'awaiting_purchase_decision' ||
    raw === 'auction_active' ||
    raw === 'ready_to_end'
  ) {
    return raw;
  }
  return 'awaiting_roll';
}

export function createBoardRouter() {
  const router = express.Router();
  router.use(verifyFirebaseAuth);

  // Server clock endpoint for synchronized auction countdowns
  router.get('/time', (_req: AuthenticatedRequest, res: Response) => {
    res.json({ ok: true, serverNowMs: Date.now() });
  });

  // Sync / initialize server tracker when Banker enables board or room state resets
  router.post('/sync-turn', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const {
      roomCode,
      boardEnabled,
      currentTurnPlayerId,
      turnOrder,
      turnSeq,
      turnPhase,
      bankerId,
      ownerUid,
      forceReset,
    } = req.body ?? {};

    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code.' });
      return;
    }

    const validOrder = sanitizeTurnOrder(turnOrder);
    if (validOrder.length === 0 || !isValidUid(currentTurnPlayerId)) {
      res.status(400).json({ error: 'Valid turnOrder and currentTurnPlayerId are required.' });
      return;
    }

    const isBanker = ownerUid ? uid === ownerUid : uid === bankerId;
    const existing = roomTrackers.get(roomCode);
    if (existing && forceReset && !isBanker) {
      res.status(403).json({ error: 'Only the Banker can reset board turn tracking.' });
      return;
    }

    const safePhase = normalizeTurnPhase(turnPhase);
    const seq = Number.isInteger(turnSeq) && Number(turnSeq) >= 0 ? Number(turnSeq) : 1;

    if (!existing || (forceReset && isBanker)) {
      roomTrackers.set(roomCode, {
        roomCode,
        boardEnabled: Boolean(boardEnabled),
        currentTurnPlayerId,
        turnOrder: validOrder,
        turnSeq: seq,
        turnPhase: safePhase,
        consecutiveDoubles: 0,
        lastRollWasDouble: false,
        updatedAt: Date.now(),
      });
    } else if (isBanker || validOrder.includes(uid)) {
      existing.boardEnabled = Boolean(boardEnabled);
      existing.turnOrder = validOrder;
      if (seq > existing.turnSeq || (isBanker && seq === existing.turnSeq)) {
        existing.turnSeq = seq;
        existing.currentTurnPlayerId = currentTurnPlayerId;
        existing.turnPhase = safePhase;
      }
      existing.updatedAt = Date.now();
    }

    res.json({ ok: true, tracker: roomTrackers.get(roomCode), serverNowMs: Date.now() });
  });

  // Reconcile server tracker if a Firestore transaction rolled back after an API call
  router.post('/rollback-turn', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const {
      roomCode,
      turnSeq,
      currentTurnPlayerId,
      turnPhase,
      turnOrder,
      bankerId,
      ownerUid,
    } = req.body ?? {};

    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code.' });
      return;
    }
    const existing = roomTrackers.get(roomCode);
    if (!existing) {
      res.json({ ok: true });
      return;
    }

    const isAllowed =
      uid === currentTurnPlayerId ||
      uid === existing.currentTurnPlayerId ||
      (ownerUid ? uid === ownerUid : uid === bankerId);
    if (!isAllowed) {
      res.status(403).json({ error: 'Not authorized to reconcile turn state.' });
      return;
    }

    const seq = Number(turnSeq);
    if (Number.isInteger(seq) && seq >= 1 && seq <= existing.turnSeq) {
      existing.turnSeq = seq;
      if (isValidUid(currentTurnPlayerId)) {
        existing.currentTurnPlayerId = currentTurnPlayerId;
      }
      existing.turnPhase = normalizeTurnPhase(turnPhase);
      const validOrder = sanitizeTurnOrder(turnOrder);
      if (validOrder.length > 0) {
        existing.turnOrder = validOrder;
      }
      existing.updatedAt = Date.now();
    }

    res.json({ ok: true, tracker: existing });
  });

  // Server-authoritative dice roll and board movement resolution
  router.post('/roll-dice', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const {
      roomCode,
      expectedTurnSeq,
      currentTurnPlayerId,
      currentPosition,
      inJail,
      isBankrupt,
      turnOrder,
      turnPhase,
      boardEnabled,
      playerName,
      consecutiveDoubles,
      doublesCount,
      lastRollWasDouble,
    } = req.body ?? {};

    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code.' });
      return;
    }
    if (!boardEnabled) {
      res.status(403).json({ error: 'Monopoly Board is currently disabled for this room.' });
      return;
    }
    if (isBankrupt) {
      res.status(403).json({ error: 'Bankrupt players cannot roll the dice.' });
      return;
    }

    const validOrder = sanitizeTurnOrder(turnOrder);
    if (!validOrder.includes(uid)) {
      res.status(403).json({ error: 'You are not an active player in this room turn order.' });
      return;
    }

    const seq = Number(expectedTurnSeq);
    if (!Number.isInteger(seq) || seq < 1) {
      res.status(400).json({ error: 'Invalid turn sequence number.' });
      return;
    }

    const incomingDoublesRaw =
      typeof doublesCount === 'number' && Number.isFinite(doublesCount)
        ? doublesCount
        : Number(consecutiveDoubles ?? 0);
    const incomingDoubles = Math.max(0, Math.min(2, Math.round(Number.isFinite(incomingDoublesRaw) ? incomingDoublesRaw : 0)));
    const incomingLastWasDouble = Boolean(lastRollWasDouble);

    let tracker = roomTrackers.get(roomCode);
    if (!tracker) {
      if (!isValidUid(currentTurnPlayerId) || currentTurnPlayerId !== uid) {
        res.status(403).json({ error: 'It is not your turn to roll the dice.' });
        return;
      }
      tracker = {
        roomCode,
        boardEnabled: true,
        currentTurnPlayerId,
        turnOrder: validOrder,
        turnSeq: seq,
        turnPhase: normalizeTurnPhase(turnPhase),
        consecutiveDoubles: incomingDoubles,
        lastRollWasDouble: incomingLastWasDouble || incomingDoubles >= 1,
        updatedAt: Date.now(),
      };
      roomTrackers.set(roomCode, tracker);
    }

    // Reconcile if Firestore advanced turn while another node or reset happened
    if (seq > tracker.turnSeq && isValidUid(currentTurnPlayerId) && validOrder.includes(currentTurnPlayerId)) {
      tracker.turnSeq = seq;
      tracker.currentTurnPlayerId = currentTurnPlayerId;
      tracker.turnPhase = normalizeTurnPhase(turnPhase);
      tracker.turnOrder = validOrder;
      tracker.consecutiveDoubles = incomingDoubles;
      tracker.lastRollWasDouble = incomingLastWasDouble || incomingDoubles >= 1;
    }

    // Reconcile doubles extra-roll phase when a card/purchase/rent/tax action returned Firestore to awaiting_roll
    if (
      seq === tracker.turnSeq &&
      tracker.currentTurnPlayerId === uid &&
      normalizeTurnPhase(turnPhase) === 'awaiting_roll' &&
      (incomingLastWasDouble || incomingDoubles >= 1)
    ) {
      tracker.turnPhase = 'awaiting_roll';
      tracker.consecutiveDoubles = Math.max(1, incomingDoubles);
      tracker.lastRollWasDouble = true;
    }

    if (tracker.currentTurnPlayerId !== uid) {
      res.status(403).json({ error: 'Only the active turn player can roll the dice.' });
      return;
    }

    if (tracker.turnSeq !== seq) {
      res.status(409).json({ error: 'Turn state changed. Please sync with the table and try again.' });
      return;
    }

    if (tracker.turnPhase !== 'awaiting_roll') {
      res.status(409).json({ error: 'Dice were already rolled for this turn. Click End Turn when ready.' });
      return;
    }

    const fromPos = Number(currentPosition);
    const safeFromPos =
      Number.isInteger(fromPos) && fromPos >= 0 && fromPos <= 39 ? fromPos : 0;

    // Server-side cryptographic dice generation (1..6 each)
    const die1 = crypto.randomInt(1, 7);
    const die2 = crypto.randomInt(1, 7);
    const total = die1 + die2;
    const isDoubles = die1 === die2;
    const wasInJail = Boolean(inJail);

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
        if (sentToJail) {
          freedFromJail = false;
        }
      } else {
        stayedInJail = true;
        sentToJail = false;
        passedGo = false;
        rawLanding = 10;
        toPosition = 10;
        landedSpace = MONOPOLY_GLOBAL_SPACES[10] ?? MONOPOLY_GLOBAL_SPACES[0];
      }
    }

    const prevDoubles = Number.isFinite(Number(doublesCount))
      ? Math.max(0, Math.min(2, Math.round(Number(doublesCount))))
      : Number.isFinite(Number(consecutiveDoubles))
        ? Math.max(0, Math.min(2, Math.round(Number(consecutiveDoubles))))
        : tracker.consecutiveDoubles;

    let nextConsecutiveDoubles = 0;
    let nextLastRollWasDouble = false;
    let tripleDoublesJail = false;
    if (!wasInJail && isDoubles) {
      const candidate = prevDoubles + 1;
      if (candidate >= 3) {
        tripleDoublesJail = true;
        sentToJail = true;
        passedGo = false;
        toPosition = 10;
        nextConsecutiveDoubles = 0;
        nextLastRollWasDouble = false;
      } else {
        nextConsecutiveDoubles = candidate;
        nextLastRollWasDouble = true;
      }
    }

    let nextPhase: TurnPhase = 'ready_to_end';
    if (!stayedInJail && !sentToJail && (landedSpace.type === 'chance' || landedSpace.type === 'community_chest')) {
      nextPhase = 'awaiting_card';
    } else if (!wasInJail && !sentToJail && nextLastRollWasDouble && nextConsecutiveDoubles >= 1 && nextConsecutiveDoubles < 3) {
      nextPhase = 'awaiting_roll';
    }

    tracker.turnPhase = nextPhase;
    tracker.consecutiveDoubles = nextConsecutiveDoubles;
    tracker.lastRollWasDouble = !sentToJail && nextLastRollWasDouble;
    tracker.boardEnabled = true;
    tracker.turnOrder = validOrder;
    tracker.updatedAt = Date.now();

    const rollId = `roll_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const rolledAt = Date.now();
    const safePlayerName =
      typeof playerName === 'string' && playerName.trim()
        ? playerName.trim().slice(0, 32)
        : 'Player';

    const signature = signRollPayload(
      `${roomCode}:${rollId}:${uid}:${die1}:${die2}:${seq}:${toPosition}`
    );

    res.json({
      ok: true,
      serverNowMs: Date.now(),
      nextPhase,
      consecutiveDoubles: nextConsecutiveDoubles,
      doublesCount: nextConsecutiveDoubles,
      lastRollWasDouble: !sentToJail && nextLastRollWasDouble,
      tripleDoublesJail,
      roll: {
        rollId,
        die1,
        die2,
        total,
        isDoubles,
        rolledById: uid,
        rolledByName: safePlayerName,
        fromPosition: effectiveFrom,
        toPosition,
        passedGo,
        sentToJail,
        freedFromJail,
        stayedInJail,
        landedSpaceIndex: rawLanding,
        landedSpaceName: landedSpace.name,
        landedSpaceType: landedSpace.type,
        signature,
        rolledAt,
      },
    });
  });

  // Server-authoritative Chance / Community Chest card draw
  router.post('/draw-card', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const {
      roomCode,
      deck,
      spaceIndex,
      expectedTurnSeq,
      currentTurnPlayerId,
      turnOrder,
      cards,
    } = req.body ?? {};

    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code.' });
      return;
    }

    const deckType: CardDeckType | null =
      deck === 'chance' || deck === 'community_chest' ? deck : null;
    if (!deckType) {
      res.status(400).json({ error: 'Invalid card deck type.' });
      return;
    }

    const seq = Number(expectedTurnSeq);
    if (!Number.isInteger(seq) || seq < 1) {
      res.status(400).json({ error: 'Invalid turn sequence.' });
      return;
    }

    const validOrder = sanitizeTurnOrder(turnOrder);
    let tracker = roomTrackers.get(roomCode);
    if (!tracker) {
      if (!isValidUid(currentTurnPlayerId) || currentTurnPlayerId !== uid) {
        res.status(403).json({ error: 'Only the active player can draw a card.' });
        return;
      }
      tracker = {
        roomCode,
        boardEnabled: true,
        currentTurnPlayerId: uid,
        turnOrder: validOrder.length > 0 ? validOrder : [uid],
        turnSeq: seq,
        turnPhase: 'awaiting_card',
        consecutiveDoubles: 0,
        lastRollWasDouble: false,
        updatedAt: Date.now(),
      };
      roomTrackers.set(roomCode, tracker);
    }

    if (seq > tracker.turnSeq && isValidUid(currentTurnPlayerId)) {
      tracker.turnSeq = seq;
      tracker.currentTurnPlayerId = currentTurnPlayerId;
      tracker.turnPhase = 'awaiting_card';
      if (validOrder.length > 0) {
        tracker.turnOrder = validOrder;
      }
    }

    if (tracker.currentTurnPlayerId !== uid) {
      res.status(403).json({ error: 'Only the active turn player can draw a card.' });
      return;
    }

    if (tracker.turnPhase !== 'awaiting_card') {
      res.status(409).json({ error: 'No card draw is pending on this turn.' });
      return;
    }

    const fallbackDeck =
      deckType === 'chance' ? DEFAULT_CHANCE_CARDS : DEFAULT_COMMUNITY_CHEST_CARDS;
    const rawCards = Array.isArray(cards) ? (cards as BoardCard[]) : [];
    const pool = rawCards.filter(
      (c) =>
        c &&
        typeof c.id === 'string' &&
        typeof c.title === 'string' &&
        typeof c.description === 'string' &&
        c.deck === deckType
    );
    const activePool = pool.length > 0 ? pool : fallbackDeck;
    const picked = activePool[crypto.randomInt(0, activePool.length)];

    tracker.turnPhase = 'ready_to_end';
    tracker.updatedAt = Date.now();

    const safeSpaceIndex =
      Number.isInteger(Number(spaceIndex)) && Number(spaceIndex) >= 0 && Number(spaceIndex) <= 39
        ? Number(spaceIndex)
        : 0;

    res.json({
      ok: true,
      nextPhase: 'ready_to_end',
      drawId: `card_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      deck: deckType,
      spaceIndex: safeSpaceIndex,
      card: picked,
      drawnAt: Date.now(),
      serverNowMs: Date.now(),
    });
  });

  // Server-validated End Turn (or Banker Turn Advance)
  router.post('/end-turn', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const {
      roomCode,
      expectedTurnSeq,
      currentTurnPlayerId,
      turnOrder,
      bankerId,
      ownerUid,
      isBankerOverride,
      doublesCount,
      lastRollWasDouble,
    } = req.body ?? {};

    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code.' });
      return;
    }

    const validOrder = sanitizeTurnOrder(turnOrder);
    if (validOrder.length === 0) {
      res.status(400).json({ error: 'Turn order cannot be empty.' });
      return;
    }

    const seq = Number(expectedTurnSeq);
    if (!Number.isInteger(seq) || seq < 1) {
      res.status(400).json({ error: 'Invalid turn sequence.' });
      return;
    }

    const isBanker = ownerUid ? uid === ownerUid : uid === bankerId;
    let tracker = roomTrackers.get(roomCode);
    if (!tracker) {
      if (!isValidUid(currentTurnPlayerId)) {
        res.status(400).json({ error: 'Missing currentTurnPlayerId.' });
        return;
      }
      tracker = {
        roomCode,
        boardEnabled: true,
        currentTurnPlayerId,
        turnOrder: validOrder,
        turnSeq: seq,
        turnPhase: 'ready_to_end',
        consecutiveDoubles: 0,
        lastRollWasDouble: false,
        updatedAt: Date.now(),
      };
      roomTrackers.set(roomCode, tracker);
    }

    if (seq > tracker.turnSeq && isValidUid(currentTurnPlayerId) && validOrder.includes(currentTurnPlayerId)) {
      tracker.turnSeq = seq;
      tracker.currentTurnPlayerId = currentTurnPlayerId;
      tracker.turnOrder = validOrder;
    }

    const canAdvance =
      tracker.currentTurnPlayerId === uid || (Boolean(isBankerOverride) && isBanker);
    if (!canAdvance) {
      res.status(403).json({ error: 'Only the active player or the Banker can end this turn.' });
      return;
    }

    if (tracker.turnSeq !== seq) {
      res.status(409).json({ error: 'Turn has already advanced.' });
      return;
    }

    const effDoublesCount =
      typeof doublesCount === 'number' && Number.isFinite(doublesCount)
        ? Math.max(0, Math.min(3, Math.round(doublesCount)))
        : tracker.consecutiveDoubles;
    const effLastWasDouble =
      typeof lastRollWasDouble === 'boolean'
        ? lastRollWasDouble
        : tracker.lastRollWasDouble;

    if (!isBankerOverride && effLastWasDouble && effDoublesCount >= 1 && effDoublesCount < 3) {
      tracker.turnPhase = 'awaiting_roll';
      tracker.consecutiveDoubles = effDoublesCount;
      tracker.lastRollWasDouble = true;
      tracker.updatedAt = Date.now();
      res.json({
        ok: true,
        nextTurnPlayerId: tracker.currentTurnPlayerId,
        nextTurnSeq: seq,
        nextPhase: 'awaiting_roll',
        doublesCount: effDoublesCount,
        lastRollWasDouble: true,
        serverNowMs: Date.now(),
      });
      return;
    }

    const currentIdx = validOrder.indexOf(tracker.currentTurnPlayerId);
    const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % validOrder.length : 0;
    const nextTurnPlayerId = validOrder[nextIdx];
    const nextTurnSeq = seq + 1;

    tracker.currentTurnPlayerId = nextTurnPlayerId;
    tracker.turnOrder = validOrder;
    tracker.turnSeq = nextTurnSeq;
    tracker.turnPhase = 'awaiting_roll';
    tracker.consecutiveDoubles = 0;
    tracker.lastRollWasDouble = false;
    tracker.updatedAt = Date.now();

    res.json({
      ok: true,
      nextTurnPlayerId,
      nextTurnSeq,
      nextPhase: 'awaiting_roll',
      doublesCount: 0,
      lastRollWasDouble: false,
      serverNowMs: Date.now(),
    });
  });

  // Server-authoritative cryptographic dice roll for standalone sidebar dice mode
  router.post('/roll-standalone-dice', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const { roomCode, boardEnabled, diceEnabled } = req.body ?? {};

    if (!isValidRoomCode(roomCode)) {
      res.status(400).json({ error: 'Invalid room code.' });
      return;
    }
    if (boardEnabled) {
      res.status(403).json({ error: 'Disable the Monopoly Board first to use Sidebar Roll Dice.' });
      return;
    }
    if (!diceEnabled) {
      res.status(403).json({ error: 'Sidebar Roll Dice is disabled by the Banker.' });
      return;
    }

    const die1 = crypto.randomInt(1, 7);
    const die2 = crypto.randomInt(1, 7);
    const total = die1 + die2;

    res.json({
      ok: true,
      die1,
      die2,
      total,
      isDoubles: die1 === die2,
      rolledById: uid,
      serverNowMs: Date.now(),
    });
  });

  return router;
}
