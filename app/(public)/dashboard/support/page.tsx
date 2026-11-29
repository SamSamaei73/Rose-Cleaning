import { SupportInbox } from "@/components/support-inbox";
export default function Support() {
  return (
    <>
      <div className="portal-heading">
        <div>
          <h1>Rose support</h1>
          <p>
            Your conversations with the Rose team. Report a booking issue from
            its details page.
          </p>
        </div>
      </div>
      <SupportInbox />
    </>
  );
}
