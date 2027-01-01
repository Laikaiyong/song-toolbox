import { t } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { api, keyName, signed, type Song } from "@/lib/api";
import { player, usePlayer } from "@/lib/player";

/** Key, speed and the original singer. The same three everywhere a song plays. */
export function Tuning({ song, disabled, className = "space-y-3" }: { song: Song; disabled?: boolean; className?: string }) {
  const { semitones, rate, vocals } = usePlayer();
  const [fit, setFit] = useState<number | null>(null);
  useEffect(() => {
    api.fit(song.id).then((f) => setFit(f.semitones), () => setFit(null));
  }, [song.id]);
  const key = [song.analysis && keyName(song.analysis, semitones), semitones !== 0 && signed(semitones)].filter(Boolean).join(" ");

  return (
    <div className={className}>
      <div>
        <Slider label={t("Key")} disabled={disabled} min={-7} max={7} step={1} value={semitones} show={key || t("as recorded")} onChange={(to) => player.tune({ semitones: to })} />
        {fit !== null && fit !== semitones && !disabled && (
          <Button size="sm" variant="outline" className="mt-1" onClick={() => player.tune({ semitones: fit })}>{t("Fit my voice ({0})", signed(fit))}</Button>
        )}
      </div>
      <Slider label={t("Speed")} disabled={disabled} min={0.5} max={1.5} step={0.05} value={rate} show={`${Math.round(rate * 100)}%`} onChange={(to) => player.tune({ rate: to })} />
      {song.status === "ready" && (
        <Slider label={t("Original singer")} min={0} max={1} step={0.05} value={vocals} show={vocals ? `${Math.round(vocals * 100)}%` : t("off")} onChange={(v) => player.setVocals(v)} />
      )}
    </div>
  );
}
