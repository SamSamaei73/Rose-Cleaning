import { notFound, redirect } from "next/navigation";
import { BookPage } from "@/components/book-page";
import { requirePageSession } from "@/lib/server/auth";
import { requireCustomerProfile } from "@/lib/server/onboarding";
import { getCatalogue } from "@/lib/server/repository";
export default async function ServiceRequest({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const session = await requirePageSession();
  await requireCustomerProfile(session, `/dashboard/services/${slug}`);
  const service = (await getCatalogue()).services.find(
    (s) => s.id === slug && s.active && s.kind === "service",
  );
  if (!service) notFound();
  if (service.bookable === false)
    redirect(slug === "office-cleaning" ? "/office-quote" : "/contact");
  return <BookPage service={slug} />;
}
