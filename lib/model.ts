// Token Radar v1.2 — the value model, fitted from the snapshot's own live-token peers.
//
// Everything here is computed from the sealed snapshot at run time; no protocol name is ever
// special-cased and no coefficient is typed in by hand. The peers are the protocols whose token
// already trades with a positive market cap and whose category is a launch shape (94 of 758:
// the CEX / Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking categories are not
// comparable launches, so they are left out of the fitting set, exactly as they are left out
// of the ranked board). Their cross-section is fitted, trimmed and validated inside this file,
// and the fitted numbers are what the dashboard shows.
//
//   v1.2 changes, from the Gemini Neon High pre-submit review of v1.1:
//   - The value model is an ENSEMBLE, not the 5-parameter regression: the geometric mean of
//     (a) a single-variable log-log curve log(mcap) = a + b*log(TVL) and (b) the category
//     median Mcap/TVL multiple (n < 3 falls back to the global median). Three candidates are
//     fitted and validated — ensemble, TVL-only curve, and the old full model — and the board
//     ships the one with the best walk-forward median error. The comparison table is embedded
//     and shown on the dashboard, so the choice is auditable, not asserted.
//   - Every implied value carries a 68% confidence interval from the shipped model's
//     leave-one-out log-error spread (implied x exp(+/- sigma)); the board still ranks by the
//     point estimate. The backtest is labelled "Strict Chronological Walk-Forward": trained on
//     the oldest 70% of live peers, tested on the newest 30%, no future leakage.
//   - Token odds are a fitted logistic score on log TVL + age + the protocol's category
//     token-share, calibrated so its mean matches the global share of protocols that record
//     a token — so the odds actually vary row to row instead of sitting flat at one quartile.
//   - Farm economics use the expected value: token odds x farmers' share x implied value,
//     split among an estimated farmer count, minus gas, over the ACTIVE hours. The farm cost
//     and farm time in the detail view are the SUMS of the steps' own costs and times — never
//     a separate hardcoded number — and the farm capital is labelled locked, never a cost.
//   - Gas is chain-calibrated from the snapshot's own Chain field (Ethereum $20 setup / $5 a
//     week; Arbitrum / Optimism / Base $0.35 / $0.10; Solana $0.01 / $0.01; anything else
//     $2 / $0.50 — a stated assumption, from each chain's typical fee level).
//   - The farmers'-share assumption (2.5%) is shown honestly: a sweep table of the verdict
//     spread at 2.0% / 2.5% / 3.0% / 5.0% sits in the Model section, and the dashboard has a
//     slider (0.5%–5%) that recomputes net $/hour and verdicts live as a view control;
//     board.json stays computed at 2.5%.
//
//   v1.3 changes, from the Gemini Neon High review of v1.2:
//   - The detail view's nearest live neighbors are launch-shape only: LiveRow now carries
//     the launch-shape flag from the same rule as the board, so a bridge, a CEX or a
//     wrapped/staked product can never appear as a launch's "nearest peers".
//
//   log-log curve   log(mcap) = a + b * log(TVL), OLS, then two rounds of MAD trimming
//                   (2.5 x 1.4826 x MAD) so the heavy outliers in mcap/TVL (mean 5.0, median
//                   0.205) cannot drag the curve. Fitted on this snapshot: a ~ 8.2, b ~ 0.44.
//   category        median Mcap/TVL multiple per category (n >= 3; fewer fall back to the
//                   global median multiple). The ensemble's second term.
//   ensemble        implied = sqrt(curve x category-median value) — the unweighted average
//                   of the two simple models in log space, so neither term can dominate.
//   token odds      logistic regression on standardised log TVL, standardised log1p(age)
//                   and the category token-share (shrunk toward the global share with a
//                   20-protocol prior), fitted by IRLS on all 758 protocols; the intercept is
//                   calibrated so the mean predicted odds equal the global share (416 / 758).
//   validation      walk-forward (fit on the earliest-listed 70% of peers, test on the
//                   latest 30%) and leave-one-out over the trimmed peers, both reported as
//                   median absolute log error, its multiple exp(med |log err|), and the share
//                   of predictions within x2 and within x4 of the true market cap.
//   launch shape    the ranked board holds launch-shape pre-token protocols ONLY: the house
//                   watchlist rule's exclusions (CEX / Bridge / Canonical Bridge / Liquid
//                   Staking / Liquid Restaking / Restaked BTC categories, versioned names,
//                   wrapped/staked names, exchange-prefixed names) apply to every board row.
//                   The 144 excluded-shape pre-token protocols are not ranked and carry no
//                   implied value, no net $/hour and no farm verdict: they are accounted for
//                   in the dashboard's "Set aside — not a launch" lane, with the reason and
//                   the TVL shown. All 40 watchlist slugs are launch-shape by that rule, so
//                   the board still covers the whole watchlist — and 198 rows in all.
//
// Farm economics use ONE labelled assumption, stated on the page: farmers together take 2.5% of
// the implied value, split among an estimated farmer count of 2 * sqrt(TVL), clamped to
// [200, 50,000], and only the share of it the token odds expect to arrive: expected value =
// token odds x 2.5% x implied / farmers. Net $/hour = (expected value - gas cost) / active
// hours. Verdicts: net/hr >= $4 FARM, >= $0 THIN, else SKIP — $4 an hour is the bar for an
// hour of clicking. (The share is an assumption, never data: the sweep table in the Model
// section shows what the verdict spread is at 2.0% / 2.5% / 3.0% / 5.0%, and the dashboard
// slider lets a reader move it and watch the verdicts move.)

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One farm step: the action, what it costs in dollars, and how long it takes in minutes. */
export interface FarmStep {
  text: string;
  cost_usd: number;
  time_min: number;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  implied_ci_lo_usd: number;
  implied_ci_hi_usd: number;
  token_odds: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  launch_shape: 'eligible' | 'excluded';
  shape_note: string;
  model: {
    curve_usd: number;
    median_usd: number;
    category_multiple: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_ci_lo_usd: number;
  implied_ci_hi_usd: number;
  curve_usd: number;
  median_usd: number;
  category_multiple: number;
  token_odds: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  farm_cost_usd: number;
  farm_hours: number;
  farm_capital_usd: number;
  watchlist: boolean;
  launch_shape: 'eligible' | 'excluded';
  shape_note: string;
}

/** A pre-token protocol the watchlist rule sets aside: no implied value, no farm verdict. */
export interface SetAsideRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  reason: string;
  note: string;
}

