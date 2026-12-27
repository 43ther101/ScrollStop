# ScrollStop

**ScrollStop** is an anti-procrastination screen time management application built with **React Native, Expo, TypeScript, Expo Router, and Zustand**. It combines a strict 2-hour daily app budget with fixed midnight resets, mindful real-time interventions, and an earned bonus hour system tied to productive tasks.

---

## Core Features

- **120-Minute Daily Budget:** Shared daily allowance across user-selected restricted apps.
- **Fixed 12:00 AM Local Reset:** Automatically archives the previous day and restores the full 2-hour budget at local midnight (no rollover).
- **Earned Bonus Hour (+60 min):** Unlockable only after the base 2-hour budget reaches `0` by completing a verified productive task (Focus Timer, Checklist + Reflection, or Accountability Proof). Capped at 1 bonus hour/day by default.
- **Real-Time Interventions:** Deduplicated nudges at 50%, 80%, and 95% usage, rapid-reopen alerts, Attention Break modals, and an Active Lockout screen at 0 minutes.
- **Usage Analytics:** Per-app/category breakdowns, weekly trends, focus streaks, and trigger insights.

---

## Prerequisites

- **Node.js** (LTS recommended)
- **VS Code** (with ESLint and Prettier extensions)
- **Expo Go** app on a physical iOS/Android device, or a local simulator/emulator

---

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start the Expo development server:**
   ```bash
   npx expo start
   ```
   Scan the QR code with Expo Go (the app defaults to `MockScreenTimeProvider` inside Expo Go so all features work end-to-end without native crashes).

---

## Verification & Quality Commands

Run these checkpoints after every development phase:

```bash
# TypeScript strict type-checking
npx tsc --noEmit

# Linting
npx eslint .

# Unit tests (Jest)
npx jest --runInBand
```

---

## Native Development Builds (EAS)

To test native screen time permissions (Android `UsageStatsManager` / overlay, iOS `FamilyControls` / Screen Time API) via `plugins/withScrollStopNative.ts`:

```bash
npx expo prebuild
npx expo run:android
# or
npx expo run:ios
```

---

## AI Agent Workflow Guidelines

When using AI coding agents in VS Code on this repository, always instruct them to read:
1. `architecture.md` — Project structure, data models, and 7-phase plan.
2. `frontend_skills.md` — UI/UX design tokens, Expo Router rules, and component standards.
3. `backend_skills.md` — State management, midnight reset logic, guardrails, and testing rules.