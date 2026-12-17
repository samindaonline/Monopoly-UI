import {
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setAgreementFilter,
  type AgreementFilter,
} from '../store/slices/agreementsSlice';
import type { Agreement } from '../types/monopoly';
import { formatMoney, formatTimeShort } from '../utils/format';
import { playClauseMarked } from '../utils/soundEffects';
import { PlayerAvatar } from './PlayerAvatar';

const FILTER_OPTIONS: Array<{ id: AgreementFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'active', label: 'Active' },
  { id: 'settled', label: 'Settled' },
];

interface DraftClause {
  tempId: string;
  label: string;
  providerRole: 'proposer' | 'counterparty';
  totalUses: number;
}

export function AgreementsView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const { items, filterStatus } = useAppSelector((s) => s.agreements);
  const currency = room.settings?.currencySymbol || '$';
  const currentPlayerId = room.currentPlayerId;
  const isBanker = currentPlayerId === room.bankerId;
  const otherPlayers = room.players.filter((p) => p.id !== currentPlayerId);
  const currentPlayer = room.players.find((p) => p.id === currentPlayerId);

  // Create modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [counterpartyId, setCounterpartyId] = useState(otherPlayers[0]?.id || '');
  const [title, setTitle] = useState('');
  const [terms, setTerms] = useState('');

  const [draftClauses, setDraftClauses] = useState<DraftClause[]>([]);
  const [clauseLabel, setClauseLabel] = useState('');
  const [clauseProviderRole, setClauseProviderRole] = useState<'proposer' | 'counterparty'>(
    'proposer'
  );
  const [clauseUses, setClauseUses] = useState(4);

  // Inline clause addition on pending cards
  const [addingClauseForId, setAddingClauseForId] = useState<string | null>(null);
  const [inlineLabel, setInlineLabel] = useState('');
  const [inlineProviderRole, setInlineProviderRole] = useState<'proposer' | 'counterparty'>(
    'proposer'
  );
  const [inlineUses, setInlineUses] = useState(4);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filterStatus === 'all') return items;
    return items.filter((a) => a.status === filterStatus);
  }, [items, filterStatus]);

  const selectedPartner = otherPlayers.find((p) => p.id === counterpartyId) || otherPlayers[0];

  const handleOpenModal = () => {
    setCounterpartyId(otherPlayers[0]?.id || '');
    setTitle('');
    setTerms('');
    setDraftClauses([]);
    setClauseLabel('');
    setClauseProviderRole('proposer');
    setClauseUses(4);
    setModalOpen(true);
  };

  const clampUses = (val: number) => Math.max(1, Math.min(100, Math.round(val) || 1));

  const handleAddDraftClause = () => {
    const trimmed = clauseLabel.trim().slice(0, 80);
    if (!trimmed || draftClauses.length >= 10) return;

    setDraftClauses((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: trimmed,
        providerRole: clauseProviderRole,
        totalUses: clampUses(clauseUses),
      },
    ]);
    setClauseLabel('');
    setClauseUses(4);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterpartyId || !title.trim()) return;

    const pendingDraft = clauseLabel.trim().slice(0, 80);
    const finalClauses = [...draftClauses];
    if (pendingDraft && finalClauses.length < 10) {
      finalClauses.push({
        tempId: 'pending',
        label: pendingDraft,
        providerRole: clauseProviderRole,
        totalUses: clampUses(clauseUses),
      });
    }

    if (!terms.trim() && finalClauses.length === 0) return;

    void roomService
      .createAgreement({
        counterpartyId,
        title: title.trim(),
        terms: terms.trim(),
        clauses: finalClauses.map((c) => ({
          label: c.label,
          providerRole: c.providerRole,
          totalUses: c.totalUses,
        })),
        cashTransferAmount: 0,
        cashDirection: 'none',
        settleOnAccept: false,
      })
      .catch(() => {});
    setModalOpen(false);
  };

  const openInlineClauseForm = (ag: Agreement) => {
    const amProposer = currentPlayerId === ag.proposerId;
    setAddingClauseForId(ag.id);
    setInlineLabel('');
    setInlineProviderRole(amProposer ? 'proposer' : 'counterparty');
    setInlineUses(4);
  };

  const handleSubmitInlineClause = async (e: React.FormEvent, ag: Agreement) => {
    e.preventDefault();
    const label = inlineLabel.trim().slice(0, 80);
    if (!label) return;

    setBusyKey(`add_${ag.id}`);
    try {
      const ok = await roomService.addAgreementClause({
        agreementId: ag.id,
        label,
        providerRole: inlineProviderRole,
        totalUses: clampUses(inlineUses),
      });
      if (ok) {
        setAddingClauseForId(null);
        setInlineLabel('');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkClauseUsed = async (agreementId: string, clauseId: string) => {
    setBusyKey(`use_${clauseId}`);
    try {
      const ok = await roomService.markAgreementClauseUsed({ agreementId, clauseId });
      if (ok) {
        playClauseMarked();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case 'pending':
        return <span className="text-amber-600 dark:text-amber-400 font-semibold">Pending</span>;
      case 'active':
        return <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Active</span>;
      case 'settled':
        return <span className="text-violet-600 dark:text-violet-400 font-semibold">Completed</span>;
      case 'declined':
        return <span className="text-rose-600 dark:text-rose-400 font-semibold">Declined</span>;
      default:
        return <span className="text-slate-400 dark:text-slate-500 font-semibold">Voided</span>;
    }
  };

  const hasSubmitContent =
    title.trim().length > 0 &&
    (terms.trim().length > 0 || draftClauses.length > 0 || clauseLabel.trim().length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => dispatch(setAgreementFilter(tab.id))}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filterStatus === tab.id
                  ? 'bg-violet-600 text-white'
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
          disabled={otherPlayers.length === 0}
          onClick={handleOpenModal}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus size={17} />
          New Deal
        </motion.button>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <FileText size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
            No agreements yet
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 gap-4">
          <AnimatePresence initial={false}>
            {filtered.map((ag) => {
              const isParticipant =
                currentPlayerId === ag.proposerId || currentPlayerId === ag.counterpartyId;
              const requiredApproverId = ag.pendingApprovalBy || ag.counterpartyId;
              const isRequiredApprover = currentPlayerId === requiredApproverId;
              const requiredApproverName =
                requiredApproverId === ag.proposerId ? ag.proposerName : ag.counterpartyName;

              const amProposer = currentPlayerId === ag.proposerId;
              const inlineOpen = addingClauseForId === ag.id;
              const hasLegacyCash = ag.cashTransferAmount > 0 && ag.cashDirection !== 'none';
              const payerName =
                ag.cashDirection === 'proposer_pays' ? ag.proposerName : ag.counterpartyName;
              const receiverName =
                ag.cashDirection === 'proposer_pays' ? ag.counterpartyName : ag.proposerName;

              return (
                <motion.article
                  key={ag.id}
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
                        <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                          {ag.title}
                        </h3>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 font-num">
                          {ag.proposerName} &amp; {ag.counterpartyName} ·{' '}
                          {formatTimeShort(ag.createdAt)}
                        </p>
                      </div>
                      <span className="text-xs shrink-0">{statusLabel(ag.status)}</span>
                    </div>

                    {ag.terms && (
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ag.terms}
                      </p>
                    )}

                    {ag.clauses.length > 0 && (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                        {ag.clauses.map((clause) => {
                          const total = Math.max(1, clause.totalUses);
                          const remaining = Math.max(0, total - clause.usedCount);
                          const isExhausted = remaining === 0;
                          const canMarkUsed =
                            ag.status === 'active' &&
                            clause.providerId === currentPlayerId &&
                            !isExhausted;
                          const pct = Math.min(100, Math.round((clause.usedCount / total) * 100));

                          return (
                            <div key={clause.id} className="py-3 first:pt-2.5 last:pb-0 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <p
                                    className={`text-sm font-semibold ${
                                      isExhausted
                                        ? 'text-slate-400 dark:text-slate-500 line-through'
                                        : 'text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    {clause.label}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                                    <span className="font-medium text-slate-800 dark:text-slate-200">
                                      {clause.providerName}
                                    </span>
                                    <span
                                      className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 shrink-0"
                                      aria-label="grants free pass to"
                                    >
                                      <ArrowRight size={11} strokeWidth={2.5} />
                                    </span>
                                    <span className="font-medium text-slate-800 dark:text-slate-200">
                                      {clause.beneficiaryName}
                                    </span>
                                  </div>
                                </div>

                                <span
                                  className={`font-num text-xs font-bold shrink-0 ${
                                    isExhausted
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {isExhausted
                                    ? `Done (${total}/${total})`
                                    : `${remaining} / ${total} left`}
                                </span>
                              </div>

                              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full transition-all duration-300 ${
                                    isExhausted ? 'bg-emerald-500' : 'bg-violet-500'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>

                              {canMarkUsed && (
                                <div className="pt-0.5">
                                  <motion.button
                                    whileTap={{ scale: 0.97 }}
                                    type="button"
                                    disabled={busyKey === `use_${clause.id}`}
                                    onClick={() => void handleMarkClauseUsed(ag.id, clause.id)}
                                    className="w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5"
                                  >
                                    <CheckCircle2 size={15} />
                                    {busyKey === `use_${clause.id}`
                                      ? 'Marking...'
                                      : `Mark Used by ${clause.beneficiaryName}`}
                                  </motion.button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {hasLegacyCash && (
                      <div className="inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300 pt-1">
                        <span>{payerName}</span>
                        <span
                          className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 shrink-0"
                          aria-label="pays"
                        >
                          <ArrowRight size={11} strokeWidth={2.5} />
                        </span>
                        <span>{receiverName}</span>
                        <span className="font-num font-bold">
                          {formatMoney(ag.cashTransferAmount, currency)}
                        </span>
                        {ag.cashSettled && (
                          <span className="text-emerald-600 dark:text-emerald-400">· Paid</span>
                        )}
                      </div>
                    )}

                    {ag.status === 'pending' && isParticipant && ag.clauses.length < 10 && (
                      <div className="pt-1">
                        {!inlineOpen ? (
                          <button
                            type="button"
                            onClick={() => openInlineClauseForm(ag)}
                            className="min-h-[40px] text-xs font-semibold text-violet-700 dark:text-violet-400 hover:text-violet-800 dark:hover:text-violet-300 inline-flex items-center gap-1.5"
                          >
                            <Plus size={15} />
                            Add property clause
                          </button>
                        ) : (
                          <form
                            onSubmit={(e) => void handleSubmitInlineClause(e, ag)}
                            className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Add Clause (both players must agree)
                              </span>
                              <button
                                type="button"
                                onClick={() => setAddingClauseForId(null)}
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                aria-label="Close clause form"
                              >
                                <X size={16} />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                              <button
                                type="button"
                                onClick={() =>
                                  setInlineProviderRole(amProposer ? 'proposer' : 'counterparty')
                                }
                                className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                                  inlineProviderRole === (amProposer ? 'proposer' : 'counterparty')
                                    ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                              >
                                I give them
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setInlineProviderRole(amProposer ? 'counterparty' : 'proposer')
                                }
                                className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                                  inlineProviderRole === (amProposer ? 'counterparty' : 'proposer')
                                    ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                              >
                                They give me
                              </button>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={inlineLabel}
                                onChange={(e) => setInlineLabel(e.target.value)}
                                placeholder="Property or perk (e.g. Airport)"
                                maxLength={80}
                                className="flex-1 min-h-[44px] px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-violet-600"
                                required
                              />

                              <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-1.5 min-h-[44px]">
                                <button
                                  type="button"
                                  onClick={() => setInlineUses((u) => Math.max(1, u - 1))}
                                  className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                                  aria-label="Decrease free times"
                                >
                                  <Minus size={14} />
                                </button>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={100}
                                  value={inlineUses}
                                  onChange={(e) =>
                                    setInlineUses(
                                      Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1)))
                                    )
                                  }
                                  aria-label="Free uses count"
                                  className="w-11 text-center text-sm font-num font-bold text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => setInlineUses((u) => Math.min(100, u + 1))}
                                  className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                                  aria-label="Increase free times"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            </div>

                            <button
                              type="submit"
                              disabled={!inlineLabel.trim() || busyKey === `add_${ag.id}`}
                              className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold"
                            >
                              {busyKey === `add_${ag.id}`
                                ? 'Adding...'
                                : 'Add & Request Agreement'}
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {ag.status === 'pending' && isRequiredApprover && (
                      <>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() =>
                            void roomService
                              .respondAgreement({
                                agreementId: ag.id,
                                decision: 'accept',
                              })
                              .catch(() => {})
                          }
                          className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Check size={15} />
                          Agree &amp; Accept
                        </motion.button>
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() =>
                            void roomService
                              .respondAgreement({
                                agreementId: ag.id,
                                decision: 'decline',
                              })
                              .catch(() => {})
                          }
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold whitespace-nowrap"
                        >
                          Decline
                        </motion.button>
                      </>
                    )}

                    {ag.status === 'pending' &&
                      !isRequiredApprover &&
                      (isParticipant || isBanker) && (
                        <>
                          <span className="flex-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                            Waiting for {requiredApproverName} to agree
                          </span>
                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            onClick={() =>
                              void roomService
                                .respondAgreement({
                                  agreementId: ag.id,
                                  decision: 'void',
                                })
                                .catch(() => {})
                            }
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold whitespace-nowrap"
                          >
                            Cancel
                          </motion.button>
                        </>
                      )}

                    {ag.status === 'active' && isParticipant && (() => {
                      const hasPendingCounts =
                        ag.clauses.length > 0 &&
                        ag.clauses.some((c) => c.usedCount < Math.max(1, c.totalUses));
                      const hasUnpaidLegacyCash = ag.cashTransferAmount > 0 && !ag.cashSettled;
                      const requesterId = ag.cancelRequestedBy;
                      const requesterName =
                        requesterId === ag.proposerId ? ag.proposerName : ag.counterpartyName;
                      const otherPartnerName =
                        currentPlayerId === ag.proposerId ? ag.counterpartyName : ag.proposerName;

                      return (
                        <div className="w-full space-y-2.5">
                          {hasPendingCounts && (
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              Mark all pass counts used to complete this deal.
                            </p>
                          )}

                          {hasUnpaidLegacyCash && !hasPendingCounts && (
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              onClick={() =>
                                void roomService
                                  .respondAgreement({
                                    agreementId: ag.id,
                                    decision: 'settle',
                                  })
                                  .catch(() => {})
                              }
                              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-semibold font-num"
                            >
                              Settle {formatMoney(ag.cashTransferAmount, currency)}
                            </motion.button>
                          )}

                          {!requesterId ? (
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              onClick={() =>
                                void roomService.requestAgreementCancel(ag.id).catch(() => {})
                              }
                              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold"
                            >
                              Request Cancel (Requires Both)
                            </motion.button>
                          ) : requesterId === currentPlayerId ? (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                Cancel requested · Waiting for {otherPartnerName}
                              </span>
                              <motion.button
                                whileTap={{ scale: 0.97 }}
                                type="button"
                                onClick={() =>
                                  void roomService
                                    .respondAgreementCancel({
                                      agreementId: ag.id,
                                      decision: 'withdraw',
                                    })
                                    .catch(() => {})
                                }
                                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold"
                              >
                                Withdraw
                              </motion.button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                                {requesterName} asked to cancel this agreement
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <motion.button
                                  whileTap={{ scale: 0.97 }}
                                  type="button"
                                  onClick={() =>
                                    void roomService
                                      .respondAgreementCancel({
                                        agreementId: ag.id,
                                        decision: 'agree',
                                      })
                                      .catch(() => {})
                                  }
                                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
                                >
                                  Agree to Cancel
                                </motion.button>
                                <motion.button
                                  whileTap={{ scale: 0.97 }}
                                  type="button"
                                  onClick={() =>
                                    void roomService
                                      .respondAgreementCancel({
                                        agreementId: ag.id,
                                        decision: 'keep',
                                      })
                                      .catch(() => {})
                                  }
                                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold whitespace-nowrap"
                                >
                                  Keep Active
                                </motion.button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* User-Friendly New Agreement Sheet / Modal */}
      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/45 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => setModalOpen(false)}
              aria-hidden="true"
            />
            <motion.form
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleCreate}
              className="relative z-10 w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[92vh] sm:max-h-[88vh]"
            >
              <div className="px-5 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden" />
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                      New Deal
                    </h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      Agree on free passes or property terms with another player.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    aria-label="Close"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                {/* 1. Deal Partner */}
                <div>
                  <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    1. Select Player
                  </span>
                  <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2">
                    {otherPlayers.map((p) => {
                      const active = p.id === counterpartyId;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setCounterpartyId(p.id)}
                          className={`min-h-[48px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                            active
                              ? 'border-violet-600 dark:border-violet-500 bg-violet-50/70 dark:bg-violet-950/50'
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
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {p.name}
                            </p>
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                              {p.isBanker ? 'Banker' : 'Player'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Deal Title */}
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="ag-title"
                  >
                    2. Deal Name
                  </label>
                  <input
                    id="ag-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Airport & Railroad Free Pass"
                    maxLength={60}
                    className="w-full min-h-[46px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-violet-600"
                    required
                  />
                </div>

                {/* 3. Property / Free-Pass Clauses */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      3. Property Free-Pass Clauses ({draftClauses.length}/10)
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      Partner can add more before accepting
                    </span>
                  </div>

                  {draftClauses.length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl bg-slate-50/60 dark:bg-slate-800/40 px-3">
                      {draftClauses.map((dc) => {
                        const giver =
                          dc.providerRole === 'proposer'
                            ? currentPlayer?.name || 'You'
                            : selectedPartner?.name || 'Partner';
                        const receiver =
                          dc.providerRole === 'proposer'
                            ? selectedPartner?.name || 'Partner'
                            : currentPlayer?.name || 'You';
                        return (
                          <div
                            key={dc.tempId}
                            className="py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {dc.label}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                <span>{giver}</span>
                                <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 shrink-0">
                                  <ArrowRight size={10} strokeWidth={2.5} />
                                </span>
                                <span>{receiver}</span>
                                <span className="font-num font-bold text-violet-700 dark:text-violet-300">
                                  · {dc.totalUses}× free
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftClauses((prev) =>
                                  prev.filter((item) => item.tempId !== dc.tempId)
                                )
                              }
                              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg shrink-0"
                              aria-label="Remove clause"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {draftClauses.length < 10 && (
                    <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setClauseProviderRole('proposer')}
                          className={`min-h-[42px] px-2.5 rounded-lg text-xs sm:text-sm font-semibold truncate transition-colors ${
                            clauseProviderRole === 'proposer'
                              ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          I give {selectedPartner?.name || 'them'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setClauseProviderRole('counterparty')}
                          className={`min-h-[42px] px-2.5 rounded-lg text-xs sm:text-sm font-semibold truncate transition-colors ${
                            clauseProviderRole === 'counterparty'
                              ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {selectedPartner?.name || 'They'} give me
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="ag-clause-label"
                          type="text"
                          value={clauseLabel}
                          onChange={(e) => setClauseLabel(e.target.value)}
                          placeholder="Property or perk (e.g. Airport)"
                          maxLength={80}
                          className="flex-1 min-h-[46px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-violet-600"
                        />

                        <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-2 min-h-[46px] shrink-0">
                          <button
                            type="button"
                            onClick={() => setClauseUses((u) => Math.max(1, u - 1))}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                            aria-label="Decrease free times"
                          >
                            <Minus size={15} />
                          </button>
                          <div className="flex items-baseline gap-1 px-1">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={100}
                              value={clauseUses}
                              onChange={(e) =>
                                setClauseUses(
                                  Math.max(
                                    1,
                                    Math.min(100, Math.round(Number(e.target.value) || 1))
                                  )
                                )
                              }
                              aria-label="Times free"
                              className="w-10 text-center text-base font-num font-bold text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none"
                            />
                            <span className="text-xs text-slate-500 dark:text-slate-400">times</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setClauseUses((u) => Math.min(100, u + 1))}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                            aria-label="Increase free times"
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!clauseLabel.trim()}
                        onClick={handleAddDraftClause}
                        className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-violet-50 dark:hover:bg-violet-950/60 text-slate-700 dark:text-slate-200 hover:text-violet-700 dark:hover:text-violet-300 disabled:opacity-45 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Plus size={16} />
                        Add Clause to Deal
                      </button>
                    </div>
                  )}
                </div>

                {/* 4. Optional Notes */}
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="ag-terms"
                  >
                    4. Extra Notes{' '}
                    {draftClauses.length > 0 || clauseLabel.trim() ? '(Optional)' : ''}
                  </label>
                  <textarea
                    id="ag-terms"
                    rows={2}
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    placeholder="Any extra conditions..."
                    maxLength={240}
                    className="w-full px-3.5 py-2.5 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-violet-600"
                    required={draftClauses.length === 0 && clauseLabel.trim().length === 0}
                  />
                </div>
              </div>

              <div className="p-4 sm:px-5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-b-none sm:rounded-b-2xl pb-safe shrink-0">
                <button
                  type="submit"
                  disabled={!hasSubmitContent}
                  className="w-full min-h-[48px] rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold text-base transition-colors"
                >
                  Send Deal Proposal
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
