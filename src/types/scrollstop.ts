export type AppCategory =
  | 'social'
  | 'video'
  | 'gaming'
  | 'messaging'
  | 'entertainment'
  | 'other';

export interface RestrictedApp {
  packageName: string;
  appName: string;
  category: AppCategory;
  iconUri?: string;
  isRestricted: boolean;
}

export interface AppUsageRecord {
  packageName: string;
  appName: string;
  category: AppCategory;
  dateKey: string; // Local YYYY-MM-DD
  minutesUsed: number;
  sessionCount: number;
  lastUsedIso: string;
  firstUsedIso?: string;
  peakHour?: number; // 0-23 local device hour
}

export type InterventionThreshold = '50%' | '80%' | '95%';

export type InterventionTrigger = InterventionThreshold | 'rapid_reopen';

export type InterventionAction =
  | 'notification'
  | 'breathing_circle'
  | 'reflection_break'
  | 'friction_prompt'
  | 'lockout';

export interface InterventionEvent {
  id: string;
  dateKey: string; // Local YYYY-MM-DD
  trigger: InterventionTrigger;
  action: InterventionAction;
  timestampIso: string;
  packageName?: string;
  outcome?: 'returned_to_focus' | 'continued' | 'dismissed' | 'locked_out';
}

export interface DailyBudgetState {
  dateKey: string; // Local YYYY-MM-DD
  baseLimitMinutes: number; // Always 120
  baseUsedMinutes: number;
  bonusMinutesEarned: number;
  bonusMinutesUsed: number;
  bonusHoursEarnedToday: number;
  firedThresholds: InterventionThreshold[];
  lastUpdatedIso: string;
}

export interface DailyHistoryEntry {
  dateKey: string; // Local YYYY-MM-DD
  baseUsedMinutes: number;
  bonusMinutesEarned: number;
  bonusMinutesUsed: number;
  bonusHoursEarned: number;
  completedTasksCount: number;
  interventionsCount: number;
  appUsage: AppUsageRecord[];
}

export type BonusTaskCategory =
  | 'study'
  | 'homework'
  | 'exam_prep'
  | 'reading'
  | 'coding'
  | 'custom';

export type BonusVerificationType =
  | 'focus_timer'
  | 'checklist_reflection'
  | 'accountability_proof';

export type BonusTaskStatus = 'pending' | 'in_progress' | 'completed';

export interface BonusTask {
  id: string;
  title: string;
  category: BonusTaskCategory;
  verificationType: BonusVerificationType;
  status: BonusTaskStatus;
  targetDurationMinutes?: number;
  startedAtIso?: string;
  pausedAtIso?: string; // Set while a focus timer is paused
  accumulatedPausedMs?: number; // Total paused time of a focus timer
  completedAtIso?: string;
  checklistItems?: string[];
  reflectionNote?: string;
  proofUrl?: string;
  proofNote?: string;
  bonusGranted: boolean;
}

export type BonusGrantFailureReason =
  | 'base_not_exhausted'
  | 'daily_cap_reached'
  | 'task_not_verified'
  | 'already_claimed';

export interface BonusGrantResult {
  granted: boolean;
  minutesAdded: number;
  reason?: BonusGrantFailureReason;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface UserSettings {
  restrictedAppPackages: string[];
  maxBonusHoursPerDay: number; // Default 1
  notificationsEnabled: boolean;
  nudgesEnabled: boolean;
  rapidReopenAlertsEnabled: boolean;
  hapticsEnabled: boolean;
  theme: ThemePreference;
}

export interface BudgetStatus {
  remainingBaseMinutes: number;
  remainingBonusMinutes: number;
  totalRemainingMinutes: number;
  percentUsed: number;
  isLockedOut: boolean;
  canEarnBonus: boolean;
  msUntilMidnight: number;
}

export interface CategoryBreakdownItem {
  category: AppCategory;
  minutesUsed: number;
  sessionCount: number;
  percentageOfTotal: number;
}

export interface DailyTrendPoint {
  dateKey: string; // Local YYYY-MM-DD
  baseUsedMinutes: number;
  bonusUsedMinutes: number;
  completedTasksCount: number;
}

export interface TriggerInsight {
  id: string;
  title: string;
  description: string;
  peakHour?: number;
  topAppName?: string;
}

export interface AnalyticsSummary {
  dateKey: string;
  totalMinutesToday: number;
  totalSessionsToday: number;
  peakProcrastinationHour: number | null; // 0-23 local hour
  focusStreakDays: number;
  categoryBreakdown: CategoryBreakdownItem[];
  appBreakdown: AppUsageRecord[];
  weeklyTrend: DailyTrendPoint[];
  triggerInsights: TriggerInsight[];
}
