import {
  Clock,
  Gavel,
  Minimize2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  MONOPOLY_GLOBAL_SPACES,
  getColorGroupSpaces,
  getDeedColorHex,
  getDeedHeaderText,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setAuctionModalMinimized,
  setDecisionModalMinimized,
} from '../store/slices/uiSlice';
import { formatMoney, hasSinhalaBoardTheme } from '../utils/format';
import {
  playAuctionBid,
  playAuctionStart,
  playAuctionWon,
} from '../utils/soundEffects';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { BoardTokenIcon } from './BoardTokens';

const AUCTION_DURATION_OPTIONS = [15, 25, 45] as const;

export const PropertyAuctionModal = memo(function PropertyAuctionModal() {
  const { t, lang: language } = useTranslation();
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const board = useAppSelector((s) => s.board.gameState);
  const activeAuction = useAppSelector((s) => s.board.activeAuction);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const boardCustomCards = useAppSelector((s) => s.board.customCards);
  const decisionMinimized = useAppSelector((s) => s.ui.decisionModalMinimized);
  const auctionMinimized = useAppSelector((s) => s.ui.auctionModalMinimized);

  const isSinhalaBoardTheme = useMemo(
    () =>
      hasSinhalaBoardTheme({
        language,
        settings: room.settings,
        spaceOverrides,
        customCards: boardCustomCards,
      }),
    [language, room.settings, spaceOverrides, boardCustomCards]
  );

  const currency = room.settings?.currencySymbol || '$';
  const currentPlayer =
    room.players.find((p) => p.id === room.currentPlayerId) || null;
  const currentPlayerId = currentPlayer?.id || null;
  const isBanker = Boolean(currentPlayer?.isBanker);
  const isMyTurn = Boolean(
    currentPlayerId && board && board.currentTurnPlayerId === currentPlayerId
  );

  const turnPhase = board?.turnPhase || 'awaiting_roll';
  const lastRoll = board?.lastRoll || null;

  const [auctionDurationSec, setAuctionDurationSec] = useState<number>(25);
  const [decisionBusy, setDecisionBusy] = useState<'buy' | 'auction' | null>(null);
  const [bidBusy, setBidBusy] = useState(false);
  const [passBusy, setPassBusy] = useState(false);
  const [finalizeBusy, setFinalizeBusy] = useState(false);
  const [customBidInput, setCustomBidInput] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => roomService.getSyncedNowMs());
  const [revealRollId, setRevealRollId] = useState<string | null>(
    () => lastRoll?.rollId ?? null
  );

  const onMinimizeDecision = () => dispatch(setDecisionModalMinimized(true));
  const onMinimizeAuction = () => dispatch(setAuctionModalMinimized(true));

  useEffect(() => {
    dispatch(setDecisionModalMinimized(false));
  }, [dispatch, lastRoll?.rollId, turnPhase]);

  useEffect(() => {
    dispatch(setAuctionModalMinimized(false));
  }, [dispatch, activeAuction?.auctionId]);

  // Brief reveal delay after rolling so token hop finishes before decision modal opens
  const initialMountRollRef = useRef<string | null>(lastRoll?.rollId ?? null);
  useEffect(() => {
    const rollId = lastRoll?.rollId ?? null;
    if (!rollId) {
      setRevealRollId(null);
      return;
    }
    if (initialMountRollRef.current === rollId) {
      setRevealRollId(rollId);
      return;
    }
    const steps = lastRoll?.total ? Math.min(12, Math.max(2, lastRoll.total)) : 4;
    const delayMs = Math.min(1850, steps * 145 + 180);
    const timer = window.setTimeout(() => {
      setRevealRollId(rollId);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [lastRoll?.rollId, lastRoll?.total]);

  // Synchronized auction sound notifications without false mount triggers
  const soundHydratedRef = useRef(false);
  const prevAuctionIdRef = useRef<string | null>(null);
  const prevBidCountRef = useRef<number>(0);
  const prevHadWinnerRef = useRef<boolean>(false);

  useEffect(() => {
    if (!soundHydratedRef.current) {
      soundHydratedRef.current = true;
      prevAuctionIdRef.current = activeAuction?.auctionId ?? null;
      prevBidCountRef.current = activeAuction?.bidCount ?? 0;
      prevHadWinnerRef.current = Boolean(
        activeAuction?.highestBidderId && activeAuction.currentBid > 0
      );
      return;
    }

    const currId = activeAuction?.auctionId ?? null;
    if (currId && currId !== prevAuctionIdRef.current) {
      playAuctionStart();
      prevAuctionIdRef.current = currId;
      prevBidCountRef.current = activeAuction?.bidCount ?? 0;
      prevHadWinnerRef.current = Boolean(
        activeAuction?.highestBidderId && activeAuction.currentBid > 0
      );
      return;
    }

    if (currId && activeAuction) {
      if (activeAuction.bidCount > prevBidCountRef.current) {
        playAuctionBid();
      }
      prevBidCountRef.current = activeAuction.bidCount;
      prevHadWinnerRef.current = Boolean(
        activeAuction.highestBidderId && activeAuction.currentBid > 0
      );
      return;
    }

    if (!currId && prevAuctionIdRef.current) {
      if (prevHadWinnerRef.current) {
        playAuctionWon();
      }
      prevAuctionIdRef.current = null;
      prevBidCountRef.current = 0;
      prevHadWinnerRef.current = false;
    }
  }, [activeAuction, turnPhase]);

  // Live countdown ticker while auction is active (updates once/sec above 5s, smoothly in final 5s)
  useEffect(() => {
    if (!activeAuction) return;
    let lastSec = -1;
    const tick = (force = false) => {
      const nextNow = roomService.getSyncedNowMs();
      const remMs = roomService.getAuctionRemainingMs(activeAuction, nextNow);
      const nextSec = Math.max(0, Math.ceil(remMs / 1000));
      if (force || remMs <= 5000 || nextSec !== lastSec) {
        lastSec = nextSec;
        setNowMs(nextNow);
      }
    };
    void roomService.syncServerClock(true).finally(() => tick(true));
    tick(true);
    const interval = window.setInterval(() => tick(false), 120);
    return () => window.clearInterval(interval);
  }, [activeAuction?.auctionId]);

  // Keep custom bid input synced to at least minRequiredBid without clobbering higher typed bids
  const minRequiredBid = useMemo(() => {
    if (!activeAuction) return 0;
    return activeAuction.currentBid > 0
      ? activeAuction.currentBid + activeAuction.minIncrement
      : activeAuction.startingBid;
  }, [activeAuction]);

  const customAuctionIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeAuction) {
      customAuctionIdRef.current = null;
      setCustomBidInput('');
      return;
    }
    const isNewAuction = customAuctionIdRef.current !== activeAuction.auctionId;
    customAuctionIdRef.current = activeAuction.auctionId;
    setCustomBidInput((prev) => {
      if (isNewAuction || !prev.trim()) {
        return String(minRequiredBid);
      }
      const parsed = Math.round(Number(prev) || 0);
      if (parsed < minRequiredBid) {
        return String(minRequiredBid);
      }
      return prev;
    });
  }, [activeAuction?.auctionId, minRequiredBid]);

  const remainingMs = activeAuction
    ? roomService.getAuctionRemainingMs(activeAuction, nowMs)
    : 0;

  // Staggered automatic settlement when timer reaches 0 (retries safely on clock drift)
  const autoSettleAttemptRef = useRef<{ auctionId: string; attempts: number } | null>(null);
  useEffect(() => {
    if (!activeAuction) {
      autoSettleAttemptRef.current = null;
      return;
    }
    if (remainingMs > 0) {
      if (autoSettleAttemptRef.current?.auctionId === activeAuction.auctionId) {
        autoSettleAttemptRef.current = null;
      }
      return;
    }

    const currentAttempt =
      autoSettleAttemptRef.current?.auctionId === activeAuction.auctionId
        ? autoSettleAttemptRef.current.attempts
        : 0;
    if (currentAttempt >= 4) return;

    const isPrimarySettler =
      (activeAuction.highestBidderId &&
        activeAuction.highestBidderId === currentPlayerId) ||
      (!activeAuction.highestBidderId &&
        activeAuction.startedById === currentPlayerId);
    const baseDelayMs = isPrimarySettler ? 120 : isBanker ? 900 : 2100;
    const delayMs = currentAttempt === 0 ? baseDelayMs : 1500 + currentAttempt * 500;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      autoSettleAttemptRef.current = {
        auctionId: activeAuction.auctionId,
        attempts: currentAttempt + 1,
      };
      void roomService.syncServerClock(true).finally(() => {
        if (cancelled) return;
        void roomService.finalizePropertyAuction(activeAuction.auctionId, false).catch(() => {});
      });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeAuction,
    remainingMs,
    currentPlayerId,
    isBanker,
  ]);

  // Landed space & deed resolution for Purchase Decision phase
  const landedSpace = useMemo(() => {
    if (
      turnPhase !== 'awaiting_purchase_decision' ||
      lastRoll?.landedSpaceIndex === undefined
    ) {
      return null;
    }
    return MONOPOLY_GLOBAL_SPACES[lastRoll.landedSpaceIndex] || null;
  }, [turnPhase, lastRoll?.landedSpaceIndex]);

  const landedDeed = useMemo(() => {
    if (!landedSpace) return null;
    return resolveSpaceDeed(landedSpace, spaceOverrides[landedSpace.index]);
  }, [landedSpace, spaceOverrides]);

  const ownedInLandedGroup = useMemo(() => {
    if (!landedDeed || !currentPlayerId) return { owned: 0, total: 0 };
    const spaces = getColorGroupSpaces(landedDeed.colorGroup);
    let owned = 0;
    for (const s of spaces) {
      const d = resolveSpaceDeed(s, spaceOverrides[s.index]);
      if (d && d.ownerId === currentPlayerId && d.ownershipStatus !== 'unowned') {
        owned += 1;
      }
    }
    return { owned, total: spaces.length };
  }, [landedDeed, currentPlayerId, spaceOverrides]);

  // Auction space & deed resolution
  const auctionSpace = useMemo(() => {
    if (!activeAuction) return null;
    return MONOPOLY_GLOBAL_SPACES[activeAuction.spaceIndex] || null;
  }, [activeAuction]);

  const auctionDeed = useMemo(() => {
    if (!auctionSpace) return null;
    return resolveSpaceDeed(auctionSpace, spaceOverrides[auctionSpace.index]);
  }, [auctionSpace, spaceOverrides]);

  const activeBiddersList = useMemo(
    () => room.players.filter((p) => !p.isBankrupt),
    [room.players]
  );

  const highestBidderPlayer = useMemo(() => {
    if (!activeAuction?.highestBidderId) return null;
    return (
      room.players.find((p) => p.id === activeAuction.highestBidderId) || null
    );
  }, [room.players, activeAuction?.highestBidderId]);

  const showDecisionModal = Boolean(
    room.boardEnabled &&
      turnPhase === 'awaiting_purchase_decision' &&
      isMyTurn &&
      landedSpace &&
      landedDeed &&
      !decisionMinimized &&
      (!lastRoll?.rollId || revealRollId === lastRoll.rollId)
  );

  const showAuctionModal = Boolean(
    activeAuction &&
      auctionSpace &&
      !auctionMinimized
  );

  const playerBalance = Number(currentPlayer?.balance ?? 0);

  const handleBuyLandedProperty = async () => {
    if (decisionBusy) return;
    setDecisionBusy('buy');
    try {
      await roomService.buyLandedProperty();
    } finally {
      setDecisionBusy(null);
    }
  };

  const handleDeclineAndAuction = async () => {
    if (decisionBusy) return;
    setDecisionBusy('auction');
    try {
      await roomService.declinePropertyAndStartAuction(auctionDurationSec);
    } finally {
      setDecisionBusy(null);
    }
  };

  const handlePlaceBid = async (amount: number) => {
    if (!activeAuction || bidBusy || passBusy || finalizeBusy) return;
    setBidBusy(true);
    try {
      await roomService.placeAuctionBid(amount);
    } finally {
      setBidBusy(false);
    }
  };

  const handlePass = async () => {
    if (!activeAuction || bidBusy || passBusy || finalizeBusy) return;
    setPassBusy(true);
    try {
      await roomService.passPropertyAuction();
    } finally {
      setPassBusy(false);
    }
  };

  const handleFinalizeNow = async (forceByBanker: boolean) => {
    if (!activeAuction || finalizeBusy) return;
    setFinalizeBusy(true);
    try {
      await roomService.finalizePropertyAuction(
        activeAuction.auctionId,
        forceByBanker
      );
    } finally {
      setFinalizeBusy(false);
    }
  };

  const quickBidOptions = useMemo(() => {
    if (!activeAuction) return [];
    const inc = activeAuction.minIncrement;
    const base = minRequiredBid;
    const candidates = [base, base + inc * 2, base + inc * 5];
    return Array.from(new Set(candidates));
  }, [activeAuction, minRequiredBid]);

  const parsedCustomBid = Math.round(Number(customBidInput) || 0);
  const canSubmitCustomBid =
    parsedCustomBid >= minRequiredBid && playerBalance >= parsedCustomBid;

  return (
    <>
      {/* 1. Landed Unowned Property Decision Modal (Active Turn Player) */}
      <AnimatePresence>
        {showDecisionModal && landedSpace && landedDeed && (
          <div
            className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 ${
              isSinhalaBoardTheme ? 'board-sinhala-font' : ''
            } si-compact-modal`}
            role="dialog"
            aria-modal="true"
            aria-label={`Purchase or auction ${landedDeed.propertyName}`}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
              onClick={onMinimizeDecision}
            />

            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
            >
              {/* Pinned Property Group Header */}
              <div
                style={{
                  backgroundColor: getDeedColorHex(landedDeed),
                  color: getDeedHeaderText(landedDeed),
                }}
                className="px-3 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/95 shadow-xs flex items-center justify-center shrink-0">
                    <BoardSpaceIllustration space={landedSpace} size={22} iconOverride={landedDeed.icon} />
                  </div>
                  <div className="min-w-0">
                    <p className="si-modal-badge text-[10px] font-bold uppercase tracking-wider opacity-85 truncate">
                      {t('auction.unownedHeader', { index: landedSpace.index })}
                    </p>
                    <h2 className="si-modal-title font-display font-extrabold text-[15px] sm:text-lg leading-tight truncate">
                      {landedDeed.propertyName}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onMinimizeDecision}
                  className="min-w-[36px] min-h-[36px] sm:min-w-[38px] sm:min-h-[38px] px-2 rounded-xl bg-black/15 hover:bg-black/25 inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                  title={t('auction.minimizeDecisionTitle')}
                  aria-label={t('auction.minimizeDecisionTitle')}
                >
                  <Minimize2 size={14} />
                  <span className="hidden sm:inline">{t('auction.minimize')}</span>
                </button>
              </div>

              {/* Pinned Property Price Summary Strip */}
              <div className="shrink-0 grid grid-cols-3 gap-1.5 px-3 py-2 sm:px-5 sm:py-2.5 bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200/80 dark:border-slate-800 text-center">
                <div className="min-w-0 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 py-1.5 sm:py-2">
                  <p className="si-modal-stat-label text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                    {t('auction.listPrice')}
                  </p>
                  <p className="si-modal-stat-val font-display font-extrabold text-[13px] sm:text-base text-slate-900 dark:text-slate-100 font-num tabular-nums truncate mt-0.5">
                    {formatMoney(landedDeed.purchasePrice, currency)}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 py-1.5 sm:py-2">
                  <p className="si-modal-stat-label text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                    {t('auction.mortgage')}
                  </p>
                  <p className="si-modal-stat-val font-display font-bold text-[13px] sm:text-base text-slate-800 dark:text-slate-200 font-num tabular-nums truncate mt-0.5">
                    {formatMoney(landedDeed.mortgageValue, currency)}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 py-1.5 sm:py-2">
                  <p className="si-modal-stat-label text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                    {t('auction.baseRent')}
                  </p>
                  <p className="si-modal-stat-val font-display font-bold text-[13px] sm:text-base text-emerald-600 dark:text-emerald-400 font-num tabular-nums truncate mt-0.5">
                    {landedDeed.colorGroup === 'utility'
                      ? t('auction.dice40x')
                      : formatMoney(landedDeed.baseRent, currency)}
                  </p>
                </div>
              </div>

              {/* Scrollable Middle Details */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 sm:px-5 sm:py-3 space-y-2 sm:space-y-2.5">
                {/* Cash & Color Set Context */}
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-2.5 py-1.5 sm:px-3 sm:py-2 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                  <span className="text-slate-600 dark:text-slate-300 truncate min-w-0">
                    {t('auction.yourCash')}{' '}
                    <strong className="font-num tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(playerBalance, currency)}
                    </strong>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-num tabular-nums shrink-0">
                    {t('auction.setOwned', { owned: ownedInLandedGroup.owned, total: ownedInLandedGroup.total })}
                  </span>
                </div>

                {playerBalance < landedDeed.purchasePrice && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                    <span className="leading-snug">
                      {t('auction.lowBalanceHint')}
                    </span>
                  </div>
                )}

                {/* Auction Countdown Selector */}
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-2 sm:p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 truncate min-w-0">
                      <Clock size={12} className="text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="truncate">{t('auction.auctionTimerLabel')}</span>
                    </span>
                    <span className="font-num tabular-nums text-[10.5px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                      {t('auction.startsAt', { amount: formatMoney(landedDeed.purchasePrice >= 500 ? 50 : 10, currency) })}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {AUCTION_DURATION_OPTIONS.map((sec) => {
                      const active = auctionDurationSec === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setAuctionDurationSec(sec)}
                          className={`min-h-[36px] sm:min-h-[38px] rounded-xl text-xs font-bold font-num tabular-nums transition-colors ${
                            active
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {sec}s
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Pinned Bottom Action Bar */}
              <div className="shrink-0 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3">
                <div className="grid grid-cols-2 gap-2">
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    disabled={
                      decisionBusy !== null ||
                      playerBalance < landedDeed.purchasePrice
                    }
                    onClick={() => void handleBuyLandedProperty()}
                    className="si-modal-btn min-h-[42px] sm:min-h-[44px] px-2.5 sm:px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-display font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 min-w-0 transition-colors"
                  >
                    <Sparkles size={14} className="shrink-0" />
                    <span className="truncate">
                      {decisionBusy === 'buy'
                        ? t('auction.buying')
                        : t('auction.buyPrice', { amount: formatMoney(landedDeed.purchasePrice, currency) })}
                    </span>
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    disabled={decisionBusy !== null}
                    onClick={() => void handleDeclineAndAuction()}
                    className="si-modal-btn min-h-[42px] sm:min-h-[44px] px-2.5 sm:px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-display font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 min-w-0 transition-colors"
                  >
                    <Gavel size={14} className="shrink-0" />
                    <span className="truncate">
                      {decisionBusy === 'auction'
                        ? t('auction.opening')
                        : t('auction.declineAndAuction')}
                    </span>
                  </motion.button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 2. Synchronized Live Timed Property Auction Modal (All Room Players) */}
      <AnimatePresence>
        {showAuctionModal && activeAuction && auctionSpace && (
          <div
            className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 ${
              isSinhalaBoardTheme ? 'board-sinhala-font' : ''
            } si-compact-modal`}
            role="dialog"
            aria-modal="true"
            aria-label={`Live auction for ${activeAuction.propertyName}`}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
              onClick={onMinimizeAuction}
            />

            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="relative z-10 w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
            >
              {/* Pinned Colored Property Header */}
              <div
                style={{
                  backgroundColor: auctionDeed
                    ? getDeedColorHex(auctionDeed)
                    : '#0F766E',
                  color: auctionDeed
                    ? getDeedHeaderText(auctionDeed)
                    : '#FFFFFF',
                }}
                className="px-3 py-2 sm:px-5 sm:py-3 flex items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/95 shadow-xs flex items-center justify-center shrink-0">
                    <BoardSpaceIllustration space={auctionSpace} size={22} iconOverride={auctionDeed?.icon} />
                  </div>
                  <div className="min-w-0">
                    <div className="si-modal-badge flex items-center gap-1 text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider opacity-90">
                      <Gavel size={10} className="shrink-0" />
                      <span className="truncate">
                        {t('auction.title')} · #{auctionSpace.index}
                      </span>
                    </div>
                    <h2 className="si-modal-title font-display font-extrabold text-[15px] sm:text-lg leading-tight truncate">
                      {activeAuction.propertyName}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onMinimizeAuction}
                  className="min-w-[36px] min-h-[36px] sm:min-w-[38px] sm:min-h-[38px] px-2 rounded-xl bg-black/15 hover:bg-black/25 inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                  title={t('auction.minimizeAuctionTitle')}
                  aria-label={t('auction.minimizeAuctionTitle')}
                >
                  <Minimize2 size={14} />
                  <span className="hidden sm:inline">{t('auction.minimize')}</span>
                </button>
              </div>

              {/* Pinned Top Summary Strip: Timer + Property Value + Current Bid + Next Min */}
              {(() => {
                const isFinalSeconds = remainingMs > 0 && remainingMs <= 8000;
                const isExpired = remainingMs <= 0;
                const totalWindow = Math.max(
                  activeAuction.durationMs,
                  activeAuction.endsAt - activeAuction.startedAt,
                  1000
                );
                const pct = isExpired
                  ? 0
                  : Math.min(100, Math.max(2, (remainingMs / totalWindow) * 100));

                return (
                  <div
                    className={`shrink-0 border-b px-3 py-2 sm:px-5 sm:py-2.5 space-y-1.5 transition-colors ${
                      isExpired
                        ? 'border-slate-300 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80'
                        : isFinalSeconds
                          ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/75 dark:bg-rose-950/35'
                          : 'border-slate-200/90 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/60'
                    }`}
                  >
                    {/* Timer Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Clock
                          size={13}
                          className={
                            isExpired
                              ? 'text-slate-500 shrink-0'
                              : isFinalSeconds
                                ? 'text-rose-600 dark:text-rose-400 animate-pulse shrink-0'
                                : 'text-amber-600 dark:text-amber-400 shrink-0'
                          }
                        />
                        <span
                          className={`si-modal-badge text-[10.5px] sm:text-xs font-extrabold uppercase tracking-wide truncate ${
                            isExpired
                              ? 'text-slate-700 dark:text-slate-300'
                              : isFinalSeconds
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {isExpired
                            ? t('auction.timeUpSettling')
                            : isFinalSeconds
                              ? t('auction.finalSeconds')
                              : t('auction.openBidding')}
                        </span>
                      </div>

                      <span
                        className={`font-display font-black text-base sm:text-xl font-num tabular-nums leading-none shrink-0 ${
                          isExpired
                            ? 'text-slate-600 dark:text-slate-300'
                            : isFinalSeconds
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {(remainingMs / 1000).toFixed(1)}s
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        style={{ transform: `scaleX(${pct / 100})` }}
                        className={`h-full w-full origin-left rounded-full transition-transform duration-100 ease-linear ${
                          isFinalSeconds ? 'bg-rose-600' : 'bg-amber-500'
                        }`}
                      />
                    </div>

                    {/* Prominent Value / Current Bid / Next Min Grid (always visible!) */}
                    <div className="grid grid-cols-3 gap-1.5 pt-0.5 text-center">
                      <div className="min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 py-1.5">
                        <p className="si-modal-stat-label text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                          {t('auction.listPrice')}
                        </p>
                        <p className="si-modal-stat-val font-display font-extrabold text-[13px] sm:text-base text-slate-900 dark:text-slate-100 font-num tabular-nums truncate mt-0.5">
                          {formatMoney(activeAuction.purchasePrice, currency)}
                        </p>
                      </div>

                      <div className="min-w-0 rounded-lg border border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/35 px-1.5 py-1.5">
                        <p className="si-modal-stat-label text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 truncate">
                          {activeAuction.currentBid > 0
                            ? t('auction.currentBidShort')
                            : t('auction.openingBid')}
                        </p>
                        <p className="si-modal-stat-val font-display font-black text-[13px] sm:text-base text-emerald-700 dark:text-emerald-400 font-num tabular-nums truncate mt-0.5">
                          {activeAuction.currentBid > 0
                            ? formatMoney(activeAuction.currentBid, currency)
                            : formatMoney(activeAuction.startingBid, currency)}
                        </p>
                      </div>

                      <div className="min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-1.5 py-1.5">
                        <p className="si-modal-stat-label text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                          {t('auction.nextMin')}
                        </p>
                        <p className="si-modal-stat-val font-display font-extrabold text-[13px] sm:text-base text-slate-900 dark:text-slate-100 font-num tabular-nums truncate mt-0.5">
                          {formatMoney(minRequiredBid, currency)}
                        </p>
                      </div>
                    </div>

                    {/* Compact Leader + Bid Activity Sub-row */}
                    <div className="flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] min-w-0">
                      <span className="text-slate-500 dark:text-slate-400 font-num tabular-nums truncate min-w-0">
                        {t('auction.bidsPlaced', {
                          count: activeAuction.bidCount,
                          unit:
                            activeAuction.bidCount === 1
                              ? t('auction.bidSingle')
                              : t('auction.bidPlural'),
                          inc: formatMoney(activeAuction.minIncrement, currency),
                        })}
                      </span>

                      {highestBidderPlayer ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 px-1.5 py-0.5 shrink-0 max-w-[46%]">
                          <BoardTokenIcon
                            color={highestBidderPlayer.color}
                            photoUrl={highestBidderPlayer.photoUrl}
                            name={highestBidderPlayer.name}
                            size={16}
                          />
                          <span className="si-modal-badge text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300 truncate">
                            {highestBidderPlayer.id === currentPlayerId
                              ? t('auction.youLead')
                              : highestBidderPlayer.name}
                          </span>
                        </span>
                      ) : (
                        <span className="si-modal-badge text-[10px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                          {t('auction.noBidsYet')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Scrollable Middle: Deed Reference & Bidders */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 sm:px-5 sm:py-2.5 space-y-2">
                {auctionDeed && (
                  <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                    <div className="min-w-0 rounded-lg border border-slate-200/80 dark:border-slate-800 px-1.5 py-1">
                      <span className="si-modal-stat-label text-[9.5px] text-slate-500 dark:text-slate-400 block truncate">
                        {t('auction.baseRent')}
                      </span>
                      <span className="font-num tabular-nums font-bold text-xs text-slate-900 dark:text-slate-100 truncate block">
                        {auctionDeed.colorGroup === 'utility'
                          ? t('auction.dice40x')
                          : formatMoney(auctionDeed.baseRent, currency)}
                      </span>
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-200/80 dark:border-slate-800 px-1.5 py-1">
                      <span className="si-modal-stat-label text-[9.5px] text-slate-500 dark:text-slate-400 block truncate">
                        {t('auction.mortgage')}
                      </span>
                      <span className="font-num tabular-nums font-bold text-xs text-slate-900 dark:text-slate-100 truncate block">
                        {formatMoney(auctionDeed.mortgageValue, currency)}
                      </span>
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-200/80 dark:border-slate-800 px-1.5 py-1">
                      <span className="si-modal-stat-label text-[9.5px] text-slate-500 dark:text-slate-400 block truncate">
                        {t('auction.yourCash')}
                      </span>
                      <span className="font-num tabular-nums font-bold text-xs text-emerald-600 dark:text-emerald-400 truncate block">
                        {formatMoney(playerBalance, currency)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Seated Bidders Status Grid */}
                <div className="space-y-1">
                  <div className="si-modal-badge flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <span>{t('auction.biddersCount', { count: activeBiddersList.length })}</span>
                    <span className="truncate max-w-[58%]">
                      {t('auction.startedBy', { name: activeAuction.startedByName })}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {activeBiddersList.map((p) => {
                      const isLeader = activeAuction.highestBidderId === p.id;
                      const hasPassed = (activeAuction.passedPlayerIds || []).includes(p.id);
                      const statusText = isLeader
                        ? t('auction.leading')
                        : hasPassed
                          ? t('auction.passed')
                          : t('common.active');

                      return (
                        <div
                          key={p.id}
                          className={`rounded-lg border px-2 py-1 flex items-center justify-between gap-1 text-[11px] min-w-0 ${
                            isLeader
                              ? 'border-emerald-400 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/35'
                              : hasPassed
                                ? 'border-slate-200/70 dark:border-slate-800/80 bg-slate-100/60 dark:bg-slate-950/40 opacity-70'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40'
                          }`}
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            <BoardTokenIcon
                              color={p.color}
                              photoUrl={p.photoUrl}
                              name={p.name}
                              size={18}
                            />
                            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {p.name}
                              {p.id === currentPlayerId ? ` (${t('common.you')})` : ''}
                            </span>
                          </div>
                          <span
                            className={`si-modal-badge text-[9px] font-extrabold uppercase tracking-wide shrink-0 ${
                              isLeader
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : hasPassed
                                  ? 'text-slate-500 dark:text-slate-400'
                                  : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {statusText}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Banker Early Close Override */}
                {isBanker && remainingMs > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={finalizeBusy}
                      onClick={() => void handleFinalizeNow(true)}
                      className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-300 underline underline-offset-2"
                    >
                      {finalizeBusy
                        ? t('auction.closingAuction')
                        : t('auction.bankerOverrideClose')}
                    </button>
                  </div>
                )}
              </div>

              {/* Pinned Bottom Bid Controls */}
              {currentPlayer && (
                <div className="shrink-0 border-t border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3 space-y-1.5 sm:space-y-2">
                  {currentPlayer.isBankrupt ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-3 py-2 text-xs text-slate-500 dark:text-slate-400 text-center">
                      {t('auction.bankruptCannotBid')}
                    </div>
                  ) : remainingMs <= 0 ? (
                    <button
                      type="button"
                      disabled={finalizeBusy}
                      onClick={() => void handleFinalizeNow(false)}
                      className="si-modal-btn w-full min-h-[42px] sm:min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 text-white font-display font-bold text-sm transition-colors"
                    >
                      {finalizeBusy
                        ? t('auction.settlingAuction')
                        : t('auction.closeAndSettle')}
                    </button>
                  ) : activeAuction.highestBidderId === currentPlayerId ? (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 text-center">
                      {t('auction.holdingHighestHint', {
                        amount: formatMoney(activeAuction.currentBid, currency),
                      })}
                    </div>
                  ) : (activeAuction.passedPlayerIds || []).includes(currentPlayer.id) ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 text-center">
                      {t('auction.passedHint')}
                    </div>
                  ) : (
                    <>
                      {/* Quick-Bid Chips */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {quickBidOptions.map((amt, idx) => {
                          const canAfford = playerBalance >= amt;
                          const label =
                            idx === 0
                              ? activeAuction.currentBid > 0
                                ? t('auction.bidAmountBtn', { amount: formatMoney(amt, currency) })
                                : t('auction.openAmountBtn', { amount: formatMoney(amt, currency) })
                              : formatMoney(amt, currency);
                          return (
                            <motion.button
                              key={amt}
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={bidBusy || passBusy || !canAfford}
                              onClick={() => void handlePlaceBid(amt)}
                              className={`si-modal-btn min-h-[42px] px-1.5 sm:px-2 rounded-xl font-display font-bold text-[11px] sm:text-xs font-num tabular-nums whitespace-nowrap transition-colors truncate ${
                                idx === 0
                                  ? 'bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white'
                                  : 'border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-45 text-emerald-800 dark:text-emerald-200'
                              }`}
                            >
                              {label}
                            </motion.button>
                          );
                        })}
                      </div>

                      {/* Custom Bid + Place Bid + Pass Row */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (canSubmitCustomBid) {
                            void handlePlaceBid(parsedCustomBid);
                          }
                        }}
                        className="flex flex-wrap sm:flex-nowrap gap-1.5"
                      >
                        <input
                          type="number"
                          min={minRequiredBid}
                          max={100000000}
                          step={1}
                          value={customBidInput}
                          onChange={(e) => setCustomBidInput(e.target.value)}
                          aria-label={t('auction.customBidAria')}
                          className="flex-1 min-w-[96px] min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-num tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="submit"
                          disabled={bidBusy || passBusy || !canSubmitCustomBid}
                          className="si-modal-btn min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-45 text-white dark:text-slate-950 font-display font-bold text-xs inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <TrendingUp size={13} className="shrink-0" />
                          <span>{bidBusy ? t('auction.bidding') : t('auction.placeBid')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={bidBusy || passBusy}
                          onClick={() => void handlePass()}
                          className="si-modal-btn min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-45 text-slate-700 dark:text-slate-200 font-display font-bold text-xs whitespace-nowrap shrink-0 transition-colors"
                        >
                          {passBusy ? t('auction.passing') : t('auction.passAuction')}
                        </button>
                      </form>

                      {playerBalance < minRequiredBid ? (
                        <p className="text-[10.5px] leading-tight text-amber-700 dark:text-amber-300 text-center">
                          {t('auction.minBidExceeds', { amount: formatMoney(minRequiredBid, currency) })}
                        </p>
                      ) : customBidInput.trim() !== '' && parsedCustomBid > playerBalance ? (
                        <p className="text-[10.5px] leading-tight text-rose-600 dark:text-rose-400 text-center">
                          {t('auction.customBidExceeds', {
                            amount: formatMoney(parsedCustomBid, currency),
                            balance: formatMoney(playerBalance, currency),
                          })}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
});
