import {
  Banknote,
  Building2,
  Bus,
  Castle,
  CircleParking,
  Coins,
  Columns3,
  Crown,
  Droplet,
  Factory,
  Flag,
  Gavel,
  Gem,
  Globe,
  GraduationCap,
  Hospital,
  Landmark,
  Lock,
  Mountain,
  Orbit,
  Package,
  Palmtree,
  Plane,
  PlugZap,
  Receipt,
  Rocket,
  Route,
  Shield,
  Ship,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Sun,
  TowerControl,
  TrainFront,
  TramFront,
  TreePine,
  Trees,
  Trophy,
  Umbrella,
  Waves,
  Wheat,
  Wifi,
  Wrench,
  Zap,
  Server,
  Fuel,
  type LucideIcon,
} from 'lucide-react';
import { memo, type ComponentType } from 'react';
import { COLOR_GROUP_META } from '../config/monopolyBoardConfig';
import type { BoardSpaceConfig } from '../types/monopoly';

interface BoardSpaceIllustrationProps {
  space: BoardSpaceConfig;
  size?: number;
  className?: string;
  /** Optional template icon override key (e.g., "beach", "railway", "island", "mountain", "castle", "rocket"). */
  iconOverride?: string;
  /** When true, applies light/dark adaptive icon colors for surfaces that switch themes (like board tiles). */
  darkAdaptive?: boolean;
}

type SvgIconLike = LucideIcon | ComponentType<{ size?: number; strokeWidth?: number; className?: string; style?: React.CSSProperties; 'aria-hidden'?: boolean | 'true' | 'false' }>;

/** Crisp inline SVG suspension/arch bridge icon matching Lucide stroke conventions. */
function BridgeIcon({
  size = 22,
  strokeWidth = 1.75,
  className,
  style,
  'aria-hidden': ariaHidden = true,
}: {
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: React.CSSProperties;
  'aria-hidden'?: boolean | 'true' | 'false';
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={ariaHidden}
      className={className}
      style={style}
    >
      <path d="M2 16h20" />
      <path d="M6 16V7" />
      <path d="M18 16V7" />
      <path d="M2 13c2.5-1.5 4-4 4-6 1.8 4 4.2 6 6 6s4.2-2 6-6c0 2 1.5 4.5 4 6" />
      <path d="M10 13v3" />
      <path d="M14 13v3" />
    </svg>
  );
}

const FLAGSHIP_LANDMARK_IDS = new Set([
  'space_01_tokyo',
  'space_09_sydney',
  'space_13_mumbai',
  'space_16_cairo',
  'space_19_athens',
  'space_21_rome',
  'space_23_madrid',
  'space_24_paris',
  'space_26_berlin',
  'space_27_moscow',
  'space_29_london',
  'space_32_washington',
  'space_34_new_york',
  'space_37_mexico',
  'space_39_rio_de_janeiro',
]);

const DARK_ADAPTIVE_GROUP_TEXT: Record<string, string> = {
  brown: 'text-[#8B5536] dark:text-[#D4A383]',
  light_blue: 'text-[#0284C7] dark:text-[#38BDF8]',
  pink: 'text-[#9333EA] dark:text-[#C084FC]',
  orange: 'text-[#EA580C] dark:text-[#FB923C]',
  red: 'text-[#DC2626] dark:text-[#F87171]',
  yellow: 'text-[#B45309] dark:text-[#FACC15]',
  green: 'text-[#15803D] dark:text-[#4ADE80]',
  dark_blue: 'text-[#1D4ED8] dark:text-[#60A5FA]',
  railroad: 'text-slate-700 dark:text-slate-200',
  utility: 'text-teal-600 dark:text-teal-400',
};

const GROUP_TINTABLE_ICONS = new Set([
  'city',
  'building',
  'landmark',
  'beach',
  'park',
  'mountain',
  'island',
  'forest',
  'lake',
  'castle',
  'tower',
  'palace',
  'temple',
  'stadium',
  'mall',
  'market',
  'museum',
  'university',
  'hospital',
  'factory',
  'farm',
  'space',
  'planet',
]);

