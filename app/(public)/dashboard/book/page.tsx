import { redirect } from "next/navigation";

import { BookPage } from "@/components/book-page";
export const metadata = { title: "Request a clean" };
export default async function Book({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const { service } = await searchParams;
  if (service) redirect(`/dashboard/services/${encodeURIComponent(service)}`);
  return <BookPage service={service} />;
}
