import {
  Banknote,
  Building2,
  Check,
  Clock,
  Dices,
  Eye,
  Home,
  Lock,
  Minus,
  Plus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo } from 'react';
import {
  COLOR_GROUP_META,
  getDeedColorHex,
  getDeedHeaderText,
} from '../../config/monopolyBoardConfig';
import { useTranslation } from '../../i18n';
import type { BoardSpaceConfig, Player, PropertyDeedData } from '../../types/monopoly';
import {
  applyCustomDevLabels,
  formatLoanDefaultCountdown,
  formatMoney,
  formatMortgageCountdown,
  type DevelopmentLabels,
} from '../../utils/format';
import { BoardSpaceIllustration } from '../BoardSpaceIllustration';
import { PlayerAvatar } from '../PlayerAvatar';

export interface ResolvedOwnedDeed {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
  activeRent: number;
  ownsFullGroup: boolean;
  activeGroupCount: number;
  groupOwnedCount: number;
  groupTotalCount: number;
}

export interface PledgedLoanInfo {
  loanId: string;
  lenderName: string;
  isBank: boolean;
  status: 'pending' | 'active';
  roundsRemaining: number | null;
}

interface PlayerDeedCardProps {
  entry: ResolvedOwnedDeed;
  ownerPlayer: Player | null;
  currentPlayerId: string;
  isCurrentPlayerBankrupt: boolean;
  boardEnabled: boolean;
  viewTab: 'mine' | 'all_issued';
  currency: string;
  mortgageDefaultRounds: number;
  effectiveSpendable: number;
  pledgedInfo: PledgedLoanInfo | null;
  utilityDiceVal: number;
  lastRollTotal: number | null;
  isConfirmingRent: boolean;
  propBusy: boolean;
  devLabels: DevelopmentLabels;
  onInspect: (spaceIndex: number) => void;
  onSetUtilityDice: (spaceIndex: number, nextValue: number) => void;
  onTogglePayRentConfirm: (spaceIndex: number) => void;
  onCancelPayRentConfirm: () => void;
  onConfirmPayRent: (entry: ResolvedOwnedDeed) => void;
}

