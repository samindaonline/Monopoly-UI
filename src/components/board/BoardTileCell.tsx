import { Lock } from 'lucide-react';
import { memo } from 'react';
import {
  COLOR_GROUP_META,
  getDeedColorHex,
  getGridPositionForSpace,
  getSpaceTaxAmount,
} from '../../config/monopolyBoardConfig';
import { useTranslation } from '../../i18n';
import type {
  BoardSpaceConfig,
  BoardSpaceOverride,
  Player,
  PropertyDeedData,
} from '../../types/monopoly';
import {
  formatLoanDefaultCountdown,
  formatMoney,
  formatMortgageCountdown,
  formatTileRoundsShort,
  type DevelopmentLabels,
} from '../../utils/format';
import { BoardCornerArtwork, MiniHotel, MiniHouse } from '../BoardMiniatures';
import { BoardSpaceIllustration } from '../BoardSpaceIllustration';
import { BoardTokenIcon } from '../BoardTokens';

const EMPTY_TILE_PLAYERS: Player[] = [];

export interface BoardTileCellProps {
  space: BoardSpaceConfig;
  pos: ReturnType<typeof getGridPositionForSpace>;
  override?: BoardSpaceOverride;
  deed: PropertyDeedData | null;
  spaceName: string;
  playersHere: Player[];
  isActiveSpot: boolean;
  shouldPromptDraw: boolean;
  ownerColor?: string;
  isPledged: boolean;
  mortgageRoundsLeft: number | null;
  loanRoundsLeft: number | null;
  mortgageDefaultRounds: number;
  currency: string;
  currentTurnPlayerId?: string;
  devLabels: DevelopmentLabels;
  onSelect: (space: BoardSpaceConfig) => void;
}

