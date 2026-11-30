import { SupportInbox } from "@/components/support-inbox";
export default function Support() {
  return (
    <>
      <div className="portal-heading">
        <div>
          <h1>Support</h1>
          <p>
            Your conversations with our support team. To report a problem with
            a booking, use its details page.
          </p>
        </div>
      </div>
      <SupportInbox />
    </>
  );
}
