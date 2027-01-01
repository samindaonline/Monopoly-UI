import {
  Check,
  Dices,
  KeyRound,
  Landmark,
  Lock,
  Minus,
  Plus,
  QrCode,
  ReceiptText,
  ScanLine,
  Send,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import { MAX_JAIL_ATTEMPTS, type RentRequest } from '../types/monopoly';
import { calculateBankruptcyEligibility } from '../utils/bankruptcyEligibility';
import { clampJailAttempts, formatMoney, getJailBailFine } from '../utils/format';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { MONIVO_OWL_SRC, MonivoWordmark } from './MonivoBrand';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerDeedsPanel } from './PlayerDeedsPanel';

const LazyPlayerQrModal = lazyWithRetry(() =>
  import('./PlayerQrModal').then((m) => ({ default: m.PlayerQrModal }))
);
const LazyQrScanPayModal = lazyWithRetry(() =>
  import('./QrScanPayModal').then((m) => ({ default: m.QrScanPayModal }))
);
const LazyResolveFundsModal = lazyWithRetry(() =>
  import('./ResolveFundsModal').then((m) => ({ default: m.ResolveFundsModal }))
);

const QUICK_CHIPS = [10, 20, 50, 100, 500, 1000];

export function MoneyTabView() {
  const { t } = useTranslation();
  const room = useAppSelector((s) => s.room);
  const activeAuction = useAppSelector((s) => s.board.activeAuction);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const boardState = useAppSelector((s) => s.board.gameState);
  const agreements = useAppSelector((s) => s.agreements.items);
  const rentRequests = useAppSelector((s) => s.transactions.rentRequests);
  const currency = room.settings?.currencySymbol || 'LKR';
  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(
    currentPlayer &&
      (room.ownerUid ? room.ownerUid === currentPlayer.id : room.bankerId === currentPlayer.id)
  );
  const otherPlayers = useMemo(
    () => room.players.filter((p) => p.id !== room.currentPlayerId),
    [room.players, room.currentPlayerId]
  );
  const myBalance = currentPlayer?.balance ?? 0;
  const reservedAuctionBid =
    activeAuction?.highestBidderId === currentPlayer?.id
      ? Math.max(0, Math.round(Number(activeAuction?.currentBid ?? 0)))
      : 0;
  const spendableBalance = Math.max(0, myBalance - reservedAuctionBid);

  const [recipientId, setRecipientId] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [payingBail, setPayingBail] = useState(false);
  const [usingJailCard, setUsingJailCard] = useState(false);
  const [showMyQr, setShowMyQr] = useState(false);
  const [myQrMounted, setMyQrMounted] = useState(false);
  const [showScanQr, setShowScanQr] = useState(false);
  const [scanQrMounted, setScanQrMounted] = useState(false);

  // Pending payment requests state
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [resolveReq, setResolveReq] = useState<RentRequest | null>(null);
  const [resolveModalMounted, setResolveModalMounted] = useState(false);
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);
  const [declaringBankrupt, setDeclaringBankrupt] = useState(false);

  useEffect(() => {
    if (showMyQr) setMyQrMounted(true);
  }, [showMyQr]);

  useEffect(() => {
    if (showScanQr) setScanQrMounted(true);
  }, [showScanQr]);

  useEffect(() => {
    if (resolveReq) setResolveModalMounted(true);
  }, [resolveReq]);

  const bankruptcyEligibility = useMemo(
    () =>
      calculateBankruptcyEligibility({
        player: currentPlayer,
        rentRequests,
        spaceOverrides,
        agreements,
        boardState,
      }),
    [currentPlayer, rentRequests, spaceOverrides, agreements, boardState]
  );

  const handleDeclareSelfBankruptcy = async () => {
    if (!bankruptcyEligibility.isEligible || declaringBankrupt) return;
    setDeclaringBankrupt(true);
    try {
      const ok = await roomService.declareSelfBankruptcy();
      if (ok) setConfirmBankrupt(false);
    } finally {
      setDeclaringBankrupt(false);
    }
  };

  const prevPlayerIdRef = useRef<string | null>(null);
  const prevBalanceRef = useRef<number | null>(null);
  const [balancePulse, setBalancePulse] = useState<{
    key: number;
    delta: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    if (!currentPlayer || currentPlayer.balance === undefined) return;
    if (prevPlayerIdRef.current !== currentPlayer.id) {
      prevPlayerIdRef.current = currentPlayer.id;
      prevBalanceRef.current = currentPlayer.balance;
      setBalancePulse(null);
      return;
    }
    const prev = prevBalanceRef.current;
    if (prev !== null && prev !== currentPlayer.balance) {
      const delta = currentPlayer.balance - prev;
      setBalancePulse({ key: Date.now(), delta, active: true });
    }
    prevBalanceRef.current = currentPlayer.balance;
  }, [currentPlayer]);

  useEffect(() => {
    if (!balancePulse?.active) return;
    const timer = window.setTimeout(() => {
      setBalancePulse((curr) => (curr ? { ...curr, active: false } : null));
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [balancePulse?.active, balancePulse?.key]);

  useEffect(() => {
    if (
      recipientId !== '' &&
      recipientId !== 'BANK' &&
      !otherPlayers.some((p) => p.id === recipientId)
    ) {
      setRecipientId('');
    }
  }, [otherPlayers, recipientId]);

  const holdDelayTimerRef = useRef<number | null>(null);
  const holdTickTimerRef = useRef<number | null>(null);
  const holdStartedAtRef = useRef<number>(0);
  const handledByPointerRef = useRef<boolean>(false);

  const stopAmountHold = () => {
    if (holdDelayTimerRef.current !== null) {
      window.clearTimeout(holdDelayTimerRef.current);
      holdDelayTimerRef.current = null;
    }
    if (holdTickTimerRef.current !== null) {
      window.clearTimeout(holdTickTimerRef.current);
      holdTickTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopAmountHold();
  }, []);

  const incomingPendingRequests = useMemo(
    () =>
      currentPlayer
        ? rentRequests.filter((r) => r.status === 'pending' && r.toId === currentPlayer.id)
        : [],
    [rentRequests, currentPlayer]
  );

  const outgoingPendingRequests = useMemo(
    () =>
      currentPlayer
        ? rentRequests.filter(
            (r) =>
              r.status === 'pending' &&
              (r.fromId === currentPlayer.id ||
                (isBanker && (r.requestType === 'bank_payment' || r.fromId === 'BANK')))
          )
        : [],
    [rentRequests, currentPlayer, isBanker]
  );

  if (!currentPlayer) return null;

  const isInJail = Boolean(currentPlayer.inJail);
  const myJailAttempts = clampJailAttempts(currentPlayer.jailAttempts);
  const allJailAttemptsUsed = isInJail && myJailAttempts >= MAX_JAIL_ATTEMPTS;
  const jailBailAmount = getJailBailFine(room.settings);
  const myJailFreeCards = Math.max(0, Math.round(Number(currentPlayer.jailFreeCards ?? 0)));
  const canPayBail =
    !payingBail &&
    !currentPlayer.isBankrupt &&
    (jailBailAmount === 0 || spendableBalance >= jailBailAmount);

  const parsedAmount = Math.round(Number(amountInput) || 0);
  const canSend =
    !sending &&
    !isInJail &&
    !currentPlayer.isBankrupt &&
    Boolean(recipientId) &&
    parsedAmount > 0 &&
    parsedAmount <= spendableBalance;

  const stepAmountBy = (delta: number) => {
    setAmountInput((prev) => {
      const current = Math.max(0, Math.round(Number(prev) || 0));
      const next = Math.max(0, current + delta);
      if (delta < 0 && next === 0) {
        stopAmountHold();
      }
      return next === 0 ? '' : String(next);
    });
  };

  const getHoldStep = (elapsedMs: number): { step: number; delayMs: number } => {
    if (elapsedMs >= 3600) return { step: 1000, delayMs: 70 };
    if (elapsedMs >= 2600) return { step: 500, delayMs: 75 };
    if (elapsedMs >= 1700) return { step: 100, delayMs: 75 };
    if (elapsedMs >= 900) return { step: 50, delayMs: 85 };
    return { step: 10, delayMs: 90 };
  };

  const startAmountHold = (direction: 1 | -1) => {
    stopAmountHold();
    handledByPointerRef.current = true;
    holdStartedAtRef.current = Date.now();
    stepAmountBy(direction * 10);

    const scheduleNext = () => {
      const elapsed = Date.now() - holdStartedAtRef.current;
      const { step, delayMs } = getHoldStep(elapsed);
      holdTickTimerRef.current = window.setTimeout(() => {
        stepAmountBy(direction * step);
        scheduleNext();
      }, delayMs);
    };

    holdDelayTimerRef.current = window.setTimeout(scheduleNext, 350);
  };

  const handleStepKeyClick = (direction: 1 | -1) => {
    if (handledByPointerRef.current) {
      handledByPointerRef.current = false;
      return;
    }
    stepAmountBy(direction * 10);
  };

  const handleQuickAdd = (delta: number) => {
    const current = Math.max(0, Math.round(Number(amountInput) || 0));
    setAmountInput(String(current + delta));
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    try {
      const ok = await roomService.transferMoney({
        toId: recipientId,
        amount: parsedAmount,
        note: recipientId === 'BANK' ? 'Payment to Bank' : 'Transfer',
      });
      if (ok) {
        setRecipientId('');
        setAmountInput('');
      }
    } finally {
      setSending(false);
    }
  };

  const handlePayBail = async () => {
    if (!canPayBail) return;
    setPayingBail(true);
    try {
      await roomService.payJailBail();
    } finally {
      setPayingBail(false);
    }
  };

  const handleUseJailFreeCard = async () => {
    if (usingJailCard || myJailFreeCards < 1 || currentPlayer.isBankrupt) return;
    setUsingJailCard(true);
    try {
      await roomService.useJailFreeCard();
    } finally {
      setUsingJailCard(false);
    }
  };

  const handlePayPendingRequest = async (reqItem: RentRequest) => {
    if (busyReqId) return;
    if (spendableBalance < reqItem.amount) {
      setResolveReq(reqItem);
      return;
    }
    setBusyReqId(reqItem.id);
    try {
      const res = await roomService.payRentRequest(reqItem.id);
      if (res.ok) {
        setResolveReq(null);
      } else if (typeof res.shortfall === 'number' && res.shortfall > 0) {
        setResolveReq(reqItem);
      }
    } finally {
      setBusyReqId(null);
    }
  };

  const handleDeclinePendingRequest = async (id: string) => {
    if (busyReqId) return;
    setBusyReqId(id);
    try {
      await roomService.declineRentRequest(id);
    } finally {
      setBusyReqId(null);
    }
  };

  const handleCancelPendingRequest = async (id: string) => {
    if (busyReqId) return;
    setBusyReqId(id);
    try {
      await roomService.cancelRentRequest(id);
    } finally {
      setBusyReqId(null);
    }
  };

  const recipientLabel =
    recipientId === ''
      ? ''
      : recipientId === 'BANK'
        ? t('common.bank')
        : otherPlayers.find((p) => p.id === recipientId)?.name || t('common.player');
  const chipSep = currency.length > 1 ? ' ' : '';

  const cardDigits = (room.code || '1500').slice(-4).toUpperCase();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-5 space-y-5">
        {/* Solid Matte Credit Card & Balance (Tap for Payment QR) */}
        <motion.button
          type="button"
          onClick={() => setShowMyQr(true)}
          whileTap={{ scale: 0.985 }}
          initial={{ opacity: 0, y: 10, scale: 0.985 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: balancePulse?.active
              ? balancePulse.delta > 0
                ? [1, 1.018, 1]
                : [1, 0.986, 1]
              : 1,
            borderColor: balancePulse?.active
              ? balancePulse.delta > 0
                ? ['#1E293B', '#10B981', '#1E293B']
                : ['#1E293B', '#F43F5E', '#1E293B']
              : '#1E293B',
          }}
          transition={
            balancePulse?.active
              ? { duration: 0.65, ease: [0.16, 1, 0.3, 1] }
              : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
          }
          aria-label="Tap card to show your payment QR code"
          className="w-full text-left cursor-pointer bg-[#0F172A] hover:bg-[#131E36] text-white rounded-2xl border dark:border-slate-700/80 shadow-[0_14px_30px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_14px_30px_-10px_rgba(0,0,0,0.55)] p-5 sm:p-6 flex flex-col justify-between gap-6 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
        >
          {/* Card Header: EMV Chip + Contactless + Brand */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <svg
                width="36"
                height="26"
                viewBox="0 0 36 26"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect width="36" height="26" rx="5" fill="#E2C06B" />
                <path
                  d="M0 9H11M25 9H36M0 17H11M25 17H36M11 0V26M25 0V26M11 13H25"
                  stroke="#9A7B2C"
                  strokeWidth="1.2"
                />
              </svg>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
                className="text-slate-400"
              >
                <path d="M8.5 16.5a5 5 0 0 1 0-9" />
                <path d="M12 19a8.5 8.5 0 0 1 0-14" />
                <path d="M15.5 21.5a12 12 0 0 1 0-19" />
              </svg>
            </div>

            <div className="text-right flex flex-col items-end">
              <MonivoWordmark size="sm" tone="light" />
              <p
                className={`text-[11px] font-semibold mt-0.5 ${
                  currentPlayer.isBanker ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {currentPlayer.isBanker ? t('money.bankerCard') : t('money.playerCard')}
              </p>
            </div>
          </div>

          {/* Balance Readout */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-400">{t('money.availableCash')}</p>
              <AnimatePresence mode="popLayout">
                {balancePulse?.active && (
                  <motion.span
                    key={balancePulse.key}
                    initial={{ opacity: 0, y: balancePulse.delta > 0 ? 6 : -6, scale: 0.82 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                    className={`font-num text-xs font-bold ${
                      balancePulse.delta > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {balancePulse.delta > 0 ? '+' : '-'}
                    {formatMoney(Math.abs(balancePulse.delta), currency)}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <motion.p
              key={balancePulse?.key ?? 'steady'}
              initial={
                balancePulse
                  ? {
                      scale: balancePulse.delta > 0 ? 1.14 : 0.9,
                      y: balancePulse.delta > 0 ? -4 : 4,
                      color: balancePulse.delta > 0 ? '#34D399' : '#FB7185',
                    }
                  : false
              }
              animate={{
                scale: 1,
                y: 0,
                color: '#FFFFFF',
              }}
              transition={{
                scale: { type: 'spring', stiffness: 420, damping: 18, mass: 0.8 },
                y: { type: 'spring', stiffness: 420, damping: 20, mass: 0.8 },
                color: { duration: 0.75, ease: 'easeOut' },
              }}
              className="origin-left font-num text-3xl sm:text-4xl font-bold tracking-tight text-white mt-0.5 inline-block"
            >
              {formatMoney(myBalance, currency)}
            </motion.p>
            {currentPlayer.isBankrupt && (
              <p className="mt-1.5 text-xs font-semibold text-rose-400">
                {t('money.bankruptPaused')}
              </p>
            )}
            {isInJail && !currentPlayer.isBankrupt && (
              <p className="mt-1.5 text-xs font-semibold text-amber-400 inline-flex items-center gap-1.5">
                <Lock size={12} />
                {t('money.inJailTries', { used: myJailAttempts, max: MAX_JAIL_ATTEMPTS })}
              </p>
            )}
          </div>

          {/* Card Footer: Card Number, Cardholder, Network Mark */}
          <div className="flex items-end justify-between gap-3 pt-1">
            <div className="min-w-0">
              <p className="font-mono text-xs tracking-widest text-slate-400 tabular-nums">
                •••• •••• •••• {cardDigits}
              </p>
              <p className="text-sm font-semibold text-slate-100 truncate mt-1">
                {currentPlayer.name}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <QrCode size={14} className="text-emerald-400" />
                <span>{t('money.tapForQr')}</span>
              </span>
              <div className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 inline-flex items-center justify-center">
                <img
                  src={MONIVO_OWL_SRC}
                  alt="Monivo by Lazarus owl emblem"
                  className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(0,158,96,0.35)]"
                  decoding="async"
                />
              </div>
            </div>
          </div>
        </motion.button>

        {/* Minimal Send Money Form (Switches to Bail Out Only while in Jail) */}
        <section
          className={`rounded-2xl p-4 sm:p-5 border transition-colors ${
            isInJail
              ? allJailAttemptsUsed
                ? 'bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-800/80'
                : 'bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-800/70'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
              {isInJail ? (
                <>
                  <Lock
                    size={16}
                    className={
                      allJailAttemptsUsed
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }
                  />
                  <span>{t('money.jailBailOut')}</span>
                </>
              ) : (
                t('money.sendMoney')
              )}
            </h2>
            {!isInJail ? (
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={() => setShowScanQr(true)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
                aria-label={t('money.scanQr')}
              >
                <ScanLine size={16} />
                <span>{t('money.scanQr')}</span>
              </motion.button>
            ) : (
              <span
                className={`text-xs font-semibold font-num ${
                  allJailAttemptsUsed
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {t('money.triesCount', { used: myJailAttempts, max: MAX_JAIL_ATTEMPTS })}
              </span>
            )}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {isInJail ? (
              <motion.div
                key="jail-bail-panel"
                initial={{ opacity: 0, y: 10, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.985 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                {/* 3-Time Dice Attempt Marks */}
                <div
                  className={`rounded-xl border p-3.5 space-y-3 ${
                    allJailAttemptsUsed
                      ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60'
                      : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <Dices
                        size={15}
                        className={
                          allJailAttemptsUsed
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      />
                      {t('money.diceRollMarks')}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {t('money.markedByBanker')}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[1, 2, 3].map((mark) => {
                      const marked = myJailAttempts >= mark;
                      return (
                        <motion.div
                          key={mark}
                          initial={false}
                          animate={marked ? { scale: [0.92, 1.05, 1] } : { scale: 1 }}
                          transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                          className={`min-h-[52px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                            marked
                              ? allJailAttemptsUsed
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'bg-amber-500 border-amber-500 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          <span className="text-xs font-num font-bold inline-flex items-center gap-1">
                            {marked ? <Check size={13} strokeWidth={3} /> : null}
                            {t('money.tryLabel', { num: mark })}
                          </span>
                          <span className="text-[10px] font-medium opacity-90">
                            {marked ? t('money.used') : t('money.open')}
                          </span>
                        </motion.div>
                      );
                    })}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {allJailAttemptsUsed
                      ? t('money.jailAllUsed')
                      : myJailAttempts === 0
                        ? t('money.jailNoneUsed')
                        : t('money.jailSomeUsed', { used: myJailAttempts, max: MAX_JAIL_ATTEMPTS })}
                  </p>
                </div>

                {/* Locked Recipient: Bank Bail Fee Only */}
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                      <Landmark size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {t('money.payToBank')}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {t('money.jailBailFine')}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-num text-xl sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatMoney(jailBailAmount, currency)}
                    </p>
                  </div>
                </div>

                {reservedAuctionBid > 0 && spendableBalance < jailBailAmount && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 font-medium font-num tabular-nums">
                    {t('money.heldForBid', {
                      held: formatMoney(reservedAuctionBid, currency),
                      spendable: formatMoney(spendableBalance, currency),
                    })}
                  </p>
                )}
                {jailBailAmount > 0 && spendableBalance < jailBailAmount && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold font-num tabular-nums">
                    {t('money.needMoreBail', {
                      amount: formatMoney(jailBailAmount - spendableBalance, currency),
                    })}
                  </p>
                )}

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  disabled={!canPayBail}
                  onClick={handlePayBail}
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-white font-semibold text-sm sm:text-base font-num inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
                    allJailAttemptsUsed
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <Landmark size={17} />
                  {payingBail
                    ? t('money.processingBail')
                    : t('money.payBailRelease', { amount: formatMoney(jailBailAmount, currency) })}
                </motion.button>

                {myJailFreeCards > 0 && (
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    disabled={usingJailCard || currentPlayer.isBankrupt}
                    onClick={handleUseJailFreeCard}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200/80 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <KeyRound size={15} />
                    {usingJailCard
                      ? t('money.usingCard')
                      : t('money.useEscapeCard', { count: myJailFreeCards })}
                  </motion.button>
                )}
              </motion.div>
            ) : (
              <motion.form
                key="normal-send-form"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleTransfer}
                className="space-y-4"
              >
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => setRecipientId('BANK')}
                className={`min-h-[48px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                  recipientId === 'BANK'
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/50'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                  <Landmark size={15} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{t('common.bank')}</p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {t('money.feesAndBuy')}
                  </p>
                </div>
              </motion.button>

              {otherPlayers.map((p) => {
                const active = recipientId === p.id;
                return (
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    key={p.id}
                    type="button"
                    onClick={() => setRecipientId(p.id)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                      active
                        ? 'border-blue-600 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/50'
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

            <div>
              <label
                className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                htmlFor="send-amount"
              >
                {t('money.amountLabel')}
              </label>
              <div className="flex items-stretch gap-2">
                <motion.button
                  whileTap={{ scale: 0.93 }}
                  type="button"
                  disabled={parsedAmount <= 0}
                  onPointerDown={() => startAmountHold(-1)}
                  onPointerUp={stopAmountHold}
                  onPointerLeave={stopAmountHold}
                  onPointerCancel={stopAmountHold}
                  onClick={() => handleStepKeyClick(-1)}
                  aria-label="Decrease amount (hold to step faster)"
                  className="w-12 sm:w-14 min-h-[54px] shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 dark:text-slate-100 inline-flex items-center justify-center touch-none select-none transition-colors"
                >
                  <Minus size={20} />
                </motion.button>

                <div className="relative flex-1 min-w-0">
                  <input
                    id="send-amount"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    placeholder="0"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full min-h-[54px] pl-4 pr-12 py-2.5 text-2xl font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-600 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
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
                        aria-label="Clear amount"
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg bg-slate-200/80 dark:bg-slate-700/80 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-slate-600 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-300 inline-flex items-center justify-center transition-colors"
                      >
                        <X size={18} />
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>

                <motion.button
                  whileTap={{ scale: 0.93 }}
                  type="button"
                  onPointerDown={() => startAmountHold(1)}
                  onPointerUp={stopAmountHold}
                  onPointerLeave={stopAmountHold}
                  onPointerCancel={stopAmountHold}
                  onClick={() => handleStepKeyClick(1)}
                  aria-label="Increase amount (hold to step faster)"
                  className="w-12 sm:w-14 min-h-[54px] shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 inline-flex items-center justify-center touch-none select-none transition-colors"
                >
                  <Plus size={20} />
                </motion.button>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-2.5">
                {QUICK_CHIPS.map((amt) => (
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    key={amt}
                    type="button"
                    onClick={() => handleQuickAdd(amt)}
                    className="min-h-[44px] px-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-blue-300 font-num text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors"
                  >
                    +{currency}
                    {chipSep}
                    {amt}
                  </motion.button>
                ))}
              </div>
              {reservedAuctionBid > 0 && (
                <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300 font-medium font-num tabular-nums">
                  {t('money.heldForBid', {
                    held: formatMoney(reservedAuctionBid, currency),
                    spendable: formatMoney(spendableBalance, currency),
                  })}
                </p>
              )}
              {parsedAmount > spendableBalance && (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 font-semibold font-num tabular-nums">
                  {reservedAuctionBid > 0
                    ? t('money.exceedsSpendable', { amount: formatMoney(spendableBalance, currency) })
                    : t('money.exceedsBalance', { amount: formatMoney(myBalance, currency) })}
                </p>
              )}
            </div>

            <motion.button
              whileTap={{ scale: 0.985 }}
              type="submit"
              disabled={!canSend}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm sm:text-base font-num inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send size={17} />
              {sending
                ? t('money.sending')
                : !recipientId
                  ? t('money.selectRecipientToSend')
                  : t('money.sendAmountTo', {
                      amount: formatMoney(parsedAmount, currency),
                      name: recipientLabel,
                    })}
            </motion.button>
              </motion.form>
            )}
          </AnimatePresence>
        </section>
      </div>

      {/* Unified Pending Requests (Title Deed Rent & Bank Payment Requests) */}
      <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
              <ReceiptText size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 truncate">
                {t('money.pendingRequestsTitle')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {t('money.pendingRequestsSubtitle')}
              </p>
            </div>
          </div>
          <span className="font-num text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
            {t('money.openCount', { count: incomingPendingRequests.length + outgoingPendingRequests.length })}
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {incomingPendingRequests.length === 0 && outgoingPendingRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-4 py-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t('money.noPendingRequests')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('money.noPendingHint')}{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {t('money.requestRentBtn')}
                </span>
                .
              </p>
            </div>
          ) : (
            <>
              {incomingPendingRequests.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {t('money.toPayCount', { count: incomingPendingRequests.length })}
                  </p>
                  <AnimatePresence initial={false}>
                    {incomingPendingRequests.map((r) => {
                      const isBankReq = r.requestType === 'bank_payment' || r.fromId === 'BANK';
                      const short = spendableBalance < r.amount;
                      const titleText = isBankReq ? r.reason || r.propertyName : r.propertyName;
                      return (
                        <motion.div
                          key={r.id}
                          layout
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className={`rounded-xl border p-3.5 space-y-3 ${
                            isBankReq
                              ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/55 dark:bg-emerald-950/20'
                              : 'border-rose-200 dark:border-rose-900/70 bg-rose-50/55 dark:bg-rose-950/20'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              {isBankReq ? (
                                <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0 mt-0.5">
                                  <Landmark size={15} />
                                </span>
                              ) : (
                                <span
                                  className="w-3 h-8 rounded-md shrink-0 border border-black/10 mt-0.5"
                                  style={{ backgroundColor: r.colorHex || '#64748B' }}
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                                  {titleText}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                  {isBankReq ? t('money.fromBank') : t('money.fromOwnerDeed', { name: r.fromName })}
                                </p>
                                {(r.basisLabel || r.note) && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {r.basisLabel || ''}
                                    {r.basisLabel && r.note ? ' · ' : ''}
                                    {r.note || ''}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span
                              className={`font-num font-extrabold text-base shrink-0 ${
                                isBankReq
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {formatMoney(r.amount, currency)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyReqId === r.id}
                              onClick={() => void handlePayPendingRequest(r)}
                              className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-colors"
                            >
                              {busyReqId === r.id
                                ? t('money.paying')
                                : short
                                  ? t('money.raiseFundsPay')
                                  : t('money.payAmount', { amount: formatMoney(r.amount, currency) })}
                            </button>
                            <button
                              type="button"
                              disabled={busyReqId === r.id}
                              onClick={() => void handleDeclinePendingRequest(r.id)}
                              className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                              {t('money.declineRequest')}
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}

              {outgoingPendingRequests.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {t('money.sentAwaitingCount', { count: outgoingPendingRequests.length })}
                  </p>
                  <AnimatePresence initial={false}>
                    {outgoingPendingRequests.map((r) => {
                      const isBankReq = r.requestType === 'bank_payment' || r.fromId === 'BANK';
                      const titleText = isBankReq ? r.reason || r.propertyName : r.propertyName;
                      return (
                        <motion.div
                          key={r.id}
                          layout
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/20 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isBankReq ? (
                              <span className="w-8 h-8 rounded-lg bg-emerald-600/90 text-white inline-flex items-center justify-center shrink-0">
                                <Landmark size={14} />
                              </span>
                            ) : (
                              <span
                                className="w-3 h-8 rounded-md shrink-0 border border-black/10"
                                style={{ backgroundColor: r.colorHex || '#64748B' }}
                                aria-hidden="true"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="font-display font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                                {isBankReq ? `${t('common.bank')} → ${r.toName}` : `${t('money.to')} ${r.toName}`} · {titleText}
                              </p>
                              <p className="text-[11px] font-num text-amber-800 dark:text-amber-300 truncate">
                                {t('money.awaitingAmount', { amount: formatMoney(r.amount, currency) })}
                                {r.note ? ` · ${r.note}` : ''}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyReqId === r.id}
                            onClick={() => void handleCancelPendingRequest(r.id)}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
                          >
                            {t('money.cancelRequest')}
                          </button>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </>
          )}

          {(currentPlayer.isBankrupt || bankruptcyEligibility.hasActiveObligation) && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              {currentPlayer.isBankrupt ? (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-3 text-xs text-rose-800 dark:text-rose-200 font-semibold">
                  {t('money.alreadyBankrupt')}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {t('money.bankruptcyEligibility')}
                    </p>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        bankruptcyEligibility.isEligible
                          ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {bankruptcyEligibility.isEligible ? t('money.eligible') : t('money.notEligible')}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center font-num">
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70 py-1.5 px-2">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{t('common.owed')}</p>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {formatMoney(bankruptcyEligibility.totalAmountOwed, currency)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70 py-1.5 px-2">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{t('common.cash')}</p>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {formatMoney(bankruptcyEligibility.currentCash, currency)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70 py-1.5 px-2">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{t('money.maxLiquid')}</p>
                      <p
                        className={`text-xs font-bold ${
                          bankruptcyEligibility.isEligible
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {formatMoney(bankruptcyEligibility.maxLiquidatableValue, currency)}
                      </p>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {bankruptcyEligibility.reason}
                  </p>

                  {confirmBankrupt && bankruptcyEligibility.isEligible ? (
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={declaringBankrupt}
                        onClick={() => setConfirmBankrupt(false)}
                        className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={declaringBankrupt}
                        onClick={() => void handleDeclareSelfBankruptcy()}
                        className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                      >
                        {declaringBankrupt ? t('money.filing') : t('money.bankruptcyButton')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!bankruptcyEligibility.isEligible || declaringBankrupt}
                      onClick={() => setConfirmBankrupt(true)}
                      className={`w-full min-h-[42px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        bankruptcyEligibility.isEligible
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {t('money.declareBankruptcy')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="lg:col-span-12">
        <PlayerDeedsPanel spendableBalance={spendableBalance} />
      </div>

      {myQrMounted && (
        <Suspense fallback={null}>
          <LazyPlayerQrModal
            open={showMyQr}
            onClose={() => setShowMyQr(false)}
            roomCode={room.code || ''}
            player={currentPlayer}
          />
        </Suspense>
      )}

      {scanQrMounted && (
        <Suspense fallback={null}>
          <LazyQrScanPayModal
            open={showScanQr}
            onClose={() => setShowScanQr(false)}
            roomCode={room.code || ''}
            currency={currency}
            currentPlayer={currentPlayer}
            players={room.players}
            initialAmount={amountInput}
            onPaymentSuccess={(paidRecipientId) => {
              setRecipientId(paidRecipientId);
            }}
          />
        </Suspense>
      )}

      {resolveModalMounted && (
        <Suspense fallback={null}>
          <LazyResolveFundsModal
            open={Boolean(resolveReq)}
            onClose={() => setResolveReq(null)}
            title={
              resolveReq && (resolveReq.requestType === 'bank_payment' || resolveReq.fromId === 'BANK')
                ? t('money.insufficientBankFunds')
                : t('money.insufficientRentFunds')
            }
            subtitle={
              resolveReq
                ? resolveReq.requestType === 'bank_payment' || resolveReq.fromId === 'BANK'
                  ? t('money.requestedByBank', { label: resolveReq.reason || resolveReq.propertyName })
                  : t('money.requestedByPlayer', { label: resolveReq.propertyName, name: resolveReq.fromName })
                : undefined
            }
            recipientLabel={
              resolveReq && (resolveReq.requestType === 'bank_payment' || resolveReq.fromId === 'BANK')
                ? t('common.bank')
                : resolveReq?.fromName || t('board.ownerLabel')
            }
            amountOwed={resolveReq?.amount ?? 0}
            accentHex={
              resolveReq && (resolveReq.requestType === 'bank_payment' || resolveReq.fromId === 'BANK')
                ? '#059669'
                : resolveReq?.colorHex
            }
            paying={Boolean(resolveReq && busyReqId === resolveReq.id)}
            onPayNow={async () => {
              if (resolveReq) {
                await handlePayPendingRequest(resolveReq);
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
