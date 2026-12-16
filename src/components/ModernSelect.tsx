import { Check, ChevronDown, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PlayerAvatar } from './PlayerAvatar';

export interface ModernSelectOption {
  value: string;
  label: string;
  triggerLabel?: string;
  sublabel?: string;
  badge?: string;
  icon?: ReactNode;
  avatar?: {
    name: string;
    color: string;
    photoUrl?: string;
    isBanker?: boolean;
  };
}

interface ModernSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: ModernSelectOption[];
  disabled?: boolean;
  placeholder?: string;
  sheetTitle?: string;
  accent?: 'emerald' | 'amber' | 'blue' | 'violet';
  className?: string;
}

const ACCENT_RING: Record<NonNullable<ModernSelectProps['accent']>, string> = {
  emerald: 'focus-visible:ring-emerald-500 border-emerald-500',
  amber: 'focus-visible:ring-amber-500 border-amber-500',
  blue: 'focus-visible:ring-blue-600 border-blue-600',
  violet: 'focus-visible:ring-violet-600 border-violet-600',
};

const ACCENT_ACTIVE_ROW: Record<NonNullable<ModernSelectProps['accent']>, string> = {
  emerald: 'bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200',
  amber: 'bg-amber-50/90 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200',
  blue: 'bg-blue-50/90 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200',
  violet: 'bg-violet-50/90 dark:bg-violet-950/60 text-violet-900 dark:text-violet-200',
};

const ACCENT_CHECK: Record<NonNullable<ModernSelectProps['accent']>, string> = {
  emerald: 'text-emerald-600 dark:text-emerald-400',
  amber: 'text-amber-600 dark:text-amber-400',
  blue: 'text-blue-600 dark:text-blue-400',
  violet: 'text-violet-600 dark:text-violet-400',
};

