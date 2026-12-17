// Only loaded by the separated static example. No network or personal data.
window.MiroSample=(()=>{
 const key='miro-family-sample-v1';
 const who=sessionStorage.getItem('miro-sample-person')==='b'?'b':'a',other=who==='b'?'a':'b';
 const all={a:['weg','kueste','berg','abend'],b:['see','wald']};
 const meta=id=>({id,date:'2025-06-1'+Object.keys(DEMO_IMAGES).indexOf(id)+'T12:00:00',width:id==='weg'?933:1400,height:id==='weg'?1400:933,supported:true});
 function read(){
  const raw=localStorage.getItem(key);
  if(raw)return JSON.parse(raw);
  const data={books:{a:{},b:{}},shares:{a:{coast:{name:'Am Meer',ids:['kueste']}},b:{lake:{name:'Am Bergsee',ids:['see','wald']}}}};
  const items=all.a.map(id=>({...meta(id),id:'immich-'+id,date:Date.parse(meta(id).date),name:id,dateSource:'Aufnahmedatum',edit:{...S.defaults}}));
  const plan=A.plan(items,{reviewed:true,fmt:'21x21'});
  const book={order:plan.order,title:'Sommer unterwegs',layout:'mix',format:'21x21',pageLooks:plan.looks,assistPlan:plan};
  data.books.a.summer={id:'summer',title:book.title,updated:Date.now(),version:1,book,refs:book.order.map(id=>({id:id.slice(7),album:null}))};
  write(data);return data;
 }
 function write(data){localStorage.setItem(key,JSON.stringify(data));}
 async function request(action,p){
  const data=read(),books=data.books[who],own=data.shares[who],incoming=data.shares[other];
  if(action==='drafts')return Object.values(books).sort((a,b)=>b.updated-a.updated);
  if(action==='open')return books[p.id];
  if(action==='save'){
   if((books[p.id]?.version||0)!==p.version)return {conflict:true};
   books[p.id]={id:p.id,title:p.doc.book.title,updated:Date.now(),version:p.version+1,...p.doc};
   write(data);return books[p.id];
  }
  if(action==='albums'||action==='outgoing')return Object.entries(action==='albums'?incoming:own).map(([id,v])=>({id,name:v.name}));
  if(action==='share'){
   if(!p.ids.every(id=>all[who].includes(id)))throw Error();
   own[crypto.randomUUID()]={name:p.name,ids:p.ids};write(data);return {};
  }
  if(action==='revoke'){delete own[p.id];write(data);return {};}
  const ids=p.album?incoming[p.album]?.ids:all[who];
  if(!ids)throw Error();
  if(action==='list')return {items:ids.map(meta).filter(row=>!p.month||row.date.startsWith(p.month)),cursor:null};
  if(!ids.includes(p.id))throw Error();
  if(action==='resolve')return meta(p.id);
  const bytes=Uint8Array.from(atob(DEMO_IMAGES[p.id].split(',')[1]),c=>c.charCodeAt(0));
  return new Blob([bytes],{type:'image/jpeg'});
 }
 return {request,person:who==='a'?'Alex':'Sam',swap(){sessionStorage.setItem('miro-sample-person',other);location.reload();}};
})();
