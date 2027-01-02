import { signOut, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Clock,
  KeyRound,
  Landmark,
  LayoutGrid,
  LogOut,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { auth } from '../firebase/client';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import { setRoomError } from '../store/slices/roomSlice';
import { setActionBannerError } from '../store/slices/uiSlice';
import {
  DEFAULT_MORTGAGE_DEFAULT_ROUNDS,
  MAX_MORTGAGE_DEFAULT_ROUNDS,
  type RoomSummary,
} from '../types/monopoly';
import { ActionErrorToast } from './ActionErrorToast';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ModernSelect } from './ModernSelect';
import { MonivoLogoMark, MonivoWordmark } from './MonivoBrand';
import { MonivoLoadingScreen } from './MonivoLoadingScreen';
import { PlayerAvatar } from './PlayerAvatar';

interface LobbyViewProps {
  user: User;
}

export function LobbyView({ user }: LobbyViewProps) {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const roomError = useAppSelector((s) => s.room.error);
  const actionBannerError = useAppSelector((s) => s.ui.actionBannerError);
  const connectionStatus = useAppSelector((s) => s.room.connectionStatus);

  const defaultDisplayName = (user.displayName || user.email?.split('@')[0] || '').slice(0, 28);
  const joinCodeInputRef = useRef<HTMLInputElement | null>(null);

  const [activeAction, setActiveAction] = useState<'create' | 'join' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [inviteDetected, setInviteDetected] = useState(false);

  const [hostName, setHostName] = useState(defaultDisplayName);
  const [roomName, setRoomName] = useState('');
  const [gameMode, setGameMode] = useState<'physical' | 'online'>('physical');
  const [currencySymbol, setCurrencySymbol] = useState('LKR');
  const [startingCash, setStartingCash] = useState('15000');
  const [passGoAmount, setPassGoAmount] = useState('2000');
  const [defaultRounds, setDefaultRounds] = useState(String(DEFAULT_MORTGAGE_DEFAULT_ROUNDS));
  const [unlimitedBank, setUnlimitedBank] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [playerName, setPlayerName] = useState(defaultDisplayName);
  const [roomPreview, setRoomPreview] = useState<RoomSummary | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [myRooms, setMyRooms] = useState<RoomSummary[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('room');
    let focusTimer: number | null = null;
    if (codeParam) {
      const cleaned = codeParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      setJoinCode(cleaned);
      setInviteDetected(cleaned.length > 0);
      focusTimer = window.setTimeout(() => joinCodeInputRef.current?.focus(), 120);
    }
    return () => {
      if (focusTimer !== null) {
        window.clearTimeout(focusTimer);
      }
    };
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
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    roomService
      .previewRoom(cleaned)
      .then((data) => {
        if (!cancelled) setRoomPreview(data);
      })
      .catch(() => {
        if (!cancelled) setRoomPreview(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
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
          if (
            parsed.error.includes('permission-denied') ||
            parsed.error.includes('Missing or insufficient permissions')
          ) {
            return t('lobby.permissionDenied');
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

  const verificationWarning = !user.emailVerified
    ? t('lobby.verifyEmailWarning')
    : null;

  const toastError = actionBannerError || roomError || verificationWarning;

  const handleOpenMyRoom = (code: string) => {
    setCreateError(null);
    setJoinError(null);
    dispatch(setRoomError(null));
    dispatch(setActionBannerError(null));
    setActiveAction('join');
    try {
      roomService.subscribeToRoom(code);
    } catch (error) {
      setActiveAction(null);
      const msg = extractLobbyError(error, t('lobby.errorOpenTable'));
      setJoinError(msg);
      dispatch(setActionBannerError(msg));
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    dispatch(setRoomError(null));

    if (!user.emailVerified) {
      setCreateError(t('lobby.verifyEmailCreate'));
      return;
    }
    if (!hostName.trim()) {
      setCreateError(t('lobby.errorEnterName'));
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
    const parsedDefaultRounds =
      defaultRounds.trim() !== '' && Number.isFinite(Number(defaultRounds))
        ? Math.max(
            0,
            Math.min(MAX_MORTGAGE_DEFAULT_ROUNDS, Math.round(Number(defaultRounds)))
          )
        : DEFAULT_MORTGAGE_DEFAULT_ROUNDS;

    setActiveAction('create');
    setSubmitting(true);
    try {
      await roomService.createRoom({
        hostName: hostName.trim(),
        boardEnabled: gameMode === 'online',
        settings: {
          name: roomName.trim() || `${hostName.trim()}'s Table`,
          currencySymbol,
          startingCash: parsedStartingCash,
          passGoAmount: parsedPassGo,
          mortgageDefaultRounds: parsedDefaultRounds,
          unlimitedBank,
        },
      });
    } catch (error) {
      const msg = extractLobbyError(error, t('lobby.errorCreateFailed'));
      setCreateError(msg);
      dispatch(setActionBannerError(msg));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    dispatch(setRoomError(null));
    dispatch(setActionBannerError(null));

    if (!user.emailVerified) {
      setJoinError(t('lobby.verifyEmailJoin'));
      return;
    }
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      setJoinError(t('lobby.errorEnterRoomCode'));
      return;
    }
    if (!playerName.trim()) {
      setJoinError(t('lobby.errorEnterPlayerName'));
      return;
    }

    setActiveAction('join');
    setSubmitting(true);
    try {
      await roomService.joinRoom({
        code,
        playerName: playerName.trim(),
      });
    } catch (error) {
      const msg = extractLobbyError(error, t('lobby.errorJoinFailed'));
      setJoinError(msg);
      dispatch(setActionBannerError(msg));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    roomService.disconnectLocal();
    await signOut(auth);
  };

  const showRoomLoader = submitting || connectionStatus === 'connecting';

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {showRoomLoader && (
        <MonivoLoadingScreen
          variant="fullscreen"
          statusText={
            activeAction === 'create'
              ? t('loading.preparingBoard')
              : t('loading.loadingRoom')
          }
        />
      )}

      {/* Clean Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 dark:border-slate-800/90 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <MonivoLogoMark size="md" />
            <MonivoWordmark size="md" />
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="hidden md:flex items-center gap-2 pr-1 min-w-0">
              <PlayerAvatar
                name={user.displayName || user.email || t('common.player')}
                color="#009E60"
                photoUrl={
                  user.photoURL && user.photoURL.startsWith('https://')
                    ? user.photoURL
                    : undefined
                }
                size="sm"
              />
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[160px]">
                {user.displayName || user.email}
              </span>
            </div>
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={t('auth.signOut')}
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">{t('auth.signOut')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 sm:space-y-10">
        {/* Prominent Brand Hero */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="text-center max-w-2xl mx-auto space-y-3"
        >
          <div className="inline-flex items-center justify-center gap-3">
            <MonivoLogoMark size="lg" className="shadow-sm rounded-2xl" />
            <div className="text-left">
              <span className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-none block">
                Monivo
              </span>
              <span className="text-xs sm:text-sm font-bold tracking-wide text-[#009E60] block mt-0.5">
                by Lazarus
              </span>
            </div>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 text-balance pt-1">
            {t('lobby.heroTitle')}
          </h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            {t('lobby.heroSubtitle')}
          </p>
        </motion.section>

        {/* Primary Dual Action Grid: Create Room & Join Room */}
        <section
          aria-label="Create or join a room"
          className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6 items-stretch"
        >
          {/* Card 1: Create Room */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col h-full"
          >
            <div className="px-5 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-slate-100 dark:border-slate-800/80 flex items-start gap-3.5">
              <span className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 text-[#009E60] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                <Landmark size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
                  {t('lobby.createRoom')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {t('lobby.createRoomDesc')}
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateRoom} className="p-5 sm:p-6 flex-1 flex flex-col gap-4">
              <div>
                <label
                  className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
                  htmlFor="host-name"
                >
                  {t('lobby.bankerNameLabel')}
                </label>
                <input
                  id="host-name"
                  type="text"
                  value={hostName}
                  onChange={(e) => {
                    setHostName(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder={t('lobby.yourNamePlaceholder')}
                  maxLength={28}
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-sm sm:text-base bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-[#009E60]/60 focus:border-[#009E60] transition-colors"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t('lobby.tableMode')}
                </span>
                <div
                  role="radiogroup"
                  aria-label={t('lobby.tableMode')}
                  className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={gameMode === 'physical'}
                    onClick={() => setGameMode('physical')}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      gameMode === 'physical'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Landmark size={14} className={gameMode === 'physical' ? 'text-[#009E60]' : ''} />
                    <span className="truncate">{t('lobby.modePhysical')}</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={gameMode === 'online'}
                    onClick={() => setGameMode('online')}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      gameMode === 'online'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <LayoutGrid size={14} className={gameMode === 'online' ? 'text-[#009E60]' : ''} />
                    <span className="truncate">{t('lobby.modeOnline')}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug px-0.5">
                  {gameMode === 'online' ? t('lobby.modeOnlineDesc') : t('lobby.modePhysicalDesc')}
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700/90 hover:border-emerald-300 dark:hover:border-emerald-800 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal size={14} className="text-[#009E60] dark:text-emerald-400" />
                    {showAdvanced ? t('lobby.hideRules') : t('lobby.customizeRules')}
                  </span>
                  <ChevronDown
                    size={15}
                    className={`transition-transform duration-200 ${showAdvanced ? 'rotate-180' : ''}`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {showAdvanced && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-4 space-y-3.5">
                        <div>
                          <label
                            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                            htmlFor="room-name"
                          >
                            {t('lobby.roomNameLabel')}
                          </label>
                          <input
                            id="room-name"
                            type="text"
                            value={roomName}
                            onChange={(e) => setRoomName(e.target.value)}
                            placeholder={t('lobby.roomNamePlaceholder')}
                            maxLength={40}
                            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-[#009E60]/60 focus:border-[#009E60]"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label
                              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                              htmlFor="currency-select"
                            >
                              {t('lobby.currencyLabel')}
                            </label>
                            <ModernSelect
                              id="currency-select"
                              accent="emerald"
                              sheetTitle={t('lobby.selectCurrency')}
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
                              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                              htmlFor="starting-cash"
                            >
                              {t('lobby.startingCashLabel')}
                            </label>
                            <input
                              id="starting-cash"
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={1000000}
                              value={startingCash}
                              onChange={(e) => setStartingCash(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 text-sm font-num font-semibold bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-[#009E60]/60 focus:border-[#009E60]"
                            />
                          </div>

                          <div>
                            <label
                              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                              htmlFor="pass-go"
                            >
                              {t('lobby.passGoLabel')}
                            </label>
                            <input
                              id="pass-go"
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={100000}
                              value={passGoAmount}
                              onChange={(e) => setPassGoAmount(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 text-sm font-num font-semibold bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-[#009E60]/60 focus:border-[#009E60]"
                            />
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 p-3 flex items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Clock size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <label
                                htmlFor="default-rounds"
                                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                              >
                                {t('lobby.defaultRoundsLabel')}
                              </label>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                {t('lobby.defaultRoundsHint')}
                              </p>
                            </div>
                          </div>
                          <input
                            id="default-rounds"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MORTGAGE_DEFAULT_ROUNDS}
                            value={defaultRounds}
                            onChange={(e) => setDefaultRounds(e.target.value)}
                            className="w-20 min-h-[40px] px-2.5 py-1.5 text-sm text-center font-num font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#009E60]/60 focus:border-[#009E60] shrink-0"
                          />
                        </div>

                        <label className="flex items-center justify-between gap-4 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 cursor-pointer">
                          <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                            {t('lobby.unlimitedBankLabel')}
                          </span>
                          <input
                            type="checkbox"
                            checked={unlimitedBank}
                            onChange={(e) => setUnlimitedBank(e.target.checked)}
                            className="w-4.5 h-4.5 accent-[#009E60] rounded"
                          />
                        </label>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="mt-auto pt-1 space-y-3">
                <AnimatePresence initial={false}>
                  {createError && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      role="alert"
                      className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
                    >
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      <span className="leading-snug">{createError}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <motion.button
                  whileTap={{ scale: 0.985 }}
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#009E60] hover:bg-[#008852] disabled:opacity-60 text-white font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <Plus size={18} />
                  {submitting && activeAction === 'create' ? t('lobby.creatingButton') : t('lobby.createButton')}
                </motion.button>
              </div>
            </form>
          </motion.div>

          {/* Card 2: Join Room */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className={`bg-white dark:bg-slate-900 border rounded-2xl shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col h-full ${
              inviteDetected
                ? 'border-blue-400 dark:border-blue-600 ring-2 ring-blue-500/15'
                : 'border-slate-200/90 dark:border-slate-800'
            }`}
          >
            <div className="px-5 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-slate-100 dark:border-slate-800/80 flex items-start gap-3.5">
              <span className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 inline-flex items-center justify-center shrink-0">
                <KeyRound size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
                    {t('lobby.joinRoom')}
                  </h2>
                  {inviteDetected && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/70 px-1.5 py-0.5 rounded">
                      {t('lobby.inviteBadge')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {t('lobby.joinRoomDesc')}
                </p>
              </div>
            </div>

            <form onSubmit={handleJoinRoom} className="p-5 sm:p-6 flex-1 flex flex-col gap-4">
              <div>
                <label
                  className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
                  htmlFor="room-code"
                >
                  {t('lobby.roomCodeLabel')}
                </label>
                <div className="relative">
                  <KeyRound
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none"
                  />
                  <input
                    ref={joinCodeInputRef}
                    id="room-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 6)
                      );
                      if (joinError) setJoinError(null);
                    }}
                    placeholder={t('lobby.roomCodePlaceholder')}
                    maxLength={6}
                    autoComplete="off"
                    className="w-full min-h-[48px] pl-10 pr-4 py-2.5 text-lg font-mono font-bold tracking-[0.18em] uppercase bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 transition-colors"
                    required
                  />
                </div>

                <AnimatePresence initial={false}>
                  {previewLoading && joinCode.length === 6 && (
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="mt-2 text-xs text-slate-400 dark:text-slate-500"
                    >
                      {t('lobby.checkingCode')}
                    </motion.p>
                  )}
                  {!previewLoading && roomPreview && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      className="mt-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/70 dark:border-blue-900/60 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-blue-900 dark:text-blue-200 truncate">
                          {roomPreview.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            roomPreview.boardEnabled
                              ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {roomPreview.boardEnabled ? t('lobby.modeOnline') : t('lobby.modePhysical')}
                        </span>
                      </div>
                      <span className="font-num font-semibold text-blue-700 dark:text-blue-300 shrink-0">
                        {roomPreview.playerCount}p · {roomPreview.currencySymbol}
                        {roomPreview.startingCash.toLocaleString()}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div>
                <label
                  className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
                  htmlFor="player-name"
                >
                  {t('lobby.yourNameLabel')}
                </label>
                <input
                  id="player-name"
                  type="text"
                  value={playerName}
                  onChange={(e) => {
                    setPlayerName(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder={t('lobby.yourNamePlaceholder')}
                  maxLength={28}
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-sm sm:text-base bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 transition-colors"
                  required
                />
              </div>

              <div className="mt-auto pt-1 space-y-3">
                <AnimatePresence initial={false}>
                  {joinError && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      role="alert"
                      className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
                    >
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      <span className="leading-snug">{joinError}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <motion.button
                  whileTap={{ scale: 0.985 }}
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  {submitting && activeAction === 'join' ? t('lobby.joiningButton') : t('lobby.joinButton')}
                  <ArrowRight size={18} />
                </motion.button>
              </div>
            </form>
          </motion.div>
        </section>

        {/* Your Active Tables */}
        {myRooms.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                {t('lobby.activeTables')}
              </h2>
              <span className="font-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                {myRooms.length} {myRooms.length === 1 ? t('lobby.tableSingle') : t('lobby.tablePlural')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {myRooms.map((r) => (
                <div
                  key={r.code}
                  className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-xs hover:shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                        {r.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider shrink-0 inline-flex items-center gap-1 ${
                          r.isBanker
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#009E60] dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/70'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700'
                        }`}
                      >
                        {r.isBanker && <ShieldCheck size={11} />}
                        {r.isBanker ? t('lobby.roleBanker') : t('lobby.rolePlayer')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-num">
                      <span className="font-mono font-bold tracking-wider text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                        {r.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          r.boardEnabled
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {r.boardEnabled ? t('lobby.modeOnline') : t('lobby.modePhysical')}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users size={13} />
                        {r.playerCount === 1
                          ? t('lobby.playerCount', { count: r.playerCount })
                          : t('lobby.playersCount', { count: r.playerCount })}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenMyRoom(r.code)}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-[#009E60] dark:bg-slate-800 dark:hover:bg-[#009E60] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {t('lobby.resume')}
                    <ArrowRight size={14} />
                  </button>
                </div>
              ))}
            </div>
          </motion.section>
        )}
      </main>

      <footer className="py-5 text-center text-xs text-slate-400 dark:text-slate-500 border-t border-slate-200/60 dark:border-slate-800/60">
        Monivo <span className="font-semibold text-[#009E60]">by Lazarus</span>
      </footer>

      <ActionErrorToast
        message={toastError}
        onDismiss={() => {
          dispatch(setRoomError(null));
          dispatch(setActionBannerError(null));
        }}
      />
    </div>
  );
}
