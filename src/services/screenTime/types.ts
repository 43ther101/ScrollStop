import type { AppCategory, AppUsageRecord, RestrictedApp } from '@/types/scrollstop';

export type PermissionKind = 'usage_access' | 'overlay' | 'battery_optimization';

export interface ScreenTimePermissionStatus {
  usageAccessGranted: boolean;
  overlayGranted: boolean;
  batteryOptimizationIgnored: boolean;
  allRequiredGranted: boolean;
  platformSupported: boolean;
}

export interface InstalledAppInfo {
  packageName: string;
  appName: string;
  category: AppCategory;
  isSystemApp: boolean;
  iconUri?: string;
}

export interface MonitoringConfig {
  restrictedPackages: string[];
  isLockedOut: boolean;
  lockoutUntilIso?: string;
}

export interface ScreenTimeProvider {
  readonly isNative: boolean;
  checkPermissions(): Promise<ScreenTimePermissionStatus>;
  requestPermissions(permission?: PermissionKind): Promise<ScreenTimePermissionStatus>;
  getInstalledApps(): Promise<InstalledAppInfo[]>;
  getRestrictedApps(): Promise<RestrictedApp[]>;
  getUsageStats(dateKey: string): Promise<AppUsageRecord[]>;
  startMonitoringService(config?: MonitoringConfig): Promise<boolean>;
  stopMonitoringService(): Promise<boolean>;
  triggerLockout(appId: string, untilIso: string): Promise<boolean>;
  isMonitoringServiceRunning(): Promise<boolean>;
}
