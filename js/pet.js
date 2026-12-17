// The pet. Everyone has one (kids, Mum and Dad), fed only by their own signed-off jobs.
// Points only feed the pet — they never touch the ladder.
// Food bar: jobs add their points, it drains 2 a day (3 with no claim job lately). Frozen on approved leave. No cap.
// Empty for 2 days and it dies. A new one costs 15 points; points earned while it's dead go towards it.
import { KIDS, PARENTS, CLAIM_JOBS } from "./config.js";
import { addDays, onLeave, dateKey } from "./rules.js";

export const OWNERS = [...KIDS, ...PARENTS];
export const SPECIES = [
  { id: "cat", name: "Cat", baby: "Kitten" },
  { id: "dog", name: "Dog", baby: "Puppy" },
  { id: "gremlin", name: "Gremlin", baby: "Little gremlin" },
  { id: "bird", name: "Bird", baby: "Chick" },
];
// Plants sit next to your pet. Bought once (only when your pet's full), no upkeep. If it dies they go into storage
// and come back out with your next pet.
export const PLANTS = [
  { id: "chrysanthemum", name: "Chrysanthemum", cost: 2 },
  { id: "snake", name: "Snake plant", cost: 4 },
  { id: "orchid", name: "Orchid", cost: 6 },
  { id: "monstera", name: "Monstera", cost: 10 },
];
// v1.81 (Iain, 18 Dec, from two weeks of real data): everyone earned 2.5–2.9 points a day, so 3 a day starved the pets.
// On approved leave the pet is frozen: it doesn't eat and the empty-bowl count stops.
export const DRAIN = 2, DRAIN_LAZY = 3, LAZY_DAYS = 3, DRAIN_LEAVE = 0, DIES_AFTER_EMPTY = 2, NEW_PET = 15, GROWN_AT = 14, ADULT_AT = 28, STARTER = 6;

// ---------- points ----------
const JOB_POINTS = { wash: 3, away: 3 };
const CHORE_POINTS = { toilet: 4, bathroom: 5, floors: 4, vacuum: 3 };
const CLAIM_POINTS = { kitchen_bin: 1, recycling: 1, towels_sort: 2, oven_trays: 2, laundry_load: 2, bins_monday: 2, dishes_wash: 3, dishes_away: 3 };
const NO_WEAR = new Set(["bins_monday", "dishes_wash", "dishes_away", "laundry_load"]); // weekly job, Mum/Dad's dishes loads and laundry loads (a constant job) don't wear off
const WEAR_DAYS = 3;
const claimLabel = (id) => (CLAIM_JOBS.find((c) => c.id === id) || {}).name || id;
const CHORE_LABEL = { toilet: "the toilet", bathroom: "the bathroom", floors: "the floors", vacuum: "the vacuuming" };

const dayGap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// Every points award for one person, oldest first: { e, date, pts, what, worn }.
export const awards = (ev, who) => {
  const out = [];
  // A turn covered for someone on leave pays whoever covered it.
  const mine = ev.filter((e) => (e.type === "signoff" && e.coveredBy ? e.coveredBy : e.kid) === who && e.date).sort((a, b) => a.ts - b.ts);
  for (const e of mine) {
    let pts = 0, what = "";
    if ((e.type === "signoff" || e.type === "parentdid") && JOB_POINTS[e.job]) { pts = JOB_POINTS[e.job]; what = e.job === "wash" ? "the washing" : "the drying and putting away"; }
    else if (e.type === "cooked") { pts = 3; what = "dinner"; }
    else if (e.type === "helped") { pts = 2; what = "helping with dinner"; }
    else if (e.type === "weekend_done" && CHORE_POINTS[e.chore]) { pts = CHORE_POINTS[e.chore]; what = CHORE_LABEL[e.chore]; }
    else if (e.type === "claim_done" && CLAIM_POINTS[e.job] != null) {
      const base = CLAIM_POINTS[e.job];
      const before = NO_WEAR.has(e.job) ? 0 : out.filter((a) => a.e.type === "claim_done" && a.e.job === e.job && dayGap(a.date, e.date) < WEAR_DAYS).length;
      pts = before === 0 ? base : before === 1 ? Math.max(1, Math.round(base / 2)) : 1;
      what = e.job === "dishes_wash" ? "a load of washing" : e.job === "dishes_away" ? "a load of drying and putting away" : claimLabel(e.job).toLowerCase();
    }
    else if (e.type === "free_done") { pts = Math.max(1, Math.min(5, +e.pts || 1)); what = e.text; }   // "something else": Mum or Dad set 1–5
    // Points land on the day the job was actually done. (Weekend jobs like "Bins out for Monday" are filed under the
    // coming weekend, so a Monday-morning bins job was waiting till Saturday before its points showed.)
    const early = e.type === "claim_done" && (CLAIM_JOBS.find((c) => c.id === e.job) || {}).where === "weekend";
    const doneOn = early ? dateKey(new Date(e.ts)) : e.date;
    if (pts) out.push({ e, date: doneOn < e.date ? doneOn : e.date, pts, what, worn: e.type === "claim_done" && pts < CLAIM_POINTS[e.job] });
  }
  return out;
};

