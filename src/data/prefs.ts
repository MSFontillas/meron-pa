// "Ask for price" is one setting for the whole phone: on Scan it asks after each scan, on the List after each tick.
const ASK_KEY = "askPrice";
export const ASK_LABEL = "Ask for price when scanning or ticking"; // one setting drives both the scan card and the List tick
export const savedAsk = (): boolean => { try { return localStorage.getItem(ASK_KEY) === "1"; } catch { return false; } };
export const saveAsk = (v: boolean) => {
  try { localStorage.setItem(ASK_KEY, v ? "1" : "0"); } catch { /* not remembered */ }
  dispatchEvent(new Event("askchange")); // the Scan screen can be open behind Settings
};

// Display size: "" is Standard (100%); "l" 110%; "s" 90%; "xs" 80%. Set on <html> so CSS scales the whole app.
export type Size = "" | "l" | "s" | "xs";
const SIZE_KEY = "displaySize";
export const savedSize = (): Size => { try { const v = localStorage.getItem(SIZE_KEY); return v === "l" || v === "s" || v === "xs" ? v : ""; } catch { return ""; } };
export const applySize = (v: Size) => { if (v) document.documentElement.dataset.size = v; else delete document.documentElement.dataset.size; };
export const saveSize = (v: Size) => { applySize(v); try { v ? localStorage.setItem(SIZE_KEY, v) : localStorage.removeItem(SIZE_KEY); } catch { /* not remembered */ } };

// Where scans go: At Home, the shopping List, or ticked straight into the Basket.
export type Where = "home" | "list" | "basket";
const MODE_KEY = "scanMode";
export const savedScanMode = (): Where => { try { const m = localStorage.getItem(MODE_KEY); return m === "list" || m === "basket" ? m : "home"; } catch { return "home"; } };
export const saveScanMode = (w: Where) => { try { localStorage.setItem(MODE_KEY, w); } catch { /* not remembered */ } };

// The "Tap a name to edit it" tip shows until the first edit or until it is closed.
const TIP_KEY = "editTipSeen";
export const editTipSeen = (): boolean => { try { return localStorage.getItem(TIP_KEY) === "1"; } catch { return true; } };
export const seeEditTip = () => { try { localStorage.setItem(TIP_KEY, "1"); } catch { /* shows again next time */ } };
