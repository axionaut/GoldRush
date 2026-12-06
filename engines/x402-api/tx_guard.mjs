/**
 * GoldRush x402 v4.2 Pre-Sign Transaction Security & Wallet Approval Guard
 *
 * Pure ESM, zero external dependencies, Cloudflare Workers + Node 20 compatible:
 * - POST /v1/tx-sign-guard     ($0.03 / 30000 units): Pre-sign calldata ABI + EIP-7702 + Permit2 + GoPlus guard
 * - GET  /v1/wallet-approvals  ($0.02 / 20000 units): ERC-20 / Permit2 approval exposure & malicious-spender audit
 */

export const TX_GUARD_PRICE_USDC_UNITS = "30000"; // $0.03 USDC
export const WALLET_APPROVALS_PRICE_USDC_UNITS = "20000"; // $0.02 USDC

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const DEAD_ADDRESS = "0x000000000000000000000000000000000000dead";
const PERMIT2_ADDRESS = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BASE_WETH_ADDRESS = "0x4200000000000000000000000000000000000006";
const UNLIMITED_THRESHOLD = 1n << 128n;

const GUARD_CHAINS = {
  base: {
    chainId: 8453,
    rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
  },
  ethereum: {
    chainId: 1,
    rpcs: ["https://ethereum-rpc.publicnode.com", "https://cloudflare-eth.com"],
  },
  arbitrum: {
    chainId: 42161,
    rpcs: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"],
  },
  optimism: {
    chainId: 10,
    rpcs: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"],
  },
  polygon: {
    chainId: 137,
    rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://polygon-rpc.com"],
  },
  bsc: {
    chainId: 56,
    rpcs: ["https://bsc-rpc.publicnode.com"],
  },
  avalanche: {
    chainId: 43114,
    rpcs: ["https://avalanche-c-chain-rpc.publicnode.com"],
  },
};

const SELECTOR_SIGNATURES = {
  "0x095ea7b3": "approve(address,uint256)",
  "0x39509351": "increaseAllowance(address,uint256)",
  "0xa22cb465": "setApprovalForAll(address,bool)",
  "0xd505accf": "permit(address,address,uint256,uint256,uint8,bytes32,bytes32)",
  "0x87517c45": "Permit2.approve(address,address,uint160,uint48)",
  "0x36c78516": "Permit2.permit(address,PermitSingle,bytes)",
  "0x2b67b570": "Permit2.transferFrom(address,address,uint160,address)",
  "0xa9059cbb": "transfer(address,uint256)",
  "0x23b872dd": "transferFrom(address,address,uint256)",
  "0x3659cfe6": "upgradeTo(address)",
  "0x4f1ef286": "upgradeToAndCall(address,bytes)",
  "0xf2fde38b": "transferOwnership(address)",
  "0xac9650d8": "multicall(bytes[])",
};

const MALICIOUS_ADDRESS_FIELDS = [
  "cybercrime",
  "money_laundering",
  "number_of_malicious_contracts_created",
  "financial_crime",
  "darkweb_transactions",
  "phishing_activities",
  "fake_kyc",
  "blacklist_doubt",
  "stealing_attack",
  "blackmail_activities",
  "sanctioned",
  "honeypot_related_address",
  "fake_token",
  "mixer",
];

function readAbiWord(hexBody, wordIndex) {
  const start = wordIndex * 64;
  if (hexBody.length < start + 64) return null;
  return hexBody.slice(start, start + 64);
}

function wordToAddress(word) {
  if (!word || word.length !== 64) return null;
  return `0x${word.slice(24)}`.toLowerCase();
}

function wordToBigInt(word) {
  if (!word || word.length !== 64) return null;
  return BigInt(`0x${word}`);
}

function isUnlimitedAmount(amount) {
  return amount !== null && amount >= UNLIMITED_THRESHOLD;
}

function summarizeGoPlusAddressSecurity(rawResult) {
  if (!rawResult || typeof rawResult !== "object") {
    return { flagged: false, risk_tags: [] };
  }
  const tags = [];
  for (const field of MALICIOUS_ADDRESS_FIELDS) {
    const val = rawResult[field];
    if (val === "1" || val === 1 || val === true) {
      tags.push(field);
    }
  }
  return { flagged: tags.length > 0, risk_tags: tags };
}

