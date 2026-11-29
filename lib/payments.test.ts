import { describe, it, expect } from "vitest";
import { parsePounds, paymentLabel } from "./payments";
describe("offline payment accounting", () => {
  it("parses exact integer pence", () => {
    expect(parsePounds("0.29")).toBe(29);
    expect(parsePounds("1234.5")).toBe(123450);
  });
  it("rejects rounded, negative, exponential and excessive inputs", () => {
    for (const amount of ["-1", "1.001", "1e3", "0", "100000.01", "NaN"])
      expect(() => parsePounds(amount)).toThrow();
  });
  it("uses received balance, independent of job completion", () => {
    expect(
      paymentLabel({
        total_pence: 10000,
        received_pence: 0,
        outstanding_pence: 10000,
      }),
    ).toBe("Unpaid");
    expect(
      paymentLabel({
        total_pence: 10000,
        received_pence: 5000,
        outstanding_pence: 5000,
      }),
    ).toBe("Part paid");
    expect(
      paymentLabel({
        total_pence: 10000,
        received_pence: 10000,
        outstanding_pence: 0,
      }),
    ).toBe("Paid");
    expect(
      paymentLabel({
        total_pence: null,
        received_pence: 0,
        outstanding_pence: null,
      }),
    ).toBe("Quote required");
  });
});
