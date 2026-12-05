import { auditDependencies, generateStripPlan } from "./scanner.js";

const CFG = window.TELEMETRY_AUDIT_CONFIG || {
  SITE_NAME: "TelemetryAudit",
  SITE_URL: "https://axionaut.github.io/GoldRush/tracks/06-telemetry-audit/",
  BTC_ADDRESS: "bc1q_REPLACE_WITH_YOUR_SELF_CUSTODY_BTC_ADDRESS",
  LIGHTNING_ADDRESS: "you@phoenixwallet.me",
  BTCPAY_OR_LNBITS_URL: "",
  UNLOCK_PRICE_SATS: 15000,
  UNLOCK_PRICE_BTC: "0.00015",
  DEMO_UNLOCK_CODE: "GOLDRUSH-DEMO",
  STORAGE_KEY: "telemetryaudit_pro_v1"
};

const SAMPLE_BLOATED = JSON.stringify(
  {
    name: "bloated-saas-starter",
    version: "1.4.2",
    dependencies: {
      next: "15.1.0",
      react: "19.0.0",
      "posthog-js": "^1.168.0",
      "mixpanel-browser": "^2.55.0",
      "@segment/analytics-next": "^1.72.0",
      "@hotjar/browser": "^1.0.9",
      logrocket: "^7.0.1",
      "@sentry/browser": "^8.30.0",
      "@microsoft/clarity": "^0.8.0"
    }
  },
  null,
  2
);

const SAMPLE_CLEAN = JSON.stringify(
  {
    name: "sovereign-local-tool",
    version: "1.0.0",
    dependencies: {
      react: "^19.0.0",
      zod: "^3.23.8",
      hono: "^4.6.2"
    }
  },
  null,
  2
);

const $ = (id) => document.getElementById(id);

let isPro = false;
let lastResult = null;

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(t._timer);
  t._timer = setTimeout(() => {
    t.style.display = "none";
  }, 2400);
}

