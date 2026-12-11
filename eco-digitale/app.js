"use strict";
/* Economia digitale: paniere di quiz, domande aperte, mappe e podcast.
   Tutto resta sul telefono (localStorage); backup con Esporta/Importa. */

const VERSIONE = "2026-12-10";
const INTERVALLI = [1, 3, 7, 14, 30];
const CONF = [{v:1,l:"Tiro a indovinare"},{v:2,l:"Abbastanza sicuro"},{v:3,l:"Sicuro"}];
const LS = "paniere-eco-v1", LS_UI = "eco-ui-v1", LS_POD = "eco-podcast-v1";
const AUDIO_CACHE = "eco-audio-v1";
const S = {bank:null, prog:{}, sessioni:[], aperte:[], ultimoBackup:null, tab:"oggi", mapMod:0, recall:false};

/* ---------- utilità ---------- */
const $ = s => document.querySelector(s);
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function oggi(d = new Date()){const z=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())}
function piuGiorni(n){const d=new Date();d.setDate(d.getDate()+n);return oggi(d)}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
const pct = (a,b) => b ? Math.round(100*a/b) : 0;
function fmtData(ts){try{return new Date(ts).toLocaleDateString("it-IT",{day:"numeric",month:"short"})}catch(e){return ""}}
function mmss(s){s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=String(s%60).padStart(2,"0");return h?`${h}:${String(m).padStart(2,"0")}:${x}`:`${m}:${x}`}
let toastT;
function toast(msg){const t=$("#toast");t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,3800)}
const lsGet = (k, d) => {try{const v=JSON.parse(localStorage.getItem(k)||"null");return v??d}catch(e){return d}};
const lsSet = (k, v) => {try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}};
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/* ---------- archivio ---------- */
function salva(){
  const ok = lsSet(LS, {prog:S.prog, sessioni:S.sessioni, aperte:S.aperte, ultimoBackup:S.ultimoBackup});
  if(!ok) toast("Non riesco a salvare sul telefono: fai un backup da Oggi → Backup.");
}
function carica(){
  const j = lsGet(LS, null);
  if(j){S.prog=j.prog||{};S.sessioni=j.sessioni||[];S.aperte=j.aperte||[];S.ultimoBackup=j.ultimoBackup||null}
  const u = lsGet(LS_UI, {});
  if(u.tab) S.tab = u.tab;
}
const salvaUI = () => lsSet(LS_UI, {tab:S.tab});

function unisci(dati){
  let nuove=0, agg=0;
  for(const [k,v] of Object.entries(dati.prog||{})){
    if(!v || !v.qid) continue;
    if(!S.prog[k]){S.prog[k]=v;nuove++}
    else if((v.ts||0) > (S.prog[k].ts||0)){S.prog[k]=v;agg++}
  }
  const ids = new Set(S.sessioni.map(x=>x.id));
  (dati.sessioni||[]).forEach(x=>{if(x&&x.id&&!ids.has(x.id)){S.sessioni.push(x);ids.add(x.id)}});
  S.sessioni.sort((a,b)=>(a.ts||0)-(b.ts||0));
  const aid = new Set(S.aperte.map(x=>x.id));
  (dati.aperte||[]).forEach(x=>{if(x&&x.id&&!aid.has(x.id)){S.aperte.push(x);aid.add(x.id)}});
  S.aperte.sort((a,b)=>(a.ts||0)-(b.ts||0));
  salva();
  return {nuove, agg};
}
async function esporta(){
  const dati = {app:"paniere-eco", versione:1, esportato:new Date().toISOString(), prog:S.prog, sessioni:S.sessioni, aperte:S.aperte};
  const nome = `paniere-backup-${oggi()}.json`;
  const blob = new Blob([JSON.stringify(dati)], {type:"application/json"});
  let fatto = false;
  try{
    const file = new File([blob], nome, {type:"application/json"});
    if(navigator.canShare && navigator.canShare({files:[file]})){
      await navigator.share({files:[file], title:"Backup paniere"});
      fatto = true;
    }
  }catch(e){ if(e && e.name === "AbortError") return; }
  if(!fatto){
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
  }
  S.ultimoBackup = Date.now(); salva(); render();
  toast("Backup creato. Su iPhone scegli \"Salva su File\".");
}
function importa(file){
  const r = new FileReader();
  r.onload = () => {
    try{
      const d = JSON.parse(r.result);
      if(!d || typeof d !== "object" || !d.prog) throw new Error("formato");
      const {nuove, agg} = unisci(d);
      render();
      toast(`Importati: ${nuove} risposte nuove, ${agg} aggiornate.`);
    }catch(e){ toast("Questo file non è un backup del paniere."); }
  };
  r.readAsText(file);
}

/* ---------- dati derivati ---------- */
let INDICE = {};
const tutte = () => S.bank.moduli.flatMap(m => m.domande.concat(m.test).map(q => ({...q, m:m.id})));
function domandePill(pid){const m=S.bank.moduli.find(m=>m.pillole.some(p=>p.id===pid));return m.domande.filter(q=>q.p===pid).map(q=>({...q,m:m.id}))}
function statoPill(pid){
  const qs=domandePill(pid);let viste=0,solide=0,dovute=0,n=0,ok=0;const t=oggi();
  qs.forEach(q=>{const r=S.prog[q.id];if(!r)return;viste++;n+=r.n;ok+=r.ok;if(r.box>=3)solide++;if(r.due<=t)dovute++});
  let st="new",lab="Da iniziare";
  if(viste){if(dovute){st="due";lab="Da ripassare"}else if(solide/qs.length>=.8){st="ok";lab="Solida"}else{st="prog";lab="In corso"}}
  return {tot:qs.length,viste,solide,dovute,n,ok,acc:pct(ok,n),st,lab};
}
function statoMod(m){
  const qs=m.domande.concat(m.test);let viste=0,solide=0,n=0,ok=0;
  qs.forEach(q=>{const r=S.prog[q.id];if(r){viste++;n+=r.n;ok+=r.ok;if(r.box>=3)solide++}});
  const test=S.sessioni.filter(s=>s.tipo==="modulo"&&s.ref===m.id);
  return {tot:qs.length,viste,solide,acc:pct(ok,n),n,ultimoTest:test[test.length-1]};
}
const dovute = () => {const t=oggi();return Object.values(S.prog).filter(r=>r.due<=t&&INDICE[r.qid])};
function calibrazione(){
  const c={1:[0,0],2:[0,0],3:[0,0]};
  S.sessioni.forEach(s=>(s.dettagli||[]).forEach(d=>{if(c[d.c]){c[d.c][1]++;if(d.ok)c[d.c][0]++}}));
  return c;
}
function registra(q,ok,conf){
  const r=S.prog[q.id]||{qid:q.id,p:q.p,m:q.m,box:0,n:0,ok:0};
  r.n++;if(ok)r.ok++;
  if(ok&&conf>=2)r.box=Math.min(r.box+1,5);else if(ok)r.box=Math.max(r.box,1);else r.box=1;
  r.due=piuGiorni(INTERVALLI[r.box-1]);r.last=ok;r.conf=conf;r.ts=Date.now();r.data=oggi();
  S.prog[q.id]=r;salva();
}

