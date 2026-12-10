// node --test tests/test_shock.mjs   checks the shock map model (terminal/shock.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../terminal/shock.js");

const OIL = { e1: 0.03, e12: 0.08, B: 8, K: 12, a: 0.45, dev: 0, H: 3, ps: 0.25, pd: 0.8 };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("only the net gap moves the front month, in the right direction", () => {
  near(S.front(2, 2, OIL), 0, 1e-9, "balanced shift");
  near(S.front(1, 0, OIL), S.front(0, -1, OIL), 1e-12, "demand up = supply down");
  assert.ok(S.front(0, -1, OIL) > 0 && S.front(0, 1, OIL) < 0);
  let prev = -Infinity;
  for (let x = -30; x <= 30; x += 0.5) { const D = S.frontX(x, OIL).D; assert.ok(D > prev, `monotonic at ${x}`); prev = D; }
});

test("stocks cushion: low stocks and long shocks move price more, flow response caps it", () => {
  const base = S.front(0, -1, OIL), low = S.front(0, -1, { ...OIL, dev: -5 });
  assert.ok(low > base, "lower starting stocks give a bigger move");
  assert.ok(S.front(0, -1, OIL, 12) > S.front(0, -1, OIL, 1), "longer shock gives a bigger move");
  for (const H of [0.5, 3, 12]) for (const x of [0.5, 2, 10]) {
    const r = S.frontX(x, OIL, H); assert.ok(r.D <= x / (100 * r.e) + 1e-9, `no overshoot of flow equilibrium H=${H} x=${x}`);
  }
  near(S.phi(0, OIL), 0, 1e-12, "storage curve is zero at normal stocks");
  assert.ok(S.phi(-7.9, OIL) > 1 && S.phi(11.9, OIL) < -1, "steep near the floor and near tank tops");
});

test("12 month contract sees only the persistent part", () => {
  near(S.deferred(0, -1, { ...OIL, ps: 0 }), 0, 1e-9, "fully temporary outage");
  assert.ok(S.deferred(1, 0, OIL) > S.deferred(0, -1, OIL), "demand persists more than supply by default");
});

test("inverting a move recovers the shift", () => {
  for (const [d, s] of [[0.4, -0.9], [2, 1], [-1, 0.5], [0, -3], [-6, 2]]) for (const H of [1, 3, 6]) {
    const a = S.at(d, s, OIL, H), r = S.invert(a.front, a.deferred, OIL, H);
    near(r.d, d, 1e-6, `demand ${d},${s} H${H}`); near(r.s, s, 1e-6, `supply ${d},${s} H${H}`); assert.equal(r.clipped, false);
  }
  const one = S.invert(0.1, null, OIL); assert.equal(one.d, null); assert.ok(one.x > 0, "front alone still gives the net gap");
  assert.equal(S.invert(0.1, 0.05, { ...OIL, ps: 0.5, pd: 0.5 }).d, null, "equal persistence cannot split");
  assert.equal(S.invert(50, null, OIL).clipped, true, "absurd move is flagged");
});

test("crude defaults land near past episodes", () => {
  const pct = (D) => S.pct(D) * 100;
  const libya = pct(S.front(0, -1.5, OIL, 8)), covid = pct(S.front(-20, 0, OIL, 2));
  assert.ok(libya > 10 && libya < 25, `Libya 2011 ${libya}`);
  assert.ok(covid > -80 && covid < -50, `2020 ${covid}`);
});

const EXP = { share: 0.25, E0: 20, h: 0, fOut: 0.05, fIn: 0.03, Xs: 5, U: 20 };   // exporter at export parity
test("freight: trade absorbs a local gap at an unchanged spread until an edge", () => {
  for (const x of [-5, -1, 1, 10, 20]) {
    const r = S.regional(x, OIL, OIL, EXP);
    near(r.spread, 0, 1e-9, `spread at ${x}`); near(r.traded, x, 1e-9, `traded at ${x}`);
    near(r.world, S.frontX(x * EXP.share, OIL).D, 1e-9, `world sees the traded share at ${x}`);
  }
  const past = S.regional(25, OIL, OIL, EXP), band = Math.log(1.03) - Math.log(0.95);
  assert.ok(past.spread > 0 && past.spread <= band + 1e-9, "exports stopped: premium inside the freight band");
  assert.ok(S.regional(80, OIL, OIL, EXP).spread > band, "import capacity full: premium beyond freight");
  assert.ok(S.regional(-8, OIL, OIL, EXP).spread < 0, "export capacity full: local discount");
});

test("freight: capped exporter and importer cases", () => {
  const capped = { ...EXP, h: 0.5 }, r = S.regional(2, OIL, OIL, capped);
  near(r.traded, 0, 1e-9, "inside the band no trade moves"); near(r.world, 0, 1e-12, "world unmoved"); assert.ok(r.local > 0);
  assert.ok(S.regional(-1, OIL, OIL, capped).spread < 0, "capped exporter cannot export a surplus");
  const imp = { ...EXP, E0: -50 };
  near(S.regional(-30, OIL, OIL, imp).spread, 0, 1e-9, "importer absorbs a surplus by importing less");
  near(S.regional(10, OIL, OIL, imp).spread, 0, 1e-9, "importer absorbs a shortage by importing more");
  assert.ok(S.regional(-70, OIL, OIL, imp).spread < 0, "imports gone: price falls toward export parity");
});

test("freight: free trade and no trade bracket the result; local price is continuous and rising", () => {
  const free = { share: 0.25, E0: 0, h: 0, fOut: 0, fIn: 0, Xs: 1e6, U: 1e6 }, shut = { ...free, Xs: 0, U: 0 };
  near(S.regional(4, OIL, OIL, free).spread, 0, 1e-9, "free trade: one price");
  near(S.regional(4, OIL, OIL, shut).local, S.frontX(4, OIL).D, 1e-6, "no trade: local market alone");
  for (const R of [EXP, { ...EXP, h: 0.3 }, { ...EXP, E0: -40 }]) { let prev = -Infinity;
    for (let x = -60; x <= 60; x += 0.25) { const v = S.regional(x, OIL, OIL, R).local; assert.ok(v >= prev - 1e-9, `rising at ${x}`); assert.ok(v - prev < 0.2 || prev === -Infinity, `no jump at ${x}`); prev = v; } }
});
