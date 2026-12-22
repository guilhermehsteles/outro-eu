import {openStore} from './store.js';
import {pack,unpack,summary} from './backup.js';

const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parse=k=>{const[a,b,c]=k.split('-').map(Number);return new Date(a,b-1,c)};
const add=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const todayK=()=>key(new Date());
const monday=d=>add(d,-((d.getDay()+6)%7));
const dm=d=>pad(d.getDate())+'/'+pad(d.getMonth()+1);
const WD=['dom','seg','ter','qua','qui','sex','sáb'];
const WDL=['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'];
const MON=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const CHECK='<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>';
const XS='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const PAL={azul:'#4f8ff7',laranja:'#f28c38',verde:'#26b86e',roxo:'#9673f2',rosa:'#e85c9c',amarelo:'#d9a21b'};
const PALK=Object.keys(PAL);
const RATE={bom:{t:'Bom',c:'var(--good)',m:'M8 14.5c1 1.6 2.3 2.4 4 2.4s3-.8 4-2.4'},mediano:{t:'Mediano',c:'var(--mid)',m:'M8.5 15.5h7'},ruim:{t:'Ruim',c:'var(--bad)',m:'M8 16.8c1-1.6 2.3-2.4 4-2.4s3 .8 4 2.4'}};
const face=(k,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><circle cx="9" cy="10" r=".9" fill="currentColor"/><circle cx="15" cy="10" r=".9" fill="currentColor"/>${k&&RATE[k]?`<path d="${RATE[k].m}"/>`:'<path d="M9 15.5h6" stroke-dasharray="1.5 2"/>'}</svg>`;
const blobUrl={};const img=id=>blobUrl[id]||'';
let askMiss=null,intentEdit=false,composing=false,lPeriod=3,confirmL=null,openL={};
let photos=null,store=null,pendingRestore=null,installEvt=null,jSel=key(new Date()),jFilter='',lbIdx=null,lbDel=false,uploading=0;

/* ---------- estado ---------- */
// docs: h_* hábitos · m_YYYY-MM meses · w_YYYY-MM-DD revisões (segunda) · settings
let docs={};
let loaded=false, mode='loading', col=null;
let sel=todayK(), revW=key(monday(new Date()));
let achAll=false,editing=null, confirmDel=null, whyEdit=false, fKind='build', fCol=null;
const LS_BACKUP='outroeu.lastBackup';

const habits=()=>Object.entries(docs).filter(([k])=>k.startsWith('h_')).map(([id,h])=>({id,...h})).sort((a,b)=>(a.order??0)-(b.order??0)||String(a.created).localeCompare(String(b.created)));
const colorOf=(h,i)=>PAL[h.color]||PAL[PALK[(i??habits().findIndex(x=>x.id===h.id))%PALK.length]]||PAL.verde;
const isAvoid=h=>h.kind==='avoid';
const month=k=>docs['m_'+k.slice(0,7)]?.days||{};
const dayRec=k=>month(k)[k]||{done:{},note:''};
const sched0=(h,k)=>k>=h.created&&(h.days||[0,1,2,3,4,5,6]).includes(parse(k).getDay());
const st=(h,k)=>dayRec(k).done?.[h.id];   // true / false / 'j' (imprevisto) / undefined
const sched=(h,k)=>sched0(h,k)&&st(h,k)!=='j';   // dias com imprevisto não contam
const dayInfo=k=>{const hs=habits().filter(h=>sched0(h,k));const r=dayRec(k);let done=0,miss=0,just=0;for(const h of hs){const v=r.done?.[h.id];if(v===true)done++;else if(v===false)miss++;else if(v==='j')just++}const total=hs.length-just;return{hs,done,miss,just,total,frac:total?done/total:0,r}};
const firstK=()=>{const hs=habits();return hs.length?hs.map(h=>h.created).sort()[0]:todayK()};
const settings=()=>docs.settings||{};
const review=wk=>docs['w_'+wk]||{};

/* ---------- gravação ---------- */
const queue={},busy={};
function save(id,body){
  if(body===null)delete docs[id];else docs[id]=body;
  render();
  if(!col)return;
  queue[id]={body};flush(id);
}
async function flush(id){
  if(busy[id]||!queue[id])return;
  busy[id]=true;const {body}=queue[id];delete queue[id];
  const go=()=>body===null?col.doc(id).delete():col.doc(id).set(body);
  try{await go()}catch(e){toast(e&&e.name==='QuotaExceededError'?'Sem espaço livre no aparelho para salvar.':'Não consegui salvar. Tente de novo.')}
  busy[id]=false;flush(id);
}
function setDay(k,fn){
  const mk='m_'+k.slice(0,7);
  const m=structuredClone(docs[mk]||{days:{}});m.days=m.days||{};
  const r=m.days[k]?structuredClone(m.days[k]):{done:{},note:''};r.done=r.done||{};
  fn(r);
  if(r.photos&&!r.photos.length)delete r.photos;if(!r.rating)delete r.rating;
  if(r.reason){for(const id in r.reason)if(r.done[id]!=='j')delete r.reason[id];if(!Object.keys(r.reason).length)delete r.reason}
  if(r.grat&&!r.grat.some(x=>x))delete r.grat;if(!r.intent){delete r.intent;delete r.intentDone}if(r.intentDone===undefined||r.intentDone===null)delete r.intentDone;
  if(!Object.keys(r.done).length&&!r.note&&!r.rating&&!r.photos&&!r.grat&&!r.intent)delete m.days[k];else m.days[k]=r;
  save(mk,m);
}

/* ---------- cálculos ---------- */
function streakFrom(test,brokenToday){
  let d=new Date(),n=0,first=firstK(),k=key(d);
  if(brokenToday&&brokenToday(k))return 0;
  if(test(k)===true)n++;
  for(let i=1;i<3000;i++){k=key(add(d,-i));if(k<first)break;const t=test(k);if(t===null)continue;if(t)n++;else break}
  return n;
}
function bestRun(test,brokenAt){
  let best=0,cur=0,k=firstK(),end=todayK();
  while(k<=end){const p=test(k);if(p===true){cur++;best=Math.max(best,cur)}else if(p===false&&(k!==end||brokenAt(k)))cur=0;k=key(add(parse(k),1))}
  return best;
}
const perfect=k=>{const i=dayInfo(k);return i.total?i.done===i.total:null};
const hTest=h=>k=>sched(h,k)?st(h,k)===true:null;
const hBroken=h=>k=>st(h,k)===false;
const habitStreak=h=>streakFrom(hTest(h),hBroken(h));
const dayStreak=()=>streakFrom(perfect,k=>dayInfo(k).miss>0);
const bestStreak=()=>bestRun(perfect,k=>dayInfo(k).miss>0);
function minutesOn(k){const i=dayInfo(k);return i.hs.filter(h=>!isAvoid(h)&&i.r.done?.[h.id]===true).reduce((s,h)=>s+(+h.minutes||0),0)}
function totals(){let perf=0,mins=0,clean=0,k=firstK(),T=todayK();while(k<=T){const i=dayInfo(k);if(i.total&&i.done===i.total)perf++;mins+=minutesOn(k);clean+=i.hs.filter(h=>isAvoid(h)&&i.r.done?.[h.id]===true).length;k=key(add(parse(k),1))}return{perf,mins,clean}}
function weekStats(wk){
  const ws=parse(wk),T=todayK();let s=0,dn=0,ms=0,perf=0,mins=0,clean=0,days=0;
  for(let i=0;i<7;i++){const kk=key(add(ws,i));if(kk>T)break;days++;const ii=dayInfo(kk);s+=ii.total;dn+=ii.done;ms+=ii.miss;if(ii.total&&ii.done===ii.total)perf++;mins+=minutesOn(kk);clean+=ii.hs.filter(h=>isAvoid(h)&&ii.r.done?.[h.id]===true).length}
  return{s,dn,ms,perf,mins,clean,days,rate:s?dn/s:null};
}
function achievements(){
  const best=bestStreak(),{perf,mins,clean}=totals(),hs=habits();
  const avoidBest=Math.max(0,...hs.filter(isAvoid).map(h=>bestRun(hTest(h),hBroken(h))));
  const habitBest=Math.max(0,...hs.filter(h=>!isAvoid(h)).map(h=>bestRun(hTest(h),hBroken(h))));
  const reviews=Object.entries(docs).filter(([k,v])=>k.startsWith('w_')&&(v.good||v.improve||v.focus)).length;
  const A=[];
  const push=(id,lbl,title,desc,val,goal,c)=>A.push({id,lbl,title,desc,val:Math.min(val,goal),goal,got:val>=goal,c});
  push('p1','1','Primeiro passo','1 dia completo',perf,1,PAL.verde);
  for(const [g,c] of [[3,PAL.verde],[7,PAL.azul],[14,PAL.azul],[21,PAL.roxo],[30,PAL.roxo],[66,PAL.rosa],[100,'#e9b949']])push('s'+g,g+'d',g+' dias seguidos','Dias completos em sequência',best,g,c);
  push('h30','30','Hábito firme','30 dias seguidos num hábito',habitBest,30,PAL.laranja);
  for(const [g,c] of [[10,PAL.verde],[50,PAL.azul],[100,'#e9b949']])push('t'+g,g,g+' dias completos','No total',perf,g,c);
  for(const [g,c] of [[1,PAL.laranja],[10,PAL.laranja],[50,'#e9b949']])push('m'+g,g+'h',g+(g===1?' hora':' horas'),'Investidas em você',Math.floor(mins/60),g,c);
  for(const [g,c] of [[7,PAL.rosa],[30,PAL.roxo]])push('a'+g,g+'d',g+' dias limpos','Seguidos num hábito a evitar',avoidBest,g,c);
  const entries=Object.values(docs).filter(x=>x&&x.days).reduce((n,m)=>n+Object.values(m.days).filter(x=>x.note).length,0);
  push('j7','7✎','Escritor','7 dias escritos no diário',entries,7,PAL.azul);
  push('j30','30✎','Memórias','30 dias escritos no diário',entries,30,PAL.rosa);
  let gratD=0;for(const m of Object.values(docs))if(m&&m.days)for(const x of Object.values(m.days))if(x.grat&&x.grat.some(Boolean))gratD++;
  push('g7','7♡','Gratidão','7 dias de gratidão',gratD,7,'#e9b949');
  push('l1','✉','Futuro eu','1 carta selada',Object.keys(docs).filter(k=>k.startsWith('l_')).length,1,PAL.rosa);
  push('r1','R','Olhar para trás','1ª revisão semanal',reviews,1,PAL.azul);
  push('r4','4R','Constância','4 revisões semanais',reviews,4,PAL.roxo);
  return A;
}

/* ---------- render ---------- */
let achSeen=null;
function render(){renderToday();renderJournal();renderLetters();renderWeek();renderEvo();renderHabits();renderSync()}
function letters(){return Object.entries(docs).filter(([k])=>k.startsWith('l_')).map(([id,l])=>({id,...l})).sort((a,b)=>a.openOn.localeCompare(b.openOn)||String(a.created).localeCompare(String(b.created)))}
const ENV='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>';
const LOCK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const fmtD=k=>{const d=parse(k);return d.getDate()+' de '+MON[d.getMonth()]+' de '+d.getFullYear()};
const daysTo=k=>Math.round((parse(k)-parse(todayK()))/864e5);
function renderIntent(){
  const k=sel,T=todayK(),r=dayRec(k),B=$('intentBox');
  if(document.activeElement&&document.activeElement.id==='intentIn')return;
  if(r.intent&&!intentEdit){
    B.innerHTML=`<div class="intent"><small>Intenção do dia</small><div class="tx">${esc(r.intent)}</div>${k===T?'<button class="ed" id="intentEd" aria-label="Editar intenção">✎</button>':''}
      <div class="row"><button class="btn ${r.intentDone===true?'':'ghost '}sm" data-intent="1" aria-pressed="${r.intentDone===true}">✓ Cumpri</button><button class="btn ${r.intentDone===false?'danger':'ghost'} sm" data-intent="0" aria-pressed="${r.intentDone===false}">✕ Não cumpri</button></div></div>`;
  }else if(k===T&&habits().length){
    B.innerHTML=`<div class="intent"><small>Intenção do dia</small><form id="intentForm"><input type="text" id="intentIn" maxlength="120" placeholder="Hoje eu vou…" value="${esc(r.intent||'')}"><button class="btn sm" type="submit">Definir</button></form></div>`;
  }else B.innerHTML='';
}
function renderLetters(){
  const L=letters(),T=todayK();let h='';
  const nr=L.filter(l=>l.openOn<=T&&!l.opened).length;$('lBadge').hidden=!nr;$('lBadge').textContent=nr;
  if(composing)h+=`<div class="compose"><textarea id="lText" placeholder="Querido eu do futuro… Como você está? O que mudou? O que você espera ter conquistado?"></textarea>
    <span class="lbl" style="margin-top:14px">Abrir daqui a</span><div class="chips">${[1,3,6,12].map(n=>`<button type="button" class="chip" data-lp="${n}" aria-pressed="${lPeriod===n}" style="padding:0 14px">${n} ${n===1?'mês':'meses'}</button>`).join('')}</div>
    <p class="hint">Fica selada até ${fmtD(key(addMonths(new Date(),lPeriod)))}. Nem você consegue ler antes.</p>
    <div class="row" style="margin-top:14px"><button class="btn" id="lSeal">Selar carta</button><button class="btn ghost" id="lCancel">Cancelar</button></div></div>`;
  else h+=`<button class="btn ghost" id="lNew" style="margin-bottom:6px">✉ Escrever uma carta</button>`;
  h+=L.map(l=>{const ready=l.openOn<=T,dd=daysTo(l.openOn);
    const st=l.opened?`Escrita em ${fmtD(l.created)}`:ready?`Chegou! Escrita em ${fmtD(l.created)}`:`Abre em ${fmtD(l.openOn)} · falta${dd===1?'':'m'} ${dd} dia${dd===1?'':'s'}`;
    return `<div class="letter ${l.opened?'open':ready?'ready':''}"><div class="env">${ready?ENV:LOCK}</div><div class="bd"><b>${l.opened?'Carta para você':ready?'Uma carta para você':'Carta selada'}</b><span>${st}</span>
      ${l.opened&&openL[l.id]?`<p>${esc(l.text)}</p>`:''}
      <div class="row" style="margin-top:8px">${ready?(l.opened?`<button class="btn ghost sm" data-lread="${esc(l.id)}">${openL[l.id]?'Fechar':'Ler'}</button>`:`<button class="btn sm" data-lopen="${esc(l.id)}">Abrir carta</button>`):''}
      ${confirmL===l.id?`<span style="font-size:14px">Excluir carta?</span><button class="btn danger sm" data-ldelok="${esc(l.id)}">Excluir</button><button class="btn ghost sm" data-ldelno="1">Manter</button>`:`<button class="ico" data-ldel="${esc(l.id)}" aria-label="Excluir carta" style="height:38px">✕</button>`}</div></div></div>`}).join('');
  if(document.activeElement&&document.activeElement.id==='lText')return;
  const keep=$('lText')?.value;
  $('letters').innerHTML=h;
  if(keep&&$('lText'))$('lText').value=keep;
}
function addMonths(d,n){const x=new Date(d.getFullYear(),d.getMonth()+n,1);x.setDate(Math.min(d.getDate(),new Date(x.getFullYear(),x.getMonth()+1,0).getDate()));return x}
function insights(){
  const T=todayK(),first=firstK(),out=[];const days=[];
  for(let k=first;k<=T;k=key(add(parse(k),1)))days.push(k);
  const rated=days.filter(k=>dayRec(k).rating),good=k=>dayRec(k).rating==='bom';
  const pct=(a,b)=>b?Math.round(a/b*100):0;
  // hábitos x avaliação do dia
  habits().forEach((h,idx)=>{const on=[],off=[];for(const k of rated){if(!sched(h,k))continue;const v=st(h,k);if(v===true)on.push(k);else if(k!==T)off.push(k)}
    if(on.length>=3&&off.length>=2){const a=pct(on.filter(good).length,on.length),b=pct(off.filter(good).length,off.length);
      if(Math.abs(a-b)>=15)out.push({s:Math.abs(a-b),c:colorOf(h,idx),h:a>b?`Nos dias em que você ${isAvoid(h)?'evita':'faz'} <b>${esc(h.name)}</b>, <b>${a}%</b> são dias bons. Quando não ${isAvoid(h)?'evita':'faz'}, só ${b}%.`:`Curioso: nos dias com <b>${esc(h.name)}</b> ${isAvoid(h)?'evitado':'feito'}, ${a}% são bons, contra ${b}% sem.`,n:`Baseado em ${on.length+off.length} dias avaliados.`})}});
  // dia da semana
  const wd=[0,0,0,0,0,0,0],wt=[0,0,0,0,0,0,0];for(const k of days){if(k===T)continue;const i=dayInfo(k);if(!i.total)continue;const g=parse(k).getDay();wd[g]+=i.done;wt[g]+=i.total}
  const okW=[0,1,2,3,4,5,6].filter(g=>wt[g]>=4);
  if(okW.length>=4){const r=g=>wd[g]/wt[g];const best=okW.reduce((a,b)=>r(b)>r(a)?b:a),worst=okW.reduce((a,b)=>r(b)<r(a)?b:a);
    if(r(best)-r(worst)>=.15)out.push({s:50,c:'var(--acc)',h:`Seu dia mais forte é <b>${WDL[best]}</b> (${pct(wd[best],wt[best])}% dos hábitos). O mais difícil é <b>${WDL[worst]}</b> (${pct(wd[worst],wt[worst])}%).`,n:'Planeje algo mais leve ou prepare-se melhor para esse dia.'})}
  // gratidão
  const gr=rated.filter(k=>dayRec(k).grat),ng=rated.filter(k=>!dayRec(k).grat);
  if(gr.length>=3&&ng.length>=2){const a=pct(gr.filter(good).length,gr.length),b=pct(ng.filter(good).length,ng.length);if(a-b>=10)out.push({s:a-b,c:'var(--gold)',h:`Nos dias em que você escreve gratidão, <b>${a}%</b> são bons, contra ${b}% nos outros.`,n:`${gr.length} dias com gratidão registrada.`})}
  // intenções
  const it=days.filter(k=>dayRec(k).intentDone!==undefined&&dayRec(k).intent);
  if(it.length>=3){const ok=it.filter(k=>dayRec(k).intentDone===true).length;out.push({s:20,c:PAL.azul,h:`Você cumpriu <b>${ok} de ${it.length}</b> intenções do dia (${pct(ok,it.length)}%).`,n:pct(ok,it.length)>=70?'Suas intenções estão no tamanho certo.':'Experimente intenções menores e mais concretas.'})}
  // tendência
  const rate=(a,b)=>{let d=0,t=0;for(let i=a;i<b;i++){const k=key(add(new Date(),-i));if(k<first)break;const x=dayInfo(k);d+=x.done;t+=x.total}return t?d/t:null};
  const r1=rate(1,8),r0=rate(8,15);
  if(r1!==null&&r0!==null){const df=Math.round((r1-r0)*100);if(Math.abs(df)>=10)out.push({s:15,c:df>0?'var(--acc)':'var(--warn)',h:df>0?`Você está em alta: <b>+${df} pontos</b> de constância nos últimos 7 dias em relação à semana anterior.`:`Sua constância caiu <b>${-df} pontos</b> nos últimos 7 dias. Que tal reduzir a meta por um tempo em vez de parar?`,n:'Comparação dos últimos 7 dias com os 7 anteriores.'})}
  // humor recente
  const last=rated.slice(-14);if(last.length>=5){const b=last.filter(k=>dayRec(k).rating==='ruim').length;const g=last.filter(good).length;out.push({s:10,c:'var(--good)',h:`Nas últimas duas semanas: <b>${g} dias bons</b>, ${last.length-g-b} medianos e ${b} ruins.`,n:''})}
  const rc={};let rn=0;for(const k of days.slice(-60)){const rr=dayRec(k).reason||{};for(const id in rr){if(dayRec(k).done?.[id]!=='j')continue;const x=rr[id]||'Sem motivo';rc[x]=(rc[x]||0)+1;rn++}}
  if(rn>=3){const top=Object.entries(rc).sort((a,b)=>b[1]-a[1])[0];out.push({s:12,c:'var(--mid)',h:`Seu imprevisto mais comum é <b>${esc(top[0])}</b> (${top[1]} de ${rn}).`,n:'Dá para se preparar? Uma versão mínima do hábito ajuda nesses dias.'})}
  out.sort((a,b)=>b.s-a.s);
  return {out,rated:rated.length};
}
function setHTML(el,h){if(el._h!==h){el._h=h;el.innerHTML=h}}
function renderJournal(){
  const gr=dayRec(jSel).grat||[];for(const i of [0,1,2]){const el=$('g'+i);if(document.activeElement!==el)el.value=gr[i]||''}
  const k=jSel,d=parse(k),T=todayK(),r=dayRec(k);
  $('jLabel').textContent=(k===T?'Hoje, ':WDL[d.getDay()].replace(/^./,c=>c.toUpperCase())+', ')+d.getDate()+' de '+MON[d.getMonth()];
  let sh='';for(let n=20;n>=0;n--){const dd=add(new Date(),-n),kk=key(dd),rr=dayRec(kk),c=rr.rating?RATE[rr.rating].c:(rr.note||rr.photos?.length?'var(--mute)':'transparent');
    sh+=`<button data-jday="${kk}" class="${kk===k?'on':''}" style="--c:${c}" aria-label="${WDL[dd.getDay()]} ${dd.getDate()}"><small>${WD[dd.getDay()]}</small><b>${dd.getDate()}</b><i></i></button>`}
  const S=$('jStrip'),sl=S.scrollLeft;if(S._h!==sh){S._h=sh;S.innerHTML=sh;S.scrollLeft=sl}
  setHTML($('jRate'),Object.entries(RATE).map(([id,x])=>`<button data-rate="${id}" style="--c:${x.c}" aria-pressed="${r.rating===id}">${face(id)}${x.t}</button>`).join(''));
  setHTML($('jPrompts'),PROMPTS.map((p,i)=>`<button data-pr="${i}">+ ${p}</button>`).join(''));
  const ta=$('jText');if(document.activeElement!==ta){ta.value=r.note||'';grow(ta)}
  const ph=r.photos||[];
  $('jPhCount').textContent=ph.length?ph.length+(ph.length===1?' foto':' fotos'):'';
  setHTML($('jPhotos'),(ph.length<12?`<button class="add" id="jAdd"${photos?'':' disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>${uploading?'Salvando…':'Foto'}</button>`:'')+ph.map((id,i)=>`<button data-ph="${i}" aria-label="Abrir foto ${i+1}"><img src="${esc(img(id))}" alt="" loading="lazy"></button>`).join(''));
  $('jUpl').textContent=photos?(uploading?'Salvando '+uploading+(uploading===1?' foto…':' fotos…'):''):'';
  const i=dayInfo(k);
  setHTML($('jHab'),i.hs.length?i.hs.map(h=>{const v=i.r.done?.[h.id];return `<button class="${v===true?'ok':v===false?'no':v==='j'?'jj':''}" data-jtog="${esc(h.id)}" aria-pressed="${v===true}" style="--c:${colorOf(h)}"><i></i>${esc(h.name)}</button>`}).join(''):'<span style="color:var(--mute);font-size:14px">Nenhum hábito neste dia</span>');
  setHTML($('jFilt'),[['','Todos'],...Object.entries(RATE).map(([a,b])=>[a,b.t]),['foto','Com fotos']].map(([v,t])=>`<button class="chip" data-jf="${v}" aria-pressed="${jFilter===v}" style="padding:0 14px">${t}</button>`).join(''));
  const all=[];for(const [mk,m] of Object.entries(docs))if(mk.startsWith('m_'))for(const [dk,rec] of Object.entries(m.days||{}))if(dk!==k&&(rec.note||rec.rating||rec.photos?.length))all.push([dk,rec]);
  all.sort((a,b)=>b[0].localeCompare(a[0]));
  const list=all.filter(([,x])=>!jFilter||(jFilter==='foto'?x.photos?.length:x.rating===jFilter)).slice(0,40);
  setHTML($('jList'),list.length?list.map(([dk,x])=>{const dd=parse(dk);return `<button class="entry" data-jday="${dk}" style="--c:${x.rating?RATE[x.rating]?.c||'var(--mute)':'var(--mute)'}">${face(x.rating,'fc')}<span><b>${dm(dd)} · ${WDL[dd.getDay()]}</b>${x.note?`<p>${esc(x.note)}</p>`:''}${x.photos?.length?`<span class="th">${x.photos.slice(0,4).map(id=>`<img src="${esc(img(id))}" alt="" loading="lazy">`).join('')}</span>`:''}</span></button>`}).join(''):`<p style="color:var(--mute);margin:8px 0 0">${jFilter?'Nenhuma entrada com esse filtro.':'Suas entradas aparecem aqui.'}</p>`);
  renderLb();
}
const REASONS=['Doença','Trabalho','Viagem','Família','Clima'];
const PROMPTS=['O que aprendi','Melhor momento','O que me desafiou','Como me senti','Amanhã quero'];
function grow(t){t.style.height='auto';t.style.height=Math.max(140,t.scrollHeight+4)+'px'}
let savedT;function saved(state){const el=$('jSaved');el.textContent=state==='saving'?'Salvando…':'Salvo ✓';clearTimeout(savedT);if(state!=='saving')savedT=setTimeout(()=>el.textContent='',2500)}
function renderLb(){
  const ph=dayRec(jSel).photos||[],L=$('lb');
  if(lbIdx===null||!ph[lbIdx]){L.hidden=true;lbIdx=null;lbDel=false;return}
  L.hidden=false;const src=img(ph[lbIdx]);if($('lbImg').getAttribute('src')!==src)$('lbImg').src=src;
  $('lbBot').innerHTML=lbDel?`<span>Excluir esta foto?</span><button class="btn danger sm" id="lbDelOk">Excluir</button><button class="btn ghost sm" id="lbDelNo" style="color:#fff">Manter</button>`
    :`${ph.length>1?`<button class="btn ghost sm" id="lbPrev" style="color:#fff">‹</button><span>${lbIdx+1} de ${ph.length}</span><button class="btn ghost sm" id="lbNext" style="color:#fff">›</button>`:''}<button class="btn ghost sm" id="lbDel" style="color:#fff">Excluir</button>`;
}
async function shrink(file){
  try{const bmp=await createImageBitmap(file,{imageOrientation:'from-image'});const M=1600,s=Math.min(1,M/Math.max(bmp.width,bmp.height));
    const c=document.createElement('canvas');c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
    return await new Promise(res=>c.toBlob(b=>res(b),'image/jpeg',.85))}catch(e){return null}
}
async function addPhotos(files){
  if(!photos||!canWrite())return;const k=jSel;let room=12-(dayRec(k).photos||[]).length;
  const fs=[...files].filter(f=>f.type.startsWith('image/')||!f.type).slice(0,Math.max(0,room));
  if(!fs.length){toast('Limite de 12 fotos por dia.');return}
  uploading=fs.length;renderJournal();
  for(const f of fs){
    try{let b=await shrink(f),opt={type:'image/jpeg'};if(!b){b=f;opt=['image/png','image/jpeg','image/gif','image/webp'].includes(f.type)?{type:f.type}:null}
      if(!opt)throw{code:'unsupported_type',message:'Formato de imagem não suportado.'};
      const res=await photos.add(b);blobUrl[res.id]=res.url;
      setDay(k,r=>{r.photos=[...(r.photos||[]),res.id]});
    }catch(e){toast(e&&e.code==='unsupported_type'?e.message:e&&e.name==='QuotaExceededError'?'Sem espaço livre no aparelho para fotos.':'Não consegui salvar a foto.')}
    uploading--;renderJournal();
  }
}
function renderSync(){
  const sy=mode==='error'?'Sem acesso aos dados':'';$('sync').textContent=sy;$('sync').hidden=!sy;
  const n=backupAge();$('bkLast').textContent=n===null?'nenhum backup ainda':n===0?'último backup hoje':n===1?'último backup ontem':'último backup há '+n+' dias';
  setHTML($('bkConfirm'),pendingRestore?`<div class="confirm">Restaurar ${esc(summary(pendingRestore))}? Isso substitui tudo o que está neste aparelho.<div class="row" style="margin-top:10px"><button class="btn danger sm" id="bkOk">Restaurar</button><button class="btn ghost sm" id="bkNo">Cancelar</button></div></div>`:'');
}
function habitRow(h,i,k){
  const v=i.r.done?.[h.id],dn=v===true,ms=v===false,jj=v==='j',s=habitStreak(h),av=isAvoid(h),why=i.r.reason?.[h.id];
  const sub=jj?'Imprevisto'+(why?' · '+esc(why):''):av?(dn?'Dia limpo':ms?'Recaída hoje':'Marque no fim do dia'):(esc(h.minutes)+' minutos'+(ms?' · não concluído':''));
  const panel=askMiss===h.id&&k===sel?`<div class="mpanel"><b>O que aconteceu?</b>
    <button class="mopt" data-mset="${esc(h.id)}" data-mv="no">${XS}<span><span>${av?'Caí':'Não fiz'}</span><small>${av?'Conta como recaída':'Conta como não concluído e zera a sequência'}</small></span></button>
    <div class="mj"><span class="mjt"><span>Imprevisto</span><small>Motivo externo: não conta contra você nem quebra a sequência</small></span>
    <div class="chips">${REASONS.map(x=>`<button class="chip" data-mset="${esc(h.id)}" data-mv="j" data-mr="${x}" style="padding:0 12px">${x}</button>`).join('')}</div>
    <form class="mform" data-mform="${esc(h.id)}"><input type="text" maxlength="80" placeholder="Outro motivo…" aria-label="Outro motivo"><button class="btn sm" type="submit">Salvar</button></form></div>
    <button class="btn ghost sm" data-mclose="1" style="justify-self:start">Cancelar</button></div>`:'';
  return `<div class="hrow${av?' avoid':''}" style="--c:${colorOf(h)}"><button class="habit${dn?' done':''}${ms?' miss':''}${jj?' just':''}" data-tog="${esc(h.id)}" aria-pressed="${dn}" aria-label="${esc(h.name)}: ${av?'evitei':'concluído'}"><span class="chk">${ms?XS:jj?'<b>–</b>':CHECK}</span><span><span class="hn">${esc(h.name)}</span><span class="hm">${sub}</span></span><span class="streak"><b>${s}</b>${av?(s===1?'dia limpo':'dias limpos'):(s===1?'dia seguido':'dias seguidos')}</span></button><button class="nox${jj?' j':''}" data-miss="${esc(h.id)}" aria-pressed="${ms||jj}" aria-label="${esc(h.name)}: ${av?'caí ou imprevisto':'não fiz ou imprevisto'}">${XS}</button></div>${panel}`;
}
function renderToday(){
  const k=sel,d=parse(k),isT=k===todayK();
  $('dayTitle').textContent=(isT?'Hoje, ':WDL[d.getDay()].replace(/^./,c=>c.toUpperCase())+', ')+d.getDate()+' de '+MON[d.getMonth()];
  // porquê
  const why=settings().why||'';
  if(!(whyEdit&&$('whyIn'))){
    $('whyBox').innerHTML=whyEdit?`<div class="why"><small>Meu porquê</small><textarea id="whyIn" maxlength="280" placeholder="Quem é o seu outro eu? Por que você está fazendo isso?">${esc(why)}</textarea><div class="row" style="margin-top:10px"><button class="btn sm" id="whySave">Salvar</button><button class="btn ghost sm" id="whyCancel">Cancelar</button></div></div>`
      :why?`<div class="why"><small>Meu porquê</small><q>${esc(why)}</q><button class="ed" id="whyEd" aria-label="Editar meu porquê">✎</button></div>`
      :loaded&&habits().length?`<button class="why empty" id="whyEd">+ Escreva seu porquê: quem é o seu outro eu?</button>`:'';
  }
  // foco da semana (definido na revisão da semana anterior)
  const thisW=key(monday(new Date())),prevW=key(add(parse(thisW),-7));
  const foc=review(prevW).focus;
  $('focusBox').innerHTML=foc?`<div class="focus">Foco da semana: <b>${esc(foc)}</b></div>`:'';
  // lembrete de revisão: domingo (semana atual) ou segunda (semana passada)
  const dw=new Date().getDay(),rw=dw===0?thisW:dw===1?prevW:null,rv=rw&&review(rw);
  $('bannerBox').innerHTML=habits().length&&rw&&!(rv.good||rv.improve||rv.focus)?`<a class="banner" href="#semana" data-rw="${rw}"><span>Hora da revisão semanal</span><span>→</span></a>`:'';
  const ready=letters().filter(l=>l.openOn<=todayK()&&!l.opened);
  if(ready.length)$('bannerBox').innerHTML=`<a class="banner" href="#cartas"><span>${ready.length===1?'Uma carta do seu eu do passado chegou':ready.length+' cartas do seu eu do passado chegaram'}</span><span>→</span></a>`+$('bannerBox').innerHTML;
  const age=backupAge(),old=habits().length&&(age===null?daysTo(firstK())<=-7:age>=14);
  if(old)$('bannerBox').innerHTML+=`<a class="banner" href="#habitos" data-bk="1"><span>${age===null?'Faça seu primeiro backup':'Seu último backup foi há '+age+' dias'}</span><span>→</span></a>`;
  if(installEvt)$('bannerBox').innerHTML+='<button class="banner" id="install"><span>Instalar na tela inicial</span><span>↓</span></button>';
  renderIntent();
  const i=dayInfo(k);
  $('ringTxt').textContent=i.done+'/'+i.total;
  $('ringArc').style.strokeDashoffset=326.7*(1-i.frac);
  const s=dayStreak();
  $('streakBig').innerHTML=s+' <span>'+(s===1?'dia':'dias')+'</span>';
  const pend=i.total-i.done-i.miss,nm=n=>n+' não concluído'+(n===1?'':'s');
  $('heroMsg').textContent=!i.total?'Nenhum hábito para este dia.':i.done===i.total?(isT?'Dia completo. O outro eu agradece.':'Dia completo.'):i.miss&&!pend?'Dia fechado com '+nm(i.miss)+'. Amanhã é outra chance.':(isT?(pend===1?'Falta 1':'Faltam '+pend)+' para fechar o dia.':i.done+' de '+i.total+' feitos.')+(i.miss?' '+nm(i.miss)+'.':'');
  const t=new Date();let w='';
  for(let n=6;n>=0;n--){const dd=add(t,-n),kk=key(dd),ii=dayInfo(kk);
    w+=`<button data-day="${kk}" class="${kk===k?'on ':''}${ii.total&&ii.done===ii.total?'f':ii.miss?'m':ii.done?'p':''}" aria-label="${WDL[dd.getDay()]} ${dd.getDate()}"><small>${WD[dd.getDay()]}</small><b>${dd.getDate()}</b><i></i></button>`}
  $('week').innerHTML=w;
  const L=$('todayList'),build=i.hs.filter(h=>!isAvoid(h)),avoid=i.hs.filter(isAvoid);
  $('listTitle').textContent='Construir';
  if(!habits().length){
    L.innerHTML=loaded?`<div class="card empty"><b style="font-size:17px;font-weight:700">Boas-vindas ao Outro eu</b><p>Traga seu histórico de um backup ou crie o primeiro hábito.</p><div class="row" style="justify-content:center"><button class="btn" id="bkPick2">Restaurar backup</button><a class="btn ghost" href="#habitos" style="text-decoration:none;display:inline-grid;place-items:center">Criar do zero</a></div></div></div>`:`<div class="card empty"><p>Carregando seus hábitos…</p></div>`;
  }else L.innerHTML=build.length?build.map(h=>habitRow(h,i,k)).join(''):`<div class="card empty"><p>Nada para construir neste dia.</p></div>`;
  $('avoidWrap').hidden=!avoid.length;
  $('avoidList').innerHTML=avoid.map(h=>habitRow(h,i,k)).join('');
}
function renderWeek(){
  const ws=parse(revW),we=add(ws,6),cur=key(monday(new Date()));
  $('wLabel').textContent=(revW===cur?'Esta semana · ':'')+dm(ws)+' a '+dm(we);
  $('wNext').disabled=revW>=cur;$('wPrev').disabled=revW<=key(monday(parse(firstK())));
  const a=weekStats(revW),b=weekStats(key(add(ws,-7)));
  $('wPct').textContent=a.rate===null?'–':Math.round(a.rate*100)+'%';
  const D=$('wDelta');
  if(a.rate===null||b.rate===null){D.className='delta eq';D.textContent=b.rate===null?'primeira semana':'sem dados'}
  else{const df=Math.round((a.rate-b.rate)*100);D.className='delta '+(df>0?'up':df<0?'down':'eq');D.textContent=(df>0?'+':'')+df+' pontos vs semana anterior'}
  $('wStats').innerHTML=[[a.perf,'dias completos'],[a.mins,'minutos'],[a.clean,'dias limpos']].map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('');
  const hs=habits(),T=todayK();
  const rows=hs.map((h,idx)=>{let sq='',dn=0,s=0;for(let i=0;i<7;i++){const kk=key(add(ws,i));if(kk<=T&&st(h,kk)==='j'&&sched0(h,kk)){sq+='<i class="j" title="Imprevisto"></i>';continue}if(kk>T||!sched(h,kk)){sq+='<i class="o"></i>';continue}s++;const v=st(h,kk);if(v===true)dn++;sq+=`<i class="${v===true?'d':v===false?'n':''}" title="${WD[add(ws,i).getDay()]}"></i>`}
    return{h,dn,s,html:`<div class="wh" style="--c:${colorOf(h,idx)}"><span class="nm"><span class="dot"></span>${esc(h.name)}</span><span class="sq">${sq}</span><small>${dn}/${s}</small></div>`}});
  $('wHabits').innerHTML=rows.length?rows.map(r=>r.html).join(''):'<p style="color:var(--mute);margin:0">Sem hábitos ainda.</p>';
  const rated=rows.filter(r=>r.s);let hl=[];
  if(rated.length){const by=rated.slice().sort((x,y)=>y.dn/y.s-x.dn/x.s);const top=by[0],low=by[by.length-1];
    hl.push(`<div>Destaque: <b>${esc(top.h.name)}</b>, ${top.dn} de ${top.s} dias.</div>`);
    if(low!==top&&low.dn/low.s<1)hl.push(`<div>Atenção: <b>${esc(low.h.name)}</b>, ${low.dn} de ${low.s} dias.</div>`);
    if(a.perf)hl.push(`<div>Você fechou <b>${a.perf} ${a.perf===1?'dia completo':'dias completos'}</b> nesta semana.</div>`)}
  else hl.push('<div>Ainda não há dias marcados nesta semana.</div>');
  $('wHl').innerHTML=hl.join('');
  const rv=review(revW);
  for(const el of document.querySelectorAll('.rv textarea'))if(document.activeElement!==el)el.value=rv[el.dataset.f]||'';
}
function renderEvo(){
  const T=todayK(),first=firstK(),{perf,mins}=totals();
  const stt=[['Sequência atual',dayStreak()+' d','k'],['Melhor sequência',bestStreak()+' d',''],['Dias completos',perf,''],['Tempo investido',mins>=120?(mins/60).toFixed(1).replace('.',',')+' h':mins+' min','']];
  $('stats').innerHTML=stt.map(([l,v,c])=>`<div class="stat ${c}"><b>${v}</b><span>${l}</span></div>`).join('');
  { const cw=key(monday(new Date())),wsx=weekStats(cw),rvx=review(cw);
    $('wCard').style.setProperty('--c','var(--acc)');
    $('wCard').innerHTML=`<svg class="fc" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="4"/><path d="M3 9h18M8 2v4M16 2v4"/></svg><div><b>Revisão semanal</b><span>${wsx.rate===null?'Sem dados nesta semana ainda':'Esta semana: '+Math.round(wsx.rate*100)+'% dos hábitos'}${rvx.good||rvx.improve||rvx.focus?' · reflexão feita':''}</span></div><em>→</em>`; }
  const I=insights();
  $('ins').innerHTML=I.out.length?I.out.slice(0,5).map(x=>`<div style="--c:${x.c}">${x.h}${x.n?`<small>${esc(x.n)}</small>`:''}</div>`).join(''):`<div class="wait">Seus padrões aparecem aqui conforme você marca hábitos e avalia os dias no Diário. ${I.rated<7?`Você tem ${I.rated} de 7 dias avaliados para os primeiros insights.`:'Continue registrando.'}</div>`;
  // conquistas
  const A=achievements(),got=A.filter(a=>a.got);
  $('achCount').textContent=got.length+' de '+A.length;
  const nx=A.filter(a=>!a.got).sort((x,y)=>y.val/y.goal-x.val/x.goal)[0];
  $('achNext').innerHTML=nx?`<div class="next" style="--c:${nx.c}"><div class="md">${esc(nx.lbl)}</div><div><p>Próxima: <b>${esc(nx.title)}</b> · ${nx.val} de ${nx.goal}</p><div class="track"><i style="width:${Math.round(nx.val/nx.goal*100)}%"></i></div></div></div>`:'';
  const L=[...got,...A.filter(a=>!a.got)],show=achAll?L:L.slice(0,Math.max(6,got.length+3>9?9:got.length+3));
  $('ach').innerHTML=show.map(a=>`<div class="badge${a.got?'':' off'}" style="--c:${a.c}"><div class="md">${esc(a.lbl)}</div><b>${esc(a.title)}</b><span>${a.got?esc(a.desc):a.val+' de '+a.goal}</span></div>`).join('')+(L.length>show.length||achAll?`<button class="btn ghost sm" id="achMore" style="grid-column:1/-1;justify-self:center">${achAll?'Mostrar menos':'Ver todas as '+A.length}</button>`:'');
  if(loaded){const ids=new Set(got.map(a=>a.id));if(achSeen===null)achSeen=ids;else{for(const a of got)if(!achSeen.has(a.id)){toast('Conquista desbloqueada: '+a.title);achSeen.add(a.id)}}}
  // heatmap
  const t=new Date(),dow=(t.getDay()+6)%7,start=add(t,-(19*7+dow));let h='';
  for(let i=0;i<140;i++){const d=add(start,i),kk=key(d);
    if(kk>T){h+='<i class="x"></i>';continue}
    const ii=dayInfo(kk),lv=!ii.total||!ii.done?0:ii.done===ii.total?3:ii.frac>=.5?2:1;
    h+=`<i class="${lv?'l'+lv:ii.miss?'m':''}${kk===T?' t':''}" title="${dm(d)}: ${ii.done}/${ii.total}"></i>`}
  $('heat').innerHTML=h;
  const hs=habits();
  $('rates').innerHTML=hs.length?hs.map((x,idx)=>{let s=0,dn=0,nf=0,jn=0;for(let i=0;i<30;i++){const kk=key(add(t,-i));if(sched0(x,kk)&&st(x,kk)==='j')jn++;if(sched(x,kk)){s++;const v=st(x,kk);if(v===true)dn++;else if(v===false)nf++}}
    const p=s?Math.round(dn/s*100):0;return `<div class="bar" style="--c:${colorOf(x,idx)}"><label><span><span class="dot"></span>${esc(x.name)}</span><span class="r">${dn} de ${s}${nf?' · '+nf+(isAvoid(x)?' recaída'+(nf>1?'s':''):' não'):''}${jn?' · '+jn+' imprev.':''} · ${p}%</span></label><div class="track"><i style="width:${p}%"></i></div></div>`}).join(''):'<p style="margin:0;color:var(--mute)">Adicione hábitos para ver sua constância.</p>';
  const cnt={bom:0,mediano:0,ruim:0};let rated=0;for(let i=0;i<30;i++){const v=dayRec(key(add(t,-i))).rating;if(cnt[v]!==undefined){cnt[v]++;rated++}}
  $('moodBox').innerHTML=rated?`<div class="mood">${Object.entries(cnt).filter(([,n])=>n).map(([k2,n])=>`<i style="width:${n/rated*100}%;background:${RATE[k2].c}"></i>`).join('')}</div><div class="mlg">${Object.entries(cnt).map(([k2,n])=>`<span><i style="background:${RATE[k2].c}"></i>${RATE[k2].t}: ${n}</span>`).join('')}</div>`:'<p style="margin:0;color:var(--mute)">Avalie seus dias no Diário para ver aqui.</p>';
}
function renderHabits(){
  const hs=habits();
  $('habList').innerHTML=hs.length?hs.map((h,i)=>`<div class="card" style="--c:${colorOf(h,i)}"><div class="hcard"><div class="t"><span class="dot"></span><span><span class="hn">${esc(h.name)}${isAvoid(h)?'<span class="tag">evitar</span>':''}</span><span class="hm">${isAvoid(h)?'':esc(h.minutes)+' min · '}${(h.days||[]).length===7?'todos os dias':(h.days||[]).slice().sort((a,b)=>((a+6)%7)-((b+6)%7)).map(x=>WD[x]).join(', ')}</span></span></div>
    <button class="ico" data-up="${esc(h.id)}" aria-label="Subir" ${i?'':'disabled'}>↑</button><button class="ico" data-down="${esc(h.id)}" aria-label="Descer" ${i<hs.length-1?'':'disabled'}>↓</button><button class="ico" data-edit="${esc(h.id)}" aria-label="Editar">✎</button><button class="ico" data-del="${esc(h.id)}" aria-label="Excluir">✕</button></div>
    ${confirmDel===h.id?`<div class="confirm">Excluir "${esc(h.name)}"? O histórico desse hábito some das estatísticas.<div class="row" style="margin-top:10px"><button class="btn danger sm" data-delok="${esc(h.id)}">Excluir</button><button class="btn ghost sm" data-delno="1">Manter</button></div></div>`:''}</div>`).join(''):'<div class="card empty"><p style="margin:0">Nenhum hábito ainda. Crie o primeiro abaixo.</p></div>';
}
function renderForm(days){
  if(days)$('fDays').innerHTML=[1,2,3,4,5,6,0].map(x=>`<button type="button" class="chip" data-wd="${x}" aria-pressed="${days.includes(x)}">${WD[x]}</button>`).join('');
  $('fColor').innerHTML=PALK.map(c=>`<button type="button" class="sw" data-col="${c}" style="--c:${PAL[c]}" aria-label="${c}" aria-pressed="${fCol===c}"></button>`).join('');
  for(const b of document.querySelectorAll('#fKind button'))b.setAttribute('aria-pressed',b.dataset.kind===fKind);
  $('fMinWrap').hidden=fKind==='avoid';
  $('fHint').textContent=fKind==='avoid'?'Algo que você quer deixar de fazer. Marque ✓ nos dias em que conseguiu evitar e ✕ quando cair.':'Algo que você quer fazer com frequência, com uma meta de minutos.';
  $('fName').placeholder=fKind==='avoid'?'Ex.: Celular antes de dormir':'Ex.: Meditação';
}

/* ---------- eventos ---------- */
let toastT;function toast(m){const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),2800)}
function canWrite(){if(!loaded){toast('Aguarde carregar seus dados.');return false}return true}
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
let r_prev='';