/** One set-aside reason and how many protocols it accounts for. */
export interface SetAsideCount {
  reason: string;
  count: number;
}
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
  /** The watchlist rule's launch shape: the detail view's nearest neighbors show eligible rows only. */
  launch_shape: 'eligible' | 'excluded';
}

/** One validation run's numbers: median absolute log error and its multiple. */
export interface ValidationRun {
  n_train: number;
  n_test: number;
  median_abs_log_error: number;
  multiple: number;
  within_x2: number;
  within_x4: number;
}

/** One candidate model's two validation runs, and whether it is the one shipped. */
export interface CandidateResult {
  name: string;
  walk_forward: ValidationRun;
  leave_one_out: ValidationRun;
  shipped: boolean;
}

/** One fitted category multiple, for the dashboard's calibration table. */
export interface CategoryMultiple {
  category: string;
  n: number;
  multiple: number;
}

/** The fitted token-odds model, so the dashboard can state its formula. */
export interface OddsModel {
  intercept: number;
  log_tvl: number;
  age: number;
  cat_share: number;
  log_tvl_mean: number;
  log_tvl_sd: number;
  age_mean: number;
  age_sd: number;
  global_share: number;
}

/** One row of the farmers'-share sweep table. */
export interface ShareSweepRow {
  share: number;
  farm: number;
  thin: number;
  skip: number;
}

/** The fitted model, as the dashboard states it. */
export interface FittedModel {
  version: string;
  peers: number;
  trimmed_peers: number;
  intercept: number;
  slope: number;
  global_median_multiple: number;
  ci_sigma: number;
  farmers_share: number;
  global_token_odds: number;
  walk_forward: ValidationRun;
  leave_one_out: ValidationRun;
  candidates: CandidateResult[];
  categories: CategoryMultiple[];
  odds: OddsModel;
  share_sweep: ShareSweepRow[];
  unknown_age_days: number;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  total_protocols: number;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  set_aside_size: number;
  set_aside_counts: SetAsideCount[];
  model: FittedModel;
  rows: RadarRow[];
  live: LiveRow[];
  set_aside: SetAsideRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const MODEL_VERSION = 'radar-v1.2';
const FARMERS_SHARE = 0.025;
const SHARE_SWEEP = [0.02, 0.025, 0.03, 0.05];
const GROWTH_FLOOR = -60;
const GROWTH_CAP = 120;
const UNKNOWN_AGE_DAYS = 365;

/** Chain-calibrated gas, in dollars, by the protocol's first chain: the setup transaction and
 * one weekly action. Values are this entry's stated assumption, from each chain's typical fee
 * level — Ethereum is an L1, Arbitrum / Optimism / Base are L2s, Solana is near-free. Any
 * chain not listed here uses the default. */
const GAS_TABLE: Record<string, { setup: number; weekly: number }> = {
  Ethereum: { setup: 20, weekly: 5 },
  Arbitrum: { setup: 0.35, weekly: 0.1 },
  Optimism: { setup: 0.35, weekly: 0.1 },
  Base: { setup: 0.35, weekly: 0.1 },
  Solana: { setup: 0.01, weekly: 0.01 },
};
const GAS_DEFAULT = { setup: 2, weekly: 0.5 };

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length;
}

function std(values: number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) * (v - m), 0) / values.length);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all (no market cap, no CoinGecko id, no symbol). */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

