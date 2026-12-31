import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Agreement } from '../../types/monopoly';
import { applyRoomEvent, clearRoomState, hydrateRoomState } from '../actions';

export type AgreementFilter = 'all' | 'proposed' | 'active' | 'settled';

export interface AgreementsSliceState {
  items: Agreement[];
  filterStatus: AgreementFilter;
}

const initialState: AgreementsSliceState = {
  items: [],
  filterStatus: 'all',
};

const isVisibleTrade = (ag: Agreement): boolean =>
  ag.status !== 'declined' && ag.status !== 'voided';

const agreementsSlice = createSlice({
  name: 'agreements',
  initialState,
  reducers: {
    setAgreementsList(state, action: PayloadAction<Agreement[]>) {
      state.items = action.payload.filter(isVisibleTrade);
    },
    setAgreementFilter(state, action: PayloadAction<AgreementFilter>) {
      state.filterStatus = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateRoomState, (state, action) => {
        state.items = action.payload.agreements.filter(isVisibleTrade);
      })
      .addCase(applyRoomEvent, (state, action) => {
        const agreement = action.payload.agreement;
        if (!agreement) return;
        const idx = state.items.findIndex((item) => item.id === agreement.id);
        if (!isVisibleTrade(agreement)) {
          if (idx >= 0) state.items.splice(idx, 1);
          return;
        }
        if (idx >= 0) {
          state.items[idx] = agreement;
        } else {
          state.items.unshift(agreement);
        }
      })
      .addCase(clearRoomState, () => initialState);
  },
});

export const { setAgreementsList, setAgreementFilter } = agreementsSlice.actions;
export default agreementsSlice.reducer;
