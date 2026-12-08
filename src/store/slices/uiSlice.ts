import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { BankerTab, SidebarView } from '../../types/monopoly';
import { clearRoomState } from '../actions';

export interface UiSliceState {
  activeView: SidebarView;
  bankerTab: BankerTab;
  notificationSidebarOpen: boolean;
  mobileSidebarOpen: boolean;
  actionBannerError: string | null;
}

const initialState: UiSliceState = {
  activeView: 'workspace',
  bankerTab: 'banker',
  notificationSidebarOpen: false,
  mobileSidebarOpen: false,
  actionBannerError: null,
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setActiveView(state, action: PayloadAction<SidebarView>) {
      state.activeView = action.payload;
      state.mobileSidebarOpen = false;
    },
    setBankerTab(state, action: PayloadAction<BankerTab>) {
      state.bankerTab = action.payload;
    },
    toggleNotificationSidebar(state, action: PayloadAction<boolean | undefined>) {
      state.notificationSidebarOpen =
        action.payload !== undefined ? action.payload : !state.notificationSidebarOpen;
      if (state.notificationSidebarOpen) {
        state.mobileSidebarOpen = false;
      }
    },
    toggleMobileSidebar(state, action: PayloadAction<boolean | undefined>) {
      state.mobileSidebarOpen =
        action.payload !== undefined ? action.payload : !state.mobileSidebarOpen;
      if (state.mobileSidebarOpen) {
        state.notificationSidebarOpen = false;
      }
    },
    setActionBannerError(state, action: PayloadAction<string | null>) {
      state.actionBannerError = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearRoomState, () => initialState);
  },
});

export const {
  setActiveView,
  setBankerTab,
  toggleNotificationSidebar,
  toggleMobileSidebar,
  setActionBannerError,
} = uiSlice.actions;
export default uiSlice.reducer;
