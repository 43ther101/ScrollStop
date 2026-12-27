import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  createDailyHistoryEntry,
  createFreshDailyBudget,
  getLocalDateKey,
  shouldResetForNewDay,
} from '@/services/midnightResetService';
import type {
  AppUsageRecord,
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
}

export interface ScrollStopStoreState extends ScrollStopPersistedState {
  _hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  checkAndApplyMidnightReset: (now?: Date) => boolean;
  recordUsageMinutes: (minutesDelta: number, now?: Date) => void;
  setRestrictedApps: (apps: RestrictedApp[]) => void;
  toggleRestrictedApp: (app: RestrictedApp) => void;
  updateSettings: (partial: Partial<UserSettings>) => void;
  setMaxBonusHoursPerDay: (maxHours: number) => void;
  markThresholdFired: (threshold: InterventionThreshold, now?: Date) => void;
  setTodayAppUsage: (usage: AppUsageRecord[]) => void;
  recordInterventionEvent: (event: InterventionEvent) => void;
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

      setRestrictedApps: (apps: RestrictedApp[]): void => {
        if (!get()._hasHydrated) {
          return;
        }

        set((state) => ({
          restrictedApps: apps,
          settings: {
            ...state.settings,
            restrictedAppPackages: extractRestrictedPackageNames(apps),
          },
        }));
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

          return {
            restrictedApps: nextApps,
            settings: {
              ...state.settings,
              restrictedAppPackages: extractRestrictedPackageNames(nextApps),
            },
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
          return { settings: nextSettings };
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
