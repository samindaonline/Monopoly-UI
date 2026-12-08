import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Crown,
  Flag,
  Landmark,
  Settings2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAppSelector } from '../store';
import { socketClient } from '../store/socketClient';
import type { Player } from '../types/monopoly';
import { formatMoney } from '../utils/format';
import { TokenBadge } from './TokenBadge';

const QUICK_AMOUNTS = [20, 50, 100, 200, 500];

export function BankerTabView() {
  const room = useAppSelector((s) => s.room);
  const currency = room.settings?.currencySymbol || '$';
  const passGoAmount = room.settings?.passGoAmount ?? 200;

  const [direction, setDirection] = useState<'pay' | 'collect'>('pay');
  const [targetPlayerId, setTargetPlayerId] = useState<string>(room.players[0]?.id || '');
  const [amountInput, setAmountInput] = useState<string>('200');
  const [noteInput, setNoteInput] = useState<string>('');

  const [managedPlayer, setManagedPlayer] = useState<Player | null>(null);
  const [adjustBalanceInput, setAdjustBalanceInput] = useState<string>('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editName, setEditName] = useState(room.settings?.name || '');
  const [editCurrency, setEditCurrency] = useState(room.settings?.currencySymbol || '$');
  const [editPassGo, setEditPassGo] = useState(String(room.settings?.passGoAmount ?? 200));
  const [editStartingCash, setEditStartingCash] = useState(String(room.settings?.startingCash ?? 1500));
  const [editUnlimited, setEditUnlimited] = useState(room.settings?.unlimitedBank ?? true);
  const [editBankBalance, setEditBankBalance] = useState(String(room.bankBalance));

  useEffect(() => {
    if (!room.players.some((p) => p.id === targetPlayerId) && room.players[0]) {
      setTargetPlayerId(room.players[0].id);
    }
  }, [room.players, targetPlayerId]);

  const openManagePlayer = (player: Player) => {
    setManagedPlayer(player);
    setAdjustBalanceInput(player.id === room.currentPlayerId ? String(player.balance) : '');
  };

  const openSettings = () => {
    setEditName(room.settings?.name || '');
    setEditCurrency(room.settings?.currencySymbol || '$');
    setEditPassGo(String(room.settings?.passGoAmount ?? 200));
    setEditStartingCash(String(room.settings?.startingCash ?? 1500));
    setEditUnlimited(room.settings?.unlimitedBank ?? true);
    setEditBankBalance(String(room.bankBalance));
    setSettingsOpen(true);
  };

  const handleBankAction = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.round(Number(amountInput));
    if (!targetPlayerId || !Number.isFinite(amount) || amount <= 0) return;

    if (direction === 'pay') {
      socketClient.send('bank:pay', {
        toPlayerId: targetPlayerId,
        amount,
        note: noteInput.trim() || 'Bank payout',
      });
    } else {
      socketClient.send('bank:collect', {
        fromPlayerId: targetPlayerId,
        amount,
        note: noteInput.trim() || 'Collected by Bank',
      });
    }
    setNoteInput('');
  };

  const handleQuickAdd = (delta: number) => {
    const current = Math.max(0, Math.round(Number(amountInput) || 0));
    setAmountInput(String(current + delta));
  };

  const handlePassGo = (playerId: string) => {
    socketClient.send('bank:pass_go', { toPlayerId: playerId });
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    socketClient.send('room:update_settings', {
      name: editName.trim(),
      currencySymbol: editCurrency,
      passGoAmount: Number(editPassGo) || 0,
      startingCash: Number(editStartingCash) || 0,
      unlimitedBank: editUnlimited,
      bankBalance: editUnlimited ? undefined : Number(editBankBalance) || 0,
    });
    setSettingsOpen(false);
  };

  const selectedPlayer = room.players.find((p) => p.id === targetPlayerId) || null;
  const parsedAmount = Math.round(Number(amountInput) || 0);

  return (
    <div className="space-y-5">
      {/* Minimal Vault Strip */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white inline-flex items-center justify-center shrink-0">
            <Landmark size={21} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-400 truncate">
              Bank Vault · GO <span className="font-num font-semibold text-emerald-600">{formatMoney(passGoAmount, currency)}</span>
            </p>
            <p className="font-num text-xl sm:text-2xl font-bold text-slate-900">
              {room.settings?.unlimitedBank
                ? 'Unlimited'
                : formatMoney(room.bankBalance, currency)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openSettings}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-sm font-semibold text-slate-700 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Settings2 size={16} />
          <span className="hidden sm:inline">Settings</span>
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Bank Pay / Collect Console */}
        <section className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl mb-4">
            <button
              type="button"
              onClick={() => setDirection('pay')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                direction === 'pay'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight size={16} />
              Pay
            </button>
            <button
              type="button"
              onClick={() => setDirection('collect')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                direction === 'collect'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft size={16} />
              Collect
            </button>
          </div>

          <form onSubmit={handleBankAction} className="space-y-4">
            <div>
              <span className="block text-xs font-semibold text-slate-400 mb-2">
                Player
              </span>
              <div className="grid grid-cols-2 gap-2">
                {room.players.map((p) => {
                  const active = p.id === targetPlayerId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setTargetPlayerId(p.id)}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-colors ${
                        active
                          ? direction === 'pay'
                            ? 'border-emerald-500 bg-emerald-50/80'
                            : 'border-rose-500 bg-rose-50/80'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <TokenBadge token={p.token} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {p.isBanker ? 'Banker' : 'Player'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-400" htmlFor="bank-amount">
                  Amount
                </label>
                <button
                  type="button"
                  onClick={() => setAmountInput('0')}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-700 px-1"
                >
                  Clear
                </button>
              </div>
              <input
                id="bank-amount"
                type="number"
                inputMode="numeric"
                min={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[50px] px-4 py-2.5 text-2xl font-num font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                required
              />

              <div className="grid grid-cols-5 gap-1.5 mt-2">
                {QUICK_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleQuickAdd(amt)}
                    className="min-h-[40px] rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 font-num text-xs font-bold text-slate-700 transition-colors"
                  >
                    +{currency}
                    {amt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <input
                id="bank-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Note (optional)"
                maxLength={80}
                className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={!selectedPlayer || parsedAmount <= 0}
              className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-white font-semibold text-sm sm:text-base transition-colors disabled:opacity-50 font-num ${
                direction === 'pay'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {direction === 'pay'
                ? `Pay ${formatMoney(parsedAmount, currency)} to ${selectedPlayer?.name || 'Player'}`
                : `Collect ${formatMoney(parsedAmount, currency)} from ${selectedPlayer?.name || 'Player'}`}
            </button>
          </form>
        </section>

        {/* Minimal Player Roster (Private Balances Hidden) */}
        <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">
              Players
            </h2>
            <span className="font-num text-xs font-semibold text-slate-400">
              {room.players.length} at table
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {room.players.map((player) => (
              <div
                key={player.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <TokenBadge token={player.token} size="md" />
                  <div className="min-w-0">
                    <p className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                      {player.name}
                      {player.id === room.currentPlayerId ? ' (You)' : ''}
                    </p>
                    <p className="text-xs text-slate-400">
                      {player.isBanker ? 'Banker' : 'Player'}
                      {player.isBankrupt ? ' · Bankrupt' : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handlePassGo(player.id)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-num font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Flag size={14} />
                    +{formatMoney(passGoAmount, currency)}
                  </button>

                  <button
                    type="button"
                    onClick={() => openManagePlayer(player)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    Manage
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Manage Player Sheet */}
      {managedPlayer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setManagedPlayer(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <TokenBadge token={managedPlayer.token} size="md" />
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-base text-slate-900 truncate">
                    {managedPlayer.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {managedPlayer.isBanker ? 'Banker' : 'Player'}
                    {managedPlayer.id === room.currentPlayerId && (
                      <>
                        {' · '}
                        <span className="font-num font-semibold text-emerald-600">
                          {formatMoney(managedPlayer.balance, currency)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManagedPlayer(null)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (adjustBalanceInput === '') return;
                socketClient.send('player:manage', {
                  targetPlayerId: managedPlayer.id,
                  action: 'set_balance',
                  amount: Math.max(0, Number(adjustBalanceInput) || 0),
                });
                setManagedPlayer(null);
              }}
              className="space-y-2 pt-2 border-t border-slate-100"
            >
              <label className="block text-xs font-semibold text-slate-500" htmlFor="adjust-balance">
                Set Balance
              </label>
              <div className="flex gap-2">
                <input
                  id="adjust-balance"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={adjustBalanceInput}
                  onChange={(e) => setAdjustBalanceInput(e.target.value)}
                  placeholder="Enter amount"
                  className="flex-1 min-h-[44px] px-3.5 py-2 text-lg font-num font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={adjustBalanceInput === ''}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap"
                >
                  Apply
                </button>
              </div>
            </form>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  socketClient.send('player:manage', {
                    targetPlayerId: managedPlayer.id,
                    action: 'toggle_bankrupt',
                  });
                  setManagedPlayer(null);
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 inline-flex items-center gap-2.5"
              >
                {managedPlayer.isBankrupt ? (
                  <>
                    <UserCheck size={17} className="text-emerald-600" />
                    Restore Player
                  </>
                ) : (
                  <>
                    <Ban size={17} className="text-amber-600" />
                    Mark Bankrupt
                  </>
                )}
              </button>

              {!managedPlayer.isBanker && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      socketClient.send('player:manage', {
                        targetPlayerId: managedPlayer.id,
                        action: 'transfer_banker',
                      });
                      setManagedPlayer(null);
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 inline-flex items-center gap-2.5"
                  >
                    <Crown size={17} className="text-emerald-600" />
                    Make Banker
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      socketClient.send('player:manage', {
                        targetPlayerId: managedPlayer.id,
                        action: 'remove_player',
                      });
                      setManagedPlayer(null);
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-sm font-semibold text-rose-700 inline-flex items-center gap-2.5"
                  >
                    <UserX size={17} />
                    Remove Player
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settings Sheet */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setSettingsOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveSettings}
            className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900">
                Room Settings
              </h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Close settings"
              >
                <X size={20} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="edit-room-name">
                Table Name
              </label>
              <input
                id="edit-room-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={40}
                className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="edit-curr">
                  Currency
                </label>
                <select
                  id="edit-curr"
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="$">$</option>
                  <option value="£">£</option>
                  <option value="€">€</option>
                  <option value="M">M</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="edit-pass-go">
                  Pass GO
                </label>
                <input
                  id="edit-pass-go"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={editPassGo}
                  onChange={(e) => setEditPassGo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base font-num font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="edit-start-cash">
                  Start Cash
                </label>
                <input
                  id="edit-start-cash"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={editStartingCash}
                  onChange={(e) => setEditStartingCash(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-base font-num font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
              <span className="text-sm font-medium text-slate-700">Unlimited Bank Reserve</span>
              <input
                type="checkbox"
                checked={editUnlimited}
                onChange={(e) => setEditUnlimited(e.target.checked)}
                className="w-5 h-5 accent-emerald-600"
              />
            </label>

            {!editUnlimited && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="edit-bank-bal">
                  Bank Reserve ({editCurrency})
                </label>
                <input
                  id="edit-bank-bal"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={editBankBalance}
                  onChange={(e) => setEditBankBalance(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-base"
            >
              Save
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
