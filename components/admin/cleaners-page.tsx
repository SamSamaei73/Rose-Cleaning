import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { requirePageSession } from "@/lib/server/auth";
import { supabaseServer } from "@/lib/server/supabase";
import { getCatalogue } from "@/lib/server/repository";
import { dbError } from "@/lib/server/http";
import { CleanerEditor, type CleanerRecord } from "@/components/cleaner-editor";
import { AdminFilters } from "./filters";
import { CleanerDocuments } from "./cleaner-documents";
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export async function CleanersPage({
  id,
  page,
  q,
  status,
}: {
  id?: string;
  page: number;
  q: string;
  status?: string;
}) {
  const session = await requirePageSession(true),
    db = await supabaseServer();
  if (id) {
    if (id !== "new" && !/^[a-f0-9-]{36}$/.test(id)) notFound();
    const record =
      id === "new"
        ? { data: null, error: null }
        : await db.from("cleaners").select("*").eq("id", id).maybeSingle();
    dbError(record.error);
    if (id !== "new" && !record.data) notFound();
    const [details, exceptions, documents, checks] =
      id === "new"
        ? [
            { data: null, error: null },
            { data: [], error: null },
            { data: [], error: null },
            { data: [], error: null },
          ]
        : await Promise.all([
            db
              .from("cleaner_details")
              .select("*")
              .eq("cleaner_id", id)
              .maybeSingle(),
            db
              .from("cleaner_exceptions")
              .select("*")
              .eq("cleaner_id", id)
              .order("starts_at", { ascending: false })
              .range(page * 20, page * 20 + 19),
            session.role === "super_admin"
              ? db
                  .from("cleaner_documents")
                  .select("id,label,created_at")
                  .eq("cleaner_id", id)
                  .order("created_at", { ascending: false })
                  .range(page * 20, page * 20 + 19)
              : Promise.resolve({ data: [], error: null }),
            session.role === "super_admin"
              ? db
                  .from("cleaner_checks")
                  .select("*")
                  .eq("cleaner_id", id)
                  .order("created_at", { ascending: false })
                  .range(page * 20, page * 20 + 19)
              : Promise.resolve({ data: [], error: null }),
          ]);
    [details, exceptions, documents, checks].forEach((r) => dbError(r.error));
    return (
      <div className="stack cleaner-detail">
        <Link className="text-link" href="/admin/cleaners">
          ← All cleaners
        </Link>
        <h1>{record.data?.name || "Add cleaner"}</h1>
        <CleanerEditor
          cleaners={
            record.data
              ? [{ ...record.data, ...details.data } as CleanerRecord]
              : []
          }
          services={(await getCatalogue(true)).services}
          superAdmin={session.role === "super_admin"}
        />
        {id !== "new" && (
          <section className="card">
            <h2>Availability exceptions</h2>
            {exceptions.data?.length ? (
              exceptions.data.map((e) => (
                <p key={e.id}>
                  {new Date(e.starts_at).toLocaleString("en-GB", {
                    timeZone: "Europe/London",
                  })}{" "}
                  –{" "}
                  {new Date(e.ends_at).toLocaleString("en-GB", {
                    timeZone: "Europe/London",
                  })}
                  <br />
                  <small>{e.reason}</small>
                </p>
              ))
            ) : (
              <p className="muted">No time off recorded.</p>
            )}
          </section>
        )}
        {session.role === "super_admin" && id !== "new" ? (
          <CleanerDocuments
            id={id}
            documents={documents.data || []}
            checks={checks.data || []}
          />
        ) : (
          <p className="notice">
            Personal documents and identity check evidence are restricted to
            super-admins. Document requirements depend on the confirmed
            employment arrangement and role.
          </p>
        )}
        {id !== "new" && (
          <div className="actions">
            {page > 0 && (
              <Link className="text-link" href={`?page=${page - 1}`}>
                Previous records
              </Link>
            )}
            {[exceptions, documents, checks].some(
              (r) => r.data?.length === 20,
            ) && (
              <Link className="text-link" href={`?page=${page + 1}`}>
                Older records →
              </Link>
            )}
          </div>
        )}
      </div>
    );
  }
  let query = db
    .from("cleaners")
    .select("*", { count: "exact" })
    .is("archived_at", null)
    .order("name")
    .range(page * 20, page * 20 + 19);
  if (q) query = query.ilike("name", `%${q}%`);
  if (status && ["active", "onboarding", "inactive"].includes(status))
    query = query.eq("status", status);
  const result = await query;
  dbError(result.error);
  const link = (n: number) =>
    `/admin/cleaners?${new URLSearchParams({ q, status: status || "", page: String(n) })}`;
  return (
    <>
      <div className="section-heading">
        <div>
          <h1>Cleaners</h1>
          <p className="muted">
            Manage the Rose team and working availability.
          </p>
        </div>
        <Link href="/admin/cleaners/new" className="btn">
          + Add cleaner
        </Link>
      </div>
      <AdminFilters cleaners />
      <div className="card table-scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Coverage</th>
              <th>Weekly availability</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {result.data?.map((c: CleanerRecord) => (
              <tr key={c.id}>
                <td>
                  <Link
                    className="table-primary"
                    href={`/admin/cleaners/${c.id}`}
                  >
                    {c.name}
                  </Link>
                  <small className="table-sub">
                    Customer name: {c.display_name}
                  </small>
                </td>
                <td>{c.postcode_prefixes.join(", ") || "Not configured"}</td>
                <td>
                  {Object.entries(c.working_hours)
                    .filter(([, slots]) => slots.length)
                    .map(([day, slots]) => (
                      <small className="table-sub" key={day}>
                        {days[Number(day)]}{" "}
                        {slots.map((h) => `${h.start}–${h.end}`).join(", ")}
                      </small>
                    ))}
                </td>
                <td>
                  <span className="status">{c.status}</span>
                </td>
                <td>
                  <Link className="text-link" href={`/admin/cleaners/${c.id}`}>
                    {c.status === "onboarding"
                      ? "Complete record"
                      : "Edit cleaner"}{" "}
                    →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!result.data?.length && (
          <p className="empty-state">No cleaners match these filters.</p>
        )}
      </div>
      <div className="actions" style={{ marginTop: 20 }}>
        {page > 0 && (
          <Link className="btn secondary small" href={link(page - 1)}>
            Previous
          </Link>
        )}
        <small>
          {result.count || 0} cleaners · Page {page + 1}
        </small>
        {(page + 1) * 20 < (result.count || 0) && (
          <Link className="btn secondary small" href={link(page + 1)}>
            Next
          </Link>
        )}
      </div>
    </>
  );
}
