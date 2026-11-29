"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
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
  if (path.startsWith("/admin") || path.startsWith("/staff")) return null;
  return (
    <>
      <button
        className="rose-support-trigger"
        ref={trigger}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        aria-haspopup="dialog"
        aria-label={`Rose support${unread ? `, ${unread} unread messages` : ""}`}
      >
        Rose support{unread > 0 && <span>{unread}</span>}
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
          <h2>Rose support</h2>
          <button
            className="btn secondary small"
            aria-label="Close support"
            onClick={() => dialog.current?.close()}
          >
            Close ×
          </button>
        </div>
        <p className="small">Text chat with a human member of Rose’s team.</p>
        {open && <SupportInbox compact />}
      </dialog>
    </>
  );
}