function buildZeroTelemetrySvgBadge(label, score) {
  const cleanLabel = String(label || "Zero-Telemetry")
    .slice(0, 26)
    .replace(/[<>&"]/g, "");
  const statusText = score === 100 ? "ZERO-TELEMETRY VERIFIED · 100%" : `PRIVACY HYGIENE · ${score}% (${cleanLabel})`;
  const stroke = score === 100 ? "#10b981" : score >= 75 ? "#f59e0b" : "#ef4444";
  const width = Math.max(264, statusText.length * 7 + 48);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="32" viewBox="0 0 ${width} 32" role="img" aria-label="TelemetryAudit ${cleanLabel}">
  <rect width="${width}" height="32" rx="6" fill="#0f121a" stroke="${stroke}" stroke-width="1.5"/>
  <rect x="6" y="6" width="20" height="20" rx="4" fill="${stroke}"/>
  <path d="M11 16.5l3 3 6-6.5" fill="none" stroke="#07080c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="34" y="20" fill="#f3f5fa" font-family="Inter,system-ui,sans-serif" font-size="11.5" font-weight="700">${statusText}</text>
</svg>`;
}

function drawReceiptCanvas(result) {
  const canvas = $("receiptCanvas");
  const ctx = canvas.getContext("2d");
  const W = 1200;
  const H = 630;

  ctx.fillStyle = "#07080c";
  ctx.fillRect(0, 0, W, H);

  // Subtle forensic grid
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  const accent = result.score >= 80 ? "#10b981" : result.score >= 45 ? "#f59e0b" : "#ef4444";
  ctx.fillStyle = "#0f121a";
  ctx.fillRect(42, 42, W - 84, H - 84);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // Header
  ctx.fillStyle = "#fbbf24";
  ctx.font = "700 20px Inter, system-ui, sans-serif";
  ctx.fillText("TELEMETRYAUDIT // PRIVACY HYGIENE RECEIPT", 82, 102);

  ctx.fillStyle = "#94a0b8";
  ctx.font = "600 18px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(
    `Deps: ${result.itemCount}  |  Trackers: ${result.findings.length}  |  Grade: ${result.grade}`,
    W - 82,
    102
  );
  ctx.textAlign = "left";

  // Target Label
  ctx.fillStyle = "#f3f5fa";
  ctx.font = "800 34px Inter, system-ui, sans-serif";
  ctx.fillText((result.label || "Untitled Repo").slice(0, 44), 82, 162);

  // Big Score
  ctx.fillStyle = accent;
  ctx.font = "900 132px Inter, system-ui, sans-serif";
  ctx.fillText(`${result.score}%`, 82, 315);

  ctx.fillStyle = "#f3f5fa";
  ctx.font = "800 32px Inter, system-ui, sans-serif";
  ctx.fillText(result.verdict, 82, 372);

  // Top Findings
  ctx.fillStyle = "#94a0b8";
  ctx.font = "600 19px Inter, system-ui, sans-serif";
  const topFindings = result.findings.slice(0, 3);
  if (topFindings.length === 0) {
    ctx.fillStyle = "#6ee7b7";
    ctx.fillText("• Zero telemetry, session-replay, or ad-pixel SDKs detected.", 82, 430);
  } else {
    topFindings.forEach((f, idx) => {
      const line = `• [${f.severity}] ${f.pkg} — ${f.category} (-${f.penalty} pts)`.slice(0, 86);
      ctx.fillText(line, 82, 430 + idx * 34);
    });
  }

  // Footer
  ctx.fillStyle = "#64748b";
  ctx.font = "600 17px ui-monospace, monospace";
  ctx.fillText(CFG.SITE_URL, 82, H - 72);
}

function updateProStateUI() {
  const box = $("stripBox");
  const banner = $("proLockBanner");
  const pill = $("proStatusPill");
  if (isPro) {
    box.classList.remove("locked");
    banner.style.display = "none";
    pill.textContent = "Pro Active (Strip Plan + SVG Badge Unlocked)";
    pill.classList.add("pro-on");
  } else {
    box.classList.add("locked");
    banner.style.display = "flex";
    pill.textContent = `Free Scanner · ${Number(CFG.UNLOCK_PRICE_SATS).toLocaleString()} sats Pro`;
    pill.classList.remove("pro-on");
  }
}

function runAudit() {
  const raw = $("manifestInput").value;
  const label = $("labelInput").value.trim() || "Untitled Repo";
  const result = auditDependencies(raw, label);
  lastResult = result;

  const scoreEl = $("scoreBig");
  scoreEl.textContent = `${result.score}%`;
  scoreEl.className = `score-big ${result.score >= 80 ? "good" : result.score >= 45 ? "mid" : "bad"}`;

  $("verdictTitle").textContent = result.verdict;
  $("verdictSub").textContent = `${result.itemCount} dependencies/lines scanned locally · ${result.findings.length} tracker signal(s)`;
  $("gradeBox").textContent = result.grade;

  $("statFindings").textContent = String(result.summary.totalFindings);
  $("statHigh").textContent = String(result.summary.highCount);
  $("statPenalty").textContent = `-${result.summary.totalPenalty}`;
  $("statEco").textContent = result.summary.detectedEcosystem;

  const flagsList = $("flagsList");
  if (result.findings.length === 0) {
    flagsList.innerHTML = `<div class="flag-item sev-clean"><div class="flag-head" style="color:var(--green);"><span>Zero Telemetry Detected</span><span class="flag-meta">100% Privacy Hygiene</span></div><div class="flag-note">No known analytics, session-replay, or ad-pixel SDKs found in this manifest.</div></div>`;
  } else {
    flagsList.innerHTML = result.findings
      .map((f) => {
        const sevClass = f.severity === "Medium" ? "sev-medium" : f.severity === "Low" ? "sev-low" : "";
        return `<div class="flag-item ${sevClass}">
          <div class="flag-head">
            <span>${escapeHtml(f.pkg)} · ${escapeHtml(f.category)}</span>
            <span class="flag-meta">${escapeHtml(f.severity)} (-${f.penalty} pts)</span>
          </div>
          <div class="flag-note">${escapeHtml(f.note)}</div>
          <div class="flag-cmd">${escapeHtml(f.removeCmd)}</div>
        </div>`;
      })
      .join("");
  }

  const plan = generateStripPlan(result.findings, result.summary.detectedEcosystem);
  $("stripOutput").value = plan.script;
  $("stripDiffPill").textContent = `${result.score}% -> 100%`;
  $("svgBadgeCode").value = buildZeroTelemetrySvgBadge(label, result.score);

  drawReceiptCanvas(result);
}

async function fetchRepoManifest(repoSlug) {
  const clean = repoSlug
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\/+$/, "")
    .split("/")
    .slice(0, 2)
    .join("/");

  if (!clean.includes("/")) {
    showToast("Enter owner/repo (e.g. posthog/posthog-js)");
    return;
  }

  const candidates = ["package.json", "requirements.txt", "pyproject.toml"];
  showToast(`Checking ${clean} manifests...`);

  for (const file of candidates) {
    try {
      const rawRes = await fetch(`https://raw.githubusercontent.com/${clean}/HEAD/${file}`);
      if (rawRes.ok) {
        const content = await rawRes.text();
        $("labelInput").value = `${clean} (${file})`;
        $("manifestInput").value = content.slice(0, 20000);
        runAudit();
        showToast(`Audited ${clean}/${file}!`);
        return;
      }
    } catch {
      // fall through to API attempt
    }

    try {
      const apiRes = await fetch(`https://api.github.com/repos/${clean}/contents/${file}`, {
        headers: { Accept: "application/vnd.github.raw+json" }
      });
      if (apiRes.ok) {
        const content = await apiRes.text();
        $("labelInput").value = `${clean} (${file})`;
        $("manifestInput").value = content.slice(0, 20000);
        runAudit();
        showToast(`Audited ${clean}/${file}!`);
        return;
      }
    } catch {
      // try next candidate
    }
  }

  showToast("No package.json, requirements.txt, or pyproject.toml found (or rate-limited).");
}

