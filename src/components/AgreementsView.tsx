import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useCallback, useMemo, useState } from 'react';
import { MONOPOLY_GLOBAL_SPACES, resolveSpaceDeed } from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setAgreementFilter,
  type AgreementFilter,
} from '../store/slices/agreementsSlice';
import {
  isProposedTradeStatus,
  type Agreement,
  type AgreementCashDirection,
  type PropertyDeedData,
} from '../types/monopoly';
import { formatMoney, formatTimeShort } from '../utils/format';
import { getActivePledgedSpaceIndexes } from '../utils/bankLoanCalculator';
import { PlayerAvatar } from './PlayerAvatar';

const FILTER_OPTIONS: Array<{ id: AgreementFilter; labelKey: string }> = [
  { id: 'all', labelKey: 'agreements.filterAll' },
  { id: 'proposed', labelKey: 'agreements.filterPending' },
  { id: 'active', labelKey: 'agreements.filterActive' },
  { id: 'settled', labelKey: 'agreements.filterSettled' },
];

interface ConfirmDeleteState {
  trade: Agreement;
  mode: 'cancel_proposal' | 'decline_proposal' | 'cancel_active';
}

function getPlayerOwnedDeeds(
  playerId: string | undefined,
  deedLookup: Map<number, PropertyDeedData>,
  pledgedSet: Set<number>,
  buildingsBlockedLabel: string,
  pledgedBlockedLabel: string
) {
  if (!playerId) {
    return [] as Array<{
      spaceIndex: number;
      deed: PropertyDeedData;
      blockedReason: string | null;
    }>;
  }
  const list: Array<{
    spaceIndex: number;
    deed: PropertyDeedData;
    blockedReason: string | null;
  }> = [];
  for (const space of MONOPOLY_GLOBAL_SPACES) {
    if (!space.defaultDeed) continue;
    const deed = deedLookup.get(space.index);
    if (!deed || deed.ownerId !== playerId) continue;
    if (deed.ownershipStatus !== 'owned' && deed.ownershipStatus !== 'mortgaged') {
      continue;
    }

    let blockedReason: string | null = null;
    if (deed.hasHotel || deed.houses > 0) {
      blockedReason = buildingsBlockedLabel;
    } else if (pledgedSet.has(space.index)) {
      blockedReason = pledgedBlockedLabel;
    }
    list.push({ spaceIndex: space.index, deed, blockedReason });
  }
  return list;
}

const DeedPill = memo(function DeedPill({
  spaceIndex,
  deed,
  mortgagedLabel,
}: {
  spaceIndex: number;
  deed: PropertyDeedData | undefined;
  mortgagedLabel: string;
}) {
  const base = MONOPOLY_GLOBAL_SPACES[spaceIndex];
  const name = deed?.propertyName || base?.name || `#${spaceIndex}`;
  const color = deed?.colorHex || '#64748B';
  const mortgaged = deed?.ownershipStatus === 'mortgaged';
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-100">
      <span
        className="w-2.5 h-2.5 rounded-xs shrink-0"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <span className="truncate max-w-[140px]">{name}</span>
      {mortgaged && (
        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
          ({mortgagedLabel})
        </span>
      )}
    </span>
  );
});

