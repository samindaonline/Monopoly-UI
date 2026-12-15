import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  ImageUp,
  RotateCcw,
  ScanLine,
  Send,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { roomService } from '../firebase/roomService';
import type { Player } from '../types/monopoly';
import { formatMoney } from '../utils/format';
import { decodeQrFromImageFile, parsePlayerPaymentQr } from '../utils/qrPayment';
import { playClauseMarked, playErrorTone } from '../utils/soundEffects';
import { PlayerAvatar } from './PlayerAvatar';

const QUICK_CHIPS = [10, 50, 100, 200, 500];

interface QrScanPayModalProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  currency: string;
  currentPlayer: Player;
  players: Player[];
  initialAmount: string;
  onPaymentSuccess: (recipientId: string) => void;
}

type CameraStatus = 'initializing' | 'scanning' | 'permission_denied' | 'unavailable';

export function QrScanPayModal({
  open,
  onClose,
  roomCode,
  currency,
  currentPlayer,
  players,
  initialAmount,
  onPaymentSuccess,
}: QrScanPayModalProps) {
  const [step, setStep] = useState<'scan' | 'confirm'>('scan');
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('initializing');
  const [scanError, setScanError] = useState<string | null>(null);
  const [decodingImage, setDecodingImage] = useState(false);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);

  const [targetPlayer, setTargetPlayer] = useState<Player | null>(null);
  const [confirmAmount, setConfirmAmount] = useState<string>('');
  const [confirmNote, setConfirmNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastInvalidScanRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });

  const myBalance = currentPlayer.balance ?? 0;

  const stopCameraTracks = useCallback(() => {
    const video = videoRef.current;
    if (video && video.srcObject) {
      const stream = video.srcObject as MediaStream;
      for (const track of stream.getTracks()) {
        track.stop();
      }
      video.srcObject = null;
    }
  }, []);

  const handleDecodedString = useCallback(
    (rawText: string) => {
      const now = Date.now();
      const parsed = parsePlayerPaymentQr(rawText);

      const reject = (msg: string) => {
        if (
          lastInvalidScanRef.current.value === rawText &&
          now - lastInvalidScanRef.current.at < 1500
        ) {
          return;
        }
        lastInvalidScanRef.current = { value: rawText, at: now };
        setScanError(msg);
        playErrorTone();
      };

      if (!parsed) {
        reject('Not a valid MonoVault player QR code.');
        return;
      }

      if (parsed.roomCode !== roomCode.trim().toUpperCase()) {
        reject(`QR code belongs to room ${parsed.roomCode}, not ${roomCode}.`);
        return;
      }

      if (parsed.playerId === currentPlayer.id) {
        reject("You scanned your own card. Scan another player's card to pay them.");
        return;
      }

      const recipient = players.find((p) => p.id === parsed.playerId);
      if (!recipient) {
        reject('That player is no longer seated at this table.');
        return;
      }

      stopCameraTracks();
      playClauseMarked();
      setScanError(null);
      setTargetPlayer(recipient);

      const numericInit = Math.round(Number(initialAmount) || 0);
      setConfirmAmount(numericInit > 0 ? String(numericInit) : '');
      setConfirmNote('');
      setStep('confirm');
    },
    [roomCode, currentPlayer.id, players, initialAmount, stopCameraTracks]
  );

  // Reset state whenever modal opens/closes
  useEffect(() => {
    if (!open) {
      stopCameraTracks();
      return;
    }
    setStep('scan');
    setScanError(null);
    setTargetPlayer(null);
    setConfirmNote('');
    setSubmitting(false);
    lastInvalidScanRef.current = { value: '', at: 0 };
  }, [open, stopCameraTracks]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  // Live camera scanning loop
  useEffect(() => {
    if (!open || step !== 'scan') {
      stopCameraTracks();
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let activeStream: MediaStream | null = null;
    let lastDecodeAt = 0;

    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) setCameraStatus('unavailable');
        return;
      }

      setCameraStatus('initializing');

      try {
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          activeStream.getTracks().forEach((t) => t.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) {
          activeStream.getTracks().forEach((t) => t.stop());
          return;
        }

        video.srcObject = activeStream;
        await video.play();

        if (cancelled) {
          activeStream.getTracks().forEach((t) => t.stop());
          return;
        }

        setCameraStatus('scanning');

        const scanFrame = (timestamp: number) => {
          if (cancelled) return;
          if (timestamp - lastDecodeAt >= 120) {
            lastDecodeAt = timestamp;
            const v = videoRef.current;
            const canvas = canvasRef.current;
            if (v && canvas && v.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
              const vw = v.videoWidth;
              const vh = v.videoHeight;
              if (vw > 0 && vh > 0) {
                const scale = Math.min(1, 560 / Math.max(vw, vh));
                const cw = Math.max(1, Math.round(vw * scale));
                const ch = Math.max(1, Math.round(vh * scale));
                if (canvas.width !== cw || canvas.height !== ch) {
                  canvas.width = cw;
                  canvas.height = ch;
                }
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(v, 0, 0, cw, ch);
                  const imageData = ctx.getImageData(0, 0, cw, ch);
                  const decoded = jsQR(imageData.data, cw, ch, {
                    inversionAttempts: 'attemptBoth',
                  });
                  if (decoded?.data) {
                    handleDecodedString(decoded.data);
                  }
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(scanFrame);
        };

        rafId = window.requestAnimationFrame(scanFrame);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraStatus('permission_denied');
        } else {
          setCameraStatus('unavailable');
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
      }
      stopCameraTracks();
    };
  }, [open, step, cameraRetryKey, handleDecodedString, stopCameraTracks]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setDecodingImage(true);
    setScanError(null);
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        setScanError('No QR code detected in that image. Try a clearer photo.');
        playErrorTone();
        return;
      }
      handleDecodedString(decoded);
    } catch {
      setScanError('Could not read that image file.');
      playErrorTone();
    } finally {
      setDecodingImage(false);
    }
  };

  const parsedAmount = Math.round(Number(confirmAmount) || 0);
  const canConfirmSend =
    Boolean(targetPlayer) &&
    !submitting &&
    !currentPlayer.isBankrupt &&
    parsedAmount > 0 &&
    parsedAmount <= myBalance;

  const handleQuickAdd = (delta: number) => {
    const current = Math.max(0, Math.round(Number(confirmAmount) || 0));
    setConfirmAmount(String(current + delta));
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPlayer || !canConfirmSend) return;
    setSubmitting(true);
    try {
      const ok = await roomService.transferMoney({
        toId: targetPlayer.id,
        amount: parsedAmount,
        note: confirmNote.trim() || 'QR Payment',
      });
      if (ok) {
        onPaymentSuccess(targetPlayer.id);
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-scan-pay-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              if (!submitting) onClose();
            }}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 shadow-2xl p-5 sm:p-6 pb-6 pb-safe max-h-[90vh] overflow-y-auto"
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-3 sm:hidden" />

            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-blue-600 text-white inline-flex items-center justify-center shrink-0">
                  <ScanLine size={18} />
                </span>
                <div className="min-w-0">
                  <h2
                    id="qr-scan-pay-title"
                    className="font-display font-bold text-base sm:text-lg text-slate-900 truncate"
                  >
                    {step === 'scan' ? 'Scan Player QR' : 'Confirm QR Payment'}
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    {step === 'scan'
                      ? "Point camera at a player's card QR"
                      : 'Enter amount and confirm transfer'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50 shrink-0"
                aria-label="Close QR scanner"
              >
                <X size={20} />
              </button>
            </div>

            {step === 'scan' ? (
              <div className="space-y-4">
                <div className="relative aspect-square w-full max-w-[300px] mx-auto rounded-2xl overflow-hidden bg-slate-950 border border-slate-200">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className={`w-full h-full object-cover transition-opacity duration-200 ${
                      cameraStatus === 'scanning' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                  <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

                  {/* Corner Reticle Overlay */}
                  {cameraStatus === 'scanning' && (
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-8">
                      <div className="relative w-full h-full">
                        <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-emerald-400 rounded-tl-xl" />
                        <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-emerald-400 rounded-tr-xl" />
                        <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-emerald-400 rounded-bl-xl" />
                        <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-emerald-400 rounded-br-xl" />
                      </div>
                    </div>
                  )}

                  {cameraStatus === 'initializing' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-slate-200 p-6 text-center">
                      <Camera size={28} className="text-slate-400" />
                      <p className="text-sm font-semibold">Starting camera...</p>
                      <p className="text-xs text-slate-400">
                        Allow camera permission if prompted.
                      </p>
                    </div>
                  )}

                  {(cameraStatus === 'permission_denied' || cameraStatus === 'unavailable') && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-100 p-6 text-center bg-slate-900">
                      <span className="w-11 h-11 rounded-2xl bg-slate-800 text-amber-400 inline-flex items-center justify-center">
                        <Camera size={22} />
                      </span>
                      <div>
                        <p className="text-sm font-semibold">
                          {cameraStatus === 'permission_denied'
                            ? 'Camera access blocked'
                            : 'Camera not available'}
                        </p>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {cameraStatus === 'permission_denied'
                            ? 'Allow camera access in your browser settings or upload a QR image below.'
                            : 'No rear or webcam stream detected. Upload a QR screenshot or photo below.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCameraRetryKey((k) => k + 1)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <RotateCcw size={14} />
                        Retry Camera
                      </button>
                    </div>
                  )}
                </div>

                {scanError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-800">
                    <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                    <span>{scanError}</span>
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={decodingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    <ImageUp size={16} />
                    {decodingImage ? 'Reading image...' : 'Upload QR Image'}
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl text-slate-500 hover:bg-slate-100 text-sm font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : targetPlayer ? (
              <form onSubmit={handleConfirmSubmit} className="space-y-4">
                <div className="rounded-2xl bg-blue-50/70 border border-blue-200/80 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      name={targetPlayer.name}
                      color={targetPlayer.color}
                      photoUrl={targetPlayer.photoUrl}
                      size="md"
                      isBanker={targetPlayer.isBanker}
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-blue-700">
                        Paying via QR
                      </p>
                      <p className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                        {targetPlayer.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {targetPlayer.isBanker ? 'Banker' : 'Player'}
                        {targetPlayer.isBankrupt ? ' · Bankrupt' : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setStep('scan');
                      setTargetPlayer(null);
                      setScanError(null);
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0 transition-colors"
                  >
                    Scan Again
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      className="text-xs font-semibold text-slate-500"
                      htmlFor="qr-confirm-amount"
                    >
                      Amount to send ({currency})
                    </label>
                    <button
                      type="button"
                      onClick={() => setConfirmAmount('0')}
                      className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors"
                    >
                      Clear
                    </button>
                  </div>

                  <input
                    id="qr-confirm-amount"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    autoFocus
                    placeholder="0"
                    value={confirmAmount}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setConfirmAmount(e.target.value)}
                    className="w-full min-h-[52px] px-4 py-2.5 text-2xl font-num font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                    required
                  />

                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-2.5">
                    {QUICK_CHIPS.map((amt) => (
                      <motion.button
                        whileTap={{ scale: 0.94 }}
                        key={amt}
                        type="button"
                        onClick={() => handleQuickAdd(amt)}
                        className="min-h-[44px] rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-700 font-num text-xs font-bold text-slate-700 transition-colors"
                      >
                        +{currency}
                        {amt}
                      </motion.button>
                    ))}
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-num">
                      Available: {formatMoney(myBalance, currency)}
                    </span>
                    {parsedAmount > myBalance && (
                      <span className="text-rose-600 font-semibold font-num">
                        Exceeds balance
                      </span>
                    )}
                  </div>

                  {currentPlayer.isBankrupt && (
                    <p className="mt-1.5 text-xs text-rose-600 font-semibold">
                      Your account is bankrupt · Transfers are paused
                    </p>
                  )}
                </div>

                <input
                  id="qr-confirm-note"
                  type="text"
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                  placeholder="Note (optional, e.g. Rent)"
                  maxLength={80}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <motion.button
                    whileTap={{ scale: 0.985 }}
                    type="submit"
                    disabled={!canConfirmSend}
                    className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm sm:text-base font-num inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Send size={17} />
                    {submitting
                      ? 'Sending...'
                      : `Confirm & Send ${formatMoney(parsedAmount, currency)}`}
                  </motion.button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={onClose}
                    className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-sm transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
