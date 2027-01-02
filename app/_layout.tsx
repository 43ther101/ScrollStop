import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { useMidnightReset } from '@/hooks/useMidnightReset';
import { useUsageSync } from '@/hooks/useUsageSync';

export default function RootLayout(): React.JSX.Element {
  useMidnightReset();
  useUsageSync();

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="lockout"
          options={{
            presentation: 'fullScreenModal',
            gestureEnabled: false,
          }}
        />
      </Stack>
    </>
  );
}
