import {
  ArrowRightLeft,
  Building2,
  Check,
  ChevronRight,
  Crown,
  Eye,
  Gavel,
  Home,
  KeyRound,
  Landmark,
  Lock,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import walnutFrameTex from '../assets/images/walnut_table_frame_1798290237107.jpg';
import linenPaperTex from '../assets/images/linen_board_paper_1798290235882.jpg';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BANK_TOTAL_HOTELS,
  BANK_TOTAL_HOUSES,
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getCurrentDeedRent,
  getGridPositionForSpace,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setActionBannerError,
  setAuctionModalMinimized,
  setDecisionModalMinimized,
} from '../store/slices/uiSlice';
import type { BoardSpaceConfig, CardDeckType, Player, PropertyDeedData } from '../types/monopoly';
import { formatMoney, formatTimeShort, getJailBailFine } from '../utils/format';
import { playBoardStep, playCardDraw } from '../utils/soundEffects';
import { DrawnCardModal } from './BoardCardModal';
import {
  BoardCornerArtwork,
  CardDeckStack,
  MiniHotel,
  MiniHouse,
} from './BoardMiniatures';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { BoardTokenIcon } from './BoardTokens';
import { DeedCardModal } from './DeedCardModal';
import { DicePair } from './DicePair';
import { ModernSelect } from './ModernSelect';

