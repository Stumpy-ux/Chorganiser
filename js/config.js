// The Chorganiser — family settings.
// Edit this file to change names or connect Firebase.

// Shown in the account menu so you can check a phone has the latest version.
export const VERSION = "1.40";
// Pet is built but hidden until the design is agreed.
export const PET_ON = false;

export const KIDS = ["Holly", "Emma", "Ben"];
export const PARENTS = ["Mum", "Dad"];

// Daily dishes jobs. Each has its own ladder.
export const JOBS = [
  { id: "wash", name: "Washing", desc: "Wash everything" },
  { id: "away", name: "Putting away", desc: "Dry or drain, then put away everything" },
];

// Weekend chores the kids pick from.
export const WEEKEND_CHORES = [
  { id: "bathroom", name: "Bathroom", desc: "Shower, bath, wipe down walls" },
  { id: "toilet", name: "Toilet", desc: "Toilet and toilet walls" },
  { id: "floors", name: "Floors", desc: "Kitchen, laundry, bathroom, toilet" },
  { id: "vacuum", name: "Vacuuming", desc: "Whole house" },
];

// Claim jobs — anyone can take these. "repeat" jobs can be done more than once a day.
export const CLAIM_JOBS = [
  { id: "kitchen_bin", name: "Kitchen bin full", desc: "Empty into the outside bin", where: "today" },
  { id: "recycling", name: "Inside recycling full", desc: "Empty into the outside recycling bin", where: "today" },
  { id: "towels_sort", name: "Fold towels & sort laundry", desc: "Fold the towels and sort the clean laundry", where: "today", repeat: true },
  { id: "oven_trays", name: "Oven trays", desc: "Wash and put away the oven trays", where: "today", repeat: true },
  { id: "laundry_load", name: "Laundry load", desc: "Put a load through and hang it out or dry it", where: "today", repeat: true },
  // Mum and Dad only: dishes they do on top of the ladder. Logged, doesn't move anyone on the ladder.
  { id: "dishes_wash", name: "Dishes — washed a load", desc: "Mum or Dad, on top of the ladder. Doesn’t change anyone’s turn", where: "today", repeat: true, parents: true },
  { id: "dishes_away", name: "Dishes — dried & put away", desc: "Mum or Dad, on top of the ladder. Doesn’t change anyone’s turn", where: "today", repeat: true, parents: true },
  { id: "bins_monday", name: "Bins out for Monday", desc: "All inside bins into the outside bin, out to the road", where: "weekend" },
];

// Any Monday that recycling WAS collected (YYYY-MM-DD). Recycling is every second Monday.
// Leave as null until you know one — the app will then say "check if it's recycling week".
export const RECYCLING_MONDAY = "2026-12-07";

// Imbalance flag (parents only): show when one kid has done more than
// FLAG_SHARE of the last FLAG_WINDOW claim jobs.
export const FLAG_WINDOW = 10;
export const FLAG_SHARE = 0.5;

// Firebase settings. Paste yours here (see README). While this is null the app runs
// in DEMO MODE: everything works, but it's saved on this phone only.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDm8x7-Hio4VeVrGlVwkwdSqLgSQN7DkU8",
  authDomain: "chorganiser-3ea1a.firebaseapp.com",
  projectId: "chorganiser-3ea1a",
  storageBucket: "chorganiser-3ea1a.firebasestorage.app",
  messagingSenderId: "185579659145",
  appId: "1:185579659145:web:647ac95262b95252c14b58",
};

// Name for this family's data in Firebase (letters/numbers only).
export const FAMILY_ID = "odonnell";
