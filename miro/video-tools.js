(function(root){
'use strict';
const pattern=/\.(mp4|m4v|mov|webm)$/i;
const isVideo=p=>p?.kind==='video';
const movieOK=items=>items.length>=2||items.some(isVideo);
const durationText=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
function segment(duration,start=0){
 const d=Number.isFinite(duration)?Math.max(0,duration):0;
 const length=Math.min(4,d);
 return {start:Math.min(Math.max(0,d-length),Number.isFinite(+start)?Math.max(0,+start):0),length,maxStart:Math.max(0,d-length)};
}
function waiting(video,event,assign,message){
 return new Promise((ok,no)=>{
  const finish=err=>{clearTimeout(timer);video.removeEventListener(event,ready);video.removeEventListener('error',failed);err?no(err):ok();};
  const ready=()=>finish(),failed=()=>finish(Error(message));
  const timer=setTimeout(failed,12000);
  video.addEventListener(event,ready,{once:true});video.addEventListener('error',failed,{once:true});
  try{assign();}catch{failed();}
 });
}
async function seek(video,seconds){
 if(Math.abs(video.currentTime-seconds)<.01&&video.readyState>=2)return;
 await waiting(video,'seeked',()=>{video.currentTime=seconds;},'Der Videoausschnitt konnte nicht geladen werden.');
}
async function open(file,{start=0,controls=false}={}){
 const video=document.createElement('video'),url=URL.createObjectURL(file);
 video.preload='auto';video.playsInline=true;video.controls=controls;video.muted=!controls;
 let closed=false;
 const close=()=>{if(closed)return;closed=true;video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);};
 try{
  await waiting(video,'loadeddata',()=>{video.src=url;},'Video konnte nicht geöffnet werden. Versuche ein MP4 mit H.264 oder WebM.');
  if(!Number.isFinite(video.duration)||video.duration<.15||!video.videoWidth||!video.videoHeight)throw Error('Das Video enthält keinen lesbaren Bildtrack.');
  if(start>0)await seek(video,segment(video.duration,start).start);
  return {video,close};
 }catch(e){close();throw e;}
}
function draw(ctx,video,w,h){
 const vw=video.videoWidth,vh=video.videoHeight;
 if(!vw||!vh||video.readyState<2)return;
 const scale=Math.min(w/vw,h/vh),dw=vw*scale,dh=vh*scale;
 ctx.drawImage(video,(w-dw)/2,(h-dh)/2,dw,dh);
}
root.VideoTools={pattern,isVideo,movieOK,durationText,segment,open,seek,draw};
if(typeof module!=='undefined')module.exports=root.VideoTools;
})(globalThis);
