import {
  ArrowRightLeft,
  Check,
  Eye,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getCurrentDeedRent,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useAppSelector } from '../store';
import type { BoardSpaceConfig, PropertyDeedData } from '../types/monopoly';
import { formatMoney } from '../utils/format';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { DeedCardModal } from './DeedCardModal';
import { PlayerAvatar } from './PlayerAvatar';

interface ResolvedOwnedDeed {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
  activeRent: number;
  ownsFullGroup: boolean;
}

export function PlayerDeedsPanel() {
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);

  const currency = room.settings?.currencySymbol || '$';
  const boardEnabled = room.boardEnabled;
  const currentPlayer =
    room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  const [viewTab, setViewTab] = useState<'mine' | 'all_issued'>('mine');
  const [ownerFilterId, setOwnerFilterId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [inspectSpaceIndex, setInspectSpaceIndex] = useState<number | null>(null);

  const [propAction, setPropAction] = useState<{
    spaceIndex: number;
    mode: 'transfer' | 'mortgage' | 'sell_bank';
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

    return raw.map(({ space, deed }) => {
      const ownedCount = deed.ownerId
        ? groupCounts.get(`${deed.ownerId}:${deed.colorGroup}`) || 0
        : 0;
      const ownsFullGroup =
        space.type === 'property' &&
        doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);
      return {
        space,
        deed,
        ownsFullGroup,
        activeRent: getCurrentDeedRent(deed, ownedCount, ownsFullGroup),
      };
    });
  }, [spaceOverrides]);

  const myDeeds = useMemo(
    () =>
      currentPlayer
        ? allIssuedDeeds.filter((entry) => entry.deed.ownerId === currentPlayer.id)
        : [],
    [allIssuedDeeds, currentPlayer]
  );

  const visibleDeeds = useMemo(() => {
    const base = viewTab === 'mine' ? myDeeds : allIssuedDeeds;
    const byOwner =
      viewTab === 'all_issued' && ownerFilterId !== 'all'
        ? base.filter((entry) => entry.deed.ownerId === ownerFilterId)
        : base;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byOwner;
    return byOwner.filter(
      ({ space, deed }) =>
        deed.propertyName.toLowerCase().includes(q) ||
        (space.subtitle || '').toLowerCase().includes(q) ||
        (deed.ownerName || '').toLowerCase().includes(q)
    );
  }, [viewTab, myDeeds, allIssuedDeeds, ownerFilterId, searchQuery]);

  if (!currentPlayer) return null;

  const jailBailAmount = Math.max(
    50,
    Math.round((room.settings?.passGoAmount ?? 2000) * 0.25)
  );
  const myJailFreeCards = Math.max(
    0,
    Math.round(Number(currentPlayer.jailFreeCards ?? 0))
  );
  const playersInJailOrHoldingCards = room.players.filter(
    (p) => p.id !== currentPlayer.id && (p.inJail || (p.jailFreeCards ?? 0) > 0)
  );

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
              <span className="font-num text-xs font-bold text-amber-700 dark:text-amber-300">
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
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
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
                  className="min-h-[44px] px-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 disabled:opacity-45 text-amber-900 dark:text-amber-200 font-num text-xs sm:text-sm font-bold transition-colors"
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
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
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
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={jailBusy || !jailTransferTargetId}
                    onClick={() => void handleTransferJailCard()}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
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

      {/* Property Deeds & Exchange Section (works with or without Virtual Board) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                <Layers size={18} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  Title Deeds &amp; Property Exchange
                </h2>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  {boardEnabled
                    ? 'Inspect, transfer, mortgage, or sell your Title Deeds.'
                    : 'Physical Board Mode — manage, mortgage, sell, or send Title Deeds directly without houses or hotels.'}
                </p>
              </div>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setViewTab('mine');
                  setPropAction(null);
                }}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
                  setPropAction(null);
                }}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewTab === 'all_issued'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                All Issued ({allIssuedDeeds.length})
              </button>
            </div>
          </div>

          {(allIssuedDeeds.length > 4 || viewTab === 'all_issued') && (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search deed name or owner..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                />
              </div>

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
          )}
        </div>

        <div className="p-4 sm:p-5">
          {visibleDeeds.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center space-y-1.5">
              <p className="font-display font-bold text-sm text-slate-700 dark:text-slate-200">
                {viewTab === 'mine'
                  ? 'You do not hold any Title Deeds yet'
                  : 'No Title Deeds have been issued yet'}
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {isBanker
                  ? 'Open the Bank tab to send Title Deeds from the Bank Stack to players.'
                  : 'Pay the Bank or another player, then receive your Title Deed here.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {visibleDeeds.map(({ space, deed, activeRent, ownsFullGroup }) => {
                const groupMeta = COLOR_GROUP_META[deed.colorGroup];
                const isSelf = deed.ownerId === currentPlayer.id;
                const hasBuildings = deed.hasHotel || deed.houses > 0;
                const isUtility = deed.colorGroup === 'utility';
                const ownerPlayer = deed.ownerId
                  ? room.players.find((p) => p.id === deed.ownerId) || null
                  : null;
                const isConfirming = propAction && propAction.spaceIndex === space.index;

                const statusLabel =
                  deed.ownershipStatus === 'mortgaged'
                    ? 'Mortgaged'
                    : boardEnabled && deed.hasHotel
                      ? '1 Hotel'
                      : boardEnabled && deed.houses > 0
                        ? `${deed.houses} ${deed.houses === 1 ? 'House' : 'Houses'}`
                        : ownsFullGroup
                          ? 'Full Set (2×)'
                          : 'Owned';

                return (
                  <div
                    key={space.id}
                    className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div
                        style={{
                          backgroundColor: groupMeta.hex,
                          color: groupMeta.headerText,
                        }}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-white/95 inline-flex items-center justify-center shrink-0">
                            <BoardSpaceIllustration space={space} size={20} />
                          </span>
                          <div className="min-w-0">
                            <p className="font-display font-bold text-sm truncate">
                              {deed.propertyName}
                            </p>
                            <p className="text-[10px] opacity-85 truncate">
                              {groupMeta.label} · #{space.index}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider shrink-0">
                          {statusLabel}
                        </span>
                      </div>

                      <div className="p-3.5 space-y-2.5">
                        {viewTab === 'all_issued' && (
                          <div className="flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5">
                            <PlayerAvatar
                              name={ownerPlayer?.name || deed.ownerName || 'Player'}
                              color={ownerPlayer?.color || '#059669'}
                              photoUrl={ownerPlayer?.photoUrl}
                              size="sm"
                            />
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {ownerPlayer?.name || deed.ownerName || 'Player'}
                              {isSelf ? ' (You)' : ''}
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5">
                            <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                              Active Rent
                            </span>
                            <span className="font-num font-bold text-emerald-600 dark:text-emerald-400 truncate block">
                              {deed.ownershipStatus === 'mortgaged'
                                ? 'Mortgaged'
                                : isUtility
                                  ? '40× / 100× Dice'
                                  : formatMoney(activeRent, currency)}
                            </span>
                          </div>

                          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5">
                            <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                              Mortgage Value
                            </span>
                            <span className="font-num font-bold text-slate-900 dark:text-slate-100 truncate block">
                              {formatMoney(deed.mortgageValue, currency)}
                            </span>
                          </div>
                        </div>

                        {isSelf && hasBuildings && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                            Clear houses or hotels before mortgaging, selling, or transferring this deed.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-3.5 pb-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isSelf && (
                          <>
                            <button
                              type="button"
                              disabled={
                                propBusy || hasBuildings || otherTransferPlayers.length === 0
                              }
                              onClick={() => {
                                setTransferTargetId(otherTransferPlayers[0]?.id || '');
                                setPropAction({
                                  spaceIndex: space.index,
                                  mode: 'transfer',
                                });
                              }}
                              className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                            >
                              <ArrowRightLeft size={13} className="text-blue-600 dark:text-blue-400" />
                              Transfer
                            </button>

                            <button
                              type="button"
                              disabled={propBusy || hasBuildings}
                              onClick={() =>
                                setPropAction({
                                  spaceIndex: space.index,
                                  mode: 'mortgage',
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                            >
                              <ShieldCheck size={13} className="text-amber-600 dark:text-amber-400" />
                              {deed.ownershipStatus === 'mortgaged' ? 'Unmortgage' : 'Mortgage'}
                            </button>

                            <button
                              type="button"
                              disabled={propBusy || hasBuildings}
                              onClick={() =>
                                setPropAction({
                                  spaceIndex: space.index,
                                  mode: 'sell_bank',
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Landmark size={13} className="text-emerald-600 dark:text-emerald-400" />
                              Sell
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => setInspectSpaceIndex(space.index)}
                          className="ml-auto min-h-[38px] px-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                          aria-label={`View ${deed.propertyName} deed`}
                        >
                          <Eye size={13} />
                          Deed
                        </button>
                      </div>

                      <AnimatePresence>
                        {isConfirming && isSelf && (
                          <motion.div
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.16 }}
                            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2.5 text-xs"
                          >
                            {propAction.mode === 'transfer' && (
                              <>
                                <p className="font-bold text-slate-900 dark:text-slate-100">
                                  Transfer {deed.propertyName} Deed
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Collect payment separately, then choose who receives this Title Deed.
                                </p>
                                <select
                                  value={transferTargetId}
                                  onChange={(e) => setTransferTargetId(e.target.value)}
                                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                                >
                                  {otherTransferPlayers.map((tp) => (
                                    <option key={tp.id} value={tp.id}>
                                      {tp.name}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}

                            {propAction.mode === 'mortgage' && (
                              <>
                                <p className="font-bold text-slate-900 dark:text-slate-100">
                                  {deed.ownershipStatus === 'mortgaged'
                                    ? `Confirm Unmortgage ${deed.propertyName}?`
                                    : `Confirm Mortgage ${deed.propertyName}?`}
                                </p>
                                <p className="text-slate-600 dark:text-slate-300">
                                  {deed.ownershipStatus === 'mortgaged'
                                    ? `Pay ${formatMoney(deed.mortgageValue, currency)} to restore rent.`
                                    : `Receive ${formatMoney(deed.mortgageValue, currency)} from the Bank.`}
                                </p>
                              </>
                            )}

                            {propAction.mode === 'sell_bank' && (
                              <>
                                <p className="font-bold text-slate-900 dark:text-slate-100">
                                  Sell {deed.propertyName} to Bank?
                                </p>
                                <p className="text-slate-600 dark:text-slate-300">
                                  {deed.ownershipStatus === 'owned'
                                    ? `Receive ${formatMoney(deed.mortgageValue, currency)} and return deed to Bank Stack.`
                                    : 'Return this mortgaged Title Deed to the Bank Stack.'}
                                </p>
                              </>
                            )}

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={propBusy}
                                onClick={() => setPropAction(null)}
                                className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={
                                  propBusy ||
                                  (propAction.mode === 'transfer' && !transferTargetId) ||
                                  (propAction.mode === 'mortgage' &&
                                    deed.ownershipStatus === 'mortgaged' &&
                                    Number(currentPlayer.balance ?? 0) < deed.mortgageValue)
                                }
                                onClick={() => void handleConfirmPropAction()}
                                className="min-h-[36px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1"
                              >
                                <Check size={13} />
                                {propBusy ? 'Saving...' : 'Confirm'}
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                );
              })}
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
