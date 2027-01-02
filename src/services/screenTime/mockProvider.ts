import type {
  EnforcementSnapshot,
  EnforcementState,
  InstalledAppInfo,
  MonitoringConfig,
  PermissionKind,
  ScreenTimePermissionStatus,
  ScreenTimeProvider,
} from '@/services/screenTime/types';
import { useScrollStopStore } from '@/store/useScrollStopStore';
import type { AppUsageRecord, RestrictedApp } from '@/types/scrollstop';

export const MOCK_INSTALLED_APPS: readonly InstalledAppInfo[] = [
  {
    packageName: 'com.instagram.android',
    appName: 'Instagram',
    category: 'social',
    isSystemApp: false,
  },
  {
    packageName: 'com.zhiliaoapp.musically',
    appName: 'TikTok',
    category: 'social',
    isSystemApp: false,
  },
  {
    packageName: 'com.google.android.youtube',
    appName: 'YouTube',
    category: 'video',
    isSystemApp: false,
  },
  {
    packageName: 'com.twitter.android',
    appName: 'X',
    category: 'social',
    isSystemApp: false,
  },
  {
    packageName: 'com.reddit.frontpage',
    appName: 'Reddit',
    category: 'social',
    isSystemApp: false,
  },
  {
    packageName: 'com.snapchat.android',
    appName: 'Snapchat',
    category: 'messaging',
    isSystemApp: false,
  },
  {
    packageName: 'com.discord',
    appName: 'Discord',
    category: 'messaging',
    isSystemApp: false,
  },
  {
    packageName: 'tv.twitch.android.app',
    appName: 'Twitch',
    category: 'video',
    isSystemApp: false,
  },
];

interface MockProviderState {
  usageAccessGranted: boolean;
  overlayGranted: boolean;
  batteryOptimizationIgnored: boolean;
  monitoringRunning: boolean;
  lastLockoutTarget: { appId: string; untilIso: string } | null;
}

const DEFAULT_MOCK_STATE: MockProviderState = {
  usageAccessGranted: false,
  overlayGranted: false,
  batteryOptimizationIgnored: false,
  monitoringRunning: false,
  lastLockoutTarget: null,
};

let mockState: MockProviderState = { ...DEFAULT_MOCK_STATE };

function buildPermissionStatus(): ScreenTimePermissionStatus {
  return {
    usageAccessGranted: mockState.usageAccessGranted,
    overlayGranted: mockState.overlayGranted,
    batteryOptimizationIgnored: mockState.batteryOptimizationIgnored,
    allRequiredGranted: mockState.usageAccessGranted && mockState.overlayGranted,
    platformSupported: false,
  };
}

export function setMockPermissionStatus(
  partial: Partial<
    Pick<
      ScreenTimePermissionStatus,
      'usageAccessGranted' | 'overlayGranted' | 'batteryOptimizationIgnored'
    >
  >
): ScreenTimePermissionStatus {
  mockState = {
    ...mockState,
    ...partial,
  };
  return buildPermissionStatus();
}

export function getMockLastLockoutTarget(): { appId: string; untilIso: string } | null {
  return mockState.lastLockoutTarget;
}

export function resetMockScreenTimeProvider(): void {
  mockState = { ...DEFAULT_MOCK_STATE };
}

