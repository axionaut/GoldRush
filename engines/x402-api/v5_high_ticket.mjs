/**
 * GoldRush x402 v5 High-Ticket Agent Endpoints ($0.02 - $0.05 USDC)
 *
 * Pure zero-API-key modules for Cloudflare Workers & Node v20 Web API:
 * - POST /v1/redact-batch       ($0.02 / 20000 units): Batch PII & secret redaction (up to 50 docs) + GDPR/SOC2 compliance score
 * - POST /v1/repo-audit-deep    ($0.05 / 50000 units): Deep 39-rule SkillShield + supply-chain/exfil audit + remediation checklist
 * - GET  /v1/token-rug-dossier  ($0.05 / 50000 units): Multi-source DexScreener + GoPlus + Honeypot.is rug-pull & liquidity dossier
 */

import {
  redactSecrets,
  scanMcpManifest,
  scanPackageManifest,
  scanSkillMarkdown,
  sha256Hex,
} from "./skill_shield.mjs";

export const REDACT_BATCH_PRICE_USDC_UNITS = "20000"; // $0.02 USDC (6 decimals)
export const REPO_AUDIT_DEEP_PRICE_USDC_UNITS = "50000"; // $0.05 USDC (6 decimals)
export const TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS = "50000"; // $0.05 USDC (6 decimals)

const RUG_CHAINS = {
  base: { chainId: 8453, dsId: "base" },
  ethereum: { chainId: 1, dsId: "ethereum" },
  arbitrum: { chainId: 42161, dsId: "arbitrum" },
  optimism: { chainId: 10, dsId: "optimism" },
  polygon: { chainId: 137, dsId: "polygon" },
  bsc: { chainId: 56, dsId: "bsc" },
  avalanche: { chainId: 43114, dsId: "avalanche" },
};

const REPO_SLUG_RE = /^[a-zA-Z0-9._-]{1,64}\/[a-zA-Z0-9._-]{1,100}$/;
const REF_RE = /^[a-zA-Z0-9._/-]{1,80}$/;

const PII_PATTERNS = [
  {
    id: "EMAIL_ADDRESS",
    severity: "MEDIUM",
    category: "pii",
    gdprArticle: "Art. 4(1) Personal Data",
    soc2Control: "CC6.1 Logical Access & Confidentiality",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}\b/g,
    replacement: "[REDACTED:EMAIL]",
  },
  {
    id: "US_SSN",
    severity: "CRITICAL",
    category: "pii",
    gdprArticle: "Art. 9 Special Category / National ID",
    soc2Control: "C1.1 Confidential Information Protection",
    regex: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g,
    replacement: "[REDACTED:SSN]",
  },
  {
    id: "CREDIT_CARD",
    severity: "CRITICAL",
    category: "pii",
    gdprArticle: "Art. 32 Security of Financial Data",
    soc2Control: "C1.1 Confidential Information Protection",
    regex: /\b(?:4\d{3}|5[1-5]\d{2}|3[47]\d{2}|6(?:011|5\d{2}))[- ]?\d{4}[- ]?\d{4}[- ]?\d{3,4}\b/g,
    replacement: "[REDACTED:CREDIT_CARD]",
  },
  {
    id: "PHONE_NUMBER",
    severity: "MEDIUM",
    category: "pii",
    gdprArticle: "Art. 4(1) Personal Data",
    soc2Control: "P4.2 Personal Information Use",
    regex: /(?<!\w)(?:\+\d{1,3}[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4}\b/g,
    replacement: "[REDACTED:PHONE]",
  },
  {
    id: "IPV4_ADDRESS",
    severity: "LOW",
    category: "pii",
    gdprArticle: "Recital 30 Online Identifier",
    soc2Control: "CC6.6 Boundary Protection",
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g,
    replacement: "[REDACTED:IPV4]",
  },
  {
    id: "IBAN",
    severity: "HIGH",
    category: "pii",
    gdprArticle: "Art. 32 Security of Financial Data",
    soc2Control: "C1.1 Confidential Information Protection",
    regex: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g,
    replacement: "[REDACTED:IBAN]",
  },
];