export const awardLine = (a) => a.e.type === "free_done" ? `${a.what} — you got ${a.pts} point${a.pts === 1 ? "" : "s"}.` : `You did ${a.what} — you got ${a.pts} point${a.pts === 1 ? "" : "s"}${a.worn ? " (done it lately — try a different job for full points)" : ""}.`;

// ---------- the pet, replayed day by day ----------
// Points go into your bank. You feed the pet from the bank, one meal (3 points) at a time.
// Feed it when the bowl already holds more than 3 meals and it's bloated and sick for the day — that meal is wasted.
export const MEAL = 3, FULL = 3 * MEAL, BOWL = FULL + MEAL;   // the bowl holds 12 points; a meal that won't fit = overfed
const MOODS = [
  { min: FULL, id: "happy", word: "Happy" },
  { min: 4, id: "peckish", word: "Peckish" },
  { min: 1, id: "grumpy", word: "Hungry" },
  { min: 0, id: "sick", word: "Starving" },
];

export const petState = (ev, who, today) => {
  const reset = ev.filter((e) => e.type === "reset").sort((a, b) => a.ts - b.ts).pop();
  const first = reset ? reset.date : ev.map((e) => e.date).filter(Boolean).sort()[0];
  const aw = awards(ev, who);
  const acts = ev.filter((e) => (e.type === "pet_choose" || e.type === "pet_feed" || e.type === "points_set" || e.type === "plant_buy") && e.kid === who && e.date).sort((a, b) => a.ts - b.ts);
  const names = ev.filter((e) => e.type === "pet_name" && e.kid === who).sort((a, b) => a.ts - b.ts);
  let d = first && first <= today ? first : today;
  const plants = [];
  let stage = "choose", species = null, born = null, bornTs = 0, bowl = 0, bank = 0, empty = 0, lives = 0, diedOn = null, bloated = null;
  const graves = [];
  const claimDays = new Set(aw.filter((a) => a.e.type === "claim_done" || a.e.type === "free_done").map((a) => a.date));
  const nameAt = (fromTs, upto) => (names.filter((n) => n.ts >= fromTs && (!upto || n.date <= upto)).pop() || {}).name || null;
  // No claim job in the last 3 days (once the pet's at least 3 days old) and the bowl empties faster.
  // Leave days are skipped: it looks at your last 3 days at home, so coming back from a trip doesn't count as lazy.
  const away = (day) => KIDS.includes(who) && onLeave(ev, who, day);
  const homeDays = (day) => { const out = []; for (let k = 0; out.length < LAZY_DAYS && k < 60; k++) { const x = addDays(day, -k); if (!away(x)) out.push(x); } return out; };
  const lazy = (day) => dayGap(born, day) >= LAZY_DAYS - 1 && !homeDays(day).some((x) => claimDays.has(x));
  for (;;) {
    const todays = [...aw.filter((a) => a.date === d).map((a) => ({ ts: a.e.ts, a })), ...acts.filter((c) => c.date === d).map((c) => ({ ts: c.ts, c }))]
      .sort((x, y) => x.ts - y.ts);
    for (const t of todays) {
      if (t.a) { bank += t.a.pts; continue; }
      const c = t.c;
      if (c.type === "points_set") { bank = Math.max(0, c.bank | 0); continue; }   // Mum or Dad set the bank to an exact number
      if (c.type === "pet_choose") {
        const cost = stage === "dead" ? NEW_PET : 0;
        if (stage === "alive" || bank < cost) continue;     // already has one / can't afford
        bank -= cost;
        bowl = lives === 0 ? STARTER : 0;
        stage = "alive"; species = c.species; born = d; bornTs = c.ts; lives++; empty = 0; diedOn = null; bloated = null;
      } else if (c.type === "pet_feed") {
        // A feed that went through stays fed. A later undo can take points off the bank, but never empties the bowl after the fact.
        if (stage !== "alive") continue;
        bank = Math.max(0, bank - MEAL);
        if (bowl > FULL) bloated = d;                       // overfed: sick for the day, meal wasted
        else { bowl += MEAL; empty = 0; }
      } else if (c.type === "plant_buy") {
        // Only on offer when the pet's full (the app checks that when you buy). Once bought it stays bought.
        const pl = PLANTS.find((x) => x.id === c.plant);
        if (stage !== "alive" || !pl) continue;
        bank = Math.max(0, bank - pl.cost);
        plants.push(pl.id);
      }
    }
    if (d === today) break;
    if (stage === "alive") {                                   // end of the day: it eats from the bowl
      if (away(d)) { d = addDays(d, 1); continue; }           // on leave: frozen — nothing eaten, the empty count waits
      bowl = Math.max(0, bowl - (lazy(d) ? DRAIN_LAZY : DRAIN));
      if (bowl === 0) { empty++; if (empty >= DIES_AFTER_EMPTY) {
        stage = "dead"; diedOn = d;
        graves.push({ who, species, name: nameAt(bornTs, d), born, diedOn: d, age: dayGap(born, d) + 1, grown: dayGap(born, d) >= GROWN_AT, adult: dayGap(born, d) >= ADULT_AT });
      } } else empty = 0;
    }
    d = addDays(d, 1);
  }
  const nm = born && stage === "alive" ? { name: nameAt(bornTs) } : graves.length ? { name: graves[graves.length - 1].name } : null;
  const age = born ? dayGap(born, today) : 0;
  const isBloated = stage === "alive" && bloated === today;
  const mood = stage === "alive" ? (isBloated ? { id: "bloated", word: "Bloated" } : MOODS.find((m) => bowl >= m.min)) : null;
  const sp = SPECIES.find((s) => s.id === species) || null;
  const grown = age >= GROWN_AT, adult = age >= ADULT_AT;
  return { who, stage, species, sp, grown, adult, kindName: sp ? (adult ? sp.name : grown ? `Young ${sp.name.toLowerCase()}` : sp.baby) : "", age, bowl, bar: bowl, bank, lives, diedOn,
    name: nm ? nm.name : null, graves,
    drainNow: stage === "alive" ? (away(today) ? DRAIN_LEAVE : lazy(today) ? DRAIN_LAZY : DRAIN) : 0, frozen: stage === "alive" && away(today),
    mood: stage === "alive" ? mood.id : stage, word: stage === "alive" ? mood.word : stage === "dead" ? "Dead" : "No pet yet",
    daysOfFood: Math.floor(bowl / DRAIN), meals: Math.floor(bowl / MEAL), canFeed: stage === "alive" && bank >= MEAL,
    wouldOverfeed: bowl > FULL, hungry: stage === "alive" && bowl < 4,
    plants, canBuyPlant: stage === "alive" && bowl >= FULL,
    canBuy: stage === "dead" && bank >= NEW_PET, toBuy: Math.max(0, NEW_PET - bank),
    earnedToday: aw.filter((a) => a.date === today), recent: aw.slice(-8).reverse(), lastAwardTs: aw.length ? aw[aw.length - 1].e.ts : 0, allAwards: aw };
};

