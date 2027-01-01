import { t } from "@/lib/i18n";
import { Plus, Search as SearchIcon } from "lucide-react";
import { type DragEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, type Playlist, type QueueEntry, type Song } from "@/lib/api";
import { type App as AppState, AppContext, go, type Route, useApp, useRoute, WORKING } from "@/lib/app";
import { player, usePlayerPart } from "@/lib/player";
import { nowPlaying, useSound } from "@/lib/sound";
import { useMusicFolder } from "@/lib/useMusicFolder";
import { AddMusic, useAddFiles } from "./AddMusic";
import { BringPlaylists } from "./BringPlaylists";
import { Library } from "./Library";
import { Mix } from "./Mix";
import { NowPanel } from "./NowPanel";
import { PlayerBar } from "./PlayerBar";
import { PlaylistPage } from "./Playlist";
import { Queue } from "./Queue";
import { Recordings } from "./Recordings";
import { Search, searchPath } from "./Search";
import { SettingsPage } from "./SettingsPage";
import { Sidebar } from "./Sidebar";
import { Stage } from "./Stage";
import { VideoStage } from "./VideoStage";

/** How loud the original singer stays when someone starts to sing. */
const GUIDE = 0.25;

export function App() {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [singers, setSingers] = useState<QueueEntry[]>([]);
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const [turn, setTurn] = useState<{ number: number; songId: string; singer: string } | null>(null);
  const [link, setLink] = useState<QueueEntry | null>(null);
  const [adding, setAdding] = useState(false);
  const [bringing, setBringing] = useState(false);
  const loadedId = usePlayerPart((s) => s.song?.id);

  const say = useCallback((text: string) => setMessage({ text }), []);
  const attempt = useCallback<AppState["attempt"]>((work, then) => work.then(then, (e: Error) => say(e.message)) as Promise<void>, [say]);
  const refresh = useCallback(() => attempt(api.songs(), setSongs), [attempt]);

  const [folder, setFolder] = useMusicFolder(refresh);

  const working = songs?.some((s) => WORKING[s.status]) ?? false;
  useEffect(() => {
    void refresh();
    if (!working) return;
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [refresh, working]);
  const before = useRef<Song[]>([]);
  useEffect(() => {
    if (!songs) return;
    player.know(songs);
    const done = songs.filter((s) => s.status === "ready" && before.current.some((b) => b.id === s.id && WORKING[b.status]));
    if (done.length) say(t("{0}: ready to sing, with lyrics.", done.map((s) => s.title).join(", ")));
    before.current = songs;
  }, [songs, say]);
  // A new file can fill a gap in a playlist from another app.
  const count = songs?.length;
  useEffect(() => void attempt(api.playlists(), setPlaylists), [attempt, count]);

  // Phones add to the queue at any time.
  useEffect(() => {
    const load = () => api.queue().then(setSingers, () => {});
    void load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        document.getElementById("search")?.focus();
      }
      if (event.metaKey || event.ctrlKey || (event.target as HTMLElement).closest("input, textarea, select, button, dialog")) return;
      if (event.code === "Space") {
        event.preventDefault();
        const sound = nowPlaying();
        if (sound?.page) sound.stop();
        else player.toggle();
      }
      if (event.code === "ArrowLeft") player.seek(player.now - 5);
      if (event.code === "ArrowRight") player.seek(player.now + 5);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const app = useMemo<AppState>(() => {
    const sing = (song: Song, singer = "") => {
      setTurn((last) => ({ number: (last?.number ?? 0) + 1, songId: song.id, singer }));
      if (!singer && player.state.song?.id === song.id && player.state.phase !== "idle") player.setVocals(GUIDE);
      else void player.open(song, [song], { vocals: GUIDE, autoplay: false });
    };
    return {
      songs: songs ?? [], playlists, singers, folder, setFolder, refresh, setPlaylists, setSingers, say, attempt, sing,
      singNext: () => {
        const next = singers[0];
        if (!next) return;
        if (next.video) {
          player.close();
          nowPlaying()?.stop();
          setTurn(null);
          setLink(next);
        } else {
          const song = songs?.find((s) => s.id === next.song_id);
          if (!song) return;
          setLink(null);
          sing(song, next.singer);
        }
        void attempt(api.leaveQueue(next.id), setSingers);
      },
      addMusic: () => setAdding(true),
      closeAdding: () => setAdding(false),
      bringPlaylists: () => { setAdding(false); setBringing(true); },
    };
  }, [songs, playlists, singers, folder, setFolder, refresh, say, attempt]);

  const stageSong = turn && songs?.find((s) => s.id === loadedId);
  return (
    <AppContext value={app}>
      <Shell hidden={Boolean(stageSong || link)} loading={songs === null} />
      {stageSong && (
        <Stage
          key={`${turn.number}-${stageSong.id}`}
          song={stageSong}
          singer={stageSong.id === turn.songId ? turn.singer : ""}
          onClose={() => { player.setVocals(1); setTurn(null); }}
        />
      )}
      {link?.video && <VideoStage key={link.id} entry={link} video={link.video} onClose={() => setLink(null)} />}
      {adding && (
        <Dialog title={t("Add music")} onClose={() => setAdding(false)}>
          <AddMusic onPicked={() => setAdding(false)} onSearch={() => { setAdding(false); go("search"); document.getElementById("search")?.focus(); }} />
        </Dialog>
      )}
      {bringing && <BringPlaylists onClose={() => setBringing(false)} />}
      <p role="status" className={message ? "fixed top-3 left-1/2 z-60 max-w-[90vw] -translate-x-1/2 rounded-md bg-text px-5 py-2.5 font-medium text-page shadow-lg shadow-black/30" : "sr-only"}>{message?.text}</p>
    </AppContext>
  );
}

function Shell({ hidden, loading }: { hidden: boolean; loading: boolean }) {
  const route = useRoute();
  const addFiles = useAddFiles();
  const { addMusic } = useApp();
  const [dragging, setDragging] = useState(false);
  const [panel, setPanel] = useState(() => localStorage.getItem("panel") !== "closed" && innerWidth >= 1200);
  const loaded = usePlayerPart((s) => s.song !== null);
  const main = useRef<HTMLElement>(null);
  const place = `${route.page}/${route.id}`;
  useEffect(() => void main.current?.scrollTo(0, 0), [place]);

  const showPanel = (open: boolean) => { localStorage.setItem("panel", open ? "open" : "closed"); setPanel(open); };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length) void addFiles([...event.dataTransfer.files]);
  };

  return (
    <div
      inert={hidden}
      className="flex h-dvh flex-col"
      onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer.types.includes("Files")) setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={drop}
    >
      <div className="flex min-h-0 flex-1">
        <Sidebar route={route} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar route={route} onAdd={addMusic} />
          <main ref={main} className="@container min-h-0 flex-1 overflow-y-auto px-6 pt-3 pb-10 lg:px-8">
            {!loading && (
              <>
                <Page route={route} />
                <Kept shown={route.page === "mix"}><Mix /></Kept>
                <Kept shown={route.page === "recordings"}><Recordings shown={route.page === "recordings"} /></Kept>
              </>
            )}
          </main>
        </div>
        {loaded && panel && <NowPanel onClose={() => showPanel(false)} />}
      </div>
      <PlayingElsewhere page={route.page} />
      {loaded && <PlayerBar panel={panel} onPanel={() => showPanel(!panel)} />}
      {dragging && <p className="pointer-events-none fixed inset-3 z-50 grid place-items-center font-bold bg-page/90 text-3xl">{t("Drop to add")}</p>}
    </div>
  );
}

