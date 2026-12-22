# Agent Office

An idle game inside Herdr. Your coding agents are the staff of a small company: each one has a desk with a laptop, sits down and types while it works, waves when it needs you, and wanders off to chat, grab coffee or play ping-pong when it's idle. Working agents earn cash. You spend the cash on desk upgrades and furniture, move from a garage to bigger offices, and raise funding rounds that start you over with a permanent income bonus.

![Agent Office](preview.png)

## What you see

**Sidebar entry** (props `{ "part": "entry" }`, 36px row above the spaces list): the office icon (`office.svg`), "Office", and your cash on the right with a dot while anyone works. Clicking it opens the office screen; clicking again goes back to work. A compact toolbar version is `{ "part": "button" }`.

**Office screen** (props `{ "part": "screen" }`, a child of a layout stack beside your work column; without the stack it opens as a tab):

- **Header:** "Agent Office", "N in the office · M working", then the buttons "← Back to work", "📈 {office} · {stage}" (a green dot and green border when you can move or raise), "🛒 Shop" and "🏆", and two stat cards. CASH shows cash and "+$x per second". ◆ CREDITS shows "API costs saved since {date}".
- **The room** is 980px wide. Its depth depends on the office: Garage 560, Loft 640, Office floor 720, Penthouse 800 (deeper still when more than twelve agents need another row of desks). A 96px back wall runs across the top.
  - The Garage has breeze blocks, a roll-up door, a hanging bulb, and a concrete floor with oil stains.
  - Every later office is a different building, with windows (one per 300px) whose sky follows the time of day, and a floor and wall it comes with (free there, and only there):
    - Loft: exposed brick `#8b4f3d` (painted, it stays brick), arched steel factory windows over low roofs, a duct along the ceiling, wooden floor.
    - Office floor: grey walls `#a9b0b8`, a tiled ceiling with strip lights, windows with half-lowered blinds and the towers next door, a lift on the left showing floor 12, carpet.
    - Penthouse: walnut panelling `#4d382b`, glass from floor to ceiling (240px wide) over the skyline, brass trim `#b8954a`, a dark marble floor with a brass inlay.
- **Desks:** two-desk tables (each desk 80 wide, the table 34 deep), three tables to a row starting at x 24, 180 apart, rows 185 apart, as many rows as the agents need (at least 2). Under each desk is the agent's name (tab name, or space name) and "{status} · ${earned}".
- **Open floor:** everything right of the tables (from about x 590). Idle agents stand there in four loose chat circles, and it's where bought furniture goes.
- **Side panels** (330px wide, one at a time, to the right of the room):
  - **Shop:** tabs for desk items, floor furniture and office pieces. Each card has a white description and an orange bonus line.
  - **Growth:** the current stage and the next office's goals with progress bars and a Move button. From the Penthouse it shows a funding-round card with a two-step Raise confirm instead.
  - **Achievements:** six cards, one per funding round. Locked cards show only 🔒 and "???". Unlocked ones show an icon, title, a line of text, and "+50% income for good · {date}" in orange.

## How it behaves

- **Agents are people.** Shirt colours by agent kind: claude `#d97757`, codex `#10a37f`, cursor `#4b7bec`, gemini `#8e75b2`, copilot `#6e40c9`, opencode `#e5a00d`. Skin and hair come from a hash of the agent.
  - **working:** seated at their own desk with their back to you, typing. The laptop screen (`#1c1f26`) shows grey code lines that scroll up and start at the left edge; the bottom line grows left to right as it's typed.
  - **blocked:** standing at the desk, waving under a "!".
  - **idle / done:** walk to the open floor, join a chat circle or use furniture, and talk in speech bubbles that take turns ("lgtm", "who broke main?", "all done ✓", "bored…").
  - **New agents** walk in from the left at the top. They take the free desk with the biggest bonus first.
- **Walking:** people never walk through furniture or tables. Routes go around them (A* on a 10px grid, then straightened), and movement is a native `left`/`top` transition, so nothing redraws per frame.
- **Furniture use:** animations only start when an agent is there.
  - The coffee machine brews only with someone at it.
  - Ping-pong is played only by two agents with paddles, one at each end, with the ball flying between them.
  - The arcade lights up when played.
- **Clicks:** a person or desk jumps to that agent's terminal; a vacant desk opens the new-agent popup. Picking any space, tab or agent leaves the office screen.
- **Cash:** every working agent earns $0.01/s, times (1 + desk bonus + floor bonus), times the funding multiplier. It accrues only while Herdr is open; agents still working at reopen are paid since they started. Saved every 10s.
- **Credits (◆):** what agents' usage would have cost at API list prices since the game first ran, worked out by `premium.py` from Claude Code logs (and Codex/Cursor via a nuncius log, if there is one). Refreshed every minute. Spending subtracts from it.
- **Shop:** buy a desk item, then click a desk (desks that can take it light up). Floor furniture follows the pointer as a ghost, outlined green where it fits. Arrange mode drags pieces or puts them in storage (✕); Place puts stored pieces back for free. The clock and wall art hang on the back wall.
  - Desk items: mug, plant, lamp (looks), ergonomic chair (+5%), extra monitor (up to 2, +10% each), gold laptop (◆25).
  - Floor items: plant, floor lamp, rug, bookshelf, water cooler, whiteboard, sofa, bean bag (4), coffee machine (2, +5% at every desk each), aquarium ◆30, ping-pong ◆40, arcade ◆60.
  - Wall items: a digital clock ($15, max 2; red LED digits `#ff4d3d` on `#120b0b`, colon blinking each second, Menlo) and wall art ($20, max 4, each print different).
  - Floor and wall styles ($25 each, not in the garage): bought once, switched freely, and left behind when you move.
