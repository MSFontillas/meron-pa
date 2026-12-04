// avoid-ai-design-ignore-file: I2 -- emoji here are keys for the bundled Fluent product pictures, not UI icons
import { describe, expect, it } from "vitest";
import { codeVariants, lookupBarcode } from "./lookup";
import { reachable, within } from "./net";
import { lineCost, normalizeSize, parsePeso, peso, pickIcon, priceAge } from "./types";

const reply = (host: string, body: object | null) => async (url: string | URL | Request) => {
  const u = String(url);
  if (body && u.startsWith(host)) return new Response(JSON.stringify(body), { status: 200 });
  return new Response("{}", { status: 404 });
};

describe("lookupBarcode", () => {
  it("finds food and adds the brand when the name lacks it", async () => {
    const f = reply("https://world.openfoodfacts.org", { status: 1, product: { product_name: "Corned Beef", brands: "Purefoods", quantity: "150 g" } });
    expect(await lookupBarcode("4801234012342", f as typeof fetch)).toEqual({ name: "Purefoods Corned Beef", cat: "Food & drinks", icon: "🥫", size: "150 g" });
  });
  it("falls through to the household database and guesses the kind", async () => {
    const f = reply("https://world.openproductsfacts.org", { status: 1, product: { product_name: "Fabric conditioner", categories_tags: ["en:fabric-softeners"] } });
    const p = await lookupBarcode("4805678056788", f as typeof fetch);
    expect(p?.cat).toBe("Laundry");
  });
  it("returns null for unknown products, bad codes and network errors", async () => {
    expect(await lookupBarcode("4809012090124", reply("x", null) as typeof fetch)).toBeNull();
    expect(await lookupBarcode("12ab", reply("x", null) as typeof fetch)).toBeNull();
    expect(await lookupBarcode("4809012090124", (async () => { throw new Error("offline"); }) as typeof fetch)).toBeNull();
  });
  it("asks all databases at once: a fast hit wins over a slow miss, and the rest are cancelled", async () => {
    let aborted = 0;
    const f = ((url: string, init?: RequestInit) => new Promise<Response>((res, rej) => {
      init?.signal?.addEventListener("abort", () => { aborted++; rej(new Error("aborted")); });
      const hit = url.includes("openproductsfacts");
      setTimeout(() => res(hit ? new Response(JSON.stringify({ status: 1, product: { product_name: "Bleach" } }))
        : new Response("{}", { status: 404 })), hit ? 50 : 2000);
    })) as typeof fetch;
    const t = performance.now();
    expect((await lookupBarcode("4805678056788", f))?.name).toBe("Bleach");
    expect(performance.now() - t).toBeLessThan(500);
    expect(aborted).toBeGreaterThan(0);
  });
  it("an unknown product takes as long as the slowest database, not the sum; gives up after the time limit", async () => {
    const slow = (ms: number) => (() => new Promise<Response>((res) => setTimeout(() => res(new Response("{}", { status: 404 })), ms))) as unknown as typeof fetch;
    let t = performance.now();
    expect(await lookupBarcode("4809012090124", slow(100))).toBeNull();
    expect(performance.now() - t).toBeLessThan(400); // 4 databases one after another would be 400+
    const hang = ((_u: string, init?: RequestInit) => new Promise<Response>((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))))) as typeof fetch;
    t = performance.now();
    expect(await lookupBarcode("4809012090124", hang, 200)).toBeNull();
    expect(performance.now() - t).toBeLessThan(600);
  });
  it("tries UPC-A and EAN-13 spellings of the same code", () => {
    expect(codeVariants("012345678905")).toEqual(["012345678905", "0012345678905"]);
    expect(codeVariants("0012345678905")).toEqual(["0012345678905", "012345678905"]);
  });
  it("shows one size: grams, then liters, then oz", () => {
    expect(normalizeSize("16.9 fl oz (500 ml)")).toBe("500 ml");
    expect(normalizeSize("1,5 l / 50 oz")).toBe("1.5 L");
    expect(normalizeSize("12 oz (340 g)")).toBe("340 g");
    expect(normalizeSize("6 x 55 g")).toBe("6 x 55 g");
    expect(normalizeSize("12 oz")).toBe("12 oz");
  });
  it("is not slowed down by a hostile 200 KB size string from a crowd-edited database", () => {
    const t = performance.now();
    normalizeSize("1".repeat(200_000));
    expect(performance.now() - t).toBeLessThan(100);
  });
  it("picks an icon per product, else the category icon", () => {
    expect(pickIcon("Colgate toothpaste", "Bathroom")).toBe("🪥");
    expect(pickIcon("Mystery item", "Cleaning")).toBe("🧽");
    expect(pickIcon("Mystery food", "Food & drinks")).toBe("🍽️");
  });
  it("does not match inside other words or next to a negator", () => {
    expect(pickIcon("Diet cola, no sugar", "Food & drinks")).toBe("🍽️");
    expect(pickIcon("Sugar-free gum", "Food & drinks")).toBe("🍬"); // sugar skipped, gum is candy
    expect(pickIcon("Sugar free candy", "Food & drinks")).toBe("🍬"); // sugar skipped, candy counts
    expect(pickIcon("Zero salt crackers", "Food & drinks")).toBe("🍪");
    expect(pickIcon("Walang asukal na juice", "Food & drinks")).toBe("🧃");
    expect(pickIcon("Toilet cleaner", "Cleaning")).toBe("🧪"); // not "oil"
    expect(pickIcon("Boiled peanuts", "Food & drinks")).toBe("🥜"); // peanuts, not "oil"
    expect(pickIcon("Steak", "Food & drinks")).toBe("🍽️"); // not "tea"
    expect(pickIcon("Sugarless candy", "Food & drinks")).toBe("🍬");
  });
  it("the earliest keyword is the product", () => {
    expect(pickIcon("Coffee with sugar", "Food & drinks")).toBe("☕");
    expect(pickIcon("Sugar 1kg", "Food & drinks")).toBe("🧂");
    expect(pickIcon("Chicken noodle soup", "Food & drinks")).toBe("🍗");
    expect(pickIcon("Head & Shoulders", "Bathroom")).toBe("🧴");
  });
});

