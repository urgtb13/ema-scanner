const $=s=>document.querySelector(s);
let data=[],legacyData=[],method="slope",tab="confirmed",selectedTicker=null;
function chartSymbol(x){
 const t=String(x.ticker||"").trim();
 if(String(x.market||"").toUpperCase().includes("NASDAQ")) return "NASDAQ:"+t.replace(/\.(O|N)$/i,"");
 return "EURONEXT:"+t.replace(/\.(PA|AS)$/i,"");
}
let chartDataCache=null,chartLibPromise=null,activeChart=null;
function loadChartLib(){
 if(window.LightweightCharts)return Promise.resolve();
 if(chartLibPromise)return chartLibPromise;
 chartLibPromise=new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://unpkg.com/lightweight-charts@4.2.2/dist/lightweight-charts.standalone.production.js";s.onload=resolve;s.onerror=reject;document.head.appendChild(s);});
 return chartLibPromise;
}
function calcBollinger(rows,period=20,multiplier=2){
 const out=[];
 for(let i=period-1;i<rows.length;i++){
  const values=rows.slice(i-period+1,i+1).map(r=>Number(r.close)).filter(Number.isFinite);
  if(values.length!==period)continue;
  const mean=values.reduce((a,b)=>a+b,0)/period;
  const variance=values.reduce((a,b)=>a+Math.pow(b-mean,2),0)/period;
  const sd=Math.sqrt(variance);
  out.push({time:rows[i].time,upper:mean+multiplier*sd,middle:mean,lower:mean-multiplier*sd});
 }
 return out;
}
async function mountChart(x){
 const host=document.getElementById("tradingview_"+safeId(x.ticker));
 if(!host||host.dataset.loaded==="1")return;
 host.dataset.loaded="1";
 host.innerHTML='<div class="chart-toolbar"><button data-range="1m">1M</button><button data-range="3m" class="active">3M</button><button data-range="6m">6M</button><button data-range="1y">1A</button></div><div class="ema-legend"><span class="ema15-key">EMA15</span><span class="ema30-key">EMA30</span><span class="bb-key">Bandes de Bollinger (20,2)</span><span class="volume-key">Volume</span><span class="volume-readout">Volume : survolez une bougie</span></div><div class="light-chart"></div>';
 const panel=host.querySelector(".light-chart");
 try{
  await loadChartLib();
  if(!chartDataCache){const r=await fetch("chart_data.json?"+Date.now(),{cache:"no-store"});if(!r.ok)throw Error("Historique indisponible");chartDataCache=await r.json();}
  const rows=chartDataCache[x.ticker]||[];
  if(!rows.length)throw Error("Pas d'historique disponible pour ce ticker.");
  const chart=LightweightCharts.createChart(panel,{width:panel.clientWidth,height:650,layout:{background:{color:"#ffffff"},textColor:"#475467"},grid:{vertLines:{color:"#eef1f5"},horzLines:{color:"#eef1f5"}},rightPriceScale:{borderColor:"#d8dee8"},timeScale:{borderColor:"#d8dee8",timeVisible:false},crosshair:{mode:1}});
  const candles=chart.addCandlestickSeries({upColor:"#16a36a",downColor:"#e05252",borderUpColor:"#16a36a",borderDownColor:"#e05252",wickUpColor:"#16a36a",wickDownColor:"#e05252"});
  const ema15=chart.addLineSeries({color:"#1976D2",lineWidth:2,title:"EMA15"});
  const ema30=chart.addLineSeries({color:"#E53935",lineWidth:2,title:"EMA30"});
  const volume=chart.addHistogramSeries({priceFormat:{type:"volume"},priceScaleId:"",lastValueVisible:false,priceLineVisible:false});
  chart.priceScale("").applyOptions({scaleMargins:{top:0.70,bottom:0.02}});
  candles.setData(rows.map(r=>({time:r.time,open:r.open,high:r.high,low:r.low,close:r.close})));
  ema15.setData(rows.map(r=>({time:r.time,value:r.ema15})));
  ema30.setData(rows.map(r=>({time:r.time,value:r.ema30})));
  const bb=calcBollinger(rows,20,2);
  const bbUpper=chart.addLineSeries({color:"#8B5CF6",lineWidth:1,lineStyle:2,title:"Bollinger haute"});
  const bbMiddle=chart.addLineSeries({color:"#A78BFA",lineWidth:1,lineStyle:1,title:"Bollinger moyenne"});
  const bbLower=chart.addLineSeries({color:"#8B5CF6",lineWidth:1,lineStyle:2,title:"Bollinger basse"});
  bbUpper.setData(bb.map(v=>({time:v.time,value:v.upper})));
  bbMiddle.setData(bb.map(v=>({time:v.time,value:v.middle})));
  bbLower.setData(bb.map(v=>({time:v.time,value:v.lower})));
  const volumes=rows.map(r=>Number(r.volume)||0).filter(v=>v>0).sort((a,b)=>a-b);const volumeCap=volumes.length?volumes[Math.floor((volumes.length-1)*0.90)]:1;volume.setData(rows.map(r=>({time:r.time,value:Math.min(Number(r.volume)||0,volumeCap),color:r.close>=r.open?"rgba(22,163,106,0.80)":"rgba(224,82,82,0.80)"})));
  const applyRange=(range)=>{const days=range==="1m"?22:range==="3m"?66:range==="6m"?132:rows.length;const slice=rows.slice(-days);if(slice.length)chart.timeScale().setVisibleRange({from:slice[0].time,to:rows[rows.length-1].time});host.querySelectorAll("[data-range]").forEach(b=>b.classList.toggle("active",b.dataset.range===range));};
  host.querySelectorAll("[data-range]").forEach(b=>b.onclick=()=>applyRange(b.dataset.range));
  applyRange("3m");
  const ro=new ResizeObserver(()=>chart.applyOptions({width:panel.clientWidth}));ro.observe(panel);
  const readout=host.querySelector(".volume-readout");chart.subscribeCrosshairMove(param=>{if(!readout)return;const bar=param.seriesData&&param.seriesData.get(volume);readout.textContent=bar&&Number.isFinite(bar.value)?"Volume : "+Math.round(bar.value).toLocaleString("fr-FR"):"Volume : survolez une bougie";});
  activeChart={chart,ro};
 }catch(e){panel.innerHTML='<div class="chart-error">'+escapeHtml(e.message||"Erreur de chargement du graphique")+'</div>';}
}
function safeId(s){return String(s||"").replace(/[^a-zA-Z0-9_-]/g,"_");}
function render(){
 const q=$("#search").value.trim().toLowerCase();
 const filtered=data.filter(x=>(tab==="all"||(tab==="forming"?x.status==="forming":x.status==="bull"||x.status==="bear"))&&(`${x.name} ${x.ticker}`.toLowerCase().includes(q)));
 $("#bull").textContent=data.filter(x=>x.status==="bull").length;
 $("#bear").textContent=data.filter(x=>x.status==="bear").length;
 $("#forming").textContent=data.filter(x=>x.status==="forming").length;
 $("#list").innerHTML=filtered.length?filtered.map(x=>`<article class="signal-wrap"><div class="signal"><div class="signal-info"><h3>${escapeHtml(x.name||x.ticker)}</h3><p>${escapeHtml(x.ticker||"")} · ${escapeHtml(x.market||"")} · ${escapeHtml(x.date||"")}</p><p>Cours: ${Number(x.close).toFixed(2)} ${x.currency==="USD"?"$":"€"} · EMA15: ${Number(x.ema15).toFixed(2)} · EMA30: ${Number(x.ema30).toFixed(2)}</p>${method==="slope"?`<p>Pente EMA15: ${x.slope15} · Pente EMA30: ${x.slope30}</p>`:""}</div><div class="signal-actions"><span class="badge ${x.status==="bull"?"up":x.status==="bear"?"down":"pending"}">${method==="slope"?(x.status==="bull"?"Pentes haussières confirmées": "Pentes baissières confirmées"):(x.status==="bull"?"Croisement haussier":x.status==="bear"?"Croisement baissier":"EMA proches")}</span><button class="chart-toggle" data-ticker="${escapeHtml(x.ticker)}" aria-expanded="${selectedTicker===x.ticker}">${selectedTicker===x.ticker?"Fermer le graphique":"Voir le graphique"}</button></div></div>${selectedTicker===x.ticker?`<section class="chart-panel"><div class="chart-heading"><strong>${escapeHtml(x.name||x.ticker)} · Graphique indépendant</strong><span>EMA15 bleu · EMA30 rouge</span></div><div class="tradingview-widget-container" id="tradingview_${safeId(x.ticker)}"><div class="tradingview-widget-container__widget"></div></div><p class="chart-note">Les deux courbes affichées sont les moyennes mobiles exponentielles EMA15 et EMA30. Les données peuvent être différées selon la place de cotation.</p></section>`:""}</article>`).join(""):'<div class="empty">Aucun signal pour cette sélection.</div>';
 document.querySelectorAll(".chart-toggle").forEach(b=>b.onclick=()=>{selectedTicker=selectedTicker===b.dataset.ticker?null:b.dataset.ticker;render();if(selectedTicker){const x=data.find(y=>y.ticker===selectedTicker);if(x)mountChart(x);}});
 if(selectedTicker){const x=data.find(y=>y.ticker===selectedTicker);if(x)mountChart(x);}
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
document.querySelectorAll(".tabs button").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll(".tabs button").forEach(x=>x.classList.toggle("active",x===b));render();});
$("#search").oninput=render;
async function load(){
 $("#list").innerHTML='<div class="empty">Chargement du scan…</div>';
 try{
  const r=await fetch("data.json?"+Date.now(),{cache:"no-store"});
  if(!r.ok)throw Error(r.status);
  const json=await r.json();
  window.dailySlopeData=json.signals||[];
  legacyData=json.legacy_signals||[];
  method="slope";data=window.dailySlopeData;
  document.querySelectorAll("[data-method]").forEach(x=>x.classList.toggle("active",x.dataset.method==="slope"));
  $("#method-note").textContent=json.method||"Inversion conjointe des pentes EMA15/EMA30.";
  $("#updated").textContent=json.updated?"Dernier scan : "+new Date(json.updated).toLocaleString("fr-FR"):"Scan non daté";
  render();
 }catch(e){$("#list").innerHTML='<div class="empty">data.json indisponible : vérifiez le dernier lancement du workflow GitHub Actions.</div>';}
}
document.querySelectorAll("[data-method]").forEach(b=>b.onclick=()=>{
 method=b.dataset.method;
 data=method==="slope"?(window.dailySlopeData||[]):legacyData;
 document.querySelectorAll("[data-method]").forEach(x=>x.classList.toggle("active",x===b));
 $("#method-note").textContent=method==="slope"?"Pente EMA calculée sur 3 séances ; deux clôtures consécutives dans le nouveau sens, après le sens opposé.":"Signaux historiques calculés selon les règles V24, conservés pour comparaison.";
 selectedTicker=null;render();
});
$("#refresh").onclick=load;
if("serviceWorker"in navigator)navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(reg=>reg.unregister()));
load();

