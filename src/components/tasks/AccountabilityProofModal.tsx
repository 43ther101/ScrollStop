import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { TaskModalShell } from '@/components/tasks/TaskModalShell';
import { useThemeColors } from '@/hooks/useThemeColors';
import { validateProofUrl, type TaskActionResult } from '@/services/taskVerificationService';
import type { BonusTask } from '@/types/scrollstop';

interface AccountabilityProofModalProps {
  visible: boolean;
  task: BonusTask | null;
  onSubmit: (taskId: string, proofNote: string, proofUrl: string) => TaskActionResult;
  onClose: () => void;
}

function ProofBody({
  task,
  onSubmit,
}: {
  task: BonusTask;
  onSubmit: AccountabilityProofModalProps['onSubmit'];
}): React.JSX.Element {
  const colors = useThemeColors();
  const [note, setNote] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback((): void => {
    const validation = validateProofUrl(url);
    if (!validation.valid) {
      setError(validation.error ?? 'That link is not valid.');
      return;
    }
    const result = onSubmit(task.id, note, url);
    if (!result.ok) {
      setError(result.error ?? 'Could not complete this task.');
    }
  }, [note, onSubmit, task.id, url]);

  const inputStyle = [
    styles.input,
    { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface },
  ];

  return (
    <View style={styles.body}>
      <Text style={[styles.label, { color: colors.textPrimary }]}>Proof note (optional)</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="What did you finish?"
        placeholderTextColor={colors.textSecondary}
        multiline
        maxLength={400}
        accessibilityLabel="Proof note"
        style={[inputStyle, styles.multiline]}
      />

      <Text style={[styles.label, { color: colors.textPrimary }]}>
        Google Classroom / Drive / Docs link (optional)
      </Text>
      <TextInput
        value={url}
        onChangeText={(text) => {
          setError(null);
          setUrl(text);
        }}
        placeholder="https://docs.google.com/…"
        placeholderTextColor={colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel="Proof link"
        style={[inputStyle, error ? { borderColor: colors.critical } : null]}
      />
      {error ? (
        <Text style={[styles.error, { color: colors.critical }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Pressable
        onPress={submit}
        accessibilityRole="button"
        style={[styles.submit, { backgroundColor: colors.primary }]}
      >
        <Text style={[styles.submitText, { color: colors.primaryText }]}>Submit proof</Text>
      </Pressable>
    </View>
  );
}

export function AccountabilityProofModal({
  visible,
  task,
  onSubmit,
  onClose,
}: AccountabilityProofModalProps): React.JSX.Element {
  return (
    <TaskModalShell
      visible={visible && task !== null}
      title={task?.title ?? 'Accountability proof'}
      subtitle="Share a note or a link so you can look back on what you did."
      onRequestClose={onClose}
    >
      {task ? <ProofBody key={task.id} task={task} onSubmit={onSubmit} /> : null}
    </TaskModalShell>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  label: { fontSize: 15, fontWeight: '600', lineHeight: 22 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    lineHeight: 22,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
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
