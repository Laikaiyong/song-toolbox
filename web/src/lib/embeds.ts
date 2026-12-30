import type { Video } from "./api";

type Message = { event?: string; method?: string; info?: unknown };
type Embed = {
  name: string;
  origin: string;
  src: (url: URL) => string;
  /** Asks the player to report what happens. Sent as a message, so no outside script runs in this page. */
  hello: object;
  ended: (message: Message) => boolean;
};

export const EMBEDS: Record<Video["service"], Embed> = {
  youtube: {
    name: "YouTube",
    origin: "https://www.youtube.com",
    src: (url) => `https://www.youtube.com/embed/${url.searchParams.get("v")}?${new URLSearchParams({ autoplay: "1", playsinline: "1", rel: "0", enablejsapi: "1", origin: location.origin })}`,
    hello: { event: "listening", id: 1, channel: "widget" },
    ended: ({ event, info }) => (event === "onStateChange" ? info : (info as { playerState?: number } | undefined)?.playerState) === 0,
  },
  vimeo: {
    name: "Vimeo",
    origin: "https://player.vimeo.com",
    src: (url) => {
      const [id, secret] = url.pathname.slice(1).split("/");
      return `https://player.vimeo.com/video/${id}?autoplay=1${secret ? `&h=${secret}` : ""}`;
    },
    hello: { method: "addEventListener", value: "ended" },
    // Vimeo takes "ended" as the name, then reports it as "finish".
    ended: ({ event }) => event === "finish" || event === "ended",
  },
  soundcloud: {
    name: "SoundCloud",
    origin: "https://w.soundcloud.com",
    src: (url) => `https://w.soundcloud.com/player/?${new URLSearchParams({ url: url.href, auto_play: "true", visual: "true" })}`,
    hello: { method: "addEventListener", value: "finish" },
    ended: ({ method }) => method === "finish",
  },
};

export const isLink = (text: string) => /^(https?:\/\/|www\.)\S+$/i.test(text.trim());
export const karaokeOnYouTube = (query: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${query} karaoke`)}`;
