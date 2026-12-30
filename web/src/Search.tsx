import { ArrowLeft, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { SongRows } from "@/components/Songs";
import { Button } from "@/components/ui/button";
import { api, type ArchiveHit, type ArchiveItem, clock } from "@/lib/api";
import { go, type Route, useApp } from "@/lib/app";
import { isLink, karaokeOnYouTube } from "@/lib/embeds";
import { prepares } from "./AddMusic";

export const searchPath = (query: string, online = false) => `search?q=${encodeURIComponent(query)}${online ? "&online" : ""}`;

export function Search({ route: { query, online } }: { route: Route }) {
  const { songs } = useApp();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const mine = words.length ? songs.filter((s) => words.every((w) => `${s.title} ${s.artist}`.toLowerCase().includes(w))) : [];
  if (isLink(query)) return <PastedLink link={query.trim()} />;
  return (
    <div className="space-y-10">
      {words.length > 0 && (
        <section>
          <h2 className="mb-3 font-bold text-xl">Your songs</h2>
          {mine.length ? <SongRows songs={mine} /> : <p className="text-soft">None of your songs match “{query}”.</p>}
        </section>
      )}
      <section>
        <h2 className="font-bold text-xl">Free music</h2>
        <p className="mb-4 text-soft">Released by small labels on the Internet Archive, under licences that let you change and share it.</p>
        {!words.length && (
          <p className="flex flex-wrap items-center gap-2">Search above, or start with
            {["Folk", "Rock", "Blues", "Country", "Jazz", "Pop"].map((style) => <Button key={style} size="sm" variant="secondary" onClick={() => go(searchPath(style, true))}>{style}</Button>)}
          </p>
        )}
        {words.length > 0 && !online && <Button variant="secondary" onClick={() => go(searchPath(query, true), true)}>Search free music for “{query}”</Button>}
        {words.length > 0 && online && <Online key={query} query={query} />}
      </section>
      {words.length > 0 && (
        <section>
          <h2 className="font-bold text-xl">Any other song</h2>
          <p className="mb-4 max-w-xl text-soft">Find a karaoke version on YouTube, copy its link, and paste it into the search box above. It plays here in YouTube’s own player.</p>
          <a className="inline-flex h-10 items-center rounded-md bg-raised px-4 font-medium hover:bg-line" href={karaokeOnYouTube(query)} target="_blank" rel="noreferrer">Find “{query}” karaoke on YouTube</a>
        </section>
      )}
    </div>
  );
}

function PastedLink({ link }: { link: string }) {
  const { attempt, setSingers, say } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <section>
      <h1 className="text-2xl font-bold">Sing this link</h1>
      <p className="mt-1 mb-4 max-w-xl text-soft">Links from YouTube, Vimeo and SoundCloud play in their own player, with their ads if they have any.</p>
      <Button variant="primary" disabled={busy} onClick={() => {
        setBusy(true);
        void attempt(api.joinQueue({ link }), (queue) => { setSingers(queue); say(`${queue.at(-1)!.title} is in the sing queue.`); go("queue"); }).then(() => setBusy(false));
      }}>{busy ? "Checking the link…" : "Add to the sing queue"}</Button>
    </section>
  );
}

function Online({ query }: { query: string }) {
  const { refresh, say, attempt, addMusic } = useApp();
  const [hits, setHits] = useState<ArchiveHit[] | null>(null);
  const [item, setItem] = useState<{ hit: ArchiveHit; found: ArchiveItem | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);

  useEffect(() => {
    let gone = false;
    api.searchArchive(query).then((h) => { if (!gone) setHits(h); }, (e: Error) => { if (!gone) setProblem(e.message); });
    return () => { gone = true; };
  }, [query]);

  if (problem) return <p role="alert" className="text-bad">{problem}</p>;
  if (!hits) return <p role="status">Searching…</p>;
  if (!hits.length) {
    return (
      <div className="space-y-3">
        <p>No free music matches “{query}”. Songs by well-known artists are not free to share, so they are not here. If you have the file, add it and sing it.</p>
        <Button variant="primary" onClick={addMusic}>Add your own file</Button>
      </div>
    );
  }

  if (item) {
    return (
      <>
        <Button size="sm" className="mb-2 -ml-3" onClick={() => setItem(null)}><ArrowLeft size={16} /> Back to results</Button>
        <h3 className="mb-2 text-lg font-semibold">{item.hit.title}</h3>
        {!item.found && <p role="status">Opening…</p>}
        {item.found?.tracks.length === 0 && <p>This one has no playable tracks.</p>}
        <ul>
          {item.found?.tracks.map((track) => (
            <li key={track.name} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-raised/60">
              <span className="min-w-0 flex-1 truncate">{track.title}</span>
              <span className="text-sm text-soft tabular-nums">{clock(track.seconds)}</span>
              <Button size="sm" variant="secondary" disabled={adding !== null || added.includes(track.name)} onClick={() => {
                setAdding(track.name);
                void attempt(api.addArchive(item.hit.identifier, track.name), (song) => {
                  setAdded((list) => [...list, track.name]);
                  say(`${track.title} added to your songs.`);
                  if (prepares() && song.status === "added") void attempt(api.karaoke(song.id), refresh);
                  else void refresh();
                }).then(() => setAdding(null));
              }}><Download size={16} /> {adding === track.name ? "Downloading…" : added.includes(track.name) ? "Added" : "Add"}</Button>
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-5 gap-y-7">
      {hits.map((hit) => (
        <li key={hit.identifier} className="min-w-0">
          <button type="button" className="block w-full text-left hover:text-accent" onClick={() => {
            setItem({ hit, found: null });
            void api.archiveItem(hit.identifier).then((found) => setItem({ hit, found }), (e: Error) => { setItem(null); say(e.message); });
          }}>
            <img src={`https://archive.org/services/img/${encodeURIComponent(hit.identifier)}`} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full rounded bg-raised object-cover" />
            <span className="mt-2.5 block truncate font-semibold">{hit.title}</span>
            <span className="block truncate text-sm text-soft">{[hit.creator].flat().filter(Boolean).join(", ") || "Unknown artist"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
