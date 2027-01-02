import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  BONUS_HOUR_MINUTES,
  createDailyHistoryEntry,
  createFreshDailyBudget,
  getLocalDateKey,
  shouldResetForNewDay,
} from '@/services/midnightResetService';
import {
  createTaskId,
  normalizeNewTask,
  verifyTaskCompletion,
  type NewTaskInput,
  type TaskActionResult,
  type TaskVerificationPayload,
} from '@/services/taskVerificationService';
import type {
  AppUsageRecord,
  BonusGrantResult,
  BonusTask,
  DailyBudgetState,
  DailyHistoryEntry,
  InterventionEvent,
  InterventionThreshold,
  RestrictedApp,
  UserSettings,
} from '@/types/scrollstop';

export const SCROLLSTOP_STORAGE_KEY = 'scrollstop-store-v1';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  restrictedAppPackages: [],
  maxBonusHoursPerDay: 1,
  notificationsEnabled: true,
  nudgesEnabled: true,
  rapidReopenAlertsEnabled: true,
  hapticsEnabled: true,
  theme: 'system',
};

export interface ScrollStopPersistedState {
  dailyBudget: DailyBudgetState;
  restrictedApps: RestrictedApp[];
  settings: UserSettings;
  todayAppUsage: AppUsageRecord[];
  todayInterventions: InterventionEvent[];
  tasks: BonusTask[];
  dailyHistory: DailyHistoryEntry[];
  lastSyncedMinutesByPackage: Record<string, number>;
  pendingBaselinePackages: string[];
}

export interface ScrollStopStoreState extends ScrollStopPersistedState {
  _hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  checkAndApplyMidnightReset: (now?: Date) => boolean;
  recordUsageMinutes: (minutesDelta: number, now?: Date) => void;
  syncNativeUsage: (records: AppUsageRecord[], now?: Date) => void;
  setRestrictedApps: (apps: RestrictedApp[]) => void;
  toggleRestrictedApp: (app: RestrictedApp) => void;
  updateSettings: (partial: Partial<UserSettings>) => void;
  setMaxBonusHoursPerDay: (maxHours: number) => void;
  markThresholdFired: (threshold: InterventionThreshold, now?: Date) => void;
  setTodayAppUsage: (usage: AppUsageRecord[]) => void;
  recordInterventionEvent: (event: InterventionEvent) => void;
  addTask: (input: NewTaskInput) => BonusTask | null;
  removeTask: (taskId: string) => void;
  startTask: (taskId: string, now?: Date) => void;
  cancelTask: (taskId: string) => void;
  pauseTask: (taskId: string, now?: Date) => void;
  resumeTask: (taskId: string, now?: Date) => void;
  completeTask: (
    taskId: string,
    payload: TaskVerificationPayload,
    now?: Date
  ) => TaskActionResult;
  awardBonusHour: (taskId: string) => BonusGrantResult;
  resetLocalStorage: () => Promise<void>;
}

function clampMaxBonusHours(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.floor(value));
}

function extractRestrictedPackageNames(apps: RestrictedApp[]): string[] {
  return apps.filter((app) => app.isRestricted).map((app) => app.packageName);
}

function isBudgetExhausted(state: Pick<ScrollStopStoreState, 'dailyBudget'>): boolean {
  const budget = state.dailyBudget;
  const remainingBase = Math.max(0, budget.baseLimitMinutes - budget.baseUsedMinutes);
  const remainingBonus = Math.max(0, budget.bonusMinutesEarned - budget.bonusMinutesUsed);
  return remainingBase + remainingBonus <= 0;
}

function removesRestrictedPackage(previousPackages: string[], nextPackages: string[]): boolean {
  const nextSet = new Set(nextPackages);
  return previousPackages.some((pkg) => !nextSet.has(pkg));
}

function computePendingBaselinePackages(
  previousPackages: string[],
  nextPackages: string[],
  baseline: Record<string, number>,
  pending: string[]
): string[] {
  const nextSet = new Set(nextPackages);
  const previousSet = new Set(previousPackages);
  const result = pending.filter((pkg) => nextSet.has(pkg));
  for (const pkg of nextPackages) {
    if (
      !previousSet.has(pkg) &&
      !Object.prototype.hasOwnProperty.call(baseline, pkg) &&
      !result.includes(pkg)
    ) {
      result.push(pkg);
    }
  }
  return result;
}