/* ---------- viste ---------- */
function render(){
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("on",b.dataset.tab===S.tab));
  if(!S.bank) return;
  const v={oggi:vOggi,quiz:vQuiz,podcast:vPodcast,aperte:vAperte,mappe:vMappe}[S.tab]||vOggi;
  $("#app").innerHTML = v() + `<p class="foot">Versione ${VERSIONE} · i progressi restano su questo telefono</p>`;
  if(S.tab==="podcast") podDopoRender();
}
function bannerInstalla(){
  if(standalone()) return "";
  if(isIOS()) return `<p class="banner info">Per usarla come un'app: tocca <b>Condividi</b> in Safari, poi <b>Aggiungi alla schermata Home</b>. Da lì si apre a tutto schermo e funziona anche offline.</p>`;
  return "";
}
function vOggi(){
  const d=dovute();const t=new Date();const weekend=t.getDay()===0||t.getDay()===6;
  const prossima=S.bank.moduli.flatMap(m=>m.pillole).find(p=>statoPill(p.id).st==="new");
  const cal=calibrazione();
  const deboli=S.bank.moduli.flatMap(m=>m.pillole.map(p=>({p,s:statoPill(p.id)}))).filter(x=>x.s.n>=4).sort((a,b)=>a.s.acc-b.s.acc).slice(0,4).filter(x=>x.s.acc<85);
  const sess=S.sessioni.slice(-5).reverse();
  const giorniBackup = S.ultimoBackup ? Math.floor((Date.now()-S.ultimoBackup)/864e5) : null;
  return `
  <p class="eyebrow">Economia della trasformazione digitale e dell'IA · appello di gennaio</p>
  <h1 style="margin-top:6px">Il tuo paniere</h1>
  ${bannerInstalla()?`<div class="section" style="margin-top:16px">${bannerInstalla()}</div>`:""}
  <div class="section">
    <div class="today">
      <div><div class="big num">${d.length}</div><p>${d.length===1?"domanda da ripassare oggi":"domande da ripassare oggi"}</p></div>
      ${d.length?`<button class="btn" id="go-ripasso">Ripasso (${Math.min(d.length,20)})</button>`:""}
    </div>
    ${!d.length?`<p class="muted">${Object.keys(S.prog).length?"Nessun ripasso in scadenza.":"Il ripasso si riempie da solo man mano che rispondi: le domande tornano dopo 1, 3, 7, 14 e 30 giorni, prima se sbagli."} ${prossima?`Prossima pillola da fare: <span class="code">${prossima.id}</span> ${esc(prossima.titolo)}.`:""}</p>`:""}
  </div>
  ${cardContinua()}
  ${weekend?`<div class="section"><h2>Ripasso del weekend</h2><div class="card stack">
    <div class="row"><span class="chip st-prog">50'</span><span>Ripasso in scadenza, poi le sbagliate dei moduli fatti in settimana</span></div>
    <div class="row"><span class="chip st-prog">50'</span><span>Due domande aperte scritte a tempo (scheda Aperte)</span></div>
    <div class="row"><span class="chip st-prog">50'</span><span>Mappa in modalità richiamo, poi test del modulo più recente</span></div>
    <p class="muted small-t">Fai 10 minuti di pausa tra un blocco e l'altro.</p></div></div>`:""}
  <div class="section"><h2>Moduli</h2>
    ${S.bank.moduli.map(m=>{const s=statoMod(m);return `<div class="card stack">
      <div class="row"><span class="code">${m.id}</span><h3 style="flex:1;min-width:0">${esc(m.titolo)}</h3></div>
      <div class="bar" title="Domande consolidate e viste"><i style="width:${pct(s.solide,s.tot)}%;background:var(--ok)"></i><i style="width:${pct(s.viste-s.solide,s.tot)}%;background:var(--accent)"></i></div>
      <div class="row muted num" style="font-size:.84rem;gap:6px"><span>${s.solide}/${s.tot} consolidate</span><span>·</span><span>${s.viste} viste</span><span>·</span><span>${s.n?s.acc+"% corrette":"nessuna risposta"}</span>${s.ultimoTest?`<span>·</span><span>ultimo test ${pct(s.ultimoTest.corrette,s.ultimoTest.n)}%</span>`:""}</div>
    </div>`}).join("")}
  </div>
  <div class="section"><h2>Da rinforzare</h2>
    ${deboli.length?`<div class="card">${deboli.map(x=>`<div class="pill"><span class="code">${x.p.id}</span><div class="t"><b>${esc(x.p.titolo)}</b><span class="num">${x.s.acc}% corrette su ${x.s.n} risposte</span></div><button class="btn small" data-pill="${x.p.id}">Quiz</button></div>`).join("")}</div>`
    :`<p class="empty">Le pillole con meno risposte corrette compariranno qui dopo qualche quiz.</p>`}
  </div>
  <div class="section"><h2>Quanto ti fidi delle tue risposte</h2>
    <div class="card stack">
      ${[3,2,1].map(c=>{const [ok,n]=cal[c];return `<div class="cal"><span>${CONF[c-1].l}</span><div class="bar"><i style="width:${pct(ok,n)}%;background:${c===3?"var(--accent)":c===2?"var(--ok)":"var(--due)"}"></i></div><span class="num">${n?pct(ok,n)+"%":"–"}</span></div>`}).join("")}
      <p class="muted small-t">${testoCal(cal)}</p>
    </div>
  </div>
  <div class="section"><h2>Ultime sessioni</h2>
    ${sess.length?`<div class="card">${sess.map(s=>`<div class="pill"><span class="chip ${s.tipo==="modulo"?"st-due":"st-prog"}">${{pillola:"Pillola",modulo:"Test",ripasso:"Ripasso",errori:"Errori"}[s.tipo]||esc(s.tipo)}</span><div class="t"><b>${esc(s.titolo||s.ref)}</b><span>${fmtData(s.ts)}</span></div><span class="num">${s.corrette}/${s.n}</span></div>`).join("")}</div>`:`<p class="empty">Nessuna sessione ancora. Parti da un quiz di pillola nella scheda Quiz.</p>`}
  </div>
  <div class="section"><h2>Backup dei progressi</h2>
    <div class="card stack">
      <p class="small-t">I progressi sono salvati solo su questo telefono. Esporta un backup ogni tanto e salvalo su File o iCloud: se cambi telefono o cancelli l'app, lo reimporti da qui.</p>
      ${giorniBackup===null?`<p class="banner">Non hai ancora fatto un backup.</p>`:giorniBackup>=14?`<p class="banner">Ultimo backup ${giorniBackup} giorni fa.</p>`:`<p class="muted small-t">Ultimo backup: ${fmtData(S.ultimoBackup)}.</p>`}
      <div class="row"><button class="btn primary" id="esporta">Esporta backup</button><button class="btn" id="importa">Importa backup</button></div>
    </div>
  </div>`;
}
function testoCal(c){
  const [o3,n3]=c[3],[o1,n1]=c[1];
  if(n3+n1<8)return "Prima di ogni risposta indichi quanto sei sicuro. Con una decina di risposte vedrai se la tua sensazione di preparazione è affidabile.";
  const a3=pct(o3,n3),a1=pct(o1,n1);const t=[];
  if(n3>=5&&a3<85)t.push(`Quando ti dici sicuro sbagli ancora il ${100-a3}% delle volte: su quegli argomenti la preparazione è più fragile di come la senti.`);
  if(n1>=5&&a1>=60)t.push(`Quando tiri a indovinare rispondi giusto il ${a1}% delle volte: sai più di quanto pensi.`);
  return t.join(" ")||"La tua sicurezza corrisponde abbastanza bene ai risultati.";
}
function vQuiz(){
  return `<p class="eyebrow">Quiz a risposta multipla</p><h1 style="margin-top:6px">Pillole e moduli</h1>
  <p class="muted" style="margin-top:10px">Quiz di pillola: correzione subito dopo ogni risposta. Test di modulo: correzione solo alla fine.</p>
  ${S.bank.moduli.map(m=>{const sbagliate=m.domande.concat(m.test).filter(q=>S.prog[q.id]&&S.prog[q.id].last===false).length;return `<div class="section"><div class="card mod">
    <div class="row"><span class="code">${m.id}</span><h2 style="flex:1;min-width:0">${esc(m.titolo)}</h2></div>
    <div>${m.pillole.map(p=>{const s=statoPill(p.id);return `<div class="pill"><span class="code">${p.id}</span><div class="t"><b>${esc(p.titolo)}</b><span class="num">${s.tot} domande${s.viste?` · ${s.viste} viste · ${s.acc}% corrette`:""}</span></div><div class="row" style="gap:6px;justify-content:flex-end"><span class="chip st-${s.st}">${s.lab}</span><button class="btn small" data-pill="${p.id}">Quiz</button></div></div>`}).join("")}</div>
    <div class="mod-actions"><button class="btn primary" data-test="${m.id}">Test di modulo (${m.test.length+8})</button>${sbagliate?`<button class="btn" data-errori="${m.id}">Solo le sbagliate (${sbagliate})</button>`:""}</div>
  </div></div>`}).join("")}`;
}
function vAperte(){
  return `<p class="eyebrow">Allenamento all'esame</p><h1 style="margin-top:6px">Domande aperte</h1>
  <p class="muted" style="margin-top:10px">L'esame è a domande aperte: scrivi la risposta senza materiale, poi spunta i punti chiave che hai coperto. Con "Copia per Claude" puoi incollarla in una chat e fartela correggere.</p>
  ${S.bank.moduli.map(m=>`<div class="section"><div class="row"><span class="code">${m.id}</span><h2>${esc(m.titolo)}</h2></div><div class="card">${m.aperte.map(a=>{const t=S.aperte.filter(x=>x.qid===a.id);const u=t[t.length-1];return `<div class="pill"><span class="chip ${u?(u.punti/u.tot>=.75?"st-ok":"st-due"):"st-new"}">${u?pct(u.punti,u.tot)+"%":"nuova"}</span><div class="t"><b>${esc(a.q)}</b><span>${a.min}' consigliati · ${a.punti.length} punti chiave${t.length?` · ${t.length} ${t.length===1?"tentativo":"tentativi"}`:""}</span></div><button class="btn small" data-aperta="${a.id}">Scrivi</button></div>`}).join("")}</div></div>`).join("")}`;
}
function vMappe(){
  const m=S.bank.moduli[S.mapMod];const mp=m.mappa;
  return `<p class="eyebrow">Struttura della materia</p><h1 style="margin-top:6px">Mappe concettuali</h1>
  <div class="section">
    <div class="seg" role="tablist">${S.bank.moduli.map((x,i)=>`<button role="tab" aria-selected="${i===S.mapMod}" class="${i===S.mapMod?"on":""}" data-map="${i}">${x.id}</button>`).join("")}</div>
    <div class="row"><h2 style="flex:1;min-width:0">${esc(mp.titolo)}</h2><button class="btn small" id="recall" aria-pressed="${S.recall}">${S.recall?"Mostra tutto":"Modalità richiamo"}</button></div>
    <p class="muted small-t">${S.recall?"Prova a dire a voce il contenuto di ogni nodo, poi toccalo per controllare.":"Usa la modalità richiamo per ricostruire la mappa a memoria prima di guardarla."}</p>
  </div>
  <div class="section"><div class="map ${S.recall?"recall":""}">
    ${mp.rami.map(r=>{const s=statoPill(r.p);return `<div class="branch"><div class="row"><span class="code">${r.p}</span><h3 style="flex:1;min-width:0">${esc(r.nome)}</h3><span class="chip st-${s.st}">${s.lab}</span></div>
      <div class="nodes">${r.nodi.map(n=>`<button class="node" type="button"><b>${esc(n.t)}</b><span>${esc(n.d)}</span></button>`).join("")}</div></div>`}).join("")}
  </div></div>
  <div class="section"><h2>Collegamenti da saper fare</h2><div class="card"><ul class="links">${mp.collegamenti.map(c=>`<li>${esc(c)}</li>`).join("")}</ul></div></div>`;
}

/* ---------- motore quiz ---------- */
let Q = null;
function apriOverlay(){$("#quiz").hidden=false;document.body.style.overflow="hidden"}
function chiudiOverlay(){$("#quiz").hidden=true;document.body.style.overflow=""}
function avviaQuiz(tipo,ref,titolo,domande){
  domande = domande.filter(Boolean);
  if(!domande.length) return;
  Q={tipo,ref,titolo,immediata:tipo!=="modulo",items:domande.map(q=>({q,ord:shuffle([0,1,2,3]),scelta:null,conf:null,fatto:false})),i:0,t0:Date.now()};
  apriOverlay();rQuiz();
}
function chiudiQuiz(){chiudiOverlay();Q=null;render()}
function rQuiz(){
  const el=$("#quiz");
  if(Q.i>=Q.items.length)return rFine();
  const it=Q.items[Q.i],q=it.q;const L="ABCD";
  const corretta=it.ord.indexOf(0);
  el.innerHTML=`<div class="wrap">
    <div class="qtop"><span class="code">${esc(q.p)}</span><span class="eyebrow" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(Q.titolo)}</span><span class="spacer"></span><span class="num muted">${Q.i+1}/${Q.items.length}</span><button class="btn small" id="q-esci" aria-label="Chiudi il quiz">Esci</button></div>
    <div class="progress"><i style="width:${pct(Q.i,Q.items.length)}%"></i></div>
    <p class="qtext">${esc(q.q)}</p>
    <div class="opts">${it.ord.map((o,k)=>{let c="opt";if(it.fatto&&Q.immediata){if(k===corretta)c+=" right";else if(k===it.scelta)c+=" wrong"}else if(k===it.scelta)c+=" sel";
      return `<button class="${c}" data-opt="${k}" ${it.fatto?"disabled":""}><span class="k">${L[k]}</span><span>${esc(q.o[o])}</span></button>`}).join("")}</div>
    ${!it.fatto?`<div class="conf"><p class="eyebrow" style="margin:0 0 8px">Quanto sei sicuro?</p><div class="row">${CONF.map(c=>`<button class="chip ${it.conf===c.v?"on":""}" data-conf="${c.v}">${c.l}</button>`).join("")}</div></div>`:""}
    ${it.fatto&&Q.immediata?`<div class="fb ${it.scelta===corretta?"ok":"ko"}"><strong>${it.scelta===corretta?"Corretta":"Non corretta: la risposta giusta è "+L[corretta]}</strong>${esc(q.s)}<br><span class="ref">${esc(q.r)}</span></div>`:""}
    <div class="qfoot">${!it.fatto?`<button class="btn primary" id="q-ok" ${it.scelta===null||!it.conf?"disabled":""}>${Q.immediata?"Verifica":"Conferma"}</button>`:`<button class="btn primary" id="q-next">${Q.i+1<Q.items.length?"Avanti":"Vedi il risultato"}</button>`}</div>
  </div>`;
  el.scrollTop=0;
}
function conferma(){
  const it=Q.items[Q.i];if(it.scelta===null||!it.conf)return;
  it.fatto=true;it.ok=it.ord[it.scelta]===0;registra(it.q,it.ok,it.conf);
  if(Q.immediata)rQuiz();else{Q.i++;rQuiz()}
}
function rFine(){
  const n=Q.items.length,ok=Q.items.filter(x=>x.ok).length;
  if(!Q.salvata){Q.salvata=true;const id="s"+Date.now();S.sessioni.push({id,tipo:Q.tipo,ref:Q.ref,titolo:Q.titolo,n,corrette:ok,ts:Date.now(),data:oggi(),durataSec:Math.round((Date.now()-Q.t0)/1000),dettagli:Q.items.map(x=>({q:x.q.id,ok:x.ok,c:x.conf}))});salva()}
  const err=Q.items.filter(x=>!x.ok);
  const lista=(Q.immediata?err:Q.items);
  $("#quiz").innerHTML=`<div class="wrap stack">
    <div class="qtop"><span class="eyebrow">${esc(Q.titolo)}</span><span class="spacer"></span><button class="btn small" id="q-esci">Chiudi</button></div>
    <h1 class="num" style="font-size:2.6rem;margin-top:12px">${ok}/${n}</h1>
    <p class="muted">${pct(ok,n)}% corrette. ${err.length?"Le domande sbagliate torneranno nel ripasso di domani.":"Nessun errore: queste domande torneranno tra qualche giorno."}</p>
    <div class="row">${err.length?`<button class="btn primary" id="q-rifai">Rifai le ${err.length} sbagliate</button>`:""}<button class="btn" id="q-esci2">Torna al paniere</button></div>
    ${lista.length?`<h2 style="margin-top:16px">${Q.immediata?"Da rivedere":"Correzione"}</h2><div class="review">${lista.map(x=>`<div class="item ${x.ok?"ok":"ko"}"><p style="margin:0 0 4px;font-weight:600">${esc(x.q.q)}</p>
      ${x.ok?"":`<p style="color:var(--bad)">Tua risposta: ${esc(x.q.o[x.ord[x.scelta]])}</p>`}
      <p style="color:var(--ok)">Corretta: ${esc(x.q.o[0])}</p><p style="margin-top:4px" class="muted">${esc(x.q.s)} <span class="ref">${esc(x.q.r)}</span></p></div>`).join("")}</div>`:""}
  </div>`;
  $("#quiz").scrollTop=0;
  Q.err=err.map(x=>x.q);
}

/* ---------- domande aperte ---------- */
let A = null;
function apriAperta(id){
  const m=S.bank.moduli.find(m=>m.aperte.some(a=>a.id===id));const a=m.aperte.find(a=>a.id===id);
  A={a,m,fase:"scrivi",t0:Date.now(),testo:lsGet("eco-bozza-"+id,"")||""};
  apriOverlay();rAperta();
}
function rAperta(){
  const {a,m}=A;const prec=S.aperte.filter(x=>x.qid===a.id);
  $("#quiz").innerHTML=`<div class="wrap stack">
    <div class="qtop"><span class="code">${m.id}</span><span class="eyebrow">Domanda aperta · ${a.min}' consigliati</span><span class="spacer"></span><button class="btn small" id="a-esci">Esci</button></div>
    <p class="qtext" style="margin-bottom:4px">${esc(a.q)}</p>
    ${A.fase==="scrivi"?`
      <label for="a-testo" class="muted small-t">Scrivi come all'esame: definizioni, articolazione, esempio, collegamenti. Niente appunti. La bozza si salva da sola.</label>
      <textarea id="a-testo" placeholder="La tua risposta…">${esc(A.testo)}</textarea>
      <div class="qfoot"><button class="btn primary" id="a-fine">Ho finito: mostra i punti chiave</button></div>
      ${prec.length?`<p class="muted small-t">Tentativi precedenti: ${prec.map(x=>pct(x.punti,x.tot)+"% ("+fmtData(x.ts)+")").join(", ")}</p>`:""}`
    :`<div class="card"><p class="eyebrow" style="margin:0 0 6px">La tua risposta</p><p style="white-space:pre-wrap">${esc(A.testo)||"<em>vuota</em>"}</p></div>
      <div class="card"><p class="eyebrow" style="margin:0 0 6px">Spunta i punti che hai coperto in modo corretto</p>
      ${a.punti.map((p,i)=>`<label class="check"><input type="checkbox" data-pk="${i}"><span>${esc(p)}</span></label>`).join("")}
      <p class="ref">Fonte: ${esc(a.r)}</p></div>
      <div class="qfoot"><button class="btn" id="a-copia">Copia per Claude</button><button class="btn" id="a-indietro">Torna al testo</button><button class="btn primary" id="a-salva">Salva valutazione</button></div>`}
  </div>`;
  $("#quiz").scrollTop=0;
}
function salvaAperta(){
  const spunte=[...document.querySelectorAll("[data-pk]")].filter(x=>x.checked).map(x=>+x.dataset.pk);
  const id="a"+Date.now();
  S.aperte.push({id,qid:A.a.id,m:A.m.id,domanda:A.a.q,testo:A.testo,punti:spunte.length,tot:A.a.punti.length,coperti:spunte,durataSec:Math.round((Date.now()-A.t0)/1000),ts:Date.now(),data:oggi()});
  try{localStorage.removeItem("eco-bozza-"+A.a.id)}catch(e){}
  salva();A=null;chiudiOverlay();S.tab="aperte";render();toast("Valutazione salvata.");
}
async function copiaPerClaude(){
  const t=`Correggi la mia risposta come farebbe il docente all'esame di Economia della trasformazione digitale e dell'IA (Prof. Fusillo). Dimmi cosa manca, cosa è impreciso e un voto indicativo.\n\nDomanda: ${A.a.q}\n\nLa mia risposta:\n${A.testo||"(vuota)"}\n\nPunti chiave attesi:\n${A.a.punti.map(p=>"- "+p).join("\n")}`;
  try{await navigator.clipboard.writeText(t);toast("Copiato: incollalo in una chat con Claude.")}
  catch(e){toast("Non riesco a copiare: seleziona il testo a mano.")}
}

/* ================= PODCAST ================= */
const P = {dati:null, ep:0, info:{}, offline:{}, scarico:{}, mode:"mp3", line:-1, stato:"fermo", rate:1, pos:{}, aperto:false};
const AU = new Audio(); AU.preload = "metadata";
const ICON = {play:'<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>', pause:'<svg viewBox="0 0 24 24"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>'};
const NOMI = {S:"Sara", M:"Marco"};
const parole = t => t.split(/\s+/).length;
const stimaSec = e => e.r.reduce((a,r)=>a+parole(r[2]),0)/150*60;
const epCorr = () => P.dati.episodi[P.ep];
const urlMp3 = e => `audio/${e.id}.mp3`;

async function podInit(){
  try{P.dati = await (await fetch("podcast.json")).json()}catch(e){P.dati=null;return}
  const s = lsGet(LS_POD, {});
  P.ep = Math.min(Math.max(s.ep|0,0), P.dati.episodi.length-1); P.pos = s.pos||{}; P.rate = +s.rate||1;
  P.aperto = !!s.aperto;
  $("#pl-rate").value = String(P.rate);
  await Promise.all(P.dati.episodi.map(async e=>{
    try{const r=await fetch(`audio/${e.id}.json`,{cache:"no-cache"});if(r.ok){const j=await r.json();if(j&&Array.isArray(j.t))P.info[e.id]=j}}catch(err){}
  }));
  await podControllaOffline();
  if(P.aperto) caricaEpisodio(P.ep, false);
  aggiornaPlayer();
  if(S.tab==="podcast"||S.tab==="oggi") render();
}
const podSalva = () => lsSet(LS_POD, {ep:P.ep, pos:P.pos, rate:P.rate, aperto:P.aperto});
async function podControllaOffline(){
  if(!("caches" in window)) return;
  try{const c=await caches.open(AUDIO_CACHE);for(const e of P.dati.episodi){P.offline[e.id]=!!(await c.match(urlMp3(e)))}}catch(e){}
}
function modoEp(e){return P.info[e.id] ? "mp3" : "voce"}
function durataEp(e){return P.info[e.id]?.durata || stimaSec(e)}
function lineaAlTempo(e,t){const a=P.info[e.id]?.t;if(!a)return -1;let lo=0,hi=a.length-1,r=0;while(lo<=hi){const m=(lo+hi)>>1;if(a[m]<=t+0.05){r=m;lo=m+1}else hi=m-1}return r}
function capitoloDi(e,i){const c=i>=0?e.r[i][1]:e.cap[0][0];return e.cap.find(x=>x[0]===c)||e.cap[0]}

function cardContinua(){
  if(!P.dati) return "";
  const e=epCorr(), pos=P.pos[e.id]||0, dur=durataEp(e);
  const iniziato = pos>5;
  return `<div class="section"><div class="card cont"><div class="disc"><svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0-9 9v5a3 3 0 0 0 3 3h1v-7H5v-1a7 7 0 0 1 14 0v1h-2v7h1a3 3 0 0 0 3-3v-5a9 9 0 0 0-9-9z"/></svg></div>
    <div style="min-width:0"><b style="display:block">${iniziato?"Continua il podcast":"Podcast del corso"}</b><span class="muted small-t">${esc(e.mod)} · ${esc(e.titolo)}${iniziato?` · ${mmss(pos)} di ${mmss(dur)}`:""}</span></div>
    <button class="btn small" id="go-podcast">${iniziato?"Riprendi":"Ascolta"}</button></div></div>`;
}

function vPodcast(){
  if(!P.dati) return `<p class="eyebrow">Podcast</p><h1 style="margin-top:6px">Podcast non disponibile</h1><p class="muted" style="margin-top:10px">Non riesco a leggere gli episodi. Collegati a internet e riapri l'app.</p>`;
  const e=epCorr();const modo=modoEp(e);
  const nessunMp3 = !Object.keys(P.info).length;
  return `<p class="eyebrow">Sara e Marco riassumono i moduli</p><h1 style="margin-top:6px">Podcast</h1>
  ${nessunMp3?`<p class="banner" style="margin-top:14px">Gli MP3 non sono ancora pronti, quindi per ora legge la voce dell'iPhone e l'audio si ferma se blocchi lo schermo. Quando GitHub avrà finito di crearli (qualche minuto dopo il caricamento) basta riaprire l'app.</p>`:""}
  <div class="section"><div class="eps">${P.dati.episodi.map((x,i)=>{const pos=P.pos[x.id]||0,dur=durataEp(x);return `<button class="ep" data-ep="${i}" aria-pressed="${i===P.ep}">
    <span class="n">${i+1}</span><span class="t"><b>${esc(x.titolo)}</b><span>${esc(x.mod)} · ${P.info[x.id]?"":"circa "}${Math.round(dur/60)} min${P.offline[x.id]?" · offline":""}</span>
    <span class="bar"><i style="width:${Math.min(100,pct(pos,dur))}%;background:var(--accent)"></i></span></span></button>`}).join("")}</div></div>
  <div class="section">
    <div class="row"><span class="code">${esc(e.mod)}</span><h2 style="flex:1;min-width:0">${esc(e.titolo)}</h2></div>
    <div class="row"><button class="btn primary" id="pod-play">${(P.pos[e.id]||0)>5?"Riprendi da "+mmss(P.pos[e.id]):"Ascolta l'episodio"}</button></div>
    ${modo==="mp3"&&"caches" in window?`<div class="dl" id="dl-box">${dlHtml(e)}</div>`:""}
    <div class="card"><div class="chaps">${e.cap.map(c=>{const i=e.r.findIndex(r=>r[1]===c[0]);const t=P.info[e.id]?.t?.[i];return `<div class="chap" data-cap="${esc(c[0])}"><span class="tm">${t!=null?mmss(t):(c[0]==="INT"||c[0]==="FIN"?"":esc(c[0]))}</span><div class="ct">${esc(c[1])}${t!=null&&c[0]!=="INT"&&c[0]!=="FIN"?`<span>${esc(c[0])}</span>`:""}</div><button class="btn small" data-line="${i}">Ascolta</button></div>`}).join("")}</div></div>
  </div>
  <div class="section"><h2>Testo dell'episodio</h2><p class="muted small-t">Tocca una battuta per ascoltare da lì.</p>
    <div class="text" id="pod-text">${testoEp(e)}</div></div>`;
}
function testoEp(e){
  let last="";
  return e.r.map((r,i)=>{let h="";if(r[1]!==last){last=r[1];const c=e.cap.find(x=>x[0]===r[1])||[r[1],""];h=`<h3>${r[1]==="INT"||r[1]==="FIN"?"":`<span class="code">${esc(r[1])}</span>`}${esc(c[1])}</h3>`}
    return h+`<div class="turn ${r[0]}" data-line="${i}" tabindex="0" role="button"><span class="who">${NOMI[r[0]]||r[0]}</span><p>${esc(r[2])}</p></div>`}).join("");
}
function dlHtml(e){
  if(P.scarico[e.id]!=null) return `<span class="muted">Scarico per l'ascolto offline… ${P.scarico[e.id]}%</span>`;
  if(P.offline[e.id]) return `<span class="chip st-ok">Disponibile offline</span><button class="btn small ghost" id="dl-rm">Rimuovi</button>`;
  const mb=P.info[e.id]?.byte?` (${(P.info[e.id].byte/1e6).toFixed(1).replace(".",",")} MB)`:"";
  return `<button class="btn small" id="dl-add">Salva per ascoltare offline${mb}</button><button class="btn small ghost" id="dl-all">Salva tutti</button>`;
}
function podDopoRender(){evidenzia(false)}

async function scaricaEp(e){
  if(P.offline[e.id]||P.scarico[e.id]!=null) return;
  P.scarico[e.id]=0;aggiornaDl();
  try{
    try{navigator.storage?.persist?.()}catch(err){}
    const r=await fetch(urlMp3(e),{cache:"no-cache"});if(!r.ok)throw new Error("http");
    const tot=+r.headers.get("content-length")||P.info[e.id]?.byte||0;
    const rd=r.body.getReader();const parti=[];let n=0;
    for(;;){const {done,value}=await rd.read();if(done)break;parti.push(value);n+=value.length;if(tot){const p=Math.min(99,Math.floor(100*n/tot));if(p!==P.scarico[e.id]){P.scarico[e.id]=p;aggiornaDl()}}}
    const blob=new Blob(parti,{type:"audio/mpeg"});
    const c=await caches.open(AUDIO_CACHE);
    await c.put(urlMp3(e),new Response(blob,{headers:{"Content-Type":"audio/mpeg","Content-Length":String(blob.size)}}));
    P.offline[e.id]=true;
  }catch(err){toast("Scaricamento non riuscito: controlla la connessione e riprova.")}
  delete P.scarico[e.id];aggiornaDl();
}
async function rimuoviEp(e){try{const c=await caches.open(AUDIO_CACHE);await c.delete(urlMp3(e))}catch(err){}P.offline[e.id]=false;aggiornaDl()}
function aggiornaDl(){const b=$("#dl-box");if(b&&S.tab==="podcast")b.innerHTML=dlHtml(epCorr());}

/* --- riproduzione --- */
function caricaEpisodio(i, avvia, daLinea){
  ferma(true);
  P.ep=i;P.aperto=true;const e=epCorr();P.mode=modoEp(e);
  if(P.mode==="mp3"){
    const url=new URL(urlMp3(e),location.href).href;
    if(AU.src!==url){AU.src=url;AU.playbackRate=P.rate}
    let start = daLinea!=null ? (P.info[e.id].t[daLinea]||0) : (P.pos[e.id]||0);
    if(start>durataEp(e)-3) start=0;
    const fissa=()=>{try{AU.currentTime=start}catch(err){}};
    if(AU.readyState>=1) fissa(); else AU.addEventListener("loadedmetadata",fissa,{once:true});
    P.line=lineaAlTempo(e,start);
    if(avvia)avviaAudio();
  }else{
    const startLine = daLinea!=null ? daLinea : Math.max(0, P.posLinea?.[e.id] ?? 0);
    P.line=startLine;
    if(avvia) voceDa(startLine);
  }
  mediaSession();podSalva();aggiornaPlayer();
}
function ferma(silenzioso){
  if(!AU.paused) AU.pause();
  if(P.mode==="voce"&&"speechSynthesis" in window){P.voceStop=true;speechSynthesis.cancel()}
  if(!silenzioso){P.stato="fermo";aggiornaPlayer()}
}
function playPausa(){
  const e=epCorr();
  if(!P.aperto){caricaEpisodio(P.ep,true);return}
  if(P.mode==="mp3"){
    if(AU.paused)avviaAudio();
    else AU.pause();
  }else{
    if(P.stato==="suona"){speechSynthesis.pause();P.stato="pausa";aggiornaPlayer()}
    else if(P.stato==="pausa"&&speechSynthesis.paused){speechSynthesis.resume();P.stato="suona";aggiornaPlayer()}
    else voceDa(Math.max(0,P.line));
  }
}
function salta(sec){
  const e=epCorr();
  if(P.mode==="mp3"){AU.currentTime=Math.max(0,Math.min((AU.duration||durataEp(e))-1,AU.currentTime+sec))}
  else{voceDa(Math.max(0,Math.min(e.r.length-1,P.line+(sec>0?1:-1))))}
}
function daLinea(i){
  const e=epCorr();
  if(P.mode==="mp3"){
    if(!P.aperto||AU.src!==new URL(urlMp3(e),location.href).href){caricaEpisodio(P.ep,true,i);return}
    AU.currentTime=P.info[e.id].t[i]||0;if(AU.paused)avviaAudio();
  }else{P.aperto=true;voceDa(i)}
}

function avviaAudio(){
  const e=epCorr();
  if(!navigator.onLine&&!P.offline[e.id]){toast("Sei offline e questo episodio non è salvato sul telefono: salvalo quando hai connessione.");return}
  AU.playbackRate=P.rate;
  AU.play().catch(err=>{if(err&&err.name==="NotAllowedError")toast("Tocca di nuovo play per far partire l'audio.")});
}
/* voce dell'iPhone (solo finché gli MP3 non sono pronti) */
function vociItaliane(){
  const v=("speechSynthesis" in window)?speechSynthesis.getVoices().filter(x=>/^it/i.test(x.lang)):[];
  const pref=x=>(/premium|enhanced|avanzat|siri/i.test(x.name)?0:1);
  return v.sort((a,b)=>pref(a)-pref(b));
}
function voceDa(i){
  if(!("speechSynthesis" in window)){toast("Questo browser non sa leggere ad alta voce.");return}
  const e=epCorr();P.mode="voce";
  P.voceStop=true;speechSynthesis.cancel();
  const voci=vociItaliane();const vs=voci[0],vm=voci.find(x=>x!==vs)||vs;
  const gen=(P.voceGen=(P.voceGen||0)+1);
  P.voceStop=false;P.line=i;P.stato="suona";
  for(let k=i;k<e.r.length;k++){
    const r=e.r[k];const u=new SpeechSynthesisUtterance(r[2]);
    u.lang="it-IT";const v=r[0]==="M"?vm:vs;if(v)u.voice=v;u.rate=P.rate;
    u.onstart=()=>{if(gen!==P.voceGen)return;P.line=k;P.posLinea=P.posLinea||{};P.posLinea[e.id]=k;
      const t=P.info[e.id]?.t?.[k];P.pos[e.id]=t??(k/e.r.length*durataEp(e));podSalva();aggiornaPlayer();evidenzia(true)};
    u.onend=()=>{if(gen===P.voceGen&&k===e.r.length-1){P.stato="fermo";P.pos[e.id]=0;podSalva();aggiornaPlayer();toast("Episodio finito. Ora prova il quiz delle lezioni.")}};
    speechSynthesis.speak(u);
  }
  aggiornaPlayer();
}

/* aggiornamenti dall'audio */
let ultimoSalvataggio=0;
AU.addEventListener("play",()=>{P.stato="suona";aggiornaPlayer();mediaSession()});
AU.addEventListener("pause",()=>{if(P.stato!=="fermo")P.stato="pausa";salvaPos(true);aggiornaPlayer()});
AU.addEventListener("ended",()=>{const e=epCorr();P.stato="fermo";P.pos[e.id]=0;podSalva();aggiornaPlayer();toast("Episodio finito. Ora prova il quiz delle lezioni.")});
AU.addEventListener("timeupdate",()=>{
  const e=epCorr();if(P.mode!=="mp3")return;
  const l=lineaAlTempo(e,AU.currentTime);
  if(l!==P.line){P.line=l;aggiornaPlayer();evidenzia(true)}
  salvaPos(false);aggiornaTempo();
});
AU.addEventListener("error",()=>{if(P.mode==="mp3"&&AU.src){P.stato="fermo";aggiornaPlayer();toast(navigator.onLine?"Audio non disponibile.":"Sei offline e questo episodio non è salvato sul telefono.")}});
AU.addEventListener("loadedmetadata",aggiornaTempo);
function salvaPos(forza){const e=epCorr();if(P.mode!=="mp3")return;const n=Date.now();if(forza||n-ultimoSalvataggio>4000){ultimoSalvataggio=n;P.pos[e.id]=AU.currentTime;podSalva()}}

function evidenzia(scroll){
  if(S.tab!=="podcast"||!P.dati)return;
  const e=epCorr();const L=P.aperto?P.line:-1;
  document.querySelectorAll(".turn").forEach(t=>t.classList.toggle("cur",+t.dataset.line===L));
  const cap=L>=0?e.r[L][1]:null;
  document.querySelectorAll(".chap").forEach(c=>c.classList.toggle("on",c.dataset.cap===cap));
  if(scroll&&L>=0&&P.stato==="suona"){const el=document.querySelector(`.turn[data-line="${L}"]`);if(el){const r=el.getBoundingClientRect();if(r.top<80||r.bottom>innerHeight-220)el.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})}}
}
function aggiornaPlayer(){
  const pl=$("#player");
  if(!P.dati||!P.aperto){pl.hidden=true;document.body.classList.remove("has-player");return}
  pl.hidden=false;document.body.classList.add("has-player");
  const e=epCorr();const c=capitoloDi(e,P.line);
  const suona=P.stato==="suona";
  $("#pl-play").innerHTML=suona?ICON.pause:ICON.play;
  $("#pl-play").setAttribute("aria-label",suona?"Pausa":"Ascolta");
  $("#pl-info").innerHTML=`<b>${esc(e.mod)} · ${esc(c[1])}</b><span>${P.mode==="voce"?"Voce dell'iPhone · ":""}${P.line>=0?esc(NOMI[e.r[P.line][0]]||"")+", battuta "+(P.line+1)+" di "+e.r.length:esc(e.titolo)}</span>`;
  $("#pl-bot").style.visibility=P.mode==="mp3"?"visible":"hidden";
  aggiornaTempo();
  if(S.tab==="podcast"){const b=$("#pod-play");if(b)b.textContent=suona?"In ascolto…":(P.pos[e.id]||0)>5?"Riprendi da "+mmss(P.pos[e.id]):"Ascolta l'episodio"}
  evidenzia(false);
}
let trascino=false;
function aggiornaTempo(){
  if(P.mode!=="mp3"||trascino)return;
  const e=epCorr();const d=AU.duration&&isFinite(AU.duration)?AU.duration:durataEp(e);
  const s=$("#pl-seek");s.max=String(Math.floor(d));s.value=String(Math.floor(AU.currentTime||P.pos[e.id]||0));
  $("#pl-cur").textContent=mmss(AU.currentTime||P.pos[e.id]||0);$("#pl-dur").textContent=mmss(d);
  if("mediaSession" in navigator&&navigator.mediaSession.setPositionState&&AU.duration&&isFinite(AU.duration)){try{navigator.mediaSession.setPositionState({duration:AU.duration,playbackRate:AU.playbackRate,position:Math.min(AU.currentTime,AU.duration)})}catch(err){}}
}
function mediaSession(){
  if(!("mediaSession" in navigator)||!P.dati)return;
  const e=epCorr();
  try{
    navigator.mediaSession.metadata=new MediaMetadata({title:`${e.mod}: ${e.titolo}`,artist:"Sara e Marco",album:"Podcast Economia digitale",artwork:[{src:"icons/icon-512.png",sizes:"512x512",type:"image/png"}]});
    navigator.mediaSession.setActionHandler("play",()=>playPausa());
    navigator.mediaSession.setActionHandler("pause",()=>playPausa());
    navigator.mediaSession.setActionHandler("seekbackward",()=>salta(-15));
    navigator.mediaSession.setActionHandler("seekforward",()=>salta(15));
    navigator.mediaSession.setActionHandler("seekto",d=>{if(P.mode==="mp3"&&d.seekTime!=null)AU.currentTime=d.seekTime});
  }catch(err){}
}

