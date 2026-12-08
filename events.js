// ===== SECRET COLOUR EVENTS =====  Everything you may want to change is in EV below.
import {doc,getDoc,setDoc,updateDoc,getDocs,collection,query,where,increment,runTransaction} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const EV = {
  PER_DAY: 3,              // how many secret events per day
  DURATION_MIN: 60,        // how long each event stays open (minutes)
  DAY_START_HOUR: 9,       // events happen between these hours (24h clock)
  DAY_END_HOUR: 21.5,      // keep this before the 10 PM rain
  TIME_LIMIT_SEC: 20,      // time to take the photo after pressing Start
  GRACE_SEC: 4,            // extra seconds allowed for the camera app to switch back
  MISS_POINTS: 20,         // never joined: points removed per event
  LOSE_POINTS: 10,         // joined but no usable photo (too slow, unreadable, or left): points removed
  PERFECT_PERCENT: 40,     // when this % of the photo is the colour, it counts as a 100% match
  POINT_TIERS: [           // match % -> points. The first row the photo reaches is used. Plus = gained, minus = lost.
    { min: 100, points: +3 },
    { min: 90,  points: -1 },
    { min: 85,  points: -3 },
    { min: 80,  points: -4 },
    { min: 75,  points: -6 },
    { min: 65,  points: -7 },
    { min: 50,  points: -8 },
    { min: 25,  points: -9 },
    { min: 0,   points: -10 },
  ],
  HUE_TOLERANCE: 22,       // how close a shade must be to count (degrees, 0-180)
  MIN_SATURATION: 0.4,     // ignore washed-out colours (0-1)
  MIN_BRIGHTNESS: 0.25,    // ignore very dark pixels (0-1)
  NEUTRAL_MAX_SAT: 0.2,    // black, white, gray, silver: pixels must be this colourless or less (0-1)
  NEUTRAL_TOLERANCE: 0.15, // black, white, gray, silver: how close the brightness must be (0-1)
  SAVE_MEMORIES: true,     // keep a small copy of each photo in the database
  SHOW_MEMORIES: false,    // true = show saved photos in the Blog tab. Off for now, saved for future use.
  MEMORIES_SHOWN: 12,      // how many recent photos to show when SHOW_MEMORIES is true
  THUMB_SIZE: 200,         // saved photo size in pixels
  COLORS: [                // add or remove colours here (hue is 0-360, saturation/lightness 0-100 for neutrals)
    { name: 'Red', hue: 0 }, { name: 'Orange', hue: 28 }, { name: 'Gold', hue: 48 }, { name: 'Yellow', hue: 58 },
    { name: 'Green', hue: 120 }, { name: 'Cyan', hue: 185 }, { name: 'Blue', hue: 215 }, { name: 'Purple', hue: 275 },
    { name: 'Pink', hue: 325 },
    { name: 'Black', hue: 0, saturation: 0, lightness: 0 }, { name: 'White', hue: 0, saturation: 0, lightness: 100 },
    { name: 'Gray', hue: 0, saturation: 0, lightness: 50 }, { name: 'Silver', hue: 0, saturation: 0, lightness: 75 }
  ]
};

export const pointsFor = score => [...EV.POINT_TIERS].sort((a, b) => b.min - a.min).find(t => score >= t.min).points;
const rng = s => () => (s = s * 16807 % 2147483647) / 2147483647;
const seedOf = t => (([...t].reduce((a, c) => a * 31 + c.charCodeAt() | 0, 7) >>> 0) % 2147483646) + 1;
// Same event times on every phone, no server needed. Each event gets its own slice of the day.
export const schedule = day => {
  const r = rng(seedOf(day)), base = new Date(day + 'T00:00:00').getTime(), dur = EV.DURATION_MIN * 6e4,
    span = (EV.DAY_END_HOUR - EV.DAY_START_HOUR) * 36e5 / EV.PER_DAY;
  return Array.from({ length: EV.PER_DAY }, (_, i) => { const s = base + EV.DAY_START_HOUR * 36e5 + i * span + r() * Math.max(0, span - dur); return { id: day + '_' + i, start: s, end: s + dur }; });
};
const colorOf = id => { const c = EV.COLORS[Math.floor(rng(seedOf(id))() * EV.COLORS.length)]; return { ...c, css: `hsl(${c.hue},${c.saturation ?? 85}%,${c.lightness ?? 50}%)` }; };
const hsv = (r, g, b) => { r /= 255; g /= 255; b /= 255; const m = Math.max(r, g, b), n = Math.min(r, g, b), d = m - n; let h = 0; if (d) { h = m == r ? ((g - b) / d) % 6 : m == g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, m ? d / m : 0, m]; };

