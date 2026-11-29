"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, Message } from "@/components/ui";
import { londonDate, londonInstant } from "@/lib/scheduling";
import { parsePounds } from "@/lib/payments";
export function OfflinePaymentForm({
  bookingId,
  outstanding,
}: {
  bookingId: string;
  outstanding: number;
}) {
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [key, setKey] = useState("");
  const router = useRouter();
  return (
    <details className="offline-payment">
      <summary>Record offline payment</summary>
      <form
        method="post"
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          setBusy(true);
          const element = e.currentTarget,
            f = new FormData(element),
            idempotency = key || crypto.randomUUID();
          setKey(idempotency);
          try {
            const r = await api<{ message: string }>("admin/offline-payment", {
              booking_id: bookingId,
              idempotency_key: idempotency,
              amount_pence: parsePounds(String(f.get("amount"))),
              received_at: new Date(
                londonInstant(String(f.get("date")), String(f.get("time"))),
              ).toISOString(),
              method: f.get("method"),
              reference: f.get("reference"),
              note: f.get("note"),
            });
            setMessage(r.message);
            element.reset();
            setKey("");
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="small">
          Record money already received outside the website. This creates a
          payment record only. No charge or payment link is created.
        </p>
        <Message error={error} message={message} />
        <div className="grid-2">
          <label>
            Amount received (GBP)
            <input
              name="amount"
              type="number"
              step="0.01"
              min="0.01"
              max={outstanding / 100}
              required
            />
          </label>
          <label>
            Method
            <select name="method">
              <option value="bank_transfer">Bank transfer</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="external_card">Card paid externally</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>
            Date received (London)
            <input
              name="date"
              type="date"
              defaultValue={londonDate()}
              max={londonDate()}
              required
            />
          </label>
          <label>
            Time received (London)
            <input name="time" type="time" defaultValue="00:00" required />
          </label>
        </div>
        <label>
          Reference (optional)
          <input name="reference" maxLength={150} />
        </label>
        <label>
          Note (visible in payment history)
          <textarea name="note" maxLength={1000} />
        </label>
        <label className="check-label">
          <input type="checkbox" required />
          This payment has already been received.
        </label>
        <div>
          <button className="btn" disabled={busy || outstanding <= 0}>
            {busy ? "Recording…" : "Save payment record"}
          </button>
        </div>
      </form>
    </details>
  );
}
