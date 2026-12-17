// Run with: node tests/rules.test.js
import assert from "node:assert/strict";
import * as R from "../js/rules.js";
import * as P from "../js/pet.js";

let id = 0, ts = 0;
const E = (o) => ({ id: `e${++id}`, ts: ++ts, ...o });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("seed ladders are offset so nobody starts on both", () => {
  const a = R.assignment([], "2026-12-03");
  assert.notEqual(a.wash, a.away);
});

test("sign-off drops a kid to the bottom of that ladder only", () => {
  const ev = [E({ type: "signoff", kid: "Holly", job: "wash", date: "2026-12-03" })];
  assert.equal(R.ladder(ev, "wash").at(-1), "Holly");
  assert.deepEqual(R.ladder(ev, "away"), R.ladder([], "away"));
});

test("missed job: kid stays top and holds it again tomorrow", () => {
  const a1 = R.assignment([], "2026-12-03");
  const a2 = R.assignment([], "2026-12-04");
  assert.equal(a1.wash, a2.wash);
});

test("parent 'I did it' does not move the kid", () => {
  const day = "2026-12-03";
  const kid = R.assignment([], day).wash;
  const ev = [E({ type: "parentdid", kid, job: "wash", date: day, by: "Dad" })];
  assert.equal(R.assignment(ev, "2026-12-04").wash, kid);
  assert.equal(R.loadsToday(ev, day).length, 1);
});

test("cooking counts as the cook's turn for the job they held", () => {
  const day = "2026-12-03";
  const kid = R.assignment([], day).wash;
  const ev = [E({ type: "cooked", kid, date: day, jobs: R.jobsHeld([], kid, day), by: "Mum" })];
  assert.equal(R.ladder(ev, "wash").at(-1), kid);
  assert.equal(R.jobStatus(ev, day)[0].state, "cooked");
});

test("leave skips a kid; they stay top for when they're back", () => {
  const day = "2026-12-03";
  const kid = R.assignment([], day).wash;
  const ev = [E({ type: "leave", kid, from: day, to: day, fromTime: "00:00", toTime: "23:59", date: day })];
  assert.notEqual(R.assignment(ev, day).wash, kid);
  assert.equal(R.assignment(ev, "2026-12-04").wash, kid);
});

test("reassign overrides the ladder for the current turn only", () => {
  const day = "2026-12-03";
  const ev = [E({ type: "reassign", job: "wash", date: day, to: "Ben" })];
  assert.equal(R.assignment(ev, day).wash, "Ben");
  ev.push(E({ type: "signoff", kid: "Ben", job: "wash", date: day }));
  assert.notEqual(R.assignment(ev, day).wash, "Ben"); // next turn back on the ladder
});

test("one job a night: top of both -> next person takes the second job", () => {
  const ev = [
    E({ type: "signoff", kid: "Emma", job: "wash", date: "2026-12-01" }),
    E({ type: "signoff", kid: "Ben", job: "wash", date: "2026-12-02" }),
    E({ type: "signoff", kid: "Emma", job: "away", date: "2026-12-01" }),
    E({ type: "signoff", kid: "Ben", job: "away", date: "2026-12-02" }),
  ];
  const a = R.assignment(ev, "2026-12-03");
  assert.equal(a.wash, "Holly"); assert.notEqual(a.away, "Holly");
});

test("only one kid home -> they do both", () => {
  const day = "2026-12-03";
  const ev = ["Emma", "Ben"].map((k) => E({ type: "leave", kid: k, from: day, to: day, fromTime: "00:00", toTime: "23:59" }));
  const a = R.assignment(ev, day);
  assert.equal(a.wash, "Holly"); assert.equal(a.away, "Holly");
});

test("catch-up: back from a week away, stays top until counts match, one job a night", () => {
  let ev = []; let day = "2026-12-01";
  const away = { kid: "Ben", from: "2026-12-01", fromTime: "00:00", to: "2026-12-07", toTime: "23:59" };
  ev.push(E({ type: "leave", ...away }));
  for (let i = 0; i < 21; i++) {
    const a = R.assignment(ev, day);
    if (i >= 7) assert.ok(a.wash !== a.away, "never both while others are home");
    for (const job of ["wash", "away"]) ev.push(E({ type: "signoff", kid: a[job], job, date: day }));
    day = R.addDays(day, 1);
  }
  const total = (k) => ev.filter((e) => e.type === "signoff" && e.kid === k).length;
  // 21 nights x 2 jobs = 42; Ben missed a week but has caught up to within a turn of the others
  assert.ok(Math.abs(total("Ben") - total("Holly")) <= 2, `Ben ${total("Ben")} vs Holly ${total("Holly")}`);
});

test("undo removes an event", () => {
  const s = E({ type: "signoff", kid: "Holly", job: "wash", date: "2026-12-03" });
  const ev = R.live([s, E({ type: "undo", target: s.id })]);
  assert.equal(ev.length, 0);
});

test("weekend: pick order rotates each weekend", () => {
  const a = R.pickOrder("2026-12-05"), b = R.pickOrder("2026-12-12");
  assert.notDeepEqual(a, b);
  assert.deepEqual([...a].sort(), [...b].sort());
});

test("weekend key: weekdays look ahead, Sunday looks back", () => {
  assert.equal(R.weekendKey("2026-12-03"), "2026-12-05"); // Thu
  assert.equal(R.weekendKey("2026-12-06"), "2026-12-05"); // Sun
});

test("weekend: first pick by turn, then free-for-all; can't repeat a chore until you've done the rest", () => {
  const wk = "2026-12-19", order = R.pickOrder(wk), k = order[0];
  const did = (chore, weekend) => { const p = E({ type: "weekend_pick", kid: k, chore, weekend }); return [p, E({ type: "weekend_done", pickId: p.id })]; };
  const ev = [...did("vacuum", "2026-12-05"), ...did("bathroom", "2026-12-12")];
  assert.equal(R.canPick(ev, wk, order[1], "toilet").ok, false);            // first picker hasn't picked yet
  assert.equal(R.canPick(ev, wk, k, "vacuum").why, "do toilet, floors first");
  assert.equal(R.canPick(ev, wk, k, "bathroom").ok, false);
  assert.equal(R.canPick(ev, wk, k, "toilet").ok, true);
  ev.push(E({ type: "weekend_pick", kid: k, chore: "toilet", weekend: wk }));
  assert.equal(R.canPick(ev, wk, order[2], "floors").ok, true);           // free-for-all now
  assert.equal(R.canPick(ev, wk, k, "floors").why, "everyone picks one first");
  ev.push(E({ type: "weekend_pick", kid: order[1], chore: "floors", weekend: wk }), E({ type: "weekend_pick", kid: order[2], chore: "bathroom", weekend: wk }));
  const x = R.canPick(ev, wk, k, "vacuum"); assert.equal(x.ok, true); assert.equal(x.extra, true);
});

