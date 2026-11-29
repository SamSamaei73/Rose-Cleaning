"use client";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  Sparkles,
  Users,
  Layers,
  MessageSquare,
  UserRound,
  ArrowUpRight,
} from "lucide-react";
import Link from "@/components/app-link";
import { ActionButton } from "@/components/ui";
import { PageReadiness } from "@/components/cleaning-loader";
import { brand } from "@/lib/brand";
import type { Session } from "@/lib/types";
const items = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/bookings", label: "Bookings", icon: ClipboardList },
  { href: "/admin/calendar", label: "Schedule", icon: CalendarDays },
  { href: "/admin/cleaners", label: "Cleaners", icon: Sparkles },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/catalogue", label: "Services", icon: Layers },
];
export function AdminShell({
  session,
  unreadMessages,
  children,
}: {
  session: Session;
  unreadMessages: number;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const current = items.find((i) =>
    i.href === "/admin" ? path === i.href : path.startsWith(i.href),
  );
  const title =
    current?.label ||
    (path.startsWith("/admin/support")
      ? "Messages"
      : path.startsWith("/admin/account")
        ? "Staff account"
        : path.startsWith("/admin/feedback")
          ? "Feedback & complaints"
          : "Rose operations");
  return (
    <div className="admin-shell">
      <aside className="admin-rail">
        <Link
          href="/admin"
          className="admin-logo"
          aria-label="Rose operations home"
        >
          <Image src={brand.logo} alt="Rose" width={48} height={48} priority />
        </Link>
        <nav aria-label="Staff navigation">
          {items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="rail-link"
              aria-label={label}
              aria-current={current?.href === href ? "page" : undefined}
            >
              <Icon size={21} aria-hidden="true" />
              <span className="rail-tooltip">{label}</span>
            </Link>
          ))}
        </nav>
        <Link
          href="/"
          className="rail-link rail-site"
          aria-label="Public website"
        >
          <ArrowUpRight size={20} />
          <span className="rail-tooltip">Public website</span>
        </Link>
      </aside>
      <div className="admin-body">
        <header className="admin-header">
          <div>
            <span className="admin-wordmark">
              ROSE <span>OPERATIONS</span>
            </span>
            <p className="admin-current">{title}</p>
          </div>
          <div className="admin-header-actions">
            <Link
              className="admin-icon-button"
              href="/admin/support"
              aria-label={`Messages${unreadMessages ? `, ${unreadMessages} unread` : ""}`}
              title="Messages"
            >
              <MessageSquare size={20} />
              {unreadMessages > 0 && (
                <span className="admin-badge">{unreadMessages}</span>
              )}
            </Link>
            <details className="admin-account">
              <summary className="admin-icon-button" aria-label="Staff account">
                <UserRound size={20} />
              </summary>
              <div className="admin-popover">
                <strong>{session.user.full_name || "Rose staff"}</strong>
                <small>{session.user.email}</small>
                <small>{session.role.replaceAll("_", " ")}</small>
                <Link href="/admin/account">Account & access</Link>
                <Link href="/admin/change-password">Change password</Link>
                <ActionButton path="auth" body={{ action: "logout" }}>
                  Log out
                </ActionButton>
              </div>
            </details>
          </div>
        </header>
        <main id="main" className="admin-main" tabIndex={-1}>
          <PageReadiness>{children}</PageReadiness>
        </main>
      </div>
    </div>
  );
}
