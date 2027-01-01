import { t } from "@/lib/i18n";
import { Ellipsis, Heart } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { VideoDialog } from "./VideoDialog";
import { api, type Song } from "@/lib/api";
import { useApp } from "@/lib/app";
import { player } from "@/lib/player";

export function FavouriteButton({ song, className = "" }: { song: Song; className?: string }) {
  const { attempt, refresh } = useApp();
  const label = t(song.favourite ? "Remove from favourites" : "Add to favourites");
  return (
    <Button size="icon" aria-label={`${label}: ${song.title}`} title={label} aria-pressed={song.favourite} className={className} onClick={() => void attempt(api.update(song.id, { favourite: !song.favourite }), refresh)}>
      <Heart size={18} className={song.favourite ? "fill-accent text-accent" : ""} />
    </Button>
  );
}

export function SongMenu({ song, playlistId, className }: { song: Song; playlistId?: string; className?: string }) {
  const { playlists, setPlaylists, setSingers, refresh, attempt, say, sing } = useApp();
  const [dialog, setDialog] = useState<"edit" | "remove" | "playlist" | "video" | null>(null);
  const done = () => setDialog(null);
  const ready = song.status === "ready";

  return (
    <>
      <Popover label={t("More for {0}", song.title)} icon={<Ellipsis size={20} />} className={className}>
        {(close) => {
          const act = (work: () => void) => () => { close(); work(); };
          return (
            <>
              {ready && <Button variant="menu" onClick={act(() => sing(song))}>{t("Sing")}</Button>}
              {ready && <Button variant="menu" onClick={act(() => void attempt(api.joinQueue({ song_id: song.id }), (q) => { setSingers(q); say(t("{0} is in the sing queue.", song.title)); }))}>{t("Add to sing queue")}</Button>}
              <Button variant="menu" onClick={act(() => { player.playNext(song); say(t("{0} plays next.", song.title)); })}>{t("Play next")}</Button>
              <Button variant="menu" onClick={act(() => setDialog("playlist"))}>{t("Add to playlist")}</Button>
              {playlistId && <Button variant="menu" onClick={act(() => void attempt(api.takeOutOfPlaylist(playlistId, song.id), setPlaylists))}>{t("Take out of this playlist")}</Button>}
              {ready && <Button variant="menu" onClick={act(() => setDialog("video"))}>{t("Save a karaoke video")}</Button>}
              <hr className="my-1 border-line" />
              <Button variant="menu" onClick={act(() => setDialog("edit"))}>{t("Edit name and artist")}</Button>
              <Button variant="menu" className="text-bad" onClick={act(() => setDialog("remove"))}>{t("Remove from Song Toolbox")}</Button>
              {song.source.kind === "archive" && (
                <p className="px-4 py-2 text-sm text-soft">
                  {t("Free music")}: <a className="underline" href={song.source.licence} target="_blank" rel="noreferrer">{t("licence")}</a>, <a className="underline" href={song.source.url} target="_blank" rel="noreferrer">{t("source")}</a>
                </p>
              )}
              {song.source.kind === "link" && <p className="px-4 py-2 text-sm text-soft">{t("Added from")}{" "}<a className="underline" href={song.source.url} target="_blank" rel="noreferrer">{new URL(song.source.url).hostname}</a></p>}
            </>
          );
        }}
      </Popover>

      {dialog === "video" && <VideoDialog song={song} onClose={done} />}
      {dialog === "edit" && (
        <Dialog title={t("Edit song")} onClose={done}>
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void attempt(api.update(song.id, { title: String(form.get("title")), artist: String(form.get("artist")) }), () => { done(); void refresh(); });
          }}>
            <label className="block text-sm">{t("Song")}<Input name="title" required maxLength={200} defaultValue={song.title} /></label>
            <label className="block text-sm">{t("Artist")}<Input name="artist" required maxLength={200} defaultValue={song.artist} /></label>
            <Button type="submit" variant="primary">{t("Save")}</Button>
          </form>
        </Dialog>
      )}
      {dialog === "remove" && (
        <Dialog title={t("Remove {0}?", song.title)} onClose={done}>
          <p className="mb-5 text-soft">{t("Song Toolbox deletes its copy, the karaoke version and the lyrics. Your original file is not touched.")}</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => {
              if (player.state.song?.id === song.id) player.close();
              void attempt(api.remove(song.id), () => { done(); void refresh(); });
            }}>{t("Remove")}</Button>
            <Button onClick={done}>{t("Keep")}</Button>
          </div>
        </Dialog>
      )}
      {dialog === "playlist" && (
        <Dialog title={t("Add to playlist")} onClose={done}>
          <form className="mb-3 flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get("name")).trim();
            if (!name) return;
            void attempt(api.createPlaylist(name).then((p) => api.addToPlaylist(p.id, song.id)), (all) => { setPlaylists(all); say(t("Added to {0}.", name)); done(); });
          }}>
            <Input name="name" aria-label={t("New playlist name")} placeholder={t("New playlist")} maxLength={100} />
            <Button type="submit" variant="secondary">{t("Create")}</Button>
          </form>
          {playlists.map((p) => (
            <Button key={p.id} variant="menu" disabled={p.songs.includes(song.id)} onClick={() => void attempt(api.addToPlaylist(p.id, song.id), (all) => { setPlaylists(all); say(t("Added to {0}.", p.name)); done(); })}>
              <span className="truncate">{p.name}</span>{p.songs.includes(song.id) && <span className="ml-auto text-sm">{t("Already there")}</span>}
            </Button>
          ))}
        </Dialog>
      )}
    </>
  );
}
