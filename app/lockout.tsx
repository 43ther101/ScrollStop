import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { syncUsageAndEnforcement } from '@/hooks/useUsageSync';
import { getMsUntilLocalMidnight } from '@/services/midnightResetService';
import {
  selectBonusHoursEarnedToday,
  selectDailyBudget,
  selectHasHydrated,
  selectMaxBonusHoursPerDay,
  selectRemainingBaseMinutes,
  selectRemainingBonusMinutes,
  selectRestrictedApps,
  selectUserSettings,
} from '@/store/selectors';
import { useScrollStopStore } from '@/store/useScrollStopStore';
import { getThemeColors } from '@/theme/colors';

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function LockoutScreen(): React.JSX.Element {
  const router = useRouter();
  const params = useLocalSearchParams<{ pkg?: string | string[]; app?: string | string[] }>();
  const systemColorScheme = useColorScheme();

  const hydrated = useScrollStopStore(selectHasHydrated);
  const settings = useScrollStopStore(selectUserSettings);
  const dailyBudget = useScrollStopStore(selectDailyBudget);
  const restrictedApps = useScrollStopStore(selectRestrictedApps);
  const remainingBaseMinutes = useScrollStopStore(selectRemainingBaseMinutes);
  const remainingBonusMinutes = useScrollStopStore(selectRemainingBonusMinutes);
  const bonusHoursEarnedToday = useScrollStopStore(selectBonusHoursEarnedToday);
  const maxBonusHoursPerDay = useScrollStopStore(selectMaxBonusHoursPerDay);

  const colors = useMemo(
    () => getThemeColors(settings.theme, systemColorScheme),
    [settings.theme, systemColorScheme]
  );

  const [msUntilMidnight, setMsUntilMidnight] = useState<number>(() =>
    getMsUntilLocalMidnight(new Date())
  );
  const [syncSettled, setSyncSettled] = useState<boolean>(() => Platform.OS !== 'android');

  const blockedPackage = firstParam(params.pkg) ?? firstParam(params.app);
  const blockedAppName = useMemo(() => {
    if (blockedPackage === undefined || blockedPackage.length === 0) {
      return null;
    }
    const match = restrictedApps.find((app) => app.packageName === blockedPackage);
    return match?.appName ?? blockedPackage;
  }, [blockedPackage, restrictedApps]);

  const totalRemainingMinutes = remainingBaseMinutes + remainingBonusMinutes;
  const canEarnBonus = remainingBaseMinutes === 0 && bonusHoursEarnedToday < maxBonusHoursPerDay;

  useEffect(() => {
    const id = setInterval(() => {
      setMsUntilMidnight(getMsUntilLocalMidnight(new Date()));
    }, 1000);
    return (): void => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!hydrated || Platform.OS !== 'android') {
      return;
    }
    let cancelled = false;
    void syncUsageAndEnforcement().finally(() => {
      if (!cancelled) {
        setSyncSettled(true);
      }
    });
    return (): void => {
      cancelled = true;
    };
  }, [hydrated]);

  useEffect(() => {
    if (hydrated && syncSettled && totalRemainingMinutes > 0) {
      router.replace('/(tabs)');
    }
  }, [hydrated, syncSettled, totalRemainingMinutes, router]);

  if (!hydrated || (!syncSettled && totalRemainingMinutes > 0)) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.iconCircle, { backgroundColor: colors.criticalBg }]}>
          <Lock size={32} color={colors.critical} />
        </View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Daily Limit Reached</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {blockedAppName !== null
            ? `${blockedAppName} is locked for the rest of today.`
            : 'Your restricted apps are locked for the rest of today.'}
        </Text>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>Base time</Text>
            <Text style={[styles.rowValue, { color: colors.textPrimary }]}>
              {dailyBudget.baseUsedMinutes}/{dailyBudget.baseLimitMinutes}m used
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>Bonus time</Text>
            <Text style={[styles.rowValue, { color: colors.textPrimary }]}>
              {dailyBudget.bonusMinutesUsed}/{dailyBudget.bonusMinutesEarned}m used
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>Bonus hours</Text>
            <Text style={[styles.rowValue, { color: colors.textPrimary }]}>
              {bonusHoursEarnedToday}/{maxBonusHoursPerDay} earned
            </Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>Resets at midnight in</Text>
          <Text style={[styles.countdown, { color: colors.textPrimary }]}>
            {formatCountdown(msUntilMidnight)}
          </Text>
        </View>

        {canEarnBonus ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(tabs)/tasks')}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.primaryButtonText, { color: colors.primaryText }]}>
              Earn +60m Bonus Hour
            </Text>
          </Pressable>
        ) : (
          <View style={[styles.capCard, { backgroundColor: colors.warningBg }]}>
            <Text style={[styles.capText, { color: colors.warning }]}>
              You have used today&apos;s bonus hours. Restricted apps unlock again at midnight.
            </Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/(tabs)')}
          style={({ pressed }) => [
            styles.secondaryButton,
            { borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.secondaryButtonText, { color: colors.textPrimary }]}>
            View Dashboard
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  card: {
    alignSelf: 'stretch',
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowLabel: {
    fontSize: 14,
  },
  rowValue: {
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  countdown: {
    fontSize: 36,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  primaryButton: {
    alignSelf: 'stretch',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '700',
  },
  capCard: {
    alignSelf: 'stretch',
    borderRadius: 14,
    padding: 14,
  },
  capText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    fontWeight: '600',
  },
  secondaryButton: {
    alignSelf: 'stretch',
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
