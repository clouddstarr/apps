(function(root){
'use strict';
const text=new TextEncoder(),read=new TextDecoder('utf-8',{fatal:true});
const salt=()=>crypto.getRandomValues(new Uint8Array(16));
const key=async (pass,s)=>{
 const material=await crypto.subtle.importKey('raw',text.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
};
async function seal(k,bytes,label){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return {iv,bytes:await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:text.encode('miro-vault-v1:'+label)},k,bytes)};
}
const open=(k,box,label)=>crypto.subtle.decrypt({name:'AES-GCM',iv:box.iv,additionalData:text.encode('miro-vault-v1:'+label)},k,box.bytes);
const sealText=(k,value,label)=>seal(k,text.encode(value),label);
const openText=async(k,value,label)=>read.decode(await open(k,value,label));
root.MiroVaultCrypto={salt,key,seal,open,sealText,openText};
if(typeof module!=='undefined')module.exports=root.MiroVaultCrypto;
})(globalThis);
