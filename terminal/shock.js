/* Supply and demand shock map: what price move a given shift in demand and supply
   implies, and the reverse, which shift a given price move implies.
   Pure functions, no DOM: loaded by the terminal (window.SHOCK) and by tests/test_shock.mjs.

   Units
     d, s   change in demand and in supply, % of consumption (+1 = one percent more)
     price  log change (0.10 is about +10.5%); pct() converts
     stocks days of consumption; dev is stocks minus the 5 year normal

   Model (one market, illustrative; every parameter is an assumption the user can change)
     1. Only the net gap x = d - s moves the front month. The price must rise until
        consumers and producers close part of the gap; stocks close the rest.
     2. Flow response: a price change D closes 100 * e(H) * D percent of the gap, where
        the elasticity e grows from e1 (1 month) to e12 (12 months) as people adjust.
     3. Stocks: whatever the flow response leaves open drains (or fills) stocks for H months.
        Price relative to stocks follows a storage curve (Working, 1949):
          phi(dev) = -a * [ ln((B + dev) / B) - ln((K - dev) / K) ]
        B = days of stocks above minimum operating level at normal, K = days of spare
        tank space at normal. Prices spike as stocks near the floor and collapse as
        tanks fill; near normal stocks they cushion the shock.
        The front move D solves D = phi(dev_end) - phi(dev0).
     4. The contract 12 months out sees only the part of each shock expected to last,
        xp = pd * d - ps * s, run through the same model for 12 months. Supply outages
        usually fade (ps small) and demand shifts usually persist (pd larger), so the
        front and 12 month moves together separate the two. */
