import { Dices } from 'lucide-react';
import { motion } from 'motion/react';
import { memo, useEffect, useRef, useState } from 'react';
import { useAppSelector } from '../store';
import type { DiceDesign } from '../store/slices/uiSlice';
import { playDiceRoll } from '../utils/soundEffects';

export type DieSize = 'sm' | 'md' | 'lg';

interface SingleDie2DProps {
  value: number;
  rolling: boolean;
  /** Change when a new roll commits so viewers see a crisp 2D roll animation settling on the final face. */
  rollTrigger?: string | number;
  delay?: number;
  size?: DieSize;
  spinOffset?: number;
  /** Optional explicit override; otherwise uses Device Settings preference from Redux. */
  design?: DiceDesign;
}

const PIP_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const DIE_DIMENSIONS: Record<
  DieSize,
  { px: number; pip: string; pad: string; radius: string; numeral: string; slotH: number }
> = {
  sm: {
    px: 46,
    pip: 'w-[7px] h-[7px]',
    pad: 'p-[7px]',
    radius: 'rounded-xl',
    numeral: 'text-[22px]',
    slotH: 46,
  },
  md: {
    px: 58,
    pip: 'w-[9px] h-[9px]',
    pad: 'p-[9px]',
    radius: 'rounded-2xl',
    numeral: 'text-[28px]',
    slotH: 58,
  },
  lg: {
    px: 84,
    pip: 'w-[13px] h-[13px]',
    pad: 'p-[13px]',
    radius: 'rounded-2xl',
    numeral: 'text-[42px]',
    slotH: 84,
  },
};

