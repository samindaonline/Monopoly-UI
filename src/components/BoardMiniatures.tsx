import { ArrowLeft, Package, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { memo } from 'react';
import { useTranslation } from '../i18n';
import type { BoardSpaceConfig, CardDeckType } from '../types/monopoly';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';

interface MiniBuildingProps {
  size?: number;
  title?: string;
  className?: string;
}

/** Crisp minimal flat house marker for property color headers */
export const MiniHouse = memo(function MiniHouse({ size = 12, title, className = '' }: MiniBuildingProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={!title}
      className={`shrink-0 drop-shadow-[0_1px_1px_rgba(15,23,42,0.3)] ${className}`}
    >
      <path
        d="M3.5 11.2 12 4l8.5 7.2V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19v-7.8Z"
        fill="#FFFFFF"
        stroke="#047857"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="9.5" y="13.5" width="5" height="7" rx="1" fill="#10B981" />
    </svg>
  );
});

/** Crisp minimal flat hotel marker for property color headers */
export const MiniHotel = memo(function MiniHotel({ size = 17, title, className = '' }: MiniBuildingProps) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.85)}
      viewBox="0 0 28 24"
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={!title}
      className={`shrink-0 drop-shadow-[0_1px_1.5px_rgba(15,23,42,0.35)] ${className}`}
    >
      <rect
        x="3.5"
        y="4.5"
        width="21"
        height="16.5"
        rx="2.5"
        fill="#FFFFFF"
        stroke="#BE123C"
        strokeWidth="2"
      />
      <rect x="7.5" y="8.5" width="4" height="3.5" rx="0.7" fill="#E11D48" />
      <rect x="16.5" y="8.5" width="4" height="3.5" rx="0.7" fill="#E11D48" />
      <rect x="11.5" y="14" width="5" height="7" rx="0.8" fill="#E11D48" />
    </svg>
  );
});

interface CardDeckStackProps {
  deck: CardDeckType;
  highlighted: boolean;
  disabled: boolean;
  onDraw: () => void;
  customLabel?: string;
}

