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

      {/* Center Content: Owl Logo + House-Building Animation + Status */}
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

        {/* Step-by-Step Animated House Builder */}
        <div className="mb-4 flex items-center justify-center" aria-hidden="true">
          <svg
            viewBox="0 0 112 86"
            className="w-24 h-[74px] sm:w-28 sm:h-[86px] overflow-visible"
            fill="none"
          >
            {/* Subtle ground completion glow */}
            <ellipse
              cx="56"
              cy="75"
              rx="34"
              ry="3.5"
              fill="#009E60"
              className="monivo-house-glow"
            />

            {/* Step 2: Walls rising up from foundation */}
            <g className="monivo-house-walls">
              <rect
                x="28"
                y="39"
                width="56"
                height="35"
                rx="1.5"
                className="fill-white dark:fill-slate-900 stroke-slate-700 dark:stroke-slate-200"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </g>

            {/* Optional subtle chimney */}
            <g className="monivo-house-chimney">
              <path
                d="M 68 27 V 17 H 76 V 32"
                className="fill-slate-100 dark:fill-slate-800 stroke-slate-700 dark:stroke-slate-200"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>

            {/* Step 3: Roof drops/draws cleanly into place */}
            <g className="monivo-house-roof">
              <polygon
                points="23,40 56,15 89,40"
                className="fill-[#009E60]/12 dark:fill-[#009E60]/24"
              />
              <path
                d="M 18 41 L 56 14 L 94 41"
                stroke="#009E60"
                strokeWidth="3.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>

            {/* Step 4: Door & Windows pop in */}
            <g className="monivo-house-door">
              <rect
                x="49"
                y="52"
                width="14"
                height="22"
                rx="2"
                className="fill-[#009E60] stroke-[#007A4A] dark:stroke-emerald-400"
                strokeWidth="1.6"
              />
              <circle cx="59.5" cy="63" r="1.2" fill="#FFFFFF" />
            </g>

            <g className="monivo-house-window">
              <rect
                x="33.5"
                y="47"
                width="9.5"
                height="9.5"
                rx="1.5"
                className="fill-amber-300/90 dark:fill-amber-300/85 stroke-slate-700 dark:stroke-slate-200"
                strokeWidth="1.6"
              />
              <rect
                x="69"
                y="47"
                width="9.5"
                height="9.5"
                rx="1.5"
                className="fill-amber-300/90 dark:fill-amber-300/85 stroke-slate-700 dark:stroke-slate-200"
                strokeWidth="1.6"
              />
            </g>

            {/* Step 1: Foundation line draws across base */}
            <line
              x1="15"
              y1="74"
              x2="97"
              y2="74"
              pathLength={100}
              stroke="#009E60"
              strokeWidth="3.5"
              strokeLinecap="round"
              className="monivo-house-foundation"
            />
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