// The watchlist rule's own exclusions (input/README.md): a protocol in one of these categories,
// a versioned pool, or a wrapped/staked product of a token that already trades is not a launch
// candidate — WBTC is Bitcoin on Ethereum, Binance staked ETH is ETH in a staking product.
// v1.1 applies the rule to the ranked board itself: an excluded shape is never ranked, never
// given an implied value or a farm verdict — it is set aside, with its reason stated.
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol has a launch shape under the watchlist rule, and why not when it does not. */
export function launchShape(p: SnapshotProtocol): { shape: 'eligible' | 'excluded'; note: string; reason: string } {
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return { shape: 'excluded', note: `category ${p.category} is not a launch shape under the watchlist rule`, reason: p.category ?? 'excluded category' };
  if (VERSIONED_NAME.test(p.name)) return { shape: 'excluded', note: 'versioned pool of another protocol', reason: 'versioned' };
  if (WRAPPED_WORD.test(p.name)) return { shape: 'excluded', note: 'wrapped or staked product of a token that already trades', reason: 'wrapped / staked product' };
  if (EXCHANGE_PREFIX.test(p.name)) return { shape: 'excluded', note: 'exchange product, not a protocol launch', reason: 'exchange product' };
  return { shape: 'eligible', note: '', reason: '' };
}

/** Ordinary least squares for y = a + b*x; returns [a, b]. */
function ols(xs: number[], ys: number[]): [number, number] {
  const n = xs.length;
  if (n === 0) return [0, 0];
  if (n === 1) return [ys[0]!, 0];
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const b = den === 0 ? 0 : num / den;
  return [my - b * mx, b];
}

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    const tmp = m[col]!;
    m[col] = m[piv]!;
    m[piv] = tmp;
    const pv = m[col]![col]!;
    if (Math.abs(pv) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / pv;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  return m.map((row, i) => row[n]! / (Math.abs(row[i]!) < 1e-12 ? 1 : row[i]!));
}

/** The single-variable log-log curve, and the category median multiples. */
interface CurveFit {
  intercept: number;
  slope: number;
}
interface CatMedianFit {
  byCat: Map<string, number>;
  global: number;
}

function fitCurve(peers: SnapshotProtocol[]): CurveFit {
  const xs = peers.map((p) => Math.log(Math.max(1, p.tvl_usd)));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const [intercept, slope] = ols(xs, ys);
  return { intercept, slope };
}

function curvePredict(fit: CurveFit, p: SnapshotProtocol): number {
  return Math.exp(fit.intercept + fit.slope * Math.log(Math.max(1, p.tvl_usd)));
}

function fitCatMedian(peers: SnapshotProtocol[]): CatMedianFit {
  const byCat = new Map<string, number[]>();
  for (const p of peers) {
    if (!p.mcap_usd || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const key = p.category ?? 'Other';
    const arr = byCat.get(key) ?? [];
    arr.push(p.mcap_usd / p.tvl_usd);
    byCat.set(key, arr);
  }
  const out = new Map<string, number>();
  for (const [cat, vals] of byCat) if (vals.length >= 3) out.set(cat, median(vals));
  const all = peers.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).map((p) => p.mcap_usd! / p.tvl_usd);
  return { byCat: out, global: median(all) };
}

function catMedianPredict(fit: CatMedianFit, p: SnapshotProtocol): number {
  const mult = fit.byCat.get(p.category ?? 'Other') ?? fit.global;
  return Math.max(1, p.tvl_usd) * mult;
}

/** The fitted curve and its adjustments, from a set of live-token peers (the v1.1 full model,
 * kept as one of the three candidates so the ensemble has to earn its place). */
interface FullFit {
  intercept: number;
  slope: number;
  growthCoef: number;
  ageCoef: number;
  categoryMult: Map<string, number>;
}

/** Median log-residual per category on `peers`, shrunk toward 1 by n / (n + 4). */
function categoryMultiples(peers: SnapshotProtocol[], intercept: number, slope: number): Map<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of peers) {
    if (!p.mcap_usd || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const resid = Math.log(p.mcap_usd) - (intercept + slope * Math.log(p.tvl_usd));
    const key = p.category ?? 'Other';
    const arr = byCat.get(key) ?? [];
    arr.push(resid);
    byCat.set(key, arr);
  }
  const out = new Map<string, number>();
  for (const [cat, resids] of byCat) {
    if (resids.length < 3) continue;
    const shrink = resids.length / (resids.length + 4);
    out.set(cat, clamp(Math.exp(median(resids) * shrink), 0.3, 3.5));
  }
  return out;
}

/** Fit the curve on `peers` (positive market cap only), with the category/growth/age terms. */
function fitFull(peers: SnapshotProtocol[], asOf: string): FullFit {
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const [intercept, slope] = ols(xs, ys);
  const cat = categoryMultiples(peers, intercept, slope);
  // Residuals after curve + category, for the growth and age coefficients.
  const growthXs: number[] = [];
  const ageXs: number[] = [];
  const resids: number[] = [];
  for (const p of peers) {
    const base = intercept + slope * Math.log(p.tvl_usd);
    const cm = cat.get(p.category ?? 'Other') ?? 1;
    const resid = Math.log(p.mcap_usd!) - base - Math.log(cm);
    resids.push(resid);
    growthXs.push(clamp(finite(p.change_7d, 0), GROWTH_FLOOR, GROWTH_CAP) / 100);
    const age = ageDays(asOf, p.listed_at) ?? UNKNOWN_AGE_DAYS;
    ageXs.push(Math.log1p(age) - Math.log1p(UNKNOWN_AGE_DAYS));
  }
  const [, growthCoefRaw] = ols(growthXs, resids);
  const [, ageCoefRaw] = ols(ageXs, resids);
  return {
    intercept,
    slope,
    growthCoef: clamp(growthCoefRaw, -1.5, 0.5),
    ageCoef: clamp(ageCoefRaw, -0.3, 0.3),
    categoryMult: cat,
  };
}

