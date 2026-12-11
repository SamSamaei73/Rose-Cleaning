import { redirect } from "next/navigation";
import { customerEntryHref, hidePublicSignIn } from "@/lib/navigation";
import { getSession } from "@/lib/server/auth";
import { BookPage } from "@/components/book-page";
export const metadata = { title: "Request a clean" };
export default async function Book({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const { service } = await searchParams;
  if (hidePublicSignIn && !(await getSession())) {
    redirect(customerEntryHref(false, service));
  }
  return (
    <div className="container" style={{ paddingTop: 40 }}>
      <BookPage service={service} />
    </div>
  );
}
