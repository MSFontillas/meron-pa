import { useRef, useState } from "preact/hooks";
import { CATS, catClass, lineCost, parsePeso, peso, pesoInput, priceAge, toBuy as buyCount, type Item } from "../data/types";
import { savedAsk } from "../data/prefs";
import { Swipe } from "./Swipe";
import { Emoji } from "../icons/Icon";

interface Props { items: Item[]; sizes: Record<string, string>; onRemove: (i: Item) => void; onEdit: (i: Item) => void; onCheck?: () => void; onTick: (i: Item, v: boolean) => void; onScanToTick?: () => void; onPutAway: (b: Item[]) => void;
  onBuy?: (i: Item, n: number, failed: () => void) => void; onPrice?: (i: Item, centavos: number | null) => void }

export function List({ items, sizes, onRemove, onEdit, onTick, onPutAway, onCheck, onBuy, onPrice, onScanToTick }: Props) {
  // One price can be edited at a time, right on its row.
  const [pricing, setPricing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  // Fast taps on − / + would each read the same stale count before the save comes back; count from what was tapped.
  const [tapped, setTapped] = useState<Record<string, number>>({});
  const closed = useRef(false); // Enter, Escape or Skip already closed it: the blur that follows must not save again
  const close = () => { closed.current = true; setPricing(null); };
  const openPrice = (i: Item) => { closed.current = false; setPricing(i.id); setText(i.price ? pesoInput(i.price) : ""); setBad(false); };
  const savePrice = (i: Item) => {
    const t = text.trim(), p = t === "" ? null : parsePeso(t);
    if (t !== "" && p === null) { setBad(true); return; }
    onPrice?.(i, p); close();
  };
  const tick = (i: Item) => { onTick(i, !i.inBasket); if (!i.inBasket && onPrice && savedAsk()) openPrice(i); };
  const list = items.filter((i) => i.onList);
  const toBuy = list.filter((i) => !i.inBasket), got = list.filter((i) => i.inBasket), n = got.length;
  // Prices are last-paid and optional: say how old they are when stale, and what the total leaves out.
  const priceText = (i: Item) => {
    if (!i.price) return "";
    const k = buyCount(i) || 1, old = i.priceAt && Date.now() - i.priceAt > 30 * 86_400_000;
    return `${peso(i.price)}${k > 1 ? ` each · ${peso(i.price * k)}` : ""}${old ? ` · ${priceAge(i.priceAt!)}` : ""}`;
  };
  const sum = (xs: Item[]) => xs.reduce((s, i) => s + lineCost(i), 0);
  const unpriced = toBuy.filter((i) => !i.price).length;
  // The box ticks the item into the basket; the name opens the full editor; − / + and the ₱ chip change it in place.
  const row = (i: Item) => {
    const t = tapped[i.id], k = t !== undefined && i.buy !== t ? t : buyCount(i) || 1;
    const buy = (n: number) => {
      setTapped((t) => ({ ...t, [i.id]: n }));
      // a refused save must not leave the tapped number on screen as if it were saved
      onBuy?.(i, n, () => setTapped((t) => { const { [i.id]: _, ...rest } = t; return rest; }));
    };
    return (
      <Swipe key={i.id} onRight={() => onRemove(i)} rightLabel="Remove ✕"><div class={i.inBasket ? "check-row got" : "check-row"}>
        <button class="tick" role="checkbox" aria-checked={i.inBasket} aria-label={i.name} data-item={i.name} onClick={() => tick(i)}><span class="box" aria-hidden="true">{i.inBasket ? "✓" : ""}</span></button>
        <button class="check" data-edit={i.name} onClick={() => onEdit(i)}>
          <span class={`emoji ${catClass(i.cat)}`} aria-hidden="true"><Emoji e={i.icon} /></span><span class="lbl">{i.name}<small class="size">{[!onBuy && buyCount(i) ? `Buy ${buyCount(i)}` : "", i.barcode && sizes[i.barcode], !onPrice && priceText(i)].filter(Boolean).join(" · ")}</small><span class="vh">, tap to edit</span></span>
        </button>
        {onPrice && (pricing === i.id
          ? <div class="price-edit">{/* focus on every mount: ticking moves the row into the basket, which remounts it (and blurs the old box, hence the delayed blur check) */}
              <input value={text} inputMode="decimal" maxLength={10} placeholder="e.g. 45.50" ref={(el) => { if (el && document.activeElement !== el) el.focus(); }} aria-label={`Price of ${i.name} in pesos`}
                aria-invalid={bad} aria-describedby={bad ? `pe-${i.id}` : undefined}
                onInput={(e) => { setText((e.target as HTMLInputElement).value); setBad(false); }}
                onKeyDown={(e) => { if (e.key === "Enter") savePrice(i); if (e.key === "Escape") close(); }}
                onBlur={() => setTimeout(() => { if (!closed.current && !bad && !document.activeElement?.closest(".price-edit")) savePrice(i); })} />
              <button class="link" onMouseDown={(e) => e.preventDefault()} onClick={close}>Skip</button>
              {bad && <small id={`pe-${i.id}`} class="hint" role="alert">Use numbers like 45 or 45.50.</small>}
            </div>
          : <button class={i.price ? "chip" : "chip chip-add"} onClick={() => openPrice(i)} aria-label={i.price ? `Price of ${i.name}: ${priceText(i)}. Change` : `Add price for ${i.name}`}>{i.price ? priceText(i) : <><span aria-hidden="true">₱ </span>Add price</>}</button>)}
        {onBuy && (
          <div class="stepper" role="group" aria-label={`How many ${i.name} to buy`}>
            <button onClick={() => buy(k - 1)} disabled={k <= 1} aria-label={`One less ${i.name}`}>−</button>
            <output aria-live="polite">{k}</output>
            <button onClick={() => buy(k + 1)} aria-label={`One more ${i.name}`}>+</button>
          </div>
        )}
      </div></Swipe>
    );
  };
  return (
    <>
      <p class="count">{toBuy.length} to buy</p>
      {sum(toBuy) > 0 && <p class="total" role="status">About {peso(sum(toBuy))} for {toBuy.length - unpriced} {toBuy.length - unpriced === 1 ? "item" : "items"}{unpriced > 0 && ` · ${unpriced} without a price`}</p>}
      {toBuy.length > 0 && onScanToTick && <button class="big outline" onClick={onScanToTick}>Scan to tick items</button>}
      {toBuy.length
        ? CATS.filter((c) => toBuy.some((i) => i.cat === c)).map((c) => <><div class="group-h">{c}</div>{toBuy.filter((i) => i.cat === c).map(row)}</>)
        : <div class="empty">{n ? <><b>Everything is in your basket</b>Put it away when you get home.</> : <><b>Nothing to buy yet</b>Before shopping, check what you have left.{onCheck && <button class="big" onClick={onCheck}>Check stock</button>}</>}</div>}
      {n > 0 && (
        <div class="basket">
          <div class="group-h">In my basket ({n}){sum(got) > 0 && ` · ${peso(sum(got))}`}</div>
          <p class="hint">Ticked by mistake? Tap it to put it back on the list.</p>
          {got.map(row)}
          <button class="big" onClick={() => onPutAway(got)}>Put {n} {n === 1 ? "item" : "items"} away</button>
        </div>
      )}
    </>
  );
}
