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

export interface DevelopmentLabels {
  unitSingular: string;
  unitPlural: string;
  majorSingular: string;
  majorPlural: string;
  hasCustomUnit: boolean;
  hasCustomMajor: boolean;
}

export function getDevelopmentLabels(
  settings?: Partial<RoomSettings> | null,
  fallbacks?: {
    unitSingular?: string;
    unitPlural?: string;
    majorSingular?: string;
    majorPlural?: string;
  }
): DevelopmentLabels {
  const rawUnitS = settings?.developmentUnitSingular?.trim();
  const rawUnitP = settings?.developmentUnitPlural?.trim();
  const rawMajorS = settings?.developmentMajorSingular?.trim();
  const rawMajorP = settings?.developmentMajorPlural?.trim();
  return {
    unitSingular: rawUnitS || fallbacks?.unitSingular || 'House',
    unitPlural: rawUnitP || (rawUnitS ? `${rawUnitS}s` : fallbacks?.unitPlural || 'Houses'),
    majorSingular: rawMajorS || fallbacks?.majorSingular || 'Hotel',
    majorPlural: rawMajorP || (rawMajorS ? `${rawMajorS}s` : fallbacks?.majorPlural || 'Hotels'),
    hasCustomUnit: Boolean(rawUnitS || rawUnitP),
    hasCustomMajor: Boolean(rawMajorS || rawMajorP),
  };
}

export function applyCustomDevLabels(text: string, labels: DevelopmentLabels): string {
  if (!text || (!labels.hasCustomUnit && !labels.hasCustomMajor)) return text;
  let out = text;
  if (labels.hasCustomUnit) {
    out = out
      .replace(/\bHouses\b/g, labels.unitPlural)
      .replace(/\bhouses\b/g, labels.unitPlural.toLowerCase())
      .replace(/\bHouse\b/g, labels.unitSingular)
      .replace(/\bhouse\b/g, labels.unitSingular.toLowerCase());
  }
  if (labels.hasCustomMajor) {
    out = out
      .replace(/\bHotels\b/g, labels.majorPlural)
      .replace(/\bhotels\b/g, labels.majorPlural.toLowerCase())
      .replace(/\bHotel\b/g, labels.majorSingular)
      .replace(/\bhotel\b/g, labels.majorSingular.toLowerCase());
  }
  return out;
}

export function formatDevelopmentCount(
  count: number,
  kind: 'unit' | 'major',
  labels: DevelopmentLabels
): string {
  const safe = Math.max(0, Math.round(count));
  if (kind === 'major') {
    return `${safe} ${safe === 1 ? labels.majorSingular : labels.majorPlural}`;
  }
  return `${safe} ${safe === 1 ? labels.unitSingular : labels.unitPlural}`;
}

export function formatDevelopmentCompact(
  houses: number,
  hasHotel: boolean,
  labels: DevelopmentLabels
): string {
  if (hasHotel) {
    return `1 ${labels.majorSingular}`;
  }
  const safeHouses = Math.max(0, Math.round(houses));
  if (!labels.hasCustomUnit) {
    return `${safeHouses}H`;
  }
  return `${safeHouses} ${safeHouses === 1 ? labels.unitSingular : labels.unitPlural}`;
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

const SINHALA_UNICODE_RE = /[\u0D80-\u0DFF]/;

export function containsSinhalaText(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.length > 0 && SINHALA_UNICODE_RE.test(value);
}

export function hasSinhalaBoardTheme(params: {
  language?: string;
  settings?: Partial<RoomSettings> | null;
  spaceOverrides?: Record<number, { name?: string; groupName?: string }>;
  customCards?: Array<{ title?: string; description?: string }>;
}): boolean {
  if (params.language === 'si') return true;
  const s = params.settings;
  if (
    s &&
    (containsSinhalaText(s.boardName) ||
      containsSinhalaText(s.edition) ||
      containsSinhalaText(s.themeName) ||
      containsSinhalaText(s.name) ||
      containsSinhalaText(s.newspaperName) ||
      containsSinhalaText(s.chanceDeckName) ||
      containsSinhalaText(s.communityChestDeckName) ||
      containsSinhalaText(s.developmentUnitSingular) ||
      containsSinhalaText(s.developmentUnitPlural) ||
      containsSinhalaText(s.developmentMajorSingular) ||
      containsSinhalaText(s.developmentMajorPlural))
  ) {
    return true;
  }
  if (params.spaceOverrides) {
    for (const ov of Object.values(params.spaceOverrides)) {
      if (containsSinhalaText(ov?.name) || containsSinhalaText(ov?.groupName)) {
        return true;
      }
    }
  }
  if (params.customCards) {
    for (const card of params.customCards) {
      if (containsSinhalaText(card?.title) || containsSinhalaText(card?.description)) {
        return true;
      }
    }
  }
  return false;
}
