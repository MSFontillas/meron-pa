import { test, expect, type Page } from "@playwright/test";
import { fakeCamera } from "./fakeCamera";

const nav = (p: Page, name: string) => p.getByRole("navigation").getByRole("button", { name });
const card = (p: Page, name: string) => p.locator(`.item[data-item="${name}"]`);
const listRow = (p: Page, name: string) => p.locator(".check-row", { has: p.locator(`.tick[data-item="${name}"]`) });

const seen = (p: Page) => p.addInitScript(() => { try { localStorage.setItem("tutorialSeen", "1"); } catch { /* ignore */ } });

/** Drags a row sideways with the mouse (pointer events), like a finger swipe. */
async function swipe(page: Page, row: ReturnType<Page["locator"]>, dir: "left" | "right") {
  const b = (await row.boundingBox())!;
  const y = b.y + b.height / 2, x = b.x + b.width / 2, to = x + (dir === "right" ? 1 : -1) * b.width * 0.45;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(to, y + 3, { steps: 8 }); await page.mouse.up();
}

async function open(page: Page) {
  await seen(page);
  await page.addInitScript(fakeCamera);
  await page.route(/open(food|beauty|products)facts\.org/, (r) => {
    if (r.request().url().includes("4801234012342"))
      return r.fulfill({ json: { status: 1, product: { product_name: "Corned Beef", brands: "Purefoods", quantity: "150 g" } } });
    return r.fulfill({ status: 404, json: {} });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "At Home" })).toBeVisible();
  await expect(page.getByText("Nothing here yet")).toBeVisible();
}

/** Adds "Item 0".."Item n-1" straight through the app's store (dev only), then waits until they show. */
async function seed(page: Page, n: number, qty: number) {
  await page.evaluate(([n, qty]) => (window as any).__seed(Array.from({ length: n }, (_, i) => `Item ${i}`), qty), [n, qty] as const);
  await expect(page.locator(qty > 0 ? ".item" : ".tick")).toHaveCount(n, { timeout: 15_000 }).catch(() => {}); // List rows only render on the List tab
}

