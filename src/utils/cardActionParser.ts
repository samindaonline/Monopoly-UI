import { MONOPOLY_GLOBAL_SPACES } from '../config/monopolyBoardConfig';
import type { BoardCard } from '../types/monopoly';

export type ParsedCardAction =
  | { type: 'go_to_jail'; summary: string }
  | { type: 'jail_free'; summary: string }
  | { type: 'collect_bank'; amount: number; summary: string }
  | { type: 'pay_bank'; amount: number; summary: string }
  | { type: 'repairs'; perHouse: number; perHotel: number; summary: string }
  | { type: 'pay_each_player'; amount: number; summary: string }
  | { type: 'collect_each_player'; amount: number; summary: string }
  | {
      type: 'move_to_space';
      targetIndex: number;
      collectGoOnPass: boolean;
      goBonusOverride?: number;
      summary: string;
    }
  | { type: 'move_relative'; delta: number; summary: string }
  | { type: 'nearest_airport'; collectGoOnPass: boolean; summary: string }
  | { type: 'nearest_utility'; collectGoOnPass: boolean; summary: string }
  | { type: 'manual'; summary: string };

function parseFirstAmount(text: string): number {
  const cleaned = text.replace(/(\d),(\d)/g, '$1$2');
  const matches = cleaned.match(/\b(\d{1,7})\b/g);
  if (!matches) return 0;
  for (const m of matches) {
    const num = Number(m);
    if (Number.isFinite(num) && num >= 10) return Math.round(num);
  }
  const first = Number(matches[0]);
  return Number.isFinite(first) && first > 0 ? Math.round(first) : 0;
}

function findMatchingSpaceIndex(text: string): number | null {
  const lower = text.toLowerCase();
  const candidates = MONOPOLY_GLOBAL_SPACES.filter(
    (s) =>
      s.index !== 0 &&
      s.index !== 10 &&
      s.index !== 30 &&
      s.type !== 'chance' &&
      s.type !== 'community_chest'
  ).sort((a, b) => b.name.length - a.name.length);

  for (const space of candidates) {
    if (lower.includes(space.name.toLowerCase())) {
      return space.index;
    }
  }
  return null;
}

export function isGoToJailCard(card: BoardCard): boolean {
  const text = `${card.title} ${card.description} ${card.actionSummary}`;
  return (
    card.id.includes('go_to_jail') ||
    (card.category === 'jail' && /\bgo\s+to\s+jail\b/i.test(text))
  );
}

export function isJailFreeCard(card: BoardCard): boolean {
  if (isGoToJailCard(card)) return false;
  const text = `${card.title} ${card.description} ${card.actionSummary}`;
  return (
    card.id.includes('get_out_of_jail_free') ||
    /get\s+out\s+(?:of|from)\s+jail\s+free/i.test(text) ||
    (card.category === 'jail' &&
      /\b(jail\s*free|escape|pardon|free\s+(?:from|of)\s+jail)\b/i.test(text))
  );
}

