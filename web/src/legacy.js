export function start(cb){

const $=s=>document.querySelector(s);
let onRender=cb,S=null,tab='overview',sel=null,fRisk='all',fMed='all';
const TABS=[['overview','Overview'],['stock','Stock and forecast'],['transfers','Transfers'],['procurement','Purchasing'],['expiry','Expiry']];
const api=async(p,m='GET',b)=>{const r=await fetch('/api/'+p,{method:m,headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.detail||'Request failed');return j};
const fd=(iso,o={day:'numeric',month:'short'})=>new Date(iso+'T00:00:00').toLocaleDateString('en-GB',o);
const f=(v,d=0)=>Number(v).toFixed(d);
const cover=v=>v>99?'99+':f(v,1);
const R=(fac,med)=>S.rows.find(r=>r.fac===fac&&r.med===med);
const pill=r=>`<span class="pill ${r}">${{critical:'Critical',warning:'Warning',healthy:'Healthy'}[r]}</span>`;
const col=r=>({critical:'#B3261E',warning:'#C98410',healthy:'#2E8B57'}[r]);
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),3200)}
async function load(){S=await api('state');
  if(!sel||!R(sel.fac,sel.med)){const w=[...S.rows].sort((a,b)=>a.dts-b.dts)[0];sel={fac:w.fac,med:w.med}}
  render()}
function render(){
  onRender&&onRender({tab,S});
  $('#today').textContent=fd(S.date,{weekday:'short',day:'numeric',month:'long'})+(S.day?`, day ${S.day} of simulation`:'');
  $('#tabs').innerHTML=TABS.map(([k,l])=>`<button class="${k===tab?'act':''}" data-a="tab" data-k="${k}">${l}</button>`).join('');
  const sb=$('#surgeBtn');sb.classList.toggle('on',!!S.surge);sb.textContent=S.surge?`Surge on: ${S.surge_name.split(' (')[0]}`:'Demand surge';
  sb.title='Raise demand 60% for the medicine selected in the forecast chart';
  $('#view').innerHTML=({overview,stock,transfers,procurement,expiry}[tab])();
}
/* ---------- charts ---------- */
function chart(r){
  const p=S.proposals.find(p=>p.dst===r.fac&&p.med===r.med),W=620,H=250,m={l:42,r:14,t:12,b:28},D=14;
  const top=Math.max(r.stock+(p?p.qty:0),r.rop)*1.1||10;
  const X=d=>m.l+(W-m.l-m.r)*d/D,Y=v=>H-m.b-(H-m.t-m.b)*v/top;
  const line=(s,c,dash)=>`<polyline fill="none" stroke="${c}" stroke-width="2.2" ${dash?'stroke-dasharray="6 4"':''} points="${[...Array(D+1).keys()].map(d=>X(d)+','+Y(Math.max(0,s-r.adc*d))).join(' ')}"/>`;
  let g='';for(let i=0;i<=4;i++){const v=top*i/4;g+=`<line x1="${m.l}" x2="${W-m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E6EAED"/><text x="${m.l-6}" y="${Y(v)+4}" font-size="11" text-anchor="end" fill="#5B6773">${f(v)}</text>`}
  for(let d=0;d<=D;d+=2){const dt=new Date(S.date+'T00:00:00');dt.setDate(dt.getDate()+d);g+=`<text x="${X(d)}" y="${H-8}" font-size="11" text-anchor="middle" fill="#5B6773">${dt.toLocaleDateString('en-GB',{day:'numeric',month:'short'})}</text>`}
  const z=r.dts<=D?`<circle cx="${X(r.dts)}" cy="${Y(0)}" r="4.5" fill="#B3261E"/><text x="${Math.min(X(r.dts)+8,W-100)}" y="${Y(0)-9}" font-size="12" fill="#B3261E" font-weight="500">Runs out in ${f(r.dts,1)} days</text>`:'';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Projected stock for ${r.med_name} at ${r.fac_name}">${g}
   <line x1="${m.l}" x2="${W-m.r}" y1="${Y(r.rop)}" y2="${Y(r.rop)}" stroke="#C98410" stroke-dasharray="3 3"/><text x="${W-m.r}" y="${Y(r.rop)-5}" font-size="11" text-anchor="end" fill="#85560A">Reorder point ${f(r.rop)}</text>
   ${p?line(r.stock+p.qty,'#0E6B63',1):''}${line(r.stock,col(r.risk))}${z}</svg>
   <div class="cap"><span style="color:${col(r.risk)}">&#9632;</span> Current stock &nbsp; ${p?'<span style="color:#0E6B63">&#9632;</span> With the proposed transfer of '+p.qty+' units':''}</div>`}
function map(){
  const P=fc=>[215+fc.x*4.5,150-fc.y*5.6];const pos={};S.facilities.forEach(fc=>pos[fc.id]=P(fc));
  const worst=id=>{const rs=S.rows.filter(r=>r.fac===id);return rs.some(r=>r.risk==='critical')?'critical':rs.some(r=>r.risk==='warning')?'warning':'healthy'};
  const sur=id=>S.rows.filter(r=>r.fac===id).reduce((a,r)=>a+r.waste,0);
  const grp={};S.proposals.forEach(p=>{const k=p.src+p.dst;(grp[k]=grp[k]||{p,q:0,n:0}).q+=p.qty;grp[k].n++});
  let s=`<svg viewBox="0 0 420 370" width="100%" role="img" aria-label="Facility network"><defs><marker id="ar" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#0E6B63"/></marker></defs>`;
  Object.values(grp).forEach(({p,q,n})=>{const a=pos[p.src],b=pos[p.dst],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),u=[dx/l,dy/l],o=p.src<p.dst?-7:7,ox=-u[1]*o,oy=u[0]*o;
    s+=`<line x1="${a[0]+u[0]*17+ox}" y1="${a[1]+u[1]*17+oy}" x2="${b[0]-u[0]*19+ox}" y2="${b[1]-u[1]*19+oy}" stroke="#0E6B63" stroke-width="1.8" stroke-dasharray="5 4" marker-end="url(#ar)"/>
    <text x="${a[0]+dx*.55+ox*2.2}" y="${a[1]+dy*.55+oy*2.2}" font-size="11" text-anchor="middle" fill="#0A524C" paint-order="stroke" stroke="#fff" stroke-width="4">${n>1?n+' transfers':q+' units'}, ${p.km} km</text>`});
  S.facilities.forEach(fc=>{const [x,y]=pos[fc.id],w=worst(fc.id),lines=S.rows.filter(r=>r.fac===fc.id&&r.risk!=='healthy').length;
    s+=`<circle cx="${x}" cy="${y}" r="12" fill="#fff" stroke="${col(w)}" stroke-width="3.5"/><text x="${x}" y="${y+4}" font-size="11" font-weight="600" text-anchor="middle">${fc.id}</text>
    ${(()=>{const L=fc.id==='A',C=fc.id==='C',tx=L?x-19:C?x-14:x,y1=L?y+3:y+28,y2=L?y+16:y+41,an=L?'end':C?'start':'middle';return `<text x="${tx}" y="${y1}" font-size="11.5" text-anchor="${an}" font-weight="500">${fc.name}</text>
    <text x="${tx}" y="${y2}" font-size="11" text-anchor="${an}" fill="#5B6773">${lines?lines+' at risk':'No stock risk'}${sur(fc.id)>=1?', '+f(sur(fc.id))+' may expire':''}</text>`})()}`});
  return s+'</svg>'}
