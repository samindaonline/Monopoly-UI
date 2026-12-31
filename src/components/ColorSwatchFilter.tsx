import { Check } from 'lucide-react';
import { useTranslation } from '../i18n';
import {
  COLOR_GROUP_META,
  COLOR_GROUP_SORT_ORDER,
  getContrastTextColor,
} from '../config/monopolyBoardConfig';
import type { PropertyColorGroup } from '../types/monopoly';

interface ColorSwatchFilterProps {
  value: string;
  onChange: (value: string) => void;
  includeGroups?: PropertyColorGroup[];
  extraOptions?: Array<{ id: string; label: string }>;
  colorOverrides?: Partial<Record<PropertyColorGroup, string>>;
  className?: string;
}

/**
 * Compact swatches-only color group filter.
 * Displays ONLY color circles for color groups (no text labels next to swatches),
 * keeping accessible aria-label and hover title attributes.
 */
export function ColorSwatchFilter({
  value,
  onChange,
  includeGroups = COLOR_GROUP_SORT_ORDER,
  extraOptions = [],
  colorOverrides,
  className = '',
}: ColorSwatchFilterProps) {
  const { t } = useTranslation();
  const getGroupTitle = (g: PropertyColorGroup) =>
    g === 'railroad'
      ? t('colorFilter.airports')
      : g === 'utility'
        ? t('colorFilter.utilities')
        : COLOR_GROUP_META[g].label;

  return (
    <div
      className={`flex items-center gap-1.5 flex-wrap ${className}`}
      role="group"
      aria-label={t('colorFilter.ariaLabel')}
    >
      {/* All colors swatch */}
      <button
        type="button"
        onClick={() => onChange('all')}
        aria-label={t('colorFilter.allColors')}
        aria-pressed={value === 'all'}
        title={t('colorFilter.allColors')}
        className={`relative w-8 h-8 min-w-[32px] min-h-[32px] rounded-full inline-flex items-center justify-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          value === 'all'
            ? 'ring-2 ring-offset-2 ring-emerald-500 dark:ring-offset-slate-900 scale-105'
            : 'ring-1 ring-slate-300 dark:ring-slate-600 opacity-85 hover:opacity-100 hover:scale-105'
        }`}
        style={{
          background:
            'conic-gradient(#7C4A2D, #38BDF8, #A855F7, #F97316, #DC2626, #FACC15, #16A34A, #1D4ED8, #7C4A2D)',
        }}
      >
        {value === 'all' && (
          <Check size={14} strokeWidth={3} className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" />
        )}
      </button>

      {includeGroups.map((group) => {
        const meta = COLOR_GROUP_META[group];
        const hex = colorOverrides?.[group] || meta.hex;
        const title = getGroupTitle(group);
        const active = value === group;
        const isLight = getContrastTextColor(hex) === '#0F172A';
        return (
          <button
            key={group}
            type="button"
            onClick={() => onChange(active ? 'all' : group)}
            aria-label={title}
            aria-pressed={active}
            title={title}
            style={{ backgroundColor: hex }}
            className={`relative w-8 h-8 min-w-[32px] min-h-[32px] rounded-full inline-flex items-center justify-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              active
                ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-110 shadow-sm'
                : 'ring-1 ring-black/15 dark:ring-white/20 opacity-85 hover:opacity-100 hover:scale-105'
            }`}
          >
            {active && (
              <Check
                size={14}
                strokeWidth={3}
                className={isLight ? 'text-slate-900' : 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.5)]'}
              />
            )}
          </button>
        );
      })}

      {extraOptions.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(active ? 'all' : opt.id)}
            aria-pressed={active}
            className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
              active
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
