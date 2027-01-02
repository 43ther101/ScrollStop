import type {
  BonusTask,
  BonusTaskCategory,
  BonusVerificationType,
} from '@/types/scrollstop';

export const MAX_TASK_TITLE_LENGTH = 80;
export const DEFAULT_FOCUS_MINUTES = 25;
export const FOCUS_DURATION_OPTIONS_MINUTES: readonly number[] = [15, 25, 45, 60];
export const ALLOWED_PROOF_HOSTS: readonly string[] = [
  'classroom.google.com',
  'drive.google.com',
  'docs.google.com',
];

export const CATEGORY_LABELS: Record<BonusTaskCategory, string> = {
  study: 'Study blocks',
  homework: 'Homework/assignments',
  exam_prep: 'Exam prep',
  reading: 'Reading',
  coding: 'Coding/projects',
  custom: 'Custom goal',
};

export const VERIFICATION_LABELS: Record<BonusVerificationType, string> = {
  focus_timer: 'Focus timer',
  checklist_reflection: 'Checklist + reflection',
  accountability_proof: 'Accountability proof',
};

export interface TaskPreset {
  category: Exclude<BonusTaskCategory, 'custom'>;
  title: string;
  verificationType: BonusVerificationType;
  targetDurationMinutes?: number;
  checklistItems?: string[];
}

export const TASK_PRESETS: readonly TaskPreset[] = [
  {
    category: 'study',
    title: 'Study block',
    verificationType: 'focus_timer',
    targetDurationMinutes: 25,
  },
  {
    category: 'homework',
    title: 'Finish an assignment',
    verificationType: 'accountability_proof',
  },
  {
    category: 'exam_prep',
    title: 'Exam prep session',
    verificationType: 'checklist_reflection',
    checklistItems: [
      'Reviewed my notes or past papers',
      'Practiced hard topics',
      'Listed what to revisit',
    ],
  },
  {
    category: 'reading',
    title: 'Reading session',
    verificationType: 'focus_timer',
    targetDurationMinutes: 25,
  },
  {
    category: 'coding',
    title: 'Coding or project work',
    verificationType: 'checklist_reflection',
    checklistItems: [
      'Worked on a concrete goal',
      'Tested or reviewed my work',
      'Noted what comes next',
    ],
  },
];

export const DEFAULT_CHECKLIST_ITEMS: readonly string[] = [
  'Finished the work I planned',
  'Reviewed what I produced',
  'Noted what comes next',
];

export interface NewTaskInput {
  title: string;
  category: BonusTaskCategory;
  verificationType: BonusVerificationType;
  targetDurationMinutes?: number;
  checklistItems?: string[];
}

export type TaskVerificationPayload =
  | { type: 'focus_timer'; elapsedMs: number }
  | { type: 'checklist_reflection'; checkedItems: string[]; reflectionNote: string }
  | { type: 'accountability_proof'; proofNote?: string; proofUrl?: string };

export interface TaskActionResult {
  ok: boolean;
  error?: string;
}

export interface ProofUrlValidation {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

/** Empty input is valid (the URL is optional) and yields no normalized URL. */
export function validateProofUrl(raw: string): ProofUrlValidation {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: true };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a full link that starts with https://' };
  }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') {
    return { valid: false, error: 'Enter a full link that starts with https://' };
  }
  // Strict hostname equality against an allowlist (no substring matching).
  if (!ALLOWED_PROOF_HOSTS.includes(parsed.hostname.toLowerCase())) {
    return {
      valid: false,
      error: 'Only Google Classroom, Drive, or Docs links are accepted.',
    };
  }
  return { valid: true, normalizedUrl: trimmed };
}

export function sanitizeDurationMinutes(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_FOCUS_MINUTES;
  }
  return Math.min(180, Math.max(1, Math.floor(value)));
}

export function normalizeNewTask(input: NewTaskInput): Omit<BonusTask, 'id'> | null {
  const title = input.title.trim().slice(0, MAX_TASK_TITLE_LENGTH);
  if (title.length === 0) {
    return null;
  }

  const base: Omit<BonusTask, 'id'> = {
    title,
    category: input.category,
    verificationType: input.verificationType,
    status: 'pending',
    bonusGranted: false,
  };

  if (input.verificationType === 'focus_timer') {
    return { ...base, targetDurationMinutes: sanitizeDurationMinutes(input.targetDurationMinutes) };
  }
  if (input.verificationType === 'checklist_reflection') {
    const items = (input.checklistItems ?? [])
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    return {
      ...base,
      checklistItems: items.length > 0 ? items : [...DEFAULT_CHECKLIST_ITEMS],
    };
  }
  return base;
}

export function createTaskId(now: number = Date.now()): string {
  return `task-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Validates a completion payload and returns the fields to merge into the task. */
export function verifyTaskCompletion(
  task: BonusTask,
  payload: TaskVerificationPayload,
  now: Date
): { ok: true; patch: Partial<BonusTask> } | { ok: false; error: string } {
  if (task.verificationType !== payload.type) {
    return { ok: false, error: 'This task uses a different verification method.' };
  }
  const completedAtIso = now.toISOString();

  if (payload.type === 'focus_timer') {
    const requiredMs = sanitizeDurationMinutes(task.targetDurationMinutes) * 60_000;
    if (!Number.isFinite(payload.elapsedMs) || payload.elapsedMs < requiredMs) {
      return { ok: false, error: 'The focus session is not finished yet.' };
    }
    return { ok: true, patch: { status: 'completed', completedAtIso } };
  }

  if (payload.type === 'checklist_reflection') {
    const items = task.checklistItems ?? [];
    const allChecked = items.every((item) => payload.checkedItems.includes(item));
    if (!allChecked) {
      return { ok: false, error: 'Check off every item first.' };
    }
    const reflectionNote = payload.reflectionNote.trim();
    if (reflectionNote.length === 0) {
      return { ok: false, error: 'Add a short reflection to finish.' };
    }
    return { ok: true, patch: { status: 'completed', completedAtIso, reflectionNote } };
  }

  const proofNote = payload.proofNote?.trim() ?? '';
  const urlResult = validateProofUrl(payload.proofUrl ?? '');
  if (!urlResult.valid) {
    return { ok: false, error: urlResult.error ?? 'That link is not valid.' };
  }
  return {
    ok: true,
    patch: {
      status: 'completed',
      completedAtIso,
      proofNote: proofNote.length > 0 ? proofNote : undefined,
      proofUrl: urlResult.normalizedUrl,
    },
  };
}

export interface FocusTimerClock {
  startedAtMs: number;
  pausedTotalMs: number;
  pausedAtMs: number | null;
}

/** Elapsed focus time from timestamps only, so backgrounding or pausing never drifts. */
export function computeElapsedMs(clock: FocusTimerClock, nowMs: number): number {
  const reference = clock.pausedAtMs ?? nowMs;
  return Math.max(0, reference - clock.startedAtMs - clock.pausedTotalMs);
}

export function computeRemainingMs(
  clock: FocusTimerClock,
  durationMs: number,
  nowMs: number
): number {
  return Math.max(0, durationMs - computeElapsedMs(clock, nowMs));
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}
