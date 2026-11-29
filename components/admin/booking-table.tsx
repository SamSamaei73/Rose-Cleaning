"use client";
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, X } from "lucide-react";
import Link from "@/components/app-link";
import { BookingActions } from "@/components/booking-actions";
import { ActionButton } from "@/components/ui";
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
        <table>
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
              const editable = [
                "pending",
                "pending_confirmation",
                "pending_review",
                "contacting_customer",
                "awaiting_customer",
                "alternative_proposed",
                "confirmed",
              ].includes(b.status);
              const confirmable = [
                "pending",
                "pending_confirmation",
                "pending_review",
                "contacting_customer",
              ].includes(b.status);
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
                    <details className="row-menu">
                      <summary
                        className="admin-icon-button"
                        aria-label={`Actions for ${b.id.slice(0, 8)}`}
                      >
                        <MoreHorizontal size={17} />
                      </summary>
                      <div>
                        <Link href={`/admin/bookings/${b.id}`}>
                          View details
                        </Link>
                        {editable && (
                          <>
                            <button onClick={() => manage(b)}>
                              Edit / assign cleaner
                            </button>
                            <button onClick={() => manage(b, true)}>
                              Reschedule / revise quote
                            </button>
                          </>
                        )}
                        {confirmable && (
                          <ActionButton
                            path={`bookings/${b.id}/action`}
                            body={{ action: "confirm", revision: b.revision }}
                          >
                            Confirm request
                          </ActionButton>
                        )}
                        {["confirmed", "in_progress"].includes(b.status) && (
                          <ActionButton
                            path={`bookings/${b.id}/action`}
                            body={{
                              action:
                                b.status === "confirmed" ? "start" : "complete",
                              revision: b.revision,
                            }}
                          >
                            {b.status === "confirmed"
                              ? "Mark in progress"
                              : "Mark completed"}
                          </ActionButton>
                        )}
                        {editable && (
                          <>
                            <ActionButton
                              path={`bookings/${b.id}/action`}
                              body={{ action: "cancel", revision: b.revision }}
                              confirmMessage="Cancel this booking and retain its history?"
                            >
                              Cancel booking
                            </ActionButton>
                            {b.status !== "confirmed" && (
                              <ActionButton
                                path={`bookings/${b.id}/action`}
                                body={{
                                  action: "reject",
                                  revision: b.revision,
                                }}
                                confirmMessage="Decline this request? The customer will see the decision."
                              >
                                Decline request
                              </ActionButton>
                            )}
                          </>
                        )}
                        <Link href={`/admin/bookings/${b.id}#payments`}>
                          Record offline payment
                        </Link>
                      </div>
                    </details>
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
                className="admin-icon-button"
                aria-label="Close booking actions"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </div>
            <Status status={selected.status} />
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
