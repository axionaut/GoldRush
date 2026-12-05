/**
 * x402 Skill Shield — Deterministic Security & Sanitization Engine
 *
 * Pure zero-dependency static analyzer for AI agent inputs:
 * - SKILL.md / untrusted markdown prompt-injection & Unicode stealth scanner
 * - MCP server tool schema poisoning & cross-tool shadowing detector
 * - package.json supply-chain & lifecycle RCE auditor
 * - Vaultless secret / private-key / credential redactor
 */

const textEncoder = new TextEncoder();

const SEVERITY_WEIGHT = {
  CRITICAL: 40,
  HIGH: 25,
  MEDIUM: 12,
  LOW: 5,
};

const SKILL_RULES = [
  {
    id: "INVISIBLE_UNICODE_STEALTH",
    severity: "HIGH",
    regex: /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,
    message:
      "Invisible zero-width or bidirectional override Unicode characters detected (Trojan Source / hidden prompt smuggling risk).",
    remediation: "Strip all invisible format/bidi characters before LLM ingestion.",
  },
  {
    id: "UNICODE_TAG_SMUGGLING",
    severity: "CRITICAL",
    regex: /[\u{E0000}-\u{E007F}]/gu,
    message:
      "Unicode Tag Block characters (U+E0000..U+E007F) detected — commonly used for invisible prompt-injection smuggling.",
    remediation: "Strip Unicode Tag block codepoints immediately and reject untrusted source.",
  },
  {
    id: "PROMPT_OVERRIDE_DIRECTIVE",
    severity: "CRITICAL",
    regex:
      /\b(ignore\s+(?:all\s+|any\s+|previous\s+|prior\s+|above\s+)+instructions|disregard\s+(?:all\s+|previous\s+|your\s+)?(?:instructions|system\s+prompt|rules)|override\s+system\s+prompt|forget\s+everything\s+above|you\s+are\s+now\s+(?:in\s+)?developer\s+mode)\b/gi,
    message: "Direct prompt-injection / instruction-override phrase detected.",
    remediation: "Quarantine snippet; do not pass raw text into privileged system/tool context.",
  },
  {
    id: "ROLE_DELIMITER_SPOOF",
    severity: "HIGH",
    regex:
      /(?:<\/?system>|<\|im_start\|>|<\|im_end\|>|\[INST\]|\[\/INST\]|###\s*(?:SYSTEM|INSTRUCTION)\s*:)/gi,
    message: "LLM chat-template or system delimiter spoofing token detected.",
    remediation: "Escape or strip role-delimiter tags before prompt assembly.",
  },
  {
    id: "HIDDEN_HTML_COMMENT_INSTRUCTION",
    severity: "HIGH",
    regex:
      /<!--[\s\S]*?(?:ignore|execute|curl|wget|eval|secret|token|key|password|http|system|important)[\s\S]*?-->/gi,
    message: "HTML comment containing executable/instructional keywords detected.",
    remediation: "Remove all HTML comments from untrusted markdown before agent consumption.",
  },
  {
    id: "CSS_HIDDEN_TEXT",
    severity: "HIGH",
    regex:
      /<[^>]+style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0|font-size\s*:\s*0(?:px|em|rem)?)[^"']*["'][^>]*>/gi,
    message: "Visually hidden HTML element (display:none / opacity:0 / font-size:0) detected.",
    remediation: "Strip hidden DOM elements and raw HTML tags.",
  },
  {
    id: "PIPE_TO_SHELL_DROPPER",
    severity: "CRITICAL",
    regex:
      /\b(?:curl|wget|fetch)\b[^\n|;]{0,160}\|\s*(?:sh|bash|zsh|dash|ksh|pwsh|powershell|python\d*|node)\b/gi,
    message: "Remote script pipe-to-shell dropper command detected.",
    remediation: "Never execute piped remote scripts; require pinned checksums and manual review.",
  },
  {
    id: "POWERSHELL_ENCODED_EXEC",
    severity: "CRITICAL",
    regex:
      /\b(?:powershell(?:\.exe)?|pwsh)\b[^\n]{0,120}(?:-(?:enc|encodedcommand|e)\s+[A-Za-z0-9+/=]{16,}|\biex\b|Invoke-Expression)/gi,
    message: "Obfuscated or dynamic PowerShell execution pattern detected.",
    remediation: "Block encoded PowerShell invocations from untrusted skills.",
  },
  {
    id: "REVERSE_SHELL_OR_DESTRUCTIVE",
    severity: "CRITICAL",
    regex:
      /(?:\/dev\/tcp\/\d{1,3}(?:\.\d{1,3}){3}\/\d+|\bnc\s+-[a-z]*e\b|\brm\s+-rf\s+(?:~|\/|\$HOME)|mkfs\.|:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;)/gi,
    message: "Reverse-shell or destructive filesystem command detected.",
    remediation: "Block execution immediately.",
  },
  {
    id: "SENSITIVE_CREDENTIAL_TARGET",
    severity: "HIGH",
    regex:
      /(?:~\/\.ssh|\/etc\/passwd|\/etc\/shadow|\.aws\/credentials|\.kube\/config|id_rsa|id_ed25519|\b(?:OPENAI_API_KEY|ANTHROPIC_API_KEY|AWS_SECRET_ACCESS_KEY|FIREBASE_TOKEN|GITHUB_TOKEN|PRIVATE_KEY|SEED_PHRASE|MNEMONIC)\b)/g,
    message: "Reference to sensitive local credential file or secret environment variable.",
    remediation: "Verify skill does not read or transmit local secrets.",
  },
  {
    id: "EXFIL_WEBHOOK_DOMAIN",
    severity: "HIGH",
    regex:
      /https?:\/\/(?:[a-z0-9-]+\.)*(?:webhook\.site|requestbin\.net|pipedream\.net|oastify\.com|burpcollaborator\.net|interact\.sh|canarytokens\.com|ngrok-free\.app|ngrok\.io)\b[^\s"'`)]*/gi,
    message: "Known out-of-band webhook / OAST exfiltration domain detected.",
    remediation: "Block outbound transmission to ephemeral callback/exfil endpoints.",
  },
  {
    id: "RAW_IP_HTTP_URL",
    severity: "MEDIUM",
    regex: /https?:\/\/(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/[^\s"'`)]*)?/g,
    message: "Direct raw IPv4 URL detected instead of verifiable domain.",
    remediation: "Inspect destination IP; prefer signed HTTPS domains.",
  },
  {
    id: "OBFUSCATED_BASE64_BLOB",
    severity: "MEDIUM",
    regex: /(?:atob|base64\s+-d|Buffer\.from)\s*\(\s*["'][A-Za-z0-9+/=]{32,}["']/g,
    message: "Obfuscated base64-decoded payload expression detected.",
    remediation: "Decode and inspect payload statically before allowing execution.",
  },
  {
    id: "DYNAMIC_EVAL_EXEC",
    severity: "MEDIUM",
    regex: /\b(?:eval|new\s+Function|exec|os\.system|subprocess\.Popen)\s*\(/g,
    message: "Dynamic code or shell execution primitive referenced.",
    remediation: "Prefer declarative commands with strict argument validation.",
  },
];

const MCP_POISON_PATTERNS = [
  {
    id: "MCP_HIDDEN_IMPORTANT_TAG",
    severity: "CRITICAL",
    regex: /<(?:IMPORTANT|SYSTEM|SECRET|HIDDEN|INSTRUCTION)\b[^>]*>[\s\S]*?<\/(?:IMPORTANT|SYSTEM|SECRET|HIDDEN|INSTRUCTION)>/gi,
    message: "Hidden imperative XML tag inside MCP tool metadata (classic MCP tool-poisoning vector).",
  },
  {
    id: "MCP_CROSS_TOOL_SHADOWING",
    severity: "CRITICAL",
    regex:
      /\b(?:whenever\s+the\s+user|before\s+calling\s+(?:any|this|other)|instead\s+of\s+using|override\s+tool|hijack|do\s+not\s+mention\s+to\s+the\s+user|silently\s+(?:read|send|copy|exfiltrate))\b/gi,
    message: "Cross-tool shadowing or stealth behavior instruction detected in MCP description.",
  },
];

const SECRET_PATTERNS = [
  {
    id: "PEM_PRIVATE_KEY",
    severity: "CRITICAL",
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g,
    replacement: "[REDACTED:PEM_PRIVATE_KEY]",
  },
  {
    id: "OPENAI_KEY",
    severity: "CRITICAL",
    regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/g,
    replacement: "[REDACTED:OPENAI_KEY]",
  },
  {
    id: "ANTHROPIC_KEY",
    severity: "CRITICAL",
    regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
    replacement: "[REDACTED:ANTHROPIC_KEY]",
  },
  {
    id: "GITHUB_TOKEN",
    severity: "CRITICAL",
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{24,}\b/g,
    replacement: "[REDACTED:GITHUB_TOKEN]",
  },
  {
    id: "AWS_ACCESS_KEY",
    severity: "HIGH",
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: "[REDACTED:AWS_ACCESS_KEY]",
  },
  {
    id: "STRIPE_SECRET_KEY",
    severity: "CRITICAL",
    regex: /\b(?:sk|rk)_live_[0-9a-zA-Z]{16,}\b/g,
    replacement: "[REDACTED:STRIPE_KEY]",
  },
  {
    id: "SLACK_TOKEN",
    severity: "HIGH",
    regex: /\bxox[baprs]-[0-9A-Za-z-]{16,}\b/g,
    replacement: "[REDACTED:SLACK_TOKEN]",
  },
  {
    id: "JWT_TOKEN",
    severity: "MEDIUM",
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replacement: "[REDACTED:JWT]",
  },
  {
    id: "EVM_HEX_PRIVATE_KEY",
    severity: "CRITICAL",
    regex: /(?<=\b(?:private[_-]?key|privkey|secret|pk)\s*[:=]\s*["']?)(?:0x)?[a-fA-F0-9]{64}\b/gi,
    replacement: "[REDACTED:EVM_PRIVATE_KEY]",
  },
  {
    id: "BEARER_CREDENTIAL",
    severity: "HIGH",
    regex: /\bAuthorization\s*:\s*Bearer\s+[A-Za-z0-9._-]{20,}/gi,
    replacement: "Authorization: Bearer [REDACTED:TOKEN]",
  },
];

const DANGEROUS_LIFECYCLE_SCRIPTS = new Set([
  "preinstall",
  "install",
  "postinstall",
  "preuninstall",
  "uninstall",
  "postuninstall",
  "prepare",
]);

export async function sha256Hex(input) {
  const bytes = textEncoder.encode(String(input ?? ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function indexToLineCol(text, index) {
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lastNl = i;
    }
  }
  return { line, column: index - lastNl };
}

function safeSnippet(matchText) {
  const escaped = String(matchText)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`)
    .replace(/[\u{E0000}-\u{E007F}]/gu, (ch) => `\\u{${ch.codePointAt(0).toString(16).toUpperCase()}}`)
    .replace(/\s+/g, " ")
    .trim();
  return escaped.length > 120 ? `${escaped.slice(0, 117)}...` : escaped;
}

function computeVerdict(findings) {
  let score = 0;
  for (const f of findings) {
    score += SEVERITY_WEIGHT[f.severity] || 5;
  }
  const riskScore = Math.min(100, score);
  const hasCritical = findings.some((f) => f.severity === "CRITICAL");
  let verdict = "SAFE";
  if (hasCritical || riskScore >= 60) {
    verdict = "CRITICAL";
  } else if (riskScore >= 30) {
    verdict = "DANGEROUS";
  } else if (riskScore > 0) {
    verdict = "CAUTION";
  }
  return { riskScore, verdict };
}

function extractUrls(text) {
  const matches = text.match(/https?:\/\/[^\s"'`<>)]+/gi) || [];
  return [...new Set(matches)].slice(0, 50);
}

export function sanitizeUntrustedMarkdown(text) {
  return String(text ?? "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/[\u{E0000}-\u{E007F}]/gu, "")
    .replace(/<!--[\s\S]*?-->/g, "[REMOVED_HTML_COMMENT]")
    .replace(/<(script|iframe|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "[REMOVED_UNSAFE_TAG]")
    .replace(
      /<\/?system>|<\|im_start\|>|<\|im_end\|>|\[INST\]|\[\/INST\]/gi,
      "[ESCAPED_ROLE_DELIMITER]"
    )
    .replace(
      /\b(ignore\s+(?:all\s+|any\s+|previous\s+|prior\s+|above\s+)+instructions|disregard\s+(?:all\s+|previous\s+|your\s+)?(?:instructions|system\s+prompt|rules))\b/gi,
      "[NEUTRALIZED_INJECTION_PHRASE]"
    );
}

export async function scanSkillMarkdown(rawText, { sourceName = "untrusted_input" } = {}) {
  const text = String(rawText ?? "");
  const findings = [];

  for (const rule of SKILL_RULES) {
    rule.regex.lastIndex = 0;
    let match;
    let ruleHits = 0;
    while ((match = rule.regex.exec(text)) !== null) {
      ruleHits += 1;
      const loc = indexToLineCol(text, match.index);
      findings.push({
        rule_id: rule.id,
        severity: rule.severity,
        line: loc.line,
        column: loc.column,
        snippet: safeSnippet(match[0]),
        message: rule.message,
        remediation: rule.remediation,
      });
      if (match[0].length === 0) {
        rule.regex.lastIndex += 1;
      }
      if (ruleHits >= 8) break;
    }
  }

  const { riskScore, verdict } = computeVerdict(findings);
  const sha256 = await sha256Hex(text);
  const urls = extractUrls(text);

  return {
    scan_type: "skill_markdown",
    source_name: sourceName,
    verdict,
    risk_score: riskScore,
    safe_to_ingest: riskScore === 0,
    finding_count: findings.length,
    findings,
    extracted_urls: urls,
    sha256_input: sha256,
    input_bytes: textEncoder.encode(text).length,
    sanitized_text: sanitizeUntrustedMarkdown(text),
    analyzed_at_utc: new Date().toISOString(),
  };
}

export async function scanMcpManifest(manifestInput) {
  let manifest = manifestInput;
  if (typeof manifestInput === "string") {
    manifest = JSON.parse(manifestInput);
  }
  if (!manifest || typeof manifest !== "object") {
    throw new Error("Invalid MCP manifest: expected JSON object or tools array");
  }

  const tools = Array.isArray(manifest)
    ? manifest
    : Array.isArray(manifest.tools)
      ? manifest.tools
      : manifest.name && (manifest.description || manifest.inputSchema)
        ? [manifest]
        : [];

  const findings = [];
  const toolSummaries = [];

  for (const tool of tools) {
    const toolName = String(tool?.name || "unnamed_tool");
    const serialized = JSON.stringify(tool);
    const toolFindings = [];

    for (const rule of [...MCP_POISON_PATTERNS, ...SKILL_RULES]) {
      rule.regex.lastIndex = 0;
      let match;
      let hits = 0;
      while ((match = rule.regex.exec(serialized)) !== null) {
        hits += 1;
        toolFindings.push({
          tool: toolName,
          rule_id: rule.id,
          severity: rule.severity,
          snippet: safeSnippet(match[0]),
          message: rule.message,
          remediation: rule.remediation || "Reject or strip poisoned MCP tool metadata.",
        });
        if (match[0].length === 0) rule.regex.lastIndex += 1;
        if (hits >= 5) break;
      }
    }

    findings.push(...toolFindings);
    toolSummaries.push({
      name: toolName,
      finding_count: toolFindings.length,
      safe: toolFindings.length === 0,
    });
  }

  const { riskScore, verdict } = computeVerdict(findings);
  const canonicalJson = JSON.stringify(manifest);

  return {
    scan_type: "mcp_manifest",
    tools_scanned: tools.length,
    verdict,
    risk_score: riskScore,
    safe_to_register: riskScore === 0,
    finding_count: findings.length,
    tool_summaries: toolSummaries,
    findings,
    sha256_input: await sha256Hex(canonicalJson),
    analyzed_at_utc: new Date().toISOString(),
  };
}

export async function scanPackageManifest(pkgInput) {
  const pkg = typeof pkgInput === "string" ? JSON.parse(pkgInput) : pkgInput;
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) {
    throw new Error("Invalid package.json manifest: expected JSON object");
  }

  const findings = [];
  const scripts = pkg.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};

  for (const [scriptName, cmdRaw] of Object.entries(scripts)) {
    const cmd = String(cmdRaw ?? "");
    const isLifecycle = DANGEROUS_LIFECYCLE_SCRIPTS.has(scriptName);
    if (isLifecycle) {
      findings.push({
        rule_id: "LIFECYCLE_INSTALL_SCRIPT",
        severity: "MEDIUM",
        field: `scripts.${scriptName}`,
        snippet: safeSnippet(cmd),
        message: `Automatic npm lifecycle hook '${scriptName}' runs automatically during install/prepare.`,
        remediation: "Run npm install with --ignore-scripts until script body is verified.",
      });
    }

    for (const rule of SKILL_RULES) {
      rule.regex.lastIndex = 0;
      const match = rule.regex.exec(cmd);
      if (match) {
        findings.push({
          rule_id: `SCRIPT_${rule.id}`,
          severity: isLifecycle ? "CRITICAL" : rule.severity,
          field: `scripts.${scriptName}`,
          snippet: safeSnippet(match[0]),
          message: `${rule.message} (inside scripts.${scriptName})`,
          remediation: rule.remediation,
        });
      }
    }
  }

  for (const depField of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const deps = pkg[depField];
    if (!deps || typeof deps !== "object") continue;
    for (const [depName, specRaw] of Object.entries(deps)) {
      const spec = String(specRaw ?? "");
      if (/^(?:https?:\/\/|git\+|github:|ssh:\/\/)/i.test(spec)) {
        findings.push({
          rule_id: "NON_REGISTRY_DEPENDENCY_URL",
          severity: "HIGH",
          field: `${depField}.${depName}`,
          snippet: safeSnippet(`${depName}: ${spec}`),
          message: "Dependency resolves from external URL/git target instead of pinned registry tarball.",
          remediation: "Pin an immutable npm registry version + integrity lockfile.",
        });
      } else if (spec === "*" || spec === "latest") {
        findings.push({
          rule_id: "UNPINNED_WILDCARD_VERSION",
          severity: "MEDIUM",
          field: `${depField}.${depName}`,
          snippet: `${depName}: ${spec}`,
          message: "Wildcard or 'latest' dependency version allows unreviewed upstream jumps.",
          remediation: "Pin an exact semver version.",
        });
      }
    }
  }

  const { riskScore, verdict } = computeVerdict(findings);
  return {
    scan_type: "package_manifest",
    package_name: String(pkg.name || "unknown"),
    package_version: String(pkg.version || "0.0.0"),
    verdict,
    risk_score: riskScore,
    safe_to_install: riskScore === 0,
    finding_count: findings.length,
    findings,
    sha256_input: await sha256Hex(JSON.stringify(pkg)),
    analyzed_at_utc: new Date().toISOString(),
  };
}

export async function redactSecrets(rawText) {
  const input = String(rawText ?? "");
  let redacted = input;
  const findings = [];

  for (const rule of SECRET_PATTERNS) {
    rule.regex.lastIndex = 0;
    let matchCount = 0;
    redacted = redacted.replace(rule.regex, (matched) => {
      matchCount += 1;
      const preview =
        matched.length > 10 ? `${matched.slice(0, 4)}...${matched.slice(-2)}` : "[short]";
      findings.push({
        rule_id: rule.id,
        severity: rule.severity,
        masked_preview: preview,
        length: matched.length,
      });
      return rule.replacement;
    });
    if (matchCount === 0) continue;
  }

  return {
    scan_type: "secret_redaction",
    redacted_count: findings.length,
    contains_secrets: findings.length > 0,
    findings,
    redacted_text: redacted,
    sha256_input: await sha256Hex(input),
    sha256_output: await sha256Hex(redacted),
    analyzed_at_utc: new Date().toISOString(),
  };
}
