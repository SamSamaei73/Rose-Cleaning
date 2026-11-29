import { requirePageSession } from "@/lib/server/auth";
import { supabaseServer } from "@/lib/server/supabase";
import { isDemo } from "@/lib/server/config";
import { dbError } from "@/lib/server/http";
import { PaymentRecords } from "@/components/payment-records";
import Link from "@/components/app-link";
export default async function Payments({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await requirePageSession();
  const page = Math.max(0, Number((await searchParams).page) || 0);
  const result = isDemo()
    ? { data: [], error: null, count: 0 }
    : await (
        await supabaseServer()
      )
        .from("payment_records")
        .select("*", { count: "exact" })
        .eq("customer_id", session.user.id)
        .order("created_at", { ascending: false })
        .range(page * 20, page * 20 + 19);
  dbError(result.error);
  return (
    <>
      <h1>Payments & receipts</h1>
      <PaymentRecords payments={result.data || []} />
      <div className="actions">
        {page > 0 && (
          <Link
            href={`/dashboard/payments?page=${page - 1}`}
            className="btn secondary"
          >
            Previous
          </Link>
        )}
        {(page + 1) * 20 < (result.count || 0) && (
          <Link
            href={`/dashboard/payments?page=${page + 1}`}
            className="btn secondary"
          >
            Next
          </Link>
        )}
      </div>
    </>
  );
}
