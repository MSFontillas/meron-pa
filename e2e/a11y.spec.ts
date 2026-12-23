import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fakeCamera } from "./fakeCamera";

const nav = (p: Page, name: string) => p.getByRole("navigation").getByRole("button", { name });
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const rows: string[] = [];

async function add(p: Page, name: string, cat: string, qty: number, price = "") {
  await p.getByRole("button", { name: /Add something by hand|^\+/ }).first().click();
  await p.getByLabel("Name").fill(name);
  await p.getByLabel("Kind").selectOption(cat);
  await p.getByLabel("How many at home?").fill(String(qty));
  if (price) await p.getByLabel("Price (₱, optional)").fill(price);
  await p.getByRole("button", { name: "Save" }).click();
}

/** Scans the page; records the lowest text contrast axe measured; fails on any violation. */
async function scan(p: Page, label: string) {
  const r = await new AxeBuilder({ page: p }).withTags(TAGS).analyze();
  const ratios = [...r.passes, ...r.violations].filter((x) => x.id === "color-contrast")
    .flatMap((x) => x.nodes.map((n) => Number((n.any[0]?.data as { contrastRatio?: number } | undefined)?.contrastRatio ?? 99)));
  rows.push(`${label.padEnd(38)} min text contrast ${ratios.length ? Math.min(...ratios).toFixed(2) : "n/a"}:1  violations ${r.violations.length}`);
  expect.soft(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
}

for (const scheme of ["light", "dark"] as const) {
  for (const [w, h] of [[360, 740], [390, 844]]) {
    test(`axe: every screen, ${scheme} ${w}px`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
      const page = await ctx.newPage();
      const at = (s: string) => `${scheme} ${w} ${s}`;
      await page.addInitScript(fakeCamera);
      await page.route("https://api.github.com/**", (r) => r.fulfill({ json: { permissions: { push: true } } }));
      await page.route(/open(food|beauty|products|petfood)facts\.org/, (r) => r.fulfill({ status: 404, json: {} }));

      await page.goto("/");
      await page.getByRole("heading", { name: "Check stock" }).waitFor();
      await scan(page, at("tutorial"));
      await page.getByRole("button", { name: "Skip" }).click();
      await page.getByText("Nothing here yet").waitFor();
      await scan(page, at("home empty"));

      await add(page, "Lucky Me Pancit Canton", "Food & drinks", 6, "17");
      await add(page, "Eggs", "Food & drinks", 0, "11");
      await add(page, "Zonrox Bleach", "Cleaning", 0);
      await add(page, "Pampers Diapers", "Baby", 1, "1240");
      await add(page, "Safeguard Soap", "Bathroom", 2);
      await add(page, "Surf Powder", "Laundry", 3);
      await add(page, "Trash bags", "Other", 4);
      await page.waitForTimeout(2800); // let the toast go
      await scan(page, at("home full"));
      await page.evaluate(() => (window as any).__seed(["Rice", "Toyo", "Sugar", "Salt", "Coffee", "Milk", "Bread", "Vinegar"], 1)); // 13 at home: the search box shows
      await page.getByRole("searchbox", { name: "Find an item" }).fill("lucky");
      await scan(page, at("home search"));
      await page.getByRole("button", { name: "Clear search" }).click();

      await page.getByRole("button", { name: "Edit Lucky Me Pancit Canton" }).or(page.locator('.item-name', { hasText: "Lucky Me" })).first().click();
      await scan(page, at("edit sheet"));
      await page.getByRole("button", { name: "Change icon" }).click();
      await scan(page, at("edit sheet icon grid"));
      await page.getByLabel("Name").fill("Lucky Me Pancit");
      await page.keyboard.press("Escape");
      await page.getByText("Discard changes?").waitFor();
      await scan(page, at("edit discard prompt"));
      await page.getByRole("button", { name: "Discard" }).click();

      await page.getByRole("button", { name: "Share list" }).click();
      await scan(page, at("share sheet"));
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Settings" }).click();
      await scan(page, at("settings sheet"));
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Check stock before shopping" }).click();
      await page.getByRole("button", { name: /^Stop/ }).waitFor();
      await scan(page, at("stock check item"));
      await page.getByRole("button", { name: /^Ubos na/ }).click();
      await page.getByRole("button", { name: /^Stop|^Close/ }).click();

      await nav(page, "List").click();
      await scan(page, at("list to buy"));
      await page.locator('.tick[data-item="Eggs"]').click();
      await scan(page, at("list with basket"));
      await page.locator('.check[data-edit="Zonrox Bleach"]').click();
      await scan(page, at("list edit sheet"));
      await page.keyboard.press("Escape");

      await nav(page, "Scan").click();
      await page.waitForTimeout(1200);
      await scan(page, at("scan idle"));
      await page.getByRole("button", { name: "Type the number" }).click();
      await page.getByLabel("Number under the bars").fill("123");
      await page.getByRole("button", { name: "Find it" }).click();
      await scan(page, at("scan typed number"));
      await page.getByRole("button", { name: "Cancel" }).click();
      await page.evaluate(() => (window as any).__setBarcode("4809012090124"));
      await page.getByRole("heading", { name: "New product" }).waitFor({ timeout: 20000 });
      await scan(page, at("scan new product"));
      await page.getByLabel("Product name").fill("Ube jam");
      await page.getByRole("button", { name: "Add to At Home" }).click();
      await page.getByLabel("Ask for price when scanning or ticking").check();
      await page.evaluate(() => (window as any).__setBarcode(""));
      await page.waitForTimeout(1200);
      await page.evaluate(() => (window as any).__setBarcode("4809012090124"));
      await page.getByRole("heading", { name: "Ube jam" }).waitFor({ timeout: 20000 });
      await scan(page, at("scan price card"));
      await page.getByRole("button", { name: "Skip" }).click();
      await page.getByRole("group", { name: "Scanned items go to" }).getByRole("button", { name: "Basket" }).click();
      await scan(page, at("scan basket mode"));

      await page.goto("/#join=" + "c".repeat(22));
      await page.getByRole("heading", { name: "Join this shared list?" }).waitFor();
      await scan(page, at("join sheet"));
      await page.getByRole("button", { name: "Not now" }).click();
      await page.goto("/#admin");
      await page.getByRole("heading", { name: "Admin" }).waitFor();
      await scan(page, at("admin sheet"));
      console.log("\n" + rows.join("\n"));
      await ctx.close();
    });
  }
}
