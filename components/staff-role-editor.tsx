"use client";
import { useState } from "react";
import { api, Message } from "./ui";
export function StaffRoleEditor({
  users,
}: {
  users: { id: string; email: string }[];
}) {
  const [error, setError] = useState(""),
    [message, setMessage] = useState("");
  return (
    <form
      className="card stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        try {
          const r = await api<{ message: string }>("admin/roles", {
            userId: f.get("user"),
            role: f.get("role"),
            disabled: f.get("disabled") === "on",
          });
          setMessage(r.message);
          setError("");
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <h2 style={{ fontSize: 24 }}>Manage staff access</h2>
      <Message error={error} message={message} />
      <p>
        Select an existing account. New staff identities are provisioned through
        the protected bootstrap process.
      </p>
      <label>
        Account
        <select name="user" required>
          <option value="">Select account</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.email}
            </option>
          ))}
        </select>
      </label>
      <label>
        Staff role
        <select name="role">
          <option value="admin">Admin</option>
          <option value="super_admin">Super admin</option>
        </select>
      </label>
      <label className="check-label">
        <input name="disabled" type="checkbox" /> Disable staff access
      </label>
      <button className="btn">Update staff access</button>
    </form>
  );
}
