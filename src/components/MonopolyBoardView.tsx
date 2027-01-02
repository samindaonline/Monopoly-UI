import {
  ArrowRightLeft,
  Building2,
  ChevronRight,
  Clock,
  Crown,
  Dices,
  Eye,
  Gavel,
  Home,
  KeyRound,
  Landmark,
  Lock,
  ReceiptText,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BANK_TOTAL_HOTELS,
  BANK_TOTAL_HOUSES,
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getCurrentDeedRent,
  getDeedColorHex,
  getDeedHeaderText,
  getGridPositionForSpace,
  getSpaceTaxAmount,
  getUnmortgageCost,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setActionBannerError,
  setAuctionModalMinimized,
  setDecisionModalMinimized,
} from '../store/slices/uiSlice';
import type {
  BoardActivityEntry,
  BoardSpaceConfig,
  BoardSpaceOverride,
  CardDeckType,
  Player,
  PropertyDeedData,
} from '../types/monopoly';
import {
  formatLoanDefaultCountdown,
  formatMoney,
  formatMortgageCountdown,
  formatTileRoundsShort,
  formatTimeShort,
  getDevelopmentLabels,
  getJailBailFine,
  getMortgageDefaultRounds,
  hasSinhalaBoardTheme,
  type DevelopmentLabels,
} from '../utils/format';
import { getSharedDoublesState } from '../utils/rentHelpers';
import { playBoardStep, playCardDraw } from '../utils/soundEffects';
import { DrawnCardModal } from './BoardCardModal';
import { MONIVO_OWL_SRC } from './MonivoBrand';
import {
  BoardCornerArtwork,
  CardDeckStack,
  MiniHotel,
  MiniHouse,
} from './BoardMiniatures';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { BoardTokenIcon } from './BoardTokens';
import { DicePair } from './DicePair';
import { ModernSelect } from './ModernSelect';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { PropertyActionConfirmModal } from './PropertyActionConfirmModal';

const LazyDeedCardModal = lazyWithRetry(() =>
  import('./DeedCardModal').then((m) => ({ default: m.DeedCardModal }))
);
const LazyLandingActionModal = lazyWithRetry(() =>
  import('./LandingActionModal').then((m) => ({ default: m.LandingActionModal }))
);
const LazyResolveFundsModal = lazyWithRetry(() =>
  import('./ResolveFundsModal').then((m) => ({ default: m.ResolveFundsModal }))
);

const EMPTY_TILE_PLAYERS: Player[] = [];
const BOARD_GRID_POSITIONS = MONOPOLY_GLOBAL_SPACES.map((space) =>
  getGridPositionForSpace(space.index)
);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface BoardTileCellProps {
  space: BoardSpaceConfig;
  pos: ReturnType<typeof getGridPositionForSpace>;
  override?: BoardSpaceOverride;
  deed: PropertyDeedData | null;
  spaceName: string;
  playersHere: Player[];
  isActiveSpot: boolean;
  shouldPromptDraw: boolean;
  ownerColor?: string;
  isPledged: boolean;
  mortgageRoundsLeft: number | null;
  loanRoundsLeft: number | null;
  mortgageDefaultRounds: number;
  currency: string;
  currentTurnPlayerId?: string;
  devLabels: DevelopmentLabels;
  onSelect: (space: BoardSpaceConfig) => void;
}

