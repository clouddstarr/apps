(function(root){
'use strict';
const categories=['Reise & Urlaub','Familie & Feste','Natur & Ausflüge','Screenshots','Belege & Dokumente'];
const clean=v=>String(v||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
function themes(p,extra=''){
 const words=' '+clean([p.name,p.tags,p.relative,extra].join(' ')).replace(/[^a-z0-9]+/g,' ')+' ';
 const rules=[/urlaub|reise|ferien|ostsee|meer|strand|roadtrip|italien/,/familie|geburtstag|hochzeit|weihnacht|silvester|taufe|party/,/natur|wald|wandern|berge|wanderung|park|ausflug|bergsee/,/screen ?shot|bildschirmfoto|bildschirmaufnahme|snip/,/quittung|rechnung|beleg|kassenbon|scan[n ]|dokument/];
 return categories.filter((_,i)=>rules[i].test(words));
}
function dateHint(name,modified){
 const m=String(name).match(/(?:^|[^0-9])((?:19|20)[0-9]{2})[-_.]?([01][0-9])[-_.]?([0-3][0-9])(?:[^0-9]|$)/);
 if(m){const y=+m[1],mo=+m[2],day=+m[3],d=new Date(y,mo-1,day,12);if(d.getFullYear()===y&&d.getMonth()===mo-1&&d.getDate()===day){
  const time=String(name).slice(m.index+m[0].length).match(/^([01]\d|2[0-3])[-_.:]?([0-5]\d)[-_.:]?([0-5]\d)(?!\d)/);
  if(time)d.setHours(+time[1],+time[2],+time[3]);
  return {date:d.getTime(),dateSource:'Aus Dateiname abgeleitet',timedName:!!time};
 }}
 return {date:Number.isFinite(modified)?modified:Date.now(),dateSource:'Dateidatum (kein bestätigtes Aufnahmedatum)'};
}
function quality({data,width,height}){
 const luminance=i=>data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722;
 let sum=0,square=0,light=0,n=0,nearBlack=0,white=0;
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){const i=4*(y*width+x),l=luminance(i);if(data[i+3]<250)continue;const edge=4*l-luminance(i-4)-luminance(i+4)-luminance(i-4*width)-luminance(i+4*width);sum+=edge;square+=edge*edge;light+=l;nearBlack+=l<16;white+=l>248;n++;}
 const value=n?square/n-(sum/n)**2:null;if(value===null)return null;
 const kind=nearBlack/n>=.98?'black':light/n<28?'dark':value<60?'soft':null;
 return {version:2,value,kind,brightness:light/n,clipped:white/n,reason:{black:'Fast schwarz',dark:'Sehr dunkel',soft:'Wenig Details / möglicherweise unscharf'}[kind]||null};
}
function visible(p,view){const flag=p.visibility||'active';return view==='hidden'||view==='trash'?view===flag:flag==='active';}
function story(list){
 const ranked=[...list].sort((a,b)=>(a.quality?.reason?1:0)-(b.quality?.reason?1:0)||b.width*b.height-a.width*a.height||a.date-b.date),good=[],series=new Set();
 for(const p of ranked){if(p.visibility&&p.visibility!=='active')continue;if(p.series&&series.has(p.series))continue;if(p.series)series.add(p.series);good.push(p);}
 return good.sort((a,b)=>a.date-b.date);
}
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
async function zip(entries){
 const encoder=new TextEncoder(),locals=[],centrals=[];let offset=0,centralSize=0;
 for(const [name,blob] of entries){
  const n=encoder.encode(name),data=new Uint8Array(await blob.arrayBuffer());let crc=0xffffffff;
  for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
  const local=new Uint8Array(30+n.length),l=new DataView(local.buffer);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,n.length,true);local.set(n,30);
  const c=new Uint8Array(46+n.length),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint16(14,33,true);v.setUint32(16,crc,true);v.setUint32(20,data.length,true);v.setUint32(24,data.length,true);v.setUint16(28,n.length,true);v.setUint32(42,offset,true);c.set(n,46);
  locals.push(local,blob);centrals.push(c);offset+=local.length+blob.size;centralSize+=c.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
 return new Blob([...locals,...centrals,end],{type:'application/zip'});
}
root.Catalog={categories,themes,dateHint,quality,visible,story,zip};
if(typeof module!=='undefined')module.exports=root.Catalog;
})(globalThis);
