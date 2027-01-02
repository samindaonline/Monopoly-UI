import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Coins,
  Home,
  Landmark,
  ShieldAlert,
  TrendingDown,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useMemo, useState } from 'react';
import {
  MONOPOLY_GLOBAL_SPACES,
  getDeedColorHex,
  getDeedHeaderText,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import { calculateBankruptcyEligibility } from '../utils/bankruptcyEligibility';
import {
  containsSinhalaText,
  formatMoney,
  getDevelopmentLabels,
  hasSinhalaBoardTheme,
} from '../utils/format';

export interface ResolveFundsModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  recipientLabel: string;
  amountOwed: number;
  onPayNow: () => Promise<void>;
  paying?: boolean;
  accentHex?: string;
}

export const ResolveFundsModal = memo(function ResolveFundsModal({
  open,
  onClose,
  title,
  subtitle,
  recipientLabel,
  amountOwed,
  onPayNow,
  paying = false,
  accentHex,
}: ResolveFundsModalProps) {
  const { t, lang: language } = useTranslation();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const boardCustomCards = useAppSelector((s) => s.board.customCards);
  const rentRequests = useAppSelector((s) => s.transactions.rentRequests);
  const agreements = useAppSelector((s) => s.agreements.items);
  const boardState = useAppSelector((s) => s.board.gameState);
  const currency = room.settings?.currencySymbol || '$';
  const devLabels = useMemo(
    () =>
      getDevelopmentLabels(room.settings, {
        unitSingular: t('resolveFunds.houseSingle'),
        unitPlural: t('resolveFunds.housePlural'),
        majorSingular: t('playerDeeds.hotel'),
        majorPlural: t('playerDeeds.hotel'),
      }),
    [room.settings, t]
  );
  const isSinhalaModal = useMemo(
    () =>
      hasSinhalaBoardTheme({
        language,
        settings: room.settings,
        spaceOverrides,
        customCards: boardCustomCards,
      }) ||
      containsSinhalaText(title) ||
      containsSinhalaText(subtitle) ||
      containsSinhalaText(recipientLabel),
    [language, room.settings, spaceOverrides, boardCustomCards, title, subtitle, recipientLabel]
  );
  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId);
  const currentBalance = Math.max(0, Math.round(Number(currentPlayer?.balance ?? 0)));
  const safeOwed = Math.max(0, Math.round(amountOwed));
  const stillNeeded = Math.max(0, safeOwed - currentBalance);
  const canAffordNow = currentBalance >= safeOwed;

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmSellIndex, setConfirmSellIndex] = useState<number | null>(null);
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);
  const [declaringBankrupt, setDeclaringBankrupt] = useState(false);

  const bankruptcyEligibility = useMemo(
    () =>
      calculateBankruptcyEligibility({
        player: currentPlayer,
        rentRequests,
        spaceOverrides,
        agreements,
        boardState,
        explicitAmountOwed: safeOwed,
      }),
    [currentPlayer, rentRequests, spaceOverrides, agreements, boardState, safeOwed]
  );

  const ownedProperties = useMemo(() => {
    if (!currentPlayer) return [];
    const list = MONOPOLY_GLOBAL_SPACES.filter((sp) => Boolean(sp.defaultDeed))
      .map((sp) => {
        const deed = resolveSpaceDeed(sp, spaceOverrides[sp.index]);
        if (!deed || deed.ownerId !== currentPlayer.id) return null;
        const isMortgaged = deed.ownershipStatus === 'mortgaged';
        const hasHotel = Boolean(deed.hasHotel);
        const houses = hasHotel ? 0 : Math.max(0, deed.houses);
        const buildingRefund = hasHotel
          ? Math.round((deed.hotelCost || deed.houseCost) * 0.5)
          : Math.round(deed.houseCost * 0.5);
        const sellToBankValue = Math.round(deed.purchasePrice * 0.5);
        return {
          spaceIndex: sp.index,
          deed,
          colorHex: getDeedColorHex(deed),
          headerText: getDeedHeaderText(deed),
          isMortgaged,
          hasHotel,
          houses,
          hasBuildings: hasHotel || houses > 0,
          buildingRefund,
          mortgageValue: Math.round(deed.mortgageValue),
          sellToBankValue,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    // Sort: properties with buildings first, then unmortgaged, then mortgaged
    return list.sort((a, b) => {
      const aScore = a.hasHotel ? 300 : a.houses > 0 ? 200 + a.houses : a.isMortgaged ? 0 : 100;
      const bScore = b.hasHotel ? 300 : b.houses > 0 ? 200 + b.houses : b.isMortgaged ? 0 : 100;
      if (bScore !== aScore) return bScore - aScore;
      return b.mortgageValue - a.mortgageValue;
    });
  }, [currentPlayer, spaceOverrides]);

  const handleSellBuilding = async (spaceIndex: number, isHotel: boolean) => {
    setBusyKey(`bld_${spaceIndex}`);
    try {
      await roomService.sellPropertyBuilding({
        spaceIndex,
        target: 'bank',
        hotelBankMode: isHotel ? 'downgrade_to_4_houses' : undefined,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleMortgage = async (spaceIndex: number) => {
    setBusyKey(`mtg_${spaceIndex}`);
    try {
      await roomService.togglePropertyMortgage(spaceIndex);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSellToBank = async (spaceIndex: number) => {
    setBusyKey(`sell_${spaceIndex}`);
    try {
      const ok = await roomService.sellPropertyToBank(spaceIndex);
      if (ok) {
        setConfirmSellIndex(null);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeclareBankruptcy = async () => {
    if (!bankruptcyEligibility.isEligible || declaringBankrupt) return;
    setDeclaringBankrupt(true);
    try {
      const ok = await roomService.declareSelfBankruptcy(safeOwed);
      if (ok) {
        setConfirmBankrupt(false);
        onClose();
      }
    } finally {
      setDeclaringBankrupt(false);
    }
  };

  const progressPct = safeOwed > 0 ? Math.min(100, Math.round((currentBalance / safeOwed) * 100)) : 100;

  return (
    <AnimatePresence>
      {open && (
        <div
          className={`fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 ${
            isSinhalaModal ? 'board-sinhala-font si-compact-modal' : ''
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={t('resolveFunds.ariaLabel')}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative z-10 w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div
              className={`px-3.5 sm:px-5 py-2.5 sm:py-3.5 flex items-start justify-between gap-2.5 border-b ${
                canAffordNow
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60'
              }`}
              style={
                !canAffordNow && accentHex
                  ? { borderTopWidth: 4, borderTopColor: accentHex }
                  : undefined
              }
            >
              <div className="flex items-start gap-2 min-w-0">
                <div
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    canAffordNow
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white'
                  }`}
                >
                  {canAffordNow ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                </div>
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-sm sm:text-lg text-slate-900 dark:text-slate-100 leading-tight si-modal-title">
                    {canAffordNow ? t('resolveFunds.readyToPayTitle') : title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate si-modal-sub">
                    {subtitle || t('resolveFunds.payingLabel', { recipient: recipientLabel })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                aria-label={t('resolveFunds.closeAria')}
              >
                <X size={18} />
              </button>
            </div>

            {/* Live balance & shortfall summary */}
            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-100 dark:border-slate-800 space-y-2 shrink-0 bg-slate-50/70 dark:bg-slate-950/40">
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1.5 sm:px-2.5 sm:py-2 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 si-modal-stat-label">
                    {t('resolveFunds.owedShort')}
                  </p>
                  <p className="font-num font-bold text-xs sm:text-base text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatMoney(safeOwed, currency)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1.5 sm:px-2.5 sm:py-2 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 si-modal-stat-label">
                    {t('resolveFunds.balanceShort')}
                  </p>
                  <p
                    className={`font-num font-bold text-xs sm:text-base mt-0.5 ${
                      canAffordNow
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {formatMoney(currentBalance, currency)}
                  </p>
                </div>
                <div
                  className={`rounded-xl border px-2 py-1.5 sm:px-2.5 sm:py-2 text-center ${
                    canAffordNow
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40'
                      : 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40'
                  }`}
                >
                  <p
                    className={`text-[10px] font-bold uppercase tracking-wider si-modal-stat-label ${
                      canAffordNow
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {t('resolveFunds.shortfall')}
                  </p>
                  <p
                    className={`font-num font-bold text-xs sm:text-base mt-0.5 ${
                      canAffordNow
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {canAffordNow ? formatMoney(0, currency) : formatMoney(stillNeeded, currency)}
                  </p>
                </div>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  initial={false}
                  animate={{ scaleX: Math.max(0, Math.min(1, progressPct / 100)) }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  className={`h-full w-full origin-left rounded-full ${
                    canAffordNow ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                />
              </div>

              {!canAffordNow && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 font-num pt-0.5">
                  <span>
                    {t('resolveFunds.maxLiquidatable')}{' '}
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {formatMoney(bankruptcyEligibility.maxLiquidatableValue, currency)}
                    </span>
                  </span>
                  {bankruptcyEligibility.isEligible ? (
                    <span className="font-semibold text-rose-600 dark:text-rose-400">
                      {t('resolveFunds.shortAfterLiquidation', {
                        amount: formatMoney(bankruptcyEligibility.shortfallVsMaxAssets, currency),
                      })}
                    </span>
                  ) : (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {t('resolveFunds.assetsCanCover')}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Liquidate assets list */}
            <div className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-2.5 sm:py-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 si-modal-badge">
                  {t('resolveFunds.raiseFromProperties')}
                </p>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 si-modal-badge">
                  {t('resolveFunds.ownedCount', { count: ownedProperties.length })}
                </span>
              </div>

              {ownedProperties.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center space-y-1">
                  <ShieldAlert size={20} className="mx-auto text-amber-500" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 si-modal-sub">
                    {t('resolveFunds.noPropertiesToLiquidate')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 si-modal-sub">
                    {t('resolveFunds.noPropertiesHint')}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {ownedProperties.map((item) => {
                    const isBusy = busyKey !== null && busyKey.endsWith(`_${item.spaceIndex}`);
                    const isConfirmingSell = confirmSellIndex === item.spaceIndex;
                    return (
                      <div
                        key={item.spaceIndex}
                        className={`rounded-xl border transition-colors overflow-hidden ${
                          item.isMortgaged
                            ? 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 opacity-80'
                            : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-3.5 h-8 rounded-md shrink-0 border border-black/10"
                              style={{ backgroundColor: item.colorHex }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {item.deed.propertyName}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                {item.isMortgaged ? (
                                  <span>{t('resolveFunds.mortgagedNoRent')}</span>
                                ) : item.hasHotel ? (
                                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                                    <Building2 size={12} /> {devLabels.hasCustomMajor ? `1 ${devLabels.majorSingular}` : t('resolveFunds.oneHotel')}
                                  </span>
                                ) : item.houses > 0 ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                                    <Home size={12} />{' '}
                                    {t('resolveFunds.housesCount', {
                                      count: item.houses,
                                      unit:
                                        item.houses === 1
                                          ? devLabels.unitSingular
                                          : devLabels.unitPlural,
                                    })}
                                  </span>
                                ) : (
                                  <span>{t('resolveFunds.unimprovedDeed')}</span>
                                )}
                              </p>
                            </div>
                          </div>
                        </div>

                        {!item.isMortgaged && (
                          <div className="px-3 pb-2.5 pt-0.5 flex flex-wrap gap-2">
                            {item.hasBuildings ? (
                              <button
                                type="button"
                                disabled={isBusy || busyKey !== null}
                                onClick={() => void handleSellBuilding(item.spaceIndex, item.hasHotel)}
                                className="flex-1 min-h-[40px] px-3 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <TrendingDown size={14} />
                                {item.hasHotel
                                  ? devLabels.hasCustomMajor
                                    ? `Sell ${devLabels.majorSingular} (+${formatMoney(item.buildingRefund, currency)})`
                                    : t('resolveFunds.downgradeHotel', {
                                        amount: formatMoney(item.buildingRefund, currency),
                                      })
                                  : devLabels.hasCustomUnit
                                    ? `Sell 1 ${devLabels.unitSingular} (+${formatMoney(item.buildingRefund, currency)})`
                                    : t('resolveFunds.sellOneHouse', {
                                        amount: formatMoney(item.buildingRefund, currency),
                                      })}
                              </button>
                            ) : isConfirmingSell ? (
                              <div className="w-full flex items-center gap-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-2">
                                <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex-1">
                                  {t('resolveFunds.sellToBankPrompt', {
                                    amount: formatMoney(item.sellToBankValue, currency),
                                  })}
                                </span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmSellIndex(null)}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  {t('common.cancel')}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSellToBank(item.spaceIndex)}
                                  className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                                >
                                  {isBusy ? t('resolveFunds.selling') : t('common.confirm')}
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy || busyKey !== null}
                                  onClick={() => void handleMortgage(item.spaceIndex)}
                                  className="flex-1 min-h-[40px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <Landmark size={14} />
                                  {t('resolveFunds.mortgageBtn', {
                                    amount: formatMoney(item.mortgageValue, currency),
                                  })}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || busyKey !== null}
                                  onClick={() => setConfirmSellIndex(item.spaceIndex)}
                                  className="min-h-[40px] px-3 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 disabled:opacity-50 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <Coins size={14} />
                                  {t('resolveFunds.sellBtn', {
                                    amount: formatMoney(item.sellToBankValue, currency),
                                  })}
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 shrink-0">
              {bankruptcyEligibility.isEligible && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-2 flex flex-wrap items-center justify-between gap-2">
                  {confirmBankrupt ? (
                    <>
                      <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-200 si-modal-sub">
                        {t('resolveFunds.confirmBankruptPrompt')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={declaringBankrupt}
                          onClick={() => setConfirmBankrupt(false)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 si-modal-btn"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={declaringBankrupt}
                          onClick={() => void handleDeclareBankruptcy()}
                          className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold si-modal-btn"
                        >
                          {declaringBankrupt
                            ? t('resolveFunds.filing')
                            : t('resolveFunds.confirmBankruptcy')}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-rose-800 dark:text-rose-200 si-modal-sub">
                        {t('resolveFunds.cannotCoverEvenAfter')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmBankrupt(true)}
                        className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap si-modal-btn"
                      >
                        {t('resolveFunds.declareBankruptcy')}
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] sm:min-h-[46px] px-3.5 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 si-modal-btn"
                >
                  {t('resolveFunds.later')}
                </button>
                <motion.button
                  whileTap={{ scale: canAffordNow ? 0.97 : 1 }}
                  type="button"
                  disabled={!canAffordNow || paying}
                  onClick={() => void onPayNow()}
                  className={`flex-1 min-h-[42px] sm:min-h-[46px] px-4 sm:px-5 rounded-xl font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors si-modal-btn ${
                    canAffordNow
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {paying
                    ? t('resolveFunds.paying')
                    : canAffordNow
                      ? t('resolveFunds.payNowBtn', { amount: formatMoney(safeOwed, currency) })
                      : t('resolveFunds.needMoreBtn', { amount: formatMoney(stillNeeded, currency) })}
                </motion.button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
});
