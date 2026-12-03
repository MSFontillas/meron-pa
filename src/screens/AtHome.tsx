import { useState } from "preact/hooks";
import { CATS, catClass, type Item } from "../data/types";
import { editTipSeen, seeEditTip } from "../data/prefs";
import { Swipe } from "./Swipe";
import { Emoji, UiIcon } from "../icons/Icon";

interface Props { items: Item[]; sizes: Record<string, string>; onInc: (i: Item) => void; onDec: (i: Item) => void; onOut: (i: Item) => void; onDelete: (i: Item) => void; onEdit: (i: Item) => void; onAdd?: () => void; onCheck?: () => void; tip?: boolean }

/** Search box for long screens: filters rows by name. Returns the lower-cased query only while it shows. */
export function useFind(count: number) {
  const [q, setQ] = useState("");
  const on = count > 12;
  const box = on && (
    <div class="find">
      <input type="search" autocomplete="off" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} placeholder="Find an item…" aria-label="Find an item" maxLength={40} />
      {q && <button class="find-x" aria-label="Clear search" onClick={() => setQ("")}><UiIcon n="x" /></button>}
    </div>
  );
  return { box, q: on ? q.trim().toLowerCase() : "" };
}

/** One-time tip above the first row; gone after the first edit or its close button. */
export function useEditTip(show?: boolean) {
  const [on, setOn] = useState(() => !!show && !editTipSeen());
  const hide = () => { if (on) { seeEditTip(); setOn(false); } };
  const tip = on && <p class="tip">Tap a name to edit it<button class="tip-x" aria-label="Hide tip" onClick={hide}><UiIcon n="x" /></button></p>;
  return { tip, hide };
}

export function AtHome({ items, sizes, onInc, onDec, onOut, onDelete, onEdit, onAdd, onCheck, tip: showTip }: Props) {
  const home = items.filter((i) => i.qty > 0);
  const find = useFind(home.length), { tip, hide } = useEditTip(showTip);
  const shown = find.q ? home.filter((i) => i.name.toLowerCase().includes(find.q)) : home;
  return (
    <>
      {onCheck && <button class="big home-check" onClick={onCheck}>Check stock before shopping</button>}
      <p class="count">{home.length} {home.length === 1 ? "item" : "items"} at home</p>
      {find.box}
      {home.length === 0 && <div class="empty"><b>Nothing here yet</b>Scan something, or add it by hand. Got a share QR from someone at home? Point the Scan camera at it.</div>}
      {home.length > 0 && shown.length === 0 && <div class="empty"><b>No items match</b></div>}
      {shown.length > 0 && tip}
      {CATS.filter((c) => shown.some((i) => i.cat === c)).map((c) => (
        <>
          <h2 class="group-h">{c}</h2>
          <div class="group">{shown.filter((i) => i.cat === c).map((i) => (
            <Swipe key={i.id} onRight={() => onOut(i)} rightLabel={<><UiIcon n="list" /> Ran out</>} onLeft={() => onDelete(i)} leftLabel={<><UiIcon n="trash" /> Delete</>}>
            <div class="item" data-item={i.name}>
              <span class={`pic ${catClass(i.cat)}`} aria-hidden="true"><Emoji e={i.icon} /></span>
              <div class="item-main">
                <button class="item-name" onClick={() => { hide(); onEdit(i); }}>{i.name}</button>
                <small class="size">{[i.unit, i.barcode && sizes[i.barcode]].filter(Boolean).join(" · ")}</small>
              </div>
              <div class="stepper">
                <button onClick={() => onDec(i)} aria-label={`One less ${i.name}`}>−</button>
                <output aria-label={`${i.qty} at home`} aria-live="polite">{i.qty}</output>
                <button onClick={() => onInc(i)} aria-label={`One more ${i.name}`}>+</button>
              </div>
            </div>
            </Swipe>
          ))}</div>
        </>
      ))}
      {onAdd && <button class="link" onClick={onAdd}>Add something by hand</button>}
    </>
  );
}
