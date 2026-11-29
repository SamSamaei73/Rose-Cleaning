import { PageReadiness } from "@/components/cleaning-loader";
export default function AdminAccess({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main id="main" className="admin-access" tabIndex={-1}>
      <PageReadiness>{children}</PageReadiness>
    </main>
  );
}
