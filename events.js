// ===== DOOMSDAY COLOUR EVENTS =====  Everything you may want to change is in EV below.
import {doc,getDoc,setDoc,updateDoc,getDocs,collection,query,where,increment,runTransaction} from "./scope.js";
import {judgeObjectPhoto} from './objectColor.js'; // finds the main object first, then measures the colour inside it
import {isFree} from './wheel.js'; // players with the wheel's event-free power skip events // the colour judge (needs colorLogic.js next to it)

const C = (name, css, ink = '#000') => ({ name, css, ink });
export const EV = {
  PER_DAY: 3,              // how many secret events per day
  DURATION_MIN: 60,        // how long each event stays open (minutes)
  DAY_START_HOUR: 9,       // events happen between these hours (24h clock)
  DAY_END_HOUR: 21.5,      // keep this before the 10 PM rain
  TIME_LIMIT_SEC: 20,      // time to take the photo after pressing Start
  GRACE_SEC: 4,            // extra seconds allowed for the camera app to switch back
  MISS_POINTS: 20,         // never joined: points removed per event
  LOSE_POINTS: 10,         // joined but no usable photo (too slow, unreadable, reused, or left): points removed
  POINT_TIERS: [           // judge score (0-100) -> points. First row the photo reaches is used. Plus = gained, minus = lost.
    { min: 90, points: +3 },   // near perfect: safe, and you earn points
    { min: 80, points: -1 },
    { min: 70, points: -3 },
    { min: 60, points: -5 },
    { min: 50, points: -7 },
    { min: 40, points: -8 },   // 40 is the pass mark below
    { min: 25, points: -9 },
    { min: 0,  points: -10 },
  ],
  JUDGE: {                 // how forgiving the photo check is
    bgDistance: 70,        // how different from the background something must look to count as the object (bigger = stricter)
    minObject: 0.02,       // the object must fill at least this share of the photo
    maxObject: 0.92,       // above this the whole frame is treated as the object
    perfectFraction: 0.7,  // when this share of the OBJECT is the colour, it counts as a 100% match
    passScore: 40,         // lower = more forgiving
    minBlob: 0.015,        // the biggest solid patch of the colour must fill this share of the photo (0.015 = 1.5%)
    whiteBalance: true,    // forgive warm/cool lighting
    rejectFlat: false,      // blocks pointing the camera at a plain colour screen
  },
  BLOCK_REUSED_PHOTOS: true, // the same or near-identical photo cannot be used in two events
  HASH_DISTANCE: 6,          // how different two photos must be (0-64, bigger = stricter about reuse)
  SAVE_MEMORIES: true,     // keep a small copy of each photo in the database
  SHOW_MEMORIES: false,    // true = show saved photos in the Blog tab. Off for now, saved for future use.
  MEMORIES_SHOWN: 12,      // how many recent photos to show when SHOW_MEMORIES is true
  THUMB_SIZE: 200,         // saved photo size in pixels
  COLORS: [                // names MUST be ones the judge knows: red orange yellow lime green mint cyan blue violet purple pink rose black white gray brown
    C('Red', '#e0202c', '#fff'), C('Orange', '#ff8a00'), C('Yellow', '#ffd60a'), C('Lime', '#9ae000'), C('Green', '#1fa83c', '#fff'),
    C('Mint', '#3eeaa8'), C('Cyan', '#14c8e8'), C('Blue', '#2563eb', '#fff'), C('Violet', '#7c3aed', '#fff'), C('Purple', '#a21caf', '#fff'),
    C('Pink', '#ff5fa8'), C('Rose', '#f43f7a', '#fff'), C('Black', '#000', '#fff'), C('White', '#fff'), C('Gray', '#808080', '#fff'), C('Brown', '#7a4a21', '#fff')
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
const colorOf = id => EV.COLORS[Math.floor(rng(seedOf(id))() * EV.COLORS.length)];

// Small thumbnail + 8x8 average hash (used to spot the same photo being reused).
async function prep(file) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  const g = document.createElement('canvas'); g.width = g.height = 8; const gx = g.getContext('2d'); gx.drawImage(img, 0, 0, 8, 8);
  const px = gx.getImageData(0, 0, 8, 8).data, gray = []; for (let i = 0; i < 256; i += 4) gray.push((px[i] + px[i + 1] + px[i + 2]) / 3);
  const avg = gray.reduce((a, b) => a + b) / 64, bits = gray.map(v => +(v > avg)); let hash = ''; for (let i = 0; i < 64; i += 4) hash += parseInt(bits.slice(i, i + 4).join(''), 2).toString(16);
  const k = EV.THUMB_SIZE / Math.max(img.width, img.height), t = document.createElement('canvas'); t.width = img.width * k; t.height = img.height * k; t.getContext('2d').drawImage(img, 0, 0, t.width, t.height);
  return { hash, thumb: EV.SAVE_MEMORIES ? t.toDataURL('image/jpeg', .5) : '' };
}
const dist = (a, b) => [...a].reduce((s, c, i) => s + (parseInt(c, 16) ^ parseInt(b[i], 16)).toString(2).replace(/0/g, '').length, 0);

let ac; const beep = (f, d = .3, v = .12) => { try { ac ??= new AudioContext(); ac.resume(); const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, ac.currentTime); o.frequency.linearRampToValueAtTime(f * 1.5, ac.currentTime + d); g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(1e-3, ac.currentTime + d); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch {} };
const siren = () => { for (let i = 0; i < 6; i++) setTimeout(() => beep(i % 2 ? 520 : 380, .4), i * 420); navigator.vibrate?.([300, 100, 300, 100, 600]); };
const bleed = () => { const b = document.createElement('div'); b.id = 'blood'; document.body.append(b); setTimeout(() => b.remove(), 2400); };

export function createEvents(A) {
  const TEST = /event/.test(location.search); // add ?event to the address to try an event any time (no points change)
  let cur = null, joined = false, launchT, busy = 0, timer, settling = 0; const seen = new Set(), done = new Set();
  const st = document.createElement('style');
  st.textContent = `
body.evlive{padding-top:56px}body.evlive #toast{top:64px}
#evbtn{position:fixed;left:0;right:0;top:0;z-index:35;width:100%;min-height:54px;border-radius:0;font-size:1rem;letter-spacing:.12em;text-transform:uppercase;text-shadow:0 2px 6px #000,0 0 12px #ff2a3d;background:repeating-linear-gradient(-45deg,#d1121f 0 18px,#150002 18px 36px);background-size:51px 51px;box-shadow:0 0 30px #ff2a3d,0 8px 30px #000;animation:evstripe 1s linear infinite,evshake 2.4s infinite}
@keyframes evstripe{to{background-position:51px 0}}
@keyframes evshake{0%,92%,100%{transform:none}94%{transform:translate(-3px,1px)}96%{transform:translate(3px,-1px)}98%{transform:translate(-2px,0)}}
#evbox{z-index:40;background:radial-gradient(circle at 50% 40%,#4a0008,#050001 75%);animation:evstrobe 1.4s steps(2) infinite}
@keyframes evstrobe{50%{background:radial-gradient(circle at 50% 40%,#7a0010,#0d0002 75%)}}
.evembers{position:absolute;inset:0;pointer-events:none;opacity:.85;background-image:radial-gradient(2px 2px at 10% 90%,#ff5a1f,transparent),radial-gradient(3px 3px at 30% 70%,#ff2a3d,transparent),radial-gradient(2px 2px at 55% 85%,#ffb347,transparent),radial-gradient(3px 3px at 75% 60%,#ff5a1f,transparent),radial-gradient(2px 2px at 90% 80%,#ff2a3d,transparent);background-size:300px 300px;animation:evrise 4s linear infinite}
@keyframes evrise{to{background-position:0 -300px}}
.evq{position:relative;margin:auto;padding:20px;width:100%;max-width:560px;text-align:center;text-shadow:0 2px 10px #000}
.evlow .evq{animation:evshake .25s infinite}
.evskull{font-size:6rem;line-height:1;filter:drop-shadow(0 0 22px #ff2a3d);animation:evpulse 1s ease-in-out infinite alternate}
@keyframes evpulse{to{transform:scale(1.12)}}
.evglitch{position:relative;margin:.2em 0;font:italic 800 clamp(2rem,10vw,4.2rem)/1.05 'Playfair Display',serif;color:#fff;text-shadow:0 0 26px #ff2a3d;animation:flick 3s infinite}
.evglitch::before,.evglitch::after{content:attr(data-t);position:absolute;left:0;right:0;top:0;overflow:hidden}
.evglitch::before{color:#ff2a3d;transform:translate(-3px,0);clip-path:inset(0 0 55% 0);animation:evgl 1.2s steps(2) infinite}
.evglitch::after{color:#ff9aa5;transform:translate(3px,0);clip-path:inset(55% 0 0 0);animation:evgl 1.7s steps(2) infinite reverse}
@keyframes evgl{50%{transform:translate(3px,2px)}}
.evhuge{width:100%;min-height:64px;margin:10px 0;font-size:1.3rem;letter-spacing:.1em;animation:evbtnp 1s ease-in-out infinite alternate}
@keyframes evbtnp{to{box-shadow:0 0 36px 6px #ff2a3d}}
.evghost{background:transparent;box-shadow:none;border:1px solid #5a1a22;color:#c99}
.evsw{width:min(86vw,320px);height:180px;margin:14px auto;border:3px solid #fff;border-radius:16px;display:grid;place-items:center;font-size:2rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;box-shadow:0 0 50px var(--c);animation:evpulse 1.2s ease-in-out infinite alternate}
.evbig{font:800 clamp(4rem,22vw,8rem)/1 'Playfair Display',serif;color:#fff;text-shadow:0 0 30px #ff2a3d;animation:evpulse 1s ease-in-out infinite alternate}
.evlow .evbig{color:#ff2a3d;animation-duration:.3s}
.evcam{display:block;margin:10px 0;padding:1.1em;border-radius:12px;font-size:1.3rem;cursor:pointer;background:linear-gradient(#e0182a,#7a0010);box-shadow:0 0 30px #ff2a3d}
.evwin .evglitch{color:#ffe2a8;text-shadow:0 0 30px #ffb347}
.evg{display:flex;flex-wrap:wrap;gap:8px}.evg figure{margin:0;width:110px;font-size:.8rem}.evg img{width:100%;border-radius:6px}`;
  document.head.append(st);
  const btn = document.createElement('button'), box = document.createElement('div');
  btn.id = 'evbtn'; btn.textContent = '☠ Doomsday event live · tap to face it'; btn.hidden = true; box.id = 'evbox'; box.className = 'ov'; box.hidden = true; document.body.append(btn, box);
  const L = async () => { const r = doc(A.db, 'meta', 'ev_start'), s = await getDoc(r); if (s.exists()) return s.data().t; await setDoc(r, { t: Date.now() }); return Date.now(); }; // events only count from the day this feature went live
  const close = () => { clearInterval(timer); box.hidden = true; box.innerHTML = ''; box.classList.remove('evlow'); document.body.classList.remove('lock'); };
  const pid = () => `evp_${cur.id}_${A.uid()}`;
  const reused = async h => (await getDocs(query(collection(A.db, 'meta'), where('uid', '==', A.uid())))).docs.some(x => { const d = x.data(); return d.hash && d.eid != cur.id && dist(d.hash, h) <= EV.HASH_DISTANCE; });

  const intro = loud => { // the big doomsday splash
    box.hidden = false; btn.hidden = true; document.body.classList.add('lock');
    box.innerHTML = `<div class=evembers></div><div class=evq><div class=evskull>☠️</div><h1 class=evglitch data-t="DOOMSDAY EVENT">DOOMSDAY EVENT</h1><p>The window is open. It closes in <b id=evleft>--:--</b>.</p><p>Press start. A colour appears. You have ${EV.TIME_LIMIT_SEC} seconds to photograph something nearby in that colour. A near-perfect match is safe and earns points. Hide, and you lose ${EV.MISS_POINTS}.</p><button class=evhuge id=evgo>START THE COUNTDOWN</button><button class=evghost id=evx>Not now</button></div>`;
    if (loud) siren();
  };
  btn.onclick = () => intro(false);
  box.onclick = async e => {
    if (e.target.id == 'evx') { close(); btn.hidden = joined; document.body.classList.toggle('evlive', !btn.hidden); }
    if (e.target.id != 'evgo') return;
    const col = colorOf(cur.id), t0 = Date.now(), ref = doc(A.db, 'meta', pid()); let got = 0;
    await setDoc(ref, { ev: 1, eid: cur.id, uid: A.uid(), st: 'run', t0, color: col.name }); joined = !TEST;
    box.innerHTML = `<div class=evembers></div><div class=evq><h2 class=evglitch data-t="HUNT THE COLOUR">HUNT THE COLOUR</h2><div class=evsw style="--c:${col.css};background:${col.css};color:${col.ink}">${col.name}</div><div id=evt class=evbig>${EV.TIME_LIMIT_SEC}</div><label class=evcam>📷 OPEN CAMERA<input id=evf type=file accept="image/*" capture=environment hidden></label></div>`;
    const lose = `-${EV.LOSE_POINTS} points when the event closes.`;
    const end = async (ok, status, title, detail, note, extra = {}) => {
      clearInterval(timer); box.classList.remove('evlow'); await updateDoc(ref, { st: status, ...extra }).catch(() => {});
      box.innerHTML = `<div class=evembers></div><div class="evq ${ok ? 'evwin' : ''}"><div class=evskull>${ok ? '🛡️' : '💀'}</div><h1 class=evglitch data-t="${title}">${title}</h1><p>${A.esc(detail)}</p><p>${TEST ? 'Test mode: no points change.' : note}</p><button class=evhuge id=evx>CLOSE</button></div>`;
      if (!ok) { bleed(); siren(); }
    };
    timer = setInterval(() => {
      const left = EV.TIME_LIMIT_SEC - (Date.now() - t0) / 1000, el = box.querySelector('#evt');
      if (el) { el.textContent = Math.max(0, Math.ceil(left)); box.classList.toggle('evlow', left <= 5); if (left <= 5 && left > 0 && Math.abs(left % 1) < .26) beep(900, .08); }
      if (left <= -EV.GRACE_SEC && !got) end(false, 'fail', 'TIME IS UP', 'The doom did not wait for you.', lose);
    }, 250);
    box.querySelector('#evf').onchange = async ev => {
      const f = ev.target.files[0]; if (!f) return; got = 1;
      if (Date.now() - t0 > (EV.TIME_LIMIT_SEC + EV.GRACE_SEC) * 1000) return end(false, 'fail', 'TOO SLOW', 'The camera took too long.', lose);
      const [pr, J] = await Promise.all([prep(f).catch(() => null), judgeObjectPhoto(f, col.name, EV.JUDGE).catch(() => null)]);
      if (!J) return end(false, 'fail', 'UNREADABLE', 'Could not read that photo.', lose);
      if (!TEST && EV.BLOCK_REUSED_PHOTOS && pr && await reused(pr.hash)) return end(false, 'fail', 'OLD PHOTO', 'You already used that photo in another event.', lose);
      const p = pointsFor(J.score);
      end(p >= 0, 'done', p >= 0 ? 'SURVIVED' : 'DESTROYED', `${J.score}% match for ${col.name}. ${J.reasons[0] || ''}`, `${p > 0 ? '+' : ''}${p} points when the event closes.`, { score: J.score, reason: J.reasons[0] || '', hash: pr?.hash || '', img: pr?.thumb || '' });
    };
  };

  return {
    async tick() { // called every second by the app; shows the doom banner only while an event is open
      if (busy) return; busy = 1;
      try {
        const me = A.me(); launchT ??= await L(); const now = Date.now();
        if (!settling && [A.yday(), A.day()].some(d => schedule(d).some(e => e.end <= now && e.start >= launchT && !done.has(e.id)))) { settling = 1; this.settle().catch(() => {}).finally(() => settling = 0); } // points are settled the second an event ends
        const e = TEST ? { id: 'test_' + A.uid(), start: 0, end: 1e15 } : schedule(A.day()).find(x => x.start >= launchT && now >= x.start && now < x.end);
        if (!e || !me || me.banned || me.n < A.init || isFree(me, 'ev', A.day()) || A.isCap()) { btn.hidden = true; cur = null; document.body.classList.remove('evlive'); return; }
        if (!cur || cur.id != e.id) { cur = e; joined = TEST ? false : (await getDoc(doc(A.db, 'meta', pid()))).exists(); }
        btn.hidden = joined || !box.hidden; document.body.classList.toggle('evlive', !btn.hidden);
        const lf = document.getElementById('evleft'); if (lf) { const s = Math.max(0, Math.floor((e.end - now) / 1e3)); lf.textContent = TEST ? 'forever' : `${String(s / 60 | 0).padStart(2, 0)}:${String(s % 60).padStart(2, 0)}`; }
        if (!joined && box.hidden && !seen.has(cur.id) && !document.body.classList.contains('lock')) { seen.add(cur.id); intro(true); } // the big splash appears once per event
      } finally { busy = 0; }
    },
    async settle() { // after an event closes, one phone applies the points for everybody
      launchT ??= await L();
      for (const d of [A.yday(), A.day()]) for (const e of schedule(d)) {
        if (e.end > Date.now() || e.start < launchT) continue;
        if (done.has(e.id)) continue; const rd = doc(A.db, 'meta', 'evr_' + e.id); if ((await getDoc(rd)).exists()) { done.add(e.id); continue; }
        if (!await runTransaction(A.db, async t => { if ((await t.get(rd)).exists()) return false; t.set(rd, { done: true }); return true; }).catch(() => false)) { done.add(e.id); continue; }
        const holder = (await getDoc(doc(A.db, 'meta', 'capd_' + d))).data()?.uid ?? (await getDoc(doc(A.db, 'meta', 'cap'))).data()?.uid; // the cap master that day is event-free
        const us = (await getDocs(collection(A.db, 'users'))).docs.filter(x => !x.data().banned && x.data().n >= A.init);
        const ps = new Map((await getDocs(query(collection(A.db, 'meta'), where('eid', '==', e.id)))).docs.map(x => [x.data().uid, x.data()]));
        for (const u of us) { if (isFree(u.data(), 'ev', d) || u.id == holder) continue; const p = ps.get(u.id), pts = !p ? -EV.MISS_POINTS : typeof p.score == 'number' ? pointsFor(p.score) : -EV.LOSE_POINTS; await updateDoc(doc(A.db, 'priv', u.id), { pts: increment(pts), ...A.plg(u.id, `Event ${d}: ${pts > 0 ? '+' : ''}${pts}`) }).catch(() => {}); A.checkBan?.(u.id); }
        A.post(`A doomsday event just closed. ${ps.size} of ${us.length} showed up.`); done.add(e.id); A.refresh?.();
      }
    },
    async gallery() { // saved photos for the Blog tab (only when SHOW_MEMORIES is true)
      if (!EV.SHOW_MEMORIES) return '';
      const ds = (await getDocs(query(collection(A.db, 'meta'), where('ev', '==', 1)))).docs.map(x => x.data()).filter(x => /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(x.img || '')).sort((a, b) => b.t0 - a.t0).slice(0, EV.MEMORIES_SHOWN);
      return ds.length ? `<section class=card><h3>📸 Event memories</h3><div class=evg>${ds.map(x => `<figure><img src="${x.img}" alt=""><figcaption>${A.esc(A.who(x.uid))}<br>${A.esc(x.color)} ${x.score ?? ''}%</figcaption></figure>`).join('')}</div></section>` : '';
    }
  };
}
