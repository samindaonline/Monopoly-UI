import {
  AlertCircle,
  Check,
  ChevronDown,
  Download,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { MONOPOLY_GLOBAL_SPACES, resolveSpaceDeed } from '../config/monopolyBoardConfig';
import { useAppSelector } from '../store';
import { formatMoney } from '../utils/format';
import { formatGrowthRate, getGdpRegimeLabel } from '../utils/gdpCalculator';
import {
  buildNewspaperEdition,
  type NewspaperArticle,
  type NewspaperBeat,
  type PlayerWealthStanding,
} from '../utils/newspaperEngine';
import { DeedCardModal } from './DeedCardModal';
import { MONIVO_OWL_SRC } from './MonivoBrand';

const BEAT_TABS: Array<{ id: NewspaperBeat; label: string }> = [
  { id: 'all', label: 'Front Page' },
  { id: 'real_estate', label: 'Real Estate' },
  { id: 'transfers_treasury', label: 'Treasury & Transfers' },
  { id: 'civic_jail', label: 'Jail & Civic' },
];

type RailTab = 'rankings' | 'cities' | 'brief';

interface LinkedEntity {
  label: string;
  lower: string;
  kind: 'player' | 'property';
  id: string;
}

function getSeenStorageKey(roomCode: string): string {
  return `monivo_news_seen_${(roomCode || 'TABLE').toUpperCase()}`;
}

function readSeenTimestamp(roomCode: string): number {
  try {
    const raw = window.localStorage.getItem(getSeenStorageKey(roomCode));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeSeenTimestamp(roomCode: string, ts: number): void {
  try {
    window.localStorage.setItem(getSeenStorageKey(roomCode), String(ts));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function formatStoryTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPublishedDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isBoundaryChar(ch: string | undefined): boolean {
  if (!ch) return true;
  return !/[a-zA-Z0-9]/.test(ch);
}

export function NewspaperView() {
  const room = useAppSelector((s) => s.room);
  const transactions = useAppSelector((s) => s.transactions.items);
  const loans = useAppSelector((s) => s.loans.items);
  const agreements = useAppSelector((s) => s.agreements.items);
  const notifications = useAppSelector((s) => s.notifications.items);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const activityLog = useAppSelector((s) => s.board.gameState?.activityLog || []);
  const currentPlayer = useMemo(
    () => room.players.find((p) => p.id === room.currentPlayerId) || null,
    [room.players, room.currentPlayerId]
  );

  const roomCode = room.code || 'TABLE';
  const [activeBeat, setActiveBeat] = useState<NewspaperBeat>('all');
  const [pdfFeedback, setPdfFeedback] = useState<
    'idle' | 'exporting' | 'exported' | 'error'
  >('idle');
  const [lastSeenTs, setLastSeenTs] = useState<number>(() =>
    typeof window !== 'undefined' ? readSeenTimestamp(roomCode) : 0
  );
  const [selectedSpaceIndex, setSelectedSpaceIndex] = useState<number | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [mobileRailTab, setMobileRailTab] = useState<RailTab>('rankings');

  useEffect(() => {
    setLastSeenTs(readSeenTimestamp(roomCode));
  }, [roomCode]);

  const edition = useMemo(
    () =>
      buildNewspaperEdition({
        roomCode,
        settings: room.settings || {
          name: 'Table',
          currencySymbol: 'LKR',
          startingCash: 15000,
          passGoAmount: 2000,
          unlimitedBank: true,
        },
        bankBalance: room.bankBalance,
        players: room.players,
        transactions,
        loans,
        agreements,
        notifications,
        spaceOverrides,
        activityLog,
      }),
    [
      roomCode,
      room.settings,
      room.bankBalance,
      room.players,
      transactions,
      loans,
      agreements,
      notifications,
      spaceOverrides,
      activityLog,
    ]
  );

  const isUnread = useCallback(
    (art: NewspaperArticle) =>
      !art.isEditorialSynthesis && art.createdAt > lastSeenTs,
    [lastSeenTs]
  );

  const unreadCount = useMemo(
    () => edition.allArticles.filter(isUnread).length,
    [edition.allArticles, isUnread]
  );

  const handleMarkAllRead = () => {
    const newest = Math.max(
      Date.now(),
      ...edition.allArticles.map((a) => a.createdAt || 0)
    );
    setLastSeenTs(newest);
    writeSeenTimestamp(roomCode, newest);
  };

  // Build entity lookup for clickable player names and property names inside stories
  const entityMatcher = useMemo(() => {
    const list: LinkedEntity[] = [];
    for (const p of room.players) {
      const label = (p.name || '').trim();
      if (label.length >= 2) {
        list.push({ label, lower: label.toLowerCase(), kind: 'player', id: p.id });
      }
    }
    for (const space of MONOPOLY_GLOBAL_SPACES) {
      if (!space.defaultDeed) continue;
      const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
      const name = (deed?.propertyName || space.name || '').trim();
      if (name.length >= 3) {
        list.push({
          label: name,
          lower: name.toLowerCase(),
          kind: 'property',
          id: String(space.index),
        });
      }
    }
    // Longest first so multi-word names win over substrings
    list.sort((a, b) => b.label.length - a.label.length);
    const byLower = new Map<string, LinkedEntity>();
    const uniquePatterns: string[] = [];
    for (const item of list) {
      if (!byLower.has(item.lower)) {
        byLower.set(item.lower, item);
        uniquePatterns.push(escapeRegExp(item.label));
      }
    }
    const regex =
      uniquePatterns.length > 0
        ? new RegExp(`(${uniquePatterns.join('|')})`, 'gi')
        : null;
    return { regex, byLower };
  }, [room.players, spaceOverrides]);

  const renderLinkedText = useCallback(
    (text: string): ReactNode => {
      if (!text || !entityMatcher.regex) return text;
      const nodes: ReactNode[] = [];
      let lastIndex = 0;
      const regex = new RegExp(entityMatcher.regex.source, 'gi');
      let match: RegExpExecArray | null;
      let keyIdx = 0;

      while ((match = regex.exec(text)) !== null) {
        const start = match.index;
        const matched = match[0];
        const end = start + matched.length;
        const prevChar = start > 0 ? text[start - 1] : undefined;
        const nextChar = end < text.length ? text[end] : undefined;
        const entity = entityMatcher.byLower.get(matched.toLowerCase());

        if (!entity || !isBoundaryChar(prevChar) || !isBoundaryChar(nextChar)) {
          continue;
        }
        if (start > lastIndex) {
          nodes.push(text.slice(lastIndex, start));
        }

        const isProp = entity.kind === 'property';
        nodes.push(
          <button
            key={`lnk-${keyIdx++}-${start}`}
            type="button"
            onClick={() => {
              if (isProp) {
                setSelectedSpaceIndex(Number(entity.id));
              } else {
                setSelectedPlayerId(entity.id);
              }
            }}
            className={`inline font-inherit p-0 border-0 bg-transparent underline decoration-dotted underline-offset-2 transition-colors cursor-pointer ${
              isProp
                ? 'decoration-[#14532D]/60 dark:decoration-emerald-400/60 hover:text-[#14532D] dark:hover:text-emerald-300'
                : 'decoration-[#1E3A8A]/60 dark:decoration-sky-400/60 hover:text-[#1E3A8A] dark:hover:text-sky-300'
            }`}
          >
            {matched}
          </button>
        );
        lastIndex = end;
      }

      if (lastIndex === 0) return text;
      if (lastIndex < text.length) {
        nodes.push(text.slice(lastIndex));
      }
      return nodes;
    },
    [entityMatcher]
  );

  const visibleArticles = useMemo(() => {
    if (activeBeat === 'all') return edition.allArticles;
    return edition.allArticles.filter((a) => a.beat === activeBeat);
  }, [edition.allArticles, activeBeat]);

  const leadStory: NewspaperArticle | null =
    activeBeat === 'all' ? edition.leadStory : visibleArticles[0] || null;
  const featureStories: NewspaperArticle[] =
    activeBeat === 'all'
      ? edition.featureStories
      : visibleArticles.slice(1, 5);
  const wireBriefs: NewspaperArticle[] =
    activeBeat === 'all' ? edition.wireBriefs : visibleArticles.slice(5);

  const selectedSpace = useMemo(
    () =>
      selectedSpaceIndex !== null
        ? MONOPOLY_GLOBAL_SPACES.find((s) => s.index === selectedSpaceIndex) || null
        : null,
    [selectedSpaceIndex]
  );

  const selectedDeed = useMemo(
    () =>
      selectedSpace
        ? resolveSpaceDeed(selectedSpace, spaceOverrides[selectedSpace.index])
        : null,
    [selectedSpace, spaceOverrides]
  );

  const selectedPlayerStanding: PlayerWealthStanding | null = useMemo(
    () =>
      selectedPlayerId
        ? edition.wealthRankings.find((r) => r.playerId === selectedPlayerId) || null
        : null,
    [edition.wealthRankings, selectedPlayerId]
  );

  const selectedPlayerRaw = useMemo(
    () =>
      selectedPlayerId
        ? room.players.find((p) => p.id === selectedPlayerId) || null
        : null,
    [room.players, selectedPlayerId]
  );

  const handleExportPdf = async () => {
    if (pdfFeedback === 'exporting') return;
    setPdfFeedback('exporting');
    try {
      const { exportNewspaperToPdf } = await import('../utils/newspaperPdf');
      await exportNewspaperToPdf(edition);
      setPdfFeedback('exported');
      window.setTimeout(() => {
        setPdfFeedback('idle');
      }, 2600);
    } catch {
      setPdfFeedback('error');
      window.setTimeout(() => {
        setPdfFeedback('idle');
      }, 3000);
    }
  };

  const pulse = edition.marketPulse;

  const renderRankingsSection = () => (
    <section aria-label="Market wealth rankings">
      <div className="border-b-2 border-[#1C1917] dark:border-stone-300 pb-1.5 mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-editorial-display text-lg font-bold tracking-tight">
          Market Wealth Rankings
        </h3>
        <span className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          Total Wealth
        </span>
      </div>
      <p className="text-[10.5px] leading-snug text-[#57534E] dark:text-stone-400 mb-3 font-editorial-serif italic">
        Total Wealth = Cash + Property Equity + Building Value − Active Debt
      </p>

      {edition.wealthRankings.length === 0 ? (
        <p className="text-sm font-editorial-serif italic text-[#57534E] dark:text-stone-400">
          No active players seated yet.
        </p>
      ) : (
        <div className="divide-y divide-[#D6CEBE] dark:divide-stone-800">
          {edition.wealthRankings.map((standing) => (
            <button
              key={standing.playerId}
              type="button"
              onClick={() => setSelectedPlayerId(standing.playerId)}
              className="w-full text-left py-2.5 first:pt-0 hover:bg-[#F3EFE8] dark:hover:bg-stone-800/40 -mx-1.5 px-1.5 rounded transition-colors cursor-pointer"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0 flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-xs font-bold text-[#57534E] dark:text-stone-400 shrink-0">
                    {String(standing.rank).padStart(2, '0')}
                  </span>
                  <span className="font-editorial-display font-bold text-sm sm:text-[15px] text-[#1C1917] dark:text-[#F5F2EB] truncate underline decoration-dotted decoration-stone-400/70 underline-offset-2">
                    {standing.playerName}
                  </span>
                  {standing.isBanker && (
                    <span className="text-[11px] text-[#57534E] dark:text-stone-400 shrink-0">
                      · Banker
                    </span>
                  )}
                  {standing.isBankrupt && (
                    <span className="text-[11px] font-semibold text-[#9A3412] dark:text-rose-400 shrink-0">
                      · Bankrupt
                    </span>
                  )}
                </div>
                <span
                  className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
                    standing.netWorth >= 0
                      ? 'text-[#14532D] dark:text-emerald-400'
                      : 'text-[#9A3412] dark:text-rose-400'
                  }`}
                >
                  {formatMoney(standing.netWorth, edition.currency)}
                </span>
              </div>

              <div className="mt-1 pl-6 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#57534E] dark:text-stone-400 font-mono tabular-nums">
                <span>
                  {standing.deedsCount} {standing.deedsCount === 1 ? 'deed' : 'deeds'}
                </span>
                {(standing.housesCount > 0 || standing.hotelsCount > 0) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {standing.housesCount}H / {standing.hotelsCount} HTL
                    </span>
                  </>
                )}
                {standing.propertyEquity > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Eq {formatMoney(standing.propertyEquity, edition.currency)}</span>
                  </>
                )}
                {standing.buildingValue > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Bldg {formatMoney(standing.buildingValue, edition.currency)}</span>
                  </>
                )}
                {standing.activeDebt > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#9A3412] dark:text-amber-400">
                      Debt {formatMoney(standing.activeDebt, edition.currency)}
                    </span>
                  </>
                )}
              </div>

              {standing.monopolies.length > 0 && (
                <p className="mt-0.5 pl-6 text-[11px] font-editorial-serif italic text-[#1E3A8A] dark:text-sky-400">
                  Monopoly: {standing.monopolies.join(', ')}
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </section>
  );

  const renderTopCitiesSection = () => (
    <section aria-label="Top developed cities and holdings">
      <div className="border-b-2 border-[#1C1917] dark:border-stone-300 pb-1.5 mb-3 flex items-baseline justify-between gap-2">
        <h3 className="font-editorial-display text-lg font-bold tracking-tight">
          Top Cities &amp; Deeds
        </h3>
        <span className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          Active Rent
        </span>
      </div>

      {edition.topAssets.length === 0 ? (
        <p className="text-sm font-editorial-serif italic text-[#57534E] dark:text-stone-400">
          All 28 title deeds remain in the Bank stack.
        </p>
      ) : (
        <div className="divide-y divide-[#D6CEBE] dark:divide-stone-800">
          {edition.topAssets.map((asset) => {
            const buildingText =
              asset.ownershipStatus === 'mortgaged'
                ? 'Mortgaged'
                : asset.hasHotel
                  ? 'Hotel'
                  : asset.houses > 0
                    ? `${asset.houses} ${asset.houses === 1 ? 'House' : 'Houses'}`
                    : asset.ownsFullGroup
                      ? 'Full Set 2x'
                      : asset.groupLabel.replace(' Group', '');

            const rentLabel =
              asset.ownershipStatus === 'mortgaged'
                ? 'MORT'
                : asset.groupLabel === 'Utility'
                  ? `${asset.activeRent}x Roll`
                  : formatMoney(asset.activeRent, edition.currency);

            return (
              <button
                key={asset.spaceIndex}
                type="button"
                onClick={() => setSelectedSpaceIndex(asset.spaceIndex)}
                className="w-full text-left py-2.5 first:pt-0 hover:bg-[#F3EFE8] dark:hover:bg-stone-800/40 -mx-1.5 px-1.5 rounded transition-colors cursor-pointer"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-editorial-display font-bold text-sm text-[#1C1917] dark:text-[#F5F2EB] truncate underline decoration-dotted decoration-stone-400/70 underline-offset-2">
                    {asset.propertyName}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
                      asset.ownershipStatus === 'mortgaged'
                        ? 'text-[#9A3412] dark:text-amber-400'
                        : 'text-[#1C1917] dark:text-[#F5F2EB]'
                    }`}
                  >
                    {rentLabel}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[#57534E] dark:text-stone-400">
                  <span className="truncate">{asset.ownerName}</span>
                  <span className="shrink-0">{buildingText}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  const renderExchangeBriefSection = () => (
    <section
      aria-label="Exchange desk summary"
      className="bg-[#F7F4EE] dark:bg-[#1C1A17] border border-[#D6CEBE] dark:border-stone-800 p-4 space-y-2"
    >
      <h4 className="text-xs font-semibold uppercase tracking-widest text-[#57534E] dark:text-stone-400">
        Exchange Desk Brief
      </h4>
      <p className="font-editorial-serif text-xs sm:text-sm leading-relaxed text-[#44403C] dark:text-stone-300">
        Click any underlined player or property name inside dispatches to inspect their
        live profile or Title Deed. Exporting downloads a complete A4 edition covering
        Front Page, Real Estate &amp; Auctions, Treasury &amp; Bankruptcy filings, and
        Jail &amp; Civic dispatches.
      </p>
    </section>
  );

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="bg-[#FBF9F5] dark:bg-[#171513] text-[#1C1917] dark:text-[#F5F2EB] border border-[#D6CEBE] dark:border-stone-800 shadow-sm"
    >
      {/* Top Action & Edition Header Strip */}
      <div className="px-4 sm:px-7 lg:px-9 pt-4 pb-3 border-b border-[#D6CEBE] dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 bg-[#F7F4EE] dark:bg-[#1C1A17]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#57534E] dark:text-stone-400">
          <span>Room {edition.roomCode}</span>
          <span aria-hidden="true">·</span>
          <span>{edition.roomName}</span>
          <span aria-hidden="true">·</span>
          <span>Edition No. {edition.editionNumber}</span>
          <span aria-hidden="true">·</span>
          <span>Banker: {edition.bankerName}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-[#D6CEBE] dark:border-stone-700 hover:bg-[#EBE6DF] dark:hover:bg-stone-800 text-xs font-semibold text-[#1C1917] dark:text-stone-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#9A3412] dark:bg-amber-400" />
              <span>Mark {unreadCount} Read</span>
            </button>
          )}

          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={pdfFeedback === 'exporting'}
            onClick={() => void handleExportPdf()}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 bg-[#1C1917] hover:bg-stone-800 disabled:opacity-70 dark:bg-[#F5F2EB] dark:hover:bg-stone-200 text-[#FBF9F5] dark:text-[#1C1917] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {pdfFeedback === 'exporting' ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>Preparing A4 PDF...</span>
              </>
            ) : pdfFeedback === 'exported' ? (
              <>
                <Check size={15} />
                <span>Full Edition Downloaded</span>
              </>
            ) : pdfFeedback === 'error' ? (
              <>
                <AlertCircle size={15} />
                <span>Export Failed · Retry</span>
              </>
            ) : (
              <>
                <Download size={15} />
                <span>Export Full PDF</span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      {/* Classic Broadsheet Masthead */}
      <header className="px-4 sm:px-7 lg:px-9 pt-6 sm:pt-8 pb-4 text-center">
        <div className="flex flex-col items-center">
          <div className="inline-flex items-center justify-center gap-2.5 sm:gap-4 max-w-full">
            <img
              src={MONIVO_OWL_SRC}
              alt="Monivo by Lazarus owl emblem"
              className="w-10 h-10 sm:w-14 sm:h-14 lg:w-16 lg:h-16 object-contain shrink-0 select-none pointer-events-none grayscale contrast-125 dark:invert dark:brightness-95"
              decoding="async"
            />
            <h2 className="font-editorial-display text-2xl sm:text-5xl lg:text-[3.4rem] font-extrabold tracking-tight leading-none text-[#1C1917] dark:text-[#F5F2EB] text-left sm:text-center">
              {edition.newspaperName}
            </h2>
          </div>
          <p className="font-editorial-serif italic text-xs sm:text-sm text-[#57534E] dark:text-stone-400 mt-2.5">
            Real Estate · Treasury &amp; Transfers · Jail &amp; Civic Dispatch
          </p>
        </div>

        {/* Double-Rule Dateline Bar */}
        <div className="mt-5 border-t border-b-2 border-[#1C1917] dark:border-stone-300 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#44403C] dark:text-stone-300">
          <span>{formatPublishedDate(edition.publishedAt)}</span>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
            <span>
              Treasury:{' '}
              {edition.unlimitedBank
                ? 'Unlimited'
                : formatMoney(edition.bankBalance, edition.currency)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Deeds: {pulse.ownedDeedsCount}/{pulse.totalDeedsCount}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Bank Stock: {pulse.remainingHouses}H / {pulse.remainingHotels} HTL
            </span>
          </div>
        </div>
      </header>

      {/* Market Pulse Strip */}
      <section
        aria-label="Market summary figures"
        className="mx-4 sm:mx-7 lg:mx-9 border-b border-[#D6CEBE] dark:border-stone-800 pb-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4"
      >
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
            Total Net Worth
          </p>
          <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#14532D] dark:text-emerald-400 mt-0.5">
            {formatMoney(pulse.totalMarketNetWorth, edition.currency)}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
            Average GDP
          </p>
          <p
            className={`font-mono tabular-nums text-sm sm:text-base font-bold mt-0.5 ${
              pulse.gdpRegime === 'high'
                ? 'text-[#14532D] dark:text-emerald-400'
                : pulse.gdpRegime === 'low'
                  ? 'text-[#9A3412] dark:text-amber-400'
                  : 'text-[#1C1917] dark:text-[#F5F2EB]'
            }`}
          >
            {formatMoney(pulse.averageGdp, edition.currency)}
          </p>
          <p className="text-[10px] font-medium text-[#57534E] dark:text-stone-400 font-mono tabular-nums">
            {getGdpRegimeLabel(pulse.gdpRegime)}
            {(pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent) !== null
              ? ` · ${formatGrowthRate(pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent)}`
              : ''}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
            Cash in Flow
          </p>
          <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] mt-0.5">
            {formatMoney(pulse.totalCashInFlow, edition.currency)}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
            Active Debt
          </p>
          <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#9A3412] dark:text-amber-400 mt-0.5">
            {formatMoney(pulse.totalActiveDebt, edition.currency)}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
            Mortgaged Deeds
          </p>
          <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] mt-0.5">
            {pulse.mortgagedDeedsCount} active
          </p>
        </div>
      </section>

      {/* Mobile/Tablet Collapsible Market Rail Accordion (shown only below lg) */}
      <div className="lg:hidden mx-4 sm:mx-7 mt-3 border border-[#D6CEBE] dark:border-stone-800 bg-[#F7F4EE] dark:bg-[#1C1A17]">
        <button
          type="button"
          onClick={() => setMobileRailOpen((prev) => !prev)}
          aria-expanded={mobileRailOpen}
          className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-[#1C1917] dark:text-[#F5F2EB]"
        >
          <span>Market Desk · Rankings, Top Deeds &amp; Brief</span>
          <ChevronDown
            size={16}
            className={`transition-transform ${mobileRailOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <AnimatePresence initial={false}>
          {mobileRailOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden border-t border-[#D6CEBE] dark:border-stone-800"
            >
              <div className="px-3 pt-2.5 flex items-center gap-1 border-b border-[#D6CEBE] dark:border-stone-800">
                {(
                  [
                    { id: 'rankings', label: 'Rankings' },
                    { id: 'cities', label: 'Top Deeds' },
                    { id: 'brief', label: 'Brief' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMobileRailTab(tab.id)}
                    className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors ${
                      mobileRailTab === tab.id
                        ? 'border-[#1C1917] dark:border-stone-200 text-[#1C1917] dark:text-[#F5F2EB]'
                        : 'border-transparent text-[#57534E] dark:text-stone-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="p-3.5 bg-[#FBF9F5] dark:bg-[#171513]">
                {mobileRailTab === 'rankings' && renderRankingsSection()}
                {mobileRailTab === 'cities' && renderTopCitiesSection()}
                {mobileRailTab === 'brief' && renderExchangeBriefSection()}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Interactive Section Filter Tabs */}
      <div className="px-4 sm:px-7 lg:px-9 py-3 border-b border-[#D6CEBE] dark:border-stone-800 flex items-center justify-between gap-3 overflow-x-auto scrollbar-subtle-x">
        <div
          className="inline-flex items-center gap-1 p-1 bg-[#EBE6DF] dark:bg-stone-900 rounded-md"
          role="tablist"
          aria-label="Newspaper sections"
        >
          {BEAT_TABS.map((tab) => {
            const active = activeBeat === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveBeat(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#FBF9F5] dark:bg-[#1C1917] text-[#1C1917] dark:text-[#F5F2EB] shadow-xs'
                    : 'text-[#57534E] dark:text-stone-400 hover:text-[#1C1917] dark:hover:text-stone-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="hidden sm:inline text-xs font-mono tabular-nums text-[#57534E] dark:text-stone-400 shrink-0">
          {visibleArticles.length}{' '}
          {visibleArticles.length === 1 ? 'dispatch' : 'dispatches'}
        </span>
      </div>

      {/* Main Broadsheet Asymmetric Grid (70% News Columns / 30% Market Margin Rail on lg+) */}
      <div className="px-4 sm:px-7 lg:px-9 py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-0">
        {/* Left/Main News Canvas (8 cols on lg+) */}
        <div className="lg:col-span-8 lg:pr-7 lg:border-r lg:border-[#D6CEBE] dark:lg:border-stone-800 space-y-7">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeBeat}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="space-y-7"
            >
              {!leadStory ? (
                <div className="py-12 text-center border-y border-[#D6CEBE] dark:border-stone-800 space-y-3">
                  <FileText
                    size={26}
                    className="mx-auto text-[#78716C] dark:text-stone-500"
                  />
                  <h3 className="font-editorial-display text-xl font-bold">
                    No Dispatches Filed in This Section Yet
                  </h3>
                  <p className="font-editorial-serif text-sm text-[#57534E] dark:text-stone-400 max-w-md mx-auto">
                    As players complete property trades, finish auctions, or hit major
                    milestones, dispatches will appear here automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveBeat('all')}
                    className="min-h-[40px] px-4 py-2 text-xs font-semibold border border-[#1C1917] dark:border-stone-300 hover:bg-[#EBE6DF] dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
                  >
                    Return to Front Page
                  </button>
                </div>
              ) : (
                <>
                  {/* Tier 1: Lead Story */}
                  <section
                    aria-label="Lead story"
                    className="pb-6 border-b border-[#1C1917] dark:border-stone-400 after:content-[''] after:block after:clear-both"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold uppercase tracking-widest text-[#9A3412] dark:text-amber-400 mb-2">
                      <span>{leadStory.kicker}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#57534E] dark:text-stone-400">
                        {formatStoryTime(leadStory.createdAt)}
                      </span>
                      {isUnread(leadStory) && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold tracking-wider bg-[#9A3412] dark:bg-amber-500 text-[#FBF9F5] dark:text-[#1C1917]">
                          NEW
                        </span>
                      )}
                    </div>

                    <h3 className="font-editorial-display text-2xl sm:text-3xl lg:text-[2.15rem] font-bold leading-[1.15] tracking-tight text-[#1C1917] dark:text-[#F5F2EB] text-balance">
                      {leadStory.headline}
                    </h3>

                    <p className="font-editorial-serif italic text-base sm:text-lg text-[#44403C] dark:text-stone-300 mt-2.5 leading-snug">
                      {renderLinkedText(leadStory.deck)}
                    </p>

                    <div className="mt-3 mb-4 text-xs text-[#57534E] dark:text-stone-400 flex flex-wrap items-center gap-x-2">
                      <span className="font-semibold text-[#1C1917] dark:text-stone-200">
                        By {leadStory.byline}
                      </span>
                      {leadStory.amount ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Value {formatMoney(leadStory.amount, edition.currency)}
                          </span>
                        </>
                      ) : null}
                    </div>

                    <p className="font-editorial-serif text-[15px] sm:text-base leading-[1.75] text-[#292524] dark:text-stone-200 max-w-prose first-letter:text-5xl first-letter:font-editorial-display first-letter:font-bold first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:leading-[0.82] first-letter:text-[#1C1917] dark:first-letter:text-[#F5F2EB]">
                      {renderLinkedText(leadStory.body)}
                    </p>

                    {leadStory.commentary && (
                      <aside className="mt-4 pl-3.5 border-l-2 border-[#9A3412] dark:border-amber-400 font-editorial-serif italic text-xs sm:text-sm text-[#44403C] dark:text-stone-300 leading-relaxed clear-both">
                        {renderLinkedText(leadStory.commentary)}
                      </aside>
                    )}
                  </section>

                  {/* Tier 2: Secondary Feature Columns */}
                  {featureStories.length > 0 && (
                    <section
                      aria-label="Featured business stories"
                      className="pb-6 border-b border-[#D6CEBE] dark:border-stone-800"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-0">
                        {featureStories.map((story, idx) => {
                          const isRightCol = idx % 2 === 1;
                          const hasRowAbove = idx >= 2;
                          return (
                            <article
                              key={story.id}
                              className={`flex flex-col justify-between ${
                                isRightCol
                                  ? 'md:pl-6 md:border-l md:border-[#D6CEBE] dark:md:border-stone-800'
                                  : 'md:pr-6'
                              } ${
                                hasRowAbove
                                  ? 'pt-5 md:pt-6 border-t border-[#D6CEBE] dark:border-stone-800'
                                  : idx > 0
                                    ? 'pt-5 md:pt-0 border-t md:border-t-0 border-[#D6CEBE] dark:border-stone-800'
                                    : ''
                              }`}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-widest text-[#14532D] dark:text-emerald-400 mb-1.5">
                                  <span>{story.kicker}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#57534E] dark:text-stone-400">
                                    {formatStoryTime(story.createdAt)}
                                  </span>
                                  {isUnread(story) && (
                                    <span className="px-1 py-0.5 text-[9px] font-bold tracking-wider bg-[#9A3412] dark:bg-amber-500 text-[#FBF9F5] dark:text-[#1C1917]">
                                      NEW
                                    </span>
                                  )}
                                </div>

                                <h4 className="font-editorial-display text-lg sm:text-xl font-bold leading-snug text-[#1C1917] dark:text-[#F5F2EB] text-balance">
                                  {story.headline}
                                </h4>

                                <p className="font-editorial-serif text-sm leading-relaxed text-[#44403C] dark:text-stone-300 mt-2">
                                  {renderLinkedText(story.body)}
                                </p>

                                {story.commentary && (
                                  <p className="mt-2.5 pl-2.5 border-l-2 border-[#14532D]/60 dark:border-emerald-400/60 font-editorial-serif italic text-xs text-[#57534E] dark:text-stone-400 leading-relaxed">
                                    {renderLinkedText(story.commentary)}
                                  </p>
                                )}
                              </div>

                              <div className="mt-3 pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E] dark:text-stone-400">
                                <span>{story.byline}</span>
                                {story.amount ? (
                                  <span className="font-mono tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                                    {formatMoney(story.amount, edition.currency)}
                                  </span>
                                ) : null}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Tier 3: Business Wire & Chronological Dispatches */}
                  {wireBriefs.length > 0 && (
                    <section aria-label="Business wire briefs" className="space-y-4">
                      <div className="flex items-baseline justify-between border-b border-[#1C1917] dark:border-stone-400 pb-1.5">
                        <h3 className="font-editorial-display text-lg font-bold tracking-tight">
                          Business Wire &amp; Table Dispatches
                        </h3>
                        <span className="text-xs font-mono tabular-nums text-[#57534E] dark:text-stone-400">
                          Latest {wireBriefs.length}
                        </span>
                      </div>

                      <div className="divide-y divide-[#D6CEBE] dark:divide-stone-800">
                        {wireBriefs.map((brief) => (
                          <div key={brief.id} className="py-3.5 first:pt-1">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#9A3412] dark:text-amber-400">
                                <span>
                                  {brief.kicker} · {formatStoryTime(brief.createdAt)}
                                </span>
                                {isUnread(brief) && (
                                  <span className="px-1 py-0.5 text-[9px] font-bold tracking-wider bg-[#9A3412] dark:bg-amber-500 text-[#FBF9F5] dark:text-[#1C1917]">
                                    NEW
                                  </span>
                                )}
                              </span>
                              {brief.amount ? (
                                <span className="font-mono tabular-nums text-xs font-bold text-[#1C1917] dark:text-stone-200">
                                  {formatMoney(brief.amount, edition.currency)}
                                </span>
                              ) : null}
                            </div>
                            <h5 className="font-editorial-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] mt-1">
                              {brief.headline}
                            </h5>
                            <p className="font-editorial-serif text-sm text-[#44403C] dark:text-stone-300 mt-1 leading-relaxed">
                              {renderLinkedText(brief.body)}
                            </p>
                            {brief.commentary && (
                              <p className="mt-1.5 font-editorial-serif italic text-xs text-[#57534E] dark:text-stone-400">
                                {renderLinkedText(brief.commentary)}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Desktop Right Margin Rail (4 cols on lg+) */}
        <aside className="hidden lg:block lg:col-span-4 lg:pl-7 space-y-7">
          {renderRankingsSection()}
          {renderTopCitiesSection()}
          {renderExchangeBriefSection()}
        </aside>
      </div>

      {/* Quiet Editorial Colophon Footer */}
      <footer className="px-4 sm:px-7 lg:px-9 py-3 border-t border-[#D6CEBE] dark:border-stone-800 bg-[#F7F4EE] dark:bg-[#1C1A17] flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E] dark:text-stone-400">
        <span>
          {edition.newspaperName} · Monivo{' '}
          <span className="font-semibold text-[#009E60]">by Lazarus</span>
        </span>
        <span className="font-mono tabular-nums">
          Room {edition.roomCode} · Edition #{edition.editionNumber}
        </span>
      </footer>

      {/* Interactive Property Deed Modal */}
      <DeedCardModal
        open={Boolean(selectedSpace && selectedDeed)}
        onClose={() => setSelectedSpaceIndex(null)}
        space={selectedSpace}
        deed={selectedDeed}
        override={
          selectedSpace ? spaceOverrides[selectedSpace.index] : undefined
        }
        currencySymbol={edition.currency}
        players={room.players}
        isBanker={Boolean(currentPlayer?.isBanker)}
        allowEdit={false}
      />

      {/* Interactive Player Profile Summary Modal */}
      <AnimatePresence>
        {selectedPlayerStanding && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setSelectedPlayerId(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-sm bg-[#FBF9F5] dark:bg-[#1C1A17] border border-[#D6CEBE] dark:border-stone-700 shadow-xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#D6CEBE] dark:border-stone-800 pb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-white font-bold text-sm"
                    style={{
                      backgroundColor: selectedPlayerStanding.color || '#0F766E',
                    }}
                  >
                    {selectedPlayerStanding.playerName.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <h4 className="font-editorial-display text-lg font-bold text-[#1C1917] dark:text-[#F5F2EB] truncate">
                      {selectedPlayerStanding.playerName}
                    </h4>
                    <p className="text-xs text-[#57534E] dark:text-stone-400">
                      Rank #{selectedPlayerStanding.rank}
                      {selectedPlayerStanding.isBanker ? ' · Banker' : ''}
                      {selectedPlayerStanding.isBankrupt ? ' · Bankrupt' : ''}
                      {selectedPlayerRaw?.inJail ? ' · In Jail' : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlayerId(null)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#57534E] dark:text-stone-400 hover:text-[#1C1917] dark:hover:text-white"
                  aria-label="Close player summary"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-2.5 bg-[#F3EFE8] dark:bg-stone-900/70">
                  <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
                    Net Worth
                  </p>
                  <p className="font-mono tabular-nums font-bold text-[#14532D] dark:text-emerald-400 mt-0.5">
                    {formatMoney(selectedPlayerStanding.netWorth, edition.currency)}
                  </p>
                </div>
                <div className="p-2.5 bg-[#F3EFE8] dark:bg-stone-900/70">
                  <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
                    Cash
                  </p>
                  <p className="font-mono tabular-nums font-bold text-[#1C1917] dark:text-[#F5F2EB] mt-0.5">
                    {formatMoney(selectedPlayerStanding.cash, edition.currency)}
                  </p>
                </div>
                <div className="p-2.5 bg-[#F3EFE8] dark:bg-stone-900/70">
                  <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
                    Portfolio
                  </p>
                  <p className="font-mono tabular-nums font-semibold text-[#1C1917] dark:text-[#F5F2EB] mt-0.5">
                    {selectedPlayerStanding.deedsCount} deeds ·{' '}
                    {selectedPlayerStanding.housesCount}H/{selectedPlayerStanding.hotelsCount}HTL
                  </p>
                </div>
                <div className="p-2.5 bg-[#F3EFE8] dark:bg-stone-900/70">
                  <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
                    Active Debt
                  </p>
                  <p
                    className={`font-mono tabular-nums font-bold mt-0.5 ${
                      selectedPlayerStanding.activeDebt > 0
                        ? 'text-[#9A3412] dark:text-amber-400'
                        : 'text-[#57534E] dark:text-stone-400'
                    }`}
                  >
                    {formatMoney(selectedPlayerStanding.activeDebt, edition.currency)}
                  </p>
                </div>
              </div>

              {selectedPlayerStanding.monopolies.length > 0 && (
                <p className="text-xs font-editorial-serif italic text-[#1E3A8A] dark:text-sky-400">
                  Full Monopolies: {selectedPlayerStanding.monopolies.join(', ')}
                </p>
              )}
              {selectedPlayerStanding.mortgagedCount > 0 && (
                <p className="text-xs text-[#9A3412] dark:text-amber-400">
                  {selectedPlayerStanding.mortgagedCount} mortgaged{' '}
                  {selectedPlayerStanding.mortgagedCount === 1 ? 'property' : 'properties'}
                </p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}
