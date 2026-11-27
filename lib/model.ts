// Market-calibrated pre-token valuation model and category-tailored farm plan builder.

export interface SnapshotProtocol {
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
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number;
  watchlist: boolean;
  implied_value_usd: number;
  category_multiple: number;
  momentum_mult: number;
  maturity_mult: number;
  chain_mult: number;
  farm_steps: string[];
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

function median(values: number[]): number {
  if (values.length === 0) return 0.25;
  const s = values.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function daysBetween(asOf: string, listedAt: string | null): number {
  if (!listedAt) return 365;
  const a = Date.parse(asOf);
  const b = Date.parse(listedAt);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 365;
  return Math.max(1, Math.round((a - b) / 86_400_000));
}

function buildFarmSteps(p: SnapshotProtocol, isWatchlist: boolean): string[] {
  const cat = (p.category || 'DeFi').toLowerCase();
  const chain = p.chains[0] || 'Ethereum';
  const multi = p.chains.length > 1 ? ` across ${p.chains.slice(0, 3).join(', ')}` : ` on ${chain}`;
  const budget = isWatchlist ? '$500–$2,500' : '$200–$1,000';
  const gas = chain === 'Ethereum' ? '$8–$25 gas' : '$0.20–$2 gas';

  if (cat.includes('dex') || cat.includes('deriv') || cat.includes('perp')) {
    return [
      `Connect an active wallet on ${chain} and execute 3–5 organic swaps or perp trades totaling ${budget} (${gas}, 15 mins weekly).`,
      `Provide liquidity to a high-volume blue-chip pool on ${p.name}${multi} with ${budget} and hold for at least 30–60 days to accumulate LP weight.`,
      `Rebalance or claim fees once every 2 weeks rather than churning daily so wallet activity reads as sticky liquidity (~5 mins/biweekly).`,
      `Track points or volume tiers in ${p.name}'s interface before snapshots and keep positions open through major epoch cutoffs.`,
    ];
  }
  if (cat.includes('lend') || cat.includes('cdp')) {
    return [
      `Supply ${budget} of major collateral (ETH, WBTC, or USDC) into ${p.name}'s core market on ${chain} (${gas}, 10 mins setup).`,
      `Borrow 30%–45% LTV in stablecoins only if borrow incentives apply, keeping health factor safely above 2.0 to avoid liquidation risk.`,
      `Maintain the deposit continuously for 45–90 days across epochs, logging one modest repayment or top-up every 2–3 weeks (~5 mins).`,
      `Verify whether ${p.name} tracks both lender and borrower points${multi} and split activity across both sides if rewarded.`,
    ];
  }
  if (cat.includes('yield') || cat.includes('farm') || cat.includes('rwa')) {
    return [
      `Deposit ${budget} into ${p.name}'s flagship audited vault on ${chain} (${gas}, 10 mins) rather than illiquid experimental pools.`,
      `Hold vault shares undisturbed for 30–90 days to capture time-weighted yield and multiplier boosts without unnecessary withdrawal fees.`,
      `Compound or roll maturing positions once per month (~10 mins) and interact on secondary chains${multi} if cross-chain activity is tracked.`,
      `Monitor TVL inflows (${p.change_7d !== null ? `${p.change_7d > 0 ? '+' : ''}${p.change_7d.toFixed(1)}% 7d` : 'steady'}) weekly to avoid late dilution.`,
    ];
  }
  return [
    `Deploy ${budget} into ${p.name}'s primary contract on ${chain} (${gas}, 15 mins) to establish an early on-chain footprint.`,
    `Maintain active balance and repeat core protocol actions once per week over 6–10 weeks to build consistent epoch participation.`,
    `Use ${p.name}${multi} across at least 2 distinct weeks and avoid instant deposit-and-withdraw loops that sybil filters exclude.`,
    `Record wallet interactions and check governance or points announcements monthly ahead of any token generation event.`,
  ];
}

export function buildRadar(snapshot: Snapshot) {
  const watchSet = new Set(snapshot.watchlist);

  // 1. Calibrate empirical category MCap/TVL multiples from live-token protocols in the snapshot.
  const allRatios: number[] = [];
  const catRatios = new Map<string, number[]>();
  const liveComps: { slug: string; name: string; category: string; tvl_usd: number; mcap_usd: number; ratio: number }[] = [];

  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && (p.gecko_id !== null || p.symbol !== null)) {
      const ratio = Math.max(0.05, Math.min(2.5, p.mcap_usd / p.tvl_usd));
      allRatios.push(ratio);
      const cat = p.category || 'Other';
      if (!catRatios.has(cat)) catRatios.set(cat, []);
      catRatios.get(cat)!.push(ratio);
      liveComps.push({ slug: p.slug, name: p.name, category: cat, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, ratio: Number(ratio.toFixed(2)) });
    }
  }
  const globalMedian = median(allRatios);

  // 2. Select all watchlist protocols + clean pre-token early-stage protocols (no token recorded).
  const preToken: SnapshotProtocol[] = [];
  for (const p of snapshot.protocols) {
    if (watchSet.has(p.slug)) {
      preToken.push(p);
      continue;
    }
    if (p.gecko_id !== null || p.symbol !== null || (p.mcap_usd !== null && p.mcap_usd > 0)) continue;
    if (p.category && EXCLUDED_CATEGORIES.has(p.category)) continue;
    if (EXCHANGE_PREFIX.test(p.name) || WRAPPED_WORD.test(p.name)) continue;
    preToken.push(p);
  }

  // 3. Score each pre-token protocol purely from snapshot figures.
  const scored: BoardRow[] = preToken.map((p) => {
    const cat = p.category || 'Other';
    const ratios = catRatios.get(cat);
    const catMult = ratios && ratios.length >= 3 ? median(ratios) : globalMedian;
    const clampedMult = Number(Math.max(0.12, Math.min(1.4, catMult)).toFixed(3));

    const chg = p.change_7d === null ? 0 : Math.max(-50, Math.min(120, p.change_7d));
    const momentumMult = Number((1 + (chg / 100) * 0.45).toFixed(3));

    const ageDays = daysBetween(snapshot.as_of, p.listed_at);
    const maturityMult = Number((0.62 + (Math.min(ageDays, 1095) / 1095) * 0.38).toFixed(3));

    const chainMult = Number((1 + Math.min(Math.max(0, p.chains.length - 1), 5) * 0.04).toFixed(3));
    const implied = Math.max(1, Math.round(p.tvl_usd * clampedMult * momentumMult * maturityMult * chainMult));
    const isWl = watchSet.has(p.slug);

    return {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: cat,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: ageDays,
      watchlist: isWl,
      implied_value_usd: implied,
      category_multiple: clampedMult,
      momentum_mult: momentumMult,
      maturity_mult: maturityMult,
      chain_mult: chainMult,
      farm_steps: buildFarmSteps(p, isWl),
    };
  });

  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  for (let i = 0; i < scored.length; i++) scored[i]!.rank = i + 1;

  liveComps.sort((a, b) => b.mcap_usd - a.mcap_usd);

  const radarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    total_universe: snapshot.protocols.length,
    watchlist_count: snapshot.watchlist.length,
    global_median_multiple: Number(globalMedian.toFixed(3)),
    rows: scored,
    live_comps: liveComps.slice(0, 24),
  };

  return { board: scored, radarData };
}
