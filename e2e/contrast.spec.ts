import { test, expect, type Page } from "@playwright/test";

// WCAG 1.4.11: the edge of every control a person must find (inputs, tick box, focus ring) needs 3:1 against what is behind it.
const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

async function pairs(p: Page) {
  return p.evaluate(() => {
    const out: Record<string, [string, string]> = {};
    const bgOf = (e: Element | null): string => { for (let n = e; n; n = n.parentElement) { const b = getComputedStyle(n).backgroundColor; if (b && !/rgba\(.*, 0\)|transparent/.test(b)) return b; } return getComputedStyle(document.body).backgroundColor; };
    const edge = (name: string, sel: string, prop = "borderTopColor") => { const e = document.querySelector(sel); if (e) out[name] = [(getComputedStyle(e) as any)[prop], bgOf(e.parentElement)]; };
    edge("tick box edge", ".tick .box");
    edge("text input edge", ".sheet input, .result input");
    edge("select edge", ".sheet select");
    // the At Home / List switch is named by its text and its chosen half is filled, so its outline is decoration
    edge("outline button edge", ".big.outline");
    edge("header button edge", ".top-btn");
    const f = document.querySelector("button"); if (f) { (f as HTMLElement).focus(); }
    return out;
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`non-text contrast, ${scheme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem("tutorialSeen", "1"));
    await page.goto("/");
    await page.getByText("Nothing here yet").waitFor();
    const rows: string[] = [];
    const check = async (where: string) => {
      for (const [k, [a, b]] of Object.entries(await pairs(page))) {
        const r = ratio(rgb(a), rgb(b)); rows.push(`${scheme} ${where} ${k.padEnd(22)} ${r.toFixed(2)}:1`);
        expect.soft(r, `${scheme} ${where} ${k}`).toBeGreaterThanOrEqual(3);
      }
    };
    await check("home");
    await page.getByRole("button", { name: "Add something by hand" }).click();
    await page.getByLabel("Name").fill("Eggs"); await page.getByLabel("How many at home?").fill("0");
    await check("sheet");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("navigation").getByRole("button", { name: "List" }).click();
    await page.locator(".tick").waitFor();
    await check("list");
    await page.getByRole("navigation").getByRole("button", { name: "Scan" }).click();
    await page.waitForTimeout(500);
    await check("scan");
    // keyboard focus ring against the page
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => { const e = document.activeElement as HTMLElement; const s = getComputedStyle(e); return { c: s.outlineColor, w: s.outlineWidth, st: s.outlineStyle, bg: getComputedStyle(document.body).backgroundColor }; });
    const rr = ratio(rgb(ring.c), rgb(ring.bg)); rows.push(`${scheme} focus ring ${ring.st} ${ring.w} ${rr.toFixed(2)}:1`);
    expect.soft(ring.st, "a visible focus outline").not.toBe("none");
    expect.soft(rr, `${scheme} focus ring`).toBeGreaterThanOrEqual(3);
    console.log("\n" + rows.join("\n"));
    await ctx.close();
  });
}
