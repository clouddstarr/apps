(function(root){
'use strict';
const tag='MIROBK01', limit=100*1024*1024, perFile=65*1024*1024, maxPhotos=120, headerMax=1024*1024;
const formats=['19x19','21x21','28x28','21x28','28x21'], kinds=['cover','single','pair','three'];
function check(ok,text='Die Miro-Projektdatei ist unvollständig oder ungültig.'){if(!ok)throw Error(text);}
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const safeText=(x,max)=>typeof x==='string'&&x.length<=max;
const safeId=x=>safeText(x,2048)&&x.length>0;
const mime=x=>/^image\/(?:jpeg|png|webp|avif|heic|heif|heic-sequence|heif-sequence)$/.test(x||'')?x:'';
function guardTree(root){
 const q=[[root,0]];let n=0;
 while(q.length){const [x,depth]=q.pop();check(++n<60000&&depth<16);if(!x||typeof x!=='object')continue;
  for(const [key,val] of Object.entries(x)){check(!['__proto__','constructor','prototype'].includes(key));q.push([val,depth+1]);}
 }
}
function validate(m){
 guardTree(m);check(obj(m)&&m.formatVersion===1&&obj(m.book)&&Array.isArray(m.media)&&m.media.length>0&&m.media.length<=maxPhotos);
 const ids=new Set();
 for(const x of m.media){
  check(obj(x)&&safeId(x.id)&&!ids.has(x.id)&&safeText(x.name,300)&&x.name.length&&safeText(x.type,40)&&(x.type===''||mime(x.type)===x.type)&&Number.isSafeInteger(x.bytes)&&x.bytes>0&&x.bytes<=perFile);
  if(x.date!==undefined)check(Number.isFinite(x.date)&&Math.abs(x.date)<=8640000000000000);
  if(x.edit!==undefined)check(obj(x.edit));
  ids.add(x.id);
 }
 const b=m.book;
 check(safeText(b.title,70)&&formats.includes(b.format)&&['mix','one','two'].includes(b.layout)&&Array.isArray(b.order)&&b.order.length===ids.size&&new Set(b.order).size===ids.size&&b.order.every(id=>ids.has(id))&&obj(b.pageLooks));
 for(const [key,val] of Object.entries(b.pageLooks)){
  let page;try{page=JSON.parse(key);}catch{}
  check(Array.isArray(page)&&page.length>=2&&page.length<=4&&kinds.includes(page[0])&&page.slice(1).every(id=>ids.has(id))&&obj(val)&&Array.isArray(val.ids)&&val.ids.length===page.length-1&&val.ids.every(id=>page.slice(1).includes(id))&&Array.isArray(val.frames)&&val.frames.length===val.ids.length&&val.frames.every(f=>Array.isArray(f)&&f.length===4&&f.every(Number.isFinite)));
 }
 if(b.assistPlan!==null){
  const a=b.assistPlan;check(obj(a)&&ids.has(a.cover)&&Array.isArray(a.pages)&&a.pages.length<=maxPhotos&&Array.isArray(a.chapters)&&a.chapters.length<=maxPhotos&&obj(a.report));
  for(const p of a.pages)check(obj(p)&&Array.isArray(p.ids)&&p.ids.length<=3&&p.ids.every(id=>ids.has(id)));
  for(const c of a.chapters)check(obj(c)&&safeText(c.label,280)&&safeText(c.range,200)&&(c.coverOnly===true||(Number.isInteger(c.page)&&c.page>0&&c.page<=a.pages.length)));
 }
 return m;
}
function serialize(book,entries){
 check(entries.length>0&&entries.length<=maxPhotos,'Für die Sicherung sind 1 bis '+maxPhotos+' Buchfotos möglich.');
 const media=entries.map(({blob,...x})=>({...x,bytes:blob.size,type:mime(blob.type)}));
 const manifest=validate({formatVersion:1,book,media});
 const json=new TextEncoder().encode(JSON.stringify(manifest)),head=new Uint8Array(12);
 check(json.length<=headerMax&&12+json.length+media.reduce((sum,m)=>sum+m.bytes,0)<=limit,'Das Fotobuch ist zu groß für eine Sicherung (maximal 100 MB).');
 head.set(new TextEncoder().encode(tag));new DataView(head.buffer).setUint32(8,json.length,true);
 return new Blob([head,json,...entries.map(x=>x.blob)],{type:'application/octet-stream'});
}
async function deserialize(blob){
 check(blob.size>=14&&blob.size<=limit,'Die Projektdatei ist leer oder größer als 100 MB.');
 const h=await blob.slice(0,12).arrayBuffer(),d=new TextDecoder();
 check(d.decode(new Uint8Array(h,0,8))===tag,'Bitte eine Miro-Projektdatei (.miro) auswählen.');
 const n=new DataView(h).getUint32(8,true);check(n>0&&n<=headerMax&&12+n<=blob.size);
 let m;try{m=JSON.parse(d.decode(await blob.slice(12,12+n).arrayBuffer()));}catch{}
 validate(m);
 let at=12+n;
 const entries=m.media.map(x=>{const end=at+x.bytes;check(end<=blob.size);const source=blob.slice(at,end,x.type);at=end;return {...x,blob:source};});
 check(at===blob.size);
 return {book:m.book,entries};
}
function remap(book,mapping){
 const mapId=id=>{check(mapping.has(id));return mapping.get(id);};
 const order=book.order.map(mapId);
 const pageLooks=Object.fromEntries(Object.entries(book.pageLooks).map(([k,v])=>{
  const [kind,...ids]=JSON.parse(k);
  return [JSON.stringify([kind,...ids.map(mapId)]),{...v,ids:v.ids.map(mapId)}];
 }));
 const plan=book.assistPlan;
 const assistPlan=plan?{cover:mapId(plan.cover),pages:plan.pages.map(p=>({ids:p.ids.map(mapId)})),chapters:plan.chapters.map(({label,range,count,page,coverOnly})=>({label,range,count:Number.isFinite(count)?count:0,page,coverOnly})),report:Object.fromEntries(['source','selected','dupes','series','documents','quality'].map(k=>[k,Number.isFinite(plan.report[k])?plan.report[k]:0]))}:null;
 return {title:book.title,format:book.format,layout:book.layout,order,pageLooks,assistPlan};
}
root.BookBackup={serialize,deserialize,remap,limit,maxPhotos};
if(typeof module!=='undefined')module.exports=root.BookBackup;
})(globalThis);
