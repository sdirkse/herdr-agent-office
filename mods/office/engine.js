// The office's economy, shared by every copy of this mod (the tab-bar button and the game tab).
// Module code runs once per source version and is shared by copies, so there is one engine.
//
// Cash ($): every working agent earns `rate` dollars per second (starts at $0.01).
//   Upgrades on an agent's desk raise that (see shop.js).
// Credits (premium): the API list-price cost of agent usage since the game first ran,
//   worked out by premium.py from the agents' own logs. It never ticks by itself; what you
//   spend in the shop is subtracted (state.creditsSpent).

import { agents, appHome, checking, exec, readTextFile, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { DESK_ITEMS, itemById } from "./shop.js";
import { goalDone, LEVELS, multiplierFor, roundGoals, ROUNDS } from "./levels.js";

export const BASE_RATE = 0.01;
const SAVE_MS = 10_000;
const PREMIUM_MS = 60_000;

const dir = () => `${appHome()}/data/office`;

class Engine {
  constructor() {
    const now = Date.now();
    this.state = { version: 1, cash: 0, lifetime: 0, rate: BASE_RATE, startedAt: now, lastTick: now, byAgent: {} };
    this.premium = null;          // { startedAt, total, providers, unpricedTokens, updatedAt }
    this.premiumError = null;
    this.loaded = false;
    this.loading = null;
    this.savedText = null;        // what state.json held when we last read or wrote it
    this.lastSave = 0;
    this.lastPremium = 0;
    this.premiumBusy = false;
  }

  load() {
    if (this.loaded) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const text = await readTextFile(`${dir()}/state.json`);
        this.savedText = text;
        if (text) Object.assign(this.state, JSON.parse(text));
      } catch (e) { console.log(`office: state.json unreadable, starting fresh: ${e}`); }
      try {
        const text = await readTextFile(`${dir()}/premium.json`);
        if (text) this.premium = JSON.parse(text);
      } catch {}
      this.loaded = true;
    })();
    return this.loading;
  }

  working() { return agents().filter(a => a.status === "working"); }
  perSecond() {
    const desks = this.desks(agents());
    return this.working().reduce((sum, a) => sum + this.rateAt(desks[a.address]), 0);
  }

  // ---------- desks and the shop ----------

  /** What desk `i` holds: { itemId: count }. */
  itemsAt(i) { return this.state.deskItems?.[i] ?? {}; }
  /** Extra income at desk `i`, from its upgrades: 0.15 = +15%. */
  bonusAt(i) {
    const items = this.itemsAt(i);
    return DESK_ITEMS.reduce((sum, it) => sum + (it.bonus ?? 0) * (items[it.id] ?? 0), 0);
  }
  rateAt(i) {
    return this.state.rate * (1 + (i == null ? 0 : this.bonusAt(i)) + this.floorBonus()) * this.multiplier();
  }

  // ---------- growing: offices and funding rounds (state.company, see levels.js) ----------

  company() {
    // A save from before levels starts its first run with what it has earned so far. Until the
    // save is read, a stand-in that isn't kept.
    if (!this.loaded && !this.state.company) return { level: 0, rounds: 0, run: { earned: 0, peakWorking: 0, startedAt: Date.now() }, history: [] };
    return this.state.company ??= { level: 0, rounds: 0, run: { earned: this.state.lifetime ?? 0, peakWorking: 0, startedAt: Date.now() }, history: [] };
  }
  level() { return LEVELS[Math.min(this.company().level, LEVELS.length - 1)]; }
  nextLevel() { return LEVELS[this.company().level + 1] ?? null; }
  multiplier() { return multiplierFor(this.company().rounds); }
  isWall(itemId) { return Boolean(itemById(itemId)?.wall); }
  /** The goals for moving to the next office, or raising the next round, at this round. */
  nextGoals() { const c = this.company(), next = this.nextLevel(); return next ? next.goals(c.rounds) : roundGoals(c.rounds); }
  canMove() { const next = this.nextLevel(); return Boolean(next) && this.nextGoals().every(g => goalDone(g, this)); }
  /**
   * Moves to the next office. The desks with their upgrades, the furniture and the wall pieces
   * come along; the floor and wall styles belong to the old office and stay behind.
   */
  move() {
    if (!this.loaded || !this.canMove()) return false;
    const c = this.company();
    c.level++;
    delete this.state.office;
    c.history.push({ at: Date.now(), moved: c.level });
    this.save();
    return true;
  }
  /** The round that can be raised next, or null (not in the last office yet, or past the IPO). */
  nextRound() { const c = this.company(); return !this.nextLevel() && c.rounds < ROUNDS.length ? ROUNDS[c.rounds] : null; }
  canRaise() { return Boolean(this.nextRound()) && this.nextGoals().every(g => goalDone(g, this)); }
  /**
   * Raises the next round: cash, desk upgrades, furniture and wall pieces are gone and the run
   * starts over in the garage; credits spent come back. What stays: the rounds, and
   * with them a higher income for good.
   */
  /** When each round was raised (its achievement unlocked), by round number. */
  raisedAt(round) { return this.company().history.find(h => h.round === round)?.at ?? null; }
  raise() {
    if (!this.loaded || !this.canRaise()) return false;
    const s = this.state, c = this.company();
    c.rounds++;
    c.level = 0;
    c.history.push({ at: Date.now(), round: c.rounds, earned: c.run.earned });
    c.run = { earned: 0, peakWorking: 0, startedAt: Date.now() };
    s.cash = 0;
    s.deskItems = {};
    s.floor = [];
    delete s.office;
    s.creditsSpent = 0;
    this.save();
    return true;
  }

  // ---------- floor furniture: state.floor = [{ uid, item, x, y, placed }] in room coordinates ----------

  floor() { return this.state.floor ?? []; }
  placed() { return this.floor().filter(f => f.placed); }
  stored() { return this.floor().filter(f => !f.placed); }
  owned(itemId) { return this.floor().filter(f => f.item === itemId).length; }
  /** Extra income at every desk, from furniture on the floor (the coffee machine). */
  floorBonus() { return this.placed().reduce((sum, f) => sum + (itemById(f.item)?.bonus ?? 0), 0); }
  canBuyFloor(item) { return this.canAfford(item) && this.owned(item.id) < (item.max ?? 1); }

  buyFloor(itemId, x, y) {
    const item = itemById(itemId);
    if (!item || !this.loaded || !this.canBuyFloor(item)) return false;
    const s = this.state;
    if (item.credits) s.creditsSpent = (s.creditsSpent ?? 0) + item.price;
    else s.cash -= item.price;
    const uid = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
    (s.floor ??= []).push({ uid, item: itemId, x: Math.round(x), y: Math.round(y), placed: true });
    this.save();
    return true;
  }
  /** Moves a placed item, or puts a stored one back on the floor. */
  moveFloor(uid, x, y) {
    const f = this.floor().find(f => f.uid === uid);
    if (!f) return false;
    Object.assign(f, { x: Math.round(x), y: Math.round(y), placed: true });
    this.save();
    return true;
  }
  // ---------- the office's styles (state.office): they stay behind when you move ----------

  office() {
    const o = this.state.office ??= { floor: "wood", wall: "navy", owned: ["floor-wood", "wall-navy"] };
    // Each office comes with a floor and wall of its own (levels.js), free there. A new office
    // starts with them; so does a save from before offices had a look, unless it was restyled.
    const lv = this.level();
    if (lv.styles && o.look !== lv.look) {
      if (o.floor === "wood") o.floor = lv.styles.floor;
      if (o.wall === "navy") o.wall = lv.styles.wall;
      for (const id of [`floor-${lv.styles.floor}`, `wall-${lv.styles.wall}`]) if (!o.owned.includes(id)) o.owned.push(id);
      o.look = lv.look;
    }
    return o;
  }
  owns(itemId) { return this.office().owned.includes(itemId); }
  canStyle() { return !this.level().garage; }

  /** Buys a style, and puts it to use at once. */
  buyUpgrade(itemId) {
    const item = itemById(itemId);
    if (!item?.kind || !this.loaded || !this.canStyle() || this.owns(itemId) || !this.canAfford(item)) return false;
    const s = this.state, o = this.office();
    if (item.credits) s.creditsSpent = (s.creditsSpent ?? 0) + item.price;
    else s.cash -= item.price;
    o.owned.push(itemId);
    o[item.kind] = item.style;
    this.save();
    return true;
  }
  useStyle(itemId) {
    const item = itemById(itemId);
    if (!item?.kind || !this.owns(itemId)) return;
    this.office()[item.kind] = item.style;
    this.save();
  }

  storeFloor(uid) {
    const f = this.floor().find(f => f.uid === uid);
    if (f) { f.placed = false; this.save(); }
  }

  credits() { return Math.max(0, (this.premium?.total ?? 0) - (this.state.creditsSpent ?? 0)); }
  canAfford(item) { return item.credits ? this.credits() >= item.price : this.state.cash >= item.price; }
  /** Room for one more of `item` on desk `i`? */
  fits(item, i) { return (this.itemsAt(i)[item.id] ?? 0) < (item.max ?? 1); }

  /** Buys `itemId` for desk `i`. Returns false (and changes nothing) if it can't. */
  buy(itemId, i) {
    const item = itemById(itemId);
    if (!item || !this.loaded || !this.canAfford(item) || !this.fits(item, i)) return false;
    const s = this.state;
    if (item.credits) s.creditsSpent = (s.creditsSpent ?? 0) + item.price;
    else s.cash -= item.price;
    const items = ((s.deskItems ??= {})[i] ??= {});
    items[item.id] = (items[item.id] ?? 0) + 1;
    this.save();
    return true;
  }
  earnedBy(address) { return this.state.byAgent[address] ?? 0; }

  /**
   * Each agent keeps its own desk: gone agents free theirs. Newcomers take the free desk with the
   * biggest upgrade bonus, so bought upgrades get used; among equals (or with no upgraded desk
   * free), the lowest-numbered one.
   */
  desks(list) {
    const desks = this.state.desks ??= {};
    const live = new Set(list.map(a => a.address));
    for (const address of Object.keys(desks)) if (!live.has(address)) delete desks[address];
    const used = new Set(Object.values(desks));
    const upgraded = Object.keys(this.state.deskItems ?? {}).map(Number).filter(i => this.bonusAt(i) > 0);
    let next = 0;
    for (const a of list) {
      if (a.address in desks) continue;
      const best = upgraded.filter(i => !used.has(i))
        .sort((x, y) => this.bonusAt(y) - this.bonusAt(x) || x - y)[0];
      let desk = best;
      if (desk == null) { while (used.has(next)) next++; desk = next; }
      desks[a.address] = desk;
      used.add(desk);
    }
    return desks;
  }

  /** Pays every working agent for the time since the last tick. Safe to call from any copy, often. */
  tick() {
    if (!this.loaded) return false;
    const s = this.state, now = Date.now();
    if (now - s.lastTick < 900) return false;
    const live = new Set();
    const desks = this.desks(agents());
    for (const a of agents()) {
      live.add(a.address);
      if (a.status !== "working") continue;
      // After a restart, an agent that kept working while Herdr was closed is paid since it started.
      const from = Math.max(s.lastTick, a.since ?? s.lastTick);
      const earned = Math.max(0, now - from) / 1000 * this.rateAt(desks[a.address]);
      s.cash += earned;
      s.lifetime += earned;
      this.company().run.earned += earned;
      s.byAgent[a.address] = (s.byAgent[a.address] ?? 0) + earned;
    }
    for (const address of Object.keys(s.byAgent)) if (!live.has(address)) delete s.byAgent[address];
    const run = this.company().run;
    run.peakWorking = Math.max(run.peakWorking, this.working().length);
    s.lastTick = now;
    if (now - this.lastSave >= SAVE_MS) this.save();
    if (now - this.lastPremium >= PREMIUM_MS) this.refreshPremium();
    return true;
  }

  async save() {
    this.lastSave = Date.now();
    if (checking() || !this.loaded) return;
    const text = JSON.stringify(this.state);
    const path = `${dir()}/state.json`;
    try {
      await fs.mkdir(dir(), { recursive: true });
      await writeTextFile(path, text, this.savedText);
    } catch {
      // Changed behind our back (or first write raced): take the file as it is now and overwrite it.
      try { await writeTextFile(path, text, await readTextFile(path)); } catch (e) { console.log(`office: save failed: ${e}`); return; }
    }
    this.savedText = text;
  }

  async refreshPremium() {
    if (checking() || this.premiumBusy) return;
    this.premiumBusy = true;
    this.lastPremium = Date.now();
    try {
      await fs.mkdir(dir(), { recursive: true });
      const r = await exec("python3", [`${appHome()}/mods/office/premium.py`, `${dir()}/premium-state.json`], { timeout: 120_000 });
      if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `exit ${r.code}`);
      this.premium = JSON.parse(r.stdout);
      this.premiumError = null;
      await fs.writeFile(`${dir()}/premium.json`, r.stdout);
    } catch (e) {
      this.premiumError = String(e?.message ?? e);
    } finally {
      this.premiumBusy = false;
    }
  }
}

let engine = null;
export function getEngine() {
  if (!engine) engine = new Engine();
  return engine;
}

export function money(n) {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  const [whole, cents] = n.toFixed(2).split(".");
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}
