// Token Radar v1.2 — plain dashboard. Reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the board, filters, per-protocol detail, the set-aside lane and the
// live-token lane. No network: every byte shown is in data.js.
// v1.3: nearest neighbors are launch-shape only (DATA.live carries the flag from the same
// rule as the board); the Validation box states the fitted logistic odds instead of the
// flat global share; the farmers count in the detail formula is explained
// (2 x sqrt(TVL), capped at 50,000). Farm steps are the same
// derivation main.ts writes to board.json (category, chains, TVL, age decide action, capital,
// hold, cost, time — gas is chain-calibrated, and the header cost/time are the sums of the
// steps). The ranked board is launch-shape pre-token only; the 144 excluded-shape
// pre-token protocols sit in their own lane with the reason and the TVL — no implied value,
// no net $/hour, no farm verdict — and the 416 live-token protocols sit in theirs. The
// farmers'-share slider is a view control only: it recomputes net $/hour and verdicts live
// from data.js, while board.json stays computed at 2.5%.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', wl: false, minTvl: 0, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, share: 0.025 };
  var fmtInt = new Intl.NumberFormat('en-US');
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + fmtInt.format(Math.round(n));
  }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.max(0, Math.round(d)) + 'd'; }
  function fmtHr(n) { if (!isFinite(n)) return 'n/a'; return (n >= 0 ? '+$' : '-$') + Math.abs(n).toFixed(2) + '/h'; }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k === 'html') node.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(x); });
      else if (typeof c === 'string') node.appendChild(document.createTextNode(c));
      else node.appendChild(c);
    }
    return node;
  }
  // ---- farm plan (same derivation as lib/model.ts farmSteps) ----
  // Gas is chain-calibrated, from the protocol's first chain; the header cost and time are
  // the sums of the steps' own costs and times. The capital is locked, never a cost.
  var GAS = { Ethereum: { setup: 20, weekly: 5 }, Arbitrum: { setup: 0.35, weekly: 0.1 }, Optimism: { setup: 0.35, weekly: 0.1 }, Base: { setup: 0.35, weekly: 0.1 }, Solana: { setup: 0.01, weekly: 0.01 } };
  var GAS_DEFAULT = { setup: 2, weekly: 0.5 };
  function chainOf(p) { return p.chains && p.chains.length ? p.chains[0] : 'its main chain'; }
  function gasFor(p) { return GAS[chainOf(p)] || GAS_DEFAULT; }
  function gasWords(n) { return n >= 1 ? '$' + (Number.isInteger(n) ? n : n.toFixed(2)) : '$' + n.toFixed(2); }
  function capitalFor(p) { if (p.tvl_usd >= 5e9) return 250; if (p.tvl_usd >= 1e9) return 150; if (p.tvl_usd >= 1e8) return 100; return 50; }
  function holdFor(age) { if (age === null || age === undefined) return 30; if (age < 180) return 60; if (age < 365) return 45; return 30; }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), n = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Lend $' + capital + ' of USDC into ' + n + ' on ' + chain + ' and leave the loan open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Add $' + capital + ' of liquidity to the main ' + n + ' pool on ' + chain + ' and leave it in place.';
    if (c.indexOf('bridge') >= 0) return 'Move $' + capital + ' of USDC across to ' + chain + ' with ' + n + ', then put the bridged funds to work in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's native staking asset through " + n + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Post $' + capital + ' of USDC as margin on ' + n + ' and open a single small hedged trade.';
    if (c.indexOf('prediction') >= 0) return 'Back one market on ' + n + ' with $' + capital + ' and let the position run to settlement.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Put $' + capital + ' into a ' + n + ' vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or lock $' + capital + ' of the stable asset through ' + n + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of " + n + "'s yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + n + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('liquid') >= 0) return 'Deposit $' + capital + " into " + n + "'s liquid position on " + chain + ' and keep the receipt.';
    return 'Deposit $' + capital + ' of USDC into ' + n + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), n = p.name;
    if (c.indexOf('dex') >= 0) return 'Execute 3 swaps routing through ' + n + "'s deepest liquidity pool on " + chain + '.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply your $' + capital + ' principal as collateral on ' + n + ' and borrow a small stablecoin position against it.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of native gas tokens back and forth across chains with ' + n + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Check the latest curator proposal on ' + n + ' and vote with your vault shares.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Check your hedged position on ' + n + ' and rebalance the hedge if it drifted.';
    if (c.indexOf('rwa') >= 0) return 'Claim the accrued yield on your ' + n + ' yield-bearing asset on ' + chain + '.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Check the staking rewards on ' + n + ' and claim only what the protocol\'s own page offers.';
    if (c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Harvest the week\'s yield on your ' + n + ' position on ' + chain + ' and compound it back in.';
    if (c.indexOf('stable') >= 0) return 'Check the peg and the mint rate on ' + n + ', and top up the position if it drifted.';
    if (c.indexOf('prediction') >= 0) return 'Settle one open market on ' + n + ' and open the next week\u2019s position.';
    if (c.indexOf('insurance') >= 0) return 'Check your cover on ' + n + ' is still active and renew it before it lapses.';
    if (c.indexOf('liquid') >= 0) return 'Check your liquid position on ' + n + ' and rebalance it if the ratio moved.';
    return 'Do one qualifying action on ' + n + ' \u2014 a deposit, a borrow, a swap or a vote \u2014 and keep the position open.';
  }
  function farmSteps(p) {
    var chain = chainOf(p), gas = gasFor(p), capital = capitalFor(p), hold = holdFor(p.age_days);
    var weeks = Math.max(1, Math.floor(hold / 7));
    var weeklyCost = Math.round(gas.weekly * weeks * 100) / 100;
    var raw = [
      ['Open a fresh wallet that holds only the funds you plan to farm, and store its seed phrase offline.', 'nothing \u2014 no on-chain action', '5 minutes'],
      [actionFor(p, capital, chain), 'capital $' + capital + ' locked (not a cost) plus about ' + gasWords(gas.setup) + ' of gas', '15 minutes to set up'],
      [weeklyActionFor(p, capital, chain), 'about ' + gasWords(gas.weekly) + ' of gas a week, ' + gasWords(weeklyCost) + ' over ' + weeks + ' weeks', '10 minutes a week, ' + weeks + ' weeks'],
      ['Keep the position open for at least ' + hold + ' days so the activity lands in more than one snapshot.', 'the $' + capital + ' stays locked in the position', hold + ' days (calendar, not work)'],
      ["Before withdrawing, open " + p.name + "'s own points or rewards page and claim only from the link it publishes.", 'nothing to check; never pay to claim', '10 minutes'],
      ['Record the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', 'nothing but the log', '5 minutes']
    ];
    return raw.map(function (s) { return s[0] + ' Cost: ' + s[1] + '. Time: ' + s[2] + '.'; });
  }
  // ---- live farm economics (same derivation as lib/model.ts farmEconomics) ----
  // Expected value = token odds x farmers' share x implied value, split among an estimated
  // 2 x sqrt(TVL) farmers (200-50,000), minus gas, over the active hours. The slider moves
  // only the share, and only in this view: board.json stays computed at 2.5%.
  function farmersFor(tvl) { return Math.min(50000, Math.max(200, Math.round(2 * Math.sqrt(Math.max(1, tvl))))); }
  function econFor(r, share) {
    var s = share === undefined ? state.share : share;
    var expected = r.token_odds * s * r.implied_value_usd / farmersFor(r.tvl_usd);
    var net = (expected - r.farm_cost_usd) / Math.max(r.farm_hours, 1 / 60);
    return { net: net, verdict: net >= 4 ? 'FARM' : net >= 0 ? 'THIN' : 'SKIP', expected: expected };
  }
  // ---- hash state (deep links for the screenshots) ----
  function readHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) return;
    var ps = new URLSearchParams(h);
    if (ps.get('q')) state.q = ps.get('q');
    if (ps.get('p')) state.selected = ps.get('p');
    if (ps.get('category')) state.category = ps.get('category');
    if (ps.get('chain')) state.chain = ps.get('chain');
    if (ps.get('verdict')) state.verdict = ps.get('verdict');
    if (ps.get('tab')) state.tab = ps.get('tab');
    if (ps.get('wl') === '1') state.wl = true;
    if (ps.get('mintvl')) state.minTvl = Number(ps.get('mintvl')) || 0;
  }
  function writeHash() {
    var ps = new URLSearchParams();
    if (state.q) ps.set('q', state.q);
    if (state.category !== 'all') ps.set('category', state.category);
    if (state.chain !== 'all') ps.set('chain', state.chain);
    if (state.verdict !== 'all') ps.set('verdict', state.verdict);
    if (state.wl) ps.set('wl', '1');
    if (state.minTvl) ps.set('mintvl', String(state.minTvl));
    if (state.tab !== 'pre-token') ps.set('tab', state.tab);
    if (state.selected) ps.set('p', state.selected);
    var next = ps.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.verdict !== 'all' && econFor(r).verdict !== state.verdict) return false;
      if (state.wl && !r.watchlist) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'net') { av = econFor(a).net; bv = econFor(b).net; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function verdictCounts() {
    var c = { FARM: 0, THIN: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { c[econFor(r).verdict]++; });
    return c;
  }
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('b', { text: 'Token Radar' }), el('span', { text: 'which pre-token protocol is worth farming next' })),
      el('div', { class: 'top-meta' },
        el('span', { html: 'Snapshot <b>' + DATA.as_of + '</b>' }),
        el('span', { html: 'Source <b>DefiLlama</b>' }),
        el('span', { html: 'Model <b>' + DATA.model.version + '</b>' })
      ));
  }
  function kpis() {
    var m = DATA.model, vc = verdictCounts();
    return el('section', { class: 'kpis' },
      el('div', { class: 'kpi' }, el('span', { text: 'Watchlist' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('small', { text: 'covered, floor $50M' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Board rows' }), el('b', { text: String(DATA.board_size) }), el('small', { text: 'launch-shape pre-token only' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Set aside' }), el('b', { text: String(DATA.set_aside_size) }), el('small', { text: 'not a launch — reason shown' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Live tokens' }), el('b', { text: String(DATA.live_size) }), el('small', { text: 'set aside, market values' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Walk-forward' }), el('b', { text: 'x' + m.walk_forward.multiple }), el('small', { text: 'median err, ' + m.walk_forward.n_test + ' held out' })),
      el('div', { class: 'kpi' }, el('span', { text: 'Leave-one-out' }), el('b', { text: 'x' + m.leave_one_out.multiple }), el('small', { text: 'median err, ' + m.leave_one_out.n_test + ' peers' })),
      el('div', { class: 'kpi', id: 'kpi-verdicts' }, el('span', { text: 'Verdicts' }), el('b', { text: vc.FARM + ' FARM' }), el('small', { text: vc.THIN + ' THIN · ' + vc.SKIP + ' SKIP' })));
  }
  function integrity() {
    var m = DATA.model;
    var shipped = (m.candidates || []).filter(function (c) { return c.shipped; })[0];
    return el('ul', { class: 'integrity' },
      el('li', null, el('b', { text: 'Source. ' }), 'DefiLlama protocol index, snapshot ' + DATA.as_of + '.'),
      el('li', null, el('b', { text: '“Records no token” ≠ has none. ' }), 'It means the record carries no token — never that the protocol has none.'),
      el('li', null, el('b', { text: 'Implied value is a model. ' }), 'Fitted on ' + m.peers + ' live-token peers, MAD-trimmed to ' + m.trimmed_peers + '; the shipped model is the ' + (shipped ? shipped.name : 'best walk-forward') + '. Not a price, and not a promise a token will launch.'),
      el('li', null, el('b', { text: 'Set aside, not ranked. ' }), 'Rows the watchlist rule excludes (exchanges, bridges, wrapped or staked products, versioned pools) sit in the “Set aside — not a launch” lane with the reason and their TVL — no implied value, no net $/hour, no farm verdict. Farm verdicts assume farmers together take 2.5% of implied value (see Model, below).'));
  }
  function lede() {
    var m = DATA.model;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $50M of TVL and no token on record. The board ranks the ' + DATA.board_size + ' launch-shape pre-token protocols in the snapshot — the early radar below the floor included. The ' + DATA.set_aside_size + ' pre-token protocols whose shape is not a launch (exchanges, bridges, wrapped or staked products) are set aside in their own lane, and the ' + DATA.live_size + ' protocols whose token already trades sit in theirs, with market values, never modelled.' })),
      el('div', { class: 'valid' },
        el('h3', { text: 'Validation — fitted, then tested held-out twice' }),
        el('p', { class: 'sub', text: 'Strict Chronological Walk-Forward: trained on the oldest 70% of live peers, tested on the newest 30%. No future leakage.' }),
        el('table', null, el('tbody', null,
          el('tr', null, el('td', { text: 'Walk-forward (70% fit, 30% tested)' }), el('td', { text: 'median x' + m.walk_forward.multiple + ' · x2 ' + Math.round(m.walk_forward.within_x2 * 100) + '%' })),
          el('tr', null, el('td', { text: 'Leave-one-out (' + m.leave_one_out.n_test + ' peers)' }), el('td', { text: 'median x' + m.leave_one_out.multiple + ' · x2 ' + Math.round(m.leave_one_out.within_x2 * 100) + '%' })),
          el('tr', null, el('td', { text: 'Model shipped' }), el('td', { text: 'log(mcap) = ' + m.intercept + ' + ' + m.slope + ' x log(TVL)' })),
          el('tr', null, el('td', { text: 'Token odds (fitted logistic)' }), el('td', { class: 'wrap', text: 'fitted logistic on log(TVL), age and category token-share — global base rate ' + Math.round(m.global_token_odds * 100) + '% of protocols record a token' }))))));
  }
  function controls() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', placeholder: 'Search name, slug, category', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSel = el('select', { 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); }));
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var chainSel = el('select', { 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); }));
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var verSel = el('select', { 'aria-label': 'Filter by verdict' },
      el('option', { value: 'all', text: 'All verdicts' }),
      ['FARM', 'THIN', 'SKIP'].map(function (v) { return el('option', { value: v, text: v + ' only', selected: v === state.verdict ? 'selected' : null }); }));
    verSel.addEventListener('change', function () { state.verdict = verSel.value; writeHash(); render(); });
    var tvlSel = el('select', { 'aria-label': 'Minimum TVL' },
      [[0, 'Any TVL'], [5e7, 'TVL $50M+'], [2.5e8, 'TVL $250M+'], [1e9, 'TVL $1B+']].map(function (o) { return el('option', { value: String(o[0]), text: o[1], selected: o[0] === state.minTvl ? 'selected' : null }); }));
    tvlSel.addEventListener('change', function () { state.minTvl = Number(tvlSel.value); writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.wl ? 'checked' : null });
    wl.addEventListener('change', function () { state.wl = wl.checked; writeHash(); render(); });
    var shareVal = el('b', { id: 'share-val', text: (state.share * 100).toFixed(1) + '%' });
    var share = el('input', { type: 'range', id: 'share', min: '0.5', max: '5', step: '0.1', value: String(state.share * 100), 'aria-label': "Farmers' share of implied value" });
    share.addEventListener('input', function () { state.share = Number(share.value) / 100; updateEconomics(); });
    share.addEventListener('change', function () { render(); });
    var shareNote = el('span', { class: 'share-note', text: 'view control only — board.json stays at 2.5%' });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Already trades', onclick: function () { state.tab = 'live'; render(); } });
    var clear = el('button', { type: 'button', class: 'btn', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; state.wl = false; state.minTvl = 0; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { text: 'Verdict' }), verSel),
      el('div', { class: 'field' }, el('label', { text: 'Min TVL' }), tvlSel),
      el('div', { class: 'field share-field' }, el('label', { text: 'Farmers’ share' }), share, el('span', { class: 'share-val' }, shareVal, ' ', shareNote)),
      el('label', { class: 'check', for: 'wl' }, wl, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      clear,
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' of ' + DATA.board_size + ' rows shown' : DATA.live.length + ' live-token protocols' }));
  }
  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null));
  }
  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; state.wl = false; state.minTvl = 0; writeHash(); render(); } })));
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var g = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var gc = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var e = econFor(r);
      tbody.appendChild(el('tr', {
        'data-slug': r.slug, 'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + ' ' }),
          r.watchlist ? el('span', { class: 'tag wl', text: 'watchlist' }) : null,
          r.launch_shape === 'excluded' ? el('span', { class: 'tag', text: 'excluded shape' }) : null)),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + gc, text: g }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'ci', text: '68% CI ' + fmtUsd(r.implied_ci_lo_usd) + '–' + fmtUsd(r.implied_ci_hi_usd) }))),
        el('td', { class: 'num', text: Math.round(r.token_odds * 100) + '%' }),
        el('td', { class: 'num ' + (e.net >= 0 ? 'pos' : 'neg'), text: fmtHr(e.net) }),
        el('td', null, el('span', { class: 'pill ' + e.verdict, text: e.verdict }))));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sub', text: 'Launch-shape pre-token protocols, strongest implied value first. Select a row for its model breakdown, farm plan and live peers.' }),
        el('thead', null, el('tr', null,
          sortHeader('implied', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'),
          sortHeader('age', 'Age'), sortHeader('implied', 'Implied value'), sortHeader('odds', 'Token odds'),
          sortHeader('net', 'Net / hour'), el('th', { scope: 'col', text: 'Verdict' }))),
        tbody)));
  }
  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', { onclick: function () { } },
        el('td', null, el('span', { class: 'tag', text: 'live' })),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_tvl === null ? 'n/a' : r.mcap_tvl.toFixed(2) + 'x' }),
        el('td', null, el('span', { class: 'sub', text: 'already trades' }))));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sub', text: 'Token live: these ' + DATA.live.length + ' protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking — and they are the peers the model is fitted on.' }),
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }), el('th', { scope: 'col', text: 'Token' }))),
        tbody)));
  }
  // Set aside — not a launch: every excluded-shape pre-token protocol, largest TVL first.
  // The reason and the TVL are shown; no implied value, no net $/hour, no farm verdict —
  // those numbers would imply a launch worth farming where there is none.
  function setAsideSection() {
    var counts = (DATA.set_aside_counts || []).map(function (c) { return c.count + ' ' + c.reason; }).join(' · ');
    var tbody = el('tbody');
    (DATA.set_aside || []).forEach(function (r) {
      tbody.appendChild(el('tr', { onclick: function () { } },
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('span', { class: 'tag', text: r.reason })),
        el('td', null, el('span', { class: 'sub', text: r.note }))));
    });
    return el('section', { class: 'panel setaside' },
      el('h2', { text: 'Set aside — not a launch (' + DATA.set_aside_size + ')' }),
      el('p', { class: 'sub', text: 'These ' + DATA.set_aside_size + ' protocols record no token, but their shape is not a launch under the watchlist rule — ' + counts + '. They are accounted for here and nowhere ranked: no implied value, no net $/hour, no farm verdict.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Age' }), el('th', { scope: 'col', text: 'Reason set aside' }), el('th', { scope: 'col', text: 'Why' }))),
          tbody)));
  }
  function modelPanel() {
    var m = DATA.model;
    var shipped = (m.candidates || []).filter(function (c) { return c.shipped; })[0] || m.candidates[0];
    var o = m.odds;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { text: 'One function scores every row, fitted from the ' + m.peers + ' launch-shape live-token peers with a positive market cap — the CEX / Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking categories are left out of the fit, because they are not comparable launches — never from a hand-kept list of names. The curve is log-log OLS on log(TVL), MAD-trimmed twice to ' + m.trimmed_peers + ' peers. Three candidates were fitted and validated the same way, and the board ships the one with the best walk-forward median error — the plain curve, this time. The ensemble idea did not survive contact with the data, and the table below says so instead of hiding it.' }),
      el('div', { class: 'formula' }, 'shipped: implied = exp(' + m.intercept + ' + ' + m.slope + ' x ln(TVL))  ·  ensemble tested: implied = sqrt(exp(' + m.intercept + ' + ' + m.slope + ' x ln(TVL)) x TVL x category-median)'),
      el('h3', { text: 'Candidates — walk-forward and leave-one-out, same peers, same split' }),
      el('table', { class: 'plain' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Model' }), el('th', { scope: 'col', text: 'Walk-forward' }), el('th', { scope: 'col', text: 'Within x2' }), el('th', { scope: 'col', text: 'Leave-one-out' }), el('th', { scope: 'col', text: 'Within x2' }))),
        el('tbody', null, m.candidates.map(function (c) {
          return el('tr', null,
            el('td', { text: c.name + (c.shipped ? ' — shipped' : '') }),
            el('td', { class: 'num', text: 'x' + c.walk_forward.multiple }),
            el('td', { class: 'num', text: Math.round(c.walk_forward.within_x2 * 100) + '%' }),
            el('td', { class: 'num', text: 'x' + c.leave_one_out.multiple }),
            el('td', { class: 'num', text: Math.round(c.leave_one_out.within_x2 * 100) + '%' }));
        }))),
      el('p', { text: 'Walk-forward is strict and chronological: trained on the oldest 70% of live peers, tested on the newest 30% — no random hold-out, so no future market regime leaks into the training set. The curve wins because the category medians are noisy on 90 peers: the ensemble’s second term drags predictions toward small-sample category values (Cross Chain Bridge 1.22x on 4 peers, Lending 0.13x on 14). Value grows sublinearly with TVL (slope ' + m.slope + ' < 1), so a dollar of TVL is worth less at scale.' }),
      el('h3', { text: 'Confidence intervals — why every value shows a range' }),
      el('p', { text: 'Each implied value is a point estimate plus a 68% interval from the shipped model’s leave-one-out log-error spread (σ = ' + m.ci_sigma + '): implied x exp(±σ). The interval is wide — about 0.18x to 5.6x around the point — because TVL alone predicts a market cap only within ~3x at the median (leave-one-out). A single number would be false precision; the range is the honest statement.' }),
      el('h3', { text: 'Token odds — fitted from the peers’ record' }),
      el('p', { text: 'A logistic regression on all ' + DATA.total_protocols + ' protocols (1 = records a token, 0 = does not): odds = 1 / (1 + exp(-(' + o.intercept + ' + ' + o.log_tvl + ' x z(ln TVL) + ' + o.age + ' x z(ln(1+age)) + ' + o.cat_share + ' x (category token-share − ' + o.global_share + ')))). The intercept is calibrated so the mean predicted odds equal the global share, ' + Math.round(o.global_share * 100) + '%. Young categories whose protocols have rarely launched a token yet — Risk Curators, Onchain Capital Allocator — get low odds even at large TVL; that is the base rate, not a bug. This radar does not predict whether or when a token launches.' }),
      el('h3', { text: 'Farm economics — one labelled assumption, and what it does' }),
      el('p', { text: 'Farmers together take 2.5% of implied value, split among an estimated 2 x sqrt(TVL) farmers (200–50,000), and only the share the token odds expect to arrive: expected value = token odds x 2.5% x implied / farmers. Net $/hour = (expected value − gas cost) / active hours. Gas is chain-calibrated from the protocol’s first chain: Ethereum $20 setup / $5 a week, Arbitrum / Optimism / Base $0.35 / $0.10, Solana $0.01 / $0.01, anything else $2 / $0.50. The farm cost and farm time in each detail view are the sums of that plan’s own steps — never a separate number — and the farm capital is locked in the position, not spent. Verdict: net >= $4/h FARM, >= $0 THIN, else SKIP.' }),
      el('h3', { text: 'The 2.5% assumption, in the open — verdict spread at each share' }),
      el('p', { text: 'The share is an assumption, never data. Move the slider above the board and the verdicts move live; the sweep below is the same calculation at four shares, from the shipped model and the fitted odds. board.json stays computed at 2.5%.' }),
      el('table', { class: 'plain' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Farmers’ share' }), el('th', { scope: 'col', text: 'FARM' }), el('th', { scope: 'col', text: 'THIN' }), el('th', { scope: 'col', text: 'SKIP' }))),
        el('tbody', null, m.share_sweep.map(function (s) {
          return el('tr', null,
            el('td', { text: (s.share * 100).toFixed(1) + '%' + (s.share === m.farmers_share ? ' — board.json' : '') }),
            el('td', { class: 'num', text: String(s.farm) }),
            el('td', { class: 'num', text: String(s.thin) }),
            el('td', { class: 'num', text: String(s.skip) }));
        }))),
      el('h3', { text: 'Median Mcap/TVL multiple by category (peers only)' }),
      el('div', { class: 'catgrid' }, m.categories.map(function (c) { return el('div', null, el('span', { text: c.category + ' (n=' + c.n + ')' }), el('b', { text: c.multiple.toFixed(2) + 'x' })); })));
  }
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var e = econFor(row);
    var m = DATA.model;
    var shipped = (m.candidates || []).filter(function (c) { return c.shipped; })[0];
    var isEnsemble = shipped && shipped.name.indexOf('ensemble') === 0;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'sub', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · on the watchlist' : ' · below the watchlist floor') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' · ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · listed ' + (row.listed_at || 'date unknown') })),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })));
    dialog.appendChild(el('section', { class: 'detail-sec' },
      el('h3', { text: 'Implied value — every term shown' }),
      el('div', { class: 'eq' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Curve value' }), el('b', { text: fmtUsd(row.curve_usd) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { text: row.category_multiple.toFixed(2) + 'x' })),
        el('div', null, el('span', { text: 'Category-median value' }), el('b', { text: fmtUsd(row.median_usd) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: '68% confidence interval' }), el('b', { text: fmtUsd(row.implied_ci_lo_usd) + ' – ' + fmtUsd(row.implied_ci_hi_usd) }))),
      el('p', { class: 'sub', text: (isEnsemble ? 'implied = sqrt(curve x category-median) = sqrt(' + fmtUsd(row.curve_usd) + ' x ' + fmtUsd(row.median_usd) + '). ' : 'implied = curve = ' + fmtUsd(row.curve_usd) + ' — the TVL-only curve shipped because it won the walk-forward test (see Model); the ensemble’s median term is shown above for comparison. ') + '68% CI from the leave-one-out spread (σ = ' + m.ci_sigma + '): wide, because TVL alone predicts a market cap only within ~3x at the median. Token odds ' + Math.round(row.token_odds * 100) + '% (fitted logistic on TVL, age and category token-share). An estimate, not a price.' })));
    dialog.appendChild(el('section', { class: 'detail-sec' },
      el('h3', { text: 'Farm economics — ' + e.verdict }),
      el('div', { class: 'econ' },
        el('div', null, el('span', { class: 'sub', text: 'Net per hour' }), el('b', { text: fmtHr(e.net) })),
        el('div', null, el('span', { class: 'sub', text: 'Farm cost (sum of the steps)' }), el('b', { text: '$' + row.farm_cost_usd })),
        el('div', null, el('span', { class: 'sub', text: 'Farm time (active, sum of the steps)' }), el('b', { text: row.farm_hours.toFixed(2) + ' h' })),
        el('div', null, el('span', { class: 'sub', text: 'Capital locked' }), el('b', { text: '$' + row.farm_capital_usd + ' (returned, not a cost)' })),
        el('div', null, el('span', { class: 'sub', text: 'Assumption' }), el('b', { text: 'farmers take ' + (state.share * 100).toFixed(1) + '% of implied (board.json: 2.5%)' }))),
      el('p', { class: 'sub', text: 'Expected value = token odds x share x implied / ' + farmersFor(row.tvl_usd).toLocaleString('en-US') + ' farmers — the estimated farmers competing globally for this launch (2 × √TVL, capped at 50,000). Verdict: net >= $4/h FARM, >= $0 THIN, else SKIP. The cost and time above are the sums of the 6 steps below — add them up and they match.' })));
    dialog.appendChild(el('section', { class: 'detail-sec' },
      el('h3', { text: 'Farm plan — 6 steps, cost and time on each' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        return el('li', null, el('b', { text: at >= 0 ? s.slice(0, at) : s }), ' ', el('span', { class: 'cost', text: at >= 0 ? s.slice(at + 1) : '' }));
      }))));
    // Nearest live neighbors: the 3 LAUNCH-SHAPE live-token protocols with a real market cap
    // whose TVL is closest to this one's, same category first, then the closest of any
    // category — real names, real market caps, so the implied value can be checked at a
    // glance. A bridge, an exchange or a wrapped/staked product is not a launch, so it can
    // never be a launch's nearest peer: the filter uses the same launch-shape flag as the
    // board. Fewer than 3 launch-shape neighbors near this size: show what exists and say
    // so in the caption — never pad with an excluded shape. Closeness is |ln(TVL ratio)|,
    // with a small bonus (0.35, about 1.4x of TVL) for the same category, so a
    // same-category protocol wins a near tie but a 200x-smaller one cannot.
    var closeness = function (l) {
      var d = Math.abs(Math.log(l.tvl_usd / row.tvl_usd));
      return l.category === row.category ? d - 0.35 : d;
    };
    var neighbors = DATA.live.filter(function (l) { return l.mcap_usd !== null && l.mcap_usd > 0 && l.launch_shape === 'eligible'; })
      .sort(function (a, b) { return closeness(a) - closeness(b); }).slice(0, 3);
    if (neighbors.length) {
      var neighborNote = neighbors.length < 3 ? ' Only ' + neighbors.length + ' launch-shape live protocol' + (neighbors.length === 1 ? '' : 's') + ' trade' + (neighbors.length === 1 ? 's' : '') + ' near this size.' : '';
      dialog.appendChild(el('section', { class: 'detail-sec' },
        el('h3', { text: 'Nearest live neighbors — the closest TVLs that already trade' }),
        el('p', { class: 'sub', text: 'If ' + row.name + ' is worth ' + fmtUsd(row.implied_value_usd) + ', these are the launch-shape live protocols nearest its size — exchanges, bridges and wrapped or staked products are excluded, as on the board. Their market caps are facts, not models.' + neighborNote }),
        el('table', { class: 'comps' }, el('tbody', null, neighbors.map(function (l) {
          return el('tr', null, el('td', { text: l.name }), el('td', { class: 'num', text: fmtUsd(l.tvl_usd) }), el('td', { class: 'num', text: fmtUsd(l.mcap_usd) }), el('td', { class: 'num', text: l.mcap_tvl === null ? 'n/a' : l.mcap_tvl.toFixed(2) + 'x' }));
        })))));
    }
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }
  // The slider moves net $/hour and verdicts live, in place, without rebuilding the page
  // (rebuilding would drop the slider mid-drag). The 'change' event then re-renders, so a
  // verdict filter that now matches a different set of rows is applied exactly.
  function updateEconomics() {
    var vc = verdictCounts();
    var kv = document.getElementById('kpi-verdicts');
    if (kv) {
      var kb = kv.querySelector('b');
      if (kb) kb.textContent = vc.FARM + ' FARM';
      var ksm = kv.querySelector('small');
      if (ksm) ksm.textContent = vc.THIN + ' THIN · ' + vc.SKIP + ' SKIP';
    }
    var sv = document.getElementById('share-val');
    if (sv) sv.textContent = (state.share * 100).toFixed(1) + '%';
    var count = document.querySelector('.count');
    if (count) count.textContent = state.tab === 'pre-token' ? rows().length + ' of ' + DATA.board_size + ' rows shown' : DATA.live.length + ' live-token protocols';
    document.querySelectorAll('tbody tr[data-slug]').forEach(function (tr) {
      var slug = tr.getAttribute('data-slug');
      var row = null;
      for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) { row = DATA.rows[i]; break; }
      if (!row) return;
      var e = econFor(row);
      var tds = tr.querySelectorAll('td');
      if (tds[7]) { tds[7].textContent = fmtHr(e.net); tds[7].className = 'num ' + (e.net >= 0 ? 'pos' : 'neg'); }
      if (tds[8]) { var pill = tds[8].querySelector('.pill'); if (pill) { pill.textContent = e.verdict; pill.className = 'pill ' + e.verdict; } }
    });
    if (state.selected) openDetail(state.selected);
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(kpis());
    shell.appendChild(integrity());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(setAsideSection());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(el('p', { class: 'foot', text: 'Token Radar v1.2 · snapshot ' + DATA.as_of + ' · source DefiLlama · ' + DATA.total_protocols + ' protocols accounted for: ' + DATA.board_size + ' launch-shape pre-token ranked, ' + DATA.set_aside_size + ' excluded-shape pre-token set aside, ' + DATA.live_size + ' live set aside · implied value is a model, not a promise.' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }
  readHash();
  render();
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });
})();