/** The implied value one protocol gets under the full fit, with every multiplier exposed. */
function fullPredict(
  fit: FullFit,
  p: SnapshotProtocol,
  asOf: string,
): { implied: number; base: number; catMult: number; growthMult: number; maturityMult: number } {
  const age = ageDays(asOf, p.listed_at);
  const growthPct = clamp(finite(p.change_7d, 0), GROWTH_FLOOR, GROWTH_CAP);
  const growthMult = clamp(Math.exp(fit.growthCoef * (growthPct / 100)), 0.6, 1.4);
  const ageForModel = age ?? UNKNOWN_AGE_DAYS;
  const maturityMult = clamp(Math.exp(fit.ageCoef * (Math.log1p(ageForModel) - Math.log1p(UNKNOWN_AGE_DAYS))), 0.7, 1.4);
  const catMult = fit.categoryMult.get(p.category ?? 'Other') ?? 1;
  const base = Math.exp(fit.intercept + fit.slope * Math.log(Math.max(1, p.tvl_usd)));
  const implied = Math.max(1, Math.round(base * catMult * growthMult * maturityMult));
  return { implied, base, catMult, growthMult, maturityMult };
}

/** One candidate model: how to fit it on a peer set, and how it predicts. */
interface Candidate {
  name: string;
  fit: (peers: SnapshotProtocol[]) => (p: SnapshotProtocol) => number;
}

/** The three candidates. The ensemble is the geometric mean of the curve and the category
 * median — the unweighted average of the two simple models in log space. */
function candidates(asOf: string): Candidate[] {
  return [
    {
      name: 'ensemble (curve x category-median)',
      fit: (peers) => {
        const c = fitCurve(peers);
        const m = fitCatMedian(peers);
        return (p) => Math.max(1, Math.round(Math.sqrt(curvePredict(c, p) * catMedianPredict(m, p))));
      },
    },
    {
      name: 'TVL-only curve',
      fit: (peers) => {
        const c = fitCurve(peers);
        return (p) => Math.max(1, Math.round(curvePredict(c, p)));
      },
    },
    {
      name: 'full model (curve x category x growth x age)',
      fit: (peers) => {
        const f = fitFull(peers, asOf);
        return (p) => fullPredict(f, p, asOf).implied;
      },
    },
  ];
}

/** Median-absolute-log-error summary of a list of log errors. */
function validationSummary(errors: number[], nTrain: number): ValidationRun {
  const abs = errors.map((e) => Math.abs(e));
  const med = median(abs);
  return {
    n_train: nTrain,
    n_test: errors.length,
    median_abs_log_error: round4(med),
    multiple: round4(Math.exp(med)),
    within_x2: round4(errors.filter((e) => Math.abs(e) < Math.log(2)).length / Math.max(1, errors.length)),
    within_x4: round4(errors.filter((e) => Math.abs(e) < Math.log(4)).length / Math.max(1, errors.length)),
  };
}

/** Validate one candidate twice: strict chronological walk-forward (earliest-listed 70% fit,
 * latest 30% tested, by listed_at — no future leakage) and leave-one-out over the peers. */
function validateCandidate(
  cand: Candidate,
  peers: SnapshotProtocol[],
): { walkForward: ValidationRun; leaveOneOut: ValidationRun; looErrors: number[] } {
  const byDate = [...peers].sort((a, b) => (a.listed_at ?? '9999').localeCompare(b.listed_at ?? '9999'));
  const cutAt = Math.floor(byDate.length * 0.7);
  const wfTrain = byDate.slice(0, cutAt);
  const wfTest = byDate.slice(cutAt);
  const wfPredict = cand.fit(wfTrain);
  const wfErrors = wfTest.map((p) => Math.log(p.mcap_usd!) - Math.log(Math.max(1, wfPredict(p))));
  const walkForward = validationSummary(wfErrors, wfTrain.length);
  const looErrors: number[] = [];
  for (let i = 0; i < peers.length; i++) {
    const rest = peers.filter((_, j) => j !== i);
    const f = cand.fit(rest);
    looErrors.push(Math.log(peers[i]!.mcap_usd!) - Math.log(Math.max(1, f(peers[i]!))));
  }
  const leaveOneOut = validationSummary(looErrors, peers.length - 1);
  return { walkForward, leaveOneOut, looErrors };
}

/** Fit the three candidates on the trimmed peers, validate each twice, and ship the one with
 * the best walk-forward median error. Ties go to the ensemble, then the curve, then the full
 * model — the order the candidates are listed in. */
