// The pet: one per kid, fed only by that kid's own signed-off jobs.
// Mood comes from how many days (not counting leave) since they last did something.
// Seven days with nothing and it dies; the next signed-off job hatches a new one.
import { KIDS } from "./config.js";
import { addDays, onLeave } from "./rules.js";

export const DIES_AFTER = 7;

// What counts as feeding: anything of theirs that Mum or Dad signed off.
const FEEDS = new Set(["signoff", "cooked", "helped", "claim_done", "weekend_done"]);
export const feeds = (ev, kid) => ev.filter((e) => FEEDS.has(e.type) && e.kid === kid && e.date);

const MOODS = [
  { max: 1, id: "happy", word: "Happy" },
  { max: 3, id: "peckish", word: "Peckish" },
  { max: 5, id: "grumpy", word: "Grumpy" },
  { max: DIES_AFTER - 1, id: "sick", word: "Sick" },
];

// Replays the days from the start (last Start fresh, or the first event) to today.
export const petState = (ev, kid, today) => {
  const fedDays = new Set(feeds(ev, kid).map((e) => e.date));
  const reset = ev.filter((e) => e.type === "reset").sort((a, b) => a.ts - b.ts).pop();
  const first = reset ? reset.date : ev.map((e) => e.date).filter(Boolean).sort()[0];
  let d = first && first <= today ? first : today;
  let stage = "egg", born = null, hungry = 0, lives = 0, deaths = 0, fedToday = false;
  for (;;) {
    const fed = fedDays.has(d);
    if (fed) {
      if (stage === "egg" || stage === "dead") { stage = "alive"; born = d; lives++; }
      hungry = 0;
    } else if (stage === "alive" && !onLeave(ev, kid, d) && d !== today) {
      hungry++;
      if (hungry >= DIES_AFTER) { stage = "dead"; deaths++; }
    }
    if (d === today) { fedToday = fed; break; }
    d = addDays(d, 1);
  }
  // Today hasn't finished yet, so only count it once it has (above). Show days unfed so far.
  const age = born ? Math.round((Date.parse(today) - Date.parse(born)) / 864e5) : 0;
  const mood = stage === "alive" ? MOODS.find((m) => hungry <= m.max) : null;
  const size = age >= 21 ? "adult" : age >= 7 ? "teen" : "baby";
  const name = (ev.filter((e) => e.type === "pet_name" && e.kid === kid).sort((a, b) => a.ts - b.ts).pop() || {}).name || null;
  return { kid, stage, mood: mood ? mood.id : stage, word: mood ? mood.word : stage === "dead" ? "Dead" : "Egg",
    hungry, age, size, lives, deaths, fedToday, name, daysLeft: stage === "alive" ? DIES_AFTER - hungry : null };
};

// A line with a bit of attitude.
export const petLine = (p) => {
  const n = p.name || "Your pet";
  switch (p.mood) {
    case "egg": return "Still an egg. Get a job signed off and it hatches.";
    case "happy": return p.fedToday ? `${n} is fed and smug about it.` : `${n} is doing fine. For now.`;
    case "peckish": return `${n} is getting peckish. A signed-off job sorts that.`;
    case "grumpy": return `${n} is hungry and not impressed with you.`;
    case "sick": return `${n} is sick. ${p.daysLeft === 1 ? "One day left." : `${p.daysLeft} days left.`} Do a job.`;
    case "dead": return `${n} died. Do a job and a new egg hatches.`;
    default: return "";
  }
};

// ---------- sprite: a tiny pixel creature drawn as SVG ----------
const COLOURS = { body: "#0F3D3A", sick: "#6E8F86", dead: "#C9B8A6", face: "#FBEBDB", cheek: "#E8A0A0", egg: "#F5DABF", eggLine: "#6C151E" };

