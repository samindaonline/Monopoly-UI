import { Check, ChevronDown, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n';
import { PlayerAvatar } from './PlayerAvatar';

export interface ModernSelectOption {
  value: string;
  label: string;
  triggerLabel?: string;
  sublabel?: string;
  badge?: string;
  disabled?: boolean;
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
  searchPlaceholder?: string;
  searchable?: boolean;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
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

const ACCENT_HIGHLIGHT: Record<NonNullable<ModernSelectProps['accent']>, string> = {
  emerald: 'ring-1 ring-emerald-500/40 bg-slate-100/90 dark:bg-slate-800/90',
  amber: 'ring-1 ring-amber-500/40 bg-slate-100/90 dark:bg-slate-800/90',
  blue: 'ring-1 ring-blue-500/40 bg-slate-100/90 dark:bg-slate-800/90',
  violet: 'ring-1 ring-violet-500/40 bg-slate-100/90 dark:bg-slate-800/90',
};

export function ModernSelect({
  id,
  value,
  onChange,
  options,
  disabled = false,
  placeholder,
  sheetTitle,
  searchPlaceholder,
  searchable,
  size = 'md',
  align = 'left',
  accent = 'emerald',
  className = '',
}: ModernSelectProps) {
  const { t } = useTranslation();
  const resolvedPlaceholder = placeholder ?? t('modernSelect.placeholder');
  const resolvedSheetTitle = sheetTitle ?? t('modernSelect.sheetTitle');
  const resolvedSearchPlaceholder = searchPlaceholder ?? t('modernSelect.searchPlaceholder');
  const generatedId = useId();
  const controlId = id || generatedId;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const popoverListRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const mobileListRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const showSearch = searchable ?? options.length >= 8;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q)) ||
        (opt.triggerLabel && opt.triggerLabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  const selected = options.find((opt) => opt.value === value) || null;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(
      filteredOptions.length * 48 + (showSearch ? 56 : 16),
      300
    );
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const desiredWidth = Math.min(Math.max(rect.width, 200), window.innerWidth - 24);
    const rawLeft = align === 'right' ? rect.right - desiredWidth : rect.left;
    const left = Math.max(12, Math.min(rawLeft, window.innerWidth - desiredWidth - 12));

    setCoords({
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? window.innerHeight - rect.top + 6 : undefined,
      left,
      width: desiredWidth,
      openUpward,
    });
  }, [align, filteredOptions.length, showSearch]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  // Reset search & highlight on open/close, and scroll active item into view
  useEffect(() => {
    if (!open) {
      setQuery('');
      setHighlightedIndex(-1);
      return;
    }

    const activeIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setHighlightedIndex(activeIdx >= 0 ? activeIdx : options.findIndex((o) => !o.disabled));

    const raf = requestAnimationFrame(() => {
      const container = window.innerWidth < 640 ? mobileListRef.current : popoverListRef.current;
      const activeEl = container?.querySelector<HTMLElement>('[aria-selected="true"]');
      activeEl?.scrollIntoView({ block: 'nearest' });

      if (showSearch && window.innerWidth >= 640) {
        searchInputRef.current?.focus({ preventScroll: true });
      }
    });

    return () => cancelAnimationFrame(raf);
  }, [open, showSearch, options, value]);

  // Keep highlighted item inside bounds when filtering
  useEffect(() => {
    if (!open) return;
    if (filteredOptions.length === 0) {
      setHighlightedIndex(-1);
      return;
    }
    setHighlightedIndex((prev) => {
      if (prev >= 0 && prev < filteredOptions.length && !filteredOptions[prev]?.disabled) {
        return prev;
      }
      return filteredOptions.findIndex((o) => !o.disabled);
    });
  }, [filteredOptions, open]);

  const handleSelect = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    },
    [onChange]
  );

  useEffect(() => {
    if (!open) return;

    const findNextEnabled = (start: number, step: 1 | -1) => {
      if (filteredOptions.length === 0) return -1;
      for (let i = 1; i <= filteredOptions.length; i += 1) {
        const idx = (start + step * i + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[idx].disabled) return idx;
      }
      return -1;
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          const next = findNextEnabled(prev, 1);
          if (next >= 0) {
            const container =
              window.innerWidth < 640 ? mobileListRef.current : popoverListRef.current;
            container
              ?.querySelectorAll<HTMLElement>('[role="option"]')
              ?.[next]?.scrollIntoView({ block: 'nearest' });
          }
          return next;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          const next = findNextEnabled(prev < 0 ? 0 : prev, -1);
          if (next >= 0) {
            const container =
              window.innerWidth < 640 ? mobileListRef.current : popoverListRef.current;
            container
              ?.querySelectorAll<HTMLElement>('[role="option"]')
              ?.[next]?.scrollIntoView({ block: 'nearest' });
          }
          return next;
        });
      } else if (e.key === 'Enter' && highlightedIndex >= 0) {
        const opt = filteredOptions[highlightedIndex];
        if (opt && !opt.disabled) {
          e.preventDefault();
          handleSelect(opt.value);
        }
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

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (
        target &&
        (popoverRef.current?.contains(target) || mobileSheetRef.current?.contains(target))
      ) {
        return;
      }
      updatePosition();
    };

    window.addEventListener('keydown', handleKey);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open, filteredOptions, highlightedIndex, handleSelect, updatePosition]);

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
    if (opt.icon) {
      return <span className="shrink-0 inline-flex items-center justify-center">{opt.icon}</span>;
    }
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

  const sizeClass =
    size === 'sm' ? 'min-h-[40px] px-2.5 py-1.5 text-xs' : 'min-h-[46px] px-3 py-2 text-sm';

  const renderSearchBar = () =>
    showSearch ? (
      <div className="relative shrink-0 mb-1.5">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
        />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={resolvedSearchPlaceholder}
          className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('modernSelect.clearSearch')}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={13} />
          </button>
        )}
      </div>
    ) : null;

  const renderOptions = (isMobile: boolean) => {
    if (filteredOptions.length === 0) {
      return (
        <div className="py-6 px-3 text-center text-xs text-slate-400 dark:text-slate-500">
          {t('modernSelect.noMatches')}
        </div>
      );
    }

    return filteredOptions.map((opt, idx) => {
      const isSelected = opt.value === value;
      const isHighlighted = idx === highlightedIndex && !isSelected && !opt.disabled;
      return (
        <button
          key={opt.value}
          type="button"
          role="option"
          disabled={opt.disabled}
          aria-selected={isSelected}
          onMouseEnter={() => {
            if (!opt.disabled) setHighlightedIndex(idx);
          }}
          onClick={() => {
            if (!opt.disabled) handleSelect(opt.value);
          }}
          className={`w-full ${
            isMobile ? 'min-h-[50px] px-3.5 py-2.5' : 'min-h-[42px] px-3 py-2'
          } rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors ${
            opt.disabled
              ? 'opacity-45 cursor-not-allowed text-slate-400 dark:text-slate-500'
              : isSelected
              ? ACCENT_ACTIVE_ROW[accent]
              : isHighlighted
              ? ACCENT_HIGHLIGHT[accent] + ' text-slate-900 dark:text-slate-100'
              : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            {renderLeading(opt, !isMobile)}
            <span className="min-w-0">
              <span className="block text-sm font-semibold truncate">{opt.label}</span>
              {opt.sublabel && (
                <span className="block text-[11px] text-slate-400 dark:text-slate-500 truncate leading-tight">
                  {opt.sublabel}
                </span>
              )}
            </span>
          </span>
          {isSelected && (
            <Check size={isMobile ? 18 : 16} className={`${ACCENT_CHECK[accent]} shrink-0`} />
          )}
        </button>
      );
    });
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
        className={`w-full ${sizeClass} rounded-xl border text-left flex items-center justify-between gap-2 transition-colors focus:outline-none focus-visible:ring-2 ${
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
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {selected ? (
            <>
              {renderLeading(selected, true)}
              <span className="min-w-0 flex-1">
                <span
                  className={`block font-semibold text-slate-900 dark:text-slate-100 truncate ${
                    size === 'sm' ? 'text-xs' : 'text-sm'
                  }`}
                >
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
            <span
              className={`text-slate-400 dark:text-slate-500 truncate ${
                size === 'sm' ? 'text-xs' : 'text-sm'
              }`}
            >
              {resolvedPlaceholder}
            </span>
          )}
        </span>

        <ChevronDown
          size={size === 'sm' ? 14 : 16}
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
                    aria-label={resolvedSheetTitle}
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="relative z-10 w-full bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[75vh] flex flex-col"
                  >
                    <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-3 shrink-0" />
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                      <span className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                        {resolvedSheetTitle}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpen(false)}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label={t('common.close')}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    {showSearch && <div className="pt-3">{renderSearchBar()}</div>}
                    <div
                      ref={mobileListRef}
                      className="overflow-y-auto overscroll-contain scrollbar-thin-clean pt-2 space-y-1 pr-0.5"
                    >
                      {renderOptions(true)}
                    </div>
                  </motion.div>
                </div>

                {/* Tablet & Desktop Floating Popover (>= 640px) */}
                {coords && (
                  <motion.div
                    ref={popoverRef}
                    role="listbox"
                    aria-label={resolvedSheetTitle}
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
                    className="hidden sm:flex flex-col fixed z-[70] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-[0_14px_36px_-10px_rgba(15,23,42,0.18)] dark:shadow-[0_14px_36px_-10px_rgba(0,0,0,0.65)] p-1.5 max-h-72"
                  >
                    {renderSearchBar()}
                    <div
                      ref={popoverListRef}
                      className="overflow-y-auto overscroll-contain scrollbar-thin-clean space-y-0.5 pr-0.5"
                    >
                      {renderOptions(false)}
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
