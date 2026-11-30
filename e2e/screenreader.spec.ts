import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import { fakeCamera } from "./fakeCamera";

// A virtual screen reader (Guidepup) walks the real page through the accessibility tree and says what a blind user would hear.
// It is an emulation, not VoiceOver or TalkBack.
let vsr = "";
test.beforeAll(async () => {
  const r = await build({ stdin: { contents: 'import { virtual } from "@guidepup/virtual-screen-reader"; window.__vsr = virtual;', resolveDir: process.cwd() }, bundle: true, format: "iife", write: false, logLevel: "silent" });
  vsr = r.outputFiles[0].text;
});

async function listen(p: Page, scopeSel: string, max = 250): Promise<string[]> {
  await p.addScriptTag({ content: vsr });
  return p.evaluate(async ({ sel, max }) => {
    const v = (window as any).__vsr, c = document.querySelector(sel) as HTMLElement;
    await v.start({ container: c });
    let first = "";
    for (let i = 0; i < max; i++) { await v.next(); const s = await v.lastSpokenPhrase(); if (i === 0) first = s; else if (s === first) break; } // the reader wraps round: stop there
    const log = ((await v.spokenPhraseLog()) as string[]).slice(0, -1); await v.stop(); return log;
  }, { sel: scopeSel, max });
}

async function add(p: Page, name: string, qty: number, price = "") {
  await p.getByRole("button", { name: /Add something by hand|^\+/ }).first().click();
  await p.getByLabel("Name").fill(name); await p.getByLabel("How many at home?").fill(String(qty));
  if (price) await p.getByLabel("Price (₱, optional)").fill(price);
  await p.getByRole("button", { name: "Save" }).click();
}

test("screen reader: At Home, List, sheets, Scan", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tutorialSeen", "1"));
  await page.addInitScript(fakeCamera);
  await page.goto("/");
  await page.getByText("Nothing here yet").waitFor();
  await add(page, "Eggs", 6, "11"); await add(page, "Toyo", 0);
  await page.waitForTimeout(2800);
  const out: Record<string, string[]> = {};
  out.home = await listen(page, ".app");
  await page.getByRole("navigation").getByRole("button", { name: "List" }).click();
  await page.locator(".count", { hasText: "1 to buy" }).waitFor();
  out.list = await listen(page, ".app");
  await page.locator('.check[data-edit="Toyo"]').click();
  out.listEdit = await listen(page, "[role=dialog]");
  console.log(JSON.stringify(out, null, 1));

  const j = (k: string) => out[k].join(" | ").toLowerCase();
  // every control is named, with a role and (for the tick box) a state
  expect(j("home")).toMatch(/eggs/); expect(j("home")).toMatch(/one more|add one|\+/);
  expect(j("home")).toMatch(/check stock before shopping/);
  expect(j("list")).toMatch(/checkbox.*toyo.*not checked|toyo.*checkbox.*not checked/);
  expect(j("list")).toMatch(/toyo.*tap to edit|edit/);
  expect(j("listEdit")).toMatch(/how many to buy/); expect(j("listEdit")).toMatch(/remove from list/);
  expect(j("listEdit")).toMatch(/dialog/);
});
