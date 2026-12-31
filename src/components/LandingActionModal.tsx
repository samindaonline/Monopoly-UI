import { Building2, Home, Landmark, ReceiptText, Wallet, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  MONOPOLY_GLOBAL_SPACES,
  getDeedColorHex,
  getDeedHeaderText,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import type { PendingLandingAction } from '../types/monopoly';
import { formatMoney } from '../utils/format';

interface LandingActionModalProps {
  action: PendingLandingAction | null;
  open: boolean;
  onMinimize: () => void;
  onPay: () => Promise<void>;
  paying?: boolean;
}

export function LandingActionModal({
  action,
  open,
  onMinimize,
  onPay,
  paying = false,
}: LandingActionModalProps) {
  const { t } = useTranslation();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const currency = room.settings?.currencySymbol || '$';
  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId);
  const myBalance = Math.max(0, Math.round(Number(currentPlayer?.balance ?? 0)));

  const space = action ? MONOPOLY_GLOBAL_SPACES[action.spaceIndex] : null;
  const deed =
    action && action.type === 'rent' && space?.defaultDeed
      ? resolveSpaceDeed(space, spaceOverrides[action.spaceIndex])
      : null;

  const isTax = action?.type === 'tax';
  const headerBg = deed ? getDeedColorHex(deed) : '#1E293B';
  const headerText = deed ? getDeedHeaderText(deed) : '#FFFFFF';
  const canAfford = action ? myBalance >= action.amount : true;
  const shortfall = action ? Math.max(0, action.amount - myBalance) : 0;

  return (
    <AnimatePresence>
      {open && action && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isTax ? t('landing.taxDue') : t('landing.rentDue')}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
            onClick={onMinimize}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 12 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="relative z-10 w-full max-w-sm rounded-2xl border-2 border-slate-900/15 dark:border-slate-700 bg-[#FAF9F5] dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            {/* Outer authentic Title Deed / Bank Tax frame */}
            <div className="p-2.5">
              <div className="rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
                <div
                  className="px-4 py-3.5 flex items-start justify-between gap-2"
                  style={
                    isTax
                      ? undefined
                      : { backgroundColor: headerBg, color: headerText }
                  }
                >
                  {isTax ? (
                    <div className="flex items-center gap-2.5 min-w-0 text-slate-900 dark:text-slate-100">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <ReceiptText size={20} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">
                          {t('landing.bankAssessment')}
                        </p>
                        <h2 className="font-display font-extrabold text-lg leading-tight truncate">
                          {action.propertyName}
                        </h2>
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0 text-center flex-1 pl-7">
                      <p className="text-[10px] font-bold uppercase tracking-[0.22em] opacity-85">
                        {t('landing.titleDeedRentDue')}
                      </p>
                      <h2 className="font-display font-extrabold text-lg leading-tight truncate mt-0.5">
                        {action.propertyName}
                      </h2>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onMinimize}
                    className={`min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg shrink-0 transition-colors ${
                      isTax
                        ? 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'hover:bg-black/15'
                    }`}
                    aria-label={t('landing.minimizePopupAria')}
                    title={t('landing.minimizePopupTitle')}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="p-4 sm:p-5 space-y-4 text-center">
                  {!isTax && action.ownerName && (
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('landing.ownedBy', { name: action.ownerName })}
                      </p>
                      {deed && (
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1.5">
                          {deed.hasHotel ? (
                            <>
                              <Building2 size={13} className="text-rose-500" /> {t('landing.hotelOnProperty')}
                            </>
                          ) : deed.houses > 0 ? (
                            <>
                              <Home size={13} className="text-emerald-600" />{' '}
                              {t('landing.housesBuilt', {
                                count: deed.houses,
                                unit: deed.houses === 1 ? t('landing.houseSingle') : t('landing.housePlural'),
                              })}
                            </>
                          ) : (
                            t('landing.currentRentDue')
                          )}
                        </p>
                      )}
                    </div>
                  )}

                  {isTax && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {t('landing.taxInstruction')}
                    </p>
                  )}

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                      {t('landing.amountOwed')}
                    </p>
                    <p className="font-num font-extrabold text-2xl sm:text-3xl text-slate-900 dark:text-slate-100">
                      {formatMoney(action.amount, currency)}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                      <Wallet size={12} />
                      {t('landing.yourBalance', { amount: formatMoney(myBalance, currency) })}
                    </p>
                  </div>

                  {!canAfford && (
                    <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {t('landing.shortByHint', { amount: formatMoney(shortfall, currency) })}
                    </p>
                  )}

                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    disabled={paying}
                    onClick={() => void onPay()}
                    className={`w-full min-h-[48px] px-5 rounded-xl font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors ${
                      canAfford
                        ? isTax
                          ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-rose-600 hover:bg-rose-700 text-white'
                    }`}
                  >
                    {isTax ? <Landmark size={16} /> : <Wallet size={16} />}
                    {paying
                      ? t('landing.processing')
                      : !canAfford
                        ? t('landing.raiseFundsToPay')
                        : isTax
                          ? t('landing.payTaxToBank', { amount: formatMoney(action.amount, currency) })
                          : t('landing.payRent', { amount: formatMoney(action.amount, currency) })}
                  </motion.button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