test("weekend: parents can take chores without using up a kid's pick", () => {
  const wk = "2026-12-19", order = R.pickOrder(wk);
  const ev = [E({ type: "weekend_pick", kid: "Dad", chore: "vacuum", weekend: wk }), E({ type: "weekend_pick", kid: "Mum", chore: "toilet", weekend: wk })];
  const st = R.weekendState(ev, wk);
  assert.equal(st.turn, order[0]);
  assert.equal(R.canPick(ev, wk, order[0], "floors").ok, true);
});

test("cook: pull the next one forward — they do it and it counts for both", () => {
  const day = "2026-12-03";
  const cook = R.assignment([], day).wash;
  const ev = [E({ type: "cooked", kid: cook, date: day, jobs: ["wash"], by: "Mum" })];
  const next = R.pullForward(ev, day, "wash", cook).to;
  assert.notEqual(next, cook);
  ev.push(E({ type: "reassign", job: "wash", from: cook, to: next, pulled: true, date: day, by: "Mum" }));
  const card = R.jobStatus(ev, day)[0];
  assert.equal(card.kid, next); assert.equal(card.state, "todo");
  ev.push(E({ type: "signoff", kid: next, job: "wash", date: day, by: "Mum" }));
  const lad = R.ladder(ev, "wash");
  assert.ok(lad.indexOf(cook) > 0 && lad.indexOf(next) > 0);           // both dropped
  const third = ["Holly", "Emma", "Ben"].find((k) => k !== cook && k !== next);
  assert.equal(lad[0], third);
});

test("cook: top of the ladder bounces over from putting away, next one takes putting away", () => {
  const day = "2026-12-03";
  const st0 = R.assignment([], day);               // fresh: washer and putter are different kids
  const ev = [E({ type: "cooked", kid: st0.wash, date: day, jobs: ["wash"], by: "Mum" })];
  const top = R.ladder(ev, "wash").filter((k) => k !== st0.wash)[0];
  assert.equal(top, st0.away);                     // the putter is top of washing
  const pf = R.pullForward(ev, day, "wash", st0.wash);
  assert.equal(pf.to, st0.away);
  assert.ok(pf.bounce && pf.bounce.job === "away" && ![st0.away, st0.wash].includes(pf.bounce.to));
  ev.push(E({ type: "reassign", job: "away", from: pf.bounce.from, to: pf.bounce.to, pulled: true, bounced: true, date: day }));
  ev.push(E({ type: "reassign", job: "wash", from: st0.wash, to: pf.to, pulled: true, date: day }));
  const now = R.assignment(ev, day);
  assert.equal(now.wash, pf.to); assert.equal(now.away, pf.bounce.to);
});

test("helping with dinner counts like cooking", () => {
  const day = "2026-12-03";
  const kid = R.assignment([], day).wash;
  const ev = [E({ type: "helped", kid, date: day, jobs: R.jobsHeld([], kid, day), by: "Mum" })];
  assert.equal(R.ladder(ev, "wash").at(-1), kid);
  assert.equal(R.jobStatus(ev, day)[0].state, "cooked");
});

test("cook: pulling someone forward while a put-away is still to do leaves every job with a name", () => {
  const day = "2026-12-03";
  const a = R.assignment([], day);
  const ev = [E({ type: "signoff", kid: a.wash, job: "wash", date: day })];   // load 1 washed; its put-away still to do
  const cook = R.jobStatus(ev, day)[0].kid;
  ev.push(E({ type: "cooked", kid: cook, date: day, jobs: ["wash"] }));
  const pf = R.pullForward(ev, day, "wash", cook);
  assert.ok(pf.to && pf.to !== cook);
  if (pf.bounce) ev.push(E({ type: "reassign", job: pf.bounce.job, from: pf.bounce.from, to: pf.bounce.to, ...(pf.bounce.to ? {} : { release: true, exclude: [cook, pf.to] }), date: day }));
  ev.push(E({ type: "reassign", job: "wash", from: cook, to: pf.to, pulled: true, date: day }));
  const now = R.jobStatus(ev, day);
  assert.equal(now[0].kid, pf.to);
  assert.ok(now.every((s) => s.kid), "every job has a name");
});

test("cook: push to tomorrow goes to whoever's next, not back to the cook", () => {
  const day = "2026-12-03", tom = "2026-12-04";
  const cook = R.assignment([], day).wash;
  const ev = [E({ type: "cooked", kid: cook, date: day, jobs: ["wash"], by: "Mum" })];
  ev.push(E({ type: "push", job: "wash", kid: cook, afterCook: true, date: day, by: "Mum" }));
  assert.notEqual(R.jobStatus(ev, day)[0].kid, cook);
  assert.equal(R.jobStatus(ev, day)[0].state, "pushed");
  assert.notEqual(R.assignment(ev, tom).wash, cook);
});

test("leave: Mum or Dad can mark the leaving day and the day back as off dishes", () => {
  const lv = { type: "leave", kid: "Ben", from: "2026-12-10", fromTime: "09:00", to: "2026-12-12", toTime: "20:00" };
  assert.equal(R.onLeave([E(lv)], "Ben", "2026-12-10"), false);
  assert.equal(R.onLeave([E(lv)], "Ben", "2026-12-11"), true);
  assert.equal(R.onLeave([E({ ...lv, offStart: true })], "Ben", "2026-12-10"), true);
  assert.equal(R.onLeave([E({ ...lv, offStart: true })], "Ben", "2026-12-12"), false);
  assert.equal(R.onLeave([E({ ...lv, offEnd: true })], "Ben", "2026-12-12"), true);
});

const reset1 = () => E({ type: "reset", date: "2026-12-01", start: { wash: "Holly", away: "Emma" } });

const feed = (kid, date) => E({ type: "pet_feed", kid, date });

