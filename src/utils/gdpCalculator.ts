import { t, translate, type AppLanguage } from '../i18n/core';
import type { Player, RoomSettings, Transaction } from '../types/monopoly';
import { formatMoney } from './format';

export type GdpRegime = 'awaiting' | 'low' | 'steady' | 'high';
export type GdpGrowthTrend = 'awaiting' | 'accelerating' | 'stable' | 'cooling';

export interface TableGdpSummary {
  averageGdp: number;
  totalRoundsCompleted: number;
  roundPlayerCount: number;
  regime: GdpRegime;
  baselineGdp: number;
  previousAverageGdp: number | null;
  deltaPercent: number | null;
  growthRatePercent: number | null;
  baselineGrowthPercent: number | null;
  cumulativeAverageGdp: number;
  peakAverageGdp: number;
  growthTrend: GdpGrowthTrend;
}

export interface GdpNewsAlert {
  kind: 'high' | 'low';
  title: string;
  message: string;
  amount: number;
}

function getBaselineGdp(settings?: Partial<RoomSettings> | null): number {
  const passGo = Number(settings?.passGoAmount ?? 0);
  if (Number.isFinite(passGo) && passGo > 0) {
    return Math.max(100, Math.round(passGo));
  }
  const startingCash = Number(settings?.startingCash ?? 0);
  if (Number.isFinite(startingCash) && startingCash > 0) {
    return Math.max(100, Math.round(startingCash * 0.15));
  }
  return 200;
}

function classifyGdpRegime(
  averageGdp: number,
  roundPlayerCount: number,
  baselineGdp: number
): GdpRegime {
  if (roundPlayerCount <= 0) return 'awaiting';
  if (averageGdp >= Math.round(baselineGdp * 1.25)) return 'high';
  if (averageGdp <= Math.round(baselineGdp * 1.05)) return 'low';
  return 'steady';
}

function classifyGrowthTrend(
  roundPlayerCount: number,
  primaryGrowthRate: number | null
): GdpGrowthTrend {
  if (roundPlayerCount <= 0 || primaryGrowthRate === null) return 'awaiting';
  if (primaryGrowthRate >= 3) return 'accelerating';
  if (primaryGrowthRate <= -3) return 'cooling';
  return 'stable';
}

function isProductiveInflow(tx: Transaction): boolean {
  return (
    tx.type === 'pass_go' ||
    tx.type === 'peer_transfer' ||
    tx.type === 'bank_pay' ||
    tx.type === 'agreement_settle'
  );
}

