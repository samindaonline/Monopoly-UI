import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Dices,
  Flag,
  KeyRound,
  Landmark,
  LayoutGrid,
  Lock,
  ReceiptText,
  Settings2,
  Unlock,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import { setActiveView, setBankerTab } from '../store/slices/uiSlice';
import { MAX_JAIL_ATTEMPTS, type Player } from '../types/monopoly';
import { clampJailAttempts, formatMoney, getJailBailFine } from '../utils/format';
import { BankDeedStack } from './BankDeedStack';
import { PlayerAvatar } from './PlayerAvatar';

const QUICK_AMOUNTS = [100, 250, 500, 1000, 2000];
const BANK_REQUEST_REASONS: Array<{ value: string; labelKey: string }> = [
  { value: 'Tax', labelKey: 'bank.reasonTax' },
  { value: 'Fine', labelKey: 'bank.reasonFine' },
  { value: 'Fee', labelKey: 'bank.reasonFee' },
  { value: 'Building Repair', labelKey: 'bank.reasonRepair' },
];

export function BankerTabView() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const rentRequests = useAppSelector((s) => s.transactions.rentRequests);
  const currency = room.settings?.currencySymbol || '$';
  const passGoAmount = room.settings?.passGoAmount ?? 2000;
  const jailBailFine = getJailBailFine(room.settings);

  const [direction, setDirection] = useState<'pay' | 'collect' | 'request'>('pay');
  const [targetPlayerId, setTargetPlayerId] = useState<string>('');
  const [requestAllPlayers, setRequestAllPlayers] = useState<boolean>(false);
  const [amountInput, setAmountInput] = useState<string>('');
  const [reasonInput, setReasonInput] = useState<string>('Tax');
  const [noteInput, setNoteInput] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const [managedPlayerId, setManagedPlayerId] = useState<string | null>(null);
  const [adjustBalanceInput, setAdjustBalanceInput] = useState<string>('');
  const [decliningReqId, setDecliningReqId] = useState<string | null>(null);

  const managedPlayer = managedPlayerId
    ? room.players.find((p) => p.id === managedPlayerId) || null
    : null;

  useEffect(() => {
    if (targetPlayerId !== '' && !room.players.some((p) => p.id === targetPlayerId)) {
      setTargetPlayerId('');
    }
  }, [room.players, targetPlayerId]);

  useEffect(() => {
    if (managedPlayerId && !room.players.some((p) => p.id === managedPlayerId)) {
      setManagedPlayerId(null);
    }
  }, [room.players, managedPlayerId]);

  const openManagePlayer = (player: Player) => {
    setManagedPlayerId(player.id);
    setAdjustBalanceInput(player.id === room.currentPlayerId ? String(player.balance ?? 0) : '');
  };

  const handleBankAction = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.round(Number(amountInput));
    if (!Number.isFinite(amount) || amount <= 0 || submitting) return;

    if (direction === 'request') {
      const targetIds = requestAllPlayers
        ? room.players
            .filter((p) => !p.isBankrupt && p.id !== room.currentPlayerId)
            .map((p) => p.id)
        : targetPlayerId
          ? [targetPlayerId]
          : [];
      if (targetIds.length === 0) return;
      setSubmitting(true);
      try {
        const ok = await roomService.sendBankPaymentRequest({
          toIds: targetIds,
          amount,
          reason: reasonInput.trim() || 'Bank payment',
          note: noteInput.trim(),
        });
        if (ok) {
          setTargetPlayerId('');
          setRequestAllPlayers(false);
          setAmountInput('');
          setNoteInput('');
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!targetPlayerId) return;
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
        setTargetPlayerId('');
        setAmountInput('');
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
    void roomService.bankPassGo(playerId).catch(() => {});
  };

  const handleToggleJail = (player: Player) => {
    void roomService
      .managePlayer({
        targetPlayerId: player.id,
        action: player.inJail ? 'release_from_jail' : 'send_to_jail',
      })
      .catch(() => {});
  };

  const handleMarkJailAttempt = (player: Player, markIndex: number) => {
    const current = clampJailAttempts(player.jailAttempts);
    const next = current === markIndex ? markIndex - 1 : markIndex;
    void roomService
      .managePlayer({
        targetPlayerId: player.id,
        action: 'set_jail_attempts',
        amount: Math.max(0, Math.min(MAX_JAIL_ATTEMPTS, next)),
      })
      .catch(() => {});
  };

  const handleDeclineAnyRequest = async (requestId: string) => {
    setDecliningReqId(requestId);
    try {
      await roomService.declineRentRequest(requestId);
    } finally {
      setDecliningReqId(null);
    }
  };

  const activeRequestTargets = room.players.filter(
    (p) => !p.isBankrupt && p.id !== room.currentPlayerId
  );
  const allPendingRequests = rentRequests.filter((r) => r.status === 'pending');
  const openBankRequestsCount = allPendingRequests.filter(
    (r) => r.requestType === 'bank_payment' || r.fromId === 'BANK'
  ).length;
  const selectedPlayer = room.players.find((p) => p.id === targetPlayerId) || null;
  const parsedAmount = Math.round(Number(amountInput) || 0);
  const jailedCount = room.players.filter((p) => Boolean(p.inJail)).length;
  const chipSep = currency.length > 1 ? ' ' : '';
  const canSubmitRequest =
    direction === 'request' &&
    parsedAmount > 0 &&
    !submitting &&
    (requestAllPlayers ? activeRequestTargets.length > 0 : Boolean(selectedPlayer && !selectedPlayer.isBankrupt));

  return (
    <div className="space-y-5">
      {/* Bank Vault Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
            <Landmark size={21} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-400 dark:text-slate-500 truncate">
              {t('bank.vaultLabel')} · GO{' '}
              <span className="font-num font-semibold text-emerald-600 dark:text-emerald-400">
                {formatMoney(passGoAmount, currency)}
              </span>
            </p>
            <p className="font-num text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              {room.settings?.unlimitedBank
                ? t('bank.unlimited')
                : formatMoney(room.bankBalance, currency)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {room.boardEnabled && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => dispatch(setActiveView('board'))}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <LayoutGrid size={16} />
              <span>{t('bank.openBoard')}</span>
            </motion.button>
          )}
          {!room.boardEnabled && room.diceEnabled && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => dispatch(setActiveView('dice'))}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Dices size={16} />
              <span>{t('bank.openDice')}</span>
            </motion.button>
          )}

          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => dispatch(setActiveView('settings'))}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Settings2 size={16} />
            <span>{t('nav.settings')}</span>
          </motion.button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Bank Pay / Collect / Request Payment Console */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-4 relative">
            <button
              type="button"
              onClick={() => {
                setDirection('pay');
                setRequestAllPlayers(false);
              }}
              className={`relative min-h-[44px] px-2 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap z-10 ${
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
              <ArrowUpRight size={15} />
              {t('bank.tabPay')}
            </button>
            <button
              type="button"
              onClick={() => {
                setDirection('collect');
                setRequestAllPlayers(false);
              }}
              className={`relative min-h-[44px] px-2 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap z-10 ${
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
              <ArrowDownLeft size={15} />
              {t('bank.tabCollect')}
            </button>
            <button
              type="button"
              onClick={() => setDirection('request')}
              className={`relative min-h-[44px] px-2 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap z-10 ${
                direction === 'request'
                  ? 'text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {direction === 'request' && (
                <motion.span
                  layoutId="bank-dir-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  className="absolute inset-0 rounded-lg bg-amber-400 -z-10"
                />
              )}
              <ReceiptText size={15} />
              {t('bank.tabRequest')}
            </button>
          </div>

          <form onSubmit={handleBankAction} className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                  {direction === 'request' ? t('bank.requestFrom') : t('common.player')}
                </span>
                {direction === 'request' && activeRequestTargets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !requestAllPlayers;
                      setRequestAllPlayers(next);
                      if (next) setTargetPlayerId('');
                    }}
                    className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                      requestAllPlayers
                        ? 'border-amber-500 bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Users size={13} />
                    {t('bank.allPlayersCount', { count: activeRequestTargets.length })}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                {(direction === 'request' ? activeRequestTargets : room.players).map((p) => {
                  const active = !requestAllPlayers && p.id === targetPlayerId;
                  return (
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setRequestAllPlayers(false);
                        setTargetPlayerId(p.id);
                      }}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-colors ${
                        active
                          ? direction === 'pay'
                            ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50'
                            : direction === 'collect'
                              ? 'border-rose-500 bg-rose-50/80 dark:bg-rose-950/50'
                              : 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/50'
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
                          {p.isBanker ? t('common.banker') : t('common.player')}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
              {direction === 'request' && activeRequestTargets.length === 0 && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {t('bank.noOtherActivePlayers')}
                </p>
              )}
            </div>

            <div>
              <label
                className="block text-xs font-semibold text-slate-400 dark:text-slate-500 mb-1.5"
                htmlFor="bank-amount"
              >
                {t('common.amount')}
              </label>
              <div className="relative">
                <input
                  id="bank-amount"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder="0"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full min-h-[52px] pl-4 pr-12 py-2.5 text-2xl font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  required
                />
                <AnimatePresence>
                  {amountInput !== '' && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      whileTap={{ scale: 0.9 }}
                      transition={{ duration: 0.14 }}
                      type="button"
                      onClick={() => setAmountInput('')}
                      aria-label={t('bank.clearAmount')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg bg-slate-200/80 dark:bg-slate-700/80 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-slate-600 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-300 inline-flex items-center justify-center transition-colors"
                    >
                      <X size={18} />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-2 mt-2.5">
                {QUICK_AMOUNTS.map((amt) => (
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    key={amt}
                    type="button"
                    onClick={() => handleQuickAdd(amt)}
                    className={`min-h-[44px] px-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-num text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors ${
                      direction === 'pay'
                        ? 'hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300'
                        : direction === 'collect'
                          ? 'hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-300'
                          : 'hover:bg-amber-50 dark:hover:bg-amber-950/60 hover:text-amber-700 dark:hover:text-amber-300'
                    }`}
                  >
                    +{currency}
                    {chipSep}
                    {amt}
                  </motion.button>
                ))}
              </div>
            </div>

            {direction === 'request' && (
              <div className="space-y-2">
                <label
                  htmlFor="bank-request-reason"
                  className="block text-xs font-semibold text-slate-400 dark:text-slate-500"
                >
                  {t('bank.reasonLabel')}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {BANK_REQUEST_REASONS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setReasonInput(preset.value)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        reasonInput.trim().toLowerCase() === preset.value.toLowerCase()
                          ? 'border-amber-500 bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {t(preset.labelKey)}
                    </button>
                  ))}
                </div>
                <input
                  id="bank-request-reason"
                  type="text"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder={t('bank.reasonPlaceholder')}
                  maxLength={48}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
                />
              </div>
            )}

            <div>
              <input
                id="bank-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={t('bank.noteOptional')}
                maxLength={direction === 'request' ? 120 : 80}
                className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <motion.button
              whileTap={{ scale: 0.985 }}
              type="submit"
              disabled={
                direction === 'request'
                  ? !canSubmitRequest
                  : !selectedPlayer || parsedAmount <= 0 || submitting
              }
              className={`w-full min-h-[48px] px-4 py-3 rounded-xl font-semibold text-sm sm:text-base transition-colors disabled:opacity-50 font-num ${
                direction === 'pay'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : direction === 'collect'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
              }`}
            >
              {submitting
                ? t('bank.processing')
                : direction === 'request'
                  ? requestAllPlayers
                    ? t('bank.requestFromManyBtn', {
                        amount: formatMoney(parsedAmount, currency),
                        count: activeRequestTargets.length,
                      })
                    : !selectedPlayer
                      ? t('bank.selectPlayerToRequest')
                      : t('bank.requestFromOneBtn', {
                          amount: formatMoney(parsedAmount, currency),
                          name: selectedPlayer.name,
                        })
                  : !selectedPlayer
                    ? direction === 'pay'
                      ? t('bank.selectPlayerToPay')
                      : t('bank.selectPlayerToCollect')
                    : direction === 'pay'
                      ? t('bank.payToBtn', {
                          amount: formatMoney(parsedAmount, currency),
                          name: selectedPlayer.name,
                        })
                      : t('bank.collectFromBtn', {
                          amount: formatMoney(parsedAmount, currency),
                          name: selectedPlayer.name,
                        })}
            </motion.button>

            {direction === 'request' && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {openBankRequestsCount > 0
                    ? openBankRequestsCount === 1
                      ? t('bank.openBankReqCount', { count: openBankRequestsCount })
                      : t('bank.openBankReqCountPlural', { count: openBankRequestsCount })
                    : t('bank.appearsInPending')}
                </span>
                <button
                  type="button"
                  onClick={() => dispatch(setBankerTab('money'))}
                  className="font-semibold text-amber-700 dark:text-amber-300 hover:underline whitespace-nowrap"
                >
                  {t('bank.viewPendingRequests')}
                </button>
              </div>
            )}
          </form>
        </section>

        {/* Minimal Player Roster (Private Balances Hidden) */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              {t('common.players')}
            </h2>
            <span className="font-num text-xs font-semibold text-slate-400 dark:text-slate-500">
              {t('bank.atTableCount', { count: room.players.length })}
              {jailedCount > 0 ? (
                <span className="text-amber-600 dark:text-amber-400">
                  {` · ${t('bank.inJailCount', { count: jailedCount })}`}
                </span>
              ) : null}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {room.players.map((player) => {
              const inJail = Boolean(player.inJail);
              const jailAttempts = clampJailAttempts(player.jailAttempts);
              const allAttemptsUsed = inJail && jailAttempts >= MAX_JAIL_ATTEMPTS;

              return (
                <div
                  key={player.id}
                  className={`p-4 sm:px-5 space-y-3 transition-colors ${
                    inJail
                      ? 'bg-amber-50/55 dark:bg-amber-950/20'
                      : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                          {player.id === room.currentPlayerId ? ` (${t('common.you')})` : ''}
                        </p>
                        <p className="text-xs text-slate-400 dark:text-slate-500">
                          {player.isBanker ? t('common.banker') : t('common.player')}
                          {inJail ? (
                            <span
                              className={`font-semibold ${
                                allAttemptsUsed
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {` · ${t('common.inJail')} (${jailAttempts}/${MAX_JAIL_ATTEMPTS})`}
                            </span>
                          ) : (
                            ''
                          )}
                          {(player.jailFreeCards ?? 0) > 0
                            ? ` · ${player.jailFreeCards} ${player.jailFreeCards === 1 ? t('bank.escapeCardSingle') : t('bank.escapeCardPlural')}`
                            : ''}
                          {player.isBankrupt ? ` · ${t('common.bankrupt')}` : ''}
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
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm inline-flex items-center justify-center transition-colors whitespace-nowrap shrink-0"
                      >
                        {t('bank.manage')}
                      </motion.button>
                    </div>
                  </div>

                  {/* Inline Jail 3-Dice Marks & Release Without Fine */}
                  <AnimatePresence initial={false}>
                    {inJail && (
                      <motion.div
                        initial={{ opacity: 0, height: 0, y: -4 }}
                        animate={{ opacity: 1, height: 'auto', y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -4 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="pt-2.5 border-t border-amber-200/70 dark:border-amber-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-center gap-2.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 whitespace-nowrap">
                              <Dices size={14} className={allAttemptsUsed ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'} />
                              <span>{t('bank.diceTries')}</span>
                            </span>

                            <div className="flex items-center gap-2" role="group" aria-label={t('bank.diceTries')}>
                              {[1, 2, 3].map((mark) => {
                                const marked = jailAttempts >= mark;
                                return (
                                  <motion.button
                                    key={mark}
                                    type="button"
                                    whileTap={{ scale: 0.9 }}
                                    onClick={() => handleMarkJailAttempt(player, mark)}
                                    aria-pressed={marked}
                                    aria-label={t('bank.markDiceAttemptAria', { mark, name: player.name })}
                                    className={`min-h-[40px] min-w-[44px] px-2.5 rounded-xl border text-xs font-num font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                                      marked
                                        ? allAttemptsUsed
                                          ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                                          : 'bg-amber-500 border-amber-500 text-white shadow-xs'
                                        : 'bg-white dark:bg-slate-900 border-amber-300/90 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40'
                                    }`}
                                  >
                                    {marked ? <Check size={13} strokeWidth={3} /> : null}
                                    <span>{mark}</span>
                                  </motion.button>
                                );
                              })}
                            </div>

                            <span
                              className={`text-[11px] font-semibold font-num ${
                                allAttemptsUsed
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-700/80 dark:text-amber-300/80'
                              }`}
                            >
                              {allAttemptsUsed
                                ? t('bank.fineDue', { amount: formatMoney(jailBailFine, currency) })
                                : t('bank.bailLabel', { amount: formatMoney(jailBailFine, currency) })}
                            </span>
                          </div>

                          <motion.button
                            whileTap={{ scale: 0.95 }}
                            type="button"
                            onClick={() => handleToggleJail(player)}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Unlock size={14} />
                            {t('bank.releaseNoFine')}
                          </motion.button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* All Pending Rent & Bank Payment Requests (Banker Oversight + Decline) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
              <ReceiptText size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 truncate">
                {t('bank.allPendingRequestsTitle')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {t('bank.allPendingRequestsDesc')}
              </p>
            </div>
          </div>
          <span className="font-num text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
            {allPendingRequests.length}
          </span>
        </div>

        <div className="p-4 sm:p-5">
          {allPendingRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-4 py-6 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t('bank.noPendingAtTable')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {t('bank.noPendingAtTableDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <AnimatePresence initial={false}>
                {allPendingRequests.map((req) => {
                  const isBankReq = req.requestType === 'bank_payment' || req.fromId === 'BANK';
                  const titleText = isBankReq ? req.reason || req.propertyName : req.propertyName;
                  return (
                    <motion.div
                      key={req.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isBankReq
                          ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {isBankReq ? (
                          <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                            <Landmark size={15} />
                          </span>
                        ) : (
                          <span
                            className="w-3 h-8 rounded-md shrink-0 border border-black/10"
                            style={{ backgroundColor: req.colorHex || '#64748B' }}
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {titleText}
                            </p>
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                                isBankReq
                                  ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                                  : 'bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200'
                              }`}
                            >
                              {isBankReq ? t('bank.bankRequestBadge') : t('bank.rentBadge')}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {req.fromName}
                            </span>
                            {' → '}
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {req.toName}
                            </span>
                            {req.basisLabel ? ` · ${req.basisLabel}` : ''}
                            {req.note ? ` · ${req.note}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                        <span className="font-num font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatMoney(req.amount, currency)}
                        </span>
                        <button
                          type="button"
                          disabled={decliningReqId === req.id}
                          onClick={() => void handleDeclineAnyRequest(req.id)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-50 text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <X size={14} />
                          {decliningReqId === req.id ? t('bank.declining') : t('common.decline')}
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </section>

      {/* Bank Title Deed Stack */}
      <BankDeedStack />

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
              onClick={() => setManagedPlayerId(null)}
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
                      {managedPlayer.isBanker ? t('common.banker') : t('common.player')}
                      {managedPlayer.inJail
                        ? ` · ${t('common.inJail')} (${clampJailAttempts(managedPlayer.jailAttempts)}/${MAX_JAIL_ATTEMPTS})`
                        : ''}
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
                  onClick={() => setManagedPlayerId(null)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label={t('common.close')}
                >
                  <X size={20} />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (adjustBalanceInput === '') return;
                  void roomService
                    .managePlayer({
                      targetPlayerId: managedPlayer.id,
                      action: 'set_balance',
                      amount: Math.max(0, Number(adjustBalanceInput) || 0),
                    })
                    .catch(() => {});
                  setManagedPlayerId(null);
                }}
                className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800"
              >
                <label
                  className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
                  htmlFor="adjust-balance"
                >
                  {t('bank.setBalance')}
                </label>
                <div className="flex gap-2">
                  <input
                    id="adjust-balance"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={adjustBalanceInput}
                    onChange={(e) => setAdjustBalanceInput(e.target.value)}
                    placeholder={t('bank.enterAmount')}
                    className="flex-1 min-h-[44px] px-3.5 py-2 text-lg font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    type="submit"
                    disabled={adjustBalanceInput === ''}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    {t('bank.apply')}
                  </button>
                </div>
              </form>

              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                {managedPlayer.inJail ? (
                  <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/25 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                        <Dices size={15} />
                        {t('bank.diceRollMarks')}
                      </span>
                      <span className="font-num text-xs font-semibold text-amber-700 dark:text-amber-300">
                        {t('bank.bailLabel', { amount: formatMoney(jailBailFine, currency) })}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[1, 2, 3].map((mark) => {
                        const attempts = clampJailAttempts(managedPlayer.jailAttempts);
                        const marked = attempts >= mark;
                        const allUsed = attempts >= MAX_JAIL_ATTEMPTS;
                        return (
                          <motion.button
                            key={mark}
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            onClick={() => handleMarkJailAttempt(managedPlayer, mark)}
                            aria-pressed={marked}
                            className={`min-h-[44px] rounded-xl border text-xs font-num font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                              marked
                                ? allUsed
                                  ? 'bg-rose-600 border-rose-600 text-white'
                                  : 'bg-amber-500 border-amber-500 text-white'
                                : 'bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40'
                            }`}
                          >
                            {marked ? <Check size={13} strokeWidth={3} /> : null}
                            <span>{t('bank.tryMark', { mark })}</span>
                          </motion.button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        handleToggleJail(managedPlayer);
                        setManagedPlayerId(null);
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Unlock size={16} />
                      {t('bank.releaseFromJailNoFine')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleJail(managedPlayer);
                      setManagedPlayerId(null);
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-sm font-semibold inline-flex items-center gap-2.5 transition-colors"
                  >
                    <Lock size={17} />
                    {t('bank.sendToJail')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    void roomService
                      .managePlayer({
                        targetPlayerId: managedPlayer.id,
                        action: 'grant_jail_free_card',
                      })
                      .catch(() => {});
                    setManagedPlayerId(null);
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-between gap-2.5 transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <KeyRound size={17} className="text-amber-500" />
                    {t('bank.grantJailFreeCard')}
                  </span>
                  {(managedPlayer.jailFreeCards ?? 0) > 0 && (
                    <span className="font-num text-xs font-bold text-amber-600 dark:text-amber-400">
                      {t('bank.heldCount', { count: managedPlayer.jailFreeCards ?? 0 })}
                    </span>
                  )}
                </button>

                <p className="px-3 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {t('bank.selfBankruptcyRule')}
                </p>

                {!managedPlayer.isBanker && managedPlayer.id !== room.ownerUid && (
                  <button
                    type="button"
                    onClick={() => {
                      void roomService
                        .managePlayer({
                          targetPlayerId: managedPlayer.id,
                          action: 'remove_player',
                        })
                        .catch(() => {});
                      setManagedPlayerId(null);
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-sm font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-2.5 transition-colors"
                  >
                    <UserX size={17} />
                    {t('bank.kickPlayer')}
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
