import { Check, Download, QrCode, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n';
import type { Player } from '../types/monopoly';
import { downloadPlayerQrPng, encodePlayerPaymentQr } from '../utils/qrPayment';
import { PlayerAvatar } from './PlayerAvatar';
import { QrCodeMatrix } from './QrCodeMatrix';

interface PlayerQrModalProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  player: Player;
}

export const PlayerQrModal = memo(function PlayerQrModal({ open, onClose, roomCode, player }: PlayerQrModalProps) {
  const { t } = useTranslation();
  const [savedPng, setSavedPng] = useState(false);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setSavedPng(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  const qrValue = encodePlayerPaymentQr(roomCode, player.id);

  const handleDownloadQr = async () => {
    const safeName = (player.name || 'player')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    await downloadPlayerQrPng(qrValue, `monivo-${roomCode}-${safeName || 'qr'}.png`);
    setSavedPng(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      savedTimerRef.current = null;
      setSavedPng(false);
    }, 2000);
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-5 lg:p-8"
          role="dialog"
          aria-modal="true"
          aria-labelledby="player-qr-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/50 dark:bg-black/65 backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="si-compact-modal relative z-10 w-full sm:max-w-md md:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl p-3.5 sm:p-6 pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:pb-6 max-h-[92dvh] overflow-y-auto"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-2 sm:hidden" />

            <div className="flex items-center justify-between gap-2.5 mb-2.5 sm:mb-5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-900 dark:bg-slate-800 text-white inline-flex items-center justify-center shrink-0">
                  <QrCode size={17} />
                </span>
                <div className="min-w-0">
                  <h2
                    id="player-qr-title"
                    className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate si-modal-title"
                  >
                    {t('qr.myQrTitle')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate si-modal-sub">
                    Monivo <span className="text-[#009E60] font-semibold">{t('common.byLazarus')}</span> ·{' '}
                    {t('qr.roomMeta', { code: roomCode })}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="min-w-[38px] min-h-[38px] sm:min-w-[44px] sm:min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label={t('qr.closeMyQrAria')}
              >
                <X size={19} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-6 items-stretch">
              {/* Right on desktop/tablet, Top-center on mobile (QR box stays pure white for scanner reliability) */}
              <div className="md:col-span-6 md:order-2 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-3 sm:p-5 flex flex-col items-center justify-center">
                <div className="p-2.5 sm:p-4 rounded-2xl bg-white border border-slate-200 dark:border-slate-700 shadow-xs">
                  <QrCodeMatrix
                    value={qrValue}
                    size={236}
                    className="w-[156px] h-[156px] sm:w-[220px] sm:h-[220px] md:w-[236px] md:h-[236px]"
                  />
                </div>
                <p className="mt-2 sm:mt-3 text-[11px] font-mono font-semibold tracking-wider text-slate-500 dark:text-slate-400">
                  {t('qr.scanToPayName', { name: player.name.toUpperCase() })}
                </p>
              </div>

              {/* Left on desktop/tablet, Bottom on mobile */}
              <div className="md:col-span-6 md:order-1 flex flex-col justify-between gap-2.5 sm:gap-4">
                <div className="space-y-2 sm:space-y-3.5">
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-2.5 sm:p-4 flex items-center gap-3">
                    <PlayerAvatar
                      name={player.name}
                      color={player.color}
                      photoUrl={player.photoUrl}
                      size="md"
                      isBanker={player.isBanker}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                        {player.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 si-modal-sub">
                        <span>{player.isBanker ? t('common.banker') : t('common.player')}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {roomCode}
                        </span>
                      </p>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-snug sm:leading-relaxed si-modal-sub">
                    {t('qr.instructionPrefix')}{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {t('money.sendMoney')}
                    </span>
                    {t('qr.instructionMid')}{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {t('money.scanQr')}
                    </span>
                    {t('qr.instructionSuffix')}
                  </p>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-1 gap-2 sm:gap-2.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleDownloadQr()}
                    className="min-h-[44px] sm:min-h-[48px] px-3 sm:px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors si-modal-btn"
                  >
                    {savedPng ? (
                      <>
                        <Check size={15} className="text-emerald-600 dark:text-emerald-400" />
                        <span>{t('qr.savedQr')}</span>
                      </>
                    ) : (
                      <>
                        <Download size={15} />
                        <span>{t('qr.saveQrImage')}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] sm:min-h-[48px] px-3 sm:px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm transition-colors si-modal-btn"
                  >
                    {t('common.done')}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
});
