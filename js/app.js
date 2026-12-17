// The Chorganiser — screens.
import { PET_ON, KIDS, PARENTS, JOBS, WEEKEND_CHORES, CLAIM_JOBS, VERSION } from "./config.js";
import * as R from "./rules.js";
import { RULES } from "./rules-text.js";
import { petState, petLine, petSprite, graveSprite, bowlSprite, plantSprite, PLANTS, allPets, awardLine, SPECIES, NEW_PET, GROWN_AT, DRAIN, DRAIN_LAZY, LAZY_DAYS, MEAL, FULL, BOWL } from "./pet.js";
import { openStore, hashPin } from "./store.js";

const $app = document.getElementById("app");
const S = {
  store: null, events: [], me: localStorage.getItem("chorganiser:me") || null,
  screen: "today", sheet: null, signin: null, monthOffset: 0, msg: "",
};
const isParent = () => PARENTS.includes(S.me);
const today = () => R.dateKey();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const time = (ts) => new Date(ts).toLocaleTimeString("en-NZ", { hour: "numeric", minute: "2-digit" });
const nice = (k, opts = { weekday: "long", day: "numeric", month: "long" }) => R.parseKey(k).toLocaleDateString("en-NZ", opts);
const when = (ts) => `${nice(R.dateKey(new Date(ts)), { weekday: "short", day: "numeric", month: "short" })}, ${time(ts)}`;   // Tue, 15 Dec, 11:17 pm
const jobName = (id) => (JOBS.find((j) => j.id === id) || {}).name || id;
const choreName = (id) => (WEEKEND_CHORES.find((c) => c.id === id) || {}).name || id;
const claimName = (id) => (CLAIM_JOBS.find((c) => c.id === id) || {}).name || id;
const add = (e) => S.store.add({ date: today(), by: S.me, ...e });
const hm = (t) => { const [h, m] = t.split(":").map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString("en-NZ", { hour: "numeric", minute: "2-digit" }); };
const spanTxt = (e) => {
  const { start, end } = R.leaveSpan(e);
  const d = (k) => nice(k, { weekday: "short", day: "numeric", month: "short" });
  const t = (iso) => (iso.slice(11) === "00:00" || iso.slice(11) === "23:59" ? "" : ` ${hm(iso.slice(11))}`);
  const off = [e.offStart && "leaving day", e.offEnd && "day back"].filter(Boolean);
  return `${d(start.slice(0, 10))}${t(start)} – ${d(end.slice(0, 10))}${t(end)}${off.length ? ` · off dishes on the ${off.join(" and ")}` : ""}`;
};

// ---------- shell ----------
function render() {
  if (!S.store) { $app.innerHTML = `<div class="top"><div class="wordmark">The Chorganiser</div><h1 class="h title">Loading…</h1></div>`; return; }
  if (!S.me) { $app.innerHTML = signinView(); return; }
  const views = { today: todayView, pet: petPageView, weekend: weekendView, leave: leaveView, log: logView, rules: rulesView };
  $app.innerHTML = (views[S.screen] || todayView)() + navView() + sheetView();
}

const header = (title, sub) => `
  <header class="top">
    <div class="top-bar"><span class="wordmark">The Chorganiser</span>
      <button class="me" data-a="account" aria-label="Signed in as ${esc(S.me)}">${esc(S.me[0])}</button></div>
    <h1 class="h title">${title}</h1><div class="sub">${sub}</div>
  </header>
  ${S.store.mode === "demo" ? `<div class="demo">Demo mode — saved on this phone only. Connect Firebase to share between phones.</div>` : ""}`;

const navView = () => `<nav>${["today", ...(PET_ON ? ["pet"] : []), "weekend", "leave", "log", "rules"].map((s) =>
  `<button class="${S.screen === s ? "on" : ""}" data-a="go" data-v="${s}">${s}</button>`).join("")}</nav>`;

const av = (name) => `<span class="av">${esc(name[0])}</span>`;

// ---------- sign in ----------
function signinView() {
  const si = S.signin;
  if (si) {
    return `<header class="top"><div class="wordmark">The Chorganiser</div>
      <h1 class="h title">${esc(si.name)}</h1><div class="sub">${si.isNew ? "Choose a 4-digit PIN" : "Enter your PIN"}</div></header>
      <main><form class="card" data-f="pin">
        <label>PIN<input class="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required autofocus></label>
        ${si.isNew ? `<label>Again<input class="pin" name="pin2" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required></label>` : ""}
        ${S.msg ? `<div class="err">${esc(S.msg)}</div>` : ""}
        <div class="btns"><button type="button" class="btn outline" style="color:var(--cream);border-color:var(--cream)" data-a="signin-back">Back</button>
        <button class="btn primary" style="background:var(--cream);color:var(--green)">Sign in</button></div>
      </form></main>`;
  }
  return `<header class="top"><div class="wordmark">The Chorganiser</div><h1 class="h title">Who are you?</h1>
    <div class="sub">Pick your name, then enter your PIN.</div></header>
    <main><div class="people">${[...KIDS, ...PARENTS].map((n) =>
      `<button class="person" data-a="pick-person" data-v="${esc(n)}">${av(n)}${esc(n)}${PARENTS.includes(n) ? "<small>Parent</small>" : ""}</button>`).join("")}</div>
    <p class="note">Once you’re in, this phone stays signed in as you. Tap “I’ve done it” when you finish — Mum or Dad approve it.</p></main>`;
}

// ---------- today ----------
function statusLine(s) {
  const by = s.signoff?.by, t = s.signoff && time(s.signoff.ts);
  switch (s.state) {
    case "done": return `<div class="status done">✓ Signed off by ${esc(by)} · ${t}</div>`;
    case "parentdid": return `<div class="status done">✓ ${esc(s.parentDid.by)} did it · ${time(s.parentDid.ts)}</div>`;
    case "cooked": return `<div class="status info">${esc(s.kid)} ${s.cooked && s.cooked.type === "helped" ? "helped with dinner" : "cooked dinner"} — Mum or Dad decide who covers this</div>`;
    case "cooked_covered": return `<div class="status done">✓ ${esc(s.parentDid.by)} covered — ${esc(s.kid)} cooked</div>`;
    case "pushed": return `<div class="status todo">Pushed to tomorrow</div>`;
    case "claimed": return `<div class="status info">${esc(s.kid)} did it ${when(s.claimed.ts)} — waiting for Mum or Dad</div>`;
    default: return `<div class="status todo">To do — Mum or Dad signs off</div>`;
  }
}

