// avoid-ai-design-ignore-file: I2 -- emoji here are keys for the bundled Fluent product pictures, not UI icons
import { useState } from "preact/hooks";
import { toBuy, type Item } from "../data/types";
import { AtHome } from "./AtHome";
import { List } from "./List";
import { StockCheck } from "./StockCheck";
import { useDialog } from "./useDialog";
import { UiIcon } from "../icons/Icon";

const KEY = "tutorialSeen";
export function tutorialSeen(): boolean { try { return localStorage.getItem(KEY) === "1"; } catch { return true; } }

export function forgetTutorial() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

const sample = (id: string, name: string, icon: string, qty: number): Item =>
  ({ id, name, icon, cat: "Food & drinks", qty, unit: "", onList: false, inBasket: false });

const HINTS = [
  "Before shopping, check what's left. Toyo is used up: tap Ubos na.",
  "Rice ran out too. Swipe it to the right.",
  "Swipe Eggs to the left to delete it.",
  "Tap Undo to bring Eggs back.",
  "Need 3 Toyo? Tap ×1, then + until it says 3.",
  "At the store: tap Toyo to put it in your basket.",
  "Back home: tap \"Put 1 item away\".",
];

/** First-open practice: the real At Home and List screens on sample items. Nothing is saved. */
export function Tutorial({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [items, setItems] = useState<Item[]>(() => [sample("r", "Rice", "🍚", 1), sample("e", "Eggs", "🥚", 6), sample("t", "Toyo", "🫙", 1)]);
  const [undo, setUndo] = useState<Item | null>(null);

  const done = () => { try { localStorage.setItem(KEY, "1"); } catch { /* shows again next time */ } onDone(); };
  const change = (id: string, ch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...ch } : x)));
  const drop = (i: Item) => { setItems((xs) => xs.filter((x) => x.id !== i.id)); setUndo(i); };
  const at = (s: number, ok: boolean) => { if (ok && step === s) setStep(s + 1); };

  const home = <AtHome items={items} sizes={{}} onEdit={() => {}}
    onInc={(i) => change(i.id, { qty: i.qty + 1 })}
    onDec={(i) => change(i.id, i.qty <= 1 ? { qty: 0, onList: true } : { qty: i.qty - 1 })}
    onOut={(i) => { change(i.id, { qty: 0, onList: true, inBasket: false }); at(1, i.id === "r"); }}
    onDelete={(i) => { drop(i); at(2, i.id === "e"); }} />;
  const list = <List items={items} sizes={{}} onEdit={() => {}}
    onTick={(i, v) => { change(i.id, { inBasket: v }); at(5, i.id === "t" && v); }}
    onBuy={(i, n) => { change(i.id, { buy: n }); at(4, i.id === "t" && n >= 3); }} onPrice={(i, p) => change(i.id, { price: p ?? undefined })}
    onRemove={(i) => (i.qty > 0 ? change(i.id, { onList: false, inBasket: false }) : drop(i))}
    onPutAway={(b) => { b.forEach((i) => change(i.id, { onList: false, inBasket: false, qty: i.qty + (toBuy(i) || 1), buy: undefined })); at(6, true); }} />;

  const dlg = useDialog(done);
  const tip = <p class="tut-hint" role="status"><small>Practice {step + 1} of {HINTS.length} · nothing here is saved</small>{HINTS[step]}</p>;
  if (step === 0) return (
    <div role="dialog" aria-modal="true" aria-label="Practice">
      <StockCheck items={items.filter((i) => i.id === "t")} sizes={{}} hint={tip} closeLabel="Skip" onClose={done}
        onAnswer={(i, s) => { change(i.id, { qty: s.qty, onList: s.onList }); at(0, s.onList); }} />
    </div>
  );
  return (
    <div class="tut" role="dialog" aria-modal="true" aria-label="Practice" tabIndex={-1} ref={dlg.ref as never}>
      <header class="top">
        <h1>{step >= HINTS.length ? "Practice" : step >= 4 ? "Shopping list" : "At Home"}</h1>
        <button class="top-btn" onClick={done}>{step >= HINTS.length ? "Close" : "Skip"}</button>
      </header>
      {step < HINTS.length ? <>
        {tip}
        <main class="view">{step >= 4 ? list : home}</main>
        {undo && <div class="toast"><span>{undo.name} deleted</span>
          <button class="toast-undo" onClick={() => { setItems((xs) => [...xs, undo]); setUndo(null); if (step === 3 && undo.id === "e") setTimeout(() => setStep(4), 1200); /* let them see Eggs come back */ }}>Undo</button></div>}
      </> : (
        <div class="tut-end">
          <h2>Practice done</h2>
          <ul class="tut-list">
            <li><UiIcon n="edit" /><span><b>Tap a name</b> to edit it: price, icon, how many you usually keep.</span></li>
            <li><UiIcon n="scan" /><span><b>Scan</b> opens the camera by itself. New product? Type its name once.</span></li>
            <li><UiIcon n="basket" /><span><b>At the store</b>, Scan in <b>Basket</b> mode ticks items for you.</span></li>
            <li><UiIcon n="share" /><span><b>Share list</b> sends a link so your household sees the same list. No sign-up.</span></li>
            <li><UiIcon n="settings" /><span><b>Settings</b>: colors, text size, asking for prices.</span></li>
          </ul>
          <button class="big" onClick={done}>Start using Meron Pa?</button>
        </div>
      )}
    </div>
  );
}
