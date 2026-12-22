# Agent Office

An idle game inside Herdr: your coding agents are the staff of an office. Desks stand in
rows of two-desk tables and each agent has its own desk with just a laptop. Working agents sit
with their back to you, typing, their screen visible over their shoulder; agents that need you stand at their desk and wave under a "!"; idle and finished
agents stand around on the open floor and chat in small groups. Upgrades for the desks come
from the shop; the open floor waits for furniture. Click a person or a desk to jump to that agent; click a
vacant desk to start a new one.

- **Cash ($)**: every working agent earns $0.01 per second, more with desk upgrades.
- **◆ Credits** (premium), spent on special items: what your agents' usage would have cost at API list prices,
  counted from the first time the game runs (Claude Code logs; Codex/Cursor via nuncius
  if installed). Needs `python3`.

## Shop

The **🛒 Shop** button in the office header (or the palette: *Agent Office: Shop*) opens the
shop. Buy an item, then click a desk to put it there; desks that can take it light up. Keep
clicking to buy more, **Done** to stop. Upgrades stay with the desk, so whoever sits there gets
the bonus, shown as a green badge above the desk. New agents take the free desk with the biggest
bonus first, so upgrades don't sit unused.

| Desk item | Price | Effect |
|---|---|---|
| Mug, desk plant, desk lamp | $3, $5, $8 | looks |
| Ergonomic chair | $25 | +5% income from that desk |
| Extra monitor (up to 2) | $50 each | +10% income from that desk each |
| Gold laptop | ◆ 25 | looks |

**Floor** furniture goes on the open floor right of the desks. Buy a piece and a see-through
copy follows the pointer, outlined green where it fits; click to put it down (you pay then).
**Arrange** lets you drag pieces around, or ✕ them into storage, from where **Place** puts them
back for free. Idle agents go to furniture they can use: they get coffee and chat at the coffee
machine, cooler and whiteboard, sit on the sofa and bean bags, watch the aquarium, play ping-pong
and the arcade.

| Floor item | Price | Effect |
|---|---|---|
| Plant (8), floor lamp (4), rug (3), bookshelf (3) | $5, $10, $20, $25 | looks |
| Water cooler, whiteboard | $30, $40 | a place to gather |
| Sofa | $60 | three seats |
| Bean bag (4) | $50 | one seat each |
| Coffee machine (2) | $80 | a big bean-to-cup machine; a place to gather, +5% income from every desk each |
| Aquarium, ping-pong table, arcade machine | ◆ 30, ◆ 40, ◆ 60 | places to hang out |

### Office

| Item | Price | What it does |
|---|---|---|
| Digital clock (2) | $15 | shows the real time in red LED digits; dragged along the back wall |
| Wall art (4) | $20 | a framed print, each one different; dragged along the back wall |
| Floor styles (not in the garage) | $25 each | carpet, tiles or polished concrete (wood is free, and so is the floor the office comes with) |
| Wall colours (not in the garage) | $25 each | sage, terracotta, cream or charcoal (navy is free, and so is the wall the office comes with) |

A style is bought once and can then be switched back and forth for free. Styles belong to the office: they stay behind when you move.

The catalogue lives in `shop.js`, the drawings in `scene.js` (`FURNITURE`).

## Growth

The **📈** button in the header (or the palette: *Agent Office: Growth*) shows how far the company is.

A run moves through four offices. Each one is a little deeper (80 px) and adds some open floor; the width stays the same, so the room fits beside the shop. Moving needs that office's goals met. Desks with their upgrades, furniture and wall pieces come along; floor and wall styles stay behind. Every office is a different building: its own back wall, windows and view, and a floor and wall it comes with (free there, and only there). The sky outside follows the time of day.

| Office | Size | Goals to move in (before any round) |
|---|---|---|
| Garage | 980 × 560 | where you start: concrete, breeze blocks, a roll-up door |
| Loft | 980 × 640 | earn $150 this run, own 3 pieces of floor furniture |
| Office floor | 980 × 720 | earn $500 this run, give 4 desks a bonus upgrade |
| Penthouse | 980 × 800 | earn $1,500 this run, have 4 agents working at once |

| Office | What it looks like |
|---|---|
| Loft | exposed brick (paint it and it stays brick), arched factory windows over low roofs, a duct along the ceiling, wooden floor |
| Office floor | grey walls, a tiled ceiling with strip lights, windows with blinds and the towers next door, a lift, carpet |
| Penthouse | walnut panelling, glass from floor to ceiling over the skyline, brass trim, a marble floor with a brass inlay |

Wall pieces keep clear of the windows and the lift; ones that end up behind them go into storage.

From the Penthouse, once you've earned $3,000 this run, you can **raise a funding round**:

- **Lost:** cash, desk upgrades, furniture and wall pieces. The company starts over in the Garage.
- **Refunded:** credits you spent.
- **Kept:** each round raises all income by +50% for good.

The rounds are Seed, Series A, Series B, Series C, Series D and IPO. Each one unlocks an achievement on the **🏆** page (palette: *Agent Office: Achievements*); rounds not raised yet show as locked **???** cards with no text.

Every round makes the next run harder: money goals grow ×1.8 per round (rounded), furniture and desk goals go up by one (desks up to 8), and agents working at once by one every two rounds (up to 6).

The panels hide what's ahead: no list of offices, no income multiplier until the first round, no future round names or bonuses.

Goals and offices live in `levels.js` (`look`, `styles`); each look is drawn in `scene.js` (`windowPane`, `wallDetail`, `floorDetail`, `outside`).

## Install

1. Copy this folder to `~/.config/herdr-app/mods/office/`.
2. In your layout (clone `main` first: `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`):
   - Add the sidebar entry above the spaces list (it also keeps cash ticking while the office is closed):
     `{ "id": "sidebar-office", "type": "block", "content": { "mod": "office", "props": { "part": "entry" } }, "size": { "px": 36 } }`
   - Wrap the `work` column in a stack so the office gets a screen of its own:
     `{ "id": "work-stack", "type": "stack", "active": "work", "children": [ <the work column>, { "id": "office-screen", "type": "block", "content": { "mod": "office", "props": { "part": "screen" } } } ] }`
3. Click **Office** in the sidebar (or run **Agent Office** from the palette). Picking any space,
   tab or agent, or "Back to work", returns to your terminals.

Without the stack the office opens as a tab instead. There is also a compact toolbar
version of the entry: props `{ "part": "button" }`.

Progress is saved in `~/.config/herdr-app/data/office/` (`state.json`: cash; `premium*.json`: credits).
Cash only accrues while Herdr is open (agents still working when it reopens are paid since they started).
