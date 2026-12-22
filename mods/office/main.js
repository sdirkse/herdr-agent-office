// Agent Office: an idle game where your coding agents are the staff.
//
// Faces, one engine (engine.js):
//   props { part: "entry" }  → a sidebar row: the office icon, "Office" and your cash.
//   props { part: "button" } → the same as a small toolbar button.
//   props { part: "screen" } → the office itself, as a layout stack child (see README).
//   no props (a tab)         → the office itself, as a tab.
// Keep an entry or button in the layout: it also keeps the money ticking while the office is closed.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, focused, layout, nextCommand, openOverlay, panes, props, run, spaces, theme, window } from "herdr";
import { getEngine, money } from "./engine.js";
import { furniturePreview, isWallItem, itemPreview, moveIn, placeOk, rethink, room, setRoom, stylePreview, WALL_ITEM_Y } from "./scene.js";
import { ACHIEVEMENTS, ROUND_BONUS, stageName } from "./levels.js";
import { DESK_ITEMS, FLOOR_ITEMS, itemById, OFFICE_ITEMS, priceText, STYLES } from "./shop.js";

// Per-second amounts are small: show a tenth of a cent so desk bonuses are visible.
const rateText = n => n < 1 ? `$${n.toFixed(3)}` : money(n);

const STATUS = {
  working: ["Working", "working"],
  blocked: ["Needs you", "blocked"],
  done: ["Done", "done"],
  idle: ["Idle", "idle"],
};

// The office as a screen: a layout stack whose children are your work and the office.
const STACK = "work-stack", SCREEN = "office-screen";

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function stack() {
  const s = findNode(layout(), STACK);
  return s && findNode(s, SCREEN) ? s : null;
}

export function screenOpen() { return stack()?.active === SCREEN; }

function focusKey() {
  const f = focused();
  return f ? `${f.space}|${f.tab}|${f.pane ?? f.terminal}` : "";
}

// When each palette command was last acted on (see init).
const lastCommand = {};

// Set by the "shop" command; the office picks it up when it draws next.
let shopRequested = false, growthRequested = false, awardsRequested = false;

// What was focused when the office screen opened: picking anything else goes back to work.
let openedAt = null;

function showWork() {
  const s = stack();
  if (s && s.active === SCREEN) run("layout.select", { stack: STACK, child: s.children.find(c => c.id !== SCREEN)?.id });
  openedAt = null;
}

/** Shows the office: as a screen if the layout has one, else as a tab. Again: back to work. */
export function openOffice() {
  const s = stack();
  if (s) {
    if (s.active === SCREEN) { showWork(); return; }
    openedAt = focusKey();
    run("layout.select", { stack: STACK, child: SCREEN });
    return;
  }
  const pane = panes().find(p => p.mod === "office");
  if (!pane) { run("tab.new", { mod: "office", name: "Office" }); return; }
  const space = spaces().find(s => s.tabs.some(tab => tab.id === pane.tab));
  if (space && !space.active) run("space.select", { id: space.id });
  run("tab.select", { id: pane.tab });
}

function goToAgent(a) {
  showWork();
  if (!spaces().find(s => s.id === a.space)?.active) run("space.select", { id: a.space });
  run("tab.select", { id: a.tab });
  run("pane.focus", { terminal: a.address });
}

