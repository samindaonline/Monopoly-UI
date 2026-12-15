import { Check, FileText, Plus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setAgreementFilter,
  type AgreementFilter,
} from '../store/slices/agreementsSlice';
import type { AgreementCashDirection } from '../types/monopoly';
import { formatMoney, formatTimeShort } from '../utils/format';

const FILTER_OPTIONS: Array<{ id: AgreementFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'active', label: 'Active' },
  { id: 'settled', label: 'Settled' },
];

export function AgreementsView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const { items, filterStatus } = useAppSelector((s) => s.agreements);
  const currency = room.settings?.currencySymbol || '$';
  const currentPlayerId = room.currentPlayerId;
  const isBanker = currentPlayerId === room.bankerId;
  const otherPlayers = room.players.filter((p) => p.id !== currentPlayerId);

  const [modalOpen, setModalOpen] = useState(false);
  const [counterpartyId, setCounterpartyId] = useState(otherPlayers[0]?.id || '');
  const [title, setTitle] = useState('');
  const [terms, setTerms] = useState('');
  const [cashAmount, setCashAmount] = useState('0');
  const [cashDirection, setCashDirection] = useState<AgreementCashDirection>('proposer_pays');
  const [settleOnAccept, setSettleOnAccept] = useState(true);

  const filtered = useMemo(() => {
    if (filterStatus === 'all') return items;
    return items.filter((a) => a.status === filterStatus);
  }, [items, filterStatus]);

  const handleOpenModal = () => {
    setCounterpartyId(otherPlayers[0]?.id || '');
    setTitle('');
    setTerms('');
    setCashAmount('0');
    setCashDirection('proposer_pays');
    setSettleOnAccept(true);
    setModalOpen(true);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterpartyId || !title.trim() || !terms.trim()) return;
    const numericCash = Math.max(0, Math.round(Number(cashAmount) || 0));
    void roomService.createAgreement({
      counterpartyId,
      title: title.trim(),
      terms: terms.trim(),
      cashTransferAmount: numericCash,
      cashDirection: numericCash > 0 ? cashDirection : 'none',
      settleOnAccept: numericCash > 0 && settleOnAccept,
    });
    setModalOpen(false);
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case 'pending':
        return <span className="text-amber-600 font-semibold">Pending</span>;
      case 'active':
        return <span className="text-emerald-600 font-semibold">Active</span>;
      case 'settled':
        return <span className="text-violet-600 font-semibold">Settled</span>;
      case 'declined':
        return <span className="text-rose-600 font-semibold">Declined</span>;
      default:
        return <span className="text-slate-400 font-semibold">Voided</span>;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => dispatch(setAgreementFilter(tab.id))}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filterStatus === tab.id
                  ? 'bg-violet-600 text-white'
                  : 'bg-white border border-slate-200/80 text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <motion.button
          whileTap={{ scale: 0.96 }}
          type="button"
          disabled={otherPlayers.length === 0}
          onClick={handleOpenModal}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus size={17} />
          New Deal
        </motion.button>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center space-y-2">
          <FileText size={28} className="mx-auto text-slate-300" />
          <p className="font-display font-semibold text-base text-slate-900">
            No agreements yet
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AnimatePresence initial={false}>
            {filtered.map((ag) => {
              const isCounterparty = currentPlayerId === ag.counterpartyId;
              const isParticipant =
                currentPlayerId === ag.proposerId || currentPlayerId === ag.counterpartyId;
              const cashText =
                ag.cashTransferAmount > 0 && ag.cashDirection !== 'none'
                  ? ag.cashDirection === 'proposer_pays'
                    ? `${ag.proposerName} → ${ag.counterpartyName}: ${formatMoney(ag.cashTransferAmount, currency)}`
                    : `${ag.counterpartyName} → ${ag.proposerName}: ${formatMoney(ag.cashTransferAmount, currency)}`
                  : 'No cash transfer';

              return (
                <motion.article
                  key={ag.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-base text-slate-900">
                          {ag.title}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5 font-num">
                          {ag.proposerName} &amp; {ag.counterpartyName} · {formatTimeShort(ag.createdAt)}
                        </p>
                      </div>
                      <span className="text-xs shrink-0">{statusLabel(ag.status)}</span>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{ag.terms}</p>

                    <p className="font-num text-sm font-bold text-violet-700 pt-1">
                      {cashText}
                      {ag.cashSettled ? ' · Paid' : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    {ag.status === 'pending' && isCounterparty && (
                      <>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() =>
                            void roomService.respondAgreement({
                              agreementId: ag.id,
                              decision: 'accept',
                            })
                          }
                          className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5"
                        >
                          <Check size={15} />
                          Accept
                        </motion.button>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() =>
                            void roomService.respondAgreement({
                              agreementId: ag.id,
                              decision: 'decline',
                            })
                          }
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs sm:text-sm font-semibold"
                        >
                          Decline
                        </motion.button>
                      </>
                    )}

                    {ag.status === 'active' && (isParticipant || isBanker) && (
                      <>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() =>
                            void roomService.respondAgreement({
                              agreementId: ag.id,
                              decision: 'settle',
                            })
                          }
                          className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-semibold font-num"
                        >
                          {ag.cashTransferAmount > 0 && !ag.cashSettled
                            ? `Settle ${formatMoney(ag.cashTransferAmount, currency)}`
                            : 'Settle'}
                        </motion.button>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() =>
                            void roomService.respondAgreement({
                              agreementId: ag.id,
                              decision: 'void',
                            })
                          }
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs sm:text-sm font-semibold"
                        >
                          Void
                        </motion.button>
                      </>
                    )}

                    {ag.status === 'pending' && !isCounterparty && (isParticipant || isBanker) && (
                      <motion.button
                        whileTap={{ scale: 0.97 }}
                        type="button"
                        onClick={() =>
                          void roomService.respondAgreement({
                            agreementId: ag.id,
                            decision: 'void',
                          })
                        }
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs sm:text-sm font-semibold"
                      >
                        Cancel
                      </motion.button>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              onClick={() => setModalOpen(false)}
              aria-hidden="true"
            />
            <motion.form
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleCreate}
              className="relative z-10 w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  New Agreement
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>

              <div>
                <label
                  className="block text-xs font-semibold text-slate-500 mb-1"
                  htmlFor="ag-partner"
                >
                  With Player
                </label>
                <select
                  id="ag-partner"
                  value={counterpartyId}
                  onChange={(e) => setCounterpartyId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:bg-white focus:ring-2 focus:ring-violet-600"
                  required
                >
                  {otherPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  className="block text-xs font-semibold text-slate-500 mb-1"
                  htmlFor="ag-title"
                >
                  Title
                </label>
                <input
                  id="ag-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Rent immunity or trade"
                  maxLength={60}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-violet-600"
                  required
                />
              </div>

              <div>
                <label
                  className="block text-xs font-semibold text-slate-500 mb-1"
                  htmlFor="ag-terms"
                >
                  Terms
                </label>
                <textarea
                  id="ag-terms"
                  rows={3}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  placeholder="Agreement details..."
                  maxLength={240}
                  className="w-full px-3.5 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-violet-600"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 mb-1"
                    htmlFor="ag-cash"
                  >
                    Cash ({currency})
                  </label>
                  <input
                    id="ag-cash"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={cashAmount}
                    onChange={(e) => setCashAmount(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-violet-600"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 mb-1"
                    htmlFor="ag-dir"
                  >
                    Direction
                  </label>
                  <select
                    id="ag-dir"
                    value={cashDirection}
                    onChange={(e) => setCashDirection(e.target.value as AgreementCashDirection)}
                    className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:bg-white focus:ring-2 focus:ring-violet-600"
                  >
                    <option value="proposer_pays">I pay them</option>
                    <option value="counterparty_pays">They pay me</option>
                  </select>
                </div>
              </div>

              {Number(cashAmount) > 0 && (
                <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
                  <span className="text-sm text-slate-700">Pay immediately on accept</span>
                  <input
                    type="checkbox"
                    checked={settleOnAccept}
                    onChange={(e) => setSettleOnAccept(e.target.checked)}
                    className="w-5 h-5 accent-violet-600"
                  />
                </label>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-base"
              >
                Send Proposal
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
