import { describe, it, expect } from "vitest";
import { soldInPH } from "./ph-sold.mjs";

describe("soldInPH", () => {
  it("keeps rows tagged as sold in the Philippines", () => expect(soldInPH({ countries: "en:japan,en:philippines" })).toBe(true));
  it("keeps imports bought at Philippine chains or places", () => {
    expect(soldInPH({ countries: "en:south-korea", stores: "Puregold" })).toBe(true);
    expect(soldInPH({ countries: "en:united-states", stores: "S&R" })).toBe(true);
    expect(soldInPH({ countries: "en:japan", places: "Makati, Metro Manila" })).toBe(true);
    expect(soldInPH({ countries: "en:japan", stores: "7-Eleven", places: "Cebu City" })).toBe(true);
  });
  it("ignores foreign stores that share a name", () => {
    expect(soldInPH({ countries: "en:germany", stores: "Metro" })).toBe(false);
    expect(soldInPH({ countries: "en:japan", stores: "7-Eleven, Watsons" })).toBe(false);
    expect(soldInPH({ countries: "en:france", stores: "Carrefour", places: "Paris" })).toBe(false);
    expect(soldInPH({})).toBe(false);
    expect(soldInPH({ countries: "en:uganda", stores: "Shopwise", places: "Kampala in Uganda" })).toBe(false);
    expect(soldInPH({ countries: "en:new-zealand", stores: "The Philippines Bakery Ltd" })).toBe(false);
    expect(soldInPH({ countries: "en:france", places: "Italia,Spain,Argentina - Español,Canada - English,Chile - Español,Philippines - English,Peru - Español" })).toBe(false);
  });
});
