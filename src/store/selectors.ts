import { createSelector } from '@reduxjs/toolkit';
import { calculateTableGdp, type GdpGrowthTrend, type GdpRegime } from '../utils/gdpCalculator';
import type { RootState } from './index';

const selectPlayers = (state: RootState) => state.room.players;
const selectSettings = (state: RootState) => state.room.settings;
const selectTotalCashInFlow = (state: RootState) => state.room.totalCashInFlow;
const selectTransactions = (state: RootState) => state.transactions.items;
const selectLoans = (state: RootState) => state.loans.items;

export interface PlayerPassGoStat {
  playerId: string;
  playerName: string;
  color: string;
  photoUrl?: string;
  isBanker: boolean;
  isBankrupt: boolean;
  count: number;
  totalAmount: number;
}

export interface EconomicStats {
  totalCashInFlow: number;
  playerCount: number;
  bankruptCount: number;
  totalBankPayouts: number;
  activeDebt: number;
  totalVolume: number;
  totalPassGoCount: number;
  totalPassGoAmount: number;
  averageGdp: number;
  gdpRegime: GdpRegime;
  gdpCompletedRounds: number;
  gdpDeltaPercent: number | null;
  gdpGrowthRatePercent: number | null;
  gdpBaselineGrowthPercent: number | null;
  gdpCumulativeAverage: number;
  gdpPeakAverage: number;
  gdpGrowthTrend: GdpGrowthTrend;
  gdpBaseline: number;
  passGoByPlayer: PlayerPassGoStat[];
}

export const selectEconomicStats = createSelector(
  [selectPlayers, selectSettings, selectTotalCashInFlow, selectTransactions, selectLoans],
  (players, settings, totalCashInFlow, transactions, loans): EconomicStats => {
    let bankruptCount = 0;

    for (const p of players) {
      if (p.isBankrupt) bankruptCount += 1;
    }

    let totalBankPayouts = 0;
    let totalVolume = 0;
    let totalPassGoCount = 0;
    let totalPassGoAmount = 0;
    const passGoMap = new Map<string, { count: number; totalAmount: number; name: string }>();

    for (const tx of transactions) {
      totalVolume += tx.amount;
      if (
        tx.type === 'bank_pay' ||
        tx.type === 'pass_go' ||
        (tx.type === 'loan_disburse' && tx.fromId === 'BANK')
      ) {
        totalBankPayouts += tx.amount;
      }
      if (tx.type === 'pass_go') {
        totalPassGoCount += 1;
        totalPassGoAmount += tx.amount;
        const prev = passGoMap.get(tx.toId);
        if (prev) {
          prev.count += 1;
          prev.totalAmount += tx.amount;
        } else {
          passGoMap.set(tx.toId, {
            count: 1,
            totalAmount: tx.amount,
            name: tx.toName || 'Player',
          });
        }
      }
    }

    const seenIds = new Set<string>();
    const passGoByPlayer: PlayerPassGoStat[] = players.map((p) => {
      seenIds.add(p.id);
      const entry = passGoMap.get(p.id);
      return {
        playerId: p.id,
        playerName: p.name,
        color: p.color,
        photoUrl: p.photoUrl,
        isBanker: p.isBanker,
        isBankrupt: p.isBankrupt,
        count: entry?.count ?? 0,
        totalAmount: entry?.totalAmount ?? 0,
      };
    });

    // Preserve Pass GO totals if any recipient left the room mid-game
    for (const [id, entry] of passGoMap.entries()) {
      if (seenIds.has(id)) continue;
      passGoByPlayer.push({
        playerId: id,
        playerName: `${entry.name} (Left)`,
        color: '#64748B',
        isBanker: false,
        isBankrupt: false,
        count: entry.count,
        totalAmount: entry.totalAmount,
      });
    }

    passGoByPlayer.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.totalAmount !== a.totalAmount) return b.totalAmount - a.totalAmount;
      return a.playerName.localeCompare(b.playerName);
    });

    let activeDebt = 0;
    for (const loan of loans) {
      if (loan.status === 'active') {
        activeDebt += Math.max(0, loan.totalDue - loan.amountRepaid);
      }
    }

    const tableGdp = calculateTableGdp(players, transactions, settings);

    return {
      totalCashInFlow,
      playerCount: players.length,
      bankruptCount,
      totalBankPayouts,
      activeDebt,
      totalVolume,
      totalPassGoCount,
      totalPassGoAmount,
      averageGdp: tableGdp.averageGdp,
      gdpRegime: tableGdp.regime,
      gdpCompletedRounds: tableGdp.totalRoundsCompleted,
      gdpDeltaPercent: tableGdp.deltaPercent,
      gdpGrowthRatePercent: tableGdp.growthRatePercent,
      gdpBaselineGrowthPercent: tableGdp.baselineGrowthPercent,
      gdpCumulativeAverage: tableGdp.cumulativeAverageGdp,
      gdpPeakAverage: tableGdp.peakAverageGdp,
      gdpGrowthTrend: tableGdp.growthTrend,
      gdpBaseline: tableGdp.baselineGdp,
      passGoByPlayer,
    };
  }
);
