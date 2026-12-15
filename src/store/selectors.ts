import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from './index';

const selectPlayers = (state: RootState) => state.room.players;
const selectTotalCashInFlow = (state: RootState) => state.room.totalCashInFlow;
const selectTransactions = (state: RootState) => state.transactions.items;
const selectLoans = (state: RootState) => state.loans.items;

export interface EconomicStats {
  totalCashInFlow: number;
  playerCount: number;
  bankruptCount: number;
  totalBankPayouts: number;
  activeDebt: number;
  totalVolume: number;
}

export const selectEconomicStats = createSelector(
  [selectPlayers, selectTotalCashInFlow, selectTransactions, selectLoans],
  (players, totalCashInFlow, transactions, loans): EconomicStats => {
    let bankruptCount = 0;

    for (const p of players) {
      if (p.isBankrupt) bankruptCount += 1;
    }

    let totalBankPayouts = 0;
    let totalVolume = 0;

    for (const tx of transactions) {
      totalVolume += tx.amount;
      if (
        tx.type === 'bank_pay' ||
        tx.type === 'pass_go' ||
        (tx.type === 'loan_disburse' && tx.fromId === 'BANK')
      ) {
        totalBankPayouts += tx.amount;
      }
    }

    let activeDebt = 0;
    for (const loan of loans) {
      if (loan.status === 'active') {
        activeDebt += Math.max(0, loan.totalDue - loan.amountRepaid);
      }
    }

    return {
      totalCashInFlow,
      playerCount: players.length,
      bankruptCount,
      totalBankPayouts,
      activeDebt,
      totalVolume,
    };
  }
);
