import { ArrowUpRight, Flag, HandCoins, Landmark, TrendingUp, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useAppSelector } from '../store';
import { selectEconomicStats } from '../store/selectors';
import { formatMoney } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';

export function EconomicStatsView() {
  const room = useAppSelector((s) => s.room);
  const transactions = useAppSelector((s) => s.transactions.items);
  const loans = useAppSelector((s) => s.loans.items);
  const agreements = useAppSelector((s) => s.agreements.items);
  const stats = useAppSelector(selectEconomicStats);

  const currency = room.settings?.currencySymbol || '$';
  const activeLoansCount = loans.filter((l) => l.status === 'active').length;
  const activeAgreementsCount = agreements.filter((a) => a.status === 'active').length;
  const maxPassGoCount = Math.max(1, ...stats.passGoByPlayer.map((item) => item.count));

  const playerSummary =
    stats.bankruptCount > 0
      ? `${stats.playerCount} players · ${stats.bankruptCount} bankrupt`
      : `${stats.playerCount} ${stats.playerCount === 1 ? 'player' : 'players'}`;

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
              <span>Total Cash in Flow</span>
            </div>
            <p className="font-num text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
              {formatMoney(stats.totalCashInFlow, currency)}
            </p>
            <p className="text-xs sm:text-sm text-emerald-50/90 mt-1.5">
              Combined cash across {playerSummary}
            </p>
          </div>

          <div className="rounded-xl bg-white/15 px-4 py-3 sm:text-right shrink-0">
            <p className="text-xs text-emerald-50">Bank Reserve</p>
            <p className="font-num text-xl font-bold mt-0.5">
              {room.settings?.unlimitedBank
                ? 'Unlimited'
                : formatMoney(room.bankBalance, currency)}
            </p>
          </div>
        </div>
      </motion.section>

      {/* Vibrant Metric Trio */}
      <section className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Bank Payouts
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
              Active Debt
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
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 sm:col-span-1 md:col-span-2 lg:col-span-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Volume
            </span>
            <span className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 inline-flex items-center justify-center shrink-0">
              <ArrowUpRight size={16} />
            </span>
          </div>
          <p className="font-num text-2xl sm:text-3xl font-bold text-blue-600 dark:text-blue-400 mt-3 truncate">
            {formatMoney(stats.totalVolume, currency)}
          </p>
        </motion.div>
      </section>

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
                Pass GO Collected
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total times each player passed GO
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 px-3 py-1.5 text-right">
            <span className="font-num font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
              {stats.totalPassGoCount} {stats.totalPassGoCount === 1 ? 'time' : 'times'}
            </span>
            <span className="text-slate-300 dark:text-slate-600 mx-1.5">·</span>
            <span className="font-num font-bold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400">
              {formatMoney(stats.totalPassGoAmount, currency)}
            </span>
          </div>
        </div>

        {stats.passGoByPlayer.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-400 dark:text-slate-500">
            No players in room yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {stats.passGoByPlayer.map((entry) => {
              const fillPercent =
                entry.count > 0 ? Math.max(8, Math.round((entry.count / maxPassGoCount) * 100)) : 0;
              const isYou = entry.playerId === room.currentPlayerId;

              return (
                <div
                  key={entry.playerId}
                  className="px-4 sm:px-5 py-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        name={entry.playerName}
                        color={entry.color}
                        photoUrl={entry.photoUrl}
                        size="sm"
                        isBanker={entry.isBanker}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {entry.playerName}
                          {isYou ? ' (You)' : ''}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          {entry.isBanker ? 'Banker' : 'Player'}
                          {entry.isBankrupt ? ' · Bankrupt' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <p className="font-num text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          {formatMoney(entry.totalAmount, currency)}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          Total collected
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
                </div>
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
            Players
          </span>
          <span className="font-num font-bold text-slate-900 dark:text-slate-100">
            {playerSummary}
          </span>
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Transactions</span>
          <span className="font-num font-bold text-slate-900 dark:text-slate-100">
            {transactions.length}
          </span>
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Active Loans · Agreements</span>
          <span className="font-num font-bold text-slate-900 dark:text-slate-100">
            {activeLoansCount} · {activeAgreementsCount}
          </span>
        </div>
      </motion.section>
    </div>
  );
}
