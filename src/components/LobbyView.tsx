import { ArrowRight, KeyRound, Landmark, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../store';
import { setRoomError } from '../store/slices/roomSlice';
import { socketClient } from '../store/socketClient';
import { PLAYER_TOKENS, type PlayerTokenId, type RoomState } from '../types/monopoly';
import { TokenBadge } from './TokenBadge';

interface RoomPreview {
  code: string;
  name: string;
  currencySymbol: string;
  startingCash: number;
  passGoAmount: number;
  playerCount: number;
}

export function LobbyView() {
  const dispatch = useAppDispatch();
  const roomError = useAppSelector((s) => s.room.error);

  const [mode, setMode] = useState<'join' | 'create'>('create');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [hostName, setHostName] = useState('');
  const [hostToken, setHostToken] = useState<PlayerTokenId>('top_hat');
  const [roomName, setRoomName] = useState('');
  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [startingCash, setStartingCash] = useState('1500');
  const [passGoAmount, setPassGoAmount] = useState('200');
  const [unlimitedBank, setUnlimitedBank] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [playerToken, setPlayerToken] = useState<PlayerTokenId>('racecar');
  const [roomPreview, setRoomPreview] = useState<RoomPreview | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('room');
    if (codeParam) {
      setJoinCode(codeParam.toUpperCase().slice(0, 6));
      setMode('join');
    }
  }, []);

  useEffect(() => {
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setRoomPreview(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/rooms/${encodeURIComponent(cleaned)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: RoomPreview | null) => {
        if (!cancelled) setRoomPreview(data);
      })
      .catch(() => {
        if (!cancelled) setRoomPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [joinCode]);

  const activeError = localError || roomError;

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    dispatch(setRoomError(null));

    if (!hostName.trim()) {
      setLocalError('Enter your name to open a room as Banker.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: hostName.trim(),
          token: hostToken,
          settings: {
            name: roomName.trim() || `${hostName.trim()}'s Table`,
            currencySymbol,
            startingCash: Math.max(0, Number(startingCash) || 1500),
            passGoAmount: Math.max(0, Number(passGoAmount) || 200),
            unlimitedBank,
          },
        }),
      });
      const data = (await res.json()) as {
        room?: RoomState;
        playerId?: string;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.room || !data.playerId || !data.sessionToken) {
        setLocalError(data.error || 'Could not create room.');
        return;
      }
      socketClient.connect(
        {
          code: data.room.code,
          playerId: data.playerId,
          sessionToken: data.sessionToken,
        },
        data.room
      );
    } catch {
      setLocalError('Unable to reach the game server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    dispatch(setRoomError(null));

    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      setLocalError('Enter the 6-character room code.');
      return;
    }
    if (!playerName.trim()) {
      setLocalError('Enter your player name.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: playerName.trim(),
          token: playerToken,
        }),
      });
      const data = (await res.json()) as {
        room?: RoomState;
        playerId?: string;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.room || !data.playerId || !data.sessionToken) {
        setLocalError(data.error || 'Could not join room.');
        return;
      }
      socketClient.connect(
        {
          code: data.room.code,
          playerId: data.playerId,
          sessionToken: data.sessionToken,
        },
        data.room
      );
    } catch {
      setLocalError('Unable to reach the game server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white inline-flex items-center justify-center">
              <Landmark size={17} />
            </span>
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
              MonoVault
            </span>
          </div>
          <span className="text-xs font-medium text-slate-400 whitespace-nowrap">
            Monopoly Banking
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="mb-6 text-center">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 text-balance">
            Monopoly Bank, Simplified
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Create a room as Banker or join with a 6-character code.
          </p>
        </div>

        {/* Vibrant Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-2xl mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setLocalError(null);
            }}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
              mode === 'create'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Room
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setLocalError(null);
            }}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
              mode === 'join'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Join Room
          </button>
        </div>

        {activeError && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {activeError}
          </div>
        )}

        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6">
          {mode === 'create' ? (
            <form onSubmit={handleCreateRoom} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5" htmlFor="host-name">
                  Banker Name
                </label>
                <input
                  id="host-name"
                  type="text"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="Your name"
                  maxLength={28}
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-500 mb-2">
                  Token
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {PLAYER_TOKENS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setHostToken(t.id)}
                      className={`min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl border p-1.5 transition-colors ${
                        hostToken === t.id
                          ? 'border-emerald-500 bg-emerald-50 text-slate-900'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-500'
                      }`}
                      aria-label={t.label}
                    >
                      <TokenBadge token={t.id} size="sm" />
                      <span className="text-[11px] font-medium truncate max-w-full">{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  <SlidersHorizontal size={15} />
                  {showAdvanced ? 'Hide room settings' : 'Customize cash & rules'}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3.5 pt-3.5 border-t border-slate-100">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="room-name">
                        Table Name
                      </label>
                      <input
                        id="room-name"
                        type="text"
                        value={roomName}
                        onChange={(e) => setRoomName(e.target.value)}
                        placeholder="Game Night"
                        maxLength={40}
                        className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="currency-select">
                          Currency
                        </label>
                        <select
                          id="currency-select"
                          value={currencySymbol}
                          onChange={(e) => setCurrencySymbol(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="$">$</option>
                          <option value="£">£</option>
                          <option value="€">€</option>
                          <option value="M">M</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="starting-cash">
                          Start Cash
                        </label>
                        <input
                          id="starting-cash"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={startingCash}
                          onChange={(e) => setStartingCash(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 text-base font-num font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="pass-go">
                          Pass GO
                        </label>
                        <input
                          id="pass-go"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={passGoAmount}
                          onChange={(e) => setPassGoAmount(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 text-base font-num font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer">
                      <span className="text-sm font-medium text-slate-700">Unlimited Bank Reserve</span>
                      <input
                        type="checkbox"
                        checked={unlimitedBank}
                        onChange={(e) => setUnlimitedBank(e.target.checked)}
                        className="w-5 h-5 accent-emerald-600 rounded"
                      />
                    </label>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
              >
                {submitting ? 'Opening...' : 'Create Room'}
                <ArrowRight size={18} />
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoinRoom} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5" htmlFor="room-code">
                  Room Code
                </label>
                <div className="relative">
                  <KeyRound
                    size={18}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="room-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                    placeholder="MK7492"
                    maxLength={6}
                    className="w-full min-h-[48px] pl-10 pr-4 py-2.5 text-lg font-mono tracking-widest uppercase bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>
                {roomPreview && (
                  <p className="mt-2 text-xs text-blue-600 font-semibold font-num">
                    {roomPreview.name} · {roomPreview.playerCount} players · {roomPreview.currencySymbol}
                    {roomPreview.startingCash.toLocaleString()}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5" htmlFor="player-name">
                  Player Name
                </label>
                <input
                  id="player-name"
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Your name"
                  maxLength={28}
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-500 mb-2">
                  Token
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {PLAYER_TOKENS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPlayerToken(t.id)}
                      className={`min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl border p-1.5 transition-colors ${
                        playerToken === t.id
                          ? 'border-blue-600 bg-blue-50 text-slate-900'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-500'
                      }`}
                      aria-label={t.label}
                    >
                      <TokenBadge token={t.id} size="sm" />
                      <span className="text-[11px] font-medium truncate max-w-full">{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
              >
                {submitting ? 'Joining...' : 'Join Room'}
                <ArrowRight size={18} />
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