export function analyzeEvmCalldata(input) {
  const to = String(input?.to || "").trim().toLowerCase();
  const data = String(input?.data ?? "0x").trim().toLowerCase();
  const chain = String(input?.chain || "base").trim().toLowerCase();
  const from = input?.from ? String(input.from).trim().toLowerCase() : null;
  const authList = Array.isArray(input?.authorization_list)
    ? input.authorization_list
    : [];

  const flags = [];
  const extracted = new Set([to]);
  if (from) extracted.add(from);

  let riskScore = 0;
  let selector = null;
  let decodedAction = data === "0x" ? "native_transfer" : "raw_calldata";
  const decodedArgs = {};

  if (to === ZERO_ADDRESS || to === DEAD_ADDRESS) {
    flags.push({
      id: "burn_or_zero_target",
      severity: "HIGH",
      message: `Target address ${to} is the zero or burn address.`,
    });
    riskScore += 55;
  }

  if (authList.length > 0) {
    const delegationTargets = [];
    for (const item of authList) {
      const targetAddr =
        typeof item === "string"
          ? item
          : item?.address || item?.contract || item?.delegate;
      if (targetAddr && /^0x[0-9a-fA-F]{40}$/.test(String(targetAddr))) {
        const lower = String(targetAddr).toLowerCase();
        extracted.add(lower);
        delegationTargets.push(lower);
      }
    }
    decodedArgs.eip7702_delegations = delegationTargets;
    flags.push({
      id: "eip7702_eoa_delegation",
      severity: "HIGH",
      message: `EIP-7702 authorization_list delegates EOA code execution (${authList.length} entry/entries). Verify delegation target before signing.`,
    });
    riskScore += 45;
  }

  if (data.length >= 10) {
    selector = data.slice(0, 10);
    const body = data.slice(10);
    const sig = SELECTOR_SIGNATURES[selector] || null;
    if (sig) decodedAction = sig;

    if (selector === "0x095ea7b3" || selector === "0x39509351") {
      const spender = wordToAddress(readAbiWord(body, 0));
      const amount = wordToBigInt(readAbiWord(body, 1));
      if (spender) {
        extracted.add(spender);
        decodedArgs.spender = spender;
      }
      if (amount !== null) {
        decodedArgs.amount = amount.toString();
        decodedArgs.unlimited = isUnlimitedAmount(amount);
        if (decodedArgs.unlimited) {
          flags.push({
            id: "unlimited_erc20_approval",
            severity: "HIGH",
            message: `Grants unlimited token spending allowance (>= 2^128) to ${spender || "unknown"}.`,
          });
          riskScore += 45;
        } else if (amount > 0n) {
          flags.push({
            id: "erc20_approval",
            severity: "LOW",
            message: `Grants bounded ERC-20 allowance (${amount.toString()} raw units) to ${spender || "unknown"}.`,
          });
          riskScore += 10;
        }
      }
    } else if (selector === "0xa22cb465") {
      const operator = wordToAddress(readAbiWord(body, 0));
      const approvedWord = wordToBigInt(readAbiWord(body, 1));
      const approved = approvedWord !== null && approvedWord !== 0n;
      if (operator) {
        extracted.add(operator);
        decodedArgs.operator = operator;
      }
      decodedArgs.approved = approved;
      if (approved) {
        flags.push({
          id: "nft_set_approval_for_all",
          severity: "CRITICAL",
          message: `setApprovalForAll(${operator || "unknown"}, true) grants full operator drain permission over all NFTs/ERC-1155 tokens in ${to}.`,
        });
        riskScore += 70;
      }
    } else if (selector === "0xd505accf") {
      const owner = wordToAddress(readAbiWord(body, 0));
      const spender = wordToAddress(readAbiWord(body, 1));
      const value = wordToBigInt(readAbiWord(body, 2));
      const deadline = wordToBigInt(readAbiWord(body, 3));
      if (owner) extracted.add(owner);
      if (spender) extracted.add(spender);
      decodedArgs.owner = owner;
      decodedArgs.spender = spender;
      if (value !== null) decodedArgs.value = value.toString();
      if (deadline !== null) decodedArgs.deadline = deadline.toString();
      const unlimited = isUnlimitedAmount(value);
      flags.push({
        id: "erc2612_permit_approval",
        severity: unlimited ? "HIGH" : "MEDIUM",
        message: `EIP-2612 permit grants ${unlimited ? "unlimited" : "token"} spending rights to ${spender || "unknown"}.`,
      });
      riskScore += unlimited ? 55 : 30;
    } else if (selector === "0x87517c45") {
      const token = wordToAddress(readAbiWord(body, 0));
      const spender = wordToAddress(readAbiWord(body, 1));
      const amount = wordToBigInt(readAbiWord(body, 2));
      const expiration = wordToBigInt(readAbiWord(body, 3));
      if (token) extracted.add(token);
      if (spender) extracted.add(spender);
      decodedArgs.token = token;
      decodedArgs.spender = spender;
      if (amount !== null) decodedArgs.amount = amount.toString();
      if (expiration !== null) decodedArgs.expiration = expiration.toString();
      const unlimited = isUnlimitedAmount(amount);
      flags.push({
        id: "permit2_approve",
        severity: unlimited ? "HIGH" : "MEDIUM",
        message: `Permit2.approve authorizes ${spender || "unknown"} on token ${token || "unknown"}.`,
      });
      riskScore += unlimited ? 55 : 30;
    } else if (selector === "0x36c78516") {
      const owner = wordToAddress(readAbiWord(body, 0));
      const token = wordToAddress(readAbiWord(body, 1));
      const amount = wordToBigInt(readAbiWord(body, 2));
      const spender = wordToAddress(readAbiWord(body, 5));
      if (owner) extracted.add(owner);
      if (token) extracted.add(token);
      if (spender) extracted.add(spender);
      decodedArgs.owner = owner;
      decodedArgs.token = token;
      decodedArgs.spender = spender;
      if (amount !== null) decodedArgs.amount = amount.toString();
      flags.push({
        id: "permit2_permit_signature",
        severity: "HIGH",
        message: `Permit2.permit authorizes gasless allowance for spender ${spender || "unknown"} on token ${token || "unknown"}.`,
      });
      riskScore += 50;
    } else if (selector === "0x2b67b570") {
      const transferFromAddr = wordToAddress(readAbiWord(body, 0));
      const recipient = wordToAddress(readAbiWord(body, 1));
      const amount = wordToBigInt(readAbiWord(body, 2));
      const token = wordToAddress(readAbiWord(body, 3));
      if (transferFromAddr) extracted.add(transferFromAddr);
      if (recipient) extracted.add(recipient);
      if (token) extracted.add(token);
      decodedArgs.from = transferFromAddr;
      decodedArgs.to = recipient;
      decodedArgs.token = token;
      if (amount !== null) decodedArgs.amount = amount.toString();
      flags.push({
        id: "permit2_transfer_from",
        severity: "MEDIUM",
        message: `Permit2.transferFrom moves tokens toward ${recipient || "unknown"}.`,
      });
      riskScore += 30;
    } else if (selector === "0xa9059cbb" || selector === "0x23b872dd") {
      const isTransferFrom = selector === "0x23b872dd";
      const src = isTransferFrom ? wordToAddress(readAbiWord(body, 0)) : null;
      const dst = wordToAddress(readAbiWord(body, isTransferFrom ? 1 : 0));
      const amount = wordToBigInt(readAbiWord(body, isTransferFrom ? 2 : 1));
      if (src) {
        extracted.add(src);
        decodedArgs.from = src;
      }
      if (dst) {
        extracted.add(dst);
        decodedArgs.recipient = dst;
      }
      if (amount !== null) decodedArgs.amount = amount.toString();
      if (dst === ZERO_ADDRESS || dst === DEAD_ADDRESS) {
        flags.push({
          id: "token_transfer_to_burn_address",
          severity: "HIGH",
          message: `Token transfer destination ${dst} is zero/burn address.`,
        });
        riskScore += 50;
      }
    } else if (selector === "0x3659cfe6" || selector === "0x4f1ef286") {
      const newImpl = wordToAddress(readAbiWord(body, 0));
      if (newImpl) {
        extracted.add(newImpl);
        decodedArgs.new_implementation = newImpl;
      }
      flags.push({
        id: "proxy_upgrade_call",
        severity: "CRITICAL",
        message: `Proxy upgrade call (${sig}) switches contract logic to ${newImpl || "unknown"}.`,
      });
      riskScore += 75;
    } else if (selector === "0xf2fde38b") {
      const newOwner = wordToAddress(readAbiWord(body, 0));
      if (newOwner) {
        extracted.add(newOwner);
        decodedArgs.new_owner = newOwner;
      }
      flags.push({
        id: "ownership_transfer_call",
        severity: "CRITICAL",
        message: `transferOwnership(${newOwner || "unknown"}) hands admin control to a new owner.`,
      });
      riskScore += 75;
    } else if (selector === "0xac9650d8") {
      flags.push({
        id: "opaque_multicall_batch",
        severity: "MEDIUM",
        message: "multicall(bytes[]) batches sub-calls inside one transaction; inspect inner calls.",
      });
      riskScore += 35;
    }
  }

  return {
    chain,
    to,
    from,
    selector,
    decoded_action: decodedAction,
    decoded_args: decodedArgs,
    extracted_addresses: [...extracted],
    flags,
    base_risk_score: Math.min(100, riskScore),
  };
}

