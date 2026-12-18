#!/usr/bin/env python3
"""Compute daily EMA 15/30 signals for a curated SBF 120 symbol universe."""
import json, os, sys, time
from datetime import datetime, timezone
import yfinance as yf

UNIVERSE = [["ABIVAX","ABVX.PA"],["ACCOR","AC.PA"],["ADP","ADP.PA"],["AIR FRANCE-KLM","AF.PA"],["AIR LIQUIDE","AI.PA"],["AIRBUS","AIR.PA"],["ALSTOM","ALO.PA"],["ALTEN","ATE.PA"],["AMUNDI","AMUN.PA"],["APERAM","APAM.AS"],["ARCELORMITTAL","MT.AS"],["ARGAN","ARGAN.PA"],["ARKEMA","AKE.PA"],["ATOS","ATO.PA"],["AXA","CS.PA"],["AYVENS","AYV.PA"],["BENETEAU","BEN.PA"],["BIC","BB.PA"],["BIOMERIEUX","BIM.PA"],["BNP PARIBAS","BNP.PA"],["BOLLORE","BOL.PA"],["BOUYGUES","EN.PA"],["BUREAU VERITAS","BVI.PA"],["CAPGEMINI","CAP.PA"],["CARMILA","CARM.PA"],["CARREFOUR","CA.PA"],["CLARIANE","CLARI.PA"],["COFACE","COFA.PA"],["COVIVIO","COV.PA"],["CREDIT AGRICOLE","ACA.PA"],["DANONE","BN.PA"],["DASSAULT AVIATION","AM.PA"],["DASSAULT SYSTEMES","DSY.PA"],["DBV TECHNOLOGIES","DBV.PA"],["DERICHEBOURG","DBG.PA"],["EDENRED","EDEN.PA"],["EIFFAGE","FGR.PA"],["ELIS","ELIS.PA"],["EMEIS","EMEIS.PA"],["ENGIE","ENGI.PA"],["ERAMET","ERA.PA"],["ESSILORLUXOTTICA","EL.PA"],["EURAZEO","RF.PA"],["EUROFINS","ERF.PA"],["EURONEXT","ENX.PA"],["EUTELSAT","ETL.PA"],["EXAIL","EXA.PA"],["FDJ UNITED","FDJU.PA"],["FORVIA","FRVIA.PA"],["GECINA","GFC.PA"],["GETLINK","GET.PA"],["GTT","GTT.PA"],["HERMES","RMS.PA"],["ICADE","ICAD.PA"],["ID LOGISTICS","IDL.PA"],["IMERYS","NK.PA"],["INTERPARFUMS","ITP.PA"],["IPSEN","IPN.PA"],["IPSOS","IPS.PA"],["JCDECAUX","DEC.PA"],["KERING","KER.PA"],["KLEPIERRE","LI.PA"],["L'OREAL","OR.PA"],["LEGRAND","LR.PA"],["LVMH","MC.PA"],["MAUREL & PROM","MAU.PA"],["MEDINCELL","MEDCL.PA"],["MERCIALYS","MERY.PA"],["MERSEN","MRN.PA"],["M6","MMT.PA"],["MICHELIN","ML.PA"],["NEOEN","NEOEN.PA"],["NEXANS","NEX.PA"],["NEXITY","NXI.PA"],["OPMOBILITY","OPM.PA"],["ORANGE","ORA.PA"],["PERNOD RICARD","RI.PA"],["PLANISWARE","PLNW.PA"],["PLUXEE","PLX.PA"],["PUBLICIS","PUB.PA"],["REMY COINTREAU","RCO.PA"],["RENAULT","RNO.PA"],["REXEL","RXL.PA"],["ROBERTET","RBT.PA"],["RUBIS","RUI.PA"],["SEB","SK.PA"],["SAFRAN","SAF.PA"],["SAINT-GOBAIN","SGO.PA"],["SANOFI","SAN.PA"],["SARTORIUS STEDIM","DIM.PA"],["SCHNEIDER ELECTRIC","SU.PA"],["SCOR","SCR.PA"],["SES","SESG.PA"],["SOCIETE GENERALE","GLE.PA"],["SODEXO","SW.PA"],["SOITEC","SOI.PA"],["SOLVAY","SOLB.BR"],["SOPRA STERIA","SOP.PA"],["SPIE","SPIE.PA"],["STELLANTIS","STLAP.PA"],["STMICROELECTRONICS","STM.PA"],["TECHNIP ENERGIES","TE.PA"],["TELEPERFORMANCE","TEP.PA"],["TF1","TFI.PA"],["THALES","HO.PA"],["TOTALENERGIES","TTE.PA"],["TRIGANO","TRI.PA"],["UBISOFT","UBI.PA"],["UNIBAIL-RODAMCO-WESTFIELD","URW.PA"],["VALEO","FR.PA"],["VALLOUREC","VK.PA"],["VALNEVA","VLA.PA"],["VEOLIA","VIE.PA"],["VERALLIA","VRLA.PA"],["VICAT","VCT.PA"],["VINCI","DG.PA"],["VIRBAC","VIRP.PA"],["VIRIDIEN","VIRI.PA"],["VIVENDI","VIV.PA"],["VUSIONGROUP","VU.PA"],["WENDEL","MF.PA"],["WORLDLINE","WLN.PA"]]

def main():
    signals, failures = [], []
    for name, ticker in UNIVERSE:
        try:
            hist = yf.Ticker(ticker).history(period="9mo", interval="1d", auto_adjust=True)
            if hist.empty or "Close" not in hist:
                raise ValueError("Yahoo Finance returned no history")
            close = hist["Close"].dropna()
            if len(close) < 35:
                raise ValueError("Insufficient daily history")
            ema15 = close.ewm(span=15, adjust=False).mean()
            ema30 = close.ewm(span=30, adjust=False).mean()
            previous = float(ema15.iloc[-2] - ema30.iloc[-2])
            spread = float(ema15.iloc[-1] - ema30.iloc[-1])
            price = float(close.iloc[-1])
            cross_up, cross_down = previous <= 0 < spread, previous >= 0 > spread
            pct = abs(spread) / price * 100
            if cross_up:
                status = "bull"
            elif cross_down:
                status = "bear"
            elif pct <= 0.45:
                status = "forming"
            else:
                continue
            signals.append({"name": name, "ticker": ticker, "status": status,
                "close": round(price, 4), "ema15": round(float(ema15.iloc[-1]), 4),
                "ema30": round(float(ema30.iloc[-1]), 4),
                "date": hist.index[-1].strftime("%Y-%m-%d"),
                "spread_pct": round(spread / price * 100, 3),
                "cross": bool(cross_up or cross_down)})
        except Exception as exc:
            failures.append({"ticker": ticker, "reason": str(exc)[:150]})
        time.sleep(0.06)
    signals.sort(key=lambda x: ({"bull": 0, "bear": 1, "forming": 2}[x["status"]], x["name"]))
    payload = {"updated": datetime.now(timezone.utc).isoformat(),
        "source": "Yahoo Finance via yfinance", "universe_count": len(UNIVERSE),
        "successful_count": len(UNIVERSE)-len(failures), "signals": signals, "failures": failures}
    os.makedirs("app", exist_ok=True)
    with open("app/data_legacy.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"Processed {len(UNIVERSE)} tickers; {len(failures)} failures; {len(signals)} signals")
    if len(UNIVERSE)-len(failures) < 80:
        print("Too few successful symbols: scan is not trustworthy; failing job.", file=sys.stderr)
        sys.exit(2)

if __name__ == "__main__":
    main()
