import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountabilityProofModal } from '@/components/tasks/AccountabilityProofModal';
import { BonusStatusBanner } from '@/components/tasks/BonusStatusBanner';
import { ChecklistReflectionModal } from '@/components/tasks/ChecklistReflectionModal';
import { CustomGoalForm } from '@/components/tasks/CustomGoalForm';
import { FocusTimerModal } from '@/components/tasks/FocusTimerModal';
import { TaskCard } from '@/components/tasks/TaskCard';
import { useTasksController } from '@/hooks/useTasksController';
import { useThemeColors } from '@/hooks/useThemeColors';
import { CATEGORY_LABELS } from '@/services/taskVerificationService';

export default function TasksScreen(): React.JSX.Element {
  const colors = useThemeColors();
  const controller = useTasksController();

  if (!controller.hydrated) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Text style={[styles.body, { color: colors.textSecondary }]}>Loading your tasks…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const {
    activeTask,
    activeType,
    feedback,
    canEarnBonus,
    openTasks,
    completedTasks,
  } = controller;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
          Productive Tasks
        </Text>

        <BonusStatusBanner
          remainingBaseMinutes={controller.remainingBaseMinutes}
          bonusHoursEarnedToday={controller.bonusHoursEarnedToday}
          maxBonusHoursPerDay={controller.maxBonusHoursPerDay}
        />

        {feedback ? (
          <Pressable
            onPress={controller.dismissFeedback}
            accessibilityRole="alert"
            accessibilityHint="Tap to dismiss"
            style={[
              styles.feedback,
              { backgroundColor: feedback.tone === 'success' ? colors.safeBg : colors.primaryMuted },
            ]}
          >
            <Text
              style={[
                styles.body,
                { color: feedback.tone === 'success' ? colors.safe : colors.primary },
              ]}
            >
              {feedback.message}
            </Text>
          </Pressable>
        ) : null}

        <Text style={[styles.section, { color: colors.textPrimary }]}>Quick add</Text>
        <View style={styles.chips}>
          {controller.presets.map((preset) => (
            <Pressable
              key={preset.category}
              onPress={() => controller.addPreset(preset)}
              accessibilityRole="button"
              accessibilityLabel={`Add ${CATEGORY_LABELS[preset.category]} task`}
              style={[styles.chip, { backgroundColor: colors.primaryMuted, borderColor: colors.primary }]}
            >
              <Text style={[styles.chipText, { color: colors.primary }]}>
                + {CATEGORY_LABELS[preset.category]}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.section, { color: colors.textPrimary }]}>Your custom goal</Text>
        <CustomGoalForm onAdd={controller.addCustomGoal} />

        <Text style={[styles.section, { color: colors.textPrimary }]}>To do</Text>
        {openTasks.length === 0 ? (
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Nothing queued yet. Add a task above to start earning your bonus hour.
          </Text>
        ) : (
          openTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              canClaimBonus={canEarnBonus}
              onVerify={controller.openVerification}
              onClaim={controller.claimBonus}
              onRemove={controller.removeTask}
            />
          ))
        )}

        {completedTasks.length > 0 ? (
          <>
            <Text style={[styles.section, { color: colors.textPrimary }]}>Completed today</Text>
            {completedTasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                canClaimBonus={canEarnBonus}
                onVerify={controller.openVerification}
                onClaim={controller.claimBonus}
                onRemove={controller.removeTask}
              />
            ))}
          </>
        ) : null}
      </ScrollView>

      <FocusTimerModal
        visible={activeType === 'focus_timer'}
        task={activeType === 'focus_timer' ? activeTask : null}
        onStart={controller.startFocus}
        onCancel={controller.cancelFocus}
        onPause={controller.pauseFocus}
        onResume={controller.resumeFocus}
        onComplete={(taskId, elapsedMs) => {
          controller.completeFocus(taskId, elapsedMs);
        }}
        onClose={controller.closeVerification}
      />
      <ChecklistReflectionModal
        visible={activeType === 'checklist_reflection'}
        task={activeType === 'checklist_reflection' ? activeTask : null}
        onSubmit={controller.submitChecklist}
        onClose={controller.closeVerification}
      />
      <AccountabilityProofModal
        visible={activeType === 'accountability_proof'}
        task={activeType === 'accountability_proof' ? activeTask : null}
        onSubmit={controller.submitProof}
        onClose={controller.closeVerification}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 20, gap: 14 },
  title: { fontSize: 26, fontWeight: '700', lineHeight: 34 },
  section: { fontSize: 17, fontWeight: '600', marginTop: 8 },
  body: { fontSize: 14, lineHeight: 21 },
  feedback: { borderRadius: 12, padding: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600' },
});
