import {
  ArrowLeftRight,
  Banknote,
  Edit3,
  HelpCircle,
  KeyRound,
  Lock,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useMemo, useState } from 'react';
import {
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useDevelopmentLabels } from '../hooks/useDevelopmentLabels';
import { useTranslation } from '../i18n';
import { applyCustomDevLabels, containsSinhalaText } from '../utils/format';
import type {
  BoardCard,
  BoardCardParams,
  BoardSpaceOverride,
  CardActionType,
  CardDeckType,
  DrawnCardState,
} from '../types/monopoly';
import {
  CARD_ACTION_TYPE_META,
  NEAREST_AIRPORT_TILE_ID,
  NEAREST_UTILITY_TILE_ID,
  VALID_CARD_ACTION_TYPES,
  formatCardActionSummary,
  getCardCategoryForAction,
  isGoToJailAction,
  isJailFreeAction,
  normalizeCardActionType,
  sanitizeCardParams,
} from '../utils/cardActionEngine';
import { ModernSelect } from './ModernSelect';

function defaultParamsForAction(actionType: CardActionType): BoardCardParams {
  switch (actionType) {
    case 'move_to_tile':
      return { targetTileId: 'space_00_go', passGoBonus: true };
    case 'move_relative':
      return { steps: -3, passGoBonus: false };
    case 'collect_from_bank':
    case 'pay_to_bank':
    case 'collect_from_all_players':
    case 'pay_all_players':
      return { amount: 100 };
    case 'repairs':
      return { houseCost: 25, hotelCost: 100 };
    case 'go_to_jail':
      return { passGoBonus: false };
    case 'get_out_of_jail_free':
    case 'none':
    default:
      return {};
  }
}

function getActionBadgeTone(actionType: CardActionType): string {
  switch (actionType) {
    case 'move_to_tile':
    case 'move_relative':
      return 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300';
    case 'collect_from_bank':
    case 'collect_from_all_players':
      return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300';
    case 'pay_to_bank':
    case 'pay_all_players':
    case 'repairs':
      return 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300';
    case 'go_to_jail':
      return 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300';
    case 'get_out_of_jail_free':
      return 'bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300';
    case 'none':
    default:
      return 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
  }
}

function getActionIcon(actionType: CardActionType) {
  switch (actionType) {
    case 'move_to_tile':
      return MapPin;
    case 'move_relative':
      return ArrowLeftRight;
    case 'collect_from_bank':
    case 'pay_to_bank':
    case 'collect_from_all_players':
    case 'pay_all_players':
      return Banknote;
    case 'repairs':
      return Wrench;
    case 'go_to_jail':
      return ShieldAlert;
    case 'get_out_of_jail_free':
      return KeyRound;
    case 'none':
    default:
      return HelpCircle;
  }
}

interface DrawnCardModalProps {
  drawnCard: DrawnCardState | null;
  canDismiss: boolean;
  onDismiss: () => Promise<void>;
  onMinimize?: () => void;
  dismissing?: boolean;
  passGoAmount?: number;
  deckLabel?: string;
  spaceOverrides?: Record<number, BoardSpaceOverride>;
  forceSinhalaFont?: boolean;
}

