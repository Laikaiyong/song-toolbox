import { useEffect, useRef } from "react";
import type { EMBEDS, Report } from "@/lib/embeds";

type Listeners = { onChange: (state: "ended" | "refused") => void; onReport?: (report: Report) => void };

/** Listens to a service's player. Give the frame `ref={frame}` and `onLoad={greet}`. */
export function useEmbed(service: (typeof EMBEDS)[keyof typeof EMBEDS], listeners: Listeners) {
  const frame = useRef<HTMLIFrameElement>(null);
  const tell = useRef(listeners);
  useEffect(() => { tell.current = listeners; });
  const send = (message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify(message), service.origin);
  const greet = () => send(service.hello);
  const command = (func: string, ...args: unknown[]) => send({ event: "command", func, args });
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== service.origin) return;
      let message;
      try { message = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
      if (!message) return;
      if (message.event === "ready" || message.method === "ready") greet();
      const report = service.report?.(message);
      if (report) tell.current.onReport?.(report);
      if (service.ended(message)) tell.current.onChange("ended");
      if (service.refused?.(message)) tell.current.onChange("refused");
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [service]);
  return { frame, greet, command };
}
