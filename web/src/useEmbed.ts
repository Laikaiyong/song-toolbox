import { useEffect, useRef } from "react";
import type { EMBEDS } from "@/lib/embeds";

/** Listens to a service's player. Give the frame `ref={frame}` and `onLoad={greet}`. */
export function useEmbed(service: (typeof EMBEDS)[keyof typeof EMBEDS], onChange: (state: "ended" | "refused") => void) {
  const frame = useRef<HTMLIFrameElement>(null);
  const tell = useRef(onChange);
  useEffect(() => { tell.current = onChange; });
  const greet = () => frame.current?.contentWindow?.postMessage(JSON.stringify(service.hello), service.origin);
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== service.origin) return;
      let message;
      try { message = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
      if (!message) return;
      if (message.event === "ready" || message.method === "ready") frame.current.contentWindow?.postMessage(JSON.stringify(service.hello), service.origin);
      if (service.ended(message)) tell.current("ended");
      if (service.refused?.(message)) tell.current("refused");
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [service]);
  return { frame, greet };
}