export const PlayerDeedCard = memo(function PlayerDeedCard({
  entry,
  ownerPlayer,
  currentPlayerId,
  isCurrentPlayerBankrupt,
  boardEnabled,
  viewTab,
  currency,
  mortgageDefaultRounds,
  effectiveSpendable,
  pledgedInfo,
  utilityDiceVal,
  lastRollTotal,
  isConfirmingRent,
  propBusy,
  devLabels,
  onInspect,
  onSetUtilityDice,
  onTogglePayRentConfirm,
  onCancelPayRentConfirm,
  onConfirmPayRent,
}: PlayerDeedCardProps) {
  const { t } = useTranslation();
  const {
    space,
    deed,
    activeRent,
    ownsFullGroup,
    activeGroupCount,
    groupOwnedCount,
    groupTotalCount,
  } = entry;

  const groupMeta = COLOR_GROUP_META[deed.colorGroup];
  const isSelf = deed.ownerId === currentPlayerId;
  const isMortgaged = deed.ownershipStatus === 'mortgaged';
  const hasBuildings = deed.hasHotel || deed.houses > 0;
  const isPledged = Boolean(pledgedInfo);
  const isUtility = deed.colorGroup === 'utility';
  const isAirport = deed.colorGroup === 'railroad';

  const utilMult = activeGroupCount >= 2 ? 100 : 40;
  const payableAmount = isUtility ? utilMult * utilityDiceVal : Math.max(0, Math.round(activeRent));
  const tierLabel = isUtility
    ? `${utilMult}×${utilityDiceVal}`
    : isAirport
      ? `${Math.max(1, activeGroupCount)} ${
          Math.max(1, activeGroupCount) === 1
            ? t('playerDeeds.airportSingle')
            : t('playerDeeds.airportPlural')
        }`
      : deed.hasHotel
        ? devLabels.majorSingular
        : deed.houses > 0
          ? `${deed.houses} ${deed.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural}`
          : ownsFullGroup
            ? t('playerDeeds.fullSet2x')
            : t('playerDeeds.baseRent');

  const canPayRent =
    !isSelf &&
    !isMortgaged &&
    Boolean(deed.ownerId) &&
    !isCurrentPlayerBankrupt &&
    payableAmount > 0 &&
    payableAmount <= effectiveSpendable;

  const isCompleteSet =
    ownsFullGroup || (space.type !== 'property' && groupOwnedCount >= groupTotalCount);

  const statusLabel = isMortgaged
    ? t('playerDeeds.mortgaged')
    : boardEnabled && deed.hasHotel
      ? devLabels.hasCustomMajor
        ? `1 ${devLabels.majorSingular}`
        : t('playerDeeds.oneHotel')
      : boardEnabled && deed.houses > 0
        ? `${deed.houses} ${deed.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural}`
        : isCompleteSet
          ? space.type === 'property'
            ? t('playerDeeds.monopoly2x')
            : t('playerDeeds.fullSet')
          : t('playerDeeds.owned');

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition-colors ${
        isMortgaged
          ? 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70'
          : isCompleteSet
            ? 'border-emerald-300/80 dark:border-emerald-800/70 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-4px_rgba(5,150,105,0.16)]'
            : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900'
      }`}
    >
      <div>
        <button
          type="button"
          onClick={() => onInspect(space.index)}
          style={{
            backgroundColor: getDeedColorHex(deed),
            color: getDeedHeaderText(deed),
          }}
          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80 cursor-pointer ${
            isMortgaged ? 'opacity-75' : ''
          }`}
          aria-label={t('playerDeeds.inspectAria', { name: deed.propertyName })}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-white/95 shadow-xs inline-flex items-center justify-center shrink-0">
              <BoardSpaceIllustration space={space} size={22} iconOverride={deed.icon} />
            </span>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm truncate">{deed.propertyName}</p>
              <p className="text-[11px] opacity-85 truncate">
                {deed.groupName || groupMeta.label} ·{' '}
                {t('playerDeeds.spaceLabel', { index: space.index })}
              </p>
            </div>
          </div>
          <span className="text-[10px] font-extrabold uppercase tracking-wider shrink-0">
            {statusLabel}
          </span>
        </button>

        <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="flex items-center gap-1 shrink-0"
              aria-label={t('playerDeeds.groupProgressAria', {
                owned: groupOwnedCount,
                total: groupTotalCount,
                group: groupMeta.label,
              })}
            >
              {Array.from({ length: groupTotalCount }).map((_, idx) => {
                const filled = idx < groupOwnedCount;
                return (
                  <span
                    key={idx}
                    style={filled ? { backgroundColor: getDeedColorHex(deed) } : undefined}
                    className={`w-2 h-2 rounded-full ${
                      filled
                        ? 'ring-1 ring-black/10 dark:ring-white/20'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  />
                );
              })}
            </div>
            <span className="font-num tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
              {t('playerDeeds.inSetCount', {
                owned: groupOwnedCount,
                total: groupTotalCount,
              })}
            </span>
          </div>

          {viewTab === 'all_issued' ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <PlayerAvatar
                name={ownerPlayer?.name || deed.ownerName || t('common.player')}
                color={ownerPlayer?.color || '#059669'}
                photoUrl={ownerPlayer?.photoUrl}
                size="sm"
              />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[110px]">
                {ownerPlayer?.name || deed.ownerName || t('common.player')}
                {isSelf ? t('playerDeeds.youSuffix') : ''}
              </span>
            </div>
          ) : boardEnabled && space.type === 'property' && hasBuildings ? (
            <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px] shrink-0">
              {deed.hasHotel ? (
                <>
                  <Building2 size={13} />
                  <span>{devLabels.majorSingular}</span>
                </>
              ) : (
                <>
                  {Array.from({ length: deed.houses }).map((_, idx) => (
                    <Home key={idx} size={12} />
                  ))}
                </>
              )}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 px-2 py-2.5 text-center">
          <div className="px-1.5">
            <span className="block text-[10px] font-medium text-slate-400 dark:text-slate-500">
              {t('playerDeeds.activeRent')}
            </span>
            <span
              className={`font-num tabular-nums text-xs sm:text-sm font-bold block mt-0.5 truncate ${
                isMortgaged
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {isMortgaged
                ? t('playerDeeds.paused')
                : isUtility
                  ? !isSelf
                    ? formatMoney(payableAmount, currency)
                    : t('playerDeeds.diceRate', { mult: utilMult })
                  : formatMoney(activeRent, currency)}
            </span>
            {!isMortgaged && isUtility && !isSelf && (
              <span className="block font-num tabular-nums text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {utilMult}×{utilityDiceVal}
              </span>
            )}
          </div>

          <div className="px-1.5">
            <span className="block text-[10px] font-medium text-slate-400 dark:text-slate-500">
              {t('playerDeeds.deedPrice')}
            </span>
            <span className="font-num tabular-nums text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 block mt-0.5 truncate">
              {formatMoney(deed.purchasePrice, currency)}
            </span>
          </div>

          <div className="px-1.5">
            <span className="block text-[10px] font-medium text-slate-400 dark:text-slate-500">
              {t('playerDeeds.mortgageLabel')}
            </span>
            <span className="font-num tabular-nums text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 block mt-0.5 truncate">
              {formatMoney(deed.mortgageValue, currency)}
            </span>
          </div>
        </div>

        {isMortgaged &&
          mortgageDefaultRounds > 0 &&
          (() => {
            const rem =
              typeof deed.mortgageRoundsRemaining === 'number'
                ? deed.mortgageRoundsRemaining
                : mortgageDefaultRounds;
            const colorCls =
              rem <= 1
                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                : rem === 2
                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200';
            return (
              <div className="px-3.5 pb-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${colorCls}`}
                >
                  <Clock size={12} className="shrink-0" />
                  {formatMortgageCountdown(mortgageDefaultRounds, deed.mortgageRoundsRemaining)}
                </span>
              </div>
            );
          })()}

        {isPledged &&
          pledgedInfo &&
          (() => {
            const loanCountdown =
              pledgedInfo.status === 'active'
                ? formatLoanDefaultCountdown(pledgedInfo.roundsRemaining)
                : null;
            const loanColorCls =
              typeof pledgedInfo.roundsRemaining === 'number' && pledgedInfo.roundsRemaining <= 1
                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                : pledgedInfo.roundsRemaining === 2
                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200';
            return (
              <div className="px-3.5 pb-2 space-y-1.5">
                <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium inline-flex items-start gap-1.5">
                  <Lock size={12} className="shrink-0 mt-0.5" />
                  <span>
                    {isSelf
                      ? t('playerDeeds.pledgedSelf', {
                          lender: pledgedInfo.lenderName,
                          status: pledgedInfo.status,
                        })
                      : t('playerDeeds.pledgedOther', {
                          lender: pledgedInfo.lenderName,
                        })}
                  </span>
                </p>
                {loanCountdown && (
                  <div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${loanColorCls}`}
                    >
                      <Clock size={12} className="shrink-0" />
                      {loanCountdown}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        {isSelf && hasBuildings && (
          <p className="px-3.5 pb-2 text-[11px] text-amber-700 dark:text-amber-300 font-medium">
            {applyCustomDevLabels(t('playerDeeds.clearBuildingsHint'), devLabels)}
          </p>
        )}
      </div>

      <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
        {isUtility && !isSelf && !isMortgaged && (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 min-w-0">
              <Dices size={14} className="text-slate-400 shrink-0" />
              <span className="truncate">{t('playerDeeds.diceLabel', { mult: utilMult })}</span>
              {lastRollTotal !== null && utilityDiceVal !== lastRollTotal && (
                <button
                  type="button"
                  onClick={() => onSetUtilityDice(space.index, lastRollTotal)}
                  className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 whitespace-nowrap transition-colors"
                >
                  {t('playerDeeds.lastRoll', { value: lastRollTotal })}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <motion.button
                whileTap={{ scale: 0.9 }}
                type="button"
                disabled={utilityDiceVal <= 2 || propBusy}
                onClick={() => onSetUtilityDice(space.index, utilityDiceVal - 1)}
                aria-label={t('playerDeeds.decreaseDiceAria', { name: deed.propertyName })}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-colors"
              >
                <Minus size={14} />
              </motion.button>
              <span
                className="w-8 text-center font-num tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100"
                aria-live="polite"
              >
                {utilityDiceVal}
              </span>
              <motion.button
                whileTap={{ scale: 0.9 }}
                type="button"
                disabled={utilityDiceVal >= 12 || propBusy}
                onClick={() => onSetUtilityDice(space.index, utilityDiceVal + 1)}
                aria-label={t('playerDeeds.increaseDiceAria', { name: deed.propertyName })}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-colors"
              >
                <Plus size={14} />
              </motion.button>
            </div>
          </div>
        )}

        {isSelf ? (
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => onInspect(space.index)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            aria-label={t('playerDeeds.viewDeedAria', { name: deed.propertyName })}
          >
            <Eye size={14} className="shrink-0" />
            {t('playerDeeds.viewDeed')}
          </motion.button>
        ) : !isMortgaged ? (
          <div className="grid grid-cols-2 gap-2">
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              disabled={propBusy || !canPayRent}
              onClick={() => onTogglePayRentConfirm(space.index)}
              className={`min-h-[42px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                isConfirmingRent
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-white'
              }`}
            >
              <Banknote size={14} className="shrink-0" />
              {t('playerDeeds.payRent')}
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              onClick={() => onInspect(space.index)}
              className="min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              aria-label={t('playerDeeds.viewDeedAria', { name: deed.propertyName })}
            >
              <Eye size={14} className="shrink-0" />
              {t('playerDeeds.viewDeed')}
            </motion.button>
          </div>
        ) : (
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => onInspect(space.index)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            aria-label={t('playerDeeds.viewDeedAria', { name: deed.propertyName })}
          >
            <Eye size={14} className="shrink-0" />
            {t('playerDeeds.viewTitleDeed')}
          </motion.button>
        )}

        {!isSelf && !isMortgaged && payableAmount > effectiveSpendable && !isConfirmingRent && (
          <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 font-num tabular-nums">
            {t('playerDeeds.needFunds', {
              needed: formatMoney(payableAmount, currency),
              spendable: formatMoney(effectiveSpendable, currency),
            })}
          </p>
        )}

        <AnimatePresence>
          {isConfirmingRent && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.16 }}
              className="overflow-hidden border-t border-slate-200/80 dark:border-slate-800 pt-2.5 space-y-2.5 text-xs"
            >
              <p className="font-bold text-slate-900 dark:text-slate-100">
                {t('playerDeeds.confirmPayRentTitle', { name: deed.propertyName })}
              </p>
              <p className="text-slate-600 dark:text-slate-300 font-num tabular-nums">
                {t('playerDeeds.confirmPayRentBody', {
                  amount: formatMoney(payableAmount, currency),
                  tier: tierLabel,
                  owner: ownerPlayer?.name || deed.ownerName || t('playerDeeds.ownerFallback'),
                })}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={propBusy}
                  onClick={onCancelPayRentConfirm}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={propBusy || !canPayRent}
                  onClick={() => onConfirmPayRent(entry)}
                  className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Check size={14} />
                  {propBusy ? t('playerDeeds.processing') : t('playerDeeds.confirmPay')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
});
