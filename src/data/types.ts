// avoid-ai-design-ignore-file: I2 -- emoji here are keys for the bundled Fluent product pictures, not UI icons
import { EMOJI } from "../icons/data.ts";

export const CATS = ["Food & drinks", "Laundry", "Bathroom", "Cleaning", "Baby", "Other"] as const;
export type Cat = (typeof CATS)[number];

export const CAT_ICON: Record<Cat, string> = {
  "Food & drinks": "🍽️", Laundry: "🧺", Bathroom: "🧴", Cleaning: "🧽", Baby: "🍼", Other: "📦",
};

/** One thing the household buys. qty = how many are at home; onList = needs buying. */
export interface Item {
  id: string;
  name: string;
  icon: string;
  cat: Cat;
  qty: number;
  unit: string;
  onList: boolean;
  inBasket: boolean;
  barcode?: string;
  /** How many the household usually keeps; the list then says how many to buy. */
  want?: number;
  /** How many to buy this trip, set from the list; wins over the usual amount until put away. */
  buy?: number;
  /** Last price paid, in centavos (whole numbers avoid rounding errors), and when it was entered (ms). */
  price?: number;
  priceAt?: number;
}

/** A barcode the household (or a public database) has named. */
export interface Product {
  name: string;
  icon: string;
  cat: Cat;
  size: string;
}

export const LIMITS = { name: 40, unit: 12, icon: 8, size: 30, qty: 999, price: 9_999_999 } as const;

/** How many to buy: up to the usual amount, at least 1. 0 = no usual amount set. */
export const toBuy = (it: Pick<Item, "qty" | "want" | "buy">) => it.buy ?? (it.want ? Math.max(it.want - it.qty, 1) : 0);

export function cleanName(s: string): string {
  return s.replace(/\s+/g, " ").trim().slice(0, LIMITS.name);
}

// Whole words -> emoji so each product gets its own icon; otherwise the category icon.
// Only the earliest keyword in the name counts ("Coffee with sugar" is coffee), and a keyword next to a
// negator ("no sugar", "sugar-free", "zero salt") is ignored.
const ICONS: [string[], string][] = [
  // Listed first so they win a tie at the same position ("potato chips" is chips, not a vegetable).
  [["potato chips", "chips", "crisps", "fries", "chippy", "piattos", "nova", "pringles", "doritos", "cheetos", "lays", "v-cut", "clover chips", "nachos"], "🍟"], [["ice cream", "sorbet", "gelato", "popsicle", "ice pop"], "🍦"],
  [["chocolate", "cocoa", "choco", "hershey", "toblerone", "kitkat", "cadbury", "kinder", "nutella", "goya"], "🍫"], [["candy", "candies", "gummy", "gummies", "lollipop", "mints", "gum", "marshmallow", "yema"], "🍬"],
  [["cheese", "cheddar", "mozzarella", "queso"], "🧀"], [["cake", "cupcake", "brownie", "pastry", "ensaymada", "muffin", "mamon"], "🍰"],
  [["peanut", "nut", "almond", "cashew", "pistachio", "mani"], "🥜"], [["beer", "red horse", "lager"], "🍺"],
  [["wine", "rum", "gin", "vodka", "whisky", "whiskey", "brandy", "tanduay", "emperador", "soju"], "🍷"], [["cereal", "oats", "oatmeal", "granola", "cornflakes", "corn flakes"], "🥣"],
  [["juice", "zesto", "tang"], "🧃"],
  [["toothpaste", "toothbrush", "colgate", "closeup"], "🪥"], [["shampoo", "conditioner", "sunsilk", "palmolive", "head & shoulders", "creamsilk"], "🧴"],
  [["soap", "safeguard", "dove", "body wash", "lifebuoy", "kojie"], "🧼"], [["tissue", "toilet paper", "napkin"], "🧻"],
  [["detergent", "downy", "fabric", "surf", "ariel", "tide", "breeze", "labada", "powder"], "🧺"], [["bleach", "zonrox", "disinfect", "lysol", "domex", "toilet cleaner"], "🧪"],
  [["dishwash", "dishwashing", "joy", "sponge", "scrub"], "🧽"], [["trash", "garbage"], "🗑️"], [["diaper", "pampers", "eq dry", "huggies", "wipes"], "🍼"],
  [["rice", "bigas", "jasmine"], "🍚"], [["noodle", "pancit", "canton", "lucky me", "ramen", "ramyun", "ramyeon", "pasta", "spaghetti"], "🍜"], [["egg", "itlog"], "🥚"],
  [["milk", "gatas", "alaska", "bear brand", "milo", "nestogen"], "🥛"], [["coffee", "kape", "nescafe", "kopiko", "great taste"], "☕"], [["tea", "lipton"], "🍵"],
  [["tuna", "sardine", "mackerel", "corned", "spam", "luncheon", "canned", "ligo", "555", "century"], "🥫"], [["soy", "toyo", "vinegar", "suka", "patis", "ketchup", "sauce", "mayo", "oyster", "dressing"], "🫙"],
  [["oil", "mantika", "minola", "baguio"], "🫗"], [["sugar", "asukal", "salt", "asin", "flour", "harina"], "🧂"], [["bread", "pandesal", "tinapay", "loaf"], "🍞"],
  [["biscuit", "cracker", "cookie", "skyflakes", "oreo", "wafer", "snack"], "🍪"], [["soda", "coke", "sprite", "royal", "pepsi", "c2", "water", "mineral"], "🥤"],
  [["chicken", "manok", "pork", "baboy", "beef", "baka", "hotdog", "tocino", "longganisa", "meat"], "🍗"], [["fish", "bangus", "tilapia", "isda", "shrimp", "hipon"], "🐟"],
  [["onion", "sibuyas", "garlic", "bawang", "tomato", "kamatis", "kangkong", "vegetable", "gulay", "potato", "patatas", "carrot"], "🥬"], [["banana", "saging", "mango", "apple", "orange", "fruit", "prutas"], "🍌"],
];

