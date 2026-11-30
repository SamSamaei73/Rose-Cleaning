"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SupportConversation, SupportMessage } from "@/lib/server/support";
import { api, Message } from "./ui";

export function SupportInbox({
  bookingId,
  compact = false,
  initialConversation = "",
}: {
  bookingId?: string;
  compact?: boolean;
  initialConversation?: string;
}) {
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [selected, setSelected] = useState(initialConversation);
  const [openedConversation, setOpenedConversation] =
    useState<SupportConversation | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [online, setOnline] = useState(false),
    [staff, setStaff] = useState(false),
    [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [creating, setCreating] = useState(false),
    [available, setAvailable] = useState(false);
  const [page, setPage] = useState(0);
  const pending = useRef({ key: "", body: "" });
  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/support?page=${page}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setConversations(data.conversations);
      setOnline(data.online);
      setStaff(data.staff);
      setSignedIn(data.signedIn);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [page]);
  const loadMessages = useCallback(async () => {
    if (!selected) return;
    try {
      const response = await fetch(`/api/support/${selected}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setOpenedConversation(data.conversation);
      setMessages((previous) =>
        [
          ...new Map(
            [...previous, ...data.messages].map((message: SupportMessage) => [
              message.id,
              message,
            ]),
          ).values(),
        ].sort((a, b) => a.created_at.localeCompare(b.created_at)),
      );
      if (data.messages.length)
        await api(`support/${selected}/read`, {
          at: data.messages.at(-1).created_at,
        });
    } catch (e) {
      setError((e as Error).message);
    }
  }, [selected]);
  useEffect(() => {
    const initial = setTimeout(load, 0);
    const timer = setInterval(load, 10000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [load]);
  useEffect(() => {
    if (!selected) return;
    const initial = setTimeout(loadMessages, 0);
    const stream = new EventSource(
      `/api/support/events?conversation=${encodeURIComponent(selected)}`,
    );
    stream.addEventListener("refresh", loadMessages);
    stream.addEventListener("ready", loadMessages);
    // Reconcile after reconnect and when streaming is unavailable behind a proxy.
    const timer = setInterval(loadMessages, 5000);
    return () => {
      stream.close();
      clearInterval(timer);
      clearTimeout(initial);
    };
  }, [selected, loadMessages]);
  useEffect(() => {
    if (!staff) return;
    const heartbeat = () =>
      api("support/presence", { available }).catch(() => {});
    void heartbeat();
    const timer = setInterval(heartbeat, 30000);
    return () => clearInterval(timer);
  }, [staff, available]);
  const conversation =
    conversations.find((c) => c.id === selected) ||
    (openedConversation?.id === selected ? openedConversation : null);
  return (
    <div className={`stack support-inbox ${compact ? "compact" : ""}`}>
      <p role="status">
        {online
          ? "Support is currently available. A member of staff will respond shortly."
          : "Support is currently offline. Please leave a message and we will respond as soon as possible."}
      </p>
      <Message error={error} />
      {staff && (
        <label className="check-label">
          <input
            type="checkbox"
            checked={available}
            onChange={(e) => setAvailable(e.target.checked)}
          />{" "}
          I am available for live support
        </label>
      )}
      <div className="actions">
        <button
          type="button"
          className="btn secondary small"
          onClick={() => {
            setCreating(true);
            setSelected("");
            setMessages([]);
            pending.current = { key: "", body: "" };
          }}
        >
          New conversation
        </button>
        <button
          type="button"
          className="btn secondary small"
          onClick={() => {
            void load();
            void loadMessages();
          }}
        >
          Refresh
        </button>
      </div>
      <div className="support-conversation-list" aria-label="Conversations">
        {conversations.map((c) => (
          <button
            type="button"
            className={`support-conversation ${selected === c.id ? "selected" : ""}`}
            key={c.id}
            onClick={() => {
              setSelected(c.id);
              setCreating(false);
              setMessages([]);
              setError("");
            }}
          >
            <strong>{c.subject}</strong>
            <span>
              {c.status}
              {c.assigned_to ? " · Assigned" : ""}
              {c.unread ? ` · ${c.unread} unread` : ""}
            </span>
          </button>
        ))}
        {!conversations.length && !creating && (
          <p>
            You have no conversations. Start a new conversation to contact
            support.
          </p>
        )}
      </div>
      {(page > 0 || conversations.length === 20) && (
        <div className="actions">
          <button
            type="button"
            className="btn secondary small"
            disabled={!page}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="btn secondary small"
            disabled={conversations.length < 20}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
      {selected && (
        <>
          <div
            className="support-messages"
            role="log"
            aria-label="Conversation messages"
            aria-live="polite"
          >
            {messages.length >= 100 && (
              <button
                type="button"
                className="btn secondary small"
                onClick={async () => {
                  const response = await fetch(
                    `/api/support/${selected}?before=${encodeURIComponent(messages[0].created_at)}`,
                  );
                  const data = await response.json();
                  if (response.ok)
                    setMessages((previous) => [...data.messages, ...previous]);
                  else setError(data.error);
                }}
              >
                Load earlier messages
              </button>
            )}
            {messages.map((m) => (
              <article
                className={`support-message ${m.sender_kind}`}
                key={m.id}
              >
                <strong>
                  {m.sender_kind === "staff" ? "Support team" : "Customer"}
                </strong>
                <p>{m.body}</p>
                <small>
                  {new Date(m.created_at).toLocaleString("en-GB", {
                    timeZone: "Europe/London",
                  })}
                </small>
              </article>
            ))}
          </div>
          {staff && conversation && (
            <div className="actions">
              <button
                type="button"
                className="btn secondary small"
                onClick={async () => {
                  try {
                    await api(`support/${selected}/manage`, {
                      status:
                        conversation.status === "closed" ? "open" : "closed",
                      assignToMe: Boolean(conversation.assigned_to),
                    });
                    await load();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                {conversation.status === "closed"
                  ? "Reopen conversation"
                  : "Close conversation"}
              </button>
              <button
                type="button"
                className="btn secondary small"
                onClick={async () => {
                  try {
                    await api(`support/${selected}/manage`, {
                      status: conversation.status,
                      assignToMe: true,
                    });
                    await load();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Assign to me
              </button>
            </div>
          )}
        </>
      )}
      {(creating || (selected && conversation?.status !== "closed")) && (
        <form
          method="post"
          className="stack"
          key={creating ? "new" : selected}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const form = e.currentTarget;
            const values = new FormData(form);
            const body = String(values.get("body"));
            if (!pending.current.key || pending.current.body !== body)
              pending.current = { key: crypto.randomUUID(), body };
            try {
              if (creating) {
                const result = await api<{ id: string }>("support", {
                  idempotencyKey: pending.current.key,
                  subject: values.get("subject"),
                  body,
                  replyEmail: values.get("email") || "",
                  bookingId,
                  website: "",
                });
                setSelected(result.id);
                setCreating(false);
              } else
                await api(`support/${selected}/message`, {
                  body,
                  idempotencyKey: pending.current.key,
                });
              pending.current = { key: "", body: "" };
              form.reset();
              await load();
              await loadMessages();
            } catch (e) {
              setError(
                `${(e as Error).message} Your message is still here; you can retry.`,
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {creating && (
            <div className="field">
              <label htmlFor="support-subject">Subject</label>
              <input
                id="support-subject"
                name="subject"
                required
                maxLength={150}
                defaultValue={
                  bookingId ? "Help with my booking" : "General enquiry"
                }
              />
            </div>
          )}
          {creating && !signedIn && !online && (
            <div className="field">
              <label htmlFor="support-email">Reply email (optional)</label>
              <input
                id="support-email"
                name="email"
                type="email"
                maxLength={254}
                autoComplete="email"
              />
              <small>
                Add an email if you would like a reply notification. Your
                conversation stays private in this browser for 30 days.
              </small>
            </div>
          )}
          <div className="field">
            <label htmlFor="support-message">Message</label>
            <textarea
              id="support-message"
              name="body"
              required
              minLength={1}
              maxLength={3000}
            />
          </div>
          <button className="btn" disabled={busy}>
            {busy ? "Sending…" : "Send message"}
          </button>
        </form>
      )}
    </div>
  );
}