/** Stays in place once opened, so a mix or a recording plays on while the user looks around. */
function Kept({ shown, children }: { shown: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(shown);
  if (shown && !opened) setOpened(true);
  return opened ? <div hidden={!shown}>{children}</div> : null;
}

function PlayingElsewhere({ page }: { page: string }) {
  const sound = useSound();
  if (!sound?.page || sound.page === page) return null;
  return (
    <section aria-label={t("Playing on another page")} className="flex items-center gap-2 border-t border-line bg-side px-4 py-2">
      <p className="min-w-0 flex-1 truncate">{t("{0} is playing", sound.name)}</p>
      <Button size="sm" variant="outline" onClick={() => go(sound.page!)}>{t("Open")}</Button>
      <Button size="sm" variant="secondary" onClick={sound.stop}>{t("Pause")}</Button>
    </section>
  );
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case "search": return <Search route={route} />;
    case "playlist": return <PlaylistPage key={route.id} id={route.id} />;
    case "queue": return <Queue />;
    case "recordings":
    case "mix": return null;
    case "settings": return <SettingsPage />;
    default: return <Library />;
  }
}

function TopBar({ route, onAdd }: { route: Route; onAdd: () => void }) {
  const [text, setText] = useState(route.query);
  useEffect(() => { if (route.page !== "search") setText(""); }, [route.page]);
  return (
    <header className="flex items-center justify-between gap-3 px-6 py-3 lg:px-8">
      <form role="search" className="relative max-w-xl flex-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) go(searchPath(text.trim(), true), route.page === "search"); }}>
        <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-soft" />
        <Input
          id="search"
          type="search"
          autoComplete="off"
          aria-label={t("Search your songs and free music")}
          placeholder={t("Search, or paste a link")}
          className="h-11! pl-11!"
          value={text}
          onChange={(e) => { setText(e.target.value); go(searchPath(e.target.value), route.page === "search"); }}
        />
      </form>
      <Button variant="secondary" aria-label={t("Add music")} onClick={onAdd}><Plus size={18} className="sm:hidden" /><span className="max-sm:hidden">{t("Add music")}</span></Button>
    </header>
  );
}
