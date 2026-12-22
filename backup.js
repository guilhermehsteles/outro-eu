// Formato do backup: um JSON com os documentos e as fotos em base64.
const APP='outro-eu',FORMAT=1;
const DOC_ID=/^(h_[\w-]+|l_[\w-]+|m_\d{4}-\d{2}|w_\d{4}-\d{2}-\d{2}|settings)$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);

const toBase64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>no(r.error);r.readAsDataURL(blob)});
const toBlob=(data,type)=>new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type});

export async function pack({docs,photos}){
  const out={};
  for(const [id,blob] of Object.entries(photos))out[id]={type:blob.type,data:await toBase64(blob)};
  const d=new Date(),pad=n=>String(n).padStart(2,'0');
  return JSON.stringify({app:APP,format:FORMAT,exportedOn:`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,docs,photos:out});
}

export async function unpack(text){
  const b=JSON.parse(text);
  if(!isObj(b)||b.app!==APP||b.format!==FORMAT||!isObj(b.docs)||!isObj(b.photos))throw new Error('formato');
  for(const [id,body] of Object.entries(b.docs)){
    if(!DOC_ID.test(id)||!isObj(body))throw new Error('documento '+id);
    if(id.startsWith('h_')&&!(typeof body.name==='string'&&DAY.test(body.created)))throw new Error('hábito '+id);
    if(id.startsWith('m_')&&!(isObj(body.days)&&Object.entries(body.days).every(([k,r])=>DAY.test(k)&&isObj(r))))throw new Error('mês '+id);
    if(id.startsWith('l_')&&!(typeof body.text==='string'&&DAY.test(body.openOn)&&DAY.test(body.created)))throw new Error('carta '+id);
  }
  const photos={};
  for(const [id,p] of Object.entries(b.photos)){
    if(!/^image\/(jpeg|png|webp|gif)$/.test(p?.type))throw new Error('foto '+id);
    photos[id]=toBlob(p.data,p.type);
  }
  return{docs:b.docs,photos,exportedOn:DAY.test(b.exportedOn)?b.exportedOn:null};
}

export function summary({docs,photos}){
  const count=p=>Object.keys(docs).filter(k=>k.startsWith(p)).length;
  const days=Object.entries(docs).filter(([k])=>k.startsWith('m_')).reduce((n,[,m])=>n+Object.keys(m.days).length,0);
  const pl=(n,one,many)=>n+' '+(n===1?one:many);
  return[pl(count('h_'),'hábito','hábitos'),pl(days,'dia registrado','dias registrados'),pl(count('l_'),'carta','cartas'),pl(Object.keys(photos).length,'foto','fotos')].join(', ');
}
