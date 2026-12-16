"""Factor decomposition of commodity returns, risk and performance.

Two exact splits of the same number, the return on a rolled long position in excess of
T-bills:

    return = front-month price change + roll
    return = dollar + equities + rates + commodity-wide + sector + specific

Yahoo's front-month series jumps every time the contract rolls, so it is a price, not a
return. Where a fund holds and rolls the commodity, its total return less T-bills is the
return; otherwise the front-month price stands in, `rolled` is False, and roll is None.

Betas are in-sample, from completed weeks, and then applied to daily factor moves. This
describes what a commodity moved with. It is not a forecast, and nothing here is causal.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class Commodity:
    name: str
    sector: str
    front: str
    fund: str | None


COMMODITIES = {
    "CL": Commodity("WTI crude", "oil", "CL=F", "USO"),
    "BZ": Commodity("Brent crude", "oil", "BZ=F", "BNO"),
    "RB": Commodity("RBOB gasoline", "oil", "RB=F", "UGA"),
    "HO": Commodity("ULSD heating oil", "oil", "HO=F", None),
    "NG": Commodity("Henry Hub gas", "gas", "NG=F", "UNG"),
    "TTF": Commodity("Dutch TTF gas", "gas", "TTF=F", None),
    "HG": Commodity("Copper", "base", "HG=F", "CPER"),
    "ALI": Commodity("Aluminum", "base", "ALI=F", None),
    "GC": Commodity("Gold", "precious", "GC=F", "GLD"),
    "SI": Commodity("Silver", "precious", "SI=F", "SLV"),
    "PL": Commodity("Platinum", "precious", "PL=F", "PPLT"),
    "PA": Commodity("Palladium", "precious", "PA=F", "PALL"),
}
SECTORS = {"oil": "Oil complex", "gas": "Natural gas", "base": "Base metals", "precious": "Precious metals"}
CALENDAR, BILL = "ACWI", "^IRX"
MACRO = {"usd": "DX-Y.NYB", "eq": CALENDAR, "rates": "^TNX"}  # rates is a yield: first difference
FACTORS = (*MACRO, "broad", "sector")
WINDOWS = {"w1": 5, "m1": 21, "m3": 63, "m6": 126, "y1": 252, "y3": 756}
PERF = {"y1": 252, "y3": 756, "y5": 1260}
WEEKS = 156  # estimation window
HAC_LAGS = 4
MAX_STALE = 5  # sessions a series may lag the calendar before it is dropped
DAILY_TAIL = 260  # chart points: daily for the last year, weekly before


def symbols() -> list[str]:
    out = [*MACRO.values(), BILL]
    for c in COMMODITIES.values():
        out += [c.front, *([c.fund] if c.fund else [])]
    return out


def usable(close: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """Closes on the equity calendar, and the commodities whose data is too short or stale."""
    if any(s not in close or close[s].notna().sum() < 5 * WEEKS for s in (*MACRO.values(), BILL)):
        raise ValueError("a macro factor is missing or too short")
    x = close[close[CALENDAR].notna()]
    dropped = []
    for k, c in COMMODITIES.items():
        for s in (c.front, *([c.fund] if c.fund else [])):
            v = x[s] if s in x else pd.Series(np.nan, index=x.index)
            if v.tail(5 * (WEEKS + 2)).head(10).isna().all() or v.tail(MAX_STALE).isna().all():
                dropped.append(k)
                break
    return x.ffill(limit=MAX_STALE), dropped


def returns(x: pd.DataFrame, skip: list[str]) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Daily log (rolled excess return, front-month price change, macro factor moves)."""
    bill = (x[BILL].shift(1) / 100 / 252).fillna(0.0)
    prices = x.drop(columns=[MACRO["rates"], BILL])
    log = prices.where(prices > 0).apply(np.log)
    front = pd.DataFrame({k: log[c.front].diff() for k, c in COMMODITIES.items() if k not in skip})
    rolled = pd.DataFrame({k: log[c.fund].diff() - bill if c.fund else front[k] for k, c in COMMODITIES.items() if k in front})
    macro = pd.DataFrame({k: x[s].diff() if k == "rates" else log[s].diff() for k, s in MACRO.items()})
    return rolled.iloc[1:].fillna(0.0), front.iloc[1:].fillna(0.0), macro.iloc[1:].fillna(0.0)


