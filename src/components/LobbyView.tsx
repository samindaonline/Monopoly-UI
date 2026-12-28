import { signOut, type User } from 'firebase/auth';
import {
  ArrowRight,
  KeyRound,
  Landmark,
  LogOut,
  SlidersHorizontal,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { auth } from '../firebase/client';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setRoomError } from '../store/slices/roomSlice';
import type { RoomSummary } from '../types/monopoly';
import { ActionErrorToast } from './ActionErrorToast';
import { ModernSelect } from './ModernSelect';
import { PlayerAvatar } from './PlayerAvatar';

interface LobbyViewProps {
  user: User;
}

export function LobbyView({ user }: LobbyViewProps) {
  const dispatch = useAppDispatch();
  const roomError = useAppSelector((s) => s.room.error);

  const defaultDisplayName = (user.displayName || user.email?.split('@')[0] || '').slice(0, 28);

  const [mode, setMode] = useState<'join' | 'create'>('create');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [hostName, setHostName] = useState(defaultDisplayName);
  const [roomName, setRoomName] = useState('');
  const [currencySymbol, setCurrencySymbol] = useState('LKR');
  const [startingCash, setStartingCash] = useState('15000');
  const [passGoAmount, setPassGoAmount] = useState('2000');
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
    const loadRooms = async () => {
      if (!user.emailVerified && auth.currentUser) {
        try {
          await auth.currentUser.reload();
        } catch {
          // Ignore network reload failure
        }
      }
      if (!auth.currentUser?.emailVerified) {
        if (!cancelled) setMyRooms([]);
        return;
      }
      try {
        const rooms = await roomService.listMyRooms();
        if (!cancelled) setMyRooms(rooms);
      } catch {
        if (!cancelled) setMyRooms([]);
      }
    };
    void loadRooms();
    return () => {
      cancelled = true;
    };
  }, [user.uid, user.emailVerified]);

  useEffect(() => {
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length !== 6 || !user.emailVerified) {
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
  }, [joinCode, user.emailVerified]);

  const extractLobbyError = (error: unknown, fallback: string): string => {
    if (error instanceof Error) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string };
        if (parsed?.error) {
          if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient permissions')) {
            return 'Permission denied while accessing this table. Check the room code and make sure your account is verified.';
          }
          return parsed.error;
        }
      } catch {
        return error.message || fallback;
      }
      return error.message || fallback;
    }
    return fallback;
  };

  const activeError =
    localError ||
    roomError ||
    (!user.emailVerified
      ? 'Your Google email is not verified yet. Please verify your email before creating or joining tables.'
      : null);

  const handleOpenMyRoom = (code: string) => {
    setLocalError(null);
    dispatch(setRoomError(null));
    try {
      roomService.subscribeToRoom(code);
    } catch (error) {
      setLocalError(extractLobbyError(error, 'Could not open this table.'));
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    dispatch(setRoomError(null));

    if (!hostName.trim()) {
      setLocalError('Enter your name to open a room as Banker.');
      return;
    }

    const parsedStartingCash =
      startingCash.trim() !== '' && Number.isFinite(Number(startingCash))
        ? Math.max(0, Math.min(1000000, Math.round(Number(startingCash))))
        : 15000;
    const parsedPassGo =
      passGoAmount.trim() !== '' && Number.isFinite(Number(passGoAmount))
        ? Math.max(0, Math.min(100000, Math.round(Number(passGoAmount))))
        : 2000;

    setSubmitting(true);
    try {
      await roomService.createRoom({
        hostName: hostName.trim(),
        settings: {
          name: roomName.trim() || `${hostName.trim()}'s Table`,
          currencySymbol,
          startingCash: parsedStartingCash,
          passGoAmount: parsedPassGo,
          unlimitedBank,
        },
      });
    } catch (error) {
      setLocalError(extractLobbyError(error, 'Could not create room.'));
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
      setLocalError(extractLobbyError(error, 'Could not join room.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    roomService.disconnectLocal();
    await signOut(auth);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center">
              <Landmark size={17} />
            </span>
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Mono Wallet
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
            <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
              {user.displayName || user.email}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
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
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Monopoly Bank, Simplified
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Create a room as Banker or join with a 6-character code.
          </p>
        </motion.div>

        {/* Smooth Sliding Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-2xl relative">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setLocalError(null);
            }}
            className={`relative min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap z-10 ${
              mode === 'create'
                ? 'text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
              mode === 'join'
                ? 'text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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

        <motion.div
          layout
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 overflow-hidden"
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
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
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
                    className="w-full min-h-[46px] px-3.5 py-2.5 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowAdvanced(!showAdvanced)}
                    className="min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300"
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
                        className="mt-3 space-y-3.5 pt-3.5 border-t border-slate-100 dark:border-slate-800"
                      >
                        <div>
                          <label
                            className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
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
                            className="w-full min-h-[44px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label
                              className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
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
                                { value: 'LKR', label: 'Sri Lankan Rupee', triggerLabel: 'LKR', badge: 'LKR' },
                                { value: '$', label: 'US Dollar', triggerLabel: 'USD', badge: '$' },
                                { value: '£', label: 'British Pound', triggerLabel: 'GBP', badge: '£' },
                                { value: '€', label: 'Euro', triggerLabel: 'EUR', badge: '€' },
                                { value: 'M', label: 'Monopoly Cash', triggerLabel: 'M', badge: 'M' },
                              ]}
                            />
                          </div>

                          <div>
                            <label
                              className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                              htmlFor="starting-cash"
                            >
                              Start Cash
                            </label>
                            <input
                              id="starting-cash"
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={1000000}
                              value={startingCash}
                              onChange={(e) => setStartingCash(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 text-base font-num font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>

                          <div>
                            <label
                              className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                              htmlFor="pass-go"
                            >
                              Pass GO
                            </label>
                            <input
                              id="pass-go"
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={100000}
                              value={passGoAmount}
                              onChange={(e) => setPassGoAmount(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 text-base font-num font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>
                        </div>

                        <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer">
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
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
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="room-code"
                  >
                    Room Code
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={18}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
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
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 text-lg font-mono tracking-widest uppercase bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-600"
                      required
                    />
                  </div>
                  <AnimatePresence>
                    {roomPreview && (
                      <motion.p
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="mt-2 text-xs text-blue-600 dark:text-blue-400 font-semibold font-num"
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
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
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
                    className="w-full min-h-[46px] px-3.5 py-2.5 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-600"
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
            className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                Your Active Tables
              </h2>
              <span className="font-num text-xs font-semibold text-slate-400 dark:text-slate-500">
                {myRooms.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {myRooms.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => handleOpenMyRoom(r.code)}
                  className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {r.name}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 font-num">
                      <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                        {r.code}
                      </span>
                      {' · '}
                      {r.playerCount} {r.playerCount === 1 ? 'player' : 'players'}
                      {r.isBanker ? ' · Banker' : ''}
                      {r.boardEnabled ? ' · Board Active' : ''}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                    Open
                    <ArrowRight size={14} />
                  </span>
                </button>
              ))}
            </div>
          </motion.section>
        )}
      </main>
      <ActionErrorToast
        message={activeError}
        onDismiss={() => {
          setLocalError(null);
          dispatch(setRoomError(null));
        }}
      />
    </div>
  );
}