export const mockScreenTimeProvider: ScreenTimeProvider = {
  isNative: false,

  async checkPermissions(): Promise<ScreenTimePermissionStatus> {
    return buildPermissionStatus();
  },

  async requestPermissions(
    permission?: PermissionKind
  ): Promise<ScreenTimePermissionStatus> {
    if (permission === 'usage_access') {
      mockState.usageAccessGranted = true;
    } else if (permission === 'overlay') {
      mockState.overlayGranted = true;
    } else if (permission === 'battery_optimization') {
      mockState.batteryOptimizationIgnored = true;
    } else {
      mockState.usageAccessGranted = true;
      mockState.overlayGranted = true;
    }
    return buildPermissionStatus();
  },

  async getInstalledApps(): Promise<InstalledAppInfo[]> {
    return MOCK_INSTALLED_APPS.map((app) => ({ ...app }));
  },

  async getRestrictedApps(): Promise<RestrictedApp[]> {
    const state = useScrollStopStore.getState();
    const restrictedPackageSet = new Set(state.settings.restrictedAppPackages);
    const catalogByPackage = new Map(
      MOCK_INSTALLED_APPS.map((app) => [app.packageName, app])
    );

    const results: RestrictedApp[] = [];
    const seen = new Set<string>();

    for (const app of state.restrictedApps) {
      if (!app.isRestricted && !restrictedPackageSet.has(app.packageName)) {
        continue;
      }
      results.push({ ...app, isRestricted: true });
      seen.add(app.packageName);
    }

    for (const pkg of state.settings.restrictedAppPackages) {
      if (seen.has(pkg)) {
        continue;
      }
      const catalogApp = catalogByPackage.get(pkg);
      results.push({
        packageName: pkg,
        appName: catalogApp?.appName ?? pkg,
        category: catalogApp?.category ?? 'other',
        isRestricted: true,
      });
    }

    return results;
  },

  async getUsageStats(dateKey: string): Promise<AppUsageRecord[]> {
    const state = useScrollStopStore.getState();
    const storedForDate = state.todayAppUsage.filter(
      (record) => record.dateKey === dateKey
    );
    if (storedForDate.length > 0) {
      return storedForDate.map((record) => ({ ...record }));
    }

    const totalUsed =
      state.dailyBudget.dateKey === dateKey
        ? state.dailyBudget.baseUsedMinutes + state.dailyBudget.bonusMinutesUsed
        : 0;

    if (totalUsed <= 0) {
      return [];
    }

    const restricted = await this.getRestrictedApps();
    const targetApps: readonly Pick<InstalledAppInfo, 'packageName' | 'appName' | 'category'>[] =
      restricted.length > 0 ? restricted : MOCK_INSTALLED_APPS.slice(0, 3);

    const baseShare = Math.floor(totalUsed / targetApps.length);
    const remainder = totalUsed - baseShare * targetApps.length;
    const now = new Date();
    const nowIso = now.toISOString();
    const peakHour = now.getHours();

    return targetApps
      .map((app, index) => {
        const minutesUsed = baseShare + (index === 0 ? remainder : 0);
        return {
          packageName: app.packageName,
          appName: app.appName,
          category: app.category,
          dateKey,
          minutesUsed,
          sessionCount: Math.max(1, Math.ceil(minutesUsed / 10)),
          lastUsedIso: nowIso,
          peakHour,
        };
      })
      .filter((record) => record.minutesUsed > 0);
  },

  async startMonitoringService(_config?: MonitoringConfig): Promise<boolean> {
    mockState.monitoringRunning = true;
    return true;
  },

  async stopMonitoringService(): Promise<boolean> {
    mockState.monitoringRunning = false;
    return true;
  },

  async triggerLockout(appId: string, untilIso: string): Promise<boolean> {
    mockState.lastLockoutTarget = { appId, untilIso };
    return true;
  },

  async isMonitoringServiceRunning(): Promise<boolean> {
    return mockState.monitoringRunning;
  },

  async syncEnforcementState(_state: EnforcementState): Promise<boolean> {
    return true;
  },

  async getEnforcementState(): Promise<EnforcementSnapshot> {
    const { dailyBudget } = useScrollStopStore.getState();
    const remainingMinutes =
      Math.max(0, dailyBudget.baseLimitMinutes - dailyBudget.baseUsedMinutes) +
      Math.max(0, dailyBudget.bonusMinutesEarned - dailyBudget.bonusMinutesUsed);
    return {
      dateKey: dailyBudget.dateKey,
      isLockedOut: remainingMinutes <= 0,
      remainingBudgetMs: remainingMinutes * 60_000,
      consumedMs: 0,
    };
  },

  async syncBonusMinutes(_bonusMinutesRemaining: number, _expiresAtIso: string): Promise<boolean> {
    return true;
  },

  async getDeviceManufacturer(): Promise<string> {
    return '';
  },
};
