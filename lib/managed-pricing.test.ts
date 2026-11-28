import { describe, expect, it } from "vitest";
import { demoCatalogue } from "./catalogue";
import { calculateQuote } from "./pricing";
import { canTransition } from "./status";
import type { BookingDraft } from "./types";
const draft: BookingDraft = {
  serviceId: "regular",
  propertyType: "flat",
  bedrooms: 1,
  bathrooms: 1,
  address: "10 Example Road",
  postcode: "SW1A 1AA",
  date: "2026-11-29",
  windowId: "morning",
  extras: [],
  notes: "",
  pets: "",
  access: "",
};
function catalogue() {
  const c = structuredClone(demoCatalogue);
  c.services[0].form_config = {
    allowHours: true,
    minHours: 2,
    maxHours: 6,
    frequencies: ["weekly"],
    extras: ["oven"],
    propertyTypes: ["flat", "house"],
  };
  return c;
}
describe("configured service prices", () => {
  it("uses selected hours and charges extra duration separately", () => {
    const c = catalogue();
    const q = calculateQuote({ ...draft, hours: 3, extras: ["oven"] }, c);
    expect(q.durationMinutes).toBe(210);
    expect(q.totalPence).toBe(3 * 2600 + 2600);
  });
  it("adds database date adjustments and explicit frequency discounts", () => {
    const c = catalogue();
    c.pricing.dateAdjustments = [
      { label: "Sunday", pence: 1000, weekdays: [0] },
    ];
    c.pricing.frequencyAdjustments = { weekly: -500 };
    const base = calculateQuote(draft, c);
    const q = calculateQuote({ ...draft, frequency: "weekly" }, c);
    expect(q.totalPence).toBe(base.totalPence! - 500);
    expect(
      q.lines.some((l) => l.label === "Sunday" && l.totalPence === 1000),
    ).toBe(true);
  });
  it("rejects incompatible options and quote-only services", () => {
    const c = catalogue();
    expect(() => calculateQuote({ ...draft, extras: ["fridge"] }, c)).toThrow();
    expect(() =>
      calculateQuote({ ...draft, frequency: "invented" }, c),
    ).toThrow();
    expect(() => calculateQuote({ ...draft, hours: 8 }, c)).toThrow();
    c.services[0].bookable = false;
    expect(() => calculateQuote(draft, c)).toThrow();
  });
  it("does not change an accepted quote when configuration changes", () => {
    const c = catalogue();
    const q = calculateQuote(draft, c);
    const snapshot = structuredClone(q);
    c.pricing.services.regular.hourlyPence += 500;
    calculateQuote(draft, c);
    expect(q).toEqual(snapshot);
  });
});
describe("controlled workflow", () => {
  it("requires staff to start before completion", () => {
    expect(canTransition("confirmed", "completed", "admin")).toBe(false);
    expect(canTransition("confirmed", "in_progress", "admin")).toBe(true);
    expect(canTransition("in_progress", "completed", "admin")).toBe(true);
    expect(canTransition("confirmed", "in_progress", "customer")).toBe(false);
  });
});