test("pet: points go to the bank; feed from the bank; drain 2 a day (3 with no claim job); dies after 2 empty days even with points banked", () => {
  const ev = [reset1()];
  assert.equal(P.petState(ev, "Ben", "2026-12-01").stage, "choose");
  ev.push(E({ type: "pet_choose", kid: "Ben", species: "cat", date: "2026-12-01" }));
  ev.push(E({ type: "signoff", kid: "Ben", job: "wash", date: "2026-12-01" }));
  let p = P.petState(ev, "Ben", "2026-12-01");
  assert.equal(p.stage, "alive"); assert.equal(p.bowl, 6); assert.equal(p.bank, 3); assert.equal(p.kindName, "Kitten");
  ev.push(feed("Ben", "2026-12-01"));
  p = P.petState(ev, "Ben", "2026-12-01");
  assert.equal(p.bowl, 9); assert.equal(p.bank, 0); assert.equal(p.mood, "happy");
  assert.equal(P.petState(ev, "Ben", "2026-12-02").bowl, 7);
  ev.push(E({ type: "weekend_done", kid: "Ben", chore: "bathroom", date: "2026-12-02" }));   // 5 banked, not fed
  assert.equal(P.petState(ev, "Ben", "2026-12-03").bowl, 5);
  assert.equal(P.petState(ev, "Ben", "2026-12-04").bowl, 2);           // no claim job in 3 days: 3 a day
  assert.equal(P.petState(ev, "Ben", "2026-12-05").mood, "sick");      // bowl 0
  assert.equal(P.petState(ev, "Ben", "2026-12-05").hungry, true);
  assert.equal(P.petState(ev, "Ben", "2026-12-06").stage, "dead");     // 2 days empty, 5 still in the bank
  assert.equal(P.petState(ev, "Ben", "2026-12-06").bank, 5);
});

test("pet: frozen on approved leave — doesn't eat, can't die, and leave days don't count as lazy", () => {
  const lv = E({ type: "leave", kid: "Holly", from: "2026-12-03", fromTime: "00:00", to: "2026-12-12", toTime: "23:59", date: "2026-12-01" });
  const ev = [reset1(), E({ type: "pet_choose", kid: "Holly", species: "cat", date: "2026-12-01" }), lv,
    E({ type: "claim_done", kid: "Holly", job: "oven_trays", date: "2026-12-02" })];
  // starter 6 → 4 (end 01) → 2 (end 02), then frozen 03–12
  assert.equal(P.petState(ev, "Holly", "2026-12-03").bowl, 2);
  const away = P.petState(ev, "Holly", "2026-12-10");
  assert.equal(away.stage, "alive"); assert.equal(away.bowl, 2); assert.equal(away.frozen, true); assert.equal(away.drainNow, 0);
  // Back on the 13th: the oven trays on the 2nd still count (the leave days are skipped), so it eats 2, not 3.
  const back = P.petState(ev, "Holly", "2026-12-13");
  assert.equal(back.bowl, 2); assert.equal(back.frozen, false); assert.equal(back.drainNow, 2);
  assert.equal(P.petState(ev, "Holly", "2026-12-14").bowl, 0);
});

test("dinner: Mum and Dad earn points for cooking and helping, and the ladder doesn't move", () => {
  const base = [reset1()];
  const ev = [...base, E({ type: "cooked", kid: "Dad", jobs: [], date: "2026-12-01" }), E({ type: "helped", kid: "Mum", jobs: [], date: "2026-12-01" })];
  assert.deepEqual(P.awards(ev, "Dad").map((a) => a.pts), [3]);
  assert.deepEqual(P.awards(ev, "Mum").map((a) => a.pts), [2]);
  assert.deepEqual(R.ladder(ev, "wash"), R.ladder(base, "wash"));
  assert.deepEqual(R.ladder(ev, "away"), R.ladder(base, "away"));
  assert.deepEqual(R.assignment(ev, "2026-12-01"), R.assignment(base, "2026-12-01"));
});

test("pet: overfeeding makes it bloated for the day and wastes the meal", () => {
  const ev = [reset1(), E({ type: "pet_choose", kid: "Emma", species: "bird", date: "2026-12-01" })];
  for (let i = 0; i < 4; i++) ev.push(E({ type: "weekend_done", kid: "Emma", chore: "bathroom", date: "2026-12-01" }));   // 20 banked
  ev.push(feed("Emma", "2026-12-01"), feed("Emma", "2026-12-01"));   // 6 → 9 → 12
  let p = P.petState(ev, "Emma", "2026-12-01");
  assert.equal(p.bowl, 12); assert.equal(p.wouldOverfeed, true); assert.equal(p.mood, "happy");
  ev.push(feed("Emma", "2026-12-01"));                                  // over the top
  p = P.petState(ev, "Emma", "2026-12-01");
  assert.equal(p.mood, "bloated"); assert.equal(p.bowl, 12); assert.equal(p.bank, 11);
  assert.equal(P.petState(ev, "Emma", "2026-12-02").mood, "happy");    // over it the next day (bowl 9)
});

test("pet: new pet costs 15 from the bank; claim jobs wear off; grows after a week", () => {
  const ev = [reset1(), E({ type: "pet_choose", kid: "Holly", species: "gremlin", date: "2026-12-01" })];
  // starter 6 → 4 → 2 → 0 (empty 1, lazy 3 a day from day 3) → dead at the end of 12-04
  assert.equal(P.petState(ev, "Holly", "2026-12-04").stage, "alive");
  assert.equal(P.petState(ev, "Holly", "2026-12-05").stage, "dead");
  for (let i = 0; i < 3; i++) ev.push(E({ type: "weekend_done", kid: "Holly", chore: "bathroom", date: "2026-12-05" }));   // 15
  assert.equal(P.petState(ev, "Holly", "2026-12-05").canBuy, true);
  ev.push(E({ type: "pet_choose", kid: "Holly", species: "dog", date: "2026-12-05" }));
  const p = P.petState(ev, "Holly", "2026-12-05");
  assert.equal(p.stage, "alive"); assert.equal(p.species, "dog"); assert.equal(p.bank, 0); assert.equal(p.bowl, 0); assert.equal(p.lives, 2);
  const oven = (date) => E({ type: "claim_done", kid: "Emma", job: "oven_trays", date });
  const ev2 = [reset1(), oven("2026-12-01"), oven("2026-12-01"), oven("2026-12-02"), oven("2026-12-06")];
  assert.deepEqual(P.awards(ev2, "Emma").map((a) => a.pts), [2, 1, 1, 2]);
  const ld = (date) => E({ type: "claim_done", kid: "Emma", job: "laundry_load", date });
  assert.deepEqual(P.awards([reset1(), ld("2026-12-01"), ld("2026-12-01"), ld("2026-12-02")], "Emma").map((a) => a.pts), [2, 2, 2]);
  const ev3 = [reset1(), E({ type: "pet_choose", kid: "Ben", species: "cat", date: "2026-12-01" })];
  for (let d = 1; d <= 29; d++) { const date = R.addDays("2026-12-01", d - 1); ev3.push(E({ type: "signoff", kid: "Ben", job: "wash", date }), feed("Ben", date)); }
  assert.equal(P.petState(ev3, "Ben", "2026-12-14").kindName, "Kitten");
  assert.equal(P.petState(ev3, "Ben", "2026-12-15").kindName, "Young cat");
  assert.equal(P.petState(ev3, "Ben", "2026-12-29").kindName, "Cat");
});