def weekly(x: pd.DataFrame) -> pd.DataFrame:
    """Sums over completed Friday weeks, so betas change once a week rather than nightly."""
    w = x.resample("W-FRI").sum()
    return w[w.index <= x.index[-1]]


@dataclass(frozen=True)
class Fit:
    alpha: float
    beta: np.ndarray
    t: np.ndarray  # alpha first
    r2: float
    resid: np.ndarray


def ols(y: np.ndarray, x: np.ndarray) -> Fit:
    """OLS with Newey-West standard errors."""
    z = np.column_stack([np.ones(len(x)), x])
    inv = np.linalg.pinv(z.T @ z)
    b = inv @ z.T @ y
    e = y - z @ b
    u = z * e[:, None]
    s = u.T @ u
    for lag in range(1, HAC_LAGS + 1):
        g = u[lag:].T @ u[:-lag]
        s += (1 - lag / (HAC_LAGS + 1)) * (g + g.T)
    se = np.sqrt(np.diag(inv @ s @ inv) * len(y) / (len(y) - z.shape[1]))
    var = float(((y - y.mean()) ** 2).sum())
    return Fit(float(b[0]), b[1:], np.divide(b, se, out=np.zeros_like(b), where=se > 0),
               1 - float(e @ e) / var if var else 0.0, e)


