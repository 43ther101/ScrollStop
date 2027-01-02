import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Clock,
  FlaskConical,
  Layers,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useScreenTimePermissions } from '@/hooks/useScreenTimePermissions';
import {
  simulateAddUsageMinutes,
  simulateAdvanceToNextLocalMidnight,
  simulateRapidReopen,
  simulateResetLocalStorage,
} from '@/services/devSimulatorService';
import type { InstalledAppInfo, PermissionKind } from '@/services/screenTime';
import { screenTimeProvider } from '@/services/screenTime';
import {
  selectBudgetStatus,
  selectDailyBudget,
  selectDailyHistory,
  selectUserSettings,
} from '@/store/selectors';
import { useScrollStopStore } from '@/store/useScrollStopStore';
import { getThemeColors, type SemanticColors } from '@/theme/colors';
import type { ThemePreference } from '@/types/scrollstop';

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function SettingsScreen(): React.JSX.Element {
  const systemColorScheme = useColorScheme();
  const settings = useScrollStopStore(selectUserSettings);
  const dailyBudget = useScrollStopStore(selectDailyBudget);
  const dailyHistory = useScrollStopStore(selectDailyHistory);
  const todayInterventionsCount = useScrollStopStore(
    (state) => state.todayInterventions.length
  );
  const toggleRestrictedApp = useScrollStopStore((state) => state.toggleRestrictedApp);
  const updateSettings = useScrollStopStore((state) => state.updateSettings);
  const setMaxBonusHoursPerDay = useScrollStopStore(
    (state) => state.setMaxBonusHoursPerDay
  );

  const colors = useMemo(
    () => getThemeColors(settings.theme, systemColorScheme),
    [settings.theme, systemColorScheme]
  );
  const budgetStatus = useMemo(
    () => selectBudgetStatus({ dailyBudget, settings }),
    [dailyBudget, settings]
  );

  const {
    permissions,
    isLoading,
    isNative,
    isMonitoring,
    installedApps,
    errorMessage,
    refreshPermissions,
    requestPermission,
    toggleMonitoring,
  } = useScreenTimePermissions();

  const [devSimulatorEnabled, setDevSimulatorEnabled] = useState<boolean>(true);
  const [simulatorFeedback, setSimulatorFeedback] = useState<string | null>(null);
  const [manufacturer, setManufacturer] = useState<string>('');
  const [oemGuideExpanded, setOemGuideExpanded] = useState<boolean | null>(null);

  const isLockedOut = budgetStatus.isLockedOut;
  const isVivo = /vivo|iqoo/i.test(manufacturer);
  const showOemGuide = Platform.OS === 'android';
  const oemExpanded = oemGuideExpanded ?? isVivo;

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    let isMounted = true;
    screenTimeProvider
      .getDeviceManufacturer()
      .then((value) => {
        if (isMounted) {
          setManufacturer(value);
        }
      })
      .catch((): void => undefined);
    return (): void => {
      isMounted = false;
    };
  }, []);

  const triggerHaptic = (): void => {
    if (!settings.hapticsEnabled) {
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleGrantPermission = (kind: PermissionKind): void => {
    triggerHaptic();
    void requestPermission(kind);
  };

  const handleToggleMonitoring = (): void => {
    if (isMonitoring && isLockedOut) {
      return;
    }
    triggerHaptic();
    void toggleMonitoring();
  };

  const handleRefresh = (): void => {
    triggerHaptic();
    void refreshPermissions();
  };

  const handleToggleApp = (app: InstalledAppInfo, currentlyRestricted: boolean): void => {
    if (isLockedOut && currentlyRestricted) {
      return;
    }
    triggerHaptic();
    toggleRestrictedApp({
      packageName: app.packageName,
      appName: app.appName,
      category: app.category,
      iconUri: app.iconUri,
      isRestricted: currentlyRestricted,
    });
  };

  const handleAddUsage = (): void => {
    triggerHaptic();
    setSimulatorFeedback(simulateAddUsageMinutes(15));
  };

  const handleRapidReopen = (): void => {
    triggerHaptic();
    setSimulatorFeedback(simulateRapidReopen());
  };

  const handleAdvanceMidnight = (): void => {
    triggerHaptic();
    setSimulatorFeedback(simulateAdvanceToNextLocalMidnight());
  };

  const handleResetStorage = (): void => {
    triggerHaptic();
    void simulateResetLocalStorage().then((message) => {
      setSimulatorFeedback(message);
      void refreshPermissions();
    });
  };

  const restrictedPackageSet = useMemo(
    () => new Set(settings.restrictedAppPackages),
    [settings.restrictedAppPackages]
  );

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Permissions Onboarding */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleGroup}>
              {permissions.allRequiredGranted ? (
                <ShieldCheck size={20} color={colors.safe} />
              ) : (
                <ShieldAlert size={20} color={colors.warning} />
              )}
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Permissions Onboarding
              </Text>
            </View>
            <View style={styles.headerActions}>
              <View
                style={[
                  styles.modePill,
                  {
                    backgroundColor: isNative ? colors.safeBg : colors.primaryMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modePillText,
                    { color: isNative ? colors.safe : colors.primary },
                  ]}
                >
                  {isNative ? 'NATIVE' : 'MOCK DEV'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh permissions status"
                onPress={handleRefresh}
                style={({ pressed }) => [
                  styles.iconButton,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <RefreshCw size={16} color={colors.textPrimary} />
                )}
              </Pressable>
            </View>
          </View>

          <Text style={[styles.sectionDescription, { color: colors.textSecondary }]}>
            {isNative
              ? 'Grant Android system permissions so ScrollStop can read daily app usage and pause restricted apps when your budget ends.'
              : 'Running in non-native dev mode. Permission controls use the in-memory mock provider so you can test onboarding flows safely.'}
          </Text>

          {errorMessage !== null ? (
            <View style={[styles.banner, { backgroundColor: colors.criticalBg }]}>
              <Text style={[styles.bannerText, { color: colors.critical }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          <PermissionRow
            colors={colors}
            icon={<Smartphone size={18} color={colors.primary} />}
            title="Usage Access"
            subtitle="Reads foreground app time (PACKAGE_USAGE_STATS)."
            granted={permissions.usageAccessGranted}
            grantedLabel="Granted"
            missingLabel="Required"
            buttonLabel="Grant Permission"
            onPress={() => handleGrantPermission('usage_access')}
          />

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <PermissionRow
            colors={colors}
            icon={<Layers size={18} color={colors.primary} />}
            title="Display Over Other Apps"
            subtitle="Shows the calm lockout screen (SYSTEM_ALERT_WINDOW)."
            granted={permissions.overlayGranted}
            grantedLabel="Granted"
            missingLabel="Required"
            buttonLabel="Grant Permission"
            onPress={() => handleGrantPermission('overlay')}
          />

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <PermissionRow
            colors={colors}
            icon={<BatteryCharging size={18} color={colors.primary} />}
            title="Battery Optimization"
            subtitle="Keeps background monitoring reliable all day."
            granted={permissions.batteryOptimizationIgnored}
            grantedLabel="Exempt"
            missingLabel="Recommended"
            buttonLabel="Grant Permission"
            onPress={() => handleGrantPermission('battery_optimization')}
          />

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.monitoringRow}>
            <View style={styles.rowTextBlock}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                Monitoring Service
              </Text>
              <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
                {isMonitoring
                  ? 'Active foreground polling enabled.'
                  : 'Paused. Start monitoring to enforce limits.'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={isMonitoring && isLockedOut}
              onPress={handleToggleMonitoring}
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: isMonitoring ? colors.surfaceSubtle : colors.primary,
                  borderColor: isMonitoring ? colors.border : colors.primary,
                  borderWidth: 1,
                  opacity: isMonitoring && isLockedOut ? 0.4 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: isMonitoring ? colors.textPrimary : colors.primaryText },
                ]}
              >
                {isMonitoring ? 'Stop' : 'Start Monitoring'}
              </Text>
            </Pressable>
          </View>

          {isLockedOut ? (
            <View style={[styles.lockNotice, { backgroundColor: colors.criticalBg }]}>
              <Lock size={16} color={colors.critical} />
              <Text style={[styles.lockNoticeText, { color: colors.critical }]}>
                Locked: restricted apps and monitoring stay locked until you earn a bonus hour or
                the limit resets at midnight. You can still add new apps.
              </Text>
            </View>
          ) : null}
        </View>

        {/* Restricted Apps Picker */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Restricted Apps
            </Text>
            <Text style={[styles.countBadge, { color: colors.primary }]}>
              {settings.restrictedAppPackages.length} selected
            </Text>
          </View>
          <Text style={[styles.sectionDescription, { color: colors.textSecondary }]}>
            Selected apps share your 120-minute daily budget.
          </Text>

          {installedApps.length === 0 ? (
            <View style={[styles.emptyState, { backgroundColor: colors.surfaceSubtle }]}>
              <Text style={[styles.emptyStateText, { color: colors.textSecondary }]}>
                No launchable apps loaded yet. Grant permissions and tap refresh.
              </Text>
            </View>
          ) : (
            installedApps.map((app, index) => {
              const isRestricted = restrictedPackageSet.has(app.packageName);
              return (
                <View key={app.packageName}>
                  {index > 0 ? (
                    <View style={[styles.divider, { backgroundColor: colors.border }]} />
                  ) : null}
                  <View style={styles.appRow}>
                    <View style={styles.rowTextBlock}>
                      <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                        {app.appName}
                      </Text>
                      <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
                        {app.category.toUpperCase()}
                      </Text>
                    </View>
                    <Switch
                      value={isRestricted}
                      disabled={isLockedOut && isRestricted}
                      onValueChange={() => handleToggleApp(app, isRestricted)}
                      trackColor={{ false: colors.border, true: colors.primary }}
                      thumbColor={colors.surface}
                    />
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* OEM Background Survival */}
        {showOemGuide ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: isVivo ? colors.warning : colors.border,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: oemExpanded }}
              onPress={() => setOemGuideExpanded(!oemExpanded)}
              style={styles.sectionHeaderRow}
            >
              <View style={styles.sectionTitleGroup}>
                <BatteryCharging size={20} color={isVivo ? colors.warning : colors.primary} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  OEM Background Survival
                </Text>
              </View>
              {oemExpanded ? (
                <ChevronUp size={18} color={colors.textSecondary} />
              ) : (
                <ChevronDown size={18} color={colors.textSecondary} />
              )}
            </Pressable>
            {isVivo ? (
              <Text style={[styles.sectionDescription, { color: colors.warning }]}>
                vivo / OriginOS detected: it aggressively stops background services, so complete
                these steps or lockouts may stop working.
              </Text>
            ) : null}
            {oemExpanded ? (
              <View style={styles.oemSteps}>
                <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
                  1. Battery → Background power consumption management → Don&apos;t restrict
                  background power usage
                </Text>
                <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
                  2. Privacy / Permission management → Autostart / Associated startup → Enable
                  ScrollStop
                </Text>
                <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
                  3. Lock ScrollStop in Recents so Clear All does not force-stop the monitoring
                  service
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Budget & Preferences */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Budget & Preferences
          </Text>

          <View style={styles.preferenceRow}>
            <View style={styles.rowTextBlock}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                Max Bonus Hours / Day
              </Text>
              <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
                Each earned bonus adds +60m after base reaches 0m.
              </Text>
            </View>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease max bonus hours"
                onPress={() => {
                  triggerHaptic();
                  setMaxBonusHoursPerDay(Math.max(0, settings.maxBonusHoursPerDay - 1));
                }}
                style={[styles.stepperButton, { borderColor: colors.border }]}
              >
                <Minus size={16} color={colors.textPrimary} />
              </Pressable>
              <Text style={[styles.stepperValue, { color: colors.textPrimary }]}>
                {settings.maxBonusHoursPerDay}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase max bonus hours"
                onPress={() => {
                  triggerHaptic();
                  setMaxBonusHoursPerDay(Math.min(3, settings.maxBonusHoursPerDay + 1));
                }}
                style={[styles.stepperButton, { borderColor: colors.border }]}
              >
                <Plus size={16} color={colors.textPrimary} />
              </Pressable>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.preferenceRow}>
            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
              Notifications
            </Text>
            <Switch
              value={settings.notificationsEnabled}
              onValueChange={(value) => {
                triggerHaptic();
                updateSettings({ notificationsEnabled: value });
              }}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.preferenceRow}>
            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
              Haptics
            </Text>
            <Switch
              value={settings.hapticsEnabled}
              onValueChange={(value) => updateSettings({ hapticsEnabled: value })}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.themeBlock}>
            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>Theme</Text>
            <View style={styles.themeOptionsRow}>
              {THEME_OPTIONS.map((option) => {
                const selected = settings.theme === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic();
                      updateSettings({ theme: option.value });
                    }}
                    style={[
                      styles.themeChip,
                      {
                        backgroundColor: selected
                          ? colors.primary
                          : colors.surfaceSubtle,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.themeChipText,
                        { color: selected ? colors.primaryText : colors.textPrimary },
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Dev Simulator (__DEV__ only) */}
        {__DEV__ ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionTitleGroup}>
                <FlaskConical size={20} color={colors.primary} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Dev Simulator
                </Text>
              </View>
              <Switch
                value={devSimulatorEnabled}
                onValueChange={setDevSimulatorEnabled}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.surface}
              />
            </View>

            <Text style={[styles.sectionDescription, { color: colors.textSecondary }]}>
              Development-only controls for testing thresholds, midnight rollover, and
              storage resets quickly.
            </Text>

            {devSimulatorEnabled ? (
              <View style={styles.simulatorBody}>
                <View
                  style={[
                    styles.debugStrip,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.debugText, { color: colors.textPrimary }]}>
                    Date: {dailyBudget.dateKey} | Base: {dailyBudget.baseUsedMinutes}/
                    {dailyBudget.baseLimitMinutes}m | Rem: {budgetStatus.totalRemainingMinutes}m
                  </Text>
                  <Text style={[styles.debugText, { color: colors.textSecondary }]}>
                    Bonus rem: {budgetStatus.remainingBonusMinutes}m | Locked:{' '}
                    {budgetStatus.isLockedOut ? 'YES' : 'NO'} | Events:{' '}
                    {todayInterventionsCount} | History: {dailyHistory.length}d
                  </Text>
                </View>

                <View style={styles.simButtonGrid}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleAddUsage}
                    style={({ pressed }) => [
                      styles.simButton,
                      {
                        backgroundColor: colors.primaryMuted,
                        borderColor: colors.primary,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Clock size={16} color={colors.primary} />
                    <Text style={[styles.simButtonText, { color: colors.primary }]}>
                      +15 min usage
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={handleRapidReopen}
                    style={({ pressed }) => [
                      styles.simButton,
                      {
                        backgroundColor: colors.warningBg,
                        borderColor: colors.warning,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Zap size={16} color={colors.warning} />
                    <Text style={[styles.simButtonText, { color: colors.warning }]}>
                      Simulate Rapid Reopen
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={handleAdvanceMidnight}
                    style={({ pressed }) => [
                      styles.simButton,
                      {
                        backgroundColor: colors.safeBg,
                        borderColor: colors.safe,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <RefreshCw size={16} color={colors.safe} />
                    <Text style={[styles.simButtonText, { color: colors.safe }]}>
                      Advance to Next Local Midnight
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={handleResetStorage}
                    style={({ pressed }) => [
                      styles.simButton,
                      {
                        backgroundColor: colors.criticalBg,
                        borderColor: colors.critical,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <RotateCcw size={16} color={colors.critical} />
                    <Text style={[styles.simButtonText, { color: colors.critical }]}>
                      Reset Local Storage
                    </Text>
                  </Pressable>
                </View>

                {simulatorFeedback !== null ? (
                  <View
                    style={[
                      styles.feedbackBanner,
                      { backgroundColor: colors.surfaceSubtle },
                    ]}
                  >
                    <Text style={[styles.feedbackText, { color: colors.textPrimary }]}>
                      {simulatorFeedback}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

interface PermissionRowProps {
  colors: SemanticColors;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  granted: boolean;
  grantedLabel: string;
  missingLabel: string;
  buttonLabel: string;
  onPress: () => void;
}

function PermissionRow({
  colors,
  icon,
  title,
  subtitle,
  granted,
  grantedLabel,
  missingLabel,
  buttonLabel,
  onPress,
}: PermissionRowProps): React.JSX.Element {
  return (
    <View style={styles.permissionRow}>
      <View style={[styles.permissionIconBox, { backgroundColor: colors.primaryMuted }]}>
        {icon}
      </View>
      <View style={styles.rowTextBlock}>
        <View style={styles.permissionTitleRow}>
          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: granted ? colors.safeBg : colors.warningBg },
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                { color: granted ? colors.safe : colors.warning },
              ]}
            >
              {granted ? grantedLabel : missingLabel}
            </Text>
          </View>
        </View>
        <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
        {!granted ? (
          <Pressable
            accessibilityRole="button"
            onPress={onPress}
            style={({ pressed }) => [
              styles.grantButton,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.grantButtonText, { color: colors.primaryText }]}>
              {buttonLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 32,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  sectionDescription: {
    fontSize: 14,
    lineHeight: 20,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  modePillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    borderRadius: 10,
    padding: 10,
  },
  bannerText: {
    fontSize: 13,
    lineHeight: 18,
  },
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  permissionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  permissionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  rowTextBlock: {
    flex: 1,
    gap: 4,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  grantButton: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  grantButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  monitoringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  primaryButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  primaryButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    opacity: 0.6,
  },
  countBadge: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  emptyState: {
    padding: 12,
    borderRadius: 10,
  },
  emptyStateText: {
    fontSize: 13,
    lineHeight: 18,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  preferenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepperButton: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    fontSize: 16,
    fontWeight: '600',
    minWidth: 20,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  themeBlock: {
    gap: 10,
    paddingVertical: 4,
  },
  themeOptionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  themeChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  lockNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 10,
    padding: 10,
  },
  lockNoticeText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  oemSteps: {
    gap: 8,
  },
  simulatorBody: {
    gap: 12,
  },
  debugStrip: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  debugText: {
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  simButtonGrid: {
    gap: 8,
  },
  simButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  simButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  feedbackBanner: {
    borderRadius: 10,
    padding: 10,
  },
  feedbackText: {
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
});
