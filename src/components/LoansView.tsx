import { ArrowRight, Check, HandCoins, Landmark, Plus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setLoanFilter, type LoanFilter } from '../store/slices/loansSlice';
import type { Loan } from '../types/monopoly';
import { formatMoney, formatTimeShort } from '../utils/format';
import { ModernSelect, type ModernSelectOption } from './ModernSelect';

const FILTER_OPTIONS: Array<{ id: LoanFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'active', label: 'Active' },
  { id: 'repaid', label: 'Repaid' },
];

export function LoansView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const { items, filterStatus } = useAppSelector((s) => s.loans);
  const currency = room.settings?.currencySymbol || '$';
  const currentPlayerId = room.currentPlayerId;
  const isBanker = currentPlayerId === room.bankerId;

  const [createOpen, setCreateOpen] = useState(false);
  const [lenderId, setLenderId] = useState('BANK');
  const [borrowerId, setBorrowerId] = useState(currentPlayerId || '');
  const [principalInput, setPrincipalInput] = useState('300');
  const [interestInput, setInterestInput] = useState('10');
  const [noteInput, setNoteInput] = useState('');

  const [repayingLoan, setRepayingLoan] = useState<Loan | null>(null);
  const [repayAmountInput, setRepayAmountInput] = useState('');

  const filtered = useMemo(() => {
    if (filterStatus === 'all') return items;
    return items.filter((l) => l.status === filterStatus);
  }, [items, filterStatus]);

  const openCreateModal = () => {
    setLenderId('BANK');
    setBorrowerId(currentPlayerId || room.players[0]?.id || '');
    setPrincipalInput('300');
    setInterestInput('10');
    setNoteInput('');
    setCreateOpen(true);
  };

  const openRepayModal = (loan: Loan) => {
    const remaining = Math.max(0, loan.totalDue - loan.amountRepaid);
    setRepayingLoan(loan);
    setRepayAmountInput(String(remaining));
  };

  const handleCreateLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const principal = Math.round(Number(principalInput) || 0);
    if (principal <= 0 || !borrowerId) return;
    void roomService
      .createLoan({
        lenderId,
        borrowerId,
        principal,
        interestPercent: Math.max(0, Math.round(Number(interestInput) || 0)),
        note: noteInput.trim(),
      })
      .catch(() => {});
    setCreateOpen(false);
  };

  const handleRepaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayingLoan) return;
    const amount = Math.round(Number(repayAmountInput) || 0);
    if (amount <= 0) return;
    void roomService
      .repayLoan({
        loanId: repayingLoan.id,
        amount,
      })
      .catch(() => {});
    setRepayingLoan(null);
  };

  const principalPreview = Math.max(0, Math.round(Number(principalInput) || 0));
  const interestPreview = Math.max(0, Math.min(200, Math.round(Number(interestInput) || 0)));
  const totalDuePreview = Math.round(principalPreview * (1 + interestPreview / 100));

  const statusText = (status: Loan['status']) => {
    switch (status) {
      case 'pending':
        return <span className="text-amber-600 dark:text-amber-400 font-semibold">Pending</span>;
      case 'active':
        return <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Active</span>;
      case 'repaid':
        return <span className="text-blue-600 dark:text-blue-400 font-semibold">Repaid</span>;
      case 'declined':
        return <span className="text-rose-600 dark:text-rose-400 font-semibold">Declined</span>;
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
              onClick={() => dispatch(setLoanFilter(tab.id))}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filterStatus === tab.id
                  ? 'bg-amber-500 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <motion.button
          whileTap={{ scale: 0.96 }}
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus size={17} />
          New Loan
        </motion.button>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <HandCoins size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
            No loans yet
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 gap-4">
          <AnimatePresence initial={false}>
            {filtered.map((loan) => {
              const remaining = Math.max(0, loan.totalDue - loan.amountRepaid);
              const pct =
                loan.totalDue > 0
                  ? Math.min(100, Math.round((loan.amountRepaid / loan.totalDue) * 100))
                  : 100;
              const isLenderOffer =
                loan.lenderId !== 'BANK' && loan.createdBy === loan.lenderId;
              const canRespond =
                loan.status === 'pending' &&
                (isLenderOffer
                  ? currentPlayerId === loan.borrowerId
                  : loan.lenderId === 'BANK'
                    ? isBanker
                    : currentPlayerId === loan.lenderId);
              const canWithdrawOffer =
                loan.status === 'pending' &&
                !canRespond &&
                (currentPlayerId === loan.borrowerId ||
                  currentPlayerId === loan.lenderId ||
                  (loan.lenderId === 'BANK' && isBanker));
              const canRepay =
                loan.status === 'active' &&
                (currentPlayerId === loan.borrowerId || isBanker);

              return (
                <motion.article
                  key={loan.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="flex flex-wrap items-center gap-1.5 font-display font-bold text-base text-slate-900 dark:text-slate-100">
                          <span className="truncate">{loan.lenderName}</span>
                          <span
                            className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 shrink-0"
                            aria-label="lends to"
                          >
                            <ArrowRight size={12} strokeWidth={2.5} />
                          </span>
                          <span className="truncate">{loan.borrowerName}</span>
                        </h3>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 font-num">
                          {loan.interestPercent}% interest · {formatTimeShort(loan.createdAt)}
                        </p>
                      </div>
                      <span className="text-xs shrink-0">{statusText(loan.status)}</span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">Principal</p>
                        <p className="font-num text-base font-bold text-slate-900 dark:text-slate-100">
                          {formatMoney(loan.principal, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">Total Due</p>
                        <p className="font-num text-base font-bold text-slate-900 dark:text-slate-100">
                          {formatMoney(loan.totalDue, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">Remaining</p>
                        <p className="font-num text-base font-bold text-amber-600 dark:text-amber-400">
                          {formatMoney(remaining, currency)}
                        </p>
                      </div>
                    </div>

                    {loan.status === 'active' || loan.status === 'repaid' ? (
                      <div className="space-y-1">
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="font-num text-xs text-slate-400 dark:text-slate-500">
                          {formatMoney(loan.amountRepaid, currency)} repaid ({pct}%)
                        </p>
                      </div>
                    ) : null}

                    {loan.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{loan.note}</p>
                    )}
                  </div>

                  {(canRespond || canWithdrawOffer || canRepay) && (
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {canRespond && (
                        <>
                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            onClick={() =>
                              void roomService
                                .respondLoan({
                                  loanId: loan.id,
                                  decision: 'approve',
                                })
                                .catch(() => {})
                            }
                            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5"
                          >
                            <Check size={15} />
                            {isLenderOffer ? 'Accept Offer' : 'Approve'}
                          </motion.button>
                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            onClick={() =>
                              void roomService
                                .respondLoan({
                                  loanId: loan.id,
                                  decision: 'decline',
                                })
                                .catch(() => {})
                            }
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold"
                          >
                            Decline
                          </motion.button>
                        </>
                      )}

                      {canWithdrawOffer && (
                        <div className="w-full flex items-center justify-between gap-2">
                          <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                            Waiting for{' '}
                            {isLenderOffer ? loan.borrowerName : loan.lenderName}
                          </span>
                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            onClick={() =>
                              void roomService
                                .respondLoan({
                                  loanId: loan.id,
                                  decision: 'decline',
                                })
                                .catch(() => {})
                            }
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                          >
                            Cancel
                          </motion.button>
                        </div>
                      )}

                      {canRepay && (
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() => openRepayModal(loan)}
                          className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold"
                        >
                          Repay Loan
                        </motion.button>
                      )}
                    </div>
                  )}
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <AnimatePresence>
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => setCreateOpen(false)}
              aria-hidden="true"
            />
            <motion.form
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleCreateLoan}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-6 sm:pb-5 pb-safe space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                  New Loan
                </h3>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    htmlFor="loan-lender"
                  >
                    Lender
                  </label>
                  <ModernSelect
                    id="loan-lender"
                    accent="amber"
                    sheetTitle="Select Lender"
                    value={lenderId}
                    onChange={(nextLender) => {
                      setLenderId(nextLender);
                      if (!isBanker && nextLender !== currentPlayerId) {
                        setBorrowerId(currentPlayerId || '');
                      } else if (nextLender === borrowerId) {
                        const fallback = room.players.find((p) => p.id !== nextLender);
                        if (fallback) setBorrowerId(fallback.id);
                      }
                    }}
                    options={[
                      {
                        value: 'BANK',
                        label: 'Bank',
                        sublabel: 'Table Vault',
                        icon: (
                          <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                            <Landmark size={14} />
                          </span>
                        ),
                      },
                      ...room.players
                        .filter((p) => p.id !== borrowerId)
                        .map(
                          (p): ModernSelectOption => ({
                            value: p.id,
                            label: p.name,
                            sublabel: p.isBanker ? 'Banker' : 'Player',
                            avatar: {
                              name: p.name,
                              color: p.color,
                              photoUrl: p.photoUrl,
                              isBanker: p.isBanker,
                            },
                          })
                        ),
                    ]}
                  />
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    htmlFor="loan-borrower"
                  >
                    Borrower
                  </label>
                  <ModernSelect
                    id="loan-borrower"
                    accent="amber"
                    sheetTitle="Select Borrower"
                    value={borrowerId}
                    onChange={setBorrowerId}
                    disabled={!isBanker && lenderId !== currentPlayerId}
                    options={room.players
                      .filter((p) => p.id !== lenderId)
                      .map(
                        (p): ModernSelectOption => ({
                          value: p.id,
                          label: p.name,
                          sublabel: p.isBanker ? 'Banker' : 'Player',
                          avatar: {
                            name: p.name,
                            color: p.color,
                            photoUrl: p.photoUrl,
                            isBanker: p.isBanker,
                          },
                        })
                      )}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    htmlFor="loan-principal"
                  >
                    Amount ({currency})
                  </label>
                  <input
                    id="loan-principal"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={principalInput}
                    onChange={(e) => setPrincipalInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-lg font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
                    required
                  />
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    htmlFor="loan-interest"
                  >
                    Interest (%)
                  </label>
                  <input
                    id="loan-interest"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={200}
                    value={interestInput}
                    onChange={(e) => setInterestInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-lg font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 px-3.5 py-2.5 flex items-center justify-between text-sm">
                <span className="text-amber-900 dark:text-amber-200 font-medium">Total Due</span>
                <span className="font-num text-base font-bold text-amber-700 dark:text-amber-300">
                  {formatMoney(totalDuePreview, currency)}
                </span>
              </div>

              <input
                id="loan-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Note (optional)"
                maxLength={80}
                className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
              />

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold text-base transition-colors"
              >
                {(lenderId === 'BANK' && isBanker) || lenderId === currentPlayerId
                  ? 'Issue Loan'
                  : 'Request Loan'}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {repayingLoan && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => setRepayingLoan(null)}
              aria-hidden="true"
            />
            <motion.form
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleRepaySubmit}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-6 sm:pb-5 pb-safe space-y-4"
            >
              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                  Repay {repayingLoan.lenderName}
                </h3>
                <button
                  type="button"
                  onClick={() => setRepayingLoan(null)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>

              <p className="text-sm text-slate-500 dark:text-slate-400">
                Remaining:{' '}
                <span className="font-num font-bold text-slate-900 dark:text-slate-100">
                  {formatMoney(repayingLoan.totalDue - repayingLoan.amountRepaid, currency)}
                </span>
              </p>

              <div>
                <input
                  id="repay-amount"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={repayingLoan.totalDue - repayingLoan.amountRepaid}
                  value={repayAmountInput}
                  onChange={(e) => setRepayAmountInput(e.target.value)}
                  className="w-full min-h-[50px] px-4 py-2 text-2xl font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  required
                />
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setRepayAmountInput(
                        String(
                          Math.max(
                            1,
                            Math.round((repayingLoan.totalDue - repayingLoan.amountRepaid) / 2)
                          )
                        )
                      )
                    }
                    className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRepayAmountInput(
                        String(repayingLoan.totalDue - repayingLoan.amountRepaid)
                      )
                    }
                    className="min-h-[44px] rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
                  >
                    Pay Full
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-base transition-colors"
              >
                Confirm Repayment
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