export const allPets = (ev, today) => OWNERS.map((w) => petState(ev, w, today));

// A line with a bit of attitude.
export const petLine = (p) => {
  const n = p.name || `Your ${(p.kindName || "pet").toLowerCase()}`;
  switch (p.mood) {
    case "choose": return "Pick a pet. It’s fed by your own signed-off jobs.";
    case "happy": return `${n} is well fed and smug about it.`;
    case "peckish": return `${n} is getting peckish.`;
    case "grumpy": return `${n} is hungry and not impressed with you.`;
    case "sick": return `${n} is starving. Its tummy’s empty.`;
    case "bloated": return `${n} ate too much and feels sick. No more food today.`;
    case "dead": return p.canBuy ? `${n} died. You’ve got enough points for a new one.` : `${n} died. ${p.toBuy} more point${p.toBuy === 1 ? "" : "s"} in the bank and you can get a new one.`;
    default: return "";
  }
};

// ---------- sprites: 16×16 pixel pets, drawn as SVG ----------
const BODY = { cat: "#0F3D3A", dog: "#6C151E", gremlin: "#4A5E2A", bird: "#B5701A" };
const SICK = { cat: "#6E8F86", dog: "#A2706F", gremlin: "#8D9874", bird: "#CFA56A" };
const DEAD = "#C9B8A6", FACE = "#FBEBDB", CHEEK = "#E8A0A0", DARK = "#2A1A14", BEAK = "#E0A030";

