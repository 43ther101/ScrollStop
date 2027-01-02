import { useEffect } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { getLocalDateKey } from '@/services/midnightResetService';
import { screenTimeProvider } from '@/services/screenTime';
import { useScrollStopStore } from '@/store/useScrollStopStore';

export const USAGE_SYNC_INTERVAL_MS = 30_000;

export function useUsageSync(): void {
  const hasHydrated = useScrollStopStore((state) => state._hasHydrated);
  const restrictedPackages = useScrollStopStore((state) => state.settings.restrictedAppPackages);

  useEffect(() => {
    if (!hasHydrated || Platform.OS !== 'android') {
      return;
    }

    let isActive = true;
    let inFlight = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const sync = async (): Promise<void> => {
      if (inFlight || !isActive) {
        return;
      }
      inFlight = true;
      try {
        const permissions = await screenTimeProvider.checkPermissions();
        if (!permissions.usageAccessGranted || !isActive) {
          return;
        }
        const records = await screenTimeProvider.getUsageStats(getLocalDateKey(new Date()));
        if (!isActive) {
          return;
        }
        useScrollStopStore.getState().syncNativeUsage(records, new Date());
      } catch (error) {
        if (__DEV__) {
          console.warn('[ScrollStop] Usage sync failed:', error);
        }
      } finally {
        inFlight = false;
      }
    };

    const stopPolling = (): void => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startPolling = (): void => {
      stopPolling();
      intervalId = setInterval(() => {
        void sync();
      }, USAGE_SYNC_INTERVAL_MS);
    };

    void sync();
    if (AppState.currentState === 'active') {
      startPolling();
    }

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void sync();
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