function roleView(s) {
  if (s.waitingFree) return `<div class="panel"><div class="who"><span class="name">Next free person</span><span class="tag">${esc(s.job.name)}</span></div>
    <div class="desc">${s.washedBy ? `Load washed by ${esc(s.washedBy)}${s.loadDate && s.loadDate !== today() ? ` (${esc(s.loadDate.slice(5).split("-").reverse().join("/"))})` : ""}. ` : ""}Everyone’s busy putting away an earlier load. Whoever finishes first takes this one.</div>
    ${isParent() && s.load ? `<div class="btns"><button class="btn outline" data-a="clear-load" data-load="${s.load}">Done — clear it</button></div>` : ""}</div>`;
  if (!s.kid) return `<div class="panel"><div class="who"><span class="name">Nobody home</span><span class="tag">${esc(s.job.name)}</span></div>
    <div class="desc">Everyone’s on leave — Mum or Dad.</div></div>`;
  let actions = "";
  // Payback after leave: the sign-off carries who gets the night off.
  const pb = s.payback ? ` data-payback="1" data-for="${esc(s.payback.for || "")}"` : "";
  if (s.onLeave) {
    const covers = [...PARENTS, ...KIDS.filter((k) => k !== s.kid && !R.onLeave(S.events, k, today()))];
    actions = isParent()
      ? `<small>Who covered it?</small><div class="chips">${covers.map((w) => `<button class="chip" data-a="cover" data-job="${s.job.id}" data-kid="${esc(s.kid)}" data-by="${esc(w)}">${esc(w)}</button>`).join("")}</div>
        ${s.load ? `<div class="links"><button class="link" data-a="clear-load" data-load="${s.load}">Clear</button></div>` : ""}`
      : `<small>Covering it? Tell Mum or Dad so they can sign it off to you.</small>`;
    const label = s.label && s.label !== "This load" ? `<small><b>${esc(s.label)}</b>${s.washedAt ? ` — ${when(s.washedAt)}` : ""}</small>` : "";
    return `<div class="panel"><div class="who">${av(s.kid)}<span class="name">${esc(s.kid)}’s turn — on leave</span><span class="tag">${esc(s.job.name)}</span></div>
      ${label}<div class="desc">${esc(s.job.desc)}</div><div class="status info">Whoever covers it gets the points. ${esc(s.kid)} owes a turn when they’re back.</div>${actions}</div>`;
  }
  if (isParent()) {
    if (s.state === "todo" || s.state === "pushed") {
      actions = `<div class="btns"><button class="btn primary" data-a="signoff" data-job="${s.job.id}" data-kid="${esc(s.kid)}"${pb}>✓ Sign off</button></div>
        <div class="links">${s.state === "todo" ? `<button class="link" data-a="push" data-job="${s.job.id}" data-kid="${esc(s.kid)}">Push to tomorrow</button>` : ""}
        <button class="link" data-a="reassign" data-job="${s.job.id}" data-kid="${esc(s.kid)}">Reassign</button>
        ${s.load ? `<button class="link" data-a="clear-load" data-load="${s.load}">Clear</button>` : ""}
        ${s.state === "pushed" ? `<button class="link" data-a="undo" data-id="${s.pushed.id}">Undo push</button>` : ""}</div>`;
    } else if (s.state === "claimed") {
      actions = `<div class="btns"><button class="btn primary" data-a="signoff" data-job="${s.job.id}" data-kid="${esc(s.kid)}"${pb}>✓ Approve</button>
        <button class="btn outline" data-a="undo" data-id="${s.claimed.id}">Decline</button></div>
        <div class="links"><button class="link" data-a="reassign" data-job="${s.job.id}" data-kid="${esc(s.kid)}">Reassign</button></div>`;
    } else if (s.state === "cooked") {
      const pf = R.pullForward(S.events, today(), s.job.id, s.kid);
      actions = `<div class="btns"><button class="btn primary" data-a="parentdid" data-job="${s.job.id}" data-kid="${esc(s.kid)}">I covered it</button>
        ${pf.to ? `<button class="btn outline" data-a="pull" data-job="${s.job.id}" data-kid="${esc(s.kid)}" data-to="${esc(pf.to)}"
          ${pf.bounce ? `data-bjob="${pf.bounce.job}" data-bfrom="${esc(pf.bounce.from)}" ${pf.bounce.to ? `data-bto="${esc(pf.bounce.to)}"` : ""}` : ""}>Pull ${esc(pf.to)} forward</button>` : ""}</div>
        ${pf.bounce ? `<small>${esc(pf.to)} moves to ${esc(jobName(s.job.id).toLowerCase())}; ${pf.bounce.to ? `${esc(pf.bounce.to)} takes ${esc(jobName(pf.bounce.job).toLowerCase())}` : `${esc(jobName(pf.bounce.job).toLowerCase())} goes to whoever’s next`}.</small>` : ""}
        <div class="links">${s.label === "This load" ? `<button class="link" data-a="push-cook" data-job="${s.job.id}" data-kid="${esc(s.kid)}">Push to tomorrow</button>` : ""}
        <button class="link" data-a="reassign" data-job="${s.job.id}" data-kid="${esc(s.kid)}">Reassign</button></div>`;
    }
  } else if (s.kid === S.me && (s.state === "todo" || s.state === "pushed")) {
    actions = `<div class="btns"><button class="btn primary" data-a="done-claim" data-job="${s.job.id}">✓ I’ve done it</button></div>`;
  } else if (s.kid === S.me && s.state === "claimed") {
    actions = `<div class="links"><button class="link" data-a="undo" data-id="${s.claimed.id}">Cancel — not done yet</button></div>`;
  }
  const label = s.label && s.label !== "This load" ? `<small><b>${esc(s.label)}</b>${s.washedAt ? ` — ${when(s.washedAt)}` : ""}</small>` : "";
  return `<div class="panel"><div class="who">${av(s.kid)}<span class="name">${esc(s.kid)}</span><span class="tag">${esc(s.job.name)}</span></div>
    ${label}<div class="desc">${esc(s.job.desc)}</div>${s.job.id === "wash" && s.label === "This load" && R.bumpedOn(S.events, today()).includes(s.kid) && s.state === "todo"
      ? `<div class="status alarm">Bumped up — no pet</div>` : ""}${s.payback ? `<div class="status info">Paying back a turn from leave${s.payback.for ? ` — ${esc(s.payback.for)} gets this one off` : ""}</div>` : ""}${statusLine(s)}${actions}</div>`;
}

// Dishes work in loads: one washer + one put-away per load, as many loads as needed.
function dishesView(ev, day) {
  const st = R.jobStatus(ev, day);
  const finished = R.loadsToday(ev, day);
  const doneList = finished.length ? `<div class="panel"><b>Signed off today</b>${finished.map((e) => {
    const who = e.type === "signoff" ? (e.coveredBy ? `${e.coveredBy} (covering ${e.kid})` : e.kid) : e.kid ? `${e.by} (for ${e.kid})` : `${e.by} (cleared)`;
    return `<div class="row"><div class="grow">✓ ${esc(who)} — ${esc(jobName(e.job).toLowerCase())}<br><small>Done ${when(R.doneAt(ev, e))}</small></div>${isParent() ? ` <button class="link" data-a="undo" data-id="${e.id}">Undo</button>` : ""}</div>`; }).join("")}</div>` : "";
  const waiting = st.filter((s) => s.load);   // put-aways still to do from loads already washed: shown first, then the next load
  const clearAll = isParent() && waiting.length > 0
    ? `<div class="btns"><button class="btn outline" data-a="clear-all-loads" data-loads="${waiting.map((s) => s.load).join(",")}">Clear ${waiting.length === 1 ? "the waiting put-away" : `all ${waiting.length} waiting put-aways`}</button></div>
       <small>Clearing isn’t anyone’s turn — use it for loads that are already put away or shouldn’t count.</small>` : "";
  return `<p class="note">Each load has its own washer and its own putter-away. Once the washing is signed off, the next load starts with the next people on the ladder.</p>
    ${[...waiting, ...st.filter((s) => !s.load)].map(roleView).join("")}${doneList}${clearAll}`;
}

function extraView(ev, day) {
  const loads = R.extraLoads(ev, day);
  if (!isParent() && !loads.length) return "";
  const list = loads.map((e) => `<div class="status done">✓ ${esc(e.kid)} did an extra load · ${time(e.ts)}${isParent() ? ` <button class="link" style="color:var(--cream)" data-a="undo" data-id="${e.id}">Undo</button>` : ""}</div>`).join("");
  return `<div class="panel"><b>Extra loads</b><small>Loads outside the ladder, like a lunchtime load. Doesn’t change anyone’s turn.</small>${list}
    ${isParent() ? `<div class="chips">${PARENTS.map((p) => `<button class="chip" data-a="extra" data-kid="${p}">+ ${p} did a load</button>`).join("")}</div>` : ""}</div>`;
}

function dinnerView(ev, day) {
  const d = R.dinnerToday(ev, day);
  const thanks = [
    ...d.cooked.map((e) => `<div class="status info">✓ ${esc(e.kid)} cooked dinner — thanks, ${esc(e.kid)}</div>`),
    ...d.helped.map((e) => `<div class="status info">✓ ${esc(e.kid)} helped out — thanks, ${esc(e.kid)}</div>`),
  ].join("");
  const chips = (type, list) => `<div class="chips">${[...KIDS, ...PARENTS].map((k) => {
    const on = list.find((e) => e.kid === k);
    return `<button class="chip ${on ? "on" : ""}" data-a="${on ? "undo" : type}" data-id="${on?.id || ""}" data-kid="${k}">${on ? "✓ " : ""}${k}</button>`;
  }).join("")}</div>`;
  if (!isParent() && !thanks) return "";
  return `<section class="card"><h2 class="h">Dinner &amp; help</h2>
    ${thanks}
    ${isParent() ? `<div class="panel"><b>Who cooked?</b>${chips("cooked", d.cooked)}<b>Who helped?</b>${chips("helped", d.helped)}</div>
      <p class="note">Cook or help with dinner and you’re off dishes that night — it counts as your turn. Mum or Dad decide who covers your job: cover it, pull the next one forward, or push it to tomorrow. Mum and Dad get points for cooking and helping too, but it never touches the dishes ladder.</p>` : ""}
  </section>`;
}

