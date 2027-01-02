import { Pause, Play } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { TaskModalShell } from '@/components/tasks/TaskModalShell';
import { useThemeColors } from '@/hooks/useThemeColors';
import {
  computeRemainingMs,
  formatClock,
  sanitizeDurationMinutes,
  type FocusTimerClock,
} from '@/services/taskVerificationService';
import type { BonusTask } from '@/types/scrollstop';

interface FocusTimerModalProps {
  visible: boolean;
  task: BonusTask | null;
  onStart: (taskId: string) => void;
  onCancel: (taskId: string) => void;
  onPause: (taskId: string) => void;
  onResume: (taskId: string) => void;
  onComplete: (taskId: string, elapsedMs: number) => void;
  onClose: () => void;
}

interface TimerBodyProps {
  task: BonusTask;
  startedAtMs: number;
  onCancel: (taskId: string) => void;
  onPause: (taskId: string) => void;
  onResume: (taskId: string) => void;
  onComplete: (taskId: string, elapsedMs: number) => void;
}

function TimerBody({
  task,
  startedAtMs,
  onCancel,
  onPause,
  onResume,
  onComplete,
}: TimerBodyProps): React.JSX.Element {
  const colors = useThemeColors();
  const durationMs = sanitizeDurationMinutes(task.targetDurationMinutes) * 60_000;
  // Pause state is persisted on the task, so closing/reopening can never unpause.
  const pausedTotalMs = task.accumulatedPausedMs ?? 0;
  const pausedAtMs = task.pausedAtIso ? Date.parse(task.pausedAtIso) : null;
  const clock: FocusTimerClock = { startedAtMs, pausedTotalMs, pausedAtMs };
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const completedRef = useRef(false);

  const isPaused = clock.pausedAtMs !== null;
  const remainingMs = computeRemainingMs(clock, durationMs, nowMs);

  useEffect(() => {
    if (isPaused) {
      return undefined;
    }
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return (): void => clearInterval(id);
  }, [isPaused]);

  useEffect(() => {
    if (remainingMs <= 0 && !completedRef.current) {
      completedRef.current = true;
      onComplete(task.id, durationMs);
    }
  }, [remainingMs, task.id, durationMs, onComplete]);

  const togglePause = (): void => {
    setNowMs(Date.now());
    if (isPaused) {
      onResume(task.id);
    } else {
      onPause(task.id);
    }
  };

  const confirmCancel = (): void => {
    Alert.alert(
      'Cancel this focus session?',
      'Your progress on this timer will be lost. You can start again any time.',
      [
        { text: 'Keep going', style: 'cancel' },
        { text: 'Cancel session', style: 'destructive', onPress: () => onCancel(task.id) },
      ]
    );
  };

  const progress = 1 - remainingMs / durationMs;

  return (
    <View style={styles.body}>
      <Text
        style={[styles.clock, { color: colors.textPrimary }]}
        accessibilityRole="timer"
        accessibilityLabel={`${formatClock(remainingMs)} remaining`}
      >
        {formatClock(remainingMs)}
      </Text>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        {isPaused ? 'Paused. Take a breath, then resume.' : 'Stay with one thing. You’ve got this.'}
      </Text>
      <View style={[styles.track, { backgroundColor: colors.surfaceSubtle }]}>
        <View
          style={[
            styles.fill,
            { backgroundColor: colors.safe, width: `${Math.round(progress * 100)}%` },
          ]}
        />
      </View>
      <View style={styles.row}>
        <Pressable
          onPress={togglePause}
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: colors.primary }]}
        >
          {isPaused ? (
            <Play size={20} color={colors.primaryText} />
          ) : (
            <Pause size={20} color={colors.primaryText} />
          )}
          <Text style={[styles.buttonText, { color: colors.primaryText }]}>
            {isPaused ? 'Resume' : 'Pause'}
          </Text>
        </Pressable>
        <Pressable
          onPress={confirmCancel}
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: colors.surfaceSubtle }]}
        >
          <Text style={[styles.buttonText, { color: colors.textPrimary }]}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function FocusTimerModal({
  visible,
  task,
  onStart,
  onCancel,
  onPause,
  onResume,
  onComplete,
  onClose,
}: FocusTimerModalProps): React.JSX.Element {
  const colors = useThemeColors();
  const startedAtMs = task?.startedAtIso ? Date.parse(task.startedAtIso) : Number.NaN;
  const isRunning = task?.status === 'in_progress' && Number.isFinite(startedAtMs);

  const requestClose = useCallback((): void => {
    if (task && isRunning) {
      Alert.alert('Leave the focus timer?', 'Cancel the session, or keep it running.', [
        { text: 'Keep going', style: 'cancel' },
        { text: 'Cancel session', style: 'destructive', onPress: () => onCancel(task.id) },
      ]);
      return;
    }
    onClose();
  }, [isRunning, onCancel, onClose, task]);

  return (
    <TaskModalShell
      visible={visible && task !== null}
      title={task?.title ?? 'Focus timer'}
      subtitle={
        task ? `${sanitizeDurationMinutes(task.targetDurationMinutes)} minute focus session` : undefined
      }
      onRequestClose={requestClose}
    >
      {task && isRunning ? (
        <TimerBody
          key={task.startedAtIso}
          task={task}
          startedAtMs={startedAtMs}
          onCancel={onCancel}
          onPause={onPause}
          onResume={onResume}
          onComplete={onComplete}
        />
      ) : task ? (
        <View style={styles.body}>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            Put your phone face down and work until the timer ends. Pausing is fine; the timer never
            drifts if you switch apps.
          </Text>
          <Pressable
            onPress={() => onStart(task.id)}
            accessibilityRole="button"
            style={[styles.button, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.buttonText, { color: colors.primaryText }]}>Start focus session</Text>
          </Pressable>
        </View>
      ) : null}
    </TaskModalShell>
  );
}

const styles = StyleSheet.create({
  body: { gap: 20, alignItems: 'stretch' },
  clock: {
    fontSize: 64,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  caption: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', gap: 12 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
});
