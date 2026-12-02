import { useState } from "preact/hooks";
import { useDialog } from "./useDialog";
import { ASK_LABEL, savedAsk, saveAsk, savedSize, saveSize, type Size } from "../data/prefs";
import { setTheme, themeChoice, type Theme } from "../theme";

const THEMES: [Theme, string][] = [["auto", "Match phone"], ["light", "Light"], ["dark", "Dark"]];
const SIZES: [Size, string][] = [["l", "Larger"], ["", "Standard"], ["s", "Smaller"], ["xs", "Smallest"]];

function Radios<T extends string>({ label, name, opts, value, onPick }: { label: string; name: string; opts: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <fieldset class="opts"><legend>{label}</legend>
      {opts.map(([v, t]) => <label class="ask" key={v}><input type="radio" name={name} checked={value === v} onChange={() => onPick(v)} /> {t}</label>)}
    </fieldset>
  );
}

export function SettingsSheet({ onClose, onDemo }: { onClose: () => void; onDemo: () => void }) {
  const dlg = useDialog(onClose);
  const [theme, setT] = useState(themeChoice);
  const [size, setS] = useState(savedSize);
  const [ask, setA] = useState(savedAsk);
  return (
    <div class="sheet-bg" role="dialog" aria-modal="true" aria-labelledby="set-h" tabIndex={-1} ref={dlg.ref as never} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet">
        <h2 id="set-h">Settings</h2>
        <Radios label="Colors" name="theme" opts={THEMES} value={theme} onPick={(v) => { setTheme(v); setT(v); }} />
        <Radios label="Display size" name="size" opts={SIZES} value={size} onPick={(v) => { saveSize(v); setS(v); }} />
        <p class="hint">Larger is easier to read; smaller fits more items. Switch back anytime.</p>
        <label class="ask"><input type="checkbox" checked={ask} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; saveAsk(v); setA(v); }} /> {ASK_LABEL}</label>
        <button class="big outline" onClick={onDemo}>Show the practice demo again</button>
        <p class="meta">About: product data from <a href="https://github.com/MSFontillas/meron-pa/blob/main/data/README.md" target="_blank" rel="noopener noreferrer">Open Food Facts contributors (ODbL) and Meron Pa?</a></p>
        <button class="big" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
