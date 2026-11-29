import type { BookingStatus, Role } from "./types";
export const statusLabels: Record<BookingStatus, string> = {
  pending_review: "Awaiting Rose review",
  contacting_customer: "Rose is contacting you",
  awaiting_customer: "Waiting for your response",
  in_progress: "Cleaning in progress",
  declined: "Unable to fulfil",
  pending_confirmation: "Awaiting confirmation",
  pending: "Pending confirmation",
  alternative_proposed: "Alternative proposed",
  confirmed: "Booking confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  rejected: "Unable to fulfil",
};
export function canTransition(
  from: BookingStatus,
  to: BookingStatus,
  role: Role,
): boolean {
  if (from === to) return false;
  if (role === "customer")
    return (
      (to === "cancelled" &&
        [
          "pending_review",
          "contacting_customer",
          "awaiting_customer",
          "pending",
          "pending_confirmation",
          "alternative_proposed",
          "confirmed",
        ].includes(from)) ||
      (["alternative_proposed", "awaiting_customer"].includes(from) &&
        to === "confirmed")
    );
  return (
    {
      pending_review: [
        "contacting_customer",
        "awaiting_customer",
        "confirmed",
        "cancelled",
        "declined",
      ],
      contacting_customer: [
        "awaiting_customer",
        "confirmed",
        "cancelled",
        "declined",
      ],
      awaiting_customer: [
        "pending_review",
        "confirmed",
        "cancelled",
        "declined",
      ],
      in_progress: ["completed"],
      declined: [],
      pending_confirmation: [
        "confirmed",
        "alternative_proposed",
        "rejected",
        "cancelled",
      ],
      pending: ["confirmed", "alternative_proposed", "rejected", "cancelled"],
      alternative_proposed: ["alternative_proposed", "rejected", "cancelled"],
      confirmed: ["in_progress", "cancelled", "alternative_proposed"],
      completed: [],
      cancelled: [],
      rejected: [],
    } as Record<string, string[]>
  )[from].includes(to);
}
