import * as Haptics from 'expo-haptics';
import { useCallback, useMemo, useState } from 'react';

import { getLocalDateKey, getNextLocalMidnight } from '@/services/midnightResetService';
import { screenTimeProvider } from '@/services/screenTime';
import {
  TASK_PRESETS,
  type NewTaskInput,
  type TaskActionResult,
  type TaskPreset,
} from '@/services/taskVerificationService';
import {
  selectBonusHoursEarnedToday,
  selectHapticsEnabled,
  selectHasHydrated,
  selectMaxBonusHoursPerDay,
  selectRemainingBaseMinutes,
  selectRemainingBonusMinutes,
  selectTasks,
} from '@/store/selectors';
import { useScrollStopStore } from '@/store/useScrollStopStore';
import type { BonusGrantResult, BonusTask, BonusVerificationType } from '@/types/scrollstop';

export interface ActiveVerification {
  taskId: string;
  type: BonusVerificationType;
}

export type FeedbackTone = 'success' | 'info';

export interface TasksFeedback {
  tone: FeedbackTone;
  message: string;
}

export interface TasksController {
  hydrated: boolean;
  presets: readonly TaskPreset[];
  openTasks: BonusTask[];
  completedTasks: BonusTask[];
  remainingBaseMinutes: number;
  bonusHoursEarnedToday: number;
  maxBonusHoursPerDay: number;
  canEarnBonus: boolean;
  feedback: TasksFeedback | null;
  activeTask: BonusTask | null;
  activeType: BonusVerificationType | null;
  addPreset: (preset: TaskPreset) => void;
  addCustomGoal: (input: NewTaskInput) => boolean;
  removeTask: (taskId: string) => void;
  openVerification: (task: BonusTask) => void;
  closeVerification: () => void;
  startFocus: (taskId: string) => void;
  cancelFocus: (taskId: string) => void;
  pauseFocus: (taskId: string) => void;
  resumeFocus: (taskId: string) => void;
  completeFocus: (taskId: string, elapsedMs: number) => TaskActionResult;
  submitChecklist: (
    taskId: string,
    checkedItems: string[],
    reflectionNote: string
  ) => TaskActionResult;
  submitProof: (taskId: string, proofNote: string, proofUrl: string) => TaskActionResult;
  claimBonus: (taskId: string) => void;
  dismissFeedback: () => void;
}

const CLAIM_FAILURE_MESSAGES: Record<NonNullable<BonusGrantResult['reason']>, string> = {
  base_not_exhausted:
    'Task saved. Your +60m bonus hour unlocks once your 120 base minutes are used up.',
  daily_cap_reached: 'Task saved. You have reached today’s bonus hour limit.',
  task_not_verified: 'Complete the verification first to claim your bonus hour.',
  already_claimed: 'This task already earned a bonus hour.',
};

