import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  HandCoins,
  Landmark,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import { setLoanFilter, type LoanFilter } from '../store/slices/loansSlice';
import type { Loan } from '../types/monopoly';
import {
  DEFAULT_LOAN_TERM_ROUNDS,
  MAX_LOAN_TERM_ROUNDS,
  MAX_PLAYER_LOAN_RULES_LENGTH,
  MIN_LOAN_TERM_ROUNDS,
  calculateDynamicBankLoanQuote,
  calculatePlayerCreditProfile,
  getRiskTierLabel,
  planLoanDefaultSettlement,
} from '../utils/bankLoanCalculator';
import {
  formatLoanDefaultCountdown,
  formatMoney,
  formatTimeShort,
  getMortgageDefaultRounds,
} from '../utils/format';
import { ModernSelect, type ModernSelectOption } from './ModernSelect';
import { PlayerAvatar } from './PlayerAvatar';

const FILTER_OPTIONS: Array<{ id: LoanFilter; labelKey: string }> = [
  { id: 'all', labelKey: 'loans.filterAll' },
  { id: 'pending', labelKey: 'loans.filterPending' },
  { id: 'active', labelKey: 'loans.filterActive' },
  { id: 'repaid', labelKey: 'loans.filterRepaid' },
  { id: 'defaulted', labelKey: 'loans.filterDefaulted' },
];

function buildTermPresetOptions(maxRounds: number): number[] {
  if (maxRounds <= 0) return [];
  if (maxRounds <= 6) {
    return Array.from({ length: maxRounds }, (_, i) => i + 1);
  }
  const set = new Set<number>([
    1,
    2,
    3,
    Math.max(4, Math.round(maxRounds / 2)),
    Math.max(4, maxRounds - 2),
    maxRounds,
  ]);
  return Array.from(set).sort((a, b) => a - b);
}

