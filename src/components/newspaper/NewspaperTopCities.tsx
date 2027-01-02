import { memo } from 'react';
import { useTranslation } from '../../i18n';
import { formatMoney, type DevelopmentLabels } from '../../utils/format';
import type { TopAssetEntry } from '../../utils/newspaperEngine';

interface TopCityRowProps {
  asset: TopAssetEntry;
  currency: string;
  devLabels: DevelopmentLabels;
  onSelectSpace: (spaceIndex: number) => void;
}

const TopCityRow = memo(function TopCityRow({
  asset,
  currency,
  devLabels,
  onSelectSpace,
}: TopCityRowProps) {
  const { t } = useTranslation();

  const buildingText =
    asset.ownershipStatus === 'mortgaged'
      ? t('newspaper.mortgaged')
      : asset.hasHotel
        ? devLabels.majorSingular
        : asset.houses > 0
          ? devLabels.hasCustomUnit
            ? `${asset.houses} ${asset.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural}`
            : asset.houses === 1
              ? t('economy.houseCount', { count: asset.houses })
              : t('economy.housesCount', { count: asset.houses })
          : asset.ownsFullGroup
            ? t('newspaper.fullSet2x')
            : asset.groupLabel.replace(' Group', '');

  const rentLabel =
    asset.ownershipStatus === 'mortgaged'
      ? t('newspaper.mortShort')
      : asset.colorGroup === 'utility' || asset.groupLabel === 'Utility'
        ? t('newspaper.rollMult', { mult: asset.activeRent })
        : formatMoney(asset.activeRent, currency);

  return (
    <button
      type="button"
      onClick={() => onSelectSpace(asset.spaceIndex)}
      className="w-full text-left py-2.5 first:pt-0 hover:bg-[#F3EFE8] dark:hover:bg-stone-800/40 -mx-1.5 px-1.5 rounded transition-colors cursor-pointer"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-editorial-display font-bold text-sm text-[#1C1917] dark:text-[#F5F2EB] truncate underline decoration-dotted decoration-stone-400/70 underline-offset-2">
          {asset.propertyName}
        </span>
        <span
          className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
            asset.ownershipStatus === 'mortgaged'
              ? 'text-[#9A3412] dark:text-amber-400'
              : 'text-[#1C1917] dark:text-[#F5F2EB]'
          }`}
        >
          {rentLabel}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[#57534E] dark:text-stone-400">
        <span className="truncate">{asset.ownerName}</span>
        <span className="shrink-0">{buildingText}</span>
      </div>
    </button>
  );
});

interface NewspaperTopCitiesProps {
  topAssets: TopAssetEntry[];
  currency: string;
  devLabels: DevelopmentLabels;
  onSelectSpace: (spaceIndex: number) => void;
}

export const NewspaperTopCities = memo(function NewspaperTopCities({
  topAssets,
  currency,
  devLabels,
  onSelectSpace,
}: NewspaperTopCitiesProps) {
  const { t } = useTranslation();

  return (
    <section aria-label={t('newspaper.topCitiesAria')}>
      <div className="border-b-2 border-[#1C1917] dark:border-stone-300 pb-1.5 mb-3 flex items-baseline justify-between gap-2">
        <h3 className="font-editorial-display text-lg font-bold tracking-tight">
          {t('newspaper.topCitiesTitle')}
        </h3>
        <span className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          {t('newspaper.activeRent')}
        </span>
      </div>

      {topAssets.length === 0 ? (
        <p className="text-sm font-editorial-serif italic text-[#57534E] dark:text-stone-400">
          {t('newspaper.allDeedsInBank')}
        </p>
      ) : (
        <div className="divide-y divide-[#D6CEBE] dark:divide-stone-800">
          {topAssets.map((asset) => (
            <TopCityRow
              key={asset.spaceIndex}
              asset={asset}
              currency={currency}
              devLabels={devLabels}
              onSelectSpace={onSelectSpace}
            />
          ))}
        </div>
      )}
    </section>
  );
});
