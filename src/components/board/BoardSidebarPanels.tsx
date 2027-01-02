import { ChevronRight, Crown, Dices, Gavel, KeyRound, Lock, ReceiptText, Send, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo } from 'react';
import { MONOPOLY_GLOBAL_SPACES } from '../../config/monopolyBoardConfig';
import { useAuctionCountdown } from '../../hooks/useAuctionCountdown';
import { useTranslation } from '../../i18n';
import type {
  BoardActivityEntry,
  BoardGameState,
  CardDeckType,
  DrawnCardState,
  PendingLandingAction,
  Player,
  PropertyAuction,
} from '../../types/monopoly';
import { formatMoney } from '../../utils/format';
import { BoardTokenIcon } from '../BoardTokens';
import { ModernSelect } from '../ModernSelect';

interface MobileAuctionButtonProps {
  activeAuction: PropertyAuction;
  onOpen: () => void;
}

const MobileAuctionButton = memo(function MobileAuctionButton({
  activeAuction,
  onOpen,
}: MobileAuctionButtonProps) {
  const { t } = useTranslation();
  const secondsLeft = useAuctionCountdown(activeAuction);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-sm font-num tabular-nums inline-flex items-center justify-center gap-2 transition-colors"
    >
      <Gavel size={15} />
      {t('board.openLiveAuctionSec', { sec: secondsLeft })}
    </button>
  );
});

interface BoardSidebarPanelsProps {
  mobilePanelTab: 'controls' | 'players' | 'activity';
  setMobilePanelTab: (tab: 'controls' | 'players' | 'activity') => void;
  board: BoardGameState | null;
  players: Player[];
  orderedPlayers: Player[];
  visualPositions: Record<string, number>;
  currentPlayer: Player | null;
  isBanker: boolean;
  isMyTurn: boolean;
  turnPhase: string;
  hasDoublesBonus: boolean;
  consecutiveDoubles: number;
  rolling: boolean;
  canRoll: boolean;
  canEndTurn: boolean;
  endingTurn: boolean;
  drawingCard: boolean;
  awaitingCardDeck: CardDeckType | null;
  activePendingCard: DrawnCardState | null;
  myPendingLanding: PendingLandingAction | null;
  activeAuction: PropertyAuction | null | undefined;
  chanceDeckLabel: string;
  chestDeckLabel: string;
  currency: string;
  jailBusy: boolean;
  jailBailAmount: number;
  myJailFreeCards: number;
  otherTransferPlayers: Player[];
  jailTransferOpen: boolean;
  setJailTransferOpen: (v: boolean | ((prev: boolean) => boolean)) => void;
  jailTransferTargetId: string;
  setJailTransferTargetId: (id: string) => void;
  onUseJailFreeCard: () => void;
  onPayJailBail: () => void;
  onTransferJailCard: () => void;
  onDrawCard: (deck: CardDeckType) => void;
  onOpenPendingCard: () => void;
  onOpenLandingModal: () => void;
  onOpenPurchaseDecision: () => void;
  onOpenAuction: () => void;
  onRollDice: () => void;
  onEndTurn: (bankerOverride?: boolean) => void;
  getSpaceName: (space: (typeof MONOPOLY_GLOBAL_SPACES)[number]) => string;
  ownedCountByPlayer: Map<string, number>;
  onInspectPlayer: (playerId: string) => void;
  activityLog: BoardActivityEntry[];
  activityPlayerFilter: string;
  setActivityPlayerFilter: (val: string) => void;
  resolvedActivityItems: Array<{ id: string; summary: string; timeLabel: string }>;
}