document.addEventListener('click',e=>{
  const b=e.target.closest('button,a');if(!b)return;
  const D=b.dataset;
  if(D.day){sel=D.day;renderToday();return}
  if(D.intent!==undefined){if(!canWrite())return;const v=D.intent==='1';setDay(sel,r=>{r.intentDone=r.intentDone===v?undefined:v});return}
  if(b.id==='intentEd'){intentEdit=true;renderIntent();$('intentIn')?.focus();return}
  if(b.id==='lNew'){composing=true;renderLetters();$('lText')?.focus();return}
  if(b.id==='lCancel'){composing=false;$('letters').innerHTML='';renderLetters();return}
  if(D.lp){lPeriod=+D.lp;renderLetters();return}
  if(b.id==='lSeal'){if(!canWrite())return;const t=$('lText').value.trim();if(!t){toast('Escreva algo antes de selar.');return}composing=false;$('lText').blur();
    const on=key(addMonths(new Date(),lPeriod));save('l_'+uid(),{text:t,created:todayK(),openOn:on,opened:false});toast('Carta selada até '+dm(parse(on))+'/'+parse(on).getFullYear());return}
  if(D.lopen){if(!canWrite())return;const l=docs[D.lopen];openL[D.lopen]=true;save(D.lopen,{...l,opened:true,openedAt:todayK()});return}
  if(D.lread){openL[D.lread]=!openL[D.lread];renderLetters();return}
  if(D.ldel){confirmL=D.ldel;renderLetters();return}
  if(D.ldelno){confirmL=null;renderLetters();return}
  if(D.ldelok){if(!canWrite())return;confirmL=null;save(D.ldelok,null);toast('Carta excluída');return}
  if(D.jday){jSel=D.jday;lbIdx=null;if(b.tagName!=='A'){const inStrip=!!b.closest('#jStrip');renderJournal();if(!inStrip)window.scrollTo(0,0)}return}
  if(D.rate){if(!canWrite())return;const v=D.rate;setDay(jSel,r=>{r.rating=r.rating===v?'':v});saved();return}
  if(D.jtog){if(!canWrite())return;const id=D.jtog;setDay(jSel,r=>{const v=r.done[id];if(v===true)r.done[id]=false;else if(v===false||v==='j')delete r.done[id];else r.done[id]=true});return}
  if(D.pr!==undefined){const t=$('jText'),p=PROMPTS[+D.pr]+': ';t.value=(t.value.trim()?t.value.replace(/\s+$/,'')+'\n\n':'')+p;grow(t);t.focus();t.setSelectionRange(t.value.length,t.value.length);t.dispatchEvent(new Event('input'));return}
  if(D.jf!==undefined){jFilter=D.jf;renderJournal();return}
  if(D.ph!==undefined){lbIdx=+D.ph;lbDel=false;renderLb();return}
  if(b.id==='jAdd'){$('jFile').click();return}
  if(b.id==='lbClose'){lbIdx=null;renderLb();return}
  if(b.id==='lbPrev'||b.id==='lbNext'){const n=(dayRec(jSel).photos||[]).length;lbIdx=(lbIdx+(b.id==='lbPrev'?-1:1)+n)%n;renderLb();return}
  if(b.id==='lbDel'){lbDel=true;renderLb();return}
  if(b.id==='lbDelNo'){lbDel=false;renderLb();return}
  if(b.id==='lbDelOk'){if(!canWrite())return;const k=jSel,id=(dayRec(k).photos||[])[lbIdx];lbIdx=null;lbDel=false;setDay(k,r=>{r.photos=(r.photos||[]).filter(x=>x!==id)});if(photos&&id)photos.delete(id).catch(()=>{});toast('Foto excluída');return}
  if(D.rw){revW=D.rw;return}
  if(D.tog){if(!canWrite())return;const id=D.tog;setDay(sel,r=>{if(r.done[id]===true)delete r.done[id];else r.done[id]=true});
    const i=dayInfo(sel);if(i.total&&i.done===i.total&&r_prev!==sel){r_prev=sel;toast(sel===todayK()?'Dia completo! ✓':'Dia completo')}else if(i.done<i.total)r_prev='';return}
  if(D.miss){if(!canWrite())return;const id=D.miss,v=dayRec(sel).done?.[id];if(v===false||v==='j'){askMiss=null;setDay(sel,r=>{delete r.done[id]})}else{askMiss=askMiss===id?null:id;renderToday()}return}
  if(D.mclose){askMiss=null;renderToday();return}
  if(D.mset){if(!canWrite())return;const id=D.mset;askMiss=null;if(D.mv==='no')setDay(sel,r=>{r.done[id]=false});else{setDay(sel,r=>{r.done[id]='j';r.reason=r.reason||{};r.reason[id]=D.mr||''});toast('Imprevisto registrado. Sua sequência continua.')}return}
  if(b.id==='bkPick'||b.id==='bkPick2'){if(canWrite())$('bkFile').click();return}
  if(b.id==='bkShare'||b.id==='bkDown'){if(canWrite())backup(b.id==='bkShare');return}
  if(b.id==='bkNo'){pendingRestore=null;renderSync();return}
  if(b.id==='bkOk'){restore();return}
  if(b.id==='install'){const ev=installEvt;installEvt=null;ev.prompt();renderToday();return}
  if(D.bk){setTimeout(()=>$('bkShare').scrollIntoView({block:'center'}),50);return}
  if(b.id==='whyEd'){whyEdit=true;renderToday();$('whyIn')?.focus();return}
  if(b.id==='whyCancel'){whyEdit=false;$('whyBox').innerHTML='';renderToday();return}
  if(b.id==='whySave'){if(!canWrite())return;const v=$('whyIn').value.trim();whyEdit=false;$('whyBox').innerHTML='';save('settings',{...settings(),why:v});return}
  if(b.id==='achMore'){achAll=!achAll;renderEvo();return}
  if(b.id==='wPrev'){revW=key(add(parse(revW),-7));renderWeek();return}
  if(b.id==='wNext'){revW=key(add(parse(revW),7));renderWeek();return}
  if(D.up||D.down){const hs=habits(),i=hs.findIndex(h=>h.id===(D.up||D.down)),j=D.up?i-1:i+1;if(j<0||j>=hs.length)return;
    hs.forEach((h,n)=>h.order=n);[hs[i].order,hs[j].order]=[hs[j].order,hs[i].order];
    hs.forEach(h=>{const{id,...body}=h;if(docs[id].order!==body.order)save(id,body)});return}
  if(D.edit){const h=docs[D.edit],i=habits().findIndex(x=>x.id===D.edit);editing=D.edit;fKind=h.kind==='avoid'?'avoid':'build';fCol=h.color||PALK[i%PALK.length];$('fName').value=h.name;$('fMin').value=h.minutes||10;renderForm(h.days||[]);$('formTitle').textContent='Editar hábito';$('fSubmit').textContent='Salvar';$('fCancel').hidden=false;$('hform').scrollIntoView({behavior:'smooth',block:'center'});return}
  if(D.del){confirmDel=D.del;renderHabits();return}
  if(D.delno){confirmDel=null;renderHabits();return}
  if(D.delok){if(!canWrite())return;confirmDel=null;save(D.delok,null);toast('Hábito excluído');if(editing===D.delok)resetForm();return}
  if(D.wd){b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');return}
  if(D.kind){fKind=D.kind;renderForm();return}
  if(D.col){fCol=D.col;renderForm();return}
  if(b.id==='fCancel'){resetForm();return}
});
function nextColor(){const used=habits().map((h,i)=>h.color||PALK[i%PALK.length]);return PALK.find(c=>!used.includes(c))||PALK[habits().length%PALK.length]}
function resetForm(){editing=null;$('hform').reset();$('fMin').value=10;fKind='build';fCol=nextColor();renderForm([0,1,2,3,4,5,6]);$('formTitle').textContent='Novo hábito';$('fSubmit').textContent='Adicionar hábito';$('fCancel').hidden=true}
$('hform').addEventListener('submit',e=>{
  e.preventDefault();if(!canWrite())return;
  const name=$('fName').value.trim(),min=Math.max(1,Math.min(600,parseInt($('fMin').value)||10));
  const days=[...document.querySelectorAll('#fDays [aria-pressed=true]')].map(x=>+x.dataset.wd);
  if(!name)return;if(!days.length){toast('Escolha pelo menos um dia.');return}
  const body={name,days,kind:fKind,color:fCol||nextColor()};if(fKind==='build')body.minutes=min;
  if(editing){const h=structuredClone(docs[editing]);delete h.minutes;Object.assign(h,body);save(editing,h);toast('Hábito atualizado')}
  else{const hs=habits();save('h_'+uid(),{...body,created:todayK(),order:hs.length?Math.max(...hs.map(h=>h.order??0))+1:0});toast('Hábito criado')}
  resetForm();
});
// textos com gravação automática
function debounced(el,getKey,write){let tm=null,k0=null;
  const commit=()=>{if(tm){clearTimeout(tm);tm=null;if(canWrite())write(k0,el.value)}};
  el.addEventListener('input',()=>{k0=getKey();clearTimeout(tm);tm=setTimeout(commit,800)});
  el.addEventListener('blur',commit)}
document.addEventListener('submit',e=>{const mf=e.target.dataset.mform;if(mf){e.preventDefault();if(!canWrite())return;const v=e.target.querySelector('input').value.trim();if(!v){e.target.querySelector('input').focus();return}askMiss=null;setDay(sel,r=>{r.done[mf]='j';r.reason=r.reason||{};r.reason[mf]=v});toast('Imprevisto registrado. Sua sequência continua.');return}});
document.addEventListener('submit',e=>{if(e.target.id!=='intentForm')return;e.preventDefault();if(!canWrite())return;const v=$('intentIn').value.trim();intentEdit=false;$('intentIn').blur();setDay(sel,r=>{if(r.intent!==v)delete r.intentDone;r.intent=v})});
for(const i of [0,1,2])debounced($('g'+i),()=>jSel,(k,v)=>{const g=[...(dayRec(k).grat||['','',''])];while(g.length<3)g.push('');if(g[i]===v.trim()){saved();return}g[i]=v.trim();setDay(k,r=>{r.grat=g});saved()});
debounced($('jText'),()=>jSel,(k,v)=>{if((dayRec(k).note||'')!==v)setDay(k,r=>{r.note=v.trim()?v:''});saved()});
$('jText').addEventListener('input',e=>{grow(e.target);saved('saving')});
for(const i of [0,1,2]){$('g'+i).addEventListener('input',()=>saved('saving'));$('g'+i).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();(i<2?$('g'+(i+1)):$('g'+i)).focus();if(i===2)$('g2').blur()}})}
$('jFile').addEventListener('change',e=>{const f=e.target.files;if(f&&f.length)addPhotos(f);e.target.value=''});
addEventListener('keydown',e=>{if(lbIdx===null)return;if(e.key==='Escape'){lbIdx=null;renderLb()}else if(e.key==='ArrowLeft')$('lbPrev')?.click();else if(e.key==='ArrowRight')$('lbNext')?.click()});
for(const el of document.querySelectorAll('.rv textarea'))debounced(el,()=>revW,(wk,v)=>{const r=review(wk);if((r[el.dataset.f]||'')===v)return;const n={...r,[el.dataset.f]:v};if(!n.good&&!n.improve&&!n.focus)save('w_'+wk,null);else save('w_'+wk,n)});

