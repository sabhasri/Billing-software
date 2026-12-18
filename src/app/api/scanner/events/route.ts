// POS screen: a live connection (server-sent events) that carries status changes and phone scans.
import { NextRequest } from "next/server";
import { attachDesktop, detachDesktop, getPairing } from "@/lib/scanner/registry";
import { fail, scannerUser } from "@/lib/scanner/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;
  const pairing = getPairing(req.nextUrl.searchParams.get("pairingId") || "", user.id);
  if (!pairing) return fail("This pairing has ended.", 404);

  const encoder = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const write = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const channel = {
        send: (event: string, data: unknown) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        close: () => {
          try {
            controller.close();
          } catch {}
        },
      };
      // A quiet line every 15 seconds keeps the connection from being closed as idle.
      const beat = setInterval(() => write(": ping\n\n"), 15 * 1000);
      stop = () => {
        clearInterval(beat);
        detachDesktop(pairing, channel);
        channel.close();
      };
      req.signal.addEventListener("abort", stop);
      write("retry: 3000\n\n");
      attachDesktop(pairing, channel);
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
