// The Chorganiser — the rules. Pure functions: events in, answers out.
// Every action in the app is saved as an event. Nothing else is stored,
// so the ladder, who's up, and the log are all worked out from the record.

import { KIDS, JOBS, WEEKEND_CHORES, CLAIM_JOBS, RECYCLING_MONDAY, FLAG_WINDOW, FLAG_SHARE, PET_ON } from "./config.js";
import { petBump } from "./pet.js";   // used at call time only (pet.js imports from here too)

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
// Reshuffle ladders: like Start fresh, but for the two dishes ladders only. Log, pets, points, leave all stay.
export const lastLadderReset = (ev) => ev.filter((e) => e.type === "reset" || e.type === "ladder_reset").sort((a, b) => a.ts - b.ts).pop() || null;

// ---------- leave ----------
// Leave runs from a date + time to a date + time (e.g. 6 pm Sunday to 10 am Wednesday).
// Full days away count. The day someone leaves / gets back is Mum or Dad's call (offStart / offEnd).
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
// Mum or Dad can also mark the day they leave (offStart) and/or the day they get back (offEnd) as off dishes.
export const onLeave = (ev, kid, day) =>
  ev.some((e) => e.type === "leave" && e.kid === kid && (
    (({ start, end }) => start <= `${day}T00:00` && end >= `${day}T23:59`)(leaveSpan(e))
    || (e.offStart && day === e.from) || (e.offEnd && day === e.to)));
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
// After a Start fresh or a Reshuffle, Mum or Dad choose who is first on each job; the rest follow in order.
const seed = (ev, jobIndex) => {
  const r = lastLadderReset(ev);
  const first = r && r.start && r.start[JOBS[jobIndex].id];
  const offset = first && KIDS.includes(first) ? KIDS.indexOf(first) : jobIndex;
  return KIDS.map((_, i) => KIDS[(i + offset) % KIDS.length]);
};

// Events that count as a kid "doing" a job (they drop to the bottom).
const counts = (e, job) =>
  (e.type === "signoff" && e.job === job) ||
  ((e.type === "cooked" || e.type === "helped") && Array.isArray(e.jobs) && e.jobs.includes(job)); // helping with dinner counts like cooking

// Ladder order for a job, using everything recorded up to time `maxTs` (default: everything).
// Top = has done this job the FEWEST times (since the last Start fresh); ties go to whoever did it longest ago.
// So someone back from leave stays at the top until they've caught up their turns.
export const ladder = (ev, jobId, maxTs = Infinity) => {
  const jobIndex = JOBS.findIndex((j) => j.id === jobId);
  const r = lastLadderReset(ev.filter((e) => e.ts <= maxTs));
  const order = seed(ev.filter((e) => e.ts <= maxTs), jobIndex);
  const last = {}, n = {};
  for (const e of ev) {
    const who = e.payback ? e.for : e.kid;   // a turn paid back after leave counts for whoever was due it (their night off)
    if (!who || e.ts > maxTs || (r && e.ts < r.ts) || !counts(e, jobId)) continue;   // turns before a reshuffle don't count
    n[who] = (n[who] || 0) + 1;
    if (!last[who] || e.ts > last[who]) last[who] = e.ts;
  }
  return [...order].sort((a, b) => {
    if ((n[a] || 0) !== (n[b] || 0)) return (n[a] || 0) - (n[b] || 0);
    const la = last[a] || 0, lb = last[b] || 0;
    if (la !== lb) return la - lb;
    return order.indexOf(a) - order.indexOf(b);
  });
};

// ---------- leave: the shadow ladder ----------
// From SHADOW_FROM, someone on booked leave stays on the ladder. When it's their turn, whoever covers it
// (Mum, Dad or another kid) is signed off for them: the turn counts as theirs, so the ladder moves on as if
// they were home, the person covering gets the points, and they owe one turn.
// Back home, they're brought to the top once a day until they've paid back every owed turn.
// Whoever was due that turn gets it off (it counts as theirs).
export const SHADOW_FROM = "2026-12-11";
export const owedTurns = (ev, kid, job) => {
  const mine = (e) => e.type === "signoff" && e.kid === kid && (!job || e.job === job);
  return Math.max(0, ev.filter((e) => mine(e) && e.coveredBy).length - ev.filter((e) => mine(e) && e.payback).length);
};

