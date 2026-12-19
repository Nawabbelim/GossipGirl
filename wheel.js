// ===== WHEEL OF DOOM =====  One spin per player per day. Add, remove or edit wheel items in WHEEL.ITEMS below.
// (The look re-uses a few styles from events.js, so keep both files together.)
import {doc,getDoc,getDocs,updateDoc,query,collection,where,onSnapshot,increment,runTransaction} from "./scope.js";

export const WHEEL = {
  SPIN_SECONDS: 6,                 // how long the wheel spins
  CAP_POINTS_NOW: 8,               // points the Crown prize pays right away (keep equal to CAP_BONUS in app.js)
  CAP_LOSER_POINTS: 12,            // the game winner who loses the cap to a wheel winner gets this many points instead
  DOOM_LINES: [                    // the doom curse speech, shown line by line
    'THE WHEEL HAS SPOKEN.', 'YOU CHOSE TO RISK IT ALL.', 'THIS WAS DO OR DIE. AND YOU JUST DIED.',
    'FOR SEVEN DAYS THE CROWN WILL NEVER TOUCH YOUR HEAD.', 'NO MERCY. NO MATTER HOW HIGH YOU CLIMB.'
  ],
  // type: points | spy | punish | cap | eventFree | secretFree | doom.  weight: bigger = lands more often (1 = normal, 0.5 = half as often).
  // value = points. days = how many days (powers start tomorrow). {value} and {days} are filled into text.
  ITEMS: [
    { type: 'spy',        icon: '👁',  label: 'SPY',       color: '#4a1060', weight: 1,   days: 1,   title: 'THE ALL-SEEING EYE', text: 'Tomorrow you see every secret the moment it is whispered, and exactly who whispered it.' },
    { type: 'punish',     icon: '🔪', label: 'PUNISH',    color: '#7a0010', weight: 1,   value: 10,  title: 'BLOOD DEBT',         text: 'Pick any player. They lose {value} points. Use it whenever you want.' },
    { type: 'cap',        icon: '👑', label: 'CAP',       color: '#9a7200', weight: 1,   value: 12,  title: 'THE CROWN IS YOURS', text: 'You can take tomorrow\'s cap, and the game winner only gets {value} points.' },
    { type: 'eventFree',  icon: '🛡', label: 'NO EVENTS', color: '#0e4a5a', weight: 1,   days: 1,   title: 'SAFE HOUSE',         text: 'No doomsday events for you for {days} day(s), starting tomorrow.' },
    { type: 'secretFree', icon: '🤫', label: 'NO SECRETS',color: '#2a3a6a', weight: 1,   days: 3,   title: 'SILENCE BOUGHT',     text: 'No secret deadlines for {days} days, starting tomorrow.' },
    { type: 'points',     icon: '💰', label: '+10',       color: '#1f5d34', weight: 1,   value: 10,  title: 'BLOOD MONEY',        text: 'You gain {value} points.' },
    { type: 'points',     icon: '🩹', label: '+5',        color: '#2b6b3c', weight: 1,   value: 5,   title: 'SMALL MERCY',        text: 'You gain {value} points.' },
    { type: 'points',     icon: '💎', label: '+15',       color: '#17703a', weight: 1,   value: 15,  title: 'JACKPOT',            text: 'You gain {value} points.' },
    { type: 'points',     icon: '🩸', label: '-18',       color: '#3a0005', weight: 0.7, value: -18, title: 'THE WHEEL BITES',    text: 'You lose {value} points.' },
    { type: 'points',     icon: '🗡', label: '-11',       color: '#5a0008', weight: 1,   value: -11, title: 'A DEEP CUT',         text: 'You lose {value} points.' },
    { type: 'points',     icon: '⚡', label: '-8',        color: '#6a0a12', weight: 1,   value: -8,  title: 'A SCRATCH',          text: 'You lose {value} points.' },
    { type: 'doom',       icon: '☠',  label: 'DOOM',      color: '#000000', weight: 0.5, days: 7,   title: 'DOOM CURSE',         text: '' }
  ]
};

const addDays = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA');
export const isFree = (u, k, d) => { const r = u?.fx?.[k]; return !!r && d >= r[0] && d <= r[1]; };   // k: spy | ev | sec
export const isCursed = (u, d) => !!u?.curse && d <= u.curse;

