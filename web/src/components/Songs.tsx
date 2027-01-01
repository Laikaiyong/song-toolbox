import { fromEngine, t } from "@/lib/i18n";
import { Pause, Play } from "lucide-react";
import { Cover } from "@/components/Cover";
import { FavouriteButton, SongMenu } from "@/components/SongMenu";
import { Button } from "@/components/ui/button";
import { api, clock, keyName, type Song } from "@/lib/api";
import { useApp, WORKING } from "@/lib/app";
import { player, usePlayerPart } from "@/lib/player";

type ListProps = { songs: Song[]; playlistId?: string };

const start = (song: Song, songs: Song[]) =>
  player.state.song?.id === song.id && player.state.phase !== "idle" ? player.toggle() : void player.open(song, songs);

/** The one next step for a song: sing it, prepare it, or wait. */
export function SingButton({ song }: { song: Song }) {
  const { sing, attempt, refresh } = useApp();
  if (song.status === "ready") return <Button size="sm" variant="secondary" onClick={() => sing(song)}>{t("Sing")}</Button>;
  if (WORKING[song.status]) return <span role="status" className="flex h-8 items-center text-sm text-accent">{WORKING[song.status]}</span>;
  return (
    <Button size="sm" variant="outline" title={song.error ? t("Could not finish: {0}", fromEngine(song.error)) : undefined} onClick={() => void attempt(api.karaoke(song.id), refresh)}>
      {song.status === "failed" ? t("Try again") : t("Make karaoke")}
    </Button>
  );
}

function usePlaying(song: Song) {
  const loaded = usePlayerPart((s) => s.song?.id === song.id);
  const playing = usePlayerPart((s) => s.song?.id === song.id && s.phase === "playing");
  return { loaded, playing };
}

export function SongGrid({ songs }: ListProps) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-5 gap-y-7">
      {songs.map((song) => <Card key={song.id} song={song} songs={songs} />)}
    </ul>
  );
}

function Card({ song, songs }: { song: Song; songs: Song[] }) {
  const { loaded, playing } = usePlaying(song);
  return (
    <li className="min-w-0">
      <button type="button" aria-label={t(playing ? "Pause {0}" : "Play {0}", song.title)} className="group relative block w-full" onClick={() => start(song, songs)}>
        <Cover song={song} className="w-full" />
        <span className={`absolute right-2 bottom-2 grid h-11 w-11 place-items-center rounded-full bg-text text-page ${loaded ? "" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}>
          {playing ? <Pause className="fill-current" /> : <Play className="ml-0.5 fill-current" />}
        </span>
      </button>
      <div className="mt-2 flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <p className={`truncate font-medium ${loaded ? "text-accent" : ""}`} title={song.title}>{song.title}</p>
          <p className="truncate text-sm text-soft" title={song.artist}>{song.artist}</p>
        </div>
        <SongMenu song={song} className="-mt-1 -mr-2" />
      </div>
      <div className="mt-1.5"><SingButton song={song} /></div>
      {song.status === "failed" && <p className="mt-1 text-sm text-bad">{song.error && fromEngine(song.error)}</p>}
    </li>
  );
}

export function SongRows({ songs, playlistId }: ListProps) {
  return (
    <ol className="-mx-2">
      {songs.map((song, i) => <Row key={song.id} song={song} songs={songs} number={i + 1} playlistId={playlistId} />)}
    </ol>
  );
}

function Row({ song, songs, number, playlistId }: { song: Song; songs: Song[]; number: number; playlistId?: string }) {
  const { loaded, playing } = usePlaying(song);
  return (
    <li className="group flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-raised/60" onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest("button, dialog, [popover]")) start(song, songs); }}>
      <div className="relative grid h-10 w-10 shrink-0 place-items-center">
        <span className="text-soft tabular-nums group-focus-within:invisible group-hover:invisible">{playing ? <Pause size={16} className="fill-accent text-accent" /> : number}</span>
        <Button size="icon" aria-label={t(playing ? "Pause {0}" : "Play {0}", song.title)} className="absolute inset-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => start(song, songs)}>
          {playing ? <Pause size={18} className="fill-current" /> : <Play size={18} className="fill-current" />}
        </Button>
      </div>
      <Cover song={song} className="w-11" />
      <div className="min-w-0 flex-1">
        <p className={`truncate font-medium ${loaded ? "text-accent" : ""}`}>{song.title}</p>
        <p className={`truncate text-sm ${song.status === "failed" ? "text-bad" : "text-soft"}`}>{song.status === "failed" ? fromEngine(song.error ?? "") : song.artist}</p>
      </div>
      <p className="hidden w-32 text-sm text-soft tabular-nums @3xl:block">{song.analysis && t("{0}, {1} bpm", keyName(song.analysis), Math.round(song.analysis.bpm))}</p>
      <SingButton song={song} />
      <FavouriteButton song={song} className={song.favourite ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"} />
      <span className="w-10 text-right text-sm text-soft tabular-nums">{clock(song.duration)}</span>
      <SongMenu song={song} playlistId={playlistId} />
    </li>
  );
}
