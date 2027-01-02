import { useEffect } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { getLocalDateKey } from '@/services/midnightResetService';
import { screenTimeProvider } from '@/services/screenTime';
import { useScrollStopStore } from '@/store/useScrollStopStore';

export const USAGE_SYNC_INTERVAL_MS = 30_000;

let activeSyncRun: Promise<void> | null = null;
let queuedSyncRun: Promise<void> | null = null;

async function performUsageAndEnforcementSync(): Promise<void> {
  if (Platform.OS !== 'android' || !useScrollStopStore.getState()._hasHydrated) {
    return;
  }
  try {
    const permissions = await screenTimeProvider.checkPermissions();
    if (!permissions.usageAccessGranted) {
      return;
    }

    const todayKey = getLocalDateKey(new Date());
    const records = await screenTimeProvider.getUsageStats(todayKey);
    useScrollStopStore.getState().syncNativeUsage(records, new Date());

    // Reconcile sub-minute rounding gap when Kotlin's real-time countdown already locked out today.
    const enforcement = await screenTimeProvider.getEnforcementState();
    const state = useScrollStopStore.getState();
    if (enforcement.isLockedOut && enforcement.dateKey === state.dailyBudget.dateKey) {
      const remainingBase = Math.max(
        0,
        state.dailyBudget.baseLimitMinutes - state.dailyBudget.baseUsedMinutes
      );
      const remainingBonus = Math.max(
        0,
        state.dailyBudget.bonusMinutesEarned - state.dailyBudget.bonusMinutesUsed
      );
      const remainingTotalMinutes = remainingBase + remainingBonus;
      if (remainingTotalMinutes > 0) {
        state.recordUsageMinutes(remainingTotalMinutes, new Date());
      }
    }
  } catch (error) {
    if (__DEV__) {
      console.warn('[ScrollStop] Usage sync failed:', error);
    }
  }
}

export function syncUsageAndEnforcement(): Promise<void> {
  if (Platform.OS !== 'android' || !useScrollStopStore.getState()._hasHydrated) {
    return Promise.resolve();
  }
  if (activeSyncRun === null) {
    const run = performUsageAndEnforcementSync().finally(() => {
      activeSyncRun = null;
    });
    activeSyncRun = run;
    return run;
  }
  if (queuedSyncRun === null) {
    const nextRun = activeSyncRun
      .then(() => performUsageAndEnforcementSync())
      .finally(() => {
        queuedSyncRun = null;
      });
    queuedSyncRun = nextRun;
  }
  return queuedSyncRun;
}

export function useUsageSync(): void {
  const hasHydrated = useScrollStopStore((state) => state._hasHydrated);
  const restrictedPackages = useScrollStopStore((state) => state.settings.restrictedAppPackages);

  useEffect(() => {
    if (!hasHydrated || Platform.OS !== 'android') {
      return;
    }

    let isActive = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const triggerSync = (): void => {
      if (!isActive) {
        return;
      }
      void syncUsageAndEnforcement();
    };

    const stopPolling = (): void => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startPolling = (): void => {
      stopPolling();
      intervalId = setInterval(triggerSync, USAGE_SYNC_INTERVAL_MS);
    };

    triggerSync();
    if (AppState.currentState === 'active') {
      startPolling();
    }

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        triggerSync();
        startPolling();
      } else {
        stopPolling();
      }
    });

    return (): void => {
      isActive = false;
      subscription.remove();
      stopPolling();
    };
    // restrictedPackages re-triggers an immediate sync when the list changes.
  }, [hasHydrated, restrictedPackages]);
}