import { toBuy } from "./types";
describe("toBuy", () => {
  it("buys up to the usual amount, at least 1; 0 when no usual amount", () => {
    expect(toBuy({ qty: 2, want: 12 })).toBe(10);
    expect(toBuy({ qty: 12, want: 12 })).toBe(1);
    expect(toBuy({ qty: 0 })).toBe(0);
  });
});

describe("net helpers", () => {
  it("reachable: true on any answer, false on failure or when it takes too long", async () => {
    expect(await reachable("https://x", 100, (async () => new Response("")) as typeof fetch)).toBe(true);
    expect(await reachable("https://x", 100, (async () => { throw new TypeError("blocked"); }) as typeof fetch)).toBe(false);
    const hang = ((_u: string, i?: RequestInit) => new Promise<Response>((_r, rej) => i?.signal?.addEventListener("abort", () => rej(new Error("aborted"))))) as typeof fetch;
    const t = performance.now();
    expect(await reachable("https://x", 100, hang)).toBe(false);
    expect(performance.now() - t).toBeLessThan(500);
  });
  it("within: passes the result through, or rejects when too slow", async () => {
    expect(await within(Promise.resolve(5), 100)).toBe(5);
    await expect(within(new Promise(() => {}), 50)).rejects.toThrow("slow");
  });
});

describe("prices", () => {
  it("parsePeso reads typed prices into centavos and refuses junk", () => {
    expect(parsePeso("45")).toBe(4500);
    expect(parsePeso("45.5")).toBe(4550);
    expect(parsePeso("₱1,240.75")).toBe(124075);
    expect(parsePeso(" 0.99 ")).toBe(99);
    for (const bad of ["", "abc", "-5", "4.555", "1e3", "100000", "12.", ".5"]) expect(parsePeso(bad)).toBeNull();
  });
  it("peso formats centavos", () => {
    expect(peso(4500)).toBe("₱45");
    expect(peso(4550)).toBe("₱45.50");
    expect(peso(124000)).toBe("₱1,240");
    expect(peso(5)).toBe("₱0.05");
  });
  it("priceAge says how old a price is", () => {
    const now = Date.UTC(2026, 10, 27), day = 86_400_000;
    expect(priceAge(now - 1000, now)).toBe("today");
    expect(priceAge(now - day, now)).toBe("yesterday");
    expect(priceAge(now - 3 * day, now)).toBe("3 days ago");
    expect(priceAge(now - 65 * day, now)).toBe("2 months ago");
    expect(priceAge(now - 400 * day, now)).toBe("over a year ago");
  });
  it("lineCost is price times how many to buy (at least 1)", () => {
    expect(lineCost({ price: 4500, qty: 1 })).toBe(4500);
    expect(lineCost({ price: 4500, qty: 2, want: 12 })).toBe(45000);
    expect(lineCost({ qty: 1 })).toBe(0);
  });
});

