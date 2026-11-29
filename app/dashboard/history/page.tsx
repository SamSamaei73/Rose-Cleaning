import { CustomerBookingsPage } from "@/components/customer-bookings-page";
export default async function History({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <CustomerBookingsPage
      history
      page={Number((await searchParams).page) || 0}
    />
  );
}