/** Clean modern flat layered card deck for the center board arena */
export const CardDeckStack = memo(function CardDeckStack({
  deck,
  highlighted,
  disabled,
  onDraw,
  customLabel,
}: CardDeckStackProps) {
  const { t } = useTranslation();
  const isChance = deck === 'chance';
  const tiltClass = isChance ? 'rotate-[2.5deg]' : '-rotate-[2.5deg]';
  const label = customLabel?.trim() || (isChance ? t('card.chanceTitle') : t('card.chestTitle'));

  return (
    <motion.button
      type="button"
      onClick={onDraw}
      disabled={disabled}
      whileHover={!disabled ? { y: -3, scale: 1.025 } : undefined}
      whileTap={!disabled ? { scale: 0.97 } : undefined}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      aria-label={label}
      className={`group relative w-[112px] h-[72px] sm:w-[136px] sm:h-[84px] ${tiltClass} text-left cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 rounded-xl ${
        isChance ? 'focus-visible:ring-amber-500' : 'focus-visible:ring-sky-500'
      }`}
    >
      {/* Subtle stacked depth card beneath */}
      <span
        aria-hidden="true"
        className={`absolute inset-0 rounded-xl border translate-x-[4px] translate-y-[4px] transition-transform ${
          isChance
            ? 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-300/70 dark:border-amber-800/70'
            : 'bg-sky-100/90 dark:bg-sky-950/60 border-sky-300/70 dark:border-sky-800/70'
        }`}
      />

      {/* Primary flat modern card face */}
      <span
        className={`relative w-full h-full rounded-xl border flex flex-col justify-between p-2.5 overflow-hidden transition-all ${
          highlighted
            ? isChance
              ? 'bg-amber-500 border-amber-400 text-slate-950 ring-4 ring-amber-400/45 shadow-lg shadow-amber-500/25'
              : 'bg-sky-600 border-sky-400 text-white ring-4 ring-sky-400/45 shadow-lg shadow-sky-500/25'
            : isChance
              ? 'bg-white dark:bg-slate-900 border-amber-300/90 dark:border-amber-700/80 text-slate-900 dark:text-slate-100 shadow-sm group-hover:shadow-md group-hover:border-amber-400 dark:group-hover:border-amber-500'
              : 'bg-white dark:bg-slate-900 border-sky-300/90 dark:border-sky-700/80 text-slate-900 dark:text-slate-100 shadow-sm group-hover:shadow-md group-hover:border-sky-400 dark:group-hover:border-sky-500'
        }`}
      >
        <span className="flex items-center justify-between gap-1.5">
          <span
            className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ${
              highlighted
                ? isChance
                  ? 'bg-black/10 text-slate-950'
                  : 'bg-white/20 text-white'
                : isChance
                  ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400'
                  : 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400'
            }`}
          >
            {isChance ? (
              <Sparkles size={15} strokeWidth={1.85} aria-hidden="true" />
            ) : (
              <Package size={15} strokeWidth={1.85} aria-hidden="true" />
            )}
          </span>

          {highlighted && (
            <span
              className={`text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded-md leading-none ${
                isChance
                  ? 'bg-slate-950/90 text-amber-300'
                  : 'bg-white text-sky-700'
              }`}
            >
              {t('boardMini.drawBadge')}
            </span>
          )}
        </span>

        <span className="min-w-0">
          <span className="block font-display font-bold text-xs sm:text-[13px] tracking-tight leading-tight truncate">
            {label}
          </span>
          <span
            className={`block text-[9.5px] font-medium mt-0.5 leading-none truncate ${
              highlighted
                ? isChance
                  ? 'text-slate-900/75'
                  : 'text-white/85'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {t('boardMini.tapToDraw')}
          </span>
        </span>
      </span>
    </motion.button>
  );
});

/** Clean modern flat corner tiles for GO, Jail, Free Parking, and Go To Jail */
export const BoardCornerArtwork = memo(function BoardCornerArtwork({
  space,
  iconOverride,
}: {
  space: BoardSpaceConfig;
  iconOverride?: string;
}) {
  const { t } = useTranslation();
  if (space.type === 'corner_go') {
    return (
      <div className="p-2 h-full w-full flex flex-col items-center justify-between text-center bg-emerald-50/70 dark:bg-emerald-950/35">
        <span className="text-[7px] sm:text-[8px] font-semibold tracking-wide text-emerald-700 dark:text-emerald-300 leading-tight">
          {t('boardMini.collectPassGo')}
        </span>
        <div className="flex flex-col items-center gap-0.5">
          <BoardSpaceIllustration space={space} size={20} iconOverride={iconOverride} darkAdaptive />
          <span className="font-display font-extrabold text-xl sm:text-2xl text-emerald-700 dark:text-emerald-400 tracking-tight leading-none">
            GO
          </span>
        </div>
        <ArrowLeft
          size={16}
          strokeWidth={2.2}
          aria-hidden="true"
          className="text-emerald-600 dark:text-emerald-400 shrink-0"
        />
      </div>
    );
  }

  if (space.type === 'corner_jail') {
    return (
      <div className="relative h-full w-full bg-slate-50 dark:bg-slate-900 overflow-hidden">
        {/* Crisp inner jail sector oriented toward the center corner */}
        <div className="absolute top-0 right-0 w-[68%] h-[68%] bg-amber-100/90 dark:bg-amber-950/70 border-l border-b border-amber-300/80 dark:border-amber-800/70 flex flex-col items-center justify-center p-1 gap-1 rounded-bl-lg">
          <BoardSpaceIllustration space={space} size={20} iconOverride={iconOverride} darkAdaptive />
          <span className="text-[7px] sm:text-[8px] font-bold tracking-wide text-amber-900 dark:text-amber-200 leading-none">
            {t('board.inJailTitle')}
          </span>
        </div>
        <span className="absolute bottom-1.5 inset-x-1 text-center text-[6.5px] sm:text-[7.5px] font-semibold tracking-wide text-slate-600 dark:text-slate-400 leading-none">
          {t('boardMini.justVisiting')}
        </span>
      </div>
    );
  }

  if (space.type === 'corner_free_parking') {
    return (
      <div className="p-2 h-full w-full flex flex-col items-center justify-center gap-1.5 text-center bg-slate-50/90 dark:bg-slate-900">
        <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-rose-50 dark:bg-rose-950/55 border border-rose-200/70 dark:border-rose-800/60 inline-flex items-center justify-center shrink-0">
          <BoardSpaceIllustration space={space} size={22} iconOverride={iconOverride} darkAdaptive />
        </span>
        <span className="text-[7.5px] sm:text-[8.5px] font-bold tracking-tight text-slate-800 dark:text-slate-200 leading-tight">
          {t('board.freeParking')}
        </span>
      </div>
    );
  }

  return (
    <div className="p-2 h-full w-full flex flex-col items-center justify-center gap-1.5 text-center bg-rose-50/60 dark:bg-rose-950/25">
      <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 border border-rose-200/80 dark:border-rose-800/60 inline-flex items-center justify-center shrink-0">
        <BoardSpaceIllustration space={space} size={21} iconOverride={iconOverride} darkAdaptive />
      </span>
      <span className="text-[7.5px] sm:text-[8.5px] font-bold tracking-tight text-rose-700 dark:text-rose-300 leading-tight">
        {t('board.goToJailTile')}
      </span>
    </div>
  );
});

