import { t } from "@/lib/i18n";
import { ListMusic, Maximize2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, SlidersVertical, Volume1, Volume2, VolumeX } from "lucide-react";
import { useRef } from "react";
import { Cover } from "@/components/Cover";
import { FavouriteButton } from "@/components/SongMenu";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { Range } from "@/components/ui/slider";
import { clock } from "@/lib/api";
import { useApp } from "@/lib/app";
import { player, usePlayer, usePlayerPart } from "@/lib/player";
import { Tuning } from "./Tuning";

export function PlayerBar({ panel, onPanel }: { panel: boolean; onPanel: () => void }) {
  const { songs, sing } = useApp();
  const id = usePlayerPart((s) => s.song?.id);
  const tuned = usePlayerPart((s) => s.semitones !== 0 || s.rate !== 1 || s.vocals !== 1);
  const song = songs.find((s) => s.id === id);
  if (!song) return null;
  const ready = song.status === "ready";
  return (
    <section aria-label={t("Player")} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-4 border-t border-line bg-side px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" aria-label={t("Open the big player")} title={t("Open the big player")} className="group relative shrink-0 overflow-hidden rounded" onClick={() => sing(song)}>
          <Cover song={song} className="w-14" />
          <span className="absolute inset-0 grid place-items-center bg-black/55 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"><Maximize2 size={20} /></span>
        </button>
        <div className="min-w-0">
          <p className="truncate font-semibold">{song.title}</p>
          <p className="truncate text-sm text-soft">{song.artist}</p>
        </div>
        <FavouriteButton song={song} />
      </div>

      <Transport />

      <div className="flex items-center justify-end gap-0.5">
        {ready && <Button variant="primary" size="sm" className="mr-1" onClick={() => sing(song)}>{t("Sing")}</Button>}
        <Popover label={t("Key and speed")} icon={<SlidersVertical size={19} />} className={tuned ? "text-accent" : ""} panelClass="w-72 p-4!">
          {() => <Tuning song={song} />}
        </Popover>
        <Button size="icon" aria-label={t("Up next and lyrics")} title={t("Up next and lyrics")} aria-pressed={panel} className={panel ? "text-accent" : ""} onClick={onPanel}><ListMusic size={20} /></Button>
        <Volume />
      </div>
    </section>
  );
}

export function Transport({ disabled = false }: { disabled?: boolean }) {
  const { song, phase, time, error, shuffled, repeat } = usePlayer();
  if (!song) return null;
  const playing = phase === "playing";
  const waiting = phase === "loading" || phase === "idle";
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-center gap-1">
        <Button size="icon" aria-label={t("Shuffle")} title={t("Shuffle")} aria-pressed={shuffled} className={shuffled ? "text-accent" : ""} onClick={() => player.toggleShuffle()}><Shuffle size={18} /></Button>
        <Button size="icon" aria-label={t("Previous song")} title={t("Previous song")} disabled={disabled} onClick={() => player.skip(-1)}><SkipBack size={20} className="fill-current" /></Button>
        <Button variant="primary" size="icon" className="rounded-full!" aria-label={playing ? t("Pause") : t("Play")} disabled={waiting || disabled} onClick={() => player.toggle()}>
          {playing ? <Pause size={20} className="fill-current" /> : <Play size={20} className="ml-0.5 fill-current" />}
        </Button>
        <Button size="icon" aria-label={t("Next song")} title={t("Next song")} disabled={disabled} onClick={() => player.skip(1)}><SkipForward size={20} className="fill-current" /></Button>
        <Button size="icon" aria-label={{ off: t("Repeat is off"), all: t("Repeating all songs"), one: t("Repeating this song") }[repeat]} title={t("Repeat")} className={repeat === "off" ? "" : "text-accent"} onClick={() => player.toggleRepeat()}>
          {repeat === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
        </Button>
      </div>
      {error ? <p role="alert" className="truncate text-center text-sm text-bad">{error}</p> : (
        <div className="flex items-center gap-2 text-xs text-soft tabular-nums">
          <span className="w-9 text-right">{phase === "loading" ? "…" : clock(time)}</span>
          <Range aria-label={t("Position")} className="min-w-0 flex-1" disabled={disabled} min={0} max={song.duration} step={0.5} value={time} onChange={(to) => player.seek(to)} />
          <span className="w-9">{clock(song.duration)}</span>
        </div>
      )}
    </div>
  );
}

function Volume() {
  const volume = usePlayerPart((s) => s.volume);
  const before = useRef(volume || 1);
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex items-center max-lg:hidden">
      <Button size="icon" aria-label={volume ? t("Mute") : t("Unmute")} onClick={() => { if (volume) before.current = volume; player.setVolume(volume ? 0 : before.current); }}><Icon size={20} /></Button>
      <Range aria-label={t("Volume")} className="w-22" min={0} max={1} step={0.02} value={volume} onChange={(v) => player.setVolume(v)} />
    </div>
  );
}