function createInitialPersistedState(): ScrollStopPersistedState {
  const now = new Date();
  return {
    dailyBudget: createFreshDailyBudget(getLocalDateKey(now), now),
    restrictedApps: [],
    settings: { ...DEFAULT_USER_SETTINGS },
    todayAppUsage: [],
    todayInterventions: [],
    tasks: [],
    dailyHistory: [],
    lastSyncedMinutesByPackage: {},
    pendingBaselinePackages: [],
  };
}

export const useScrollStopStore = create<ScrollStopStoreState>()(
  persist(
    (set, get) => ({
      ...createInitialPersistedState(),
      _hasHydrated: false,

      setHasHydrated: (hydrated: boolean): void => {
        set({ _hasHydrated: hydrated });
      },

      checkAndApplyMidnightReset: (now: Date = new Date()): boolean => {
        const state = get();
        if (!state._hasHydrated) {
          return false;
        }
        if (!shouldResetForNewDay(state.dailyBudget.dateKey, now)) {
          return false;
        }

        const completedTasksCount = state.tasks.filter((task) => {
          if (task.status !== 'completed') {
            return false;
          }
          if (!task.completedAtIso) {
            return true;
          }
          return getLocalDateKey(new Date(task.completedAtIso)) === state.dailyBudget.dateKey;
        }).length;

        const historyEntry = createDailyHistoryEntry(state.dailyBudget, {
          completedTasksCount,
          interventionsCount: state.todayInterventions.length,
          appUsage: state.todayAppUsage,
        });

        const updatedHistory = [
          ...state.dailyHistory.filter((entry) => entry.dateKey !== historyEntry.dateKey),
          historyEntry,
        ];

        set({
          dailyBudget: createFreshDailyBudget(getLocalDateKey(now), now),
          todayAppUsage: [],
          todayInterventions: [],
          dailyHistory: updatedHistory,
          lastSyncedMinutesByPackage: {},
          pendingBaselinePackages: [],
        });

        return true;
      },

      recordUsageMinutes: (minutesDelta: number, now: Date = new Date()): void => {
        if (!get()._hasHydrated) {
          return;
        }
        if (minutesDelta <= 0 || !Number.isFinite(minutesDelta)) {
          return;
        }

        get().checkAndApplyMidnightReset(now);

        const currentBudget = get().dailyBudget;
        const remainingBase = Math.max(
          0,
          currentBudget.baseLimitMinutes - currentBudget.baseUsedMinutes
        );
        const baseConsumption = Math.min(minutesDelta, remainingBase);
        const overflowMinutes = Math.max(0, minutesDelta - baseConsumption);
        const remainingBonus = Math.max(
          0,
          currentBudget.bonusMinutesEarned - currentBudget.bonusMinutesUsed
        );
        const bonusConsumption = Math.min(overflowMinutes, remainingBonus);

        set({
          dailyBudget: {
            ...currentBudget,
            baseUsedMinutes: Math.min(
              currentBudget.baseLimitMinutes,
              currentBudget.baseUsedMinutes + baseConsumption
            ),
            bonusMinutesUsed: Math.min(
              currentBudget.bonusMinutesEarned,
              currentBudget.bonusMinutesUsed + bonusConsumption
            ),
            lastUpdatedIso: now.toISOString(),
          },
        });
      },

      syncNativeUsage: (records: AppUsageRecord[], now: Date = new Date()): void => {
        if (!get()._hasHydrated) {
          return;
        }

        get().checkAndApplyMidnightReset(now);

        const state = get();
        const restricted = new Set(state.settings.restrictedAppPackages);
        const currentDateKey = state.dailyBudget.dateKey;
        const nextBaseline: Record<string, number> = { ...state.lastSyncedMinutesByPackage };
        const pending = new Set(state.pendingBaselinePackages);
        const seeded = new Set<string>();
        let delta = 0;
        for (const record of records) {
          if (
            !restricted.has(record.packageName) ||
            record.dateKey !== currentDateKey ||
            !Number.isFinite(record.minutesUsed)
          ) {
            continue;
          }
          const prev = nextBaseline[record.packageName] ?? 0;
          if (pending.has(record.packageName)) {
            seeded.add(record.packageName);
          } else {
            delta += Math.max(0, record.minutesUsed - prev);
          }
          nextBaseline[record.packageName] = Math.max(prev, record.minutesUsed);
        }
        // Pending packages with no record today are seeded at their existing baseline (or 0).
        for (const pkg of pending) {
          if (!seeded.has(pkg)) {
            nextBaseline[pkg] = Math.max(nextBaseline[pkg] ?? 0, 0);
          }
        }

        set({
          todayAppUsage: records,
          lastSyncedMinutesByPackage: nextBaseline,
          pendingBaselinePackages: [],
        });

        if (delta > 0) {
          get().recordUsageMinutes(delta, now);
        }
      },

      setRestrictedApps: (apps: RestrictedApp[]): void => {
        if (!get()._hasHydrated) {
          return;
        }

        set((state) => {
          const nextPackages = extractRestrictedPackageNames(apps);
          // Tamper resistance: while locked out, restricted apps cannot be removed.
          if (
            isBudgetExhausted(state) &&
            removesRestrictedPackage(state.settings.restrictedAppPackages, nextPackages)
          ) {
            return {};
          }
          return {
            restrictedApps: apps,
            settings: {
              ...state.settings,
              restrictedAppPackages: nextPackages,
            },
            pendingBaselinePackages: computePendingBaselinePackages(
              state.settings.restrictedAppPackages,
              nextPackages,
              state.lastSyncedMinutesByPackage,
              state.pendingBaselinePackages
            ),
          };
        });
      },

      toggleRestrictedApp: (app: RestrictedApp): void => {
        if (!get()._hasHydrated) {
          return;
        }

        set((state) => {
          const existingIndex = state.restrictedApps.findIndex(
            (item) => item.packageName === app.packageName
          );
          const nextApps =
            existingIndex === -1
              ? [...state.restrictedApps, { ...app, isRestricted: !app.isRestricted }]
              : state.restrictedApps.map((item) =>
                  item.packageName === app.packageName
                    ? { ...item, isRestricted: !item.isRestricted }
                    : item
                );
          const nextPackages = extractRestrictedPackageNames(nextApps);
          if (
            isBudgetExhausted(state) &&
            removesRestrictedPackage(state.settings.restrictedAppPackages, nextPackages)
          ) {
            return {};
          }

          return {
            restrictedApps: nextApps,
            settings: {
              ...state.settings,
              restrictedAppPackages: nextPackages,
            },
            pendingBaselinePackages: computePendingBaselinePackages(
              state.settings.restrictedAppPackages,
              nextPackages,
              state.lastSyncedMinutesByPackage,
              state.pendingBaselinePackages
            ),
          };
        });
      },

      updateSettings: (partial: Partial<UserSettings>): void => {
        if (!get()._hasHydrated) {
          return;
        }

        set((state) => {
          const nextSettings: UserSettings = {
            ...state.settings,
            ...partial,
          };
          if (partial.maxBonusHoursPerDay !== undefined) {
            nextSettings.maxBonusHoursPerDay = clampMaxBonusHours(partial.maxBonusHoursPerDay);
          }
          if (
            partial.restrictedAppPackages !== undefined &&
            isBudgetExhausted(state) &&
            removesRestrictedPackage(
              state.settings.restrictedAppPackages,
              partial.restrictedAppPackages
            )
          ) {
            // Keep every already-restricted app while locked out; additions stay allowed.
            nextSettings.restrictedAppPackages = Array.from(
              new Set([...state.settings.restrictedAppPackages, ...partial.restrictedAppPackages])
            );
          }
          if (partial.restrictedAppPackages === undefined) {
            return { settings: nextSettings };
          }
          return {
            settings: nextSettings,
            pendingBaselinePackages: computePendingBaselinePackages(
              state.settings.restrictedAppPackages,
              nextSettings.restrictedAppPackages,
              state.lastSyncedMinutesByPackage,
              state.pendingBaselinePackages
            ),
          };
        });
      },

      setMaxBonusHoursPerDay: (maxHours: number): void => {
        if (!get()._hasHydrated) {
          return;
        }

        const clamped = clampMaxBonusHours(maxHours);
        set((state) => ({
          settings: {
            ...state.settings,
            maxBonusHoursPerDay: clamped,
          },
        }));
      },

      markThresholdFired: (threshold: InterventionThreshold, now: Date = new Date()): void => {
        if (!get()._hasHydrated) {
          return;
        }

        const currentBudget = get().dailyBudget;
        if (currentBudget.firedThresholds.includes(threshold)) {
          return;
        }

        set({
          dailyBudget: {
            ...currentBudget,
            firedThresholds: [...currentBudget.firedThresholds, threshold],
            lastUpdatedIso: now.toISOString(),
          },
        });
      },

      setTodayAppUsage: (usage: AppUsageRecord[]): void => {
        if (!get()._hasHydrated) {
          return;
        }

        set({ todayAppUsage: usage });
      },

      recordInterventionEvent: (event: InterventionEvent): void => {
        if (!get()._hasHydrated) {
          return;
        }

        set((state) => ({
          todayInterventions: [...state.todayInterventions, event],
        }));
      },

      addTask: (input: NewTaskInput): BonusTask | null => {
        if (!get()._hasHydrated) {
          return null;
        }
        const normalized = normalizeNewTask(input);
        if (!normalized) {
          return null;
        }
        const task: BonusTask = { ...normalized, id: createTaskId() };
        set((state) => ({ tasks: [...state.tasks, task] }));
        return task;
      },

      removeTask: (taskId: string): void => {
        if (!get()._hasHydrated) {
          return;
        }
        set((state) => ({
          tasks: state.tasks.filter((task) => task.id !== taskId || task.bonusGranted),
        }));
      },

      startTask: (taskId: string, now: Date = new Date()): void => {
        if (!get()._hasHydrated) {
          return;
        }
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId && task.status === 'pending'
              ? {
                  ...task,
                  status: 'in_progress',
                  startedAtIso: now.toISOString(),
                  pausedAtIso: undefined,
                  accumulatedPausedMs: 0,
                }
              : task
          ),
        }));
      },

      pauseTask: (taskId: string, now: Date = new Date()): void => {
        if (!get()._hasHydrated) {
          return;
        }
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId && task.status === 'in_progress' && !task.pausedAtIso
              ? { ...task, pausedAtIso: now.toISOString() }
              : task
          ),
        }));
      },

      resumeTask: (taskId: string, now: Date = new Date()): void => {
        if (!get()._hasHydrated) {
          return;
        }
        set((state) => ({
          tasks: state.tasks.map((task) => {
            if (task.id !== taskId || task.status !== 'in_progress' || !task.pausedAtIso) {
              return task;
            }
            const pausedMs = Math.max(0, now.getTime() - Date.parse(task.pausedAtIso));
            return {
              ...task,
              pausedAtIso: undefined,
              accumulatedPausedMs: (task.accumulatedPausedMs ?? 0) + pausedMs,
            };
          }),
        }));
      },

      cancelTask: (taskId: string): void => {
        if (!get()._hasHydrated) {
          return;
        }
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId && task.status === 'in_progress'
              ? {
                  ...task,
                  status: 'pending',
                  startedAtIso: undefined,
                  pausedAtIso: undefined,
                  accumulatedPausedMs: undefined,
                }
              : task
          ),
        }));
      },

      completeTask: (
        taskId: string,
        payload: TaskVerificationPayload,
        now: Date = new Date()
      ): TaskActionResult => {
        if (!get()._hasHydrated) {
          return { ok: false, error: 'Still loading your data. Try again in a moment.' };
        }
        const task = get().tasks.find((item) => item.id === taskId);
        if (!task) {
          return { ok: false, error: 'This task no longer exists.' };
        }
        if (task.status === 'completed') {
          return { ok: false, error: 'This task is already completed.' };
        }
        const verification = verifyTaskCompletion(task, payload, now);
        if (!verification.ok) {
          return { ok: false, error: verification.error };
        }
        set((state) => ({
          tasks: state.tasks.map((item) =>
            item.id === taskId ? { ...item, ...verification.patch } : item
          ),
        }));
        return { ok: true };
      },

      awardBonusHour: (taskId: string): BonusGrantResult => {
        // 'task_not_verified' is the only BonusGrantResult reason that fits an
        // unhydrated store or a missing/invalid task id.
        const rejected = (reason: BonusGrantResult['reason']): BonusGrantResult => ({
          granted: false,
          minutesAdded: 0,
          reason,
        });

        if (!get()._hasHydrated) {
          return rejected('task_not_verified');
        }
        if (typeof taskId !== 'string' || taskId.length === 0) {
          return rejected('task_not_verified');
        }

        const now = new Date();
        get().checkAndApplyMidnightReset(now);

        const state = get();
        const task = state.tasks.find((item) => item.id === taskId);
        if (!task) {
          return rejected('task_not_verified');
        }

        const { dailyBudget, settings } = state;
        const remainingBaseMinutes = Math.max(
          0,
          dailyBudget.baseLimitMinutes - dailyBudget.baseUsedMinutes
        );
        if (task.bonusGranted) {
          return rejected('already_claimed');
        }
        if (remainingBaseMinutes > 0) {
          return rejected('base_not_exhausted');
        }
        if (dailyBudget.bonusHoursEarnedToday >= settings.maxBonusHoursPerDay) {
          return rejected('daily_cap_reached');
        }
        if (
          task.status !== 'completed' ||
          !task.completedAtIso ||
          Number.isNaN(Date.parse(task.completedAtIso)) ||
          getLocalDateKey(new Date(task.completedAtIso)) !== dailyBudget.dateKey
        ) {
          return rejected('task_not_verified');
        }

        set({
          dailyBudget: {
            ...dailyBudget,
            // Bonus minutes expire when the midnight reset builds a fresh budget.
            bonusMinutesEarned: dailyBudget.bonusMinutesEarned + BONUS_HOUR_MINUTES,
            bonusHoursEarnedToday: dailyBudget.bonusHoursEarnedToday + 1,
            lastUpdatedIso: now.toISOString(),
          },
          tasks: state.tasks.map((item) =>
            item.id === taskId ? { ...item, bonusGranted: true } : item
          ),
        });

        // Native enforcement is synced by useTasksController (syncBonusMinutes) and
        // useNativeEnforcementSync; the store never calls async native code inside a mutation.

        return { granted: true, minutesAdded: BONUS_HOUR_MINUTES };
      },

      resetLocalStorage: async (): Promise<void> => {
        await AsyncStorage.removeItem(SCROLLSTOP_STORAGE_KEY);
        set({
          ...createInitialPersistedState(),
          _hasHydrated: true,
        });
      },
    }),
    {
      name: SCROLLSTOP_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: (state: ScrollStopStoreState): ScrollStopPersistedState => ({
        dailyBudget: state.dailyBudget,
        restrictedApps: state.restrictedApps,
        settings: state.settings,
        todayAppUsage: state.todayAppUsage,
        todayInterventions: state.todayInterventions,
        tasks: state.tasks,
        dailyHistory: state.dailyHistory,
        lastSyncedMinutesByPackage: state.lastSyncedMinutesByPackage,
        pendingBaselinePackages: state.pendingBaselinePackages,
      }),
      merge: (
        persistedState: unknown,
        currentState: ScrollStopStoreState
      ): ScrollStopStoreState => {
        if (typeof persistedState !== 'object' || persistedState === null) {
          return {
            ...currentState,
            _hasHydrated: false,
          };
        }

        const typedPersisted = persistedState as Partial<ScrollStopPersistedState>;

        return {
          ...currentState,
          ...typedPersisted,
          settings: {
            ...DEFAULT_USER_SETTINGS,
            ...typedPersisted.settings,
          },
          _hasHydrated: false,
        };
      },
      onRehydrateStorage:
        (initialState: ScrollStopStoreState) =>
        (rehydratedState?: ScrollStopStoreState, error?: unknown): void => {
          if (error && __DEV__) {
            console.warn('[ScrollStop] Store rehydration error:', error);
          }
          (rehydratedState ?? initialState).setHasHydrated(true);
        },
    }
  )
);
