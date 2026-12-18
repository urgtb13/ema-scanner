const $=s=>document.querySelector(s);
let data=[],tab="confirmed",selectedTicker=null;
function chartSymbol(x){
 const t=String(x.ticker||"").trim();
 if(String(x.market||"").toUpperCase().includes("NASDAQ")) return "NASDAQ:"+t.replace(/\.(O|N)$/i,"");
 return "EURONEXT:"+t.replace(/\.(PA|AS)$/i,"");
}
function mountChart(x){
 const host=document.getElementById("tradingview_"+safeId(x.ticker));
 if(!host||host.dataset.loaded==="1")return;
 host.dataset.loaded="1";
 const config={
  autosize:false,height:1000,width:"100%",symbol:chartSymbol(x),interval:"D",timezone:"Etc/UTC",theme:"light",style:"1",locale:"fr",
  withdateranges:true,hide_side_toolbar:true,allow_symbol_change:false,save_image:false,
  details:false,hotlist:false,calendar:false,hide_volume:false,
  studies:[
   {id:"MAExp@tv-basicstudies",version:"60",inputs:{length:15}},
   {id:"MAExp@tv-basicstudies",version:"60",inputs:{length:30}}
  ]
 };
 const script=document.createElement("script");
 script.type="text/javascript";
 script.src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
 script.async=true;
 script.text=JSON.stringify(config);
 host.appendChild(script);
}
function safeId(s){return String(s||"").replace(/[^a-zA-Z0-9_-]/g,"_");}
function render(){
 const q=$("#search").value.trim().toLowerCase();
 const filtered=data.filter(x=>(tab==="all"||(tab==="forming"?x.status==="forming":x.status==="bull"||x.status==="bear"))&&(`${x.name} ${x.ticker}`.toLowerCase().includes(q)));
 $("#bull").textContent=data.filter(x=>x.status==="bull").length;
 $("#bear").textContent=data.filter(x=>x.status==="bear").length;
 $("#forming").textContent=data.filter(x=>x.status==="forming").length;
 $("#list").innerHTML=filtered.length?filtered.map(x=>`<article class="signal-wrap"><div class="signal"><div class="signal-info"><h3>${escapeHtml(x.name||x.ticker)}</h3><p>${escapeHtml(x.ticker||"")} · ${escapeHtml(x.market||"")} · ${escapeHtml(x.date||"")}</p><p>Cours: ${Number(x.close).toFixed(2)} ${x.currency==="USD"?"$":"€"} · EMA15: ${Number(x.ema15).toFixed(2)} · EMA30: ${Number(x.ema30).toFixed(2)}</p></div><div class="signal-actions"><span class="badge ${x.status==="bull"?"up":x.status==="bear"?"down":"pending"}">${x.status==="bull"?"Croisement haussier":x.status==="bear"?"Croisement baissier":"EMA proches"}</span><button class="chart-toggle" data-ticker="${escapeHtml(x.ticker)}" aria-expanded="${selectedTicker===x.ticker}">${selectedTicker===x.ticker?"Fermer le graphique":"Voir le graphique"}</button></div></div>${selectedTicker===x.ticker?`<section class="chart-panel"><div class="chart-heading"><strong>${escapeHtml(x.name||x.ticker)} · Graphique TradingView</strong><span>EMA 15 et EMA 30 activées</span></div><div class="tradingview-widget-container" id="tradingview_${safeId(x.ticker)}"><div class="tradingview-widget-container__widget"></div></div><p class="chart-note">Les deux courbes affichées sont les moyennes mobiles exponentielles EMA15 et EMA30. Les données peuvent être différées selon la place de cotation.</p></section>`:""}</article>`).join(""):'<div class="empty">Aucun signal pour cette sélection.</div>';
 document.querySelectorAll(".chart-toggle").forEach(b=>b.onclick=()=>{selectedTicker=selectedTicker===b.dataset.ticker?null:b.dataset.ticker;render();if(selectedTicker){const x=data.find(y=>y.ticker===selectedTicker);if(x)mountChart(x);}});
 if(selectedTicker){const x=data.find(y=>y.ticker===selectedTicker);if(x)mountChart(x);}
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
document.querySelectorAll(".tabs button").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll(".tabs button").forEach(x=>x.classList.toggle("active",x===b));render();});
$("#search").oninput=render;
async function load(){
 $("#list").innerHTML='<div class="empty">Chargement du scan…</div>';
 try{const r=await fetch("data.json?"+Date.now(),{cache:"no-store"});if(!r.ok)throw Error(r.status);
 const json=await r.json();data=json.signals||[];
 $("#updated").textContent=json.updated?"Dernier scan : "+new Date(json.updated).toLocaleString("fr-FR"):"Scan non daté";render();
 }catch(e){$("#list").innerHTML='<div class="empty">data.json indisponible : vérifiez le dernier lancement du workflow GitHub Actions.</div>';}
}
$("#refresh").onclick=load;
if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js");
load();