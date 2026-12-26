import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { RoomNotification } from '../../types/monopoly';
import { applyRoomEvent, clearRoomState, hydrateRoomState } from '../actions';

export interface NotificationsSliceState {
  items: RoomNotification[];
  readIds: string[];
  toasts: RoomNotification[];
}

const initialState: NotificationsSliceState = {
  items: [],
  readIds: [],
  toasts: [],
};

const MAX_NOTIFICATIONS = 25;

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    setNotificationsList(state, action: PayloadAction<RoomNotification[]>) {
      state.items = action.payload.slice(0, MAX_NOTIFICATIONS);
    },
    pushToast(state, action: PayloadAction<RoomNotification>) {
      const ntf = action.payload;
      if (state.toasts.some((t) => t.id === ntf.id)) return;
      if (
        ntf.highlight ||
        ntf.category === 'bank_payout' ||
        ntf.category === 'transfer' ||
        ntf.category === 'loan' ||
        ntf.category === 'agreement' ||
        ntf.category === 'bank_collect'
      ) {
        state.toasts.unshift(ntf);
        state.toasts = state.toasts.slice(0, 3);
      }
    },
    markNotificationRead(state, action: PayloadAction<string>) {
      if (!state.readIds.includes(action.payload)) {
        state.readIds.push(action.payload);
      }
    },
    markAllNotificationsRead(state) {
      state.readIds = state.items.map((n) => n.id);
    },
    dismissToast(state, action: PayloadAction<string>) {
      state.toasts = state.toasts.filter((t) => t.id !== action.payload);
    },
    hydrateReadIds(state, action: PayloadAction<string[]>) {
      state.readIds = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateRoomState, (state, action) => {
        state.items = action.payload.notifications.slice(0, MAX_NOTIFICATIONS);
      })
      .addCase(applyRoomEvent, (state, action) => {
        const ntf = action.payload.notification;
        if (!ntf) return;
        if (state.items.some((existing) => existing.id === ntf.id)) return;
        state.items.unshift(ntf);
        if (state.items.length > MAX_NOTIFICATIONS) {
          state.items = state.items.slice(0, MAX_NOTIFICATIONS);
        }
        if (
          ntf.highlight ||
          ntf.category === 'bank_payout' ||
          ntf.category === 'transfer' ||
          ntf.category === 'loan' ||
          ntf.category === 'agreement'
        ) {
          state.toasts.unshift(ntf);
          state.toasts = state.toasts.slice(0, 3);
        }
      })
      .addCase(clearRoomState, () => initialState);
  },
});

export const {
  setNotificationsList,
  pushToast,
  markNotificationRead,
  markAllNotificationsRead,
  dismissToast,
  hydrateReadIds,
} = notificationsSlice.actions;
export default notificationsSlice.reducer;
