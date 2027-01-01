import { onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { ActionErrorToast } from './components/ActionErrorToast';
import { AppShell } from './components/AppShell';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { MoneyTabView } from './components/MoneyTabView';
import { MonivoLogoMark, MonivoWordmark } from './components/MonivoBrand';
import { MonivoLoadingScreen } from './components/MonivoLoadingScreen';
import { NotificationToastStack } from './components/NotificationToastStack';
import { useTranslation } from './i18n';
import { lazyWithRetry } from './utils/lazyWithRetry';

const LobbyView = lazyWithRetry(() =>
  import('./components/LobbyView').then((m) => ({ default: m.LobbyView }))
);
const NotificationSidebar = lazyWithRetry(() =>
  import('./components/NotificationSidebar').then((m) => ({
    default: m.NotificationSidebar,
  }))
);
const PropertyAuctionModal = lazyWithRetry(() =>
  import('./components/PropertyAuctionModal').then((m) => ({
    default: m.PropertyAuctionModal,
  }))
);

const AgreementsView = lazyWithRetry(() =>
  import('./components/AgreementsView').then((m) => ({ default: m.AgreementsView }))
);
const BankerTabView = lazyWithRetry(() =>
  import('./components/BankerTabView').then((m) => ({ default: m.BankerTabView }))
);
const EconomicStatsView = lazyWithRetry(() =>
  import('./components/EconomicStatsPanel').then((m) => ({ default: m.EconomicStatsView }))
);
const LoansView = lazyWithRetry(() =>
  import('./components/LoansView').then((m) => ({ default: m.LoansView }))
);
const MonopolyBoardView = lazyWithRetry(() =>
  import('./components/MonopolyBoardView').then((m) => ({ default: m.MonopolyBoardView }))
);
const NewspaperView = lazyWithRetry(() =>
  import('./components/NewspaperView').then((m) => ({ default: m.NewspaperView }))
);
const RollDiceView = lazyWithRetry(() =>
  import('./components/RollDiceView').then((m) => ({ default: m.RollDiceView }))
);
const RulesGuideView = lazyWithRetry(() =>
  import('./components/RulesGuideView').then((m) => ({ default: m.RulesGuideView }))
);
const SettingsView = lazyWithRetry(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const TransactionHistoryView = lazyWithRetry(() =>
  import('./components/TransactionHistoryView').then((m) => ({
    default: m.TransactionHistoryView,
  }))
);
import { auth, googleProvider, testConnection } from './firebase/client';
import { roomService } from './firebase/roomService';
import { useAppDispatch, useAppSelector } from './store';
import { setActiveView } from './store/slices/uiSlice';
import {
  initSoundUnlock,
  playErrorTone,
  playMoneyReceived,
  playMoneySent,
} from './utils/soundEffects';

export default function App() {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const roomCode = useAppSelector((s) => s.room.code);
  const ownerUid = useAppSelector((s) => s.room.ownerUid);
  const newspaperName = useAppSelector((s) => s.room.settings?.newspaperName);
  const boardEnabled = useAppSelector((s) => s.room.boardEnabled);
  const diceEnabled = useAppSelector((s) => s.room.diceEnabled);
  const agreementsEnabled = useAppSelector((s) => s.room.agreementsEnabled);
  const loansEnabled = useAppSelector((s) => s.room.loansEnabled);
  const players = useAppSelector((s) => s.room.players);
  const currentPlayerId = useAppSelector((s) => s.room.currentPlayerId);
  const connectionStatus = useAppSelector((s) => s.room.connectionStatus);
  const playersCount = players.length;
  const activeView = useAppSelector((s) => s.ui.activeView);
  const actionBannerError = useAppSelector((s) => s.ui.actionBannerError);
  const currentPlayer = players.find((p) => p.id === currentPlayerId) || null;
  const isBanker = Boolean(
    currentPlayer && (ownerUid ? currentPlayer.id === ownerUid : currentPlayer.isBanker)
  );

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const prevPlayerKeyRef = useRef<string | null>(null);
  const prevBalanceRef = useRef<number | null>(null);
  const prevErrorRef = useRef<string | null>(null);

  useEffect(() => {
    initSoundUnlock();
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        roomService.disconnectLocal();
        setRestoring(false);
        return;
      }

      const urlParams = new URLSearchParams(window.location.search);
      const urlRoom = urlParams.get('room')?.trim().toUpperCase();
      const saved = roomService.loadSavedSession();

      if (saved && saved.playerId === nextUser.uid && (!urlRoom || urlRoom === saved.code)) {
        setRestoring(true);
        try {
          await roomService.tryRestoreSession(nextUser.uid);
        } finally {
          setRestoring(false);
        }
      } else {
        setRestoring(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (playersCount > 0 && !isBanker && activeView === 'bank') {
      dispatch(setActiveView('workspace'));
    }
    if (playersCount > 0 && !boardEnabled && activeView === 'board') {
      dispatch(setActiveView('workspace'));
    }
    if (playersCount > 0 && (!diceEnabled || boardEnabled) && activeView === 'dice') {
      dispatch(setActiveView('workspace'));
    }
    if (playersCount > 0 && !agreementsEnabled && activeView === 'agreements') {
      dispatch(setActiveView('workspace'));
    }
    if (playersCount > 0 && !loansEnabled && activeView === 'loans') {
      dispatch(setActiveView('workspace'));
    }
  }, [
    activeView,
    agreementsEnabled,
    boardEnabled,
    diceEnabled,
    dispatch,
    isBanker,
    loansEnabled,
    playersCount,
  ]);

  // Global sound feedback for balance changes across any screen
  useEffect(() => {
    if (!roomCode || !currentPlayer || currentPlayer.balance === undefined) {
      prevPlayerKeyRef.current = null;
      prevBalanceRef.current = null;
      return;
    }
    const key = `${roomCode}:${currentPlayer.id}`;
    if (prevPlayerKeyRef.current !== key) {
      prevPlayerKeyRef.current = key;
      prevBalanceRef.current = currentPlayer.balance;
      return;
    }
    const prev = prevBalanceRef.current;
    if (prev !== null && prev !== currentPlayer.balance) {
      const delta = currentPlayer.balance - prev;
      if (delta > 0) {
        playMoneyReceived();
      } else if (delta < 0) {
        playMoneySent();
      }
    }
    prevBalanceRef.current = currentPlayer.balance;
  }, [roomCode, currentPlayer]);

  // Subtle alert tone when an error banner appears
  useEffect(() => {
    if (actionBannerError && actionBannerError !== prevErrorRef.current) {
      playErrorTone();
    }
    prevErrorRef.current = actionBannerError;
  }, [actionBannerError]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : t('auth.signInError');
      if (msg.includes('auth/unauthorized-domain')) {
        setAuthError(t('auth.unauthorizedDomain', { hostname: window.location.hostname }));
      } else if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady || restoring) {
    return (
      <MotionConfig reducedMotion="user">
        <MonivoLoadingScreen
          variant="fullscreen"
          statusText={restoring ? t('loading.connectingTable') : t('loading.connecting')}
        />
      </MotionConfig>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
          <header className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 shrink-0">
                <MonivoLogoMark size="md" />
                <MonivoWordmark size="md" />
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="hidden sm:inline text-xs font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                  {t('common.monopolyBanking')}
                </span>
                <LanguageSwitcher compact />
              </div>
            </div>
          </header>

          <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-12">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-8 text-center space-y-6"
            >
              <div className="space-y-3">
                <MonivoLogoMark size="xl" className="mx-auto shadow-md" />
                <div className="space-y-1">
                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                    {t('auth.signInTitle')}
                  </h1>
                  <p className="text-xs font-display font-semibold text-slate-500 dark:text-slate-400">
                    Monivo <span className="text-[#009E60]">by Lazarus</span>
                  </p>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t('auth.signInSubtitle')}
                </p>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-3 transition-colors"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.3 14.2c-.2-.7-.4-1.4-.4-2.2s.2-1.5.4-2.2V6.7H1.3C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l4-3.1Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l4 3.1c.9-2.9 3.6-5 6.7-5Z"
                  />
                </svg>
                {signingIn ? t('auth.signingIn') : t('auth.continueWithGoogle')}
              </motion.button>
            </motion.div>
          </main>
          <ActionErrorToast message={authError} onDismiss={() => setAuthError(null)} />
        </div>
      </MotionConfig>
    );
  }

  const renderView = () => {
    switch (activeView) {
      case 'bank':
        return isBanker ? <BankerTabView /> : <MoneyTabView />;
      case 'board':
        return boardEnabled ? <MonopolyBoardView /> : <MoneyTabView />;
      case 'dice':
        return !boardEnabled && diceEnabled ? <RollDiceView /> : <MoneyTabView />;
      case 'settings':
        return <SettingsView />;
      case 'history':
        return <TransactionHistoryView />;
      case 'agreements':
        return agreementsEnabled ? <AgreementsView /> : <MoneyTabView />;
      case 'loans':
        return loansEnabled ? <LoansView /> : <MoneyTabView />;
      case 'economy':
        return <EconomicStatsView />;
      case 'newspaper':
        return <NewspaperView />;
      case 'rules':
        return <RulesGuideView />;
      case 'workspace':
      default:
        return <MoneyTabView />;
    }
  };

  const getViewLoadingText = () => {
    switch (activeView) {
      case 'board':
        return t('loading.preparingBoard');
      case 'bank':
        return t('loading.openingBank');
      case 'newspaper':
        return t('loading.preparingPaper', { name: newspaperName?.trim() || 'The Mono Chronicle' });
      case 'loans':
        return t('loading.loadingCredit');
      case 'agreements':
        return t('loading.loadingAgreements');
      case 'economy':
        return t('loading.calculatingPulse');
      case 'history':
        return t('loading.loadingLedger');
      case 'settings':
        return t('loading.loadingSettings');
      case 'rules':
        return t('loading.loadingRules');
      default:
        return t('loading.connecting');
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {!roomCode || playersCount === 0 ? (
          connectionStatus === 'connecting' ? (
            <motion.div
              key="room-connecting"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <MonivoLoadingScreen variant="fullscreen" statusText={t('loading.loadingRoom')} />
            </motion.div>
          ) : (
            <motion.div
              key="lobby"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Suspense
                fallback={
                  <MonivoLoadingScreen variant="fullscreen" statusText={t('loading.connecting')} />
                }
              >
                <LobbyView user={user} />
              </Suspense>
            </motion.div>
          )
        ) : (
          <motion.div
            key="table"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <AppShell>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeView}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                >
                  <Suspense
                    fallback={
                      <MonivoLoadingScreen
                        variant="contained"
                        statusText={getViewLoadingText()}
                      />
                    }
                  >
                    {renderView()}
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            </AppShell>
            <Suspense fallback={null}>
              <PropertyAuctionModal />
              <NotificationSidebar />
            </Suspense>
            <NotificationToastStack />
            <ActionErrorToast />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
