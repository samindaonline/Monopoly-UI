import { Dices } from 'lucide-react';
import { motion } from 'motion/react';
import { memo, useEffect, useRef, useState } from 'react';
import { playDiceRoll } from '../utils/soundEffects';

export type DieSize = 'sm' | 'md' | 'lg';

interface SingleDie3DProps {
  value: number;
  rolling: boolean;
  /** Increment or change when a new roll commits so every viewer sees the 3D tumble settle on the exact face. */
  rollTrigger?: string | number;
  delay?: number;
  size?: DieSize;
  spinOffset?: number;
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

// Base target rotation so each die face points directly toward the viewer (opposite faces sum to 7)
const FACE_ROTATIONS: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: -90, y: 0 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  5: { x: 90, y: 0 },
  6: { x: 0, y: 180 },
};

// Slight chamfer radius + solid opaque inner core guarantees zero corner gaps or hollow interior
const CUBE_DIMENSIONS: Record<
  DieSize,
  { px: number; half: number; coreInset: number; pip: string; pad: string; radius: string }
> = {
  sm: { px: 46, half: 23, coreInset: 1.5, pip: 'w-[7px] h-[7px]', pad: 'p-[7px]', radius: 'rounded-[5px]' },
  md: { px: 58, half: 29, coreInset: 1.5, pip: 'w-[9px] h-[9px]', pad: 'p-[9px]', radius: 'rounded-[6px]' },
  lg: { px: 84, half: 42, coreInset: 2, pip: 'w-[13px] h-[13px]', pad: 'p-[13px]', radius: 'rounded-[8px]' },
};

const FACE_DEFS: Array<{ face: number; transform: (half: number) => string }> = [
  { face: 1, transform: (h) => `rotateY(0deg) translateZ(${h}px)` },
  { face: 6, transform: (h) => `rotateY(180deg) translateZ(${h}px)` },
  { face: 3, transform: (h) => `rotateY(90deg) translateZ(${h}px)` },
  { face: 4, transform: (h) => `rotateY(-90deg) translateZ(${h}px)` },
  { face: 2, transform: (h) => `rotateX(90deg) translateZ(${h}px)` },
  { face: 5, transform: (h) => `rotateX(-90deg) translateZ(${h}px)` },
];

