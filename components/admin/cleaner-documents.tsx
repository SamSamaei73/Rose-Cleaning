"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, Message } from "@/components/ui";
import { londonDate } from "@/lib/scheduling";
export function CleanerDocuments({
  id,
  documents,
  checks,
}: {
  id: string;
  documents: { id: string; label: string; created_at: string }[];
  checks: {
    id: string;
    kind: string;
    outcome: string;
    checked_on: string;
    follow_up_on: string | null;
    note: string;
  }[];
}) {
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <details className="card restricted-documents">
      <summary>Restricted documents & check records · Super-admin only</summary>
      <div className="stack">
        <p className="small">
          Confirm the employment arrangement and role before deciding which
          checks apply. Uploading evidence or activating a cleaner does not
          certify legal compliance.
        </p>
        <p className="small">
          <a
            className="text-link"
            href="https://www.gov.uk/check-job-applicant-right-to-work"
            target="_blank"
            rel="noreferrer"
          >
            Employee right-to-work guidance
          </a>
          {" · "}
          <a
            className="text-link"
            href="https://www.gov.uk/find-out-dbs-check"
            target="_blank"
            rel="noreferrer"
          >
            Check DBS eligibility for the role
          </a>
          {" · "}
          <a
            className="text-link"
            href="https://www.gov.uk/employment-status"
            target="_blank"
            rel="noreferrer"
          >
            Employment status guidance
          </a>
        </p>
        <Message error={error} message={message} />
        <form
          method="post"
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const element = e.currentTarget,
              form = new FormData(element);
            form.set("cleanerId", id);
            setBusy(true);
            setError("");
            try {
              const r = await fetch("/api/cleaner-document", {
                method: "POST",
                body: form,
              });
              const data = await r.json();
              if (!r.ok) throw new Error(data.error);
              setMessage(data.message);
              element.reset();
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Store supporting evidence</h3>
          <label>
            Document label
            <input name="label" required minLength={2} maxLength={150} />
          </label>
          <label>
            File · PDF, JPEG, PNG or WebP, up to 5 MB
            <input
              name="file"
              type="file"
              required
              accept="application/pdf,image/jpeg,image/png,image/webp"
            />
          </label>
          <div>
            <button className="btn secondary" disabled={busy}>
              Upload private document
            </button>
          </div>
        </form>
        {documents.length ? (
          documents.map((d) => (
            <p key={d.id}>
              <a
                className="text-link"
                href={`/api/cleaner-document?id=${d.id}`}
              >
                {d.label}
              </a>{" "}
              ·{" "}
              {new Date(d.created_at).toLocaleDateString("en-GB", {
                timeZone: "Europe/London",
              })}
            </p>
          ))
        ) : (
          <p className="small">
            No documents stored. Requirements have not been automatically
            verified.
          </p>
        )}
        <form
          method="post"
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const element = e.currentTarget,
              f = new FormData(element);
            setBusy(true);
            setError("");
            try {
              const r = await api<{ message: string }>("admin/cleaner-check", {
                cleaner_id: id,
                kind: f.get("kind"),
                outcome: f.get("outcome"),
                checked_on: f.get("checked_on"),
                follow_up_on: f.get("follow_up_on"),
                note: f.get("note"),
              });
              setMessage(r.message);
              element.reset();
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Add a check record</h3>
          <label>
            Check performed
            <input
              name="kind"
              required
              minLength={3}
              maxLength={150}
              placeholder="Describe the check appropriate to this role"
            />
          </label>
          <div className="grid-2">
            <label>
              Outcome
              <select name="outcome">
                <option value="recorded">Check recorded</option>
                <option value="follow_up_required">Follow-up required</option>
                <option value="not_applicable">
                  Not applicable to this role
                </option>
              </select>
            </label>
            <label>
              Date checked
              <input
                type="date"
                name="checked_on"
                required
                max={londonDate()}
                defaultValue={londonDate()}
              />
            </label>
            <label>
              Follow-up date (optional)
              <input type="date" name="follow_up_on" />
            </label>
          </div>
          <label>
            Evidence reviewed / decision notes
            <textarea name="note" required minLength={5} maxLength={2000} />
          </label>
          <div>
            <button className="btn secondary" disabled={busy}>
              Record check
            </button>
          </div>
        </form>
        {checks.map((c) => (
          <article key={c.id}>
            <strong>{c.kind}</strong>
            <p>
              {c.outcome.replaceAll("_", " ")} · {c.checked_on}
              {c.follow_up_on && ` · Follow-up ${c.follow_up_on}`}
            </p>
            <p className="small">{c.note}</p>
          </article>
        ))}
      </div>
    </details>
  );
}