// Counts how many pixels of the photo are the target colour, then turns that into a 0-100 match score.
export async function analyze(file, color) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.drawImage(img, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data, neutral = color.saturation === 0; let hit = 0;
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, v] = hsv(d[i], d[i + 1], d[i + 2]), dh = Math.min(Math.abs(h - color.hue), 360 - Math.abs(h - color.hue));
    const match = neutral ? s <= EV.NEUTRAL_MAX_SAT && Math.abs(v - color.lightness / 100) <= EV.NEUTRAL_TOLERANCE
                          : s >= EV.MIN_SATURATION && v >= EV.MIN_BRIGHTNESS && dh <= EV.HUE_TOLERANCE;
    if (match) hit++;
  }
  const pct = 100 * hit / (S * S), k = EV.THUMB_SIZE / Math.max(img.width, img.height), t = document.createElement('canvas');
  t.width = img.width * k; t.height = img.height * k; t.getContext('2d').drawImage(img, 0, 0, t.width, t.height);
  return { pct: Math.round(pct), score: Math.min(100, Math.round(pct / EV.PERFECT_PERCENT * 100)), thumb: EV.SAVE_MEMORIES ? t.toDataURL('image/jpeg', .5) : '' };
}

export function createEvents(A) {
  const TEST = /event/.test(location.search); // add ?event to the address to try an event any time (no points change)
  let cur = null, joined = false, launchT, busy = 0, timer;
  const st = document.createElement('style');
  st.textContent = `#evbtn{position:fixed;top:70px;right:10px;z-index:35;animation:evp 1s infinite alternate}@keyframes evp{to{transform:scale(1.12);box-shadow:0 0 30px #ff2a3d}}
#evbox{z-index:40}#evbox .card{text-align:center}.evsw{width:min(80vw,260px);height:150px;border-radius:16px;margin:12px auto;border:3px solid #fff;display:grid;place-items:center;font-size:1.6rem;font-weight:700}
.evcam{display:inline-block;padding:1em 1.6em;background:linear-gradient(var(--red),var(--blood));border-radius:10px;font-size:1.2rem;cursor:pointer}.evg{display:flex;flex-wrap:wrap;gap:8px}.evg figure{margin:0;width:110px;font-size:.8rem}.evg img{width:100%;border-radius:6px}`;
  document.head.append(st);
  const btn = document.createElement('button'), box = document.createElement('div');
  btn.id = 'evbtn'; btn.textContent = '📸 EVENT!'; btn.hidden = true; box.id = 'evbox'; box.className = 'ov'; box.hidden = true; document.body.append(btn, box);
  const L = async () => { const r = doc(A.db, 'meta', 'ev_start'), s = await getDoc(r); if (s.exists()) return s.data().t; await setDoc(r, { t: Date.now() }); return Date.now(); }; // events only count from the day this feature went live
  const close = () => { clearInterval(timer); box.hidden = true; box.innerHTML = ''; document.body.classList.remove('lock'); };
  const pid = () => `evp_${cur.id}_${A.uid()}`;

  btn.onclick = () => {
    box.hidden = false; btn.hidden = true; document.body.classList.add('lock');
    box.innerHTML = `<div class=card><h2>📸 Secret event</h2><p>Press Start. A colour appears. You have ${EV.TIME_LIMIT_SEC} seconds to photograph something nearby in that colour. The closer the match, the fewer points you lose, and a perfect match earns points.</p><button id=evgo>Start</button> <button id=evx>Not now</button></div>`;
  };
  box.onclick = async e => {
    if (e.target.id == 'evx') { close(); btn.hidden = joined; }
    if (e.target.id != 'evgo') return;
    const col = colorOf(cur.id), t0 = Date.now(), ref = doc(A.db, 'meta', pid()); let got = 0;
    await setDoc(ref, { ev: 1, eid: cur.id, uid: A.uid(), st: 'run', t0, color: col.name }); joined = !TEST;
    box.innerHTML = `<div class=card><h2>Find something ${col.name}</h2><div class=evsw style="background:${col.css};color:${col.lightness < 35 ? '#fff' : '#000'}">${col.name}</div><h1 id=evt>${EV.TIME_LIMIT_SEC}</h1><label class=evcam>📷 Open camera<input id=evf type=file accept="image/*" capture=environment hidden></label></div>`;
    const end = async (icon, status, msg, note, extra = {}) => { clearInterval(timer); await updateDoc(ref, { st: status, ...extra }).catch(() => {}); box.innerHTML = `<div class=card><h2>${icon} ${msg}</h2><p>${TEST ? 'Test mode: no points change.' : note}</p><button id=evx>Close</button></div>`; };
    const lose = `-${EV.LOSE_POINTS} points when the event closes.`;
    timer = setInterval(() => { const left = EV.TIME_LIMIT_SEC - (Date.now() - t0) / 1000, el = box.querySelector('#evt'); if (el) el.textContent = Math.max(0, Math.ceil(left)); if (left <= -EV.GRACE_SEC && !got) end('❌', 'fail', 'Time is up.', lose); }, 250);
    box.querySelector('#evf').onchange = async ev => {
      const f = ev.target.files[0]; if (!f) return; got = 1;
      if (Date.now() - t0 > (EV.TIME_LIMIT_SEC + EV.GRACE_SEC) * 1000) return end('❌', 'fail', 'Too slow.', lose);
      const r = await analyze(f, col).catch(() => null); if (!r) return end('❌', 'fail', 'Could not read that photo.', lose);
      const p = pointsFor(r.score), note = `${p > 0 ? '+' : ''}${p} points when the event closes.`;
      end(p >= 0 ? '✅' : '⚠️', 'done', r.score >= 100 ? `Perfect ${col.name} match! Safe, and you earn points.` : `${r.score}% match for ${col.name}.`, note, { pct: r.pct, score: r.score, img: r.thumb });
    };
  };

  return {
    async tick() { // called every second by the app; shows the button only while an event is open
      if (busy) return; busy = 1;
      try {
        const me = A.me(); launchT ??= await L(); const now = Date.now();
        const e = TEST ? { id: 'test_' + A.uid(), start: 0, end: 1e15 } : schedule(A.day()).find(x => x.start >= launchT && now >= x.start && now < x.end);
        if (!e || !me || me.banned || me.n < A.init) { btn.hidden = true; cur = null; return; }
        if (!cur || cur.id != e.id) { cur = e; joined = TEST ? false : (await getDoc(doc(A.db, 'meta', pid()))).exists(); }
        btn.hidden = joined || !box.hidden;
      } finally { busy = 0; }
    },
    async settle() { // after an event closes, one phone applies the points for everybody
      launchT ??= await L();
      for (const d of [A.yday(), A.day()]) for (const e of schedule(d)) {
        if (e.end > Date.now() || e.start < launchT) continue;
        const rd = doc(A.db, 'meta', 'evr_' + e.id); if ((await getDoc(rd)).exists()) continue;
        if (!await runTransaction(A.db, async t => { if ((await t.get(rd)).exists()) return false; t.set(rd, { done: true }); return true; }).catch(() => false)) continue;
        const us = (await getDocs(collection(A.db, 'users'))).docs.filter(x => !x.data().banned && x.data().n >= A.init);
        const ps = new Map((await getDocs(query(collection(A.db, 'meta'), where('eid', '==', e.id)))).docs.map(x => [x.data().uid, x.data()]));
        for (const u of us) { const p = ps.get(u.id), pts = !p ? -EV.MISS_POINTS : typeof p.score == 'number' ? pointsFor(p.score) : -EV.LOSE_POINTS; await updateDoc(doc(A.db, 'priv', u.id), { pts: increment(pts) }).catch(() => {}); }
        A.post(`A secret event just closed. ${ps.size} of ${us.length} showed up.`);
      }
    },
    async gallery() { // saved photos for the Blog tab (only when SHOW_MEMORIES is true)
      if (!EV.SHOW_MEMORIES) return '';
      const ds = (await getDocs(query(collection(A.db, 'meta'), where('ev', '==', 1)))).docs.map(x => x.data()).filter(x => /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(x.img || '')).sort((a, b) => b.t0 - a.t0).slice(0, EV.MEMORIES_SHOWN);
      return ds.length ? `<section class=card><h3>📸 Event memories</h3><div class=evg>${ds.map(x => `<figure><img src="${x.img}" alt=""><figcaption>${A.esc(A.who(x.uid))}<br>${A.esc(x.color)} ${x.score ?? ''}%</figcaption></figure>`).join('')}</div></section>` : '';
    }
  };
}
