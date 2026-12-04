import { useState } from "preact/hooks";

import { useDialog } from "./useDialog";
import { CATS, parsePeso, pesoInput, pickIcon, tidySize, type Cat, type Item } from "../data/types";
import { IconPicker } from "./IconPicker";

export interface EditValues { name: string; cat: Cat; qty: number; unit: string; want: number; buy: number; price: string; icon: string; iconChosen: boolean }

export function EditSheet({ item, listMode, onSave, onRemove, onClose }: {
  item: Item | null; listMode?: boolean; onSave: (v: EditValues) => void; onRemove?: () => void; onClose: () => void;
}) {
  const [start] = useState<EditValues>({ name: item?.name ?? "", cat: item?.cat ?? "Food & drinks", qty: item?.qty ?? 1, unit: item?.unit ?? "", want: item?.want ?? 0, buy: item?.buy ?? 0, price: item?.price ? pesoInput(item.price) : "", icon: item?.icon ?? "", iconChosen: false });
  const [v, setV] = useState(start);
  const [badPrice, setBadPrice] = useState(false);
  const [asking, setAsking] = useState(false); // "Discard changes?" is showing
  const set = (k: keyof EditValues) => (e: Event) => {
    const t = e.target as HTMLInputElement;
    setV({ ...v, [k]: k === "qty" || k === "want" || k === "buy" ? Number(t.value) : t.value });
    if (k === "price") setBadPrice(false);
  };
  // A stray backdrop tap or Escape must not throw away what was typed.
  const keep = () => { setAsking(false); dlg.ref.current?.focus(); };
  const leave = () => asking ? keep() : JSON.stringify(v) === JSON.stringify(start) ? onClose() : setAsking(true);
  const dlg = useDialog(leave);
  const save = (e: Event) => {
    e.preventDefault(); if (!v.name.trim()) return;
    if (v.price.trim() && parsePeso(v.price.trim()) === null) { setBadPrice(true); document.getElementById("f-price")?.focus(); return; }
    onSave(v);
  };
  return (
    <div class="sheet-bg" role="dialog" aria-modal="true" aria-labelledby="sheet-h" tabIndex={-1} ref={dlg.ref as never} onClick={(e) => e.target === e.currentTarget && leave()}>
      <form class="sheet" onSubmit={save}>
        <h2 id="sheet-h">{listMode ? "Edit list item" : item ? "Edit item" : "Add item"}</h2>
        <div class="field"><label for="f-name">Name</label><input autocomplete="off" id="f-name" value={v.name} onInput={set("name")} maxLength={40} required autoFocus={!item} /></div>
        <div class="field"><label for="f-cat">Kind</label>
          <select id="f-cat" value={v.cat} onChange={set("cat")}>{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
        <IconPicker value={v.iconChosen || item ? v.icon : pickIcon(v.name, v.cat)} onPick={(icon) => setV({ ...v, icon, iconChosen: true })} />
        {listMode && <div class="field"><label for="f-buy">How many to buy</label>
          <input autocomplete="off" id="f-buy" type="number" min={1} max={999} inputMode="numeric" value={v.buy || ""} onInput={set("buy")} placeholder="e.g. 6" aria-describedby="f-buy-hint" />
          <small id="f-buy-hint" class="hint">Leave empty to let the app work it out from your usual amount.</small></div>}
        <div class="field"><label for="f-unit">Size (optional)</label>
          <input autocomplete="off" spellcheck={false} id="f-unit" value={v.unit} onInput={set("unit")} onBlur={() => setV({ ...v, unit: tidySize(v.unit) })} maxLength={12} placeholder="e.g. 500 g" aria-describedby="f-unit-hint" />
          <small id="f-unit-hint" class="hint">Amount in each: 500 g, 250 ml, 10 sachets.</small></div>
        {!listMode && <div class="field"><label for="f-qty">How many at home?</label><input autocomplete="off" id="f-qty" type="number" min={0} max={999} inputMode="numeric" value={v.qty} onInput={set("qty")} /></div>}
        <div class="field"><label for="f-price">Price (₱, optional)</label>
          <input autocomplete="off" id="f-price" value={v.price} onInput={set("price")} inputMode="decimal" placeholder="e.g. 45.50" maxLength={10} aria-invalid={badPrice} aria-describedby={badPrice ? "f-price-err" : undefined} />
          {badPrice && <small id="f-price-err" class="hint" role="alert">That doesn't look like a price. Use numbers like 45 or 45.50.</small>}</div>
        {!listMode && <div class="field"><label for="f-want">Usually keep (optional)</label>
          <input autocomplete="off" id="f-want" type="number" min={0} max={999} inputMode="numeric" value={v.want || ""} onInput={set("want")} placeholder="e.g. 12" aria-describedby="f-want-hint" />
          <small id="f-want-hint" class="hint">Your shopping list will say how many to buy.</small></div>}
        {onRemove && <button type="button" class="big danger" onClick={onRemove}>{listMode ? "Remove from list" : "Delete this item"}</button>}
        {asking
          ? <div class="discard"><p role="alert">Discard changes?</p>
              <div class="two"><button type="button" class="big outline" ref={(el) => { if (el && !el.parentElement!.contains(document.activeElement)) el.focus(); }} onClick={keep}>Keep editing</button>
                <button type="button" class="big danger" onClick={onClose}>Discard</button></div></div>
          : <div class="two"><button type="button" class="big outline" onClick={onClose}>Cancel</button><button class="big" type="submit">Save</button></div>}
      </form>
    </div>
  );
}

export function JoinSheet({ myCount, onJoin, onCancel }: { myCount: number; onJoin: (bring: boolean) => void; onCancel: () => void }) {
  const dlg = useDialog(onCancel);
  return (
    <div class="sheet-bg">{/* no backdrop close: joining is a deliberate choice */}
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="join-h" tabIndex={-1} ref={dlg.ref as never}>
        <h2 id="join-h">Join this shared list?</h2>
        <p class="hint">You'll see and change the same list as the person who sent the link.</p>
        {myCount > 0
          ? <><button class="big" onClick={() => onJoin(true)}>Join and bring my {myCount} {myCount === 1 ? "item" : "items"}</button>
              <button class="big outline" onClick={() => onJoin(false)}>Join without my items</button></>
          : <button class="big" onClick={() => onJoin(false)}>Join</button>}
        <button class="big outline" onClick={onCancel}>Not now</button>
      </div>
    </div>
  );
}
