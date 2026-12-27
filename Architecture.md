# ScrollStop — System Architecture & Execution Plan (v1 Real Android APK)

**Stack:** React Native / Expo + TypeScript (Strict) + Expo Router + Zustand + AsyncStorage + Local Expo Native Module (Android Kotlin)  
**Target Environment:** Visual Studio Code, Expo Dev Client, and **EAS Cloud Build** (`preview` APK profile) as the primary APK compilation path (with local Gradle as an optional fallback).

---

## 1. Core Product Invariants (Non-Negotiable)

| Invariant | Specification |
| :--- | :--- |
| **Daily Base Limit** | **120 minutes (2 hours)** shared daily allowance across user-selected restricted apps. |
| **Fixed Midnight Reset** | Resets automatically at **12:00 AM local device time** every calendar day (never hardcode UTC), restoring the full 120-minute allowance regardless of when the previous limit ran out. No rollover. |
| **Earned Bonus Hour (+60m)** | Completing a qualifying productive activity unlocks **+60 minutes** **only after** `remainingBaseMinutes === 0`. Unused bonus time expires at 12:00 AM local midnight. Default cap: **1 bonus hour/day** (configurable in Settings). |
| **Real Android Enforcement** | Uses a local Expo Module (`modules/scrollstop-screen-time/`) written in **Kotlin** leveraging `UsageStatsManager`, `PackageManager`, a Foreground Service, and `SYSTEM_ALERT_WINDOW` overlay/lockout permissions to track and block restricted apps on a physical Android device. |
| **Verification Options** | (1) Timestamp-based **Focus/Study Timer** with pause/cancel guards; (2) **Checklist completion** paired with a required short reflection prompt; (3) Optional **Accountability Check-In** / proof note or Google Classroom & Drive verification URL. |
| **Real-Time Interventions** | Deduplicated once-per-day nudges at **50% (60m)**, **80% (96m)**, and **95% (114m)** thresholds; rapid-reopen alerts; timed **Attention Break** modals (breathing circle, reflection prompt, friction screen); **Active Lockout Screen** at 0 minutes with a live midnight countdown and CTA to earn the bonus hour. |
| **Usage Analytics** | Per-app/category breakdowns (time spent, session frequency, peak procrastination hour), daily/weekly trends (base vs. bonus vs. completed tasks), focus-streak counter, and trigger-insight cards. |

---

## 2. Project File Structure

```text
scrollstop/
├── app/
│   ├── _layout.tsx                          # Root layout, theme, listeners, midnight reset & lockout routing
│   ├── lockout.tsx                          # Active Lockout Screen (countdown + bonus CTA)
│   └── (tabs)/
│       ├── index.tsx                        # Main dashboard, daily budget ring, native permission status banner
│       ├── tasks.tsx                        # Productive Tasks Screen (bonus hour earning)
│       ├── analytics.tsx                    # Usage Tracking & Analytics Dashboard
│       └── settings.tsx                     # Restricted apps picker, permissions onboarding, bonus cap, __DEV__ simulator
├── modules/
│   └── scrollstop-screen-time/              # Local Expo Native Module (Android Kotlin)
│       ├── expo-module.config.json
│       ├── index.ts                         # TypeScript bridge to native Kotlin module
│       └── android/
│           └── src/main/java/expo/modules/scrollstopscreentime/
│               ├── ScrollStopScreenTimeModule.kt   # UsageStatsManager, PackageManager, Settings intents
│               └── ScrollStopMonitorService.kt     # Foreground Service polling active app & launching lockout
├── src/
│   ├── types/
│   │   └── scrollstop.ts                    # Core TypeScript interfaces
│   ├── store/
│   │   ├── useScrollStopStore.ts            # Zustand + AsyncStorage persisted store (hydration-safe)
│   │   └── selectors.ts                     # Pure derived budget status selectors
│   ├── services/
│   │   ├── midnightResetService.ts          # Local calendar day rollover & archiving logic
│   │   ├── interventionEngine.ts            # Threshold nudges, deduplication, rapid-reopen detection
│   │   └── screenTime/
│   │       ├── types.ts                     # ScreenTimeProvider interface
│   │       ├── androidProvider.ts           # Wraps local Kotlin module for real Android APK
│   │       ├── mockProvider.ts              # Fallback for Jest tests & non-native UI iteration
│   │       └── index.ts                     # Platform/environment provider selector
│   ├── hooks/
│   │   └── useMidnightReset.ts              # Launch (post-hydration), AppState foreground & midnight timeout hook
│   ├── components/
│   │   ├── tasks/
│   │   │   ├── TaskCard.tsx
│   │   │   ├── FocusTimerModal.tsx
│   │   │   ├── ChecklistReflectionModal.tsx
│   │   │   └── AccountabilityProofModal.tsx
│   │   ├── interventions/
│   │   │   ├── BreathingCircleModal.tsx
│   │   │   ├── ReflectionBreakModal.tsx
│   │   │   └── FrictionPromptModal.tsx
│   │   └── analytics/
│   │       ├── CategoryBreakdownList.tsx
│   │       ├── WeeklyTrendChart.tsx
│   │       ├── FocusStreakCard.tsx
│   │       └── TriggerInsightCard.tsx
│   └── utils/
│       └── analytics.ts                     # AnalyticsSummary aggregation utilities
├── plugins/
│   └── withScrollStopNative.ts              # Expo Config Plugin injecting Android Manifest permissions & service
├── __tests__/
│   ├── midnightResetService.test.ts
│   ├── interventionEngine.test.ts
│   └── bonusGuardrail.test.ts
├── .vscode/
│   └── settings.json                        # VS Code workspace settings
├── app.json / app.config.ts                 # Android package name (com.scrollstop.app) & plugins
├── eas.json                                 # EAS Build profiles ("preview" -> "buildType": "apk")
├── architecture.md
├── frontend_skills.md
├── backend_skills.md
├── tsconfig.json                            # Strict mode enabled
└── README.md
```