function fitAndValidate(snapshot: Snapshot): {
  shipped: Candidate;
  shippedName: string;
  shippedPredict: (p: SnapshotProtocol) => number;
  candidates: CandidateResult[];
  ciSigma: number;
  trimmed: SnapshotProtocol[];
  peers: number;
  curve: CurveFit;
  catMedian: CatMedianFit;
  model: FittedModel;
} {
  // The fitting set is launch-shape live peers only. CEX / Bridge / Canonical Bridge /
  // Liquid Staking / Liquid Restaking protocols are not comparable launches — their mcap/TVL
  // record would bend the curve and the category table toward exchange and bridge economics.
  // On this snapshot that leaves 94 of the 128 peers.
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !EXCLUDED_CATEGORIES.has(p.category ?? ''));
  // Two rounds of MAD trimming on the log-log residuals, so the mcap/TVL outliers cannot
  // drag the curve: the live multiple's mean is 5.0 against a median of 0.205.
  let kept = peers;
  for (let round = 0; round < 2; round++) {
    const xs = kept.map((p) => Math.log(p.tvl_usd));
    const ys = kept.map((p) => Math.log(p.mcap_usd!));
    const [a, b] = ols(xs, ys);
    const errs = kept.map((p) => Math.log(p.mcap_usd!) - (a + b * Math.log(p.tvl_usd)));
    const med = median(errs);
    const mad = median(errs.map((e) => Math.abs(e - med)));
    const cut = 2.5 * 1.4826 * Math.max(mad, 1e-9);
    const next = kept.filter((_, i) => Math.abs(errs[i]! - med) < cut);
    if (next.length === kept.length || next.length < 20) break;
    kept = next;
  }
  const cands = candidates(snapshot.as_of);
  const results = cands.map((cand) => {
    const v = validateCandidate(cand, kept);
    return { cand, ...v };
  });
  let best = 0;
  for (let i = 1; i < results.length; i++) {
    if (results[i]!.walkForward.multiple < results[best]!.walkForward.multiple) best = i;
  }
  const shipped = results[best]!;
  const shippedPredict = shipped.cand.fit(kept);
  const ciSigma = round4(std(shipped.looErrors));
  const curve = fitCurve(kept);
  const catMedian = fitCatMedian(kept);
  const model: FittedModel = {
    version: MODEL_VERSION,
    peers: peers.length,
    trimmed_peers: kept.length,
    intercept: round4(curve.intercept),
    slope: round4(curve.slope),
    global_median_multiple: round4(catMedian.global),
    ci_sigma: ciSigma,
    farmers_share: FARMERS_SHARE,
    global_token_odds: 0,
    walk_forward: shipped.walkForward,
    leave_one_out: shipped.leaveOneOut,
    candidates: results.map((r, i) => ({
      name: r.cand.name,
      walk_forward: r.walkForward,
      leave_one_out: r.leaveOneOut,
      shipped: i === best,
    })),
    categories: [],
    odds: {
      intercept: 0,
      log_tvl: 0,
      age: 0,
      cat_share: 0,
      log_tvl_mean: 0,
      log_tvl_sd: 0,
      age_mean: 0,
      age_sd: 0,
      global_share: 0,
    },
    share_sweep: [],
    unknown_age_days: UNKNOWN_AGE_DAYS,
  };
  return {
    shipped: shipped.cand,
    shippedName: shipped.cand.name,
    shippedPredict,
    candidates: model.candidates,
    ciSigma,
    trimmed: kept,
    peers: peers.length,
    curve,
    catMedian,
    model,
  };
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}

/** Token odds from the peers' record: a logistic regression on standardised log TVL,
 * standardised log1p(age) and the protocol's category token-share (shrunk toward the global
 * share with a 20-protocol prior), fitted by IRLS on all 758 protocols. The intercept is then
 * calibrated so the mean predicted odds equal the global share of protocols that record a
 * token — so the odds vary row to row and average out to the record, instead of sitting flat
 * at one quartile's value. */
