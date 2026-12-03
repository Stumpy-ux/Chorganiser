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

// ---------- dishes ----------
// Each job (washing, putting away) moves up its own ladder as soon as it's signed off.
// As many loads a day as needed — no lunch/dinner split.
const isCompletion = (e, job) => (e.type === "signoff" || e.type === "parentdid") && e.job === job;
const lastCompletion = (ev, job) => ev.filter((e) => isCompletion(e, job)).sort((a, b) => a.ts - b.ts).pop() || null;
const latest = (list) => list.sort((a, b) => a.ts - b.ts).pop() || null;

// Who's up now on each job.
// - Cooked: if a kid cooked while holding a job, that job stays with them until Mum or Dad cover it.
// - Reassign: Mum or Dad can give the current turn to someone else.
// - Otherwise the top of the ladder who's home. Nobody is shown on both jobs while someone else is home:
//   the job that has been waiting longer keeps the person, the other goes to the next one down.
export const assignment = (ev, day) => {
  const info = JOBS.map((job) => {
    const last = lastCompletion(ev, job.id);
    const since = last ? last.ts : -Infinity;
    const cook = latest(ev.filter((e) => e.type === "cooked" && e.ts > since && (e.jobs || []).includes(job.id)));
    const re = latest(ev.filter((e) => e.type === "reassign" && e.job === job.id && e.ts > since));
    const home = ladder(ev, job.id).filter((k) => !onLeave(ev, k, day));
    return { id: job.id, since, fixed: cook ? cook.kid : re ? re.to : null, home };
  });
  const out = {};
  // Fixed holders first, then the job waiting longest gets first pick.
  const order = [...info].sort((a, b) => (a.fixed ? 0 : 1) - (b.fixed ? 0 : 1) || a.since - b.since);
  const taken = new Set();
  for (const j of order) {
    out[j.id] = j.fixed || j.home.find((k) => !taken.has(k)) || j.home[0] || null;
    if (out[j.id]) taken.add(out[j.id]);
  }
  return out;
};

// Status of who's up now on each job.
export const jobStatus = (ev, day) => {
  const who = assignment(ev, day);
  return JOBS.map((job) => {
    const kid = who[job.id];
    const last = lastCompletion(ev, job.id);
    const since = last ? last.ts : -Infinity;
    const cooked = kid ? latest(ev.filter((e) => e.type === "cooked" && e.kid === kid && e.ts > since && (e.jobs || []).includes(job.id))) : null;
    const pushed = latest(ev.filter((e) => e.type === "push" && e.job === job.id && e.ts > since && e.date === day));
    // Kid has tapped "I've done it" — waiting for Mum or Dad.
    const claimed = kid ? latest(ev.filter((e) => e.type === "done_claim" && e.job === job.id && e.kid === kid && e.ts > since)) : null;
    let state = "todo";
    if (cooked) state = "cooked";
    else if (claimed) state = "claimed";
    else if (pushed) state = "pushed";
    return { job, kid, state, cooked, pushed, claimed, last };
  });
};

// Everything signed off today (for the "done today" list).
export const loadsToday = (ev, day) =>
  ev.filter((e) => JOBS.some((j) => isCompletion(e, j.id)) && e.date === day).sort((a, b) => a.ts - b.ts);

// Jobs a kid is up for right now (used when logging that they cooked).
export const jobsHeld = (ev, kid, day) => {
  const who = assignment(ev, day);
  return JOBS.filter((j) => who[j.id] === kid).map((j) => j.id);
};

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
