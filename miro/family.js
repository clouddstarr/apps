'use strict';
window.Family=(()=>{
 let code='',epoch=0,cursors=[null],next=null,album=null,timer;
 const chosen=new Map(),previews=new Set();
 const message='Zugriff oder Bild nicht verfügbar. Prüfe die Freigabe und aktualisiere die Ansicht.';
 async function api(action,fields={},binary=false){
  return MiroSample.request(action,fields);
 }
 async function original(remote){
  const blob=await api('original',remote,true);
  return new File([blob],'Foto.'+blob.type.split('/')[1],{type:blob.type});
 }
 let current=null,pending=Promise.resolve(true),dirty=false;
 function status(text){$('saveState').textContent=text;}
 function persist(copy=false){
  if(!current||!state.order.length)return Promise.resolve(false);
  if(copy)current={id:crypto.randomUUID(),version:0};
  const item=current,book=captureBook();
  const refs=book.order.map(id=>photos.get(id).remote);
  dirty=true;status('Wird gespeichert …');
  const job=pending.then(async()=>{
   try{
    const result=await api('save',{id:item.id,version:item.version,doc:{book,refs}});
    if(result.conflict){
     status('Anderer Stand gespeichert. Bitte als Kopie sichern.');
     $('saveCopy').hidden=false;return false;
    }
    item.version=result.version;
    if(current===item&&pending===job){
     dirty=false;status('✓ Gespeichert');$('saveCopy').hidden=true;
     shelf();
    }
    return true;
   }catch{status('Nicht gespeichert. Bitte erneut versuchen.');return false;}
  });
  pending=job;return job;
 }
 let shelfVersion=0;
 async function shelf(){
  const rev=++shelfVersion;
  try{
   const list=await api('drafts');
   if(rev!==shelfVersion)return;
   $('draftList').replaceChildren(...list.map(d=>el('button',{class:'draftTile',onclick:()=>resume(d.id)},
    el('span',{class:'coverIcon','aria-hidden':'true'}),el('span',{},el('strong',{},d.title),
     el('small',{},'Gespeichert · '+shortDate.format(d.updated))),el('b',{},'›'))));
   if(!list.length)$('draftList').textContent='Dein erstes Fotobuch erscheint hier, sobald du es erstellst.';
  }catch{$('draftList').textContent='Entwürfe konnten nicht geladen werden.';}
 }
 function design(){
  setView('book');goBookStep(2);$('book').scrollIntoView();
 }
 async function resume(id){
  if(busy||switchingBook||!await pending||dirty)return;
  $('familyBrowse').inert=true;
  const note=$('draftInfo');note.textContent='Bilder und Freigaben werden geprüft …';
  try{
   const {version,book,refs}=await api('open',{id});
   const items=[];
   for(const ref of refs){
    const row=await api('resolve',ref),thumb=await api('thumb',ref,true);
    const date=new Date(row.date).getTime();
    items.push({id:'immich-'+ref.id,remote:ref,name:'Foto '+shortDate.format(date),date,dateSource:'Aufnahmedatum',
     width:row.width||1,height:row.height||1,thumb,edit:{...S.defaults}});
   }
   for(const p of items)rememberPhoto(p);
   closePageEditor();useBook(book);state.bookVariants={};state.bookVariant='auto-1';
   current={id,version};syncBookFields();status('✓ Gespeichert');note.textContent='';design();
  }catch{note.textContent='Öffnen nicht möglich. Prüfe Verbindung und Freigaben. Der Entwurf bleibt gespeichert.';}
  finally{$('familyBrowse').inert=false;}
 }
 async function shares(){
  const host=$('outgoing');
  host.textContent='Freigaben werden geprüft …';
  try{
   const rows=await api('outgoing');
   host.replaceChildren(...rows.map(row=>{
    const stop=el('button',{class:'quiet'},'Freigabe beenden');
    stop.onclick=async()=>{
     if(!confirm('Zugriff auf „'+row.name+'“ beenden? Bereits exportierte Kopien bleiben erhalten.'))return;
     stop.disabled=true;
     try{await api('revoke',{id:row.id});$('shareInfo').textContent='Freigabe beendet.';await shares();}
     catch{stop.disabled=false;$('shareInfo').textContent='Status unklar. Bitte Freigaben neu laden.';}
    };
    return el('div',{class:'familyLine'},el('strong',{},row.name),stop);
   }));
   if(!rows.length)host.textContent='Noch keine Alben freigegeben.';
  }catch{host.textContent='Freigaben konnten nicht geladen werden.';}
 }
 function manage(){
  const ids=[...chosen.values()].filter(i=>!i.ref.album).map(i=>i.ref.id);
  $('shareForm').hidden=!ids.length;
  $('shareInfo').textContent=ids.length?ids.length+' eigene Fotos ausgewählt. Geteilte Fotos bleiben außen vor.':'Wähle zuerst eigene Fotos aus, um ein neues Album zu teilen.';
  $('shareName').value='';$('shareDialog').showModal();shares();
  $('shareForm').onsubmit=async e=>{
   e.preventDefault();
   const name=$('shareName').value.trim();
   if(!name||!confirm('„'+name+'“ mit '+ids.length+' eigenen Fotos für dein Partnerkonto freigeben? Die Fotos dürfen angesehen und für Bücher exportiert werden.'))return;
   $('shareForm').inert=true;
   try{
    await api('share',{ids,name});$('shareInfo').textContent='Album freigegeben.';$('shareForm').hidden=true;
    chosen.clear();summary();page();
   }catch{$('shareInfo').textContent='Freigabe nicht bestätigt. Bitte vor einem neuen Versuch die Liste prüfen.';}
   finally{$('shareForm').inert=false;await shares();}
  };
 }
 function reset(){
  epoch++;
  $('familyGrid').replaceChildren();
  for(const url of previews)URL.revokeObjectURL(url);
  previews.clear();
 }
 function summary(){
  $('makeFamily').disabled=!chosen.size;
  $('makeFamily').textContent=chosen.size?'Fotobuch erstellen · '+chosen.size:'Fotobuch erstellen';
  $('clearFamily').hidden=!chosen.size;
 }
 async function page(){
  reset();
  const ticket=epoch;
  $('familyPrev').disabled=$('familyNext').disabled=true;
  $('familyInfo').textContent='Fotos werden geladen …';
  try{
   const result=await api('list',{album,cursor:cursors.at(-1),month:$('familyMonth').value});
   if(ticket!==epoch)return;
   next=result.cursor;
   $('familyPrev').disabled=cursors.length===1;
   $('familyNext').disabled=!next;
   $('familyPage').textContent='Seite '+cursors.length;
   $('familyInfo').textContent=result.items.length?'Tippe auf Fotos für dein Buch. Die Auswahl bleibt beim Albumwechsel erhalten.':
    next?'Keine passenden Fotos auf dieser Seite. Blättere weiter.':'Keine sichtbaren Fotos in dieser Auswahl.';
   const queue=[];
   for(const row of result.items){
    const ref={id:row.id,album};
    const date=new Date(row.date).getTime();
    if(!Number.isFinite(date))continue;
    const label=shortDate.format(date);
    const img=el('img',{alt:''});
    const note=el('span',{},label);
    const card=el('button',{'aria-pressed':chosen.has(row.id),'aria-label':label+' · Foto '+(queue.length+1)},img,note);
    card.disabled=true;$('familyGrid').append(card);
    queue.push(async()=>{
     try{
      const blob=await api('thumb',ref,true);
      if(ticket!==epoch)return;
      const url=URL.createObjectURL(blob);previews.add(url);img.src=url;
      if(!row.supported){note.textContent='Nur Vorschau';return;}
      card.disabled=false;
      card.onclick=()=>{
       if(chosen.has(row.id))chosen.delete(row.id);
       else if(chosen.size<48)chosen.set(row.id,{ref,row,date});
       else{$('familyInfo').textContent='Bis zu 48 Fotos pro Buch.';return;}
       card.setAttribute('aria-pressed',chosen.has(row.id));summary();
      };
     }catch{note.textContent='Nicht verfügbar';}
    });
   }
   async function load(){while(ticket===epoch&&queue.length)await queue.shift()();}
   await Promise.all(Array.from({length:4},load));
  }catch{if(ticket===epoch)$('familyInfo').textContent=message;}
 }
 async function book(){
  if(!chosen.size||busy||switchingBook)return;
  if(!await pending||dirty){$('familyInfo').textContent='Bitte zuerst den offenen Entwurf speichern.';return;}
  $('familyBrowse').inert=true;
  const items=[];
  try{
   for(const {ref,row,date} of chosen.values()){
    $('familyInfo').textContent='Freigaben prüfen · '+(items.length+1)+' von '+chosen.size;
    const thumb=await api('thumb',ref,true);
    const id='immich-'+row.id;
    const old=photos.get(id);
    items.push({id,remote:ref,name:'Foto '+shortDate.format(date),date,dateSource:'Aufnahmedatum',
     width:row.width||1,height:row.height||1,thumb,edit:old?.edit||{...S.defaults}});
   }
   const proposal=A.plan(items,{reviewed:true,fmt:state.format});
   if(!await saveProposal(proposal,items))throw Error();
   current={id:crypto.randomUUID(),version:0};
   $('familyInfo').textContent='Ein neues Buch wurde erstellt.';
   design();await persist();
  }catch{$('familyInfo').textContent=message+' Entferne ggf. die Auswahl.';}
  finally{$('familyBrowse').inert=false;}
 }
 async function connect(){
  const albums=await api('albums');
  $('albumSource').replaceChildren(el('option',{value:''},'Meine Fotos'),
   ...albums.map(a=>el('option',{value:a.id},'Geteilt · '+a.name)));
  album=null;cursors=[null];chosen.clear();summary();
  document.body.dataset.connected='yes';
  $('familyLogin').hidden=true;$('familyBrowse').hidden=false;
  $('endFamily').hidden=false;
  await Promise.all([page(),shelf()]);
 }
 function start(){
  document.body.dataset.family='yes';
  const panel=el('section',{id:'familyPanel'});
  panel.innerHTML=`
   <form id="familyLogin" hidden>Beispielalbum nicht verfügbar. Bitte prüfe den Browserspeicher und lade die Seite neu.</form>
   <div id="familyBrowse" hidden>
    <div class="familyHero"><div><p>MIRO · FAMILIENALBUM</p><h2>Unsere Fotos</h2>
      <button id="manageSharing">Freigaben verwalten</button></div></div>
    <div class="familyLine"><h3>Meine Fotobücher</h3><button class="quiet" id="refreshFamily">Aktualisieren</button></div>
    <div id="draftList"></div><p id="draftInfo" role="status"></p>
    <h3>Fotos auswählen</h3>
    <div class="familyLine"><select id="albumSource" aria-label="Eigene oder geteilte Fotos"></select>
     <label>Monat <input type="month" id="familyMonth" min="1900-01" max="2099-12" placeholder="JJJJ-MM"></label>
     <button id="clearFamily" class="quiet" hidden>Auswahl leeren</button><button class="primary" id="makeFamily" disabled>Fotobuch erstellen</button></div>
    <p id="familyInfo" role="status"></p>
    <div id="familyGrid"></div>
    <div class="familyLine"><button id="familyPrev">Zurück</button><span id="familyPage"></span><button id="familyNext">Weiter</button></div>
    <p>Für Bücher sind JPEG, PNG und WebP verfügbar. Aktualisieren lädt die Freigaben neu und leert die Auswahl.</p>
   </div>
   <dialog id="shareDialog" aria-label="Freigaben">
    <form method="dialog"><button class="quiet" aria-label="Schließen">×</button></form>
    <h2>Meine Freigaben</h2>
    <p id="shareInfo" role="status"></p>
    <form id="shareForm"><label>Albumname<input id="shareName" maxlength="80" required placeholder="Unser Urlaub"></label>
     <button class="primary">Mit Partner teilen</button></form>
    <p>Dein Partner kann die Bilder ansehen und für Fotobücher nutzen. Es entsteht kein öffentlicher Link.</p>
    <h3>Aktive Alben</h3><div id="outgoing"></div>
   </dialog>`;
  $('library').prepend(panel);
  const logout=el('button',{id:'endFamily',class:'quiet',hidden:''},'Zur Werkstatt');
  document.querySelector('.miroHeaderTools').append(logout);
  $('manageSharing').onclick=manage;
  const controls=el('div',{id:'draftBar'},el('span',{id:'saveState',role:'status'}),
   el('button',{id:'saveCopy',class:'quiet',hidden:'',onclick:()=>persist(true)},'Als Kopie sichern'),
   el('button',{class:'quiet',id:'saveNow',onclick:()=>persist()},'Entwurf speichern'));
  $('book').prepend(controls);
  if(window.MiroSample){
   const menu=el('button',{class:'quiet',id:'sampleSwap',onclick:()=>{if(!dirty)MiroSample.swap();}},'Demo · '+MiroSample.person+' ⇄');
   logout.before(menu);logout.removeAttribute('hidden');
   $('familyLogin').hidden=true;
   connect().catch(()=>{$('familyLogin').hidden=false;});
  }
  $('refreshFamily').onclick=async()=>{
   if(chosen.size&&!confirm('Auswahl leeren und Freigaben aktualisieren?'))return;
   reset();chosen.clear();summary();$('familyBrowse').inert=true;
   try{await connect();}catch{$('familyInfo').textContent=message;}finally{$('familyBrowse').inert=false;}
  };
  $('familyMonth').onchange=()=>{cursors=[null];page();};
  $('albumSource').onchange=e=>{album=e.target.value||null;cursors=[null];page();};
  $('familyPrev').onclick=()=>{if(cursors.length>1){cursors.pop();page();}};
  $('familyNext').onclick=()=>{if(next){cursors.push(next);page();}};
  $('makeFamily').onclick=book;
  $('clearFamily').onclick=()=>{chosen.clear();summary();page();};
  function end(){code='';document.body.replaceChildren();location.reload();}
  function arm(){clearTimeout(timer);if(code)timer=setTimeout(end,1800000);}
  logout.onclick=async()=>{await pending;if(!dirty||confirm('Ungespeicherte Änderungen verwerfen?'))location.assign('../');};
  window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true;}});
  for(const event of ['pointerdown','keydown','scroll'])window.addEventListener(event,arm,{passive:true});
  window.addEventListener('pageshow',e=>{if(e.persisted)end();});
 }
 return {start,original,persist};
})();