export function ModernSelect({
  id,
  value,
  onChange,
  options,
  disabled = false,
  placeholder = 'Select...',
  sheetTitle = 'Choose an option',
  accent = 'emerald',
  className = '',
}: ModernSelectProps) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const selected = options.find((opt) => opt.value === value) || null;

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(options.length * 52 + 16, 260);
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const minWidth = Math.max(rect.width, 190);
    const left = Math.min(rect.left, Math.max(12, window.innerWidth - minWidth - 12));

    setCoords({
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? window.innerHeight - rect.top + 6 : undefined,
      left,
      width: Math.max(rect.width, minWidth),
      openUpward,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (options.length === 0) return;
        const idx = options.findIndex((o) => o.value === value);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (idx + 1) % options.length
            : (idx - 1 + options.length) % options.length;
        onChange(options[nextIdx].value);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target) ||
        mobileSheetRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleReposition = () => updatePosition();

    window.addEventListener('keydown', handleKey);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, options, value, onChange]);

  const renderLeading = (opt: ModernSelectOption, compact = false) => {
    if (opt.avatar) {
      return (
        <PlayerAvatar
          name={opt.avatar.name}
          color={opt.avatar.color}
          photoUrl={opt.avatar.photoUrl}
          size="sm"
          isBanker={opt.avatar.isBanker}
        />
      );
    }
    if (opt.icon) return opt.icon;
    if (opt.badge) {
      return (
        <span
          className={`${
            compact ? 'w-7 h-7 text-xs' : 'w-8 h-8 text-sm'
          } rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-num font-bold inline-flex items-center justify-center shrink-0`}
        >
          {opt.badge}
        </span>
      );
    }
    return null;
  };

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`w-full min-h-[46px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors focus:outline-none focus-visible:ring-2 ${
          disabled
            ? 'bg-slate-100 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-500 opacity-70 cursor-not-allowed'
            : open
            ? `bg-white dark:bg-slate-800 ${ACCENT_RING[accent]} ring-2 ring-slate-900/5 dark:ring-white/5`
            : `bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-slate-900 dark:text-slate-100 ${
                accent === 'amber'
                  ? 'focus-visible:ring-amber-500'
                  : accent === 'blue'
                  ? 'focus-visible:ring-blue-600'
                  : accent === 'violet'
                  ? 'focus-visible:ring-violet-600'
                  : 'focus-visible:ring-emerald-500'
              }`
        } ${className}`}
      >
        <span className="flex items-center gap-2.5 min-w-0 flex-1">
          {selected ? (
            <>
              {renderLeading(selected, true)}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {selected.triggerLabel || selected.label}
                </span>
                {selected.sublabel && (
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500 truncate leading-tight">
                    {selected.sublabel}
                  </span>
                )}
              </span>
            </>
          ) : (
            <span className="text-sm text-slate-400 dark:text-slate-500 truncate">
              {placeholder}
            </span>
          )}
        </span>

        <ChevronDown
          size={16}
          className={`text-slate-400 dark:text-slate-500 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-slate-700 dark:text-slate-200' : ''
          }`}
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <>
                {/* Mobile Bottom-Sheet Picker (< 640px) */}
                <div className="fixed inset-0 z-[70] sm:hidden flex items-end justify-center">
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpen(false);
                    }}
                    aria-hidden="true"
                  />
                  <motion.div
                    ref={mobileSheetRef}
                    role="listbox"
                    aria-label={sheetTitle}
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="relative z-10 w-full bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-4 pb-6 pb-safe max-h-[75vh] flex flex-col"
                  >
                    <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-3 shrink-0" />
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                      <span className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                        {sheetTitle}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpen(false)}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label="Close"
                      >
                        <X size={18} />
                      </button>
                    </div>
                    <div className="overflow-y-auto pt-2 space-y-1">
                      {options.map((opt) => {
                        const isSelected = opt.value === value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelect(opt.value)}
                            className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                              isSelected
                                ? ACCENT_ACTIVE_ROW[accent]
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              {renderLeading(opt, false)}
                              <span className="min-w-0">
                                <span className="block text-sm font-semibold truncate">
                                  {opt.label}
                                </span>
                                {opt.sublabel && (
                                  <span className="block text-xs text-slate-400 dark:text-slate-500 truncate">
                                    {opt.sublabel}
                                  </span>
                                )}
                              </span>
                            </span>
                            {isSelected && (
                              <Check size={18} className={`${ACCENT_CHECK[accent]} shrink-0`} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                </div>

                {/* Tablet & Desktop Floating Popover (>= 640px) */}
                {coords && (
                  <motion.div
                    ref={popoverRef}
                    role="listbox"
                    aria-label={sheetTitle}
                    initial={{
                      opacity: 0,
                      y: coords.openUpward ? 6 : -6,
                      scale: 0.98,
                    }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: coords.openUpward ? 4 : -4,
                      scale: 0.98,
                    }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      top: coords.top,
                      bottom: coords.bottom,
                      left: coords.left,
                      width: coords.width,
                    }}
                    className="hidden sm:block fixed z-[70] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-[0_14px_36px_-10px_rgba(15,23,42,0.18)] dark:shadow-[0_14px_36px_-10px_rgba(0,0,0,0.65)] p-1.5 max-h-64 overflow-y-auto"
                  >
                    <div className="space-y-0.5">
                      {options.map((opt) => {
                        const isSelected = opt.value === value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelect(opt.value)}
                            className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors ${
                              isSelected
                                ? ACCENT_ACTIVE_ROW[accent]
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              {renderLeading(opt, true)}
                              <span className="min-w-0">
                                <span className="block text-sm font-semibold truncate">
                                  {opt.label}
                                </span>
                                {opt.sublabel && (
                                  <span className="block text-[11px] text-slate-400 dark:text-slate-500 truncate leading-tight">
                                    {opt.sublabel}
                                  </span>
                                )}
                              </span>
                            </span>
                            {isSelected && (
                              <Check size={16} className={`${ACCENT_CHECK[accent]} shrink-0`} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