---

## 3. Core TypeScript Data Model (`src/types/scrollstop.ts`)

- **`AppUsageRecord`**: Per-app usage tracking (package name, time spent, session frequency, timestamps, category, peak procrastination hour).
- **`DailyBudgetState`**: Active local calendar day key, `baseUsedMinutes`, earned/remaining bonus minutes, `bonusHoursEarnedToday`, `firedThresholds`, and history archival record.
- **`BonusTask`**: Preset category (`study`, `homework`, `exam_prep`, `reading`, `coding`, `custom`), verification type, completion status, reflection note, and optional proof URL.
- **`InterventionEvent`**: Threshold crossed (`50%`, `80%`, `95%`, or `rapid_reopen`), timestamp, and modal/notification action taken.
- **`UserSettings`**: Selected restricted app package list, `maxBonusHoursPerDay` (default `1`), notification/nudge preferences, and theme settings.
- **`RestrictedApp`**, **`BonusGrantResult`**, **`AnalyticsSummary`**.

---

## 4. 7-Phase Execution Plan & Checkpoints

Execute strictly in order, one phase prompt at a time. Never skip ahead.

1. **Phase 1: Project Setup, Strict Tooling & Data Contracts**
   - Scaffold Expo TypeScript app with Expo Router, `app.json` (Android package `com.scrollstop.app`), `eas.json` (`preview` profile with `"buildType": "apk"`), strict `tsconfig.json`, ESLint, Prettier, `.vscode/settings.json`.
   - Install `zustand`, `@react-native-async-storage/async-storage`, `expo-notifications`, `expo-haptics`, `lucide-react-native`, `react-native-svg`, `expo-dev-client`.
   - Define `src/types/scrollstop.ts` and route shells.
2. **Phase 2: Core Budget State & Hydration-Safe Midnight Reset**
   - Build `midnightResetService.ts` (local time), `useScrollStopStore.ts` (with `_hasHydrated` guard), `selectors.ts`, and `useMidnightReset.ts`.
3. **Phase 3: Native Android Screen Time Module, Permissions & Dev Simulator**
   - Build local Expo Kotlin module (`modules/scrollstop-screen-time/`) for `UsageStatsManager`, `PackageManager`, Android Settings intents, and Foreground Service lockout.
   - Implement `plugins/withScrollStopNative.ts`, `androidProvider.ts`, `mockProvider.ts`, and Permissions Onboarding + `__DEV__` Simulator controls in `settings.tsx`.
4. **Phase 4: Earned Bonus Hour & Verification Modules**
   - Implement `awardBonusHour` guardrails (`base_not_exhausted`, `daily_cap_reached`) and notify native service to lift lockout on grant.
   - Build `tasks.tsx` and timestamp-based `FocusTimerModal`, `ChecklistReflectionModal`, and `AccountabilityProofModal`.
5. **Phase 5: Real-Time Interventions & Active Lockout Screen**
   - Build `interventionEngine.ts` (deduplicated 50%/80%/95% + rapid-reopen), Attention Break modals, and `app/lockout.tsx` with automatic and native deep-link routing.
6. **Phase 6: Dashboard, Usage Tracking & Analytics**
   - Complete `app/(tabs)/index.tsx` (with native monitoring status banner), `src/utils/analytics.ts`, and `app/(tabs)/analytics.tsx` with all 4 dashboard components.
7. **Phase 7: Jest Unit Tests, Theme Audit & Real Android APK Build**
   - Write Jest unit tests with native module mocks, audit WCAG AA contrast and permission states, and finalize `README.md` with EAS APK build commands (`eas build -p android --profile preview`).