/* ---------- views ---------- */
function kpis(){const k=S.kpis;return `<div class="kpis">
 <div class="kpi"><b>${k.medicines}</b><span>Medicines across ${S.facilities.length} facilities</span></div>
 <div class="kpi ${k.at_risk?'red':''}"><b>${k.at_risk}</b><span>Stock lines under 7 days of cover</span></div>
 <div class="kpi"><b>${k.expiring}</b><span>Batches expiring within 30 days</span></div>
 <div class="kpi"><b>${k.transfers}</b><span>Transfers waiting for approval</span></div></div>`}
function props(list){return list.length?list.map(p=>{const i=S.proposals.indexOf(p);return `<div class="prop"><div><div class="t">Move ${p.qty} units of ${p.med_name}</div>
 <div class="s">${p.src_name} to ${p.dst_name}. ${p.km} km, about ${p.eta_h} h. Batch expires ${fd(p.expiry)}.</div>
 <div class="s"><span class="tag">${p.kind}</span>Cover at ${p.dst_name.split(' ')[0]} goes from ${cover(p.cover_before)} to ${cover(p.cover_after)} days</div></div>
 <div class="acts"><button class="link" data-a="why" data-f="${p.dst}" data-m="${p.med}">Why</button><button class="btn" data-a="approve" data-i="${i}">Approve transfer</button></div></div>`}).join(''):'<div class="empty">No transfers needed right now.</div>'}
