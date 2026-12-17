// The house rules, in plain words. Shown on the Rules tab.
// **bold** is allowed; each section is a card, each "sub" a heading inside it.
export const RULES = [
  { h: "Why this exists", p: "You shouldn’t have to be asked to help keep the house looked after. This app keeps a record of who did what and when, so nobody has to argue about it." },
  { h: "Dishes", parts: [
    { sub: "Washing", li: [
      "Wash everything.",
      "**A load is at least a full rack. Three dishes isn’t a load.** If it’s not a full rack, it won’t be signed off.",
      "Each load has its own washer and its own putter-away. There’s no lunch load or dinner load; there are as many loads as the day needs.",
      "Dishes don’t have a set time. They just have to be done that day." ] },
    { sub: "Putting away", li: [
      "Dry them or let them drain, then put everything away.",
      "Letting them drain doesn’t end your job. Putting them away is still yours.",
      "If the rack is full, dry what’s there to make room." ] },
    { sub: "Table and bench", li: [
      "**If we eat at the table, whoever isn’t on dishes clears the table and wipes down the bench.**" ] } ] },
  { h: "The ladder", li: [
    "Whoever has done a job the fewest times is at the top, so they’re next.",
    "**If two people are level, whoever’s waited longest goes first.**",
    "Once a job is signed off, you drop to the bottom of that job’s ladder.",
    "Nobody holds two put-aways at once. If everyone’s busy, the next load waits for whoever frees up first.",
    "If you’re out, skip it, or don’t do it, nothing happens to you. You just stay at the top until you do it.",
    "No debts, no trades, no swaps. The ladder evens itself out." ] },
  { h: "Keeping it fair", li: [
    "**It evens out over time, not every week.** One week you might do more than the others; over a month it comes back level, because whoever’s done the least is always next.",
    "The ladder is there for everyone to see. Nobody has to remember who did it last.",
    "**Claim jobs are watched too.** If one of you has done more than half of the last 10 claim jobs, the app flags it to Mum and Dad, with the numbers for each of you.",
    "The record is the record. If there’s an argument, the log settles it." ] },
  { h: "Push and reassign", li: [
    "**Push to tomorrow:** Mum or Dad can hold a job over to tomorrow. It’s still yours, and you stay at the top until it’s done.",
    "**Reassign:** Mum or Dad can move a job to someone else. Whoever does it gets the turn and drops down the ladder. If it was yours, you stay at the top.",
    "Both are logged." ] },
  { h: "Cooking and helping", li: [
    "If you cook or help with dinner, you’re off dishes that night, and **it counts as your turn.** Once it’s signed off, you go to the bottom of that ladder.",
    "Mum and Dad get pet points for cooking (3) and helping (2) too. It doesn’t put them on the dishes ladder or move anyone on it.",
    "**Mum or Dad decide who covers your job:** cover it themselves, **pull the next one forward** (whoever’s top of that ladder does it tonight, and it counts as their turn — if they were on the other job, they swap over and the next person on that ladder takes it), or **push it** (it waits until tomorrow and goes to whoever’s next then).",
    "*Example: Holly cooks on her washing night. Ben was next, so Mum pulls him forward. Ben washes and drops down. Holly’s cooking counts, so she drops down too. Emma’s next.*",
    "Mum and Dad get flexibility too.",
    "Baking or making your own stuff doesn’t count. You clean up your own mess." ] },
  { h: "Leave", li: [
    "Ask for leave in the app, and Mum or Dad approve it.",
    "Full days away are off dishes.",
    "**The day you leave and the day you get back are Mum or Dad’s call.** Leave early or get back late and you’re likely off. Leave in the evening and you’re probably still on. They decide when they approve it.",
    "**Weekend chores still count.** If you’re away over a weekend, do your chore before you go.",
    "**On leave you stay on the ladder.** When it’s your turn, whoever covers it (Mum, Dad or one of the others) gets the points, and you owe that turn.",
    "**Back home, you’re brought to the top once a day until you’ve paid back every turn that was covered for you.** One a day, never doubled up. Whoever was due that turn gets the night off. That’s your rule; you agreed to it.",
    "No loads while you’re away, nothing owed. Going away never gets anyone out of their share." ] },
  { h: "Done means signed off", li: [
    "When you’ve finished, tap **I’ve done it**. Only Mum or Dad can sign it off.",
    "If it wasn’t done properly, they’ll decline it and talk to you. It isn’t logged.",
    "Mum or Dad can push a job to tomorrow or move it to someone else. They have the final say." ] },
  { h: "Weekend", li: [
    "The first pick rotates every weekend. Once that person has picked, it’s a free-for-all.",
    "You can’t pick a chore again until you’ve done all the others.",
    "If every chore you’re due for is taken, take what’s left. There’s always something to do.",
    "Leftover chores open up once everyone has picked one.",
    "Mum and Dad can take a chore too. When the chores run out, whoever’s left gets the weekend off.",
    "Going away? Your weekend chore is due before you leave." ] },
  { h: "Every week", li: [
    "Bins out for Monday isn’t one of the weekend picks. It still has to be done every weekend, by anyone, and it’s about five minutes.",
    "Recycling goes out every second Monday." ] },
  { h: "Pets", li: [
    "Everyone has a pet — you pick a cat, dog, gremlin or bird. **It’s only fed by your own jobs** once they’re signed off. Nobody else’s jobs touch it.",
    "**Points:** washing 3, drying & putting away 3, cooking 3, helping 2, toilet 4, bathroom 5, floors 4, vacuuming 3, bins out 2. Claim jobs: kitchen bin 1, recycling 1, towels & laundry sort 2, oven trays 2, laundry load 2.",
    "**Claim jobs wear off:** do the same one again within 3 days and it’s worth half, then 1. A different job pays full points. **Laundry loads don’t wear off** — they never stop.",
    "**Keep your pet alive.** No live pet and you can be bumped to the top of the washing ladder — at random, whatever your turn.",
    "**Your points go in your bank. You feed your pet from the bank** — 3 points a meal. Bank as much as you like.",
    "Its **tummy** (the 12 dots) empties 2 points a day.",
    "**On approved leave your pet is frozen.** It doesn’t eat and it can’t die while you’re away. It picks up where it left off when you’re back.",
    "**Only doing the standard jobs?** No claim job in your last 3 days at home and its tummy empties 3 a day instead of 2. Days on leave don’t count. One claim job puts it back to normal.",
    "**Its tummy holds 12 points.** Each feed drops a meal (3 points) in its bowl and it eats it. Feeding early is fine as long as there’s room. Feed it when there isn’t room for 3 more and it’s bloated and sick for the day — that meal is wasted.",
    "It starts small and grows up after a week. Feeding it doesn’t cost more as it grows.",
    "**Plants:** once your pet’s happy (tummy 9 or more), you can buy plants to sit next to it — chrysanthemum 2, snake plant 4, orchid 6, monstera 10. As many as you like, no watering. Feeding comes first: no plants while it’s hungry.",
    "If your pet dies, its plants go into storage and come back out with your next one.",
    "**Empty tummy for 2 days and it dies** — even if you’ve got points in the bank. It goes in the graveyard with a cross, its name and how old it was. A new one costs 15 points from your bank." ] },
  { h: "Claim jobs", li: [
    "Anyone can do these, any time: kitchen bin, recycling, towels and laundry sorting, laundry loads, oven trays.",
    "**Every claim job is logged** — who did it and when.",
    "Mum and Dad log any extra dishes loads they do as claim jobs. That doesn’t move anyone on the ladder.",
    "**Something else:** did a job that isn’t listed (like sorting the Tupperware cupboard)? Write it in. Mum or Dad sign it off and give it 1–5 points. It counts as a claim job.",
    "**Claim jobs are watched.** If one of you has done more than half of the last 10 claim jobs, the app flags it to Mum and Dad, with the numbers for each of you." ] },
];