"use strict";
(function (root, factory) { const api = factory(); if (typeof module === "object" && module.exports) module.exports = api; else root.SHOCK = api; })(typeof self !== "undefined" ? self : this, function () {
  const DPM = 30.4;           // days per month
  const LIM = 6;              // |log price| search bound (x400 either way)

  /* elasticity after H months: e1 at one month, e12 at twelve, linear between */
  function eps(H, P) { const t = Math.min(Math.max((H - 1) / 11, 0), 1); return P.e1 + (P.e12 - P.e1) * t; }

  /* storage curve, log price premium for stocks dev days away from normal */
  function phi(dev, P) {
    const lo = Math.max(P.B + dev, 1e-3 * P.B), hi = Math.max(P.K - dev, 1e-3 * P.K);
    return -P.a * (Math.log(lo / P.B) - Math.log(hi / P.K));
  }

  function bisect(f, lo, hi, n = 90) {   // f decreasing on [lo, hi]
    for (let i = 0; i < n; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }

  /* front month for a net gap x held H months: log price change and where stocks end */
  function frontX(x, P, H = P.H) {
    const e = eps(H, P), k = DPM * H / 100, p0 = phi(P.dev, P);
    const end = (D) => P.dev - (x - 100 * e * D) * k;
    const D = bisect((D) => phi(end(D), P) - p0 - D, -LIM, LIM);
    return { D, devEnd: end(D), e, gapLeft: x - 100 * e * D };
  }
  const front = (d, s, P, H) => frontX(d - s, P, H).D;
  const deferred = (d, s, P) => frontX(P.pd * d - P.ps * s, P, 12).D;

  /* everything at one point of the map */
  function at(d, s, P, H = P.H) {
    const f = frontX(d - s, P, H), D12 = deferred(d, s, P);
    return { d, s, x: d - s, front: f.D, deferred: D12, spread: f.D - D12, devEnd: f.devEnd, e: f.e, gapLeft: f.gapLeft };
  }

  /* reverse: the net gap that gives a front move, and with a 12 month move the split
     into demand and supply. Returns d and s null when the 12 month move is missing or
     the persistences are equal (then the split is not identified). */
  const HI = 400;   // largest gap searched, % of consumption
  function gapFor(D, P, H) {   // net gap whose front move over H months is D (front is increasing in the gap)
    const f = (x) => frontX(x, P, H).D;
    return D >= f(HI) ? HI : D <= f(-HI) ? -HI : -bisect((z) => f(-z) - D, -HI, HI);
  }
  function invert(dFront, d12, P, H = P.H) {
    const x = gapFor(dFront, P, H), out = { x, xp: null, d: null, s: null, clipped: Math.abs(x) >= HI };
    if (d12 == null || !isFinite(d12) || Math.abs(P.pd - P.ps) < 1e-9) return out;
    const xp = gapFor(d12, P, 12);   // = pd * d - ps * s
    out.xp = xp; out.d = (xp - P.ps * x) / (P.pd - P.ps); out.s = out.d - x;
    out.clipped ||= Math.abs(xp) >= HI;
    return out;
  }

  /* Freight: two regions, the local market (L) and the rest of the world (W), joined by trade.
     The local price can sit anywhere between export parity, the world price less the cost of
     shipping out, and import parity, the world price plus freight and duty to ship in. Inside
     that band trade does not respond; at an edge it does, up to capacity.
     R (amounts in % of local consumption, costs as fractions of the world price):
       share  local consumption / rest-of-world consumption
       E0     net exports now (negative: net imports)
       h      for an exporter whose exports are capped: how far the local price can rise
              before it reaches export parity and exports start to fall (0 = at parity)
       fOut   cost to send a unit out;  fIn  cost to bring a unit in (freight plus duty)
       Xs     spare export capacity;     U    spare import capacity
     A local gap is met step by step: trade at an unchanged spread (flow steps), then a local
     premium or discount with no extra trade (price steps) until the next edge. */
  function steps(R, side) {
    const band = Math.log(1 + R.fIn) - Math.log(1 - Math.min(R.fOut, 0.99)), out = [];
    if (side > 0) {    // local shortage
      if (R.E0 > 0) {
        if (R.h > 0) out.push({ price: Math.log(1 + R.h), at: "below export parity: price rises, trade unchanged" });
        out.push({ flow: R.E0, at: "at export parity: exports cut" }, { price: band, at: "exports stopped: price rises toward import parity" });
      }
      out.push({ flow: Math.max(R.U, 0), at: "at import parity: imports rise" }, { price: Infinity, at: "import capacity full: local price on its own" });
    } else {           // local surplus
      if (R.E0 < 0) out.push({ flow: -R.E0, at: "at import parity: imports cut" }, { price: band, at: "imports stopped: price falls toward export parity" });
      if (!(R.E0 > 0 && R.h > 0)) out.push({ flow: Math.max(R.Xs, 0), at: "at export parity: exports rise" });
      out.push({ price: Infinity, at: "export capacity full: local price on its own" });
    }
    return out;
  }
  /* local net gap x (% of local consumption) to local and world front moves.
     PL, PW: model parameters for each region (mainly their stocks). fast: optional
     {front, gap} lookups for PL, and {world} for PW, used when drawing a whole map. */
  function regional(x, PL, PW, R, H = PL.H, fast = {}) {
    const side = x >= 0 ? 1 : -1, fr = fast.front || ((g) => frontX(g, PL, H).D), gp = fast.gap || ((D) => gapFor(D, PL, H));
    const G = (p) => side * gp(side * p), inv = (g) => side * fr(side * g);
    let rem = Math.abs(x), prem = 0, traded = 0, at = "no shift";
    for (const st of steps(R, side)) {
      if (rem <= 1e-12) break;
      at = st.at;
      if (st.flow != null) { const t = Math.min(rem, st.flow); traded += t; rem -= t; continue; }
      const g0 = G(prem), room = isFinite(st.price) ? G(prem + st.price) - g0 : Infinity;
      if (rem <= room) { prem = inv(g0 + rem); rem = 0; } else { prem += st.price; rem -= room; }
    }
    const xW = side * traded * R.share, world = fast.world ? fast.world(xW) : frontX(xW, PW, H).D;
    return { local: world + side * prem, world, spread: side * prem, traded: side * traded, xW, at };
  }

  const pct = (D) => Math.exp(D) - 1;
  const logOf = (p) => Math.log(1 + p);
  return { eps, phi, frontX, front, deferred, at, invert, gapFor, steps, regional, pct, logOf, DPM };
});
