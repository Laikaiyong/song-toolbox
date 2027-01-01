import { useEffect, useState } from "react";
import { api, type Latin, type Lyrics, type Song } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useSaved } from "./useSaved";

export const LATIN_NAMES: Record<Latin["kind"], string> = { pinyin: t("Pinyin"), jyutping: t("Jyutping"), romaji: t("Romaji"), korean: t("Latin letters") };

/** The words in Latin letters, for lyrics in Chinese, Japanese or Korean. */
export function useLatin(song: Song, lyrics: Lyrics | null) {
  const [wanted, setWanted] = useSaved("latin", "no");
  const [latin, setLatin] = useState<{ for: Lyrics; found: Latin | null } | null>(null);
  useEffect(() => {
    if (!lyrics?.lines.length) return;
    let gone = false;
    api.latin(song.id).then((found) => { if (!gone) setLatin({ for: lyrics, found }); }, () => {});
    return () => { gone = true; };
  }, [song.id, lyrics]);
  const found = latin?.for === lyrics ? latin?.found ?? null : null;
  const on = wanted === "yes";
  return { kind: latin?.found?.kind ?? null, lines: on ? found?.lines ?? null : null, on, toggle: () => setWanted(on ? "no" : "yes") };
}
