import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { BankerTab, SidebarView } from '../../types/monopoly';
import { isSoundEnabled, setSoundEnabledPref } from '../../utils/soundEffects';
import { applyTheme, getStoredTheme, setThemePref, type ThemeMode } from '../../utils/theme';
import { clearRoomState } from '../actions';

export type RulesViewMode = 'si' | 'en' | 'both';

const RULES_MODE_STORAGE_KEY = 'monovault_rules_lang_v1';

function getStoredRulesMode(): RulesViewMode {
  try {
    const val = localStorage.getItem(RULES_MODE_STORAGE_KEY);
    if (val === 'si' || val === 'en' || val === 'both') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'si';
}

function setRulesModePref(mode: RulesViewMode): void {
  try {
    localStorage.setItem(RULES_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
}

export interface UiSliceState {
  activeView: SidebarView;
  bankerTab: BankerTab;
  notificationSidebarOpen: boolean;
  mobileSidebarOpen: boolean;
  actionBannerError: string | null;
  decisionModalMinimized: boolean;
  auctionModalMinimized: boolean;
  soundEnabled: boolean;
  theme: ThemeMode;
  rulesViewMode: RulesViewMode;
}

const initialTheme = getStoredTheme();
applyTheme(initialTheme);

const initialState: UiSliceState = {
  activeView: 'workspace',
  bankerTab: 'banker',
  notificationSidebarOpen: false,
  mobileSidebarOpen: false,
  actionBannerError: null,
  decisionModalMinimized: false,
  auctionModalMinimized: false,
  soundEnabled: isSoundEnabled(),
  theme: initialTheme,
  rulesViewMode: getStoredRulesMode(),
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
    setDecisionModalMinimized(state, action: PayloadAction<boolean>) {
      state.decisionModalMinimized = action.payload;
    },
    setAuctionModalMinimized(state, action: PayloadAction<boolean>) {
      state.auctionModalMinimized = action.payload;
    },
    toggleSoundEnabled(state, action: PayloadAction<boolean | undefined>) {
      const next = action.payload !== undefined ? action.payload : !state.soundEnabled;
      state.soundEnabled = next;
      setSoundEnabledPref(next);
    },
    setTheme(state, action: PayloadAction<ThemeMode>) {
      state.theme = action.payload;
      setThemePref(action.payload);
    },
    setRulesViewMode(state, action: PayloadAction<RulesViewMode>) {
      state.rulesViewMode = action.payload;
      setRulesModePref(action.payload);
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearRoomState, (state) => ({
      ...initialState,
      soundEnabled: state.soundEnabled,
      theme: state.theme,
      rulesViewMode: state.rulesViewMode,
    }));
  },
});

export const {
  setActiveView,
  setBankerTab,
  toggleNotificationSidebar,
  toggleMobileSidebar,
  setActionBannerError,
  setDecisionModalMinimized,
  setAuctionModalMinimized,
  toggleSoundEnabled,
  setTheme,
  setRulesViewMode,
} = uiSlice.actions;
export default uiSlice.reducer;
