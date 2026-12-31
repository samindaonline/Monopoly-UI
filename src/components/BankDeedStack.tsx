import {
  ArrowRight,
  ArrowRightLeft,
  Building2,
  Check,
  Clock,
  Eye,
  Gavel,
  Home,
  Layers,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  BANK_TOTAL_HOTELS,
  BANK_TOTAL_HOUSES,
  COLOR_GROUP_META,
  COLOR_GROUP_SORT_ORDER,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getCurrentDeedRent,
  getDeedColorHex,
  getDeedHeaderText,
  getUnmortgageCost,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import type {
  BoardSpaceConfig,
  PropertyColorGroup,
  PropertyDeedData,
} from '../types/monopoly';
import {
  formatMoney,
  formatMortgageCountdown,
  formatTimeShort,
  getMortgageDefaultRounds,
} from '../utils/format';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { ColorSwatchFilter } from './ColorSwatchFilter';
import { DeedCardModal } from './DeedCardModal';
import { ModernSelect } from './ModernSelect';
import { PlayerAvatar } from './PlayerAvatar';

interface ResolvedDeedEntry {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
}

export function BankDeedStack() {
  const { t } = useTranslation();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const activeAuction = useAppSelector((s) => s.board.activeAuction);
  const transactions = useAppSelector((s) => s.transactions.items);

  const currency = room.settings?.currencySymbol || 'LKR';
  const mortgageDefaultRounds = getMortgageDefaultRounds(room.settings);
  const boardEnabled = room.boardEnabled;
  const hasActiveAuction = Boolean(activeAuction);
  const currentPlayer =
    room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  const [stackTab, setStackTab] = useState<'bank_stack' | 'issued' | 'all'>('bank_stack');
  const [groupFilter, setGroupFilter] = useState<'all' | PropertyColorGroup>('all');
  const [ownerFilterId, setOwnerFilterId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal states
  const [sendEntry, setSendEntry] = useState<ResolvedDeedEntry | null>(null);
  const [recipientId, setRecipientId] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'already_paid' | 'collect' | ''>('');
  const [collectAmount, setCollectAmount] = useState<string>('0');
  const [sendingDeed, setSendingDeed] = useState(false);

  const [manageEntry, setManageEntry] = useState<ResolvedDeedEntry | null>(null);
  const [chargeForBuilding, setChargeForBuilding] = useState<boolean>(true);
  const [updatingBuilding, setUpdatingBuilding] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState<string>('');

  const [auctionEntry, setAuctionEntry] = useState<ResolvedDeedEntry | null>(null);
  const [auctionDurationSec, setAuctionDurationSec] = useState<number>(25);
  const [auctionStartingBid, setAuctionStartingBid] = useState<string>('');
  const [startingAuction, setStartingAuction] = useState(false);

  const [inspectSpaceIndex, setInspectSpaceIndex] = useState<number | null>(null);

  const allDeeds = useMemo<ResolvedDeedEntry[]>(() => {
    const list: ResolvedDeedEntry[] = [];
    for (const space of MONOPOLY_GLOBAL_SPACES) {
      if (!space.defaultDeed) continue;
      const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
      if (deed) {
        list.push({ space, deed });
      }
    }
    return list.sort((a, b) => {
      const ga = COLOR_GROUP_SORT_ORDER.indexOf(a.deed.colorGroup);
      const gb = COLOR_GROUP_SORT_ORDER.indexOf(b.deed.colorGroup);
      if (ga !== gb) return ga - gb;
      return a.space.index - b.space.index;
    });
  }, [spaceOverrides]);

  const ownedGroupCountByOwner = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { deed } of allDeeds) {
      if (deed.ownershipStatus === 'owned' && deed.ownerId) {
        const key = `${deed.ownerId}:${deed.colorGroup}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return counts;
  }, [allDeeds]);

  const getGroupOwnedCount = (deed: PropertyDeedData) =>
    deed.ownerId ? ownedGroupCountByOwner.get(`${deed.ownerId}:${deed.colorGroup}`) || 0 : 0;

  const bankStackCount = useMemo(
    () => allDeeds.filter((d) => d.deed.ownershipStatus === 'unowned').length,
    [allDeeds]
  );
  const issuedCount = allDeeds.length - bankStackCount;
  const bankSupply = useMemo(
    () => getBankBuildingSupply(spaceOverrides),
    [spaceOverrides]
  );

  // Recent payments into the Bank (helps Banker spot who just paid for a deed)
  const recentBankPayments = useMemo(() => {
    return transactions
      .filter(
        (tx) =>
          tx.toId === 'BANK' &&
          tx.fromId !== 'BANK' &&
          (tx.type === 'bank_collect' || tx.type === 'peer_transfer')
      )
      .slice(0, 4);
  }, [transactions]);

  const latestPaidByPlayerId = useMemo(() => {
    const map = new Map<string, { amount: number; note: string; createdAt: number }>();
    for (const tx of recentBankPayments) {
      if (!map.has(tx.fromId)) {
        map.set(tx.fromId, {
          amount: tx.amount,
          note: tx.note,
          createdAt: tx.createdAt,
        });
      }
    }
    return map;
  }, [recentBankPayments]);

  const filteredDeeds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allDeeds.filter(({ space, deed }) => {
      if (stackTab === 'bank_stack' && deed.ownershipStatus !== 'unowned') return false;
      if (stackTab === 'issued' && deed.ownershipStatus === 'unowned') return false;
      if (ownerFilterId !== 'all') {
        if (ownerFilterId === 'BANK') {
          if (deed.ownershipStatus !== 'unowned') return false;
        } else if (deed.ownerId !== ownerFilterId) {
          return false;
        }
      }
      if (groupFilter !== 'all' && deed.colorGroup !== groupFilter) return false;
      if (!q) return true;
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
  }, [allDeeds, stackTab, ownerFilterId, groupFilter, searchQuery]);

  const groupedFilteredDeeds = useMemo(() => {
    const buckets = new Map<PropertyColorGroup, ResolvedDeedEntry[]>();
    for (const entry of filteredDeeds) {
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
  }, [filteredDeeds, t]);

  const openSendModal = (entry: ResolvedDeedEntry) => {
    setSendEntry(entry);
    setRecipientId('');
    setPaymentMode('');
    setCollectAmount(String(entry.deed.purchasePrice || 0));
  };

  const closeSendModal = () => {
    if (sendingDeed) return;
    setSendEntry(null);
    setRecipientId('');
    setPaymentMode('');
  };

  const parsedCollectAmount = Number(collectAmount);
  const canConfirmSendDeed =
    Boolean(sendEntry) &&
    Boolean(recipientId) &&
    paymentMode !== '' &&
    (paymentMode !== 'collect' ||
      (collectAmount.trim() !== '' && Number.isFinite(parsedCollectAmount) && parsedCollectAmount >= 0)) &&
    !sendingDeed;

  const handleConfirmSendDeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendEntry || !recipientId || paymentMode === '' || !canConfirmSendDeed) return;
    setSendingDeed(true);
    try {
      const ok = await roomService.sendDeedToPlayer({
        spaceIndex: sendEntry.space.index,
        playerId: recipientId,
        collectPayment: paymentMode === 'collect',
        customAmount: paymentMode === 'collect' ? Math.max(0, parsedCollectAmount || 0) : 0,
      });
      if (ok) {
        setSendEntry(null);
        setRecipientId('');
        setPaymentMode('');
      }
    } finally {
      setSendingDeed(false);
    }
  };

  const openAuctionModal = (entry: ResolvedDeedEntry) => {
    const defaultStart = entry.deed.purchasePrice >= 500 ? 50 : 10;
    setAuctionEntry(entry);
    setAuctionDurationSec(25);
    setAuctionStartingBid(String(defaultStart));
  };

  const handleConfirmStartAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auctionEntry || startingAuction || hasActiveAuction) return;
    setStartingAuction(true);
    try {
      const parsedStart = Math.round(Number(auctionStartingBid) || 0);
      const ok = await roomService.startBankDeedAuction({
        spaceIndex: auctionEntry.space.index,
        durationSeconds: auctionDurationSec,
        startingBid: parsedStart >= 1 ? parsedStart : undefined,
      });
      if (ok) {
        setAuctionEntry(null);
      }
    } finally {
      setStartingAuction(false);
    }
  };

  const handleBuildingChange = async (params: {
    entry: ResolvedDeedEntry;
    houses: number;
    hasHotel: boolean;
    ownershipStatus: 'owned' | 'mortgaged';
    chargeAmount?: number;
    paymentNote?: string;
  }) => {
    if (updatingBuilding) return;
    setUpdatingBuilding(true);
    try {
      await roomService.updateDeedState({
        spaceIndex: params.entry.space.index,
        houses: params.houses,
        hasHotel: params.hasHotel,
        ownershipStatus: params.ownershipStatus,
        chargeAmount: params.chargeAmount,
        paymentNote: params.paymentNote,
      });
    } finally {
      setUpdatingBuilding(false);
    }
  };

  const handleReturnToBankStack = async (entry: ResolvedDeedEntry) => {
    if (updatingBuilding) return;
    setUpdatingBuilding(true);
    try {
      const ok = await roomService.returnDeedToBank(entry.space.index);
      if (ok) {
        setManageEntry(null);
      }
    } finally {
      setUpdatingBuilding(false);
    }
  };

  const handleBankerTransferDeed = async (entry: ResolvedDeedEntry, targetPlayerId: string) => {
    if (updatingBuilding || !targetPlayerId) return;
    setUpdatingBuilding(true);
    try {
      const ok = await roomService.bankerTransferDeed({
        spaceIndex: entry.space.index,
        targetPlayerId,
      });
      if (ok) {
        setManageEntry(null);
      }
    } finally {
      setUpdatingBuilding(false);
    }
  };

  // Keep manageEntry live with latest spaceOverrides
  const activeManageEntry = useMemo(() => {
    if (!manageEntry) return null;
    return allDeeds.find((d) => d.space.index === manageEntry.space.index) || manageEntry;
  }, [manageEntry, allDeeds]);

  const inspectSpace =
    inspectSpaceIndex !== null ? MONOPOLY_GLOBAL_SPACES[inspectSpaceIndex] : null;
  const inspectDeed = inspectSpace
    ? resolveSpaceDeed(inspectSpace, spaceOverrides[inspectSpace.index])
    : null;

  const formatDeedPrice = (deed: PropertyDeedData, val: number) => {
    if (deed.configStatus === 'placeholder' && val === 0) return t('bankDeedStack.configurable');
    return formatMoney(val, currency);
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
      {/* Header + Stacked Deck Summary */}
      <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Tactile stacked cards visual */}
            <div className="relative w-11 h-11 shrink-0">
              <span className="absolute inset-0 translate-x-1 -translate-y-1 rounded-xl bg-amber-200 dark:bg-amber-900/60 border border-amber-300 dark:border-amber-700" />
              <span className="absolute inset-0 translate-x-0.5 -translate-y-0.5 rounded-xl bg-emerald-200 dark:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700" />
              <span className="relative w-full h-full rounded-xl bg-slate-900 dark:bg-emerald-600 text-white inline-flex items-center justify-center shadow-xs">
                <Layers size={19} />
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                  {t('bankDeedStack.stackTitle')}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-num text-xs font-bold border border-emerald-200/80 dark:border-emerald-800/60">
                  {t('bankDeedStack.inStackCount', { count: bankStackCount })}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-num text-xs font-semibold">
                  {t('bankDeedStack.issuedCount', { count: issuedCount })}
                </span>
                {boardEnabled && (
                  <>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-num text-xs font-semibold inline-flex items-center gap-1">
                      <Home size={12} />
                      {t('bankDeedStack.housesSupply', {
                        rem: bankSupply.remainingHouses,
                        total: BANK_TOTAL_HOUSES,
                      })}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-rose-50/80 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-num text-xs font-semibold inline-flex items-center gap-1">
                      <Building2 size={12} />
                      {t('bankDeedStack.hotelsSupply', {
                        rem: bankSupply.remainingHotels,
                        total: BANK_TOTAL_HOTELS,
                      })}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                {boardEnabled
                  ? t('bankDeedStack.descBoard')
                  : t('bankDeedStack.descPhysical')}
              </p>
            </div>
          </div>

          {/* Stack View Filter Tabs */}
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1 shrink-0 self-start sm:self-auto">
            {[
              { id: 'bank_stack' as const, label: t('bankDeedStack.tabBankStack', { count: bankStackCount }) },
              { id: 'issued' as const, label: t('bankDeedStack.tabIssued', { count: issuedCount }) },
              { id: 'all' as const, label: t('bankDeedStack.tabAll', { count: allDeeds.length }) },
            ].map((tab) => {
              const active = stackTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStackTab(tab.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
        </div>

        {/* Recent Payments to Bank Strip */}
        {recentBankPayments.length > 0 && (
          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 px-3.5 py-2.5 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 shrink-0">
              {t('bankDeedStack.recentBankPayments')}
            </span>
            {recentBankPayments.map((tx) => (
              <span
                key={tx.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 text-xs text-slate-700 dark:text-slate-200"
              >
                <span className="font-semibold">{tx.fromName}</span>
                <span className="font-num font-bold text-emerald-600 dark:text-emerald-400">
                  {formatMoney(tx.amount, currency)}
                </span>
                {tx.note && (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[120px]">
                    · {tx.note}
                  </span>
                )}
              </span>
            ))}
          </div>
        )}

        {/* Search + Player Filter + Color Swatch Filters */}
        <div className="space-y-2.5">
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
                placeholder={t('bankDeedStack.searchPlaceholderLong')}
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:w-48 shrink-0">
              <ModernSelect
                size="sm"
                align="right"
                sheetTitle={t('playerDeeds.filterByPlayer')}
                searchPlaceholder={t('playerDeeds.searchPlayers')}
                value={ownerFilterId}
                onChange={(val) => {
                  setOwnerFilterId(val);
                  if (val !== 'all' && val !== 'BANK' && stackTab === 'bank_stack') {
                    setStackTab('issued');
                  } else if (val === 'BANK' && stackTab === 'issued') {
                    setStackTab('bank_stack');
                  }
                }}
                options={[
                  { value: 'all', label: t('playerDeeds.allPlayers') },
                  { value: 'BANK', label: t('bankDeedStack.bankUnowned') },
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
          </div>

          <ColorSwatchFilter
            value={groupFilter}
            onChange={(val) => setGroupFilter(val as 'all' | PropertyColorGroup)}
          />
        </div>
      </div>

      {/* Deed Cards Grid */}
      <div className="p-4 sm:p-5">
        {filteredDeeds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-1.5">
            <p className="font-display font-bold text-sm text-slate-700 dark:text-slate-200">
              {stackTab === 'bank_stack'
                ? t('bankDeedStack.emptyUnowned')
                : stackTab === 'issued'
                  ? t('bankDeedStack.emptyIssued')
                  : t('bankDeedStack.emptyAll')}
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {stackTab === 'issued'
                ? t('bankDeedStack.emptyIssuedHint')
                : t('bankDeedStack.emptyClearHint')}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedFilteredDeeds.map((section) => (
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

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {section.entries.map(({ space, deed }) => {
                    const groupMeta = COLOR_GROUP_META[deed.colorGroup];
              const isOwned = deed.ownershipStatus !== 'unowned';
              const ownerPlayer = deed.ownerId
                ? room.players.find((p) => p.id === deed.ownerId) || null
                : null;
              const ownsFullGroup =
                space.type === 'property' &&
                doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);
              const currentRent = getCurrentDeedRent(
                deed,
                getGroupOwnedCount(deed),
                ownsFullGroup
              );
              const isUtility = deed.colorGroup === 'utility';
              const ownedUtilityMult = t('playerDeeds.diceRate', {
                mult: getGroupOwnedCount(deed) >= 2 ? 100 : 40,
              });

              return (
                <div
                  key={space.id}
                  className="group rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 overflow-hidden flex flex-col justify-between transition-all hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm"
                >
                  {/* Deed Color Strip */}
                  <div>
                    <div
                      style={{
                        backgroundColor: getDeedColorHex(deed),
                        color: getDeedHeaderText(deed),
                      }}
                      className="px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider truncate">
                        {deed.groupName || groupMeta.label}
                      </span>
                      <span className="font-mono text-[10px] font-bold opacity-85 shrink-0">
                        #{space.index}
                      </span>
                    </div>

                    <div className="p-3.5 space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 inline-flex items-center justify-center shrink-0">
                          <BoardSpaceIllustration space={space} size={26} iconOverride={deed.icon} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {deed.propertyName}
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {deed.groupName || groupMeta.label}
                          </p>
                        </div>
                      </div>

                      {/* Price & Rent Quick Metrics */}
                      <div className="grid grid-cols-2 gap-1.5 text-xs">
                        <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5">
                          <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                            {t('bankDeedStack.price')}
                          </span>
                          <span className="font-num font-bold text-slate-900 dark:text-slate-100 truncate block">
                            {formatDeedPrice(deed, deed.purchasePrice)}
                          </span>
                        </div>
                        <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5">
                          <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                            {isOwned
                              ? ownsFullGroup && !deed.hasHotel && deed.houses === 0 && deed.ownershipStatus === 'owned'
                                ? t('bankDeedStack.activeRent2x')
                                : t('bankDeedStack.activeRent')
                              : isUtility
                                ? t('bankDeedStack.rentRule')
                                : t('bankDeedStack.baseRent')}
                          </span>
                          <span className="font-num font-bold text-emerald-600 dark:text-emerald-400 truncate block">
                            {isOwned
                              ? deed.ownershipStatus === 'mortgaged'
                                ? t('common.mortgaged')
                                : isUtility
                                  ? ownedUtilityMult
                                  : formatDeedPrice(deed, currentRent)
                              : isUtility
                                ? t('bankDeedStack.diceRuleRange')
                                : formatDeedPrice(deed, deed.baseRent)}
                          </span>
                        </div>
                      </div>

                      {/* Owner & Buildings Summary (if issued) */}
                      {isOwned && (
                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlayerAvatar
                              name={ownerPlayer?.name || deed.ownerName || t('common.player')}
                              color={ownerPlayer?.color || '#059669'}
                              photoUrl={ownerPlayer?.photoUrl}
                              size="sm"
                            />
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {ownerPlayer?.name || deed.ownerName || t('common.player')}
                            </span>
                          </div>

                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              deed.ownershipStatus === 'mortgaged'
                                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                : boardEnabled && deed.hasHotel
                                  ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                                  : boardEnabled && deed.houses > 0
                                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {deed.ownershipStatus === 'mortgaged'
                              ? t('common.mortgaged')
                              : boardEnabled && deed.hasHotel
                                ? t('playerDeeds.oneHotel')
                                : boardEnabled && deed.houses > 0
                                  ? `${deed.houses}H`
                                  : t('bankDeedStack.owned')}
                          </span>
                        </div>
                      )}
                      {isOwned &&
                        deed.ownershipStatus === 'mortgaged' &&
                        mortgageDefaultRounds > 0 && (() => {
                          const rem =
                            typeof deed.mortgageRoundsRemaining === 'number'
                              ? deed.mortgageRoundsRemaining
                              : mortgageDefaultRounds;
                          const colorCls =
                            rem <= 1
                              ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200/90 dark:border-rose-900/70 text-rose-700 dark:text-rose-300'
                              : rem === 2
                                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900/60 text-amber-800 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200';
                          return (
                            <div
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${colorCls}`}
                            >
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                                <Clock size={12} className="shrink-0" />
                                {formatMortgageCountdown(
                                  mortgageDefaultRounds,
                                  deed.mortgageRoundsRemaining
                                )}
                              </span>
                            </div>
                          );
                        })()}
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="px-3.5 pb-3.5 flex items-center gap-2">
                    {!isOwned ? (
                      <>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() => openSendModal({ space, deed })}
                          className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <Send size={13} />
                          {t('bankDeedStack.send')}
                        </motion.button>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          disabled={hasActiveAuction}
                          onClick={() => openAuctionModal({ space, deed })}
                          title={
                            hasActiveAuction
                              ? t('bankDeedStack.auctionWaitTitle')
                              : t('bankDeedStack.auctionStartTitle', { name: deed.propertyName })
                          }
                          className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <Gavel size={13} />
                          {t('bankDeedStack.startAuction')}
                        </motion.button>
                      </>
                    ) : (
                      <motion.button
                        whileTap={{ scale: 0.97 }}
                        type="button"
                        onClick={() => {
                          const firstOther = room.players.find(
                            (p) => p.id !== deed.ownerId && !p.isBankrupt
                          );
                          setTransferTargetId(firstOther?.id || '');
                          setManageEntry({ space, deed });
                        }}
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {boardEnabled ? <Building2 size={13} /> : <ArrowRightLeft size={13} />}
                        {boardEnabled ? t('bankDeedStack.housesManage') : t('bankDeedStack.manageDeed')}
                      </motion.button>
                    )}

                    <button
                      type="button"
                      onClick={() => setInspectSpaceIndex(space.index)}
                      className="min-w-[38px] min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors"
                      title={t('bankDeedStack.viewTitleDeed')}
                      aria-label={t('playerDeeds.inspectAria', { name: deed.propertyName })}
                    >
                      <Eye size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Send Deed to Player Modal */}
      <AnimatePresence>
        {sendEntry && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('bankDeedStack.sendModalAria', { name: sendEntry.deed.propertyName })}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={closeSendModal}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              {/* Color Banner */}
              <div
                style={{
                  backgroundColor: getDeedColorHex(sendEntry.deed),
                  color: getDeedHeaderText(sendEntry.deed),
                }}
                className="px-5 py-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-11 h-11 rounded-xl bg-white/95 inline-flex items-center justify-center shrink-0">
                    <BoardSpaceIllustration space={sendEntry.space} size={30} iconOverride={sendEntry.deed.icon} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                      {t('bankDeedStack.sendModalBanner')}
                    </p>
                    <h3 className="font-display font-extrabold text-xl truncate">
                      {sendEntry.deed.propertyName}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sendingDeed}
                  onClick={closeSendModal}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-black/15 hover:bg-black/25 inline-flex items-center justify-center shrink-0"
                  aria-label={t('common.close')}
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleConfirmSendDeed} className="p-5 overflow-y-auto space-y-4">
                {/* Recipient Selection */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {t('bankDeedStack.selectPlayer')}
                    </span>
                    {!recipientId && (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        {t('bankDeedStack.tapPlayer')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2">
                    {room.players.map((p) => {
                      const active = p.id === recipientId;
                      const paidInfo = latestPaidByPlayerId.get(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setRecipientId(p.id)}
                          className={`min-h-[52px] p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                            active
                              ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50 ring-1 ring-emerald-500/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <PlayerAvatar
                            name={p.name}
                            color={p.color}
                            photoUrl={p.photoUrl}
                            size="sm"
                            isBanker={p.isBanker}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {p.name}
                            </p>
                            {paidInfo ? (
                              <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                                {t('bankDeedStack.paidAt', {
                                  amount: formatMoney(paidInfo.amount, currency),
                                  time: formatTimeShort(paidInfo.createdAt),
                                })}
                              </p>
                            ) : (
                              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                                {p.isBanker ? t('common.banker') : t('common.player')}
                              </p>
                            )}
                          </div>
                          {active && (
                            <Check size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Payment Mode */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {t('bankDeedStack.paymentHandling')}
                    </span>
                    {paymentMode === '' && (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        {t('bankDeedStack.chooseOption')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      aria-pressed={paymentMode === 'already_paid'}
                      onClick={() => setPaymentMode('already_paid')}
                      className={`p-3 rounded-xl border text-left transition-colors flex items-start gap-2.5 ${
                        paymentMode === 'already_paid'
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-500/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <ShieldCheck
                        size={17}
                        className={`shrink-0 mt-0.5 ${
                          paymentMode === 'already_paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                          {t('bankDeedStack.alreadyPaidTitle')}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {t('bankDeedStack.alreadyPaidDesc')}
                        </p>
                      </div>
                      {paymentMode === 'already_paid' && (
                        <Check size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      aria-pressed={paymentMode === 'collect'}
                      onClick={() => setPaymentMode('collect')}
                      className={`p-3 rounded-xl border text-left transition-colors flex items-start gap-2.5 ${
                        paymentMode === 'collect'
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-500/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <ArrowRight
                        size={17}
                        className={`shrink-0 mt-0.5 ${
                          paymentMode === 'collect'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                          {t('bankDeedStack.collectTitle')}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {t('bankDeedStack.collectDesc')}
                        </p>
                      </div>
                      {paymentMode === 'collect' && (
                        <Check size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      )}
                    </button>
                  </div>

                  {paymentMode === 'collect' && (
                    <div className="pt-1">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('bankDeedStack.purchaseAmount', { currency })}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={collectAmount}
                        onChange={(e) => setCollectAmount(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-lg font-num font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={sendingDeed}
                    onClick={closeSendModal}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={!canConfirmSendDeed}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <Send size={15} />
                    {sendingDeed ? t('bankDeedStack.sending') : t('bankDeedStack.sendDeed')}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Manage Issued Deed (Houses / Hotels / Mortgage / Return to Stack) */}
      <AnimatePresence>
        {activeManageEntry && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('bankDeedStack.manageAria', { name: activeManageEntry.deed.propertyName })}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => !updatingBuilding && setManageEntry(null)}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div
                style={{
                  backgroundColor: getDeedColorHex(activeManageEntry.deed),
                  color: getDeedHeaderText(activeManageEntry.deed),
                }}
                className="px-5 py-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-11 h-11 rounded-xl bg-white/95 inline-flex items-center justify-center shrink-0">
                    <BoardSpaceIllustration space={activeManageEntry.space} size={30} iconOverride={activeManageEntry.deed.icon} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider opacity-85 truncate">
                      {t('bankDeedStack.ownedBy', {
                        name: activeManageEntry.deed.ownerName || t('common.player'),
                      })}
                    </p>
                    <h3 className="font-display font-extrabold text-xl truncate">
                      {activeManageEntry.deed.propertyName}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={updatingBuilding}
                  onClick={() => setManageEntry(null)}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-black/15 hover:bg-black/25 inline-flex items-center justify-center shrink-0"
                  aria-label={t('common.close')}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                    <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      {t('bankDeedStack.currentRent')}
                    </p>
                    <p className="font-num font-bold text-lg text-emerald-600 dark:text-emerald-400">
                      {activeManageEntry.deed.ownershipStatus === 'mortgaged'
                        ? t('common.mortgaged')
                        : activeManageEntry.deed.colorGroup === 'utility'
                          ? t('playerDeeds.diceRate', {
                              mult: getGroupOwnedCount(activeManageEntry.deed) >= 2 ? 100 : 40,
                            })
                          : formatDeedPrice(
                              activeManageEntry.deed,
                              getCurrentDeedRent(
                                activeManageEntry.deed,
                                getGroupOwnedCount(activeManageEntry.deed),
                                activeManageEntry.space.type === 'property' &&
                                  doesOwnerHoldFullColorGroup(
                                    activeManageEntry.deed.colorGroup,
                                    activeManageEntry.deed.ownerId,
                                    spaceOverrides
                                  )
                              )
                            )}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                    <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      {boardEnabled ? t('bankDeedStack.development') : t('bankDeedStack.mortgageValue')}
                    </p>
                    <p className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                      {!boardEnabled
                        ? formatDeedPrice(activeManageEntry.deed, activeManageEntry.deed.mortgageValue)
                        : activeManageEntry.deed.ownershipStatus === 'mortgaged'
                          ? t('common.mortgaged')
                          : activeManageEntry.deed.hasHotel
                            ? t('playerDeeds.oneHotel')
                            : activeManageEntry.deed.houses > 0
                              ? `${activeManageEntry.deed.houses} ${
                                  activeManageEntry.deed.houses === 1
                                    ? t('playerDeeds.houseSingle')
                                    : t('playerDeeds.housePlural')
                                }`
                              : t('bankDeedStack.noBuildings')}
                    </p>
                  </div>
                </div>

                {boardEnabled && activeManageEntry.space.type === 'property' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <Home size={14} className="text-emerald-600 dark:text-emerald-400" />
                        {t('bankDeedStack.housesAndHotelSupply', {
                          houses: bankSupply.remainingHouses,
                          totalHouses: BANK_TOTAL_HOUSES,
                          hotels: bankSupply.remainingHotels,
                          totalHotels: BANK_TOTAL_HOTELS,
                        })}
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={chargeForBuilding}
                          onChange={(e) => setChargeForBuilding(e.target.checked)}
                          className="accent-emerald-600 rounded"
                        />
                        {t('bankDeedStack.chargeOwnerIfCost')}
                      </label>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[0, 1, 2, 3, 4].map((count) => {
                        const isActive =
                          activeManageEntry.deed.ownershipStatus === 'owned' &&
                          !activeManageEntry.deed.hasHotel &&
                          activeManageEntry.deed.houses === count;
                        const additionalHousesNeeded = activeManageEntry.deed.hasHotel
                          ? count
                          : Math.max(0, count - activeManageEntry.deed.houses);
                        const exceedsHouseSupply = additionalHousesNeeded > bankSupply.remainingHouses;
                        const delta = Math.max(0, count - activeManageEntry.deed.houses);
                        const upgradeCost =
                          chargeForBuilding && !activeManageEntry.deed.hasHotel && delta > 0
                            ? delta * activeManageEntry.deed.houseCost
                            : 0;

                        return (
                          <button
                            key={count}
                            type="button"
                            disabled={updatingBuilding || (!isActive && exceedsHouseSupply)}
                            onClick={() =>
                              void handleBuildingChange({
                                entry: activeManageEntry,
                                houses: count,
                                hasHotel: false,
                                ownershipStatus: 'owned',
                                chargeAmount: upgradeCost,
                                paymentNote:
                                  count === 0
                                    ? `Cleared houses on ${activeManageEntry.deed.propertyName}`
                                    : `${count} ${count === 1 ? 'House' : 'Houses'} on ${activeManageEntry.deed.propertyName}`,
                              })
                            }
                            className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold transition-colors disabled:opacity-45 ${
                              isActive
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                            }`}
                          >
                            {count === 0
                              ? t('bankDeedStack.zeroHouses')
                              : `${count} ${
                                  count === 1
                                    ? t('playerDeeds.houseSingle')
                                    : t('playerDeeds.housePlural')
                                }`}
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        disabled={
                          updatingBuilding ||
                          (!activeManageEntry.deed.hasHotel && bankSupply.remainingHotels <= 0)
                        }
                        onClick={() => {
                          const missingHouses = Math.max(0, 4 - activeManageEntry.deed.houses);
                          const hotelCharge =
                            chargeForBuilding && !activeManageEntry.deed.hasHotel
                              ? missingHouses * activeManageEntry.deed.houseCost +
                                activeManageEntry.deed.hotelCost
                              : 0;
                          void handleBuildingChange({
                            entry: activeManageEntry,
                            houses: 0,
                            hasHotel: true,
                            ownershipStatus: 'owned',
                            chargeAmount: hotelCharge,
                            paymentNote: `Hotel built on ${activeManageEntry.deed.propertyName}`,
                          });
                        }}
                        className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold transition-colors disabled:opacity-45 ${
                          activeManageEntry.deed.ownershipStatus === 'owned' &&
                          activeManageEntry.deed.hasHotel
                            ? 'border-rose-600 bg-rose-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-rose-400'
                        }`}
                      >
                        {t('playerDeeds.oneHotel')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Reassign / Transfer Issued Deed to Another Player */}
                {(() => {
                  const transferablePlayers = room.players.filter(
                    (p) => p.id !== activeManageEntry.deed.ownerId && !p.isBankrupt
                  );
                  const hasBuildings =
                    activeManageEntry.deed.hasHotel || activeManageEntry.deed.houses > 0;
                  if (transferablePlayers.length === 0) return null;
                  const resolvedTarget =
                    transferablePlayers.some((p) => p.id === transferTargetId)
                      ? transferTargetId
                      : transferablePlayers[0].id;
                  return (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <ArrowRightLeft size={14} className="text-blue-600 dark:text-blue-400" />
                        {t('bankDeedStack.transferDeedToPlayer')}
                      </span>
                      {hasBuildings && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          {t('bankDeedStack.clearBeforeTransfer')}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <div className="flex-1 min-w-0">
                          <ModernSelect
                            size="sm"
                            accent="blue"
                            sheetTitle={t('bankDeedStack.transferDeedToSheet')}
                            placeholder={t('playerDeeds.choosePlayer')}
                            value={resolvedTarget}
                            disabled={updatingBuilding || hasBuildings}
                            onChange={(val) => setTransferTargetId(val)}
                            options={transferablePlayers.map((tp) => ({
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
                        <button
                          type="button"
                          disabled={updatingBuilding || hasBuildings || !resolvedTarget}
                          onClick={() =>
                            void handleBankerTransferDeed(activeManageEntry, resolvedTarget)
                          }
                          className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors"
                        >
                          {t('bankDeedStack.transfer')}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2">
                  {activeManageEntry.deed.ownershipStatus === 'mortgaged' && (
                    <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer px-1">
                      <input
                        type="checkbox"
                        checked={chargeForBuilding}
                        onChange={(e) => setChargeForBuilding(e.target.checked)}
                        className="accent-emerald-600 rounded"
                      />
                      <span className="font-num tabular-nums">
                        {t('bankDeedStack.chargeUnmortgage', {
                          amount: formatMoney(
                            getUnmortgageCost(activeManageEntry.deed.mortgageValue),
                            currency
                          ),
                        })}
                      </span>
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={updatingBuilding}
                    onClick={() => {
                      const isUnmortgaging =
                        activeManageEntry.deed.ownershipStatus === 'mortgaged';
                      const unmortgageCost = getUnmortgageCost(
                        activeManageEntry.deed.mortgageValue
                      );
                      void handleBuildingChange({
                        entry: activeManageEntry,
                        houses: activeManageEntry.deed.houses,
                        hasHotel: activeManageEntry.deed.hasHotel,
                        ownershipStatus: isUnmortgaging ? 'owned' : 'mortgaged',
                        chargeAmount:
                          isUnmortgaging && chargeForBuilding ? unmortgageCost : 0,
                        paymentNote: isUnmortgaging
                          ? `Unmortgaged ${activeManageEntry.deed.propertyName} (incl. 10% interest)`
                          : undefined,
                      });
                    }}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    {activeManageEntry.deed.ownershipStatus === 'mortgaged'
                      ? t('bankDeedStack.unmortgageBtn', {
                          amount: formatMoney(
                            getUnmortgageCost(activeManageEntry.deed.mortgageValue),
                            currency
                          ),
                        })
                      : t('bankDeedStack.markMortgaged')}
                  </button>

                  <button
                    type="button"
                    disabled={updatingBuilding}
                    onClick={() => void handleReturnToBankStack(activeManageEntry)}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/70 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <RotateCcw size={15} />
                    {t('bankDeedStack.returnToBankStack')}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Start Live Bank Auction Modal */}
      <AnimatePresence>
        {auctionEntry && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('bankDeedStack.auctionAria', { name: auctionEntry.deed.propertyName })}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => !startingAuction && setAuctionEntry(null)}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div
                style={{
                  backgroundColor: getDeedColorHex(auctionEntry.deed),
                  color: getDeedHeaderText(auctionEntry.deed),
                }}
                className="px-5 py-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-11 h-11 rounded-xl bg-white/95 inline-flex items-center justify-center shrink-0">
                    <BoardSpaceIllustration space={auctionEntry.space} size={30} iconOverride={auctionEntry.deed.icon} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                      {t('bankDeedStack.liveBankAuction')}
                    </p>
                    <h3 className="font-display font-bold text-base sm:text-lg truncate">
                      {auctionEntry.deed.propertyName}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={startingAuction}
                  onClick={() => setAuctionEntry(null)}
                  className="min-w-[36px] min-h-[36px] rounded-lg bg-black/15 hover:bg-black/25 inline-flex items-center justify-center transition-colors shrink-0"
                  aria-label={t('bankDeedStack.closeAuctionSetup')}
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleConfirmStartAuction} className="p-5 space-y-4 overflow-y-auto">
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-amber-900 dark:text-amber-200 font-medium">
                    {t('bankDeedStack.faceValue')}
                  </span>
                  <span className="font-num font-bold text-amber-950 dark:text-amber-100 tabular-nums">
                    {formatDeedPrice(auctionEntry.deed, auctionEntry.deed.purchasePrice)}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    {t('bankDeedStack.auctionTimer')}
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[15, 25, 45, 60].map((sec) => {
                      const active = auctionDurationSec === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setAuctionDurationSec(sec)}
                          className={`min-h-[42px] rounded-xl border text-xs font-num font-bold transition-colors ${
                            active
                              ? 'border-amber-500 bg-amber-500 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-amber-400'
                          }`}
                        >
                          {sec}s
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="bank-auction-start-bid"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t('bankDeedStack.openingBid', { currency })}
                  </label>
                  <input
                    id="bank-auction-start-bid"
                    type="number"
                    min={1}
                    max={100000000}
                    step={1}
                    value={auctionStartingBid}
                    onChange={(e) => setAuctionStartingBid(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-num font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                    required
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {t('bankDeedStack.auctionBroadcastHint')}
                  </p>
                </div>

                {hasActiveAuction && (
                  <p className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                    {t('bankDeedStack.auctionActiveWarning')}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={startingAuction}
                    onClick={() => setAuctionEntry(null)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {t('common.cancel')}
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="submit"
                    disabled={
                      startingAuction ||
                      hasActiveAuction ||
                      !Number.isFinite(Number(auctionStartingBid)) ||
                      Math.round(Number(auctionStartingBid)) < 1
                    }
                    className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Gavel size={15} />
                    {startingAuction ? t('bankDeedStack.opening') : t('bankDeedStack.startAuction')}
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* View Full Title Deed Modal (Read-Only) */}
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
    </section>
  );
}
