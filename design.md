# ScrollStop — Frontend Skills & Design Guidelines

Use this guide for all UI, navigation, styling, animations, and component work in **ScrollStop**.

---

## 1. Design Philosophy

- **Calm, Supportive, Intentional:** Clarity over density, mindful friction, and zero-shame feedback.
- **Never Punitive:** Interventions should feel like a supportive coach, not a harsh error dialog.

---

## 2. Color System & Theme

Support both **Dark Mode** and **Light Mode** with strict **WCAG AA contrast** ($\ge 4.5:1$ for body text, $\ge 3:1$ for large text and UI controls). Use semantic color tokens:

- **Background / Surface:** Clean, low-glare neutral surfaces with subtle elevation or borders.
- **Primary Accent:** Calm Indigo or Teal for primary actions and focus indicators.
- **Safe / Progress:** Emerald green (0%–49% budget used, active focus streaks).
- **Warning:** Warm Amber (50%–80% budget used, gentle nudges).
- **Critical / Lockout:** Soft Coral / Crimson (95%–100% budget used, active lockout).
- **Text Primary / Secondary:** High-contrast primary copy, muted secondary metadata.

---

## 3. Typography

- **Font Family:** System sans-serif for native performance and readability.
- **Tabular Numerals (Mandatory for Timers):** All countdowns, focus timers, and budget displays **MUST** use `fontVariant: ['tabular-nums']` to prevent layout jitter as numbers tick.
- **Hierarchy:** Semibold section titles, comfortable `1.4–1.5x` line height for body copy, and compact uppercase status pills.

---

## 4. Layout & Expo Router Navigation

- Keep route files under `app/` thin—**never put business logic, calculations, or storage calls directly inside route files.**
- **Tab Routes (`app/(tabs)/`):**
  - `index.tsx`: Main Dashboard (daily budget ring/bar, remaining base/bonus time, quick dev simulator controls when in Expo Go).
  - `tasks.tsx`: Productive Tasks Screen (preset categories: Study, Homework, Exam Prep, Reading, Coding, Custom; verification modals).
  - `analytics.tsx`: Usage Tracking & Analytics Dashboard.
  - `settings.tsx`: Restricted apps picker, `maxBonusHoursPerDay`, notification/nudge toggles, theme switcher.
- **Modal / Full-Screen Route:**
  - `app/lockout.tsx`: Full-screen Active Lockout Screen showing a live countdown to `12:00 AM` local midnight and a prominent CTA routing to `/(tabs)/tasks`.

---

## 5. Components, Interventions & Feedback

- **Icons:** Use `lucide-react-native` (`20px–24px` stroke icons).
- **Charts & Visuals:** Use `react-native-svg` for the breathing circle, budget progress rings, and weekly trend charts (`WeeklyTrendChart.tsx`).
- **Haptics:** Use subtle `expo-haptics` feedback on intervention triggers, focus timer completions, and bonus hour unlocks.
- **Attention Break Modals (`src/components/interventions/`):**
  - `BreathingCircleModal.tsx`: Smooth timed breathing check-in circle.
  - `ReflectionBreakModal.tsx`: Minimal-friction reflection prompt.
  - `FrictionPromptModal.tsx`: Two-button layout — *Return to Focus* (primary CTA) vs. *Continue* (muted secondary).
- **Graceful States:** Every screen and chart **must** render cleanly in empty initial states, loading states, and denied-permission states.

---

## 6. Frontend Coding Standards

- TypeScript `strict: true` — no `any`, no unsafe non-null assertions (`!`).
- One primary responsibility per component file.
- Consume state via pure selectors from `src/store/selectors.ts` to avoid unnecessary re-renders.