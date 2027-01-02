import { memo } from 'react';
import { useTranslation } from '../../i18n';
import type { AppLanguage } from '../../i18n/core';
import { formatMoney } from '../../utils/format';
import { formatGrowthRate, getGdpRegimeLabel } from '../../utils/gdpCalculator';
import type { NewspaperEdition } from '../../utils/newspaperEngine';

interface NewspaperMarketPulseProps {
  pulse: NewspaperEdition['marketPulse'];
  currency: string;
  lang: AppLanguage;
}

export const NewspaperMarketPulse = memo(function NewspaperMarketPulse({
  pulse,
  currency,
  lang,
}: NewspaperMarketPulseProps) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('newspaper.marketPulse')}
      className="mx-4 sm:mx-7 lg:mx-9 border-b border-[#D6CEBE] dark:border-stone-800 pb-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4"
    >
      <div>
        <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          {t('newspaper.totalNetWorth')}
        </p>
        <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#14532D] dark:text-emerald-400 mt-0.5">
          {formatMoney(pulse.totalMarketNetWorth, currency)}
        </p>
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          {t('newspaper.averageGdp')}
        </p>
        <p
          className={`font-mono tabular-nums text-sm sm:text-base font-bold mt-0.5 ${
            pulse.gdpRegime === 'high'
              ? 'text-[#14532D] dark:text-emerald-400'
              : pulse.gdpRegime === 'low'
                ? 'text-[#9A3412] dark:text-amber-400'
                : 'text-[#1C1917] dark:text-[#F5F2EB]'
          }`}
        >
          {formatMoney(pulse.averageGdp, currency)}
        </p>
        <p className="text-[10px] font-medium text-[#57534E] dark:text-stone-400 font-mono tabular-nums">
          {getGdpRegimeLabel(pulse.gdpRegime, lang)}
          {(pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent) !== null
            ? ` · ${formatGrowthRate(pulse.gdpGrowthRatePercent ?? pulse.gdpBaselineGrowthPercent)}`
            : ''}
        </p>
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          {t('newspaper.cashInFlow')}
        </p>
        <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] mt-0.5">
          {formatMoney(pulse.totalCashInFlow, currency)}
        </p>
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          {t('newspaper.activeDebt')}
        </p>
        <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#9A3412] dark:text-amber-400 mt-0.5">
          {formatMoney(pulse.totalActiveDebt, currency)}
        </p>
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          {t('newspaper.mortgagedDeeds')}
        </p>
        <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] mt-0.5">
          {t('newspaper.activeCount', { count: pulse.mortgagedDeedsCount })}
        </p>
      </div>
    </section>
  );
});
