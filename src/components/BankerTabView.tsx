import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Crown,
  Flag,
  Landmark,
  Settings2,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setActiveView } from '../store/slices/uiSlice';
import type { Player } from '../types/monopoly';
import { formatMoney } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';

const QUICK_AMOUNTS = [20, 50, 100, 200, 500];

export function BankerTabView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const currency = room.settings?.currencySymbol || '$';
  const passGoAmount = room.settings?.passGoAmount ?? 200;

  const [direction, setDirection] = useState<'pay' | 'collect'>('pay');
  const [targetPlayerId, setTargetPlayerId] = useState<string>(room.players[0]?.id || '');
  const [amountInput, setAmountInput] = useState<string>('200');
  const [noteInput, setNoteInput] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const [managedPlayer, setManagedPlayer] = useState<Player | null>(null);
  const [adjustBalanceInput, setAdjustBalanceInput] = useState<string>('');

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!room.players.some((p) => p.id === targetPlayerId) && room.players[0]) {
      setTargetPlayerId(room.players[0].id);
    }
  }, [room.players, targetPlayerId]);

  const openManagePlayer = (player: Player) => {
    setManagedPlayer(player);
    setAdjustBalanceInput(player.id === room.currentPlayerId ? String(player.balance ?? 0) : '');
  };

  const handleBankAction = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.round(Number(amountInput));
    if (!targetPlayerId || !Number.isFinite(amount) || amount <= 0 || submitting) return;

    setSubmitting(true);
    try {
      const ok =
        direction === 'pay'
          ? await roomService.bankPay({
              toPlayerId: targetPlayerId,
              amount,
              note: noteInput.trim() || 'Bank payout',
            })
          : await roomService.bankCollect({
              fromPlayerId: targetPlayerId,
              amount,
              note: noteInput.trim() || 'Collected by Bank',
            });
      if (ok) {
        setNoteInput('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAdd = (delta: number) => {
    const current = Math.max(0, Math.round(Number(amountInput) || 0));
    setAmountInput(String(current + delta));
  };

  const handlePassGo = (playerId: string) => {
    void roomService.bankPassGo(playerId);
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

  const selectedPlayer = room.players.find((p) => p.id === targetPlayerId) || null;
  const parsedAmount = Math.round(Number(amountInput) || 0);

  return (
    <div className="space-y-5">
      {/* Minimal Vault Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
            <Landmark size={21} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-400 dark:text-slate-500 truncate">
              Bank Vault · GO{' '}
              <span className="font-num font-semibold text-emerald-600 dark:text-emerald-400">
                {formatMoney(passGoAmount, currency)}
              </span>
            </p>
            <p className="font-num text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              {room.settings?.unlimitedBank
                ? 'Unlimited'
                : formatMoney(room.bankBalance, currency)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => dispatch(setActiveView('settings'))}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Settings2 size={16} />
            <span>Settings</span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-xs sm:text-sm font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            title="Delete room and clear data"
          >
            <Trash2 size={16} />
            <span>Delete Room</span>
          </motion.button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Bank Pay / Collect Console */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-4 relative">
            <button
              type="button"
              onClick={() => setDirection('pay')}
              className={`relative min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap z-10 ${
                direction === 'pay'
                  ? 'text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {direction === 'pay' && (
                <motion.span
                  layoutId="bank-dir-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  className="absolute inset-0 rounded-lg bg-emerald-600 -z-10"
                />
              )}
              <ArrowUpRight size={16} />
              Pay
            </button>
            <button
              type="button"
              onClick={() => setDirection('collect')}
              className={`relative min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap z-10 ${
                direction === 'collect'
                  ? 'text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {direction === 'collect' && (
                <motion.span
                  layoutId="bank-dir-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  className="absolute inset-0 rounded-lg bg-rose-600 -z-10"
                />
              )}
              <ArrowDownLeft size={16} />
              Collect
            </button>
          </div>

          <form onSubmit={handleBankAction} className="space-y-4">
            <div>
              <span className="block text-xs font-semibold text-slate-400 dark:text-slate-500 mb-2">
                Player
              </span>
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                {room.players.map((p) => {
                  const active = p.id === targetPlayerId;
                  return (
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      key={p.id}
                      type="button"
                      onClick={() => setTargetPlayerId(p.id)}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-colors ${
                        active
                          ? direction === 'pay'
                            ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50'
                            : 'border-rose-500 bg-rose-50/80 dark:bg-rose-950/50'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <PlayerAvatar
                        name={p.name}
                        color={p.color}
                        photoUrl={p.photoUrl}
                        size="sm"
                        isBanker={p.isBanker}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                          {p.isBanker ? 'Banker' : 'Player'}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  className="text-xs font-semibold text-slate-400 dark:text-slate-500"
                  htmlFor="bank-amount"
                >
                  Amount
                </label>
                <button
                  type="button"
                  onClick={() => setAmountInput('0')}
                  className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Clear
                </button>
              </div>
              <input
                id="bank-amount"
                type="number"
                inputMode="numeric"
                min={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[50px] px-4 py-2.5 text-2xl font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                required
              />

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-2.5">
                {QUICK_AMOUNTS.map((amt) => (
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    key={amt}
                    type="button"
                    onClick={() => handleQuickAdd(amt)}
                    className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300 font-num text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    +{currency}
                    {amt}
                  </motion.button>
                ))}
              </div>
            </div>

            <div>
              <input
                id="bank-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Note (optional)"
                maxLength={80}
                className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <motion.button
              whileTap={{ scale: 0.985 }}
              type="submit"
              disabled={!selectedPlayer || parsedAmount <= 0 || submitting}
              className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-white font-semibold text-sm sm:text-base transition-colors disabled:opacity-50 font-num ${
                direction === 'pay'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {submitting
                ? 'Processing...'
                : direction === 'pay'
                  ? `Pay ${formatMoney(parsedAmount, currency)} to ${selectedPlayer?.name || 'Player'}`
                  : `Collect ${formatMoney(parsedAmount, currency)} from ${selectedPlayer?.name || 'Player'}`}
            </motion.button>
          </form>
        </section>

        {/* Minimal Player Roster (Private Balances Hidden) */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Players
            </h2>
            <span className="font-num text-xs font-semibold text-slate-400 dark:text-slate-500">
              {room.players.length} at table
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {room.players.map((player) => (
              <div
                key={player.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    name={player.name}
                    color={player.color}
                    photoUrl={player.photoUrl}
                    size="md"
                    isBanker={player.isBanker}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                      {player.name}
                      {player.id === room.currentPlayerId ? ' (You)' : ''}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {player.isBanker ? 'Banker' : 'Player'}
                      {player.isBankrupt ? ' · Bankrupt' : ''}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center justify-end gap-2">
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    onClick={() => handlePassGo(player.id)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-num font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Flag size={14} />
                    +{formatMoney(passGoAmount, currency)}
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    onClick={() => openManagePlayer(player)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm inline-flex items-center justify-center transition-colors whitespace-nowrap shrink-0"
                  >
                    Manage
                  </motion.button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Manage Player Sheet */}
      <AnimatePresence>
        {managedPlayer && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => setManagedPlayer(null)}
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 max-h-[90vh] overflow-y-auto"
            >
              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    name={managedPlayer.name}
                    color={managedPlayer.color}
                    photoUrl={managedPlayer.photoUrl}
                    size="md"
                    isBanker={managedPlayer.isBanker}
                  />
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 truncate">
                      {managedPlayer.name}
                    </h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {managedPlayer.isBanker ? 'Banker' : 'Player'}
                      {managedPlayer.id === room.currentPlayerId && (
                        <>
                          {' · '}
                          <span className="font-num font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatMoney(managedPlayer.balance ?? 0, currency)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setManagedPlayer(null)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (adjustBalanceInput === '') return;
                  void roomService.managePlayer({
                    targetPlayerId: managedPlayer.id,
                    action: 'set_balance',
                    amount: Math.max(0, Number(adjustBalanceInput) || 0),
                  });
                  setManagedPlayer(null);
                }}
                className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800"
              >
                <label
                  className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
                  htmlFor="adjust-balance"
                >
                  Set Balance
                </label>
                <div className="flex gap-2">
                  <input
                    id="adjust-balance"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={adjustBalanceInput}
                    onChange={(e) => setAdjustBalanceInput(e.target.value)}
                    placeholder="Enter amount"
                    className="flex-1 min-h-[44px] px-3.5 py-2 text-lg font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={adjustBalanceInput === ''}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    Apply
                  </button>
                </div>
              </form>

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    void roomService.managePlayer({
                      targetPlayerId: managedPlayer.id,
                      action: 'toggle_bankrupt',
                    });
                    setManagedPlayer(null);
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-2.5 transition-colors"
                >
                  {managedPlayer.isBankrupt ? (
                    <>
                      <UserCheck size={17} className="text-emerald-600 dark:text-emerald-400" />
                      Restore Player
                    </>
                  ) : (
                    <>
                      <Ban size={17} className="text-amber-600 dark:text-amber-400" />
                      Mark Bankrupt
                    </>
                  )}
                </button>

                {!managedPlayer.isBanker && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void roomService.managePlayer({
                          targetPlayerId: managedPlayer.id,
                          action: 'transfer_banker',
                        });
                        setManagedPlayer(null);
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-2.5 transition-colors"
                    >
                      <Crown size={17} className="text-emerald-600 dark:text-emerald-400" />
                      Make Banker
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        void roomService.managePlayer({
                          targetPlayerId: managedPlayer.id,
                          action: 'remove_player',
                        });
                        setManagedPlayer(null);
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-sm font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-2.5 transition-colors"
                    >
                      <UserX size={17} />
                      Remove Player
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4"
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
    </div>
  );
}
