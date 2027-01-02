import { useEffect } from 'react';
import { Platform } from 'react-native';

import { screenTimeProvider } from '@/services/screenTime';
import { useScrollStopStore } from '@/store/useScrollStopStore';

const MS_PER_MINUTE = 60_000;

export function useNativeEnforcementSync(): void {
  const hasHydrated = useScrollStopStore((state) => state._hasHydrated);
  const dateKey = useScrollStopStore((state) => state.dailyBudget.dateKey);
  const remainingBaseMinutes = useScrollStopStore((state) =>
    Math.max(0, state.dailyBudget.baseLimitMinutes - state.dailyBudget.baseUsedMinutes)
  );
  const remainingBonusMinutes = useScrollStopStore((state) =>
    Math.max(0, state.dailyBudget.bonusMinutesEarned - state.dailyBudget.bonusMinutesUsed)
  );
  const bonusHoursEarnedToday = useScrollStopStore(
    (state) => state.dailyBudget.bonusHoursEarnedToday
  );
  const maxBonusHoursPerDay = useScrollStopStore((state) => state.settings.maxBonusHoursPerDay);
  const restrictedPackages = useScrollStopStore((state) => state.settings.restrictedAppPackages);

  useEffect(() => {
    if (!hasHydrated || Platform.OS !== 'android') {
      return;
    }

    const totalRemainingMinutes = remainingBaseMinutes + remainingBonusMinutes;
    const canEarnBonus = remainingBaseMinutes === 0 && bonusHoursEarnedToday < maxBonusHoursPerDay;

    screenTimeProvider
      .syncEnforcementState({
        dateKey,
        restrictedPackages,
        remainingBudgetMs: totalRemainingMinutes * MS_PER_MINUTE,
        isLockedOut: totalRemainingMinutes <= 0,
        canEarnBonus,
      })
      .catch((error: unknown): void => {
        if (__DEV__) {
          console.warn('[ScrollStop] Enforcement sync failed:', error);
        }
      });
  }, [
    hasHydrated,
    dateKey,
    remainingBaseMinutes,
    remainingBonusMinutes,
    bonusHoursEarnedToday,
    maxBonusHoursPerDay,
    restrictedPackages,
  ]);
}
