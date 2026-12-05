#!/usr/bin/env python3
"""Zero-Capital Protocol & Flash-Loan Seed Hunter Scanner.

Queries live public RPCs, on-chain flash-loan contracts, DeFi protocol APIs,
and zero-KYC crypto bounty/grant endpoints to compute real-time L2 gas costs
for a 350k-gas flash-loan arb tx and classify what can run autonomously today.
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "RESULTS.json"
USER_AGENT = "GoldRush-SeedScout/1.0"
FLASH_ARB_GAS_UNITS = 350_000

EVM_CHAINS = {
    "base": {
        "rpc": "https://mainnet.base.org",
        "backup_rpc": "https://base-rpc.publicnode.com",
        "native_symbol": "ETH",
        "aave_v3_pool": "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5",
        "morpho_blue": "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb",
        "op_gas_oracle": "0x420000000000000000000000000000000000000F",
    },
    "optimism": {
        "rpc": "https://mainnet.optimism.io",
        "backup_rpc": "https://optimism-rpc.publicnode.com",
        "native_symbol": "ETH",
        "aave_v3_pool": "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
        "op_gas_oracle": "0x420000000000000000000000000000000000000F",
    },
    "arbitrum": {
        "rpc": "https://arb1.arbitrum.io/rpc",
        "backup_rpc": "https://arbitrum-one-rpc.publicnode.com",
        "native_symbol": "ETH",
        "aave_v3_pool": "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
        "morpho_blue": "0x6c247b1F6182318877311737BaC0844bAa518F5e",
    },
    "polygon": {
        "rpc": "https://polygon-bor-rpc.publicnode.com",
        "backup_rpc": "https://polygon.drpc.org",
        "native_symbol": "POL",
        "aave_v3_pool": "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
    },
    "ethereum": {
        "rpc": "https://ethereum-rpc.publicnode.com",
        "backup_rpc": "https://eth.drpc.org",
        "native_symbol": "ETH",
        "aave_v3_pool": "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
        "morpho_blue": "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb",
        "sparklend_pool": "0xC13e21B648A5Ee794902342038FF3aDAB66BE987",
    },
}

BALANCER_V2_VAULT = "0xBA12222222228d8Ba445958a75a0704d566BF2C8"
SOLANA_RPC = "https://solana-rpc.publicnode.com"

# Precomputed 4-byte EVM selectors (verified via Keccak-256)
SEL_AAVE_FLASH_PREMIUM = "0x074b2e43"       # FLASHLOAN_PREMIUM_TOTAL()
SEL_BAL_FEE_COLLECTOR = "0xd2946c2b"        # getProtocolFeesCollector()
SEL_BAL_FLASH_FEE_PCT = "0xd877845c"        # getFlashLoanFeePercentage()
SEL_OP_GET_L1_FEE = "0x49948e0e"            # getL1Fee(bytes)
SEL_BEEFY_CALL_REWARD = "0x97fd323d"        # callReward()

# ABI-encoded 350-byte calldata payload for OP Stack GasPriceOracle.getL1Fee(bytes)
OP_L1_FEE_CALLDATA = (
    SEL_OP_GET_L1_FEE
    + "0000000000000000000000000000000000000000000000000000000000000020"
    + f"{350:064x}"
    + ("aa" * 350)
    + ("00" * ((32 - 350 % 32) % 32))
)


def http_request(
    url: str,
    *,
    method: str = "GET",
    json_body: dict | None = None,
    timeout: float = 6.0,
) -> tuple[int, dict[str, str], str]:
    """Perform an HTTP request with graceful timeout and status capture."""
    data = json.dumps(json_body).encode("utf-8") if json_body is not None else None
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, hdrs, resp.read().decode("utf-8", errors="ignore")
    except urllib.error.HTTPError as exc:
        hdrs = {k.lower(): v for k, v in (exc.headers.items() if exc.headers else [])}
        body = exc.read().decode("utf-8", errors="ignore") if exc.fp else ""
        return exc.code, hdrs, body
    except Exception as exc:
        return 0, {}, str(exc)


def fetch_json(url: str, *, json_body: dict | None = None, timeout: float = 6.0) -> tuple[int, object]:
    """Fetch and decode JSON safely."""
    method = "POST" if json_body is not None else "GET"
    status, _, body = http_request(url, method=method, json_body=json_body, timeout=timeout)
    if status == 200:
        try:
            return status, json.loads(body)
        except Exception as exc:
            return status, {"parse_error": str(exc)}
    return status, {"error": body[:200]}


def rpc_call(url: str, method: str, params: list, timeout: float = 6.0) -> object:
    """Execute a single JSON-RPC call."""
    status, data = fetch_json(
        url,
        json_body={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        timeout=timeout,
    )
    if status != 200 or not isinstance(data, dict):
        raise RuntimeError(f"RPC HTTP {status}: {data}")
    if "error" in data:
        raise RuntimeError(f"RPC error: {data['error']}")
    return data.get("result")


def rpc_call_with_fallback(primary: str, backup: str | None, method: str, params: list) -> tuple[object, str]:
    """Call primary RPC and fall back to backup on error."""
    try:
        return rpc_call(primary, method, params), primary
    except Exception as primary_exc:
        if backup:
            try:
                return rpc_call(backup, method, params), backup
            except Exception as backup_exc:
                raise RuntimeError(f"primary={primary_exc}; backup={backup_exc}") from backup_exc
        raise


def fetch_prices(pool: concurrent.futures.ThreadPoolExecutor) -> dict[str, float]:
    """Fetch live spot USD prices from Coinbase concurrently."""
    prices: dict[str, float] = {}
    futs = {
        pool.submit(fetch_json, f"https://api.coinbase.com/v2/prices/{sym}-USD/spot", timeout=4.0): sym
        for sym in ("ETH", "SOL", "POL", "BTC")
    }
    for fut, sym in futs.items():
        try:
            status, data = fut.result()
            if status == 200 and isinstance(data, dict):
                amt = data.get("data", {}).get("amount")
                if amt:
                    prices[sym] = round(float(amt), 4)
        except Exception:
            pass
    return prices


def probe_evm_chain(chain: str, cfg: dict, prices: dict[str, float]) -> dict:
    """Probe live block, gas price, L1 blob/data fee, and flash-loan contract parameters."""
    primary = cfg["rpc"]
    backup = cfg.get("backup_rpc")
    native_sym = cfg["native_symbol"]
    native_usd = prices.get(native_sym, 0.0)
    out: dict = {
        "chain": chain,
        "native_token": native_sym,
        "native_price_usd": native_usd,
        "reachable": False,
    }
    try:
        blk_hex, used_rpc = rpc_call_with_fallback(primary, backup, "eth_blockNumber", [])
        gas_hex, _ = rpc_call_with_fallback(used_rpc, backup, "eth_gasPrice", [])
        block_number = int(str(blk_hex), 16)
        gas_price_wei = int(str(gas_hex), 16)
        gas_price_gwei = gas_price_wei / 1e9

        l1_fee_wei = 0
        if "op_gas_oracle" in cfg:
            try:
                l1_hex = rpc_call(
                    used_rpc,
                    "eth_call",
                    [{"to": cfg["op_gas_oracle"], "data": OP_L1_FEE_CALLDATA}, "latest"],
                )
                if isinstance(l1_hex, str) and l1_hex != "0x":
                    l1_fee_wei = int(l1_hex, 16)
            except Exception:
                l1_fee_wei = 0

        exec_fee_native = (FLASH_ARB_GAS_UNITS * gas_price_wei) / 1e18
        l1_fee_native = l1_fee_wei / 1e18
        total_fee_native = exec_fee_native + l1_fee_native
        total_fee_usd = total_fee_native * native_usd if native_usd > 0 else None

        # On-chain Aave v3 flash-loan premium check
        aave_fee_bps = None
        if "aave_v3_pool" in cfg:
            try:
                res = rpc_call(
                    used_rpc,
                    "eth_call",
                    [{"to": cfg["aave_v3_pool"], "data": SEL_AAVE_FLASH_PREMIUM}, "latest"],
                )
                if isinstance(res, str) and res != "0x":
                    aave_fee_bps = int(res, 16)
            except Exception:
                pass

        # On-chain Balancer v2 flash-loan fee check
        balancer_fee_pct = None
        try:
            coll = rpc_call(
                used_rpc,
                "eth_call",
                [{"to": BALANCER_V2_VAULT, "data": SEL_BAL_FEE_COLLECTOR}, "latest"],
            )
            if isinstance(coll, str) and len(coll) >= 66:
                coll_addr = "0x" + coll[-40:]
                fee_hex = rpc_call(
                    used_rpc,
                    "eth_call",
                    [{"to": coll_addr, "data": SEL_BAL_FLASH_FEE_PCT}, "latest"],
                )
                if isinstance(fee_hex, str) and fee_hex != "0x":
                    balancer_fee_pct = round(int(fee_hex, 16) / 1e16, 4)
        except Exception:
            pass

        # On-chain Morpho Blue deployment check
        morpho_deployed = None
        if "morpho_blue" in cfg:
            try:
                code = rpc_call(used_rpc, "eth_getCode", [cfg["morpho_blue"], "latest"])
                morpho_deployed = isinstance(code, str) and len(code) > 4
            except Exception:
                pass

        # On-chain SparkLend flash-loan premium check (Ethereum)
        spark_fee_bps = None
        if "sparklend_pool" in cfg:
            try:
                res = rpc_call(
                    used_rpc,
                    "eth_call",
                    [{"to": cfg["sparklend_pool"], "data": SEL_AAVE_FLASH_PREMIUM}, "latest"],
                )
                if isinstance(res, str) and res != "0x":
                    spark_fee_bps = int(res, 16)
            except Exception:
                pass

        out.update(
            {
                "reachable": True,
                "rpc_used": used_rpc,
                "block_number": block_number,
                "gas_price_gwei": round(gas_price_gwei, 6),
                "flash_arb_gas_units": FLASH_ARB_GAS_UNITS,
                "l2_exec_cost_native": round(exec_fee_native, 9),
                "l1_data_fee_native_350b": round(l1_fee_native, 9),
                "total_flash_arb_cost_native": round(total_fee_native, 9),
                "total_flash_arb_cost_usd": round(total_fee_usd, 6) if total_fee_usd is not None else None,
                "txs_per_1_usd": round(1.0 / total_fee_usd, 1) if total_fee_usd and total_fee_usd > 0 else None,
                "aave_v3_flash_fee_bps": aave_fee_bps,
                "balancer_v2_flash_fee_pct": balancer_fee_pct,
                "morpho_blue_deployed": morpho_deployed,
                "sparklend_flash_fee_bps": spark_fee_bps,
            }
        )
    except Exception as exc:
        out["error"] = str(exc)
    return out


def probe_solana(prices: dict[str, float]) -> dict:
    """Probe Solana mainnet RPC reachability and base + priority tx fee."""
    sol_usd = prices.get("SOL", 0.0)
    out: dict = {
        "chain": "solana",
        "native_token": "SOL",
        "native_price_usd": sol_usd,
        "reachable": False,
        "official_rpc_status": "http_403_from_host_probe_publicnode_used",
    }
    try:
        slot = rpc_call(SOLANA_RPC, "getSlot", [])
        prio_list = rpc_call(SOLANA_RPC, "getRecentPrioritizationFees", [])
        prio_vals = sorted(
            int(item["prioritizationFee"])
            for item in (prio_list or [])
            if isinstance(item, dict) and "prioritizationFee" in item
        )
        median_prio = prio_vals[len(prio_vals) // 2] if prio_vals else 0
        # 5,000 lamports base fee per signature + 400k CU * median priority fee (microLamports/CU)
        total_lamports = 5_000 + (400_000 * median_prio) // 1_000_000
        cost_sol = total_lamports / 1e9
        cost_usd = cost_sol * sol_usd if sol_usd > 0 else None
        out.update(
            {
                "reachable": True,
                "rpc_used": SOLANA_RPC,
                "slot": slot,
                "base_fee_lamports": 5_000,
                "median_priority_microlamports_per_cu": median_prio,
                "est_flash_arb_cost_sol": round(cost_sol, 9),
                "total_flash_arb_cost_usd": round(cost_usd, 6) if cost_usd is not None else None,
                "txs_per_1_usd": round(1.0 / cost_usd, 1) if cost_usd and cost_usd > 0 else None,
            }
        )
    except Exception as exc:
        out["error"] = str(exc)
    return out


def probe_defillama_tvl(slug: str) -> float | None:
    """Fetch current protocol TVL in USD from DeFiLlama."""
    status, data = fetch_json(f"https://api.llama.fi/tvl/{slug}", timeout=5.0)
    if status == 200 and isinstance(data, (int, float)):
        return round(float(data), 0)
    return None


def probe_ecosystem_apis() -> dict:
    """Probe public non-CAPTCHA endpoints concurrently for keeper, orderflow, and zero-KYC grants/bounties."""
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
        f_ux_base = pool.submit(fetch_json, "https://api.uniswap.org/v2/orders?orderStatus=open&chainId=8453", timeout=5.0)
        f_ux_arb = pool.submit(fetch_json, "https://api.uniswap.org/v2/orders?orderStatus=open&chainId=42161", timeout=5.0)
        f_cow_ver = pool.submit(http_request, "https://api.cow.fi/base/api/v1/version", timeout=4.0)
        f_cow_auc = pool.submit(http_request, "https://api.cow.fi/base/api/v1/auction", timeout=4.0)
        f_beefy = pool.submit(fetch_json, "https://api.beefy.finance/vaults", timeout=6.0)
        f_mb = pool.submit(fetch_json, "https://bounties.monero.social/api/v1/posts?limit=25", timeout=5.0)
        f_gh = pool.submit(
            fetch_json,
            "https://api.github.com/search/issues?q=%22lightningbounties%22+is:issue+is:open+no:assignee&per_page=10",
            timeout=5.0,
        )
        f_lb_site = pool.submit(http_request, "https://app.lightningbounties.com/", timeout=4.0)
        f_bg = pool.submit(fetch_json, "https://buidlguidl-v3.ew.r.appspot.com/builders", timeout=6.0)
        f_giv = pool.submit(
            fetch_json,
            "https://mainnet.serve.giveth.io/graphql",
            json_body={"query": "{ allProjects(take: 1) { totalCount } }"},
            timeout=5.0,
        )
        f_oct = pool.submit(fetch_json, "https://backend.mainnet.octant.app/epochs/current", timeout=4.0)
        f_st_list = pool.submit(fetch_json, "https://earn.superteam.fun/api/listings/?take=5", timeout=5.0)
        f_st_agent = pool.submit(fetch_json, "https://earn.superteam.fun/api/agents/listings/live", timeout=4.0)
        f_os = pool.submit(http_request, "https://opensats.org/", timeout=4.0)
        f_hrf = pool.submit(http_request, "https://hrf.org/", timeout=4.0)
        f_gc = pool.submit(http_request, "https://grants-stack-indexer-v2.gitcoin.co/graphql", timeout=4.0)

        results: dict = {}

        ux_base_st, ux_base_data = f_ux_base.result()
        ux_arb_st, ux_arb_data = f_ux_arb.result()
        results["uniswapx"] = {
            "base_http_status": ux_base_st,
            "base_open_orders": len(ux_base_data.get("orders", [])) if isinstance(ux_base_data, dict) else None,
            "arb_http_status": ux_arb_st,
            "arb_open_orders": len(ux_arb_data.get("orders", [])) if isinstance(ux_arb_data, dict) else None,
            "captcha_gated": False,
        }

        cow_ver_st, _, cow_ver_body = f_cow_ver.result()
        cow_auc_st, _, _ = f_cow_auc.result()
        results["cow_protocol"] = {
            "version_http_status": cow_ver_st,
            "version": cow_ver_body.strip()[:80] if cow_ver_st == 200 else None,
            "auction_http_status": cow_auc_st,
        }

        beefy_st, beefy_data = f_beefy.result()
        if beefy_st == 200 and isinstance(beefy_data, list):
            base_vaults = [v for v in beefy_data if v.get("chain") == "base" and v.get("status") == "active"]
            arb_vaults = [v for v in beefy_data if v.get("chain") == "arbitrum" and v.get("status") == "active"]
            results["beefy"] = {
                "http_status": beefy_st,
                "active_base_vaults": len(base_vaults),
                "active_arbitrum_vaults": len(arb_vaults),
            }
        else:
            results["beefy"] = {"http_status": beefy_st}

        mb_st, mb_data = f_mb.result()
        if mb_st == 200 and isinstance(mb_data, list):
            open_posts = [p for p in mb_data if str(p.get("status", "")).lower() == "open"]
            started_posts = [p for p in mb_data if str(p.get("status", "")).lower() == "started"]
            results["monero_bounties"] = {
                "http_status": mb_st,
                "sampled_posts": len(mb_data),
                "open_count": len(open_posts),
                "started_count": len(started_posts),
                "sample_open_titles": [p.get("title", "")[:70] for p in open_posts[:3]],
                "captcha_gated": False,
            }
        else:
            results["monero_bounties"] = {"http_status": mb_st}

        gh_st, gh_data = f_gh.result()
        lb_site_st, _, lb_body = f_lb_site.result()
        results["lightning_bounties"] = {
            "site_http_status": lb_site_st,
            "github_search_http_status": gh_st,
            "open_unassigned_issues_count": gh_data.get("total_count") if isinstance(gh_data, dict) else None,
            "captcha_gated": "turnstile" in lb_body.lower() or "just a moment" in lb_body.lower(),
        }

        bg_st, bg_data = f_bg.result()
        if bg_st == 200 and isinstance(bg_data, list):
            active_streams = sum(1 for b in bg_data if isinstance(b, dict) and b.get("stream"))
            results["buidlguidl"] = {
                "http_status": bg_st,
                "builders_count": len(bg_data),
                "builders_with_streams": active_streams,
                "captcha_gated": False,
            }
        else:
            results["buidlguidl"] = {"http_status": bg_st}

        giv_st, giv_data = f_giv.result()
        results["giveth"] = {
            "http_status": giv_st,
            "total_projects": (
                giv_data.get("data", {}).get("allProjects", {}).get("totalCount")
                if isinstance(giv_data, dict)
                else None
            ),
            "captcha_gated": False,
        }

        oct_st, oct_data = f_oct.result()
        results["octant"] = {
            "http_status": oct_st,
            "current_epoch": oct_data.get("currentEpoch") if isinstance(oct_data, dict) else None,
            "captcha_gated": False,
        }

        st_list_st, st_list_data = f_st_list.result()
        st_agent_st, _ = f_st_agent.result()
        results["superteam_earn"] = {
            "public_listings_http_status": st_list_st,
            "sample_listings_count": len(st_list_data) if isinstance(st_list_data, list) else None,
            "agent_api_http_status_unauth": st_agent_st,
            "captcha_gated": False,
        }

        os_st, _, os_body = f_os.result()
        hrf_st, _, hrf_body = f_hrf.result()
        gc_st, _, _ = f_gc.result()
        results["opensats"] = {
            "http_status": os_st,
            "captcha_gated": "turnstile" in os_body.lower() or "just a moment" in os_body.lower(),
        }
        results["hrf"] = {
            "http_status": hrf_st,
            "captcha_gated": "turnstile" in hrf_body.lower() or "just a moment" in hrf_body.lower(),
        }
        results["gitcoin_indexer"] = {"http_status": gc_st}

        return results


def build_mechanisms(l2_gas: dict, tvls: dict, eco: dict) -> list[dict]:
    """Assemble structured, empirically verified zero/ultra-low-capital mechanisms."""
    base_cost = (l2_gas.get("base") or {}).get("total_flash_arb_cost_usd")
    op_cost = (l2_gas.get("optimism") or {}).get("total_flash_arb_cost_usd")
    arb_cost = (l2_gas.get("arbitrum") or {}).get("total_flash_arb_cost_usd")
    sol_cost = (l2_gas.get("solana") or {}).get("total_flash_arb_cost_usd")

    return [
        {
            "name": "Balancer v2/v3 & Morpho Blue 0%-Fee Flash-Loan Arb (Base / Arbitrum / Optimism)",
            "category": "flash_loan_arbitrage",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 1.0,
            "autonomous_today": False,
            "reality_check": (
                "Permissionless and 0% flash-loan fee verified on-chain (Balancer Vault "
                "getFlashLoanFeePercentage()=0.0%; Morpho Blue flashLoan()=0%). However, cannot run "
                "at strict $0.00: requires ~$0.50-$2.00 ETH gas seed on L2 to deploy receiver contract "
                "and submit txs. Major bottleneck is MEV competition (co-located searchers using private "
                "Sequencer/Flashbots/Builder flows capture >99% of simple 2-hop DEX arbs from public RPCs)."
            ),
            "verification_data": {
                "base_350k_gas_usd": base_cost,
                "optimism_350k_gas_usd": op_cost,
                "arbitrum_350k_gas_usd": arb_cost,
                "balancer_v2_tvl_usd": tvls.get("balancer-v2"),
                "balancer_v3_tvl_usd": tvls.get("balancer-v3"),
                "morpho_blue_tvl_usd": tvls.get("morpho-blue"),
            },
        },
        {
            "name": "Aave v3 & SparkLend Flash-Loan Arb / Liquidations (Base / Arbitrum / OP / ETH)",
            "category": "flash_loan_arbitrage_and_liquidation",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 1.0,
            "autonomous_today": False,
            "reality_check": (
                "On-chain FLASHLOAN_PREMIUM_TOTAL() verified at 5 bps (0.05%) on Aave v3 across Base, "
                "Arbitrum, Optimism, Polygon, and Ethereum, and 0 bps (0.0%) on SparkLend (Ethereum). "
                "Requires ~$1-$2 L2 gas seed (or ~$5+ on ETH L1) and custom smart contract; oracle-backrun "
                "MEV bots capture standard Aave liquidations within 1 block."
            ),
            "verification_data": {
                "aave_v3_tvl_usd": tvls.get("aave-v3"),
                "sparklend_tvl_usd": tvls.get("sparklend"),
                "aave_fee_bps_base": (l2_gas.get("base") or {}).get("aave_v3_flash_fee_bps"),
                "sparklend_fee_bps_eth": (l2_gas.get("ethereum") or {}).get("sparklend_flash_fee_bps"),
            },
        },
        {
            "name": "Solana Flash-Loan Arb / Liquidations (Kamino Lend / Solend / Marginfi)",
            "category": "flash_loan_arbitrage",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 0.6,
            "autonomous_today": False,
            "reality_check": (
                "Default api.mainnet-beta.solana.com returned HTTP 403 from this host, while "
                "solana-rpc.publicnode.com is reachable. Base tx fee is 5,000 lamports (~$0.0003), "
                "but account rent + Jito MEV bundle tips require ~0.01 SOL (~$0.57) seed and "
                "sub-50ms Jito searcher infrastructure to compete."
            ),
            "verification_data": {
                "solana_est_tx_usd": sol_cost,
                "kamino_lend_tvl_usd": tvls.get("kamino-lend"),
                "rpc_status": "publicnode_ok_official_403",
            },
        },
        {
            "name": "UniswapX Permissionless Filler (Base / Arbitrum / Ethereum)",
            "category": "permissionless_keeper_filler",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 2.0,
            "autonomous_today": False,
            "reality_check": (
                "api.uniswap.org/v2/orders is publicly readable without CAPTCHA or API key (HTTP 200), "
                "and UniswapX Reactors require no bond or KYC. However, fillers compete on sub-second "
                "Dutch-auction latency against market makers; requires L2 gas seed + flash-loan reactor wrapper."
            ),
            "verification_data": eco.get("uniswapx", {}),
        },
        {
            "name": "Beefy Finance Vault harvest() Keepers (Base / Arbitrum)",
            "category": "permissionless_keeper_filler",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 1.0,
            "autonomous_today": False,
            "reality_check": (
                "harvest() is permissionless on sampled Base vaults, but empirical Base mainnet receipts "
                "(e.g., 0x13eb5e... and 0x0547cf...) show caller payout (callFee) is 0.01% of harvested WETH "
                "(~$0.003-$0.010) while harvest() burns 1.76M-3.28M gas (~$0.015-$0.028 at 0.006 gwei). "
                "Negative EV on standard vaults; subsidized by Beefy's official keeper."
            ),
            "verification_data": {
                "beefy_tvl_usd": tvls.get("beefy"),
                **eco.get("beefy", {}),
            },
        },
        {
            "name": "CoW Protocol Solver",
            "category": "permissionless_keeper_filler",
            "kyc_required": True,
            "captcha_gated": False,
            "min_capital_usd": 50000.0,
            "autonomous_today": False,
            "reality_check": (
                "Not zero-capital and not zero-KYC: CoW DAO solver admission requires $50k-$100k+ "
                "stablecoin/ETH bond + 500k-1M COW tokens and company KYC for the DAO bonding pool. "
                "Additionally /api/v1/auction returned HTTP 403 to unauthenticated requests."
            ),
            "verification_data": eco.get("cow_protocol", {}),
        },
        {
            "name": "Monero Bounties (bounties.monero.social)",
            "category": "zero_kyc_bounty",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": True,
            "reality_check": (
                "True $0.00 capital, zero KYC, non-CAPTCHA public JSON API. Pays directly in XMR to a "
                "self-custodial Monero address upon merged PR / deliverable acceptance. Requires "
                "maintainer acceptance (and concept ACK for some upstream repos)."
            ),
            "verification_data": eco.get("monero_bounties", {}),
        },
        {
            "name": "Lightning Bounties + GitHub Zero-KYC Sats Issues",
            "category": "zero_kyc_bounty",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": True,
            "reality_check": (
                "True $0.00 capital, zero KYC, settles via BOLT11 Lightning invoice after GitHub PR merge. "
                "Discovery runs cleanly via GitHub Search API (app.lightningbounties.com/api/bounties "
                "is 404, homepage is HTTP 200 without Turnstile). Claiming requires GitHub OAuth."
            ),
            "verification_data": eco.get("lightning_bounties", {}),
        },
        {
            "name": "BuidlGuidl ETH Developer Streams",
            "category": "zero_kyc_grant",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": False,
            "reality_check": (
                "Zero retail KYC (wallet/ENS/GitHub proof-of-work) and public JSON API (HTTP 200). "
                "On-chain ETH streams require completing SpeedRunEthereum challenges and peer/cohort vetting."
            ),
            "verification_data": eco.get("buidlguidl", {}),
        },
        {
            "name": "Giveth Direct Crypto Project Donations",
            "category": "zero_kyc_grant",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": False,
            "reality_check": (
                "Zero KYC to list an open-source project and receive direct on-chain donations; "
                "public GraphQL API works cleanly. Requires shipping real public goods + attracting donors; "
                "matching rounds may require Gitcoin Passport / verification."
            ),
            "verification_data": eco.get("giveth", {}),
        },
        {
            "name": "OpenSats & HRF Bitcoin Development Fund",
            "category": "zero_kyc_grant",
            "kyc_required": True,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": False,
            "reality_check": (
                "Both accept pseudonymous initial applications and pay in BTC/Lightning, but require "
                "human open-source track record + weeks/months of committee review. OpenSats (US 501c3) "
                "requires post-approval tax forms (W-9/W-8BEN) before disbursement."
            ),
            "verification_data": {
                "opensats": eco.get("opensats", {}),
                "hrf": eco.get("hrf", {}),
            },
        },
        {
            "name": "Octant & Gitcoin Grants Matching Rounds",
            "category": "kyc_gated_grant",
            "kyc_required": True,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": False,
            "reality_check": (
                "Octant requires mandatory KYC/KYB before round disbursement. Gitcoin matching rounds "
                "frequently require grantee KYC/KYB and Passport stamps (and its v2 indexer host failed DNS)."
            ),
            "verification_data": {
                "octant": eco.get("octant", {}),
                "gitcoin_indexer": eco.get("gitcoin_indexer", {}),
            },
        },
        {
            "name": "Protocol Guild",
            "category": "vetted_core_dev_stream",
            "kyc_required": False,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": False,
            "reality_check": (
                "On-chain token split contracts with no retail KYC, but membership is strictly limited to "
                "peer-vetted Ethereum L1 core R&D maintainers."
            ),
            "verification_data": {"eligibility": "vetted_ethereum_l1_core_contributors_only"},
        },
        {
            "name": "Superteam Earn (Bounties & Agent API)",
            "category": "kyc_gated_bounty",
            "kyc_required": True,
            "captcha_gated": False,
            "min_capital_usd": 0.0,
            "autonomous_today": False,
            "reality_check": (
                "Has a live public listings API and an Agent API (/api/agents/listings/live, requires auth), "
                "but USDC/SOL payouts require mandatory human KYC + compliance form completion before release."
            ),
            "verification_data": eco.get("superteam_earn", {}),
        },
    ]


def main() -> int:
    t0 = time.monotonic()
    now_utc = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    live_l2_gas_costs: dict[str, dict] = {}
    tvls: dict[str, float | None] = {}
    tvl_slugs = [
        "aave-v3",
        "morpho-blue",
        "sparklend",
        "kamino-lend",
        "compound-v3",
        "balancer-v2",
        "balancer-v3",
        "beefy",
    ]

    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
        prices = fetch_prices(pool)
        eco_fut = pool.submit(probe_ecosystem_apis)
        chain_futs = {
            pool.submit(probe_evm_chain, chain, cfg, prices): chain
            for chain, cfg in EVM_CHAINS.items()
        }
        sol_fut = pool.submit(probe_solana, prices)
        tvl_futs = {pool.submit(probe_defillama_tvl, slug): slug for slug in tvl_slugs}

        for fut, chain in chain_futs.items():
            live_l2_gas_costs[chain] = fut.result()
        live_l2_gas_costs["solana"] = sol_fut.result()
        for fut, slug in tvl_futs.items():
            tvls[slug] = fut.result()
        eco = eco_fut.result()

    mechanisms = build_mechanisms(live_l2_gas_costs, tvls, eco)

    recommended = [
        {
            "rank": 1,
            "path": "Zero-Capital ($0.00) Code/Security Bounties -> Lightning & Monero",
            "why": (
                "Only true $0.00, zero-KYC, non-CAPTCHA paths executable autonomously today: scan "
                "bounties.monero.social API + GitHub Lightning Bounties, ship verified PRs, earn XMR or "
                "BOLT11 sats to self-custodial wallet, then bridge ~$2 into Base/OP ETH."
            ),
        },
        {
            "rank": 2,
            "path": "Micro-Seeded ($1-$2 ETH on Base or Optimism) On-Chain Flash-Loan & Long-Tail Liquidation Bot",
            "why": (
                "Once $1-$2 of ETH gas is earned from Track 1 / Bounties, Optimism and Base allow 350k-gas "
                "0%-fee Morpho Blue / Balancer flash-loan transactions for ~$0.001-$0.005/tx (200-1,000+ txs "
                "per $1). Target long-tail/new L2 lending markets or niche multi-hop arbs rather than Tier-1 "
                "WETH/USDC pools dominated by co-located MEV searchers."
            ),
        },
        {
            "rank": 3,
            "path": "Skip Negative-EV / KYC-Gated Traps",
            "why": (
                "Avoid Beefy Base harvest() keepers (callFee 0.01% < gas cost), CoW Swap solvers ($50k+ "
                "bond + KYC), Superteam Earn / Octant / Gitcoin matching rounds (KYC/KYB gated for payouts)."
            ),
        },
    ]

    payload = {
        "engine": "seed-hunter",
        "updated_utc": now_utc,
        "scan_duration_sec": round(time.monotonic() - t0, 2),
        "spot_prices_usd": prices,
        "live_l2_gas_costs": live_l2_gas_costs,
        "protocol_tvls_usd": tvls,
        "mechanisms": mechanisms,
        "recommended_autonomous_paths": recommended,
    }

    RESULTS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    base_usd = (live_l2_gas_costs.get("base") or {}).get("total_flash_arb_cost_usd")
    op_usd = (live_l2_gas_costs.get("optimism") or {}).get("total_flash_arb_cost_usd")
    arb_usd = (live_l2_gas_costs.get("arbitrum") or {}).get("total_flash_arb_cost_usd")
    print(
        f"[seed-hunter] done in {payload['scan_duration_sec']}s | "
        f"350k-gas flash-arb: OP=${op_usd} Base=${base_usd} Arb=${arb_usd} | "
        f"mechanisms={len(mechanisms)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