// Jobs that can happen several times a day (laundry loads, towels): every one gets logged.
function repeatClaimRow(ev, c, day) {
  if (c.parents && !isParent()) return "";
  const done = ev.filter((e) => e.type === "claim_done" && e.job === c.id && e.date === day).sort((a, b) => a.ts - b.ts);
  const doneClaims = new Set(done.map((d) => d.claimId).filter(Boolean));
  const pending = ev.filter((e) => e.type === "claim" && e.job === c.id && e.date === day && !doneClaims.has(e.id));
  const doneList = done.map((d) => `<div class="status done">✓ ${esc(d.kid)} · ${time(d.ts)}${isParent() ? ` <button class="link" style="color:var(--cream)" data-a="undo" data-id="${d.id}">Undo</button>` : ""}</div>`).join("");
  const pendList = pending.map((p) => isParent()
    ? `<small>${esc(p.kid)} says they did one</small><div class="btns"><button class="btn primary" data-a="claim-done" data-job="${c.id}" data-kid="${esc(p.kid)}" data-claim="${p.id}" data-day="${day}">✓ Sign off</button>
      <button class="btn outline" data-a="undo" data-id="${p.id}">Decline</button></div>`
    : `<div class="status todo">${esc(p.kid)} — waiting for sign-off</div>`).join("");
  const action = isParent()
    ? `<small>Who did one?</small><div class="chips">${(c.parents ? PARENTS : [...KIDS, ...PARENTS]).map((k) => `<button class="chip" data-a="claim-done" data-job="${c.id}" data-kid="${k}" data-day="${day}">${k}</button>`).join("")}</div>`
    : `<button class="btn primary small" data-a="claim" data-job="${c.id}" data-day="${day}">I did one</button>`;
  return `<div class="panel"><div class="row"><div class="grow"><b>${esc(c.name)}</b><small>${esc(c.desc)}${done.length ? ` · ${done.length} today` : ""}</small></div>${isParent() ? "" : action}</div>
    ${doneList}${pendList}${isParent() ? action : ""}</div>`;
}

function claimRow(ev, c, day) {
  if (c.repeat) return repeatClaimRow(ev, c, day);
  const st = R.claimStatus(ev, c.id, day);
  let right = "";
  if (st.done) right = `<span class="tag">✓ ${esc(st.done.kid)}</span>${isParent() ? ` <button class="link" data-a="undo" data-id="${st.done.id}">Undo</button>` : ""}`;
  else if (st.pending && !isParent()) right = `<span class="tag">${esc(st.pending.kid)}’s on it</span>`;
  else if (!st.pending && !isParent()) right = `<button class="btn primary small" data-a="claim" data-job="${c.id}" data-day="${day}">Claim</button>`;
  const decide = isParent() && st.pending && !st.done
    ? `<div class="btns"><button class="btn primary" data-a="claim-done" data-job="${c.id}" data-kid="${esc(st.pending.kid)}" data-claim="${st.pending.id}" data-day="${day}">✓ Sign off</button>
       <button class="btn outline" data-a="undo" data-id="${st.pending.id}">Decline</button></div>` : "";
  const who = st.pending && !st.done ? `<small>${esc(st.pending.kid)} claimed it — waiting for sign-off</small>` : `<small>${esc(c.desc)}</small>`;
  const parentLog = isParent() && !st.done && !st.pending
    ? `<small>Who did it?</small><div class="chips">${[...KIDS, ...PARENTS].map((k) => `<button class="chip" data-a="claim-done" data-job="${c.id}" data-kid="${k}" data-day="${day}">${k}</button>`).join("")}</div>` : "";
  return `<div class="panel"><div class="row"><div class="grow"><b>${esc(c.name)}</b>${who}</div>${right}</div>${decide}${parentLog}</div>`;
}