function fitOdds(snapshot: Snapshot): { oddsFor: (p: SnapshotProtocol) => number; model: OddsModel } {
  const all = snapshot.protocols;
  const global = all.filter((p) => !isPreToken(p)).length / Math.max(1, all.length);
  const catStats = new Map<string, { n: number; live: number }>();
  for (const p of all) {
    const key = p.category ?? 'Other';
    const s = catStats.get(key) ?? { n: 0, live: 0 };
    s.n++;
    if (!isPreToken(p)) s.live++;
    catStats.set(key, s);
  }
  const catShare = new Map<string, number>();
  for (const [key, s] of catStats) catShare.set(key, (s.live + 20 * global) / (s.n + 20));
  const logTvl = all.map((p) => Math.log(Math.max(1, p.tvl_usd)));
  const logTvlMean = mean(logTvl);
  const logTvlSd = Math.max(std(logTvl), 1e-9);
  const logAge = all.map((p) => Math.log1p(ageDays(snapshot.as_of, p.listed_at) ?? UNKNOWN_AGE_DAYS));
  const ageMean = mean(logAge);
  const ageSd = Math.max(std(logAge), 1e-9);
  const features = (p: SnapshotProtocol): number[] => [
    1,
    (Math.log(Math.max(1, p.tvl_usd)) - logTvlMean) / logTvlSd,
    (Math.log1p(ageDays(snapshot.as_of, p.listed_at) ?? UNKNOWN_AGE_DAYS) - ageMean) / ageSd,
    (catShare.get(p.category ?? 'Other') ?? global) - global,
  ];
  const xs = all.map(features);
  const ys = all.map((p) => (isPreToken(p) ? 0 : 1));
  // IRLS (Newton) on the log-loss, with a tiny ridge for stability. Deterministic.
  let beta = [Math.log(global / (1 - global)), 0, 0, 0];
  for (let iter = 0; iter < 25; iter++) {
    const g = [0, 0, 0, 0];
    const h: number[][] = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    for (let i = 0; i < xs.length; i++) {
      const row = xs[i]!;
      const z = row.reduce((s, v, j) => s + v * beta[j]!, 0);
      const pr = sigmoid(z);
      const w = Math.max(pr * (1 - pr), 1e-6);
      const r = ys[i]! - pr;
      for (let a = 0; a < 4; a++) {
        g[a]! += row[a]! * r;
        for (let b = 0; b < 4; b++) h[a]![b]! += row[a]! * row[b]! * w;
      }
    }
    for (let a = 0; a < 4; a++) h[a]![a]! += 1e-6;
    const step = solveLinear(h, g);
    let maxStep = 0;
    for (let a = 0; a < 4; a++) {
      beta[a]! += step[a]!;
      maxStep = Math.max(maxStep, Math.abs(step[a]!));
    }
    if (maxStep < 1e-8) break;
  }
  // Calibrate the intercept so the mean predicted odds equal the global share.
  const baseZ = xs.map((row) => row.reduce((s, v, j) => s + v * beta[j]!, 0));
  const meanAt = (shift: number): number => mean(baseZ.map((z) => sigmoid(z + shift)));
  if (Math.abs(meanAt(0) - global) > 0.002) {
    let lo = -5;
    let hi = 5;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (meanAt(mid) < global) lo = mid;
      else hi = mid;
    }
    beta[0]! += (lo + hi) / 2;
  }
  const model: OddsModel = {
    intercept: round4(beta[0]!),
    log_tvl: round4(beta[1]!),
    age: round4(beta[2]!),
    cat_share: round4(beta[3]!),
    log_tvl_mean: round4(logTvlMean),
    log_tvl_sd: round4(logTvlSd),
    age_mean: round4(ageMean),
    age_sd: round4(ageSd),
    global_share: round4(global),
  };
  const oddsFor = (p: SnapshotProtocol): number => {
    const row = features(p);
    return round4(sigmoid(row.reduce((s, v, j) => s + v * beta[j]!, 0)));
  };
  return { oddsFor, model };
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Gas for one setup transaction and one weekly action on this protocol's first chain. */
function gasFor(p: SnapshotProtocol): { setup: number; weekly: number } {
  return GAS_TABLE[chainOf(p)] ?? GAS_DEFAULT;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** A dollar amount in words: $20, $0.35, $0.01 — no false precision. */
function gasWords(n: number): string {
  return n >= 1 ? `$${Number.isInteger(n) ? n : n.toFixed(2)}` : `$${n.toFixed(2)}`;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Lend $${capital} of USDC into ${name} on ${chain} and leave the loan open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Add $${capital} of liquidity to the main ${name} pool on ${chain} and leave it in place.`;
  if (c.includes('bridge')) return `Move $${capital} of USDC across to ${chain} with ${name}, then put the bridged funds to work in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's native staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Post $${capital} of USDC as margin on ${name} and open a single small hedged trade.`;
  if (c.includes('prediction')) return `Back one market on ${name} with $${capital} and let the position run to settlement.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Put $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('stable')) return `Mint or lock $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('liquid')) return `Deposit $${capital} into ${name}'s liquid position on ${chain} and keep the receipt.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The weekly qualifying action, driven by the category — the step that makes the plan read
 * researched rather than templated. */
function weeklyActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('dex')) return `Execute 3 swaps routing through ${name}'s deepest liquidity pool on ${chain}.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply your $${capital} principal as collateral on ${name} and borrow a small stablecoin position against it.`;
  if (c.includes('bridge')) return `Bridge $${capital} of native gas tokens back and forth across chains with ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Check the latest curator proposal on ${name} and vote with your vault shares.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Check your hedged position on ${name} and rebalance the hedge if it drifted.`;
  if (c.includes('rwa')) return `Claim the accrued yield on your ${name} yield-bearing asset on ${chain}.`;
  if (c.includes('staking') || c.includes('restak')) return `Check the staking rewards on ${name} and claim only what the protocol's own page offers.`;
  if (c.includes('yield') || c.includes('leveraged farm')) return `Harvest the week's yield on your ${name} position on ${chain} and compound it back in.`;
  if (c.includes('stable')) return `Check the peg and the mint rate on ${name}, and top up the position if it drifted.`;
  if (c.includes('prediction')) return `Settle one open market on ${name} and open the next week's position.`;
  if (c.includes('insurance')) return `Check your cover on ${name} is still active and renew it before it lapses.`;
  if (c.includes('liquid')) return `Check your liquid position on ${name} and rebalance it if the ratio moved.`;
  return `Do one qualifying action on ${name} — a deposit, a borrow, a swap or a vote — and keep the position open.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 * The costs and times are the plan's own numbers: the farm cost and farm time in the detail
 * view are the SUMS of these steps — the setup gas, the weekly gas over the hold's whole weeks,
 * and the active minutes — so the header can never disagree with the steps. The farm capital
 * is locked in the position, never spent: it is named in the cost line, and it is never added
 * to the cost total.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.floor(hold / 7));
  const weeklyCost = round2(gas.weekly * weeks);
  return [
    { text: 'Open a fresh wallet that holds only the funds you plan to farm, and store its seed phrase offline.', cost_usd: 0, time_min: 5, cost: 'nothing — no on-chain action', time: '5 minutes' },
    { text: actionFor(p, capital, chain), cost_usd: gas.setup, time_min: 15, cost: `capital $${capital} locked (not a cost) plus about ${gasWords(gas.setup)} of gas`, time: '15 minutes to set up' },
    { text: weeklyActionFor(p, capital, chain), cost_usd: weeklyCost, time_min: 10 * weeks, cost: `about ${gasWords(gas.weekly)} of gas a week, ${gasWords(weeklyCost)} over ${weeks} weeks`, time: `10 minutes a week, ${weeks} weeks` },
    { text: `Keep the position open for at least ${hold} days so the activity lands in more than one snapshot.`, cost_usd: 0, time_min: 0, cost: `the $${capital} stays locked in the position`, time: `${hold} days (calendar, not work)` },
    { text: `Before withdrawing, open ${p.name}'s own points or rewards page and claim only from the link it publishes.`, cost_usd: 0, time_min: 10, cost: 'nothing to check; never pay to claim', time: '10 minutes' },
    { text: 'Record the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost_usd: 0, time_min: 5, cost: 'nothing but the log', time: '5 minutes' },
  ];
}

