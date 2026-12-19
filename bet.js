// ===== DOUBLE OR TROUBLE: THE CURSED COIN =====  Everything you may want to change is in BET below.
// (The look re-uses a few styles from events.js and wheel.js, so keep all three files together.)
import {doc,getDoc,updateDoc,increment} from "./scope.js";

export const BET = {
  MIN_BET: 5,            // smallest bet
  MAX_BET: 30,           // biggest bet 
  WIN_CHANCE: 0.4,       // 0.4 = 40% DOUBLE and 60% TROUBLE
  COOLDOWN_DAYS: 1,      // 1 = one flip per day, 7 = one per week
  HOLD_SECONDS: 1.4,     // how long the player must hold SIGN IN BLOOD before the coin flips
  FLIP_SECONDS: 3.4,     // how long the coin stays in the air
  ANNOUNCE: true,        // Gossip Girl posts who won or lost (never the amount)
  WIN_LINES: ['The coin smiled. Once.', 'Greed paid off. Do not get used to it.', 'Gold in your pocket and blood on the floor.'],
  LOSE_LINES: ['The coin was always a liar.', 'You signed in blood. The coin collected.', 'Everything you bet is gone. Gossip Girl is smiling.']
};
// A win gives you your bet again on top (net +bet). A loss takes the whole bet (net -bet).

