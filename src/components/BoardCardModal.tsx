import {
  Edit3,
  HelpCircle,
  KeyRound,
  Package,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import {
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import type {
  BoardCard,
  BoardCardCategory,
  CardDeckType,
  DrawnCardState,
} from '../types/monopoly';
import { ModernSelect } from './ModernSelect';

interface DrawnCardModalProps {
  drawnCard: DrawnCardState | null;
  canDismiss: boolean;
  onDismiss: () => Promise<void>;
  dismissing?: boolean;
}

export function DrawnCardModal({
  drawnCard,
  canDismiss,
  onDismiss,
  dismissing = false,
}: DrawnCardModalProps) {
  const isChance = drawnCard?.deck === 'chance';
  const cardText = drawnCard
    ? `${drawnCard.card.title} ${drawnCard.card.description} ${drawnCard.card.actionSummary}`
    : '';
  const isGoToJail = Boolean(
    drawnCard &&
      (drawnCard.card.id.includes('go_to_jail') ||
        (drawnCard.card.category === 'jail' && /\bgo\s+to\s+jail\b/i.test(cardText)))
  );
  const isJailFree = Boolean(
    drawnCard &&
      !isGoToJail &&
      (drawnCard.card.id.includes('get_out_of_jail_free') ||
        /get\s+out\s+(?:of|from)\s+jail\s+free/i.test(cardText) ||
        (drawnCard.card.category === 'jail' &&
          /\b(jail\s*free|escape|pardon|free\s+(?:from|of)\s+jail)\b/i.test(cardText)))
  );

  return (
    <AnimatePresence>
      {drawnCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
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
            className={`relative z-10 w-full max-w-md rounded-2xl border-2 shadow-2xl overflow-hidden ${
              isChance
                ? 'border-amber-400 dark:border-amber-600 bg-gradient-to-br from-amber-50 via-white to-orange-50 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/40'
                : 'border-sky-400 dark:border-sky-600 bg-gradient-to-br from-sky-50 via-white to-blue-50 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/40'
            }`}
          >
            <div
              className={`px-5 py-4 flex items-center justify-between gap-3 ${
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
              <span className="px-2.5 py-1 rounded-lg bg-black/15 text-[11px] font-bold uppercase tracking-wide">
                {drawnCard.card.category}
              </span>
            </div>

            <div className="p-6 space-y-4 text-center">
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                {drawnCard.card.title}
              </h2>

              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                {drawnCard.card.description}
              </p>

              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/50 px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
                Action: {drawnCard.card.actionSummary}
              </div>

              {isJailFree && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center justify-center gap-2">
                  <KeyRound size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Saved to {drawnCard.drawnByName}&apos;s hand — use anytime to leave Jail free or send to another player.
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
                    className={`w-full min-h-[46px] px-5 rounded-xl font-display font-bold text-sm tracking-wide transition-colors ${
                      isChance
                        ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                        : 'bg-sky-600 hover:bg-sky-700 text-white'
                    }`}
                  >
                    {dismissing ? 'Closing...' : 'Continue Turn'}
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
}

export function CardDeckManagerModal({
  open,
  onClose,
  customCards,
}: CardDeckManagerModalProps) {
  const [activeDeck, setActiveDeck] = useState<CardDeckType>('chance');
  const [editingCard, setEditingCard] = useState<BoardCard | null>(null);
  const [saving, setSaving] = useState(false);

  const deckCustom = customCards.filter((c) => c.deck === activeDeck);
  const defaults =
    activeDeck === 'chance' ? DEFAULT_CHANCE_CARDS : DEFAULT_COMMUNITY_CHEST_CARDS;
  const displayedCards = deckCustom.length > 0 ? deckCustom : defaults;
  const usingDefaults = deckCustom.length === 0;

  const startNewCard = () => {
    setEditingCard({
      id: '',
      deck: activeDeck,
      title: '',
      description: '',
      category: 'special',
      actionSummary: '',
      isPlaceholder: false,
    });
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard) return;
    setSaving(true);
    try {
      const ok = await roomService.saveBoardCard({
        ...editingCard,
        deck: activeDeck,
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Manage Chance & Community Chest Cards"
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
            className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                  Card Deck Manager
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure Chance and Community Chest cards for this game room.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close card manager"
              >
                <X size={20} />
              </button>
            </div>

            <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveDeck('chance');
                    setEditingCard(null);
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

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void roomService.resetBoardDeckDefaults(activeDeck).catch(() => {})}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <RotateCcw size={14} />
                  Reset Official Deck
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
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {usingDefaults && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                  Using the preloaded Global Edition {activeDeck === 'chance' ? 'Chance' : 'Community Chest'} deck ({defaults.length} cards). No setup required — edit or add custom cards only if desired.
                </div>
              )}

              {editingCard && (
                <form
                  onSubmit={handleSaveCard}
                  className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3"
                >
                  <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                    {editingCard.id ? 'Edit Card' : 'Create Card'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="Card Title"
                      value={editingCard.title}
                      onChange={(e) =>
                        setEditingCard({ ...editingCard, title: e.target.value })
                      }
                      maxLength={80}
                      required
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <ModernSelect
                      size="sm"
                      sheetTitle="Card Category"
                      value={editingCard.category}
                      onChange={(val) =>
                        setEditingCard({
                          ...editingCard,
                          category: val as BoardCardCategory,
                        })
                      }
                      options={[
                        { value: 'cash', label: 'Cash Event', sublabel: 'Pay or receive money' },
                        { value: 'move', label: 'Board Movement', sublabel: 'Advance or jump to a space' },
                        { value: 'jail', label: 'Jail / Detention', sublabel: 'Send to or free from jail' },
                        { value: 'special', label: 'Special Rule', sublabel: 'Custom card effect' },
                      ]}
                    />
                  </div>
                  <textarea
                    placeholder="Card description / instruction text"
                    value={editingCard.description}
                    onChange={(e) =>
                      setEditingCard({ ...editingCard, description: e.target.value })
                    }
                    rows={2}
                    maxLength={300}
                    required
                    className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    placeholder="Short action summary (e.g. Collect or pay amount)"
                    value={editingCard.actionSummary}
                    onChange={(e) =>
                      setEditingCard({ ...editingCard, actionSummary: e.target.value })
                    }
                    maxLength={120}
                    required
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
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
                      onClick={() => setEditingCard(null)}
                      className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Save size={14} />
                      {saving ? 'Saving...' : 'Save Card'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                {displayedCards.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-start justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                          {c.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-700 dark:text-slate-300">
                          {c.category}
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
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-500">
                        {c.actionSummary}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingCard(c)}
                        className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label={`Edit ${c.title}`}
                      >
                        <Edit3 size={14} />
                      </button>
                      {displayedCards.length > 1 && (
                        <button
                          type="button"
                          onClick={() => void roomService.deleteBoardCard(c.id, activeDeck).catch(() => {})}
                          className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                          aria-label={`Delete ${c.title}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