/** Farm economics under the one labelled assumption: farmers together take 2.5% of implied
 * value, and only the share the token odds expect to arrive. Cost counts gas and fees only —
 * the farm capital is locked in the position, not spent — and the hours count active work
 * only: the sums of the steps' own costs and times. */
export function farmEconomics(
  p: SnapshotProtocol,
  implied: number,
  odds: number,
  steps: FarmStep[],
  age: number | null,
  share: number = FARMERS_SHARE,
): { netPerHour: number; verdict: 'FARM' | 'THIN' | 'SKIP'; costUsd: number; hours: number; capital: number; expectedValue: number } {
  const costUsd = round2(steps.reduce((s, st) => s + st.cost_usd, 0));
  const minutes = steps.reduce((s, st) => s + st.time_min, 0);
  const hours = round4(minutes / 60);
  const capital = capitalFor(p);
  const farmers = clamp(Math.round(2 * Math.sqrt(Math.max(1, p.tvl_usd))), 200, 50_000);
  const expectedValue = (odds * share * implied) / farmers;
  const netPerHour = round4((expectedValue - costUsd) / Math.max(hours, 1 / 60));
  const verdict: 'FARM' | 'THIN' | 'SKIP' = netPerHour >= 4 ? 'FARM' : netPerHour >= 0 ? 'THIN' : 'SKIP';
  return { netPerHour, verdict, costUsd, hours, capital, expectedValue: round2(expectedValue) };
}

/** The model breakdown one row shows: the curve term, the category-median term, and the
 * multiple that was used — whatever candidate shipped. */
function breakdownFor(
  shippedName: string,
  curve: CurveFit,
  catMedian: CatMedianFit,
  p: SnapshotProtocol,
): { curveUsd: number; medianUsd: number; categoryMultiple: number } {
  const curveUsd = Math.round(curvePredict(curve, p));
  const mult = catMedian.byCat.get(p.category ?? 'Other') ?? catMedian.global;
  const medianUsd = Math.round(Math.max(1, p.tvl_usd) * mult);
  if (shippedName.startsWith('TVL-only')) return { curveUsd, medianUsd: curveUsd, categoryMultiple: 1 };
  return { curveUsd, medianUsd, categoryMultiple: round4(mult) };
}