let ac; const tone = (f, d = .1, t = 'square', v = .08, f2) => { try { ac ??= new AudioContext(); ac.resume(); const o = ac.createOscillator(), g = ac.createGain(); o.type = t; o.frequency.setValueAtTime(f, ac.currentTime); if (f2) o.frequency.linearRampToValueAtTime(f2, ac.currentTime + d); g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(1e-3, ac.currentTime + d); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch {} };
const buzz = p => navigator.vibrate?.(p);
const bleed = () => { const b = document.createElement('div'); b.id = 'blood'; document.body.append(b); setTimeout(() => b.remove(), 2400); };

export function createBet(A) {
  const tp = new URLSearchParams(location.search), TEST = tp.has('bet'), FORCE = tp.get('bet'); // ?bet = free test flips, ?bet=win or ?bet=lose forces the result
  const st = document.createElement('style');
  st.textContent = `
body.lock #dtbtn{display:none}
#dtbtn{position:fixed;right:12px;bottom:176px;z-index:34;width:60px;height:60px;padding:0;border-radius:50%;border:3px solid #fff3c4;background:radial-gradient(circle at 35% 30%,#fff3c4,#d4a017 55%,#6b4a00);color:#2a1800;font:800 1.15rem 'Playfair Display',serif;box-shadow:0 0 24px #ffb347;animation:dtfloat 2.4s ease-in-out infinite alternate}
#dtbtn.new::before{content:'!';position:absolute;right:-8px;top:-8px;width:22px;height:22px;display:grid;place-items:center;border-radius:50%;background:#ff2a3d;color:#fff;font-size:.9rem;animation:evpulse .6s infinite alternate}
@keyframes dtfloat{to{transform:translateY(-6px) rotate(8deg)}}
#dtbox{z-index:43;background:radial-gradient(circle at 50% 25%,#3a2600,#050001 75%)}
.dtq{position:relative;margin:auto;width:100%;max-width:520px;padding:16px 16px 40px;text-align:center}
.dtodds{display:flex;height:34px;margin:10px 0;border-radius:8px;overflow:hidden;font-size:.8rem;font-weight:700;letter-spacing:.1em}
.dtodds b{display:grid;place-items:center}.dtodds .w{background:linear-gradient(#ffd28a,#b8860b);color:#2a1800}.dtodds .l{background:linear-gradient(#8a0012,#3a0005);color:#fff}
.dtstage{display:grid;place-items:center;height:230px}
.dttoss{perspective:900px}.dttoss.up{animation:dttoss var(--fs) cubic-bezier(.3,.7,.4,1)}
@keyframes dttoss{45%{transform:translateY(-70px) scale(1.4)}}
.dtcoin{position:relative;width:150px;height:150px;transform-style:preserve-3d;transition:transform var(--fs) cubic-bezier(.15,.6,.2,1)}
.dtcoin>div{position:absolute;inset:0;display:grid;place-items:center;border:6px solid #fff3c4;border-radius:50%;font-size:4.5rem;backface-visibility:hidden}
.dtcoin .f{background:radial-gradient(circle at 35% 30%,#fff3c4,#d4a017 60%,#6b4a00);box-shadow:0 0 50px #ffb347}
.dtcoin .b{background:radial-gradient(circle at 35% 30%,#ff6b78,#8a0012 60%,#200);border-color:#ffb0b8;box-shadow:0 0 50px #ff2a3d;transform:rotateX(180deg)}
.dtamt{font:800 4rem/1 'Playfair Display',serif;color:#ffd28a;text-shadow:0 0 24px #ffb347}
#dtr{padding:0;accent-color:#ffd28a}
.dtq.go .dtctl{display:none}
.dthold{position:relative;overflow:hidden;width:100%;min-height:68px;font-size:1.2rem;letter-spacing:.1em;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none}
.dthold::after{content:'';position:absolute;left:0;top:0;bottom:0;width:0;background:rgba(255,210,138,.55);transition:width .2s}
.dthold.on::after{width:100%;transition:width var(--hs) linear}
.dtres{position:absolute;inset:0;z-index:5;display:flex;background:rgba(0,0,0,.95);animation:whin .4s}
.dtres.lose{background:radial-gradient(circle,#3a0000,#000 70%)}.dtres.lose .evq{animation:evshake .4s 3}
.dtres.win .evglitch{color:#ffe2a8;text-shadow:0 0 30px #ffb347}
.dtbig{margin:0;font:800 4.5rem/1 'Playfair Display',serif}.win .dtbig{color:#ffd28a;text-shadow:0 0 30px #ffb347}.lose .dtbig{color:#ff2a3d}
.dtrain{position:absolute;inset:0;overflow:hidden;pointer-events:none}.dtrain span{position:absolute;top:-40px;left:var(--x);font-size:1.8rem;animation:fall var(--d) linear var(--s) infinite}`;
  document.head.append(st);
  const btn = document.createElement('button'), box = document.createElement('div');
  btn.id = 'dtbtn'; btn.hidden = true; btn.textContent = '2×'; btn.setAttribute('aria-label', 'Double or Trouble'); box.id = 'dtbox'; box.className = 'ov'; box.hidden = true; document.body.append(btn, box);
  let flipping = 0;
  const uref = () => doc(A.db, 'users', A.uid());
  const fresh = async () => { Object.assign(A.me(), (await getDoc(uref())).data()); return A.me(); };
  const since = s => (new Date(A.day() + 'T12:00:00') - new Date(s + 'T12:00:00')) / 864e5;
  const ready = me => TEST || !me.dtLast || since(me.dtLast) >= BET.COOLDOWN_DAYS;

  function page() {
    const me = A.me(), max = Math.min(BET.MAX_BET, A.pts() - 1), can = ready(me) && max >= BET.MIN_BET, w = Math.round(BET.WIN_CHANCE * 100), v = Math.min(10, max);
    box.innerHTML = `<div class=evembers></div><div class=dtq><button class="whx evghost" data-x>✕</button><h1 class=evglitch data-t="DOUBLE OR TROUBLE">DOUBLE OR TROUBLE</h1><p class=whtag>The coin does not care about you.</p>
<div class=dtodds><b class=w style="width:${w}%">${w}% DOUBLE</b><b class=l style="width:${100 - w}%">${100 - w}% TROUBLE</b></div>
<div class=dtstage><div class=dttoss><div class=dtcoin><div class=f>👑</div><div class=b>💀</div></div></div></div>
${can ? `<div class=dtctl><div class=dtamt id=dtn>${v}</div><p id=dtsum>Win: +${v} points. Lose: -${v} points.</p><input id=dtr type=range min=${BET.MIN_BET} max=${max} value=${v}><button class="evhuge dthold">HOLD TO SIGN IN BLOOD</button><p><small>One flip every ${BET.COOLDOWN_DAYS == 1 ? 'day' : BET.COOLDOWN_DAYS + ' days'}. No refunds. Biggest bet: ${BET.MAX_BET} points.</small></p></div>`
  : `<p class=whcurse>${!ready(me) ? `The coin is resting. It wakes in ${Math.ceil(BET.COOLDOWN_DAYS - since(me.dtLast))} day(s).` : `You need at least ${BET.MIN_BET + 1} points to bet.`}</p>`}</div>`;
    if (can) bindHold();
  }
  function bindHold() {
    const h = box.querySelector('.dthold'), r = box.querySelector('#dtr'); let ht;
    r.oninput = () => { box.querySelector('#dtn').textContent = r.value; box.querySelector('#dtsum').textContent = `Win: +${r.value} points. Lose: -${r.value} points.`; tone(400 + r.value * 8, .04); };
    const stop = () => { clearTimeout(ht); h.classList.remove('on'); if (!flipping) navigator.vibrate?.(0); };
    h.onpointerdown = e => { e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch {} h.classList.add('on'); h.style.setProperty('--hs', BET.HOLD_SECONDS + 's'); tone(110, BET.HOLD_SECONDS, 'sawtooth', .08, 300); buzz(BET.HOLD_SECONDS * 1000); ht = setTimeout(() => { h.classList.remove('on'); flip(+r.value); }, BET.HOLD_SECONDS * 1000); };
    h.onpointerup = h.onpointercancel = stop; h.oncontextmenu = e => e.preventDefault(); h.ondragstart = e => e.preventDefault();
  }
  async function flip(bet) {
    if (flipping) return; flipping = 1; const me = await fresh();
    if (!ready(me) || bet < BET.MIN_BET || bet > BET.MAX_BET || bet > A.pts() - 1) { flipping = 0; return page(); }
    const win = FORCE === 'win' ? true : FORCE === 'lose' ? false : crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 < BET.WIN_CHANCE;
    if (!TEST) { await updateDoc(uref(), { dtLast: A.day() }); me.dtLast = A.day(); await updateDoc(doc(A.db, 'priv', A.uid()), { pts: increment(win ? bet : -bet), ...A.plg(A.uid(), `Coin flip ${win ? 'won +' : 'lost -'}${bet}`) }); } // saved before the coin moves, so refreshing cannot cancel it
    box.querySelector('.dtq').classList.add('go'); box.querySelector('.whx').hidden = true;
    const coin = box.querySelector('.dtcoin'), toss = box.querySelector('.dttoss'), fs = BET.FLIP_SECONDS;
    coin.style.setProperty('--fs', fs + 's'); toss.style.setProperty('--fs', fs + 's'); toss.classList.add('up'); void coin.offsetWidth;
    coin.style.transform = `rotateX(${360 * (6 + Math.floor(Math.random() * 3)) + (win ? 0 : 180)}deg)`;
    tone(200, .5, 'sawtooth', .1, 700); buzz(80);
    for (let i = 1; i <= 16; i++) setTimeout(() => { tone(1200 - i * 40, .06, 'triangle', .1); buzz(10); }, fs * 1000 * Math.pow(i / 16, 1.8));
    await new Promise(r => setTimeout(r, fs * 1000 + 400));
    flipping = 0; result(win, bet); if (!TEST) { A.refresh(); if (BET.ANNOUNCE) A.post(win ? `${A.who(A.uid())} bet on the cursed coin and DOUBLED it.` : `${A.who(A.uid())} bet on the cursed coin and lost everything they put down.`); }
  }
  function result(win, bet) {
    const el = document.createElement('div'), L = win ? BET.WIN_LINES : BET.LOSE_LINES, line = L[Math.floor(Math.random() * L.length)], T = win ? 'DOUBLED' : 'TROUBLE'; el.className = 'dtres ' + (win ? 'win' : 'lose');
    if (win) { [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, .25, 'triangle', .12), i * 110)); buzz([80, 40, 80, 40, 200]); }
    else { bleed(); tone(60, 1.4, 'sawtooth', .3, 30); buzz([300, 100, 600]); }
    el.innerHTML = `<div class=evembers></div>${win ? `<div class=dtrain>${Array.from({ length: 26 }, () => `<span style="--x:${Math.random() * 95}%;--d:${2.5 + Math.random() * 2.5}s;--s:-${Math.random() * 4}s;--r:${Math.random() * 80 - 40 | 0}deg;--h:${innerHeight}">🪙</span>`).join('')}</div>` : ''}<div class=evq><div class=evskull>${win ? '👑' : '💀'}</div><h1 class=evglitch data-t="${T}">${T}</h1><p class=dtbig>${win ? '+' : '-'}${bet}</p><p>${line}</p><p>${TEST ? 'TEST FLIP: nothing changed.' : ''}</p><button class=evhuge data-r>${win ? 'TAKE THE GOLD' : 'ACCEPT THE LOSS'}</button></div>`;
    box.append(el);
  }
  btn.onclick = async () => { box.hidden = false; document.body.classList.add('lock'); await fresh(); page(); };
  box.onclick = e => { const t = e.target.closest('button'); if (!t) return; if ('x' in t.dataset && !flipping) { box.hidden = true; box.innerHTML = ''; document.body.classList.remove('lock'); } if ('r' in t.dataset) { box.querySelector('.dtres')?.remove(); page(); } };
  return { tick() { const me = A.me(); btn.hidden = !me || me.banned || me.n < A.init; btn.classList.toggle('new', !btn.hidden && ready(me) && A.pts() - 1 >= BET.MIN_BET); } };
}
