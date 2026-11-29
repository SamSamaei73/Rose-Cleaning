import { authorisedConversation } from "@/lib/server/support";
import { supabaseAdmin } from "@/lib/server/supabase";
import { fail } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("conversation") || "";
    await authorisedConversation(id);
    const db = supabaseAdmin();
    const channel = db.channel(`support:${id}`, { config: { private: true } });
    let close = () => {};
    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        let closed = false;
        const send = (text: string) => {
          if (!closed) controller.enqueue(encoder.encode(text));
        };
        const timeout = setTimeout(() => close(), 25000);
        close = () => {
          if (closed) return;
          closed = true;
          clearTimeout(timeout);
          void db.removeChannel(channel);
          controller.close();
        };
        channel
          .on("broadcast", { event: "message" }, () =>
            send("event: refresh\ndata: {}\n\n"),
          )
          .subscribe((status) => {
            if (status === "SUBSCRIBED") send("event: ready\ndata: {}\n\n");
          });
        request.signal.addEventListener("abort", close, { once: true });
        send("retry: 1500\n\n");
      },
      cancel() {
        close();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
