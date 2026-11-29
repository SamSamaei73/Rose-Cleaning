import { requirePageSession } from "@/lib/server/auth";
import { unreadSupport } from "@/lib/server/account-records";
import { AdminShell } from "@/components/admin/admin-shell";
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession(true);
  return (
    <AdminShell
      session={session}
      unreadMessages={await unreadSupport(session, true)}
    >
      {children}
    </AdminShell>
  );
}
