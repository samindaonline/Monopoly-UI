import { Dices, Globe, Moon, Sliders, Sun, Volume2, VolumeX } from 'lucide-react';
import { motion } from 'motion/react';
import { memo } from 'react';
import { useTranslation } from '../../i18n';
import type { DiceDesign, ThemeMode } from '../../store/slices/uiSlice';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { ModernSelect } from '../ModernSelect';

interface DeviceSettingsCardProps {
  theme: ThemeMode;
  soundEnabled: boolean;
  diceDesign: DiceDesign;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeDiceDesign: (design: DiceDesign) => void;
  onToggleSound: () => void;
}

export const DeviceSettingsCard = memo(function DeviceSettingsCard({
  theme,
  soundEnabled,
  diceDesign,
  onChangeTheme,
  onChangeDiceDesign,
  onToggleSound,
}: DeviceSettingsCardProps) {
  const { t } = useTranslation();

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-blue-600 text-white inline-flex items-center justify-center shrink-0">
          <Sliders size={19} />
        </span>
        <div>
          <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
            {t('settings.deviceTitle')}
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {t('settings.deviceDesc')}
          </p>
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <div className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('settings.appearance')}
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {t('settings.themeDesc')}
            </p>
          </div>

          <div
            role="group"
            aria-label={t('settings.themeModeAria')}
            className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0 w-full sm:w-52"
          >
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              aria-pressed={theme === 'light'}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sun size={15} />
              <span>{t('common.light')}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                theme === 'dark'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Moon size={15} />
              <span>{t('common.dark')}</span>
            </button>
          </div>
        </div>

        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
              <Globe size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('settings.languageLabel')}
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {t('settings.languageDesc')}
              </p>
            </div>
          </div>

          <div className="shrink-0 self-start sm:self-center">
            <LanguageSwitcher />
          </div>
        </div>

        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 inline-flex items-center justify-center shrink-0">
              <Dices size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('settings.diceDesignLabel')}
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {t('settings.diceDesignDesc')}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-56 shrink-0">
            <ModernSelect
              size="sm"
              align="right"
              sheetTitle={t('settings.diceDesignLabel')}
              value={diceDesign}
              onChange={(val) => onChangeDiceDesign(val as DiceDesign)}
              options={[
                {
                  value: 'rotating_numbers',
                  label: t('settings.diceDesignRotating'),
                  sublabel: t('settings.diceDesignRotatingDesc'),
                },
                {
                  value: 'classic_2d',
                  label: t('settings.diceDesignClassic'),
                  sublabel: t('settings.diceDesignClassicDesc'),
                },
              ]}
            />
          </div>
        </div>

        <div className="pt-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition-colors ${
                soundEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('settings.soundLabel')}
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {t('settings.soundDesc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            aria-label={soundEnabled ? t('settings.muteSoundsAria') : t('settings.enableSoundsAria')}
            onClick={onToggleSound}
            className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              soundEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 500, damping: 32 }}
              className={`block h-6 w-6 rounded-full bg-white shadow-xs ${
                soundEnabled ? 'ml-6' : 'ml-0'
              }`}
            />
          </button>
        </div>
      </div>
    </section>
  );
});
