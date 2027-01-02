import { AlertCircle, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import { setActionBannerError } from '../store/slices/uiSlice';

interface ActionErrorToastProps {
  message?: string | null;
  onDismiss?: () => void;
}

const AUTO_DISMISS_MS = 6500;

function deriveErrorHeadingKey(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('permission') || lower.includes('authorized') || lower.includes('only the banker')) {
    return 'errors.permissionNeeded';
  }
  if (
    lower.includes('insufficient') ||
    lower.includes('not enough') ||
    lower.includes('exceeds') ||
    lower.includes('balance') ||
    lower.includes('reserved for your leading bid')
  ) {
    return 'errors.balanceCheck';
  }
  if (lower.includes('auction') || lower.includes('bid')) {
    return 'errors.auctionNotice';
  }
  if (lower.includes('turn') || lower.includes('dice') || lower.includes('jail')) {
    return 'errors.gameRule';
  }
  if (lower.includes('network') || lower.includes('offline') || lower.includes('sync')) {
    return 'errors.connectionIssue';
  }
  return 'errors.actionFailed';
}

export function ActionErrorToast({ message: propMessage, onDismiss }: ActionErrorToastProps) {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const storeMessage = useAppSelector((s) => s.ui.actionBannerError);
  const message = propMessage !== undefined ? propMessage : storeMessage;
  const [paused, setPaused] = useState(false);

  const handleDismiss = () => {
    if (onDismiss) {
      onDismiss();
    } else {
      dispatch(setActionBannerError(null));
    }
  };

  useEffect(() => {
    setPaused(false);
  }, [message]);

  useEffect(() => {
    if (!message || paused) return;
    const timer = window.setTimeout(() => {
      if (onDismiss) {
        onDismiss();
      } else {
        dispatch(setActionBannerError(null));
      }
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [message, paused, onDismiss, dispatch]);

  const heading = message ? t(deriveErrorHeadingKey(message)) : '';

  return (
    <div
      aria-live="assertive"
      className="fixed bottom-[72px] md:bottom-6 left-3 right-3 sm:left-auto sm:right-6 sm:w-[390px] z-[120] pointer-events-none"
    >
      <AnimatePresence mode="wait">
        {message && (
          <motion.div
            key={message}
            role="alert"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
            className="pointer-events-auto relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/90 dark:border-rose-900/70 shadow-[0_16px_38px_-12px_rgba(15,23,42,0.22)] dark:shadow-[0_16px_38px_-12px_rgba(0,0,0,0.65)] p-3.5 sm:p-4 flex items-start gap-3"
          >
            <span
              className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center shrink-0 mt-0.5"
              aria-hidden="true"
            >
              <AlertCircle size={18} />
            </span>

            <div className="min-w-0 flex-1 pt-0.5">
              <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">
                {heading}
              </p>
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed break-words">
                {message}
              </p>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              className="min-w-[36px] min-h-[36px] -mr-1 -mt-1 rounded-xl inline-flex items-center justify-center text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 transition-colors"
              aria-label={t('errors.dismiss')}
            >
              <X size={16} />
            </button>

            {!paused && (
              <motion.span
                key={`bar-${message}`}
                aria-hidden="true"
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: AUTO_DISMISS_MS / 1000, ease: 'linear' }}
                className="origin-left absolute bottom-0 left-0 right-0 h-[2px] bg-rose-500/75 dark:bg-rose-400/70"
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
