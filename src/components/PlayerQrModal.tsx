import { QrCode, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Player } from '../types/monopoly';
import { encodePlayerPaymentQr } from '../utils/qrPayment';
import { PlayerAvatar } from './PlayerAvatar';
import { QrCodeMatrix } from './QrCodeMatrix';

interface PlayerQrModalProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  player: Player;
}

export function PlayerQrModal({ open, onClose, roomCode, player }: PlayerQrModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  const qrValue = encodePlayerPaymentQr(roomCode, player.id);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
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
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 shadow-2xl p-5 sm:p-6 pb-6 pb-safe"
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-3 sm:hidden" />

            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-slate-900 text-white inline-flex items-center justify-center shrink-0">
                  <QrCode size={18} />
                </span>
                <div className="min-w-0">
                  <h2
                    id="player-qr-title"
                    className="font-display font-bold text-base sm:text-lg text-slate-900 truncate"
                  >
                    My Payment QR
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    Scan to pay {player.name}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
                aria-label="Close payment QR"
              >
                <X size={20} />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex flex-col items-center text-center gap-4">
              <div className="flex items-center gap-3 w-full text-left">
                <PlayerAvatar
                  name={player.name}
                  color={player.color}
                  photoUrl={player.photoUrl}
                  size="md"
                  isBanker={player.isBanker}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {player.name}
                  </p>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <span>{player.isBanker ? 'Banker' : 'Player'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-slate-700">
                      Room {roomCode}
                    </span>
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <QrCodeMatrix value={qrValue} size={216} className="w-[200px] h-[200px] sm:w-[220px] sm:h-[220px]" />
              </div>

              <p className="text-xs text-slate-500 leading-relaxed max-w-[26ch]">
                Have another player tap Scan QR in Send Money and enter the amount to pay you.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition-colors"
            >
              Done
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
