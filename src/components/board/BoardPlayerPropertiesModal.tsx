import { ArrowRightLeft, Clock, Eye, Landmark, Lock, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  COLOR_GROUP_META,
  getDeedColorHex,
  getDeedHeaderText,
  getUnmortgageCost,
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
import { BoardTokenIcon } from '../BoardTokens';
import { ModernSelect } from '../ModernSelect';
import { PropertyActionConfirmModal } from '../PropertyActionConfirmModal';

export interface InspectedPlayerPropertyItem {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
  activeRent: number;
  ownsFullGroup: boolean;
}

interface BoardPlayerPropertiesModalProps {
  inspectedPlayer: Player | null;
  currentPlayer: Player | null;
  properties: InspectedPlayerPropertyItem[];
  pledgedRoundsBySpace: Map<number, number>;
  otherTransferPlayers: Player[];
  currency: string;
  mortgageDefaultRounds: number;
  devLabels: DevelopmentLabels;
  propActionModalMounted: boolean;
  playerPropAction: { spaceIndex: number; mode: 'mortgage' | 'sell_bank' | 'transfer' } | null;
  setPlayerPropAction: (
    val: { spaceIndex: number; mode: 'mortgage' | 'sell_bank' | 'transfer' } | null
  ) => void;
  propTransferTargetId: string;
  setPropTransferTargetId: (id: string) => void;
  propActionBusy: boolean;
  onClose: () => void;
  onInspectDeedSpace: (spaceIndex: number) => void;
  onConfirmPlayerPropertyAction: () => void;
}

export function BoardPlayerPropertiesModal({
  inspectedPlayer,
  currentPlayer,
  properties,
  pledgedRoundsBySpace,
  otherTransferPlayers,
  currency,
  mortgageDefaultRounds,
  devLabels,
  propActionModalMounted,
  playerPropAction,
  setPlayerPropAction,
  propTransferTargetId,
  setPropTransferTargetId,
  propActionBusy,
  onClose,
  onInspectDeedSpace,
  onConfirmPlayerPropertyAction,
}: BoardPlayerPropertiesModalProps) {
  const { t } = useTranslation();

  return (
    <>
      <AnimatePresence>
        {inspectedPlayer && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('board.playerPropsAria', { name: inspectedPlayer.name })}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => !propActionBusy && onClose()}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="si-compact-modal relative z-10 w-full sm:max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
            >
              <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <BoardTokenIcon
                    color={inspectedPlayer.color}
                    photoUrl={inspectedPlayer.photoUrl}
                    name={inspectedPlayer.name}
                    size={40}
                  />
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100 truncate">
                      {inspectedPlayer.name}
                      {inspectedPlayer.id === currentPlayer?.id ? t('playerDeeds.youSuffix') : ''}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {properties.length}{' '}
                      {properties.length === 1 ? t('board.propSingle') : t('board.propPlural')}
                      {inspectedPlayer.balance !== undefined
                        ? ` · ${formatMoney(inspectedPlayer.balance, currency)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={propActionBusy}
                  onClick={onClose}
                  className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center shrink-0"
                  aria-label={t('board.closePlayerPropsAria')}
                >
                  <X size={19} />
                </button>
              </div>

              <div className="p-3.5 sm:p-5 pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto space-y-2.5 sm:space-y-3">
                {properties.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t('board.noPropsOwned', { name: inspectedPlayer.name })}
                  </div>
                ) : (
                  properties.map(({ space, deed, activeRent, ownsFullGroup }) => {
                    const groupMeta = COLOR_GROUP_META[deed.colorGroup];
                    const isSelf = inspectedPlayer.id === currentPlayer?.id;
                    const hasBuildings = deed.hasHotel || deed.houses > 0;
                    const isUtility = deed.colorGroup === 'utility';

                    return (
                      <div
                        key={space.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-950/40"
                      >
                        <div
                          style={{
                            backgroundColor: getDeedColorHex(deed),
                            color: getDeedHeaderText(deed),
                          }}
                          className="px-4 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-white/95 inline-flex items-center justify-center shrink-0">
                              <BoardSpaceIllustration space={space} size={22} iconOverride={deed.icon} />
                            </span>
                            <div className="min-w-0">
                              <p className="font-display font-bold text-sm truncate">
                                {deed.propertyName}
                              </p>
                              <p className="text-[10px] opacity-85">
                                {deed.groupName || groupMeta.label} · #{space.index}
                              </p>
                            </div>
                          </div>

                          <span className="px-2 py-0.5 rounded-md bg-black/20 text-[11px] font-bold shrink-0">
                            {deed.ownershipStatus === 'mortgaged'
                              ? t('common.mortgaged')
                              : deed.hasHotel
                                ? `1 ${devLabels.majorSingular}`
                                : deed.houses > 0
                                  ? `${deed.houses} ${deed.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural}`
                                  : ownsFullGroup
                                    ? t('board.fullSet2x')
                                    : t('playerDeeds.owned')}
                          </span>
                        </div>

                        <div className="p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-slate-600 dark:text-slate-300">
                              {t('playerDeeds.activeRent')}:{' '}
                              <strong className="font-num text-emerald-600 dark:text-emerald-400">
                                {deed.ownershipStatus === 'mortgaged'
                                  ? t('common.mortgaged')
                                  : isUtility
                                    ? t('bankDeedStack.diceRuleRange')
                                    : formatMoney(activeRent, currency)}
                              </strong>
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {t('playerDeeds.mortgageLabel')}:{' '}
                              <strong className="font-num text-slate-800 dark:text-slate-200">
                                {formatMoney(deed.mortgageValue, currency)}
                              </strong>
                            </span>
                          </div>

                          {deed.ownershipStatus === 'mortgaged' &&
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
                                <div>
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${colorCls}`}
                                  >
                                    <Clock size={12} className="shrink-0" />
                                    {formatMortgageCountdown(
                                      mortgageDefaultRounds,
                                      deed.mortgageRoundsRemaining
                                    )}
                                  </span>
                                </div>
                              );
                            })()}
                          {(() => {
                            const loanRem = pledgedRoundsBySpace.get(space.index);
                            if (typeof loanRem !== 'number') return null;
                            const loanCountdown = formatLoanDefaultCountdown(loanRem);
                            if (!loanCountdown) return null;
                            const colorCls =
                              loanRem <= 1
                                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                                : loanRem === 2
                                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200';
                            return (
                              <div>
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${colorCls}`}
                                >
                                  <Lock size={12} className="shrink-0" />
                                  {t('board.loanCollateral')} · {loanCountdown}
                                </span>
                              </div>
                            );
                          })()}

                          {isSelf && hasBuildings && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                              {applyCustomDevLabels(t('board.sellTransferBuildingsHint'), devLabels)}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {isSelf && (
                              <>
                                <button
                                  type="button"
                                  disabled={propActionBusy || hasBuildings}
                                  onClick={() =>
                                    setPlayerPropAction({
                                      spaceIndex: space.index,
                                      mode: 'mortgage',
                                    })
                                  }
                                  className="min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <ShieldCheck size={14} className="text-amber-600 dark:text-amber-400" />
                                  {deed.ownershipStatus === 'mortgaged'
                                    ? t('board.unmortgage')
                                    : t('board.mortgage')}
                                </button>

                                <button
                                  type="button"
                                  disabled={
                                    propActionBusy ||
                                    hasBuildings ||
                                    otherTransferPlayers.length === 0
                                  }
                                  onClick={() => {
                                    setPropTransferTargetId(otherTransferPlayers[0]?.id || '');
                                    setPlayerPropAction({
                                      spaceIndex: space.index,
                                      mode: 'transfer',
                                    });
                                  }}
                                  className="min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <ArrowRightLeft size={14} className="text-blue-600 dark:text-blue-400" />
                                  {t('deed.transfer')}
                                </button>

                                <button
                                  type="button"
                                  disabled={propActionBusy || hasBuildings}
                                  onClick={() =>
                                    setPlayerPropAction({
                                      spaceIndex: space.index,
                                      mode: 'sell_bank',
                                    })
                                  }
                                  className="min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-45 text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <Landmark size={14} />
                                  {t('board.sellToBank')}
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onInspectDeedSpace(space.index);
                              }}
                              className="ml-auto min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Eye size={13} />
                              {applyCustomDevLabels(t('board.deedAndHouses'), devLabels)}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {propActionModalMounted &&
        (() => {
          const activeProp =
            inspectedPlayer && inspectedPlayer.id === currentPlayer?.id && playerPropAction
              ? properties.find((entry) => entry.space.index === playerPropAction.spaceIndex) || null
              : null;
          if (!activeProp || !playerPropAction) {
            return (
              <PropertyActionConfirmModal
                open={false}
                onClose={() => setPlayerPropAction(null)}
                onConfirm={() => {}}
                title=""
              />
            );
          }
          const { deed } = activeProp;
          const isMortgaged = deed.ownershipStatus === 'mortgaged';
          const unmortgageCost = getUnmortgageCost(deed.mortgageValue);
          const unmortgageInterest = Math.max(0, unmortgageCost - deed.mortgageValue);

          if (playerPropAction.mode === 'mortgage') {
            return (
              <PropertyActionConfirmModal
                open
                onClose={() => setPlayerPropAction(null)}
                onConfirm={onConfirmPlayerPropertyAction}
                title={isMortgaged ? t('deed.unmortgageProperty') : t('deed.mortgageProperty')}
                propertyName={deed.propertyName}
                propertyColorHex={getDeedColorHex(deed)}
                icon={<ShieldCheck size={18} />}
                tone={isMortgaged ? 'emerald' : 'amber'}
                amountSummary={
                  isMortgaged
                    ? {
                        label: t('deed.totalCostUnmortgage'),
                        amount: `-${formatMoney(unmortgageCost, currency)}`,
                        direction: 'pay',
                        detail: t('deed.unmortgageDetail', {
                          principal: formatMoney(deed.mortgageValue, currency),
                          interest: formatMoney(unmortgageInterest, currency),
                        }),
                      }
                    : {
                        label: t('deed.payoutFromBank'),
                        amount: `+${formatMoney(deed.mortgageValue, currency)}`,
                        direction: 'receive',
                        detail: t('deed.rentPausedMortgaged'),
                      }
                }
                description={
                  isMortgaged
                    ? t('deed.unmortgageDesc')
                    : mortgageDefaultRounds > 0
                      ? t('deed.mortgageDescTimer', {
                          count: mortgageDefaultRounds,
                          unit:
                            mortgageDefaultRounds === 1
                              ? t('settings.roundSingle')
                              : t('settings.roundPlural'),
                        })
                      : t('deed.mortgageDescNoTimer')
                }
                confirmLabel={isMortgaged ? t('board.unmortgage') : t('board.mortgage')}
                busyLabel={t('playerDeeds.processing')}
                busy={propActionBusy}
                confirmDisabled={isMortgaged && Number(currentPlayer?.balance ?? 0) < unmortgageCost}
              />
            );
          }

          if (playerPropAction.mode === 'sell_bank') {
            return (
              <PropertyActionConfirmModal
                open
                onClose={() => setPlayerPropAction(null)}
                onConfirm={onConfirmPlayerPropertyAction}
                title={t('deed.sellToBankTitle')}
                propertyName={deed.propertyName}
                propertyColorHex={getDeedColorHex(deed)}
                icon={<Landmark size={18} />}
                tone="rose"
                amountSummary={{
                  label: isMortgaged ? t('deed.bankPayout') : t('deed.payoutFromBank'),
                  amount: isMortgaged
                    ? formatMoney(0, currency)
                    : `+${formatMoney(deed.mortgageValue, currency)}`,
                  direction: isMortgaged ? 'neutral' : 'receive',
                  detail: isMortgaged
                    ? t('deed.noPayoutMortgaged')
                    : t('deed.equalMortgageValue'),
                }}
                description={t('deed.sellToBankDesc')}
                confirmLabel={t('board.sellToBank')}
                busyLabel={t('deed.selling')}
                busy={propActionBusy}
              />
            );
          }

          return (
            <PropertyActionConfirmModal
              open
              onClose={() => setPlayerPropAction(null)}
              onConfirm={onConfirmPlayerPropertyAction}
              title={t('deed.transferTitleDeed')}
              propertyName={deed.propertyName}
              propertyColorHex={getDeedColorHex(deed)}
              icon={<ArrowRightLeft size={18} />}
              tone="blue"
              description={t('deed.transferDeedDesc')}
              confirmLabel={t('deed.transferDeedBtn')}
              busyLabel={t('deed.transferring')}
              busy={propActionBusy}
              confirmDisabled={!propTransferTargetId}
            >
              <div className="space-y-1">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('deed.recipientPlayer')}
                </span>
                <ModernSelect
                  size="sm"
                  accent="blue"
                  sheetTitle={t('deed.transferDeedToSheet')}
                  placeholder={t('playerDeeds.choosePlayer')}
                  value={propTransferTargetId}
                  onChange={(val) => setPropTransferTargetId(val)}
                  options={otherTransferPlayers.map((tp) => ({
                    value: tp.id,
                    label: tp.name,
                    avatar: {
                      name: tp.name,
                      color: tp.color,
                      photoUrl: tp.photoUrl,
                      isBanker: tp.isBanker,
                    },
                  }))}
                />
              </div>
            </PropertyActionConfirmModal>
          );
        })()}
    </>
  );
}
