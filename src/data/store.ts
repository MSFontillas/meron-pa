import { initializeApp } from "firebase/app";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, signInAnonymously, connectAuthEmulator, type Auth } from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, getDoc, writeBatch, increment, serverTimestamp, Timestamp, deleteField,
  type Firestore,
} from "firebase/firestore";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { appCheckKey, firebaseConfig, useEmulator } from "../config";
import { reachable } from "./net";
import { CATS, LIMITS, cleanName, editedIcon, keptIcon, nextQty, normalizeSize, tidySize, pickIcon, type Cat, type Item, type Product } from "./types";

let db: Firestore;
let auth: Auth;

let setup: Promise<void> | null = null;

/** Starts Firebase with an offline cache and an invisible anonymous sign-in (no account, no email). Safe to call again to retry. */
export function initStore(): Promise<void> {
  return (setup ??= start().catch((e) => { setup = null; throw e; }));
}

const signIn = async () => {
  await auth.authStateReady(); // restores the saved anonymous user, if any
  if (!auth.currentUser) await signInAnonymously(auth);
};

async function start(): Promise<void> {
  // A retry (after a failed sign-in) reuses what already exists: Firebase refuses to set up auth twice.
  const app = initializeApp(firebaseConfig);
  if (!auth) {
    // No popup/redirect sign-in is ever used, so skip that code (smaller download).
    auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
    if (useEmulator) connectAuthEmulator(auth, `http://${location.hostname || "127.0.0.1"}:9099`, { disableWarnings: true });
  }
  // Sign in first, with no App Check token to wait for (that wait cost seconds on a slow phone); Auth is not enforced.
  // Meanwhile check that App Check's script is not blocked: if it is, skip App Check, otherwise requests would wait
  // for a token that never comes and the app would hang.
  const [, checkOk] = await Promise.all([
    signIn(),
    !db && appCheckKey && !useEmulator ? reachable("https://www.google.com/recaptcha/enterprise.js?render=explicit") : Promise.resolve(false),
  ]);
  if (db) return;
  // App Check proves requests come from this app on a real browser, so scripts can't burn the free quota.
  // It is set up before Firestore, which then waits for its token in the background while the screen is already up.
  if (checkOk) initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckKey), isTokenAutoRefreshEnabled: true });
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (useEmulator) connectFirestoreEmulator(db, location.hostname || "127.0.0.1", 8080);
}

const itemsCol = (home: string) => collection(db, "homes", home, "items");
const itemRef = (home: string, id: string) => doc(db, "homes", home, "items", id);

function priceOf(d: Record<string, unknown>): { price?: number; priceAt?: number } {
  if (typeof d.price !== "number" || d.price <= 0) return {};
  const at = d.priceAt as { toMillis?: () => number } | null | undefined;
  return { price: d.price, priceAt: typeof at?.toMillis === "function" ? at.toMillis() : Date.now() }; // not yet confirmed by the server: just now
}

function toItem(id: string, d: Record<string, unknown>): Item | null {
  if (typeof d.name !== "string" || typeof d.qty !== "number") return null;
  const cat = (CATS as readonly string[]).includes(d.cat as string) ? (d.cat as Cat) : "Other";
  return {
    id, name: d.name, cat, qty: d.qty,
    icon: keptIcon(d.icon, d.name, cat), // older items pick up newer icon rules
    unit: typeof d.unit === "string" ? tidySize(d.unit) : "",
    onList: d.onList === true, inBasket: d.inBasket === true,
    barcode: typeof d.barcode === "string" ? d.barcode : undefined,
    want: typeof d.want === "number" && d.want > 0 ? d.want : undefined,
    buy: typeof d.buy === "number" && d.buy > 0 ? d.buy : undefined,
    ...priceOf(d),
  };
}

