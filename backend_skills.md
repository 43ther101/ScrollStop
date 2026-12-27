# ScrollStop — Backend, State & Native Android Skills

Use this guide for all state management, services, hooks, native Android Kotlin modules, guardrails, and unit testing in **ScrollStop**.

---

## 1. Strict TypeScript & Architecture Rules

- `tsconfig.json` must have `"strict": true`.
- **Forbidden:** `any` types, unsafe non-null assertions (`!`), and implicit return types on exported functions or selectors.
- Keep all business logic inside `src/store/`, `src/services/`, `src/hooks/`, and `src/utils/`. Never leak domain logic into `app/` route files.

---

## 2. Hydration-Safe State Management (`src/store/`)

- **Store (`useScrollStopStore.ts`):** Built with `zustand` + `@react-native-async-storage/async-storage` persistence.
  - **Hydration Guard (Mandatory):** Track `_hasHydrated: boolean` via `onRehydrateStorage`. No midnight reset, usage mutation, or lockout redirect may execute until `_hasHydrated === true`.
  - Manages the 120-minute base budget, restricted app package list, active bonus hour state, `maxBonusHoursPerDay` (default `1`), `firedThresholds` for the current calendar day, and archived daily history.
- **Selectors (`selectors.ts`):** Pure derived functions. Must export `selectBudgetStatus()` returning:
  ```ts
  {
    remainingBaseMinutes: number;
    remainingBonusMinutes: number;
    totalRemainingMinutes: number;
    percentUsed: number;
    isLockedOut: boolean;
    canEarnBonus: boolean;
    msUntilMidnight: number;
  }
  ```

---

## 3. Midnight Reset Engine (`midnightResetService.ts` & `useMidnightReset.ts`)

- **Local Time Only:** Never hardcode UTC midnight. Always compute `12:00 AM` based on **local device time**.
- **Required Contracts:**
  - `getLocalDateKey(now?: Date): string` (`YYYY-MM-DD` in local timezone)
  - `getNextLocalMidnight(now?: Date): Date`
  - `shouldResetForNewDay(storedDateKey: string, now?: Date): boolean`
  - `createFreshDailyBudget(dateKey: string): DailyBudgetState`
- **Triggers (`useMidnightReset.ts`):** Must run ONLY after `_hasHydrated === true`, on (1) app launch, (2) `AppState` foreground transitions, and (3) a scheduled timeout for `getNextLocalMidnight()`.
- **Rollover Actions:** Archive the previous day into history, reset `baseUsedMinutes` to `0`, expire all unused bonus minutes, and clear `firedThresholds`.

---

## 4. Native Android Screen Time Module (`modules/scrollstop-screen-time/` & `plugins/`)

- **Provider Interface (`src/services/screenTime/types.ts`):**
  - `requestPermissions()`, `checkPermissions()`, `getInstalledApps()`, `getRestrictedApps()`, `getUsageStats(dateKey)`, `startMonitoringService()`, `stopMonitoringService()`, `triggerLockout(appId, untilIso)`.
- **Android Kotlin Implementation (`modules/scrollstop-screen-time/`):**
  - Query `UsageStatsManager` for real daily foreground usage per package name (`PACKAGE_USAGE_STATS`).
  - Query installed launchable apps via `PackageManager`.
  - Provide permission status checks and Android Settings deep-link intents for:
    - Usage Access (`Settings.ACTION_USAGE_ACCESS_SETTINGS`)
    - Display Over Other Apps (`Settings.ACTION_MANAGE_OVERLAY_PERMISSION`)
    - Battery Optimization exemption
  - Implement an Android **Foreground Service** that polls the active foreground app when monitoring is enabled and launches ScrollStop's lockout activity/overlay when a restricted app is opened at `0` remaining minutes.
- **Config Plugin (`plugins/withScrollStopNative.ts`):**
  - Declare required Android manifest permissions (`PACKAGE_USAGE_STATS`, `SYSTEM_ALERT_WINDOW`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`, and launcher intent queries) cleanly during `npx expo prebuild --platform android`.
- **Provider Selection (`src/services/screenTime/index.ts`):**
  - Use `androidProvider.ts` when running on native Android builds.
  - Fall back to `mockProvider.ts` in Jest unit tests or non-native environments so tests and UI iteration never crash.

---

## 5. Earned Bonus Hour Guardrails

- **Contract:** `awardBonusHour(taskId: string): BonusGrantResult` (`{ granted: boolean; minutesAdded: number; reason?: string }`)
- **Non-Negotiable Rules:**
  - Reject with `'base_not_exhausted'` if `remainingBaseMinutes > 0`.
  - Reject with `'daily_cap_reached'` if `bonusHoursEarnedToday >= maxBonusHoursPerDay`.
  - On valid grant, add `+60` bonus minutes (expiring at `12:00 AM` local midnight) and notify the native Android monitoring service to lift lockout until bonus minutes hit `0`.
- **Timer Drift Prevention:** Focus timers must compute remaining time from `startedAt + durationMs` timestamps, never by decrementing a naive `setInterval` counter.

---

## 6. Real-Time Intervention Engine (`src/services/interventionEngine.ts`)

- **Contract:** `evaluateUsageThresholds(budget, recentOpens, settings, now?) -> { triggered, shouldShowLockout }`
- **Deduplication:** Threshold nudges at **50% (60m)**, **80% (96m)**, and **95% (114m)** must fire **at most once per calendar day**, tracked via `firedThresholds`.
- **Rapid-Reopen Detection:** Detect repeated opens of restricted apps within a short window and trigger an alert/intervention.
- **Graceful Notification Fallback:** If `expo-notifications` permission is denied, fall back to in-app banners/modals without throwing.
- **Lockout Trigger:** Set `shouldShowLockout: true` when `totalRemainingMinutes === 0`.

---

## 7. Verification, Testing & APK Build Protocol

After every phase:
1. Summarize all files created/modified (path + purpose).
2. Run `npx tsc --noEmit` (must exit `0`) and `npx eslint .` (must exit `0`).
3. In Phase 7, run `npx jest --runInBand` (100% pass for `__tests__/midnightResetService.test.ts`, `interventionEngine.test.ts`, and `bonusGuardrail.test.ts` with clean mocks for `AsyncStorage`, `expo-notifications`, `expo-haptics`, and the native `scrollstop-screen-time` module).
4. **Primary APK Build Path (EAS Cloud Build):**
   - Ensure `eas.json` has a `preview` profile with `"android": { "buildType": "apk" }`.
   - Build installable APK via: `eas build -p android --profile preview`.