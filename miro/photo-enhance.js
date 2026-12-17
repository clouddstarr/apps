(function(root){
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const lim=(n,lo,hi,d)=>typeof n==='number'&&Number.isFinite(n)?clamp(n,lo,hi):d;
const y=(r,g,b)=>(r*.2126+g*.7152+b*.0722);
const digits=x=>Math.round(x*1000)/1000;
const tableSize=256;
function quantile(hist,n,q){const goal=n*q;let count=0;for(let i=0;i<tableSize;i++){count+=hist[i];if(count>=goal)return i/255;}return 1;}
function analyse(samples){
 const h=new Uint32Array(tableSize),neutrals=[new Float64Array(3),new Float64Array(3),new Float64Array(3)],weights=[0,0,0];
 let n=0,sat=0,neutralCount=0,dark=0,light=0;
 for(let i=0;i<samples.length;i+=4){
  const [r,g,b,a]=[samples[i],samples[i+1],samples[i+2],samples[i+3]];if(a<220)continue;
  const gray=y(r,g,b)/255,range=(Math.max(r,g,b)-Math.min(r,g,b))/255;
  h[Math.round(gray*255)]++;n++;sat+=range;if(gray<.09)dark++;if(gray>.94)light++;
  // Estimate channel balance only from near-neutral pixels across several tones.
  if(gray>.19&&gray<.9&&range<.21){const l=gray<.39?0:gray<.64?1:2,w=(1-range/.23)**2;const a=neutrals[l];a[0]+=r*w;a[1]+=g*w;a[2]+=b*w;weights[l]+=w;neutralCount++;}
 }
 if(!n)return null;
 const lo=quantile(h,n,.07),mid=quantile(h,n,.5),hi=quantile(h,n,.93),spread=hi-lo,darkPart=dark/n,lightPart=light/n;
 const groups=weights.filter(w=>w>n*.018).length,gs=[0,0,0];let sum=0;
 for(let k=0;k<3;k++)if(weights[k]>n*.018){sum+=weights[k];for(let j=0;j<3;j++)gs[j]+=neutrals[k][j];}
 const grey=y(...gs);
 const confidence=groups>=2&&neutralCount/n>.09&&sum>0&&grey>0?clamp(neutralCount/n*1.35,.22,.85):0;
 let [r,g,b]=gs.map(v=>digits(1+confidence*clamp((grey-v)/Math.max(1,v),-.12,.12)));
 // A cool/warm mood should survive. Don't infer a cast on very uniform images.
 if(spread<.08){r=1;g=1;b=1;}
 const exposure=spread<.04?0:mid<.39?clamp((.41-mid)*.38,0,hi>.88?.054:.105):mid>.68&&lightPart<.69?clamp((.60-mid)*.20,-.057,0):0;
 const shadow=spread<.055?0:clamp((.24-lo)*.32+(darkPart>.11?.016:0),0,.085);
 const highlight=spread<.055?0:clamp((hi-.83)*.23+(lightPart>.13?.012:0),0,.045);
 const contrast=spread<.08?0:clamp((.60-spread)*.43,-.11,.22);
 const avgSat=sat/n,colour=avgSat>.33?-.037:avgSat>.018&&avgSat<.27?.07:0;
 const sharp=spread<.07||darkPart>.52?.0:darkPart>.22?.085:.19;
 return {v:1,r,g,b,exposure:digits(exposure),shadow:digits(shadow),highlight:digits(highlight),contrast:digits(contrast),colour:digits(colour),sharp,strength:1};
}
function params(a){
 if(a?.v!==1)return null;
 return {v:1,r:lim(a.r,.85,1.15,1),g:lim(a.g,.85,1.15,1),b:lim(a.b,.85,1.15,1),exposure:lim(a.exposure,-.12,.15,0),shadow:lim(a.shadow,0,.1,0),highlight:lim(a.highlight,0,.055,0),contrast:lim(a.contrast,-.14,.24,0),colour:lim(a.colour,-.08,.12,0),sharp:lim(a.sharp,0,.22,0),strength:lim(a.strength,0,1,1)};
}
function process(data,width,height,settings){
 const a=params(settings);if(!a||!a.strength||!width||!height)return data;
 const s=a.strength,mr=1+(a.r-1)*s,mg=1+(a.g-1)*s,mb=1+(a.b-1)*s,colour=1+a.colour*s;
 const tone=new Float32Array(tableSize);
 for(let i=0;i<tableSize;i++){const t=i/255,m=t*(1-t)*4,deep=Math.max(0,1-t/.66),bright=Math.max(0,(t-.40)/.60);tone[i]=255*clamp(t+s*(a.exposure*m+a.contrast*(t-.5)*m+a.shadow*deep*deep*Math.min(1,t/.10)-a.highlight*bright*bright*Math.min(1,(1-t)/.10)),0,1);}
 const n=width*height,edges=a.sharp>0?new Uint8Array(n):null;
 if(edges)for(let k=0,j=0;k<n;k++,j+=4)edges[k]=Math.round(y(data[j],data[j+1],data[j+2]));
 for(let i=0,k=0;i<n;i++,k+=4){
  const alpha=data[k+3];if(!alpha)continue;
  const r=data[k]*mr,g=data[k+1]*mg,b=data[k+2]*mb,l=y(r,g,b),q=clamp(Math.round(l),0,255);
  const target=tone[q]+(l-q);let fine=0;
  if(edges&&alpha>240&&i>=width&&i<n-width&&(i%width)!==0&&i%width!==width-1&&data[k-1]>240&&data[k+7]>240&&data[k-4*width+3]>240&&data[k+4*width+3]>240){
   const f=edges[i]-.25*(edges[i-1]+edges[i+1]+edges[i-width]+edges[i+width]);
   if(Math.abs(f)>3)fine=clamp(f,-23,23)*a.sharp*s*(.35+.65*(1-Math.abs(q-128)/128));
  }
  const warm=target+fine;
  // Desaturate smoothly near gamut limits instead of clipping bright colors separately.
  const hi=Math.max(r,g,b)-l,lo=l-Math.min(r,g,b);
  const c=Math.min(colour,hi>0?(255-warm)/hi:2,lo>0?warm/lo:2),cs=Math.max(0,c);
  data[k]=warm+(r-l)*cs;data[k+1]=warm+(g-l)*cs;data[k+2]=warm+(b-l)*cs;
 }
 return data;
}
const sampleCache=new WeakMap(),rasterCache=new WeakMap();
function fromImage(img){
 if(sampleCache.has(img))return sampleCache.get(img);
 const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;if(!w||!h)return null;
 const c=document.createElement('canvas'),s=Math.min(1,144/Math.max(w,h));c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,c.width,c.height);
 const a=analyse(ctx.getImageData(0,0,c.width,c.height).data);sampleCache.set(img,a);return a;
}
function raster(img,a,size){
 const clean=params(a);if(!clean?.strength)return img;
 const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;if(!w||!h)return img;
 // Downsample only to the draw resolution. Bucket small zoom changes for frame-by-frame video.
 const goal=Math.ceil(Math.max(144,size)/96)*96;
 const scale=Math.min(1,goal/Math.max(w,h),Math.sqrt(10000000/(w*h)));
 const cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));
 const key=cw+'x'+ch+'|'+Object.values(clean).join(',');
 const old=rasterCache.get(img);if(old?.key===key)return old.canvas;
 const c=document.createElement('canvas');c.width=cw;c.height=ch;const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,cw,ch);
 const pixels=ctx.getImageData(0,0,cw,ch);process(pixels.data,cw,ch,clean);ctx.putImageData(pixels,0,0);rasterCache.set(img,{key,canvas:c});return c;
}
root.PhotoEnhance={analyse,params,process,fromImage,raster};
if(typeof module!=='undefined')module.exports=root.PhotoEnhance;
})(globalThis);
