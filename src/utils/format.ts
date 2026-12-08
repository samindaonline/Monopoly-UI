import { MONOPOLY_BILLS } from '../types/monopoly';

export function formatMoney(amount: number, currencySymbol = '$'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const prefix = safe < 0 ? '-' : '';
  return `${prefix}${currencySymbol}${Math.abs(safe).toLocaleString()}`;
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
