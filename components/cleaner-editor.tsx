"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ActionButton, api, Message } from "./ui";
import { londonInstant } from "@/lib/scheduling";
import type { Service } from "@/lib/types";
export type CleanerRecord = {
  id: string;
  name: string;
  display_name: string;
  active: boolean;
  public_visible: boolean;
  photo_path: string | null;
  service_ids: string[];
  postcode_prefixes: string[];
  working_hours: Record<string, { start: string; end: string }[]>;
  buffer_minutes: number;
  archived_at: string | null;
};
export function CleanerEditor({
  cleaners,
  services,
  superAdmin,
}: {
  cleaners: CleanerRecord[];
  services: Service[];
  superAdmin: boolean;
}) {
  const [id, setId] = useState(cleaners[0]?.id || ""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  const cleaner = cleaners.find((c) => c.id === id);
  return (
    <div className="stack">
      <Message error={error} message={message} />
      <label>
        Cleaner
        <select value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Add a cleaner</option>
          {cleaners.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.archived_at ? " (archived)" : ""}
            </option>
          ))}
        </select>
      </label>
      <form
        className="card stack"
        key={id}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const f = new FormData(e.currentTarget);
          const working_hours = Object.fromEntries(
            Array.from({ length: 7 }, (_, day) => [
              String(day),
              f.get(`day-${day}`)
                ? [
                    {
                      start: String(f.get(`start-${day}`)),
                      end: String(f.get(`end-${day}`)),
                    },
                  ]
                : [],
            ]),
          );
          try {
            const r = await api<{ message: string }>("admin/cleaners", {
              id: cleaner?.id,
              name: f.get("name"),
              display_name: f.get("display_name"),
              photo_path: f.get("photo") || null,
              active: f.get("active") === "on",
              public_visible: f.get("public_visible") === "on",
              service_ids: f.getAll("services"),
              postcode_prefixes: String(f.get("postcodes"))
                .split(/[ ,]+/)
                .filter(Boolean),
              working_hours,
              buffer_minutes: Number(f.get("buffer")),
            });
            setMessage(r.message);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid-2">
          <label>
            Internal name
            <input
              name="name"
              required
              minLength={2}
              maxLength={100}
              defaultValue={cleaner?.name}
            />
          </label>
          <label>
            Customer display name
            <input
              name="display_name"
              required
              minLength={2}
              maxLength={80}
              defaultValue={cleaner?.display_name}
            />
          </label>
        </div>
        <label>
          Approved photo path (optional)
          <input
            name="photo"
            placeholder="/images/cleaners/alex.webp"
            defaultValue={cleaner?.photo_path || ""}
          />
        </label>
        <div className="actions">
          <label className="check-label">
            <input
              type="checkbox"
              name="active"
              defaultChecked={cleaner?.active ?? true}
            />{" "}
            Active
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              name="public_visible"
              defaultChecked={cleaner?.public_visible ?? false}
            />{" "}
            Approved for customer selection
          </label>
        </div>
        <fieldset>
          <legend>Services this cleaner can fulfil</legend>
          <div className="grid-2">
            {services
              .filter((s) => s.kind === "service" && s.bookable)
              .map((s) => (
                <label key={s.id} className="check-label">
                  <input
                    type="checkbox"
                    name="services"
                    value={s.id}
                    defaultChecked={cleaner?.service_ids.includes(s.id)}
                  />
                  {s.name}
                </label>
              ))}
          </div>
        </fieldset>
        <label>
          Covered postcode prefixes, separated by commas
          <input
            name="postcodes"
            required
            placeholder="SW1, SW2, W1"
            defaultValue={cleaner?.postcode_prefixes.join(", ")}
          />
        </label>
        <label>
          Buffer before and after each allocation (minutes)
          <input
            type="number"
            min={0}
            max={180}
            name="buffer"
            defaultValue={cleaner?.buffer_minutes || 0}
          />
        </label>
        <fieldset>
          <legend>Working hours · Europe/London</legend>
          {[
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
          ].map((day, i) => (
            <div className="actions" key={day}>
              <label className="check-label">
                <input
                  type="checkbox"
                  name={`day-${i}`}
                  defaultChecked={Boolean(cleaner?.working_hours[i]?.length)}
                />
                {day}
              </label>
              <input
                type="time"
                aria-label={`${day} start`}
                name={`start-${i}`}
                defaultValue={cleaner?.working_hours[i]?.[0]?.start || "08:00"}
              />
              <input
                type="time"
                aria-label={`${day} end`}
                name={`end-${i}`}
                defaultValue={cleaner?.working_hours[i]?.[0]?.end || "18:00"}
              />
            </div>
          ))}
        </fieldset>
        <button
          className="btn"
          disabled={busy || Boolean(cleaner?.archived_at)}
        >
          Save cleaner
        </button>
        <p className="small">
          Resolve upcoming allocations before changing scheduling rules that
          affect them.
        </p>
      </form>
      {cleaner && !cleaner.archived_at && (
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const start = String(f.get("start")),
              end = String(f.get("end"));
            setBusy(true);
            setError("");
            try {
              const r = await api<{ message: string }>(
                "admin/cleaner-exception",
                {
                  cleanerId: cleaner.id,
                  startsAt: new Date(
                    londonInstant(start.slice(0, 10), start.slice(11, 16)),
                  ).toISOString(),
                  endsAt: new Date(
                    londonInstant(end.slice(0, 10), end.slice(11, 16)),
                  ).toISOString(),
                  reason: f.get("reason"),
                },
              );
              setMessage(r.message);
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2 style={{ fontSize: 22 }}>Leave / unavailable period</h2>
          <label>
            From (Europe/London)
            <input type="datetime-local" name="start" required />
          </label>
          <label>
            Until (Europe/London)
            <input type="datetime-local" name="end" required />
          </label>
          <label>
            Internal reason
            <input name="reason" maxLength={300} />
          </label>
          <button className="btn secondary" disabled={busy}>
            Add unavailable period
          </button>
        </form>
      )}
      {superAdmin && cleaner && !cleaner.archived_at && (
        <ActionButton
          path="admin/archive"
          body={{ entity: "cleaners", id: cleaner.id }}
          confirmMessage="Archive this cleaner? Booking history will be preserved."
        >
          Archive cleaner
        </ActionButton>
      )}
    </div>
  );
}
