import {
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getCurrentDeedRent,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import type {
  BoardCard,
  BoardCardCategory,
  BoardCardParams,
  BoardSpaceConfig,
  BoardSpaceOverride,
  CardActionType,
  DiceRollRecord,
  NotificationCategory,
  TransactionType,
  TurnPhase,
} from '../types/monopoly';
import { clampJailAttempts, type DevelopmentLabels } from './format';

export const NEAREST_AIRPORT_TILE_ID = 'nearest_airport';
export const NEAREST_UTILITY_TILE_ID = 'nearest_utility';

export const VALID_CARD_ACTION_TYPES: readonly CardActionType[] = [
  'move_to_tile',
  'move_relative',
  'collect_from_bank',
  'pay_to_bank',
  'collect_from_all_players',
  'pay_all_players',
  'go_to_jail',
  'get_out_of_jail_free',
  'repairs',
  'none',
] as const;

export const CARD_ACTION_TYPE_META: Record<
  CardActionType,
  { label: string; shortLabel: string; description: string; category: BoardCardCategory }
> = {
  move_to_tile: {
    label: 'Move to Tile',
    shortLabel: 'Move to Tile',
    description: 'Move player to a chosen board tile, airport, utility, or GO',
    category: 'move',
  },
  move_relative: {
    label: 'Move Relative Steps',
    shortLabel: 'Move Steps',
    description: 'Move forward or backward by a number of spaces (e.g. -3)',
    category: 'move',
  },
  collect_from_bank: {
    label: 'Collect from Bank',
    shortLabel: 'Collect (Bank)',
    description: 'Add cash to the active player from the Bank',
    category: 'cash',
  },
  pay_to_bank: {
    label: 'Pay to Bank',
    shortLabel: 'Pay (Bank)',
    description: 'Deduct a fine, tax, or fee to the Bank',
    category: 'cash',
  },
  collect_from_all_players: {
    label: 'Collect from All Players',
    shortLabel: 'Collect (All)',
    description: 'Each other active player pays an amount to this player',
    category: 'cash',
  },
  pay_all_players: {
    label: 'Pay All Players',
    shortLabel: 'Pay (All)',
    description: 'This player pays an amount to every other active player',
    category: 'cash',
  },
  go_to_jail: {
    label: 'Go to Jail',
    shortLabel: 'Go to Jail',
    description: 'Send player directly to Jail with no Pass GO bonus',
    category: 'jail',
  },
  get_out_of_jail_free: {
    label: 'Get Out of Jail Free',
    shortLabel: 'Jail Free Card',
    description: 'Grant a redeemable Get Out of Jail Free card',
    category: 'jail',
  },
  repairs: {
    label: 'Property Repairs',
    shortLabel: 'Repairs',
    description: 'Charge per owned house and per owned hotel',
    category: 'cash',
  },
  none: {
    label: 'Informational Only (No Action)',
    shortLabel: 'Info Only',
    description: 'Display the card text without changing balances or position',
    category: 'special',
  },
};

export function normalizeCardActionType(raw: unknown): CardActionType {
  if (typeof raw === 'string' && (VALID_CARD_ACTION_TYPES as readonly string[]).includes(raw)) {
    return raw as CardActionType;
  }
  return 'none';
}

export function getCardCategoryForAction(actionType: CardActionType): BoardCardCategory {
  return CARD_ACTION_TYPE_META[actionType]?.category ?? 'special';
}

export function isGoToJailAction(card: BoardCard): boolean {
  return normalizeCardActionType(card.actionType) === 'go_to_jail';
}

export function isJailFreeAction(card: BoardCard): boolean {
  return normalizeCardActionType(card.actionType) === 'get_out_of_jail_free';
}

export function sanitizeCardParams(
  actionType: CardActionType,
  raw?: BoardCardParams | null
): BoardCardParams {
  const src = raw ?? {};
  switch (actionType) {
    case 'move_to_tile': {
      const cleanedId =
        typeof src.targetTileId === 'string'
          ? src.targetTileId.trim().slice(0, 64)
          : '';
      const validId = /^[a-zA-Z0-9_-]{1,64}$/.test(cleanedId) ? cleanedId : '';
      return {
        ...(validId ? { targetTileId: validId } : {}),
        passGoBonus: Boolean(src.passGoBonus),
      };
    }
    case 'move_relative': {
      const n = Number(src.steps);
      const clamped = Number.isFinite(n) ? Math.max(-39, Math.min(39, Math.round(n))) : 0;
      return {
        steps: clamped,
        passGoBonus: Boolean(src.passGoBonus),
      };
    }
    case 'collect_from_bank':
    case 'pay_to_bank':
    case 'collect_from_all_players':
    case 'pay_all_players': {
      const amt = Number(src.amount);
      return {
        amount: Number.isFinite(amt) ? Math.max(0, Math.min(10000000, Math.round(amt))) : 0,
      };
    }
    case 'repairs': {
      const hc = Number(src.houseCost);
      const htc = Number(src.hotelCost);
      return {
        houseCost: Number.isFinite(hc) ? Math.max(0, Math.min(10000000, Math.round(hc))) : 0,
        hotelCost: Number.isFinite(htc) ? Math.max(0, Math.min(10000000, Math.round(htc))) : 0,
      };
    }
    case 'go_to_jail':
      return { passGoBonus: false };
    case 'get_out_of_jail_free':
    case 'none':
    default:
      return {};
  }
}

export function formatTileLabel(
  targetTileId?: string,
  spaces: BoardSpaceConfig[] = MONOPOLY_GLOBAL_SPACES
): string {
  if (!targetTileId) return 'Unknown tile';
  if (targetTileId === NEAREST_AIRPORT_TILE_ID) return 'Nearest Airport';
  if (targetTileId === NEAREST_UTILITY_TILE_ID) return 'Nearest Utility';
  const match = spaces.find((s) => s.id === targetTileId);
  return match ? match.name : targetTileId;
}

export function formatCardActionSummary(
  card: Pick<BoardCard, 'actionType' | 'params' | 'actionSummary'>,
  passGoAmount = 2000,
  spaces: BoardSpaceConfig[] = MONOPOLY_GLOBAL_SPACES,
  devLabels?: DevelopmentLabels
): string {
  const actionType = normalizeCardActionType(card.actionType);
  const params = card.params ?? {};

  switch (actionType) {
    case 'move_to_tile': {
      const label = formatTileLabel(params.targetTileId, spaces);
      const goText = params.passGoBonus
        ? ` (+${passGoAmount.toLocaleString()} if passing GO)`
        : '';
      if (params.targetTileId === NEAREST_AIRPORT_TILE_ID) {
        return `Move to Nearest Airport (2× rent if owned)${goText}`.slice(0, 120);
      }
      if (params.targetTileId === NEAREST_UTILITY_TILE_ID) {
        return `Move to Nearest Utility (100× dice if owned)${goText}`.slice(0, 120);
      }
      return `Move to ${label}${goText}`.slice(0, 120);
    }
    case 'move_relative': {
      const steps = Math.round(Number(params.steps ?? 0));
      if (steps === 0) return 'Stay on current space';
      const dir = steps < 0 ? 'back' : 'forward';
      const abs = Math.abs(steps);
      return `Move ${dir} ${abs} ${abs === 1 ? 'space' : 'spaces'}`.slice(0, 120);
    }
    case 'collect_from_bank':
      return `Collect ${Math.max(0, Math.round(Number(params.amount ?? 0))).toLocaleString()} from Bank`.slice(0, 120);
    case 'pay_to_bank':
      return `Pay ${Math.max(0, Math.round(Number(params.amount ?? 0))).toLocaleString()} to Bank`.slice(0, 120);
    case 'collect_from_all_players':
      return `Collect ${Math.max(0, Math.round(Number(params.amount ?? 0))).toLocaleString()} from every other player`.slice(0, 120);
    case 'pay_all_players':
      return `Pay ${Math.max(0, Math.round(Number(params.amount ?? 0))).toLocaleString()} to every other player`.slice(0, 120);
    case 'go_to_jail':
      return 'Move directly to Jail (no Pass GO)';
    case 'get_out_of_jail_free':
      return 'Keep a Get Out of Jail Free card';
    case 'repairs': {
      const houseCost = Math.max(0, Math.round(Number(params.houseCost ?? 0)));
      const hotelCost = Math.max(0, Math.round(Number(params.hotelCost ?? 0)));
      const unitLabel = devLabels?.hasCustomUnit ? devLabels.unitSingular : 'house';
      const majorLabel = devLabels?.hasCustomMajor ? devLabels.majorSingular : 'hotel';
      return `Pay ${houseCost.toLocaleString()} per ${unitLabel} & ${hotelCost.toLocaleString()} per ${majorLabel}`.slice(0, 120);
    }
    case 'none':
    default:
      return (card.actionSummary?.trim() || 'Acknowledge card to continue turn').slice(0, 120);
  }
}

export function findNearestTileByIndexes(
  fromPos: number,
  candidateIndexes: readonly number[]
): { targetIndex: number; passedGo: boolean } {
  const safeFrom = ((Math.round(fromPos) % 40) + 40) % 40;
  for (const idx of candidateIndexes) {
    if (idx > safeFrom) return { targetIndex: idx, passedGo: false };
  }
  return { targetIndex: candidateIndexes[0], passedGo: true };
}

export function resolveCardDestination(
  card: BoardCard,
  fromPos: number,
  spaces: BoardSpaceConfig[] = MONOPOLY_GLOBAL_SPACES
): {
  ok: boolean;
  targetSpace?: BoardSpaceConfig;
  targetIndex?: number;
  passedGo?: boolean;
  isNearestAirport?: boolean;
  isNearestUtility?: boolean;
  error?: string;
} {
  const actionType = normalizeCardActionType(card.actionType);
  const params = card.params ?? {};
  const safeFrom = ((Math.round(fromPos) % 40) + 40) % 40;
  const boardLen = spaces.length || 40;

  if (actionType === 'move_relative') {
    const rawSteps = Number(params.steps ?? 0);
    if (!Number.isFinite(rawSteps)) {
      return { ok: false, error: 'Card has an invalid step count. Turn unlocked safely.' };
    }
    const steps = Math.max(-39, Math.min(39, Math.round(rawSteps)));
    const targetIndex = (((safeFrom + steps) % boardLen) + boardLen) % boardLen;
    const targetSpace = spaces.find((s) => s.index === targetIndex) ?? spaces[targetIndex];
    if (!targetSpace) {
      return {
        ok: false,
        error: `Destination tile #${targetIndex} could not be found on this board. Turn unlocked safely.`,
      };
    }
    const crossedGoForward = steps > 0 && safeFrom + steps >= boardLen;
    const passedGo = Boolean(params.passGoBonus) && crossedGoForward;
    return { ok: true, targetSpace, targetIndex, passedGo };
  }

  if (actionType === 'move_to_tile') {
    const targetTileId = typeof params.targetTileId === 'string' ? params.targetTileId.trim() : '';
    if (!targetTileId) {
      return {
        ok: false,
        error: `"${card.title}" is missing a target tile ID. Turn unlocked safely.`,
      };
    }

    if (targetTileId === NEAREST_AIRPORT_TILE_ID) {
      const airports = spaces
        .filter((s) => s.type === 'railroad' || s.colorGroup === 'railroad')
        .map((s) => s.index)
        .sort((a, b) => a - b);
      if (airports.length === 0) {
        return {
          ok: false,
          error: 'No airport/railroad tiles exist on this board. Turn unlocked safely.',
        };
      }
      const nearest = findNearestTileByIndexes(safeFrom, airports);
      const targetSpace = spaces.find((s) => s.index === nearest.targetIndex);
      if (!targetSpace) {
        return {
          ok: false,
          error: 'Nearest airport tile could not be resolved. Turn unlocked safely.',
        };
      }
      return {
        ok: true,
        targetSpace,
        targetIndex: targetSpace.index,
        passedGo: Boolean(params.passGoBonus) && nearest.passedGo,
        isNearestAirport: true,
      };
    }

    if (targetTileId === NEAREST_UTILITY_TILE_ID) {
      const utilities = spaces
        .filter((s) => s.type === 'utility' || s.colorGroup === 'utility')
        .map((s) => s.index)
        .sort((a, b) => a - b);
      if (utilities.length === 0) {
        return {
          ok: false,
          error: 'No utility tiles exist on this board. Turn unlocked safely.',
        };
      }
      const nearest = findNearestTileByIndexes(safeFrom, utilities);
      const targetSpace = spaces.find((s) => s.index === nearest.targetIndex);
      if (!targetSpace) {
        return {
          ok: false,
          error: 'Nearest utility tile could not be resolved. Turn unlocked safely.',
        };
      }
      return {
        ok: true,
        targetSpace,
        targetIndex: targetSpace.index,
        passedGo: Boolean(params.passGoBonus) && nearest.passedGo,
        isNearestUtility: true,
      };
    }

    const targetSpace = spaces.find((s) => s.id === targetTileId);
    if (!targetSpace) {
      return {
        ok: false,
        error: `Target tile "${targetTileId}" was not found on this board. Turn unlocked safely.`,
      };
    }
    const passedGo =
      Boolean(params.passGoBonus) &&
      (targetSpace.index === 0 || targetSpace.index < safeFrom);
    return { ok: true, targetSpace, targetIndex: targetSpace.index, passedGo };
  }

  return { ok: true };
}

export interface CardExecutionPlayerSnapshot {
  id: string;
  name: string;
  balance: number;
  boardPosition: number;
  inJail: boolean;
  jailAttempts: number;
  jailFreeCards: number;
}

export interface CardExecutionOtherPlayerSnapshot {
  id: string;
  name: string;
  balance: number;
}

export interface CardExecutionContext {
  spaces?: BoardSpaceConfig[];
  currencySymbol: string;
  passGoAmount: number;
  otherPlayers: CardExecutionOtherPlayerSnapshot[];
  spaceOverrides: Record<number, BoardSpaceOverride>;
  ownedBuildings: { houses: number; hotels: number };
  consecutiveDoubles: number;
  lastRoll?: DiceRollRecord | null;
  devLabels?: DevelopmentLabels;
}

export interface CardExecutionTransaction {
  type: TransactionType;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
  note: string;
}

export interface CardExecutionNotification {
  category: NotificationCategory;
  title: string;
  message: string;
  amount?: number;
  highlight: boolean;
}

export interface CardActionExecutionResult {
  ok: boolean;
  error?: string;
  actionType: CardActionType;
  nextBalance: number;
  balanceChanged: boolean;
  nextPosition: number;
  positionChanged: boolean;
  passedGo: boolean;
  goBonusPaid: number;
  nextInJail: boolean;
  nextJailAttempts: number;
  nextJailFreeCards: number;
  jailFreeChanged: boolean;
  bankDelta: number;
  peerBalanceUpdates: Array<{ playerId: string; newBalance: number }>;
  transactions: CardExecutionTransaction[];
  notifications: CardExecutionNotification[];
  nextTurnPhase: TurnPhase;
  nextConsecutiveDoubles: number;
  nextLastRoll?: DiceRollRecord;
  summary: string;
  activityKind: 'move' | 'card';
  targetSpaceIndex?: number;
  rentTriggered?: {
    spaceIndex: number;
    propertyName: string;
    ownerId: string;
    ownerName: string;
    owed: number;
    paid: number;
  };
}

function moneyLabel(currency: string, amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  const sep = currency.length > 1 ? ' ' : '';
  return `${currency}${sep}${safe.toLocaleString()}`;
}

export function executeCardAction(
  card: BoardCard,
  player: CardExecutionPlayerSnapshot,
  context: CardExecutionContext
): CardActionExecutionResult {
  const spaces = context.spaces ?? MONOPOLY_GLOBAL_SPACES;
  const actionType = normalizeCardActionType(card.actionType);
  const params = card.params ?? {};
  const curr = context.currencySymbol || '$';
  const passGoAmount = Math.max(0, Math.round(context.passGoAmount || 0));
  const prevPos = ((Math.round(player.boardPosition || 0) % 40) + 40) % 40;
  const prevDoubles = Math.max(0, Math.min(2, Math.round(context.consecutiveDoubles || 0)));

  let nextBalance = Math.max(0, Math.round(player.balance || 0));
  let balanceChanged = false;
  let nextPosition = prevPos;
  let positionChanged = false;
  let passedGo = false;
  let goBonusPaid = 0;
  let nextInJail = Boolean(player.inJail);
  let nextJailAttempts = clampJailAttempts(player.jailAttempts);
  let nextJailFreeCards = Math.max(0, Math.min(16, Math.round(player.jailFreeCards || 0)));
  let jailFreeChanged = false;
  let bankDelta = 0;
  let nextConsecutiveDoubles = prevDoubles;
  let nextTurnPhase: TurnPhase = !nextInJail && prevDoubles >= 1 ? 'awaiting_roll' : 'ready_to_end';
  let nextLastRoll: DiceRollRecord | undefined;
  let activityKind: 'move' | 'card' = 'card';
  let summary = '';
  let rentTriggered: CardActionExecutionResult['rentTriggered'];

  const peerBalanceMap = new Map<string, number>();
  for (const op of context.otherPlayers) {
    peerBalanceMap.set(op.id, Math.max(0, Math.round(op.balance || 0)));
  }
  const peerUpdatedIds = new Set<string>();
  const transactions: CardExecutionTransaction[] = [];
  const notifications: CardExecutionNotification[] = [];
  const safeCardTitle = (card.title || 'Card').slice(0, 60);

  switch (actionType) {
    case 'go_to_jail': {
      nextPosition = 10;
      positionChanged = prevPos !== 10 || !player.inJail;
      nextInJail = true;
      nextJailAttempts = 0;
      nextConsecutiveDoubles = 0;
      nextTurnPhase = 'ready_to_end';
      activityKind = 'move';
      const jailSpaceCfg = spaces.find((s) => s.index === 10);
      const liveJailName =
        context.spaceOverrides[10]?.name?.trim() || jailSpaceCfg?.name || 'Jail';
      summary = `${player.name} drew "${safeCardTitle}" and went directly to ${liveJailName}.`;
      notifications.push({
        category: 'room',
        title: safeCardTitle,
        message: `${player.name} was sent directly to ${liveJailName} (no Pass GO bonus).`.slice(0, 200),
        highlight: true,
      });
      if (context.lastRoll) {
        nextLastRoll = {
          ...context.lastRoll,
          toPosition: 10,
          passedGo: false,
          sentToJail: true,
          landedSpaceIndex: 10,
          landedSpaceName: liveJailName,
          landedSpaceType: jailSpaceCfg?.type || 'corner_jail',
        };
      }
      break;
    }

    case 'get_out_of_jail_free': {
      const updated = Math.min(16, nextJailFreeCards + 1);
      if (updated !== nextJailFreeCards) {
        nextJailFreeCards = updated;
        jailFreeChanged = true;
      }
      summary = `${player.name} received a Get Out of Jail Free card.`;
      notifications.push({
        category: 'room',
        title: 'Get Out of Jail Free',
        message: `${player.name} kept a Get Out of Jail Free card.`.slice(0, 200),
        highlight: true,
      });
      break;
    }

    case 'collect_from_bank': {
      const amt = Math.max(0, Math.round(Number(params.amount ?? 0)));
      if (amt > 0) {
        nextBalance += amt;
        balanceChanged = true;
        bankDelta -= amt;
        transactions.push({
          type: 'bank_pay',
          fromId: 'BANK',
          fromName: 'Bank',
          toId: player.id,
          toName: player.name,
          amount: amt,
          note: `Card: ${card.title}`.slice(0, 100),
        });
        notifications.push({
          category: 'bank_payout',
          title: safeCardTitle,
          message: `${player.name} collected ${moneyLabel(curr, amt)} from the Bank.`.slice(0, 200),
          amount: amt,
          highlight: false,
        });
        summary = `${player.name} collected ${moneyLabel(curr, amt)} from the Bank.`;
      } else {
        summary = `${player.name} acknowledged "${safeCardTitle}".`;
      }
      break;
    }

    case 'pay_to_bank': {
      const owed = Math.max(0, Math.round(Number(params.amount ?? 0)));
      const paid = Math.min(nextBalance, owed);
      if (paid > 0) {
        nextBalance -= paid;
        balanceChanged = true;
        bankDelta += paid;
        transactions.push({
          type: 'bank_collect',
          fromId: player.id,
          fromName: player.name,
          toId: 'BANK',
          toName: 'Bank',
          amount: paid,
          note: `Card: ${card.title}`.slice(0, 100),
        });
        notifications.push({
          category: 'bank_collect',
          title: safeCardTitle,
          message:
            paid < owed
              ? `${player.name} paid ${moneyLabel(curr, paid)} of ${moneyLabel(curr, owed)} to the Bank (short ${moneyLabel(curr, owed - paid)}).`.slice(0, 200)
              : `${player.name} paid ${moneyLabel(curr, paid)} to the Bank.`.slice(0, 200),
          amount: paid,
          highlight: paid < owed,
        });
        summary =
          paid < owed
            ? `${player.name} paid ${moneyLabel(curr, paid)} of ${moneyLabel(curr, owed)} to Bank.`
            : `${player.name} paid ${moneyLabel(curr, paid)} to Bank.`;
      } else if (owed > 0) {
        notifications.push({
          category: 'bank_collect',
          title: safeCardTitle,
          message: `${player.name} owes ${moneyLabel(curr, owed)} to the Bank (insufficient funds).`.slice(0, 200),
          amount: owed,
          highlight: true,
        });
        summary = `${player.name} owed ${moneyLabel(curr, owed)} to Bank (insufficient cash).`;
      } else {
        summary = `${player.name} acknowledged "${safeCardTitle}".`;
      }
      break;
    }

    case 'repairs': {
      const houseCost = Math.max(0, Math.round(Number(params.houseCost ?? 0)));
      const hotelCost = Math.max(0, Math.round(Number(params.hotelCost ?? 0)));
      const houses = Math.max(0, Math.round(context.ownedBuildings.houses || 0));
      const hotels = Math.max(0, Math.round(context.ownedBuildings.hotels || 0));
      const owed = houses * houseCost + hotels * hotelCost;
      const paid = Math.min(nextBalance, owed);
      const uLabels = context.devLabels;
      const unitWord = houses === 1
        ? (uLabels?.hasCustomUnit ? uLabels.unitSingular : 'house')
        : (uLabels?.hasCustomUnit ? uLabels.unitPlural : 'houses');
      const majorWord = hotels === 1
        ? (uLabels?.hasCustomMajor ? uLabels.majorSingular : 'hotel')
        : (uLabels?.hasCustomMajor ? uLabels.majorPlural : 'hotels');
      if (paid > 0) {
        nextBalance -= paid;
        balanceChanged = true;
        bankDelta += paid;
        transactions.push({
          type: 'bank_collect',
          fromId: player.id,
          fromName: player.name,
          toId: 'BANK',
          toName: 'Bank',
          amount: paid,
          note: `Card: ${card.title} (${houses} ${unitWord}, ${hotels} ${majorWord})`.slice(0, 100),
        });
        notifications.push({
          category: 'bank_collect',
          title: safeCardTitle,
          message: `${player.name} paid ${moneyLabel(curr, paid)} for repairs (${houses} ${unitWord}, ${hotels} ${majorWord}).`.slice(0, 200),
          amount: paid,
          highlight: paid < owed,
        });
        summary = `${player.name} paid ${moneyLabel(curr, paid)} in repairs (${houses} ${unitWord}, ${hotels} ${majorWord}).`;
      } else {
        summary =
          owed > 0
            ? `${player.name} owed ${moneyLabel(curr, owed)} in repairs (insufficient cash).`
            : `${player.name} has no buildings to repair.`;
      }
      break;
    }

    case 'pay_all_players': {
      const perPlayer = Math.max(0, Math.round(Number(params.amount ?? 0)));
      let totalPaid = 0;
      let paidCount = 0;
      for (const other of context.otherPlayers) {
        if (other.id === player.id) continue;
        const payAmt = Math.min(nextBalance, perPlayer);
        if (payAmt <= 0) break;
        nextBalance -= payAmt;
        balanceChanged = true;
        totalPaid += payAmt;
        paidCount += 1;
        peerBalanceMap.set(other.id, (peerBalanceMap.get(other.id) ?? 0) + payAmt);
        peerUpdatedIds.add(other.id);
        transactions.push({
          type: 'peer_transfer',
          fromId: player.id,
          fromName: player.name,
          toId: other.id,
          toName: other.name,
          amount: payAmt,
          note: `Card: ${card.title}`.slice(0, 100),
        });
      }
      if (totalPaid > 0) {
        notifications.push({
          category: 'transfer',
          title: safeCardTitle,
          message: `${player.name} paid ${moneyLabel(curr, totalPaid)} across ${paidCount} ${paidCount === 1 ? 'player' : 'players'}.`.slice(0, 200),
          amount: totalPaid,
          highlight: false,
        });
        summary = `${player.name} paid ${moneyLabel(curr, totalPaid)} to other players.`;
      } else {
        summary =
          context.otherPlayers.length === 0
            ? `No other active players to pay.`
            : `${player.name} owed ${moneyLabel(curr, perPlayer)} to each player (insufficient cash).`;
      }
      break;
    }

    case 'collect_from_all_players': {
      const perPlayer = Math.max(0, Math.round(Number(params.amount ?? 0)));
      let totalCollected = 0;
      for (const other of context.otherPlayers) {
        if (other.id === player.id) continue;
        const otherBal = peerBalanceMap.get(other.id) ?? 0;
        const recvAmt = Math.min(otherBal, perPlayer);
        if (recvAmt <= 0) continue;
        peerBalanceMap.set(other.id, otherBal - recvAmt);
        peerUpdatedIds.add(other.id);
        nextBalance += recvAmt;
        balanceChanged = true;
        totalCollected += recvAmt;
        transactions.push({
          type: 'peer_transfer',
          fromId: other.id,
          fromName: other.name,
          toId: player.id,
          toName: player.name,
          amount: recvAmt,
          note: `Card: ${card.title}`.slice(0, 100),
        });
      }
      if (totalCollected > 0) {
        notifications.push({
          category: 'transfer',
          title: safeCardTitle,
          message: `${player.name} collected ${moneyLabel(curr, totalCollected)} from other players.`.slice(0, 200),
          amount: totalCollected,
          highlight: false,
        });
        summary = `${player.name} collected ${moneyLabel(curr, totalCollected)} from other players.`;
      } else {
        summary =
          context.otherPlayers.length === 0
            ? `No other active players to collect from.`
            : `${player.name} drew "${safeCardTitle}" (no funds collected).`;
      }
      break;
    }

    case 'move_to_tile':
    case 'move_relative': {
      const dest = resolveCardDestination(card, prevPos, spaces);
      if (!dest.ok || !dest.targetSpace || dest.targetIndex === undefined) {
        return {
          ok: false,
          error: dest.error || 'Card destination tile is invalid. Turn unlocked safely.',
          actionType,
          nextBalance,
          balanceChanged: false,
          nextPosition: prevPos,
          positionChanged: false,
          passedGo: false,
          goBonusPaid: 0,
          nextInJail,
          nextJailAttempts,
          nextJailFreeCards,
          jailFreeChanged: false,
          bankDelta: 0,
          peerBalanceUpdates: [],
          transactions: [],
          notifications: [],
          nextTurnPhase,
          nextConsecutiveDoubles,
          summary: `${player.name}'s card "${safeCardTitle}" had an invalid target tile; turn continued safely.`,
          activityKind: 'card',
        };
      }

      const targetSpace = dest.targetSpace;
      nextPosition = dest.targetIndex;
      positionChanged = true;
      activityKind = 'move';
      passedGo = Boolean(dest.passedGo);

      if (targetSpace.type === 'corner_go_to_jail') {
        nextPosition = 10;
        nextInJail = true;
        nextJailAttempts = 0;
        nextConsecutiveDoubles = 0;
        nextTurnPhase = 'ready_to_end';
        passedGo = false;
      }

      if (passedGo && passGoAmount > 0) {
        goBonusPaid = passGoAmount;
        nextBalance += passGoAmount;
        balanceChanged = true;
        bankDelta -= passGoAmount;
        transactions.push({
          type: 'pass_go',
          fromId: 'BANK',
          fromName: 'Bank',
          toId: player.id,
          toName: player.name,
          amount: passGoAmount,
          note: `Pass GO via ${card.title}`.slice(0, 100),
        });
        notifications.push({
          category: 'bank_payout',
          title: 'Passed GO',
          message: `${player.name} collected ${moneyLabel(curr, passGoAmount)} via "${safeCardTitle}".`.slice(0, 200),
          amount: passGoAmount,
          highlight: false,
        });
      }

      let landingSuffix = '';
      if (targetSpace.defaultDeed && !nextInJail) {
        const override = context.spaceOverrides[targetSpace.index];
        const deed = resolveSpaceDeed(targetSpace, override);
        const isUnowned =
          !deed || deed.ownershipStatus === 'unowned' || !deed.ownerId;

        if (isUnowned) {
          nextTurnPhase = 'awaiting_purchase_decision';
          landingSuffix = ' (available to buy)';
        } else if (deed.ownerId !== player.id && deed.ownershipStatus === 'owned') {
          const ownerInPeers = context.otherPlayers.find((o) => o.id === deed.ownerId);
          if (ownerInPeers) {
            let sameGroupOwned = 0;
            for (const sp of spaces) {
              if (!sp.defaultDeed) continue;
              const sd = resolveSpaceDeed(sp, context.spaceOverrides[sp.index]);
              if (
                sd &&
                sd.colorGroup === deed.colorGroup &&
                sd.ownerId === deed.ownerId &&
                sd.ownershipStatus === 'owned'
              ) {
                sameGroupOwned += 1;
              }
            }
            const ownsFullGroup = doesOwnerHoldFullColorGroup(
              deed.colorGroup,
              deed.ownerId,
              context.spaceOverrides
            );
            let rentOwed = 0;
            if (deed.colorGroup === 'utility' && dest.isNearestUtility) {
              const diceSum = Math.max(2, Math.min(12, context.lastRoll?.total || 7));
              rentOwed = diceSum * 100;
            } else if (deed.colorGroup === 'utility') {
              const diceSum = Math.max(2, Math.min(12, context.lastRoll?.total || 7));
              rentOwed = diceSum * (sameGroupOwned >= 2 ? 100 : 40);
            } else {
              rentOwed = getCurrentDeedRent(deed, sameGroupOwned, ownsFullGroup);
              if (dest.isNearestAirport) {
                rentOwed = rentOwed * 2;
              }
            }
            if (rentOwed > 0) {
              const paid = Math.min(nextBalance, rentOwed);
              if (paid > 0) {
                nextBalance -= paid;
                balanceChanged = true;
                peerBalanceMap.set(
                  ownerInPeers.id,
                  (peerBalanceMap.get(ownerInPeers.id) ?? 0) + paid
                );
                peerUpdatedIds.add(ownerInPeers.id);
                transactions.push({
                  type: 'peer_transfer',
                  fromId: player.id,
                  fromName: player.name,
                  toId: ownerInPeers.id,
                  toName: ownerInPeers.name,
                  amount: paid,
                  note: `Rent: ${deed.propertyName}${dest.isNearestAirport ? ' (2× card)' : dest.isNearestUtility ? ' (100× dice)' : ''}`.slice(0, 100),
                });
              }
              rentTriggered = {
                spaceIndex: targetSpace.index,
                propertyName: deed.propertyName,
                ownerId: ownerInPeers.id,
                ownerName: ownerInPeers.name,
                owed: rentOwed,
                paid,
              };
              notifications.push({
                category: 'transfer',
                title: `Rent: ${deed.propertyName}`.slice(0, 60),
                message:
                  paid < rentOwed
                    ? `${player.name} paid ${moneyLabel(curr, paid)} of ${moneyLabel(curr, rentOwed)} rent to ${ownerInPeers.name} (short ${moneyLabel(curr, rentOwed - paid)}).`.slice(0, 200)
                    : `${player.name} paid ${moneyLabel(curr, paid)} rent to ${ownerInPeers.name}.`.slice(0, 200),
                amount: paid > 0 ? paid : rentOwed,
                highlight: true,
              });
              landingSuffix =
                paid < rentOwed
                  ? ` (rent due: ${moneyLabel(curr, rentOwed)} to ${ownerInPeers.name})`
                  : ` (paid ${moneyLabel(curr, paid)} rent to ${ownerInPeers.name})`;
            }
          }
        }
      }

      const landedCfg = spaces.find((s) => s.index === nextPosition) ?? targetSpace;
      const liveTargetName =
        context.spaceOverrides[nextPosition]?.name?.trim() || landedCfg.name || targetSpace.name;
      if (context.lastRoll) {
        nextLastRoll = {
          ...context.lastRoll,
          toPosition: nextPosition,
          passedGo,
          sentToJail: nextInJail,
          landedSpaceIndex: nextPosition,
          landedSpaceName: liveTargetName,
          landedSpaceType: landedCfg.type,
        };
      }

      const goSuffix = passedGo && goBonusPaid > 0 ? ` (+${moneyLabel(curr, goBonusPaid)} Pass GO)` : '';
      summary = `${player.name} moved to ${liveTargetName}${goSuffix}${landingSuffix}.`;
      break;
    }

    case 'none':
    default: {
      summary = `${player.name} acknowledged "${safeCardTitle}".`;
      break;
    }
  }

  const peerBalanceUpdates: Array<{ playerId: string; newBalance: number }> = [];
  for (const pid of peerUpdatedIds) {
    peerBalanceUpdates.push({
      playerId: pid,
      newBalance: Math.max(0, Math.round(peerBalanceMap.get(pid) ?? 0)),
    });
  }

  return {
    ok: true,
    actionType,
    nextBalance: Math.max(0, Math.round(nextBalance)),
    balanceChanged,
    nextPosition,
    positionChanged,
    passedGo,
    goBonusPaid,
    nextInJail,
    nextJailAttempts,
    nextJailFreeCards,
    jailFreeChanged,
    bankDelta,
    peerBalanceUpdates,
    transactions,
    notifications,
    nextTurnPhase,
    nextConsecutiveDoubles,
    nextLastRoll,
    summary,
    activityKind,
    targetSpaceIndex: positionChanged ? nextPosition : undefined,
    rentTriggered,
  };
}
