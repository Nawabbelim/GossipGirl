import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  collection,
  getDocs,
  query,
  where,
  increment,
  runTransaction,
} from "./scope.js";
import { cfg } from "./firebase-config.js";
import mini from "./minigame.js";
import { createEvents } from "./events.js";
import { createWheel, WHEEL, isFree, isCursed } from "./wheel.js";
import { createBet } from "./bet.js";
import { createRevival } from "./revival.js";
import { setGroup } from "./scope.js";

const CH = [
  ["Blair Waldorf", "blair"],
  ["Serena van der Woodsen", "serena"],
  ["Chuck Bass", "chuck"],
  ["Nate Archibald", "nate"],
  ["Dan Humphrey", "dan"],
  ["Jenny Humphrey", "jenny"],
  ["Georgina Sparks", "georgina"],
  ["Vanessa Abrams", "vanessa"],
  ["Lily van der Woodsen", "lily"],
  ["Eric van der Woodsen", "eric"],
  ["Rufus Humphrey", "rufus"],
  ["Dorota Kishlovsky", "dorota"],
];
const H5 = 1.8e7,
  INIT = 3,
  RAIN_SPEED = 1.6,
  GIFT_POOL = 12,
  CAP_BONUS = 8,
  NOVOTE = 3,
  GRACE = 12e4,
  MISS = 5,
  REJECT = 15,
  FORCE = /rain/.test(location.search),
  $ = (s) => document.querySelector(s);
const due = (f) => {
  let t = f,
    r = H5;
  for (let i = 0; i < 9; i++) {
    const d = new Date(t),
      a = new Date(d).setHours(8, 0, 0, 0),
      e = new Date(d).setHours(23, 0, 0, 0);
    if (t < a) t = a;
    if (t >= e) {
      t = a + 864e5;
      continue;
    }
    if (r <= e - t) return t + r;
    r -= e - t;
    t = a + 864e5;
  }
  return t;
};
const day = () => new Date().toLocaleDateString("en-CA"),
  yday = () => new Date(Date.now() - 864e5).toLocaleDateString("en-CA");
