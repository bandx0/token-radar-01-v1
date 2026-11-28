# token-radar-01-v1

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/bright-gecko-95/token-radar-01-v1/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/bright-gecko-95/token-radar-01-v1/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar v1.1 — a token launch radar for the [token-radar-01 bounty](https://make.fun/bounty/token-radar-01). It reads the sealed DefiLlama snapshot (758 protocols, as of 2026-11-14), fits a value model from the launch-shape live-token peers, and ranks the 198 launch-shape pre-token protocols by implied value, each with a costed farm plan and a FARM / THIN / SKIP verdict. The 144 excluded-shape pre-token protocols (exchanges, bridges, wrapped/staked products) are set aside in their own lane — never ranked, no implied value, no verdict — and the 416 live-token protocols sit in theirs.

## The model (fitted at run time, nothing hand-kept)

- **Log-log curve:** log(mcap) = a + b × log(TVL), OLS on the 94 launch-shape live-token peers with a positive market cap (the CEX / Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking categories are not comparable launches, so they are left out of the fit), MAD-trimmed twice to 90 peers so the mcap/TVL outliers (mean 5.0, median 0.205) cannot drag the curve. Fitted slope ≈ 0.44 — value grows sublinearly with TVL.
- **Category multiple:** median log-residual per category, shrunk by n/(n+4), clamped [0.30, 3.50]. Privacy ≈ 2.42×, Cross Chain Bridge ≈ 1.70×, Basis Trading ≈ 1.43×, Lending ≈ 0.69×.
- **Growth and age terms:** fitted on the trimmed residuals (growth −0.68, age +0.25 — a TVL spike dilutes the multiple about as often as it lifts it).
- **Token odds:** the peers' own record — the share of protocols in the same TVL quartile that already record a token, shrunk toward the global 55% with a 20-protocol prior.
- **Validation, held out twice:** walk-forward median error ×4.90, leave-one-out median error ×3.21 — both computed inside `main.ts` and shown above the fold on the dashboard.
- **Farm economics, one labelled assumption:** farmers together take 2.5% of implied value, split among an estimated 2 × √TVL farmers (200–50,000). Net $/hour = (2.5% × implied / farmers − farm cost) / farm hours; FARM ≥ $4/h, THIN ≥ $0, else SKIP. (v1 used 2%; the peer refit roughly halves implied values, so the share is recalibrated to 2.5% — at 2% only 3 of 198 rows are FARM.) Rows the watchlist rule excludes are never ranked: they sit in the "Set aside — not a launch" lane with the reason and their TVL, and carry no implied value, no net $/hour and no farm verdict.

## The board

- 198 rows: every launch-shape pre-token protocol in the snapshot, ranks 1–198, implied value strictly non-increasing. The 40-protocol watchlist is fully covered (all 40 are launch-shape). Rank 1 is Steakhouse Financial, $62,282,325, FARM at +$4.41/h.
- 144 excluded-shape pre-token protocols set aside by reason: CEX 42, Liquid Staking 38, Bridge 28, Canonical Bridge 15, versioned 11, wrapped / staked product 5, Liquid Restaking 3, Restaked BTC 2.
- 416 live-token protocols sit in their own lane with market values, never modelled.
- Dashboard: KPI strip + integrity strip above the fold, sortable/filterable table (search, category, chain, verdict, watchlist-only, min TVL), a detail view for every protocol (model breakdown, farm steps with cost and time, live peers in the same category), the set-aside lane, and the fitted formula with the validation numbers.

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
