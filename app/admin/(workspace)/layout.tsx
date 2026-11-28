import Link from "@/components/app-link";
import { requirePageSession } from "@/lib/server/auth";
import { ActionButton } from "@/components/ui";
import "../../dashboard/dashboard.css";
export const metadata = { robots: { index: false, follow: false } };
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession(true);
  return (
    <div className="portal">
      <aside className="portal-sidebar">
        <p className="side-label">
          Rose operations · {session.role.replaceAll("_", " ")}
        </p>
        <nav className="side-nav" aria-label="Staff navigation">
          {[
            ["", "Overview"],
            ["bookings", "Bookings"],
            ["calendar", "Calendar"],
            ["customers", "Customers"],
            ["cleaners", "Cleaners"],
            ["catalogue", "Services & pricing"],
            ["support", "Support inbox"],
            ["feedback", "Feedback & complaints"],
            ["payments", "Payments"],
            ["settings", "Settings"],
            ["outbox", "Notifications"],
          ].map(([slug, label]) => (
            <Link href={`/admin${slug ? `/${slug}` : ""}`} key={slug}>
              {label}
            </Link>
          ))}
        </nav>
        <ActionButton path="auth" body={{ action: "logout" }}>
          Log out
        </ActionButton>
      </aside>
      <div className="portal-main">{children}</div>
    </div>
  );
}
