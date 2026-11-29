import { requirePageSession } from "@/lib/server/auth";
import { getAddresses } from "@/lib/server/repository";
import { safeDestination } from "@/lib/server/onboarding";
import { OnboardingForm } from "@/components/onboarding-form";
export default async function CompleteProfile({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await requirePageSession();
  const addresses = await getAddresses(session);
  return (
    <main className="section stack" style={{ maxWidth: 780, margin: "auto" }}>
      <h1>Complete your profile</h1>
      <p>
        Add your contact details and default address before requesting a clean.
        You can update these later.
      </p>
      <OnboardingForm
        profile={session.user}
        address={addresses.find((a) => a.is_default) || addresses[0]}
        next={safeDestination((await searchParams).next)}
      />
    </main>
  );
}
