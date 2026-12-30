import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { RentRequest, Transaction } from '../../types/monopoly';
import { applyRoomEvent, clearRoomState, hydrateRoomState } from '../actions';

export type TransactionFilter =
  | 'all'
  | 'bank_payouts'
  | 'bank_collect'
  | 'peer_transfer'
  | 'loans'
  | 'agreements';

export interface TransactionsSliceState {
  items: Transaction[];
  rentRequests: RentRequest[];
  filterType: TransactionFilter;
  searchQuery: string;
}

const initialState: TransactionsSliceState = {
  items: [],
  rentRequests: [],
  filterType: 'all',
  searchQuery: '',
};

const transactionsSlice = createSlice({
  name: 'transactions',
  initialState,
  reducers: {
    setTransactionsList(state, action: PayloadAction<Transaction[]>) {
      state.items = action.payload;
    },
    setRentRequestsList(state, action: PayloadAction<RentRequest[]>) {
      state.rentRequests = action.payload;
    },
    setTransactionFilter(state, action: PayloadAction<TransactionFilter>) {
      state.filterType = action.payload;
    },
    setTransactionSearch(state, action: PayloadAction<string>) {
      state.searchQuery = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateRoomState, (state, action) => {
        state.items = action.payload.transactions;
      })
      .addCase(applyRoomEvent, (state, action) => {
        const tx = action.payload.transaction;
        if (!tx) return;
        if (state.items.some((existing) => existing.id === tx.id)) return;
        state.items.unshift(tx);
      })
      .addCase(clearRoomState, () => initialState);
  },
});

export const {
  setTransactionsList,
  setRentRequestsList,
  setTransactionFilter,
  setTransactionSearch,
} = transactionsSlice.actions;
export default transactionsSlice.reducer;
