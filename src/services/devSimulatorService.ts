import { getLocalDateKey, getNextLocalMidnight } from '@/services/midnightResetService';
import { screenTimeProvider } from '@/services/screenTime';
import { resetMockScreenTimeProvider } from '@/services/screenTime/mockProvider';
import { selectBudgetStatus } from '@/store/selectors';
import { useScrollStopStore } from '@/store/useScrollStopStore';
import type { AppCategory, AppUsageRecord, InterventionEvent } from '@/types/scrollstop';

const DEFAULT_SAMPLE_APP: {
  packageName: string;
  appName: string;
  category: AppCategory;
} = {
  packageName: 'com.instagram.android',
  appName: 'Instagram',
  category: 'social',
};

function resolveTargetApp(): {
  packageName: string;
  appName: string;
  category: AppCategory;
} {
  const state = useScrollStopStore.getState();
  const firstRestricted = state.restrictedApps.find((app) => app.isRestricted);
  if (firstRestricted !== undefined) {
    return {
      packageName: firstRestricted.packageName,
      appName: firstRestricted.appName,
      category: firstRestricted.category,
    };
  }
  const firstPackage = state.settings.restrictedAppPackages[0];
  if (firstPackage !== undefined) {
    return {
      packageName: firstPackage,
      appName: firstPackage,
      category: 'other',
    };
  }
  return DEFAULT_SAMPLE_APP;
}

function parseDateKeyLocal(dateKey: string): Date | null {
  const parts = dateKey.split('-');
  if (parts.length !== 3) {
    return null;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function simulateAddUsageMinutes(minutes = 15): string {
  const now = new Date();
  const dateKey = getLocalDateKey(now);
  const store = useScrollStopStore.getState();
  store.recordUsageMinutes(minutes, now);

  const target = resolveTargetApp();
  const latestState = useScrollStopStore.getState();
  const currentUsage = latestState.todayAppUsage;
  const existingIndex = currentUsage.findIndex(
    (item) => item.packageName === target.packageName && item.dateKey === latestState.dailyBudget.dateKey
  );

  let nextUsage: AppUsageRecord[];
  if (existingIndex === -1) {
    nextUsage = [
      ...currentUsage,
      {
        packageName: target.packageName,
        appName: target.appName,
        category: target.category,
        dateKey: latestState.dailyBudget.dateKey || dateKey,
        minutesUsed: minutes,
        sessionCount: 1,
        firstUsedIso: now.toISOString(),
        lastUsedIso: now.toISOString(),
        peakHour: now.getHours(),
      },
    ];
  } else {
    nextUsage = currentUsage.map((item, idx) =>
      idx === existingIndex
        ? {
            ...item,
            minutesUsed: item.minutesUsed + minutes,
            sessionCount: item.sessionCount + 1,
            lastUsedIso: now.toISOString(),
            peakHour: now.getHours(),
          }
        : item
    );
  }

  latestState.setTodayAppUsage(nextUsage);
  const status = selectBudgetStatus(useScrollStopStore.getState(), now);

  return `Added +${minutes}m to ${target.appName}. Remaining: ${status.totalRemainingMinutes}m (${status.percentUsed}% used).`;
}

export function simulateRapidReopen(): string {
  const now = new Date();
  const state = useScrollStopStore.getState();
  const target = resolveTargetApp();
  const dateKey = state.dailyBudget.dateKey || getLocalDateKey(now);

  const event: InterventionEvent = {
    id: `sim-rapid-${now.getTime()}`,
    dateKey,
    trigger: 'rapid_reopen',
    action: 'friction_prompt',
    timestampIso: now.toISOString(),
    packageName: target.packageName,
    outcome: 'dismissed',
  };

  state.recordInterventionEvent(event);

  const currentUsage = state.todayAppUsage;
  const existingIndex = currentUsage.findIndex(
    (item) => item.packageName === target.packageName && item.dateKey === dateKey
  );

  const nextUsage: AppUsageRecord[] =
    existingIndex === -1
      ? [
          ...currentUsage,
          {
            packageName: target.packageName,
            appName: target.appName,
            category: target.category,
            dateKey,
            minutesUsed: 0,
            sessionCount: 3,
            firstUsedIso: now.toISOString(),
            lastUsedIso: now.toISOString(),
            peakHour: now.getHours(),
          },
        ]
      : currentUsage.map((item, idx) =>
          idx === existingIndex
            ? {
                ...item,
                sessionCount: item.sessionCount + 3,
                lastUsedIso: now.toISOString(),
                peakHour: now.getHours(),
              }
            : item
        );

  state.setTodayAppUsage(nextUsage);
  const totalInterventions = useScrollStopStore.getState().todayInterventions.length;

  return `Simulated rapid reopen for ${target.appName}. Interventions today: ${totalInterventions}.`;
}

export function simulateAdvanceToNextLocalMidnight(): string {
  const state = useScrollStopStore.getState();
  const now = new Date();
  const storedDate = parseDateKeyLocal(state.dailyBudget.dateKey);
  const referenceDate =
    storedDate !== null && storedDate.getTime() > now.getTime() ? storedDate : now;

  const nextMidnight = getNextLocalMidnight(referenceDate);
  const didReset = state.checkAndApplyMidnightReset(nextMidnight);
  const afterState = useScrollStopStore.getState();

  if (didReset) {
    return `Advanced to ${afterState.dailyBudget.dateKey} (00:00 local). Budget reset to 120m. History days: ${afterState.dailyHistory.length}.`;
  }
  return `No reset applied (date key: ${afterState.dailyBudget.dateKey}). Ensure store hydration is complete.`;
}

export async function simulateResetLocalStorage(): Promise<string> {
  await useScrollStopStore.getState().resetLocalStorage();
  if (!screenTimeProvider.isNative) {
    resetMockScreenTimeProvider();
  }
  return 'Local AsyncStorage cleared and state reset to a fresh 120m day.';
}
