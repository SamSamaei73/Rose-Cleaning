import geography from "@/data/london-boroughs.json";
import { money } from "@/lib/pricing";
import { paymentLabel } from "@/lib/payments";
import { OperationalBookingTable } from "@/components/admin/booking-table";
import { AdminFilters } from "@/components/admin/filters";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { requirePageSession } from "@/lib/server/auth";
import { supabaseServer } from "@/lib/server/supabase";
import { dbError } from "@/lib/server/http";
import { getCatalogue } from "@/lib/server/repository";
import { BookingDetail } from "@/components/booking-detail";
import { CatalogueEditor } from "@/components/catalogue-editor";
import { OperationsSettings } from "@/components/operations-settings";
import { SupportInbox } from "@/components/support-inbox";
import { CleanersPage } from "@/components/admin/cleaners-page";
import { StaffRoleEditor } from "@/components/staff-role-editor";
import { PaymentRecords } from "@/components/payment-records";
import { ActionButton } from "@/components/ui";
import { AdminOverview } from "@/components/admin/overview";
import { statusLabels } from "@/lib/status";
import type { Booking, BookingStatus } from "@/lib/types";
import { londonDate } from "@/lib/scheduling";
import OutboxPage from "@/app/(public)/staff/outbox/page";

function cleanerName(value: unknown): string {
  const rows = Array.isArray(value) ? value : [value];
  return rows
    .map((row) =>
      row && typeof row === "object" && "display_name" in row
        ? String(row.display_name)
        : "",
    )
    .join(", ");
}
type Filters = {
  conversation?: string;
  area?: string;
  days?: string;
  q?: string;
  page?: string;
  status?: string;
  from?: string;
  view?: string;
};
function Pager({
  page,
  count,
  path,
  filters,
}: {
  page: number;
  count: number;
  path: string;
  filters: Filters;
}) {
  const href = (p: number) =>
    `${path}?${new URLSearchParams({ ...(Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined)) as Record<string, string>), page: String(p) })}`;
  return (
    <nav className="actions" aria-label="Pagination" style={{ marginTop: 22 }}>
      {page > 0 && (
        <Link className="btn secondary small" href={href(page - 1)}>
          Previous
        </Link>
      )}
      <span>
        Page {page + 1} · {count} records
      </span>
      {(page + 1) * 20 < count && (
        <Link className="btn secondary small" href={href(page + 1)}>
          Next
        </Link>
      )}
    </nav>
  );
}
async function BookingRows({ bookings }: { bookings: Booking[] }) {
  const db = await supabaseServer();
  const [catalogue, cleaners] = await Promise.all([
    getCatalogue(),
    db
      .from("cleaners")
      .select("id,name,active")
      .is("archived_at", null)
      .order("name"),
  ]);
  dbError(cleaners.error);
  return (
    <OperationalBookingTable
      bookings={bookings}
      catalogue={catalogue}
      cleaners={cleaners.data || []}
    />
  );
}
export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<Filters>;
}) {
  const session = await requirePageSession(true);
  const db = await supabaseServer();
  const segments = (await params).section || [];
  const section = segments[0] || "overview";
  const filters = await searchParams;
  const page = Math.max(0, Math.min(10000, Number(filters.page) || 0));
  const q = (filters.q || "").replace(/[^\p{L}\p{N}\s@.+-]/gu, "").slice(0, 80);
  if (section === "bookings" && segments[1])
    return <BookingDetail id={segments[1]} staff />;
  if (section === "account")
    return (
      <div className="stack">
        <h1>Staff account</h1>
        <section className="card stack">
          <h2>{session.user.full_name || "Rose staff"}</h2>
          <p>{session.user.email}</p>
          <p>Role: {session.role.replaceAll("_", " ")}</p>
          <Link className="btn secondary" href="/admin/change-password">
            Change password
          </Link>
        </section>
        {session.role === "super_admin" && (
          <Link className="btn secondary" href="/admin/settings">
            Manage staff access & operational configuration
          </Link>
        )}
      </div>
    );
  if (section === "support")
    return (
      <>
        <h1>Messages</h1>
        <SupportInbox
          key={filters.conversation}
          initialConversation={
            filters.conversation && /^[a-f0-9-]{36}$/.test(filters.conversation)
              ? filters.conversation
              : ""
          }
        />
      </>
    );
  if (section === "outbox") return <OutboxPage />;
  if (section === "catalogue")
    return (
      <>
        <h1>Services & sample pricing</h1>
        <CatalogueEditor catalogue={await getCatalogue(true)} demo={false} />
        {session.role === "super_admin" && (
          <details className="card">
            <summary>Archive a service</summary>
            {(await getCatalogue(true)).services
              .filter((s) => s.active)
              .map((s) => (
                <div className="actions" key={s.id}>
                  <span>{s.name}</span>
                  <ActionButton
                    path="admin/archive"
                    body={{ entity: "services", id: s.id }}
                    confirmMessage="Archive this service while preserving existing booking snapshots?"
                  >
                    Archive
                  </ActionButton>
                </div>
              ))}
          </details>
        )}
      </>
    );
  if (section === "cleaners")
    return (
      <CleanersPage
        id={segments[1]}
        page={page}
        q={q}
        status={filters.status}
      />
    );
  if (section === "settings") {
    const [cleaners, requests, profiles] = await Promise.all([
      db.from("cleaners").select("*").limit(100),
      db
        .from("account_requests")
        .select("*,profiles(full_name,email)")
        .order("created_at", { ascending: false })
        .range(page * 20, page * 20 + 19),
      session.role === "super_admin"
        ? db
            .from("profiles")
            .select("id,email")
            .order("email")
            .range(page * 20, page * 20 + 19)
        : Promise.resolve({ data: [], error: null }),
    ]);
    [cleaners, requests, profiles].forEach((r) => dbError(r.error));
    return (
      <>
        <h1>Operational settings</h1>
        <OperationsSettings
          availability={(await getCatalogue()).availability}
          cleaners={cleaners.data || []}
          requests={requests.data || []}
        />
        {session.role === "super_admin" && (
          <StaffRoleEditor users={profiles.data || []} />
        )}
        <p className="notice">
          Customer reliability scoring is unconfigured. No automatic scores or
          penalties are applied. Permanent erasure requires a separately
          authorised account-data workflow.
        </p>
      </>
    );
  }
  if (section === "payments") {
    const result = await db
      .from("payment_records")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * 20, page * 20 + 19);
    dbError(result.error);
    return (
      <>
        <h1>Payments</h1>
        <PaymentRecords payments={result.data || []} />
        <Pager
          page={page}
          count={result.count || 0}
          path="/admin/payments"
          filters={filters}
        />
      </>
    );
  }
  if (section === "feedback") {
    let complaintQuery = db
      .from("complaints")
      .select("*,profiles(full_name)", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * 20, page * 20 + 19);
    if (["open", "in_review", "resolved"].includes(filters.status || ""))
      complaintQuery = complaintQuery.eq("status", filters.status!);
    const [complaints, feedback] = await Promise.all([
      complaintQuery,
      db
        .from("booking_feedback")
        .select("*,profiles(full_name)", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(page * 20, page * 20 + 19),
    ]);
    dbError(complaints.error);
    dbError(feedback.error);
    return (
      <>
        <h1>Feedback & complaints</h1>
        <form className="actions">
          <label>
            Complaint status
            <select name="status" defaultValue={filters.status}>
              <option value="">All</option>
              <option value="open">Open</option>
              <option value="in_review">In review</option>
              <option value="resolved">Resolved</option>
            </select>
          </label>
          <button className="btn secondary">Filter</button>
        </form>
        <h2 className="sub-heading">Complaints</h2>
        {complaints.data?.map((c) => (
          <article className="card stack" key={c.id}>
            <strong>
              {c.profiles?.full_name} · {c.status}
            </strong>
            <p>{c.body}</p>
            <Link
              className="btn secondary small"
              href={`/admin/bookings/${c.booking_id}`}
            >
              Review and respond
            </Link>
          </article>
        ))}
        {!complaints.data?.length && <p>No complaints to show.</p>}
        <h2 className="sub-heading">Private service feedback</h2>
        {feedback.data?.map((f) => (
          <article className="card" key={f.id}>
            <strong>
              {f.profiles?.full_name} · {f.rating} / 5
            </strong>
            <p>{f.comment}</p>
            <Link
              className="text-link"
              href={`/admin/bookings/${f.booking_id}`}
            >
              Booking details
            </Link>
          </article>
        ))}
        <Pager
          page={page}
          count={Math.max(complaints.count || 0, feedback.count || 0)}
          path="/admin/feedback"
          filters={filters}
        />
      </>
    );
  }
  if (section === "customers" && segments[1]) {
    const id = segments[1];
    const profile = await db
      .from("profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    dbError(profile.error);
    if (!profile.data) notFound();
    const [
      addresses,
      bookings,
      payments,
      feedback,
      complaints,
      conversations,
      completed,
    ] = await Promise.all([
      db.from("addresses").select("*").eq("customer_id", id),
      db
        .from("bookings")
        .select("*", { count: "exact" })
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .range(page * 20, page * 20 + 19),
      db
        .from("payment_records")
        .select("*")
        .eq("customer_id", id)
        .range(page * 20, page * 20 + 19),
      db
        .from("booking_feedback")
        .select("*")
        .eq("customer_id", id)
        .range(page * 20, page * 20 + 19),
      db
        .from("complaints")
        .select("*")
        .eq("customer_id", id)
        .range(page * 20, page * 20 + 19),
      db
        .from("support_conversations")
        .select("*")
        .eq("customer_id", id)
        .order("updated_at", { ascending: false })
        .range(page * 20, page * 20 + 19),
      db
        .from("bookings")
        .select("id", { count: "exact", head: true })
        .eq("customer_id", id)
        .eq("status", "completed"),
    ]);
    [
      addresses,
      bookings,
      payments,
      feedback,
      complaints,
      conversations,
      completed,
    ].forEach((r) => dbError(r.error));
    const customerBalance = await db
      .from("customer_balances")
      .select("*")
      .eq("customer_id", id)
      .maybeSingle();
    dbError(customerBalance.error);
    const balance = customerBalance.data;
    return (
      <div className="stack">
        <h1>{profile.data.full_name || "Customer"}</h1>
        <p>
          {profile.data.email} · {profile.data.phone}
        </p>
        <p>
          {completed.count || 0} completed bookings · Customer reliability
          score: unconfigured
        </p>
        <h2>Saved addresses</h2>
        {addresses.data?.map((a) => (
          <p className="card" key={a.id}>
            {a.label}
            {a.is_default ? " · Default" : ""}
            <br />
            {a.address}
            <br />
            {a.postcode}
          </p>
        ))}
        <h2>Bookings & status history</h2>
        <p>
          Open a booking for its append-only timeline, private photos and
          protected instructions.
        </p>
        <BookingRows bookings={bookings.data || []} />
        <Pager
          page={page}
          count={bookings.count || 0}
          path={`/admin/customers/${id}`}
          filters={filters}
        />
        <h2>Payments</h2>
        {balance && (
          <section className="card stack">
            <span className="status">{paymentLabel(balance)}</span>
            <div className="payment-totals">
              <div>
                <small>Total amount due</small>
                <strong>{money(balance.total_pence)}</strong>
              </div>
              <div>
                <small>Received</small>
                <strong>{money(balance.received_pence)}</strong>
              </div>
              <div>
                <small>Outstanding</small>
                <strong>{money(balance.outstanding_pence)}</strong>
              </div>
            </div>
            <p className="small">
              All booking quotes · Test payments excluded.{" "}
              {balance.unquoted_bookings > 0 &&
                `${balance.unquoted_bookings} bookings still require a quote.`}{" "}
              Open a booking to record an offline payment.
            </p>
          </section>
        )}
        <PaymentRecords payments={payments.data || []} staff />
        <h2>Private feedback</h2>
        {feedback.data?.map((f) => (
          <p className="card" key={f.id}>
            {f.rating}/5 · {f.comment}
          </p>
        ))}
        <h2>Complaints</h2>
        {complaints.data?.map((c) => (
          <p className="card" key={c.id}>
            {c.status} · {c.body}{" "}
            <Link
              className="text-link"
              href={`/admin/bookings/${c.booking_id}`}
            >
              Review
            </Link>
          </p>
        ))}
        <h2>Communication history</h2>
        {conversations.data?.map((c) => (
          <p key={c.id}>
            {c.subject} · {c.status} ·{" "}
            {new Date(c.updated_at).toLocaleString("en-GB", {
              timeZone: "Europe/London",
            })}
          </p>
        ))}
        <Link className="btn secondary" href="/admin/support">
          Open support inbox
        </Link>
      </div>
    );
  }
  if (section === "customers") {
    let query = db
      .from("admin_customers")
      .select("id,full_name,email,phone,area_code,mapping_note", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(page * 20, page * 20 + 19);
    if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
    if (filters.area && /^(unmapped|E090000[0-9]{2})$/.test(filters.area))
      query = query.eq("area_code", filters.area);
    const result = await query;
    dbError(result.error);
    return (
      <>
        <h1>Customers</h1>
        <AdminFilters />
        {filters.area && (
          <p className="notice">
            Area filter:{" "}
            {geography.areas.find((a) => a.code === filters.area)?.name ||
              "Unmapped / outside London"}
            .{" "}
            <Link className="text-link" href="/admin/customers">
              Show all customers
            </Link>
          </p>
        )}
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Area</th>
              </tr>
            </thead>
            <tbody>
              {result.data?.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link
                      className="text-link"
                      href={`/admin/customers/${c.id}`}
                    >
                      {c.full_name || "View account"}
                    </Link>
                  </td>
                  <td>{c.email}</td>
                  <td>{c.phone}</td>
                  <td>
                    {geography.areas.find((a) => a.code === c.area_code)
                      ?.name ||
                      c.mapping_note ||
                      "Unmapped"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager
          page={page}
          count={result.count || 0}
          path="/admin/customers"
          filters={filters}
        />
      </>
    );
  }
  if (section === "calendar") {
    const from = /^\d{4}-\d{2}-\d{2}$/.test(filters.from || "")
      ? filters.from!
      : londonDate();
    const days = filters.view === "day" ? 1 : 7;
    const end = new Date(
      Date.parse(`${from}T12:00:00Z`) + (days - 1) * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    const result = await db
      .from("bookings")
      .select("*", { count: "exact" })
      .gte("draft->>date", from)
      .lte("draft->>date", end)
      .order("scheduled_start")
      .range(page * 20, page * 20 + 19);
    dbError(result.error);
    const ids = (result.data || []).map((b) => b.id);
    const allocations = ids.length
      ? await db
          .from("cleaner_allocations")
          .select(
            "booking_id,cleaner_id,starts_at,ends_at,cleaners(display_name)",
          )
          .in("booking_id", ids)
          .is("released_at", null)
      : { data: [], error: null };
    dbError(allocations.error);
    return (
      <>
        <h1>Team calendar</h1>
        <AdminFilters schedule />
        <p>
          Europe/London · Confirmed allocations reserve every required team
          member. Pending requests do not reserve a slot.
        </p>
        <BookingRows bookings={result.data || []} />
        <h2 className="sub-heading">Cleaner allocations</h2>
        {allocations.data?.map((a) => (
          <p className="card" key={`${a.booking_id}-${a.cleaner_id}`}>
            {cleanerName(a.cleaners)} ·{" "}
            {new Date(a.starts_at).toLocaleString("en-GB", {
              timeZone: "Europe/London",
            })}{" "}
            –{" "}
            {new Date(a.ends_at).toLocaleString("en-GB", {
              timeZone: "Europe/London",
            })}
          </p>
        ))}
        <Pager
          page={page}
          count={result.count || 0}
          path="/admin/calendar"
          filters={filters}
        />
      </>
    );
  }
  if (section === "bookings") {
    let query = db
      .from("bookings")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * 20, page * 20 + 19);
    if (q)
      query = query.or(
        `customer_name.ilike.%${q}%,customer_email.ilike.%${q}%`,
      );
    if (filters.status && filters.status in statusLabels)
      query = query.eq("status", filters.status as BookingStatus);
    const result = await query;
    dbError(result.error);
    return (
      <>
        <h1>Bookings</h1>
        <AdminFilters bookings />
        <BookingRows bookings={result.data || []} />
        <Pager
          page={page}
          count={result.count || 0}
          path="/admin/bookings"
          filters={filters}
        />
      </>
    );
  }
  if (section !== "overview") notFound();
  return (
    <AdminOverview
      days={
        [7, 30, 90].includes(Number(filters.days)) ? Number(filters.days) : 30
      }
      table={(bookings) => <BookingRows bookings={bookings} />}
    />
  );
}