test("pet: no claim job in 3 days and it eats 3 a day; one claim job puts it back to 2", () => {
  const ev = [reset1(), E({ type: "pet_choose", kid: "Ben", species: "dog", date: "2026-12-01" })];
  for (let i = 0; i < 6; i++) ev.push(E({ type: "weekend_done", kid: "Ben", chore: "bathroom", date: "2026-12-01" }));   // 30 banked
  for (let i = 0; i < 6; i++) ev.push(feed("Ben", "2026-12-01"));     // bowl 6 → 9 → 12 → bloated… only 2 land
  // 12-01..12-02: young pet, normal drain. From 12-03 (3 days old, no claim job) it's 3 a day.
  assert.equal(P.petState(ev, "Ben", "2026-12-03").drainNow, 3);
  ev.push(E({ type: "claim_done", kid: "Ben", job: "kitchen_bin", date: "2026-12-03" }));
  assert.equal(P.petState(ev, "Ben", "2026-12-03").drainNow, 2);
  ev.push(feed("Ben", "2026-12-04"), feed("Ben", "2026-12-05"));    // keep it alive
  assert.equal(P.petState(ev, "Ben", "2026-12-05").drainNow, 2);     // still within 3 days of it
  assert.equal(P.petState(ev, "Ben", "2026-12-06").drainNow, 3);
});

test("pet: a dead pet goes in the graveyard with its name and age", () => {
  const ev = [reset1(), E({ type: "pet_choose", kid: "Holly", species: "cat", date: "2026-12-01" }),
    E({ type: "pet_name", kid: "Holly", name: "Gremlin", date: "2026-12-01" })];
  const p = P.petState(ev, "Holly", "2026-12-06");
  assert.equal(p.stage, "dead");
  assert.equal(p.graves.length, 1);
  assert.equal(p.graves[0].name, "Gremlin"); assert.equal(p.graves[0].species, "cat"); assert.equal(p.graves[0].age, 4);
});

test("something else: Mum or Dad award 1–5 points; counts as a claim job", () => {
  const ev = [reset1(), E({ type: "pet_choose", kid: "Ben", species: "cat", date: "2026-12-01" })];
  ev.push(E({ type: "free_done", kid: "Ben", text: "Sorted the Tupperware cupboard", pts: 4, date: "2026-12-01" }));
  ev.push(E({ type: "free_done", kid: "Ben", text: "Silly", pts: 9, date: "2026-12-01" }));      // capped at 5
  assert.deepEqual(P.awards(ev, "Ben").map((a) => a.pts), [4, 5]);
  assert.equal(P.awards(ev, "Ben")[0].what, "Sorted the Tupperware cupboard");
  for (let i = 0; i < 4; i++) ev.push(feed("Ben", "2026-12-01"));
  assert.equal(P.petState(ev, "Ben", "2026-12-03").drainNow, 2);     // free job counts as a claim job for hunger
  const fl = [E({ type: "free_done", kid: "Holly", text: "x", pts: 1, date: "2026-12-01" }),
    E({ type: "free_done", kid: "Holly", text: "y", pts: 1, date: "2026-12-01" }),
    E({ type: "free_done", kid: "Holly", text: "z", pts: 1, date: "2026-12-01" }),
    E({ type: "claim_done", kid: "Emma", job: "oven_trays", date: "2026-12-01" })];
  assert.equal(R.imbalance(fl).flagged, true);
});

test("no live pet: one hidden bump day 1–4 weeks after losing it, then every 1–4 weeks; same on every phone", () => {
  const ev = [reset1(), E({ type: "pet_choose", kid: "Holly", species: "cat", date: "2026-12-01" })];
  // Holly's pet starves (dies end of 12-04, so no pet from 12-05). Emma and Ben never picked one (no pet from 12-01).
  const days = (k, from, n) => Array.from({ length: n }, (_, i) => R.addDays(from, i)).filter((d) => P.petBump(ev, k, d));
  const holly = days("Holly", "2026-12-05", 400);
  assert.ok(holly.length >= 400 / 28 - 1 && holly.length <= 400 / 7 + 1, `${holly.length}`);
  const gap0 = Math.round((Date.parse(holly[0]) - Date.parse("2026-12-05")) / 864e5);
  assert.ok(gap0 >= 7 && gap0 <= 28, `first bump ${gap0} days in`);
  for (let i = 1; i < holly.length; i++) { const g = Math.round((Date.parse(holly[i]) - Date.parse(holly[i - 1])) / 864e5); assert.ok(g >= 7 && g <= 28, `gap ${g}`); }
  assert.deepEqual(days("Emma", "2026-12-01", 200), days("Emma", "2026-12-01", 200));   // stable
  // a live pet means no bumps
  const live = [reset1(), ...["Holly", "Emma", "Ben"].map((k) => E({ type: "pet_choose", kid: k, species: "dog", date: "2026-12-01" }))];
  assert.equal(R.bumpedOn(live, "2026-12-03").length, 0);   // (unfed, they starve by 12-05 — check while alive)
  // a bumped kid washes first that day
  const bday = days("Ben", "2026-12-01", 200).find((d) => !P.petBump(ev, "Emma", d) && !P.petBump(ev, "Holly", d));
  assert.ok(bday);
  assert.equal(R.assignment(ev, bday).wash, "Ben");
});

test("loads: the next load slotted last night keeps its people after midnight (unless they're on leave)", () => {
  const d1 = "2026-12-04", d2 = "2026-12-05";
  const pets = ["Holly", "Emma", "Ben"].map((k) => E({ type: "pet_choose", kid: k, species: "cat", date: d1 }));
  const a1 = R.assignment([reset1(), ...pets], d1);
  const ev = [reset1(), ...pets,
    E({ type: "signoff", kid: a1.wash, job: "wash", date: d1 }),
    E({ type: "signoff", kid: a1.away, job: "away", date: d1 })];
  const slotted = R.assignment(ev, d1);                 // the next load, slotted last night
  assert.deepEqual(R.assignment(ev, d2), slotted);    // unchanged in the morning
  // if the slotted washer is on leave today, that slot is worked out again
  const lv = E({ type: "leave", kid: slotted.wash, from: d2, fromTime: "00:00", to: d2, toTime: "23:59" });
  assert.notEqual(R.assignment([...ev, lv], d2).wash, slotted.wash);
});

