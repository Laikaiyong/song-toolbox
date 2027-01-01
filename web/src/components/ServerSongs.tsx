import { t } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { AddTrack } from "@/components/AddTrack";
import { api, clock, type ServerSong } from "@/lib/api";

/** Songs on the user's own server that match a search. */
export function ServerSongs({ query }: { query: string }) {
  const [connected, setConnected] = useState(false);
  const [found, setFound] = useState<ServerSong[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.server().then((server) => setConnected(server !== null), () => {}); }, []);
  useEffect(() => {
    if (!connected) return;
    let gone = false;
    setFound(null);
    setError(null);
    // Waits for a pause in the typing, so the server is not asked at every letter.
    const timer = setTimeout(() => api.searchServer(query).then((songs) => { if (!gone) setFound(songs); }, (e: Error) => { if (!gone) setError(e.message); }), 350);
    return () => { gone = true; clearTimeout(timer); };
  }, [connected, query]);

  if (!connected) return null;
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">{t("On your server")}</h2>
      {error ? <p role="alert" className="text-bad">{error}</p> : !found ? <p role="status">{t("Searching…")}</p> : !found.length ? <p className="text-soft">{t("Nothing on your server matches “{0}”.", query)}</p> : (
        <ul>
          {found.map((song) => (
            <li key={song.id} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-raised/60">
              <p className="min-w-0 flex-1"><span className="block truncate font-medium">{song.title}</span><span className="block truncate text-sm text-soft">{song.artist}</span></p>
              <span className="text-sm text-soft tabular-nums">{clock(song.seconds)}</span>
              <AddTrack title={song.title} add={() => api.addFromServer(song.id)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
