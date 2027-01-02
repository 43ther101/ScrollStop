import { Platform } from 'react-native';

import { androidScreenTimeProvider } from '@/services/screenTime/androidProvider';
import { mockScreenTimeProvider } from '@/services/screenTime/mockProvider';
import type { ScreenTimeProvider } from '@/services/screenTime/types';

import { isNativeScreenTimeModuleAvailable } from '../../../modules/scrollstop-screen-time';

export function isAndroidNativeScreenTimeAvailable(): boolean {
  return Platform.OS === 'android' && isNativeScreenTimeModuleAvailable();
}

export function getScreenTimeProvider(): ScreenTimeProvider {
  if (isAndroidNativeScreenTimeAvailable()) {
    return androidScreenTimeProvider;
  }
  return mockScreenTimeProvider;
}

export const screenTimeProvider: ScreenTimeProvider = getScreenTimeProvider();

export { androidScreenTimeProvider, mockScreenTimeProvider };
export type {
  InstalledAppInfo,
  MonitoringConfig,
  PermissionKind,
  ScreenTimePermissionStatus,
  ScreenTimeProvider,
  EnforcementSnapshot,
  EnforcementState,
} from '@/services/screenTime/types';
