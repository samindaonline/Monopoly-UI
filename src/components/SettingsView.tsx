import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Dices,
  Download,
  Edit3,
  FileJson,
  GripVertical,
  HandCoins,
  Landmark,
  Layers,
  LayoutGrid,
  MapPin,
  Moon,
  Palette,
  RotateCcw,
  Search,
  Settings2,
  Sliders,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  COLOR_GROUP_META,
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
  getDeedColorHex,
  getGroupColorOverrides,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setActiveView, setTheme, toggleSoundEnabled } from '../store/slices/uiSlice';
import type { Player, PropertyColorGroup } from '../types/monopoly';
import {
  BOARD_THEME_PRESETS,
  DEFAULT_BOARD_ACCENT_COLOR,
  DEFAULT_BOARD_EDITION,
  DEFAULT_BOARD_NAME,
  DEFAULT_BOARD_SURFACE_COLOR,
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
import { playSoundToggleConfirm } from '../utils/soundEffects';
import { CardDeckManagerModal } from './BoardCardModal';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { ColorSwatchFilter } from './ColorSwatchFilter';
import { DeedCardModal } from './DeedCardModal';
import { ModernSelect } from './ModernSelect';
import { PlayerAvatar } from './PlayerAvatar';
import { PropertyActionConfirmModal } from './PropertyActionConfirmModal';

type SettingsSectionTab = 'modes' | 'table' | 'board' | 'device';

interface DraggableOrderRowProps {
  playerId: string;
  player: Player;
  index: number;
  total: number;
  isCurrentTurn: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

function DraggableOrderRow({
  playerId,
  player,
  index,
  total,
  isCurrentTurn,
  onMoveUp,
  onMoveDown,
}: DraggableOrderRowProps) {
  const dragControls = useDragControls();
  const isFirst = index === 0;
  const isLast = index === total - 1;

  return (
    <Reorder.Item
      value={playerId}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{ scale: 1.02, zIndex: 20 }}
      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
      className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 select-none transition-colors ${
        isCurrentTurn
          ? 'bg-orange-50/80 dark:bg-orange-950/35 border-orange-300 dark:border-orange-700/80'
          : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <button
          type="button"
          onPointerDown={(e) => dragControls.start(e)}
          aria-label={`Drag to reorder ${player.name}`}
          className="touch-none cursor-grab active:cursor-grabbing p-1.5 -ml-1 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <GripVertical size={17} />
        </button>

        <span
          className={`w-6 h-6 rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 tabular-nums ${
            isFirst
              ? 'bg-orange-600 text-white'
              : isLast
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          {index + 1}
        </span>

        <PlayerAvatar
          name={player.name}
          color={player.color}
          photoUrl={player.photoUrl}
          size="sm"
        />

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {player.name}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight">
            {isFirst && total > 1
              ? 'Rolls first'
              : isLast && total > 1
                ? 'Rolls last'
                : total === 1
                  ? 'Only player'
                  : `Position #${index + 1}`}
            {isCurrentTurn ? ' · Up next' : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={isFirst}
          onClick={onMoveUp}
          aria-label={`Move ${player.name} up`}
          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors"
        >
          <ChevronUp size={15} />
        </button>
        <button
          type="button"
          disabled={isLast}
          onClick={onMoveDown}
          aria-label={`Move ${player.name} down`}
          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors"
        >
          <ChevronDown size={15} />
        </button>
      </div>
    </Reorder.Item>
  );
}

export function SettingsView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const customCards = useAppSelector((s) => s.board.customCards);
  const soundEnabled = useAppSelector((s) => s.ui.soundEnabled);
  const theme = useAppSelector((s) => s.ui.theme);

  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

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
  const [togglingLoans, setTogglingLoans] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Draggable Roll Dice Turn Order state (default: no order / Free Roll)
  const [draftOrderMode, setDraftOrderMode] = useState<'free' | 'custom'>(
    room.diceOrderEnabled && room.diceTurnOrder.length > 0 ? 'custom' : 'free'
  );
  const [draftOrderIds, setDraftOrderIds] = useState<string[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderSavedNotice, setOrderSavedNotice] = useState<string | null>(null);

  // Banker-only property & deck configuration state
  const [spaceSearch, setSpaceSearch] = useState('');
  const [spaceFilter, setSpaceFilter] = useState<'all' | 'deeds' | 'special' | PropertyColorGroup>(
    'all'
  );
  const [editingSpaceIndex, setEditingSpaceIndex] = useState<number | null>(null);
  const [cardManagerOpen, setCardManagerOpen] = useState(false);

  // Import / Export Board Setup & Theme state (Banker only)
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

  // Board Branding & Color Theme draft state (Banker only)
  const [draftBoardName, setDraftBoardName] = useState(DEFAULT_BOARD_NAME);
  const [draftEdition, setDraftEdition] = useState(DEFAULT_BOARD_EDITION);
  const [draftNewspaperName, setDraftNewspaperName] = useState(DEFAULT_NEWSPAPER_NAME);
  const [draftAccentColor, setDraftAccentColor] = useState(DEFAULT_BOARD_ACCENT_COLOR);
  const [draftSurfaceColor, setDraftSurfaceColor] = useState(DEFAULT_BOARD_SURFACE_COLOR);
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingSavedNotice, setBrandingSavedNotice] = useState(false);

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
    room.settings?.themeName,
    room.settings?.boardAccentColor,
    room.settings?.boardSurfaceColor,
    room.bankBalance,
  ]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    dispatch(toggleSoundEnabled(next));
    if (next) {
      playSoundToggleConfirm();
    }
  };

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
        setTimeout(() => setSavedNotice(false), 2400);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOrder = async (resetToFirst = false) => {
    if (savingOrder || !isBanker) return;
    setSavingOrder(true);
    setOrderSavedNotice(null);
    try {
      const ok = await roomService.setDiceTurnOrder(true, draftOrderIds, resetToFirst);
      if (ok) {
        setOrderSavedNotice(resetToFirst ? 'Order saved & restarted at #1' : 'Roll order saved');
        setTimeout(() => setOrderSavedNotice(null), 2600);
      }
    } finally {
      setSavingOrder(false);
    }
  };

  const handleSwitchToFreeRoll = async () => {
    setDraftOrderMode('free');
    if (!room.diceOrderEnabled) return;
    setSavingOrder(true);
    setOrderSavedNotice(null);
    try {
      const ok = await roomService.setDiceTurnOrder(false, []);
      if (ok) {
        setOrderSavedNotice('Free Roll enabled (no order)');
        setTimeout(() => setOrderSavedNotice(null), 2600);
      }
    } finally {
      setSavingOrder(false);
    }
  };

  const moveDraftItem = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= draftOrderIds.length) return;
    setDraftOrderIds((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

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

  const configuredSpaces = useMemo(() => {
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
  const activeCurrencyCode = (room.settings?.currencyCode?.trim() || currency).toUpperCase();
  const groupColorOverrides = useMemo(
    () => getGroupColorOverrides(spaceOverrides),
    [spaceOverrides]
  );

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBranding) return;
    const cleanName = draftBoardName.trim().slice(0, 32) || DEFAULT_BOARD_NAME;
    const cleanEdition = draftEdition.trim().slice(0, 36) || DEFAULT_BOARD_EDITION;
    const cleanNewspaper = draftNewspaperName.trim().slice(0, 48) || DEFAULT_NEWSPAPER_NAME;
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
        themeName: cleanEdition,
        boardAccentColor: cleanAccent,
        boardSurfaceColor: cleanSurface,
      });
      if (ok) {
        setBrandingSavedNotice(true);
        window.setTimeout(() => setBrandingSavedNotice(false), 2400);
      }
    } finally {
      setSavingBranding(false);
    }
  };
  const ownedPropertiesCount = useMemo(
    () =>
      Object.values(spaceOverrides).filter(
        (ov) => ov.ownershipStatus === 'owned' || ov.ownershipStatus === 'mortgaged'
      ).length,
    [spaceOverrides]
  );

  const handleDownloadTemplate = () => {
    const template = buildTemplateBoardSetupJson({
      currencySymbol: currency,
      currencyCode: activeCurrencyCode,
    });
    downloadJsonFile('monopoly-board-template.json', template);
  };

  const handleExportCurrentBoard = () => {
    if (!room.settings) return;
    const exported = exportBoardSetupJson({
      settings: room.settings,
      spaceOverrides,
      customCards,
    });
    const slug = slugifyThemeName(exported.meta.themeName);
    downloadJsonFile(`monopoly-board-${slug}.json`, exported);
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setImportErrors({
        filename: file.name,
        errors: ['File is too large. Please upload a valid board setup JSON file under 2 MB.'],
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
          errors: ['Invalid JSON syntax. Please check commas, quotes, and brackets in your file.'],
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
        errors: ['Could not read the selected file. Please try again with a valid .json file.'],
      });
    }
  };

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

  const settingsTabs: Array<{ id: SettingsSectionTab; label: string; icon: typeof Sliders }> = [
    { id: 'modes', label: 'Modes & Dice', icon: Dices },
    { id: 'table', label: 'Table Rules', icon: Landmark },
    { id: 'board', label: 'Board Setup', icon: MapPin },
    { id: 'device', label: 'My Device', icon: Sliders },
  ];

  const renderDeviceSettingsCard = () => (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-blue-600 text-white inline-flex items-center justify-center shrink-0">
          <Sliders size={19} />
        </span>
        <div>
          <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
            My Device Preferences
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Personal theme and sound settings saved only on this device.
          </p>
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <div className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance</p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Switch between light and dark interface themes.
            </p>
          </div>

          <div
            role="group"
            aria-label="Theme mode"
            className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0 w-full sm:w-52"
          >
            <button
              type="button"
              onClick={() => dispatch(setTheme('light'))}
              aria-pressed={theme === 'light'}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sun size={15} />
              <span>Light</span>
            </button>

            <button
              type="button"
              onClick={() => dispatch(setTheme('dark'))}
              aria-pressed={theme === 'dark'}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                theme === 'dark'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Moon size={15} />
              <span>Dark</span>
            </button>
          </div>
        </div>

        <div className="pt-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition-colors ${
                soundEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Sound Effects &amp; Tones
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Play chimes for dice rolls, cash received, QR scans, and alerts.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            onClick={handleToggleSound}
            className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              soundEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 500, damping: 32 }}
              className={`block h-6 w-6 rounded-full bg-white shadow-xs ${
                soundEnabled ? 'ml-6' : 'ml-0'
              }`}
            />
          </button>
        </div>
      </div>
    </section>
  );

  // Non-bankers only have personal device settings + read-only active table rule summaries
  if (!isBanker) {
    const activeMortgageRounds = getMortgageDefaultRounds(room.settings);
    const activeChanceCount =
      customChanceCount > 0 ? customChanceCount : DEFAULT_CHANCE_CARDS.length;
    const activeChestCount =
      customChestCount > 0 ? customChestCount : DEFAULT_COMMUNITY_CHEST_CARDS.length;
    return (
      <div className="max-w-3xl space-y-5">
        {renderDeviceSettingsCard()}
        <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 inline-flex items-center justify-center shrink-0">
                <Clock size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Mortgage Default Rounds
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeMortgageRounds > 0
                    ? `Mortgaged properties return to the Bank after ${activeMortgageRounds} ${activeMortgageRounds === 1 ? 'turn' : 'turns'} without being unmortgaged.`
                    : 'Disabled by the Banker. Mortgaged properties stay with their owner until repaid.'}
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
                ? `${activeMortgageRounds} ${activeMortgageRounds === 1 ? 'round' : 'rounds'}`
                : 'Off'}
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
                  Chance &amp; Community Chest Decks
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeChanceCount} Chance · {activeChestCount} Community Chest cards (read-only)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCardManagerOpen(true)}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Layers size={14} />
              View Card Decks
            </button>
          </div>
        </section>

        <CardDeckManagerModal
          open={cardManagerOpen}
          onClose={() => setCardManagerOpen(false)}
          customCards={customCards}
          readOnly
          passGoAmount={room.settings?.passGoAmount ?? 2000}
        />
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      {/* Clear Categorized Settings Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-1.5 overflow-x-auto scrollbar-subtle-x">
        <div role="tablist" aria-label="Settings sections" className="flex items-center gap-1 min-w-max sm:min-w-0 sm:grid sm:grid-cols-4">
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
            {/* Group Header: Play Mode */}
            <div className="space-y-3">
              <div className="px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Play Mode · Choose one active dice mode
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  The full Monopoly Board and the standalone Sidebar Roll Dice cannot both run at the same time.
                </p>
              </div>

              {/* Monopoly Board Card */}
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
                        Monopoly Board
                      </h2>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          room.boardEnabled
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {room.boardEnabled ? 'Active' : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {room.boardEnabled
                        ? '40-space interactive board with tokens, deeds, cards, and built-in turn dice.'
                        : room.diceEnabled
                          ? 'Enabling this board will automatically turn off Sidebar Roll Dice.'
                          : 'Turn on to play on the full 40-space digital board with built-in dice and cards.'}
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
                      Open Board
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
                      ? 'Updating...'
                      : room.boardEnabled
                        ? 'Disable Board'
                        : 'Enable Board'}
                  </motion.button>
                </div>
              </section>

              {/* Sidebar Roll Dice Card + Nested Draggable Roll Order */}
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
                          Sidebar Roll Dice
                        </h2>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            !room.boardEnabled && room.diceEnabled
                              ? 'text-orange-600 dark:text-orange-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {!room.boardEnabled && room.diceEnabled ? 'Active' : 'Off'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {room.boardEnabled
                          ? 'Disable the Monopoly Board above first to turn on Sidebar Roll Dice.'
                          : room.diceEnabled
                            ? 'Shared 3D dice in the sidebar. No roll order is set by default — configure one below if needed.'
                            : 'Use shared 3D dice from the sidebar when playing with a physical board.'}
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
                        Open Dice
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
                        ? 'Updating...'
                        : room.diceEnabled && !room.boardEnabled
                          ? 'Disable Roll Dice'
                          : 'Enable Roll Dice'}
                    </motion.button>
                  </div>
                </div>

                {/* Draggable Roll Order Panel (nested under Sidebar Roll Dice) */}
                {!room.boardEnabled && room.diceEnabled && (
                  <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                          Player Roll Order
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {draftOrderMode === 'free'
                            ? 'No order active — anyone in the room can roll anytime.'
                            : 'Drag players (or use arrows) to pick who rolls first (#1) to last.'}
                        </p>
                      </div>

                      <div
                        role="group"
                        aria-label="Roll order mode"
                        className="grid grid-cols-2 gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shrink-0 w-full sm:w-auto"
                      >
                        <button
                          type="button"
                          disabled={savingOrder}
                          onClick={handleSwitchToFreeRoll}
                          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            draftOrderMode === 'free'
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          No Order (Free)
                        </button>
                        <button
                          type="button"
                          disabled={savingOrder}
                          onClick={() => setDraftOrderMode('custom')}
                          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            draftOrderMode === 'custom'
                              ? 'bg-orange-600 text-white'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          Custom Order
                        </button>
                      </div>
                    </div>

                    {draftOrderMode === 'custom' && (
                      <div className="space-y-3">
                        <Reorder.Group
                          axis="y"
                          values={draftOrderIds}
                          onReorder={setDraftOrderIds}
                          className="space-y-2"
                        >
                          {draftOrderIds.map((pid, idx) => {
                            const p = playerMap.get(pid);
                            if (!p) return null;
                            return (
                              <DraggableOrderRow
                                key={pid}
                                playerId={pid}
                                player={p}
                                index={idx}
                                total={draftOrderIds.length}
                                isCurrentTurn={activeOrderRollerId === pid}
                                onMoveUp={() => moveDraftItem(idx, -1)}
                                onMoveDown={() => moveDraftItem(idx, 1)}
                              />
                            );
                          })}
                        </Reorder.Group>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                          <div className="min-h-[20px]">
                            <AnimatePresence>
                              {orderSavedNotice ? (
                                <motion.span
                                  initial={{ opacity: 0, y: 2 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0 }}
                                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                                >
                                  <Check size={14} />
                                  {orderSavedNotice}
                                </motion.span>
                              ) : savedOrderDirty ? (
                                <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                                  Unsaved order changes
                                </span>
                              ) : null}
                            </AnimatePresence>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={savingOrder}
                              onClick={() => handleSaveOrder(true)}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                            >
                              <RotateCcw size={13} />
                              Save &amp; Start #1
                            </button>
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={savingOrder}
                              onClick={() => handleSaveOrder(false)}
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Check size={14} />
                              {savingOrder ? 'Saving...' : 'Save Order'}
                            </motion.button>
                          </div>
                        </div>
                      </div>
                    )}

                    {draftOrderMode === 'free' && orderSavedNotice && (
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        <Check size={14} />
                        {orderSavedNotice}
                      </p>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Group Header: Optional Add-ons */}
            <div className="space-y-3 pt-1">
              <div className="px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Optional Features
                </h3>
              </div>

              <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
                    <HandCoins size={19} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                        Loans &amp; Credit Desk
                      </h2>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          room.loansEnabled
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {room.loansEnabled ? 'Active' : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {room.loansEnabled
                        ? 'Bank and peer-to-peer collateral loans are open to all players.'
                        : 'Hidden from the sidebar for everyone until enabled.'}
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
                      Open Loans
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
                      ? 'Updating...'
                      : room.loansEnabled
                        ? 'Disable Loans'
                        : 'Enable Loans'}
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
                    Table Banking Rules
                  </h2>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Configure table name, currency, Pass GO payout, starting cash, Jail bail, and bank reserve.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    htmlFor="settings-table-name"
                  >
                    Table Name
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
                      Currency
                    </label>
                    <ModernSelect
                      id="settings-currency"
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
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                      htmlFor="settings-pass-go"
                    >
                      Pass GO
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
                      Start Cash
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
                      Jail Bail Fine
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

                {/* Mortgage Default (Foreclosure) Timer */}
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
                          Mortgage Default Rounds
                        </label>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                          Turns an owner has to unmortgage before the Bank reclaims the deed. Set to{' '}
                          <span className="font-semibold text-slate-600 dark:text-slate-300">0</span>{' '}
                          to disable.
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
                        Unlimited Bank Reserve
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        Allow the Bank to pay out without a fixed vault cap.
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
                        Bank Reserve ({currencySymbol})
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
                        Settings updated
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
                    {saving ? 'Saving...' : 'Save Settings'}
                  </motion.button>
                </div>
              </form>
            </section>

            {/* Danger Zone */}
            <div className="space-y-2.5 pt-2">
              <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-rose-500 dark:text-rose-400">
                Danger Zone
              </h3>
              <section className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <h4 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                    Delete Room &amp; Clear Data
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Permanently erase room{' '}
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                      {room.code}
                    </span>
                    , all players, transactions, loans, agreements, and local store data.
                  </p>
                </div>

                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 size={16} />
                  Delete Room &amp; Clear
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
            {/* Board Branding & Color Theme — Banker Only */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    style={{ backgroundColor: draftAccentColor }}
                    className="w-10 h-10 rounded-xl text-white inline-flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Palette size={19} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                      Board Branding &amp; Color Theme
                    </h2>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      Customize the board center title, edition label, accent bar, and surface tint for every player.
                    </p>
                  </div>
                </div>
              </div>

              {/* Live Center Mini Preview */}
              <div
                style={{ backgroundColor: draftSurfaceColor }}
                className="relative rounded-2xl border border-slate-200/90 dark:border-slate-700 px-4 py-5 flex flex-col items-center justify-center text-center gap-1.5 overflow-hidden"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 hidden dark:block bg-slate-950/88"
                />
                <span className="relative z-10 font-display font-extrabold text-lg sm:text-xl tracking-[0.16em] text-slate-900 dark:text-white uppercase break-words max-w-full leading-none">
                  {draftBoardName.trim() || DEFAULT_BOARD_NAME}
                </span>
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: draftAccentColor }}
                  className="relative z-10 h-[3px] w-12 rounded-full transition-colors"
                />
                <span className="relative z-10 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-300 leading-none truncate max-w-full">
                  {draftEdition.trim() || DEFAULT_BOARD_EDITION}
                </span>
              </div>

              <form onSubmit={handleSaveBranding} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="settings-board-name"
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    >
                      Board Title / Name
                    </label>
                    <input
                      id="settings-board-name"
                      type="text"
                      maxLength={32}
                      value={draftBoardName}
                      onChange={(e) => setDraftBoardName(e.target.value)}
                      placeholder="MONOPOLY"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-display font-bold uppercase tracking-wider bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="settings-board-edition"
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                    >
                      Edition / Version Label
                    </label>
                    <input
                      id="settings-board-edition"
                      type="text"
                      maxLength={36}
                      value={draftEdition}
                      onChange={(e) => setDraftEdition(e.target.value)}
                      placeholder="Global Edition"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="settings-newspaper-name"
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                  >
                    Newspaper Masthead Name
                  </label>
                  <input
                    id="settings-newspaper-name"
                    type="text"
                    maxLength={48}
                    value={draftNewspaperName}
                    onChange={(e) => setDraftNewspaperName(e.target.value)}
                    placeholder={DEFAULT_NEWSPAPER_NAME}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Preset Color Themes */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Theme Presets
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BOARD_THEME_PRESETS.map((preset) => {
                      const active =
                        draftAccentColor.toUpperCase() === preset.accentColor.toUpperCase() &&
                        draftSurfaceColor.toUpperCase() === preset.surfaceColor.toUpperCase();
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setDraftAccentColor(preset.accentColor);
                            setDraftSurfaceColor(preset.surfaceColor);
                          }}
                          className={`min-h-[44px] px-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                            active
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="flex items-center shrink-0">
                            <span
                              className="w-4 h-4 rounded-full border border-black/10"
                              style={{ backgroundColor: preset.accentColor }}
                            />
                            <span
                              className="w-4 h-4 rounded-full border border-black/15 -ml-1.5"
                              style={{ backgroundColor: preset.surfaceColor }}
                            />
                          </span>
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Hex Color Pickers */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 cursor-pointer">
                    <span className="min-w-0">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Accent
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                        {draftAccentColor}
                      </span>
                    </span>
                    <input
                      type="color"
                      aria-label="Board accent color"
                      value={draftAccentColor}
                      onChange={(e) => setDraftAccentColor(e.target.value.toUpperCase())}
                      className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 cursor-pointer">
                    <span className="min-w-0">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Surface
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                        {draftSurfaceColor}
                      </span>
                    </span>
                    <input
                      type="color"
                      aria-label="Board surface color"
                      value={draftSurfaceColor}
                      onChange={(e) => setDraftSurfaceColor(e.target.value.toUpperCase())}
                      className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftBoardName(DEFAULT_BOARD_NAME);
                        setDraftEdition(DEFAULT_BOARD_EDITION);
                        setDraftAccentColor(DEFAULT_BOARD_ACCENT_COLOR);
                        setDraftSurfaceColor(DEFAULT_BOARD_SURFACE_COLOR);
                      }}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <RotateCcw size={13} />
                      Reset Defaults
                    </button>
                    <AnimatePresence>
                      {brandingSavedNotice && (
                        <motion.span
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                        >
                          <Check size={14} />
                          Saved
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>

                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={savingBranding}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    {savingBranding ? 'Saving...' : 'Save Branding & Theme'}
                  </motion.button>
                </div>
              </form>
            </section>

            {/* Board Setup / Theme (Import & Export) — Banker Only */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                    <FileJson size={19} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                      Board Setup / Theme (Import &amp; Export)
                    </h2>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      Download a JSON template, customize board name, edition, colors, cities, prices, rents, taxes, and card decks, or import a saved theme.
                    </p>
                  </div>
                </div>

                <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-900/70 text-xs font-semibold text-emerald-800 dark:text-emerald-300 self-start shrink-0">
                  {activeBoardName} · {activeThemeName}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Currency
                  </p>
                  <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
                    {currency} ({activeCurrencyCode})
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Board Tiles
                  </p>
                  <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
                    {MONOPOLY_GLOBAL_SPACES.length} Tiles
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Chance Deck
                  </p>
                  <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
                    {chanceCardCount} Cards
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Chest Deck
                  </p>
                  <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
                    {chestCardCount} Cards
                  </p>
                </div>
              </div>

              <input
                ref={importFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportFileChange(e)}
                className="hidden"
                aria-label="Import board setup JSON file"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <FileJson size={16} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  Download Template
                </button>
                <button
                  type="button"
                  onClick={handleExportCurrentBoard}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Download size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  Export Current Board
                </button>
                <button
                  type="button"
                  onClick={() => importFileInputRef.current?.click()}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Upload size={16} className="shrink-0" />
                  Import Board Setup
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetBoardOpen(true)}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/35 hover:bg-amber-100/80 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw size={15} className="shrink-0" />
                  Reset to Default
                </button>
              </div>
            </section>

            <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-amber-600 text-white inline-flex items-center justify-center shrink-0">
                  <Layers size={19} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                    Chance &amp; Community Chest Decks
                  </h2>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                    Customize Chance ({chanceCardCount}) and Community Chest ({chestCardCount}) cards drawn on the board.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCardManagerOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Layers size={15} className="text-amber-400" />
                Manage Card Decks
              </button>
            </section>

            <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
                    <MapPin size={19} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
                      Properties &amp; Board Spaces
                    </h2>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      Edit names, purchase prices, mortgages, rents, house/hotel costs, and space labels.
                    </p>
                  </div>
                </div>

                <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-num font-bold text-slate-700 dark:text-slate-200 self-start sm:self-center shrink-0">
                  {configuredCount} / {MONOPOLY_GLOBAL_SPACES.length} Configured
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="relative flex-1">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  />
                  <input
                    type="text"
                    value={spaceSearch}
                    onChange={(e) => setSpaceSearch(e.target.value)}
                    placeholder="Search space #0–39, city, transit, or group..."
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <ColorSwatchFilter
                  value={spaceFilter}
                  onChange={(val) =>
                    setSpaceFilter(val as 'all' | 'deeds' | 'special' | PropertyColorGroup)
                  }
                  colorOverrides={groupColorOverrides}
                  extraOptions={[
                    { id: 'deeds', label: 'Deeds (28)' },
                    { id: 'special', label: 'Special (12)' },
                  ]}
                />
              </div>

              {filteredConfigSpaces.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No board spaces match your search or filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto scrollbar-thin-clean pr-1">
                  {filteredConfigSpaces.map(({ space, override, deed, displayName, configStatus }) => {
                    const groupMeta = deed ? COLOR_GROUP_META[deed.colorGroup] : null;
                    const isConfigured = configStatus === 'configured';
                    const priceLabel = deed
                      ? isConfigured || deed.purchasePrice > 0
                        ? formatMoney(deed.purchasePrice, currency)
                        : 'Placeholder'
                      : space.type.replace(/_/g, ' ');

                    return (
                      <button
                        key={space.id}
                        type="button"
                        onClick={() => setEditingSpaceIndex(space.index)}
                        className="text-left rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:bg-white dark:hover:bg-slate-800/70 hover:border-slate-300 dark:hover:border-slate-700 p-3 flex items-center gap-3 transition-colors group"
                      >
                        <div className="relative shrink-0">
                          <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 inline-flex items-center justify-center">
                            <BoardSpaceIllustration space={space} size={26} iconOverride={override?.icon} />
                          </span>
                          {groupMeta && (
                            <span
                              style={{
                                backgroundColor: deed ? getDeedColorHex(deed) : groupMeta.hex,
                              }}
                              className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900"
                              title={deed?.groupName || groupMeta.label}
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
                              #{space.index}
                            </span>
                            <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {displayName}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[11px] font-num font-semibold text-slate-500 dark:text-slate-400 capitalize truncate">
                              {deed ? `${deed.groupName || groupMeta?.label} · ${priceLabel}` : priceLabel}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                isConfigured
                                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {isConfigured ? 'Configured' : 'Placeholder'}
                            </span>
                          </div>
                        </div>

                        <span className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 inline-flex items-center justify-center shrink-0 transition-colors">
                          <Edit3 size={14} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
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
            {renderDeviceSettingsCard()}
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
              className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 pb-6 sm:p-6 pb-safe space-y-4"
            >
              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center shrink-0">
                  <Trash2 size={18} />
                </span>
                <div>
                  <h3 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                    Delete Room {room.code}?
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    This permanently deletes the room for all connected players and clears the local store. This action cannot be undone.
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
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteRoom}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                >
                  <Trash2 size={15} />
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Banker Property Edit Modal */}
      <DeedCardModal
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

      {/* Banker Chance & Community Chest Deck Manager */}
      <CardDeckManagerModal
        open={cardManagerOpen}
        onClose={() => setCardManagerOpen(false)}
        customCards={customCards}
        passGoAmount={room.settings?.passGoAmount ?? 2000}
      />

      {/* Import Board Setup Confirmation Modal */}
      <PropertyActionConfirmModal
        open={pendingImport !== null}
        onClose={() => {
          if (!importingBoard) setPendingImport(null);
        }}
        onConfirm={() => void handleConfirmImportBoard()}
        title="Import Board Setup & Theme"
        propertyName={pendingImport?.filename}
        icon={ownedPropertiesCount > 0 ? <AlertTriangle size={18} /> : <Upload size={18} />}
        tone={ownedPropertiesCount > 0 ? 'amber' : 'emerald'}
        confirmLabel="Apply Theme"
        busyLabel="Applying..."
        busy={importingBoard}
        description="This will update all 40 board tiles, currency symbol, Title Deeds, tax amounts, and both Chance & Community Chest decks for every connected player in real time."
      >
        {pendingImport && (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Board Name
                </p>
                <p className="font-display font-bold text-slate-900 dark:text-slate-100 truncate">
                  {pendingImport.summary.boardName}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Edition / Theme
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
                  Newspaper Name
                </p>
                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {pendingImport.summary.newspaperName}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Currency
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.currencySymbol} ({pendingImport.summary.currencyCode})
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Tiles
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.tileCount} ({pendingImport.summary.propertyCount} deeds)
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Pass GO Salary
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {formatMoney(
                    pendingImport.summary.goSalary,
                    pendingImport.summary.currencySymbol
                  )}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Chance Cards
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.chanceCount}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Chest Cards
                </p>
                <p className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {pendingImport.summary.communityChestCount}
                </p>
              </div>
            </div>

            {pendingImport.summary.mortgageDefaultRounds !== undefined && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                Rule override included: Mortgage Default Rounds set to{' '}
                <strong className="font-num">
                  {pendingImport.summary.mortgageDefaultRounds === 0
                    ? 'Disabled (0)'
                    : `${pendingImport.summary.mortgageDefaultRounds} rounds`}
                </strong>
                .
              </p>
            )}

            {ownedPropertiesCount > 0 && (
              <div className="rounded-xl border border-amber-300/80 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 px-3 py-2.5 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <p>
                  A game is already in progress ({ownedPropertiesCount} owned{' '}
                  {ownedPropertiesCount === 1 ? 'property' : 'properties'}). Active ownership,
                  houses, hotels, and mortgage timers will be preserved while names, colors,
                  prices, rents, and card decks update immediately.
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
        title="Board Setup Validation Failed"
        propertyName={importErrors?.filename}
        icon={<AlertTriangle size={18} />}
        tone="rose"
        confirmLabel="Got It"
        cancelLabel="Close"
        description="No changes were applied to your game. Fix the issues below and try importing again:"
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
        title="Reset to Default Board"
        icon={<RotateCcw size={18} />}
        tone="amber"
        confirmLabel="Reset Board"
        busyLabel="Resetting..."
        busy={resettingBoard}
        description={`Restore all 40 tiles, default colors, prices, rents, and both Chance & Community Chest decks back to ${DEFAULT_THEME_NAME} for all players?${
          ownedPropertiesCount > 0
            ? ` Active ownership on ${ownedPropertiesCount} ${
                ownedPropertiesCount === 1 ? 'property' : 'properties'
              } and existing buildings will be preserved.`
            : ''
        }`}
      />
    </div>
  );
}
