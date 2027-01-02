import { Download, FileJson, RotateCcw, Upload } from 'lucide-react';
import { memo, type ChangeEvent, type RefObject } from 'react';
import { MONOPOLY_GLOBAL_SPACES } from '../../config/monopolyBoardConfig';
import { useTranslation } from '../../i18n';
import type { DevelopmentLabels } from '../../utils/format';

interface BoardThemeImportCardProps {
  activeBoardName: string;
  activeThemeName: string;
  currency: string;
  activeCurrencyCode: string;
  activeChanceDeckName: string;
  activeChestDeckName: string;
  chanceCardCount: number;
  chestCardCount: number;
  devLabels: DevelopmentLabels;
  importFileInputRef: RefObject<HTMLInputElement | null>;
  onImportFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onDownloadTemplate: () => void;
  onExportCurrentBoard: () => void;
  onOpenResetConfirm: () => void;
}

export const BoardThemeImportCard = memo(function BoardThemeImportCard({
  activeBoardName,
  activeThemeName,
  currency,
  activeCurrencyCode,
  activeChanceDeckName,
  activeChestDeckName,
  chanceCardCount,
  chestCardCount,
  devLabels,
  importFileInputRef,
  onImportFileChange,
  onDownloadTemplate,
  onExportCurrentBoard,
  onOpenResetConfirm,
}: BoardThemeImportCardProps) {
  const { t } = useTranslation();

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
            <FileJson size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
              {t('settings.boardSetupTitle')}
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {t('settings.boardSetupDesc')}
            </p>
          </div>
        </div>

        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-900/70 text-xs font-semibold text-emerald-800 dark:text-emerald-300 self-start shrink-0">
          {activeBoardName} · {activeThemeName}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t('settings.currencyLabel')}
          </p>
          <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
            {currency} ({activeCurrencyCode})
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t('settings.boardTilesLabel')}
          </p>
          <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
            {t('settings.tilesCount', { count: MONOPOLY_GLOBAL_SPACES.length })}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
            {activeChanceDeckName}
          </p>
          <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
            {t('settings.cardsCount', { count: chanceCardCount })}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
            {activeChestDeckName}
          </p>
          <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
            {t('settings.cardsCount', { count: chestCardCount })}
          </p>
        </div>
      </div>

      {(devLabels.hasCustomUnit || devLabels.hasCustomMajor) && (
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-500 dark:text-slate-400">
            Developments
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {devLabels.unitSingular} / {devLabels.unitPlural} &amp; {devLabels.majorSingular} / {devLabels.majorPlural}
          </span>
        </div>
      )}

      <input
        ref={importFileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={onImportFileChange}
        className="hidden"
        aria-label={t('settings.importBoardAria')}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
        <button
          type="button"
          onClick={onDownloadTemplate}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <FileJson size={16} className="text-blue-600 dark:text-blue-400 shrink-0" />
          {t('settings.downloadTemplate')}
        </button>
        <button
          type="button"
          onClick={onExportCurrentBoard}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Download size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          {t('settings.exportBoard')}
        </button>
        <button
          type="button"
          onClick={() => importFileInputRef.current?.click()}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Upload size={16} className="shrink-0" />
          {t('settings.importBoardSetup')}
        </button>
        <button
          type="button"
          onClick={onOpenResetConfirm}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/35 hover:bg-amber-100/80 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <RotateCcw size={15} className="shrink-0" />
          {t('settings.resetToDefault')}
        </button>
      </div>
    </section>
  );
});
