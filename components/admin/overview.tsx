import Link from "@/components/app-link";
import { requireSession } from "@/lib/server/auth";
import { supabaseAdmin, supabaseServer } from "@/lib/server/supabase";
import { refreshCustomerAreas } from "@/lib/server/customer-geography";
import { dbError } from "@/lib/server/http";
import { CustomerMap } from "./customer-map";
import { Status } from "@/components/booking-list";
import { londonDate, dateLabel } from "@/lib/scheduling";
import type { Booking } from "@/lib/types";
export async function AdminOverview({
  days,
  table,
}: {
  days: number;
  table: (bookings: Booking[]) => React.ReactNode;
}) {
  const session = await requireSession(true);
  await refreshCustomerAreas();
  const db = await supabaseServer();
  const [stats, requests, bookings] = await Promise.all([
    supabaseAdmin().rpc("admin_overview", {
      p_actor: session.user.id,
      p_days: days,
    }),
    db
      .from("bookings")
      .select("*")
      .in("status", [
        "pending_review",
        "pending",
        "pending_confirmation",
        "contacting_customer",
        "awaiting_customer",
      ])
      .order("created_at")
      .limit(3),
    db
      .from("bookings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);
  [stats, requests, bookings].forEach((r) => dbError(r.error));
  const data = stats.data;
  return (
    <div className="stack">
      <div className="section-heading">
        <div>
          <h1>Overview</h1>
          <p className="muted">Your team, customers and upcoming work.</p>
        </div>
        <div className="period-switch" aria-label="Reporting period">
          {[7, 30, 90].map((n) => (
            <Link
              href={`/admin?days=${n}`}
              aria-current={days === n ? "page" : undefined}
              key={n}
            >
              {n} days
            </Link>
          ))}
        </div>
      </div>
      <div className="overview-grid">
        <div className="stack">
          <section className="stats-grid" aria-label="Operational statistics">
            {[
              ["Cleaners", data.cleaners, "Active now"],
              ["Active jobs", data.active, "In progress now"],
              ["Awaiting review", data.pending, "Current requests"],
              ["Completed jobs", data.completed, `Last ${days} days`],
              ["New customers", data.newCustomers, `Last ${days} days`],
              ["New cleaners", data.newCleaners, `Last ${days} days`],
            ].map(([label, value, period]) => (
              <article className="card stat" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
                <small>{period}</small>
              </article>
            ))}
          </section>
          <p className="small reporting-note">
            Period: {dateLabel(londonDate(new Date(data.since)))} to today ·
            Europe/London.
            {data.unknownCleanerDates > 0 &&
              ` ${data.unknownCleanerDates} existing cleaner records have no recorded creation date and are excluded from new-cleaner totals.`}
          </p>
          <section className="card action-requests">
            <div className="section-heading">
              <h2>Needs attention</h2>
              <Link
                className="text-link"
                href="/admin/bookings?status=pending_review"
              >
                View requests →
              </Link>
            </div>
            {requests.data?.length ? (
              requests.data.map((b: Booking) => (
                <Link
                  className="request-row"
                  href={`/admin/bookings/${b.id}`}
                  key={b.id}
                >
                  <div>
                    <strong>{b.customer_name}</strong>
                    <small>
                      {b.quote.service} · {dateLabel(b.draft.date)}
                    </small>
                  </div>
                  <Status status={b.status} />
                </Link>
              ))
            ) : (
              <p className="muted">No requests need review.</p>
            )}
            <Link className="text-link" href="/admin/feedback">
              Feedback & complaints →
            </Link>
          </section>
        </div>
        <CustomerMap counts={data.areas} />
      </div>
      <section className="card">
        <div className="section-heading">
          <div>
            <h2>Recent bookings</h2>
            <p className="small">Latest 8 requests · All statuses</p>
          </div>
          <Link className="text-link" href="/admin/bookings">
            View all →
          </Link>
        </div>
        {table(bookings.data || [])}
      </section>
    </div>
  );
}
