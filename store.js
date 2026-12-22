// Dados do app no IndexedDB deste aparelho: "docs" (hábitos, meses, revisões, cartas) e "photos" (imagens do diário).
const DB='outro-eu',VERSION=1;
const done=tx=>new Promise((ok,no)=>{tx.oncomplete=()=>ok();tx.onabort=tx.onerror=()=>no(tx.error)});
const result=rq=>new Promise((ok,no)=>{rq.onsuccess=()=>ok(rq.result);rq.onerror=()=>no(rq.error)});

function open(){
  return new Promise((ok,no)=>{
    const rq=indexedDB.open(DB,VERSION);
    rq.onupgradeneeded=()=>{rq.result.createObjectStore('docs');rq.result.createObjectStore('photos')};
    rq.onsuccess=()=>ok(rq.result);
    rq.onerror=()=>no(rq.error);
  });
}

// onOtherTab é chamado quando outra janela do app grava algo, para esta não trabalhar com dados antigos.
export async function openStore(onOtherTab){
  const db=await open();
  const channel=new BroadcastChannel(DB);
  channel.onmessage=onOtherTab;
  const write=async(stores,fn)=>{
    const tx=db.transaction(stores,'readwrite',{durability:'strict'}),end=done(tx);
    fn(tx);
    await end;
    channel.postMessage('changed');
  };
  return{
    docs:{doc:id=>({
      set:body=>write('docs',tx=>tx.objectStore('docs').put(body,id)),
      delete:()=>write('docs',tx=>tx.objectStore('docs').delete(id)),
    })},
    photos:{
      async add(blob){const id=crypto.randomUUID();await write('photos',tx=>tx.objectStore('photos').put(blob,id));return{id,url:URL.createObjectURL(blob)}},
      delete:id=>write('photos',tx=>tx.objectStore('photos').delete(id)),
    },
    async dump(){
      const tx=db.transaction(['docs','photos']),out={};
      const [dk,dv,pk,pv]=await Promise.all(['docs','photos'].flatMap(s=>[result(tx.objectStore(s).getAllKeys()),result(tx.objectStore(s).getAll())]));
      out.docs=Object.fromEntries(dk.map((k,i)=>[k,dv[i]]));
      out.photos=Object.fromEntries(pk.map((k,i)=>[k,pv[i]]));
      return out;
    },
    // Uma única transação: ou troca tudo, ou não muda nada.
    replace:({docs,photos})=>write(['docs','photos'],tx=>{
      for(const [name,items] of [['docs',docs],['photos',photos]]){
        const s=tx.objectStore(name);s.clear();
        for(const [k,v] of Object.entries(items))s.put(v,k);
      }
    }),
  };
}
