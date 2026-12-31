import { t } from '../i18n/core';
import {
  DEFAULT_JAIL_BAIL_FINE,
  DEFAULT_MORTGAGE_DEFAULT_ROUNDS,
  MAX_JAIL_ATTEMPTS,
  MAX_MORTGAGE_DEFAULT_ROUNDS,
  MONOPOLY_BILLS,
  type RoomSettings,
} from '../types/monopoly';

export function getJailBailFine(settings?: Partial<RoomSettings> | null): number {
  const raw = settings?.jailBailFine;
  if (raw === undefined || raw === null || !Number.isFinite(Number(raw))) {
    return DEFAULT_JAIL_BAIL_FINE;
  }
  return Math.max(0, Math.min(100000, Math.round(Number(raw))));
}

export function getMortgageDefaultRounds(settings?: Partial<RoomSettings> | null): number {
  const raw = settings?.mortgageDefaultRounds;
  if (raw === undefined || raw === null || !Number.isFinite(Number(raw))) {
    return DEFAULT_MORTGAGE_DEFAULT_ROUNDS;
  }
  return Math.max(0, Math.min(MAX_MORTGAGE_DEFAULT_ROUNDS, Math.round(Number(raw))));
}

export function formatMortgageCountdown(
  mortgageDefaultRounds: number,
  roundsRemaining?: number | null
): string | null {
  if (mortgageDefaultRounds <= 0) return null;
  const effective =
    typeof roundsRemaining === 'number' && Number.isFinite(roundsRemaining)
      ? Math.max(0, Math.min(mortgageDefaultRounds, Math.round(roundsRemaining)))
      : mortgageDefaultRounds;
  if (effective <= 0) return t('format.defaultsNextTurn');
  if (effective === 1) return t('format.defaultInOneRound');
  return t('format.defaultInRounds', { count: effective });
}

export function formatLoanDefaultCountdown(
  roundsRemaining?: number | null
): string | null {
  if (roundsRemaining === undefined || roundsRemaining === null || !Number.isFinite(roundsRemaining)) {
    return null;
  }
  const effective = Math.max(0, Math.round(roundsRemaining));
  if (effective <= 0) return t('format.defaultsNextTurn');
  if (effective === 1) return t('format.defaultInOneRound');
  return t('format.defaultInRounds', { count: effective });
}

export function formatTileRoundsShort(rounds: number): string {
  const safe = Math.max(0, Math.round(rounds));
  return t('format.roundsShort', { count: safe });
}

export function clampJailAttempts(value: unknown): number {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(MAX_JAIL_ATTEMPTS, Math.round(num)));
}

export function formatMoney(amount: number, currencySymbol = 'LKR'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const prefix = safe < 0 ? '-' : '';
  const sep = currencySymbol.length > 1 ? ' ' : '';
  return `${prefix}${currencySymbol}${sep}${Math.abs(safe).toLocaleString()}`;
}

export function formatTimeShort(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function calculateBillBreakdown(amount: number): Array<{ denom: number; count: number }> {
  let remaining = Math.max(0, Math.floor(amount));
  const result: Array<{ denom: number; count: number }> = [];
  for (const denom of MONOPOLY_BILLS) {
    const count = Math.floor(remaining / denom);
    remaining -= count * denom;
    result.push({ denom, count });
  }
  return result;
}
