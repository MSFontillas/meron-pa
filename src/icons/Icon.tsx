import { EMOJI, UI } from "./data";

// Product icons are stored as emoji; draw the bundled picture so every phone shows the same one (the emoji is the fallback).
export function Emoji({ e }: { e: string }) {
  const s = EMOJI[e.replace(/️/g, "")];
  return s ? <span class="ico" data-icon={e} dangerouslySetInnerHTML={{ __html: s }} /> : <>{e}</>;
}

/** Button and tab icons; they take the text colour. */
export function UiIcon({ n }: { n: keyof typeof UI }) {
  return <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: UI[n] }} />;
}