export const DrawnCardModal = memo(function DrawnCardModal({
  drawnCard,
  canDismiss,
  onDismiss,
  onMinimize,
  dismissing = false,
  passGoAmount = 2000,
  deckLabel,
  spaceOverrides,
  forceSinhalaFont = false,
}: DrawnCardModalProps) {
  const { t, lang: language } = useTranslation();
  const devLabels = useDevelopmentLabels();
  const isChance = drawnCard?.deck === 'chance';
  const resolvedDeckLabel =
    deckLabel?.trim() || (isChance ? t('card.chanceCardLabel') : t('card.chestTitle'));
  const resolvedSpaces = useMemo(
    () =>
      spaceOverrides
        ? MONOPOLY_GLOBAL_SPACES.map((space) => {
            const overrideName = spaceOverrides[space.index]?.name?.trim();
            return overrideName ? { ...space, name: overrideName } : space;
          })
        : MONOPOLY_GLOBAL_SPACES,
    [spaceOverrides]
  );
  const actionType: CardActionType = drawnCard
    ? normalizeCardActionType(drawnCard.card.actionType)
    : 'none';
  const isGoToJail = drawnCard ? isGoToJailAction(drawnCard.card) : false;
  const isJailFree = drawnCard ? isJailFreeAction(drawnCard.card) : false;
  const isAutoAction = actionType !== 'none';
  const meta = CARD_ACTION_TYPE_META[actionType];
  const computedSummary = useMemo(
    () =>
      drawnCard
        ? formatCardActionSummary(drawnCard.card, passGoAmount, resolvedSpaces, devLabels)
        : '',
    [drawnCard, passGoAmount, resolvedSpaces, devLabels]
  );
  const isSinhalaCard = useMemo(
    () =>
      forceSinhalaFont ||
      language === 'si' ||
      containsSinhalaText(drawnCard?.card.title) ||
      containsSinhalaText(drawnCard?.card.description) ||
      containsSinhalaText(deckLabel) ||
      containsSinhalaText(computedSummary),
    [
      forceSinhalaFont,
      language,
      drawnCard?.card.title,
      drawnCard?.card.description,
      deckLabel,
      computedSummary,
    ]
  );

  return (
    <AnimatePresence>
      {drawnCard && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 ${
            isSinhalaCard ? 'board-sinhala-font si-compact-modal' : ''
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={resolvedDeckLabel}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, rotateY: 75, scale: 0.85 }}
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className={`relative z-10 w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl border-2 shadow-2xl overflow-hidden ${
              isChance
                ? 'border-amber-400 dark:border-amber-600 bg-gradient-to-br from-amber-50 via-white to-orange-50 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/40'
                : 'border-sky-400 dark:border-sky-600 bg-gradient-to-br from-sky-50 via-white to-blue-50 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/40'
            }`}
          >
            <div
              className={`px-4 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2.5 shrink-0 ${
                isChance
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-sky-600 text-white'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isChance ? <HelpCircle size={20} className="shrink-0" /> : <Package size={20} className="shrink-0" />}
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest opacity-80 truncate si-modal-badge">
                    {resolvedDeckLabel}
                  </p>
                  <p className="text-xs font-semibold opacity-90 truncate si-modal-sub">
                    {t('card.drawnBy', { name: drawnCard.drawnByName })}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2 py-0.5 rounded-lg bg-black/15 text-[10px] font-bold uppercase tracking-wide si-modal-badge">
                  {meta.shortLabel}
                </span>
                {onMinimize && (
                  <button
                    type="button"
                    onClick={onMinimize}
                    className={`min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg transition-colors ${
                      isChance
                        ? 'hover:bg-black/10 text-slate-950'
                        : 'hover:bg-white/15 text-white'
                    }`}
                    aria-label={t('card.minimizeCardAria')}
                    title={t('card.minimizeCardTitle')}
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-2.5 sm:space-y-3.5 text-center overflow-y-auto flex-1">
              <h2 className="font-display text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-snug si-modal-title">
                {drawnCard.card.title}
              </h2>

              <p className="text-xs sm:text-base text-slate-700 dark:text-slate-300 leading-snug sm:leading-relaxed si-modal-sub">
                {drawnCard.card.description}
              </p>

              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
                <p className="si-modal-sub">{t('card.actionLabel', { summary: computedSummary })}</p>
                {isAutoAction && (
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 si-modal-badge">
                    {t('card.autoLabel', {
                      desc: applyCustomDevLabels(meta.description, devLabels),
                    })}
                  </p>
                )}
              </div>

              {isJailFree && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center justify-center gap-2 si-modal-sub">
                  <KeyRound size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {t('card.addedToHandHint', { name: drawnCard.drawnByName })}
                  </span>
                </div>
              )}

              {drawnCard.card.isPlaceholder && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/40 px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5">
                  <ShieldAlert size={13} />
                  {t('card.placeholderNotice')}
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 py-2.5 sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-slate-200/70 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/90 shrink-0 text-center">
              {canDismiss ? (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={dismissing}
                  onClick={() => {
                    void onDismiss();
                  }}
                  className={`w-full min-h-[44px] sm:min-h-[46px] px-4 rounded-xl font-display font-bold text-sm tracking-wide transition-colors si-modal-btn ${
                    isChance
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : 'bg-sky-600 hover:bg-sky-700 text-white'
                  }`}
                >
                  {dismissing
                    ? isAutoAction
                      ? t('card.applyingCard')
                      : t('card.closing')
                    : isGoToJail
                      ? t('card.goToJail')
                      : isAutoAction
                        ? t('card.applyContinue')
                        : t('card.continueTurn')}
                </motion.button>
              ) : (
                <p className="text-xs py-1 text-slate-500 dark:text-slate-400 si-modal-sub">
                  {t('card.waitingAck', { name: drawnCard.drawnByName })}
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
});

interface CardDeckManagerModalProps {
  open: boolean;
  onClose: () => void;
  customCards: BoardCard[];
  readOnly?: boolean;
  passGoAmount?: number;
  chanceDeckName?: string;
  communityChestDeckName?: string;
  spaceOverrides?: Record<number, BoardSpaceOverride>;
}

export function CardDeckManagerModal({
  open,
  onClose,
  customCards,
  readOnly = false,
  passGoAmount = 2000,
  chanceDeckName,
  communityChestDeckName,
  spaceOverrides,
}: CardDeckManagerModalProps) {
  const { t, lang } = useTranslation();
  const devLabels = useDevelopmentLabels();
  const [activeDeck, setActiveDeck] = useState<CardDeckType>('chance');
  const [editingCard, setEditingCard] = useState<BoardCard | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const resolvedChanceName = chanceDeckName?.trim() || t('card.chanceTitle');
  const resolvedChestName = communityChestDeckName?.trim() || t('card.chestTitle');

  const resolvedSpaces = useMemo(
    () =>
      spaceOverrides
        ? MONOPOLY_GLOBAL_SPACES.map((space) => {
            const overrideName = spaceOverrides[space.index]?.name?.trim();
            return overrideName ? { ...space, name: overrideName } : space;
          })
        : MONOPOLY_GLOBAL_SPACES,
    [spaceOverrides]
  );

  const deckCustom = customCards.filter((c) => c.deck === activeDeck);
  const defaults =
    activeDeck === 'chance' ? DEFAULT_CHANCE_CARDS : DEFAULT_COMMUNITY_CHEST_CARDS;
  const displayedCards = deckCustom.length > 0 ? deckCustom : defaults;
  const usingDefaults = deckCustom.length === 0;

  const tileOptions = useMemo(
    () => [
      {
        value: NEAREST_AIRPORT_TILE_ID,
        label: t('card.nearestAirport'),
        sublabel: t('card.nearestAirportSub'),
      },
      {
        value: NEAREST_UTILITY_TILE_ID,
        label: t('card.nearestUtility'),
        sublabel: t('card.nearestUtilitySub'),
      },
      ...resolvedSpaces.map((space) => ({
        value: space.id,
        label: `#${space.index} ${space.name}`,
        sublabel: space.type.replace(/_/g, ' '),
      })),
    ],
    [resolvedSpaces, t]
  );

  const actionTypeOptions = useMemo(
    () =>
      VALID_CARD_ACTION_TYPES.map((type) => ({
        value: type,
        label: CARD_ACTION_TYPE_META[type].label,
        sublabel: applyCustomDevLabels(CARD_ACTION_TYPE_META[type].description, devLabels),
      })),
    [devLabels]
  );

  const editingActionType: CardActionType = editingCard
    ? normalizeCardActionType(editingCard.actionType)
    : 'none';
  const editingParams: BoardCardParams = editingCard?.params ?? {};

  const liveSummary = editingCard
    ? formatCardActionSummary(
        {
          actionType: editingActionType,
          params: sanitizeCardParams(editingActionType, editingParams),
          actionSummary: editingCard.actionSummary,
        },
        passGoAmount,
        resolvedSpaces,
        devLabels
      )
    : '';

  const startNewCard = () => {
    setFormError(null);
    setEditingCard({
      id: '',
      deck: activeDeck,
      title: '',
      description: '',
      category: 'cash',
      actionSummary: '',
      actionType: 'collect_from_bank',
      params: defaultParamsForAction('collect_from_bank'),
      isPlaceholder: false,
    });
  };

  const startEditCard = (card: BoardCard) => {
    setFormError(null);
    const normalizedType = normalizeCardActionType(card.actionType);
    setEditingCard({
      ...card,
      actionType: normalizedType,
      params: sanitizeCardParams(normalizedType, card.params),
    });
  };

  const handleActionTypeChange = (nextType: CardActionType) => {
    if (!editingCard) return;
    setFormError(null);
    setEditingCard({
      ...editingCard,
      actionType: nextType,
      category: getCardCategoryForAction(nextType),
      params: defaultParamsForAction(nextType),
    });
  };

  const updateParams = (patch: Partial<BoardCardParams>) => {
    if (!editingCard) return;
    setFormError(null);
    setEditingCard({
      ...editingCard,
      params: {
        ...(editingCard.params ?? {}),
        ...patch,
      },
    });
  };

  const handleResetDefaults = async () => {
    if (readOnly || resetting) return;
    setResetting(true);
    setFormError(null);
    try {
      await roomService.resetBoardDeckDefaults(activeDeck);
      setEditingCard(null);
    } finally {
      setResetting(false);
    }
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || readOnly) return;

    const actionType = normalizeCardActionType(editingCard.actionType);
    const cleanedParams = sanitizeCardParams(actionType, editingCard.params);

    if (actionType === 'move_to_tile' && !cleanedParams.targetTileId) {
      setFormError(t('card.errSelectTarget'));
      return;
    }

    if (actionType === 'move_relative') {
      const steps = Number(cleanedParams.steps ?? 0);
      if (!Number.isFinite(steps) || steps === 0) {
        setFormError(t('card.errNonZeroSteps'));
        return;
      }
    }

    const derivedSummary =
      editingCard.actionSummary.trim() ||
      formatCardActionSummary(
        { actionType, params: cleanedParams, actionSummary: '' },
        passGoAmount,
        resolvedSpaces,
        devLabels
      );

    setSaving(true);
    setFormError(null);
    try {
      const ok = await roomService.saveBoardCard({
        ...editingCard,
        deck: activeDeck,
        actionType,
        params: cleanedParams,
        category: getCardCategoryForAction(actionType),
        actionSummary: derivedSummary,
      });
      if (ok) {
        setEditingCard(null);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('card.managerTitle')}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
          >
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                    {t('card.managerTitle')}
                  </h2>
                  {readOnly && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                      <Lock size={11} />
                      {t('card.readOnly')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {readOnly
                    ? t('card.readOnlyDesc')
                    : t('card.editDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label={t('card.closeManagerAria')}
              >
                <X size={20} />
              </button>
            </div>

            <div className="px-4 sm:px-5 pt-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveDeck('chance');
                    setEditingCard(null);
                    setFormError(null);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    activeDeck === 'chance'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <HelpCircle size={14} />
                  {resolvedChanceName}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveDeck('community_chest');
                    setEditingCard(null);
                    setFormError(null);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    activeDeck === 'community_chest'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Package size={14} />
                  {resolvedChestName}
                </button>
              </div>

              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => {
                      void handleResetDefaults();
                    }}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw size={14} className={resetting ? 'animate-spin' : ''} />
                    {resetting ? t('card.resetting') : t('card.resetDefaults')}
                  </button>
                  <button
                    type="button"
                    onClick={startNewCard}
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    {t('card.addCard')}
                  </button>
                </div>
              )}
            </div>

            <div className="p-4 pb-6 sm:p-5 overflow-y-auto space-y-3 flex-1">
              {usingDefaults && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                  {t('card.usingDefaultDeck', {
                    deck: activeDeck === 'chance' ? resolvedChanceName : resolvedChestName,
                    count: defaults.length,
                  })}{' '}
                  {readOnly
                    ? t('card.onlyBankerCustomize')
                    : t('card.editCustomLive')}
                </div>
              )}

              <AnimatePresence initial={false}>
                {!readOnly && editingCard && (
                  <motion.form
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                    onSubmit={handleSaveCard}
                    className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                        {editingCard.id ? t('card.editCard') : t('card.createCard')}
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${getActionBadgeTone(editingActionType)}`}
                      >
                        {CARD_ACTION_TYPE_META[editingActionType].shortLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          {t('card.cardTitle')}
                        </label>
                        <input
                          type="text"
                          placeholder={t('card.cardTitlePlaceholder')}
                          value={editingCard.title}
                          onChange={(e) =>
                            setEditingCard({ ...editingCard, title: e.target.value })
                          }
                          maxLength={80}
                          required
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          {t('card.actionType')}
                        </label>
                        <ModernSelect
                          size="sm"
                          sheetTitle={t('card.selectActionType')}
                          value={editingActionType}
                          onChange={(val) =>
                            handleActionTypeChange(val as CardActionType)
                          }
                          options={actionTypeOptions}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {t('card.cardDescription')}
                      </label>
                      <textarea
                        placeholder={t('card.cardDescPlaceholder')}
                        value={editingCard.description}
                        onChange={(e) =>
                          setEditingCard({ ...editingCard, description: e.target.value })
                        }
                        rows={2}
                        maxLength={300}
                        required
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {/* Dynamic action parameter controls */}
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 p-3 space-y-2.5">
                      {editingActionType === 'move_to_tile' && (
                        <>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {t('card.destinationTile')}
                            </label>
                            <ModernSelect
                              size="sm"
                              sheetTitle={t('card.destinationTileSheet')}
                              value={editingParams.targetTileId ?? 'space_00_go'}
                              onChange={(val) => updateParams({ targetTileId: val })}
                              options={tileOptions}
                            />
                          </div>
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(editingParams.passGoBonus)}
                              onChange={(e) =>
                                updateParams({ passGoBonus: e.target.checked })
                              }
                              className="rounded border-slate-300 dark:border-slate-700"
                            />
                            {t('card.passGoBonusLabel', { amount: passGoAmount.toLocaleString() })}
                          </label>
                        </>
                      )}

                      {editingActionType === 'move_relative' && (
                        <div className="space-y-2.5">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {t('card.spacesToMove')}
                            </label>
                            <input
                              type="number"
                              min={-39}
                              max={39}
                              step={1}
                              value={editingParams.steps ?? -3}
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateParams({
                                  steps: raw === '' || raw === '-' ? 0 : Number(raw),
                                });
                              }}
                              required
                              className="w-full sm:w-44 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-num text-slate-900 dark:text-slate-100"
                            />
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {t('card.spacesMoveHint')}
                            </p>
                          </div>
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(editingParams.passGoBonus)}
                              onChange={(e) =>
                                updateParams({ passGoBonus: e.target.checked })
                              }
                              className="rounded border-slate-300 dark:border-slate-700"
                            />
                            {t('card.passGoBonusForward')}
                          </label>
                        </div>
                      )}

                      {(editingActionType === 'collect_from_bank' ||
                        editingActionType === 'pay_to_bank' ||
                        editingActionType === 'collect_from_all_players' ||
                        editingActionType === 'pay_all_players') && (
                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            {t('common.amount')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={10000000}
                            step={1}
                            value={editingParams.amount ?? 0}
                            onChange={(e) =>
                              updateParams({
                                amount: Math.max(0, Number(e.target.value || 0)),
                              })
                            }
                            required
                            className="w-full sm:w-48 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-num text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}

                      {editingActionType === 'repairs' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {lang === 'si' && devLabels.hasCustomUnit
                                ? devLabels.unitSingular
                                : applyCustomDevLabels(t('card.costPerHouse'), devLabels)}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={10000000}
                              step={1}
                              value={editingParams.houseCost ?? 0}
                              onChange={(e) =>
                                updateParams({
                                  houseCost: Math.max(0, Number(e.target.value || 0)),
                                })
                              }
                              required
                              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-num text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {lang === 'si' && devLabels.hasCustomMajor
                                ? devLabels.majorSingular
                                : applyCustomDevLabels(t('card.costPerHotel'), devLabels)}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={10000000}
                              step={1}
                              value={editingParams.hotelCost ?? 0}
                              onChange={(e) =>
                                updateParams({
                                  hotelCost: Math.max(0, Number(e.target.value || 0)),
                                })
                              }
                              required
                              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-num text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>
                      )}

                      {(editingActionType === 'go_to_jail' ||
                        editingActionType === 'get_out_of_jail_free' ||
                        editingActionType === 'none') && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {editingActionType === 'go_to_jail'
                            ? t('card.goToJailInfo')
                            : editingActionType === 'get_out_of_jail_free'
                              ? t('card.jailFreeInfo')
                              : t('card.noneInfo')}
                        </p>
                      )}

                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                        {t('card.previewLabel', { summary: liveSummary })}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {t('card.customSummaryLabel')}
                      </label>
                      <input
                        type="text"
                        placeholder={t('card.customSummaryPlaceholder')}
                        value={editingCard.actionSummary}
                        onChange={(e) =>
                          setEditingCard({ ...editingCard, actionSummary: e.target.value })
                        }
                        maxLength={120}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {formError && (
                      <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                        {formError}
                      </div>
                    )}

                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingCard.isPlaceholder}
                        onChange={(e) =>
                          setEditingCard({
                            ...editingCard,
                            isPlaceholder: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 dark:border-slate-700"
                      />
                      {t('card.markPlaceholder')}
                    </label>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCard(null);
                          setFormError(null);
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Save size={14} />
                        {saving ? t('common.saving') : t('card.saveCard')}
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              <div className="space-y-2.5">
                {displayedCards.map((c) => {
                  const rowActionType = normalizeCardActionType(c.actionType);
                  const ActionIcon = getActionIcon(rowActionType);
                  const summaryText = formatCardActionSummary(c, passGoAmount, resolvedSpaces, devLabels);
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-start justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/40"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                            {c.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase inline-flex items-center gap-1 ${getActionBadgeTone(rowActionType)}`}
                          >
                            <ActionIcon size={10} />
                            {CARD_ACTION_TYPE_META[rowActionType].shortLabel}
                          </span>
                          {c.isPlaceholder && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                              {t('card.placeholderBadge')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {c.description}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {summaryText}
                        </p>
                      </div>
                      {!readOnly && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditCard(c)}
                            className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label={`Edit ${c.title}`}
                          >
                            <Edit3 size={14} />
                          </button>
                          {displayedCards.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                void roomService
                                  .deleteBoardCard(c.id, activeDeck)
                                  .catch(() => {})
                              }
                              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              aria-label={`Delete ${c.title}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

