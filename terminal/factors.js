/* Factor decomposition of commodity returns. Everything is computed nightly by
   signal_engine/macro/commodity_factors.py; these widgets only draw it. */
"use strict";
(() => {
  const { F, esc } = T;
  const WIN = [["w1", "1w"], ["m1", "1m"], ["m3", "3m"], ["m6", "6m"], ["ytd", "YTD"], ["y1", "1y"], ["y3", "3y"]];
  const FK = ["usd", "eq", "rates", "broad", "sector"];
  const HEAD = { usd: "Dollar", eq: "Equities", rates: "Rates", broad: "Other cmdty", sector: "Sector", specific: "Specific" };
  const TIP = { usd: "US dollar index (DXY)", eq: "world equities (ACWI)", rates: "US 10-year yield", broad: "average of the other commodity sectors, net of the macro factors",
    sector: "average of the other members of its sector, net of macro and other commodities", specific: "what none of the factors explains, including any steady drift" };
  const per = { usd: [0.01, "+1% DXY"], eq: [0.01, "+1% ACWI"], rates: [0.1, "+10 bp"], broad: [1, "+1 SD week"], sector: [1, "+1 SD week"] };
  const weak = (f) => Math.abs(f.t) < 2;
  const MISSING = `<div class="pad">commodity_factors.json missing. Run scripts/commodity_factors.py</div>`;
  const winBtns = (on) => `<span class="fx-w">${WIN.map(([k, t]) => `<button data-k="${k}"${k === on ? ' class="down"' : ""}>${t}</button>`).join("")}</span>`;
  const press = (span, k) => span.querySelectorAll("button").forEach((b) => b.classList.toggle("down", b.dataset.k === k));
  const cell = (v, txt, scale, dull, tip) => v == null ? "" : `<span class="fx-c${dull ? " mut" : ""}" title="${esc(tip || "")}"${dull ? "" : ` style="background:color-mix(in srgb, var(--${v < 0 ? "down" : "up"}) ${Math.round(34 * Math.sqrt(Math.min(1, Math.abs(v) / (scale || 1))))}%, transparent)"`}>${txt}</span>`;
  const spec = (D, d) => `Estimated on ${D.meta.weeks} weeks to ${D.meta.est_to}`;

  T.app("factors", { title: "Factor Decomposition", group: "Models", w: 7, h: 11, open(win) {
    win.add(`<div class="toolbar"><span class="fx-v">${[["ret", "Return"], ["risk", "Risk"], ["beta", "Betas"], ["perf", "Performance"]].map(([k, t], i) => `<button data-k="${k}"${i ? "" : ' class="down"'}>${t}</button>`).join("")}</span><span style="width:8px"></span>${winBtns("y1")}</div>`);
    const body = win.add(`<div class="body"></div>`); win.add(`<div class="status"><div class="thin fx-n"></div><div class="thin fx-a"></div></div>`);
    const q = (s) => win.el.querySelector(s); let D, view = "ret", wk = "y1";
    const NOTE = { ret: "Return = price + roll. Return = the six factor columns. Grey: t under 2, not distinguishable from zero.",
      risk: "Share of weekly variance, %. Factor columns add up to R²; specific is the rest.",
      beta: "Move in the commodity, %, for the factor move in the column tip. Grey: t under 2. Hover for t and the last-year beta.",
      perf: "Rolled long position, in excess of T-bills. Blank rows have no fund that rolls them. Three years of data cannot tell most of these Sharpes from zero." };
    function draw() { if (!D) return; const ks = Object.keys(D.commodities), L = ks.map((k) => ({ k, ...D.commodities[k] }));
      const base = [{ k: "name", t: "Commodity", l: 1, f: (v) => `<b>${esc(v)}</b>` }, { k: (r) => D.sectors[r.sector], t: "Sector", l: 1, c: () => "mut" }];
      const r2 = { k: "r2", t: "R²", f: (v) => F.n(v * 100, 0), tip: "share of weekly variance the factors explain, %" };
      const p1 = (v) => F.sgn(v * 100, 1), pct0 = (v) => F.n(Math.round(v * 100) || 0, 0); let cols;
      if (view === "ret") { const W = (r) => r.windows[wk], all = L.flatMap((r) => [...FK, "specific"].map((f) => Math.abs(W(r)[f]))).sort((a, b) => a - b), cap = all[Math.floor(all.length * 0.9)];
        cols = [...base, { k: (r) => W(r).ret, t: "Return %", f: (v) => `<b>${p1(v)}</b>`, c: F.cls, tip: "rolled long position, in excess of T-bills" },
          { k: (r) => W(r).price, t: "Price", f: p1, tip: "change in the front-month futures price" },
          { k: (r) => W(r).roll, t: "Roll", f: (v, r) => v == null ? `<span class="mut" title="${r.rolled ? "under a month this is mostly closing-time differences" : "no US-listed fund rolls this market"}">n/a</span>` : p1(v), tip: "return minus price change: what rolling the position added or cost, after fund fees" },
          ...FK.map((f) => ({ k: (r) => W(r)[f], t: HEAD[f], tip: TIP[f], f: (v, r) => cell(v, p1(v), cap, weak(r.factors[f]), `t ${F.n(r.factors[f].t, 1)}`) })),
          { k: (r) => W(r).specific, t: "Specific", tip: TIP.specific, f: (v) => cell(v, p1(v), cap) }, r2]; }
      else if (view === "risk") cols = [...base, { k: (r) => r.perf && r.perf.y3.vol, t: "Vol 3y", f: (v) => v == null ? "" : F.n(v * 100, 0), tip: "annualized, from weekly returns, %" },
        ...FK.map((f) => ({ k: (r) => r.factors[f].risk, t: HEAD[f], tip: TIP[f], f: pct0, c: (v) => Math.abs(v) < 0.02 ? "mut" : "" })), { k: (r) => 1 - r.r2, t: "Specific", tip: TIP.specific, f: pct0 }, r2, { k: "r2", t: "", bar: true }];
      else if (view === "beta") cols = [...base, ...FK.map((f) => ({ k: (r) => r.factors[f].beta * per[f][0], t: `${HEAD[f]}`, tip: `${TIP[f]}: effect of ${per[f][1]}`,
        f: (v, r) => { const z = r.factors[f]; return cell(v, F.sgn(v * 100, 2), 0.04, weak(z), `per ${per[f][1]} · t ${F.n(z.t, 1)} · last year ${F.sgn(z.beta_1y * per[f][0] * 100, 2)}`); } })), r2];
      else { const P = (k, n) => (r) => r.perf && r.perf[n][k], pc = (v) => v == null ? "" : p1(v);
        const C = { ret: (n, t) => ({ k: P("ret", n), t: `Ret ${t}`, f: pc, c: F.cls, tip: `${t} return, annualized, %` }), vol: (n, t) => ({ k: P("vol", n), t: `Vol ${t}`, f: (v) => v == null ? "" : pct0(v), tip: `${t} volatility, annualized from weekly returns, %` }),
          sr: (n, t) => ({ k: P("sharpe", n), t: `SR ${t}`, f: (v, r) => v == null ? "" : `<span title="${t}: plus or minus ${F.n(r.perf[n].sharpe_se, 2)} standard error">${F.sgn(v, 2)}</span>`, tip: `${t} Sharpe ratio; hover a value for its standard error` }),
          dd: (n, t) => ({ k: P("maxdd", n), t: `DD ${t}`, f: (v) => v == null ? "" : pct0(v), tip: `worst peak-to-trough loss over ${t}, %` }) };
        cols = [...base, C.ret("y1", "1y"), C.sr("y1", "1y"), C.ret("y3", "3y"), C.vol("y3", "3y"), C.sr("y3", "3y"), C.dd("y3", "3y"), C.ret("y5", "5y"), C.sr("y5", "5y"), C.dd("y5", "5y"),
          { k: (r) => r.alpha && r.alpha.ann, t: "Unexpl./yr", tip: "average return per year the factors do not explain, 3 years, %", f: (v, r) => v == null ? "" : `<span class="${Math.abs(r.alpha.t) < 2 ? "mut" : ""}">${p1(v)}</span>` }, { k: (r) => r.alpha && r.alpha.t, t: "t", f: (v) => v == null ? "" : F.n(v, 1) }]; }
      T.table(body, cols, L, { onRow: (r) => T.open("factorone", r.k) });
      q(".fx-w").style.display = view === "ret" ? "" : "none"; q(".fx-n").textContent = q(".fx-n").title = NOTE[view]; }
    q(".fx-v").onclick = (e) => { const b = e.target.closest("button"); if (b) { view = b.dataset.k; press(q(".fx-v"), view); draw(); } };
    q(".fx-w").onclick = (e) => { const b = e.target.closest("button"); if (b) { wk = b.dataset.k; press(q(".fx-w"), wk); draw(); } };
    T.load("factors").then((d) => { if (!d) { body.innerHTML = MISSING; return; } D = d; q(".fx-a").textContent = `close ${d.meta.as_of} · Yahoo`; q(".fx-a").title = spec(d); draw(); });
  } });

  T.app("factorone", { title: "Factor Detail", group: "Models", w: 5, h: 20, open(win, arg) {
    win.add(`<div class="toolbar"><label>Commodity <select class="fx-k"></select></label>${winBtns("y1")}</div>`);
    const lcd = win.add(`<div class="lcd"></div>`), wf = win.add(`<div class="in" style="flex:1.15;min-height:0"></div>`), ln = win.add(`<div class="in" style="flex:1;min-height:0"></div>`),
      tb = win.add(`<div style="flex:none"></div>`); win.add(`<div class="status"><div class="thin fx-n"></div><div class="thin fx-a"></div></div>`);
    const q = (s) => win.el.querySelector(s); let D, d, wk = "y1", rows = [];
    const label = (f) => ({ usd: "US dollar", eq: "World equities", rates: "US 10y yield", broad: "Other commodities", specific: "Specific" }[f]
      || "Peers: " + Object.keys(D.commodities).filter((k) => D.commodities[k].sector === d.sector && D.commodities[k] !== d).join(", "));

    /* two bridges to the same total: price + roll, then factor by factor */
    function bridge(g, w, h) {
      const W = d.windows[wk], ink = T.css("--ink"), dim = T.css("--dim"), up = T.css("--up"), dn = T.css("--down"), ax = T.css("--plot-ax"); g.fillStyle = T.css("--plot-bg"); g.fillRect(0, 0, w, h); rows = [];
      if (W.roll != null) rows.push({ n: "Front-month price", a: 0, b: W.price, v: W.price }, { n: "Roll", a: W.price, b: W.ret, v: W.roll });
      rows.push({ n: "Return", a: 0, b: W.ret, v: W.ret, tot: 1 });
      let c = 0; for (const f of [...FK, "specific"]) { rows.push({ n: label(f), f, a: c, b: c + W[f], v: W[f], dull: f !== "specific" && weak(d.factors[f]) }); c += W[f]; }
      const l = 128, r = 12, t = 5, bt = 18, rh = (h - t - bt) / rows.length, vs = rows.flatMap((z) => [z.a, z.b]); let x0 = Math.min(0, ...vs), x1 = Math.max(0, ...vs); const pad = (x1 - x0 || 0.01) * 0.16; x0 -= pad; x1 += pad;
      const X = (v) => l + (v - x0) / (x1 - x0) * (w - l - r), bh = Math.max(3, Math.min(14, rh - 4)); g.font = "10.5px Tahoma, 'Segoe UI', Arial, sans-serif"; g.lineWidth = 1;
      for (const v of T.ticks(x0 * 100, x1 * 100, Math.max(2, Math.floor((w - l) / 70)))) { const x = Math.round(X(v / 100)) + 0.5; g.strokeStyle = v === 0 ? T.css("--plot-zero") : ax; g.beginPath(); g.moveTo(x, t); g.lineTo(x, h - bt); g.stroke(); g.fillStyle = dim; g.textAlign = "center"; g.fillText((v > 0 ? "+" : "") + v + "%", x, h - 5); }
      rows.forEach((z, i) => { const y = t + i * rh, m = y + rh / 2; z.y0 = y; z.y1 = y + rh;
        if (z.tot) { g.globalAlpha = 0.06; g.fillStyle = ink; g.fillRect(0, y, w, rh); g.globalAlpha = 1; }
        const a = X(Math.min(z.a, z.b)), b = X(Math.max(z.a, z.b)); g.globalAlpha = z.dull ? 0.35 : 1; g.fillStyle = z.tot ? dim : z.v < 0 ? dn : up; g.fillRect(a, m - bh / 2, Math.max(1, b - a), bh); g.globalAlpha = 1;
        if (i < rows.length - 1 && !(z.f === "specific")) { const x = Math.round(X(z.tot ? 0 : z.b)) + 0.5; if (!z.tot) { g.strokeStyle = dim; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(x, m + bh / 2); g.lineTo(x, m + rh - bh / 2); g.stroke(); g.globalAlpha = 1; } }
        g.textAlign = "right"; g.fillStyle = z.dull ? T.css("--faint") : ink; let s = z.n; while (g.measureText(s).width > l - 12 && s.length > 4) s = s.slice(0, -2) + "…"; g.font = (z.tot ? "bold " : "") + "10.5px Tahoma, 'Segoe UI', Arial, sans-serif"; g.fillText(s, l - 8, m + 3.5);
        const right = z.b >= z.a, tx = F.sgn(z.v * 100, 1) + "%"; g.textAlign = right ? "left" : "right"; g.fillText(tx, right ? b + 4 : a - 4, m + 3.5); g.font = "10.5px Tahoma, 'Segoe UI', Arial, sans-serif"; });
    }
    /* cumulative lines, linked at each date so macro + peers + specific = return */
    function path() { const S = d.series, n = D.dates.length, back = { w1: 5, m1: 21, m3: 63, m6: 126, y1: 252, y3: n - 1 }[wk], yr = D.dates[n - 1].slice(0, 4);
      let i0 = wk === "ytd" ? D.dates.findIndex((x) => x.slice(0, 4) === yr) - 1 : n - 1 - back; i0 = Math.max(0, i0);
      return D.dates.slice(i0).map((dt, j) => { const at = (k) => S[k][i0 + j] - S[k][i0], R = at("ret"), k = Math.abs(R) > 1e-9 ? Math.expm1(R) / R : 1, mac = (at("usd") + at("eq") + at("rates")) * k, com = (at("broad") + at("sector")) * k, ret = Math.expm1(R);
        return { dt, t: Date.parse(dt), ret, price: Math.expm1(at("price")), mac, com, spec: ret - mac - com }; }); }
    const dfmt = (v) => new Date(v).toLocaleDateString("en-US", wk === "w1" || wk === "m1" || wk === "m3" ? { month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", year: "2-digit", timeZone: "UTC" });
    let pts = [], sx = null;
    const lines = (g, w, h) => { pts = path(); const s = (k, color, name, o) => ({ pts: pts.map((p) => [p.t, p[k] * 100]), color, name, w: 1.5, ...o });
      sx = T.plot(g, w, h, [s("mac", T.C[0], "Macro"), s("com", T.C[1], "Commodities"), s("spec", T.C[2], "Specific"), ...(d.rolled ? [s("price", T.css("--faint"), "Price", { dash: [4, 3] })] : []), s("ret", T.css("--ink"), "Return", { w: 2 })], { legend: true, zero: true, xfmt: dfmt, yfmt: (v) => F.n(v, 0) + "%" }); };
    let cv = [];
    function draw() { const W = d.windows[wk], P = d.perf && d.perf.y3, pc = (v) => F.sgn(v * 100, 1) + "%";
      const big = [...FK.filter((f) => !weak(d.factors[f])), "specific"].sort((a, b) => Math.abs(W[b]) - Math.abs(W[a]))[0], kv = [["return", pc(W.ret)], ["price", pc(W.price)], ["roll", W.roll == null ? "n/a" : pc(W.roll)], ["largest piece", `${HEAD[big]} ${pc(W[big])}`], ["factors explain", `${F.n(d.r2 * 100, 0)}% of variance`],
        ...(P ? [["vol 3y", F.n(P.vol * 100, 0) + "%"], ["Sharpe 3y", `${F.sgn(P.sharpe, 2)} ±${F.n(P.sharpe_se, 1)}`], ["max drawdown 3y", F.n(P.maxdd * 100, 0) + "%"]] : [])];
      lcd.innerHTML = `<div class="kvs">${kv.map(([k, v]) => `<div title="${esc(v)}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>`;
      const z = (f) => d.factors[f], bp = (v, f) => F.sgn(v * per[f][0] * 100, 2), m = (f, s) => (weak(z(f)) ? `<span class="mut">${s}</span>` : s);
      T.table(tb, [{ k: "f", t: "Factor", l: 1, f: (f) => m(f, esc(label(f))) }, { k: "f", t: "For a move of", l: 1, f: (f) => `<span class="mut">${per[f][1]}</span>` }, { k: "f", t: "Beta %", f: (f) => m(f, bp(z(f).beta, f)), tip: "3-year beta" }, { k: "f", t: "t", f: (f) => m(f, F.n(z(f).t, 1)) },
        { k: "f", t: "Last yr", f: (f) => m(f, bp(z(f).beta_1y, f)), tip: "same beta on the last 52 weeks: a large change means the link is not stable" }, { k: "f", t: "1 SD wk %", f: (f) => m(f, F.sgn(z(f).sd_move * 100, 1)), tip: "effect of a typical (one standard deviation) week in the factor" }, { k: "f", t: "Risk %", f: (f) => m(f, F.n(Math.round(z(f).risk * 100) || 0, 0)), tip: "share of weekly variance" }],
        FK.map((f) => ({ f })), { nosort: true });
      q(".fx-n").textContent = q(".fx-n").title = d.rolled ? `Return: ${d.fund} total return less T-bills. Faded: t under 2. ${spec(D)}; describes, does not forecast.` : `No US-listed fund rolls this market: return is the front-month price, so it includes a jump at each contract roll.`;
      if (!cv.length) cv = [T.canvas(wf, (g, w, h) => bridge(g, w, h)), T.canvas(ln, lines)]; else cv.forEach((c) => c.paint()); }
    function set(k) { if (!D) return; if (!D.commodities[k]) k = "CL"; if (!D.commodities[k]) k = Object.keys(D.commodities)[0]; d = D.commodities[k]; q(".fx-k").value = k; win.setArg(k); win.setTitle(`Factor Detail - ${d.name}`); draw(); }
    wf.onmousemove = (ev) => { const z = rows.find((x) => ev.offsetY >= x.y0 && ev.offsetY < x.y1); if (!z) { T.tip(ev, null); return; }
      const f = z.f && d.factors[z.f]; T.tip(ev, `${z.n}  ${F.sgn(z.v * 100, 1)}%` + (z.f ? `\n${TIP[z.f]}` : z.n === "Roll" ? "\nreturn minus price change, after fund fees" : z.tot ? "\nrolled long position, in excess of T-bills" : "") + (f ? `\nt ${F.n(f.t, 1)}${weak(f) ? ": not distinguishable from zero" : ""}` : "")); };
    ln.onmousemove = (ev) => { if (!sx || !pts.length) return; const x = sx.ix(ev.offsetX), p = pts.reduce((a, b) => (Math.abs(b.t - x) < Math.abs(a.t - x) ? b : a)), v = (k) => F.sgn(p[k] * 100, 1) + "%";
      T.tip(ev, `${p.dt}\nReturn ${v("ret")}${d.rolled ? `\nPrice ${v("price")}` : ""}\nMacro ${v("mac")}\nCommodities ${v("com")}\nSpecific ${v("spec")}`); };
    wf.onmouseleave = ln.onmouseleave = () => T.tip({}, null);
    q(".fx-w").onclick = (e) => { const b = e.target.closest("button"); if (b && d) { wk = b.dataset.k; press(q(".fx-w"), wk); draw(); } };
    q(".fx-k").onchange = () => set(q(".fx-k").value); win.onArg = set;
    T.load("factors").then((x) => { if (!x) { lcd.innerHTML = MISSING; return; } D = x; q(".fx-a").textContent = "close " + x.meta.as_of;
      q(".fx-k").innerHTML = Object.entries(x.sectors).map(([s, n]) => `<optgroup label="${esc(n)}">${Object.entries(x.commodities).filter(([, c]) => c.sector === s).map(([k, c]) => `<option value="${k}">${esc(c.name)}</option>`).join("")}</optgroup>`).join(""); set(arg || "CL"); });
  } });
})();
