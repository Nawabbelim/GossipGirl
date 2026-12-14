// objectColor.js: finds the MAIN OBJECT in the photo first (a cap, book, phone cover, belt...), then measures how much of THAT OBJECT is the event colour.
// Needs colorLogic.js and colorEvent.js next to it. If no clear object is found, the whole-photo judge from colorEvent.js is used instead.
import {classify,FAMS,ALIAS} from './colorLogic.js';
import {judgeData} from './colorEvent.js';
const DEF = { bgDistance: 70, minObject: .02, maxObject: .92, perfectFraction: .7, maxSide: 160 };

export function judgeObjectData(data, w, h, target, o = {}) {
  o = { ...DEF, ...o }; const t = String(target).toLowerCase(), fam = ALIAS[t] || [t], n = w * h;
  if (!FAMS.includes(t)) return { pass: false, score: 0, points: 0, reasons: ['Unknown colour ' + target], details: {} };
  const whole = judgeData(data, w, h, target, { ...o, rejectFlat: false });
  // 1. the background = the most common colours along the border of the photo
  const rw = Math.max(2, Math.round(Math.min(w, h) * .06)), key = i => (data[i * 4] >> 5) * 64 + (data[i * 4 + 1] >> 5) * 8 + (data[i * 4 + 2] >> 5), cnt = new Map(); let ring = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < rw || y < rw || x >= w - rw || y >= h - rw) { const k = key(y * w + x); cnt.set(k, (cnt.get(k) || 0) + 1); ring++; }
  const bgc = []; let acc = 0;
  for (const [k, c] of [...cnt].sort((a, b) => b[1] - a[1])) { if (acc >= ring * .75) break; acc += c; bgc.push([(k >> 6) * 32 + 16, ((k >> 3) & 7) * 32 + 16, (k & 7) * 32 + 16]); }
  // 2. the object = everything that does not look like the background, cleaned up; take the big piece nearest the centre
  const fg = new Uint8Array(n); for (let i = 0; i < n; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; fg[i] = bgc.every(([R, G, B]) => Math.hypot(r - R, g - G, b - B) > o.bgDistance) ? 1 : 0; }
  const sm = new Uint8Array(n); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c += fg[(y + dy) * w + x + dx]; sm[y * w + x] = c >= 5 ? 1 : 0; }
  const nb = (i, x, y) => [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
  const lab = new Int32Array(n), st = []; let best = 0, bid = 0, id = 0;
  for (let s = 0; s < n; s++) {
    if (!sm[s] || lab[s]) continue; id++; let sz = 0, sx = 0, sy = 0; st.push(s); lab[s] = id;
    while (st.length) { const i = st.pop(), x = i % w, y = (i / w) | 0; sz++; sx += x; sy += y; for (const j of nb(i, x, y)) if (j >= 0 && sm[j] && !lab[j]) { lab[j] = id; st.push(j); } }
    const sc = sz * (1 - .8 * Math.min(1, Math.hypot(sx / sz / w - .5, sy / sz / h - .5) * 1.4)); if (sc > best) { best = sc; bid = id; }
  }
  // 3. fill holes (white on a white label, etc.): anything the border cannot reach without crossing the object belongs to it
  const out = new Uint8Array(n);
  if (bid) { for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if ((x == 0 || y == 0 || x == w - 1 || y == h - 1) && lab[i] !== bid) { out[i] = 1; st.push(i); } }
    while (st.length) { const i = st.pop(), x = i % w, y = (i / w) | 0; for (const j of nb(i, x, y)) if (j >= 0 && !out[j] && lab[j] !== bid) { out[j] = 1; st.push(j); } } }
  // 4. how much of the object (not counting skin, like a hand holding it) is the event colour?
  let area = 0, tot = 0, hit = 0;
  if (bid) for (let i = 0; i < n; i++) if (!out[i]) { area++; const q = classify(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); if (q.k === 'skin') continue; tot++; if (fam.includes(q.f)) hit++; }
  const share = area / n, frac = tot ? hit / tot : 0, usable = bid && tot > 0 && share >= o.minObject && share <= o.maxObject;
  const objScore = usable ? Math.round(100 * Math.min(1, frac / o.perfectFraction)) : 0, useObj = usable && objScore >= whole.score, score = Math.max(objScore, whole.score);
  return { pass: score >= o.passScore, score, points: 0, reasons: [useObj ? `${Math.round(frac * 100)}% of the main object is ${target}` : whole.reasons[0]], details: { mode: useObj ? 'object' : 'photo', objectShare: share, fraction: frac, whole: whole.score } };
}
export async function judgeObjectPhoto(file, target, o = {}) {
  const m = { ...DEF, ...o }, img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, m.maxSide / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.max(8, Math.round(img.width * k)); c.height = Math.max(8, Math.round(img.height * k));
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height);
  return judgeObjectData(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, target, m);
}
