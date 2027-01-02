import { getNextLocalMidnight } from '@/services/midnightResetService';
import type {
  EnforcementSnapshot,
  EnforcementState,
  InstalledAppInfo,
  MonitoringConfig,
  PermissionKind,
  ScreenTimePermissionStatus,
  ScreenTimeProvider,
} from '@/services/screenTime/types';
import { selectBudgetStatus } from '@/store/selectors';
import { useScrollStopStore } from '@/store/useScrollStopStore';
import type { AppCategory, AppUsageRecord, RestrictedApp } from '@/types/scrollstop';

import {
  checkPermissionsAsync,
  getEnforcementStateAsync,
  getInstalledAppsAsync,
  getUsageStatsAsync,
  getDeviceManufacturer,
  isMonitoringServiceRunningAsync,
  openBatteryOptimizationSettingsAsync,
  openOverlaySettingsAsync,
  openUsageAccessSettingsAsync,
  startMonitoringServiceAsync,
  stopMonitoringServiceAsync,
  syncBonusMinutesAsync,
  syncEnforcementStateAsync,
  triggerLockoutAsync,
} from '../../../modules/scrollstop-screen-time';

const VALID_CATEGORIES: ReadonlySet<string> = new Set<AppCategory>([
  'social',
  'video',
  'gaming',
  'messaging',
  'entertainment',
  'other',
]);

function narrowAppCategory(value: string): AppCategory {
  if (VALID_CATEGORIES.has(value)) {
    return value as AppCategory;
  }
  return 'other';
}

function buildDefaultMonitoringConfig(): MonitoringConfig {
  const state = useScrollStopStore.getState();
  const budgetStatus = selectBudgetStatus(state);
  return {
    restrictedPackages: state.settings.restrictedAppPackages,
    isLockedOut: budgetStatus.isLockedOut,
    lockoutUntilIso: budgetStatus.isLockedOut
      ? getNextLocalMidnight().toISOString()
      : undefined,
  };
}

export const androidScreenTimeProvider: ScreenTimeProvider = {
  isNative: true,

  async checkPermissions(): Promise<ScreenTimePermissionStatus> {
    const status = await checkPermissionsAsync();
    return {
      usageAccessGranted: status.usageAccessGranted,
      overlayGranted: status.overlayGranted,
      batteryOptimizationIgnored: status.batteryOptimizationIgnored,
      allRequiredGranted: status.usageAccessGranted && status.overlayGranted,
      platformSupported: status.platformSupported,
    };
  },

  async requestPermissions(
    permission?: PermissionKind
  ): Promise<ScreenTimePermissionStatus> {
    const current = await this.checkPermissions();

    const target: PermissionKind | null =
      permission !== undefined
        ? permission
        : !current.usageAccessGranted
          ? 'usage_access'
          : !current.overlayGranted
            ? 'overlay'
            : !current.batteryOptimizationIgnored
              ? 'battery_optimization'
              : null;

    if (target === 'usage_access') {
      await openUsageAccessSettingsAsync();
    } else if (target === 'overlay') {
      await openOverlaySettingsAsync();
    } else if (target === 'battery_optimization') {
      await openBatteryOptimizationSettingsAsync();
    }

    return this.checkPermissions();
  },

  async getInstalledApps(): Promise<InstalledAppInfo[]> {
    const apps = await getInstalledAppsAsync();
    return apps.map((app) => ({
      packageName: app.packageName,
      appName: app.appName,
      category: narrowAppCategory(app.category),
      isSystemApp: app.isSystemApp,
    }));
  },

  async getRestrictedApps(): Promise<RestrictedApp[]> {
    const state = useScrollStopStore.getState();
    const restrictedPackageSet = new Set(state.settings.restrictedAppPackages);
    const installedApps = await this.getInstalledApps();
    const installedByPackage = new Map(
      installedApps.map((app) => [app.packageName, app])
    );

    const results: RestrictedApp[] = [];
    const seen = new Set<string>();

    for (const storedApp of state.restrictedApps) {
      if (!storedApp.isRestricted && !restrictedPackageSet.has(storedApp.packageName)) {
        continue;
      }
      const installed = installedByPackage.get(storedApp.packageName);
      results.push({
        packageName: storedApp.packageName,
        appName: installed?.appName ?? storedApp.appName,
        category: installed?.category ?? storedApp.category,
        iconUri: storedApp.iconUri,
        isRestricted: true,
      });
      seen.add(storedApp.packageName);
    }

    for (const pkg of state.settings.restrictedAppPackages) {
      if (seen.has(pkg)) {
        continue;
      }
      const installed = installedByPackage.get(pkg);
      results.push({
        packageName: pkg,
        appName: installed?.appName ?? pkg,
        category: installed?.category ?? 'other',
        isRestricted: true,
      });
    }

    return results;
  },

  async getUsageStats(dateKey: string): Promise<AppUsageRecord[]> {
    const records = await getUsageStatsAsync(dateKey);
    return records.map((record) => ({
      packageName: record.packageName,
      appName: record.appName,
      category: narrowAppCategory(record.category),
      dateKey: record.dateKey,
      minutesUsed: record.minutesUsed,
      sessionCount: record.sessionCount,
      firstUsedIso: record.firstUsedIso,
      lastUsedIso: record.lastUsedIso,
      peakHour: record.peakHour,
    }));
  },

  async startMonitoringService(config?: MonitoringConfig): Promise<boolean> {
    const resolved = config ?? buildDefaultMonitoringConfig();
    return startMonitoringServiceAsync(
      resolved.restrictedPackages,
      resolved.isLockedOut,
      resolved.lockoutUntilIso ?? null
    );
  },

  async stopMonitoringService(): Promise<boolean> {
    return stopMonitoringServiceAsync();
  },

  async triggerLockout(appId: string, untilIso: string): Promise<boolean> {
    return triggerLockoutAsync(appId, untilIso);
  },

  async isMonitoringServiceRunning(): Promise<boolean> {
    return isMonitoringServiceRunningAsync();
  },

  async syncEnforcementState(state: EnforcementState): Promise<boolean> {
    return syncEnforcementStateAsync(state);
  },

  async getEnforcementState(): Promise<EnforcementSnapshot> {
    return getEnforcementStateAsync();
  },

  async syncBonusMinutes(bonusMinutesRemaining: number, expiresAtIso: string): Promise<boolean> {
    return syncBonusMinutesAsync(bonusMinutesRemaining, expiresAtIso);
  },

  async getDeviceManufacturer(): Promise<string> {
    return getDeviceManufacturer();
  },
};
