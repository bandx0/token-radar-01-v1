# token-radar-01-v1

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/bright-gecko-95/token-radar-01-v1/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/bright-gecko-95/token-radar-01-v1/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar v1.2 — a token launch radar for the [token-radar-01 bounty](https://make.fun/bounty/token-radar-01). It reads the sealed DefiLlama snapshot (758 protocols, as of 2026-11-14), fits a value model from the launch-shape live-token peers, and ranks the 198 launch-shape pre-token protocols by implied value, each with a costed farm plan and a FARM / THIN / SKIP verdict. The 144 excluded-shape pre-token protocols (exchanges, bridges, wrapped/staked products) are set aside in their own lane — never ranked, no implied value, no verdict — and the 416 live-token protocols sit in theirs.

## The model (fitted at run time, nothing hand-kept)

- **Three candidates, one shipped:** the ensemble (geometric mean of the log-log curve and the category median Mcap/TVL multiple), the TVL-only log-log curve, and the v1.1 full model (curve × category × growth × age). All three are validated the same way — strict chronological walk-forward (oldest 70% fit, newest 30% tested) and leave-one-out — and the board ships the best walk-forward. On this snapshot the plain curve wins (walk-forward ×4.75, leave-one-out ×3.00); the ensemble loses (×5.29 / ×3.78) because the category medians are noisy on 90 peers, and the full model sits between them (×4.90 / ×3.21). The comparison table is embedded in the data and shown in the Model section — the ensemble idea was tested, not assumed.
- **Log-log curve:** log(mcap) = a + b × log(TVL), OLS on the 94 launch-shape live-token peers with a positive market cap (the CEX / Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking categories are not comparable launches, so they are left out of the fit), MAD-trimmed twice to 90 peers so the mcap/TVL outliers (mean 5.0, median 0.205) cannot drag the curve. Fitted slope ≈ 0.44 — value grows sublinearly with TVL.
- **Confidence intervals:** every implied value is a point estimate plus a 68% interval from the shipped model's leave-one-out log-error spread (σ ≈ 1.72): implied × exp(±σ), about 0.18×–5.6× around the point. Wide, because TVL alone predicts a market cap only within ~3× at the median — a single number would be false precision.
- **Token odds:** a logistic regression on all 758 protocols — standardised log TVL, standardised log(1+age), and the category token-share (shrunk toward the global 55% with a 20-protocol prior) — fitted by IRLS, with the intercept calibrated so the mean predicted odds equal the global share. Odds vary row to row (3%–90%); young categories whose protocols have rarely launched a token yet get low odds even at large TVL.
- **Farm economics, one labelled assumption:** farmers together take 2.5% of implied value, split among an estimated 2 × √TVL farmers (200–50,000), and only the share the token odds expect to arrive: expected value = token odds × 2.5% × implied / farmers. Net $/hour = (expected value − gas cost) / active hours; FARM ≥ $4/h, THIN ≥ $0, else SKIP. Gas is chain-calibrated from the protocol's first chain (Ethereum $20 setup / $5 a week, Arbitrum / Optimism / Base $0.35 / $0.10, Solana $0.01 / $0.01, anything else $2 / $0.50). The farm cost and farm time in each detail view are the sums of that plan's own steps, and the farm capital is locked, never a cost. The share's effect is shown, not hidden: a sweep table (2.0% / 2.5% / 3.0% / 5.0%) sits in the Model section and a slider above the board recomputes verdicts live (board.json stays at 2.5%).
- **Nearest neighbors:** each detail view shows the 3 live-token protocols whose TVL is closest to the row's — same category first — with real names, TVLs and market caps, so the implied value can be checked at a glance.

## The board

- 198 rows: every launch-shape pre-token protocol in the snapshot, ranks 1–198, implied value strictly non-increasing. The 40-protocol watchlist is fully covered (all 40 are launch-shape). Rank 1 is Sentora Curator, $55,564,549 (68% CI $9.9M–$311.0M); its verdict is SKIP at 2.5% — a $150 position on Ethereum mainnet costs $40 in gas against an expected $5.58 of value — while rank 2 Steakhouse Financial ($55,532,495 on Base, $0.75 of gas) is FARM at +$4.45/h. Biggest value is not the best farm: that is what the odds and the gas table are for.
- 144 excluded-shape pre-token protocols set aside by reason: CEX 42, Liquid Staking 38, Bridge 28, Canonical Bridge 15, versioned 11, wrapped / staked product 5, Liquid Restaking 3, Restaked BTC 2.
- 416 live-token protocols sit in their own lane with market values, never modelled.
- Dashboard: KPI strip + integrity strip (4 bullets) above the fold, sortable/filterable table (search, category, chain, verdict, watchlist-only, min TVL, farmers'-share slider), a detail view for every protocol (model breakdown with confidence interval, farm steps with cost and time, nearest live neighbors), the set-aside lane, and the fitted formula with the validation numbers.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/input/snapshot.json
```

Node 22, standard library only, deterministic — the same snapshot bytes always produce the same output bytes. No network, no API keys.

## Files

- `main.ts` — entrypoint: reads the snapshot, writes `board.json`, `data.js`, copies `dashboard/` and `screenshots/`, writes `dossier.json`.
- `lib/model.ts` — the fitted model, farm plans, validation, board builder.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit unchanged.
- `dashboard/` — `index.html`, `app.css`, `app.js`: the static page (no network, no framework).
- `screenshots/` — three captures of the built dashboard: the board, a detail view, a filtered view.
- `LICENSE` — MIT.
