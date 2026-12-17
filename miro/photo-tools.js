(function(root){
'use strict';
const demoMeta={
 see:{tags:'berge bergsee see wasser hütte italien dolomiten pragser wildsee natur urlaub reisen',where:'Dolomiten, Italien',gps:[46.695,12.085]},
 wald:{tags:'wald bäume grün natur wandern deutschland',where:'Harz, Deutschland',gps:[51.8,10.6]},
 berg:{tags:'berge alpen tal natur wandern österreich urlaub reisen',where:'Tirol, Österreich',gps:[47.15,11.31]},
 abend:{tags:'abend sonnenuntergang wiese sommer natur',where:'Nordhessen, Deutschland',gps:[51.28,9.45]},
 weg:{tags:'straße roadtrip reise wandern berg wüste urlaub',where:'Utah, USA',gps:[38.7,-109.6]},
 kueste:{tags:'küste meer strand wasser urlaub reisen sonnenuntergang',where:'Bretagne, Frankreich',gps:[48.6,-4.55]},
};
function gpsFromExif(buffer){
 const d=new DataView(buffer);if(d.byteLength<4||d.getUint16(0)!==0xffd8)return null;
 try{for(let p=2;p+4<=d.byteLength;){
  const m=d.getUint16(p),len=d.getUint16(p+2),end=p+2+len;
  if(m===0xffda||m===0xffd9||m<0xff00||len<2||end>d.byteLength)break;
  if(m!==0xffe1||len<16||d.getUint32(p+4)!==0x45786966||d.getUint16(p+8)!==0){p=end;continue;}
  const t=p+10,bom=d.getUint16(t);if(![0x4949,0x4d4d].includes(bom)){p=end;continue;}
  const le=bom===0x4949, u=i=>d.getUint16(i,le), v=i=>d.getUint32(i,le);if(u(t+2)!==42)return null;
  function tags(offset){const q=t+offset;if(q<t+8||q+2>end)return new Map();const n=u(q),out=new Map();if(q+2+12*n>end)return out;for(let i=0;i<n;i++){const j=q+2+12*i;out.set(u(j),{type:u(j+2),count:v(j+4),addr:j+8});}return out;}
  const g=tags(v(t+4)).get(0x8825);if(g?.type!==4||g.count!==1){p=end;continue;}const gps=tags(v(g.addr));
  function coord(ref,ptr,dirs,max){const r=gps.get(ref),f=gps.get(ptr);if(r?.type!==2||r.count!==2||f?.type!==5||f.count!==3)return null;const dir=String.fromCharCode(d.getUint8(r.addr));if(!dirs.includes(dir))return null;
   const q=t+v(f.addr);if(q<t+8||q+24>end)return null;const a=[];for(let j=0;j<3;j++){const denom=v(q+j*8+4);if(!denom)return null;a.push(v(q+j*8)/denom);}
   if(a[1]>=60||a[2]>=60)return null;const n=a[0]+a[1]/60+a[2]/3600;return Number.isFinite(n)&&n<=max?(dir===dirs[1]?-n:n):null;
  }
  const lat=coord(1,2,'NS',90),lon=coord(3,4,'EW',180);if(lat!==null&&lon!==null)return [lat,lon];p=end;
 }}catch(e){if(!(e instanceof RangeError))throw e;}return null;
}
function norm(s){return String(s??'').toLocaleLowerCase('de-DE').replace(/ß/g,'ss').normalize('NFD').replace(/\p{Diacritic}/gu,'');}
function matches(p,query){const words=norm(query).trim().split(/[^\p{Letter}\p{Number}]+/u).filter(Boolean);if(!words.length)return true;const d=new Date(p.date),m=demoMeta[p.demo];const fields=norm([p.name,p.tags,m?.where,m?.tags,d.toLocaleDateString('de-DE',{dateStyle:'long'}),d.toLocaleDateString('de-DE'),d.getFullYear(),p.gps||m?.gps?'standort gps karte mit ort':'',p.similar?'ähnlich serie':''].join(' '));return words.every(w=>fields.includes(w)||(w.endsWith('e')&&w.length>4&&fields.includes(w.slice(0,-1))));}
const coords=p=>demoMeta[p.demo]?.gps??p.gps??null;
function extent(points,world=false){
 if(world)return [-180,-85,180,85];
 let west=Math.min(...points.map(p=>p[1])),east=Math.max(...points.map(p=>p[1])),south=Math.min(...points.map(p=>p[0])),north=Math.max(...points.map(p=>p[0]));
 if(east-west>270)return [-180,-85,180,85];const cy=(north+south)/2,cx=(west+east)/2;
 const spanX=Math.min(360,Math.max(4,(east-west)*1.25,(north-south)*2.5)),spanY=Math.min(175,Math.max(2,(north-south)*1.25,spanX*.5));
 west=Math.min(180-spanX,Math.max(-180,cx-spanX/2));south=Math.min(90-spanY,Math.max(-90,cy-spanY/2));return [west,south,west+spanX,south+spanY];
}
function project(lon,lat,b){return [(lon-b[0])*1000/(b[2]-b[0]),(b[3]-lat)*500/(b[3]-b[1])];}
function mood(query){return /strand|meer|urlaub|reise|sommer|geburtstag|party|fest|roadtrip/.test(norm(query))?'bright':'calm';}
function chords(audio,dest,dur,m){
 if(m==='silent')return;
 const bus=audio.createGain();bus.gain.value=.18;bus.connect(dest);const when=audio.currentTime+.07,bright=m==='bright',step=bright?.31:.46;
 const progression=bright?[[60,64,67,72],[55,59,62,67],[57,60,64,69],[53,57,60,65]]:[[57,60,64,67],[53,57,60,64],[60,64,67,71],[55,59,62,65]];
 for(let i=0;i*step<dur-.2;i++){const ch=progression[Math.floor(i/8)%4],note=ch[[0,2,1,3,2,1,3,2][i%8]],osc=audio.createOscillator(),gain=audio.createGain(),t=when+i*step,tail=Math.min(.85,dur-i*step);osc.type=i%8===0?'triangle':'sine';osc.frequency.value=440*2**((note-69)/12);gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(i%4===0?.34:.24,t+.03);gain.gain.exponentialRampToValueAtTime(.001,t+tail);osc.connect(gain);gain.connect(bus);osc.start(t);osc.stop(t+tail+.01);}
}
function timeline(items){
 let elapsed=0;
 const sequence=items.map(item=>{const span=item.video?item.length:2.2,entry={item,at:elapsed,end:elapsed+span};elapsed+=span;return entry;});
 return {sequence,seconds:elapsed};
}
async function clip(items,title,style,draw,progress,aspect){
 const V=root.VideoTools,c=document.createElement('canvas');c.width=aspect==='portrait'?720:1280;c.height=aspect==='portrait'?1280:720;const ctx=c.getContext('2d',{alpha:false}),lead=1.1,t=timeline(items),duration=lead+t.seconds;
 let stream,rec,audio,frame,timer,playing=null,failure=null;const chosen=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));if(!chosen)throw Error('Dieser Browser unterstützt den Videoexport nicht.');
 try{
 const audios=[];
 if(style!=='silent'){
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Audioexport ist in diesem Browser nicht verfügbar.');
  audio=new AC();await audio.resume();const dest=audio.createMediaStreamDestination();audios.push(...dest.stream.getAudioTracks());chords(audio,dest,duration,style);
 }
 const captured=c.captureStream(24);stream=new MediaStream([...captured.getVideoTracks(),...audios]);const parts=[];
 rec=new MediaRecorder(stream,{mimeType:chosen,videoBitsPerSecond:3000000});
 const result=new Promise((ok,no)=>{rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};rec.onstop=()=>ok(new Blob(parts,{type:rec.mimeType||chosen}));rec.onerror=e=>no(e.error||Error('Videoaufnahme fehlgeschlagen.'));});
 function render(now){
  const time=Math.max(0,now-lead),index=t.sequence.findIndex(x=>time<x.end),entry=t.sequence[index<0?t.sequence.length-1:index],a=entry.item,rest=Math.max(0,time-entry.at);
  if(now>=lead&&(a.video||null)!==playing){
   playing?.pause();playing=a.video||null;
   playing?.play().catch(()=>{failure=Error('Ein Videoclip konnte während der Aufnahme nicht abgespielt werden.');});
  }
  ctx.fillStyle='#182f29';ctx.fillRect(0,0,c.width,c.height);ctx.globalAlpha=now<lead?.48:1;
  if(a.video)V.draw(ctx,a.video,c.width,c.height);
  else draw(ctx,a.im,0,0,c.width,c.height,{...a.edit,zoom:(a.edit?.zoom||1)*(1+Math.min(.045,rest*.018))},'cover');
  ctx.globalAlpha=1;
  const next=index>=0?t.sequence[index+1]?.item:null;
  if(now>=lead&&!a.video&&next&&!next.video&&entry.end-time<.42){
   ctx.globalAlpha=1-(entry.end-time)/.42;draw(ctx,next.im,0,0,c.width,c.height,next.edit,'cover');ctx.globalAlpha=1;
  }
  if(now<lead){ctx.fillStyle='#18342e80';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#fff9ed';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=Math.round(c.width*.046)+'px Georgia';ctx.fillText(title,c.width/2,c.height/2,c.width*.85);}
  if(now>duration-.45){ctx.fillStyle='rgba(15,35,29,'+Math.min(1,(now-(duration-.45))/.45)+')';ctx.fillRect(0,0,c.width,c.height);}
 }
 render(0);const started=performance.now();rec.start(250);let last=-1,finished=false;
 function tick(now){
  const seconds=Math.min(duration,(now-started)/1000);
  try{render(seconds);const sec=Math.floor(seconds);if(sec!==last){last=sec;progress(sec,Math.ceil(duration));}}
  catch(e){failure=e;}
  if(failure||seconds>=duration){finished=!failure;if(rec.state==='recording')rec.stop();}else frame=requestAnimationFrame(tick);
 }
 frame=requestAnimationFrame(tick);timer=setTimeout(()=>{if(rec.state==='recording')rec.stop();},(duration+2)*1000);
 const b=await result;if(failure)throw failure;if(b.size<3000||!finished)throw Error('Bitte den Tab geöffnet lassen, bis der Film fertig ist.');return b;
 }finally{clearTimeout(timer);cancelAnimationFrame(frame);playing?.pause();stream?.getTracks().forEach(x=>x.stop());if(audio)await audio.close();}
}
root.PhotoTools={gpsFromExif,matches,coords,extent,project,demoMeta,mood,clip,timeline};
if(typeof module!=='undefined')module.exports=root.PhotoTools;
})(globalThis);
