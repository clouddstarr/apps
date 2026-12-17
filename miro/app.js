'use strict';
const S=Studio,P=PhotoTools,B=BookTools,D=BookDesign,C=Catalog,A=BookAssistant,Print=BookPrint,E=PhotoEnhance,V=VideoTools,$=id=>document.getElementById(id);
const demoMode=new URLSearchParams(location.search).get('demo')==='1';
if(demoMode){
 document.body.dataset.demo='true';
 $('demoNote').hidden=false;
 document.querySelector('.brand').setAttribute('href','?demo=1');
}
const photos=new Map(),urls=new Map(),shareSet=new Set(),roots=new Map(),dupIndex=new Map(),seriesIndex=new Map(),searchCache=new Map();
const pageSize=96;
let topic='',pageIndex=0,scanStop=false,scanGeneration=0,searchTimer,sharePack=[],shareVersion=0,storyUndo=null;
const folderLimit=35000, copyLimit=120, imageFormat=/\.(jpe?g|png|webp|avif|heic|heif)$/i;
const mediaAllowed=name=>imageFormat.test(name)||V.pattern.test(name);
const photoOnly=p=>!V.isVideo(p);
const mediaLabel=items=>{const v=items.filter(V.isVideo).length,n=items.length-v;return [n?n+' '+(n===1?'Foto':'Fotos'):'',v?v+' '+(v===1?'Video':'Videos'):''].filter(Boolean).join(' · ')||'0 Fotos';};
const sortCache=new Map(),filenameOrder=new Intl.Collator('de');
const bin=p=>Math.floor(p.date/3600000);
const word=()=> new Promise(ok=>setTimeout(ok,0));
const themeCache=new WeakMap(),dateCache=new WeakMap();
function themes(p){
 const prior=themeCache.get(p);
 if(prior&&prior.name===p.name&&prior.tags===p.tags&&prior.path===p.relative)return prior.value;
 const value=C.themes(p,P.demoMeta[p.demo]?.tags);
 themeCache.set(p,{name:p.name,tags:p.tags,path:p.relative,value});
 return value;
}
function periodOf(p,annual=false){
 let cached=dateCache.get(p);
 if(!cached||cached.time!==p.date){
  const d=new Date(p.date),year=d.getFullYear(),month=d.getMonth();
  cached={time:p.date,year:String(year),label:monthNames[month]+' '+year};
  dateCache.set(p,cached);
 }
 return annual?cached.year:cached.label;
}
const screenshot=p=>photoOnly(p)&&themes(p).includes('Screenshots');
const qualityKind=p=>p.quality?.kind||(p.quality?.reason==='Sehr dunkel'?'dark':p.quality?.reason?'soft':null);
const qualityLabels={black:'Fast schwarz',dark:'Sehr dunkel',soft:'Möglicherweise unscharf'};

