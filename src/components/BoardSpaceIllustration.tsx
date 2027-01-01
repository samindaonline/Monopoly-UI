import {
  Building2,
  CircleParking,
  Coins,
  Droplet,
  Flag,
  Gavel,
  Landmark,
  Lock,
  Mountain,
  Package,
  Palmtree,
  Plane,
  Receipt,
  Ship,
  Sparkles,
  TrainFront,
  Trees,
  Umbrella,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { memo } from 'react';
import { COLOR_GROUP_META } from '../config/monopolyBoardConfig';
import type { BoardSpaceConfig } from '../types/monopoly';

interface BoardSpaceIllustrationProps {
  space: BoardSpaceConfig;
  size?: number;
  className?: string;
  /** Optional template icon override key (e.g., "beach", "railway", "island", "mountain"). */
  iconOverride?: string;
  /** When true, applies light/dark adaptive icon colors for surfaces that switch themes (like board tiles). */
  darkAdaptive?: boolean;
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

const ICON_KEY_MAP: Record<string, { Icon: LucideIcon; defaultClass: string; adaptiveClass: string }> = {
  city: {
    Icon: Building2,
    defaultClass: 'text-slate-700',
    adaptiveClass: 'text-slate-700 dark:text-slate-200',
  },
  building: {
    Icon: Building2,
    defaultClass: 'text-slate-700',
    adaptiveClass: 'text-slate-700 dark:text-slate-200',
  },
  landmark: {
    Icon: Landmark,
    defaultClass: 'text-slate-700',
    adaptiveClass: 'text-slate-700 dark:text-slate-200',
  },
  beach: {
    Icon: Umbrella,
    defaultClass: 'text-cyan-600',
    adaptiveClass: 'text-cyan-600 dark:text-cyan-400',
  },
  park: {
    Icon: Trees,
    defaultClass: 'text-emerald-600',
    adaptiveClass: 'text-emerald-600 dark:text-emerald-400',
  },
  mountain: {
    Icon: Mountain,
    defaultClass: 'text-stone-600',
    adaptiveClass: 'text-stone-600 dark:text-stone-300',
  },
  island: {
    Icon: Palmtree,
    defaultClass: 'text-teal-600',
    adaptiveClass: 'text-teal-600 dark:text-teal-400',
  },
  airport: {
    Icon: Plane,
    defaultClass: 'text-slate-700',
    adaptiveClass: 'text-slate-700 dark:text-slate-200',
  },
  railway: {
    Icon: TrainFront,
    defaultClass: 'text-slate-700',
    adaptiveClass: 'text-slate-700 dark:text-slate-200',
  },
  train: {
    Icon: TrainFront,
    defaultClass: 'text-slate-700',
    adaptiveClass: 'text-slate-700 dark:text-slate-200',
  },
  port: {
    Icon: Ship,
    defaultClass: 'text-blue-700',
    adaptiveClass: 'text-blue-700 dark:text-blue-400',
  },
  ship: {
    Icon: Ship,
    defaultClass: 'text-blue-700',
    adaptiveClass: 'text-blue-700 dark:text-blue-400',
  },
  electric: {
    Icon: Zap,
    defaultClass: 'text-amber-500',
    adaptiveClass: 'text-amber-500 dark:text-amber-400',
  },
  zap: {
    Icon: Zap,
    defaultClass: 'text-amber-500',
    adaptiveClass: 'text-amber-500 dark:text-amber-400',
  },
  water: {
    Icon: Droplet,
    defaultClass: 'text-sky-600',
    adaptiveClass: 'text-sky-600 dark:text-sky-400',
  },
  droplet: {
    Icon: Droplet,
    defaultClass: 'text-sky-600',
    adaptiveClass: 'text-sky-600 dark:text-sky-400',
  },
  utility: {
    Icon: Wrench,
    defaultClass: 'text-teal-600',
    adaptiveClass: 'text-teal-600 dark:text-teal-400',
  },
  tax: {
    Icon: Receipt,
    defaultClass: 'text-rose-600',
    adaptiveClass: 'text-rose-600 dark:text-rose-400',
  },
  chance: {
    Icon: Sparkles,
    defaultClass: 'text-amber-600',
    adaptiveClass: 'text-amber-600 dark:text-amber-400',
  },
  chest: {
    Icon: Package,
    defaultClass: 'text-sky-600',
    adaptiveClass: 'text-sky-600 dark:text-sky-400',
  },
  go: {
    Icon: Flag,
    defaultClass: 'text-emerald-600',
    adaptiveClass: 'text-emerald-600 dark:text-emerald-400',
  },
  jail: {
    Icon: Lock,
    defaultClass: 'text-amber-700',
    adaptiveClass: 'text-amber-700 dark:text-amber-300',
  },
  go_to_jail: {
    Icon: Gavel,
    defaultClass: 'text-rose-600',
    adaptiveClass: 'text-rose-600 dark:text-rose-400',
  },
  free_parking: {
    Icon: CircleParking,
    defaultClass: 'text-rose-600',
    adaptiveClass: 'text-rose-600 dark:text-rose-400',
  },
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
    // Tint property tiles with their color group when using structural/geographic icons
    if (
      space.type === 'property' &&
      (normalizedKey === 'city' ||
        normalizedKey === 'building' ||
        normalizedKey === 'landmark' ||
        normalizedKey === 'beach' ||
        normalizedKey === 'park' ||
        normalizedKey === 'mountain' ||
        normalizedKey === 'island') &&
      groupKey
    ) {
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
