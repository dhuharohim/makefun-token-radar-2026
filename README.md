# LaunchScope — Pre-Token Valuation & Farm Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/dhuharohim/makefun-token-radar-2026/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/dhuharohim/makefun-token-radar-2026/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A comps-calibrated pre-token DeFi launch radar and static dashboard built for the [make.fun `token-radar-01` bounty](https://make.fun/bounty/token-radar-01).

## Valuation Model

- Derives category-specific median `MCap / TVL` multiples empirically from the snapshot's own live-token protocols
- Adjusts for 7-day TVL momentum, protocol operating maturity (`listed_at`), and multi-chain footprint
- Generates concrete, cost- and time-bounded farming plans tailored to each protocol's category and chains

## Run

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```
