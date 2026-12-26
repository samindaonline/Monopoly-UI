import {
  Check,
  Edit3,
  HandCoins,
  Landmark,
  Layers,
  LayoutGrid,
  MapPin,
  Moon,
  Search,
  Settings2,
  Sliders,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import {
  COLOR_GROUP_META,
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setActiveView, setTheme, toggleSoundEnabled } from '../store/slices/uiSlice';
import type { PropertyColorGroup } from '../types/monopoly';
import { formatMoney, getJailBailFine } from '../utils/format';
import { playSoundToggleConfirm } from '../utils/soundEffects';
import { CardDeckManagerModal } from './BoardCardModal';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { DeedCardModal } from './DeedCardModal';
import { ModernSelect } from './ModernSelect';

const SPACE_GROUP_FILTERS: Array<{ id: 'all' | 'deeds' | 'special' | PropertyColorGroup; label: string }> = [
  { id: 'all', label: 'All 40 Spaces' },
  { id: 'deeds', label: 'All Title Deeds (28)' },
  { id: 'special', label: 'Special, Cards & Tax (12)' },
  { id: 'brown', label: 'Brown' },
  { id: 'light_blue', label: 'Light Blue' },
  { id: 'pink', label: 'Purple' },
  { id: 'orange', label: 'Orange' },
  { id: 'red', label: 'Red' },
  { id: 'yellow', label: 'Yellow' },
  { id: 'green', label: 'Green' },
  { id: 'dark_blue', label: 'Dark Blue' },
  { id: 'railroad', label: 'Airports' },
  { id: 'utility', label: 'Utilities' },
];

export function SettingsView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const customCards = useAppSelector((s) => s.board.customCards);
  const soundEnabled = useAppSelector((s) => s.ui.soundEnabled);
  const theme = useAppSelector((s) => s.ui.theme);

  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  const [tableName, setTableName] = useState(room.settings?.name || '');
  const [currencySymbol, setCurrencySymbol] = useState(room.settings?.currencySymbol || 'LKR');
  const [passGoAmount, setPassGoAmount] = useState(String(room.settings?.passGoAmount ?? 2000));
  const [startingCash, setStartingCash] = useState(String(room.settings?.startingCash ?? 15000));
  const [jailBailFine, setJailBailFine] = useState(String(getJailBailFine(room.settings)));
  const [unlimitedBank, setUnlimitedBank] = useState(room.settings?.unlimitedBank ?? true);
  const [bankBalance, setBankBalance] = useState(String(room.bankBalance ?? 205800));

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [togglingBoard, setTogglingBoard] = useState(false);
  const [togglingLoans, setTogglingLoans] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Banker-only property & deck configuration state
  const [spaceSearch, setSpaceSearch] = useState('');
  const [spaceFilter, setSpaceFilter] = useState<'all' | 'deeds' | 'special' | PropertyColorGroup>('all');
  const [editingSpaceIndex, setEditingSpaceIndex] = useState<number | null>(null);
  const [cardManagerOpen, setCardManagerOpen] = useState(false);

  useEffect(() => {
    setTableName(room.settings?.name || '');
    setCurrencySymbol(room.settings?.currencySymbol || 'LKR');
    setPassGoAmount(String(room.settings?.passGoAmount ?? 2000));
    setStartingCash(String(room.settings?.startingCash ?? 15000));
    setJailBailFine(String(getJailBailFine(room.settings)));
    setUnlimitedBank(room.settings?.unlimitedBank ?? true);
    setBankBalance(String(room.bankBalance ?? 205800));
  }, [
    room.settings?.name,
    room.settings?.currencySymbol,
    room.settings?.passGoAmount,
    room.settings?.startingCash,
    room.settings?.jailBailFine,
    room.settings?.unlimitedBank,
    room.bankBalance,
  ]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    dispatch(toggleSoundEnabled(next));
    if (next) {
      playSoundToggleConfirm();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !isBanker) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      const ok = await roomService.updateSettings({
        name: tableName.trim(),
        currencySymbol,
        passGoAmount: Math.max(0, Number(passGoAmount) || 0),
        startingCash: Math.max(0, Number(startingCash) || 0),
        jailBailFine: Math.max(0, Math.min(100000, Math.round(Number(jailBailFine) || 0))),
        unlimitedBank,
        bankBalance: unlimitedBank ? undefined : Math.max(0, Number(bankBalance) || 0),
      });
      if (ok) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2400);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoom = async () => {
    setDeleting(true);
    try {
      await roomService.deleteRoomAndClearStore();
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const currency = room.settings?.currencySymbol || '$';

  const configuredSpaces = useMemo(() => {
    return MONOPOLY_GLOBAL_SPACES.map((space) => {
      const override = spaceOverrides[space.index];
      const deed = resolveSpaceDeed(space, override);
      const displayName = deed?.propertyName || override?.name?.trim() || space.name;
      const configStatus = deed?.configStatus || override?.configStatus || space.configStatus;
      return { space, override, deed, displayName, configStatus };
    });
  }, [spaceOverrides]);

  const configuredCount = useMemo(
    () => configuredSpaces.filter((entry) => entry.configStatus === 'configured').length,
    [configuredSpaces]
  );

  const filteredConfigSpaces = useMemo(() => {
    const query = spaceSearch.trim().toLowerCase();
    return configuredSpaces.filter(({ space, deed, displayName }) => {
      if (spaceFilter === 'deeds' && !deed) return false;
      if (spaceFilter === 'special' && Boolean(deed)) return false;
      if (
        spaceFilter !== 'all' &&
        spaceFilter !== 'deeds' &&
        spaceFilter !== 'special' &&
        deed?.colorGroup !== spaceFilter
      ) {
        return false;
      }
      if (!query) return true;
      const groupLabel = deed ? COLOR_GROUP_META[deed.colorGroup].label.toLowerCase() : '';
      return (
        displayName.toLowerCase().includes(query) ||
        (space.subtitle || '').toLowerCase().includes(query) ||
        space.type.replace(/_/g, ' ').includes(query) ||
        groupLabel.includes(query) ||
        String(space.index) === query
      );
    });
  }, [configuredSpaces, spaceFilter, spaceSearch]);

  const editingSpace =
    editingSpaceIndex !== null ? MONOPOLY_GLOBAL_SPACES[editingSpaceIndex] : null;
  const editingDeed = editingSpace
    ? resolveSpaceDeed(editingSpace, spaceOverrides[editingSpace.index])
    : null;

  const customChanceCount = customCards.filter((c) => c.deck === 'chance').length;
  const customChestCount = customCards.filter((c) => c.deck === 'community_chest').length;
  const chanceCardCount = customChanceCount > 0 ? customChanceCount : DEFAULT_CHANCE_CARDS.length;
  const chestCardCount = customChestCount > 0 ? customChestCount : DEFAULT_COMMUNITY_CHEST_CARDS.length;

  return (
    <div className="max-w-3xl space-y-5">
      {/* User Preferences (Available to all players + Banker) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-blue-600 text-white inline-flex items-center justify-center shrink-0">
            <Sliders size={19} />
          </span>
          <div>
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
              User Settings
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Personalize theme appearance and sound effects on this device.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {/* Light / Dark Mode Selector */}
          <div className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Appearance
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Switch between light and dark interface themes.
              </p>
            </div>

            <div
              role="group"
              aria-label="Theme mode"
              className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0 w-full sm:w-52"
            >
              <button
                type="button"
                onClick={() => dispatch(setTheme('light'))}
                aria-pressed={theme === 'light'}
                className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Sun size={15} />
                <span>Light</span>
              </button>

              <button
                type="button"
                onClick={() => dispatch(setTheme('dark'))}
                aria-pressed={theme === 'dark'}
                className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  theme === 'dark'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Moon size={15} />
                <span>Dark</span>
              </button>
            </div>
          </div>

          {/* Sound Effects Switch */}
          <div className="pt-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition-colors ${
                  soundEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                }`}
              >
                {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Sound Effects &amp; Tones
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Play chimes when receiving cash, QR scans, and table alerts.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              onClick={handleToggleSound}
              className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                soundEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <motion.span
                layout
                transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                className={`block h-6 w-6 rounded-full bg-white shadow-xs ${
                  soundEnabled ? 'ml-6' : 'ml-0'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Banker-Only Table Banking Settings, Board Activation & Danger Zone */}
      {isBanker && (
        <>
          <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                <LayoutGrid size={19} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                  Monopoly Global Edition Board
                </h2>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  {room.boardEnabled
                    ? 'Board mode is active. Every player in this room can view the Monopoly Board in the sidebar.'
                    : 'Disabled by default. Enable to reveal the 40-space Monopoly Board, dice, and cards for all players.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {room.boardEnabled && (
                <button
                  type="button"
                  onClick={() => dispatch(setActiveView('board'))}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Open Board
                </button>
              )}
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={togglingBoard}
                onClick={async () => {
                  setTogglingBoard(true);
                  try {
                    const next = !room.boardEnabled;
                    const ok = await roomService.setBoardEnabled(next);
                    if (ok && next) {
                      dispatch(setActiveView('board'));
                    }
                  } finally {
                    setTogglingBoard(false);
                  }
                }}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                  room.boardEnabled
                    ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {togglingBoard
                  ? 'Updating...'
                  : room.boardEnabled
                    ? 'Disable Monopoly Board'
                    : 'Enable Monopoly Board'}
              </motion.button>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
                <HandCoins size={19} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                  Loans &amp; Credit Desk
                </h2>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  {room.loansEnabled
                    ? 'Loans are enabled. Every player can apply for dynamic Bank loans or player loans with agreed rules.'
                    : 'Disabled by default. Hidden from the sidebar for all users including the Banker until enabled.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {room.loansEnabled && (
                <button
                  type="button"
                  onClick={() => dispatch(setActiveView('loans'))}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Open Loans
                </button>
              )}
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={togglingLoans}
                onClick={async () => {
                  setTogglingLoans(true);
                  try {
                    const next = !room.loansEnabled;
                    const ok = await roomService.setLoansEnabled(next);
                    if (ok && next) {
                      dispatch(setActiveView('loans'));
                    }
                  } finally {
                    setTogglingLoans(false);
                  }
                }}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                  room.loansEnabled
                    ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : 'bg-amber-500 hover:bg-amber-600 text-white'
                }`}
              >
                {togglingLoans
                  ? 'Updating...'
                  : room.loansEnabled
                    ? 'Disable Loans'
                    : 'Enable Loans'}
              </motion.button>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-3 mb-5">
              <span className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 text-white inline-flex items-center justify-center shrink-0">
                <Settings2 size={19} />
              </span>
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                  Table Banking Settings
                </h2>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Configure Pass GO payouts, Jail bail fine, currency, starting cash, and bank reserve.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label
                  className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                  htmlFor="settings-table-name"
                >
                  Table Name
                </label>
                <input
                  id="settings-table-name"
                  type="text"
                  value={tableName}
                  onChange={(e) => setTableName(e.target.value)}
                  maxLength={40}
                  required
                  className="w-full min-h-[46px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="settings-currency"
                  >
                    Currency
                  </label>
                  <ModernSelect
                    id="settings-currency"
                    accent="emerald"
                    sheetTitle="Select Currency"
                    value={currencySymbol}
                    onChange={setCurrencySymbol}
                    options={[
                      { value: 'LKR', label: 'Sri Lankan Rupee', triggerLabel: 'LKR', badge: 'LKR' },
                      { value: '$', label: 'US Dollar', triggerLabel: 'USD', badge: '$' },
                      { value: '£', label: 'British Pound', triggerLabel: 'GBP', badge: '£' },
                      { value: '€', label: 'Euro', triggerLabel: 'EUR', badge: '€' },
                      { value: 'M', label: 'Monopoly Cash', triggerLabel: 'M', badge: 'M' },
                    ]}
                  />
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="settings-pass-go"
                  >
                    Pass GO
                  </label>
                  <input
                    id="settings-pass-go"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={passGoAmount}
                    onChange={(e) => setPassGoAmount(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="settings-start-cash"
                  >
                    Start Cash
                  </label>
                  <input
                    id="settings-start-cash"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={startingCash}
                    onChange={(e) => setStartingCash(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="settings-jail-fine"
                  >
                    Jail Bail Fine
                  </label>
                  <input
                    id="settings-jail-fine"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100000}
                    value={jailBailFine}
                    onChange={(e) => setJailBailFine(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Unlimited Bank Reserve
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      Allow the Bank to pay out without a fixed vault cap.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={unlimitedBank}
                    onChange={(e) => setUnlimitedBank(e.target.checked)}
                    className="w-5 h-5 accent-emerald-600 rounded shrink-0"
                  />
                </label>

                {!unlimitedBank && (
                  <div>
                    <label
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                      htmlFor="settings-bank-reserve"
                    >
                      Bank Reserve ({currencySymbol})
                    </label>
                    <div className="relative">
                      <Landmark
                        size={16}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                      />
                      <input
                        id="settings-bank-reserve"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={bankBalance}
                        onChange={(e) => setBankBalance(e.target.value)}
                        className="w-full min-h-[46px] pl-10 pr-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <AnimatePresence>
                  {savedNotice ? (
                    <motion.span
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                    >
                      <Check size={15} />
                      Settings updated
                    </motion.span>
                  ) : (
                    <span />
                  )}
                </AnimatePresence>

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={saving}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {saving ? 'Saving...' : 'Save Settings'}
                </motion.button>
              </div>
            </form>
          </section>

          {/* Banker-Only Property & Board Space Configuration */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
                  <MapPin size={19} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                    Property &amp; Board Space Configuration
                  </h2>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                    Edit property names, purchase prices, mortgages, rents, house/hotel costs, and board space labels.
                  </p>
                </div>
              </div>

              <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-num font-bold text-slate-700 dark:text-slate-200 self-start sm:self-center shrink-0">
                {configuredCount} / {MONOPOLY_GLOBAL_SPACES.length} Configured
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                />
                <input
                  type="text"
                  value={spaceSearch}
                  onChange={(e) => setSpaceSearch(e.target.value)}
                  placeholder="Search space #0–39, city, transit, or group..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="sm:w-52 shrink-0">
                <ModernSelect
                  size="sm"
                  align="right"
                  sheetTitle="Filter Board Spaces"
                  searchPlaceholder="Search groups..."
                  value={spaceFilter}
                  onChange={(val) =>
                    setSpaceFilter(
                      val as 'all' | 'deeds' | 'special' | PropertyColorGroup
                    )
                  }
                  options={SPACE_GROUP_FILTERS.map((opt) => {
                    const isColorGroup =
                      opt.id !== 'all' && opt.id !== 'deeds' && opt.id !== 'special';
                    return {
                      value: opt.id,
                      label: opt.label,
                      icon: isColorGroup ? (
                        <span
                          className="w-3 h-3 rounded-full ring-1 ring-black/10 shrink-0"
                          style={{
                            backgroundColor:
                              COLOR_GROUP_META[opt.id as PropertyColorGroup].hex,
                          }}
                        />
                      ) : opt.id === 'all' ? (
                        <span className="w-3 h-3 rounded-full bg-gradient-to-tr from-emerald-500 via-sky-500 to-amber-500 ring-1 ring-black/10 shrink-0" />
                      ) : undefined,
                    };
                  })}
                />
              </div>
            </div>

            {filteredConfigSpaces.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No board spaces match your search or filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto scrollbar-thin-clean pr-1">
                {filteredConfigSpaces.map(({ space, deed, displayName, configStatus }) => {
                  const groupMeta = deed ? COLOR_GROUP_META[deed.colorGroup] : null;
                  const isConfigured = configStatus === 'configured';
                  const priceLabel = deed
                    ? isConfigured || deed.purchasePrice > 0
                      ? formatMoney(deed.purchasePrice, currency)
                      : 'Placeholder'
                    : space.type.replace(/_/g, ' ');

                  return (
                    <button
                      key={space.id}
                      type="button"
                      onClick={() => setEditingSpaceIndex(space.index)}
                      className="text-left rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:bg-white dark:hover:bg-slate-800/70 hover:border-slate-300 dark:hover:border-slate-700 p-3 flex items-center gap-3 transition-colors group"
                    >
                      <div className="relative shrink-0">
                        <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 inline-flex items-center justify-center">
                          <BoardSpaceIllustration space={space} size={26} />
                        </span>
                        {groupMeta && (
                          <span
                            style={{ backgroundColor: groupMeta.hex }}
                            className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900"
                            title={groupMeta.label}
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
                            #{space.index}
                          </span>
                          <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {displayName}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[11px] font-num font-semibold text-slate-500 dark:text-slate-400 capitalize truncate">
                            {deed ? `${groupMeta?.label} · ${priceLabel}` : priceLabel}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              isConfigured
                                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {isConfigured ? 'Configured' : 'Placeholder'}
                          </span>
                        </div>
                      </div>

                      <span className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 inline-flex items-center justify-center shrink-0 transition-colors">
                        <Edit3 size={14} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Banker-Only Chance & Community Chest Deck Configuration */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-600 text-white inline-flex items-center justify-center shrink-0">
                <Layers size={19} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                  Chance &amp; Community Chest Decks
                </h2>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  Configure custom Chance ({chanceCardCount}) and Community Chest ({chestCardCount}) cards drawn on the board.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCardManagerOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Layers size={15} className="text-amber-400" />
              Manage Card Decks
            </button>
          </section>

          {/* Danger Zone: Delete Room & Clear Data */}
          <section className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                Delete Room &amp; Clear Data
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Permanently erase room{' '}
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {room.code}
                </span>
                , all players, transactions, loans, agreements, and local store data.
              </p>
            </div>

            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 size={16} />
              Delete Room &amp; Clear
            </motion.button>
          </section>

          {/* Delete Room Confirmation Modal */}
          <AnimatePresence>
            {confirmDeleteOpen && (
              <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
                  onClick={() => !deleting && setConfirmDeleteOpen(false)}
                  aria-hidden="true"
                />
                <motion.div
                  initial={{ opacity: 0, y: 24, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 20, scale: 0.97 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-6 sm:p-6 pb-safe space-y-4"
                >
                  <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
                  <div className="flex items-start gap-3">
                    <span className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center shrink-0">
                      <Trash2 size={20} />
                    </span>
                    <div>
                      <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                        Delete Room &amp; Clear Data?
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        All players, transactions, loans, agreements, and notifications in room{' '}
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {room.code}
                        </span>{' '}
                        will be permanently deleted from Firebase and cleared from the store.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      Cancel
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      disabled={deleting}
                      onClick={handleDeleteRoom}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                    >
                      {deleting ? 'Deleting...' : 'Delete Room & Clear'}
                    </motion.button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* Banker Settings Modals for Property & Card Deck Configuration */}
          <DeedCardModal
            open={editingSpace !== null}
            onClose={() => setEditingSpaceIndex(null)}
            space={editingSpace}
            deed={editingDeed}
            override={editingSpace ? spaceOverrides[editingSpace.index] : undefined}
            currencySymbol={currency}
            players={room.players}
            isBanker={isBanker}
            allowEdit={true}
          />

          <CardDeckManagerModal
            open={cardManagerOpen}
            onClose={() => setCardManagerOpen(false)}
            customCards={customCards}
          />
        </>
      )}
    </div>
  );
}
