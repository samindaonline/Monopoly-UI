import {
  ArrowRightLeft,
  Banknote,
  Building2,
  Check,
  Dices,
  Eye,
  Home,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  Minus,
  Plus,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  COLOR_GROUP_META,
  COLOR_GROUP_SORT_ORDER,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getColorGroupSpaces,
  getCurrentDeedRent,
  getUnmortgageCost,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useAppSelector } from '../store';
import type { BoardSpaceConfig, PropertyColorGroup, PropertyDeedData } from '../types/monopoly';
import { formatMoney, getJailBailFine } from '../utils/format';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { DeedCardModal } from './DeedCardModal';
import { PlayerAvatar } from './PlayerAvatar';

interface ResolvedOwnedDeed {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
  activeRent: number;
  ownsFullGroup: boolean;
  activeGroupCount: number;
  groupOwnedCount: number;
  groupTotalCount: number;
}

interface PlayerDeedsPanelProps {
  spendableBalance?: number;
}

type DeedStatusFilter = 'all' | 'sets' | 'mortgaged';

export function PlayerDeedsPanel({ spendableBalance }: PlayerDeedsPanelProps = {}) {
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const board = useAppSelector((s) => s.board.gameState);
  const loans = useAppSelector((s) => s.loans.items);

  const pledgedBySpace = useMemo(() => {
    const map = new Map<
      number,
      { loanId: string; lenderName: string; isBank: boolean; status: 'pending' | 'active' }
    >();
    for (const loan of loans) {
      if (loan.status !== 'active' && loan.status !== 'pending') continue;
      if (!Array.isArray(loan.collateralSpaceIndexes)) continue;
      for (const idx of loan.collateralSpaceIndexes) {
        if (Number.isInteger(idx) && idx >= 0 && idx < 40 && !map.has(idx)) {
          map.set(idx, {
            loanId: loan.id,
            lenderName: loan.lenderId === 'BANK' ? 'Bank' : loan.lenderName,
            isBank: loan.lenderId === 'BANK',
            status: loan.status,
          });
        }
      }
    }
    return map;
  }, [loans]);

  const currency = room.settings?.currencySymbol || 'LKR';
  const boardEnabled = room.boardEnabled;
  const currentPlayer =
    room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);
  const effectiveSpendable =
    spendableBalance !== undefined
      ? Math.max(0, spendableBalance)
      : Math.max(0, Number(currentPlayer?.balance ?? 0));
  const lastRollTotal =
    room.boardEnabled && board?.lastRoll?.total
      ? Math.max(2, Math.min(12, Math.round(board.lastRoll.total)))
      : null;

  const [viewTab, setViewTab] = useState<'mine' | 'all_issued'>('mine');
  const [statusFilter, setStatusFilter] = useState<DeedStatusFilter>('all');
  const [groupFilter, setGroupFilter] = useState<'all' | PropertyColorGroup>('all');
  const [ownerFilterId, setOwnerFilterId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [inspectSpaceIndex, setInspectSpaceIndex] = useState<number | null>(null);
  const [utilityDiceBySpace, setUtilityDiceBySpace] = useState<Record<number, number>>({});

  const [propAction, setPropAction] = useState<{
    spaceIndex: number;
    mode: 'transfer' | 'mortgage' | 'sell_bank' | 'pay_rent';
  } | null>(null);
  const [transferTargetId, setTransferTargetId] = useState<string>('');
  const [propBusy, setPropBusy] = useState(false);

  const [jailBusy, setJailBusy] = useState(false);
  const [jailTransferOpen, setJailTransferOpen] = useState(false);
  const [jailTransferTargetId, setJailTransferTargetId] = useState<string>('');

  const otherTransferPlayers = useMemo(
    () => room.players.filter((p) => p.id !== currentPlayer?.id && !p.isBankrupt),
    [room.players, currentPlayer?.id]
  );

  const allIssuedDeeds = useMemo<ResolvedOwnedDeed[]>(() => {
    const raw: Array<{ space: BoardSpaceConfig; deed: PropertyDeedData }> = [];
    const activeGroupCounts = new Map<string, number>();
    const heldGroupCounts = new Map<string, number>();

    for (const space of MONOPOLY_GLOBAL_SPACES) {
      if (!space.defaultDeed) continue;
      const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
      if (!deed || deed.ownershipStatus === 'unowned' || !deed.ownerId) continue;
      raw.push({ space, deed });
      const heldKey = `${deed.ownerId}:${deed.colorGroup}`;
      heldGroupCounts.set(heldKey, (heldGroupCounts.get(heldKey) || 0) + 1);
      if (deed.ownershipStatus === 'owned') {
        activeGroupCounts.set(heldKey, (activeGroupCounts.get(heldKey) || 0) + 1);
      }
    }

    const mapped = raw.map(({ space, deed }) => {
      const ownerKey = deed.ownerId ? `${deed.ownerId}:${deed.colorGroup}` : '';
      const activeOwnedCount = ownerKey ? activeGroupCounts.get(ownerKey) || 0 : 0;
      const heldOwnedCount = ownerKey ? heldGroupCounts.get(ownerKey) || 0 : 0;
      const groupTotalCount = getColorGroupSpaces(deed.colorGroup).length;
      const ownsFullGroup =
        space.type === 'property' &&
        doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);

      return {
        space,
        deed,
        ownsFullGroup,
        activeGroupCount: activeOwnedCount,
        groupOwnedCount: heldOwnedCount,
        groupTotalCount,
        activeRent: getCurrentDeedRent(deed, activeOwnedCount, ownsFullGroup),
      };
    });

    return mapped.sort((a, b) => {
      const ga = COLOR_GROUP_SORT_ORDER.indexOf(a.deed.colorGroup);
      const gb = COLOR_GROUP_SORT_ORDER.indexOf(b.deed.colorGroup);
      if (ga !== gb) return ga - gb;
      return a.space.index - b.space.index;
    });
  }, [spaceOverrides]);

  const myDeeds = useMemo(
    () =>
      currentPlayer
        ? allIssuedDeeds.filter((entry) => entry.deed.ownerId === currentPlayer.id)
        : [],
    [allIssuedDeeds, currentPlayer]
  );

  const scopedBaseDeeds = useMemo(() => {
    const base = viewTab === 'mine' ? myDeeds : allIssuedDeeds;
    if (viewTab === 'all_issued' && ownerFilterId !== 'all') {
      return base.filter((entry) => entry.deed.ownerId === ownerFilterId);
    }
    return base;
  }, [viewTab, myDeeds, allIssuedDeeds, ownerFilterId]);

  const portfolioMetrics = useMemo(() => {
    let totalPurchaseValue = 0;
    let availableMortgageLiquidity = 0;
    let activeRentTotal = 0;
    let utilityActiveCount = 0;
    let mortgagedCount = 0;
    const completedSetKeys = new Set<string>();

    for (const entry of scopedBaseDeeds) {
      const { space, deed, activeRent, ownsFullGroup, groupOwnedCount, groupTotalCount } = entry;
      totalPurchaseValue += Math.max(0, deed.purchasePrice);

      const isCompleteNonColor =
        space.type !== 'property' && groupTotalCount > 0 && groupOwnedCount >= groupTotalCount;
      if (deed.ownerId && (ownsFullGroup || isCompleteNonColor)) {
        completedSetKeys.add(`${deed.ownerId}:${deed.colorGroup}`);
      }

      if (deed.ownershipStatus === 'mortgaged') {
        mortgagedCount += 1;
      } else {
        if (!deed.hasHotel && deed.houses === 0) {
          availableMortgageLiquidity += Math.max(0, deed.mortgageValue);
        }
        if (deed.colorGroup === 'utility') {
          utilityActiveCount += 1;
        } else {
          activeRentTotal += Math.max(0, activeRent);
        }
      }
    }

    const fullSetDeedsCount = scopedBaseDeeds.filter(
      (e) =>
        e.ownsFullGroup ||
        (e.space.type !== 'property' && e.groupOwnedCount >= e.groupTotalCount)
    ).length;

    return {
      deedsCount: scopedBaseDeeds.length,
      completedSetsCount: completedSetKeys.size,
      fullSetDeedsCount,
      mortgagedCount,
      totalPurchaseValue,
      availableMortgageLiquidity,
      activeRentTotal,
      utilityActiveCount,
    };
  }, [scopedBaseDeeds]);

  const visibleDeeds = useMemo(() => {
    const byStatus =
      statusFilter === 'sets'
        ? scopedBaseDeeds.filter(
            (e) =>
              e.ownsFullGroup ||
              (e.space.type !== 'property' && e.groupOwnedCount >= e.groupTotalCount)
          )
        : statusFilter === 'mortgaged'
          ? scopedBaseDeeds.filter((e) => e.deed.ownershipStatus === 'mortgaged')
          : scopedBaseDeeds;

    const byGroup =
      groupFilter === 'all'
        ? byStatus
        : byStatus.filter((e) => e.deed.colorGroup === groupFilter);

    const q = searchQuery.trim().toLowerCase();
    if (!q) return byGroup;
    return byGroup.filter(({ space, deed }) => {
      const groupHeading =
        deed.colorGroup === 'railroad'
          ? 'airports'
          : deed.colorGroup === 'utility'
            ? 'utilities'
            : COLOR_GROUP_META[deed.colorGroup].label.toLowerCase();
      return (
        deed.propertyName.toLowerCase().includes(q) ||
        COLOR_GROUP_META[deed.colorGroup].label.toLowerCase().includes(q) ||
        groupHeading.includes(q) ||
        deed.colorGroup.toLowerCase().includes(q) ||
        (space.subtitle || '').toLowerCase().includes(q) ||
        (deed.ownerName || '').toLowerCase().includes(q)
      );
    });
  }, [scopedBaseDeeds, statusFilter, groupFilter, searchQuery]);

  const groupedVisibleDeeds = useMemo(() => {
    const buckets = new Map<PropertyColorGroup, ResolvedOwnedDeed[]>();
    for (const entry of visibleDeeds) {
      const list = buckets.get(entry.deed.colorGroup) || [];
      list.push(entry);
      buckets.set(entry.deed.colorGroup, list);
    }
    return COLOR_GROUP_SORT_ORDER.filter((g) => buckets.has(g)).map((group) => ({
      group,
      label:
        group === 'railroad'
          ? 'Airports'
          : group === 'utility'
            ? 'Utilities'
            : COLOR_GROUP_META[group].label,
      hex: COLOR_GROUP_META[group].hex,
      entries: buckets.get(group)!,
    }));
  }, [visibleDeeds]);

  if (!currentPlayer) return null;

  const jailBailAmount = getJailBailFine(room.settings);
  const myJailFreeCards = Math.max(
    0,
    Math.round(Number(currentPlayer.jailFreeCards ?? 0))
  );
  const playersInJailOrHoldingCards = room.players.filter(
    (p) => p.id !== currentPlayer.id && (p.inJail || (p.jailFreeCards ?? 0) > 0)
  );

  const getUtilityDice = (spaceIndex: number): number => {
    const stored = utilityDiceBySpace[spaceIndex];
    if (stored !== undefined && stored >= 2 && stored <= 12) return stored;
    if (lastRollTotal !== null) return lastRollTotal;
    return 7;
  };

  const setUtilityDice = (spaceIndex: number, nextValue: number) => {
    const clamped = Math.max(2, Math.min(12, Math.round(nextValue)));
    setUtilityDiceBySpace((prev) => ({
      ...prev,
      [spaceIndex]: clamped,
    }));
  };

  const getPayableRentInfo = (entry: ResolvedOwnedDeed) => {
    const isUtility = entry.deed.colorGroup === 'utility';
    const isAirport = entry.deed.colorGroup === 'railroad';
    const utilMult = entry.activeGroupCount >= 2 ? 100 : 40;
    const diceVal = getUtilityDice(entry.space.index);
    const amount = isUtility ? utilMult * diceVal : Math.max(0, Math.round(entry.activeRent));
    const tierLabel = isUtility
      ? `${utilMult}×${diceVal}`
      : isAirport
        ? `${Math.max(1, entry.activeGroupCount)} ${Math.max(1, entry.activeGroupCount) === 1 ? 'Airport' : 'Airports'}`
        : entry.deed.hasHotel
          ? 'Hotel'
          : entry.deed.houses > 0
            ? `${entry.deed.houses} ${entry.deed.houses === 1 ? 'House' : 'Houses'}`
            : entry.ownsFullGroup
              ? '2× Full Set'
              : 'Base Rent';
    return { amount, tierLabel, utilMult, diceVal };
  };

  const handleConfirmPropAction = async () => {
    if (!propAction || propBusy) return;
    setPropBusy(true);
    try {
      let ok = false;
      if (propAction.mode === 'transfer' && transferTargetId) {
        ok = await roomService.transferPropertyToPlayer({
          spaceIndex: propAction.spaceIndex,
          targetPlayerId: transferTargetId,
        });
      } else if (propAction.mode === 'mortgage') {
        ok = await roomService.togglePropertyMortgage(propAction.spaceIndex);
      } else if (propAction.mode === 'sell_bank') {
        ok = await roomService.sellPropertyToBank(propAction.spaceIndex);
      } else if (propAction.mode === 'pay_rent') {
        const targetEntry = allIssuedDeeds.find((e) => e.space.index === propAction.spaceIndex);
        if (
          targetEntry &&
          targetEntry.deed.ownerId &&
          targetEntry.deed.ownerId !== currentPlayer.id &&
          targetEntry.deed.ownershipStatus === 'owned'
        ) {
          const { amount, tierLabel } = getPayableRentInfo(targetEntry);
          if (amount > 0 && amount <= effectiveSpendable && !currentPlayer.isBankrupt) {
            ok = await roomService.transferMoney({
              toId: targetEntry.deed.ownerId,
              amount,
              note: `Rent: ${targetEntry.deed.propertyName} (${tierLabel})`.slice(0, 100),
            });
          }
        }
      }
      if (ok) {
        setPropAction(null);
      }
    } finally {
      setPropBusy(false);
    }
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

  const inspectSpace =
    inspectSpaceIndex !== null ? MONOPOLY_GLOBAL_SPACES[inspectSpaceIndex] : null;
  const inspectDeed = inspectSpace
    ? resolveSpaceDeed(inspectSpace, spaceOverrides[inspectSpace.index])
    : null;

  return (
    <div className="space-y-5">
      {/* Jail Status & Get Out of Jail Free Cards Section */}
      {(currentPlayer.inJail ||
        myJailFreeCards > 0 ||
        playersInJailOrHoldingCards.length > 0) && (
        <section className="bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-amber-800/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
                {currentPlayer.inJail ? <Lock size={18} /> : <KeyRound size={18} />}
              </span>
              <div>
                <h2 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  {currentPlayer.inJail
                    ? 'You Are Currently in Jail'
                    : 'Jail & Escape Cards'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentPlayer.inJail
                    ? `Pay ${formatMoney(jailBailAmount, currency)} bail${
                        myJailFreeCards > 0 ? ', use an Escape Card,' : ''
                      } or ask the Banker to release you.`
                    : myJailFreeCards > 0
                      ? `You hold ${myJailFreeCards} Get Out of Jail Free ${
                          myJailFreeCards === 1 ? 'card' : 'cards'
                        }. Keep it or send it to another player.`
                      : 'Table Jail and Escape Card status.'}
                </p>
              </div>
            </div>

            {myJailFreeCards > 0 && (
              <span className="font-num tabular-nums text-xs font-bold text-amber-700 dark:text-amber-300">
                {myJailFreeCards} Escape {myJailFreeCards === 1 ? 'Card' : 'Cards'}
              </span>
            )}
          </div>

          {(currentPlayer.inJail || myJailFreeCards > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {currentPlayer.inJail && myJailFreeCards > 0 && (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={jailBusy}
                  onClick={() => void handleUseJailFreeCard()}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <KeyRound size={15} />
                  Use Get Out of Jail Free Card
                </motion.button>
              )}

              {currentPlayer.inJail && (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={jailBusy || Number(currentPlayer.balance ?? 0) < jailBailAmount}
                  onClick={() => void handlePayJailBail()}
                  className="min-h-[44px] px-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 disabled:opacity-45 text-amber-900 dark:text-amber-200 font-num tabular-nums text-xs sm:text-sm font-bold whitespace-nowrap transition-colors"
                >
                  Pay {formatMoney(jailBailAmount, currency)} Bail
                </motion.button>
              )}

              {myJailFreeCards > 0 && otherTransferPlayers.length > 0 && (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={jailBusy}
                  onClick={() => {
                    setJailTransferTargetId((prev) => prev || otherTransferPlayers[0]?.id || '');
                    setJailTransferOpen((v) => !v);
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Send size={14} />
                  Send Card to Player
                </motion.button>
              )}
            </div>
          )}

          <AnimatePresence>
            {jailTransferOpen && myJailFreeCards > 0 && otherTransferPlayers.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <select
                  value={jailTransferTargetId}
                  onChange={(e) => setJailTransferTargetId(e.target.value)}
                  aria-label="Select player to send Get Out of Jail Free card"
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                >
                  {otherTransferPlayers.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={jailBusy}
                    onClick={() => setJailTransferOpen(false)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={jailBusy || !jailTransferTargetId}
                    onClick={() => void handleTransferJailCard()}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Check size={14} />
                    Send Card
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {playersInJailOrHoldingCards.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {playersInJailOrHoldingCards.map((p) => (
                <span key={p.id}>
                  <strong className="text-slate-700 dark:text-slate-200">{p.name}</strong>
                  {p.inJail ? ' · In Jail' : ''}
                  {(p.jailFreeCards ?? 0) > 0
                    ? ` · ${p.jailFreeCards} Escape ${p.jailFreeCards === 1 ? 'Card' : 'Cards'}`
                    : ''}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Property Deeds & Exchange Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                <Layers size={18} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                  Property Portfolio &amp; Deeds
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {boardEnabled
                    ? 'Inspect, pay rent, transfer, mortgage, or sell Title Deeds.'
                    : 'Physical Board Mode · Pay rent, manage, mortgage, sell, or exchange deeds freely.'}
                </p>
              </div>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setViewTab('mine');
                  setStatusFilter('all');
                  setPropAction(null);
                }}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewTab === 'mine'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                My Deeds ({myDeeds.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewTab('all_issued');
                  setStatusFilter('all');
                  setPropAction(null);
                }}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewTab === 'all_issued'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                All Issued ({allIssuedDeeds.length})
              </button>
            </div>
          </div>

          {/* Portfolio Summary Strip (Single Elevation, Hairline Dividers) */}
          {scopedBaseDeeds.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200/70 dark:divide-slate-800">
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {viewTab === 'mine' ? 'Your Deeds' : 'Issued Deeds'}
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {portfolioMetrics.deedsCount}
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1.5">
                    · {portfolioMetrics.completedSetsCount}{' '}
                    {portfolioMetrics.completedSetsCount === 1 ? 'set' : 'sets'}
                  </span>
                </p>
              </div>

              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Portfolio Cost
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatMoney(portfolioMetrics.totalPurchaseValue, currency)}
                </p>
              </div>

              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Mortgage Liquidity
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                  {formatMoney(portfolioMetrics.availableMortgageLiquidity, currency)}
                </p>
              </div>

              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Active Rent Potential
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatMoney(portfolioMetrics.activeRentTotal, currency)}
                  {portfolioMetrics.utilityActiveCount > 0 && (
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                      + dice
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Filter & Search Toolbar */}
          {(scopedBaseDeeds.length > 0 || viewTab === 'all_issued') && (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 gap-1 self-start">
                {(
                  [
                    { id: 'all', label: `All (${scopedBaseDeeds.length})` },
                    { id: 'sets', label: `Full Sets (${portfolioMetrics.fullSetDeedsCount})` },
                    { id: 'mortgaged', label: `Mortgaged (${portfolioMetrics.mortgagedCount})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStatusFilter(item.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      statusFilter === item.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 flex-1 md:max-w-xl">
                <div className="relative flex-1">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search deed, airport, utility, or owner..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value as 'all' | PropertyColorGroup)}
                  aria-label="Filter deeds by group"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">All Groups</option>
                  {COLOR_GROUP_SORT_ORDER.map((g) => (
                    <option key={g} value={g}>
                      {g === 'railroad'
                        ? 'Airports'
                        : g === 'utility'
                          ? 'Utilities'
                          : COLOR_GROUP_META[g].label}
                    </option>
                  ))}
                </select>

                {viewTab === 'all_issued' && (
                  <select
                    value={ownerFilterId}
                    onChange={(e) => setOwnerFilterId(e.target.value)}
                    aria-label="Filter deeds by owner"
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="all">All Owners</option>
                    {room.players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.id === currentPlayer.id ? ' (You)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Deeds Grid */}
        <div className="p-4 sm:p-5">
          {visibleDeeds.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-1.5">
              <p className="font-display font-bold text-sm text-slate-700 dark:text-slate-200">
                {scopedBaseDeeds.length > 0
                  ? 'No deeds match your current filter'
                  : viewTab === 'mine'
                    ? 'You do not hold any Title Deeds yet'
                    : 'No Title Deeds have been issued yet'}
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {scopedBaseDeeds.length > 0
                  ? 'Clear your search or switch the filter tab to see your other deeds.'
                  : isBanker
                    ? 'Open the Bank tab to send Title Deeds from the Bank Stack to players.'
                    : 'Buy landed spaces on the board or receive Title Deeds directly from the Bank or another player.'}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedVisibleDeeds.map((section) => (
                <div key={section.group} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0 ring-1 ring-black/10 dark:ring-white/15"
                        style={{ backgroundColor: section.hex }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-100 truncate">
                        {section.label}
                      </h3>
                    </div>
                    <span className="font-num tabular-nums text-[11px] font-semibold text-slate-400 dark:text-slate-500 shrink-0">
                      {section.entries.length} {section.entries.length === 1 ? 'deed' : 'deeds'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {section.entries.map(
                      ({
                  space,
                  deed,
                  activeRent,
                  ownsFullGroup,
                  activeGroupCount,
                  groupOwnedCount,
                  groupTotalCount,
                }) => {
                  const entry = {
                    space,
                    deed,
                    activeRent,
                    ownsFullGroup,
                    activeGroupCount,
                    groupOwnedCount,
                    groupTotalCount,
                  };
                  const groupMeta = COLOR_GROUP_META[deed.colorGroup];
                  const isSelf = deed.ownerId === currentPlayer.id;
                  const isMortgaged = deed.ownershipStatus === 'mortgaged';
                  const hasBuildings = deed.hasHotel || deed.houses > 0;
                  const pledgedInfo = pledgedBySpace.get(space.index) || null;
                  const isPledged = Boolean(pledgedInfo);
                  const isUtility = deed.colorGroup === 'utility';
                  const ownerPlayer = deed.ownerId
                    ? room.players.find((p) => p.id === deed.ownerId) || null
                    : null;
                  const isConfirming = propAction && propAction.spaceIndex === space.index;
                  const rentInfo = getPayableRentInfo(entry);
                  const canPayRent =
                    !isSelf &&
                    !isMortgaged &&
                    Boolean(deed.ownerId) &&
                    !currentPlayer.isBankrupt &&
                    rentInfo.amount > 0 &&
                    rentInfo.amount <= effectiveSpendable;
                  const isCompleteSet =
                    ownsFullGroup ||
                    (space.type !== 'property' && groupOwnedCount >= groupTotalCount);

                  const statusLabel = isMortgaged
                    ? 'Mortgaged'
                    : boardEnabled && deed.hasHotel
                      ? '1 Hotel'
                      : boardEnabled && deed.houses > 0
                        ? `${deed.houses} ${deed.houses === 1 ? 'House' : 'Houses'}`
                        : isCompleteSet
                          ? space.type === 'property'
                            ? 'Monopoly · 2×'
                            : 'Full Set'
                          : 'Owned';

                  return (
                    <motion.article
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      key={space.id}
                      className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition-colors ${
                        isMortgaged
                          ? 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70'
                          : isCompleteSet
                            ? 'border-emerald-300/80 dark:border-emerald-800/70 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-4px_rgba(5,150,105,0.16)]'
                            : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div>
                        {/* Title Deed Color Header (Tap to open Deed Details) */}
                        <button
                          type="button"
                          onClick={() => setInspectSpaceIndex(space.index)}
                          style={{
                            backgroundColor: groupMeta.hex,
                            color: groupMeta.headerText,
                          }}
                          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80 cursor-pointer ${
                            isMortgaged ? 'opacity-75' : ''
                          }`}
                          aria-label={`Inspect ${deed.propertyName} Title Deed`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-white/95 shadow-xs inline-flex items-center justify-center shrink-0">
                              <BoardSpaceIllustration space={space} size={22} />
                            </span>
                            <div className="min-w-0">
                              <p className="font-display font-bold text-sm truncate">
                                {deed.propertyName}
                              </p>
                              <p className="text-[11px] opacity-85 truncate">
                                {groupMeta.label} · Space #{space.index}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                            {statusLabel}
                          </span>
                        </button>

                        {/* Group Completion & Owner Strip (No nested cards) */}
                        <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className="flex items-center gap-1 shrink-0"
                              aria-label={`${groupOwnedCount} of ${groupTotalCount} in ${groupMeta.label} group`}
                            >
                              {Array.from({ length: groupTotalCount }).map((_, idx) => {
                                const filled = idx < groupOwnedCount;
                                return (
                                  <span
                                    key={idx}
                                    style={filled ? { backgroundColor: groupMeta.hex } : undefined}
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
                              {groupOwnedCount}/{groupTotalCount} in set
                            </span>
                          </div>

                          {viewTab === 'all_issued' ? (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <PlayerAvatar
                                name={ownerPlayer?.name || deed.ownerName || 'Player'}
                                color={ownerPlayer?.color || '#059669'}
                                photoUrl={ownerPlayer?.photoUrl}
                                size="sm"
                              />
                              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[110px]">
                                {ownerPlayer?.name || deed.ownerName || 'Player'}
                                {isSelf ? ' (You)' : ''}
                              </span>
                            </div>
                          ) : boardEnabled && space.type === 'property' && hasBuildings ? (
                            <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px] shrink-0">
                              {deed.hasHotel ? (
                                <>
                                  <Building2 size={13} />
                                  <span>Hotel</span>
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

                        {/* Hairline-Divided Financials */}
                        <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 px-2 py-2.5 text-center">
                          <div className="px-1.5">
                            <span className="block text-[10px] font-medium text-slate-400 dark:text-slate-500">
                              Active Rent
                            </span>
                            <span
                              className={`font-num tabular-nums text-xs sm:text-sm font-bold block mt-0.5 truncate ${
                                isMortgaged
                                  ? 'text-slate-400 dark:text-slate-500'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {isMortgaged
                                ? 'Paused'
                                : isUtility
                                  ? !isSelf
                                    ? formatMoney(rentInfo.amount, currency)
                                    : `${rentInfo.utilMult}× Dice`
                                  : formatMoney(activeRent, currency)}
                            </span>
                            {!isMortgaged && isUtility && !isSelf && (
                              <span className="block font-num tabular-nums text-[10px] font-medium text-slate-400 dark:text-slate-500">
                                {rentInfo.utilMult}×{rentInfo.diceVal}
                              </span>
                            )}
                          </div>

                          <div className="px-1.5">
                            <span className="block text-[10px] font-medium text-slate-400 dark:text-slate-500">
                              Deed Price
                            </span>
                            <span className="font-num tabular-nums text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 block mt-0.5 truncate">
                              {formatMoney(deed.purchasePrice, currency)}
                            </span>
                          </div>

                          <div className="px-1.5">
                            <span className="block text-[10px] font-medium text-slate-400 dark:text-slate-500">
                              Mortgage
                            </span>
                            <span className="font-num tabular-nums text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 block mt-0.5 truncate">
                              {formatMoney(deed.mortgageValue, currency)}
                            </span>
                          </div>
                        </div>

                        {isSelf && isPledged && pledgedInfo && (
                          <p className="px-3.5 pb-2 text-[11px] text-amber-700 dark:text-amber-300 font-medium inline-flex items-start gap-1.5">
                            <Lock size={12} className="shrink-0 mt-0.5" />
                            <span>
                              Pledged to {pledgedInfo.lenderName} loan ({pledgedInfo.status}). Locked from sell/transfer — you still earn full rent until default.
                            </span>
                          </p>
                        )}
                        {!isSelf && isPledged && pledgedInfo && (
                          <p className="px-3.5 pb-2 text-[11px] text-amber-700 dark:text-amber-300 font-medium inline-flex items-start gap-1.5">
                            <Lock size={12} className="shrink-0 mt-0.5" />
                            <span>
                              Pledged to {pledgedInfo.lenderName} loan · Rent still goes to owner.
                            </span>
                          </p>
                        )}
                        {isSelf && hasBuildings && (
                          <p className="px-3.5 pb-2 text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                            Clear houses or hotels before mortgaging, selling, or transferring.
                          </p>
                        )}
                      </div>

                      {/* Deed Actions & Confirmation */}
                      <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                        {isUtility && !isSelf && !isMortgaged && (
                          <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 px-2.5 py-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 min-w-0">
                              <Dices size={14} className="text-slate-400 shrink-0" />
                              <span className="truncate">Dice ({rentInfo.utilMult}×)</span>
                              {lastRollTotal !== null && rentInfo.diceVal !== lastRollTotal && (
                                <button
                                  type="button"
                                  onClick={() => setUtilityDice(space.index, lastRollTotal)}
                                  className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 whitespace-nowrap transition-colors"
                                >
                                  Last {lastRollTotal}
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <motion.button
                                whileTap={{ scale: 0.9 }}
                                type="button"
                                disabled={rentInfo.diceVal <= 2 || propBusy}
                                onClick={() => setUtilityDice(space.index, rentInfo.diceVal - 1)}
                                aria-label={`Decrease dice roll for ${deed.propertyName}`}
                                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-colors"
                              >
                                <Minus size={14} />
                              </motion.button>
                              <span
                                className="w-8 text-center font-num tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100"
                                aria-live="polite"
                              >
                                {rentInfo.diceVal}
                              </span>
                              <motion.button
                                whileTap={{ scale: 0.9 }}
                                type="button"
                                disabled={rentInfo.diceVal >= 12 || propBusy}
                                onClick={() => setUtilityDice(space.index, rentInfo.diceVal + 1)}
                                aria-label={`Increase dice roll for ${deed.propertyName}`}
                                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-colors"
                              >
                                <Plus size={14} />
                              </motion.button>
                            </div>
                          </div>
                        )}

                        {isSelf ? (
                          <div className="grid grid-cols-2 gap-2">
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={
                                propBusy ||
                                hasBuildings ||
                                isPledged ||
                                otherTransferPlayers.length === 0
                              }
                              onClick={() => {
                                setTransferTargetId(otherTransferPlayers[0]?.id || '');
                                setPropAction((prev) =>
                                  prev?.spaceIndex === space.index && prev.mode === 'transfer'
                                    ? null
                                    : { spaceIndex: space.index, mode: 'transfer' }
                                );
                              }}
                              className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                isConfirming && propAction.mode === 'transfer'
                                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <ArrowRightLeft size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                              Transfer
                            </motion.button>

                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={propBusy || hasBuildings}
                              onClick={() =>
                                setPropAction((prev) =>
                                  prev?.spaceIndex === space.index && prev.mode === 'mortgage'
                                    ? null
                                    : { spaceIndex: space.index, mode: 'mortgage' }
                                )
                              }
                              className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                isConfirming && propAction.mode === 'mortgage'
                                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <ShieldCheck size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                              {isMortgaged ? 'Unmortgage' : 'Mortgage'}
                            </motion.button>

                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={propBusy || hasBuildings || isPledged}
                              onClick={() =>
                                setPropAction((prev) =>
                                  prev?.spaceIndex === space.index && prev.mode === 'sell_bank'
                                    ? null
                                    : { spaceIndex: space.index, mode: 'sell_bank' }
                                )
                              }
                              className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                isConfirming && propAction.mode === 'sell_bank'
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <Landmark size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                              {isMortgaged ? 'Return Deed' : 'Sell to Bank'}
                            </motion.button>

                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              onClick={() => setInspectSpaceIndex(space.index)}
                              className="min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                              aria-label={`View ${deed.propertyName} deed`}
                            >
                              <Eye size={14} className="shrink-0" />
                              View Deed
                            </motion.button>
                          </div>
                        ) : !isMortgaged ? (
                          <div className="grid grid-cols-2 gap-2">
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={propBusy || !canPayRent}
                              onClick={() =>
                                setPropAction((prev) =>
                                  prev?.spaceIndex === space.index && prev.mode === 'pay_rent'
                                    ? null
                                    : { spaceIndex: space.index, mode: 'pay_rent' }
                                )
                              }
                              className={`min-h-[42px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                isConfirming && propAction.mode === 'pay_rent'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-amber-500 hover:bg-amber-600 text-white'
                              }`}
                            >
                              <Banknote size={14} className="shrink-0" />
                              Pay Rent
                            </motion.button>

                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              onClick={() => setInspectSpaceIndex(space.index)}
                              className="min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                              aria-label={`View ${deed.propertyName} deed`}
                            >
                              <Eye size={14} className="shrink-0" />
                              View Deed
                            </motion.button>
                          </div>
                        ) : (
                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            onClick={() => setInspectSpaceIndex(space.index)}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                            aria-label={`View ${deed.propertyName} deed`}
                          >
                            <Eye size={14} className="shrink-0" />
                            View Title Deed
                          </motion.button>
                        )}

                        {!isSelf && !isMortgaged && rentInfo.amount > effectiveSpendable && !isConfirming && (
                          <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 font-num tabular-nums">
                            Need {formatMoney(rentInfo.amount, currency)} ({formatMoney(effectiveSpendable, currency)} spendable).
                          </p>
                        )}

                        <AnimatePresence>
                          {isConfirming && (isSelf || propAction.mode === 'pay_rent') && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.16 }}
                              className="overflow-hidden border-t border-slate-200/80 dark:border-slate-800 pt-2.5 space-y-2.5 text-xs"
                            >
                              {propAction.mode === 'transfer' && (
                                <>
                                  <p className="font-bold text-slate-900 dark:text-slate-100">
                                    Transfer {deed.propertyName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Collect payment separately, then select who receives this deed.
                                  </p>
                                  <select
                                    value={transferTargetId}
                                    onChange={(e) => setTransferTargetId(e.target.value)}
                                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                  >
                                    {otherTransferPlayers.map((tp) => (
                                      <option key={tp.id} value={tp.id}>
                                        {tp.name}
                                      </option>
                                    ))}
                                  </select>
                                </>
                              )}

                              {propAction.mode === 'mortgage' && (() => {
                                const unmortgageCost = getUnmortgageCost(deed.mortgageValue);
                                const unmortgageInterest = Math.max(0, unmortgageCost - deed.mortgageValue);
                                return (
                                  <>
                                    <p className="font-bold text-slate-900 dark:text-slate-100">
                                      {isMortgaged
                                        ? `Unmortgage ${deed.propertyName}?`
                                        : `Mortgage ${deed.propertyName}?`}
                                    </p>
                                    <p className="text-slate-600 dark:text-slate-300 font-num tabular-nums">
                                      {isMortgaged
                                        ? `Pay ${formatMoney(unmortgageCost, currency)} (${formatMoney(deed.mortgageValue, currency)} + ${formatMoney(unmortgageInterest, currency)} 10% interest) to restore rent.`
                                        : `Receive ${formatMoney(deed.mortgageValue, currency)} from the Bank.`}
                                    </p>
                                    {isMortgaged &&
                                      Number(currentPlayer.balance ?? 0) < unmortgageCost && (
                                        <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 font-num tabular-nums">
                                          Insufficient cash ({formatMoney(currentPlayer.balance ?? 0, currency)} available).
                                        </p>
                                      )}
                                  </>
                                );
                              })()}

                              {propAction.mode === 'sell_bank' && (
                                <>
                                  <p className="font-bold text-slate-900 dark:text-slate-100">
                                    {isMortgaged
                                      ? `Return ${deed.propertyName} to Bank?`
                                      : `Sell ${deed.propertyName} to Bank?`}
                                  </p>
                                  <p className="text-slate-600 dark:text-slate-300 font-num tabular-nums">
                                    {deed.ownershipStatus === 'owned'
                                      ? `Receive ${formatMoney(deed.mortgageValue, currency)} and return deed to Bank Stack.`
                                      : 'Return this mortgaged Title Deed to the Bank Stack.'}
                                  </p>
                                </>
                              )}

                              {propAction.mode === 'pay_rent' && (
                                <>
                                  <p className="font-bold text-slate-900 dark:text-slate-100">
                                    Pay Rent for {deed.propertyName}?
                                  </p>
                                  <p className="text-slate-600 dark:text-slate-300 font-num tabular-nums">
                                    Send{' '}
                                    <span className="font-bold text-slate-900 dark:text-slate-100">
                                      {formatMoney(rentInfo.amount, currency)}
                                    </span>{' '}
                                    ({rentInfo.tierLabel}) to{' '}
                                    <span className="font-semibold">
                                      {ownerPlayer?.name || deed.ownerName || 'Owner'}
                                    </span>
                                    .
                                  </p>
                                </>
                              )}

                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={propBusy}
                                  onClick={() => setPropAction(null)}
                                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap transition-colors"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    propBusy ||
                                    (propAction.mode === 'transfer' && !transferTargetId) ||
                                    (propAction.mode === 'mortgage' &&
                                      isMortgaged &&
                                      Number(currentPlayer.balance ?? 0) < getUnmortgageCost(deed.mortgageValue)) ||
                                    (propAction.mode === 'pay_rent' && !canPayRent)
                                  }
                                  onClick={() => void handleConfirmPropAction()}
                                  className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                                >
                                  <Check size={14} />
                                  {propBusy
                                    ? 'Processing...'
                                    : propAction.mode === 'pay_rent'
                                      ? 'Confirm Pay'
                                      : 'Confirm'}
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </motion.article>
                  );
                }
              )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <DeedCardModal
        open={inspectSpace !== null}
        onClose={() => setInspectSpaceIndex(null)}
        space={inspectSpace}
        deed={inspectDeed}
        override={inspectSpace ? spaceOverrides[inspectSpace.index] : undefined}
        currencySymbol={currency}
        players={room.players}
        isBanker={isBanker}
        allowEdit={false}
      />
    </div>
  );
}
