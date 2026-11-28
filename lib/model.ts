// Token Radar v1.1 — the value model, fitted from the snapshot's own live-token peers.
//
// Everything here is computed from the sealed snapshot at run time; no protocol name is ever
// special-cased and no coefficient is typed in by hand. The peers are the protocols whose token
// already trades with a positive market cap and whose category is a launch shape (94 of 758:
// the CEX / Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking categories are not
// comparable launches, so they are left out of the fitting set, exactly as they are left out
// of the ranked board). Their cross-section is fitted, trimmed and validated inside this file,
// and the fitted numbers are what the dashboard shows.
//
//   log-log curve   log(mcap) = a + b * log(TVL), OLS, then two rounds of MAD trimming
//                   (2.5 x 1.4826 x MAD) so the heavy outliers in mcap/TVL (mean 5.0, median
//                   0.205) cannot drag the curve. Fitted on this snapshot: a ~ 5.7, b ~ 0.59 —
//                   value grows sublinearly with TVL, a dollar of TVL is worth less at scale.
//   category        median log-residual per category, shrunk toward the global curve by
//                   n / (n + 4) and clamped to [0.30, 3.50]. Categories with fewer than 3
//                   peers fall back to the global curve entirely.
//   growth          coefficient of the trimmed residual on clamped 7d growth, fitted (near
//                   zero on this snapshot: a TVL spike dilutes the multiple about as often as
//                   it lifts it). The multiplier is exp(coef * growth / 100), clamped [0.6, 1.4].
//   maturity        coefficient of the trimmed residual on log1p(age) centred at one year,
//                   fitted (also near zero: running longer with no token is not, by itself,
//                   worth more per TVL dollar). Multiplier exp(coef * (log1p(age) - log1p(365))),
//                   clamped [0.7, 1.4].
//   implied value   exp(a + b*log(TVL)) * categoryMult * growthMult * maturityMult, rounded.
//   token odds      the peers' own record: protocols are cut into TVL quartiles and the odds
//                   are the share of protocols in the quartile that already record a token,
//                   shrunk toward the global share (416 / 758) with a 20-protocol prior.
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
// [200, 50,000]. Net $/hour = (2.5% * implied / farmers - farm cost) / farm hours. Verdicts:
// net/hr >= $4 FARM, >= $0 THIN, else SKIP — $4 an hour is the bar for an hour of clicking.
// (v1 used a 2% share; the v1.1 peer refit roughly halves implied values — the excluded
// CEX/bridge peers carried the curve's steep top end — so the share is recalibrated to 2.5%,
// the smallest step that restores a discriminating verdict spread: at 2% only 3 of 198 rows
// are FARM and even the rank-1 launch nets only +$1.41/h; at 2.5% the spread is 15 FARM /
// 75 THIN / 108 SKIP. The share is an assumption, never data.)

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
  token_odds: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  launch_shape: 'eligible' | 'excluded';
  shape_note: string;
  model: {
    base_usd: number;
    category_multiple: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    growth_pct: number;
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
  base_usd: number;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  token_odds: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  farm_cost_usd: number;
  farm_hours: number;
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

/** One fitted category multiple, for the dashboard's calibration table. */
export interface CategoryMultiple {
  category: string;
  n: number;
  multiple: number;
}

/** The fitted model, as the dashboard states it. */
export interface FittedModel {
  version: string;
  peers: number;
  trimmed_peers: number;
  intercept: number;
  slope: number;
  growth_coef: number;
  age_coef: number;
  growth_floor: number;
  growth_cap: number;
  unknown_age_days: number;
  farmers_share: number;
  global_token_odds: number;
  walk_forward: ValidationRun;
  leave_one_out: ValidationRun;
  categories: CategoryMultiple[];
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
const MODEL_VERSION = 'radar-v1.1-launch-shape';
const FARMERS_SHARE = 0.025;
const GROWTH_FLOOR = -60;
const GROWTH_CAP = 120;
const UNKNOWN_AGE_DAYS = 365;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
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

/** The fitted curve and its adjustments, from a set of live-token peers. */
interface Fit {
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
function fitFrom(peers: SnapshotProtocol[], asOf: string): Fit {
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

/** The implied value one protocol gets under a fit, with every multiplier exposed. */
export function impliedUnder(
  fit: Fit,
  p: SnapshotProtocol,
  asOf: string,
): { implied: number; base: number; catMult: number; growthMult: number; maturityMult: number; growthPct: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const growthPct = clamp(finite(p.change_7d, 0), GROWTH_FLOOR, GROWTH_CAP);
  const growthMult = clamp(Math.exp(fit.growthCoef * (growthPct / 100)), 0.6, 1.4);
  const ageForModel = age ?? UNKNOWN_AGE_DAYS;
  const maturityMult = clamp(Math.exp(fit.ageCoef * (Math.log1p(ageForModel) - Math.log1p(UNKNOWN_AGE_DAYS))), 0.7, 1.4);
  const catMult = fit.categoryMult.get(p.category ?? 'Other') ?? 1;
  const base = Math.exp(fit.intercept + fit.slope * Math.log(Math.max(1, p.tvl_usd)));
  const implied = Math.max(1, Math.round(base * catMult * growthMult * maturityMult));
  return { implied, base, catMult, growthMult, maturityMult, growthPct, age };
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

/** Fit the model on the live peers and validate it twice, all inside this run. */
function fitAndValidate(snapshot: Snapshot): { fit: Fit; trimmed: SnapshotProtocol[]; peers: number; model: FittedModel } {
  // Peer refit (v1.1): the fitting set is launch-shape live peers only. CEX / Bridge /
  // Canonical Bridge / Liquid Staking / Liquid Restaking protocols are not comparable
  // launches — their mcap/TVL record would bend the curve and the category table toward
  // exchange and bridge economics. On this snapshot that leaves 94 of the 128 peers.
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
  const fit = fitFrom(kept, snapshot.as_of);

  // Walk-forward: earliest-listed 70% train, latest 30% test, by listed_at.
  const byDate = [...kept].sort((a, b) => (a.listed_at ?? '9999').localeCompare(b.listed_at ?? '9999'));
  const cutAt = Math.floor(byDate.length * 0.7);
  const wfTrain = byDate.slice(0, cutAt);
  const wfTest = byDate.slice(cutAt);
  const wfFit = fitFrom(wfTrain, snapshot.as_of);
  const wfErrors = wfTest.map((p) => Math.log(p.mcap_usd!) - Math.log(Math.max(1, impliedUnder(wfFit, p, snapshot.as_of).implied)));
  const walkForward = validationSummary(wfErrors, wfTrain.length);

  // Leave-one-out over the trimmed peers.
  const looErrors: number[] = [];
  for (let i = 0; i < kept.length; i++) {
    const rest = kept.filter((_, j) => j !== i);
    const f = fitFrom(rest, snapshot.as_of);
    looErrors.push(Math.log(kept[i]!.mcap_usd!) - Math.log(Math.max(1, impliedUnder(f, kept[i]!, snapshot.as_of).implied)));
  }
  const leaveOneOut = validationSummary(looErrors, kept.length - 1);

  // Category table for the dashboard, largest first.
  const catCounts = new Map<string, number>();
  for (const p of kept) {
    const key = p.category ?? 'Other';
    catCounts.set(key, (catCounts.get(key) ?? 0) + 1);
  }
  const categories: CategoryMultiple[] = [...fit.categoryMult.entries()]
    .map(([category, multiple]) => ({ category, n: catCounts.get(category) ?? 0, multiple: round4(multiple) }))
    .sort((a, b) => b.multiple - a.multiple);

  const model: FittedModel = {
    version: MODEL_VERSION,
    peers: peers.length,
    trimmed_peers: kept.length,
    intercept: round4(fit.intercept),
    slope: round4(fit.slope),
    growth_coef: round4(fit.growthCoef),
    age_coef: round4(fit.ageCoef),
    growth_floor: GROWTH_FLOOR,
    growth_cap: GROWTH_CAP,
    unknown_age_days: UNKNOWN_AGE_DAYS,
    farmers_share: FARMERS_SHARE,
    global_token_odds: 0,
    walk_forward: walkForward,
    leave_one_out: leaveOneOut,
    categories,
  };
  return { fit, trimmed: kept, peers: peers.length, model };
}

/** Token odds from the peers' record: TVL-quartile share of protocols that record a token. */
function tokenOdds(snapshot: Snapshot): { odds: Map<string, number>; global: number } {
  const sorted = [...snapshot.protocols].sort((a, b) => a.tvl_usd - b.tvl_usd);
  const n = sorted.length;
  const q1 = sorted[Math.floor(n * 0.25)]!.tvl_usd;
  const q2 = sorted[Math.floor(n * 0.5)]!.tvl_usd;
  const q3 = sorted[Math.floor(n * 0.75)]!.tvl_usd;
  const buckets: { total: number; live: number }[] = [
    { total: 0, live: 0 },
    { total: 0, live: 0 },
    { total: 0, live: 0 },
    { total: 0, live: 0 },
  ];
  for (const p of snapshot.protocols) {
    const b = p.tvl_usd < q1 ? 0 : p.tvl_usd < q2 ? 1 : p.tvl_usd < q3 ? 2 : 3;
    buckets[b]!.total++;
    if (!isPreToken(p)) buckets[b]!.live++;
  }
  const global = snapshot.protocols.filter((p) => !isPreToken(p)).length / Math.max(1, n);
  const odds = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const b = p.tvl_usd < q1 ? 0 : p.tvl_usd < q2 ? 1 : p.tvl_usd < q3 ? 2 : 3;
    const bk = buckets[b]!;
    // Shrink toward the global share with a 20-protocol prior.
    odds.set(p.slug, (bk.live + 20 * global) / (bk.total + 20));
  }
  return { odds, global };
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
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
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  return [
    { text: 'Open a fresh wallet that holds only the funds you plan to farm, and store its seed phrase offline.', cost_usd: 2, time_min: 5, cost: 'about $2 of gas', time: '5 minutes' },
    { text: actionFor(p, capital, chain), cost_usd: gas, time_min: 15, cost: `$${capital} of capital plus about $${gas} of gas`, time: '15 minutes to set up' },
    { text: 'Do one qualifying action every week, such as a deposit, a borrow, a swap or a vote.', cost_usd: 2, time_min: 10, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Keep the position open for at least ${hold} days so the activity lands in more than one snapshot.`, cost_usd: 0, time_min: 0, cost: `the $${capital} stays locked in the position`, time: `${hold} days` },
    { text: `Before withdrawing, open ${p.name}'s own points or rewards page and claim only from the link it publishes.`, cost_usd: 0, time_min: 10, cost: 'nothing to check; never pay to claim', time: '10 minutes' },
    { text: 'Record the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost_usd: 0, time_min: 5, cost: 'nothing but the log', time: '5 minutes' },
  ];
}

/** Farm economics under the one labelled assumption: farmers take 2.5% of implied value.
 * Cost counts gas and fees only — the farm capital is locked in the position, not spent. */
export function farmEconomics(p: SnapshotProtocol, implied: number, steps: FarmStep[], age: number | null): { netPerHour: number; verdict: 'FARM' | 'THIN' | 'SKIP'; costUsd: number; hours: number } {
  const costUsd = steps.reduce((s, st) => s + st.cost_usd, 0) + 2 * Math.ceil(holdDaysFor(age) / 7);
  const hours = 1 + (holdDaysFor(age) / 7) * 0.25;
  const farmers = clamp(Math.round(2 * Math.sqrt(Math.max(1, p.tvl_usd))), 200, 50_000);
  const perFarmer = (FARMERS_SHARE * implied) / farmers;
  const netPerHour = (perFarmer - costUsd) / hours;
  const verdict: 'FARM' | 'THIN' | 'SKIP' = netPerHour >= 4 ? 'FARM' : netPerHour >= 0 ? 'THIN' : 'SKIP';
  return { netPerHour: round4(netPerHour), verdict, costUsd, hours: round4(hours) };
}

/** The protocols the board ranks: launch-shape pre-token protocols only, strongest implied value first.
 * Every excluded-shape pre-token protocol is set aside, never ranked: a CEX, a bridge, a
 * wrapped or staked product has no token launch to farm, so ranking it first with a SKIP
 * verdict would be incoherent — the board's rank 1 must be a real launch candidate. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { fit, peers, model } = fitAndValidate(snapshot);
  const { odds, global } = tokenOdds(snapshot);
  model.global_token_odds = round4(global);
  const watch = new Set(snapshot.watchlist);
  const pre = snapshot.protocols.filter(isPreToken);
  const eligible = pre.filter((p) => launchShape(p).shape === 'eligible');
  const scored = eligible.map((p) => {
    const m = impliedUnder(fit, p, snapshot.as_of);
    const steps = farmSteps(p, m.age);
    const econ = farmEconomics(p, m.implied, steps, m.age);
    const shape = launchShape(p);
    return { p, m, steps, econ, shape, verdict: econ.verdict };
  });
  scored.sort((a, b) => b.m.implied - a.m.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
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
    age_days: s.m.age,
    implied_value_usd: s.m.implied,
    token_odds: round4(odds.get(s.p.slug) ?? global),
    net_per_hour_usd: s.econ.netPerHour,
    verdict: s.verdict,
    launch_shape: s.shape.shape,
    shape_note: s.shape.note,
    model: {
      base_usd: Math.round(s.m.base),
      category_multiple: round4(s.m.catMult),
      growth_multiplier: round4(s.m.growthMult),
      maturity_multiplier: round4(s.m.maturityMult),
      growth_pct: s.m.growthPct,
      age_days: s.m.age,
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
  const rows: RadarRow[] = board.map((r) => {
    const p = pre.find((x) => x.slug === r.slug)!;
    const steps = farmSteps(p, r.age_days);
    const econ = farmEconomics(p, r.implied_value_usd, steps, r.age_days);
    return {
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains.slice(0, 3),
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      implied_value_usd: r.implied_value_usd,
      base_usd: r.model.base_usd,
      category_multiple: r.model.category_multiple,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      token_odds: r.token_odds,
      net_per_hour_usd: r.net_per_hour_usd,
      verdict: r.verdict,
      farm_cost_usd: econ.costUsd,
      farm_hours: econ.hours,
      watchlist: watch.has(r.slug),
      launch_shape: r.launch_shape,
      shape_note: r.shape_note,
    };
  });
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
  void peers;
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
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
