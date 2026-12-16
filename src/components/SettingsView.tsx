import {
  Check,
  Landmark,
  Moon,
  Settings2,
  Sliders,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setTheme, toggleSoundEnabled } from '../store/slices/uiSlice';
import { playSoundToggleConfirm } from '../utils/soundEffects';
import { ModernSelect } from './ModernSelect';

export function SettingsView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const soundEnabled = useAppSelector((s) => s.ui.soundEnabled);
  const theme = useAppSelector((s) => s.ui.theme);

  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  const [tableName, setTableName] = useState(room.settings?.name || '');
  const [currencySymbol, setCurrencySymbol] = useState(room.settings?.currencySymbol || '$');
  const [passGoAmount, setPassGoAmount] = useState(String(room.settings?.passGoAmount ?? 200));
  const [startingCash, setStartingCash] = useState(String(room.settings?.startingCash ?? 1500));
  const [unlimitedBank, setUnlimitedBank] = useState(room.settings?.unlimitedBank ?? true);
  const [bankBalance, setBankBalance] = useState(String(room.bankBalance ?? 20580));

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setTableName(room.settings?.name || '');
    setCurrencySymbol(room.settings?.currencySymbol || '$');
    setPassGoAmount(String(room.settings?.passGoAmount ?? 200));
    setStartingCash(String(room.settings?.startingCash ?? 1500));
    setUnlimitedBank(room.settings?.unlimitedBank ?? true);
    setBankBalance(String(room.bankBalance ?? 20580));
  }, [
    room.settings?.name,
    room.settings?.currencySymbol,
    room.settings?.passGoAmount,
    room.settings?.startingCash,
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

  return (
    <div className="max-w-2xl space-y-5">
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

      {/* Banker-Only Table Banking Settings & Danger Zone */}
      {isBanker && (
        <>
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
                  Configure Pass GO payouts, currency, starting cash, and bank reserve.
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
        </>
      )}
    </div>
  );
}
