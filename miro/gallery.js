'use strict';
const Gallery=(()=>{
 const paths={
  heart:'M12 21 3 12C-3 5 7-1 12 6 17-1 27 5 21 12Z',
  line:'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z',
  albums:'M4 8h16v13H4z M6 5h12 M9 2h6',
  left:'M15 5l-7 7 7 7', right:'M9 5l7 7-7 7', play:'M6 3l14 9-14 9z',
  pause:'M7 4v16 M17 4v16',close:'M5 5l14 14M5 19 19 5',
  pen:'M4 16 17 3l4 4L8 20l-5 1z M14 6l4 4',
  book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  sparkle:'M10 3Q10 12 2 12 10 12 10 22 10 12 18 12 10 12 10 3Z M19 2v6 M16 5h6',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M16 16l6 6',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3'
 };
 function icon(type){
  const node=document.createElementNS('http://www.w3.org/2000/svg','svg');
  node.setAttribute('viewBox','0 0 24 24');node.setAttribute('aria-hidden','true');
  node.setAttribute('class','glyph');
  const path=document.createElementNS(node.namespaceURI,'path');
  path.setAttribute('d',paths[type]);node.append(path);return node;
 }
 let tab='line',album='',years=false,reel=0,stories=[],pending=false;
 const period=(p,annual=years)=>periodOf(p,annual);
 function scope(list){
  if(tab==='hearts')return list.filter(p=>p.favorite&&allActive(p));
  return album?list.filter(p=>period(p)===album):list;
 }
 function groups(list,annual){
  const out=new Map();
  for(const p of list){
   const key=period(p,annual);
   if(!out.has(key))out.set(key,[]);
   out.get(key).push(p);
  }
  return out;
 }
 function switchTo(id,key=''){
  tab=id;album=key;pageIndex=0;reel=0;render();
 }
 async function toggle(id){
  const p=photos.get(id);
  if(!p||pending||busy||!allActive(p))return;
  pending=true;
  try{
   const next={...p,favorite:!p.favorite};
   if(db&&!await mutation(ph=>ph.put(next)))return;
   photos.set(id,next);sortCache.clear();render();
   if($('viewer').open)controls();
  }finally{pending=false;}
 }
 function heart(p){
  return el('button',{class:'like','aria-label':'Favorit · '+p.name,'aria-pressed':!!p.favorite,
   onclick:()=>toggle(p.id)},icon('heart'));
 }
 function showStory(step=0){
  if(!stories.length)return;
  reel=(reel+step+stories.length)%stories.length;
  const [key,items]=stories[reel],p=items[0];
  const im=el('img',{src:gallerySrc(p),alt:''});
  applyQuick(im,p);
  $('landscape').replaceChildren(im);
  if(!p.demo&&!p.edit?.auto?.strength){
   // Use a full-size local image only for the current cover.
   originalFile(p).then(file=>{
    if(!im.isConnected)return;
    const url=URL.createObjectURL(file);
    const release=()=>URL.revokeObjectURL(url);
    im.onload=release;
    im.onerror=()=>{release();im.onerror=null;im.src=gallerySrc(p);};
    im.src=url;
   }).catch(()=>{}); // Folder permission expired. Keep the saved preview.
  }
  $('reelTitle').textContent=p.demo==='see'?'Am Bergsee':p.place||key;
  $('reelInfo').textContent=(key!==$('reelTitle').textContent?key+'  ·  ':'')+mediaLabel(items);
  $('dots').replaceChildren(...stories.map((_,i)=>el('i',{class:i===reel?'current':''})));
  document.querySelector('.reelNav').hidden=stories.length<2;
 }
 function paint(list,filters,grid){
  const overview=tab==='albums'&&!album,show=photos.size>0;
  $('period').hidden=!show||tab!=='albums';
  $('backAlbums').hidden=!album;
  $('backAlbums').nextElementSibling.hidden=!!album;
  $('byYear').setAttribute('aria-pressed',years);
  $('byMonth').setAttribute('aria-pressed',!years);
  for(const b of $('switcher').children)b.setAttribute('aria-pressed',tab===b.id);
  $('selectMode').hidden=overview&&!selectionMode;
  $('count').textContent=mediaLabel(list);
  const pool=tab==='line'&&!filters&&!selectionMode&&!$('query').value.trim()
   ?activeShots(list).filter(p=>!screenshot(p)):[];
  stories=[...groups(pool,false)].reverse().filter(([,items])=>items.length>=2).slice(-6);
  if(!stories.length&&pool.length>=2)stories=[['Deine Momente',pool]];
  for(const [,items] of stories){
   const index=items.findIndex(p=>p.favorite&&p.width>p.height);
   if(index>=0)items.unshift(...items.splice(index,1));
  }
  $('reel').hidden=!stories.length;
  if(stories.length)showStory();else $('landscape').replaceChildren();
  if(!list.length&&tab==='hearts'&&!filters&&!$('query').value){
   pageItems([]);clearOffscreenURLs(new Set());
   grid.append(el('div',{class:'empty'},'Tippe in der Zeitleiste auf das Herz am Foto. Hier findest du danach deine Lieblingsbilder.'));
   return true;
  }
  if(!overview||!list.length)return false;
  const sets=[...groups(list,years)];
  const current=pageItems(sets);
  clearOffscreenURLs(new Set(current.map(([,items])=>(items.find(p=>p.favorite)||items[0]).id)));
  const cards=el('div',{class:'covers'});
  for(const [key,items] of current){
   const cover=items.find(p=>p.favorite)||items[0];
   const image=el('img',{src:gallerySrc(cover),loading:'lazy',alt:''});applyQuick(image,cover);
   cards.append(el('button',{class:'cover',onclick:()=>switchTo('albums',key)},image,
    el('span',{},key,el('small',{},mediaLabel(items)))));
  }
  grid.append(cards);return true;
 }
 let ids=[],index=0,playing=false,timer,version=0,url;
 function clear(){
  version++;clearTimeout(timer);
  if(url)URL.revokeObjectURL(url);
  url=null;$('stage').replaceChildren();
 }
 function controls(){
  const p=photos.get(ids[index]);
  $('position').textContent=(index+1)+' / '+ids.length;
  $('caption').replaceChildren(el('strong',{},p.name),el('small',{},shortDate.format(p.date)+(p.place?' · '+p.place:'')));
  $('likeView').setAttribute('aria-pressed',!!p.favorite);
  $('likeView').setAttribute('aria-label','Favorit');
  $('bookView').replaceChildren(icon('book'),selected().includes(p.id)?'Aus Buch nehmen':'Ins Fotobuch');
  $('playView').replaceChildren(icon(playing?'pause':'play'));
  $('playView').setAttribute('aria-label',playing?'Pause':'Diashow starten');
  for(const id of ['playView','prevView','nextView'])$(id).hidden=ids.length===1;
 }
 function schedule(){
  clearTimeout(timer);
  if(playing)timer=setTimeout(()=>slide(1),4500);
 }
 async function slide(n){
  clear();const token=version;
  index=(index+n+ids.length)%ids.length;
  const p=photos.get(ids[index]);
  if(!p||!allActive(p))return $('viewer').close();
  controls();
  if(!p.demo)url=URL.createObjectURL(p.edit?.auto?.strength&&p.enhancedThumb||p.thumb);
  const im=el('img',{alt:p.name,src:url||gallerySrc(p)});applyQuick(im,p);$('stage').append(im);
  try{
   const blob=await photoCopy(p);
   if(version!==token)return;
   if(url)URL.revokeObjectURL(url);
   url=URL.createObjectURL(blob);im.removeAttribute('style');im.src=url;
  }catch{
   if(version!==token)return;
   $('caption').append(el('small',{},'Nur Vorschau · Original nicht verfügbar'));
  }
  schedule();
 }
 function open(list,p,auto=false){
  ids=activeShots(list).map(item=>item.id);index=ids.indexOf(p.id);
  if(index<0)return;
  playing=auto&&ids.length>1;
  $('viewer').showModal();slide(0);
 }
 function init(){
  const view=$('viewer');
  for(const [id,type] of Object.entries({line:'line',albums:'albums',hearts:'heart',watch:'play',earlier:'left',
   later:'right',prevView:'left',nextView:'right',doneView:'close',likeView:'heart',changeView:'pen',
   backAlbums:'left',bestOpen:'book',vaultOpen:'lock'}))$(id).prepend(icon(type));
  document.querySelector('.storyText strong').prepend(icon('sparkle'));
  document.querySelector('.photoSearch').prepend(icon('search'));
  document.querySelector('header.shell .brand').after(document.querySelector('.tabs'));
  document.querySelector('.miroHeaderTools').prepend($('demoNote'));
  $('filterPanel').prepend($('motifBar'));
  $('filterPanel').querySelector('.filterActions').prepend($('mapToggle'));
  $('browseTools').after(document.querySelector('.galleryHead'));
  $('galleryIntroLabel').after($('bestStart'));
  for(const b of $('switcher').children)b.onclick=()=>switchTo(b.id);
  $('byMonth').onclick=()=>{years=false;switchTo('albums');};
  $('byYear').onclick=()=>{years=true;switchTo('albums');};
  $('backAlbums').onclick=()=>switchTo('albums');
  $('earlier').onclick=()=>showStory(-1);$('later').onclick=()=>showStory(1);
  $('watch').onclick=()=>{const items=stories[reel][1];open(items,items[0],true);};
  $('doneView').onclick=()=>view.close();
  view.onclose=()=>{clear();ids=[];};
  $('playView').onclick=()=>{playing=!playing;controls();schedule();};
  $('prevView').onclick=()=>slide(-1);$('nextView').onclick=()=>slide(1);
  $('likeView').onclick=()=>toggle(ids[index]);
  $('changeView').onclick=()=>{const id=ids[index];view.close();edit(id);};
  $('bookView').onclick=async()=>{
   const id=ids[index];await setBookSelection([id],!selected().includes(id));if(view.open)controls();
  };
  view.onkeydown=e=>{
   if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();slide(e.key==='ArrowRight'?1:-1);}
  };
  let start;
  $('stage').ontouchstart=e=>{start=e.touches.length===1?e.touches[0]:null;};
  $('stage').ontouchend=e=>{
   if(!start)return;
   const end=e.changedTouches[0],dx=end.clientX-start.clientX;
   if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(end.clientY-start.clientY))slide(dx<0?1:-1);
   start=null;
  };
 }
 return {init,scope,paint,heart,open};
})();