export const petSprite = (p, px = 8) => {
  const N = 16, grid = new Map();
  const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < N && y < N) grid.set(`${x},${y}`, c); };
  const sym = (x, y, c) => { put(x, y, c); put(N - 1 - Math.round(x), y, c); };   // draw on the left, mirror to the right
  const s = p.species || "cat";
  const mood = p.mood;
  const body = mood === "dead" ? DEAD : mood === "sick" || mood === "bloated" ? SICK[s] : BODY[s];
  const accent = mood === "dead" ? "#A8998A" : DARK;
  const grown = p.grown;
  const cx = 7.5, r = grown ? 4.6 : 5.0, cy = grown ? 6.2 : 9.0;
  const disc = (ox, oy, rx, ry, c) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (x - ox) / rx, dy = (y - oy) / ry; if (dx * dx + dy * dy <= 1) put(x, y, c); } };
  const top = Math.round(cy - r);
  if (s === "cat") { [[3, 1], [4, 1], [5, 1], [3, 0], [4, 0], [3, -1]].forEach(([x, dy]) => sym(x, top + dy, body)); }
  if (s === "gremlin") for (let i = 0; i < 4; i++) { const lift = Math.floor(i / 2); sym(3 - i, Math.round(cy) - 1 - lift, body); if (i < 3) sym(3 - i, Math.round(cy) - lift, body); }
  if (s === "bird") { sym(7, top - 1, body); sym(6, top - 2, body); }
  if (grown) {
    disc(cx, 12.6, 3.6, 2.6, body);
    sym(5, 15, body);
    if (s === "cat") { put(cx + 4, 13, body); put(cx + 5, 12, body); put(cx + 5, 11, body); }
    if (s === "dog") { put(cx + 4, 12, body); put(cx + 5, 11, body); }
    if (s === "bird") { sym(3, 12, accent); sym(3, 13, accent); }
    if (s === "gremlin") sym(4, 15, body);
  } else sym(5, 15, body);
  disc(cx, cy, r, r * 0.92, body);
  if (p.adult && mood !== "dead") for (let x = 5; x <= 10; x++) put(x, Math.round(cy + r * 0.92) + 1, "#6C151E" === body ? "#F5DABF" : "#6C151E");   // grown-up: a collar
  if (s === "dog") for (let y = Math.round(cy - 2); y <= Math.round(cy + 2); y++) sym(grown ? 3 : 2, y, accent);
  const ey = Math.round(cy - 1), lx = 5, rx = 10, my = ey + 3;
  const f = mood === "dead" ? "#6C151E" : FACE;
  const beak = s === "bird";
  const smile = () => { if (!beak) { put(lx + 1, my, f); put(lx + 2, my + 1, f); put(rx - 2, my + 1, f); put(rx - 1, my, f); } };
  const flat = () => { if (!beak) for (let x = lx + 1; x <= rx - 1; x++) put(x, my, f); };
  const frown = () => { if (!beak) { put(lx + 1, my + 1, f); put(lx + 2, my, f); put(rx - 2, my, f); put(rx - 1, my + 1, f); } };
  switch (mood) {
    case "happy": [lx, rx].forEach((x) => { put(x - 1, ey + 1, f); put(x, ey, f); put(x + 1, ey + 1, f); }); smile(); put(lx - 1, my - 1, CHEEK); put(rx + 1, my - 1, CHEEK); break;
    case "peckish": [lx, rx].forEach((x) => { put(x, ey, f); put(x, ey + 1, f); }); flat(); break;
    case "grumpy": put(lx - 1, ey - 1, f); put(lx, ey, f); put(rx + 1, ey - 1, f); put(rx, ey, f); put(lx, ey + 1, f); put(rx, ey + 1, f); frown(); break;
    case "sick": [lx, rx].forEach((x) => { put(x - 1, ey + 1, f); put(x, ey + 1, f); }); frown(); put(rx + 3, ey - 2, "#7FB3D5"); put(rx + 3, ey - 1, "#7FB3D5"); break;
    case "bloated": [lx, rx].forEach((x) => { put(x - 1, ey, f); put(x, ey, f); put(x + 1, ey, f); }); frown(); sym(3, my, body); sym(2, my, body); break;
    case "dead": [lx, rx].forEach((x) => { put(x - 1, ey - 1, f); put(x + 1, ey - 1, f); put(x, ey, f); put(x - 1, ey + 1, f); put(x + 1, ey + 1, f); }); flat(); break;
    default: break;
  }
  if (beak) { sym(6, my - 1, BEAK); sym(7, my - 1, BEAK); sym(7, my, BEAK); }
  if (s === "cat" && mood !== "dead") { put(lx - 3, my - 1, f); put(rx + 3, my - 1, f); }
  if (s === "dog") sym(7, my - 1, accent);
  if (s === "gremlin" && mood !== "dead") sym(lx + 1, my + 1, FACE);
  const size = N * px;
  return `<svg class="pet-sprite ${mood}" viewBox="0 0 ${N} ${N}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="${p.word}">${
    [...grid].map(([k, c]) => { const [x, y] = k.split(","); return `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`; }).join("")}</svg>`;
};

