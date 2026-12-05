(() => {
  "use strict";

  const CFG = window.ONE_BTC_CONFIG || {
    GRID_SIZE: 100,
    SATS_PER_TILE: 10000,
    SITE_NAME: "The 1 BTC Grid",
    SITE_URL: "https://1btcgrid.example.com",
    X_HANDLE: "@goldrush_btc",
    BTC_ADDRESS: "bc1q_REPLACE_WITH_YOUR_SELF_CUSTODY_BTC_ADDRESS",
    LIGHTNING_ADDRESS: "you@phoenixwallet.me",
    BTCPAY_OR_LNBITS_URL: "#",
  };

  const GRID = CFG.GRID_SIZE || 100;
  const SATS_PER_TILE = CFG.SATS_PER_TILE || 10000;
  const TOTAL_TILES = GRID * GRID;
  const LOGICAL_PX = 1000;
  const CELL_PX = LOGICAL_PX / GRID;

  const canvas = document.getElementById("btcGridCanvas");
  const ctx = canvas.getContext("2d");
  const tooltip = document.getElementById("gridTooltip");
  const ttTitle = document.getElementById("ttTitle");
  const ttTagline = document.getElementById("ttTagline");
  const ttMeta = document.getElementById("ttMeta");
  const cursorCoordsEl = document.getElementById("cursorCoords");

  const hudTilesClaimed = document.getElementById("hudTilesClaimed");
  const hudBtcStacked = document.getElementById("hudBtcStacked");
  const hudSatsCounter = document.getElementById("hudSatsCounter");
  const hudPercent = document.getElementById("hudPercent");
  const hudProgressFill = document.getElementById("hudProgressFill");

  const inputX = document.getElementById("inputX");
  const inputY = document.getElementById("inputY");
  const inputW = document.getElementById("inputW");
  const inputH = document.getElementById("inputH");
  const inputOwner = document.getElementById("inputOwner");
  const inputTagline = document.getElementById("inputTagline");
  const inputUrl = document.getElementById("inputUrl");
  const inputColor = document.getElementById("inputColor");
  const inputTextColor = document.getElementById("inputTextColor");
  const inputImageUrl = document.getElementById("inputImageUrl");

  const quoteCoords = document.getElementById("quoteCoords");
  const quoteSats = document.getElementById("quoteSats");
  const quoteBtc = document.getElementById("quoteBtc");
  const selectionStatus = document.getElementById("selectionStatus");

  const openCheckoutBtn = document.getElementById("openCheckoutBtn");
  const jumpClaimBtn = document.getElementById("jumpClaimBtn");
  const copyViralBtn = document.getElementById("copyViralBtn");

  const checkoutModal = document.getElementById("checkoutModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const modalCoords = document.getElementById("modalCoords");
  const modalAmount = document.getElementById("modalAmount");
  const claimMemo = document.getElementById("claimMemo");
  const copyMemoBtn = document.getElementById("copyMemoBtn");
  const copyLnBtn = document.getElementById("copyLnBtn");
  const btcPayLink = document.getElementById("btcPayLink");
  const onchainPayLink = document.getElementById("onchainPayLink");
  const modalEndpointsNote = document.getElementById("modalEndpointsNote");

  let claimedTiles = [];
  const imageCache = new Map();

  let selection = { x: 2, y: 2, w: 4, h: 4 };
  let isDragging = false;
  let dragStart = null;
  let dragMoved = false;

  function formatBtc(sats) {
    return (sats / 100_000_000).toFixed(8);
  }

  function formatNumber(n) {
    return n.toLocaleString("en-US");
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function rectsOverlap(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  function hasCollision(rect) {
    if (
      rect.x < 0 ||
      rect.y < 0 ||
      rect.w < 1 ||
      rect.h < 1 ||
      rect.x + rect.w > GRID ||
      rect.y + rect.h > GRID
    ) {
      return true;
    }
    return claimedTiles.some((tile) => rectsOverlap(rect, tile));
  }

  function findTileAt(gx, gy) {
    for (let i = claimedTiles.length - 1; i >= 0; i -= 1) {
      const t = claimedTiles[i];
      if (gx >= t.x && gx < t.x + t.w && gy >= t.y && gy < t.y + t.h) {
        return t;
      }
    }
    return null;
  }

  function loadImage(url) {
    if (!url) return null;
    if (imageCache.has(url)) {
      return imageCache.get(url);
    }
    const entry = { img: new Image(), loaded: false, error: false };
    entry.img.crossOrigin = "anonymous";
    entry.img.onload = () => {
      entry.loaded = true;
      render();
    };
    entry.img.onerror = () => {
      entry.error = true;
    };
    entry.img.src = url;
    imageCache.set(url, entry);
    return entry;
  }

  function setupCanvasResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL_PX * dpr;
    canvas.height = LOGICAL_PX * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawBlock(block, isPreview = false, collision = false) {
    const px = block.x * CELL_PX;
    const py = block.y * CELL_PX;
    const pw = block.w * CELL_PX;
    const ph = block.h * CELL_PX;

    ctx.save();
    if (isPreview) {
      ctx.globalAlpha = collision ? 0.5 : 0.88;
    }

    ctx.fillStyle = collision ? "#7f1d1d" : block.color || "#f7931a";
    ctx.fillRect(px, py, pw, ph);

    if (block.imageUrl) {
      const cached = loadImage(block.imageUrl);
      if (cached && cached.loaded && !cached.error) {
        ctx.drawImage(cached.img, px, py, pw, ph);
      }
    }

    if (pw >= 24 && ph >= 18) {
      const label = (block.owner || (isPreview ? "YOUR BRAND" : "")).trim();
      if (label) {
        ctx.fillStyle = collision ? "#fecaca" : block.textColor || "#07090e";
        const fontSize = clamp(Math.floor(Math.min(ph * 0.34, pw / Math.max(label.length * 0.62, 1))), 8, 22);
        ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.save();
        ctx.beginPath();
        ctx.rect(px + 2, py + 2, pw - 4, ph - 4);
        ctx.clip();
        ctx.fillText(label, px + pw / 2, py + ph / 2);
        ctx.restore();
      }
    }

    ctx.strokeStyle = isPreview
      ? collision
        ? "#ef4444"
        : "#fbbf24"
      : "rgba(255,255,255,0.28)";
    ctx.lineWidth = isPreview ? 2 : 1;
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, LOGICAL_PX, LOGICAL_PX);

    // Background
    ctx.fillStyle = "#06080d";
    ctx.fillRect(0, 0, LOGICAL_PX, LOGICAL_PX);

    // Subtle 100x100 grid lines + 10x10 sector accents
    for (let i = 0; i <= GRID; i += 1) {
      const pos = i * CELL_PX;
      ctx.strokeStyle = i % 10 === 0 ? "rgba(247, 147, 26, 0.16)" : "rgba(148, 163, 184, 0.08)";
      ctx.lineWidth = i % 10 === 0 ? 1 : 0.6;

      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, LOGICAL_PX);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(LOGICAL_PX, pos);
      ctx.stroke();
    }

    // Claimed tiles
    for (const tile of claimedTiles) {
      drawBlock(tile, false, false);
    }

    // Live preview selection
    const previewBlock = {
      x: selection.x,
      y: selection.y,
      w: selection.w,
      h: selection.h,
      owner: inputOwner.value || "YOUR BRAND",
      color: inputColor.value,
      textColor: inputTextColor.value,
      imageUrl: inputImageUrl.value.trim(),
    };
    const collision = hasCollision(selection);
    drawBlock(previewBlock, true, collision);
  }

  function updateHud() {
    let claimedCount = 0;
    for (const t of claimedTiles) {
      claimedCount += t.w * t.h;
    }
    const sats = claimedCount * SATS_PER_TILE;
    const pct = (claimedCount / TOTAL_TILES) * 100;

    hudTilesClaimed.textContent = `${formatNumber(claimedCount)} / ${formatNumber(TOTAL_TILES)}`;
    hudBtcStacked.textContent = `${formatBtc(sats)} / 1.00000000 BTC`;
    hudSatsCounter.textContent = `${formatNumber(sats)} sats`;
    hudPercent.textContent = `${pct.toFixed(2)}% Complete`;
    hudProgressFill.style.width = `${Math.min(pct, 100)}%`;
  }

  function updateQuoteUI() {
    const count = selection.w * selection.h;
    const sats = count * SATS_PER_TILE;
    const collision = hasCollision(selection);

    quoteCoords.textContent = `(${selection.x}, ${selection.y}) • ${selection.w}×${selection.h} (${formatNumber(count)} tiles)`;
    quoteSats.textContent = `${formatNumber(sats)} sats`;
    quoteBtc.textContent = `${formatBtc(sats)} BTC`;

    if (collision) {
      selectionStatus.className = "status-msg error";
      selectionStatus.textContent = "Overlap or out-of-bounds detected. Choose open tiles.";
      openCheckoutBtn.disabled = true;
    } else {
      selectionStatus.className = "status-msg ok";
      selectionStatus.textContent = "Block is open and ready to claim.";
      openCheckoutBtn.disabled = false;
    }

    inputX.value = selection.x;
    inputY.value = selection.y;
    inputW.value = selection.w;
    inputH.value = selection.h;
    render();
  }

  function syncSelectionFromInputs() {
    const x = clamp(parseInt(inputX.value, 10) || 0, 0, GRID - 1);
    const y = clamp(parseInt(inputY.value, 10) || 0, 0, GRID - 1);
    const w = clamp(parseInt(inputW.value, 10) || 1, 1, GRID - x);
    const h = clamp(parseInt(inputH.value, 10) || 1, 1, GRID - y);
    selection = { x, y, w, h };
    updateQuoteUI();
  }

  function eventToGridCoords(evt) {
    const rect = canvas.getBoundingClientRect();
    const relX = clamp((evt.clientX - rect.left) / rect.width, 0, 0.9999);
    const relY = clamp((evt.clientY - rect.top) / rect.height, 0, 0.9999);
    return {
      gx: Math.floor(relX * GRID),
      gy: Math.floor(relY * GRID),
      offsetX: evt.clientX - rect.left,
      offsetY: evt.clientY - rect.top,
    };
  }

  function showTooltip(tile, offsetX, offsetY) {
    if (!tile) {
      tooltip.style.display = "none";
      return;
    }
    ttTitle.textContent = tile.owner || "Claimed Block";
    ttTagline.textContent = tile.tagline || tile.url || "Permanent BTC Grid Block";
    ttMeta.textContent = `(${tile.x}, ${tile.y}) • ${tile.w}×${tile.h} • Click to open`;
    tooltip.style.display = "block";

    const stageRect = canvas.getBoundingClientRect();
    const left = Math.min(offsetX + 14, stageRect.width - 270);
    const top = Math.min(offsetY + 14, stageRect.height - 95);
    tooltip.style.left = `${Math.max(8, left)}px`;
    tooltip.style.top = `${Math.max(8, top)}px`;
  }

  canvas.addEventListener("pointerdown", (evt) => {
    const { gx, gy } = eventToGridCoords(evt);
    isDragging = true;
    dragMoved = false;
    dragStart = { gx, gy };
    canvas.setPointerCapture(evt.pointerId);
  });

  canvas.addEventListener("pointermove", (evt) => {
    const { gx, gy, offsetX, offsetY } = eventToGridCoords(evt);
    cursorCoordsEl.textContent = `Cursor: (${gx}, ${gy})`;

    if (isDragging && dragStart) {
      if (gx !== dragStart.gx || gy !== dragStart.gy) {
        dragMoved = true;
      }
      const x = Math.min(dragStart.gx, gx);
      const y = Math.min(dragStart.gy, gy);
      const w = Math.abs(gx - dragStart.gx) + 1;
      const h = Math.abs(gy - dragStart.gy) + 1;
      selection = { x, y, w, h };
      updateQuoteUI();
      tooltip.style.display = "none";
      return;
    }

    const hovered = findTileAt(gx, gy);
    canvas.style.cursor = hovered ? "pointer" : "crosshair";
    showTooltip(hovered, offsetX, offsetY);
  });

  canvas.addEventListener("pointerup", (evt) => {
    const { gx, gy } = eventToGridCoords(evt);
    if (isDragging && !dragMoved) {
      const clickedTile = findTileAt(gx, gy);
      if (clickedTile && clickedTile.url) {
        window.open(clickedTile.url, "_blank", "noopener,noreferrer");
      } else {
        selection = { x: gx, y: gy, w: 1, h: 1 };
        updateQuoteUI();
      }
    }
    isDragging = false;
    dragStart = null;
  });

  canvas.addEventListener("pointerleave", () => {
    tooltip.style.display = "none";
  });

  [inputX, inputY, inputW, inputH].forEach((el) => {
    el.addEventListener("input", syncSelectionFromInputs);
  });

  [inputOwner, inputTagline, inputUrl, inputColor, inputTextColor, inputImageUrl].forEach((el) => {
    el.addEventListener("input", render);
  });

  function buildPayload() {
    return {
      id: `tile-${selection.x}-${selection.y}-${Date.now()}`,
      x: selection.x,
      y: selection.y,
      w: selection.w,
      h: selection.h,
      owner: (inputOwner.value || "Unnamed Builder").trim(),
      tagline: (inputTagline.value || "").trim(),
      url: (inputUrl.value || "https://example.com").trim(),
      color: inputColor.value,
      textColor: inputTextColor.value,
      imageUrl: inputImageUrl.value.trim(),
    };
  }

  let activeClaimRequestId = 0;

  async function openCheckoutModal() {
    if (hasCollision(selection)) {
      return;
    }
    const requestId = ++activeClaimRequestId;
    const count = selection.w * selection.h;
    const sats = count * SATS_PER_TILE;
    const btc = formatBtc(sats);
    const payload = buildPayload();
    const baseEndpointsText = `Lightning: ${CFG.LIGHTNING_ADDRESS} • On-chain: ${CFG.BTC_ADDRESS}`;

    modalCoords.textContent = `(${selection.x}, ${selection.y}) • ${selection.w}×${selection.h} (${formatNumber(count)} tiles)`;
    modalAmount.textContent = `${formatNumber(sats)} sats (${btc} BTC)`;
    claimMemo.value =
      `1BTCGRID CLAIM (${selection.x},${selection.y}) ${selection.w}x${selection.h} | ${sats} sats\n` +
      JSON.stringify(payload);

    const hasHostedBtc =
      CFG.BTCPAY_OR_LNBITS_URL &&
      !CFG.BTCPAY_OR_LNBITS_URL.includes("REPLACE_WITH") &&
      CFG.BTCPAY_OR_LNBITS_URL !== "#";

    const onchainUri = `bitcoin:${CFG.BTC_ADDRESS}?amount=${btc}&label=${encodeURIComponent(
      `1BTCGrid (${selection.x},${selection.y}) ${selection.w}x${selection.h}`
    )}`;

    if (hasHostedBtc) {
      btcPayLink.href = CFG.BTCPAY_OR_LNBITS_URL;
    } else {
      btcPayLink.href = onchainUri;
    }

    onchainPayLink.href = onchainUri;
    modalEndpointsNote.textContent = baseEndpointsText;
    checkoutModal.classList.add("open");

    try {
      const res = await fetch("/api/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (requestId !== activeClaimRequestId) {
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data && data.claimId) {
          const claimSats = typeof data.sats === "number" ? data.sats : sats;
          const claimBtc = data.btc || btc;
          claimMemo.value =
            `1BTCGRID CLAIM (${selection.x},${selection.y}) ${selection.w}x${selection.h} | ${claimSats} sats | Claim ID: ${data.claimId}\n` +
            JSON.stringify({ ...payload, claimId: data.claimId });
          const onchainClaimUri = `bitcoin:${CFG.BTC_ADDRESS}?amount=${claimBtc}&label=${encodeURIComponent(
            `1BTCGrid ${data.claimId} (${selection.x},${selection.y}) ${selection.w}x${selection.h}`
          )}`;
          if (!hasHostedBtc) {
            btcPayLink.href = onchainClaimUri;
          }
          onchainPayLink.href = onchainClaimUri;
          modalEndpointsNote.textContent = `Pending Claim ID: ${data.claimId} (reserved 60m) • ${baseEndpointsText}`;
        }
      } else if (res.status === 409) {
        modalEndpointsNote.textContent = "This block was just claimed on the server. Close and select another open block.";
        const tilesRes = await fetch("/api/tiles", { cache: "no-store" });
        if (tilesRes.ok) {
          const latestTiles = await tilesRes.json();
          if (Array.isArray(latestTiles)) {
            claimedTiles = latestTiles;
            updateHud();
            updateQuoteUI();
          }
        }
      }
    } catch {
      // Static / client-only fallback: keep client-generated memo and links.
    }
  }

  openCheckoutBtn.addEventListener("click", openCheckoutModal);
  closeModalBtn.addEventListener("click", () => checkoutModal.classList.remove("open"));
  checkoutModal.addEventListener("click", (evt) => {
    if (evt.target === checkoutModal) {
      checkoutModal.classList.remove("open");
    }
  });

  jumpClaimBtn.addEventListener("click", () => {
    document.getElementById("claimPanel").scrollIntoView({ behavior: "smooth" });
    inputOwner.focus();
  });

  copyMemoBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(claimMemo.value);
      copyMemoBtn.textContent = "Copied!";
      setTimeout(() => {
        copyMemoBtn.textContent = "Copy Memo & JSON";
      }, 1600);
    } catch {
      claimMemo.select();
    }
  });

  copyLnBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(CFG.LIGHTNING_ADDRESS);
      copyLnBtn.textContent = "Copied LN!";
      setTimeout(() => {
        copyLnBtn.textContent = "Copy Lightning Address";
      }, 1600);
    } catch {
      // ignore clipboard errors
    }
  });

  copyViralBtn.addEventListener("click", async () => {
    let claimedCount = 0;
    for (const t of claimedTiles) claimedCount += t.w * t.h;
    const btc = formatBtc(claimedCount * SATS_PER_TILE);
    const post =
      `In 2005 a student sold 1,000,000 pixels for $1 each.\n\n` +
      `Today: ${CFG.SITE_NAME} — 10,000 permanent tiles × 10,000 sats = 1.00000000 BTC.\n` +
      `Live progress: ${formatNumber(claimedCount)} / 10,000 tiles (${btc} BTC).\n\n` +
      `Claim your block before it fills: ${CFG.SITE_URL}`;
    try {
      await navigator.clipboard.writeText(post);
      copyViralBtn.textContent = "Copied Post!";
      setTimeout(() => {
        copyViralBtn.textContent = "Copy Viral X Post";
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  });

  async function init() {
    setupCanvasResolution();
    claimedTiles = [];
    let loadedFromApi = false;

    try {
      const apiRes = await fetch("/api/tiles", { cache: "no-store" });
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (Array.isArray(apiData)) {
          claimedTiles = apiData;
          loadedFromApi = true;
        }
      }
    } catch {
      // Fall back to static data/tiles.json below.
    }

    if (!loadedFromApi) {
      try {
        const res = await fetch("data/tiles.json", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            claimedTiles = data;
          }
        }
      } catch {
        claimedTiles = [];
      }
    }

    updateHud();
    updateQuoteUI();
  }

  window.addEventListener("resize", () => {
    setupCanvasResolution();
    render();
  });

  init();
})();
