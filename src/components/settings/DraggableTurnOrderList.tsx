import { Check, ChevronDown, ChevronUp, GripVertical, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react';
import { memo } from 'react';
import { useTranslation } from '../../i18n';
import type { Player } from '../../types/monopoly';
import { PlayerAvatar } from '../PlayerAvatar';

interface DraggableOrderRowProps {
  playerId: string;
  player: Player;
  index: number;
  total: number;
  isCurrentTurn: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const DraggableOrderRow = memo(function DraggableOrderRow({
  playerId,
  player,
  index,
  total,
  isCurrentTurn,
  onMoveUp,
  onMoveDown,
}: DraggableOrderRowProps) {
  const { t } = useTranslation();
  const dragControls = useDragControls();
  const isFirst = index === 0;
  const isLast = index === total - 1;

  return (
    <Reorder.Item
      value={playerId}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{ scale: 1.02, zIndex: 20 }}
      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
      className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 select-none transition-colors ${
        isCurrentTurn
          ? 'bg-orange-50/80 dark:bg-orange-950/35 border-orange-300 dark:border-orange-700/80'
          : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <button
          type="button"
          onPointerDown={(e) => dragControls.start(e)}
          aria-label={t('settings.dragReorderAria', { name: player.name })}
          className="touch-none cursor-grab active:cursor-grabbing p-1.5 -ml-1 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <GripVertical size={17} />
        </button>

        <span
          className={`w-6 h-6 rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 tabular-nums ${
            isFirst
              ? 'bg-orange-600 text-white'
              : isLast
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          {index + 1}
        </span>

        <PlayerAvatar
          name={player.name}
          color={player.color}
          photoUrl={player.photoUrl}
          size="sm"
        />

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {player.name}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight">
            {isFirst && total > 1
              ? t('settings.rollsFirst')
              : isLast && total > 1
                ? t('settings.rollsLast')
                : total === 1
                  ? t('settings.onlyPlayer')
                  : t('settings.positionNum', { num: index + 1 })}
            {isCurrentTurn ? ` · ${t('settings.upNext')}` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={isFirst}
          onClick={onMoveUp}
          aria-label={t('settings.moveUpAria', { name: player.name })}
          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors"
        >
          <ChevronUp size={15} />
        </button>
        <button
          type="button"
          disabled={isLast}
          onClick={onMoveDown}
          aria-label={t('settings.moveDownAria', { name: player.name })}
          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors"
        >
          <ChevronDown size={15} />
        </button>
      </div>
    </Reorder.Item>
  );
});

interface DraggableTurnOrderListProps {
  draftOrderMode: 'free' | 'custom';
  setDraftOrderMode: (mode: 'free' | 'custom') => void;
  draftOrderIds: string[];
  setDraftOrderIds: (ids: string[]) => void;
  playerMap: Map<string, Player>;
  activeOrderRollerId: string | null;
  savingOrder: boolean;
  savedOrderDirty: boolean;
  orderSavedNotice: string | null;
  onSwitchToFreeRoll: () => void;
  onMoveItem: (idx: number, delta: -1 | 1) => void;
  onSaveOrder: (resetToFirst: boolean) => void;
}

export const DraggableTurnOrderList = memo(function DraggableTurnOrderList({
  draftOrderMode,
  setDraftOrderMode,
  draftOrderIds,
  setDraftOrderIds,
  playerMap,
  activeOrderRollerId,
  savingOrder,
  savedOrderDirty,
  orderSavedNotice,
  onSwitchToFreeRoll,
  onMoveItem,
  onSaveOrder,
}: DraggableTurnOrderListProps) {
  const { t } = useTranslation();

  return (
    <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
            {t('settings.playerRollOrder')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {draftOrderMode === 'free'
              ? t('settings.rollOrderFreeDesc')
              : t('settings.rollOrderCustomDesc')}
          </p>
        </div>

        <div
          role="group"
          aria-label={t('settings.rollOrderModeAria')}
          className="grid grid-cols-2 gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shrink-0 w-full sm:w-auto"
        >
          <button
            type="button"
            disabled={savingOrder}
            onClick={onSwitchToFreeRoll}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              draftOrderMode === 'free'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t('settings.noOrderFree')}
          </button>
          <button
            type="button"
            disabled={savingOrder}
            onClick={() => setDraftOrderMode('custom')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              draftOrderMode === 'custom'
                ? 'bg-orange-600 text-white'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t('settings.customOrder')}
          </button>
        </div>
      </div>

      {draftOrderMode === 'custom' && (
        <div className="space-y-3">
          <Reorder.Group
            axis="y"
            values={draftOrderIds}
            onReorder={setDraftOrderIds}
            className="space-y-2"
          >
            {draftOrderIds.map((pid, idx) => {
              const p = playerMap.get(pid);
              if (!p) return null;
              return (
                <DraggableOrderRow
                  key={pid}
                  playerId={pid}
                  player={p}
                  index={idx}
                  total={draftOrderIds.length}
                  isCurrentTurn={activeOrderRollerId === pid}
                  onMoveUp={() => onMoveItem(idx, -1)}
                  onMoveDown={() => onMoveItem(idx, 1)}
                />
              );
            })}
          </Reorder.Group>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
            <div className="min-h-[20px]">
              <AnimatePresence>
                {orderSavedNotice ? (
                  <motion.span
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                  >
                    <Check size={14} />
                    {orderSavedNotice}
                  </motion.span>
                ) : savedOrderDirty ? (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    {t('settings.unsavedOrderChanges')}
                  </span>
                ) : null}
              </AnimatePresence>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingOrder}
                onClick={() => onSaveOrder(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RotateCcw size={13} />
                {t('settings.saveAndStart1')}
              </button>
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={savingOrder}
                onClick={() => onSaveOrder(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Check size={14} />
                {savingOrder ? t('common.saving') : t('settings.saveOrder')}
              </motion.button>
            </div>
          </div>
        </div>
      )}

      {draftOrderMode === 'free' && orderSavedNotice && (
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <Check size={14} />
          {orderSavedNotice}
        </p>
      )}
    </div>
  );
});