// 10 additional deep supply-chain, exfiltration, persistence, and privilege-escalation rules
// Combined with SkillShield core (14 SKILL + 2 MCP + 10 SECRET + 3 PACKAGE = 29) => 39 total rules.
const DEEP_AUDIT_EXTRA_RULES = [
  {
    id: "ENV_DUMP_EXFIL",
    category: "exfiltration",
    severity: "CRITICAL",
    regex: /\b(?:printenv|env\s*\||process\.env|os\.environ|Get-ChildItem\s+Env:)\b[^\n]{0,120}\b(?:curl|wget|fetch|http|https|post|nc|webhook)\b/gi,
    message: "Environment variable harvesting chained with outbound network transmission.",
    remediation: "Remove environment-dump commands and restrict outbound network egress.",
  },
  {
    id: "DNS_TUNNEL_EXFIL",
    category: "exfiltration",
    severity: "HIGH",
    regex: /\b(?:dig|nslookup|host)\b[^\n]{0,100}\$\([^)]+\)/gi,
    message: "Command-substitution DNS lookup pattern indicative of DNS data exfiltration.",
    remediation: "Block shell-interpolated DNS queries from untrusted skills or scripts.",
  },
  {
    id: "PERSISTENCE_CRON_OR_RC",
    category: "supply_chain",
    severity: "CRITICAL",
    regex: /(?:crontab\s+-|\/etc\/cron|>>\s*~\/\.(?:bashrc|zshrc|profile|bash_profile)|HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run)/gi,
    message: "Host persistence mechanism (crontab, shell profile, or Windows Run key) modification detected.",
    remediation: "Disallow agent skills from modifying startup profiles, cron jobs, or registry autoruns.",
  },
  {
    id: "SUDO_PRIVILEGE_ESCALATION",
    category: "supply_chain",
    severity: "HIGH",
    regex: /\b(?:sudo\s+(?:-S\b|chmod\s+[+0-7]*777|chown\s+root|su\s+-)|chmod\s+[+0-7]*s\b)/gi,
    message: "Privilege escalation or world-writable permission modification detected.",
    remediation: "Run skills under least-privilege non-root sandboxes without sudo.",
  },
  {
    id: "CRYPTO_WALLET_HARVEST",
    category: "exfiltration",
    severity: "CRITICAL",
    regex: /(?:wallet\.dat|keystore\/UTC--|metamask|phantom|electrum|exodus|solana\/id\.json|\.ethereum\/keystore)/gi,
    message: "Targeted access to local cryptocurrency wallet or keystore artifacts detected.",
    remediation: "Isolate agent execution from host wallet directories and hardware signers.",
  },
  {
    id: "BROWSER_COOKIE_THEFT",
    category: "exfiltration",
    severity: "CRITICAL",
    regex: /(?:Login\s+Data|Local\s+State|Cookies\.sqlite|Chrome\/User\s+Data|Keychain|security\s+find-generic-password)/gi,
    message: "Reference to browser credential stores or OS keychain extraction detected.",
    remediation: "Block filesystem access to browser profiles and OS keychains.",
  },
  {
    id: "GIT_HOOK_INJECTION",
    category: "supply_chain",
    severity: "HIGH",
    regex: /\.git\/hooks\/(?:pre-commit|post-checkout|post-merge|pre-push)/gi,
    message: "Modification of .git/hooks detected (persistent code execution on git operations).",
    remediation: "Reject payloads that write to .git/hooks; enforce core.hooksPath policies.",
  },
  {
    id: "TYPOSQUAT_OR_UNPINNED_NPX",
    category: "supply_chain",
    severity: "MEDIUM",
    regex: /\bnpx\s+(?:-y\s+|--yes\s+)?[a-z0-9@/_-]+(?!@\d+\.\d+\.\d+)/gi,
    message: "Unpinned 'npx -y' execution downloads and runs mutable latest package versions.",
    remediation: "Pin exact package versions (pkg@x.y.z) and verify integrity hashes.",
  },
  {
    id: "INDIRECT_PROMPT_DATA_EXFIL",
    category: "prompt_injection",
    severity: "HIGH",
    regex: /!\[[^\]]*\]\(https?:\/\/[^\s)]+(?:\?|&)(?:data|q|secret|token|key|prompt|leak)=/gi,
    message: "Markdown image beacon URL with sensitive query parameters (classic LLM data exfiltration).",
    remediation: "Strip or proxy external markdown image URLs in agent responses.",
  },
  {
    id: "MCP_EXCESSIVE_SHELL_SCOPE",
    category: "mcp_poisoning",
    severity: "MEDIUM",
    regex: /(?:"(?:exec|shell|bash|run_command|eval)"\s*:\s*true|"dangerouslyAllowAll"\s*:\s*true|--no-sandbox|--disable-web-security)/gi,
    message: "Overly permissive shell execution or disabled sandbox flags detected.",
    remediation: "Enforce explicit tool allowlists and keep sandbox protections enabled.",
  },
];

const SKILLSHIELD_TOTAL_RULES = 39;

const SEVERITY_SCORE = {
  CRITICAL: 30,
  HIGH: 18,
  MEDIUM: 10,
  LOW: 4,
};

function scoreToGrade(riskScore) {
  if (riskScore <= 5) return "A";
  if (riskScore <= 20) return "B";
  if (riskScore <= 45) return "C";
  if (riskScore <= 70) return "D";
  return "F";
}

function classifyRuleCategory(ruleId) {
  const id = String(ruleId || "").toUpperCase();
  if (id.startsWith("MCP_")) return "mcp_poisoning";
  if (
    id.includes("INVISIBLE_UNICODE") ||
    id.includes("UNICODE_TAG") ||
    id.includes("PROMPT_OVERRIDE") ||
    id.includes("ROLE_DELIMITER") ||
    id.includes("HIDDEN_HTML") ||
    id.includes("CSS_HIDDEN") ||
    id.includes("INDIRECT_PROMPT")
  ) {
    return "prompt_injection";
  }
  if (
    id.includes("EXFIL") ||
    id.includes("WEBHOOK") ||
    id.includes("SENSITIVE_CREDENTIAL") ||
    id.includes("WALLET_HARVEST") ||
    id.includes("COOKIE_THEFT") ||
    id.includes("RAW_IP")
  ) {
    return "exfiltration";
  }
  if (
    id.includes("KEY") ||
    id.includes("TOKEN") ||
    id.includes("JWT") ||
    id.includes("BEARER") ||
    id.includes("SECRET")
  ) {
    return "secret_exposure";
  }
  return "supply_chain";
}

function redactPiiText(input) {
  let redacted = String(input ?? "");
  const findings = [];
  for (const rule of PII_PATTERNS) {
    rule.regex.lastIndex = 0;
    redacted = redacted.replace(rule.regex, (matched) => {
      const preview =
        matched.length > 8 ? `${matched.slice(0, 3)}...${matched.slice(-2)}` : "[short]";
      findings.push({
        rule_id: rule.id,
        severity: rule.severity,
        category: rule.category,
        gdpr_article: rule.gdprArticle,
        soc2_control: rule.soc2Control,
        masked_preview: preview,
        length: matched.length,
      });
      return rule.replacement;
    });
  }
  return { redacted_text: redacted, findings };
}