function openModal() {
  $("lnDisplay").textContent = CFG.LIGHTNING_ADDRESS;
  $("btcUriLink").href = `bitcoin:${CFG.BTC_ADDRESS}?amount=${CFG.UNLOCK_PRICE_BTC}&label=${encodeURIComponent(
    "TelemetryAudit Pro Unlock"
  )}`;
  $("proModal").classList.add("open");
}

function init() {
  try {
    isPro = localStorage.getItem(CFG.STORAGE_KEY) === "true";
  } catch {
    isPro = false;
  }
  updateProStateUI();

  $("manifestInput").value = SAMPLE_BLOATED;
  $("labelInput").value = "bloated-saas-starter";
  runAudit();

  $("manifestInput").addEventListener("input", runAudit);
  $("labelInput").addEventListener("input", runAudit);

  $("loadBloatedBtn").addEventListener("click", () => {
    $("labelInput").value = "bloated-saas-starter";
    $("manifestInput").value = SAMPLE_BLOATED;
    runAudit();
  });

  $("loadCleanBtn").addEventListener("click", () => {
    $("labelInput").value = "sovereign-local-tool";
    $("manifestInput").value = SAMPLE_CLEAN;
    runAudit();
  });

  $("repoFetchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    fetchRepoManifest($("repoInput").value);
  });

  $("downloadPngBtn").addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "telemetryaudit-receipt.png";
    link.href = $("receiptCanvas").toDataURL("image/png");
    link.click();
    showToast("Downloaded 1200×630 Privacy Hygiene Receipt PNG!");
  });

  $("copyShareBtn").addEventListener("click", async () => {
    if (!lastResult) return;
    const post =
      `Just audited "${lastResult.label}" with TelemetryAudit:\n` +
      `Privacy Hygiene Score: ${lastResult.score}% (${lastResult.verdict})\n` +
      `Trackers Flagged: ${lastResult.findings.length} across ${lastResult.itemCount} dependencies\n\n` +
      `Audit your repo: ${CFG.SITE_URL}`;
    await navigator.clipboard.writeText(post);
    showToast("Copied X/Twitter Privacy Receipt!");
  });

  $("copyStripBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("stripOutput").value);
    showToast("Copied Strip-Telemetry remediation script!");
  });

  $("copyBadgeBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("svgBadgeCode").value);
    showToast("Copied Zero-Telemetry SVG badge!");
  });

  $("openProBtn").addEventListener("click", openModal);
  $("unlockInlineBtn").addEventListener("click", openModal);
  $("closeModalBtn").addEventListener("click", () => $("proModal").classList.remove("open"));
  $("proModal").addEventListener("click", (e) => {
    if (e.target === $("proModal")) $("proModal").classList.remove("open");
  });

  $("copyLnBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText(CFG.LIGHTNING_ADDRESS);
    showToast("Copied Lightning BOLT12 offer!");
  });

  $("licenseForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = $("licenseInput").value.trim().toUpperCase();
    if (code === String(CFG.DEMO_UNLOCK_CODE).toUpperCase()) {
      isPro = true;
      try {
        localStorage.setItem(CFG.STORAGE_KEY, "true");
      } catch {
        // ignore
      }
      updateProStateUI();
      $("proModal").classList.remove("open");
      showToast("TelemetryAudit Pro unlocked!");
    } else {
      $("licenseMsg").textContent = "Invalid key. Test locally with GOLDRUSH-DEMO.";
    }
  });
}

init();
