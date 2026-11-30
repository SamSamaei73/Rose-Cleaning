import { requirePageSession } from "@/lib/server/auth";
import { getAddresses } from "@/lib/server/repository";
import { safeDestination } from "@/lib/server/onboarding";
import { OnboardingForm } from "@/components/onboarding-form";
import { hasAcceptedTerms } from "@/lib/server/terms";
import { currentTerms } from "@/lib/legal/terms";
import { isDemo } from "@/lib/server/config";
export default async function CompleteProfile({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await requirePageSession();
  const addresses = await getAddresses(session);
  const termsRequired =
    !isDemo() &&
    session.role === "customer" &&
    !(await hasAcceptedTerms(session.user.id));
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
        termsVersion={termsRequired ? currentTerms.version : undefined}
      />
    </main>
  );
}
