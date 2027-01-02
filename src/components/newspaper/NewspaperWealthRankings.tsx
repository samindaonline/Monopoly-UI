import { memo } from 'react';
import { useTranslation } from '../../i18n';
import { formatMoney, type DevelopmentLabels } from '../../utils/format';
import type { PlayerWealthStanding } from '../../utils/newspaperEngine';

interface RankingRowProps {
  standing: PlayerWealthStanding;
  currency: string;
  devLabels: DevelopmentLabels;
  onSelectPlayer: (playerId: string) => void;
}

const RankingRow = memo(function RankingRow({
  standing,
  currency,
  devLabels,
  onSelectPlayer,
}: RankingRowProps) {
  const { t } = useTranslation();
  const unitText = devLabels.hasCustomUnit
    ? ` ${standing.housesCount === 1 ? devLabels.unitSingular : devLabels.unitPlural}`
    : 'H';
  const majorText = devLabels.hasCustomMajor
    ? ` ${standing.hotelsCount === 1 ? devLabels.majorSingular : devLabels.majorPlural}`
    : ' HTL';

  return (
    <button
      type="button"
      onClick={() => onSelectPlayer(standing.playerId)}
      className="w-full text-left py-2.5 first:pt-0 hover:bg-[#F3EFE8] dark:hover:bg-stone-800/40 -mx-1.5 px-1.5 rounded transition-colors cursor-pointer"
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0 flex items-baseline gap-2">
          <span className="font-mono tabular-nums text-xs font-bold text-[#57534E] dark:text-stone-400 shrink-0">
            {String(standing.rank).padStart(2, '0')}
          </span>
          <span className="font-editorial-display font-bold text-sm sm:text-[15px] text-[#1C1917] dark:text-[#F5F2EB] truncate underline decoration-dotted decoration-stone-400/70 underline-offset-2">
            {standing.playerName}
          </span>
          {standing.isBanker && (
            <span className="text-[11px] text-[#57534E] dark:text-stone-400 shrink-0">
              · {t('common.banker')}
            </span>
          )}
          {standing.isBankrupt && (
            <span className="text-[11px] font-semibold text-[#9A3412] dark:text-rose-400 shrink-0">
              · {t('common.bankrupt')}
            </span>
          )}
        </div>
        <span
          className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
            standing.netWorth >= 0
              ? 'text-[#14532D] dark:text-emerald-400'
              : 'text-[#9A3412] dark:text-rose-400'
          }`}
        >
          {formatMoney(standing.netWorth, currency)}
        </span>
      </div>

      <div className="mt-1 pl-6 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#57534E] dark:text-stone-400 font-mono tabular-nums">
        <span>
          {standing.deedsCount}{' '}
          {standing.deedsCount === 1 ? t('newspaper.deedSingle') : t('newspaper.deedPlural')}
        </span>
        {(standing.housesCount > 0 || standing.hotelsCount > 0) && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {standing.housesCount}
              {unitText} / {standing.hotelsCount}
              {majorText}
            </span>
          </>
        )}
        {standing.propertyEquity > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {t('newspaper.eqShort', {
                amount: formatMoney(standing.propertyEquity, currency),
              })}
            </span>
          </>
        )}
        {standing.buildingValue > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {t('newspaper.bldgShort', {
                amount: formatMoney(standing.buildingValue, currency),
              })}
            </span>
          </>
        )}
        {standing.activeDebt > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-[#9A3412] dark:text-amber-400">
              {t('newspaper.debtShort', {
                amount: formatMoney(standing.activeDebt, currency),
              })}
            </span>
          </>
        )}
      </div>

      {standing.monopolies.length > 0 && (
        <p className="mt-0.5 pl-6 text-[11px] font-editorial-serif italic text-[#1E3A8A] dark:text-sky-400">
          {t('newspaper.monopolyPrefix')} {standing.monopolies.join(', ')}
        </p>
      )}
    </button>
  );
});

interface NewspaperWealthRankingsProps {
  rankings: PlayerWealthStanding[];
  currency: string;
  devLabels: DevelopmentLabels;
  onSelectPlayer: (playerId: string) => void;
}

export const NewspaperWealthRankings = memo(function NewspaperWealthRankings({
  rankings,
  currency,
  devLabels,
  onSelectPlayer,
}: NewspaperWealthRankingsProps) {
  const { t } = useTranslation();

  return (
    <section aria-label={t('newspaper.rankingsAria')}>
      <div className="border-b-2 border-[#1C1917] dark:border-stone-300 pb-1.5 mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-editorial-display text-lg font-bold tracking-tight">
          {t('newspaper.rankingsTitle')}
        </h3>
        <span className="text-[11px] uppercase tracking-wider text-[#57534E] dark:text-stone-400">
          {t('newspaper.totalWealth')}
        </span>
      </div>
      <p className="text-[10.5px] leading-snug text-[#57534E] dark:text-stone-400 mb-3 font-editorial-serif italic">
        {t('newspaper.wealthFormula')}
      </p>

      {rankings.length === 0 ? (
        <p className="text-sm font-editorial-serif italic text-[#57534E] dark:text-stone-400">
          {t('newspaper.noActivePlayersYet')}
        </p>
      ) : (
        <div className="divide-y divide-[#D6CEBE] dark:divide-stone-800">
          {rankings.map((standing) => (
            <RankingRow
              key={standing.playerId}
              standing={standing}
              currency={currency}
              devLabels={devLabels}
              onSelectPlayer={onSelectPlayer}
            />
          ))}
        </div>
      )}
    </section>
  );
});
