import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Clock,
  Dices,
  HandCoins,
  Landmark,
  Layers,
  LayoutGrid,
  MapPin,
  RotateCcw,
  Settings2,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  COLOR_GROUP_META,
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
  getGroupColorOverrides,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useDevelopmentLabels } from '../hooks/useDevelopmentLabels';
import { useTranslation } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setActiveView,
  setDiceDesign,
  setTheme,
  toggleSoundEnabled,
  type DiceDesign,
  type ThemeMode,
} from '../store/slices/uiSlice';
import type { Player, PropertyColorGroup } from '../types/monopoly';
import {
  DEFAULT_BOARD_ACCENT_COLOR,
  DEFAULT_BOARD_EDITION,
  DEFAULT_BOARD_NAME,
  DEFAULT_BOARD_SURFACE_COLOR,
  DEFAULT_CHANCE_DECK_NAME,
  DEFAULT_CHEST_DECK_NAME,
  DEFAULT_NEWSPAPER_NAME,
  DEFAULT_THEME_NAME,
  buildTemplateBoardSetupJson,
  downloadJsonFile,
  exportBoardSetupJson,
  slugifyThemeName,
  validateBoardSetupJson,
  type BoardSetupJson,
  type BoardSetupSummary,
} from '../utils/boardSetupSchema';
import { formatMoney, getJailBailFine, getMortgageDefaultRounds } from '../utils/format';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { playSoundToggleConfirm } from '../utils/soundEffects';
import { ModernSelect } from './ModernSelect';
import { PropertyActionConfirmModal } from './PropertyActionConfirmModal';
import { BoardBrandingCard } from './settings/BoardBrandingCard';
import {
  BoardSpacesConfigCard,
  type ConfiguredSpaceEntry,
} from './settings/BoardSpacesConfigCard';
import { BoardThemeImportCard } from './settings/BoardThemeImportCard';
import { DeviceSettingsCard } from './settings/DeviceSettingsCard';
import { DraggableTurnOrderList } from './settings/DraggableTurnOrderList';

const LazyCardDeckManagerModal = lazyWithRetry(() =>
  import('./BoardCardModal').then((m) => ({ default: m.CardDeckManagerModal }))
);
const LazyDeedCardModal = lazyWithRetry(() =>
  import('./DeedCardModal').then((m) => ({ default: m.DeedCardModal }))
);

type SettingsSectionTab = 'modes' | 'table' | 'board' | 'device';

