import { Ellipsis, Heart } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { api, type Song } from "@/lib/api";
import { useApp } from "@/lib/app";
import { player } from "@/lib/player";

export function FavouriteButton({ song, className = "" }: { song: Song; className?: string }) {
  const { attempt, refresh } = useApp();
  const label = song.favourite ? "Remove from favourites" : "Add to favourites";
  return (
    <Button size="icon" aria-label={`${label}: ${song.title}`} title={label} aria-pressed={song.favourite} className={className} onClick={() => void attempt(api.update(song.id, { favourite: !song.favourite }), refresh)}>
      <Heart size={18} className={song.favourite ? "fill-accent text-accent" : ""} />
    </Button>
  );
}

export function SongMenu({ song, playlistId, className }: { song: Song; playlistId?: string; className?: string }) {
  const { playlists, setPlaylists, setSingers, refresh, attempt, say, sing } = useApp();
  const [dialog, setDialog] = useState<"edit" | "remove" | "playlist" | null>(null);
  const done = () => setDialog(null);
  const ready = song.status === "ready";

  return (
    <>
      <Popover label={`More for ${song.title}`} icon={<Ellipsis size={20} />} className={className}>
        {(close) => {
          const act = (work: () => void) => () => { close(); work(); };
          return (
            <>
              {ready && <Button variant="menu" onClick={act(() => sing(song))}>Sing</Button>}
              {ready && <Button variant="menu" onClick={act(() => void attempt(api.joinQueue({ song_id: song.id }), (q) => { setSingers(q); say(`${song.title} is in the sing queue.`); }))}>Add to sing queue</Button>}
              <Button variant="menu" onClick={act(() => { player.playNext(song); say(`${song.title} plays next.`); })}>Play next</Button>
              <Button variant="menu" onClick={act(() => setDialog("playlist"))}>Add to playlist</Button>
              {playlistId && <Button variant="menu" onClick={act(() => void attempt(api.takeOutOfPlaylist(playlistId, song.id), setPlaylists))}>Take out of this playlist</Button>}
              <hr className="my-1 border-line" />
              <Button variant="menu" onClick={act(() => setDialog("edit"))}>Edit name and artist</Button>
              <Button variant="menu" className="text-bad" onClick={act(() => setDialog("remove"))}>Remove from Song Toolbox</Button>
              {song.source.kind === "archive" && (
                <p className="px-4 py-2 text-sm text-soft">
                  Free music: <a className="underline" href={song.source.licence} target="_blank" rel="noreferrer">licence</a>, <a className="underline" href={song.source.url} target="_blank" rel="noreferrer">source</a>
                </p>
              )}
              {song.source.kind === "link" && <p className="px-4 py-2 text-sm text-soft">Added from <a className="underline" href={song.source.url} target="_blank" rel="noreferrer">{new URL(song.source.url).hostname}</a></p>}
            </>
          );
        }}
      </Popover>

      {dialog === "edit" && (
        <Dialog title="Edit song" onClose={done}>
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void attempt(api.update(song.id, { title: String(form.get("title")), artist: String(form.get("artist")) }), () => { done(); void refresh(); });
          }}>
            <label className="block text-sm">Song<Input name="title" required maxLength={200} defaultValue={song.title} /></label>
            <label className="block text-sm">Artist<Input name="artist" required maxLength={200} defaultValue={song.artist} /></label>
            <Button type="submit" variant="primary">Save</Button>
          </form>
        </Dialog>
      )}
      {dialog === "remove" && (
        <Dialog title={`Remove ${song.title}?`} onClose={done}>
          <p className="mb-5 text-soft">Song Toolbox deletes its copy, the karaoke version and the lyrics. Your original file is not touched.</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => {
              if (player.state.song?.id === song.id) player.close();
              void attempt(api.remove(song.id), () => { done(); void refresh(); });
            }}>Remove</Button>
            <Button onClick={done}>Keep</Button>
          </div>
        </Dialog>
      )}
      {dialog === "playlist" && (
        <Dialog title="Add to playlist" onClose={done}>
          <form className="mb-3 flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get("name")).trim();
            if (!name) return;
            void attempt(api.createPlaylist(name).then((p) => api.addToPlaylist(p.id, song.id)), (all) => { setPlaylists(all); say(`Added to ${name}.`); done(); });
          }}>
            <Input name="name" aria-label="New playlist name" placeholder="New playlist" maxLength={100} />
            <Button type="submit" variant="secondary">Create</Button>
          </form>
          {playlists.map((p) => (
            <Button key={p.id} variant="menu" disabled={p.songs.includes(song.id)} onClick={() => void attempt(api.addToPlaylist(p.id, song.id), (all) => { setPlaylists(all); say(`Added to ${p.name}.`); done(); })}>
              <span className="truncate">{p.name}</span>{p.songs.includes(song.id) && <span className="ml-auto text-sm">Already there</span>}
            </Button>
          ))}
        </Dialog>
      )}
    </>
  );
}