let ac; const tone = (f, d = .1, t = 'square', v = .08, f2) => { try { ac ??= new AudioContext(); ac.resume(); const o = ac.createOscillator(), g = ac.createGain(); o.type = t; o.frequency.setValueAtTime(f, ac.currentTime); if (f2) o.frequency.linearRampToValueAtTime(f2, ac.currentTime + d); g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(1e-3, ac.currentTime + d); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch {} };
const buzz = p => navigator.vibrate?.(p);
const sfx = {
  tick: () => { tone(650, .04); buzz(8); },
  good: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, .25, 'triangle', .12), i * 120)); buzz([80, 40, 80, 40, 200]); },
  bad: () => { tone(180, .7, 'sawtooth', .18, 60); buzz([200, 80, 200]); },
  doom: () => { tone(55, 1.6, 'sawtooth', .3, 30); [0, 500, 1000].forEach(t => setTimeout(() => tone(300, .4, 'sawtooth', .15, 150), t)); buzz([400, 100, 400, 100, 1200]); }
};
const bleed = () => { const b = document.createElement('div'); b.id = 'blood'; document.body.append(b); setTimeout(() => b.remove(), 2400); };
const N = WHEEL.ITEMS.length;
const pickIndex = force => { if (force !== null && force !== '' && +force < N) return +force; const T = WHEEL.ITEMS.reduce((s, i) => s + (i.weight ?? 1), 0); let r = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * T; const k = WHEEL.ITEMS.findIndex(i => (r -= (i.weight ?? 1)) < 0); return k < 0 ? 0 : k; };

function drawWheel(cv) {
  const x = cv.getContext('2d'), R = cv.width / 2, seg = 2 * Math.PI / N;
  WHEEL.ITEMS.forEach((it, i) => {
    const a = i * seg - Math.PI / 2;
    x.beginPath(); x.moveTo(R, R); x.arc(R, R, R - 8, a, a + seg); x.closePath(); x.fillStyle = it.color; x.fill(); x.lineWidth = 4; x.strokeStyle = '#000'; x.stroke();
    x.save(); x.translate(R, R); x.rotate(a + seg / 2); x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillStyle = it.type == 'doom' ? '#ff2a3d' : '#fff'; x.font = `bold ${R * .09}px "Special Elite",monospace`; x.fillText(`${it.label}  ${it.icon}`, R - 30, 0); x.restore();
  });
  x.beginPath(); x.arc(R, R, R - 6, 0, 7); x.lineWidth = 8; x.strokeStyle = '#ffd28a'; x.stroke();
}