function rowTr(r,why=true){const on=sel&&sel.fac===r.fac&&sel.med===r.med;
 return `<tr class="pick ${on?'cur':''}" data-a="sel" data-f="${r.fac}" data-m="${r.med}"><td>${r.med_name}</td><td>${r.fac_name}</td><td class="n">${f(r.stock)}</td><td class="n">${f(r.adc,1)}</td>
 <td class="n"><b>${cover(r.dts)}</b><span class="bar"><i style="width:${Math.min(100,r.dts/30*100)}%;background:${col(r.risk)}"></i></span></td>${why?`<td class="n">${f(r.p7)}</td><td class="n">${f(r.p14)}</td>`:''}<td>${pill(r.risk)}</td>
 <td><button class="link" data-a="why" data-f="${r.fac}" data-m="${r.med}">Why</button></td></tr>`}
const head=(w=true)=>`<thead><tr><th>Medicine</th><th>Facility</th><th class="n">On hand</th><th class="n">Use per day</th><th class="n">Days of cover</th>${w?'<th class="n">Stock in 7 days</th><th class="n">In 14 days</th>':''}<th>Status</th><th></th></tr></thead>`;
function overview(){const r=R(sel.fac,sel.med),risky=[...S.rows].filter(x=>x.risk!=='healthy').sort((a,b)=>a.dts-b.dts);
 return `<div class="grid"><div>
  <div class="panel"><h2>Transfers waiting for approval</h2>${props(S.proposals)}</div>
  <div class="panel"><h2>Stock lines to watch</h2><table>${head(false)}<tbody>${risky.map(x=>rowTr(x,false)).join('')||'<tr><td class="empty">Nothing under 7 days of cover.</td></tr>'}</tbody></table></div>
 </div><div>
  <div class="panel"><h2>${r.med_name} at ${r.fac_name}</h2><p class="sub">Projected stock over 14 days at ${f(r.adc,1)} units a day. Select any row to change the chart.</p>${chart(r)}</div>
  <div class="panel"><h2>Facility network</h2>${map()}</div>
  <div class="panel"><h2>Recent activity</h2>${logHtml()}</div></div></div>`}
const logHtml=()=>S.log.length?`<ul class="log">${S.log.map(l=>`<li><time>${fd(l.date)}</time>${l.text}</li>`).join('')}</ul>`:'<div class="empty">Approved transfers and orders appear here.</div>';
function stock(){const meds=[...new Set(S.rows.map(r=>r.med))];
 const rows=S.rows.filter(r=>(fRisk==='all'||(fRisk==='risk'?r.risk!=='healthy':r.risk===fRisk))&&(fMed==='all'||r.med===fMed)).sort((a,b)=>a.dts-b.dts);
 return `<h1>Stock and forecast</h1><p class="sub">Daily use is half the last 7-day average and half the 30-day linear trend. Days of cover is on-hand stock divided by that figure.</p>
 <div class="panel"><div class="filters">${[['all','All'],['risk','At risk'],['critical','Critical'],['warning','Warning']].map(([k,l])=>`<button class="chip ${fRisk===k?'act':''}" data-a="fr" data-k="${k}">${l}</button>`).join('')}
 <select aria-label="Medicine" data-a="fm"><option value="all">All medicines</option>${meds.map(m=>`<option value="${m}" ${fMed===m?'selected':''}>${S.rows.find(r=>r.med===m).med_name}</option>`).join('')}</select></div>
 <table>${head()}<tbody>${rows.map(r=>rowTr(r)).join('')}</tbody></table></div>`}
function transfers(){return `<h1>Transfers</h1><p class="sub">Proposals match facilities under 7 days of cover with facilities holding more than 14 days or stock that will expire unused. Routes over 55 km and batches that would not outlast the trip are excluded.</p>
 <div class="panel">${props(S.proposals)}</div><div class="panel"><h2>Activity</h2>${logHtml()}</div>`}
