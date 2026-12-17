(function(root){
'use strict';
const formats={'19x19':[190,190],'21x21':[210,210],'28x28':[280,280],'21x28':[210,280],'28x21':[280,210]};
const styles={magazine:'Magazin',airy:'Luftig',balanced:'Gleichmäßig',full:'Formatfüllend',panorama:'Panorama',polaroid:'Bild mit Weißrand',offset:'Versetzt',strip:'Fotostreifen',notes:'Platz für Text',square:'Quadrat-Collage',left:'Links betont',bottom:'Bühne unten'};
const colors={cream:'#f7f1e6',white:'#ffffff',pine:'#264136'};
const format=k=>formats[k]||formats['21x21'];
const dimensions=k=>format(k).map(x=>x/10).join(' × ')+' cm';
const pageKey=p=>JSON.stringify([p.kind,...p.ids]);
const clamp=(x,low,high)=>Math.round(Math.max(low,Math.min(high,x))*1000)/1000;
function limit(rect){const [x,y,w,h]=rect, ww=clamp(w,.09,1),hh=clamp(h,.09,1);return [clamp(x,0,1-ww),clamp(y,0,1-hh),ww,hh];}
function change(rect,dd,resize=false){const [x,y,w,h]=rect,[dx,dy]=dd;return resize?limit([x,y,Math.min(1-x,w+dx),Math.min(1-y,h+dy)]):limit([x+dx,y+dy,w,h]);}
function defaultStyle(page){return page.kind==='cover'?'airy':'magazine';}
function framesFor(n,style,ratio,cover=false){
 const extra={
 panorama:[[[.05,.26,.9,.42]],[[.05,.12,.9,.35],[.05,.52,.9,.35]],[[.05,.08,.9,.44],[.05,.58,.44,.33],[.51,.58,.44,.33]]],
 polaroid:[[[.13,.10,.74,.66]],[[.08,.14,.40,.56],[.52,.23,.40,.56]],[[.08,.12,.39,.33],[.53,.14,.39,.33],[.30,.51,.40,.33]]],
 offset:[[[.18,.12,.76,.66]],[[.06,.08,.65,.56],[.55,.55,.39,.37]],[[.06,.08,.53,.53],[.64,.15,.30,.34],[.32,.61,.62,.31]]],
 strip:[[[.28,.07,.44,.82]],[[.29,.07,.42,.41],[.29,.52,.42,.41]],[[.26,.06,.48,.27],[.26,.365,.48,.27],[.26,.67,.48,.27]]],
 notes:[[[.07,.08,.86,.54]],[[.07,.08,.41,.53],[.52,.08,.41,.53]],[[.06,.09,.43,.54],[.53,.09,.41,.25],[.53,.38,.41,.25]]],
 square:[[[.23,.23,.54,.54]],[[.10,.29,.37,.37],[.53,.29,.37,.37]],[[.09,.12,.39,.39],[.52,.12,.39,.39],[.31,.55,.39,.39]]],
 left:[[[.07,.16,.58,.70]],[[.07,.11,.44,.74],[.55,.29,.38,.43]],[[.06,.12,.45,.72],[.55,.12,.39,.34],[.55,.50,.39,.34]]],
 bottom:[[[.06,.43,.88,.50]],[[.07,.47,.42,.45],[.53,.47,.40,.45]],[[.08,.42,.51,.50],[.62,.42,.30,.23],[.62,.69,.30,.23]]]
 };
 if(extra[style]){
  const frames=extra[style][Math.min(n,3)-1].map(f=>[...f]);
  if(cover)return frames.map(([x,y,w,h])=>[x,y*.68,w,h*.70]);
  if(style==='square'){const side=frames[0][2]*Math.min(1,1/ratio);return frames.map(([x,y,w,h])=>limit([x+(w-side)/2,y+(h-side*ratio)/2,side,side*ratio]));}
  return frames;
 }
 if(cover){if(style==='full')return [[0,.0,1,.71]];if(style==='magazine')return [[.06,.07,.88,.62]];if(style==='balanced')return [[.12,.08,.76,.58]];return [[.09,.075,.82,.59]];}
 if(n===1){if(style==='full')return [[0,0,1,1]];if(style==='airy')return [[.17,.17,.66,.64]];return style==='balanced'?[[.09,.10,.82,.77]]:[[.08,.12,.84,.76]];}
 if(n===2){
  if(ratio<.92)return style==='full'?[[0,0,1,.5],[0,.5,1,.5]]:style==='airy'?[[.14,.085,.72,.37],[.14,.49,.72,.37]]:style==='magazine'?[[.07,.08,.86,.48],[.18,.59,.64,.31]]:[[.07,.065,.86,.41],[.07,.51,.86,.41]];
  if(style==='full')return [[0,0,.5,1],[.5,0,.5,1]];if(style==='airy')return [[.12,.20,.36,.56],[.52,.20,.36,.56]];
  if(style==='balanced')return [[.065,.16,.425,.68],[.51,.16,.425,.68]];return [[.065,.12,.425,.76],[.51,.16,.425,.68]];
 }
 if(style==='full')return [[0,0,.58,1],[.58,0,.42,.5],[.58,.5,.42,.5]];
 if(style==='airy')return ratio<.92?[[.12,.09,.76,.41],[.12,.57,.36,.27],[.52,.57,.36,.27]]:[[.10,.19,.38,.60],[.52,.19,.38,.28],[.52,.51,.38,.28]];
 if(style==='balanced')return ratio<1.2?[[.08,.09,.84,.44],[.08,.57,.40,.31],[.52,.57,.40,.31]]:[[.06,.19,.28,.59],[.36,.19,.28,.59],[.66,.19,.28,.59]];
 return ratio<.92?[[.065,.10,.87,.45],[.065,.58,.42,.32],[.515,.58,.42,.32]]:[[.065,.11,.5,.78],[.585,.11,.35,.38],[.585,.51,.35,.38]];
}
function make(page,style,key,ids=page.ids,color='cream'){const dim=format(key);return {ids:[...ids],frames:framesFor(ids.length,style,dim[0]/dim[1],page.kind==='cover'),style,color};}
function adaptive(page,photo,fmt){
 const n=page.ids.length, ratio=format(fmt)[0]/format(fmt)[1];
 const proportions=page.ids.map(id=>{const p=photo(id),r=((p?.edit?.turn||0)%180)?p.height/p.width:p.width/p.height;return Number.isFinite(r)?r:1;});
 if(page.kind==='cover')return make(page,proportions[0]>.95?'magazine':'balanced',fmt);
 if(n===1)return make(page,Math.abs(Math.log(proportions[0]/ratio))<.24?'magazine':'airy',fmt);
 if(n===2)return make(page,Math.abs(Math.log(proportions[0]/proportions[1]))<.55?'balanced':'magazine',fmt);
 const idx=proportions.reduce((best,p,i)=>Math.abs(Math.log(p/(ratio<.92?1.4:.75)))<Math.abs(Math.log(proportions[best]/(ratio<.92?1.4:.75)))?i:best,0);
 const ids=[...page.ids];ids.unshift(...ids.splice(idx,1));return make(page,'magazine',fmt,ids);
}
function get(page,settings){
 const saved=settings?.[pageKey(page)];
 if(!saved||!Array.isArray(saved.frames)||saved.frames.length!==page.ids.length||!Array.isArray(saved.ids)||saved.ids.length!==page.ids.length||new Set(saved.ids).size!==page.ids.length||saved.ids.some(id=>!page.ids.includes(id)))return null;
 return {ids:[...saved.ids],frames:saved.frames.map(f=>limit(f)),color:colors[saved.color]?saved.color:'cream',style:styles[saved.style]?saved.style:'magazine',fit:saved.fit==='cover'?'cover':saved.fit==='contain'?'contain':null};
}
root.BookTools={format,dimensions,pageKey,styles,colors,defaultStyle,make,get,limit,change,adaptive};if(typeof module!=='undefined')module.exports=root.BookTools;
})(globalThis);