function rememberPhoto(p){sortCache.clear();photos.set(p.id,p);searchCache.delete(p.id);if(p.hash&&(p.dateSource==='Aufnahmedatum'||p.timedName)){
 if(!seriesIndex.has(bin(p)))seriesIndex.set(bin(p),new Set());seriesIndex.get(bin(p)).add(p.id);
 }
 if(p.digest){if(!dupIndex.has(p.digest))dupIndex.set(p.digest,new Set());dupIndex.get(p.digest).add(p.id);}
}
function forgetPhoto(p){sortCache.clear();searchCache.delete(p.id);seriesIndex.get(bin(p))?.delete(p.id);dupIndex.get(p.digest)?.delete(p.id);for(const k of [p.id,p.id+'-thumb',p.id+'-quick']){if(urls.has(k))URL.revokeObjectURL(urls.get(k));urls.delete(k);}}
function allActive(p){return C.visible(p,'all')&&!p.missing;}
function dateText(value){const d=new Date(value);return Number.isFinite(d.getTime())?[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'):'';}
const pretty=new Intl.DateTimeFormat('de-DE',{dateStyle:'long'}),normal=v=>String(v||'').toLocaleLowerCase('de-DE').replace(/ß/g,'ss').normalize('NFD').replace(/\p{Diacritic}/gu,'');
const searchTerms=query=>normal(query).split(/[^\p{Letter}\p{Number}]+/u).filter(Boolean);
function searchIndex(p){
 if(!searchCache.has(p.id)){
  searchCache.set(p.id,normal([p.name,V.isVideo(p)?'video clip film':'',p.tags,p.relative,
   p.place,Motifs.words(p),themes(p).join(' '),P.demoMeta[p.demo]?.where,P.demoMeta[p.demo]?.tags,
   pretty.format(p.date),dateText(p.date)].join(' ')));
 }
 return searchCache.get(p.id);
}
function searched(p,words){
 const f=searchIndex(p);
 return words.every(w=>f.includes(w)||(w.endsWith('e')&&w.length>4&&f.includes(w.slice(0,-1))));
}
let indexing=false;
function warmSearch(){
 if(indexing||photos.size<500||!window.requestIdleCallback)return;
 indexing=true;
 const entries=photos.values();
 function step(deadline){
  for(let n=0;n<200&&deadline.timeRemaining()>1;n++){
   const entry=entries.next();
   if(entry.done){indexing=false;return;}
   if(allActive(entry.value))searchIndex(entry.value);
  }
  requestIdleCallback(step);
 }
 requestIdleCallback(step);
}
async function originalFile(p){
 if(p.remote)return Family.original(p.remote);
 if(p.file)return p.file;
 if(p.missing||(!p.handle&&!p.rootPath))throw Error('Original fehlt. Verbinde den Ordner erneut.');
 const root=roots.get(p.rootId);
 if(root&&typeof root.handle.queryPermission==='function'&&await root.handle.queryPermission({mode:'read'})!=='granted')throw Error('Bitte den Ordnerzugriff über „Ordner aktualisieren“ bestätigen.');
 // Older catalogs have a handle per file. New scans keep only the directory grant.
 let handle=p.handle;
 if(!handle){
  const parts=p.rootPath.split('/');
  if(!root||parts.some(part=>!part||part==='.'||part==='..'||part.includes('\\')))throw Error('Ungültiger Ordnerpfad.');
  const filename=parts.pop();
  let dir=root.handle;
  for(const part of parts)dir=await dir.getDirectoryHandle(part);
  handle=await dir.getFileHandle(filename);
 }
 const file=await handle.getFile();
 if(file.size!==p.size||file.lastModified!==p.modified)throw Error('Original seit dem Scan verändert. Bitte den Ordner aktualisieren.');
 return file;
}
async function original(p){
 if(p.demo)return loadImage(window.DEMO_IMAGES[p.demo]);
 const u=URL.createObjectURL(await originalFile(p));try{return await loadImage(u);}finally{URL.revokeObjectURL(u);}
}
function groupMatches(p){
 if(p.digest&&dupIndex.get(p.digest)?.size)p.duplicate=true;
 if(p.dateSource!=='Aufnahmedatum'&&!p.timedName)return [];
 const nearby=[-1,0,1].flatMap(d=>[...(seriesIndex.get(bin(p)+d)||[])]);
 const matches=nearby.map(id=>photos.get(id)).filter(q=>q&&q.id!==p.id&&!q.missing&&Math.abs(q.date-p.date)<=45000&&S.nearby(q,p));
 if(!matches.length)return [];
 const groups=new Set(matches.map(q=>q.series).filter(Boolean));
 p.series=groups.values().next().value||matches[0].id;p.similar=true;
 const related=groups.size>1?[...photos.values()].filter(q=>groups.has(q.series)):matches;
 const changed=[];for(const q of related){if(!q.similar||q.series!==p.series){changed.push({...q,similar:true,series:p.series});}}
 return changed;
}
function download(blob,name){const u=URL.createObjectURL(blob),a=el('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),20000);}
function folderUI(){$('rescan').hidden=!roots.size;$('rescan').disabled=busy;}
let photoWork=null;
function paintWork(title,info,done=null,total=null,phase='active'){
 const box=$('workMeter'),bar=$('workBar');
 box.hidden=false;box.dataset.phase=phase;$('workTitle').textContent=title;$('workInfo').textContent=info;
 if(total>0){bar.max=total;bar.value=Math.min(total,Math.max(0,done));bar.hidden=false;}
 else{bar.removeAttribute('value');bar.hidden=phase!=='active';}
 $('workDismiss').hidden=phase==='active';
}
function beginWork(title,info,done=null,total=null){
 const job={title};photoWork=job;
 paintWork(title,info,done,total);$('workLive').textContent=title+'. '+info;return job;
}
function stepWork(job,info,done=null,total=null){
 if(photoWork===job)paintWork(job.title,info,done,total);
}
function endWork(job,title,info,done=null,total=null,phase='done'){
 if(photoWork!==job)return;
 paintWork(title,info,done,total,phase);$('workLive').textContent=title+'. '+info;photoWork=null;
}
const fileCounts=(done,added,dupes=0,skips=0)=>[done+' geprüft',added+' importiert',dupes?dupes+' doppelt':'',skips?skips+' übersprungen':''].filter(Boolean).join(' · ');
const folderCounts=(done,added,skips=0)=>[done+' geprüft',added+' neu oder geändert',skips?skips+' übersprungen':''].filter(Boolean).join(' · ');

const state={title:'Unsere schönsten Momente',layout:'mix',format:'21x21',memoryScope:'results',order:[],pageLooks:{},bookVariant:'manual',bookVariants:{},assistPlan:null};
let db,active='library',current,renderVersion=0,busy=false,announcer,movieBusy=false,movieURL=null;
const monthNames=Array.from({length:12},(_,i)=>new Date(2020,i,1).toLocaleString('de-DE',{month:'long'}));
const shortDate=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium'});
const demo=[
 ['see','Morgen am See','2025-06-11',1200,800],
 ['wald','Durch den Wald','2025-06-11',1400,933],
 ['berg','Über den Wolken','2026-09-12',1400,933],
 ['abend','Das letzte Licht','2026-09-12',1400,933],
 ['weg','Unterwegs','2026-09-13',1400,2100],
 ['kueste','Raum zum Durchatmen','2026-09-13',1400,907],
];
function el(tag,props={},...items){const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='class')n.className=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else n.setAttribute(k,v);}n.append(...items);return n;}
function say(message){const s=$('status');s.textContent=message;s.classList.remove('toast');clearTimeout(announcer);if(message){s.classList.add('toast');announcer=setTimeout(()=>s.classList.remove('toast'),4200);}}
// Keep the historic database and folder-picker identifiers so stored photos and grants keep working.
function openDB(){return new Promise((ok,no)=>{const r=indexedDB.open(demoMode?'miro-demo-v1':'bilderbuch-studio-v1',1);r.onupgradeneeded=()=>{r.result.createObjectStore('photos',{keyPath:'id'});r.result.createObjectStore('settings');};r.onerror=()=>no(r.error);r.onsuccess=()=>ok(r.result);});}
function mutation(callback){if(!db)return Promise.resolve(false);return new Promise(ok=>{const t=db.transaction(['photos','settings'],'readwrite');t.onabort=t.onerror=()=>{say('Nicht gespeichert. Prüfe den freien Browserspeicher.');ok(false);};t.oncomplete=()=>ok(true);try{callback(t.objectStore('photos'),t.objectStore('settings'));}catch{t.abort();ok(false);}});}
// Bound structured-clone work per IndexedDB request, especially with file handles.
async function readCatalog(){
 const rows=[];
 let after;
 while(true){
  const chunk=await new Promise((ok,no)=>{
   const request=db.transaction('photos').objectStore('photos').getAll(after,512);
   request.onsuccess=()=>ok(request.result);request.onerror=()=>no(request.error);
  });
  rows.push(...chunk);
  if(chunk.length<512)return rows;
  after=IDBKeyRange.lowerBound(chunk.at(-1).id,true);
 }
}
function read(store,key){return new Promise((ok,no)=>{const s=db.transaction(store).objectStore(store);const r=key?s.get(key):s.getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
const save=(p)=>window.Family&&!demoMode?Family.persist():mutation((ph,st)=>{if(p)ph.put(p);st.put(state,'state');});
function src(p,thumb=false){if(p.demo)return window.DEMO_IMAGES[p.demo];const key=p.id+(thumb?'-thumb':'');if(!urls.has(key))urls.set(key,URL.createObjectURL(thumb?p.thumb:p.file));return urls.get(key);}
function gallerySrc(p){
 if(!p.enhancedThumb||!p.edit?.auto?.strength)return src(p,true);
 const key=p.id+'-quick';if(!urls.has(key))urls.set(key,URL.createObjectURL(p.enhancedThumb));return urls.get(key);
}
async function enhancedThumb(p,img=null){
 if(!p.edit?.auto?.strength)return null;
 const im=img||await loadImage(src(p,true)),drawing=E.raster(im,p.edit.auto,420);
 const iw=drawing.naturalWidth||drawing.width,ih=drawing.naturalHeight||drawing.height,scale=Math.min(1,420/Math.max(iw,ih));
 const c=document.createElement('canvas');c.width=Math.max(1,Math.round(iw*scale));c.height=Math.max(1,Math.round(ih*scale));
 const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(drawing,0,0,c.width,c.height);return jpeg(c,.84);
}
function clearOffscreenURLs(ids){for(const [key,url] of urls){const id=key.endsWith('-thumb')||key.endsWith('-quick')?key.slice(0,-6):key;if(!ids.has(id)&&$('landscape').firstElementChild?.src!==url){URL.revokeObjectURL(url);urls.delete(key);}}}
function loadImage(source){return new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=()=>no(Error('Das Bild lässt sich nicht öffnen.'));im.src=source;});}
function jpeg(c,q){return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('JPEG-Export fehlgeschlagen')),'image/jpeg',q));}
const selected=()=>state.order.filter(id=>photos.has(id)&&photoOnly(photos.get(id))&&!photos.get(id).missing&&photos.get(id).visibility!=='trash');
function sortPhotos(mode){const key=['name','new','old'].includes(mode)?mode:'new';if(!sortCache.has(key))sortCache.set(key,[...photos.values()].sort((a,b)=>key==='name'?filenameOrder.compare(a.name,b.name)||a.date-b.date:key==='old'?a.date-b.date:b.date-a.date));return sortCache.get(key);}
function setView(view){if(view!=='book')closePageEditor();active=view;document.body.dataset.view=view;$('library').hidden=view!=='library';$('book').hidden=view!=='book';$('memory').hidden=view!=='memory';$('libraryTab').removeAttribute('aria-current');$('bookTab').removeAttribute('aria-current');$('memoryTab').removeAttribute('aria-current');$(view+'Tab').setAttribute('aria-current','page');render();}
function applyQuick(im,p){const e={...S.defaults,...p.edit};im.style.filter='brightness('+(1+e.light/100)+') contrast('+(1+e.contrast/100)+') saturate('+(1+e.colour/100)+')';im.style.transform='rotate('+(e.turn+e.tilt)+'deg) scale('+e.zoom+')';}
function format(p){return p.width===p.height?'square':p.width>p.height?'landscape':'portrait';}
function resultPhotos(){
 const mode=$('sort').value, filter=$('filter').value, chosen=new Set(selected()),orientation=$('orientation').value,year=$('year').value;
 let list=sortPhotos(mode).filter(p=>filter==='missing'?!!p.missing:filter==='pick'?p.visibility!=='trash'&&!p.missing:C.visible(p,filter==='photos'||filter==='videos'?'all':filter)&&!p.missing);if(filter==='duplicates')list=list.filter(p=>p.digest&&[...(dupIndex.get(p.digest)||[])].some(id=>id!==p.id&&!photos.get(id)?.missing));if(filter==='quality')list=list.filter(p=>p.quality?.reason);if(filter==='metadata')list=list.filter(p=>!p.demo&&(p.dateSource!=='Aufnahmedatum'||!P.coords(p)));if(topic)list=list.filter(p=>themes(p).includes(topic));if(filter==='pick')list=list.filter(p=>chosen.has(p.id));if(filter==='similar')list=list.filter(p=>p.similar);
 if(filter==='screenshots')list=list.filter(screenshot);
 if(filter==='black'||filter==='dark'||filter==='soft')list=list.filter(p=>qualityKind(p)===filter);
 if($('skipScreens').checked&&!['screenshots','hidden','trash','pick','missing'].includes(filter)&&topic!=='Screenshots')list=list.filter(p=>!screenshot(p));
 if(filter==='photos')list=list.filter(photoOnly);if(filter==='videos')list=list.filter(V.isVideo);if(filter==='gps')list=list.filter(P.coords);if(orientation!=='all')list=list.filter(p=>format(p)===orientation);if(year!=='all')list=list.filter(p=>String(new Date(p.date).getFullYear())===year);
 const folder=$('folderFilter').value;
 if(folder)list=list.filter(p=>folder==='local'?!p.rootId:folderKey(p)===folder);
 const motif=$('motifFilter').value;
 if(motif)list=list.filter(p=>photoOnly(p)&&(motif==='pending'?!p.motif:Motifs.tags(p).includes(motif)));
 list=Gallery.scope(list);
 const words=searchTerms($('query').value);return words.length?list.filter(p=>searched(p,words)):list;
}
const galleryChoice=new Set();
let selectionMode=false,temporaryFilm=[];
function reflectSelection(){
 for(const id of galleryChoice)if(!photos.has(id)||!allActive(photos.get(id)))galleryChoice.delete(id);
 $('selectionHide').disabled=busy;
 const ids=[...galleryChoice],booked=new Set(selected());
 $('selectMode').setAttribute('aria-pressed',String(selectionMode));
 $('selectMode').textContent=selectionMode?'Auswahl beenden':'Auswählen';
 $('choiceTray').hidden=!selectionMode;
 $('selectionTools').hidden=!ids.length;
 $('nextBook').hidden=!selectionMode||!booked.size;
 $('selectionCount').textContent=ids.length?mediaLabel(ids.map(id=>photos.get(id)))+' ausgewählt':'Wähle die Fotos oder Videos, die du verwenden möchtest.';
 $('selectionBook').hidden=!ids.some(id=>photoOnly(photos.get(id))&&!booked.has(id));$('selectionBook').disabled=busy;
 $('selectionRemove').hidden=!ids.some(id=>booked.has(id));$('selectionRemove').disabled=busy;
 $('selectionFilm').hidden=!V.movieOK(ids.map(id=>photos.get(id)));$('shareOpen').hidden=!ids.some(id=>photoOnly(photos.get(id)));$('shareOpen').disabled=busy||!ids.some(id=>photoOnly(photos.get(id)));
}
function toggleChoice(p,button){
 if(!allActive(p)||busy)return;
 if(galleryChoice.has(p.id))galleryChoice.delete(p.id);else galleryChoice.add(p.id);
 const on=galleryChoice.has(p.id);button.setAttribute('aria-pressed',String(on));button.setAttribute('aria-label',(on?'Aus Auswahl entfernen: ':'Auswählen: ')+p.name);reflectSelection();
}
function folderKey(p){
 return JSON.stringify([p.rootId,(p.relative||'').split('/').slice(0,-1).join('/')]);
}
function refreshFolders(){
 const select=$('folderFilter'),prior=select.value,dirs=new Map();
 let singles=false;
 for(const p of photos.values()){
  if(!allActive(p))continue;
  if(!p.rootId){singles=true;continue;}
  dirs.set(folderKey(p),(p.relative||'').split('/').slice(0,-1).join('/'));
 }
 $('folderLabel').hidden=!dirs.size;
 if(!dirs.size){select.value='';return;}
 select.replaceChildren(el('option',{value:''},'Alle Ordner'),
  ...(singles?[el('option',{value:'local'},'Ohne Ordnerverbindung')]:[]),
  ...[...dirs].sort((a,b)=>a[1].localeCompare(b[1],'de')).map(([key,path])=>el('option',{value:key},path)));
 select.value=dirs.has(prior)||(prior==='local'&&singles)?prior:'';
}
$('folderFilter').onchange=()=>{pageIndex=0;render();};
function activeShots(list){return list.filter(p=>photoOnly(p)&&allActive(p));}
async function motifBitmap(p){
 if(!p.demo)return createImageBitmap(p.thumb);
 const im=await loadImage(window.DEMO_IMAGES[p.demo]);
 const factor=Math.min(1,420/Math.max(im.width,im.height));
 return createImageBitmap(im,{resizeWidth:Math.round(im.width*factor),resizeHeight:Math.round(im.height*factor)});
}
async function storeMotif(p,motif){
 if(photos.get(p.id)!==p)return false;
 const next={...p};
 if(motif)next.motif=motif;else delete next.motif;
 if(db&&!await mutation(ph=>ph.put(next)))return false;
 photos.set(next.id,next);
 searchCache.delete(next.id);sortCache.clear();return true;
}
function updateMotifBar(list){
 const current=$('motifFilter'),prev=current.value;
 const counts=new Map();
 let analyzed=0,total=0;
 for(const p of photos.values()){
  if(!photoOnly(p)||!allActive(p))continue;
  total++;
  if(!p.motif)continue;
  analyzed++;
  for(const k of Motifs.tags(p))counts.set(k,(counts.get(k)||0)+1);
 }
 const pending=activeShots(list).filter(p=>!p.motif).length;
 $('motifBar').hidden=true;
 $('motifScan').disabled=busy||!pending;
 $('motifScan').textContent=pending?'Motive erkennen ('+pending+')':'Keine neuen Treffer';
 $('motifState').textContent=analyzed+' von '+total+' Fotos analysiert';
 $('motifClear').hidden=![...photos.values()].some(p=>p.motif);
 $('motifClear').disabled=busy;
 current.replaceChildren(el('option',{value:''},'Alle Motive'),
  ...Object.entries(Motifs.names).filter(([k])=>counts.has(k)||k===prev)
   .map(([k,label])=>el('option',{value:k},label+' · '+(counts.get(k)||0))),
  el('option',{value:'pending'},'Noch nicht geprüft · '+(total-analyzed)));
 current.value=prev;
}
$('motifFilter').onchange=()=>{pageIndex=0;render();};
$('motifClear').onclick=async()=>{
 if(busy||!confirm('Alle lokalen Motivhinweise in diesem Archiv entfernen? Auch eigene Korrekturen werden entfernt. Fotos und Entwürfe bleiben erhalten.'))return;
 const updates=[...photos.values()].filter(p=>p.motif).map(p=>{const next={...p};delete next.motif;return next;});
 busy=true;
 try{
  if(db&&!await mutation(ph=>{for(const p of updates)ph.put(p);}))return;
  for(const p of updates)photos.set(p.id,p);
  searchCache.clear();sortCache.clear();$('motifFilter').value='';
  say('Motivhinweise entfernt.');
 }finally{busy=false;render();}
};
$('motifScan').hidden=true;
function resetGalleryFilters(){
 $('folderFilter').value='';
 $('motifFilter').value='';
 topic='';pageIndex=0;$('filter').value='all';$('sort').value='new';$('orientation').value='all';$('year').value='all';$('skipScreens').checked=false;state.skipScreens=false;save();render();
}
function pageItems(items){
 const pages=Math.ceil(items.length/pageSize);
 pageIndex=Math.max(0,Math.min(pages-1,pageIndex));
 $('galleryPages').hidden=pages<2;
 $('previousPhotos').disabled=pageIndex===0;
 $('morePhotos').disabled=pageIndex>=pages-1;
 $('pageNumber').max=pages||1;
 $('pageNumber').value=pageIndex+1;
 $('pageTotal').textContent='von '+pages;
 return items.slice(pageIndex*pageSize,(pageIndex+1)*pageSize);
}
function render(){
 document.body.dataset.hasPhotos=String(photos.size>0);
 const pickCount=$('pickCount'),count=selected().length;pickCount.textContent=count;pickCount.hidden=count===0;
 if(active==='book'){renderBook();return;}if(active==='memory'){renderMemory();return;}
 const has=photos.size>0;
 $('galleryWelcome').hidden=has;$('galleryIntroLabel').hidden=!has;$('startFolder').hidden=has;$('demo').hidden=has;$('browseTools').hidden=!has;
 const y=$('year'),val=y.value,years=[...new Set([...photos.values()].map(p=>periodOf(p,true)))].sort((a,b)=>b-a);y.replaceChildren(el('option',{value:'all'},'Alle Jahre'),...years.map(n=>el('option',{value:n},String(n))));y.value=years.map(String).includes(val)?val:'all';
 if(!$('filterPanel').hidden||$('folderFilter').value)refreshFolders();
 const mode=$('sort').value,filter=$('filter').value,booked=new Set(selected()),list=resultPhotos(),themeCounts={};
 const available=list.filter(p=>photoOnly(p)&&allActive(p)).length;
 $('bestStart').hidden=!available||selectionMode;
 $('bestOpen').disabled=busy;
 $('bestIntro').textContent='Aus '+available+' '+(available===1?'Foto':'Fotos')+' · Auswahl prüfen und direkt gestalten';
 if(!$('filterPanel').hidden)updateMotifBar(list);
 const filters=[$('folderFilter').value,$('motifFilter').value,filter!=='all',mode!=='new',$('orientation').value!=='all',$('year').value!=='all',!!topic,$('skipScreens').checked].filter(Boolean).length;
 $('filterToggle').textContent=filters?'Filter ('+filters+')':'Filter';
 if(!$('filterPanel').hidden)for(const p of photos.values())if(allActive(p))for(const t of themes(p))themeCounts[t]=(themeCounts[t]||0)+1;
 const buttons=$('topics');if(!$('filterPanel').hidden)buttons.replaceChildren(...['',...C.categories.filter(t=>themeCounts[t]||t===topic)].map(t=>el('button',{class:'quiet','aria-pressed':String(topic===t),onclick:()=>{topic=t;pageIndex=0;render();[...buttons.children].find(b=>b.getAttribute('aria-pressed')==='true')?.focus();}},t?t+' · '+(themeCounts[t]||0):'Alle Themen')));
 reflectSelection();$('selectMode').disabled=!list.some(allActive)&&!selectionMode;$('story').disabled=!list.some(p=>photoOnly(p)&&allActive(p))||busy;

 $('count').textContent=filters||$('query').value.trim()?mediaLabel(list)+' von '+photos.size+' Dateien':mediaLabel([...photos.values()]);const grid=$('grid');grid.dataset.matchDetails=String(!!$('query').value.trim());grid.replaceChildren();
 if(!$('mapPanel').hidden)renderMap(list);
 if(Gallery.paint(list,filters,grid))return;
 const visible=pageItems(list);
 clearOffscreenURLs(new Set(visible.map(p=>p.id)));
 if(!list.length){if(has)grid.append(el('div',{class:'empty'},'Keine Fotos gefunden. Ändere die Suche oder die Filter.'));return;}
 const groups=new Map(),totals=new Map();
 for(const p of list){
  const key=mode==='name'?'Nach Dateiname':periodOf(p);
  totals.set(key,(totals.get(key)||0)+1);
 }
 for(const p of visible){const key=mode==='name'?'Nach Dateiname':periodOf(p);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}
 for(const [group,items] of groups){
  const tiles=el('div',{class:'tiles'});for(const p of items){
   const im=el('img',{src:gallerySrc(p),alt:'',loading:'lazy'});applyQuick(im,p);
   const name=el('span',{class:'tileTitle'},p.name),picked=galleryChoice.has(p.id);
   const shot=el('button',{class:'shot','aria-label':selectionMode?((picked?'Aus Auswahl entfernen: ':'Auswählen: ')+p.name):p.name+(V.isVideo(p)?' abspielen':allActive(p)?' ansehen':' bearbeiten'),onclick:e=>selectionMode?toggleChoice(p,e.currentTarget):V.isVideo(p)?viewVideo(p):allActive(p)?Gallery.open(list,p):edit(p.id)},im,name);
   if(selectionMode){shot.setAttribute('aria-pressed',String(picked));shot.disabled=!allActive(p);shot.append(el('span',{class:'tileCheck','aria-hidden':'true'},'✓'));if(booked.has(p.id))shot.append(el('span',{class:'tileBook','aria-hidden':'true'},'Im Buch'));}
   if(V.isVideo(p))shot.append(el('span',{class:'tileVideo','aria-hidden':'true'},'Video · '+V.durationText(p.duration)));
   const flags=[];
   if(p.motif&&allActive(p))flags.push(Motifs.caption(p));
   if(filter==='quality'&&p.quality?.reason)flags.push(p.quality.reason);
   if(filter in qualityLabels)flags.push(qualityLabels[filter]);
   if(filter==='screenshots')flags.push('Screenshot laut Name oder Ordner');
   if(filter==='missing')flags.push('Original momentan nicht gefunden');
   if(filter==='duplicates')flags.push('Exaktes Duplikat');
   if(filter==='similar')flags.push('Ähnliches Foto');
   if(filter==='hidden'||filter==='trash')flags.push(filter==='hidden'?'Ausgeblendet':'Im Miro-Papierkorb');
   const article=el('article',{class:'card quietCard'},shot);if(flags.length)article.append(el('p',{class:'tileFlag'},flags.join(' · ')));
   if(!selectionMode&&photoOnly(p)&&allActive(p))article.append(Gallery.heart(p));
   tiles.append(article);
  }
  grid.append(el('section',{class:'group'},el('h3',{},group,el('small',{},totals.get(group)>items.length?items.length+' von '+totals.get(group):mediaLabel(items))),tiles));
 }
}
async function setBookSelection(ids,add){
 if(busy||!ids.length)return false;
 const old=[...state.order],target=new Set(ids);
 if(add){const exists=new Set(state.order);state.order=[...state.order,...ids.filter(id=>!exists.has(id))];}
 else state.order=state.order.filter(id=>!target.has(id));
 if(db&&!await save()){state.order=old;return false;}
 render();
 const delta=Math.abs(state.order.length-old.length);if(delta)say(delta+' '+(delta===1?'Foto':'Fotos')+(add?' ins Fotobuch übernommen.':' aus dem Fotobuch entfernt.'));
 return true;
}
async function changeChoiceBook(add){
 const ids=[...galleryChoice].filter(id=>photoOnly(photos.get(id))),booked=new Set(selected());
 const changes=ids.filter(id=>add?!booked.has(id):booked.has(id));
 await setBookSelection(changes,add);
 if(!$('selectionBook').hidden)$('selectionBook').focus();
 else if(!$('selectionRemove').hidden)$('selectionRemove').focus();
 else $('selectMode').focus();
}
async function hideChoice(){
 if(busy)return;
 const items=[...galleryChoice].map(id=>photos.get(id)).filter(p=>p&&allActive(p)).map(p=>({...p,visibility:'hidden'}));
 if(!items.length)return;
 if(db&&!await mutation(ph=>items.forEach(p=>ph.put(p))))return;
 for(const p of items){rememberPhoto(p);galleryChoice.delete(p.id);shareSet.delete(p.id);}
 render();$('selectMode').focus();
 say(items.length+' ausgeblendet. Unter „Ausgeblendet“ kannst du sie zurückholen. Bestehende Bücher bleiben unverändert.');
}
async function checkArchive(){
 if(busy)return;
 const pending=[...photos.values()].filter(p=>photoOnly(p)&&allActive(p)&&p.quality?.version!==2);
 if(!pending.length){say('Die sichtbaren Fotos sind bereits geprüft.');return;}
 busy=true;const job=beginWork('Bildqualität wird geprüft','Vorschauen werden lokal geprüft.',0,pending.length);
 let count=0,done=0,failed=0;
 for(const p of pending){
  try{
   const temp=p.demo?null:URL.createObjectURL(p.thumb);let im;try{im=await loadImage(temp||window.DEMO_IMAGES[p.demo]);}finally{if(temp)URL.revokeObjectURL(temp);}
   const c=document.createElement('canvas'),s=72/Math.max(im.naturalWidth,im.naturalHeight);
   c.width=Math.max(4,Math.round(im.naturalWidth*s));c.height=Math.max(4,Math.round(im.naturalHeight*s));
   const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,c.width,c.height);
   const report=C.quality(ctx.getImageData(0,0,c.width,c.height));
   if(report){const next={...p,quality:report};if(!db||await mutation(ph=>ph.put(next))){rememberPhoto(next);count++;}else failed++;}
   else failed++;
  }catch{failed++;}
  if(++done%8===0){stepWork(job,done+' von '+pending.length+' geprüft',done,pending.length);await word();}
 }
 busy=false;render();endWork(job,'Bildprüfung beendet',count+' aktualisiert'+(failed?' · '+failed+' nicht prüfbar':''),done,pending.length);
}
function shareSelection(){
 const picked=[...galleryChoice].filter(id=>photoOnly(photos.get(id)));if(!picked.length)return;
 if(picked.length>24){say('Bitte höchstens 24 Fotos pro Teil-Paket auswählen.');return;}
 shareSet.clear();for(const id of picked)shareSet.add(id);openShare();
}
function filmFromSelection(){
 if(!V.movieOK([...galleryChoice].map(id=>photos.get(id))))return;temporaryFilm=[...galleryChoice];$('memoryTemporary').hidden=false;$('memoryScope').value='temporary';
 setView('memory');$('memoryCreate').focus();
}
async function startDemo(){
 if(busy)return;busy=true;let n=0;
 for(const [key,name,iso,width,height] of demo){const id='demo-'+key;if(photos.has(id))continue;const p={id,demo:key,name,favorite:demoMode&&['berg','see'].includes(key),date:new Date(iso+'T12:00:00').getTime(),dateSource:'Beispiel',width,height,edit:{...S.defaults}};rememberPhoto(p);n++;await save(p);}
 busy=false;render();if(!demoMode)say(n?n+' Beispielbilder hinzugefügt.':'Beispielbilder sind bereits in der Sammlung.');
}
async function makePhoto(file,id,link,relative,previous){
 if(file.size>65*1024*1024)throw Error('Datei ist zu groß');
 const bytes=await file.arrayBuffer();
 let im,u;
 try{
  // Decode from the same bytes as the digest, then release the bitmap after each file.
  const source=new Blob([bytes],{type:file.type});
  if(typeof createImageBitmap==='function'){
   try{im=await createImageBitmap(source);}catch{/* Browser-specific format fallback below. */}
  }
  if(!im){u=URL.createObjectURL(source);im=await loadImage(u);}
  const width=im.naturalWidth||im.width,height=im.naturalHeight||im.height;
  if(width*height>65e6)throw Error('Bild ist zu groß');
 const tr=document.createElement('canvas'),s=Math.min(1,420/Math.max(width,height));tr.width=Math.max(1,Math.round(width*s));tr.height=Math.max(1,Math.round(height*s));tr.getContext('2d').drawImage(im,0,0,tr.width,tr.height);
 const h=document.createElement('canvas');h.width=9;h.height=8;const c=h.getContext('2d',{willReadFrequently:true});c.drawImage(im,0,0,9,8);
 const q=document.createElement('canvas'),scale=72/Math.max(width,height);q.width=Math.max(4,Math.round(width*scale));q.height=Math.max(4,Math.round(height*scale));const cx=q.getContext('2d',{willReadFrequently:true});cx.drawImage(tr,0,0,q.width,q.height);
 const exif=S.timeFromExif(bytes),hint=C.dateHint(file.name,file.lastModified);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 const p={id:id||digest,digest,...(link||{file}),relative,name:file.name,size:file.size,modified:file.lastModified,date:exif??hint.date,dateSource:exif!==null?'Aufnahmedatum':hint.dateSource,timedName:!!hint.timedName,gps:P.gpsFromExif(bytes),gpsParsed:true,width,height,hash:S.visualHash(c),similar:false,thumb:await jpeg(tr,.8),quality:C.quality(cx.getImageData(0,0,q.width,q.height)),edit:previous?.edit||{...S.defaults},favorite:!!previous?.favorite,visibility:previous?.visibility||'active',tags:previous?.tags||'',place:previous?.place||''};
 if(previous?.dateSource==='Manuell'){p.date=previous.date;p.dateSource='Manuell';}
 if(p.edit?.auto?.strength)try{p.enhancedThumb=await enhancedThumb(p,im);}catch{}
 return p;
 }finally{im?.close?.();if(u)URL.revokeObjectURL(u);}
}
async function catalogMedia(file,id,link,relative,previous){
 if(!V.pattern.test(file.name))return makePhoto(file,id,link,relative,previous);
 if(!link&&file.size>65*1024*1024)throw Error('Große Videos bitte über einen Ordner verbinden.');
 const entry=await V.open(file);
 try{
  const {video}=entry,width=video.videoWidth,height=video.videoHeight,duration=video.duration;
  const thumb=document.createElement('canvas'),scale=Math.min(1,420/Math.max(width,height));
  thumb.width=Math.max(1,Math.round(width*scale));thumb.height=Math.max(1,Math.round(height*scale));thumb.getContext('2d').drawImage(video,0,0,thumb.width,thumb.height);
  const hint=C.dateHint(file.name,file.lastModified);
  // Only copied files need a content hash. Linked videos must not be read into memory just to catalog them.
  const digest=link?null:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
  return {id:id||'video:'+digest,kind:'video',digest,...(link||{file}),relative,name:file.name,size:file.size,modified:file.lastModified,date:hint.date,dateSource:hint.dateSource,width,height,duration,thumb:await jpeg(thumb,.8),gpsParsed:true,clipStart:V.segment(duration,previous?.clipStart).start,visibility:previous?.visibility||'active',tags:previous?.tags||'',edit:{...S.defaults}};
 }finally{entry.close();}
}
let viewedClip=null,clipSession=0;
async function viewVideo(p){
 const dlg=$('clipDialog'),preview=$('clipPreview'),key=++clipSession;
 viewedClip?.close();viewedClip=null;
 $('clipName').textContent=p.name;$('clipEdit').hidden=true;preview.replaceChildren(el('p',{role:'status'},'Video wird geladen …'));
 if(!dlg.open)dlg.showModal();
 try{
  const entry=await V.open(await originalFile(p),{start:p.clipStart,controls:true});
  if(key!==clipSession||!dlg.open){entry.close();return;}
  viewedClip=entry;preview.replaceChildren(entry.video);
  entry.video.setAttribute('aria-label',p.name);
  const slider=$('clipStart'),initial=V.segment(entry.video.duration,p.clipStart);
  slider.max=initial.maxStart;slider.value=initial.start;slider.disabled=initial.maxStart<.05;
  const time=()=>V.segment(entry.video.duration,slider.value);
  const label=()=>{const cut=time();$('clipTime').textContent=V.durationText(cut.start)+' bis '+V.durationText(cut.start+cut.length);};label();
  slider.oninput=label;slider.onchange=()=>{entry.video.pause();entry.video.currentTime=time().start;};
  $('clipUse').onclick=async()=>{
   if(busy||!allActive(p))return;
   const next={...p,clipStart:time().start};
   if(db&&!await save(next))return;
   rememberPhoto(next);galleryChoice.add(p.id);selectionMode=true;dlg.close();setView('library');say('Video markiert. Du kannst weitere Fotos oder Videos auswählen.');
  };
  $('clipEdit').hidden=!allActive(p);
 }catch(e){if(key===clipSession)preview.replaceChildren(el('p',{role:'status'},e.message));}
}
function scanControls(on){busy=on;for(const id of ['bestFilesButton','import','demo','folder','startFolder','rescan','story'])$(id).disabled=on;$('pauseScan').hidden=!on;$('pauseScan').disabled=false;}
class StorageFailure extends Error {}
// Small transactions keep the scan resumable without committing one thumbnail at a time.
// Apply each group to the indexes in order, so near duplicates within one batch still match.
async function storeBatch(batch){
 if(!batch.length)return;
 const prior=new Map();
 function stage(p){
  const old=photos.get(p.id);
  if(!prior.has(p.id))prior.set(p.id,old);
  if(old)forgetPhoto(old);
  rememberPhoto(p);
 }
 try{
  for(const p of batch){
   const related=groupMatches(p);
   for(const q of related)if(q.id!==p.id)stage(q);
   stage(p);
  }
  if(db&&!await mutation(ph=>{
   for(const id of prior.keys())ph.put(photos.get(id));
  }))throw new StorageFailure('Katalogspeicher konnte nicht geschrieben werden');
 }catch(error){
  for(const [id,old] of prior){
   forgetPhoto(photos.get(id));photos.delete(id);
   if(old)rememberPhoto(old);
  }
  throw error;
 }
}
async function importFiles(files){
 if(demoMode||busy||!files.length)return;
 scanControls(true);scanStop=false;
 let added=0,dupes=0,skipped=0,done=0,exampleIssue='';
 const total=files.length,copies=[...photos.values()].filter(p=>p.file&&!p.backupCopy).length;
 const job=beginWork('Fotos und Videos werden eingelesen','0 von '+total+' geprüft',0,total);
 try{
  await word();
  for(const file of files){
   if(scanStop)break;
   try{
    if(photos.size>=folderLimit||copies+added>=copyLimit||!mediaAllowed(file.name)){skipped++;if(!exampleIssue)exampleIssue=file.name+': Dateiformat oder Importlimit.';continue;}
    const p=await catalogMedia(file,null,null,file.webkitRelativePath||'');
    if(photos.has(p.id)||[...(dupIndex.get(p.digest)||[])].some(id=>!photos.get(id)?.missing)){dupes++;continue;}
    await storeBatch([p]);added++;
   }catch(e){skipped++;if(!exampleIssue)exampleIssue=file.name+': '+(e.message||'Datei nicht lesbar.');}
   finally{
    done++;stepWork(job,fileCounts(done,added,dupes,skipped).replace(done+' geprüft',done+' von '+total+' geprüft'),done,total);
    if(done%16===0){render();await word();}
   }
  }
 }finally{
  const stopped=done<total;
  scanControls(false);folderUI();setView('library');$('files').value='';$('folderFiles').value='';
  endWork(job,stopped?'Import angehalten':'Import abgeschlossen',fileCounts(done,added,dupes,skipped)+(exampleIssue?' · '+exampleIssue:''),done,total,stopped?'paused':'done');
 }
}
async function* handles(dir,path=''){
 for await(const [name,handle] of dir.entries()){
  if(name.startsWith('.'))continue;
  const rel=path?path+'/'+name:name;if(handle.kind==='directory')yield* handles(handle,rel);else if(handle.kind==='file'&&mediaAllowed(name))yield {handle,rel};
 }
}
async function scanRoots(items){
 if(busy||!items.length)return;
 if(!db){say('Ordnerscan benötigt lokalen Browserspeicher.');return;}
 scanControls(true);scanStop=false;const gen=++scanGeneration;
 let count=0,added=0,skipped=0,missing=0,interrupted=0,exampleIssue='';
 const job=beginWork('Fotoordner wird geprüft','Miro liest die Dateien und aktualisiert die Galerie.');
 try{await word();for(const item of items){
  if(scanStop)break;
  const seen=new Set(),batch=[];let complete=true;
  async function flush(){
   if(!batch.length)return;
   const pending=batch.splice(0);
   await storeBatch(pending);
   added+=pending.length;
  }
  try{
   if(typeof item.handle.queryPermission==='function'&&await item.handle.queryPermission({mode:'read'})!=='granted'){interrupted++;continue;}
   for await(const {handle,rel} of handles(item.handle)){
    if(scanStop||gen!==scanGeneration){complete=false;break;}
    const id='folder:'+item.id+':'+rel;seen.add(id);const old=photos.get(id);count++;
    try{
     if(!old&&photos.size+batch.length>=folderLimit)await flush();
     if(!old&&photos.size>=folderLimit){
      skipped++;if(!exampleIssue)exampleIssue='Kataloggrenze von '+folderLimit+' erreicht.';
      continue;
     }
     const file=await handle.getFile();
     if(old&&old.size===file.size&&old.modified===file.lastModified){
      if(old.missing){
       const restored={...old,missing:false,rootPath:rel,handle:undefined};
       if(!await mutation(ph=>ph.put(restored)))throw new StorageFailure();
       rememberPhoto(restored);
      }
     }else{
      const p=await catalogMedia(file,id,{rootPath:rel,rootId:item.id},item.handle.name+'/'+rel,old);
      batch.push(p);if(batch.length===32)await flush();
     }
    }catch(e){
     if(e instanceof StorageFailure){
      scanStop=true;complete=false;exampleIssue='Speicher prüfen und Ordner danach aktualisieren.';break;
     }
     skipped++;if(!exampleIssue)exampleIssue=rel+': '+(e.message||'Datei nicht lesbar.');
    }
    if(count%16===0)stepWork(job,folderCounts(count,added,skipped));
    if(count%64===0)await word();
    if(added&&(count===64||count%2000===0))render();
   }
  }catch{complete=false;interrupted++;}
  try{await flush();}catch{
   complete=false;scanStop=true;exampleIssue='Speicher prüfen und Ordner danach aktualisieren.';
  }
  if(complete&&!scanStop){const absent=[...photos.values()].filter(p=>p.rootId===item.id&&!seen.has(p.id)&&!p.missing);if(absent.length&&await mutation(ph=>{for(const p of absent)ph.put({...p,missing:true});})){for(const p of absent)p.missing=true;missing+=absent.length;}}
 }}
 finally{
  scanControls(false);folderUI();render();warmSearch();
  const report=[folderCounts(count,added,skipped),missing?missing+' Originale derzeit nicht gefunden':'',interrupted?interrupted+' Ordner nicht vollständig erreichbar':'',scanStop?'Vorhandene Vorschauen bleiben erhalten.':'',exampleIssue].filter(Boolean).join(' · ');
  endWork(job,scanStop?'Ordnerscan angehalten':interrupted?'Ordnerscan unvollständig':'Ordnerscan abgeschlossen',report,null,null,scanStop?'paused':interrupted||skipped?'warning':'done');
 }
}
async function activateFolder(){
 if(demoMode)return;
 if(busy)return;
 if(typeof window.showDirectoryPicker!=='function'){say('Ordnerzugriff ist hier nicht verfügbar. Öffne Miro in Edge oder Chrome am PC oder importiere einzelne Fotos.');return;}
 try{
 const handle=await showDirectoryPicker({mode:'read',id:'bilderbuch-archiv'});let item;
 for(const v of roots.values())if(await handle.isSameEntry(v.handle)){item=v;break;}
 if(!item){item={id:crypto.randomUUID(),handle};roots.set(item.id,item);if(!await mutation((_,st)=>st.put([...roots.values()],'roots'))){roots.delete(item.id);say('Der Ordnerzugriff konnte hier nicht gespeichert werden.');return;}}
 await scanRoots([item]);
 }catch(e){if(e.name!=='AbortError')say('Ordner konnte nicht verbunden werden. Öffne die Seite direkt in Edge oder Chrome.');}
}
async function updateFolders(){
 if(busy)return;
 const allowed=[];
 for(const item of roots.values()){
  try{if(typeof item.handle.queryPermission!=='function'||await item.handle.queryPermission({mode:'read'})==='granted'||await item.handle.requestPermission({mode:'read'})==='granted')allowed.push(item);}catch{}
 }
 if(!allowed.length){say('Kein Ordner zugänglich. Wähle den Ordner über „Fotoordner verbinden“ erneut.');return;}
 await scanRoots(allowed);
}
async function setFlag(p,visibility){
 if(busy)return;
 if(visibility==='trash'&&!confirm('„'+p.name+'“ in den Miro-Papierkorb legen? Die Originaldatei bleibt unverändert.'))return;
 const next={...p,visibility};if(db&&!await save(next))return;
 rememberPhoto(next);shareSet.delete(p.id);$('editor').close();render();
 say(visibility==='active'?'Foto wieder eingeblendet.':visibility==='hidden'?'Foto ausgeblendet. In „Ausgeblendet“ kannst du es zurückholen.':'Foto im Miro-Papierkorb. Die Originaldatei bleibt unverändert.');
}
async function edit(id){
 const p=photos.get(id);if(!p)return;current=id;
 const dlg=$('editor'),old=$('preview');delete old.dataset.previewOnly;old.replaceChildren(el('p',{},'Bild wird geladen …'));
 $('editTitle').textContent=p.name;$('controls').replaceChildren();if(!dlg.open)dlg.showModal();
 try{
 let im;try{im=await original(p);}catch{im=await loadImage(src(p,true));old.dataset.previewOnly='true';}if(current!==id||!dlg.open)return;const c=document.createElement('canvas');c.width=830;c.height=650;old.replaceChildren(c);
 const local={...S.defaults,...p.edit,auto:E.params(p.edit?.auto)};const dateInput=el('input',{type:'date','aria-label':'Aufnahmedatum korrigieren'}),placeInput=el('input',{type:'text',maxlength:'120',value:p.place||'',placeholder:'z. B. Ostsee'}),tagInput=el('input',{type:'text',maxlength:'150',value:p.tags||'',placeholder:'z. B. Urlaub, Geburtstag'});
 let compareOriginal=false,pending=0,saving=false;
 const controls=$('controls'),mode=el('div',{class:'photoMode',role:'status'},'Bearbeitung');
 const draw=()=>{const ctx=c.getContext('2d');ctx.fillStyle='#e8e9df';ctx.fillRect(0,0,c.width,c.height);S.draw(ctx,im,0,0,c.width,c.height,compareOriginal?S.defaults:local);};const queue=()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(draw);};
 const before=el('button',{class:'quiet',type:'button',onclick:()=>display(true)},'Original');
 const after=el('button',{class:'quiet',type:'button',onclick:()=>display(false)},'Bearbeitung');
 const display=flag=>{compareOriginal=flag;before.setAttribute('aria-pressed',String(flag));after.setAttribute('aria-pressed',String(!flag));mode.textContent=flag?'Original':'Bearbeitung';queue();};
 old.prepend(el('div',{class:'photoCompareBar'},mode,el('div',{class:'photoCompare','aria-label':'Vorher-Nachher-Vergleich'},before,after)));
 const strength=el('input',{type:'range',min:0,max:100,step:5,'aria-label':'Stärke der Autokorrektur'});
 const strengthValue=el('span',{class:'rangeValue','aria-hidden':'true'});
 const effectInfo=el('p',{class:'help',role:'status'});
 const disableAuto=el('button',{class:'quiet',type:'button',onclick:()=>{local.auto=null;syncAuto();display(false);}},'Autokorrektur entfernen');
 const strengthField=el('label',{},el('span',{},'Stärke ',strengthValue),strength);
 const auto=el('button',{class:'primary',type:'button',onclick:()=>{try{
   const a=E.fromImage(im);if(!a){effectInfo.textContent='Dieses Bild enthält zu wenig sichtbare Fläche für die Autokorrektur.';return;}
   local.auto=a;syncAuto();display(false);
  }catch{effectInfo.textContent='Für dieses Foto ist die Autokorrektur nicht verfügbar.';}
 }},'Foto automatisch verbessern');
 function syncAuto(){
  const q=local.auto;strengthField.hidden=disableAuto.hidden=!q;
  if(!q){effectInfo.textContent='Passt Licht, Farbe und Details ans Foto an. Kein Upload.';return;}
  strength.value=Math.round(q.strength*100);strengthValue.textContent=strength.value+' %';
  const actions=[];if(Math.abs(q.exposure)+q.shadow+q.highlight+Math.abs(q.contrast)>.018)actions.push('Licht & Kontrast');
  if(Math.abs(q.r-1)+Math.abs(q.g-1)+Math.abs(q.b-1)>.022)actions.push('Weißabgleich');
  if(Math.abs(q.colour)>.02)actions.push('Farben');
  if(q.sharp>.02)actions.push('Detailschärfe');
  effectInfo.textContent=+strength.value===0?'Autokorrektur auf 0 % gestellt.':actions.length?'Vorschlag: '+actions.join(' · '):'Dieses Foto braucht kaum Korrekturen.';
 }
 strength.addEventListener('input',()=>{if(!local.auto)return;local.auto={...local.auto,strength:+strength.value/100};syncAuto();display(false);});
 const autoPanel=el('div',{class:'autoEnhancePanel'},auto,effectInfo,strengthField,disableAuto);controls.append(autoPanel);
 const controlsList=[['light','Helligkeit',-65,65,1],['contrast','Kontrast',-55,65,1],['colour','Sättigung',-100,90,1],['tilt','Geraderichten',-15,15,1],['zoom','Mittig zuschneiden',1,2.4,.05]];
 const fine=el('details',{class:'editorDisclosure'},el('summary',{},'Manuell bearbeiten')),fineBody=el('div',{class:'editorDisclosureBody'});fine.append(fineBody);controls.append(fine);
 const sync=[];for(const [key,label,min,max,step] of controlsList){const input=el('input',{type:'range',min,max,step,value:local[key],'aria-label':label});const out=el('span',{class:'rangeValue','aria-hidden':'true'}),update=()=>{input.value=local[key];out.textContent=key==='zoom'?Math.round(local[key]*100)+' %':key==='tilt'?local[key]+'°':local[key];};sync.push(update);update();input.addEventListener('input',()=>{local[key]=+input.value;update();display(false);});fineBody.append(el('label',{},el('span',{},label,out),input));}
 const motifFields=el('fieldset',{class:'motifFields'},el('legend',{},'Motive korrigieren'));
 const motifChecks=Object.entries(Motifs.names).filter(([k])=>k!=='other').map(([key,label])=>{
  const box=el('input',{type:'checkbox',value:key});
  box.checked=Motifs.tags(p).includes(key);
  motifFields.append(el('label',{},box,label));return box;
 });
 const buttons=el('div',{class:'editactions'});
 buttons.append(el('button',{class:'quiet',onclick:()=>{local.turn=(local.turn+90)%360;display(false);}},'↻ 90°'),el('button',{class:'quiet',onclick:()=>{Object.assign(local,S.defaults);sync.forEach(f=>f());syncAuto();display(false);}},'Zurücksetzen'));
 const apply=el('button',{class:'primary',onclick:async()=>{
  if(busy||saving)return;saving=true;apply.disabled=true;
  const next={...p,edit:{...local},tags:tagInput.value.trim(),place:placeInput.value.trim()};
  const keys=motifChecks.filter(x=>x.checked).map(x=>x.value);
  if(keys.length||p.motif)next.motif={version:1,tags:keys.length?keys:['other']};
  const done=()=>{saving=false;apply.disabled=false;};
  if(dateInput.value){const when=new Date(dateInput.value+'T12:00:00').getTime();if(!Number.isFinite(when)){say('Bitte ein gültiges Datum eingeben.');done();return;}next.date=when;next.dateSource='Manuell';}
  if(next.edit.auto?.strength){try{next.enhancedThumb=await enhancedThumb(next,im);}catch{delete next.enhancedThumb;}}
  else delete next.enhancedThumb;
  if(!dlg.open||current!==id){done();return;}
  if(db&&!await save(next)){done();return;}
  forgetPhoto(p);rememberPhoto(next);dlg.close();render();say('Bearbeitung gespeichert. Original unverändert.');done();
 }},'Übernehmen');
 fineBody.append(buttons);
 const actions=el('div',{class:'editactions editorPrimary'},apply);
 if(allActive(p)||state.order.includes(id)){
  const bookButton=el('button',{class:'quiet',type:'button',onclick:async()=>{const add=!state.order.includes(id);if(await setBookSelection([id],add))bookButton.textContent=add?'Aus dem Fotobuch entfernen':'Ins Fotobuch';}},state.order.includes(id)?'Aus dem Fotobuch entfernen':'Ins Fotobuch');actions.append(bookButton);
 }
 if(!old.dataset.previewOnly&&allActive(p)){
  const copy=el('button',{class:'quiet',type:'button',onclick:async()=>{
   if(copy.disabled||saving||busy)return;
   copy.disabled=true;
   try{
    const blob=await photoCopy({...p,edit:structuredClone(local)});
    download(blob,p.name.replace(/\.[^.]+$/,'')+'-Miro.jpg');
   }catch{mode.textContent='JPEG nicht verfügbar. Ordnerzugriff prüfen.';}
   finally{copy.disabled=false;}
  }},'JPEG-Kopie speichern');
  actions.append(copy,el('small',{class:'help'},'Mit aktuellen Änderungen · bis 2.400 Pixel · ohne ursprüngliche EXIF-Daten'));
 }
 const fileBox=el('details',{class:'editorDisclosure'},el('summary',{},'Details und Organisieren')),fileBody=el('div',{class:'editorDisclosureBody'}),manage=el('div',{class:'editactions'});
 fileBox.append(fileBody);
 if(p.visibility==='trash'||p.visibility==='hidden')manage.append(el('button',{class:'quiet',onclick:()=>setFlag(p,'active')},'Wiederherstellen'));
 if(C.visible(p,'all'))manage.append(el('button',{class:'quiet',onclick:()=>setFlag(p,'hidden')},'Ausblenden'));
 if(p.visibility!=='trash')manage.append(el('button',{class:'quiet',onclick:()=>setFlag(p,'trash')},'In Miro-Papierkorb'));
 fileBody.append(el('p',{class:'help'},p.dateSource+': '+shortDate.format(p.date)+' · '+p.width+' × '+p.height+' px'),...(old.dataset.previewOnly?[el('p',{class:'help'},'Nur Vorschau sichtbar. Für das Original bitte den Ordnerzugriff erneuern.')]:[]),motifFields,el('label',{},'Stichwörter',tagInput),el('label',{},'Aufnahmedatum korrigieren',dateInput),el('label',{},'Ortsname ergänzen',placeInput),...(P.coords(p)?[el('p',{class:'help'},p.demo?'Beispielort: '+P.demoMeta[p.demo].where:'GPS-Daten vorhanden')]:[]),manage);controls.append(fileBox,actions);syncAuto();display(false);
 }catch{old.replaceChildren(el('p',{},'Bild konnte nicht geöffnet werden.'));}
}
function pageCanvas(size,fmt=state.format){
 const c=document.createElement('canvas'),[w,h]=B.format(fmt);c.width=Math.round(size*w/Math.max(w,h));c.height=Math.round(size*h/Math.max(w,h));return c;
}
function textFit(ctx,text,max){if(ctx.measureText(text).width<=max)return text;let s=text;while(s.length&&ctx.measureText(s+'…').width>max)s=s.slice(0,-1).trimEnd();return s+'…';}
function writeTitle(ctx,title,w,h){
 const words=title.split(/\s+/);let first='',i=0;for(;i<words.length;i++){const add=first?first+' '+words[i]:words[i];if(ctx.measureText(add).width>w*.82)break;first=add;}
 if(i===words.length){ctx.fillText(first,w*.5,h*.83);return;}
 if(!first){ctx.fillText(textFit(ctx,title,w*.82),w*.5,h*.83);return;}
 ctx.fillText(first,w*.5,h*.805);ctx.fillText(textFit(ctx,words.slice(i).join(' '),w*.82),w*.5,h*.865);
}
function getLook(page,fmt=state.format){const saved=B.get(page,state.pageLooks),look=saved||B.make(page,B.defaultStyle(page),fmt);return {...look,design:D.options(saved?state.pageLooks[B.pageKey(page)]?.design:null,look.color)};}
function bookPixelWarning(p,f,fill,fmt){const dim=Array.isArray(fmt)?fmt:B.format(fmt),w=f[2]*dim[0]/25.4,h=f[3]*dim[1]/25.4,e={...S.defaults,...p.edit},g=S.geometry(p.width,p.height,e);const resolution=fill?Math.min(g.w/w,g.h/h):Math.max(g.w/w,g.h/h);return resolution/g.z<175;}
function paintLoaded(canvas,page,title,index,total,look,imgs,fmt,region=null){
 const ctx=canvas.getContext('2d'),[x,y,w,h]=region||[0,0,canvas.width,canvas.height],unit=Math.min(w,h);
 ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
 const d=look.design||D.options(null,look.color),ink=D.palettes[d.palette][3];
 if(!region)D.background(ctx,w,h,d,imgs[0]);
 let warn=false,fill=look.fit?look.fit==='cover':page.kind==='cover'||look.style==='full';
 imgs.forEach((img,i)=>{const f=look.frames[i],p=photos.get(look.ids[i]);if(!img||!f||!p)return;
 const rect=[f[0]*w,f[1]*h,f[2]*w,f[3]*h],pad=d.frame==='paper'||look.style==='polaroid'?unit*.014:0;
 ctx.save();if(d.frame==='shadow'){ctx.fillStyle='#13201766';ctx.shadowColor='#20232885';ctx.shadowBlur=unit*.025;ctx.shadowOffsetY=unit*.008;ctx.fillRect(...rect);ctx.shadowBlur=0;ctx.shadowOffsetY=0;}
 if(pad||!fill){ctx.fillStyle=pad?'#fffdf7':ink+'16';ctx.fillRect(...rect);}
 const [x,y,rw,rh]=rect;S.draw(ctx,img,x+pad,y+pad,rw-2*pad,rh-2*pad,p.edit,fill?'cover':'contain',d.focus[i]);
 if(d.frame==='border'){ctx.lineWidth=unit*.003;ctx.strokeStyle=ink;ctx.strokeRect(...rect);}
 ctx.restore();warn ||= bookPixelWarning(p,f,fill,fmt);
 });
 if(page.kind==='cover'&&d.showTitle){const y={top:.075,middle:.46,bottom:.76}[d.anchor],label={text:'F O T O B U C H',x:.08,w:.84,y,size:.021,font:'clean',align:'center',weight:'bold'};
  if(d.anchor!=='bottom'){ctx.fillStyle=(d.base||D.palettes[d.palette][1])+'e8';ctx.fillRect(0,(y-.025)*h,w,.19*h);}
  D.textPaint(ctx,label,w,h,ink);D.textPaint(ctx,{...label,text:title,y:y+.043,size:.047,font:d.font,weight:'normal'},w,h,ink);
 }else if(page.kind!=='cover'&&look.style!=='full'){D.textPaint(ctx,{text:String(index).padStart(2,'0')+' / '+String(total-1).padStart(2,'0'),align:'center',x:.2,w:.6,y:.955,size:.018,font:'clean'},w,h,ink);}
 if(d.lines){ctx.strokeStyle=ink+'8c';ctx.lineWidth=unit*.002;ctx.strokeRect(w*.035,h*.035,w*.93,h*.93);}
 d.text.forEach(t=>D.textPaint(ctx,t,w,h,ink));
 ctx.restore();return warn;
}
async function paint(canvas,page,title,index,total,useThumb,fmt=state.format,look=getLook(page,fmt)){
 const imgs=await Promise.all(look.ids.map(id=>{const p=photos.get(id);return p?(useThumb?loadImage(src(p,true)):original(p)):null;}));
 return paintLoaded(canvas,page,title,index,total,look,imgs,fmt);
}
let pageSession=null;
function closePageEditor(){pageSession=null;$('pageEdit').hidden=true;$('pageTools').replaceChildren();}
function editPage(page,index,total){
 const fmt=state.format,tag=B.pageKey(page),host=$('pageTools'),sheet=$('pageEdit');
 pageSession={tag};
 sheet.hidden=false;host.replaceChildren();$('pageEditTitle').textContent=index?'Seite '+index+' bearbeiten':'Cover bearbeiten';
 const stage=el('div',{class:'sheetStage'}),canvas=pageCanvas(850,fmt),picLayer=el('div',{class:'sheetLayer'}),dim=B.format(fmt);
 stage.style.aspectRatio=dim[0]+' / '+dim[1];stage.style.width='min(100%, '+(64*dim[0]/dim[1]).toFixed(2)+'svh)';stage.append(canvas,picLayer);
 const side=el('div',{class:'sheetControls'}),bars=el('div',{class:'editactions'}),numeric=el('div',{class:'frameFields'}),summary=el('p',{class:'help',role:'status'},'Foto ziehen oder in Prozent positionieren.'),undoStack=[];
 let look=getLook(page,fmt),focus=0,token=0,slots=[],inputs=[],imageCache=new Map(),session=pageSession,frameId=0;
 const opt=(value,name)=>el('option',{value},name);
 const selectStyle=el('select',{},...Object.entries(B.styles).map(([v,n])=>opt(v,n)));
 const selectFit=el('select',{},opt('auto','Zum Layout passend'),opt('contain','Ganzes Foto'),opt('cover','Rahmen füllen'));
 const selectPhoto=el('select',{'aria-label':'Reihenfolge auf der Seite'});
 const undo=el('button',{class:'quiet',onclick:()=>{if(!undoStack.length)return;look=undoStack.pop();sync();commit('Änderung rückgängig gemacht.');}},'Rückgängig');
 const suggest=el('button',{class:'quiet',onclick:()=>{remember();const proposal=B.adaptive(page,id=>photos.get(id),fmt);applyLayout(proposal.style,proposal.ids);sync();commit('Layout anhand der Bildformate vorgeschlagen.');}},'Layout vorschlagen');
 const reset=el('button',{class:'quiet',onclick:()=>{remember();look={...B.make(page,B.defaultStyle(page),fmt),design:D.options()};sync();commit('Standardlayout wiederhergestellt.');}},'Seite zurücksetzen');
 bars.append(suggest,undo,reset);
 const geometryPanel=el('div',{class:'geometryPanel'},el('label',{},'Seitenlayout',selectStyle),el('label',{},'Bildausschnitt',selectFit),el('div',{class:'frameHeading'},'Ausgewählter Rahmen'),numeric);
 if(look.ids.length>1)geometryPanel.append(el('label',{},'Foto im Rahmen tauschen',selectPhoto));
 const picture=id=>{if(!imageCache.has(id))imageCache.set(id,loadImage(src(photos.get(id),true)));return imageCache.get(id);};
 const ui=BookDesignUI.build({el,D,B,page,fmt,stage,preview:async(c,option)=>{const imgs=await Promise.all(option.ids.map(picture));paintLoaded(c,page,state.title,index,total,option,imgs,fmt);},newCanvas:()=>pageCanvas(190,fmt),geometryPanel,busy:()=>busy,get:()=>look,frameIndex:()=>focus,remember,renderStage,commit,update:()=>{controls();renderStage();},sync,applyLayout});
 side.append(ui.root,bars,summary);
 host.append(el('div',{class:'sheetEditor'},stage,side));
 function applyLayout(style,ids=look.ids){
  const before=look;look={...B.make(page,style,fmt,ids,before.color),fit:before.fit,design:{...before.design,focus:ids.map(id=>before.design.focus[before.ids.indexOf(id)]||[.5,.5])}};
 }
 function remember(){undoStack.push(structuredClone(look));if(undoStack.length>25)undoStack.shift();undo.disabled=false;}
 async function commit(message='Seite gespeichert.'){
  if(pageSession!==session||busy)return;
  state.pageLooks??={};state.pageLooks[tag]=structuredClone(look);
  const c=document.getElementById('bookthumb-'+index);if(c)paint(c,page,state.title,index,total,true,fmt,structuredClone(look)).then(warn=>{const cap=c.closest('figure')?.querySelector('figcaption');if(cap){cap.replaceChildren(index?'Seite '+index:'Cover');if(warn)cap.append(' · ',el('span',{class:'warn'},'Auflösung prüfen'));}}).catch(()=>{});
  if(await save())summary.textContent=message;
 }
 function renderStage(){
  if(pageSession!==session)return;
  const stamp=++token,snapshot=structuredClone(look);
  cancelAnimationFrame(frameId);
  frameId=requestAnimationFrame(async()=>{try{const imgs=await Promise.all(snapshot.ids.map(id=>{if(!imageCache.has(id))imageCache.set(id,loadImage(src(photos.get(id),true)));return imageCache.get(id);}));if(stamp===token&&pageSession===session)paintLoaded(canvas,page,state.title,index,total,snapshot,imgs,fmt);}catch{summary.textContent='Ein Foto konnte nicht geladen werden.';}});
 }
 function controls(){
  const r=look.frames[focus];
  slots.forEach((slot,i)=>{const [x,y,w,h]=look.frames[i];Object.assign(slot.style,{left:(x*100)+'%',top:(y*100)+'%',width:(w*100)+'%',height:(h*100)+'%'});slot.dataset.focus=String(i===focus);});
  inputs.forEach((x,i)=>{if(document.activeElement!==x||x.type==='number')x.value=Math.round(r[i]*100);});
  selectPhoto.value=String(focus);ui.refreshFrame();
 }
 function choose(i){focus=i;controls();}
 function attachPointer(surface,i,resize){
  surface.addEventListener('pointerdown',e=>{
   if(busy||e.button!==0)return;e.preventDefault();e.stopPropagation();choose(i);surface.focus({preventScroll:true});surface.setPointerCapture(e.pointerId);
   const before=[...look.frames[i]],start=[e.clientX,e.clientY],rect=stage.getBoundingClientRect();let actually=false;
   const move=ev=>{if(ev.pointerId!==e.pointerId)return;const d=[(ev.clientX-start[0])/rect.width,(ev.clientY-start[1])/rect.height];if(!actually&&Math.abs(d[0])+Math.abs(d[1])<.008)return;
    if(!actually){remember();actually=true;}look.frames[i]=B.change(before,d,resize);controls();renderStage();};
   const end=ev=>{if(ev.pointerId!==e.pointerId)return;surface.removeEventListener('pointermove',move);surface.removeEventListener('pointercancel',end);surface.removeEventListener('pointerup',end);if(actually)commit();};
   surface.addEventListener('pointermove',move);surface.addEventListener('pointercancel',end);surface.addEventListener('pointerup',end);
  });
  surface.addEventListener('keydown',e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d||busy)return;e.preventDefault();choose(i);remember();look.frames[i]=B.change(look.frames[i],d.map(x=>x*(e.shiftKey?.05:.01)),resize);controls();renderStage();commit();});
 }
 function sync(){
  selectStyle.value=look.style;selectFit.value=look.fit||'auto';undo.disabled=!undoStack.length;
  selectPhoto.replaceChildren(...look.ids.map((id,i)=>opt(String(i),photos.get(id)?.name||'Foto '+(i+1))));
  picLayer.replaceChildren();slots=look.ids.map((id,i)=>{const name=photos.get(id)?.name||'Foto '+(i+1);
   const move=el('button',{class:'sheetMove','aria-label':'Position: '+name,onfocus:()=>choose(i)},String(i+1));
   const resize=el('button',{class:'sheetResize','aria-label':'Größe: '+name,onfocus:()=>choose(i)},'◢');
   attachPointer(move,i,false);attachPointer(resize,i,true);const slot=el('div',{class:'sheetSlot'},move,resize);picLayer.append(slot);return slot;
  });controls();ui.sync();renderStage();
 }
 inputs=['Links %','Oben %','Breite %','Höhe %'].map((name,i)=>{const input=el('input',{type:'number',min:i>=2?'9':'0',max:'100',step:'1'});input.addEventListener('change',()=>{if(busy)return;const n=input.valueAsNumber;if(!Number.isFinite(n)){controls();return;}remember();const f=[...look.frames[focus]];f[i]=n/100;look.frames[focus]=B.limit(f);controls();renderStage();commit();});numeric.append(el('label',{},name,input));return input;});
 selectStyle.addEventListener('change',()=>{if(busy)return;remember();applyLayout(selectStyle.value);sync();commit();});
 selectFit.addEventListener('change',()=>{if(busy)return;remember();look.fit=selectFit.value==='auto'?null:selectFit.value;sync();commit();});
 selectPhoto.addEventListener('change',()=>{if(busy)return;const other=+selectPhoto.value;if(other===focus)return;remember();[look.ids[other],look.ids[focus]]=[look.ids[focus],look.ids[other]];const positions=look.design.focus;[positions[other],positions[focus]]=[positions[focus]||[.5,.5],positions[other]||[.5,.5]];sync();commit('Fotos auf dieser Seite getauscht.');});
 sync();$('closePage').focus({preventScroll:true});sheet.scrollIntoView({block:'nearest'});
}
let switchingBook=false;
const bookFields=['title','layout','format','order','pageLooks','assistPlan'];
function captureBook(){return structuredClone(Object.fromEntries(bookFields.map(k=>[k,state[k]])));}
function useBook(fields){for(const k of bookFields)state[k]=fields[k];}
function syncBookFields(){$('title').value=state.title;$('layout').value=state.layout;$('format').value=state.format;}
async function changeVariant(id,fresh=null,additions=[]){
 if(busy||switchingBook||id===state.bookVariant)return;
 if(!fresh&&!state.bookVariants[id])return;
 switchingBook=true;
 const prevId=state.bookVariant,prev=captureBook(),all={...state.bookVariants};
 state.bookVariants={...state.bookVariants,[prevId]:prev};
 const next=fresh||state.bookVariants[id];delete state.bookVariants[id];
 useBook(structuredClone(next));state.bookVariant=id;
 let saved=!db&&(!additions.length||!!window.Family);
 try{
  if(db)saved=await mutation((ph,st)=>{
   for(const photo of additions)ph.add(photo);
   st.put(state,'state');
  });
 }catch{saved=false;}
 if(!saved){useBook(prev);state.bookVariants=all;state.bookVariant=prevId;switchingBook=false;return;}
 for(const p of additions)rememberPhoto(p);
 switchingBook=false;closePageEditor();storyUndo=null;$('storyUndo').hidden=true;syncBookFields();renderBook();
 return true;
}
let backupBusy=false;
function backupUI(on,total=1){
 backupBusy=on;busy=on;$('backupClose').disabled=on;$('backupRestore').disabled=on||!db;$('backupSave').disabled=on||!selected().length;
 const bar=$('backupProgress');bar.hidden=!on;bar.max=Math.max(1,total);bar.value=0;
}
async function demoBackupPhoto(p){
 const image=await original(p),canvas=document.createElement('canvas');
 canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);
 try{return await jpeg(canvas,.95);}finally{canvas.width=canvas.height=1;}
}
async function exportBookBackup(){
 const ids=selected(),status=$('backupStatus');
 if(busy||!ids.length)return;
 if(ids.length>BookBackup.maxPhotos){status.textContent='Zu viele Fotos. Eine Sicherung kann bis zu 120 Fotos enthalten.';return;}
 const pages=bookPagesNow(ids),valid=new Set(ids),book=captureBook();
 book.order=ids;book.pageLooks=Object.fromEntries(pages.map(page=>[B.pageKey(page),getLook(page,book.format)]));
 if(book.assistPlan){
  const plan=book.assistPlan;
  book.assistPlan={cover:pages[0].ids[0],pages:plan.pages.map(p=>({ids:p.ids.filter(id=>valid.has(id))})),chapters:plan.chapters,report:plan.report};
 }
 backupUI(true,ids.length);
 try{
  const entries=[];let total=0;
  for(const id of ids){
   const p=photos.get(id);status.textContent='Sicherung wird erstellt: '+(entries.length+1)+' von '+ids.length+' Fotos.';
   const blob=p.demo?await demoBackupPhoto(p):await originalFile(p);total+=blob.size;
   if(total>BookBackup.limit)throw Error('Das Buch überschreitet 100 MB. Teile es für die Sicherung in mehrere kleinere Entwürfe.');
   const date=Number.isFinite(p.date)?p.date:Date.now();
   entries.push({id,name:p.name,date,dateSource:p.dateSource,edit:p.edit,tags:p.tags,place:p.place,blob});
   $('backupProgress').value=entries.length;
  }
  const bytes=BookBackup.serialize(book,entries),day=new Date().toISOString().slice(0,10);
  download(bytes,'Miro-Fotobuch-'+day+'.miro');
  status.textContent='Sicherung heruntergeladen. Die Datei enthält '+ids.length+' '+(ids.length===1?'Foto':'Fotos')+' und das Layout.';
 }catch(e){status.textContent=e.message||'Sicherung konnte nicht erstellt werden.';}
 finally{backupUI(false);}
}
const cleanBookEdit=raw=>{
 const s=raw||{},limit=(v,lo,hi,d)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):d;
 return {light:limit(s.light,-100,100,0),contrast:limit(s.contrast,-100,100,0),colour:limit(s.colour,-100,100,0),zoom:limit(s.zoom,1,4,1),turn:[0,90,180,270,-90,-180,-270].includes(s.turn)?s.turn:0,tilt:limit(s.tilt,-45,45,0),auto:s.auto?E.params(s.auto):null};
};
async function restoreBookBackup(file){
 if(busy||!file||!db)return;
 const status=$('backupStatus');backupUI(true);status.textContent='Projektdatei wird geprüft …';
 try{
  const {book,entries}=await BookBackup.deserialize(file);
  if(photos.size+entries.length>folderLimit)throw Error('Für die Sicherung ist im bestehenden Katalog nicht genug Platz. Öffne sie in einem neuen Browserprofil.');
  const uid=crypto.randomUUID(),id='restore-'+uid;
  const mapping=new Map(entries.map(({id:old},i)=>[old,'backup:'+uid+':'+i]));
  const next=BookBackup.remap(book,mapping),updated=[];
  $('backupProgress').max=entries.length;
  for(const x of entries){
   status.textContent='Fotos werden wiederhergestellt: '+(updated.length+1)+' von '+entries.length+'.';
   const copy=new File([x.blob],x.name,{type:x.type,lastModified:x.date??Date.now()});
   const p=await makePhoto(copy,mapping.get(x.id),null,'',{edit:cleanBookEdit(x.edit),tags:typeof x.tags==='string'?x.tags.slice(0,240):'',place:typeof x.place==='string'?x.place.slice(0,120):''});
   if(Number.isFinite(x.date)){p.date=x.date;p.dateSource=['Aufnahmedatum','Manuell','Dateiname','Beispiel'].includes(x.dateSource)?x.dateSource:'Datum aus der Sicherung';}
   p.backupCopy=true;updated.push(p);$('backupProgress').value=updated.length;
  }
  for(const look of Object.values(next.pageLooks))look.design=D.options(look.design,look.color);
  const versions={...state.bookVariants,[state.bookVariant]:captureBook()};
  const nextState={...state,...next,bookVariant:id,bookVariants:versions};
  status.textContent='Entwurf und Fotos werden gespeichert …';
  if(!await mutation((ph,st)=>{for(const p of updated)ph.put(p);st.put(nextState,'state');}))throw Error('Nicht übernommen. Bitte freien Browserspeicher prüfen.');
  updated.forEach(rememberPhoto);Object.assign(state,nextState);closePageEditor();storyUndo=null;$('storyUndo').hidden=true;syncBookFields();setView('book');
  status.textContent='Als eigener Entwurf geöffnet: „'+state.title+'“. Vorhandene Bücher und Fotos sind weiterhin da.';
 }catch(e){status.textContent=(e.message||'Projektdatei konnte nicht geöffnet werden.')+' Bestehende Entwürfe bleiben unverändert.';}
 finally{backupUI(false);$('backupFile').value='';if(active==='book')renderBook();}
}
let bookStep=1, bookReached=1;
const flowPanels=['bookDraftStep','bookDesignStep','bookExportStep'];
const flowTitles=['bookDraftTitle','bookDesignTitle','bookExportTitle'];
function renderBookFlow(hasDraft){
 if(!hasDraft){bookStep=1;bookReached=1;}
 for(const [i,panel] of flowPanels.entries()){
  const n=i+1,button=$('bookStep'+n);
  $(panel).hidden=n!==bookStep;
  button.disabled=n>bookReached;
  if(n===bookStep)button.setAttribute('aria-current','step');
  else button.removeAttribute('aria-current');
 }
 $('bookNextDesign').disabled=!hasDraft;
}
function goBookStep(n,{focus=true}={}){
 if(busy||switchingBook||n<1||n>3||(n>1&&!selected().length))return;
 if(n!==2)closePageEditor();
 if($('manualOrder').open)$('manualOrder').close();
 bookStep=n;bookReached=Math.max(n,bookReached);renderBookFlow(!!selected().length);
 if(focus)$(flowTitles[n-1]).focus();
}
function bindBookFlow(){
 for(let n=1;n<=3;n++)$('bookStep'+n).addEventListener('click',()=>goBookStep(n));
 $('bookNextDesign').addEventListener('click',()=>goBookStep(2));
 $('bookNextExport').addEventListener('click',()=>goBookStep(3));
 $('bookBackDesign').addEventListener('click',()=>goBookStep(2));
 $('bookPickPhotos').addEventListener('click',()=>{
  setView('library');
  if(window.Family&&!demoMode){$('albumSource').focus();return;}
  if(!selectionMode){selectionMode=true;galleryChoice.clear();render();}
  $('selectMode').focus();
 });
 $('bookOrderOpen').addEventListener('click',()=>{if(!busy)$('manualOrder').showModal();});
}
function bindBookBackup(){
 const dlg=$('backupDialog');
 for(const id of ['backupOpen','backupOpenStart'])$(id).addEventListener('click',()=>{if(busy)return;backupUI(false);$('backupStatus').textContent=db?'':'Wiederherstellen ist ohne lokalen Browserspeicher nicht möglich.';dlg.showModal();});
 dlg.addEventListener('cancel',e=>{if(backupBusy)e.preventDefault();});
 $('backupSave').addEventListener('click',exportBookBackup);
 $('backupRestore').addEventListener('click',()=>{if(!busy)$('backupFile').click();});
 $('backupFile').addEventListener('change',e=>restoreBookBackup(e.currentTarget.files[0]));
}
function bookPagesNow(ids){
 if(!state.assistPlan)return S.bookPages(ids,state.layout);
 if(!ids.length)return [];
 const visible=new Set(ids),cover=visible.has(state.assistPlan.cover)?state.assistPlan.cover:ids[0];
 const pages=[{kind:'cover',ids:[cover]}],used=new Set();
 const kind=n=>['','single','pair','three'][n];
 for(const p of state.assistPlan.pages){
  const include=p.ids.filter(id=>visible.has(id)&&(!used.has(id))&&(id!==cover||ids.length===1));
  if(!include.length)continue;
  pages.push({kind:kind(include.length),ids:include});include.forEach(id=>used.add(id));
 }
 const rest=ids.filter(id=>!used.has(id)&&(id!==cover||ids.length===1));
 for(let k=0;k<rest.length;k+=2){const take=rest.slice(k,k+2);pages.push({kind:kind(take.length),ids:take});}
 return pages;
}
function renderBookAssistant(pages){
 const plan=state.assistPlan,swap=$('bookVersion'),versions=$('bookVersions');
 const keys=[...new Set(['manual',...Object.keys(state.bookVariants),state.bookVariant])];
 versions.hidden=keys.length<=1;
 swap.replaceChildren(...keys.map(k=>{
  const data=k===state.bookVariant?state:state.bookVariants[k];
  return el('option',{value:k},k==='manual'?'Mein Buch'+(data?.title?' · '+data.title:''):k.startsWith('restore-')?'Sicherung · '+(data?.title||'Fotobuch'):'Auto-Entwurf '+k.slice(5)+' · '+(data?.title||'Fotobuch'));
 }));
 swap.value=state.bookVariant;
 $('bookOrderOpen').hidden=!!plan;$('manualLayout').hidden=!!plan;
 const report=$('autoReport');report.hidden=!plan||!pages.length;report.replaceChildren();
 if(report.hidden)return;
 const r=plan.report,bits=[r.selected+' von '+r.source+' Fotos für den ursprünglichen Entwurf gewählt'];
 if(r.dupes)bits.push(r.dupes+' exakte Duplikate ausgelassen');
 if(r.series)bits.push(r.series+' ähnliche Serienbilder erkannt');
 if(r.documents)bits.push(r.documents+' erkennbare Screenshots oder Dokumente ausgelassen');
 if(r.quality)bits.push(r.quality+' ausgewählte Fotos mit Qualitätshinweis');
 const links=A.chapterLinks(plan,pages);
 if(links.length){
  const items=links.map(c=>{
   const destination=c.target?'Seite '+c.target:'Cover';
   const jump=el('button',{type:'button',class:'chapterJump',onclick:()=>{
    const button=$('bookthumb-'+c.target)?.closest('button');
    if(button){button.focus({preventScroll:true});button.scrollIntoView({block:'center',inline:'nearest'});}
   }},el('strong',{},c.label),el('span',{},destination+(c.range?' · '+c.range:'')));
   return el('li',{},jump);
  });
  report.append(el('nav',{'aria-labelledby':'bookChaptersTitle'},el('h3',{id:'bookChaptersTitle'},'Kapitel'),el('ul',{class:'chapterList'},...items)));
 }
 report.append(el('p',{class:'help chapterReport'},bits.join(' · ')+'.'));
}
// The review only keeps references. No photos or existing drafts change before confirmation.
function bindBest(){
 const dialog=$('bestDialog'),grid=$('bestGrid'),body=dialog.querySelector('.bestBody');
 let pool=[],picks=[],reserve=[],cover,stats,alternatives,more=false,page=0,swap=null,dirty=false;
 const pageSize=12;
 let batch=null,skips=0;
 const batchButton=$('bestFilesButton');
 batchButton.hidden=demoMode;
 batchButton.onclick=()=>{if(!busy&&!switchingBook&&!demoMode)$('bestFiles').click();};
 $('bestFiles').onchange=async e=>{
  const files=Array.from(e.target.files);e.target.value='';
  if(demoMode||busy||switchingBook||!files.length)return;
  if(files.length>2000){say('Wähle bis zu 2.000 Fotos pro Durchgang oder verbinde einen Ordner.');return;}
  if(!db){say('Lokaler Speicher ist nicht verfügbar. Verwende den normalen Import für diese Sitzung.');return;}
  const incoming=[],seen=new Set(),recent=new Map();
  let done=0;skips=0;scanStop=false;scanControls(true);
  const job=beginWork('Bilder für dein Buch prüfen','Auf diesem Gerät',0,files.length);
  try{
   for(const file of files){
    if(scanStop)break;
    try{
     if(!imageFormat.test(file.name)){skips++;continue;}
     const p=await makePhoto(file);
     if(seen.has(p.digest)){skips++;continue;}
     seen.add(p.digest);
     const existing=[...(dupIndex.get(p.digest)||[])].map(id=>photos.get(id));
     if(existing.length){
      const available=existing.find(q=>allActive(q)&&q.file&&photoOnly(q));
      if(available)incoming.push(available);
      else if(existing.some(q=>q.visibility==='hidden'||q.visibility==='trash')||photos.has(p.id))skips++;
      else incoming.push(p);
      continue;
     }
     // Only compare close timestamps. Never infer a burst from a common import date.
     if(p.dateSource==='Aufnahmedatum'||p.timedName){
      const slot=Math.floor(p.date/45000);
      for(const key of [slot,slot-1,slot+1]){
       const match=recent.get(key)?.find(q=>Math.abs(p.date-q.date)<=45000&&S.nearby(q,p));
       if(match){p.series=match.series||match.id;match.series=p.series;p.similar=match.similar=true;break;}
      }
      if(!recent.has(slot))recent.set(slot,[]);
      recent.get(slot).push(p);
     }
     incoming.push(p);
    }catch{skips++;}
    finally{
     done++;
     stepWork(job,done+' von '+files.length+' geprüft',done,files.length);
     if(done%8===0)await word();
    }
   }
  }finally{
   scanControls(false);folderUI();render();
   endWork(job,scanStop?'Auswahl abgebrochen':'Fotoauswahl geprüft',done+' geprüft · '+skips+' doppelt, geschützt oder nicht lesbar',done,files.length,scanStop?'paused':'done');
  }
  if(scanStop)return;
  if(!incoming.length){say('Keine lesbaren Fotos. Versuche es mit JPEG oder PNG.');return;}
  batch=incoming;
  $('bestSource').parentElement.hidden=true;
  $('bestLimit').dataset.last=$('bestLimit').value;
  propose();dialog.showModal();
 };
 const urls=[];
 function release(){for(const url of urls)URL.revokeObjectURL(url);urls.length=0;}
 function preview(p){
  if(p.demo)return window.DEMO_IMAGES[p.demo];
  const url=URL.createObjectURL(p.enhancedThumb||p.thumb);urls.push(url);return url;
 }
 let analyzing=false,stopAnalysis=false;
 dialog.addEventListener('cancel',e=>{if(analyzing){e.preventDefault();stopAnalysis=true;}});
 $('bestAnalyze').hidden=true;
 function propose(){
  pool=batch||($('bestSource').value==='all'?[...photos.values()]:resultPhotos()).filter(p=>photoOnly(p)&&allActive(p));
  const pending=pool.filter(p=>!p.motif).length;
  $('bestAnalyze').hidden=true;
  $('bestAnalysis').textContent='Webdemo ohne automatische Motiverkennung.';
  const result=A.shortlist(pool,{limit:$('bestLimit').value});
  picks=result.chosen;reserve=result.reserve;stats=result.stats;alternatives=result.alternatives;
  cover=picks.length?A.plan(picks,{reviewed:true,stats,fmt:state.format}).cover:null;
  dirty=false;swap=null;display(false);
 }
 function display(next){
  more=next;page=0;body.scrollTop=0;draw();
 }
 function remove(p){
  reserve.unshift(p);picks=picks.filter(q=>q!==p);
  if(p.id===cover)cover=picks[0]?.id;
  dirty=true;draw();
 }
 function add(p){
  if(!swap&&picks.length>=Number($('bestLimit').value))return;
  reserve=reserve.filter(q=>q!==p);
  if(swap){
   picks=picks.filter(q=>q!==swap);reserve.unshift(swap);
   if(cover===swap.id)cover=p.id;
  }
  picks.push(p);picks.sort(A.dateCompare);
  cover=cover||p.id;dirty=true;swap=null;draw();
  if(!reserve.length)display(false);
 }
 function draw(){
  release();grid.replaceChildren();
  const notes=[stats.source+' Fotos geprüft'];
  const analyzed=picks.filter(p=>p.motif).length;
  if(analyzed)notes.push(analyzed+' mit Motivanalyse');
  if(batch)notes.push('Nur die Buchauswahl wird lokal gespeichert',...(skips?[skips+' Dateien übersprungen']:[]));
  const warnings=picks.filter(p=>p.quality?.reason||p.quality?.clipped>.9).length;
  if(warnings)notes.push(warnings+' mit Qualitätshinweis');
  if(stats.documents)notes.push(stats.documents+' Screenshots oder Dokumente übersprungen');
  if(stats.dupes)notes.push(stats.dupes+' Kopien übersprungen');
  if(stats.series)notes.push(stats.series+' ähnliche Aufnahmen erkannt');
  $('bestSummary').textContent=notes.join(' · ');
  $('bestCount').textContent=picks.length+' Fotos';
  $('bestPicks').textContent='Auswahl ('+picks.length+')';
  $('bestMore').textContent='Alternativen ('+reserve.length+')';
  $('bestPicks').setAttribute('aria-pressed',String(!more));
  $('bestMore').setAttribute('aria-pressed',String(more));
  $('bestMore').disabled=!reserve.length;
  $('bestCreate').disabled=!picks.length||!!swap;
  const full=picks.length>=Number($('bestLimit').value);
  $('bestHint').textContent=swap?'Ersatz für „'+swap.name+'“ wählen. Zurück mit „Auswahl“.':
   !picks.length&&!reserve.length?'Keine passenden Fotos. Prüfe deine Filter oder wähle Bilder manuell in der Galerie.':
   more&&full?'Umfang erreicht. Wähle in der Auswahl ein Foto zum Tauschen.':
   more?'Tippe auf ein Foto, um es hinzuzufügen.':'Tippe auf dein Lieblingsbild für den Umschlag. Der bisherige Entwurf bleibt erhalten.';
  if(swap){
   const ref=el('img',{src:preview(swap),alt:swap.name});
   applyQuick(ref,swap);
   $('bestHint').prepend(ref);
  }
  const list=more?reserve:picks;
  const pages=Math.max(1,Math.ceil(list.length/pageSize));page=Math.min(page,pages-1);
  $('bestPaging').hidden=pages===1;$('bestPrev').disabled=!page;$('bestNext').disabled=page===pages-1;
  $('bestPage').textContent=(page+1)+' / '+pages;
  for(const p of list.slice(page*pageSize,(page+1)*pageSize)){
   const current=!more&&cover===p.id;
   const action=more?(swap?'Einsetzen':'Hinzufügen'):current?'Titelbild':'Als Titelbild';
   const image=el('img',{src:preview(p),alt:p.name});
   applyQuick(image,p);
   const shot=el('button',{class:'bestPhoto','aria-label':action+' · '+p.name,onclick:()=>{
    if(more){const replacing=!!swap;add(p);if(replacing)display(false);}
    else{cover=p.id;dirty=true;draw();grid.querySelector('.isCover')?.focus({preventScroll:true});}
   }},image,el('span',{},action));
   if(current)shot.classList.add('isCover');
   shot.disabled=more&&full&&!swap;
   const info=[A.known(p)?shortDate.format(p.date):'Datum unklar',p.place,Motifs.caption(p),p.quality?.clipped>.9?'Sehr hell':p.quality?.reason,more&&alternatives.get(p.id)].filter(Boolean);
   const card=el('article',{},shot,el('small',{},info.join(' · ')));
   if(!more){
    const tools=el('div',{class:'bestActions'});
    if(reserve.length)tools.append(el('button',{onclick:()=>{
     swap=p;
     if(p.series)reserve.sort((a,b)=>Number(b.series===p.series)-Number(a.series===p.series));
     display(true);
    }},'Tauschen'));
    tools.append(el('button',{'aria-label':'Entfernen · '+p.name,onclick:()=>remove(p)},'Entfernen'));
    card.append(tools);
   }
   grid.append(card);
  }
 }
 for(const id of ['bestSource','bestLimit']){
  const field=$(id);
  field.onchange=()=>{
   if(dirty&&!confirm('Mit dieser Einstellung die Auswahl neu berechnen? Deine Änderungen in der Vorschau gehen verloren.')){field.value=field.dataset.last;return;}
   field.dataset.last=field.value;propose();
  };
 }
 $('bestOpen').onclick=()=>{
  if(busy||switchingBook)return;
  $('bestSource').parentElement.hidden=false;
  $('bestSource').value='results';
  for(const id of ['bestSource','bestLimit'])$(id).dataset.last=$(id).value;
  propose();dialog.showModal();
 };
 $('bestClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{batch=null;release();grid.replaceChildren();pool=[];reserve=[];picks=[];swap=null;alternatives=null;};
 $('bestPrev').onclick=()=>{page--;draw();grid.scrollIntoView({block:'start'});};
 $('bestNext').onclick=()=>{page++;draw();grid.scrollIntoView({block:'start'});};
 $('bestPicks').onclick=()=>{swap=null;display(false);};
 $('bestMore').onclick=()=>display(true);
 $('bestCreate').onclick=async()=>{
  if(switchingBook||busy||!picks.length||swap)return;
  const proposal=A.plan(picks,{reviewed:true,stats,coverId:cover,fmt:state.format,style:$('bestStyle').value});
  const additions=batch?picks.filter(p=>!photos.has(p.id)):[];
  if(additions.length){
   const room=Math.min(folderLimit-photos.size,copyLimit-[...photos.values()].filter(p=>p.file&&!p.backupCopy).length);
   if(room<additions.length){
    $('bestHint').textContent='Noch Platz für '+Math.max(room,0)+' neue Fotos. Verkleinere die Auswahl oder verbinde den Ordner.';
    $('bestHint').scrollIntoView();return;
   }
  }
  dialog.inert=true;
  try{
   if(await saveProposal(proposal,additions)){
    dialog.close();setView('book');goBookStep(2);
    $('book').scrollIntoView({block:'start'});
   }else{
    $('bestHint').textContent='Speichern fehlgeschlagen. Dein bisheriger Entwurf bleibt erhalten. Prüfe den freien Speicherplatz.';
    $('bestHint').scrollIntoView();
   }
  }finally{dialog.inert=false;}
 };
}
bindBest();
async function autoDraft(){
 if(busy||switchingBook)return;
 const status=$('autoStatus'),source=$('autoSource').value,own=selected().map(id=>photos.get(id)).filter(allActive);
 const usePicked=source==='auto'&&own.length>0;
 const pool=usePicked?own:source==='archive'?[...photos.values()].filter(p=>photoOnly(p)&&allActive(p)):resultPhotos().filter(p=>photoOnly(p)&&allActive(p));
 if(!pool.length){status.textContent='Keine sichtbaren Fotos für diese Auswahl. Füge Fotos hinzu oder ändere die Fotoquelle.';return;}
 const proposal=A.plan(pool,{limit:$('autoLimit').value,fmt:state.format,style:$('autoStyle').value,explicit:usePicked});
 if(!proposal){status.textContent='Aus dieser Auswahl bleiben keine geeigneten Fotos übrig. Wähle die gewünschten Bilder mit „Ins Buch“ aus, wenn du auch Screenshots oder Belege verwenden möchtest.';return;}
 await saveProposal(proposal);
}
async function saveProposal(proposal,additions=[]){
 const status=$('autoStatus');
 const nextId=1+Math.max(0,...Object.keys(state.bookVariants).concat(state.bookVariant).filter(k=>k.startsWith('auto-')).map(k=>Number(k.slice(5))||0));
 const name='auto-'+nextId,{looks,title,order,...assistPlan}=proposal;
 const ok=await changeVariant(name,{title,order,format:state.format,layout:'mix',pageLooks:looks,assistPlan},additions);
 if(ok){status.textContent='Auto-Entwurf '+nextId+' erstellt. Dein bisheriges Buch findest du unter „Geöffneter Entwurf“.';}
 else status.textContent='Der neue Entwurf konnte nicht gespeichert werden.';
 return ok;
}
async function renderBook(){
 const tick=++renderVersion,ids=selected(),pages=bookPagesNow(ids),host=$('pages'),order=$('order');host.replaceChildren();order.replaceChildren();renderBookAssistant(pages);renderBookFlow(!!ids.length);$('book').dataset.hasDraft=String(!!ids.length);$('bookSettings').hidden=!ids.length;$('openPrint').hidden=!ids.length;$('bookEyebrow').textContent='DEIN FOTOBUCH';$('bookCount').textContent=ids.length?B.dimensions(state.format)+' · '+ids.length+' Bilder · '+pages.length+' Seiten inkl. Cover':'Noch kein Entwurf';$('export').disabled=!ids.length||busy;$('openPrint').disabled=!ids.length||busy;$('generate').disabled=!ids.length||busy;
 if(!ids.length){closePageEditor();host.append(el('p',{class:'empty'},'Wähle Fotos für dein Buch oder lass den Assistenten einen Entwurf erstellen.'));return;}
 if(!state.assistPlan)ids.forEach((id,i)=>{const p=photos.get(id);const flip=(d)=>async()=>{if(busy)return;closePageEditor();state.order=S.switchOrder(ids,i,d);await save();renderBook();};const left=el('button',{'aria-label':'Nach vorne: '+p.name,onclick:flip(-1)},'←'),right=el('button',{'aria-label':'Nach hinten: '+p.name,onclick:flip(1)},'→');left.disabled=i===0||busy;right.disabled=i===ids.length-1||busy;order.append(el('div',{class:'chip'},String(i+1)+' · '+p.name,left,right));});
 const thumbnails=pages.map((page,i)=>{
  const c=pageCanvas(440);c.id='bookthumb-'+i;
  const name=i?'Seite '+i:'Cover',caption=el('figcaption',{},name);
  const button=el('button',{type:'button',class:'thumbBtn','aria-label':name+' bearbeiten',onclick:()=>{if(!busy)editPage(page,i,pages.length);}},c);
  return {c,caption,figure:el('figure',{},button,caption)};
 });
 host.append(...thumbnails.map(t=>t.figure));
 for(const [i,page] of pages.entries()){
  if(tick!==renderVersion||active!=='book')break;
  const {c,caption}=thumbnails[i];
  try{const warn=await paint(c,page,state.title,i,pages.length,true);if(warn)caption.append(' · ',el('span',{class:'warn'},'Auflösung prüfen'));}catch{caption.append(' · Bildfehler');}
 }
}
async function exportBook(){
 const ids=selected();if(busy||!ids.length)return;busy=true;closePageEditor();
 for(const id of ['export','generate','title','layout','format'])$(id).disabled=true;
 const fmt=state.format,dim=B.format(fmt),pages=bookPagesNow(ids),title=state.title;
 try{const images=[];for(const [i,page] of pages.entries()){say('PDF wird erstellt: '+(i+1)+' / '+pages.length);const c=pageCanvas(Math.round(Math.max(...dim)*240/25.4),fmt);await paint(c,page,title,i,pages.length,false,fmt);const b=await jpeg(c,.92);images.push({width:c.width,height:c.height,bytes:new Uint8Array(await b.arrayBuffer())});c.width=c.height=1;}
 const pdf=S.encodePDF(images,...dim);const url=URL.createObjectURL(pdf);const link=el('a',{href:url,download:'Miro-Fotobuch-Vorschau-'+fmt+'.pdf'});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);say('Vorschau-PDF erstellt: '+pages.length+' Seiten, '+B.dimensions(fmt)+'.');
 }catch(e){say('PDF nicht erstellt. '+(e.message||'Prüfe die Bilder.'));}
 finally{busy=false;for(const id of ['export','generate','title','layout','format'])$(id).disabled=false;if(active==='book')renderBook();}
}
function mapElement(tag){return document.createElementNS('http://www.w3.org/2000/svg',tag);}
function renderMap(list){
 const host=$('mapBody'),pool=$('mapScope').value==='picked'?selected().map(id=>photos.get(id)):list;
 host.replaceChildren();const mapped=pool.filter(P.coords),points=mapped.slice(0,500);
 if(mapped.length>points.length)host.append(el('p',{class:'help'},'Die Karte zeigt 500 von '+mapped.length+' Orten. Grenze die Auswahl mit Filtern ein.'));if(!points.length){host.append(el('p',{class:'empty'},'Für diese Auswahl gibt es keine GPS-Daten. Teste die Karte mit den Beispielfotos.'));return;}
 const b=P.extent(points.map(P.coords),$('mapZoom').value==='world'),svg=mapElement('svg');svg.setAttribute('viewBox','0 0 1000 500');svg.setAttribute('aria-hidden','true');
 const sketch=mapElement('path');sketch.setAttribute('fill','#cbd7b8');sketch.setAttribute('stroke','#8ba08b');sketch.setAttribute('stroke-width','1.1');sketch.setAttribute('fill-rule','evenodd');
 let outline='';for(const polygon of window.LAND||[]){for(const ring of polygon){if(!ring.some(([lon,lat])=>lon>=b[0]-35&&lon<=b[2]+35&&lat>=b[1]-35&&lat<=b[3]+35)&&ring.length<250)continue;for(let i=0;i<ring.length;i++){const [x,y]=P.project(...ring[i],b);outline+=(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);}outline+='Z';}}
 sketch.setAttribute('d',outline);svg.append(sketch);
 const box=el('div',{class:'mapCanvas'},svg),places=el('div',{class:'mapItems'}),marks=new Map();
 points.forEach((photo,i)=>{const [lat,lon]=P.coords(photo),[x,y]=P.project(lon,lat,b),name=photo.demo?P.demoMeta[photo.demo].where:photo.place||lat.toFixed(4)+', '+lon.toFixed(4);
 const note=photo.demo?'Beispielort: '+name:'GPS: '+name;
 if(x>=0&&x<=1000&&y>=0&&y<=500){const key=Math.round(x/25)+':'+Math.round(y/25);if(!marks.has(key))marks.set(key,[]);marks.get(key).push({photo,i,name,x,y});}
 places.append(el('button',{class:'quiet',title:note,onclick:()=>edit(photo.id)},String(i+1)+' · '+photo.name+' · '+name));});
 for(const cluster of marks.values()){
 const z=cluster[0],x=Math.min(98,Math.max(2,z.x/10)),y=Math.min(96,Math.max(4,z.y/5));
 const pin=el('button',{style:'left:'+x+'%;top:'+y+'%','aria-label':cluster.length===1?'Foto am Standort öffnen: '+z.photo.name:cluster.length+' Fotos an diesem Standort anzeigen',onclick:()=>{if(cluster.length===1)edit(z.photo.id);else{places.children[z.i]?.focus();}}},cluster.length===1?String(z.i+1):'+'+cluster.length);box.append(pin);}
 host.append(el('p',{class:'help'},points.length+' von '+pool.length+' angezeigten Fotos mit Standort. Demo-Orte sind Beispiele. Koordinaten bleiben im Browser.'),box,places,el('p',{class:'help'},'Kartengrundlage: Natural Earth'));
}
function memoryItems(){
 const scope=$('memoryScope').value,pool=scope==='picked'?selected().map(id=>photos.get(id)):scope==='temporary'?temporaryFilm.map(id=>photos.get(id)).filter(p=>p&&allActive(p)):resultPhotos().filter(allActive);
 const sorted=scope==='results'?[...C.story(pool.filter(photoOnly)),...pool.filter(V.isVideo)]:[...pool];sorted.sort((a,b)=>a.date-b.date);
 if(sorted.length<=6)return sorted;
 const chosen=Array.from({length:6},(_,i)=>sorted[Math.round(i*(sorted.length-1)/5)]);
 const firstVideo=sorted.find(V.isVideo);
 if(firstVideo&&!chosen.some(V.isVideo)){chosen[3]=firstVideo;chosen.sort((a,b)=>a.date-b.date);}
 return chosen;
}
function renderMemory(){
 const p=memoryItems(),term=$('query').value.trim(),scope=$('memoryScope').value,picked=scope==='picked';
 $('memoryCount').textContent=!V.movieOK(p)?'Wähle mindestens zwei Fotos oder ein Video.':mediaLabel(p)+' aus '+(scope==='temporary'?'deiner Auswahl':picked?'der Buchauswahl':term?'der Suche „'+term+'“':'den aktuellen Filtern');
 $('clipHelp').hidden=!p.some(V.isVideo);
 $('memoryShots').replaceChildren(...p.map(v=>{
  const im=el('img',{src:gallerySrc(v),alt:v.name,title:v.name});applyQuick(im,v);
  if(!V.isVideo(v))return im;
  const cut=V.segment(v.duration,v.clipStart);
  return el('div',{class:'memoryItem'},el('button',{type:'button','aria-label':'Clip bearbeiten: '+v.name,onclick:()=>viewVideo(v)},im),el('span',{},'Clip · '+V.durationText(cut.start)+'–'+V.durationText(cut.start+cut.length)));
 }));
 $('memoryCreate').disabled=!V.movieOK(p)||movieBusy;
}
async function createMemory(){
 if(movieBusy)return;const items=memoryItems();if(!V.movieOK(items))return;movieBusy=true;renderMemory();const host=$('memoryPlayer'),status=el('p',{role:'status',class:'help'},'Film wird vorbereitet …');host.replaceChildren(status);if(movieURL)URL.revokeObjectURL(movieURL);
 const opened=[];
 try{
 const term=$('query').value.trim(),title=$('memoryName').value.trim()||term||'Unsere Erinnerungen',choice=$('memoryMood').value,kind=choice==='auto'?P.mood(term||title+' '+items.map(p=>p.name+' '+p.tags).join(' ')):choice;
 if(typeof MediaRecorder==='undefined')throw Error('Kein Videoexport in diesem Browser. Bitte Chrome oder Edge ausprobieren.');
 const pending=await Promise.allSettled(items.map(async p=>{
  if(!V.isVideo(p))return {im:await loadImage(src(p,true)),edit:p.edit};
  const media=await V.open(await originalFile(p),{start:p.clipStart});opened.push(media);
  return {video:media.video,...V.segment(media.video.duration,p.clipStart)};
 }));
 const failed=pending.find(v=>v.status==='rejected');if(failed)throw failed.reason;
 const movie=await P.clip(pending.map(x=>x.value),title,kind,S.draw,(seconds,max)=>{status.textContent='Film wird erstellt: '+seconds+' / '+max+' Sekunden. Tab bitte offen lassen.';},$('aspect').value);
 movieURL=URL.createObjectURL(movie);const file='Miro-Erinnerungsfilm.'+(movie.type.includes('mp4')?'mp4':'webm');
 host.replaceChildren(el('video',{src:movieURL,controls:'',playsinline:'','aria-label':'Dein Erinnerungsfilm'}),el('a',{href:movieURL,download:file,class:'saveMovie'},'Film herunterladen'));
 }catch(e){status.textContent=e.message||'Film konnte nicht erstellt werden.';}
 finally{opened.forEach(o=>o.close());movieBusy=false;if(active==='memory')renderMemory();}
}
async function prepareStory(){
 if(busy)return;
 let choices=C.story(resultPhotos().filter(p=>photoOnly(p)&&allActive(p)));if(!choices.length)return;
 if(choices.length>24)choices=Array.from({length:24},(_,i)=>choices[Math.round(i*(choices.length-1)/23)]);
 if(selected().length&&!confirm('Den gemeinsamen Entwurf mit '+choices.length+' Bildern aus den Treffern vorbereiten? Die Buchauswahl wird ersetzt. Über „Vorige Auswahl wiederherstellen“ kannst du zurück.'))return;
 const prev=[...state.order],scope=$('memoryScope').value;
 state.order=choices.map(p=>p.id);state.memoryScope=$('memoryScope').value='picked';
 if(db&&!await save()){state.order=prev;state.memoryScope=$('memoryScope').value=scope;return;}
 storyUndo={prev,scope};$('storyUndo').hidden=false;render();say(choices.length+' Fotos für Buch und Film ausgewählt. Öffne oben „Fotobuch“ oder „Erinnerungsfilm“.');
}
async function undoStory(){
 if(!storyUndo||busy)return;
 const snapshot=storyUndo,before=state.order,oldScope=state.memoryScope;state.order=snapshot.prev;state.memoryScope=snapshot.scope;
 if(db&&!await save()){state.order=before;state.memoryScope=oldScope;return;}
 $('memoryScope').value=snapshot.scope;storyUndo=null;$('storyUndo').hidden=true;render();say('Vorige Buchauswahl wiederhergestellt.');
}
async function photoCopy(p){
 const im=await original(p),g=S.geometry(im.naturalWidth,im.naturalHeight,p.edit),c=document.createElement('canvas'),s=Math.min(1,2400/Math.max(g.w,g.h));
 c.width=Math.max(1,Math.round(g.w*s));c.height=Math.max(1,Math.round(g.h*s));
 const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);S.draw(ctx,im,0,0,c.width,c.height,p.edit);
 const blob=await jpeg(c,.92);c.width=c.height=1;return blob;
}
async function openShare(){
 const items=[...shareSet].map(id=>photos.get(id)).filter(p=>p&&photoOnly(p)&&allActive(p));
 if(!items.length)return;
 const dialog=$('shareDialog'),idx=++shareVersion;
 sharePack=[];$('shareFiles').disabled=true;$('shareDownload').disabled=true;$('shareThemes').disabled=true;
 $('shareFiles').hidden=typeof navigator.share!=='function'||typeof navigator.canShare!=='function';
 $('shareExplain').textContent=items.length+' ausgewählte Fotos. Es werden neue JPEG-Kopien ohne ursprüngliche EXIF-Daten und GPS erstellt (max. 2.400 px lange Seite). Nichts wird automatisch hochgeladen oder verschickt.';
 $('shareList').replaceChildren(...items.map(p=>el('li',{},p.name)));
 const status=$('shareStatus');status.textContent='Kopien werden vorbereitet …';dialog.showModal();
 try{
  const files=[];for(const [i,p] of items.entries()){if(idx!==shareVersion)return;const name='Miro-Foto-'+String(i+1).padStart(2,'0')+'.jpg';files.push({name,blob:await photoCopy(p),theme:themes(p)[0]||'Sonstige'});}
  if(idx!==shareVersion||!dialog.open)return;sharePack=files;
  $('shareFiles').disabled=!navigator.canShare?.({files:files.map(x=>new File([x.blob],x.name,{type:'image/jpeg'}))});$('shareDownload').disabled=false;$('shareThemes').disabled=false;
  status.textContent='Bereit. Du entscheidest, wohin die Kopien gehen.';
 }catch(e){if(idx===shareVersion)status.textContent='Keine Kopien freigegeben. '+(e.message||'Mindestens ein Original ist nicht erreichbar.');}
}
async function distribute(){
 if(!sharePack.length)return;
 const files=sharePack.map(x=>new File([x.blob],x.name,{type:'image/jpeg'}));
 try{await navigator.share({files,title:'Miro'});$('shareStatus').textContent='Kopien an die gewählte App übergeben.';}
 catch(e){if(e.name!=='AbortError')$('shareStatus').textContent='Direktes Teilen nicht möglich. Lade die Kopien herunter.';}
}
async function downloadShare(group){
 if(!sharePack.length)return;
 const fileSet=[...sharePack];const status=$('shareStatus');status.textContent='Download wird vorbereitet …';
 try{if(!group&&fileSet.length===1)download(fileSet[0].blob,fileSet[0].name);else{
 const data=await C.zip(fileSet.map(x=>[(group?x.theme+'/':'')+x.name,x.blob]));
 download(data,group?'Miro-Themen.zip':'Miro-Fotos.zip');
 }status.textContent='Download bereit. Die Originale wurden nicht geändert.';}
 catch{status.textContent='Download konnte nicht erstellt werden.';}
}
let printWork=null,printRevision=0,printRunning=false,printURLs=[];
const printRatio=(dim,canvas)=>[canvas.width/dim[0],canvas.height/dim[1]];
const scaled=([x,y,w,h],[sx,sy])=>[x*sx,y*sy,w*sx,h*sy];
function printInputs(){return [...document.querySelectorAll('input[name=printProduct]')];}
function clearPrintLinks(){for(const url of printURLs)URL.revokeObjectURL(url);printURLs=[];$('printFiles').replaceChildren();}
function printPaper(ctx,box,design,image){
 const [x,y,w,h]=box;ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();D.background(ctx,w,h,design,image);ctx.restore();
}
function printGuide(ctx,rect,style){
 ctx.save();ctx.lineWidth=1.5;ctx.strokeStyle=style;ctx.setLineDash([6,4]);ctx.strokeRect(...rect);ctx.restore();
}
async function printPaint(canvas,job,which,spread,preview){
 const {plan,fmt,title,looks}=job,s=which==='cover'?plan.cover.size:plan.inside.size;
 const cap=preview?1000:null;canvas.width=cap?Math.round(cap*s[0]/Math.max(...s)):Print.px(s[0]);canvas.height=cap?Math.round(cap*s[1]/Math.max(...s)):Print.px(s[1]);
 const ctx=canvas.getContext('2d',{alpha:false}),f=printRatio(s,canvas),full=[0,0,canvas.width,canvas.height];
 ctx.fillStyle='#fff';ctx.fillRect(...full);
 const draw=async(page,back,art,index)=>{
  if(!page)return;
  const look=looks.get(B.pageKey(page)),imgs=[];
  for(const id of look.ids){const p=photos.get(id);if(!p)throw Error('Mindestens ein Originalfoto fehlt.');imgs.push(preview?await loadImage(src(p,true)):await original(p));}
  const fit=Print.fit(B.format(fmt),art);printPaper(ctx,scaled(back,f),look.design,imgs[0]);
  paintLoaded(canvas,page,title,index,plan.total+1,look,imgs,[fit[2],fit[3]],scaled(fit,f));
 };
 if(which==='cover'){
  const c=plan.cover,[mmw,mmh]=c.size,front=(mmw+c.spine)/2;
  const look=looks.get(B.pageKey(c.page));ctx.fillStyle=look.design.base||D.palettes[look.design.palette][1];ctx.fillRect(...full);
  await draw(c.page,[front,0,mmw-front,mmh],c.art,0);
  if(preview){
   printGuide(ctx,scaled(c.trim,f),'#285f4b');
   printGuide(ctx,scaled([(mmw-c.spine)/2,0,c.spine,mmh],f),'#944d28');
  }
 }else{
  const {boxes,trim}=plan.inside;
  for(let i=0;i<2;i++){const n=2*spread+i;await draw(plan.content[n],boxes[i].background,boxes[i].art,n+1);}
  if(preview){
   printGuide(ctx,scaled(trim,f),'#285f4b');
   printGuide(ctx,scaled([s[0]/2-.12,0,.24,s[1]],f),'#944d28');
  }
 }
}
function printWarnings(job){
 const {plan,fmt,looks}=job,issues=[];let n300=0,n180=0;
 const nodes=[{p:plan.cover.page,art:plan.cover.art},...plan.content.map((p,i)=>({p,art:plan.inside.boxes[i%2].art})).filter(x=>x.p)];
 for(const {p,art} of nodes){const look=looks.get(B.pageKey(p)),area=Print.fit(B.format(fmt),art),isCover=look.fit?look.fit==='cover':p.kind==='cover'||look.style==='full';
  look.ids.forEach((id,i)=>{const a=photos.get(id);if(!a)return;const q=Print.effective(a,look.frames[i],area,isCover?'cover':'contain',b=>S.geometry(b.width,b.height,{...S.defaults,...b.edit}));if(q<300)n300++;if(q<180){n180++;if(issues.length<3)issues.push(a.name);}});
 }
 return [n300?n300+' Bildplatzierungen liegen unter 300 ppi.':'Alle platzierten Fotos erreichen rechnerisch mindestens 300 ppi.',n180?n180+' davon unter 180 ppi. Bitte besonders prüfen: '+issues.join(', ')+'.':''].filter(Boolean).join(' ');
}
function updatePrintButton(){$('printBuild').disabled=!printWork||printRunning||!$('printPad').checked;}
async function redrawPrint(cover=true){
 const job=printWork;if(!job)return;const rev=++printRevision,j=Number($('printSpread').value)||0;
 try{
  const tasks=[['inside','printInsideCanvas'],...(cover?[['cover','printCoverCanvas']]:[])];
  await Promise.all(tasks.map(async([key,id])=>{
   const scratch=document.createElement('canvas');await printPaint(scratch,job,key,j,true);
   if(rev!==printRevision||!$('printDialog').open)return;
   const dest=$(id);dest.width=scratch.width;dest.height=scratch.height;dest.getContext('2d').drawImage(scratch,0,0);
  }));
 }catch(e){if(rev===printRevision)$('printStatus').textContent='Vorschau nicht verfügbar: '+e.message;}
}
function setupPrint(){
 printRevision++;clearPrintLinks();$('printPad').checked=false;$('printStatus').textContent='';$('printWarn').textContent='';$('printReview').hidden=true;$('printPadding').hidden=true;printWork=null;
 const key=printInputs().find(x=>x.checked).value,product=Print.products[key];$('printShop').href=product.shop;
 try{
  if(state.order.some(id=>!photos.get(id)||photos.get(id).missing))throw Error('Mindestens ein Original fehlt. Verbinde den Fotoordner erneut oder entferne das fehlende Foto aus deinem Entwurf.');
  const pages=bookPagesNow(selected()),fmt=state.format,plan=Print.make(key,pages),looks=new Map(pages.map(p=>[B.pageKey(p),structuredClone(getLook(p,fmt))]));
  printWork={plan,fmt,title:state.title,looks};
  const dims=a=>a.map(x=>String(x).replace('.',',')).join(' × ')+' mm';
  $('printSummary').textContent=plan.total+' Innenseiten auf '+(plan.total/2)+' Doppelseiten · Druck-PDF: '+dims(plan.inside.size)+' je Doppelseite, '+dims(plan.cover.size)+' für den Umschlag · Ausgabe in 300 ppi.';
  $('printPaddingText').textContent=plan.padded+' Leerseiten akzeptieren (innen am Anfang und Ende; bei kurzen Büchern zusätzlich am Schluss).';
  $('printPadding').hidden=false;$('printReview').hidden=false;
  $('printSpread').replaceChildren(...Array.from({length:plan.total/2},(_,i)=>el('option',{value:i},'Seite '+(2*i+1)+'–'+(2*i+2)+(plan.content[2*i]||plan.content[2*i+1]?'':' · leer'))));
  $('printWarn').textContent=printWarnings(printWork);
  redrawPrint();
 }catch(e){$('printSummary').textContent=e.message;}
 updatePrintButton();
}
function openPrint(){
 if(busy||!selected().length)return;
 const preferred=state.format==='28x28'||state.format==='21x21'||state.format==='19x19'?'28x28':'21x28';
 for(const item of printInputs())item.checked=item.value===preferred;
 $('printDialog').showModal();setupPrint();
}
async function createPrint(){
 const job=printWork,status=$('printStatus');if(!job||printRunning||!$('printPad').checked)return;
 clearPrintLinks();printRunning=true;busy=true;updatePrintButton();
 $('printClose').disabled=true;$('printChoices').disabled=true;$('printPad').disabled=true;$('printSpread').disabled=true;
 const {plan}=job,icc=Uint8Array.from(atob(Print.srgb),ch=>ch.charCodeAt(0)),canvas=document.createElement('canvas');
 const shot=async()=>({width:canvas.width,height:canvas.height,bytes:new Uint8Array(await (await jpeg(canvas,.95)).arrayBuffer())});
 try{
  status.textContent='Umschlag wird erstellt …';await word();await printPaint(canvas,job,'cover',0,false);
  const cover=S.encodePDF([await shot()],...plan.cover.size,{icc});
  const images=[];
  for(let j=0;j<plan.total/2;j++){
   status.textContent='Doppelseite '+(j+1)+' von '+plan.total/2+' wird erstellt …';await word();await printPaint(canvas,job,'inside',j,false);images.push(await shot());
  }
  const inside=S.encodePDF(images,...plan.inside.size,{icc,trim:plan.inside.trim});
  const stem='Miro_Saal_'+plan.key+'_'+plan.total+'-Seiten',coverFile=stem+'_Umschlag.pdf',insideFile=stem+'_Innenseiten.pdf';
  const info='Saal Digital · '+plan.prod.label+'\nHardcover glänzend, unwattiert, Fotopapier matt, Standard-Barcode, keine Veredelung, ohne Logo.\n'+plan.total+' Innenseiten ('+plan.total/2+' Doppelseiten), davon '+plan.padded+' leer.\nBei Saal das passende Produkt und die gleiche Seitenzahl wählen: Gestalten > PDF-Upload. Umschlag und Innenseiten getrennt hochladen. Vorschau vor der Bestellung prüfen.\n'+Print.upload+'\nMaße: '+Print.spec+' (geprüft '+Print.profileDate+').\n'+printWarnings(job)+'\n';
  status.textContent='Druckpaket wird gepackt …';await word();
  const zip=await C.zip([[coverFile,cover],[insideFile,inside],['Druckhinweise.txt',new Blob([info],{type:'text/plain;charset=utf-8'})]]);
  for(const [blob,name,label] of [[zip,stem+'_Druckpaket.zip','Druckpaket (ZIP)'],[cover,coverFile,'Umschlag (PDF)'],[inside,insideFile,'Innenseiten (PDF)']]){
   const u=URL.createObjectURL(blob);printURLs.push(u);$('printFiles').append(el('a',{href:u,download:name},label));
  }
  status.textContent='Druckpaket erstellt. Lade die PDFs herunter und prüfe sie bei Saal in der Bestellvorschau.';
 }catch(e){status.textContent='Druckpaket nicht erstellt: '+(e.message||'Fehler beim Öffnen der Originale.');}
 finally{canvas.width=canvas.height=1;printRunning=false;busy=false;$('printClose').disabled=false;$('printChoices').disabled=false;$('printPad').disabled=false;$('printSpread').disabled=false;updatePrintButton();}
}
function bindPrint(){
 $('openPrint').addEventListener('click',openPrint);
 for(const item of printInputs())item.addEventListener('change',setupPrint);
 $('printPad').addEventListener('change',updatePrintButton);
 $('printSpread').addEventListener('change',()=>redrawPrint(false));
 $('printBuild').addEventListener('click',createPrint);
 $('printDialog').addEventListener('cancel',e=>{if(printRunning)e.preventDefault();});
 $('printDialog').addEventListener('close',()=>{printRevision++;clearPrintLinks();printWork=null;});
}