export function SettingsView() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const customCards = useAppSelector((s) => s.board.customCards);
  const soundEnabled = useAppSelector((s) => s.ui.soundEnabled);
  const theme = useAppSelector((s) => s.ui.theme);
  const diceDesign = useAppSelector((s) => s.ui.diceDesign);

  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);
  const devLabels = useDevelopmentLabels(room.settings);

  const [activeSection, setActiveSection] = useState<SettingsSectionTab>('modes');

  const [tableName, setTableName] = useState(room.settings?.name || '');
  const [currencySymbol, setCurrencySymbol] = useState(room.settings?.currencySymbol || 'LKR');
  const [passGoAmount, setPassGoAmount] = useState(String(room.settings?.passGoAmount ?? 2000));
  const [startingCash, setStartingCash] = useState(String(room.settings?.startingCash ?? 15000));
  const [jailBailFine, setJailBailFine] = useState(String(getJailBailFine(room.settings)));
  const [mortgageDefaultRounds, setMortgageDefaultRounds] = useState(
    String(getMortgageDefaultRounds(room.settings))
  );
  const [unlimitedBank, setUnlimitedBank] = useState(room.settings?.unlimitedBank ?? true);
  const [bankBalance, setBankBalance] = useState(String(room.bankBalance ?? 205800));

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [togglingBoard, setTogglingBoard] = useState(false);
  const [togglingDice, setTogglingDice] = useState(false);
  const [togglingAgreements, setTogglingAgreements] = useState(false);
  const [togglingLoans, setTogglingLoans] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [draftOrderMode, setDraftOrderMode] = useState<'free' | 'custom'>(
    room.diceOrderEnabled && room.diceTurnOrder.length > 0 ? 'custom' : 'free'
  );
  const [draftOrderIds, setDraftOrderIds] = useState<string[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderSavedNotice, setOrderSavedNotice] = useState<string | null>(null);

  const [spaceSearch, setSpaceSearch] = useState('');
  const [spaceFilter, setSpaceFilter] = useState<'all' | 'deeds' | 'special' | PropertyColorGroup>(
    'all'
  );
  const [editingSpaceIndex, setEditingSpaceIndex] = useState<number | null>(null);
  const [deedModalMounted, setDeedModalMounted] = useState(false);
  const [cardManagerOpen, setCardManagerOpen] = useState(false);
  const [cardManagerMounted, setCardManagerMounted] = useState(false);

  useEffect(() => {
    if (editingSpaceIndex !== null) setDeedModalMounted(true);
  }, [editingSpaceIndex]);

  useEffect(() => {
    if (cardManagerOpen) setCardManagerMounted(true);
  }, [cardManagerOpen]);

  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    data: BoardSetupJson;
    summary: BoardSetupSummary;
    filename: string;
  } | null>(null);
  const [importErrors, setImportErrors] = useState<{
    filename: string;
    errors: string[];
  } | null>(null);
  const [importingBoard, setImportingBoard] = useState(false);
  const [confirmResetBoardOpen, setConfirmResetBoardOpen] = useState(false);
  const [resettingBoard, setResettingBoard] = useState(false);

  const [draftBoardName, setDraftBoardName] = useState(DEFAULT_BOARD_NAME);
  const [draftEdition, setDraftEdition] = useState(DEFAULT_BOARD_EDITION);
  const [draftNewspaperName, setDraftNewspaperName] = useState(DEFAULT_NEWSPAPER_NAME);
  const [draftChanceDeckName, setDraftChanceDeckName] = useState(DEFAULT_CHANCE_DECK_NAME);
  const [draftCommunityChestDeckName, setDraftCommunityChestDeckName] = useState(
    DEFAULT_CHEST_DECK_NAME
  );
  const [draftAccentColor, setDraftAccentColor] = useState(DEFAULT_BOARD_ACCENT_COLOR);
  const [draftSurfaceColor, setDraftSurfaceColor] = useState(DEFAULT_BOARD_SURFACE_COLOR);
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingSavedNotice, setBrandingSavedNotice] = useState(false);
  const savedNoticeTimerRef = useRef<number | null>(null);
  const orderNoticeTimerRef = useRef<number | null>(null);
  const brandingNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
      if (orderNoticeTimerRef.current !== null) {
        window.clearTimeout(orderNoticeTimerRef.current);
      }
      if (brandingNoticeTimerRef.current !== null) {
        window.clearTimeout(brandingNoticeTimerRef.current);
      }
    };
  }, []);

  const playerIdsKey = room.players.map((p) => p.id).join(',');
  const savedOrderKey = room.diceTurnOrder.join(',');

  useEffect(() => {
    setDraftOrderMode(
      room.diceOrderEnabled && room.diceTurnOrder.length > 0 ? 'custom' : 'free'
    );
  }, [room.diceOrderEnabled, savedOrderKey]);

  useEffect(() => {
    const memberIds = room.players.map((p) => p.id);
    const ordered: string[] = [];
    for (const id of room.diceTurnOrder) {
      if (memberIds.includes(id) && !ordered.includes(id)) ordered.push(id);
    }
    for (const id of memberIds) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    setDraftOrderIds(ordered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerIdsKey, savedOrderKey]);

  useEffect(() => {
    setTableName(room.settings?.name || '');
    setCurrencySymbol(room.settings?.currencySymbol || 'LKR');
    setPassGoAmount(String(room.settings?.passGoAmount ?? 2000));
    setStartingCash(String(room.settings?.startingCash ?? 15000));
    setJailBailFine(String(getJailBailFine(room.settings)));
    setMortgageDefaultRounds(String(getMortgageDefaultRounds(room.settings)));
    setUnlimitedBank(room.settings?.unlimitedBank ?? true);
    setBankBalance(String(room.bankBalance ?? 205800));
    setDraftBoardName(room.settings?.boardName?.trim() || DEFAULT_BOARD_NAME);
    setDraftEdition(
      room.settings?.edition?.trim() ||
        room.settings?.themeName?.trim() ||
        DEFAULT_BOARD_EDITION
    );
    setDraftNewspaperName(
      room.settings?.newspaperName?.trim() || DEFAULT_NEWSPAPER_NAME
    );
    setDraftChanceDeckName(
      room.settings?.chanceDeckName?.trim() || DEFAULT_CHANCE_DECK_NAME
    );
    setDraftCommunityChestDeckName(
      room.settings?.communityChestDeckName?.trim() || DEFAULT_CHEST_DECK_NAME
    );
    setDraftAccentColor(
      room.settings?.boardAccentColor && /^#[0-9A-Fa-f]{6}$/.test(room.settings.boardAccentColor)
        ? room.settings.boardAccentColor.toUpperCase()
        : DEFAULT_BOARD_ACCENT_COLOR
    );
    setDraftSurfaceColor(
      room.settings?.boardSurfaceColor && /^#[0-9A-Fa-f]{6}$/.test(room.settings.boardSurfaceColor)
        ? room.settings.boardSurfaceColor.toUpperCase()
        : DEFAULT_BOARD_SURFACE_COLOR
    );
  }, [
    room.settings?.name,
    room.settings?.currencySymbol,
    room.settings?.passGoAmount,
    room.settings?.startingCash,
    room.settings?.jailBailFine,
    room.settings?.mortgageDefaultRounds,
    room.settings?.unlimitedBank,
    room.settings?.boardName,
    room.settings?.edition,
    room.settings?.newspaperName,
    room.settings?.chanceDeckName,
    room.settings?.communityChestDeckName,
    room.settings?.themeName,
    room.settings?.boardAccentColor,
    room.settings?.boardSurfaceColor,
    room.bankBalance,
  ]);

  const handleChangeTheme = useCallback(
    (nextTheme: ThemeMode) => dispatch(setTheme(nextTheme)),
    [dispatch]
  );

  const handleChangeDiceDesign = useCallback(
    (nextDesign: DiceDesign) => dispatch(setDiceDesign(nextDesign)),
    [dispatch]
  );

  const handleToggleSound = useCallback(() => {
    const next = !soundEnabled;
    dispatch(toggleSoundEnabled(next));
    if (next) {
      playSoundToggleConfirm();
    }
  }, [dispatch, soundEnabled]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !isBanker) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      const ok = await roomService.updateSettings({
        name: tableName.trim(),
        currencySymbol,
        passGoAmount: Math.max(0, Number(passGoAmount) || 0),
        startingCash: Math.max(0, Number(startingCash) || 0),
        jailBailFine: Math.max(0, Math.min(100000, Math.round(Number(jailBailFine) || 0))),
        mortgageDefaultRounds: Math.max(
          0,
          Math.min(50, Math.round(Number(mortgageDefaultRounds) || 0))
        ),
        unlimitedBank,
        bankBalance: unlimitedBank ? undefined : Math.max(0, Number(bankBalance) || 0),
      });
      if (ok) {
        setSavedNotice(true);
        if (savedNoticeTimerRef.current !== null) {
          window.clearTimeout(savedNoticeTimerRef.current);
        }
        savedNoticeTimerRef.current = window.setTimeout(() => {
          savedNoticeTimerRef.current = null;
          setSavedNotice(false);
        }, 2400);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOrder = useCallback(
    async (resetToFirst = false) => {
      if (savingOrder || !isBanker) return;
      setSavingOrder(true);
      setOrderSavedNotice(null);
      try {
        const ok = await roomService.setDiceTurnOrder(true, draftOrderIds, resetToFirst);
        if (ok) {
          setOrderSavedNotice(
            resetToFirst ? t('settings.orderSavedRestarted') : t('settings.orderSaved')
          );
          if (orderNoticeTimerRef.current !== null) {
            window.clearTimeout(orderNoticeTimerRef.current);
          }
          orderNoticeTimerRef.current = window.setTimeout(() => {
            orderNoticeTimerRef.current = null;
            setOrderSavedNotice(null);
          }, 2600);
        }
      } finally {
        setSavingOrder(false);
      }
    },
    [draftOrderIds, isBanker, savingOrder, t]
  );

  const handleSwitchToFreeRoll = useCallback(async () => {
    setDraftOrderMode('free');
    if (!room.diceOrderEnabled) return;
    setSavingOrder(true);
    setOrderSavedNotice(null);
    try {
      const ok = await roomService.setDiceTurnOrder(false, []);
      if (ok) {
        setOrderSavedNotice(t('settings.freeRollEnabled'));
        if (orderNoticeTimerRef.current !== null) {
          window.clearTimeout(orderNoticeTimerRef.current);
        }
        orderNoticeTimerRef.current = window.setTimeout(() => {
          orderNoticeTimerRef.current = null;
          setOrderSavedNotice(null);
        }, 2600);
      }
    } finally {
      setSavingOrder(false);
    }
  }, [room.diceOrderEnabled, t]);

  const moveDraftItem = useCallback((idx: number, delta: -1 | 1) => {
    setDraftOrderIds((prev) => {
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  }, []);

  const handleDeleteRoom = async () => {
    setDeleting(true);
    try {
      await roomService.deleteRoomAndClearStore();
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const currency = room.settings?.currencySymbol || '$';
  const playerMap = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of room.players) map.set(p.id, p);
    return map;
  }, [room.players]);

  const savedOrderDirty =
    draftOrderMode === 'custom' &&
    (!room.diceOrderEnabled || draftOrderIds.join(',') !== savedOrderKey);

  const activeOrderRollerId =
    room.diceOrderEnabled && room.standaloneDice?.nextTurnPlayerId
      ? room.standaloneDice.nextTurnPlayerId
      : room.diceOrderEnabled && room.diceTurnOrder.length > 0
        ? room.diceTurnOrder[0]
        : null;

  const configuredSpaces: ConfiguredSpaceEntry[] = useMemo(() => {
    return MONOPOLY_GLOBAL_SPACES.map((space) => {
      const override = spaceOverrides[space.index];
      const deed = resolveSpaceDeed(space, override);
      const displayName = deed?.propertyName || override?.name?.trim() || space.name;
      const configStatus = deed?.configStatus || override?.configStatus || space.configStatus;
      return { space, override, deed, displayName, configStatus };
    });
  }, [spaceOverrides]);

  const configuredCount = useMemo(
    () => configuredSpaces.filter((entry) => entry.configStatus === 'configured').length,
    [configuredSpaces]
  );

  const filteredConfigSpaces = useMemo(() => {
    const query = spaceSearch.trim().toLowerCase();
    return configuredSpaces.filter(({ space, deed, displayName }) => {
      if (spaceFilter === 'deeds' && !deed) return false;
      if (spaceFilter === 'special' && Boolean(deed)) return false;
      if (
        spaceFilter !== 'all' &&
        spaceFilter !== 'deeds' &&
        spaceFilter !== 'special' &&
        deed?.colorGroup !== spaceFilter
      ) {
        return false;
      }
      if (!query) return true;
      const groupLabel = deed
        ? `${deed.groupName || ''} ${COLOR_GROUP_META[deed.colorGroup].label}`.toLowerCase()
        : '';
      return (
        displayName.toLowerCase().includes(query) ||
        (space.subtitle || '').toLowerCase().includes(query) ||
        space.type.replace(/_/g, ' ').includes(query) ||
        groupLabel.includes(query) ||
        String(space.index) === query
      );
    });
  }, [configuredSpaces, spaceFilter, spaceSearch]);

  const editingSpace =
    editingSpaceIndex !== null ? MONOPOLY_GLOBAL_SPACES[editingSpaceIndex] : null;
  const editingDeed = editingSpace
    ? resolveSpaceDeed(editingSpace, spaceOverrides[editingSpace.index])
    : null;

  const customChanceCount = customCards.filter((c) => c.deck === 'chance').length;
  const customChestCount = customCards.filter((c) => c.deck === 'community_chest').length;
  const chanceCardCount = customChanceCount > 0 ? customChanceCount : DEFAULT_CHANCE_CARDS.length;
  const chestCardCount = customChestCount > 0 ? customChestCount : DEFAULT_COMMUNITY_CHEST_CARDS.length;

  const activeBoardName = room.settings?.boardName?.trim() || DEFAULT_BOARD_NAME;
  const activeEdition =
    room.settings?.edition?.trim() || room.settings?.themeName?.trim() || DEFAULT_BOARD_EDITION;
  const activeThemeName = room.settings?.themeName?.trim() || activeEdition || DEFAULT_THEME_NAME;
  const activeChanceDeckName =
    room.settings?.chanceDeckName?.trim() || DEFAULT_CHANCE_DECK_NAME;
  const activeChestDeckName =
    room.settings?.communityChestDeckName?.trim() || DEFAULT_CHEST_DECK_NAME;
  const activeCurrencyCode = (room.settings?.currencyCode?.trim() || currency).toUpperCase();
  const groupColorOverrides = useMemo(
    () => getGroupColorOverrides(spaceOverrides),
    [spaceOverrides]
  );

  const handleSaveBranding = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (savingBranding) return;
      const cleanName = draftBoardName.trim().slice(0, 32) || DEFAULT_BOARD_NAME;
      const cleanEdition = draftEdition.trim().slice(0, 36) || DEFAULT_BOARD_EDITION;
      const cleanNewspaper = draftNewspaperName.trim().slice(0, 48) || DEFAULT_NEWSPAPER_NAME;
      const cleanChanceDeck =
        draftChanceDeckName.trim().slice(0, 40) || DEFAULT_CHANCE_DECK_NAME;
      const cleanChestDeck =
        draftCommunityChestDeckName.trim().slice(0, 40) || DEFAULT_CHEST_DECK_NAME;
      const cleanAccent = /^#[0-9A-Fa-f]{6}$/.test(draftAccentColor)
        ? draftAccentColor.toUpperCase()
        : DEFAULT_BOARD_ACCENT_COLOR;
      const cleanSurface = /^#[0-9A-Fa-f]{6}$/.test(draftSurfaceColor)
        ? draftSurfaceColor.toUpperCase()
        : DEFAULT_BOARD_SURFACE_COLOR;

      setSavingBranding(true);
      try {
        const ok = await roomService.updateSettings({
          boardName: cleanName,
          edition: cleanEdition,
          newspaperName: cleanNewspaper,
          chanceDeckName: cleanChanceDeck,
          communityChestDeckName: cleanChestDeck,
          themeName: cleanEdition,
          boardAccentColor: cleanAccent,
          boardSurfaceColor: cleanSurface,
        });
        if (ok) {
          setBrandingSavedNotice(true);
          if (brandingNoticeTimerRef.current !== null) {
            window.clearTimeout(brandingNoticeTimerRef.current);
          }
          brandingNoticeTimerRef.current = window.setTimeout(() => {
            brandingNoticeTimerRef.current = null;
            setBrandingSavedNotice(false);
          }, 2400);
        }
      } finally {
        setSavingBranding(false);
      }
    },
    [
      draftAccentColor,
      draftBoardName,
      draftChanceDeckName,
      draftCommunityChestDeckName,
      draftEdition,
      draftNewspaperName,
      draftSurfaceColor,
      savingBranding,
    ]
  );

  const ownedPropertiesCount = useMemo(
    () =>
      Object.values(spaceOverrides).filter(
        (ov) => ov.ownershipStatus === 'owned' || ov.ownershipStatus === 'mortgaged'
      ).length,
    [spaceOverrides]
  );

  const handleDownloadTemplate = useCallback(() => {
    const template = buildTemplateBoardSetupJson({
      currencySymbol: currency,
      currencyCode: activeCurrencyCode,
    });
    downloadJsonFile('monopoly-board-template.json', template);
  }, [activeCurrencyCode, currency]);

  const handleExportCurrentBoard = useCallback(() => {
    if (!room.settings) return;
    const exported = exportBoardSetupJson({
      settings: room.settings,
      spaceOverrides,
      customCards,
    });
    const slug = slugifyThemeName(exported.meta.themeName);
    downloadJsonFile(`monopoly-board-${slug}.json`, exported);
  }, [customCards, room.settings, spaceOverrides]);

  const handleImportFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (file.size > 2 * 1024 * 1024) {
        setImportErrors({
          filename: file.name,
          errors: [t('settings.errFileTooLarge')],
        });
        return;
      }

      try {
        const text = await file.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          setImportErrors({
            filename: file.name,
            errors: [t('settings.errInvalidJson')],
          });
          return;
        }

        const result = validateBoardSetupJson(parsed);
        if (!result.valid) {
          setImportErrors({
            filename: file.name,
            errors: result.errors,
          });
          return;
        }

        setPendingImport({
          data: result.data,
          summary: result.summary,
          filename: file.name,
        });
      } catch {
        setImportErrors({
          filename: file.name,
          errors: [t('settings.errFileRead')],
        });
      }
    },
    [t]
  );

  const handleConfirmImportBoard = async () => {
    if (!pendingImport || importingBoard) return;
    setImportingBoard(true);
    try {
      const ok = await roomService.importBoardSetup(pendingImport.data);
      if (ok) {
        setPendingImport(null);
      }
    } finally {
      setImportingBoard(false);
    }
  };

  const handleConfirmResetBoard = async () => {
    if (resettingBoard) return;
    setResettingBoard(true);
    try {
      const ok = await roomService.resetBoardToDefault();
      if (ok) {
        setConfirmResetBoardOpen(false);
      }
    } finally {
      setResettingBoard(false);
    }
  };

  const handleOpenResetConfirm = useCallback(() => setConfirmResetBoardOpen(true), []);

  const settingsTabs: Array<{ id: SettingsSectionTab; label: string; icon: typeof Sliders }> = [
    { id: 'modes', label: t('settings.tabModes'), icon: Dices },
    { id: 'table', label: t('settings.tabTable'), icon: Landmark },
    { id: 'board', label: t('settings.tabBoard'), icon: MapPin },
    { id: 'device', label: t('settings.tabDevice'), icon: Sliders },
  ];

  // Non-bankers only have personal device settings + read-only active table rule summaries
  if (!isBanker) {
    const activeMortgageRounds = getMortgageDefaultRounds(room.settings);
    const activeChanceCount =
      customChanceCount > 0 ? customChanceCount : DEFAULT_CHANCE_CARDS.length;
    const activeChestCount =
      customChestCount > 0 ? customChestCount : DEFAULT_COMMUNITY_CHEST_CARDS.length;
    return (
      <div className="max-w-3xl space-y-5">
        <DeviceSettingsCard
          theme={theme}
          soundEnabled={soundEnabled}
          diceDesign={diceDesign}
          onChangeTheme={handleChangeTheme}
          onChangeDiceDesign={handleChangeDiceDesign}
          onToggleSound={handleToggleSound}
        />

        <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                <LayoutGrid size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('lobby.tableMode')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {room.boardEnabled ? t('lobby.modeOnlineDesc') : t('lobby.modePhysicalDesc')}
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 ${
                room.boardEnabled
                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {room.boardEnabled ? t('nav.modeOnline') : t('nav.modePhysical')}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 inline-flex items-center justify-center shrink-0">
                <Clock size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('settings.mortgageRoundsLabel')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeMortgageRounds > 0
                    ? t('settings.mortgageDefaultDescActive', {
                        count: activeMortgageRounds,
                        unit:
                          activeMortgageRounds === 1
                            ? t('settings.turnSingle')
                            : t('settings.turnPlural'),
                      })
                    : t('settings.mortgageDefaultDescOff')}
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-num font-bold shrink-0 ${
                activeMortgageRounds > 0
                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {activeMortgageRounds > 0
                ? `${activeMortgageRounds} ${
                    activeMortgageRounds === 1
                      ? t('settings.roundSingle')
                      : t('settings.roundPlural')
                  }`
                : t('common.off')}
            </span>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 inline-flex items-center justify-center shrink-0">
                <Layers size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('settings.decksTitle')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('settings.decksReadOnlyDesc', {
                    chance: activeChanceCount,
                    chest: activeChestCount,
                  })}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCardManagerOpen(true)}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Layers size={14} />
              {t('settings.viewCardDecks')}
            </button>
          </div>
        </section>

        {cardManagerMounted && (
          <Suspense fallback={null}>
            <LazyCardDeckManagerModal
              open={cardManagerOpen}
              onClose={() => setCardManagerOpen(false)}
              customCards={customCards}
              readOnly
              passGoAmount={room.settings?.passGoAmount ?? 2000}
              chanceDeckName={activeChanceDeckName}
              communityChestDeckName={activeChestDeckName}
              spaceOverrides={spaceOverrides}
            />
          </Suspense>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      {/* Clear Categorized Settings Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-1.5 overflow-x-auto scrollbar-subtle-x">
        <div
          role="tablist"
          aria-label={t('settings.sectionsAria')}
          className="flex items-center gap-1 min-w-max sm:min-w-0 sm:grid sm:grid-cols-4"
        >
          {settingsTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveSection(tab.id)}
                className={`relative min-h-[42px] px-3.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors ${
                  active
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="settings-section-active-bg"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-slate-100 dark:bg-slate-800"
                  />
                )}
                <Icon size={15} className="relative z-10 shrink-0" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {/* TAB 1: MODES & DICE */}
        {activeSection === 'modes' && (
          <motion.div
            key="settings-modes"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="space-y-5"
          >
            <div className="space-y-3">
              <div className="px-1 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {t('settings.playModeHeader')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('settings.playModeDesc')}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 ${
                    room.boardEnabled
                      ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {room.boardEnabled ? t('nav.modeOnline') : t('nav.modePhysical')}
                </span>
              </div>

              <section
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                  room.boardEnabled
                    ? 'border-emerald-300 dark:border-emerald-700/80'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                    <LayoutGrid size={19} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                        {t('settings.monopolyBoardTitle')}
                      </h2>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          room.boardEnabled
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {room.boardEnabled ? t('nav.modeOnline') : t('nav.modePhysical')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {room.boardEnabled
                        ? t('settings.boardDescActive')
                        : room.diceEnabled
                          ? t('settings.boardDescWillDisableDice')
                          : t('settings.boardDescOff')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {room.boardEnabled && (
                    <button
                      type="button"
                      onClick={() => dispatch(setActiveView('board'))}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      {t('settings.openBoard')}
                    </button>
                  )}
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    disabled={togglingBoard}
                    onClick={async () => {
                      setTogglingBoard(true);
                      try {
                        const next = !room.boardEnabled;
                        const ok = await roomService.setBoardEnabled(next);
                        if (ok && next) {
                          dispatch(setActiveView('board'));
                        }
                      } finally {
                        setTogglingBoard(false);
                      }
                    }}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                      room.boardEnabled
                        ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {togglingBoard
                      ? t('settings.updating')
                      : room.boardEnabled
                        ? t('settings.disableBoard')
                        : t('settings.enableBoard')}
                  </motion.button>
                </div>
              </section>

              <section
                className={`bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden transition-colors ${
                  !room.boardEnabled && room.diceEnabled
                    ? 'border-orange-300 dark:border-orange-700/80'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-orange-600 text-white inline-flex items-center justify-center shrink-0">
                      <Dices size={19} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                          {t('settings.sidebarDiceTitle')}
                        </h2>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            !room.boardEnabled && room.diceEnabled
                              ? 'text-orange-600 dark:text-orange-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {!room.boardEnabled && room.diceEnabled ? t('common.active') : t('common.off')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {room.boardEnabled
                          ? t('settings.diceDescBoardOn')
                          : room.diceEnabled
                            ? t('settings.diceDescActive')
                            : t('settings.diceDescOff')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!room.boardEnabled && room.diceEnabled && (
                      <button
                        type="button"
                        onClick={() => dispatch(setActiveView('dice'))}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                      >
                        {t('settings.openDice')}
                      </button>
                    )}
                    <motion.button
                      whileTap={!room.boardEnabled ? { scale: 0.97 } : undefined}
                      type="button"
                      disabled={togglingDice || (room.boardEnabled && !room.diceEnabled)}
                      onClick={async () => {
                        setTogglingDice(true);
                        try {
                          const next = !room.diceEnabled;
                          await roomService.setDiceEnabled(next);
                        } finally {
                          setTogglingDice(false);
                        }
                      }}
                      className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                        room.diceEnabled && !room.boardEnabled
                          ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                          : 'bg-orange-600 hover:bg-orange-700 text-white'
                      }`}
                    >
                      {togglingDice
                        ? t('settings.updating')
                        : room.diceEnabled && !room.boardEnabled
                          ? t('settings.disableDice')
                          : t('settings.enableDice')}
                    </motion.button>
                  </div>
                </div>

                {!room.boardEnabled && room.diceEnabled && (
                  <DraggableTurnOrderList
                    draftOrderMode={draftOrderMode}
                    setDraftOrderMode={setDraftOrderMode}
                    draftOrderIds={draftOrderIds}
                    setDraftOrderIds={setDraftOrderIds}
                    playerMap={playerMap}
                    activeOrderRollerId={activeOrderRollerId}
                    savingOrder={savingOrder}
                    savedOrderDirty={savedOrderDirty}
                    orderSavedNotice={orderSavedNotice}
                    onSwitchToFreeRoll={() => void handleSwitchToFreeRoll()}
                    onMoveItem={moveDraftItem}
                    onSaveOrder={(reset) => void handleSaveOrder(reset)}
                  />
                )}
              </section>
            </div>

            <div className="space-y-3 pt-1">
              <div className="px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {t('settings.optionalFeaturesHeader')}
                </h3>
              </div>

              <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-violet-600 text-white inline-flex items-center justify-center shrink-0">
                    <ArrowLeftRight size={19} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                        {t('settings.tradesDeskTitle')}
                      </h2>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          room.agreementsEnabled
                            ? 'text-violet-600 dark:text-violet-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {room.agreementsEnabled ? t('common.active') : t('common.off')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {room.agreementsEnabled
                        ? t('settings.tradesDescActive')
                        : t('settings.tradesDescOff')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {room.agreementsEnabled && (
                    <button
                      type="button"
                      onClick={() => dispatch(setActiveView('agreements'))}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      {t('settings.openTrades')}
                    </button>
                  )}
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    disabled={togglingAgreements}
                    onClick={async () => {
                      setTogglingAgreements(true);
                      try {
                        const next = !room.agreementsEnabled;
                        const ok = await roomService.setAgreementsEnabled(next);
                        if (ok && next) {
                          dispatch(setActiveView('agreements'));
                        }
                      } finally {
                        setTogglingAgreements(false);
                      }
                    }}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                      room.agreementsEnabled
                        ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                        : 'bg-violet-600 hover:bg-violet-700 text-white'
                    }`}
                  >
                    {togglingAgreements
                      ? t('settings.updating')
                      : room.agreementsEnabled
                        ? t('settings.disableTrades')
                        : t('settings.enableTrades')}
                  </motion.button>
                </div>
              </section>

              <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
                    <HandCoins size={19} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                        {t('settings.loansDeskTitle')}
                      </h2>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          room.loansEnabled
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {room.loansEnabled ? t('common.active') : t('common.off')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {room.loansEnabled
                        ? t('settings.loansDescActive')
                        : t('settings.loansDescOff')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {room.loansEnabled && (
                    <button
                      type="button"
                      onClick={() => dispatch(setActiveView('loans'))}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      {t('settings.openLoans')}
                    </button>
                  )}
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    disabled={togglingLoans}
                    onClick={async () => {
                      setTogglingLoans(true);
                      try {
                        const next = !room.loansEnabled;
                        const ok = await roomService.setLoansEnabled(next);
                        if (ok && next) {
                          dispatch(setActiveView('loans'));
                        }
                      } finally {
                        setTogglingLoans(false);
                      }
                    }}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                      room.loansEnabled
                        ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                        : 'bg-amber-500 hover:bg-amber-600 text-white'
                    }`}
                  >
                    {togglingLoans
                      ? t('settings.updating')
                      : room.loansEnabled
                        ? t('settings.disableLoans')
                        : t('settings.enableLoans')}
                  </motion.button>
                </div>
              </section>
            </div>
          </motion.div>
        )}

        {/* TAB 2: TABLE RULES & DANGER ZONE */}
        {activeSection === 'table' && (
          <motion.div
            key="settings-table"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="space-y-5"
          >
            <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-3 mb-5">
                <span className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 text-white inline-flex items-center justify-center shrink-0">
                  <Settings2 size={19} />
                </span>
                <div>
                  <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                    {t('settings.tableBankingRules')}
                  </h2>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    {t('settings.tableBankingRulesDesc')}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="settings-table-name"
                  >
                    {t('settings.tableNameLabel')}
                  </label>
                  <input
                    id="settings-table-name"
                    type="text"
                    value={tableName}
                    onChange={(e) => setTableName(e.target.value)}
                    maxLength={40}
                    required
                    className="w-full min-h-[46px] px-3.5 py-2 text-base bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                      htmlFor="settings-currency"
                    >
                      {t('settings.currencyLabel')}
                    </label>
                    <ModernSelect
                      id="settings-currency"
                      accent="emerald"
                      sheetTitle={t('settings.selectCurrency')}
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
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                      htmlFor="settings-pass-go"
                    >
                      {t('settings.passGoShort')}
                    </label>
                    <input
                      id="settings-pass-go"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={passGoAmount}
                      onChange={(e) => setPassGoAmount(e.target.value)}
                      className="w-full min-h-[46px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                      htmlFor="settings-start-cash"
                    >
                      {t('settings.startCashShort')}
                    </label>
                    <input
                      id="settings-start-cash"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={startingCash}
                      onChange={(e) => setStartingCash(e.target.value)}
                      className="w-full min-h-[46px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                      htmlFor="settings-jail-fine"
                    >
                      {t('settings.jailBailFine')}
                    </label>
                    <input
                      id="settings-jail-fine"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={100000}
                      value={jailBailFine}
                      onChange={(e) => setJailBailFine(e.target.value)}
                      className="w-full min-h-[46px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 inline-flex items-center justify-center shrink-0 mt-0.5">
                        <Clock size={17} />
                      </span>
                      <div className="min-w-0">
                        <label
                          className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
                          htmlFor="settings-mortgage-default-rounds"
                        >
                          {t('settings.mortgageRoundsLabel')}
                        </label>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                          {t('settings.mortgageDefaultRoundsDesc')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:w-36 shrink-0">
                      <input
                        id="settings-mortgage-default-rounds"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={50}
                        value={mortgageDefaultRounds}
                        onChange={(e) => setMortgageDefaultRounds(e.target.value)}
                        className="w-full min-h-[46px] px-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {t('settings.unlimitedBankReserve')}
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        {t('settings.unlimitedBankReserveDesc')}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={unlimitedBank}
                      onChange={(e) => setUnlimitedBank(e.target.checked)}
                      className="w-5 h-5 accent-emerald-600 rounded shrink-0"
                    />
                  </label>

                  {!unlimitedBank && (
                    <div>
                      <label
                        className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                        htmlFor="settings-bank-reserve"
                      >
                        {t('settings.bankReserveCurrency', { currency: currencySymbol })}
                      </label>
                      <div className="relative">
                        <Landmark
                          size={16}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                        />
                        <input
                          id="settings-bank-reserve"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={bankBalance}
                          onChange={(e) => setBankBalance(e.target.value)}
                          className="w-full min-h-[46px] pl-10 pr-3.5 py-2 text-base font-num font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <AnimatePresence>
                    {savedNotice ? (
                      <motion.span
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                      >
                        <Check size={15} />
                        {t('settings.settingsUpdated')}
                      </motion.span>
                    ) : (
                      <span />
                    )}
                  </AnimatePresence>

                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={saving}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    {saving ? t('common.saving') : t('settings.saveSettings')}
                  </motion.button>
                </div>
              </form>
            </section>

            {/* Danger Zone */}
            <div className="space-y-2.5 pt-2">
              <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-rose-500 dark:text-rose-400">
                {t('settings.dangerZone')}
              </h3>
              <section className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <h4 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                    {t('settings.deleteRoomTitle')}
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {t('settings.deleteRoomDesc', { code: room.code || '' })}
                  </p>
                </div>

                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 size={16} />
                  {t('settings.deleteRoomClear')}
                </motion.button>
              </section>
            </div>
          </motion.div>
        )}

        {/* TAB 3: BOARD SETUP */}
        {activeSection === 'board' && (
          <motion.div
            key="settings-board"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="space-y-5"
          >
            <BoardBrandingCard
              draftBoardName={draftBoardName}
              setDraftBoardName={setDraftBoardName}
              draftEdition={draftEdition}
              setDraftEdition={setDraftEdition}
              draftNewspaperName={draftNewspaperName}
              setDraftNewspaperName={setDraftNewspaperName}
              draftChanceDeckName={draftChanceDeckName}
              setDraftChanceDeckName={setDraftChanceDeckName}
              draftCommunityChestDeckName={draftCommunityChestDeckName}
              setDraftCommunityChestDeckName={setDraftCommunityChestDeckName}
              draftAccentColor={draftAccentColor}
              setDraftAccentColor={setDraftAccentColor}
              draftSurfaceColor={draftSurfaceColor}
              setDraftSurfaceColor={setDraftSurfaceColor}
              savingBranding={savingBranding}
              brandingSavedNotice={brandingSavedNotice}
              onSaveBranding={(e) => void handleSaveBranding(e)}
            />

            <BoardThemeImportCard
              activeBoardName={activeBoardName}
              activeThemeName={activeThemeName}
              currency={currency}
              activeCurrencyCode={activeCurrencyCode}
              activeChanceDeckName={activeChanceDeckName}
              activeChestDeckName={activeChestDeckName}
              chanceCardCount={chanceCardCount}
              chestCardCount={chestCardCount}
              devLabels={devLabels}
              importFileInputRef={importFileInputRef}
              onImportFileChange={(e) => void handleImportFileChange(e)}
              onDownloadTemplate={handleDownloadTemplate}
              onExportCurrentBoard={handleExportCurrentBoard}
              onOpenResetConfirm={handleOpenResetConfirm}
            />

            <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-amber-600 text-white inline-flex items-center justify-center shrink-0">
                  <Layers size={19} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                    {t('settings.decksTitle')}
                  </h2>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                    {t('settings.decksManageDesc', { chance: chanceCardCount, chest: chestCardCount })}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCardManagerOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Layers size={15} className="text-amber-400" />
                {t('settings.manageCardDecks')}
              </button>
            </section>

            <BoardSpacesConfigCard
              configuredCount={configuredCount}
              spaceSearch={spaceSearch}
              setSpaceSearch={setSpaceSearch}
              spaceFilter={spaceFilter}
              setSpaceFilter={setSpaceFilter}
              groupColorOverrides={groupColorOverrides}
              filteredConfigSpaces={filteredConfigSpaces}
              currency={currency}
              onSelectSpace={setEditingSpaceIndex}
            />
          </motion.div>
        )}

        {/* TAB 4: MY DEVICE */}
        {activeSection === 'device' && (
          <motion.div
            key="settings-device"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
          >
            <DeviceSettingsCard
              theme={theme}
              soundEnabled={soundEnabled}
              diceDesign={diceDesign}
              onChangeTheme={handleChangeTheme}
              onChangeDiceDesign={handleChangeDiceDesign}
              onToggleSound={handleToggleSound}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Room Confirmation Modal */}
      <AnimatePresence>
        {confirmDeleteOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
              onClick={() => !deleting && setConfirmDeleteOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 space-y-4"
            >
              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center shrink-0">
                  <Trash2 size={18} />
                </span>
                <div>
                  <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                    {t('settings.deleteRoomConfirmTitle', { code: room.code || '' })}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {t('settings.deleteRoomConfirmDesc')}
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteRoom}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                >
                  <Trash2 size={15} />
                  {deleting ? t('settings.deleting') : t('settings.confirmDelete')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Banker Property Edit Modal */}
      {deedModalMounted && (
        <Suspense fallback={null}>
          <LazyDeedCardModal
            open={editingSpace !== null}
            onClose={() => setEditingSpaceIndex(null)}
            space={editingSpace}
            deed={editingDeed}
            override={editingSpace ? spaceOverrides[editingSpace.index] : undefined}
            players={room.players}
            isBanker
            allowEdit
            currencySymbol={currency}
          />
        </Suspense>
      )}

      {/* Banker Chance & Community Chest Deck Manager */}
      {cardManagerMounted && (
        <Suspense fallback={null}>
          <LazyCardDeckManagerModal
            open={cardManagerOpen}
            onClose={() => setCardManagerOpen(false)}
            customCards={customCards}
            passGoAmount={room.settings?.passGoAmount ?? 2000}
            chanceDeckName={activeChanceDeckName}
            communityChestDeckName={activeChestDeckName}
            spaceOverrides={spaceOverrides}
          />
        </Suspense>
      )}

      {/* Import Board Setup Confirmation Modal */}
      <PropertyActionConfirmModal
        open={pendingImport !== null}
        onClose={() => {
          if (!importingBoard) setPendingImport(null);
        }}
        onConfirm={() => void handleConfirmImportBoard()}
        title={t('settings.importModalTitle')}
        propertyName={pendingImport?.filename}
        icon={ownedPropertiesCount > 0 ? <AlertTriangle size={18} /> : <Upload size={18} />}
        tone={ownedPropertiesCount > 0 ? 'amber' : 'emerald'}
        confirmLabel={t('settings.applyTheme')}
        busyLabel={t('settings.applying')}
        busy={importingBoard}
        description={t('settings.importModalDesc')}
      >
        {pendingImport && (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('settings.boardNameLabel')}
                </p>
                <p className="font-display font-bold text-slate-900 dark:text-slate-100 truncate">
                  {pendingImport.summary.boardName}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('settings.editionThemeLabel')}
                </p>
                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate inline-flex items-center gap-1.5 max-w-full">
                  {pendingImport.summary.accentColor && (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: pendingImport.summary.accentColor }}
                    />
                  )}
                  <span className="truncate">{pendingImport.summary.edition}</span>
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('settings.newspaperNameLabel')}
                </p>
                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {pendingImport.summary.newspaperName}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('settings.currencyLabel')}
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.currencySymbol} ({pendingImport.summary.currencyCode})
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('settings.tilesLabel')}
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {t('settings.tilesWithDeeds', {
                    tiles: pendingImport.summary.tileCount,
                    deeds: pendingImport.summary.propertyCount,
                  })}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t('settings.passGoSalaryLabel')}
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {formatMoney(
                    pendingImport.summary.goSalary,
                    pendingImport.summary.currencySymbol
                  )}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                  {pendingImport.summary.chanceDeckName || t('settings.chanceCardsLabel')}
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.chanceCount}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                  {pendingImport.summary.communityChestDeckName || t('settings.chestCardsLabel')}
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.communityChestCount}
                </p>
              </div>
            </div>

            {pendingImport.summary.mortgageDefaultRounds !== undefined && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                {t('settings.ruleOverrideMortgage', {
                  value:
                    pendingImport.summary.mortgageDefaultRounds === 0
                      ? t('settings.disabledZero')
                      : t('settings.roundsValue', {
                          count: pendingImport.summary.mortgageDefaultRounds,
                        }),
                })}
              </p>
            )}

            {ownedPropertiesCount > 0 && (
              <div className="rounded-xl border border-amber-300/80 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 px-3 py-2.5 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <p>
                  {t('settings.gameInProgressWarn', {
                    count: ownedPropertiesCount,
                    unit:
                      ownedPropertiesCount === 1
                        ? t('settings.propertySingle')
                        : t('settings.propertyPlural'),
                  })}
                </p>
              </div>
            )}
          </div>
        )}
      </PropertyActionConfirmModal>

      {/* Import Validation Error Modal */}
      <PropertyActionConfirmModal
        open={importErrors !== null}
        onClose={() => setImportErrors(null)}
        onConfirm={() => setImportErrors(null)}
        title={t('settings.importFailedTitle')}
        propertyName={importErrors?.filename}
        icon={<AlertTriangle size={18} />}
        tone="rose"
        confirmLabel={t('settings.gotIt')}
        cancelLabel={t('common.close')}
        description={t('settings.importFailedDesc')}
      >
        {importErrors && (
          <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1 text-xs text-rose-800 dark:text-rose-200">
            {importErrors.errors.map((err, i) => (
              <li
                key={i}
                className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-900/70 px-3 py-2 leading-snug"
              >
                {err}
              </li>
            ))}
          </ul>
        )}
      </PropertyActionConfirmModal>

      {/* Reset to Default Board Confirmation Modal */}
      <PropertyActionConfirmModal
        open={confirmResetBoardOpen}
        onClose={() => {
          if (!resettingBoard) setConfirmResetBoardOpen(false);
        }}
        onConfirm={() => void handleConfirmResetBoard()}
        title={t('settings.resetBoardTitle')}
        icon={<RotateCcw size={18} />}
        tone="amber"
        confirmLabel={t('settings.resetBoardBtn')}
        busyLabel={t('settings.resetting')}
        busy={resettingBoard}
        description={`${t('settings.resetBoardDesc', { theme: DEFAULT_THEME_NAME })}${
          ownedPropertiesCount > 0
            ? ` ${t('settings.resetBoardPreserveWarn', {
                count: ownedPropertiesCount,
                unit:
                  ownedPropertiesCount === 1
                    ? t('settings.propertySingle')
                    : t('settings.propertyPlural'),
              })}`
            : ''
        }`}
      />
    </div>
  );
}
