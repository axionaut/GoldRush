import { analyzeSlop, deslopText } from "./analyzer.js";

const CFG = window.SLOPINDEX_CONFIG || {
  SITE_NAME: "SlopIndex",
  SITE_URL: "https://axionaut.github.io/GoldRush/tracks/02-slop-index/",
  BTC_ADDRESS: "bc1q_REPLACE_WITH_YOUR_SELF_CUSTODY_BTC_ADDRESS",
  LIGHTNING_ADDRESS: "you@phoenixwallet.me",
  UNLOCK_PRICE_SATS: 10000,
  UNLOCK_PRICE_BTC: "0.0001",
  DEMO_UNLOCK_CODE: "GOLDRUSH-DEMO",
  STORAGE_KEY: "slopindex_pro_v1"
};

const SAMPLE_SLOP = `In today's fast-paced digital landscape, it's time to unleash the power of synergy and delve into a truly revolutionary game-changer.
Whether you're a solo founder or a global enterprise, our cutting-edge platform isn't just software — it's a testament to seamless innovation — designed to elevate your workflow and take your productivity to the next level.
🚀 Supercharge your growth effortlessly
✨ Streamline every holistic tapestry
🔥 Harness pivotal insights in the realm of AI
💡 Empower teams to foster unprecedented success`;

const SAMPLE_HUMAN = `We rebuilt our billing webhook handler in Go after Node kept timing out at 400 req/s.
Memory dropped from 1.9 GB to 64 MB on a $6/month VPS, and p99 latency fell from 820 ms to 19 ms across 2.1M events.
Source code is 240 lines in main.go with zero external frameworks.`;

const $ = (id) => document.getElementById(id);

let isPro = false;
let lastResult = null;

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(t._timer);
  t._timer = setTimeout(() => {
    t.style.display = "none";
  }, 2200);
}

