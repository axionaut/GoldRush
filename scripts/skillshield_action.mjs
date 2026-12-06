import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  scanSkillMarkdown,
  scanMcpManifest,
  scanPackageManifest,
  redactSecrets,
} from "../engines/x402-api/skill_shield.mjs";

const SEVERITY_RANK = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".scratch",
  "dist",
  "build",
  ".next",
]);

function classifyFile(filePath) {
  const base = path.basename(filePath).toLowerCase();
  if (base === "package.json") return "package";
  if (base.endsWith(".json") && base.includes("mcp")) return "mcp";
  if (
    base === "skill.md" ||
    base === "claude.md" ||
    base === "agents.md" ||
    base === ".cursorrules" ||
    base.endsWith(".skill.md")
  ) {
    return "skill";
  }
  return null;
}

function walkTargets(targetPath, maxFiles, results = []) {
  if (results.length >= maxFiles || !fs.existsSync(targetPath)) return results;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    const kind = classifyFile(targetPath);
    if (kind) results.push({ path: targetPath, kind });
    return results;
  }
  if (!stat.isDirectory()) return results;
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (results.length >= maxFiles) break;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkTargets(path.join(targetPath, entry.name), maxFiles, results);
    } else if (entry.isFile()) {
      const fullPath = path.join(targetPath, entry.name);
      const kind = classifyFile(fullPath);
      if (kind) results.push({ path: fullPath, kind });
    }
  }
  return results;
}

export async function runScan({
  targetPath = ".",
  failOn = "high",
  maxFiles = 100,
} = {}) {
  const root = path.resolve(targetPath);
  const limit = Math.max(1, Number.isFinite(Number(maxFiles)) ? Number(maxFiles) : 100);
  const targets = walkTargets(root, limit);
  const reports = [];
  let maxSeverityRank = 0;
  let totalRiskScore = 0;
  let totalFindings = 0;

  for (const item of targets) {
    const relPath = path.relative(process.cwd(), item.path) || path.basename(item.path);
    const raw = fs.readFileSync(item.path, "utf8");
    const findings = [];
    let fileScore = 0;

    try {
      if (item.kind === "skill") {
        const res = await scanSkillMarkdown(raw, { sourceName: relPath });
        findings.push(...res.findings);
        fileScore = Math.max(fileScore, res.risk_score);
      } else if (item.kind === "mcp") {
        const res = await scanMcpManifest(raw);
        findings.push(...res.findings);
        fileScore = Math.max(fileScore, res.risk_score);
      } else if (item.kind === "package") {
        const res = await scanPackageManifest(raw);
        findings.push(...res.findings);
        fileScore = Math.max(fileScore, res.risk_score);
      }
      const secRes = await redactSecrets(raw);
      if (secRes.contains_secrets) {
        findings.push(
          ...secRes.findings.map((f) => ({
            ...f,
            message: `Hardcoded credential pattern (${f.rule_id}) detected.`,
          }))
        );
        fileScore = Math.min(100, fileScore + secRes.redacted_count * 25);
      }
    } catch (err) {
      findings.push({
        rule_id: "PARSE_ERROR",
        severity: "LOW",
        message: `Failed scanning ${relPath}: ${err.message}`,
      });
    }

    for (const f of findings) {
      const rank = SEVERITY_RANK[String(f.severity || "LOW").toUpperCase()] || 1;
      if (rank > maxSeverityRank) maxSeverityRank = rank;
    }
    totalRiskScore += fileScore;
    totalFindings += findings.length;
    reports.push({
      file: relPath,
      kind: item.kind,
      risk_score: fileScore,
      finding_count: findings.length,
      findings,
    });
  }

  let verdict = "SAFE";
  if (maxSeverityRank >= SEVERITY_RANK.CRITICAL || maxSeverityRank >= SEVERITY_RANK.HIGH) {
    verdict = "BLOCK";
  } else if (totalFindings > 0) {
    verdict = "WARN";
  }

  const normalizedFailOn = String(failOn || "high").trim().toLowerCase();
  const threshold =
    normalizedFailOn === "none"
      ? 999
      : SEVERITY_RANK[normalizedFailOn.toUpperCase()] || SEVERITY_RANK.HIGH;
  const shouldFail = maxSeverityRank >= threshold;

  return {
    verdict,
    risk_score: totalRiskScore,
    finding_count: totalFindings,
    files_scanned: targets.length,
    shouldFail,
    failOn: normalizedFailOn,
    reports,
  };
}

function buildStepSummary(summary) {
  const lines = [
    "### SkillShield Security Scan Report",
    "",
    `- **Verdict:** \`${summary.verdict}\``,
    `- **Files Scanned:** ${summary.files_scanned}`,
    `- **Total Findings:** ${summary.finding_count}`,
    `- **Aggregate Risk Score:** ${summary.risk_score}`,
    "",
  ];
  const flagged = summary.reports.filter((r) => r.finding_count > 0);
  if (flagged.length === 0) {
    lines.push("All scanned AI skill files, MCP manifests, and package manifests passed with zero findings.");
  } else {
    lines.push("| File | Kind | Findings | Top Severity |");
    lines.push("| --- | --- | ---: | --- |");
    for (const r of flagged) {
      const top = r.findings.reduce(
        (acc, f) =>
          (SEVERITY_RANK[f.severity] || 0) > (SEVERITY_RANK[acc] || 0) ? f.severity : acc,
        "LOW"
      );
      lines.push(`| \`${r.file}\` | ${r.kind} | ${r.finding_count} | ${top} |`);
    }
  }
  lines.push(
    "",
    "---",
    "Need full SARIF/compliance dossiers, pre-sign EVM calldata guards, or CI Pro packs? Explore [SkillShield Pro](https://axionaut.github.io/GoldRush/skillshield/) or the pay-per-call [GoldRush MCP Server](https://goldrush-x402-api.goldrush-axionaut.workers.dev/mcp)."
  );
  return lines.join("\n") + "\n";
}

async function main() {
  const targetPath = process.env.INPUT_PATH || ".";
  const failOn = process.env.INPUT_FAIL_ON || process.env["INPUT_FAIL-ON"] || "high";
  const maxFiles = process.env.INPUT_MAX_FILES || process.env["INPUT_MAX-FILES"] || "100";

  const summary = await runScan({ targetPath, failOn, maxFiles });
  console.log(
    `[SkillShield] verdict=${summary.verdict} files=${summary.files_scanned} findings=${summary.finding_count} score=${summary.risk_score}`
  );
  for (const r of summary.reports) {
    if (r.finding_count > 0) {
      console.log(`  - ${r.file} (${r.kind}): ${r.finding_count} finding(s)`);
    }
  }

  const ghOutput = process.env.GITHUB_OUTPUT;
  if (ghOutput) {
    fs.appendFileSync(
      ghOutput,
      `verdict=${summary.verdict}\nrisk_score=${summary.risk_score}\nfinding_count=${summary.finding_count}\nfiles_scanned=${summary.files_scanned}\n`
    );
  }
  const ghSummary = process.env.GITHUB_STEP_SUMMARY;
  if (ghSummary) {
    fs.appendFileSync(ghSummary, buildStepSummary(summary));
  }

  if (summary.shouldFail) {
    console.error(
      `[SkillShield] Failing workflow because max finding severity meets fail-on='${summary.failOn}'.`
    );
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
