import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { api, keyName, type Latin, signed, type Song, type Take } from "@/lib/api";
import { t } from "@/lib/i18n";
import { LATIN_NAMES } from "@/useLatin";

/** Saves a video with the words lighting up, for a take or for the song alone. */
export function VideoDialog({ song, take, onClose }: { song: Song; take?: Take; onClose: () => void }) {
  const [shape, setShape] = useState<"wide" | "tall">("wide");
  const [kind, setKind] = useState<Latin["kind"] | null>(null);
  const [latin, setLatin] = useState(false);
  const [semitones, setSemitones] = useState(0);
  const [vocals, setVocals] = useState(0);
  const [reverb, setReverb] = useState(0);
  const [echo, setEcho] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { api.latin(song.id).then((found) => setKind(found?.kind ?? null), () => {}); }, [song.id]);

  const save = () => {
    setBusy(true);
    setNote(t("Drawing the video. This can take a minute or two."));
    const look = { shape, latin: latin && kind !== null };
    (take ? api.recordingVideo(take, look) : api.songVideo(song, { ...look, semitones, vocals, reverb, echo }))
      .then(() => setNote(t("Saved to your downloads.")), (e: Error) => setNote(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <Dialog title={take ? t("Save your singing as a video") : t("Save a karaoke video")} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="block">{t("Shape")}
          <Select className="mt-1" value={shape} onChange={(e) => setShape(e.target.value as typeof shape)}>
            <option value="wide">{t("Wide, for a TV or YouTube")}</option>
            <option value="tall">{t("Tall, for phones and Shorts")}</option>
          </Select>
        </label>
        {!take && (
          <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
            <Slider label={t("Key")} min={-7} max={7} step={1} value={semitones} show={[song.analysis && keyName(song.analysis, semitones), semitones !== 0 && signed(semitones)].filter(Boolean).join(" ")} onChange={setSemitones} />
            <Slider label={t("Original singer")} min={0} max={1} step={0.05} value={vocals} show={vocals ? `${Math.round(vocals * 100)}%` : t("off")} onChange={setVocals} />
            <Slider label={t("Reverb")} min={0} max={1} step={0.05} value={reverb} show={reverb ? `${Math.round(reverb * 100)}%` : t("off")} onChange={setReverb} />
            <Slider label={t("Echo")} min={0} max={1} step={0.05} value={echo} show={echo ? `${Math.round(echo * 100)}%` : t("off")} onChange={setEcho} />
          </div>
        )}
        {kind && <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-text" checked={latin} onChange={(e) => setLatin(e.target.checked)} />{t("Also show {0}", LATIN_NAMES[kind])}</label>}
        <Button type="submit" variant="primary" disabled={busy}>{busy ? t("Working…") : t("Save the video")}</Button>
        <p role="status" className="empty:hidden">{note}</p>
        <p className="text-sm text-soft">{t("Fine to keep for yourself. To post it, you need permission for the song and its words. YouTube may mute it, take it down or pay the owner instead.")}</p>
      </form>
    </Dialog>
  );
}