const ICON_KEY_MAP: Record<string, { Icon: SvgIconLike; defaultClass: string; adaptiveClass: string }> = {
  // Places & Nature
  city: { Icon: Building2, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  building: { Icon: Building2, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  landmark: { Icon: Landmark, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  beach: { Icon: Umbrella, defaultClass: 'text-cyan-600', adaptiveClass: 'text-cyan-600 dark:text-cyan-400' },
  park: { Icon: Trees, defaultClass: 'text-emerald-600', adaptiveClass: 'text-emerald-600 dark:text-emerald-400' },
  mountain: { Icon: Mountain, defaultClass: 'text-stone-600', adaptiveClass: 'text-stone-600 dark:text-stone-300' },
  island: { Icon: Palmtree, defaultClass: 'text-teal-600', adaptiveClass: 'text-teal-600 dark:text-teal-400' },
  forest: { Icon: TreePine, defaultClass: 'text-emerald-700', adaptiveClass: 'text-emerald-700 dark:text-emerald-400' },
  lake: { Icon: Waves, defaultClass: 'text-sky-600', adaptiveClass: 'text-sky-600 dark:text-sky-400' },
  castle: { Icon: Castle, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  tower: { Icon: TowerControl, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  palace: { Icon: Crown, defaultClass: 'text-amber-600', adaptiveClass: 'text-amber-600 dark:text-amber-400' },
  temple: { Icon: Landmark, defaultClass: 'text-amber-700', adaptiveClass: 'text-amber-700 dark:text-amber-300' },
  stadium: { Icon: Trophy, defaultClass: 'text-amber-600', adaptiveClass: 'text-amber-600 dark:text-amber-400' },
  mall: { Icon: ShoppingBag, defaultClass: 'text-pink-600', adaptiveClass: 'text-pink-600 dark:text-pink-400' },
  market: { Icon: Store, defaultClass: 'text-orange-600', adaptiveClass: 'text-orange-600 dark:text-orange-400' },
  museum: { Icon: Columns3, defaultClass: 'text-stone-700', adaptiveClass: 'text-stone-700 dark:text-stone-300' },
  university: { Icon: GraduationCap, defaultClass: 'text-indigo-600', adaptiveClass: 'text-indigo-600 dark:text-indigo-400' },
  hospital: { Icon: Hospital, defaultClass: 'text-rose-600', adaptiveClass: 'text-rose-600 dark:text-rose-400' },
  factory: { Icon: Factory, defaultClass: 'text-slate-600', adaptiveClass: 'text-slate-600 dark:text-slate-300' },
  farm: { Icon: Wheat, defaultClass: 'text-amber-600', adaptiveClass: 'text-amber-600 dark:text-amber-400' },
  space: { Icon: Orbit, defaultClass: 'text-violet-600', adaptiveClass: 'text-violet-600 dark:text-violet-400' },
  planet: { Icon: Globe, defaultClass: 'text-indigo-600', adaptiveClass: 'text-indigo-600 dark:text-indigo-400' },

  // Transport & Travel
  airport: { Icon: Plane, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  railway: { Icon: TrainFront, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  train: { Icon: TrainFront, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  port: { Icon: Ship, defaultClass: 'text-blue-700', adaptiveClass: 'text-blue-700 dark:text-blue-400' },
  ship: { Icon: Ship, defaultClass: 'text-blue-700', adaptiveClass: 'text-blue-700 dark:text-blue-400' },
  bridge: { Icon: BridgeIcon, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  highway: { Icon: Route, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  rocket: { Icon: Rocket, defaultClass: 'text-orange-600', adaptiveClass: 'text-orange-600 dark:text-orange-400' },
  bus: { Icon: Bus, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  subway: { Icon: TramFront, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },

  // Utilities & Tech
  electric: { Icon: Zap, defaultClass: 'text-amber-500', adaptiveClass: 'text-amber-500 dark:text-amber-400' },
  zap: { Icon: Zap, defaultClass: 'text-amber-500', adaptiveClass: 'text-amber-500 dark:text-amber-400' },
  water: { Icon: Droplet, defaultClass: 'text-sky-600', adaptiveClass: 'text-sky-600 dark:text-sky-400' },
  droplet: { Icon: Droplet, defaultClass: 'text-sky-600', adaptiveClass: 'text-sky-600 dark:text-sky-400' },
  utility: { Icon: Wrench, defaultClass: 'text-teal-600', adaptiveClass: 'text-teal-600 dark:text-teal-400' },
  wifi: { Icon: Wifi, defaultClass: 'text-sky-600', adaptiveClass: 'text-sky-600 dark:text-sky-400' },
  server: { Icon: Server, defaultClass: 'text-slate-700', adaptiveClass: 'text-slate-700 dark:text-slate-200' },
  solar: { Icon: Sun, defaultClass: 'text-amber-500', adaptiveClass: 'text-amber-500 dark:text-amber-400' },
  factory_power: { Icon: PlugZap, defaultClass: 'text-amber-600', adaptiveClass: 'text-amber-600 dark:text-amber-400' },
  fuel: { Icon: Fuel, defaultClass: 'text-rose-600', adaptiveClass: 'text-rose-600 dark:text-rose-400' },

  // Special & Corners
  tax: { Icon: Receipt, defaultClass: 'text-rose-600', adaptiveClass: 'text-rose-600 dark:text-rose-400' },
  chance: { Icon: Sparkles, defaultClass: 'text-amber-600', adaptiveClass: 'text-amber-600 dark:text-amber-400' },
  chest: { Icon: Package, defaultClass: 'text-sky-600', adaptiveClass: 'text-sky-600 dark:text-sky-400' },
  go: { Icon: Flag, defaultClass: 'text-emerald-600', adaptiveClass: 'text-emerald-600 dark:text-emerald-400' },
  jail: { Icon: Lock, defaultClass: 'text-amber-700', adaptiveClass: 'text-amber-700 dark:text-amber-300' },
  go_to_jail: { Icon: Gavel, defaultClass: 'text-rose-600', adaptiveClass: 'text-rose-600 dark:text-rose-400' },
  free_parking: { Icon: CircleParking, defaultClass: 'text-rose-600', adaptiveClass: 'text-rose-600 dark:text-rose-400' },
  bank: { Icon: Banknote, defaultClass: 'text-emerald-700', adaptiveClass: 'text-emerald-700 dark:text-emerald-400' },
  diamond: { Icon: Gem, defaultClass: 'text-cyan-600', adaptiveClass: 'text-cyan-600 dark:text-cyan-400' },
  crown: { Icon: Crown, defaultClass: 'text-amber-600', adaptiveClass: 'text-amber-600 dark:text-amber-400' },
  shield: { Icon: Shield, defaultClass: 'text-indigo-600', adaptiveClass: 'text-indigo-600 dark:text-indigo-400' },
  star: { Icon: Star, defaultClass: 'text-amber-500', adaptiveClass: 'text-amber-500 dark:text-amber-400' },
};

export const BoardSpaceIllustration = memo(function BoardSpaceIllustration({
  space,
  size = 22,
  className = '',
  iconOverride,
  darkAdaptive = false,
}: BoardSpaceIllustrationProps) {
  const strokeWidth = 1.75;
  const baseClass = `shrink-0 ${className}`;

  const normalizedKey = iconOverride?.trim().toLowerCase().replace(/-/g, '_');
  if (normalizedKey && normalizedKey in ICON_KEY_MAP) {
    const entry = ICON_KEY_MAP[normalizedKey];
    const OverrideIcon = entry.Icon;
    const groupKey = space.colorGroup;
    // Tint property tiles with their color group when using Places & Nature icons
    if (space.type === 'property' && GROUP_TINTABLE_ICONS.has(normalizedKey) && groupKey) {
      if (darkAdaptive && DARK_ADAPTIVE_GROUP_TEXT[groupKey]) {
        return (
          <OverrideIcon
            size={size}
            strokeWidth={1.65}
            aria-hidden="true"
            className={`${baseClass} ${DARK_ADAPTIVE_GROUP_TEXT[groupKey]} opacity-90`}
          />
        );
      }
      const fallbackColor =
        COLOR_GROUP_META[groupKey]
          ? groupKey === 'yellow'
            ? '#B45309'
            : COLOR_GROUP_META[groupKey].hex
          : '#475569';
      return (
        <OverrideIcon
          size={size}
          strokeWidth={1.65}
          aria-hidden="true"
          style={{ color: fallbackColor }}
          className={baseClass}
        />
      );
    }

    return (
      <OverrideIcon
        size={size}
        strokeWidth={strokeWidth}
        aria-hidden="true"
        className={`${baseClass} ${darkAdaptive ? entry.adaptiveClass : entry.defaultClass}`}
      />
    );
  }

  switch (space.type) {
    case 'corner_go':
      return (
        <Flag
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-emerald-600 dark:text-emerald-400' : 'text-emerald-600'
          }`}
        />
      );

    case 'corner_jail':
      return (
        <Lock
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-amber-700 dark:text-amber-300' : 'text-amber-700'
          }`}
        />
      );

    case 'corner_free_parking':
      return (
        <CircleParking
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-rose-600 dark:text-rose-400' : 'text-rose-600'
          }`}
        />
      );

    case 'corner_go_to_jail':
      return (
        <Gavel
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-rose-600 dark:text-rose-400' : 'text-rose-600'
          }`}
        />
      );

    case 'chance':
      return (
        <Sparkles
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-amber-600 dark:text-amber-400' : 'text-amber-600'
          }`}
        />
      );

    case 'community_chest':
      return (
        <Package
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-sky-600 dark:text-sky-400' : 'text-sky-600'
          }`}
        />
      );

    case 'railroad':
      return (
        <Plane
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-slate-700 dark:text-slate-200' : 'text-slate-700'
          }`}
        />
      );

    case 'utility':
      return space.icon === 'water' ? (
        <Droplet
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-sky-600 dark:text-sky-400' : 'text-sky-600'
          }`}
        />
      ) : (
        <Zap
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-amber-500 dark:text-amber-400' : 'text-amber-500'
          }`}
        />
      );

    case 'tax':
      return space.icon === 'diamond' ? (
        <Coins
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-amber-600 dark:text-amber-400' : 'text-amber-600'
          }`}
        />
      ) : (
        <Receipt
          size={size}
          strokeWidth={strokeWidth}
          aria-hidden="true"
          className={`${baseClass} ${
            darkAdaptive ? 'text-rose-600 dark:text-rose-400' : 'text-rose-600'
          }`}
        />
      );

    case 'property':
    default: {
      const Icon = FLAGSHIP_LANDMARK_IDS.has(space.id) ? Landmark : Building2;
      const groupKey = space.colorGroup;
      if (darkAdaptive && groupKey && DARK_ADAPTIVE_GROUP_TEXT[groupKey]) {
        return (
          <Icon
            size={size}
            strokeWidth={1.6}
            aria-hidden="true"
            className={`${baseClass} ${DARK_ADAPTIVE_GROUP_TEXT[groupKey]} opacity-85`}
          />
        );
      }
      const fallbackColor =
        groupKey && COLOR_GROUP_META[groupKey]
          ? groupKey === 'yellow'
            ? '#B45309'
            : COLOR_GROUP_META[groupKey].hex
          : '#475569';
      return (
        <Icon
          size={size}
          strokeWidth={1.65}
          aria-hidden="true"
          style={{ color: fallbackColor }}
          className={baseClass}
        />
      );
    }
  }
});
