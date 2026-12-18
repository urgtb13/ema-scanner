#!/usr/bin/env python3
"""Independent hourly EMA15/EMA30 scanner. Does not modify V24 daily outputs."""
import json, math, time
from datetime import datetime, timezone
from pathlib import Path
import pandas as pd
import yfinance as yf

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "app"
MIN_HISTORY = 80
LOOKBACK_SIGNAL_BARS = 48
SLOPE_WINDOW = 3

def read_universe(path, market, currency):
    rows=[]
    with path.open(encoding="utf-8-sig", newline="") as f:
        import csv
        for r in csv.DictReader(f, delimiter=";"):
            ticker=(r.get("ticker_yahoo") or "").strip()
            if ticker and not ticker.startswith("^"):
                rows.append({"name":r.get("societe",ticker),"ticker":ticker,"market":market,"currency":currency})
    return rows

universe = read_universe(ROOT/"univers_sbf120.csv","SBF120","EUR") + read_universe(ROOT/"univers_nasdaq100.csv","Nasdaq-100","USD")
frames={}
# Batch requests reduce provider overhead; yfinance's 1h history is limited by Yahoo.
tickers=list(dict.fromkeys(x["ticker"] for x in universe))
for start in range(0,len(tickers),25):
    batch=tickers[start:start+25]
    try:
        raw=yf.download(batch, period="730d", interval="1h", auto_adjust=True,
                        group_by="ticker", threads=True, progress=False, timeout=30)
        for ticker in batch:
            try:
                if len(batch)==1:
                    df=raw.copy()
                else:
                    df=raw[ticker].copy()
                if df is not None and not df.empty:
                    if isinstance(df.columns,pd.MultiIndex):
                        df.columns=df.columns.get_level_values(0)
                    frames[ticker]=df.dropna(subset=["Open","High","Low","Close"])
            except Exception as e:
                print(f"{ticker}: extraction {type(e).__name__}: {e}")
    except Exception as e:
        print(f"Batch {start}: {type(e).__name__}: {e}")
    time.sleep(1)

signals=[]
chart_data={}
meta={x["ticker"]:x for x in universe}
for ticker,df in frames.items():
    try:
        if len(df)<MIN_HISTORY: continue
        close=df["Close"].astype(float)
        ema15=close.ewm(span=15,adjust=False).mean()
        ema30=close.ewm(span=30,adjust=False).mean()
        prev_close=close.shift(1)
        tr=pd.concat([(df["High"]-df["Low"]).abs(),
                      (df["High"]-prev_close).abs(),
                      (df["Low"]-prev_close).abs()],axis=1).max(axis=1)
        atr=tr.rolling(14).mean()
        spread=ema15-ema30
        # Ignore the potentially incomplete current candle.
        end=len(df)-1
        last_time=pd.Timestamp(df.index[end])
        now=pd.Timestamp.now(tz=last_time.tz) if last_time.tz is not None else pd.Timestamp.now()
        if last_time >= now-pd.Timedelta(minutes=65):
            end-=1
        if end<MIN_HISTORY: continue
        start=max(1,end-LOOKBACK_SIGNAL_BARS+1)
        found=[]
        for i in range(start,end+1):
            if pd.isna(atr.iloc[i]) or atr.iloc[i]<=0: continue
            before,after=spread.iloc[i-1],spread.iloc[i]
            direction="BUY" if before<=0 and after>0 else "SELL" if before>=0 and after<0 else None
            if not direction: continue
            ref=max(0,i-SLOPE_WINDOW)
            normalized=abs(float(spread.iloc[i]-spread.iloc[ref]))/float(atr.iloc[i])
            angle=math.degrees(math.atan(normalized))
            strength="weak" if angle<15 else "moderate" if angle<20 else "strong"
            status="weak" if strength=="weak" else "buy" if direction=="BUY" else "sell"
            ts=int(pd.Timestamp(df.index[i]).timestamp())
            found.append({
                "ticker":ticker,"name":meta[ticker]["name"],"market":meta[ticker]["market"],
                "currency":meta[ticker]["currency"],"direction":direction,"status":status,
                "strength":strength,"angle":round(angle,1),"slope_atr":round(normalized,3),
                "date":pd.Timestamp(df.index[i]).isoformat(),
                "close":round(float(close.iloc[i]),4),"ema15":round(float(ema15.iloc[i]),4),
                "ema30":round(float(ema30.iloc[i]),4),"volume":int(df["Volume"].iloc[i] or 0)
            })
        if found:
            signals.extend(found[-3:])
            # Chart data for tickers with recent crossovers only.
            rows=[]
            for i in range(max(0,end-180),end+1):
                vals=[df["Open"].iloc[i],df["High"].iloc[i],df["Low"].iloc[i],close.iloc[i]]
                if any(pd.isna(v) for v in vals): continue
                rows.append({"time":int(pd.Timestamp(df.index[i]).timestamp()),
                    "open":round(float(vals[0]),4),"high":round(float(vals[1]),4),
                    "low":round(float(vals[2]),4),"close":round(float(vals[3]),4),
                    "ema15":round(float(ema15.iloc[i]),4),"ema30":round(float(ema30.iloc[i]),4),
                    "volume":int(df["Volume"].iloc[i] or 0)})
            chart_data[ticker]=rows
    except Exception as e:
        print(f"{ticker}: processing {type(e).__name__}: {e}")

signals.sort(key=lambda x:x["date"], reverse=True)
payload={"updated":datetime.now(timezone.utc).isoformat(),"source":"Independent hourly EMA15/30",
         "method":{"interval":"1h","closed_candles_only":True,"slope_window_bars":SLOPE_WINDOW,
                   "normalization":"absolute change in EMA15-EMA30 over 3 bars divided by ATR14",
                   "angle":"degrees(atan(normalized slope))","weak_below_deg":15,
                   "moderate_deg":"15-20","strong_above_deg":20},
         "signals":signals}
(OUT/"hourly_data.json").write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
(OUT/"hourly_chart_data.json").write_text(json.dumps(chart_data,separators=(",",":")),encoding="utf-8")
print(f"Hourly scan done: {len(signals)} recent crossovers, {len(chart_data)} chart histories, {len(frames)} tickers downloaded.")
