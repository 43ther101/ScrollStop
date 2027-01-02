import { Lock, Unlock } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/hooks/useThemeColors';

interface BonusStatusBannerProps {
  remainingBaseMinutes: number;
  bonusHoursEarnedToday: number;
  maxBonusHoursPerDay: number;
}

export function BonusStatusBanner({
  remainingBaseMinutes,
  bonusHoursEarnedToday,
  maxBonusHoursPerDay,
}: BonusStatusBannerProps): React.JSX.Element {
  const colors = useThemeColors();
  const capReached = bonusHoursEarnedToday >= maxBonusHoursPerDay;
  const baseExhausted = remainingBaseMinutes === 0;
  const unlocked = baseExhausted && !capReached;

  const message = !baseExhausted
    ? `Locked: the +60m bonus hour unlocks only when your base time is used up. You have ${remainingBaseMinutes}m left. Finish tasks now and claim later.`
    : capReached
      ? 'Daily bonus limit reached. Your next bonus hour is available tomorrow.'
      : 'Unlocked: complete a verified task to earn +60m. Unused bonus time expires at midnight.';

  const bg = unlocked ? colors.safeBg : colors.warningBg;
  const fg = unlocked ? colors.safe : colors.warning;

  return (
    <View
      style={[styles.banner, { backgroundColor: bg, borderColor: fg }]}
      accessibilityRole="summary"
    >
      <View style={styles.row}>
        {unlocked ? <Unlock size={22} color={fg} /> : <Lock size={22} color={fg} />}
        <Text style={[styles.heading, { color: fg }]}>
          {unlocked ? 'Bonus hour unlocked' : 'Bonus hour locked'}
        </Text>
        <Text style={[styles.cap, { color: fg }]}>
          {bonusHoursEarnedToday}/{maxBonusHoursPerDay} today
        </Text>
      </View>
      <Text style={[styles.body, { color: fg }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1, fontSize: 16, fontWeight: '600' },
  cap: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  body: { fontSize: 14, lineHeight: 21 },
});
