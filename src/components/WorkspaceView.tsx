import { Landmark, Wallet } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAppDispatch, useAppSelector } from '../store';
import { setBankerTab } from '../store/slices/uiSlice';
import { BankerTabView } from './BankerTabView';
import { MoneyTabView } from './MoneyTabView';

export function WorkspaceView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const bankerTab = useAppSelector((s) => s.ui.bankerTab);

  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  if (!isBanker) {
    return <MoneyTabView />;
  }

  return (
    <div className="space-y-5">
      {/* Two-Tab Switcher for Banker Play: "Banker" and "Money" */}
      <div
        role="tablist"
        aria-label="Banker workspace tabs"
        className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/75 rounded-2xl max-w-sm relative"
      >
        <button
          type="button"
          role="tab"
          aria-selected={bankerTab === 'banker'}
          onClick={() => dispatch(setBankerTab('banker'))}
          className={`relative min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap z-10 ${
            bankerTab === 'banker' ? 'text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {bankerTab === 'banker' && (
            <motion.span
              layoutId="banker-tab-pill"
              transition={{ type: 'spring', stiffness: 440, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-emerald-600 shadow-sm -z-10"
            />
          )}
          <Landmark size={17} />
          Banker
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={bankerTab === 'money'}
          onClick={() => dispatch(setBankerTab('money'))}
          className={`relative min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap z-10 ${
            bankerTab === 'money' ? 'text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {bankerTab === 'money' && (
            <motion.span
              layoutId="banker-tab-pill"
              transition={{ type: 'spring', stiffness: 440, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm -z-10"
            />
          )}
          <Wallet size={17} />
          Money
        </button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={bankerTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {bankerTab === 'banker' ? <BankerTabView /> : <MoneyTabView />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
