import Link from "@/components/app-link";
import { requirePageSession } from "@/lib/server/auth";
import { supabaseServer } from "@/lib/server/supabase";
import { dbError } from "@/lib/server/http";
import { isDemo } from "@/lib/server/config";
import { listBookings } from "@/lib/server/repository";
import { BookingList } from "./booking-list";
export async function CustomerBookingsPage({
  history = false,
  page = 0,
}: {
  history?: boolean;
  page?: number;
}) {
  const session = await requirePageSession();
  const closed = ["completed", "cancelled", "declined", "rejected"];
  const current = Math.max(0, Math.min(10000, page || 0));
  let bookings, count;
  if (isDemo()) {
    const all = (await listBookings(session)).filter(
      (b) =>
        b.customer_id === session.user.id &&
        closed.includes(b.status) === history,
    );
    bookings = all.slice(current * 20, current * 20 + 20);
    count = all.length;
  } else {
    let query = (await supabaseServer())
      .from("bookings")
      .select("*", { count: "exact" })
      .eq("customer_id", session.user.id)
      .order("created_at", { ascending: false })
      .range(current * 20, current * 20 + 19);
    query = history
      ? query.in("status", closed)
      : query.not("status", "in", `(${closed.join(",")})`);
    const result = await query;
    dbError(result.error);
    bookings = result.data || [];
    count = result.count || 0;
  }
  const base = history ? "/dashboard/history" : "/dashboard/bookings";
  return (
    <>
      <div className="portal-heading">
        <div>
          <h1>{history ? "Your cleaning history" : "Your bookings"}</h1>
          <p>
            {history
              ? "Completed, cancelled and declined visits, with their original details."
              : "Active requests and upcoming appointments."}
          </p>
        </div>
        <Link className="btn" href="/dashboard/services">
          Request a clean
        </Link>
      </div>
      <BookingList bookings={bookings} />
      <nav className="actions" aria-label="Booking pages">
        {current > 0 && (
          <Link className="btn secondary" href={`${base}?page=${current - 1}`}>
            Previous
          </Link>
        )}
        <span>{count} records</span>
        {(current + 1) * 20 < count && (
          <Link className="btn secondary" href={`${base}?page=${current + 1}`}>
            Next
          </Link>
        )}
      </nav>
    </>
  );
}
