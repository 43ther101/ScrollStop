import { Check, Square } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { TaskModalShell } from '@/components/tasks/TaskModalShell';
import { useThemeColors } from '@/hooks/useThemeColors';
import type { TaskActionResult } from '@/services/taskVerificationService';
import type { BonusTask } from '@/types/scrollstop';

interface ChecklistReflectionModalProps {
  visible: boolean;
  task: BonusTask | null;
  onSubmit: (taskId: string, checkedItems: string[], reflectionNote: string) => TaskActionResult;
  onClose: () => void;
}

function ChecklistBody({
  task,
  onSubmit,
}: {
  task: BonusTask;
  onSubmit: ChecklistReflectionModalProps['onSubmit'];
}): React.JSX.Element {
  const colors = useThemeColors();
  const items = task.checklistItems ?? [];
  const [checked, setChecked] = useState<string[]>([]);
  const [reflection, setReflection] = useState('');
  const [error, setError] = useState<string | null>(null);

  const toggle = useCallback((item: string): void => {
    setError(null);
    setChecked((previous) =>
      previous.includes(item) ? previous.filter((value) => value !== item) : [...previous, item]
    );
  }, []);

  const allChecked = items.every((item) => checked.includes(item));
  const hasReflection = reflection.trim().length > 0;
  const canSubmit = allChecked && hasReflection;

  const submit = useCallback((): void => {
    if (!allChecked) {
      setError('Check off every item first.');
      return;
    }
    if (!hasReflection) {
      setError('Add a short reflection to finish.');
      return;
    }
    const result = onSubmit(task.id, checked, reflection);
    if (!result.ok) {
      setError(result.error ?? 'Could not complete this task.');
    }
  }, [allChecked, checked, hasReflection, onSubmit, reflection, task.id]);

  return (
    <View style={styles.body}>
      {items.map((item) => {
        const isChecked = checked.includes(item);
        return (
          <Pressable
            key={item}
            onPress={() => toggle(item)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isChecked }}
            style={[
              styles.item,
              {
                backgroundColor: colors.surface,
                borderColor: isChecked ? colors.safe : colors.border,
              },
            ]}
          >
            {isChecked ? (
              <Check size={22} color={colors.safe} />
            ) : (
              <Square size={22} color={colors.textSecondary} />
            )}
            <Text style={[styles.itemText, { color: colors.textPrimary }]}>{item}</Text>
          </Pressable>
        );
      })}

      <Text style={[styles.label, { color: colors.textPrimary }]}>
        What did you get done, and how did it go? (required)
      </Text>
      <TextInput
        value={reflection}
        onChangeText={(text) => {
          setError(null);
          setReflection(text);
        }}
        placeholder="A sentence or two is plenty"
        placeholderTextColor={colors.textSecondary}
        multiline
        maxLength={400}
        accessibilityLabel="Reflection"
        style={[
          styles.input,
          { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface },
        ]}
      />

      {error ? (
        <Text style={[styles.error, { color: colors.critical }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Pressable
        onPress={submit}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSubmit }}
        style={[
          styles.submit,
          { backgroundColor: canSubmit ? colors.primary : colors.surfaceSubtle },
        ]}
      >
        <Text
          style={[styles.submitText, { color: canSubmit ? colors.primaryText : colors.textSecondary }]}
        >
          Complete task
        </Text>
      </Pressable>
    </View>
  );
}

export function ChecklistReflectionModal({
  visible,
  task,
  onSubmit,
  onClose,
}: ChecklistReflectionModalProps): React.JSX.Element {
  return (
    <TaskModalShell
      visible={visible && task !== null}
      title={task?.title ?? 'Checklist'}
      subtitle="Check each item and add a quick reflection."
      onRequestClose={onClose}
    >
      {task ? <ChecklistBody key={task.id} task={task} onSubmit={onSubmit} /> : null}
    </TaskModalShell>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  item: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  itemText: { flex: 1, fontSize: 15, lineHeight: 22 },
  label: { fontSize: 15, fontWeight: '600', marginTop: 8, lineHeight: 22 },
  input: {
    minHeight: 96,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  error: { fontSize: 14, lineHeight: 20 },
  submit: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: { fontSize: 16, fontWeight: '600' },
});
