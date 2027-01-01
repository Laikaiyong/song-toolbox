import { t } from "@/lib/i18n";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { AddLink } from "@/components/AddLink";
import { AddTrack } from "@/components/AddTrack";
import { KaraokeSearch } from "@/components/KaraokeSearch";
import { ServerSongs } from "@/components/ServerSongs";
import { SongRows } from "@/components/Songs";
import { Button } from "@/components/ui/button";
import { api, type ArchiveHit, type ArchiveItem, clock } from "@/lib/api";
import { go, type Route, useApp } from "@/lib/app";
import { isLink, playsHere } from "@/lib/embeds";

export const searchPath = (query: string, online = false) => `search?q=${encodeURIComponent(query)}${online ? "&online" : ""}`;

export function Search({ route: { query, online } }: { route: Route }) {
  const { songs } = useApp();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const mine = words.length ? songs.filter((s) => words.every((w) => `${s.title} ${s.artist}`.toLowerCase().includes(w))) : [];
  if (isLink(query)) return playsHere(query) ? <PastedLink link={query.trim()} /> : <FileLink key={query} link={query.trim()} />;
  return (
    <div className="space-y-10">
      {words.length > 0 && (
        <section>
          <h2 className="mb-3 font-bold text-xl">{t("Your songs")}</h2>
          {mine.length ? <SongRows songs={mine} /> : <p className="text-soft">{t("None of your songs match “{0}”.", query)}</p>}
        </section>
      )}
      {words.length > 0 && <ServerSongs query={query.trim()} />}
      <section>
        <h2 className="font-bold text-xl">{t("Free music")}</h2>
        <p className="mb-4 text-soft">{t("Released by small labels on the Internet Archive, under licences that let you change and share it.")}</p>
        {!words.length && (
          <p className="flex flex-wrap items-center gap-2">{t("Search above, or start with")}
            {["Folk", "Rock", "Blues", "Country", "Jazz", "Pop"].map((style) => <Button key={style} size="sm" variant="secondary" onClick={() => go(searchPath(style, true))}>{style}</Button>)}
          </p>
        )}
        {words.length > 0 && !online && <Button variant="secondary" onClick={() => go(searchPath(query, true), true)}>{t("Search free music for “{0}”", query)}</Button>}
        {words.length > 0 && online && <Online key={query} query={query} />}
      </section>
      {words.length > 0 && (
        <section>
          <h2 className="font-bold text-xl">{t("Any other song")}</h2>
          <p className="mb-4 max-w-xl text-soft">{t("Find a karaoke version on YouTube, copy its link, and paste it into the search box above. It plays here in YouTube’s own player.")}</p>
          <KaraokeSearch song={query}>{t("Find “{0}” karaoke on YouTube", query)}</KaraokeSearch>
        </section>
      )}
    </div>
  );
}

function FileLink({ link }: { link: string }) {
  return (
    <section className="max-w-xl">
      <h1 className="mb-4 text-2xl font-bold">{t("Add this link")}</h1>
      <AddLink start={link} onAdded={() => go("songs")} />
    </section>
  );
}

function PastedLink({ link }: { link: string }) {
  const { attempt, setSingers, say } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <section>
      <h1 className="text-2xl font-bold">{t("Sing this link")}</h1>
      <p className="mt-1 mb-4 max-w-xl text-soft">{t("Links from YouTube, Vimeo and SoundCloud play in their own player, with their ads if they have any.")}</p>
      <Button variant="primary" disabled={busy} onClick={() => {
        setBusy(true);
        void attempt(api.joinQueue({ link }), (queue) => { setSingers(queue); say(t("{0} is in the sing queue.", queue.at(-1)!.title)); go("queue"); }).then(() => setBusy(false));
      }}>{busy ? t("Checking the link…") : t("Add to the sing queue")}</Button>
    </section>
  );
}

function Online({ query }: { query: string }) {
  const { say, addMusic } = useApp();
  const [hits, setHits] = useState<ArchiveHit[] | null>(null);
  const [item, setItem] = useState<{ hit: ArchiveHit; found: ArchiveItem | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    api.searchArchive(query).then((h) => { if (!gone) setHits(h); }, (e: Error) => { if (!gone) setProblem(e.message); });
    return () => { gone = true; };
  }, [query]);

  if (problem) return <p role="alert" className="text-bad">{problem}</p>;
  if (!hits) return <p role="status">{t("Searching…")}</p>;
  if (!hits.length) {
    return (
      <div className="space-y-3">
        <p>{t("No free music matches “{0}”. Songs by well-known artists are not free to share, so they are not here. If you have the file, add it and sing it.", query)}</p>
        <Button variant="primary" onClick={addMusic}>{t("Add your own file")}</Button>
      </div>
    );
  }

  if (item) {
    return (
      <>
        <Button size="sm" className="mb-2 -ml-3" onClick={() => setItem(null)}><ArrowLeft size={16} />{" "}{t("Back to results")}</Button>
        <h3 className="mb-2 text-lg font-semibold">{item.hit.title}</h3>
        {!item.found && <p role="status">{t("Opening…")}</p>}
        {item.found?.tracks.length === 0 && <p>{t("This one has no playable tracks.")}</p>}
        <ul>
          {item.found?.tracks.map((track) => (
            <li key={track.name} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-raised/60">
              <span className="min-w-0 flex-1 truncate">{track.title}</span>
              <span className="text-sm text-soft tabular-nums">{clock(track.seconds)}</span>
              <AddTrack title={track.title} add={() => api.addArchive(item.hit.identifier, track.name)} />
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
            <span className="block truncate text-sm text-soft">{[hit.creator].flat().filter(Boolean).join(", ") || t("Unknown artist")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
