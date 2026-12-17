(()=>{
'use strict';
const $=id=>document.getElementById(id), K=MiroVaultCrypto, dlg=$('vaultDialog'), status=$('vaultStatus');
const allowed=new Set(['image/jpeg','image/png','image/webp','image/avif','image/gif']);
const max=40*1024*1024;
let db, config, key=null, serial=0, timer, url, picked=null, viewEpoch=0, busy=false, loading=null;
function connect(){return new Promise((ok,no)=>{
 const r=indexedDB.open(new URLSearchParams(location.search).get('demo')==='1'?'miro-vault-demo-v1':'miro-vault-v1',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('meta');r.result.createObjectStore('files');};
 r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result);};r.onerror=()=>no(r.error);
});}
function operation(store,mode,fn){return new Promise((ok,no)=>{
 const tx=db.transaction(store,mode),r=fn(tx.objectStore(store));tx.oncomplete=()=>ok(r.result);tx.onabort=tx.onerror=()=>no(tx.error||Error('Speichern fehlgeschlagen.'));
});}
function clearPreview(){
 viewEpoch++;picked=null;
 if(url)URL.revokeObjectURL(url);
 url=null;$('vaultImage').removeAttribute('src');$('vaultPreview').hidden=true;$('vaultName').textContent='';
}
function setMode(){
 const unlocked=!!key;$('vaultInside').hidden=!unlocked;$('vaultLogin').hidden=unlocked;
 $('vaultRepeatLabel').hidden=!!config;$('vaultRepeat').required=!config;
 const pass=$('vaultPassword');pass.autocomplete=config?'current-password':'new-password';pass.minLength=config?1:14;
 $('vaultSubmit').textContent=config?'Entsperren':'Tresor einrichten';
 $('vaultSubmit').disabled=busy||!db;$('vaultAdd').disabled=busy;
 $('vaultHint').textContent=config?'Gib deine Passphrase ein.':'Wähle mindestens 14 Zeichen, am besten mehrere zufällige Wörter.';
}
function lock(message=''){
 serial++;key=null;clearTimeout(timer);clearPreview();$('vaultList').replaceChildren();$('vaultPassword').value='';$('vaultRepeat').value='';$('vaultFiles').value='';status.textContent=message;setMode();
}
function touch(){clearTimeout(timer);if(key)timer=setTimeout(()=>lock('Nach zwei Minuten Inaktivität gesperrt.'),120000);}
async function list(token){
 if(token!==serial||!key)return;
 const useKey=key,host=$('vaultList'),keys=await operation('files','readonly',s=>s.getAllKeys());
 if(token!==serial)return;
 // File list metadata is fetched separately, without reading the originals.
 const parts=await Promise.all(keys.map(async id=>{
  try{const box=await operation('meta','readonly',s=>s.get(id));const info=JSON.parse(await K.openText(useKey,box,'meta:'+id));return {id,info};}catch{return {id,info:null};}
 }));
 if(token!==serial)return;
 host.replaceChildren();
 if(!parts.length){const li=document.createElement('li');li.textContent='Noch keine Fotos im Tresor.';host.append(li);return;}
 for(const {id,info} of parts){
  const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.className='quiet';b.textContent=info?.name||'Kopie nicht lesbar';b.disabled=!info;
  b.onclick=async()=>{
   if(!key)return;
   const epoch=serial,localKey=key;touch();clearPreview();const previewEpoch=viewEpoch;
   try{
    const box=await operation('files','readonly',s=>s.get(id)),buffer=await K.open(localKey,box,'photo:'+id);
    if(epoch!==serial||previewEpoch!==viewEpoch||!key)return;
    picked={id,name:info.name};url=URL.createObjectURL(new Blob([buffer],{type:info.type}));$('vaultImage').src=url;$('vaultName').textContent=info.name;$('vaultPreview').hidden=false;status.textContent='';
   }catch{if(epoch===serial&&previewEpoch===viewEpoch)status.textContent='Dieses Foto lässt sich nicht entschlüsseln.';}
  };
  li.append(b);host.append(li);
 }
}
function persistPhoto(id,metadata,file){
 return new Promise((ok,no)=>{
  const t=db.transaction(['meta','files'],'readwrite');
  t.objectStore('meta').add(metadata,id);t.objectStore('files').add(file,id);
  t.oncomplete=()=>ok();t.onabort=t.onerror=()=>no(t.error||Error('Nicht gespeichert.'));
 });
}
$('vaultOpen').onclick=async()=>{
 if(dlg.open)return;
 lock();dlg.showModal();
 try{
  db=await (loading||(loading=connect().catch(e=>{loading=null;throw e;})));
  config=await operation('meta','readonly',s=>s.get('config'));setMode();
  if(dlg.open)$('vaultPassword').focus();
 }catch{db=null;setMode();if(dlg.open)status.textContent='Tresor-Speicher ist in diesem Browser nicht verfügbar.';}
};
$('vaultClose').onclick=()=>dlg.close();
dlg.addEventListener('close',()=>lock());dlg.addEventListener('pointerdown',touch);dlg.addEventListener('keydown',touch);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(key||busy))lock('Tresor beim Verlassen des Tabs gesperrt.');});
$('vaultLock').onclick=()=>{lock('Tresor gesperrt.');$('vaultPassword').focus();};
$('vaultLogin').onsubmit=async e=>{
 e.preventDefault();if(!db||busy)return;
 const pass=$('vaultPassword').value,repeat=$('vaultRepeat').value;
 if(!config&&(pass.length<14||pass!==repeat)){status.textContent='Nutze mindestens 14 Zeichen und gib dieselbe Passphrase zweimal ein.';return;}
 const epoch=++serial;busy=true;setMode();status.textContent='Passphrase wird geprüft …';
 try{
  const fresh=!config,s=fresh?K.salt():config.salt;
  const derived=await K.key(pass,s);if(epoch!==serial)return;
  if(fresh){
   const initial={version:1,salt:s,check:await K.sealText(derived,'miro-tresor','check')};
   if(epoch!==serial)return;
   await operation('meta','readwrite',st=>st.add(initial,'config'));config=initial;
  }else if(config.version!==1||await K.openText(derived,config.check,'check')!=='miro-tresor')throw Error('check');
  if(epoch!==serial)return;
  key=derived;$('vaultPassword').value='';$('vaultRepeat').value='';setMode();touch();await list(epoch);
  if(epoch===serial){status.textContent='';$('vaultLock').focus();}
 }catch{if(epoch===serial){lock(config?'Passphrase falsch oder der Tresor ist beschädigt.':'Tresor konnte nicht eingerichtet werden. Öffne ihn erneut.');$('vaultPassword').focus();}}
 finally{busy=false;setMode();}
};
$('vaultDownload').onclick=()=>{
 if(!key||!url||!picked)return;
 if(!confirm('Diese heruntergeladene Kopie ist nicht verschlüsselt. Trotzdem speichern?'))return;
 const a=document.createElement('a');a.href=url;a.download=picked.name;document.body.append(a);a.click();a.remove();
};
$('vaultDelete').onclick=async()=>{
 if(!key||!picked||busy)return;
 if(!confirm('Diese verschlüsselte Kopie endgültig aus dem Tresor löschen? Die Originaldatei bleibt unverändert.'))return;
 const {id}=picked,epoch=serial;busy=true;setMode();
 try{
  await new Promise((ok,no)=>{
   const t=db.transaction(['meta','files'],'readwrite');t.objectStore('meta').delete(id);t.objectStore('files').delete(id);t.oncomplete=ok;t.onabort=t.onerror=()=>no(t.error);
  });
  if(epoch===serial){clearPreview();await list(epoch);if(epoch===serial)status.textContent='Kopie aus dem Tresor gelöscht.';}
 }catch{if(epoch===serial)status.textContent='Kopie konnte nicht gelöscht werden.';}
 finally{busy=false;setMode();}
};
$('vaultAdd').onclick=()=>{if(key&&!busy)$('vaultFiles').click();};
$('vaultFiles').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';if(!key||busy||!files.length)return;
 if(files.length>20){status.textContent='Bitte höchstens 20 Fotos auf einmal auswählen.';return;}
 busy=true;setMode();touch();const epoch=serial,localKey=key;let added=0,skipped=0;
 try{
  for(const file of files){
   if(epoch!==serial)break;
   if(!allowed.has(file.type)||file.size<1||file.size>max){skipped++;continue;}
   status.textContent='Verschlüssle '+(added+skipped+1)+' von '+files.length+' …';
   try{
    const id=crypto.randomUUID(),metadata=await K.sealText(localKey,JSON.stringify({name:file.name,type:file.type}),'meta:'+id);
    const encrypted=await K.seal(localKey,await file.arrayBuffer(),'photo:'+id);
    if(epoch!==serial)break;await persistPhoto(id,metadata,encrypted);added++;
   }catch{skipped++;}
  }
  if(epoch===serial){await list(epoch);if(epoch===serial)status.textContent=added+' verschlüsselt gespeichert'+(skipped?' · '+skipped+' übersprungen (Format, Größe oder Speicher)':'')+'.';}
 }catch{if(epoch===serial)status.textContent=added+' gespeichert. Die Liste konnte nicht aktualisiert werden.';}
 finally{busy=false;setMode();}
};
})();
