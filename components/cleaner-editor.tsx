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
  status?: "active" | "onboarding" | "inactive";
  public_visible: boolean;
  photo_path: string | null;
  service_ids: string[];
  postcode_prefixes: string[];
  working_hours: Record<string, { start: string; end: string }[]>;
  buffer_minutes: number;
  archived_at: string | null;
  phone?: string;
  email?: string;
  address?: string;
  operational_notes?: string;
  employment_arrangement?: string;
};
const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export function CleanerEditor({
  cleaners,
  services,
  superAdmin,
}: {
  cleaners: CleanerRecord[];
  services: Service[];
  superAdmin: boolean;
}) {
  const cleaner = cleaners[0];
  const [hours, setHours] = useState<CleanerRecord["working_hours"]>(
    cleaner?.working_hours || {},
  );
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <div className="stack">
      <Message error={error} message={message} />
      <form
        method="post"
        className="card stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setMessage("");
          const f = new FormData(e.currentTarget);
          try {
            const r = await api<{ message: string; id: string }>(
              "admin/cleaners",
              {
                id: cleaner?.id,
                name: f.get("name"),
                display_name: f.get("display_name"),
                photo_path: f.get("photo") || null,
                status: f.get("status"),
                active: f.get("status") === "active",
                public_visible: f.get("public_visible") === "on",
                service_ids: f.getAll("services"),
                postcode_prefixes: String(f.get("postcodes"))
                  .split(/[ ,]+/)
                  .filter(Boolean),
                working_hours: hours,
                buffer_minutes: Number(f.get("buffer")),
                phone: f.get("phone"),
                email: f.get("email"),
                address: f.get("address"),
                operational_notes: f.get("operational_notes"),
                employment_arrangement: f.get("employment_arrangement"),
              },
            );
            setMessage(r.message);
            if (!cleaner) router.replace(`/admin/cleaners/${r.id}`);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>Cleaner details</h2>
        <div className="grid-2">
          <label>
            Name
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
          <label>
            Contact phone
            <input
              name="phone"
              type="tel"
              maxLength={30}
              defaultValue={cleaner?.phone}
            />
          </label>
          <label>
            Contact email
            <input
              name="email"
              type="email"
              maxLength={254}
              defaultValue={cleaner?.email}
            />
          </label>
          <label>
            Status
            <select
              name="status"
              defaultValue={cleaner?.status || "onboarding"}
            >
              <option value="onboarding">Onboarding</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <label>
            Employment arrangement
            <select
              name="employment_arrangement"
              defaultValue={cleaner?.employment_arrangement || "unconfirmed"}
            >
              <option value="unconfirmed">Not confirmed</option>
              <option value="employee">Employee</option>
              <option value="self_employed">Self-employed contractor</option>
              <option value="agency">Agency worker</option>
            </select>
          </label>
        </div>
        <label>
          Home address · staff only
          <textarea
            name="address"
            rows={2}
            maxLength={1000}
            defaultValue={cleaner?.address}
          />
        </label>
        <div className="grid-2">
          <label>
            Approved photo path (optional)
            <input
              name="photo"
              placeholder="/images/cleaners/alex.webp"
              defaultValue={cleaner?.photo_path || ""}
            />
          </label>
          <label>
            Coverage postcode prefixes
            <input
              name="postcodes"
              required
              placeholder="SW1, SW2, W1"
              defaultValue={cleaner?.postcode_prefixes.join(", ")}
            />
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            name="public_visible"
            defaultChecked={cleaner?.public_visible ?? false}
          />
          Approved for customer selection
        </label>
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
        <fieldset className="weekly-hours">
          <legend>Weekly hours · Europe/London</legend>
          {days.map((day, i) => (
            <div className="hours-row" key={day}>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={Boolean(hours[i]?.length)}
                  onChange={(e) =>
                    setHours({
                      ...hours,
                      [i]: e.target.checked
                        ? [{ start: "08:00", end: "18:00" }]
                        : [],
                    })
                  }
                />
                {day.slice(0, 3)}
              </label>
              <div className="hours-slots">
                {hours[i]?.map((slot, j) => (
                  <div className="hours-slot" key={j}>
                    <input
                      type="time"
                      aria-label={`${day} start ${j + 1}`}
                      required
                      value={slot.start}
                      onChange={(e) =>
                        setHours({
                          ...hours,
                          [i]: hours[i].map((h, n) =>
                            n === j ? { ...h, start: e.target.value } : h,
                          ),
                        })
                      }
                    />
                    <span>–</span>
                    <input
                      type="time"
                      aria-label={`${day} end ${j + 1}`}
                      required
                      value={slot.end}
                      onChange={(e) =>
                        setHours({
                          ...hours,
                          [i]: hours[i].map((h, n) =>
                            n === j ? { ...h, end: e.target.value } : h,
                          ),
                        })
                      }
                    />
                    {j > 0 && (
                      <button
                        type="button"
                        className="btn secondary small"
                        aria-label={`Remove ${day} interval ${j + 1}`}
                        onClick={() =>
                          setHours({
                            ...hours,
                            [i]: hours[i].filter((_, n) => n !== j),
                          })
                        }
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {Boolean(hours[i]?.length) && hours[i].length < 3 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    setHours({
                      ...hours,
                      [i]: [...hours[i], { start: "18:00", end: "20:00" }],
                    })
                  }
                >
                  + interval
                </button>
              )}
            </div>
          ))}
        </fieldset>
        <label>
          Buffer before and after each job (minutes)
          <input
            type="number"
            min={0}
            max={180}
            name="buffer"
            defaultValue={cleaner?.buffer_minutes || 0}
          />
        </label>
        <label>
          Operational notes · staff only
          <textarea
            name="operational_notes"
            maxLength={3000}
            rows={3}
            defaultValue={cleaner?.operational_notes}
          />
        </label>
        <p className="small">
          Only active cleaners can be scheduled. Resolve upcoming allocations
          before changing coverage, working hours or status. Document checks are
          separate from operational status.
        </p>
        <div>
          <button
            className="btn"
            disabled={busy || Boolean(cleaner?.archived_at)}
          >
            {busy ? "Saving…" : "Save cleaner"}
          </button>
        </div>
      </form>
      {cleaner && !cleaner.archived_at && (
        <form
          method="post"
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const element = e.currentTarget,
              f = new FormData(element),
              start = String(f.get("start")),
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
              element.reset();
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>Time off / date-specific unavailability</h2>
          <div className="grid-2">
            <label>
              From (London)
              <input type="datetime-local" name="start" required />
            </label>
            <label>
              Until (London)
              <input type="datetime-local" name="end" required />
            </label>
          </div>
          <label>
            Internal reason
            <input name="reason" maxLength={300} />
          </label>
          <div>
            <button className="btn secondary" disabled={busy}>
              Add unavailable period
            </button>
          </div>
        </form>
      )}
      {superAdmin && cleaner && !cleaner.archived_at && (
        <ActionButton
          path="admin/archive"
          body={{ entity: "cleaners", id: cleaner.id }}
          confirmMessage="Archive this cleaner? Linked history will remain."
        >
          Archive cleaner
        </ActionButton>
      )}
    </div>
  );
}
