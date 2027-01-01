import csv
import json
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import yfinance as yf

ROOT = Path(__file__).resolve().parent
UNIVERSES = [
    (ROOT.parent / "univers_sbf120.csv", "SBF120", "EUR"),
    (ROOT.parent / "univers_nasdaq100.csv", "Nasdaq-100", "USD"),
]

def slope_signal(close):
    close = close.dropna().astype(float)
    if len(close) < 60:
        return None
    ema15 = close.ewm(span=15, adjust=False).mean()
    ema30 = close.ewm(span=30, adjust=False).mean()
    # Pente moyenne journalière sur trois séances, calculée sur EMA15 et EMA30.
    s15 = (ema15 - ema15.shift(3)) / 3
    s30 = (ema30 - ema30.shift(3)) / 3
    # Signal confirmé : les deux pentes ont le même signe pendant deux clôtures
    # consécutives, après avoir été toutes deux de signe opposé à la clôture précédente.
    for i in range(len(close) - 1, 3, -1):
        bull = s15.iloc[i] > 0 and s30.iloc[i] > 0 and s15.iloc[i-1] > 0 and s30.iloc[i-1] > 0
        bear = s15.iloc[i] < 0 and s30.iloc[i] < 0 and s15.iloc[i-1] < 0 and s30.iloc[i-1] < 0
        prev_bear = s15.iloc[i-2] < 0 and s30.iloc[i-2] < 0
        prev_bull = s15.iloc[i-2] > 0 and s30.iloc[i-2] > 0
        if bull and prev_bear:
            age = len(close) - 1 - i
            if age <= 5:
                return {"status": "bull", "date": close.index[i].strftime("%Y-%m-%d"),
                        "ema15": round(float(ema15.iloc[i]), 4), "ema30": round(float(ema30.iloc[i]), 4),
                        "close": round(float(close.iloc[i]), 4), "slope15": round(float(s15.iloc[i]), 5),
                        "slope30": round(float(s30.iloc[i]), 5)}
            return None
        if bear and prev_bull:
            age = len(close) - 1 - i
            if age <= 5:
                return {"status": "bear", "date": close.index[i].strftime("%Y-%m-%d"),
                        "ema15": round(float(ema15.iloc[i]), 4), "ema30": round(float(ema30.iloc[i]), 4),
                        "close": round(float(close.iloc[i]), 4), "slope15": round(float(s15.iloc[i]), 5),
                        "slope30": round(float(s30.iloc[i]), 5)}
            return None
    return None

def main():
    old_path = ROOT / "data.json"
    old = json.loads(old_path.read_text(encoding="utf-8")) if old_path.exists() else {}
    legacy = old.get("signals", [])
    results = []
    histories = {}
    seen = set()
    for path, market, currency in UNIVERSES:
        with path.open(encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f, delimiter=";"))
        for row in rows:
            name = (row.get("societe") or "").strip()
            ticker = (row.get("ticker_yahoo") or "").strip()
            if not ticker or ticker in seen:
                continue
            seen.add(ticker)
            try:
                hist = yf.Ticker(ticker).history(period="1y", interval="1d", auto_adjust=True)
                if hist.empty:
                    print(f"{ticker}: historique vide")
                    continue
                close = hist["Close"].dropna()
                sig = slope_signal(close)
                if sig:
                    results.append({"name": name, "ticker": ticker, "market": market,
                                    "currency": currency, **sig})
                    ema15 = close.ewm(span=15, adjust=False).mean()
                    ema30 = close.ewm(span=30, adjust=False).mean()
                    chart_rows = []
                    for idx, bar in hist.iterrows():
                        vals = [bar.get(k) for k in ("Open", "High", "Low", "Close")]
                        if any(pd.isna(v) for v in vals):
                            continue
                        chart_rows.append({"time": int(pd.Timestamp(idx).timestamp()),
                            "open": round(float(vals[0]), 4), "high": round(float(vals[1]), 4),
                            "low": round(float(vals[2]), 4), "close": round(float(vals[3]), 4),
                            "ema15": round(float(ema15.loc[idx]), 4), "ema30": round(float(ema30.loc[idx]), 4),
                            "volume": int(bar.get("Volume", 0) or 0)})
                    if chart_rows:
                        histories[ticker] = chart_rows
            except Exception as exc:
                print(f"{ticker}: {type(exc).__name__}: {exc}")
    results.sort(key=lambda x: (x["market"], x["status"], x["name"]))
    payload = {"updated": datetime.now(timezone.utc).isoformat(),
               "source": "Inversion conjointe des pentes EMA15/EMA30",
               "method": "Pente EMA calculée sur 3 séances ; deux clôtures consécutives dans le nouveau sens, après le sens opposé ; signaux des 5 dernières séances.",
               "signals": results, "legacy_signals": legacy}
    old_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "chart_data.json").write_text(json.dumps(histories, separators=(",", ":")), encoding="utf-8")
    print(f"Signaux pente confirmés : {len(results)} ; V24 conservés : {len(legacy)} ; graphiques : {len(histories)}")

if __name__ == "__main__":
    main()
