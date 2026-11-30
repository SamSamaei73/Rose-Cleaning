"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { statusLabels } from "@/lib/status";
export function AdminFilters({
  bookings = false,
  cleaners = false,
  schedule = false,
}: {
  bookings?: boolean;
  cleaners?: boolean;
  schedule?: boolean;
}) {
  const path = usePathname(),
    params = useSearchParams(),
    router = useRouter();
  const [q, setQ] = useState(params.get("q") || "");
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    if (value) next.set(key, value);
    else next.delete(key);
    startTransition(() => router.replace(`${path}?${next}`, { scroll: false }));
  };
  return (
    <div className="filter-bar compact-filters" aria-busy={pending}>
      {!schedule && (
        <label className="search-control">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search</span>
          <input
            aria-label="Search"
            value={q}
            placeholder={cleaners ? "Search cleaners" : "Search name or email"}
            maxLength={80}
            onChange={(e) => {
              setQ(e.target.value);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(
                () => update("q", e.target.value),
                350,
              );
            }}
          />
        </label>
      )}
      {(bookings || cleaners) && (
        <label>
          <span className="sr-only">Status</span>
          <select
            aria-label="Status"
            value={params.get("status") || ""}
            onChange={(e) => update("status", e.target.value)}
          >
            <option value="">All statuses</option>
            {Object.entries(
              cleaners
                ? {
                    active: "Active",
                    onboarding: "Onboarding",
                    inactive: "Inactive",
                  }
                : statusLabels,
            ).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {schedule && (
        <>
          <label>
            From
            <input
              type="date"
              value={params.get("from") || ""}
              onChange={(e) => update("from", e.target.value)}
            />
          </label>
          <label>
            View
            <select
              value={params.get("view") || "week"}
              onChange={(e) => update("view", e.target.value)}
            >
              <option value="day">Day</option>
              <option value="week">Week</option>
            </select>
          </label>
        </>
      )}
      {params.size > 0 && (
        <button
          type="button"
          className="btn secondary small"
          onClick={() => {
            if (timer.current) clearTimeout(timer.current);
            setQ("");
            startTransition(() => router.replace(path, { scroll: false }));
          }}
        >
          <X size={12} /> Reset
        </button>
      )}
      {pending && (
        <span className="small" role="status">
          Updating…
        </span>
      )}
    </div>
  );
}
