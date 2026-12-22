// What the shop sells. `about` describes an item, `effect` (shown highlighted) what its bonus does.
// Prices are in cash ($) unless `credits` is set; a `bonus` raises the income
// earned at that desk (0.05 = +5%), once per copy bought. `max` is how many one desk can hold.
// Desk upgrades stay with the desk, not the agent: whoever sits there gets the bonus.

export const DESK_ITEMS = [
  { id: "mug", name: "Mug", price: 3, about: "Coffee within reach." },
  { id: "plant", name: "Desk plant", price: 5, about: "A bit of green." },
  { id: "lamp", name: "Desk lamp", price: 8, about: "Lights up while they work." },
  { id: "chair", name: "Ergonomic chair", price: 25, bonus: 0.05, about: "Built for long sessions.", effect: "+5% income from this desk." },
  { id: "monitor", name: "Extra monitor", price: 50, bonus: 0.10, max: 2, about: "Up to 2 per desk.", effect: "+10% income from this desk, each." },
  { id: "gold", name: "Gold laptop", price: 25, credits: true, about: "Pure status." },
];

// Floor furniture: dragged onto the open floor. A `bonus` here raises the income of every desk.
// Items with places to stand or sit draw idle agents to them (see FURNITURE in scene.js).
export const FLOOR_ITEMS = [
  { id: "bigplant", name: "Plant", price: 5, max: 8, about: "A big potted plant." },
  { id: "floorlamp", name: "Floor lamp", price: 10, max: 4, about: "Warm light in a corner." },
  { id: "rug", name: "Rug", price: 20, max: 3, about: "Something soft underfoot." },
  { id: "bookshelf", name: "Bookshelf", price: 25, max: 3, about: "Docs nobody reads." },
  { id: "cooler", name: "Water cooler", price: 30, about: "Idle agents gather here to chat." },
  { id: "whiteboard", name: "Whiteboard", price: 40, about: "Idle agents gather to sketch ideas." },
  { id: "sofa", name: "Sofa", price: 60, about: "Idle agents sit down for a break." },
  { id: "beanbag", name: "Bean bag", price: 50, max: 4, about: "A comfy seat for one idle agent." },
  { id: "coffee", name: "Coffee machine", price: 80, bonus: 0.05, max: 2, about: "A big bean-to-cup machine. Idle agents gather here.", effect: "+5% income from every desk, each." },
  { id: "aquarium", name: "Aquarium", price: 30, credits: true, about: "Agents stop to watch the fish." },
  { id: "pingpong", name: "Ping-pong table", price: 40, credits: true, about: "Two idle agents play a match." },
  { id: "arcade", name: "Arcade machine", price: 60, credits: true, about: "An idle agent plays a round." },
];

// The office itself. `wall` items are dragged along the back wall, like floor furniture.
export const OFFICE_ITEMS = [
  { id: "clock", name: "Digital clock", price: 15, max: 2, wall: true, about: "Shows the real time in red LED digits." },
  { id: "art", name: "Wall art", price: 20, max: 4, wall: true, about: "A framed print. Each one is different." },
];

// Looks for the floor and the back wall: bought once, then switched between for free. They belong
// to the office: not in the garage, and left behind when you move. One with a `look` is only
// for sale in that office (levels.js), where it is what the place comes with.
export const STYLES = [
  { id: "floor-wood", kind: "floor", style: "wood", name: "Wooden floor", price: 0 },
  { id: "floor-carpet", kind: "floor", style: "carpet", name: "Carpet", price: 25 },
  { id: "floor-tiles", kind: "floor", style: "tiles", name: "Tiles", price: 25 },
  { id: "floor-concrete", kind: "floor", style: "concrete", name: "Polished concrete", price: 25 },
  { id: "floor-marble", kind: "floor", style: "marble", name: "Marble", price: 0, look: "penthouse" },
  { id: "wall-brick", kind: "wall", style: "brick", name: "Exposed brick", price: 0, look: "loft" },
  { id: "wall-plaster", kind: "wall", style: "plaster", name: "Office grey", price: 0, look: "office" },
  { id: "wall-walnut", kind: "wall", style: "walnut", name: "Walnut panelling", price: 0, look: "penthouse" },
  { id: "wall-navy", kind: "wall", style: "navy", name: "Navy", price: 0 },
  { id: "wall-sage", kind: "wall", style: "sage", name: "Sage", price: 25 },
  { id: "wall-terracotta", kind: "wall", style: "terracotta", name: "Terracotta", price: 25 },
  { id: "wall-cream", kind: "wall", style: "cream", name: "Cream", price: 25 },
  { id: "wall-charcoal", kind: "wall", style: "charcoal", name: "Charcoal", price: 25 },
];

const ALL = [...DESK_ITEMS, ...FLOOR_ITEMS, ...OFFICE_ITEMS, ...STYLES];
export const itemById = id => ALL.find(i => i.id === id);

export function priceText(item) {
  return item.credits ? `◆ ${item.price}` : `$${item.price}`;
}
