import { Check, Loader2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from '../i18n';

export type ConfirmTone = 'emerald' | 'amber' | 'rose' | 'blue';

export interface ConfirmAmountSummary {
  label: string;
  amount: string;
  direction?: 'receive' | 'pay' | 'neutral';
  detail?: string;
}

interface PropertyActionConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  propertyName?: string;
  propertyColorHex?: string;
  icon?: ReactNode;
  tone?: ConfirmTone;
  description?: ReactNode;
  amountSummary?: ConfirmAmountSummary;
  children?: ReactNode;
  confirmLabel?: string;
  busyLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  confirmDisabled?: boolean;
  hideFooter?: boolean;
}

const TONE_ICON_STYLES: Record<ConfirmTone, string> = {
  emerald:
    'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/70',
  amber:
    'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/70',
  rose:
    'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/70',
  blue:
    'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-800/70',
};

const TONE_CONFIRM_STYLES: Record<ConfirmTone, string> = {
  emerald:
    'bg-emerald-600 hover:bg-emerald-700 text-white focus-visible:ring-emerald-500/40',
  amber:
    'bg-amber-600 hover:bg-amber-700 text-white focus-visible:ring-amber-500/40',
  rose:
    'bg-rose-600 hover:bg-rose-700 text-white focus-visible:ring-rose-500/40',
  blue:
    'bg-blue-600 hover:bg-blue-700 text-white focus-visible:ring-blue-500/40',
};

const AMOUNT_BOX_STYLES: Record<'receive' | 'pay' | 'neutral', string> = {
  receive:
    'bg-emerald-50/90 border-emerald-200/90 dark:bg-emerald-950/40 dark:border-emerald-900/70',
  pay: 'bg-rose-50/80 border-rose-200/90 dark:bg-rose-950/35 dark:border-rose-900/70',
  neutral:
    'bg-slate-50 border-slate-200 dark:bg-slate-950/60 dark:border-slate-800',
};

const AMOUNT_TEXT_STYLES: Record<'receive' | 'pay' | 'neutral', string> = {
  receive: 'text-emerald-700 dark:text-emerald-300',
  pay: 'text-rose-700 dark:text-rose-300',
  neutral: 'text-slate-900 dark:text-slate-100',
};

export function PropertyActionConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  propertyName,
  propertyColorHex,
  icon,
  tone = 'emerald',
  description,
  amountSummary,
  children,
  confirmLabel,
  busyLabel,
  cancelLabel,
  busy = false,
  confirmDisabled = false,
  hideFooter = false,
}: PropertyActionConfirmModalProps) {
  const { t, lang: language } = useTranslation();
  const resolvedConfirmLabel = confirmLabel ?? t('common.confirm');
  const resolvedBusyLabel = busyLabel ?? t('bank.processing');
  const resolvedCancelLabel = cancelLabel ?? t('common.cancel');
  const isSinhalaModal =
    language === 'si' ||
    /[\u0D80-\u0DFF]/.test(title || '') ||
    /[\u0D80-\u0DFF]/.test(propertyName || '');
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!busy) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, busy, onClose]);

  const direction = amountSummary?.direction ?? 'neutral';

  return (
    <AnimatePresence>
      {open && (
        <div
          className={`fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 ${
            isSinhalaModal ? 'board-sinhala-font' : ''
          } si-compact-modal`}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-[2px]"
            onClick={() => {
              if (!busy) onClose();
            }}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]"
          >
            {/* Header */}
            <div className="px-4 sm:px-5 pt-3 sm:pt-4 pb-2.5 sm:pb-3.5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-2.5 sm:gap-3 shrink-0">
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                {icon && (
                  <span
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 ${TONE_ICON_STYLES[tone]}`}
                  >
                    {icon}
                  </span>
                )}
                <div className="min-w-0 pt-0.5">
                  <h3 className="si-modal-title font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-snug">
                    {title}
                  </h3>
                  {propertyName && (
                    <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
                      {propertyColorHex && (
                        <span
                          className="w-2.5 h-2.5 rounded-full ring-1 ring-black/15 shrink-0"
                          style={{ backgroundColor: propertyColorHex }}
                        />
                      )}
                      <span className="truncate">{propertyName}</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                aria-label={t('common.close')}
                className="min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] -mr-2 -mt-1 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="px-4 sm:px-5 py-3 sm:py-4 overflow-y-auto space-y-2.5 sm:space-y-3.5 text-sm">
              {amountSummary && (
                <div
                  className={`rounded-xl border px-3 sm:px-3.5 py-2.5 sm:py-3 flex items-start justify-between gap-3 ${AMOUNT_BOX_STYLES[direction]}`}
                >
                  <div className="min-w-0">
                    <p className="si-modal-stat-label text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {amountSummary.label}
                    </p>
                    {amountSummary.detail && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                        {amountSummary.detail}
                      </p>
                    )}
                  </div>
                  <span
                    className={`font-num tabular-nums text-base sm:text-lg font-extrabold shrink-0 ${AMOUNT_TEXT_STYLES[direction]}`}
                  >
                    {amountSummary.amount}
                  </span>
                </div>
              )}

              {description && (
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {description}
                </p>
              )}

              {children}
            </div>

            {/* Footer */}
            {!hideFooter && (
              <div className="px-4 sm:px-5 py-2.5 sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 grid grid-cols-2 gap-2 sm:gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="si-modal-btn min-h-[42px] sm:min-h-[44px] px-3 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  {resolvedCancelLabel}
                </button>
                <button
                  type="button"
                  disabled={busy || confirmDisabled}
                  onClick={onConfirm}
                  className={`si-modal-btn min-h-[42px] sm:min-h-[44px] px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 ${TONE_CONFIRM_STYLES[tone]}`}
                >
                  {busy ? (
                    <>
                      <Loader2 size={14} className="animate-spin shrink-0" />
                      <span className="truncate">{resolvedBusyLabel}</span>
                    </>
                  ) : (
                    <>
                      <Check size={14} className="shrink-0" />
                      <span className="truncate">{resolvedConfirmLabel}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