test("one kid away, two loads washed while both others are busy: the waiting put-away shows 'next free', then goes to whoever frees up", () => {
  const day = "2026-12-06";
  const ev = [reset1(), ...["Holly", "Emma", "Ben"].map((k) => E({ type: "pet_choose", kid: k, species: "cat", date: "2026-12-01" })),
    E({ type: "leave", kid: "Emma", from: "2026-12-05", fromTime: "09:00", to: "2026-12-06", toTime: "20:00" })];
  for (let i = 0; i < 3; i++) { const w = R.jobStatus(ev, day)[0].kid; assert.ok(w, "someone washing"); ev.push(E({ type: "signoff", kid: w, job: "wash", date: day })); }
  const st = R.jobStatus(ev, day);
  assert.ok(st.every((c) => c.kid || c.waitingFree), "no card without a person unless it's waiting for someone free");
  const holder = st.find((c) => c.job.id === "away" && c.kid);
  ev.push(E({ type: "signoff", kid: holder.kid, job: "away", date: day }));
  const after = R.jobStatus(ev, day).filter((c) => c.job.id === "away" && c.label !== "This load");
  assert.ok(after.every((c) => c.kid), "the waiting load got the person who freed up");
});

test("Emma away, loads washed back to back: every put-away has a name", () => {
  const day = "2026-12-06";
  const ev = [reset1(), E({ type: "leave", kid: "Emma", from: "2026-12-05", fromTime: "09:00", to: "2026-12-07", toTime: "20:00" })];
  for (let i = 0; i < 5; i++) { const w = R.jobStatus(ev, day)[0].kid; ev.push(E({ type: "parentdid", kid: w, job: "wash", date: day, by: "Dad" })); }
  const st = R.jobStatus(ev, day);
  assert.ok(st.every((c) => c.kid), "no orphan loads");
  assert.ok(st.filter((c) => c.job.id === "away").every((c) => c.kid !== "Emma"));
});

test("loads Mum or Dad washed: labelled as theirs, and the put-aways go down the ladder (nobody doubled)", () => {
  const day = "2026-12-06";
  const ev = [reset1(), E({ type: "leave", kid: "Emma", from: "2026-12-05", fromTime: "09:00", to: "2026-12-07", toTime: "20:00" })];
  for (let i = 0; i < 2; i++) { const w = R.jobStatus(ev, day)[0].kid; ev.push(E({ type: "parentdid", kid: w, job: "wash", date: day, by: "Dad" })); }
  const aways = R.jobStatus(ev, day).filter((c) => c.job.id === "away" && c.label !== "This load");
  assert.deepEqual(aways.map((c) => c.washedBy), ["Dad", "Dad"]);
  assert.notEqual(aways[0].kid, aways[1].kid);
});

test("day back: once their leave ends, they're back in the ladder for the next load (even if the day was ticked off)", () => {
  const d = "2026-12-06";
  const lv = E({ type: "leave", kid: "Emma", from: "2026-12-05", fromTime: "09:00", to: d, toTime: "18:00", offEnd: true });
  const t = (hh) => new Date(`${d}T${hh}:00`).getTime();
  const ev = [reset1(), lv];
  // a load washed at 5pm: Emma not yet back, not given its put-away
  ev.push({ id: "w1", ts: t("17:00"), type: "signoff", kid: R.assignment([reset1(), lv], d).wash, job: "wash", date: d });
  const st1 = R.jobStatus(ev, d).filter((c) => c.job.id === "away" && c.label !== "This load");
  assert.ok(st1.every((c) => c.kid !== "Emma"));
  // a load Dad washed at 7pm: Emma's back, top of putting away, so she gets it
  ev.push({ id: "w2", ts: t("19:00"), type: "parentdid", kid: "Holly", job: "wash", date: d, by: "Dad" });
  const st2 = R.jobStatus(ev, d).filter((c) => c.job.id === "away" && c.label !== "This load");
  assert.equal(st2[st2.length - 1].kid, "Emma", "Emma back in the ladder after 6pm");
});

test("a load is labelled with who was actually signed off for the washing, and they're not given its put-away", () => {
  const day = "2026-12-06";
  const expected = R.assignment([reset1()], day).wash;
  const actual = ["Holly", "Emma", "Ben"].find((k) => k !== expected);
  const ev = [reset1(), E({ type: "signoff", kid: actual, job: "wash", date: day })];
  const load = R.jobStatus(ev, day).find((c) => c.job.id === "away" && c.label !== "This load");
  assert.equal(load.washedBy, actual);
  assert.notEqual(load.kid, actual);
});

test("pet: frozen on approved leave; Mum and Dad's jobs go in their own bank", () => {
  const ev = [reset1(), E({ type: "pet_choose", kid: "Holly", species: "gremlin", date: "2026-12-01" }),
    E({ type: "leave", kid: "Holly", from: "2026-12-01", fromTime: "00:00", to: "2026-12-04", toTime: "23:59" })];
  assert.equal(P.petState(ev, "Holly", "2026-12-05").bowl, 6);
  ev.push(E({ type: "parentdid", kid: "Dad", job: "wash", date: "2026-12-01" }),
    E({ type: "claim_done", kid: "Dad", job: "dishes_away", date: "2026-12-01" }),
    E({ type: "claim_done", kid: "Dad", job: "dishes_away", date: "2026-12-01" }));
  assert.equal(P.petState(ev, "Dad", "2026-12-01").bank, 9);
});

test("weekend: if every chore you're due is taken, you can take what's left", () => {
  const wk = "2026-12-19", order = R.pickOrder(wk), k = order[1];
  const did = (chore, weekend) => { const p = E({ type: "weekend_pick", kid: k, chore, weekend }); return [p, E({ type: "weekend_done", pickId: p.id })]; };
  const ev = [...did("vacuum", "2026-11-28"), ...did("bathroom", "2026-12-05"), ...did("toilet", "2026-12-12"),
    E({ type: "weekend_pick", kid: order[0], chore: "floors", weekend: wk })];
  assert.equal(R.canPick(ev, wk, k, "vacuum").ok, true);
});

