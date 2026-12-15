import {
  Bell,
  Check,
  Copy,
  FileText,
  HandCoins,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Share2,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setActionBannerError,
  setActiveView,
  toggleMobileSidebar,
  toggleNotificationSidebar,
} from '../store/slices/uiSlice';
import type { SidebarView } from '../types/monopoly';
import { formatMoney } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';

interface AppShellProps {
  children: ReactNode;
}

const NAV_ACCENTS: Record<SidebarView, string> = {
  workspace: 'bg-emerald-600',
  history: 'bg-blue-600',
  agreements: 'bg-violet-600',
  loans: 'bg-amber-500',
  economy: 'bg-teal-600',
};

const MOBILE_ACTIVE_TEXT: Record<SidebarView, string> = {
  workspace: 'text-emerald-600',
  history: 'text-blue-600',
  agreements: 'text-violet-600',
  loans: 'text-amber-600',
  economy: 'text-teal-600',
};

export function AppShell({ children }: AppShellProps) {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const notifications = useAppSelector((s) => s.notifications);
  const loans = useAppSelector((s) => s.loans.items);
  const agreements = useAppSelector((s) => s.agreements.items);
  const ui = useAppSelector((s) => s.ui);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState(false);

  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const canDeleteRoom =
    Boolean(room.currentPlayerId) &&
    (room.currentPlayerId === room.bankerId || room.currentPlayerId === room.ownerUid);
  const currency = room.settings?.currencySymbol || '$';
  const unreadCount = notifications.items.filter(
    (n) => !notifications.readIds.includes(n.id)
  ).length;

  const pendingLoansCount = loans.filter((l) => l.status === 'pending').length;
  const pendingAgreementsCount = agreements.filter((a) => a.status === 'pending').length;

  const navItems: Array<{
    id: SidebarView;
    label: string;
    mobileLabel: string;
    icon: typeof LayoutDashboard;
    badgeCount?: number;
  }> = [
    {
      id: 'workspace',
      label: currentPlayer?.isBanker ? 'Banker & Money' : 'Money',
      mobileLabel: 'Play',
      icon: LayoutDashboard,
    },
    {
      id: 'history',
      label: 'Transaction History',
      mobileLabel: 'History',
      icon: History,
    },
    {
      id: 'agreements',
      label: 'Agreements',
      mobileLabel: 'Deals',
      icon: FileText,
      badgeCount: pendingAgreementsCount || undefined,
    },
    {
      id: 'loans',
      label: 'Loans',
      mobileLabel: 'Loans',
      icon: HandCoins,
      badgeCount: pendingLoansCount || undefined,
    },
    {
      id: 'economy',
      label: 'Economic Stats',
      mobileLabel: 'Economy',
      icon: TrendingUp,
    },
  ];

  const handleCopyCode = async () => {
    if (!room.code) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyInviteLink = async () => {
    if (!room.code) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleLeaveRoom = () => {
    void roomService.leaveRoom();
  };

  const handleDeleteRoom = async () => {
    setDeletingRoom(true);
    try {
      await roomService.deleteRoomAndClearStore();
      setDeleteConfirmOpen(false);
    } finally {
      setDeletingRoom(false);
    }
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/80">
      {/* Brand Header */}
      <div className="h-14 px-4 border-b border-slate-100 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
            <Landmark size={17} />
          </span>
          <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
            MonoVault
          </span>
        </div>
        <button
          type="button"
          onClick={() => dispatch(toggleMobileSidebar(false))}
          className="lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation menu"
        >
          <X size={20} />
        </button>
      </div>

      {/* Minimal Room Code Strip */}
      <div className="p-4 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-xs font-medium text-slate-400 truncate">
            {room.settings?.name || 'Table'}
          </span>
          <span className="text-xs font-semibold text-emerald-600 shrink-0">
            {room.connectionStatus === 'connected' ? 'Live' : 'Syncing'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xl font-bold tracking-widest text-slate-900 tabular-nums">
            {room.code}
          </span>
          <div className="flex items-center gap-1">
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={handleCopyCode}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors"
              title="Copy room code"
              aria-label="Copy room code"
            >
              {copiedCode ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={handleCopyInviteLink}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors"
              title="Copy invite link"
              aria-label="Copy invite link"
            >
              {copiedLink ? <Check size={16} className="text-emerald-600" /> : <Share2 size={16} />}
            </motion.button>
          </div>
        </div>
      </div>

      {/* Sidebar Menu Items */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1.5" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = ui.activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => dispatch(setActiveView(item.id))}
              className={`relative w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-sm font-semibold transition-colors whitespace-nowrap z-10 ${
                active ? 'text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={isMobile ? 'mobile-sidebar-pill' : 'desktop-sidebar-pill'}
                  transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                  className={`absolute inset-0 rounded-xl -z-10 ${NAV_ACCENTS[item.id]}`}
                />
              )}
              <span className="flex items-center gap-3 min-w-0">
                <Icon size={18} className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badgeCount ? (
                <span
                  className={`font-num text-xs font-bold ${
                    active ? 'text-white/90' : 'text-amber-600'
                  }`}
                >
                  {item.badgeCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Current Seat, Leave & Delete Room Actions */}
      <div className="p-3 border-t border-slate-100 space-y-1.5">
        {currentPlayer && (
          <div className="px-2.5 py-2 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <PlayerAvatar
                name={currentPlayer.name}
                color={currentPlayer.color}
                photoUrl={currentPlayer.photoUrl}
                size="sm"
                isBanker={currentPlayer.isBanker}
              />
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400 truncate">
                  {currentPlayer.isBanker ? 'Banker' : 'Player'}
                </p>
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {currentPlayer.name}
                </p>
              </div>
            </div>
            <span className="font-num text-sm font-bold text-emerald-600 shrink-0">
              {formatMoney(currentPlayer.balance ?? 0, currency)}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={handleLeaveRoom}
          className="w-full min-h-[42px] px-3 py-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
        >
          <LogOut size={16} />
          Leave Room
        </button>

        {canDeleteRoom && (
          <button
            type="button"
            onClick={() => {
              dispatch(toggleMobileSidebar(false));
              setDeleteConfirmOpen(true);
            }}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Trash2 size={16} />
            Delete Room &amp; Clear
          </button>
        )}
      </div>
    </div>
  );

  const activeTitle =
    navItems.find((item) => item.id === ui.activeView)?.label || 'Workspace';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Desktop Permanent Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Animated Slide-Out Left Drawer */}
      <AnimatePresence>
        {ui.mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              onClick={() => dispatch(toggleMobileSidebar(false))}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[85vw] h-full z-10"
            >
              {renderSidebarContent(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-12 lg:h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => dispatch(toggleMobileSidebar(true))}
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 inline-flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 shrink-0"
              aria-label="Open menu and room info"
            >
              <Menu size={20} />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display font-bold text-base text-slate-900 truncate">
                {activeTitle}
              </h1>
              <span className="hidden sm:inline text-xs text-slate-300">·</span>
              <span className="hidden sm:inline text-xs font-mono text-slate-400">
                {room.code}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {currentPlayer && (
              <span className="font-num text-base sm:text-lg font-bold text-emerald-600">
                {formatMoney(currentPlayer.balance ?? 0, currency)}
              </span>
            )}

            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => dispatch(toggleNotificationSidebar())}
              className="relative min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl bg-slate-100/80 hover:bg-slate-200/70 text-slate-700 transition-colors"
              aria-label={`Open notifications (${unreadCount} unread)`}
            >
              <Bell size={19} />
              <AnimatePresence>
                {unreadCount > 0 && (
                  <motion.span
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.5, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                    className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white font-num text-[11px] font-bold inline-flex items-center justify-center"
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          </div>
        </header>

        {/* Animated Action Error Banner */}
        <AnimatePresence>
          {ui.actionBannerError && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="bg-rose-50 border-b border-rose-200 px-4 py-2.5 flex items-center justify-between gap-3 text-sm text-rose-800"
            >
              <span>{ui.actionBannerError}</span>
              <button
                type="button"
                onClick={() => dispatch(setActionBannerError(null))}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg hover:bg-rose-100 shrink-0"
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 px-3 sm:px-6 py-4 sm:py-6 pb-20 lg:pb-8 max-w-5xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation Bar */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/80 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-14">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = ui.activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => dispatch(setActiveView(item.id))}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  active ? MOBILE_ACTIVE_TEXT[item.id] : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <div className="relative">
                  <Icon size={20} strokeWidth={active ? 2.4 : 1.8} />
                  {item.badgeCount ? (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white font-num text-[10px] font-bold inline-flex items-center justify-center">
                      {item.badgeCount}
                    </span>
                  ) : null}
                </div>
                <span className={`text-[11px] leading-tight ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Delete Room & Clear Data Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              onClick={() => !deletingRoom && setDeleteConfirmOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
            >
              <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 inline-flex items-center justify-center shrink-0">
                  <Trash2 size={20} />
                </span>
                <div>
                  <h3 className="font-display font-bold text-lg text-slate-900">
                    Delete Room &amp; Clear Data?
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    This permanently deletes room{' '}
                    <span className="font-mono font-bold text-slate-900">{room.code}</span> and all
                    players, transactions, loans, and agreements from Firebase, and clears your local
                    store.
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingRoom}
                  onClick={() => setDeleteConfirmOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-sm font-semibold text-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  disabled={deletingRoom}
                  onClick={handleDeleteRoom}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {deletingRoom ? 'Deleting...' : 'Delete Room & Clear'}
                </motion.button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
