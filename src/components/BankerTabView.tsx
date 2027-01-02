import {
  ArrowDownLeft,
  ArrowUpRight,
  Dices,
  Landmark,
  LayoutGrid,
  ReceiptText,
  Settings2,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import { setActiveView, setBankerTab } from '../store/slices/uiSlice';
import { MAX_JAIL_ATTEMPTS, type Player } from '../types/monopoly';
import { clampJailAttempts, formatMoney, getJailBailFine } from '../utils/format';
import { BankDeedStack } from './BankDeedStack';
import { PlayerAvatar } from './PlayerAvatar';
import { BankerManagePlayerModal } from './bank/BankerManagePlayerModal';
import { BankerPendingRequestsCard } from './bank/BankerPendingRequestsCard';
import { BankerPlayerRow } from './bank/BankerPlayerRow';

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

  const managedPlayer = useMemo(
    () =>
      managedPlayerId
        ? room.players.find((p) => p.id === managedPlayerId) || null
        : null,
    [managedPlayerId, room.players]
  );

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

  const openManagePlayer = useCallback(
    (player: Player) => {
      setManagedPlayerId(player.id);
      setAdjustBalanceInput(
        player.id === room.currentPlayerId ? String(player.balance ?? 0) : ''
      );
    },
    [room.currentPlayerId]
  );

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

  const handleQuickAdd = useCallback((delta: number) => {
    setAmountInput((prev) => String(Math.max(0, Math.round(Number(prev) || 0)) + delta));
  }, []);

  const handlePassGo = useCallback((playerId: string) => {
    void roomService.bankPassGo(playerId).catch(() => {});
  }, []);

  const handleToggleJail = useCallback((player: Player) => {
    void roomService
      .managePlayer({
        targetPlayerId: player.id,
        action: player.inJail ? 'release_from_jail' : 'send_to_jail',
      })
      .catch(() => {});
  }, []);

  const handleMarkJailAttempt = useCallback((player: Player, markIndex: number) => {
    const current = clampJailAttempts(player.jailAttempts);
    const next = current === markIndex ? markIndex - 1 : markIndex;
    void roomService
      .managePlayer({
        targetPlayerId: player.id,
        action: 'set_jail_attempts',
        amount: Math.max(0, Math.min(MAX_JAIL_ATTEMPTS, next)),
      })
      .catch(() => {});
  }, []);

  const handleDeclineAnyRequest = useCallback(async (requestId: string) => {
    setDecliningReqId(requestId);
    try {
      await roomService.declineRentRequest(requestId);
    } finally {
      setDecliningReqId(null);
    }
  }, []);

  const handleCloseManageModal = useCallback(() => setManagedPlayerId(null), []);

  const activeRequestTargets = useMemo(
    () => room.players.filter((p) => !p.isBankrupt && p.id !== room.currentPlayerId),
    [room.players, room.currentPlayerId]
  );
  const allPendingRequests = useMemo(
    () => rentRequests.filter((r) => r.status === 'pending'),
    [rentRequests]
  );
  const openBankRequestsCount = useMemo(
    () =>
      allPendingRequests.filter(
        (r) => r.requestType === 'bank_payment' || r.fromId === 'BANK'
      ).length,
    [allPendingRequests]
  );
  const selectedPlayer = useMemo(
    () => room.players.find((p) => p.id === targetPlayerId) || null,
    [room.players, targetPlayerId]
  );
  const parsedAmount = Math.round(Number(amountInput) || 0);
  const jailedCount = useMemo(
    () => room.players.reduce((acc, p) => (p.inJail ? acc + 1 : acc), 0),
    [room.players]
  );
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
            {room.players.map((player) => (
              <BankerPlayerRow
                key={player.id}
                player={player}
                isCurrentPlayer={player.id === room.currentPlayerId}
                currency={currency}
                passGoAmount={passGoAmount}
                jailBailFine={jailBailFine}
                onPassGo={handlePassGo}
                onOpenManage={openManagePlayer}
                onToggleJail={handleToggleJail}
                onMarkJailAttempt={handleMarkJailAttempt}
              />
            ))}
          </div>
        </section>
      </div>

      {/* All Pending Rent & Bank Payment Requests (Banker Oversight + Decline) */}
      <BankerPendingRequestsCard
        requests={allPendingRequests}
        currency={currency}
        decliningReqId={decliningReqId}
        onDecline={(id) => void handleDeclineAnyRequest(id)}
      />

      {/* Bank Title Deed Stack */}
      <BankDeedStack />

      {/* Manage Player Sheet */}
      <BankerManagePlayerModal
        managedPlayer={managedPlayer}
        currentPlayerId={room.currentPlayerId}
        ownerUid={room.ownerUid}
        currency={currency}
        jailBailFine={jailBailFine}
        adjustBalanceInput={adjustBalanceInput}
        setAdjustBalanceInput={setAdjustBalanceInput}
        onClose={handleCloseManageModal}
        onToggleJail={handleToggleJail}
        onMarkJailAttempt={handleMarkJailAttempt}
      />
    </div>
  );
}
