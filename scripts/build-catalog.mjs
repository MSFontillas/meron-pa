// Merges the Open Food Facts mirror (data/off/*.json) with the admin's own rows (data/products.csv)
// into public/catalog.json: { "<barcode>": [name, kind, size, icon?] }. CSV rows win over OFF.
// The icon is picked here once (name words, then OFF category tags) and only written when it beats the plain category icon.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cleanName, normalizeSize, pickIcon, CAT_ICON, iconFits as fitsKind } from "../src/data/types.ts";
import { guessCat, codeVariants } from "../src/data/lookup.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
// Order = precedence when two sites know the same barcode (same as the app's lookup).
export const SITES = [
  { file: "openfoodfacts", cat: "Food & drinks" },
  { file: "openbeautyfacts", cat: "Bathroom" },
  { file: "openproductsfacts", cat: "Other" },
  { file: "openpetfoodfacts", cat: "Other" },
];

export { parseCsv, validGtin, csvProducts } from "../src/data/catalogRows.ts";
import { csvProducts } from "../src/data/catalogRows.ts";

/** OFF is crowd-edited: skip placeholders ("Loading…"), names that are just digits or "null ...", and sizes with no unit ("1"). */
export const junkName = (n, code) => !n || /loading|^null\b|^undefined\b/i.test(n) || /^[\d\s.-]+$/.test(n) || n.replace(/\D/g, "") === code.replace(/\D/g, "");
export const cleanSize = (s) => { const v = normalizeSize(s ?? ""); return /\d\s*(kg|g|gr|ml|cl|l|oz|pcs?|pack|sachets?|x)\b|\b(pcs?|pack|sachets?)\b/i.test(v) ? v : ""; };

// OFF category tags -> icon, for names with no telling word. Tags run general -> specific, so the last match wins.
export const TAG_ICON = {
  "en:instant-noodles": "🍜", "en:noodles": "🍜", "en:pastas": "🍜", "en:sodas": "🥤", "en:carbonated-drinks": "🥤", "en:waters": "🥤",
  "en:juices-and-nectars": "🧃", "en:fruit-based-beverages": "🧃", "en:crisps": "🍟", "en:chips-and-fries": "🍟", "en:salty-snacks": "🍟",
  "en:cheeses": "🧀", "en:chocolates": "🍫", "en:chocolate-candies": "🍫", "en:cocoa-and-its-products": "🍫", "en:candies": "🍬", "en:confectioneries": "🍬",
  "en:ice-creams": "🍦", "en:frozen-desserts": "🍦", "en:cakes": "🍰", "en:biscuits": "🍪", "en:biscuits-and-crackers": "🍪", "en:wafers": "🍪",
  "en:nuts": "🥜", "en:peanuts": "🥜", "en:peanut-butters": "🥜", "en:breakfast-cereals": "🥣", "en:sauces": "🫙", "en:condiments": "🫙",
  "en:canned-foods": "🥫", "en:dairies": "🥛", "en:milks": "🥛", "en:coffees": "☕", "en:teas": "🍵", "en:breads": "🍞", "en:rices": "🍚",
  "en:meats-and-their-products": "🍗", "en:fishes": "🐟", "en:seafood": "🐟", "en:fruits": "🍌", "en:vegetables": "🥬",
  "en:beers": "🍺", "en:wines": "🍷", "en:alcoholic-beverages": "🍷", "en:vegetable-oils": "🫗", "en:sugars": "🧂", "en:salts": "🧂",
};
export function iconFor(name, kind, tags = []) {
  const byName = pickIcon(name, kind);
  if (byName !== CAT_ICON[kind]) return byName;
  for (let i = tags.length - 1; i >= 0; i--) if (TAG_ICON[tags[i]]) return TAG_ICON[tags[i]];
  return byName;
}
const row = (name, kind, size, icon) => (icon === CAT_ICON[kind] ? [name, kind, size] : [name, kind, size, icon]);

/** A brand whose products mostly share one icon (Selecta: ice cream) lends it to its products with no telling name.
 * Needs at least 5 products with an icon and an 85% majority; only fills generic rows, never overrides. */
export function learnBrandIcons(cat, brandOf) {
  const votes = {};
  for (const [code, r] of Object.entries(cat)) if (r[3] && brandOf[code]) (votes[brandOf[code]] ??= {})[r[3]] = (votes[brandOf[code]][r[3]] ?? 0) + 1;
  for (const [code, r] of Object.entries(cat)) {
    const v = !r[3] && votes[brandOf[code]];
    if (!v) continue;
    const total = Object.values(v).reduce((a, b) => a + b, 0), [icon, n] = Object.entries(v).sort((a, b) => b[1] - a[1])[0];
    if (total >= 5 && n / total >= 0.85 && fitsKind(icon, r[1])) cat[code] = [...r.slice(0, 3), icon];
  }
}

/** mirrors: [{cat, products: { code: [name, brand, quantity, tags] }}] in precedence order. */
export function buildCatalog(mirrors, csv) {
  const cat = {}, brandOf = {};
  for (const m of mirrors) for (const [code, [nm, brand, qty, tags]] of Object.entries(m.products)) {
    if (codeVariants(code).some((c) => c in cat) || junkName(nm?.trim(), code)) continue;
    const name = cleanName(brand && !nm.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${nm}` : nm);
    if (junkName(name, code)) continue;
    const kind = guessCat(m.cat, tags);
    cat[code] = row(name, kind, cleanSize(qty), iconFor(name, kind, tags));
    if (brand) brandOf[code] = brand.trim().toLowerCase();
  }
  learnBrandIcons(cat, brandOf);
  for (const r of csv) { // admin rows replace OFF, even when OFF spells the barcode with another leading zero
    for (const c of codeVariants(r.code)) delete cat[c];
    const name = cleanName(r.name);
    cat[r.code] = row(name, r.kind, normalizeSize(r.size), r.icon || iconFor(name, r.kind));
  }
  return cat;
}

export const readMirror = (dir) => SITES.map((s) => {
  const f = `${dir}/${s.file}.json`;
  return { cat: s.cat, products: existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {} };
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const csvFile = `${root}data/products.csv`;
  const csv = csvProducts(existsSync(csvFile) ? readFileSync(csvFile, "utf8") : "");
  const cat = buildCatalog(readMirror(`${root}data/off`), csv);
  writeFileSync(`${root}public/catalog.json`, JSON.stringify(cat));
  console.log(`catalog.json: ${Object.keys(cat).length} products (${csv.length} from products.csv)`);
}
