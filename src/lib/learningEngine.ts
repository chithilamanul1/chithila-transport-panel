import fs from "fs";
import path from "path";

export interface LearnedExample {
  id: string;
  normalizedText: string;
  originalText: string;
  action: string;
  paramsSummary?: string;
  senderRole: "mom" | "dad" | "user";
  hitCount: number;
  successCount: number;
  lastUsedAt: string;
  createdAt: string;
}

export interface CreditUsageStats {
  totalAiCalls: number;
  fastPathSaves: number;
  estimatedTokensSaved: number;
  lastUpdatedAt: string;
}

interface LearningStore {
  examples: LearnedExample[];
  stats: CreditUsageStats;
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const LEARNING_FILE = path.join(DATA_DIR, "sera-learning.json");
const MAX_EXAMPLES = 250;

let memoryCache: LearningStore | null = null;
let flushTimer: NodeJS.Timeout | null = null;

function createEmptyStore(): LearningStore {
  return {
    examples: [],
    stats: {
      totalAiCalls: 0,
      fastPathSaves: 0,
      estimatedTokensSaved: 0,
      lastUpdatedAt: new Date().toISOString(),
    },
  };
}

function loadStore(): LearningStore {
  if (memoryCache) return memoryCache;
  try {
    if (fs.existsSync(LEARNING_FILE)) {
      const raw = fs.readFileSync(LEARNING_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<LearningStore>;
      memoryCache = {
        examples: Array.isArray(parsed.examples) ? parsed.examples : [],
        stats: parsed.stats || createEmptyStore().stats,
      };
      return memoryCache;
    }
  } catch (err) {
    console.warn("[LearningEngine] Failed loading store, starting fresh:", err);
  }
  memoryCache = createEmptyStore();
  return memoryCache;
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (!memoryCache) return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(LEARNING_FILE, JSON.stringify(memoryCache, null, 2), "utf8");
    } catch (err) {
      console.warn("[LearningEngine] Failed persisting store:", err);
    }
  }, 500);
}

export function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  const stop = new Set([
    "the", "a", "an", "is", "to", "for", "of", "in", "on", "at", "my", "me", "please", "can", "you",
    "eka", "ekak", "mata", "mage", "karanna", "danna", "mokakda", "මට", "මගේ", "එක", "එකක්", "කරන්න",
  ]);
  return normalizePhrase(text)
    .split(" ")
    .filter((w) => w.length > 1 && !stop.has(w));
}

// Actions that are safe to replay directly from a learned exact phrase without calling the LLM
const SAFE_ZERO_CREDIT_ACTIONS = new Set([
  "LIST_VIEW",
  "LIST_CLEAR",
  "BRIEFING_TODAY",
  "BRIEFING_WEEK",
  "EXPENSE_SUMMARY",
  "UNPAID_SUMMARY",
  "HABIT_VIEW",
  "AUTOPILOT_VIEW",
  "MEDITATE_MODE",
  "TIMETABLE_GENERATE",
]);

/**
 * Checks if an incoming message matches a proven, previously-learned phrase.
 * If matched, saves an LLM API call (0 credits used).
 */
export function matchLearnedFastPath(params: {
  text: string;
  senderRole: "mom" | "dad" | "user";
}): { action: string; reason: string } | null {
  const store = loadStore();
  const norm = normalizePhrase(params.text);
  if (!norm || norm.length < 3) return null;

  const exact = store.examples.find(
    (ex) =>
      ex.normalizedText === norm &&
      ex.senderRole === params.senderRole &&
      SAFE_ZERO_CREDIT_ACTIONS.has(ex.action) &&
      ex.successCount >= 2
  );

  if (!exact) return null;

  exact.hitCount += 1;
  exact.lastUsedAt = new Date().toISOString();
  store.stats.fastPathSaves += 1;
  store.stats.estimatedTokensSaved += 950;
  store.stats.lastUpdatedAt = new Date().toISOString();
  scheduleFlush();

  return {
    action: exact.action,
    reason: `Learned zero-credit fast-path (used ${exact.hitCount}x)`,
  };
}

/**
 * Records a successful task execution so Sera learns from it for future requests.
 */
export function recordLearnedTask(params: {
  text: string;
  action: string;
  senderRole: "mom" | "dad" | "user";
  paramsSummary?: string;
}): void {
  if (!params.action || params.action === "UNKNOWN" || params.action === "CONVERSATIONAL_REPLY") {
    return;
  }

  const norm = normalizePhrase(params.text);
  if (!norm || norm.length < 3 || norm.length > 220) return;

  const store = loadStore();
  const now = new Date().toISOString();

  const existing = store.examples.find(
    (ex) =>
      ex.normalizedText === norm &&
      ex.action === params.action &&
      ex.senderRole === params.senderRole
  );

  if (existing) {
    existing.successCount += 1;
    existing.hitCount += 1;
    existing.lastUsedAt = now;
    if (params.paramsSummary) existing.paramsSummary = params.paramsSummary;
  } else {
    store.examples.unshift({
      id: `learn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      normalizedText: norm,
      originalText: params.text.trim().slice(0, 180),
      action: params.action,
      paramsSummary: params.paramsSummary,
      senderRole: params.senderRole,
      hitCount: 1,
      successCount: 1,
      lastUsedAt: now,
      createdAt: now,
    });

    if (store.examples.length > MAX_EXAMPLES) {
      // Keep the most-used and newest entries
      store.examples.sort((a, b) => b.successCount - a.successCount || b.lastUsedAt.localeCompare(a.lastUsedAt));
      store.examples = store.examples.slice(0, MAX_EXAMPLES);
    }
  }

  store.stats.lastUpdatedAt = now;
  scheduleFlush();
}

/**
 * Retrieves up to `limit` relevant past successful tasks for few-shot prompt injection.
 */
export function getRelevantLearnedExamples(params: {
  text: string;
  senderRole: "mom" | "dad" | "user";
  limit?: number;
}): LearnedExample[] {
  const store = loadStore();
  if (!store.examples.length) return [];

  const limit = params.limit ?? 4;
  const queryTokens = tokenize(params.text);

  const scored = store.examples
    .filter((ex) => ex.senderRole === params.senderRole || ex.successCount >= 2)
    .map((ex) => {
      const exTokens = tokenize(ex.originalText);
      const overlap = queryTokens.filter((t) => exTokens.includes(t)).length;
      const score = overlap * 3 + Math.min(ex.successCount, 5) * 0.5;
      return { ex, score, overlap };
    })
    .filter((item) => item.overlap > 0 || item.ex.successCount >= 2)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((s) => s.ex);
}

export function recordAiCall(): void {
  const store = loadStore();
  store.stats.totalAiCalls += 1;
  store.stats.lastUpdatedAt = new Date().toISOString();
  scheduleFlush();
}

export function getLearningStats(): {
  totalLearnedExamples: number;
  stats: CreditUsageStats;
} {
  const store = loadStore();
  return {
    totalLearnedExamples: store.examples.length,
    stats: { ...store.stats },
  };
}
