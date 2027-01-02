import { Gavel, KeyRound, ReceiptText, Sparkles } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useAuctionCountdown } from '../../hooks/useAuctionCountdown';
import { useTranslation } from '../../i18n';
import type {
  CardDeckType,
  DrawnCardState,
  PendingLandingAction,
  Player,
  PropertyAuction,
  RoomSettings,
} from '../../types/monopoly';
import { formatMoney } from '../../utils/format';
import { CardDeckStack } from '../BoardMiniatures';
import { DicePair } from '../DicePair';
import { MONIVO_OWL_SRC } from '../MonivoBrand';

interface BoardCenterClusterProps {
  settings: Partial<RoomSettings> | null | undefined;
  turnSeq: number;
  lastDie1: number;
  lastDie2: number;
  rolling: boolean;
  canRoll: boolean;
  canEndTurn: boolean;
  hasDoublesBonus: boolean;
  consecutiveDoubles: number;
  rollId?: string;
  rolledByName?: string;
  isMyTurn: boolean;
  turnPhase: string;
  currentPlayer: Player | null;
  activeTurnPlayer: Player | null;
  activePendingCard: DrawnCardState | null;
  cardModalMinimized: boolean;
  myPendingLanding: PendingLandingAction | null;
  landingActionMinimized: boolean;
  awaitingCardDeck: CardDeckType | null;
  drawingCard: boolean;
  endingTurn: boolean;
  jailBusy: boolean;
  jailBailAmount: number;
  myJailFreeCards: number;
  currency: string;
  chanceDeckLabel: string;
  chestDeckLabel: string;
  landedPurchaseSpaceName: string;
  activeAuction: PropertyAuction | null | undefined;
  onRollDice: () => void;
  onUseJailFreeCard: () => void;
  onPayJailBail: () => void;
  onOpenPendingCard: () => void;
  onOpenLandingModal: () => void;
  onDrawCard: (deck: CardDeckType) => void;
  onDrawChestDeck: () => void;
  onDrawChanceDeck: () => void;
  onOpenPurchaseDecision: () => void;
  onOpenAuction: () => void;
  onEndTurn: () => void;
}