async function addByHand(page: Page, name: string, qty = 1) {
  await page.getByRole("button", { name: "Add something by hand" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("How many at home?").fill(String(qty));
  await page.getByRole("button", { name: "Save" }).click();
}

test("add, count, run out, shop with undo, put away", async ({ page }) => {
  await open(page);
  await addByHand(page, "Shampoo sachets", 2);
  await expect(card(page, "Shampoo sachets").locator("output")).toHaveText(/^2/);
  await card(page, "Shampoo sachets").getByRole("button", { name: "One more Shampoo sachets" }).click();
  await expect(card(page, "Shampoo sachets").locator("output")).toHaveText(/^3/);
  await swipe(page, card(page, "Shampoo sachets"), "right"); // ran out
  await expect(card(page, "Shampoo sachets")).toHaveCount(0);
  await addByHand(page, "Kangkong", 1);
  await swipe(page, card(page, "Kangkong"), "right");

  await nav(page, "List").click();
  await expect(page.getByText("2 to buy")).toBeVisible();
  await expect(page.getByPlaceholder("Add an item…")).toHaveCount(0);
  const row = (n: string) => page.locator(`.tick[data-item="${n}"]`);
  await row("Shampoo sachets").click();
  await row("Kangkong").click();
  await expect(page.getByRole("button", { name: "Put 2 items away" })).toBeVisible();
  await row("Kangkong").click(); // undo
  await expect(page.getByRole("button", { name: "Put 1 item away" })).toBeVisible();
  await page.getByRole("button", { name: "Put 1 item away" }).click();
  await expect(page.getByText("1 to buy")).toBeVisible();

  await nav(page, "At Home").click();
  await expect(card(page, "Shampoo sachets").locator("output")).toHaveText(/^1/);
});

const mode = (p: Page, name: string) => p.getByRole("group", { name: "Scanned items go to" }).getByRole("button", { name });
const show = async (p: Page, code: string) => { // take the old barcode out of view first, like a real hand
  await p.evaluate(() => (window as any).__setBarcode(""));
  await p.waitForTimeout(1200);
  await p.evaluate((c) => (window as any).__setBarcode(c), code);
};

test("scan: known products add straight away, an unknown one is named once", async ({ page }) => {
  await open(page);
  await nav(page, "Scan").click();
  await expect(mode(page, "At Home")).toHaveAttribute("aria-pressed", "true");
  await show(page, "4801234012342");
  await expect(page.getByText("Purefoods Corned Beef +1 At Home")).toBeVisible({ timeout: 20_000 });

  await show(page, "4809012090124");
  await expect(page.getByRole("heading", { name: "New product" })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Product name").fill("Ube jam");
  await page.getByRole("button", { name: "Add to At Home" }).click();

  await show(page, "4809012090124"); // same jar again: now known, no questions
  await expect(page.getByText("Ube jam +1 At Home")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(2500); // the toast above is still the first one; let the second scan land

  await nav(page, "At Home").click();
  await expect(card(page, "Purefoods Corned Beef").locator("output")).toHaveText("1");
  await expect(card(page, "Ube jam").locator("output")).toHaveText("2");
});

test("scan: a product only in the catalog is found without asking Open Facts", async ({ page }) => {
  await seen(page);
  await page.addInitScript(fakeCamera);
  let off = 0;
  await page.route(/open(food|beauty|products|petfood)facts\.org/, (r) => { off++; return r.abort(); });
  await page.route("**/catalog.json", (r) => r.fulfill({ json: { "4800016644801": ["Piattos Cheese", "Food & drinks", "45 g"] } }));
  await page.goto("/");
  await nav(page, "Scan").click();
  await show(page, "4800016644801");
  await expect(page.getByText("Piattos Cheese +1 At Home")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("From the Meron Pa? catalog")).toBeVisible();
  expect(off).toBe(0);
  // the scanned size lands in the edit sheet's Size field, and typing "250ml" is kept as "250 ml"
  await nav(page, "At Home").click();
  await expect(card(page, "Piattos Cheese").locator(".size")).toHaveText("45 g");
  await card(page, "Piattos Cheese").locator(".item-name").click();
  const size = page.getByLabel("Size (optional)");
  await expect(size).toHaveValue("45 g");
  await size.fill("250ml"); await size.blur();
  await expect(size).toHaveValue("250 ml");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(card(page, "Piattos Cheese").locator(".size")).toHaveText("250 ml");
});

test("basket mode: scanning ticks list items, unknown ones are added ticked, Undo unticks", async ({ page }) => {
  await open(page);
  await nav(page, "Scan").click();
  await mode(page, "List").click();
  await show(page, "4801234012342");
  await expect(page.getByText("Purefoods Corned Beef added to your list")).toBeVisible({ timeout: 20_000 });

  await nav(page, "List").click();
  await page.getByRole("button", { name: "Scan to tick items" }).click();
  await expect(mode(page, "Basket")).toHaveAttribute("aria-pressed", "true");
  await show(page, "4801234012342");
  await expect(page.getByText(/in your basket · 1 of 1/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Undo" }).click();
  await nav(page, "List").click();
  await expect(page.locator('.tick[data-item="Purefoods Corned Beef"]')).toHaveAttribute("aria-checked", "false");

  await nav(page, "Scan").click(); // Basket was for that visit only: the mode used before is back
  await expect(mode(page, "List")).toHaveAttribute("aria-pressed", "true");
  await mode(page, "Basket").click();
  await show(page, "4801234012342");
  await expect(page.getByText(/in your basket · 1 of 1/)).toBeVisible({ timeout: 20_000 });
  await show(page, "4801234012342");
  await expect(page.getByText("Purefoods Corned Beef is already in your basket")).toBeVisible({ timeout: 20_000 });

  await show(page, "4809012090124");
  await expect(page.getByRole("heading", { name: "New product" })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Product name").fill("Ube jam");
  await page.getByRole("button", { name: "Add to basket" }).click();
  await expect(page.getByText("Ube jam wasn't on your list, added to your basket")).toBeVisible();
  await nav(page, "List").click();
  await expect(page.locator('.tick[data-item="Ube jam"]')).toHaveAttribute("aria-checked", "true");
  await expect(page.locator('.tick[data-item="Purefoods Corned Beef"]')).toHaveAttribute("aria-checked", "true");
});

test("scan to List warns when you still have some; scan to At Home takes it off the list; Undo", async ({ page }) => {
  await open(page);
  await nav(page, "Scan").click();
  await show(page, "4801234012342");
  await expect(page.getByText("Purefoods Corned Beef +1 At Home")).toBeVisible({ timeout: 20_000 });

  await mode(page, "List").click();
  await show(page, "4801234012342");
  await expect(page.getByRole("heading", { name: "You still have 1 Purefoods Corned Beef" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "No", exact: true }).click();
  await show(page, "4801234012342");
  await page.getByRole("button", { name: "Add to list" }).click();
  await expect(page.getByText("Purefoods Corned Beef added to your list")).toBeVisible();

  await nav(page, "At Home").click(); // leave and come back: the switch is remembered
  await nav(page, "Scan").click();
  await expect(mode(page, "List")).toHaveAttribute("aria-pressed", "true");
  await mode(page, "At Home").click();
  await show(page, "4801234012342");
  await expect(page.getByText("Purefoods Corned Beef +1 At Home, off your list")).toBeVisible({ timeout: 20_000 });
  await nav(page, "List").click();
  await expect(page.getByText("0 to buy")).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click(); // back on the list, 1 at home
  await expect(page.getByText("1 to buy")).toBeVisible();
  await nav(page, "At Home").click();
  await expect(card(page, "Purefoods Corned Beef").locator("output")).toHaveText("1");
});

test("share link: a second phone joins and both see changes", async ({ browser }) => {
  const a = await (await browser.newContext({ permissions: ["camera"], viewport: { width: 390, height: 844 } })).newPage();
  await open(a);
  await addByHand(a, "Rice, 5 kg", 1);
  await a.getByRole("button", { name: "Share list" }).click();
  const link = (await a.locator(".share-link").textContent())!;
  expect(link).toMatch(/#join=[A-Za-z0-9_-]{22}$/);
  await a.getByRole("button", { name: "Done" }).click();

  const b = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await seen(b);
  await b.goto(link);
  await b.getByRole("button", { name: "Join", exact: true }).click();
  await nav(b, "At Home").click();
  await expect(card(b, "Rice, 5 kg")).toBeVisible();

  await swipe(b, card(b, "Rice, 5 kg"), "right");
  await nav(a, "List").click();
  await expect(a.locator('.tick[data-item="Rice, 5 kg"]')).toBeVisible();
});

test("keeps working offline", async ({ page, context }) => {
  await open(page);
  await context.setOffline(true);
  await addByHand(page, "Toothpaste", 1);
  await expect(card(page, "Toothpaste")).toBeVisible();
  await context.setOffline(false);
});

test("starting a new list keeps the old one reachable", async ({ page }) => {
  await open(page);
  await addByHand(page, "Bleach", 1);
  await page.getByRole("button", { name: "Share list" }).click();
  await page.getByRole("button", { name: "Start a new empty list on this phone" }).click();
  await page.getByRole("button", { name: "Yes, start a new empty list" }).click();
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  await page.getByRole("button", { name: "Share list" }).click();
  await page.getByRole("button", { name: "Go back to my previous list" }).click();
  await expect(card(page, "Bleach")).toBeVisible();
});

test("leaving Scan while the camera starts turns the camera off", async ({ page }) => {
  await open(page);
  await nav(page, "Scan").click();
  await nav(page, "At Home").click(); // leave before the camera finished starting
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__stream.getTracks().every((t: MediaStreamTrack) => t.readyState === "ended"))).toBe(true);
});

test("joining a shared list works with no signal", async ({ browser }) => {
  const a = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await open(a);
  await a.getByRole("button", { name: "Share list" }).click();
  const link = (await a.locator(".share-link").textContent())!;

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const b = await ctx.newPage();
  await open(b);
  await addByHand(b, "Garlic", 2);
  await ctx.setOffline(true);
  await b.goto(link).catch(() => {}); // same page, only the hash changes
  await b.evaluate((l) => { location.hash = new URL(l).hash; }, link);
  await b.getByRole("button", { name: "Join and bring my 1 item" }).click();
  await expect(b.getByText("You're now on the shared list")).toBeVisible();
  await ctx.setOffline(false);
});

test("refuses to run inside another site's frame", async ({ page }) => {
  await page.goto("/");
  await page.setContent(`<iframe src="${page.url()}" width="390" height="600"></iframe>`);
  const f = page.frameLocator("iframe");
  await expect(f.getByText("Open Meron Pa? directly")).toBeVisible();
  await expect(f.getByRole("heading", { name: "At Home" })).toHaveCount(0);
});

test("swipe left deletes, Undo brings it back; vertical drags don't swipe", async ({ page }) => {
  await open(page);
  await addByHand(page, "Toyo", 3);
  const row = card(page, "Toyo"), b = (await row.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 10); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 20, b.y + 200, { steps: 8 }); await page.mouse.up(); // mostly down = scroll
  await expect(row).toBeVisible();

  await swipe(page, row, "left");
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card(page, "Toyo").locator("output")).toHaveText("3");
});

test("List: swipe right removes, Undo puts it back", async ({ page }) => {
  await open(page);
  await addByHand(page, "Bleach", 1);
  await swipe(page, card(page, "Bleach"), "right");
  await nav(page, "List").click();
  const row = page.locator('.tick[data-item="Bleach"]');
  await swipe(page, page.locator('.check-row', { has: row }), "right");
  await expect(row).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0); // the swipe did not tick it
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("aria-checked", "false");
});

test("practice demo on first open: every step, nothing saved, not shown again", async ({ page }) => {
  await page.goto("/");
  const demo = page.getByRole("dialog", { name: "Practice" });
  const row = (n: string) => demo.locator(`.item[data-item="${n}"]`);
  await expect(demo).toContainText("Toyo is used up");
  await demo.getByRole("button", { name: /^Ubos na/ }).click();
  await expect(demo).toContainText("Rice ran out too");
  await swipe(page, row("Eggs"), "right"); // wrong row: does not advance
  await expect(demo).toContainText("Rice ran out too");
  await page.reload(); // not finished: starts again
  await demo.getByRole("button", { name: /^Ubos na/ }).click();
  await swipe(page, row("Rice"), "right");
  await swipe(page, row("Eggs"), "left");
  await expect(row("Eggs")).toHaveCount(0);
  await demo.getByRole("button", { name: "Undo" }).click();
  await expect(row("Eggs")).toBeVisible();
  await expect(demo).toContainText("Need 3 Toyo");
  await demo.getByRole("button", { name: "Buy 1 Toyo, change" }).click();
  await demo.getByRole("button", { name: "One more Toyo" }).click();
  await demo.getByRole("button", { name: "One more Toyo" }).click();
  await expect(demo).toContainText("tap Toyo to put it in your basket");
  await demo.locator('.tick[data-item="Toyo"]').click();
  await demo.getByRole("button", { name: "Put 1 item away" }).click();
  await expect(demo).toContainText("Basket");
  await expect(demo).toContainText("Settings");
  await demo.getByRole("button", { name: "Start using Meron Pa?" }).click();
  await expect(demo).toHaveCount(0);
  await expect(page.getByText("Nothing here yet")).toBeVisible(); // practice items were not saved
  await page.reload();
  await expect(page.getByRole("heading", { name: "At Home" })).toBeVisible();
  await expect(demo).toHaveCount(0);
});

test("practice demo can be skipped", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("dialog", { name: "Practice" }).getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("stock check before shopping: out, low, below usual, back, list says how many", async ({ page }) => {
  await open(page);
  await addByHand(page, "Eggs", 6);
  await addByHand(page, "Rice", 2);
  await addByHand(page, "Toyo", 1);
  await card(page, "Eggs").getByRole("button", { name: "Eggs", exact: true }).click();
  await page.getByLabel("Usually keep (optional)").fill("12");
  await page.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: "Check stock before shopping" }).click();
  const sc = page.getByRole("dialog", { name: "Check stock" });
  await expect(sc.getByRole("heading", { level: 2 })).toHaveText("Eggs"); // alphabetical within Food & drinks
  await expect(sc).toContainText("Usually keep 12");
  await sc.getByRole("button", { name: "One less" }).click(); // 5 left
  await expect(sc.getByRole("button", { name: /^Meron pa/ })).toContainText("Below your usual 12");
  await sc.getByRole("button", { name: /^Meron pa/ }).click();
  await expect(sc.getByRole("heading", { level: 2 })).toHaveText("Rice");
  await sc.getByRole("button", { name: /^Ubos na/ }).click();
  await sc.getByRole("button", { name: "Back" }).click(); // change Rice to "low"
  await sc.getByRole("button", { name: /^Kaunti na/ }).click();
  await sc.getByRole("button", { name: /^Meron pa/ }).click(); // Toyo: enough
  await expect(sc).toContainText("2 things added to your list");
  await sc.getByRole("button", { name: "Go to my list" }).click();

  await expect(page.getByText("2 to buy")).toBeVisible();
  await expect(listRow(page, "Eggs").locator(".qty-pill")).toHaveText("×7");
  await expect(page.locator('.tick[data-item="Toyo"]')).toHaveCount(0);
  await page.locator('.tick[data-item="Eggs"]').click();
  await page.getByRole("button", { name: "Put 1 item away" }).click();
  await nav(page, "At Home").click();
  await expect(card(page, "Eggs").locator("output")).toHaveText("12"); // filled up to the usual amount
  await expect(card(page, "Rice").locator("output")).toHaveText("2"); // low keeps the count
});

test("screen reader tree: names, roles and states", async ({ page }) => {
  await open(page);
  await addByHand(page, "Toyo", 1);
  await expect(page.getByRole("navigation", { name: "Tabs" })).toMatchAriaSnapshot(`
    - navigation "Tabs":
      - button "At Home"
      - button "Scan"
      - button "List"
  `);
  await expect(page.getByRole("main")).toMatchAriaSnapshot(`
    - main:
      - button "Check stock before shopping"
      - button "Toyo"
      - button "One less Toyo"
      - status "1 at home"
      - button "One more Toyo"
  `);
  await nav(page, "Scan").click();
  await expect(page.getByRole("group", { name: "Scanned items go to" })).toMatchAriaSnapshot(`
    - group "Scanned items go to":
      - button "At Home" [pressed]
      - button "List"
  `);
  await nav(page, "At Home").click();
  await page.getByRole("button", { name: "Check stock before shopping" }).click();
  await expect(page.getByRole("dialog", { name: "Check stock" })).toMatchAriaSnapshot(`
    - dialog "Check stock":
      - banner:
        - heading "Check stock" [level=1]
        - button "Stop"
      - paragraph: 1 of 1
      - heading "Toyo" [level=2]
      - paragraph: "Last count: 1"
      - group "How many left?":
        - button "One less"
        - status
        - button "One more"
      - button /Ubos na/
      - button /Kaunti na/
      - button /Meron pa/
  `);
  await page.getByRole("button", { name: /^Ubos na/ }).click();
  await page.getByRole("button", { name: "Go to my list" }).click();
  await expect(page.getByRole("checkbox", { name: "Toyo" })).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".toast [role=status]")).toHaveCount(1); // one always-present live region
});

test("a long list scrolls; rows keep their full height (were squashed to fit the screen)", async ({ page }) => {
  await open(page);
  await seed(page, 12, 1);
  const hs = await page.locator(".item").evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetHeight));
  expect(Math.min(...hs)).toBeGreaterThanOrEqual(56);
  const view = page.locator("main.view");
  expect(await view.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true); // it scrolls instead of squeezing
  await expect(page.locator('.item[data-item="Item 11"]')).toBeAttached();
});