export function createTxGuardRoutes({
  fetchJsonWithTimeout,
  roundTo,
  EVM_ADDRESS_RE,
  TX_GUARD_PRICE_USDC_UNITS: guardUnits = TX_GUARD_PRICE_USDC_UNITS,
  WALLET_APPROVALS_PRICE_USDC_UNITS: approvalsUnits = WALLET_APPROVALS_PRICE_USDC_UNITS,
}) {
  function validateTxSignGuardBody(parsed) {
    if (!parsed?.isJson || !parsed.body || typeof parsed.body !== "object") {
      return {
        status: 400,
        error: "invalid_input",
        message: "JSON body with 'to' EVM address and hex 'data' is required.",
      };
    }
    const { to, data, chain, from, authorization_list } = parsed.body;
    if (!EVM_ADDRESS_RE.test(String(to || "").trim())) {
      return {
        status: 400,
        error: "invalid_to",
        message: "'to' must be a valid 0x-prefixed 40-hex EVM address.",
      };
    }
    if (data !== undefined) {
      const dataStr = String(data).trim();
      if (!/^0x[0-9a-fA-F]*$/.test(dataStr) || dataStr.length > 131074) {
        return {
          status: 400,
          error: "invalid_data",
          message: "'data' must be 0x-prefixed hex calldata (<= 131074 chars).",
        };
      }
    }
    if (from !== undefined && from !== null && !EVM_ADDRESS_RE.test(String(from).trim())) {
      return {
        status: 400,
        error: "invalid_from",
        message: "'from' must be a valid 0x-prefixed 40-hex EVM address.",
      };
    }
    if (authorization_list !== undefined && !Array.isArray(authorization_list)) {
      return {
        status: 400,
        error: "invalid_authorization_list",
        message: "'authorization_list' must be an array when provided.",
      };
    }
    const chainKey = String(chain || "base").trim().toLowerCase();
    if (!GUARD_CHAINS[chainKey]) {
      return {
        status: 400,
        error: "unsupported_chain",
        message: `Unsupported chain '${chainKey}'. Supported: ${Object.keys(GUARD_CHAINS).join(", ")}.`,
      };
    }
    return null;
  }

  async function executeTxSignGuard(parsed, fetchFn) {
    const body = parsed.body;
    const chainKey = String(body.chain || "base").trim().toLowerCase();
    const chainCfg = GUARD_CHAINS[chainKey];
    const staticAnalysis = analyzeEvmCalldata({
      to: body.to,
      data: body.data ?? "0x",
      value: body.value ?? "0",
      chain: chainKey,
      from: body.from || null,
      authorization_list: body.authorization_list || [],
    });

    const targetsToCheck = [];
    const candidates = [
      staticAnalysis.to,
      staticAnalysis.decoded_args?.spender,
      staticAnalysis.decoded_args?.operator,
      staticAnalysis.decoded_args?.recipient,
      staticAnalysis.decoded_args?.new_implementation,
      staticAnalysis.decoded_args?.new_owner,
      ...(staticAnalysis.decoded_args?.eip7702_delegations || []),
    ];
    for (const addr of candidates) {
      if (addr && EVM_ADDRESS_RE.test(addr) && !targetsToCheck.includes(addr)) {
        targetsToCheck.push(addr);
      }
      if (targetsToCheck.length >= 3) break;
    }

    const gpCalls = await Promise.allSettled(
      targetsToCheck.map((addr) =>
        fetchJsonWithTimeout(
          fetchFn,
          `https://api.gopluslabs.io/api/v1/address_security/${addr}?chain_id=${chainCfg.chainId}`,
          {},
          3500
        )
      )
    );

    const addressSecurity = {};
    let goplusStatus = "live";
    let riskScore = staticAnalysis.base_risk_score;
    const flags = [...staticAnalysis.flags];

    gpCalls.forEach((res, idx) => {
      const addr = targetsToCheck[idx];
      if (res.status === "fulfilled" && res.value?.result) {
        const summary = summarizeGoPlusAddressSecurity(res.value.result);
        addressSecurity[addr] = { status: "checked", ...summary };
        if (summary.flagged) {
          flags.push({
            id: "malicious_address_hit",
            severity: "CRITICAL",
            message: `GoPlus flagged ${addr} for: ${summary.risk_tags.join(", ")}.`,
          });
          riskScore = Math.min(100, riskScore + 80);
        }
      } else {
        goplusStatus = "degraded";
        addressSecurity[addr] = { status: "degraded", flagged: false, risk_tags: [] };
      }
    });

    riskScore = Math.min(100, riskScore);
    const verdict = riskScore >= 70 ? "BLOCK" : riskScore >= 30 ? "WARN" : "ALLOW";
    const summaryPrefix =
      verdict === "BLOCK"
        ? "DO NOT SIGN"
        : verdict === "WARN"
        ? "REVIEW CAREFULLY BEFORE SIGNING"
        : "No high-risk approval, upgrade, or malicious address patterns detected";

    return {
      engine: "tx-sign-guard",
      source_mode: goplusStatus === "live" ? "live" : "degraded_static",
      verdict,
      risk_score: riskScore,
      chain: chainKey,
      chain_id: chainCfg.chainId,
      to: staticAnalysis.to,
      selector: staticAnalysis.selector,
      decoded_action: staticAnalysis.decoded_action,
      decoded_args: staticAnalysis.decoded_args,
      extracted_addresses: staticAnalysis.extracted_addresses,
      flags,
      address_security: addressSecurity,
      human_summary: `${summaryPrefix}: ${staticAnalysis.decoded_action} on ${chainKey} (${flags.length} flag(s), score ${riskScore}/100).`,
    };
  }

  function validateWalletApprovalsParams(url) {
    const address = String(url.searchParams.get("address") || "").trim();
    if (!EVM_ADDRESS_RE.test(address)) {
      return {
        status: 400,
        error: "invalid_address",
        message: "Query param 'address' must be a valid 0x-prefixed 40-hex EVM address.",
      };
    }
    const chainKey = String(url.searchParams.get("chain") || "base").trim().toLowerCase();
    if (!GUARD_CHAINS[chainKey]) {
      return {
        status: 400,
        error: "unsupported_chain",
        message: `Unsupported chain '${chainKey}'. Supported: ${Object.keys(GUARD_CHAINS).join(", ")}.`,
      };
    }
    return null;
  }

  async function queryPermit2AllowanceRpc(chainCfg, tokenAddr, ownerAddr, fetchFn) {
    const cleanOwner = ownerAddr.toLowerCase().replace(/^0x/, "").padStart(64, "0");
    const cleanSpender = PERMIT2_ADDRESS.replace(/^0x/, "").padStart(64, "0");
    const callData = `0xdd62ed3e${cleanOwner}${cleanSpender}`;
    for (const rpcUrl of chainCfg.rpcs) {
      try {
        const rpcRes = await fetchJsonWithTimeout(
          fetchFn,
          rpcUrl,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "eth_call",
              params: [{ to: tokenAddr, data: callData }, "latest"],
            }),
          },
          3500
        );
        if (rpcRes?.result && /^0x[0-9a-fA-F]+$/.test(rpcRes.result)) {
          return BigInt(rpcRes.result);
        }
      } catch {
        // Try next RPC
      }
    }
    return null;
  }

  async function getWalletApprovalsTelemetry(url, fetchFn) {
    const address = String(url.searchParams.get("address") || "").trim().toLowerCase();
    const chainKey = String(url.searchParams.get("chain") || "base").trim().toLowerCase();
    const chainCfg = GUARD_CHAINS[chainKey];

    let dataSource = "goplus_v2";
    let sourceMode = "live";
    const approvals = [];
    let gpParsedOk = false;

    try {
      const gp = await fetchJsonWithTimeout(
        fetchFn,
        `https://api.gopluslabs.io/api/v2/token_approval_security/${chainCfg.chainId}?addresses=${address}`,
        {},
        4500
      );
      const resultList = Array.isArray(gp?.result)
        ? gp.result
        : Array.isArray(gp?.result?.[address])
        ? gp.result[address]
        : null;

      if (resultList) {
        gpParsedOk = true;
        for (const tokenEntry of resultList.slice(0, 25)) {
          const tokenAddr = String(tokenEntry.token_address || "").toLowerCase();
          const tokenSym = tokenEntry.token_symbol || tokenEntry.token_name || "UNKNOWN";
          const approvedList = Array.isArray(tokenEntry.approved_list)
            ? tokenEntry.approved_list
            : [];
          for (const sp of approvedList) {
            const spenderAddr = String(sp.approved_contract || "").toLowerCase();
            const rawAmountStr = String(sp.approved_amount ?? "0");
            const isUnlimited =
              rawAmountStr.toLowerCase().includes("unlimited") ||
              (/^\d+$/.test(rawAmountStr) && BigInt(rawAmountStr) >= UNLIMITED_THRESHOLD);
            const addrSec = sp.address_info || {};
            const malicious =
              addrSec.malicious_behavior?.length > 0 ||
              addrSec.is_malicious === "1" ||
              addrSec.phishing_activities === "1" ||
              sp.is_open_source === 0;
            approvals.push({
              token_address: tokenAddr,
              token_symbol: tokenSym,
              spender: spenderAddr,
              spender_name: addrSec.contract_name || addrSec.tag || null,
              allowance_raw: rawAmountStr,
              unlimited: isUnlimited,
              malicious_spender: Boolean(malicious),
            });
          }
        }
      }
    } catch {
      gpParsedOk = false;
    }

    if (!gpParsedOk) {
      dataSource = chainKey === "base" ? "base_rpc_permit2_fallback" : "rpc_degraded_fallback";
      sourceMode = "degraded";
      if (chainKey === "base") {
        const canonicalTokens = [
          { symbol: "USDC", address: BASE_USDC_ADDRESS },
          { symbol: "WETH", address: BASE_WETH_ADDRESS },
        ];
        const checks = await Promise.allSettled(
          canonicalTokens.map((t) => queryPermit2AllowanceRpc(chainCfg, t.address, address, fetchFn))
        );
        checks.forEach((chk, idx) => {
          if (chk.status === "fulfilled" && chk.value !== null && chk.value > 0n) {
            const amt = chk.value;
            approvals.push({
              token_address: canonicalTokens[idx].address.toLowerCase(),
              token_symbol: canonicalTokens[idx].symbol,
              spender: PERMIT2_ADDRESS,
              spender_name: "Uniswap Permit2",
              allowance_raw: amt.toString(),
              unlimited: isUnlimitedAmount(amt),
              malicious_spender: false,
            });
          }
        });
      }
    }

    const unlimitedCount = approvals.filter((a) => a.unlimited).length;
    const maliciousCount = approvals.filter((a) => a.malicious_spender).length;
    const riskScore = Math.min(
      100,
      maliciousCount * 70 + Math.min(40, unlimitedCount * 15) + Math.min(10, approvals.length * 2)
    );
    const verdict =
      maliciousCount > 0 || riskScore >= 70
        ? "BLOCK"
        : unlimitedCount > 0 || riskScore >= 25
        ? "WARN"
        : "ALLOW";

    return {
      engine: "wallet-approvals",
      source_mode: sourceMode,
      address,
      chain: chainKey,
      chain_id: chainCfg.chainId,
      verdict,
      risk_score: roundTo(riskScore, 0),
      total_approvals: approvals.length,
      unlimited_approvals: unlimitedCount,
      malicious_spenders: maliciousCount,
      approvals,
      data_source: dataSource,
    };
  }

  const TX_GUARD_PAID_ROUTES = {
    "/v1/tx-sign-guard": {
      path: "/v1/tx-sign-guard",
      method: "POST",
      priceUnits: guardUnits,
      category: "security",
      title: "Pre-Sign EVM Calldata, Permit2 & EIP-7702 Guard",
      description:
        "Pre-sign wallet firewall ($0.03 USDC): decodes ERC-20 approve/permit/setApprovalForAll, Permit2, proxy upgrades, and EIP-7702 authorization_list, flags unlimited drain risks, and runs live GoPlus address security on target and spender contracts.",
      tags: ["security", "tx-guard", "permit2", "eip7702", "x402"],
      requestSchema: {
        type: "object",
        properties: {
          to: { type: "string", description: "Target EVM contract or recipient address (0x...)." },
          data: { type: "string", description: "Hex calldata payload (0x...)." },
          value: { type: "string", description: "Optional native value in wei." },
          chain: { type: "string", description: "base (default), ethereum, arbitrum, optimism, polygon, bsc, avalanche." },
          from: { type: "string", description: "Optional signer EOA address." },
          authorization_list: { type: "array", description: "Optional EIP-7702 authorization tuples." },
        },
        required: ["to"],
      },
      requestExample: {
        chain: "base",
        to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        data: "0x095ea7b3000000000000000000000000000000000022d473030f116ddee9f6b43ac78ba3ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      },
      exampleOutput: {
        engine: "tx-sign-guard",
        verdict: "WARN",
        risk_score: 45,
        decoded_action: "approve(address,uint256)",
        flags: [{ id: "unlimited_erc20_approval", severity: "HIGH" }],
      },
      validateBody: validateTxSignGuardBody,
      executePost: executeTxSignGuard,
    },
    "/v1/wallet-approvals": {
      path: "/v1/wallet-approvals",
      method: "GET",
      priceUnits: approvalsUnits,
      category: "security",
      title: "EVM Wallet Token Approval & Spender Risk Audit",
      description:
        "Audits ($0.02 USDC) active ERC-20 and Permit2 token allowances for an EVM wallet using GoPlus Token Approval Security + Base RPC fallback, surfacing unlimited approvals and malicious spenders.",
      tags: ["security", "approvals", "wallet", "permit2", "x402"],
      requiredParams: ["address"],
      queryParamsSchema: {
        address: {
          type: "string",
          description: "0x-prefixed 40-hex-character EVM wallet address to inspect.",
          examples: ["0x57c566173084465f10EeBcf89834D38cF42F8731"],
        },
        chain: {
          type: "string",
          description: "Chain: base (default), ethereum, arbitrum, optimism, polygon, bsc, avalanche.",
          examples: ["base"],
        },
      },
      exampleQueryParams: {
        address: "0x57c566173084465f10EeBcf89834D38cF42F8731",
        chain: "base",
      },
      exampleOutput: {
        engine: "wallet-approvals",
        chain: "base",
        verdict: "ALLOW",
        risk_score: 0,
        total_approvals: 0,
        unlimited_approvals: 0,
      },
      validateParams: validateWalletApprovalsParams,
      fetcher: getWalletApprovalsTelemetry,
    },
  };

  return {
    TX_GUARD_PAID_ROUTES,
    analyzeEvmCalldata,
    validateTxSignGuardBody,
    executeTxSignGuard,
  };
}
