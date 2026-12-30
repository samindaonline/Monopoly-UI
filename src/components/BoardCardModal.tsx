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
import { useMemo, useState } from 'react';
import {
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import type {
  BoardCard,
  BoardCardParams,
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
}

export function DrawnCardModal({
  drawnCard,
  canDismiss,
  onDismiss,
  onMinimize,
  dismissing = false,
  passGoAmount = 2000,
}: DrawnCardModalProps) {
  const isChance = drawnCard?.deck === 'chance';
  const actionType: CardActionType = drawnCard
    ? normalizeCardActionType(drawnCard.card.actionType)
    : 'none';
  const isGoToJail = drawnCard ? isGoToJailAction(drawnCard.card) : false;
  const isJailFree = drawnCard ? isJailFreeAction(drawnCard.card) : false;
  const isAutoAction = actionType !== 'none';
  const meta = CARD_ACTION_TYPE_META[actionType];
  const computedSummary = drawnCard
    ? formatCardActionSummary(drawnCard.card, passGoAmount)
    : '';

  return (
    <AnimatePresence>
      {drawnCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isChance ? 'Chance Card' : 'Community Chest Card'}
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
            className={`relative z-10 w-full max-w-md max-h-[90dvh] flex flex-col rounded-2xl border-2 shadow-2xl overflow-hidden ${
              isChance
                ? 'border-amber-400 dark:border-amber-600 bg-gradient-to-br from-amber-50 via-white to-orange-50 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/40'
                : 'border-sky-400 dark:border-sky-600 bg-gradient-to-br from-sky-50 via-white to-blue-50 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/40'
            }`}
          >
            <div
              className={`px-5 py-4 flex items-center justify-between gap-3 shrink-0 ${
                isChance
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-sky-600 text-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {isChance ? <HelpCircle size={22} /> : <Package size={22} />}
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest opacity-80">
                    {isChance ? 'Chance Card' : 'Community Chest'}
                  </p>
                  <p className="text-xs font-semibold opacity-90">
                    Drawn by {drawnCard.drawnByName}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-black/15 text-[11px] font-bold uppercase tracking-wide">
                  {meta.shortLabel}
                </span>
                {onMinimize && (
                  <button
                    type="button"
                    onClick={onMinimize}
                    className={`min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg transition-colors ${
                      isChance
                        ? 'hover:bg-black/10 text-slate-950'
                        : 'hover:bg-white/15 text-white'
                    }`}
                    aria-label="Minimize card (keep pending)"
                    title="Minimize — reopen from the Board anytime"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4 text-center overflow-y-auto">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                {drawnCard.card.title}
              </h2>

              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                {drawnCard.card.description}
              </p>

              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/50 px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1.5">
                <p>Action: {computedSummary}</p>
                {isAutoAction && (
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    Auto: {meta.description}
                  </p>
                )}
              </div>

              {isJailFree && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center justify-center gap-2">
                  <KeyRound size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Added to {drawnCard.drawnByName}&apos;s hand when applied — use anytime to leave Jail free.
                  </span>
                </div>
              )}

              {drawnCard.card.isPlaceholder && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5">
                  <ShieldAlert size={14} />
                  Sample placeholder card — Banker can customize card content anytime.
                </div>
              )}

              <div className="pt-2">
                {canDismiss ? (
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    disabled={dismissing}
                    onClick={() => {
                      void onDismiss();
                    }}
                    className={`w-full min-h-[48px] px-5 rounded-xl font-display font-bold text-sm tracking-wide transition-colors ${
                      isChance
                        ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                        : 'bg-sky-600 hover:bg-sky-700 text-white'
                    }`}
                  >
                    {dismissing
                      ? isAutoAction
                        ? 'Applying Card...'
                        : 'Closing...'
                      : isGoToJail
                        ? 'Go to Jail'
                        : isAutoAction
                          ? 'Apply & Continue Turn'
                          : 'Continue Turn'}
                  </motion.button>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Waiting for {drawnCard.drawnByName} or the Banker to acknowledge this card...
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

interface CardDeckManagerModalProps {
  open: boolean;
  onClose: () => void;
  customCards: BoardCard[];
  readOnly?: boolean;
  passGoAmount?: number;
}

export function CardDeckManagerModal({
  open,
  onClose,
  customCards,
  readOnly = false,
  passGoAmount = 2000,
}: CardDeckManagerModalProps) {
  const [activeDeck, setActiveDeck] = useState<CardDeckType>('chance');
  const [editingCard, setEditingCard] = useState<BoardCard | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const deckCustom = customCards.filter((c) => c.deck === activeDeck);
  const defaults =
    activeDeck === 'chance' ? DEFAULT_CHANCE_CARDS : DEFAULT_COMMUNITY_CHEST_CARDS;
  const displayedCards = deckCustom.length > 0 ? deckCustom : defaults;
  const usingDefaults = deckCustom.length === 0;

  const tileOptions = useMemo(
    () => [
      {
        value: NEAREST_AIRPORT_TILE_ID,
        label: 'Nearest Airport',
        sublabel: 'Moves to next airport ahead (2× rent if owned)',
      },
      {
        value: NEAREST_UTILITY_TILE_ID,
        label: 'Nearest Utility',
        sublabel: 'Moves to next utility ahead (100× dice if owned)',
      },
      ...MONOPOLY_GLOBAL_SPACES.map((space) => ({
        value: space.id,
        label: `#${space.index} ${space.name}`,
        sublabel: space.type.replace(/_/g, ' '),
      })),
    ],
    []
  );

  const actionTypeOptions = useMemo(
    () =>
      VALID_CARD_ACTION_TYPES.map((type) => ({
        value: type,
        label: CARD_ACTION_TYPE_META[type].label,
        sublabel: CARD_ACTION_TYPE_META[type].description,
      })),
    []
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
        passGoAmount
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
      setFormError('Please select a target board tile.');
      return;
    }

    if (actionType === 'move_relative') {
      const steps = Number(cleanedParams.steps ?? 0);
      if (!Number.isFinite(steps) || steps === 0) {
        setFormError('Enter a non-zero number of spaces (e.g. -3 or 4).');
        return;
      }
    }

    const derivedSummary =
      editingCard.actionSummary.trim() ||
      formatCardActionSummary(
        { actionType, params: cleanedParams, actionSummary: '' },
        passGoAmount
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
          aria-label={
            readOnly
              ? 'View Chance & Community Chest Cards'
              : 'Manage Chance & Community Chest Cards'
          }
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
                    Card Deck Manager
                  </h2>
                  {readOnly && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                      <Lock size={11} />
                      Read-only
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {readOnly
                    ? 'Active Chance and Community Chest rules. Only the Banker can edit decks.'
                    : 'Configure structured Chance and Community Chest actions for this room.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Close card manager"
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
                  Chance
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
                  Community Chest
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
                    {resetting ? 'Resetting...' : 'Reset to Default Cards'}
                  </button>
                  <button
                    type="button"
                    onClick={startNewCard}
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    Add Card
                  </button>
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
              {usingDefaults && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                  Using the preloaded Global Edition{' '}
                  {activeDeck === 'chance' ? 'Chance' : 'Community Chest'} deck (
                  {defaults.length} cards).
                  {readOnly
                    ? ' Only the Banker can customize these cards.'
                    : ' Edit or add custom cards anytime — changes sync live for all players.'}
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
                        {editingCard.id ? 'Edit Card' : 'Create Card'}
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
                          Card Title
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Flight to Hong Kong"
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
                          Action Type
                        </label>
                        <ModernSelect
                          size="sm"
                          sheetTitle="Select Card Action Type"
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
                        Card Description
                      </label>
                      <textarea
                        placeholder="Instruction text displayed when this card is drawn"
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
                              Destination Tile
                            </label>
                            <ModernSelect
                              size="sm"
                              sheetTitle="Destination Board Tile"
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
                            Award Pass GO bonus ({passGoAmount.toLocaleString()}) if passing or landing on GO
                          </label>
                        </>
                      )}

                      {editingActionType === 'move_relative' && (
                        <div className="space-y-2.5">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              Spaces to Move (negative moves backward)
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
                              Example: -3 goes back 3 spaces; wraps smoothly past tile #0.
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
                            Award Pass GO bonus if moving forward past GO
                          </label>
                        </div>
                      )}

                      {(editingActionType === 'collect_from_bank' ||
                        editingActionType === 'pay_to_bank' ||
                        editingActionType === 'collect_from_all_players' ||
                        editingActionType === 'pay_all_players') && (
                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            Amount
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
                              Cost per House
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
                              Cost per Hotel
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
                            ? 'Sends the player directly to Jail (tile #10) with no Pass GO bonus and ends their turn.'
                            : editingActionType === 'get_out_of_jail_free'
                              ? 'Adds one redeemable Get Out of Jail Free card to the player’s hand.'
                              : 'No automatic balance or board movement changes occur when this card is acknowledged.'}
                        </p>
                      )}

                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                        Preview: {liveSummary}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Custom Summary Label (optional)
                      </label>
                      <input
                        type="text"
                        placeholder="Leave blank to auto-generate from the action settings"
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
                      Mark as placeholder card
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
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Save size={14} />
                        {saving ? 'Saving...' : 'Save Card'}
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              <div className="space-y-2.5">
                {displayedCards.map((c) => {
                  const rowActionType = normalizeCardActionType(c.actionType);
                  const ActionIcon = getActionIcon(rowActionType);
                  const summaryText = formatCardActionSummary(c, passGoAmount);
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
                              Placeholder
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

