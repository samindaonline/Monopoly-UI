import { AlertCircle, Building2, Check, Download, FileText, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { useAppSelector } from '../store';
import { formatMoney } from '../utils/format';
import {
  buildNewspaperEdition,
  type NewspaperArticle,
  type NewspaperBeat,
} from '../utils/newspaperEngine';
import {
  getSecondaryEditorialPhoto,
  selectEditorialPhotoForArticle,
  type EditorialPhotoMeta,
} from '../utils/newspaperImages';
import { exportNewspaperToPdf } from '../utils/newspaperPdf';

const BEAT_TABS: Array<{ id: NewspaperBeat; label: string }> = [
  { id: 'all', label: 'Front Page' },
  { id: 'real_estate', label: 'Real Estate' },
  { id: 'capital_loans', label: 'Loans & Treaties' },
  { id: 'transfers_treasury', label: 'Treasury & Transfers' },
];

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

function EditorialFigure({
  photo,
  figureNumber,
  className = '',
}: {
  photo: EditorialPhotoMeta;
  figureNumber: number;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <figure className={`space-y-1.5 ${className}`}>
      <div className="relative aspect-[4/3] w-full overflow-hidden border border-[#C7BFAE] dark:border-stone-700 bg-[#EBE6DF] dark:bg-stone-900">
        {imgFailed ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-4 text-center text-[#57534E] dark:text-stone-400">
            <Building2 size={24} className="mb-1.5 opacity-70" />
            <span className="font-editorial-display text-xs font-bold uppercase tracking-wider">
              {photo.credit}
            </span>
          </div>
        ) : (
          <img
            src={photo.src}
            alt={photo.alt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover sepia-[0.12] contrast-[1.03] dark:brightness-90"
          />
        )}
      </div>
      <figcaption className="font-editorial-serif italic text-[11px] leading-snug text-[#57534E] dark:text-stone-400">
        <span className="font-sans not-italic font-semibold uppercase tracking-wider text-[10px] text-[#1C1917] dark:text-stone-200 mr-1.5">
          Fig. {figureNumber}.
        </span>
        {photo.caption}{' '}
        <span className="text-[10px] not-italic uppercase tracking-wider text-[#78716C] dark:text-stone-500">
          ({photo.credit})
        </span>
      </figcaption>
    </figure>
  );
}

export function NewspaperView() {
  const room = useAppSelector((s) => s.room);
  const transactions = useAppSelector((s) => s.transactions.items);
  const loans = useAppSelector((s) => s.loans.items);
  const agreements = useAppSelector((s) => s.agreements.items);
  const notifications = useAppSelector((s) => s.notifications.items);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const activityLog = useAppSelector((s) => s.board.gameState?.activityLog || []);

  const [activeBeat, setActiveBeat] = useState<NewspaperBeat>('all');
  const [pdfFeedback, setPdfFeedback] = useState<
    'idle' | 'exporting' | 'exported' | 'error'
  >('idle');

  const edition = useMemo(
    () =>
      buildNewspaperEdition({
        roomCode: room.code || 'TABLE',
        settings: room.settings || {
          name: 'Table',
          currencySymbol: '$',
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
      room.code,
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
    activeBeat === 'all'
      ? edition.wireBriefs
      : visibleArticles.slice(5);

  const leadPhoto = useMemo(
    () => selectEditorialPhotoForArticle(leadStory, activeBeat),
    [leadStory, activeBeat]
  );
  const secondaryPhoto = useMemo(
    () => getSecondaryEditorialPhoto(leadPhoto.id, activeBeat),
    [leadPhoto.id, activeBeat]
  );

  const handleExportPdf = async () => {
    if (pdfFeedback === 'exporting') return;
    setPdfFeedback('exporting');
    try {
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

      {/* Classic Broadsheet Masthead */}
      <header className="px-4 sm:px-7 lg:px-9 pt-6 sm:pt-8 pb-4 text-center">
        <h2 className="font-editorial-display text-3xl sm:text-5xl lg:text-[3.4rem] font-extrabold tracking-tight leading-none text-[#1C1917] dark:text-[#F5F2EB] text-balance">
          The Mono Chronicle
        </h2>
        <p className="font-editorial-serif italic text-xs sm:text-sm text-[#57534E] dark:text-stone-400 mt-2.5">
          Real Estate · Capital Markets · Bilateral Treaties · Global Edition Dispatch
        </p>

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
        className="mx-4 sm:mx-7 lg:mx-9 border-b border-[#D6CEBE] dark:border-stone-800 pb-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4"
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

      {/* Interactive Section Filter Tabs */}
      <div className="px-4 sm:px-7 lg:px-9 py-3 border-b border-[#D6CEBE] dark:border-stone-800 flex items-center justify-between gap-3 overflow-x-auto">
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
          {visibleArticles.length} {visibleArticles.length === 1 ? 'dispatch' : 'dispatches'}
        </span>
      </div>

      {/* Main Broadsheet Asymmetric Grid (70% News Columns / 30% Market Margin Rail) */}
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
                    As players complete property trades, issue loans, or sign treaties, dispatches will appear here automatically.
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
                    <div className="flex flex-wrap items-center gap-x-2 text-xs font-semibold uppercase tracking-widest text-[#9A3412] dark:text-amber-400 mb-2">
                      <span>{leadStory.kicker}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#57534E] dark:text-stone-400">
                        {formatStoryTime(leadStory.createdAt)}
                      </span>
                    </div>

                    <h3 className="font-editorial-display text-2xl sm:text-3xl lg:text-[2.15rem] font-bold leading-[1.15] tracking-tight text-[#1C1917] dark:text-[#F5F2EB] text-balance">
                      {leadStory.headline}
                    </h3>

                    <p className="font-editorial-serif italic text-base sm:text-lg text-[#44403C] dark:text-stone-300 mt-2.5 leading-snug">
                      {leadStory.deck}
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

                    <EditorialFigure
                      photo={leadPhoto}
                      figureNumber={1}
                      className="mb-4 md:float-right md:w-[46%] md:ml-5 md:mb-3"
                    />

                    <p className="font-editorial-serif text-[15px] sm:text-base leading-[1.75] text-[#292524] dark:text-stone-200 max-w-prose first-letter:text-5xl first-letter:font-editorial-display first-letter:font-bold first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:leading-[0.82] first-letter:text-[#1C1917] dark:first-letter:text-[#F5F2EB]">
                      {leadStory.body}
                    </p>
                  </section>

                  {/* Tier 2: Secondary Feature Columns */}
                  {featureStories.length > 0 && (
                    <section aria-label="Featured business stories" className="pb-6 border-b border-[#D6CEBE] dark:border-stone-800">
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
                                <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-semibold uppercase tracking-widest text-[#14532D] dark:text-emerald-400 mb-1.5">
                                  <span>{story.kicker}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#57534E] dark:text-stone-400">
                                    {formatStoryTime(story.createdAt)}
                                  </span>
                                </div>

                                <h4 className="font-editorial-display text-lg sm:text-xl font-bold leading-snug text-[#1C1917] dark:text-[#F5F2EB] text-balance">
                                  {story.headline}
                                </h4>

                                <p className="font-editorial-serif text-sm leading-relaxed text-[#44403C] dark:text-stone-300 mt-2">
                                  {story.body}
                                </p>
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
                              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#9A3412] dark:text-amber-400">
                                {brief.kicker} · {formatStoryTime(brief.createdAt)}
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
                              {brief.body}
                            </p>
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

        {/* Right Margin Rail: Market Wealth Rankings & Top Cities (4 cols on lg+) */}
        <aside className="lg:col-span-4 lg:pl-7 space-y-7 pt-6 lg:pt-0 border-t lg:border-t-0 border-[#D6CEBE] dark:border-stone-800">
          {/* Market Wealth Leaderboard */}
          <section aria-label="Market wealth rankings">
            <div className="border-b-2 border-[#1C1917] dark:border-stone-300 pb-1.5 mb-3 flex items-baseline justify-between gap-2">
              <h3 className="font-editorial-display text-lg font-bold tracking-tight">
                Market Wealth Rankings
              </h3>
              <span className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
                Net Worth
              </span>
            </div>

            {edition.wealthRankings.length === 0 ? (
              <p className="text-sm font-editorial-serif italic text-[#57534E] dark:text-stone-400">
                No active players seated yet.
              </p>
            ) : (
              <div className="divide-y divide-[#D6CEBE] dark:divide-stone-800">
                {edition.wealthRankings.map((standing) => (
                  <div key={standing.playerId} className="py-2.5 first:pt-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0 flex items-baseline gap-2">
                        <span className="font-mono tabular-nums text-xs font-bold text-[#57534E] dark:text-stone-400 shrink-0">
                          {String(standing.rank).padStart(2, '0')}
                        </span>
                        <span className="font-editorial-display font-bold text-sm sm:text-[15px] text-[#1C1917] dark:text-[#F5F2EB] truncate">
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
                      <span>Cash {formatMoney(standing.cash, edition.currency)}</span>
                      <span aria-hidden="true">·</span>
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
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Top Cities & Active Holdings */}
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
                    <div key={asset.spaceIndex} className="py-2.5 first:pt-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-editorial-display font-bold text-sm text-[#1C1917] dark:text-[#F5F2EB] truncate">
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
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Secondary Desk Photo */}
          <EditorialFigure photo={secondaryPhoto} figureNumber={2} />

          {/* Exchange Desk Summary Note */}
          <section
            aria-label="Exchange desk summary"
            className="bg-[#F7F4EE] dark:bg-[#1C1A17] border border-[#D6CEBE] dark:border-stone-800 p-4 space-y-2"
          >
            <h4 className="text-xs font-semibold uppercase tracking-widest text-[#57534E] dark:text-stone-400">
              Exchange Desk Brief
            </h4>
            <p className="font-editorial-serif text-xs sm:text-sm leading-relaxed text-[#44403C] dark:text-stone-300">
              {pulse.activeLoansCount} active{' '}
              {pulse.activeLoansCount === 1 ? 'loan' : 'loans'} and{' '}
              {pulse.activeAgreementsCount} active{' '}
              {pulse.activeAgreementsCount === 1 ? 'agreement' : 'agreements'} are
              currently registered across the table. Exporting downloads a complete A4
              edition covering Front Page, Real Estate, Loans &amp; Treaties, and Treasury
              &amp; Transfers.
            </p>
          </section>
        </aside>
      </div>

      {/* Quiet Editorial Colophon Footer */}
      <footer className="px-4 sm:px-7 lg:px-9 py-3 border-t border-[#D6CEBE] dark:border-stone-800 bg-[#F7F4EE] dark:bg-[#1C1A17] flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E] dark:text-stone-400">
        <span>The Mono Chronicle · Classic Broadsheet Edition</span>
        <span className="font-mono tabular-nums">
          Room {edition.roomCode} · Edition #{edition.editionNumber}
        </span>
      </footer>
    </motion.article>
  );
}
