import type { ColorSchemeName } from 'react-native';

import type { ThemePreference } from '@/types/scrollstop';

export interface SemanticColors {
  background: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  primary: string;
  primaryMuted: string;
  primaryText: string;
  safe: string;
  safeBg: string;
  warning: string;
  warningBg: string;
  critical: string;
  criticalBg: string;
  textPrimary: string;
  textSecondary: string;
}

export const LIGHT_COLORS: SemanticColors = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceSubtle: '#F1F5F9',
  border: '#CBD5E1',
  primary: '#4338CA',
  primaryMuted: '#E0E7FF',
  primaryText: '#FFFFFF',
  safe: '#047857',
  safeBg: '#D1FAE5',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  critical: '#B91C1C',
  criticalBg: '#FEE2E2',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
};

export const DARK_COLORS: SemanticColors = {
  background: '#0B1120',
  surface: '#111827',
  surfaceSubtle: '#1E293B',
  border: '#334155',
  primary: '#818CF8',
  primaryMuted: '#1E1B4B',
  primaryText: '#0B1120',
  safe: '#34D399',
  safeBg: '#064E3B',
  warning: '#FBBF24',
  warningBg: '#78350F',
  critical: '#F87171',
  criticalBg: '#7F1D1D',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
};

export function getThemeColors(
  preference: ThemePreference,
  systemScheme: ColorSchemeName | null | undefined
): SemanticColors {
  if (preference === 'dark') {
    return DARK_COLORS;
  }
  if (preference === 'light') {
    return LIGHT_COLORS;
  }
  return systemScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}
