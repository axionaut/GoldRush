import assert from "node:assert/strict";
import { analyzeSlop, deslopText } from "./analyzer.js";

const peakSlop = `
In today's fast-paced digital landscape, it's time to unleash the power of synergy and delve into a revolutionary game-changer.
Whether you're a solo founder or a global enterprise, our cutting-edge platform isn't just software, it's a testament to seamless innovation — designed to elevate your workflow — and take your productivity to the next level.
🚀 Supercharge your growth effortlessly
✨ Streamline every holistic tapestry
🔥 Harness pivotal insights in the realm of AI
💡 Empower teams to foster success
`;

const humanCopy = `
I spent 6 hours fixing a memory leak in our Postgres worker pool.
The culprit was an unclosed cursor inside parseRows() at line 142 that held 4.2 MB per job.
After adding a try/finally close() block and capping batch size at 500 rows, RSS dropped from 3.8 GB to 290 MB across 14,000 test runs.
Cost stayed $12/month on a single VPS.
`;

const slopResult = analyzeSlop(peakSlop, "Peak Slop Demo");
assert.ok(slopResult.score >= 65, `Expected peak slop >= 65, got ${slopResult.score}`);
assert.ok(slopResult.flags.length >= 4, "Expected multiple forensic flags");

const humanResult = analyzeSlop(humanCopy, "Human Engineering Log");
assert.ok(humanResult.score <= 25, `Expected human copy <= 25, got ${humanResult.score}`);

const cleaned = deslopText(peakSlop);
const afterResult = analyzeSlop(cleaned, "Cleaned");
assert.ok(
  afterResult.score < slopResult.score,
  `Expected deslopText() to reduce score (${slopResult.score} -> ${afterResult.score})`
);

console.log(
  `SlopIndex tests passed! (Slop=${slopResult.score}/100, Human=${humanResult.score}/100, Cleaned=${afterResult.score}/100)`
);
