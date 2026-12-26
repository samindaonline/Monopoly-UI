import { MONOPOLY_GLOBAL_SPACES, resolveSpaceDeed } from '../config/monopolyBoardConfig';
import type { BankLoanRiskTier, BoardSpaceOverride, Loan } from '../types/monopoly';

export const MIN_LOAN_TERM_ROUNDS = 1;
export const MAX_LOAN_TERM_ROUNDS = 6;
export const DEFAULT_LOAN_TERM_ROUNDS = 3;

export const MIN_BANK_INTEREST_PERCENT = 10;
export const MAX_BANK_INTEREST_PERCENT = 35;
export const MAX_PLAYER_LOAN_RULES_LENGTH = 400;

export interface PlayerOwnedDeedValue {
  spaceIndex: number;
  spaceId: string;
  propertyName: string;
  isMortgaged: boolean;
  houses: number;
  hasHotel: boolean;
  equityValue: number;
  buildingValue: number;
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

export function getActivePledgedSpaceIndexes(
  loans: Loan[],
  excludeLoanId?: string
): Set<number> {
  const pledged = new Set<number>();
  for (const loan of loans) {
    if (loan.id === excludeLoanId) continue;
    if (loan.lenderId !== 'BANK') continue;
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

    propertyEquity += equityVal;
    buildingValue += bldgVal;

    ownedDeeds.push({
      spaceIndex: space.index,
      spaceId: space.id,
      propertyName: deed.propertyName,
      isMortgaged,
      houses,
      hasHotel,
      equityValue: equityVal,
      buildingValue: bldgVal,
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
      return 'Low Risk';
    case 'moderate':
      return 'Moderate Risk';
    case 'elevated':
      return 'Elevated Risk';
    case 'high':
      return 'High Risk';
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
  const roundSurcharge = Math.round((termRounds - 1) * 2.5);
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
 * Default seizure order:
 * 1) Pledged collateral deeds first (highest total value first)
 * 2) Remaining owned deeds (highest total value first)
 * Stops once seized value covers the unpaid balance due (or no deeds remain).
 */
export function planCollateralSeizure(params: {
  remainingDue: number;
  collateralSpaceIndexes?: number[];
  ownedDeeds: PlayerOwnedDeedValue[];
}): SeizurePlanResult {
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
  const seizedDeeds: PlayerOwnedDeedValue[] = [];
  let seizedTotal = 0;

  for (const deed of ordered) {
    if (seizedTotal >= remainingDue && remainingDue > 0) break;
    seizedDeeds.push(deed);
    seizedTotal += deed.totalValue;
  }

  return {
    seizedDeeds,
    seizedTotal,
    shortfall: Math.max(0, remainingDue - seizedTotal),
  };
}
