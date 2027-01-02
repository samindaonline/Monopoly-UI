import {
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getCurrentDeedRent,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import type {
  BoardSpaceConfig,
  BoardSpaceOverride,
  Loan,
  Player,
  PropertyDeedData,
} from '../types/monopoly';

export interface PlayerOwnedProperty {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
  activeRent: number;
  ownsFullGroup: boolean;
}

export interface PlayerEconomySummary {
  ownedCount: number;
  ownershipPercent: number;
  mortgagedCount: number;
  housesCount: number;
  hotelsCount: number;
  propertyEquity: number;
  buildingValue: number;
  buildingLiquidationValue: number;
  activeDebt: number;
  netWorth: number;
}

export const TOTAL_OWNABLE_DEEDS = MONOPOLY_GLOBAL_SPACES.filter((s) =>
  Boolean(s.defaultDeed)
).length;

export function buildPropertiesByPlayerMap(
  spaceOverrides: Record<number, BoardSpaceOverride>
): Map<string, PlayerOwnedProperty[]> {
  const rawList: Array<{ space: BoardSpaceConfig; deed: PropertyDeedData }> = [];
  const groupCounts = new Map<string, number>();

  for (const space of MONOPOLY_GLOBAL_SPACES) {
    if (!space.defaultDeed) continue;
    const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
    if (!deed || deed.ownershipStatus === 'unowned' || !deed.ownerId) continue;
    rawList.push({ space, deed });
    if (deed.ownershipStatus === 'owned') {
      const key = `${deed.ownerId}:${deed.colorGroup}`;
      groupCounts.set(key, (groupCounts.get(key) || 0) + 1);
    }
  }

  const map = new Map<string, PlayerOwnedProperty[]>();
  for (const { space, deed } of rawList) {
    if (!deed.ownerId) continue;
    const ownedCount = groupCounts.get(`${deed.ownerId}:${deed.colorGroup}`) || 0;
    const ownsFullGroup =
      space.type === 'property' &&
      doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);
    const list = map.get(deed.ownerId) || [];
    list.push({
      space,
      deed,
      activeRent: getCurrentDeedRent(deed, ownedCount, ownsFullGroup),
      ownsFullGroup,
    });
    map.set(deed.ownerId, list);
  }
  return map;
}

export function computePlayerEconomySummary(
  player: Pick<Player, 'id' | 'balance'>,
  ownedProperties: PlayerOwnedProperty[],
  loans: Loan[]
): PlayerEconomySummary {
  let mortgagedCount = 0;
  let housesCount = 0;
  let hotelsCount = 0;
  let propertyEquity = 0;
  let buildingValue = 0;
  let buildingLiquidationValue = 0;

  for (const { deed } of ownedProperties) {
    const isMortgaged = deed.ownershipStatus === 'mortgaged';
    if (isMortgaged) mortgagedCount += 1;
    propertyEquity += isMortgaged ? deed.mortgageValue : deed.purchasePrice;
    const hCount = deed.hasHotel ? 0 : deed.houses || 0;
    housesCount += hCount;
    if (deed.hasHotel) hotelsCount += 1;
    if (deed.houseCost > 0 || deed.hotelCost > 0) {
      const unitCost = Math.max(0, deed.houseCost || 0);
      const majorCost = Math.max(0, deed.hotelCost || unitCost);
      const propBuildVal =
        hCount * unitCost + (deed.hasHotel ? 4 * unitCost + majorCost : 0);
      buildingValue += propBuildVal;
      buildingLiquidationValue += Math.round(propBuildVal / 2);
    }
  }

  let activeDebt = 0;
  for (const loan of loans) {
    if (loan.status === 'active' && loan.borrowerId === player.id) {
      activeDebt += Math.max(0, loan.totalDue - loan.amountRepaid);
    }
  }

  const cash = Math.max(0, Math.round(player.balance ?? 0));
  const netWorth = cash + propertyEquity + buildingValue - activeDebt;
  const ownershipPercent =
    TOTAL_OWNABLE_DEEDS > 0
      ? Math.round((ownedProperties.length / TOTAL_OWNABLE_DEEDS) * 100)
      : 0;

  return {
    ownedCount: ownedProperties.length,
    ownershipPercent,
    mortgagedCount,
    housesCount,
    hotelsCount,
    propertyEquity,
    buildingValue,
    buildingLiquidationValue,
    activeDebt,
    netWorth,
  };
}