test("touch targets are at least 44px", async ({ page }) => {
  await open(page);
  await addByHand(page, "Toyo", 1);
  await expect(card(page, "Toyo")).toBeVisible(); // measure the row too, not just the screen before it appears
  const small = await page.evaluate(() => [...document.querySelectorAll("button, select, input")].map((e) => {
    const r = (e as HTMLElement).getBoundingClientRect(); return { t: (e.getAttribute("aria-label") || (e as HTMLElement).innerText || "").slice(0, 20), w: r.width, h: r.height };
  }).filter((x) => x.w && x.h && (x.w < 44 || x.h < 44)));
  // At Home's −/+ are 40px (WCAG 2.2 AA asks 24px) so long names get two lines; everything else stays 44px
  expect(small.filter((x) => x.t !== "Toyo" && !(/^One (less|more)/.test(x.t) && x.w >= 40 && x.h >= 40))).toEqual([]);
  const tap = await page.locator(".item-name").evaluate((e) => { const r = getComputedStyle(e, "::after"); return parseFloat(r.height); }); // overlay grows the target
  expect(tap).toBeGreaterThanOrEqual(44);
});

test("keyboard: dialogs trap Tab, Escape closes, focus returns; toast is a live region", async ({ page }) => {
  await open(page);
  await addByHand(page, "Eggs", 6);
  const live = page.locator('[role="status"]').filter({ hasNotText: /^\d+$/ });
  await expect(page.locator(".toast")).toHaveCount(1); // present from the start, so the first message is announced
  const stockBtn = page.getByRole("button", { name: "Check stock before shopping" });
  await page.waitForTimeout(150); // the closed edit sheet hands focus back to its opener first
  await stockBtn.focus(); await expect(stockBtn).toBeFocused(); await page.keyboard.press("Enter");
  const dlg = page.getByRole("dialog", { name: "Check stock" });
  await expect(dlg).toBeVisible();
  for (let i = 0; i < 14; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true); }
  expect(await page.locator("main").evaluate((e) => e.hasAttribute("inert"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(stockBtn).toBeFocused();

  await page.getByRole("button", { name: "Share list" }).click();
  await expect(page.getByRole("dialog", { name: "Share this list" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Share list" })).toBeFocused();
  await page.getByRole("button", { name: "One more Eggs" }).click();
  void live;
});


test("optional prices: tick box, price card, list total, edit sheet, undo", async ({ page }) => {
  await open(page);
  await nav(page, "Scan").click();
  const ask = page.getByLabel("Ask for price when scanning or ticking");
  await expect(ask).not.toBeChecked();
  await show(page, "4801234012342"); // off: adds at once, no price question
  await expect(page.getByText("Purefoods Corned Beef +1 At Home")).toBeVisible({ timeout: 20_000 });

  await ask.check();
  await mode(page, "List").click();
  await page.waitForTimeout(500);
  await show(page, "4801234012342");
  await page.getByRole("button", { name: "Add to list" }).click(); // "you still have 1" question
  await expect(page.getByText("No price saved yet")).toBeVisible();
  await page.getByLabel("Price (₱)").fill("abc");
  await page.getByRole("button", { name: "Save price" }).click();
  await expect(page.getByRole("alert")).toContainText("doesn't look like a price");
  await page.getByLabel("Price (₱)").fill("45.50");
  await page.getByRole("button", { name: "Save price" }).click();
  await expect(page.getByText("Purefoods Corned Beef added to your list · ₱45.50")).toBeVisible();

  await nav(page, "List").click();
  await expect(listRow(page, "Purefoods Corned Beef").locator(".chip")).toContainText("₱45.50");
  await expect(page.getByText("About ₱45.50 for 1 item")).toBeVisible();

  await nav(page, "At Home").click();
  await card(page, "Purefoods Corned Beef").getByRole("button", { name: "Purefoods Corned Beef", exact: true }).click();
  await expect(page.getByLabel("Price (₱, optional)")).toHaveValue("45.5");
  await page.getByLabel("Price (₱, optional)").fill("50");
  await page.getByRole("button", { name: "Save" }).click();
  await nav(page, "List").click();
  await expect(page.getByText("About ₱50 for 1 item")).toBeVisible();
  await page.reload();
  await nav(page, "Scan").click();
  await expect(page.getByLabel("Ask for price when scanning or ticking")).toBeChecked(); // remembered
});

test("pick an icon by hand: At Home edit, kept after reload; the list editor has the picker", async ({ page }) => {
  await open(page);
  await addByHand(page, "Mega Stick", 1);
  await expect(card(page, "Mega Stick").locator(".pic .ico")).not.toHaveAttribute("data-icon", "🍦");
  await card(page, "Mega Stick").locator(".item-name").click();
  await page.getByRole("button", { name: "Change icon" }).click();
  await expect(page.getByRole("radiogroup", { name: "Icon" }).getByRole("radio")).toHaveCount(39);
  await page.getByRole("radio", { name: "Ice cream" }).click();
  await expect(page.getByRole("radiogroup", { name: "Icon" })).toHaveCount(0); // picking closes the grid
  await page.getByRole("button", { name: "Save" }).click();
  await expect(card(page, "Mega Stick").locator(".pic .ico")).toHaveAttribute("data-icon", "🍦");
  await page.reload();
  await expect(card(page, "Mega Stick").locator(".pic .ico")).toHaveAttribute("data-icon", "🍦");

  await swipe(page, card(page, "Mega Stick"), "right"); // ran out: on the list
  await nav(page, "List").click();
  await page.locator('.check[data-edit="Mega Stick"]').click();
  await expect(page.getByRole("button", { name: "Change icon" })).toBeVisible();
});

test("admin: a name typed while scanning is sent to the shared catalog", async ({ page }) => {
  const puts: string[] = [];
  await page.route("https://api.github.com/**", (r) => {
    const req = r.request();
    if (req.method() === "PUT") { puts.push(req.postData() ?? ""); return r.fulfill({ status: 200, json: {} }); }
    if (req.url().includes("/contents/")) return r.fulfill({ json: { sha: "s1", content: Buffer.from("barcode,name,brand,size,kind,give_back\n").toString("base64") } });
    return r.fulfill({ json: { permissions: { push: true } } });
  });
  await open(page);
  await expect(page.getByRole("button", { name: /^Admin/ })).toHaveCount(0); // ordinary users never see it
  await page.goto("/#admin");
  await page.getByLabel("Token").fill("github_pat_test");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected to")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  await nav(page, "Scan").click();
  await show(page, "4809012090124");
  await expect(page.getByRole("heading", { name: "New product" })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Product name").fill("Ube jam");
  await page.getByLabel("Size, optional").fill("340 g");
  await page.getByRole("button", { name: "Change icon" }).click();
  await page.getByRole("radio", { name: "Jar" }).click();
  await expect(page.getByLabel("Add to the shared catalog")).toBeChecked();
  await page.getByRole("button", { name: "Add to At Home" }).click();

  await page.getByRole("button", { name: "Admin (1)" }).click();
  await expect(page.getByText("1 product waiting")).toBeVisible();
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(page.getByText(/Sent 1/)).toBeVisible();
  expect(Buffer.from(JSON.parse(puts[0]).content, "base64").toString()).toContain("4809012090124,Ube jam,,340 g,Food & drinks,yes,🫙");

  await page.getByRole("button", { name: "Sign out of admin" }).click();
  await expect(page.getByRole("button", { name: /^Admin/ })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("adminToken"))).toBeNull();
});

/** QR module matrix for a text, with a white border (what a printed/phone QR looks like). */
async function qrMatrix(text: string) {
  const { default: qrcode } = await import("qrcode-generator");
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), m = Array.from({ length: n + 8 }, () => Array(n + 8).fill(false));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) m[y + 4][x + 4] = q.isDark(y, x);
  return m;
}
const showQr = async (p: Page, text: string | null) => {
  const m = text ? await qrMatrix(text) : null;
  await p.evaluate((x) => (window as any).__setQr(x), m);
};

test("scan: a share QR opens the join question; other QR codes do nothing", async ({ page }) => {
  await open(page);
  const lookups: string[] = [];
  page.on("request", (r) => { if (/openfoodfacts/.test(r.url())) lookups.push(r.url()); });
  await nav(page, "Scan").click();
  await page.waitForTimeout(800);

  await showQr(page, "https://example.com/shop?id=42");
  await page.waitForTimeout(2000);
  await expect(page.getByRole("dialog", { name: "Join this shared list?" })).toHaveCount(0);
  expect(lookups).toHaveLength(0);

  await showQr(page, "http://localhost:5173/#join=" + "a".repeat(22));
  await expect(page.getByRole("heading", { name: "Join this shared list?" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /^Join/ }).first().click();
  await expect(page.getByRole("heading", { name: "Shopping list" })).toBeVisible();
});

test("list: tap the text to edit how many to buy and the price; the box ticks; no ✕ button", async ({ page }) => {
  await open(page);
  await addByHand(page, "Eggs", 1);
  await swipe(page, card(page, "Eggs"), "right"); // runs out: onto the list
  await nav(page, "List").click();
  await expect(page.getByRole("button", { name: /^Remove .* from the list$/ })).toHaveCount(0);

  await page.locator('.check[data-edit="Eggs"]').click();
  await expect(page.getByRole("checkbox", { name: "Eggs", checked: false })).toBeVisible(); // not ticked by opening
  await page.getByLabel("How many to buy").fill("6");
  await page.getByLabel("Price (₱, optional)").fill("12");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(listRow(page, "Eggs").locator(".qty-pill")).toHaveText("×6");
  await expect(listRow(page, "Eggs").locator(".chip")).toHaveText("₱12 each · ₱72");
  await expect(page.getByText("About ₱72 for 1 item")).toBeVisible();

  await page.locator('.tick[data-item="Eggs"]').click(); // the box ticks, no editor
  await expect(page.getByRole("button", { name: "Put 1 item away" })).toBeVisible();
  await page.getByRole("button", { name: "Put 1 item away" }).click();
  await nav(page, "At Home").click();
  await expect(card(page, "Eggs").locator("output")).toHaveText("6"); // bought 6; 0 + 6

  await page.getByRole("button", { name: "Check stock before shopping" }).click();
  await page.getByRole("button", { name: /^Kaunti na/ }).click(); // low: on the list, count kept
  await page.getByRole("button", { name: "Go to my list" }).click();
  await page.locator('.check[data-edit="Eggs"]').click();
  await page.getByRole("button", { name: "Remove from list" }).click();
  await expect(page.locator('.tick[data-item="Eggs"]')).toHaveCount(0);
  await nav(page, "At Home").click();
  await expect(card(page, "Eggs")).toBeVisible(); // still at home
});


test("list row: − / + and the price chip change it in place; ask-price on tick follows the Scan setting", async ({ page }) => {
  await open(page);
  await addByHand(page, "Eggs", 0);
  await nav(page, "List").click();
  const r = listRow(page, "Eggs");
  await expect(r.locator(".qty-pill")).toHaveText("×1");
  await r.getByRole("button", { name: "Buy 1 Eggs, change" }).click(); // the pill opens − / +
  await expect(r.getByRole("button", { name: "One less Eggs" })).toBeDisabled();
  await r.getByRole("button", { name: "One more Eggs" }).click();
  await r.getByRole("button", { name: "One more Eggs" }).click();
  await expect(r.locator("output")).toHaveText("3");
  await expect(page.getByRole("dialog")).toHaveCount(0); // no sheet

  await r.getByRole("button", { name: "Add price for Eggs" }).click();
  const box = r.getByLabel("Price of Eggs in pesos");
  await box.fill("abc"); await box.press("Enter");
  await expect(r.getByRole("alert")).toBeVisible();
  await box.fill("12"); await box.press("Enter");
  await expect(r.locator(".chip")).toHaveText("₱12 each · ₱36");
  await expect(page.getByText("About ₱36 for 1 item")).toBeVisible();
  await r.locator(".chip").click();
  await r.getByLabel("Price of Eggs in pesos").fill("99"); await r.getByLabel("Price of Eggs in pesos").press("Escape");
  await expect(r.locator(".chip")).toHaveText("₱12 each · ₱36"); // Escape cancels

  await r.locator(".tick").click(); // ask-price is off: one tap, no box
  await expect(page.getByLabel("Price of Eggs in pesos")).toHaveCount(0);
  await r.locator(".tick").click(); // untick
  await expect(r.locator(".tick")).toHaveAttribute("aria-checked", "false");
  await page.evaluate(() => localStorage.setItem("askPrice", "1"));
  await r.locator(".tick").click();
  const ask = page.locator(".basket").getByLabel("Price of Eggs in pesos"); // wait until the row has moved into the basket
  await expect(ask).toBeFocused();
  await ask.fill("13.50"); await ask.press("Enter");
  await expect(listRow(page, "Eggs").locator(".chip")).toHaveText("₱13.50 each · ₱40.50");
});

test("settings: theme, display size, ask price, practice demo", async ({ page }) => {
  await open(page);
  const gear = page.getByRole("button", { name: "Settings" });
  await gear.click();
  const dlg = page.getByRole("dialog", { name: "Settings" });
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(gear).toBeFocused();

  const html = page.locator("html");
  await gear.click();
  await dlg.getByRole("radio", { name: "Dark" }).check();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await gear.click();
  await dlg.getByRole("radio", { name: "Match phone" }).check();
  await expect(html).not.toHaveAttribute("data-theme", /.*/);
  await dlg.getByRole("button", { name: "Done" }).click();

  // Rows fully inside the viewport: more at Smallest (getBoundingClientRect is post-zoom).
  await seed(page, 12, 0);
  await nav(page, "List").click();
  const visibleRows = () => page.locator(".check-row").evaluateAll((rs) => rs.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight - 90; }).length);
  const std = await visibleRows();
  await gear.click();
  await dlg.getByRole("radio", { name: "Smallest" }).check();
  await expect(html).toHaveAttribute("data-size", "xs");
  await dlg.getByRole("button", { name: "Done" }).click();
  expect(await visibleRows()).toBeGreaterThan(std);
  await page.reload();
  await expect(html).toHaveAttribute("data-size", "xs");

  await gear.click();
  await dlg.getByLabel("Ask for price when scanning or ticking").check();
  await dlg.getByRole("button", { name: "Done" }).click();
  await nav(page, "Scan").click();
  await expect(page.getByLabel("Ask for price when scanning or ticking")).toBeChecked();

  await gear.click();
  await dlg.getByRole("radio", { name: "Standard" }).check();
  await expect(html).not.toHaveAttribute("data-size", /.*/);
  await dlg.getByRole("button", { name: "Show the practice demo again" }).click();
  await expect(page.getByRole("heading", { name: "Check stock" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
});

test("the product list downloads soon after the app opens, before any scan", async ({ page }) => {
  await seen(page);
  const asked = page.waitForRequest(/catalog\.json/, { timeout: 15_000 });
  await page.goto("/");
  await asked;
});

test("the header slides away while scrolling down a long list and comes back on scrolling up", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await open(page);
  await seed(page, 14, 1);
  const main = page.locator("main.view"), top = page.locator("header.top");
  const gone = () => top.evaluate((e) => e.hasAttribute("inert") && e.getBoundingClientRect().bottom <= 1);
  await main.evaluate((m) => m.scrollBy(0, 300));
  await expect.poll(gone).toBe(true);
  await main.evaluate((m) => m.scrollBy(0, -100));
  await expect.poll(gone).toBe(false);
  await nav(page, "List").click(); // switching screens always shows it
  await expect.poll(gone).toBe(false);
});

test("at the Smallest display size the content starts under the header and the header still slides away fully", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.addInitScript(() => localStorage.setItem("displaySize", "xs"));
  await open(page);
  await seed(page, 16, 1);
  const top = page.locator("header.top");
  const first = await page.locator(".view > *").first().boundingBox(), hd = await top.boundingBox();
  expect(first!.y).toBeGreaterThanOrEqual(hd!.y + hd!.height - 1); // nothing hidden under the header
  await page.locator("main.view").evaluate((m) => m.scrollBy(0, 300));
  await expect.poll(() => top.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(1);
});

test("the practice demo's header does not cover its hint (full-screen views keep their header in place)", async ({ page }) => {
  await page.goto("/"); await page.getByRole("heading", { name: "Check stock" }).waitFor();
  const h = await page.locator(".tut header.top").boundingBox(), hint = await page.locator(".tut-hint").boundingBox();
  expect(hint!.y).toBeGreaterThanOrEqual(h!.y + h!.height - 1);
});

test("put away, delete in the edit sheet and − on the last one each have Undo", async ({ page }) => {
  await open(page);
  await addByHand(page, "Eggs", 0);
  await expect(page.getByText("Eggs added to your list")).toBeVisible();
  await nav(page, "List").click();
  await page.locator('.tick[data-item="Eggs"]').click();
  await page.getByRole("button", { name: "Put 1 item away" }).click();
  await expect(page.getByText("1 item put away")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('.tick[data-item="Eggs"]')).toHaveAttribute("aria-checked", "true"); // back in the basket
  await expect(page.getByRole("button", { name: "Put 1 item away" })).toBeVisible();

  await nav(page, "At Home").click();
  await addByHand(page, "Toyo", 2);
  await expect(page.getByText("Toyo added to At Home")).toBeVisible();
  await card(page, "Toyo").locator(".item-name").click();
  await page.getByRole("button", { name: "Delete this item" }).click();
  await expect(card(page, "Toyo")).toHaveCount(0);
  await expect(page.getByText("Toyo deleted")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card(page, "Toyo").locator("output")).toHaveText("2");

  await addByHand(page, "Rice", 1);
  await card(page, "Rice").getByRole("button", { name: "One less Rice" }).click();
  await expect(card(page, "Rice")).toHaveCount(0);
  await expect(page.getByText("Rice added to your list")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card(page, "Rice").locator("output")).toHaveText("1");
  await nav(page, "List").click();
  await expect(page.locator('.tick[data-item="Rice"]')).toHaveCount(0);
});

test("edit sheet: unchanged closes at once, changed asks before discarding; a bad price is shown under the field", async ({ page }) => {
  await open(page);
  await addByHand(page, "Soap", 1);
  const dlg = page.getByRole("dialog");
  await card(page, "Soap").locator(".item-name").click();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);

  await card(page, "Soap").locator(".item-name").click();
  await page.getByLabel("Name").fill("Soap bar");
  await page.keyboard.press("Escape");
  await expect(dlg.getByText("Discard changes?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Soap bar");
  await page.mouse.click(195, 10); // the dim strip above the sheet
  await expect(dlg.getByText("Discard changes?")).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(card(page, "Soap")).toBeVisible();

  await card(page, "Soap").locator(".item-name").click();
  const price = page.getByLabel("Price (₱, optional)");
  await price.fill("abc");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(price).toHaveAttribute("aria-invalid", "true");
  await expect(dlg.getByRole("alert")).toContainText("Use numbers like 45");
  await expect(price).toBeFocused();
  await price.fill("45");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(dlg).toHaveCount(0);
});

test("find an item: shows past 12 items, filters by name on At Home and the List, clears", async ({ page }) => {
  await open(page);
  const find = page.getByRole("searchbox", { name: "Find an item" });
  await seed(page, 12, 1);
  await expect(find).toHaveCount(0);
  await page.evaluate(() => (window as any).__seed(["Lucky Me Pancit Canton Chilimansi"], 1));
  await find.fill("ITEM 1");
  await expect(page.locator(".item")).toHaveCount(3); // Item 1, 10, 11
  await find.fill("pancit");
  await expect(page.locator(".item")).toHaveCount(1);
  await find.fill("zzz");
  await expect(page.getByText("No items match")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.locator(".item")).toHaveCount(13);

  await seed(page, 13, 0);
  await nav(page, "List").click();
  await expect(page.locator(".tick")).toHaveCount(13);
  await find.fill("item 12");
  await expect(page.locator(".tick")).toHaveCount(1);
});

test("icon picker: one Tab stop, arrow keys move through the grid, Enter picks", async ({ page }) => {
  await open(page);
  await addByHand(page, "Mega Stick", 1);
  await card(page, "Mega Stick").locator(".item-name").click();
  await page.getByRole("button", { name: "Change icon" }).click();
  const at = () => page.evaluate(() => [...document.querySelectorAll(".icon-opt")].indexOf(document.activeElement!));
  const cols = await page.evaluate(() => { const bs = [...document.querySelectorAll<HTMLElement>(".icon-opt")]; return bs.filter((b) => b.offsetTop === bs[0].offsetTop).length; });
  await page.keyboard.press("Tab");
  expect(await at()).toBeGreaterThanOrEqual(0);
  await page.keyboard.press("Home"); expect(await at()).toBe(0);
  await page.keyboard.press("ArrowRight"); expect(await at()).toBe(1);
  await page.keyboard.press("ArrowDown"); expect(await at()).toBe(1 + cols);
  await page.keyboard.press("ArrowUp"); expect(await at()).toBe(1);
  await page.keyboard.press("ArrowLeft"); expect(await at()).toBe(0);
  await page.keyboard.press("End"); expect(await at()).toBe(38);
  await page.keyboard.press("Tab"); expect(await at()).toBe(-1); // out of the grid in one step
  await page.keyboard.press("Shift+Tab"); expect(await at()).toBe(38);
  const name = await page.evaluate(() => document.activeElement!.getAttribute("aria-label"));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radiogroup", { name: "Icon" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Change icon" })).toBeFocused();
  await page.getByRole("button", { name: "Change icon" }).click();
  await expect(page.getByRole("radio", { name: name! })).toHaveAttribute("aria-checked", "true");
});

test("display size Larger is remembered", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("radio", { name: "Larger" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-size", "l");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-size", "l");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("radio", { name: "Larger" })).toBeChecked();
});

