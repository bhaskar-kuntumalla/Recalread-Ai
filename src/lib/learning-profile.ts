import { generateId } from "@/lib/conversation-utils";
import { scopedStorageKey } from "@/lib/storage-scope";

export const LEARNING_PROFILE_KEY = "recallread.learning-profile.v1";

export type ExplanationDifficulty = "beginner" | "intermediate" | "advanced";

export type ReminderType =
  | "reading"
  | "unfinished_book"
  | "flashcards"
  | "quiz"
  | "goal"
  | "custom";

export type StudyReminder = {
  id: string;
  title: string;
  type: ReminderType;
  time: string; // HH:MM
  enabled: boolean;
  note?: string;
};

export type LearningProfile = {
  version: 1;
  displayName: string;
  difficulty: ExplanationDifficulty;
  simpleExplanations: boolean;
  includeExamples: boolean;
  stepByStep: boolean;
  topics: string[];
  dailyPagesGoal: number;
  dailyMinutesGoal: number;
  activityByDate: Record<string, { pages: number; minutes: number }>;
  reminders: StudyReminder[];
  updatedAt: string;
};

export const DEFAULT_LEARNING_PROFILE: LearningProfile = {
  version: 1,
  displayName: "Guest learner",
  difficulty: "intermediate",
  simpleExplanations: true,
  includeExamples: true,
  stepByStep: true,
  topics: [],
  dailyPagesGoal: 15,
  dailyMinutesGoal: 30,
  activityByDate: {},
  reminders: [],
  updatedAt: "",
};

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function readLearningProfile(scopeOverride?: string): LearningProfile {
  if (!canUseStorage()) return DEFAULT_LEARNING_PROFILE;
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(LEARNING_PROFILE_KEY, scopeOverride));
    if (!raw) return DEFAULT_LEARNING_PROFILE;
    const p = JSON.parse(raw) as Partial<LearningProfile>;
    if (!p || p.version !== 1) return DEFAULT_LEARNING_PROFILE;
    return {
      version: 1,
      displayName: typeof p.displayName === "string" && p.displayName.trim() ? p.displayName.trim() : "Guest learner",
      difficulty:
        p.difficulty === "beginner" || p.difficulty === "intermediate" || p.difficulty === "advanced"
          ? p.difficulty
          : "intermediate",
      simpleExplanations: typeof p.simpleExplanations === "boolean" ? p.simpleExplanations : true,
      includeExamples: typeof p.includeExamples === "boolean" ? p.includeExamples : true,
      stepByStep: typeof p.stepByStep === "boolean" ? p.stepByStep : true,
      topics: Array.isArray(p.topics) ? p.topics.filter((t): t is string => typeof t === "string") : [],
      dailyPagesGoal:
        typeof p.dailyPagesGoal === "number" && p.dailyPagesGoal >= 1 ? Math.floor(p.dailyPagesGoal) : 15,
      dailyMinutesGoal:
        typeof p.dailyMinutesGoal === "number" && p.dailyMinutesGoal >= 5 ? Math.floor(p.dailyMinutesGoal) : 30,
      activityByDate: p.activityByDate && typeof p.activityByDate === "object" ? p.activityByDate : {},
      reminders: Array.isArray(p.reminders) ? p.reminders : [],
      updatedAt: typeof p.updatedAt === "string" ? p.updatedAt : "",
    };
  } catch {
    return DEFAULT_LEARNING_PROFILE;
  }
}

export function saveLearningProfile(patch: Partial<Omit<LearningProfile, "version">>): LearningProfile {
  const cur = readLearningProfile();
  const next: LearningProfile = {
    ...cur,
    ...patch,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(scopedStorageKey(LEARNING_PROFILE_KEY), JSON.stringify(next));
    } catch {
      // non-fatal
    }
  }
  return next;
}

export function recordReadingActivity(pagesDelta = 1, minutesDelta = 0): LearningProfile {
  const cur = readLearningProfile();
  const key = todayKey();
  const prev = cur.activityByDate[key] || { pages: 0, minutes: 0 };
  const nextMap = {
    ...cur.activityByDate,
    [key]: {
      pages: Math.max(0, prev.pages + pagesDelta),
      minutes: Math.max(0, prev.minutes + minutesDelta),
    },
  };
  return saveLearningProfile({ activityByDate: nextMap });
}

export function computeReadingStreak(profile: LearningProfile, now = new Date()): number {
  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i < 365; i++) {
    const key = todayKey(cursor);
    const entry = profile.activityByDate[key];
    if (entry && (entry.pages > 0 || entry.minutes > 0)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else if (i === 0) {
      // Today hasn't started yet; still check yesterday to keep active streak honest.
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function getTodayProgress(profile: LearningProfile): { pages: number; minutes: number } {
  return profile.activityByDate[todayKey()] || { pages: 0, minutes: 0 };
}

export function addReminder(input: Omit<StudyReminder, "id">): LearningProfile {
  const cur = readLearningProfile();
  return saveLearningProfile({
    reminders: [
      ...cur.reminders,
      {
        id: generateId(),
        title: input.title.trim().slice(0, 80) || "Study reminder",
        type: input.type,
        time: input.time || "19:00",
        enabled: input.enabled,
        note: input.note?.trim().slice(0, 200),
      },
    ],
  });
}

export function toggleReminder(id: string): LearningProfile {
  const cur = readLearningProfile();
  return saveLearningProfile({
    reminders: cur.reminders.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
  });
}

export function deleteReminder(id: string): LearningProfile {
  const cur = readLearningProfile();
  return saveLearningProfile({
    reminders: cur.reminders.filter((r) => r.id !== id),
  });
}