const mins = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  },
  inRain = () => FORCE || (mins() >= 1320 && mins() < 1335);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`),
  name = (id) => (CH.find((c) => c[1] == id) || ["Someone"])[0];
const av = (id, dead) =>
  `<div class="av ${dead ? "dead" : ""}" title="${name(id)}"><b>${name(id)[0]}</b><img src="img/${id}.jpg" alt="" onerror="this.remove()"></div>`;
const CAP = (z) =>
  `<svg class=capsvg width=${z} height=${z} viewBox="0 0 64 64"><ellipse cx=32 cy=47 rx=29 ry=8 fill="#0a0a0a" stroke="#ff2a3d" stroke-width=2 /><path d="M13 46C12 14 52 14 51 46Z" fill="#161012" stroke="#ff2a3d" stroke-width=2 /><path d="M13.5 39Q32 48 50.5 39L51 46Q32 55 13 46Z" fill="#c1121f" /><path d="M22 29Q32 19 42 29Q32 38 22 29Z" fill="#000" stroke="#ff6b78" stroke-width=1.5 /><circle cx=32 cy=29 r=3.5 fill="#ff2a3d" /><path d="M5 18l5 5M59 18l-5 5M32 5v7" stroke="#ff6b78" stroke-width=2 stroke-linecap=round /></svg>`;
const SN = [
  "I see everything, darling.",
  "Careful. The walls have ears, and I own the walls.",
  "Your secrets are already mine.",
  "Loyalty is a currency. You're spending it badly.",
  "Don't make me tell them what you did.",
];

let ac;
const snd = (f, t = "sine", d = 0.15, v = 0.08) => {
  try {
    ac ??= new AudioContext();
    ac.resume();
    const o = ac.createOscillator(),
      g = ac.createGain();
    o.type = t;
    o.frequency.value = f;
    g.gain.setValueAtTime(v, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(1e-3, ac.currentTime + d);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + d);
  } catch {}
};
const rainSnd = () => {
  try {
    ac ??= new AudioContext();
    const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      g = ac.createGain();
    s.buffer = b;
    s.loop = true;
    f.type = "highpass";
    f.frequency.value = 1800;
    g.gain.value = 0.05;
    s.connect(f).connect(g).connect(ac.destination);
    s.start();
    return () => s.stop();
  } catch {
    return () => {};
  }
};
const sfx = {
  click: () => snd(420, "square", 0.05),
  drip: () => {
    snd(900, "sine", 0.12);
    setTimeout(() => snd(500, "sine", 0.2), 90);
  },
  sting: () =>
    [220, 185, 147].forEach((f, i) =>
      setTimeout(() => snd(f, "sawtooth", 0.4, 0.1), i * 160),
    ),
  thunder: () => snd(55, "sawtooth", 1.4, 0.25),
};
document.addEventListener(
  "click",
  (e) => e.target.closest("button") && sfx.click(),
);
const gg = (t) => {
  const e = $("#toast");
  e.textContent = "💋 " + t;
  e.className = "show";
  clearTimeout(gg.t);
  gg.t = setTimeout(
    () => (e.className = ""),
    Math.min(6000, 1800 + t.length * 40),
  );
};
const snark = () => gg(SN[(Math.random() * SN.length) | 0]);
const modal = (h) => {
  const m = $("#modal");
  m.hidden = !h;
  document.body.classList.toggle("lock", !!h || rainOn == 1);
  m.innerHTML = h
    ? `<div class=card>${h}<p><button data-x>Close</button></p></div>`
    : "";
};

{
  const cv = $("#drops"),
    x = cv.getContext("2d");
  let D = [];
  const rs = () => {
    cv.width = innerWidth;
    cv.height = innerHeight;
  };
  rs();
  onresize = rs;
  (function f() {
    if (document.body.classList.contains("lock")) {
      requestAnimationFrame(f);
      return;
    }
    x.fillStyle = "rgba(5,2,3,.16)";
    x.fillRect(0, 0, cv.width, cv.height);
    if (Math.random() < 0.12)
      D.push({
        x: Math.random() * cv.width,
        y: 0,
        v: 2 + Math.random() * 4,
        r: 1 + Math.random() * 2.5,
      });
    D = D.filter((d) => (d.y += d.v) < cv.height);
    D.forEach((d) => {
      x.fillStyle = document.body.classList.contains("tribute")
        ? "#e0b040"
        : "#a1000f";
      x.beginPath();
      x.ellipse(d.x, d.y, d.r, d.r * 3, 0, 0, 7);
      x.fill();
    });
    requestAnimationFrame(f);
  })();
}

const db = getFirestore(initializeApp(cfg));
let uid,
  me,
  pts,
  last,
  capUid,
  roster = [],
  feed = [],
  tab = "home",
  rainOn = 0,
  busy = 0,
  stopRain,
  rainTimer,
  hackList = [],
  jarList = [],
  rs,
  rq = [],
  rI = -1,
  rainDone = 0,
  rD,
  T0 = Date.now(),
  hk = {},
  need = false,
  pend = 0,
  gameStart,
  tc = 0,
  leadUid,
  alarmed = 0,
  authUid,
  capSince,
  rainWait = 0,
  plog = {},
  joining = 0,
  gname = "",
  gcode = "";
const post = (t) =>
  addDoc(collection(db, "meta"), { f: 1, text: t, t: Date.now() }).catch(
    () => {},
  );
const plg = (u, t) => ({
  ["log." + Date.now() + "_" + Math.random().toString(36).slice(2, 5)]: [
    +(t.match(/[+-]\d+(?!.*[+-]\d)/)?.[0] ?? 0),
    t,
  ],
}); // private points-history note, saved together with the points change
const EVT = createEvents({
  plg,
  checkBan,
  refresh: () => sync(),
  db,
  uid: () => uid,
  me: () => me,
  init: INIT,
  isCap: () => capUid == uid,
  day,
  yday,
  gg,
  post,
  esc,
  who: (id) => name(roster.find((u) => u.id == id)?.ch),
});
const WHL = createWheel({
  plg,
  checkBan,
  db,
  uid: () => uid,
  me: () => me,
  init: INIT,
  day,
  post,
  gg,
  esc,
  name,
  roster: () => roster,
  who: (id) => name(roster.find((u) => u.id == id)?.ch),
  refresh: () => sync(),
});
const RVL = createRevival({
  db,
  uid: () => uid,
  me: () => me,
  roster: () => roster,
  name,
  who: (id) => name(roster.find((u) => u.id == id)?.ch),
  esc,
  post,
  gg,
  plg,
});
const BETG = createBet({
  plg,
  db,
  uid: () => uid,
  me: () => me,
  pts: () => pts,
  init: INIT,
  day,
  post,
  gg,
  who: (id) => name(roster.find((u) => u.id == id)?.ch),
  refresh: () => sync(),
});
const getFeed = async () =>
  (await getDocs(query(collection(db, "meta"), where("f", "==", 1)))).docs
    .map((d) => d.data())
    .sort((a, b) => b.t - a.t)
    .filter(
      (f, i, a) =>
        !a
          .slice(0, i)
          .some((g) => g.text == f.text && Math.abs(g.t - f.t) < 9e4),
    )
    .slice(0, 20);
const seed = () =>
  (([...day()].reduce((a, c) => (a * 31 + c.charCodeAt()) | 0, 7) >>> 0) %
    2147483646) +
  1;
const ctx = {
  get seed() {
    return seed();
  },
  daily: async (k, fn) => {
    const r = doc(db, "meta", "d_" + day() + k),
      s = await getDoc(r);
    if (s.exists()) return JSON.parse(s.data().v);
    const v = await fn();
    await setDoc(r, { v: JSON.stringify(v) });
    return v;
  },
};

if (/Instagram|FBAN|FBAV|Snapchat|Line\//i.test(navigator.userAgent))
  $("#app").innerHTML =
    '<section class=card><h2>Open in Chrome</h2><p>This in-app browser forgets who you are, and you would lose your character. Tap the ⋯ menu and choose "Open in browser" or "Open in Chrome", then add the page to your home screen.</p></section>';
else
  signInAnonymously(getAuth())
    .then(async (u) => {
      uid = authUid = u.user.uid;
      gate();
    })
    .catch((e) => gg("Firebase: " + e.message)); // alias/{browserId}.old = original player id, set by the admin to recover a lost character

const LS = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const GROUPS = false; // groups are built but switched OFF for now. Set to true later to turn on create/join (needs the group rules block).
function gate() {
  if (!GROUPS) {
    setGroup("MAIN");
    startPlay();
    return;
  }
  const g = LS("gg_group");
  g ? enter(g) : groupScreen();
}
async function startPlay() {
  const al = await getDoc(doc(db, "alias", authUid));
  uid = al.exists() ? al.data().old : authUid;
  load();
}
async function enter(code) {
  try {
    let s = await getDoc(doc(db, "groups", code));
    if (!s.exists() && code === "MAIN") {
      await setDoc(doc(db, "groups", "MAIN"), {
        name: "The original group",
        t: Date.now(),
      });
      s = await getDoc(doc(db, "groups", "MAIN"));
    }
    if (!s.exists()) {
      try {
        localStorage.removeItem("gg_group");
      } catch {}
      return groupScreen("That group code does not exist.");
    }
    gname = s.data().name;
  } catch {
    return groupScreen("Could not reach the group. Check your internet.");
  }
  setGroup(code);
  gcode = code;
  try {
    localStorage.setItem("gg_group", code);
  } catch {}
  return startPlay();
}
function groupScreen(msg = "") {
  $("#app").innerHTML =
    `<section class=card><h2>Your group</h2><p>${msg || "Every group plays its own separate game, at the same time."}</p><p><small>Already playing before groups existed? Join with the code MAIN.</small></p></section><section class=card><h3>Create a group</h3><input id=gn placeholder="Group name" maxlength=30><button id=gc>Create group</button></section><section class=card><h3>Join a group</h3><input id=gj placeholder="Group code" maxlength=8><button id=gjb>Join group</button></section>`;
}
const tributeHTML = (u) =>
  `<section class="card tribute-card"><div class=trib-crown>👑</div>${av(u.ch)}<h2>${name(u.ch)}</h2><p><b>THE LAST ONE STANDING</b></p><p class=hist>Everyone else has fallen. The whole game bows to the survivor until a fallen player wishes their way back.</p></section>`;
async function checkBan(id) {
  const p = (await getDoc(doc(db, "priv", id))).data();
  if (!p || p.pts > 0) return;
  const u = await getDoc(doc(db, "users", id));
  if (!u.exists() || u.data().banned) return;
  await updateDoc(doc(db, "users", id), { banned: true });
  post(`${name(u.data().ch)} has been banished. Into the coffin they go.`);
}
async function load() {
  await capAward();
  const c = await getDoc(doc(db, "meta", "cap"));
  capUid = c.exists() ? c.data().uid : null;
  capSince = c.exists() ? c.data().for : null; // every new cap award refills the +8 points and the gift pool
  const u = await getDoc(doc(db, "users", uid));
  if (!u.exists()) return pick();
  me = u.data();
  const p = (await getDoc(doc(db, "priv", uid))).data();
  pts = p.pts;
  last = p.last;
  hk = p.hk || {};
  plog = p.log || {};
  if (capUid == uid && me.gs != capSince) {
    me.gs = capSince;
    me.gp = GIFT_POOL;
    await updateDoc(doc(db, "users", uid), { gs: capSince, gp: GIFT_POOL });
    if (me.capFor != day()) {
      await updateDoc(doc(db, "priv", uid), {
        pts: increment(CAP_BONUS),
        ...plg(uid, `Became cap master: +${CAP_BONUS}`),
      });
      pts += CAP_BONUS;
    } // wheel winners were already paid
    gg(
      `You are the cap master: +${CAP_BONUS} points and ${GIFT_POOL} gift points.`,
    );
  }
  await penalty().catch(() => {});
  await resolve(yday()).catch(() => {});
  await resolve(day()).catch(() => {});
  roster = (await getDocs(collection(db, "users"))).docs.map((d) => ({
    id: d.id,
    ...d.data(),
  }));
  feed = await getFeed();
  render();
  EVT.settle().catch(() => {});
  if (!window.tk) window.tk = setInterval(tick, 1000);
}
async function login() {
  // PIN login: works even when the browser forgets who you are
  const ch = $("#lc").value,
    pin = $("#lp").value.trim(),
    o = (await getDocs(collection(db, "users"))).docs.find(
      (d) => d.data().ch == ch,
    );
  if (!o || !pin) return gg("Pick your character and type your PIN.");
  try {
    await setDoc(doc(db, "alias", authUid), { old: o.id, pin });
  } catch {
    return gg("Wrong PIN, or no PIN is set for that character.");
  }
  uid = o.id;
  sfx.drip();
  load();
}
async function pick() {
  const taken = new Set(
    (await getDocs(collection(db, "users"))).docs.map((d) => d.data().ch),
  );
  $("#app").innerHTML =
    `<section class=card><h3>Already playing?</h3><p>Choose your character and enter your PIN. Do not pick a new one.</p><select id=lc>${[...taken].map((id) => `<option value=${id}>${name(id)}</option>`).join("")}</select><input id=lp placeholder="Your PIN"><button id=lg>Log back in</button></section>
  <section class=card><h3>New here?</h3><p>Choose a PIN first (4 or more characters). It brings you back if your browser ever forgets you.</p><input id=np placeholder="Choose a PIN"></section><h2>Pick your character</h2><div class=chars>${CH.map(([n, id]) => `<button class=pc data-id=${id} ${taken.has(id) ? "disabled" : ""}>${av(id)}<span>${n}</span></button>`).join("")}</div>`;
}
async function penalty() {
  if (me.n < INIT || me.banned) return;
  let m = 0;
  while (m < 30 && due(last) <= Date.now()) {
    last = due(last);
    m++;
  }
  if (m < 1) return;
  if (capUid == uid || isFree(me, "sec", day())) {
    last = Date.now();
    await updateDoc(doc(db, "priv", uid), { last });
    return;
  }
  pts -= MISS * m;
  await updateDoc(doc(db, "priv", uid), {
    pts,
    last,
    ...plg(uid, `Missed ${m} secret window(s): -${MISS * m}`),
  });
  sfx.sting();
  gg(
    `You went quiet for ${m} window${m > 1 ? "s" : ""}. I took points. Only you can see how many.`,
  );
  if (pts <= 0) {
    me.banned = true;
    await updateDoc(doc(db, "users", uid), { banned: true });
    post(`${name(me.ch)} has been banished. Into the coffin they go.`);
  }
}

async function render() {
  $("#jail").hidden = !me.banned;
  const alive = roster.filter((u) => !u.banned),
    tribute = roster.length > 1 && alive.length == 1;
  document.body.classList.toggle("tribute", tribute);
  $("header small").textContent = tribute
    ? "A tribute to the last survivor"
    : "You know you love me. xoxo"; // one player left standing: the whole game bows to them
  if (me.banned) {
    $("#jail").innerHTML =
      `<div class=bars></div><div class=cell><div class=coffin>⚰️</div><h1>Banished</h1><p>${name(me.ch)}, your loyalty hit zero. You're out of the group.</p><div id=rvj></div></div>`;
    $("#app").innerHTML = "";
    RVL.refresh().catch(() => {});
    return;
  }
  const onb = me.n < INIT,
    own = capUid == uid,
    left = 2 - (me.rv?.d == day() ? me.rv.n : 0);
  if (onb) tab = "home";
  const head = `<div class=ticker><span>📰 ${feed[0] ? esc(feed[0].text) : "Spotted: nothing yet. Give me something."}</span></div>`;
  const power = own
    ? `<div class=power>${CAP(90)}<div><h3>Georgina's Cap</h3><p>You hold the power. ${left} hack${left == 1 ? "" : "s"} left today.</p><p>Gift pool: <b>${me.gp || 0}</b> points</p><button id=hk>Hack a secret</button> <button id=gf>Gift points</button></div></div>`
    : "";
  let h = "";
  if (tab == "home")
    h = `<section class=card><div class=row>${av(me.ch)}<div><h2>${name(me.ch)}</h2><p>Loyalty <b class=pts>${pts}</b> <small>only you can see this</small></p></div></div>${power}${GROUPS ? `<p class=hist>Group: ${esc(gname)} · code <b>${esc(gcode)}</b> <button id=gsw>Switch group</button></p>` : ""}<details><summary>📒 Points history</summary>${histHTML()}</details><details><summary>🔑 Recovery PIN</summary><input id=sp placeholder="4 or more characters"><button id=spb>Save PIN</button></details></section>
  <section class=card><h3>${onb ? `Initiation: secret ${me.n + 1} of ${INIT}` : "Spill, sweetie"}</h3>
  <textarea id=tx maxlength=240 placeholder="A secret. A scandal. Someone else's mess."></textarea>
  <select id=ab><option value="">About: myself, or no one in particular</option>${CH.map(([n, id]) => `<option value=${id}>About ${n}</option>`).join("")}</select>
  <button id=send>Whisper to Gossip Girl</button>${onb ? "" : own || isFree(me, "sec", day()) ? "<p>🧢 No secret timer for you right now.</p>" : "<p>Next secret due in <b id=cd></b> <small>(counts 8 AM to 11 PM only)</small></p>"}</section>`;
  if (tab == "blog") {
    feed = await getFeed();
    h = `<section class="card feed"><h3>Gossip Girl's blog</h3>${feed.map((f) => `<p>${esc(f.text)}<small>${new Date(f.t).toLocaleString()}</small></p>`).join("") || "<p>Nothing yet.</p>"}</section>${await EVT.gallery()}`;
  }
  if (tab == "game") {
    const sc = (
        await getDocs(
          query(collection(db, "scores"), where("day", "==", day())),
        )
      ).docs
        .map((x) => x.data())
        .sort((a, b) => b.s - a.s),
      nm = (id) => name(roster.find((r) => r.id == id)?.ch);
    const cs = await getCh(day());
    leadUid = fcmOf(sc[0]?.uid, cs);
    const chBox = chHTML(cs, nm, leadUid);
    h = `<section class=card><h3>${esc(mini.name)}</h3><p>A new game every day. Highest score before midnight steals the cap.</p><button id=pl>Play today's game</button></section>${power}
    ${chBox}<section class=card><h3>Today's scores</h3>${sc.map((s) => `<div class=lb><span>${nm(s.uid)}</span><b>${s.s}</b></div>`).join("") || "<p>No one has played yet.</p>"}</section>`;
  }
  if (tab == "jar") {
    const js = (
      await getDocs(query(collection(db, "secrets"), where("rev", "==", true)))
    ).docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => b.t - a.t);
    for (const id of Object.keys(hk))
      if (!js.some((x) => x.id == id)) {
        const g = await getDoc(doc(db, "secrets", id));
        if (g.exists()) js.push({ id, ...g.data() });
      }
    js.sort((a, b) => b.t - a.t);
    for (let i = js.length - 1; i >= 0; i--)
      if (
        js.findIndex(
          (y) =>
            y.by == js[i].by &&
            y.text.trim().toLowerCase() == js[i].text.trim().toLowerCase(),
        ) < i
      )
        js.splice(i, 1);
    jarList = js;
    h = `<section class=card><h3>🫙 The jar</h3><p>Every secret I have revealed. Tap a chit to read it.</p><div class=jar>${js.map((s) => `<button class=slip data-j=${s.id}>${esc(s.text.slice(0, 48))}…<small>${s.verdict || "not revealed yet"}${hk[s.id] ? " · 🧢 " + name(hk[s.id]) : ""}</small></button>`).join("") || "<p>The jar is empty.</p>"}</div></section>`;
  }
  if (tab == "crew")
    h = `<div class=crew>${roster.map((u) => `<section class=card>${av(u.ch, u.banned)}<b>${name(u.ch)}</b><p>${u.id == capUid ? CAP(32) + " Holds the cap" : u.banned ? "⚰️ In the coffin" : "Still in the game"}</p></section>`).join("")}</div>`;
  $("#app").innerHTML =
    head +
    (tribute ? tributeHTML(alive[0]) : "") +
    h +
    (onb
      ? ""
      : `<nav class=tabs>${[
          ["home", "Whisper"],
          ["blog", "Blog"],
          ["jar", "Jar"],
          ["game", "Game"],
          ["crew", "Crew"],
        ]
          .map(
            ([k, l]) =>
              `<button data-t=${k} class="${tab == k ? "on" : ""}">${l}</button>`,
          )
          .join("")}</nav>`);
}