export function useTasksController(): TasksController {
  const hydrated = useScrollStopStore(selectHasHydrated);
  const tasks = useScrollStopStore(selectTasks);
  const remainingBaseMinutes = useScrollStopStore(selectRemainingBaseMinutes);
  const bonusHoursEarnedToday = useScrollStopStore(selectBonusHoursEarnedToday);
  const maxBonusHoursPerDay = useScrollStopStore(selectMaxBonusHoursPerDay);
  const hapticsEnabled = useScrollStopStore(selectHapticsEnabled);

  const [active, setActive] = useState<ActiveVerification | null>(null);
  const [feedback, setFeedback] = useState<TasksFeedback | null>(null);

  const canEarnBonus =
    remainingBaseMinutes === 0 && bonusHoursEarnedToday < maxBonusHoursPerDay;

  const { openTasks, completedTasks } = useMemo(() => {
    const todayKey = getLocalDateKey(new Date());
    const open: BonusTask[] = [];
    const done: BonusTask[] = [];
    for (const task of tasks) {
      if (task.status !== 'completed') {
        open.push(task);
      } else if (!task.completedAtIso || getLocalDateKey(new Date(task.completedAtIso)) === todayKey) {
        done.push(task);
      }
    }
    return { openTasks: open, completedTasks: done };
  }, [tasks]);

  const activeTask = useMemo(
    () => (active ? (tasks.find((task) => task.id === active.taskId) ?? null) : null),
    [active, tasks]
  );

  const haptic = useCallback(
    (type: Haptics.NotificationFeedbackType): void => {
      if (hapticsEnabled) {
        void Haptics.notificationAsync(type).catch((): void => undefined);
      }
    },
    [hapticsEnabled]
  );

  const claimBonus = useCallback(
    (taskId: string): void => {
      const result = useScrollStopStore.getState().awardBonusHour(taskId);
      if (result.granted) {
        haptic(Haptics.NotificationFeedbackType.Success);
        const remainingBonusMinutes = selectRemainingBonusMinutes(useScrollStopStore.getState());
        screenTimeProvider
          .syncBonusMinutes(remainingBonusMinutes, getNextLocalMidnight().toISOString())
          .catch((error: unknown): void => {
            if (__DEV__) {
              console.warn('[ScrollStop] Bonus sync failed:', error);
            }
          });
        setFeedback({
          tone: 'success',
          message: `+${result.minutesAdded}m bonus hour unlocked. It expires at midnight.`,
        });
        return;
      }
      setFeedback({
        tone: 'info',
        message: result.reason
          ? CLAIM_FAILURE_MESSAGES[result.reason]
          : 'Bonus hour is not available right now.',
      });
    },
    [haptic]
  );

  const afterCompletion = useCallback(
    (taskId: string, result: TaskActionResult): TaskActionResult => {
      if (!result.ok) {
        return result;
      }
      haptic(Haptics.NotificationFeedbackType.Success);
      setActive(null);
      claimBonus(taskId);
      return result;
    },
    [claimBonus, haptic]
  );

  const addPreset = useCallback((preset: TaskPreset): void => {
    useScrollStopStore.getState().addTask({
      title: preset.title,
      category: preset.category,
      verificationType: preset.verificationType,
      targetDurationMinutes: preset.targetDurationMinutes,
      checklistItems: preset.checklistItems,
    });
  }, []);

  const addCustomGoal = useCallback((input: NewTaskInput): boolean => {
    return useScrollStopStore.getState().addTask(input) !== null;
  }, []);

  const removeTask = useCallback((taskId: string): void => {
    useScrollStopStore.getState().removeTask(taskId);
  }, []);

  const openVerification = useCallback((task: BonusTask): void => {
    setFeedback(null);
    setActive({ taskId: task.id, type: task.verificationType });
  }, []);

  const closeVerification = useCallback((): void => setActive(null), []);

  const startFocus = useCallback((taskId: string): void => {
    useScrollStopStore.getState().startTask(taskId);
  }, []);

  const cancelFocus = useCallback((taskId: string): void => {
    useScrollStopStore.getState().cancelTask(taskId);
    setActive(null);
  }, []);

  const pauseFocus = useCallback((taskId: string): void => {
    useScrollStopStore.getState().pauseTask(taskId);
  }, []);

  const resumeFocus = useCallback((taskId: string): void => {
    useScrollStopStore.getState().resumeTask(taskId);
  }, []);

  const completeFocus = useCallback(
    (taskId: string, elapsedMs: number): TaskActionResult =>
      afterCompletion(
        taskId,
        useScrollStopStore.getState().completeTask(taskId, { type: 'focus_timer', elapsedMs })
      ),
    [afterCompletion]
  );

  const submitChecklist = useCallback(
    (taskId: string, checkedItems: string[], reflectionNote: string): TaskActionResult =>
      afterCompletion(
        taskId,
        useScrollStopStore
          .getState()
          .completeTask(taskId, { type: 'checklist_reflection', checkedItems, reflectionNote })
      ),
    [afterCompletion]
  );

  const submitProof = useCallback(
    (taskId: string, proofNote: string, proofUrl: string): TaskActionResult =>
      afterCompletion(
        taskId,
        useScrollStopStore
          .getState()
          .completeTask(taskId, { type: 'accountability_proof', proofNote, proofUrl })
      ),
    [afterCompletion]
  );

  const dismissFeedback = useCallback((): void => setFeedback(null), []);

  return {
    hydrated,
    presets: TASK_PRESETS,
    openTasks,
    completedTasks,
    remainingBaseMinutes,
    bonusHoursEarnedToday,
    maxBonusHoursPerDay,
    canEarnBonus,
    feedback,
    activeTask,
    activeType: active?.type ?? null,
    addPreset,
    addCustomGoal,
    removeTask,
    openVerification,
    closeVerification,
    startFocus,
    cancelFocus,
    pauseFocus,
    resumeFocus,
    completeFocus,
    submitChecklist,
    submitProof,
    claimBonus,
    dismissFeedback,
  };
}
