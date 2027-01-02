import { useMemo } from 'react';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../store';
import type { RoomSettings } from '../types/monopoly';
import { getDevelopmentLabels, type DevelopmentLabels } from '../utils/format';

/**
 * Resolves customized property development unit/major labels (e.g. Outpost/Citadel)
 * with localized English/Sinhala fallback to House/Hotel.
 */
export function useDevelopmentLabels(
  settingsOverride?: Partial<RoomSettings> | null
): DevelopmentLabels {
  const { t } = useTranslation();
  const roomSettings = useAppSelector((s) => s.room.settings);
  const effectiveSettings = settingsOverride ?? roomSettings;

  return useMemo(
    () =>
      getDevelopmentLabels(effectiveSettings, {
        unitSingular: t('playerDeeds.houseSingle'),
        unitPlural: t('playerDeeds.housePlural'),
        majorSingular: t('playerDeeds.hotel'),
        majorPlural: t('settings.hotelsLabel'),
      }),
    [effectiveSettings, t]
  );
}
