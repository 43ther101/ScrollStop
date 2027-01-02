import { CheckCircle2, ClipboardCheck, Clock, FileCheck2, Trash2 } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/hooks/useThemeColors';
import {
  CATEGORY_LABELS,
  VERIFICATION_LABELS,
  sanitizeDurationMinutes,
} from '@/services/taskVerificationService';
import type { BonusTask, BonusVerificationType } from '@/types/scrollstop';

interface TaskCardProps {
  task: BonusTask;
  canClaimBonus: boolean;
  onVerify: (task: BonusTask) => void;
  onClaim: (taskId: string) => void;
  onRemove: (taskId: string) => void;
}

const STATUS_LABELS: Record<BonusTask['status'], string> = {
  pending: 'Ready',
  in_progress: 'In progress',
  completed: 'Completed',
};

function VerificationIcon({
  type,
  color,
}: {
  type: BonusVerificationType;
  color: string;
}): React.JSX.Element {
  if (type === 'focus_timer') {
    return <Clock size={20} color={color} />;
  }
  if (type === 'checklist_reflection') {
    return <ClipboardCheck size={20} color={color} />;
  }
  return <FileCheck2 size={20} color={color} />;
}

function describeVerification(task: BonusTask): string {
  const label = VERIFICATION_LABELS[task.verificationType];
  if (task.verificationType === 'focus_timer') {
    return `${label} · ${sanitizeDurationMinutes(task.targetDurationMinutes)} min`;
  }
  return label;
}

export function TaskCard({
  task,
  canClaimBonus,
  onVerify,
  onClaim,
  onRemove,
}: TaskCardProps): React.JSX.Element {
  const colors = useThemeColors();
  const isCompleted = task.status === 'completed';
  const pillBg = isCompleted
    ? colors.safeBg
    : task.status === 'in_progress'
      ? colors.warningBg
      : colors.primaryMuted;
  const pillColor = isCompleted
    ? colors.safe
    : task.status === 'in_progress'
      ? colors.warning
      : colors.primary;

  const needsClaim = isCompleted && !task.bonusGranted;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.topRow}>
        <View style={[styles.iconWrap, { backgroundColor: colors.primaryMuted }]}>
          <VerificationIcon type={task.verificationType} color={colors.primary} />
        </View>
        <View style={styles.titleBlock}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{task.title}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {CATEGORY_LABELS[task.category]} · {describeVerification(task)}
          </Text>
        </View>
        <View style={[styles.pill, { backgroundColor: pillBg }]}>
          <Text style={[styles.pillText, { color: pillColor }]}>
            {STATUS_LABELS[task.status].toUpperCase()}
          </Text>
        </View>
      </View>

      {task.bonusGranted ? (
        <View style={styles.inlineRow}>
          <CheckCircle2 size={20} color={colors.safe} />
          <Text style={[styles.meta, { color: colors.safe }]}>+60m bonus hour earned</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {!isCompleted ? (
          <Pressable
            onPress={() => onVerify(task)}
            accessibilityRole="button"
            style={[styles.primaryButton, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.primaryText, { color: colors.primaryText }]}>
              {task.status === 'in_progress' ? 'Continue' : 'Start verification'}
            </Text>
          </Pressable>
        ) : null}
        {needsClaim ? (
          <Pressable
            onPress={() => onClaim(task.id)}
            disabled={!canClaimBonus}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canClaimBonus }}
            style={[
              styles.primaryButton,
              { backgroundColor: canClaimBonus ? colors.safe : colors.surfaceSubtle },
            ]}
          >
            <Text
              style={[
                styles.primaryText,
                { color: canClaimBonus ? colors.background : colors.textSecondary },
              ]}
            >
              {canClaimBonus ? 'Claim +60m' : 'Bonus locked'}
            </Text>
          </Pressable>
        ) : null}
        {!task.bonusGranted && task.status !== 'in_progress' ? (
          <Pressable
            onPress={() => onRemove(task.id)}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${task.title}`}
            style={[styles.iconButton, { borderColor: colors.border }]}
          >
            <Trash2 size={20} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: { flex: 1 },
  title: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  meta: { fontSize: 13, lineHeight: 19 },
  pill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryText: { fontSize: 15, fontWeight: '600' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
