import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  ImageUp,
  RotateCcw,
  ScanLine,
  Send,
  SwitchCamera,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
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

export const QrScanPayModal = memo(function QrScanPayModal({
  open,
  onClose,
  roomCode,
  currency,
  currentPlayer,
  players,
  initialAmount,
  onPaymentSuccess,
}: QrScanPayModalProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'scan' | 'confirm'>('scan');
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('initializing');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [scanError, setScanError] = useState<string | null>(null);
  const [decodingImage, setDecodingImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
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
        reject(t('qr.errInvalidQr'));
        return;
      }

      if (parsed.roomCode !== roomCode.trim().toUpperCase()) {
        reject(t('qr.errWrongRoom', { qrRoom: parsed.roomCode, room: roomCode }));
        return;
      }

      if (parsed.playerId === currentPlayer.id) {
        reject(t('qr.errSelfScan'));
        return;
      }

      const recipient = players.find((p) => p.id === parsed.playerId);
      if (!recipient) {
        reject(t('qr.errPlayerGone'));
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
    [roomCode, currentPlayer.id, players, initialAmount, stopCameraTracks, t]
  );

  // Reset state whenever modal opens/closes
  useEffect(() => {
    if (!open) {
      stopCameraTracks();
      setDragActive(false);
      return;
    }
    setStep('scan');
    setScanError(null);
    setTargetPlayer(null);
    setConfirmNote('');
    setSubmitting(false);
    setDragActive(false);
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
            facingMode: { ideal: facingMode },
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
  }, [open, step, facingMode, cameraRetryKey, handleDecodedString, stopCameraTracks]);

  const processQrFile = async (file: File) => {
    setDecodingImage(true);
    setScanError(null);
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        setScanError(t('qr.errNoQrDetected'));
        playErrorTone();
        return;
      }
      handleDecodedString(decoded);
    } catch {
      setScanError(t('qr.errReadFile'));
      playErrorTone();
    } finally {
      setDecodingImage(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processQrFile(file);
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void processQrFile(file);
    } else if (file) {
      setScanError(t('qr.errDropImage'));
      playErrorTone();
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-5 lg:p-8"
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
                <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-blue-600 text-white inline-flex items-center justify-center shrink-0">
                  <ScanLine size={17} />
                </span>
                <div className="min-w-0">
                  <h2
                    id="qr-scan-pay-title"
                    className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate si-modal-title"
                  >
                    {step === 'scan' ? t('qr.scanTitle') : t('qr.confirmQrTitle')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate si-modal-sub">
                    {step === 'scan'
                      ? t('qr.scanSubtitle')
                      : t('qr.confirmSubtitle')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-w-[38px] min-h-[38px] sm:min-w-[44px] sm:min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0"
                aria-label={t('qr.closeScannerAria')}
              >
                <X size={19} />
              </button>
            </div>

            {step === 'scan' ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-6 items-stretch">
                {/* Left: Camera Viewfinder */}
                <div className="md:col-span-6 flex items-center justify-center">
                  <div className="relative aspect-square w-full max-w-[205px] sm:max-w-[290px] md:max-w-none rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-700">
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

                    {/* Corner Reticle & Flip Camera Overlay */}
                    {cameraStatus === 'scanning' && (
                      <>
                        <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-7 sm:p-8">
                          <div className="relative w-full h-full">
                            <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-emerald-400 rounded-tl-xl" />
                            <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-emerald-400 rounded-tr-xl" />
                            <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-emerald-400 rounded-bl-xl" />
                            <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-emerald-400 rounded-br-xl" />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                          }
                          className="absolute bottom-3 right-3 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl bg-slate-900/75 hover:bg-slate-900 text-white backdrop-blur-xs border border-white/15 transition-colors"
                          aria-label={t('qr.switchCamera')}
                          title={t('qr.switchCamera')}
                        >
                          <SwitchCamera size={18} />
                        </button>
                      </>
                    )}

                    {cameraStatus === 'initializing' && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-slate-200 p-6 text-center">
                        <Camera size={28} className="text-slate-400" />
                        <p className="text-sm font-semibold">{t('qr.startingCamera')}</p>
                        <p className="text-xs text-slate-400">
                          {t('qr.allowCameraHint')}
                        </p>
                      </div>
                    )}

                    {(cameraStatus === 'permission_denied' || cameraStatus === 'unavailable') && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-100 p-5 text-center bg-slate-900">
                        <span className="w-11 h-11 rounded-2xl bg-slate-800 text-amber-400 inline-flex items-center justify-center">
                          <Camera size={22} />
                        </span>
                        <div>
                          <p className="text-sm font-semibold">
                            {cameraStatus === 'permission_denied'
                              ? t('qr.cameraBlocked')
                              : t('qr.cameraUnavailable')}
                          </p>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            {cameraStatus === 'permission_denied'
                              ? t('qr.cameraBlockedHint')
                              : t('qr.cameraUnavailableHint')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCameraRetryKey((k) => k + 1)}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <RotateCcw size={14} />
                          {t('qr.retryCamera')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Image Drop/Upload Fallback, Errors & Actions */}
                <div className="md:col-span-6 flex flex-col justify-between gap-3.5">
                  <div className="space-y-3">
                    {scanError && (
                      <div
                        role="alert"
                        className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/70 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200"
                      >
                        <AlertCircle
                          size={15}
                          className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                        />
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

                    {/* Desktop/Tablet Drag & Drop Zone + Mobile Upload Button */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={handleDropFile}
                      className={`hidden md:flex flex-col items-center justify-center text-center rounded-2xl border-2 border-dashed p-5 transition-colors ${
                        dragActive
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60'
                      }`}
                    >
                      <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center mb-2.5">
                        <ImageUp size={18} />
                      </span>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {decodingImage ? t('qr.readingQrImage') : t('qr.dropQrHere')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-3">
                        {t('qr.chooseScreenshot')}
                      </p>
                      <button
                        type="button"
                        disabled={decodingImage}
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                      >
                        <ImageUp size={15} />
                        {t('qr.browseImage')}
                      </button>
                    </div>

                    <div className="hidden md:block text-xs text-slate-500 dark:text-slate-400 leading-relaxed px-1">
                      {t('qr.alignHint')}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row md:flex-col gap-2">
                    <button
                      type="button"
                      disabled={decodingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="md:hidden flex-1 min-h-[44px] sm:min-h-[48px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 si-modal-btn"
                    >
                      <ImageUp size={16} />
                      {decodingImage ? t('qr.readingImage') : t('qr.uploadQrImage')}
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] sm:min-h-[48px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 md:border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold transition-colors si-modal-btn"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                </div>
              </div>
            ) : targetPlayer ? (
              <form
                onSubmit={handleConfirmSubmit}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-6 items-start"
              >
                {/* Left Column on Tablet/Desktop: Recipient Summary */}
                <div className="md:col-span-5 space-y-3">
                  <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 p-3.5 sm:p-4 flex items-center md:flex-col md:items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        name={targetPlayer.name}
                        color={targetPlayer.color}
                        photoUrl={targetPlayer.photoUrl}
                        size="md"
                        isBanker={targetPlayer.isBanker}
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                          {t('qr.payingViaQr')}
                        </p>
                        <p className="font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                          {targetPlayer.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {targetPlayer.isBanker ? t('common.banker') : t('common.player')}
                          {targetPlayer.isBankrupt ? ` · ${t('common.bankrupt')}` : ''}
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
                      className="min-h-[40px] md:w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 transition-colors"
                    >
                      {t('qr.scanAnotherQr')}
                    </button>
                  </div>

                  <div className="hidden md:block rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-1">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('qr.availableBalance')}
                    </p>
                    <p className="font-num text-xl font-bold text-slate-900 dark:text-slate-100">
                      {formatMoney(myBalance, currency)}
                    </p>
                  </div>
                </div>

                {/* Right Column on Tablet/Desktop: Amount, Note, Actions */}
                <div className="md:col-span-7 space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        className="text-xs font-semibold text-slate-500 dark:text-slate-400"
                        htmlFor="qr-confirm-amount"
                      >
                        {t('qr.amountToSend', { currency })}
                      </label>
                      <button
                        type="button"
                        onClick={() => setConfirmAmount('0')}
                        className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {t('common.clear')}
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
                      className="w-full min-h-[52px] px-4 py-2.5 text-2xl font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-600"
                      required
                    />

                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-2.5">
                      {QUICK_CHIPS.map((amt) => (
                        <motion.button
                          whileTap={{ scale: 0.94 }}
                          key={amt}
                          type="button"
                          onClick={() => handleQuickAdd(amt)}
                          className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-blue-300 font-num text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          +{currency}
                          {amt}
                        </motion.button>
                      ))}
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-xs">
                      <span className="md:hidden text-slate-400 dark:text-slate-500 font-num">
                        {t('qr.availableShort', { amount: formatMoney(myBalance, currency) })}
                      </span>
                      {parsedAmount > myBalance && (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold font-num">
                          {t('qr.exceedsBalance', { amount: formatMoney(myBalance, currency) })}
                        </span>
                      )}
                    </div>

                    {currentPlayer.isBankrupt && (
                      <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 font-semibold">
                        {t('qr.bankruptPaused')}
                      </p>
                    )}
                  </div>

                  <input
                    id="qr-confirm-note"
                    type="text"
                    value={confirmNote}
                    onChange={(e) => setConfirmNote(e.target.value)}
                    placeholder={t('qr.notePlaceholder')}
                    maxLength={80}
                    className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-600"
                  />

                  <div className="flex flex-col sm:flex-row gap-2 pt-0.5">
                    <motion.button
                      whileTap={{ scale: 0.985 }}
                      type="submit"
                      disabled={!canConfirmSend}
                      className="flex-1 min-h-[44px] sm:min-h-[48px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm sm:text-base font-num inline-flex items-center justify-center gap-2 transition-colors si-modal-btn"
                    >
                      <Send size={16} />
                      {submitting
                        ? t('qr.sending')
                        : t('qr.confirmAndSend', { amount: formatMoney(parsedAmount, currency) })}
                    </motion.button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={onClose}
                      className="min-h-[44px] sm:min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-sm transition-colors disabled:opacity-50 si-modal-btn"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                </div>
              </form>
            ) : null}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
});
