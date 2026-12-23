// ===== REVIVAL: THE WISH COURT =====  A dead player asks to return. Every living player gives a wish.
// The dead player accepts or rejects each wish (a rejection comes with a message), does it, and the wisher confirms.
// When every living player has confirmed, the dead player is back.
import {doc,getDocs,setDoc,updateDoc,collection,query,where,runTransaction,onSnapshot} from "./scope.js";
export const REVIVE = { POINTS: 100 }; // points a revived player comes back with (the same as the start of the journey)
const rq = d => 'rvq_' + d, rp = (d, b) => `rvp_${d}_${b}`;

export function createRevival(A) {
  let docs = [], rejecting = null, n = 0;
  const st = document.createElement('style');
  st.textContent = `body.lock #rvbtn{display:none}
#rvbtn{position:fixed;left:12px;bottom:104px;z-index:34;width:60px;height:60px;padding:0;font-size:1.7rem;border-radius:50%;border:3px solid #ff2a3d;background:radial-gradient(#500,#100);box-shadow:0 0 24px #ff2a3d;animation:dtfloat 2.4s ease-in-out infinite alternate}
#rvbtn.new::before{content:'!';position:absolute;right:-8px;top:-8px;width:22px;height:22px;display:grid;place-items:center;border-radius:50%;background:#ffd28a;color:#000;font-weight:700;font-size:.9rem}
#rvbox{z-index:44;background:radial-gradient(circle at 50% 30%,#2a0008,#050001 78%)}#rvj{max-width:480px;margin:14px auto;text-align:left}#rvj button{margin:4px 4px 4px 0}`;
  document.head.append(st);
  const btn = document.createElement('button'), box = document.createElement('div');
  btn.id = 'rvbtn'; btn.textContent = '💀'; btn.hidden = true; btn.setAttribute('aria-label', 'Wish court'); box.id = 'rvbox'; box.className = 'ov'; box.hidden = true; document.body.append(btn, box);
  const ref = id => doc(A.db, 'meta', id), find = id => docs.find(x => x.id == id), pair = (d, b) => find(rp(d, b)), me = () => A.uid();

  function deadHTML() { // what the dead player sees inside the coffin screen
    const q = find(rq(me()));
    if (!q || !q.open) return `<p>The dead can come back. Every living player will give you a wish, and you must complete them all.</p><button class=evhuge data-ask>ASK FOR REVIEW</button>`;
    const w = A.roster().filter(u => !u.banned && u.id != me()), done = w.filter(u => pair(me(), u.id)?.st == 'done').length;
    return `<h3>The wish court: ${done} of ${w.length} done</h3>` + w.map(u => {
      const p = pair(me(), u.id), nm = A.esc(A.name(u.ch)), W = A.esc(p?.wish || '');
      if (!p) return `<p>${nm} has not given a wish yet…</p>`;
      if (p.st == 'wish') return rejecting == u.id ? `<p>${nm} wished: "${W}"</p><textarea id=rvm placeholder="Convince ${nm}: why is this too hard? Ask for another wish."></textarea><button data-rs=${u.id}>SEND</button><button class=evghost data-rc>Cancel</button>` : `<p>${nm} wishes: "${W}"</p><button data-ac=${u.id}>ACCEPT</button><button class=evghost data-rj=${u.id}>REJECT</button>`;
      if (p.st == 'rejected') return `<p>${nm}: you rejected it. Waiting for a new wish.</p>`;
      if (p.st == 'accepted') return `<p>${nm}: do this: "${W}"</p><button data-dn=${u.id}>I DID IT</button>`;
      if (p.st == 'claimed') return `<p>${nm}: waiting for them to confirm…</p>`;
      return `<p>✅ ${nm}: done</p>`;
    }).join('');
  }
  function wisherHTML(open) { // what living players see: one card per dead player asking to return
    return open.map(q => {
      const p = pair(q.dead, me()), nm = A.esc(A.who(q.dead)), W = A.esc(p?.wish || '');
      const body = !p || p.st == 'rejected' ? `${p ? `<p>They said: "${A.esc(p.msg || '')}"</p>` : ''}<textarea id=wsh_${q.dead} placeholder="Their wish: something they must do"></textarea><button data-wish=${q.dead}>SEND WISH</button>`
        : p.st == 'wish' ? `<p>Your wish: "${W}". Waiting for their answer.</p>` : p.st == 'accepted' ? `<p>They accepted: "${W}". Waiting for them to do it.</p>`
        : p.st == 'claimed' ? `<p>They say it is done: "${W}"</p><button data-ok=${q.dead}>YES, DONE</button><button class=evghost data-no=${q.dead}>NOT DONE</button>` : '<p>✅ Done</p>';
      return `<section class=card style="text-align:left"><h3>☠ ${nm} wants to come back</h3>${body}</section>`;
    }).join('') || '<p>Nobody is asking.</p>';
  }
  function paint() {
    const m = A.me(); if (!m) return;
    const open = docs.filter(q => q.kind == 'q' && q.open && q.dead != me()), j = document.getElementById('rvj');
    if (m.banned && j && !j.contains(document.activeElement)) j.innerHTML = deadHTML();
    btn.hidden = m.banned || !open.length;
    btn.classList.toggle('new', open.some(q => { const p = pair(q.dead, me()); return !p || p.st == 'rejected' || p.st == 'claimed'; }));
    if (!box.hidden && !box.contains(document.activeElement)) box.innerHTML = `<div class=evembers></div><div class=whq><button class="whx evghost" data-cl>✕</button><h2 class=evglitch data-t="WISH COURT">WISH COURT</h2>${wisherHTML(open)}</div>`;
  }
  async function revive(d) { // exactly one phone gets to do this
    const ok = await runTransaction(A.db, async t => { const s = await t.get(ref(rq(d))); if (!s.exists() || !s.data().open) return false; t.update(ref(rq(d)), { open: false }); return true; }).catch(() => false);
    if (!ok) return;
    await updateDoc(doc(A.db, 'users', d), { banned: false }); await updateDoc(doc(A.db, 'priv', d), { pts: REVIVE.POINTS, last: Date.now(), ...A.plg(d, `Came back from the dead: +${REVIVE.POINTS}`) });
    A.post(`${A.who(d)} completed every wish and is back from the dead.`);
  }
  let un = null; // live: everything updates the moment anyone presses a button
  const check = async () => { for (const q of docs.filter(x => x.kind == 'q' && x.open)) { const alive = A.roster().filter(u => !u.banned && u.id != q.dead); if (alive.length && alive.every(u => pair(q.dead, u.id)?.st == 'done')) await revive(q.dead); } };
  function listen() { if (un) return; un = onSnapshot(query(collection(A.db, 'meta'), where('rv', '==', 1)), s => { docs = s.docs.map(x => ({ id: x.id, ...x.data() })); paint(); check().catch(() => {}); }); }
  async function refresh() { listen(); paint(); }
  btn.onclick = () => { box.hidden = false; document.body.classList.add('lock'); paint(); };
  document.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset, id = me(), set = (dead, by, v) => updateDoc(ref(rp(dead, by)), v);
    if ('cl' in d) { box.hidden = true; box.innerHTML = ''; document.body.classList.remove('lock'); return; }
    if ('ask' in d) { await setDoc(ref(rq(id)), { rv: 1, kind: 'q', dead: id, open: true, t: Date.now() }); A.post(`${A.who(id)} is begging to come back from the dead.`); }
    else if (d.ac) await set(id, d.ac, { st: 'accepted' });
    else if (d.rj) rejecting = d.rj;
    else if ('rc' in d) rejecting = null;
    else if (d.rs) { const m = (document.getElementById('rvm')?.value || '').trim(); if (m.length < 3) return A.gg('Write something convincing first.'); await set(id, d.rs, { st: 'rejected', msg: m }); rejecting = null; }
    else if (d.dn) await set(id, d.dn, { st: 'claimed' });
    else if (d.wish) { const w = (document.getElementById('wsh_' + d.wish)?.value || '').trim(); if (w.length < 3) return A.gg('Write the wish first.'); await setDoc(ref(rp(d.wish, id)), { rv: 1, kind: 'p', dead: d.wish, by: id, st: 'wish', wish: w, round: (pair(d.wish, id)?.round || 0) + 1, t: Date.now() }); }
    else if (d.ok) await set(d.ok, id, { st: 'done' });
    else if (d.no) await set(d.no, id, { st: 'accepted' });
    else return;
    paint();
  });
  return { refresh, tick() { listen(); } };
}