// "Something else": anyone types in a job they did. Kids send it for sign-off; Mum or Dad award 1–5 points.
function freeView(ev, day) {
  const doneIds = new Set(ev.filter((e) => e.type === "free_done" && e.claimId).map((e) => e.claimId));
  const pending = ev.filter((e) => e.type === "free_claim" && !doneIds.has(e.id) && (isParent() || e.kid === S.me));
  const done = ev.filter((e) => e.type === "free_done" && e.date === day).sort((a, b) => a.ts - b.ts);
  const ptsChips = (attrs) => [1, 2, 3, 4, 5].map((n) => `<button class="chip" data-a="free-ok" ${attrs} data-pts="${n}">${n}</button>`).join("");
  const pendList = pending.map((p) => isParent()
    ? `<div class="free-item"><b>${esc(p.kid)}:</b> ${esc(p.text)} <small>${p.date === day ? "today" : esc(p.date)}</small>
        <small>Sign off for how many points?</small><div class="chips">${ptsChips(`data-claim="${p.id}" data-kid="${esc(p.kid)}" data-text="${esc(p.text)}"`)}</div>
        <button class="link" data-a="undo" data-id="${p.id}">Decline</button></div>`
    : `<div class="status todo">${esc(p.text)} — waiting for Mum or Dad</div>`).join("");
  const doneList = done.map((d) => `<div class="status done">✓ ${esc(d.kid)} — ${esc(d.text)} · +${d.pts}${isParent() ? ` <button class="link" style="color:var(--cream)" data-a="undo" data-id="${d.id}">Undo</button>` : ""}</div>`).join("");
  const form = isParent()
    ? `<form data-f="free" class="free-form"><input name="text" maxlength="60" required placeholder="e.g. Sorted the Tupperware cupboard" autocomplete="off">
        <div class="free-row"><select name="kid">${[...KIDS, ...PARENTS].map((k) => `<option>${k}</option>`).join("")}</select>
        <select name="pts">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${n === 2 ? " selected" : ""}>${n} point${n === 1 ? "" : "s"}</option>`).join("")}</select>
        <button class="btn primary">Log it</button></div></form>`
    : `<form data-f="free" class="free-form"><input name="text" maxlength="60" required placeholder="e.g. Sorted the Tupperware cupboard" autocomplete="off">
        <button class="btn primary">I did this</button></form>`;
  return `<div class="panel free"><b>Something else</b><small>Did a job that isn’t listed? Write it in. Mum or Dad sign it off for 1–5 points.</small>
    ${doneList}${pendList}${form}</div>`;
}

function flagView(ev) {
  if (!isParent()) return "";
  const f = R.imbalance(ev);
  if (!f.flagged) return "";
  const others = KIDS.filter((k) => k !== f.top).map((k) => `${k} ${f.tally[k]}`).join(", ");
  return `<div class="flag">⚑ <span>${esc(f.top)} has done ${f.tally[f.top]} of the last ${f.total} claim jobs. ${esc(others)}. <small>(Only Mum and Dad see this.)</small></span></div>`;
}

// Ladder as it will play out next: one job a night, so if the top of Putting away
// is already top of Washing, the next person moves up (nothing greyed out).
// For each job: the next three in order. Whoever's already on it (shown on the Dishes card) goes to the bottom,
// since that's where they land once they're signed off.
function nextUp(ev, day) {
  const st = R.jobStatus(ev, day);
  return JOBS.map((j) => {
    const now = [...new Set(st.filter((s) => s.job.id === j.id && s.kid).map((s) => s.kid))];
    const lad = R.ladder(ev, j.id);
    return [j, [...lad.filter((k) => !now.includes(k)), ...lad.filter((k) => now.includes(k))]];
  });
}

function ladderView(ev, day) {
  return `<section class="card"><h2 class="h">Next up — ladder</h2>
    <div class="panel"><div class="ladder">${nextUp(ev, day).map(([j, order]) => `<div><div class="h">${esc(j.name)}</div>
      ${order.map((k, i) => `<div class="rung ${i === 0 ? "first" : ""}"><b>${i + 1}</b>${esc(k)}${R.onLeave(ev, k, day) ? " (away)" : ""}</div>`).join("")}</div>`).join("")}
    </div></div>
    ${(() => { const owed = KIDS.map((k) => [k, R.owedList(ev, k)]).filter(([, l]) => l.length);
      return owed.length ? `<div class="panel"><b>Owed from leave</b>${owed.map(([k, l]) => `<div class="row"><div class="grow"><b>${esc(k)}</b></div><b>${l.length} turn${l.length === 1 ? "" : "s"}</b></div>${l.map((e) => `<div class="row"><div class="grow">${esc(jobName(e.job))}<br><small>${nice(e.date, { weekday: "short", day: "numeric", month: "short" })}, covered by ${esc(e.coveredBy)}</small></div></div>`).join("")}`).join("")}<small>Paid back one a day — brought to the top until it’s cleared.</small></div>` : ""; })()}
    <p class="note">1 is next once today’s jobs are signed off. Fewest turns goes first. On leave you stay on the ladder — whoever covers your turn gets the points, and you pay it back when you’re home. Miss it and you stay at the top.</p>
  </section>`;
}

// ---------- pet ----------
// Kids see their own pet; Mum and Dad see all three.
// ---------- pet ----------
const seenKey = () => `chorganiser:petseen:${S.me}`;
const petSeen = () => { try { return +localStorage.getItem(seenKey()) || 0; } catch { return 0; } };
const owner = (p) => (p.who === S.me ? "You" : p.who);
// Bowl: one slot per point (holds 12). Grouped in threes, one meal each.
// Tummy: 12 dots, one per point (Holly's idea). Dots just added by a feed pop in after the bowl empties.
const justFed = () => S.fedAt && Date.now() - S.fedAt < 4000;
const foodBar = (p, mine = true) => `<div class="food" aria-label="Tummy: ${p.bowl} of ${BOWL}">${Array.from({ length: BOWL }, (_, i) =>
  `<span class="${i < p.bowl ? "full" : ""}${i % MEAL === 0 && i ? " meal" : ""}${mine && justFed() && i < p.bowl && i >= (S.fedFrom ?? p.bowl) ? " new" : ""}"></span>`).join("")}</div>
  ${mine ? `<small>Tummy: ${p.bowl} of ${BOWL} · Bank: ${p.bank} · ${p.frozen ? "frozen while you’re away" : `eats ${p.drainNow} a day`}</small>`
    : `<small>Tummy: ${p.bowl} of ${BOWL}</small><small><b>Bank: ${p.bank} points</b></small>`}${lazyNote(p)}`;
const plantsBy = (p, px) => p.stage === "alive" && p.plants.length ? `<div class="plants">${p.plants.map((id) => plantSprite(id, px)).join("")}</div>` : "";
// Plants go on their own row under the pet and bowl, wrapping, so the box grows to fit them.
const petWithBowl = (p, px, mine = true) => `<div class="pet-wrap"><div class="pet-and-bowl">${petSprite(p, px)}${p.stage === "alive" ? bowlSprite(Math.max(2, Math.round(px / 2)), mine && justFed()) : ""}</div>${plantsBy(p, Math.max(2, Math.round(px * 0.5)))}</div>`;
// Plants: only on offer once the pet's full, so you can't favour a plant over feeding it.
const plantName = (id) => (PLANTS.find((x) => x.id === id) || {}).name || id;
const plantShop = (p) => {
  if (p.stage === "dead" && p.plants.length) return `<div class="panel"><b>Plants in storage</b><small>${esc(p.plants.map(plantName).join(", "))} — they come back out with your next pet.</small></div>`;
  if (p.stage !== "alive") return "";
  if (!p.canBuyPlant) return `<div class="panel"><b>Plants</b><small>Fill its tummy first. Plants can only be bought when your pet’s happy (${FULL} or more).</small></div>`;
  const can = PLANTS.filter((pl) => p.bank >= pl.cost), cant = PLANTS.filter((pl) => p.bank < pl.cost);
  return `<div class="panel"><b>Plants</b><small>They sit next to your pet. No watering. Buy as many as you like.</small>
    ${can.length ? `<div class="chips">${can.map((pl) => `<button class="chip plant-chip" data-a="plant-buy" data-plant="${pl.id}">${plantSprite(pl.id, 2)}${esc(pl.name)} · ${pl.cost}</button>`).join("")}</div>` : ""}
    ${cant.length ? `<small>Not enough points yet: ${esc(cant.map((pl) => `${pl.name} ${pl.cost}`).join(" · "))}</small>` : ""}</div>`;
};
// Mum and Dad see each pet in full: pet and bowl, tummy dots, bank, and what it eats a day.
const fullPet = (o) => `<div class="panel pet big">
    <div class="pet-stage">${o.stage === "choose" ? speciesHint() : petWithBowl(o, 5, false)}</div>
    <div class="pet-info"><b>${esc(o.who)}${o.name ? ` — ${esc(o.name)}` : ""}</b>
      <div class="pet-mood">${esc(o.stage === "choose" ? "No pet yet" : o.word)}</div>
      ${o.stage === "alive" ? foodBar(o, false) : o.stage === "choose" ? `<small>Bank: ${o.bank}</small>` : `<small>Bank: ${o.bank} of ${NEW_PET} points for a new one</small>`}
      ${o.stage === "alive" ? `<small>${esc(o.kindName)} · ${o.age} day${o.age === 1 ? "" : "s"} old · ${o.frozen ? "frozen — away" : `eats ${o.drainNow} a day`}</small>` : ""}
      <button class="link" data-a="points-open" data-kid="${esc(o.who)}" data-bank="${o.bank}">Change ${esc(o.who)}’s points</button></div></div>`;
const lazyNote = (p) => p.drainNow === DRAIN_LAZY ? `<small class="warn">No claim job in ${LAZY_DAYS} days — it’s eating ${DRAIN_LAZY} a day instead of ${DRAIN}. Do one and it settles down.</small>` : "";
const feedBtn = (p) => p.stage !== "alive" ? "" : p.canFeed
  ? `<button class="btn primary" data-a="pet-feed">Feed (${MEAL} points)</button>${p.wouldOverfeed ? `<small class="warn">Its tummy’s full — feed it now and it’ll be sick.</small>` : ""}`
  : `<p class="note feed-wait">Not enough to feed yet — a meal is ${MEAL} points, you’ve got ${p.bank}. Sign off a job to earn more.</p>`;
// The nag on Today.
const hungryNote = (p) => !p.hungry ? "" : p.canFeed
  ? `<div class="status info">Your pet’s hungry — feed it.</div>`
  : `<div class="status alarm">Your pet’s hungry and you’ve got no points — do a job! Or it DIES.</div>`;

function speciesPicker(p) {
  return `<div class="pick-pet">${SPECIES.map((sp) => `<button class="pet-choice" data-a="pet-choose" data-species="${sp.id}">
    ${petSprite({ species: sp.id, mood: "happy", grown: false, word: sp.baby }, 4)}<b>${esc(sp.name)}</b></button>`).join("")}</div>`;
}

// Today: a small box with your pet and any points you've just been given.
function petBox(ev, day) {
  const p = petState(ev, S.me, day);
  const fresh = p.allAwards.filter((a) => a.e.ts > petSeen());
  const news = fresh.length ? `<div class="pet-news">${fresh.slice(-4).map((a) => `<div class="status done">${esc(awardLine(a))}</div>`).join("")}
    <button class="link" data-a="pet-seen" data-ts="${p.lastAwardTs}">Got it</button></div>` : "";
  return `<section class="card pet-card"><h2 class="h">${esc(p.name || (p.stage === "choose" ? "Your pet" : p.kindName))}</h2>
    <div class="panel pet"><button class="pet-stage plain" data-a="go" data-v="pet">${p.stage === "choose" ? speciesHint() : petWithBowl(p, 5)}</button>
      <div class="pet-info"><div class="pet-mood">${esc(p.word)}</div><div>${esc(petLine(p))}</div>
        ${p.stage === "alive" ? `<small>Tummy ${p.bowl} of ${BOWL} · ${p.bank} in the bank</small>${lazyNote(p)}` : ""}
        <button class="link" data-a="go" data-v="pet">${p.stage === "choose" ? "Pick your pet" : "See pets"}</button></div></div>
    ${hungryNote(p)}${p.stage === "alive" ? `<div class="btns">${feedBtn(p)}</div>` : ""}${news}</section>`;
}
const speciesHint = () => `<span class="pet-q">?</span>`;

function petPageView() {
  const ev = S.events, day = today();
  const p = petState(ev, S.me, day);
  let mine;
  if (p.stage === "choose") mine = `<div class="panel"><b>Pick your pet</b><small>It’s fed by your own signed-off jobs. Starts small and grows after a week.</small>${speciesPicker(p)}</div>`;
  else mine = `<div class="panel pet big"><div class="pet-stage">${petWithBowl(p, 10)}</div>
      <div class="pet-info"><div class="pet-mood">${esc(p.word)}</div><div>${esc(petLine(p))}</div>
        ${p.stage === "alive" ? foodBar(p) : `<small>Bank: ${p.bank} of ${NEW_PET} points for a new one</small>`}
        ${feedBtn(p)}
        <small>${esc(p.kindName)}${p.stage === "alive" ? ` · ${p.age} day${p.age === 1 ? "" : "s"} old${p.grown ? "" : ` · grows up in ${GROWN_AT - p.age} day${GROWN_AT - p.age === 1 ? "" : "s"}`}` : ""}${p.lives > 1 ? ` · pet no. ${p.lives}` : ""}</small>
        ${p.stage === "alive" ? `<button class="link" data-a="pet-name">${p.name ? "Rename" : "Name it"}</button>` : ""}
        ${isParent() ? `<button class="link" data-a="points-open" data-kid="${esc(S.me)}" data-bank="${p.bank}">Change my points</button>` : ""}</div></div>
    ${p.canBuy ? `<div class="panel"><b>Get a new pet — ${NEW_PET} points</b>${speciesPicker(p)}</div>` : ""}${plantShop(p)}`;
  const recent = p.recent.length ? `<div class="panel"><b>Points</b>${p.recent.map((a) => `<div class="row"><div class="grow">${esc(a.what[0].toUpperCase() + a.what.slice(1))}${a.worn ? " <small>(worn off)</small>" : ""}</div><b>+${a.pts}</b></div>`).join("")}</div>` : "";
  const pets = allPets(ev, day);
  const others = pets.filter((o) => o.who !== S.me);
  const graves = pets.flatMap((o) => o.graves).sort((a, b) => (a.diedOn < b.diedOn ? 1 : -1));
  const kind = (g) => { const sp = SPECIES.find((x) => x.id === g.species) || { name: "Pet", baby: "Pet" }; return g.grown ? sp.name : sp.baby; };
  const yard = graves.length ? `<section class="card"><h2 class="h">Graveyard</h2><div class="graves">${graves.map((g) =>
    `<div class="grave-plot">${graveSprite(4)}<b>${esc(g.name || `${g.who}’s ${kind(g).toLowerCase()}`)}</b><small>${esc(g.who)}’s ${esc(kind(g).toLowerCase())} · ${g.age} day${g.age === 1 ? "" : "s"} old · died ${esc(nice(g.diedOn, { day: "numeric", month: "short" }))}</small></div>`).join("")}</div></section>` : "";
  return header("Pets", "Fed by your own jobs") + `<main class="pets-page">
    <section class="card"><h2 class="h">${esc(p.name || "Your pet")}</h2>${mine}${recent}</section>
    <section class="card"><h2 class="h">Everyone’s pets</h2>${isParent()
      ? `<div class="pets all">${others.map(fullPet).join("")}</div>`
      : `<div class="pets">${others.map((o) => `<div class="panel pet small">
      <div class="pet-stage">${o.stage === "choose" ? speciesHint() : `<div class="pet-wrap">${petSprite(o, 4)}${plantsBy(o, 2)}</div>`}</div><b>${esc(o.who)}</b><small>${esc(o.name ? `${o.name} · ` : "")}${esc(o.stage === "choose" ? "No pet yet" : o.word)}</small></div>`).join("")}</div>`}
      <p class="note">Every job is worth points once it’s signed off — they go in your bank. Feed your pet from the bank, ${MEAL} points a meal. Its tummy empties ${DRAIN} a day — ${DRAIN_LAZY} if you haven’t done a claim job in ${LAZY_DAYS} days at home. On approved leave it’s frozen: it doesn’t eat and can’t die. Feed it when it’s already full and it gets sick. Empty for 2 days and it dies — a new one costs ${NEW_PET} points. No live pet and you can be bumped up the washing ladder.</p></section>
    ${yard}
  </main>`;
}

function todayView() {
  const ev = S.events, day = today();
  const waiting = isParent() ? R.leaveRequests(ev) : [];
  const nudge = waiting.length ? `<section class="card"><h2 class="h">Leave requests</h2><div class="panel">
    <b>${(() => { const who = [...new Set(waiting.map((r) => r.kid))];
      return `${esc(who.join(" and "))} ${who.length === 1 ? "has" : "have"} asked for leave (${waiting.length} request${waiting.length === 1 ? "" : "s"}).`; })()}</b>
    <button class="btn primary" data-a="go" data-v="leave">Review on the Leave screen</button></div></section>` : "";
  // Desktop: Dishes | Claim jobs | Dinner & help stacked on the Ladder. Phones keep the order set by "order".
  return header("Today", nice(day)) + `<main class="cols3 today">${nudge ? `<div class="full">${nudge}</div>` : ""}
    <div class="col"><section class="card" style="order:1"><h2 class="h">Dishes</h2>${dishesView(ev, day)}</section>
      ${ladderView(ev, day).replace('<section class="card">', '<section class="card" style="order:4">')}</div>
    <div class="col"><section class="card" style="order:3"><h2 class="h">Claim jobs — anyone</h2>
      <div class="claim-grid">${CLAIM_JOBS.filter((c) => c.where === "today").map((c) => claimRow(ev, c, day)).join("")}</div>${freeView(ev, day)}${flagView(ev)}</section></div>
    <div class="col">${dinnerView(ev, day).replace('<section class="card">', '<section class="card" style="order:2">')}
      ${PET_ON ? petBox(ev, day).replace('<section class="card pet-card">', `<section class="card pet-card" style="order:${isParent() ? 5 : 1}">`) : ""}</div>
  </main>`;
}

// ---------- weekend ----------
function weekendView() {
  const ev = S.events, wk = R.weekendKey(today());
  const st = R.weekendState(ev, wk);
  const meKid = KIDS.includes(S.me) ? S.me : null;
  const orderLine = st.first ? `${st.first} picks first this weekend${st.hasPicked(st.first) ? " ✓" : ""}. Then it’s a free-for-all.` : "Everyone’s away this weekend.";
  const heading = st.turn ? (st.turn === meKid ? "You pick first" : `${st.turn} picks first`) : "Free-for-all";
  const free = st.chores.filter((c) => !c.pick).length;
  const restLine = meKid && !st.hasPicked(meKid) && !free ? `<div class="status done">You’ve got the weekend off — Mum and Dad took some chores.</div>`
    : (() => { const off = KIDS.filter((k) => !st.away(k) && !st.hasPicked(k)); return !free && off.length ? `<small>Weekend off: ${esc(off.join(", "))}</small>` : ""; })();
  const chores = st.chores.map(({ chore, pick, done, claimed }) => {
    let right = "", extra = "";
    if (pick) {
      right = done ? `<div class="status done">✓ ${esc(pick.kid)} · signed off by ${esc(done.by)}</div>`
        : claimed ? `<div class="status info">${esc(pick.kid)} says it’s done — waiting for Mum or Dad</div>`
        : PARENTS.includes(pick.kid) ? `<div class="status todo">${esc(pick.kid)}’s doing this one</div>`
        : `<div class="status todo">${esc(pick.kid)} — Mum or Dad signs off</div>`;
      if (isParent()) extra = done ? `<div class="links"><button class="link" data-a="undo" data-id="${done.id}">Undo sign-off</button></div>`
        : `<div class="btns"><button class="btn primary" data-a="wk-done" data-pick="${pick.id}" data-kid="${esc(pick.kid)}" data-chore="${chore.id}">✓ ${claimed ? "Approve" : "Sign off"}</button>
           ${claimed ? `<button class="btn outline" data-a="undo" data-id="${claimed.id}">Decline</button>` : ""}</div>
           <div class="links"><button class="link" data-a="undo" data-id="${pick.id}">Remove pick</button></div>`;
      else if (pick.kid === S.me && !done) extra = claimed
        ? `<div class="links"><button class="link" data-a="undo" data-id="${claimed.id}">Cancel — not done yet</button></div>`
        : `<div class="btns"><button class="btn primary" data-a="wk-claim" data-pick="${pick.id}" data-chore="${chore.id}">✓ I’ve done it</button></div>`;
    } else if (meKid) {
      const c = R.canPick(ev, wk, meKid, chore.id);
      right = c.ok ? `<button class="btn primary" data-a="wk-pick" data-chore="${chore.id}">${c.extra ? "Claim" : "Pick"}</button>`
        : `<div class="status todo">${esc(c.why[0].toUpperCase() + c.why.slice(1))}</div>`;
    } else if (isParent()) {
      right = `<small>Who’s doing it?</small><div class="chips">${[...KIDS, ...PARENTS].map((k) => `<button class="chip" data-a="wk-pick-for" data-chore="${chore.id}" data-kid="${k}">${k}</button>`).join("")}</div>`;
    }
    return `<div class="panel"><div class="row"><div class="grow"><b>${esc(chore.name)}</b><small>${esc(chore.desc)}</small></div></div>${right}${extra}</div>`;
  }).join("");
  const binsWk = R.parseKey(today()).getDay() === 1 ? R.addDays(wk, -7) : wk;   // On a Monday the bins belong to the weekend just gone, not the one coming
  const rec = R.recyclingWeek(binsWk);
  const bins = CLAIM_JOBS.find((c) => c.id === "bins_monday");
  const binsCard = { ...bins, desc: `${bins.desc}. ${rec === null ? "Check if it’s recycling week." : rec ? "Recycling goes out too." : "Not recycling this week."}` };
  const sat = R.parseKey(wk), sun = R.parseKey(R.addDays(wk, 1));
  return header("Weekend", `${sat.toLocaleDateString("en-NZ", { weekday: "short", day: "numeric" })} – ${sun.toLocaleDateString("en-NZ", { weekday: "short", day: "numeric", month: "long" })}`) + `<main class="cols3">
    <div class="col"><section class="card"><h2 class="h">${esc(heading)}</h2><div class="panel"><b>Pick order</b><div>${esc(orderLine)}</div>${restLine}
      <small>First pick rotates every weekend. Once you’ve done a chore, you can’t pick it again until you’ve done all the others.</small></div></section>
    <section class="card"><h2 class="h">Must be done</h2>${claimRow(ev, binsCard, binsWk)}</section></div>
    <div class="col span2"><section class="card"><h2 class="h">Weekend chores</h2><div class="two-up wk ${isParent() ? "parent" : "kid"}">${chores}</div>
      <p class="note">Leftover chores open up once everyone has picked one. Mum and Dad can take a chore too — when the chores run out, whoever’s left gets the weekend off. Going away? Your weekend chore is due before you leave.</p></section></div>
  </main>`;
}

// ---------- leave ----------
function leaveView() {
  const ev = S.events, day = today();
  const base = R.parseKey(day); base.setDate(1); base.setMonth(base.getMonth() + S.monthOffset);
  const y = base.getFullYear(), m = base.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
  const n = new Date(y, m + 1, 0).getDate();
  let cells = Array(first).fill(`<div></div>`);
  for (let d = 1; d <= n; d++) {
    const k = R.dateKey(new Date(y, m, d));
    const away = KIDS.filter((kid) => R.awayAnyTime(ev, kid, k)).map((kid) => kid[0]);
    cells.push(`<div class="d ${away.length ? "away" : ""} ${k === day ? "today" : ""}">${d}<i>${away.join(" ") || "&nbsp;"}</i></div>`);
  }
  const list = R.leaveList(ev, day).map((e) => `<div class="logrow"><div class="grow"><b>${esc(e.kid)}</b><br><small>${spanTxt(e)}</small><br><small>${esc(e.note || "Away")}</small></div>
    ${isParent() ? `<button class="link" data-a="undo" data-id="${e.id}">Remove</button>` : ""}</div>`).join("") || `<small>Nobody’s away.</small>`;
  const span = (e) => e.from === e.to ? nice(e.from, { weekday: "short", day: "numeric", month: "short" })
    : `${nice(e.from, { day: "numeric", month: "short" })} – ${nice(e.to, { day: "numeric", month: "short" })}`;
  const reqs = R.leaveRequests(ev).filter((r) => isParent() || r.kid === S.me);
  const reqList = reqs.map((r) => `<div class="panel"><div class="row"><div class="grow"><b>${esc(r.kid)}</b><small>${esc(r.note || "Away")} · ${spanTxt(r)}</small></div></div>
    ${isParent() ? `<label class="tick"><input type="checkbox" name="offStart-${r.id}"> Off dishes the day they leave</label>
      <label class="tick"><input type="checkbox" name="offEnd-${r.id}"> Off dishes the day they get back</label><div class="btns"><button class="btn primary" data-a="leave-approve" data-id="${r.id}">✓ Approve</button>
      <button class="btn outline" data-a="leave-decline" data-id="${r.id}">Decline</button></div>`
    : `<div class="status todo">Waiting for Mum or Dad to approve</div><div class="links"><button class="link" data-a="undo" data-id="${r.id}">Cancel request</button></div>`}</div>`).join("");
  return header("Leave", "Who’s away") + `<main class="cols3">
    <div class="col"><button class="btn primary" style="order:1" data-a="leave-new">${isParent() ? "+ Add leave" : "+ Ask for leave"}</button>
    ${reqs.length ? `<section class="card" style="order:2"><h2 class="h">${isParent() ? "Leave requests" : "Your requests"}</h2>${reqList}</section>` : ""}
    <section class="card" style="order:4"><h2 class="h">Coming up</h2><div class="panel">${list}</div>
      <p class="note">While someone’s away the ladder keeps going as if they’re home. Whoever covers their turn gets the points, and they pay it back one a day once they’re home.</p></section></div>
    <div class="col span2"><section class="card" style="order:3"><div class="month"><button data-a="month" data-v="-1" aria-label="Previous month" style="color:var(--cream)">‹</button>
      <h2 class="h" style="font-size:26px">${base.toLocaleDateString("en-NZ", { month: "long", year: "numeric" })}</h2>
      <button data-a="month" data-v="1" aria-label="Next month" style="color:var(--cream)">›</button></div>
      <div class="panel"><div class="cal">${"MTWTFSS".split("").map((c) => `<div class="dow">${c}</div>`).join("")}${cells.join("")}</div>
      <small>Letters show who’s away: ${KIDS.map((k) => `${k[0]} ${k}`).join(" · ")}</small></div></section></div>
  </main>`;
}

// ---------- log ----------
function describe(e) {
  // Signed off on a later day than it was done: say when the sign-off happened too.
  const done = R.doneAt(S.events, e);
  const late = R.dateKey(new Date(done)) !== R.dateKey(new Date(e.ts)) ? ` on ${when(e.ts)}` : "";
  switch (e.type) {
    case "signoff": return e.coveredBy ? [e.kid, `${jobName(e.job)} — on leave, covered by ${e.coveredBy} (owes a turn), signed off by ${e.by}`]
      : e.payback ? [e.kid, `${jobName(e.job)} — paid back a turn from leave${e.for ? `, ${e.for}’s night off` : ""}, signed off by ${e.by}${late}`]
      : [e.kid, `${jobName(e.job)} — signed off by ${e.by}${late}`];
    case "plant_buy": return [e.kid, `Bought a ${((PLANTS.find((x) => x.id === e.plant) || {}).name || "plant").toLowerCase()} for their pet`];
    case "parentdid": return [e.by, e.kid ? `${jobName(e.job)} — ${e.kid}’s turn, they stay next` : `Cleared a waiting put-away`];
    case "cooked": return [e.kid, "Cooked dinner"];
    case "helped": return [e.kid, "Helped out"];
    case "push": return [e.by, e.afterCook ? `${e.kid} cooked — pushed the ${jobName(e.job).toLowerCase()} to tomorrow` : `Pushed ${e.kid}’s ${jobName(e.job).toLowerCase()} to tomorrow`];
    case "reassign": return [e.by, e.bounced ? (e.to ? `${e.to} took ${jobName(e.job).toLowerCase()} so ${e.from} could cover` : `${e.from} moved to cover — ${jobName(e.job).toLowerCase()} waits for whoever’s free first`) : e.pulled ? `Pulled ${e.to} forward to cover ${e.from}’s ${jobName(e.job).toLowerCase()}` : `Gave ${jobName(e.job).toLowerCase()} to ${e.to}`];
    case "claim_done": return [e.kid, `${claimName(e.job)} — signed off by ${e.by}`];
    case "points_set": return [e.kid, `Points set to ${e.bank}${e.was != null ? ` (was ${e.was})` : ""} by ${e.by}`];
    case "free_done": return [e.kid, `${e.text} — ${e.pts} point${e.pts === 1 ? "" : "s"}, signed off by ${e.by}`];
    case "weekend_pick": return [e.kid, `Picked ${choreName(e.chore)}`];
    case "weekend_done": return [e.kid, `${choreName(e.chore)} — signed off by ${e.by}`];
    case "leave": return [e.kid, `Away ${spanTxt(e)} (${e.requestId ? "approved" : "added"} by ${e.by})`];
    case "leave_request": return [e.kid, `Asked for leave ${spanTxt(e)}`];
    case "extra_dishes": return [e.kid, "Did an extra load of dishes"];
    case "leave_decline": return [e.kid, `Leave request declined by ${e.by}`];
    case "ladder_reset": return [e.by, `Reshuffled the ladders — ${e.start?.wash} washing first, ${e.start?.away} putting away first`];
    case "reset": return [e.by, `Started fresh — ${e.start?.wash} washing first, ${e.start?.away} putting away first`];
    default: return [e.by, e.type];
  }
}
// ---------- rules ----------
const md = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
const ruleList = (li) => `<ul class="rules">${li.map((x) => `<li>${md(x)}</li>`).join("")}</ul>`;
function rulesView() {
  return header("Rules", "The house rules, in writing") + `<main class="rules-page">${RULES.map((r) =>
    `<section class="card ${r.p || r.parts ? "wide" : ""}"><h2 class="h">${esc(r.h)}</h2><div class="panel ${r.parts ? "parts" : ""}">${r.p ? `<p class="rule-p">${md(r.p)}</p>` : ""}${r.li ? ruleList(r.li) : ""}
      ${(r.parts || []).map((x) => `<div class="rule-part"><b class="rule-sub">${esc(x.sub)}</b>${ruleList(x.li)}</div>`).join("")}</div></section>`).join("")}</main>`;
}

function logView() {
  const day = today(), yday = R.addDays(day, -1);
  const groups = R.logGroups(S.events, day);
  const label = (d) => d === day ? "Today" : d === yday ? "Yesterday" : nice(d, { weekday: "short", day: "numeric", month: "short" });
  // Today and yesterday open; older days collapsed. Tap a day to open or close it.
  const open = (d) => (S.logOpen && d in S.logOpen) ? S.logOpen[d] : d === day || d === yday;
  return header("Log", "Who did what") + `<main class="log-page">${groups.map((g) => { const o = open(g.date);
    return `<section class="card log-day"><button class="log-head" data-a="log-toggle" data-d="${g.date}" data-open="${o ? 1 : 0}" aria-expanded="${o}">
      <span class="h">${esc(label(g.date))}</span><small>${g.rows.length} entr${g.rows.length === 1 ? "y" : "ies"}</small><span class="log-arrow" aria-hidden="true">${o ? "▾" : "▸"}</span></button>
    ${o ? `<div class="panel">${g.rows.map((e) => { const [who, what] = describe(e);
      return `<div class="logrow"><div class="grow"><b>${esc(who)}</b><br>${esc(what)}</div><time>${time(R.doneAt(S.events, e))}</time></div>`; }).join("")}</div>` : ""}</section>`; }).join("")
    || `<section class="card"><h2 class="h">Nothing yet</h2><p class="note">Every job signed off shows up here.</p></section>`}</main>`;
}

// ---------- sheets ----------
function sheetView() {
  const sh = S.sheet;
  if (!sh) return "";
  let inner = "";
  if (sh.kind === "reassign") {
    inner = `<h2 class="h">Give ${esc(jobName(sh.job).toLowerCase())} to</h2><div class="chips">${KIDS.map((k) =>
      `<button class="chip" style="border-color:var(--cream);color:var(--cream)" data-a="reassign-to" data-job="${sh.job}" data-kid="${k}">${k}</button>`).join("")}</div>`;
  } else if (sh.kind === "petname") {
    inner = `<h2 class="h">Name your pet</h2><form data-f="petname" style="display:grid;gap:12px">
      <input name="name" maxlength="16" required placeholder="Name" value="${esc(sh.name || "")}" autocomplete="off">
      <button class="btn primary">Save</button></form>`;
  } else if (sh.kind === "leave") {
    inner = `<h2 class="h">${isParent() ? "Add leave" : "Ask for leave"}</h2><form data-f="leave" style="display:grid;gap:12px">
      ${isParent() ? `<label>Who<select name="kid">${KIDS.map((k) => `<option>${k}</option>`).join("")}</select></label>`
        : `<small>Mum or Dad will see your request and approve it.</small>`}
      <div class="btns"><label style="flex:1">Leaving — date<input type="date" name="from" value="${today()}" required></label>
        <label style="flex:1">Time<input type="time" name="fromTime" value="18:00" required></label></div>
      <div class="btns"><label style="flex:1">Back — date<input type="date" name="to" value="${R.addDays(today(), 1)}" required></label>
        <label style="flex:1">Time<input type="time" name="toTime" value="10:00" required></label></div>
      ${isParent() ? `<label class="tick"><input type="checkbox" name="offStart"> Off dishes the day they leave</label>
      <label class="tick"><input type="checkbox" name="offEnd"> Off dishes the day they get back</label>`
        : `<small>Full days away come off the dishes. The day you leave and the day you get back are Mum or Dad’s call.</small>`}
      <label>Note (optional)<input name="note" placeholder="e.g. Out for dinner"></label>
      <button class="btn primary" style="background:var(--cream);color:var(--green)">${isParent() ? "Save" : "Send request"}</button></form>`;
  } else if (sh.kind === "account") {
    inner = `<h2 class="h">Signed in as ${esc(S.me)}</h2><small>Version ${VERSION}</small><button class="btn primary" style="background:var(--cream);color:var(--green)" data-a="signout">Sign out</button>
      ${isParent() ? `<b>Reset a PIN</b><div class="chips">${[...KIDS, ...PARENTS].map((n) => `<button class="chip" style="border-color:var(--cream);color:var(--cream)" data-a="reset-pin" data-v="${n}">${n}</button>`).join("")}</div>
      <b>Reshuffle the ladders</b><small>Puts both dishes ladders back to even, with who you pick at the top. Log, pets, points and leave all stay.</small>
      <button class="btn outline" style="color:var(--cream);border-color:var(--cream)" data-a="ladder-open">Reshuffle ladders…</button>
      ${R.lastLadderReset(S.events)?.type === "ladder_reset" ? `<button class="link" style="color:var(--cream)" data-a="undo" data-id="${R.lastLadderReset(S.events).id}">Undo the last reshuffle</button>` : ""}
      <b>Start fresh</b><small>Clears the ladders, log, picks, claims and leave, and starts again from a clean slate.</small>
      <button class="btn outline" style="color:var(--cream);border-color:var(--cream)" data-a="reset-open">Start fresh…</button>
      ${R.lastReset(S.events) ? `<button class="link" style="color:var(--cream)" data-a="undo" data-id="${R.lastReset(S.events).id}">Undo the last Start fresh (brings the old record back)</button>` : ""}` : ""}`;
  } else if (sh.kind === "points") {
    inner = `<h2 class="h">${esc(sh.kid === S.me ? "Your" : `${sh.kid}’s`)} points</h2><form data-f="points" style="display:grid;gap:12px">
      <small>${esc(sh.kid)} has ${sh.bank} in the bank now. Put in what it should be. It shows in the log. Get it wrong? Just set it again.</small>
      <label>Points in the bank<input type="number" name="bank" min="0" max="999" inputmode="numeric" value="${sh.bank}" required></label>
      <button class="btn primary" style="background:var(--cream);color:var(--green)">Save</button></form>`;
  } else if (sh.kind === "ladder") {
    const pick = (job) => `<div class="chips">${KIDS.map((k) =>
      `<label class="chip" style="border-color:var(--cream);color:var(--cream)"><input type="radio" name="${job}" value="${k}" required style="width:auto;margin-right:6px">${k}</label>`).join("")}</div>`;
    inner = `<h2 class="h">Reshuffle the ladders</h2><form data-f="ladder" style="display:grid;gap:12px">
      <small>Everyone goes back to even on both ladders. The rest follow in order after who you pick. Loads already washed keep their put-away person. You can undo this from the menu.</small>
      <b>Who washes next?</b>${pick("wash")}
      <b>Who puts away next?</b>${pick("away")}
      <small>Pick a different person for each, so the two ladders stay out of step.</small>
      <button class="btn primary" style="background:var(--cream);color:var(--green)">Reshuffle</button></form>`;
  } else if (sh.kind === "reset") {
    const pick = (job) => `<div class="chips">${KIDS.map((k) =>
      `<label class="chip" style="border-color:var(--cream);color:var(--cream)"><input type="radio" name="${job}" value="${k}" required style="width:auto;margin-right:6px">${k}</label>`).join("")}</div>`;
    inner = `<h2 class="h">Start fresh</h2><form data-f="reset" style="display:grid;gap:12px">
      <small>Everything recorded so far is cleared from the app. PINs stay the same. You can undo this afterwards from this menu.</small>
      <b>Who washes first?</b>${pick("wash")}
      <b>Who puts away first?</b>${pick("away")}
      <small>Pick a different person for each, so the two ladders stay out of step.</small>
      <label>Type RESET to confirm<input name="confirm" autocomplete="off" required></label>
      <button class="btn primary" style="background:var(--cream);color:var(--green)">Start fresh</button></form>`;
  }
  return `<div class="sheet-bg" data-a="close-sheet"><div class="sheet" data-stop>${inner}
    <button class="link" style="color:var(--cream)" data-a="close-sheet">Close</button></div></div>`;
}

// ---------- actions ----------
const actions = {
  go: (d) => { S.screen = d.v; window.scrollTo(0, 0); },
  account: () => { S.sheet = { kind: "account" }; },
  "close-sheet": () => { S.sheet = null; },
  signout: () => { localStorage.removeItem("chorganiser:me"); S.me = null; S.sheet = null; },
  "reset-pin": async (d) => { if (confirm(`Reset ${d.v}'s PIN? They'll choose a new one next time.`)) await S.store.clearPin(d.v); S.sheet = null; },
  "pick-person": async (d) => { const pins = await S.store.getPins(); S.signin = { name: d.v, isNew: !pins[d.v] }; S.msg = ""; },
  "signin-back": () => { S.signin = null; S.msg = ""; },
  signoff: (d) => add({ type: "signoff", kid: d.kid, job: d.job, ...(d.payback ? { payback: true, for: d.for || null } : {}) }),
  // A turn covered for someone on leave: counts as their turn (they owe it back), points go to whoever covered.
  cover: (d) => add({ type: "signoff", kid: d.kid, job: d.job, coveredBy: d.by }),
  "plant-buy": (d) => add({ type: "plant_buy", kid: S.me, plant: d.plant }),
  "log-toggle": (d) => { S.logOpen = { ...(S.logOpen || {}), [d.d]: d.open !== "1" }; },
  parentdid: (d) => add({ type: "parentdid", kid: d.kid, job: d.job }),
  // Mum or Dad clear a washed load that's been waiting for a put-away person (doesn't count as anyone's turn).
  "clear-load": (d) => add({ type: "parentdid", kid: null, job: "away", load: d.load }),
  "clear-all-loads": async (d) => { for (const id of d.loads.split(",")) await add({ type: "parentdid", kid: null, job: "away", load: id }); },
  push: (d) => add({ type: "push", kid: d.kid, job: d.job }),
  reassign: (d) => { S.sheet = { kind: "reassign", job: d.job, from: d.kid || null }; },
  "reassign-to": (d) => { const from = S.sheet && S.sheet.from; S.sheet = null; return add({ type: "reassign", job: d.job, to: d.kid, ...(from ? { from } : {}) }); },
  "pet-choose": (d) => add({ type: "pet_choose", kid: S.me, species: d.species }),
  "free-ok": (d) => add({ type: "free_done", kid: d.kid, text: d.text, pts: +d.pts, claimId: d.claim }),
  "pet-feed": () => {
    S.fedFrom = petState(S.events, S.me, today()).bowl; S.fedAt = Date.now();
    setTimeout(() => render(), 4100);            // settle the bowl once the food's eaten
    return add({ type: "pet_feed", kid: S.me });
  },
  "pet-seen": (d) => { try { localStorage.setItem(seenKey(), d.ts); } catch {} },
  "pet-name": () => { S.sheet = { kind: "petname", name: petState(S.events, S.me, today()).name }; },
  pull: async (d) => {
    if (d.bjob && d.bto) await add({ type: "reassign", job: d.bjob, from: d.bfrom, to: d.bto, pulled: true, bounced: true });
    else if (d.bjob) await add({ type: "reassign", job: d.bjob, from: d.bfrom, to: null, release: true, exclude: [d.kid, d.to], pulled: true, bounced: true });
    return add({ type: "reassign", job: d.job, from: d.kid, to: d.to, pulled: true });
  },
  "push-cook": (d) => add({ type: "push", job: d.job, kid: d.kid, afterCook: true }),
  undo: (d) => d.id && add({ type: "undo", target: d.id }),
  // Mum and Dad aren't on the ladder: their cooking earns pet points and holds no jobs, so nothing on the ladder moves.
  cooked: (d) => add({ type: "cooked", kid: d.kid, jobs: PARENTS.includes(d.kid) ? [] : R.jobsHeld(S.events, d.kid, today()) }),
  helped: (d) => add({ type: "helped", kid: d.kid, jobs: PARENTS.includes(d.kid) ? [] : R.jobsHeld(S.events, d.kid, today()) }),
  claim: (d) => add({ type: "claim", job: d.job, kid: S.me, date: d.day }),
  "claim-done": (d) => add({ type: "claim_done", job: d.job, kid: d.kid, claimId: d.claim || null, date: d.day }),
  "wk-pick": (d) => { const wk = R.weekendKey(today()); const c = R.canPick(S.events, wk, S.me, d.chore);
    if (c.ok) return add({ type: "weekend_pick", kid: S.me, chore: d.chore, weekend: wk, extra: c.extra }); },
  "wk-pick-for": (d) => { const wk = R.weekendKey(today()); const st = R.weekendState(S.events, wk);
    return add({ type: "weekend_pick", kid: d.kid, chore: d.chore, weekend: wk, extra: st.hasPicked(d.kid) }); },
  "wk-done": (d) => add({ type: "weekend_done", pickId: d.pick, kid: d.kid, chore: d.chore, weekend: R.weekendKey(today()) }),
  "leave-new": () => { S.sheet = { kind: "leave" }; },
  "reset-open": () => { S.sheet = { kind: "reset" }; },
  "ladder-open": () => { S.sheet = { kind: "ladder" }; },
  "points-open": (d) => { S.sheet = { kind: "points", kid: d.kid, bank: +d.bank || 0 }; },
  extra: (d) => add({ type: "extra_dishes", kid: d.kid }),
  "done-claim": (d) => add({ type: "done_claim", kid: S.me, job: d.job }),
  "wk-claim": (d) => add({ type: "weekend_claim", kid: S.me, pickId: d.pick, chore: d.chore, weekend: R.weekendKey(today()) }),
  "leave-approve": (d) => { const r = S.events.find((e) => e.id === d.id); if (!r) return;
    const lv = { type: "leave", kid: r.kid, from: r.from, to: r.to, note: r.note || "", requestId: r.id };
    const box = (n) => document.querySelector(`input[name="${n}-${r.id}"]`);
    if (box("offStart") && box("offStart").checked) lv.offStart = true;
    if (box("offEnd") && box("offEnd").checked) lv.offEnd = true;
    for (const f of ["fromTime", "toTime", "block"]) if (r[f]) lv[f] = r[f];
    return add(lv); },
  "leave-decline": (d) => { const r = S.events.find((e) => e.id === d.id); if (!r) return;
    return add({ type: "leave_decline", kid: r.kid, requestId: r.id }); },
  month: (d) => { S.monthOffset += Number(d.v); },
};

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-a]");
  if (!el) return;
  if (el.dataset.a === "close-sheet" && ev.target.closest("[data-stop]") && !ev.target.closest('button[data-a="close-sheet"]')) return;
  const fn = actions[el.dataset.a];
  if (!fn) return;
  ev.preventDefault();
  // One save at a time, and the same tap twice within 3 seconds is ignored, so a quick double tap can't sign a job off twice.
  const key = JSON.stringify(el.dataset), now = Date.now();
  if (S.busy || (key === S.lastTap && now - S.lastTapAt < 3000)) return;
  S.busy = true; S.lastTap = key; S.lastTapAt = now;
  el.disabled = true;
  // A save waits for the server; offline it can hang, so the lock lets go after 4 seconds either way.
  const release = setTimeout(() => { S.busy = false; }, 4000);
  try { await fn(el.dataset); } catch (e) { console.error(e); alert("Something went wrong saving that. Check your connection and try again."); }
  finally { clearTimeout(release); S.busy = false; }
  render();
});

document.addEventListener("submit", async (ev) => {
  const f = ev.target; ev.preventDefault();
  const data = Object.fromEntries(new FormData(f));
  if (f.dataset.f === "pin") {
    const { name, isNew } = S.signin;
    if (!/^\d{4}$/.test(data.pin)) { S.msg = "PIN is 4 numbers."; return render(); }
    const h = await hashPin(name, data.pin);
    if (isNew) {
      if (data.pin !== data.pin2) { S.msg = "Those PINs don’t match."; return render(); }
      await S.store.setPin(name, h);
    } else {
      const pins = await S.store.getPins();
      if (pins[name] !== h) { S.msg = "Wrong PIN. Mum or Dad can reset it."; return render(); }
    }
    S.me = name; localStorage.setItem("chorganiser:me", name); S.signin = null; S.msg = ""; S.screen = "today";
  }
  if (f.dataset.f === "reset") {
    if (String(data.confirm).trim().toUpperCase() !== "RESET") { alert("Type RESET to confirm."); return; }
    if (data.wash === data.away) { alert("Pick different people to go first on washing and putting away — if it's the same person, the two ladders run in step and they'd keep coming up for both."); return; }
    await add({ type: "reset", start: { wash: data.wash, away: data.away } });
    S.sheet = null; S.screen = "today";
  }
  if (f.dataset.f === "points" && isParent()) {
    const n = Math.max(0, Math.min(999, Math.round(+data.bank)));
    if (!Number.isFinite(n)) { alert("Put in a number."); return; }
    await add({ type: "points_set", kid: S.sheet.kid, bank: n, was: S.sheet.bank });
    S.sheet = null;
  }
  if (f.dataset.f === "ladder") {
    if (data.wash === data.away) { alert("Pick different people for washing and putting away — if it's the same person, the two ladders run in step and they'd keep coming up for both."); return; }
    await add({ type: "ladder_reset", start: { wash: data.wash, away: data.away } });
    S.sheet = null; S.screen = "today";
  }
  if (f.dataset.f === "free") {
    const text = String(data.text || "").trim().slice(0, 60);
    if (!text) return;
    if (isParent()) await add({ type: "free_done", kid: data.kid, text, pts: Math.max(1, Math.min(5, +data.pts || 1)) });
    else await add({ type: "free_claim", kid: S.me, text });
  }
  if (f.dataset.f === "petname") {
    const name = String(data.name || "").trim().slice(0, 16);
    if (name) await add({ type: "pet_name", kid: S.me, name });
    S.sheet = null;
  }
  if (f.dataset.f === "leave") {
    if (`${data.to}T${data.toTime}` <= `${data.from}T${data.fromTime}`) { alert("‘Back’ has to be after ‘Leaving’."); return; }
    const lv = { kid: isParent() ? data.kid : S.me, from: data.from, fromTime: data.fromTime, to: data.to, toTime: data.toTime, note: data.note || "" };
    if (data.offStart) lv.offStart = true;
    if (data.offEnd) lv.offEnd = true;
    await add({ type: isParent() ? "leave" : "leave_request", ...lv });
    S.sheet = null;
  }
  render();
});

// Re-render at midnight so "today" rolls over.
let lastDay = today();
setInterval(() => { if (today() !== lastDay) { lastDay = today(); render(); } }, 60000);

(async () => {
  render();
  S.store = await openStore();
  S.store.subscribe((events) => { S.events = R.live(events); render(); });
  render();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
})();
