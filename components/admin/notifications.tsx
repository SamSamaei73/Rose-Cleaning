"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, X, MessageSquare } from "lucide-react";
import Link from "@/components/app-link";
import { api, Message } from "@/components/ui";
export type NotificationFeed = {
  messageUnread: number;
  unread: number;
  total: number;
  asOf: string;
  items: {
    id: string;
    title: string;
    href: string;
    created_at: string;
    is_read: boolean;
  }[];
};
export function StaffNotifications({ initial }: { initial: NotificationFeed }) {
  const [feed, setFeed] = useState(initial),
    [page, setPage] = useState(0),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/notifications?page=${page}`, {
        cache: "no-store",
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setFeed(data);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [page]);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15000);
    const visible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    return () => clearTimeout(initial);
  }, [refresh]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  async function mark(id?: string) {
    setBusy(true);
    try {
      await api(
        "admin/notifications/read",
        id ? { id } : { before: feed.asOf },
      );
      await refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link
        className="admin-icon-button"
        href="/admin/support"
        aria-label={`Messages, ${feed.messageUnread} unread`}
        title="Messages"
      >
        <MessageSquare size={20} />
        {feed.messageUnread > 0 && (
          <span className="admin-badge">{feed.messageUnread}</span>
        )}
      </Link>
      <button
        type="button"
        className="admin-icon-button"
        aria-label={`Notifications, ${feed.unread} unread`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        title="Notifications"
      >
        <Bell size={20} />
        {feed.unread > 0 && <span className="admin-badge">{feed.unread}</span>}
      </button>
      <dialog
        ref={dialog}
        className="admin-dialog admin-root notification-drawer"
        aria-labelledby="notification-title"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <div className="stack">
          <div className="section-heading">
            <div>
              <h2 id="notification-title">Notifications</h2>
              <p className="small">{feed.unread} unread</p>
            </div>
            <button
              type="button"
              className="admin-icon-button"
              aria-label="Close notifications"
              onClick={() => setOpen(false)}
            >
              <X size={20} />
            </button>
          </div>
          <Message error={error} />
          {feed.unread > 0 && (
            <button
              type="button"
              className="btn secondary small"
              disabled={busy}
              onClick={() => void mark()}
            >
              Mark all read
            </button>
          )}
          {feed.items.length ? (
            feed.items.map((n) => (
              <article
                className={`notification-item${n.is_read ? "" : " unread"}`}
                key={n.id}
              >
                <Link
                  className="text-link"
                  href={n.href}
                  onClick={() => {
                    void mark(n.id);
                    setOpen(false);
                  }}
                >
                  {n.title}
                </Link>
                <small>
                  {new Date(n.created_at).toLocaleString("en-GB", {
                    timeZone: "Europe/London",
                  })}
                </small>
                {!n.is_read && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => void mark(n.id)}
                  >
                    Mark read
                  </button>
                )}
              </article>
            ))
          ) : (
            <p className="muted">No notifications yet.</p>
          )}
          <div className="actions">
            {page > 0 && (
              <button
                type="button"
                className="btn secondary small"
                onClick={() => setPage(page - 1)}
              >
                Newer
              </button>
            )}
            {(page + 1) * 20 < feed.total && (
              <button
                type="button"
                className="btn secondary small"
                onClick={() => setPage(page + 1)}
              >
                Older
              </button>
            )}
            <button
              type="button"
              className="text-button"
              onClick={() => void refresh()}
            >
              Refresh
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
