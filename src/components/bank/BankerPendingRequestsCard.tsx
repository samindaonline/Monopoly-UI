import { Landmark, ReceiptText, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo } from 'react';
import { useTranslation } from '../../i18n';
import type { RentRequest } from '../../types/monopoly';
import { formatMoney } from '../../utils/format';

interface BankerPendingRequestsCardProps {
  requests: RentRequest[];
  currency: string;
  decliningReqId: string | null;
  onDecline: (requestId: string) => void;
}

export const BankerPendingRequestsCard = memo(function BankerPendingRequestsCard({
  requests,
  currency,
  decliningReqId,
  onDecline,
}: BankerPendingRequestsCardProps) {
  const { t } = useTranslation();

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
            <ReceiptText size={16} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 truncate">
              {t('bank.allPendingRequestsTitle')}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t('bank.allPendingRequestsDesc')}
            </p>
          </div>
        </div>
        <span className="font-num text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
          {requests.length}
        </span>
      </div>

      <div className="p-4 sm:p-5">
        {requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-4 py-6 text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t('bank.noPendingAtTable')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t('bank.noPendingAtTableDesc')}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <AnimatePresence initial={false}>
              {requests.map((req) => {
                const isBankReq = req.requestType === 'bank_payment' || req.fromId === 'BANK';
                const titleText = isBankReq ? req.reason || req.propertyName : req.propertyName;
                return (
                  <motion.div
                    key={req.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isBankReq
                        ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isBankReq ? (
                        <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                          <Landmark size={15} />
                        </span>
                      ) : (
                        <span
                          className="w-3 h-8 rounded-md shrink-0 border border-black/10"
                          style={{ backgroundColor: req.colorHex || '#64748B' }}
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {titleText}
                          </p>
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                              isBankReq
                                ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                                : 'bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200'
                            }`}
                          >
                            {isBankReq ? t('bank.bankRequestBadge') : t('bank.rentBadge')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {req.fromName}
                          </span>
                          {' → '}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {req.toName}
                          </span>
                          {req.basisLabel ? ` · ${req.basisLabel}` : ''}
                          {req.note ? ` · ${req.note}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                      <span className="font-num font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatMoney(req.amount, currency)}
                      </span>
                      <button
                        type="button"
                        disabled={decliningReqId === req.id}
                        onClick={() => onDecline(req.id)}
                        className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-50 text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <X size={14} />
                        {decliningReqId === req.id ? t('bank.declining') : t('common.decline')}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </section>
  );
});
