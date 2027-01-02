import { Building2, Home } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BANK_TOTAL_HOTELS,
  BANK_TOTAL_HOUSES,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getCurrentDeedRent,
  getGridPositionForSpace,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useBoardViewport } from '../hooks/useBoardViewport';
import { useDevelopmentLabels } from '../hooks/useDevelopmentLabels';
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
  CardDeckType,
  Player,
  PropertyDeedData,
} from '../types/monopoly';
import {
  applyCustomDevLabels,
  formatMoney,
  formatTimeShort,
  getJailBailFine,
  getMortgageDefaultRounds,
  hasSinhalaBoardTheme,
} from '../utils/format';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { getSharedDoublesState } from '../utils/rentHelpers';
import { playBoardStep, playCardDraw } from '../utils/soundEffects';
import { DrawnCardModal } from './BoardCardModal';
import { BoardTokenIcon } from './BoardTokens';
import { BoardCenterCluster } from './board/BoardCenterCluster';
import {
  BoardPlayerPropertiesModal,
  type InspectedPlayerPropertyItem,
} from './board/BoardPlayerPropertiesModal';
import { BoardSidebarPanels } from './board/BoardSidebarPanels';
import { BoardTileCell } from './board/BoardTileCell';
import { BoardZoomToolbar } from './board/BoardZoomToolbar';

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
const EMPTY_PLAYER_PROPERTIES: InspectedPlayerPropertyItem[] = [];
const BOARD_GRID_POSITIONS = MONOPOLY_GLOBAL_SPACES.map((space) =>
  getGridPositionForSpace(space.index)
);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function MonopolyBoardView() {
  const { t, lang: language } = useTranslation();
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const board = useAppSelector((s) => s.board.gameState);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const boardCustomCards = useAppSelector((s) => s.board.customCards);
  const rolling = useAppSelector((s) => s.board.rolling);
  const drawingCard = useAppSelector((s) => s.board.drawingCard);
  const activeAuction = useAppSelector((s) => s.board.activeAuction);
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
  const devLabels = useDevelopmentLabels(room.settings);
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
  const [jailBusy, setJailBusy] = useState(false);
  const [jailTransferOpen, setJailTransferOpen] = useState(false);
  const [jailTransferTargetId, setJailTransferTargetId] = useState('');
  const [mobilePanelTab, setMobilePanelTab] = useState<'controls' | 'players' | 'activity'>('controls');
  const [activityPlayerFilter, setActivityPlayerFilter] = useState<string>('all');

  const viewport = useBoardViewport();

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

  // Step-by-step animated token positions keyed by playerId
  const [visualPositions, setVisualPositions] = useState<Record<string, number>>({});
  const handledRollIdRef = useRef<string | null>(board?.lastRoll?.rollId ?? null);
  const animTimerRef = useRef<number | null>(null);
  const jailAnimTimeoutRef = useRef<number | null>(null);

  // Sync visual positions immediately for players not actively animating
  useEffect(() => {
    setVisualPositions((prev) => {
      const next: Record<string, number> = {};
      let changed = Object.keys(prev).length !== room.players.length;
      for (const p of room.players) {
        const stored = typeof p.boardPosition === 'number' ? p.boardPosition : 0;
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

  const landedPurchaseSpace =
    turnPhase === 'awaiting_purchase_decision' &&
    board?.lastRoll?.landedSpaceIndex !== undefined
      ? MONOPOLY_GLOBAL_SPACES[board.lastRoll.landedSpaceIndex] || null
      : null;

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

    const map = new Map<string, InspectedPlayerPropertyItem[]>();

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

  const ownedCountByPlayer = useMemo(() => {
    const counts = new Map<string, number>();
    for (const [playerId, list] of ownedPropertiesByPlayer.entries()) {
      counts.set(playerId, list.length);
    }
    return counts;
  }, [ownedPropertiesByPlayer]);

  const inspectedPlayer = inspectedPlayerId
    ? room.players.find((p) => p.id === inspectedPlayerId) || null
    : null;
  const inspectedPlayerProperties = inspectedPlayer
    ? ownedPropertiesByPlayer.get(inspectedPlayer.id) || EMPTY_PLAYER_PROPERTIES
    : EMPTY_PLAYER_PROPERTIES;
  const otherTransferPlayers = useMemo(
    () => room.players.filter((p) => p.id !== currentPlayer?.id && !p.isBankrupt),
    [room.players, currentPlayer?.id]
  );

  const handleConfirmPlayerPropertyAction = useCallback(async () => {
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
  }, [playerPropAction, propActionBusy, propTransferTargetId]);

  const handleRollDice = useCallback(() => {
    void roomService.rollBoardDice().catch(() => {});
  }, []);

  const handleUseJailFreeCard = useCallback(async () => {
    if (jailBusy) return;
    setJailBusy(true);
    try {
      await roomService.useJailFreeCard();
    } finally {
      setJailBusy(false);
    }
  }, [jailBusy]);

  const handlePayJailBail = useCallback(async () => {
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
  }, [currentPlayer?.balance, jailBailAmount, jailBusy, resolveFundsState?.kind, t]);

  const handlePayLandingAction = useCallback(async () => {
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
  }, [currentPlayer?.balance, myPendingLanding, payingLanding, t]);

  const handleTransferJailCard = useCallback(async () => {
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
  }, [jailBusy, jailTransferTargetId]);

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
      addPair(space.name, getSpaceName(space));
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

      return applyCustomDevLabels(text, devLabels);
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

  const handleDismissCard = useCallback(async () => {
    setDismissingCard(true);
    try {
      await roomService.dismissBoardCard();
    } finally {
      setDismissingCard(false);
    }
  }, []);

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
      if (viewport.suppressClickRef.current) return;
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
      viewport.suppressClickRef,
    ]
  );

  const handleOpenPendingCard = useCallback(() => setCardModalMinimized(false), []);
  const handleOpenLandingModal = useCallback(() => setLandingActionMinimized(false), []);
  const handleOpenPurchaseDecision = useCallback(
    () => dispatch(setDecisionModalMinimized(false)),
    [dispatch]
  );
  const handleOpenAuction = useCallback(
    () => dispatch(setAuctionModalMinimized(false)),
    [dispatch]
  );
  const handleDrawCardVoid = useCallback(
    (deck: CardDeckType) => void handleDrawCard(deck),
    [handleDrawCard]
  );
  const handleEndTurnCenter = useCallback(() => void handleEndTurn(false), [handleEndTurn]);
  const handleEndTurnSidebar = useCallback(
    (bankerOverride = false) => void handleEndTurn(bankerOverride),
    [handleEndTurn]
  );
  const handleUseJailCardVoid = useCallback(
    () => void handleUseJailFreeCard(),
    [handleUseJailFreeCard]
  );
  const handlePayJailBailVoid = useCallback(
    () => void handlePayJailBail(),
    [handlePayJailBail]
  );
  const handleTransferJailCardVoid = useCallback(
    () => void handleTransferJailCard(),
    [handleTransferJailCard]
  );
  const handleInspectPlayer = useCallback((playerId: string) => {
    setInspectedPlayerId(playerId);
    setPlayerPropAction(null);
  }, []);
  const handleCloseInspectedPlayer = useCallback(() => setInspectedPlayerId(null), []);

  const canDismissActiveCard = Boolean(
    activePendingCard &&
      (activePendingCard.drawnById === currentPlayer?.id || isBanker)
  );

  const lastDie1 = board?.lastRoll?.die1 ?? 1;
  const lastDie2 = board?.lastRoll?.die2 ?? 1;
  const landedPurchaseSpaceName = landedPurchaseSpace
    ? getSpaceName(landedPurchaseSpace)
    : t('board.propSingle');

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
            <span
              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200"
              title={
                devLabels.hasCustomUnit
                  ? `${devLabels.unitPlural} (${bankSupply.remainingHouses}/${BANK_TOTAL_HOUSES})`
                  : t('board.remainingHousesTitle')
              }
            >
              <Home size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span className="font-num font-bold">
                {bankSupply.remainingHouses}/{BANK_TOTAL_HOUSES}
              </span>
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span
              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200"
              title={
                devLabels.hasCustomMajor
                  ? `${devLabels.majorPlural} (${bankSupply.remainingHotels}/${BANK_TOTAL_HOTELS})`
                  : t('board.remainingHotelsTitle')
              }
            >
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
        <div className="w-full xl:flex-1 min-w-0 space-y-3">
          <div className="relative rounded-2xl p-1.5 sm:p-2.5 pb-[54px] sm:pb-[52px] bg-slate-200/75 dark:bg-slate-900 border border-slate-300/80 dark:border-slate-800 shadow-[0_18px_45px_-20px_rgba(15,23,42,0.18)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.72)]">
            <div ref={viewport.boardMeasureRef} className="w-full h-0 overflow-hidden" aria-hidden="true" />
            <div
              ref={viewport.boardViewportRef}
              onTouchStart={viewport.handleTouchStart}
              onTouchMove={viewport.handleTouchMove}
              onTouchEnd={viewport.handleTouchEnd}
              onPointerDown={viewport.handlePointerDown}
              onPointerMove={viewport.handlePointerMove}
              onPointerUp={viewport.handlePointerUp}
              onPointerLeave={viewport.handlePointerUp}
              onDoubleClick={(e) => {
                const target = e.target as HTMLElement | null;
                if (target?.closest('button')) return;
                viewport.toggleZoomAtPoint(e.clientX, e.clientY);
              }}
              style={{ height: viewport.fittedBoardPx }}
              className={`w-full overflow-auto rounded-xl scrollbar-thin-clean ${
                viewport.zoom > 1.02
                  ? `touch-pan-x touch-pan-y ${viewport.isDraggingPan ? 'cursor-grabbing' : 'cursor-grab'}`
                  : 'touch-pan-y'
              }`}
            >
              <div
                style={{
                  width: viewport.zoomSpacerPx,
                  height: viewport.zoomSpacerPx,
                }}
                className="relative mx-auto rounded-xl"
              >
                <div
                  className={`absolute top-0 left-0 grid gap-[1px] bg-slate-200 dark:bg-slate-800 border border-slate-300/80 dark:border-slate-700/80 rounded-xl overflow-hidden will-change-transform ${
                    viewport.isPinching ? '' : 'transition-transform duration-150 ease-out'
                  }`}
                  style={{
                    width: viewport.BASE_BOARD_SIZE,
                    height: viewport.BASE_BOARD_SIZE,
                    transform: `translate3d(${viewport.zoomOffsetPx}px, ${viewport.zoomOffsetPx}px, 0) scale(${viewport.effectiveScale})`,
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

                  <BoardCenterCluster
                    settings={room.settings}
                    turnSeq={board?.turnSeq ?? 1}
                    lastDie1={lastDie1}
                    lastDie2={lastDie2}
                    rolling={rolling}
                    canRoll={canRoll}
                    canEndTurn={canEndTurn}
                    hasDoublesBonus={hasDoublesBonus}
                    consecutiveDoubles={consecutiveDoubles}
                    rollId={board?.lastRoll?.rollId}
                    rolledByName={board?.lastRoll?.rolledByName}
                    isMyTurn={isMyTurn}
                    turnPhase={turnPhase}
                    currentPlayer={currentPlayer}
                    activeTurnPlayer={activeTurnPlayer}
                    activePendingCard={activePendingCard}
                    cardModalMinimized={cardModalMinimized}
                    myPendingLanding={myPendingLanding}
                    landingActionMinimized={landingActionMinimized}
                    awaitingCardDeck={awaitingCardDeck}
                    drawingCard={drawingCard}
                    endingTurn={endingTurn}
                    jailBusy={jailBusy}
                    jailBailAmount={jailBailAmount}
                    myJailFreeCards={myJailFreeCards}
                    currency={currency}
                    chanceDeckLabel={chanceDeckLabel}
                    chestDeckLabel={chestDeckLabel}
                    landedPurchaseSpaceName={landedPurchaseSpaceName}
                    activeAuction={activeAuction}
                    onRollDice={handleRollDice}
                    onUseJailFreeCard={handleUseJailCardVoid}
                    onPayJailBail={handlePayJailBailVoid}
                    onOpenPendingCard={handleOpenPendingCard}
                    onOpenLandingModal={handleOpenLandingModal}
                    onDrawCard={handleDrawCardVoid}
                    onDrawChestDeck={handleDrawChestDeck}
                    onDrawChanceDeck={handleDrawChanceDeck}
                    onOpenPurchaseDecision={handleOpenPurchaseDecision}
                    onOpenAuction={handleOpenAuction}
                    onEndTurn={handleEndTurnCenter}
                  />
                </div>
              </div>
            </div>

            <BoardZoomToolbar
              zoom={viewport.zoom}
              minZoom={viewport.MIN_ZOOM}
              maxZoom={viewport.MAX_ZOOM}
              zoomPercent={viewport.zoomPercent}
              isDefaultZoom={viewport.isDefaultZoom}
              onZoomOut={viewport.handleZoomOut}
              onZoomIn={viewport.handleZoomIn}
              onZoomReset={viewport.handleZoomReset}
            />
          </div>
        </div>

        <BoardSidebarPanels
          mobilePanelTab={mobilePanelTab}
          setMobilePanelTab={setMobilePanelTab}
          board={board}
          players={room.players}
          orderedPlayers={orderedPlayers}
          visualPositions={visualPositions}
          currentPlayer={currentPlayer}
          isBanker={isBanker}
          isMyTurn={isMyTurn}
          turnPhase={turnPhase}
          hasDoublesBonus={hasDoublesBonus}
          consecutiveDoubles={consecutiveDoubles}
          rolling={rolling}
          canRoll={canRoll}
          canEndTurn={canEndTurn}
          endingTurn={endingTurn}
          drawingCard={drawingCard}
          awaitingCardDeck={awaitingCardDeck}
          activePendingCard={activePendingCard}
          myPendingLanding={myPendingLanding}
          activeAuction={activeAuction}
          chanceDeckLabel={chanceDeckLabel}
          chestDeckLabel={chestDeckLabel}
          currency={currency}
          jailBusy={jailBusy}
          jailBailAmount={jailBailAmount}
          myJailFreeCards={myJailFreeCards}
          otherTransferPlayers={otherTransferPlayers}
          jailTransferOpen={jailTransferOpen}
          setJailTransferOpen={setJailTransferOpen}
          jailTransferTargetId={jailTransferTargetId}
          setJailTransferTargetId={setJailTransferTargetId}
          onUseJailFreeCard={handleUseJailCardVoid}
          onPayJailBail={handlePayJailBailVoid}
          onTransferJailCard={handleTransferJailCardVoid}
          onDrawCard={handleDrawCardVoid}
          onOpenPendingCard={handleOpenPendingCard}
          onOpenLandingModal={handleOpenLandingModal}
          onOpenPurchaseDecision={handleOpenPurchaseDecision}
          onOpenAuction={handleOpenAuction}
          onRollDice={handleRollDice}
          onEndTurn={handleEndTurnSidebar}
          getSpaceName={getSpaceName}
          ownedCountByPlayer={ownedCountByPlayer}
          onInspectPlayer={handleInspectPlayer}
          activityLog={board?.activityLog || []}
          activityPlayerFilter={activityPlayerFilter}
          setActivityPlayerFilter={setActivityPlayerFilter}
          resolvedActivityItems={resolvedActivityItems}
        />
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

      <BoardPlayerPropertiesModal
        inspectedPlayer={inspectedPlayer}
        currentPlayer={currentPlayer}
        properties={inspectedPlayerProperties}
        pledgedRoundsBySpace={pledgedRoundsBySpace}
        otherTransferPlayers={otherTransferPlayers}
        currency={currency}
        mortgageDefaultRounds={mortgageDefaultRounds}
        devLabels={devLabels}
        propActionModalMounted={propActionModalMounted}
        playerPropAction={playerPropAction}
        setPlayerPropAction={setPlayerPropAction}
        propTransferTargetId={propTransferTargetId}
        setPropTransferTargetId={setPropTransferTargetId}
        propActionBusy={propActionBusy}
        onClose={handleCloseInspectedPlayer}
        onInspectDeedSpace={setSelectedSpaceIndex}
        onConfirmPlayerPropertyAction={() => void handleConfirmPlayerPropertyAction()}
      />
    </div>
  );
}
