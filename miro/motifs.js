(function(root){
'use strict';
const names={
 portrait:'Porträt',group:'Gruppe',smile:'Lächeln',blink:'Augen evtl. zu',
 nature:'Landschaft',sea:'Wasser',mountain:'Berge',plants:'Pflanzen',animal:'Tiere',
 dog:'Hund',cat:'Katze',food:'Essen',architecture:'Architektur',party:'Feier',other:'Ohne Zuordnung'
};
const aliases={portrait:'Menschen Mensch Person Gesicht Portrait',group:'Menschen Personen Gesichter Gruppenfoto',smile:'lächelt lächeln lachend lachen',blink:'Augen geschlossen blinzeln',nature:'Natur draußen Ausflug',sea:'Meer See Strand Wasser Küste',mountain:'Berg Tal',animal:'Tier Tierfoto',food:'Speisen Mahlzeit',party:'Fest Geburtstag'};
function summarize(faces,labels){
 const tags=new Set();
 if(faces.length){
  tags.add(faces.length>1?'group':'portrait');
  if(faces.some(f=>Math.min(f.eyeBlinkLeft,f.eyeBlinkRight)>.62))tags.add('blink');
  if(faces.some(f=>(f.mouthSmileLeft+f.mouthSmileRight)/2>.56))tags.add('smile');
 }
 // Only expose broad, useful categories. Never keep raw predictions or face geometry.
 for(const {categoryName:name,index,score} of labels.slice(0,3)){
  if(score<.12)continue;
  if(['alp','valley','cliff','volcano','promontory','geyser'].includes(name)){tags.add('nature');tags.add('mountain');}
  else if(['seashore','sandbar','lakeside','coral reef','breakwater','dock'].includes(name)){tags.add('nature');tags.add('sea');}
  else if(index>=0&&index<=397){
   tags.add('animal');
   if(index>=151&&index<=268)tags.add('dog');
   if(index>=281&&index<=285)tags.add('cat');
  }
  else if(index>=924&&index<=969)tags.add('food');
  else if(index>=984&&index<=997)tags.add('plants');
  else if(['castle','palace','monastery','church','mosque','dome','bell cote','tower','suspension bridge','triumphal arch','lighthouse','barn','boathouse','chalet'].includes(name))tags.add('architecture');
  else if(['balloon','candle','Christmas stocking','party favor'].includes(name))tags.add('party');
 }
 if(!tags.size)tags.add('other');
 return {version:1,tags:[...tags]};
}
function tags(p){return p?.motif?.version===1?p.motif.tags.filter(t=>Object.hasOwn(names,t)):[];}
function words(p){const keys=tags(p);return keys.map(k=>names[k]+' '+(aliases[k]||'')).join(' ');}
function caption(p){return tags(p).map(k=>names[k]).join(' · ');}
function bonus(p){
 const list=tags(p);
 if(list.includes('blink'))return -2.4;
 if(list.includes('smile'))return 1.15;
 return 0;
}
function kind(p){
 const keys=tags(p);
 if(keys.includes('portrait')||keys.includes('group'))return 'people';
 if(keys.includes('nature')||keys.includes('plants'))return 'nature';
 if(keys.includes('animal'))return 'animal';
 if(keys.includes('food'))return 'food';
 if(keys.includes('architecture'))return 'architecture';
 if(keys.includes('party')||/geburtstag|hochzeit|weihnacht|taufe|einschulung/i.test([p.tags,p.name,p.relative].join(' ')))return 'event';
 return '';
}
// Trade a repeated subject for a comparable frame from the same day. Never drop a day.
function balance(chosen,candidates,score){
 const result=chosen.slice(),held=new Set(chosen);
 const counts=new Map();
 for(const p of result)counts.set(kind(p),(counts.get(kind(p))||0)+1);
 const byKind=new Map();
 for(const p of candidates){
  const k=kind(p);
  if(!k||held.has(p)||counts.has(k)||tags(p).includes('blink'))continue;
  if(!byKind.has(k))byKind.set(k,[]);
  byKind.get(k).push(p);
 }
 const day=p=>new Date(p.date).toDateString();
 for(const [k,list] of byKind){
  const best=new Map();
  for(const p of list)if(!best.has(day(p))||score(p)>score(best.get(day(p))))best.set(day(p),p);
  let index=-1,gain=-1.4,target;
  for(let i=0;i<result.length;i++){
   const old=result[i],n=counts.get(kind(old)),p=best.get(day(old));
   if(!p||n<2)continue;
   const delta=score(p)-score(old);
   if(delta>gain){gain=delta;index=i;target=p;}
  }
  if(index>=0){
   const old=kind(result[index]);counts.set(old,counts.get(old)-1);
   counts.set(k,1);result[index]=target;
  }
 }
 return result;
}
root.Motifs={names,tags,words,caption,bonus,kind,balance,summarize};
if(typeof module!=='undefined')module.exports=root.Motifs;
})(globalThis);
