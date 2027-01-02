import {
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getCurrentDeedRent,
  getDeedColorHex,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import type { BoardGameState, BoardSpaceOverride, PropertyDeedData } from '../types/monopoly';
import type { DevelopmentLabels } from './format';

export interface RentCalculationResult {
  amount: number;
  deed: PropertyDeedData;
  colorHex: string;
  sameGroupOwned: number;
  ownsFullColorGroup: boolean;
  basisLabel: string;
}

/**
 * Pure helper to calculate exact current rent owed on a property owned by `ownerId`.
 * Matches classic rules:
 * - Mortgaged property: 0 rent
 * - City properties: base rent (2× on unimproved full color set), 1–4 houses, or hotel
 * - Airports/Railroads: scaled by number of airports owned (1–4)
 * - Utilities: 40× (1 owned) or 100× (2 owned) the last dice total (default 7 if no roll yet)
 */
export function calculatePropertyRentForOwner(
  spaceIndex: number,
  ownerId: string,
  spaceOverrides: Record<number, BoardSpaceOverride>,
  lastDiceTotal?: number | null,
  devLabels?: DevelopmentLabels
): RentCalculationResult | null {
  const space = MONOPOLY_GLOBAL_SPACES[spaceIndex];
  if (!space || !space.defaultDeed) return null;
  const deed = resolveSpaceDeed(space, spaceOverrides[spaceIndex]);
  if (!deed || deed.ownerId !== ownerId || deed.ownershipStatus !== 'owned') {
    return null;
  }

  let sameGroupOwned = 0;
  for (const sp of MONOPOLY_GLOBAL_SPACES) {
    if (!sp.defaultDeed) continue;
    const sd = resolveSpaceDeed(sp, spaceOverrides[sp.index]);
    if (
      sd &&
      sd.colorGroup === deed.colorGroup &&
      sd.ownerId === ownerId &&
      sd.ownershipStatus === 'owned'
    ) {
      sameGroupOwned += 1;
    }
  }

  const ownsFullColorGroup = doesOwnerHoldFullColorGroup(
    deed.colorGroup,
    ownerId,
    spaceOverrides
  );

  let amount = 0;
  let basisLabel = 'Base rent';
  if (deed.colorGroup === 'utility') {
    const safeDice = Math.max(2, Math.min(12, Math.round(Number(lastDiceTotal || 7))));
    const mult = sameGroupOwned >= 2 ? 100 : 40;
    amount = safeDice * mult;
    basisLabel = `${sameGroupOwned >= 2 ? '2 utilities' : '1 utility'} · ${mult}× dice (${safeDice})`;
  } else if (deed.colorGroup === 'railroad') {
    amount = getCurrentDeedRent(deed, sameGroupOwned, ownsFullColorGroup);
    basisLabel = `${sameGroupOwned} ${sameGroupOwned === 1 ? 'airport' : 'airports'} owned`;
  } else {
    amount = getCurrentDeedRent(deed, sameGroupOwned, ownsFullColorGroup);
    if (deed.hasHotel) {
      const majorLabel = devLabels?.hasCustomMajor
        ? devLabels.majorSingular
        : (devLabels?.majorSingular ?? 'hotel').toLowerCase();
      basisLabel = `With ${majorLabel}`;
    } else if (deed.houses > 0) {
      const unitWord =
        deed.houses === 1
          ? devLabels?.hasCustomUnit
            ? devLabels.unitSingular
            : 'house'
          : devLabels?.hasCustomUnit
            ? devLabels.unitPlural
            : 'houses';
      basisLabel = `With ${deed.houses} ${unitWord}`;
    } else if (ownsFullColorGroup) {
      basisLabel = 'Full color set (2× rent)';
    } else {
      basisLabel = 'Site rent';
    }
  }

  return {
    amount: Math.max(0, Math.round(amount)),
    deed,
    colorHex: getDeedColorHex(deed),
    sameGroupOwned,
    ownsFullColorGroup,
    basisLabel,
  };
}

/**
 * Unified helper reading the shared Firebase doubles state from `BoardGameState`.
 * Supports both new (`doublesCount`, `lastRollWasDouble`) and legacy (`consecutiveDoubles`) fields.
 */
export function getSharedDoublesState(
  board?: Partial<
    Pick<BoardGameState, 'doublesCount' | 'lastRollWasDouble' | 'consecutiveDoubles' | 'lastRoll'>
  > | null
): { doublesCount: number; lastRollWasDouble: boolean; canRollAgain: boolean } {
  if (!board) {
    return { doublesCount: 0, lastRollWasDouble: false, canRollAgain: false };
  }
  const rawCount =
    typeof board.doublesCount === 'number' && Number.isFinite(board.doublesCount)
      ? board.doublesCount
      : Number(board.consecutiveDoubles ?? 0);
  const doublesCount = Math.max(0, Math.min(3, Math.round(Number.isFinite(rawCount) ? rawCount : 0)));
  const lastRollWasDouble =
    typeof board.lastRollWasDouble === 'boolean'
      ? board.lastRollWasDouble
      : Boolean(doublesCount >= 1 && !board.lastRoll?.sentToJail);
  return {
    doublesCount,
    lastRollWasDouble,
    canRollAgain: lastRollWasDouble && doublesCount >= 1 && doublesCount < 3,
  };
}
