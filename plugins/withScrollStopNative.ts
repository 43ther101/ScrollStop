import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
} from 'expo/config-plugins';

interface ManifestPermissionEntry {
  $: {
    'android:name': string;
    'tools:ignore'?: string;
    'tools:node'?: string;
  };
}

interface ManifestServiceProperty {
  $: {
    'android:name': string;
    'android:value': string;
  };
}

interface ManifestServiceEntry {
  $: {
    'android:name': string;
    'android:enabled'?: 'true' | 'false';
    'android:exported'?: 'true' | 'false';
    'android:foregroundServiceType'?: string;
    'android:permission'?: string;
  };
  property?: ManifestServiceProperty[];
}

const REQUIRED_PERMISSIONS: readonly {
  name: string;
  toolsIgnore?: string;
}[] = [
  { name: 'android.permission.PACKAGE_USAGE_STATS', toolsIgnore: 'ProtectedPermissions' },
  { name: 'android.permission.SYSTEM_ALERT_WINDOW' },
  { name: 'android.permission.FOREGROUND_SERVICE' },
  { name: 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE' },
  { name: 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS' },
  { name: 'android.permission.POST_NOTIFICATIONS' },
];

const MONITOR_SERVICE_NAME = 'expo.modules.scrollstopscreentime.ScrollStopMonitorService';
const SPECIAL_USE_PROPERTY_NAME = 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE';
const SPECIAL_USE_PROPERTY_VALUE =
  'Monitors foreground app usage to enforce user-configured ScrollStop screen time limits';

function ensureUsesPermissions(
  manifest: AndroidConfig.Manifest.AndroidManifest
): void {
  const existing = (manifest.manifest['uses-permission'] ?? []) as ManifestPermissionEntry[];

  for (const permission of REQUIRED_PERMISSIONS) {
    const matchIndex = existing.findIndex(
      (entry) => entry.$['android:name'] === permission.name
    );

    if (matchIndex === -1) {
      const attributes: ManifestPermissionEntry['$'] = {
        'android:name': permission.name,
      };
      if (permission.toolsIgnore !== undefined) {
        attributes['tools:ignore'] = permission.toolsIgnore;
      }
      existing.push({ $: attributes });
    } else if (permission.toolsIgnore !== undefined) {
      const entry = existing[matchIndex];
      if (entry !== undefined && entry.$['tools:ignore'] === undefined) {
        entry.$['tools:ignore'] = permission.toolsIgnore;
      }
    }
  }

  manifest.manifest['uses-permission'] = existing;
}

function ensureLauncherQueryIntent(
  manifest: AndroidConfig.Manifest.AndroidManifest
): void {
  const queries = manifest.manifest.queries ?? [];
  const hasLauncherIntent = queries.some((query) =>
    (query.intent ?? []).some((intent) => {
      const hasMainAction = (intent.action ?? []).some(
        (action) => action.$['android:name'] === 'android.intent.action.MAIN'
      );
      const hasLauncherCategory = (intent.category ?? []).some(
        (category) => category.$['android:name'] === 'android.intent.category.LAUNCHER'
      );
      return hasMainAction && hasLauncherCategory;
    })
  );

  if (!hasLauncherIntent) {
    queries.push({
      intent: [
        {
          action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
          category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
        },
      ],
    });
  }

  manifest.manifest.queries = queries;
}

function ensureMonitorService(
  manifest: AndroidConfig.Manifest.AndroidManifest
): void {
  const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const services = (mainApplication.service ?? []) as ManifestServiceEntry[];

  const serviceEntry: ManifestServiceEntry = {
    $: {
      'android:name': MONITOR_SERVICE_NAME,
      'android:enabled': 'true',
      'android:exported': 'false',
      'android:foregroundServiceType': 'specialUse',
    },
    property: [
      {
        $: {
          'android:name': SPECIAL_USE_PROPERTY_NAME,
          'android:value': SPECIAL_USE_PROPERTY_VALUE,
        },
      },
    ],
  };

  const existingIndex = services.findIndex(
    (service) => service.$['android:name'] === MONITOR_SERVICE_NAME
  );

  if (existingIndex === -1) {
    services.push(serviceEntry);
  } else {
    services[existingIndex] = serviceEntry;
  }

  mainApplication.service = services;
}

export const withScrollStopNative: ConfigPlugin = (config) => {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = AndroidConfig.Manifest.ensureToolsAvailable(modConfig.modResults);
    ensureUsesPermissions(manifest);
    ensureLauncherQueryIntent(manifest);
    ensureMonitorService(manifest);
    modConfig.modResults = manifest;
    return modConfig;
  });
};

export default withScrollStopNative;