/* ---------- backup ---------- */
function backupAge(){const k=localStorage.getItem(LS_BACKUP);return k?Math.max(0,-daysTo(k)):null}
async function backup(share){
  try{
    const name='outro-eu-backup-'+todayK()+'.txt',file=new File([await pack(await store.dump())],name,{type:'text/plain'});
    let sent=false;
    if(share&&navigator.canShare?.({files:[file]})){
      try{await navigator.share({files:[file],title:name});sent=true}catch(e){if(e.name==='AbortError')return}
    }
    if(!sent){const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('Backup salvo em Downloads')}
    localStorage.setItem(LS_BACKUP,todayK());render();
  }catch(e){toast('Não consegui gerar o backup.')}
}
$('bkFile').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{pendingRestore=await unpack(await f.text())}catch(err){pendingRestore=null;toast('Este arquivo não é um backup do Outro eu.');renderSync();return}
  location.hash='habitos';renderSync();setTimeout(()=>$('bkConfirm').scrollIntoView({block:'center'}),50);
});
async function restore(){
  const b=pendingRestore;pendingRestore=null;if(!b)return;
  try{await store.replace(b)}catch(e){toast('Não consegui restaurar. Nada foi alterado.');renderSync();return}
  if(b.exportedOn)localStorage.setItem(LS_BACKUP,b.exportedOn);
  await reload();achSeen=null;render();location.hash='hoje';toast('Histórico restaurado');
}

