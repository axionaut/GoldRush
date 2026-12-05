(function () {
  "use strict";

  var CFG = window.SCOPESHIELD_CONFIG || {
    productName: "ScopeShield",
    priceUsd: 15,
    btcAddress: "bc1q_REPLACE_WITH_YOUR_SELF_CUSTODY_BTC_ADDRESS",
    btcAmount: "0.00020",
    lightningAddress: "you@phoenixwallet.me",
    lightningAmountSats: 20000,
    btcpayOrLnbitsUrl: "",
    demoUnlockCode: "GOLDRUSH-DEMO",
    storageKey: "scopeshield_pro_unlocked_v1"
  };

  function isoToday(offsetDays) {
    var d = new Date(Date.now() + (offsetDays || 0) * 86400000);
    return d.toISOString().slice(0, 10);
  }

  var DEFAULT_STATE = {
    providerName: "Northstar Digital Studio",
    providerEmail: "billing@northstardigital.dev",
    invoiceNum: "SOW-2026-014",
    clientCompany: "Acme SaaS Inc.",
    clientContact: "Jordan Vance",
    clientEmail: "jordan@acmesaas.com",
    projectTitle: "Marketing Site Redesign & Checkout Funnel",
    startDate: isoToday(0),
    endDate: isoToday(21),
    currency: "$",
    depositPct: 50,
    revisions: 2,
    overageRate: 150,
    killFeePct: 25,
    netTerms: "Upon Receipt (Before Work Begins)",
    rails: {
      bank: true,
      stripe: false,
      btc: true,
      ln: true
    },
    railDetails: [
      "Bank/ACH: Routing 021000021 • Account 000123456789 (Northstar Digital Studio)",
      "Bitcoin (On-Chain): bc1q_REPLACE_WITH_YOUR_SELF_CUSTODY_BTC_ADDRESS",
      "Lightning: you@phoenixwallet.me"
    ].join("\n"),
    items: [
      { desc: "Discovery, UX Wireframes & Conversion Architecture", price: 1200 },
      { desc: "Responsive Frontend Build (Landing + Pricing + Checkout)", price: 2400 },
      { desc: "Analytics, SEO Metadata & Production Deployment", price: 600 }
    ]
  };

  var state = {
    isPro: false,
    data: JSON.parse(JSON.stringify(DEFAULT_STATE))
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtMoney(amount, currency) {
    var val = Number(amount) || 0;
    return (currency || "$") + val.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function showToast(msg) {
    var toast = $("toast");
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      toast.hidden = true;
    }, 2600);
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast("Copied " + label + "!");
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
      showToast("Copied " + label + "!");
    } catch (e) {
      showToast("Copy failed — select text manually.");
    }
    document.body.removeChild(ta);
  }

  function getTotals(d) {
    var total = d.items.reduce(function (sum, item) {
      return sum + (Number(item.price) || 0);
    }, 0);
    var depositPct = Math.min(100, Math.max(0, Number(d.depositPct) || 50));
    var depositAmount = total * (depositPct / 100);
    var balanceAmount = total - depositAmount;
    return {
      total: total,
      depositPct: depositPct,
      balancePct: 100 - depositPct,
      depositAmount: depositAmount,
      balanceAmount: balanceAmount
    };
  }

  function getSelectedRailsList(d) {
    var list = [];
    if (d.rails.bank) list.push("Bank Transfer (ACH / Wire)");
    if (d.rails.stripe) list.push("Stripe (Card / Apple Pay)");
    if (d.rails.btc) list.push("Bitcoin (On-Chain)");
    if (d.rails.ln) list.push("Bitcoin Lightning Network");
    return list;
  }

  function renderDeliverableRows() {
    var container = $("deliverables-list");
    container.innerHTML = "";

    state.data.items.forEach(function (item, idx) {
      var row = document.createElement("div");
      row.className = "deliverable-row";

      var descInput = document.createElement("input");
      descInput.type = "text";
      descInput.value = item.desc;
      descInput.placeholder = "Deliverable description";
      descInput.addEventListener("input", function () {
        state.data.items[idx].desc = descInput.value;
        renderOutputs();
      });

      var priceInput = document.createElement("input");
      priceInput.type = "number";
      priceInput.min = "0";
      priceInput.step = "50";
      priceInput.value = item.price;
      priceInput.addEventListener("input", function () {
        state.data.items[idx].price = Math.max(0, parseFloat(priceInput.value) || 0);
        renderOutputs();
      });

      var rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "btn-remove-row";
      rmBtn.title = "Remove row";
      rmBtn.textContent = "×";
      rmBtn.addEventListener("click", function () {
        if (state.data.items.length <= 1) {
          showToast("Keep at least one deliverable row.");
          return;
        }
        state.data.items.splice(idx, 1);
        renderDeliverableRows();
        renderOutputs();
      });

      row.appendChild(descInput);
      row.appendChild(priceInput);
      row.appendChild(rmBtn);
      container.appendChild(row);
    });
  }

  function syncInputsFromState() {
    var d = state.data;
    $("f-provider-name").value = d.providerName;
    $("f-provider-email").value = d.providerEmail;
    $("f-invoice-num").value = d.invoiceNum;
    $("f-client-company").value = d.clientCompany;
    $("f-client-contact").value = d.clientContact;
    $("f-client-email").value = d.clientEmail;
    $("f-project-title").value = d.projectTitle;
    $("f-start-date").value = d.startDate;
    $("f-end-date").value = d.endDate;
    $("f-currency").value = d.currency;
    $("f-deposit-pct").value = d.depositPct;
    $("f-revisions").value = d.revisions;
    $("f-overage-rate").value = d.overageRate;
    $("f-kill-fee").value = d.killFeePct;
    $("f-net-terms").value = d.netTerms;
    $("rail-bank").checked = !!d.rails.bank;
    $("rail-stripe").checked = !!d.rails.stripe;
    $("rail-btc").checked = !!d.rails.btc;
    $("rail-ln").checked = !!d.rails.ln;
    $("f-rail-details").value = d.railDetails;
    renderDeliverableRows();
  }

  function readInputsToState() {
    var d = state.data;
    d.providerName = $("f-provider-name").value.trim() || "Service Provider";
    d.providerEmail = $("f-provider-email").value.trim() || "billing@example.com";
    d.invoiceNum = $("f-invoice-num").value.trim() || "SOW-001";
    d.clientCompany = $("f-client-company").value.trim() || "Client Company";
    d.clientContact = $("f-client-contact").value.trim() || "Client Contact";
    d.clientEmail = $("f-client-email").value.trim() || "client@example.com";
    d.projectTitle = $("f-project-title").value.trim() || "Project Scope";
    d.startDate = $("f-start-date").value || isoToday(0);
    d.endDate = $("f-end-date").value || isoToday(14);
    d.currency = $("f-currency").value || "$";
    d.depositPct = Math.min(100, Math.max(10, parseFloat($("f-deposit-pct").value) || 50));
    d.revisions = Math.max(0, parseInt($("f-revisions").value, 10) || 0);
    d.overageRate = Math.max(0, parseFloat($("f-overage-rate").value) || 0);
    d.killFeePct = Math.min(100, Math.max(0, parseFloat($("f-kill-fee").value) || 0));
    d.netTerms = $("f-net-terms").value;
    d.rails = {
      bank: $("rail-bank").checked,
      stripe: $("rail-stripe").checked,
      btc: $("rail-btc").checked,
      ln: $("rail-ln").checked
    };
    d.railDetails = $("f-rail-details").value;

    if (state.isPro) {
      try {
        localStorage.setItem("scopeshield_saved_preset_v1", JSON.stringify(d));
      } catch (e) {
        // Ignore storage error
      }
    }
  }

  function renderSowHtml(d, t) {
    var rowsHtml = d.items.map(function (it, idx) {
      return (
        "<tr>" +
        "<td>" + (idx + 1) + ". " + escapeHtml(it.desc || "Deliverable") + "</td>" +
        "<td class='num'>" + escapeHtml(fmtMoney(it.price, d.currency)) + "</td>" +
        "</tr>"
      );
    }).join("");

    var overageFmt = fmtMoney(d.overageRate, d.currency) + "/hr";
    var killAmountFmt = fmtMoney(t.balanceAmount * (d.killFeePct / 100), d.currency);

    return (
      "<div class='doc-header'>" +
        "<div>" +
          "<div class='doc-kicker'>Statement of Work &amp; Service Agreement</div>" +
          "<h2 class='doc-title'>" + escapeHtml(d.projectTitle) + "</h2>" +
        "</div>" +
        "<div class='doc-meta'>" +
          "<div><strong>Ref:</strong> " + escapeHtml(d.invoiceNum) + "</div>" +
          "<div><strong>Start:</strong> " + escapeHtml(d.startDate) + "</div>" +
          "<div><strong>Target Delivery:</strong> " + escapeHtml(d.endDate) + "</div>" +
        "</div>" +
      "</div>" +

      "<div class='parties-grid'>" +
        "<div class='party-box'>" +
          "<h4>Service Provider</h4>" +
          "<div><strong>" + escapeHtml(d.providerName) + "</strong></div>" +
          "<div>" + escapeHtml(d.providerEmail) + "</div>" +
        "</div>" +
        "<div class='party-box'>" +
          "<h4>Client</h4>" +
          "<div><strong>" + escapeHtml(d.clientCompany) + "</strong></div>" +
          "<div>Attn: " + escapeHtml(d.clientContact) + " &bull; " + escapeHtml(d.clientEmail) + "</div>" +
        "</div>" +
      "</div>" +

      "<div class='doc-section'>" +
        "<h3>1. Itemized Scope &amp; Deliverables</h3>" +
        "<table class='doc-table'>" +
          "<thead><tr><th>Deliverable</th><th class='num'>Fee</th></tr></thead>" +
          "<tbody>" +
            rowsHtml +
            "<tr class='summary-row'><td>Total Fixed Project Fee</td><td class='num'>" + escapeHtml(fmtMoney(t.total, d.currency)) + "</td></tr>" +
          "</tbody>" +
        "</table>" +
        "<p style='font-size:0.84rem;color:#475569;margin:6px 0 0;'>Only items explicitly listed above are included in this fixed fee. Any work not listed is out-of-scope and governed by Section 3.</p>" +
      "</div>" +

      "<div class='doc-section'>" +
        "<h3>2. Milestone Payment Schedule</h3>" +
        "<table class='doc-table'>" +
          "<tbody>" +
            "<tr><td><strong>Milestone 1 — Project Kickoff Deposit (" + t.depositPct + "%)</strong> &bull; Due " + escapeHtml(d.netTerms) + "</td><td class='num'><strong>" + escapeHtml(fmtMoney(t.depositAmount, d.currency)) + "</strong></td></tr>" +
            (t.balancePct > 0
              ? "<tr><td><strong>Milestone 2 — Final Delivery &amp; Handoff (" + t.balancePct + "%)</strong> &bull; Due prior to production transfer</td><td class='num'>" + escapeHtml(fmtMoney(t.balanceAmount, d.currency)) + "</td></tr>"
              : "") +
          "</tbody>" +
        "</table>" +
      "</div>" +

      "<div class='doc-section'>" +
        "<h3>3. Scope-Creep Shield, Change-Orders &amp; Kill-Fee Clauses</h3>" +
        "<div class='clause-box'>" +
          "<strong>3.1 Revision Cap (" + d.revisions + " Consolidated Rounds)</strong>" +
          "Fee includes up to <strong>" + d.revisions + " round(s)</strong> of consolidated feedback per deliverable within 5 business days of submission. Additional rounds or post-approval changes are billed at <strong>" + escapeHtml(overageFmt) + "</strong>." +
        "</div>" +
        "<div class='clause-box'>" +
          "<strong>3.2 Ironclad Change-Order Protocol</strong>" +
          "Requests for new features, extra pages, third-party integrations, or altered requirements outside Section 1 require a written Change Order specifying timeline impact and additional cost at <strong>" + escapeHtml(overageFmt) + "</strong> (or fixed quote) before execution." +
        "</div>" +
        "<div class='clause-box'>" +
          "<strong>3.3 Cancellation &amp; Kill-Fee (" + d.killFeePct + "%)</strong>" +
          "If Client cancels or pauses the project for more than 14 days without Provider fault, the initial deposit is non-refundable and Client owes a <strong>" + d.killFeePct + "% kill-fee</strong> on the remaining unpaid balance (up to <strong>" + escapeHtml(killAmountFmt) + "</strong>) for reserved capacity." +
        "</div>" +
        "<div class='clause-box'>" +
          "<strong>3.4 Intellectual Property Transfer</strong>" +
          "Full ownership of final deliverables transfers to Client solely upon receipt of 100% of invoiced fees." +
        "</div>" +
      "</div>" +

      "<div class='sig-grid'>" +
        "<div>" +
          "<div class='sig-line'>Authorized Signature — " + escapeHtml(d.providerName) + " (Date)</div>" +
        "</div>" +
        "<div>" +
          "<div class='sig-line'>Authorized Signature — " + escapeHtml(d.clientCompany) + " (Date)</div>" +
        "</div>" +
      "</div>" +
      "<div class='doc-footer'>Generated with ScopeShield</div>"
    );
  }

  function renderInvoiceHtml(d, t) {
    var rails = getSelectedRailsList(d);
    var rowsHtml = d.items.map(function (it, idx) {
      return (
        "<tr>" +
        "<td>" + (idx + 1) + ". " + escapeHtml(it.desc || "Deliverable") + "</td>" +
        "<td class='num'>" + escapeHtml(fmtMoney(it.price, d.currency)) + "</td>" +
        "</tr>"
      );
    }).join("");

    return (
      "<div class='doc-header'>" +
        "<div>" +
          "<div class='doc-kicker'>Deposit Invoice</div>" +
          "<h2 class='doc-title'>Invoice #" + escapeHtml(d.invoiceNum) + "-DEP</h2>" +
        "</div>" +
        "<div class='doc-meta'>" +
          "<div><strong>Issue Date:</strong> " + escapeHtml(d.startDate) + "</div>" +
          "<div><strong>Terms:</strong> " + escapeHtml(d.netTerms) + "</div>" +
          "<div><strong>Project:</strong> " + escapeHtml(d.projectTitle) + "</div>" +
        "</div>" +
      "</div>" +

      "<div class='invoice-highlight'>" +
        "<div>" +
          "<div style='font-size:0.78rem;text-transform:uppercase;letter-spacing:0.06em;opacity:0.8;'>Deposit Amount Due Now (" + t.depositPct + "%)</div>" +
          "<div style='font-size:0.88rem;opacity:0.9;'>Reserves start date " + escapeHtml(d.startDate) + " &amp; locks milestone schedule</div>" +
        "</div>" +
        "<div class='amount'>" + escapeHtml(fmtMoney(t.depositAmount, d.currency)) + "</div>" +
      "</div>" +

      "<div class='parties-grid'>" +
        "<div class='party-box'>" +
          "<h4>From</h4>" +
          "<div><strong>" + escapeHtml(d.providerName) + "</strong></div>" +
          "<div>" + escapeHtml(d.providerEmail) + "</div>" +
        "</div>" +
        "<div class='party-box'>" +
          "<h4>Bill To</h4>" +
          "<div><strong>" + escapeHtml(d.clientCompany) + "</strong></div>" +
          "<div>" + escapeHtml(d.clientContact) + " (" + escapeHtml(d.clientEmail) + ")</div>" +
        "</div>" +
      "</div>" +

      "<div class='doc-section'>" +
        "<h3>Project Breakdown</h3>" +
        "<table class='doc-table'>" +
          "<thead><tr><th>Scope Item</th><th class='num'>Contract Value</th></tr></thead>" +
          "<tbody>" +
            rowsHtml +
            "<tr><td>Contract Subtotal</td><td class='num'>" + escapeHtml(fmtMoney(t.total, d.currency)) + "</td></tr>" +
            "<tr><td>Remaining Balance Upon Completion (" + t.balancePct + "%)</td><td class='num'>" + escapeHtml(fmtMoney(t.balanceAmount, d.currency)) + "</td></tr>" +
            "<tr class='summary-row'><td>Deposit Due Now (" + t.depositPct + "%)</td><td class='num'>" + escapeHtml(fmtMoney(t.depositAmount, d.currency)) + "</td></tr>" +
          "</tbody>" +
        "</table>" +
      "</div>" +

      "<div class='doc-section'>" +
        "<h3>Payment Instructions</h3>" +
        "<div class='clause-box'>" +
          "<strong>Accepted Rails: " + escapeHtml(rails.length ? rails.join(" • ") : "Bank Transfer") + "</strong>" +
          "<pre style='margin:6px 0 0;font-family:inherit;white-space:pre-wrap;'>" + escapeHtml(d.railDetails || "Contact billing email for payment details.") + "</pre>" +
        "</div>" +
      "</div>" +
      "<div class='doc-footer'>Generated with ScopeShield</div>"
    );
  }

  function buildEmailTemplates(d, t) {
    var rate = fmtMoney(d.overageRate, d.currency) + "/hr";
    var dep = fmtMoney(t.depositAmount, d.currency);
    var firstName = (d.clientContact || "there").split(/\s+/)[0];

    return [
      {
        title: "1. Polite Change-Order Quote",
        body: [
          "Subject: Quick scope check + quote for [Requested Feature] — " + d.projectTitle,
          "",
          "Hi " + firstName + ",",
          "",
          "Love this idea — adding [Requested Feature] would definitely strengthen " + d.projectTitle + ".",
          "",
          "I checked our Statement of Work (" + d.invoiceNum + "), and this sits outside our current fixed deliverables, so I can keep our " + d.endDate + " launch milestone on track by handling it as a clean Add-On Change Order:",
          "",
          "• Estimated effort: [X] hours @ our agreed out-of-scope rate of " + rate + " (Total: [Add-On Cost])",
          "• Timeline impact: +[X] business days (or scheduled right after Milestone 2 launch)",
          "",
          "Want me to send over the 1-line Change Order to greenlight this, or should we park it for Phase 2 so we hit " + d.endDate + " on budget?",
          "",
          "Best,",
          d.providerName
        ].join("\n")
      },
      {
        title: "2. Revision Cap Reached",
        body: [
          "Subject: Revision round update & next steps — " + d.projectTitle,
          "",
          "Hi " + firstName + ",",
          "",
          "Thanks for sending through the latest notes! I've logged everything carefully.",
          "",
          "Just a quick heads-up: our SOW (" + d.invoiceNum + ") includes " + d.revisions + " consolidated revision round(s), which we've now completed. To make sure we don't accidentally overrun your budget, any further tweaks from here are billed at " + rate + ".",
          "",
          "I estimate this new batch of edits will take roughly [X] hours ([Estimated Cost]). Reply \"approved\" if you'd like me to proceed at " + rate + ", and I'll jump right in!",
          "",
          "Best,",
          d.providerName
        ].join("\n")
      },
      {
        title: "3. Deposit Reminder (Pre-Kickoff)",
        body: [
          "Subject: Kickoff deposit (" + dep + ") to lock " + d.startDate + " start — " + d.projectTitle,
          "",
          "Hi " + firstName + ",",
          "",
          "Excited to kick off " + d.projectTitle + "!",
          "",
          "As noted on Invoice #" + d.invoiceNum + "-DEP, our " + t.depositPct + "% kickoff deposit (" + dep + ") is due " + d.netTerms + " to lock your " + d.startDate + " start slot and " + d.endDate + " target delivery.",
          "",
          "Payment options:",
          d.railDetails,
          "",
          "Once that clears, I'll send over the kickoff checklist and get started immediately.",
          "",
          "Best,",
          d.providerName
        ].join("\n")
      }
    ];
  }

  function renderEmails(d, t) {
    var container = $("emails-container");
    var templates = buildEmailTemplates(d, t);
    container.innerHTML = "";

    templates.forEach(function (tpl) {
      var card = document.createElement("article");
      card.className = "email-card";

      var head = document.createElement("div");
      head.className = "email-card-head";

      var h3 = document.createElement("h3");
      h3.textContent = tpl.title;

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-secondary btn-sm";
      btn.textContent = "Copy Email";
      btn.addEventListener("click", function () {
        copyText(tpl.body, tpl.title);
      });

      head.appendChild(h3);
      head.appendChild(btn);

      var pre = document.createElement("pre");
      pre.className = "email-body";
      pre.textContent = tpl.body;

      card.appendChild(head);
      card.appendChild(pre);
      container.appendChild(card);
    });
  }

  function renderOutputs() {
    var d = state.data;
    var t = getTotals(d);
    $("sidebar-total").textContent = fmtMoney(t.total, d.currency);
    $("doc-sow").innerHTML = renderSowHtml(d, t);
    $("doc-invoice").innerHTML = renderInvoiceHtml(d, t);
    renderEmails(d, t);
  }

  function buildMarkdownExport(d) {
    var t = getTotals(d);
    var rails = getSelectedRailsList(d);
    var emails = buildEmailTemplates(d, t);
    var itemsMd = d.items.map(function (it, idx) {
      return "| " + (idx + 1) + ". " + it.desc + " | " + fmtMoney(it.price, d.currency) + " |";
    }).join("\n");

    return [
      "# Statement of Work — " + d.projectTitle,
      "",
      "- **Reference:** " + d.invoiceNum,
      "- **Provider:** " + d.providerName + " (" + d.providerEmail + ")",
      "- **Client:** " + d.clientCompany + " — Attn: " + d.clientContact + " (" + d.clientEmail + ")",
      "- **Timeline:** " + d.startDate + " to " + d.endDate,
      "",
      "## 1. Deliverables & Fixed Fee",
      "",
      "| Deliverable | Fee |",
      "|---|---:|",
      itemsMd,
      "| **Total** | **" + fmtMoney(t.total, d.currency) + "** |",
      "",
      "## 2. Milestones",
      "",
      "- **Deposit (" + t.depositPct + "%):** " + fmtMoney(t.depositAmount, d.currency) + " — Due " + d.netTerms,
      "- **Final Balance (" + t.balancePct + "%):** " + fmtMoney(t.balanceAmount, d.currency) + " — Due prior to final handoff",
      "",
      "## 3. Scope-Creep & Protection Clauses",
      "",
      "- **Revision Cap:** " + d.revisions + " consolidated revision round(s). Extra rounds billed at " + fmtMoney(d.overageRate, d.currency) + "/hr.",
      "- **Change Orders:** Out-of-scope requests require a written Change Order at " + fmtMoney(d.overageRate, d.currency) + "/hr prior to work.",
      "- **Kill-Fee:** " + d.killFeePct + "% of remaining unpaid balance if cancelled by Client.",
      "- **IP Transfer:** Transfers upon receipt of 100% of invoiced fees.",
      "",
      "---",
      "",
      "# Deposit Invoice #" + d.invoiceNum + "-DEP",
      "",
      "- **Deposit Due Now:** " + fmtMoney(t.depositAmount, d.currency),
      "- **Accepted Payment Rails:** " + (rails.join(", ") || "Bank Transfer"),
      "",
      "```text",
      d.railDetails,
      "```",
      "",
      "---",
      "",
      "# Scope-Creep Pushback Email Templates",
      "",
      emails.map(function (e) {
        return "## " + e.title + "\n\n```text\n" + e.body + "\n```";
      }).join("\n\n")
    ].join("\n");
  }

  function updateProUI() {
    document.body.classList.toggle("is-pro", state.isPro);
    var pill = $("pro-status-pill");
    var btn = $("btn-open-pro");
    if (state.isPro) {
      pill.textContent = "White-Label Pro";
      pill.className = "status-pill status-pro";
      btn.textContent = "Pro Active";
    } else {
      pill.textContent = "Standard";
      pill.className = "status-pill status-free";
      btn.textContent = "White-Label Pro ($" + CFG.priceUsd + ")";
    }
  }

  function initConfigAndStorage() {
    var sats = Number(CFG.lightningAmountSats || 20000);
    $("ln-address").textContent = CFG.lightningAddress;
    $("ln-sats").textContent = sats.toLocaleString() + " sats";
    var btcPayLink = $("link-btc-pay");
    var hasBtcpay = CFG.btcpayOrLnbitsUrl && !CFG.btcpayOrLnbitsUrl.includes("REPLACE_WITH") && CFG.btcpayOrLnbitsUrl !== "#";
    btcPayLink.textContent = "Pay " + sats.toLocaleString() + " sats via Bitcoin / BTCPay (Zero-KYC)";
    btcPayLink.href = hasBtcpay
      ? CFG.btcpayOrLnbitsUrl
      : "bitcoin:" + (CFG.btcAddress || "") + "?amount=" + (CFG.btcAmount || "0.00020") + "&label=" + encodeURIComponent("ScopeShield Pro");

    try {
      state.isPro = localStorage.getItem(CFG.storageKey) === "true";
      if (state.isPro) {
        var saved = localStorage.getItem("scopeshield_saved_preset_v1");
        if (saved) {
          state.data = Object.assign({}, DEFAULT_STATE, JSON.parse(saved));
        }
      }
    } catch (e) {
      state.isPro = false;
    }
    updateProUI();
  }

  function initEvents() {
    [
      "f-provider-name", "f-provider-email", "f-invoice-num",
      "f-client-company", "f-client-contact", "f-client-email",
      "f-project-title", "f-start-date", "f-end-date",
      "f-currency", "f-deposit-pct", "f-revisions",
      "f-overage-rate", "f-kill-fee", "f-net-terms",
      "rail-bank", "rail-stripe", "rail-btc", "rail-ln", "f-rail-details"
    ].forEach(function (id) {
      $(id).addEventListener("input", function () {
        readInputsToState();
        renderOutputs();
      });
      $(id).addEventListener("change", function () {
        readInputsToState();
        renderOutputs();
      });
    });

    $("btn-add-item").addEventListener("click", function () {
      state.data.items.push({ desc: "Additional Deliverable", price: 500 });
      renderDeliverableRows();
      renderOutputs();
    });

    $("btn-reset-demo").addEventListener("click", function () {
      state.data = JSON.parse(JSON.stringify(DEFAULT_STATE));
      syncInputsFromState();
      renderOutputs();
      showToast("Loaded sample SOW & deposit invoice.");
    });

    document.querySelectorAll(".tab[data-view]").forEach(function (tabBtn) {
      tabBtn.addEventListener("click", function () {
        var view = tabBtn.getAttribute("data-view");
        document.querySelectorAll(".tab").forEach(function (b) {
          var active = b === tabBtn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        document.querySelectorAll(".view-panel").forEach(function (p) {
          p.classList.toggle("active", p.id === "view-" + view);
        });
      });
    });

    $("btn-print-pdf").addEventListener("click", function () {
      window.print();
    });

    $("btn-export-md").addEventListener("click", function () {
      readInputsToState();
      var md = buildMarkdownExport(state.data);
      var blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = (state.data.invoiceNum || "sow").toLowerCase().replace(/[^a-z0-9-]+/g, "-") + "-scopeshield.md";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("Exported SOW + Invoice + Emails as .md!");
    });

    $("btn-open-pro").addEventListener("click", function () {
      $("pro-modal").hidden = false;
      $("license-feedback").textContent = "";
    });

    document.querySelectorAll("[data-close-modal]").forEach(function (el) {
      el.addEventListener("click", function () {
        $("pro-modal").hidden = true;
      });
    });

    $("btn-copy-ln").addEventListener("click", function () {
      copyText(CFG.lightningAddress, "Lightning address");
    });

    $("license-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var code = $("input-license-key").value.trim().toUpperCase();
      var feedback = $("license-feedback");
      var demoCode = (CFG.demoUnlockCode || "GOLDRUSH-DEMO").toUpperCase();

      if (code === demoCode || /^SS-[A-Z0-9]{4,}-[A-Z0-9]{4,}$/.test(code)) {
        state.isPro = true;
        try {
          localStorage.setItem(CFG.storageKey, "true");
        } catch (err) {
          // Ignore storage error
        }
        updateProUI();
        feedback.textContent = "White-Label Pro unlocked!";
        feedback.className = "license-feedback ok";
        showToast("White-Label Pro activated!");
        setTimeout(function () {
          $("pro-modal").hidden = true;
        }, 700);
      } else {
        feedback.textContent = "Invalid key. Test locally with " + demoCode + ".";
        feedback.className = "license-feedback err";
      }
    });
  }

  initConfigAndStorage();
  syncInputsFromState();
  renderOutputs();
  initEvents();
})();