const wordRe = (w: string) => new RegExp(`(?<![\\p{L}\\d])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ & /g, " ?& ?")}(?:s|es)?(?![\\p{L}\\d])`, "giu");
const COMPILED = ICONS.map(([ws, icon]) => ({ icon, ws, res: ws.map(wordRe) }));
const NEG_BEFORE = /(?:^|[^\p{L}])(?:no|zero|non|without|walang|sans|less)[\s-]*$/iu;
const NEG_AFTER = /^[\s-]*(?:free|less)(?![\p{L}])/iu;

// Words that mean different things in different aisles count only in their own aisle ("matcha powder" is not laundry,
// "body oil" is not cooking oil). Clear words (diaper, tissue, soap) count anywhere: the food database also lists non-food.
const AISLE: Record<string, Cat[]> = { powder: ["Laundry"], joy: ["Cleaning"], oil: ["Food & drinks"], milk: ["Food & drinks", "Baby"], cream: ["Food & drinks"] };
const HOUSEHOLD = new Set(["🧺", "🧴", "🧼", "🪥", "🧻", "🧪", "🧽", "🗑️", "🍼"]);
// Laundry, bathroom and cleaning goods never get a food icon ("coffee scrub", "honey shampoo").
const HOUSE_AISLES = new Set<Cat>(["Laundry", "Bathroom", "Cleaning"]);
/** For borrowed icons (brand learning): household icons stay off food and food icons off household goods. */
export const iconFits = (icon: string, cat: Cat) =>
  cat === "Food & drinks" ? !HOUSEHOLD.has(icon) : cat === "Baby" || cat === "Other" ? true : HOUSEHOLD.has(icon);

export function pickIcon(name: string, cat: Cat): string {
  let best: { at: number; icon: string } | null = null;
  for (const { icon, res, ws } of COMPILED) if (!HOUSE_AISLES.has(cat) || HOUSEHOLD.has(icon)) for (const [k, re] of res.entries()) {
    if (AISLE[ws[k]] && !AISLE[ws[k]].includes(cat)) continue;
    re.lastIndex = 0;
    for (const m of name.matchAll(re)) {
      const at = m.index ?? 0;
      if (NEG_BEFORE.test(name.slice(0, at)) || NEG_AFTER.test(name.slice(at + m[0].length))) continue;
      if (!best || at < best.at) best = { at, icon };
      break; // later matches of this word cannot be earlier
    }
  }
  return best?.icon ?? CAT_ICON[cat];
}

/** True for an icon the app has a picture for (the emoji may carry the U+FE0F selector). */
export const isBundled = (icon: string) => icon.replace(/\uFE0F/g, "") in EMOJI;

/** The icon to show for a stored one: a bundled icon stays; the plain category icon or an unknown one is re-picked, so a specific name rule beats it. */
export const keptIcon = (stored: unknown, name: string, cat: Cat) =>
  typeof stored === "string" && stored !== CAT_ICON[cat] && isBundled(stored) ? stored : pickIcon(name, cat);