/* ---------- rotas ---------- */
const VIEWS=['hoje','diario','cartas','semana','evolucao','habitos'];
function route(){const v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'hoje';
  for(const s of document.querySelectorAll('main>section'))s.hidden=s.id!=='v-'+v;
  const par={cartas:'diario',semana:'evolucao',habitos:'hoje'}[v]||v;
  for(const a of document.querySelectorAll('nav a'))a.classList.toggle('on',a.dataset.v===par);
  if(v==='semana')renderWeek();
  if(v==='diario')renderJournal();
  if(v==='cartas')renderLetters();
  if(v==='diario'){const st=$('jStrip');st.scrollLeft=st.scrollWidth}
  if(v==='habitos'&&!editing){fCol=nextColor();renderForm()}
  window.scrollTo(0,0)}
addEventListener('hashchange',route);

let lastT=todayK();
setInterval(()=>{const t=todayK();if(t!==lastT){if(sel===lastT)sel=t;lastT=t;render()}},60000);

/* ---------- início ---------- */
fCol=nextColor();renderForm([0,1,2,3,4,5,6]);route();render();
async function reload(){
  const d=await store.dump();
  for(const id in blobUrl){URL.revokeObjectURL(blobUrl[id]);delete blobUrl[id]}
  for(const [id,blob] of Object.entries(d.photos))blobUrl[id]=URL.createObjectURL(blob);
  docs=d.docs;
  for(const k in queue)if(queue[k].body===null)delete docs[k];else docs[k]=queue[k].body;
}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;renderToday()});
addEventListener('appinstalled',()=>{installEvt=null;renderToday()});
(async()=>{
  try{
    store=await openStore(async()=>{await reload();render()});
    col=store.docs;photos=store.photos;
    await reload();loaded=true;mode='ready';
    if(!editing){fCol=nextColor();renderForm()}
  }catch(e){mode='error';toast('Não consegui abrir seus dados neste aparelho.')}
  render();
  navigator.storage?.persist?.().catch(()=>{});
  navigator.serviceWorker?.register('sw.js').catch(()=>{});
})();
