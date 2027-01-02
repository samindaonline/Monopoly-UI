import { Building2, Droplet, Home, Plane, Zap } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useTranslation } from '../../i18n';
import type { PropertyDeedData } from '../../types/monopoly';
import type { DevelopmentLabels } from '../../utils/format';

interface DeedRentTableProps {
  deed: PropertyDeedData;
  isAirport: boolean;
  isUtility: boolean;
  isWaterUtility: boolean;
  isMortgaged: boolean;
  ownedSameGroupCount: number;
  ownsFullGroup: boolean;
  groupLabel: string;
  groupTotalCount: number;
  devLabels: DevelopmentLabels;
  formatFieldValue: (val: number) => string;
}

export const DeedRentTable = memo(function DeedRentTable({
  deed,
  isAirport,
  isUtility,
  isWaterUtility,
  isMortgaged,
  ownedSameGroupCount,
  ownsFullGroup,
  groupLabel,
  groupTotalCount,
  devLabels,
  formatFieldValue,
}: DeedRentTableProps) {
  const { t } = useTranslation();

  const cityRows = useMemo(
    () => [
      {
        label: devLabels.hasCustomUnit ? `1 ${devLabels.unitSingular}` : t('deed.rent1House'),
        val: deed.rent1House,
        count: 1,
        isHotel: false,
      },
      {
        label: devLabels.hasCustomUnit ? `2 ${devLabels.unitPlural}` : t('deed.rent2Houses'),
        val: deed.rent2Houses,
        count: 2,
        isHotel: false,
      },
      {
        label: devLabels.hasCustomUnit ? `3 ${devLabels.unitPlural}` : t('deed.rent3Houses'),
        val: deed.rent3Houses,
        count: 3,
        isHotel: false,
      },
      {
        label: devLabels.hasCustomUnit ? `4 ${devLabels.unitPlural}` : t('deed.rent4Houses'),
        val: deed.rent4Houses,
        count: 4,
        isHotel: false,
      },
      {
        label: devLabels.hasCustomMajor ? devLabels.majorSingular : t('deed.rentHotel'),
        val: deed.rentHotel,
        count: 0,
        isHotel: true,
      },
    ],
    [
      deed.rent1House,
      deed.rent2Houses,
      deed.rent3Houses,
      deed.rent4Houses,
      deed.rentHotel,
      devLabels,
      t,
    ]
  );

  return (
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
              active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 1,
            },
            {
              label: t('deed.airportRent2'),
              val: deed.rent1House,
              active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 2,
            },
            {
              label: t('deed.airportRent3'),
              val: deed.rent2Houses,
              active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 3,
            },
            {
              label: t('deed.airportRent4'),
              val: deed.rent3Houses,
              active: deed.ownershipStatus === 'owned' && ownedSameGroupCount >= 4,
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
                active: deed.ownershipStatus === 'owned' && ownedSameGroupCount === 1,
              },
              {
                label: t('deed.utilityOwnedBoth'),
                val: t('deed.diceRollValue', { mult: deed.rent1House || 100 }),
                active: deed.ownershipStatus === 'owned' && ownedSameGroupCount >= 2,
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
                <span className="font-num tabular-nums font-bold shrink-0">{row.val}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-0.5 sm:space-y-1">
          <div
            className={`si-deed-row px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs sm:text-sm ${
              deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 0
                ? 'bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 font-bold'
                : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="font-semibold">{t('deed.rentSiteOnly')}</span>
              {deed.ownershipStatus === 'owned' && !deed.hasHotel && deed.houses === 0 && (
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
              {formatFieldValue(ownsFullGroup ? deed.baseRent * 2 : deed.baseRent)}
            </span>
          </div>

          <p className="si-deed-sub px-2 sm:px-2.5 pb-0.5 text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400">
            {ownsFullGroup
              ? t('deed.fullSetDoubled', { group: groupLabel })
              : t('deed.doubleRentHint', {
                  count: groupTotalCount,
                  group: groupLabel,
                })}
          </p>

          {cityRows.map((row) => {
            const isActive =
              deed.ownershipStatus === 'owned' &&
              (row.isHotel ? deed.hasHotel : !deed.hasHotel && deed.houses === row.count);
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
                    <Building2 size={12} className="text-rose-600 dark:text-rose-400 shrink-0" />
                  ) : (
                    <Home size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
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
  );
});