export const SingleDie2D = memo(function SingleDie2D({
  value,
  rolling,
  rollTrigger,
  delay = 0,
  size = 'md',
  spinOffset = 0,
  design,
}: SingleDie2DProps) {
  const storedDesign = useAppSelector((s) => s.ui.diceDesign);
  const activeDesign: DiceDesign = design ?? storedDesign ?? 'rotating_numbers';
  const safeVal = Math.max(1, Math.min(6, Math.round(value || 1)));
  const dims = DIE_DIMENSIONS[size];

  const prevTriggerRef = useRef<string | number | undefined>(rollTrigger);
  const settleTimerRef = useRef<number | null>(null);
  const cycleTimerRef = useRef<number | null>(null);
  const [isSettling, setIsSettling] = useState(false);
  const [displayNum, setDisplayNum] = useState<number>(safeVal);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
      if (cycleTimerRef.current !== null) window.clearInterval(cycleTimerRef.current);
    };
  }, []);

  // Rapid lightweight digit/pip cycling during roll or fresh commit
  useEffect(() => {
    if (cycleTimerRef.current !== null) {
      window.clearInterval(cycleTimerRef.current);
      cycleTimerRef.current = null;
    }

    if (rolling) {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      setIsSettling(false);
      let cursor = ((safeVal + spinOffset * 2) % 6) + 1;
      setDisplayNum(cursor);
      cycleTimerRef.current = window.setInterval(() => {
        cursor = (cursor % 6) + 1;
        setDisplayNum(cursor);
      }, 65);
      return () => {
        if (cycleTimerRef.current !== null) {
          window.clearInterval(cycleTimerRef.current);
          cycleTimerRef.current = null;
        }
      };
    }

    const triggerChanged =
      rollTrigger !== undefined && prevTriggerRef.current !== rollTrigger;
    if (triggerChanged) {
      prevTriggerRef.current = rollTrigger;
      setIsSettling(true);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }

      let ticks = 0;
      const totalTicks = 8 + (spinOffset % 2) * 2;
      let cursor = ((safeVal + spinOffset + 1) % 6) + 1;
      setDisplayNum(cursor);

      cycleTimerRef.current = window.setInterval(() => {
        ticks += 1;
        if (ticks >= totalTicks) {
          if (cycleTimerRef.current !== null) {
            window.clearInterval(cycleTimerRef.current);
            cycleTimerRef.current = null;
          }
          setDisplayNum(safeVal);
          return;
        }
        cursor = (cursor % 6) + 1;
        setDisplayNum(cursor);
      }, 62);

      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        setIsSettling(false);
        setDisplayNum(safeVal);
      }, 680 + delay * 1000);
      return;
    }

    setDisplayNum(safeVal);
  }, [rolling, rollTrigger, safeVal, spinOffset, delay]);

  const activeAnim = rolling || isSettling;
  const shownValue = activeAnim ? displayNum : safeVal;
  const pips = PIP_LAYOUTS[shownValue] || PIP_LAYOUTS[1];

  return (
    <div
      className="relative flex flex-col items-center justify-center select-none"
      style={{ width: dims.px + 10, height: dims.px + 14 }}
      aria-label={`Die showing ${safeVal}`}
      role="img"
    >
      <motion.div
        animate={
          rolling
            ? {
                y: [0, -10, 0, -6, 0],
                rotate: spinOffset % 2 === 0 ? [0, -10, 8, -5, 0] : [0, 10, -8, 5, 0],
                scale: [1, 1.05, 0.98, 1.03, 1],
              }
            : isSettling
              ? {
                  y: [0, -12, 0, -4, 0],
                  rotate: spinOffset % 2 === 0 ? [-10, 6, -2, 0] : [10, -6, 2, 0],
                  scale: [0.96, 1.06, 0.98, 1],
                }
              : { y: 0, rotate: 0, scale: 1 }
        }
        transition={
          rolling
            ? { duration: 0.55, repeat: Infinity, delay, ease: 'easeInOut' }
            : isSettling
              ? { duration: 0.58, delay, ease: [0.22, 1, 0.36, 1] }
              : { type: 'spring', stiffness: 460, damping: 28 }
        }
        style={{ width: dims.px, height: dims.px }}
        className={`relative z-10 overflow-hidden will-change-transform ${dims.radius} border border-slate-300/90 dark:border-slate-600/90 bg-gradient-to-br from-white via-slate-50 to-slate-200/80 dark:from-slate-800 dark:via-slate-850 dark:to-slate-900 shadow-[0_6px_14px_-6px_rgba(15,23,42,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_8px_18px_-6px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)]`}
      >
        {activeDesign === 'rotating_numbers' ? (
          <div className="w-full h-full flex items-center justify-center relative overflow-hidden">
            {/* Subtle top/bottom tumbler vignette */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-2.5 bg-gradient-to-b from-slate-200/70 to-transparent dark:from-black/35"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-2.5 bg-gradient-to-t from-slate-200/70 to-transparent dark:from-black/35"
            />
            <motion.span
              key={`num-${shownValue}`}
              initial={activeAnim ? { y: -16, opacity: 0.35, scale: 0.88 } : false}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              transition={{ duration: activeAnim ? 0.085 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className={`font-display font-black leading-none font-num tabular-nums ${dims.numeral} ${
                shownValue === 1
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-50'
              }`}
            >
              {shownValue}
            </motion.span>
          </div>
        ) : (
          <div className={`w-full h-full ${dims.pad} grid grid-cols-3 grid-rows-3 place-items-center`}>
            {PIP_SLOTS.map((cellIdx) => {
              const active = pips.includes(cellIdx);
              return (
                <span
                  key={cellIdx}
                  className={`${dims.pip} rounded-full transition-opacity duration-75 ${
                    active
                      ? shownValue === 1
                        ? 'bg-[#c81e2b] dark:bg-rose-400 opacity-100'
                        : 'bg-slate-900 dark:bg-slate-100 opacity-100'
                      : 'opacity-0'
                  }`}
                />
              );
            })}
          </div>
        )}
      </motion.div>

      {/* Soft flat contact shadow synced with bounce */}
      <motion.span
        aria-hidden="true"
        animate={
          activeAnim
            ? { scaleX: [1, 0.72, 1], opacity: [0.28, 0.14, 0.28] }
            : { scaleX: 1, opacity: 0.24 }
        }
        transition={
          rolling
            ? { duration: 0.55, repeat: Infinity, delay, ease: 'easeInOut' }
            : isSettling
              ? { duration: 0.58, delay, ease: [0.22, 1, 0.36, 1] }
              : { duration: 0.2 }
        }
        className="absolute bottom-0.5 rounded-full bg-slate-900/50 dark:bg-black/70 blur-[2px]"
        style={{ width: dims.px * 0.78, height: size === 'lg' ? 10 : 6 }}
      />
    </div>
  );
});

/** Backward-compatible export alias for SingleDie2D. */
export const SingleDie3D = SingleDie2D;

export interface DicePairProps {
  die1: number;
  die2: number;
  rolling: boolean;
  canRoll: boolean;
  onRoll: () => void;
  rolledByName?: string;
  helperText?: string;
  compact?: boolean;
  size?: DieSize;
  rollTrigger?: string | number;
  hideButton?: boolean;
  hideSummary?: boolean;
  rollLabel?: string;
  rollingLabel?: string;
  isDoublesBonus?: boolean;
  design?: DiceDesign;
  buttonWrapperClassName?: string;
  helperClassName?: string;
}

export const DicePair = memo(function DicePair({
  die1,
  die2,
  rolling,
  canRoll,
  onRoll,
  rolledByName,
  helperText,
  compact = false,
  size,
  rollTrigger,
  hideButton = false,
  hideSummary = false,
  rollLabel = 'ROLL DICE',
  rollingLabel = 'ROLLING...',
  isDoublesBonus = false,
  design,
  buttonWrapperClassName = '',
  helperClassName = '',
}: DicePairProps) {
  const safe1 = Math.max(1, Math.min(6, Math.round(die1 || 1)));
  const safe2 = Math.max(1, Math.min(6, Math.round(die2 || 1)));
  const resolvedSize: DieSize = size ?? (compact ? 'sm' : 'md');
  const total = safe1 + safe2;
  const isDoubles = !rolling && safe1 > 0 && safe1 === safe2;

  const handleClick = () => {
    if (!canRoll || rolling) return;
    playDiceRoll();
    onRoll();
  };

  return (
    <div className={`flex flex-col items-center gap-2 ${compact ? '' : 'w-full'}`}>
      <div
        className={`flex items-center justify-center ${
          resolvedSize === 'lg' ? 'gap-7 sm:gap-10 py-3' : 'gap-4 sm:gap-5 py-0.5'
        }`}
      >
        <SingleDie2D
          value={safe1}
          rolling={rolling}
          rollTrigger={rollTrigger}
          delay={0}
          size={resolvedSize}
          spinOffset={0}
          design={design}
        />
        <SingleDie2D
          value={safe2}
          rolling={rolling}
          rollTrigger={rollTrigger}
          delay={0.06}
          size={resolvedSize}
          spinOffset={1}
          design={design}
        />
      </div>

      {!hideSummary && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-center font-num tabular-nums">
          <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
            {rolling ? 'Rolling...' : `Total ${total}`}
          </span>
          {!rolling && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              · {safe1} + {safe2}
            </span>
          )}
          {isDoubles && (
            <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
              · Doubles
            </span>
          )}
        </div>
      )}

      {!hideSummary && rolledByName && !rolling && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
          Last roll by{' '}
          <span className="font-semibold text-slate-700 dark:text-slate-200">{rolledByName}</span>
        </p>
      )}

      {!hideButton && (
        <div className={`w-full flex justify-center ${buttonWrapperClassName}`}>
          <motion.button
            whileTap={canRoll && !rolling ? { scale: 0.96 } : undefined}
            type="button"
            disabled={!canRoll || rolling}
            onClick={handleClick}
            className={`w-full max-w-[220px] min-h-[44px] px-5 py-2.5 rounded-xl disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 font-display font-bold text-sm tracking-wide inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed ${
              isDoublesBonus && canRoll
                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            <Dices size={18} className={rolling ? 'animate-spin' : ''} />
            {rolling ? rollingLabel : rollLabel}
          </motion.button>
        </div>
      )}

      {helperText && (
        <p className={`text-xs text-slate-500 dark:text-slate-400 text-center max-w-xs ${helperClassName}`}>
          {helperText}
        </p>
      )}
    </div>
  );
});
