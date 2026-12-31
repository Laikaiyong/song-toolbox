import { Heart, Play, Shuffle } from "lucide-react";
import { useState } from "react";
import { Cover } from "@/components/Cover";
import { SongRows } from "@/components/Songs";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, type Song } from "@/lib/api";
import { FAVOURITES, go, useApp } from "@/lib/app";
import { player } from "@/lib/player";
import { Wanted } from "./Wanted";

export function PlaylistCover({ songs, favourites, className = "" }: { songs: Song[]; favourites?: boolean; className?: string }) {
  const shape = `aspect-square shrink-0 overflow-hidden rounded ${className}`;
  if (favourites) return <div className={`grid place-items-center bg-raised ${shape}`}><Heart className="h-1/3 w-1/3 fill-accent text-accent" /></div>;
  if (songs.length >= 4) return <div className={`grid grid-cols-2 ${shape}`}>{songs.slice(0, 4).map((s) => <Cover key={s.id} song={s} className="w-full rounded-none!" />)}</div>;
  if (songs[0]) return <Cover song={songs[0]} className={className} />;
  return <div className={`bg-raised ${shape}`} />;
}

export function PlaylistPage({ id }: { id: string }) {
  const { songs, playlists, setPlaylists, attempt } = useApp();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const favourites = id === FAVOURITES;
  const playlist = playlists.find((p) => p.id === id);
  if (!favourites && !playlist) return <p>This playlist no longer exists.</p>;

  const name = playlist?.name ?? "Favourites";
  const list = playlist ? playlist.songs.flatMap((s) => songs.find((song) => song.id === s) ?? []) : songs.filter((s) => s.favourite);
  const minutes = Math.round(list.reduce((sum, s) => sum + s.duration, 0) / 60);
  const play = (shuffled: boolean) => {
    const first = shuffled ? list[Math.floor(Math.random() * list.length)] : list[0];
    if (!first) return;
    if (player.state.shuffled !== shuffled) player.toggleShuffle();
    void player.open(first, list);
  };

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end gap-6">
        <PlaylistCover songs={list} favourites={favourites} className="w-36" />
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="font-bold text-3xl wrap-anywhere">{name}</h1>
          <p className="mt-1 text-soft">{list.length} {list.length === 1 ? "song" : "songs"}{list.length > 0 && `, ${minutes} min`}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" disabled={!list.length} onClick={() => play(false)}><Play size={18} className="fill-current" /> Play</Button>
            <Button variant="secondary" disabled={list.length < 2} onClick={() => play(true)}><Shuffle size={18} /> Shuffle</Button>
            {playlist && <Button onClick={() => setDialog("rename")}>Rename</Button>}
            {playlist && <Button onClick={() => setDialog("delete")}>Delete</Button>}
          </div>
        </div>
      </header>
      {list.length ? <SongRows songs={list} playlistId={playlist?.id} /> : (
        <p className="text-soft">{playlist?.wanted.length ? "None of these songs are on this computer yet." : favourites ? "Press the heart on a song to keep it here." : "Open the menu on any song and choose Add to playlist."}</p>
      )}

      {playlist && playlist.wanted.length > 0 && <Wanted playlist={playlist} />}

      {playlist && dialog === "rename" && (
        <Dialog title="Rename playlist" onClose={() => setDialog(null)}>
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            void attempt(api.renamePlaylist(playlist.id, String(new FormData(e.currentTarget).get("name"))), (all) => { setPlaylists(all); setDialog(null); });
          }}>
            <Input name="name" aria-label="Name" required maxLength={100} defaultValue={playlist.name} />
            <Button type="submit" variant="primary">Save</Button>
          </form>
        </Dialog>
      )}
      {playlist && dialog === "delete" && (
        <Dialog title={`Delete ${playlist.name}?`} onClose={() => setDialog(null)}>
          <p className="mb-5 text-soft">The songs stay in your library.</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => void attempt(api.removePlaylist(playlist.id), (all) => { setPlaylists(all); go("songs"); })}>Delete</Button>
            <Button onClick={() => setDialog(null)}>Keep</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