/** Hand-picked icon wins; else a changed name or kind re-picks; else the item keeps its icon. */
export const editedIcon = (item: Item, ch: { name: string; cat: Cat; icon?: string; iconChosen?: boolean }) =>
  ch.iconChosen && ch.icon ? ch.icon : cleanName(ch.name) !== item.name || ch.cat !== item.cat ? pickIcon(ch.name, ch.cat) : item.icon;

/** CSS class that tints the icon square by category (colour is never the only cue: headings name the category). */
export const catClass = (c: Cat) => "cat-" + c.split(/[ &]/)[0].toLowerCase();

const SIZE_RE = /(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|gr|grams?|ml|cl|l|lt|ltrs?|liters?|litres?|fl\.?\s*oz|oz)\b/gi;

/** Picks ONE size from text like "500 ml (16.9 fl oz)": grams (g, kg) first, then liters (ml, L), then oz. */
export function normalizeSize(raw: string): string {
  raw = raw.slice(0, 100); // the regex is quadratic on long digit runs; the text comes from crowd-edited databases
  const found: { rank: number; text: string }[] = [];
  for (const m of raw.matchAll(SIZE_RE)) {
    const u = m[3].toLowerCase().replace(/\s+/g, "");
    const rank = /^(kg|g|gr|grams?)$/.test(u) ? 0 : /oz$/.test(u) ? 2 : 1;
    const unit = rank === 0 ? (u === "kg" ? "kg" : "g") : rank === 2 ? "oz" : u === "ml" ? "ml" : u === "cl" ? "cl" : "L";
    found.push({ rank, text: `${m[1] ? m[1] + " x " : ""}${m[2].replace(",", ".")} ${unit}` });
  }
  found.sort((a, b) => a.rank - b.rank);
  return tidySize(found[0]?.text ?? raw.trim()).slice(0, LIMITS.size);
}

/** "500g" -> "500 g", "6x250ml" -> "6 x 250 ml", "10sachets" -> "10 sachets": always a space between the number and what it counts or measures. */
export function tidySize(raw: string): string {
  return raw.replace(/(\d)\s*[x×]\s*(?=\d)/gi, "$1 x ").replace(/(\d)(?=[a-zA-Zµ])/g, "$1 ").replace(/\s+/g, " ").trim();
}

/** Fits a size into the 12 characters an item's size may hold: drops a leading "6 x " multipack, then cuts at a word. */
export function fitSize(raw: string): string {
  let s = tidySize(raw);
  if (s.length > LIMITS.unit) s = s.replace(/^\d+ x /, "");
  if (s.length > LIMITS.unit) s = s.slice(0, LIMITS.unit + 1).replace(/\s+\S*$/, "");
  return s.slice(0, LIMITS.unit).trim();
}

/** The size to show and edit: what was typed for the item, else what the scanned product says. */
export const sizeOf = (it: Pick<Item, "unit" | "barcode">, sizes: Record<string, string>): string =>
  tidySize(it.unit) || (it.barcode ? fitSize(sizes[it.barcode] ?? "") : "");

/** "45", "45.5", "₱1,240.50" -> centavos. null when it is not a price. */
export function parsePeso(text: string): number | null {
  const t = text.replace(/[₱\s,]|php/gi, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
  const c = Math.round(Number(t) * 100);
  return c <= LIMITS.price ? c : null;
}

const PESO = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });
const PESO_CENTS = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2 });
/** centavos -> "₱45", "₱45.50", "₱1,240". */
export function peso(centavos: number): string {
  return (centavos % 100 ? PESO_CENTS : PESO).format(centavos / 100);
}

/** Text for an edit box: 4550 -> "45.5", 4500 -> "45". */
export const pesoInput = (centavos: number) => String(centavos / 100);

/** "today", "3 days ago", "2 months ago". */
export function priceAge(at: number, now = Date.now()): string {
  const d = Math.floor((now - at) / 86_400_000);
  if (d < 1) return "today";
  if (d < 30) return d === 1 ? "yesterday" : `${d} days ago`;
  const m = Math.floor(d / 30);
  return m < 12 ? `${m} ${m === 1 ? "month" : "months"} ago` : "over a year ago";
}

/** What one list line is expected to cost: price x how many to buy (at least 1). */
export const lineCost = (it: Pick<Item, "price" | "qty" | "want" | "buy">) => (it.price ? it.price * (toBuy(it) || 1) : 0);

/** Pure: what a "+" or "−" tap leads to, given the amount we expect right now. */
export function nextQty(expected: number, delta: 1 | -1): { ranOut: boolean; qty: number } {
  return delta === -1 && expected <= 1 ? { ranOut: true, qty: 0 } : { ranOut: false, qty: expected + delta };
}
