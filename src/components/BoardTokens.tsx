import { Check, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { BOARD_TOKENS, type TokenOption } from '../config/monopolyBoardConfig';
import type { Player } from '../types/monopoly';

import { useEffect, useState } from 'react';

interface BoardTokenIconProps {
  tokenId?: string;
  color?: string;
  photoUrl?: string;
  name?: string;
  size?: number;
  showBadge?: boolean;
  variant?: 'avatar' | 'board';
  className?: string;
}

export function getTokenMeta(tokenId?: string): TokenOption {
  return BOARD_TOKENS.find((t) => t.id === tokenId) || BOARD_TOKENS[0];
}

export function getDefaultTokenForIndex(index: number): string {
  return BOARD_TOKENS[index % BOARD_TOKENS.length].id;
}

export function TokenSilhouette({
  tokenId,
  size = 20,
  className = '',
}: {
  tokenId?: string;
  size?: number;
  className?: string;
}) {
  const id = tokenId || 'top_hat';

  switch (id) {
    case 'race_car':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M3 14.5h18l-1.5-4.2A2 2 0 0 0 17.6 9H13l-2-2.5H7.2a2 2 0 0 0-1.8 1.2L3.8 11 3 14.5Z"
            fill="currentColor"
            opacity="0.92"
          />
          <circle cx="7" cy="16.5" r="2.3" fill="currentColor" stroke="white" strokeWidth="1" />
          <circle cx="17" cy="16.5" r="2.3" fill="currentColor" stroke="white" strokeWidth="1" />
        </svg>
      );
    case 'battleship':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M2 15h20l-2.4 4H4.4L2 15Z" fill="currentColor" />
          <path d="M6.5 15V10.5h4.2V8h2.6v2.5h4.2V15" fill="currentColor" opacity="0.88" />
          <path d="M12 5v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'scottie_dog':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 13.5l2-3.5h8.2l1.8-4 1.6 1.7 2.4-.5-.7 3.2-1.8 1.2v6.4h-2.3v-3.4H8.6V18H6.3v-3.5H4Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'boot':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M7 4h6v8.5l4.4 1.3a2.1 2.1 0 0 1 1.6 2v2.7H5V16l2-1.5V4Z"
            fill="currentColor"
          />
          <rect x="4.5" y="18.2" width="15" height="2" rx="1" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'thimble':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M8.2 5.5a3.8 3.8 0 0 1 7.6 0l1.6 12H6.6l1.6-12Z"
            fill="currentColor"
          />
          <rect x="5.5" y="17.5" width="13" height="2.4" rx="1.2" fill="currentColor" opacity="0.75" />
          <circle cx="10.5" cy="9" r="0.8" fill="white" opacity="0.8" />
          <circle cx="13.5" cy="9" r="0.8" fill="white" opacity="0.8" />
          <circle cx="12" cy="12" r="0.8" fill="white" opacity="0.8" />
        </svg>
      );
    case 'wheelbarrow':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M3 8h3.4l2.3 6h9.6l2.4-4.5H7.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.5 9.5h11.2l-1.9 4.2H9.8L8.5 9.5Z" fill="currentColor" opacity="0.9" />
          <circle cx="17.5" cy="17.2" r="2.3" fill="currentColor" />
          <path d="M9 14l-1.3 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'cat':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M7.5 4.5 9.7 7h4.6l2.2-2.5.7 4.2c1.1 1.2 1.6 2.8 1.3 4.6-.4 2.8-2.6 5.2-6.5 5.2s-6.1-2.4-6.5-5.2c-.3-1.8.2-3.4 1.3-4.6l.7-4.2Z"
            fill="currentColor"
          />
          <circle cx="10" cy="11.5" r="0.9" fill="white" />
          <circle cx="14" cy="11.5" r="0.9" fill="white" />
        </svg>
      );
    case 'globe':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
          <ellipse cx="12" cy="11" rx="2.9" ry="6.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5.7 11h12.6M9 20h6M12 17.5V20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'airplane':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M21 14v-2l-7-4.3V4a2 2 0 1 0-4 0v3.7L3 12v2l7-2.2V17l-2.5 1.8V20l4.5-1.2L16.5 20v-1.2L14 17v-5.2L21 14Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'rocket':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3c3.3 2.4 4.8 6.4 4.2 10.6l2.3 2.2-1.8 2.4-2.8-1.1h-3.8l-2.8 1.1-1.8-2.4 2.3-2.2C7.2 9.4 8.7 5.4 12 3Z"
            fill="currentColor"
          />
          <circle cx="12" cy="10" r="1.7" fill="white" />
        </svg>
      );
    case 'crown':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M3.5 17.5h17l1-9.5-5 4-4.5-6.5L7.5 12l-5-4 1 9.5Z"
            fill="currentColor"
          />
          <rect x="4" y="18.5" width="16" height="2" rx="1" fill="currentColor" opacity="0.8" />
        </svg>
      );
    case 'top_hat':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M7 15.5 8.1 5.5h7.8l1.1 10H7Z" fill="currentColor" />
          <rect x="3.5" y="15.5" width="17" height="2.6" rx="1.3" fill="currentColor" />
          <rect x="7.7" y="12.5" width="8.6" height="1.8" fill="white" opacity="0.7" />
        </svg>
      );
  }
}

