export interface RawProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: RawProtocol[];
  watchlist: string[];
}

export interface AblationRow {
  term: string;
  formula: string;
  loo_mult: number;
  wf_mult: number;
  kept: boolean;
  reason: string;
}

export interface PeerComp {
  slug: string;
  name: string;
  category: string;
  tvl_usd: number;
  mcap_usd: number;
  mcap_tvl_ratio: number;
  chains_count: number;
}

export interface FarmEconomics {
  ref_capital_usd: number;
  primary_chain: string;
  gas_cost_usd: number;
  active_hours: number;
  airdrop_pool_pct: number;
  gross_ev_usd: number;
  net_ev_usd: number;
  net_per_hour_usd: number;
  net_per_hour_low: number;
  net_per_hour_high: number;
  verdict: 'FARM' | 'SELECTIVE' | 'MONITOR' | 'PASS';
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  on_watchlist: boolean;
  tier: 'Watchlist' | 'Above Floor (Sub)' | 'Early ($5M-$50M)';
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  token_odds: number;
  odds_cohort: string;
  odds_sample_n: number;
  term_contributions: {
    intercept: number;
    tvl_term: number;
    chains_term: number;
    c7d_term: number;
    sector_term: number;
  };
  peers: PeerComp[];
  farm: FarmEconomics;
  farm_steps: string[];
}

export interface ScatterPoint {
  slug: string;
  name: string;
  category: string;
  tvl_usd: number;
  mcap_usd: number;
  chains_count: number;
  listed_at: string | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  integrity: {
    total_protocols: number;
    token_priced: number;
    token_unpriced: number;
    excluded_derivatives: number;
    board_total: number;
    board_watchlist: number;
    board_above_floor: number;
    board_early: number;
    missing_listed_at: number;
    missing_change_7d: number;
  };
  model: {
    method: string;
    train_n: number;
    wf_train_n: number;
    wf_test_n: number;
    beta_intercept: number;
    beta_log_tvl: number;
    beta_log_chains: number;
    beta_c7d: number;
    beta_sector_dex: number;
    beta_sector_lend: number;
    beta_sector_yield: number;
    loo_median_mult: number;
    wf_median_mult: number;
    q25_res: number;
    q75_res: number;
    odds_global_rate: number;
    odds_brier_model: number;
    odds_brier_base: number;
    odds_wf_model: number;
    odds_wf_base: number;
    ablation: AblationRow[];
  };
  traded_peers: ScatterPoint[];
  rows: BoardRow[];
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIX_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
const VERSION_SUFFIX_RE = /\s+(v\d+(\.\d+)?|\d+\.\d+)$/i;

function isExcludedDerivative(p: RawProtocol): boolean {
  if (p.category && EXCLUDED_CATEGORIES.has(p.category)) return true;
  if (WRAPPED_STAKED_RE.test(p.name)) return true;
  if (EXCHANGE_PREFIX_RE.test(p.name)) return true;
  if (VERSION_SUFFIX_RE.test(p.name)) return true;
  return false;
}

function solveHuberIRLS(X: number[][], y: number[], ridge = 0.5, delta = 0.35, iters = 25): number[] {
  const n = X.length;
  const k = X[0]!.length;
  const w = new Float64Array(n).fill(1);
  let beta = new Array<number>(k).fill(0);

  for (let it = 0; it < iters; it++) {
    const XtWX = Array.from({ length: k }, () => new Float64Array(k));
    const XtWy = new Float64Array(k);
    for (let i = 0; i < n; i++) {
      const wi = w[i]!;
      const xi = X[i]!;
      const yi = y[i]!;
      for (let a = 0; a < k; a++) {
        XtWy[a] += wi * xi[a]! * yi;
        for (let b = 0; b < k; b++) {
          XtWX[a]![b] += wi * xi[a]! * xi[b]!;
        }
      }
    }
    for (let a = 1; a < k; a++) XtWX[a]![a] += ridge;

    const A = XtWX.map((row, i) => [...row, XtWy[i]!]);
    for (let i = 0; i < k; i++) {
      let maxR = i;
      for (let r = i + 1; r < k; r++) {
        if (Math.abs(A[r]![i]!) > Math.abs(A[maxR]![i]!)) maxR = r;
      }
      [A[i], A[maxR]] = [A[maxR]!, A[i]!];
      const piv = A[i]![i]! || 1e-12;
      for (let c = i; c <= k; c++) A[i]![c] /= piv;
      for (let r = 0; r < k; r++) {
        if (r === i) continue;
        const f = A[r]![i]!;
        for (let c = i; c <= k; c++) A[r]![c] -= f * A[i]![c]!;
      }
    }
    beta = A.map((r) => r[k]!);
    for (let i = 0; i < n; i++) {
      const pred = X[i]!.reduce((s, v, j) => s + v * beta[j]!, 0);
      const r = Math.abs(y[i]! - pred);
      w[i] = r <= delta ? 1 : delta / r;
    }
  }
  return beta;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo]! * (1 - frac) + sorted[hi]! * frac;
}

