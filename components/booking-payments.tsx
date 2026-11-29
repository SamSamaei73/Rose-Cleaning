import { supabaseServer } from "@/lib/server/supabase";
import { dbError } from "@/lib/server/http";
import { money } from "@/lib/pricing";
import { paymentLabel } from "@/lib/payments";
import { PaymentRecords } from "./payment-records";
import { OfflinePaymentForm } from "./admin/offline-payment-form";
export async function BookingPayments({
  id,
  staff,
}: {
  id: string;
  staff: boolean;
}) {
  const db = await supabaseServer();
  const [balance, records] = await Promise.all([
    db.from("booking_balances").select("*").eq("booking_id", id).single(),
    db
      .from("payment_records")
      .select("*")
      .eq("booking_id", id)
      .order("created_at", { ascending: false }),
  ]);
  dbError(balance.error);
  dbError(records.error);
  const b = balance.data;
  return (
    <section id="payments" className="card stack">
      <div className="section-heading">
        <h2>Payments</h2>
        <span className="status">{paymentLabel(b)}</span>
      </div>
      <div className="payment-totals">
        <div>
          <small>Total amount due</small>
          <strong>{money(b.total_pence)}</strong>
        </div>
        <div>
          <small>Amount received</small>
          <strong>{money(b.received_pence)}</strong>
        </div>
        <div>
          <small>Outstanding</small>
          <strong>
            {b.total_pence === null
              ? "Quote required"
              : money(b.outstanding_pence)}
          </strong>
        </div>
      </div>
      <p className="small">
        Payments are arranged directly with Rose. Completing a visit does not
        change its payment status. Test transactions are excluded from the
        balance.
      </p>
      {staff && b.total_pence !== null && b.outstanding_pence > 0 && (
        <OfflinePaymentForm bookingId={id} outstanding={b.outstanding_pence} />
      )}
      <PaymentRecords payments={records.data || []} staff={staff} />
    </section>
  );
}