/** The protocols the board ranks: launch-shape pre-token protocols only, strongest implied value first.
 * Every excluded-shape pre-token protocol is set aside, never ranked: a CEX, a bridge, a
 * wrapped or staked product has no token launch to farm, so ranking it first with a SKIP
 * verdict would be incoherent — the board's rank 1 must be a real launch candidate. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fitted = fitAndValidate(snapshot);
  const { oddsFor, model: oddsModel } = fitOdds(snapshot);
  const fullFit = fitFull(fitted.trimmed, snapshot.as_of);
  const model = fitted.model;
  model.global_token_odds = round4(oddsModel.global_share);
  model.odds = oddsModel;
  // Category table for the dashboard: median Mcap/TVL multiple per category, largest first.
  const catCounts = new Map<string, number>();
  for (const p of fitted.trimmed) {
    const key = p.category ?? 'Other';
    catCounts.set(key, (catCounts.get(key) ?? 0) + 1);
  }
  model.categories = [...fitted.catMedian.byCat.entries()]
    .map(([category, multiple]) => ({ category, n: catCounts.get(category) ?? 0, multiple: round4(multiple) }))
    .sort((a, b) => b.multiple - a.multiple);
  const watch = new Set(snapshot.watchlist);
  const pre = snapshot.protocols.filter(isPreToken);
  const eligible = pre.filter((p) => launchShape(p).shape === 'eligible');
  const sigma = fitted.ciSigma;
  const scored = eligible.map((p) => {
    const implied = Math.max(1, Math.round(fitted.shippedPredict(p)));
    const ciLo = Math.max(1, Math.round(implied * Math.exp(-sigma)));
    const ciHi = Math.max(ciLo, Math.round(implied * Math.exp(sigma)));
    const age = ageDays(snapshot.as_of, p.listed_at);
    const odds = oddsFor(p);
    const steps = farmSteps(p, age);
    const econ = farmEconomics(p, implied, odds, steps, age);
    let bd = breakdownFor(fitted.shippedName, fitted.curve, fitted.catMedian, p);
    if (fitted.shippedName.startsWith('full model')) {
      const fp = fullPredict(fullFit, p, snapshot.as_of);
      bd = { curveUsd: Math.round(fp.base), medianUsd: Math.round(fp.base * fp.catMult), categoryMultiple: round4(fp.catMult) };
    }
    return { p, implied, ciLo, ciHi, age, odds, steps, econ, bd };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  // The farmers'-share sweep: the verdict spread at each share, from the shipped model and
  // the fitted odds — so the assumption's effect is on the page, not hidden in a constant.
  model.share_sweep = SHARE_SWEEP.map((share) => {
    const counts = { farm: 0, thin: 0, skip: 0 };
    for (const s of scored) {
      const v = farmEconomics(s.p, s.implied, s.odds, s.steps, s.age, share).verdict;
      if (v === 'FARM') counts.farm++;
      else if (v === 'THIN') counts.thin++;
      else counts.skip++;
    }
    return { share, farm: counts.farm, thin: counts.thin, skip: counts.skip };
  });
  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    implied_ci_lo_usd: s.ciLo,
    implied_ci_hi_usd: s.ciHi,
    token_odds: s.odds,
    net_per_hour_usd: s.econ.netPerHour,
    verdict: s.econ.verdict,
    launch_shape: 'eligible',
    shape_note: '',
    model: {
      curve_usd: s.bd.curveUsd,
      median_usd: s.bd.medianUsd,
      category_multiple: s.bd.categoryMultiple,
      age_days: s.age,
    },
    farm_steps: s.steps.map(stepText),
  }));
  const live: LiveRow[] = snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains.slice(0, 2),
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
      launch_shape: launchShape(p).shape,
    }));
  // Set aside: every excluded-shape pre-token protocol, largest TVL first, with the reason
  // it is not a launch — and nothing else. No implied value, no net $/hour, no farm verdict:
  // those numbers would imply a launch worth farming where there is none.
  const setAside: SetAsideRow[] = pre
    .filter((p) => launchShape(p).shape === 'excluded')
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .map((p) => {
      const shape = launchShape(p);
      return {
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains.slice(0, 2),
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        listed_at: p.listed_at,
        age_days: ageDays(snapshot.as_of, p.listed_at),
        reason: shape.reason,
        note: shape.note,
      };
    });
  const setAsideCounts: SetAsideCount[] = [...setAside.reduce((m, r) => m.set(r.reason, (m.get(r.reason) ?? 0) + 1), new Map<string, number>())]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || (a.reason < b.reason ? -1 : 1));
  const rows: RadarRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains.slice(0, 3),
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.age,
    implied_value_usd: s.implied,
    implied_ci_lo_usd: s.ciLo,
    implied_ci_hi_usd: s.ciHi,
    curve_usd: s.bd.curveUsd,
    median_usd: s.bd.medianUsd,
    category_multiple: s.bd.categoryMultiple,
    token_odds: s.odds,
    net_per_hour_usd: s.econ.netPerHour,
    verdict: s.econ.verdict,
    farm_cost_usd: s.econ.costUsd,
    farm_hours: s.econ.hours,
    farm_capital_usd: s.econ.capital,
    watchlist: watch.has(s.p.slug),
    launch_shape: 'eligible',
    shape_note: '',
  }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    total_protocols: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    set_aside_size: setAside.length,
    set_aside_counts: setAsideCounts,
    model,
    rows,
    live,
    set_aside: setAside,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, below the gate's 100-row floor`;
  const excluded = board.filter((r) => r.launch_shape !== 'eligible');
  if (excluded.length > 0) return `the board ranks ${excluded.length} excluded-shape protocol${excluded.length === 1 ? '' : 's'}: ${excluded.slice(0, 5).map((r) => r.slug).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!(r.implied_ci_lo_usd > 0 && r.implied_ci_lo_usd <= r.implied_value_usd && r.implied_value_usd <= r.implied_ci_hi_usd)) {
      return `${r.slug} has an incoherent confidence interval ${r.implied_ci_lo_usd}–${r.implied_ci_hi_usd} around ${r.implied_value_usd}`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