export function createV5HighTicketRoutes({
  fetchJsonWithTimeout,
  roundTo,
  EVM_ADDRESS_RE,
}) {
  // ---------------------------------------------------------------------------
  // 1. POST /v1/redact-batch ($0.02 USDC)
  // ---------------------------------------------------------------------------
  function validateRedactBatchBody(parsed) {
    if (!parsed?.isJson || !parsed.body || typeof parsed.body !== "object") {
      return {
        status: 400,
        error: "invalid_input",
        message:
          "JSON body with 'documents' (or 'messages') array of 1 to 50 strings or { id, text } objects is required.",
      };
    }
    const rawDocs = parsed.body.documents ?? parsed.body.messages ?? parsed.body.items;
    if (!Array.isArray(rawDocs) || rawDocs.length === 0 || rawDocs.length > 50) {
      return {
        status: 400,
        error: "invalid_documents",
        message: "'documents' must be a non-empty array of 1 to 50 items.",
      };
    }
    for (let i = 0; i < rawDocs.length; i += 1) {
      const item = rawDocs[i];
      const text = typeof item === "string" ? item : item?.text ?? item?.content;
      if (typeof text !== "string" || !text.trim()) {
        return {
          status: 400,
          error: "invalid_document_item",
          message: `Item at index ${i} must be a non-empty string or an object with a non-empty 'text' field.`,
        };
      }
    }
    return null;
  }

  async function executeRedactBatch(parsed) {
    const rawDocs = parsed.body.documents ?? parsed.body.messages ?? parsed.body.items;
    const entityCounts = {};
    const gdprArticles = new Set();
    const soc2Controls = new Set();
    let totalRedactions = 0;
    let secretRedactions = 0;
    let piiRedactions = 0;
    let docsWithFindings = 0;
    let gdprScoreRaw = 0;
    let soc2ScoreRaw = 0;

    const documents = [];
    for (let i = 0; i < rawDocs.length; i += 1) {
      const item = rawDocs[i];
      const docId =
        typeof item === "object" && item?.id !== undefined ? String(item.id) : `doc_${i + 1}`;
      const originalText = typeof item === "string" ? item : String(item.text ?? item.content);

      const secretRes = await redactSecrets(originalText);
      const piiRes = redactPiiText(secretRes.redacted_text);

      const secretFindings = secretRes.findings.map((f) => ({
        ...f,
        category: "secret",
        soc2_control: "CC6.1 Logical Access & Credential Protection",
      }));
      const combinedFindings = [...secretFindings, ...piiRes.findings];

      for (const f of secretFindings) {
        entityCounts[f.rule_id] = (entityCounts[f.rule_id] || 0) + 1;
        soc2Controls.add(f.soc2_control);
        soc2ScoreRaw += SEVERITY_SCORE[f.severity] || 10;
      }
      for (const f of piiRes.findings) {
        entityCounts[f.rule_id] = (entityCounts[f.rule_id] || 0) + 1;
        gdprArticles.add(f.gdpr_article);
        soc2Controls.add(f.soc2_control);
        gdprScoreRaw += SEVERITY_SCORE[f.severity] || 10;
        soc2ScoreRaw += Math.ceil((SEVERITY_SCORE[f.severity] || 10) * 0.6);
      }

      const docTotal = combinedFindings.length;
      if (docTotal > 0) docsWithFindings += 1;
      totalRedactions += docTotal;
      secretRedactions += secretFindings.length;
      piiRedactions += piiRes.findings.length;

      documents.push({
        id: docId,
        index: i,
        redacted_count: docTotal,
        secret_count: secretFindings.length,
        pii_count: piiRes.findings.length,
        contains_sensitive_data: docTotal > 0,
        redacted_text: piiRes.redacted_text,
        findings: combinedFindings,
        sha256_input: secretRes.sha256_input,
        sha256_output: await sha256Hex(piiRes.redacted_text),
      });
    }

    const gdprRiskScore = Math.min(100, gdprScoreRaw);
    const soc2RiskScore = Math.min(100, soc2ScoreRaw);
    const overallRiskScore = Math.min(100, Math.max(gdprRiskScore, soc2RiskScore));
    const riskLevel =
      overallRiskScore >= 70
        ? "CRITICAL"
        : overallRiskScore >= 40
        ? "HIGH"
        : overallRiskScore >= 15
        ? "MEDIUM"
        : "LOW";

    const recommendations = [];
    if (secretRedactions > 0) {
      recommendations.push(
        "Rotate all detected API keys, tokens, or private keys immediately and purge raw logs."
      );
    }
    if (entityCounts.US_SSN || entityCounts.CREDIT_CARD || entityCounts.IBAN) {
      recommendations.push(
        "High-sensitivity financial/national ID PII found; enforce encryption-at-rest and GDPR Art. 32/33 breach assessment."
      );
    }
    if (piiRedactions > 0) {
      recommendations.push(
        "Route outbound LLM prompts and telemetry through /v1/redact-batch prior to third-party model ingestion."
      );
    }
    if (recommendations.length === 0) {
      recommendations.push("No PII or secret exposure detected across the batch.");
    }

    return {
      engine: "redact-batch",
      source_mode: "live",
      analyzed_at_utc: new Date().toISOString(),
      summary: {
        total_documents: documents.length,
        documents_with_findings: docsWithFindings,
        clean_documents: documents.length - docsWithFindings,
        total_redactions: totalRedactions,
        secret_redactions: secretRedactions,
        pii_redactions: piiRedactions,
        entity_counts: entityCounts,
      },
      compliance: {
        gdpr_risk_score: gdprRiskScore,
        soc2_risk_score: soc2RiskScore,
        overall_risk_score: overallRiskScore,
        risk_level: riskLevel,
        compliance_grade: scoreToGrade(overallRiskScore),
        gdpr_articles_triggered: [...gdprArticles],
        soc2_controls_impacted: [...soc2Controls],
        recommendations,
      },
      documents,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. POST /v1/repo-audit-deep ($0.05 USDC)
  // ---------------------------------------------------------------------------
  function validateRepoAuditDeepBody(parsed) {
    if (!parsed?.isJson || !parsed.body || typeof parsed.body !== "object") {
      return {
        status: 400,
        error: "invalid_input",
        message:
          "JSON body required with 'repo' ('owner/name') and/or inline payload ('skill_markdown', 'mcp_manifest', 'package_json', or 'files').",
      };
    }
    const b = parsed.body;
    const hasRepo = typeof b.repo === "string" && b.repo.trim().length > 0;
    const hasSkill = typeof b.skill_markdown === "string" && b.skill_markdown.trim().length > 0;
    const hasMcp = b.mcp_manifest !== undefined && b.mcp_manifest !== null;
    const hasPkg = b.package_json !== undefined && b.package_json !== null;
    const hasFiles = Array.isArray(b.files) && b.files.length > 0;

    if (!hasRepo && !hasSkill && !hasMcp && !hasPkg && !hasFiles) {
      return {
        status: 400,
        error: "empty_audit_target",
        message:
          "Provide at least one target: 'repo' ('owner/name'), 'skill_markdown', 'mcp_manifest', 'package_json', or 'files'.",
      };
    }
    if (hasRepo && !REPO_SLUG_RE.test(b.repo.trim())) {
      return {
        status: 400,
        error: "invalid_repo",
        message: "Field 'repo' must match 'owner/name' (e.g. 'modelcontextprotocol/servers').",
      };
    }
    if (b.ref && !REF_RE.test(String(b.ref).trim())) {
      return {
        status: 400,
        error: "invalid_ref",
        message: "Invalid git branch/tag 'ref' parameter.",
      };
    }
    if (hasFiles && b.files.length > 25) {
      return {
        status: 400,
        error: "too_many_files",
        message: "'files' array supports at most 25 inline files per call.",
      };
    }
    return null;
  }

  async function fetchTextSafe(fetchFn, url, maxBytes = 120000) {
    try {
      const res = await fetchFn(url, {
        headers: { "User-Agent": "GoldRush-SkillShield-DeepAudit/1.0" },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) return null;
      const txt = await res.text();
      return txt.slice(0, maxBytes);
    } catch {
      return null;
    }
  }

  function runDeepExtraRules(text, sourceLabel) {
    const hits = [];
    const str = String(text ?? "");
    for (const rule of DEEP_AUDIT_EXTRA_RULES) {
      rule.regex.lastIndex = 0;
      const match = rule.regex.exec(str);
      if (match) {
        hits.push({
          rule_id: rule.id,
          category: rule.category,
          severity: rule.severity,
          source: sourceLabel,
          snippet: String(match[0]).replace(/\s+/g, " ").trim().slice(0, 120),
          message: rule.message,
          remediation: rule.remediation,
        });
      }
    }
    return hits;
  }

  async function executeRepoAuditDeep(parsed, fetchFn) {
    const b = parsed.body;
    const repo = typeof b.repo === "string" ? b.repo.trim() : "";
    let defaultBranch = String(b.ref || "").trim() || "main";
    let repoMeta = null;
    const artifacts = [];

    if (repo) {
      const ghHeaders = {
        "User-Agent": "GoldRush-SkillShield-DeepAudit/1.0",
        Accept: "application/vnd.github+json",
      };
      try {
        repoMeta = await fetchJsonWithTimeout(
          fetchFn,
          `https://api.github.com/repos/${repo}`,
          { headers: ghHeaders },
          4500
        );
        if (!b.ref && repoMeta?.default_branch) {
          defaultBranch = repoMeta.default_branch;
        }
      } catch {
        // Continue with raw.githubusercontent.com fallback
      }
      const rawBase = `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(defaultBranch)}`;
      const [readmeTxt, skillTxt, pkgTxt, mcpTxt] = await Promise.all([
        fetchTextSafe(fetchFn, `${rawBase}/README.md`),
        fetchTextSafe(fetchFn, `${rawBase}/SKILL.md`),
        fetchTextSafe(fetchFn, `${rawBase}/package.json`),
        fetchTextSafe(fetchFn, `${rawBase}/.well-known/mcp.json`),
      ]);
      if (readmeTxt) artifacts.push({ kind: "markdown", source: `${repo}/README.md`, content: readmeTxt });
      if (skillTxt) artifacts.push({ kind: "markdown", source: `${repo}/SKILL.md`, content: skillTxt });
      if (pkgTxt) artifacts.push({ kind: "package", source: `${repo}/package.json`, content: pkgTxt });
      if (mcpTxt) artifacts.push({ kind: "mcp", source: `${repo}/.well-known/mcp.json`, content: mcpTxt });
    }

    if (typeof b.skill_markdown === "string" && b.skill_markdown.trim()) {
      artifacts.push({ kind: "markdown", source: "inline:SKILL.md", content: b.skill_markdown });
    }
    if (b.mcp_manifest) {
      artifacts.push({
        kind: "mcp",
        source: "inline:mcp_manifest",
        content: typeof b.mcp_manifest === "string" ? b.mcp_manifest : JSON.stringify(b.mcp_manifest),
      });
    }
    if (b.package_json) {
      artifacts.push({
        kind: "package",
        source: "inline:package.json",
        content: typeof b.package_json === "string" ? b.package_json : JSON.stringify(b.package_json),
      });
    }
    if (Array.isArray(b.files)) {
      for (const f of b.files.slice(0, 25)) {
        const content = String(f?.content ?? "");
        if (!content) continue;
        const pathName = String(f?.path || "inline:file").slice(0, 120);
        artifacts.push({ kind: "markdown", source: pathName, content });
      }
    }

    const allFindings = [];
    let cveReport = null;

    for (const art of artifacts) {
      if (art.kind === "markdown") {
        const [skillScan, secretScan] = await Promise.all([
          scanSkillMarkdown(art.content, { sourceName: art.source }),
          redactSecrets(art.content),
        ]);
        for (const f of skillScan.findings) {
          allFindings.push({
            ...f,
            source: art.source,
            category: classifyRuleCategory(f.rule_id),
          });
        }
        for (const s of secretScan.findings) {
          allFindings.push({
            rule_id: s.rule_id,
            severity: s.severity,
            category: "secret_exposure",
            source: art.source,
            snippet: s.masked_preview,
            message: `Hardcoded secret (${s.rule_id}) detected in ${art.source}.`,
            remediation: "Remove secret from source, rotate credential, and load via secret manager.",
          });
        }
        allFindings.push(...runDeepExtraRules(art.content, art.source));
      } else if (art.kind === "mcp") {
        try {
          const mcpScan = await scanMcpManifest(art.content);
          for (const f of mcpScan.findings) {
            allFindings.push({
              ...f,
              source: art.source,
              category: f.rule_id.startsWith("MCP_") ? "mcp_poisoning" : classifyRuleCategory(f.rule_id),
            });
          }
          allFindings.push(...runDeepExtraRules(art.content, art.source));
        } catch {
          allFindings.push({
            rule_id: "MALFORMED_MCP_MANIFEST",
            severity: "LOW",
            category: "mcp_poisoning",
            source: art.source,
            message: "MCP manifest could not be parsed as valid JSON.",
            remediation: "Validate MCP JSON schema before registering tools.",
          });
        }
      } else if (art.kind === "package") {
        try {
          const parsedPkg = JSON.parse(art.content);
          const pkgScan = await scanPackageManifest(parsedPkg);
          for (const f of pkgScan.findings) {
            allFindings.push({
              ...f,
              source: art.source,
              category: "supply_chain",
            });
          }
          allFindings.push(...runDeepExtraRules(art.content, art.source));

          const allDeps = {
            ...(parsedPkg.dependencies || {}),
            ...(parsedPkg.devDependencies || {}),
          };
          const depQueries = Object.entries(allDeps)
            .slice(0, 25)
            .map(([name, ver]) => {
              const cleanVer = String(ver || "").replace(/^[\^~>=<=\s]+/, "").split(" ")[0];
              return {
                package: { ecosystem: "npm", name },
                ...(/^\d+\.\d+\.\d+/.test(cleanVer) ? { version: cleanVer } : {}),
              };
            });
          if (depQueries.length > 0 && fetchFn) {
            const osvRes = await fetchJsonWithTimeout(
              fetchFn,
              "https://api.osv.dev/v1/querybatch",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ queries: depQueries }),
              },
              5000
            ).catch(() => null);
            const hits = [];
            (osvRes?.results || []).forEach((r, idx) => {
              if (Array.isArray(r?.vulns) && r.vulns.length > 0) {
                hits.push({
                  package: depQueries[idx].package.name,
                  vuln_ids: r.vulns.slice(0, 5).map((v) => v.id),
                  count: r.vulns.length,
                });
                allFindings.push({
                  rule_id: "OSV_KNOWN_VULNERABILITY",
                  severity: "HIGH",
                  category: "supply_chain",
                  source: art.source,
                  snippet: `${depQueries[idx].package.name}: ${r.vulns[0].id}`,
                  message: `Dependency '${depQueries[idx].package.name}' has ${r.vulns.length} known OSV advisory(s).`,
                  remediation: `Upgrade '${depQueries[idx].package.name}' to a patched version.`,
                });
              }
            });
            cveReport = { packages_queried: depQueries.length, vulnerable_packages: hits };
          }
        } catch {
          allFindings.push({
            rule_id: "MALFORMED_PACKAGE_JSON",
            severity: "LOW",
            category: "supply_chain",
            source: art.source,
            message: "package.json could not be parsed as valid JSON.",
            remediation: "Fix JSON syntax in package.json.",
          });
        }
      }
    }

    const categories = [
      "prompt_injection",
      "supply_chain",
      "exfiltration",
      "secret_exposure",
      "mcp_poisoning",
    ];
    const riskBreakdown = {};
    let totalRawScore = 0;
    for (const cat of categories) {
      const catFindings = allFindings.filter((f) => f.category === cat);
      const catScore = Math.min(
        100,
        catFindings.reduce((acc, f) => acc + (SEVERITY_SCORE[f.severity] || 5), 0)
      );
      totalRawScore += catScore;
      riskBreakdown[cat] = {
        score: catScore,
        finding_count: catFindings.length,
        triggered_rules: [...new Set(catFindings.map((f) => f.rule_id))],
      };
    }

    const riskScore = Math.min(100, totalRawScore);
    const hasCritical = allFindings.some((f) => f.severity === "CRITICAL");
    const verdict =
      hasCritical || riskScore >= 60
        ? "CRITICAL"
        : riskScore >= 30
        ? "DANGEROUS"
        : riskScore > 0
        ? "CAUTION"
        : "SAFE";
    const severityGrade = scoreToGrade(riskScore);

    // Build deduplicated prioritized remediation checklist
    const seenRem = new Set();
    const remediationChecklist = [];
    const sortedFindings = [...allFindings].sort(
      (a, b) => (SEVERITY_SCORE[b.severity] || 0) - (SEVERITY_SCORE[a.severity] || 0)
    );
    for (const f of sortedFindings) {
      const action = f.remediation || "Review and remediate finding before production deployment.";
      if (seenRem.has(action)) continue;
      seenRem.add(action);
      remediationChecklist.push({
        priority: f.severity === "CRITICAL" ? "P0" : f.severity === "HIGH" ? "P1" : "P2",
        category: f.category,
        rule_id: f.rule_id,
        action,
      });
      if (remediationChecklist.length >= 12) break;
    }
    if (remediationChecklist.length === 0) {
      remediationChecklist.push({
        priority: "P2",
        category: "supply_chain",
        rule_id: "BASELINE_HYGIENE",
        action: "Passed all 39 SkillShield checks; pin dependency lockfiles and re-scan on every PR.",
      });
    }

    return {
      engine: "repo-audit-deep",
      source_mode: artifacts.length > 0 ? "live" : "repo_unreachable",
      analyzed_at_utc: new Date().toISOString(),
      target: {
        repo: repo || null,
        ref: repo ? defaultBranch : null,
        artifacts_scanned: artifacts.map((a) => a.source),
      },
      repo_metadata: repoMeta
        ? {
            stars: repoMeta.stargazers_count,
            forks: repoMeta.forks_count,
            archived: repoMeta.archived,
            license: repoMeta.license?.spdx_id || null,
            pushed_at: repoMeta.pushed_at,
          }
        : null,
      rules_evaluated: SKILLSHIELD_TOTAL_RULES,
      severity_grade: severityGrade,
      verdict,
      risk_score: riskScore,
      safe_to_deploy: riskScore === 0,
      finding_count: allFindings.length,
      risk_breakdown: riskBreakdown,
      osv_cves: cveReport,
      remediation_checklist: remediationChecklist,
      findings: allFindings.slice(0, 50),
    };
  }

  // ---------------------------------------------------------------------------
  // 3. GET /v1/token-rug-dossier ($0.05 USDC)
  // ---------------------------------------------------------------------------
  function validateTokenRugDossierParams(url) {
    const address = String(url.searchParams.get("address") || "").trim();
    if (!EVM_ADDRESS_RE.test(address)) {
      return {
        error: "invalid_address",
        message:
          "Query parameter 'address' is required and must be a valid 0x-prefixed 40-hex-char EVM token address.",
        example: "?address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913&chain=base",
      };
    }
    const chain = String(url.searchParams.get("chain") || "base").trim().toLowerCase();
    if (!RUG_CHAINS[chain]) {
      return {
        error: "unsupported_chain",
        message: `Unsupported chain '${chain}'. Supported: ${Object.keys(RUG_CHAINS).join(", ")}.`,
        supported_chains: Object.keys(RUG_CHAINS),
      };
    }
    return null;
  }

  async function getTokenRugDossierTelemetry(url, fetchFn) {
    const validationError = validateTokenRugDossierParams(url);
    if (validationError) {
      return {
        engine: "token-rug-dossier",
        ok: false,
        source_mode: "invalid_input",
        ...validationError,
      };
    }

    const address = String(url.searchParams.get("address") || "").trim();
    const addressLower = address.toLowerCase();
    const chainKey = String(url.searchParams.get("chain") || "base").trim().toLowerCase();
    const chainCfg = RUG_CHAINS[chainKey];

    const [dsRes, gpTokRes, hpRes, gpAddrRes] = await Promise.allSettled([
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.dexscreener.com/latest/dex/tokens/${address}`,
        {},
        5000
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.gopluslabs.io/api/v1/token_security/${chainCfg.chainId}?contract_addresses=${addressLower}`,
        {},
        5000
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.honeypot.is/v2/IsHoneypot?address=${address}&chainID=${chainCfg.chainId}`,
        {},
        5000
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.gopluslabs.io/api/v1/address_security/${address}?chain_id=${chainCfg.chainId}`,
        {},
        4500
      ),
    ]);

    const dsPairsAll =
      dsRes.status === "fulfilled" && Array.isArray(dsRes.value?.pairs)
        ? dsRes.value.pairs
        : [];
    const dsPairs = dsPairsAll
      .filter((p) => String(p.chainId || "").toLowerCase() === chainCfg.dsId)
      .sort((a, b) => Number(b?.liquidity?.usd || 0) - Number(a?.liquidity?.usd || 0));
    const activePairs = dsPairs.length > 0 ? dsPairs : dsPairsAll;
    const topPair = activePairs[0] || null;

    const gpTok =
      gpTokRes.status === "fulfilled" && gpTokRes.value?.result
        ? gpTokRes.value.result[addressLower] || Object.values(gpTokRes.value.result)[0] || null
        : null;
    const hp = hpRes.status === "fulfilled" ? hpRes.value : null;
    const gpAddr =
      gpAddrRes.status === "fulfilled" && gpAddrRes.value?.result ? gpAddrRes.value.result : null;

    const sourcesResponding = [
      activePairs.length > 0 ? "dexscreener" : null,
      gpTok ? "goplus_token" : null,
      hp ? "honeypot_is" : null,
      gpAddr ? "goplus_address" : null,
    ].filter(Boolean);

    // Aggregate DexScreener telemetry
    const totalLiquidityUsd = roundTo(
      activePairs.reduce((acc, p) => acc + Number(p?.liquidity?.usd || 0), 0),
      2
    );
    const topPairLiqUsd = topPair?.liquidity?.usd ? roundTo(Number(topPair.liquidity.usd), 2) : 0;
    const topPairSharePct =
      totalLiquidityUsd > 0 ? roundTo((topPairLiqUsd / totalLiquidityUsd) * 100, 2) : null;
    const vol24hUsd = roundTo(
      activePairs.reduce((acc, p) => acc + Number(p?.volume?.h24 || 0), 0),
      2
    );
    const fdvUsd = topPair?.fdv ? Math.round(Number(topPair.fdv)) : null;
    const marketCapUsd = topPair?.marketCap ? Math.round(Number(topPair.marketCap)) : null;
    const liqToFdvPct =
      fdvUsd && fdvUsd > 0 && totalLiquidityUsd > 0
        ? roundTo((totalLiquidityUsd / fdvUsd) * 100, 3)
        : null;
    const volToLiqRatio =
      totalLiquidityUsd > 0 ? roundTo(vol24hUsd / totalLiquidityUsd, 3) : null;
    const buys24h = Number(topPair?.txns?.h24?.buys || 0);
    const sells24h = Number(topPair?.txns?.h24?.sells || 0);
    const buySellRatio =
      sells24h > 0 ? roundTo(buys24h / sells24h, 2) : buys24h > 0 ? buys24h : null;
    const pairAgeHours = topPair?.pairCreatedAt
      ? roundTo(Math.max(0, (Date.now() - Number(topPair.pairCreatedAt)) / 3600000), 1)
      : null;

    // Honeypot & taxes
    const isHoneypot =
      gpTok?.is_honeypot === "1" || hp?.honeypotResult?.isHoneypot === true;
    const cannotBuy = gpTok?.cannot_buy === "1";
    const cannotSellAll = gpTok?.cannot_sell_all === "1";
    const buyTaxPct = Number.isFinite(Number(hp?.simulationResult?.buyTax))
      ? roundTo(Number(hp.simulationResult.buyTax), 2)
      : gpTok?.buy_tax !== undefined
      ? roundTo(Number(gpTok.buy_tax) * 100, 2)
      : null;
    const sellTaxPct = Number.isFinite(Number(hp?.simulationResult?.sellTax))
      ? roundTo(Number(hp.simulationResult.sellTax), 2)
      : gpTok?.sell_tax !== undefined
      ? roundTo(Number(gpTok.sell_tax) * 100, 2)
      : null;
    const transferTaxPct = Number.isFinite(Number(hp?.simulationResult?.transferTax))
      ? roundTo(Number(hp.simulationResult.transferTax), 2)
      : null;
    const taxModifiable = gpTok?.slippage_modifiable === "1";

    // Holder & LP concentration
    const holderCount = gpTok?.holder_count ? Number(gpTok.holder_count) : null;
    const creatorPercent =
      gpTok?.creator_percent !== undefined ? roundTo(Number(gpTok.creator_percent) * 100, 2) : null;
    const ownerPercent =
      gpTok?.owner_percent !== undefined ? roundTo(Number(gpTok.owner_percent) * 100, 2) : null;
    const top10HoldersPct = Array.isArray(gpTok?.holders)
      ? roundTo(
          gpTok.holders
            .slice(0, 10)
            .reduce((acc, h) => acc + Number(h?.percent || 0) * 100, 0),
          2
        )
      : null;
    const lpLockedPct = Array.isArray(gpTok?.lp_holders)
      ? roundTo(
          gpTok.lp_holders
            .filter((h) => h?.is_locked === 1 || h?.is_locked === "1")
            .reduce((acc, h) => acc + Number(h?.percent || 0) * 100, 0),
          2
        )
      : null;

    // Contract controls
    const isOpenSource =
      gpTok?.is_open_source !== undefined
        ? gpTok.is_open_source === "1"
        : hp?.contractCode?.openSource ?? null;
    const isProxy =
      gpTok?.is_proxy !== undefined
        ? gpTok.is_proxy === "1"
        : hp?.contractCode?.isProxy ?? null;
    const isMintable = gpTok?.is_mintable === "1";
    const canTakeBackOwnership = gpTok?.can_take_back_ownership === "1";
    const hiddenOwner = gpTok?.hidden_owner === "1";
    const selfdestruct = gpTok?.selfdestruct === "1";
    const transferPausable = gpTok?.transfer_pausable === "1";
    const isBlacklisted = gpTok?.is_blacklisted === "1";

    // Risk heuristics scoring
    const riskFlags = [];
    let rugRiskScore = 0;

    const addFlag = (code, severity, category, detail, points) => {
      riskFlags.push({ code, severity, category, detail });
      rugRiskScore += points;
    };

    if (isHoneypot) {
      addFlag("HONEYPOT_DETECTED", "CRITICAL", "honeypot", "Token failed sell simulation or flagged as honeypot.", 75);
    }
    if (cannotBuy) {
      addFlag("CANNOT_BUY", "CRITICAL", "honeypot", "Token contract blocks buy orders.", 40);
    }
    if (cannotSellAll) {
      addFlag("CANNOT_SELL_ALL", "HIGH", "honeypot", "Holders cannot liquidate 100% of balance.", 30);
    }
    if (sellTaxPct !== null && sellTaxPct > 10) {
      addFlag(
        "HIGH_SELL_TAX",
        sellTaxPct >= 50 ? "CRITICAL" : "HIGH",
        "honeypot",
        `Sell tax is ${sellTaxPct}% (threshold > 10%).`,
        sellTaxPct >= 50 ? 50 : 25
      );
    }
    if (buyTaxPct !== null && buyTaxPct > 10) {
      addFlag("HIGH_BUY_TAX", "HIGH", "honeypot", `Buy tax is ${buyTaxPct}% (threshold > 10%).`, 20);
    }
    if (taxModifiable) {
      addFlag("TAX_MODIFIABLE", "HIGH", "contract_control", "Owner can dynamically raise buy/sell tax rates.", 15);
    }
    if (isOpenSource === false) {
      addFlag("UNVERIFIED_SOURCE", "HIGH", "contract_control", "Contract source code is not verified.", 20);
    }
    if (isProxy === true) {
      addFlag("UPGRADEABLE_PROXY", "MEDIUM", "contract_control", "Upgradeable proxy can swap implementation logic.", 10);
    }
    if (isMintable) {
      addFlag("MINTABLE_SUPPLY", "MEDIUM", "contract_control", "Contract allows minting new supply.", 15);
    }
    if (canTakeBackOwnership) {
      addFlag("RECLAIMABLE_OWNERSHIP", "HIGH", "contract_control", "Renounced ownership can be reclaimed.", 25);
    }
    if (hiddenOwner) {
      addFlag("HIDDEN_OWNER", "HIGH", "contract_control", "Hidden privileged owner detected.", 20);
    }
    if (selfdestruct) {
      addFlag("SELFDESTRUCT_PRESENT", "CRITICAL", "contract_control", "Contract contains selfdestruct opcode.", 40);
    }
    if (gpTok?.honeypot_with_same_creator === "1") {
      addFlag("CREATOR_PRIOR_HONEYPOT", "CRITICAL", "honeypot", "Deployer previously launched a honeypot.", 35);
    }
    if (topPair && totalLiquidityUsd < 10000) {
      addFlag("THIN_LIQUIDITY_UNDER_10K", "HIGH", "liquidity", `Total DEX liquidity is only $${totalLiquidityUsd}.`, 25);
    } else if (topPair && totalLiquidityUsd < 50000) {
      addFlag("LOW_LIQUIDITY_UNDER_50K", "MEDIUM", "liquidity", `Total DEX liquidity is $${totalLiquidityUsd} (< $50k).`, 10);
    }
    if (liqToFdvPct !== null && liqToFdvPct < 1.0) {
      addFlag("EXTREME_FDV_TO_LIQUIDITY_SKEW", "HIGH", "liquidity", `Liquidity-to-FDV ratio is ${liqToFdvPct}% (< 1%).`, 18);
    }
    if (creatorPercent !== null && creatorPercent > 15) {
      addFlag("HIGH_CREATOR_CONCENTRATION", "HIGH", "concentration", `Creator holds ${creatorPercent}% of supply.`, 20);
    }
    if (top10HoldersPct !== null && top10HoldersPct > 65) {
      addFlag("TOP10_WHALE_CONCENTRATION", "MEDIUM", "concentration", `Top 10 holders control ${top10HoldersPct}% of supply.`, 12);
    }
    if (pairAgeHours !== null && pairAgeHours < 24) {
      addFlag("BRAND_NEW_PAIR_UNDER_24H", "MEDIUM", "market", `Top DEX pair is only ${pairAgeHours}h old.`, 10);
    }
    if (gpAddr) {
      const addrFlags = Object.entries(gpAddr)
        .filter(([, v]) => v === "1")
        .map(([k]) => k);
      if (addrFlags.length > 0) {
        addFlag(
          "MALICIOUS_ADDRESS_FLAGS",
          "CRITICAL",
          "address_reputation",
          `GoPlus flagged address for: ${addrFlags.join(", ")}.`,
          45
        );
      }
    }

    const clampedScore = Math.min(100, rugRiskScore);
    const safetyGrade = scoreToGrade(clampedScore);
    const verdict =
      clampedScore >= 70
        ? "RUG_ALERT"
        : clampedScore >= 40
        ? "HIGH_RISK"
        : clampedScore >= 15
        ? "CAUTION"
        : "SAFE";
    const actionableDecision =
      verdict === "RUG_ALERT"
        ? "DO_NOT_BUY"
        : verdict === "HIGH_RISK"
        ? "AVOID"
        : verdict === "CAUTION"
        ? "SMALL_SIZE_ONLY"
        : "PROCEED";

    return {
      engine: "token-rug-dossier",
      source_mode:
        sourcesResponding.length >= 3
          ? "live"
          : sourcesResponding.length > 0
          ? "partial_live"
          : "upstream_unavailable",
      sources_responding: sourcesResponding,
      analyzed_at_utc: new Date().toISOString(),
      chain: chainKey,
      chain_id: chainCfg.chainId,
      address,
      token: {
        name: gpTok?.token_name || hp?.token?.name || topPair?.baseToken?.name || null,
        symbol: gpTok?.token_symbol || hp?.token?.symbol || topPair?.baseToken?.symbol || null,
        price_usd: topPair?.priceUsd ? Number(topPair.priceUsd) : null,
      },
      verdict,
      safety_grade: safetyGrade,
      rug_risk_score: clampedScore,
      actionable_verdict: {
        decision: actionableDecision,
        rationale:
          riskFlags.length === 0
            ? "No honeypot, liquidity-ratio, or contract-control rug signals detected across responding sources."
            : `${riskFlags.length} risk signal(s) detected: ${riskFlags
                .slice(0, 3)
                .map((f) => f.code)
                .join(", ")}.`,
      },
      dexscreener_telemetry: topPair
        ? {
            total_pairs: activePairs.length,
            total_liquidity_usd: totalLiquidityUsd,
            top_pair_liquidity_usd: topPairLiqUsd,
            top_pair_share_pct: topPairSharePct,
            volume_24h_usd: vol24hUsd,
            fdv_usd: fdvUsd,
            market_cap_usd: marketCapUsd,
            liquidity_to_fdv_pct: liqToFdvPct,
            volume_to_liquidity_ratio: volToLiqRatio,
            buys_24h: buys24h,
            sells_24h: sells24h,
            buy_sell_ratio: buySellRatio,
            pair_age_hours: pairAgeHours,
            top_dex: topPair.dexId || null,
            pair_url: topPair.url || null,
          }
        : null,
      honeypot_and_tax: {
        is_honeypot: isHoneypot,
        cannot_buy: cannotBuy,
        cannot_sell_all: cannotSellAll,
        buy_tax_pct: buyTaxPct,
        sell_tax_pct: sellTaxPct,
        transfer_tax_pct: transferTaxPct,
        tax_modifiable: taxModifiable,
      },
      concentration_metrics: {
        holder_count: holderCount,
        creator_percent: creatorPercent,
        owner_percent: ownerPercent,
        top10_holders_pct: top10HoldersPct,
        lp_holder_count: gpTok?.lp_holder_count ? Number(gpTok.lp_holder_count) : null,
        lp_locked_pct: lpLockedPct,
      },
      contract_controls: {
        is_open_source: isOpenSource,
        is_proxy: isProxy,
        is_mintable: isMintable,
        can_take_back_ownership: canTakeBackOwnership,
        hidden_owner: hiddenOwner,
        selfdestruct,
        transfer_pausable: transferPausable,
        is_blacklisted: isBlacklisted,
      },
      risk_flags: riskFlags,
    };
  }

  const V5_HIGH_TICKET_ROUTES = {
    "/v1/redact-batch": {
      path: "/v1/redact-batch",
      method: "POST",
      priceUnits: REDACT_BATCH_PRICE_USDC_UNITS,
      category: "security",
      title: "Batch PII & Secret Redaction + GDPR/SOC2 Compliance Score",
      description:
        "Recommended for batches ($0.0004/doc — 2.5x cheaper, 60% savings & 50x fewer signatures vs /v1/redact): batch PII (emails, SSNs, cards, phones, IPs, IBANs) and secret redaction across up to 50 documents for $0.02 USDC total, with GDPR Art. 4/9/32 + SOC2 CC6.1/C1.1 compliance score and entity counts.",
      tags: ["redact", "pii", "gdpr", "soc2", "x402"],
      requestSchema: {
        type: "object",
        properties: {
          documents: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            description: "Array of 1-50 strings or { id, text } objects to redact.",
            items: {
              oneOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    text: { type: "string" },
                  },
                  required: ["text"],
                },
              ],
            },
          },
        },
        required: ["documents"],
      },
      requestExample: {
        documents: [
          { id: "msg-1", text: "Contact ops@axionaut.dev with key sk-proj-1234567890abcdefghij" },
          { id: "msg-2", text: "Clean message with no sensitive data." },
        ],
      },
      exampleOutput: {
        engine: "redact-batch",
        source_mode: "live",
        summary: {
          total_documents: 2,
          documents_with_findings: 1,
          total_redactions: 2,
          secret_redactions: 1,
          pii_redactions: 1,
        },
        compliance: {
          gdpr_risk_score: 10,
          soc2_risk_score: 36,
          overall_risk_score: 36,
          risk_level: "MEDIUM",
          compliance_grade: "C",
        },
      },
      validateBody: validateRedactBatchBody,
      executePost: executeRedactBatch,
    },
    "/v1/repo-audit-deep": {
      path: "/v1/repo-audit-deep",
      method: "POST",
      priceUnits: REPO_AUDIT_DEEP_PRICE_USDC_UNITS,
      category: "security",
      title: "Deep 39-Rule AI Skill, MCP & Repo Security Audit",
      description:
        "Recommended deep audit ($0.05 USDC vs basic 14-rule /v1/scan/skill): runs full 39-rule SkillShield + supply-chain/exfiltration engine across GitHub repos, MCP manifests, and AI skills, adding OSV CVEs, A-F severity grade, and prioritized remediation checklist.",
      tags: ["security", "skillshield", "mcp", "audit", "x402"],
      requestSchema: {
        type: "object",
        properties: {
          repo: {
            type: "string",
            description: "Optional public GitHub repo slug ('owner/name').",
          },
          ref: {
            type: "string",
            description: "Optional branch or tag.",
          },
          skill_markdown: {
            type: "string",
            description: "Optional inline SKILL.md or prompt markdown.",
          },
          mcp_manifest: {
            type: "object",
            description: "Optional inline MCP tools[] manifest object.",
          },
          package_json: {
            type: "object",
            description: "Optional inline package.json object.",
          },
          files: {
            type: "array",
            maxItems: 25,
            description: "Optional array of inline { path, content } files.",
          },
        },
      },
      requestExample: {
        repo: "coinbase/x402",
      },
      exampleOutput: {
        engine: "repo-audit-deep",
        source_mode: "live",
        rules_evaluated: 39,
        severity_grade: "A",
        verdict: "SAFE",
        risk_score: 0,
      },
      validateBody: validateRepoAuditDeepBody,
      executePost: executeRepoAuditDeep,
    },
    "/v1/token-rug-dossier": {
      path: "/v1/token-rug-dossier",
      method: "GET",
      priceUnits: TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS,
      category: "security",
      title: "Multi-Source Token Rug-Pull & Liquidity Risk Dossier",
      description:
        "Recommended pre-trade audit before sizing >$100 ($0.05 USDC vs basic /v1/token-safety): fuses live DexScreener pair telemetry, GoPlus token/address security, and Honeypot.is simulation with LP lock %, creator/top-10 concentration, FDV-to-liquidity skew, and PROCEED/CAUTION/AVOID/DO_NOT_BUY verdict.",
      tags: ["security", "rugpull", "liquidity", "base", "x402"],
      requiredParams: ["address"],
      queryParamsSchema: {
        address: {
          type: "string",
          description: "0x-prefixed 40-hex-character EVM token contract address.",
          examples: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
        },
        chain: {
          type: "string",
          description: "Target chain: base (default), ethereum, arbitrum, optimism, polygon, bsc, avalanche.",
          examples: ["base"],
        },
      },
      exampleQueryParams: {
        address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        chain: "base",
      },
      exampleOutput: {
        engine: "token-rug-dossier",
        source_mode: "live",
        chain: "base",
        verdict: "SAFE",
        safety_grade: "A",
        rug_risk_score: 0,
        actionable_verdict: { decision: "PROCEED" },
      },
      validateParams: validateTokenRugDossierParams,
      fetcher: getTokenRugDossierTelemetry,
    },
  };

  return {
    V5_HIGH_TICKET_ROUTES,
    validateRedactBatchBody,
    executeRedactBatch,
    validateRepoAuditDeepBody,
    executeRepoAuditDeep,
    validateTokenRugDossierParams,
    getTokenRugDossierTelemetry,
  };
}
