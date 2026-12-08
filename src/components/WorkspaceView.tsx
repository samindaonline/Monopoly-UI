import { Landmark, Wallet } from 'lucide-react';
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
        className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/75 rounded-2xl max-w-sm"
      >
        <button
          type="button"
          role="tab"
          aria-selected={bankerTab === 'banker'}
          onClick={() => dispatch(setBankerTab('banker'))}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
            bankerTab === 'banker'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Landmark size={17} />
          Banker
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={bankerTab === 'money'}
          onClick={() => dispatch(setBankerTab('money'))}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
            bankerTab === 'money'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Wallet size={17} />
          Money
        </button>
      </div>

      {bankerTab === 'banker' ? <BankerTabView /> : <MoneyTabView />}
    </div>
  );
}