// A little stone cross for the graveyard.
export const graveSprite = (px = 4) => {
  const rows = [
    "................",
    "......####......",
    "......#..#......",
    "......#..#......",
    "...####..####...",
    "...#........#...",
    "...####..####...",
    "......#..#......",
    "......#..#......",
    "......#..#......",
    "......#..#......",
    "......#..#......",
    "....########....",
    "...#........#...",
    "..##############",
    "................",
  ];
  const cells = [];
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === "#") cells.push([x, y, "#6B5E55"]); else if (y > 0 && y < 14 && rows[y].slice(0, x).includes("#") && rows[y].slice(x).includes("#")) cells.push([x, y, "#C9B8A6"]); }));
  const size = 16 * px;
  return `<svg class="grave" viewBox="0 0 16 16" width="${size}" height="${size}" shape-rendering="crispEdges" aria-hidden="true">${cells.map(([x, y, c]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`).join("")}</svg>`;
};

// Same answer on every phone for the same kid and day: a fixed hash, not Math.random.
const roll = (str, n) => { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) % n; };

// Is this kid bumped up the washing ladder today?
// Once they lose their pet (or start without one), the app picks ONE hidden day somewhere 1–4 weeks later.
// After that bump, it picks the next one 1–4 weeks on, and so on, until they have a live pet again.
// Picked from a fixed hash of the kid and the day they lost it, so it's the same on every phone.
export const BUMP_MIN = 7, BUMP_MAX = 28;
export const bumpDays = (kid, noPetFrom, upto) => {
  const out = []; let d = noPetFrom;
  for (let n = 0; n < 60; n++) {
    d = addDays(d, BUMP_MIN + roll(`${kid}|${noPetFrom}|${n}`, BUMP_MAX - BUMP_MIN + 1));
    if (d > upto) break;
    out.push(d);
  }
  return out;
};
export const petBump = (ev, kid, day) => {
  if (!KIDS.includes(kid)) return false;
  const p = petState(ev, kid, day);
  if (p.stage === "alive") return false;
  const reset = ev.filter((e) => e.type === "reset").sort((a, b) => a.ts - b.ts).pop();
  const noPetFrom = p.stage === "dead" ? addDays(p.diedOn, 1) : reset ? reset.date : null;   // first day with no live pet
  if (!noPetFrom) return false;
  return bumpDays(kid, noPetFrom, day).includes(day);
};

// The little bowl beside the pet. When you've just fed it, food drops in and then gets eaten (CSS does the motion).
export const bowlSprite = (px = 4, feeding = false) => {
  const rows = [
    "................",
    "................",
    "..############..",
    "..############..",
    "...##########...",
    "....########....",
    ".....######.....",
    "....########....",
  ];
  const cells = [];
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === "#") cells.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${y < 4 ? "#6C151E" : "#8E2A33"}"/>`); }));
  const food = [[4, 1], [5, 0], [6, 1], [7, 1], [8, 0], [9, 1], [10, 1], [11, 1], [5, 1], [8, 1], [3, 1], [12, 1], [6, 0], [10, 0]]
    .map(([x, y]) => `<rect x="${x}" y="${y + 1}" width="1" height="1" fill="#C98A1B"/>`).join("");
  const w = 16 * px, h = 8 * px;
  return `<svg class="bowl${feeding ? " feeding" : ""}" viewBox="0 0 16 8" width="${w}" height="${h}" shape-rendering="crispEdges" aria-label="Food bowl"><g class="kibble">${food}</g>${cells.join("")}</svg>`;
};

