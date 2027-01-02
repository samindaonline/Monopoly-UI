import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { BankerTab, SidebarView } from '../../types/monopoly';
import { applyLanguage, getStoredLanguage, setLanguagePref, type AppLanguage } from '../../i18n/core';
import { isSoundEnabled, setSoundEnabledPref } from '../../utils/soundEffects';
import { applyTheme, getStoredTheme, setThemePref, type ThemeMode } from '../../utils/theme';
import { clearRoomState } from '../actions';

export type { ThemeMode };
export type RulesViewMode = 'si' | 'en' | 'both';
export type DiceDesign = 'rotating_numbers' | 'classic_2d';

const RULES_MODE_STORAGE_KEY = 'monovault_rules_lang_v1';
const DESKTOP_SIDEBAR_STORAGE_KEY = 'monivo_desktop_sidebar_collapsed_v1';
const DICE_DESIGN_STORAGE_KEY = 'monivo_dice_design_v1';

function getStoredDiceDesign(): DiceDesign {
  try {
    const val = localStorage.getItem(DICE_DESIGN_STORAGE_KEY);
    if (val === 'rotating_numbers' || val === 'classic_2d') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'rotating_numbers';
}

function setDiceDesignPref(design: DiceDesign): void {
  try {
    localStorage.setItem(DICE_DESIGN_STORAGE_KEY, design);
  } catch {
    // Ignore storage access errors
  }
}

function getStoredDesktopSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(DESKTOP_SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function setDesktopSidebarCollapsedPref(collapsed: boolean): void {
  try {
    localStorage.setItem(DESKTOP_SIDEBAR_STORAGE_KEY, collapsed ? 'true' : 'false');
  } catch {
    // Ignore storage access errors
  }
}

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
  desktopSidebarCollapsed: boolean;
  actionBannerError: string | null;
  decisionModalMinimized: boolean;
  auctionModalMinimized: boolean;
  soundEnabled: boolean;
  theme: ThemeMode;
  language: AppLanguage;
  rulesViewMode: RulesViewMode;
  diceDesign: DiceDesign;
}

const initialTheme = getStoredTheme();
applyTheme(initialTheme);
const initialLanguage = getStoredLanguage();
applyLanguage(initialLanguage);

const initialState: UiSliceState = {
  activeView: 'workspace',
  bankerTab: 'banker',
  notificationSidebarOpen: false,
  mobileSidebarOpen: false,
  desktopSidebarCollapsed: getStoredDesktopSidebarCollapsed(),
  actionBannerError: null,
  decisionModalMinimized: false,
  auctionModalMinimized: false,
  soundEnabled: isSoundEnabled(),
  theme: initialTheme,
  language: initialLanguage,
  rulesViewMode: getStoredRulesMode(),
  diceDesign: getStoredDiceDesign(),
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
    toggleDesktopSidebar(state, action: PayloadAction<boolean | undefined>) {
      const next =
        action.payload !== undefined ? action.payload : !state.desktopSidebarCollapsed;
      state.desktopSidebarCollapsed = next;
      setDesktopSidebarCollapsedPref(next);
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
    setLanguage(state, action: PayloadAction<AppLanguage>) {
      state.language = action.payload;
      setLanguagePref(action.payload);
    },
    setRulesViewMode(state, action: PayloadAction<RulesViewMode>) {
      state.rulesViewMode = action.payload;
      setRulesModePref(action.payload);
    },
    setDiceDesign(state, action: PayloadAction<DiceDesign>) {
      state.diceDesign = action.payload;
      setDiceDesignPref(action.payload);
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearRoomState, (state) => ({
      ...initialState,
      desktopSidebarCollapsed: state.desktopSidebarCollapsed,
      soundEnabled: state.soundEnabled,
      theme: state.theme,
      language: state.language,
      rulesViewMode: state.rulesViewMode,
      diceDesign: state.diceDesign,
    }));
  },
});

export const {
  setActiveView,
  setBankerTab,
  toggleNotificationSidebar,
  toggleMobileSidebar,
  toggleDesktopSidebar,
  setActionBannerError,
  setDecisionModalMinimized,
  setAuctionModalMinimized,
  toggleSoundEnabled,
  setTheme,
  setLanguage,
  setRulesViewMode,
  setDiceDesign,
} = uiSlice.actions;
export default uiSlice.reducer;
