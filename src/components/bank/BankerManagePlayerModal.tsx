import { Check, Dices, KeyRound, Lock, Unlock, UserX, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo } from 'react';
import { roomService } from '../../firebase/roomService';
import { useTranslation } from '../../i18n';
import { MAX_JAIL_ATTEMPTS, type Player } from '../../types/monopoly';
import { clampJailAttempts, formatMoney } from '../../utils/format';
import { PlayerAvatar } from '../PlayerAvatar';

interface BankerManagePlayerModalProps {
  managedPlayer: Player | null;
  currentPlayerId: string | null;
  ownerUid: string | null;
  currency: string;
  jailBailFine: number;
  adjustBalanceInput: string;
  setAdjustBalanceInput: (value: string) => void;
  onClose: () => void;
  onToggleJail: (player: Player) => void;
  onMarkJailAttempt: (player: Player, markIndex: number) => void;
}

export const BankerManagePlayerModal = memo(function BankerManagePlayerModal({
  managedPlayer,
  currentPlayerId,
  ownerUid,
  currency,
  jailBailFine,
  adjustBalanceInput,
  setAdjustBalanceInput,
  onClose,
  onToggleJail,
  onMarkJailAttempt,
}: BankerManagePlayerModalProps) {
  const { t } = useTranslation();

  return (
    <AnimatePresence>
      {managedPlayer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <PlayerAvatar
                  name={managedPlayer.name}
                  color={managedPlayer.color}
                  photoUrl={managedPlayer.photoUrl}
                  size="md"
                  isBanker={managedPlayer.isBanker}
                />
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 truncate">
                    {managedPlayer.name}
                  </h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    {managedPlayer.isBanker ? t('common.banker') : t('common.player')}
                    {managedPlayer.inJail
                      ? ` · ${t('common.inJail')} (${clampJailAttempts(managedPlayer.jailAttempts)}/${MAX_JAIL_ATTEMPTS})`
                      : ''}
                    {managedPlayer.id === currentPlayerId && (
                      <>
                        {' · '}
                        <span className="font-num font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatMoney(managedPlayer.balance ?? 0, currency)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={t('common.close')}
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (adjustBalanceInput === '') return;
                void roomService
                  .managePlayer({
                    targetPlayerId: managedPlayer.id,
                    action: 'set_balance',
                    amount: Math.max(0, Number(adjustBalanceInput) || 0),
                  })
                  .catch(() => {});
                onClose();
              }}
              className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800"
            >
              <label
                className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
                htmlFor="adjust-balance"
              >
                {t('bank.setBalance')}
              </label>
              <div className="flex gap-2">
                <input
                  id="adjust-balance"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={adjustBalanceInput}
                  onChange={(e) => setAdjustBalanceInput(e.target.value)}
                  placeholder={t('bank.enterAmount')}
                  className="flex-1 min-h-[44px] px-3.5 py-2 text-lg font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="submit"
                  disabled={adjustBalanceInput === ''}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-colors"
                >
                  {t('bank.apply')}
                </button>
              </div>
            </form>

            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              {managedPlayer.inJail ? (
                <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/25 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      <Dices size={15} />
                      {t('bank.diceRollMarks')}
                    </span>
                    <span className="font-num text-xs font-semibold text-amber-700 dark:text-amber-300">
                      {t('bank.bailLabel', { amount: formatMoney(jailBailFine, currency) })}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[1, 2, 3].map((mark) => {
                      const attempts = clampJailAttempts(managedPlayer.jailAttempts);
                      const marked = attempts >= mark;
                      const allUsed = attempts >= MAX_JAIL_ATTEMPTS;
                      return (
                        <motion.button
                          key={mark}
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          onClick={() => onMarkJailAttempt(managedPlayer, mark)}
                          aria-pressed={marked}
                          className={`min-h-[44px] rounded-xl border text-xs font-num font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                            marked
                              ? allUsed
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'bg-amber-500 border-amber-500 text-white'
                              : 'bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40'
                          }`}
                        >
                          {marked ? <Check size={13} strokeWidth={3} /> : null}
                          <span>{t('bank.tryMark', { mark })}</span>
                        </motion.button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleJail(managedPlayer);
                      onClose();
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Unlock size={16} />
                    {t('bank.releaseFromJailNoFine')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onToggleJail(managedPlayer);
                    onClose();
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-sm font-semibold inline-flex items-center gap-2.5 transition-colors"
                >
                  <Lock size={17} />
                  {t('bank.sendToJail')}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  void roomService
                    .managePlayer({
                      targetPlayerId: managedPlayer.id,
                      action: 'grant_jail_free_card',
                    })
                    .catch(() => {});
                  onClose();
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-between gap-2.5 transition-colors"
              >
                <span className="inline-flex items-center gap-2.5">
                  <KeyRound size={17} className="text-amber-500" />
                  {t('bank.grantJailFreeCard')}
                </span>
                {(managedPlayer.jailFreeCards ?? 0) > 0 && (
                  <span className="font-num text-xs font-bold text-amber-600 dark:text-amber-400">
                    {t('bank.heldCount', { count: managedPlayer.jailFreeCards ?? 0 })}
                  </span>
                )}
              </button>

              <p className="px-3 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t('bank.selfBankruptcyRule')}
              </p>

              {!managedPlayer.isBanker && managedPlayer.id !== ownerUid && (
                <button
                  type="button"
                  onClick={() => {
                    void roomService
                      .managePlayer({
                        targetPlayerId: managedPlayer.id,
                        action: 'remove_player',
                      })
                      .catch(() => {});
                    onClose();
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-sm font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-2.5 transition-colors"
                >
                  <UserX size={17} />
                  {t('bank.kickPlayer')}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
});
