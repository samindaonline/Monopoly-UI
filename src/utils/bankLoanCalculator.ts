import { MONOPOLY_GLOBAL_SPACES, resolveSpaceDeed } from '../config/monopolyBoardConfig';
import { t } from '../i18n/core';
import type {
  BankLoanRiskTier,
  BoardSpaceOverride,
  Loan,
  PropertyColorGroup,
} from '../types/monopoly';

export const MIN_LOAN_TERM_ROUNDS = 1;
export const MAX_LOAN_TERM_ROUNDS = 50;
export const DEFAULT_LOAN_TERM_ROUNDS = 6;

export const MIN_BANK_INTEREST_PERCENT = 10;
export const MAX_BANK_INTEREST_PERCENT = 35;
export const MAX_PLAYER_LOAN_RULES_LENGTH = 400;

export interface PlayerOwnedDeedValue {
  spaceIndex: number;
  spaceId: string;
  propertyName: string;
  colorGroup?: PropertyColorGroup;
  isPropertyGroup: boolean;
  isMortgaged: boolean;
  houses: number;
  hasHotel: boolean;
  houseCost: number;
  hotelCost: number;
  equityValue: number;
  buildingValue: number;
  buildingRefundValue: number;
  totalValue: number;
  isPledgedOnActiveLoan: boolean;
}

export interface PlayerCreditProfile {
  cash: number;
  propertyEquity: number;
  buildingValue: number;
  weightedPropertyEquity: number;
  weightedBuildingValue: number;
  weightedCash: number;
  grossLimit: number;
  existingActiveBankDebt: number;
  pendingBankPrincipal: number;
  availableCredit: number;
  ownedDeeds: PlayerOwnedDeedValue[];
}

export interface BankLoanQuote {
  principal: number;
  termRounds: number;
  utilizationRatio: number;
  riskTier: BankLoanRiskTier;
  riskTierLabel: string;
  baseRate: number;
  riskSurcharge: number;
  roundSurcharge: number;
  collateralDiscount: number;
  collateralValue: number;
  coveragePercent: number;
  interestPercent: number;
  totalDue: number;
}

export interface SeizurePlanResult {
  seizedDeeds: PlayerOwnedDeedValue[];
  seizedTotal: number;
  shortfall: number;
}

export interface LoanDefaultSettlementPlan {
  liquidatedGroups: PropertyColorGroup[];
  liquidatedBuildingDeeds: PlayerOwnedDeedValue[];
  buildingRefundTotal: number;
  refundAppliedToDebt: number;
  refundPaidToBorrower: number;
  postRefundDebt: number;
  seizedDeeds: PlayerOwnedDeedValue[];
  seizedTotal: number;
  shortfall: number;
  settledByBuildingRefund: boolean;
}

/**
 * Returns every spaceIndex currently locked as collateral on any pending or active loan
 * (both Bank loans and player-to-player loans).
 */
export function getActivePledgedSpaceIndexes(
  loans: Loan[],
  excludeLoanId?: string
): Set<number> {
  const pledged = new Set<number>();
  for (const loan of loans) {
    if (loan.id === excludeLoanId) continue;
    if (loan.status !== 'active' && loan.status !== 'pending') continue;
    if (!Array.isArray(loan.collateralSpaceIndexes)) continue;
    for (const idx of loan.collateralSpaceIndexes) {
      if (Number.isInteger(idx) && idx >= 0 && idx < 40) {
        pledged.add(idx);
      }
    }
  }
  return pledged;
}

