"use client";
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, X } from "lucide-react";
import Link from "@/components/app-link";
import { BookingActions } from "@/components/booking-actions";
import { Status } from "@/components/booking-list";
import { money } from "@/lib/pricing";
import { dateLabel } from "@/lib/scheduling";
import type { Booking, Catalogue, Cleaner } from "@/lib/types";
export function OperationalBookingTable({
  bookings,
  catalogue,
  cleaners,
}: {
  bookings: Booking[];
  catalogue: Catalogue;
  cleaners: Cleaner[];
}) {
  const [selection, setSelection] = useState<{
    id: string;
    propose: boolean;
  } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = bookings.find((b) => b.id === selection?.id);
  useEffect(() => {
    if (selected) dialog.current?.showModal();
    else dialog.current?.close();
  }, [selected]);
  const manage = (b: Booking, propose = false) =>
    setSelection({ id: b.id, propose });
  return (
    <>
      <div className="table-scroll">
        <table className="booking-table">
          <thead>
            <tr>
              <th>Customer / reference</th>
              <th>Service</th>
              <th>Appointment</th>
              <th>Cleaner</th>
              <th>Status</th>
              <th>Total</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => {
              const window = catalogue.availability.windows.find(
                (w) => w.id === b.draft.windowId,
              );
              return (
                <tr key={b.id}>
                  <td>
                    <Link
                      className="table-primary"
                      href={`/admin/bookings/${b.id}`}
                    >
                      {b.customer_name}
                    </Link>
                    <small className="table-sub">{b.id.slice(0, 8)}</small>
                  </td>
                  <td>
                    {b.quote.service}
                    <small className="table-sub">
                      {b.quote.durationMinutes} min · {b.quote.teamSize} cleaner
                      {b.quote.teamSize === 1 ? "" : "s"}
                    </small>
                  </td>
                  <td>
                    {dateLabel(b.draft.date).replace(/,? \d{4}$/, "")}
                    <small className="table-sub">
                      {window?.start}–{window?.end} · London
                      {b.status.startsWith("pending") ? " · Requested" : ""}
                    </small>
                  </td>
                  <td>
                    {cleaners.find(
                      (c) => c.id === (b.cleaner_id || b.draft.cleanerId),
                    )?.name || "Any available"}
                  </td>
                  <td>
                    <Status status={b.status} />
                  </td>
                  <td className="table-money">{money(b.quote.totalPence)}</td>
                  <td>
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`Actions for ${b.id.slice(0, 8)}`}
                      onClick={() => manage(b)}
                    >
                      <MoreHorizontal size={17} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!bookings.length && (
          <p className="empty-state">
            No matching bookings. Try clearing the filters.
          </p>
        )}
      </div>
      <dialog
        ref={dialog}
        className="admin-dialog admin-root"
        onClose={() => setSelection(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        {selected && (
          <div className="stack">
            <div className="section-heading">
              <div>
                <h2>{selected.customer_name}</h2>
                <p className="small">
                  {selected.quote.service} · {selected.id.slice(0, 8)}
                </p>
              </div>
              <button
                type="button"
                className="admin-icon-button"
                aria-label="Close booking actions"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </div>
            <Status status={selected.status} />
            <Link
              className="text-link"
              href={`/admin/bookings/${selected.id}#payments`}
            >
              Payments / record offline receipt →
            </Link>
            <BookingActions
              key={`${selected.id}-${selection?.propose}`}
              booking={selected}
              catalogue={catalogue}
              cleaners={cleaners}
              staff
              initiallyProposing={selection?.propose}
            />
            <Link className="text-link" href={`/admin/bookings/${selected.id}`}>
              Open full booking record →
            </Link>
          </div>
        )}
      </dialog>
    </>
  );
}
