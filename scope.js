// ===== GROUPS =====  Every group plays its own separate game: all game data lives under groups/<code>/...
// The special code MAIN keeps using the original top-level data, so your existing game keeps working.
import {doc as d0, collection as c0} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
export * from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
const SCOPED = new Set(['users', 'priv', 'secrets', 'scores', 'meta', 'rain', 'pins', 'alias']); // everything a group owns
let G = '';
export const setGroup = g => { G = g; };
export const getGroup = () => G;
export const doc = (db, ...p) => SCOPED.has(p[0]) && G !== 'MAIN' ? d0(db, 'groups', G, ...p) : d0(db, ...p);
export const collection = (db, ...p) => SCOPED.has(p[0]) && G !== 'MAIN' ? c0(db, 'groups', G, ...p) : c0(db, ...p);