export function parseBoardCardAction(
  card: BoardCard,
  passGoAmount = 2000
): ParsedCardAction {
  const text = `${card.title} ${card.description} ${card.actionSummary}`;
  const lower = text.toLowerCase();

  if (isGoToJailCard(card)) {
    return {
      type: 'go_to_jail',
      summary: 'Moves directly to Jail',
    };
  }

  if (isJailFreeCard(card)) {
    return {
      type: 'jail_free',
      summary: 'Adds a Get Out of Jail Free card to your hand',
    };
  }

  // Movement: relative back/forward N spaces
  const backMatch = text.match(/go\s+back\s+(\d+)\s+spaces?/i) || text.match(/move\s+back\s+(\d+)\s+spaces?/i);
  if (backMatch) {
    const delta = -Math.max(1, Math.min(20, Math.round(Number(backMatch[1]))));
    return {
      type: 'move_relative',
      delta,
      summary: `Moves back ${Math.abs(delta)} spaces`,
    };
  }

  const fwdMatch = text.match(/move\s+forward\s+(\d+)\s+spaces?/i);
  if (fwdMatch) {
    const delta = Math.max(1, Math.min(20, Math.round(Number(fwdMatch[1]))));
    return {
      type: 'move_relative',
      delta,
      summary: `Moves forward ${delta} spaces`,
    };
  }

  // Movement: Advance to GO
  if (
    card.id.includes('advance_to_go') ||
    (/\badvance\s+to\s+go\b/i.test(text) && !/\bdo\s+not\s+pass\s+go\b/i.test(text))
  ) {
    return {
      type: 'move_to_space',
      targetIndex: 0,
      collectGoOnPass: true,
      goBonusOverride: passGoAmount,
      summary: `Moves to GO & collects ${passGoAmount.toLocaleString()}`,
    };
  }

  // Movement: Nearest Airport / Railroad
  if (/nearest\s+(airport|railroad|station)/i.test(text) || card.id.includes('nearest_airport')) {
    return {
      type: 'nearest_airport',
      collectGoOnPass: !/do\s+not\s+pass\s+go/i.test(text),
      summary: 'Moves to the nearest Airport',
    };
  }

  // Movement: Nearest Utility
  if (/nearest\s+utility/i.test(text) || card.id.includes('nearest_utility')) {
    return {
      type: 'nearest_utility',
      collectGoOnPass: !/do\s+not\s+pass\s+go/i.test(text),
      summary: 'Moves to the nearest Utility',
    };
  }

  // Movement: Named space (e.g. Djakarta, Paris, Rio de Janeiro, Hong Kong Airport)
  if (card.category === 'move' || /\b(advance\s+to|take\s+a\s+trip\s+to|move\s+to)\b/i.test(text)) {
    const targetIndex = findMatchingSpaceIndex(text);
    if (targetIndex !== null) {
      const targetName = MONOPOLY_GLOBAL_SPACES[targetIndex]?.name || `Space #${targetIndex}`;
      const mentionsPassGo = /pass\s+go/i.test(text) && !/do\s+not\s+pass\s+go/i.test(text);
      return {
        type: 'move_to_space',
        targetIndex,
        collectGoOnPass: mentionsPassGo,
        summary: `Moves to ${targetName}${mentionsPassGo ? ' (+Pass GO if passed)' : ''}`,
      };
    }
  }

  // Repairs (per house / per hotel)
  const repairsMatch = card.description
    .replace(/(\d),(\d)/g, '$1$2')
    .match(/(\d+)\s+per\s+house.*?(\d+)\s+per\s+hotel/i);
  if (repairsMatch || card.id.includes('repairs') || card.id.includes('street_repair')) {
    const perHouse = repairsMatch ? Math.round(Number(repairsMatch[1])) : 250;
    const perHotel = repairsMatch ? Math.round(Number(repairsMatch[2])) : 1000;
    return {
      type: 'repairs',
      perHouse,
      perHotel,
      summary: `Pays ${perHouse.toLocaleString()} per house & ${perHotel.toLocaleString()} per hotel`,
    };
  }

  // Pay each player
  if (/pay\s+each\s+player/i.test(text) || /pay\s+every\s+(other\s+)?player/i.test(text)) {
    const amount = parseFirstAmount(card.description) || parseFirstAmount(card.actionSummary);
    if (amount > 0) {
      return {
        type: 'pay_each_player',
        amount,
        summary: `Pays ${amount.toLocaleString()} to each other player`,
      };
    }
  }

  // Collect from each / every player
  if (/collect\s+.*?from\s+(each|every)\s+player/i.test(text)) {
    const amount = parseFirstAmount(card.description) || parseFirstAmount(card.actionSummary);
    if (amount > 0) {
      return {
        type: 'collect_each_player',
        amount,
        summary: `Collects ${amount.toLocaleString()} from each other player`,
      };
    }
  }

  // Simple bank collect
  if (
    lower.includes('collect ') ||
    lower.includes('receive ') ||
    lower.includes('dividend') ||
    lower.includes('inherit') ||
    lower.includes('you get ') ||
    lower.includes('refunded')
  ) {
    const amount = parseFirstAmount(card.description) || parseFirstAmount(card.actionSummary);
    if (amount > 0 && !lower.includes('pay ')) {
      return {
        type: 'collect_bank',
        amount,
        summary: `Collects ${amount.toLocaleString()} from the Bank`,
      };
    }
  }

  // Simple bank pay
  if (lower.includes('pay ') || lower.includes('fine') || lower.includes('fee')) {
    const amount = parseFirstAmount(card.description) || parseFirstAmount(card.actionSummary);
    if (amount > 0) {
      return {
        type: 'pay_bank',
        amount,
        summary: `Pays ${amount.toLocaleString()} to the Bank`,
      };
    }
  }

  // Fallback collect check if amount exists alongside collect
  if (lower.includes('collect')) {
    const amount = parseFirstAmount(card.description) || parseFirstAmount(card.actionSummary);
    if (amount > 0) {
      return {
        type: 'collect_bank',
        amount,
        summary: `Collects ${amount.toLocaleString()} from the Bank`,
      };
    }
  }

  return {
    type: 'manual',
    summary: card.actionSummary || 'Acknowledge card to continue your turn',
  };
}

export function findNearestAirportIndex(fromPos: number): { targetIndex: number; passedGo: boolean } {
  const airports = [5, 15, 25, 35];
  for (const idx of airports) {
    if (idx > fromPos) return { targetIndex: idx, passedGo: false };
  }
  return { targetIndex: airports[0], passedGo: true };
}

export function findNearestUtilityIndex(fromPos: number): { targetIndex: number; passedGo: boolean } {
  const utilities = [12, 28];
  for (const idx of utilities) {
    if (idx > fromPos) return { targetIndex: idx, passedGo: false };
  }
  return { targetIndex: utilities[0], passedGo: true };
}
