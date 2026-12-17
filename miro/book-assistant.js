(function(root){
'use strict';
const M=root.Motifs||(typeof require==='function'&&require('./motifs.js'));
const B=root.BookTools||(typeof require==='function'&&require('./book-tools.js'));
const D=root.BookDesign||(typeof require==='function'&&require('./book-design.js'));
const C=root.Catalog||(typeof require==='function'&&require('./catalog.js'));
const mon=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric'});
const short=new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'short',year:'numeric'});
const day=86400000;
const styles={auto:'Automatisch passend',gallery:'Ruhige Galerie',journey:'Reisetagebuch',family:'Warmes Familienalbum'};
const designThemes={gallery:['white','plain','modern'],journey:['sky','speckle','literary'],family:['cream','speckle','editorial']};
const known=p=>Number.isFinite(p.date)&&Number.isFinite(new Date(p.date).getTime())&&['Aufnahmedatum','Manuell','Aus Dateiname abgeleitet','Beispiel'].includes(p.dateSource);
const dateCompare=(p,q)=>(known(p)?0:1)-(known(q)?0:1)||(p.date||0)-(q.date||0)||String(p.id).localeCompare(String(q.id),'de');
const ratio=p=>Math.max(.15,Math.min(7,((p.edit?.turn||0)%180?p.height/p.width:p.width/p.height)||1));
const safe=s=>String(s||'').trim().replace(/\s+/gu,' ').slice(0,65);
function rank(p,target=1){
 const zoom=Math.max(1,p.edit?.zoom||1),px=Math.min(p.width||0,p.height||0)/zoom;
 const q=p.quality||{};
 // Cap resolution and edge bonuses: large files and noise should not win by themselves.
 const resolution=Math.min(3,Math.log2(Math.max(1,px)/240));
 const texture=Number.isFinite(q.value)?Math.min(1.6,Math.log2(1+Math.max(0,q.value)/60)*.4):0;
 const penalty=q.kind==='black'?12:q.kind==='dark'?6:q.reason?4:0;
 const exposure=Number.isFinite(q.brightness)?Math.max(0,Math.abs(q.brightness-128)-74)/30:0;
 return M.bonus(p)+resolution+texture-penalty-exposure-2*(q.clipped||0)-Math.abs(Math.log(ratio(p)/target))*.5;
}
function best(items){
 return items.reduce((a,b)=>rank(b)>rank(a)?b:a);
}
// One winner per time window. A day with 300 shots cannot crowd out every other day.
function choose(items,n){
 if(items.length<=n)return items.slice();
 const days=[];
 for(const p of items){
  const key=known(p)?new Date(p.date).toDateString():'?';
  if(days.at(-1)?.key!==key)days.push({key,items:[]});
  days.at(-1).items.push(p);
 }
 const winners=days.map(g=>best(g.items));
 if(winners.length>=n)return windows(winners,n);
 const used=new Set(winners);
 return winners.concat(windows(items.filter(p=>!used.has(p)),n-winners.length)).sort(dateCompare);
}
function windows(items,n){
 return Array.from({length:n},(_,i)=>best(items.slice(Math.floor(i*items.length/n),Math.floor((i+1)*items.length/n))));
}
function eventGroups(items){
 const groups=[];let g;
 for(const p of items){
  const dated=known(p),date=dated?new Date(p.date):null,month=dated?date.getFullYear()+'-'+date.getMonth():'unknown';
  const place=safe(p.place);
  if(!g||month!==g.month||(dated&&p.date-g.last>3*day)||(place&&g.place&&place.toLowerCase()!==g.place.toLowerCase())){
   g={month,place,start:dated?p.date:null,last:dated?p.date:null,items:[]};groups.push(g);
  }
  g.items.push(p); if(dated)g.last=p.date;if(place&&!g.place)g.place=place;
 }
 return groups;
}
function dominantPlace(items){
 const freq=new Map();for(const p of items){const name=safe(p.place);if(!name)continue;const key=name.toLowerCase(),prev=freq.get(key);freq.set(key,{name:prev?.name||name,count:(prev?.count||0)+1});}
 const sorted=[...freq.values()].sort((a,b)=>b.count-a.count);
 return sorted[0]?.count>=Math.ceil(items.length*.65)?sorted[0].name:'';
}
function chapterLabel(g){const place=dominantPlace(g.chosen);return (place||(g.start===null?'Ohne sicheres Aufnahmedatum':mon.format(g.start)))+(place&&g.start===null?' · ohne Datum':'');}
function dateRange(g){return g.start===null?'':new Date(g.last).toDateString()===new Date(g.start).toDateString()?short.format(g.start):short.format(g.start)+' bis '+short.format(g.last);}
function contentBatches(chosen){
 if(chosen.length<=3)return [chosen];
 const first=chosen.slice(0,chosen.length>6?2:1),out=[first];let i=first.length;
 while(i<chosen.length){const left=chosen.length-i,n=left<=3?left:left===4?2:out.length%2===0?2:3;out.push(chosen.slice(i,i+n));i+=n;}
 return out;
}
function aspectChoice(page,items,format,first=false,profile='gallery'){
 if(first)return {style:'notes',fit:'contain'};
 const styles=items.length===1?['balanced','airy','magazine','full','panorama','square','offset']:['balanced','airy','magazine','offset','square','left','panorama','full'];
 const [w,h]=B.format(format),r=w/h;
 const candidates=styles.map(style=>{
  const frames=B.make(page,style,format).frames;
  const losses=frames.map((f,i)=>Math.abs(Math.log(r*f[2]/f[3]/ratio(items[i]))));
  const cover=losses.every(x=>x<.24)&&items.every(p=>Math.min(p.width,p.height)>=820&&!p.quality?.reason);
  const mean=losses.reduce((sum,n)=>sum+n,0)/losses.length;
  const area=frames.reduce((sum,f)=>sum+f[2]*f[3],0);
  const score=mean-.3*area+(style==='full'&&!cover?.6:0)+(style==='offset'&&profile==='gallery'?.14:0);
  return {style,fit:cover?'cover':'contain',score};
 });
 return candidates.reduce((a,b)=>b.score<a.score?b:a);
}
function shortlist(items,{limit=24,explicit=false}={}){
 const max=[12,24,48].includes(+limit)?+limit:24;
 const eligible=items.filter(p=>p&&p.id&&!p.missing&&(!p.visibility||p.visibility==='active'));
 const doc=p=>C.themes(p).some(x=>x==='Screenshots'||x==='Belege & Dokumente');
 const source=explicit?eligible:eligible.filter(p=>!doc(p));
 // Prefer real photos in mixed libraries, but keep demos usable on their own.
 const real=source.filter(p=>!p.demo),usable=explicit||!real.length?source:real;
 let dupes=0,series=0;
 const alternatives=new Map();
 const repeated=new Set(),knownDigests=new Set(),knownSeries=new Set(),ranked=[...usable].sort((a,b)=>rank(b)-rank(a)||dateCompare(a,b));
 const unique=[];
 for(const p of ranked){
  if(p.digest&&knownDigests.has(p.digest)){dupes++;repeated.add(p.id);continue;}
  if(p.digest)knownDigests.add(p.digest);
  if(p.series&&knownSeries.has(p.series)){series++;alternatives.set(p.id,'Serienbild');continue;}
  if(p.series)knownSeries.add(p.series);
  unique.push(p);
 }
 const regular=unique.filter(p=>!p.quality?.reason && !(p.quality?.clipped>.9));
 // Keep a usable fallback for intentionally dark or soft collections.
 const candidates=explicit?unique:regular.length?regular:unique.filter(p=>p.quality?.kind!=='black');
 const stats={source:eligible.length,dupes,series,documents:eligible.length-source.length};
 const all=eventGroups(candidates.sort(dateCompare));
 const groups=all.length<=max?all:Array.from({length:max},(_,i)=>{
  const segment=all.slice(Math.floor(i*all.length/max),Math.floor((i+1)*all.length/max));
  return segment.reduce((a,b)=>rank(best(b.items))>rank(best(a.items))?b:a);
 });
 const quotas=groups.map(()=>1);let remaining=Math.min(max,groups.reduce((n,g)=>n+g.items.length,0))-groups.length;
 while(remaining>0){
  let next=-1,score=-1;for(let i=0;i<groups.length;i++){
   const len=groups[i].items.length;if(quotas[i]>=len)continue;
   const val=Math.sqrt(len)/(quotas[i]+.65);
   if(val>score){score=val;next=i;}
  }if(next===-1)break;quotas[next]++;remaining--;
 }
 const initial=groups.flatMap((g,i)=>choose(g.items,quotas[i]));
 const chosen=explicit?initial:M.balance(initial,candidates,rank).sort(dateCompare);
 const selected=new Set(chosen.map(p=>p.id));
 const reserve=ranked.filter(p=>!selected.has(p.id)&&!repeated.has(p.id));
 return {chosen,reserve,alternatives,stats};
}
function plan(items,options={}){
 const {fmt='21x21',style='auto',reviewed=false,coverId}=options;
 const {chosen,stats}=reviewed?{chosen:items.slice().sort(dateCompare),stats:options.stats}:shortlist(items,options);
 if(!chosen.length)return null;
 const packed=eventGroups(chosen).map(g=>({...g,chosen:g.items}));
 const [w,h]=B.format(fmt);
 const cover=chosen.find(p=>p.id===coverId)||chosen.reduce((a,b)=>rank(b,w/h)>rank(a,w/h)?b:a);
 const tags=new Set(chosen.flatMap(p=>C.themes(p)));
 const profile=Object.hasOwn(designThemes,style)?style:tags.has('Reise & Urlaub')?'journey':tags.has('Familie & Feste')?'family':'gallery';
 const [palette,paper,font]=designThemes[profile];
 const places=[...new Set(chosen.map(p=>safe(p.place).toLowerCase()).filter(Boolean))],place=dominantPlace(chosen),knownPhotos=chosen.filter(known);
 const months=[...new Set(knownPhotos.map(p=>mon.format(p.date)))];
 const title=places.length===1&&place?place:months.length===1?'Momente im '+months[0]:months.length>1?'Unsere Erinnerungen · '+new Date(knownPhotos[0].date).getFullYear():'Unsere Erinnerungen';
 const coverPage={kind:'cover',ids:[cover.id]},pages=[],looks=Object.create(null),chapters=[];
 function look(page,style,fit,text=[]){
  const l=B.make(page,style,fmt);l.fit=fit;l.design=D.options({palette,paper,font,frame:profile==='family'?'paper':'bare',text});looks[B.pageKey(page)]=l;
 }
 look(coverPage,ratio(cover)>w/h*1.28?'panorama':'airy','contain');
 for(const g of packed){
  const pageStart=pages.length+1;
  let content=g.chosen.filter(p=>p.id!==cover.id);
  if(!content.length){if(chosen.length===1)content=g.chosen;else {chapters.push({label:chapterLabel(g),range:dateRange(g),count:g.chosen.length,coverOnly:true});continue;}}
  const label=chapterLabel(g),range=dateRange(g);
  for(const [j,list] of contentBatches(content).entries()){
   const page={kind:['','single','pair','three'][list.length],ids:list.map(p=>p.id)};
   pages.push(page);
   const a=aspectChoice(page,list,fmt,j===0,profile);
   const text=j===0?[D.textBox({text:label,font,align:'left',x:.075,y:.70,w:.85,weight:'bold',size:label.length>36?.047:.062}),...(range?[D.textBox({text:range,font:'clean',align:'left',x:.078,y:.84,w:.83,size:.027})]:[])]:[];
   look(page,a.style,a.fit,text);
  }
  chapters.push({label,range,count:g.chosen.length,page:pageStart});
 }
 return {title,cover:cover.id,order:[cover.id,...chosen.filter(p=>p.id!==cover.id).map(p=>p.id)],pages,looks,chapters,profile,report:{...stats,selected:chosen.length,quality:chosen.filter(p=>p.quality?.reason).length}};
}
// Resolve against the visible pages: removing photos can shift chapter starts.
function chapterLinks(plan,pages){
 if(!plan||!pages.length)return [];
 const chapters=plan.chapters||[];
 return chapters.map((chapter,i)=>{
  if(chapter.coverOnly)return pages[0].ids.includes(plan.cover)?{...chapter,target:0}:null;
  if(!Number.isInteger(chapter.page)||chapter.page<1)return null;
  const next=chapters.slice(i+1).find(c=>Number.isInteger(c.page)&&c.page>chapter.page);
  const ids=new Set(plan.pages.slice(chapter.page-1,next?next.page-1:undefined).flatMap(p=>p.ids));
  const target=pages.findIndex((p,j)=>j>0&&p.ids.some(id=>ids.has(id)));
  return target<0?null:{...chapter,target};
 }).filter(Boolean);
}
root.BookAssistant={plan,shortlist,dateCompare,styles,eventGroups,aspectChoice,rank,known,chapterLinks};
if(typeof module!=='undefined')module.exports=root.BookAssistant;
})(globalThis);
