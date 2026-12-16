/* Methodology: how every number in the terminal is built, where it comes from,
   how fresh it is and what it cannot tell you. Replaces the retired
   methodology.html (kept in retired/). Text only, no data file. */
"use strict";
(() => {
  const S = [
    ["scope", "Scope", `
      <p>Everything Energy is a research workstation for physical energy and metals. It answers four questions with free or low-cost public data:
      where a commodity is produced, processed and moved; how tight its balance is against the seasonal norm; what the futures and options
      market is pricing; and which listed energy names screen as rich or cheap.</p>
      <p>Every widget is descriptive unless it says otherwise. The only part held to a predictive standard is the equity signal engine
      (see <a data-go="signals">Equity signals</a>), and even that has thin evidence. Nothing here is investment advice.</p>
      <table class="g"><thead><tr><th class="l">Area</th><th class="l">Widgets</th><th class="l">Unit of analysis</th></tr></thead><tbody>
      <tr><td class="l">Physical map</td><td class="l">World Map, Commodity, Country, Physicals board, Concentration</td><td class="l">country x commodity, latest year</td></tr>
      <tr><td class="l">Flows</td><td class="l">Routes, Chokepoints, US Metals</td><td class="l">route or trade partner</td></tr>
      <tr><td class="l">Balances</td><td class="l">Oil Balance, Products Balance, Gas Balance, Exchange Stocks</td><td class="l">week or month vs 5-year norm</td></tr>
      <tr><td class="l">Markets</td><td class="l">Quotes, Chart, Movers, Curves, Options, Vol monitor</td><td class="l">contract or ticker, daily close</td></tr>
      <tr><td class="l">Returns</td><td class="l">Factor Decomposition, Factor Detail (see <a data-go="factors">Commodity factors</a>)</td><td class="l">%, in excess of T-bills</td></tr>
      <tr><td class="l">Scenarios</td><td class="l">Shock Map (see <a data-go="shock">Shock map</a>)</td><td class="l">% of consumption; world or US with freight</td></tr>
      <tr><td class="l">Equities</td><td class="l">Data grid: Equity signals</td><td class="l">taxonomy basket</td></tr></tbody></table>`],
    ["sources", "Data and freshness", `
      <p>Each data file carries a <code>generated_at</code> stamp and the footer shows the as-of date of what is loaded. A nightly job
      (<code>scripts/refresh_atlas.sh</code>) rebuilds the files, then <code>doctor</code> runs about 40 checks (dates advanced, series
      reconcile, no empty metals) and stops publication if one fails.</p>
      <table class="g"><thead><tr><th class="l">Source</th><th class="l">Feeds</th><th class="l">Cadence</th><th class="l">Notes</th></tr></thead><tbody>
      <tr><td class="l">EIA Weekly Petroleum Status Report</td><td class="l">US crude and products balances</td><td class="l">weekly, Wed</td><td class="l">dnav history workbooks, no key</td></tr>
      <tr><td class="l">EIA Weekly Natural Gas Storage</td><td class="l">Gas storage, 6 regions</td><td class="l">weekly, Thu</td><td class="l">Bcf, working gas</td></tr>
      <tr><td class="l">EIA Short-Term Energy Outlook</td><td class="l">Global liquids, US gas monthly balance</td><td class="l">monthly</td><td class="l">history plus forecast, flagged per month</td></tr>
      <tr><td class="l">Shanghai Futures Exchange</td><td class="l">Exchange Stocks</td><td class="l">weekly, Fri</td><td class="l">public HTML from 2025-10-31, archived once and never rewritten</td></tr>
      <tr><td class="l">UN Comtrade, USGS, COMEX</td><td class="l">US Metals</td><td class="l">monthly / daily</td><td class="l">China data lags to 2024-12</td></tr>
      <tr><td class="l">USGS MCS, EIA, WNA</td><td class="l">Physicals, map shading, concentration</td><td class="l">annual</td><td class="l">latest published year per commodity</td></tr>
      <tr><td class="l">Yahoo Finance</td><td class="l">Quotes, charts, curves, options chains</td><td class="l">daily close, delayed</td><td class="l">not point-in-time</td></tr>
      <tr><td class="l">SEC EDGAR XBRL</td><td class="l">Equity fundamentals</td><td class="l">weekly</td><td class="l">filed date = knowledge date</td></tr></tbody></table>
      <p class="mut">Licensed research data (WRDS) is used only on the local machine for back-tests. No WRDS data, or anything derived from it, is published here.</p>
      <p>Not covered by free data, so not shown: LME warehouse stocks (behind a bot challenge, not scraped), weekly LNG feedgas, and real-time prices.</p>`],
    ["norms", "Seasonal norms", `
      <p>Every "5y" figure uses the <b>same ISO week (or month) over the prior five years, current year excluded</b>. Week 53 is folded into week 52.
      A norm is shown only when at least three of the five years exist; otherwise the cell is blank rather than a guess.</p>
      <ul><li><b>vs 5y</b> = value minus the 5-year average for that week.</li>
      <li><b>5y range</b> = position between the 5-year low (0%) and high (100%); "below 5y low" and "above 5y high" mark breaks.</li>
      <li><b>vs 1y</b> = value minus the same week 364 days earlier (within 4 days for irregular weekly series).</li></ul>
      <p>Chinese series follow the Lunar New Year, which moves between late January and mid February, so ISO-week norms are loose in weeks 3 to 10.</p>`],
    ["oil", "Oil balance", `
      <p>Two balances, both reducing to <b>stock build = supply - demand + unexplained</b>.</p>
      <p><b>Global liquids (monthly, mb/d, STEO).</b> Supply and demand are split into blocs; the implied build is supply minus demand.
      The only timely observed stocks are OECD commercial inventories, so the gap between the implied global build and the observed OECD build
      is the "missing barrels" term: non-OECD stocks, oil on water and measurement error. A one-variable OLS of observed on implied shows how much
      of an implied build historically reaches OECD tanks; its residual sigma is the error band carried over the forecast months.</p>
      <p><b>US crude (weekly, mb/d, WPSR).</b> Production + imports - exports - refinery inputs is the modelled build. What is left against the
      reported stock change is EIA's adjustment (unaccounted-for crude). Watch its trend, not its level.</p>`],
    ["products", "Products balance", `
      <p>Gasoline, distillate and jet fuel from the WPSR: stocks, product supplied (implied demand), production, imports and exports, plus refinery utilisation.</p>
      <ul><li><b>Days of cover</b> = stocks / 4-week average product supplied.</li>
      <li><b>Balance bridge</b>: production + imports - exports - product supplied, against the reported stock change. The residual is blending and
      reclassification. Gasoline carries a structural residual of about -0.4 mb/d because ethanol and blending components enter outside refinery output; this is expected.</li>
      <li>Product supplied is a disappearance measure, not retail sales, so single weeks are noisy. Use the 4-week average.</li></ul>`],
    ["gas", "Gas balance", `
      <p><b>Storage.</b> Lower 48 and five regions, Bcf. The end-of-season projection adds the 5-year average weekly change for every week left in the season
      (to the last Friday on or before 31 March, or 31 October) and compares the result with the 5-year average level for that week. It assumes normal weather
      and is meant as a reference path, not a forecast.</p>
      <p><b>Monthly balance (Bcf/d, STEO).</b> Supply = dry production + supplemental + pipeline and LNG imports. Demand = consumption + LNG and pipeline exports.
      The implied change is supply minus demand; the balancing item is the reported working-gas change minus the implied change.</p>
      <p>LNG is monthly only: weekly feedgas is not in free data.</p>`],
    ["metals", "Metals and exchange stocks", `
      <p><b>SHFE weekly stocks</b>: copper, aluminium, zinc, lead, nickel and tin, tonnes. For each metal the report's Total row gives deliverable stocks and stocks
      on warrant (registered for delivery against futures). A report is archived only if this week minus last week equals the reported change for both columns;
      a report that does not reconcile is refused. Holiday weeks with no report are recorded and not retried.</p>
      <ul><li><b>Warrant share</b> = on warrant / deliverable. Sharp falls in warrants are the usual early sign of a squeeze.</li>
      <li>The archive starts 2025-10-31, so 5-year norms fill in over time.</li></ul>
      <p><b>US metals</b>: imports by origin (Comtrade; when Comtrade gives a month no world weight, the total is the sum of countries and is marked estimated), COMEX warehouse stocks (no free automated source yet: CME blocks scripted downloads) and the aluminum Midwest premium (CME AUP futures).</p>`],
    ["physicals", "Physical atlas", `
      <p>Production by country for each commodity, latest published year, from USGS Mineral Commodity Summaries, EIA and the World Nuclear Association.
      Processing (refining, smelting) is tracked separately from mining where the source splits it, because concentration often sits downstream.</p>
      <ul><li><b>Share</b> = country output / world output, both in the source unit.</li>
      <li><b>Concentration</b>: top-3 share and the Herfindahl index (sum of squared shares, 0 to 10,000). Above 2,500 is highly concentrated.</li>
      <li>"OTH" rows are the source's rest-of-world line, not a country, and are excluded from rankings.</li></ul>
      <p>Pipelines, facilities, routes and chokepoints are hand-curated reference layers, not live flows.</p>`],
    ["curves", "Futures curves", `
      <p>Each curve is the settlement of every listed contract on one date. Comparisons with the past (1 week, 1 month, 1 year ago) hold the <b>contract</b> fixed:
      no continuous front month is rebuilt, so roll gaps never appear as price moves. Curves are archived daily so history accrues from the first run.</p>
      <ul><li><b>Spread</b> = near contract minus far contract. Positive is backwardation (prompt tightness), negative is contango.</li>
      <li><b>Cracks</b>: the 3-2-1 (3 barrels of WTI into 2 of RBOB gasoline and 1 of ULSD) and the single-product cracks, in $/bbl, shown only when all three settle on the same session.</li></ul>`],
    ["factors", "Commodity factors", `
      <p>Splits each commodity's return two ways. Both are exact, so the pieces always add up to the total: <b>return = price change + roll</b>, and
      <b>return = dollar + equities + rates + other commodities + sector + specific</b>.</p>
      <ul><li><b>Return.</b> Yahoo's front-month series jumps every time the contract rolls, so it is a price and not something an investor earned. Where a fund holds the
      commodity (USO, BNO, UGA, UNG, CPER, GLD, SLV, PPLT, PALL) the return is its total return less the 3 month T-bill rate. Diesel, TTF and aluminum have no US-listed fund
      that rolls them: there the front-month price stands in, roll jumps included, and no roll, Sharpe or drawdown is shown.</li>
      <li><b>Roll</b> is return minus the front-month price change: earned in backwardation, paid in contango, after fund fees. It also picks up any difference between the
      contracts the fund holds and the front month (USO spreads across months). Funds and futures close at different times, so the 1 week figure is not shown and the
      1 month figure is good to about a point or two. For the metal funds, which hold bullion, it is mainly the financing cost.</li>
      <li><b>Factors, in order.</b> First macro: the dollar index, world equities (ACWI) and the US 10 year yield, fitted together. Then other commodities: the average of the
      other three sectors with macro removed. Then sector: the average of the other members of the same sector with both removed. A commodity is never in its own factors. For WTI,
      "sector" therefore means "moved with Brent, gasoline and diesel": it says the move was oil-wide and not what caused it.</li>
      <li><b>Betas</b> come from 156 completed weeks, with Newey-West errors. Each layer is tested against the layers before it. Anything with t under 2 is greyed: it still counts
      in the sum, but it is not distinguishable from zero. "Last yr" is the same beta on 52 weeks; where it differs a lot, the link is not stable.</li>
      <li><b>Specific</b> is everything left, including steady drift. Over 3 years its yearly average is "Unexpl./yr".</li>
      <li><b>Adding up.</b> Daily log contributions are summed and scaled by one number per window so that they match the simple return. In very large moves this stretches each piece.</li></ul>
      <p>It describes what a commodity moved with, using betas fitted on the same period. It is not causal and not a forecast. Check on 2026-12-15: with betas from the first two
      years only, the factors explained 85% of WTI's variance in the third year (88% in sample), 82% of silver's (80%), 31% of copper's (39%) and 3% of US gas (4%).
      US gas moves on its own weather and storage, which are not factors here. Three years is short: the standard error on a 3 year Sharpe ratio is about 0.6.</p>`],
    ["shock", "Shock map", `
      <p>Maps a shift in demand (x axis) and supply (y axis), each in % of consumption, to the price move it implies, and back. It is an <b>illustrative model</b>:
      every parameter is a judgment call shown under Assumptions, and the output is a way to size a story, not a forecast.</p>
      <ul><li><b>Net gap.</b> Only demand change minus supply change moves the front month, so the shading runs in 45 degree stripes. Price must rise until consumers
      and producers close part of the gap; stocks absorb the rest. The flow response uses a combined elasticity that grows from its 1 month to its 12 month value as people adjust.
      Published short-run crude elasticities range from about 0.05 to 0.35 each for demand and supply (Kilian and Murphy 2014; Baumeister and Hamilton 2019; Caldara, Cavallo and Iacoviello 2019); the defaults sit at the inelastic end because they reproduce past moves better.</li>
      <li><b>Stocks.</b> Whatever the flow response leaves open drains or fills stocks for as long as the shock lasts. Price relative to stocks follows a storage curve
      (Working 1949): it steepens as stocks near the minimum operating level and again as tanks fill, and is flattest in between. So the same gap moves price more when
      stocks start low, and a long shock moves price more than a short one. Starting stocks come from the balances: OECD commercial crude (EIA STEO, monthly, lagged),
      US working gas and US gasoline and diesel days of cover (EIA weekly), each against its 5 year normal. Metals have no global stock series and start at normal.</li>
      <li><b>Storage cost.</b> The hover box flags any point where the implied contango is deeper than full carry (12 months of storage plus financing): past that point holding
      barrels pays, stocks fill, and the tank-top end of the storage curve takes over. That is how storage cost enters; it caps contango rather than shifting the map.</li>
      <li><b>Telling supply from demand.</b> A price move alone fits a whole line of shifts. The contract 12 months out sees only the part of each shift expected to last
      (supply outages usually fade, demand shifts usually persist), so its move draws a second, steeper line; where the two cross is the implied shift. The split depends on
      the persistence assumptions, and the market's move also carries risk premium, the dollar, rates and positioning, which the model reads as physical shifts.</li>
      <li><b>Freight and trade ("Shock in: US only").</b> The shift sits in the US and the rest of the world is a second market joined by trade. The US price can sit anywhere
      between export parity (world price less the cost to ship out) and import parity (world price plus freight and any duty to ship in). Inside that band trade does not
      respond and the US price moves on its own; at an edge trade responds at an unchanged spread until capacity runs out. A US shortage is met in order by cutting
      exports, then a price rise across the band to import parity, then more imports up to spare import capacity; a surplus runs the same steps the other way. Only the
      traded volume reaches the world price, scaled by US consumption as a share of world consumption (for WTI, US crude runs over world oil demand). So a US outage moves the world price when trade can carry it,
      and the US price alone when freight, duty or capacity stops it.
      <ul><li>WTI: net trade is US gross crude exports over refinery runs (marginal barrels leave from the Gulf, and imports are mostly pipeline barrels that do not flex).
      Headroom comes from Brent minus WTI for the same delivery month against the assumed cost to export: a spread wider than that cost means WTI sits below export parity, which reads as exports already running at capacity.</li>
      <li>Henry Hub: net trade is LNG exports. Export parity is (TTF converted at an assumed $/€ rate, less shipping and regasification) divided by 1.15 for feedgas;
      liquefaction fees are sunk, so they do not count. When TTF is far above that, US gas moves on its own until Henry Hub closes the gap.</li>
      <li>Aluminum: the import cost is the Midwest premium over COMEX aluminum, which carries freight and the 50% Section 232 duty. Copper, gasoline and diesel use assumed freight.</li>
      <li>The rest of the world uses the same elasticities; its stocks are OECD crude for WTI and normal for the others.</li></ul></li>
      <li><b>Not modelled.</b> Production cost floors on the long-dated price, spare production capacity, policy stock releases, grade differences, and freight rates that move with the shock itself.</li></ul>
      <p>Rough checks on the crude defaults: a 1.5% supply loss over 8 months gives about +16% (Libya 2011, about +20%); a 20% demand drop over 2 months gives about -67% (2020, Brent about -70%).</p>`],
    ["options", "Options", `
      <p>All pricing goes through Black-Scholes-Merton. Time is in years, rates and dividend yield are continuously compounded, volatility is annualised.
      Implied volatility is solved from the mid price, falling back to the last trade when there is no two-sided quote. Vega is per 1.00 of vol (divide by 100 for a vol point), theta per year.</p>
      <ul><li><b>Expected move</b> = spot x IV x sqrt(T).</li>
      <li>The strategy builder values each leg with BSM at the chosen vol and date and sums them; the scenario grid shifts spot and vol together.</li>
      <li>Chains are delayed and American exercise is ignored. Treat fair values as a guide, not a quote.</li></ul>`],
    ["signals", "Equity signals", `
      <p>A point-in-time, basket-neutral composite over about 190 hand-curated energy names in 23 sub-industry baskets (<code>energy_taxonomy.yaml</code>).</p>
      <ul><li><b>Momentum 12-1</b>: total-return index TR[t-21] / TR[t-252] - 1, built from unadjusted closes plus cash dividends.</li>
      <li><b>Value</b>: EV/EBITDA from the latest 10-K, lower is better; negative EBITDA names are excluded rather than sign-flipped.</li>
      <li><b>Earnings drift (SUE)</b>: surprise against a seasonal random walk, live for about 63 trading days after filing.</li></ul>
      <p>Each component is winsorised at the 1st/99th percentile and z-scored within its basket; baskets thinner than 8 names fall back to a super-basket, then to
      the whole universe. Families are averaged, and the composite is the weight-renormalised mean of the families each name has.</p>
      <p>Fundamentals enter on their SEC filed date and restatements never rewrite history. A leakage test plants a future-dated filing and checks that no output changes.
      Every trial run is recorded in a ledger so the number of things tried is known when judging a result.</p>`],
    ["askatlas", "AskAtlas", `
      <p>AskAtlas answers questions with Claude (Opus 5.5), which reads the same published data files as the widgets through three read-only tools: list the datasets,
      describe one, and read a path inside it with filters. It cannot see anything that is not published, and it is told to cite the dataset, path and as-of date
      and to say when the data does not cover a question.</p>
      <ul><li>Access is limited to an allowlist of emails, each with a personal access code; the server stores only a hash of each code.</li>
      <li>Answers can still be wrong. Check the figures against the widget named in the Sources line.</li>
      <li>Questions and the data read are sent to Anthropic's API to produce the answer.</li></ul>`],
    ["limits", "Limitations", `
      <ul><li><b>Survivorship.</b> The equity universe is a fixed list applied to all history, so delisted names are missing and back-tested returns are biased up.</li>
      <li><b>Revisions.</b> EIA weekly data and STEO history are revised; the terminal shows the latest vintage, not what was known at the time.</li>
      <li><b>Coverage.</b> No LME stocks, no weekly LNG feedgas, Chinese trade data a year behind.</li>
      <li><b>Prices</b> are delayed daily closes from Yahoo and may have gaps or stale prints.</li>
      <li><b>Short history.</b> SHFE and the curve archive start in late 2025, so their norms are incomplete.</li>
      <li>Annual production data is one or two years old by construction.</li></ul>`],
    ["cadence", "Update cadence", `
      <table class="g"><thead><tr><th class="l">File</th><th class="l">Built by</th><th class="l">Refresh</th></tr></thead><tbody>
      <tr><td class="l">oil_balance.json (oil, products, gas)</td><td class="l">scripts/oil_balance.py</td><td class="l">nightly; new data Wed / Thu / STEO release</td></tr>
      <tr><td class="l">metals_stocks.json</td><td class="l">scripts/shfe_stocks.py</td><td class="l">nightly; new data Fri</td></tr>
      <tr><td class="l">us_metals.json</td><td class="l">scripts/us_metals.py</td><td class="l">nightly</td></tr>
      <tr><td class="l">curves.json</td><td class="l">scripts/curve_archive.py</td><td class="l">nightly, archived</td></tr>
      <tr><td class="l">market_data.json, options_data.json</td><td class="l">scripts/market_snapshot.py</td><td class="l">nightly</td></tr>
      <tr><td class="l">commodity_factors.json</td><td class="l">scripts/commodity_factors.py</td><td class="l">nightly; betas change once a week</td></tr>
      <tr><td class="l">commodities.json</td><td class="l">scripts/build_commodities.py</td><td class="l">when a source publishes</td></tr>
      <tr><td class="l">signals_latest.json</td><td class="l">scripts/signals.py</td><td class="l">daily</td></tr></tbody></table>
      <p>Model code and this methodology are versioned together in git. The retired classic pages, including the earlier methodology, are kept in <code>retired/</code>.</p>`],
  ];
  T.app("methodology", { title: "Methodology", group: "Reference", w: 8, h: 16, open(win, arg) {
    win.add(`<div class="split" style="flex:1;min-height:0"><div class="col" style="flex:none;width:170px;background:var(--bar);overflow:auto"><div class="md-nav"></div></div>
      <div class="fill md-body" style="padding:10px 14px 24px;background:var(--paper);line-height:1.5;font-size:12px;max-width:none"></div></div>`);
    const nav = win.el.querySelector(".md-nav"), body = win.el.querySelector(".md-body");
    nav.innerHTML = S.map(([k, t], i) => `<span class="it md-it" data-k="${k}"><span class="mut">${i + 1}.</span> ${t}</span>`).join("");
    body.innerHTML = S.map(([k, t, h], i) => `<section id="md-${k}"><h3>${i + 1}. ${t}</h3>${h}</section>`).join("");
    const go = (k) => { const sec = body.querySelector(`#md-${k}`); if (!sec) return; body.scrollTop = sec.offsetTop - body.offsetTop - 4; mark(k); win.setArg(k); };
    const mark = (k) => nav.querySelectorAll(".md-it").forEach((x) => x.classList.toggle("on", x.dataset.k === k));
    nav.onclick = (e) => { const it = e.target.closest("[data-k]"); if (it) go(it.dataset.k); };
    body.onclick = (e) => { const a = e.target.closest("[data-go]"); if (a) { e.preventDefault(); go(a.dataset.go); } };
    body.onscroll = () => { let cur = S[0][0]; for (const [k] of S) { const sec = body.querySelector(`#md-${k}`); if (sec.offsetTop - body.offsetTop - 30 <= body.scrollTop) cur = k; } mark(cur); };
    win.onArg = go; setTimeout(() => (arg ? go(arg) : mark(S[0][0])), 0);
  } });
})();
