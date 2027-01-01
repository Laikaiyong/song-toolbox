import type { Video } from "./api";

type Message = { event?: string; method?: string; info?: unknown };
/** What a player says about itself. Only services with controls we can use give one. */
export type Report = { time?: number; speed?: number; playing?: boolean };
type Embed = {
  name: string;
  origin: string;
  src: (url: URL, autoplay: boolean) => string;
  /** Asks the player to report what happens. Sent as a message, so no outside script runs in this page. */
  hello: object;
  ended: (message: Message) => boolean;
  /** The owner does not let it play outside the service. The player says so as soon as it loads. */
  refused?: (message: Message) => boolean;
  report?: (message: Message) => Report | undefined;
};

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];

export const EMBEDS: Record<Video["service"], Embed> = {
  youtube: {
    name: "YouTube",
    origin: "https://www.youtube.com",
    src: (url, autoplay) => `https://www.youtube.com/embed/${url.searchParams.get("v")}?${new URLSearchParams({ autoplay: autoplay ? "1" : "0", playsinline: "1", rel: "0", enablejsapi: "1", origin: location.origin })}`,
    hello: { event: "listening", id: 1, channel: "widget" },
    ended: ({ event, info }) => (event === "onStateChange" ? info : (info as { playerState?: number } | undefined)?.playerState) === 0,
    refused: ({ event, info }) => event === "onError" && (info === 101 || info === 150),
    report: ({ event, info }) => {
      if ((event !== "infoDelivery" && event !== "initialDelivery") || !info) return;
      const { currentTime, playbackRate, playerState } = info as { currentTime?: number; playbackRate?: number; playerState?: number };
      return { time: currentTime, speed: playbackRate, playing: playerState === 1 };
    },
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
/** Takes words such as "Official Music Video" out, so a video's title finds karaoke versions of its song. */
export const karaokeOnYouTube = (query: string) => {
  const song = query.replace(/official|(music|lyrics?) video|\bMV\b|\blyrics?\b|官方|完整版|歌[詞词]版?|[【】《》()[\]|-]/gi, " ").replace(/\s+/g, " ").trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song || query} karaoke`)}`;
};

/** Links to these services go in the sing queue. Any other link is taken as one to a file. */
export const playsHere = (link: string) => /^(https?:\/\/)?([\w-]+\.)*(youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|soundcloud\.com)(\/|$)/i.test(link.trim());