function tick() {
  if (me && me.banned) {
    RVL.tick();
    if (++tc % 20 == 0) sync();
    return;
  }
  if (!me) return;
  RVL.tick();
  if (++tc % 20 == 0) {
    sync();
    if (!rainOn && mins() >= 1320) resolve(day());
  }
  EVT.tick().catch(() => {});
  WHL.tick();
  BETG.tick();
  if (mins() == 1315 && !alarmed) {
    alarmed = 1;
    ring();
  }
  if (mins() < 1315) alarmed = 0;
  const cd = $("#cd");
  if (cd) {
    const s = Math.max(0, Math.ceil((due(last) - Date.now()) / 1e3));
    cd.textContent =
      (new Date().getHours() < 8 || new Date().getHours() >= 23
        ? "⏸ night, back at 8 AM · "
        : "") +
      [(s / 3600) | 0, ((s / 60) | 0) % 60, s % 60]
        .map((v) => String(v).padStart(2, 0))
        .join(":");
    cd.classList.toggle("late", s < 900);
  }
  if (me.n >= INIT && !busy && Date.now() >= due(last)) {
    busy = 1;
    penalty().then(() => {
      busy = 0;
      render();
    });
  }
  if (mins() < 1320) rainDone = 0;
  if (
    !rainOn &&
    !rainDone &&
    Date.now() > rainWait &&
    (FORCE || mins() >= 1320)
  )
    startRain();
  if (rainOn) step();
}
let sending = 0;
async function send() {
  if (sending) return;
  const t = $("#tx").value.trim();
  if (t.length < 5) return gg("Say something worth hearing.");
  sending = 1;
  $("#send").disabled = true;
  $("#tx").value = "";
  try {
    await sendNow(t);
  } catch (e) {
    $("#tx").value = t;
    $("#send").disabled = false;
    gg("Could not send. Try again.");
  } finally {
    sending = 0;
  }
}
async function sendNow(t) {
  await addDoc(collection(db, "secrets"), {
    text: t,
    by: uid,
    about: $("#ab").value,
    t: Date.now(),
  });
  me.n++;
  last = Date.now();
  await updateDoc(doc(db, "users", uid), { n: me.n });
  await updateDoc(doc(db, "priv", uid), { last });
  sfx.drip();
  if (me.n == INIT) {
    gg("Initiation done. Now I own all of you. xoxo");
    post(`${name(me.ch)} finished initiation. I now own their first secrets.`);
  } else {
    snark();
    if (me.n > INIT)
      post(
        "A fresh whisper just landed in my inbox. Someone is feeling brave.",
      );
  }
  render();
}

