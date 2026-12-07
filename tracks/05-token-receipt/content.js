(() => {
  "use strict";

  const RATES_PER_1M = {
    "chatgpt.com": { model: "GPT-5 / o3", input: 5.0, output: 15.0 },
    "claude.ai": { model: "Claude Sonnet/Opus", input: 3.0, output: 15.0 },
    "chat.deepseek.com": { model: "DeepSeek-R1/V3", input: 0.55, output: 2.19 },
    "gemini.google.com": { model: "Gemini Pro", input: 1.25, output: 10.0 },
  };

  function getHostConfig() {
    return RATES_PER_1M[window.location.hostname] || { model: "LLM Chat", input: 3.0, output: 12.0 };
  }

  function estimateChatStats() {
    const main = document.querySelector("main") || document.body;
    const text = (main?.innerText || "").trim();
    const chars = text.length;
    const tokens = Math.max(0, Math.round(chars / 4));
    const turns = Math.max(1, Math.round(tokens / 450));
    const cfg = getHostConfig();
    // Repeated context tax: each turn resends roughly half of prior context
    const effectiveInputTokens = Math.round(tokens * (1 + Math.min(turns, 20) * 0.25));
    const outputTokens = Math.round(tokens * 0.55);
    const estCostUsd = (effectiveInputTokens / 1e6) * cfg.input + (outputTokens / 1e6) * cfg.output;
    const bloatPct = Math.min(99, Math.round((tokens / 128000) * 100));
    return {
      host: window.location.hostname,
      model: cfg.model,
      tokens,
      turns,
      estCostUsd: Number(estCostUsd.toFixed(4)),
      bloatPct,
      updatedAt: new Date().toISOString(),
    };
  }

  let pill = document.getElementById("tokenreceipt-pill");
  if (!pill) {
    pill = document.createElement("button");
    pill.id = "tokenreceipt-pill";
    pill.type = "button";
    pill.title = "TokenReceipt: Click to open AI Burn Receipt generator";
    document.body.appendChild(pill);
  }

  function updatePill() {
    const s = estimateChatStats();
    const dotCls = s.bloatPct >= 60 ? "tr-dot hot" : s.bloatPct >= 25 ? "tr-dot warn" : "tr-dot";
    pill.innerHTML = `<span class="${dotCls}"></span><span>${s.tokens.toLocaleString()} tok · $${s.estCostUsd.toFixed(3)} · ${s.bloatPct}% ctx</span>`;
    try {
      chrome.storage?.local?.set({ tokenreceipt_latest: s });
    } catch {}
  }

  pill.addEventListener("click", () => {
    const s = estimateChatStats();
    const q = new URLSearchParams({
      model: s.model,
      tokens: String(s.tokens),
      turns: String(s.turns),
      cost: s.estCostUsd.toFixed(4),
    });
    window.open(`https://axionaut.github.io/GoldRush/tokenreceipt/?${q.toString()}`, "_blank", "noopener");
  });

  updatePill();
  setInterval(updatePill, 4000);
})();
