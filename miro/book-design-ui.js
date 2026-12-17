(function(root){
'use strict';
function build({el,D,B,page,fmt,stage,preview,newCanvas,geometryPanel,busy,get,frameIndex,remember,renderStage,commit,update,sync,applyLayout}){
 const options=(dict)=>Object.entries(dict).map(([v,n])=>el('option',{value:v},Array.isArray(n)?n[0]:n));
 const field=(name,input)=>el('label',{},name,input);
 const group=(...children)=>el('div',{class:'designFields'},...children);
 const button=(name,fn)=>el('button',{class:'quiet',type:'button',onclick:fn},name);
 const select=(dict,fn)=>el('select',{onchange:e=>fn(e.target.value)},...options(dict));
 const span=(title,desc)=>el('div',{class:'designLead'},el('strong',{},title),el('p',{class:'help'},desc));
 const numeric=(min,max,step=1)=>el('input',{type:'number',min,max,step});
 const tooltip=(text)=>el('p',{class:'help'},text);
 const host=el('div',{class:'designDock'}), bar=el('div',{class:'designTabs','aria-label':'Gestaltungsbereiche'}), panel=el('div',{class:'designPanel'}), overlay=el('div',{class:'textOverlay'});
 stage.append(overlay);overlay.hidden=true;host.append(bar,panel);
 const tabNames={layout:'Layouts',photo:'Position',text:'Text',paper:'Hintergrund'};
 let active='layout',textIndex=0,box=null,renderPreviewId=0,frameRefresh=()=>{};
 function edit(fn,message){if(busy())return;remember();fn(get());update();commit(message);}
 const tabs=Object.entries(tabNames).map(([key,title])=>{const b=button(title,()=>{active=key;rebuild();b.focus();});b.dataset.key=key;bar.append(b);return b;});
 function pushLayout(style){if(busy())return;remember();applyLayout(style);sync();commit('Layout geändert.');}
 function rebuild(){
  frameRefresh=()=>{};panel.replaceChildren();overlay.replaceChildren();box=null;overlay.hidden=active!=='text';stage.classList.toggle('editingText',active==='text');
  tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.key===active)));
  const look=get(),d=look.design;
  if(active==='layout'){
   const palette=select({none:'Stilpaket wählen …',...D.themes},key=>{if(key==='none'||busy())return;const [,style,pal,paper,font]=D.themes[key];remember();applyLayout(style);Object.assign(get().design,{palette:pal,paper,font,base:null,accent:null,frame:key==='heirloom'?'paper':key==='travel'?'border':'bare'});sync();commit('Stilpaket angewendet.');});
   const grid=el('div',{class:'layoutChoices','aria-label':'Layoutvorschläge'}),rev=++renderPreviewId;
   panel.append(span('Layoutvorschläge','Die Miniaturen zeigen deine Fotos. Beim Layoutwechsel bleiben eigene Texte erhalten.'),field('Stilpaket für diese Seite',palette),grid);
   for(const [style,name] of Object.entries(B.styles)){
    const c=newCanvas(),choice=button(name,()=>pushLayout(style));choice.classList.add('layoutChoice');choice.prepend(c);choice.setAttribute('aria-pressed',String(look.style===style));grid.append(choice);
    const option={...B.make(page,style,fmt,look.ids,look.color),fit:look.fit,design:{...d,focus:[],text:[]}};
    preview(c,option).catch(()=>{if(rev!==renderPreviewId)return;const ctx=c.getContext('2d');D.background(ctx,c.width,c.height,d);ctx.fillStyle=D.palettes[d.palette][2];for(const [x,y,w,h] of option.frames)ctx.fillRect(x*c.width,y*c.height,w*c.width,h*c.height);});
   }return;
  }
  if(active==='photo'){
   panel.append(geometryPanel);
   const actions=el('div',{class:'designActions'});
   for(const [k,n] of Object.entries({left:'Links',center:'Horizontal mittig',right:'Rechts',top:'Oben',middle:'Vertikal mittig',bottom:'Unten',margin:'Groß mit Rand',full:'Formatfüllend'})){
    actions.append(button(n,()=>edit(l=>{const i=frameIndex();l.frames[i]=B.limit(D.geometry(l.frames[i],k));if(k==='full')l.fit='cover';},'Rahmen ausgerichtet.')));
   }
   const frame=select({bare:'Ohne',border:'Dünne Linie',paper:'Weißrand',shadow:'Weicher Schatten'},v=>edit(l=>{l.design.frame=v;},'Rahmenstil geändert.'));frame.value=d.frame;
   const h=numeric(0,100),v=numeric(0,100);
   const focusAt=(i,val)=>edit(l=>{const n=frameIndex(),p=[...(l.design.focus[n]||[.5,.5])];p[i]=Math.max(0,Math.min(1,val/100));l.design.focus[n]=p;l.fit='cover';},'Bildausschnitt verschoben.');
   h.addEventListener('change',()=>Number.isFinite(h.valueAsNumber)?focusAt(0,h.valueAsNumber):frameRefresh());v.addEventListener('change',()=>Number.isFinite(v.valueAsNumber)?focusAt(1,v.valueAsNumber):frameRefresh());
   frameRefresh=()=>{const l=get(),[x,y]=l.design.focus[frameIndex()]||[.5,.5];h.value=Math.round(x*100);v.value=Math.round(y*100);const fit=geometryPanel.querySelectorAll('select')[1];if(fit)fit.value=l.fit||'auto';};frameRefresh();
   panel.append(span('Schnell ausrichten','Die Position bezieht sich auf den gewählten Rahmen.'),actions,field('Rahmenstil dieser Seite',frame),group(field('Bildausschnitt links / rechts %',h),field('Bildausschnitt oben / unten %',v)),tooltip('Der Bildausschnitt verschiebt das Foto innerhalb des Rahmens und aktiviert „Rahmen füllen“.'));
   return;
  }
  if(active==='paper'){
   const colors=el('div',{class:'swatches','aria-label':'Farbpaletten'});
   const paper=select(D.papers,v=>{edit(l=>{l.design.paper=v;});rebuild();});paper.value=d.paper;
   const base=el('input',{type:'color',value:d.base||D.palettes[d.palette][1],onchange:e=>edit(l=>{l.design.base=e.target.value;})});
   const accent=el('input',{type:'color',value:d.accent||D.palettes[d.palette][2],onchange:e=>edit(l=>{l.design.accent=e.target.value;})});
   for(const [k,[label,col,tint]] of Object.entries(D.palettes)){
    const b=button(label,()=>{edit(l=>{Object.assign(l.design,{palette:k,base:null,accent:null});},'Farbpalette geändert.');rebuild();});b.setAttribute('aria-pressed',String(k===d.palette));b.prepend(el('span',{class:'sampleSwatch',style:'--swatch:'+col+';--tint:'+tint,'aria-hidden':'true'}));colors.append(b);
   }
   const border=el('input',{type:'checkbox',onchange:e=>edit(l=>{l.design.lines=e.target.checked;})});border.checked=d.lines;
   panel.append(span('Hintergrund','Palette wählen, dann Farben und Oberfläche nach Wunsch kombinieren.'),colors,field('Oberfläche',paper),group(field('Grundfarbe',base),field('Akzentfarbe',accent)),el('label',{class:'designCheck'},border,'Feine Zierlinie'));
   if(d.paper==='photo'){const strength=el('input',{type:'range',min:8,max:80,value:d.opacity*100,onchange:e=>edit(l=>{l.design.opacity=Number(e.target.value)/100;})});panel.append(field('Intensität des Hintergrundfotos',strength),tooltip('Es wird das erste Foto dieser Seite verwendet.'));}
   return;
  }
  panel.append(span('Texte und Beschriftungen','Bis zu sechs frei positionierbare Textfelder pro Seite. Im Textmodus kannst du das aktuelle Feld ziehen oder mit den Pfeiltasten bewegen.'));
  if(page.kind==='cover'){
   const mainFont=select(D.fonts,v=>edit(l=>{l.design.font=v;}));mainFont.value=d.font;
   const anchor=select({top:'Oben',middle:'Mittig',bottom:'Unten'},v=>edit(l=>{l.design.anchor=v;}));anchor.value=d.anchor;
   const title=el('input',{type:'checkbox',onchange:e=>edit(l=>{l.design.showTitle=e.target.checked;})});title.checked=d.showTitle;
   panel.append(el('label',{class:'designCheck'},title,'Automatischen Buchtitel anzeigen'),group(field('Schrift des Buchtitels',mainFont),field('Position des Buchtitels',anchor)));
  }
  const texts=d.text; textIndex=Math.max(0,Math.min(texts.length-1,textIndex));
  const add=button('Textfeld hinzufügen',()=>{if(busy()||texts.length>=6)return;edit(l=>{l.design.text.push(D.textBox({text:'Dein Text',y:Math.min(.84,.72+texts.length*.035),size:.043,font:l.design.font,align:'center'}));textIndex=l.design.text.length-1;},'Textfeld hinzugefügt.');rebuild();panel.querySelector('textarea')?.focus();});add.disabled=texts.length>=6;panel.append(add);
  if(!texts.length)return;
  const picker=select(Object.fromEntries(texts.map((o,i)=>[i,'Text '+(i+1)+' · '+(o.text.trim().slice(0,28)||'(leer)')])),v=>{textIndex=Number(v);rebuild();});picker.value=String(textIndex);
  const t=texts[textIndex],area=el('textarea',{rows:3,maxlength:350});area.value=t.text;
  let typed=false;area.addEventListener('input',()=>{if(busy())return;if(!typed){remember();typed=true;}t.text=area.value;renderStage();commit();});
  area.addEventListener('blur',()=>{typed=false;picker.options[textIndex].textContent='Text '+(textIndex+1)+' · '+(t.text.trim().slice(0,28)||'(leer)');});
  const font=select(D.fonts,v=>edit(()=>{t.font=v;}));font.value=t.font;
  const align=select({left:'Links',center:'Zentriert',right:'Rechts'},v=>edit(()=>{t.align=v;}));align.value=t.align;
  const size=numeric(1.8,14,.2);size.value=t.size*100;size.addEventListener('change',()=>{if(Number.isFinite(size.valueAsNumber))edit(()=>{t.size=Math.max(.018,Math.min(.14,size.valueAsNumber/100));});size.value=Math.round(t.size*1000)/10;});
  const ink=el('input',{type:'color',value:t.ink||D.palettes[d.palette][3],onchange:e=>edit(()=>{t.ink=e.target.value;})});
  const bold=el('input',{type:'checkbox',onchange:e=>edit(()=>{t.weight=e.target.checked?'bold':'normal';})});bold.checked=t.weight==='bold';
  const italic=el('input',{type:'checkbox',onchange:e=>edit(()=>{t.italic=e.target.checked;})});italic.checked=t.italic;
  const x=numeric(0,100),y=numeric(2,96),width=numeric(15,100);
  function nudge(vals){const next=D.textBox({...t,...vals});Object.assign(t,next);moveBox();}
  function moveBox(){if(!box)return;Object.assign(box.style,{left:t.x*100+'%',top:t.y*100+'%',width:t.w*100+'%'});x.value=Math.round(t.x*100);y.value=Math.round(t.y*100);width.value=Math.round(t.w*100);}
  for(const [input,prop] of [[x,'x'],[y,'y'],[width,'w']])input.addEventListener('change',()=>{if(Number.isFinite(input.valueAsNumber))edit(()=>nudge({[prop]:input.valueAsNumber/100}));else moveBox();});
  box=button('Text '+(textIndex+1),()=>{});box.classList.add('textGrip');box.setAttribute('aria-label','Position von Text '+(textIndex+1));overlay.append(box);moveBox();
  box.addEventListener('keydown',e=>{const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];if(!dir||busy())return;e.preventDefault();const step=e.shiftKey?.05:.01;edit(()=>nudge({x:t.x+dir[0]*step,y:t.y+dir[1]*step}));});
  box.addEventListener('pointerdown',e=>{if(e.button!==0||busy())return;e.preventDefault();const grip=box,rect=stage.getBoundingClientRect(),bx=t.x,by=t.y,px=e.clientX,py=e.clientY;let started=false;grip.focus({preventScroll:true});grip.setPointerCapture(e.pointerId);
   const move=ev=>{if(ev.pointerId!==e.pointerId)return;const dx=(ev.clientX-px)/rect.width,dy=(ev.clientY-py)/rect.height;if(!started&&Math.abs(dx)+Math.abs(dy)<.008)return;if(!started){remember();started=true;}nudge({x:bx+dx,y:by+dy});renderStage();};
   const end=ev=>{if(ev.pointerId!==e.pointerId)return;grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',end);grip.removeEventListener('pointercancel',end);if(started)commit('Text verschoben.');};
   grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',end);grip.addEventListener('pointercancel',end);});
  const remove=button('Textfeld entfernen',()=>{edit(l=>{l.design.text.splice(textIndex,1);},'Textfeld entfernt.');rebuild();});
  panel.append(field('Textfeld auswählen',picker),field('Textinhalt',area),group(field('Schriftart',font),field('Ausrichtung',align),field('Schriftgröße %',size),field('Textfarbe',ink)),group(el('label',{class:'designCheck'},bold,'Fett'),el('label',{class:'designCheck'},italic,'Kursiv')),group(field('Text links %',x),field('Text oben %',y),field('Textbreite %',width)),el('div',{class:'designActions'},button('Text nach oben',()=>edit(()=>nudge({y:.09}))),button('Text mittig',()=>edit(()=>nudge({y:.46}))),button('Text nach unten',()=>edit(()=>nudge({y:.8}))),remove));
 }
 return {root:host,sync:rebuild,refreshFrame:()=>frameRefresh()};
}
root.BookDesignUI={build};
})(globalThis);
