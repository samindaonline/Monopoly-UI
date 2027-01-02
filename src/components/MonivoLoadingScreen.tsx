import { useTranslation } from '../i18n';
import { MONIVO_OWL_SRC } from './MonivoBrand';

interface MonivoLoadingScreenProps {
  statusText?: string;
  variant?: 'fullscreen' | 'contained';
  className?: string;
}

export function MonivoLoadingScreen({
  statusText,
  variant = 'fullscreen',
  className = '',
}: MonivoLoadingScreenProps) {
  const { t } = useTranslation();
  const resolvedStatus = statusText ?? t('loading.connecting');
  const containerClasses =
    variant === 'fullscreen'
      ? 'fixed inset-0 z-50 min-h-[100dvh] w-full bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between overflow-hidden'
      : 'min-h-[calc(100dvh-10.5rem)] md:min-h-[calc(100dvh-7.5rem)] w-full text-slate-900 dark:text-slate-100 flex flex-col justify-between overflow-hidden';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={resolvedStatus}
      className={`${containerClasses} ${className}`}
    >
      {/* Top spacer to keep center stack optically balanced above the footer */}
      <div className="h-6 sm:h-8 shrink-0" aria-hidden="true" />

      {/* Center Content: Owl Logo + 2D Rolling Dice Animation + Status */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-4 text-center max-w-full">
        {/* Owl Brand Emblem */}
        <div className="relative flex items-center justify-center mb-3 sm:mb-4">
          <div
            aria-hidden="true"
            className="absolute -inset-3 rounded-full bg-[radial-gradient(circle,rgba(0,158,96,0.12)_0%,transparent_70%)] dark:bg-[radial-gradient(circle,rgba(255,255,255,0.11)_0%,rgba(0,158,96,0.12)_45%,transparent_72%)] pointer-events-none"
          />
          <img
            src={MONIVO_OWL_SRC}
            alt="Monivo"
            className="relative w-20 h-20 sm:w-24 sm:h-24 object-contain select-none pointer-events-none drop-shadow-[0_4px_12px_rgba(15,23,42,0.08)] dark:drop-shadow-[0_6px_18px_rgba(0,158,96,0.22)]"
            decoding="async"
          />
        </div>

        {/* Crisp Playful 2D Rolling Dice Animation (pure CSS keyframes + inline SVG) */}
        <div className="mb-4 flex items-center justify-center" aria-hidden="true">
          <svg
            viewBox="0 0 132 82"
            className="w-28 h-[70px] sm:w-32 sm:h-[80px] overflow-visible"
            fill="none"
          >
            {/* Pulsing contact shadows */}
            <ellipse
              cx="40"
              cy="69"
              rx="18"
              ry="3.6"
              fill="#009E60"
              className="monivo-die-shadow-a"
            />
            <ellipse
              cx="92"
              cy="69"
              rx="18"
              ry="3.6"
              className="fill-slate-900/20 dark:fill-black/55 monivo-die-shadow-b"
            />

            {/* Die 1 — Green-trimmed pip face showing 5 */}
            <g className="monivo-die-a">
              <rect
                x="20"
                y="24"
                width="40"
                height="40"
                rx="9"
                className="fill-white dark:fill-slate-900 stroke-[#009E60]"
                strokeWidth="2.8"
              />
              <circle cx="31" cy="35" r="3.4" className="fill-slate-900 dark:fill-slate-100" />
              <circle cx="49" cy="35" r="3.4" className="fill-slate-900 dark:fill-slate-100" />
              <circle cx="40" cy="44" r="3.4" fill="#009E60" />
              <circle cx="31" cy="53" r="3.4" className="fill-slate-900 dark:fill-slate-100" />
              <circle cx="49" cy="53" r="3.4" className="fill-slate-900 dark:fill-slate-100" />
            </g>

            {/* Die 2 — Clean slate-trimmed pip face showing 3 */}
            <g className="monivo-die-b">
              <rect
                x="72"
                y="24"
                width="40"
                height="40"
                rx="9"
                className="fill-white dark:fill-slate-900 stroke-slate-700 dark:stroke-slate-300"
                strokeWidth="2.8"
              />
              <circle cx="83" cy="35" r="3.4" className="fill-slate-900 dark:fill-slate-100" />
              <circle cx="92" cy="44" r="3.4" fill="#E11D48" />
              <circle cx="101" cy="53" r="3.4" className="fill-slate-900 dark:fill-slate-100" />
            </g>
          </svg>
        </div>

        {/* Clean, jitter-free status line */}
        <p className="font-display font-semibold text-sm sm:text-base tracking-tight text-slate-700 dark:text-slate-200 min-h-[1.5rem] max-w-xs mx-auto leading-snug">
          {resolvedStatus}
        </p>
      </div>

      {/* Bottom Footer Branding pinned with safe-area padding */}
      <footer className="w-full pt-4 pb-[max(1.5rem,calc(1.25rem+env(safe-area-inset-bottom,0px)))] px-6 text-center shrink-0">
        <p className="font-display text-xs sm:text-sm font-semibold tracking-wide text-slate-400 dark:text-slate-500">
          by <span className="font-bold text-[#009E60]">Lazarus</span>
        </p>
      </footer>
    </div>
  );
}
