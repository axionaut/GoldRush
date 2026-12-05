import assert from "node:assert/strict";
import { auditDependencies, generateStripPlan } from "./scanner.js";

// 1. Tracker-heavy package.json (PostHog + Mixpanel + Segment + Sentry + LogRocket + Hotjar)
const bloatedPackageJson = JSON.stringify(
  {
    name: "bloated-saas-app",
    version: "1.0.0",
    dependencies: {
      react: "^19.0.0",
      "posthog-js": "^1.150.0",
      "mixpanel-browser": "^2.50.0",
      "@segment/analytics-next": "^1.65.0",
      "@sentry/browser": "^8.0.0",
      logrocket: "^7.0.0",
      "@hotjar/browser": "^1.0.9"
    }
  },
  null,
  2
);

const bloatedResult = auditDependencies(bloatedPackageJson, "bloated-saas-app");
assert.ok(bloatedResult.score <= 40, `Expected score <= 40 for bloated app, got ${bloatedResult.score}`);
assert.ok(bloatedResult.findings.length >= 5, `Expected >= 5 findings, got ${bloatedResult.findings.length}`);
assert.equal(bloatedResult.summary.detectedEcosystem, "npm");
assert.equal(bloatedResult.itemCount, 7);

for (const f of bloatedResult.findings) {
  assert.ok(f.pkg && f.category && f.severity && typeof f.penalty === "number" && f.removeCmd && f.note);
}

// 2. Clean dependency list (react, zod, hono)
const cleanPackageJson = JSON.stringify(
  {
    name: "clean-app",
    dependencies: {
      react: "^19.0.0",
      zod: "^3.23.0",
      hono: "^4.5.0"
    }
  },
  null,
  2
);

const cleanResult = auditDependencies(cleanPackageJson, "clean-app");
assert.equal(cleanResult.score, 100);
assert.equal(cleanResult.findings.length, 0);
assert.equal(cleanResult.grade, "A+");

// 3. generateStripPlan produces concrete npm uninstall and pip uninstall commands + env flags + checklist
const npmPlan = generateStripPlan(bloatedResult.findings, "npm");
assert.ok(
  npmPlan.commands.some((cmd) => cmd.startsWith("npm uninstall ") && cmd.includes("posthog-js") && cmd.includes("logrocket")),
  `Expected concrete npm uninstall command, got: ${JSON.stringify(npmPlan.commands)}`
);
assert.ok(npmPlan.envFlags.includes("DO_NOT_TRACK=1"));
assert.ok(npmPlan.envFlags.includes("NEXT_TELEMETRY_DISABLED=1"));
assert.ok(npmPlan.envFlags.includes("SCARF_ANALYTICS=false"));
assert.ok(npmPlan.envFlags.includes("ASTRO_TELEMETRY_DISABLED=1"));
assert.ok(npmPlan.checklist.length >= 3);
assert.match(npmPlan.script, /npm uninstall /);

// 4. Python requirements.txt detection + pip uninstall -y
const pythonReqs = `
fastapi==0.115.0
posthog==3.5.0
mixpanel==4.10.0
sentry-sdk==2.10.0
`;
const pyResult = auditDependencies(pythonReqs, "python-api");
assert.equal(pyResult.summary.detectedEcosystem, "pip");
assert.equal(pyResult.findings.length, 3);
assert.ok(pyResult.score < 70);

const pipPlan = generateStripPlan(pyResult.findings, "pip");
assert.ok(
  pipPlan.commands.some((cmd) => cmd.startsWith("pip uninstall -y ") && cmd.includes("posthog") && cmd.includes("sentry-sdk")),
  `Expected concrete pip uninstall -y command, got: ${JSON.stringify(pipPlan.commands)}`
);

// 5. Raw HTML / script snippet detection
const htmlSnippet = `
<script async src="https://www.googletagmanager.com/gtag/js?id=G-123456"></script>
<script>
  gtag('config', 'G-123456');
  fbq('init', '9999999');
</script>
`;
const snippetResult = auditDependencies(htmlSnippet, "marketing-site");
assert.ok(snippetResult.findings.some((f) => f.pkg === "gtag"));
assert.ok(snippetResult.findings.some((f) => f.pkg === "fbq"));
assert.ok(snippetResult.score <= 65);

console.log("All TelemetryAudit scanner tests passed:", {
  bloatedScore: bloatedResult.score,
  bloatedFindings: bloatedResult.findings.length,
  cleanScore: cleanResult.score,
  pythonFindings: pyResult.findings.length,
  snippetFindings: snippetResult.findings.length
});
