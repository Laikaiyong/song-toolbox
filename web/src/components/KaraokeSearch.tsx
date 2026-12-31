import type { ReactNode } from "react";
import { karaokeOnYouTube } from "@/lib/embeds";

export function KaraokeSearch({ song, children = "Find karaoke" }: { song: string; children?: ReactNode }) {
  return <a className="inline-flex h-10 shrink-0 items-center rounded-md bg-raised px-4 font-medium hover:bg-line" href={karaokeOnYouTube(song)} target="_blank" rel="noreferrer">{children}</a>;
}
