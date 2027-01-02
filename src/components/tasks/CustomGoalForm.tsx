import { Plus } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useThemeColors } from '@/hooks/useThemeColors';
import {
  CATEGORY_LABELS,
  DEFAULT_FOCUS_MINUTES,
  FOCUS_DURATION_OPTIONS_MINUTES,
  MAX_TASK_TITLE_LENGTH,
  VERIFICATION_LABELS,
  type NewTaskInput,
} from '@/services/taskVerificationService';
import type { BonusTaskCategory, BonusVerificationType } from '@/types/scrollstop';

interface CustomGoalFormProps {
  onAdd: (input: NewTaskInput) => boolean;
}

const CATEGORY_OPTIONS: readonly BonusTaskCategory[] = [
  'custom',
  'study',
  'homework',
  'exam_prep',
  'reading',
  'coding',
];
const VERIFICATION_OPTIONS: readonly BonusVerificationType[] = [
  'focus_timer',
  'checklist_reflection',
  'accountability_proof',
];

interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

function Chip({ label, selected, onPress }: ChipProps): React.JSX.Element {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surfaceSubtle,
          borderColor: selected ? colors.primary : colors.border,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? colors.primaryText : colors.textPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function CustomGoalForm({ onAdd }: CustomGoalFormProps): React.JSX.Element {
  const colors = useThemeColors();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<BonusTaskCategory>('custom');
  const [verification, setVerification] = useState<BonusVerificationType>('focus_timer');
  const [minutes, setMinutes] = useState<number>(DEFAULT_FOCUS_MINUTES);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback((): void => {
    const added = onAdd({
      title,
      category,
      verificationType: verification,
      targetDurationMinutes: verification === 'focus_timer' ? minutes : undefined,
    });
    if (!added) {
      setError('Give your goal a name first.');
      return;
    }
    setTitle('');
    setError(null);
  }, [category, minutes, onAdd, title, verification]);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <TextInput
        value={title}
        onChangeText={(text) => {
          setError(null);
          setTitle(text);
        }}
        placeholder="Name your own goal"
        placeholderTextColor={colors.textSecondary}
        maxLength={MAX_TASK_TITLE_LENGTH}
        accessibilityLabel="Custom goal name"
        style={[
          styles.input,
          { color: colors.textPrimary, borderColor: error ? colors.critical : colors.border },
        ]}
      />
      {error ? (
        <Text style={[styles.error, { color: colors.critical }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Text style={[styles.label, { color: colors.textSecondary }]}>Category</Text>
      <View style={styles.chips}>
        {CATEGORY_OPTIONS.map((option) => (
          <Chip
            key={option}
            label={CATEGORY_LABELS[option]}
            selected={category === option}
            onPress={() => setCategory(option)}
          />
        ))}
      </View>

      <Text style={[styles.label, { color: colors.textSecondary }]}>Verify with</Text>
      <View style={styles.chips}>
        {VERIFICATION_OPTIONS.map((option) => (
          <Chip
            key={option}
            label={VERIFICATION_LABELS[option]}
            selected={verification === option}
            onPress={() => setVerification(option)}
          />
        ))}
      </View>

      {verification === 'focus_timer' ? (
        <>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Focus length</Text>
          <View style={styles.chips}>
            {FOCUS_DURATION_OPTIONS_MINUTES.map((option) => (
              <Chip
                key={option}
                label={`${option} min`}
                selected={minutes === option}
                onPress={() => setMinutes(option)}
              />
            ))}
          </View>
        </>
      ) : null}

      <Pressable
        onPress={submit}
        accessibilityRole="button"
        style={[styles.add, { backgroundColor: colors.primary }]}
      >
        <Plus size={20} color={colors.primaryText} />
        <Text style={[styles.addText, { color: colors.primaryText }]}>Add goal</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  error: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '500' },
  add: {
    minHeight: 48,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  addText: { fontSize: 16, fontWeight: '600' },
});
