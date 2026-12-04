import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { APP_NAME } from "./config";
import { isFreshHome, getHomeId, setHomeId, getPrevHomeId, newHomeId, shareLink, joinIdFromHash } from "./data/home";
import * as store from "./data/store";
import { codeVariants, lookupBarcode } from "./data/lookup";
import { lookupCatalog, prefetchCatalog } from "./data/catalog";
import { within } from "./data/net";
import { prefetchDecoder } from "./scan/prefetch";
import { fitSize, parsePeso, peso, pickIcon, sizeOf, tidySize, type Item, type Product } from "./data/types";
import { AtHome } from "./screens/AtHome";
import { List } from "./screens/List";
import { Scan, type ScanResult } from "./screens/Scan";
import { savedScanMode, saveScanMode, type Where } from "./data/prefs";
import { Tutorial, tutorialSeen, forgetTutorial } from "./screens/Tutorial";
import { Lazy } from "./screens/Lazy";
import { EditSheet, JoinSheet, type EditValues } from "./screens/Sheets";
import { getToken, setToken, queued, enqueue, flush } from "./admin/outbox";
import { SendError } from "./admin/github";
import type { CatalogRow } from "./data/catalogRows";
import { UiIcon } from "./icons/Icon";

type Tab = "home" | "scan" | "list";

