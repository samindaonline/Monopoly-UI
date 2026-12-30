import { MONOPOLY_GLOBAL_SPACES, resolveSpaceDeed } from '../config/monopolyBoardConfig';
import type {
  Agreement,
  BoardGameState,
  BoardSpaceOverride,
  Player,
  RentRequest,
} from '../types/monopoly';

export interface BankruptcyEligibilityResult {
  totalAmountOwed: number;
  pendingRequestsTotal: number;
  pendingRequestsCount: number;
  pendingLandingAmount: number;
  currentCash: number;
  unmortgagedPropertyMortgageValue: number;
  buildingLiquidationRefund: number;
  activeAgreedCashAssets: number;
  maxLiquidatableValue: number;
  shortfallVsCash: number;
  shortfallVsMaxAssets: number;
  hasActiveObligation: boolean;
  isEligible: boolean;
  reason: string;
}

export interface BankruptcyEligibilityParams {
  player: Player | null | undefined;
  rentRequests: RentRequest[];
  spaceOverrides: Record<number, BoardSpaceOverride>;
  agreements: Agreement[];
  boardState?: BoardGameState | null;
  /** Optional explicit bill currently shown in Resolve / Raise Funds modal. */
  explicitAmountOwed?: number;
}

/**
 * Strict, anti-abuse bankruptcy eligibility formula shared across UI and service layer:
 * A player may declare bankruptcy ONLY when:
 *   1) They have an active unpaid obligation where totalAmountOwed > currentCash, AND
 *   2) maxLiquidatableValue < totalAmountOwed.
 */
export function calculateBankruptcyEligibility({
  player,
  rentRequests,
  spaceOverrides,
  agreements,
  boardState,
  explicitAmountOwed = 0,
}: BankruptcyEligibilityParams): BankruptcyEligibilityResult {
  if (!player) {
    return {
      totalAmountOwed: 0,
      pendingRequestsTotal: 0,
      pendingRequestsCount: 0,
      pendingLandingAmount: 0,
      currentCash: 0,
      unmortgagedPropertyMortgageValue: 0,
      buildingLiquidationRefund: 0,
      activeAgreedCashAssets: 0,
      maxLiquidatableValue: 0,
      shortfallVsCash: 0,
      shortfallVsMaxAssets: 0,
      hasActiveObligation: false,
      isEligible: false,
      reason: 'Player seat not found.',
    };
  }

  const currentCash = Math.max(0, Math.round(Number(player.balance ?? 0)));

  let pendingRequestsTotal = 0;
  let pendingRequestsCount = 0;
  for (const req of rentRequests) {
    if (req.status === 'pending' && req.toId === player.id) {
      const amt = Math.max(0, Math.round(Number(req.amount ?? 0)));
      if (amt > 0) {
        pendingRequestsTotal += amt;
        pendingRequestsCount += 1;
      }
    }
  }

  const pendingLandingAmount =
    boardState?.pendingLandingAction &&
    !boardState.pendingLandingAction.resolved &&
    boardState.pendingLandingAction.playerId === player.id
      ? Math.max(0, Math.round(Number(boardState.pendingLandingAction.amount ?? 0)))
      : 0;

  const safeExplicit = Math.max(0, Math.round(Number(explicitAmountOwed ?? 0)));
  const combinedObligations = pendingRequestsTotal + pendingLandingAmount;
  const totalAmountOwed = Math.max(combinedObligations, safeExplicit);

  let unmortgagedPropertyMortgageValue = 0;
  let buildingLiquidationRefund = 0;

  for (const sp of MONOPOLY_GLOBAL_SPACES) {
    if (!sp.defaultDeed) continue;
    const deed = resolveSpaceDeed(sp, spaceOverrides[sp.index]);
    if (!deed || deed.ownerId !== player.id) continue;
    if (deed.ownershipStatus === 'mortgaged') continue;

    unmortgagedPropertyMortgageValue += Math.max(0, Math.round(deed.mortgageValue || 0));

    const houseRefund = Math.max(0, Math.round((deed.houseCost || 0) * 0.5));
    if (deed.hasHotel) {
      const hotelRefund = Math.max(
        0,
        Math.round((deed.hotelCost || deed.houseCost || 0) * 0.5)
      );
      buildingLiquidationRefund += hotelRefund + 4 * houseRefund;
    } else if ((deed.houses || 0) > 0) {
      buildingLiquidationRefund += Math.max(0, deed.houses) * houseRefund;
    }
  }

  let activeAgreedCashAssets = 0;
  for (const ag of agreements) {
    if (ag.status !== 'active' || ag.cashSettled) continue;
    const amt = Math.max(0, Math.round(Number(ag.cashTransferAmount ?? 0)));
    if (amt <= 0) continue;
    const receivable =
      (ag.cashDirection === 'proposer_pays' && ag.counterpartyId === player.id) ||
      (ag.cashDirection === 'counterparty_pays' && ag.proposerId === player.id);
    if (receivable) {
      activeAgreedCashAssets += amt;
    }
  }

  const maxLiquidatableValue =
    currentCash +
    unmortgagedPropertyMortgageValue +
    buildingLiquidationRefund +
    activeAgreedCashAssets;

  const shortfallVsCash = Math.max(0, totalAmountOwed - currentCash);
  const shortfallVsMaxAssets = Math.max(0, totalAmountOwed - maxLiquidatableValue);
  const hasActiveObligation = totalAmountOwed > currentCash;

  if (player.isBankrupt) {
    return {
      totalAmountOwed,
      pendingRequestsTotal,
      pendingRequestsCount,
      pendingLandingAmount,
      currentCash,
      unmortgagedPropertyMortgageValue,
      buildingLiquidationRefund,
      activeAgreedCashAssets,
      maxLiquidatableValue,
      shortfallVsCash,
      shortfallVsMaxAssets,
      hasActiveObligation,
      isEligible: false,
      reason: 'You have already declared bankruptcy.',
    };
  }

  if (!hasActiveObligation) {
    return {
      totalAmountOwed,
      pendingRequestsTotal,
      pendingRequestsCount,
      pendingLandingAmount,
      currentCash,
      unmortgagedPropertyMortgageValue,
      buildingLiquidationRefund,
      activeAgreedCashAssets,
      maxLiquidatableValue,
      shortfallVsCash,
      shortfallVsMaxAssets,
      hasActiveObligation,
      isEligible: false,
      reason:
        totalAmountOwed === 0
          ? 'No active unpaid bill exceeds your available cash.'
          : 'Your current cash covers all active obligations.',
    };
  }

  if (maxLiquidatableValue >= totalAmountOwed) {
    return {
      totalAmountOwed,
      pendingRequestsTotal,
      pendingRequestsCount,
      pendingLandingAmount,
      currentCash,
      unmortgagedPropertyMortgageValue,
      buildingLiquidationRefund,
      activeAgreedCashAssets,
      maxLiquidatableValue,
      shortfallVsCash,
      shortfallVsMaxAssets,
      hasActiveObligation,
      isEligible: false,
      reason:
        'You can still cover what you owe by selling buildings, mortgaging deeds, or collecting active agreements.',
    };
  }

  return {
    totalAmountOwed,
    pendingRequestsTotal,
    pendingRequestsCount,
    pendingLandingAmount,
    currentCash,
    unmortgagedPropertyMortgageValue,
    buildingLiquidationRefund,
    activeAgreedCashAssets,
    maxLiquidatableValue,
    shortfallVsCash,
    shortfallVsMaxAssets,
    hasActiveObligation,
    isEligible: true,
    reason: 'Maximum liquidatable wealth cannot cover your active obligations.',
  };
}
