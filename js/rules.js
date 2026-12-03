// The Chorganiser — the rules. Pure functions: events in, answers out.
// Every action in the app is saved as an event. Nothing else is stored,
// so the ladder, who's up, and the log are all worked out from the record.

import { KIDS, JOBS, WEEKEND_CHORES, CLAIM_JOBS, RECYCLING_MONDAY, FLAG_WINDOW, FLAG_SHARE } from "./config.js";

// ---------- dates (local, YYYY-MM-DD) ----------
export const dateKey = (d = new Date()) => {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
};
export const parseKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
const dayDiff = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000);

// ---------- events ----------
// Remove events that were undone, and the undo events themselves.
// A "reset" (Start fresh) hides everything recorded before it. Undoing the reset brings it all back.
export const live = (events) => {
  const undone = new Set(events.filter((e) => e.type === "undo").map((e) => e.target));
  const ev = events.filter((e) => e.type !== "undo" && !undone.has(e.id));
  const reset = ev.filter((e) => e.type === "reset").sort((a, b) => a.ts - b.ts).pop();
  return reset ? ev.filter((e) => e.ts >= reset.ts) : ev;
};

export const lastReset = (ev) => ev.filter((e) => e.type === "reset").sort((a, b) => a.ts - b.ts).pop() || null;

// ---------- leave ----------
// Leave runs from a date + time to a date + time (e.g. 6 pm Sunday to 10 am Wednesday).
// Only FULL days away count: the day someone leaves and the day they get back, they're still on the dishes.
// (Older leave saved with a time block is still understood.)
const OLD_BLOCKS = { all: ["00:00", "23:59"], morning: ["06:00", "12:00"], afternoon: ["12:00", "17:00"], evening: ["17:00", "23:59"] };
export const leaveSpan = (e) => {
  const b = OLD_BLOCKS[e.block] || OLD_BLOCKS.all;
  return { start: `${e.from}T${e.fromTime || b[0]}`, end: `${e.to}T${e.toTime || b[1]}` };
};
export const onLeaveAt = (ev, kid, day, hhmm) => {
  const t = `${day}T${hhmm}`;
  return ev.some((e) => e.type === "leave" && e.kid === kid && (({ start, end }) => start <= t && t < end)(leaveSpan(e)));
};
export const onLeave = (ev, kid, day) =>
  ev.some((e) => e.type === "leave" && e.kid === kid && (({ start, end }) => start <= `${day}T00:00` && end >= `${day}T23:59`)(leaveSpan(e)));
// Any part of the day away (for the calendar).
export const awayAnyTime = (ev, kid, day) =>
  ev.some((e) => e.type === "leave" && e.kid === kid && (({ start, end }) => start < `${day}T23:59` && end > `${day}T00:00`)(leaveSpan(e)));

// Kids ask for leave; it only counts once Mum or Dad approve it (which creates a "leave" event).
export const leaveRequests = (ev) =>
  ev.filter((e) => e.type === "leave_request" &&
    !ev.some((x) => (x.type === "leave" || x.type === "leave_decline") && x.requestId === e.id))
    .sort((a, b) => a.from.localeCompare(b.from));

export const leaveList = (ev, fromDay) =>
  ev.filter((e) => e.type === "leave" && e.to >= fromDay).sort((a, b) => a.from.localeCompare(b.from));

// ---------- ladder ----------
// Seed order (used only until someone has a record). Offset so the two ladders don't start in step.
// After a Start fresh, Mum or Dad choose who is first on each job; the rest follow in order.
const seed = (ev, jobIndex) => {
  const r = lastReset(ev);
  const first = r && r.start && r.start[JOBS[jobIndex].id];
  const offset = first && KIDS.includes(first) ? KIDS.indexOf(first) : jobIndex;
  return KIDS.map((_, i) => KIDS[(i + offset) % KIDS.length]);
};

// Events that count as a kid "doing" a job (they drop to the bottom).
const counts = (e, job) =>
  (e.type === "signoff" && e.job === job) ||
  (e.type === "cooked" && Array.isArray(e.jobs) && e.jobs.includes(job));

// Ladder order for a job, using everything recorded up to time `maxTs` (default: everything).
// Top = has done this job the FEWEST times (since the last Start fresh); ties go to whoever did it longest ago.
// So someone back from leave stays at the top until they've caught up their turns.
export const ladder = (ev, jobId, maxTs = Infinity) => {
  const jobIndex = JOBS.findIndex((j) => j.id === jobId);
  const order = seed(ev, jobIndex);
  const last = {}, n = {};
  for (const e of ev) {
    if (!e.kid || e.ts > maxTs || !counts(e, jobId)) continue;
    n[e.kid] = (n[e.kid] || 0) + 1;
    if (!last[e.kid] || e.ts > last[e.kid]) last[e.kid] = e.ts;
  }
  return [...order].sort((a, b) => {
    if ((n[a] || 0) !== (n[b] || 0)) return (n[a] || 0) - (n[b] || 0);
    const la = last[a] || 0, lb = last[b] || 0;
    if (la !== lb) return la - lb;
    return order.indexOf(a) - order.indexOf(b);
  });
};

