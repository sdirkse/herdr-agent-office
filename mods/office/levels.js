// Growing the company. A run moves through bigger offices; each move needs that office's goals
// met. From the last office you can raise a funding round: the run starts over in a small office,
// but every round raises all income for good and unlocks an achievement.

const earned = amount => ({
  id: `earned-${amount}`,
  label: `Earn $${amount.toLocaleString()} in this office run`,
  progress: e => [e.company().run.earned, amount],
  money: true,
});
const floorPieces = n => ({
  id: `floor-${n}`,
  label: `Own ${n} pieces of floor furniture`,
  progress: e => [e.floor().filter(f => !e.isWall(f.item)).length, n],
});
const upgradedDesks = n => ({
  id: `desks-${n}`,
  label: `Give ${n} desks a bonus upgrade`,
  progress: e => [Object.keys(e.state.deskItems ?? {}).filter(i => e.bonusAt(i) > 0).length, n],
});
const workingAtOnce = n => ({
  id: `working-${n}`,
  label: `Have ${n} agents working at the same time`,
  progress: e => [e.company().run.peakWorking, n],
});

// Goals get harder with every round raised: money goals grow ×GOAL_SCALE per round (rounded to
// a tidy amount), count goals by a step. Each office's `goals` is a function of the rounds raised.
export const GOAL_SCALE = 1.8;
const tidy = x => { const m = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return Math.round(x / m) * m; };
const scaled = (base, r) => tidy(base * GOAL_SCALE ** r);

// `w` × `h`: the room's size. Desks always stay left; the rest is open floor. Offices grow deeper,
// not wider, so the room still fits beside the shop. `look` is the building (scene.js draws its
// wall, windows and view); `styles` the floor and wall it comes with, free there. The garage
// is the garage; every office after it has windows and can be restyled.
export const LEVELS = [
  { name: "Garage", about: "Where every great company starts.", w: 980, h: 560, garage: true, look: "garage", goals: () => [] },
  { name: "Loft", about: "A loft of your own, with big windows and room to breathe.", w: 980, h: 640,
    look: "loft", styles: { floor: "wood", wall: "brick" }, welcome: "Exposed brick, factory windows and more floor to fill.",
    goals: r => [earned(scaled(150, r)), floorPieces(3 + r)] },
  { name: "Office floor", about: "A whole floor: space for a proper lounge.", w: 980, h: 720,
    look: "office", styles: { floor: "carpet", wall: "plaster" }, welcome: "Carpet, a lift and a view from the twelfth floor.",
    goals: r => [earned(scaled(500, r)), upgradedDesks(Math.min(8, 4 + r))] },
  { name: "Penthouse", about: "The top floor. Investors are calling.", w: 980, h: 800,
    look: "penthouse", styles: { floor: "marble", wall: "walnut" }, welcome: "Marble, walnut and the skyline at your feet.",
    goals: r => [earned(scaled(1500, r)), workingAtOnce(Math.min(6, 4 + Math.floor(r / 2)))] },
];

/** What raising the next round needs, from the last office, with `r` rounds raised so far. */
export const roundGoals = r => [earned(scaled(3000, r))];

// The funding rounds, in order. Raising one unlocks its achievement and its income bonus, for good.
// Rounds not raised yet stay secret on the achievements page.
export const ROUNDS = ["Seed", "Series A", "Series B", "Series C", "Series D", "IPO"];
export const ACHIEVEMENTS = [
  { round: 1, icon: "🌱", title: "Seed money", about: "Someone believed in the garage." },
  { round: 2, icon: "🚀", title: "Series A", about: "A real product, real customers, real investors." },
  { round: 3, icon: "📈", title: "Series B", about: "Growth is no longer a hope but a plan." },
  { round: 4, icon: "🏢", title: "Series C", about: "The company has outgrown its founders' couch." },
  { round: 5, icon: "🦄", title: "Series D", about: "A unicorn, at least on paper." },
  { round: 6, icon: "🔔", title: "IPO", about: "You rang the bell. The agents are public now." },
];
export const ROUND_BONUS = 0.5;   // each round: +50% income, for good
export const multiplierFor = rounds => 1 + ROUND_BONUS * rounds;
export const stageName = rounds => rounds ? ROUNDS[rounds - 1] : "Bootstrapped";

export const goalDone = (goal, e) => { const [have, need] = goal.progress(e); return have >= need; };
