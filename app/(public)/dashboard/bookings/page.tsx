import { CustomerBookingsPage } from "@/components/customer-bookings-page";
export const metadata = { title: "Your bookings" };
export default async function Bookings({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return <CustomerBookingsPage page={Number((await searchParams).page) || 0} />;
}