// ---- chit rain: every secret of the day, one minute each, blood wipe between ----
const rstart = (d) => (FORCE ? T0 : new Date(d + "T22:00:00").getTime()),
  STEP = FORCE ? 15e3 : 6e4;
const blood = () => {
  sfx.sting();
  const b = document.createElement("div");
  b.id = "blood";
  document.body.append(b);
  setTimeout(() => b.remove(), 2400);
};
async function startRain() {
  rainOn = 1;
  try {
    await startRain0();
  } catch (e) {
    console.warn(e);
    rainOn = 0;
    rainWait = Date.now() + 5000;
  }
}
async function startRain0() {
  rainOn = 1;
  const d = FORCE ? day() + "-t" : day(),
    rdoc = doc(db, "rain", d);
  rD = d;
  let r = await getDoc(rdoc);
  if (!r.exists()) {
    const to = rstart(day()),
      raw = (await getDocs(collection(db, "secrets"))).docs
        .map((x) => ({ id: x.id, ...x.data() }))
        .filter((x) => FORCE || (x.t >= to - 864e5 && x.t < to));
    const all = byPlayer(
      raw.filter(
        (x, i, a) =>
          a.findIndex(
            (y) =>
              y.by == x.by &&
              y.text.trim().toLowerCase() == x.text.trim().toLowerCase(),
          ) == i,
      ),
    ).slice(0, 100);
    if (!all.length) {
      rainOn = 0;
      rainDone = 1;
      return;
    }
    await setDoc(rdoc, { ids: all.map((x) => x.id), done: false });
    r = await getDoc(rdoc);
  }
  rq = await Promise.all(
    r
      .data()
      .ids.map(async (id) => ({
        id,
        ...(await getDoc(doc(db, "secrets", id))).data(),
      })),
  );
  if (!FORCE && Date.now() >= rstart(d) + rq.length * STEP) {
    rainOn = 0;
    rainDone = 1;
    return resolve(d);
  }
  rI = -1;
  need = false;
  pend = 0;
  $("#rain").hidden = false;
  document.body.classList.add("lock");
  stopRain = rainSnd();
  rainTimer = setInterval(
    () => snd(800 + Math.random() * 900, "sine", 0.04, 0.03),
    220,
  );
}
const sr = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const byPlayer = (a) => {
  const r = sr(seed());
  return a
    .sort((x, y) => x.t - y.t || (x.id < y.id ? -1 : 1))
    .map((s) => [r(), s])
    .sort((x, y) => x[0] - y[0])
    .map((x) => x[1]);
};
function step() {
  // voting is compulsory: the next secret only comes after you vote on this one
  if (!rq.length || pend) return;
  const i = Math.floor((Date.now() - rstart(rD)) / STEP);
  if (FORCE) {
    const k = i % rq.length;
    if (k != rI) {
      rI = k;
      show(k);
    }
    return;
  }
  if (need) {
    $("#rc")?.classList.add("alarm");
    snd(760, "square", 0.12, 0.07);
    navigator.vibrate?.(150);
    return;
  }
  if (i >= rq.length && rI == rq.length - 1) return endRain();
  if (rI < Math.min(i, rq.length - 1)) {
    const k = rI + 1;
    pend = 1;
    if (rI >= 0) {
      rI = k;
      blood();
      setTimeout(() => show(k).finally(() => (pend = 0)), 1000);
    } else {
      rI = 0;
      show(0).finally(() => (pend = 0));
    }
  }
}
async function sync() {
  const b4 = roster.filter((u) => !u.banned).length;
  roster = (await getDocs(collection(db, "users"))).docs.map((d) => ({
    id: d.id,
    ...d.data(),
  }));
  const mine = roster.find((u) => u.id == uid);
  if (mine && !!mine.banned !== !!me.banned) return load(); // died or came back to life
  if (roster.filter((u) => !u.banned).length != b4 && !rainOn) render();
  const p = (await getDoc(doc(db, "priv", uid))).data();
  if (!p) return;
  const d = p.pts - pts;
  pts = p.pts;
  hk = p.hk || {};
  plog = p.log || {};
  if (pts <= 0 && !me.banned) {
    me.banned = true;
    await updateDoc(doc(db, "users", uid), { banned: true });
    post(`${name(me.ch)} has been banished. Into the coffin they go.`);
    return render();
  }
  if (d) {
    gg(`Your loyalty changed by ${d > 0 ? "+" : ""}${d}.`);
    if (!rainOn && $("#modal").hidden) render();
  }
}
async function show(k) {
  const s = rq[k],
    voted = (
      await getDoc(doc(db, "rain", rD, "votes", s.id + "_" + uid))
    ).exists(),
    ok = s.by != uid && s.about != me.ch,
    t = esc(s.text);
  need = ok && !voted;
  $("#rain").innerHTML =
    `<div class=field>${Array.from({ length: 22 }, () => `<i class=chit style="--x:${Math.random() * 85}%;--d:${(6 + Math.random() * 5) / RAIN_SPEED}s;--s:-${Math.random() * 11}s;--r:${(Math.random() * 16 - 8) | 0}deg;--h:${innerHeight}"><span><b>SPOTTED</b>${t}</span></i>`).join("")}</div>
  <div class=card id=rc><h2>Secret ${k + 1} of ${rq.length}</h2><p>${s.about ? "About " + name(s.about) : "From someone close"}. Tap a chit to read it up close.</p>${voted ? "<p>Vote locked. Nobody will know which way you voted.</p>" : ok ? "<div class=vote><button class=real data-v=real>✔ Genuine</button><button class=fake data-v=fake>✖ Fake</button></div><p class=must>You must vote to continue.</p>" : `<p>${s.by == uid ? "This one is yours" : "This one is about you"}. You get no vote. Pray.</p>`}</div>`;
  sfx.thunder();
}
function endRain() {
  rainOn = 0;
  rainDone = 1;
  clearInterval(rainTimer);
  stopRain?.();
  $("#rain").hidden = true;
  document.body.classList.remove("lock");
  blood();
  resolve(rD);
}
async function resolve(d) {
  // a secret is rejected only if EVERY eligible voter (not author, not subject) said fake
  const rd = doc(db, "rain", d),
    r = await getDoc(rd);
  if (!r.exists() || r.data().done) return;
  const ids = r.data().ids;
  if (!ids || Date.now() < rstart(d) + ids.length * STEP + GRACE) return;
  await updateDoc(rd, { done: true });
  const vs = (await getDocs(collection(db, "rain", d, "votes"))).docs,
    us = (await getDocs(collection(db, "users"))).docs.filter(
      (x) => !x.data().banned,
    );
  let bad = 0;
  for (const id of ids) {
    const ref = doc(db, "secrets", id),
      s = (await getDoc(ref)).data();
    if (!s) continue;
    const fk = new Set(
      vs
        .filter((x) => x.id.startsWith(id + "_") && x.data().v == "fake")
        .map((x) => x.id.slice(id.length + 1)),
    );
    const el = us.filter((x) => x.id != s.by && x.data().ch != s.about),
      rej = el.length > 0 && el.every((x) => fk.has(x.id));
    const vt = new Set(
      vs
        .filter((x) => x.id.startsWith(id + "_"))
        .map((x) => x.id.slice(id.length + 1)),
    );
    for (const x of el)
      if (!vt.has(x.id))
        await updateDoc(doc(db, "priv", x.id), {
          pts: increment(-NOVOTE),
          ...plg(x.id, `Skipped a rain vote: -${NOVOTE}`),
        }).catch(() => {});
    if (rej) {
      bad++;
      await updateDoc(doc(db, "priv", s.by), {
        pts: increment(-REJECT),
        ...plg(s.by, `Your secret was rejected as fake: -${REJECT}`),
      }).catch(() => {});
    }
    await updateDoc(ref, { rev: true, verdict: rej ? "rejected" : "genuine" });
  }
  await Promise.all(us.map((x) => checkBan(x.id)));
  const m = `Tonight's rain revealed ${ids.length} secret${ids.length > 1 ? "s" : ""}. ${bad ? bad + " declared fake, and the liars paid." : "Every one was real."} Find them in the jar.`;
  gg(m);
  post(m);
}
async function capAward() {
  const y = yday(),
    cd = doc(db, "meta", "cap"),
    c = await getDoc(cd);
  if (c.exists() && c.data().for >= y) return;
  const sc = (
    await getDocs(query(collection(db, "scores"), where("day", "==", y)))
  ).docs
    .map((x) => x.data())
    .sort((a, b) => b.s - a.s);
  const us = Object.fromEntries(
      (await getDocs(collection(db, "users"))).docs.map((d) => [
        d.id,
        d.data(),
      ]),
    ),
    bad = (u) => !us[u] || us[u].banned || isCursed(us[u], day()); // banned or doom-cursed players can never take the cap
  const live = Object.entries(us).filter(([, u]) => !u.banned);
  if (live.length && live.every(([, u]) => isCursed(u, day()))) {
    await Promise.all(
      live.map(([id, u]) => {
        u.curse = "";
        return updateDoc(doc(db, "users", id), { curse: "" }).catch(() => {});
      }),
    );
    post("Everyone is cursed, so the doom lifts for all.");
  } // nobody left to wear the cap, so all curses end
  const cs = await getCh(y),
    first = sc.find((s) => !bad(s.uid))?.uid;
  let gw = first ? fcmOf(first, cs) : null;
  if (gw && bad(gw)) gw = first;
  const wc = await getDoc(doc(db, "meta", "wc_" + y)),
    wcOk = wc.exists() && !bad(wc.data().uid),
    w = wcOk ? wc.data().uid : gw; // a wheel winner beats the game winner
  if (!w) return;
  const fresh = !c.exists() || c.data().uid != w;
  const ok = await runTransaction(db, async (t) => {
    const g = await t.get(cd);
    if (g.exists() && g.data().for >= y) return false;
    t.set(cd, { uid: w, for: y, since: fresh ? y : c.data().since || y });
    return true;
  });
  if (!ok) return;
  await setDoc(
    doc(
      db,
      "meta",
      "capd_" +
        new Date(
          new Date(y + "T12:00:00").getTime() + 864e5,
        ).toLocaleDateString("en-CA"),
    ),
    { uid: w },
  ).catch(() => {});
  if (wcOk && gw && gw != w)
    await updateDoc(doc(db, "priv", gw), {
      pts: increment(WHEEL.CAP_LOSER_POINTS),
      ...plg(gw, `Lost the cap to a wheel winner: +${WHEEL.CAP_LOSER_POINTS}`),
    }).catch(() => {});
  post(
    wcOk
      ? "The wheel crowned tomorrow's cap master. The game winner can only watch."
      : fresh
        ? "A new head wears Georgina's cap today. Watch your backs."
        : "The cap stays on the same head. Of course it does.",
  );
}
async function hack() {
  if (2 - (me.rv?.d == day() ? me.rv.n : 0) < 1)
    return gg("Out of hacks today. Georgina sleeps.");
  hackList = (await getDocs(collection(db, "secrets"))).docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => b.t - a.t)
    .slice(0, 12);
  modal(
    `<h3>${CAP(28)} Hack</h3>${hackList.map((s) => `<p>${esc(s.text)} ${hk[s.id] ? "<b>→ " + name(hk[s.id]) + "</b>" : `<button data-h=${s.id}>Reveal who</button>`}</p>`).join("") || "<p>Nothing to steal yet.</p>"}`,
  );
}
async function reveal(id) {
  const used = me.rv?.d == day() ? me.rv.n : 0;
  if (used >= 2) return gg("Out of hacks today.");
  const s = hackList.find((x) => x.id == id),
    u = await getDoc(doc(db, "users", s.by));
  hk[id] = u.data().ch;
  await updateDoc(doc(db, "priv", uid), { ["hk." + id]: hk[id] });
  me.rv = { d: day(), n: used + 1 };
  await updateDoc(doc(db, "users", uid), { rv: me.rv });
  sfx.sting();
  modal("");
  gg(`${name(u.data().ch)} said: "${s.text}"`);
  post("Someone just used Georgina's cap to peek behind the curtain.");
  render();
}
const ring = () => {
  gg("🚨 Chit rain in 5 minutes. Voting is compulsory.");
  for (let i = 0; i < 8; i++)
    setTimeout(() => {
      snd(880, "square", 0.28, 0.14);
      setTimeout(() => snd(660, "square", 0.28, 0.14), 300);
    }, i * 700);
};
// ---- cap challenges: one chance per player per day, always against whoever would hold the cap right now ----
const CH_WAIT = 72e5,
  CH_PLAY = 216e5; // unanswered challenge expires after 2h, accepted-but-never-settled after 6h