function procurement(){return `<h1>Purchasing</h1><p class="sub">Reorder point is daily use times supplier lead time plus safety stock. Lines are listed when transfers alone cannot rebuild cover.</p>
 <div class="panel"><table><thead><tr><th>Medicine</th><th>Facility</th><th>Supplier</th><th class="n">Position</th><th class="n">Reorder point</th><th class="n">Lead time</th><th class="n">Days of cover</th><th class="n">Suggested order</th><th></th></tr></thead><tbody>
 ${S.procurement.map((p,i)=>`<tr><td>${p.med_name}</td><td>${p.fac_name}</td><td>${p.supplier}</td><td class="n">${f(p.position)}</td><td class="n">${f(p.rop)}</td><td class="n">${p.lead} days</td><td class="n">${cover(p.dts)}${p.late?' <span class="pill critical">Late</span>':''}</td><td class="n"><b>${p.qty}</b></td>
 <td class="n"><button class="btn sm" data-a="po" data-i="${i}">Raise purchase order</button> <button class="link" data-a="why" data-f="${p.fac}" data-m="${p.med}">Why</button></td></tr>`).join('')||'<tr><td colspan="9" class="empty">No purchases needed. Transfers and open orders cover the network.</td></tr>'}</tbody></table></div>
 <div class="panel"><h2>Open purchase orders</h2>${S.orders.length?`<table><thead><tr><th>Medicine</th><th>Facility</th><th class="n">Quantity</th><th>Due</th></tr></thead><tbody>${S.orders.map(o=>`<tr><td>${o.med_name}</td><td>${o.fac_name}</td><td class="n">${f(o.qty)}</td><td>${fd(o.due_date)}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No open orders. Orders arrive as you advance days.</div>'}</div>`}
function expiry(){return `<h1>Expiry</h1><p class="sub">Batches are consumed earliest-expiry first. Units at risk are what remains after projected use up to the expiry date.</p>
 <div class="panel"><table><thead><tr><th>Medicine</th><th>Facility</th><th class="n">Batch size</th><th>Expires</th><th class="n">Projected use</th><th class="n">Units at risk</th><th>Recommended action</th></tr></thead><tbody>
 ${S.expiry.map(e=>`<tr><td>${e.med_name}</td><td>${e.fac_name}</td><td class="n">${f(e.qty)}</td><td>${fd(e.expiry)} (${e.days_left} days)</td><td class="n">${f(e.used)}</td><td class="n"><b style="color:var(--crit)">${f(e.waste)}</b></td><td>${e.action}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">No batches are on course to expire unused.</td></tr>'}</tbody></table></div>`}
/* ---------- drawer ---------- */
async function why(fac,med){const d=$('#drawer');d.classList.add('open');d.innerHTML='<p class="cap">Loading explanation</p>';
 const w=await api(`why?fac=${fac}&med=${med}`);const i=S.proposals.findIndex(p=>p.dst===fac&&p.med===med);
 d.innerHTML=`<button class="link" data-a="close" style="float:right">Close</button><h2 style="font-size:18px;margin-right:60px">${w.headline}</h2>
 ${w.refined?`<p>${w.refined}</p><p class="cap">Wording refined by ${w.source}. The facts below come from the forecast.</p>`:''}
 <h2>What the forecast sees</h2>${w.points.map(p=>`<p>${p}</p>`).join('')}<h2>What to do</h2><p>${w.action}</p>
 ${i>=0?`<button class="btn" data-a="approve" data-i="${i}">Approve transfer</button>`:''}${!w.refined?'<p class="cap" style="margin-top:14px">Explained by the built-in rules engine. Set UNSLOTH_MODEL (local), OPENAI_API_KEY or GEMINI_API_KEY for AI-written wording.</p>':''}`}
/* ---------- actions ---------- */
async function act(fn){try{const r=await fn();if(r&&r.message)toast(r.message);await load()}catch(e){toast(e.message)}}
const onClick=e=>{const t=e.target.closest('[data-a]');if(!t||t.tagName==='SELECT')return;const a=t.dataset.a,D=t.dataset;
 if(a==='tab'){tab=D.k;$('#drawer').classList.remove('open');render()}
 else if(a==='sel'){if(e.target.closest('button'))return;sel={fac:D.f,med:D.m};render()}
 else if(a==='fr'){fRisk=D.k;render()}
 else if(a==='why'){sel={fac:D.f,med:D.m};why(D.f,D.m)}
 else if(a==='close')$('#drawer').classList.remove('open');
 else if(a==='approve'){const p=S.proposals[D.i];$('#drawer').classList.remove('open');act(()=>api('transfers/approve','POST',{med:p.med,src:p.src,dst:p.dst}))}
 else if(a==='po'){const p=S.procurement[D.i];act(()=>api('po','POST',{fac:p.fac,med:p.med,qty:p.qty}))}
 else if(a==='advance')act(()=>api('advance','POST'));
 else if(a==='surge')act(()=>api('surge','POST',{med:S.surge||sel.med}));
 else if(a==='reset'){sel=null;act(()=>api('reset','POST'))}};
document.addEventListener('click',onClick);
const onChange=e=>{if(e.target.dataset.a==='fm'){fMed=e.target.value;render()}};document.addEventListener('change',onChange);
const onKey=e=>{if(e.key==='Escape')$('#drawer').classList.remove('open')};document.addEventListener('keydown',onKey);
load().catch(e=>{$('#view').innerHTML='<p class="empty">Could not load data: '+e.message+'</p>'});
return ()=>{document.removeEventListener('click',onClick);document.removeEventListener('change',onChange);document.removeEventListener('keydown',onKey)}

}
