import { count, t } from "@/lib/i18n";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { api, type FoundList } from "@/lib/api";
import { go, useApp } from "@/lib/app";
import { filePick } from "./AddMusic";

function Help({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="border-t border-line py-2.5 last:border-b">
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-2 text-soft">{children}</div>
    </details>
  );
}

export function BringPlaylists({ onClose }: { onClose: () => void }) {
  const { setPlaylists, say } = useApp();
  const [lists, setLists] = useState<FoundList[] | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    await work().catch((e: Error) => setProblem(e.message));
    setBusy(false);
  };
  const read = (from: File | string) => run(async () => {
    const found = await api.readLists(from);
    setLists(found);
    setChosen(found.map((_, i) => i));
  });
  const bring = () => run(async () => {
    const { added, playlists } = await api.bringLists(lists!.filter((_, i) => chosen.includes(i)));
    setPlaylists(playlists);
    say(count(added.length, "{0} playlist added.", "{0} playlists added."));
    onClose();
    go(`playlist/${added[0]}`);
  });

  return (
    <Dialog title={t("Bring your playlists")} onClose={onClose}>
      {!lists && (
        <div className="space-y-5">
          <p className="text-soft">{t("See which songs you already have as files and can sing now. The rest stay on the list until you add the file or a karaoke video.")}</p>
          <label className={`${filePick} bg-text text-page hover:opacity-80`}>{t("Choose the file")}
            <input type="file" accept=".zip,.json,.csv,.txt" disabled={busy} className="sr-only" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void read(file);
            }} />
          </label>
          <div>
            <Help title={t("From Spotify")}>
              {t("Ask Spotify for your account data. It emails you when the ZIP is ready, which can take a few days. Choose that ZIP here.")}{" "}<a className="underline" href="https://www.spotify.com/account/privacy/" target="_blank" rel="noreferrer">{t("Open your Spotify privacy page")}</a>
            </Help>
            <Help title={t("From Apple Music on a Mac")}>{t("In the Music app, open the playlist and choose File, Library, Export Playlist. Save it as plain text, then choose that file here.")}</Help>
            <Help title={t("Type or paste a list")}>
              <form onSubmit={(e) => { e.preventDefault(); void read(text); }}>
                <Textarea aria-label={t("Songs")} rows={5} placeholder={t("Artist - Song\nArtist - Song")} value={text} onChange={(e) => setText(e.target.value)} />
                <Button type="submit" variant="secondary" className="mt-2" disabled={busy || !text.trim()}>{t("Read the list")}</Button>
              </form>
            </Help>
          </div>
          <p className="text-sm text-soft">{t("Only song names are read, on this computer. The music itself stays in the other app.")}</p>
        </div>
      )}
      {lists && (
        <>
          <ul className="-mx-2 max-h-[50vh] overflow-y-auto">
            {lists.map((list, i) => (
              <li key={i}>
                <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-raised/60">
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-text" checked={chosen.includes(i)} onChange={(e) => setChosen(e.target.checked ? [...chosen, i] : chosen.filter((c) => c !== i))} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{list.name}</span>
                    <span className="block text-sm text-soft">{count(list.songs.length, "{0} song", "{0} songs")}, {list.here ? t("{0} already here", list.here.toLocaleString()) : t("none here yet")}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex gap-2">
            <Button variant="primary" disabled={busy || !chosen.length} onClick={() => void bring()}>{busy ? t("Adding…") : count(chosen.length, "Add {0} playlist", "Add {0} playlists")}</Button>
            <Button onClick={() => { setLists(null); setProblem(null); }}>{t("Back")}</Button>
          </div>
        </>
      )}
      <p role="status" className="mt-3 text-bad empty:hidden">{busy && !lists ? t("Reading…") : problem}</p>
    </Dialog>
  );
}