const getCh = async (d) =>
  (await getDocs(query(collection(db, "meta"), where("cd", "==", d)))).docs
    .map((x) => ({ id: x.id, ...x.data() }))
    .sort((a, b) => a.t - b.t);
const eff = (C) =>
  C.st == "pending" && Date.now() - C.t > CH_WAIT
    ? "exp"
    : C.st == "on" && Date.now() - (C.at || C.t) > CH_PLAY
      ? "void"
      : C.st;
const fcmOf = (l, cs) => {
  let w = l;
  cs.forEach((c) => {
    if (c.st == "done" && c.to == w) w = c.win;
  });
  return w;
};
const chHTML = (cs, nm, lead) => {
  const act = cs.find((c) => ["pending", "on"].includes(eff(c))),
    used = cs.some((c) => c.from == uid);
  let h = lead
    ? `<p>👑 Tomorrow's cap master if nothing changes: <b>${nm(lead)}</b></p>`
    : "<p>No scores yet.</p>";
  h += cs
    .filter((c) => c !== act)
    .map(
      (c) =>
        `<p class=hist>${nm(c.from)} vs ${nm(c.to)}: ${esc(c.game)} · ${eff(c) == "done" ? "🏆 " + nm(c.win) : { no: "declined", exp: "ignored, expired", void: "never settled" }[eff(c)] || ""}</p>`,
    )
    .join("");
  if (act) {
    const e = eff(act),
      mine = uid == act.from || uid == act.to,
      o = uid == act.from ? act.to : act.from;
    h += `<p><b>${nm(act.from)}</b> challenged <b>${nm(act.to)}</b>: <i>${esc(act.game)}</i></p>`;
    if (e == "pending")
      h +=
        uid == act.to
          ? `<button data-ca=on data-cid=${act.id}>Accept</button> <button data-ca=no data-cid=${act.id}>Decline</button><p><small>Unanswered challenges expire after 2 hours.</small></p>`
          : "<p>Waiting for an answer…</p>";
    if (e == "on")
      h += mine
        ? `<p>Play it for real, then both say who won.</p><button data-w=${act.from} data-cid=${act.id}>${nm(act.from)} won</button> <button data-w=${act.to} data-cid=${act.id}>${nm(act.to)} won</button><p>${act.v?.[uid] ? "Your pick is in. Waiting for " + nm(o) + "." : ""}</p>`
        : "<p>Challenge in progress…</p>";
  } else if (lead && lead != uid)
    h += used
      ? "<p>You already used your challenge today.</p>"
      : '<textarea id=cg maxlength=120 placeholder="Pick your own game: arm wrestling, thumb war, chess, anything"></textarea><button id=cc>Challenge ' +
        nm(lead) +
        "</button>";
  return `<section class=card><h3>⚔️ Challenge</h3>${h}</section>`;
};
async function challenge() {
  const g = $("#cg").value.trim();
  if (g.length < 3) return gg("Describe the game first.");
  const cs = await getCh(day());
  if (cs.some((c) => c.from == uid))
    return gg("You already used your challenge today.");
  if (cs.some((c) => ["pending", "on"].includes(eff(c))))
    return gg("Another challenge is in progress.");
  await setDoc(doc(db, "meta", `ch_${day()}_${uid}`), {
    cd: day(),
    from: uid,
    to: leadUid,
    game: g,
    st: "pending",
    t: Date.now(),
    v: {},
  });
  post(
    `${name(me.ch)} challenged ${name(roster.find((u) => u.id == leadUid).ch)} for tomorrow's cap.`,
  );
  render();
}
async function chAct(a, id) {
  await updateDoc(doc(db, "meta", id), { st: a, at: Date.now() });
  post(
    a == "on"
      ? "Challenge accepted. Blood will be spilled."
      : "A challenge was refused. Coward.",
  );
  render();
}
async function chWin(w, id) {
  const r = doc(db, "meta", id);
  await updateDoc(r, { ["v." + uid]: w });
  const C = (await getDoc(r)).data(),
    o = C.from == uid ? C.to : C.from;
  if (C.v[o]) {
    if (C.v[o] == w) {
      await updateDoc(r, { st: "done", win: w });
      post(
        `${name(roster.find((u) => u.id == w).ch)} won the challenge and is now tomorrow's cap master.`,
      );
    } else {
      await updateDoc(r, { v: {} });
      gg("You two disagree. Both pick again.");
    }
  }
  render();
}
function histHTML() {
  let bal = pts;
  const rows = Object.entries(plog)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 30)
    .map(([k, v]) => {
      const arr = Array.isArray(v),
        d = arr ? v[0] : null,
        t = arr ? v[1] : v,
        line = `<p class=hist>${new Date(+k.split("_")[0]).toLocaleString()} · ${esc(t)}${bal !== null ? ` <b>(${bal})</b>` : ""}</p>`;
      bal = d !== null && bal !== null ? bal - d : null;
      return line;
    });
  return (
    `<p class=hist>Now: <b>${pts}</b></p>` +
    (rows.join("") || "<p class=hist>Nothing recorded yet.</p>")
  );
}
function giftUI() {
  if (!(me.gp > 0)) return gg("Your gift pool is empty.");
  modal(
    `<h3>${CAP(28)} Gift points</h3><p>Pool left: <b>${me.gp}</b></p><select id=gt>${roster
      .filter((u) => u.id != uid && !u.banned)
      .map((u) => `<option value=${u.id}>${name(u.ch)}</option>`)
      .join(
        "",
      )}</select><input id=ga type=number inputmode=numeric min=1 max=${me.gp} placeholder="How many points?"><button data-g>Gift</button>`,
  );
}
async function gift() {
  const n = Math.floor(+$("#ga").value),
    to = $("#gt").value;
  if (!to || !(n >= 1) || n > me.gp)
    return gg("Pick someone and a valid amount.");
  me.gp -= n;
  await updateDoc(doc(db, "users", uid), { gp: me.gp });
  await updateDoc(doc(db, "priv", to), {
    pts: increment(n),
    ...plg(to, `Gift from the cap master: +${n}`),
  });
  sfx.drip();
  modal("");
  gg(`Gifted. ${me.gp} left in your pool.`);
  post(
    `The cap master just gifted loyalty to ${name(roster.find((u) => u.id == to).ch)}.`,
  );
  render();
}
async function play() {
  const TEST = /game=/.test(location.search),
    k = day() + "_" + uid;
  if (!TEST && (await getDoc(doc(db, "scores", k))).exists())
    return gg("One try a day, sweetie.");
  gameStart = () => {
    modal(`<h3>${esc(mini.name)}</h3><div id=mg></div>`);
    mini.mount(
      $("#mg"),
      async (s) => {
        if (!TEST) await setDoc(doc(db, "scores", k), { uid, day: day(), s });
        sfx[s ? "drip" : "sting"]();
        gg(`You scored ${s}. The cap is decided at midnight.`);
        setTimeout(() => {
          modal("");
          render();
        }, 2200);
      },
      ctx,
    );
  };
  modal(
    `<h3>${esc(mini.name)}</h3><p>${esc(mini.rules || "")}</p><p>You get one scored try today.</p><button data-s>Start game</button>`,
  );
}