export function calculatePlayerCreditProfile(params: {
  playerId: string;
  playerBalance: number;
  spaceOverrides: Record<number, Partial<BoardSpaceOverride> | undefined>;
  loans: Loan[];
  excludeLoanId?: string;
}): PlayerCreditProfile {
  const { playerId, playerBalance, spaceOverrides, loans, excludeLoanId } = params;
  const pledgedSet = getActivePledgedSpaceIndexes(loans, excludeLoanId);

  let propertyEquity = 0;
  let buildingValue = 0;
  const ownedDeeds: PlayerOwnedDeedValue[] = [];

  for (const space of MONOPOLY_GLOBAL_SPACES) {
    if (!space.defaultDeed) continue;
    const rawOverride = spaceOverrides[space.index];
    const deed = resolveSpaceDeed(space, rawOverride as BoardSpaceOverride | undefined);
    if (!deed || deed.ownerId !== playerId) continue;
    if (deed.ownershipStatus !== 'owned' && deed.ownershipStatus !== 'mortgaged') continue;

    const isMortgaged = deed.ownershipStatus === 'mortgaged';
    const equityVal = Math.max(
      0,
      Math.round(isMortgaged ? deed.mortgageValue : deed.purchasePrice)
    );
    const houses = Math.max(0, Math.round(deed.houses || 0));
    const hasHotel = Boolean(deed.hasHotel);
    const houseCost = Math.max(0, Math.round(deed.houseCost || 0));
    const hotelCost = Math.max(0, Math.round(deed.hotelCost || houseCost));

    const bldgVal =
      houseCost > 0
        ? houses * houseCost + (hasHotel ? 4 * houseCost + hotelCost : 0)
        : 0;
    const bldgRefundVal = Math.floor(bldgVal * 0.5);

    propertyEquity += equityVal;
    buildingValue += bldgVal;

    ownedDeeds.push({
      spaceIndex: space.index,
      spaceId: space.id,
      propertyName: deed.propertyName,
      colorGroup: deed.colorGroup ?? space.colorGroup,
      isPropertyGroup: space.type === 'property',
      isMortgaged,
      houses,
      hasHotel,
      houseCost,
      hotelCost,
      equityValue: equityVal,
      buildingValue: bldgVal,
      buildingRefundValue: bldgRefundVal,
      totalValue: equityVal + bldgVal,
      isPledgedOnActiveLoan: pledgedSet.has(space.index),
    });
  }

  ownedDeeds.sort((a, b) => b.totalValue - a.totalValue || a.spaceIndex - b.spaceIndex);

  const cash = Math.max(0, Math.round(playerBalance));
  const weightedPropertyEquity = propertyEquity * 0.6;
  const weightedBuildingValue = buildingValue * 0.5;
  const weightedCash = cash * 0.2;
  const grossLimit = Math.floor(weightedPropertyEquity + weightedBuildingValue + weightedCash);

  let existingActiveBankDebt = 0;
  let pendingBankPrincipal = 0;

  for (const loan of loans) {
    if (loan.id === excludeLoanId) continue;
    if (loan.lenderId !== 'BANK' || loan.borrowerId !== playerId) continue;
    if (loan.status === 'active') {
      existingActiveBankDebt += Math.max(0, Math.round(loan.totalDue - loan.amountRepaid));
    } else if (loan.status === 'pending') {
      pendingBankPrincipal += Math.max(0, Math.round(loan.principal));
    }
  }

  const availableCredit = Math.max(
    0,
    grossLimit - existingActiveBankDebt - pendingBankPrincipal
  );

  return {
    cash,
    propertyEquity,
    buildingValue,
    weightedPropertyEquity: Math.round(weightedPropertyEquity),
    weightedBuildingValue: Math.round(weightedBuildingValue),
    weightedCash: Math.round(weightedCash),
    grossLimit,
    existingActiveBankDebt,
    pendingBankPrincipal,
    availableCredit,
    ownedDeeds,
  };
}

export function getRiskTierLabel(tier: BankLoanRiskTier): string {
  switch (tier) {
    case 'low':
      return t('riskTier.low');
    case 'moderate':
      return t('riskTier.moderate');
    case 'elevated':
      return t('riskTier.elevated');
    case 'high':
      return t('riskTier.high');
  }
}

export function calculateDynamicBankLoanQuote(params: {
  principal: number;
  termRounds: number;
  grossLimit: number;
  existingBankDebt: number;
  collateralValue: number;
}): BankLoanQuote {
  const principal = Math.max(0, Math.round(params.principal || 0));
  const termRounds = Math.max(
    MIN_LOAN_TERM_ROUNDS,
    Math.min(MAX_LOAN_TERM_ROUNDS, Math.round(params.termRounds || DEFAULT_LOAN_TERM_ROUNDS))
  );
  const grossLimit = Math.max(0, Math.round(params.grossLimit || 0));
  const existingBankDebt = Math.max(0, Math.round(params.existingBankDebt || 0));
  const collateralValue = Math.max(0, Math.round(params.collateralValue || 0));

  const utilizationRatio =
    grossLimit > 0 ? Math.min(2, (existingBankDebt + principal) / grossLimit) : 1;

  let riskTier: BankLoanRiskTier = 'low';
  let riskSurcharge = 0;

  if (utilizationRatio <= 0.35) {
    riskTier = 'low';
    riskSurcharge = 0;
  } else if (utilizationRatio <= 0.65) {
    riskTier = 'moderate';
    riskSurcharge = 4;
  } else if (utilizationRatio <= 0.85) {
    riskTier = 'elevated';
    riskSurcharge = 8;
  } else {
    riskTier = 'high';
    riskSurcharge = 12;
  }

  const baseRate = MIN_BANK_INTEREST_PERCENT;
  const roundSurcharge = Math.round((Math.min(12, termRounds) - 1) * 2);
  const collateralDiscount =
    principal > 0 && collateralValue >= principal ? 2 : 0;

  const rawRate = baseRate + riskSurcharge + roundSurcharge - collateralDiscount;
  const interestPercent = Math.max(
    MIN_BANK_INTEREST_PERCENT,
    Math.min(MAX_BANK_INTEREST_PERCENT, Math.round(rawRate))
  );
  const totalDue = Math.round(principal * (1 + interestPercent / 100));
  const coveragePercent =
    principal > 0 ? Math.min(999, Math.round((collateralValue / principal) * 100)) : 0;

  return {
    principal,
    termRounds,
    utilizationRatio,
    riskTier,
    riskTierLabel: getRiskTierLabel(riskTier),
    baseRate,
    riskSurcharge,
    roundSurcharge,
    collateralDiscount,
    collateralValue,
    coveragePercent,
    interestPercent,
    totalDue,
  };
}

