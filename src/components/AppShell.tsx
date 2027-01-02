import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  Check,
  Copy,
  Dices,
  Gavel,
  HandCoins,
  History,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Share2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { roomService } from '../firebase/roomService';
import { useAuctionCountdown } from '../hooks/useAuctionCountdown';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setActiveView,
  setAuctionModalMinimized,
  setDecisionModalMinimized,
  toggleDesktopSidebar,
  toggleMobileSidebar,
  toggleNotificationSidebar,
} from '../store/slices/uiSlice';
import { isProposedTradeStatus, type PropertyAuction, type SidebarView } from '../types/monopoly';
import { formatMoney } from '../utils/format';
import { MonivoLogoMark, MonivoWordmark } from './MonivoBrand';
import { PlayerAvatar } from './PlayerAvatar';

const AuctionStripCountdown = memo(function AuctionStripCountdown({
  auction,
}: {
  auction: PropertyAuction;
}) {
  const secondsLeft = useAuctionCountdown(auction);
  return <span className="font-num tabular-nums font-bold">{secondsLeft}s</span>;
});

interface AppShellProps {
  children: ReactNode;
}

const NAV_ACCENTS: Record<SidebarView, string> = {
  workspace: 'bg-blue-600',
  board: 'bg-emerald-600',
  dice: 'bg-orange-600',
  bank: 'bg-emerald-600',
  history: 'bg-indigo-600',
  agreements: 'bg-violet-600',
  loans: 'bg-amber-500',
  economy: 'bg-teal-600',
  newspaper: 'bg-stone-800 dark:bg-stone-700',
  rules: 'bg-sky-600',
  settings: 'bg-slate-800 dark:bg-slate-700',
};

const MOBILE_ACTIVE_TEXT: Record<SidebarView, string> = {
  workspace: 'text-blue-600 dark:text-blue-400',
  board: 'text-emerald-600 dark:text-emerald-400',
  dice: 'text-orange-600 dark:text-orange-400',
  bank: 'text-emerald-600 dark:text-emerald-400',
  history: 'text-indigo-600 dark:text-indigo-400',
  agreements: 'text-violet-600 dark:text-violet-400',
  loans: 'text-amber-600 dark:text-amber-400',
  economy: 'text-teal-600 dark:text-teal-400',
  newspaper: 'text-stone-900 dark:text-stone-100',
  rules: 'text-sky-600 dark:text-sky-400',
  settings: 'text-slate-900 dark:text-slate-100',
};