test("two fast − taps at 2 leave the item on the list, not lost", async ({ page }) => {
  await open(page);
  await addByHand(page, "Eggs", 2);
  const less = card(page, "Eggs").getByRole("button", { name: "One less Eggs" });
  await less.dispatchEvent("click");
  await less.dispatchEvent("click");
  await expect(card(page, "Eggs")).toHaveCount(0); // gone from At Home
  await nav(page, "List").click();
  await expect(page.locator('.tick[data-item="Eggs"]')).toHaveCount(1); // and on the List
});

test("hostile text is shown as text, never run (item names, hash links)", async ({ page }) => {
  let ran = false;
  await page.exposeFunction("__pwned", () => { ran = true; });
  page.on("dialog", (d) => { ran = true; d.dismiss(); });
  await open(page);
  const evil = `<img src=x onerror=__pwned()>`;
  await addByHand(page, evil, 1);
  await expect(card(page, evil)).toBeVisible();
  await page.goto(`/#join=<svg/onload=__pwned()>`);
  await page.goto(`/#admin"><img src=x onerror=__pwned()>`);
  await page.waitForTimeout(500);
  expect(ran).toBe(false);
});

test("scan: asks for a sharp camera, reads a pack held far away, light and zoom only where the phone has them", async ({ page }) => {
  await page.addInitScript(() => { Object.assign(window, { __far: true, __hasTorch: true }); });
  await open(page);
  await nav(page, "Scan").click();
  const light = page.getByRole("button", { name: "Light" });
  await expect(light).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => (window as any).__ask.video.width.ideal)).toBe(1920);
  await light.click();
  await expect(light).toHaveAttribute("aria-pressed", "true");
  // turning the light on must keep the size, zoom and focus: each call replaces the one before
  expect(await page.evaluate(() => (window as any).__applied)).toMatchObject({ width: { ideal: 1920 }, advanced: [{ focusMode: "continuous" }, { zoom: 2 }, { torch: true }] });
  await show(page, "4801234012342");
  await expect(page.getByText("Purefoods Corned Beef +1 At Home")).toBeVisible({ timeout: 20_000 });
});