/**
 * Default settlement & 50% color-group building liquidation planner.
 * Used identically for both Bank loans and player-to-player loans:
 * 1) Order borrower-owned deeds: pledged collateral first (highest value first), then unpledged.
 * 2) When any deed in a color group is slated for seizure, ALL borrower-owned houses/hotels
 *    in that entire color group must be sold back to the Bank at 50%.
 * 3) Apply the 50% building refund toward unpaid loan debt first; any surplus goes to the borrower.
 * 4) If the refund covers 100% of remaining debt, settle as repaid with 0 deeds seized.
 * 5) Otherwise, seize unimproved deeds (by equityValue) until post-refund debt is covered.
 * Iterates to a fixed point so newly touched color groups also liquidate consistently.
 */
export function planLoanDefaultSettlement(params: {
  remainingDue: number;
  collateralSpaceIndexes?: number[];
  ownedDeeds: PlayerOwnedDeedValue[];
}): LoanDefaultSettlementPlan {
  const remainingDue = Math.max(0, Math.round(params.remainingDue || 0));
  const collateralSet = new Set(
    Array.isArray(params.collateralSpaceIndexes) ? params.collateralSpaceIndexes : []
  );

  const pledged = params.ownedDeeds
    .filter((d) => collateralSet.has(d.spaceIndex))
    .sort((a, b) => b.totalValue - a.totalValue || a.spaceIndex - b.spaceIndex);

  const unpledged = params.ownedDeeds
    .filter((d) => !collateralSet.has(d.spaceIndex))
    .sort((a, b) => b.totalValue - a.totalValue || a.spaceIndex - b.spaceIndex);

  const ordered = [...pledged, ...unpledged];

  // Track which property color groups have buildings that borrower owns
  const groupsWithBuildings = new Set<PropertyColorGroup>();
  for (const d of params.ownedDeeds) {
    if (d.isPropertyGroup && d.colorGroup && d.buildingValue > 0 && (d.houses > 0 || d.hasHotel)) {
      groupsWithBuildings.add(d.colorGroup);
    }
  }

  const liquidatedGroups = new Set<PropertyColorGroup>();
  let liquidatedBuildingDeeds: PlayerOwnedDeedValue[] = [];
  let buildingRefundTotal = 0;
  let refundAppliedToDebt = 0;
  let refundPaidToBorrower = 0;
  let postRefundDebt = remainingDue;
  let seizedDeeds: PlayerOwnedDeedValue[] = [];
  let seizedTotal = 0;

  // Bounded fixed-point loop (at most one pass per color group + 1 final pass)
  for (let pass = 0; pass <= groupsWithBuildings.size + 1; pass += 1) {
    liquidatedBuildingDeeds = params.ownedDeeds
      .filter(
        (d) =>
          d.isPropertyGroup &&
          d.colorGroup &&
          liquidatedGroups.has(d.colorGroup) &&
          (d.houses > 0 || d.hasHotel)
      )
      .sort((a, b) => a.spaceIndex - b.spaceIndex);

    const totalRawBuildingValue = liquidatedBuildingDeeds.reduce(
      (sum, d) => sum + d.buildingValue,
      0
    );
    buildingRefundTotal = Math.floor(totalRawBuildingValue * 0.5);
    refundAppliedToDebt = Math.min(buildingRefundTotal, remainingDue);
    refundPaidToBorrower = Math.max(0, buildingRefundTotal - remainingDue);
    postRefundDebt = Math.max(0, remainingDue - refundAppliedToDebt);

    if (postRefundDebt === 0) {
      seizedDeeds = [];
      seizedTotal = 0;
      break;
    }

    seizedDeeds = [];
    seizedTotal = 0;
    const newlyTouchedGroups: PropertyColorGroup[] = [];

    for (const deed of ordered) {
      if (seizedTotal >= postRefundDebt) break;
      seizedDeeds.push(deed);
      // Once any deed in a developed color group is taken, buildings liquidate to Bank first,
      // so the seized deed itself transfers unimproved at equityValue.
      seizedTotal += deed.equityValue;
      if (
        deed.isPropertyGroup &&
        deed.colorGroup &&
        groupsWithBuildings.has(deed.colorGroup) &&
        !liquidatedGroups.has(deed.colorGroup)
      ) {
        newlyTouchedGroups.push(deed.colorGroup);
      }
    }

    if (newlyTouchedGroups.length === 0) {
      break;
    }
    for (const grp of newlyTouchedGroups) {
      liquidatedGroups.add(grp);
    }
  }

  return {
    liquidatedGroups: Array.from(liquidatedGroups),
    liquidatedBuildingDeeds,
    buildingRefundTotal,
    refundAppliedToDebt,
    refundPaidToBorrower,
    postRefundDebt,
    seizedDeeds,
    seizedTotal,
    shortfall: Math.max(0, postRefundDebt - seizedTotal),
    settledByBuildingRefund: remainingDue > 0 && postRefundDebt === 0,
  };
}
