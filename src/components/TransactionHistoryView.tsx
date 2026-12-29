import { ArrowRight, History, Landmark } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { useAppSelector } from '../store';
import type { TransactionType } from '../types/monopoly';
import { formatMoney, formatTimeShort } from '../utils/format';
import { ModernSelect } from './ModernSelect';

const TYPE_LABELS: Record<TransactionType, string> = {
  bank_pay: 'Bank Payout',
  pass_go: 'Pass GO',
  bank_collect: 'Bank Fee',
  peer_transfer: 'Transfer',
  loan_disburse: 'Loan Issued',
  loan_repay: 'Loan Repaid',
  agreement_settle: 'Agreement',
  bank_adjust: 'Adjustment',
};

const TYPE_COLORS: Record<TransactionType, string> = {
  bank_pay: 'text-emerald-600 dark:text-emerald-400',
  pass_go: 'text-emerald-600 dark:text-emerald-400',
  bank_collect: 'text-rose-600 dark:text-rose-400',
  peer_transfer: 'text-blue-600 dark:text-blue-400',
  loan_disburse: 'text-amber-600 dark:text-amber-400',
  loan_repay: 'text-amber-600 dark:text-amber-400',
  agreement_settle: 'text-violet-600 dark:text-violet-400',
  bank_adjust: 'text-slate-600 dark:text-slate-400',
};

export function TransactionHistoryView() {
  const room = useAppSelector((s) => s.room);
  const items = useAppSelector((s) => s.transactions.items);
  const currency = room.settings?.currencySymbol || '$';
  const [playerFilterId, setPlayerFilterId] = useState<string>('all');

  const filteredItems = useMemo(() => {
    if (playerFilterId === 'all') return items;
    return items.filter(
      (tx) => tx.fromId === playerFilterId || tx.toId === playerFilterId
    );
  }, [items, playerFilterId]);

  if (items.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
        <History size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
        <p className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
          No transactions yet
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Player Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 font-num tabular-nums">
          Showing {filteredItems.length} of {items.length}{' '}
          {items.length === 1 ? 'transaction' : 'transactions'}
        </p>
        <div className="sm:w-56">
          <ModernSelect
            size="sm"
            align="right"
            sheetTitle="Filter by Player"
            searchPlaceholder="Search players..."
            value={playerFilterId}
            onChange={(val) => setPlayerFilterId(val)}
            options={[
              { value: 'all', label: 'All Players' },
              {
                value: 'BANK',
                label: 'Bank',
                icon: (
                  <span className="w-6 h-6 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                    <Landmark size={13} />
                  </span>
                ),
              },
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

      {filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <History size={26} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
            No transactions for this player
          </p>
          <button
            type="button"
            onClick={() => setPlayerFilterId('all')}
            className="min-h-[40px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            Show All Players
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          {/* Desktop Table (fixed layout, zero horizontal scroll) */}
          <div className="hidden lg:block">
            <table className="w-full table-fixed text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-400 dark:text-slate-500">
                  <th className="py-3 px-4 w-[84px]">Time</th>
                  <th className="py-3 px-4 w-[124px]">Type</th>
                  <th className="py-3 px-4 w-[18%]">From</th>
                  <th className="py-3 px-4 w-[18%]">To</th>
                  <th className="py-3 px-4">Note</th>
                  <th className="py-3 px-4 w-[120px] text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredItems.map((tx, idx) => (
                  <motion.tr
                    key={tx.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.2) }}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-3 px-4 font-num text-xs text-slate-400 dark:text-slate-500 truncate">
                      {formatTimeShort(tx.createdAt)}
                    </td>
                    <td className={`py-3 px-4 text-xs font-semibold truncate ${TYPE_COLORS[tx.type]}`}>
                      {TYPE_LABELS[tx.type]}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {tx.fromName}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {tx.toName}
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 truncate">
                      {tx.note || '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-num font-bold text-base truncate ${TYPE_COLORS[tx.type]}`}
                    >
                      {formatMoney(tx.amount, currency)}
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Stacked List */}
          <div className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredItems.map((tx, idx) => (
              <motion.div
                key={tx.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.2) }}
                className="p-4 space-y-1"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                      <span className="truncate">{tx.fromName}</span>
                      <ArrowRight size={13} className="text-slate-400 dark:text-slate-500 shrink-0" />
                      <span className="truncate">{tx.toName}</span>
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      <span className={`font-semibold ${TYPE_COLORS[tx.type]}`}>
                        {TYPE_LABELS[tx.type]}
                      </span>
                      {' · '}
                      <span className="font-num">{formatTimeShort(tx.createdAt)}</span>
                    </p>
                  </div>
                  <span className={`font-num text-lg font-bold shrink-0 ${TYPE_COLORS[tx.type]}`}>
                    {formatMoney(tx.amount, currency)}
                  </span>
                </div>
                {tx.note && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 break-words">{tx.note}</p>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
