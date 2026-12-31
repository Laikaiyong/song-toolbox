import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { KaraokeSearch } from "@/components/KaraokeSearch";
import { LinkCheck } from "@/components/LinkCheck";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { api, type Party, type QueueEntry } from "@/lib/api";
import { useApp } from "@/lib/app";
import { EMBEDS } from "@/lib/embeds";

const CHECKED = new Map<string, "fine" | "refused">();

export function Queue() {
  const { songs: all, singers: queue, setSingers: setQueue, singNext } = useApp();
  const songs = all.filter((s) => s.status === "ready");
  const [note, setNote] = useState<string | null>(null);
  const [party, setParty] = useState<Party | null>(null);
  const [songId, setSongId] = useState("");
  const [link, setLink] = useState("");
  const [singer, setSinger] = useState("");

  const [checked, setChecked] = useState(CHECKED);
  const unchecked = queue.find((entry) => entry.video && EMBEDS[entry.video.service].refused && !checked.has(entry.video.url));

  const run = (work: Promise<QueueEntry[]>) => work.then((q) => { setQueue(q); setNote(null); }, (e: Error) => setNote(e.message));
  const phones = (work: Promise<Party>) => work.then((p) => { setParty(p); setNote(null); }, (e: Error) => setNote(e.message));
  useEffect(() => void phones(api.party()), []);

  return (
    <div className="grid gap-x-12 gap-y-8 @3xl:grid-cols-[1fr_17rem]">
      <section>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-bold mr-auto text-2xl">Sing queue</h1>
          <Button variant="primary" disabled={queue.length === 0} onClick={singNext}>Start singing</Button>
        </div>
        <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => {
          e.preventDefault();
          void run(api.joinQueue(link.trim() ? { link } : { song_id: songId }, singer).then((q) => { setSongId(""); setLink(""); return q; }));
        }}>
          <Input aria-label="Singer" placeholder="Singer" maxLength={40} className="max-w-36" value={singer} onChange={(e) => setSinger(e.target.value)} />
          <Select aria-label="Song" className="min-w-0 flex-1 basis-40" value={songId} onChange={(e) => { setSongId(e.target.value); setLink(""); }}>
            <option value="" disabled>{songs.length ? "Choose a song" : "No karaoke songs yet"}</option>
            {songs.map((s) => <option key={s.id} value={s.id}>{s.title}, {s.artist}</option>)}
          </Select>
          <Input aria-label="Link" inputMode="url" placeholder="or paste a link" maxLength={500} className="min-w-0 flex-1 basis-64" value={link} onChange={(e) => { setLink(e.target.value); setSongId(""); }} />
          <Button type="submit" variant="outline" disabled={!songId && !link.trim()}>Add</Button>
        </form>
        <p className="mt-2 text-sm text-soft">Links from YouTube, Vimeo and SoundCloud work.</p>
        <p role="status" className="min-h-6 py-2 text-bad">{note}</p>
        <ol className="divide-y divide-line border-y border-line empty:border-0">
          {queue.map((entry, i) => (
            <li key={entry.id} className="flex items-center gap-1 py-2">
              <span className="w-8 font-semibold text-accent tabular-nums">{i + 1}</span>
              <p className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{entry.singer || "Anyone"}</span>
                <span className="block truncate text-sm text-soft">{entry.title}, {entry.artist}{entry.video && ` (${EMBEDS[entry.video.service].name})`}</span>
                {entry.video && checked.get(entry.video.url) === "refused" && <span className="block text-sm text-bad">The owner only lets this play on {EMBEDS[entry.video.service].name}. Add a karaoke version instead.</span>}
              </p>
              {entry.video && checked.get(entry.video.url) === "refused" && <KaraokeSearch song={entry.title} />}
              <Button size="icon" aria-label={`Move ${entry.title} up`} disabled={i === 0} onClick={() => void run(api.moveInQueue(entry.id, -1))}><ArrowUp size={18} /></Button>
              <Button size="icon" aria-label={`Move ${entry.title} down`} disabled={i === queue.length - 1} onClick={() => void run(api.moveInQueue(entry.id, 1))}><ArrowDown size={18} /></Button>
              <Button size="icon" aria-label={`Take ${entry.title} out of the queue`} onClick={() => void run(api.leaveQueue(entry.id))}><X size={18} /></Button>
            </li>
          ))}
        </ol>
        {unchecked?.video && (
          <LinkCheck key={unchecked.video.url} title={unchecked.title} video={unchecked.video} onDone={(result) => setChecked(new Map(CHECKED.set(unchecked.video.url, result)))} />
        )}
        {queue.length === 0 && <p className="text-soft">Nobody is waiting. Add a singer here, or let people add songs from their phones.</p>}
      </section>

      <section>
        <h2 className="font-bold text-2xl">Requests from phones</h2>
        {party?.url ? (
          <>
            <img src={party.qr!} alt="Code that opens the request page" className="mt-3 w-full max-w-60 bg-white p-2" />
            <p className="mt-2 text-sm break-all">{party.url}</p>
            <p className="mt-2 text-sm text-soft">Phones must be on the same Wi-Fi. They can only see karaoke songs, paste links and join the queue.</p>
            <Button className="mt-3" variant="secondary" onClick={() => void phones(api.closeParty())}>Stop phone requests</Button>
          </>
        ) : (
          <>
            <p className="mt-1 mb-3 text-soft">Show a code that guests scan to pick a song. Use it on a Wi-Fi you trust.</p>
            <Button variant="secondary" onClick={() => void phones(api.openParty())}>Show the code</Button>
          </>
        )}
      </section>
    </div>
  );
}
