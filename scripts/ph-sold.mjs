// Is an Open Food Facts row sold in the Philippines? Imports are often tagged only with their home country,
// so also accept store or purchase-place fields that name Philippine chains or places.
const PLACE = /\b(philippines|pilipinas|manila|quezon city|makati|taguig|pasig|mandaluyong|para[ñn]aque|cebu|davao|iloilo|bacolod|baguio|cagayan de oro|ncr)\b/i;
// Chains found only in the Philippines.
const PH_CHAIN = /\b(sm (super ?market|hypermarket|markets?)|savemore|puregold|robinsons (supermarket|easymart)|waltermart|rustan'?s|s&r|landers|gaisano|mercury drug|all ?day|super ?8|uncle john'?s|ministop ph)\b/i;

/** fields: countries_tags, stores, purchase_places (raw CSV cells). Chains that also exist abroad (7-Eleven, Watsons, Metro, Shopwise) count only with a PH place.
 * Places are read only from purchase_places, and lists naming many countries (sellers pasting every market they ship to) are ignored. */
export function soldInPH({ countries = "", stores = "", places = "" }) {
  if (countries.split(",").includes("en:philippines")) return true;
  if (PH_CHAIN.test(stores)) return true;
  return places.split(",").length <= 6 && PLACE.test(places);
}