export function AgreementsView() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const loans = useAppSelector((s) => s.loans.items);
  const { items, filterStatus } = useAppSelector((s) => s.agreements);
  const currency = room.settings?.currencySymbol || '$';
  const currentPlayerId = room.currentPlayerId;
  const otherPlayers = useMemo(
    () => room.players.filter((p) => p.id !== currentPlayerId && !p.isBankrupt),
    [room.players, currentPlayerId]
  );
  const currentPlayer = room.players.find((p) => p.id === currentPlayerId);

  // Create / Edit trade modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Agreement | null>(null);
  const [counterpartyId, setCounterpartyId] = useState(otherPlayers[0]?.id || '');
  const [title, setTitle] = useState('');
  const [terms, setTerms] = useState('');

  // Property swap selection (Party A = proposer, Party B = counterparty)
  const [partyAPropIndexes, setPartyAPropIndexes] = useState<number[]>([]);
  const [partyBPropIndexes, setPartyBPropIndexes] = useState<number[]>([]);

  // Cash offer selection
  const [cashDirection, setCashDirection] = useState<AgreementCashDirection>('none');
  const [cashAmountInput, setCashAmountInput] = useState('');

  // Confirmation modal for delete/cancel
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const pledgedSet = useMemo(() => getActivePledgedSpaceIndexes(loans), [loans]);

  const deedLookup = useMemo(() => {
    const map = new Map<number, PropertyDeedData>();
    for (const space of MONOPOLY_GLOBAL_SPACES) {
      if (!space.defaultDeed) continue;
      const deed = resolveSpaceDeed(space, spaceOverrides[space.index]);
      if (deed) {
        map.set(space.index, deed);
      }
    }
    return map;
  }, [spaceOverrides]);

  const buildingsBlockedLabel = t('agreements.deedHasBuildings');
  const pledgedBlockedLabel = t('agreements.deedLoanPledged');

  const visibleTrades = useMemo(
    () => items.filter((a) => a.status !== 'declined' && a.status !== 'voided'),
    [items]
  );

  const filtered = useMemo(() => {
    if (filterStatus === 'all') return visibleTrades;
    if (filterStatus === 'proposed') {
      return visibleTrades.filter((a) => isProposedTradeStatus(a.status));
    }
    return visibleTrades.filter((a) => a.status === filterStatus);
  }, [visibleTrades, filterStatus]);

  const proposedCount = useMemo(
    () => visibleTrades.filter((a) => isProposedTradeStatus(a.status)).length,
    [visibleTrades]
  );
  const activeCount = useMemo(
    () => visibleTrades.filter((a) => a.status === 'active').length,
    [visibleTrades]
  );

  const partyAId = editingTrade ? editingTrade.proposerId : currentPlayerId || '';
  const partyBId = editingTrade ? editingTrade.counterpartyId : counterpartyId;
  const partyAPlayer = room.players.find((p) => p.id === partyAId);
  const partyBPlayer =
    room.players.find((p) => p.id === partyBId) || (!editingTrade ? otherPlayers[0] : undefined);
  const partyAName = editingTrade?.proposerName || partyAPlayer?.name || t('common.you');
  const partyBName =
    editingTrade?.counterpartyName || partyBPlayer?.name || t('agreements.partnerFallback');

  const partyADeeds = useMemo(
    () =>
      getPlayerOwnedDeeds(
        partyAId,
        deedLookup,
        pledgedSet,
        buildingsBlockedLabel,
        pledgedBlockedLabel
      ),
    [partyAId, deedLookup, pledgedSet, buildingsBlockedLabel, pledgedBlockedLabel]
  );
  const partyBDeeds = useMemo(
    () =>
      getPlayerOwnedDeeds(
        partyBPlayer?.id,
        deedLookup,
        pledgedSet,
        buildingsBlockedLabel,
        pledgedBlockedLabel
      ),
    [partyBPlayer?.id, deedLookup, pledgedSet, buildingsBlockedLabel, pledgedBlockedLabel]
  );

  const handleOpenCreateModal = () => {
    setEditingTrade(null);
    setCounterpartyId(otherPlayers[0]?.id || '');
    setTitle('');
    setTerms('');
    setPartyAPropIndexes([]);
    setPartyBPropIndexes([]);
    setCashDirection('none');
    setCashAmountInput('');
    setModalOpen(true);
  };

  const handleOpenEditModal = (trade: Agreement) => {
    setEditingTrade(trade);
    setCounterpartyId(trade.counterpartyId);
    setTitle(trade.title);
    setTerms(trade.terms || '');
    setPartyAPropIndexes([...(trade.partyAPropertyIndexes || [])]);
    setPartyBPropIndexes([...(trade.partyBPropertyIndexes || [])]);
    setCashDirection(trade.cashTransferAmount > 0 ? trade.cashDirection : 'none');
    setCashAmountInput(trade.cashTransferAmount > 0 ? String(trade.cashTransferAmount) : '');
    setModalOpen(true);
  };

  const togglePropertySelection = (side: 'A' | 'B', spaceIndex: number) => {
    if (side === 'A') {
      setPartyAPropIndexes((prev) =>
        prev.includes(spaceIndex) ? prev.filter((i) => i !== spaceIndex) : [...prev, spaceIndex]
      );
    } else {
      setPartyBPropIndexes((prev) =>
        prev.includes(spaceIndex) ? prev.filter((i) => i !== spaceIndex) : [...prev, spaceIndex]
      );
    }
  };

  const parsedCashAmount =
    cashDirection === 'none'
      ? 0
      : Math.max(0, Math.min(100000000, Math.round(Number(cashAmountInput) || 0)));

  const hasSubmitContent =
    title.trim().length > 0 &&
    (terms.trim().length > 0 ||
      parsedCashAmount > 0 ||
      partyAPropIndexes.length > 0 ||
      partyBPropIndexes.length > 0);

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSubmitContent) return;
    if (!editingTrade && (!partyBPlayer?.id || !title.trim())) return;

    const effectiveCashDirection: AgreementCashDirection =
      parsedCashAmount > 0 ? cashDirection : 'none';

    setBusyKey(editingTrade ? `save_${editingTrade.id}` : 'create_trade');
    try {
      const ok = editingTrade
        ? await roomService.updateTradeProposal({
            agreementId: editingTrade.id,
            title: title.trim(),
            terms: terms.trim(),
            cashTransferAmount: parsedCashAmount,
            cashDirection: effectiveCashDirection,
            partyAPropertyIndexes: partyAPropIndexes,
            partyBPropertyIndexes: partyBPropIndexes,
          })
        : await roomService.createAgreement({
            counterpartyId: partyBPlayer!.id,
            title: title.trim(),
            terms: terms.trim(),
            cashTransferAmount: parsedCashAmount,
            cashDirection: effectiveCashDirection,
            settleOnAccept: parsedCashAmount > 0,
            partyAPropertyIndexes: partyAPropIndexes,
            partyBPropertyIndexes: partyBPropIndexes,
          });
      if (ok) {
        setModalOpen(false);
        setEditingTrade(null);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleApproval = async (tradeId: string, approve: boolean) => {
    setBusyKey(`approve_${tradeId}`);
    try {
      await roomService.toggleTradeApproval({ agreementId: tradeId, approve });
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmDeleteAction = async () => {
    if (!confirmDelete) return;
    const { trade, mode } = confirmDelete;
    setBusyKey(`delete_${trade.id}`);
    try {
      if (mode === 'cancel_active') {
        await roomService.respondAgreementCancel({ agreementId: trade.id, decision: 'agree' });
      } else {
        await roomService.cancelTradeProposal(trade.id);
      }
      setConfirmDelete(null);
    } finally {
      setBusyKey(null);
    }
  };

  const statusBadge = (status: Agreement['status']) => {
    if (isProposedTradeStatus(status)) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-amber-100/90 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
          {t('agreements.statusPending')}
        </span>
      );
    }
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100/90 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
          {t('agreements.statusActive')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-violet-100/90 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300">
        {t('agreements.statusSettled')}
      </span>
    );
  };

  const renderDeedPill = useCallback(
    (spaceIndex: number) => (
      <DeedPill
        key={spaceIndex}
        spaceIndex={spaceIndex}
        deed={deedLookup.get(spaceIndex)}
        mortgagedLabel={t('common.mortgaged')}
      />
    ),
    [deedLookup, t]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((tab) => {
            const count =
              tab.id === 'proposed' ? proposedCount : tab.id === 'active' ? activeCount : null;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => dispatch(setAgreementFilter(tab.id))}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                  filterStatus === tab.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{t(tab.labelKey)}</span>
                {count !== null && count > 0 && (
                  <span
                    className={`font-num text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                      filterStatus === tab.id
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <motion.button
          whileTap={{ scale: 0.96 }}
          type="button"
          disabled={otherPlayers.length === 0 || Boolean(currentPlayer?.isBankrupt)}
          onClick={handleOpenCreateModal}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus size={17} />
          {t('agreements.newDeal')}
        </motion.button>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <ArrowLeftRight size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
            {t('agreements.noAgreementsYet')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 gap-4">
          <AnimatePresence initial={false}>
            {filtered.map((ag) => {
              const isProposed = isProposedTradeStatus(ag.status);
              const amPartyA = currentPlayerId === ag.proposerId;
              const amPartyB = currentPlayerId === ag.counterpartyId;
              const isParticipant = amPartyA || amPartyB;

              const partyAApproved =
                typeof ag.partyAApproved === 'boolean'
                  ? ag.partyAApproved
                  : ag.pendingApprovalBy !== ag.proposerId;
              const partyBApproved =
                typeof ag.partyBApproved === 'boolean'
                  ? ag.partyBApproved
                  : ag.pendingApprovalBy === ag.proposerId;
              const myApproved = amPartyA ? partyAApproved : amPartyB ? partyBApproved : false;

              const aProps = ag.partyAPropertyIndexes || [];
              const bProps = ag.partyBPropertyIndexes || [];
              const hasProperties = aProps.length > 0 || bProps.length > 0;
              const hasCash = ag.cashTransferAmount > 0 && ag.cashDirection !== 'none';
              const payerName =
                ag.cashDirection === 'proposer_pays' ? ag.proposerName : ag.counterpartyName;
              const receiverName =
                ag.cashDirection === 'proposer_pays' ? ag.counterpartyName : ag.proposerName;

              const lastEditorName =
                ag.lastEditedBy === ag.proposerId
                  ? ag.proposerName
                  : ag.lastEditedBy === ag.counterpartyId
                    ? ag.counterpartyName
                    : null;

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
                          {ag.proposerName} &harr; {ag.counterpartyName} ·{' '}
                          {formatTimeShort(ag.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isParticipant && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                            title={t('agreements.readOnlyHint')}
                          >
                            <Eye size={11} />
                            {t('agreements.readOnlyBadge')}
                          </span>
                        )}
                        {statusBadge(ag.status)}
                      </div>
                    </div>

                    {/* Two-player approval status pills on Proposed trades */}
                    {isProposed && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                            partyAApproved
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {partyAApproved ? <Check size={12} strokeWidth={2.5} /> : <Clock size={12} />}
                          <span className="truncate max-w-[110px]">{ag.proposerName}</span>
                          <span className="opacity-75">
                            · {partyAApproved ? t('agreements.approvedTag') : t('agreements.waitingTag')}
                          </span>
                        </span>

                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                            partyBApproved
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {partyBApproved ? <Check size={12} strokeWidth={2.5} /> : <Clock size={12} />}
                          <span className="truncate max-w-[110px]">{ag.counterpartyName}</span>
                          <span className="opacity-75">
                            · {partyBApproved ? t('agreements.approvedTag') : t('agreements.waitingTag')}
                          </span>
                        </span>
                      </div>
                    )}

                    {isProposed && lastEditorName && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {t('agreements.lastEditedBy', { name: lastEditorName })}
                      </p>
                    )}

                    {/* Offered & Requested Properties */}
                    {hasProperties && (
                      <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                        {aProps.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                              <Building2 size={12} className="text-violet-500" />
                              <span>
                                {t('agreements.playerGivesTo', {
                                  from: ag.proposerName,
                                  to: ag.counterpartyName,
                                })}
                              </span>
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {aProps.map((idx) => renderDeedPill(idx))}
                            </div>
                          </div>
                        )}
                        {bProps.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                              <Building2 size={12} className="text-emerald-500" />
                              <span>
                                {t('agreements.playerGivesTo', {
                                  from: ag.counterpartyName,
                                  to: ag.proposerName,
                                })}
                              </span>
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {bProps.map((idx) => renderDeedPill(idx))}
                            </div>
                          </div>
                        )}
                        {ag.deedsSettled && (
                          <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 size={12} />
                            {t('agreements.deedsTransferredTag')}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Cash Exchange */}
                    {hasCash && (
                      <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-50/70 dark:bg-violet-950/30 border border-violet-100 dark:border-violet-900/50 text-xs font-semibold text-violet-700 dark:text-violet-300">
                        <Coins size={13} className="shrink-0" />
                        <span>{payerName}</span>
                        <ArrowRight size={12} strokeWidth={2.5} className="shrink-0" />
                        <span>{receiverName}</span>
                        <span className="font-num font-bold">
                          {formatMoney(ag.cashTransferAmount, currency)}
                        </span>
                        {ag.cashSettled && (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            · {t('agreements.paidTag')}
                          </span>
                        )}
                      </div>
                    )}

                    {ag.terms && (
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ag.terms}
                      </p>
                    )}
                  </div>

                  {/* Card Actions — ONLY for the two involved players! */}
                  {isParticipant && (isProposed || ag.status === 'active') && (
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {isProposed && (
                        <>
                          {!myApproved ? (
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={busyKey === `approve_${ag.id}`}
                              onClick={() => void handleToggleApproval(ag.id, true)}
                              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Check size={15} />
                              {t('agreements.agreeAndAccept')}
                            </motion.button>
                          ) : (
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={busyKey === `approve_${ag.id}`}
                              onClick={() => void handleToggleApproval(ag.id, false)}
                              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 hover:bg-amber-100/70 dark:hover:bg-amber-950/70 disabled:opacity-60 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Clock size={14} />
                              {t('agreements.withdrawApproval')}
                            </motion.button>
                          )}

                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            onClick={() => handleOpenEditModal(ag)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-violet-50 dark:bg-violet-950/50 hover:bg-violet-100 dark:hover:bg-violet-950/80 text-violet-700 dark:text-violet-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <Pencil size={14} />
                            {t('agreements.editTrade')}
                          </motion.button>

                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                trade: ag,
                                mode: amPartyA ? 'cancel_proposal' : 'decline_proposal',
                              })
                            }
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <Trash2 size={14} />
                            {amPartyA ? t('common.cancel') : t('common.decline')}
                          </motion.button>
                        </>
                      )}

                      {ag.status === 'active' &&
                        (() => {
                          const hasUnpaidLegacyCash =
                            ag.cashTransferAmount > 0 && !ag.cashSettled;
                          const requesterId = ag.cancelRequestedBy;
                          const requesterName =
                            requesterId === ag.proposerId
                              ? ag.proposerName
                              : ag.counterpartyName;
                          const otherPartnerName =
                            currentPlayerId === ag.proposerId
                              ? ag.counterpartyName
                              : ag.proposerName;

                          return (
                            <div className="w-full space-y-2.5">
                              {hasUnpaidLegacyCash && (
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
                                  {t('agreements.settleAmount', {
                                    amount: formatMoney(ag.cashTransferAmount, currency),
                                  })}
                                </motion.button>
                              )}

                              {!hasUnpaidLegacyCash && !requesterId && (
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
                                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-violet-50 dark:bg-violet-950/50 hover:bg-violet-100 dark:hover:bg-violet-950/80 text-violet-700 dark:text-violet-300 text-xs sm:text-sm font-semibold"
                                >
                                  {t('agreements.markCompleted')}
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
                                  {t('agreements.requestCancelBoth')}
                                </motion.button>
                              ) : requesterId === currentPlayerId ? (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                    {t('agreements.cancelRequestedWait', {
                                      name: otherPartnerName,
                                    })}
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
                                    {t('agreements.withdraw')}
                                  </motion.button>
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                                    {t('agreements.askedToCancel', { name: requesterName })}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <motion.button
                                      whileTap={{ scale: 0.97 }}
                                      type="button"
                                      onClick={() =>
                                        setConfirmDelete({ trade: ag, mode: 'cancel_active' })
                                      }
                                      className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
                                    >
                                      {t('agreements.agreeToCancel')}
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
                                      {t('agreements.keepActive')}
                                    </motion.button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                    </div>
                  )}
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Propose / Edit Trade Sheet Modal */}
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
              onSubmit={(e) => void handleSubmitModal(e)}
              className="relative z-10 w-full sm:max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[92vh] sm:max-h-[88vh]"
            >
              <div className="px-5 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden" />
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                      {editingTrade ? t('agreements.editTradeTitle') : t('agreements.newDeal')}
                    </h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {editingTrade ? t('agreements.editTradeDesc') : t('agreements.newDealDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    aria-label={t('common.close')}
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                {/* 1. Trade Partner */}
                {!editingTrade ? (
                  <div>
                    <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                      {t('agreements.stepSelectPlayer')}
                    </span>
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2">
                      {otherPlayers.map((p) => {
                        const active = p.id === (partyBPlayer?.id || '');
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setCounterpartyId(p.id);
                              setPartyBPropIndexes([]);
                            }}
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
                                {p.isBanker ? t('common.banker') : t('common.player')}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                    {t('agreements.editResetsApprovalNotice')}
                  </div>
                )}

                {/* 2. Trade Title */}
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="ag-title"
                  >
                    {t('agreements.stepDealName')}
                  </label>
                  <input
                    id="ag-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t('agreements.dealNamePlaceholder')}
                    maxLength={60}
                    className="w-full min-h-[46px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-violet-600"
                    required
                  />
                </div>

                {/* 3. Property / Title Deeds Exchange */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {t('agreements.stepProperties')}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {t('common.optional')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Party A Properties */}
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3 space-y-2">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {t('agreements.playerOffersDeeds', { name: partyAName })}
                      </p>
                      {partyADeeds.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-slate-500 py-1">
                          {t('agreements.noEligibleDeeds')}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                          {partyADeeds.map(({ spaceIndex, deed, blockedReason }) => {
                            const selected = partyAPropIndexes.includes(spaceIndex);
                            return (
                              <button
                                key={spaceIndex}
                                type="button"
                                disabled={Boolean(blockedReason)}
                                title={blockedReason || deed.propertyName}
                                onClick={() => togglePropertySelection('A', spaceIndex)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                                  blockedReason
                                    ? 'opacity-45 cursor-not-allowed border-slate-200 dark:border-slate-700 text-slate-400'
                                    : selected
                                      ? 'border-violet-600 bg-violet-600 text-white'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-violet-400'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-xs shrink-0"
                                  style={{ backgroundColor: deed.colorHex || '#64748B' }}
                                  aria-hidden="true"
                                />
                                <span className="truncate max-w-[125px]">{deed.propertyName}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Party B Properties */}
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3 space-y-2">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {t('agreements.playerOffersDeeds', { name: partyBName })}
                      </p>
                      {partyBDeeds.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-slate-500 py-1">
                          {t('agreements.noEligibleDeeds')}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                          {partyBDeeds.map(({ spaceIndex, deed, blockedReason }) => {
                            const selected = partyBPropIndexes.includes(spaceIndex);
                            return (
                              <button
                                key={spaceIndex}
                                type="button"
                                disabled={Boolean(blockedReason)}
                                title={blockedReason || deed.propertyName}
                                onClick={() => togglePropertySelection('B', spaceIndex)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                                  blockedReason
                                    ? 'opacity-45 cursor-not-allowed border-slate-200 dark:border-slate-700 text-slate-400'
                                    : selected
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-xs shrink-0"
                                  style={{ backgroundColor: deed.colorHex || '#64748B' }}
                                  aria-hidden="true"
                                />
                                <span className="truncate max-w-[125px]">{deed.propertyName}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4. Cash Offer / Request */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {t('agreements.stepCashOffer')}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {t('common.optional')}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setCashDirection('none')}
                      className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold truncate transition-colors ${
                        cashDirection === 'none'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('agreements.cashNone')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCashDirection('proposer_pays')}
                      className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold truncate transition-colors ${
                        cashDirection === 'proposer_pays'
                          ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('agreements.playerPays', { name: partyAName })}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCashDirection('counterparty_pays')}
                      className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold truncate transition-colors ${
                        cashDirection === 'counterparty_pays'
                          ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('agreements.playerPays', { name: partyBName })}
                    </button>
                  </div>

                  {cashDirection !== 'none' && (
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500">
                        {currency}
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={100000000}
                        value={cashAmountInput}
                        onChange={(e) => setCashAmountInput(e.target.value)}
                        placeholder={t('agreements.cashAmountPlaceholder')}
                        className="w-full min-h-[46px] pl-12 pr-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-violet-600"
                      />
                    </div>
                  )}
                </div>

                {/* 5. Optional Notes */}
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="ag-terms"
                  >
                    {t('agreements.stepExtraNotes')} ({t('common.optional')})
                  </label>
                  <textarea
                    id="ag-terms"
                    rows={2}
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    placeholder={t('agreements.extraNotesPlaceholder')}
                    maxLength={240}
                    className="w-full px-3.5 py-2.5 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-violet-600"
                  />
                </div>
              </div>

              <div className="p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-b-none sm:rounded-b-2xl shrink-0">
                <button
                  type="submit"
                  disabled={!hasSubmitContent || Boolean(busyKey)}
                  className="w-full min-h-[48px] rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold text-base transition-colors"
                >
                  {editingTrade
                    ? t('agreements.saveChangesAndApprove')
                    : t('agreements.sendDealProposal')}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Confirm Delete / Cancel Trade Modal */}
      <AnimatePresence>
        {confirmDelete && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-slate-900/50 dark:bg-black/65 backdrop-blur-xs"
              onClick={() => setConfirmDelete(null)}
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                    {confirmDelete.mode === 'decline_proposal'
                      ? t('agreements.confirmDeclineTitle')
                      : t('agreements.confirmDeleteTitle')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                    {t('agreements.confirmDeleteBody', { title: confirmDelete.trade.title })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  aria-label={t('common.close')}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold"
                >
                  {t('agreements.keepTrade')}
                </button>
                <button
                  type="button"
                  disabled={busyKey === `delete_${confirmDelete.trade.id}`}
                  onClick={() => void handleConfirmDeleteAction()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <Trash2 size={15} />
                  {t('agreements.confirmDeleteBtn')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