export function AppShell({ children }: AppShellProps) {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const room = useAppSelector((s) => s.room);
  const notifications = useAppSelector((s) => s.notifications);
  const loans = useAppSelector((s) => s.loans.items);
  const agreements = useAppSelector((s) => s.agreements.items);
  const board = useAppSelector((s) => s.board.gameState);
  const ui = useAppSelector((s) => s.ui);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isLgScreen, setIsLgScreen] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [railTooltip, setRailTooltip] = useState<{
    label: string;
    detail?: string;
    top: number;
  } | null>(null);

  // Track lg breakpoint so tablet (md) stays expanded while lg+ can collapse to icon rail
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = (e: MediaQueryListEvent) => {
      setIsLgScreen(e.matches);
      if (!e.matches) setRailTooltip(null);
    };
    setIsLgScreen(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (!ui.desktopSidebarCollapsed) setRailTooltip(null);
  }, [ui.desktopSidebarCollapsed]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey ||
        e.altKey ||
        e.key.toLowerCase() !== 'b'
      ) {
        return;
      }
      if (!window.matchMedia('(min-width: 1024px)').matches) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      dispatch(toggleDesktopSidebar());
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dispatch]);

  const currentPlayer = useMemo(
    () => room.players.find((p) => p.id === room.currentPlayerId) || null,
    [room.players, room.currentPlayerId]
  );
  const isBanker = Boolean(currentPlayer?.isBanker);
  const currency = room.settings?.currencySymbol || '$';
  const unreadCount = useMemo(() => {
    const readSet = new Set(notifications.readIds);
    let count = 0;
    for (const n of notifications.items) {
      if (!readSet.has(n.id)) count += 1;
    }
    return count;
  }, [notifications.items, notifications.readIds]);

  const activeAuction = useAppSelector((s) => s.board.activeAuction);
  const isMyPurchaseDecision = Boolean(
    room.boardEnabled &&
      board?.turnPhase === 'awaiting_purchase_decision' &&
      currentPlayer &&
      board.currentTurnPlayerId === currentPlayer.id
  );

  const pendingLoansCount = useMemo(
    () => loans.reduce((acc, l) => (l.status === 'pending' ? acc + 1 : acc), 0),
    [loans]
  );
  const pendingAgreementsCount = useMemo(
    () => agreements.reduce((acc, a) => (isProposedTradeStatus(a.status) ? acc + 1 : acc), 0),
    [agreements]
  );

  const navItems = useMemo<
    Array<{
      id: SidebarView;
      label: string;
      mobileLabel: string;
      icon: typeof Wallet;
      badgeCount?: number;
    }>
  >(
    () => [
      {
        id: 'workspace',
        label: t('nav.money'),
        mobileLabel: t('nav.money'),
        icon: Wallet,
      },
      ...(room.boardEnabled
        ? [
            {
              id: 'board' as const,
              label: t('nav.board'),
              mobileLabel: t('nav.board'),
              icon: LayoutGrid,
            },
          ]
        : []),
      ...(!room.boardEnabled && room.diceEnabled
        ? [
            {
              id: 'dice' as const,
              label: t('nav.dice'),
              mobileLabel: t('nav.dice'),
              icon: Dices,
            },
          ]
        : []),
      ...(isBanker
        ? [
            {
              id: 'bank' as const,
              label: t('nav.bank'),
              mobileLabel: t('nav.bank'),
              icon: Landmark,
            },
          ]
        : []),
      {
        id: 'history',
        label: t('nav.history'),
        mobileLabel: t('nav.history'),
        icon: History,
      },
      ...(room.agreementsEnabled
        ? [
            {
              id: 'agreements' as const,
              label: t('nav.agreements'),
              mobileLabel: t('nav.agreements'),
              icon: ArrowLeftRight,
              badgeCount: pendingAgreementsCount || undefined,
            },
          ]
        : []),
      ...(room.loansEnabled
        ? [
            {
              id: 'loans' as const,
              label: t('nav.loans'),
              mobileLabel: t('nav.loans'),
              icon: HandCoins,
              badgeCount: pendingLoansCount || undefined,
            },
          ]
        : []),
      {
        id: 'economy',
        label: t('nav.economy'),
        mobileLabel: t('nav.economy'),
        icon: TrendingUp,
      },
      {
        id: 'newspaper',
        label: t('nav.newspaper'),
        mobileLabel: t('nav.newspaper'),
        icon: Newspaper,
      },
      {
        id: 'rules',
        label: t('nav.rules'),
        mobileLabel: t('nav.rules'),
        icon: BookOpen,
      },
      {
        id: 'settings',
        label: t('nav.settings'),
        mobileLabel: t('nav.settings'),
        icon: Settings2,
      },
    ],
    [
      t,
      room.boardEnabled,
      room.diceEnabled,
      room.agreementsEnabled,
      room.loansEnabled,
      isBanker,
      pendingAgreementsCount,
      pendingLoansCount,
    ]
  );

  const fallbackOptionalTab = room.agreementsEnabled
    ? 'agreements'
    : room.loansEnabled
      ? 'loans'
      : 'newspaper';

  const mobileBottomItems = useMemo(
    () =>
      room.boardEnabled
        ? isBanker
          ? navItems.filter((item) =>
              ['workspace', 'board', 'bank', 'history', fallbackOptionalTab].includes(item.id)
            )
          : navItems.filter((item) =>
              ['workspace', 'board', 'history', fallbackOptionalTab, 'settings'].includes(item.id)
            )
        : room.diceEnabled
          ? isBanker
            ? navItems.filter((item) =>
                ['workspace', 'dice', 'bank', 'history', fallbackOptionalTab].includes(item.id)
              )
            : navItems.filter((item) =>
                ['workspace', 'dice', 'history', fallbackOptionalTab, 'settings'].includes(item.id)
              )
          : isBanker
            ? navItems.filter((item) => {
                const slots = ['workspace', 'bank', 'history'];
                if (room.agreementsEnabled) slots.push('agreements');
                if (room.loansEnabled) slots.push('loans');
                if (slots.length < 5) slots.push('newspaper');
                if (slots.length < 5) slots.push('settings');
                return slots.includes(item.id);
              })
            : navItems.filter((item) => {
                const slots = ['workspace', 'history'];
                if (room.agreementsEnabled) slots.push('agreements');
                if (room.loansEnabled) slots.push('loans');
                if (slots.length < 4) slots.push('newspaper');
                if (slots.length < 4) slots.push('economy');
                slots.push('settings');
                return slots.includes(item.id);
              }),
    [
      navItems,
      room.boardEnabled,
      room.diceEnabled,
      room.agreementsEnabled,
      room.loansEnabled,
      isBanker,
      fallbackOptionalTab,
    ]
  );

  const copiedCodeTimerRef = useRef<number | null>(null);
  const copiedLinkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedCodeTimerRef.current !== null) {
        window.clearTimeout(copiedCodeTimerRef.current);
      }
      if (copiedLinkTimerRef.current !== null) {
        window.clearTimeout(copiedLinkTimerRef.current);
      }
    };
  }, []);

  const handleCopyCode = useCallback(async () => {
    if (!room.code) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      if (copiedCodeTimerRef.current !== null) {
        window.clearTimeout(copiedCodeTimerRef.current);
      }
      copiedCodeTimerRef.current = window.setTimeout(() => {
        copiedCodeTimerRef.current = null;
        setCopiedCode(false);
      }, 1800);
    } catch {
      // Fallback ignored
    }
  }, [room.code]);

  const handleCopyInviteLink = useCallback(async () => {
    if (!room.code) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      if (copiedLinkTimerRef.current !== null) {
        window.clearTimeout(copiedLinkTimerRef.current);
      }
      copiedLinkTimerRef.current = window.setTimeout(() => {
        copiedLinkTimerRef.current = null;
        setCopiedLink(false);
      }, 1800);
    } catch {
      // Fallback ignored
    }
  }, [room.code]);

  const handleLeaveRoom = useCallback(() => {
    void roomService.leaveRoom();
  }, []);

  const showRailTooltip = useCallback((el: HTMLElement, label: string, detail?: string) => {
    const rect = el.getBoundingClientRect();
    setRailTooltip({ label, detail, top: rect.top + rect.height / 2 });
  }, []);

  const renderSidebarContent = (isMobile = false) => {
    const collapsed = !isMobile && isLgScreen && ui.desktopSidebarCollapsed;

    return (
      <div className="flex flex-col h-full min-h-0 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800">
        {/* Brand Header */}
        <div
          className={`h-13 border-b border-slate-100 dark:border-slate-800 flex items-center shrink-0 ${
            collapsed ? 'px-2 justify-center' : 'px-3.5 justify-between gap-2'
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={() => {
                setRailTooltip(null);
                dispatch(toggleDesktopSidebar(false));
              }}
              onMouseEnter={(e) => showRailTooltip(e.currentTarget, t('nav.expandSidebar'), 'Ctrl+B / ⌘B')}
              onMouseLeave={() => setRailTooltip(null)}
              onFocus={(e) => showRailTooltip(e.currentTarget, t('nav.expandSidebar'), 'Ctrl+B / ⌘B')}
              onBlur={() => setRailTooltip(null)}
              className="group w-10 h-10 rounded-xl inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label={t('nav.expandSidebar')}
              aria-keyshortcuts="Control+B Meta+B"
            >
              <MonivoLogoMark size="sm" />
            </button>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <MonivoLogoMark size="sm" />
              <MonivoWordmark size="sm" layout="stacked" />
            </div>
          )}
          {!isMobile && !collapsed && (
            <button
              type="button"
              onClick={() => dispatch(toggleDesktopSidebar(true))}
              className="hidden lg:inline-flex min-w-[34px] min-h-[34px] items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              title={t('nav.sidebarShortcut')}
              aria-label={t('nav.collapseSidebar')}
              aria-keyshortcuts="Control+B Meta+B"
            >
              <PanelLeftClose size={17} />
            </button>
          )}
          <button
            type="button"
            onClick={() => dispatch(toggleMobileSidebar(false))}
            className="md:hidden min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={t('nav.closeMenu')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Room Code Strip (expanded) or Expand Toggle (collapsed rail) */}
        {collapsed ? (
          <div className="px-2 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setRailTooltip(null);
                dispatch(toggleDesktopSidebar(false));
              }}
              onMouseEnter={(e) =>
                showRailTooltip(e.currentTarget, t('nav.expandSidebar'), `${room.code || ''} · Ctrl+B`)
              }
              onMouseLeave={() => setRailTooltip(null)}
              onFocus={(e) =>
                showRailTooltip(e.currentTarget, t('nav.expandSidebar'), `${room.code || ''} · Ctrl+B`)
              }
              onBlur={() => setRailTooltip(null)}
              className="w-11 h-9 rounded-xl inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label={t('nav.expandSidebar')}
              aria-keyshortcuts="Control+B Meta+B"
            >
              <PanelLeftOpen size={18} />
            </button>
          </div>
        ) : (
          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 truncate">
                {room.settings?.name || t('nav.tableDefault')}
              </span>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                {room.connectionStatus === 'connected' ? t('nav.live') : t('nav.syncing')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 mt-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono text-base lg:text-lg font-bold tracking-widest text-slate-900 dark:text-slate-100 tabular-nums">
                  {room.code}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                    room.boardEnabled
                      ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {room.boardEnabled ? t('nav.modeOnline') : t('nav.modePhysical')}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={handleCopyCode}
                  className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                  title={t('nav.copyRoomCode')}
                  aria-label={t('nav.copyRoomCode')}
                >
                  {copiedCode ? (
                    <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy size={14} />
                  )}
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                  title={t('nav.invite')}
                  aria-label={t('nav.invite')}
                >
                  {copiedLink ? (
                    <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Share2 size={14} />
                  )}
                </motion.button>
              </div>
            </div>
          </div>
        )}

        {/* Full-Height Scrollable Sidebar Menu Items */}
        <nav
          onScroll={() => {
            if (collapsed) setRailTooltip(null);
          }}
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain py-2.5 flex flex-col gap-1 ${
            collapsed ? 'px-2 items-center' : 'px-2.5'
          }`}
          aria-label="Main navigation"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = ui.activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRailTooltip(null);
                  dispatch(setActiveView(item.id));
                }}
                onMouseEnter={
                  collapsed
                    ? (e) =>
                        showRailTooltip(
                          e.currentTarget,
                          item.label,
                          item.badgeCount ? t('nav.pendingCount', { count: item.badgeCount }) : undefined
                        )
                    : undefined
                }
                onMouseLeave={collapsed ? () => setRailTooltip(null) : undefined}
                onFocus={
                  collapsed
                    ? (e) =>
                        showRailTooltip(
                          e.currentTarget,
                          item.label,
                          item.badgeCount ? t('nav.pendingCount', { count: item.badgeCount }) : undefined
                        )
                    : undefined
                }
                onBlur={collapsed ? () => setRailTooltip(null) : undefined}
                aria-label={
                  collapsed
                    ? item.badgeCount
                      ? `${item.label} (${t('nav.pendingCount', { count: item.badgeCount })})`
                      : item.label
                    : undefined
                }
                aria-current={active ? 'page' : undefined}
                className={`relative shrink-0 rounded-xl flex items-center text-[13px] lg:text-sm font-semibold transition-colors whitespace-nowrap z-10 cursor-pointer ${
                  collapsed
                    ? 'w-11 h-11 justify-center'
                    : 'w-full min-h-[42px] px-3 py-2 justify-between gap-2.5'
                } ${
                  active
                    ? 'text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={isMobile ? 'mobile-sidebar-pill' : 'desktop-sidebar-pill'}
                    transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                    className={`absolute inset-0 rounded-xl -z-10 ${NAV_ACCENTS[item.id]}`}
                  />
                )}
                {collapsed ? (
                  <>
                    <Icon size={19} className="shrink-0" />
                    {item.badgeCount ? (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-amber-500 text-white font-num text-[10px] font-bold inline-flex items-center justify-center ring-2 ring-white dark:ring-slate-900">
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon size={17} className="shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badgeCount ? (
                      <span
                        className={`font-num text-xs font-bold ${
                          active ? 'text-white/90' : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.badgeCount}
                      </span>
                    ) : null}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        {/* Current Seat & Leave Room Actions */}
        <div
          className={`py-2 pb-3 pb-safe-nav border-t border-slate-100 dark:border-slate-800 shrink-0 ${
            collapsed ? 'px-2 flex flex-col items-center gap-1.5' : 'px-2.5 space-y-1'
          }`}
        >
          {currentPlayer &&
            (collapsed ? (
              <div
                onMouseEnter={(e) =>
                  showRailTooltip(
                    e.currentTarget,
                    currentPlayer.name,
                    `${currentPlayer.isBanker ? t('common.banker') : t('common.player')} · ${formatMoney(
                      currentPlayer.balance ?? 0,
                      currency
                    )}`
                  )
                }
                onMouseLeave={() => setRailTooltip(null)}
                className="p-1 rounded-xl flex items-center justify-center"
                aria-label={`${currentPlayer.name}, ${currentPlayer.isBanker ? t('common.banker') : t('common.player')}, ${formatMoney(
                  currentPlayer.balance ?? 0,
                  currency
                )}`}
              >
                <PlayerAvatar
                  name={currentPlayer.name}
                  color={currentPlayer.color}
                  photoUrl={currentPlayer.photoUrl}
                  size="sm"
                  isBanker={currentPlayer.isBanker}
                />
              </div>
            ) : (
              <div className="px-2 py-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <PlayerAvatar
                    name={currentPlayer.name}
                    color={currentPlayer.color}
                    photoUrl={currentPlayer.photoUrl}
                    size="sm"
                    isBanker={currentPlayer.isBanker}
                  />
                  <div className="min-w-0 leading-tight">
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                      {currentPlayer.isBanker ? t('common.banker') : t('common.player')}
                    </p>
                    <p className="text-xs lg:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {currentPlayer.name}
                    </p>
                  </div>
                </div>
                <span className="font-num text-xs lg:text-sm font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                  {formatMoney(currentPlayer.balance ?? 0, currency)}
                </span>
              </div>
            ))}
          <button
            type="button"
            onClick={() => {
              setRailTooltip(null);
              handleLeaveRoom();
            }}
            onMouseEnter={
              collapsed ? (e) => showRailTooltip(e.currentTarget, t('nav.leaveTable')) : undefined
            }
            onMouseLeave={collapsed ? () => setRailTooltip(null) : undefined}
            onFocus={
              collapsed ? (e) => showRailTooltip(e.currentTarget, t('nav.leaveTable')) : undefined
            }
            onBlur={collapsed ? () => setRailTooltip(null) : undefined}
            aria-label={t('nav.leaveTable')}
            className={`rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 text-xs lg:text-sm font-medium inline-flex items-center justify-center transition-colors cursor-pointer ${
              collapsed ? 'w-11 h-10' : 'w-full min-h-[38px] px-3 py-1.5 gap-2'
            }`}
          >
            <LogOut size={collapsed ? 17 : 15} />
            {!collapsed && t('nav.leaveTable')}
          </button>
        </div>
      </div>
    );
  };

  const activeTitle =
    navItems.find((item) => item.id === ui.activeView)?.label || t('nav.workspace');

  return (
    <div className="min-h-dvh bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex overflow-x-clip">
      {/* Tablet & Desktop Full-Height Fixed Sidebar (collapses to icon rail on lg+) */}
      <aside
        className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 md:left-0 md:w-56 md:z-30 h-dvh max-h-dvh overflow-hidden transition-[width] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          ui.desktopSidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Floating tooltip for collapsed desktop icon rail (avoids overflow clipping) */}
      <AnimatePresence>
        {isLgScreen && ui.desktopSidebarCollapsed && railTooltip && (
          <motion.div
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -4 }}
            transition={{ duration: 0.12 }}
            style={{ top: railTooltip.top }}
            className="hidden lg:flex fixed left-[80px] -translate-y-1/2 z-50 pointer-events-none flex-col rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-2.5 py-1.5 shadow-lg border border-slate-700/60 dark:border-slate-300/60 whitespace-nowrap"
          >
            <span className="text-xs font-semibold leading-tight">{railTooltip.label}</span>
            {railTooltip.detail && (
              <span className="text-[10px] font-medium text-slate-300 dark:text-slate-600 leading-tight mt-0.5">
                {railTooltip.detail}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Animated Slide-Out Left Drawer */}
      <AnimatePresence>
        {ui.mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => dispatch(toggleMobileSidebar(false))}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[85vw] h-dvh max-h-dvh flex flex-col z-10"
            >
              {renderSidebarContent(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div
        className={`flex-1 min-w-0 flex flex-col min-h-dvh md:pl-56 transition-[padding-left] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          ui.desktopSidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-12 md:h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => dispatch(toggleMobileSidebar(true))}
              className="md:hidden min-w-[44px] min-h-[44px] -ml-1.5 inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label={t('nav.openMenu')}
            >
              <Menu size={20} />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                {activeTitle}
              </h1>
              <span className="hidden sm:inline text-xs text-slate-300 dark:text-slate-700">·</span>
              <span className="hidden sm:inline text-xs font-mono text-slate-400 dark:text-slate-500">
                {room.code}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {currentPlayer && (
              <span className="inline-flex items-center font-num tabular-nums text-xs sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                {formatMoney(currentPlayer.balance ?? 0, currency)}
              </span>
            )}

            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => dispatch(toggleNotificationSidebar())}
              className="relative min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] inline-flex items-center justify-center rounded-xl bg-slate-100/80 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
              aria-label={`${t('nav.notifications')} (${t('notifications.unreadCount', { count: unreadCount })})`}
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

        {/* Global Live Auction / Pending Purchase Resume Strip */}
        <AnimatePresence>
          {(activeAuction && ui.auctionModalMinimized) ||
          (isMyPurchaseDecision && ui.decisionModalMinimized) ? (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className={`border-b px-3 sm:px-5 lg:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm ${
                activeAuction
                  ? 'bg-emerald-50/95 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900/70 text-emerald-950 dark:text-emerald-100'
                  : 'bg-amber-50/95 dark:bg-amber-950/60 border-amber-200 dark:border-amber-900/70 text-amber-950 dark:text-amber-100'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                    activeAuction
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  <Gavel size={15} />
                </span>
                <div className="min-w-0">
                  {activeAuction ? (
                    <p className="font-semibold truncate">
                      <span>{activeAuction.propertyName}</span>
                      <span className="mx-1.5 opacity-50">·</span>
                      <span className="font-num tabular-nums font-bold">
                        {activeAuction.currentBid > 0
                          ? t('nav.auctionBid', { amount: formatMoney(activeAuction.currentBid, currency) })
                          : t('nav.auctionOpens', { amount: formatMoney(activeAuction.startingBid, currency) })}
                      </span>
                      <span className="mx-1.5 opacity-50">·</span>
                      <AuctionStripCountdown auction={activeAuction} />
                    </p>
                  ) : (
                    <p className="font-semibold truncate">
                      {t('nav.buyOrAuction', { tile: board?.lastRoll?.landedSpaceName || t('board.title') })}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  dispatch(
                    activeAuction
                      ? setAuctionModalMinimized(false)
                      : setDecisionModalMinimized(false)
                  )
                }
                className={`min-h-[40px] px-3.5 rounded-xl font-display font-bold text-xs whitespace-nowrap shrink-0 transition-colors ${
                  activeAuction
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                }`}
              >
                {activeAuction ? t('nav.openBidding') : t('nav.returnToDecision')}
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Scrollable Workspace Content */}
        <main
          className={`flex-1 px-3 sm:px-5 lg:px-6 py-4 sm:py-6 pb-24 md:pb-10 w-full mx-auto ${
            ui.activeView === 'board'
              ? 'max-w-[1380px]'
              : ui.activeView === 'newspaper'
                ? 'max-w-6xl'
                : 'max-w-5xl'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (< 768px only) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 pb-safe-nav"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-14">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = ui.activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => dispatch(setActiveView(item.id))}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  active
                    ? MOBILE_ACTIVE_TEXT[item.id]
                    : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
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
                <span className={`text-[10px] sm:text-[11px] leading-tight truncate max-w-full px-0.5 ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