export const BoardTileCell = memo(function BoardTileCell({
  space,
  pos,
  override,
  deed,
  spaceName,
  playersHere,
  isActiveSpot,
  shouldPromptDraw,
  ownerColor,
  isPledged,
  mortgageRoundsLeft,
  loanRoundsLeft,
  mortgageDefaultRounds,
  currency,
  currentTurnPlayerId,
  devLabels,
  onSelect,
}: BoardTileCellProps) {
  const { t } = useTranslation();
  const groupKey = deed?.colorGroup ?? space.colorGroup;
  const groupMeta = groupKey ? COLOR_GROUP_META[groupKey] : null;
  const isCityProperty = space.type === 'property';
  const hasColorBand = Boolean(
    groupMeta && (isCityProperty || space.type === 'railroad' || space.type === 'utility')
  );
  const isMortgaged = deed?.ownershipStatus === 'mortgaged';
  const isOwned = Boolean(deed && deed.ownershipStatus !== 'unowned' && deed.ownerId);
  const countdownCandidates = [mortgageRoundsLeft, loanRoundsLeft].filter(
    (v): v is number => typeof v === 'number'
  );
  const tileCountdownRounds =
    countdownCandidates.length > 0 ? Math.min(...countdownCandidates) : null;
  const mortgageTooltipText =
    mortgageRoundsLeft !== null
      ? formatMortgageCountdown(mortgageDefaultRounds, deed?.mortgageRoundsRemaining)
      : null;
  const loanTooltipText =
    loanRoundsLeft !== null ? formatLoanDefaultCountdown(loanRoundsLeft) : null;
  const isCorner = pos.side === 'corner';

  const drawPromptRing = shouldPromptDraw
    ? space.type === 'chance'
      ? 'animate-pulse ring-2 ring-inset ring-amber-500 dark:ring-amber-400 z-20'
      : 'animate-pulse ring-2 ring-inset ring-sky-500 dark:ring-sky-400 z-20'
    : '';

  const jailedPlayers =
    space.type === 'corner_jail' ? playersHere.filter((p) => p.inJail) : EMPTY_TILE_PLAYERS;
  const visitingPlayers =
    space.type === 'corner_jail' ? playersHere.filter((p) => !p.inJail) : playersHere;

  return (
    <button
      type="button"
      onClick={() => onSelect(space)}
      style={{
        gridRowStart: pos.row,
        gridColumnStart: pos.col,
      }}
      title={`${space.index}. ${spaceName}${
        deed && deed.ownershipStatus !== 'unowned'
          ? t('board.tileTitleOwned', {
              name: deed.ownerName || t('common.player'),
              mortgaged: isMortgaged ? ` (${t('common.mortgaged')})` : '',
            })
          : ''
      }${mortgageTooltipText ? ` · ${mortgageTooltipText}` : ''}${
        isPledged
          ? ` · ${t('board.loanCollateral')}${loanTooltipText ? ` (${loanTooltipText})` : ''}`
          : ''
      }`}
      className={`relative z-[1] flex flex-col justify-between overflow-hidden text-left select-none transition-colors duration-150 focus:outline-none focus:z-20 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 ${
        isActiveSpot
          ? 'bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-inset ring-emerald-500 dark:ring-emerald-400 z-10'
          : isMortgaged
            ? 'bg-slate-100/95 dark:bg-slate-950/80 hover:bg-slate-100 dark:hover:bg-slate-900'
            : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/90'
      } ${drawPromptRing}`}
    >
      {!isCorner && isOwned && ownerColor && (
        <span
          aria-hidden="true"
          style={{ backgroundColor: ownerColor }}
          className={`pointer-events-none absolute z-10 ${
            pos.side === 'bottom'
              ? 'inset-x-0 bottom-0 h-[3px]'
              : pos.side === 'top'
                ? 'inset-x-0 top-0 h-[3px]'
                : pos.side === 'left'
                  ? 'inset-y-0 left-0 w-[3px]'
                  : 'inset-y-0 right-0 w-[3px]'
          }`}
        />
      )}

      {hasColorBand && groupMeta && (
        <div
          style={{
            backgroundColor: deed ? getDeedColorHex(deed) : groupMeta.hex,
          }}
          className={`z-[2] flex items-center justify-center gap-[2px] ${
            isMortgaged ? 'opacity-50' : ''
          } ${
            pos.side === 'bottom'
              ? `relative w-full ${isCityProperty ? 'h-[22%]' : 'h-[12%]'} border-b border-black/10 dark:border-white/10 shrink-0`
              : pos.side === 'top'
                ? `relative w-full ${isCityProperty ? 'h-[22%]' : 'h-[12%]'} border-t border-black/10 dark:border-white/10 order-last shrink-0`
                : pos.side === 'left'
                  ? `absolute inset-y-0 right-0 ${isCityProperty ? 'w-[20%]' : 'w-[12%]'} border-l border-black/10 dark:border-white/10 flex-col`
                  : `absolute inset-y-0 left-0 ${isCityProperty ? 'w-[20%]' : 'w-[12%]'} border-r border-black/10 dark:border-white/10 flex-col`
          }`}
        >
          {isCityProperty && deed && deed.ownershipStatus === 'owned' && deed.hasHotel && (
            <MiniHotel
              size={pos.side === 'left' || pos.side === 'right' ? 13 : 16}
              title={devLabels.majorSingular}
            />
          )}
          {isCityProperty &&
            deed &&
            deed.ownershipStatus === 'owned' &&
            !deed.hasHotel &&
            deed.houses > 0 &&
            Array.from({ length: deed.houses }).map((_, idx) => (
              <MiniHouse
                key={idx}
                size={pos.side === 'left' || pos.side === 'right' ? 10 : 12}
                title={`${deed.houses} ${deed.houses === 1 ? devLabels.unitSingular : devLabels.unitPlural}`}
              />
            ))}
        </div>
      )}

      {!isCorner && isMortgaged && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-[2px] bg-slate-100/45 dark:bg-slate-950/50"
        >
          <span className="px-1.5 py-[2px] rounded-[4px] border border-rose-300/90 dark:border-rose-700/80 bg-white/95 dark:bg-slate-900/95 text-[6px] sm:text-[6.5px] font-bold tracking-wide text-rose-700 dark:text-rose-400 shadow-2xs leading-none">
            {t('common.mortgaged')}
          </span>
          {tileCountdownRounds !== null && (
            <span
              className={`px-1.5 py-[1.5px] rounded-[4px] border font-mono text-[6px] sm:text-[7px] font-bold tabular-nums leading-none shadow-2xs ${
                tileCountdownRounds <= 1
                  ? 'border-rose-400 bg-rose-600 text-white'
                  : tileCountdownRounds === 2
                    ? 'border-amber-400 bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200'
                    : 'border-slate-300 dark:border-slate-600 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200'
              }`}
            >
              {formatTileRoundsShort(tileCountdownRounds)}
            </span>
          )}
        </span>
      )}

      {isCorner ? (
        <BoardCornerArtwork space={space} iconOverride={override?.icon} />
      ) : (
        <div
          className={`flex-1 flex flex-col items-center justify-between text-center px-1 py-1.5 min-w-0 ${
            isMortgaged ? 'opacity-55' : ''
          } ${
            hasColorBand && pos.side === 'left'
              ? isCityProperty
                ? 'pr-[22%]'
                : 'pr-[14%]'
              : hasColorBand && pos.side === 'right'
                ? isCityProperty
                  ? 'pl-[22%]'
                  : 'pl-[14%]'
                : ''
          }`}
        >
          <span className="text-[7px] sm:text-[8.5px] font-semibold leading-[1.1] tracking-[-0.01em] text-slate-900 dark:text-slate-100 line-clamp-2 break-words w-full">
            {spaceName}
          </span>

          <BoardSpaceIllustration
            space={space}
            size={pos.side === 'left' || pos.side === 'right' ? 16 : 19}
            iconOverride={override?.icon}
            darkAdaptive
            className="shrink-0"
          />

          {deed ? (
            <div className="flex flex-col items-center gap-[1px] max-w-full">
              {!isMortgaged && loanRoundsLeft !== null && (
                <span
                  className={`inline-flex items-center gap-[2px] px-1 py-[1px] rounded-[3px] border font-mono text-[5.5px] sm:text-[6.5px] font-bold tabular-nums leading-none ${
                    loanRoundsLeft <= 1
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-100 dark:bg-rose-950/90 text-rose-700 dark:text-rose-300'
                      : loanRoundsLeft === 2
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-100 dark:bg-amber-950/90 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Lock size={6} strokeWidth={2.2} className="shrink-0" />
                  {formatTileRoundsShort(loanRoundsLeft)}
                </span>
              )}
              <div className="flex items-center justify-center gap-1 max-w-full">
                {isOwned && ownerColor && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: ownerColor }}
                    className="w-[5px] h-[5px] rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/25"
                  />
                )}
                {isPledged && loanRoundsLeft === null && (
                  <Lock
                    size={7}
                    strokeWidth={2}
                    className="text-amber-600 dark:text-amber-400 shrink-0"
                    aria-label={t('board.loanCollateral')}
                  />
                )}
                <span className="font-mono text-[6.5px] sm:text-[7.5px] font-medium tabular-nums text-slate-600 dark:text-slate-400 truncate">
                  {deed.purchasePrice > 0
                    ? formatMoney(deed.purchasePrice, currency)
                    : t('board.tileDeedFallback')}
                </span>
              </div>
            </div>
          ) : space.type === 'tax' ? (
            <span className="font-mono text-[6.5px] sm:text-[7.5px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
              {formatMoney(getSpaceTaxAmount(space, override), currency)}
            </span>
          ) : (
            <span className="font-mono text-[6px] tabular-nums text-slate-400 dark:text-slate-500">
              #{space.index}
            </span>
          )}
        </div>
      )}

      {space.type === 'corner_jail' ? (
        <>
          {jailedPlayers.length > 0 && (
            <div className="absolute top-0 right-0 w-[68%] h-[68%] z-20 flex flex-wrap items-center justify-center gap-0.5 pointer-events-none pt-5 px-0.5">
              {jailedPlayers.map((p) => {
                const isTurnOwner = currentTurnPlayerId === p.id;
                const tokenSize = jailedPlayers.length > 2 ? 17 : 21;
                return (
                  <div
                    key={p.id}
                    title={`${p.name}${isTurnOwner ? t('board.activeTurnParen') : ''} · ${t('common.inJail')}`}
                    className="rounded-full transition-transform duration-150"
                  >
                    <BoardTokenIcon
                      variant="board"
                      tokenId={p.tokenId}
                      color={p.color}
                      photoUrl={p.photoUrl}
                      name={p.name}
                      size={tokenSize}
                    />
                  </div>
                );
              })}
            </div>
          )}
          {visitingPlayers.length > 0 && (
            <div className="absolute inset-x-0.5 bottom-1 z-20 flex flex-wrap items-center justify-center gap-0.5 pointer-events-none">
              {visitingPlayers.map((p) => {
                const isTurnOwner = currentTurnPlayerId === p.id;
                const tokenSize = visitingPlayers.length > 2 ? 18 : 22;
                return (
                  <div
                    key={p.id}
                    title={`${p.name}${isTurnOwner ? t('board.activeTurnParen') : ''}`}
                    className="rounded-full transition-transform duration-150"
                  >
                    <BoardTokenIcon
                      variant="board"
                      tokenId={p.tokenId}
                      color={p.color}
                      photoUrl={p.photoUrl}
                      name={p.name}
                      size={tokenSize}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        playersHere.length > 0 && (
          <div
            className={`absolute inset-x-0.5 z-20 flex flex-wrap items-center justify-center gap-0.5 pointer-events-none ${
              pos.side === 'bottom' ? 'bottom-1.5' : 'bottom-1'
            }`}
          >
            {playersHere.map((p) => {
              const isTurnOwner = currentTurnPlayerId === p.id;
              const tokenSize = isCorner
                ? playersHere.length > 2
                  ? 20
                  : 25
                : playersHere.length > 2
                  ? 17
                  : 21;
              return (
                <div
                  key={p.id}
                  title={`${p.name}${isTurnOwner ? t('board.activeTurnParen') : ''}`}
                  className="rounded-full transition-transform duration-150"
                >
                  <BoardTokenIcon
                    variant="board"
                    tokenId={p.tokenId}
                    color={p.color}
                    photoUrl={p.photoUrl}
                    name={p.name}
                    size={tokenSize}
                  />
                </div>
              );
            })}
          </div>
        )
      )}
    </button>
  );
});
