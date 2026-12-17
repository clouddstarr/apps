(function(root){
'use strict';
const fonts={editorial:['Klassisch · Serif','Georgia, "Times New Roman", serif'],modern:['Modern · Sans','"Trebuchet MS", "DejaVu Sans", sans-serif'],clean:['Schlicht · Grotesk','Arial, "Liberation Sans", sans-serif'],literary:['Buchdruck · Antiqua','"Palatino Linotype", "Book Antiqua", "Liberation Serif", serif'],mono:['Schreibmaschine · Mono','"Courier New", "Liberation Mono", monospace'],soft:['Weich · Rund','Verdana, "DejaVu Sans", sans-serif'],script:['Handschrift · Kursiv','"Segoe Script", "URW Chancery L", cursive'],bold:['Plakativ · Fett','Impact, "Arial Black", "DejaVu Sans", sans-serif']};
const papers={plain:'Einfarbig',split:'Farbfläche',gradient:'Verlauf',speckle:'Papierkorn',dots:'Punkte',lines:'Schrägstreifen',photo:'Foto-Weichzeichnung'};
const palettes={cream:['Elfenbein','#f7f1e6','#e4c098','#183f35'],white:['Porzellan','#ffffff','#e4e6ed','#252b3b'],pine:['Waldgrün','#264136','#54785d','#fff5df'],rose:['Altrosa','#f2d9d4','#c78076','#41282c'],ink:['Mitternacht','#202c46','#526792','#fffaf0'],sand:['Sand','#eedcc1','#c28c57','#32271e'],sky:['Nebelblau','#e1e9ee','#a7bbd9','#223a54'],clay:['Terrakotta','#f2dfd1','#b05c46','#41261f'],black:['Schwarzweiß','#242424','#666666','#ffffff'],lavender:['Lavendel','#eee5f2','#c0a3cf','#382748']};
const themes={heirloom:['Familienalbum','airy','cream','speckle','editorial'],modern:['Galerie','balanced','white','plain','clean'],coast:['Küste','panorama','sky','gradient','modern'],travel:['Reisetagebuch','notes','sand','lines','mono'],evening:['Abendlicht','left','ink','gradient','literary'],party:['Feier','offset','rose','dots','bold']};
const round=(x,lo,hi,d)=>Number.isFinite(+x)&&x!==null&&x!==''?Math.round(Math.max(lo,Math.min(hi,+x))*1000)/1000:d;
const choice=(obj,x,d)=>Object.hasOwn(obj,x)?x:d;
const hex=(x,d)=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x)?x:d;
function position(x,y,w){return [round(x,0,1-w,.1),round(y,.02,.96,.78)];}
function textBox(t={}){t=t||{};const w=round(t.w,.15,1,.8),[x,y]=position(t.x,t.y,w);
 return {text:String(t.text??'').slice(0,350),x,y,w,size:round(t.size,.018,.14,.05),font:choice(fonts,t.font,'editorial'),ink:hex(t.ink,null),align:['left','center','right'].includes(t.align)?t.align:'left',weight:t.weight==='bold'?'bold':'normal',italic:!!t.italic};
}
function options(raw={},p='cream'){raw=raw||{};return {palette:choice(palettes,raw.palette,choice(palettes,p,'cream')),paper:choice(papers,raw.paper,'plain'),base:hex(raw.base,null),accent:hex(raw.accent,null),font:choice(fonts,raw.font,'editorial'),anchor:['top','middle','bottom'].includes(raw.anchor)?raw.anchor:'bottom',showTitle:raw.showTitle!==false,lines:raw.lines===true,frame:['bare','border','paper','shadow'].includes(raw.frame)?raw.frame:'bare',opacity:round(raw.opacity,.08,.8,.42),focus:Array.isArray(raw.focus)?raw.focus.slice(0,3).map(v=>[round(v?.[0],0,1,.5),round(v?.[1],0,1,.5)]):[],text:Array.isArray(raw.text)?raw.text.slice(0,6).map(textBox):[]};}
function geometry(rect,how){const [x,y,w,h]=rect, g=.06;
 return {left:[g,y,w,h],center:[(1-w)/2,y,w,h],right:[1-g-w,y,w,h],top:[x,g,w,h],middle:[x,(1-h)/2,w,h],bottom:[x,1-g-h,w,h],full:[0,0,1,1],margin:[g,g,1-2*g,1-2*g]}[how]||rect;
}
function coverPoint(w,h,ow,oh,point){const s=Math.max(w/ow,h/oh);return [(w-ow*s)*(point[0]-.5),(h-oh*s)*(point[1]-.5)];}
function font(ctx,pixels,fontKey,weight='normal',italic=false){ctx.font=(italic?'italic ':'')+(weight==='bold'||fontKey==='bold'?'700 ':'400 ')+pixels+'px '+fonts[fontKey][1];}
function wrap(ctx,text,width){const lines=[];for(const par of String(text).split('\n')){let line='';for(const word of par.trim().split(/\s+/)){const merged=line?line+' '+word:word;if(ctx.measureText(merged).width<=width){line=merged;continue;}if(line)lines.push(line);line='';for(const char of word){if(line&&ctx.measureText(line+char).width>width){lines.push(line);line='';}line+=char;}}lines.push(line);}return lines;}
function textPaint(ctx,t,w,h,ink){const size=t.size*Math.min(w,h);font(ctx,size,t.font,t.weight,t.italic);ctx.textBaseline='top';ctx.textAlign=t.align;ctx.fillStyle=t.ink||ink;const x=(t.x+t.w*(t.align==='right'?1:t.align==='center'?.5:0))*w,y=t.y*h;
 ctx.save();ctx.beginPath();ctx.rect(t.x*w,y,t.w*w,h-y);ctx.clip();wrap(ctx,t.text,t.w*w).forEach((l,i)=>ctx.fillText(l,x,y+i*size*1.17));ctx.restore();}
function background(ctx,w,h,d,img){
 const [,p,a]=palettes[d.palette],base=d.base||p,accent=d.accent||a;ctx.save();ctx.fillStyle=base;ctx.fillRect(0,0,w,h);
 if(d.paper==='gradient'){const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,base);g.addColorStop(1,accent);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
 if(d.paper==='split'){ctx.fillStyle=accent;ctx.fillRect(0,h*.67,w,h*.33);}
 if(d.paper==='photo'&&img){const imgW=img.naturalWidth||img.width,imgH=img.naturalHeight||img.height,s=Math.max(w/imgW,h/imgH)*1.12;ctx.globalAlpha=d.opacity;ctx.filter='blur('+Math.round(Math.min(w,h)*.022)+'px)';ctx.drawImage(img,(w-imgW*s)/2,(h-imgH*s)/2,imgW*s,imgH*s);}
 if(['speckle','dots','lines'].includes(d.paper)){const u=Math.min(w,h);ctx.fillStyle=accent;ctx.strokeStyle=accent;ctx.globalAlpha=d.paper==='lines'?.24:.42;
 if(d.paper==='dots'){const step=u*.034;for(let x=step;x<w;x+=step)for(let y=step;y<h;y+=step){ctx.beginPath();ctx.arc(x,y,u*.0025,0,Math.PI*2);ctx.fill();}}
 if(d.paper==='lines'){const step=u*.045;ctx.lineWidth=u*.002;ctx.beginPath();for(let x=-h;x<w;x+=step){ctx.moveTo(x,0);ctx.lineTo(x+h,h);}ctx.stroke();}
 if(d.paper==='speckle'){let seed=3523;const v=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;for(let i=0;i<850;i++){const x=v()*w,y=v()*h,r=u*(.0007+v()*.001);ctx.fillRect(x,y,r,r);}}
 }ctx.restore();
}
root.BookDesign={fonts,papers,palettes,themes,options,textBox,geometry,coverPoint,font,wrap,textPaint,background};
if(typeof module!=='undefined')module.exports=root.BookDesign;
})(globalThis);
