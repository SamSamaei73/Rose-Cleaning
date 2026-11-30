import { TermsDocument } from "@/components/terms-document";
import { currentTerms } from "@/lib/legal/terms";

export const metadata = {
  title: "Terms and Conditions",
  description: "The Terms & Conditions for Rose Cleaning services.",
};

export default function Terms() {
  return <TermsDocument terms={currentTerms} current />;
}
