import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Loan, LoanStatus } from '../../types/monopoly';
import { applyRoomEvent, clearRoomState, hydrateRoomState } from '../actions';

export type LoanFilter = 'all' | LoanStatus;

export interface LoansSliceState {
  items: Loan[];
  filterStatus: LoanFilter;
}

const initialState: LoansSliceState = {
  items: [],
  filterStatus: 'all',
};

const loansSlice = createSlice({
  name: 'loans',
  initialState,
  reducers: {
    setLoansList(state, action: PayloadAction<Loan[]>) {
      state.items = action.payload;
    },
    setLoanFilter(state, action: PayloadAction<LoanFilter>) {
      state.filterStatus = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateRoomState, (state, action) => {
        state.items = action.payload.loans;
      })
      .addCase(applyRoomEvent, (state, action) => {
        const loan = action.payload.loan;
        if (!loan) return;
        const idx = state.items.findIndex((item) => item.id === loan.id);
        if (idx >= 0) {
          state.items[idx] = loan;
        } else {
          state.items.unshift(loan);
        }
      })
      .addCase(clearRoomState, () => initialState);
  },
});

export const { setLoansList, setLoanFilter } = loansSlice.actions;
export default loansSlice.reducer;