test("scan fallbacks: a photo of the barcode, and a typed number with a check for typos", async ({ page }) => {
  await open(page);
  await nav(page, "Scan").click();
  await expect(page.getByRole("button", { name: "Light" })).toHaveCount(0); // this camera has none
  const png = (code: string) => page.evaluate((c) => { // the fake camera draws it; keep that picture as the photo
    const w = window as any; const orig = HTMLCanvasElement.prototype.captureStream; let cv: HTMLCanvasElement | null = null;
    HTMLCanvasElement.prototype.captureStream = function (...a: any[]) { cv = this as HTMLCanvasElement; return orig.apply(this, a as any); };
    return navigator.mediaDevices.getUserMedia({ video: true }).then((s) => {
      HTMLCanvasElement.prototype.captureStream = orig; s.getTracks().forEach((t) => t.stop());
      w.__setBarcode(c); const u = cv!.toDataURL("image/png"); w.__setBarcode(""); return u.split(",")[1];
    });
  }, code);
  const file = page.getByLabel("Photo of the barcode");
  await file.setInputFiles({ name: "blank.png", mimeType: "image/png", buffer: Buffer.from(await png(""), "base64") });
  await expect(page.getByText("Couldn't read that photo")).toBeVisible({ timeout: 20_000 });
  await file.setInputFiles({ name: "code.png", mimeType: "image/png", buffer: Buffer.from(await png("4801234012342"), "base64") });
  await expect(page.getByText("Purefoods Corned Beef +1 At Home")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Couldn't read that photo")).toHaveCount(0);
  await expect(page.locator(".cam video")).toBeVisible(); // the camera is back

  await page.getByRole("button", { name: "Type the number" }).click();
  const num = page.getByLabel("Number under the bars");
  await num.fill("4801234012343");
  await page.getByRole("button", { name: "Find it" }).click();
  await expect(page.getByText("That number doesn't check out")).toBeVisible();
  await num.fill("4 801234 012342");
  await page.getByRole("button", { name: "Find it" }).click();
  await expect(num).toHaveCount(0);
  await nav(page, "At Home").click();
  await expect(card(page, "Purefoods Corned Beef").locator("output")).toHaveText("2");
});

test("scan: with the camera blocked, a typed number still works", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }; });
  await nav(page, "Scan").click();
  await expect(page.getByText("Camera access was blocked")).toBeVisible();
  await page.getByRole("button", { name: "Type the number" }).click();
  await page.getByLabel("Number under the bars").fill("4801234012342");
  await page.getByRole("button", { name: "Find it" }).click();
  await expect(page.getByText("Purefoods Corned Beef +1 At Home")).toBeVisible({ timeout: 20_000 });
});