// ---------- loads ----------
// Dishes work in LOADS, not days: one washer + one put-away per load, as many loads a day as needed.
// A load is finished when both halves are done (signed off, or "I did it" by Mum or Dad).
// The next load's pair is then taken from the ladders as they stood when the last load finished.
const isCompletion = (e, job) => (e.type === "signoff" || e.type === "parentdid") && e.job === job;

export const loadState = (ev) => {
  const comp = {};
  for (const j of JOBS) comp[j.id] = ev.filter((e) => isCompletion(e, j.id)).sort((a, b) => a.ts - b.ts);
  const L = Math.min(...JOBS.map((j) => comp[j.id].length)); // loads fully finished
  const r = lastReset(ev);
  const startTs = L === 0 ? (r ? r.ts : -Infinity) : Math.max(...JOBS.map((j) => comp[j.id][L - 1].ts));
  return { comp, L, startTs };
};

// Who holds each half of the current load. One job each per load, so catching up is spread out:
// if the top person already has the other half, the next person home takes this one.
// Only if nobody else is home does one kid get both. A parent "reassign" overrides this for the current load.
export const assignment = (ev, day) => {
  const { startTs } = loadState(ev);
  const out = {};
  const taken = new Set();
  for (const job of JOBS) {
    const re = ev.filter((e) => e.type === "reassign" && e.job === job.id && e.ts > startTs).sort((a, b) => a.ts - b.ts).pop();
    if (re) { out[job.id] = re.to; taken.add(re.to); continue; }
    const home = ladder(ev, job.id, startTs).filter((k) => !onLeave(ev, k, day));
    out[job.id] = home.find((k) => !taken.has(k)) || home[0] || null;
    if (out[job.id]) taken.add(out[job.id]);
  }
  return out;
};

// Status of each half of the current load.
export const jobStatus = (ev, day) => {
  const { comp, L, startTs } = loadState(ev);
  const who = assignment(ev, day);
  return JOBS.map((job) => {
    const kid = who[job.id];
    const done = comp[job.id][L] || null;
    const cooked = kid ? ev.filter((e) => e.type === "cooked" && e.kid === kid && e.ts > startTs && (e.jobs || []).includes(job.id)).pop() || null : null;
    const pushed = ev.filter((e) => e.type === "push" && e.job === job.id && e.ts > startTs && e.date === day).pop() || null;
    // Kid has tapped "I've done it" on this half of the current load — waiting for Mum or Dad.
    const claimed = !done && kid ? ev.filter((e) => e.type === "done_claim" && e.job === job.id && e.kid === kid && e.ts > startTs).pop() || null : null;
    let state = "todo";
    if (done && done.type === "signoff") state = "done";
    else if (done) state = cooked ? "cooked_covered" : "parentdid";
    else if (cooked) state = "cooked";
    else if (claimed) state = "claimed";
    else if (pushed) state = "pushed";
    return { job, kid, state, signoff: done && done.type === "signoff" ? done : null, parentDid: done && done.type === "parentdid" ? done : null, cooked, pushed, claimed, load: L + 1 };
  });
};

// Loads finished today (for the "done today" list).
export const loadsToday = (ev, day) => {
  const { comp } = loadState(ev);
  return JOBS.flatMap((j) => comp[j.id].filter((e) => e.date === day)).sort((a, b) => a.ts - b.ts);
};

// Halves of the current load a kid holds and hasn't done yet (used when logging that they cooked).
export const jobsHeld = (ev, kid, day) =>
  jobStatus(ev, day).filter((s) => s.kid === kid && !s.signoff && !s.parentDid).map((s) => s.job.id);

// Extra loads of dishes Mum or Dad do outside the ladder (e.g. a lunchtime load). Logged, ladder unaffected.
export const extraLoads = (ev, day) => ev.filter((e) => e.type === "extra_dishes" && e.date === day).sort((a, b) => a.ts - b.ts);

// ---------- dinner & help ----------
export const dinnerToday = (ev, day) => ({
  cooked: ev.filter((e) => e.type === "cooked" && e.date === day),
  helped: ev.filter((e) => e.type === "helped" && e.date === day),
});

