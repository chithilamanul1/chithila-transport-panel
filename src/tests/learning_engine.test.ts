import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getLearningStats,
  getRelevantLearnedExamples,
  matchLearnedFastPath,
  recordLearnedTask,
} from "../lib/learningEngine";

test("Self-learning engine records Sinhala/English tasks and enables zero-credit fast-path", () => {
  const uniquePhrase = "මගේ ලැයිස්තුවේ මොනවද තියෙන්නේ test99";

  // First occurrence: recorded, not yet promoted to fast-path
  recordLearnedTask({
    text: uniquePhrase,
    action: "LIST_VIEW",
    senderRole: "user",
    paramsSummary: "Show all saved lists",
  });

  // Second successful occurrence: promoted to zero-credit fast-path
  recordLearnedTask({
    text: uniquePhrase,
    action: "LIST_VIEW",
    senderRole: "user",
    paramsSummary: "Show all saved lists",
  });

  const fastHit = matchLearnedFastPath({
    text: uniquePhrase,
    senderRole: "user",
  });
  assert.ok(fastHit, "Repeated safe phrase should hit zero-credit fast-path");
  assert.equal(fastHit?.action, "LIST_VIEW");

  const relevant = getRelevantLearnedExamples({
    text: "ලැයිස්තුවේ තියෙන්නේ මොනවද",
    senderRole: "user",
    limit: 3,
  });
  assert.ok(relevant.length >= 1, "Should retrieve relevant Sinhala learned example");

  const stats = getLearningStats();
  assert.ok(stats.stats.fastPathSaves >= 1, "Should track fast-path credit savings");
  assert.ok(stats.stats.estimatedTokensSaved >= 950, "Should estimate tokens saved");
});