export function App() {
  const [ready, setReady] = useState<"loading" | "ok" | "offline">("loading");
  const [home, setHome] = useState(() => getHomeId());
  const [items, setItems] = useState<Item[] | null>(null);
  const [products, setProducts] = useState<Record<string, Product> | null>(null);
  const sizes = useMemo(() => Object.fromEntries(Object.entries(products ?? {}).filter(([, p]) => p.size).map(([c, p]) => [c, p.size])), [products]);
  const [tab, setTab] = useState<Tab>("home");
  const [edit, setEdit] = useState<Item | "new" | null>(null);
  const [editInList, setEditInList] = useState(false); // opened from the shopping list: buy count, not at-home count
  const [sharing, setSharing] = useState(false);
  const [settings, setSettings] = useState(false);
  const [joinId, setJoinId] = useState<string | null>(() => joinIdFromHash(location.hash));
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const [checking, setChecking] = useState(false);
  const [tutorial, setTutorial] = useState(() => !tutorialSeen());
  const timer = useRef<number | undefined>(undefined);
  // The header slides away while scrolling down through a long screen and comes back on scrolling up.
  const mainRef = useRef<HTMLElement>(null), topRef = useRef<HTMLElement>(null);
  const [topGone, setTopGone] = useState(false);
  const [topH, setTopH] = useState(64); // the header floats over the content, which starts below it
  useEffect(() => {
    const t = topRef.current; if (!t) return;
    const ro = new ResizeObserver(() => setTopH(t.offsetHeight)); ro.observe(t);
    return () => ro.disconnect();
  }, [ready]);
  useEffect(() => {
    const m = mainRef.current; setTopGone(false);
    if (!m || tab === "scan") return; // the camera screen hardly scrolls
    let last = m.scrollTop;
    const on = () => {
      const y = m.scrollTop, d = y - last;
      if (Math.abs(d) < 8) return;
      last = y;
      setTopGone(d > 0 && y > 60 && m.scrollHeight > m.clientHeight + 120);
    };
    m.addEventListener("scroll", on, { passive: true });
    return () => m.removeEventListener("scroll", on);
  }, [ready, tab, items === null]);
  // Admin mode: a GitHub token on this phone lets names typed in Scan go into the shared catalog.
  const [token, setTok] = useState(getToken());
  const [waiting, setWaiting] = useState(() => queued().length);
  const [adminOpen, setAdminOpen] = useState(() => location.hash === "#admin");
  const sendTimer = useRef<number | undefined>(undefined);
  // "Scan to tick items" uses Basket for that visit only; leaving Scan brings back the mode used before.
  const tickVisit = useRef<Where | null>(null);
  useEffect(() => { if (tab !== "scan" && tickVisit.current) { if (savedScanMode() === "basket") saveScanMode(tickVisit.current); tickVisit.current = null; } }, [tab]);

  const say = (msg: string, undo?: () => void, ms = undo ? 8000 : 2400) => {
    setToast({ msg, undo }); clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), ms);
  };
  const oops = (msg: string) => say(msg, undefined, 6000); // errors stay long enough to be read
  // Every swipe can be taken back: the item is written back exactly as it was.
  const undoable = (i: Item, msg: string) => say(msg, () => { store.restore(home, i, fail); setToast(null); });
  const fail = () => oops("Couldn't save that change. Check your connection, then do it again.");

  const boot = () => {
    setReady("loading");
    within(store.initStore(), 12000).then(() => setReady("ok"), () => setReady("offline"));
  };
  useEffect(boot, []);
  useEffect(() => { if (ready === "ok") { prefetchDecoder(); prefetchCatalog(); } }, [ready]);

  useEffect(() => {
    if (ready !== "ok") return;
    setItems(isFreshHome(home) ? [] : null);
    setProducts(null);
    const off = store.watchProducts(home, setProducts);
    const offItems = store.watchItems(home, setItems, () => oops("Couldn't load your list. Check your connection, then reopen the app."));
    return () => { off(); offItems(); };
  }, [ready, home]);

  useEffect(() => {
    const onHash = () => { setJoinId(joinIdFromHash(location.hash)); if (location.hash === "#admin") setAdminOpen(true); };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const send = async (): Promise<string> => {
    const t = getToken(); if (!t) return "Not connected.";
    try { const n = await flush(t); setWaiting(queued().length); return n ? `Sent ${n}. Others get it in a few minutes.` : "Nothing to send."; }
    catch (e) { console.error(e); return e instanceof SendError ? e.message : navigator.onLine ? "Couldn't send. Try Send now again in a few minutes." : "You're offline. Tap Send now when you're back online."; }
  };
  const toCatalog = (row: CatalogRow) => {
    setWaiting(enqueue(row));
    clearTimeout(sendTimer.current);
    sendTimer.current = window.setTimeout(() => { if (navigator.onLine) send(); }, 30000);
  };
  const closeAdmin = () => { setAdminOpen(false); if (location.hash === "#admin") clearHash(); };
  // Tests only (dev server, never in the built app): add many items at once instead of through the form.
  if (import.meta.env.DEV) (window as unknown as { __seed?: (n: string[], qty: number) => void }).__seed = (names, qty) =>
    names.forEach((name) => (qty > 0 ? store.addToHome(home, [], { name, cat: "Food & drinks" }, fail, qty) : store.addToList(home, [], { name, cat: "Food & drinks" }, fail)));
  const clearHash = () => history.replaceState(null, "", location.pathname + location.search);

  if (ready !== "ok") {
    return (
      <div class="center">
        {ready === "loading" ? <p>Opening your list…</p> : <>
          <h1>{APP_NAME}</h1>
          <p>Can't reach the list service. Check your internet, and turn off any content blocker for this site. You only need to connect once; after that the app works offline too.</p>
          <button class="big" onClick={boot}>Try again</button>
        </>}
      </div>
    );
  }

  const list = items ?? [];
  const toBuy = list.filter((i) => i.onList && !i.inBasket).length;
  const title = tab === "home" ? "At Home" : tab === "scan" ? "Scan" : "Shopping list";

  const resolve = async (code: string): Promise<ScanResult> => {
    // Named by this household before: answer from memory at once (network read only if not loaded yet).
    const saved = products ? codeVariants(code).map((c) => products[c]).find(Boolean) ?? null : await store.getSavedProduct(home, code);
    if (saved) return { code, product: saved, source: "home" };
    const own = await lookupCatalog(code); // local file: instant and works offline
    if (own) return { code, product: own, source: "catalog" };
    const found = await lookupBarcode(code);
    return { code, product: found, source: found ? "db" : null };
  };

  const onScanAdd = (r: ScanResult, name: string, where: Where, price?: number) => {
    const cat = r.product?.cat ?? "Other";
    const icon = r.product && name === r.product.name ? r.product.icon : pickIcon(name, cat); // the catalog picked it ahead of time
    if (r.source !== "home") store.saveProduct(home, r.code, { name, cat, icon, size: r.product?.size ?? "" }, fail);
    const t = { name, cat, icon, barcode: r.code, price, unit: fitSize(r.product?.size ?? "") };
    const prev = store.findSame(list, name, r.code);
    if (where === "basket") {
      const onList = list.filter((i) => i.onList), got = onList.filter((i) => i.inBasket).length;
      if (prev?.onList && prev.inBasket) { if (price) store.setPrice(home, prev, price, fail); say(`${name} is already in your basket`); return; }
      if (prev?.onList) {
        store.setInBasket(home, prev, true, fail);
        if (price) store.setPrice(home, prev, price, fail);
        say(`${name} ✓ in your basket · ${got + 1} of ${onList.length}`, () => { store.restore(home, prev, fail); setToast(null); });
      } else {
        const id = store.addToList(home, list, t, fail, true);
        say(`${name} wasn't on your list, added to your basket`, () => { if (prev) store.restore(home, prev, fail); else store.removeItem(home, { id }, fail); setToast(null); });
      }
      return;
    }
    const id = where === "home" ? store.addToHome(home, list, t, fail) : store.addToList(home, list, t, fail);
    const back = () => { if (prev) store.restore(home, prev, fail); else store.removeItem(home, { id }, fail); setToast(null); };
    const cost = price ? ` · ${peso(price)}` : "";
    say(where === "home" ? `${name} +1 At Home${prev?.onList ? ", off your list" : ""}${cost}` : `${name} added to your list${cost}`, back);
  };

  const saveEdit = (v: EditValues) => {
    const typed = v.price.trim();
    const price = typed === "" ? null : parsePeso(typed);
    if (typed !== "" && price === null) return; // the sheet already showed why
    if (edit === "new") {
      const t = { name: v.name, cat: v.cat, unit: v.unit, want: v.want, price: price ?? undefined, icon: v.iconChosen ? v.icon : undefined };
      if (v.qty > 0) store.addToHome(home, list, t, fail, v.qty);
      else store.addToList(home, list, t, fail);
      say(`${v.name.trim()} added ${v.qty > 0 ? "to At Home" : "to your list"}`);
    } else if (edit) {
      // a hand-picked icon on a scanned product is remembered for the household's next scan
      const size = tidySize(v.unit);
      if (edit.barcode && (v.iconChosen || size !== (products?.[edit.barcode]?.size ?? ""))) store.saveProduct(home, edit.barcode, { name: v.name.trim(), cat: v.cat, icon: v.iconChosen ? v.icon : products?.[edit.barcode]?.icon ?? edit.icon, size }, fail);
      editInList ? store.editListItem(home, edit, { ...v, price }, fail) : store.editItem(home, edit, { ...v, price }, fail); say("Saved");
    }
    setEdit(null);
  };

  const join = (bring: boolean) => {
    if (!joinId) return;
    // Not awaited: offline writes only resolve once the server confirms them.
    if (bring && list.length) store.copyItems(joinId, list).catch(() => oops("Couldn't bring your items. Your old list is still under \"Go back\" in Share list."));
    setHomeId(joinId); setHome(joinId); setJoinId(null); clearHash(); setTab("list");
    say("You're now on the shared list");
  };

  // Behind a dialog nothing can be reached by keyboard or screen reader.
  const modal = !!(adminOpen || edit || sharing || settings || checking || (joinId && joinId !== home) || tutorial);
  const bg = modal ? { inert: true } : {};
  return (
    <div class="app" style={{ "--hd-h": `${topH}px` }}>
      <header class={topGone && !modal ? "top gone" : "top"} ref={topRef} {...(modal || topGone ? { inert: true } : {})}>
        <h1>{title}</h1>
        <div class="top-row">
          {token && <button class="hd-ic hd-admin" aria-label={`Admin${waiting > 0 ? ` (${waiting})` : ""}`} onClick={() => setAdminOpen(true)}><UiIcon n="admin" />{waiting > 0 && <span class="dot" aria-hidden="true">{waiting}</span>}</button>}
          <button class="share-btn" aria-label="Share list" onClick={() => setSharing(true)}><UiIcon n="share" />Share<span class="share-more"> list</span></button>
          <button class="hd-ic" aria-label="Settings" onClick={() => setSettings(true)}><UiIcon n="settings" /></button>
        </div>
      </header>
      <main ref={mainRef} class={tab === "scan" ? "view scan-view" : "view"} {...bg}>
        {items === null ? <p class="count">Loading…</p>
          : tab === "home" ? <AtHome items={list} sizes={sizes}
              onInc={(i) => store.changeQty(home, i, 1, fail)}
              onDec={(i) => { if (i.qty <= 1) undoable(i, `${i.name} added to your list`); store.changeQty(home, i, -1, fail); }}
              onOut={(i) => { store.ranOut(home, i, fail); undoable(i, `${i.name} ran out, added to your list`); }}
              onDelete={(i) => { store.removeItem(home, i, fail); undoable(i, `${i.name} deleted`); }}
              onEdit={(i) => { setEditInList(false); setEdit(i); }} onAdd={() => setEdit("new")} onCheck={() => setChecking(true)} tip />
          : tab === "scan" ? <Scan items={list} resolve={resolve} onAdd={onScanAdd} onManual={() => setEdit("new")} admin={!!token} onCatalog={toCatalog}
            onJoin={(id) => (id === home ? say("That's already your list") : setJoinId(id))} />
          : <List items={list} sizes={sizes} tip onEdit={(i) => { setEditInList(true); setEdit(i); }} onCheck={() => setChecking(true)}
              onRemove={(i) => { store.removeFromList(home, i, fail); undoable(i, `${i.name} removed from your list`); }}
              onTick={(i, v) => store.setInBasket(home, i, v, fail)}
              onBuy={(i, n, failed) => store.setBuy(home, i, n, () => { failed(); fail(); })} onPrice={(i, c) => store.setPrice(home, i, c, fail)}
              onScanToTick={() => { tickVisit.current = savedScanMode(); saveScanMode("basket"); setTab("scan"); }}
              onPutAway={(b) => { store.putAway(home, b, fail); say(`${b.length} ${b.length === 1 ? "item" : "items"} put away`, () => { b.forEach((i) => store.restore(home, i, fail)); setToast(null); }); }} />}
      </main>
      <nav class="nav" aria-label="Tabs" {...bg}>
        <button class="tab" aria-current={tab === "home" ? "page" : undefined} onClick={() => setTab("home")}><span class="ic"><UiIcon n="home" /></span>At Home</button>
        <button class="tab scan" aria-current={tab === "scan" ? "page" : undefined} onClick={() => setTab("scan")}><span class="ic"><UiIcon n="scan" /></span>Scan</button>
        <button class="tab" aria-current={tab === "list" ? "page" : undefined} onClick={() => setTab("list")}><span class="ic"><UiIcon n="list" /></span>List{toBuy > 0 && <><span class="dot" aria-hidden="true">{toBuy}</span><span class="vh">, {toBuy === 1 ? "1 item" : `${toBuy} items`} to buy</span></>}</button>
      </nav>
      {edit && <EditSheet item={edit === "new" ? null : { ...edit, unit: sizeOf(edit, sizes) }} listMode={editInList && edit !== "new"} onSave={saveEdit} onClose={() => setEdit(null)}
        onRemove={edit === "new" ? undefined : () => { if (editInList) { store.removeFromList(home, edit, fail); undoable(edit, `${edit.name} removed from your list`); } else { store.removeItem(home, edit, fail); undoable(edit, `${edit.name} deleted`); } setEdit(null); }} />}
      {adminOpen && <Lazy load={() => import("./screens/AdminSheet").then((m) => m.AdminSheet)} connected={!!token} waiting={waiting}
        onConnect={(t) => { setToken(t); setTok(t); }} onSend={send}
        onSignOut={() => { setToken(null); setTok(null); }} onClose={closeAdmin} />}
      {sharing && <Lazy load={() => import("./screens/ShareSheet").then((m) => m.ShareSheet)} link={shareLink(home)} onClose={() => setSharing(false)}
        onNewList={() => { const id = newHomeId(); setHomeId(id); setHome(id); setSharing(false); say("New empty list started"); }}
        onBack={getPrevHomeId() ? () => { const id = getPrevHomeId()!; setHomeId(id); setHome(id); setSharing(false); say("Back on your previous list"); } : undefined} />}
      {settings && <Lazy load={() => import("./screens/SettingsSheet").then((m) => m.SettingsSheet)} onClose={() => setSettings(false)}
        onDemo={() => { forgetTutorial(); setSettings(false); setTutorial(true); }} />}
      {joinId && joinId !== home && <JoinSheet myCount={list.length} onJoin={join} onCancel={() => { setJoinId(null); clearHash(); }} />}
      <div class={toast ? "toast" : "toast sr"}>
        <span role="status">{toast?.msg}</span>{toast?.undo && <button class="toast-undo" onClick={toast.undo}>Undo</button>}
      </div>
      {checking && <Lazy load={() => import("./screens/StockCheck").then((m) => m.StockCheck)} items={list} sizes={sizes}
        onAnswer={(i, s) => store.setStock(home, i, s, fail)}
        onClose={(goList) => { setChecking(false); if (goList) setTab("list"); }} />}
      {tutorial && !(joinId && joinId !== home) && <Tutorial onDone={() => setTutorial(false)} />}
    </div>
  );
}