export const BoardCenterCluster = memo(function BoardCenterCluster({
  settings,
  turnSeq,
  lastDie1,
  lastDie2,
  rolling,
  canRoll,
  canEndTurn,
  hasDoublesBonus,
  consecutiveDoubles,
  rollId,
  rolledByName,
  isMyTurn,
  turnPhase,
  currentPlayer,
  activeTurnPlayer,
  activePendingCard,
  cardModalMinimized,
  myPendingLanding,
  landingActionMinimized,
  awaitingCardDeck,
  drawingCard,
  endingTurn,
  jailBusy,
  jailBailAmount,
  myJailFreeCards,
  currency,
  chanceDeckLabel,
  chestDeckLabel,
  landedPurchaseSpaceName,
  activeAuction,
  onRollDice,
  onUseJailFreeCard,
  onPayJailBail,
  onOpenPendingCard,
  onOpenLandingModal,
  onDrawCard,
  onDrawChestDeck,
  onDrawChanceDeck,
  onOpenPurchaseDecision,
  onOpenAuction,
  onEndTurn,
}: BoardCenterClusterProps) {
  const { t } = useTranslation();
  const auctionSecondsLeft = useAuctionCountdown(activeAuction);

  const { customBoardName, customEdition, customAccentHex, customSurfaceHex } = useMemo(() => {
    const boardName = settings?.boardName?.trim() || 'MONOPOLY';
    const edition = settings?.edition?.trim() || settings?.themeName?.trim() || 'Global Edition';
    const accentHex =
      settings?.boardAccentColor && /^#[0-9A-Fa-f]{6}$/.test(settings.boardAccentColor)
        ? settings.boardAccentColor
        : '#E11D48';
    const surfaceHex =
      settings?.boardSurfaceColor && /^#[0-9A-Fa-f]{6}$/.test(settings.boardSurfaceColor)
        ? settings.boardSurfaceColor
        : null;
    return {
      customBoardName: boardName,
      customEdition: edition,
      customAccentHex: accentHex,
      customSurfaceHex: surfaceHex,
    };
  }, [
    settings?.boardName,
    settings?.edition,
    settings?.themeName,
    settings?.boardAccentColor,
    settings?.boardSurfaceColor,
  ]);

  const helperText = currentPlayer?.isBankrupt
    ? t('board.helperBankrupt')
    : activePendingCard
      ? activePendingCard.drawnById === currentPlayer?.id
        ? t('board.helperPendingCardSelf')
        : t('board.helperPendingCardOther', { name: activePendingCard.drawnByName })
      : myPendingLanding
        ? myPendingLanding.type === 'tax'
          ? t('board.helperPayTax', { amount: formatMoney(myPendingLanding.amount, currency) })
          : t('board.helperPayRent', {
              amount: formatMoney(myPendingLanding.amount, currency),
              owner: myPendingLanding.ownerName || t('playerDeeds.ownerFallback'),
            })
        : turnPhase === 'auction_active' && activeAuction
          ? t('board.helperLiveAuction', {
              name: activeAuction.propertyName,
              sec: auctionSecondsLeft,
            })
          : turnPhase === 'awaiting_purchase_decision'
            ? isMyTurn
              ? t('board.helperBuyOrAuctionSelf', { name: landedPurchaseSpaceName })
              : t('board.helperBuyOrAuctionOther', {
                  name: activeTurnPlayer?.name || t('common.player'),
                })
            : !isMyTurn
              ? t('board.waitingFor', { name: activeTurnPlayer?.name || t('common.player') })
              : currentPlayer?.inJail && turnPhase === 'awaiting_roll'
                ? t('board.helperInJail')
                : turnPhase === 'awaiting_card'
                  ? t('board.helperDrawCard', {
                      deck: awaitingCardDeck === 'chance' ? chanceDeckLabel : chestDeckLabel,
                    })
                  : turnPhase === 'ready_to_end'
                    ? t('board.helperMoveComplete')
                    : hasDoublesBonus
                      ? consecutiveDoubles === 2
                        ? t('board.helperDoubles2')
                        : t('board.doublesRollAgain')
                      : t('board.helperRollMove');

  return (
    <div
      style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
      className="relative z-[1] p-4 sm:p-6 flex flex-col items-center justify-between overflow-hidden bg-slate-50/95 dark:bg-slate-950/90"
    >
      {customSurfaceHex && (
        <div
          aria-hidden="true"
          style={{ backgroundColor: customSurfaceHex }}
          className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-[0.09]"
        />
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded-2xl border border-slate-200/75 dark:border-slate-800/80"
      />

      <div className="relative z-10 w-full flex items-center justify-between gap-2 pt-0.5 px-1 sm:px-2">
        <span className="font-display font-bold text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 tracking-tight truncate">
          {settings?.name?.trim() || customEdition}
        </span>
        <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
          {t('board.spacesTurnMeta', { seq: turnSeq })}
        </span>
      </div>

      <div className="relative z-10 w-full max-w-[330px] flex flex-col items-center gap-2.5 sm:gap-3">
        <div className="flex flex-col items-center gap-1.5 text-center max-w-full px-2">
          <img
            src={MONIVO_OWL_SRC}
            alt="Monivo by Lazarus owl emblem"
            className="w-9 h-9 sm:w-11 sm:h-11 object-contain select-none pointer-events-none drop-shadow-[0_2px_6px_rgba(0,158,96,0.22)]"
            decoding="async"
          />
          <span className="font-display font-extrabold text-lg sm:text-2xl tracking-[0.16em] text-slate-900 dark:text-white leading-none uppercase break-words max-w-full">
            {customBoardName}
          </span>
          <span
            aria-hidden="true"
            style={{ backgroundColor: customAccentHex }}
            className="h-[2.5px] w-12 rounded-full"
          />
          <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-300 leading-none truncate max-w-full">
            {customEdition}
          </span>
        </div>

        <div className="w-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.16)] dark:shadow-[0_14px_32px_-12px_rgba(0,0,0,0.65)] flex flex-col items-center gap-2.5">
          <DicePair
            die1={lastDie1}
            die2={lastDie2}
            rolling={rolling}
            canRoll={canRoll}
            onRoll={onRollDice}
            isDoublesBonus={hasDoublesBonus}
            rollingLabel={t('board.rolling')}
            rollLabel={
              currentPlayer?.inJail
                ? t('board.rollForDoubles')
                : hasDoublesBonus
                  ? t('board.rollAgain')
                  : t('board.rollDice')
            }
            buttonWrapperClassName="hidden md:flex"
            helperClassName="hidden md:block"
            rollTrigger={rollId}
            rolledByName={rolledByName}
            helperText={helperText}
          />

          <div className="hidden md:flex flex-col items-center gap-2 w-full">
            {currentPlayer?.inJail && (
              <div className="w-full max-w-[230px] flex flex-col gap-1.5">
                {myJailFreeCards > 0 && (
                  <button
                    type="button"
                    disabled={jailBusy}
                    onClick={onUseJailFreeCard}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <KeyRound size={14} />
                    {t('board.useJailCard')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={jailBusy}
                  onClick={onPayJailBail}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 disabled:opacity-45 text-amber-900 dark:text-amber-200 font-num font-bold text-xs transition-colors"
                >
                  {Number(currentPlayer.balance ?? 0) < jailBailAmount
                    ? t('board.raiseFundsBail', { amount: formatMoney(jailBailAmount, currency) })
                    : t('board.bailShort', { amount: formatMoney(jailBailAmount, currency) })}
                </button>
              </div>
            )}

            {activePendingCard && cardModalMinimized && (
              <button
                type="button"
                onClick={onOpenPendingCard}
                className={`w-full max-w-[230px] min-h-[42px] px-4 rounded-xl font-display font-bold text-xs tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors ${
                  activePendingCard.deck === 'chance'
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                <Sparkles size={14} />
                {t('board.viewPendingCard')}
              </button>
            )}

            {myPendingLanding && landingActionMinimized && (
              <button
                type="button"
                onClick={onOpenLandingModal}
                className="w-full max-w-[230px] min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-display font-bold text-xs tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <ReceiptText size={14} />
                {myPendingLanding.type === 'tax'
                  ? t('board.payTaxAmount', { amount: formatMoney(myPendingLanding.amount, currency) })
                  : t('board.payRentAmount', { amount: formatMoney(myPendingLanding.amount, currency) })}
              </button>
            )}

            {isMyTurn && awaitingCardDeck && !activePendingCard && (
              <button
                type="button"
                disabled={drawingCard}
                onClick={() => onDrawCard(awaitingCardDeck)}
                className={`w-full max-w-[230px] min-h-[42px] px-4 rounded-xl font-display font-bold text-xs tracking-wide transition-colors ${
                  awaitingCardDeck === 'chance'
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                {drawingCard
                  ? t('board.drawing')
                  : t('board.drawDeckBtn', {
                      deck: awaitingCardDeck === 'chance' ? chanceDeckLabel : chestDeckLabel,
                    })}
              </button>
            )}

            {isMyTurn && turnPhase === 'awaiting_purchase_decision' && (
              <button
                type="button"
                onClick={onOpenPurchaseDecision}
                className="w-full max-w-[230px] min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-display font-bold text-xs tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Gavel size={14} />
                {t('board.buyOrAuction')}
              </button>
            )}

            {activeAuction && (
              <button
                type="button"
                onClick={onOpenAuction}
                className="w-full max-w-[230px] min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-xs tracking-wide inline-flex items-center justify-center gap-1.5 font-num tabular-nums transition-colors"
              >
                <Gavel size={14} />
                {t('board.liveAuctionSec', { sec: auctionSecondsLeft })}
              </button>
            )}

            {canEndTurn && (
              <button
                type="button"
                disabled={endingTurn}
                onClick={onEndTurn}
                className="w-full max-w-[230px] min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-display font-bold text-xs tracking-wide transition-colors"
              >
                {endingTurn ? t('board.endingTurn') : t('board.endTurn')}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="relative z-10 w-full flex flex-col items-center gap-2 pb-0.5 px-1 sm:px-2">
        <div className="grid grid-cols-2 gap-4 sm:gap-7 items-center justify-items-center w-full max-w-[330px]">
          <CardDeckStack
            deck="community_chest"
            highlighted={awaitingCardDeck === 'community_chest' && isMyTurn}
            disabled={drawingCard}
            onDraw={onDrawChestDeck}
            customLabel={chestDeckLabel}
          />
          <CardDeckStack
            deck="chance"
            highlighted={awaitingCardDeck === 'chance' && isMyTurn}
            disabled={drawingCard}
            onDraw={onDrawChanceDeck}
            customLabel={chanceDeckLabel}
          />
        </div>
      </div>
    </div>
  );
});