// The covered turns still owed, oldest first (each payback clears the oldest one for that job).
export const owedList = (ev, kid) => {
  const mine = ev.filter((e) => e.type === "signoff" && e.kid === kid).sort((a, b) => a.ts - b.ts);
  return JOBS.flatMap((j) => mine.filter((e) => e.job === j.id && e.coveredBy)
    .slice(mine.filter((e) => e.job === j.id && e.payback).length)).sort((a, b) => a.ts - b.ts);
};

// ---------- dishes ----------
// Dishes work in LOADS. Each load has its own washer and its own putter-away.
// - When a load's washing is signed off, the next load starts straight away with the next washer.
// - Every load keeps its own put-away person until that put-away is signed off,
//   so nobody gets stuck putting away two people's loads.
// - When a load starts, anyone still putting away an earlier load is skipped (if someone else is home).
// - As many loads a day as needed — no lunch/dinner split.
const WASH = "wash", AWAY = "away";
const isDone = (e, job) => (e.type === "signoff" || e.type === "parentdid") && e.job === job;

export const dishState = (ev, day) => {
  const sorted = [...ev].sort((a, b) => a.ts - b.ts);
  const loads = [];                                   // loads whose washing is finished
  let cur = { start: -Infinity, fixed: {}, awayEv: null }; // the load being washed now
  const upto = (ts) => sorted.filter((e) => e.ts < ts);   // strictly before: who held it when this happened
  const pending = () => loads.filter((l) => !l.awayEv);

  // Who has the current load just before time `ts`, on day `d`. A simple ladder:
  // - Washing: the top of the washing ladder (kids at home).
  // - Putting away: the top of the putting-away ladder, never the same person as the washer. Anyone who already
  //   has a put-away still to do has had their go, so the next load goes to the next person down (busy or not);
  //   once everyone has one, back to the top.
  // Signing a job off drops you to the bottom of that ladder. Nothing else moves it.
  const resolve = (ts, d, parentWashed = false, actualWasher = null) => {
    const before = upto(ts);
    // On their day back, someone is back in the ladder from the time their leave ends (even if the day was ticked off).
    const at = Number.isFinite(ts) ? new Date(ts) : new Date();
    const clockAt = `${dateKey(at)}T${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
    const clock = clockAt.slice(0, 10) === d ? clockAt : `${d}T00:00`;   // only "now" on the day itself
    const backNow = (k) => ev.some((e) => e.type === "leave" && e.kid === k && e.to === d && leaveSpan(e).end <= clock);
    const away = (k) => onLeave(ev, k, d) && !backNow(k);
    const shadow = d >= SHADOW_FROM;   // on leave you stay on the ladder, and your turns get covered
    const home = (job) => ladder(before, job).filter((k) => shadow || !away(k));
    // Back from leave and owing turns: top of the ladder, once a day (washing first, then putting away).
    const paidToday = (k) => before.some((e) => e.type === "signoff" && e.payback && e.kid === k && (e.date || day) === d);
    const owes = (k, job) => !away(k) && !paidToday(k) && owedTurns(before, k, job) > 0;
    // No live pet: a kid can be bumped to the top of washing for the day (until they've washed once that day).
    const bumped = bumpedOn(ev, d).filter((k) => !away(k) && !before.some((e) => isDone(e, WASH) && e.kid === k && (e.date || day) === d));
    const natWash = [...bumped, ...home(WASH).filter((k) => !bumped.includes(k))];
    const payWash = KIDS.filter((k) => owes(k, WASH));
    const washOrder = [...payWash, ...natWash.filter((k) => !payWash.includes(k))];
    const washer = actualWasher || cur.fixed[WASH] || washOrder[0] || null;
    const dueFor = (list, payer, not) => list.find((k) => k !== payer && k !== not && !away(k)) || null;   // whoever gets the night off
    const washPayback = !actualWasher && !cur.fixed[WASH] && payWash.includes(washer) ? { for: dueFor(natWash, washer) } : null;
    const held = (k) => pending().filter((l) => l.putter === k).length;
    const natAway = home(AWAY).filter((k) => !(cur.excl || []).includes(k))
      .map((k, i) => [k, held(k), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([k]) => k);
    const payAway = KIDS.filter((k) => k !== washer && owes(k, AWAY) && !owes(k, WASH) && !held(k));
    const awayOrder = [...payAway, ...natAway.filter((k) => !payAway.includes(k))];
    // (If Mum or Dad did the washing, the kid on the washing card didn't wash it, so they can put it away.)
    const putter = cur.awayEv ? cur.awayEv.kid : cur.fixed[AWAY] || awayOrder.find((k) => parentWashed || k !== washer) || awayOrder[0] || null;
    const awayPayback = !cur.awayEv && !cur.fixed[AWAY] && payAway.includes(putter) ? { for: dueFor(natAway, putter, washer) } : null;
    return { washer, putter, washPayback, awayPayback, awayKids: shadow ? KIDS.filter(away) : [] };
  };

  for (const e of sorted) {
    if (isDone(e, WASH)) {
      const byParent = e.type === "parentdid";
      // The load is labelled with who was actually signed off for the washing (not who the ladder expected).
      const h = resolve(e.ts, e.date || day, byParent, byParent ? null : e.kid);
      loads.push({ washer: byParent ? e.by || "Mum or Dad" : e.coveredBy ? `${e.coveredBy} (for ${e.kid})` : e.kid || h.washer, putter: h.putter, awayPayback: h.awayPayback, washEv: e, awayEv: cur.awayEv, start: cur.start, cooked: cur.cookedAway || null });
      cur = { start: e.ts, fixed: {}, awayEv: null };
    } else if (isDone(e, AWAY)) {
      const target = e.load ? pending().find((l) => l.washEv.id === e.load) : null;   // Mum or Dad clearing one particular load
      const mine = target || pending().find((l) => l.putter === e.kid);
      const waiting = pending().find((l) => !l.putter);   // a washed load whose put-away was waiting for someone free
      if (target) target.awayEv = e;
      else if (!mine && waiting) { waiting.putter = e.kid; waiting.awayEv = e; }
      else if (mine) {
        mine.awayEv = e;
      }
      else if ([e.kid, null].includes(resolve(e.ts, e.date || day).putter) || !pending().length) { cur.awayEv = e; cur.fixed[AWAY] = e.kid; }
      else pending()[0].awayEv = e;
    } else if (e.type === "cooked" || e.type === "helped") {
      // The cook's job stays with them until Mum or Dad cover it.
      const h = resolve(e.ts, e.date || day);
      if ((e.jobs || []).includes(WASH) && h.washer === e.kid) cur.fixed[WASH] = e.kid;
      if ((e.jobs || []).includes(AWAY)) {
        const p = pending().find((l) => l.putter === e.kid);
        if (p) p.cooked = e; else if (h.putter === e.kid) { cur.fixed[AWAY] = e.kid; cur.cookedAway = e; }
      }
    } else if (e.type === "reassign") {
      if (e.job === WASH) cur.fixed[WASH] = e.to;
      else if (e.release) {
        // Put-away let go (its holder was pulled forward to wash): it goes to the next person down.
        delete cur.fixed[AWAY];
        cur.excl = [...(cur.excl || []), ...(e.exclude || [])];
      } else {
        const p = e.from ? pending().find((l) => l.putter === e.from) : pending()[0];
        if (p) p.putter = e.to;
        else { cur.fixed[AWAY] = e.to; cur.cookedAway = null; }
      }
    } else if (e.type === "push" && e.afterCook) {
      // The cook's turn already counts, so a pushed cook's job goes to whoever's next (today and tomorrow).
      for (const j of [WASH, AWAY]) if (e.job === j && cur.fixed[j] === e.kid) delete cur.fixed[j];
      if (e.job === AWAY) cur.cookedAway = null;
    }
  }
  const now = resolve(Infinity, day);
  return { loads, cur, now };
};

const latest = (list) => list.sort((a, b) => a.ts - b.ts).pop() || null;

// Status cards: washing for the current load, then each put-away still to do (oldest first),
// then the put-away for the current load.
export const jobStatus = (ev, day) => {
  const { loads, cur, now } = dishState(ev, day);
  const jobOf = (id) => JOBS.find((j) => j.id === id);
  const card = (jobId, kid, since, extra = {}) => {
    const cooked = kid ? latest(ev.filter((e) => (e.type === "cooked" || e.type === "helped") && e.kid === kid && e.ts > since && (e.jobs || []).includes(jobId))) : null;
    const claimed = kid ? latest(ev.filter((e) => e.type === "done_claim" && e.job === jobId && e.kid === kid && e.ts > since)) : null;
    const pushed = latest(ev.filter((e) => e.type === "push" && e.job === jobId && e.ts > since && e.date === day));
    const state = cooked ? "cooked" : claimed ? "claimed" : pushed ? "pushed" : "todo";
    return { job: jobOf(jobId), kid, state, cooked, claimed, pushed, ...extra };
  };
  const lastAway = (kid) => (latest(ev.filter((e) => isDone(e, AWAY) && e.kid === kid)) || { ts: -Infinity }).ts;
  const leave = (kid) => ({ onLeave: !!kid && now.awayKids.includes(kid) });
  const out = [card(WASH, now.washer, cur.start, { label: "This load", payback: now.washPayback, ...leave(now.washer) })];
  for (const l of loads.filter((x) => !x.awayEv)) {
    if (!l.putter) { out.push({ job: jobOf(AWAY), kid: null, state: "waiting", waitingFree: true, label: `Load washed by ${l.washer}`, washedBy: l.washer, load: l.washEv.id, loadDate: l.washEv.date }); continue; }
    out.push(card(AWAY, l.putter, Math.max(l.start, lastAway(l.putter)), { label: `Load washed by ${l.washer}`, washedBy: l.washer, washedAt: doneAt(ev, l.washEv), load: l.washEv.id, payback: l.awayPayback, ...leave(l.putter) }));
  }
  if (!cur.awayEv) {
    if (now.putter) out.push(card(AWAY, now.putter, Math.max(cur.start, lastAway(now.putter)), { label: "This load", payback: now.awayPayback, ...leave(now.putter) }));
    else out.push({ job: jobOf(AWAY), kid: null, state: "waiting", waitingFree: true, label: "This load" });
  }
  return out;
};

// Pulling someone forward to cover a cook's job: whoever's top of that job's ladder (home, not the cook).
// If they're already on the other job for this same load, they bounce over and that job goes to
// whoever's next on its ladder. Someone still putting away an earlier load is busy, so they're skipped.
// Returns { to, bounce: { job, from, to } | null }.
export const pullForward = (ev, day, jobId, cook) => {
  const st = jobStatus(ev, day);
  const other = jobId === WASH ? AWAY : WASH;
  const thisLoad = (j) => (st.find((s) => s.job.id === j && s.label === "This load") || {}).kid || null;
  const earlier = new Set(st.filter((s) => s.label !== "This load").map((s) => s.kid).filter(Boolean));
  const home = (j) => ladder(ev, j).filter((k) => k !== cook && !onLeave(ev, k, day));
  const to = home(jobId).find((k) => !earlier.has(k)) || null;
  if (!to) return { to: null, bounce: null };
  let bounce = null;
  if (thisLoad(other) === to) {
    // Their other job goes to the next free person on that ladder; if nobody's free, it waits for whoever frees up first.
    const sub = home(other).find((k) => k !== to && !earlier.has(k)) || null;
    bounce = { job: other, from: to, to: sub };
  }
  return { to, bounce };
};

// Who's up now: the current washer, and the first put-away still to do.
export const assignment = (ev, day) => {
  const st = jobStatus(ev, day);
  return { wash: st.find((s) => s.job.id === WASH).kid, away: (st.find((s) => s.job.id === AWAY) || {}).kid || null };
};

// Everything signed off today (for the "done today" list).
// When a dishes job was actually done: the moment the kid tapped "I've done it", if they did.
// Otherwise the sign-off time. Display only — the ladder and points still run on the sign-off.
export const doneAt = (ev, e) => {
  if (e.type !== "signoff" || e.coveredBy) return e.ts;
  const same = ev.filter((x) => x.kid === e.kid && x.job === e.job && x.ts < e.ts);
  const prev = Math.max(-Infinity, ...same.filter((x) => x.type === "signoff").map((x) => x.ts));
  const claim = latest(same.filter((x) => x.type === "done_claim" && x.ts > prev));
  return claim ? claim.ts : e.ts;
};

export const loadsToday = (ev, day) =>
  ev.filter((e) => (isDone(e, WASH) || isDone(e, AWAY)) && e.date === day).sort((a, b) => a.ts - b.ts);

// Jobs a kid is up for right now (used when logging that they cooked).
export const jobsHeld = (ev, kid, day) =>
  [...new Set(jobStatus(ev, day).filter((s) => s.kid === kid).map((s) => s.job.id))];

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
  const recent = ev.filter((e) => ((e.type === "claim_done" && ids.has(e.job)) || e.type === "free_done") && KIDS.includes(e.kid))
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
// - One kid picks first (rotates every weekend). Once they've picked it's a free-for-all.
// - Nobody takes a second chore until every kid at home has had one chore signed off as done.
export const weekendState = (ev, wk) => {
  const picks = weekendPicks(ev, wk);
  const prev = weekendPicks(ev, addDays(wk, -7));
  const order = pickOrder(wk);
  const away = (k) => onLeave(ev, k, wk) && onLeave(ev, k, addDays(wk, 1));
  const hasPicked = (k) => picks.some((p) => p.kid === k && !p.extra);
  const first = order.find((k) => !away(k)) || null;
  const turn = first && !hasPicked(first) ? first : null; // null = first pick made, free-for-all
  const chores = WEEKEND_CHORES.map((c) => {
    const pick = picks.find((p) => p.chore === c.id);
    const done = pick && ev.find((e) => e.type === "weekend_done" && e.pickId === pick.id);
    const claimed = pick && !done ? ev.filter((e) => e.type === "weekend_claim" && e.pickId === pick.id).pop() || null : null;
    return { chore: c, pick, done, claimed };
  });
  // Rotation: once you've done a chore, you can't pick it again until you've done all the others.
  const history = (k) => ev.filter((e) => e.type === "weekend_pick" && e.kid === k && !e.extra && e.weekend < wk
      && ev.some((d) => d.type === "weekend_done" && d.pickId === e.id))
    .sort((x, y) => (x.weekend < y.weekend ? -1 : x.weekend > y.weekend ? 1 : x.ts - y.ts)).map((e) => e.chore);
  const stillToDo = (k, choreId) => { // other chores k must do before choreId opens again
    const h = history(k), i = h.lastIndexOf(choreId);
    if (i < 0) return [];
    const since = h.slice(i + 1);
    return WEEKEND_CHORES.filter((c) => c.id !== choreId && !since.includes(c.id));
  };
  const homeKids = KIDS.filter((k) => !away(k));
  const allPicked = homeKids.every(hasPicked);
  return { order, first, turn, chores, stillToDo, hasPicked, away, allPicked };
};

// Can this kid pick this chore right now?
export const canPick = (ev, wk, kid, choreId) => {
  const s = weekendState(ev, wk);
  const c = s.chores.find((x) => x.chore.id === choreId);
  if (!c || c.pick) return { ok: false, why: "taken" };
  if (s.turn && s.turn !== kid) return { ok: false, why: `${s.turn} picks first` };
  if (!s.hasPicked(kid)) {
    const need = s.stillToDo(kid, choreId);
    if (need.length) {
      // If every chore this kid is due for is already taken, let them have this one rather than be stuck.
      const dueFree = s.chores.some((x) => !x.pick && !s.stillToDo(kid, x.chore.id).length);
      if (dueFree) return { ok: false, why: `do ${need.map((c) => c.name.toLowerCase()).join(", ")} first` };
    }
    return { ok: true, extra: false };
  }
  if (!s.allPicked) return { ok: false, why: "everyone picks one first" };
  return { ok: true, extra: true };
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
  const shown = new Set(["free_done", "signoff", "parentdid", "cooked", "helped", "push", "reassign", "claim_done", "weekend_pick", "weekend_done", "leave", "leave_request", "leave_decline", "reset", "ladder_reset", "extra_dishes", "points_set", "plant_buy"]);
  const rows = ev.filter((e) => shown.has(e.type) && (e.date || e.from || "") >= from).map((e) => [e, doneAt(ev, e)]).sort((a, b) => b[1] - a[1]);
  const groups = [];
  for (const [e, done] of rows) {
    // A job signed off late goes under the day it was done.
    const d = done !== e.ts ? dateKey(new Date(done)) : e.date || e.weekend || e.from;
    let g = groups.find((x) => x.date === d);
    if (!g) groups.push((g = { date: d, rows: [] }));
    g.rows.push(e);
  }
  return groups.sort((a, b) => b.date.localeCompare(a.date));
};

// Kids bumped up the washing ladder today for having no live pet (see pet.js).
const bumpMemo = new WeakMap();
export const bumpedOn = (ev, day) => {
  if (!PET_ON) return [];
  let m = bumpMemo.get(ev); if (!m) { m = new Map(); bumpMemo.set(ev, m); }
  if (!m.has(day)) m.set(day, KIDS.filter((k) => petBump(ev, k, day)));
  return m.get(day);
};