$("#app").onclick = async (e) => {
  const pc = e.target.closest(".pc");
  if (e.target.closest("#lg")) return login();
  if (pc && !pc.disabled) {
    if (joining) return;
    const pin = $("#np").value.trim();
    if (pin.length < 4)
      return gg("Choose a PIN of 4 or more characters first.");
    joining = 1;
    await setDoc(doc(db, "pins", uid), { pin }).catch(() => {});
    await setDoc(doc(db, "users", uid), {
      ch: pc.dataset.id,
      n: 0,
      banned: false,
    });
    await setDoc(doc(db, "priv", uid), { pts: 100, last: Date.now() });
    sfx.drip();
    post(`${name(pc.dataset.id)} just walked in. Fresh meat.`);
    return load();
  }
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id == "gc") {
    const n = $("#gn").value.trim();
    if (n.length < 2) return gg("Name your group first.");
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    await setDoc(doc(db, "groups", code), { name: n, t: Date.now() });
    gg(`Group created. Share this code: ${code}`);
    return enter(code);
  }
  if (b.id == "gjb") {
    const c = $("#gj").value.trim().toUpperCase();
    if (c) enter(c);
    return;
  }
  if (b.id == "gsw") {
    try {
      localStorage.removeItem("gg_group");
    } catch {}
    location.reload();
    return;
  }
  if (b.dataset.t) {
    tab = b.dataset.t;
    scrollTo(0, 0);
    return render();
  }
  if (b.id == "send") send();
  if (b.id == "spb") {
    const p = $("#sp").value.trim();
    if (p.length < 4) return gg("Use 4 or more characters.");
    setDoc(doc(db, "pins", uid), { pin: p })
      .then(() => gg("PIN saved. Remember it."))
      .catch(() => gg("A PIN is already set for you."));
  }
  if (b.id == "pl") play();
  if (b.id == "hk") hack();
  if (b.id == "gf") giftUI();
  if (b.id == "cc") challenge();
  if (b.dataset.ca) chAct(b.dataset.ca, b.dataset.cid);
  if (b.dataset.w) chWin(b.dataset.w, b.dataset.cid);
  if (b.dataset.j) {
    const j = jarList.find((x) => x.id == b.dataset.j);
    modal(
      `<h3>${j.about ? "About " + name(j.about) : "A whisper"}</h3><blockquote>${esc(j.text)}</blockquote><p>Verdict: ${j.verdict || "not revealed yet"}</p>${hk[j.id] ? "<p>🧢 Written by <b>" + name(hk[j.id]) + "</b> (only you can see this)</p>" : ""}`,
    );
  }
};
$("#modal").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if ("x" in b.dataset) modal("");
  if (b.dataset.h) reveal(b.dataset.h);
  if ("g" in b.dataset) gift();
  if ("s" in b.dataset) gameStart();
};
$("#rain").onclick = async (e) => {
  const c = e.target.closest(".chit");
  if (c) return c.classList.toggle("big");
  const v = e.target.dataset.v,
    s = rq[rI];
  if (!v || !s || s.by == uid || s.about == me.ch) return;
  await setDoc(doc(db, "rain", rD, "votes", s.id + "_" + uid), { v });
  sfx.drip();
  need = false;
  $("#rc").classList.remove("alarm");
  $("#rc").innerHTML =
    "<h2>Vote locked</h2><p>Nobody will know which way you voted. Next secret coming up.</p>";
  step();
};

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && me) {
    rainWait = 0;
    tick();
  }
});
addEventListener("online", () => {
  rainWait = 0;
});
