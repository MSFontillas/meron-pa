import { CATS, catClass, lineCost, peso, priceAge, toBuy as buyCount, type Item } from "../data/types";
import { Swipe } from "./Swipe";

interface Props { items: Item[]; sizes: Record<string, string>; onRemove: (i: Item) => void; onEdit: (i: Item) => void; onCheck?: () => void; onTick: (i: Item, v: boolean) => void; onPutAway: (b: Item[]) => void }

export function List({ items, sizes, onRemove, onEdit, onTick, onPutAway, onCheck }: Props) {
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
  // The box ticks the item into the basket; the rest of the row opens the editor.
  const row = (i: Item) => (
    <Swipe key={i.id} onRight={() => onRemove(i)} rightLabel="Remove ✕"><div class={i.inBasket ? "check-row got" : "check-row"}>
      <button class="tick" role="checkbox" aria-checked={i.inBasket} aria-label={i.name} data-item={i.name} onClick={() => onTick(i, !i.inBasket)}><span class="box" aria-hidden="true">{i.inBasket ? "✓" : ""}</span></button>
      <button class="check" data-edit={i.name} onClick={() => onEdit(i)}>
        <span class={`emoji ${catClass(i.cat)}`} aria-hidden="true">{i.icon}</span><span class="lbl">{i.name}<small class="size">{[buyCount(i) ? `Buy ${buyCount(i)}` : "", i.barcode && sizes[i.barcode], priceText(i)].filter(Boolean).join(" · ")}</small><span class="vh">, tap to edit</span></span>
      </button>
    </div></Swipe>
  );
  return (
    <>
      <p class="count">{toBuy.length} to buy</p>
      {sum(toBuy) > 0 && <p class="total" role="status">About {peso(sum(toBuy))} for {toBuy.length - unpriced} {toBuy.length - unpriced === 1 ? "item" : "items"}{unpriced > 0 && ` · ${unpriced} without a price`}</p>}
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
