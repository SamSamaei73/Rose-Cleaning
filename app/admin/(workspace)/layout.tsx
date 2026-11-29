import { staffNotifications } from "@/lib/server/staff-notifications";
import { requirePageSession } from "@/lib/server/auth";
import { AdminShell } from "@/components/admin/admin-shell";
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession(true);
  return (
    <AdminShell
      notifications={await staffNotifications()}
      localDevelopment={process.env.ROSE_LOCAL_DEVELOPMENT === "true"}
      session={session}
    >
      {children}
    </AdminShell>
  );
}
