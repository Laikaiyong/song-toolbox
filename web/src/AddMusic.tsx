import { count, t } from "@/lib/i18n";
import { type ChangeEvent, useState } from "react";
import { AddDisc } from "@/components/AddDisc";
import { AddLink } from "@/components/AddLink";
import { Button } from "@/components/ui/button";
import { WatchFolder } from "@/components/WatchFolder";
import { api } from "@/lib/api";
import { go, useApp } from "@/lib/app";
import { prepares, setPrepares, shouldPrepare } from "@/lib/prepare";

const PLAYABLE = /\.(mp3|m4a|m4p|aac|flac|wav|ogg|opus|aiff?|wma|mp4|m4v|mov|webm|mkv|avi)$/i;

/** Each song takes a minute or more, so a whole collection is never started unasked. */
const MOST_AT_ONCE = 10;

export function useAddFiles() {
  const { refresh, say } = useApp();
  return async (files: File[]) => {
    const music = files.filter((f) => PLAYABLE.test(f.name) && !f.name.startsWith("."));
    if (!music.length) return say(t("No music or video files were found there."));
    const problems: string[] = [];
    for (const [i, file] of music.entries()) {
      say(t("Adding {0} of {1}: {2}", i + 1, music.length, file.name));
      try {
        const song = await api.upload(file);
        if (music.length <= MOST_AT_ONCE && shouldPrepare(song)) await api.karaoke(song.id);
      } catch (error) {
        problems.push((error as Error).message);
      }
      if (i % 10 === 9) await refresh();
    }
    await refresh();
    const added = music.length - problems.length;
    say([added && count(added, "{0} song added.", "{0} songs added."), ...problems.slice(0, 2), problems.length > 2 && t("{0} more could not be read.", problems.length - 2)].filter(Boolean).join(" "));
  };
}

export const filePick = "inline-flex h-12 cursor-pointer items-center gap-2 rounded-md px-6 text-lg font-semibold focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-accent";

export function AddMusic({ onPicked, onSearch }: { onPicked: () => void; onSearch: () => void }) {
  const addFiles = useAddFiles();
  const { bringPlaylists, closeAdding } = useApp();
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
      <p className="text-soft">{t("Any artist, as long as you have the file: downloads you bought, your own recordings, videos you filmed. A video adds its sound. You can also drop files anywhere in this window.")}</p>
      <div className="flex flex-wrap gap-3">
        <label className={`${filePick} bg-text text-page hover:opacity-80`}>{t("Choose files")}
          <input type="file" multiple accept="audio/*,video/*,.flac,.opus,.m4a,.mkv" className="sr-only" onChange={chosen} />
        </label>
      </div>
      <AddLink onAdded={closeAdding} />
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-text" checked={prepare} onChange={(e) => { setPrepares(e.target.checked); setPrepare(e.target.checked); }} />
        <span>{t("Get them ready to sing")}{" "}<span className="block text-sm text-soft">{t("Takes a minute or more per song. If you add more than {0}, choose the ones you want afterwards.", MOST_AT_ONCE)}</span></span>
      </label>
      <div className="border-y border-line py-5"><WatchFolder /></div>
      <AddDisc onStart={closeAdding} />
      <p>{t("Have a music server?")}{" "}<Button size="sm" variant="outline" onClick={() => { closeAdding(); go("settings"); }}>{t("Connect it")}</Button></p>
      <p>{t("Coming from Spotify or Apple Music?")}{" "}<Button size="sm" variant="outline" onClick={bringPlaylists}>{t("Bring your playlists")}</Button></p>
      <p>{t("No music at hand?")}{" "}<Button size="sm" variant="outline" onClick={onSearch}>{t("Search free music")}</Button></p>
      <p className="text-sm text-soft">{t("Songs saved inside Spotify, Apple Music or YouTube Music are locked to those apps and will not open here. Only add music you are allowed to use. You are responsible for what you add. Everything stays on this computer.")}</p>
    </div>
  );
}
