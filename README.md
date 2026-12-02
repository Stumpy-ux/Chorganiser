# The Chorganiser

A family chore app for the dishes, weekend chores and claim jobs. It works on any phone through a web link. Open it, then use **Add to Home Screen** and it behaves like an app.

It's plain HTML, CSS and JavaScript (ES6), with no build step.

## What it does
- **Dishes.** Each night there's one person washing and one putting away, decided by a **ladder** for each job. The person who did the job longest ago is at the top. When you do the job you drop to the bottom. If you miss it, you stay at the top.
- **Only Mum or Dad sign jobs off.** Parents get two buttons on each job: **Sign off** counts it as the kid's, and **I did it** logs it as the parent's, so the kid stays at the top. Parents also have **Push to tomorrow** and **Reassign**.
- **Dinner & help.** Mum or Dad log who cooked or helped. If a kid cooks, a parent covers their dishes job, and signing off the cooking counts as the kid's turn.
- **Claim jobs** (kitchen bin, inside recycling, bins out for Monday). Anyone can claim one and a parent signs it off. There's an imbalance flag that only parents see.
- **Weekend chores.** The pick order rotates each weekend. You can't pick the same chore as last weekend, and anything left over is open for anyone to claim.
- **Leave.** Mum or Dad add leave. Someone on leave is skipped and stays at the top of the ladder for when they're back.
- **Log.** Who did what, and when.
- **Sign in.** Each person picks their name and sets a 4-digit PIN. Parents can reset PINs from the account button at the top right.

## Step 1 — Put it on GitHub Pages
1. In this repo, go to **Settings → Pages**.
2. Under **Build and deployment**, set Source to **Deploy from a branch**, Branch to **main**, folder **/ (root)**, then **Save**.
3. After a minute it's live at **https://stumpy-ux.github.io/Chorganiser/**.

At this point the app runs in **demo mode**. Everything works, but it's saved on that one phone only.

## Step 2 — Connect Firebase so every phone shares the same record (about 10 minutes, free)
1. Go to https://console.firebase.google.com and sign in with a Google account.
2. **Add project**, name it `chorganiser`. Google Analytics can be turned off.
3. **Build → Firestore Database → Create database**. Choose a location near you (e.g. `australia-southeast1`) and start in **production mode**.
4. Go to the **Rules** tab, paste in everything from `firestore.rules` in this repo, and **Publish**.
5. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable**.
6. Go to **Project settings** (the gear icon) → **Your apps** and click the **web** icon (`</>`). Register the app as "Chorganiser". Hosting isn't needed.
7. Firebase shows a `firebaseConfig = { ... }` block. Copy the part inside the braces.
8. In this repo, open `js/config.js` and replace `export const FIREBASE_CONFIG = null;` with:
   ```js
   export const FIREBASE_CONFIG = {
     apiKey: "…",
     authDomain: "…",
     projectId: "…",
     storageBucket: "…",
     messagingSenderId: "…",
     appId: "…",
   };
   ```
9. Commit. When the demo-mode banner disappears, every phone is sharing the same record.

The Firebase web config isn't a secret; it's meant to live in the page. Access is controlled by the rules in step 4.

## Settings (`js/config.js`)
- Names, jobs, weekend chores and claim jobs.
- `RECYCLING_MONDAY`: set this to any Monday when recycling was collected (e.g. `"2026-12-07"`) so the app knows which weeks are recycling weeks.
- `FLAG_WINDOW` / `FLAG_SHARE`: when the parents-only imbalance flag shows. The default is more than half of the last 10 claim jobs.

## How it's built
- `js/rules.js` holds all the rules as plain functions. Every action is saved as an event, and the ladder, who's up and the log are all worked out from that record. Nothing is stored twice.
- `js/store.js` handles saving: Firebase, or the phone's own storage in demo mode.
- `js/app.js` contains the screens.
- `tests/rules.test.js` checks the rules. Run it with `node tests/rules.test.js`.

## Good to know
- The PIN is family-level protection that stops siblings ticking things as each other. It isn't bank-grade security.
- Start fresh (Mum or Dad): tap your initial at the top right → **Start fresh…**, choose who washes first and who puts away first, type RESET, and tap **Start fresh**. This clears the ladders, log, picks, claims and leave, but PINs stay the same. If you do it by mistake, the same menu has **Undo the last Start fresh**, which brings the old record back.
- Undo: parents can undo any sign-off, claim, pick or leave. The undo is recorded in the log too.
