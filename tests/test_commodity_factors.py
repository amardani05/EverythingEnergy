"""Commodity factor decomposition: the splits are exact and the betas are recovered."""

import json

import numpy as np
import pandas as pd
import pytest

from signal_engine.macro import commodity_factors as F

N = 1260
VOL = {"oil": 0.015, "gas": 0.03, "base": 0.01, "precious": 0.01}


def closes(seed=0, roll=0.0005):
    """Prices with known loadings: dollar -1 on all metals, equities +0.5 on base metals."""
    g = np.random.default_rng(seed)
    idx = pd.bdate_range("2021-01-04", periods=N)
    usd, eq, tnx = g.normal(0, 0.004, N), g.normal(0.0003, 0.01, N), g.normal(0, 0.05, N)
    out = {"DX-Y.NYB": 100 * np.exp(usd.cumsum()), "ACWI": 100 * np.exp(eq.cumsum()),
           "^TNX": 4 + 0.2 * np.tanh(tnx.cumsum()), "^IRX": np.full(N, 5.04)}
    shared = {s: g.normal(0, v, N) for s, v in VOL.items()}
    for c in F.COMMODITIES.values():
        r = shared[c.sector] + g.normal(0, 0.006, N)
        r = r - 1.0 * usd * (c.sector in ("base", "precious")) + 0.5 * eq * (c.sector == "base")
        out[c.front] = 50 * np.exp(r.cumsum())
        if c.fund:  # the fund earns the roll and the bill rate on top of the price
            out[c.fund] = 20 * np.exp((r + roll + 5.04 / 100 / 252).cumsum())
    return pd.DataFrame(out, index=idx)


@pytest.fixture(scope="module")
def data():
    return F.build(closes())


def test_both_splits_add_up_exactly(data):
    for k, d in data["commodities"].items():
        for n, w in d["windows"].items():
            parts = sum(w[f] for f in F.FACTORS) + w["specific"]
            assert parts == pytest.approx(w["ret"], abs=1e-12), (k, n)
            if w["roll"] is not None:
                assert w["price"] + w["roll"] == pytest.approx(w["ret"], abs=1e-12), (k, n)


def test_recovers_known_betas(data):
    f = data["commodities"]["HG"]["factors"]
    assert f["usd"]["beta"] == pytest.approx(-1.0, abs=0.35)
    assert f["eq"]["beta"] == pytest.approx(0.5, abs=0.15)
    assert f["eq"]["t"] > 3
    assert abs(data["commodities"]["NG"]["factors"]["eq"]["t"]) < 3


def test_roll_is_fund_excess_return_over_price(data):
    w = data["commodities"]["CL"]["windows"]["y1"]
    assert np.log1p(w["ret"]) - np.log1p(w["price"]) == pytest.approx(0.0005 * 252, abs=1e-3)


def test_price_only_rows_claim_no_roll_or_performance(data):
    for k in ("HO", "TTF", "ALI"):
        d = data["commodities"][k]
        assert not d["rolled"] and d["perf"] is None and d["alpha"] is None
        assert all(w["roll"] is None and w["ret"] == pytest.approx(w["price"]) for w in d["windows"].values())
    assert data["commodities"]["CL"]["windows"]["w1"]["roll"] is None  # closing-time noise


def test_risk_shares_sum_to_r2(data):
    for d in data["commodities"].values():
        assert sum(f["risk"] for f in d["factors"].values()) == pytest.approx(d["r2"], abs=1e-9)
        assert 0 <= d["r2"] <= 1


def test_a_commodity_never_explains_itself():
    """A shock to gold alone must land in gold's specific return, not in its own factors."""
    a = closes()
    b = a.copy()
    b.loc[b.index[-10]:, ["GC=F", "GLD"]] *= 1.2
    x, y = (F.factor_moves(*(lambda r: (r[0], r[2]))(F.returns(z, []))) for z in (a, b))
    last = slice(a.index[-10], None)
    assert np.allclose(x["GC"].loc[last], y["GC"].loc[last], atol=0.15)
    assert abs((y["SI"]["sector"] - x["SI"]["sector"]).loc[a.index[-10]]) > 1


def test_later_factors_are_net_of_earlier_ones():
    r, _, m = F.returns(closes(), [])
    w = F.weekly(F.factor_moves(r, m)["PL"]).tail(F.WEEKS)
    c = w.corr()
    assert c.loc["broad", list(F.MACRO)].abs().max() < 1e-9
    assert c.loc["sector", [*F.MACRO, "broad"]].abs().max() < 1e-9


def test_chart_ends_at_the_window_total(data):
    for d in data["commodities"].values():
        s = d["series"]
        assert all(len(v) == len(data["dates"]) and v[0] == 0 for v in s.values())
        assert np.expm1(s["ret"][-1]) == pytest.approx(d["windows"]["y3"]["ret"], abs=2e-4)


def test_stale_or_missing_series_are_dropped_not_filled():
    c = closes()
    c.loc[c.index[-8]:, "USO"] = np.nan
    c = c.drop(columns=["PA=F"])
    d = F.build(c)
    assert set(d["dropped"]) == {"CL", "PA"}
    assert "CL" not in d["commodities"] and "BZ" in d["commodities"]
    with pytest.raises(ValueError):
        F.build(c.drop(columns=["ACWI"]))


def test_max_drawdown_and_sharpe():
    r = pd.Series(0.0, index=pd.bdate_range("2024-01-01", periods=260))
    r.iloc[10], r.iloc[200] = np.log(0.5), np.log(2)
    p = F.performance(r)
    assert p["maxdd"] == pytest.approx(-0.5)
    assert p["ret"] == pytest.approx(0.0, abs=1e-12)


def test_json_is_finite(data):
    json.dumps(data, allow_nan=False)