function buildHumanSvgBadge(label, score) {
  const cleanLabel = String(label || "Human-Made").slice(0, 28).replace(/[<>&"]/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="248" height="32" viewBox="0 0 248 32" role="img" aria-label="SlopIndex Verified ${cleanLabel}">
  <rect width="248" height="32" rx="6" fill="#0f121a" stroke="#10b981" stroke-width="1.5"/>
  <rect x="6" y="6" width="20" height="20" rx="4" fill="#10b981"/>
  <path d="M11 16.5l3 3 6-6.5" fill="none" stroke="#07080c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="34" y="20" fill="#f3f5fa" font-family="Inter,system-ui,sans-serif" font-size="11.5" font-weight="700">HUMAN-MADE · ${score}% SLOP</text>
</svg>`;
}

function drawReceiptCanvas(result) {
  const canvas = $("receiptCanvas");
  const ctx = canvas.getContext("2d");
  const W = 1200;
  const H = 630;

  ctx.fillStyle = "#07080c";
  ctx.fillRect(0, 0, W, H);

  // Subtle grid background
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

  // Outer card frame
  const accent = result.score >= 50 ? "#ef4444" : result.score >= 28 ? "#f59e0b" : "#10b981";
  ctx.fillStyle = "#0f121a";
  ctx.fillRect(42, 42, W - 84, H - 84);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // Header
  ctx.fillStyle = "#fbbf24";
  ctx.font = "700 20px Inter, system-ui, sans-serif";
  ctx.fillText("SLOPINDEX // FORENSIC AI SLOP RECEIPT", 82, 102);

  ctx.fillStyle = "#94a0b8";
  ctx.font = "600 18px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`Words: ${result.wordCount}  |  Grade: ${result.grade}`, W - 82, 102);
  ctx.textAlign = "left";

  // Target Label
  ctx.fillStyle = "#f3f5fa";
  ctx.font = "800 34px Inter, system-ui, sans-serif";
  ctx.fillText((result.label || "Untitled Copy").slice(0, 44), 82, 162);

  // Big Score
  ctx.fillStyle = accent;
  ctx.font = "900 132px Inter, system-ui, sans-serif";
  ctx.fillText(`${result.score}%`, 82, 315);

  ctx.fillStyle = "#f3f5fa";
  ctx.font = "800 32px Inter, system-ui, sans-serif";
  ctx.fillText(result.verdict, 82, 372);

  // Top Flags
  ctx.fillStyle = "#94a0b8";
  ctx.font = "600 19px Inter, system-ui, sans-serif";
  const topFlags = result.flags.slice(0, 3);
  if (topFlags.length === 0) {
    ctx.fillText("• Zero major LLM buzzwords or em-dash spam detected.", 82, 430);
  } else {
    topFlags.forEach((f, idx) => {
      const line = `• [${f.type}] ${f.snippet}`.slice(0, 84);
      ctx.fillText(line, 82, 430 + idx * 34);
    });
  }

  // Footer
  ctx.fillStyle = "#64748b";
  ctx.font = "600 17px ui-monospace, monospace";
  ctx.fillText(CFG.SITE_URL, 82, H - 72);
}

function updateProStateUI() {
  const box = $("deslopBox");
  const banner = $("proLockBanner");
  const pill = $("proStatusPill");
  if (isPro) {
    box.classList.remove("locked");
    banner.style.display = "none";
    pill.textContent = "Pro Active (De-Slop + SVG Badge Unlocked)";
    pill.classList.add("pro-on");
  } else {
    box.classList.add("locked");
    banner.style.display = "flex";
    pill.textContent = `Free Scanner · ${Number(CFG.UNLOCK_PRICE_SATS).toLocaleString()} sats Pro`;
    pill.classList.remove("pro-on");
  }
}

function runAnalysis() {
  const text = $("copyInput").value;
  const label = $("labelInput").value.trim() || "Untitled Copy";
  const result = analyzeSlop(text, label);
  lastResult = result;

  const scoreEl = $("scoreBig");
  scoreEl.textContent = `${result.score}%`;
  scoreEl.className = `score-big ${result.score >= 50 ? "high" : result.score >= 28 ? "mid" : "low"}`;

  $("verdictTitle").textContent = result.verdict;
  $("verdictSub").textContent = `${result.wordCount} words scanned locally · ${result.flags.length} forensic signal(s)`;
  $("gradeBox").textContent = result.grade;

  $("statCliches").textContent = String(result.metrics.clicheHits);
  $("statDash").textContent = String(result.metrics.emDashPer100);
  $("statEmoji").textContent = String(result.metrics.emojiBullets);
  $("statBurst").textContent = String(result.metrics.burstinessStd);

  const flagsList = $("flagsList");
  if (result.flags.length === 0) {
    flagsList.innerHTML = `<div class="flag-item" style="border-left-color:var(--green);"><div class="flag-head" style="color:var(--green);">Clean Signal</div><div class="flag-note">No obvious LLM cliché patterns flagged.</div></div>`;
  } else {
    flagsList.innerHTML = result.flags
      .map(
        (f) => `<div class="flag-item"><div class="flag-head">${f.type}: "${f.snippet}"</div><div class="flag-note">${f.note}</div></div>`
      )
      .join("");
  }

  const cleaned = deslopText(text);
  const after = analyzeSlop(cleaned, label);
  $("deslopOutput").value = cleaned;
  $("deslopDiffPill").textContent = `${result.score}% -> ${after.score}%`;
  $("svgBadgeCode").value = buildHumanSvgBadge(label, after.score);

  drawReceiptCanvas(result);
}

async function fetchRepoReadme(repoSlug) {
  const clean = repoSlug
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\/+$/, "")
    .split("/")
    .slice(0, 2)
    .join("/");

  if (!clean.includes("/")) {
    showToast("Enter owner/repo (e.g. vercel/next.js)");
    return;
  }

  showToast(`Fetching README for ${clean}...`);
  try {
    const res = await fetch(`https://api.github.com/repos/${clean}/readme`, {
      headers: { Accept: "application/vnd.github.raw+json" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const md = await res.text();
    $("labelInput").value = clean;
    $("copyInput").value = md.slice(0, 8000);
    runAnalysis();
    showToast(`Roasted ${clean} README!`);
  } catch (err) {
    showToast("Could not fetch GitHub README (check repo name or rate limit).");
  }
}

function openModal() {
  $("lnDisplay").textContent = CFG.LIGHTNING_ADDRESS;
  $("btcUriLink").href = `bitcoin:${CFG.BTC_ADDRESS}?amount=${CFG.UNLOCK_PRICE_BTC}&label=${encodeURIComponent("SlopIndex Pro Unlock")}`;
  $("proModal").classList.add("open");
}

function init() {
  try {
    isPro = localStorage.getItem(CFG.STORAGE_KEY) === "true";
  } catch {
    isPro = false;
  }
  updateProStateUI();

  $("copyInput").value = SAMPLE_SLOP;
  $("labelInput").value = "Typical 2026 AI Startup";
  runAnalysis();

  $("copyInput").addEventListener("input", runAnalysis);
  $("labelInput").addEventListener("input", runAnalysis);

  $("loadSlopBtn").addEventListener("click", () => {
    $("labelInput").value = "Typical 2026 AI Startup";
    $("copyInput").value = SAMPLE_SLOP;
    runAnalysis();
  });

  $("loadHumanBtn").addEventListener("click", () => {
    $("labelInput").value = "Blunt Engineering Postmortem";
    $("copyInput").value = SAMPLE_HUMAN;
    runAnalysis();
  });

  $("repoFetchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    fetchRepoReadme($("repoInput").value);
  });

  $("downloadPngBtn").addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "slopindex-receipt.png";
    link.href = $("receiptCanvas").toDataURL("image/png");
    link.click();
    showToast("Downloaded 1200×630 Slop Receipt PNG!");
  });

  $("copyRoastBtn").addEventListener("click", async () => {
    if (!lastResult) return;
    const post =
      `Just ran "${lastResult.label}" through SlopIndex:\n` +
      `Slop Score: ${lastResult.score}% (${lastResult.verdict})\n` +
      `Flags: ${lastResult.flags.length} forensic hits\n\n` +
      `Test your own site or README: ${CFG.SITE_URL}`;
    await navigator.clipboard.writeText(post);
    showToast("Copied X/Twitter roast post!");
  });

  $("copyDeslopBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("deslopOutput").value);
    showToast("Copied cleaned text!");
  });

  $("copyBadgeBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("svgBadgeCode").value);
    showToast("Copied Human-Made SVG badge!");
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
      showToast("SlopIndex Pro unlocked!");
    } else {
      $("licenseMsg").textContent = "Invalid key. Test locally with GOLDRUSH-DEMO.";
    }
  });
}

init();