test("imbalance flag: one kid doing most claim jobs", () => {
  const ev = [];
  for (let i = 0; i < 7; i++) ev.push(E({ type: "claim_done", job: "kitchen_bin", kid: "Holly", date: "2026-12-01" }));
  ev.push(E({ type: "claim_done", job: "recycling", kid: "Emma", date: "2026-12-01" }));
  ev.push(E({ type: "claim_done", job: "recycling", kid: "Ben", date: "2026-12-01" }));
  const f = R.imbalance(ev);
  assert.equal(f.flagged, true); assert.equal(f.top, "Holly"); assert.equal(f.tally.Holly, 7);
});

test("claim: pending until a parent signs it off", () => {
  const c = E({ type: "claim", job: "recycling", kid: "Ben", date: "2026-12-03" });
  assert.ok(R.claimStatus([c], "recycling", "2026-12-03").pending);
  const d = E({ type: "claim_done", job: "recycling", kid: "Ben", date: "2026-12-03", claimId: c.id });
  const s = R.claimStatus([c, d], "recycling", "2026-12-03");
  assert.ok(s.done); assert.equal(s.pending, undefined);
});

test("Start fresh hides the old record and sets who's first; undo brings it back", () => {
  const old = E({ type: "signoff", kid: "Holly", job: "wash", date: "2026-12-01" });
  const reset = E({ type: "reset", start: { wash: "Ben", away: "Holly" }, date: "2026-12-02" });
  const ev = R.live([old, reset]);
  assert.equal(ev.length, 1);
  const a = R.assignment(ev, "2026-12-02");
  assert.equal(a.wash, "Ben"); assert.equal(a.away, "Holly");
  const back = R.live([old, reset, E({ type: "undo", target: reset.id })]);
  assert.equal(back.length, 1); assert.equal(back[0].id, old.id);
});

test("leave request only counts once approved; decline clears it", () => {
  const day = "2026-12-03";
  const kid = R.assignment([], day).wash;
  const req = E({ type: "leave_request", kid, from: day, to: day, date: day });
  assert.equal(R.leaveRequests([req]).length, 1);
  assert.equal(R.assignment([req], day).wash, kid); // not approved yet -> still on
  const ok = E({ type: "leave", kid, from: day, to: day, requestId: req.id, date: day });
  assert.equal(R.leaveRequests([req, ok]).length, 0);
  assert.notEqual(R.assignment([req, ok], day).wash, kid);
  const no = E({ type: "leave_decline", kid, requestId: req.id, date: day });
  assert.equal(R.leaveRequests([req, no]).length, 0);
});

test("leave by date and time: only full days away are skipped", () => {
  const kid = R.assignment([], "2026-12-06").wash;
  // 6 pm Sunday 6th to 10 am Wednesday 9th -> Mon 7 and Tue 8 off; Sun and Wed still on
  const lv = E({ type: "leave", kid, from: "2026-12-06", fromTime: "18:00", to: "2026-12-09", toTime: "10:00" });
  assert.equal(R.onLeave([lv], kid, "2026-12-06"), false);
  assert.equal(R.onLeave([lv], kid, "2026-12-07"), true);
  assert.equal(R.onLeave([lv], kid, "2026-12-08"), true);
  assert.equal(R.onLeave([lv], kid, "2026-12-09"), false);
  assert.equal(R.awayAnyTime([lv], kid, "2026-12-06"), true);
});

test("extra loads by parents don't move the ladder", () => {
  const day = "2026-12-03";
  const before = R.assignment([], "2026-12-04");
  const ev = [E({ type: "extra_dishes", kid: "Mum", date: day })];
  assert.deepEqual(R.assignment(ev, "2026-12-04"), before);
  assert.equal(R.extraLoads(ev, day).length, 1);
});

test("loads: a load signed off mid-day means the next load goes to the next person", () => {
  const day = "2026-12-03";
  const first = R.assignment([], day);
  const ev = [E({ type: "signoff", kid: first.wash, job: "wash", date: day }), E({ type: "signoff", kid: first.away, job: "away", date: day })];
  const second = R.assignment(ev, day);
  assert.notEqual(second.wash, first.wash);
  assert.notEqual(second.away, first.away);
  assert.equal(R.loadsToday(ev, day).length, 2);
});

test("each job moves up as soon as it's signed off; the other job keeps its person", () => {
  const day = "2026-12-03";
  const first = R.assignment([], day);
  const ev = [E({ type: "signoff", kid: first.wash, job: "wash", date: day })];
  const now = R.assignment(ev, day);
  assert.notEqual(now.wash, first.wash);
  assert.equal(now.away, first.away);     // put-away person unchanged
});

test("loads: parent 'I did it' finishes the half but the kid stays top for the next load", () => {
  const day = "2026-12-03";
  const first = R.assignment([], day);
  const ev = [E({ type: "parentdid", kid: first.wash, job: "wash", date: day, by: "Dad" }),
              E({ type: "signoff", kid: first.away, job: "away", date: day })];
  assert.equal(R.assignment(ev, day).wash, first.wash);
});

test("loads: cook's half is covered by a parent and counts as the cook's turn", () => {
  const day = "2026-12-03";
  const first = R.assignment([], day);
  const cook = first.wash;
  const ev = [E({ type: "cooked", kid: cook, date: day, jobs: R.jobsHeld([], cook, day), by: "Mum" })];
  assert.equal(R.jobStatus(ev, day)[0].state, "cooked");
  ev.push(E({ type: "parentdid", kid: cook, job: "wash", date: day, by: "Mum" }), E({ type: "signoff", kid: first.away, job: "away", date: day }));
  assert.notEqual(R.assignment(ev, day).wash, cook); // cook dropped down for the next load
});

test("kid says done: waits for approval; approve completes, decline clears", () => {
  const day = "2026-12-03";
  const a = R.assignment([], day);
  const claim = E({ type: "done_claim", kid: a.wash, job: "wash", date: day });
  assert.equal(R.jobStatus([claim], day)[0].state, "claimed");
  assert.equal(R.ladder([claim], "wash").at(-1) === a.wash, false); // a claim alone doesn't count
  const approved = [claim, E({ type: "signoff", kid: a.wash, job: "wash", date: day })];
  assert.equal(R.loadsToday(approved, day).length, 1);
  assert.notEqual(R.assignment(approved, day).wash, a.wash);
  const declined = R.live([claim, E({ type: "undo", target: claim.id })]);
  assert.equal(R.jobStatus(declined, day)[0].state, "todo");
});