export function LoansView() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const { items, filterStatus } = useAppSelector((s) => s.loans);
  const currency = room.settings?.currencySymbol || 'LKR';
  const roomDefaultRounds = getMortgageDefaultRounds(room.settings);
  const effectiveMaxRounds =
    roomDefaultRounds > 0 ? Math.min(MAX_LOAN_TERM_ROUNDS, roomDefaultRounds) : 0;
  const termPresetOptions = useMemo(
    () => buildTermPresetOptions(effectiveMaxRounds),
    [effectiveMaxRounds]
  );
  const currentPlayerId = room.currentPlayerId || '';
  const currentPlayer = room.players.find((p) => p.id === currentPlayerId) || null;
  const isBanker = Boolean(
    room.ownerUid ? currentPlayerId === room.ownerUid : currentPlayerId === room.bankerId
  );

  const [playerFilterId, setPlayerFilterId] = useState<string>('all');
  const [applyOpen, setApplyOpen] = useState(false);
  const [lenderId, setLenderId] = useState('BANK');
  const [principalInput, setPrincipalInput] = useState('');
  const [termRounds, setTermRounds] = useState(
    effectiveMaxRounds > 0 ? effectiveMaxRounds : DEFAULT_LOAN_TERM_ROUNDS
  );
  const [usePlayerTermRounds, setUsePlayerTermRounds] = useState(false);
  const [selectedCollateral, setSelectedCollateral] = useState<number[]>([]);
  const [playerInterestInput, setPlayerInterestInput] = useState('0');
  const [customTermsInput, setCustomTermsInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [submittingApply, setSubmittingApply] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  // Per-loan lender terms consent state for pending player loans
  const [acceptedRulesMap, setAcceptedRulesMap] = useState<Record<string, boolean>>({});
  // Per-loan inline confirmation when Banker advancing round will trigger default
  const [confirmSeizeLoanId, setConfirmSeizeLoanId] = useState<string | null>(null);
  const [advancingLoanId, setAdvancingLoanId] = useState<string | null>(null);
  const [respondingLoanId, setRespondingLoanId] = useState<string | null>(null);

  const [repayingLoan, setRepayingLoan] = useState<Loan | null>(null);
  const [repayAmountInput, setRepayAmountInput] = useState('');
  const [repayingBusy, setRepayingBusy] = useState(false);
  const [repayError, setRepayError] = useState<string | null>(null);

  const isBankApplication = lenderId === 'BANK';

  // Live credit profile for the current signed-in applicant
  const myCreditProfile = useMemo(
    () =>
      calculatePlayerCreditProfile({
        playerId: currentPlayerId,
        playerBalance: currentPlayer?.balance ?? 0,
        spaceOverrides,
        loans: items,
      }),
    [currentPlayer?.balance, currentPlayerId, items, spaceOverrides]
  );

  const freeOwnedDeeds = useMemo(
    () => myCreditProfile.ownedDeeds.filter((d) => !d.isPledgedOnActiveLoan),
    [myCreditProfile.ownedDeeds]
  );

  const selectedValidCollateral = useMemo(() => {
    const freeSet = new Set(freeOwnedDeeds.map((d) => d.spaceIndex));
    return selectedCollateral.filter((idx) => freeSet.has(idx));
  }, [freeOwnedDeeds, selectedCollateral]);

  const selectedCollateralValue = useMemo(() => {
    const selectedSet = new Set(selectedValidCollateral);
    return freeOwnedDeeds
      .filter((d) => selectedSet.has(d.spaceIndex))
      .reduce((sum, d) => sum + d.totalValue, 0);
  }, [freeOwnedDeeds, selectedValidCollateral]);

  const parsedPrincipal = Math.max(0, Math.round(Number(principalInput) || 0));
  const clampedTermRounds =
    effectiveMaxRounds > 0
      ? Math.max(MIN_LOAN_TERM_ROUNDS, Math.min(effectiveMaxRounds, Math.round(termRounds || effectiveMaxRounds)))
      : 0;

  const bankQuote = useMemo(
    () =>
      calculateDynamicBankLoanQuote({
        principal: parsedPrincipal,
        termRounds: effectiveMaxRounds > 0 ? clampedTermRounds : DEFAULT_LOAN_TERM_ROUNDS,
        grossLimit: myCreditProfile.grossLimit,
        existingBankDebt:
          myCreditProfile.existingActiveBankDebt + myCreditProfile.pendingBankPrincipal,
        collateralValue: selectedCollateralValue,
      }),
    [
      clampedTermRounds,
      effectiveMaxRounds,
      myCreditProfile.existingActiveBankDebt,
      myCreditProfile.grossLimit,
      myCreditProfile.pendingBankPrincipal,
      parsedPrincipal,
      selectedCollateralValue,
    ]
  );

  const playerInterestPreview = Math.max(
    0,
    Math.min(200, Math.round(Number(playerInterestInput) || 0))
  );
  const playerTotalDuePreview = Math.round(
    parsedPrincipal * (1 + playerInterestPreview / 100)
  );

  const filtered = useMemo(() => {
    return items.filter((l) => {
      if (filterStatus !== 'all' && l.status !== filterStatus) return false;
      if (playerFilterId !== 'all') {
        if (playerFilterId === 'BANK') {
          if (l.lenderId !== 'BANK') return false;
        } else if (l.lenderId !== playerFilterId && l.borrowerId !== playerFilterId) {
          return false;
        }
      }
      return true;
    });
  }, [items, filterStatus, playerFilterId]);

  const openApplyModal = () => {
    setLenderId('BANK');
    setSelectedCollateral([]);
    setTermRounds(effectiveMaxRounds > 0 ? effectiveMaxRounds : DEFAULT_LOAN_TERM_ROUNDS);
    setUsePlayerTermRounds(false);
    setPlayerInterestInput('0');
    setCustomTermsInput('');
    setNoteInput('');
    setApplyError(null);
    const suggested =
      myCreditProfile.availableCredit > 0
        ? Math.max(1, Math.round(myCreditProfile.availableCredit * 0.5))
        : 0;
    setPrincipalInput(suggested > 0 ? String(suggested) : '');
    setApplyOpen(true);
  };

  const toggleCollateralDeed = (spaceIndex: number) => {
    setSelectedCollateral((prev) =>
      prev.includes(spaceIndex)
        ? prev.filter((idx) => idx !== spaceIndex)
        : [...prev, spaceIndex]
    );
  };

  const applyQuickPercent = (ratio: number) => {
    if (myCreditProfile.availableCredit <= 0) return;
    const amt = Math.max(1, Math.floor(myCreditProfile.availableCredit * ratio));
    setPrincipalInput(String(amt));
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingApply || !currentPlayerId) return;
    if (parsedPrincipal <= 0) {
      setApplyError(t('loans.errPrincipalGtZero'));
      return;
    }
    if (isBankApplication) {
      if (selectedValidCollateral.length < 1) {
        setApplyError(t('loans.errCollateralRequired'));
        return;
      }
      if (parsedPrincipal > myCreditProfile.availableCredit) {
        setApplyError(t('loans.exceedsCreditError', { amount: formatMoney(myCreditProfile.availableCredit, currency) }));
        return;
      }
    }

    setSubmittingApply(true);
    setApplyError(null);
    try {
      const ok = await roomService.createLoan({
        lenderId,
        principal: parsedPrincipal,
        ...(isBankApplication
          ? {
              ...(effectiveMaxRounds > 0 ? { termRounds: clampedTermRounds } : {}),
              collateralSpaceIndexes: selectedValidCollateral,
            }
          : {
              ...(effectiveMaxRounds > 0 && usePlayerTermRounds
                ? { termRounds: clampedTermRounds }
                : {}),
              ...(selectedValidCollateral.length > 0
                ? { collateralSpaceIndexes: selectedValidCollateral }
                : {}),
              interestPercent: playerInterestPreview,
              ...(customTermsInput.trim() ? { customTerms: customTermsInput.trim() } : {}),
            }),
        note: noteInput.trim(),
      });
      if (ok) {
        setApplyOpen(false);
      } else {
        setApplyError(t('loans.errSubmitFailed'));
      }
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : t('loans.errSubmitFailed'));
    } finally {
      setSubmittingApply(false);
    }
  };

  const openRepayModal = (loan: Loan) => {
    const remaining = Math.max(0, loan.totalDue - loan.amountRepaid);
    setRepayingLoan(loan);
    setRepayAmountInput(String(remaining));
    setRepayError(null);
  };

  const handleRepaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayingLoan || repayingBusy) return;
    const remaining = Math.max(0, repayingLoan.totalDue - repayingLoan.amountRepaid);
    const amount = Math.round(Number(repayAmountInput) || 0);
    if (amount <= 0) {
      setRepayError(t('loans.errRepayGtZero'));
      return;
    }
    if (amount > remaining) {
      setRepayError(t('loans.errRepayExceeds', { amount: formatMoney(remaining, currency) }));
      return;
    }

    setRepayingBusy(true);
    setRepayError(null);
    try {
      const ok = await roomService.repayLoan({
        loanId: repayingLoan.id,
        amount,
      });
      if (ok) {
        setRepayingLoan(null);
        setRepayError(null);
      } else {
        setRepayError(t('loans.errRepayFailed'));
      }
    } catch (err) {
      setRepayError(err instanceof Error ? err.message : t('loans.errRepayFailed'));
    } finally {
      setRepayingBusy(false);
    }
  };

  const handleAdvanceRound = async (loan: Loan) => {
    if (advancingLoanId) return;
    setAdvancingLoanId(loan.id);
    try {
      await roomService.advanceLoanRound(loan.id);
    } finally {
      setAdvancingLoanId(null);
      setConfirmSeizeLoanId(null);
    }
  };

  const handleRespondLoan = async (
    loanId: string,
    decision: 'approve' | 'decline',
    acceptedTerms?: boolean
  ) => {
    if (respondingLoanId) return;
    setRespondingLoanId(loanId);
    try {
      await roomService.respondLoan({ loanId, decision, acceptedTerms });
    } catch {
      // Errors are surfaced via roomService action banner toast
    } finally {
      setRespondingLoanId(null);
    }
  };

  const statusText = (status: Loan['status']) => {
    switch (status) {
      case 'pending':
        return <span className="text-amber-600 dark:text-amber-400 font-semibold">{t('loans.filterPending')}</span>;
      case 'active':
        return <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{t('loans.filterActive')}</span>;
      case 'repaid':
        return <span className="text-blue-600 dark:text-blue-400 font-semibold">{t('loans.statusRepaid')}</span>;
      case 'declined':
        return <span className="text-slate-500 dark:text-slate-400 font-semibold">{t('common.declined')}</span>;
      case 'defaulted':
        return <span className="text-rose-600 dark:text-rose-400 font-semibold">{t('loans.statusDefaulted')}</span>;
    }
  };

  const otherPlayers = room.players.filter((p) => p.id !== currentPlayerId);
  const canSubmitApply =
    parsedPrincipal > 0 &&
    (isBankApplication
      ? selectedValidCollateral.length >= 1 &&
        myCreditProfile.availableCredit > 0 &&
        parsedPrincipal <= myCreditProfile.availableCredit
      : lenderId !== 'BANK');

  return (
    <div className="space-y-4">
      {/* Credit Summary Strip for Current Applicant */}
      {currentPlayer && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('loans.availableBankCredit')}
            </p>
            <p className="font-num tabular-nums text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
              {formatMoney(myCreditProfile.availableCredit, currency)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-num tabular-nums">
              {t('loans.grossLimit', { amount: formatMoney(myCreditProfile.grossLimit, currency) })}
              <span aria-hidden="true"> · </span>
              {t('loans.activeBankDebt', { amount: formatMoney(myCreditProfile.existingActiveBankDebt, currency) })}
              {myCreditProfile.pendingBankPrincipal > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {t('loans.pendingAmount', { amount: formatMoney(myCreditProfile.pendingBankPrincipal, currency) })}
                </>
              )}
            </p>
          </div>

          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={openApplyModal}
            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus size={17} />
            {t('loans.applyForLoan')}
          </motion.button>
        </div>
      )}

      {/* Filter Tabs + Player Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-subtle-x pb-1">
          {FILTER_OPTIONS.map((tab) => {
            const active = filterStatus === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => dispatch(setLoanFilter(tab.id))}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-amber-500 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t(tab.labelKey)}
              </button>
            );
          })}
        </div>

        <div className="sm:w-52 shrink-0">
          <ModernSelect
            size="sm"
            align="right"
            sheetTitle={t('loans.filterByPlayer')}
            searchPlaceholder={t('loans.searchPlayers')}
            value={playerFilterId}
            onChange={(val) => setPlayerFilterId(val)}
            options={[
              { value: 'all', label: t('loans.allPlayers') },
              {
                value: 'BANK',
                label: t('loans.centralBank'),
                icon: (
                  <span className="w-6 h-6 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                    <Landmark size={13} />
                  </span>
                ),
              },
              ...room.players.map((p) => ({
                value: p.id,
                label: p.name,
                avatar: {
                  name: p.name,
                  color: p.color,
                  photoUrl: p.photoUrl,
                  isBanker: p.isBanker,
                },
              })),
            ]}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <HandCoins size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
            {filterStatus === 'all'
              ? t('loans.noLoansEmpty')
              : t('loans.noLoansFiltered', {
                  status: t(`loans.filter${filterStatus.charAt(0).toUpperCase() + filterStatus.slice(1)}`),
                })}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('loans.noLoansHint')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <AnimatePresence initial={false}>
            {filtered.map((loan) => {
              const isBankLoan = loan.lenderId === 'BANK';
              const remaining = Math.max(0, loan.totalDue - loan.amountRepaid);
              const pct =
                loan.totalDue > 0
                  ? Math.min(100, Math.round((loan.amountRepaid / loan.totalDue) * 100))
                  : 100;
              const canApprove =
                loan.status === 'pending' &&
                (isBankLoan ? isBanker : currentPlayerId === loan.lenderId);
              const canCancel =
                loan.status === 'pending' &&
                !canApprove &&
                currentPlayerId === loan.borrowerId;
              const canRepay =
                loan.status === 'active' &&
                (currentPlayerId === loan.borrowerId || isBanker);
              const canAdvanceRound =
                loan.status === 'active' &&
                isBanker &&
                typeof loan.roundsRemaining === 'number' &&
                loan.roundsRemaining > 0;

              const rulesChecked = Boolean(acceptedRulesMap[loan.id]);
              const isFinalRound = loan.roundsRemaining === 1;
              const isConfirmingSeize = confirmSeizeLoanId === loan.id;

              const previewSettlement = isConfirmingSeize
                ? planLoanDefaultSettlement({
                    remainingDue: remaining,
                    collateralSpaceIndexes: loan.collateralSpaceIndexes,
                    ownedDeeds: calculatePlayerCreditProfile({
                      playerId: loan.borrowerId,
                      playerBalance: 0,
                      spaceOverrides,
                      loans: items,
                    }).ownedDeeds,
                  })
                : null;

              const shortfallOnDefault =
                loan.status === 'defaulted'
                  ? Math.max(0, remaining - (loan.seizedValue ?? 0))
                  : 0;
              const hasBuildingLiquidation =
                (loan.buildingRefundTotal ?? 0) > 0 ||
                (loan.liquidatedBuildingNames?.length ?? 0) > 0;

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
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="flex flex-wrap items-center gap-1.5 font-display font-bold text-base text-slate-900 dark:text-slate-100">
                          <span className="truncate">{loan.lenderName}</span>
                          <span
                            className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 shrink-0"
                            aria-label={t('loans.lendsTo')}
                          >
                            <ArrowRight size={12} strokeWidth={2.5} />
                          </span>
                          <span className="truncate">{loan.borrowerName}</span>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-num tabular-nums">
                          {t('loans.interestTag', { rate: loan.interestPercent })}
                          {loan.riskTier ? ` · ${getRiskTierLabel(loan.riskTier)}` : ''}
                          {' · '}
                          {formatTimeShort(loan.createdAt)}
                        </p>
                      </div>
                      <span className="text-xs shrink-0">{statusText(loan.status)}</span>
                    </div>

                    {/* Figures Grid */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">{t('loans.principal')}</p>
                        <p className="font-num tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                          {formatMoney(loan.principal, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">{t('loans.totalDue')}</p>
                        <p className="font-num tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                          {formatMoney(loan.totalDue, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">{t('loans.remainingBalance')}</p>
                        <p
                          className={`font-num tabular-nums text-base font-bold ${
                            loan.status === 'defaulted'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {formatMoney(remaining, currency)}
                        </p>
                      </div>
                    </div>

                    {/* Unified Loan Round Countdown (Bank & Player Loans) */}
                    {typeof loan.termRounds === 'number' && (
                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                            <Clock size={13} />
                            <span>{t('loans.repaymentTerm')}</span>
                          </span>
                          <span
                            className={`font-num tabular-nums font-semibold ${
                              loan.status === 'defaulted'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {loan.status === 'repaid'
                              ? t('loans.completedTerm', {
                                  count: `${loan.termRounds} ${loan.termRounds === 1 ? t('loans.roundSingle') : t('loans.roundPlural')}`,
                                })
                              : loan.status === 'defaulted'
                                ? t('loans.defaultedRoundsLeft')
                                : t('loans.roundsLeftOf', {
                                    rem: loan.roundsRemaining ?? loan.termRounds,
                                    total: `${loan.termRounds} ${(loan.roundsRemaining ?? loan.termRounds) === 1 ? t('loans.roundSingle') : t('loans.roundPlural')}`,
                                  })}
                          </span>
                        </div>
                        {loan.status === 'active' &&
                          typeof loan.roundsRemaining === 'number' && (() => {
                            const countdownText = formatLoanDefaultCountdown(loan.roundsRemaining);
                            if (!countdownText) return null;
                            const colorCls =
                              loan.roundsRemaining <= 1
                                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/70'
                                : loan.roundsRemaining === 2
                                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/70'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700';
                            return (
                              <div>
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${colorCls}`}
                                >
                                  <Clock size={12} className="shrink-0" />
                                  {countdownText}
                                </span>
                              </div>
                            );
                          })()}
                      </div>
                    )}

                    {/* Pledged Collateral List (Bank & Player Loans) */}
                    {Array.isArray(loan.collateralNames) &&
                      loan.collateralNames.length > 0 && (
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">
                            {t('loans.pledgedCollateral')}{' '}
                          </span>
                          <span>{loan.collateralNames.join(', ')}</span>
                        </div>
                      )}

                    {/* Default / Building Liquidation Settlement Summary */}
                    {(loan.status === 'defaulted' ||
                      (loan.status === 'repaid' && hasBuildingLiquidation)) && (
                      <div
                        className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                          loan.status === 'defaulted'
                            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-900/70'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-900/70'
                        }`}
                      >
                        <p
                          className={`font-semibold ${
                            loan.status === 'defaulted'
                              ? 'text-rose-800 dark:text-rose-300'
                              : 'text-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          {loan.status === 'repaid'
                            ? t('loans.clearedByRefund')
                            : isBankLoan
                              ? t('loans.returnedToBankDefault')
                              : t('loans.transferredToDefault', { name: loan.lenderName })}
                        </p>

                        {hasBuildingLiquidation && (
                          <p
                            className={`font-num tabular-nums ${
                              loan.status === 'defaulted'
                                ? 'text-rose-700 dark:text-rose-300/90'
                                : 'text-emerald-700 dark:text-emerald-300/90'
                            }`}
                          >
                            {t('loans.soldBuildings')}{' '}
                            {loan.liquidatedBuildingNames && loan.liquidatedBuildingNames.length > 0
                              ? `${loan.liquidatedBuildingNames.join(', ')} · `
                              : ''}
                            {formatMoney(loan.buildingRefundTotal ?? 0, currency)} (
                            {t('loans.toDebt', { amount: formatMoney(loan.refundAppliedToDebt ?? 0, currency) })}
                            {(loan.refundPaidToBorrower ?? 0) > 0
                              ? `, ${t('loans.toBorrower', { amount: formatMoney(loan.refundPaidToBorrower ?? 0, currency) })}`
                              : ''}
                            )
                          </p>
                        )}

                        {loan.status === 'defaulted' ? (
                          <p className="text-rose-700 dark:text-rose-300/90 font-num tabular-nums">
                            {loan.seizedPropertyNames && loan.seizedPropertyNames.length > 0
                              ? `${loan.seizedPropertyNames.join(', ')} · ${formatMoney(loan.seizedValue ?? 0, currency)}`
                              : t('loans.noDeedsToTransfer')}
                          </p>
                        ) : (
                          <p className="text-emerald-700 dark:text-emerald-300/90">
                            {t('loans.keptDeedsAfterRefund')}
                          </p>
                        )}

                        {loan.status === 'defaulted' && shortfallOnDefault > 0 && (
                          <p className="font-num tabular-nums text-rose-700 dark:text-rose-400 font-medium">
                            {t('loans.unpaidShortfall', { amount: formatMoney(shortfallOnDefault, currency) })}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Player Loan Custom Rules Block */}
                    {!isBankLoan && loan.customTerms && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">
                            {t('loans.loanRulesTerms')}
                          </span>
                          {loan.termsAcceptedByLender && (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                              <ShieldCheck size={12} />
                              {t('loans.agreedBadge')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                          {loan.customTerms}
                        </p>
                      </div>
                    )}

                    {/* Repayment Progress */}
                    {(loan.status === 'active' || loan.status === 'repaid') && (
                      <div className="space-y-1">
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="font-num tabular-nums text-xs text-slate-500 dark:text-slate-400">
                          {t('loans.repaidProgress', { amount: formatMoney(loan.amountRepaid, currency), pct })}
                        </p>
                      </div>
                    )}

                    {loan.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('common.note')}: {loan.note}
                      </p>
                    )}
                  </div>

                  {/* Card Actions */}
                  {(canApprove || canCancel || canRepay || canAdvanceRound) && (
                    <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {/* Optional lender rules agreement checkbox when custom terms are provided */}
                      {(() => {
                        const hasCustomTerms = Boolean(!isBankLoan && loan.customTerms?.trim());
                        return (
                          <>
                            {canApprove && hasCustomTerms && (
                              <label className="flex items-start gap-2.5 min-h-[44px] py-1 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={rulesChecked}
                                  onChange={(e) =>
                                    setAcceptedRulesMap((prev) => ({
                                      ...prev,
                                      [loan.id]: e.target.checked,
                                    }))
                                  }
                                  className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500"
                                />
                                <span className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                                  {t('loans.agreeRulesCheckbox', {
                                    amount: formatMoney(loan.principal, currency),
                                    name: loan.borrowerName,
                                  })}
                                </span>
                              </label>
                            )}

                            {canApprove && (
                              <div className="flex flex-wrap items-center gap-2">
                                <motion.button
                                  whileTap={{ scale: 0.97 }}
                                  type="button"
                                  disabled={(hasCustomTerms && !rulesChecked) || respondingLoanId === loan.id}
                                  onClick={() =>
                                    void handleRespondLoan(
                                      loan.id,
                                      'approve',
                                      hasCustomTerms ? rulesChecked : undefined
                                    )
                                  }
                                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <Check size={15} />
                                  {respondingLoanId === loan.id
                                    ? t('common.loading')
                                    : hasCustomTerms
                                      ? t('loans.agreeAndApprove')
                                      : t('loans.approveAndDisburse')}
                                </motion.button>
                                <motion.button
                                  whileTap={{ scale: 0.97 }}
                                  type="button"
                                  disabled={respondingLoanId === loan.id}
                                  onClick={() => void handleRespondLoan(loan.id, 'decline')}
                                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold transition-colors"
                                >
                                  {t('loans.declineLoan')}
                                </motion.button>
                              </div>
                            )}
                          </>
                        );
                      })()}

                      {canCancel && (
                        <div className="w-full flex items-center justify-between gap-2">
                          <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                            {t('loans.waitingForLender', {
                              name: isBankLoan ? t('common.banker') : loan.lenderName,
                            })}
                          </span>
                          <motion.button
                            whileTap={{ scale: 0.97 }}
                            type="button"
                            disabled={respondingLoanId === loan.id}
                            onClick={() => void handleRespondLoan(loan.id, 'decline')}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                          >
                            {respondingLoanId === loan.id ? t('loans.cancelling') : t('loans.cancelApplication')}
                          </motion.button>
                        </div>
                      )}

                      {/* Inline final-round liquidation & transfer preview before Banker confirms */}
                      {isConfirmingSeize && previewSettlement && (
                        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 p-3 space-y-2 text-xs">
                          <div className="flex items-start gap-2 text-rose-900 dark:text-rose-200 font-medium">
                            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              {previewSettlement.buildingRefundTotal > 0 && (
                                <p className="font-num tabular-nums">
                                  {t('loans.buildingsSoldPreview')}{' '}
                                  <strong>
                                    {previewSettlement.liquidatedBuildingDeeds
                                      .map((d) => d.propertyName)
                                      .join(', ')}
                                  </strong>{' '}
                                  ({formatMoney(previewSettlement.buildingRefundTotal, currency)}
                                  {' — '}
                                  {t('loans.toDebt', { amount: formatMoney(previewSettlement.refundAppliedToDebt, currency) })}
                                  {previewSettlement.refundPaidToBorrower > 0
                                    ? `, ${formatMoney(previewSettlement.refundPaidToBorrower, currency)} → ${loan.borrowerName}`
                                    : ''}
                                  ).
                                </p>
                              )}
                              <p className="font-num tabular-nums">
                                {previewSettlement.settledByBuildingRefund
                                  ? t('loans.settledByRefundPreview', { name: loan.borrowerName })
                                  : previewSettlement.seizedDeeds.length > 0
                                    ? isBankLoan
                                      ? t('loans.returnToBankPreview', {
                                          names: previewSettlement.seizedDeeds.map((d) => d.propertyName).join(', '),
                                          amount: formatMoney(previewSettlement.seizedTotal, currency),
                                        })
                                      : t('loans.transferToLenderPreview', {
                                          lender: loan.lenderName,
                                          names: previewSettlement.seizedDeeds.map((d) => d.propertyName).join(', '),
                                          amount: formatMoney(previewSettlement.seizedTotal, currency),
                                        })
                                    : t('loans.noOwnedDeedsPreview')}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={advancingLoanId === loan.id}
                              onClick={() => void handleAdvanceRound(loan)}
                              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-60 transition-colors"
                            >
                              {advancingLoanId === loan.id
                                ? t('loans.settling')
                                : previewSettlement.settledByBuildingRefund
                                  ? t('loans.confirmLiquidationSettle')
                                  : isBankLoan
                                    ? t('loans.confirmDefaultSeize')
                                    : t('loans.confirmDefaultTransfer')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSeizeLoanId(null)}
                              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition-colors"
                            >
                              {t('common.cancel')}
                            </button>
                          </div>
                        </div>
                      )}

                      {(canRepay || canAdvanceRound) && !isConfirmingSeize && (
                        <div className="flex flex-wrap items-center gap-2">
                          {canRepay && (
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              onClick={() => openRepayModal(loan)}
                              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition-colors"
                            >
                              {t('loans.repayLoan')}
                            </motion.button>
                          )}
                          {canAdvanceRound && (
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={advancingLoanId === loan.id}
                              onClick={() => {
                                if (isFinalRound) {
                                  setConfirmSeizeLoanId(loan.id);
                                } else {
                                  void handleAdvanceRound(loan);
                                }
                              }}
                              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-60 ${
                                isFinalRound
                                  ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {advancingLoanId === loan.id
                                ? t('loans.advancing')
                                : isFinalRound
                                  ? t('loans.advanceRoundDefault')
                                  : t('loans.advanceRound')}
                            </motion.button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Apply for Loan Modal (Always Borrower-Initiated) */}
      <AnimatePresence>
        {applyOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => setApplyOpen(false)}
              aria-hidden="true"
            />
            <motion.form
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={(e) => void handleApplySubmit(e)}
              className="relative z-10 w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4 max-h-[90dvh] overflow-y-auto"
            >
              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                    {t('loans.applyForLoan')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('loans.applyModalDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setApplyOpen(false)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label={t('common.close')}
                >
                  <X size={20} />
                </button>
              </div>

              {/* Applicant (Locked to current user) & Apply To */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {t('loans.applicantYou')}
                  </p>
                  <div className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5">
                    {currentPlayer && (
                      <PlayerAvatar
                        name={currentPlayer.name}
                        color={currentPlayer.color}
                        photoUrl={currentPlayer.photoUrl}
                        size="sm"
                        isBanker={currentPlayer.isBanker}
                      />
                    )}
                    <div className="min-w-0 leading-tight">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {currentPlayer?.name || t('common.you')}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {currentPlayer?.isBanker ? t('common.banker') : t('common.player')}
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    htmlFor="loan-apply-to"
                  >
                    {t('loans.applyTo')}
                  </label>
                  <ModernSelect
                    id="loan-apply-to"
                    accent="amber"
                    sheetTitle={t('loans.selectLender')}
                    value={lenderId}
                    onChange={(nextLender) => {
                      setLenderId(nextLender);
                      if (nextLender === 'BANK') {
                        const suggested =
                          myCreditProfile.availableCredit > 0
                            ? Math.max(1, Math.round(myCreditProfile.availableCredit * 0.5))
                            : 0;
                        setPrincipalInput(suggested > 0 ? String(suggested) : '');
                      }
                    }}
                    options={[
                      {
                        value: 'BANK',
                        label: t('loans.centralBank'),
                        sublabel:
                          effectiveMaxRounds > 0
                            ? t('loans.dynamicRateRoundsSub', { max: effectiveMaxRounds })
                            : t('loans.dynamicRateNoRoundsSub'),
                        icon: (
                          <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                            <Landmark size={14} />
                          </span>
                        ),
                      },
                      ...otherPlayers.map(
                        (p): ModernSelectOption => ({
                          value: p.id,
                          label: p.name,
                          sublabel: p.isBanker ? t('loans.bankerRulesSub') : t('loans.playerRulesSub'),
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
              </div>

              {isBankApplication ? (
                /* ===== DYNAMIC BANK LOAN FORM ===== */
                <div className="space-y-4">
                  {/* Live Eligibility Formula Breakdown */}
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {t('loans.maxEligibleCredit')}
                      </span>
                      <span className="font-num tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(myCreditProfile.availableCredit, currency)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-num tabular-nums text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                      <div>
                        <p>{t('loans.deeds60')}</p>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatMoney(myCreditProfile.weightedPropertyEquity, currency)}
                        </p>
                      </div>
                      <div>
                        <p>{t('loans.bldgs50')}</p>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatMoney(myCreditProfile.weightedBuildingValue, currency)}
                        </p>
                      </div>
                      <div>
                        <p>{t('loans.cash20')}</p>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatMoney(myCreditProfile.weightedCash, currency)}
                        </p>
                      </div>
                    </div>
                    {(myCreditProfile.existingActiveBankDebt > 0 ||
                      myCreditProfile.pendingBankPrincipal > 0) && (
                      <p className="text-[11px] font-num tabular-nums text-amber-700 dark:text-amber-400">
                        {t('loans.lessActiveDebt', {
                          amount: formatMoney(myCreditProfile.existingActiveBankDebt, currency),
                        })}
                        {myCreditProfile.pendingBankPrincipal > 0
                          ? ` · ${t('loans.pendingAmount', { amount: formatMoney(myCreditProfile.pendingBankPrincipal, currency) })}`
                          : ''}
                      </p>
                    )}
                  </div>

                  {myCreditProfile.availableCredit <= 0 ? (
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 p-3.5 text-xs text-rose-700 dark:text-rose-300">
                      {t('loans.noBorrowingCapacity')}
                    </div>
                  ) : (
                    <>
                      {/* Loan Amount + Quick % Chips */}
                      <div className="space-y-2">
                        <label
                          className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
                          htmlFor="bank-loan-amount"
                        >
                          {t('loans.loanAmountLabel', { currency })}
                        </label>
                        <input
                          id="bank-loan-amount"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={myCreditProfile.availableCredit}
                          value={principalInput}
                          onChange={(e) => setPrincipalInput(e.target.value)}
                          placeholder={t('loans.enterAmount')}
                          className="w-full min-h-[48px] px-3.5 py-2 text-xl font-num tabular-nums font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
                          required
                        />
                        <div className="grid grid-cols-4 gap-1.5">
                          {[
                            { label: '25%', ratio: 0.25 },
                            { label: '50%', ratio: 0.5 },
                            { label: '75%', ratio: 0.75 },
                            { label: t('loans.maxChip'), ratio: 1 },
                          ].map((chip) => (
                            <button
                              key={chip.ratio}
                              type="button"
                              onClick={() => applyQuickPercent(chip.ratio)}
                              className="min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                        {parsedPrincipal > myCreditProfile.availableCredit && (
                          <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                            {t('loans.exceedsCreditError', { amount: formatMoney(myCreditProfile.availableCredit, currency) })}
                          </p>
                        )}
                      </div>

                      {/* Live Dynamic Quote Summary */}
                      <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-amber-900 dark:text-amber-200">
                          <span className="font-medium">
                            {bankQuote.riskTierLabel} · {t('loans.interestTag', { rate: bankQuote.interestPercent })}
                          </span>
                          <span className="font-num tabular-nums">
                            {t('loans.rateBreakdown', {
                              base: bankQuote.baseRate,
                              risk: bankQuote.riskSurcharge,
                              term: bankQuote.roundSurcharge,
                            })}
                            {bankQuote.collateralDiscount > 0
                              ? ` ${t('loans.collateralDiscount', { disc: bankQuote.collateralDiscount })}`
                              : ''}
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between pt-1">
                          <span className="text-sm font-medium text-amber-950 dark:text-amber-100">
                            {effectiveMaxRounds > 0
                              ? t('loans.totalDueInRounds', {
                                  count: bankQuote.termRounds,
                                  unit: bankQuote.termRounds === 1 ? t('loans.roundCapSingle') : t('loans.roundCapPlural'),
                                })
                              : t('loans.totalDue')}
                          </span>
                          <span className="font-num tabular-nums text-lg font-bold text-amber-700 dark:text-amber-300">
                            {formatMoney(bankQuote.totalDue, currency)}
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                /* ===== PLAYER-TO-PLAYER LOAN FORM ===== */
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        htmlFor="player-loan-principal"
                      >
                        {t('loans.loanAmountLabel', { currency })}
                      </label>
                      <input
                        id="player-loan-principal"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={principalInput}
                        onChange={(e) => setPrincipalInput(e.target.value)}
                        placeholder={t('loans.enterAmount')}
                        className="w-full min-h-[46px] px-3.5 py-2 text-lg font-num tabular-nums font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
                        required
                      />
                    </div>

                    <div>
                      <label
                        className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                        htmlFor="player-loan-interest"
                      >
                        {t('loans.interestPercentLabel')}
                      </label>
                      <input
                        id="player-loan-interest"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={200}
                        value={playerInterestInput}
                        onChange={(e) => setPlayerInterestInput(e.target.value)}
                        className="w-full min-h-[46px] px-3.5 py-2 text-lg font-num tabular-nums font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        className="font-semibold text-slate-500 dark:text-slate-400"
                        htmlFor="player-loan-rules"
                      >
                        {t('loans.customRulesLabel')}
                      </label>
                      <span className="font-num tabular-nums text-slate-400 dark:text-slate-500">
                        {customTermsInput.length}/{MAX_PLAYER_LOAN_RULES_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id="player-loan-rules"
                      rows={2}
                      maxLength={MAX_PLAYER_LOAN_RULES_LENGTH}
                      value={customTermsInput}
                      onChange={(e) => setCustomTermsInput(e.target.value)}
                      placeholder={t('loans.customRulesPlaceholder')}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500 resize-none"
                    />
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      {t('loans.customRulesHint')}
                    </p>
                  </div>

                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 px-3.5 py-2.5 flex items-center justify-between text-sm">
                    <span className="text-amber-900 dark:text-amber-200 font-medium">{t('loans.totalDue')}</span>
                    <span className="font-num tabular-nums text-base font-bold text-amber-700 dark:text-amber-300">
                      {formatMoney(playerTotalDuePreview, currency)}
                    </span>
                  </div>
                </div>
              )}

              {/* Repayment Term Selector (Bounded by Room Default Rounds) */}
              <div className="space-y-1.5">
                {effectiveMaxRounds === 0 ? (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <Clock size={14} className="shrink-0 text-slate-400" />
                    <span>{t('loans.defaultCountdownDisabled')}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        {isBankApplication
                          ? t('loans.repaymentTermRounds')
                          : t('loans.repaymentTermOptional')}
                      </span>
                      {isBankApplication ? (
                        <span className="font-num tabular-nums text-slate-700 dark:text-slate-300 font-semibold">
                          {clampedTermRounds}{' '}
                          {clampedTermRounds === 1 ? t('loans.roundSingle') : t('loans.roundPlural')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setUsePlayerTermRounds((v) => !v)}
                          className="text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                        >
                          {usePlayerTermRounds ? t('loans.removeLimit') : t('loans.setRoundLimit')}
                        </button>
                      )}
                    </div>
                    {(isBankApplication || usePlayerTermRounds) && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 grid grid-cols-6 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                            {termPresetOptions.map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => setTermRounds(r)}
                                className={`min-h-[42px] rounded-lg font-num tabular-nums text-sm font-bold transition-colors ${
                                  clampedTermRounds === r
                                    ? 'bg-amber-500 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                {r}
                              </button>
                            ))}
                          </div>
                          {effectiveMaxRounds > 6 && (
                            <input
                              type="number"
                              inputMode="numeric"
                              min={MIN_LOAN_TERM_ROUNDS}
                              max={effectiveMaxRounds}
                              value={clampedTermRounds}
                              onChange={(e) => {
                                const val = Math.round(Number(e.target.value));
                                if (Number.isFinite(val)) {
                                  setTermRounds(
                                    Math.max(MIN_LOAN_TERM_ROUNDS, Math.min(effectiveMaxRounds, val))
                                  );
                                }
                              }}
                              aria-label={t('loans.repaymentTermRounds')}
                              className="w-16 min-h-[44px] px-2 py-1.5 text-center font-num tabular-nums text-sm font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 shrink-0"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Pledged Collateral Picker (Required for Bank, Optional for P2P) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">
                    {isBankApplication
                      ? t('loans.collateralRequired')
                      : t('loans.collateralOptional')}
                  </span>
                  <span
                    className={`font-num tabular-nums font-medium ${
                      isBankApplication && bankQuote.collateralDiscount > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isBankApplication && selectedValidCollateral.length < 1
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isBankApplication
                      ? `${t('loans.coveredPct', { pct: bankQuote.coveragePercent })}${bankQuote.collateralDiscount > 0 ? ` ${t('loans.minus2Rate')}` : ''}`
                      : t('loans.selectedCount', { count: selectedValidCollateral.length })}
                  </span>
                </div>

                {freeOwnedDeeds.length === 0 ? (
                  isBankApplication ? (
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300">
                      {myCreditProfile.ownedDeeds.length === 0
                        ? t('loans.mustOwnDeedError')
                        : t('loans.allDeedsPledgedError')}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {t('loans.noFreeDeedsP2p')}
                    </p>
                  )
                ) : (
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                    {myCreditProfile.ownedDeeds.map((deed) => {
                      const checked = selectedCollateral.includes(deed.spaceIndex);
                      return (
                        <label
                          key={deed.spaceIndex}
                          className={`flex items-center justify-between gap-3 px-3 min-h-[44px] text-xs ${
                            deed.isPledgedOnActiveLoan
                              ? 'opacity-50 cursor-not-allowed'
                              : 'cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              disabled={deed.isPledgedOnActiveLoan}
                              checked={checked}
                              onChange={() => toggleCollateralDeed(deed.spaceIndex)}
                              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-amber-500 focus:ring-amber-500"
                            />
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {deed.propertyName}
                              {deed.isMortgaged ? ` (${t('common.mortgaged')})` : ''}
                              {deed.isPledgedOnActiveLoan ? ` · ${t('loans.pledgedTag')}` : ''}
                            </span>
                          </span>
                          <span className="font-num tabular-nums font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                            {formatMoney(deed.totalValue, currency)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {isBankApplication
                    ? t('loans.bankCollateralHint')
                    : t('loans.p2pCollateralHint')}
                </p>
              </div>

              <input
                id="loan-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={t('loans.shortNoteOptional')}
                maxLength={120}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
              />

              {applyError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
                >
                  {applyError}
                </div>
              )}

              <button
                type="submit"
                disabled={!canSubmitApply || submittingApply}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-base transition-colors"
              >
                {submittingApply
                  ? t('loans.applying')
                  : isBankApplication
                    ? t('loans.submitBankLoan')
                    : t('loans.sendLoanRequest')}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Repay Modal */}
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
              onSubmit={(e) => void handleRepaySubmit(e)}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4 max-h-[90dvh] overflow-y-auto"
            >
              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                  {t('loans.repayNamed', { name: repayingLoan.lenderName })}
                </h3>
                <button
                  type="button"
                  disabled={repayingBusy}
                  onClick={() => setRepayingLoan(null)}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  aria-label={t('common.close')}
                >
                  <X size={20} />
                </button>
              </div>

              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t('loans.remainingColon')}{' '}
                <span className="font-num tabular-nums font-bold text-slate-900 dark:text-slate-100">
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
                  onChange={(e) => {
                    setRepayAmountInput(e.target.value);
                    if (repayError) setRepayError(null);
                  }}
                  className="w-full min-h-[50px] px-4 py-2 text-2xl font-num tabular-nums font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  required
                />
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button
                    type="button"
                    disabled={repayingBusy}
                    onClick={() => {
                      setRepayError(null);
                      setRepayAmountInput(
                        String(
                          Math.max(
                            1,
                            Math.round((repayingLoan.totalDue - repayingLoan.amountRepaid) / 2)
                          )
                        )
                      );
                    }}
                    className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    disabled={repayingBusy}
                    onClick={() => {
                      setRepayError(null);
                      setRepayAmountInput(
                        String(repayingLoan.totalDue - repayingLoan.amountRepaid)
                      );
                    }}
                    className="min-h-[44px] rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 transition-colors disabled:opacity-50"
                  >
                    {t('loans.payFull')}
                  </button>
                </div>
              </div>

              {repayError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
                >
                  {repayError}
                </div>
              )}

              <button
                type="submit"
                disabled={repayingBusy}
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-base transition-colors"
              >
                {repayingBusy ? t('loans.processingRepay') : t('loans.confirmRepayment')}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
