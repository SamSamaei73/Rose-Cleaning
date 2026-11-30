import { notFound } from "next/navigation";
import { TermsDocument } from "@/components/terms-document";
import { currentTerms, termsVersions } from "@/lib/legal/terms";

// Each published version stays available at a permanent address so an
// acceptance record always points to the exact wording that was accepted.
export function generateStaticParams() {
  return Object.keys(termsVersions).map((version) => ({ version }));
}
export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ version: string }>;
}) {
  const { version } = await params;
  return { title: `Terms and Conditions (version ${version})` };
}

export default async function TermsVersion({
  params,
}: {
  params: Promise<{ version: string }>;
}) {
  const { version } = await params;
  const terms = termsVersions[version];
  if (!terms) notFound();
  return (
    <TermsDocument terms={terms} current={version === currentTerms.version} />
  );
}
