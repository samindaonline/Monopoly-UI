import {
  Check,
  KeyRound,
  Layers,
  Lock,
  Search,
  Send,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  COLOR_GROUP_META,
  COLOR_GROUP_SORT_ORDER,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getColorGroupSpaces,
  getCurrentDeedRent,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useDevelopmentLabels } from '../hooks/useDevelopmentLabels';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import type { PropertyColorGroup } from '../types/monopoly';
import { formatMoney, getJailBailFine, getMortgageDefaultRounds } from '../utils/format';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { ColorSwatchFilter } from './ColorSwatchFilter';
import { ModernSelect } from './ModernSelect';
import { PlayerDeedCard, type PledgedLoanInfo, type ResolvedOwnedDeed } from './deeds/PlayerDeedCard';

const LazyDeedCardModal = lazyWithRetry(() =>
  import('./DeedCardModal').then((m) => ({ default: m.DeedCardModal }))
);

interface PlayerDeedsPanelProps {
  spendableBalance?: number;
}

type DeedStatusFilter = 'all' | 'sets' | 'mortgaged';

export function PlayerDeedsPanel({ spendableBalance }: PlayerDeedsPanelProps = {}) {
  const { t } = useTranslation();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const board = useAppSelector((s) => s.board.gameState);
  const loans = useAppSelector((s) => s.loans.items);

  const pledgedBySpace = useMemo(() => {
    const map = new Map<number, PledgedLoanInfo>();
    for (const loan of loans) {
      if (loan.status !== 'active' && loan.status !== 'pending') continue;
      if (!Array.isArray(loan.collateralSpaceIndexes)) continue;
      for (const idx of loan.collateralSpaceIndexes) {
        if (Number.isInteger(idx) && idx >= 0 && idx < 40 && !map.has(idx)) {
          map.set(idx, {
            loanId: loan.id,
            lenderName: loan.lenderId === 'BANK' ? t('common.bank') : loan.lenderName,
            isBank: loan.lenderId === 'BANK',
            status: loan.status,
            roundsRemaining:
              typeof loan.roundsRemaining === 'number' ? loan.roundsRemaining : null,
          });
        }
      }
    }
    return map;
  }, [loans, t]);

  const currency = room.settings?.currencySymbol || 'LKR';
  const mortgageDefaultRounds = getMortgageDefaultRounds(room.settings);
  const devLabels = useDevelopmentLabels();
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
  const [deedModalMounted, setDeedModalMounted] = useState(false);
  const [utilityDiceBySpace, setUtilityDiceBySpace] = useState<Record<number, number>>({});

  useEffect(() => {
    if (inspectSpaceIndex !== null) setDeedModalMounted(true);
  }, [inspectSpaceIndex]);

  const [propAction, setPropAction] = useState<{
    spaceIndex: number;
    mode: 'pay_rent';
  } | null>(null);
  const [propBusy, setPropBusy] = useState(false);

  const [jailBusy, setJailBusy] = useState(false);
  const [jailTransferOpen, setJailTransferOpen] = useState(false);
  const [jailTransferTargetId, setJailTransferTargetId] = useState<string>('');

  const otherTransferPlayers = useMemo(
    () => room.players.filter((p) => p.id !== currentPlayer?.id && !p.isBankrupt),
    [room.players, currentPlayer?.id]
  );

  const allIssuedDeeds = useMemo<ResolvedOwnedDeed[]>(() => {
    const raw: Array<{ space: ResolvedOwnedDeed['space']; deed: ResolvedOwnedDeed['deed'] }> = [];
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
        (deed.groupName || '').toLowerCase().includes(q) ||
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
          ? t('playerDeeds.airports')
          : group === 'utility'
            ? t('playerDeeds.utilities')
            : COLOR_GROUP_META[group].label,
      hex: COLOR_GROUP_META[group].hex,
      entries: buckets.get(group)!,
    }));
  }, [visibleDeeds, t]);

  if (!currentPlayer) return null;

  const jailBailAmount = getJailBailFine(room.settings);
  const myJailFreeCards = Math.max(
    0,
    Math.round(Number(currentPlayer.jailFreeCards ?? 0))
  );
  const playersInJailOrHoldingCards = room.players.filter(
    (p) => p.id !== currentPlayer.id && (p.inJail || (p.jailFreeCards ?? 0) > 0)
  );

  const playerById = useMemo(
    () => new Map(room.players.map((p) => [p.id, p])),
    [room.players]
  );

  const getUtilityDice = useCallback(
    (spaceIndex: number): number => {
      const stored = utilityDiceBySpace[spaceIndex];
      if (stored !== undefined && stored >= 2 && stored <= 12) return stored;
      if (lastRollTotal !== null) return lastRollTotal;
      return 7;
    },
    [utilityDiceBySpace, lastRollTotal]
  );

  const setUtilityDice = useCallback((spaceIndex: number, nextValue: number) => {
    const clamped = Math.max(2, Math.min(12, Math.round(nextValue)));
    setUtilityDiceBySpace((prev) => ({
      ...prev,
      [spaceIndex]: clamped,
    }));
  }, []);

  const handleTogglePayRentConfirm = useCallback((spaceIndex: number) => {
    setPropAction((prev) =>
      prev?.spaceIndex === spaceIndex && prev.mode === 'pay_rent'
        ? null
        : { spaceIndex, mode: 'pay_rent' }
    );
  }, []);

  const handleCancelPayRentConfirm = useCallback(() => {
    setPropAction(null);
  }, []);

  const handleConfirmPayRent = useCallback(
    async (targetEntry: ResolvedOwnedDeed) => {
      if (propBusy) return;
      if (
        !targetEntry.deed.ownerId ||
        targetEntry.deed.ownerId === currentPlayer?.id ||
        targetEntry.deed.ownershipStatus !== 'owned' ||
        currentPlayer?.isBankrupt
      ) {
        return;
      }
      const isUtility = targetEntry.deed.colorGroup === 'utility';
      const isAirport = targetEntry.deed.colorGroup === 'railroad';
      const utilMult = targetEntry.activeGroupCount >= 2 ? 100 : 40;
      const diceVal = getUtilityDice(targetEntry.space.index);
      const amount = isUtility
        ? utilMult * diceVal
        : Math.max(0, Math.round(targetEntry.activeRent));
      const tierLabel = isUtility
        ? `${utilMult}×${diceVal}`
        : isAirport
          ? `${Math.max(1, targetEntry.activeGroupCount)} ${
              Math.max(1, targetEntry.activeGroupCount) === 1
                ? t('playerDeeds.airportSingle')
                : t('playerDeeds.airportPlural')
            }`
          : targetEntry.deed.hasHotel
            ? devLabels.majorSingular
            : targetEntry.deed.houses > 0
              ? `${targetEntry.deed.houses} ${
                  targetEntry.deed.houses === 1
                    ? devLabels.unitSingular
                    : devLabels.unitPlural
                }`
              : targetEntry.ownsFullGroup
                ? t('playerDeeds.fullSet2x')
                : t('playerDeeds.baseRent');

      if (amount <= 0 || amount > effectiveSpendable) return;
      setPropBusy(true);
      try {
        const ok = await roomService.transferMoney({
          toId: targetEntry.deed.ownerId,
          amount,
          note: `Rent: ${targetEntry.deed.propertyName} (${tierLabel})`.slice(0, 100),
        });
        if (ok) {
          setPropAction(null);
        }
      } finally {
        setPropBusy(false);
      }
    },
    [propBusy, currentPlayer?.id, currentPlayer?.isBankrupt, effectiveSpendable, getUtilityDice, devLabels, t]
  );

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
                    ? t('playerDeeds.jailTitle')
                    : t('playerDeeds.jailCardTitle')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentPlayer.inJail
                    ? t('playerDeeds.jailDesc', {
                        amount: formatMoney(jailBailAmount, currency),
                        cardHint: myJailFreeCards > 0 ? t('playerDeeds.jailCardHint') : '',
                      })
                    : myJailFreeCards > 0
                      ? t('playerDeeds.jailHoldDesc', {
                          count: myJailFreeCards,
                          unit:
                            myJailFreeCards === 1
                              ? t('playerDeeds.cardSingle')
                              : t('playerDeeds.cardPlural'),
                        })
                      : t('playerDeeds.jailTableStatus')}
                </p>
              </div>
            </div>

            {myJailFreeCards > 0 && (
              <span className="font-num tabular-nums text-xs font-bold text-amber-700 dark:text-amber-300">
                {t('playerDeeds.escapeCardsCount', {
                  count: myJailFreeCards,
                  unit:
                    myJailFreeCards === 1
                      ? t('playerDeeds.escapeCardSingle')
                      : t('playerDeeds.escapeCardPlural'),
                })}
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
                  {t('playerDeeds.useJailCard')}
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
                  {t('playerDeeds.payBail', { amount: formatMoney(jailBailAmount, currency) })}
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
                  {t('playerDeeds.sendCardToPlayer')}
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
                <div className="flex-1 min-w-0">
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
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={jailBusy}
                    onClick={() => setJailTransferOpen(false)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={jailBusy || !jailTransferTargetId}
                    onClick={() => void handleTransferJailCard()}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Check size={14} />
                    {t('playerDeeds.sendCard')}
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
                  {p.inJail ? t('playerDeeds.inJailDot') : ''}
                  {(p.jailFreeCards ?? 0) > 0
                    ? t('playerDeeds.escapeCardsDot', {
                        count: p.jailFreeCards ?? 0,
                        unit:
                          (p.jailFreeCards ?? 0) === 1
                            ? t('playerDeeds.escapeCardSingle')
                            : t('playerDeeds.escapeCardPlural'),
                      })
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
                  {t('playerDeeds.portfolioTitle')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {boardEnabled
                    ? t('playerDeeds.portfolioDescBoard')
                    : t('playerDeeds.portfolioDescPhysical')}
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
                {t('playerDeeds.myDeedsCount', { count: myDeeds.length })}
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
                {t('playerDeeds.allIssuedCount', { count: allIssuedDeeds.length })}
              </button>
            </div>
          </div>

          {/* Portfolio Summary Strip (Single Elevation, Hairline Dividers) */}
          {scopedBaseDeeds.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200/70 dark:divide-slate-800">
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {viewTab === 'mine' ? t('playerDeeds.yourDeeds') : t('playerDeeds.issuedDeeds')}
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {portfolioMetrics.deedsCount}
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1.5">
                    · {portfolioMetrics.completedSetsCount}{' '}
                    {portfolioMetrics.completedSetsCount === 1
                      ? t('playerDeeds.setSingle')
                      : t('playerDeeds.setPlural')}
                  </span>
                </p>
              </div>

              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('playerDeeds.portfolioCost')}
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatMoney(portfolioMetrics.totalPurchaseValue, currency)}
                </p>
              </div>

              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('playerDeeds.mortgageLiquidity')}
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                  {formatMoney(portfolioMetrics.availableMortgageLiquidity, currency)}
                </p>
              </div>

              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('playerDeeds.activeRentPotential')}
                </p>
                <p className="font-num tabular-nums text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatMoney(portfolioMetrics.activeRentTotal, currency)}
                  {portfolioMetrics.utilityActiveCount > 0 && (
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                      {t('playerDeeds.plusDice')}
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
                    { id: 'all', label: t('playerDeeds.allCount', { count: scopedBaseDeeds.length }) },
                    { id: 'sets', label: t('playerDeeds.fullSetsCount', { count: portfolioMetrics.fullSetDeedsCount }) },
                    { id: 'mortgaged', label: t('playerDeeds.mortgagedCount', { count: portfolioMetrics.mortgagedCount }) },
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

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 md:max-w-xl">
                <div className="relative flex-1">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('playerDeeds.searchPlaceholderDeeds')}
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {viewTab === 'all_issued' && (
                  <div className="sm:w-44 shrink-0">
                    <ModernSelect
                      size="sm"
                      align="right"
                      sheetTitle={t('playerDeeds.filterByPlayer')}
                      searchPlaceholder={t('playerDeeds.searchPlayers')}
                      value={ownerFilterId}
                      onChange={(val) => setOwnerFilterId(val)}
                      options={[
                        { value: 'all', label: t('playerDeeds.allPlayers') },
                        ...room.players.map((p) => ({
                          value: p.id,
                          label: `${p.name}${p.id === currentPlayer.id ? t('playerDeeds.youSuffix') : ''}`,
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
            </div>
          )}

          {(scopedBaseDeeds.length > 0 || viewTab === 'all_issued') && (
            <ColorSwatchFilter
              value={groupFilter}
              onChange={(val) => setGroupFilter(val as 'all' | PropertyColorGroup)}
            />
          )}
        </div>

        {/* Deeds Grid */}
        <div className="p-4 sm:p-5">
          {visibleDeeds.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-1.5">
              <p className="font-display font-bold text-sm text-slate-700 dark:text-slate-200">
                {scopedBaseDeeds.length > 0
                  ? t('playerDeeds.emptyFilterTitle')
                  : viewTab === 'mine'
                    ? t('playerDeeds.emptyMineTitle')
                    : t('playerDeeds.emptyIssuedTitle')}
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {scopedBaseDeeds.length > 0
                  ? t('playerDeeds.emptyFilterBody')
                  : isBanker
                    ? t('playerDeeds.emptyBankerBody')
                    : t('playerDeeds.emptyPlayerBody')}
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
                      {section.entries.length}{' '}
                      {section.entries.length === 1
                        ? t('playerDeeds.deedSingle')
                        : t('playerDeeds.deedPlural')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {section.entries.map((entry) => {
                      const ownerPlayer = entry.deed.ownerId
                        ? playerById.get(entry.deed.ownerId) || null
                        : null;
                      return (
                        <PlayerDeedCard
                          key={entry.space.id}
                          entry={entry}
                          ownerPlayer={ownerPlayer}
                          currentPlayerId={currentPlayer.id}
                          isCurrentPlayerBankrupt={Boolean(currentPlayer.isBankrupt)}
                          boardEnabled={boardEnabled}
                          viewTab={viewTab}
                          currency={currency}
                          mortgageDefaultRounds={mortgageDefaultRounds}
                          effectiveSpendable={effectiveSpendable}
                          pledgedInfo={pledgedBySpace.get(entry.space.index) || null}
                          utilityDiceVal={getUtilityDice(entry.space.index)}
                          lastRollTotal={lastRollTotal}
                          isConfirmingRent={Boolean(
                            propAction && propAction.spaceIndex === entry.space.index
                          )}
                          propBusy={propBusy}
                          devLabels={devLabels}
                          onInspect={setInspectSpaceIndex}
                          onSetUtilityDice={setUtilityDice}
                          onTogglePayRentConfirm={handleTogglePayRentConfirm}
                          onCancelPayRentConfirm={handleCancelPayRentConfirm}
                          onConfirmPayRent={(item) => void handleConfirmPayRent(item)}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {deedModalMounted && (
        <Suspense fallback={null}>
          <LazyDeedCardModal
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
        </Suspense>
      )}
    </div>
  );
}
