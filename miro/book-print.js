(function(root){
'use strict';
const dpi=300,profileDate='09.12.2026';
const spec='https://www.saal-digital.de/fotobuch/profibereich/';
const upload='https://www.saal-digital.de/service/profibereich/lade-dein-pdf-im-webshop-hoch/';
const products={
 '21x28':{label:'21 × 28 cm · Hochformat',shop:'https://www.saal-digital.de/fotobuch/fotobuch-21-x-28-ca-a4/',inner:[426,276],sizes:[[458.5,12,9],[458.5,12,9],[458.5,13,9],[458.5,13,9],[459.8,13,9],[459.8,14,9],[459.8,14,9],[459.8,14,9],[461.5,15,9],[461.5,15,9],[461.5,15,9],[461.5,16,9],[461.5,16,9],[462.5,16,9],[462.5,18,9],[462.5,18,11],[463.5,18,11],[463.5,19,11]]},
 '28x28':{label:'28 × 28 cm · Quadratisch',shop:'https://www.saal-digital.de/fotobuch/fotobuch-28-x-28/',inner:[546,276],sizes:[[578.5,12,9],[578.5,12,9],[578.5,12,9],[578.5,13,9],[579.8,13,9],[579.8,13,9],[579.8,14,9],[579.8,14,9],[581.5,14,9],[581.5,15,9],[581.5,15,9],[581.5,15,9],[581.5,16,9],[582.5,16,9],[582.5,16,9],[582.5,18,11],[583.4,18,11],[583.4,18,11]]}
};
const srgb='AAACTGxjbXMEQAAAbW50clJHQiBYWVogB+oADAAJAAgANQAlYWNzcEFQUEwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPbWAAEAAAAA0y1sY21zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALZGVzYwAAAQgAAAA2Y3BydAAAAUAAAABMd3RwdAAAAYwAAAAUY2hhZAAAAaAAAAAsclhZWgAAAcwAAAAUYlhZWgAAAeAAAAAUZ1hZWgAAAfQAAAAUclRSQwAAAggAAAAgZ1RSQwAAAggAAAAgYlRSQwAAAggAAAAgY2hybQAAAigAAAAkbWx1YwAAAAAAAAABAAAADGVuVVMAAAAaAAAAHABzAFIARwBCACAAYgB1AGkAbAB0AC0AaQBuAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAADAAAAAcAE4AbwAgAGMAbwBwAHkAcgBpAGcAaAB0ACwAIAB1AHMAZQAgAGYAcgBlAGUAbAB5WFlaIAAAAAAAAPbWAAEAAAAA0y1zZjMyAAAAAAABDEIAAAXe///zJQAAB5MAAP2Q///7of///aIAAAPcAADAblhZWiAAAAAAAABvoAAAOPUAAAOQWFlaIAAAAAAAACSfAAAPhAAAtsNYWVogAAAAAAAAYpcAALeHAAAY2XBhcmEAAAAAAAMAAAACZmYAAPKnAAANWQAAE9AAAApbY2hybQAAAAAAAwAAAACj1wAAVHsAAEzNAACZmgAAJmYAAA9c';
const px=mm=>Math.round(mm*dpi/25.4);
function make(key,pages){
 if(!Object.hasOwn(products,key))throw Error('Das Druckformat wird nicht unterstützt.');
 if(!Array.isArray(pages)||!pages.length||pages[0]?.kind!=='cover'||pages.length<2)throw Error('Wähle mindestens ein Foto für das Buch.');
 const prod=products[key],placed=pages.slice(1),total=Math.max(26,Math.ceil((placed.length+2)/2)*2),row=prod.sizes[(total-26)/2];
 if(!row)throw Error('Für mehr als 60 Innenseiten ist noch kein Druckprofil hinterlegt. Teile das Buch in zwei Bände oder kürze die Auswahl.');
 const [width,spine,fold]=row,[innerW,innerH]=prod.inner,bleed=3,coverHeight=288,turnX=9.3,turnY=7;
 // From Saal's matching InDesign template dimensions (tenths of mm in the link).
 const half=(width-spine)/2,safe=10;
 const cover={size:[width,coverHeight],spine,fold,trim:[turnX,turnY,width-2*turnX,coverHeight-2*turnY],art:[half+spine+fold+safe,turnY+safe,half-turnX-fold-2*safe,coverHeight-2*(turnY+safe)],page:pages[0]};
 const trim=[bleed,bleed,innerW-2*bleed,innerH-2*bleed];
 const halfLeaf=trim[2]/2, boxes=[
  {background:[0,0,innerW/2,innerH],art:[bleed+safe,bleed+safe,halfLeaf-2*safe,innerH-2*(bleed+safe)]},
  {background:[innerW/2,0,innerW/2,innerH],art:[innerW/2+safe,bleed+safe,halfLeaf-2*safe,innerH-2*(bleed+safe)]}
 ];
 const content=[null,...placed,...Array(total-placed.length-1).fill(null)];
 return {key,prod,total,content,padded:total-placed.length,cover,inside:{size:[innerW,innerH],trim,boxes}};
}
function fit([sw,sh],[x,y,w,h]){const k=Math.min(w/sw,h/sh);return [x+(w-sw*k)/2,y+(h-sh*k)/2,sw*k,sh*k];}
function effective(photo,frame,art,mode,geom){
 const w=frame[2]*art[2],h=frame[3]*art[3],g=geom(photo);if(!(w>0&&h>0&&g.w>0&&g.h>0&&g.z>0))return 0;
 const s=mode==='cover'?Math.max(w/g.w,h/g.h):Math.min(w/g.w,h/g.h);
 return Math.floor(25.4/(s*g.z));
}
root.BookPrint={products,dpi,px,srgb,spec,upload,profileDate,make,fit,effective};
if(typeof module!=='undefined')module.exports=root.BookPrint;
})(globalThis);
