(function () {
  "use strict";

  var CFG = window.LAUNCHKIT_CONFIG || {
    productName: "RepoLaunchKit",
    priceUsd: 19,
    btcAddress: "bc1q_REPLACE_WITH_YOUR_SELF_CUSTODY_BTC_ADDRESS",
    btcAmount: "0.00025",
    lightningAddress: "you@phoenixwallet.me",
    lightningAmountSats: 25000,
    btcpayOrLnbitsUrl: "",
    demoUnlockCode: "GOLDRUSH-DEMO",
    storageKey: "repolaunchkit_pro_unlocked_v1"
  };

  var THEMES = {
    emerald: { bg1: "#071311", bg2: "#0a1e24", accent: "#10b981", glow: "rgba(16, 185, 129, 0.25)", pill: "rgba(16, 185, 129, 0.16)" },
    indigo:  { bg1: "#090b18", bg2: "#131736", accent: "#6366f1", glow: "rgba(99, 102, 241, 0.26)", pill: "rgba(99, 102, 241, 0.18)" },
    amber:   { bg1: "#141007", bg2: "#241908", accent: "#f59e0b", glow: "rgba(245, 158, 11, 0.24)", pill: "rgba(245, 158, 11, 0.18)" },
    cyan:    { bg1: "#061218", bg2: "#0b222e", accent: "#06b6d4", glow: "rgba(6, 182, 212, 0.25)", pill: "rgba(6, 182, 212, 0.18)" },
    rose:    { bg1: "#17080e", bg2: "#290c18", accent: "#f43f5e", glow: "rgba(244, 63, 94, 0.24)", pill: "rgba(244, 63, 94, 0.18)" }
  };

  var DEMO_DATA = {
    name: "LaunchPulse",
    slug: "acme/launchpulse",
    tagline: "Zero-config edge telemetry & release health checks for modern TypeScript apps.",
    language: "TypeScript",
    license: "MIT",
    stars: 428,
    accent: "emerald",
    topics: "typescript, edge, observability, cli, developer-tools",
    install: "npx launchpulse@latest init",
    features: [
      "Sub-millisecond release regression checks in CI/CD",
      "Automatic OpenTelemetry trace diffing across git commits",
      "Zero external database required — runs on Cloudflare Workers or Node",
      "Slack, Discord, and GitHub PR summary comments out of the box"
    ].join("\n"),
    audience: "Solo builders and small engineering teams shipping daily"
  };

  var state = {
    isPro: false,
    activeTab: "readme",
    data: Object.assign({}, DEMO_DATA)
  };

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    var toast = $("toast");
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      toast.hidden = true;
    }, 2600);
  }

  function parseRepoSlug(raw) {
    var val = (raw || "").trim();
    if (!val) return null;
    val = val.replace(/^https?:\/\/(www\.)?github\.com\//i, "");
    val = val.replace(/\.git$/i, "").replace(/\/+$/, "");
    var parts = val.split("/").filter(Boolean);
    if (parts.length >= 2) {
      return parts[0] + "/" + parts[1];
    }
    return null;
  }

  function getFeaturesList(raw) {
    return (raw || "")
      .split(/\r?\n/)
      .map(function (s) { return s.replace(/^[-*]\s*/, "").trim(); })
      .filter(Boolean);
  }

  function getTopicsList(raw) {
    return (raw || "")
      .split(",")
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
  }

  function formatStars(n) {
    var num = Number(n) || 0;
    if (num >= 1000) {
      return (num / 1000).toFixed(1).replace(/\.0$/, "") + "k";
    }
    return String(num);
  }

  function syncInputsFromState() {
    $("input-name").value = state.data.name;
    $("input-slug").value = state.data.slug;
    $("input-tagline").value = state.data.tagline;
    $("input-language").value = state.data.language;
    $("input-license").value = state.data.license;
    $("input-stars").value = String(state.data.stars);
    $("input-accent").value = state.data.accent;
    $("input-topics").value = state.data.topics;
    $("input-install").value = state.data.install;
    $("input-features").value = state.data.features;
    $("input-audience").value = state.data.audience;
  }

  function readStateFromInputs() {
    state.data.name = $("input-name").value.trim() || "MyProject";
    state.data.slug = $("input-slug").value.trim() || "owner/my-project";
    state.data.tagline = $("input-tagline").value.trim() || "A fast, focused tool for developers.";
    state.data.language = $("input-language").value.trim() || "TypeScript";
    state.data.license = $("input-license").value.trim() || "MIT";
    state.data.stars = Math.max(0, parseInt($("input-stars").value, 10) || 0);
    state.data.accent = $("input-accent").value || "emerald";
    state.data.topics = $("input-topics").value.trim();
    state.data.install = $("input-install").value.trim() || "npm install " + state.data.name.toLowerCase();
    state.data.features = $("input-features").value;
    state.data.audience = $("input-audience").value.trim() || "developers shipping fast";
  }

  function buildReadme(d) {
    var slug = d.slug || "owner/repo";
    var repoUrl = "https://github.com/" + slug;
    var features = getFeaturesList(d.features);
    var topics = getTopicsList(d.topics);
    var featureBullets = features.length
      ? features.map(function (f) { return "- **" + f + "**"; }).join("\n")
      : "- **Fast & focused** — built to eliminate repetitive setup.\n- **Open source** — inspect, fork, and ship with confidence.";
    var topicLine = topics.length
      ? "\n> **Topics:** " + topics.map(function (t) { return "`" + t + "`"; }).join(" ") + "\n"
      : "";

    var encodedLang = encodeURIComponent(d.language || "Code");
    var encodedLicense = encodeURIComponent(d.license || "MIT");

    return [
      "# " + d.name,
      "",
      "**" + d.tagline + "**",
      "",
      "[![GitHub Stars](https://img.shields.io/github/stars/" + slug + "?style=flat-square)](" + repoUrl + "/stargazers) " +
      "[![License](https://img.shields.io/badge/license-" + encodedLicense + "-blue?style=flat-square)](" + repoUrl + "/blob/main/LICENSE) " +
      "[![Language](https://img.shields.io/badge/stack-" + encodedLang + "-10b981?style=flat-square)](" + repoUrl + ") " +
      "[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square)](" + repoUrl + "/pulls)",
      topicLine,
      "## Why " + d.name + "?",
      "",
      "Built for **" + d.audience + "**, " + d.name + " removes friction from your workflow so you can go from idea to production in minutes instead of weekends.",
      "",
      "## Key Features",
      "",
      featureBullets,
      "",
      "## Quickstart",
      "",
      "```bash",
      "# Clone or install directly",
      d.install,
      "```",
      "",
      "Or clone from source:",
      "",
      "```bash",
      "git clone " + repoUrl + ".git",
      "cd " + (slug.split("/")[1] || d.name.toLowerCase()),
      "```",
      "",
      "## Architecture Overview",
      "",
      "```text",
      "Input / Config  --->  " + d.name + " Core (" + d.language + ")  --->  Verified Output",
      "```",
      "",
      "## Contributing",
      "",
      "Contributions, issues, and feature requests are welcome! Check the [issues page](" + repoUrl + "/issues) before opening a PR.",
      "",
      "## License",
      "",
      "Distributed under the **" + d.license + "** License. See `LICENSE` for details."
    ].join("\n");
  }

  function buildXThread(d) {
    var repoUrl = "https://github.com/" + (d.slug || "owner/repo");
    var features = getFeaturesList(d.features);
    var f1 = features[0] || "Zero-config setup";
    var f2 = features[1] || "Clean, hackable " + d.language + " architecture";
    var f3 = features[2] || "Ready for production workflows";

    var opener = [
      "I just open-sourced " + d.name + " (" + d.license + ") 🚀",
      "",
      d.tagline,
      "",
      "Built for " + d.audience + ".",
      "",
      "Repo + quickstart 🧵👇",
      repoUrl
    ].join("\n");

    var tweets = [
      "2/ The problem:\n\nMost tools for " + d.audience + " are either bloated, locked behind enterprise paywalls, or take half a day just to configure.\n\nI wanted something you can run in 30 seconds.",
      "3/ What " + d.name + " gives you out of the box:\n\n• " + f1 + "\n• " + f2 + "\n• " + f3,
      "4/ Quickstart — literally one command:\n\n" + d.install + "\n\nWritten in " + d.language + " with minimal dependencies so it stays fast and easy to audit.",
      "5/ Why open source (" + d.license + ")?\n\nDeveloper tools earn trust when you can read the source, fork what you need, and run it anywhere with zero lock-in.",
      "6/ Would love feedback from anyone building in this space:\n\n⭐ Star / inspect the code: " + repoUrl + "\n💬 Reply with the first edge case you'd test!"
    ];

    return { opener: opener, rest: tweets };
  }

  function buildShowHN(d) {
    var repoUrl = "https://github.com/" + (d.slug || "owner/repo");
    var features = getFeaturesList(d.features);
    return [
      "TITLE:",
      "Show HN: " + d.name + " – " + d.tagline,
      "",
      "URL:",
      repoUrl,
      "",
      "FIRST COMMENT (POST IMMEDIATELY AFTER SUBMITTING):",
      "Hey HN — I built " + d.name + " in " + d.language + " (" + d.license + ") for " + d.audience + ".",
      "",
      "The itch I was scratching: existing options felt heavy for small teams and solo developers who just want a fast, inspectable workflow without signing up for another dashboard.",
      "",
      "What it currently does:",
      features.map(function (f) { return "- " + f; }).join("\n"),
      "",
      "Quickstart:",
      "  " + d.install,
      "",
      "Technical tradeoffs: I kept the core dependency footprint small so it runs cleanly locally and in CI, even if that means fewer magic integrations on day one.",
      "",
      "Would love critical feedback on the ergonomics, edge cases, and what's missing before you'd use this in production."
    ].join("\n");
  }

  function buildProductHunt(d) {
    var repoUrl = "https://github.com/" + (d.slug || "owner/repo");
    var features = getFeaturesList(d.features);
    var rawTagline = d.tagline.replace(/\.$/, "");
    var shortTagline = rawTagline.length > 60 ? rawTagline.slice(0, 57) + "..." : rawTagline;

    return [
      "PRODUCT NAME:",
      d.name,
      "",
      "TAGLINE (" + shortTagline.length + "/60 chars):",
      shortTagline,
      "",
      "TOPICS:",
      getTopicsList(d.topics).slice(0, 3).join(", ") || "Developer Tools, Open Source, Productivity",
      "",
      "DESCRIPTION:",
      d.name + " helps " + d.audience + " ship faster. " + d.tagline + " Open-source under " + d.license + " and ready via `" + d.install + "`.",
      "",
      "MAKER FIRST COMMENT:",
      "Hey Product Hunt! 👋",
      "",
      "I'm the maker of " + d.name + ". I built this because " + d.audience + " shouldn't have to wrestle with complex setup before shipping.",
      "",
      "Highlights:",
      features.map(function (f) { return "✅ " + f; }).join("\n"),
      "",
      "GitHub repo: " + repoUrl,
      "Try it in 10 seconds: `" + d.install + "`",
      "",
      "I'll be in the comments all day — tell me what you're building and what feature you want next!"
    ].join("\n");
  }

  function buildReddit(d) {
    var repoUrl = "https://github.com/" + (d.slug || "owner/repo");
    var features = getFeaturesList(d.features);

    return [
      "SUBREDDIT: r/SideProject (also great for r/programming or language-specific subs)",
      "",
      "TITLE:",
      "I built an open-source " + d.language + " tool called " + d.name + ": " + d.tagline,
      "",
      "BODY:",
      "Hey everyone,",
      "",
      "Over the last few weeks I kept running into the same bottleneck for " + d.audience + ", so I decided to build and open-source **" + d.name + "** (" + d.license + ").",
      "",
      "**What it does:**",
      d.tagline,
      "",
      "**Key features so far:**",
      features.map(function (f) { return "* " + f; }).join("\n"),
      "",
      "**How to try it:**",
      "```bash",
      d.install,
      "```",
      "",
      "**GitHub:** " + repoUrl,
      "",
      "**TL;DR:** Lightweight, " + d.license + "-licensed " + d.language + " project solving a real workflow headache. Would genuinely appreciate brutal honesty on the docs and DX!"
    ].join("\n");
  }

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    var words = text.split(/\s+/);
    var line = "";
    var lines = [];
    for (var i = 0; i < words.length; i++) {
      var testLine = line ? line + " " + words[i] : words[i];
      if (ctx.measureText(testLine).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = testLine;
      }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = lines[maxLines - 1].replace(/\s+\S*$/, "") + "...";
    }
    for (var j = 0; j < lines.length; j++) {
      ctx.fillText(lines[j], x, y + j * lineHeight);
    }
    return lines.length * lineHeight;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderOgCanvas(d) {
    var canvas = $("og-canvas");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    var w = canvas.width;
    var h = canvas.height;
    var theme = THEMES[d.accent] || THEMES.emerald;

    // Background gradient
    var grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, theme.bg1);
    grad.addColorStop(1, theme.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Ambient glow
    var glow = ctx.createRadialGradient(w * 0.85, h * 0.2, 40, w * 0.85, h * 0.2, 460);
    glow.addColorStop(0, theme.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1;
    for (var gx = 0; gx < w; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (var gy = 0; gy < h; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Card border frame
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 36, 36, w - 72, h - 72, 24);
    ctx.stroke();

    // Repo slug pill
    var slugText = "github.com/" + (d.slug || "owner/repo");
    ctx.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    var slugWidth = Math.min(ctx.measureText(slugText).width + 44, 720);
    ctx.fillStyle = theme.pill;
    drawRoundedRect(ctx, 84, 88, slugWidth, 46, 23);
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#e2f8f0";
    ctx.fillText(slugText, 106, 118);

    // Stars badge top-right
    var starsLabel = "★ " + formatStars(d.stars) + " stars";
    ctx.font = "700 22px Inter, system-ui, sans-serif";
    var starsW = ctx.measureText(starsLabel).width + 40;
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    drawRoundedRect(ctx, w - 84 - starsW, 88, starsW, 46, 23);
    ctx.fill();
    ctx.fillStyle = "#fde68a";
    ctx.fillText(starsLabel, w - 64 - starsW, 118);

    // Project Title
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 72px Inter, system-ui, sans-serif";
    var titleText = d.name.length > 22 ? d.name.slice(0, 21) + "…" : d.name;
    ctx.fillText(titleText, 84, 240);

    // Tagline
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "400 32px Inter, system-ui, sans-serif";
    wrapCanvasText(ctx, d.tagline, 84, 305, w - 180, 46, 3);

    // Bottom pills: Language, License, Install command
    var chips = [d.language || "Code", (d.license || "MIT") + " License"];
    var topics = getTopicsList(d.topics).slice(0, 2);
    for (var i = 0; i < topics.length; i++) {
      chips.push("#" + topics[i]);
    }

    var cx = 84;
    var cy = 492;
    ctx.font = "600 20px Inter, system-ui, sans-serif";
    for (var c = 0; c < chips.length; c++) {
      var label = chips[c];
      var cw = ctx.measureText(label).width + 32;
      if (cx + cw > w - 84) break;
      ctx.fillStyle = c === 0 ? theme.accent : "rgba(255, 255, 255, 0.08)";
      drawRoundedRect(ctx, cx, cy, cw, 40, 10);
      ctx.fill();
      ctx.fillStyle = c === 0 ? "#04120c" : "#e2e8f0";
      ctx.fillText(label, cx + 16, cy + 27);
      cx += cw + 12;
    }

    // Bottom bar install command
    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("$ " + d.install, 84, 566);
  }

  function renderAll() {
    readStateFromInputs();
    var d = state.data;

    $("output-readme").textContent = buildReadme(d);

    var x = buildXThread(d);
    $("output-x-opener").textContent = x.opener;
    var xContainer = $("x-pro-content");
    xContainer.innerHTML = "";
    x.rest.forEach(function (tweetText, idx) {
      var card = document.createElement("article");
      card.className = "tweet-card";
      var head = document.createElement("div");
      head.className = "tweet-header";
      head.textContent = (idx + 2) + " / 6";
      var body = document.createElement("pre");
      body.className = "tweet-body";
      body.textContent = tweetText;
      card.appendChild(head);
      card.appendChild(body);
      xContainer.appendChild(card);
    });

    $("output-hn").textContent = buildShowHN(d);
    $("output-ph").textContent = buildProductHunt(d);
    $("output-reddit").textContent = buildReddit(d);

    renderOgCanvas(d);
  }

  function setFetchStatus(msg, tone) {
    var el = $("fetch-status");
    el.textContent = msg;
    el.className = "fetch-status" + (tone ? " " + tone : "");
  }

  function fetchRepo(rawUrl) {
    var slug = parseRepoSlug(rawUrl);
    if (!slug) {
      setFetchStatus("Enter a valid GitHub repo like https://github.com/owner/repo or owner/repo.", "warn");
      return;
    }

    setFetchStatus("Fetching metadata from api.github.com/repos/" + slug + "...", "");
    $("btn-fetch-repo").disabled = true;

    fetch("https://api.github.com/repos/" + slug, {
      headers: { Accept: "application/vnd.github+json" }
    })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (repo) {
        var name = repo.name || slug.split("/")[1];
        var lang = repo.language || "TypeScript";
        var lic = (repo.license && repo.license.spdx_id && repo.license.spdx_id !== "NOASSERTION")
          ? repo.license.spdx_id
          : "MIT";
        var topics = Array.isArray(repo.topics) && repo.topics.length
          ? repo.topics.slice(0, 6).join(", ")
          : lang.toLowerCase() + ", open-source, developer-tools";

        var installCmd = lang.toLowerCase().indexOf("python") !== -1
          ? "pip install " + name.toLowerCase()
          : lang.toLowerCase().indexOf("rust") !== -1
            ? "cargo install " + name.toLowerCase()
            : "npm install " + name.toLowerCase();

        state.data.name = name;
        state.data.slug = repo.full_name || slug;
        state.data.tagline = repo.description || ("Open-source " + lang + " project built for modern workflows.");
        state.data.language = lang;
        state.data.license = lic;
        state.data.stars = repo.stargazers_count || 0;
        state.data.topics = topics;
        state.data.install = installCmd;
        state.data.features = [
          "Built with " + lang + " and actively maintained on GitHub",
          "Clean " + lic + "-licensed codebase ready for self-hosting or extension",
          repo.homepage ? "Live documentation and demo at " + repo.homepage : "Fast local setup with zero vendor lock-in"
        ].join("\n");

        syncInputsFromState();
        renderAll();
        setFetchStatus("Loaded live metadata for " + state.data.slug + " (" + formatStars(state.data.stars) + " stars).", "ok");
      })
      .catch(function (err) {
        // Graceful fallback when rate-limited or offline
        var repoName = slug.split("/")[1] || "Project";
        state.data.slug = slug;
        state.data.name = repoName.charAt(0).toUpperCase() + repoName.slice(1);
        syncInputsFromState();
        renderAll();
        setFetchStatus(
          "GitHub API unavailable (" + err.message + "). Switched to editable fallback for " + slug + " — tweak any fields below.",
          "warn"
        );
      })
      .finally(function () {
        $("btn-fetch-repo").disabled = false;
      });
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast("Copied " + label + " to clipboard!");
      }).catch(function () {
        fallbackCopy(text, label);
      });
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    var ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast("Copied " + label + " to clipboard!");
    } catch (e) {
      showToast("Copy failed — select text manually.");
    }
    document.body.removeChild(ta);
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function updateProUI() {
    document.body.classList.toggle("is-pro", state.isPro);
    var pill = $("pro-status-pill");
    var unlockBtn = $("btn-open-pro");
    if (state.isPro) {
      pill.textContent = "Pro Unlocked";
      pill.className = "status-pill status-pro";
      unlockBtn.textContent = "Pro Active";
    } else {
      pill.textContent = "Free Tier";
      pill.className = "status-pill status-free";
      unlockBtn.textContent = "Unlock Pro ($" + CFG.priceUsd + ")";
    }
  }

  function openProModal() {
    $("pro-modal").hidden = false;
    $("license-feedback").textContent = "";
  }

  function closeProModal() {
    $("pro-modal").hidden = true;
  }

  function requirePro(callback) {
    if (state.isPro) {
      callback();
    } else {
      openProModal();
    }
  }

  function buildFullBundleMarkdown(d) {
    var x = buildXThread(d);
    return [
      "# Launch Kit Bundle — " + d.name + " (" + d.slug + ")",
      "",
      "---",
      "",
      "## 1. README.md",
      "",
      buildReadme(d),
      "",
      "---",
      "",
      "## 2. X / Twitter Launch Thread",
      "",
      x.opener,
      "",
      x.rest.join("\n\n"),
      "",
      "---",
      "",
      "## 3. Show HN Pitch",
      "",
      buildShowHN(d),
      "",
      "---",
      "",
      "## 4. Product Hunt Kit",
      "",
      buildProductHunt(d),
      "",
      "---",
      "",
      "## 5. Reddit r/SideProject Post",
      "",
      buildReddit(d)
    ].join("\n");
  }

  function initConfigBindings() {
    var sats = Number(CFG.lightningAmountSats || 25000);
    $("ln-address").textContent = CFG.lightningAddress;
    $("ln-sats").textContent = sats.toLocaleString() + " sats";
    var btcPayLink = $("link-btc-pay");
    var hasBtcpay = CFG.btcpayOrLnbitsUrl && !CFG.btcpayOrLnbitsUrl.includes("REPLACE_WITH") && CFG.btcpayOrLnbitsUrl !== "#";
    btcPayLink.textContent = "Pay " + sats.toLocaleString() + " sats via Bitcoin / BTCPay (Zero-KYC)";
    btcPayLink.href = hasBtcpay
      ? CFG.btcpayOrLnbitsUrl
      : "bitcoin:" + (CFG.btcAddress || "") + "?amount=" + (CFG.btcAmount || "0.00025") + "&label=" + encodeURIComponent("RepoLaunchKit Pro");

    try {
      state.isPro = localStorage.getItem(CFG.storageKey) === "true";
    } catch (e) {
      state.isPro = false;
    }
    updateProUI();
  }

  function initEvents() {
    $("repo-fetch-form").addEventListener("submit", function (e) {
      e.preventDefault();
      fetchRepo($("repo-url").value);
    });

    document.querySelectorAll(".chip[data-repo]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var repo = chip.getAttribute("data-repo");
        $("repo-url").value = "https://github.com/" + repo;
        fetchRepo(repo);
      });
    });

    $("btn-load-demo").addEventListener("click", function () {
      state.data = Object.assign({}, DEMO_DATA);
      $("repo-url").value = "https://github.com/" + DEMO_DATA.slug;
      syncInputsFromState();
      renderAll();
      setFetchStatus("Loaded built-in demo repository.", "ok");
    });

    [
      "input-name", "input-slug", "input-tagline", "input-language",
      "input-license", "input-stars", "input-accent", "input-topics",
      "input-install", "input-features", "input-audience"
    ].forEach(function (id) {
      $(id).addEventListener("input", renderAll);
      $(id).addEventListener("change", renderAll);
    });

    document.querySelectorAll(".tab[data-tab]").forEach(function (tabBtn) {
      tabBtn.addEventListener("click", function () {
        var target = tabBtn.getAttribute("data-tab");
        state.activeTab = target;
        document.querySelectorAll(".tab").forEach(function (b) {
          var active = b === tabBtn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        document.querySelectorAll(".tab-panel").forEach(function (panel) {
          panel.classList.toggle("active", panel.id === "tab-" + target);
        });
      });
    });

    $("btn-copy-readme").addEventListener("click", function () {
      copyText($("output-readme").textContent, "README.md");
    });

    $("btn-dl-readme").addEventListener("click", function () {
      downloadFile("README.md", $("output-readme").textContent, "text/markdown;charset=utf-8");
      showToast("Downloaded README.md!");
    });

    $("btn-dl-og").addEventListener("click", function () {
      requirePro(function () {
        var canvas = $("og-canvas");
        var dataUrl = canvas.toDataURL("image/png");
        var a = document.createElement("a");
        a.href = dataUrl;
        a.download = (state.data.name || "repo").toLowerCase().replace(/[^a-z0-9-]+/g, "-") + "-og-1200x630.png";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showToast("Downloaded 1200x630 OG Card PNG!");
      });
    });

    $("btn-copy-x-opener").addEventListener("click", function () {
      copyText($("output-x-opener").textContent, "X opener tweet");
    });

    $("btn-copy-x-all").addEventListener("click", function () {
      requirePro(function () {
        var x = buildXThread(state.data);
        copyText(x.opener + "\n\n" + x.rest.join("\n\n"), "full X thread");
      });
    });

    $("btn-copy-hn").addEventListener("click", function () {
      requirePro(function () {
        copyText($("output-hn").textContent, "Show HN pitch");
      });
    });

    $("btn-copy-ph").addEventListener("click", function () {
      requirePro(function () {
        copyText($("output-ph").textContent, "Product Hunt kit");
      });
    });

    $("btn-copy-reddit").addEventListener("click", function () {
      requirePro(function () {
        copyText($("output-reddit").textContent, "Reddit post");
      });
    });

    $("btn-download-bundle").addEventListener("click", function () {
      requirePro(function () {
        readStateFromInputs();
        var slugName = (state.data.name || "repo").toLowerCase().replace(/[^a-z0-9-]+/g, "-");
        downloadFile(slugName + "-launch-kit.md", buildFullBundleMarkdown(state.data), "text/markdown;charset=utf-8");
        showToast("Downloaded full .md Launch Kit bundle!");
      });
    });

    $("btn-open-pro").addEventListener("click", openProModal);
    document.querySelectorAll(".js-open-pro").forEach(function (btn) {
      btn.addEventListener("click", openProModal);
    });

    document.querySelectorAll("[data-close-modal]").forEach(function (el) {
      el.addEventListener("click", closeProModal);
    });

    $("btn-copy-ln").addEventListener("click", function () {
      copyText(CFG.lightningAddress, "Lightning address");
    });

    $("license-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var code = $("input-license-key").value.trim().toUpperCase();
      var feedback = $("license-feedback");
      var expectedDemo = (CFG.demoUnlockCode || "GOLDRUSH-DEMO").toUpperCase();

      if (code === expectedDemo || /^RLK-[A-Z0-9]{4,}-[A-Z0-9]{4,}$/.test(code)) {
        state.isPro = true;
        try {
          localStorage.setItem(CFG.storageKey, "true");
        } catch (err) {
          // Ignore storage error
        }
        updateProUI();
        feedback.textContent = "Pro unlocked! All exports and launch templates are now active.";
        feedback.className = "license-feedback ok";
        showToast("Pro unlocked!");
        setTimeout(closeProModal, 700);
      } else {
        feedback.textContent = "Invalid key. Use your purchase key or test with " + expectedDemo + ".";
        feedback.className = "license-feedback err";
      }
    });
  }

  initConfigBindings();
  syncInputsFromState();
  renderAll();
  initEvents();
})();
