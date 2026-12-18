const $=s=>document.querySelector(s);
let data=[],tab="confirmed";
function render(){
 const q=$("#search").value.trim().toLowerCase();
 const filtered=data.filter(x=>(tab==="all"||(tab==="forming"?x.status==="forming":x.status==="bull"||x.status==="bear"))&&(`${x.name} ${x.ticker}`.toLowerCase().includes(q)));
 $("#bull").textContent=data.filter(x=>x.status==="bull").length;
 $("#bear").textContent=data.filter(x=>x.status==="bear").length;
 $("#forming").textContent=data.filter(x=>x.status==="forming").length;
 $("#list").innerHTML=filtered.length?filtered.map(x=>`<article class="signal"><div><h3>${escapeHtml(x.name||x.ticker)}</h3><p>${escapeHtml(x.ticker||"")} · ${escapeHtml(x.market||"")} · ${escapeHtml(x.date||"")}</p><p>Cours: ${Number(x.close).toFixed(2)} ${x.currency==="USD"?"$":"€"} · EMA15: ${Number(x.ema15).toFixed(2)} · EMA30: ${Number(x.ema30).toFixed(2)}</p></div><span class="badge ${x.status==="bull"?"up":x.status==="bear"?"down":"pending"}">${x.status==="bull"?"Croisement haussier":x.status==="bear"?"Croisement baissier":"EMA proches"}</span></article>`).join(""):'<div class="empty">Aucun signal pour cette sélection.</div>';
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