export default class Office extends View {
  init(_props, cx) {
    this.engine = getEngine();
    this.part = props()?.part ?? "game";
    this.shown = "";
    this.width = 999;
    if (!checking()) cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        // The same command can reach several copies of the mod: act on it once.
        if (Date.now() - (lastCommand[c] ?? 0) < 500) continue;
        lastCommand[c] = Date.now();
        // A command reaches one copy of the mod, whichever is listening: any of them can act on it.
        if (c === "open") openOffice();
        if (c === "growth") { growthRequested = true; if (!screenOpen()) openOffice(); }
        if (c === "achievements") { awardsRequested = true; if (!screenOpen()) openOffice(); }
        if (c === "shop") { shopRequested = true; if (!screenOpen()) openOffice(); }
        cx.notify();
      }
    });
    this.engine.load().then(() => {
      this.engine.tick();
      if (!this.engine.premium) this.engine.refreshPremium();
      cx.notify();
    });
    cx.timer.every(1000, (cx) => {
      this.engine.tick();
      if (window()?.visible === false) return;
      if (this.part === "button" || this.part === "entry") {
        // Redraw only when the amount on the button changes.
        const text = this.buttonText();
        if (text !== this.shown) { this.shown = text; cx.notify(); }
      } else if (this.isShown()) {
        cx.notify();
      }
    });
  }

  async close() { await this.engine.save(); }

  isShown() {
    if (this.part === "screen") return screenOpen();
    const pane = panes().find(p => p.mod === "office");
    return !pane || spaces().some(s => s.active && s.tabs.some(tab => tab.id === pane.tab && tab.active));
  }

  buttonText() { return this.engine.loaded ? money(this.engine.state.cash) : "…"; }

  render(cx) {
    const t = theme();
    // The sidebar entry watches focus: choosing a space, tab or agent leaves the office screen.
    if (this.part === "entry" || this.part === "button") {
      if (screenOpen()) {
        if (openedAt === null) openedAt = focusKey();
        else if (focusKey() !== openedAt) showWork();
      } else openedAt = null;
    }
    if (this.part === "button") return this.renderButton(t);
    if (this.part === "entry") return this.renderEntry(t);
    if (this.part === "screen") return h_flex().size_full().bg(t.chrome).pr(8).pb(8).pt(8)
      .child(div().size_full().rounded(11).overflow_hidden().child(this.renderGame(t)));
    return this.renderGame(t);
  }

  // ---------- the sidebar entry ----------

  renderEntry(t) {
    const e = this.engine, earning = e.perSecond(), on = screenOpen();
    const narrow = this.width < 160;
    const tip = earning > 0 ? `Agent Office · earning ${money(earning)}/s` : "Agent Office";
    const row = h_flex().id("office-entry").h(32).gap(9).items_center().rounded(7).cursor_pointer()
      .text_size(13).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)
      .hover(s => s.bg(on ? t.selected : t.hover).text_color(t.foreground))
      .tooltip(tip).accessibility_label(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openOffice());
    const dot = div().size(6).flex_none().rounded_full().bg(t.working).loop("opacity", { from: 0.3, to: 1, period: 1200 });
    return v_flex().id("office-entry-root").size_full().justify_center().px(narrow ? 0 : 8)
      .on_size_change((size, cx) => { this.width = size.width; cx.notify(); })
      .child(narrow
        ? row.w(32).mx_auto().justify_center().relative().child(svg("mods/office/office.svg").size(15))
            .when(earning > 0, el => el.child(dot.absolute().top(5).right(5)))
        : row.px(8).child(svg("mods/office/office.svg").size(15).flex_none())
            .child(div().flex_1().min_w(0).truncate().child("Office"))
            .when(earning > 0, el => el.child(dot))
            .child(div().flex_none().text_size(12).text_color(t.dim).child(this.buttonText())));
  }

  // ---------- the toolbar button ----------

  renderButton(t) {
    const e = this.engine, earning = e.perSecond();
    const tip = earning > 0 ? `Agent Office · earning ${money(earning)}/s` : "Agent Office";
    return h_flex().size_full().items_end().justify_end()
      .child(h_flex().h(35).flex_none().items_center()
        .child(h_flex().id("office-button").h(28).px(9).gap(6).flex_none().items_center().rounded(7)
          .text_size(12.5).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
          .cursor_pointer().tooltip(tip).accessibility_label(tip)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => openOffice())
          .child(svg("mods/office/office.svg").size(14))
          .child(this.buttonText())
          .when(earning > 0, el => el.child(div().size(6).rounded_full().bg(t.working)
            .loop("opacity", { from: 0.3, to: 1, period: 1200 })))));
  }

  // ---------- the office ----------

  stat(t, id, label, value, sub, color, tip) {
    return v_flex().id(id).min_w(170).px(14).py(10).gap(2).rounded(10).bg(t.surface).border(1).border_color(t.border)
      .when(Boolean(tip), el => el.tooltip(tip))
      .child(div().text_size(11).font_medium().text_color(t.dim).child(label))
      .child(div().text_size(24).font_semibold().text_color(color).child(value))
      .child(div().text_size(11.5).text_color(t.muted).child(sub));
  }

  header(t, list) {
    const e = this.engine, s = e.state, earning = e.perSecond();
    const working = list.filter(a => a.status === "working").length;
    const blocked = list.filter(a => a.status === "blocked").length;
    const p = e.premium;
    const since = new Date((p?.startedAt ?? s.startedAt / 1000) * 1000).toLocaleDateString();
    const creditTip = p ? [
      "API list-price cost of your agents' usage since the game started.",
      ...Object.entries(p.providers ?? {}).map(([k, v]) => `${k}: ${money(v)}`),
      p.unpricedTokens ? `${p.unpricedTokens.toLocaleString()} tokens from models without a known price` : null,
      s.creditsSpent ? `Spent in the shop: ◆ ${s.creditsSpent}` : null,
    ].filter(Boolean).join("\n") : "Counting starts now: usage from here on earns credits.";

    const staff = list.length === 0 ? "No agents at their desks yet"
      : `${list.length} in the office · ${working} working${blocked ? ` · ${blocked} need${blocked === 1 ? "s" : ""} you` : ""}`;

    return h_flex().flex_none().px(24).pt(20).pb(16).gap(16).items_end().justify_between().flex_wrap()
      .child(v_flex().gap(4)
        .child(h_flex().gap(10).items_center()
          .child(svg("mods/office/office.svg").size(22).text_color(t.accent))
          .child(div().text_size(22).font_semibold().text_color(t.foreground).child("Agent Office")))
        .child(div().text_size(13).text_color(blocked ? t.blocked : t.muted).child(staff)))
      .child(h_flex().gap(12).items_end()
        .when(this.part === "screen", el => el.child(h_flex().id("office-back").h(30).px(12).gap(6).items_center()
          .rounded(8).border(1).border_color(t.border).text_size(12.5).text_color(t.muted).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(() => showWork())
          .child("← Back to work")))
        .child(h_flex().id("office-growth").h(30).px(12).gap(6).items_center().rounded(8).cursor_pointer()
          .text_size(12.5).font_medium()
          .when(this.growthOpen, el => el.bg(t.accent).text_color(t.background))
          .when(!this.growthOpen, el => el.border(1).border_color(t.border).text_color(t.foreground).hover(s => s.bg(t.hover)))
          .when(e.canMove() || e.canRaise(), el => el.border_color(t.working))
          .on_click((_e, cx) => { this.openPanel(this.growthOpen ? null : "growth"); cx.notify(); })
          .child(`📈 ${e.level().name} · ${stageName(e.company().rounds)}`)
          .when(e.canMove() || e.canRaise(), el => el.child(div().size(7).rounded_full().bg(t.working))))
        .child(h_flex().id("office-shop").h(30).px(12).gap(6).items_center().rounded(8).cursor_pointer()
          .text_size(12.5).font_medium()
          .when(this.shopOpen, el => el.bg(t.accent).text_color(t.background))
          .when(!this.shopOpen, el => el.border(1).border_color(t.border).text_color(t.foreground).hover(s => s.bg(t.hover)))
          .on_click((_e, cx) => { this.openPanel(this.shopOpen ? null : "shop"); cx.notify(); })
          .child("🛒 Shop"))
        .child(h_flex().id("office-awards").h(30).px(10).items_center().rounded(8).cursor_pointer().text_size(12.5)
          .when(this.awardsOpen, el => el.bg(t.accent))
          .when(!this.awardsOpen, el => el.border(1).border_color(t.border).hover(s => s.bg(t.hover)))
          .tooltip("Achievements")
          .on_click((_e, cx) => { this.openPanel(this.awardsOpen ? null : "awards"); cx.notify(); })
          .child("🏆"))
        .child(this.stat(t, "stat-cash", "CASH", money(s.cash),
          earning > 0 ? `+${rateText(earning)} per second` : `${money(s.rate)} per working agent per second`,
          t.foreground, [`Earned in total: ${money(s.lifetime)}`, `This office run: ${money(e.company().run.earned)}`,
            e.multiplier() > 1 ? `Funding bonus: ×${e.multiplier()} income` : null].filter(Boolean).join("\n")))
        .child(this.stat(t, "stat-credits", "◆ CREDITS", p ? money(e.credits()) : "◆ 0",
          e.premiumError ? "Couldn't count usage (needs python3)" : `API costs saved since ${since}`,
          t.accent, e.premiumError ? e.premiumError : creditTip)));
  }

  // ---------- the shop ----------

  stopModes() { this.placing = null; this.floorPlace = null; this.ghostAt = null; this.arranging = false; this.drag = null; }

  renderShop(t) {
    const e = this.engine, tabNow = this.shopTab ?? "desks";
    const tab = (id, label, ready = true) => div().id(`shop-tab-${id}`).px(10).py(5).rounded(7).text_size(12.5)
      .when(id === tabNow, el => el.bg(t.selected).text_color(t.foreground).font_medium())
      .when(id !== tabNow && ready, el => el.text_color(t.muted).cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => { this.shopTab = id; this.stopModes(); cx.notify(); }))
      .when(!ready, el => el.text_color(t.dim).tooltip("Coming soon"))
      .child(label);
    const button = (id, label, kind, onClick) => h_flex().id(id).h(26).px(10).items_center().rounded(7).text_size(12)
      .when(kind === "primary", el => el.bg(t.accent).text_color(t.background).font_medium().cursor_pointer().hover(s => s.opacity(0.9)))
      .when(kind === "quiet", el => el.bg(t.hover).text_color(t.foreground).cursor_pointer())
      .when(kind === "off", el => el.border(1).border_color(t.border).text_color(t.dim))
      .when(Boolean(onClick), el => el.on_click((_e, cx) => { onClick(); cx.notify(); }))
      .child(label);
    const card = (item, floor) => {
      const owned = floor ? e.owned(item.id) : 0, full = floor && owned >= (item.max ?? 1);
      const active = floor ? this.floorPlace?.item === item.id && !this.floorPlace.uid : this.placing === item.id;
      const affordable = e.canAfford(item);
      const short = item.credits ? item.price - e.credits() : item.price - e.state.cash;
      const action = active ? button(`shop-buy-${item.id}`, "Cancel", "quiet", () => this.stopModes())
        : full ? button(`shop-buy-${item.id}`, "Owned", "off")
        : affordable ? button(`shop-buy-${item.id}`, "Buy", "primary", () => {
            this.stopModes();
            if (floor) this.floorPlace = { item: item.id }; else this.placing = item.id;
          })
        : button(`shop-buy-${item.id}`, item.credits ? `◆ ${short.toFixed(2)} short` : `${money(short)} short`, "off");
      return h_flex().id(`shop-item-${item.id}`).gap(12).p(10).items_center().rounded(10).bg(t.surface)
        .border(1).border_color(active ? t.accent : t.border)
        .child(div().p(4).rounded(8).bg(t.background).child(floor ? furniturePreview(item.id) : itemPreview(item.id)))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(13).font_medium().text_color(t.foreground).child(item.name))
          .child(div().text_size(11.5).text_color(t.foreground).child(item.about))
          .when(Boolean(item.effect), el => el.child(div().text_size(11.5).text_color(t.working).child(item.effect)))
          .child(h_flex().pt(4).gap(8).items_center()
            .child(div().text_size(12.5).font_semibold().text_color(item.credits ? t.accent : t.foreground).child(priceText(item)))
            .when(floor && (item.max ?? 1) > 1, el => el.child(div().text_size(11).text_color(t.dim).child(`${owned}/${item.max}`)))
            .child(div().flex_1())
            .child(action)));
    };

    const heading = text => div().pt(6).text_size(11).font_medium().text_color(t.dim).child(text);
    // Arrange, and what's in storage: the floor tab shows floor pieces, the office tab wall pieces.
    const arrangeAndStorage = wall => {
      const stored = e.stored().filter(f => isWallItem(f.item) === wall);
      return [
        h_flex().pb(2).gap(8).items_center()
          .child(div().flex_1().text_size(11.5).text_color(t.muted).child("Move or put away what you own:"))
          .child(button(`arrange-${wall ? "wall" : "floor"}`, this.arranging ? "Done" : "Arrange", this.arranging ? "primary" : "quiet",
            () => { const on = !this.arranging; this.stopModes(); this.arranging = on; })),
        ...(stored.length ? [
          heading("IN STORAGE"),
          ...stored.map(f => h_flex().id(`stored-${f.uid}`).gap(10).px(10).py(6).items_center().rounded(8).bg(t.surface)
            .child(div().flex_1().text_size(12.5).text_color(t.foreground).child(itemById(f.item)?.name ?? f.item))
            .child(this.floorPlace?.uid === f.uid
              ? button(`place-${f.uid}`, "Cancel", "quiet", () => this.stopModes())
              : button(`place-${f.uid}`, "Place", "primary", () => { this.stopModes(); this.floorPlace = { item: f.item, uid: f.uid }; }))),
        ] : []),
      ];
    };
    // A style: buy it once, then switch to it for free.
    const styleCard = item => {
      const o = e.office(), owned = e.owns(item.id), inUse = o[item.kind] === item.style;
      const affordable = e.canAfford(item);
      const action = inUse ? button(`style-${item.id}`, "In use", "off")
        : owned ? button(`style-${item.id}`, "Use", "quiet", () => e.useStyle(item.id))
        : affordable ? button(`style-${item.id}`, "Buy", "primary", () => e.buyUpgrade(item.id))
        : button(`style-${item.id}`, `${money(item.price - e.state.cash)} short`, "off");
      return h_flex().id(`shop-item-${item.id}`).gap(12).p(8).items_center().rounded(10).bg(t.surface)
        .border(1).border_color(inUse ? t.accent : t.border)
        .child(div().rounded(6).overflow_hidden().child(stylePreview(item)))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().text_size(13).font_medium().text_color(t.foreground).child(item.name))
          .child(h_flex().gap(8).items_center()
            .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(owned ? "Owned" : priceText(item)))
            .child(div().flex_1()).child(action)));
    };
    const body = tabNow === "floor" ? [
      div().text_size(11.5).text_color(t.dim)
        .child("Buy a piece, then click on the open floor to put it down. Idle agents use what they can."),
      ...arrangeAndStorage(false),
      heading("FOR SALE"),
      ...FLOOR_ITEMS.map(i => card(i, true)),
    ] : tabNow === "office" ? [
      div().text_size(11.5).text_color(t.dim).child(e.canStyle()
        ? "Things for the wall come along when you move. A floor or wall style belongs to this office and stays behind."
        : "Things for the wall come along when you move."),
      heading("ON THE WALL"),
      ...arrangeAndStorage(true),
      ...OFFICE_ITEMS.filter(i => i.wall).map(i => card(i, true)),
      ...(e.canStyle() ? [
        heading("FLOOR"),
        ...STYLES.filter(i => i.kind === "floor" && (!i.look || i.look === e.level().look)).map(styleCard),
        heading("WALL"),
        ...STYLES.filter(i => i.kind === "wall" && (!i.look || i.look === e.level().look)).map(styleCard),
      ] : [
        heading("FLOOR & WALL"),
        div().p(12).rounded(10).bg(t.surface).border(1).border_color(t.border).text_size(12).text_color(t.muted)
          .child("It's a garage: concrete and breeze blocks. New floors and wall colours come with the Loft."),
      ]),
    ] : [
      div().text_size(11.5).text_color(t.dim).pb(2)
        .child("Upgrades stay with the desk: whoever sits there gets the bonus. Buy one, then click a desk."),
      ...DESK_ITEMS.map(i => card(i, false)),
    ];
    return v_flex().id("office-shop-panel").w(330).flex_none().h_full().border_l(1).border_color(t.border).bg(t.background)
      .child(v_flex().px(16).pt(16).pb(10).gap(10)
        .child(h_flex().items_center()
          .child(div().flex_1().text_size(16).font_semibold().text_color(t.foreground).child("Shop"))
          .child(div().id("shop-close").px(6).text_size(14).text_color(t.dim).cursor_pointer().hover(s => s.text_color(t.foreground))
            .on_click((_e, cx) => { this.shopOpen = false; this.stopModes(); cx.notify(); }).child("✕")))
        .child(h_flex().gap(4).child(tab("desks", "Desks")).child(tab("floor", "Floor")).child(tab("office", "Office"))))
      .child(v_flex().id("shop-items").flex_1().min_h(0).overflow_y_scrollbar().px(16).pb(16).gap(8).children(body));
  }

  // ---------- growth: offices and funding rounds ----------

  /** Opens one side panel (shop, growth or awards) and closes the others; null closes them all. */
  openPanel(name) {
    this.shopOpen = name === "shop";
    this.growthOpen = name === "growth";
    this.awardsOpen = name === "awards";
    if (name !== "growth") this.confirmRaise = false;
    this.stopModes();
  }

  /** The achievements: one per funding round. Rounds not raised yet stay secret. */
  renderAchievements(t) {
    const e = this.engine, c = this.engine.company();
    const got = ACHIEVEMENTS.filter(a => a.round <= c.rounds).length;
    const card = a => {
      const open = a.round <= c.rounds, at = open ? e.raisedAt(a.round) : null;
      return h_flex().id(`award-${a.round}`).p(12).gap(12).when(open, el => el.items_start()).when(!open, el => el.items_center()).rounded(10).border(1)
        .border_color(open ? t.working : t.border).bg(open ? t.surface : t.background)
        .child(div().w(30).h(30).flex_none().rounded_full().bg(open ? t.hover : t.surface).flex().items_center().justify_center()
          .text_size(16).child(open ? a.icon : "🔒"))
        .child(v_flex().flex_1().gap(3)
          .child(div().text_size(13).font_semibold().text_color(open ? t.foreground : t.dim).child(open ? a.title : "???"))
          .when(open, el => el.child(div().text_size(11.5).text_color(t.foreground).child(a.about)))
          .when(open, el => el.child(div().text_size(11.5).text_color(t.working)
            .child(`+${ROUND_BONUS * 100}% income for good${at ? ` · ${new Date(at).toLocaleDateString()}` : ""}`))));
    };
    return v_flex().id("office-awards-panel").w(330).flex_none().h_full().border_l(1).border_color(t.border).bg(t.background)
      .child(h_flex().px(16).pt(16).pb(10).items_center()
        .child(div().flex_1().text_size(16).font_semibold().text_color(t.foreground).child("Achievements"))
        .child(div().id("awards-close").px(6).text_size(14).text_color(t.dim).cursor_pointer().hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.openPanel(null); cx.notify(); }).child("✕")))
      .child(v_flex().id("awards-body").flex_1().min_h(0).overflow_y_scrollbar().px(16).pb(16).gap(8)
        .child(div().text_size(11.5).text_color(t.muted).child(`${got} of ${ACHIEVEMENTS.length} unlocked`))
        .children(ACHIEVEMENTS.map(card)));
  }

  renderGrowth(t) {
    const e = this.engine, c = e.company(), next = e.nextLevel(), round = e.nextRound();
    const heading = text => div().pt(8).text_size(11).font_medium().text_color(t.dim).child(text);
    const button = (id, label, kind, onClick) => h_flex().id(id).h(30).px(12).justify_center().items_center().rounded(8).text_size(12.5)
      .when(kind === "primary", el => el.bg(t.accent).text_color(t.background).font_medium().cursor_pointer().hover(s => s.opacity(0.9)))
      .when(kind === "danger", el => el.bg(t.blocked).text_color(t.background).font_medium().cursor_pointer().hover(s => s.opacity(0.9)))
      .when(kind === "quiet", el => el.bg(t.hover).text_color(t.foreground).cursor_pointer())
      .when(kind === "off", el => el.border(1).border_color(t.border).text_color(t.dim))
      .when(Boolean(onClick), el => el.on_click((_e, cx) => { onClick(); cx.notify(); }))
      .child(label);
    const goal = g => {
      const [have, need] = g.progress(e), done = have >= need, part = Math.min(1, have / need);
      return v_flex().gap(4)
        .child(h_flex().gap(6).items_center()
          .child(div().text_size(12).text_color(done ? t.working : t.dim).child(done ? "✓" : "○"))
          .child(div().flex_1().text_size(12).text_color(t.foreground).child(g.label))
          .child(div().text_size(11.5).text_color(t.muted)
            .child(g.money ? `${money(Math.min(have, need))} / ${money(need)}` : `${Math.min(have, need)} / ${need}`)))
        .child(div().h(4).rounded_full().bg(t.hover).relative()
          .child(div().absolute().left(0).top(0).h(4).rounded_full().bg(done ? t.working : t.accent).w(Math.max(4, 266 * part))));
    };
    const card = (...children) => v_flex().p(12).gap(10).rounded(10).bg(t.surface).border(1).border_color(t.border).children(children);

    let step;
    if (next) {
      step = card(
        v_flex().gap(2)
          .child(div().text_size(11).text_color(t.dim).child("NEXT OFFICE"))
          .child(div().text_size(15).font_semibold().text_color(t.foreground).child(next.name))
          .child(div().text_size(11.5).text_color(t.muted).child(next.about)),
        ...e.nextGoals().map(goal),
        e.canMove() ? button("move", `Move to the ${next.name}`, "primary", () => {
          if (!e.move()) return;
          // Wall pieces where the new office's windows are go into storage.
          const lv = e.level();
          setRoom(lv.w, lv.h, lv.look);
          for (const f of e.placed()) if (isWallItem(f.item) && !placeOk(f.item, f.x, f.y, e.placed(), f.uid)) e.storeFloor(f.uid);
          moveIn(); this.movedAt = Date.now();
        }) : button("move", "Meet the goals to move", "off"),
        div().text_size(11).text_color(t.dim)
          .child(e.canStyle() ? "Desks with their upgrades, furniture and wall pieces come along. Floor and wall styles stay behind."
            : "Desks with their upgrades, furniture and wall pieces come along."));
    } else if (round) {
      step = card(
        v_flex().gap(2)
          .child(div().text_size(11).text_color(t.dim).child("FUNDING ROUND"))
          .child(div().text_size(15).font_semibold().text_color(t.foreground).child(`Raise your ${round}`))
          .child(div().text_size(11.5).text_color(t.muted)
            .child("Investors boost your income for good, and you unlock an achievement. Your company starts over in a garage, and the goals get harder.")),
        ...e.nextGoals().map(goal),
        ...(this.confirmRaise ? [
          v_flex().p(10).gap(6).rounded(8).border(1).border_color(t.blocked)
            .child(div().text_size(12).font_medium().text_color(t.foreground).child("Starting over means losing:"))
            .child(div().text_size(11.5).text_color(t.muted)
              .child(`your cash (${money(e.state.cash)}), every desk upgrade, all furniture and wall pieces, and this office.`))
            .child(div().text_size(11.5).text_color(t.muted).child("Credits you spent come back. Your rounds and their bonus stay."))
            .child(h_flex().pt(4).gap(8)
              .child(div().flex_1().child(button("raise-cancel", "Keep going", "quiet", () => { this.confirmRaise = false; })))
              .child(div().flex_1().child(button("raise-confirm", `Raise ${round}`, "danger", () => {
                this.confirmRaise = false;
                if (e.raise()) { moveIn(); this.movedAt = Date.now(); }
              })))),
        ] : [e.canRaise() ? button("raise", `Raise ${round}…`, "primary", () => { this.confirmRaise = true; })
          : button("raise", "Meet the goal to raise", "off")]));
    } else {
      step = card(div().text_size(13).font_semibold().text_color(t.foreground).child("You went public 🎉"),
        div().text_size(11.5).text_color(t.muted).child("Every round is raised. Enjoy the penthouse."));
    }

    return v_flex().id("office-growth-panel").w(330).flex_none().h_full().border_l(1).border_color(t.border).bg(t.background)
      .child(h_flex().px(16).pt(16).pb(10).items_center()
        .child(div().flex_1().text_size(16).font_semibold().text_color(t.foreground).child("Growth"))
        .child(div().id("growth-close").px(6).text_size(14).text_color(t.dim).cursor_pointer().hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.growthOpen = false; this.confirmRaise = false; cx.notify(); }).child("✕")))
      .child(v_flex().id("growth-body").flex_1().min_h(0).overflow_y_scrollbar().px(16).pb(16).gap(8)
        .child(h_flex().gap(10).items_end()
          .child(v_flex().flex_1().gap(2)
            .child(div().text_size(11).text_color(t.dim).child("STAGE"))
            .child(div().text_size(18).font_semibold().text_color(t.foreground).child(stageName(c.rounds))))
          .when(c.rounds > 0, el => el.child(v_flex().gap(2).items_end()
            .child(div().text_size(11).text_color(t.dim).child("INCOME"))
            .child(div().text_size(18).font_semibold().text_color(t.working).child(`×${e.multiplier()}`)))))
        .child(heading(next ? "MOVING UP" : "NEXT"))
        .child(step));
  }

  /** The furniture on the floor, and what placing or dragging a piece is doing. */
  floorOpts() {
    const e = this.engine, placed = e.placed();
    const fp = this.floorPlace, d = this.drag;
    let ghost = null;
    if (d) ghost = { item: d.item, x: d.x, y: d.y, ok: placeOk(d.item, d.x, d.y, placed, d.uid) };
    else if (fp && this.ghostAt) ghost = { item: fp.item, ...this.ghostAt, ok: placeOk(fp.item, this.ghostAt.x, this.ghostAt.y, placed, fp.uid) };
    const near = (a, x, y) => a && Math.abs(a.x - x) < 2 && Math.abs(a.y - y) < 2;
    return {
      placed, ghost, active: Boolean(fp || d), arranging: Boolean(this.arranging) && Boolean(this.shopOpen), drag: d ? { uid: d.uid } : null,
      onMove: (x, y, cx) => {
        if (d) {
          const nx = Math.round(x - d.ox), ny = isWallItem(d.item) ? WALL_ITEM_Y : Math.round(y - d.oy);
          if (near(d, nx, ny)) return;
          d.x = nx; d.y = ny; cx.notify();
        } else if (fp) {
          // The pointer holds a floor piece near its base; wall pieces slide along the wall.
          const nx = Math.round(x), ny = isWallItem(fp.item) ? WALL_ITEM_Y : Math.round(y + 10);
          if (near(this.ghostAt, nx, ny)) return;
          this.ghostAt = { x: nx, y: ny }; cx.notify();
        }
      },
      onDrop: (_x, _y, cx) => {
        if (d) {
          if (ghost?.ok) { e.moveFloor(d.uid, d.x, d.y); rethink(); }
          this.drag = null;
        } else if (fp && ghost?.ok) {
          if (fp.uid) e.moveFloor(fp.uid, ghost.x, ghost.y); else e.buyFloor(fp.item, ghost.x, ghost.y);
          rethink();
          this.floorPlace = null; this.ghostAt = null;
        }
        cx.notify();
      },
      onGrab: (o, x, y, cx) => { this.drag = { uid: o.uid, item: o.item, ox: x - o.x, oy: y - o.y, x: o.x, y: o.y }; cx.notify(); },
      onStore: (o, cx) => { e.storeFloor(o.uid); cx.notify(); },
    };
  }

  placingOpts() {
    const item = this.placing && itemById(this.placing);
    if (!item) return null;
    return {
      name: item.name.toLowerCase(),
      fits: i => this.engine.fits(item, i),
      place: (i, cx) => {
        if (this.engine.buy(item.id, i) && !this.engine.canAfford(item)) this.placing = null;
        cx.notify();
      },
    };
  }

  renderGame(t) {
    if (shopRequested) { shopRequested = false; this.openPanel("shop"); }
    if (growthRequested) { growthRequested = false; this.openPanel("growth"); }
    if (awardsRequested) { awardsRequested = false; this.openPanel("awards"); }
    const list = agents();
    const e = this.engine;
    const level = e.level();
    // When the room changes size (a narrower layout), pieces that no longer fit go into storage.
    if (setRoom(level.w, level.h, level.look) && e.loaded)
      for (const f of e.placed()) if (!placeOk(f.item, f.x, f.y, e.placed(), f.uid)) e.storeFloor(f.uid);
    // Once per office: wall pieces hanging where this office has a window or its lift go into storage.
    if (e.loaded && this.wallsChecked !== level.look) {
      this.wallsChecked = level.look;
      for (const f of e.placed()) if (isWallItem(f.item) && !placeOk(f.item, f.x, f.y, e.placed(), f.uid)) e.storeFloor(f.uid);
    }
    const desks = e.desks(list);
    const nameOf = a => a.tab_name && !/^\d+$/.test(a.tab_name) ? a.tab_name : a.space_name;
    const placing = this.shopOpen ? this.placingOpts() : null;
    const item = placing && itemById(this.placing);
    const floorItem = this.shopOpen && this.floorPlace && itemById(this.floorPlace.item);
    const note = (id, text, done) => h_flex().flex_none().mx(24).mt(12).px(14).py(8).gap(10).items_center().rounded(9)
      .bg(t.surface).border(1).border_color(t.accent)
      .child(div().flex_1().text_size(12.5).text_color(t.foreground).child(text))
      .child(div().id(id).px(10).py(4).rounded(7).text_size(12).text_color(t.muted).cursor_pointer()
        .hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.stopModes(); this.movedAt = null; cx.notify(); }).child(done));
    const banner = floorItem ? note("floor-cancel",
        `${isWallItem(floorItem.id) ? "Move along the back wall" : "Move over the open floor"} and click to put the ${floorItem.name.toLowerCase()} ${isWallItem(floorItem.id) ? "up" : "down"}: it fits where the outline is green.${this.floorPlace.uid ? "" : ` You pay ${priceText(floorItem)} when it's down.`}`, "Cancel")
      : this.movedAt && Date.now() - this.movedAt < 12_000
        ? note("moved-ok", e.company().level === 0 && e.company().rounds
            ? `${stageName(e.company().rounds)} raised! Income is now ×${e.multiplier()}. Your team starts over in a garage.`
            : `Welcome to the ${level.name}! ${level.welcome ?? ""}`, "Nice")
      : this.shopOpen && this.arranging ? note("arrange-done", "Arranging: drag furniture to move it; ✕ puts a piece in storage.", "Done")
      : placing && h_flex().flex_none().mx(24).mt(12).px(14).py(8).gap(10).items_center().rounded(9)
      .bg(t.surface).border(1).border_color(t.accent)
      .child(div().flex_1().text_size(12.5).text_color(t.foreground)
        .child(`Click a desk to put the ${placing.name} on it (${priceText(item)} each). Keep clicking to buy more.`))
      .child(div().id("placing-done").px(10).py(4).rounded(7).text_size(12).text_color(t.muted).cursor_pointer()
        .hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.placing = null; cx.notify(); }).child("Done"));
    const floor = v_flex().flex_1().min_w(0).h_full()
      .when(Boolean(banner), el => el.child(banner))
      .child(div().id("office-floor").flex_1().min_h(0).overflow_scrollbar()
        .child(h_flex().p(24).justify_center()
          .child(room(list, t, {
            deskOf: address => desks[address] ?? 0,
            nameOf,
            statusOf: a => STATUS[a.status]?.[0] ?? a.status,
            earnedOf: a => `${STATUS[a.status]?.[0] ?? ""} · ${money(e.earnedBy(a.address))}`,
            onAgent: a => goToAgent(a),
            onEmpty: () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
            itemsOf: i => e.itemsAt(i),
            bonusOf: i => e.bonusAt(i),
            placing,
            inert: Boolean(this.shopOpen && (this.floorPlace || this.arranging)),
            floor: this.shopOpen ? this.floorOpts() : { placed: e.placed() },
            office: e.office(),
          }))));
    return v_flex().id("office-root").size_full().bg(t.background)
      .child(this.header(t, list))
      .child(div().flex_none().h(1).mx(24).bg(t.border))
      .child(h_flex().flex_1().min_h(0)
        .child(floor)
        .when(Boolean(this.shopOpen), el => el.child(this.renderShop(t)))
        .when(Boolean(this.growthOpen), el => el.child(this.renderGrowth(t)))
        .when(Boolean(this.awardsOpen), el => el.child(this.renderAchievements(t))));
  }
}
