import {
  DEFAULT_JAIL_BAIL_FINE,
  MAX_JAIL_ATTEMPTS,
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