$("#pl-play").addEventListener("click",playPausa);
$("#pl-back").addEventListener("click",()=>salta(-15));
$("#pl-fwd").addEventListener("click",()=>salta(15));
$("#pl-rate").addEventListener("change",ev=>{P.rate=+ev.target.value||1;AU.playbackRate=P.rate;podSalva();if(P.mode==="voce"&&P.stato==="suona")voceDa(Math.max(0,P.line))});
$("#pl-seek").addEventListener("input",ev=>{trascino=true;$("#pl-cur").textContent=mmss(+ev.target.value)});
$("#pl-seek").addEventListener("change",ev=>{trascino=false;if(P.mode==="mp3"){AU.currentTime=+ev.target.value;salvaPos(true)}});

/* ---------- eventi ---------- */
document.addEventListener("click",e=>{
  const b=e.target.closest("button,label,.turn");if(!b)return;
  if(b.dataset.tab){S.tab=b.dataset.tab;salvaUI();render();window.scrollTo(0,0);return}
  if(b.dataset.pill){const p=S.bank.moduli.flatMap(m=>m.pillole).find(p=>p.id===b.dataset.pill);avviaQuiz("pillola",p.id,p.id+" "+p.titolo,shuffle(domandePill(p.id)));return}
  if(b.dataset.test){const m=S.bank.moduli.find(m=>m.id===b.dataset.test);const extra=shuffle(m.domande).slice(0,8);avviaQuiz("modulo",m.id,"Test "+m.id,shuffle(m.test.concat(extra).map(q=>({...q,m:m.id}))));return}
  if(b.dataset.errori){const m=S.bank.moduli.find(m=>m.id===b.dataset.errori);avviaQuiz("errori",m.id,"Sbagliate "+m.id,shuffle(m.domande.concat(m.test).filter(q=>S.prog[q.id]&&S.prog[q.id].last===false).map(q=>({...q,m:m.id}))));return}
  if(b.id==="go-ripasso"){const d=dovute().sort((a,b)=>a.box-b.box||a.due.localeCompare(b.due)).slice(0,20);avviaQuiz("ripasso","misto","Ripasso",shuffle(d.map(r=>INDICE[r.qid])));return}
  if(b.id==="go-podcast"){S.tab="podcast";salvaUI();render();window.scrollTo(0,0);if(!P.aperto||P.stato!=="suona")playPausa();return}
  if(b.id==="esporta"){esporta();return}
  if(b.id==="importa"){$("#import-file").click();return}
  if(b.dataset.aperta){apriAperta(b.dataset.aperta);return}
  if(b.dataset.map){S.mapMod=+b.dataset.map;render();return}
  if(b.id==="recall"){S.recall=!S.recall;render();return}
  if(b.classList.contains("node")&&S.recall){b.classList.toggle("open");return}
  // podcast
  if(b.dataset.ep!==undefined){const n=+b.dataset.ep;if(n!==P.ep){const giaAperto=P.aperto;ferma(false);P.ep=n;P.line=-1;if(giaAperto)caricaEpisodio(n,false);podSalva();render()}return}
  if(b.id==="pod-play"){if(P.aperto&&P.stato==="suona")return;if(!P.aperto)caricaEpisodio(P.ep,true);else playPausa();return}
  if(b.dataset.line!==undefined&&S.tab==="podcast"&&!Q&&!A){daLinea(+b.dataset.line);return}
  if(b.id==="dl-add"){scaricaEp(epCorr());return}
  if(b.id==="dl-rm"){rimuoviEp(epCorr());return}
  if(b.id==="dl-all"){(async()=>{for(const x of P.dati.episodi)if(P.info[x.id]&&!P.offline[x.id]){if(x.id!==epCorr().id){P.scarico[x.id]=0}await scaricaEp(x)}toast("Episodi salvati per l'ascolto offline.");render()})();return}
  // quiz
  if(Q){
    if(b.dataset.opt!==undefined){Q.items[Q.i].scelta=+b.dataset.opt;rQuiz();return}
    if(b.dataset.conf){Q.items[Q.i].conf=+b.dataset.conf;rQuiz();return}
    if(b.id==="q-ok"){conferma();return}
    if(b.id==="q-next"){Q.i++;rQuiz();return}
    if(b.id==="q-rifai"){const er=Q.err;avviaQuiz("errori",Q.ref,"Rifai le sbagliate",shuffle(er));return}
    if(b.id==="q-esci"||b.id==="q-esci2"){chiudiQuiz();return}
  }
  if(A){
    if(b.id==="a-fine"){A.testo=$("#a-testo").value;A.fase="valuta";rAperta();return}
    if(b.id==="a-indietro"){A.fase="scrivi";rAperta();return}
    if(b.id==="a-salva"){salvaAperta();return}
    if(b.id==="a-copia"){copiaPerClaude();return}
    if(b.id==="a-esci"){const t=$("#a-testo");if(t)A.testo=t.value;A=null;chiudiOverlay();render();return}
  }
});
document.addEventListener("input",e=>{if(A&&e.target.id==="a-testo"){A.testo=e.target.value;lsSet("eco-bozza-"+A.a.id,A.testo)}});
document.addEventListener("keydown",e=>{
  const t=e.target.closest&&e.target.closest(".turn");
  if(t&&(e.key==="Enter"||e.key===" ")){e.preventDefault();daLinea(+t.dataset.line);return}
  if(!Q||$("#quiz").hidden||e.target.tagName==="TEXTAREA")return;
  const it=Q.items[Q.i];if(!it)return;
  if(!it.fatto&&"1234".includes(e.key)){it.scelta=+e.key-1;rQuiz()}
  else if(e.key==="Enter"){it.fatto?(Q.i++,rQuiz()):conferma()}
});
$("#import-file").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(f)importa(f);e.target.value=""});
document.addEventListener("visibilitychange",()=>{if(document.hidden)salvaPos(true)});
if("speechSynthesis" in window) speechSynthesis.onvoiceschanged=()=>{};

/* ---------- avvio ---------- */
(async()=>{
  carica();
  try{S.bank=await (await fetch("domande.json")).json()}
  catch(e){$("#app").innerHTML=`<h1>Paniere non caricato</h1><p class="muted" style="margin-top:10px">Non riesco a leggere le domande. Collegati a internet e riapri l'app.</p>`;return}
  tutte().forEach(q=>INDICE[q.id]=q);
  render();
  podInit();
  if("serviceWorker" in navigator && location.protocol!=="file:"){
    navigator.serviceWorker.register("sw.js").catch(()=>{});
  }
})();
