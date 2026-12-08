// colorEvent.js — Gossip Girl "colour event" judge. Needs colorLogic.js next to it.
// judgeColorPhoto(file|img|canvas, 'pink') -> {pass, score, points, reasons[], details}
// Logic: ignore skin/hands/neutral background -> find the BIGGEST blob of the asked colour
// (the bottle, not the hand) -> score its size, hue accuracy and how concentrated it is.
// Lenient on purpose: camera quality, lighting, angle and white balance are forgiven.
import {analyzeColors,classify,FAMS,ACHRO,ALIAS,RANGE,centerHue,halfWidth,hueDist} from './colorLogic.js';

export const EVENT_DEFAULTS={
  maxSide:200,
  minBlob:.015,        // biggest SOLID blob must fill >=1.5% of the photo (small bottle in a big scene is OK)
  passScore:40,        // lower = more forgiving
  minPoints:5,maxPoints:20,penalty:5,   // <- map to the game's own point system
  whiteBalance:true,   // soft-correct warm/cool lighting using near-white pixels only
  rejectFlat:true,     // blocks "solid colour screen / swatch" cheating
};
const load=s=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=s});
async function toCanvas(src,maxSide){
  let img=src;
  if(src instanceof Blob){const u=URL.createObjectURL(src);try{img=await load(u)}finally{setTimeout(()=>URL.revokeObjectURL(u),3000)}}
  const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height,k=Math.min(1,maxSide/Math.max(W,H));
  const c=document.createElement('canvas');c.width=Math.max(8,Math.round(W*k));c.height=Math.max(8,Math.round(H*k));
  c.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,c.width,c.height);return c;
}
// Pure part (testable without a browser): data = RGBA array
export function judgeData(data,w,h,target,o={}){
  o={...EVENT_DEFAULTS,...o};const t=String(target).toLowerCase(),fam=ALIAS[t]||[t],n=w*h,reasons=[];
  if(!FAMS.includes(t))return{pass:false,score:0,points:-o.penalty,reasons:['Unknown colour '+target],details:{}};
  // flat-colour check
  const seen=new Set();for(let i=0;i<n;i+=3)seen.add((data[i*4]>>4)<<8|(data[i*4+1]>>4)<<4|data[i*4+2]>>4);
  if(o.rejectFlat&&seen.size<45)return{pass:false,score:0,points:-o.penalty,reasons:['Looks like a flat colour / screen, not a real photo'],details:{}};
  // soft white balance from near-neutral bright pixels (never from coloured ones, so a pink object isn't "corrected" away)
  let d=data;
  if(o.whiteBalance){let sr=0,sg=0,sb=0,m=0;
    for(let i=0;i<n;i++){const r=data[i*4],g=data[i*4+1],b=data[i*4+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx>110&&(mx-mn)/mx<.22){sr+=r;sg+=g;sb+=b;m++}}
    if(m>n*.08){const a=(sr+sg+sb)/(3*m),cl=x=>Math.max(.8,Math.min(1.25,x)),gr=1+.6*(cl(a/(sr/m))-1),gg=1+.6*(cl(a/(sg/m))-1),gb=1+.6*(cl(a/(sb/m))-1);
      d=new Uint8ClampedArray(data.length);for(let i=0;i<n;i++){d[i*4]=data[i*4]*gr;d[i*4+1]=data[i*4+1]*gg;d[i*4+2]=data[i*4+2]*gb;d[i*4+3]=255}}}
  const C=analyzeColors(d,w,h,true),want=new Set(fam.map(f=>FAMS.indexOf(f)+1));
  // biggest connected blob of the wanted colour (4-neighbour), tiny gaps bridged by a 1px dilation
  const hit=new Uint8Array(n);for(let i=0;i<n;i++)if(want.has(C.mask[i]))hit[i]=1;
  const dil=new Uint8Array(hit);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(hit[i-1]||hit[i+1]||hit[i-w]||hit[i+w])dil[i]=1}
  const lab=new Int32Array(n);let best=0,bestId=0,id=0,bestFill=0;const st=[];
  for(let s=0;s<n;s++){if(!dil[s]||lab[s])continue;id++;let sz=0,x0=w,x1=0,y0=h,y1=0;st.push(s);lab[s]=id;
    while(st.length){const i=st.pop();const x=i%w,y=(i/w)|0;if(hit[i]){sz++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
      for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&dil[j]&&!lab[j]){lab[j]=id;st.push(j)}}
    if(sz>best){best=sz;bestId=id;bestFill=sz/((x1-x0+1)*(y1-y0+1))}}   // fill = how solid the blob is (noise/scatter is sparse)
  const blobShare=best/n,cover=fam.reduce((s,f)=>s+(C.cover[f]||0),0),totalHit=hit.reduce((s,v)=>s+v,0)||1;
  // hue accuracy inside the blob
  let core=0,cnt=0;
  if(!ACHRO.includes(t)&&best){const ctr=centerHue(fam[0]),hw=halfWidth(fam[0]);
    for(let i=0;i<n;i++)if(lab[i]===bestId&&hit[i]){const q=classify(d[i*4],d[i*4+1],d[i*4+2]);cnt++;
      const ok=fam.some(f=>q.h!=null&&hueDist(q.h,centerHue(f))<=halfWidth(f)*.8);if(ok)core++}}
  const coreScore=ACHRO.includes(t)?.8:cnt?core/cnt:0;
  const solid=Math.min(1,bestFill/.35),size=Math.min(1,Math.max(blobShare*solid,cover*.7*solid)/.10),purity=Math.min(1,best/totalHit);
  const score=Math.round(100*(.6*size+.25*coreScore+.15*purity));
  const enough=Math.max(blobShare,cover*.7)*solid>=o.minBlob;
  const pass=enough&&score>=o.passScore;
  if(!enough)reasons.push(`Not enough ${target} visible (${(blobShare*100).toFixed(1)}% of photo)`);
  else if(!pass)reasons.push(`${target} found but weak/unclear (score ${score}, needs ${o.passScore})`);
  else reasons.push(`${target} found: biggest ${target} area is ${(blobShare*100).toFixed(1)}% of the photo`);
  if(C.skin>.3)reasons.push('Lots of skin in photo (ignored, only the colour object counts)');
  const points=pass?Math.round(o.minPoints+(o.maxPoints-o.minPoints)*score/100):-o.penalty;
  return{pass,score,points,reasons,details:{blobShare,cover,coreScore,purity,dominant:C.dominant,skin:C.skin}};
}
export async function judgeColorPhoto(src,target,o={}){
  const c=await toCanvas(src,(o.maxSide||EVENT_DEFAULTS.maxSide)),x=c.getContext('2d',{willReadFrequently:true});
  return judgeData(x.getImageData(0,0,c.width,c.height).data,c.width,c.height,target,o);
}