export const SingleDie3D = memo(function SingleDie3D({
  value,
  rolling,
  rollTrigger,
  delay = 0,
  size = 'md',
  spinOffset = 0,
}: SingleDie3DProps) {
  const safeVal = Math.max(1, Math.min(6, Math.round(value || 1)));
  const dims = CUBE_DIMENSIONS[size];
  const corePx = dims.px - dims.coreInset * 2;
  const coreHalf = corePx / 2;

  const prevTriggerRef = useRef<string | number | undefined>(rollTrigger);
  const settleTimerRef = useRef<number | null>(null);
  const cumAngleRef = useRef<{ x: number; y: number }>({
    x: FACE_ROTATIONS[safeVal].x,
    y: FACE_ROTATIONS[safeVal].y,
  });
  const [isSettling, setIsSettling] = useState(false);

  const [rotation, setRotation] = useState(() => ({
    x: cumAngleRef.current.x,
    y: cumAngleRef.current.y,
    z: 0,
  }));

  // Compute the next angle strictly ahead of the current cumulative angle that lands on targetDeg (mod 360)
  const nextForwardAngle = (current: number, targetDeg: number, minTurns: number) => {
    const minNext = current + minTurns * 360;
    const mod = ((targetDeg - minNext) % 360 + 360) % 360;
    return minNext + mod;
  };

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  // Trigger a fresh multi-axis forward tumble whenever rolling starts or rollTrigger changes
  useEffect(() => {
    const base = FACE_ROTATIONS[safeVal];

    if (rolling) {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      setIsSettling(false);
      const nextX = cumAngleRef.current.x + 540 + spinOffset * 90;
      const nextY = cumAngleRef.current.y + 720 + spinOffset * 180;
      const nextZ = (Math.round(nextX / 180) % 2 === 0 ? 1 : -1) * 16;
      cumAngleRef.current = { x: nextX, y: nextY };
      setRotation({ x: nextX, y: nextY, z: nextZ });
      return;
    }

    const triggerChanged =
      rollTrigger !== undefined && prevTriggerRef.current !== rollTrigger;
    if (triggerChanged) {
      prevTriggerRef.current = rollTrigger;
      setIsSettling(true);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        setIsSettling(false);
      }, 1150);
      const nextX = nextForwardAngle(cumAngleRef.current.x, base.x, 2 + (spinOffset % 2));
      const nextY = nextForwardAngle(cumAngleRef.current.y, base.y, 2);
      cumAngleRef.current = { x: nextX, y: nextY };
      setRotation({ x: nextX, y: nextY, z: 0 });
      return () => {
        if (settleTimerRef.current !== null) {
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = null;
        }
      };
    }

    const nextX =
      cumAngleRef.current.x + (((base.x - cumAngleRef.current.x) % 360) + 540) % 360 - 180;
    const nextY =
      cumAngleRef.current.y + (((base.y - cumAngleRef.current.y) % 360) + 540) % 360 - 180;
    if (
      Math.abs(nextX - rotation.x) > 0.1 ||
      Math.abs(nextY - rotation.y) > 0.1 ||
      rotation.z !== 0
    ) {
      cumAngleRef.current = { x: nextX, y: nextY };
      setRotation({ x: nextX, y: nextY, z: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolling, rollTrigger, safeVal]);

  const activeBounce = rolling || isSettling;

  return (
    <div
      className="relative flex flex-col items-center justify-center select-none"
      style={{ width: dims.px + 12, height: dims.px + 16 }}
      aria-label={`Die showing ${safeVal}`}
      role="img"
    >
      {/* Animated vertical bounce wrapper (kept strictly separate from 3D perspective context) */}
      <motion.div
        animate={
          rolling
            ? { y: [0, -18, -4, -14, 0], scale: [1, 1.06, 0.99, 1.04, 1] }
            : isSettling
              ? { y: [0, -24, 0, -9, 0, -2, 0], scale: [1, 1.07, 0.98, 1.02, 1] }
              : { y: 0, scale: 1 }
        }
        transition={
          rolling
            ? { duration: 0.65, repeat: Infinity, delay, ease: 'easeInOut' }
            : isSettling
              ? { duration: 1.05, delay, ease: [0.22, 1, 0.36, 1] }
              : { type: 'spring', stiffness: 420, damping: 26 }
        }
        className="dice3d-scene relative z-10"
        style={{ width: dims.px, height: dims.px }}
      >
        <div
          className="dice3d-cube w-full h-full"
          style={{
            transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg) rotateZ(${rotation.z}deg)`,
            transition: rolling
              ? `transform 620ms linear ${delay}s`
              : `transform 1050ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}s`,
          }}
        >
          {/* Solid opaque inner core block (eliminates hollow seams & corner gaps at every angle) */}
          {FACE_DEFS.map(({ face, transform }) => (
            <div
              key={`core-${face}`}
              aria-hidden="true"
              style={{
                width: corePx,
                height: corePx,
                left: dims.coreInset,
                top: dims.coreInset,
                transform: transform(coreHalf),
              }}
              className="dice3d-core-face rounded-[1px] bg-[#cfc4ad] dark:bg-[#1a2028]"
            />
          ))}

          {/* Three perpendicular internal baffles so even rapid sub-pixel edges stay completely solid */}
          <div
            aria-hidden="true"
            style={{ width: corePx, height: corePx, left: dims.coreInset, top: dims.coreInset, transform: 'rotateY(0deg)' }}
            className="dice3d-core-face bg-[#c9bda5] dark:bg-[#171c24]"
          />
          <div
            aria-hidden="true"
            style={{ width: corePx, height: corePx, left: dims.coreInset, top: dims.coreInset, transform: 'rotateY(90deg)' }}
            className="dice3d-core-face bg-[#c9bda5] dark:bg-[#171c24]"
          />
          <div
            aria-hidden="true"
            style={{ width: corePx, height: corePx, left: dims.coreInset, top: dims.coreInset, transform: 'rotateX(90deg)' }}
            className="dice3d-core-face bg-[#c9bda5] dark:bg-[#171c24]"
          />

          {/* Sculpted outer faces with recessed painted pips */}
          {FACE_DEFS.map(({ face, transform }) => {
            const pips = PIP_LAYOUTS[face] || PIP_LAYOUTS[1];
            return (
              <div
                key={face}
                style={{ transform: transform(dims.half) }}
                className={`dice3d-face ${dims.radius} ${dims.pad} bg-gradient-to-br from-[#fffdf9] via-[#f4efe3] to-[#dcd3be] dark:from-[#303943] dark:via-[#232a33] dark:to-[#161b22] border border-[#bdb29c] dark:border-slate-500/80 shadow-[inset_0_2px_3px_rgba(255,255,255,0.9),inset_0_-2px_4px_rgba(15,23,42,0.16)] dark:shadow-[inset_0_2px_3px_rgba(255,255,255,0.14),inset_0_-2px_4px_rgba(0,0,0,0.5)] grid grid-cols-3 grid-rows-3 place-items-center`}
              >
                {PIP_SLOTS.map((cellIdx) => {
                  const active = pips.includes(cellIdx);
                  return (
                    <span
                      key={cellIdx}
                      className={`${dims.pip} rounded-full ${
                        active
                          ? face === 1
                            ? 'bg-[#c81e2b] dark:bg-rose-400 shadow-[inset_0_1.5px_2px_rgba(0,0,0,0.42)] opacity-100'
                            : 'bg-[#171c21] dark:bg-slate-100 shadow-[inset_0_1.5px_2px_rgba(0,0,0,0.48)] opacity-100'
                          : 'opacity-0'
                      }`}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </motion.div>

      {/* Grounded contact shadow synced with bounce height */}
      <motion.span
        aria-hidden="true"
        animate={
          activeBounce
            ? rolling
              ? { scaleX: [1, 0.72, 0.92, 0.78, 1], opacity: [0.34, 0.16, 0.28, 0.18, 0.34] }
              : { scaleX: [1, 0.62, 1.05, 0.85, 1], opacity: [0.35, 0.14, 0.38, 0.24, 0.35] }
            : { scaleX: 1, opacity: 0.32 }
        }
        transition={
          rolling
            ? { duration: 0.65, repeat: Infinity, delay, ease: 'easeInOut' }
            : isSettling
              ? { duration: 1.05, delay, ease: [0.22, 1, 0.36, 1] }
              : { duration: 0.25 }
        }
        className="absolute bottom-0.5 rounded-full bg-slate-900/60 dark:bg-black/75 blur-[3px]"
        style={{ width: dims.px * 0.82, height: size === 'lg' ? 12 : 8 }}
      />
    </div>
  );
});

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
    <div className={`flex flex-col items-center gap-2.5 ${compact ? '' : 'w-full'}`}>
      <div
        className={`flex items-center justify-center ${
          resolvedSize === 'lg' ? 'gap-7 sm:gap-10 py-3' : 'gap-4 sm:gap-5 py-1'
        }`}
      >
        <SingleDie3D
          value={safe1}
          rolling={rolling}
          rollTrigger={rollTrigger}
          delay={0}
          size={resolvedSize}
          spinOffset={0}
        />
        <SingleDie3D
          value={safe2}
          rolling={rolling}
          rollTrigger={rollTrigger}
          delay={0.08}
          size={resolvedSize}
          spinOffset={1}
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
      )}

      {helperText && (
        <p className="text-xs text-slate-500 dark:text-slate-400 text-center max-w-xs">
          {helperText}
        </p>
      )}
    </div>
  );
});
