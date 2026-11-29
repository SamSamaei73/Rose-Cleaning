export type Balance = {
  total_pence: number | null;
  received_pence: number;
  outstanding_pence: number | null;
};
export function paymentLabel(
  balance: Balance,
): "Quote required" | "Unpaid" | "Part paid" | "Paid" {
  if (balance.total_pence === null) return "Quote required";
  if (balance.outstanding_pence === 0) return "Paid";
  return balance.received_pence > 0 ? "Part paid" : "Unpaid";
}
// Decimal text -> integer pence, without binary-float rounding or exponent notation.
export function parsePounds(value: string): number {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(value))
    throw new Error(
      "Enter an amount in pounds, with up to two decimal places.",
    );
  const [pounds, pence = ""] = value.split(".");
  const amount = Number(pounds) * 100 + Number(pence.padEnd(2, "0"));
  if (amount <= 0 || amount > 10_000_000)
    throw new Error("Enter an amount between £0.01 and £100,000.");
  return amount;
}