export function MonopolyBoardView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const board = useAppSelector((s) => s.board.gameState);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const rolling = useAppSelector((s) => s.board.rolling);
  const drawingCard = useAppSelector((s) => s.board.drawingCard);
  const loans = useAppSelector((s) => s.loans.items);

  const currency = room.settings?.currencySymbol || '$';
  const currentPlayer =
    room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  const [selectedSpaceIndex, setSelectedSpaceIndex] = useState<number | null>(null);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [playerPropAction, setPlayerPropAction] = useState<{
    spaceIndex: number;
    mode: 'mortgage' | 'sell_bank' | 'transfer';
  } | null>(null);
  const [propTransferTargetId, setPropTransferTargetId] = useState<string>('');
  const [propActionBusy, setPropActionBusy] = useState(false);
  const [dismissingCard, setDismissingCard] = useState(false);
  const [endingTurn, setEndingTurn] = useState(false);
  const [auctionClockMs, setAuctionClockMs] = useState(() => roomService.getSyncedNowMs());
  const [jailBusy, setJailBusy] = useState(false);
  const [jailTransferOpen, setJailTransferOpen] = useState(false);
  const [jailTransferTargetId, setJailTransferTargetId] = useState('');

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
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });

  // Step-by-step animated token positions keyed by playerId
  const [visualPositions, setVisualPositions] = useState<Record<string, number>>({});
  const handledRollIdRef = useRef<string | null>(board?.lastRoll?.rollId ?? null);
  const animTimerRef = useRef<number | null>(null);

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
  const effectiveScale = Number((fitScale * zoom).toFixed(4));
  const renderedBoardPx = Math.round(BASE_BOARD_SIZE * effectiveScale);
  const zoomPercent = Math.round(zoom * 100);

  const clampZoom = (val: number) =>
    Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(2))));

  const handleZoomIn = () => setZoom((z) => clampZoom(z + 0.25));
  const handleZoomOut = () => setZoom((z) => clampZoom(z - 0.25));
  const handleZoomReset = () => {
    setZoom(1);
    boardViewportRef.current?.scrollTo({ top: 0, left: 0 });
  };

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
    const relX = (clientX - rect.left + vp.scrollLeft) / Math.max(1, renderedBoardPx);
    const relY = (clientY - rect.top + vp.scrollTop) / Math.max(1, renderedBoardPx);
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
      window.setTimeout(() => {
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
      for (const p of room.players) {
        const stored = typeof p.boardPosition === 'number' ? p.boardPosition : 0;
        // Preserve in-progress animation for the active roll player only if timer active
        if (
          animTimerRef.current !== null &&
          board?.lastRoll?.rolledById === p.id &&
          prev[p.id] !== undefined
        ) {
          next[p.id] = prev[p.id];
        } else {
          next[p.id] = stored;
        }
      }
      return next;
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
          window.setTimeout(() => {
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

  const canRoll =
    isMyTurn &&
    !currentPlayer?.isBankrupt &&
    turnPhase === 'awaiting_roll' &&
    !board?.activeCard;
  const canEndTurn =
    isMyTurn && turnPhase === 'ready_to_end' && !board?.activeCard && !rolling;
  const jailBailAmount = getJailBailFine(room.settings);
  const myJailFreeCards = Math.max(
    0,
    Math.round(Number(currentPlayer?.jailFreeCards ?? 0))
  );

  const activeAuction =
    turnPhase === 'auction_active' && board?.activeAuction
      ? board.activeAuction
      : null;

  const landedPurchaseSpace =
    turnPhase === 'awaiting_purchase_decision' &&
    board?.lastRoll?.landedSpaceIndex !== undefined
      ? MONOPOLY_GLOBAL_SPACES[board.lastRoll.landedSpaceIndex] || null
      : null;

  useEffect(() => {
    if (!activeAuction) return;
    setAuctionClockMs(roomService.getSyncedNowMs());
    const id = window.setInterval(() => setAuctionClockMs(roomService.getSyncedNowMs()), 250);
    return () => window.clearInterval(id);
  }, [activeAuction?.auctionId]);

  const auctionSecondsLeft = activeAuction
    ? Math.max(0, Math.ceil((activeAuction.endsAt - auctionClockMs) / 1000))
    : 0;

  const selectedSpace =
    selectedSpaceIndex !== null ? MONOPOLY_GLOBAL_SPACES[selectedSpaceIndex] : null;
  const selectedDeed = selectedSpace
    ? resolveSpaceDeed(selectedSpace, spaceOverrides[selectedSpace.index])
    : null;
  const bankSupply = useMemo(
    () => getBankBuildingSupply(spaceOverrides),
    [spaceOverrides]
  );

  const pledgedSpaces = useMemo(() => {
    const set = new Set<number>();
    for (const loan of loans) {
      if (loan.status !== 'active' && loan.status !== 'pending') continue;
      if (!Array.isArray(loan.collateralSpaceIndexes)) continue;
      for (const idx of loan.collateralSpaceIndexes) {
        if (Number.isInteger(idx) && idx >= 0 && idx < 40) set.add(idx);
      }
    }
    return set;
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

  const handleRollDice = () => {
    void roomService.rollBoardDice().catch(() => {});
  };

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
    setJailBusy(true);
    try {
      await roomService.payJailBail();
    } finally {
      setJailBusy(false);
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

  const handleDrawCard = async (deck: CardDeckType, spaceIndex?: number) => {
    if (!isMyTurn || turnPhase !== 'awaiting_card') {
      dispatch(
        setActionBannerError(
          'Cards are drawn automatically when the active player lands on Chance or Community Chest.'
        )
      );
      return;
    }
    if (awaitingCardDeck && awaitingCardDeck !== deck) {
      dispatch(
        setActionBannerError(
          `Draw from the ${awaitingCardDeck === 'chance' ? 'Chance' : 'Community Chest'} deck.`
        )
      );
      return;
    }
    playCardDraw();
    const targetSpace =
      spaceIndex ?? board?.lastRoll?.landedSpaceIndex ?? (deck === 'chance' ? 7 : 2);
    await roomService.drawBoardCard(deck, targetSpace);
  };

  const handleDismissCard = async () => {
    setDismissingCard(true);
    try {
      await roomService.dismissBoardCard();
    } finally {
      setDismissingCard(false);
    }
  };

  const handleEndTurn = async (bankerOverride = false) => {
    setEndingTurn(true);
    try {
      await roomService.endBoardTurn(bankerOverride);
    } finally {
      setEndingTurn(false);
    }
  };

  const handleSpaceClick = (space: BoardSpaceConfig) => {
    if (suppressClickRef.current) return;
    if (
      isMyTurn &&
      turnPhase === 'awaiting_card' &&
      !board?.activeCard &&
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
  };

  const canDismissActiveCard = Boolean(
    board?.activeCard &&
      (board.activeCard.drawnById === currentPlayer?.id || isBanker)
  );

  const lastDie1 = board?.lastRoll?.die1 ?? 1;
  const lastDie2 = board?.lastRoll?.die2 ?? 1;

  const getSpaceName = (space: BoardSpaceConfig) =>
    spaceOverrides[space.index]?.name?.trim() || space.name;

  return (
    <div className="space-y-4">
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
                {isMyTurn ? 'Your Turn' : 'Active Turn'}
              </span>
              {board && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Turn {board.turnSeq}
                  </span>
                </>
              )}
            </div>
            <p className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
              {activeTurnPlayer ? activeTurnPlayer.name : 'Initializing board...'}
              {activeTurnPlayer?.inJail ? ' · In Jail' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 min-h-[38px] text-xs">
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200" title="Remaining Houses in Bank">
              <Home size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span className="font-num font-bold">
                {bankSupply.remainingHouses}/{BANK_TOTAL_HOUSES}
              </span>
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200" title="Remaining Hotels in Bank">
              <Building2 size={13} className="text-rose-600 dark:text-rose-400" />
              <span className="font-num font-bold">
                {bankSupply.remainingHotels}/{BANK_TOTAL_HOTELS}
              </span>
            </span>
          </div>

          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= MIN_ZOOM}
              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="Zoom out board"
              title="Zoom out"
            >
              <ZoomOut size={16} />
            </button>
            <button
              type="button"
              onClick={handleZoomReset}
              className="min-h-[38px] px-2.5 text-xs font-num font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 rounded-lg transition-colors"
              aria-label="Reset board zoom to fit screen"
              title="Fit board to screen"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= MAX_ZOOM}
              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="Zoom in board"
              title="Zoom in"
            >
              <ZoomIn size={16} />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={handleZoomReset}
                className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                aria-label="Reset zoom"
                title="Reset to fit screen"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Board + Responsive Control Dock Split */}
      <div className="flex flex-col xl:flex-row gap-4 items-start">
        {/* Physical Monopoly Global Edition 11x11 Square Board */}
        <div className="w-full xl:flex-1 min-w-0 space-y-3">
          {/* Beveled Walnut Hardwood Tabletop Frame */}
          <div
            style={{
              backgroundImage: `linear-gradient(155deg, rgba(44,26,14,0.22), rgba(22,12,6,0.42)), url(${walnutFrameTex})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
            className="relative rounded-2xl p-2.5 sm:p-3.5 shadow-[0_18px_40px_-14px_rgba(15,23,42,0.45),inset_0_1px_1px_rgba(255,232,200,0.3)] border border-[#4a301e] dark:border-[#2a1a10]"
          >
            {/* Dark-mode mahogany tint veil */}
            <div
              aria-hidden="true"
              className="hidden dark:block pointer-events-none absolute inset-0 rounded-2xl bg-[#160f0a]/55"
            />
            {/* Brass/dark inner beveled frame lip */}
            <div className="relative rounded-[11px] p-[2px] bg-gradient-to-br from-[#c9a86a]/65 via-[#4e3422] to-[#1e130c] shadow-[inset_0_2px_6px_rgba(0,0,0,0.5)]">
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
                style={zoom > 1.02 ? { maxHeight: '72vh' } : undefined}
                className={`w-full overflow-auto rounded-[9px] scrollbar-thin-clean ${
                  zoom > 1.02
                    ? `touch-pan-x touch-pan-y ${isDraggingPan ? 'cursor-grabbing' : 'cursor-grab'}`
                    : 'touch-pan-y'
                }`}
              >
                <div
                  style={{
                    width: renderedBoardPx,
                    height: renderedBoardPx,
                  }}
                  className="relative mx-auto overflow-hidden rounded-[9px]"
                >
                  {/* Archival Linen Cardstock 11x11 Printed Board */}
                  <div
                    className={`absolute top-0 left-0 border-[2px] border-[#1f2e24] dark:border-[#3c5648] rounded-[9px] shadow-inner grid ${
                      isPinching ? '' : 'transition-transform duration-150 ease-out'
                    }`}
                    style={{
                      width: BASE_BOARD_SIZE,
                      height: BASE_BOARD_SIZE,
                      transform: `scale(${effectiveScale})`,
                      transformOrigin: 'top left',
                      gridTemplateColumns: '1.46fr repeat(9, minmax(0, 1fr)) 1.46fr',
                      gridTemplateRows: '1.46fr repeat(9, minmax(0, 1fr)) 1.46fr',
                      backgroundColor: '#e7eee2',
                      backgroundImage: `url(${linenPaperTex})`,
                      backgroundSize: '360px 360px',
                    }}
                  >
                    {/* Dark-mode forest-felt overlay tint preserving subtle paper fiber weave */}
                    <div
                      aria-hidden="true"
                      className="hidden dark:block pointer-events-none absolute inset-0 bg-[#10201a]/88 mix-blend-multiply z-0"
                    />
                    <div
                      aria-hidden="true"
                      className="hidden dark:block pointer-events-none absolute inset-0 bg-[#0d1c17]/80 z-0"
                    />

                    {MONOPOLY_GLOBAL_SPACES.map((space) => {
                      const pos = getGridPositionForSpace(space.index);
                      const override = spaceOverrides[space.index];
                      const deed = resolveSpaceDeed(space, override);
                      const groupKey = deed?.colorGroup ?? space.colorGroup;
                      const groupMeta = groupKey ? COLOR_GROUP_META[groupKey] : null;
                      const isCityProperty = space.type === 'property';
                      const hasColorBand = Boolean(groupMeta && (isCityProperty || space.type === 'railroad' || space.type === 'utility'));
                      const playersHere = tokensBySpace[space.index] || [];
                      const isActiveSpot = activeTurnPosition === space.index;
                      const isMortgaged = deed?.ownershipStatus === 'mortgaged';
                      const isOwned = Boolean(deed && deed.ownershipStatus !== 'unowned' && deed.ownerId);
                      const ownerColor = deed?.ownerId ? playerColorById.get(deed.ownerId) : undefined;
                      const isPledged = pledgedSpaces.has(space.index);
                      const spaceName = getSpaceName(space);

                      const isCorner = pos.side === 'corner';
                      const shouldPromptDraw =
                        isMyTurn &&
                        turnPhase === 'awaiting_card' &&
                        board?.lastRoll?.landedSpaceIndex === space.index &&
                        (space.type === 'chance' || space.type === 'community_chest');

                      return (
                        <button
                          key={space.id}
                          type="button"
                          onClick={() => handleSpaceClick(space)}
                          style={{
                            gridRowStart: pos.row,
                            gridColumnStart: pos.col,
                          }}
                          title={`${space.index}. ${spaceName}${
                            deed && deed.ownershipStatus !== 'unowned'
                              ? ` · Owned by ${deed.ownerName || 'Player'}${isMortgaged ? ' (Mortgaged)' : ''}`
                              : ''
                          }${isPledged ? ' · Loan Collateral' : ''}`}
                          className={`relative z-[1] border border-[#1f2e24]/55 dark:border-[#4b6b59]/55 bg-[#f7f4ea]/72 dark:bg-[#172922]/90 hover:bg-white/95 dark:hover:bg-[#1f372e] transition-colors flex flex-col justify-between overflow-hidden text-left select-none focus:outline-none focus:z-20 focus:ring-2 focus:ring-emerald-500 ${
                            isActiveSpot
                              ? 'ring-2 ring-inset ring-emerald-600 dark:ring-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/60 z-10'
                              : ''
                          } ${shouldPromptDraw ? 'animate-pulse ring-2 ring-amber-500 z-20' : ''}`}
                        >
                          {/* Subtle outer-edge Owner Color Trim Bar */}
                          {!isCorner && isOwned && ownerColor && (
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: ownerColor }}
                              className={`pointer-events-none absolute z-10 ${
                                pos.side === 'bottom'
                                  ? 'inset-x-0 bottom-0 h-[3.5px]'
                                  : pos.side === 'top'
                                    ? 'inset-x-0 top-0 h-[3.5px]'
                                    : pos.side === 'left'
                                      ? 'inset-y-0 left-0 w-[3.5px]'
                                      : 'inset-y-0 right-0 w-[3.5px]'
                              }`}
                            />
                          )}

                          {/* Color Bar oriented toward center of board (cities + airports + utilities) */}
                          {hasColorBand && groupMeta && (
                            <div
                              style={{
                                backgroundColor: groupMeta.hex,
                                backgroundImage:
                                  'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 50%, rgba(0,0,0,0.14) 100%)',
                              }}
                              className={`z-[2] flex items-center justify-center gap-[1px] ${
                                pos.side === 'bottom'
                                  ? `relative w-full ${isCityProperty ? 'h-[23%]' : 'h-[15%]'} border-b border-[#1f2e24]/50 dark:border-white/20 shrink-0`
                                  : pos.side === 'top'
                                    ? `relative w-full ${isCityProperty ? 'h-[23%]' : 'h-[15%]'} border-t border-[#1f2e24]/50 dark:border-white/20 order-last shrink-0`
                                    : pos.side === 'left'
                                      ? `absolute inset-y-0 right-0 ${isCityProperty ? 'w-[22%]' : 'w-[14%]'} border-l border-[#1f2e24]/50 dark:border-white/20 flex-col`
                                      : `absolute inset-y-0 left-0 ${isCityProperty ? 'w-[22%]' : 'w-[14%]'} border-r border-[#1f2e24]/50 dark:border-white/20 flex-col`
                              }`}
                            >
                              {isCityProperty && deed && deed.ownershipStatus === 'owned' && deed.hasHotel && (
                                <MiniHotel
                                  size={pos.side === 'left' || pos.side === 'right' ? 14 : 18}
                                  title="Hotel"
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
                                    title={`${deed.houses} ${deed.houses === 1 ? 'House' : 'Houses'}`}
                                  />
                                ))}
                            </div>
                          )}

                          {/* Subtle diagonal MORTGAGED rubber-stamp overlay */}
                          {!isCorner && isMortgaged && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-900/10 dark:bg-black/35"
                            >
                              <span className="-rotate-12 px-1 py-[1px] border border-rose-700/80 dark:border-rose-400/80 bg-[#fff8f6]/90 dark:bg-slate-950/90 text-[6px] sm:text-[7px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-400 leading-none">
                                Mortg.
                              </span>
                            </span>
                          )}

                          {/* Corner Content */}
                          {isCorner ? (
                            <BoardCornerArtwork space={space} />
                          ) : (
                            /* Standard Perimeter Tile Content (kept upright for mobile/tablet legibility) */
                            <div
                              className={`flex-1 flex flex-col items-center justify-between text-center px-0.5 py-1 min-w-0 ${
                                hasColorBand && pos.side === 'left'
                                  ? isCityProperty
                                    ? 'pr-[24%]'
                                    : 'pr-[16%]'
                                  : hasColorBand && pos.side === 'right'
                                    ? isCityProperty
                                      ? 'pl-[24%]'
                                      : 'pl-[16%]'
                                    : ''
                              }`}
                            >
                              <span className="text-[7px] sm:text-[8.5px] font-bold leading-[1.08] tracking-[-0.01em] text-[#17221b] dark:text-[#eef5ef] line-clamp-2 break-words w-full">
                                {spaceName}
                              </span>

                              <BoardSpaceIllustration
                                space={space}
                                size={pos.side === 'left' || pos.side === 'right' ? 19 : 22}
                                className="shrink-0"
                              />

                              {deed ? (
                                <div className="flex items-center justify-center gap-0.5 max-w-full">
                                  {isPledged && (
                                    <Lock
                                      size={7}
                                      className="text-amber-600 dark:text-amber-400 shrink-0"
                                      aria-label="Loan collateral"
                                    />
                                  )}
                                  <span className="font-mono text-[7px] sm:text-[8px] font-semibold tabular-nums text-[#2e4034] dark:text-[#b7c9bc] truncate">
                                    {deed.purchasePrice > 0
                                      ? formatMoney(deed.purchasePrice, currency)
                                      : 'Deed'}
                                  </span>
                                </div>
                              ) : space.type === 'tax' ? (
                                <span className="font-mono text-[7px] sm:text-[8px] font-bold tabular-nums text-[#b91c1c] dark:text-rose-400">
                                  {formatMoney(space.index === 4 ? 2000 : 1000, currency)}
                                </span>
                              ) : (
                                <span className="font-mono text-[6.5px] tabular-nums text-slate-500/80 dark:text-slate-400/80">
                                  #{space.index}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Multi-Token Sculpted Enamel Cluster Overlay */}
                          {playersHere.length > 0 && (
                            <div
                              className={`absolute inset-x-0.5 z-20 flex flex-wrap items-center justify-center gap-0.5 pointer-events-none ${
                                pos.side === 'bottom' ? 'bottom-1.5' : 'bottom-1'
                              }`}
                            >
                              {playersHere.map((p) => {
                                const isTurnOwner = board?.currentTurnPlayerId === p.id;
                                const tokenSize = isCorner
                                  ? playersHere.length > 2
                                    ? 20
                                    : 25
                                  : playersHere.length > 2
                                    ? 17
                                    : 21;
                                return (
                                  <motion.div
                                    key={p.id}
                                    layout
                                    transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                                    title={`${p.name}${isTurnOwner ? ' (Active Turn)' : ''}`}
                                    className={`rounded-full ${
                                      isTurnOwner
                                        ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-transparent scale-110'
                                        : ''
                                    }`}
                                  >
                                    <BoardTokenIcon
                                      variant="board"
                                      tokenId={p.tokenId}
                                      color={p.color}
                                      photoUrl={p.photoUrl}
                                      name={p.name}
                                      size={tokenSize}
                                    />
                                  </motion.div>
                                );
                              })}
                            </div>
                          )}
                        </button>
                      );
                    })}

                    {/* Center Arena (Rows 2..10, Cols 2..10) */}
                    <div
                      style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
                      className="relative z-[1] border-[1.5px] border-[#1f2e24]/70 dark:border-[#4b6b59]/60 p-4 sm:p-6 flex flex-col items-center justify-between overflow-hidden bg-[#dfe8d9]/65 dark:bg-[#10211b]/82"
                    >
                      {/* Authentic inner double-rule print frame */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-2.5 border border-[#1f2e24]/25 dark:border-[#567c67]/30 rounded-[3px]"
                      />

                      {/* Diagonal Top-Left Community Chest Deck */}
                      <div className="relative z-10 w-full flex items-start justify-between gap-2 pt-1 sm:pt-2 px-1 sm:px-2">
                        <CardDeckStack
                          deck="community_chest"
                          highlighted={awaitingCardDeck === 'community_chest' && isMyTurn}
                          disabled={drawingCard}
                          onDraw={() => void handleDrawCard('community_chest')}
                        />

                        {/* Subtle printed edition mark balancing top-right */}
                        <div className="text-right pt-1 hidden min-[480px]:block">
                          <p className="font-display font-bold text-[10px] sm:text-[11px] uppercase tracking-[0.2em] text-[#1f3b2c]/60 dark:text-emerald-300/60">
                            Global Edition
                          </p>
                          <p className="font-mono text-[9px] tabular-nums text-[#1f3b2c]/45 dark:text-emerald-200/45 mt-0.5">
                            40 Spaces · Turn {board?.turnSeq ?? 1}
                          </p>
                        </div>
                      </div>

                      {/* Center Crimson Plaque + Recessed Felt/Ivory Dice Well */}
                      <div className="relative z-10 w-full max-w-[300px] flex flex-col items-center gap-3 -mt-2">
                        {/* Classic Crimson Print Brand Plaque */}
                        <div className="relative px-5 py-1.5 bg-[#c81e2b] dark:bg-[#b91c28] rounded-[4px] border-[1.5px] border-white/90 shadow-[0_6px_14px_-4px_rgba(15,23,42,0.45),inset_0_1px_1px_rgba(255,255,255,0.28)]">
                          <span className="font-display font-black text-xl sm:text-2xl tracking-[0.14em] uppercase text-white leading-none drop-shadow-[0_1.5px_0_rgba(69,10,10,0.65)]">
                            MONOPOLY
                          </span>
                        </div>

                        {/* Recessed Center Dice Tray */}
                        <div className="w-full bg-[#f8f5ec]/92 dark:bg-[#132620]/95 border border-[#1f2e24]/25 dark:border-[#4b6b59]/60 rounded-2xl p-3.5 sm:p-4 shadow-[inset_0_2px_6px_rgba(15,23,42,0.08),0_10px_24px_-12px_rgba(15,23,42,0.28)] dark:shadow-[inset_0_2px_8px_rgba(0,0,0,0.45),0_12px_26px_-10px_rgba(0,0,0,0.6)] flex flex-col items-center gap-2.5">
                          <DicePair
                            die1={lastDie1}
                            die2={lastDie2}
                            rolling={rolling}
                            canRoll={canRoll}
                            onRoll={handleRollDice}
                            rollTrigger={board?.lastRoll?.rollId}
                            rolledByName={board?.lastRoll?.rolledByName}
                            helperText={
                              currentPlayer?.isBankrupt
                                ? 'Your account is bankrupt and cannot roll'
                                : turnPhase === 'auction_active' && activeAuction
                                  ? `Live auction: ${activeAuction.propertyName} (${auctionSecondsLeft}s)`
                                  : turnPhase === 'awaiting_purchase_decision'
                                    ? isMyTurn
                                      ? `Buy ${landedPurchaseSpace ? getSpaceName(landedPurchaseSpace) : 'property'} or start auction`
                                      : `${activeTurnPlayer?.name || 'Active player'} is deciding to buy or auction`
                                    : !isMyTurn
                                      ? `Waiting for ${activeTurnPlayer?.name || 'active player'}`
                                      : currentPlayer?.inJail && turnPhase === 'awaiting_roll'
                                        ? 'In Jail — roll doubles, pay bail, or use an escape card'
                                        : turnPhase === 'awaiting_card'
                                          ? `Draw a ${awaitingCardDeck === 'chance' ? 'Chance' : 'Community Chest'} card`
                                          : turnPhase === 'ready_to_end'
                                            ? 'Move complete — click End Turn when ready'
                                            : 'Your turn — roll both dice to move'
                            }
                          />

                          {currentPlayer?.inJail && (
                            <div className="w-full max-w-[220px] flex flex-col gap-1.5">
                              {myJailFreeCards > 0 && (
                                <button
                                  type="button"
                                  disabled={jailBusy}
                                  onClick={() => void handleUseJailFreeCard()}
                                  className="w-full min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <KeyRound size={14} />
                                  Use Jail Card
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={jailBusy || Number(currentPlayer.balance ?? 0) < jailBailAmount}
                                onClick={() => void handlePayJailBail()}
                                className="w-full min-h-[38px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 disabled:opacity-45 text-amber-900 dark:text-amber-200 font-num font-bold text-xs transition-colors"
                              >
                                Bail {formatMoney(jailBailAmount, currency)}
                              </button>
                            </div>
                          )}

                          {isMyTurn && awaitingCardDeck && !board?.activeCard && (
                            <button
                              type="button"
                              disabled={drawingCard}
                              onClick={() => void handleDrawCard(awaitingCardDeck)}
                              className={`w-full max-w-[220px] min-h-[42px] px-4 rounded-xl font-display font-bold text-xs uppercase tracking-wide transition-colors ${
                                awaitingCardDeck === 'chance'
                                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                  : 'bg-sky-600 hover:bg-sky-700 text-white'
                              }`}
                            >
                              {drawingCard
                                ? 'Drawing...'
                                : `Draw ${awaitingCardDeck === 'chance' ? 'Chance' : 'Community Chest'}`}
                            </button>
                          )}

                          {isMyTurn && turnPhase === 'awaiting_purchase_decision' && (
                            <button
                              type="button"
                              onClick={() => dispatch(setDecisionModalMinimized(false))}
                              className="w-full max-w-[220px] min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-display font-bold text-xs uppercase tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Gavel size={14} />
                              Buy or Auction
                            </button>
                          )}

                          {activeAuction && (
                            <button
                              type="button"
                              onClick={() => dispatch(setAuctionModalMinimized(false))}
                              className="w-full max-w-[220px] min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-xs uppercase tracking-wide inline-flex items-center justify-center gap-1.5 font-num tabular-nums transition-colors"
                            >
                              <Gavel size={14} />
                              Live Auction · {auctionSecondsLeft}s
                            </button>
                          )}

                          {canEndTurn && (
                            <button
                              type="button"
                              disabled={endingTurn}
                              onClick={() => void handleEndTurn(false)}
                              className="w-full max-w-[220px] min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-display font-bold text-xs uppercase tracking-wide transition-colors"
                            >
                              {endingTurn ? 'Ending Turn...' : 'End Turn'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Diagonal Bottom-Right Chance Deck */}
                      <div className="relative z-10 w-full flex items-end justify-between gap-2 pb-1 sm:pb-2 px-1 sm:px-2">
                        <p className="text-[10px] sm:text-[11px] font-medium text-[#1f3b2c]/65 dark:text-emerald-200/65 max-w-[200px] leading-snug">
                          Tap any space for Title Deed · Double-tap or pinch to zoom
                        </p>

                        <CardDeckStack
                          deck="chance"
                          highlighted={awaitingCardDeck === 'chance' && isMyTurn}
                          disabled={drawingCard}
                          onDraw={() => void handleDrawCard('chance')}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {zoom > 1.02 && (
              <p className="relative z-10 text-[11px] text-center text-[#f7efe4]/90 pt-2 font-medium">
                Drag or pinch to pan around the zoomed board · Tap {zoomPercent}% to fit screen
              </p>
            )}
          </div>

          {/* Mobile Compact Sticky Bottom Turn Dock (< md) — stays well under 15% viewport height */}
          <div className="md:hidden sticky bottom-2 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/90 rounded-2xl px-3 py-2.5 shadow-[0_10px_28px_-8px_rgba(15,23,42,0.28)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.75)] flex items-center justify-between gap-2.5 pb-safe">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                {activeAuction
                  ? `Auction: ${activeAuction.propertyName} · ${auctionSecondsLeft}s`
                  : isMyTurn
                    ? turnPhase === 'awaiting_purchase_decision'
                      ? `Decide: ${landedPurchaseSpace ? getSpaceName(landedPurchaseSpace) : 'Property'}`
                      : turnPhase === 'awaiting_card'
                        ? `Draw ${awaitingCardDeck === 'chance' ? 'Chance' : 'Community Chest'}`
                        : turnPhase === 'ready_to_end'
                          ? 'Move complete'
                          : currentPlayer?.inJail
                            ? 'In Jail · Roll or bail'
                            : 'Your turn to roll'
                    : `Waiting · ${activeTurnPlayer?.name || 'Player'}`}
              </p>
              {board?.lastRoll && (
                <p className="font-num tabular-nums text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate">
                  Dice {board.lastRoll.die1} + {board.lastRoll.die2} = {board.lastRoll.total}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canRoll && (
                <button
                  type="button"
                  disabled={rolling}
                  onClick={handleRollDice}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-display font-bold text-xs tracking-wide whitespace-nowrap transition-colors"
                >
                  {rolling ? 'Rolling...' : currentPlayer?.inJail ? 'Roll Doubles' : 'Roll Dice'}
                </button>
              )}

              {isMyTurn && awaitingCardDeck && !board?.activeCard && (
                <button
                  type="button"
                  disabled={drawingCard}
                  onClick={() => void handleDrawCard(awaitingCardDeck)}
                  className={`min-h-[42px] px-3.5 rounded-xl font-display font-bold text-xs whitespace-nowrap transition-colors ${
                    awaitingCardDeck === 'chance'
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : 'bg-sky-600 hover:bg-sky-700 text-white'
                  }`}
                >
                  {drawingCard ? 'Drawing...' : 'Draw Card'}
                </button>
              )}

              {isMyTurn && turnPhase === 'awaiting_purchase_decision' && (
                <button
                  type="button"
                  onClick={() => dispatch(setDecisionModalMinimized(false))}
                  className="min-h-[42px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-display font-bold text-xs whitespace-nowrap inline-flex items-center gap-1 transition-colors"
                >
                  <Gavel size={14} />
                  Decide
                </button>
              )}

              {activeAuction && (
                <button
                  type="button"
                  onClick={() => dispatch(setAuctionModalMinimized(false))}
                  className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-xs font-num tabular-nums whitespace-nowrap inline-flex items-center gap-1 transition-colors"
                >
                  <Gavel size={14} />
                  {auctionSecondsLeft}s
                </button>
              )}

              {canEndTurn && (
                <button
                  type="button"
                  disabled={endingTurn}
                  onClick={() => void handleEndTurn(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-950 font-display font-bold text-xs whitespace-nowrap transition-colors"
                >
                  {endingTurn ? 'Ending...' : 'End Turn'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Secondary Sidebar HUD (2-column grid on tablet, vertical rail on xl+) */}
        <aside className="w-full xl:w-[340px] shrink-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 items-start">
          {/* Turn Controls Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                Turn & Controls
              </h2>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                  isMyTurn
                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {turnPhase.replace(/_/g, ' ')}
              </span>
            </div>

            {board?.lastRoll ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Latest Dice</span>
                  <span className="font-num font-bold text-slate-900 dark:text-slate-100">
                    {board.lastRoll.die1} + {board.lastRoll.die2} = {board.lastRoll.total}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">{board.lastRoll.rolledByName}</span> landed on{' '}
                  <span className="font-semibold">{board.lastRoll.landedSpaceName}</span>
                  {board.lastRoll.passedGo ? ' · Passed GO' : ''}
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No dice rolled yet on this board.
              </p>
            )}

            <div className="flex flex-col gap-2">
              {isMyTurn && turnPhase === 'awaiting_purchase_decision' && (
                <button
                  type="button"
                  onClick={() => dispatch(setDecisionModalMinimized(false))}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Gavel size={15} />
                  Buy or Auction Property
                </button>
              )}

              {activeAuction && (
                <button
                  type="button"
                  onClick={() => dispatch(setAuctionModalMinimized(false))}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-sm font-num tabular-nums inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Gavel size={15} />
                  Open Live Auction · {auctionSecondsLeft}s
                </button>
              )}

              {canEndTurn && (
                <button
                  type="button"
                  disabled={endingTurn}
                  onClick={() => void handleEndTurn(false)}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white font-semibold text-sm transition-colors"
                >
                  {endingTurn ? 'Ending Turn...' : 'End My Turn'}
                </button>
              )}

              {isBanker && !isMyTurn && (
                <button
                  type="button"
                  disabled={endingTurn}
                  onClick={() => void handleEndTurn(true)}
                  className="w-full min-h-[42px] px-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 text-amber-900 dark:text-amber-200 font-semibold text-xs transition-colors"
                >
                  {endingTurn ? 'Advancing...' : 'Banker Override: Advance Turn'}
                </button>
              )}

              {(currentPlayer?.inJail || myJailFreeCards > 0) && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5">
                      {currentPlayer?.inJail ? <Lock size={13} /> : <KeyRound size={13} />}
                      {currentPlayer?.inJail ? 'You are in Jail' : 'Jail Escape Cards'}
                    </span>
                    {myJailFreeCards > 0 && (
                      <span className="font-num font-bold text-amber-700 dark:text-amber-300">
                        {myJailFreeCards} {myJailFreeCards === 1 ? 'Card' : 'Cards'}
                      </span>
                    )}
                  </div>

                  {currentPlayer?.inJail && (
                    <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80 leading-snug">
                      Roll doubles on your turn, pay {formatMoney(jailBailAmount, currency)} bail, or use a Get Out of Jail Free card.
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
                        Use Get Out of Jail Free Card
                      </button>
                    )}

                    {currentPlayer?.inJail && (
                      <button
                        type="button"
                        disabled={jailBusy || Number(currentPlayer.balance ?? 0) < jailBailAmount}
                        onClick={() => void handlePayJailBail()}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/60 disabled:opacity-50 text-amber-900 dark:text-amber-200 text-xs font-num font-bold transition-colors"
                      >
                        Pay {formatMoney(jailBailAmount, currency)} Bail &amp; Leave Jail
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
                        Send Jail Card to Player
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
                          sheetTitle="Send Get Out of Jail Free Card"
                          placeholder="Choose player..."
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
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={jailBusy || !jailTransferTargetId}
                            onClick={() => void handleTransferJailCard()}
                            className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                          >
                            Send Card
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>

          {/* Players List & Positions */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                Players ({orderedPlayers.length})
              </h2>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Tap player for properties
              </span>
            </div>

            <div className="space-y-2">
              {orderedPlayers.map((p) => {
                const activeTurn = board?.currentTurnPlayerId === p.id;
                const posIdx = visualPositions[p.id] ?? p.boardPosition ?? 0;
                const safePos = ((posIdx % 40) + 40) % 40;
                const space = MONOPOLY_GLOBAL_SPACES[safePos];
                const spaceTitle = space ? getSpaceName(space) : `Space ${safePos}`;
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
                            {p.id === currentPlayer?.id ? ' (You)' : ''}
                          </span>
                          {p.isBanker && (
                            <Crown
                              size={13}
                              className="text-amber-500 shrink-0"
                              aria-label="Banker"
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          #{safePos} · {spaceTitle} · {propCount}{' '}
                          {propCount === 1 ? 'deed' : 'deeds'}
                          {p.inJail ? ' · In Jail' : ''}
                          {(p.jailFreeCards ?? 0) > 0
                            ? ` · ${p.jailFreeCards} Jail ${p.jailFreeCards === 1 ? 'Card' : 'Cards'}`
                            : ''}
                          {p.isBankrupt ? ' · Bankrupt' : ''}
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
                            Turn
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
          <div className="md:col-span-2 xl:col-span-1 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Board Activity
            </h2>
            {board && board.activityLog.length > 0 ? (
              <ul className="space-y-2 max-h-60 overflow-y-auto pr-1 scrollbar-thin-clean">
                {board.activityLog.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-3 py-2 text-xs"
                  >
                    <p className="text-slate-800 dark:text-slate-200 leading-snug">
                      {item.summary}
                    </p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                      {formatTimeShort(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Board events will appear here as players roll, move, and draw cards.
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Modals */}
      <DeedCardModal
        open={selectedSpace !== null}
        onClose={() => setSelectedSpaceIndex(null)}
        space={selectedSpace}
        deed={selectedDeed}
        override={selectedSpace ? spaceOverrides[selectedSpace.index] : undefined}
        currencySymbol={currency}
        players={room.players}
        isBanker={isBanker}
        allowEdit={false}
      />

      <DrawnCardModal
        drawnCard={board?.activeCard || null}
        canDismiss={canDismissActiveCard}
        onDismiss={handleDismissCard}
        dismissing={dismissingCard}
      />

      {/* Player Properties Modal (from clicking a player in the Board Players list) */}
      <AnimatePresence>
        {inspectedPlayer && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`${inspectedPlayer.name} Properties`}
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
              className="relative z-10 w-full sm:max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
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
                      {inspectedPlayer.id === currentPlayer?.id ? ' (You)' : ''}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {inspectedPlayerProperties.length}{' '}
                      {inspectedPlayerProperties.length === 1 ? 'property' : 'properties'}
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
                  aria-label="Close player properties"
                >
                  <X size={19} />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-3">
                {inspectedPlayerProperties.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {inspectedPlayer.name} does not own any properties yet.
                  </div>
                ) : (
                  inspectedPlayerProperties.map(({ space, deed, activeRent, ownsFullGroup }) => {
                    const groupMeta = COLOR_GROUP_META[deed.colorGroup];
                    const isSelf = inspectedPlayer.id === currentPlayer?.id;
                    const hasBuildings = deed.hasHotel || deed.houses > 0;
                    const isUtility = deed.colorGroup === 'utility';
                    const isConfirmingThis =
                      playerPropAction && playerPropAction.spaceIndex === space.index;

                    return (
                      <div
                        key={space.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-950/40"
                      >
                        <div
                          style={{
                            backgroundColor: groupMeta.hex,
                            color: groupMeta.headerText,
                          }}
                          className="px-4 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-white/95 inline-flex items-center justify-center shrink-0">
                              <BoardSpaceIllustration space={space} size={22} />
                            </span>
                            <div className="min-w-0">
                              <p className="font-display font-bold text-sm truncate">
                                {deed.propertyName}
                              </p>
                              <p className="text-[10px] opacity-85">
                                {groupMeta.label} · #{space.index}
                              </p>
                            </div>
                          </div>

                          <span className="px-2 py-0.5 rounded-md bg-black/20 text-[11px] font-bold shrink-0">
                            {deed.ownershipStatus === 'mortgaged'
                              ? 'Mortgaged'
                              : deed.hasHotel
                                ? '1 Hotel'
                                : deed.houses > 0
                                  ? `${deed.houses} ${deed.houses === 1 ? 'House' : 'Houses'}`
                                  : ownsFullGroup
                                    ? 'Full Set (2×)'
                                    : 'Owned'}
                          </span>
                        </div>

                        <div className="p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-slate-600 dark:text-slate-300">
                              Active Rent:{' '}
                              <strong className="font-num text-emerald-600 dark:text-emerald-400">
                                {deed.ownershipStatus === 'mortgaged'
                                  ? 'Mortgaged'
                                  : isUtility
                                    ? '40× / 100× Dice'
                                    : formatMoney(activeRent, currency)}
                              </strong>
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              Mortgage:{' '}
                              <strong className="font-num text-slate-800 dark:text-slate-200">
                                {formatMoney(deed.mortgageValue, currency)}
                              </strong>
                            </span>
                          </div>

                          {isSelf && hasBuildings && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                              Sell or transfer houses/hotels in Deed View before mortgaging or transferring this property.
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
                                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <ShieldCheck size={14} className="text-amber-600 dark:text-amber-400" />
                                  {deed.ownershipStatus === 'mortgaged' ? 'Unmortgage' : 'Mortgage'}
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
                                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <ArrowRightLeft size={14} className="text-blue-600 dark:text-blue-400" />
                                  Transfer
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
                                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <Landmark size={14} className="text-emerald-600 dark:text-emerald-400" />
                                  Sell to Bank
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setInspectedPlayerId(null);
                                setSelectedSpaceIndex(space.index);
                              }}
                              className="ml-auto min-h-[36px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Eye size={13} />
                              Deed &amp; Houses
                            </button>
                          </div>

                          <AnimatePresence>
                            {isConfirmingThis && isSelf && (
                              <motion.div
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: 0.16 }}
                                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2.5 text-xs"
                              >
                                {playerPropAction.mode === 'mortgage' && (
                                  <>
                                    <p className="font-bold text-slate-900 dark:text-slate-100">
                                      {deed.ownershipStatus === 'mortgaged'
                                        ? `Confirm Unmortgage ${deed.propertyName}?`
                                        : `Confirm Mortgage ${deed.propertyName}?`}
                                    </p>
                                    <p className="text-slate-600 dark:text-slate-300">
                                      {deed.ownershipStatus === 'mortgaged'
                                        ? `Pay ${formatMoney(deed.mortgageValue, currency)} to the Bank to restore rent collection.`
                                        : `Receive ${formatMoney(deed.mortgageValue, currency)} from the Bank. Rent stops while mortgaged.`}
                                    </p>
                                  </>
                                )}

                                {playerPropAction.mode === 'sell_bank' && (
                                  <>
                                    <p className="font-bold text-slate-900 dark:text-slate-100">
                                      Confirm Sell {deed.propertyName} to Bank?
                                    </p>
                                    <p className="text-slate-600 dark:text-slate-300">
                                      {deed.ownershipStatus === 'owned'
                                        ? `Receive ${formatMoney(deed.mortgageValue, currency)} from the Bank and return the Title Deed to the Bank Stack.`
                                        : 'Return this mortgaged Title Deed to the Bank Stack.'}
                                    </p>
                                  </>
                                )}

                                {playerPropAction.mode === 'transfer' && (
                                  <>
                                    <p className="font-bold text-slate-900 dark:text-slate-100">
                                      Transfer {deed.propertyName} Deed
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Collect cash separately, then choose the player to send this Title Deed to.
                                    </p>
                                    <ModernSelect
                                      size="sm"
                                      accent="blue"
                                      sheetTitle="Transfer Deed To"
                                      placeholder="Choose player..."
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
                                  </>
                                )}

                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={propActionBusy}
                                    onClick={() => setPlayerPropAction(null)}
                                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      propActionBusy ||
                                      (playerPropAction.mode === 'transfer' &&
                                        !propTransferTargetId) ||
                                      (playerPropAction.mode === 'mortgage' &&
                                        deed.ownershipStatus === 'mortgaged' &&
                                        Number(currentPlayer?.balance ?? 0) < deed.mortgageValue)
                                    }
                                    onClick={() => void handleConfirmPlayerPropertyAction()}
                                    className="min-h-[36px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
                                  >
                                    <Check size={13} />
                                    {propActionBusy ? 'Processing...' : 'Confirm'}
                                  </button>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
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
    </div>
  );
}
