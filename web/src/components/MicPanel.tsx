import { Slider } from "@/components/ui/slider";
import { t } from "@/lib/i18n";
import type { useMic } from "@/useMic";

const percent = (n: number) => (n ? `${Math.round(n * 100)}%` : t("off"));

export function MicPanel({ mic }: { mic: ReturnType<typeof useMic> }) {
  const { guide, setGuide, aloud, setAloud, levels, change, error } = mic;
  return (
    <section aria-label={t("Microphone")} className="border-t border-line bg-side px-4 py-4 sm:px-6">
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-text" checked={guide} onChange={(e) => setGuide(e.target.checked)} />{t("Show my pitch and score")}</label>
        <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-text" checked={aloud} onChange={(e) => setAloud(e.target.checked)} />{t("Hear my voice")}</label>
      </div>
      {aloud && (
        <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-3">
          <Slider label={t("My voice")} min={0} max={1.5} step={0.05} value={levels.volume} show={percent(levels.volume)} onChange={(volume) => change({ volume })} />
          <Slider label={t("Reverb")} min={0} max={1} step={0.05} value={levels.reverb} show={percent(levels.reverb)} onChange={(reverb) => change({ reverb })} />
          <Slider label={t("Echo")} min={0} max={1} step={0.05} value={levels.echo} show={percent(levels.echo)} onChange={(echo) => change({ echo })} />
        </div>
      )}
      <p role="status" className={`mt-2 text-sm ${error ? "text-bad" : "text-soft"}`}>{error ?? t("Use headphones with a wire. Through speakers the microphone also hears the song, and your voice can howl. Wireless ones make you hear yourself late.")}</p>
    </section>
  );
}
