import { type ChangeEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";

const AUDIO = /\.(mp3|m4a|m4p|aac|flac|wav|ogg|opus|aiff?|wma)$/i;

/** Each song takes a minute or more, so a whole collection is never started unasked. */
const MOST_AT_ONCE = 10;
export const prepares = () => localStorage.getItem("prepare") !== "no";

export function useAddFiles() {
  const { refresh, say } = useApp();
  return async (files: File[]) => {
    const music = files.filter((f) => AUDIO.test(f.name) && !f.name.startsWith("."));
    if (!music.length) return say("No music files were found there.");
    const problems: string[] = [];
    for (const [i, file] of music.entries()) {
      say(`Adding ${i + 1} of ${music.length}: ${file.name}`);
      try {
        const song = await api.upload(file);
        if (prepares() && music.length <= MOST_AT_ONCE && song.status === "added") await api.karaoke(song.id);
      } catch (error) {
        problems.push((error as Error).message);
      }
      if (i % 10 === 9) await refresh();
    }
    await refresh();
    const added = music.length - problems.length;
    say([added && `${added} ${added === 1 ? "song" : "songs"} added.`, ...problems.slice(0, 2), problems.length > 2 && `${problems.length - 2} more could not be read.`].filter(Boolean).join(" "));
  };
}

export const filePick = "inline-flex h-12 cursor-pointer items-center gap-2 rounded-md px-6 text-lg font-semibold focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-accent";

export function AddMusic({ onPicked, onSearch }: { onPicked: () => void; onSearch: () => void }) {
  const addFiles = useAddFiles();
  const { bringPlaylists } = useApp();
  const [folder] = useState({ webkitdirectory: "" });
  const [prepare, setPrepare] = useState(prepares);
  const chosen = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!files.length) return;
    onPicked();
    void addFiles(files);
  };
  return (
    <div className="space-y-5">
      <p className="text-soft">Any artist, as long as you have the file: downloads you bought, your own CDs, your own recordings. You can also drop files anywhere in this window.</p>
      <div className="flex flex-wrap gap-3">
        <label className={`${filePick} bg-text text-page hover:opacity-80`}>Choose songs
          <input type="file" multiple accept="audio/*,.flac,.opus,.m4a" className="sr-only" onChange={chosen} />
        </label>
        <label className={`${filePick} bg-raised hover:bg-line`}>Choose a folder
          <input type="file" {...folder} className="sr-only" onChange={chosen} />
        </label>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-text" checked={prepare} onChange={(e) => { localStorage.setItem("prepare", e.target.checked ? "yes" : "no"); setPrepare(e.target.checked); }} />
        <span>Get them ready to sing <span className="block text-sm text-soft">Takes a minute or more per song. If you add more than {MOST_AT_ONCE}, choose the ones you want afterwards.</span></span>
      </label>
      <p>Coming from Spotify or Apple Music? <Button size="sm" variant="outline" onClick={bringPlaylists}>Bring your playlists</Button></p>
      <p>No music at hand? <Button size="sm" variant="outline" onClick={onSearch}>Search free music</Button></p>
      <p className="text-sm text-soft">Songs saved inside Spotify, Apple Music or YouTube Music are locked to those apps and will not open here. Only add music you are allowed to use. You are responsible for what you add. Everything stays on this computer.</p>
    </div>
  );
}
