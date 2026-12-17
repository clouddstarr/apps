(function(root){
'use strict';
const defaults={light:0,contrast:0,colour:0,zoom:1,turn:0,tilt:0,auto:null};
const layouts={single:[[.08,.12,.84,.76]],pair:[[.065,.16,.425,.68],[.51,.16,.425,.68]],three:[[.065,.11,.5,.78],[.585,.11,.35,.38],[.585,.51,.35,.38]]};
function bookPages(ids,mode){if(!ids.length)return[];const out=[{kind:'cover',ids:[ids[0]]}];let i=0;while(i<ids.length){let n=mode==='one'?1:mode==='two'?2:[1,3,2][(out.length-1)%3];n=Math.min(n,ids.length-i);out.push({kind:['','single','pair','three'][n],ids:ids.slice(i,i+n)});i+=n;}return out;}
function switchOrder(ids,i,d){const a=[...ids],j=i+d;if(i>=0&&i<a.length&&j>=0&&j<a.length)[a[i],a[j]]=[a[j],a[i]];return a;}
function timeFromExif(buffer){
 const d=new DataView(buffer);if(d.byteLength<4||d.getUint16(0)!==0xffd8)return null;
 try{for(let p=2;p+4<=d.byteLength;){const marker=d.getUint16(p);if(marker===0xffda||marker===0xffd9||marker<0xff00)break;const len=d.getUint16(p+2),end=p+2+len; if(len<2||end>d.byteLength)break;
 if(marker===0xffe1&&len>=16&&d.getUint32(p+4)===0x45786966&&d.getUint16(p+8)===0){const t=p+10; const le=d.getUint16(t)===0x4949; if(!le&&d.getUint16(t)!==0x4d4d){p=end;continue;} const u16=i=>d.getUint16(i,le),u32=i=>d.getUint32(i,le); if(u16(t+2)!==42)return null;
 function find(offset,tag,kind){const f=t+offset;if(f<t+8||f+2>end)return null;const n=u16(f);if(f+2+12*n>end)return null;for(let i=0;i<n;i++){const e=f+2+i*12;if(u16(e)!==tag||u16(e+2)!==kind)continue;const len=u32(e+4);if(kind===4&&len===1)return u32(e+8);if(kind!==2||len<19||len>64)continue;const q=t+u32(e+8);if(q<t||q+len>end)return null;let s='';for(let j=0;j<len;j++)s+=String.fromCharCode(d.getUint8(q+j));return s; }return null;}
 const base=u32(t+4),exif=find(base,0x8769,4),s=(exif&&find(exif,0x9003,2))||find(base,0x0132,2);
 const m=s?.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);if(!m)return null;const y=+m[1],mo=+m[2]-1,da=+m[3],h=+m[4],mi=+m[5],se=+m[6],dt=new Date(y,mo,da,h,mi,se);return dt.getFullYear()===y&&dt.getMonth()===mo&&dt.getDate()===da&&h<24&&mi<60&&se<60?dt.getTime():null;}
 p=end;}}catch(e){if(!(e instanceof RangeError))throw e;}return null;
}
function geometry(w,h,e){
 const rad=e.tilt*Math.PI/180,a=(e.turn*Math.PI/180)+rad,ow=(e.turn%180)?h:w,oh=(e.turn%180)?w:h,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
 const crop=Math.max(c+s*oh/ow,c+s*ow/oh);
 return {a,w:ow,h:oh,z:crop*e.zoom};
}
function draw(ctx,img,x,y,w,h,edit={},fit='contain',point=null){const e={...defaults,...edit},iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;const g=geometry(iw,ih,e),s=Math[fit==='cover'?'max':'min'](w/g.w,h/g.h);const rendering=e.auto&&root.PhotoEnhance?root.PhotoEnhance.raster(img,e.auto,Math.max(iw,ih)*s*g.z):img;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();const dx=fit==='cover'&&point?(w-g.w*s*g.z)*(point[0]-.5):0,dy=fit==='cover'&&point?(h-g.h*s*g.z)*(point[1]-.5):0;ctx.translate(x+w/2+dx,y+h/2+dy);ctx.rotate(g.a);ctx.filter='brightness('+(1+e.light/100)+') contrast('+(1+e.contrast/100)+') saturate('+(1+e.colour/100)+')';ctx.drawImage(rendering,-iw*s*g.z/2,-ih*s*g.z/2,iw*s*g.z,ih*s*g.z);ctx.restore();return {width:g.w/e.zoom,height:g.h/e.zoom,drawWidth:g.w*s,drawHeight:g.h*s};}
function encodePDF(images,mm=210,mmHeight=mm,options={}){
 if(!images.length)throw Error('Keine Seiten');const enc=new TextEncoder(),chunks=[],offset=[0];let cursor=0;const pt=(mm*72/25.4).toFixed(4),ptY=(mmHeight*72/25.4).toFixed(4);
 function add(x){const b=typeof x==='string'?enc.encode(x):x;chunks.push(b);cursor+=b.length;}
 function obj(n,p){offset[n]=cursor;add(n+' 0 obj\n');for(const q of p)add(q);add('\nendobj\n');}
 const rgb=options.icc,iccId=3+3*images.length,cSpace=rgb?'[/ICCBased '+iccId+' 0 R]':'/DeviceRGB';
 const mmPt=n=>(n*72/25.4).toFixed(4);
 function trimBox(){if(!Array.isArray(options.trim)||options.trim.length!==4)return '';const [x,y,w,h]=options.trim;return ' /TrimBox ['+[x,mmHeight-y-h,x+w,mmHeight-y].map(mmPt).join(' ')+'] /BleedBox [0 0 '+pt+' '+ptY+']';}
 add('%PDF-1.4\n%');add(new Uint8Array([0xe2,0xe3,0xcf,0xd3,10]));obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);obj(2,['<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>']);
 images.forEach(({bytes,width,height},i)=>{const j=3+3*i;obj(j,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pt+' '+ptY+']'+trimBox()+' /Resources << /XObject << /Photo '+(j+1)+' 0 R >> >> /Contents '+(j+2)+' 0 R >>']);obj(j+1,['<< /Type /XObject /Subtype /Image /ColorSpace '+cSpace+' /BitsPerComponent 8 /Filter /DCTDecode /Width '+width+' /Height '+height+' /Length '+bytes.length+' >>\nstream\n',bytes,'\nendstream']);const c='q\n'+pt+' 0 0 '+ptY+' 0 0 cm\n/Photo Do\nQ\n';obj(j+2,['<< /Length '+c.length+' >>\nstream\n'+c+'endstream']);});
 if(rgb)obj(iccId,['<< /N 3 /Alternate /DeviceRGB /Length '+rgb.length+' >>\nstream\n',rgb,'\nendstream']);
 const xref=cursor;add('xref\n0 '+offset.length+'\n0000000000 65535 f \n');for(let i=1;i<offset.length;i++)add(String(offset[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size '+offset.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(chunks,{type:'application/pdf'});}
function visualHash(ctx){const {data}=ctx.getImageData(0,0,9,8);const bits=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++){const i=4*(y*9+x),j=i+4;bits.push(data[i]*3+data[i+1]*6+data[i+2]>data[j]*3+data[j+1]*6+data[j+2]?1:0);}return bits.join('');}
function nearby(a,b){if(!a.hash||!b.hash||a.hash.length!==64||b.hash.length!==64||Math.abs(a.date-b.date)>3600000||Math.abs(a.width/a.height-b.width/b.height)>.14)return false;const diversity=(a.hash.match(/1/g)||[]).length;if(diversity<12||diversity>52)return false;let distance=0;for(let i=0;i<64;i++)if(a.hash[i]!==b.hash[i])distance++;return distance<=5;}
root.Studio={defaults,layouts,bookPages,switchOrder,timeFromExif,geometry,draw,encodePDF,visualHash,nearby};
if(typeof module!=='undefined')module.exports=root.Studio;
})(typeof globalThis==='undefined'?window:globalThis);
