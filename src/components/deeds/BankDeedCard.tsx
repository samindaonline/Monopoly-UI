import { ArrowRightLeft, Building2, Clock, Eye, Gavel, Send } from 'lucide-react';
import { motion } from 'motion/react';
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
  formatDevelopmentCompact,
  formatMoney,
  formatMortgageCountdown,
  type DevelopmentLabels,
} from '../../utils/format';
import { BoardSpaceIllustration } from '../BoardSpaceIllustration';
import { PlayerAvatar } from '../PlayerAvatar';

export interface BankDeedCardEntry {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
}

interface BankDeedCardProps {
  entry: BankDeedCardEntry;
  ownerPlayer: Player | null;
  ownsFullGroup: boolean;
  currentRent: number;
  groupOwnedCount: number;
  boardEnabled: boolean;
  hasActiveAuction: boolean;
  currency: string;
  mortgageDefaultRounds: number;
  devLabels: DevelopmentLabels;
  onOpenSend: (entry: BankDeedCardEntry) => void;
  onOpenAuction: (entry: BankDeedCardEntry) => void;
  onOpenManage: (entry: BankDeedCardEntry) => void;
  onInspect: (spaceIndex: number) => void;
}

export const BankDeedCard = memo(function BankDeedCard({
  entry,
  ownerPlayer,
  ownsFullGroup,
  currentRent,
  groupOwnedCount,
  boardEnabled,
  hasActiveAuction,
  currency,
  mortgageDefaultRounds,
  devLabels,
  onOpenSend,
  onOpenAuction,
  onOpenManage,
  onInspect,
}: BankDeedCardProps) {
  const { t } = useTranslation();
  const { space, deed } = entry;
  const groupMeta = COLOR_GROUP_META[deed.colorGroup];
  const isOwned = deed.ownershipStatus !== 'unowned';
  const isUtility = deed.colorGroup === 'utility';
  const ownedUtilityMult = t('playerDeeds.diceRate', {
    mult: groupOwnedCount >= 2 ? 100 : 40,
  });

  const formatDeedPrice = (val: number) => {
    if (deed.configStatus === 'placeholder' && val === 0) return t('bankDeedStack.configurable');
    return formatMoney(val, currency);
  };

  return (
    <div className="group rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 overflow-hidden flex flex-col justify-between transition-all hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm">
      <div>
        <div
          style={{
            backgroundColor: getDeedColorHex(deed),
            color: getDeedHeaderText(deed),
          }}
          className="px-3 py-2 flex items-center justify-between gap-2"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider truncate">
            {deed.groupName || groupMeta.label}
          </span>
          <span className="font-mono text-[10px] font-bold opacity-85 shrink-0">
            #{space.index}
          </span>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 inline-flex items-center justify-center shrink-0">
              <BoardSpaceIllustration space={space} size={26} iconOverride={deed.icon} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                {deed.propertyName}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {deed.groupName || groupMeta.label}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                {t('bankDeedStack.price')}
              </span>
              <span className="font-num font-bold text-slate-900 dark:text-slate-100 truncate block">
                {formatDeedPrice(deed.purchasePrice)}
              </span>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5">
              <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                {isOwned
                  ? ownsFullGroup && !deed.hasHotel && deed.houses === 0 && deed.ownershipStatus === 'owned'
                    ? t('bankDeedStack.activeRent2x')
                    : t('bankDeedStack.activeRent')
                  : isUtility
                    ? t('bankDeedStack.rentRule')
                    : t('bankDeedStack.baseRent')}
              </span>
              <span className="font-num font-bold text-emerald-600 dark:text-emerald-400 truncate block">
                {isOwned
                  ? deed.ownershipStatus === 'mortgaged'
                    ? t('common.mortgaged')
                    : isUtility
                      ? ownedUtilityMult
                      : formatDeedPrice(currentRent)
                  : isUtility
                    ? t('bankDeedStack.diceRuleRange')
                    : formatDeedPrice(deed.baseRent)}
              </span>
            </div>
          </div>

          {isOwned && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PlayerAvatar
                  name={ownerPlayer?.name || deed.ownerName || t('common.player')}
                  color={ownerPlayer?.color || '#059669'}
                  photoUrl={ownerPlayer?.photoUrl}
                  size="sm"
                />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {ownerPlayer?.name || deed.ownerName || t('common.player')}
                </span>
              </div>

              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                  deed.ownershipStatus === 'mortgaged'
                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                    : boardEnabled && deed.hasHotel
                      ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                      : boardEnabled && deed.houses > 0
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {deed.ownershipStatus === 'mortgaged'
                  ? t('common.mortgaged')
                  : boardEnabled && (deed.hasHotel || deed.houses > 0)
                    ? deed.hasHotel && !devLabels.hasCustomMajor
                      ? t('playerDeeds.oneHotel')
                      : formatDevelopmentCompact(deed.houses, deed.hasHotel, devLabels)
                    : t('bankDeedStack.owned')}
              </span>
            </div>
          )}

          {isOwned &&
            deed.ownershipStatus === 'mortgaged' &&
            mortgageDefaultRounds > 0 &&
            (() => {
              const rem =
                typeof deed.mortgageRoundsRemaining === 'number'
                  ? deed.mortgageRoundsRemaining
                  : mortgageDefaultRounds;
              const colorCls =
                rem <= 1
                  ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200/90 dark:border-rose-900/70 text-rose-700 dark:text-rose-300'
                  : rem === 2
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900/60 text-amber-800 dark:text-amber-300'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200';
              return (
                <div
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${colorCls}`}
                >
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                    <Clock size={12} className="shrink-0" />
                    {formatMortgageCountdown(mortgageDefaultRounds, deed.mortgageRoundsRemaining)}
                  </span>
                </div>
              );
            })()}
        </div>
      </div>

      <div className="px-3.5 pb-3.5 flex items-center gap-2">
        {!isOwned ? (
          <>
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              onClick={() => onOpenSend(entry)}
              className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Send size={13} />
              {t('bankDeedStack.send')}
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              disabled={hasActiveAuction}
              onClick={() => onOpenAuction(entry)}
              title={
                hasActiveAuction
                  ? t('bankDeedStack.auctionWaitTitle')
                  : t('bankDeedStack.auctionStartTitle', { name: deed.propertyName })
              }
              className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Gavel size={13} />
              {t('bankDeedStack.startAuction')}
            </motion.button>
          </>
        ) : (
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => onOpenManage(entry)}
            className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            {boardEnabled ? <Building2 size={13} /> : <ArrowRightLeft size={13} />}
            {boardEnabled
              ? applyCustomDevLabels(t('bankDeedStack.housesManage'), devLabels)
              : t('bankDeedStack.manageDeed')}
          </motion.button>
        )}

        <button
          type="button"
          onClick={() => onInspect(space.index)}
          className="min-w-[38px] min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors"
          title={t('bankDeedStack.viewTitleDeed')}
          aria-label={t('playerDeeds.inspectAria', { name: deed.propertyName })}
        >
          <Eye size={14} />
        </button>
      </div>
    </div>
  );
});