test("each washed load gets its own putter-away, going down the ladder in turn", () => {
  const day = "2026-12-03";
  const a1 = R.assignment([], day);               // load 1: washer + putter
  const ev = [E({ type: "signoff", kid: a1.wash, job: "wash", date: day })]; // load 1 washed
  const st = R.jobStatus(ev, day);
  const washNow = st[0].kid;
  const aways = st.filter((x) => x.job.id === "away");
  assert.equal(aways.length, 2);                 // load 1 put-away still to do + load 2 put-away
  assert.equal(aways[0].kid, a1.away);           // load 1 keeps its putter
  assert.notEqual(aways[1].kid, a1.away);        // load 2: next one down — load 1's putter has had their go
  ev.push(E({ type: "signoff", kid: a1.away, job: "away", date: day }));
  assert.equal(R.jobStatus(ev, day).filter((x) => x.job.id === "away").length, 1);
});

test("put-aways go down the ladder in turn, busy or not: the next load goes to the next person down", () => {
  const day = "2026-12-03";
  const ev = [];
  for (let i = 0; i < 4; i++) { const w = R.jobStatus(ev, day)[0].kid; ev.push(E({ type: "parentdid", kid: w, job: "wash", date: day, by: "Dad" })); }
  // Dad covered the washing each time, so the same kid stays top of washing; the put-aways alternate between the other two
  const aways = R.jobStatus(ev, day).filter((x) => x.job.id === "away" && x.label !== "This load").map((x) => x.kid);
  assert.ok(aways.every(Boolean), "every put-away has a name");
  for (let i = 1; i < aways.length; i++) assert.notEqual(aways[i], aways[i - 1], "never the same person twice in a row");
});

test("90 reliable days: even split and no doubles", () => {
  let ev = []; const done = { Holly: 0, Emma: 0, Ben: 0 }; let doubles = 0;
  let day = "2026-12-01";
  for (let i = 0; i < 90; i++) {
    const a = R.assignment(ev, day);
    if (a.wash === a.away) doubles++;
    for (const job of ["wash", "away"]) { ev.push(E({ type: "signoff", kid: a[job], job, date: day })); done[a[job]]++; }
    day = R.addDays(day, 1);
  }
  assert.equal(doubles, 0);
  assert.deepEqual(Object.values(done), [60, 60, 60]);
});

test("reshuffle evens both ladders with the picked kids on top, and keeps the rest of the record", () => {
  const day = "2026-12-06";
  const ev = [
    E({ type: "signoff", kid: "Emma", job: "wash", date: day }), E({ type: "signoff", kid: "Ben", job: "wash", date: day }),
    E({ type: "signoff", kid: "Emma", job: "away", date: day }), E({ type: "signoff", kid: "Ben", job: "away", date: day }),
    E({ type: "pet_choose", kid: "Holly", species: "cat", date: day }),
  ];
  assert.equal(R.ladder(ev, "wash")[0], "Holly");
  assert.equal(R.ladder(ev, "away")[0], "Holly");
  ev.push(E({ type: "ladder_reset", start: { wash: "Ben", away: "Emma" }, date: day }));
  assert.deepEqual(R.ladder(ev, "wash"), ["Ben", "Holly", "Emma"]);
  assert.deepEqual(R.ladder(ev, "away"), ["Emma", "Ben", "Holly"]);
  assert.equal(R.live(ev).length, ev.length);   // nothing hidden
  ev.push(E({ type: "signoff", kid: "Ben", job: "wash", date: day }));
  assert.equal(R.ladder(ev, "wash").at(-1), "Ben");
});

test("undoing a reshuffle brings the old ladder back", () => {
  const day = "2026-12-06";
  const ev = [E({ type: "signoff", kid: "Emma", job: "wash", date: day }), E({ type: "signoff", kid: "Ben", job: "wash", date: day })];
  const r = E({ type: "ladder_reset", start: { wash: "Ben", away: "Emma" }, date: day });
  ev.push(r, E({ type: "undo", target: r.id }));
  assert.equal(R.ladder(R.live(ev), "wash")[0], "Holly");
});

test("Mum or Dad can set a kid's bank to an exact number; later points add on", () => {
  const day = "2026-12-07";
  const ev = [E({ type: "pet_choose", kid: "Ben", species: "cat", date: day })];
  for (let k = 0; k < 6; k++) ev.push(E({ type: "signoff", kid: "Ben", job: k % 2 ? "away" : "wash", date: day }));
  assert.ok(P.petState(ev, "Ben", day).bank > 4);
  ev.push(E({ type: "points_set", kid: "Ben", bank: 4, date: day }));
  assert.equal(P.petState(ev, "Ben", day).bank, 4);
  ev.push(E({ type: "signoff", kid: "Ben", job: "wash", date: day }));
  assert.ok(P.petState(ev, "Ben", day).bank > 4);
});

test("a weekend job done early pays its points the day it's done", () => {
  const monday = new Date(2026, 11, 7, 8, 40).getTime();
  const ev = [{ id: "c1", ts: monday, type: "claim_done", job: "bins_monday", kid: "Dad", date: "2026-12-12" }];
  assert.equal(P.awards(ev, "Dad")[0].date, "2026-12-07");
});

// ---------- shadow ladder (v1.75) ----------
const at = (day, hh = 19, mm = 0) => new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8), hh, mm).getTime();
let sts = 0;
const S_ = (o, day, hh) => ({ id: `s${++sts}`, ts: at(day, hh) + sts, date: day, by: "Dad", ...o });
const hollyAway = (from, to) => S_({ type: "leave", kid: "Holly", from, fromTime: "00:00", to, toTime: "23:59" }, "2026-12-10", 9);
const reset = () => S_({ type: "reset", start: { wash: "Holly", away: "Emma" } }, "2026-12-10", 8);

test("on leave (from 11 Dec) you stay on the ladder and your turn shows as on leave", () => {
  const ev = [reset(), hollyAway("2026-12-12", "2026-12-13")];
  const s = R.jobStatus(ev, "2026-12-12")[0];
  assert.equal(s.kid, "Holly"); assert.equal(s.onLeave, true);
});

test("before 11 Dec, leave still skips you (old days don't change)", () => {
  const ev = [reset(), S_({ type: "leave", kid: "Holly", from: "2026-12-09", fromTime: "00:00", to: "2026-12-09", toTime: "23:59" }, "2026-12-08", 9)];
  const s = R.jobStatus(ev, "2026-12-09")[0];
  assert.notEqual(s.kid, "Holly"); assert.ok(!s.onLeave);
});

test("a covered turn counts as hers, she owes it, and the points go to whoever covered", () => {
  const ev = [reset(), hollyAway("2026-12-12", "2026-12-13"), S_({ type: "signoff", kid: "Holly", job: "wash", coveredBy: "Dad" }, "2026-12-12")];
  assert.equal(R.owedTurns(ev, "Holly"), 1);
  assert.equal(R.ladder(ev, "wash").at(-1), "Holly");            // the ladder moved on as if she'd done it
  assert.equal(P.awards(ev, "Dad").length, 1);
  assert.equal(P.awards(ev, "Holly").length, 0);
});

