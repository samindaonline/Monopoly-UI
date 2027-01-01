import { Bell, Landmark, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import {
  dismissToast,
  markNotificationRead,
} from '../store/slices/notificationsSlice';
import { toggleNotificationSidebar } from '../store/slices/uiSlice';
import { formatMoney } from '../utils/format';

export function NotificationToastStack() {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const toasts = useAppSelector((s) => s.notifications.toasts);
  const currency = useAppSelector((s) => s.room.settings?.currencySymbol || '$');

  useEffect(() => {
    if (toasts.length === 0) return;
    const latest = toasts[0];
    const timer = setTimeout(() => {
      dispatch(dismissToast(latest.id));
    }, 4500);
    return () => clearTimeout(timer);
  }, [toasts, dispatch]);

  return (
    <div
      aria-live="polite"
      className="fixed top-14 md:top-16 right-3 left-3 sm:left-auto sm:right-6 sm:w-96 z-40 space-y-2 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isBankPayout = toast.category === 'bank_payout' || toast.highlight;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.55)] p-3.5 text-slate-900 dark:text-slate-100 flex items-start justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => {
                  dispatch(dismissToast(toast.id));
                  dispatch(markNotificationRead(toast.id));
                  dispatch(toggleNotificationSidebar(true));
                }}
                className="flex-1 text-left flex items-start gap-3 min-w-0"
              >
                <span
                  className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
                    isBankPayout
                      ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400'
                      : 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400'
                  }`}
                >
                  {isBankPayout ? <Landmark size={17} /> : <Bell size={17} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {toast.title}
                    </p>
                    {toast.amount ? (
                      <span
                        className={`font-num text-sm font-bold shrink-0 ${
                          isBankPayout
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatMoney(toast.amount, currency)}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2 leading-relaxed">
                    {toast.message}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => dispatch(dismissToast(toast.id))}
                className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg shrink-0 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                aria-label={t('errors.dismiss')}
              >
                <X size={15} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
