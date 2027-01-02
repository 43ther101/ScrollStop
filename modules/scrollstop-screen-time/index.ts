import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativePermissionStatus {
  usageAccessGranted: boolean;
  overlayGranted: boolean;
  batteryOptimizationIgnored: boolean;
  allRequiredGranted: boolean;
  platformSupported: boolean;
}

export interface NativeInstalledApp {
  packageName: string;
  appName: string;
  category: string;
  isSystemApp: boolean;
}

export interface NativeAppUsageRecord {
  packageName: string;
  appName: string;
  category: string;
  dateKey: string;
  minutesUsed: number;
  sessionCount: number;
  firstUsedIso?: string;
  lastUsedIso: string;
  peakHour?: number;
}

export interface NativeEnforcementState {
  dateKey: string;
  restrictedPackages: string[];
  remainingBudgetMs: number;
  isLockedOut: boolean;
  canEarnBonus: boolean;
}

export interface NativeEnforcementSnapshot {
  dateKey: string;
  isLockedOut: boolean;
  remainingBudgetMs: number;
  consumedMs: number;
}

export interface ScrollStopScreenTimeNativeModule {
  checkPermissionsAsync(): Promise<NativePermissionStatus>;
  openUsageAccessSettingsAsync(): Promise<boolean>;
  openOverlaySettingsAsync(): Promise<boolean>;
  openBatteryOptimizationSettingsAsync(): Promise<boolean>;
  getInstalledAppsAsync(): Promise<NativeInstalledApp[]>;
  getUsageStatsAsync(dateKey: string): Promise<NativeAppUsageRecord[]>;
  startMonitoringServiceAsync(
    restrictedPackages: string[],
    isLockedOut: boolean,
    lockoutUntilIso: string | null
  ): Promise<boolean>;
  stopMonitoringServiceAsync(): Promise<boolean>;
  triggerLockoutAsync(appId: string, untilIso: string): Promise<boolean>;
  isMonitoringServiceRunningAsync(): Promise<boolean>;
  syncEnforcementStateAsync(state: NativeEnforcementState): Promise<boolean>;
  getEnforcementStateAsync(): Promise<NativeEnforcementSnapshot>;
  syncBonusMinutesAsync(bonusMinutesRemaining: number, expiresAtIso: string): Promise<boolean>;
  getDeviceManufacturer(): string;
}

const nativeModule =
  requireOptionalNativeModule<ScrollStopScreenTimeNativeModule>('ScrollStopScreenTime');

function getRequiredNativeModule(): ScrollStopScreenTimeNativeModule {
  if (nativeModule === null) {
    throw new Error(
      'ScrollStopScreenTime native module is unavailable in this environment. Rebuild with expo-dev-client or use mockProvider.'
    );
  }
  return nativeModule;
}

export function isNativeScreenTimeModuleAvailable(): boolean {
  return nativeModule !== null;
}

export async function checkPermissionsAsync(): Promise<NativePermissionStatus> {
  return getRequiredNativeModule().checkPermissionsAsync();
}

export async function openUsageAccessSettingsAsync(): Promise<boolean> {
  return getRequiredNativeModule().openUsageAccessSettingsAsync();
}

export async function openOverlaySettingsAsync(): Promise<boolean> {
  return getRequiredNativeModule().openOverlaySettingsAsync();
}

export async function openBatteryOptimizationSettingsAsync(): Promise<boolean> {
  return getRequiredNativeModule().openBatteryOptimizationSettingsAsync();
}

export async function getInstalledAppsAsync(): Promise<NativeInstalledApp[]> {
  return getRequiredNativeModule().getInstalledAppsAsync();
}

export async function getUsageStatsAsync(dateKey: string): Promise<NativeAppUsageRecord[]> {
  return getRequiredNativeModule().getUsageStatsAsync(dateKey);
}

export async function startMonitoringServiceAsync(
  restrictedPackages: string[],
  isLockedOut: boolean,
  lockoutUntilIso: string | null
): Promise<boolean> {
  return getRequiredNativeModule().startMonitoringServiceAsync(
    restrictedPackages,
    isLockedOut,
    lockoutUntilIso
  );
}

export async function stopMonitoringServiceAsync(): Promise<boolean> {
  return getRequiredNativeModule().stopMonitoringServiceAsync();
}

export async function triggerLockoutAsync(appId: string, untilIso: string): Promise<boolean> {
  return getRequiredNativeModule().triggerLockoutAsync(appId, untilIso);
}

export async function isMonitoringServiceRunningAsync(): Promise<boolean> {
  if (nativeModule === null) {
    return false;
  }
  return nativeModule.isMonitoringServiceRunningAsync();
}

export async function syncEnforcementStateAsync(state: NativeEnforcementState): Promise<boolean> {
  return getRequiredNativeModule().syncEnforcementStateAsync(state);
}

export async function getEnforcementStateAsync(): Promise<NativeEnforcementSnapshot> {
  return getRequiredNativeModule().getEnforcementStateAsync();
}

export async function syncBonusMinutesAsync(
  bonusMinutesRemaining: number,
  expiresAtIso: string
): Promise<boolean> {
  return getRequiredNativeModule().syncBonusMinutesAsync(bonusMinutesRemaining, expiresAtIso);
}

export function getDeviceManufacturer(): string {
  if (nativeModule === null) {
    return '';
  }
  return nativeModule.getDeviceManufacturer();
}
