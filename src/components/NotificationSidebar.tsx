import { Bell, CheckCheck, Landmark, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import {
  dismissToast,
  markAllNotificationsRead,
  markNotificationRead,
} from '../store/slices/notificationsSlice';
import { toggleNotificationSidebar } from '../store/slices/uiSlice';
import { formatMoney, formatTimeShort } from '../utils/format';

export function NotificationSidebar() {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const roomCode = useAppSelector((s) => s.room.code);
  const currency = useAppSelector((s) => s.room.settings?.currencySymbol || '$');
  const { items, readIds } = useAppSelector((s) => s.notifications);
  const open = useAppSelector((s) => s.ui.notificationSidebarOpen);

  useEffect(() => {
    if (roomCode) {
      roomService.saveReadIds(roomCode, readIds);
    }
  }, [roomCode, readIds]);

  const unreadCount = items.filter((n) => !readIds.includes(n.id)).length;

  useEffect(() => {
    if (open && unreadCount > 0) {
      dispatch(markAllNotificationsRead());
    }
  }, [open, unreadCount, dispatch]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-slate-900/35 dark:bg-black/60 backdrop-blur-xs"
            onClick={() => dispatch(toggleNotificationSidebar(false))}
            aria-hidden="true"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            aria-label={t('notifications.title')}
            className="relative z-10 w-full sm:w-96 max-w-full h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col"
          >
            <div className="h-14 px-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <Bell size={18} className="text-emerald-600 dark:text-emerald-400" />
                <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  {t('notifications.title')}
                </h2>
                {unreadCount > 0 && (
                  <span className="font-num text-xs font-bold text-rose-600 dark:text-rose-400">
                    {t('notifications.unreadCount', { count: unreadCount })}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => dispatch(markAllNotificationsRead())}
                    className="min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <CheckCheck size={15} />
                    {t('notifications.markAllRead')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dispatch(toggleNotificationSidebar(false))}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label={t('common.close')}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 pb-safe">
              {items.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Bell size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {t('notifications.emptyTitle')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('notifications.emptyBody')}
                  </p>
                </div>
              ) : (
                items.map((ntf) => {
                  const isUnread = !readIds.includes(ntf.id);
                  const isBankPayout = ntf.category === 'bank_payout' || ntf.highlight;

                  return (
                    <button
                      key={ntf.id}
                      type="button"
                      onClick={() => dispatch(markNotificationRead(ntf.id))}
                      className={`w-full text-left p-4 transition-colors block ${
                        isUnread
                          ? 'bg-slate-50/90 dark:bg-slate-800/70 hover:bg-slate-100/70 dark:hover:bg-slate-800'
                          : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 mt-0.5 ${
                              isBankPayout
                                ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400'
                                : 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {isBankPayout ? <Landmark size={14} /> : <Bell size={14} />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {ntf.title}
                              </p>
                              {isUnread && (
                                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                                  {t('newspaper.newBadge')}
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                              {ntf.message}
                            </p>
                            <p className="font-num text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                              {formatTimeShort(ntf.createdAt)}
                            </p>
                          </div>
                        </div>

                        {ntf.amount ? (
                          <span
                            className={`font-num text-base font-bold shrink-0 ${
                              isBankPayout
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {formatMoney(ntf.amount, currency)}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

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
