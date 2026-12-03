// avoid-ai-design-ignore-file: I2 -- emoji here are keys for the bundled Fluent product pictures, not UI icons
import { useRef, useState } from "preact/hooks";
import { EMOJI } from "../icons/data";
import { Emoji } from "../icons/Icon";

// Short names for screen readers; an icon missing here is read as the emoji itself.
const LABEL: Record<string, string> = {
  "🍽": "Plate", "🧺": "Basket", "🧴": "Bottle", "🧽": "Sponge", "🍼": "Baby bottle", "📦": "Box", "🪥": "Toothbrush", "🧼": "Soap",
  "🧻": "Tissue roll", "🧪": "Test tube", "🗑": "Trash", "🍚": "Rice", "🍜": "Noodles", "🥚": "Egg", "🥛": "Milk", "☕": "Coffee",
  "🍵": "Tea", "🥫": "Canned food", "🫙": "Jar", "🫗": "Liquid", "🧂": "Salt", "🍞": "Bread", "🍪": "Cookie", "🥤": "Soft drink",
  "🍗": "Chicken", "🐟": "Fish", "🥬": "Greens", "🍌": "Banana", "🍟": "Fries", "🍦": "Ice cream", "🍫": "Chocolate",
  "🍬": "Candy", "🧀": "Cheese", "🍰": "Cake", "🥜": "Peanuts", "🍺": "Beer", "🍷": "Wine", "🥣": "Bowl", "🧃": "Juice box",
};
const ICONS = Object.keys(EMOJI);

/** Shows the current icon; the button opens a grid of every bundled icon. */
export function IconPicker({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const [open, setOpen] = useState(false);
  const cur = value.replace(/️/g, "");
  const [at, setAt] = useState(-1); // the option holding the one Tab stop; -1 = the chosen one (or the first)
  const btn = useRef<HTMLButtonElement>(null);
  const stop = at >= 0 ? at : Math.max(0, ICONS.indexOf(cur));
  // A radio group is one Tab stop: arrows move through the grid (Up/Down by a whole row), Home/End jump, Enter/Space picks.
  const key = (e: KeyboardEvent, i: number) => {
    const bs = [...(e.currentTarget as HTMLElement).parentElement!.children] as HTMLElement[];
    const cols = bs.filter((b) => b.offsetTop === bs[0].offsetTop).length;
    const j = ({ ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: bs.length - 1 } as Record<string, number>)[e.key];
    if (j === undefined) return;
    e.preventDefault(); bs[Math.max(0, Math.min(bs.length - 1, j))].focus();
  };
  return (
    <div class="field">
      <span class="lbl">Icon</span>
      <button type="button" class="icon-btn" ref={btn} aria-expanded={open} aria-controls="ip-grid" onClick={() => setOpen(!open)}>
        <span class="pic" aria-hidden="true"><Emoji e={value} /></span>Change icon
      </button>
      {open && <div id="ip-grid" class="icon-grid" role="radiogroup" aria-label="Icon">
        {ICONS.map((k, i) => (
          <button type="button" key={k} class="icon-opt" role="radio" aria-checked={k === cur} aria-label={LABEL[k] ?? k} tabIndex={i === stop ? 0 : -1}
            onFocus={() => setAt(i)} onKeyDown={(e) => key(e, i)} onClick={() => { onPick(k); setOpen(false); setAt(-1); btn.current?.focus(); }}>
            <Emoji e={k} />
          </button>
        ))}
      </div>}
    </div>
  );
}