- **Growth:** four offices per run. Moving needs the next office's goals:
  - Loft: earn $150 this run and own 3 floor pieces.
  - Office floor: $500 and 4 upgraded desks.
  - Penthouse: $1,500 and 4 agents working at once.
  - Desks, upgrades, furniture and wall pieces come along. A wall piece that no longer fits goes to storage.
- **Funding rounds:** from the Penthouse, earning $3,000 this run lets you raise Seed, then Series A, B, C, D and IPO.
  - **Lost:** cash, desk upgrades, furniture and the office (back to the Garage).
  - **Refunded:** spent credits.
  - **Kept:** each round adds +50% income for good and unlocks its achievement.
  - **Harder goals:** each round makes money goals ×1.8 (rounded to two significant digits). Count goals go up by 1 (desks up to 8), and agents working at once by 1 every two rounds (up to 6).
- **No spoilers:** the Growth panel shows only the next office, no list of offices and no multiplier until the first round. Future rounds stay hidden.
- **Palette:** Agent Office, Agent Office: Shop, Agent Office: Growth, Agent Office: Achievements.

## Built from

- **Files:**
  - `mod.json`: `place: none`, plus the four palette commands `office.open`, `office.shop`, `office.growth`, `office.achievements`.
  - `main.js`: the view and its parts, header, panels and commands.
  - `engine.js`: one shared economy, saving and loading.
  - `scene.js`: the room, people, furniture drawings and pathfinding.
  - `shop.js`: the catalogue.
  - `levels.js`: offices, goals, rounds and achievements.
  - `premium.py`: the credits counter.
  - `office.svg`: the icon.
- **herdr:** `agents`, `focused`, `layout`, `panes`, `spaces`, `props`, `theme`, `window`, `nextCommand`, `openOverlay` (the `new-menu` popup), `run` (`layout.select`, `tab.new`, `tab.select`, `space.select`, `pane.focus`), `exec`, `appHome`, `readTextFile`/`writeTextFile`, `checking`.
- **Drawing:** plain `div`s from gpui-kit, with `.transition()` for walking and `.loop()` for small animations. No images except the icon.
- **Programs:** `python3` runs `premium.py`.
- **Reads outside its folder:** `~/.claude/projects/**/*.jsonl` and `~/.nuncius/usage.jsonl`, for token counts only.
- **Saves:** to `~/.config/herdr-app/data/office/` (`state.json`, `premium*.json`).
- **Layout:**
  - Add `{ "id": "sidebar-office", "type": "block", "content": { "mod": "office", "props": { "part": "entry" } }, "size": { "px": 36 } }` above the spaces list.
  - Wrap the `work` column in `{ "id": "work-stack", "type": "stack", "active": "work", "children": [ <work column>, { "id": "office-screen", "type": "block", "content": { "mod": "office", "props": { "part": "screen" } } } ] }`.

## Watch out

- **The folder must be named `office`:** `engine.js` runs `mods/office/premium.py` and the layout refers to mod `office`.
- **Installing the folder alone shows nothing:** the layout needs the entry and the stack. Keep the entry in the layout, because it keeps cash ticking while the office is closed.
- **Keep draw work cheap:** the embedded JS engine silently cuts off long work inside a draw. Pathfinding uses a typed-array grid and a binary heap. If a person still ends up stuck, they re-route.
- **Commands can arrive in several copies of the mod:** act on each command once (a 500ms dedupe).
- **The room only redraws while visible,** on a 1s timer. Walking and animations are native transitions and loops.
- **The room is fixed at 980px wide** so it fits beside a 330px panel. Bigger offices grow a little deeper (80px each), not wider; what sets them apart is the building, not the size.
- **Prices in `premium.py` are a fixed table:** keep it in step with API list prices. Unknown models count as unpriced tokens.

## Done when

- `herdr-app check` passes for the mod.
- The sidebar shows "Office" with cash; clicking it shows the garage with one desk per agent, and "Back to work" returns.
- A working agent sits at its desk with code lines scrolling on its laptop. An idle one walks to the open floor around tables and furniture, and talks in bubbles.
- Cash in the header rises by $0.01 per second per working agent.
- Buying an ergonomic chair and clicking a desk shows a "+5%" badge above that desk.
- Buying a ping-pong table and placing it: two idle agents take the paddles and the ball flies; with one agent there is no ball.
- The Growth panel shows the Loft goals with progress, and no office list or multiplier.
- The 🏆 page shows six locked "???" cards.