export const BoardSidebarPanels = memo(function BoardSidebarPanels({
  mobilePanelTab,
  setMobilePanelTab,
  board,
  players,
  orderedPlayers,
  visualPositions,
  currentPlayer,
  isBanker,
  isMyTurn,
  turnPhase,
  hasDoublesBonus,
  consecutiveDoubles,
  rolling,
  canRoll,
  canEndTurn,
  endingTurn,
  drawingCard,
  awaitingCardDeck,
  activePendingCard,
  myPendingLanding,
  activeAuction,
  chanceDeckLabel,
  chestDeckLabel,
  currency,
  jailBusy,
  jailBailAmount,
  myJailFreeCards,
  otherTransferPlayers,
  jailTransferOpen,
  setJailTransferOpen,
  jailTransferTargetId,
  setJailTransferTargetId,
  onUseJailFreeCard,
  onPayJailBail,
  onTransferJailCard,
  onDrawCard,
  onOpenPendingCard,
  onOpenLandingModal,
  onOpenPurchaseDecision,
  onOpenAuction,
  onRollDice,
  onEndTurn,
  getSpaceName,
  ownedCountByPlayer,
  onInspectPlayer,
  activityLog,
  activityPlayerFilter,
  setActivityPlayerFilter,
  resolvedActivityItems,
}: BoardSidebarPanelsProps) {
  const { t } = useTranslation();

  return (
    <aside className="w-full min-w-0 xl:w-[340px] shrink-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 items-start">
      <div className="md:hidden w-full max-w-full box-border overflow-hidden grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
        {(
          [
            { id: 'controls', label: t('board.tabControls') },
            { id: 'players', label: t('board.tabPlayersCount', { count: orderedPlayers.length }) },
            { id: 'activity', label: t('board.tabActivity') },
          ] as const
        ).map((tab) => {
          const active = mobilePanelTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobilePanelTab(tab.id)}
              className={`min-w-0 w-full min-h-[44px] px-1.5 rounded-lg text-xs font-bold transition-colors truncate ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Turn Controls Card */}
      <div
        className={`${
          mobilePanelTab === 'controls' ? 'block' : 'hidden md:block'
        } w-full max-w-full box-border overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-4 space-y-3`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
            {t('board.turnControlsTitle')}
          </h2>
          <span
            className={`max-w-full truncate px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
              isMyTurn
                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {turnPhase.replace(/_/g, ' ')}
          </span>
        </div>

        {hasDoublesBonus && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300/80 dark:border-amber-800/70 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200">
            {consecutiveDoubles === 2 ? t('board.doubles2Warn') : t('board.doublesRollAgain')}
          </div>
        )}

        {board?.lastRoll ? (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">{t('board.latestDice')}</span>
              <span className="font-num font-bold text-slate-900 dark:text-slate-100">
                {board.lastRoll.die1} + {board.lastRoll.die2} = {board.lastRoll.total}
                {board.lastRoll.isDoubles && !board.lastRoll.sentToJail ? t('board.doublesDot') : ''}
              </span>
            </div>
            <p className="text-slate-700 dark:text-slate-300">
              {t('board.landedOnSummary', {
                player: board.lastRoll.rolledByName,
                space: MONOPOLY_GLOBAL_SPACES[board.lastRoll.landedSpaceIndex]
                  ? getSpaceName(MONOPOLY_GLOBAL_SPACES[board.lastRoll.landedSpaceIndex])
                  : board.lastRoll.landedSpaceName,
              })}
              {board.lastRoll.passedGo ? t('board.passedGoDot') : ''}
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('board.noDiceYet')}</p>
        )}

        <div className="flex flex-col gap-2">
          {isBanker && !isMyTurn && (
            <button
              type="button"
              disabled={endingTurn}
              onClick={() => onEndTurn(true)}
              className="w-full min-h-[42px] px-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 text-amber-900 dark:text-amber-200 font-semibold text-xs transition-colors"
            >
              {endingTurn ? t('board.advancing') : t('board.bankerOverrideAdvance')}
            </button>
          )}

          {(currentPlayer?.inJail || myJailFreeCards > 0) && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5">
                  {currentPlayer?.inJail ? <Lock size={13} /> : <KeyRound size={13} />}
                  {currentPlayer?.inJail ? t('board.youAreInJail') : t('board.jailEscapeCards')}
                </span>
                {myJailFreeCards > 0 && (
                  <span className="font-num font-bold text-amber-700 dark:text-amber-300">
                    {myJailFreeCards}{' '}
                    {myJailFreeCards === 1
                      ? t('board.jailCardSingle')
                      : t('board.jailCardPlural')}
                  </span>
                )}
              </div>

              {currentPlayer?.inJail && (
                <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80 leading-snug">
                  {t('board.jailPanelDesc', { amount: formatMoney(jailBailAmount, currency) })}
                </p>
              )}

              <div className="flex flex-col gap-1.5">
                {currentPlayer?.inJail && myJailFreeCards > 0 && (
                  <button
                    type="button"
                    disabled={jailBusy}
                    onClick={onUseJailFreeCard}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <KeyRound size={14} />
                    {t('playerDeeds.useJailCard')}
                  </button>
                )}

                {currentPlayer?.inJail && (
                  <button
                    type="button"
                    disabled={jailBusy}
                    onClick={onPayJailBail}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/60 disabled:opacity-50 text-amber-900 dark:text-amber-200 text-xs font-num font-bold transition-colors"
                  >
                    {Number(currentPlayer.balance ?? 0) < jailBailAmount
                      ? t('board.raiseFundsBail', { amount: formatMoney(jailBailAmount, currency) })
                      : t('board.payBailAndLeave', {
                          amount: formatMoney(jailBailAmount, currency),
                        })}
                  </button>
                )}

                {myJailFreeCards > 0 && otherTransferPlayers.length > 0 && (
                  <button
                    type="button"
                    disabled={jailBusy}
                    onClick={() => {
                      setJailTransferTargetId(jailTransferTargetId || otherTransferPlayers[0]?.id || '');
                      setJailTransferOpen((v) => !v);
                    }}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Send size={13} />
                    {t('board.sendJailCardToPlayer')}
                  </button>
                )}
              </div>

              <AnimatePresence>
                {jailTransferOpen && myJailFreeCards > 0 && otherTransferPlayers.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden space-y-2 pt-1 border-t border-amber-200/80 dark:border-amber-800/60"
                  >
                    <ModernSelect
                      size="sm"
                      accent="amber"
                      sheetTitle={t('playerDeeds.sendCardSheetTitle')}
                      placeholder={t('playerDeeds.choosePlayer')}
                      value={jailTransferTargetId}
                      onChange={(val) => setJailTransferTargetId(val)}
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
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setJailTransferOpen(false)}
                        className="min-h-[34px] px-3 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={jailBusy || !jailTransferTargetId}
                        onClick={onTransferJailCard}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                      >
                        {t('playerDeeds.sendCard')}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Mobile-only single turn control cluster placed cleanly BELOW all other board actions */}
          <div className="md:hidden pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
            {isMyTurn && awaitingCardDeck && !activePendingCard && (
              <button
                type="button"
                disabled={drawingCard}
                onClick={() => onDrawCard(awaitingCardDeck)}
                className={`w-full min-h-[44px] px-4 rounded-xl disabled:opacity-50 font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors ${
                  awaitingCardDeck === 'chance'
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                <Sparkles size={15} />
                {drawingCard
                  ? t('board.drawing')
                  : t('board.drawDeckBtn', {
                      deck: awaitingCardDeck === 'chance' ? chanceDeckLabel : chestDeckLabel,
                    })}
              </button>
            )}

            {activePendingCard && (
              <button
                type="button"
                onClick={onOpenPendingCard}
                className={`w-full min-h-[44px] px-4 rounded-xl font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors ${
                  activePendingCard.deck === 'chance'
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                <Sparkles size={15} />
                {t('board.viewPendingCard')}
              </button>
            )}

            {myPendingLanding && (
              <button
                type="button"
                onClick={onOpenLandingModal}
                className="w-full min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ReceiptText size={15} />
                {myPendingLanding.type === 'tax'
                  ? t('board.payTaxAmount', { amount: formatMoney(myPendingLanding.amount, currency) })
                  : t('board.payRentAmount', { amount: formatMoney(myPendingLanding.amount, currency) })}
              </button>
            )}

            {isMyTurn && turnPhase === 'awaiting_purchase_decision' && (
              <button
                type="button"
                onClick={onOpenPurchaseDecision}
                className="w-full min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Gavel size={15} />
                {t('board.buyOrAuctionProperty')}
              </button>
            )}

            {activeAuction && (
              <MobileAuctionButton activeAuction={activeAuction} onOpen={onOpenAuction} />
            )}

            {!canEndTurn && (
              <button
                type="button"
                disabled={!canRoll || rolling}
                onClick={onRollDice}
                className={`w-full min-h-[46px] px-4 rounded-xl disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 font-display font-bold text-sm tracking-wide inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  hasDoublesBonus && canRoll
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <Dices size={18} className={rolling ? 'animate-spin' : ''} />
                {rolling
                  ? t('board.rolling')
                  : currentPlayer?.inJail
                    ? t('board.rollForDoubles')
                    : hasDoublesBonus
                      ? t('board.rollAgain')
                      : t('board.rollDice')}
              </button>
            )}

            {canEndTurn && (
              <button
                type="button"
                disabled={endingTurn}
                onClick={() => onEndTurn(false)}
                className="w-full min-h-[46px] px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white font-display font-bold text-sm transition-colors"
              >
                {endingTurn ? t('board.endingTurn') : t('board.endMyTurn')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Players List & Positions */}
      <div
        className={`${
          mobilePanelTab === 'players' ? 'block' : 'hidden md:block'
        } bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
            {t('board.playersCount', { count: orderedPlayers.length })}
          </h2>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {t('board.tapPlayerForProps')}
          </span>
        </div>

        <div className="space-y-2">
          {orderedPlayers.map((p) => {
            const activeTurn = board?.currentTurnPlayerId === p.id;
            const posIdx = visualPositions[p.id] ?? p.boardPosition ?? 0;
            const safePos = ((posIdx % 40) + 40) % 40;
            const space = MONOPOLY_GLOBAL_SPACES[safePos];
            const spaceTitle = space ? getSpaceName(space) : t('board.spaceShort', { index: safePos });
            const propCount = ownedCountByPlayer.get(p.id) || 0;

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onInspectPlayer(p.id)}
                className={`w-full text-left rounded-xl border p-2.5 flex items-center justify-between gap-2.5 transition-colors hover:border-emerald-400 dark:hover:border-emerald-600 ${
                  activeTurn
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35 ring-1 ring-emerald-500/40'
                    : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:bg-slate-50 dark:hover:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BoardTokenIcon
                    variant="board"
                    tokenId={p.tokenId}
                    color={p.color}
                    photoUrl={p.photoUrl}
                    name={p.name}
                    size={32}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                        {p.id === currentPlayer?.id ? t('playerDeeds.youSuffix') : ''}
                      </span>
                      {p.isBanker && (
                        <Crown
                          size={13}
                          className="text-amber-500 shrink-0"
                          aria-label={t('common.banker')}
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      #{safePos} · {spaceTitle} · {propCount}{' '}
                      {propCount === 1 ? t('playerDeeds.deedSingle') : t('playerDeeds.deedPlural')}
                      {p.inJail ? ` · ${t('common.inJail')}` : ''}
                      {(p.jailFreeCards ?? 0) > 0
                        ? t('board.jailCardsDot', {
                            count: p.jailFreeCards ?? 0,
                            unit:
                              (p.jailFreeCards ?? 0) === 1
                                ? t('board.jailCardSingle')
                                : t('board.jailCardPlural'),
                          })
                        : ''}
                      {p.isBankrupt ? ` · ${t('common.bankrupt')}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="text-right">
                    {p.balance !== undefined && (
                      <p className="font-num text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMoney(p.balance, currency)}
                      </p>
                    )}
                    {activeTurn && (
                      <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                        {t('board.turnShort')}
                      </span>
                    )}
                  </div>
                  <ChevronRight size={15} className="text-slate-400 shrink-0" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent Board Activity */}
      <div
        className={`${
          mobilePanelTab === 'activity' ? 'block' : 'hidden md:block'
        } md:col-span-2 xl:col-span-1 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
            {t('board.boardActivityTitle')}
          </h2>
          {activityLog.length > 0 && (
            <div className="w-full sm:w-40">
              <ModernSelect
                size="sm"
                align="right"
                sheetTitle={t('board.filterActivityByPlayer')}
                searchPlaceholder={t('playerDeeds.searchPlayers')}
                value={activityPlayerFilter}
                onChange={(val) => setActivityPlayerFilter(val)}
                options={[
                  { value: 'all', label: t('playerDeeds.allPlayers') },
                  ...players.map((p) => ({
                    value: p.id,
                    label: p.name,
                    avatar: {
                      name: p.name,
                      color: p.color,
                      photoUrl: p.photoUrl,
                      isBanker: p.isBanker,
                    },
                  })),
                ]}
              />
            </div>
          )}
        </div>

        {resolvedActivityItems.length > 0 ? (
          <ul className="space-y-2 max-h-60 overflow-y-auto pr-1 scrollbar-thin-clean">
            {resolvedActivityItems.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-3 py-2 text-xs"
              >
                <p className="text-slate-800 dark:text-slate-200 leading-snug">{item.summary}</p>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  {item.timeLabel}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {activityPlayerFilter !== 'all'
              ? t('board.noPlayerActivity')
              : t('board.noBoardActivity')}
          </p>
        )}
      </div>
    </aside>
  );
});
