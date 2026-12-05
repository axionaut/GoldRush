/**
 * TelemetryAudit — Zero-Dependency Dependency & Snippet Privacy Scanner
 */

const TRACKER_CATALOG = [
  // Product Analytics & Session Replay (High)
  {
    pkg: "posthog-js",
    aliases: ["posthog-node", "posthog-react-native"],
    snippets: [/posthog\.init\s*\(/i, /app\.posthog\.com/i, /us\.i\.posthog\.com/i],
    eco: "npm",
    category: "Product Analytics & Session Replay",
    severity: "High",
    penalty: 16,
    note: "Captures autocaptured clicks, user traits, and optional DOM session recordings."
  },
  {
    pkg: "posthog",
    aliases: ["posthoganalytics"],
    eco: "pip",
    category: "Product Analytics",
    severity: "High",
    penalty: 15,
    note: "Server-side Python event ingestion SDK sending user behavior to PostHog."
  },
  {
    pkg: "mixpanel-browser",
    aliases: ["mixpanel-react-native"],
    snippets: [/mixpanel\.init\s*\(/i, /api-js\.mixpanel\.com/i],
    eco: "npm",
    category: "Behavioral Analytics",
    severity: "High",
    penalty: 16,
    note: "Tracks granular user funnels, device fingerprints, and persistent distinct IDs."
  },
  {
    pkg: "mixpanel",
    aliases: [],
    eco: "pip",
    category: "Behavioral Analytics",
    severity: "High",
    penalty: 15,
    note: "Mixpanel tracking client exporting user events and profile properties."
  },
  {
    pkg: "@segment/analytics-next",
    aliases: ["@segment/analytics-node", "analytics.js"],
    snippets: [/cdn\.segment\.com\/analytics\.js/i, /analytics\.track\s*\(/i],
    eco: "npm",
    category: "CDP / Event Broker",
    severity: "High",
    penalty: 18,
    note: "Customer Data Platform router fanning user events out to dozens of third-party trackers."
  },
  {
    pkg: "analytics-node",
    aliases: ["segment-analytics-python", "analytics-python"],
    eco: "npm",
    category: "CDP / Event Broker",
    severity: "High",
    penalty: 16,
    note: "Backend Segment event pipeline forwarding PII and behavioral payloads."
  },
  {
    pkg: "amplitude-js",
    aliases: ["@amplitude/analytics-browser", "@amplitude/analytics-node", "amplitude"],
    snippets: [/cdn\.amplitude\.com/i, /amplitude\.getInstance\s*\(/i],
    eco: "npm",
    category: "Behavioral Analytics",
    severity: "High",
    penalty: 15,
    note: "Commercial product analytics SDK collecting session timelines and device IDs."
  },
  {
    pkg: "@hotjar/browser",
    aliases: ["react-hotjar"],
    snippets: [/static\.hotjar\.com/i, /hj\s*\(\s*['"]init['"]/i],
    eco: "npm",
    category: "Session Replay & Heatmaps",
    severity: "High",
    penalty: 20,
    note: "Records mouse movements, scroll heatmaps, and DOM session replays."
  },
  {
    pkg: "fullstory",
    aliases: ["@fullstory/browser"],
    snippets: [/edge\.fullstory\.com/i, /window\['_fs_host'\]/i, /FS\.identify\s*\(/i],
    eco: "npm",
    category: "Full DOM Session Replay",
    severity: "High",
    penalty: 20,
    note: "Captures full DOM mutations, network timing, and user interaction replays."
  },
  {
    pkg: "logrocket",
    aliases: ["logrocket-react"],
    snippets: [/LogRocket\.init\s*\(/i, /cdn\.lr-ingest\.io/i],
    eco: "npm",
    category: "Session Replay & Network Capture",
    severity: "High",
    penalty: 20,
    note: "Records Redux state, console logs, DOM playback, and XHR request payloads."
  },
  {
    pkg: "clarity",
    aliases: ["@microsoft/clarity", "react-microsoft-clarity"],
    snippets: [/clarity\.ms\/tag/i, /window\.clarity\s*=/i],
    eco: "npm",
    category: "Session Replay & Heatmaps",
    severity: "High",
    penalty: 18,
    note: "Microsoft Clarity streams session recordings and click heatmaps to Microsoft servers."
  },
  {
    pkg: "@datadog/browser-rum",
    aliases: ["@datadog/browser-logs"],
    snippets: [/datadoghq-browser-agent\.com/i, /DD_RUM\.init/i],
    eco: "npm",
    category: "RUM & Session Replay",
    severity: "High",
    penalty: 16,
    note: "Real User Monitoring SDK collecting browser telemetry, actions, and session replays."
  },
  {
    pkg: "heap-js",
    aliases: ["heap"],
    snippets: [/heapanalytics\.com/i, /heap\.load\s*\(/i],
    eco: "npm",
    category: "Autocapture Analytics",
    severity: "High",
    penalty: 16,
    note: "Retroactive autocapture SDK logging every DOM click, form change, and pageview."
  },
  {
    pkg: "pendo",
    aliases: ["@pendo/agent"],
    snippets: [/cdn\.pendo\.io/i, /pendo\.initialize\s*\(/i],
    eco: "npm",
    category: "Product Analytics & Guides",
    severity: "High",
    penalty: 16,
    note: "Tracks per-account feature usage, visitor metadata, and in-app behavioral paths."
  },
  {
    pkg: "smartlook-client",
    aliases: [],
    snippets: [/web-sdk\.smartlook\.com/i, /smartlook\s*\(\s*['"]init['"]/i],
    eco: "npm",
    category: "Session Replay",
    severity: "High",
    penalty: 18,
    note: "Records user sessions, heatmaps, and event funnels."
  },

  // Ad Pixels & Third-Party Web Trackers (High)
  {
    pkg: "gtag",
    aliases: ["ga-gtag", "react-gtm-module"],
    snippets: [/googletagmanager\.com\/gtag\/js/i, /googletagmanager\.com\/gtm\.js/i, /\bgtag\s*\(\s*['"](config|event|js)['"]/i],
    eco: "snippet",
    category: "Ad & Web Analytics",
    severity: "High",
    penalty: 16,
    note: "Google Tag Manager / gtag.js beacon transmitting pageviews and ad conversion signals."
  },
  {
    pkg: "google-analytics",
    aliases: ["universal-analytics", "@analytics/google-analytics"],
    snippets: [/google-analytics\.com\/analytics\.js/i, /google-analytics\.com\/ga\.js/i],
    eco: "npm",
    category: "Web Analytics",
    severity: "High",
    penalty: 15,
    note: "Google Analytics client sending visitor IP metadata, referrers, and client IDs."
  },
  {
    pkg: "fbq",
    aliases: ["facebook-pixel", "react-facebook-pixel"],
    snippets: [/connect\.facebook\.net\/.*fbevents\.js/i, /\bfbq\s*\(\s*['"](init|track)['"]/i],
    eco: "snippet",
    category: "Ad Retargeting Pixel",
    severity: "High",
    penalty: 22,
    note: "Meta Pixel sends cross-site behavioral events to Meta for ad targeting."
  },
  {
    pkg: "tiktok-pixel",
    aliases: [],
    snippets: [/analytics\.tiktok\.com/i, /\bttq\.(load|track|page)\b/i],
    eco: "snippet",
    category: "Ad Retargeting Pixel",
    severity: "High",
    penalty: 22,
    note: "TikTok Pixel transmits visitor actions and browser fingerprints for ad attribution."
  },

  // Medium-Severity Trackers, Chat Widgets, Install Telemetry
  {
    pkg: "react-ga",
    aliases: [],
    eco: "npm",
    category: "Web Analytics",
    severity: "Medium",
    penalty: 12,
    note: "Legacy Google Analytics wrapper emitting third-party pageview beacons."
  },
  {
    pkg: "react-ga4",
    aliases: [],
    eco: "npm",
    category: "Web Analytics",
    severity: "Medium",
    penalty: 12,
    note: "Google Analytics 4 React wrapper forwarding client telemetry to Google."
  },
  {
    pkg: "@sentry/browser",
    aliases: ["@sentry/react", "@sentry/nextjs", "@sentry/vue"],
    snippets: [/browser\.sentry-cdn\.com/i, /Sentry\.init\s*\(/i],
    eco: "npm",
    category: "Error & Replay Telemetry",
    severity: "Medium",
    penalty: 10,
    note: "Frontend error/performance telemetry; modern versions bundle optional Session Replay."
  },
  {
    pkg: "intercom",
    aliases: ["@intercom/messenger-js-sdk", "react-use-intercom"],
    snippets: [/widget\.intercom\.io/i, /Intercom\s*\(\s*['"]boot['"]/i],
    eco: "npm",
    category: "User Tracking & Chat Widget",
    severity: "Medium",
    penalty: 12,
    note: "Embeds third-party user identification cookies and continuous session pings."
  },
  {
    pkg: "crisp-sdk-web",
    aliases: [],
    snippets: [/client\.crisp\.chat/i, /\$crisp\.push/i],
    eco: "npm",
    category: "User Tracking & Chat Widget",
    severity: "Medium",
    penalty: 10,
    note: "Third-party chat widget tracking active visitors and page navigation."
  },
  {
    pkg: "@hubspot/api-client",
    aliases: ["hubspot-api-client"],
    snippets: [/js\.hs-scripts\.com/i, /_hsq\.push/i],
    eco: "npm",
    category: "CRM & Marketing Tracking",
    severity: "Medium",
    penalty: 12,
    note: "Syncs user identities and lifecycle events into HubSpot CRM."
  },
  {
    pkg: "matomo",
    aliases: ["matomo-tracker", "@datapunt/matomo-tracker-react"],
    snippets: [/matomo\.js/i, /_paq\.push/i],
    eco: "npm",
    category: "Web Analytics",
    severity: "Medium",
    penalty: 10,
    note: "Tracks visitor actions and device attributes to a Matomo collector."
  },
  {
    pkg: "scarf-js",
    aliases: ["@scarf/scarf"],
    snippets: [/static\.scarf\.sh/i],
    eco: "npm",
    category: "Install Telemetry",
    severity: "Medium",
    penalty: 12,
    note: "Phoning-home package install telemetry during npm/yarn lifecycle scripts."
  },

  // Low-Severity Diagnostics & Privacy-Light Telemetry
  {
    pkg: "@sentry/node",
    aliases: [],
    eco: "npm",
    category: "Backend Error Telemetry",
    severity: "Low",
    penalty: 6,
    note: "Server-side exception reporting; scrub PII headers and request bodies if retained."
  },
  {
    pkg: "sentry-sdk",
    aliases: [],
    eco: "pip",
    category: "Backend Error Telemetry",
    severity: "Low",
    penalty: 6,
    note: "Python exception telemetry; disable send_default_pii if kept for crash triage."
  },
  {
    pkg: "bugsnag",
    aliases: ["@bugsnag/js", "@bugsnag/browser"],
    eco: "npm",
    category: "Error & Breadcrumb Telemetry",
    severity: "Low",
    penalty: 7,
    note: "Collects stack traces, user breadcrumbs, and device metadata on crashes."
  },
  {
    pkg: "dd-trace",
    aliases: ["ddtrace"],
    eco: "npm",
    category: "APM Telemetry",
    severity: "Low",
    penalty: 6,
    note: "Application performance tracing exporting span metadata to Datadog agents."
  },
  {
    pkg: "@vercel/analytics",
    aliases: ["vercel/analytics"],
    snippets: [/\/_vercel\/insights\/script\.js/i],
    eco: "npm",
    category: "Hosted Pageview Telemetry",
    severity: "Low",
    penalty: 6,
    note: "Injects hosted pageview collection script via Vercel Insights."
  },
  {
    pkg: "plausible-tracker",
    aliases: [],
    snippets: [/plausible\.io\/js\/script/i],
    eco: "npm",
    category: "Lightweight Analytics",
    severity: "Low",
    penalty: 5,
    note: "Cookie-free analytics script; still transmits external pageview pings."
  }
];

const SEVERITY_RANK = { High: 3, Medium: 2, Low: 1 };

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function normalizePkgName(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^["']|["']$/g, "");
}

function extractFromPackageJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const sections = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
  const hasAnySection = sections.some((s) => parsed[s] && typeof parsed[s] === "object");
  if (!hasAnySection) {
    return null;
  }

  const deps = new Set();
  for (const section of sections) {
    const obj = parsed[section];
    if (obj && typeof obj === "object") {
      for (const key of Object.keys(obj)) {
        deps.add(normalizePkgName(key));
      }
    }
  }
  return {
    eco: "npm",
    deps: [...deps],
    itemCount: deps.size
  };
}

function extractPythonPkgName(line) {
  const cleaned = line
    .replace(/#.*$/, "")
    .replace(/;.*$/, "")
    .trim()
    .replace(/^["']|["'],?$/g, "");
  if (!cleaned || cleaned.startsWith("-") || cleaned.startsWith("[")) {
    return "";
  }
  const match = cleaned.match(/^([a-zA-Z0-9_.-]+)(?:\[[^\]]+\])?/);
  return match ? normalizePkgName(match[1]) : "";
}

function extractFromPythonManifest(rawText) {
  const looksToml = /\[project\]|\[tool\.poetry/i.test(rawText);
  const looksReq = /^[a-zA-Z0-9_.-]+(?:\[[^\]]+\])?\s*(?:==|>=|<=|~=|!=|>|<)/m.test(rawText);

  if (!looksToml && !looksReq) {
    return null;
  }

  const deps = new Set();
  const lines = rawText.split(/\r?\n/);

  if (looksToml) {
    let inDepsBlock = false;
    let inPoetryDeps = false;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;

      if (/^\[tool\.poetry(?:\.group\.[^.]+)?\.dependencies\]/i.test(line)) {
        inPoetryDeps = true;
        inDepsBlock = false;
        continue;
      }
      if (/^\[/.test(line)) {
        inPoetryDeps = false;
        inDepsBlock = false;
        continue;
      }

      if (inPoetryDeps) {
        const kv = line.match(/^([a-zA-Z0-9_.-]+)\s*=/);
        if (kv && kv[1].toLowerCase() !== "python") {
          deps.add(normalizePkgName(kv[1]));
        }
        continue;
      }

      if (/^(?:dependencies|dev-dependencies)\s*=\s*\[/i.test(line)) {
        inDepsBlock = !line.includes("]");
        const inlineMatches = line.match(/["']([^"']+)["']/g) || [];
        for (const m of inlineMatches) {
          const pkg = extractPythonPkgName(m);
          if (pkg) deps.add(pkg);
        }
        continue;
      }

      if (inDepsBlock) {
        if (line.includes("]")) {
          inDepsBlock = false;
        }
        const quoted = line.match(/["']([^"']+)["']/g) || [];
        for (const m of quoted) {
          const pkg = extractPythonPkgName(m);
          if (pkg) deps.add(pkg);
        }
      }
    }
  } else {
    for (const rawLine of lines) {
      const pkg = extractPythonPkgName(rawLine);
      if (pkg) deps.add(pkg);
    }
  }

  return {
    eco: "pip",
    deps: [...deps],
    itemCount: deps.size
  };
}

function buildRemoveCommand(pkg, eco) {
  if (eco === "pip") return `pip uninstall -y ${pkg}`;
  if (eco === "snippet") return `Remove <script> / inline tracker reference for "${pkg}"`;
  return `npm uninstall ${pkg}`;
}

function computeGradeAndVerdict(score) {
  if (score === 100) return { grade: "A+", verdict: "Zero Telemetry Verified" };
  if (score >= 90) return { grade: "A", verdict: "Minimal Diagnostic Footprint" };
  if (score >= 75) return { grade: "B", verdict: "Low Tracking Surface" };
  if (score >= 55) return { grade: "C", verdict: "Moderate Telemetry Exposure" };
  if (score >= 35) return { grade: "D", verdict: "Heavy Surveillance Stack" };
  return { grade: "F", verdict: "Maximum Telemetry Bloat" };
}

/**
 * Audit package.json, requirements.txt, pyproject.toml, or raw HTML/config snippets.
 * @param {string} rawText
 * @param {string} label
 */
export function auditDependencies(rawText, label = "Untitled Repo") {
  const text = String(rawText || "");
  const cleanLabel = String(label || "Untitled Repo").trim() || "Untitled Repo";

  if (!text.trim()) {
    return {
      label: cleanLabel,
      itemCount: 0,
      score: 100,
      grade: "A+",
      verdict: "Paste Manifest or Fetch Repo",
      findings: [],
      summary: {
        totalFindings: 0,
        highCount: 0,
        mediumCount: 0,
        lowCount: 0,
        totalPenalty: 0,
        detectedEcosystem: "unknown"
      }
    };
  }

  const pkgJson = extractFromPackageJson(text);
  const pyManifest = pkgJson ? null : extractFromPythonManifest(text);
  const parsed = pkgJson || pyManifest;

  const detectedEcosystem = parsed ? parsed.eco : "snippet";
  const depList = parsed ? parsed.deps : [];
  const depSet = new Set(depList);

  const findings = [];
  const matchedPrimary = new Set();

  for (const entry of TRACKER_CATALOG) {
    let matchedName = null;
    let matchEco = entry.eco;

    if (parsed) {
      const candidates = [entry.pkg, ...(entry.aliases || [])];
      for (const c of candidates) {
        const norm = normalizePkgName(c);
        if (depSet.has(norm)) {
          matchedName = c;
          matchEco = parsed.eco === "pip" ? "pip" : entry.eco === "snippet" ? "npm" : entry.eco;
          break;
        }
      }
    }

    if (!matchedName) {
      // Check raw snippet patterns or explicit bare tokens in unstructured pastes
      if (entry.snippets && entry.snippets.some((rx) => rx.test(text))) {
        matchedName = entry.pkg;
        matchEco = entry.eco === "pip" && !parsed ? "snippet" : entry.eco;
      } else if (!parsed) {
        const candidates = [entry.pkg, ...(entry.aliases || [])];
        for (const c of candidates) {
          const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const rx = new RegExp(`(?:^|[\\s"'\\\`(,=:])${escaped}(?:$|[\\s"'\\\`)=,:;~<>@])`, "i");
          if (rx.test(text)) {
            matchedName = c;
            matchEco = entry.eco;
            break;
          }
        }
      }
    }

    if (matchedName && !matchedPrimary.has(entry.pkg)) {
      matchedPrimary.add(entry.pkg);
      findings.push({
        pkg: matchedName,
        category: entry.category,
        severity: entry.severity,
        penalty: entry.penalty,
        eco: matchEco,
        removeCmd: buildRemoveCommand(matchedName, matchEco),
        note: entry.note
      });
    }
  }

  findings.sort((a, b) => {
    const sevDiff = (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0);
    if (sevDiff !== 0) return sevDiff;
    return b.penalty - a.penalty;
  });

  const totalPenalty = findings.reduce((sum, f) => sum + f.penalty, 0);
  const score = clamp(100 - totalPenalty, 0, 100);
  const { grade, verdict } = computeGradeAndVerdict(score);

  const highCount = findings.filter((f) => f.severity === "High").length;
  const mediumCount = findings.filter((f) => f.severity === "Medium").length;
  const lowCount = findings.filter((f) => f.severity === "Low").length;

  const nonEmptyLines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#")).length;
  const itemCount = parsed ? parsed.itemCount : nonEmptyLines;

  return {
    label: cleanLabel,
    itemCount,
    score,
    grade,
    verdict,
    findings,
    summary: {
      totalFindings: findings.length,
      highCount,
      mediumCount,
      lowCount,
      totalPenalty,
      detectedEcosystem
    }
  };
}

/**
 * Build concrete removal commands, env opt-out flags, and a remediation checklist.
 * @param {Array} findings
 * @param {string} eco
 */
export function generateStripPlan(findings = [], eco = "npm") {
  const list = Array.isArray(findings) ? findings : [];
  const npmPkgs = [];
  const pipPkgs = [];
  const snippetPkgs = [];

  for (const f of list) {
    const targetEco = f.eco || eco;
    if (targetEco === "pip") {
      pipPkgs.push(f.pkg);
    } else if (targetEco === "snippet") {
      snippetPkgs.push(f.pkg);
    } else {
      npmPkgs.push(f.pkg);
    }
  }

  const commands = [];
  if (npmPkgs.length > 0) {
    commands.push(`npm uninstall ${npmPkgs.join(" ")}`);
  }
  if (pipPkgs.length > 0) {
    commands.push(`pip uninstall -y ${pipPkgs.join(" ")}`);
  }
  if (snippetPkgs.length > 0) {
    commands.push(`# Remove inline HTML/JS beacons: ${snippetPkgs.join(", ")}`);
  }
  if (commands.length === 0) {
    commands.push(
      eco === "pip"
        ? "# No Python telemetry packages detected — nothing to uninstall."
        : "# No JS/snippet telemetry packages detected — nothing to uninstall."
    );
  }

  const envFlags = [
    "DO_NOT_TRACK=1",
    "NEXT_TELEMETRY_DISABLED=1",
    "SCARF_ANALYTICS=false",
    "ASTRO_TELEMETRY_DISABLED=1",
    "NUXT_TELEMETRY_DISABLED=1",
    "GATSBY_TELEMETRY_DISABLED=1"
  ];

  const checklist = [
    "1. Uninstall flagged telemetry & session-replay packages from lockfiles.",
    "2. Grep src/ and public/ for leftover init() calls, tracking IDs, and <script> pixels.",
    "3. Export opt-out flags in .env, CI, and Dockerfile to silence CLI/framework telemetry.",
    "4. Re-verify lockfile diff and Content-Security-Policy connect-src allowlist."
  ];

  const scriptLines = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "",
    "# === 1. Strip Flagged Telemetry SDKs ===",
    ...commands,
    "",
    "# === 2. Disable Framework & Package-Manager Telemetry ===",
    ...envFlags.map((flag) => `export ${flag}`),
    "",
    "# === 3. Verification Checklist ===",
    ...checklist.map((item) => `# ${item}`)
  ];

  return {
    eco,
    npmPackages: npmPkgs,
    pipPackages: pipPkgs,
    snippetPackages: snippetPkgs,
    commands,
    envFlags,
    checklist,
    script: scriptLines.join("\n")
  };
}