export function watchItems(home: string, onItems: (items: Item[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(itemsCol(home), (snap) => {
    const items: Item[] = [];
    snap.forEach((d) => { const it = toItem(d.id, d.data()); if (it) items.push(it); });
    items.sort((a, b) => a.name.localeCompare(b.name));
    onItems(items);
  }, onError);
}

// Writes are not awaited by the UI: offline writes resolve only when the server confirms.
type Fail = (e: unknown) => void;
const stamp = () => ({ updatedAt: serverTimestamp() });

export function findSame(items: Item[], name: string, barcode?: string): Item | undefined {
  const n = name.toLowerCase();
  return items.find((i) => (barcode && i.barcode === barcode) || i.name.toLowerCase() === n);
}

export interface NewThing { name: string; icon?: string; cat: Cat; unit?: string; barcode?: string; want?: number; buy?: number; price?: number; priceAt?: number }

/** The fields that record a price: its time is the server's now, or a given time when copying/undoing. */
const priceFields = (price?: number, at?: number) => (price ? { price: Math.min(LIMITS.price, Math.round(price)), priceAt: at ? Timestamp.fromMillis(at) : serverTimestamp() } : {});

function newDoc(t: NewThing, qty: number, onList: boolean, inBasket = false) {
  const data: Record<string, unknown> = {
    name: cleanName(t.name), icon: (t.icon || pickIcon(t.name, t.cat)).slice(0, LIMITS.icon), cat: t.cat,
    qty, unit: tidySize(t.unit || "").slice(0, LIMITS.unit), onList, inBasket, ...stamp(),
  };
  if (t.barcode) data.barcode = t.barcode;
  if (t.want) data.want = Math.min(LIMITS.qty, Math.round(t.want));
  if (t.buy) data.buy = Math.min(LIMITS.qty, Math.round(t.buy));
  Object.assign(data, priceFields(t.price, t.priceAt));
  return data;
}

/** Adds to At Home. Bought it, so it also comes off the shopping list. Returns the item id. */
export function addToHome(home: string, items: Item[], t: NewThing, fail: Fail, qty = 1): string {
  const n = Math.max(1, Math.min(LIMITS.qty, Math.round(qty)));
  const same = findSame(items, t.name, t.barcode);
  const ref = same ? itemRef(home, same.id) : doc(itemsCol(home));
  (same ? updateDoc(ref, { qty: increment(n), onList: false, inBasket: false, ...(!same.unit && t.unit ? { unit: tidySize(t.unit).slice(0, LIMITS.unit) } : {}), ...priceFields(t.price), ...stamp() }) : setDoc(ref, newDoc(t, n, false))).catch(fail);
  return ref.id;
}

export function addToList(home: string, items: Item[], t: NewThing, fail: Fail, inBasket = false): string {
  const same = findSame(items, t.name, t.barcode);
  const ref = same ? itemRef(home, same.id) : doc(itemsCol(home));
  (same ? updateDoc(ref, { onList: true, ...(inBasket && { inBasket }), ...(!same.unit && t.unit ? { unit: tidySize(t.unit).slice(0, LIMITS.unit) } : {}), ...priceFields(t.price), ...stamp() }) : setDoc(ref, newDoc(t, 0, true, inBasket))).catch(fail);
  return ref.id;
}

// The rendered item can be stale for a moment after a tap, so fast taps remember the amount they expect.
const expectedQty = new Map<string, { qty: number; at: number }>();

export function changeQty(home: string, item: Item, delta: 1 | -1, fail: Fail): void {
  const p = expectedQty.get(item.id);
  const expected = p && Date.now() - p.at < 2000 ? p.qty : item.qty;
  const next = nextQty(expected, delta);
  expectedQty.set(item.id, { qty: next.qty, at: Date.now() });
  if (next.ranOut) return ranOut(home, item, fail);
  updateDoc(itemRef(home, item.id), { qty: increment(delta), ...stamp() }).catch(fail);
}

export function ranOut(home: string, item: Item, fail: Fail): void {
  updateDoc(itemRef(home, item.id), { qty: 0, onList: true, inBasket: false, ...stamp() }).catch(fail);
}

export function setInBasket(home: string, item: Item, inBasket: boolean, fail: Fail): void {
  updateDoc(itemRef(home, item.id), { inBasket, ...stamp() }).catch(fail);
}

export function putAway(home: string, basket: Item[], fail: Fail): void {
  const b = writeBatch(db);
  // Bought what the list said (buy); else up to the usual amount when there is one; otherwise one more.
  for (const it of basket) b.update(itemRef(home, it.id), { onList: false, inBasket: false, qty: it.buy ? increment(it.buy) : it.want ? Math.max(it.want, it.qty) : increment(1), ...(it.buy ? { buy: deleteField() } : {}), ...stamp() });
  b.commit().catch(fail);
}

export function editItem(home: string, item: Item, ch: { name: string; cat: Cat; qty: number; unit: string; want: number; price: number | null; icon?: string; iconChosen?: boolean }, fail: Fail): void {
  const qty = Math.max(0, Math.min(LIMITS.qty, Math.round(ch.qty)));
  const want = Math.max(0, Math.min(LIMITS.qty, Math.round(ch.want || 0)));
  updateDoc(itemRef(home, item.id), {
    // only written when set, so homes whose rules predate "want" keep working
    ...(want || item.want ? { want } : {}),
    // null = no price: clear it; a changed price is stamped now; an unchanged one keeps its date
    ...(ch.price === null ? (item.price ? { price: deleteField(), priceAt: deleteField() } : {}) : ch.price !== item.price ? priceFields(ch.price) : {}),
    name: cleanName(ch.name) || item.name, cat: ch.cat, qty, unit: tidySize(ch.unit).slice(0, LIMITS.unit),
    onList: qty === 0 ? true : item.onList, // nothing left at home: it goes on the list
    icon: editedIcon(item, ch), ...stamp(),
  }).catch(fail);
}

/** List row stepper: how many to buy (1-999). */
export function setBuy(home: string, item: Item, n: number, fail: Fail): void {
  updateDoc(itemRef(home, item.id), { buy: Math.max(1, Math.min(LIMITS.qty, Math.round(n))), ...stamp() }).catch(fail);
}

/** List row price chip: a new price is stamped now; null clears it. */
export function setPrice(home: string, item: Item, price: number | null, fail: Fail): void {
  if (price === (item.price ?? null)) return;
  updateDoc(itemRef(home, item.id), { ...(price === null ? { price: deleteField(), priceAt: deleteField() } : priceFields(price)), ...stamp() }).catch(fail);
}

/** List editor: what to buy, the price, and the name or kind. Blank buy = back to automatic. */
export function editListItem(home: string, item: Item, ch: { name: string; cat: Cat; buy: number; unit?: string; price: number | null; icon?: string; iconChosen?: boolean }, fail: Fail): void {
  const buy = Math.max(0, Math.min(LIMITS.qty, Math.round(ch.buy || 0)));
  updateDoc(itemRef(home, item.id), {
    ...(buy ? { buy } : item.buy ? { buy: deleteField() } : {}),
    ...(ch.price === null ? (item.price ? { price: deleteField(), priceAt: deleteField() } : {}) : ch.price !== item.price ? priceFields(ch.price) : {}),
    ...(ch.unit !== undefined ? { unit: tidySize(ch.unit).slice(0, LIMITS.unit) } : {}),
    name: cleanName(ch.name) || item.name, cat: ch.cat, icon: editedIcon(item, ch), ...stamp(),
  }).catch(fail);
}

/** Writes an item back exactly as it was (Undo). */
export function restore(home: string, it: Item, fail: Fail): void {
  const data: Record<string, unknown> = {
    name: it.name, icon: it.icon.slice(0, LIMITS.icon), cat: it.cat, qty: it.qty, unit: it.unit.slice(0, LIMITS.unit),
    onList: it.onList, inBasket: it.inBasket, ...stamp(),
  };
  if (it.barcode) data.barcode = it.barcode;
  if (it.want) data.want = it.want;
  if (it.buy) data.buy = it.buy;
  Object.assign(data, priceFields(it.price, it.priceAt));
  setDoc(itemRef(home, it.id), data).catch(fail);
}

/** Stock check answer: what's left, and whether it goes on the list. */
export function setStock(home: string, it: Item, s: { qty: number; onList: boolean }, fail: Fail): void {
  updateDoc(itemRef(home, it.id), { qty: Math.max(0, Math.min(LIMITS.qty, s.qty)), onList: s.onList, inBasket: false, ...stamp() }).catch(fail);
}

/** Off the shopping list. Still stocked at home: keep it there; otherwise it is gone. */
export function removeFromList(home: string, it: Item, fail: Fail): void {
  (it.qty > 0 ? updateDoc(itemRef(home, it.id), { onList: false, inBasket: false, ...stamp() }) : deleteDoc(itemRef(home, it.id))).catch(fail);
}

export function removeItem(home: string, item: Pick<Item, "id">, fail: Fail): void {
  deleteDoc(itemRef(home, item.id)).catch(fail);
}

/** Copies this phone's items into another home (used when joining a shared list). */
export async function copyItems(toHome: string, items: Item[]): Promise<void> {
  const commits: Promise<void>[] = [];
  for (let i = 0; i < items.length; i += 400) { // Firestore allows at most 500 writes per batch
    const b = writeBatch(db);
    for (const it of items.slice(i, i + 400)) {
      b.set(doc(itemsCol(toHome)), newDoc({ name: it.name, icon: it.icon, cat: it.cat, unit: it.unit, barcode: it.barcode, want: it.want, buy: it.buy, price: it.price, priceAt: it.priceAt }, it.qty, it.onList));
    }
    commits.push(b.commit());
  }
  await Promise.all(commits);
}

// "Name it once": barcodes this home has named.
export async function getSavedProduct(home: string, code: string): Promise<Product | null> {
  try {
    const s = await getDoc(doc(db, "homes", home, "products", code));
    const d = s.data();
    return d && typeof d.name === "string" ? (d as Product) : null;
  } catch { return null; }
}

export function saveProduct(home: string, code: string, p: Product, fail: Fail): void {
  setDoc(doc(db, "homes", home, "products", code), {
    name: cleanName(p.name), icon: p.icon.slice(0, LIMITS.icon), cat: p.cat, size: p.size.slice(0, LIMITS.size),
  }).catch(fail);
}

/** Every product this home has named, by barcode: kept in memory so a scan finds it with no network wait. */
export function watchProducts(home: string, onProducts: (m: Record<string, Product>) => void): () => void {
  return onSnapshot(collection(db, "homes", home, "products"), (snap) => {
    const m: Record<string, Product> = {};
    snap.forEach((d) => {
      const x = d.data();
      if (typeof x.name !== "string") return;
      const cat = (CATS as readonly string[]).includes(x.cat) ? (x.cat as Cat) : "Other";
      m[d.id] = { name: x.name, cat, icon: typeof x.icon === "string" ? x.icon : "", size: typeof x.size === "string" ? normalizeSize(x.size) : "" };
    });
    onProducts(m);
  }, () => {});
}
