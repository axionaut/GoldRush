(() => {
  "use strict";

  const CFG = window.BOUNTY_RADAR_CONFIG || {};
  const state = {
    hackathons: [],
    bounties: [],
    filter: "all",
    query: "",
    sort: "reward_desc",
    stats: null,
    updatedAtDisplay: "—",
    source: "",
  };

  const els = {
    statPrizePool: document.getElementById("statPrizePool"),
    statPoolBreakdown: document.getElementById("statPoolBreakdown"),
    statLiveCount: document.getElementById("statLiveCount"),
    statCategoryBreakdown: document.getElementById("statCategoryBreakdown"),
    statLastRefreshed: document.getElementById("statLastRefreshed"),
    statFeedSource: document.getElementById("statFeedSource"),

    sponsorBadge: document.getElementById("sponsorBadge"),
    sponsorTitle: document.getElementById("sponsorTitle"),
    sponsorDescription: document.getElementById("sponsorDescription"),
    sponsorLightningBtn: document.getElementById("sponsorLightningBtn"),
    sponsorBtcBtn: document.getElementById("sponsorBtcBtn"),
    sponsorEmailLink: document.getElementById("sponsorEmailLink"),

    searchInput: document.getElementById("searchInput"),
    filterChips: document.getElementById("filterChips"),
    sortSelect: document.getElementById("sortSelect"),
    resultsMeta: document.getElementById("resultsMeta"),
    radarGrid: document.getElementById("radarGrid"),
    emptyState: document.getElementById("emptyState"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),

    countAll: document.getElementById("countAll"),
    countHackathons: document.getElementById("countHackathons"),
    countAlgora: document.getElementById("countAlgora"),
    countCrypto: document.getElementById("countCrypto"),
    countGithub: document.getElementById("countGithub"),

    platformsGrid: document.getElementById("platformsGrid"),

    digestForm: document.getElementById("digestForm"),
    digestEmail: document.getElementById("digestEmail"),
    digestTrack: document.getElementById("digestTrack"),
    digestSubmitBtn: document.getElementById("digestSubmitBtn"),
    digestStatus: document.getElementById("digestStatus"),

    postBountyModal: document.getElementById("postBountyModal"),
    openPostBountyBtn: document.getElementById("openPostBountyBtn"),
    footerPostBtn: document.getElementById("footerPostBtn"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    modalLightningBtn: document.getElementById("modalLightningBtn"),
    modalBtcBtn: document.getElementById("modalBtcBtn"),
    modalEmailBtn: document.getElementById("modalEmailBtn"),
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHttpUrl(url) {
    try {
      const parsed = new URL(String(url || ""), window.location.href);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch (_) {
      // ignore invalid URLs
    }
    return "#";
  }

  function formatUsd(amount) {
    const num = Number(amount) || 0;
    return "$" + Math.round(num).toLocaleString("en-US");
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const target = new Date(dateStr + "T23:59:59Z");
    if (Number.isNaN(target.getTime())) return null;
    const diffMs = target.getTime() - Date.now();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  }

  function initSponsorAndModalLinks() {
    const sponsor = CFG.FEATURED_SPONSOR || {};
    const lightningUrl = safeHttpUrl(CFG.SPONSOR_LIGHTNING_URL);
    const btcAddress = CFG.SPONSOR_BTC_ADDRESS || "";
    const btcAmount = CFG.SPONSOR_PRICE_BTC || "0.0025";
    const btcUri =
      "bitcoin:" +
      encodeURIComponent(btcAddress) +
      "?amount=" +
      encodeURIComponent(btcAmount) +
      "&label=" +
      encodeURIComponent("Bounty Radar Featured Sponsor (1 wk)");
    const sponsorEmail = CFG.SPONSOR_EMAIL || "sponsors@example.com";
    const mailtoHref =
      "mailto:" +
      encodeURIComponent(sponsorEmail) +
      "?subject=" +
      encodeURIComponent("Bounty Radar Featured Sponsor Slot (250k sats/wk)") +
      "&body=" +
      encodeURIComponent(
        "Hi,\n\nI'd like to book the Featured Sponsor slot on Bounty Radar.\n\nProject / Bounty Name:\nTarget URL:\nShort Tagline (max 120 chars):\nPreferred Payment (Lightning 250k sats / On-Chain BTC):\n"
      );

    if (els.sponsorBadge && sponsor.badge) {
      els.sponsorBadge.textContent = sponsor.badge;
    }
    if (els.sponsorTitle && sponsor.title) {
      els.sponsorTitle.textContent = sponsor.title;
    }
    if (els.sponsorDescription && sponsor.description) {
      els.sponsorDescription.textContent = sponsor.description;
    }

    if (els.sponsorLightningBtn) {
      if (sponsor.active && sponsor.targetUrl) {
        els.sponsorLightningBtn.href = safeHttpUrl(sponsor.targetUrl);
        els.sponsorLightningBtn.textContent = sponsor.ctaLabel || "Visit Sponsor";
      } else {
        els.sponsorLightningBtn.href = lightningUrl;
        els.sponsorLightningBtn.textContent =
          sponsor.ctaLabel || "Book via Lightning / BTCPay (250k sats)";
      }
    }
    if (els.sponsorBtcBtn) {
      if (sponsor.active && sponsor.targetUrl) {
        els.sponsorBtcBtn.classList.add("hidden");
      } else {
        els.sponsorBtcBtn.href = btcUri;
        els.sponsorBtcBtn.textContent =
          sponsor.secondaryCtaLabel || "Book On-Chain BTC (0.0025 BTC)";
      }
    }
    if (els.sponsorEmailLink) {
      els.sponsorEmailLink.href = mailtoHref;
    }

    if (els.modalLightningBtn) els.modalLightningBtn.href = lightningUrl;
    if (els.modalBtcBtn) els.modalBtcBtn.href = btcUri;
    if (els.modalEmailBtn) els.modalEmailBtn.href = mailtoHref;
  }

  function renderPlatforms() {
    if (!els.platformsGrid) return;
    const platforms = Array.isArray(CFG.PLATFORMS) ? CFG.PLATFORMS : [];
    els.platformsGrid.innerHTML = platforms
      .map((p) => {
        return `
          <a class="platform-card" href="${escapeHtml(safeHttpUrl(p.url))}" target="_blank" rel="noopener noreferrer">
            <div class="platform-head">
              <strong>${escapeHtml(p.name)}</strong>
              <span class="platform-rail">${escapeHtml(p.rail)}</span>
            </div>
            <p class="platform-desc">${escapeHtml(p.description)}</p>
          </a>
        `;
      })
      .join("");
  }

  function updateStatsBanner() {
    const s = state.stats || {};
    const totalPool = Number(s.total_active_prize_pool_usd) || 235000;
    const hackPool = Number(s.hackathon_pool_usd) || 235000;
    const bountyPool = Number(s.bounty_pool_usd) || 0;
    const liveCount = Number(s.live_bounties_count) || state.bounties.length;
    const hackCount = Number(s.hackathons_count) || state.hackathons.length;

    els.statPrizePool.textContent = formatUsd(totalPool) + "+";
    els.statPoolBreakdown.textContent =
      bountyPool > 0
        ? `${formatUsd(hackPool)} hackathons + ${formatUsd(bountyPool)} live bounties`
        : `${formatUsd(hackPool)} in active hackathon pools`;

    els.statLiveCount.textContent = `${liveCount} open`;
    els.statCategoryBreakdown.textContent = `${hackCount} curated hackathons · ${s.algora_count || 0} Algora · ${s.crypto_count || 0} Crypto`;

    els.statLastRefreshed.textContent = state.updatedAtDisplay || "—";
    els.statFeedSource.textContent =
      state.source === "live_bounties.json"
        ? "Synced from Track 1 scanner"
        : "GitHub Search API live feed";

    const allItems = [...state.hackathons, ...state.bounties];
    els.countAll.textContent = String(allItems.length);
    els.countHackathons.textContent = String(state.hackathons.length);
    els.countAlgora.textContent = String(
      state.bounties.filter((b) => (b.categories || []).includes("algora")).length
    );
    els.countCrypto.textContent = String(
      state.bounties.filter((b) => (b.categories || []).includes("crypto")).length
    );
    els.countGithub.textContent = String(state.bounties.length);
  }

  function matchesFilter(item, filter) {
    if (filter === "all") return true;
    const cats = item.categories || [];
    return cats.includes(filter);
  }

  function matchesQuery(item, q) {
    if (!q) return true;
    const haystack = [
      item.title,
      item.repo,
      item.organizer,
      item.focus,
      item.platform,
      item.reward,
      ...(item.labels || []),
      ...(item.categories || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }

  function sortItems(items, sortMode) {
    const copy = [...items];
    if (sortMode === "recent_desc") {
      copy.sort((a, b) => {
        const da = a.updated || a.deadline || "";
        const db = b.updated || b.deadline || "";
        if (db !== da) return db.localeCompare(da);
        return (b.reward_usd || 0) - (a.reward_usd || 0);
      });
      return copy;
    }
    if (sortMode === "deadline_asc") {
      copy.sort((a, b) => {
        const da = a.deadline || "9999-12-31";
        const db = b.deadline || "9999-12-31";
        if (da !== db) return da.localeCompare(db);
        return (b.reward_usd || 0) - (a.reward_usd || 0);
      });
      return copy;
    }
    // reward_desc (default)
    copy.sort((a, b) => {
      const ra = Number(a.reward_usd) || 0;
      const rb = Number(b.reward_usd) || 0;
      if (rb !== ra) return rb - ra;
      // Keep hackathons ahead of unspecified bounties on tie
      if (a.type !== b.type) return a.type === "hackathon" ? -1 : 1;
      return String(b.updated || "").localeCompare(String(a.updated || ""));
    });
    return copy;
  }

  function renderCard(item) {
    const url = safeHttpUrl(item.url);
    const isHack = item.type === "hackathon";
    const rewardText = item.reward || "Unspecified";
    const isUnspecified = rewardText.toLowerCase() === "unspecified";

    if (isHack) {
      const days = daysUntil(item.deadline);
      const deadlineLabel =
        days === null
          ? item.deadline || "Open"
          : days >= 0
          ? `Due ${item.deadline} (${days}d left)`
          : `Closed (${item.deadline})`;

      return `
        <article class="card is-hackathon">
          <div>
            <div class="card-top">
              <div class="card-badges">
                <span class="pill pill-purple">Hackathon</span>
                <span class="pill pill-outline">${escapeHtml(item.platform || "Devpost")}</span>
              </div>
              <span class="reward-pill">${escapeHtml(rewardText)}</span>
            </div>
            <div class="card-source">${escapeHtml(item.organizer || "Organizer")}</div>
            <h3 class="card-title">
              <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
                ${escapeHtml(item.title)}
              </a>
            </h3>
            <p class="card-focus">${escapeHtml(item.focus || "")}</p>
          </div>
          <div class="card-foot">
            <span>${escapeHtml(deadlineLabel)}</span>
            <a class="card-cta" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
              Register &amp; Rules →
            </a>
          </div>
        </article>
      `;
    }

    const cats = item.categories || [];
    const primaryBadge = cats.includes("algora")
      ? '<span class="pill pill-blue">Algora</span>'
      : cats.includes("crypto")
      ? '<span class="pill pill-btc">Lightning / Crypto</span>'
      : '<span class="pill pill-outline">GitHub Bounty</span>';

    const secondaryCrypto =
      cats.includes("algora") && cats.includes("crypto")
        ? '<span class="pill pill-btc">Crypto</span>'
        : "";

    const labelsHtml = (item.labels || [])
      .slice(0, 3)
      .map((lbl) => `<span class="tag">${escapeHtml(lbl)}</span>`)
      .join("");

    return `
      <article class="card">
        <div>
          <div class="card-top">
            <div class="card-badges">
              ${primaryBadge}
              ${secondaryCrypto}
            </div>
            <span class="reward-pill ${isUnspecified ? "unspecified" : ""}">${escapeHtml(rewardText)}</span>
          </div>
          <div class="card-source">${escapeHtml(item.repo || "github.com")}</div>
          <h3 class="card-title">
            <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
              ${escapeHtml(item.title)}
            </a>
          </h3>
          ${labelsHtml ? `<div class="tag-row">${labelsHtml}</div>` : ""}
        </div>
        <div class="card-foot">
          <span>Updated ${escapeHtml(item.updated || "recently")}</span>
          <a class="card-cta" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
            Open Issue →
          </a>
        </div>
      </article>
    `;
  }

  function renderDirectory() {
    const q = state.query.trim().toLowerCase();
    const combined = [...state.hackathons, ...state.bounties];
    const filtered = combined.filter(
      (item) => matchesFilter(item, state.filter) && matchesQuery(item, q)
    );
    const sorted = sortItems(filtered, state.sort);

    els.resultsMeta.textContent = `Showing ${sorted.length} of ${combined.length} active opportunities`;

    if (sorted.length === 0) {
      els.radarGrid.innerHTML = "";
      els.emptyState.classList.remove("hidden");
      return;
    }

    els.emptyState.classList.add("hidden");
    els.radarGrid.innerHTML = sorted.map(renderCard).join("");
  }

  function setActiveFilter(filterName) {
    state.filter = filterName;
    const chips = els.filterChips.querySelectorAll(".chip");
    chips.forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.filter === filterName);
    });
    renderDirectory();
  }

  function openModal() {
    els.postBountyModal.classList.remove("hidden");
    els.closeModalBtn.focus();
  }

  function closeModal() {
    els.postBountyModal.classList.add("hidden");
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", (e) => {
      state.query = e.target.value;
      renderDirectory();
    });

    els.filterChips.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      setActiveFilter(chip.dataset.filter || "all");
    });

    els.sortSelect.addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderDirectory();
    });

    els.resetFiltersBtn.addEventListener("click", () => {
      state.query = "";
      els.searchInput.value = "";
      setActiveFilter("all");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.postBountyModal.classList.contains("hidden")) {
        closeModal();
        return;
      }
      if (
        e.key === "/" &&
        document.activeElement &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
      ) {
        e.preventDefault();
        els.searchInput.focus();
      }
    });

    els.openPostBountyBtn.addEventListener("click", openModal);
    els.footerPostBtn.addEventListener("click", openModal);
    els.closeModalBtn.addEventListener("click", closeModal);
    els.postBountyModal.addEventListener("click", (e) => {
      if (e.target === els.postBountyModal) closeModal();
    });

    els.digestForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = els.digestEmail.value.trim();
      const track = els.digestTrack.value;
      if (!email) return;

      const endpoint = (CFG.DIGEST_ENDPOINT || "").trim();
      if (endpoint) {
        els.digestSubmitBtn.disabled = true;
        els.digestStatus.textContent = "Subscribing...";
        try {
          const resp = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ email, track, source: "bounty-radar" }),
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          els.digestStatus.textContent = "Subscribed! Check your inbox for the next Daily Bounty Digest.";
          els.digestForm.reset();
        } catch (err) {
          els.digestStatus.textContent =
            "Could not reach signup endpoint — opening email fallback instead.";
          triggerDigestMailto(email, track);
        } finally {
          els.digestSubmitBtn.disabled = false;
        }
        return;
      }

      try {
        localStorage.setItem(
          "bounty_radar_digest_signup",
          JSON.stringify({ email, track, ts: new Date().toISOString() })
        );
      } catch (_) {
        // ignore storage restrictions
      }
      triggerDigestMailto(email, track);
      els.digestStatus.textContent =
        "Saved locally & opened email confirmation draft. (Configure DIGEST_ENDPOINT in config.js for 1-click API signup.)";
    });
  }

  function triggerDigestMailto(email, track) {
    const dest = CFG.DIGEST_FALLBACK_EMAIL || "digest@example.com";
    const subject = `Daily Bounty Digest Signup (${track})`;
    const body = `Please add ${email} to the Daily Bounty Digest.\nTrack preference: ${track}\nSource: Bounty Radar`;
    window.location.href =
      "mailto:" +
      encodeURIComponent(dest) +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent(body);
  }

  async function loadFeed() {
    const dataUrl = CFG.DATA_URL || "data/bounties.json";
    try {
      const resp = await fetch(dataUrl, { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();

      state.hackathons = Array.isArray(payload.hackathons) ? payload.hackathons : [];
      state.bounties = Array.isArray(payload.bounties) ? payload.bounties : [];
      state.stats = payload.stats || null;
      state.updatedAtDisplay = payload.updated_at_display || payload.updated_at || "—";
      state.source = payload.source || "";

      updateStatsBanner();

      const params = new URLSearchParams(window.location.search);
      const initialFilter = (params.get("filter") || "all").toLowerCase();
      const validFilters = ["all", "hackathons", "algora", "crypto", "github"];
      setActiveFilter(validFilters.includes(initialFilter) ? initialFilter : "all");
    } catch (err) {
      els.statLiveCount.textContent = "Offline";
      els.resultsMeta.textContent =
        "Unable to load data/bounties.json. Run build_site.py or serve over HTTP.";
      els.emptyState.classList.remove("hidden");
    }
  }

  function init() {
    initSponsorAndModalLinks();
    renderPlatforms();
    bindEvents();
    loadFeed();
  }

  init();
})();
