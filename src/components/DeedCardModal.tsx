import {
  ArrowRightLeft,
  Building2,
  Clock,
  Droplet,
  Edit3,
  Home,
  Landmark,
  Lock,
  Plane,
  Plus,
  ReceiptText,
  Save,
  ShieldAlert,
  ShieldCheck,
  Tag,
  TrendingDown,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  BANK_TOTAL_HOTELS,
  BANK_TOTAL_HOUSES,
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getColorGroupSpaces,
  getCurrentDeedRent,
  getDeedColorHex,
  getDeedHeaderText,
  getUnmortgageCost,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import type {
  BoardSpaceConfig,
  BoardSpaceOverride,
  Player,
  PropertyDeedData,
  PropertyOwnershipStatus,
  SpaceConfigStatus,
} from '../types/monopoly';
import {
  applyCustomDevLabels,
  containsSinhalaText,
  formatLoanDefaultCountdown,
  formatMoney,
  formatMortgageCountdown,
  getDevelopmentLabels,
  getMortgageDefaultRounds,
  hasSinhalaBoardTheme,
} from '../utils/format';
import { calculatePropertyRentForOwner } from '../utils/rentHelpers';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { ModernSelect } from './ModernSelect';
import { PropertyActionConfirmModal } from './PropertyActionConfirmModal';

interface DeedCardModalProps {
  open: boolean;
  onClose: () => void;
  space: BoardSpaceConfig | null;
  deed: PropertyDeedData | null;
  override?: BoardSpaceOverride;
  currencySymbol: string;
  players: Player[];
  isBanker: boolean;
  allowEdit?: boolean;
  forceSinhalaFont?: boolean;
}

export const DeedCardModal = memo(function DeedCardModal({
  open,
  onClose,
  space,
  deed,
  override,
  currencySymbol,
  players,
  isBanker,
  allowEdit = false,
  forceSinhalaFont,
}: DeedCardModalProps) {
  const { t, lang: language } = useTranslation();
  const canConfigure = Boolean(isBanker && allowEdit);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const currentPlayerId = useAppSelector((s) => s.room.currentPlayerId);
  const roomSettings = useAppSelector((s) => s.room.settings);
  const lastDiceTotal = useAppSelector(
    (s) => s.board.gameState?.lastRoll?.total ?? s.room.standaloneDice?.total ?? 7
  );
  const mortgageDefaultRounds = getMortgageDefaultRounds(roomSettings);
  const devLabels = useMemo(
    () =>
      getDevelopmentLabels(roomSettings, {
        unitSingular: t('playerDeeds.houseSingle'),
        unitPlural: t('playerDeeds.housePlural'),
        majorSingular: t('playerDeeds.hotel'),
        majorPlural: t('playerDeeds.hotel'),
      }),
    [roomSettings, t]
  );
  const dUnit = (text: string) => applyCustomDevLabels(text, devLabels);
  const loans = useAppSelector((s) => s.loans.items);
  const isSinhalaDeed = useMemo(
    () =>
      Boolean(forceSinhalaFont) ||
      hasSinhalaBoardTheme({ language, settings: roomSettings }) ||
      containsSinhalaText(deed?.propertyName) ||
      containsSinhalaText(deed?.groupName) ||
      containsSinhalaText(space?.name),
    [forceSinhalaFont, language, roomSettings, deed?.propertyName, deed?.groupName, space?.name]
  );

  const pledgedLoan = useMemo(() => {
    if (!space) return null;
    for (const loan of loans) {
      if (loan.status !== 'active' && loan.status !== 'pending') continue;
      if (
        Array.isArray(loan.collateralSpaceIndexes) &&
        loan.collateralSpaceIndexes.includes(space.index)
      ) {
        return {
          lenderName: loan.lenderId === 'BANK' ? t('common.bank') : loan.lenderName,
          status: loan.status,
          roundsRemaining:
            typeof loan.roundsRemaining === 'number' ? loan.roundsRemaining : null,
        };
      }
    }
    return null;
  }, [loans, space, t]);

  const isPledged = Boolean(pledgedLoan);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [buyingBuilding, setBuyingBuilding] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Popup confirmation states (rendered in stacked modals, never inline below the deed)
  const [buyBuildingConfirmOpen, setBuyBuildingConfirmOpen] = useState(false);
  const [sellBuildingMode, setSellBuildingMode] = useState<'none' | 'bank' | 'player'>('none');
  const [hotelBankMode, setHotelBankMode] = useState<
    'downgrade_to_4_houses' | 'sell_all_buildings'
  >('downgrade_to_4_houses');
  const [buildingTargetPlayerId, setBuildingTargetPlayerId] = useState<string>('');
  const [buildingTargetSpaceIdx, setBuildingTargetSpaceIdx] = useState<number | null>(null);
  const [deedActionMode, setDeedActionMode] = useState<
    'none' | 'mortgage' | 'sell_bank' | 'transfer'
  >('none');
  const [deedTransferTargetId, setDeedTransferTargetId] = useState<string>('');
  const [requestRentOpen, setRequestRentOpen] = useState(false);
  const [requestRentTargetId, setRequestRentTargetId] = useState<string>('');
  const [requestRentNote, setRequestRentNote] = useState<string>('');
  const [requestRentBusy, setRequestRentBusy] = useState(false);

  // Banker edit form state
  const [name, setName] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [mortgageValue, setMortgageValue] = useState('0');
  const [baseRent, setBaseRent] = useState('0');
  const [rent1House, setRent1House] = useState('0');
  const [rent2Houses, setRent2Houses] = useState('0');
  const [rent3Houses, setRent3Houses] = useState('0');
  const [rent4Houses, setRent4Houses] = useState('0');
  const [rentHotel, setRentHotel] = useState('0');
  const [houseCost, setHouseCost] = useState('0');
  const [hotelCost, setHotelCost] = useState('0');
  const [ownershipStatus, setOwnershipStatus] = useState<PropertyOwnershipStatus>('unowned');
  const [ownerId, setOwnerId] = useState<string>('');
  const [houses, setHouses] = useState<number>(0);
  const [hasHotel, setHasHotel] = useState<boolean>(false);
  const [configStatus, setConfigStatus] = useState<SpaceConfigStatus>('placeholder');

  useEffect(() => {
    if (!open || !space) return;
    setEditing(false);
    setBuyBuildingConfirmOpen(false);
    setSellBuildingMode('none');
    setDeedActionMode('none');
    setBuildingTargetPlayerId('');
    setBuildingTargetSpaceIdx(null);
    setDeedTransferTargetId('');
    setRequestRentOpen(false);
    setRequestRentTargetId('');
    setRequestRentNote('');
    if (deed) {
      setName(deed.propertyName);
      setPurchasePrice(String(deed.purchasePrice));
      setMortgageValue(String(deed.mortgageValue));
      setBaseRent(String(deed.baseRent));
      setRent1House(String(deed.rent1House));
      setRent2Houses(String(deed.rent2Houses));
      setRent3Houses(String(deed.rent3Houses));
      setRent4Houses(String(deed.rent4Houses));
      setRentHotel(String(deed.rentHotel));
      setHouseCost(String(deed.houseCost));
      setHotelCost(String(deed.hotelCost));
      setOwnershipStatus(deed.ownershipStatus);
      setOwnerId(deed.ownerId || '');
      setHouses(deed.houses ?? 0);
      setHasHotel(Boolean(deed.hasHotel));
      setConfigStatus(deed.configStatus);
    } else {
      setName(override?.name || space.name);
      setConfigStatus(override?.configStatus || space.configStatus);
    }
  }, [open, space, deed, override]);

  const anyConfirmOpen =
    buyBuildingConfirmOpen ||
    sellBuildingMode !== 'none' ||
    deedActionMode !== 'none' ||
    requestRentOpen;

  // Escape closes the Deed modal only when no confirmation popup is active
  useEffect(() => {
    if (!open || anyConfirmOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !actionBusy && !buyingBuilding) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, anyConfirmOpen, saving, actionBusy, buyingBuilding, onClose]);

  const ownedSameGroupCount = useMemo(() => {
    if (!deed || !deed.ownerId) return 0;
    let count = 0;
    for (const s of MONOPOLY_GLOBAL_SPACES) {
      const d = resolveSpaceDeed(s, spaceOverrides[s.index]);
      if (
        d &&
        d.colorGroup === deed.colorGroup &&
        d.ownerId === deed.ownerId &&
        d.ownershipStatus === 'owned'
      ) {
        count += 1;
      }
    }
    return count;
  }, [deed, spaceOverrides]);

  const bankSupply = useMemo(() => getBankBuildingSupply(spaceOverrides), [spaceOverrides]);

  const ownsFullGroup = useMemo(() => {
    if (!deed || !space || space.type !== 'property') return false;
    return doesOwnerHoldFullColorGroup(deed.colorGroup, deed.ownerId, spaceOverrides);
  }, [deed, space, spaceOverrides]);

  const groupTotalCount = useMemo(() => {
    if (!deed || !space || space.type !== 'property') return 0;
    return getColorGroupSpaces(deed.colorGroup).length;
  }, [deed, space]);

  const otherActivePlayers = useMemo(
    () => players.filter((p) => p.id !== currentPlayerId && !p.isBankrupt),
    [players, currentPlayerId]
  );

  const eligibleBuildingDestSpaces = useMemo(() => {
    if (!buildingTargetPlayerId || !deed || !space) return [];
    const sellingHotel = Boolean(deed.hasHotel);
    return MONOPOLY_GLOBAL_SPACES.filter((s) => {
      if (s.type !== 'property' || s.index === space.index) return false;
      const d = resolveSpaceDeed(s, spaceOverrides[s.index]);
      if (!d || d.ownerId !== buildingTargetPlayerId || d.ownershipStatus !== 'owned') {
        return false;
      }
      return sellingHotel ? !d.hasHotel : !d.hasHotel && d.houses < 4;
    }).map((s) => ({
      space: s,
      deed: resolveSpaceDeed(s, spaceOverrides[s.index])!,
    }));
  }, [buildingTargetPlayerId, deed, space, spaceOverrides]);

  useEffect(() => {
    if (sellBuildingMode === 'player') {
      const validPlayer = otherActivePlayers.some((p) => p.id === buildingTargetPlayerId);
      if (!validPlayer) {
        setBuildingTargetPlayerId(otherActivePlayers[0]?.id || '');
      }
    }
  }, [sellBuildingMode, otherActivePlayers, buildingTargetPlayerId]);

  useEffect(() => {
    if (sellBuildingMode === 'player') {
      const stillValid = eligibleBuildingDestSpaces.some(
        (item) => item.space.index === buildingTargetSpaceIdx
      );
      if (!stillValid) {
        setBuildingTargetSpaceIdx(eligibleBuildingDestSpaces[0]?.space.index ?? null);
      }
    }
  }, [sellBuildingMode, eligibleBuildingDestSpaces, buildingTargetSpaceIdx]);

  if (!space) return null;

  const groupMeta = deed ? COLOR_GROUP_META[deed.colorGroup] : null;
  const isPlaceholder = deed
    ? deed.configStatus === 'placeholder'
    : (override?.configStatus ?? space.configStatus) === 'placeholder';
  const isAirport = deed?.colorGroup === 'railroad';
  const isUtility = deed?.colorGroup === 'utility';
  const isWaterUtility = isUtility && space.name.toLowerCase().includes('water');
  const isCityProperty = Boolean(deed && space.type === 'property');
  const isMortgaged = deed?.ownershipStatus === 'mortgaged';

  const currentPlayer = players.find((p) => p.id === currentPlayerId) || null;
  const currentPlayerBalance = Number(currentPlayer?.balance ?? 0);
  const isDeedOwner = Boolean(
    deed &&
      (deed.ownershipStatus === 'owned' || deed.ownershipStatus === 'mortgaged') &&
      deed.ownerId &&
      deed.ownerId === currentPlayerId
  );
  const isCurrentOwner = Boolean(
    isCityProperty &&
      deed?.ownershipStatus === 'owned' &&
      deed.ownerId &&
      deed.ownerId === currentPlayerId
  );
  const canOwnerBuild = Boolean(isCurrentOwner && ownsFullGroup && !deed?.hasHotel);
  const nextIsHotel = Boolean(deed && !deed.hasHotel && deed.houses === 4);
  const nextBuildCost = deed ? (nextIsHotel ? deed.hotelCost : deed.houseCost) : 0;
  const hasNextBuildSupply = nextIsHotel
    ? bankSupply.remainingHotels > 0
    : bankSupply.remainingHouses > 0;
  const hasNextBuildCash = currentPlayerBalance >= nextBuildCost;
  const hasAnyBuildings = Boolean(deed && (deed.hasHotel || deed.houses > 0));
  const unmortgageCost = deed ? getUnmortgageCost(deed.mortgageValue) : 0;
  const unmortgageInterest = deed ? Math.max(0, unmortgageCost - deed.mortgageValue) : 0;
  const activeRentValue = deed
    ? getCurrentDeedRent(deed, ownedSameGroupCount, ownsFullGroup)
    : 0;
  const isUnmortgagedOwner = Boolean(
    deed &&
      deed.ownershipStatus === 'owned' &&
      deed.ownerId &&
      deed.ownerId === currentPlayerId
  );
  const rentRequestCalc =
    isUnmortgagedOwner && currentPlayerId
      ? calculatePropertyRentForOwner(
          space.index,
          currentPlayerId,
          spaceOverrides,
          lastDiceTotal
        )
      : null;

  const formatFieldValue = (val: number) => {
    if (isPlaceholder && val === 0) {
      return t('economy.placeholder');
    }
    return formatMoney(val, currencySymbol);
  };

  const openBuyBuildingConfirm = () => {
    if (!canOwnerBuild || buyingBuilding || actionBusy) return;
    setSellBuildingMode('none');
    setDeedActionMode('none');
    setBuyBuildingConfirmOpen(true);
  };

  const handleConfirmBuyBuilding = async () => {
    if (!canOwnerBuild || buyingBuilding || !hasNextBuildSupply || !hasNextBuildCash) return;
    setBuyingBuilding(true);
    try {
      const ok = await roomService.buyPropertyBuilding(space.index);
      if (ok) {
        setBuyBuildingConfirmOpen(false);
      }
    } finally {
      setBuyingBuilding(false);
    }
  };

  const openSellBuildingChooser = () => {
    if (!deed || !isCurrentOwner || (!deed.hasHotel && deed.houses <= 0)) return;
    setBuyBuildingConfirmOpen(false);
    setDeedActionMode('none');
    setHotelBankMode(
      bankSupply.remainingHouses >= 4 ? 'downgrade_to_4_houses' : 'sell_all_buildings'
    );
    setBuildingTargetPlayerId(otherActivePlayers[0]?.id || '');
    setSellBuildingMode('bank');
  };

  const handleConfirmSellBuilding = async () => {
    if (!deed || actionBusy || sellBuildingMode === 'none') return;
    setActionBusy(true);
    try {
      const ok =
        sellBuildingMode === 'bank'
          ? await roomService.sellPropertyBuilding({
              spaceIndex: space.index,
              target: 'bank',
              hotelBankMode: deed.hasHotel ? hotelBankMode : undefined,
            })
          : await roomService.sellPropertyBuilding({
              spaceIndex: space.index,
              target: 'player',
              targetPlayerId: buildingTargetPlayerId,
              targetSpaceIndex: buildingTargetSpaceIdx ?? undefined,
            });
      if (ok) {
        setSellBuildingMode('none');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDeedAction = async () => {
    if (!deed || actionBusy || deedActionMode === 'none') return;
    setActionBusy(true);
    try {
      let ok = false;
      if (deedActionMode === 'mortgage') {
        ok = await roomService.togglePropertyMortgage(space.index);
      } else if (deedActionMode === 'sell_bank') {
        ok = await roomService.sellPropertyToBank(space.index);
      } else if (deedActionMode === 'transfer' && deedTransferTargetId) {
        ok = await roomService.transferPropertyToPlayer({
          spaceIndex: space.index,
          targetPlayerId: deedTransferTargetId,
        });
      }
      if (ok) {
        setDeedActionMode('none');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure) return;
    setSaving(true);
    try {
      const selectedOwner = players.find((p) => p.id === ownerId) || null;
      const effectiveStatus: PropertyOwnershipStatus =
        ownershipStatus === 'unowned' || !selectedOwner ? 'unowned' : ownershipStatus;

      const ok = await roomService.saveBoardSpaceConfig({
        spaceIndex: space.index,
        name: name.trim() || space.name,
        purchasePrice: Number(purchasePrice) || 0,
        mortgageValue: Number(mortgageValue) || 0,
        baseRent: Number(baseRent) || 0,
        rent1House: Number(rent1House) || 0,
        rent2Houses: Number(rent2Houses) || 0,
        rent3Houses: Number(rent3Houses) || 0,
        rent4Houses: Number(rent4Houses) || 0,
        rentHotel: Number(rentHotel) || 0,
        houseCost: Number(houseCost) || 0,
        hotelCost: Number(hotelCost) || 0,
        ownershipStatus: effectiveStatus,
        ownerId: effectiveStatus === 'unowned' ? null : selectedOwner?.id || null,
        ownerName: effectiveStatus === 'unowned' ? null : selectedOwner?.name || null,
        houses: effectiveStatus === 'owned' && !hasHotel ? houses : 0,
        hasHotel: effectiveStatus === 'owned' ? hasHotel : false,
        configStatus,
      });
      if (ok) {
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const headerAccentHex = deed ? getDeedColorHex(deed) : groupMeta ? groupMeta.hex : '#1e293b';
  const headerAccentText = deed ? getDeedHeaderText(deed) : groupMeta ? groupMeta.headerText : '#ffffff';

  const sellBuildingBankPayout = deed
    ? !deed.hasHotel
      ? Math.round(deed.houseCost / 2)
      : hotelBankMode === 'downgrade_to_4_houses'
        ? Math.round(deed.hotelCost / 2)
        : Math.round((deed.houseCost * 4 + deed.hotelCost) / 2)
    : 0;

  const sellBuildingConfirmDisabled =
    actionBusy ||
    !deed ||
    (sellBuildingMode === 'bank' &&
      deed.hasHotel &&
      hotelBankMode === 'downgrade_to_4_houses' &&
      bankSupply.remainingHouses < 4) ||
    (sellBuildingMode === 'player' &&
      (!buildingTargetPlayerId || buildingTargetSpaceIdx === null));

  return (
    <>
      <AnimatePresence>
        {open && (
          <div
            className={`fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 ${
              isSinhalaDeed ? 'board-sinhala-font' : ''
            } si-compact-deed`}
            role="dialog"
            aria-modal="true"
            aria-label={deed ? `${deed.propertyName} ${t('deed.titleDeed')}` : space.name}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
              onClick={() => {
                if (!saving && !actionBusy && !buyingBuilding && !anyConfirmOpen) {
                  onClose();
                }
              }}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-[420px] bg-[#faf8f2] dark:bg-slate-900 border border-slate-300/90 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden max-h-[94dvh] flex flex-col"
            >
              {/* Top utility bar with subtle close button */}
              <div className="px-3.5 sm:px-4 pt-2 sm:pt-3 pb-1.5 sm:pb-2 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    {deed
                      ? `${deed.groupName || groupMeta?.label || deed.colorGroup} · ${t('playerDeeds.spaceLabel', { index: space.index })}`
                      : `${t('playerDeeds.spaceLabel', { index: space.index })} · ${space.type.replace(/_/g, ' ')}`}
                  </span>
                  {deed && deed.ownerName && (
                    <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 font-bold truncate">
                      <span aria-hidden="true">·</span>
                      <UserCheck size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">{deed.ownerName}</span>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('deed.closeDeed')}
                  className="min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] -mr-1.5 -my-1 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Scrollable content area */}
              <div className="px-3 sm:px-4 pb-2.5 sm:pb-4 overflow-y-auto flex-1 space-y-2 sm:space-y-3">
                {isPlaceholder && (
                  <div className="rounded-xl border border-amber-300/80 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/50 px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                    <ShieldAlert
                      size={14}
                      className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                    />
                    <span className="leading-snug si-deed-sub">
                      <strong className="font-bold">{t('deed.placeholderValues')}</strong>{' '}
                      {canConfigure
                        ? t('deed.placeholderBankerHint')
                        : t('deed.placeholderPlayerHint')}
                    </span>
                  </div>
                )}

                {!(canConfigure && editing) ? (
                  deed ? (
                    <>
                      {/* Authentic Title Deed Card Frame */}
                      <div className="relative rounded-xl border border-slate-900/20 dark:border-slate-600/70 bg-[#fffdf7] dark:bg-slate-950/75 p-2 sm:p-3 shadow-inner">
                        {/* Subtle diagonal Mortgaged stamp overlay */}
                        {isMortgaged && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden rounded-xl"
                          >
                            <div className="rotate-[-16deg] border-[3px] border-rose-600/75 dark:border-rose-400/80 bg-[#fffdf7]/88 dark:bg-slate-950/88 px-5 py-1.5 rounded-md shadow-sm">
                              <span className="font-display text-lg sm:text-xl font-black uppercase tracking-[0.22em] text-rose-700 dark:text-rose-400">
                                {t('deed.mortgaged')}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Classic Header Color Banner */}
                        <div
                          style={{
                            backgroundColor: headerAccentHex,
                            color: headerAccentText,
                          }}
                          className={`relative rounded-lg border border-black/20 dark:border-white/15 px-3 sm:px-4 py-2 sm:py-3.5 text-center shadow-xs ${
                            isMortgaged ? 'opacity-80 grayscale-[20%]' : ''
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1.5 mb-0.5 sm:mb-1">
                            {isAirport ? (
                              <Plane size={12} className="opacity-90" />
                            ) : isUtility ? (
                              isWaterUtility ? (
                                <Droplet size={12} className="opacity-90" />
                              ) : (
                                <Zap size={12} className="opacity-90" />
                              )
                            ) : null}
                            <p className="text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-[0.22em] sm:tracking-[0.26em] opacity-90">
                              {t('deed.titleDeed')}
                            </p>
                          </div>
                          <h2 className="si-deed-title font-display text-lg sm:text-[22px] font-black uppercase tracking-tight leading-tight">
                            {deed.propertyName}
                          </h2>
                          {deed.groupName && (
                            <p className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.14em] sm:tracking-[0.16em] opacity-80 mt-0.5 truncate">
                              {deed.groupName}
                            </p>
                          )}

                          {/* Compact crisp vector icon crest */}
                          {(isAirport || isUtility) && (
                            <div className="mt-1.5 sm:mt-2 flex justify-center">
                              <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/95 text-slate-900 shadow-sm inline-flex items-center justify-center border border-black/10">
                                <BoardSpaceIllustration space={space} size={22} iconOverride={deed.icon ?? override?.icon} />
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Rent Schedule Section */}
                        <div
                          className={`pt-2 sm:pt-3.5 pb-1.5 sm:pb-3 px-1 sm:px-2 transition-opacity ${
                            isMortgaged ? 'opacity-50' : ''
                          }`}
                        >
                          {isAirport ? (
                            <div className="space-y-1">
                              {[
                                {
                                  label: t('deed.airportRent1'),
                                  val: deed.baseRent,
                                  active:
                                    deed.ownershipStatus === 'owned' &&
                                    ownedSameGroupCount === 1,
                                },
                                {
                                  label: t('deed.airportRent2'),
                                  val: deed.rent1House,
                                  active:
                                    deed.ownershipStatus === 'owned' &&
                                    ownedSameGroupCount === 2,
                                },
                                {
                                  label: t('deed.airportRent3'),
                                  val: deed.rent2Houses,
                                  active:
                                    deed.ownershipStatus === 'owned' &&
                                    ownedSameGroupCount === 3,
                                },
                                {
                                  label: t('deed.airportRent4'),
                                  val: deed.rent3Houses,
                                  active:
                                    deed.ownershipStatus === 'owned' &&
                                    ownedSameGroupCount >= 4,
                                },
                              ].map((row) => (
                                <div
                                  key={row.label}
                                  className={`si-deed-row px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs sm:text-sm ${
                                    row.active
                                      ? 'bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 font-bold'
                                      : 'text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <Plane size={13} className="text-slate-400 shrink-0" />
                                    <span className="truncate">{row.label}</span>
                                    {row.active && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                                        {t('deed.nowBadge')}
                                      </span>
                                    )}
                                  </span>
                                  <span className="font-num tabular-nums font-bold shrink-0">
                                    {formatFieldValue(row.val)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : isUtility ? (
                            <div className="space-y-2 text-center">
                              <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
                                {t('deed.utilityFeeSchedule')}
                              </p>
                              <div className="space-y-1 text-left">
                                {[
                                  {
                                    label: t('deed.utilityOwned1'),
                                    val: t('deed.diceRollValue', { mult: deed.baseRent || 40 }),
                                    active:
                                      deed.ownershipStatus === 'owned' &&
                                      ownedSameGroupCount === 1,
                                  },
                                  {
                                    label: t('deed.utilityOwnedBoth'),
                                    val: t('deed.diceRollValue', { mult: deed.rent1House || 100 }),
                                    active:
                                      deed.ownershipStatus === 'owned' &&
                                      ownedSameGroupCount >= 2,
                                  },
                                ].map((row) => (
                                  <div
                                    key={row.label}
                                    className={`si-deed-row px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-lg flex items-center justify-between gap-2 text-xs sm:text-sm ${
                                      row.active
                                        ? 'bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 font-bold'
                                        : 'text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      {isWaterUtility ? (
                                        <Droplet size={13} className="text-sky-500 shrink-0" />
                                      ) : (
                                        <Zap size={13} className="text-amber-500 shrink-0" />
                                      )}
                                      <span className="truncate">{row.label}</span>
                                      {row.active && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                                          {t('deed.nowBadge')}
                                        </span>
                                      )}
                                    </span>
                                    <span className="font-num tabular-nums font-bold shrink-0">
                                      {row.val}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-0.5 sm:space-y-1">
                              {/* Centered classic Base Rent line */}
                              <div
                                className={`si-deed-row px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs sm:text-sm ${
                                  deed.ownershipStatus === 'owned' &&
                                  !deed.hasHotel &&
                                  deed.houses === 0
                                    ? 'bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 font-bold'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5 min-w-0">
                                  <span className="font-semibold">{t('deed.rentSiteOnly')}</span>
                                  {deed.ownershipStatus === 'owned' &&
                                    !deed.hasHotel &&
                                    deed.houses === 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                                        {t('deed.nowBadge')}
                                      </span>
                                    )}
                                </span>
                                <span className="font-num tabular-nums font-bold shrink-0">
                                  {ownsFullGroup && (
                                    <span className="text-[11px] line-through opacity-50 mr-1.5 font-normal">
                                      {formatFieldValue(deed.baseRent)}
                                    </span>
                                  )}
                                  {formatFieldValue(
                                    ownsFullGroup ? deed.baseRent * 2 : deed.baseRent
                                  )}
                                </span>
                              </div>

                              <p className="si-deed-sub px-2 sm:px-2.5 pb-0.5 text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                                {ownsFullGroup
                                  ? t('deed.fullSetDoubled', { group: groupMeta?.label || '' })
                                  : t('deed.doubleRentHint', {
                                      count: groupTotalCount,
                                      group: groupMeta?.label || '',
                                    })}
                              </p>

                              {/* Houses & Hotel two-column classic rows */}
                              {[
                                {
                                  label: devLabels.hasCustomUnit
                                    ? `1 ${devLabels.unitSingular}`
                                    : t('deed.rent1House'),
                                  val: deed.rent1House,
                                  count: 1,
                                  isHotel: false,
                                },
                                {
                                  label: devLabels.hasCustomUnit
                                    ? `2 ${devLabels.unitPlural}`
                                    : t('deed.rent2Houses'),
                                  val: deed.rent2Houses,
                                  count: 2,
                                  isHotel: false,
                                },
                                {
                                  label: devLabels.hasCustomUnit
                                    ? `3 ${devLabels.unitPlural}`
                                    : t('deed.rent3Houses'),
                                  val: deed.rent3Houses,
                                  count: 3,
                                  isHotel: false,
                                },
                                {
                                  label: devLabels.hasCustomUnit
                                    ? `4 ${devLabels.unitPlural}`
                                    : t('deed.rent4Houses'),
                                  val: deed.rent4Houses,
                                  count: 4,
                                  isHotel: false,
                                },
                                {
                                  label: devLabels.hasCustomMajor
                                    ? devLabels.majorSingular
                                    : t('deed.rentHotel'),
                                  val: deed.rentHotel,
                                  count: 0,
                                  isHotel: true,
                                },
                              ].map((row) => {
                                const isActive =
                                  deed.ownershipStatus === 'owned' &&
                                  (row.isHotel
                                    ? deed.hasHotel
                                    : !deed.hasHotel && deed.houses === row.count);
                                return (
                                  <div
                                    key={row.label}
                                    className={`si-deed-row px-2 sm:px-2.5 py-0.5 sm:py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs sm:text-sm ${
                                      isActive
                                        ? 'bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 font-bold'
                                        : 'text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      {row.isHotel ? (
                                        <Building2
                                          size={12}
                                          className="text-rose-600 dark:text-rose-400 shrink-0"
                                        />
                                      ) : (
                                        <Home
                                          size={12}
                                          className="text-emerald-600 dark:text-emerald-400 shrink-0"
                                        />
                                      )}
                                      <span className="truncate">{row.label}</span>
                                      {isActive && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                                          {t('deed.nowBadge')}
                                        </span>
                                      )}
                                    </span>
                                    <span className="font-num tabular-nums font-bold shrink-0">
                                      {formatFieldValue(row.val)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Classic Divider Line */}
                        <div className="border-t border-slate-900/15 dark:border-slate-700/80 mx-1.5 sm:mx-2" />

                        {/* Value Footer inside Deed Card */}
                        <div className="pt-2 sm:pt-3 pb-0.5 sm:pb-1 px-1.5 sm:px-2 space-y-1 sm:space-y-2 text-[11px] sm:text-xs">
                          <div className="si-deed-footer-row flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-600 dark:text-slate-400">
                              {t('deed.purchasePrice')}
                            </span>
                            <span className="font-num tabular-nums font-extrabold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                              {formatFieldValue(deed.purchasePrice)}
                            </span>
                          </div>

                          <div className="si-deed-footer-row flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-600 dark:text-slate-400">
                              {t('deed.mortgageValue')}
                            </span>
                            <span className="font-num tabular-nums font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                              {formatFieldValue(deed.mortgageValue)}
                            </span>
                          </div>

                          {isCityProperty && (
                            <>
                              <div className="si-deed-footer-row flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-400">
                                  <Home size={11} className="text-emerald-600 dark:text-emerald-400" />
                                  {dUnit(t('deed.houseCost'))}
                                </span>
                                <span className="font-num tabular-nums font-bold text-slate-900 dark:text-slate-100">
                                  {t('deed.eachSuffix', { val: formatFieldValue(deed.houseCost) })}
                                </span>
                              </div>
                              <div className="si-deed-footer-row flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-400">
                                  <Building2 size={11} className="text-rose-600 dark:text-rose-400" />
                                  {dUnit(t('deed.hotelCost'))}
                                </span>
                                <span className="font-num tabular-nums font-bold text-slate-900 dark:text-slate-100">
                                  {dUnit(t('deed.plusFourHouses', { val: formatFieldValue(deed.hotelCost) }))}
                                </span>
                              </div>
                            </>
                          )}

                          {/* Active Mortgage Default Countdown Badge */}
                          {isMortgaged && mortgageDefaultRounds > 0 && (() => {
                            const rem =
                              typeof deed.mortgageRoundsRemaining === 'number'
                                ? deed.mortgageRoundsRemaining
                                : mortgageDefaultRounds;
                            const colorCls =
                              rem <= 1
                                ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                                : rem === 2
                                  ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200';
                            return (
                              <div
                                className={`si-deed-sub mt-1 rounded-lg border px-2 py-1.5 flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] font-semibold ${colorCls}`}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <Clock size={12} className="shrink-0" />
                                  {t('deed.foreclosureTimer')}
                                </span>
                                <span className="font-num tabular-nums font-bold shrink-0">
                                  {formatMortgageCountdown(
                                    mortgageDefaultRounds,
                                    deed.mortgageRoundsRemaining
                                  )}
                                </span>
                              </div>
                            );
                          })()}

                          {/* Subtle legal/ownership summary line */}
                          <div className="si-deed-sub pt-1.5 border-t border-dashed border-slate-300/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              {t('deed.ownerLabelColon')}{' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {deed.ownerName || t('deed.bankUnowned')}
                              </strong>
                            </span>
                            {deed.ownershipStatus === 'owned' && (
                              <span className="font-num tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                                {isUtility
                                  ? t('deed.rentDiceShort', {
                                      mult:
                                        ownedSameGroupCount >= 2
                                          ? deed.rent1House || 100
                                          : deed.baseRent || 40,
                                    })
                                  : t('deed.rentValShort', { val: formatFieldValue(activeRentValue) })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Compact status strip for City Properties (Monopoly + Bank Supply) */}
                      {isCityProperty && (
                        <div className="si-deed-sub rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/75 dark:bg-slate-950/50 px-2.5 sm:px-3 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] sm:text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span
                              className="w-2.5 h-2.5 rounded-full ring-1 ring-black/15 shrink-0"
                              style={{ backgroundColor: groupMeta?.hex }}
                            />
                            {ownsFullGroup
                              ? t('deed.fullSetCount', {
                                  owned: ownedSameGroupCount,
                                  total: groupTotalCount,
                                })
                              : t('deed.groupOwnedCount', {
                                  owned: ownedSameGroupCount,
                                  total: groupTotalCount,
                                  group: groupMeta?.label || '',
                                })}
                          </span>
                          <span className="inline-flex items-center gap-3 font-num tabular-nums text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Home size={11} className="text-emerald-600 dark:text-emerald-400" />
                              {bankSupply.remainingHouses}/{BANK_TOTAL_HOUSES}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Building2 size={11} className="text-rose-600 dark:text-rose-400" />
                              {bankSupply.remainingHotels}/{BANK_TOTAL_HOTELS}
                            </span>
                          </span>
                        </div>
                      )}

                      {pledgedLoan && (() => {
                        const loanCountdown =
                          pledgedLoan.status === 'active'
                            ? formatLoanDefaultCountdown(pledgedLoan.roundsRemaining)
                            : null;
                        const loanTimerCls =
                          typeof pledgedLoan.roundsRemaining === 'number' && pledgedLoan.roundsRemaining <= 1
                            ? 'bg-rose-100 dark:bg-rose-950/70 border-rose-300 dark:border-rose-800/80 text-rose-800 dark:text-rose-200'
                            : pledgedLoan.roundsRemaining === 2
                              ? 'bg-amber-100 dark:bg-amber-950/70 border-amber-300 dark:border-amber-800/80 text-amber-900 dark:text-amber-200'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200';
                        return (
                          <div className="si-deed-sub rounded-xl border border-amber-300/80 dark:border-amber-900/70 bg-amber-50/90 dark:bg-amber-950/45 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[10.5px] sm:text-[11px] font-medium text-amber-900 dark:text-amber-200 space-y-1">
                            <div className="flex items-start gap-2">
                              <Lock size={13} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                              <span>
                                {t('deed.pledgedCollateral', {
                                  lender: pledgedLoan.lenderName,
                                  status: pledgedLoan.status,
                                })}
                              </span>
                            </div>
                            {loanCountdown && (
                              <div
                                className={`rounded-lg border px-2 py-1 flex items-center justify-between gap-2 font-semibold ${loanTimerCls}`}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <Clock size={12} className="shrink-0" />
                                  {t('deed.loanDefaultTimer')}
                                </span>
                                <span className="font-num tabular-nums font-bold shrink-0">
                                  {loanCountdown}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-4 space-y-3">
                      <div className="flex items-center gap-3">
                        <span className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 inline-flex items-center justify-center shrink-0">
                          <BoardSpaceIllustration space={space} size={30} iconOverride={override?.icon} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            {space.type.replace(/_/g, ' ')}
                          </p>
                          <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
                            {override?.name || space.name}
                          </h2>
                        </div>
                      </div>
                      <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <p>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {t('deed.boardIndexLabel')}
                          </span>{' '}
                          {t('deed.indexOf39', { index: space.index })}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {t('deed.statusLabel')}
                          </span>{' '}
                          {isPlaceholder ? t('economy.placeholder') : t('deed.configuredLabel')}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 pt-1">
                          {t('deed.specialSpaceNote')}
                        </p>
                      </div>
                    </div>
                  )
                ) : (
                  /* Banker Edit Deed Form */
                  <form id="deed-edit-form" onSubmit={handleSave} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('deed.spacePropertyName')}
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={48}
                        required
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {deed && (
                      <>
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {t('deed.purchasePrice')}
                            <input
                              type="number"
                              min={0}
                              value={purchasePrice}
                              onChange={(e) => setPurchasePrice(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {t('deed.mortgageValue')}
                            <input
                              type="number"
                              min={0}
                              value={mortgageValue}
                              onChange={(e) => setMortgageValue(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {t('deed.rentBase')}
                            <input
                              type="number"
                              min={0}
                              value={baseRent}
                              onChange={(e) => setBaseRent(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {dUnit(t('deed.rent1HouseShort'))}
                            <input
                              type="number"
                              min={0}
                              value={rent1House}
                              onChange={(e) => setRent1House(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {dUnit(t('deed.rent2HousesShort'))}
                            <input
                              type="number"
                              min={0}
                              value={rent2Houses}
                              onChange={(e) => setRent2Houses(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {dUnit(t('deed.rent3HousesShort'))}
                            <input
                              type="number"
                              min={0}
                              value={rent3Houses}
                              onChange={(e) => setRent3Houses(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {dUnit(t('deed.rent4HousesShort'))}
                            <input
                              type="number"
                              min={0}
                              value={rent4Houses}
                              onChange={(e) => setRent4Houses(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {dUnit(t('deed.rentHotelShort'))}
                            <input
                              type="number"
                              min={0}
                              value={rentHotel}
                              onChange={(e) => setRentHotel(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {dUnit(t('deed.houseCost'))}
                            <input
                              type="number"
                              min={0}
                              value={houseCost}
                              onChange={(e) => setHouseCost(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {dUnit(t('deed.hotelCost'))}
                            <input
                              type="number"
                              min={0}
                              value={hotelCost}
                              onChange={(e) => setHotelCost(e.target.value)}
                              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                            <span className="block">{t('deed.ownershipStatus')}</span>
                            <ModernSelect
                              size="sm"
                              sheetTitle={t('deed.ownershipStatus')}
                              value={ownershipStatus}
                              onChange={(val) =>
                                setOwnershipStatus(val as PropertyOwnershipStatus)
                              }
                              options={[
                                {
                                  value: 'unowned',
                                  label: t('deed.unownedLabel'),
                                  sublabel: t('deed.unownedSub'),
                                },
                                {
                                  value: 'owned',
                                  label: t('playerDeeds.owned'),
                                  sublabel: t('deed.ownedSub'),
                                },
                                {
                                  value: 'mortgaged',
                                  label: t('deed.mortgaged'),
                                  sublabel: t('deed.mortgagedSub'),
                                },
                              ]}
                            />
                          </div>
                          <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                            <span className="block">{t('deed.owner')}</span>
                            <ModernSelect
                              size="sm"
                              sheetTitle={t('deed.selectOwner')}
                              searchPlaceholder={t('playerDeeds.searchPlayers')}
                              value={ownerId}
                              disabled={ownershipStatus === 'unowned'}
                              onChange={(val) => setOwnerId(val)}
                              options={[
                                {
                                  value: '',
                                  label: t('deed.bankUnowned'),
                                  icon: (
                                    <span className="w-7 h-7 rounded-lg bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-200 inline-flex items-center justify-center">
                                      <Landmark size={14} />
                                    </span>
                                  ),
                                },
                                ...players.map((p) => ({
                                  value: p.id,
                                  label: p.name,
                                  avatar: {
                                    name: p.name,
                                    color: p.color,
                                    photoUrl: p.photoUrl,
                                    isBanker: p.isBanker,
                                  },
                                })),
                              ]}
                            />
                          </div>
                        </div>

                        {ownershipStatus === 'owned' && space.type === 'property' && (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 p-3 space-y-2">
                            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              {dUnit(t('deed.housesAndHotel'))}
                            </p>
                            <div className="grid grid-cols-6 gap-1.5">
                              {[0, 1, 2, 3, 4].map((count) => {
                                const active = !hasHotel && houses === count;
                                return (
                                  <button
                                    key={count}
                                    type="button"
                                    onClick={() => {
                                      setHasHotel(false);
                                      setHouses(count);
                                    }}
                                    className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                                      active
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                    }`}
                                  >
                                    {count === 0 ? t('common.none') : `${count}${devLabels.unitSingular.charAt(0).toUpperCase()}`}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() => {
                                  setHasHotel(true);
                                  setHouses(0);
                                }}
                                className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors truncate px-1 ${
                                  hasHotel
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                }`}
                              >
                                {devLabels.majorSingular}
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span className="block">{t('deed.configStatus')}</span>
                      <ModernSelect
                        size="sm"
                        sheetTitle={t('deed.configStatus')}
                        value={configStatus}
                        onChange={(val) => setConfigStatus(val as SpaceConfigStatus)}
                        options={[
                          {
                            value: 'placeholder',
                            label: t('economy.placeholder'),
                            sublabel: t('deed.placeholderSub'),
                          },
                          {
                            value: 'configured',
                            label: t('deed.configuredLabel'),
                            sublabel: t('deed.configuredSub'),
                          },
                        ]}
                      />
                    </div>
                  </form>
                )}
              </div>

              {/* Action Bar Footer (clean, grouped, touch-friendly >= 40-44px on mobile) */}
              {canConfigure && editing ? (
                <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-950/80 grid grid-cols-2 gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(false)}
                    className="si-deed-btn min-h-[42px] sm:min-h-[44px] px-3 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    form="deed-edit-form"
                    disabled={saving}
                    className="si-deed-btn min-h-[42px] sm:min-h-[44px] px-3 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Save size={15} />
                    {saving ? t('common.saving') : t('deed.saveChanges')}
                  </button>
                </div>
              ) : (
                deed &&
                (isDeedOwner || canConfigure) && (
                  <div className="px-3.5 sm:px-4 py-2 sm:py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-950/80 space-y-1.5 sm:space-y-2 shrink-0">
                    {isDeedOwner && (
                      <>
                        {/* Request Rent Action (unmortgaged owned deeds only) */}
                        {isUnmortgagedOwner && (
                          <button
                            type="button"
                            disabled={
                              actionBusy ||
                              buyingBuilding ||
                              requestRentBusy ||
                              !rentRequestCalc ||
                              rentRequestCalc.amount <= 0 ||
                              otherActivePlayers.length === 0
                            }
                            onClick={() => {
                              setBuyBuildingConfirmOpen(false);
                              setSellBuildingMode('none');
                              setDeedActionMode('none');
                              setRequestRentTargetId(otherActivePlayers[0]?.id || '');
                              setRequestRentNote('');
                              setRequestRentOpen(true);
                            }}
                            className="si-deed-btn w-full min-h-[40px] sm:min-h-[44px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <ReceiptText size={14} className="shrink-0" />
                            <span className="truncate">
                              {t('deed.requestRent')}
                              {rentRequestCalc && rentRequestCalc.amount > 0
                                ? ` · ${formatMoney(rentRequestCalc.amount, currencySymbol)}`
                                : ''}
                            </span>
                          </button>
                        )}

                        {/* Building Actions Row (only for owned city properties) */}
                        {(canOwnerBuild || (isCurrentOwner && hasAnyBuildings)) && (
                          <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
                            {canOwnerBuild && (
                              <button
                                type="button"
                                disabled={
                                  buyingBuilding ||
                                  actionBusy ||
                                  !hasNextBuildSupply ||
                                  !hasNextBuildCash
                                }
                                onClick={openBuyBuildingConfirm}
                                className={`si-deed-btn min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                  nextIsHotel
                                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                } ${!(isCurrentOwner && hasAnyBuildings) ? 'col-span-2' : ''}`}
                              >
                                <Plus size={14} className="shrink-0" />
                                <span className="truncate">
                                  {nextIsHotel ? dUnit(t('deed.buyHotel')) : dUnit(t('deed.buyHouse'))}
                                  {hasNextBuildSupply && hasNextBuildCash
                                    ? ` · ${formatFieldValue(nextBuildCost)}`
                                    : !hasNextBuildSupply
                                      ? t('deed.zeroLeft')
                                      : ''}
                                </span>
                              </button>
                            )}

                            {isCurrentOwner && hasAnyBuildings && (
                              <button
                                type="button"
                                disabled={actionBusy || buyingBuilding}
                                onClick={openSellBuildingChooser}
                                className={`si-deed-btn min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 disabled:opacity-45 text-amber-900 dark:text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                                  !canOwnerBuild ? 'col-span-2' : ''
                                }`}
                              >
                                <TrendingDown size={14} className="shrink-0" />
                                <span className="truncate">
                                  {deed.hasHotel ? dUnit(t('deed.sellHotel')) : dUnit(t('deed.sellHouse'))}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* Deed Management Row: Mortgage / Transfer / Sell to Bank */}
                        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                          <button
                            type="button"
                            disabled={actionBusy || buyingBuilding || hasAnyBuildings}
                            onClick={() => {
                              setBuyBuildingConfirmOpen(false);
                              setSellBuildingMode('none');
                              setDeedActionMode('mortgage');
                            }}
                            title={
                              hasAnyBuildings
                                ? t('deed.sellBuildingsFirst')
                                : isMortgaged
                                  ? t('deed.unmortgageTitle')
                                  : t('deed.mortgageTitle')
                            }
                            className="si-deed-btn min-h-[40px] sm:min-h-[44px] px-1.5 sm:px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1 transition-colors"
                          >
                            <ShieldCheck
                              size={13}
                              className="text-amber-600 dark:text-amber-400 shrink-0"
                            />
                            <span className="truncate">
                              {isMortgaged ? t('deed.unmortgageAction') : t('deed.mortgageAction')}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={
                              actionBusy ||
                              buyingBuilding ||
                              hasAnyBuildings ||
                              isPledged ||
                              otherActivePlayers.length === 0
                            }
                            onClick={() => {
                              setBuyBuildingConfirmOpen(false);
                              setSellBuildingMode('none');
                              setDeedTransferTargetId(otherActivePlayers[0]?.id || '');
                              setDeedActionMode('transfer');
                            }}
                            className="si-deed-btn min-h-[40px] sm:min-h-[44px] px-1.5 sm:px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1 transition-colors"
                          >
                            <ArrowRightLeft
                              size={13}
                              className="text-blue-600 dark:text-blue-400 shrink-0"
                            />
                            <span className="truncate">{t('deed.transfer')}</span>
                          </button>

                          <button
                            type="button"
                            disabled={actionBusy || buyingBuilding || hasAnyBuildings || isPledged}
                            onClick={() => {
                              setBuyBuildingConfirmOpen(false);
                              setSellBuildingMode('none');
                              setDeedActionMode('sell_bank');
                            }}
                            className="si-deed-btn min-h-[40px] sm:min-h-[44px] px-1.5 sm:px-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] sm:text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center justify-center gap-1 transition-colors"
                          >
                            <Tag size={13} className="shrink-0" />
                            <span className="truncate">{t('deed.sell')}</span>
                          </button>
                        </div>

                        {hasAnyBuildings && (
                          <p className="si-deed-sub text-[10.5px] sm:text-[11px] text-center text-amber-700 dark:text-amber-300 font-medium">
                            {t('deed.sellBuildingsBeforeHint')}
                          </p>
                        )}
                      </>
                    )}

                    {canConfigure && (
                      <div
                        className={`flex items-center justify-between gap-2 ${
                          isDeedOwner ? 'pt-1 border-t border-slate-200/70 dark:border-slate-800' : ''
                        }`}
                      >
                        <span className="si-deed-sub text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {t('deed.bankerControls')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditing(true)}
                          className="si-deed-btn min-h-[38px] sm:min-h-[40px] px-3 sm:px-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Edit3 size={13} />
                          {t('deed.editDeedAndValues')}
                        </button>
                      </div>
                    )}
                  </div>
                )
              )}

              {/* Banker Edit button for non-deed special spaces */}
              {!deed && canConfigure && !editing && (
                <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-950/80 flex items-center justify-between gap-3 shrink-0">
                  <span className="si-deed-sub text-xs text-slate-500 dark:text-slate-400">
                    {t('deed.bankerConfig')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="si-deed-btn min-h-[40px] sm:min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Edit3 size={14} />
                    {t('deed.editSpace')}
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Stacked Confirmation Popup: Buy House / Buy Hotel */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && buyBuildingConfirmOpen)}
        onClose={() => setBuyBuildingConfirmOpen(false)}
        onConfirm={() => void handleConfirmBuyBuilding()}
        title={nextIsHotel ? dUnit(t('deed.buyHotel')) : dUnit(t('deed.buyHouse'))}
        propertyName={deed?.propertyName}
        propertyColorHex={groupMeta?.hex}
        icon={nextIsHotel ? <Building2 size={18} /> : <Home size={18} />}
        tone={nextIsHotel ? 'rose' : 'emerald'}
        amountSummary={
          deed
            ? {
                label: t('deed.amountToPayBank'),
                amount: `-${formatMoney(nextBuildCost, currencySymbol)}`,
                direction: 'pay',
                detail: t('deed.yourBalanceDetail', {
                  bal: formatMoney(currentPlayerBalance, currencySymbol),
                }),
              }
            : undefined
        }
        description={
          nextIsHotel
            ? dUnit(t('deed.buyHotelDesc'))
            : dUnit(
                t('deed.buyHouseDesc', {
                  name: deed?.propertyName || '',
                  left: bankSupply.remainingHouses,
                })
              )
        }
        confirmLabel={nextIsHotel ? dUnit(t('deed.buyHotel')) : dUnit(t('deed.buyHouse'))}
        busyLabel={t('deed.buying')}
        busy={buyingBuilding}
        confirmDisabled={!hasNextBuildSupply || !hasNextBuildCash}
      />

      {/* Stacked Confirmation Popup: Sell House / Sell Hotel */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && sellBuildingMode !== 'none' && isCurrentOwner && hasAnyBuildings)}
        onClose={() => setSellBuildingMode('none')}
        onConfirm={() => void handleConfirmSellBuilding()}
        title={deed?.hasHotel ? dUnit(t('deed.sellTitleHotel')) : dUnit(t('deed.sellTitleHouse'))}
        propertyName={deed?.propertyName}
        propertyColorHex={groupMeta?.hex}
        icon={<TrendingDown size={18} />}
        tone="amber"
        amountSummary={
          sellBuildingMode === 'bank' && deed
            ? {
                label: t('deed.payoutFromBank'),
                amount: `+${formatMoney(sellBuildingBankPayout, currencySymbol)}`,
                direction: 'receive',
                detail: deed.hasHotel
                  ? hotelBankMode === 'downgrade_to_4_houses'
                    ? dUnit(t('deed.downgradesTo4'))
                    : dUnit(t('deed.sellsHotelAnd4'))
                  : dUnit(t('deed.halfHouseReturned')),
              }
            : undefined
        }
        confirmLabel={
          sellBuildingMode === 'bank'
            ? t('deed.sellToBank')
            : t('deed.sendBuilding', {
                type: deed?.hasHotel ? devLabels.majorSingular : devLabels.unitSingular,
              })
        }
        busyLabel={sellBuildingMode === 'bank' ? t('deed.selling') : t('deed.sending')}
        busy={actionBusy}
        confirmDisabled={sellBuildingConfirmDisabled}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setSellBuildingMode('bank')}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                sellBuildingMode === 'bank'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
              }`}
            >
              {t('deed.sellToBank')}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setSellBuildingMode('player')}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                sellBuildingMode === 'player'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
              }`}
            >
              {t('deed.sendToPlayer')}
            </button>
          </div>

          {sellBuildingMode === 'bank' && deed?.hasHotel && (
            <div className="space-y-2 text-xs">
              <button
                type="button"
                disabled={bankSupply.remainingHouses < 4 || actionBusy}
                onClick={() => setHotelBankMode('downgrade_to_4_houses')}
                className={`w-full p-3 rounded-xl border text-left transition-colors disabled:opacity-50 ${
                  hotelBankMode === 'downgrade_to_4_houses'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-slate-100">
                  {dUnit(
                    t('deed.downgradeTo4Btn', {
                      amount: formatMoney(Math.round(deed.hotelCost / 2), currencySymbol),
                    })
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {bankSupply.remainingHouses >= 4
                    ? dUnit(t('deed.downgradeTo4Ok'))
                    : dUnit(t('deed.downgradeTo4Need', { count: bankSupply.remainingHouses }))}
                </p>
              </button>

              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setHotelBankMode('sell_all_buildings')}
                className={`w-full p-3 rounded-xl border text-left transition-colors ${
                  hotelBankMode === 'sell_all_buildings'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-slate-100">
                  {dUnit(
                    t('deed.sellHotelAllBtn', {
                      amount: formatMoney(
                        Math.round((deed.houseCost * 4 + deed.hotelCost) / 2),
                        currencySymbol
                      ),
                    })
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {dUnit(t('deed.sellHotelAllOk'))}
                </p>
              </button>
            </div>
          )}

          {sellBuildingMode === 'bank' && deed && !deed.hasHotel && (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {dUnit(t('deed.sellOneHouseDesc', { name: deed.propertyName }))}
            </p>
          )}

          {sellBuildingMode === 'player' && deed && (
            <div className="space-y-2.5 text-xs">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('deed.sendBuildingDesc', {
                  type: deed.hasHotel ? devLabels.majorSingular : devLabels.unitSingular,
                })}
              </p>

              {otherActivePlayers.length === 0 ? (
                <p className="text-amber-700 dark:text-amber-300 font-semibold">
                  {t('deed.noOtherActivePlayers')}
                </p>
              ) : (
                <>
                  <div className="space-y-1">
                    <span className="block font-semibold text-slate-700 dark:text-slate-200">
                      {t('deed.recipientPlayer')}
                    </span>
                    <ModernSelect
                      size="sm"
                      accent="amber"
                      sheetTitle={t('deed.recipientPlayer')}
                      value={buildingTargetPlayerId}
                      onChange={(val) => setBuildingTargetPlayerId(val)}
                      options={otherActivePlayers.map((p) => ({
                        value: p.id,
                        label: p.name,
                        avatar: {
                          name: p.name,
                          color: p.color,
                          photoUrl: p.photoUrl,
                          isBanker: p.isBanker,
                        },
                      }))}
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="block font-semibold text-slate-700 dark:text-slate-200">
                      {t('deed.destinationProperty')}
                    </span>
                    {eligibleBuildingDestSpaces.length === 0 ? (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                        {t('deed.noEligibleDest', {
                          type: deed.hasHotel ? devLabels.majorSingular : devLabels.unitSingular,
                        })}
                      </p>
                    ) : (
                      <ModernSelect
                        size="sm"
                        accent="amber"
                        sheetTitle={t('deed.destinationProperty')}
                        searchPlaceholder={t('bankDeedStack.searchPlaceholder')}
                        value={
                          buildingTargetSpaceIdx !== null ? String(buildingTargetSpaceIdx) : ''
                        }
                        onChange={(val) => setBuildingTargetSpaceIdx(Number(val))}
                        options={eligibleBuildingDestSpaces.map((item) => ({
                          value: String(item.space.index),
                          label: item.deed.propertyName,
                          sublabel:
                            item.deed.houses > 0
                              ? t('deed.housesBuiltCount', {
                                  count: item.deed.houses,
                                  unit:
                                    item.deed.houses === 1
                                      ? devLabels.unitSingular
                                      : devLabels.unitPlural,
                                })
                              : dUnit(t('deed.noHousesYet')),
                          icon: (
                            <span
                              className="w-3 h-3 rounded-full ring-1 ring-black/10 shrink-0"
                              style={{
                                backgroundColor: getDeedColorHex(item.deed),
                              }}
                            />
                          ),
                        }))}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </PropertyActionConfirmModal>

      {/* Stacked Confirmation Popup: Mortgage / Unmortgage */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && deedActionMode === 'mortgage')}
        onClose={() => setDeedActionMode('none')}
        onConfirm={() => void handleConfirmDeedAction()}
        title={isMortgaged ? t('deed.unmortgageProperty') : t('deed.mortgageProperty')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupMeta?.hex}
        icon={<ShieldCheck size={18} />}
        tone={isMortgaged ? 'emerald' : 'amber'}
        amountSummary={
          deed
            ? isMortgaged
              ? {
                  label: t('deed.totalCostUnmortgage'),
                  amount: `-${formatMoney(unmortgageCost, currencySymbol)}`,
                  direction: 'pay',
                  detail: t('deed.unmortgageDetail', {
                    principal: formatMoney(deed.mortgageValue, currencySymbol),
                    interest: formatMoney(unmortgageInterest, currencySymbol),
                  }),
                }
              : {
                  label: t('deed.payoutFromBank'),
                  amount: `+${formatMoney(deed.mortgageValue, currencySymbol)}`,
                  direction: 'receive',
                  detail: t('deed.rentPausedMortgaged'),
                }
            : undefined
        }
        description={
          isMortgaged
            ? t('deed.unmortgageDesc')
            : mortgageDefaultRounds > 0
              ? t('deed.mortgageDescTimer', {
                  count: mortgageDefaultRounds,
                  unit:
                    mortgageDefaultRounds === 1
                      ? t('settings.roundSingle')
                      : t('settings.roundPlural'),
                })
              : t('deed.mortgageDescNoTimer')
        }
        confirmLabel={isMortgaged ? t('deed.unmortgageAction') : t('deed.mortgageAction')}
        busyLabel={t('playerDeeds.processing')}
        busy={actionBusy}
        confirmDisabled={Boolean(isMortgaged && currentPlayerBalance < unmortgageCost)}
      />

      {/* Stacked Confirmation Popup: Sell Property to Bank */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && deedActionMode === 'sell_bank')}
        onClose={() => setDeedActionMode('none')}
        onConfirm={() => void handleConfirmDeedAction()}
        title={t('deed.sellToBankTitle')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupMeta?.hex}
        icon={<Landmark size={18} />}
        tone="rose"
        amountSummary={
          deed
            ? {
                label: isMortgaged ? t('deed.bankPayout') : t('deed.payoutFromBank'),
                amount: isMortgaged
                  ? formatMoney(0, currencySymbol)
                  : `+${formatMoney(deed.mortgageValue, currencySymbol)}`,
                direction: isMortgaged ? 'neutral' : 'receive',
                detail: isMortgaged
                  ? t('deed.noPayoutMortgaged')
                  : t('deed.equalMortgageValue'),
              }
            : undefined
        }
        description={t('deed.sellToBankDesc')}
        confirmLabel={t('deed.sellToBank')}
        busyLabel={t('deed.selling')}
        busy={actionBusy}
      />

      {/* Stacked Confirmation Popup: Transfer Deed to Player */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && deedActionMode === 'transfer')}
        onClose={() => setDeedActionMode('none')}
        onConfirm={() => void handleConfirmDeedAction()}
        title={t('deed.transferTitleDeed')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupMeta?.hex}
        icon={<ArrowRightLeft size={18} />}
        tone="blue"
        description={t('deed.transferDeedDesc')}
        confirmLabel={t('deed.transferDeedBtn')}
        busyLabel={t('deed.transferring')}
        busy={actionBusy}
        confirmDisabled={!deedTransferTargetId}
      >
        <div className="space-y-1">
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            {t('deed.recipientPlayer')}
          </span>
          <ModernSelect
            size="sm"
            accent="blue"
            sheetTitle={t('deed.transferDeedToSheet')}
            placeholder={t('playerDeeds.choosePlayer')}
            value={deedTransferTargetId}
            onChange={(val) => setDeedTransferTargetId(val)}
            options={otherActivePlayers.map((p) => ({
              value: p.id,
              label: p.name,
              avatar: {
                name: p.name,
                color: p.color,
                photoUrl: p.photoUrl,
                isBanker: p.isBanker,
              },
            }))}
          />
        </div>
      </PropertyActionConfirmModal>

      {/* Stacked Confirmation Popup: Request Rent */}
      <PropertyActionConfirmModal
        open={Boolean(open && deed && isUnmortgagedOwner && requestRentOpen)}
        onClose={() => setRequestRentOpen(false)}
        onConfirm={() => {
          if (!deed || !requestRentTargetId || !rentRequestCalc || requestRentBusy) return;
          void (async () => {
            setRequestRentBusy(true);
            try {
              const ok = await roomService.sendRentRequest({
                toId: requestRentTargetId,
                spaceIndex: space.index,
                note: requestRentNote,
              });
              if (ok) {
                setRequestRentOpen(false);
                setRequestRentNote('');
              }
            } finally {
              setRequestRentBusy(false);
            }
          })();
        }}
        title={t('deed.requestRent')}
        propertyName={deed?.propertyName}
        propertyColorHex={groupMeta?.hex}
        icon={<ReceiptText size={18} />}
        tone="amber"
        amountSummary={
          rentRequestCalc
            ? {
                label: t('deed.currentRentAmount'),
                amount: formatMoney(rentRequestCalc.amount, currencySymbol),
                direction: 'receive',
                detail: rentRequestCalc.basisLabel,
              }
            : undefined
        }
        description={t('deed.requestRentDesc')}
        confirmLabel={
          rentRequestCalc
            ? t('deed.sendRequestWithAmt', {
                amount: formatMoney(rentRequestCalc.amount, currencySymbol),
              })
            : t('deed.sendRequest')
        }
        busyLabel={t('deed.sending')}
        busy={requestRentBusy}
        confirmDisabled={!requestRentTargetId || !rentRequestCalc || rentRequestCalc.amount <= 0}
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('deed.selectPlayerPayer')}
            </span>
            <ModernSelect
              size="sm"
              accent="amber"
              sheetTitle={t('deed.requestRentFromSheet')}
              placeholder={t('playerDeeds.choosePlayer')}
              value={requestRentTargetId}
              onChange={(val) => setRequestRentTargetId(val)}
              options={otherActivePlayers.map((p) => ({
                value: p.id,
                label: p.name,
                sublabel: p.inJail ? t('common.inJail') : t('deed.activePlayerSub'),
                avatar: {
                  name: p.name,
                  color: p.color,
                  photoUrl: p.photoUrl,
                  isBanker: p.isBanker,
                },
              }))}
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="deed-request-rent-note"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {t('deed.noteOptional')}
            </label>
            <input
              id="deed-request-rent-note"
              type="text"
              maxLength={120}
              value={requestRentNote}
              onChange={(e) => setRequestRentNote(e.target.value)}
              placeholder={t('deed.rentNotePlaceholder')}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>
      </PropertyActionConfirmModal>
    </>
  );
});
