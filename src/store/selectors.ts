import { getMsUntilLocalMidnight } from '@/services/midnightResetService';
import type { ScrollStopStoreState } from '@/store/useScrollStopStore';
import type {
  BonusTask,
  BudgetStatus,
  ThemePreference,
  DailyBudgetState,
  DailyHistoryEntry,
  RestrictedApp,
  UserSettings,
} from '@/types/scrollstop';

export interface BudgetStatusInput {
  dailyBudget: DailyBudgetState;
  settings: Pick<UserSettings, 'maxBonusHoursPerDay'>;
}

export function selectBudgetStatus(
  state: BudgetStatusInput,
  now: Date = new Date()
): BudgetStatus {
  const { dailyBudget, settings } = state;

  const remainingBaseMinutes = Math.max(
    0,
    dailyBudget.baseLimitMinutes - dailyBudget.baseUsedMinutes
  );
  const remainingBonusMinutes = Math.max(
    0,
    dailyBudget.bonusMinutesEarned - dailyBudget.bonusMinutesUsed
  );
  const totalRemainingMinutes = remainingBaseMinutes + remainingBonusMinutes;
  const totalAllowance = dailyBudget.baseLimitMinutes + dailyBudget.bonusMinutesEarned;

  const clampedBaseUsed = Math.min(
    dailyBudget.baseLimitMinutes,
    Math.max(0, dailyBudget.baseUsedMinutes)
  );
  const clampedBonusUsed = Math.min(
    dailyBudget.bonusMinutesEarned,
    Math.max(0, dailyBudget.bonusMinutesUsed)
  );
  const totalUsed = clampedBaseUsed + clampedBonusUsed;

  const percentUsed =
    totalAllowance <= 0
      ? 100
      : Math.min(100, Math.max(0, Math.round((totalUsed / totalAllowance) * 10000) / 100));

  const isLockedOut = totalRemainingMinutes <= 0;
  const canEarnBonus =
    remainingBaseMinutes === 0 && dailyBudget.bonusHoursEarnedToday < settings.maxBonusHoursPerDay;
  const msUntilMidnight = getMsUntilLocalMidnight(now);

  return {
    remainingBaseMinutes,
    remainingBonusMinutes,
    totalRemainingMinutes,
    percentUsed,
    isLockedOut,
    canEarnBonus,
    msUntilMidnight,
  };
}

// Primitive/stable selectors: safe to subscribe to directly (no fresh objects).
export function selectRemainingBaseMinutes(state: BudgetStatusInput): number {
  return Math.max(0, state.dailyBudget.baseLimitMinutes - state.dailyBudget.baseUsedMinutes);
}

export function selectRemainingBonusMinutes(state: BudgetStatusInput): number {
  return Math.max(0, state.dailyBudget.bonusMinutesEarned - state.dailyBudget.bonusMinutesUsed);
}

export function selectBonusHoursEarnedToday(state: BudgetStatusInput): number {
  return state.dailyBudget.bonusHoursEarnedToday;
}

export function selectMaxBonusHoursPerDay(state: BudgetStatusInput): number {
  return state.settings.maxBonusHoursPerDay;
}

export function selectTasks(state: ScrollStopStoreState): BonusTask[] {
  return state.tasks;
}

export function selectHapticsEnabled(state: ScrollStopStoreState): boolean {
  return state.settings.hapticsEnabled;
}

export function selectThemePreference(state: ScrollStopStoreState): ThemePreference {
  return state.settings.theme;
}

export function selectHasHydrated(state: ScrollStopStoreState): boolean {
  return state._hasHydrated;
}

export function selectDailyBudget(state: ScrollStopStoreState): DailyBudgetState {
  return state.dailyBudget;
}

export function selectRestrictedApps(state: ScrollStopStoreState): RestrictedApp[] {
  return state.restrictedApps;
}

export function selectUserSettings(state: ScrollStopStoreState): UserSettings {
  return state.settings;
}

export function selectDailyHistory(state: ScrollStopStoreState): DailyHistoryEntry[] {
  return state.dailyHistory;
}
