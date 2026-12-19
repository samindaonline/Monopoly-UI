import { ArrowRight, Landmark, QrCode, ScanLine, Send } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppSelector } from '../store';
import { formatMoney } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerDeedsPanel } from './PlayerDeedsPanel';
import { PlayerQrModal } from './PlayerQrModal';
import { QrScanPayModal } from './QrScanPayModal';

const QUICK_CHIPS = [10, 50, 100, 200, 500];

export function MoneyTabView() {
  const room = useAppSelector((s) => s.room);
  const board = useAppSelector((s) => s.board.gameState);
  const currency = room.settings?.currencySymbol || '$';
  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const otherPlayers = room.players.filter((p) => p.id !== room.currentPlayerId);
  const myBalance = currentPlayer?.balance ?? 0;
  const reservedAuctionBid =
    room.boardEnabled &&
    board?.turnPhase === 'auction_active' &&
    board.activeAuction?.highestBidderId === currentPlayer?.id
      ? Math.max(0, Math.round(Number(board.activeAuction?.currentBid ?? 0)))
      : 0;
  const spendableBalance = Math.max(0, myBalance - reservedAuctionBid);

  const [recipientId, setRecipientId] = useState<string>('BANK');
  const [amountInput, setAmountInput] = useState<string>('50');
  const [noteInput, setNoteInput] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [showMyQr, setShowMyQr] = useState(false);
  const [showScanQr, setShowScanQr] = useState(false);

  const prevPlayerIdRef = useRef<string | null>(null);
  const prevBalanceRef = useRef<number | null>(null);
  const [balancePulse, setBalancePulse] = useState<{
    key: number;
    delta: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    if (!currentPlayer || currentPlayer.balance === undefined) return;
    if (prevPlayerIdRef.current !== currentPlayer.id) {
      prevPlayerIdRef.current = currentPlayer.id;
      prevBalanceRef.current = currentPlayer.balance;
      setBalancePulse(null);
      return;
    }
    const prev = prevBalanceRef.current;
    if (prev !== null && prev !== currentPlayer.balance) {
      const delta = currentPlayer.balance - prev;
      setBalancePulse({ key: Date.now(), delta, active: true });
    }
    prevBalanceRef.current = currentPlayer.balance;
  }, [currentPlayer]);

  useEffect(() => {
    if (!balancePulse?.active) return;
    const timer = window.setTimeout(() => {
      setBalancePulse((curr) => (curr ? { ...curr, active: false } : null));
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [balancePulse?.active, balancePulse?.key]);

  useEffect(() => {
    if (recipientId !== 'BANK' && !otherPlayers.some((p) => p.id === recipientId)) {
      setRecipientId(otherPlayers[0]?.id || 'BANK');
    }
  }, [otherPlayers, recipientId]);

  if (!currentPlayer) return null;

  const parsedAmount = Math.round(Number(amountInput) || 0);
  const canSend =
    !sending &&
    !currentPlayer.isBankrupt &&
    parsedAmount > 0 &&
    parsedAmount <= spendableBalance;

  const handleQuickAdd = (delta: number) => {
    const current = Math.max(0, Math.round(Number(amountInput) || 0));
    setAmountInput(String(current + delta));
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    try {
      const ok = await roomService.transferMoney({
        toId: recipientId,
        amount: parsedAmount,
        note: noteInput.trim() || (recipientId === 'BANK' ? 'Payment to Bank' : 'Transfer'),
      });
      if (ok) {
        setNoteInput('');
      }
    } finally {
      setSending(false);
    }
  };

  const recipientLabel =
    recipientId === 'BANK'
      ? 'Bank'
      : otherPlayers.find((p) => p.id === recipientId)?.name || 'Player';

  const cardDigits = (room.code || '1500').slice(-4).toUpperCase();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-5 space-y-5">
        {/* Solid Matte Credit Card & Balance (Tap for Payment QR) */}
        <motion.button
          type="button"
          onClick={() => setShowMyQr(true)}
          whileTap={{ scale: 0.985 }}
          initial={{ opacity: 0, y: 10, scale: 0.985 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: balancePulse?.active
              ? balancePulse.delta > 0
                ? [1, 1.018, 1]
                : [1, 0.986, 1]
              : 1,
            borderColor: balancePulse?.active
              ? balancePulse.delta > 0
                ? ['#1E293B', '#10B981', '#1E293B']
                : ['#1E293B', '#F43F5E', '#1E293B']
              : '#1E293B',
          }}
          transition={
            balancePulse?.active
              ? { duration: 0.65, ease: [0.16, 1, 0.3, 1] }
              : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
          }
          aria-label="Tap card to show your payment QR code"
          className="w-full text-left cursor-pointer bg-[#0F172A] hover:bg-[#131E36] text-white rounded-2xl border dark:border-slate-700/80 shadow-[0_14px_30px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_14px_30px_-10px_rgba(0,0,0,0.55)] p-5 sm:p-6 flex flex-col justify-between gap-6 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
        >
          {/* Card Header: EMV Chip + Contactless + Brand */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <svg
                width="36"
                height="26"
                viewBox="0 0 36 26"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect width="36" height="26" rx="5" fill="#E2C06B" />
                <path
                  d="M0 9H11M25 9H36M0 17H11M25 17H36M11 0V26M25 0V26M11 13H25"
                  stroke="#9A7B2C"
                  strokeWidth="1.2"
                />
              </svg>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
                className="text-slate-400"
              >
                <path d="M8.5 16.5a5 5 0 0 1 0-9" />
                <path d="M12 19a8.5 8.5 0 0 1 0-14" />
                <path d="M15.5 21.5a12 12 0 0 1 0-19" />
              </svg>
            </div>

            <div className="text-right">
              <p className="font-display font-bold text-sm tracking-tight text-white">
                Mono Wallet
              </p>
              <p
                className={`text-[11px] font-semibold ${
                  currentPlayer.isBanker ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {currentPlayer.isBanker ? 'Banker Card' : 'Player Card'}
              </p>
            </div>
          </div>

          {/* Balance Readout */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-400">Available Balance</p>
              <AnimatePresence mode="popLayout">
                {balancePulse?.active && (
                  <motion.span
                    key={balancePulse.key}
                    initial={{ opacity: 0, y: balancePulse.delta > 0 ? 6 : -6, scale: 0.82 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                    className={`font-num text-xs font-bold ${
                      balancePulse.delta > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {balancePulse.delta > 0 ? '+' : '-'}
                    {formatMoney(Math.abs(balancePulse.delta), currency)}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <motion.p
              key={balancePulse?.key ?? 'steady'}
              initial={
                balancePulse
                  ? {
                      scale: balancePulse.delta > 0 ? 1.14 : 0.9,
                      y: balancePulse.delta > 0 ? -4 : 4,
                      color: balancePulse.delta > 0 ? '#34D399' : '#FB7185',
                    }
                  : false
              }
              animate={{
                scale: 1,
                y: 0,
                color: '#FFFFFF',
              }}
              transition={{
                scale: { type: 'spring', stiffness: 420, damping: 18, mass: 0.8 },
                y: { type: 'spring', stiffness: 420, damping: 20, mass: 0.8 },
                color: { duration: 0.75, ease: 'easeOut' },
              }}
              className="origin-left font-num text-3xl sm:text-4xl font-bold tracking-tight text-white mt-0.5 inline-block"
            >
              {formatMoney(myBalance, currency)}
            </motion.p>
            {currentPlayer.isBankrupt && (
              <p className="mt-1.5 text-xs font-semibold text-rose-400">
                Bankrupt · Transfers paused
              </p>
            )}
          </div>

          {/* Card Footer: Card Number, Cardholder, Network Mark */}
          <div className="flex items-end justify-between gap-3 pt-1">
            <div className="min-w-0">
              <p className="font-mono text-xs tracking-widest text-slate-400 tabular-nums">
                •••• •••• •••• {cardDigits}
              </p>
              <p className="text-sm font-semibold text-slate-100 truncate mt-1">
                {currentPlayer.name}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <QrCode size={14} className="text-emerald-400" />
                <span>Tap for QR</span>
              </span>
              <div className="flex items-center shrink-0" aria-hidden="true">
                <span className="w-6 h-6 rounded-full bg-emerald-500" />
                <span className="w-6 h-6 rounded-full bg-blue-500/90 -ml-2.5" />
              </div>
            </div>
          </div>
        </motion.button>

        {/* Minimal Send Money Form */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Send Money
            </h2>
            <motion.button
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={() => setShowScanQr(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
              aria-label="Scan player payment QR code"
            >
              <ScanLine size={16} />
              <span>Scan QR</span>
            </motion.button>
          </div>

          <form onSubmit={handleTransfer} className="space-y-4">
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => setRecipientId('BANK')}
                className={`min-h-[48px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                  recipientId === 'BANK'
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/50'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                  <Landmark size={15} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Bank</p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    Fees &amp; Buy
                  </p>
                </div>
              </motion.button>

              {otherPlayers.map((p) => {
                const active = recipientId === p.id;
                return (
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    key={p.id}
                    type="button"
                    onClick={() => setRecipientId(p.id)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                      active
                        ? 'border-blue-600 dark:border-blue-500 bg-blue-50/80 dark:bg-blue-950/50'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <PlayerAvatar
                      name={p.name}
                      color={p.color}
                      photoUrl={p.photoUrl}
                      size="sm"
                      isBanker={p.isBanker}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        {p.isBanker ? 'Banker' : 'Player'}
                      </p>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  className="text-xs font-semibold text-slate-400 dark:text-slate-500"
                  htmlFor="send-amount"
                >
                  Amount
                </label>
                <button
                  type="button"
                  onClick={() => setAmountInput('0')}
                  className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Clear
                </button>
              </div>
              <input
                id="send-amount"
                type="number"
                inputMode="numeric"
                min={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[50px] px-4 py-2.5 text-2xl font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-600"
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
              {reservedAuctionBid > 0 && (
                <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300 font-medium font-num tabular-nums">
                  {formatMoney(reservedAuctionBid, currency)} held for your leading auction bid ·{' '}
                  {formatMoney(spendableBalance, currency)} spendable
                </p>
              )}
              {parsedAmount > spendableBalance && (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 font-semibold font-num tabular-nums">
                  {reservedAuctionBid > 0
                    ? `Exceeds ${formatMoney(spendableBalance, currency)} spendable cash`
                    : `Exceeds ${formatMoney(myBalance, currency)} balance`}
                </p>
              )}
            </div>

            <input
              id="send-note"
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Note (optional)"
              maxLength={80}
              className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-600"
            />

            <motion.button
              whileTap={{ scale: 0.985 }}
              type="submit"
              disabled={!canSend}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm sm:text-base font-num inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send size={17} />
              {sending
                ? 'Sending...'
                : `Send ${formatMoney(parsedAmount, currency)} to ${recipientLabel}`}
            </motion.button>
          </form>
        </section>
      </div>

      {/* Players List (Private Balances Hidden) */}
      <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
            Table Players
          </h2>
          <span className="font-num text-xs font-semibold text-slate-400 dark:text-slate-500">
            {room.players.length} players
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {room.players.map((p) => (
            <div
              key={p.id}
              className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <PlayerAvatar
                  name={p.name}
                  color={p.color}
                  photoUrl={p.photoUrl}
                  size="md"
                  isBanker={p.isBanker}
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                    {p.name}
                    {p.id === currentPlayer.id ? ' (You)' : ''}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    {p.isBanker ? 'Banker' : 'Player'}
                    {p.inJail ? ' · In Jail' : ''}
                    {(p.jailFreeCards ?? 0) > 0
                      ? ` · ${p.jailFreeCards} Escape ${p.jailFreeCards === 1 ? 'Card' : 'Cards'}`
                      : ''}
                    {p.isBankrupt ? ' · Bankrupt' : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {p.id === currentPlayer.id ? (
                  <span className="font-num text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(myBalance, currency)}
                  </span>
                ) : (
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    onClick={() => setRecipientId(p.id)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs sm:text-sm font-semibold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5 transition-colors"
                  >
                    Pay
                    <ArrowRight size={14} />
                  </motion.button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="lg:col-span-12">
        <PlayerDeedsPanel />
      </div>

      <PlayerQrModal
        open={showMyQr}
        onClose={() => setShowMyQr(false)}
        roomCode={room.code || ''}
        player={currentPlayer}
      />

      <QrScanPayModal
        open={showScanQr}
        onClose={() => setShowScanQr(false)}
        roomCode={room.code || ''}
        currency={currency}
        currentPlayer={currentPlayer}
        players={room.players}
        initialAmount={amountInput}
        onPaymentSuccess={(paidRecipientId) => {
          setRecipientId(paidRecipientId);
          setNoteInput('');
        }}
      />
    </div>
  );
}
