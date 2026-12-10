/* Shock Map: the price move implied by a shift in demand (x axis) and supply (y axis),
   and the reverse, which shift a market's latest move implies. "US only" places the shift in
   the US and lets freight, duty and trade capacity decide how much reaches the world price.
   Model: terminal/shock.js. */
"use strict";
(() => {
  const { F, esc } = T, S = window.SHOCK;
  /* Starting assumptions. Judgment calls, not estimates: see Methodology, Shock map.
     e1, e12  combined demand plus supply elasticity after 1 and after 12 months
     B, K     days of stocks above minimum operating level, and of spare tank space, at normal stocks
     a        storage curve slope
     ps, pd   share of a supply / demand change still in place 12 months out
     carry    cost to store for one month, % of price (storage plus financing) */
  const OIL = { stock: "oil", unit: "mb/d", e1: 0.03, e12: 0.08, B: 8, K: 12, a: 0.45, ps: 0.25, pd: 0.8, carry: 0.9 };
  const MK = {
    brent: { ...OIL, name: "Crude oil (Brent)", root: "BZ" },
    wti: { ...OIL, name: "Crude oil (WTI)", root: "CL" },
    ng: { name: "US natural gas (Henry Hub)", root: "NG", stock: "gas", unit: "Bcf/d", e1: 0.05, e12: 0.15, B: 7, K: 8, a: 0.8, ps: 0.2, pd: 0.5, carry: 2 },
    rb: { name: "US gasoline (RBOB)", root: "RB", stock: "gasoline", unit: "kb/d", e1: 0.04, e12: 0.15, B: 4, K: 5, a: 0.5, ps: 0.15, pd: 0.6, carry: 1 },
    ho: { name: "US diesel (ULSD)", root: "HO", stock: "distillate", unit: "kb/d", e1: 0.04, e12: 0.15, B: 5, K: 6, a: 0.5, ps: 0.2, pd: 0.6, carry: 1 },
    hg: { name: "Copper (COMEX)", root: "HG", stock: "copper", unit: "kt/yr", e1: 0.05, e12: 0.2, B: 5, K: 20, a: 0.35, ps: 0.4, pd: 0.8, carry: 0.6 },
    ali: { name: "Aluminum (COMEX)", root: "ALI", stock: "aluminum", unit: "kt/yr", e1: 0.06, e12: 0.25, B: 10, K: 30, a: 0.25, ps: 0.4, pd: 0.8, carry: 0.7 },
  };
  const AS = [["e1", "Elasticity 1m", 0.01], ["e12", "12m", 0.01], ["dev", "Stocks vs normal, days", 0.5], ["B", "Buffer above minimum, days", 0.5], ["K", "Spare tank space, days", 0.5],
    ["a", "Storage slope", 0.05], ["ps", "Supply change left at 12m, %", 5, 100], ["pd", "Demand change left at 12m, %", 5, 100], ["carry", "Carry, % per month", 0.1]];
  /* Freight and trade for the US-only view. Costs are fractions of the world price, capacities
     % of US consumption. Net trade, stocks, headroom and the aluminum import cost are recomputed
     from data on load; everything else here is an assumption. */
  const LOC = {
    wti: { fOut: 0.055, fIn: 0.03, Xs: 5, U: 20 },
    ng: { fIn: 0.1, Xs: 0, U: 2, lngVar: 1.5, usdPerEur: 1.1 },
    rb: { fOut: 0.03, fIn: 0.03, Xs: 3, U: 10, share: 0.33 },
    ho: { fOut: 0.03, fIn: 0.03, Xs: 5, U: 10, share: 0.13 },
    hg: { fOut: 0.02, fIn: 0.02, Xs: 5, U: 20, share: 0.065 },
    ali: { fOut: 0.03, fIn: 0.5, Xs: 3, U: 20, share: 0.06 },
  };
  const FA = [["E0", "US net exports, % of US use", 1], ["h", "Headroom to export parity, %", 1, 100], ["fOut", "Cost to export, %", 0.5, 100], ["fIn", "Cost to import incl. duty, %", 0.5, 100],
    ["Xs", "Spare export capacity, %", 1], ["U", "Spare import capacity, %", 1], ["share", "US use / world use, %", 1, 100], ["devL", "US stocks vs normal, days", 0.5]];
  const UP = [0.025, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6], DN = [-0.025, -0.05, -0.1, -0.2, -0.35, -0.5, -0.7];
  const band = (p) => (p >= 0 ? UP.filter((e) => p >= e).length : -DN.filter((e) => p <= e).length);
  const rgb = (c) => { c = (c || "").trim(); let m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) { let h = m[1]; if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
    m = c.match(/rgba?\(([^)]+)\)/); return m ? m[1].split(",").slice(0, 3).map((v) => +v) : [128, 128, 128]; };
  const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
  const pc = (D, n = 1) => (D == null || !isFinite(D) ? "-" : F.sgn(S.pct(D) * 100, n) + "%");
  const pp = (v, n = 1) => (v == null || !isFinite(v) ? "-" : F.sgn(v, n) + "%");
  const lut = (lo, hi, n, fn) => { const ys = []; for (let i = 0; i <= n; i++) ys.push(fn(lo + (hi - lo) * i / n));
    return (x) => { const t = (x - lo) / (hi - lo) * n, i = Math.max(0, Math.min(n - 1, Math.floor(t))), u = t - i; return ys[i] + (ys[i + 1] - ys[i]) * u; }; };

  /* market size and stocks vs normal, from the published balances where they exist */
  function base(m, bal, com) {
    try {
      if (m.stock === "oil") { const G = bal.global, P = G.periods.map(String), i = P.indexOf(String(G.last_hist.oecd_stocks)), di = P.indexOf(String(G.last_hist.demand));
        const oecd = (j) => ["us", "oecd_europe", "japan", "other_oecd"].reduce((a, r) => a + (G.demand[r][j] || 0), 0), cov = (j) => G.oecd_stocks[j] / oecd(j);
        const past = [1, 2, 3, 4, 5].map((y) => i - 12 * y).filter((j) => j >= 0 && G.oecd_stocks[j] != null), normal = past.reduce((a, j) => a + cov(j), 0) / past.length;
        return { size: G.demand_total[di], dev: cov(i) - normal, src: `OECD commercial stocks ${P[i].slice(0, 4)}-${P[i].slice(4)} vs 5y, EIA STEO; world demand ${P[di].slice(0, 4)}-${P[di].slice(4)}` }; }
      if (m.stock === "gas") { const s = bal.gas.storage.summary.l48, M = bal.gas.monthly, j = M.periods.map(String).indexOf(s.date.slice(0, 4) + s.date.slice(5, 7)), c = M.consumption[j];
        return { size: c, dev: s.vs_5y / c, src: `Lower 48 working gas ${s.date} vs 5y, EIA; US consumption that month` }; }
      if (m.stock === "gasoline" || m.stock === "distillate") { const s = bal.products.summary[m.stock];
        return { size: s.demand_4w * 1000, dev: s.cover_vs_5y, src: `US ${m.stock} days of cover ${s.date} vs 5y, EIA weekly; 4 week demand` }; }
      const c = com.commodities.find((z) => z.id === m.stock);
      return { size: +c.world_production, dev: 0, src: `No global stock series: set stocks vs normal by hand. Size: world ${c.id === "copper" ? "mine" : "smelter"} output ${c.year}, USGS` };
    } catch (e) { return { size: null, dev: 0, src: "Balance data missing: stocks set to normal" }; }
  }

  /* the US side of each market: size, net trade, stocks, and where the price sits in the freight band */
  function region(k, D, b0) {
    const L = LOC[k]; if (!L) return null;
    const dev = b0.dev, r = { fOut: L.fOut, fIn: L.fIn, h: 0, Xs: L.Xs, U: L.U, share: L.share, E0: 0, devL: 0, devW: 0, size: null, unit: null, spread: "", src: "" };
    const { bal, curves, com, mkt } = D, last = (sym) => mkt && mkt.series.find((z) => z.symbol === sym);
    try {
      if (k === "wti") { const u = bal.us_weekly, n = u.dates.length - 1, runs = u.refinery_inputs[n];
        Object.assign(r, { size: runs, unit: "mb/d", E0: 100 * u.exports[n] / runs, devL: (u.stocks_comm[n] - u.stocks_comm_norm[n]) / runs, devW: dev, share: b0.size ? runs / b0.size : 0.16 });
        const bz = curves.roots.BZ, b = bz.curve[bz.front], c = curves.roots.CL.curve.find((z) => z.delivery === b.delivery);
        if (c) { r.h = Math.max(0, b.close * (1 - r.fOut) / c.close - 1); r.spread = `Brent minus WTI ${b.delivery}: $${F.n(b.close - c.close, 2)}, ${F.n((b.close / c.close - 1) * 100, 1)}% of WTI`; }
        r.src = `US crude exports ${F.n(u.exports[n], 2)} of ${F.n(runs, 2)} mb/d runs, commercial stocks vs 5y, week to ${u.dates[n]}`; }
      else if (k === "ng") { const s = bal.gas.storage.summary.l48, M = bal.gas.monthly, j = M.periods.map(String).indexOf(s.date.slice(0, 4) + s.date.slice(5, 7)), c = M.consumption[j];
        const us = com.commodities.find((z) => z.id === "natural_gas").consumers.find((z) => z.iso3 === "USA").share;
        Object.assign(r, { size: c, unit: "Bcf/d", E0: 100 * M.exports_lng[j] / c, devL: s.vs_5y / c, share: us });
        const t = last("TTF=F"), hh = curves.roots.NG.curve[curves.roots.NG.front].close;
        if (t) { const usd = +t.last * L.usdPerEur / 3.412, par = (usd - L.lngVar) / 1.15; r.fOut = 1 - par / usd; r.h = Math.max(0, par / hh - 1);
          r.spread = `TTF €${F.n(+t.last, 1)}/MWh = $${F.n(usd, 2)}/MMBtu at an assumed ${L.usdPerEur} $/€, Henry Hub $${F.n(hh, 2)}`; }
        r.src = `US LNG exports ${F.n(M.exports_lng[j], 1)} of ${F.n(c, 1)} Bcf/d use; export parity = (TTF - $${L.lngVar} shipping and regas) / 1.15 feedgas`; }
      else if (k === "rb" || k === "ho") { const s = bal.products.summary[k === "rb" ? "gasoline" : "distillate"];
        Object.assign(r, { size: s.demand_4w * 1000, unit: "kb/d", E0: 100 * s.net_exports / s.demand_4w, devL: s.cover_vs_5y });
        r.src = `US net exports ${F.n(s.net_exports, 2)} mb/d and days of cover, week to ${s.date}; freight and US share are assumptions`; }
      else { const c = com.commodities.find((z) => z.id === (k === "hg" ? "copper" : "aluminum")); r.E0 = -100 * +c.us_net_import_reliance;
        if (k === "ali") { const a = last("AUP=F"), p = last("ALI=F"); if (a && p) { r.fIn = +a.last * 2204.62 / +p.last; r.spread = `Midwest premium $${F.n(+a.last, 3)}/lb, ${F.n(r.fIn * 100, 0)}% over COMEX aluminum`; } }
        r.src = `US net import reliance ${F.n(+c.us_net_import_reliance * 100, 0)}%, USGS ${c.year}; ${k === "ali" ? "import cost = Midwest premium (freight plus the 50% Section 232 duty)" : "freight and US share are assumptions"}`; }
    } catch (e) { r.src = "US trade data missing: assumptions only"; }
    return r;
  }
  /* lookup for a front move as a function of the net gap over (-400%, 400%), dense near zero, with its inverse */
  function glut(fn) {
    const n = 1200, A = 6, X0 = 400, xs = [], ys = [], xOf = (u) => X0 * Math.sinh(A * u) / Math.sinh(A), uOf = (x) => Math.asinh(Math.max(-X0, Math.min(X0, x)) * Math.sinh(A) / X0) / A;
    for (let i = 0; i <= n; i++) { const x = xOf(-1 + 2 * i / n); xs.push(x); ys.push(fn(x)); }
    const f = (x) => { const t = (uOf(x) + 1) / 2 * n, i = Math.max(0, Math.min(n - 1, Math.floor(t))), w = t - i; return ys[i] + (ys[i + 1] - ys[i]) * w; };
    const inv = (D) => { if (D <= ys[0]) return xs[0]; if (D >= ys[n]) return xs[n]; let lo = 0, hi = n;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ys[mid] <= D) lo = mid; else hi = mid; }
      return xs[lo] + (xs[hi] - xs[lo]) * ((D - ys[lo]) / (ys[hi] - ys[lo] || 1)); };
    return { f, inv };
  }

  T.app("shockmap", { title: "Shock Map", group: "Models", w: 8, h: 20, open(win, arg) {
    win.add(`<div class="toolbar"><label>Market <select class="sm-m">${Object.entries(MK).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("")}</select></label>
      <label>Shock in <select class="sm-loc"><option value="">Whole market</option><option value="us">US only</option></select></label>
      <label>Range <select class="sm-r"><option value="2">±2%</option><option value="5" selected>±5%</option><option value="10">±10%</option><option value="25">±25%</option></select></label>
      <label>Shade <select class="sm-v"></select></label>
      <label>Shock lasts <select class="sm-h"><option value="0.5">2 weeks</option><option value="1">1 month</option><option value="3" selected>3 months</option><option value="6">6 months</option><option value="12">12 months</option></select></label></div>`);
    win.add(`<div class="toolbar"><label>Explain the move over <select class="sm-w"><option value="w1">1 week</option><option value="m1" selected>1 month</option><option value="y1">1 year</option><option value="c">Custom</option><option value="">Nothing</option></select></label>
      <label>front <input type="number" class="sm-df" step="0.5" style="width:58px">%</label><label>12m out <input type="number" class="sm-d12" step="0.5" style="width:58px">%</label>
      <button class="sm-a">Assumptions</button></div>`);
    const inputs = (list, attr) => list.map(([k, t, st]) => `<label>${esc(t)} <input type="number" ${attr}="${k}" step="${st}" style="width:54px"></label>`).join("");
    const asm = win.add(`<div class="toolbar" style="display:none">${inputs(AS, "data-k")}<button class="sm-reset">Reset</button></div>`);
    const fra = win.add(`<div class="toolbar" style="display:none"><b style="color:var(--dim)">Freight, US only:</b>${inputs(FA, "data-f")}</div>`);
    const lcd = win.add(`<div class="lcd"></div>`), pane = win.add(`<div style="flex:1;min-height:0;background:var(--paper);position:relative;cursor:crosshair"></div>`);
    const st = win.add(`<div class="status"><div></div></div>`).querySelector("div");
    const q = (s) => win.el.querySelector(s);
    const SHADES = { "": [["f", "Front month"], ["d", "12 months out"], ["sp", "Front minus 12m"]], us: [["l", "US price"], ["w", "World price"], ["ls", "US minus world"]] };
    let D = {}, key, m, B0, P, R, H = 3, Rg = 5, shade = "f", wk = "m1", pick = null, geo = null, fl, dl;
    let loc = "", RG0 = null, RG = null, PL, PW, fast, rl;

    function observed() {
      if (wk === "c") { const a = parseFloat(q(".sm-df").value), b = parseFloat(q(".sm-d12").value); return { df: isFinite(a) ? S.logOf(a / 100) : null, d12: isFinite(b) ? S.logOf(b / 100) : null }; }
      if (!wk || !R || loc) return { df: null, d12: null };
      const f = R.curve[R.front], c = R.year && R.curve.find((r) => r.delivery === R.year.to);
      return { df: f && f[wk] ? Math.log(f.close / f[wk]) : null, d12: c && c[wk] ? Math.log(c.close / c[wk]) : null, f, c };
    }
    const sizeOf = () => (loc ? RG.size : B0.size), unitOf = () => (loc ? RG.unit : m.unit);
    const phys = (v) => { const z = sizeOf(); return z == null || v == null || !isFinite(v) ? "" : ` · ${F.sgn(v / 100 * z, z >= 1000 ? 0 : 2)} ${unitOf()}`; };
    const at = (d, s) => S.at(d, s, P, H);
    const regAt = (x) => S.regional(x, PL, PW, RG, H, fast);
    const hLab = () => (H < 1 ? "2 wk" : H + " mo");
    function carryNote(a) {   // does the implied curve go deeper into contango than storing costs?
      if (!R || !R.year) return "";
      const f = R.curve[R.front], f2 = f.close * Math.exp(a.front), c2 = (f.close - R.year.spread) * Math.exp(a.deferred), cont = (c2 - f2) / f2, full = 12 * P.carry / 100;
      return cont > full ? `\nContango ${F.n(cont * 100, 1)}% beats full carry ${F.n(full * 100, 1)}%: storing pays, so stocks fill toward tank tops` : "";
    }
    const tradeText = (r) => (Math.abs(r.traded) < 1e-6 ? "no change in trade" : `${r.traded > 0 ? "net imports up" : "net exports up"} ${F.n(Math.abs(r.traded), 1)}% of US use${phys(Math.abs(r.traded))}`);
    function readout() {
      const it = [];
      if (loc) {
        const r1 = regAt(1);   // a 1% US supply cut
        it.push(["US net trade now", RG.E0 >= 0 ? `exports ${F.n(RG.E0, 0)}%${phys(RG.E0)}` : `imports ${F.n(-RG.E0, 0)}%${phys(-RG.E0)}`],
          ["cost out / in", `${F.n(RG.fOut * 100, 1)}% / ${F.n(RG.fIn * 100, 1)}%`], ["headroom to export parity", RG.E0 > 0 ? `${F.n(RG.h * 100, 1)}%` : "n/a, importer"],
          ["US stocks vs normal", `${F.sgn(RG.devL, 1)} days`], [`1% US supply cut, ${hLab()}`, `US ${pc(r1.local)} · world ${pc(r1.world)}`]);
        if (pick) { const r = regAt(pick.d - pick.s); it.push(["picked shift", `D ${pp(pick.d)} S ${pp(pick.s)}`], ["picked US / world", `${pc(r.local)} / ${pc(r.world)}`], ["picked trade", r.at]); }
      } else {
        const o = observed(), lab = { w1: "1 week", m1: "1 month", y1: "1 year", c: "custom" }[wk];
        if (wk) { it.push([`front, ${lab}`, pc(o.df)], [`12m out, ${lab}`, R && !R.year && wk !== "c" ? "not listed" : pc(o.d12)]);
          if (o.df != null) { const r = S.invert(o.df, o.d12, P, H); it.push(["implied net gap", pp(r.x) + phys(r.x)]);
            if (r.d != null) it.push(["implied demand", pp(r.d) + phys(r.d)], ["implied supply", pp(r.s) + phys(r.s)]); else it.push(["demand vs supply", "needs a 12m move"]);
            if (r.clipped) it.push(["note", "move beyond model range"]); } }
        it.push(["stocks vs normal", `${F.sgn(P.dev, 1)} days`], [`1% supply cut, ${hLab()}`, `${pc(S.front(0, -1, P, H))} front`]);
        if (pick) { const a = at(pick.d, pick.s); it.push(["picked shift", `D ${pp(pick.d)} S ${pp(pick.s)}`], ["picked front / 12m", `${pc(a.front)} / ${pc(a.deferred)}`]); }
      }
      lcd.innerHTML = `<div class="kvs">${it.map(([k, v]) => `<div title="${esc(v)}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>`;
      const z = sizeOf(), per = z ? ` (1% = ${F.n(z / 100, z >= 1000 ? 0 : 2)} ${unitOf()})` : "";
      st.textContent = loc ? `${RG.spread ? RG.spread + ". " : ""}${RG.src}. Shifts in % of US consumption${per}.`
        : `${B0.src}. Shifts in % of consumption${per}. Illustrative model: change it under Assumptions.`;
      st.title = st.textContent;
    }

    function paint(g, w, h) {
      const bg = rgb(T.css("--plot-bg") || "#fff"), ink = rgb(T.css("--ink") || "#1c232c"), tx = T.css("--plot-tx") || "#4a5563", red = rgb(T.css("--c4")), blue = rgb(T.css("--c1"));
      if (!P || !fl || (loc && !rl)) return;
      const p = { l: 46, r: 12, t: 10, b: 50 }, pw = w - p.l - p.r, ph = h - p.t - p.b; if (pw < 60 || ph < 60) return;
      const X = (d) => p.l + (d + Rg) / (2 * Rg) * pw, Y = (s) => p.t + (Rg - s) / (2 * Rg) * ph;
      geo = { p, pw, ph };
      g.fillStyle = mix(bg, bg, 0); g.fillRect(0, 0, w, h);
      const col = (b) => (b === 0 ? mix(bg, bg, 0) : mix(bg, b > 0 ? red : blue, 0.1 + 0.115 * Math.abs(b)));
      const cols = {}; for (let b = -7; b <= 7; b++) cols[b] = col(b);
      const vx = loc ? (shade === "l" ? (x) => rl(x, "local") : shade === "w" ? (x) => rl(x, "world") : (x) => rl(x, "spread")) : null;
      const val = loc ? (d, s) => vx(d - s) : shade === "f" ? (d, s) => fl(d - s) : shade === "d" ? (d, s) => dl(P.pd * d - P.ps * s) : (d, s) => fl(d - s) - dl(P.pd * d - P.ps * s);
      const cs = 3;
      for (let px = 0; px < pw; px += cs) for (let py = 0; py < ph; py += cs) {
        const d = -Rg + (px + cs / 2) / pw * 2 * Rg, s = Rg - (py + cs / 2) / ph * 2 * Rg;
        g.fillStyle = cols[band(S.pct(val(d, s)))]; g.fillRect(p.l + px, p.t + py, Math.min(cs, pw - px), Math.min(cs, ph - py)); }
      g.save(); g.beginPath(); g.rect(p.l, p.t, pw, ph); g.clip();
      g.font = "10px Tahoma, 'Segoe UI', Arial, sans-serif";
      /* band edges as labelled contour lines; front lines run at 45 degrees, 12m lines steeper */
      const line = (fn, lab, style) => { const a = fn(-Rg * 3), b = fn(Rg * 3); g.strokeStyle = style.c; g.lineWidth = style.w; g.setLineDash(style.dash || []);
        g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); g.setLineDash([]);
        if (lab) { const lo = style.lo ? -1 : 1; let best = null;   // label where the line leaves the plot: top/right for band edges, bottom/left for the observed move
          for (let i = 0; i <= 400; i++) { const [d, s] = fn(-Rg * 3 + i * Rg * 6 / 400); if (d >= -Rg && d <= Rg && s >= -Rg && s <= Rg && (!best || lo * (d + s) > lo * (best[0] + best[1]))) best = [d, s]; }
          if (best) { g.fillStyle = style.t; g.textAlign = style.lo ? "left" : "right";
            g.fillText(lab, style.lo ? Math.max(X(best[0]) + 4, p.l + 3) : Math.min(X(best[0]) - 3, p.l + pw - 3), style.lo ? Math.min(Y(best[1]) - 4, p.t + ph - 4) : Math.max(Y(best[1]) + 11, p.t + 11)); } } };
      const fLine = (x) => (t) => [t, t - x], dLine = (xp) => (P.ps > 1e-6 ? (t) => [t, (P.pd * t - xp) / P.ps] : (t) => [xp / P.pd, t]);
      const thin = { c: mix(bg, ink, 0.28), w: 0.8, t: mix(bg, ink, 0.6) }, span = Rg * 2;
      const root = (f, L) => { let lo = -span, hi = span; if (!(f(lo) < L && f(hi) > L)) return null; for (let i = 0; i < 50; i++) { const md = (lo + hi) / 2; if (f(md) < L) lo = md; else hi = md; } return (lo + hi) / 2; };
      if (loc || shade !== "sp") for (const e of [...DN, ...UP]) { const L = S.logOf(e), lab = (e > 0 ? "+" : "") + e * 100 + "%";
        if (loc) { const x = root(vx, L); if (x != null) line(fLine(x), lab, thin); }
        else if (shade === "f") line(fLine(S.gapFor(L, P, H)), lab, thin); else line(dLine(S.gapFor(L, P, 12)), lab, thin); }
      g.strokeStyle = mix(bg, ink, 0.45); g.lineWidth = 1; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(X(0), p.t); g.lineTo(X(0), p.t + ph); g.moveTo(p.l, Y(0)); g.lineTo(p.l + pw, Y(0)); g.stroke(); g.setLineDash([]);
      /* the observed move: one line per contract; where they cross is the implied shift */
      const o = observed(), strong = { c: mix(bg, ink, 0.95), w: 2, t: mix(bg, ink, 1), lo: 1 };
      if (!loc && o.df != null) { const r = S.invert(o.df, o.d12, P, H); line(fLine(r.x), `front ${pc(o.df)}`, strong);
        if (r.xp != null) line(dLine(r.xp), `12m ${pc(o.d12)}`, { ...strong, dash: [6, 4] });
        if (r.d != null && Math.abs(r.d) <= Rg && Math.abs(r.s) <= Rg) { g.fillStyle = T.css("--paper") || "#fff"; g.strokeStyle = mix(bg, ink, 1); g.lineWidth = 2;
          g.beginPath(); g.arc(X(r.d), Y(r.s), 5, 0, 6.3); g.fill(); g.stroke(); g.fillStyle = mix(bg, ink, 1); g.textAlign = "left"; g.fillText("implied", X(r.d) + 8, Y(r.s) + 4); } }
      if (pick) { g.strokeStyle = T.css("--c2") || "#e0711c"; g.lineWidth = 2; const x = X(pick.d), y = Y(pick.s);
        g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7); g.stroke(); }
      g.restore();
      g.strokeStyle = T.css("--plot-frame") || "#b9c3ce"; g.lineWidth = 1; g.strokeRect(p.l + 0.5, p.t + 0.5, pw, ph);
      g.fillStyle = tx; g.font = "10.5px Tahoma, 'Segoe UI', Arial, sans-serif";
      for (const t of T.ticks(-Rg, Rg, Math.max(2, Math.floor(pw / 70)))) { g.textAlign = "center"; g.fillText((t > 0 ? "+" : "") + t + "%", X(t), p.t + ph + 13); }
      for (const t of T.ticks(-Rg, Rg, Math.max(2, Math.floor(ph / 40)))) { g.textAlign = "right"; g.fillText((t > 0 ? "+" : "") + t + "%", p.l - 5, Y(t) + 3.5); }
      g.textAlign = "left"; g.fillText(loc ? "US demand change, % of US consumption  →" : "Demand change, % of consumption  →", p.l, p.t + ph + 26);
      g.save(); g.translate(11, p.t + ph); g.rotate(-Math.PI / 2); g.fillText(loc ? "US supply change, %  →" : "Supply change, %  →", 0, 0); g.restore();
      /* legend: what each shade means */
      const sw = Math.min(26, (pw - 150) / 15); if (sw > 12) { let lx = p.l + pw - sw * 15, ly = h - 13; g.textAlign = "right";
        g.fillText((SHADES[loc].find((z) => z[0] === shade) || ["", ""])[1].toLowerCase(), lx - 6, ly + 8);
        for (let b = -7; b <= 7; b++) { g.fillStyle = cols[b]; g.fillRect(lx, ly, sw - 1, 9); lx += sw; }
        g.fillStyle = tx; g.textAlign = "center"; g.font = "9px Tahoma, 'Segoe UI', Arial, sans-serif";
        [[-7, "-70"], [-4, "-20"], [-1, "-2.5"], [1, "+2.5"], [4, "+20"], [7, "+160%"]].forEach(([b, t]) => g.fillText(t, p.l + pw - sw * 15 + (b + 7.5) * sw, ly - 2)); }
    }
    const cv = T.canvas(pane, paint);
    const redraw = () => { readout(); cv.paint(); };
    /* lookups rebuilt only when the market, an assumption, the horizon or the range changes */
    function rebuild() {
      const span = Rg * 2.2 + 2; fl = lut(-span, span, 700, (x) => S.frontX(x, P, H).D); dl = lut(-span, span, 700, (x) => S.frontX(x, P, 12).D); rl = null;
      if (loc && RG) { PL = { ...P, dev: RG.devL, H }; PW = { ...P, dev: RG.devW, H };
        const gl = glut((x) => S.frontX(x, PL, H).D), gw = glut((x) => S.frontX(x, PW, H).D); fast = { front: gl.f, gap: gl.inv, world: gw.f };
        const n = 600, v = []; for (let i = 0; i <= n; i++) v.push(regAt(-span + 2 * span * i / n));
        rl = (x, k) => { const t = (x + span) / (2 * span) * n, i = Math.max(0, Math.min(n - 1, Math.floor(t))), u = t - i; return v[i][k] + (v[i + 1][k] - v[i][k]) * u; }; }
      redraw();
    }
    const toMap = (ev) => { if (!geo) return null; const { p, pw, ph } = geo, d = -Rg + (ev.offsetX - p.l) / pw * 2 * Rg, s = Rg - (ev.offsetY - p.t) / ph * 2 * Rg;
      return Math.abs(d) <= Rg && Math.abs(s) <= Rg ? { d, s } : null; };
    pane.onmousemove = (ev) => { const z = toMap(ev); if (!z) { T.tip(ev, null); return; }
      if (loc) { const r = regAt(z.d - z.s);
        T.tip(ev, `US demand ${pp(z.d, 2)}${phys(z.d)}\nUS supply ${pp(z.s, 2)}${phys(z.s)}\nUS price ${pc(r.local)}, world ${pc(r.world)}, US minus world ${pc(r.spread)}\nTrade: ${tradeText(r)}\n${r.at}`); return; }
      const a = at(z.d, z.s), f = R && R.curve[R.front];
      T.tip(ev, `Demand ${pp(z.d, 2)}${phys(z.d)}\nSupply ${pp(z.s, 2)}${phys(z.s)}\nFront ${pc(a.front)}${f ? ` (${F.sgn(f.close * S.pct(a.front), 2)} ${R.unit})` : ""}, 12m out ${pc(a.deferred)}\n` +
        `Stocks after ${q(".sm-h").selectedOptions[0].text}: ${F.sgn(a.devEnd, 1)} days vs normal${a.devEnd < -0.85 * P.B ? "  NEAR FLOOR" : a.devEnd > 0.85 * P.K ? "  NEAR TANK TOPS" : ""}${carryNote(a)}`); };
    pane.onmouseleave = () => T.tip({}, null);
    pane.onclick = (ev) => { const z = toMap(ev); pick = z && (!pick || Math.hypot(pick.d - z.d, pick.s - z.s) > Rg * 0.02) ? z : null; redraw(); };

    function fillAsm() {
      asm.querySelectorAll("input").forEach((i) => { const a = AS.find((z) => z[0] === i.dataset.k); i.value = +(P[i.dataset.k] * (a[3] || 1)).toFixed(3); });
      fra.querySelectorAll("input").forEach((i) => { const a = FA.find((z) => z[0] === i.dataset.f); i.value = RG ? +(RG[i.dataset.f] * (a[3] || 1)).toFixed(2) : ""; });
    }
    function showAsm() { const on = q(".sm-a").classList.contains("down"); asm.style.display = on ? "flex" : "none"; fra.style.display = on && loc ? "flex" : "none"; }
    function setMode(v) { loc = v && RG ? "us" : ""; q(".sm-loc").value = loc; const opts = SHADES[loc];
      if (!opts.some((z) => z[0] === shade)) shade = opts[0][0];
      q(".sm-v").innerHTML = opts.map(([k, t]) => `<option value="${k}">${t}</option>`).join(""); q(".sm-v").value = shade;
      [".sm-w", ".sm-df", ".sm-d12"].forEach((s) => { q(s).disabled = !!loc || (s !== ".sm-w" && wk !== "c"); });
      pick = null; showAsm(); }
    function set(k) { if (!MK[k]) k = "brent"; key = k; m = MK[k]; q(".sm-m").value = k; win.setArg(k); win.setTitle(`Shock Map - ${m.name}`);
      R = D.curves && D.curves.roots[m.root]; B0 = base(m, D.bal, D.com); P = { ...m, dev: B0.dev, H }; RG0 = region(k, D, B0); RG = RG0 && { ...RG0 }; pick = null;
      const sel = q(".sm-loc"); sel.disabled = !RG; sel.title = RG ? "" : "Brent is the world price: pick WTI to place a shock in the US";
      setMode(loc); fillAsm(); syncObs(); rebuild(); }
    function syncObs() { const c = wk === "c"; q(".sm-df").disabled = q(".sm-d12").disabled = !c || !!loc;
      if (!c) { const o = observed(); q(".sm-df").value = o.df == null ? "" : +(S.pct(o.df) * 100).toFixed(2); q(".sm-d12").value = o.d12 == null ? "" : +(S.pct(o.d12) * 100).toFixed(2); } }
    q(".sm-m").onchange = () => set(q(".sm-m").value);
    q(".sm-loc").onchange = () => { setMode(q(".sm-loc").value); syncObs(); rebuild(); };
    q(".sm-r").onchange = () => { Rg = +q(".sm-r").value; rebuild(); };
    q(".sm-v").onchange = () => { shade = q(".sm-v").value; redraw(); };
    q(".sm-h").onchange = () => { H = +q(".sm-h").value; P.H = H; rebuild(); };
    q(".sm-w").onchange = () => { wk = q(".sm-w").value; syncObs(); redraw(); };
    q(".sm-df").oninput = q(".sm-d12").oninput = () => redraw();
    q(".sm-a").onclick = () => { q(".sm-a").classList.toggle("down"); showAsm(); };
    asm.oninput = (ev) => { const i = ev.target.closest("input"); if (!i) return; const a = AS.find((z) => z[0] === i.dataset.k), v = parseFloat(i.value);
      if (isFinite(v)) { P[a[0]] = v / (a[3] || 1); if (P.B < 0.1) P.B = 0.1; if (P.K < 0.1) P.K = 0.1; if (P.e1 < 0) P.e1 = 0; if (P.e12 < 0.001) P.e12 = 0.001; rebuild(); } };
    fra.oninput = (ev) => { const i = ev.target.closest("input"); if (!i || !RG) return; const a = FA.find((z) => z[0] === i.dataset.f), v = parseFloat(i.value);
      if (isFinite(v)) { RG[a[0]] = v / (a[3] || 1); RG.fOut = Math.min(Math.max(RG.fOut, 0), 0.95); RG.fIn = Math.max(RG.fIn, 0); RG.h = Math.max(RG.h, 0); RG.share = Math.max(RG.share, 0); rebuild(); } };
    q(".sm-reset").onclick = () => { P = { ...m, dev: B0.dev, H }; RG = RG0 && { ...RG0 }; fillAsm(); rebuild(); };
    win.onArg = set;
    T.loadAll("balance", "curves", "commodities", "market").then(([bal, curves, com, mkt]) => { D = { bal, curves, com, mkt }; set(arg); });
  } });
})();
