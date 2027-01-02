import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from '../../i18n';

interface BoardZoomToolbarProps {
  zoom: number;
  minZoom: number;
  maxZoom: number;
  zoomPercent: number;
  isDefaultZoom: boolean;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onZoomReset: () => void;
}

export const BoardZoomToolbar = memo(function BoardZoomToolbar({
  zoom,
  minZoom,
  maxZoom,
  zoomPercent,
  isDefaultZoom,
  onZoomOut,
  onZoomIn,
  onZoomReset,
}: BoardZoomToolbarProps) {
  const { t } = useTranslation();

  return (
    <div className="absolute bottom-1.5 inset-x-2 sm:bottom-2 sm:inset-x-3 z-20 flex items-center justify-end gap-2 pointer-events-none">
      <div
        role="toolbar"
        aria-label={t('board.zoomToolbarAria')}
        className="pointer-events-auto select-none inline-flex items-center gap-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-0.5"
      >
        <button
          type="button"
          onClick={onZoomOut}
          disabled={zoom <= minZoom}
          aria-label={t('board.zoomOut')}
          title={zoom <= minZoom ? t('board.zoomMinTitle') : t('board.zoomOut')}
          className="min-w-[36px] min-h-[36px] w-9 h-9 inline-flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:active:scale-100 transition-[background-color,color,opacity,transform] duration-150 will-change-transform"
        >
          <ZoomOut size={15} />
        </button>

        <button
          type="button"
          onClick={onZoomReset}
          disabled={isDefaultZoom}
          aria-label={
            isDefaultZoom
              ? t('board.zoomResetAriaCur', { pct: zoomPercent })
              : t('board.zoomResetAriaFrom', { pct: zoomPercent })
          }
          title={isDefaultZoom ? t('board.zoomFittedTitle') : t('board.zoomResetTitle')}
          className={`min-w-[50px] min-h-[36px] h-9 px-2 inline-flex items-center justify-center rounded-full text-[11px] font-num tabular-nums font-bold transition-[background-color,color,opacity,transform] duration-150 will-change-transform active:scale-95 disabled:active:scale-100 ${
            isDefaultZoom
              ? 'text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/80 cursor-default'
              : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/70'
          }`}
        >
          {zoomPercent}%
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          disabled={zoom >= maxZoom}
          aria-label={t('board.zoomIn')}
          title={zoom >= maxZoom ? t('board.zoomMaxTitle') : t('board.zoomIn')}
          className="min-w-[36px] min-h-[36px] w-9 h-9 inline-flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:active:scale-100 transition-[background-color,color,opacity,transform] duration-150 will-change-transform"
        >
          <ZoomIn size={15} />
        </button>

        <span aria-hidden="true" className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={onZoomReset}
          disabled={isDefaultZoom}
          aria-label={t('board.zoomResetAria100')}
          title={isDefaultZoom ? t('board.zoomAlready100') : t('board.zoomResetAria100')}
          className="min-w-[36px] min-h-[36px] w-9 h-9 inline-flex items-center justify-center rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 active:scale-95 disabled:text-slate-400 dark:disabled:text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:active:scale-100 transition-[background-color,color,opacity,transform] duration-150 will-change-transform"
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
  );
});
