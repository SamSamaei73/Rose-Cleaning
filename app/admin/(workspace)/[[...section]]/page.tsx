import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { requirePageSession } from "@/lib/server/auth";
import { supabaseServer } from "@/lib/server/supabase";
import { dbError } from "@/lib/server/http";
import { getCatalogue } from "@/lib/server/repository";
import { BookingDetail } from "@/components/booking-detail";
import { Status } from "@/components/booking-list";
import { CatalogueEditor } from "@/components/catalogue-editor";
import { OperationsSettings } from "@/components/operations-settings";
import { SupportInbox } from "@/components/support-inbox";
import { CleanerEditor, type CleanerRecord } from "@/components/cleaner-editor";
import { StaffRoleEditor } from "@/components/staff-role-editor";
import { PaymentRecords } from "@/components/payment-records";
import { ActionButton } from "@/components/ui";
import { unreadSupport } from "@/lib/server/account-records";
import { statusLabels } from "@/lib/status";
import type { Booking, BookingStatus } from "@/lib/types";
import { londonDate, dateLabel } from "@/lib/scheduling";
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
function Search({
  filters,
  bookings = false,
}: {
  filters: Filters;
  bookings?: boolean;
}) {
  return (
    <form className="filter-bar">
      <label>
        Search
        <input
          name="q"
          defaultValue={filters.q}
          maxLength={80}
          placeholder="Name or email"
        />
      </label>
      {bookings && (
        <label>
          Status
          <select name="status" defaultValue={filters.status || ""}>
            <option value="">All statuses</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <button className="btn secondary">Apply filters</button>
    </form>
  );
}
function BookingRows({ bookings }: { bookings: Booking[] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table>
        <thead>
          <tr>
            <th>Reference / customer</th>
            <th>Service / date</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id}>
              <td>
                <Link className="text-link" href={`/admin/bookings/${b.id}`}>
                  {b.id.slice(0, 8)} · {b.customer_name}
                </Link>
              </td>
              <td>
                {b.quote.service}
                <br />
                {dateLabel(b.draft.date)}
              </td>
              <td>
                <Status status={b.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!bookings.length && <p className="card">No matching bookings.</p>}
    </div>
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
        {session.role === "super_admin" && <Link className="btn secondary" href="/admin/settings">Manage staff access & operational configuration</Link>}
      </div>
    );
  if (section === "support")
    return (
      <>
        <h1>Messages</h1>
        <SupportInbox />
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
  if (section === "cleaners") {
    const result = await db
      .from("cleaners")
      .select("*", { count: "exact" })
      .order("name")
      .range(page * 20, page * 20 + 19);
    dbError(result.error);
    const exceptions = await db
      .from("cleaner_exceptions")
      .select("*,cleaners(display_name)")
      .order("starts_at", { ascending: false })
      .range(page * 20, page * 20 + 19);
    dbError(exceptions.error);
    return (
      <>
        <h1>Rose cleaners</h1>
        <p>
          Internal team records. Cleaners do not have customer accounts or
          dashboards.
        </p>
        <CleanerEditor
          cleaners={result.data as CleanerRecord[]}
          services={(await getCatalogue(true)).services}
          superAdmin={session.role === "super_admin"}
        />
        <Pager
          page={page}
          count={result.count || 0}
          path="/admin/cleaners"
          filters={filters}
        />
        <h2 className="sub-heading">Availability exceptions</h2>
        {exceptions.data?.map((e) => (
          <p className="card" key={e.id}>
            {e.cleaners?.display_name} ·{" "}
            {new Date(e.starts_at).toLocaleString("en-GB", {
              timeZone: "Europe/London",
            })}{" "}
            –{" "}
            {new Date(e.ends_at).toLocaleString("en-GB", {
              timeZone: "Europe/London",
            })}
            <br />
            {e.reason}
          </p>
        ))}
      </>
    );
  }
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
        <PaymentRecords payments={payments.data || []} />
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
      .from("profiles")
      .select("id,full_name,email,phone", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * 20, page * 20 + 19);
    if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
    const result = await query;
    dbError(result.error);
    return (
      <>
        <h1>Customers</h1>
        <Search filters={filters} />
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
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
        <form className="actions">
          <label>
            From
            <input type="date" name="from" defaultValue={from} />
          </label>
          <label>
            View
            <select name="view" defaultValue={filters.view || "week"}>
              <option value="day">Day</option>
              <option value="week">Week</option>
            </select>
          </label>
          <button className="btn secondary">Show schedule</button>
        </form>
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
        <Search filters={filters} bookings />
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
  const [pending, today, active, support, queue] = await Promise.all([
    db
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .in("status", [
        "pending",
        "pending_confirmation",
        "pending_review",
        "contacting_customer",
      ]),
    db
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("draft->>date", londonDate())
      .in("status", ["confirmed", "in_progress"]),
    db
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("status", "in_progress"),
    db
      .from("support_conversations")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
    db
      .from("bookings")
      .select("*")
      .in("status", [
        "pending",
        "pending_confirmation",
        "pending_review",
        "contacting_customer",
        "awaiting_customer",
      ])
      .order("created_at")
      .limit(20),
  ]);
  [pending, today, active, support, queue].forEach((r) => dbError(r.error));
  const unread = await unreadSupport(session, true);
  return (
    <>
      <h1>Rose operations</h1>
      <p>Review requests and follow today’s work.</p>
      <div className="metrics">
        {[
          ["Awaiting review", pending.count],
          ["Today’s jobs", today.count],
          ["Cleaning in progress", active.count],
          ["Unread support messages", unread],
          ["Open support conversations", support.count],
        ].map(([label, value]) => (
          <div className="metric" key={label}>
            <span className="metric-label">{label}</span>
            <strong>{value || 0}</strong>
          </div>
        ))}
      </div>
      <h2 className="sub-heading">Request queue</h2>
      <BookingRows bookings={queue.data || []} />
    </>
  );
}
