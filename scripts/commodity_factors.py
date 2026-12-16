#!/usr/bin/env python3
"""Factor decomposition of commodity returns -> commodity_factors.json (Yahoo, nightly).

Model and caveats: signal_engine/macro/commodity_factors.py.
A thin download never replaces a good file.

Usage: .venv/bin/python scripts/commodity_factors.py
"""

from __future__ import annotations

import json
import logging
import sys
from datetime import UTC, datetime
from typing import Any

import pandas as pd
import yfinance as yf

from signal_engine.config import REPO_ROOT
from signal_engine.macro import commodity_factors as F

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s | %(message)s")
log = logging.getLogger("commodity_factors")
OUT = REPO_ROOT / "commodity_factors.json"
MAX_DROPPED = 2


def fetch() -> pd.DataFrame:
    want = F.symbols()
    d = yf.download(want, period="5y", interval="1d", auto_adjust=True, progress=False, group_by="ticker", threads=True)
    return pd.DataFrame({s: d[(s, "Close")] for s in want if (s, "Close") in d.columns})


def rounded(o: Any) -> Any:
    if isinstance(o, dict):
        return {k: rounded(v) for k, v in o.items()}
    return round(o, 5) if isinstance(o, float) else o


def main() -> int:
    try:
        data = F.build(fetch())
    except ValueError as e:
        log.error("[emit] %s NOT written: %s", OUT.name, e)
        return 1
    if len(data["dropped"]) > MAX_DROPPED:
        log.error("[emit] %s NOT written: no usable data for %s", OUT.name, ", ".join(data["dropped"]))
        return 1
    data = {"meta": {"generated_at": datetime.now(UTC).isoformat(timespec="seconds"), "as_of": data.pop("as_of"),
                     "source": "Yahoo Finance via yfinance", "est_from": data.pop("est_from"), "est_to": data.pop("est_to"),
                     "weeks": data.pop("weeks"), "dropped": data.pop("dropped")}, **data}
    text = json.dumps(rounded(data), separators=(",", ":"), allow_nan=False)
    OUT.write_text(text)
    log.info("[emit] %s (%d commodities through %s, %.0f KB)", OUT.name, len(data["commodities"]), data["meta"]["as_of"], len(text) / 1024)
    return 0


if __name__ == "__main__":
    sys.exit(main())
