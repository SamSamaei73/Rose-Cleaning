import { CustomerServices } from "@/components/customer-services";
import { getCatalogue } from "@/lib/server/repository";
export const metadata = { title: "Choose your clean" };
export default async function Services() {
  return (
    <>
      <div className="portal-heading">
        <div>
          <h1>Choose your clean</h1>
          <p>Find the right service for your space.</p>
        </div>
      </div>
      <CustomerServices catalogue={await getCatalogue()} />
    </>
  );
}
