import { codeVariants } from "./lookup";
import { CATS, pickIcon, type Cat, type Product } from "./types";

// The app's own product list (public/catalog.json, built from the Open Food Facts mirror plus data/products.csv).
// Fetched once, soon after the app opens (or on the first scan); the service worker keeps it for offline use. { barcode: [name, kind, size] }
type Catalog = Record<string, [string, string, string, string?]>;
let cache: Promise<Catalog> | null = null;

export function loadCatalog(fetchFn: typeof fetch = fetch): Promise<Catalog> {
  cache ??= fetchFn(`${import.meta.env.BASE_URL}catalog.json`)
    .then((r) => (r.ok ? (r.json() as Promise<Catalog>) : {}))
    .catch(() => ({}))
    .then((c) => { if (!Object.keys(c).length) cache = null; return c; }); // failed or empty: try again next scan
  return cache;
}

export async function lookupCatalog(code: string, fetchFn: typeof fetch = fetch): Promise<Product | null> {
  const c = await loadCatalog(fetchFn);
  const row = codeVariants(code).map((v) => c[v]).find(Boolean);
  if (!row) return null;
  const cat: Cat = (CATS as readonly string[]).includes(row[1]) ? (row[1] as Cat) : "Other";
  return { name: row[0], cat, icon: row[3] ?? pickIcon(row[0], cat), size: row[2] };
}

export const resetCatalog = () => { cache = null; };

/** Fetch the list while the app is idle, so the first scan is instant (also offline). Skipped on Data Saver; the first scan fetches it then. */
export function prefetchCatalog(): void {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const go = () => void loadCatalog();
  if ("requestIdleCallback" in globalThis) requestIdleCallback(go, { timeout: 5000 }); else setTimeout(go, 2000);
}
