"use client";
import { useState } from "react";
import { londonDate } from "@/lib/scheduling";
export function AvailabilityWeek({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) {
  const [start, setStart] = useState(value || londonDate());
  const offset = (day: string, n: number) =>
    new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000)
      .toISOString()
      .slice(0, 10);
  return (
    <section className="stack" aria-label="Weekly availability">
      <div className="actions">
        <button
          type="button"
          className="btn secondary small"
          onClick={() => setStart(offset(start, -7))}
        >
          Previous week
        </button>
        <label>
          Week starting{" "}
          <input
            aria-label="Week starting"
            type="date"
            value={start}
            min={londonDate()}
            onChange={(e) => e.target.value && setStart(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn secondary small"
          onClick={() => setStart(offset(start, 7))}
        >
          Next week
        </button>
      </div>
      <div className="availability-week">
        {Array.from({ length: 7 }, (_, i) => offset(start, i)).map((date) => (
          <button
            type="button"
            className={`window-choice ${date === value ? "selected" : ""}`}
            key={date}
            aria-pressed={date === value}
            disabled={date < londonDate()}
            onClick={() => onChange(date)}
          >
            {new Intl.DateTimeFormat("en-GB", {
              weekday: "short",
              day: "numeric",
              month: "short",
              timeZone: "Europe/London",
            }).format(new Date(`${date}T12:00:00Z`))}
          </button>
        ))}
      </div>
      <small>
        Times are shown in Europe/London. Rose confirms each request after
        review.
      </small>
    </section>
  );
}
