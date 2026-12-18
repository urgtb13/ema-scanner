const $=s=>document.querySelector(s);
let data=[],tab="confirmed",selectedTicker=null;
function chartSymbol(x){
 const t=String(x.ticker||"").trim();
 if(/\.(PA|AS)$/i.test(t)) return "EURONEXT:"+t.replace(/\.(PA|AS)$/i,"");
 return t;
}
function chartUrl(x){
 const p=new URLSearchParams({symbol:chartSymbol(x),interval:"D",hidesidetoolbar:"0",symboledit:"0",saveimage:"0",toolbarbg:"f1f3f6",theme:"light",style:"1",timezone:"Etc/UTC",withdateranges:"1",hideideas:"1",locale:"fr"});
 return "https://www.tradingview.com/widgetembed/?"+p.toString();
}
function render(){
 const q=$("#search").value.trim().toLowerCase();
 const filtered=data.filter(x=>(tab==="all"||(tab==="forming"?x.status==="forming":x.status==="bull"||x.status==="bear"))&&(`${x.name} ${x.ticker}`.toLowerCase().includes(q)));
 $("#bull").textContent=data.filter(x=>x.status==="bull").length;
 $("#bear").textContent=data.filter(x=>x.status==="bear").length;
 $("#forming").textContent=data.filter(x=>x.status==="forming").length;
 $("#list").innerHTML=filtered.length?filtered.map((x,i)=>`<article class="signal-wrap"><div class="signal"><div class="signal-info"><h3>${escapeHtml(x.name||x.ticker)}</h3><p>${escapeHtml(x.ticker||"")} · ${escapeHtml(x.market||"")} · ${escapeHtml(x.date||"")}</p><p>Cours: ${Number(x.close).toFixed(2)} ${x.currency==="USD"?"$":"€"} · EMA15: ${Number(x.ema15).toFixed(2)} · EMA30: ${Number(x.ema30).toFixed(2)}</p></div><div class="signal-actions"><span class="badge ${x.status==="bull"?"up":x.status==="bear"?"down":"pending"}">${x.status==="bull"?"Croisement haussier":x.status==="bear"?"Croisement baissier":"EMA proches"}</span><button class="chart-toggle" data-ticker="${escapeHtml(x.ticker)}" aria-expanded="${selectedTicker===x.ticker}">${selectedTicker===x.ticker?"Fermer le graphique":"Voir le graphique"}</button></div></div>${selectedTicker===x.ticker?`<section class="chart-panel"><div class="chart-heading"><strong>${escapeHtml(x.name||x.ticker)} · Graphique TradingView</strong><span>Données fournies par TradingView</span></div><iframe class="tradingview-chart" src="${chartUrl(x)}" title="Graphique de ${escapeHtml(x.name||x.ticker)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe><p class="chart-note">Le graphique s’ouvre ici, sans copier le ticker. Les données peuvent être différées selon la place de cotation et votre accès TradingView.</p></section>`:""}</article>`).join(""):'<div class="empty">Aucun signal pour cette sélection.</div>';
 document.querySelectorAll(".chart-toggle").forEach(b=>b.onclick=()=>{selectedTicker=selectedTicker===b.dataset.ticker?null:b.dataset.ticker;render();});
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