describe("pickIcon: newer product kinds", () => {
  it("chips, chocolate, candy, ice cream, cheese, nuts, drinks, cereal", () => {
    expect(pickIcon("Potato chips sour cream", "Food & drinks")).toBe("🍟");
    expect(pickIcon("Doritos nacho cheese", "Food & drinks")).toBe("🍟");
    expect(pickIcon("Kinder Joy", "Food & drinks")).toBe("🍫");
    expect(pickIcon("Yema candy", "Food & drinks")).toBe("🍬");
    expect(pickIcon("Selecta ice cream", "Food & drinks")).toBe("🍦");
    expect(pickIcon("Eden cheese", "Food & drinks")).toBe("🧀");
    expect(pickIcon("Peanut butter", "Food & drinks")).toBe("🥜");
    expect(pickIcon("Zesto orange juice", "Food & drinks")).toBe("🧃");
    expect(pickIcon("Tanduay Rhum", "Food & drinks")).toBe("🍷");
    expect(pickIcon("Koko Krunch cereal", "Food & drinks")).toBe("🥣");
    expect(pickIcon("Joy dishwashing liquid", "Cleaning")).toBe("🧽");
  });
});

describe("pickIcon: right aisle only", () => {
  it("household words skip food and food words skip household goods", () => {
    expect(pickIcon("TC matcha powder", "Food & drinks")).toBe("🍽️");
    expect(pickIcon("Joy chocolate wafer", "Food & drinks")).toBe("🍫");
    expect(pickIcon("Happy Diaper Pants", "Food & drinks")).toBe("🍼"); // clear words count anywhere
    expect(pickIcon("Coffee and honey creme oil", "Bathroom")).toBe("🧴");
    expect(pickIcon("Surf powder", "Laundry")).toBe("🧺");
    expect(pickIcon("Nestogen milk", "Baby")).toBe("🥛");
    expect(pickIcon("Pampers diapers", "Baby")).toBe("🍼");
  });
});

import { nextQty } from "./types";
describe("nextQty (fast taps)", () => {
  it("two quick − taps from 2 end as ran out, not qty 0 off the list", () => {
    const a = nextQty(2, -1);
    expect(a).toEqual({ ranOut: false, qty: 1 });
    expect(nextQty(a.qty, -1)).toEqual({ ranOut: true, qty: 0 });
  });
  it("+ then − keeps count", () => {
    expect(nextQty(nextQty(1, 1).qty, -1)).toEqual({ ranOut: false, qty: 1 });
  });
});

import { fitSize, sizeOf, tidySize } from "./types";
describe("sizes: number, space, measure", () => {
  it("always puts a space between the number and the unit", () => {
    expect(tidySize("500g")).toBe("500 g");
    expect(tidySize("1.5L")).toBe("1.5 L");
    expect(tidySize("10sachets")).toBe("10 sachets");
    expect(tidySize("6x250ml")).toBe("6 x 250 ml");
    expect(tidySize("6×250 ml")).toBe("6 x 250 ml");
    expect(tidySize("  500   g ")).toBe("500 g");
    expect(tidySize("packs")).toBe("packs");
    expect(tidySize("")).toBe("");
  });
  it("normalizeSize output is spaced", () => { expect(normalizeSize("Net wt 500g")).toBe("500 g"); });
  it("fitSize keeps 12 characters, dropping a multipack prefix first", () => {
    expect(fitSize("12 x 250 ml")).toBe("12 x 250 ml");
    expect(fitSize("100 x 1.25 L")).toBe("100 x 1.25 L");
    expect(fitSize("100 x 1000 ml")).toBe("1000 ml");
    expect(fitSize("")).toBe("");
  });
  it("sizeOf prefers what was typed, else the scanned size", () => {
    expect(sizeOf({ unit: "10sachets", barcode: "1" }, { "1": "45 g" })).toBe("10 sachets");
    expect(sizeOf({ unit: "", barcode: "1" }, { "1": "45 g" })).toBe("45 g");
    expect(sizeOf({ unit: "", barcode: undefined }, {})).toBe("");
  });
});