test("a kid covering doesn't lose their place on the ladder", () => {
  const ev = [reset(), hollyAway("2026-12-12", "2026-12-13")];
  const before = R.ladder(ev, "wash").indexOf("Ben");
  ev.push(S_({ type: "signoff", kid: "Holly", job: "wash", coveredBy: "Ben" }, "2026-12-12"));
  assert.ok(R.ladder(ev, "wash").indexOf("Ben") <= before);
  assert.equal(P.awards(ev, "Ben")[0].pts, 3);
});

test("back home: brought to the top once a day until paid back; whoever was due gets the night off", () => {
  const ev = [reset(), hollyAway("2026-12-12", "2026-12-13")];
  for (const d of ["2026-12-12", "2026-12-13"]) {
    const s = R.jobStatus(ev, d);
    for (const c of s) if (c.onLeave) ev.push(S_({ type: "signoff", kid: c.kid, job: c.job.id, coveredBy: "Mum" }, d, 20));
    for (const c of R.jobStatus(ev, d)) if (c.kid && !c.onLeave) ev.push(S_({ type: "signoff", kid: c.kid, job: c.job.id }, d, 21));
  }
  const owed = R.owedTurns(ev, "Holly");
  assert.ok(owed >= 1);
  let days = 0;
  for (let d = "2026-12-14"; R.owedTurns(ev, "Holly") > 0 && days < 30; d = R.addDays(d, 1), days++) {
    let jobsToday = 0;
    for (let load = 0; load < 2; load++) {
      const st = R.jobStatus(ev, d).filter((c) => c.label === "This load" || c.load);
      for (const c of st) {
        if (!c.kid) continue;
        if (c.kid === "Holly") jobsToday++;
        ev.push(S_({ type: "signoff", kid: c.kid, job: c.job.id, ...(c.payback ? { payback: true, for: c.payback.for } : {}) }, d, 18 + load));
      }
    }
    const paid = ev.filter((e) => e.payback && e.date === d).length;
    assert.ok(paid <= 1, "never more than one payback a day");
  }
  assert.equal(R.owedTurns(ev, "Holly"), 0);
  assert.equal(days, owed, "one owed turn paid back per day");
});

test("owed list: says which turns are owed, and a payback clears the oldest for that job", () => {
  const c = (job, by, d, h) => S_({ type: "signoff", kid: "Holly", job, coveredBy: by }, d, h);
  const ev = [reset(), c("away", "Dad", "2026-12-11", 9), c("wash", "Mum", "2026-12-12", 18), c("away", "Ben", "2026-12-12", 22),
    S_({ type: "signoff", kid: "Holly", job: "wash", payback: true, for: "Ben" }, "2026-12-15", 7)];
  const show = () => R.owedList(ev, "Holly").map((e) => `${e.job} ${e.date} ${e.coveredBy}`);
  assert.deepEqual(show(), ["away 2026-12-11 Dad", "away 2026-12-12 Ben"]);
  assert.equal(R.owedList(ev, "Holly").length, R.owedTurns(ev, "Holly"));
  ev.push(S_({ type: "signoff", kid: "Holly", job: "away", payback: true, for: "Emma" }, "2026-12-16", 7));
  assert.deepEqual(show(), ["away 2026-12-12 Ben"]);
  assert.deepEqual(R.owedList(ev, "Ben"), []);
});

test("a job signed off late keeps the day it was done", () => {
  const claim = S_({ type: "done_claim", kid: "Emma", job: "wash", by: "Emma" }, "2026-12-15", 23);
  const off = S_({ type: "signoff", kid: "Emma", job: "wash" }, "2026-12-17", 20);
  const direct = S_({ type: "signoff", kid: "Emma", job: "wash" }, "2026-12-18", 20);
  const ev = [reset(), claim, off, direct];
  assert.equal(R.doneAt(ev, off), claim.ts);
  assert.equal(R.doneAt(ev, direct), direct.ts, "an old tap isn't reused for the next load");
  const g = R.logGroups(ev, "2026-12-18");
  assert.ok(g.find((x) => x.date === "2026-12-15").rows.includes(off));
  assert.ok(!g.find((x) => x.date === "2026-12-17"));
  assert.equal(R.jobStatus(ev.slice(0, 3), "2026-12-17").find((s) => s.load).washedAt, claim.ts);
  assert.deepEqual(R.ladder(ev.filter((e) => e !== claim), "wash"), R.ladder(ev, "wash"), "ladder not touched");
});

test("payback turn counts for whoever was due, not the payer", () => {
  const ev = [reset(), S_({ type: "signoff", kid: "Holly", job: "wash", payback: true, for: "Ben" }, "2026-12-14")];
  assert.equal(R.ladder(ev, "wash").at(-1), "Ben");
});

test("plants: only bought while the pet's full, cost comes off the bank, and they stay", () => {
  const ev = [{ id: "r", ts: at("2026-12-10", 8), type: "reset", date: "2026-12-10" },
    { id: "c", ts: at("2026-12-10", 9), type: "pet_choose", kid: "Emma", species: "cat", date: "2026-12-10" },
    ...[1, 2, 3, 4].map((i) => ({ id: "w" + i, ts: at("2026-12-10", 10 + i), type: "signoff", kid: "Emma", job: "wash", date: "2026-12-10" })),
    { id: "f", ts: at("2026-12-10", 15), type: "pet_feed", kid: "Emma", date: "2026-12-10" }];
  let p = P.petState(ev, "Emma", "2026-12-10");
  assert.equal(p.bowl, 9); assert.equal(p.canBuyPlant, true); assert.equal(p.bank, 9);
  ev.push({ id: "b", ts: at("2026-12-10", 16), type: "plant_buy", kid: "Emma", plant: "orchid", date: "2026-12-10" });
  p = P.petState(ev, "Emma", "2026-12-10");
  assert.deepEqual(p.plants, ["orchid"]); assert.equal(p.bank, 3);
  assert.equal(P.petState(ev, "Emma", "2026-12-11").canBuyPlant, false);   // tummy's down after a day: feed first
});

let fail = 0;
for (const [n, fn] of tests) {
  try { fn(); console.log("ok   ", n); } catch (e) { fail++; console.log("FAIL ", n, "\n     ", e.message); }
}
console.log(`\n${tests.length - fail}/${tests.length} passed`);
process.exit(fail ? 1 : 0);