export const petSprite = (p, px = 8) => {
  const N = 16, cells = [];
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < N && y < N) cells.push([x, y, c]); };
  const cx = 7.5;
  if (p.stage === "egg") {
    const inEgg = (x, y) => { const dx = (x - cx) / 5, dy = (y - 8.5) / (y < 8.5 ? 7 : 6); return dx * dx + dy * dy <= 1; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (inEgg(x, y)) {
      const edge = !inEgg(x - 1, y) || !inEgg(x + 1, y) || !inEgg(x, y - 1) || !inEgg(x, y + 1);
      put(x, y, edge ? COLOURS.eggLine : COLOURS.egg);
    }
    [[6, 6], [8, 8], [5, 10], [10, 10], [9, 5]].forEach(([x, y]) => put(x, y, COLOURS.body));
  } else {
    const r = p.size === "adult" ? 6.9 : p.size === "teen" ? 6.1 : 5.3;
    const cy = 15 - r - 1;
    const body = p.stage === "dead" ? COLOURS.dead : p.mood === "sick" ? COLOURS.sick : COLOURS.body;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x - cx) / r, dy = (y - cy) / (r * 0.92);
      if (dx * dx + dy * dy <= 1) put(x, y, body);
    }
    const top = Math.round(cy - r * 0.92);
    if (p.size !== "baby") { put(Math.round(cx - r * 0.55), top, body); put(Math.round(cx + r * 0.55), top, body);
      put(Math.round(cx - r * 0.55), top - 1, body); put(Math.round(cx + r * 0.55), top - 1, body); }
    if (p.size === "adult") { put(Math.round(cx - 3), 15, body); put(Math.round(cx + 3), 15, body); }
    const ey = Math.round(cy - 1), lx = Math.round(cx - 2), rx = Math.round(cx + 2), my = ey + 3;
    const f = p.stage === "dead" ? COLOURS.eggLine : COLOURS.face;
    switch (p.mood) {
      case "happy": [lx, rx].forEach((x) => { put(x - 1, ey + 1, f); put(x, ey, f); put(x + 1, ey + 1, f); });
        put(lx + 1, my, f); put(lx + 2, my + 1, f); put(rx - 2, my + 1, f); put(rx - 1, my, f);
        put(lx - 1, my - 1, COLOURS.cheek); put(rx + 1, my - 1, COLOURS.cheek); break;
      case "peckish": [lx, rx].forEach((x) => { put(x, ey, f); put(x, ey + 1, f); });
        for (let x = lx + 1; x <= rx - 1; x++) put(x, my, f); break;
      case "grumpy": put(lx - 1, ey - 1, f); put(lx, ey, f); put(rx + 1, ey - 1, f); put(rx, ey, f);
        put(lx, ey + 1, f); put(rx, ey + 1, f);
        put(lx + 1, my + 1, f); put(lx + 2, my, f); put(rx - 1, my + 1, f); put(rx - 2, my, f); break;
      case "sick": [lx, rx].forEach((x) => { put(x - 1, ey + 1, f); put(x, ey + 1, f); });
        put(lx + 1, my, f); put(lx + 2, my + 1, f); put(rx - 1, my, f); put(rx - 2, my + 1, f);
        put(rx + 3, ey - 2, "#7FB3D5"); put(rx + 3, ey - 1, "#7FB3D5"); break;
      case "dead": [lx, rx].forEach((x) => { put(x - 1, ey - 1, f); put(x + 1, ey - 1, f); put(x, ey, f); put(x - 1, ey + 1, f); put(x + 1, ey + 1, f); });
        for (let x = lx + 1; x <= rx - 1; x++) put(x, my, f); break;
    }
  }
  const s = N * px;
  return `<svg class="pet-sprite ${p.mood}" viewBox="0 0 ${N} ${N}" width="${s}" height="${s}" shape-rendering="crispEdges" role="img" aria-label="${p.word}">${
    cells.map(([x, y, c]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`).join("")}</svg>`;
};

export const allPets = (ev, today) => KIDS.map((k) => petState(ev, k, today));