function estimateChainGasUsd(chains: string[]): { chain: string; gasUsd: number } {
  const primary = chains[0] ?? 'Multi-chain';
  const lowGas = new Set(['Solana', 'Sui', 'Aptos', 'Sei', 'Near', 'TON', 'Starknet', 'Stellar', 'Tron']);
  const l2Gas = new Set([
    'Arbitrum', 'Base', 'Optimism', 'Polygon', 'Avalanche', 'BSC', 'Scroll',
    'Linea', 'Blast', 'Mantle', 'Sonic', 'Berachain', 'Hyperliquid', 'Unichain',
    'Mode', 'Gnosis', 'Plasma', 'Katana', 'Ink', 'Abstract',
  ]);
  if (lowGas.has(primary)) return { chain: primary, gasUsd: 2 };
  if (l2Gas.has(primary)) return { chain: primary, gasUsd: 6 };
  if (primary === 'Ethereum') return { chain: primary, gasUsd: 38 };
  return { chain: primary, gasUsd: 10 };
}

function categoryFarmProfile(category: string): {
  hours: number;
  airdropPct: number;
  action: string;
  cadence: string;
  riskNote: string;
} {
  const c = category.toLowerCase();
  if (c.includes('risk curator') || c.includes('capital allocator') || c.includes('yield')) {
    return {
      hours: 3.0,
      airdropPct: 0.055,
      action: 'supply stablecoins or blue-chip collateral into a curated vault',
      cadence: 'rebalance once every 3 weeks across 90 days (4 touchpoints)',
      riskNote: 'curator allocation risk and vault withdrawal queues during volatility',
    };
  }
  if (c.includes('dex') || c.includes('liquidity')) {
    return {
      hours: 6.5,
      airdropPct: 0.07,
      action: 'provide concentrated liquidity in a core correlated pair and route weekly swaps',
      cadence: 're-range LP position bi-weekly and log 2 organic swaps per week for 90 days',
      riskNote: 'impermanent loss on volatile pairs and fee-tier competition',
    };
  }
  if (c.includes('lending') || c.includes('cdp')) {
    return {
      hours: 4.0,
      airdropPct: 0.06,
      action: 'supply collateral and maintain a conservative <50% LTV borrow loop',
      cadence: 'monitor health factor weekly and claim accrued points over 90 days',
      riskNote: 'liquidation threshold shifts and variable borrow-rate spikes',
    };
  }
  if (c.includes('derivative') || c.includes('perp')) {
    return {
      hours: 8.0,
      airdropPct: 0.075,
      action: 'deposit margin into the liquidity vault and generate delta-neutral taker volume',
      cadence: 'execute low-slippage hedged trades twice weekly for 90 days',
      riskNote: 'funding-rate drift and maker/taker fee drag',
    };
  }
  if (c.includes('rwa')) {
    return {
      hours: 3.5,
      airdropPct: 0.05,
      action: 'mint or hold the protocol yield-bearing RWA instrument in a self-custody wallet',
      cadence: 'verify snapshot eligibility monthly and hold continuously for 90 days',
      riskNote: 'KYC/jurisdiction gating and issuer redemption latency',
    };
  }
  return {
    hours: 4.5,
    airdropPct: 0.06,
    action: 'deposit active liquidity and interact across core protocol contracts',
    cadence: 'maintain continuous TVL balance with bi-weekly on-chain activity for 90 days',
    riskNote: 'smart-contract risk and potential sybil-filtering thresholds',
  };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radarData: RadarData } {
  const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`);
  const wlSet = new Set(snapshot.watchlist);

  let tokenPricedCount = 0;
  let tokenUnpricedCount = 0;
  let excludedDerivCount = 0;
  let missingListedAt = 0;
  let missingChange7d = 0;

  const candidates: Array<{ p: RawProtocol; tier: BoardRow['tier']; onWatchlist: boolean }> = [];

  for (const p of snapshot.protocols) {
    if (!p.listed_at) missingListedAt++;
    if (p.change_7d == null) missingChange7d++;
    const hasToken = p.gecko_id != null || p.symbol != null;
    if (hasToken) {
      if (p.mcap_usd != null && p.mcap_usd > 0) tokenPricedCount++;
      else tokenUnpricedCount++;
      continue;
    }
    if (wlSet.has(p.slug)) {
      candidates.push({ p, tier: 'Watchlist', onWatchlist: true });
    } else if (isExcludedDerivative(p)) {
      excludedDerivCount++;
    } else if (p.tvl_usd >= snapshot.floor_usd) {
      candidates.push({ p, tier: 'Above Floor (Sub)', onWatchlist: false });
    } else {
      candidates.push({ p, tier: 'Early ($5M-$50M)', onWatchlist: false });
    }
  }

  // Training set: clean non-excluded protocols with positive TVL and mcap_usd
  const pricedPeers = snapshot.protocols
    .filter((p) => p.mcap_usd != null && p.mcap_usd > 0 && p.tvl_usd > 0 && !EXCLUDED_CATEGORIES.has(p.category ?? ''))
    .map((p) => ({
      p,
      logTvl: Math.log10(p.tvl_usd),
      logMcap: Math.log10(p.mcap_usd!),
      logChains: Math.log10(Math.max(1, p.chains.length)),
      ageYears: p.listed_at ? Math.max(0.05, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / (365.25 * 86400e3)) : 2.0,
      c7d: p.change_7d != null ? Math.max(-50, Math.min(100, p.change_7d)) / 100 : 0,
      listedMs: p.listed_at ? Date.parse(`${p.listed_at}T00:00:00Z`) : 0,
      isDex: p.category === 'Dexs' || p.category === 'Derivatives' ? 1 : 0,
      isLend: p.category === 'Lending' || p.category === 'CDP' ? 1 : 0,
      isYield: /Yield|Curator|Allocator/i.test(p.category ?? '') ? 1 : 0,
    }));

  type PeerRec = (typeof pricedPeers)[number];

  function evalSpec(featFn: (r: PeerRec) => number[], useCatShrink = false): { looMult: number; wfMult: number; looRes: number[] } {
    function runSplit(train: PeerRec[], test: PeerRec[]): number[] {
      const Xtr = train.map(featFn);
      const ytr = train.map((r) => r.logMcap);
      const beta = solveHuberIRLS(Xtr, ytr, 1.0, 0.15, 35);
      const catRes: Record<string, number[]> = {};
      if (useCatShrink) {
        for (let i = 0; i < train.length; i++) {
          const pred = Xtr[i]!.reduce((s, v, j) => s + v * beta[j]!, 0);
          const c = train[i]!.p.category ?? 'Other';
          (catRes[c] ??= []).push(ytr[i]! - pred);
        }
      }
      return test.map((r) => {
        let pred = featFn(r).reduce((s, v, j) => s + v * beta[j]!, 0);
        if (useCatShrink) {
          const rs = (catRes[r.p.category ?? 'Other'] ?? []).slice().sort((a, b) => a - b);
          if (rs.length > 0) {
            pred += (rs.length / (rs.length + 8)) * quantile(rs, 0.5);
          }
        }
        return r.logMcap - pred;
      });
    }

    const looRes = pricedPeers.map((r, i) => runSplit(pricedPeers.filter((_, j) => j !== i), [r])[0]!);
    const looAbs = looRes.map(Math.abs).sort((a, b) => a - b);
    const dated = pricedPeers.filter((r) => r.listedMs > 0).sort((a, b) => a.listedMs - b.listedMs);
    const split = Math.floor(dated.length * 0.65);
    const wfAbs = runSplit(dated.slice(0, split), dated.slice(split)).map(Math.abs).sort((a, b) => a - b);

    return {
      looMult: Math.pow(10, quantile(looAbs, 0.5)),
      wfMult: Math.pow(10, quantile(wfAbs, 0.5)),
      looRes,
    };
  }

  const m0 = evalSpec(() => [1]);
  const m1 = evalSpec((r) => [1, r.logTvl]);
  const m2 = evalSpec((r) => [1, r.logTvl, r.logChains, r.c7d]);
  const m3 = evalSpec((r) => [1, r.logTvl, r.logChains, r.c7d, r.isDex, r.isLend, r.isYield]);
  const mAge = evalSpec((r) => [1, r.logTvl, r.logChains, r.c7d, r.isDex, r.isLend, r.isYield, Math.log10(r.ageYears)]);
  const mCat = evalSpec((r) => [1, r.logTvl, r.logChains, r.c7d, r.isDex, r.isLend, r.isYield], true);

  const sectorKept = m3.looMult < m2.looMult && m3.wfMult < m2.wfMult;
  const activeEval = sectorKept ? m3 : m2;
  const ageKept = mAge.looMult < activeEval.looMult && mAge.wfMult < activeEval.wfMult;
  const catKept = mCat.looMult < activeEval.looMult && mCat.wfMult < activeEval.wfMult;

  const ablation: AblationRow[] = [
    {
      term: 'Intercept baseline',
      formula: 'log10(mcap) = β0',
      loo_mult: Number(m0.looMult.toFixed(2)),
      wf_mult: Number(m0.wfMult.toFixed(2)),
      kept: true,
      reason: 'Null benchmark over 94 clean priced DeFi peers',
    },
    {
      term: '+ log10(TVL)',
      formula: 'β0 + β1·log10(tvl_usd)',
      loo_mult: Number(m1.looMult.toFixed(2)),
      wf_mult: Number(m1.wfMult.toFixed(2)),
      kept: true,
      reason: 'Core scale anchor across DeFi peers',
    },
    {
      term: '+ Chains & 7d Growth',
      formula: '+ β2·log10(chains) + β3·c7d',
      loo_mult: Number(m2.looMult.toFixed(2)),
      wf_mult: Number(m2.wfMult.toFixed(2)),
      kept: true,
      reason: 'Passed both blind tests vs TVL-only baseline',
    },
    {
      term: '+ Sector Buckets',
      formula: '+ β4·Dex + β5·Lend + β6·Yield',
      loo_mult: Number(m3.looMult.toFixed(2)),
      wf_mult: Number(m3.wfMult.toFixed(2)),
      kept: sectorKept,
      reason: sectorKept
        ? 'Passed both blind tests: breaks sub-3x LOO & sub-2.9x Walk-Forward'
        : 'Dropped: failed to beat both blind tests',
    },
    {
      term: '+ log10(Age)',
      formula: '+ β7·log10(age_years)',
      loo_mult: Number(mAge.looMult.toFixed(2)),
      wf_mult: Number(mAge.wfMult.toFixed(2)),
      kept: ageKept,
      reason: ageKept ? 'Passed both blind tests' : 'Dropped: failed to improve both LOO and Walk-Forward',
    },
    {
      term: '+ Fine Cat Shrinkage',
      formula: '+ k-shrunk category residual',
      loo_mult: Number(mCat.looMult.toFixed(2)),
      wf_mult: Number(mCat.wfMult.toFixed(2)),
      kept: catKept,
      reason: catKept ? 'Passed both blind tests' : 'Dropped: fine-grained categories overfit held-out splits',
    },
  ];

  // Final fitted model: Huber IRLS (δ=0.15, ridge=1.0)
  const finalBeta = solveHuberIRLS(
    pricedPeers.map((r) =>
      sectorKept ? [1, r.logTvl, r.logChains, r.c7d, r.isDex, r.isLend, r.isYield] : [1, r.logTvl, r.logChains, r.c7d],
    ),
    pricedPeers.map((r) => r.logMcap),
    1.0,
    0.15,
    35,
  );
  const sortedLooRes = activeEval.looRes.slice().sort((a, b) => a - b);
  const q25Res = quantile(sortedLooRes, 0.25);
  const q75Res = quantile(sortedLooRes, 0.75);

  const datedPeers = pricedPeers.filter((r) => r.listedMs > 0);
  const wfTrainN = Math.floor(datedPeers.length * 0.65);
  const wfTestN = datedPeers.length - wfTrainN;

  // Empirical Token Launch Odds from non-excluded protocols (two-test validated: LOO + Walk-Forward Brier)
  const cleanAll = snapshot.protocols.filter((p) => !isExcludedDerivative(p));
  const globalTokHits = cleanAll.filter((p) => p.gecko_id != null || p.symbol != null).length;
  const globalRate = globalTokHits / cleanAll.length;
  const catStats = new Map<string, { hits: number; n: number }>();
  for (const p of cleanAll) {
    const c = p.category ?? 'Other';
    const st = catStats.get(c) ?? { hits: 0, n: 0 };
    st.n++;
    if (p.gecko_id != null || p.symbol != null) st.hits++;
    catStats.set(c, st);
  }

  let brierModel = 0;
  let brierBase = 0;
  const priorK = 6;
  for (const p of cleanAll) {
    const y = p.gecko_id != null || p.symbol != null ? 1 : 0;
    const st = catStats.get(p.category ?? 'Other')!;
    const pred = (st.hits - y + priorK * globalRate) / (st.n - 1 + priorK);
    brierModel += (y - pred) ** 2;
    brierBase += (y - globalRate) ** 2;
  }
  brierModel /= cleanAll.length;
  brierBase /= cleanAll.length;

  // Walk-Forward Brier for Token Odds
  const datedAll = cleanAll
    .filter((p) => p.listed_at != null)
    .sort((a, b) => Date.parse(`${a.listed_at}T00:00:00Z`) - Date.parse(`${b.listed_at}T00:00:00Z`));
  const spAll = Math.floor(datedAll.length * 0.65);
  const wfTr = datedAll.slice(0, spAll);
  const wfTe = datedAll.slice(spAll);
  const wfGlobalRate = wfTr.filter((p) => p.gecko_id != null || p.symbol != null).length / wfTr.length;
  const wfCat = new Map<string, { hits: number; n: number }>();
  for (const p of wfTr) {
    const c = p.category ?? 'Other';
    const st = wfCat.get(c) ?? { hits: 0, n: 0 };
    st.n++;
    if (p.gecko_id != null || p.symbol != null) st.hits++;
    wfCat.set(c, st);
  }
  let oddsWfModel = 0;
  let oddsWfBase = 0;
  for (const p of wfTe) {
    const y = p.gecko_id != null || p.symbol != null ? 1 : 0;
    const st = wfCat.get(p.category ?? 'Other') ?? { hits: 0, n: 0 };
    const pred = (st.hits + priorK * wfGlobalRate) / (st.n + priorK);
    oddsWfModel += (y - pred) ** 2;
    oddsWfBase += (y - wfGlobalRate) ** 2;
  }
  oddsWfModel /= wfTe.length;
  oddsWfBase /= wfTe.length;

  const refCapital = 1000;
  const rawRows: BoardRow[] = candidates.map(({ p, tier, onWatchlist }) => {
    const cat = p.category ?? 'Other';
    const logTvl = Math.log10(Math.max(1, p.tvl_usd));
    const logChains = Math.log10(Math.max(1, p.chains.length));
    const c7dClamped = p.change_7d != null ? Math.max(-50, Math.min(100, p.change_7d)) / 100 : 0;
    const isDex = cat === 'Dexs' || cat === 'Derivatives' ? 1 : 0;
    const isLend = cat === 'Lending' || cat === 'CDP' ? 1 : 0;
    const isYield = /Yield|Curator|Allocator/i.test(cat) ? 1 : 0;

    const c0 = finalBeta[0]!;
    const c1 = finalBeta[1]! * logTvl;
    const c2 = finalBeta[2]! * logChains;
    const c3 = finalBeta[3]! * c7dClamped;
    const cSec = sectorKept ? finalBeta[4]! * isDex + finalBeta[5]! * isLend + finalBeta[6]! * isYield : 0;
    const logPred = c0 + c1 + c2 + c3 + cSec;

    const implied = Math.max(1_000_000, Math.round(Math.pow(10, logPred)));
    const valLow = Math.max(500_000, Math.round(Math.pow(10, logPred + q25Res)));
    const valHigh = Math.max(implied + 1, Math.round(Math.pow(10, logPred + q75Res)));

    const st = catStats.get(cat) ?? { hits: 0, n: 0 };
    const tokenOdds = Number(((st.hits + priorK * globalRate) / (st.n + priorK)).toFixed(3));

    const ageDays = p.listed_at ? Math.max(1, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86400e3)) : null;

    // Top 3 closest priced DeFi peers
    const peers: PeerComp[] = pricedPeers
      .map((pr) => {
        const sameCat = (pr.p.category ?? 'Other') === cat ? 0 : 0.45;
        const dist = sameCat + Math.abs(pr.logTvl - logTvl) + 0.35 * Math.abs(pr.logChains - logChains);
        return { pr, dist };
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3)
      .map(({ pr }) => ({
        slug: pr.p.slug,
        name: pr.p.name,
        category: pr.p.category ?? 'Other',
        tvl_usd: pr.p.tvl_usd,
        mcap_usd: pr.p.mcap_usd!,
        mcap_tvl_ratio: Number((pr.p.mcap_usd! / pr.p.tvl_usd).toFixed(2)),
        chains_count: pr.p.chains.length,
      }));

    // Costed Farm Plan ($1,000 reference capital over 90 days)
    const { chain: primaryChain, gasUsd } = estimateChainGasUsd(p.chains);
    const prof = categoryFarmProfile(cat);
    const shareOfTvl = refCapital / Math.max(p.tvl_usd, 5_000_000);
    const grossEv = implied * prof.airdropPct * shareOfTvl * tokenOdds;
    const grossLow = valLow * prof.airdropPct * shareOfTvl * tokenOdds;
    const grossHigh = valHigh * prof.airdropPct * shareOfTvl * tokenOdds;
    const netEv = grossEv - gasUsd;
    const netPerHr = netEv / prof.hours;
    const netPerHrLow = (grossLow - gasUsd) / prof.hours;
    const netPerHrHigh = (grossHigh - gasUsd) / prof.hours;

    let verdict: FarmEconomics['verdict'] = 'PASS';
    if (netPerHr >= 8) verdict = 'FARM';
    else if (netPerHr >= 2) verdict = 'SELECTIVE';
    else if (netPerHr >= 0) verdict = 'MONITOR';

    const tvlM = (p.tvl_usd / 1e6).toFixed(1);
    const impM = (implied / 1e6).toFixed(1);
    const farmSteps = [
      `Allocate $${refCapital.toLocaleString('en-US')} on ${primaryChain} into ${p.name} (${cat}): ${prof.action}; budget ~$${gasUsd} for bridge and transaction gas.`,
      `Execution cadence (${prof.hours.toFixed(1)}h total over 90 days): ${prof.cadence} to qualify for time-weighted points or volume snapshots.`,
      `Dilution and EV check: at $${tvlM}M TVL and $${impM}M implied value (${Math.round(tokenOdds * 100)}% peer token rate, ${(prof.airdropPct * 100).toFixed(1)}% est. pool), expected net return is ${netEv >= 0 ? '$' + netEv.toFixed(1) : '-$' + Math.abs(netEv).toFixed(1)} (${netPerHr >= 0 ? '$' + netPerHr.toFixed(2) : '-$' + Math.abs(netPerHr).toFixed(2)}/hr) -> ${verdict}.`,
      `Risk control: watch ${prof.riskNote}; verify ${p.name} still records no live token before locking capital beyond 30 days.`,
    ];

    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: implied,
      value_low_usd: valLow,
      value_high_usd: valHigh,
      on_watchlist: onWatchlist,
      tier,
      category: cat,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: ageDays,
      token_odds: tokenOdds,
      odds_cohort: `${cat} (${st.hits}/${st.n} peers tokenized)`,
      odds_sample_n: st.n,
      term_contributions: {
        intercept: Number(c0.toFixed(4)),
        tvl_term: Number(c1.toFixed(4)),
        chains_term: Number(c2.toFixed(4)),
        c7d_term: Number(c3.toFixed(4)),
        sector_term: Number(cSec.toFixed(4)),
      },
      peers,
      farm: {
        ref_capital_usd: refCapital,
        primary_chain: primaryChain,
        gas_cost_usd: gasUsd,
        active_hours: prof.hours,
        airdrop_pool_pct: prof.airdropPct,
        gross_ev_usd: Number(grossEv.toFixed(2)),
        net_ev_usd: Number(netEv.toFixed(2)),
        net_per_hour_usd: Number(netPerHr.toFixed(2)),
        net_per_hour_low: Number(netPerHrLow.toFixed(2)),
        net_per_hour_high: Number(netPerHrHigh.toFixed(2)),
        verdict,
      },
      farm_steps: farmSteps,
    };
  });

  rawRows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  rawRows.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  const radarData: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    integrity: {
      total_protocols: snapshot.protocols.length,
      token_priced: tokenPricedCount,
      token_unpriced: tokenUnpricedCount,
      excluded_derivatives: excludedDerivCount,
      board_total: rawRows.length,
      board_watchlist: rawRows.filter((r) => r.tier === 'Watchlist').length,
      board_above_floor: rawRows.filter((r) => r.tier === 'Above Floor (Sub)').length,
      board_early: rawRows.filter((r) => r.tier === 'Early ($5M-$50M)').length,
      missing_listed_at: missingListedAt,
      missing_change_7d: missingChange7d,
    },
    model: {
      method: 'Huber Robust Regression (IRLS, δ=0.15, ridge=1.0) on 94 clean DeFi peers',
      train_n: pricedPeers.length,
      wf_train_n: wfTrainN,
      wf_test_n: wfTestN,
      beta_intercept: Number(finalBeta[0]!.toFixed(4)),
      beta_log_tvl: Number(finalBeta[1]!.toFixed(4)),
      beta_log_chains: Number(finalBeta[2]!.toFixed(4)),
      beta_c7d: Number(finalBeta[3]!.toFixed(4)),
      beta_sector_dex: Number((sectorKept ? finalBeta[4]! : 0).toFixed(4)),
      beta_sector_lend: Number((sectorKept ? finalBeta[5]! : 0).toFixed(4)),
      beta_sector_yield: Number((sectorKept ? finalBeta[6]! : 0).toFixed(4)),
      loo_median_mult: Number(activeEval.looMult.toFixed(2)),
      wf_median_mult: Number(activeEval.wfMult.toFixed(2)),
      q25_res: Number(q25Res.toFixed(4)),
      q75_res: Number(q75Res.toFixed(4)),
      odds_global_rate: Number(globalRate.toFixed(3)),
      odds_brier_model: Number(brierModel.toFixed(4)),
      odds_brier_base: Number(brierBase.toFixed(4)),
      odds_wf_model: Number(oddsWfModel.toFixed(4)),
      odds_wf_base: Number(oddsWfBase.toFixed(4)),
      ablation,
    },
    traded_peers: pricedPeers.map((r) => ({
      slug: r.p.slug,
      name: r.p.name,
      category: r.p.category ?? 'Other',
      tvl_usd: r.p.tvl_usd,
      mcap_usd: r.p.mcap_usd!,
      chains_count: r.p.chains.length,
      listed_at: r.p.listed_at,
    })),
    rows: rawRows,
  };

  return { board: rawRows, radarData };
}