export function formatGrowthRate(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return '—';
  const rounded = Math.round(rate * 10) / 10;
  if (Object.is(rounded, -0) || rounded === 0) return '0.0%';
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`;
}

/**
 * Computes whole-table round-based Average GDP and GDP growth rate across players
 * who have completed at least one full lap (Pass GO). Per-player values are strictly
 * internal and never surfaced individually.
 */
export function calculateTableGdp(
  players: Player[],
  transactions: Transaction[],
  settings?: Partial<RoomSettings> | null
): TableGdpSummary {
  const baselineGdp = getBaselineGdp(settings);

  // Order transactions chronologically ascending.
  // Because Firestore returns descending order, higher original index = older on ties.
  const chronological = transactions
    .map((tx, idx) => ({ tx, idx }))
    .sort((a, b) => {
      if (a.tx.createdAt !== b.tx.createdAt) {
        return a.tx.createdAt - b.tx.createdAt;
      }
      return b.idx - a.idx;
    })
    .map((entry) => entry.tx);

  const activePlayerIds = new Set(
    players.filter((p) => !p.isBankrupt).map((p) => p.id)
  );
  const allKnownPlayerIds = new Set(players.map((p) => p.id));

  const currentRoundOutput = new Map<string, number>();
  const latestRoundGdp = new Map<string, number>();
  const roundAverages: number[] = [];
  let totalRoundsCompleted = 0;
  let previousAverageGdp: number | null = null;

  const computeAverageFromMap = (): { avg: number; count: number } => {
    const values: number[] = [];
    for (const [playerId, roundVal] of latestRoundGdp.entries()) {
      if (activePlayerIds.size > 0) {
        if (activePlayerIds.has(playerId)) values.push(roundVal);
      } else if (allKnownPlayerIds.size > 0) {
        if (allKnownPlayerIds.has(playerId)) values.push(roundVal);
      } else {
        values.push(roundVal);
      }
    }
    if (values.length === 0) {
      return { avg: 0, count: 0 };
    }
    const sum = values.reduce((acc, v) => acc + v, 0);
    return {
      avg: Math.round(sum / values.length),
      count: values.length,
    };
  };

  for (const tx of chronological) {
    if (!tx.toId || tx.toId === 'BANK') continue;
    if (!isProductiveInflow(tx)) continue;

    const amount = Number.isFinite(tx.amount) ? Math.max(0, Math.round(tx.amount)) : 0;
    const accumulated = (currentRoundOutput.get(tx.toId) || 0) + amount;

    if (tx.type === 'pass_go') {
      const prior = computeAverageFromMap();
      if (prior.count > 0) {
        previousAverageGdp = prior.avg;
      }
      latestRoundGdp.set(tx.toId, accumulated);
      currentRoundOutput.set(tx.toId, 0);
      totalRoundsCompleted += 1;

      const updatedSnap = computeAverageFromMap();
      if (updatedSnap.count > 0) {
        roundAverages.push(updatedSnap.avg);
      }
    } else {
      currentRoundOutput.set(tx.toId, accumulated);
    }
  }

  const finalSnapshot = computeAverageFromMap();
  const regime = classifyGdpRegime(
    finalSnapshot.avg,
    finalSnapshot.count,
    baselineGdp
  );

  let deltaPercent: number | null = null;
  let growthRatePercent: number | null = null;
  if (previousAverageGdp !== null && previousAverageGdp > 0 && finalSnapshot.count > 0) {
    const rawPct = ((finalSnapshot.avg - previousAverageGdp) / previousAverageGdp) * 100;
    deltaPercent = Math.round(rawPct);
    growthRatePercent = Math.round(rawPct * 10) / 10;
  }

  const baselineGrowthPercent =
    finalSnapshot.count > 0 && baselineGdp > 0
      ? Math.round(((finalSnapshot.avg - baselineGdp) / baselineGdp) * 1000) / 10
      : null;

  const cumulativeAverageGdp =
    roundAverages.length > 0
      ? Math.round(roundAverages.reduce((acc, v) => acc + v, 0) / roundAverages.length)
      : finalSnapshot.avg;
  const peakAverageGdp =
    roundAverages.length > 0 ? Math.max(...roundAverages, finalSnapshot.avg) : finalSnapshot.avg;

  const growthTrend = classifyGrowthTrend(
    finalSnapshot.count,
    growthRatePercent ?? baselineGrowthPercent
  );

  return {
    averageGdp: finalSnapshot.avg,
    totalRoundsCompleted,
    roundPlayerCount: finalSnapshot.count,
    regime,
    baselineGdp,
    previousAverageGdp,
    deltaPercent,
    growthRatePercent,
    baselineGrowthPercent,
    cumulativeAverageGdp,
    peakAverageGdp,
    growthTrend,
  };
}

/**
 * Evaluates whether a completed round caused a notable High or Low GDP event
 * warranting a real-time notification and newspaper dispatch.
 */
export function evaluateGdpNewsAlert(
  prev: TableGdpSummary,
  next: TableGdpSummary,
  currencySymbol = '$'
): GdpNewsAlert | null {
  if (next.roundPlayerCount <= 0 || next.totalRoundsCompleted <= 0) {
    return null;
  }

  const formattedAvg = formatMoney(next.averageGdp, currencySymbol);
  const effectiveRate = next.growthRatePercent ?? next.baselineGrowthPercent;
  const rateLabel = effectiveRate !== null ? formatGrowthRate(effectiveRate) : null;

  const jumpedHigh =
    next.regime === 'high' &&
    (prev.regime !== 'high' ||
      prev.averageGdp === 0 ||
      next.averageGdp >= Math.round(prev.averageGdp * 1.1));
  const sharpRise =
    prev.averageGdp > 0 && next.averageGdp >= Math.round(prev.averageGdp * 1.15);

  if (jumpedHigh || sharpRise) {
    const pctText = rateLabel ? ` (${rateLabel} growth rate)` : '';
    return {
      kind: 'high',
      title: 'Higher GDP Report',
      message: `Table Average GDP surged to ${formattedAvg}${pctText} across ${next.totalRoundsCompleted} completed ${next.totalRoundsCompleted === 1 ? 'round' : 'rounds'}.`,
      amount: Math.min(100000000, Math.max(0, Math.round(next.averageGdp))),
    };
  }

  const droppedSharp =
    prev.averageGdp > 0 && next.averageGdp <= Math.round(prev.averageGdp * 0.85);
  const enteredLow =
    next.regime === 'low' &&
    (prev.averageGdp === 0 ||
      prev.regime !== 'low' ||
      next.averageGdp < prev.averageGdp);

  if (droppedSharp || enteredLow) {
    const pctText = rateLabel ? ` (${rateLabel} growth rate)` : '';
    return {
      kind: 'low',
      title: 'Low GDP Report',
      message: `Table Average GDP slowed to ${formattedAvg}${pctText} across ${next.totalRoundsCompleted} completed ${next.totalRoundsCompleted === 1 ? 'round' : 'rounds'}.`,
      amount: Math.min(100000000, Math.max(0, Math.round(next.averageGdp))),
    };
  }

  return null;
}

export function getGdpRegimeLabel(regime: GdpRegime, lang?: AppLanguage): string {
  const tr = lang ? (key: string) => translate(lang, key) : t;
  switch (regime) {
    case 'high':
      return tr('gdp.regimeHigh');
    case 'low':
      return tr('gdp.regimeLow');
    case 'steady':
      return tr('gdp.regimeSteady');
    case 'awaiting':
      return tr('gdp.regimeAwaiting');
  }
}

export function getGdpGrowthTrendLabel(trend: GdpGrowthTrend, lang?: AppLanguage): string {
  const tr = lang ? (key: string) => translate(lang, key) : t;
  switch (trend) {
    case 'accelerating':
      return tr('gdp.trendAccelerating');
    case 'cooling':
      return tr('gdp.trendCooling');
    case 'stable':
      return tr('gdp.trendStable');
    case 'awaiting':
      return tr('gdp.trendAwaiting');
  }
}
