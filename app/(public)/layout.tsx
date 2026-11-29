import { Suspense } from "react";
import { DemoBar, Footer, Header, HeaderFallback } from "@/components/chrome";
import { CleaningLoader, PageReadiness } from "@/components/cleaning-loader";
import { SupportWidget } from "@/components/support-widget";
import { isDemo } from "@/lib/server/config";
export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <DemoBar />
      <Suspense
        fallback={
          <>
            <HeaderFallback />
            <CleaningLoader scope="shell" />
          </>
        }
      >
        <Header />
      </Suspense>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<CleaningLoader scope="page" />}>
          <PageReadiness>{children}</PageReadiness>
        </Suspense>
      </main>
      <Footer />
      {!isDemo() && <SupportWidget />}
    </>
  );
}