const BoardTileCell = memo(function BoardTileCell({
  space,
  pos,
  override,
  deed,
  spaceName,
  playersHere,
  isActiveSpot,
  shouldPromptDraw,
  ownerColor,
  isPledged,
  mortgageRoundsLeft,
  loanRoundsLeft,
  mortgageDefaultRounds,
  currency,
  currentTurnPlayerId,
  devLabels,
  onSelect,
}: BoardTileCellProps) {
  const { t } = useTranslation();
  const groupKey = deed?.colorGroup ?? space.colorGroup;
  const groupMeta = groupKey ? COLOR_GROUP_META[groupKey] : null;
  const isCityProperty = space.type === 'property';
  const hasColorBand = Boolean(
    groupMeta && (isCityProperty || space.type === 'railroad' || space.type === 'utility')
  );
  const isMortgaged = deed?.ownershipStatus === 'mortgaged';
  const isOwned = Boolean(deed && deed.ownershipStatus !== 'unowned' && deed.ownerId);
  const countdownCandidates = [mortgageRoundsLeft, loanRoundsLeft].filter(
    (v): v is number => typeof v === 'number'
  );
  const tileCountdownRounds =
    countdownCandidates.length > 0 ? Math.min(...countdownCandidates) : null;
  const mortgageTooltipText =
    mortgageRoundsLeft !== null
      ? formatMortgageCountdown(mortgageDefaultRounds, deed?.mortgageRoundsRemaining)
      : null;
  const loanTooltipText =
    loanRoundsLeft !== null ? formatLoanDefaultCountdown(loanRoundsLeft) : null;
  const isCorner = pos.side === 'corner';

  const drawPromptRing = shouldPromptDraw
    ? space.type === 'chance'
      ? 'animate-pulse ring-2 ring-inset ring-amber-500 dark:ring-amber-400 z-20'
      : 'animate-pulse ring-2 ring-inset ring-sky-500 dark:ring-sky-400 z-20'
    : '';

  const jailedPlayers =
    space.type === 'corner_jail' ? playersHere.filter((p) => p.inJail) : EMPTY_TILE_PLAYERS;
  const visitingPlayers =
    space.type === 'corner_jail' ? playersHere.filter((p) => !p.inJail) : playersHere;

  return (
    <button
      type="button"
      onClick={() => onSelect(space)}
      style={{
        gridRowStart: pos.row,
        gridColumnStart: pos.col,
      }}
      title={`${space.index}. ${spaceName}${
        deed && deed.ownershipStatus !== 'unowned'
          ? t('board.tileTitleOwned', {
              name: deed.ownerName || t('common.player'),
              mortgaged: isMortgaged ? ` (${t('common.mortgaged')})` : '',
            })
          : ''
      }${mortgageTooltipText ? ` · ${mortgageTooltipText}` : ''}${
        isPledged
          ? ` · ${t('board.loanCollateral')}${loanTooltipText ? ` (${loanTooltipText})` : ''}`
          : ''
      }`}
      className={`relative z-[1] flex flex-col justify-between overflow-hidden text-left select-none transition-colors duration-150 focus:outline-none focus:z-20 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 ${
        isActiveSpot
          ? 'bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-inset ring-emerald-500 dark:ring-emerald-400 z-10'
          : isMortgaged
            ? 'bg-slate-100/95 dark:bg-slate-950/80 hover:bg-slate-100 dark:hover:bg-slate-900'
            : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/90'
      } ${drawPromptRing}`}
    >
      {/* Crisp outer-edge Owner Color Bar */}
      {!isCorner && isOwned && ownerColor && (
        <span
          aria-hidden="true"
          style={{ backgroundColor: ownerColor }}
          className={`pointer-events-none absolute z-10 ${
            pos.side === 'bottom'
              ? 'inset-x-0 bottom-0 h-[3px]'
              : pos.side === 'top'
                ? 'inset-x-0 top-0 h-[3px]'
                : pos.side === 'left'
                  ? 'inset-y-0 left-0 w-[3px]'
                  : 'inset-y-0 right-0 w-[3px]'
          }`}
        />
      )}

      {/* Clean Flat Color Header Strip oriented toward center */}
      {hasColorBand && groupMeta && (
        <div
          style={{
            backgroundColor: deed ? getDeedColorHex(deed) : groupMeta.hex,
          }}
          className={`z-[2] flex items-center justify-center gap-[2px] ${
            isMortgaged ? 'opacity-50' : ''
          } ${
            pos.side === 'bottom'
              ? `relative w-full ${isCityProperty ? 'h-[22%]' : 'h-[12%]'} border-b border-black/10 dark:border-white/10 shrink-0`
              : pos.side === 'top'
                ? `relative w-full ${isCityProperty ? 'h-[22%]' : 'h-[12%]'} border-t border-black/10 dark:border-white/10 order-last shrink-0`
                : pos.side === 'left'
                  ? `absolute inset-y-0 right-0 ${isCityProperty ? 'w-[20%]' : 'w-[12%]'} border-l border-black/10 dark:border-white/10 flex-col`
                  : `absolute inset-y-0 left-0 ${isCityProperty ? 'w-[20%]' : 'w-[12%]'} border-r border-black/10 dark:border-white/10 flex-col`
          }`}
        >
          {isCityProperty && deed && deed.ownershipStatus === 'owned' && deed.hasHotel && (
            <MiniHotel
              size={pos.side === 'left' || pos.side === 'right' ? 13 : 16}
              title={devLabels.majorSingular}
            />
          )}
          {isCityProperty &&
            deed &&
            deed.ownershipStatus === 'owned' &&
            !deed.hasHotel &&
            deed.houses > 0 &&
            Array.from({ length: deed.houses }).map((_, idx) => (
              <MiniHouse
                key={idx}
                size={pos.side === 'left' || pos.side === 'right' ? 10 : 12}
                title={`${deed.houses} ${deed.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural}`}
              />
            ))}
        </div>
      )}

      {/* Clean Minimal Mortgaged Overlay & Countdown Badge */}
      {!isCorner && isMortgaged && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-[2px] bg-slate-100/45 dark:bg-slate-950/50"
        >
          <span className="px-1.5 py-[2px] rounded-[4px] border border-rose-300/90 dark:border-rose-700/80 bg-white/95 dark:bg-slate-900/95 text-[6px] sm:text-[6.5px] font-bold tracking-wide text-rose-700 dark:text-rose-400 shadow-2xs leading-none">
            {t('common.mortgaged')}
          </span>
          {tileCountdownRounds !== null && (
            <span
              className={`px-1.5 py-[1.5px] rounded-[4px] border font-mono text-[6px] sm:text-[7px] font-bold tabular-nums leading-none shadow-2xs ${
                tileCountdownRounds <= 1
                  ? 'border-rose-400 bg-rose-600 text-white'
                  : tileCountdownRounds === 2
                    ? 'border-amber-400 bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200'
                    : 'border-slate-300 dark:border-slate-600 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200'
              }`}
            >
              {formatTileRoundsShort(tileCountdownRounds)}
            </span>
          )}
        </span>
      )}

      {/* Corner Content */}
      {isCorner ? (
        <BoardCornerArtwork space={space} iconOverride={override?.icon} />
      ) : (
        <div
          className={`flex-1 flex flex-col items-center justify-between text-center px-1 py-1.5 min-w-0 ${
            isMortgaged ? 'opacity-55' : ''
          } ${
            hasColorBand && pos.side === 'left'
              ? isCityProperty
                ? 'pr-[22%]'
                : 'pr-[14%]'
              : hasColorBand && pos.side === 'right'
                ? isCityProperty
                  ? 'pl-[22%]'
                  : 'pl-[14%]'
                : ''
          }`}
        >
          <span className="text-[7px] sm:text-[8.5px] font-semibold leading-[1.1] tracking-[-0.01em] text-slate-900 dark:text-slate-100 line-clamp-2 break-words w-full">
            {spaceName}
          </span>

          <BoardSpaceIllustration
            space={space}
            size={pos.side === 'left' || pos.side === 'right' ? 16 : 19}
            iconOverride={override?.icon}
            darkAdaptive
            className="shrink-0"
          />

          {deed ? (
            <div className="flex flex-col items-center gap-[1px] max-w-full">
              {!isMortgaged && loanRoundsLeft !== null && (
                <span
                  className={`inline-flex items-center gap-[2px] px-1 py-[1px] rounded-[3px] border font-mono text-[5.5px] sm:text-[6.5px] font-bold tabular-nums leading-none ${
                    loanRoundsLeft <= 1
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-100 dark:bg-rose-950/90 text-rose-700 dark:text-rose-300'
                      : loanRoundsLeft === 2
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-100 dark:bg-amber-950/90 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Lock size={6} strokeWidth={2.2} className="shrink-0" />
                  {formatTileRoundsShort(loanRoundsLeft)}
                </span>
              )}
              <div className="flex items-center justify-center gap-1 max-w-full">
                {isOwned && ownerColor && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: ownerColor }}
                    className="w-[5px] h-[5px] rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/25"
                  />
                )}
                {isPledged && loanRoundsLeft === null && (
                  <Lock
                    size={7}
                    strokeWidth={2}
                    className="text-amber-600 dark:text-amber-400 shrink-0"
                    aria-label={t('board.loanCollateral')}
                  />
                )}
                <span className="font-mono text-[6.5px] sm:text-[7.5px] font-medium tabular-nums text-slate-600 dark:text-slate-400 truncate">
                  {deed.purchasePrice > 0
                    ? formatMoney(deed.purchasePrice, currency)
                    : t('board.tileDeedFallback')}
                </span>
              </div>
            </div>
          ) : space.type === 'tax' ? (
            <span className="font-mono text-[6.5px] sm:text-[7.5px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
              {formatMoney(getSpaceTaxAmount(space, override), currency)}
            </span>
          ) : (
            <span className="font-mono text-[6px] tabular-nums text-slate-400 dark:text-slate-500">
              #{space.index}
            </span>
          )}
        </div>
      )}

      {/* Player Tokens: separate In Jail inner square vs Just Visiting on corner_jail */}
      {space.type === 'corner_jail' ? (
        <>
          {jailedPlayers.length > 0 && (
            <div className="absolute top-0 right-0 w-[68%] h-[68%] z-20 flex flex-wrap items-center justify-center gap-0.5 pointer-events-none pt-5 px-0.5">
              {jailedPlayers.map((p) => {
                const isTurnOwner = currentTurnPlayerId === p.id;
                const tokenSize = jailedPlayers.length > 2 ? 17 : 21;
                return (
                  <div
                    key={p.id}
                    title={`${p.name}${isTurnOwner ? t('board.activeTurnParen') : ''} · ${t('common.inJail')}`}
                    className="rounded-full transition-transform duration-150"
                  >
                    <BoardTokenIcon
                      variant="board"
                      tokenId={p.tokenId}
                      color={p.color}
                      photoUrl={p.photoUrl}
                      name={p.name}
                      size={tokenSize}
                    />
                  </div>
                );
              })}
            </div>
          )}
          {visitingPlayers.length > 0 && (
            <div className="absolute inset-x-0.5 bottom-1 z-20 flex flex-wrap items-center justify-center gap-0.5 pointer-events-none">
              {visitingPlayers.map((p) => {
                const isTurnOwner = currentTurnPlayerId === p.id;
                const tokenSize = visitingPlayers.length > 2 ? 18 : 22;
                return (
                  <div
                    key={p.id}
                    title={`${p.name}${isTurnOwner ? t('board.activeTurnParen') : ''}`}
                    className="rounded-full transition-transform duration-150"
                  >
                    <BoardTokenIcon
                      variant="board"
                      tokenId={p.tokenId}
                      color={p.color}
                      photoUrl={p.photoUrl}
                      name={p.name}
                      size={tokenSize}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        playersHere.length > 0 && (
          <div
            className={`absolute inset-x-0.5 z-20 flex flex-wrap items-center justify-center gap-0.5 pointer-events-none ${
              pos.side === 'bottom' ? 'bottom-1.5' : 'bottom-1'
            }`}
          >
            {playersHere.map((p) => {
              const isTurnOwner = currentTurnPlayerId === p.id;
              const tokenSize = isCorner
                ? playersHere.length > 2
                  ? 20
                  : 25
                : playersHere.length > 2
                  ? 17
                  : 21;
              return (
                <div
                  key={p.id}
                  title={`${p.name}${isTurnOwner ? t('board.activeTurnParen') : ''}`}
                  className="rounded-full transition-transform duration-150"
                >
                  <BoardTokenIcon
                    variant="board"
                    tokenId={p.tokenId}
                    color={p.color}
                    photoUrl={p.photoUrl}
                    name={p.name}
                    size={tokenSize}
                  />
                </div>
              );
            })}
          </div>
        )
      )}
    </button>
  );
});

export function MonopolyBoardView() {
  const { t, lang: language } = useTranslation();
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const board = useAppSelector((s) => s.board.gameState);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const boardCustomCards = useAppSelector((s) => s.board.customCards);
  const rolling = useAppSelector((s) => s.board.rolling);
  const drawingCard = useAppSelector((s) => s.board.drawingCard);
  const loans = useAppSelector((s) => s.loans.items);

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
  const devLabels = useMemo(
    () =>
      getDevelopmentLabels(room.settings, {
        unitSingular: t('playerDeeds.houseSingle'),
        unitPlural: t('playerDeeds.housePlural'),
        majorSingular: t('playerDeeds.hotel'),
        majorPlural: t('settings.hotelsLabel'),
      }),
    [room.settings, t]
  );
  const currentPlayer =
    room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  const [selectedSpaceIndex, setSelectedSpaceIndex] = useState<number | null>(null);
  const [deedModalMounted, setDeedModalMounted] = useState(false);
  const [landingModalMounted, setLandingModalMounted] = useState(false);
  const [resolveModalMounted, setResolveModalMounted] = useState(false);
  const [drawnCardMounted, setDrawnCardMounted] = useState(false);
  const [propActionModalMounted, setPropActionModalMounted] = useState(false);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [playerPropAction, setPlayerPropAction] = useState<{
    spaceIndex: number;
    mode: 'mortgage' | 'sell_bank' | 'transfer';
  } | null>(null);
  const [propTransferTargetId, setPropTransferTargetId] = useState<string>('');
  const [propActionBusy, setPropActionBusy] = useState(false);
  const [dismissingCard, setDismissingCard] = useState(false);
  const [cardModalMinimized, setCardModalMinimized] = useState(false);
  const [landingActionMinimized, setLandingActionMinimized] = useState(false);
  const [payingLanding, setPayingLanding] = useState(false);
  const [resolveFundsState, setResolveFundsState] = useState<{
    open: boolean;
    title: string;
    subtitle?: string;
    recipientLabel: string;
    amountOwed: number;
    kind: 'landing' | 'bail';
  } | null>(null);
  const [endingTurn, setEndingTurn] = useState(false);
  const [auctionClockMs, setAuctionClockMs] = useState(() => roomService.getSyncedNowMs());
  const [jailBusy, setJailBusy] = useState(false);
  const [jailTransferOpen, setJailTransferOpen] = useState(false);
  const [jailTransferTargetId, setJailTransferTargetId] = useState('');
  const [mobilePanelTab, setMobilePanelTab] = useState<'controls' | 'players' | 'activity'>('controls');
  const [activityPlayerFilter, setActivityPlayerFilter] = useState<string>('all');

  useEffect(() => {
    if (selectedSpaceIndex !== null) setDeedModalMounted(true);
  }, [selectedSpaceIndex]);

  useEffect(() => {
    if (resolveFundsState?.open) setResolveModalMounted(true);
  }, [resolveFundsState?.open]);

  const isLandingModalVisible = Boolean(
    board?.pendingLandingAction &&
      currentPlayer &&
      board.pendingLandingAction.playerId === currentPlayer.id &&
      !landingActionMinimized
  );
  useEffect(() => {
    if (isLandingModalVisible) setLandingModalMounted(true);
  }, [isLandingModalVisible]);

  useEffect(() => {
    if (playerPropAction !== null) setPropActionModalMounted(true);
  }, [playerPropAction]);

  // Responsive board fit + zoom state (zoom = 1 means fit-to-viewport width)
  const BASE_BOARD_SIZE = 760;
  const MIN_ZOOM = 0.7;
  const MAX_ZOOM = 2.5;
  const boardMeasureRef = useRef<HTMLDivElement | null>(null);
  const boardViewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(BASE_BOARD_SIZE);
  const [zoom, setZoom] = useState<number>(1);
  const [isPinching, setIsPinching] = useState(false);
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });

  // Step-by-step animated token positions keyed by playerId
  const [visualPositions, setVisualPositions] = useState<Record<string, number>>({});
  const handledRollIdRef = useRef<string | null>(board?.lastRoll?.rollId ?? null);
  const animTimerRef = useRef<number | null>(null);
  const jailAnimTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const el = boardMeasureRef.current;
    if (!el) return;
    const measure = () => {
      const nextWidth = Math.max(240, Math.floor(el.clientWidth));
      setViewportWidth(nextWidth);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => measure());
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const fitScale = Math.min(1.08, Math.max(0.32, viewportWidth / BASE_BOARD_SIZE));
  const fittedBoardPx = Math.round(BASE_BOARD_SIZE * fitScale);
  const effectiveScale = Number((fitScale * zoom).toFixed(4));
  const renderedBoardPx = Math.round(BASE_BOARD_SIZE * effectiveScale);
  const zoomSpacerPx = Math.max(fittedBoardPx, renderedBoardPx);
  const zoomOffsetPx =
    renderedBoardPx < fittedBoardPx ? Math.round((fittedBoardPx - renderedBoardPx) / 2) : 0;
  const zoomPercent = Math.round(zoom * 100);
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;

  const clampZoom = (val: number) =>
    Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(2))));

  const applyZoomCentered = useCallback(
    (nextZoomRaw: number) => {
      const nextZoom = clampZoom(nextZoomRaw);
      const prevZoom = zoomRef.current;
      if (nextZoom === prevZoom) return;
      const vp = boardViewportRef.current;
      if (!vp) {
        setZoom(nextZoom);
        return;
      }
      const prevRendered = Math.max(1, BASE_BOARD_SIZE * fitScale * prevZoom);
      const nextRendered = BASE_BOARD_SIZE * fitScale * nextZoom;
      const prevOffset =
        prevRendered < fittedBoardPx ? (fittedBoardPx - prevRendered) / 2 : 0;
      const centerRelX = (vp.scrollLeft + vp.clientWidth / 2 - prevOffset) / prevRendered;
      const centerRelY = (vp.scrollTop + vp.clientHeight / 2 - prevOffset) / prevRendered;
      setZoom(nextZoom);
      if (nextZoom <= 1.01) {
        vp.scrollTo({ top: 0, left: 0 });
      } else {
        requestAnimationFrame(() => {
          vp.scrollTo({
            left: Math.max(0, centerRelX * nextRendered - vp.clientWidth / 2),
            top: Math.max(0, centerRelY * nextRendered - vp.clientHeight / 2),
          });
        });
      }
    },
    [fitScale, fittedBoardPx]
  );

  const handleZoomIn = useCallback(
    () => applyZoomCentered(zoomRef.current + 0.25),
    [applyZoomCentered]
  );
  const handleZoomOut = useCallback(
    () => applyZoomCentered(zoomRef.current - 0.25),
    [applyZoomCentered]
  );
  const isDefaultZoom = Math.abs(zoom - 1) < 0.01;
  const handleZoomReset = useCallback(() => {
    setZoom(1);
    boardViewportRef.current?.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
  }, []);

  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      setIsPinching(true);
      pinchStartDistRef.current = getTouchDistance(e.touches);
      pinchStartZoomRef.current = zoom;
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      const touch = e.touches[0];
      const dt = now - lastTapRef.current.time;
      const dist = Math.hypot(touch.clientX - lastTapRef.current.x, touch.clientY - lastTapRef.current.y);
      if (dt > 0 && dt < 280 && dist < 34) {
        toggleZoomAtPoint(touch.clientX, touch.clientY);
        lastTapRef.current = { time: 0, x: 0, y: 0 };
      } else {
        lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dist = getTouchDistance(e.touches);
      const ratio = dist / pinchStartDistRef.current;
      setZoom(clampZoom(pinchStartZoomRef.current * ratio));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
      setIsPinching(false);
    }
  };

  const toggleZoomAtPoint = (clientX: number, clientY: number) => {
    const vp = boardViewportRef.current;
    if (!vp) return;
    if (zoom > 1.15) {
      setZoom(1);
      vp.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      return;
    }
    const rect = vp.getBoundingClientRect();
    const relX =
      (clientX - rect.left + vp.scrollLeft - zoomOffsetPx) / Math.max(1, renderedBoardPx);
    const relY =
      (clientY - rect.top + vp.scrollTop - zoomOffsetPx) / Math.max(1, renderedBoardPx);
    const targetZoom = 1.9;
    const nextRendered = BASE_BOARD_SIZE * fitScale * targetZoom;
    setZoom(targetZoom);
    requestAnimationFrame(() => {
      vp.scrollTo({
        left: Math.max(0, relX * nextRendered - rect.width / 2),
        top: Math.max(0, relY * nextRendered - rect.height / 2),
        behavior: 'smooth',
      });
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || zoom <= 1.02) return;
    const vp = boardViewportRef.current;
    if (!vp) return;
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const vp = boardViewportRef.current;
    if (!vp) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) > 6) {
      st.moved = true;
      setIsDraggingPan(true);
    }
    if (st.moved) {
      vp.scrollLeft = st.scrollLeft - dx;
      vp.scrollTop = st.scrollTop - dy;
    }
  };

  const handlePointerUp = () => {
    if (dragStateRef.current.moved) {
      suppressClickRef.current = true;
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
      suppressClickTimerRef.current = window.setTimeout(() => {
        suppressClickTimerRef.current = null;
        suppressClickRef.current = false;
      }, 60);
    }
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;
    setIsDraggingPan(false);
  };

  useEffect(() => {
    const el = boardViewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((z + delta).toFixed(2)))));
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-' || e.key === '_') {
        setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        setZoom(1);
        el.scrollTo({ top: 0, left: 0 });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Sync visual positions immediately for players not actively animating
  useEffect(() => {
    setVisualPositions((prev) => {
      const next: Record<string, number> = {};
      let changed = Object.keys(prev).length !== room.players.length;
      for (const p of room.players) {
        const stored = typeof p.boardPosition === 'number' ? p.boardPosition : 0;
        // Preserve in-progress animation for the active roll player only if timer active
        const val =
          animTimerRef.current !== null &&
          board?.lastRoll?.rolledById === p.id &&
          prev[p.id] !== undefined
            ? prev[p.id]
            : stored;
        next[p.id] = val;
        if (prev[p.id] !== val) {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [room.players, board?.lastRoll?.rolledById]);

  // Animate step-by-step whenever a brand new rollId arrives
  useEffect(() => {
    const roll = board?.lastRoll;
    if (!roll) return;
    if (handledRollIdRef.current === roll.rollId) return;
    handledRollIdRef.current = roll.rollId;

    if (animTimerRef.current !== null) {
      window.clearInterval(animTimerRef.current);
      animTimerRef.current = null;
    }

    const playerId = roll.rolledById;

    // If the player stayed in Jail (failed to roll doubles), snap cleanly to Jail without hopping around the board
    if (
      roll.stayedInJail ||
      (roll.fromPosition === roll.toPosition && !roll.sentToJail && roll.total !== 40)
    ) {
      setVisualPositions((prev) => ({
        ...prev,
        [playerId]: roll.toPosition,
      }));
      return;
    }

    const totalSteps = roll.total > 0 ? roll.total : 1;
    let step = 0;

    setVisualPositions((prev) => ({
      ...prev,
      [playerId]: roll.fromPosition,
    }));

    animTimerRef.current = window.setInterval(() => {
      step += 1;
      if (step <= totalSteps) {
        const pos = (roll.fromPosition + step) % 40;
        playBoardStep();
        setVisualPositions((prev) => ({
          ...prev,
          [playerId]: pos,
        }));
      }

      if (step >= totalSteps) {
        if (animTimerRef.current !== null) {
          window.clearInterval(animTimerRef.current);
          animTimerRef.current = null;
        }
        if (roll.sentToJail) {
          if (jailAnimTimeoutRef.current !== null) {
            window.clearTimeout(jailAnimTimeoutRef.current);
          }
          jailAnimTimeoutRef.current = window.setTimeout(() => {
            jailAnimTimeoutRef.current = null;
            setVisualPositions((prev) => ({
              ...prev,
              [playerId]: 10,
            }));
          }, 260);
        }
      }
    }, 145);

    return () => {
      if (animTimerRef.current !== null) {
        window.clearInterval(animTimerRef.current);
        animTimerRef.current = null;
      }
      if (jailAnimTimeoutRef.current !== null) {
        window.clearTimeout(jailAnimTimeoutRef.current);
        jailAnimTimeoutRef.current = null;
      }
    };
  }, [board?.lastRoll]);

  const orderedPlayers = useMemo(() => {
    const order = board?.turnOrder || [];
    const byId = new Map(room.players.map((p) => [p.id, p]));
    const result: Player[] = [];
    for (const id of order) {
      const p = byId.get(id);
      if (p) {
        result.push(p);
        byId.delete(id);
      }
    }
    for (const p of byId.values()) {
      result.push(p);
    }
    return result;
  }, [board?.turnOrder, room.players]);

  const tokensBySpace = useMemo(() => {
    const grouped: Record<number, Player[]> = {};
    for (const p of orderedPlayers) {
      const pos = visualPositions[p.id] ?? p.boardPosition ?? 0;
      const safePos = ((pos % 40) + 40) % 40;
      if (!grouped[safePos]) grouped[safePos] = [];
      grouped[safePos].push(p);
    }
    return grouped;
  }, [orderedPlayers, visualPositions]);

  const activeTurnPlayer =
    room.players.find((p) => p.id === board?.currentTurnPlayerId) || null;
  const isMyTurn = Boolean(
    currentPlayer && board && board.currentTurnPlayerId === currentPlayer.id
  );
  const turnPhase = board?.turnPhase || 'awaiting_roll';

  const activeTurnPosition = activeTurnPlayer
    ? (visualPositions[activeTurnPlayer.id] ?? activeTurnPlayer.boardPosition ?? 0)
    : null;

  const awaitingCardDeck: CardDeckType | null =
    turnPhase === 'awaiting_card' && board?.lastRoll
      ? board.lastRoll.landedSpaceType === 'chance'
        ? 'chance'
        : board.lastRoll.landedSpaceType === 'community_chest'
          ? 'community_chest'
          : null
      : null;

  const activePendingCard = board?.pendingCard ?? board?.activeCard ?? null;
  const myPendingLanding =
    board?.pendingLandingAction &&
    !board.pendingLandingAction.resolved &&
    board.pendingLandingAction.playerId === currentPlayer?.id
      ? board.pendingLandingAction
      : null;

  useEffect(() => {
    if (activePendingCard) setDrawnCardMounted(true);
    setCardModalMinimized(false);
  }, [activePendingCard?.drawId]);

  useEffect(() => {
    setLandingActionMinimized(false);
  }, [myPendingLanding?.actionId]);

  const doublesState = getSharedDoublesState(board);
  const consecutiveDoubles = doublesState.doublesCount;
  const canRoll =
    isMyTurn &&
    !currentPlayer?.isBankrupt &&
    turnPhase === 'awaiting_roll' &&
    !activePendingCard &&
    !myPendingLanding;
  const canEndTurn =
    isMyTurn &&
    turnPhase === 'ready_to_end' &&
    !activePendingCard &&
    !myPendingLanding &&
    !rolling;
  const hasDoublesBonus =
    isMyTurn &&
    !currentPlayer?.inJail &&
    turnPhase === 'awaiting_roll' &&
    doublesState.canRollAgain;
  const jailBailAmount = getJailBailFine(room.settings);
  const myJailFreeCards = Math.max(
    0,
    Math.round(Number(currentPlayer?.jailFreeCards ?? 0))
  );

  const filteredActivityLog = useMemo(() => {
    const log = board?.activityLog || [];
    if (activityPlayerFilter === 'all') return log;
    return log.filter((item) => item.actorId === activityPlayerFilter);
  }, [board?.activityLog, activityPlayerFilter]);

  const activeAuction = useAppSelector((s) => s.board.activeAuction);

  const landedPurchaseSpace =
    turnPhase === 'awaiting_purchase_decision' &&
    board?.lastRoll?.landedSpaceIndex !== undefined
      ? MONOPOLY_GLOBAL_SPACES[board.lastRoll.landedSpaceIndex] || null
      : null;

  useEffect(() => {
    if (!activeAuction) return;
    let lastSec = -1;
    const tick = (force = false) => {
      const nextNow = roomService.getSyncedNowMs();
      const nextSec = Math.max(
        0,
        Math.ceil(roomService.getAuctionRemainingMs(activeAuction, nextNow) / 1000)
      );
      if (force || nextSec !== lastSec) {
        lastSec = nextSec;
        setAuctionClockMs(nextNow);
      }
    };
    tick(true);
    const id = window.setInterval(() => tick(false), 250);
    return () => window.clearInterval(id);
  }, [activeAuction?.auctionId]);

  const auctionSecondsLeft = activeAuction
    ? Math.max(0, Math.ceil(roomService.getAuctionRemainingMs(activeAuction, auctionClockMs) / 1000))
    : 0;

  const resolvedDeedsBySpace = useMemo(
    () =>
      MONOPOLY_GLOBAL_SPACES.map((space) =>
        resolveSpaceDeed(space, spaceOverrides[space.index])
      ),
    [spaceOverrides]
  );

  const selectedSpace =
    selectedSpaceIndex !== null ? MONOPOLY_GLOBAL_SPACES[selectedSpaceIndex] : null;
  const selectedDeed =
    selectedSpace !== null ? resolvedDeedsBySpace[selectedSpace.index] : null;
  const bankSupply = useMemo(
    () => getBankBuildingSupply(spaceOverrides),
    [spaceOverrides]
  );

  const mortgageDefaultRounds = getMortgageDefaultRounds(room.settings);

  const { pledgedSpaces, pledgedRoundsBySpace } = useMemo(() => {
    const set = new Set<number>();
    const roundsMap = new Map<number, number>();
    for (const loan of loans) {
      if (loan.status !== 'active' && loan.status !== 'pending') continue;
      if (!Array.isArray(loan.collateralSpaceIndexes)) continue;
      for (const idx of loan.collateralSpaceIndexes) {
        if (Number.isInteger(idx) && idx >= 0 && idx < 40) {
          set.add(idx);
          if (loan.status === 'active' && typeof loan.roundsRemaining === 'number') {
            const existing = roundsMap.get(idx);
            if (existing === undefined || loan.roundsRemaining < existing) {
              roundsMap.set(idx, loan.roundsRemaining);
            }
          }
        }
      }
    }
    return { pledgedSpaces: set, pledgedRoundsBySpace: roundsMap };
  }, [loans]);

  const playerColorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of room.players) map.set(p.id, p.color);
    return map;
  }, [room.players]);

  const ownedPropertiesByPlayer = useMemo(() => {
    const raw: Array<{ space: BoardSpaceConfig; deed: PropertyDeedData }> = [];
    const groupCounts = new Map<string, number>();

    for (const space of MONOPOLY_GLOBAL_SPACES) {
      if (!space.defaultDeed) continue;
      const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
      if (!deed || deed.ownershipStatus === 'unowned' || !deed.ownerId) continue;
      raw.push({ space, deed });
      if (deed.ownershipStatus === 'owned') {
        const key = `${deed.ownerId}:${deed.colorGroup}`;
        groupCounts.set(key, (groupCounts.get(key) || 0) + 1);
      }
    }

    const map = new Map<
      string,
      Array<{
        space: BoardSpaceConfig;
        deed: PropertyDeedData;
        activeRent: number;
        ownsFullGroup: boolean;
      }>
    >();

    for (const { space, deed } of raw) {
      if (!deed.ownerId) continue;
      const ownedCount = groupCounts.get(`${deed.ownerId}:${deed.colorGroup}`) || 0;
      const ownsFullGroup =
        space.type === 'property' &&
        doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);
      const list = map.get(deed.ownerId) || [];
      list.push({
        space,
        deed,
        ownsFullGroup,
        activeRent: getCurrentDeedRent(deed, ownedCount, ownsFullGroup),
      });
      map.set(deed.ownerId, list);
    }

    return map;
  }, [spaceOverrides]);

  const inspectedPlayer = inspectedPlayerId
    ? room.players.find((p) => p.id === inspectedPlayerId) || null
    : null;
  const inspectedPlayerProperties = inspectedPlayer
    ? ownedPropertiesByPlayer.get(inspectedPlayer.id) || []
    : [];
  const otherTransferPlayers = useMemo(
    () => room.players.filter((p) => p.id !== currentPlayer?.id && !p.isBankrupt),
    [room.players, currentPlayer?.id]
  );

  const handleConfirmPlayerPropertyAction = async () => {
    if (!playerPropAction || propActionBusy) return;
    setPropActionBusy(true);
    try {
      let ok = false;
      if (playerPropAction.mode === 'mortgage') {
        ok = await roomService.togglePropertyMortgage(playerPropAction.spaceIndex);
      } else if (playerPropAction.mode === 'sell_bank') {
        ok = await roomService.sellPropertyToBank(playerPropAction.spaceIndex);
      } else if (playerPropAction.mode === 'transfer' && propTransferTargetId) {
        ok = await roomService.transferPropertyToPlayer({
          spaceIndex: playerPropAction.spaceIndex,
          targetPlayerId: propTransferTargetId,
        });
      }
      if (ok) {
        setPlayerPropAction(null);
      }
    } finally {
      setPropActionBusy(false);
    }
  };

  const handleRollDice = useCallback(() => {
    void roomService.rollBoardDice().catch(() => {});
  }, []);

  const handleUseJailFreeCard = async () => {
    if (jailBusy) return;
    setJailBusy(true);
    try {
      await roomService.useJailFreeCard();
    } finally {
      setJailBusy(false);
    }
  };

  const handlePayJailBail = async () => {
    if (jailBusy) return;
    if (Number(currentPlayer?.balance ?? 0) < jailBailAmount) {
      setResolveFundsState({
        open: true,
        title: t('board.insufficientBailTitle'),
        subtitle: t('board.insufficientBailSub'),
        recipientLabel: t('common.bank'),
        amountOwed: jailBailAmount,
        kind: 'bail',
      });
      return;
    }
    setJailBusy(true);
    try {
      const ok = await roomService.payJailBail();
      if (ok && resolveFundsState?.kind === 'bail') {
        setResolveFundsState(null);
      }
    } finally {
      setJailBusy(false);
    }
  };

  const handlePayLandingAction = async () => {
    if (!myPendingLanding || payingLanding) return;
    const myBal = Number(currentPlayer?.balance ?? 0);
    if (myBal < myPendingLanding.amount) {
      setLandingActionMinimized(true);
      setResolveFundsState({
        open: true,
        title:
          myPendingLanding.type === 'tax'
            ? t('board.insufficientTaxTitle')
            : t('board.insufficientRentTitle'),
        subtitle: `${myPendingLanding.propertyName}${
          myPendingLanding.ownerName
            ? t('board.ownedBySuffix', { name: myPendingLanding.ownerName })
            : ''
        }`,
        recipientLabel:
          myPendingLanding.type === 'tax'
            ? t('common.bank')
            : myPendingLanding.ownerName || t('playerDeeds.ownerFallback'),
        amountOwed: myPendingLanding.amount,
        kind: 'landing',
      });
      return;
    }
    setPayingLanding(true);
    try {
      const res = await roomService.payPendingLandingAction();
      if (res.ok) {
        setResolveFundsState(null);
        setLandingActionMinimized(false);
      } else if (typeof res.shortfall === 'number' && res.shortfall > 0 && res.amountOwed) {
        setLandingActionMinimized(true);
        setResolveFundsState({
          open: true,
          title:
            myPendingLanding.type === 'tax'
              ? t('board.insufficientTaxTitle')
              : t('board.insufficientRentTitle'),
          subtitle: myPendingLanding.propertyName,
          recipientLabel:
            myPendingLanding.type === 'tax'
              ? t('common.bank')
              : myPendingLanding.ownerName || t('playerDeeds.ownerFallback'),
          amountOwed: res.amountOwed,
          kind: 'landing',
        });
      }
    } finally {
      setPayingLanding(false);
    }
  };

  const handleTransferJailCard = async () => {
    if (jailBusy || !jailTransferTargetId) return;
    setJailBusy(true);
    try {
      const ok = await roomService.transferJailFreeCard(jailTransferTargetId);
      if (ok) {
        setJailTransferOpen(false);
      }
    } finally {
      setJailBusy(false);
    }
  };

  const chanceDeckLabel =
    room.settings?.chanceDeckName?.trim() || t('board.chanceTile');
  const chestDeckLabel =
    room.settings?.communityChestDeckName?.trim() || t('board.chestTile');

  const spaceNamesByIndex = useMemo(
    () =>
      MONOPOLY_GLOBAL_SPACES.map((space) => {
        const overrideName = spaceOverrides[space.index]?.name?.trim();
        if (overrideName) return overrideName;
        if (space.type === 'chance' && room.settings?.chanceDeckName?.trim()) {
          return room.settings.chanceDeckName.trim();
        }
        if (space.type === 'community_chest' && room.settings?.communityChestDeckName?.trim()) {
          return room.settings.communityChestDeckName.trim();
        }
        return space.name;
      }),
    [spaceOverrides, room.settings?.chanceDeckName, room.settings?.communityChestDeckName]
  );

  const getSpaceName = useCallback(
    (space: BoardSpaceConfig) => spaceNamesByIndex[space.index] ?? space.name,
    [spaceNamesByIndex]
  );

  const activityThemeReplacements = useMemo(() => {
    const pairs: Array<[string, string, RegExp]> = [];
    const seen = new Set<string>();

    const addPair = (defName: string, activeName: string) => {
      if (!defName || !activeName || defName === activeName || seen.has(defName)) return;
      seen.add(defName);
      const pattern =
        defName === 'GO'
          ? new RegExp(`(?<=\\b(?:on|to|at)\\s)${escapeRegExp(defName)}(?=$|[^A-Za-z0-9])`, 'g')
          : new RegExp(`(^|[^A-Za-z0-9])(${escapeRegExp(defName)})(?=$|[^A-Za-z0-9])`, 'g');
      pairs.push([defName, activeName, pattern]);
    };

    for (const space of MONOPOLY_GLOBAL_SPACES) {
      const activeName = getSpaceName(space);
      addPair(space.name, activeName);
    }
    if (room.settings?.chanceDeckName?.trim()) {
      addPair('Chance', room.settings.chanceDeckName.trim());
    }
    if (room.settings?.communityChestDeckName?.trim()) {
      addPair('Community Chest', room.settings.communityChestDeckName.trim());
    }

    pairs.sort((a, b) => b[0].length - a[0].length);
    return pairs;
  }, [getSpaceName, room.settings?.chanceDeckName, room.settings?.communityChestDeckName]);

  const resolveActivitySummary = useCallback(
    (item: BoardActivityEntry): string => {
      let text = item.summary || '';
      if (!text) return text;

      for (const [defName, activeName, pattern] of activityThemeReplacements) {
        if (!text.includes(defName)) continue;
        if (defName === 'GO') {
          text = text.replace(pattern, activeName);
        } else {
          text = text.replace(pattern, (_m, prefix: string) => `${prefix}${activeName}`);
        }
      }

      if (typeof item.spaceIndex === 'number') {
        const sp = MONOPOLY_GLOBAL_SPACES[item.spaceIndex];
        if (sp) {
          const activeName = getSpaceName(sp);
          if (activeName !== sp.name && text.includes(sp.name)) {
            text = text.split(sp.name).join(activeName);
          }
        }
      }
      if (typeof item.targetSpaceIndex === 'number') {
        const sp = MONOPOLY_GLOBAL_SPACES[item.targetSpaceIndex];
        if (sp) {
          const activeName = getSpaceName(sp);
          if (activeName !== sp.name && text.includes(sp.name)) {
            text = text.split(sp.name).join(activeName);
          }
        }
      }
      if (item.deck === 'chance' && chanceDeckLabel !== 'Chance' && text.includes('Chance')) {
        text = text.split('Chance').join(chanceDeckLabel);
      }
      if (
        item.deck === 'community_chest' &&
        chestDeckLabel !== 'Community Chest' &&
        text.includes('Community Chest')
      ) {
        text = text.split('Community Chest').join(chestDeckLabel);
      }

      if (devLabels.hasCustomMajor) {
        text = text.replace(/\bHotels\b/g, devLabels.majorPlural);
        text = text.replace(/\bhotels\b/g, devLabels.majorPlural.toLowerCase());
        text = text.replace(/\bHotel\b/g, devLabels.majorSingular);
        text = text.replace(/\bhotel\b/g, devLabels.majorSingular.toLowerCase());
      }
      if (devLabels.hasCustomUnit) {
        text = text.replace(/\bHouses\b/g, devLabels.unitPlural);
        text = text.replace(/\bhouses\b/g, devLabels.unitPlural.toLowerCase());
        text = text.replace(/\bHouse\b/g, devLabels.unitSingular);
        text = text.replace(/\bhouse\b/g, devLabels.unitSingular.toLowerCase());
      }

      return text;
    },
    [activityThemeReplacements, chanceDeckLabel, chestDeckLabel, devLabels, getSpaceName]
  );

  const resolvedActivityItems = useMemo(
    () =>
      filteredActivityLog.map((item) => ({
        id: item.id,
        summary: resolveActivitySummary(item),
        timeLabel: formatTimeShort(item.createdAt),
      })),
    [filteredActivityLog, resolveActivitySummary]
  );

  const handleDrawCard = useCallback(
    async (deck: CardDeckType, spaceIndex?: number) => {
      if (!isMyTurn || turnPhase !== 'awaiting_card') {
        dispatch(setActionBannerError(t('board.autoCardDrawErr')));
        return;
      }
      if (awaitingCardDeck && awaitingCardDeck !== deck) {
        dispatch(
          setActionBannerError(
            t('board.drawFromDeckErr', {
              deck: awaitingCardDeck === 'chance' ? chanceDeckLabel : chestDeckLabel,
            })
          )
        );
        return;
      }
      playCardDraw();
      const targetSpace =
        spaceIndex ?? board?.lastRoll?.landedSpaceIndex ?? (deck === 'chance' ? 7 : 2);
      await roomService.drawBoardCard(deck, targetSpace);
    },
    [
      awaitingCardDeck,
      board?.lastRoll?.landedSpaceIndex,
      chanceDeckLabel,
      chestDeckLabel,
      dispatch,
      isMyTurn,
      t,
      turnPhase,
    ]
  );

  const handleDrawChestDeck = useCallback(
    () => void handleDrawCard('community_chest'),
    [handleDrawCard]
  );
  const handleDrawChanceDeck = useCallback(
    () => void handleDrawCard('chance'),
    [handleDrawCard]
  );

  const handleDismissCard = async () => {
    setDismissingCard(true);
    try {
      await roomService.dismissBoardCard();
    } finally {
      setDismissingCard(false);
    }
  };

  const handleEndTurn = useCallback(async (bankerOverride = false) => {
    setEndingTurn(true);
    try {
      await roomService.endBoardTurn(bankerOverride);
    } finally {
      setEndingTurn(false);
    }
  }, []);

  const handleSpaceClick = useCallback(
    (space: BoardSpaceConfig) => {
      if (suppressClickRef.current) return;
      if (
        isMyTurn &&
        turnPhase === 'awaiting_card' &&
        !activePendingCard &&
        (space.type === 'chance' || space.type === 'community_chest') &&
        board?.lastRoll?.landedSpaceIndex === space.index
      ) {
        void handleDrawCard(
          space.type === 'chance' ? 'chance' : 'community_chest',
          space.index
        );
        return;
      }
      setSelectedSpaceIndex(space.index);
    },
    [
      activePendingCard,
      board?.lastRoll?.landedSpaceIndex,
      handleDrawCard,
      isMyTurn,
      turnPhase,
    ]
  );

  const canDismissActiveCard = Boolean(
    activePendingCard &&
      (activePendingCard.drawnById === currentPlayer?.id || isBanker)
  );

  const lastDie1 = board?.lastRoll?.die1 ?? 1;
  const lastDie2 = board?.lastRoll?.die2 ?? 1;

  return (
    <div className={`space-y-4 ${isSinhalaBoardTheme ? 'board-sinhala-font' : ''}`}>
      {/* Top Board Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {activeTurnPlayer && (
            <BoardTokenIcon
              variant="board"
              tokenId={activeTurnPlayer.tokenId}
              color={activeTurnPlayer.color}
              photoUrl={activeTurnPlayer.photoUrl}
              name={activeTurnPlayer.name}
              size={38}
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {isMyTurn ? t('board.yourTurn') : t('board.activeTurn')}
              </span>
              {board && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {t('board.turnSeq', { seq: board.turnSeq })}
                  </span>
                </>
              )}
            </div>
            <p className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
              {activeTurnPlayer ? activeTurnPlayer.name : t('board.initializingBoard')}
              {activeTurnPlayer?.inJail ? ` · ${t('common.inJail')}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 min-h-[38px] text-xs">
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200" title={devLabels.hasCustomUnit ? `${devLabels.unitPlural} (${bankSupply.remainingHouses}/${BANK_TOTAL_HOUSES})` : t('board.remainingHousesTitle')}>
              <Home size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span className="font-num font-bold">
                {bankSupply.remainingHouses}/{BANK_TOTAL_HOUSES}
              </span>
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200" title={devLabels.hasCustomMajor ? `${devLabels.majorPlural} (${bankSupply.remainingHotels}/${BANK_TOTAL_HOTELS})` : t('board.remainingHotelsTitle')}>
              <Building2 size={13} className="text-rose-600 dark:text-rose-400" />
              <span className="font-num font-bold">
                {bankSupply.remainingHotels}/{BANK_TOTAL_HOTELS}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Board + Responsive Control Dock Split */}
      <div className="flex flex-col xl:flex-row gap-4 items-start">
        {/* Physical Monopoly Global Edition 11x11 Square Board */}
        <div className="w-full xl:flex-1 min-w-0 space-y-3">
          {/* Modern Matte Architectural Board Frame (reserved bottom rail keeps zoom bar clear of tiles) */}
          <div className="relative rounded-2xl p-1.5 sm:p-2.5 pb-[54px] sm:pb-[52px] bg-slate-200/75 dark:bg-slate-900 border border-slate-300/80 dark:border-slate-800 shadow-[0_18px_45px_-20px_rgba(15,23,42,0.18)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.72)]">
            <div ref={boardMeasureRef} className="w-full h-0 overflow-hidden" aria-hidden="true" />
            <div
              ref={boardViewportRef}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              onDoubleClick={(e) => {
                const target = e.target as HTMLElement | null;
                if (target?.closest('button')) return;
                toggleZoomAtPoint(e.clientX, e.clientY);
              }}
              style={{ height: fittedBoardPx }}
              className={`w-full overflow-auto rounded-xl scrollbar-thin-clean ${
                zoom > 1.02
                  ? `touch-pan-x touch-pan-y ${isDraggingPan ? 'cursor-grabbing' : 'cursor-grab'}`
                  : 'touch-pan-y'
              }`}
            >
              <div
                style={{
                  width: zoomSpacerPx,
                  height: zoomSpacerPx,
                }}
                className="relative mx-auto rounded-xl"
              >
                {/* Clean Flat 11x11 Board Grid with Crisp Hairline Separators */}
                <div
                  className={`absolute top-0 left-0 grid gap-[1px] bg-slate-200 dark:bg-slate-800 border border-slate-300/80 dark:border-slate-700/80 rounded-xl overflow-hidden will-change-transform ${
                    isPinching ? '' : 'transition-transform duration-150 ease-out'
                  }`}
                  style={{
                    width: BASE_BOARD_SIZE,
                    height: BASE_BOARD_SIZE,
                    transform: `translate3d(${zoomOffsetPx}px, ${zoomOffsetPx}px, 0) scale(${effectiveScale})`,
                    transformOrigin: 'top left',
                    gridTemplateColumns: '1.46fr repeat(9, minmax(0, 1fr)) 1.46fr',
                    gridTemplateRows: '1.46fr repeat(9, minmax(0, 1fr)) 1.46fr',
                  }}
                >
                  {MONOPOLY_GLOBAL_SPACES.map((space) => {
                    const pos = BOARD_GRID_POSITIONS[space.index];
                    const override = spaceOverrides[space.index];
                    const deed = resolvedDeedsBySpace[space.index];
                    const playersHere = tokensBySpace[space.index] || EMPTY_TILE_PLAYERS;
                    const isActiveSpot = activeTurnPosition === space.index;
                    const isMortgaged = deed?.ownershipStatus === 'mortgaged';
                    const ownerColor = deed?.ownerId
                      ? playerColorById.get(deed.ownerId)
                      : undefined;
                    const isPledged = pledgedSpaces.has(space.index);
                    const spaceName = spaceNamesByIndex[space.index];
                    const mortgageRoundsLeft =
                      isMortgaged && mortgageDefaultRounds > 0
                        ? typeof deed?.mortgageRoundsRemaining === 'number'
                          ? deed.mortgageRoundsRemaining
                          : mortgageDefaultRounds
                        : null;
                    const loanRoundsLeft = pledgedRoundsBySpace.get(space.index) ?? null;
                    const shouldPromptDraw = Boolean(
                      isMyTurn &&
                        turnPhase === 'awaiting_card' &&
                        board?.lastRoll?.landedSpaceIndex === space.index &&
                        (space.type === 'chance' || space.type === 'community_chest')
                    );

                    return (
                      <BoardTileCell
                        key={space.id}
                        space={space}
                        pos={pos}
                        override={override}
                        deed={deed}
                        spaceName={spaceName}
                        playersHere={playersHere}
                        isActiveSpot={isActiveSpot}
                        shouldPromptDraw={shouldPromptDraw}
                        ownerColor={ownerColor}
                        isPledged={isPledged}
                        mortgageRoundsLeft={mortgageRoundsLeft}
                        loanRoundsLeft={loanRoundsLeft}
                        mortgageDefaultRounds={mortgageDefaultRounds}
                        currency={currency}
                        currentTurnPlayerId={board?.currentTurnPlayerId}
                        devLabels={devLabels}
                        onSelect={handleSpaceClick}
                      />
                    );
                  })}

                  {/* Modern Minimal Center Board Arena (Rows 2..10, Cols 2..10) */}
                  {(() => {
                    const customBoardName =
                      room.settings?.boardName?.trim() || 'MONOPOLY';
                    const customEdition =
                      room.settings?.edition?.trim() ||
                      room.settings?.themeName?.trim() ||
                      'Global Edition';
                    const customAccentHex =
                      room.settings?.boardAccentColor &&
                      /^#[0-9A-Fa-f]{6}$/.test(room.settings.boardAccentColor)
                        ? room.settings.boardAccentColor
                        : '#E11D48';
                    const customSurfaceHex =
                      room.settings?.boardSurfaceColor &&
                      /^#[0-9A-Fa-f]{6}$/.test(room.settings.boardSurfaceColor)
                        ? room.settings.boardSurfaceColor
                        : null;
                    return (
                  <div
                    style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
                    className="relative z-[1] p-4 sm:p-6 flex flex-col items-center justify-between overflow-hidden bg-slate-50/95 dark:bg-slate-950/90"
                  >
                    {/* Optional custom theme surface tint (subtle in both light & dark modes) */}
                    {customSurfaceHex && (
                      <div
                        aria-hidden="true"
                        style={{ backgroundColor: customSurfaceHex }}
                        className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-[0.09]"
                      />
                    )}

                    {/* Subtle architectural inset border */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-3 rounded-2xl border border-slate-200/75 dark:border-slate-800/80"
                    />

                    {/* Top Row: Quiet Board Meta */}
                    <div className="relative z-10 w-full flex items-center justify-between gap-2 pt-0.5 px-1 sm:px-2">
                      <span className="font-display font-bold text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 tracking-tight truncate">
                        {room.settings?.name?.trim() || customEdition}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {t('board.spacesTurnMeta', { seq: board?.turnSeq ?? 1 })}
                      </span>
                    </div>

                    {/* Center Brand Mark + Clean Elevated Dice & Action Card */}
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
                          onRoll={handleRollDice}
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
                          rollTrigger={board?.lastRoll?.rollId}
                          rolledByName={board?.lastRoll?.rolledByName}
                          helperText={
                            currentPlayer?.isBankrupt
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
                                    ? t('board.helperLiveAuction', { name: activeAuction.propertyName, sec: auctionSecondsLeft })
                                    : turnPhase === 'awaiting_purchase_decision'
                                      ? isMyTurn
                                        ? t('board.helperBuyOrAuctionSelf', {
                                            name: landedPurchaseSpace ? getSpaceName(landedPurchaseSpace) : t('board.propSingle'),
                                          })
                                        : t('board.helperBuyOrAuctionOther', {
                                            name: activeTurnPlayer?.name || t('common.player'),
                                          })
                                      : !isMyTurn
                                        ? t('board.waitingFor', { name: activeTurnPlayer?.name || t('common.player') })
                                        : currentPlayer?.inJail && turnPhase === 'awaiting_roll'
                                          ? t('board.helperInJail')
                                          : turnPhase === 'awaiting_card'
                                            ? t('board.helperDrawCard', {
                                                deck:
                                                  awaitingCardDeck === 'chance'
                                                    ? chanceDeckLabel
                                                    : chestDeckLabel,
                                              })
                                            : turnPhase === 'ready_to_end'
                                              ? t('board.helperMoveComplete')
                                              : hasDoublesBonus
                                                ? consecutiveDoubles === 2
                                                  ? t('board.helperDoubles2')
                                                  : t('board.doublesRollAgain')
                                                : t('board.helperRollMove')
                          }
                        />

                        <div className="hidden md:flex flex-col items-center gap-2 w-full">
                        {currentPlayer?.inJail && (
                          <div className="w-full max-w-[230px] flex flex-col gap-1.5">
                            {myJailFreeCards > 0 && (
                              <button
                                type="button"
                                disabled={jailBusy}
                                onClick={() => void handleUseJailFreeCard()}
                                className="w-full min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <KeyRound size={14} />
                                {t('board.useJailCard')}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={jailBusy}
                              onClick={() => void handlePayJailBail()}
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
                            onClick={() => setCardModalMinimized(false)}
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
                            onClick={() => setLandingActionMinimized(false)}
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
                            onClick={() => void handleDrawCard(awaitingCardDeck)}
                            className={`w-full max-w-[230px] min-h-[42px] px-4 rounded-xl font-display font-bold text-xs tracking-wide transition-colors ${
                              awaitingCardDeck === 'chance'
                                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                : 'bg-sky-600 hover:bg-sky-700 text-white'
                            }`}
                          >
                            {drawingCard
                              ? t('board.drawing')
                              : t('board.drawDeckBtn', {
                                  deck:
                                    awaitingCardDeck === 'chance'
                                      ? chanceDeckLabel
                                      : chestDeckLabel,
                                })}</button>
                        )}

                        {isMyTurn && turnPhase === 'awaiting_purchase_decision' && (
                          <button
                            type="button"
                            onClick={() => dispatch(setDecisionModalMinimized(false))}
                            className="w-full max-w-[230px] min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-display font-bold text-xs tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Gavel size={14} />
                            {t('board.buyOrAuction')}
                          </button>
                        )}

                        {activeAuction && (
                          <button
                            type="button"
                            onClick={() => dispatch(setAuctionModalMinimized(false))}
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
                            onClick={() => void handleEndTurn(false)}
                            className="w-full max-w-[230px] min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-display font-bold text-xs tracking-wide transition-colors"
                          >
                            {endingTurn ? t('board.endingTurn') : t('board.endTurn')}
                          </button>
                        )}
                        </div>
                      </div>
                    </div>

                    {/* Symmetrically Aligned Decks Row (Equal size, balanced spacing, zero overlap) */}
                    <div className="relative z-10 w-full flex flex-col items-center gap-2 pb-0.5 px-1 sm:px-2">
                      <div className="grid grid-cols-2 gap-4 sm:gap-7 items-center justify-items-center w-full max-w-[330px]">
                        <CardDeckStack
                          deck="community_chest"
                          highlighted={awaitingCardDeck === 'community_chest' && isMyTurn}
                          disabled={drawingCard}
                          onDraw={handleDrawChestDeck}
                          customLabel={chestDeckLabel}
                        />
                        <CardDeckStack
                          deck="chance"
                          highlighted={awaitingCardDeck === 'chance' && isMyTurn}
                          disabled={drawingCard}
                          onDraw={handleDrawChanceDeck}
                          customLabel={chanceDeckLabel}
                        />
                      </div>
                      <p className="text-[10px] sm:text-[11px] font-medium text-slate-500 dark:text-slate-400 text-center leading-snug">
                        {t('board.tapTileHint')}
                      </p>
                    </div>
                  </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Anchored Bottom Zoom Bar (flat, shadow-free, fixed height, zoom hints hidden) */}
            <div className="absolute bottom-1.5 inset-x-2 sm:bottom-2 sm:inset-x-3 z-20 flex items-center justify-end gap-2 pointer-events-none">
              <div
                role="toolbar"
                aria-label={t('board.zoomToolbarAria')}
                className="pointer-events-auto select-none inline-flex items-center gap-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-0.5"
              >
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label={t('board.zoomOut')}
                  title={zoom <= MIN_ZOOM ? t('board.zoomMinTitle') : t('board.zoomOut')}
                  className="min-w-[36px] min-h-[36px] w-9 h-9 inline-flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:active:scale-100 transition-[background-color,color,opacity,transform] duration-150 will-change-transform"
                >
                  <ZoomOut size={15} />
                </button>

                <button
                  type="button"
                  onClick={handleZoomReset}
                  disabled={isDefaultZoom}
                  aria-label={
                    isDefaultZoom
                      ? t('board.zoomResetAriaCur', { pct: zoomPercent })
                      : t('board.zoomResetAriaFrom', { pct: zoomPercent })
                  }
                  title={isDefaultZoom ? t('board.zoomFittedTitle') : t('board.zoomResetTitle')}
                  className={`min-w-[50px] min-h-[36px] h-9 px-2 inline-flex items-center justify-center rounded-full text-[11px] font-num tabular-nums font-bold transition-[background-color,color,opacity,transform] duration-150 will-change-transform active:scale-95 disabled:active:scale-100 ${
                    isDefaultZoom
                      ? 'text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/80 cursor-default'
                      : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/70'
                  }`}
                >
                  {zoomPercent}%
                </button>

                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label={t('board.zoomIn')}
                  title={zoom >= MAX_ZOOM ? t('board.zoomMaxTitle') : t('board.zoomIn')}
                  className="min-w-[36px] min-h-[36px] w-9 h-9 inline-flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:active:scale-100 transition-[background-color,color,opacity,transform] duration-150 will-change-transform"
                >
                  <ZoomIn size={15} />
                </button>

                <span
                  aria-hidden="true"
                  className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0"
                />

                <button
                  type="button"
                  onClick={handleZoomReset}
                  disabled={isDefaultZoom}
                  aria-label={t('board.zoomResetAria100')}
                  title={isDefaultZoom ? t('board.zoomAlready100') : t('board.zoomResetAria100')}
                  className="min-w-[36px] min-h-[36px] w-9 h-9 inline-flex items-center justify-center rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 active:scale-95 disabled:text-slate-400 dark:disabled:text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:active:scale-100 transition-[background-color,color,opacity,transform] duration-150 will-change-transform"
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            </div>
          </div>

        </div>

        {/* Secondary Sidebar HUD (tabs on mobile < md, 2-col grid on tablet, vertical rail on xl+) */}
        <aside className="w-full min-w-0 xl:w-[340px] shrink-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 items-start">
          {/* Mobile Segmented Panel Tabs (< md) */}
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
                {consecutiveDoubles === 2
                  ? t('board.doubles2Warn')
                  : t('board.doublesRollAgain')}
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
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('board.noDiceYet')}
              </p>
            )}

            <div className="flex flex-col gap-2">
              {isBanker && !isMyTurn && (
                <button
                  type="button"
                  disabled={endingTurn}
                  onClick={() => void handleEndTurn(true)}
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
                        {myJailFreeCards} {myJailFreeCards === 1 ? t('board.jailCardSingle') : t('board.jailCardPlural')}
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
                        onClick={() => void handleUseJailFreeCard()}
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
                        onClick={() => void handlePayJailBail()}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/60 disabled:opacity-50 text-amber-900 dark:text-amber-200 text-xs font-num font-bold transition-colors"
                      >
                        {Number(currentPlayer.balance ?? 0) < jailBailAmount
                          ? t('board.raiseFundsBail', { amount: formatMoney(jailBailAmount, currency) })
                          : t('board.payBailAndLeave', { amount: formatMoney(jailBailAmount, currency) })}
                      </button>
                    )}

                    {myJailFreeCards > 0 && otherTransferPlayers.length > 0 && (
                      <button
                        type="button"
                        disabled={jailBusy}
                        onClick={() => {
                          setJailTransferTargetId((prev) => prev || otherTransferPlayers[0]?.id || '');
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
                            onClick={() => void handleTransferJailCard()}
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
                    onClick={() => void handleDrawCard(awaitingCardDeck)}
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
                    onClick={() => setCardModalMinimized(false)}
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
                    onClick={() => setLandingActionMinimized(false)}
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
                    onClick={() => dispatch(setDecisionModalMinimized(false))}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Gavel size={15} />
                    {t('board.buyOrAuctionProperty')}
                  </button>
                )}

                {activeAuction && (
                  <button
                    type="button"
                    onClick={() => dispatch(setAuctionModalMinimized(false))}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-sm font-num tabular-nums inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Gavel size={15} />
                    {t('board.openLiveAuctionSec', { sec: auctionSecondsLeft })}
                  </button>
                )}

                {!canEndTurn && (
                  <button
                    type="button"
                    disabled={!canRoll || rolling}
                    onClick={() => void handleRollDice()}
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
                    onClick={() => void handleEndTurn(false)}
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
                const propCount = (ownedPropertiesByPlayer.get(p.id) || []).length;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setInspectedPlayerId(p.id);
                      setPlayerPropAction(null);
                    }}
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
                                unit: (p.jailFreeCards ?? 0) === 1 ? t('board.jailCardSingle') : t('board.jailCardPlural'),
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
              {board && board.activityLog.length > 0 && (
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
                      ...room.players.map((p) => ({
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
                    <p className="text-slate-800 dark:text-slate-200 leading-snug">
                      {item.summary}
                    </p>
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
      </div>

      {/* Modals */}
      {deedModalMounted && (
        <Suspense fallback={null}>
          <LazyDeedCardModal
            open={selectedSpace !== null}
            onClose={() => setSelectedSpaceIndex(null)}
            space={selectedSpace}
            deed={selectedDeed}
            override={selectedSpace ? spaceOverrides[selectedSpace.index] : undefined}
            currencySymbol={currency}
            players={room.players}
            isBanker={isBanker}
            allowEdit={false}
            forceSinhalaFont={isSinhalaBoardTheme}
          />
        </Suspense>
      )}

      {drawnCardMounted && (
        <DrawnCardModal
          drawnCard={!cardModalMinimized ? activePendingCard : null}
          canDismiss={canDismissActiveCard}
          onDismiss={handleDismissCard}
          onMinimize={() => setCardModalMinimized(true)}
          dismissing={dismissingCard}
          passGoAmount={room.settings?.passGoAmount ?? 2000}
          deckLabel={
            activePendingCard?.deck === 'chance' ? chanceDeckLabel : chestDeckLabel
          }
          spaceOverrides={spaceOverrides}
          forceSinhalaFont={isSinhalaBoardTheme}
        />
      )}

      {(landingModalMounted || Boolean(myPendingLanding && !landingActionMinimized)) && (
        <Suspense fallback={null}>
          <LazyLandingActionModal
            action={myPendingLanding}
            open={Boolean(myPendingLanding && !landingActionMinimized)}
            onMinimize={() => {
              setLandingModalMounted(true);
              setLandingActionMinimized(true);
            }}
            onPay={handlePayLandingAction}
            paying={payingLanding}
          />
        </Suspense>
      )}

      {resolveModalMounted && (
        <Suspense fallback={null}>
          <LazyResolveFundsModal
            open={Boolean(resolveFundsState?.open)}
            onClose={() => setResolveFundsState(null)}
            title={resolveFundsState?.title || t('board.insufficientFunds')}
            subtitle={resolveFundsState?.subtitle}
            recipientLabel={resolveFundsState?.recipientLabel || t('common.bank')}
            amountOwed={resolveFundsState?.amountOwed ?? 0}
            paying={payingLanding || jailBusy}
            onPayNow={async () => {
              if (resolveFundsState?.kind === 'bail') {
                await handlePayJailBail();
              } else {
                await handlePayLandingAction();
              }
            }}
          />
        </Suspense>
      )}

      {/* Player Properties Modal (from clicking a player in the Board Players list) */}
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
              onClick={() => !propActionBusy && setInspectedPlayerId(null)}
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
                      {inspectedPlayerProperties.length}{' '}
                      {inspectedPlayerProperties.length === 1 ? t('board.propSingle') : t('board.propPlural')}
                      {inspectedPlayer.balance !== undefined
                        ? ` · ${formatMoney(inspectedPlayer.balance, currency)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={propActionBusy}
                  onClick={() => setInspectedPlayerId(null)}
                  className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center shrink-0"
                  aria-label={t('board.closePlayerPropsAria')}
                >
                  <X size={19} />
                </button>
              </div>

              <div className="p-3.5 sm:p-5 pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto space-y-2.5 sm:space-y-3">
                {inspectedPlayerProperties.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t('board.noPropsOwned', { name: inspectedPlayer.name })}
                  </div>
                ) : (
                  inspectedPlayerProperties.map(({ space, deed, activeRent, ownsFullGroup }) => {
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
                            mortgageDefaultRounds > 0 && (() => {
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
                              {t('board.sellTransferBuildingsHint')}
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
                                  {deed.ownershipStatus === 'mortgaged' ? t('board.unmortgage') : t('board.mortgage')}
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
                                setInspectedPlayerId(null);
                                setSelectedSpaceIndex(space.index);
                              }}
                              className="ml-auto min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Eye size={13} />
                              {t('board.deedAndHouses')}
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

      {/* Stacked Confirmation Popup for Player Properties Modal actions */}
      {propActionModalMounted && (() => {
        const activeProp =
          inspectedPlayer && inspectedPlayer.id === currentPlayer?.id && playerPropAction
            ? inspectedPlayerProperties.find(
                (entry) => entry.space.index === playerPropAction.spaceIndex
              ) || null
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
        const mortgageDefaultRounds = getMortgageDefaultRounds(room.settings);

        if (playerPropAction.mode === 'mortgage') {
          return (
            <PropertyActionConfirmModal
              open
              onClose={() => setPlayerPropAction(null)}
              onConfirm={() => void handleConfirmPlayerPropertyAction()}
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
              onConfirm={() => void handleConfirmPlayerPropertyAction()}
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
            onConfirm={() => void handleConfirmPlayerPropertyAction()}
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
    </div>
  );
}
