import { Check, Dices, Flag, Unlock } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo } from 'react';
import { useTranslation } from '../../i18n';
import { MAX_JAIL_ATTEMPTS, type Player } from '../../types/monopoly';
import { clampJailAttempts, formatMoney } from '../../utils/format';
import { PlayerAvatar } from '../PlayerAvatar';

interface BankerPlayerRowProps {
  player: Player;
  isCurrentPlayer: boolean;
  currency: string;
  passGoAmount: number;
  jailBailFine: number;
  onPassGo: (playerId: string) => void;
  onOpenManage: (player: Player) => void;
  onToggleJail: (player: Player) => void;
  onMarkJailAttempt: (player: Player, markIndex: number) => void;
}

export const BankerPlayerRow = memo(function BankerPlayerRow({
  player,
  isCurrentPlayer,
  currency,
  passGoAmount,
  jailBailFine,
  onPassGo,
  onOpenManage,
  onToggleJail,
  onMarkJailAttempt,
}: BankerPlayerRowProps) {
  const { t } = useTranslation();
  const inJail = Boolean(player.inJail);
  const jailAttempts = clampJailAttempts(player.jailAttempts);
  const allAttemptsUsed = inJail && jailAttempts >= MAX_JAIL_ATTEMPTS;

  return (
    <div
      className={`p-4 sm:px-5 space-y-3 transition-colors ${
        inJail ? 'bg-amber-50/55 dark:bg-amber-950/20' : ''
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <PlayerAvatar
            name={player.name}
            color={player.color}
            photoUrl={player.photoUrl}
            size="md"
            isBanker={player.isBanker}
          />
          <div className="min-w-0">
            <p className="font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
              {player.name}
              {isCurrentPlayer ? ` (${t('common.you')})` : ''}
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {player.isBanker ? t('common.banker') : t('common.player')}
              {inJail ? (
                <span
                  className={`font-semibold ${
                    allAttemptsUsed
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {` · ${t('common.inJail')} (${jailAttempts}/${MAX_JAIL_ATTEMPTS})`}
                </span>
              ) : (
                ''
              )}
              {(player.jailFreeCards ?? 0) > 0
                ? ` · ${player.jailFreeCards} ${
                    player.jailFreeCards === 1
                      ? t('bank.escapeCardSingle')
                      : t('bank.escapeCardPlural')
                  }`
                : ''}
              {player.isBankrupt ? ` · ${t('common.bankrupt')}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center justify-end gap-2">
          <motion.button
            whileTap={{ scale: 0.95 }}
            type="button"
            onClick={() => onPassGo(player.id)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-num font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Flag size={14} />
            +{formatMoney(passGoAmount, currency)}
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.95 }}
            type="button"
            onClick={() => onOpenManage(player)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm inline-flex items-center justify-center transition-colors whitespace-nowrap shrink-0"
          >
            {t('bank.manage')}
          </motion.button>
        </div>
      </div>

      {/* Inline Jail 3-Dice Marks & Release Without Fine */}
      <AnimatePresence initial={false}>
        {inJail && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -4 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-2.5 border-t border-amber-200/70 dark:border-amber-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 whitespace-nowrap">
                  <Dices
                    size={14}
                    className={
                      allAttemptsUsed
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }
                  />
                  <span>{t('bank.diceTries')}</span>
                </span>

                <div
                  className="flex items-center gap-2"
                  role="group"
                  aria-label={t('bank.diceTries')}
                >
                  {[1, 2, 3].map((mark) => {
                    const marked = jailAttempts >= mark;
                    return (
                      <motion.button
                        key={mark}
                        type="button"
                        whileTap={{ scale: 0.9 }}
                        onClick={() => onMarkJailAttempt(player, mark)}
                        aria-pressed={marked}
                        aria-label={t('bank.markDiceAttemptAria', {
                          mark,
                          name: player.name,
                        })}
                        className={`min-h-[40px] min-w-[44px] px-2.5 rounded-xl border text-xs font-num font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                          marked
                            ? allAttemptsUsed
                              ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                              : 'bg-amber-500 border-amber-500 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 border-amber-300/90 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40'
                        }`}
                      >
                        {marked ? <Check size={13} strokeWidth={3} /> : null}
                        <span>{mark}</span>
                      </motion.button>
                    );
                  })}
                </div>

                <span
                  className={`text-[11px] font-semibold font-num ${
                    allAttemptsUsed
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-700/80 dark:text-amber-300/80'
                  }`}
                >
                  {allAttemptsUsed
                    ? t('bank.fineDue', { amount: formatMoney(jailBailFine, currency) })
                    : t('bank.bailLabel', { amount: formatMoney(jailBailFine, currency) })}
                </span>
              </div>

              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={() => onToggleJail(player)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Unlock size={14} />
                {t('bank.releaseNoFine')}
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
