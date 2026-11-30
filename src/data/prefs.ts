// "Ask for price" is one setting for the whole phone: on Scan it asks after each scan, on the List after each tick.
const ASK_KEY = "askPrice";
export const savedAsk = (): boolean => { try { return localStorage.getItem(ASK_KEY) === "1"; } catch { return false; } };
export const saveAsk = (v: boolean) => { try { localStorage.setItem(ASK_KEY, v ? "1" : "0"); } catch { /* not remembered */ } };
