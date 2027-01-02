import { useColorScheme } from 'react-native';

import { getThemeColors, type SemanticColors } from '@/theme/colors';
import { selectThemePreference } from '@/store/selectors';
import { useScrollStopStore } from '@/store/useScrollStopStore';

export function useThemeColors(): SemanticColors {
  const preference = useScrollStopStore(selectThemePreference);
  const systemScheme = useColorScheme();
  return getThemeColors(preference, systemScheme);
}
