import { Check, Palette, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, type FormEvent } from 'react';
import { useTranslation } from '../../i18n';
import {
  BOARD_THEME_PRESETS,
  DEFAULT_BOARD_ACCENT_COLOR,
  DEFAULT_BOARD_EDITION,
  DEFAULT_BOARD_NAME,
  DEFAULT_BOARD_SURFACE_COLOR,
  DEFAULT_CHANCE_DECK_NAME,
  DEFAULT_CHEST_DECK_NAME,
  DEFAULT_NEWSPAPER_NAME,
} from '../../utils/boardSetupSchema';

interface BoardBrandingCardProps {
  draftBoardName: string;
  setDraftBoardName: (val: string) => void;
  draftEdition: string;
  setDraftEdition: (val: string) => void;
  draftNewspaperName: string;
  setDraftNewspaperName: (val: string) => void;
  draftChanceDeckName: string;
  setDraftChanceDeckName: (val: string) => void;
  draftCommunityChestDeckName: string;
  setDraftCommunityChestDeckName: (val: string) => void;
  draftAccentColor: string;
  setDraftAccentColor: (val: string) => void;
  draftSurfaceColor: string;
  setDraftSurfaceColor: (val: string) => void;
  savingBranding: boolean;
  brandingSavedNotice: boolean;
  onSaveBranding: (e: FormEvent) => void;
}

export const BoardBrandingCard = memo(function BoardBrandingCard({
  draftBoardName,
  setDraftBoardName,
  draftEdition,
  setDraftEdition,
  draftNewspaperName,
  setDraftNewspaperName,
  draftChanceDeckName,
  setDraftChanceDeckName,
  draftCommunityChestDeckName,
  setDraftCommunityChestDeckName,
  draftAccentColor,
  setDraftAccentColor,
  draftSurfaceColor,
  setDraftSurfaceColor,
  savingBranding,
  brandingSavedNotice,
  onSaveBranding,
}: BoardBrandingCardProps) {
  const { t } = useTranslation();

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span
            style={{ backgroundColor: draftAccentColor }}
            className="w-10 h-10 rounded-xl text-white inline-flex items-center justify-center shrink-0 transition-colors"
          >
            <Palette size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
              {t('settings.brandingTitle')}
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {t('settings.brandingDesc')}
            </p>
          </div>
        </div>
      </div>

      {/* Live Center Mini Preview */}
      <div
        style={{ backgroundColor: draftSurfaceColor }}
        className="relative rounded-2xl border border-slate-200/90 dark:border-slate-700 px-4 py-5 flex flex-col items-center justify-center text-center gap-1.5 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden dark:block bg-slate-950/88"
        />
        <span className="relative z-10 font-display font-extrabold text-lg sm:text-xl tracking-[0.16em] text-slate-900 dark:text-white uppercase break-words max-w-full leading-none">
          {draftBoardName.trim() || DEFAULT_BOARD_NAME}
        </span>
        <span
          aria-hidden="true"
          style={{ backgroundColor: draftAccentColor }}
          className="relative z-10 h-[3px] w-12 rounded-full transition-colors"
        />
        <span className="relative z-10 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-300 leading-none truncate max-w-full">
          {draftEdition.trim() || DEFAULT_BOARD_EDITION}
        </span>
      </div>

      <form onSubmit={onSaveBranding} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="settings-board-name"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
            >
              {t('settings.boardTitleLabel')}
            </label>
            <input
              id="settings-board-name"
              type="text"
              maxLength={32}
              value={draftBoardName}
              onChange={(e) => setDraftBoardName(e.target.value)}
              placeholder="MONOPOLY"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-display font-bold uppercase tracking-wider bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="settings-board-edition"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
            >
              {t('settings.editionLabel')}
            </label>
            <input
              id="settings-board-edition"
              type="text"
              maxLength={36}
              value={draftEdition}
              onChange={(e) => setDraftEdition(e.target.value)}
              placeholder="Global Edition"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="settings-newspaper-name"
            className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
          >
            {t('settings.newspaperMastheadLabel')}
          </label>
          <input
            id="settings-newspaper-name"
            type="text"
            maxLength={48}
            value={draftNewspaperName}
            onChange={(e) => setDraftNewspaperName(e.target.value)}
            placeholder={DEFAULT_NEWSPAPER_NAME}
            className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="settings-chance-deck-name"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
            >
              {t('settings.chanceDeckNameLabel')}
            </label>
            <input
              id="settings-chance-deck-name"
              type="text"
              maxLength={40}
              value={draftChanceDeckName}
              onChange={(e) => setDraftChanceDeckName(e.target.value)}
              placeholder={DEFAULT_CHANCE_DECK_NAME}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="settings-chest-deck-name"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
            >
              {t('settings.chestDeckNameLabel')}
            </label>
            <input
              id="settings-chest-deck-name"
              type="text"
              maxLength={40}
              value={draftCommunityChestDeckName}
              onChange={(e) => setDraftCommunityChestDeckName(e.target.value)}
              placeholder={DEFAULT_CHEST_DECK_NAME}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t('settings.themePresetsLabel')}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {BOARD_THEME_PRESETS.map((preset) => {
              const active =
                draftAccentColor.toUpperCase() === preset.accentColor.toUpperCase() &&
                draftSurfaceColor.toUpperCase() === preset.surfaceColor.toUpperCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setDraftAccentColor(preset.accentColor);
                    setDraftSurfaceColor(preset.surfaceColor);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                    active
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="flex items-center shrink-0">
                    <span
                      className="w-4 h-4 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.accentColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 -ml-1.5"
                      style={{ backgroundColor: preset.surfaceColor }}
                    />
                  </span>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 cursor-pointer">
            <span className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t('settings.accentColorLabel')}
              </span>
              <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                {draftAccentColor}
              </span>
            </span>
            <input
              type="color"
              aria-label={t('settings.accentColorAria')}
              value={draftAccentColor}
              onChange={(e) => setDraftAccentColor(e.target.value.toUpperCase())}
              className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 cursor-pointer">
            <span className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t('settings.surfaceColorLabel')}
              </span>
              <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                {draftSurfaceColor}
              </span>
            </span>
            <input
              type="color"
              aria-label={t('settings.surfaceColorAria')}
              value={draftSurfaceColor}
              onChange={(e) => setDraftSurfaceColor(e.target.value.toUpperCase())}
              className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftBoardName(DEFAULT_BOARD_NAME);
                setDraftEdition(DEFAULT_BOARD_EDITION);
                setDraftNewspaperName(DEFAULT_NEWSPAPER_NAME);
                setDraftChanceDeckName(DEFAULT_CHANCE_DECK_NAME);
                setDraftCommunityChestDeckName(DEFAULT_CHEST_DECK_NAME);
                setDraftAccentColor(DEFAULT_BOARD_ACCENT_COLOR);
                setDraftSurfaceColor(DEFAULT_BOARD_SURFACE_COLOR);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw size={13} />
              {t('settings.resetDefaults')}
            </button>
            <AnimatePresence>
              {brandingSavedNotice && (
                <motion.span
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                >
                  <Check size={14} />
                  {t('settings.savedBadge')}
                </motion.span>
              )}
            </AnimatePresence>
          </div>

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={savingBranding}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
          >
            {savingBranding ? t('common.saving') : t('settings.saveBranding')}
          </motion.button>
        </div>
      </form>
    </section>
  );
});
