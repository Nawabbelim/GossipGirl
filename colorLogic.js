// colorLogic.js — shared colour engine (SnapCurate + Gossip Girl). Pure functions, no DOM.
// Idea: classify EVERY pixel into a named colour (skin/neutral/dark are ignored), then ask
// "how much of the picture, and how much of the *coloured* part, is colour X?"
// So green leaves, skin, hands, white walls can no longer hide a pink rose / pink dress / pink bottle.
export const HUES=['Red','Orange','Yellow','Lime','Green','Mint','Cyan','Blue','Violet','Purple','Pink','Rose']; // same order/index as SnapCurate UI
export const ACHRO=['black','white','gray','brown'];
export const FAMS=[...HUES.map(h=>h.toLowerCase()),...ACHRO];
// hue ranges in degrees [from,to) — wrap-around allowed. Pink/Rose are wide on purpose.
export const RANGE={red:[350,14],orange:[14,42],yellow:[42,68],lime:[68,100],green:[100,155],mint:[155,185],cyan:[185,205],blue:[205,250],violet:[250,275],purple:[275,305],pink:[305,335],rose:[335,350]};
export const ALIAS={pink:['pink','rose'],rose:['rose','pink']}; // asking for pink also accepts rose and vice-versa
// tiers: strict first, loose second (cover = % of whole picture, focus = % of the coloured part)
export const TOL={strict:{cover:.07,focus:.30,dom:.04,achro:.15},loose:{cover:.04,focus:.18,dom:.025,achro:.10}};
const pct=x=>Math.round(x*100)+'%';
export const hueDist=(a,b)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d};
export function centerHue(f){const[lo,hi]=RANGE[f];return (lo+((hi-lo+360)%360)/2)%360}
export function halfWidth(f){const[lo,hi]=RANGE[f];return ((hi-lo+360)%360)/2}
const inR=(h,[lo,hi])=>lo<=hi?h>=lo&&h<hi:h>=lo||h<hi;
// -> {k:'color',f,h} | {k:'skin'} | {k:'neutral',f:'black|white|gray'} | {k:'brown',f:'brown'}
export function classify(r,g,b){
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn,v=mx/255,l=(mx+mn)/510,c=d/255,s=mx?d/mx:0;
  if(v<.16)return{k:'neutral',f:'black'};
  if(c<.12||s<.12)return{k:'neutral',f:l>.82?'white':l<.2?'black':'gray'};
  let h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360;
  if(h>=5&&h<=38&&s>=.15&&s<=.68&&v>=.3&&r>=g&&g>=b)return{k:'skin'};           // hands/face/arms: ignored
  if(h>=10&&h<45&&v<.6&&s>.35)return{k:'brown',f:'brown'};
  let f=Object.keys(RANGE).find(k=>inR(h,RANGE[k]));
  if(f==='red'&&s<.25)return{k:'neutral',f:l>.7?'white':'gray'};   // washed-out warm wall/paper is NOT pink
  if(f==='red'&&l>=.65)f='pink';                  // light red = pink (only when really coloured)
  if(f==='rose'&&l>=.78)f='pink';
  if(f==='yellow'&&v<.45)return{k:'brown',f:'brown'}; // olive/dark yellow
  return{k:'color',f,h};
}
// data = RGBA Uint8ClampedArray (w*h*4). keepMask:true also returns a per-pixel family map (for blob checks).
export function analyzeColors(data,w,h,keepMask=false){
  const cover={},mask=keepMask?new Uint8Array(w*h):null;let W=0,chromW=0,skinW=0;
  FAMS.forEach(f=>cover[f]=0);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,wt=.65+.35*(1-Math.min(1,Math.hypot((x/w-.5)*2,(y/h-.5)*2)/1.41)); // centre counts a bit more
    W+=wt;const q=classify(data[i*4],data[i*4+1],data[i*4+2]);
    if(q.k==='skin'){skinW+=wt;continue}
    if(q.k==='color')chromW+=wt;
    cover[q.f]+=wt;if(mask)mask[i]=FAMS.indexOf(q.f)+1;
  }
  FAMS.forEach(f=>cover[f]/=W);
  const merged={...cover};merged.pink=cover.pink+cover.rose;merged.rose=0; // pink+rose compete as ONE colour for "dominant"
  let dominant=null,best=0;HUES.forEach(n=>{const k=n.toLowerCase();if(merged[k]>best){best=merged[k];dominant=k}});
  return{cover,chroma:chromW/W,skin:skinW/W,dominant,dominantIdx:dominant?HUES.map(x=>x.toLowerCase()).indexOf(dominant):-1,mask,w,h};
}
export const colorFit=(colors,name)=>{const k=name.toLowerCase(),fam=ALIAS[k]||[k];return fam.reduce((s,f)=>s+(colors.cover[f]||0),0)};
// Does the picture "contain" this colour? tier 0 strict, 1 loose.  -> {ok,why,cover,focus}
export function matchColor(colors,name,tier=0){
  if(!colors)return{ok:false,why:'Colours not analysed',cover:0,focus:0};
  const k=name.toLowerCase(),T=tier?TOL.loose:TOL.strict,cov=colorFit(colors,k);
  if(ACHRO.includes(k)){const ok=cov>=T.achro;return{ok,cover:cov,focus:cov,why:ok?null:`Only ${pct(cov)} ${name} (needs ${pct(T.achro)})`}}
  const foc=cov/Math.max(colors.chroma,1e-6),dom=colors.dominant===k||(colors.dominant==='pink'&&k==='rose');
  const ok=(cov>=T.cover&&foc>=T.focus)||(dom&&cov>=T.dom);
  return{ok,cover:cov,focus:foc,why:ok?null:cov<T.cover?`Only ${pct(cov)} of the picture is ${name} (needs ${pct(T.cover)})`:`${name} is only ${pct(foc)} of the coloured part (needs ${pct(T.focus)})`};
}
