// The Chorganiser — where the record is kept.
// Firebase (shared across every phone) when FIREBASE_CONFIG is set,
// otherwise DEMO MODE (this phone only, saved in the browser).

import { FIREBASE_CONFIG, FAMILY_ID } from "./config.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- demo mode ----------
function demoStore() {
  const KEY = `chorganiser:${FAMILY_ID}`;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { events: [], pins: {} }; } catch { return { events: [], pins: {} }; } };
  const write = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
  let listeners = [];
  const emit = () => listeners.forEach((fn) => fn(read().events));
  return {
    mode: "demo",
    async ready() {},
    subscribe(fn) { listeners.push(fn); fn(read().events); return () => (listeners = listeners.filter((x) => x !== fn)); },
    async add(e) { const d = read(); d.events.push(clean({ ...e, id: newId(), ts: Date.now() })); write(d); emit(); },
    async getPins() { return read().pins; },
    async setPin(name, hash) { const d = read(); d.pins[name] = hash; write(d); },
    async clearPin(name) { const d = read(); delete d.pins[name]; write(d); },
  };
}

// ---------- Firebase ----------
async function firebaseStore() {
  const [{ initializeApp }, fs, auth] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-firestore.js`),
    import(`${SDK}/firebase-auth.js`),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  const db = fs.getFirestore(app);
  const a = auth.getAuth(app);
  await auth.signInAnonymously(a);
  const events = fs.collection(db, "families", FAMILY_ID, "events");
  const pinsDoc = fs.doc(db, "families", FAMILY_ID, "meta", "pins");
  return {
    mode: "firebase",
    async ready() {},
    subscribe(fn) {
      return fs.onSnapshot(fs.query(events, fs.orderBy("ts")), (snap) => fn(snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
    },
    // Firebase rejects fields that are undefined, so drop them before saving.
    async add(e) { await fs.addDoc(events, clean({ ...e, ts: Date.now() })); },
    async getPins() { const s = await fs.getDoc(pinsDoc); return s.exists() ? s.data() : {}; },
    async setPin(name, hash) { await fs.setDoc(pinsDoc, { [name]: hash }, { merge: true }); },
    async clearPin(name) { await fs.updateDoc(pinsDoc, { [name]: fs.deleteField() }); },
  };
}

export async function openStore() {
  if (FIREBASE_CONFIG) {
    try { return await firebaseStore(); }
    catch (err) { console.error("Firebase failed, falling back to demo mode", err); const d = demoStore(); d.error = String(err); return d; }
  }
  return demoStore();
}

// PINs are stored hashed, never as plain digits.
export async function hashPin(name, pin) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${FAMILY_ID}:${name}:${pin}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
