import {
  ArrowRightLeft,
  Building2,
  Home,
  Landmark,
  ReceiptText,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import { getDeedColorHex } from '../../config/monopolyBoardConfig';
import { useTranslation } from '../../i18n';
import type { BoardSpaceConfig, Player, PropertyDeedData } from '../../types/monopoly';
import { applyCustomDevLabels, formatMoney, type DevelopmentLabels } from '../../utils/format';
import { ModernSelect } from '../ModernSelect';
import { PropertyActionConfirmModal } from '../PropertyActionConfirmModal';

interface DeedConfirmModalsProps {
  open: boolean;
  deed: PropertyDeedData | null;
  groupHex?: string;
  currencySymbol: string;
  currentPlayerBalance: number;
  isMortgaged: boolean;
  isCurrentOwner: boolean;
  isUnmortgagedOwner: boolean;
  hasAnyBuildings: boolean;
  nextIsHotel: boolean;
  nextBuildCost: number;
  hasNextBuildSupply: boolean;
  hasNextBuildCash: boolean;
  remainingBankHouses: number;
  mortgageDefaultRounds: number;
  unmortgageCost: number;
  unmortgageInterest: number;
  sellBuildingBankPayout: number;
  sellBuildingConfirmDisabled: boolean;
  otherActivePlayers: Player[];
  eligibleBuildingDestSpaces: Array<{ space: BoardSpaceConfig; deed: PropertyDeedData }>;
  devLabels: DevelopmentLabels;
  // State & handlers
  buyBuildingConfirmOpen: boolean;
  setBuyBuildingConfirmOpen: (open: boolean) => void;
  buyingBuilding: boolean;
  onConfirmBuyBuilding: () => void;
  sellBuildingMode: 'none' | 'bank' | 'player';
  setSellBuildingMode: (mode: 'none' | 'bank' | 'player') => void;
  hotelBankMode: 'downgrade_to_4_houses' | 'sell_all_buildings';
  setHotelBankMode: (mode: 'downgrade_to_4_houses' | 'sell_all_buildings') => void;
  buildingTargetPlayerId: string;
  setBuildingTargetPlayerId: (id: string) => void;
  buildingTargetSpaceIdx: number | null;
  setBuildingTargetSpaceIdx: (idx: number | null) => void;
  onConfirmSellBuilding: () => void;
  deedActionMode: 'none' | 'mortgage' | 'sell_bank' | 'transfer';
  setDeedActionMode: (mode: 'none' | 'mortgage' | 'sell_bank' | 'transfer') => void;
  deedTransferTargetId: string;
  setDeedTransferTargetId: (id: string) => void;
  onConfirmDeedAction: () => void;
  actionBusy: boolean;
  requestRentOpen: boolean;
  setRequestRentOpen: (open: boolean) => void;
  requestRentTargetId: string;
  setRequestRentTargetId: (id: string) => void;
  requestRentNote: string;
  setRequestRentNote: (note: string) => void;
  requestRentBusy: boolean;
  rentRequestCalc: { amount: number; basisLabel: string } | null;
  onConfirmRequestRent: () => void;
}

export function DeedConfirmModals({
  open,
  deed,
  groupHex,
  currencySymbol,
  currentPlayerBalance,
  isMortgaged,
  isCurrentOwner,
  isUnmortgagedOwner,
  hasAnyBuildings,
  nextIsHotel,
  nextBuildCost,
  hasNextBuildSupply,
  hasNextBuildCash,
  remainingBankHouses,
  mortgageDefaultRounds,
  unmortgageCost,
  unmortgageInterest,
  sellBuildingBankPayout,
  sellBuildingConfirmDisabled,
  otherActivePlayers,
  eligibleBuildingDestSpaces,
  devLabels,
  buyBuildingConfirmOpen,
  setBuyBuildingConfirmOpen,
  buyingBuilding,
  onConfirmBuyBuilding,
  sellBuildingMode,
  setSellBuildingMode,
  hotelBankMode,
  setHotelBankMode,
  buildingTargetPlayerId,
  setBuildingTargetPlayerId,
  buildingTargetSpaceIdx,
  setBuildingTargetSpaceIdx,
  onConfirmSellBuilding,
  deedActionMode,
  setDeedActionMode,
  deedTransferTargetId,
  setDeedTransferTargetId,
  onConfirmDeedAction,
  actionBusy,
  requestRentOpen,
  setRequestRentOpen,
  requestRentTargetId,
  setRequestRentTargetId,
  requestRentNote,
  setRequestRentNote,
  requestRentBusy,
  rentRequestCalc,
  onConfirmRequestRent,
}: DeedConfirmModalsProps) {
  const { t } = useTranslation();
  const dUnit = (text: string) => applyCustomDevLabels(text, devLabels);

  return (
    <>
      {/* Stacked Confirmation Popup: Buy Unit / Buy Major */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && buyBuildingConfirmOpen)}
        onClose={() => setBuyBuildingConfirmOpen(false)}
        onConfirm={onConfirmBuyBuilding}
        title={nextIsHotel ? dUnit(t('deed.buyHotel')) : dUnit(t('deed.buyHouse'))}
        propertyName={deed?.propertyName}
        propertyColorHex={groupHex}
        icon={nextIsHotel ? <Building2 size={18} /> : <Home size={18} />}
        tone={nextIsHotel ? 'rose' : 'emerald'}
        amountSummary={
          deed
            ? {
                label: t('deed.amountToPayBank'),
                amount: `-${formatMoney(nextBuildCost, currencySymbol)}`,
                direction: 'pay',
                detail: t('deed.yourBalanceDetail', {
                  bal: formatMoney(currentPlayerBalance, currencySymbol),
                }),
              }
            : undefined
        }
        description={
          nextIsHotel
            ? dUnit(t('deed.buyHotelDesc'))
            : dUnit(
                t('deed.buyHouseDesc', {
                  name: deed?.propertyName || '',
                  left: remainingBankHouses,
                })
              )
        }
        confirmLabel={nextIsHotel ? dUnit(t('deed.buyHotel')) : dUnit(t('deed.buyHouse'))}
        busyLabel={t('deed.buying')}
        busy={buyingBuilding}
        confirmDisabled={!hasNextBuildSupply || !hasNextBuildCash}
      />

      {/* Stacked Confirmation Popup: Sell Unit / Sell Major */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && sellBuildingMode !== 'none' && isCurrentOwner && hasAnyBuildings)}
        onClose={() => setSellBuildingMode('none')}
        onConfirm={onConfirmSellBuilding}
        title={deed?.hasHotel ? dUnit(t('deed.sellTitleHotel')) : dUnit(t('deed.sellTitleHouse'))}
        propertyName={deed?.propertyName}
        propertyColorHex={groupHex}
        icon={<TrendingDown size={18} />}
        tone="amber"
        amountSummary={
          sellBuildingMode === 'bank' && deed
            ? {
                label: t('deed.payoutFromBank'),
                amount: `+${formatMoney(sellBuildingBankPayout, currencySymbol)}`,
                direction: 'receive',
                detail: deed.hasHotel
                  ? hotelBankMode === 'downgrade_to_4_houses'
                    ? dUnit(t('deed.downgradesTo4'))
                    : dUnit(t('deed.sellsHotelAnd4'))
                  : dUnit(t('deed.halfHouseReturned')),
              }
            : undefined
        }
        confirmLabel={
          sellBuildingMode === 'bank'
            ? t('deed.sellToBank')
            : t('deed.sendBuilding', {
                type: deed?.hasHotel ? devLabels.majorSingular : devLabels.unitSingular,
              })
        }
        busyLabel={sellBuildingMode === 'bank' ? t('deed.selling') : t('deed.sending')}
        busy={actionBusy}
        confirmDisabled={sellBuildingConfirmDisabled}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setSellBuildingMode('bank')}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                sellBuildingMode === 'bank'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
              }`}
            >
              {t('deed.sellToBank')}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setSellBuildingMode('player')}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                sellBuildingMode === 'player'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
              }`}
            >
              {t('deed.sendToPlayer')}
            </button>
          </div>

          {sellBuildingMode === 'bank' && deed?.hasHotel && (
            <div className="space-y-2 text-xs">
              <button
                type="button"
                disabled={remainingBankHouses < 4 || actionBusy}
                onClick={() => setHotelBankMode('downgrade_to_4_houses')}
                className={`w-full p-3 rounded-xl border text-left transition-colors disabled:opacity-50 ${
                  hotelBankMode === 'downgrade_to_4_houses'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-slate-100">
                  {dUnit(
                    t('deed.downgradeTo4Btn', {
                      amount: formatMoney(Math.round(deed.hotelCost / 2), currencySymbol),
                    })
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {remainingBankHouses >= 4
                    ? dUnit(t('deed.downgradeTo4Ok'))
                    : dUnit(t('deed.downgradeTo4Need', { count: remainingBankHouses }))}
                </p>
              </button>

              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setHotelBankMode('sell_all_buildings')}
                className={`w-full p-3 rounded-xl border text-left transition-colors ${
                  hotelBankMode === 'sell_all_buildings'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-slate-100">
                  {dUnit(
                    t('deed.sellHotelAllBtn', {
                      amount: formatMoney(
                        Math.round((deed.houseCost * 4 + deed.hotelCost) / 2),
                        currencySymbol
                      ),
                    })
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {dUnit(t('deed.sellHotelAllOk'))}
                </p>
              </button>
            </div>
          )}

          {sellBuildingMode === 'bank' && deed && !deed.hasHotel && (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {dUnit(t('deed.sellOneHouseDesc', { name: deed.propertyName }))}
            </p>
          )}

          {sellBuildingMode === 'player' && deed && (
            <div className="space-y-2.5 text-xs">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('deed.sendBuildingDesc', {
                  type: deed.hasHotel ? devLabels.majorSingular : devLabels.unitSingular,
                })}
              </p>

              {otherActivePlayers.length === 0 ? (
                <p className="text-amber-700 dark:text-amber-300 font-semibold">
                  {t('deed.noOtherActivePlayers')}
                </p>
              ) : (
                <>
                  <div className="space-y-1">
                    <span className="block font-semibold text-slate-700 dark:text-slate-200">
                      {t('deed.recipientPlayer')}
                    </span>
                    <ModernSelect
                      size="sm"
                      accent="amber"
                      sheetTitle={t('deed.recipientPlayer')}
                      value={buildingTargetPlayerId}
                      onChange={(val) => setBuildingTargetPlayerId(val)}
                      options={otherActivePlayers.map((p) => ({
                        value: p.id,
                        label: p.name,
                        avatar: {
                          name: p.name,
                          color: p.color,
                          photoUrl: p.photoUrl,
                          isBanker: p.isBanker,
                        },
                      }))}
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="block font-semibold text-slate-700 dark:text-slate-200">
                      {t('deed.destinationProperty')}
                    </span>
                    {eligibleBuildingDestSpaces.length === 0 ? (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                        {t('deed.noEligibleDest', {
                          type: deed.hasHotel ? devLabels.majorSingular : devLabels.unitSingular,
                        })}
                      </p>
                    ) : (
                      <ModernSelect
                        size="sm"
                        accent="amber"
                        sheetTitle={t('deed.destinationProperty')}
                        searchPlaceholder={t('bankDeedStack.searchPlaceholder')}
                        value={
                          buildingTargetSpaceIdx !== null ? String(buildingTargetSpaceIdx) : ''
                        }
                        onChange={(val) => setBuildingTargetSpaceIdx(Number(val))}
                        options={eligibleBuildingDestSpaces.map((item) => ({
                          value: String(item.space.index),
                          label: item.deed.propertyName,
                          sublabel:
                            item.deed.houses > 0
                              ? t('deed.housesBuiltCount', {
                                  count: item.deed.houses,
                                  unit:
                                    item.deed.houses === 1
                                      ? devLabels.unitSingular
                                      : devLabels.unitPlural,
                                })
                              : dUnit(t('deed.noHousesYet')),
                          icon: (
                            <span
                              className="w-3 h-3 rounded-full ring-1 ring-black/10 shrink-0"
                              style={{
                                backgroundColor: getDeedColorHex(item.deed),
                              }}
                            />
                          ),
                        }))}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </PropertyActionConfirmModal>

      {/* Stacked Confirmation Popup: Mortgage / Unmortgage */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && deedActionMode === 'mortgage')}
        onClose={() => setDeedActionMode('none')}
        onConfirm={onConfirmDeedAction}
        title={isMortgaged ? t('deed.unmortgageProperty') : t('deed.mortgageProperty')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupHex}
        icon={<ShieldCheck size={18} />}
        tone={isMortgaged ? 'emerald' : 'amber'}
        amountSummary={
          deed
            ? isMortgaged
              ? {
                  label: t('deed.totalCostUnmortgage'),
                  amount: `-${formatMoney(unmortgageCost, currencySymbol)}`,
                  direction: 'pay',
                  detail: t('deed.unmortgageDetail', {
                    principal: formatMoney(deed.mortgageValue, currencySymbol),
                    interest: formatMoney(unmortgageInterest, currencySymbol),
                  }),
                }
              : {
                  label: t('deed.payoutFromBank'),
                  amount: `+${formatMoney(deed.mortgageValue, currencySymbol)}`,
                  direction: 'receive',
                  detail: t('deed.rentPausedMortgaged'),
                }
            : undefined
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
        confirmLabel={isMortgaged ? t('deed.unmortgageAction') : t('deed.mortgageAction')}
        busyLabel={t('playerDeeds.processing')}
        busy={actionBusy}
        confirmDisabled={Boolean(isMortgaged && currentPlayerBalance < unmortgageCost)}
      />

      {/* Stacked Confirmation Popup: Sell Property to Bank */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && deedActionMode === 'sell_bank')}
        onClose={() => setDeedActionMode('none')}
        onConfirm={onConfirmDeedAction}
        title={t('deed.sellToBankTitle')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupHex}
        icon={<Landmark size={18} />}
        tone="rose"
        amountSummary={
          deed
            ? {
                label: isMortgaged ? t('deed.bankPayout') : t('deed.payoutFromBank'),
                amount: isMortgaged
                  ? formatMoney(0, currencySymbol)
                  : `+${formatMoney(deed.mortgageValue, currencySymbol)}`,
                direction: isMortgaged ? 'neutral' : 'receive',
                detail: isMortgaged ? t('deed.noPayoutMortgaged') : t('deed.equalMortgageValue'),
              }
            : undefined
        }
        description={t('deed.sellToBankDesc')}
        confirmLabel={t('deed.sellToBank')}
        busyLabel={t('deed.selling')}
        busy={actionBusy}
      />

      {/* Stacked Confirmation Popup: Transfer Deed to Player */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && deedActionMode === 'transfer')}
        onClose={() => setDeedActionMode('none')}
        onConfirm={onConfirmDeedAction}
        title={t('deed.transferTitleDeed')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupHex}
        icon={<ArrowRightLeft size={18} />}
        tone="blue"
        description={t('deed.transferDeedDesc')}
        confirmLabel={t('deed.transferDeedBtn')}
        busyLabel={t('deed.transferring')}
        busy={actionBusy}
        confirmDisabled={!deedTransferTargetId}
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
            value={deedTransferTargetId}
            onChange={(val) => setDeedTransferTargetId(val)}
            options={otherActivePlayers.map((p) => ({
              value: p.id,
              label: p.name,
              avatar: {
                name: p.name,
                color: p.color,
                photoUrl: p.photoUrl,
                isBanker: p.isBanker,
              },
            }))}
          />
        </div>
      </PropertyActionConfirmModal>

      {/* Stacked Confirmation Popup: Request Rent */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && isUnmortgagedOwner && requestRentOpen)}
        onClose={() => setRequestRentOpen(false)}
        onConfirm={onConfirmRequestRent}
        title={t('deed.requestRent')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupHex}
        icon={<ReceiptText size={18} />}
        tone="amber"
        amountSummary={
          rentRequestCalc
            ? {
                label: t('deed.currentRentAmount'),
                amount: formatMoney(rentRequestCalc.amount, currencySymbol),
                direction: 'receive',
                detail: rentRequestCalc.basisLabel,
              }
            : undefined
        }
        description={t('deed.requestRentDesc')}
        confirmLabel={
          rentRequestCalc
            ? t('deed.sendRequestWithAmt', {
                amount: formatMoney(rentRequestCalc.amount, currencySymbol),
              })
            : t('deed.sendRequest')
        }
        busyLabel={t('deed.sending')}
        busy={requestRentBusy}
        confirmDisabled={!requestRentTargetId || !rentRequestCalc || rentRequestCalc.amount <= 0}
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('deed.selectPlayerPayer')}
            </span>
            <ModernSelect
              size="sm"
              accent="amber"
              sheetTitle={t('deed.requestRentFromSheet')}
              placeholder={t('playerDeeds.choosePlayer')}
              value={requestRentTargetId}
              onChange={(val) => setRequestRentTargetId(val)}
              options={otherActivePlayers.map((p) => ({
                value: p.id,
                label: p.name,
                sublabel: p.inJail ? t('common.inJail') : t('deed.activePlayerSub'),
                avatar: {
                  name: p.name,
                  color: p.color,
                  photoUrl: p.photoUrl,
                  isBanker: p.isBanker,
                },
              }))}
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="deed-request-rent-note"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {t('deed.noteOptional')}
            </label>
            <input
              id="deed-request-rent-note"
              type="text"
              maxLength={120}
              value={requestRentNote}
              onChange={(e) => setRequestRentNote(e.target.value)}
              placeholder={t('deed.rentNotePlaceholder')}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>
      </PropertyActionConfirmModal>
    </>
  );
}