export function BoardTokenIcon({
  tokenId,
  color = '#059669',
  photoUrl,
  name,
  size = 32,
  showBadge = false,
  variant = 'avatar',
  className = '',
}: BoardTokenIconProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [photoUrl]);

  const showPhoto = Boolean(photoUrl && !imgError);
  const iconSize = Math.max(12, Math.round(size * 0.62));
  const badgeSize = Math.max(13, Math.round(size * 0.42));

  const trimmed = (name || '').trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : trimmed.slice(0, 2).toUpperCase();

  // Sculpted glossy metallic/enamel tabletop token piece for the live board
  if (variant === 'board') {
    return (
      <span
        style={{
          width: size,
          height: size,
          background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 48%), linear-gradient(155deg, ${color} 0%, ${color} 68%, rgba(15,23,42,0.45) 100%)`,
          boxShadow:
            '0 2.5px 0 rgba(15,23,42,0.42), 0 5px 8px rgba(15,23,42,0.34), inset 0 1px 1px rgba(255,255,255,0.55)',
        }}
        className={`relative inline-flex items-center justify-center rounded-full text-white border-[1.5px] border-white/90 shrink-0 ${className}`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-[1.5px] rounded-full border border-black/15 pointer-events-none"
        />
        {tokenId ? (
          <TokenSilhouette
            tokenId={tokenId}
            size={iconSize}
            className="drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
          />
        ) : showPhoto ? (
          <img
            src={photoUrl}
            alt={name || 'Player token'}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full rounded-full object-cover select-none"
          />
        ) : (
          <span
            className="font-display font-bold select-none leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)]"
            style={{ fontSize: Math.max(8, Math.round(size * 0.36)) }}
          >
            {initials}
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        borderColor: color,
      }}
      className={`relative inline-flex items-center justify-center rounded-full text-white shadow-md border-2 ring-2 ring-white dark:ring-slate-900 shrink-0 ${className}`}
    >
      {showPhoto ? (
        <img
          src={photoUrl}
          alt={name || 'Player token'}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full rounded-full object-cover select-none bg-slate-100 dark:bg-slate-800"
        />
      ) : initials ? (
        <span
          className="font-display font-bold select-none leading-none"
          style={{ fontSize: Math.max(9, Math.round(size * 0.38)) }}
        >
          {initials}
        </span>
      ) : (
        <TokenSilhouette tokenId={tokenId} size={iconSize} />
      )}

      {showBadge && tokenId && size >= 28 && (
        <span
          style={{
            width: badgeSize,
            height: badgeSize,
            backgroundColor: color,
          }}
          className="absolute -bottom-1 -right-1 rounded-full text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-xs"
          title={getTokenMeta(tokenId).name}
        >
          <TokenSilhouette tokenId={tokenId} size={Math.max(8, Math.round(badgeSize * 0.65))} />
        </span>
      )}
    </span>
  );
}

interface TokenPickerModalProps {
  open: boolean;
  onClose: () => void;
  players: Player[];
  currentPlayer: Player | null;
  onSelectToken: (tokenId: string) => Promise<void>;
  saving?: boolean;
}

export function TokenPickerModal({
  open,
  onClose,
  players,
  currentPlayer,
  onSelectToken,
  saving = false,
}: TokenPickerModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose Monopoly Token"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center">
                  <Sparkles size={18} />
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                    Choose Your Board Token
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Each player picks a unique Monopoly piece synced to the room.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close token picker"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[70vh] overflow-y-auto">
              {BOARD_TOKENS.map((token) => {
                const owner = players.find((p) => p.tokenId === token.id);
                const isMine = Boolean(currentPlayer && owner?.id === currentPlayer.id);
                const takenByOther = Boolean(owner && !isMine);

                return (
                  <button
                    key={token.id}
                    type="button"
                    disabled={takenByOther || saving}
                    onClick={() => {
                      void onSelectToken(token.id);
                    }}
                    className={`relative min-h-[92px] p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                      isMine
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-2 ring-emerald-500/30'
                        : takenByOther
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 opacity-60 cursor-not-allowed'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-400 dark:hover:border-emerald-500 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <BoardTokenIcon
                        tokenId={token.id}
                        color={isMine ? currentPlayer?.color : takenByOther ? owner?.color : '#334155'}
                        size={36}
                      />
                      {isMine && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <Check size={14} /> Yours
                        </span>
                      )}
                      {takenByOther && owner && (
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[78px]">
                          {owner.name}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">
                        {token.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {token.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