def factor_moves(rolled: pd.DataFrame, macro: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """Daily factor moves for each commodity, ordered macro, commodity-wide, sector.

    Commodity-wide averages the OTHER sectors and sector averages the OTHER members, so a
    commodity never explains itself. Both are net of everything earlier in the order, and
    are in units of one weekly standard deviation.
    """
    wr, wm = weekly(rolled).tail(WEEKS), weekly(macro).tail(WEEKS)
    own = {}
    keys = [k for k in COMMODITIES if k in rolled]
    for k in keys:
        f = ols(wr[k].to_numpy(), wm.to_numpy())
        own[k] = (rolled[k] - macro.to_numpy() @ f.beta) / (f.resid.std() or 1.0)
    net = pd.DataFrame(own)
    members = {s: [k for k in keys if COMMODITIES[k].sector == s] for s in SECTORS}
    out = {}
    for k in keys:
        sector = COMMODITIES[k].sector
        others = [net[m].mean(axis=1) for s, m in members.items() if s != sector and m]
        peers = [m for m in members[sector] if m != k]
        x = macro.copy()
        x["broad"] = pd.concat(others, axis=1).mean(axis=1) if others else 0.0
        x["sector"] = net[peers].mean(axis=1) if peers else 0.0
        for i, name in enumerate(FACTORS[len(MACRO):], start=len(MACRO)):
            w = weekly(x).tail(WEEKS)
            f = ols(w[name].to_numpy(), w.iloc[:, :i].to_numpy())
            x[name] = (x[name] - x.iloc[:, :i].to_numpy() @ f.beta) / (f.resid.std() or 1.0)
        out[k] = x
    return out


def link(total: float) -> float:
    """Scale that turns log contributions into ones that add up to the simple return."""
    return float(np.expm1(total) / total) if abs(total) > 1e-9 else 1.0


def performance(daily: pd.Series) -> dict[str, float]:
    """Risk and return of one excess-return series. Weekly volatility: closing times differ."""
    w = np.expm1(weekly(daily.to_frame("r"))["r"])
    years = len(daily) / 252
    vol = float(w.std(ddof=1) * np.sqrt(52))
    sharpe = float(w.mean() * 52 / vol) if vol else 0.0
    path = np.exp(np.concatenate([[0.0], daily.cumsum().to_numpy()]))
    return {"years": years, "ret": float(np.expm1(daily.sum() / years)), "vol": vol, "sharpe": sharpe,
            "sharpe_se": float(np.sqrt((1 + sharpe**2 / 2) / years)),
            "maxdd": float((path / np.maximum.accumulate(path) - 1).min())}


def decompose(k: str, rolled: pd.Series, front: pd.Series, moves: pd.DataFrame) -> dict[str, Any]:
    c, has_fund = COMMODITIES[k], COMMODITIES[k].fund is not None
    w = weekly(pd.concat([rolled.rename("y"), moves], axis=1)).tail(WEEKS)
    y, x = w["y"].to_numpy(), w[list(FACTORS)].to_numpy()
    fit, recent = ols(y, x), ols(y[-52:], x[-52:])
    # Each layer is tested against the layers before it. Testing all five at once would flatter
    # the macro t-stats: the later factors are built from these residuals and absorb the noise.
    n_macro = len(MACRO)
    tstat = [*ols(y, x[:, :n_macro]).t[1:], *(ols(y, x[:, :i]).t[-1] for i in range(n_macro + 1, len(FACTORS) + 1))]
    cov = ((x - x.mean(0)) * (y - y.mean())[:, None]).mean(0)
    parts = moves[list(FACTORS)] * fit.beta

    def window(n: int) -> dict[str, float | None]:
        total = float(rolled.tail(n).sum())
        s = link(total)
        out: dict[str, float | None] = {f: float(parts[f].tail(n).sum()) * s for f in FACTORS}
        ret, price = float(np.expm1(total)), float(np.expm1(front.tail(n).sum()))
        out["specific"] = ret - sum(v for v in out.values() if v is not None)
        # Inside a month, the gap between fund and futures is mostly their different closing times.
        return {"price": price, "roll": ret - price if has_fund and n >= WINDOWS["m1"] else None, "ret": ret, **out}

    days = pd.DatetimeIndex(rolled.index)
    ytd = int((days.year == days[-1].year).sum())
    sizes = {**WINDOWS, "ytd": max(ytd, 1)}
    return {
        "name": c.name, "sector": c.sector, "front": c.front, "fund": c.fund, "rolled": has_fund,
        "r2": fit.r2,
        "alpha": {"ann": fit.alpha * 52, "t": float(fit.t[0])} if has_fund else None,
        "factors": {f: {"beta": float(fit.beta[i]), "t": float(tstat[i]), "beta_1y": float(recent.beta[i]),
                        "sd_move": float(fit.beta[i] * x[:, i].std()), "risk": float(fit.beta[i] * cov[i] / y.var())}
                    for i, f in enumerate(FACTORS)},
        "windows": {n: window(v) for n, v in sizes.items()},
        "perf": {n: performance(rolled.tail(v)) for n, v in PERF.items()} if has_fund else None,
    }


def chart(rolled: pd.Series, front: pd.Series, moves: pd.DataFrame, betas: list[float], at: pd.Index) -> dict[str, list[float]]:
    """Cumulative log contributions since the first chart date."""
    cum = (moves[list(FACTORS)] * betas).assign(ret=rolled, price=front).cumsum().loc[at]
    return {str(c): [round(float(v), 4) for v in cum[c] - cum[c].iloc[0]] for c in cum}


def build(close: pd.DataFrame) -> dict[str, Any]:
    """close: daily closes, one column per entry of symbols()."""
    x, dropped = usable(close)
    rolled, front, macro = returns(x, dropped)
    moves = factor_moves(rolled, macro)
    idx = rolled.index[-(WINDOWS["y3"] + 1):]
    at = idx[:-DAILY_TAIL:5].append(idx[-DAILY_TAIL:])
    out = {}
    for k in moves:
        d = decompose(k, rolled[k], front[k], moves[k])
        d["series"] = chart(rolled[k], front[k], moves[k], [d["factors"][f]["beta"] for f in FACTORS], at)
        out[k] = d
    wk = weekly(rolled).tail(WEEKS).index
    return {"as_of": f"{rolled.index[-1]:%Y-%m-%d}", "est_from": f"{wk[0]:%Y-%m-%d}", "est_to": f"{wk[-1]:%Y-%m-%d}",
            "weeks": len(wk), "dropped": dropped, "sectors": SECTORS, "dates": [f"{d:%Y-%m-%d}" for d in at],
            "commodities": out}
