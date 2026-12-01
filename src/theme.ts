import { applySize, savedSize } from "./data/prefs";

const KEY = "theme";
const dark = () => document.documentElement.dataset.theme === "dark"
  || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);

function paint() {
  // Status bar and bottom bar follow the page colour instead of the old green.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark() ? "#130A1F" : "#EAF5FF"));
}

export function initTheme() {
  try { const t = localStorage.getItem(KEY); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch { /* private mode */ }
  applySize(savedSize()); // same early moment: no flash of the wrong size
  paint();
}

export type Theme = "auto" | "light" | "dark";
export const themeChoice = (): Theme => { const t = document.documentElement.dataset.theme; return t === "light" || t === "dark" ? t : "auto"; };
export function setTheme(t: Theme) {
  if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  try { t === "auto" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, t); } catch { /* not remembered */ }
  paint();
}
