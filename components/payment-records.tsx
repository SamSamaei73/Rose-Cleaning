import { money } from "@/lib/pricing";
export type PaymentRecord = {
  id: string;
  booking_id: string;
  amount_pence: number;
  status: string;
  test_mode: boolean;
  receipt_url: string | null;
  created_at: string;
};
export function PaymentRecords({ payments }: { payments: PaymentRecord[] }) {
  return payments.length ? (
    <div className="stack">
      {payments.map((p) => (
        <article className="card" key={p.id}>
          <strong>
            {money(p.amount_pence)} · {p.status}
          </strong>
          <p>
            Booking {p.booking_id.slice(0, 8)}
            {p.test_mode ? " · Test payment" : ""}
          </p>
          <p>
            {new Date(p.created_at).toLocaleString("en-GB", {
              timeZone: "Europe/London",
            })}
          </p>
          {p.receipt_url?.startsWith("https://") && (
            <a
              className="btn secondary small"
              href={p.receipt_url}
              target="_blank"
              rel="noreferrer"
            >
              View receipt
            </a>
          )}
        </article>
      ))}
    </div>
  ) : (
    <div className="card">
      <h2 style={{ fontSize: 22 }}>No payment records</h2>
      <p>
        No payment is taken when a request is submitted or a visit is completed.
        Available payment records and receipts will appear here.
      </p>
    </div>
  );
}
