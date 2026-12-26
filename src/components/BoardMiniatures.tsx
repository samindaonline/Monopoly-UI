import { HelpCircle, Package } from 'lucide-react';
import { motion } from 'motion/react';
import type { BoardSpaceConfig, CardDeckType } from '../types/monopoly';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';

interface MiniBuildingProps {
  size?: number;
  title?: string;
  className?: string;
}

/** Sculpted miniature emerald house with gable roof, wall shading, chimney, and cast shadow */
export function MiniHouse({ size = 12, title, className = '' }: MiniBuildingProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={!title}
      className={`shrink-0 drop-shadow-[0_1.5px_1px_rgba(0,0,0,0.45)] ${className}`}
    >
      {/* Chimney */}
      <rect x="15.2" y="4.5" width="3" height="5" rx="0.6" fill="#065f46" stroke="#022c22" strokeWidth="1" />
      {/* Front wall base */}
      <path
        d="M5 11.5h14v8.2a1.3 1.3 0 0 1-1.3 1.3H6.3A1.3 1.3 0 0 1 5 19.7v-8.2Z"
        fill="#10b981"
        stroke="#022c22"
        strokeWidth="1.2"
      />
      {/* Right shaded side wall */}
      <path d="M13 11.5h6v8.2a1.3 1.3 0 0 1-1.3 1.3H13v-9.5Z" fill="#047857" />
      {/* Little door */}
      <rect x="7.8" y="15.5" width="3.2" height="5.5" rx="0.5" fill="#064e3b" />
      {/* Roof slope shadow */}
      <path
        d="M2.5 12 12 4l9.5 8a1 1 0 0 1-.65 1.75H3.15A1 1 0 0 1 2.5 12Z"
        fill="#34d399"
        stroke="#022c22"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Left roof specular highlight */}
      <path d="M4.6 12.2 12 5.9l4.2 3.5-8.4 2.8H4.6Z" fill="#a7f3d0" opacity="0.6" />
    </svg>
  );
}

/** Sculpted miniature crimson hotel with pitched roof ridge, gold trim, and grounded drop shadow */
export function MiniHotel({ size = 18, title, className = '' }: MiniBuildingProps) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.85)}
      viewBox="0 0 28 24"
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={!title}
      className={`shrink-0 drop-shadow-[0_1.5px_1.5px_rgba(0,0,0,0.5)] ${className}`}
    >
      {/* Main building body */}
      <rect
        x="3.5"
        y="9.5"
        width="21"
        height="11.5"
        rx="1.2"
        fill="#e11d48"
        stroke="#4c0519"
        strokeWidth="1.2"
      />
      {/* Right shaded facade */}
      <path d="M16 9.5h7.3a1.2 1.2 0 0 1 1.2 1.2v9.1a1.2 1.2 0 0 1-1.2 1.2H16V9.5Z" fill="#9f1239" />
      {/* Gold trim band */}
      <rect x="4" y="13.2" width="20" height="1.2" fill="#fde68a" opacity="0.65" />
      {/* Subtle windows */}
      <rect x="6.5" y="15.8" width="2.4" height="2.4" rx="0.4" fill="#ffe4e6" opacity="0.85" />
      <rect x="11" y="15.8" width="2.4" height="2.4" rx="0.4" fill="#ffe4e6" opacity="0.85" />
      <rect x="18.2" y="15.8" width="2.4" height="2.4" rx="0.4" fill="#fecdd3" opacity="0.6" />
      {/* Roof slab */}
      <path
        d="M1.8 10 14 3l12.2 7a.9.9 0 0 1-.45 1.7H2.25A.9.9 0 0 1 1.8 10Z"
        fill="#fb7185"
        stroke="#4c0519"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Roof ridge highlight */}
      <path d="M4.2 10 14 4.4l6 3.5-9.5 2.1H4.2Z" fill="#fecdd3" opacity="0.68" />
    </svg>
  );
}

interface CardDeckStackProps {
  deck: CardDeckType;
  highlighted: boolean;
  disabled: boolean;
  onDraw: () => void;
}

