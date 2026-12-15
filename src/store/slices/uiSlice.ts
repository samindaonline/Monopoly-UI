import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { BankerTab, SidebarView } from '../../types/monopoly';
import { isSoundEnabled, setSoundEnabledPref } from '../../utils/soundEffects';
import { clearRoomState } from '../actions';

export interface UiSliceState {
  activeView: SidebarView;
  bankerTab: BankerTab;
  notificationSidebarOpen: boolean;
  mobileSidebarOpen: boolean;
  actionBannerError: string | null;
  soundEnabled: boolean;
}

const initialState: UiSliceState = {
  activeView: 'workspace',
  bankerTab: 'banker',
  notificationSidebarOpen: false,
  mobileSidebarOpen: false,
  actionBannerError: null,
  soundEnabled: isSoundEnabled(),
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
    toggleSoundEnabled(state, action: PayloadAction<boolean | undefined>) {
      const next = action.payload !== undefined ? action.payload : !state.soundEnabled;
      state.soundEnabled = next;
      setSoundEnabledPref(next);
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearRoomState, (state) => ({
      ...initialState,
      soundEnabled: state.soundEnabled,
    }));
  },
});

export const {
  setActiveView,
  setBankerTab,
  toggleNotificationSidebar,
  toggleMobileSidebar,
  setActionBannerError,
  toggleSoundEnabled,
} = uiSlice.actions;
export default uiSlice.reducer;
