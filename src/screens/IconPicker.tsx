import { useState } from "preact/hooks";
import { EMOJI } from "../icons/data";
import { Emoji } from "../icons/Icon";

// Short names for screen readers; an icon missing here is read as the emoji itself.
const LABEL: Record<string, string> = {
  "🍽": "Plate", "🧺": "Basket", "🧴": "Bottle", "🧽": "Sponge", "🍼": "Baby bottle", "📦": "Box", "🪥": "Toothbrush", "🧼": "Soap",
  "🧻": "Tissue roll", "🧪": "Test tube", "🗑": "Trash", "🍚": "Rice", "🍜": "Noodles", "🥚": "Egg", "🥛": "Milk", "☕": "Coffee",
  "🍵": "Tea", "🥫": "Canned food", "🫙": "Jar", "🫗": "Liquid", "🧂": "Salt", "🍞": "Bread", "🍪": "Cookie", "🥤": "Soft drink",
  "🍗": "Chicken", "🐟": "Fish", "🥬": "Greens", "🍌": "Banana", "✏": "Pencil", "🍟": "Fries", "🍦": "Ice cream", "🍫": "Chocolate",
  "🍬": "Candy", "🧀": "Cheese", "🍰": "Cake", "🥜": "Peanuts", "🍺": "Beer", "🍷": "Wine", "🥣": "Bowl", "🧃": "Juice box",
};
const ICONS = Object.keys(EMOJI).filter((k) => k !== "✏"); // the pencil is a screen decoration, not a product

/** Shows the current icon; the button opens a grid of every bundled icon. */
export function IconPicker({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const [open, setOpen] = useState(false);
  const cur = value.replace(/️/g, "");
  return (
    <div class="field">
      <span class="lbl">Icon</span>
      <button type="button" class="icon-btn" aria-expanded={open} aria-controls="ip-grid" onClick={() => setOpen(!open)}>
        <span class="pic" aria-hidden="true"><Emoji e={value} /></span>Change icon
      </button>
      {open && <div id="ip-grid" class="icon-grid" role="radiogroup" aria-label="Icon">
        {ICONS.map((k) => (
          <button type="button" key={k} class="icon-opt" role="radio" aria-checked={k === cur} aria-label={LABEL[k] ?? k} onClick={() => { onPick(k); setOpen(false); }}>
            <Emoji e={k} />
          </button>
        ))}
      </div>}
    </div>
  );
}
