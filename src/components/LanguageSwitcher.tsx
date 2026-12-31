import { motion } from 'motion/react';
import { useId } from 'react';
import { useTranslation, type AppLanguage } from '../i18n';

interface LanguageSwitcherProps {
  compact?: boolean;
  className?: string;
}

const OPTIONS: { code: AppLanguage; label: string; ariaLabel: string }[] = [
  { code: 'en', label: 'EN', ariaLabel: 'English' },
  { code: 'si', label: 'සිං', ariaLabel: 'සිංහල (Sinhala)' },
];

export function LanguageSwitcher({ compact = false, className = '' }: LanguageSwitcherProps) {
  const { lang, setLanguage, t } = useTranslation();
  const pillId = useId();

  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={`inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 shrink-0 ${className}`}
    >
      {OPTIONS.map((option) => {
        const active = lang === option.code;
        return (
          <button
            key={option.code}
            type="button"
            onClick={() => setLanguage(option.code)}
            aria-pressed={active}
            aria-label={option.ariaLabel}
            title={option.ariaLabel}
            className={`relative rounded-md font-semibold transition-colors cursor-pointer select-none whitespace-nowrap ${
              compact ? 'px-2 py-1 text-[11px] min-h-[26px]' : 'px-2.5 py-1 text-xs min-h-[30px]'
            } ${
              active
                ? 'text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            } ${option.code === 'si' ? 'font-sinhala leading-none' : ''}`}
          >
            {active && (
              <motion.span
                layoutId={`lang-pill-${pillId}`}
                transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                className="absolute inset-0 rounded-md bg-[#009E60] shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center">
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
