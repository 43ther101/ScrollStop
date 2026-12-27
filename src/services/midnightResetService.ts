import type {
  AppUsageRecord,
  DailyBudgetState,
  DailyHistoryEntry,
} from '@/types/scrollstop';

export const DAILY_BASE_LIMIT_MINUTES = 120;
export const BONUS_HOUR_MINUTES = 60;

export interface DailyHistoryArchiveInput {
  completedTasksCount: number;
  interventionsCount: number;
  appUsage: AppUsageRecord[];
}

export function getLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getNextLocalMidnight(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
}

export function getMsUntilLocalMidnight(now: Date = new Date()): number {
  return Math.max(0, getNextLocalMidnight(now).getTime() - now.getTime());
}

export function shouldResetForNewDay(storedDateKey: string, now: Date = new Date()): boolean {
  if (!storedDateKey) {
    return true;
  }
  return storedDateKey !== getLocalDateKey(now);
}

export function createFreshDailyBudget(
  dateKey: string,
  now: Date = new Date()
): DailyBudgetState {
  return {
    dateKey,
    baseLimitMinutes: DAILY_BASE_LIMIT_MINUTES,
    baseUsedMinutes: 0,
    bonusMinutesEarned: 0,
    bonusMinutesUsed: 0,
    bonusHoursEarnedToday: 0,
    firedThresholds: [],
    lastUpdatedIso: now.toISOString(),
  };
}

export function createDailyHistoryEntry(
  budget: DailyBudgetState,
  options: DailyHistoryArchiveInput
): DailyHistoryEntry {
  return {
    dateKey: budget.dateKey,
    baseUsedMinutes: budget.baseUsedMinutes,
    bonusMinutesEarned: budget.bonusMinutesEarned,
    bonusMinutesUsed: budget.bonusMinutesUsed,
    bonusHoursEarned: budget.bonusHoursEarnedToday,
    completedTasksCount: options.completedTasksCount,
    interventionsCount: options.interventionsCount,
    appUsage: options.appUsage,
  };
}
