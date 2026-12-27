import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { getMsUntilLocalMidnight } from '@/services/midnightResetService';
import { useScrollStopStore } from '@/store/useScrollStopStore';

export const MIDNIGHT_TIMEOUT_BUFFER_MS = 100;

export function useMidnightReset(): void {
  const hasHydrated = useScrollStopStore((state) => state._hasHydrated);
  const checkAndApplyMidnightReset = useScrollStopStore(
    (state) => state.checkAndApplyMidnightReset
  );

  const appStateRef = useRef<string | null | undefined>(AppState.currentState);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }

    const clearScheduledTimeout = (): void => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };

    const scheduleNextMidnightReset = (): void => {
      clearScheduledTimeout();
      const delayMs = getMsUntilLocalMidnight(new Date()) + MIDNIGHT_TIMEOUT_BUFFER_MS;
      timeoutRef.current = setTimeout(() => {
        checkAndApplyMidnightReset(new Date());
        scheduleNextMidnightReset();
      }, delayMs);
    };

    // Trigger 1: Launch check (runs strictly after hydration completes)
    checkAndApplyMidnightReset(new Date());

    // Trigger 2: Scheduled timeout for next local 12:00 AM
    scheduleNextMidnightReset();

    // Trigger 3: AppState foreground transitions
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      const previousState = appStateRef.current;
      appStateRef.current = nextAppState;

      if (previousState !== 'active' && nextAppState === 'active') {
        checkAndApplyMidnightReset(new Date());
        scheduleNextMidnightReset();
      }
    });

    return (): void => {
      subscription.remove();
      clearScheduledTimeout();
    };
  }, [hasHydrated, checkAndApplyMidnightReset]);
}