/** Realistic angled multi-card physical deck stack for the board center */
export function CardDeckStack({
  deck,
  highlighted,
  disabled,
  onDraw,
}: CardDeckStackProps) {
  const isChance = deck === 'chance';
  const tiltClass = isChance ? 'rotate-[10deg]' : '-rotate-[10deg]';
  const label = isChance ? 'Chance' : 'Community Chest';

  return (
    <motion.button
      type="button"
      onClick={onDraw}
      disabled={disabled}
      whileHover={!disabled ? { y: -3, scale: 1.03 } : undefined}
      whileTap={!disabled ? { scale: 0.97 } : undefined}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      aria-label={`Draw ${label} card`}
      className={`group relative w-[104px] h-[68px] sm:w-[126px] sm:h-[82px] ${tiltClass} text-left cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 rounded-lg ${
        isChance ? 'focus-visible:ring-amber-500' : 'focus-visible:ring-sky-500'
      }`}
    >
      {/* Underlying card stack thickness layers */}
      <span
        aria-hidden="true"
        className={`absolute inset-0 rounded-lg border shadow-[0_6px_12px_rgba(15,23,42,0.22)] dark:shadow-[0_8px_16px_rgba(0,0,0,0.65)] translate-x-[4px] translate-y-[5px] ${
          isChance
            ? 'bg-amber-950/20 border-amber-900/30 dark:bg-black/60 dark:border-amber-900/40'
            : 'bg-sky-950/20 border-sky-900/30 dark:bg-black/60 dark:border-sky-900/40'
        }`}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-lg bg-[#f3efe2] dark:bg-slate-300 border border-slate-400/70 translate-x-[2px] translate-y-[2.5px]"
      />
      {/* Top printed card face */}
      <span
        className={`relative w-full h-full rounded-lg border-2 flex flex-col justify-between p-1.5 sm:p-2 overflow-hidden transition-shadow ${
          highlighted
            ? isChance
              ? 'border-amber-500 ring-4 ring-amber-400/60 shadow-[0_10px_24px_rgba(245,158,11,0.38)] animate-pulse'
              : 'border-sky-500 ring-4 ring-sky-400/60 shadow-[0_10px_24px_rgba(14,165,233,0.38)] animate-pulse'
            : isChance
              ? 'border-[#b45309] shadow-sm'
              : 'border-[#0369a1] shadow-sm'
        } ${
          isChance
            ? 'bg-gradient-to-br from-[#fb923c] via-[#f59e0b] to-[#ea580c] text-[#431407]'
            : 'bg-gradient-to-br from-[#38bdf8] via-[#0ea5e9] to-[#0284c7] text-white'
        }`}
      >
        {/* Crisp printed inner border */}
        <span
          aria-hidden="true"
          className={`absolute inset-[3px] rounded-[5px] border pointer-events-none ${
            isChance ? 'border-[#7c2d12]/45' : 'border-white/55'
          }`}
        />

        <span className="relative z-10 flex items-center justify-between gap-1">
          <span
            className={`font-display font-black text-[9px] sm:text-[10px] uppercase tracking-wider leading-none ${
              isChance ? 'text-[#431407]' : 'text-white'
            }`}
          >
            {isChance ? 'Chance' : 'Community'}
          </span>
          {isChance ? (
            <HelpCircle size={13} strokeWidth={2.5} className="text-[#431407]/85 shrink-0" />
          ) : (
            <Package size={13} strokeWidth={2.4} className="text-white/95 shrink-0" />
          )}
        </span>

        <span className="relative z-10 flex items-end justify-between gap-1">
          <span
            className={`font-display font-black text-2xl sm:text-3xl leading-none select-none ${
              isChance ? 'text-[#fff7ed]/95 drop-shadow-[0_1px_0_rgba(124,45,18,0.65)]' : 'text-white/95 drop-shadow-[0_1px_0_rgba(3,105,161,0.7)]'
            }`}
          >
            {isChance ? '?' : 'Chest'}
          </span>
          {highlighted && (
            <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wide bg-white/90 text-slate-900 px-1 py-0.5 rounded-[3px] leading-none">
              Draw
            </span>
          )}
        </span>
      </span>
    </motion.button>
  );
}

/** Authentic clean flat-print corner artwork for GO, Jail, Free Parking, and Go To Jail */
export function BoardCornerArtwork({ space }: { space: BoardSpaceConfig }) {
  if (space.type === 'corner_go') {
    return (
      <div className="p-1.5 h-full w-full flex flex-col items-center justify-between text-center bg-[#f8f5eb]/80 dark:bg-[#162721]">
        <span className="text-[7px] sm:text-[8px] font-bold uppercase tracking-wider text-[#1f3b2c] dark:text-emerald-300 leading-tight">
          Collect as you pass
        </span>
        <span className="font-display font-black text-xl sm:text-2xl text-[#c81e2b] dark:text-rose-400 tracking-tight leading-none">
          GO
        </span>
        <svg viewBox="0 0 80 18" className="w-[82%] h-4 shrink-0" aria-hidden="true">
          <path
            d="M74 9H15M24 3 11 9l13 6"
            stroke="#c81e2b"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d="M74 9H15"
            stroke="#fca5a5"
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.5"
          />
        </svg>
      </div>
    );
  }

  if (space.type === 'corner_jail') {
    return (
      <div className="relative h-full w-full bg-[#f8f5eb]/85 dark:bg-[#162721] overflow-hidden">
        {/* Orange inner jail cage oriented toward top-right corner of bottom-left square */}
        <div className="absolute top-0 right-0 w-[68%] h-[68%] bg-[#e87823] dark:bg-[#c25b14] border-l-[1.5px] border-b-[1.5px] border-[#1f2e24]/80 dark:border-emerald-900 flex flex-col items-center justify-center p-1 gap-0.5">
          <span className="text-[6.5px] font-bold uppercase tracking-wider text-[#fff7ed]/90 leading-none">
            In
          </span>
          <div className="relative flex items-center justify-center">
            <BoardSpaceIllustration space={space} size={24} />
          </div>
          <span className="text-[7px] font-black uppercase tracking-wider text-white leading-none">
            Jail
          </span>
        </div>
        {/* Just Visiting L-corridor */}
        <span className="absolute bottom-1 inset-x-0 text-center text-[6.5px] sm:text-[7.5px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 leading-none">
          Just Visiting
        </span>
      </div>
    );
  }

  if (space.type === 'corner_free_parking') {
    return (
      <div className="p-1.5 h-full w-full flex flex-col items-center justify-between text-center bg-[#f8f5eb]/80 dark:bg-[#162721]">
        <span className="text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-wider text-[#c81e2b] dark:text-rose-400 leading-none">
          Free
        </span>
        <BoardSpaceIllustration space={space} size={32} />
        <span className="text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100 leading-none">
          Parking
        </span>
      </div>
    );
  }

  return (
    <div className="p-1.5 h-full w-full flex flex-col items-center justify-between text-center bg-[#f8f5eb]/80 dark:bg-[#162721]">
      <span className="text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-wider text-[#1e3a8a] dark:text-sky-300 leading-none">
        Go To
      </span>
      <BoardSpaceIllustration space={space} size={32} />
      <span className="text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100 leading-none">
        Jail
      </span>
    </div>
  );
}
