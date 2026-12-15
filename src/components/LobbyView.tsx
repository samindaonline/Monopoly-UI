import { signOut, type User } from 'firebase/auth';
import {
  ArrowRight,
  KeyRound,
  Landmark,
  LogOut,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { auth } from '../firebase/client';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setRoomError } from '../store/slices/roomSlice';
import { toggleSoundEnabled } from '../store/slices/uiSlice';
import type { RoomSummary } from '../types/monopoly';
import { playSoundToggleConfirm } from '../utils/soundEffects';
import { ModernSelect } from './ModernSelect';
import { PlayerAvatar } from './PlayerAvatar';

interface LobbyViewProps {
  user: User;
}

export function LobbyView({ user }: LobbyViewProps) {
  const dispatch = useAppDispatch();
  const roomError = useAppSelector((s) => s.room.error);
  const soundEnabled = useAppSelector((s) => s.ui.soundEnabled);

  const defaultDisplayName = (user.displayName || user.email?.split('@')[0] || '').slice(0, 28);

  const [mode, setMode] = useState<'join' | 'create'>('create');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [hostName, setHostName] = useState(defaultDisplayName);
  const [roomName, setRoomName] = useState('');
  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [startingCash, setStartingCash] = useState('1500');
  const [passGoAmount, setPassGoAmount] = useState('200');
  const [unlimitedBank, setUnlimitedBank] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [playerName, setPlayerName] = useState(defaultDisplayName);
  const [roomPreview, setRoomPreview] = useState<RoomSummary | null>(null);
  const [myRooms, setMyRooms] = useState<RoomSummary[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('room');
    if (codeParam) {
      setJoinCode(codeParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
      setMode('join');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    roomService
      .listMyRooms()
      .then((rooms) => {
        if (!cancelled) setMyRooms(rooms);
      })
      .catch(() => {
        if (!cancelled) setMyRooms([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user.uid]);

  useEffect(() => {
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setRoomPreview(null);
      return;
    }
    let cancelled = false;
    roomService
      .previewRoom(cleaned)
      .then((data) => {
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
      await roomService.createRoom({
        hostName: hostName.trim(),
        settings: {
          name: roomName.trim() || `${hostName.trim()}'s Table`,
          currencySymbol,
          startingCash: Math.max(0, Number(startingCash) || 1500),
          passGoAmount: Math.max(0, Number(passGoAmount) || 200),
          unlimitedBank,
        },
      });
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : 'Could not create room.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    dispatch(setRoomError(null));

    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      setLocalError('Enter the 6-character room code.');
      return;
    }
    if (!playerName.trim()) {
      setLocalError('Enter your player name.');
      return;
    }

    setSubmitting(true);
    try {
      await roomService.joinRoom({
        code,
        playerName: playerName.trim(),
      });
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : 'Could not join room.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    roomService.disconnectLocal();
    await signOut(auth);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center">
              <Landmark size={17} />
            </span>
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
              MonoVault
            </span>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <PlayerAvatar
              name={user.displayName || user.email || 'Player'}
              color="#059669"
              photoUrl={
                user.photoURL && user.photoURL.startsWith('https://')
                  ? user.photoURL
                  : undefined
              }
              size="sm"
            />
            <span className="hidden sm:inline text-xs font-medium text-slate-500 truncate max-w-[180px]">
              {user.displayName || user.email}
            </span>
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                dispatch(toggleSoundEnabled(next));
                if (next) playSoundToggleConfirm();
              }}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 transition-colors shrink-0"
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              title={soundEnabled ? 'Sounds On' : 'Sounds Muted'}
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut size={14} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="text-center"
        >
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 text-balance">
            Monopoly Bank, Simplified
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Create a room as Banker or join with a 6-character code.
          </p>
        </motion.div>

        {/* Smooth Sliding Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-2xl relative">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setLocalError(null);
            }}
            className={`relative min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap z-10 ${
              mode === 'create' ? 'text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {mode === 'create' && (
              <motion.span
                layoutId="lobby-mode-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-emerald-600 shadow-sm -z-10"
              />
            )}
            Create Room
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setLocalError(null);
            }}
            className={`relative min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap z-10 ${
              mode === 'join' ? 'text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {mode === 'join' && (
              <motion.span
                layoutId="lobby-mode-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm -z-10"
              />
            )}
            Join Room
          </button>
        </div>

        <AnimatePresence>
          {activeError && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {activeError}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div
          layout
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 overflow-hidden"
        >
          <AnimatePresence mode="wait">
            {mode === 'create' ? (
              <motion.form
                key="create-form"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleCreateRoom}
                className="space-y-5"
              >
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 mb-1.5"
                    htmlFor="host-name"
                  >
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
                  <button
                    type="button"
                    onClick={() => setShowAdvanced(!showAdvanced)}
                    className="min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    <SlidersHorizontal size={15} />
                    {showAdvanced ? 'Hide room settings' : 'Customize cash & rules'}
                  </button>

                  <AnimatePresence initial={false}>
                    {showAdvanced && (
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="mt-3 space-y-3.5 pt-3.5 border-t border-slate-100"
                      >
                        <div>
                          <label
                            className="block text-xs font-semibold text-slate-500 mb-1"
                            htmlFor="room-name"
                          >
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

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label
                              className="block text-xs font-semibold text-slate-500 mb-1"
                              htmlFor="currency-select"
                            >
                              Currency
                            </label>
                            <ModernSelect
                              id="currency-select"
                              accent="emerald"
                              sheetTitle="Select Currency"
                              value={currencySymbol}
                              onChange={setCurrencySymbol}
                              options={[
                                { value: '$', label: 'US Dollar', triggerLabel: 'USD', badge: '$' },
                                { value: '£', label: 'British Pound', triggerLabel: 'GBP', badge: '£' },
                                { value: '€', label: 'Euro', triggerLabel: 'EUR', badge: '€' },
                                { value: 'M', label: 'Monopoly Cash', triggerLabel: 'M', badge: 'M' },
                              ]}
                            />
                          </div>

                          <div>
                            <label
                              className="block text-xs font-semibold text-slate-500 mb-1"
                              htmlFor="starting-cash"
                            >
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
                            <label
                              className="block text-xs font-semibold text-slate-500 mb-1"
                              htmlFor="pass-go"
                            >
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
                          <span className="text-sm font-medium text-slate-700">
                            Unlimited Bank Reserve
                          </span>
                          <input
                            type="checkbox"
                            checked={unlimitedBank}
                            onChange={(e) => setUnlimitedBank(e.target.checked)}
                            className="w-5 h-5 accent-emerald-600 rounded"
                          />
                        </label>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <motion.button
                  whileTap={{ scale: 0.985 }}
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting ? 'Opening...' : 'Create Room'}
                  <ArrowRight size={18} />
                </motion.button>
              </motion.form>
            ) : (
              <motion.form
                key="join-form"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleJoinRoom}
                className="space-y-5"
              >
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 mb-1.5"
                    htmlFor="room-code"
                  >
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
                      onChange={(e) =>
                        setJoinCode(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 6)
                        )
                      }
                      placeholder="MK7492"
                      maxLength={6}
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 text-lg font-mono tracking-widest uppercase bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                      required
                    />
                  </div>
                  <AnimatePresence>
                    {roomPreview && (
                      <motion.p
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="mt-2 text-xs text-blue-600 font-semibold font-num"
                      >
                        {roomPreview.name} · {roomPreview.playerCount} players ·{' '}
                        {roomPreview.currencySymbol}
                        {roomPreview.startingCash.toLocaleString()}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 mb-1.5"
                    htmlFor="player-name"
                  >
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

                <motion.button
                  whileTap={{ scale: 0.985 }}
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting ? 'Joining...' : 'Join Room'}
                  <ArrowRight size={18} />
                </motion.button>
              </motion.form>
            )}
          </AnimatePresence>
        </motion.div>

        {myRooms.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.05 }}
            className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-slate-900">Your Active Tables</h2>
              <span className="font-num text-xs font-semibold text-slate-400">
                {myRooms.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {myRooms.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => roomService.subscribeToRoom(r.code)}
                  className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">{r.name}</p>
                    <p className="text-xs text-slate-400 mt-0.5 font-num">
                      <span className="font-mono font-semibold text-slate-600">{r.code}</span>
                      {' · '}
                      {r.playerCount} {r.playerCount === 1 ? 'player' : 'players'}
                      {r.isBanker ? ' · Banker' : ''}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-600 inline-flex items-center gap-1 shrink-0">
                    Open
                    <ArrowRight size={14} />
                  </span>
                </button>
              ))}
            </div>
          </motion.section>
        )}
      </main>
    </div>
  );
}
