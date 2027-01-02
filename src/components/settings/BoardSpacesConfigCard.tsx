import { Edit3, MapPin, Search } from 'lucide-react';
import { memo } from 'react';
import {
  COLOR_GROUP_META,
  MONOPOLY_GLOBAL_SPACES,
  getDeedColorHex,
} from '../../config/monopolyBoardConfig';
import { useTranslation } from '../../i18n';
import type {
  BoardSpaceConfig,
  BoardSpaceOverride,
  PropertyColorGroup,
  PropertyDeedData,
} from '../../types/monopoly';
import { formatMoney } from '../../utils/format';
import { BoardSpaceIllustration } from '../BoardSpaceIllustration';
import { ColorSwatchFilter } from '../ColorSwatchFilter';

export interface ConfiguredSpaceEntry {
  space: BoardSpaceConfig;
  override?: BoardSpaceOverride;
  deed: PropertyDeedData | null;
  displayName: string;
  configStatus: 'configured' | 'placeholder';
}

interface SpaceConfigRowProps {
  entry: ConfiguredSpaceEntry;
  currency: string;
  onSelect: (index: number) => void;
}

const SpaceConfigRow = memo(function SpaceConfigRow({
  entry,
  currency,
  onSelect,
}: SpaceConfigRowProps) {
  const { t } = useTranslation();
  const { space, override, deed, displayName, configStatus } = entry;
  const groupMeta = deed ? COLOR_GROUP_META[deed.colorGroup] : null;
  const isConfigured = configStatus === 'configured';
  const priceLabel = deed
    ? isConfigured || deed.purchasePrice > 0
      ? formatMoney(deed.purchasePrice, currency)
      : t('economy.placeholder')
    : space.type.replace(/_/g, ' ');

  return (
    <button
      type="button"
      onClick={() => onSelect(space.index)}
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
            {isConfigured ? t('settings.configuredBadge') : t('settings.placeholderBadge')}
          </span>
        </div>
      </div>

      <span className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 inline-flex items-center justify-center shrink-0 transition-colors">
        <Edit3 size={14} />
      </span>
    </button>
  );
});

interface BoardSpacesConfigCardProps {
  configuredCount: number;
  spaceSearch: string;
  setSpaceSearch: (val: string) => void;
  spaceFilter: 'all' | 'deeds' | 'special' | PropertyColorGroup;
  setSpaceFilter: (val: 'all' | 'deeds' | 'special' | PropertyColorGroup) => void;
  groupColorOverrides: Partial<Record<PropertyColorGroup, string>>;
  filteredConfigSpaces: ConfiguredSpaceEntry[];
  currency: string;
  onSelectSpace: (index: number) => void;
}

export const BoardSpacesConfigCard = memo(function BoardSpacesConfigCard({
  configuredCount,
  spaceSearch,
  setSpaceSearch,
  spaceFilter,
  setSpaceFilter,
  groupColorOverrides,
  filteredConfigSpaces,
  currency,
  onSelectSpace,
}: BoardSpacesConfigCardProps) {
  const { t } = useTranslation();

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
            <MapPin size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
              {t('settings.propsSpacesTitle')}
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {t('settings.propsSpacesDesc')}
            </p>
          </div>
        </div>

        <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-num font-bold text-slate-700 dark:text-slate-200 self-start sm:self-center shrink-0">
          {t('settings.configuredCount', {
            configured: configuredCount,
            total: MONOPOLY_GLOBAL_SPACES.length,
          })}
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
            placeholder={t('settings.searchSpacesPlaceholder')}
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
            { id: 'deeds', label: t('settings.deedsFilter') },
            { id: 'special', label: t('settings.specialFilter') },
          ]}
        />
      </div>

      {filteredConfigSpaces.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          {t('settings.noSpacesMatch')}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto scrollbar-thin-clean pr-1">
          {filteredConfigSpaces.map((entry) => (
            <SpaceConfigRow
              key={entry.space.id}
              entry={entry}
              currency={currency}
              onSelect={onSelectSpace}
            />
          ))}
        </div>
      )}
    </section>
  );
});