// ---------- claim jobs ----------
// Pending = a kid has said they're on it; done = a parent signed it off (or logged it).
export const claimStatus = (ev, jobId, day) => {
  const done = ev.filter((e) => e.type === "claim_done" && e.job === jobId && e.date === day).sort((a, b) => a.ts - b.ts).pop();
  const pending = ev.filter((e) => e.type === "claim" && e.job === jobId && e.date === day && !ev.some((d) => d.type === "claim_done" && d.claimId === e.id)).sort((a, b) => a.ts - b.ts).pop();
  return { done, pending };
};

// Parents-only imbalance flag over the last N claim jobs done by kids.
export const imbalance = (ev) => {
  const ids = new Set(CLAIM_JOBS.map((c) => c.id));
  const recent = ev.filter((e) => e.type === "claim_done" && ids.has(e.job) && KIDS.includes(e.kid))
    .sort((a, b) => b.ts - a.ts).slice(0, FLAG_WINDOW);
  const tally = Object.fromEntries(KIDS.map((k) => [k, 0]));
  recent.forEach((e) => tally[e.kid]++);
  const top = KIDS.reduce((a, b) => (tally[b] > tally[a] ? b : a));
  const flagged = recent.length >= 4 && tally[top] > FLAG_SHARE * recent.length;
  return { flagged, top, tally, total: recent.length };
};

// ---------- weekend ----------
// The weekend a day belongs to, keyed by its Saturday. Mon–Fri look ahead to the coming weekend.
export const weekendKey = (day) => {
  const dow = parseKey(day).getDay(); // 0 Sun .. 6 Sat
  if (dow === 6) return day;
  if (dow === 0) return addDays(day, -1);
  return addDays(day, 6 - dow);
};

// Pick order rotates every weekend.
export const pickOrder = (wk) => {
  const n = Math.floor(dayDiff("2026-01-03", wk) / 7); // 3 Jan 2026 was a Saturday
  const r = ((n % KIDS.length) + KIDS.length) % KIDS.length;
  return KIDS.map((_, i) => KIDS[(i + r) % KIDS.length]);
};

export const weekendPicks = (ev, wk) => ev.filter((e) => e.type === "weekend_pick" && e.weekend === wk);

// What a kid may do on the weekend screen.
export const weekendState = (ev, wk) => {
  const picks = weekendPicks(ev, wk);
  const prev = weekendPicks(ev, addDays(wk, -7));
  const order = pickOrder(wk);
  const away = (k) => onLeave(ev, k, wk) && onLeave(ev, k, addDays(wk, 1));
  const hasPicked = (k) => picks.some((p) => p.kid === k && !p.extra);
  const turn = order.find((k) => !hasPicked(k) && !away(k)) || null; // null = everyone has picked
  const chores = WEEKEND_CHORES.map((c) => {
    const pick = picks.find((p) => p.chore === c.id);
    const done = pick && ev.find((e) => e.type === "weekend_done" && e.pickId === pick.id);
    const claimed = pick && !done ? ev.filter((e) => e.type === "weekend_claim" && e.pickId === pick.id).pop() || null : null;
    return { chore: c, pick, done, claimed };
  });
  const lastWeek = (k) => prev.filter((p) => p.kid === k).map((p) => p.chore);
  return { order, turn, chores, lastWeek, hasPicked, away };
};

// Can this kid pick this chore right now?
export const canPick = (ev, wk, kid, choreId) => {
  const s = weekendState(ev, wk);
  const c = s.chores.find((x) => x.chore.id === choreId);
  if (!c || c.pick) return { ok: false, why: "taken" };
  if (s.turn) {
    if (s.turn !== kid) return { ok: false, why: "not your turn" };
    if (s.lastWeek(kid).includes(choreId)) return { ok: false, why: "you did this last weekend" };
    return { ok: true, extra: false };
  }
  return { ok: true, extra: true }; // everyone has picked — leftovers are open
};

// Recycling goes out every second Monday.
export const recyclingWeek = (wk) => {
  if (!RECYCLING_MONDAY) return null;
  const monday = addDays(wk, 2);
  return Math.abs(dayDiff(RECYCLING_MONDAY, monday)) % 14 === 0;
};

// ---------- log ----------
export const logGroups = (ev, today, days = 21) => {
  const from = addDays(today, -days);
  const shown = new Set(["signoff", "parentdid", "cooked", "helped", "push", "reassign", "claim_done", "weekend_pick", "weekend_done", "leave", "leave_request", "leave_decline", "reset", "extra_dishes"]);
  const rows = ev.filter((e) => shown.has(e.type) && (e.date || e.from || "") >= from).sort((a, b) => b.ts - a.ts);
  const groups = [];
  for (const e of rows) {
    const d = e.date || e.weekend || e.from;
    let g = groups.find((x) => x.date === d);
    if (!g) groups.push((g = { date: d, rows: [] }));
    g.rows.push(e);
  }
  return groups.sort((a, b) => b.date.localeCompare(a.date));
};
