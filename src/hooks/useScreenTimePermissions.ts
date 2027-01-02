import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import {
  type InstalledAppInfo,
  type PermissionKind,
  type ScreenTimePermissionStatus,
  screenTimeProvider,
} from '@/services/screenTime';
import { useScrollStopStore } from '@/store/useScrollStopStore';

const INITIAL_PERMISSIONS: ScreenTimePermissionStatus = {
  usageAccessGranted: false,
  overlayGranted: false,
  batteryOptimizationIgnored: false,
  allRequiredGranted: false,
  platformSupported: screenTimeProvider.isNative,
};

export interface UseScreenTimePermissionsResult {
  permissions: ScreenTimePermissionStatus;
  isLoading: boolean;
  isNative: boolean;
  isMonitoring: boolean;
  installedApps: InstalledAppInfo[];
  errorMessage: string | null;
  refreshPermissions: () => Promise<void>;
  requestPermission: (kind?: PermissionKind) => Promise<void>;
  toggleMonitoring: () => Promise<void>;
}

export function useScreenTimePermissions(): UseScreenTimePermissionsResult {
  const [permissions, setPermissions] = useState<ScreenTimePermissionStatus>(INITIAL_PERMISSIONS);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isMonitoring, setIsMonitoring] = useState<boolean>(false);
  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const appStateRef = useRef<string | null | undefined>(AppState.currentState);

  const refreshPermissions = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [status, monitoring, apps] = await Promise.all([
        screenTimeProvider.checkPermissions(),
        screenTimeProvider.isMonitoringServiceRunning(),
        screenTimeProvider.getInstalledApps(),
      ]);
      setPermissions(status);
      setIsMonitoring(monitoring);
      setInstalledApps(apps);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to check screen time permissions.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const requestPermission = useCallback(
    async (kind?: PermissionKind): Promise<void> => {
      setErrorMessage(null);
      try {
        const updated = await screenTimeProvider.requestPermissions(kind);
        setPermissions(updated);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unable to open permission settings.';
        setErrorMessage(message);
      }
    },
    []
  );

  const toggleMonitoring = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    try {
      if (isMonitoring) {
        const budget = useScrollStopStore.getState().dailyBudget;
        const remainingTotal =
          Math.max(0, budget.baseLimitMinutes - budget.baseUsedMinutes) +
          Math.max(0, budget.bonusMinutesEarned - budget.bonusMinutesUsed);
        if (remainingTotal <= 0) {
          setErrorMessage(
            'Monitoring stays on until you earn a bonus hour or the limit resets at midnight.'
          );
          return;
        }
        await screenTimeProvider.stopMonitoringService();
        setIsMonitoring(false);
      } else {
        await screenTimeProvider.startMonitoringService();
        setIsMonitoring(true);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to update monitoring service state.';
      setErrorMessage(message);
    }
  }, [isMonitoring]);

  useEffect(() => {
    let isMounted = true;

    const loadInitial = async (): Promise<void> => {
      try {
        const [status, monitoring, apps] = await Promise.all([
          screenTimeProvider.checkPermissions(),
          screenTimeProvider.isMonitoringServiceRunning(),
          screenTimeProvider.getInstalledApps(),
        ]);
        if (!isMounted) {
          return;
        }
        setPermissions(status);
        setIsMonitoring(monitoring);
        setInstalledApps(apps);
        setErrorMessage(null);
      } catch (error) {
        if (!isMounted) {
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Unable to check screen time permissions.';
        setErrorMessage(message);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadInitial();

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (prevState !== 'active' && nextState === 'active') {
        void refreshPermissions();
      }
    });

    return (): void => {
      isMounted = false;
      subscription.remove();
    };
  }, [refreshPermissions]);

  return {
    permissions,
    isLoading,
    isNative: screenTimeProvider.isNative,
    isMonitoring,
    installedApps,
    errorMessage,
    refreshPermissions,
    requestPermission,
    toggleMonitoring,
  };
}
