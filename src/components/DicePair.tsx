import { Dices } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { playDiceRoll } from '../utils/soundEffects';

interface SingleDieProps {
  value: number;
  rolling: boolean;
  delay?: number;
  size?: 'sm' | 'md';
}

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function SingleDie({ value, rolling, delay = 0, size = 'md' }: SingleDieProps) {
  const safeVal = Math.max(1, Math.min(6, Math.round(value || 1)));
  const pips = PIP_LAYOUTS[safeVal] || PIP_LAYOUTS[1];
  const boxSize = size === 'sm' ? 'w-11 h-11 p-1.5' : 'w-14 h-14 sm:w-16 sm:h-16 p-2';
  const pipSize = size === 'sm' ? 'w-2 h-2' : 'w-2.5 h-2.5 sm:w-3 sm:h-3';

  return (
    <motion.div
      animate={
        rolling
          ? {
              rotate: [0, -18, 22, -14, 10, 0],
              y: [0, -8, 2, -6, 0],
              scale: [1, 1.08, 0.96, 1.05, 1],
            }
          : { rotate: 0, y: 0, scale: 1 }
      }
      transition={
        rolling
          ? { duration: 0.55, repeat: Infinity, delay, ease: 'easeInOut' }
          : { type: 'spring', stiffness: 420, damping: 22 }
      }
      className={`${boxSize} rounded-2xl bg-gradient-to-br from-[#fffdf9] via-[#f6f1e6] to-[#dfd7c5] dark:from-[#2c333b] dark:via-[#222830] dark:to-[#171c22] border border-[#c8bfaa] dark:border-slate-600/80 shadow-[0_4px_0_0_rgba(15,23,42,0.22),0_7px_12px_rgba(15,23,42,0.18),inset_0_1px_1px_rgba(255,255,255,0.85)] dark:shadow-[0_4px_0_0_rgba(0,0,0,0.55),0_7px_12px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.12)] grid grid-cols-3 grid-rows-3 place-items-center select-none`}
      aria-label={`Die showing ${safeVal}`}
    >
      {Array.from({ length: 9 }).map((_, cellIdx) => {
        const active = pips.includes(cellIdx);
        return (
          <span
            key={cellIdx}
            className={`${pipSize} rounded-full transition-opacity ${
              active
                ? safeVal === 1
                  ? 'bg-[#c81e2b] dark:bg-rose-400 shadow-[inset_0_1px_1.5px_rgba(0,0,0,0.45)] opacity-100'
                  : 'bg-[#1a1f24] dark:bg-slate-100 shadow-[inset_0_1px_1.5px_rgba(0,0,0,0.5)] opacity-100'
                : 'opacity-0'
            }`}
          />
        );
      })}
    </motion.div>
  );
}

export interface DicePairProps {
  die1: number;
  die2: number;
  rolling: boolean;
  canRoll: boolean;
  onRoll: () => void;
  rolledByName?: string;
  helperText?: string;
  compact?: boolean;
}

export function DicePair({
  die1,
  die2,
  rolling,
  canRoll,
  onRoll,
  rolledByName,
  helperText,
  compact = false,
}: DicePairProps) {
  const [animFace1, setAnimFace1] = useState(die1);
  const [animFace2, setAnimFace2] = useState(die2);

  useEffect(() => {
    if (!rolling) {
      setAnimFace1(die1);
      setAnimFace2(die2);
      return;
    }
    const timer = window.setInterval(() => {
      setAnimFace1(Math.floor(Math.random() * 6) + 1);
      setAnimFace2(Math.floor(Math.random() * 6) + 1);
    }, 90);
    return () => window.clearInterval(timer);
  }, [rolling, die1, die2]);

  const shown1 = rolling ? animFace1 : die1;
  const shown2 = rolling ? animFace2 : die2;
  const total = die1 + die2;
  const isDoubles = !rolling && die1 > 0 && die1 === die2;

  const handleClick = () => {
    if (!canRoll || rolling) return;
    playDiceRoll();
    onRoll();
  };

  return (
    <div className={`flex flex-col items-center gap-2.5 ${compact ? '' : 'w-full'}`}>
      <div className="flex items-center justify-center gap-3.5 sm:gap-4">
        <SingleDie value={shown1} rolling={rolling} delay={0} size={compact ? 'sm' : 'md'} />
        <SingleDie value={shown2} rolling={rolling} delay={0.07} size={compact ? 'sm' : 'md'} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5 text-center font-num tabular-nums">
        <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
          {rolling ? 'Rolling...' : `Total ${total}`}
        </span>
        {!rolling && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            · {die1} + {die2}
          </span>
        )}
        {isDoubles && (
          <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
            · Doubles
          </span>
        )}
      </div>

      {rolledByName && !rolling && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
          Last roll by <span className="font-semibold text-slate-700 dark:text-slate-200">{rolledByName}</span>
        </p>
      )}

      <motion.button
        whileTap={canRoll && !rolling ? { scale: 0.96 } : undefined}
        type="button"
        disabled={!canRoll || rolling}
        onClick={handleClick}
        className="w-full max-w-[220px] min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 text-white font-display font-bold text-sm tracking-wide inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        <Dices size={18} className={rolling ? 'animate-spin' : ''} />
        {rolling ? 'ROLLING...' : 'ROLL DICE'}
      </motion.button>

      {helperText && (
        <p className="text-xs text-slate-500 dark:text-slate-400 text-center max-w-xs">
          {helperText}
        </p>
      )}
    </div>
  );
}