export function createWheel(A) {
  const tp = new URLSearchParams(location.search), TEST = tp.has('wheel'), FORCE = tp.get('wheel'); // ?wheel = unlimited test spins that change nothing, ?wheel=11 forces item number 11
  const st = document.createElement('style');
  st.textContent = `
#toast{z-index:60}body.lock #whbtn{display:none}
#whbtn{position:fixed;right:12px;bottom:104px;z-index:34;width:60px;height:60px;padding:0;border-radius:50%;border:3px solid #ffd28a;background:#000;box-shadow:0 0 24px #ff2a3d}
#whbtn i{position:absolute;inset:2px;border-radius:50%;background:repeating-conic-gradient(#9a0014 0 30deg,#1a0004 30deg 60deg);animation:whspin 5s linear infinite}
#whbtn::after{content:'☠';position:absolute;inset:0;display:grid;place-items:center;font-size:1.3rem;text-shadow:0 0 8px #000}
#whbtn.new::before{content:'!';position:absolute;right:-8px;top:-8px;z-index:2;width:22px;height:22px;display:grid;place-items:center;border-radius:50%;background:#ffd28a;color:#000;font-weight:700;animation:evpulse .6s infinite alternate}
@keyframes whspin{to{transform:rotate(360deg)}}
#whbox{z-index:42;background:radial-gradient(circle at 50% 30%,#4a0008,#050001 78%)}
.whq{position:relative;margin:auto;width:100%;max-width:520px;padding:16px 16px 40px;text-align:center}
.whx{position:absolute;right:10px;top:10px;min-height:40px;padding:.3em .9em;z-index:3}
.whtag{color:#ff8a94;font-size:.8rem;letter-spacing:.3em;text-transform:uppercase}
.whcurse{color:#ff2a3d;font-weight:700;animation:flick 2s infinite}
.whwrap{position:relative;width:min(88vw,340px);margin:20px auto}
.whwrap canvas{display:block;width:100%;border-radius:50%;box-shadow:0 0 0 6px #2a0005,0 0 0 9px #ffd28a,0 0 60px #ff2a3d}
.whpointer{position:absolute;left:50%;top:-18px;z-index:2;font-size:2.2rem;color:#ffd28a;filter:drop-shadow(0 0 8px #ff2a3d);transform:translateX(-50%);transition:transform .05s}
.whpointer.tk{transform:translateX(-50%) rotate(-16deg)}
.whhub{position:absolute;left:50%;top:50%;z-index:2;width:22%;aspect-ratio:1;display:grid;place-items:center;border-radius:50%;border:3px solid #ffd28a;background:radial-gradient(#500,#100);font-size:1.8rem;transform:translate(-50%,-50%)}
.whpow{margin:.7em 0}.whpow button{min-height:40px;margin-left:6px}
.whres{position:absolute;inset:0;z-index:5;display:flex;background:rgba(0,0,0,.95);animation:whin .4s}
@keyframes whin{from{opacity:0;transform:scale(1.1)}}
.whres.good .evglitch{color:#ffe2a8;text-shadow:0 0 30px #ffb347}
.whres.doom{background:radial-gradient(circle,#3a0000,#000 70%);animation:whdoom 1.4s ease-in-out infinite alternate}
@keyframes whdoom{to{background:radial-gradient(circle,#7a0000,#000 70%)}}
.whres.doom .evq{animation:evshake .4s infinite}
.whline{margin:.5em 0;opacity:0;font:italic 700 1.25rem 'Playfair Display',serif;color:#ff2a3d;text-shadow:0 0 14px #000;animation:whfade .8s forwards}
@keyframes whfade{to{opacity:1}}`;
  document.head.append(st);
  const btn = document.createElement('button'), box = document.createElement('div');
  btn.id = 'whbtn'; btn.hidden = true; btn.setAttribute('aria-label', 'Wheel of Doom'); btn.innerHTML = '<i></i>'; box.id = 'whbox'; box.className = 'ov'; box.hidden = true; document.body.append(btn, box);
  let spinning = 0, unsub = null;
  const uref = () => doc(A.db, 'users', A.uid()), today = () => A.day();
  const fresh = async () => { Object.assign(A.me(), (await getDoc(uref())).data()); return A.me(); };

  function powers() {
    const me = A.me(), d = today(), row = (ic, tx, b = '') => `<p class=whpow>${ic} ${tx} ${b}</p>`,
      span = k => { const r = me.fx?.[k]; return !r || r[1] < d ? '' : isFree(me, k, d) ? `active until ${r[1]}` : `starts ${r[0]}, until ${r[1]}`; };
    const rows = [
      span('spy') && row('👁', `Spy power: ${span('spy')}`, isFree(me, 'spy', d) ? '<button data-spy>OPEN LIVE SPY</button>' : ''),
      me.pun > 0 && row('🔪', `Punishments left: ${me.pun}`, '<button data-pun>PUNISH SOMEONE</button>'),
      span('ev') && row('🛡', `No events: ${span('ev')}`), span('sec') && row('🤫', `No secret deadlines: ${span('sec')}`),
      me.capFor >= d && row('👑', `You will be cap master on ${me.capFor}`), isCursed(me, d) && row('☠', `Doom curse: no cap until ${me.curse}`)
    ].filter(Boolean).join('');
    return `<section class=card style="text-align:left"><h3>Your powers</h3>${rows || '<p>No powers yet. Spin the wheel.</p>'}</section>`;
  }
  function page(msg = '') {
    const me = A.me(), d = today(), spun = me.ws == d && !TEST;
    box.innerHTML = `<div class=evembers></div><div class=whq><button class="whx evghost" data-x>✕</button><h1 class=evglitch data-t="WHEEL OF DOOM">WHEEL OF DOOM</h1><p class=whtag>Risk it all. Do or die.</p>${isCursed(me, d) ? `<p class=whcurse>☠ CURSED until ${me.curse}. The crown rejects you.</p>` : ''}<div class=whwrap><div class=whpointer>▼</div><canvas id=whc width=720 height=720></canvas><div class=whhub>☠</div></div><button class=evhuge data-go ${spun ? 'disabled' : ''}>${spun ? 'COME BACK TOMORROW' : 'SPIN THE WHEEL'}</button><p>${msg || (spun ? 'One spin a day. You already took your chance.' : TEST ? 'TEST MODE: nothing you win is real.' : 'One spin a day. Whatever it gives, you keep.')}</p>${powers()}</div>`;
    drawWheel(box.querySelector('#whc'));
  }
  async function apply(it) { // writes the prize to the database
    const u = uref(), from = addDays(1);
    if (it.type == 'points') { await updateDoc(doc(A.db, 'priv', A.uid()), { pts: increment(it.value), ...A.plg(A.uid(), 'Wheel prize: ' + (it.value > 0 ? '+' : '') + it.value) }); return { kind: it.value > 0 ? 'good' : 'bad' }; }
    if (it.type == 'spy' || it.type == 'eventFree' || it.type == 'secretFree') { await updateDoc(u, { ['fx.' + { spy: 'spy', eventFree: 'ev', secretFree: 'sec' }[it.type]]: [from, addDays(it.days)] }); return { kind: 'good' }; }
    if (it.type == 'punish') { await updateDoc(u, { pun: increment(1) }); return { kind: 'good' }; }
    if (it.type == 'doom') {
      const stacked = isCursed(A.me(), today()), end = stacked ? A.me().curse : addDays(it.days); // the curse never stacks: it still ends 7 days after it first landed
      if (!stacked) await updateDoc(u, { curse: end });
      const live = (await getDocs(collection(A.db, 'users'))).docs.filter(x => !x.data().banned);
      if (live.length && live.every(x => x.id == A.uid() || isCursed(x.data(), today()))) { await Promise.all(live.map(x => updateDoc(doc(A.db, 'users', x.id), { curse: '' }))); A.post('Everyone is cursed now, so the doom lifts for all of them.'); return { kind: 'doom' }; }
      A.post(`${A.who(A.uid())} spun the wheel and drew the DOOM CURSE. No crown until ${end}.`); return { kind: 'doom' };
    }
    if (it.type == 'cap') {
      if (isCursed(A.me(), from)) return { kind: 'bad', extra: 'You are cursed. The crown refuses you, and so does everything that comes with it.' }; // cursed players get nothing from the crown
      const ref = doc(A.db, 'meta', 'wc_' + today());
      const got = !isCursed(A.me(), from) && await runTransaction(A.db, async t => { if ((await t.get(ref)).exists()) return false; t.set(ref, { uid: A.uid(), t: Date.now() }); return true; });
      if (got) { await updateDoc(u, { capFor: from }); await updateDoc(doc(A.db, 'priv', A.uid()), { pts: increment(WHEEL.CAP_POINTS_NOW), ...A.plg(A.uid(), 'Won the crown on the wheel: +' + WHEEL.CAP_POINTS_NOW) }); A.post('The wheel has picked tomorrow\'s cap master. The game no longer matters.'); return { kind: 'good', extra: `You will be cap master tomorrow, whatever the game says. +${WHEEL.CAP_POINTS_NOW} points paid now.` }; }
      await updateDoc(doc(A.db, 'priv', A.uid()), { pts: increment(it.value), ...A.plg(A.uid(), 'Wheel prize: ' + (it.value > 0 ? '+' : '') + it.value) }); return { kind: 'good', extra: `The crown is taken or you are cursed, so you get ${it.value} points instead.` };
    }
  }
  async function spin() {
    if (spinning) return; const me = await fresh(), d = today(); if (me.ws == d && !TEST) return page();
    spinning = 1; box.querySelector('[data-go]').disabled = true; box.querySelector('.whx').hidden = true;
    if (!TEST) { await updateDoc(uref(), { ws: d }); me.ws = d; }
    const k = pickIndex(FORCE), it = WHEEL.ITEMS[k], seg = 360 / N;
    const out = TEST ? { kind: it.type == 'doom' ? 'doom' : it.type == 'points' && it.value < 0 ? 'bad' : 'good', extra: 'TEST SPIN: nothing was changed.' } : await apply(it).catch(e => ({ kind: 'bad', extra: 'The wheel glitched: ' + e.message }));
    const jit = (Math.random() - .5) * seg * .7, tot = 360 * (5 + Math.floor(Math.random() * 3)) + (((360 - ((k + .5) * seg + jit)) % 360) + 360) % 360;
    const cv = box.querySelector('#whc'), ptr = box.querySelector('.whpointer'), dur = WHEEL.SPIN_SECONDS * 1000, t0 = performance.now(); let last = -1;
    await new Promise(res => { const f = now => { const t = Math.min(1, (now - t0) / dur), a = tot * (1 - Math.pow(1 - t, 4)); cv.style.transform = `rotate(${a}deg)`; const s = Math.floor((((-a) % 360) + 360) % 360 / seg); if (s !== last) { last = s; sfx.tick(); ptr.classList.add('tk'); setTimeout(() => ptr.classList.remove('tk'), 60); } t < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
    spinning = 0; result(it, out); if (!TEST) A.refresh();
  }
  function result(it, out) {
    const kind = it.type == 'doom' ? 'doom' : out.kind, el = document.createElement('div'); el.className = 'whres ' + kind; sfx[kind == 'doom' ? 'doom' : kind == 'good' ? 'good' : 'bad']();
    const text = (it.text || '').replace('{value}', Math.abs(it.value ?? 0)).replace('{days}', it.days ?? '');
    if (kind == 'doom') {
      bleed(); el.innerHTML = `<div class=evembers></div><div class=evq><div class=evskull>☠️</div><h1 class=evglitch data-t="${it.title}">${it.title}</h1><div id=whlines></div><button class=evhuge data-r>ACCEPT YOUR FATE</button></div>`;
      WHEEL.DOOM_LINES.forEach((t, i) => setTimeout(() => { const p = document.createElement('p'); p.className = 'whline'; p.textContent = t; el.querySelector('#whlines')?.append(p); tone(70, .5, 'sawtooth', .2, 40); buzz(120); }, 800 + i * 1300));
    } else el.innerHTML = `<div class=evembers></div><div class=evq><div class=evskull>${it.icon}</div><h1 class=evglitch data-t="${it.title}">${it.title}</h1><p>${text} ${out.extra || ''}</p><button class=evhuge data-r>${kind == 'good' ? 'CLAIM IT' : 'TAKE THE HIT'}</button></div>`;
    box.append(el);
  }
  function spy() { // live feed of every secret posted today, with the author
    box.innerHTML = `<div class=evembers></div><div class=whq><button class="whx evghost" data-back>← Back</button><h2 class=evglitch data-t="LIVE SPY">LIVE SPY</h2><p class=whtag>Every secret, the moment it is whispered. With names.</p><div id=spylist></div></div>`;
    const t0 = new Date(today() + 'T00:00:00').getTime(); let n = -1;
    unsub = onSnapshot(query(collection(A.db, 'secrets'), where('t', '>=', t0)), s => {
      const l = s.docs.map(d => d.data()).sort((a, b) => b.t - a.t); if (n >= 0 && l.length > n) { tone(300, .4, 'sawtooth', .12, 500); buzz(60); } n = l.length;
      const el = box.querySelector('#spylist'); if (el) el.innerHTML = l.map(x => `<section class=card style="text-align:left"><b>🕵 ${A.esc(A.who(x.by))}</b> ${x.about ? 'about ' + A.esc(A.name(x.about)) : ''}<br>${A.esc(x.text)} <small>${new Date(x.t).toLocaleTimeString()}</small></section>`).join('') || '<p>Nothing whispered yet. Wait for it.</p>';
    });
  }
  const PV = () => WHEEL.ITEMS.find(i => i.type == 'punish')?.value ?? 10;
  const punishUI = () => { box.innerHTML = `<div class=evembers></div><div class=whq><button class="whx evghost" data-back>← Back</button><h2 class=evglitch data-t="PUNISH">PUNISH</h2><p class=whtag>Choose who loses ${PV()} points. This cannot be undone.</p>${A.roster().filter(u => u.id != A.uid() && !u.banned).map(u => `<button class=evhuge data-pu=${u.id}>🔪 ${A.esc(A.name(u.ch))}</button>`).join('')}</div>`; };
  async function punish(id) {
    const me = await fresh(); if (!(me.pun > 0)) return page();
    await updateDoc(uref(), { pun: increment(-1) }); await updateDoc(doc(A.db, 'priv', id), { pts: increment(-PV()), ...A.plg(id, 'Punished with a wheel power: -' + PV()) }); A.checkBan?.(id);
    sfx.bad(); A.post(`Someone just used the wheel to punish ${A.who(id)}. ${PV()} points gone.`); A.gg(`${A.who(id)} lost ${PV()} points.`); await fresh(); page(`Done. ${A.who(id)} will feel it.`);
  }
  btn.onclick = async () => { box.hidden = false; document.body.classList.add('lock'); await fresh(); page(); };
  box.onclick = e => {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
    if ('x' in d && !spinning) { unsub?.(); unsub = null; box.hidden = true; box.innerHTML = ''; document.body.classList.remove('lock'); }
    if ('go' in d) spin(); if ('r' in d) { box.querySelector('.whres')?.remove(); page(); }
    if ('spy' in d) spy(); if ('pun' in d) punishUI(); if (d.pu) punish(d.pu); if ('back' in d) { unsub?.(); unsub = null; page(); }
  };
  return { tick() { const me = A.me(); btn.hidden = !me || me.banned || me.n < A.init; btn.classList.toggle('new', !btn.hidden && me.ws != today()); } };
}
