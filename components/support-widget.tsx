"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Headset, X } from "lucide-react";
import { SupportInbox } from "./support-inbox";
export function SupportWidget() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false),
    [unread, setUnread] = useState(0);
  const path = usePathname();
  useEffect(() => {
    const check = async () => {
      try {
        const r = await fetch("/api/support");
        if (r.ok) {
          const d = await r.json();
          setUnread(
            d.conversations.reduce(
              (n: number, c: { unread: number }) => n + c.unread,
              0,
            ),
          );
        }
      } catch {}
    };
    void check();
    const timer = setInterval(check, 30000);
    return () => clearInterval(timer);
  }, []);
  // Account-entry forms keep their actions unobstructed; help is linked from
  // the page itself and the widget needs a signed-in session anyway.
  if (
    path.startsWith("/admin") ||
    path.startsWith("/staff") ||
    /^\/(login|signup|forgot-password|reset-password|complete-profile)(\/|$)/.test(
      path,
    )
  )
    return null;
  return (
    <>
      <button
        type="button"
        className="rose-support-trigger"
        ref={trigger}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        aria-haspopup="dialog"
        aria-label={`Support${unread ? `, ${unread} unread messages` : ""}`}
      >
        <Headset aria-hidden="true" size={18} strokeWidth={1.75} />
        <span className="support-trigger-label">Support</span>
        {unread > 0 && (
          <span className="support-trigger-count" aria-hidden="true">
            {unread}
          </span>
        )}
      </button>
      <dialog
        className="rose-support-dialog"
        ref={dialog}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
      >
        <div className="support-dialog-heading">
          <h2>Support</h2>
          <button
            type="button"
            className="support-dialog-close"
            aria-label="Close support"
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden="true" size={22} strokeWidth={1.75} />
          </button>
        </div>
        <p className="small">
          Contact our customer support team. A member of staff will respond to
          your message.
        </p>
        {open && <SupportInbox compact />}
      </dialog>
    </>
  );
}