// ---------- plants: 16×16 pixel pot plants, drawn as SVG ----------
const PLANT_ART = {
  chrysanthemum: [
    "................",
    "......YOY.......",
    ".....YOOOY......",
    "....YOOYOOY.....",
    ".....YOOOY......",
    "......YOY.......",
    ".......G........",
    "..LL...G...LL...",
    "...LLL.G.LLL....",
    ".....LLGLL......",
    ".......G........",
    "....pPPPPPPp....",
    ".....PPPPPP.....",
    ".....PPPPPP.....",
    "......PPPP......",
    "................"
  ],
  snake: [
    "................",
    ".......D........",
    "....D..DY...D...",
    "....DY.DY..DY...",
    "....DY.DY..DY...",
    "....DYDDYD.DY...",
    "....DYDDYDDDY...",
    "....DYDDYDDDY...",
    ".....DDDYDDY....",
    ".....DDDDDDD....",
    ".....DDDDDDD....",
    "....pPPPPPPPp...",
    ".....PPPPPPP....",
    ".....PPPPPPP....",
    "......PPPPP.....",
    "................"
  ],
  orchid: [
    "................",
    "........GG......",
    ".......G..KW....",
    "......G..KWWK...",
    ".....G....KK....",
    "....KW....G.....",
    "...KWWK...G.....",
    "....KK....G.....",
    "..........G.....",
    "...LLL...GLLL...",
    "..LLLLL..LLLLL..",
    "....pPPPPPPp....",
    ".....PPPPPP.....",
    ".....PPPPPP.....",
    "......PPPP......",
    "................"
  ],
  monstera: [
    "................",
    "..LLLL....DDDD..",
    ".LL.LLL..DD.DDD.",
    ".LLLL.L..DDD.DD.",
    ".LL.LLL..DD.DDD.",
    "..LLLLG..GDDDD..",
    "....LLG..GDD....",
    "......G..G......",
    "..DDD.G..G.LLL..",
    ".DD.DDGGGGLL.LL.",
    "..DDDD.GG.LLLL..",
    "....pPPPPPPp....",
    ".....PPPPPP.....",
    ".....PPPPPP.....",
    "......PPPP......",
    "................"
  ],
};
const PLANT_COL = { Y: "#E8C547", O: "#D98A1B", G: "#3E7A3F", L: "#5FA052", D: "#2A5C33", K: "#C9558C", W: "#F7E6F0", P: "#A0522D", p: "#7A3E22" };
export const plantSprite = (id, px = 4) => {
  const art = PLANT_ART[id]; if (!art) return "";
  const name = (PLANTS.find((x) => x.id === id) || {}).name || id;
  const cells = [];
  art.forEach((r, y) => [...r].forEach((ch, x) => { if (PLANT_COL[ch]) cells.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${PLANT_COL[ch]}"/>`); }));
  return `<svg class="plant" viewBox="0 0 16 16" width="${16 * px}" height="${16 * px}" shape-rendering="crispEdges" role="img" aria-label="${name}"><title>${name}</title>${cells.join("")}</svg>`;
};
