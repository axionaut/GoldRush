(() => {
  "use strict";
  let latest = null;
  try {
    chrome.storage?.local?.get(["tokenreceipt_latest"], (res) => {
      latest = res?.tokenreceipt_latest || null;
      if (!latest) return;
      document.getElementById("mModel").textContent = latest.model || "LLM Chat";
      document.getElementById("mTokens").textContent = Number(latest.tokens || 0).toLocaleString();
      document.getElementById("mCost").textContent = `$${Number(latest.estCostUsd || 0).toFixed(4)}`;
      document.getElementById("mBloat").textContent = `${Number(latest.bloatPct || 0)}%`;
    });
  } catch {}

  document.getElementById("openReceiptBtn").addEventListener("click", () => {
    const q = latest
      ? `?model=${encodeURIComponent(latest.model)}&tokens=${latest.tokens}&turns=${latest.turns}&cost=${latest.estCostUsd}`
      : "";
    window.open(`https://axionaut.github.io/GoldRush/tokenreceipt/${q}`, "_blank", "noopener");
  });
})();