let hourlySignals=[],hourlySelected=null,hourlyChartCache=null;
function renderHourly(){
 const host=$("#hourly-list");
 if(!host)return;
 const q=$("#hourly-search").value.trim().toLowerCase();
 const rows=hourlySignals.filter(x=>(x.name+" "+x.ticker).toLowerCase().includes(q));
 host.innerHTML=rows.length?rows.map(x=>`<article class="signal-wrap"><div class="signal"><div class="signal-info"><h3>${escapeHtml(x.name)} <small>${escapeHtml(x.ticker)}</small></h3><p>${escapeHtml(x.market)} · ${new Date(x.date).toLocaleString("fr-FR")}</p><p>Cours: ${Number(x.close).toFixed(2)} · EMA15: ${Number(x.ema15).toFixed(2)} · EMA30: ${Number(x.ema30).toFixed(2)}</p><p>Pente: ${x.angle}° · ${x.slope_atr} ATR · ${x.strength==="strong"?"forte":x.strength==="moderate"?"modérée":"faible"}</p></div><div class="signal-actions"><span class="badge ${x.status==="buy"?"up":x.status==="sell"?"down":"hourly-weak-badge"}">${x.status==="weak"?"Croisement faible":x.direction==="BUY"?"Croisement haussier":"Croisement baissier"}</span><button class="chart-toggle" data-hourly="${escapeHtml(x.ticker)}">${hourlySelected===x.ticker?"Fermer le graphique":"Voir le graphique"}</button></div></div>${hourlySelected===x.ticker?`<section class="chart-panel"><div class="chart-heading"><strong>${escapeHtml(x.name)} · 1 heure</strong><span>EMA15 bleu · EMA30 rouge · Volume</span></div><div id="hourly-chart-${safeId(x.ticker)}" class="hourly-chart"></div></section>`:""}</article>`).join(""):'<div class="empty">Aucun croisement récent pour cette sélection.</div>';
 host.querySelectorAll("[data-hourly]").forEach(b=>b.onclick=()=>{hourlySelected=hourlySelected===b.dataset.hourly?null:b.dataset.hourly;renderHourly();if(hourlySelected)mountHourlyChart(hourlySelected);});
 if(hourlySelected)mountHourlyChart(hourlySelected);
}
async function mountHourlyChart(ticker){
 const panel=document.getElementById("hourly-chart-"+safeId(ticker));if(!panel||panel.dataset.loaded==="1")return;panel.dataset.loaded="1";
 try{
  await loadChartLib();
  if(!hourlyChartCache){const r=await fetch("hourly_chart_data.json?"+Date.now(),{cache:"no-store"});if(!r.ok)throw Error("Historique horaire indisponible");hourlyChartCache=await r.json();}
  const rows=hourlyChartCache[ticker]||[];if(!rows.length)throw Error("Pas d'historique horaire pour ce titre.");
  const chart=LightweightCharts.createChart(panel,{width:panel.clientWidth,height:520,layout:{background:{color:"#fff"},textColor:"#475467"},grid:{vertLines:{color:"#eef1f5"},horzLines:{color:"#eef1f5"}},rightPriceScale:{borderColor:"#d8dee8"},timeScale:{borderColor:"#d8dee8",timeVisible:true},crosshair:{mode:1}});
  const candles=chart.addCandlestickSeries({upColor:"#16a36a",downColor:"#e05252",borderUpColor:"#16a36a",borderDownColor:"#e05252",wickUpColor:"#16a36a",wickDownColor:"#e05252"});
  const e15=chart.addLineSeries({color:"#1976D2",lineWidth:2,title:"EMA15"}),e30=chart.addLineSeries({color:"#E53935",lineWidth:2,title:"EMA30"});
  const vol=chart.addHistogramSeries({priceFormat:{type:"volume"},priceScaleId:"volume",lastValueVisible:false,priceLineVisible:false});chart.priceScale("volume").applyOptions({visible:true,autoScale:true,borderVisible:true,scaleMargins:{top:.76,bottom:.02}});
  candles.setData(rows.map(r=>({time:r.time,open:r.open,high:r.high,low:r.low,close:r.close})));e15.setData(rows.map(r=>({time:r.time,value:r.ema15})));e30.setData(rows.map(r=>({time:r.time,value:r.ema30})));
  const bb=calcBollinger(rows,20,2);
  const bbUpper=chart.addLineSeries({color:"#8B5CF6",lineWidth:1,lineStyle:2,title:"Bollinger haute"});
  const bbMiddle=chart.addLineSeries({color:"#A78BFA",lineWidth:1,lineStyle:1,title:"Bollinger moyenne"});
  const bbLower=chart.addLineSeries({color:"#8B5CF6",lineWidth:1,lineStyle:2,title:"Bollinger basse"});
  bbUpper.setData(bb.map(v=>({time:v.time,value:v.upper})));
  bbMiddle.setData(bb.map(v=>({time:v.time,value:v.middle})));
  bbLower.setData(bb.map(v=>({time:v.time,value:v.lower})));
  vol.setData(rows.map(r=>({time:r.time,value:r.volume,color:r.close>=r.open?"rgba(22,163,106,.55)":"rgba(224,82,82,.55)"})));
  const heading=panel.closest(".chart-panel")?.querySelector(".chart-heading");const readout=document.createElement("span");readout.className="volume-readout";readout.textContent="Volume : survolez une bougie";if(heading)heading.appendChild(readout);chart.subscribeCrosshairMove(param=>{const bar=param.seriesData&&param.seriesData.get(vol);readout.textContent=bar&&Number.isFinite(bar.value)?"Volume : "+Math.round(bar.value).toLocaleString("fr-FR"):"Volume : survolez une bougie";});
  chart.timeScale().fitContent();new ResizeObserver(()=>chart.applyOptions({width:panel.clientWidth})).observe(panel);
 }catch(e){panel.innerHTML='<div class="chart-error">'+escapeHtml(e.message)+'</div>';}
}
async function loadHourly(){
 try{const r=await fetch("hourly_data.json?"+Date.now(),{cache:"no-store"});if(!r.ok)throw Error(r.status);const j=await r.json();hourlySignals=j.signals||[];$("#hourly-updated").textContent=j.updated?"Dernière mise à jour : "+new Date(j.updated).toLocaleString("fr-FR"):"Données horaires";renderHourly();}
 catch(e){$("#hourly-list").innerHTML='<div class="empty">Données horaires pas encore publiées. Le premier scan doit se terminer dans GitHub Actions.</div>';}
}
document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x===b));$("#daily-view").hidden=b.dataset.mode!=="daily";$("#hourly-view").hidden=b.dataset.mode!=="hourly";if(b.dataset.mode==="hourly")loadHourly();});
$("#hourly-search").addEventListener("input",renderHourly);
