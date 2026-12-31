import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";

const songs = (n: number) => `${n.toLocaleString()} ${n === 1 ? "song" : "songs"}`;

/** Choose the music folder, or see how it is doing. */
export function WatchFolder() {
  const { folder, setFolder, attempt } = useApp();
  const [busy, setBusy] = useState(false);
  if (!folder) return null;

  const run = (work: Promise<unknown>) => { setBusy(true); void attempt(work).then(() => setBusy(false)); };
  const watch = (path: string, prepare = folder.prepare) => api.watchFolder(path, prepare).then(setFolder);

  if (!folder.path) {
    return (
      <div>
        <p className="font-medium">Your music folder</p>
        <p className="mb-3 text-soft">Choose it once. Songs you buy or copy from a CD then appear here by themselves.</p>
        {folder.picker ? (
          <div className="flex flex-wrap gap-2">
            {folder.suggestion && <Button variant="secondary" disabled={busy} onClick={() => run(watch(folder.suggestion!))}>Use the Music app’s folder</Button>}
            <Button variant={folder.suggestion ? "outline" : "secondary"} disabled={busy} onClick={() => run(api.pickFolder().then(({ path }) => (path ? watch(path) : undefined)))}>{busy ? "Choosing…" : "Choose a folder"}</Button>
          </div>
        ) : (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(watch(String(new FormData(e.currentTarget).get("path")).trim())); }}>
            <Input name="path" required aria-label="Music folder" placeholder="/home/me/Music" maxLength={2000} />
            <Button type="submit" variant="secondary" disabled={busy}>Watch</Button>
          </form>
        )}
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1"><span className="font-medium">Your music folder</span><span className="block truncate text-sm text-soft" title={folder.path}>{folder.path}</span></p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run(api.forgetFolder().then(setFolder))}>Stop watching</Button>
      </div>
      <p role="status" className="mt-1">
        {!folder.open ? "This folder cannot be opened. Connect its disk, or allow Song Toolbox under System Settings, Privacy & Security, Files and Folders."
          : folder.left ? `Adding, ${songs(folder.left)} left.`
          : `${songs(folder.added)} found. New ones are added by themselves.`}
        {folder.locked > 0 && ` ${folder.locked.toLocaleString()} left out, locked to another app.`}
        {folder.unreadable > 0 && ` ${folder.unreadable.toLocaleString()} could not be read.`}
      </p>
      <label className="mt-2 flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-text" checked={folder.prepare} onChange={(e) => run(watch(folder.path!, e.target.checked))} />
        <span>Get new songs ready to sing</span>
      </label>
    </div>
  );
}