function goToPage(index){
 if(!Number.isInteger(index))return;
 pageIndex=index;render();
 const target=$('grid').querySelector('.shot,.cover');
 target?.focus({preventScroll:true});$('grid').scrollIntoView({block:'start'});
}
$('previousPhotos').onclick=()=>goToPage(pageIndex-1);
$('morePhotos').onclick=()=>goToPage(pageIndex+1);
$('pageNumber').onkeydown=e=>{if(e.key==='Enter')goToPage(Number(e.target.value)-1);};
$('jumpPage').onclick=()=>goToPage(Number($('pageNumber').value)-1);
$('story').addEventListener('click',prepareStory);$('storyUndo').addEventListener('click',undoStory);
$('shareOpen').addEventListener('click',shareSelection);$('shareFiles').addEventListener('click',distribute);$('shareDownload').addEventListener('click',()=>downloadShare(false));$('shareThemes').addEventListener('click',()=>downloadShare(true));
$('shareClear').addEventListener('click',()=>{shareSet.clear();$('shareDialog').close();render();});$('shareDialog').addEventListener('close',()=>{shareVersion++;sharePack=[];});
bindPrint();bindBookBackup();bindBookFlow();$('autoBook').addEventListener('click',autoDraft);$('bookVersion').addEventListener('change',async e=>{if(await changeVariant(e.target.value))$('autoStatus').textContent='';else e.target.value=state.bookVariant;});
$('nextBookButton').addEventListener('click',()=>{setView('book');$('bookTab').focus();});
$('libraryTab').addEventListener('click',()=>setView('library'));$('bookTab').addEventListener('click',()=>setView('book'));
$('filter').append(el('option',{value:'similar'},'Ähnliche Fotos'));
for(const id of ['filter','orientation','year'])$(id).addEventListener('change',()=>{pageIndex=0;render();});
$('sort').addEventListener('change',async e=>{
 pageIndex=0;
 if(busy){render();return;}
 const label=e.currentTarget.selectedOptions[0]?.textContent||'Neue Reihenfolge';
 const job=beginWork('Galerie wird sortiert',label);
 await word();
 if(photoWork!==job)return;
 render();endWork(job,'Galerie sortiert',label+' · '+$('count').textContent);
});
$('import').addEventListener('click',()=>{if(!busy)$('files').click();});$('files').addEventListener('change',e=>importFiles([...e.target.files]));$('demo').addEventListener('click',startDemo);
$('layout').addEventListener('change',async e=>{closePageEditor();state.layout=e.target.value;await save();renderBook();});
$('title').addEventListener('change',async e=>{closePageEditor();state.title=e.target.value.trim()||'Unsere schönsten Momente';e.target.value=state.title;await save();renderBook();});
$('generate').textContent='Nach Datum ordnen';$('generate').addEventListener('click',async()=>{if(busy)return;closePageEditor();const chosen=new Set(selected()),job=beginWork('Buchfotos werden sortiert','Nach Aufnahmedatum');await word();state.order=sortPhotos('old').filter(p=>chosen.has(p.id)).map(p=>p.id);const stored=await save();renderBook();endWork(job,stored?'Buchfotos sortiert':'Reihenfolge konnte nicht gespeichert werden',chosen.size+' Fotos · nach Datum',null,null,stored?'done':'warning');});
$('format').addEventListener('change',async e=>{closePageEditor();state.format=e.target.value;await save();renderBook();});$('closePage').addEventListener('click',()=>{closePageEditor();$('bookTab').focus({preventScroll:true});});$('export').addEventListener('click',exportBook);$('folder').addEventListener('click',activateFolder);$('startFolder').addEventListener('click',activateFolder);$('rescan').addEventListener('click',updateFolders);$('pauseScan').addEventListener('click',()=>{scanStop=true;$('pauseScan').disabled=true;$('workLive').textContent='Nach der aktuellen Datei wird angehalten.';});
$('workDismiss').addEventListener('click',()=>{$('workMeter').hidden=true;$('workLive').textContent='';});
$('folderFiles').addEventListener('change',e=>importFiles([...e.target.files].filter(f=>!f.name.startsWith('.'))));
$('query').addEventListener('input',()=>{clearTimeout(searchTimer);pageIndex=0;searchTimer=setTimeout(render,90);});
for(const [v,n] of [['gps','Mit Standort'],['duplicates','Exakte Duplikate'],['quality','Alle Qualitätshinweise'],['screenshots','Screenshots (Name oder Ordner)'],['black','Fast schwarze Fotos'],['dark','Sehr dunkle Fotos'],['soft','Möglicherweise unscharf'],['metadata','Metadaten prüfen'],['hidden','Ausgeblendet'],['trash','Miro-Papierkorb'],['missing','Originale nicht gefunden']])$('filter').append(el('option',{value:v},n));
$('mapToggle').addEventListener('click',e=>{const panel=$('mapPanel');panel.hidden=!panel.hidden;e.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));e.currentTarget.textContent=panel.hidden?'Karte anzeigen':'Karte ausblenden';if(!panel.hidden)renderMap(resultPhotos());});
$('filterToggle').addEventListener('click',e=>{const panel=$('filterPanel');panel.hidden=!panel.hidden;e.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));render();});$('clearFilters').addEventListener('click',resetGalleryFilters);$('skipScreens').addEventListener('change',()=>{state.skipScreens=$('skipScreens').checked;if(state.skipScreens&&topic==='Screenshots')topic='';save();pageIndex=0;render();});$('checkArchive').addEventListener('click',checkArchive);
$('selectMode').addEventListener('click',()=>{selectionMode=!selectionMode;if(!selectionMode)galleryChoice.clear();render();});
$('selectionHide').addEventListener('click',hideChoice);$('selectionBook').addEventListener('click',()=>changeChoiceBook(true));$('selectionRemove').addEventListener('click',()=>changeChoiceBook(false));
$('selectionFilm').addEventListener('click',filmFromSelection);$('selectionClear').addEventListener('click',()=>{galleryChoice.clear();render();$('selectMode').focus();});
$('mapScope').addEventListener('change',()=>renderMap(resultPhotos()));$('mapZoom').addEventListener('change',()=>renderMap(resultPhotos()));
$('memoryTab').addEventListener('click',()=>setView('memory'));$('memoryScope').addEventListener('change',()=>{if($('memoryScope').value!=='temporary'){state.memoryScope=$('memoryScope').value;save();}renderMemory();});$('memoryCreate').addEventListener('click',createMemory);
$('editor').addEventListener('close',()=>{current=null;});
$('clipDialog').addEventListener('close',()=>{clipSession++;viewedClip?.close();viewedClip=null;$('clipPreview').replaceChildren();});
Gallery.init();
(async()=>{
 if(window.Family&&!demoMode){render();Family.start();return;}
 let opening=null;const openTimer=setTimeout(()=>{if(!photoWork)opening=beginWork('Fotoarchiv wird geladen','Gespeicherte Fotos und Entwürfe werden geöffnet.');},350);
 for(const id of ['bestFilesButton','import','demo','folder','startFolder'])$(id).disabled=true;try{db=await openDB();const [loaded,saved]=await Promise.all([readCatalog(),read('settings','state')]);loaded.forEach(p=>{
  // Only older examples in the separate demo store lack a favorite field.
  if(demoMode&&p.demo&&p.favorite===undefined){
   p.favorite=['berg','see'].includes(p.demo);
   if(p.dateSource==='Beispiel'&&['see','wald'].includes(p.demo))p.date=new Date('2025-06-11T12:00:00').getTime();
  }
  if(!p.digest&&!p.demo&&p.file&&photoOnly(p))p.digest=p.id;rememberPhoto(p);});if(saved)Object.assign(state,saved);if(!state.bookVariants||typeof state.bookVariants!=='object')state.bookVariants={};for(const item of (await read('settings','roots')||[]))roots.set(item.id,item);}catch{db=null;say('Browserspeicher nicht verfügbar. Änderungen gelten nur für diese Sitzung.');}finally{for(const id of ['bestFilesButton','import','demo','folder','startFolder'])$(id).disabled=false;}
 if(demoMode&&!photos.size)await startDemo();
 folderUI();$('skipScreens').checked=!!state.skipScreens;$('memoryScope').value=state.memoryScope;$('title').value=state.title;$('layout').value=state.layout;$('format').value=state.format;render();
 let changedGPS=false;
 for(const p of photos.values())if(p.file&&photoOnly(p)&&!p.gpsParsed){try{const gps=P.gpsFromExif(await p.file.slice(0,262144).arrayBuffer());if(!photos.has(p.id)||p.gpsParsed)continue;p.gps=gps;p.gpsParsed=true;changedGPS=true;await save(p);}catch{/* no metadata */}}
 clearTimeout(openTimer);warmSearch();if(changedGPS&&active==='library')render();
 if(opening&&photoWork===opening)endWork(opening,db?'Fotoarchiv geladen':'Speicher nicht verfügbar',db?photos.size+' Fotos im Katalog':'Änderungen gelten nur für diese Sitzung.',null,null,db?'done':'warning');
})();
