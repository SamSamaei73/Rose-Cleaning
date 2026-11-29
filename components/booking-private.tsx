"use client";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, Message } from "./ui";
import { SupportInbox } from "./support-inbox";
type Records = {
  feedback: { id: string; rating: number; comment: string }[];
  complaints: {
    id: string;
    body: string;
    status: string;
    created_at: string;
  }[];
  responses: {
    id: string;
    complaint_id: string;
    body: string;
    created_at: string;
  }[];
  attachments: { id: string }[];
  access: { instructions: string } | null;
};
export function BookingPrivate({
  id,
  completed,
  staff,
}: {
  id: string;
  completed: boolean;
  staff: boolean;
}) {
  const [records, setRecords] = useState<Records | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const complaintKey = useRef("");
  const load = useCallback(async () => {
    const r = await fetch(`/api/bookings/${id}/records`, { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    setRecords(d);
  }, [id]);
  useEffect(() => {
    const timer = setTimeout(
      () => void load().catch((e) => setError(e.message)),
      0,
    );
    return () => clearTimeout(timer);
  }, [load]);
  async function save(action: string, body: unknown) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await api<{ message: string }>(
        `bookings/${id}/${action}`,
        body,
      );
      setMessage(r.message);
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack" style={{ marginTop: 28 }}>
      <Message error={error} message={message} />
      <section className="card stack">
        <h2 style={{ fontSize: 24 }}>Feedback & photos</h2>
        <p className="small">
          Private to you and authorised Rose staff. These are not public
          reviews.
        </p>
        {records?.feedback.map((f) => (
          <div key={f.id}>
            <strong>Your service rating: {f.rating} / 5</strong>
            <p>{f.comment}</p>
          </div>
        ))}
        {!staff && completed && records && !records.feedback.length && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await save("feedback", {
                rating: Number(f.get("rating")),
                comment: f.get("comment"),
              });
            }}
          >
            <div className="field">
              <label htmlFor="service-rating">Rate Rose’s service</label>
              <select
                id="service-rating"
                name="rating"
                required
                defaultValue=""
              >
                <option value="" disabled>
                  Select 1–5
                </option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="feedback-comment">Your feedback</label>
              <textarea id="feedback-comment" name="comment" maxLength={3000} />
            </div>
            <button className="btn" disabled={busy}>
              Save private feedback
            </button>
          </form>
        )}
        {!completed && !staff && (
          <p>
            You can rate the service after completion. You can report a problem
            at any time below.
          </p>
        )}
        <div className="private-photos">
          {records?.attachments.map((a) => (
            <a
              key={a.id}
              href={`/api/private-image?id=${a.id}`}
              target="_blank"
              rel="noreferrer"
            >
              <Image
                unoptimized
                src={`/api/private-image?id=${a.id}`}
                alt="Private booking attachment"
                width={140}
                height={120}
              />
            </a>
          ))}
        </div>
        {!staff && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              f.set("bookingId", id);
              setBusy(true);
              setError("");
              try {
                const r = await fetch("/api/private-image", {
                  method: "POST",
                  body: f,
                });
                const d = await r.json();
                if (!r.ok) throw new Error(d.error);
                setMessage(d.message);
                form.reset();
                await load();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="field">
              <label htmlFor="private-photo">Add a relevant photo</label>
              <input
                id="private-photo"
                type="file"
                name="image"
                accept="image/jpeg,image/png,image/webp"
                required
              />
              <small>
                JPEG, PNG or WebP, up to 5 MB. Up to 10 photos per booking.
              </small>
            </div>
            <button className="btn secondary" disabled={busy}>
              Upload private photo
            </button>
          </form>
        )}
      </section>
      <section className="card stack">
        <h2 style={{ fontSize: 24 }}>Problems & complaints</h2>
        {records?.complaints.map((c) => (
          <article className="card stack" key={c.id}>
            <strong>{c.status.replaceAll("_", " ")}</strong>
            <p style={{ whiteSpace: "pre-wrap" }}>{c.body}</p>
            <small>
              {new Date(c.created_at).toLocaleString("en-GB", {
                timeZone: "Europe/London",
              })}
            </small>
            {records.responses
              .filter((r) => r.complaint_id === c.id)
              .map((r) => (
                <div className="notice" key={r.id}>
                  <strong>Rose response</strong>
                  <p>{r.body}</p>
                  <small>
                    {new Date(r.created_at).toLocaleString("en-GB", {
                      timeZone: "Europe/London",
                    })}
                  </small>
                </div>
              ))}
            {staff && (
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const f = new FormData(form);
                  if (
                    await save("complaint-response", {
                      complaintId: c.id,
                      body: f.get("body"),
                      status: f.get("status"),
                    })
                  )
                    form.reset();
                }}
              >
                <label>
                  Response
                  <textarea name="body" required maxLength={3000} />
                </label>
                <label>
                  Status
                  <select name="status" defaultValue={c.status}>
                    <option value="open">Open</option>
                    <option value="in_review">In review</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </label>
                <button className="btn" disabled={busy}>
                  Record response
                </button>
              </form>
            )}
          </article>
        ))}
        {!staff && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              complaintKey.current ||= crypto.randomUUID();
              const form = e.currentTarget;
              const f = new FormData(form);
              if (
                await save("complaint", {
                  body: f.get("body"),
                  idempotencyKey: complaintKey.current,
                })
              ) {
                complaintKey.current = "";
                form.reset();
              }
            }}
          >
            <div className="field">
              <label htmlFor="complaint-body">Tell us what happened</label>
              <textarea
                id="complaint-body"
                name="body"
                required
                minLength={5}
                maxLength={3000}
              />
            </div>
            <button className="btn secondary" disabled={busy}>
              Report a problem
            </button>
          </form>
        )}
      </section>
      <details className="card">
        <summary>Protected property access instructions</summary>
        <p className="small">
          Stored separately from ordinary notes. Visible only to you and
          authorised Rose staff.
        </p>
        {staff ? (
          <p style={{ whiteSpace: "pre-wrap" }}>
            {records?.access?.instructions ||
              "No protected instructions provided."}
          </p>
        ) : (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              await save("access", {
                instructions: new FormData(e.currentTarget).get("instructions"),
              });
            }}
          >
            <label>
              Access instructions
              <textarea
                name="instructions"
                maxLength={1000}
                defaultValue={records?.access?.instructions}
                key={records?.access?.instructions}
              />
            </label>
            <button className="btn secondary" disabled={busy}>
              Save protected instructions
            </button>
          </form>
        )}
      </details>
      <details className="card">
        <summary>Talk to Rose about this booking</summary>
        <SupportInbox bookingId={id} />
      </details>
    </div>
  );
}
