import {
  ArrowRightLeft,
  Building2,
  Check,
  Edit3,
  Home,
  Landmark,
  Lock,
  Plane,
  Save,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import {
  BANK_TOTAL_HOTELS,
  BANK_TOTAL_HOUSES,
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  doesOwnerHoldFullColorGroup,
  getBankBuildingSupply,
  getColorGroupSpaces,
  getCurrentDeedRent,
  getUnmortgageCost,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import { roomService } from '../firebase/roomService';
import { useAppSelector } from '../store';
import type {
  BoardSpaceConfig,
  BoardSpaceOverride,
  Player,
  PropertyDeedData,
  PropertyOwnershipStatus,
  SpaceConfigStatus,
} from '../types/monopoly';
import { formatMoney } from '../utils/format';
import { BoardSpaceIllustration } from './BoardSpaceIllustration';
import { ModernSelect } from './ModernSelect';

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
}

export function DeedCardModal({
  open,
  onClose,
  space,
  deed,
  override,
  currencySymbol,
  players,
  isBanker,
  allowEdit = false,
}: DeedCardModalProps) {
  const canConfigure = Boolean(isBanker && allowEdit);
  const spaceOverrides = useAppSelector((s) => s.board.spaceOverrides);
  const currentPlayerId = useAppSelector((s) => s.room.currentPlayerId);
  const loans = useAppSelector((s) => s.loans.items);
  const pledgedLoan = useMemo(() => {
    if (!space) return null;
    for (const loan of loans) {
      if (loan.status !== 'active' && loan.status !== 'pending') continue;
      if (Array.isArray(loan.collateralSpaceIndexes) && loan.collateralSpaceIndexes.includes(space.index)) {
        return {
          lenderName: loan.lenderId === 'BANK' ? 'Bank' : loan.lenderName,
          status: loan.status,
        };
      }
    }
    return null;
  }, [loans, space]);
  const isPledged = Boolean(pledgedLoan);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [buyingBuilding, setBuyingBuilding] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Building sell / transfer dialog state
  const [sellBuildingMode, setSellBuildingMode] = useState<'none' | 'bank' | 'player'>('none');
  const [hotelBankMode, setHotelBankMode] = useState<'downgrade_to_4_houses' | 'sell_all_buildings'>('downgrade_to_4_houses');
  const [buildingTargetPlayerId, setBuildingTargetPlayerId] = useState<string>('');
  const [buildingTargetSpaceIdx, setBuildingTargetSpaceIdx] = useState<number | null>(null);

  // Property deed action confirmation state
  const [deedActionMode, setDeedActionMode] = useState<'none' | 'mortgage' | 'sell_bank' | 'transfer'>('none');
  const [deedTransferTargetId, setDeedTransferTargetId] = useState<string>('');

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
    setSellBuildingMode('none');
    setDeedActionMode('none');
    setBuildingTargetPlayerId('');
    setBuildingTargetSpaceIdx(null);
    setDeedTransferTargetId('');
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

  const ownedSameGroupCount = useMemo(() => {
    if (!deed || !deed.ownerId) return 0;
    let count = 0;
    for (const s of MONOPOLY_GLOBAL_SPACES) {
      const d = resolveSpaceDeed(s, spaceOverrides[s.index]);
      if (d && d.colorGroup === deed.colorGroup && d.ownerId === deed.ownerId && d.ownershipStatus === 'owned') {
        count += 1;
      }
    }
    return count;
  }, [deed, spaceOverrides]);

  const bankSupply = useMemo(
    () => getBankBuildingSupply(spaceOverrides),
    [spaceOverrides]
  );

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
  const isPlaceholder = deed ? deed.configStatus === 'placeholder' : (override?.configStatus ?? space.configStatus) === 'placeholder';
  const isAirport = deed?.colorGroup === 'railroad';
  const isUtility = deed?.colorGroup === 'utility';
  const isCityProperty = Boolean(deed && space.type === 'property');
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
  const nextHouseTarget =
    deed && !deed.hasHotel && deed.houses < 4 ? deed.houses + 1 : null;
  const nextIsHotel = Boolean(deed && !deed.hasHotel && deed.houses === 4);
  const hasAnyBuildings = Boolean(deed && (deed.hasHotel || deed.houses > 0));

  const formatFieldValue = (val: number) => {
    if (isPlaceholder && val === 0) {
      return 'Placeholder';
    }
    return formatMoney(val, currencySymbol);
  };

  const handleBuyBuilding = async () => {
    if (!canOwnerBuild || buyingBuilding) return;
    setBuyingBuilding(true);
    try {
      await roomService.buyPropertyBuilding(space.index);
    } finally {
      setBuyingBuilding(false);
    }
  };

  const openSellBuildingChooser = () => {
    if (!deed || !isCurrentOwner || (!deed.hasHotel && deed.houses <= 0)) return;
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

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={deed ? `${deed.propertyName} Title Deed` : space.name}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            {/* Header Color Band */}
            <div
              style={
                groupMeta
                  ? { backgroundColor: groupMeta.hex, color: groupMeta.headerText }
                  : undefined
              }
              className={`px-5 py-4 flex items-start justify-between gap-3 ${
                groupMeta ? '' : 'bg-slate-900 dark:bg-slate-800 text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-12 h-12 rounded-xl bg-white/95 text-slate-900 inline-flex items-center justify-center shadow-sm shrink-0">
                  <BoardSpaceIllustration space={space} size={34} />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest opacity-85 truncate">
                    {deed
                      ? `Title Deed · ${groupMeta?.label || deed.colorGroup}`
                      : `Space #${space.index} · ${space.type.replace(/_/g, ' ')}`}
                  </p>
                  <h2 className="font-display text-2xl font-extrabold tracking-tight mt-0.5 truncate">
                    {deed ? deed.propertyName : override?.name || space.name}
                  </h2>
                  {space.subtitle && (
                    <p className="text-xs opacity-85 mt-0.5">{space.subtitle}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl bg-black/15 hover:bg-black/25 transition-colors shrink-0"
                aria-label="Close deed card"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {isPlaceholder && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <ShieldAlert size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <span className="font-bold">Configurable Placeholder Values:</span>{' '}
                    Official Monopoly Global Edition prices and rents are not hardcoded yet.
                    {canConfigure
                      ? ' Use Edit Deed below to configure them.'
                      : ' The Banker can update these values in Settings.'}
                  </div>
                </div>
              )}

              {!(canConfigure && editing) ? (
                deed ? (
                  <div className="space-y-4">
                    {/* Ownership & Status */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                          Current Owner
                        </p>
                        <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1.5 truncate">
                          <UserCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                          {deed.ownerName || 'Unowned (Bank)'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                          {isAirport || isUtility ? 'Ownership Status' : 'Status & Buildings'}
                        </p>
                        <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 mt-1 capitalize">
                          {deed.ownershipStatus}
                          {!isAirport && !isUtility && deed.ownershipStatus === 'owned' && deed.hasHotel
                            ? ' · Hotel'
                            : !isAirport && !isUtility && deed.ownershipStatus === 'owned' && deed.houses > 0
                              ? ` · ${deed.houses} ${deed.houses === 1 ? 'House' : 'Houses'}`
                              : (isAirport || isUtility) && deed.ownershipStatus === 'owned' && ownedSameGroupCount > 0
                                ? ` · ${ownedSameGroupCount} owned`
                                : ''}
                        </p>
                        {deed.ownershipStatus === 'owned' && (
                          <p className="text-[11px] font-num font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {isUtility
                              ? `Active Rent: ${ownedSameGroupCount >= 2 ? '100×' : '40×'} Dice`
                              : `Active Rent: ${formatFieldValue(
                                  getCurrentDeedRent(deed, ownedSameGroupCount, ownsFullGroup)
                                )}`}
                            {ownsFullGroup && !deed.hasHotel && deed.houses === 0 && (
                              <span className="ml-1 text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">
                                (2× Full Set)
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Price & Mortgage */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                          Purchase Price
                        </p>
                        <p className="font-num font-bold text-lg text-slate-900 dark:text-slate-100 mt-0.5">
                          {formatFieldValue(deed.purchasePrice)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                          Mortgage Value
                        </p>
                        <p className="font-num font-bold text-lg text-slate-900 dark:text-slate-100 mt-0.5">
                          {formatFieldValue(deed.mortgageValue)}
                        </p>
                      </div>
                    </div>

                    {/* Rent Schedule */}
                    {isAirport ? (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                        {[
                          { label: 'If 1 Airport Owned', val: deed.baseRent, active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 1 },
                          { label: 'If 2 Airports Owned', val: deed.rent1House, active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 2 },
                          { label: 'If 3 Airports Owned', val: deed.rent2Houses, active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 3 },
                          { label: 'If 4 Airports Owned', val: deed.rent3Houses, active: deed.ownershipStatus === 'owned' && ownedSameGroupCount >= 4 },
                        ].map((row) => (
                          <div
                            key={row.label}
                            className={`px-3.5 py-2.5 flex items-center justify-between text-sm ${
                              row.active
                                ? 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-bold'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2">
                              <Plane size={14} className="text-slate-400 shrink-0" />
                              {row.label}
                              {row.active && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-600 text-white">
                                  Active
                                </span>
                              )}
                            </span>
                            <span className="font-num font-semibold">
                              {formatFieldValue(row.val)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : isUtility ? (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                        {[
                          {
                            label: 'If 1 Utility Owned',
                            val: `${deed.baseRent || 40}× Dice Roll`,
                            active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 1,
                          },
                          {
                            label: 'If Both Utilities Owned',
                            val: `${deed.rent1House || 100}× Dice Roll`,
                            active: deed.ownershipStatus === 'owned' && ownedSameGroupCount >= 2,
                          },
                        ].map((row) => (
                          <div
                            key={row.label}
                            className={`px-3.5 py-3 flex items-center justify-between text-sm ${
                              row.active
                                ? 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-bold'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2">
                              <Zap size={14} className="text-amber-500 shrink-0" />
                              {row.label}
                              {row.active && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-600 text-white">
                                  Active
                                </span>
                              )}
                            </span>
                            <span className="font-num font-semibold">{row.val}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        {/* Color-Set Monopoly & Bank Supply Bar */}
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            {ownsFullGroup ? (
                              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                Full {groupMeta?.label} Set Owned ({ownedSameGroupCount}/{groupTotalCount})
                              </span>
                            ) : (
                              <span className="text-slate-600 dark:text-slate-300 font-medium">
                                {deed.ownerId
                                  ? `${deed.ownerName || 'Owner'} holds ${ownedSameGroupCount}/${groupTotalCount} ${groupMeta?.label || ''} properties`
                                  : `Own all ${groupTotalCount} ${groupMeta?.label || ''} properties to double rent & build`}
                              </span>
                            )}
                            {ownsFullGroup && !deed.hasHotel && deed.houses === 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase">
                                Base Rent 2×
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                            <span className="inline-flex items-center gap-1">
                              <Home size={12} className="text-emerald-600 dark:text-emerald-400" />
                              Bank Houses:{' '}
                              <strong className="font-num text-slate-800 dark:text-slate-200">
                                {bankSupply.remainingHouses}/{BANK_TOTAL_HOUSES}
                              </strong>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Building2 size={12} className="text-rose-600 dark:text-rose-400" />
                              Bank Hotels:{' '}
                              <strong className="font-num text-slate-800 dark:text-slate-200">
                                {bankSupply.remainingHotels}/{BANK_TOTAL_HOTELS}
                              </strong>
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                          {[
                            {
                              label: 'Base Rent',
                              sublabel: ownsFullGroup ? '2× Full color set' : undefined,
                              val: ownsFullGroup ? deed.baseRent * 2 : deed.baseRent,
                              originalVal: ownsFullGroup ? deed.baseRent : undefined,
                              active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 0,
                              targetHouse: null as number | null,
                              targetHotel: false,
                            },
                            {
                              label: 'With 1 House',
                              sublabel: undefined,
                              val: deed.rent1House,
                              originalVal: undefined,
                              active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 1,
                              targetHouse: 1,
                              targetHotel: false,
                            },
                            {
                              label: 'With 2 Houses',
                              sublabel: undefined,
                              val: deed.rent2Houses,
                              originalVal: undefined,
                              active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 2,
                              targetHouse: 2,
                              targetHotel: false,
                            },
                            {
                              label: 'With 3 Houses',
                              sublabel: undefined,
                              val: deed.rent3Houses,
                              originalVal: undefined,
                              active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 3,
                              targetHouse: 3,
                              targetHotel: false,
                            },
                            {
                              label: 'With 4 Houses',
                              sublabel: undefined,
                              val: deed.rent4Houses,
                              originalVal: undefined,
                              active: deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 4,
                              targetHouse: 4,
                              targetHotel: false,
                            },
                            {
                              label: 'With a Hotel',
                              sublabel:
                                canOwnerBuild && nextIsHotel
                                  ? 'Returns 4 houses to Bank'
                                  : undefined,
                              val: deed.rentHotel,
                              originalVal: undefined,
                              active: deed.ownershipStatus === 'owned' && deed.hasHotel,
                              targetHouse: null,
                              targetHotel: true,
                            },
                          ].map((row) => {
                            const showBuyHouse =
                              canOwnerBuild &&
                              row.targetHouse !== null &&
                              nextHouseTarget === row.targetHouse;
                            const showBuyHotel =
                              canOwnerBuild && row.targetHotel && nextIsHotel;
                            const showBuyBtn = showBuyHouse || showBuyHotel;

                            const showSellHouse =
                              isCurrentOwner &&
                              !deed.hasHotel &&
                              deed.houses > 0 &&
                              row.targetHouse === deed.houses;
                            const showSellHotel =
                              isCurrentOwner && deed.hasHotel && row.targetHotel;
                            const showSellBtn = showSellHouse || showSellHotel;

                            const buyCost = showBuyHotel ? deed.hotelCost : deed.houseCost;
                            const hasSupply = showBuyHotel
                              ? bankSupply.remainingHotels > 0
                              : bankSupply.remainingHouses > 0;
                            const hasCash = currentPlayerBalance >= buyCost;
                            const buyDisabled = buyingBuilding || actionBusy || !hasSupply || !hasCash;

                            return (
                              <div
                                key={row.label}
                                className={`px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm ${
                                  row.active
                                    ? 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-bold'
                                    : 'text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="inline-flex items-center gap-2 flex-wrap">
                                    <span>{row.label}</span>
                                    {row.active && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-600 text-white">
                                        Active
                                      </span>
                                    )}
                                  </div>
                                  {row.sublabel && (
                                    <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                                      {row.sublabel}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {showBuyBtn && (
                                    <motion.button
                                      whileTap={{ scale: 0.96 }}
                                      type="button"
                                      disabled={buyDisabled}
                                      onClick={() => void handleBuyBuilding()}
                                      className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                                        showBuyHotel
                                          ? 'bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white'
                                          : 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white'
                                      }`}
                                    >
                                      {buyingBuilding
                                        ? 'Buying...'
                                        : !hasSupply
                                          ? showBuyHotel
                                            ? '0 Hotels'
                                            : '0 Houses'
                                          : !hasCash
                                            ? `Need ${formatFieldValue(buyCost)}`
                                            : showBuyHotel
                                              ? `Buy Hotel · ${formatFieldValue(buyCost)}`
                                              : `Buy · ${formatFieldValue(buyCost)}`}
                                    </motion.button>
                                  )}

                                  {showSellBtn && (
                                    <motion.button
                                      whileTap={{ scale: 0.96 }}
                                      type="button"
                                      disabled={actionBusy || buyingBuilding}
                                      onClick={openSellBuildingChooser}
                                      className="min-h-[30px] px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-[11px] font-bold transition-colors whitespace-nowrap"
                                    >
                                      Sell
                                    </motion.button>
                                  )}

                                  <div className="text-right">
                                    {row.originalVal !== undefined && (
                                      <span className="font-num text-[11px] line-through opacity-55 mr-1.5">
                                        {formatFieldValue(row.originalVal)}
                                      </span>
                                    )}
                                    <span className="font-num font-semibold">
                                      {formatFieldValue(row.val)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Sell House / Hotel Confirmation Panel */}
                        <AnimatePresence>
                          {sellBuildingMode !== 'none' && isCurrentOwner && (deed.hasHotel || deed.houses > 0) && (
                            <motion.div
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={{ duration: 0.16 }}
                              className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/35 p-3.5 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                                  Sell {deed.hasHotel ? 'Hotel' : '1 House'}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setSellBuildingMode('none')}
                                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                                >
                                  Cancel
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
                                <button
                                  type="button"
                                  onClick={() => setSellBuildingMode('bank')}
                                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                                    sellBuildingMode === 'bank'
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  Sell to Bank
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSellBuildingMode('player')}
                                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                                    sellBuildingMode === 'player'
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  Send to Player
                                </button>
                              </div>

                              {sellBuildingMode === 'bank' ? (
                                <div className="space-y-2.5 text-xs">
                                  {!deed.hasHotel ? (
                                    <p className="text-slate-700 dark:text-slate-200">
                                      Bank pays half of house cost:{' '}
                                      <strong className="font-num text-emerald-700 dark:text-emerald-300">
                                        +{formatMoney(Math.round(deed.houseCost / 2), currencySymbol)}
                                      </strong>
                                      . Returns 1 house to the Bank.
                                    </p>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <button
                                        type="button"
                                        disabled={bankSupply.remainingHouses < 4}
                                        onClick={() => setHotelBankMode('downgrade_to_4_houses')}
                                        className={`w-full p-2.5 rounded-xl border text-left transition-colors disabled:opacity-50 ${
                                          hotelBankMode === 'downgrade_to_4_houses'
                                            ? 'border-emerald-500 bg-white dark:bg-slate-900'
                                            : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50'
                                        }`}
                                      >
                                        <p className="font-bold text-slate-900 dark:text-slate-100">
                                          Downgrade Hotel → 4 Houses (+
                                          {formatMoney(Math.round(deed.hotelCost / 2), currencySymbol)})
                                        </p>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                          {bankSupply.remainingHouses >= 4
                                            ? 'Returns Hotel to Bank and places 4 houses here.'
                                            : `Need 4 houses in Bank (${bankSupply.remainingHouses} available).`}
                                        </p>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => setHotelBankMode('sell_all_buildings')}
                                        className={`w-full p-2.5 rounded-xl border text-left transition-colors ${
                                          hotelBankMode === 'sell_all_buildings'
                                            ? 'border-emerald-500 bg-white dark:bg-slate-900'
                                            : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50'
                                        }`}
                                      >
                                        <p className="font-bold text-slate-900 dark:text-slate-100">
                                          Sell Hotel &amp; All 4 Houses (+
                                          {formatMoney(
                                            Math.round((deed.houseCost * 4 + deed.hotelCost) / 2),
                                            currencySymbol
                                          )}
                                          )
                                        </p>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                          Returns Hotel to Bank and leaves 0 buildings.
                                        </p>
                                      </button>
                                    </div>
                                  )}

                                  <button
                                    type="button"
                                    disabled={
                                      actionBusy ||
                                      (deed.hasHotel &&
                                        hotelBankMode === 'downgrade_to_4_houses' &&
                                        bankSupply.remainingHouses < 4)
                                    }
                                    onClick={() => void handleConfirmSellBuilding()}
                                    className="w-full min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                                  >
                                    <Check size={14} />
                                    {actionBusy ? 'Selling...' : 'Confirm Sell to Bank'}
                                  </button>
                                </div>
                              ) : (
                                <div className="space-y-2.5 text-xs">
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                    Collect agreed money separately, then choose the player and property to receive this{' '}
                                    {deed.hasHotel ? 'hotel' : 'house'}.
                                  </p>

                                  {otherActivePlayers.length === 0 ? (
                                    <p className="text-amber-800 dark:text-amber-300 font-semibold">
                                      No other active players in the room.
                                    </p>
                                  ) : (
                                    <>
                                      <div className="space-y-1">
                                        <span className="block font-semibold text-slate-700 dark:text-slate-200">
                                          Recipient Player
                                        </span>
                                        <ModernSelect
                                          size="sm"
                                          accent="amber"
                                          sheetTitle="Recipient Player"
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
                                          Destination Property
                                        </span>
                                        {eligibleBuildingDestSpaces.length === 0 ? (
                                          <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                                            That player has no eligible unmortgaged property to receive a{' '}
                                            {deed.hasHotel ? 'hotel' : 'house'}.
                                          </p>
                                        ) : (
                                          <ModernSelect
                                            size="sm"
                                            accent="amber"
                                            sheetTitle="Destination Property"
                                            searchPlaceholder="Search properties..."
                                            value={
                                              buildingTargetSpaceIdx !== null
                                                ? String(buildingTargetSpaceIdx)
                                                : ''
                                            }
                                            onChange={(val) =>
                                              setBuildingTargetSpaceIdx(Number(val))
                                            }
                                            options={eligibleBuildingDestSpaces.map((item) => ({
                                              value: String(item.space.index),
                                              label: item.deed.propertyName,
                                              sublabel:
                                                item.deed.houses > 0
                                                  ? `${item.deed.houses} ${item.deed.houses === 1 ? 'house' : 'houses'} built`
                                                  : 'No houses yet',
                                              icon: (
                                                <span
                                                  className="w-3 h-3 rounded-full ring-1 ring-black/10 shrink-0"
                                                  style={{
                                                    backgroundColor:
                                                      COLOR_GROUP_META[item.deed.colorGroup].hex,
                                                  }}
                                                />
                                              ),
                                            }))}
                                          />
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        disabled={
                                          actionBusy ||
                                          !buildingTargetPlayerId ||
                                          buildingTargetSpaceIdx === null
                                        }
                                        onClick={() => void handleConfirmSellBuilding()}
                                        className="w-full min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                                      >
                                        <Check size={14} />
                                        {actionBusy
                                          ? 'Sending...'
                                          : `Send ${deed.hasHotel ? 'Hotel' : 'House'} to Player`}
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Building Costs */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2.5">
                            <Home size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <div>
                              <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                                House Cost
                              </p>
                              <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100">
                                {formatFieldValue(deed.houseCost)}
                              </p>
                            </div>
                          </div>
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2.5">
                            <Building2 size={16} className="text-rose-600 dark:text-rose-400 shrink-0" />
                            <div>
                              <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                                Hotel Cost
                              </p>
                              <p className="font-num font-bold text-sm text-slate-900 dark:text-slate-100">
                                {formatFieldValue(deed.hotelCost)}
                              </p>
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Owner Deed Actions (Mortgage / Sell to Bank / Transfer Deed) */}
                    {isDeedOwner && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Manage Your Deed
                          </span>
                          {hasAnyBuildings && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              Sell houses/hotels first
                            </span>
                          )}
                        </div>

                        {pledgedLoan && (
                          <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                            <Lock size={12} className="shrink-0 mt-0.5" />
                            <span>
                              Pledged to {pledgedLoan.lenderName} loan ({pledgedLoan.status}). Locked from sell/transfer — you still earn full rent until default.
                            </span>
                          </p>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            disabled={actionBusy || hasAnyBuildings}
                            onClick={() => {
                              setSellBuildingMode('none');
                              setDeedActionMode('mortgage');
                            }}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <ShieldCheck size={14} className="text-amber-600 dark:text-amber-400" />
                            {deed.ownershipStatus === 'mortgaged' ? 'Unmortgage' : 'Mortgage'}
                          </button>

                          <button
                            type="button"
                            disabled={actionBusy || hasAnyBuildings || isPledged}
                            onClick={() => {
                              setSellBuildingMode('none');
                              setDeedActionMode('sell_bank');
                            }}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Landmark size={14} className="text-emerald-600 dark:text-emerald-400" />
                            Sell to Bank
                          </button>

                          <button
                            type="button"
                            disabled={actionBusy || hasAnyBuildings || isPledged || otherActivePlayers.length === 0}
                            onClick={() => {
                              setSellBuildingMode('none');
                              setDeedTransferTargetId(otherActivePlayers[0]?.id || '');
                              setDeedActionMode('transfer');
                            }}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <ArrowRightLeft size={14} className="text-blue-600 dark:text-blue-400" />
                            Transfer
                          </button>
                        </div>

                        <AnimatePresence>
                          {deedActionMode !== 'none' && (
                            <motion.div
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={{ duration: 0.16 }}
                              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2.5 text-xs"
                            >
                              {deedActionMode === 'mortgage' && (() => {
                                const unmortgageCost = getUnmortgageCost(deed.mortgageValue);
                                const unmortgageInterest = Math.max(0, unmortgageCost - deed.mortgageValue);
                                return (
                                  <>
                                    <p className="font-bold text-slate-900 dark:text-slate-100">
                                      {deed.ownershipStatus === 'mortgaged'
                                        ? `Confirm Unmortgage ${deed.propertyName}?`
                                        : `Confirm Mortgage ${deed.propertyName}?`}
                                    </p>
                                    <p className="text-slate-600 dark:text-slate-300 font-num tabular-nums">
                                      {deed.ownershipStatus === 'mortgaged'
                                        ? `Pay ${formatMoney(unmortgageCost, currencySymbol)} (${formatMoney(deed.mortgageValue, currencySymbol)} + ${formatMoney(unmortgageInterest, currencySymbol)} 10% interest) to the Bank to restore rent collection.`
                                        : `Receive ${formatMoney(deed.mortgageValue, currencySymbol)} from the Bank. Rent is disabled while mortgaged.`}
                                    </p>
                                  </>
                                );
                              })()}

                              {deedActionMode === 'sell_bank' && (
                                <>
                                  <p className="font-bold text-slate-900 dark:text-slate-100">
                                    Confirm Sell {deed.propertyName} to Bank?
                                  </p>
                                  <p className="text-slate-600 dark:text-slate-300">
                                    {deed.ownershipStatus === 'owned'
                                      ? `Receive ${formatMoney(deed.mortgageValue, currencySymbol)} from the Bank and return the Title Deed to the Bank Stack.`
                                      : 'Return this mortgaged Title Deed to the Bank Stack (no payout since already mortgaged).'}
                                  </p>
                                </>
                              )}

                              {deedActionMode === 'transfer' && (
                                <>
                                  <p className="font-bold text-slate-900 dark:text-slate-100">
                                    Transfer {deed.propertyName} Deed
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Collect cash separately, then choose the player to transfer this Title Deed to.
                                  </p>
                                  <ModernSelect
                                    size="sm"
                                    accent="blue"
                                    sheetTitle="Transfer Deed To"
                                    placeholder="Choose player..."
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
                                </>
                              )}

                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => setDeedActionMode('none')}
                                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    actionBusy ||
                                    (deedActionMode === 'transfer' && !deedTransferTargetId) ||
                                    (deedActionMode === 'mortgage' &&
                                      deed.ownershipStatus === 'mortgaged' &&
                                      currentPlayerBalance < getUnmortgageCost(deed.mortgageValue))
                                  }
                                  onClick={() => void handleConfirmDeedAction()}
                                  className="min-h-[36px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
                                >
                                  <Check size={13} />
                                  {actionBusy ? 'Processing...' : 'Confirm'}
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    <p>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">Space Index:</span>{' '}
                      #{space.index} of 39
                    </p>
                    <p>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">Configuration Status:</span>{' '}
                      {isPlaceholder ? 'Placeholder' : 'Configured'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                      This special board space follows your table rules and can be renamed or marked configured by the Banker in Settings.
                    </p>
                  </div>
                )
              ) : (
                <form onSubmit={handleSave} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Space / Property Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={48}
                      required
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  {deed && (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Purchase Price
                          <input
                            type="number"
                            min={0}
                            value={purchasePrice}
                            onChange={(e) => setPurchasePrice(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Mortgage Value
                          <input
                            type="number"
                            min={0}
                            value={mortgageValue}
                            onChange={(e) => setMortgageValue(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Base Rent
                          <input
                            type="number"
                            min={0}
                            value={baseRent}
                            onChange={(e) => setBaseRent(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          1 House Rent
                          <input
                            type="number"
                            min={0}
                            value={rent1House}
                            onChange={(e) => setRent1House(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          2 Houses Rent
                          <input
                            type="number"
                            min={0}
                            value={rent2Houses}
                            onChange={(e) => setRent2Houses(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          3 Houses Rent
                          <input
                            type="number"
                            min={0}
                            value={rent3Houses}
                            onChange={(e) => setRent3Houses(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          4 Houses Rent
                          <input
                            type="number"
                            min={0}
                            value={rent4Houses}
                            onChange={(e) => setRent4Houses(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Hotel Rent
                          <input
                            type="number"
                            min={0}
                            value={rentHotel}
                            onChange={(e) => setRentHotel(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          House Cost
                          <input
                            type="number"
                            min={0}
                            value={houseCost}
                            onChange={(e) => setHouseCost(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Hotel Cost
                          <input
                            type="number"
                            min={0}
                            value={hotelCost}
                            onChange={(e) => setHotelCost(e.target.value)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-num"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <span className="block">Ownership Status</span>
                          <ModernSelect
                            size="sm"
                            sheetTitle="Ownership Status"
                            value={ownershipStatus}
                            onChange={(val) =>
                              setOwnershipStatus(val as PropertyOwnershipStatus)
                            }
                            options={[
                              { value: 'unowned', label: 'Unowned', sublabel: 'Held by the Bank' },
                              { value: 'owned', label: 'Owned', sublabel: 'Active deed held by player' },
                              { value: 'mortgaged', label: 'Mortgaged', sublabel: 'Flipped; no rent collected' },
                            ]}
                          />
                        </div>
                        <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <span className="block">Owner</span>
                          <ModernSelect
                            size="sm"
                            sheetTitle="Select Owner"
                            searchPlaceholder="Search players..."
                            value={ownerId}
                            disabled={ownershipStatus === 'unowned'}
                            onChange={(val) => setOwnerId(val)}
                            options={[
                              {
                                value: '',
                                label: 'Bank (Unowned)',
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
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                            Houses &amp; Hotel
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
                                  className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors ${
                                    active
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {count === 0 ? 'None' : `${count}H`}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => {
                                setHasHotel(true);
                                setHouses(0);
                              }}
                              className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors ${
                                hasHotel
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              Hotel
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span className="block">Configuration Status</span>
                    <ModernSelect
                      size="sm"
                      sheetTitle="Configuration Status"
                      value={configStatus}
                      onChange={(val) => setConfigStatus(val as SpaceConfigStatus)}
                      options={[
                        {
                          value: 'placeholder',
                          label: 'Placeholder',
                          sublabel: 'Awaiting final values',
                        },
                        {
                          value: 'configured',
                          label: 'Configured',
                          sublabel: 'Official / custom values set',
                        },
                      ]}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2"
                    >
                      <Save size={16} />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {canConfigure && !editing && (
              <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Banker configuration
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Edit3 size={14} />
                  Edit Deed & Values
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
