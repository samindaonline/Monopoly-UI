import {
  ArrowUpRight,
  BarChart3,
  Building2,
  ChevronRight,
  Flag,
  HandCoins,
  Home,
  Landmark,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getCurrentDeedRent,
  getDeedColorHex,
  getDeedHeaderText,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import { selectEconomicStats } from '../store/selectors';
import type { BoardSpaceConfig, Player, PropertyDeedData } from '../types/monopoly';
import { formatMoney } from '../utils/format';
import {
  formatGrowthRate,
  getGdpGrowthTrendLabel,
  getGdpRegimeLabel,
} from '../utils/gdpCalculator';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { PlayerAvatar } from './PlayerAvatar';

interface PlayerOwnedProperty {
  space: BoardSpaceConfig;
  deed: PropertyDeedData;
  activeRent: number;
}

export function EconomicStatsView() {
  const { t } = useTranslation();
  const room = useAppSelector((s) => s.room);
  const transactions = useAppSelector((s) => s.transactions.items);
  const loans = useAppSelector((s) => s.loans.items);
  const agreements = useAppSelector((s) => s.agreements.items);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const stats = useAppSelector(selectEconomicStats);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);

  const currency = room.settings?.currencySymbol || '$';
  const activeLoansCount = loans.filter((l) => l.status === 'active').length;
  const activeAgreementsCount = agreements.filter((a) => a.status === 'active').length;
  const maxPassGoCount = Math.max(1, ...stats.passGoByPlayer.map((item) => item.count));

  const playerSummary =
    stats.bankruptCount > 0
      ? t('economy.playersBankrupt', { count: stats.playerCount, bankrupt: stats.bankruptCount })
      : stats.playerCount === 1
        ? t('economy.playerCount', { count: stats.playerCount })
        : t('economy.playersCount', { count: stats.playerCount });

  // Build map of owned deeds per player
  const propertiesByPlayer = useMemo(() => {
    const rawList: Array<{ space: typeof MONOPOLY_GLOBAL_SPACES[number]; deed: PropertyDeedData }> = [];
    const groupCounts = new Map<string, number>();

    for (const space of MONOPOLY_GLOBAL_SPACES) {
      if (!space.defaultDeed) continue;
      const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
      if (!deed || deed.ownershipStatus === 'unowned' || !deed.ownerId) continue;
      rawList.push({ space, deed });
      if (deed.ownershipStatus === 'owned') {
        const key = `${deed.ownerId}:${deed.colorGroup}`;
        groupCounts.set(key, (groupCounts.get(key) || 0) + 1);
      }
    }

    const map = new Map<string, PlayerOwnedProperty[]>();
    for (const { space, deed } of rawList) {
      if (!deed.ownerId) continue;
      const ownedCount = groupCounts.get(`${deed.ownerId}:${deed.colorGroup}`) || 0;
      const ownsFullGroup =
        space.type === 'property' &&
        doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);
      const list = map.get(deed.ownerId) || [];
      list.push({
        space,
        deed,
        activeRent: getCurrentDeedRent(deed, ownedCount, ownsFullGroup),
      });
      map.set(deed.ownerId, list);
    }
    return map;
  }, [spaceOverrides]);

  const selectedPlayer: Player | null = useMemo(() => {
    if (!selectedPlayerId) return null;
    const found = room.players.find((p) => p.id === selectedPlayerId);
    if (found) return found;
    const passGoFallback = stats.passGoByPlayer.find((p) => p.playerId === selectedPlayerId);
    if (!passGoFallback) return null;
    return {
      id: passGoFallback.playerId,
      name: passGoFallback.playerName,
      color: passGoFallback.color,
      photoUrl: passGoFallback.photoUrl,
      isBanker: passGoFallback.isBanker,
      isBankrupt: passGoFallback.isBankrupt,
      joinedAt: 0,
    };
  }, [selectedPlayerId, room.players, stats.passGoByPlayer]);

  const selectedPlayerProperties = useMemo(() => {
    if (!selectedPlayer) return [];
    return propertiesByPlayer.get(selectedPlayer.id) || [];
  }, [selectedPlayer, propertiesByPlayer]);

  const formatDeedValue = (deed: PropertyDeedData, val: number) => {
    if (deed.configStatus === 'placeholder' && val === 0) return t('economy.placeholder');
    return formatMoney(val, currency);
  };

  return (
    <div className="space-y-5">
      {/* Vibrant Circulation Hero */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="bg-emerald-600 text-white rounded-2xl p-5 sm:p-7"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-100 text-xs font-semibold mb-1.5">
              <TrendingUp size={15} />
              <span>{t('economy.totalCashInFlow')}</span>
            </div>
            <p className="font-num text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
              {formatMoney(stats.totalCashInFlow, currency)}
            </p>
            <p className="text-xs sm:text-sm text-emerald-50/90 mt-1.5">
              {t('economy.combinedAcross', { summary: playerSummary })}
            </p>
          </div>

          <div className="rounded-xl bg-white/15 px-4 py-3 sm:text-right shrink-0">
            <p className="text-xs text-emerald-50">{t('economy.bankReserve')}</p>
            <p className="font-num text-xl font-bold mt-0.5">
              {room.settings?.unlimitedBank
                ? t('economy.unlimited')
                : formatMoney(room.bankBalance, currency)}
            </p>
          </div>
        </div>
      </motion.section>

      {/* Vibrant Metric Quartet */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('economy.bankPayouts')}
            </span>
            <span className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
              <Landmark size={16} />
            </span>
          </div>
          <p className="font-num text-2xl sm:text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-3 truncate">
            {formatMoney(stats.totalBankPayouts, currency)}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('economy.activeDebt')}
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 inline-flex items-center justify-center shrink-0">
              <HandCoins size={16} />
            </span>
          </div>
          <p className="font-num text-2xl sm:text-3xl font-bold text-amber-600 dark:text-amber-400 mt-3 truncate">
            {formatMoney(stats.activeDebt, currency)}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('economy.totalVolume')}
            </span>
            <span className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 inline-flex items-center justify-center shrink-0">
              <ArrowUpRight size={16} />
            </span>
          </div>
          <p className="font-num text-2xl sm:text-3xl font-bold text-blue-600 dark:text-blue-400 mt-3 truncate">
            {formatMoney(stats.totalVolume, currency)}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('economy.averageGdp')}
            </span>
            <span
              className={`w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 ${
                stats.gdpRegime === 'high'
                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400'
                  : stats.gdpRegime === 'low'
                    ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-400'
                    : 'bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400'
              }`}
            >
              <BarChart3 size={16} />
            </span>
          </div>
          <p
            className={`font-num text-2xl sm:text-3xl font-bold mt-3 truncate ${
              stats.gdpRegime === 'high'
                ? 'text-emerald-600 dark:text-emerald-400'
                : stats.gdpRegime === 'low'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-teal-600 dark:text-teal-400'
            }`}
          >
            {formatMoney(stats.averageGdp, currency)}
          </p>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1 truncate">
            {getGdpRegimeLabel(stats.gdpRegime)}
            {(stats.gdpGrowthRatePercent ?? stats.gdpBaselineGrowthPercent) !== null
              ? ` · ${t('economy.growthLabel', { rate: formatGrowthRate(stats.gdpGrowthRatePercent ?? stats.gdpBaselineGrowthPercent) })}`
              : ''}
          </p>
        </motion.div>
      </section>

      {/* Table-Wide GDP Growth & Velocity Breakdown (Whole-Table Aggregate Only) */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.125, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400 inline-flex items-center justify-center shrink-0">
              <TrendingUp size={16} />
            </span>
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                {t('economy.tableGdpTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('economy.tableGdpDesc')}
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-semibold ${
              stats.gdpGrowthTrend === 'accelerating'
                ? 'text-emerald-600 dark:text-emerald-400'
                : stats.gdpGrowthTrend === 'cooling'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {getGdpGrowthTrendLabel(stats.gdpGrowthTrend)}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('economy.roundGrowthRate')}
            </p>
            <p
              className={`font-num text-base sm:text-lg font-bold mt-1 ${
                stats.gdpGrowthRatePercent === null
                  ? 'text-slate-500 dark:text-slate-400'
                  : stats.gdpGrowthRatePercent >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatGrowthRate(stats.gdpGrowthRatePercent)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t('economy.vsPriorRound')}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('economy.growthVsBaseline')}
            </p>
            <p
              className={`font-num text-base sm:text-lg font-bold mt-1 ${
                stats.gdpBaselineGrowthPercent === null
                  ? 'text-slate-500 dark:text-slate-400'
                  : stats.gdpBaselineGrowthPercent >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatGrowthRate(stats.gdpBaselineGrowthPercent)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t('economy.baseAmount', { amount: formatMoney(stats.gdpBaseline, currency) })}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('economy.multiRoundAvg')}
            </p>
            <p className="font-num text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              {formatMoney(stats.gdpCumulativeAverage, currency)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t('economy.acrossRounds', {
                count: stats.gdpCompletedRounds,
                unit: stats.gdpCompletedRounds === 1 ? t('economy.roundSingle') : t('economy.roundPlural'),
              })}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('economy.peakTableGdp')}
            </p>
            <p className="font-num text-base sm:text-lg font-bold text-teal-600 dark:text-teal-400 mt-1">
              {formatMoney(stats.gdpPeakAverage, currency)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t('economy.highestRoundAvg')}
            </p>
          </div>
        </div>
      </motion.section>

      {/* Player Properties & Hotel Payments */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.13, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400 inline-flex items-center justify-center shrink-0">
              <Building2 size={16} />
            </span>
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                {t('economy.playerPropsHotels')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('economy.playerPropsDesc')}
              </p>
            </div>
          </div>
        </div>

        {room.players.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-400 dark:text-slate-500">
            {t('economy.noPlayersYet')}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {room.players.map((p) => {
              const owned = propertiesByPlayer.get(p.id) || [];
              const totalHouses = owned.reduce((sum, item) => sum + (item.deed.houses || 0), 0);
              const totalHotels = owned.reduce(
                (sum, item) => sum + (item.deed.hasHotel ? 1 : 0),
                0
              );
              const isYou = p.id === room.currentPlayerId;

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlayerId(p.id)}
                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      name={p.name}
                      color={p.color}
                      photoUrl={p.photoUrl}
                      size="sm"
                      isBanker={p.isBanker}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                        {isYou ? ` (${t('common.you')})` : ''}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {owned.length} {owned.length === 1 ? t('economy.propertySingle') : t('economy.propertyPlural')}
                        {totalHouses > 0 ? ` · ${t('economy.houseShortSuffix', { count: totalHouses })}` : ''}
                        {totalHotels > 0
                          ? ` · ${totalHotels === 1 ? t('economy.hotelSingleShort', { count: totalHotels }) : t('economy.hotelPluralShort', { count: totalHotels })}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {owned.length > 0 && (
                      <div className="hidden sm:flex items-center gap-1">
                        {owned.slice(0, 5).map(({ space, deed }) => (
                          <span
                            key={space.id}
                            style={{ backgroundColor: getDeedColorHex(deed) }}
                            className="w-3 h-4 rounded-[3px] border border-black/15"
                            title={deed.propertyName}
                          />
                        ))}
                        {owned.length > 5 && (
                          <span className="text-[11px] font-num font-bold text-slate-500 dark:text-slate-400 ml-0.5">
                            +{owned.length - 5}
                          </span>
                        )}
                      </div>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      {t('economy.detailsBtn')}
                      <ChevronRight size={15} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* Pass GO Collected by Each Player */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
              <Flag size={16} />
            </span>
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                {t('economy.passGoCollected')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('economy.passGoCollectedDesc')}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 px-3 py-1.5 text-right">
            <span className="font-num font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
              {stats.totalPassGoCount} {stats.totalPassGoCount === 1 ? t('economy.timeSingle') : t('economy.timePlural')}
            </span>
            <span className="text-slate-300 dark:text-slate-600 mx-1.5">·</span>
            <span className="font-num font-bold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400">
              {formatMoney(stats.totalPassGoAmount, currency)}
            </span>
          </div>
        </div>

        {stats.passGoByPlayer.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-400 dark:text-slate-500">
            {t('economy.noPlayersYet')}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {stats.passGoByPlayer.map((entry) => {
              const fillPercent =
                entry.count > 0 ? Math.max(8, Math.round((entry.count / maxPassGoCount) * 100)) : 0;
              const isYou = entry.playerId === room.currentPlayerId;

              return (
                <button
                  key={entry.playerId}
                  type="button"
                  onClick={() => setSelectedPlayerId(entry.playerId)}
                  className="w-full px-4 sm:px-5 py-3.5 flex flex-col gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3 w-full">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        name={entry.playerName}
                        color={entry.color}
                        photoUrl={entry.photoUrl}
                        size="sm"
                        isBanker={entry.isBanker}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate hover:text-emerald-600 dark:hover:text-emerald-400">
                          {entry.playerName}
                          {isYou ? ` (${t('common.you')})` : ''}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          {entry.isBanker ? t('common.banker') : t('common.player')}
                          {entry.isBankrupt ? ` · ${t('common.bankrupt')}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <p className="font-num text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          {formatMoney(entry.totalAmount, currency)}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          {t('economy.totalCollected')}
                        </p>
                      </div>

                      <span
                        className={`min-w-[54px] px-2.5 py-1.5 rounded-lg font-num font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1 ${
                          entry.count > 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700'
                        }`}
                      >
                        <Flag size={12} />
                        {entry.count}
                      </span>
                    </div>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${fillPercent}%` }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full bg-emerald-500"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* Minimal Aggregate Snapshot */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 text-sm"
      >
        <div className="px-5 py-3.5 flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
            <Users size={16} className="text-teal-600 dark:text-teal-400" />
            {t('common.players')}
          </span>
          <span className="font-num font-bold text-slate-900 dark:text-slate-100">
            {playerSummary}
          </span>
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">{t('economy.transactionsLabel')}</span>
          <span className="font-num font-bold text-slate-900 dark:text-slate-100">
            {transactions.length}
          </span>
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">{t('economy.completedRounds')}</span>
          <span className="font-num font-bold text-slate-900 dark:text-slate-100">
            {stats.gdpCompletedRounds}
          </span>
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">{t('economy.activeLoansAgreements')}</span>
          <span className="font-num font-bold text-slate-900 dark:text-slate-100">
            {activeLoansCount} · {activeAgreementsCount}
          </span>
        </div>
      </motion.section>

      {/* Player Owned Properties & Payments Modal */}
      <AnimatePresence>
        {selectedPlayer && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedPlayer.name} Properties and Payments`}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setSelectedPlayerId(null)}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerAvatar
                    name={selectedPlayer.name}
                    color={selectedPlayer.color}
                    photoUrl={selectedPlayer.photoUrl}
                    size="md"
                    isBanker={selectedPlayer.isBanker}
                  />
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100 truncate">
                      {selectedPlayer.name}
                      {selectedPlayer.id === room.currentPlayerId ? ` (${t('common.you')})` : ''}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedPlayerProperties.length}{' '}
                      {selectedPlayerProperties.length === 1
                        ? t('economy.ownedPropertySingle')
                        : t('economy.ownedPropertyPlural')}
                      {selectedPlayer.isBanker ? ` · ${t('common.banker')}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlayerId(null)}
                  className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center shrink-0"
                  aria-label={t('economy.closePlayerProps')}
                >
                  <X size={19} />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-5 overflow-y-auto space-y-4">
                {/* Owned Properties & Houses/Hotels */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                      <Home size={15} className="text-emerald-600 dark:text-emerald-400" />
                      {room.boardEnabled
                        ? t('economy.ownedPropsHousesHotels')
                        : t('economy.ownedTitleDeeds')}
                    </h4>
                  </div>

                  {selectedPlayerProperties.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      {t('economy.noOwnedPropsHint', { name: selectedPlayer.name })}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedPlayerProperties.map(({ space, deed, activeRent }) => {
                        const groupMeta = COLOR_GROUP_META[deed.colorGroup];
                        const isAirport = deed.colorGroup === 'railroad';
                        const isUtility = deed.colorGroup === 'utility';
                        const ownedSameGroup = selectedPlayerProperties.filter(
                          (item) =>
                            item.deed.colorGroup === deed.colorGroup &&
                            item.deed.ownershipStatus === 'owned'
                        ).length;
                        const ownsFullGroup =
                          space.type === 'property' &&
                          doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);

                        const tiers = isAirport
                          ? [
                              { label: t('economy.airportCount', { count: 1 }), val: deed.baseRent, active: deed.ownershipStatus === 'owned' && ownedSameGroup === 1 },
                              { label: t('economy.airportsCount', { count: 2 }), val: deed.rent1House, active: deed.ownershipStatus === 'owned' && ownedSameGroup === 2 },
                              { label: t('economy.airportsCount', { count: 3 }), val: deed.rent2Houses, active: deed.ownershipStatus === 'owned' && ownedSameGroup === 3 },
                              { label: t('economy.airportsCount', { count: 4 }), val: deed.rent3Houses, active: deed.ownershipStatus === 'owned' && ownedSameGroup >= 4 },
                            ]
                          : [
                              {
                                label: ownsFullGroup ? t('economy.baseDoubleLabel') : t('economy.baseLabel'),
                                val: ownsFullGroup ? deed.baseRent * 2 : deed.baseRent,
                                active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 0,
                              },
                              { label: t('economy.houseCount', { count: 1 }), val: deed.rent1House, active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 1 },
                              { label: t('economy.housesCount', { count: 2 }), val: deed.rent2Houses, active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 2 },
                              { label: t('economy.housesCount', { count: 3 }), val: deed.rent3Houses, active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 3 },
                              { label: t('economy.housesCount', { count: 4 }), val: deed.rent4Houses, active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 4 },
                              { label: t('economy.hotelLabel'), val: deed.rentHotel, active: deed.ownershipStatus === 'owned' && deed.hasHotel },
                            ];

                        return (
                          <div
                            key={space.id}
                            className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/50 dark:bg-slate-950/40"
                          >
                            {/* Property Banner */}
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
                                  : isAirport || isUtility
                                    ? t('economy.ownedCount', { count: ownedSameGroup })
                                    : deed.hasHotel
                                      ? t('economy.hotelSingleShort', { count: 1 })
                                      : deed.houses > 0
                                        ? deed.houses === 1
                                          ? t('economy.houseCount', { count: deed.houses })
                                          : t('economy.housesCount', { count: deed.houses })
                                        : t('economy.unimproved')}
                              </span>
                            </div>

                            {/* Rent & Build Costs Breakdown */}
                            <div className="p-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="text-slate-500 dark:text-slate-400">
                                  {t('economy.activeRentPayment')}{' '}
                                  <span className="font-num font-bold text-emerald-600 dark:text-emerald-400">
                                    {deed.ownershipStatus === 'mortgaged'
                                      ? `${formatMoney(0, currency)} (${t('common.mortgaged')})`
                                      : isUtility
                                        ? t('economy.diceRollMult', { mult: ownedSameGroup >= 2 ? 100 : 40 })
                                        : formatDeedValue(deed, activeRent)}
                                  </span>
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {t('economy.purchaseLabel')}{' '}
                                  <span className="font-num font-semibold text-slate-900 dark:text-slate-100">
                                    {formatDeedValue(deed, deed.purchasePrice)}
                                  </span>
                                </span>
                              </div>

                              {/* Rent Tiers */}
                              {isUtility ? (
                                <div className="grid grid-cols-2 gap-1.5">
                                  <div
                                    className={`rounded-lg border px-2.5 py-2 text-center ${
                                      deed.ownershipStatus === 'owned' && ownedSameGroup === 1
                                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                        : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <p className="text-[10px] font-semibold opacity-80">{t('economy.utility1Owned')}</p>
                                    <p className="font-num text-xs font-bold mt-0.5">{t('economy.diceRollMult', { mult: 40 })}</p>
                                  </div>
                                  <div
                                    className={`rounded-lg border px-2.5 py-2 text-center ${
                                      deed.ownershipStatus === 'owned' && ownedSameGroup >= 2
                                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                        : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <p className="text-[10px] font-semibold opacity-80">{t('economy.utilityBothOwned')}</p>
                                    <p className="font-num text-xs font-bold mt-0.5">{t('economy.diceRollMult', { mult: 100 })}</p>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  className={`grid gap-1.5 ${
                                    isAirport ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3 sm:grid-cols-6'
                                  }`}
                                >
                                  {tiers.map((tier) => (
                                    <div
                                      key={tier.label}
                                      className={`rounded-lg border px-2 py-1.5 text-center ${
                                        tier.active
                                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                          : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <p className="text-[10px] font-semibold opacity-80 truncate">
                                        {tier.label}
                                      </p>
                                      <p className="font-num text-xs font-bold truncate mt-0.5">
                                        {formatDeedValue(deed, tier.val)}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Build / Mortgage Costs Row */}
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                                {room.boardEnabled && !isAirport && !isUtility && (
                                  <>
                                    <span>
                                      {t('economy.houseCostLabel')}{' '}
                                      <strong className="font-num text-slate-800 dark:text-slate-200">
                                        {formatDeedValue(deed, deed.houseCost)}
                                      </strong>
                                    </span>
                                    <span>
                                      {t('economy.hotelCostLabel')}{' '}
                                      <strong className="font-num text-slate-800 dark:text-slate-200">
                                        {formatDeedValue(deed, deed.hotelCost)}
                                      </strong>
                                    </span>
                                  </>
                                )}
                                <span>
                                  {t('economy.mortgageLabel')}{' '}
                                  <strong className="font-num text-slate-800 dark:text-slate-200">
                                    {formatDeedValue(deed, deed.mortgageValue)}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
