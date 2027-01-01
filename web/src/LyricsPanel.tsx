import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { api, clock, type Lyrics, type SharedEntry, type Song } from "@/lib/api";
import { player } from "@/lib/player";
import { lineText } from "@/lib/words";

const ORIGIN = {
  transcribed: "Written down by the computer. Expect a few wrong words.",
  supplied: "Your lyrics, timed to the recording.",
  shared: "From the lyrics server.",
};

type Props = { song: Song; lyrics: Lyrics; onChange: (lyrics: Lyrics) => void };

export function LyricsPanel({ song, lyrics, onChange }: Props) {
  const [tab, setTab] = useState<"edit" | "paste" | "share">("edit");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const attempt = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    setNote(await work().catch((e: Error) => e.message));
    setBusy(false);
  };
  const apply = (work: Promise<Lyrics>, done: string | null = null) =>
    attempt(async () => { onChange(await work); return done; });

  return (
    <aside aria-label="Lyrics editor" className="flex min-h-0 flex-1 flex-col border-l border-line bg-side md:max-w-md">
      <div className="flex gap-5 border-b border-line px-4 pt-2">
        {(["edit", "paste", "share"] as const).map((key) => (
          <Button key={key} size="sm" variant="tab" aria-pressed={tab === key} onClick={() => { setTab(key); setNote(null); }}>
            {{ edit: "Fix words", paste: "Paste lyrics", share: "Share" }[key]}
          </Button>
        ))}
      </div>
      {note && <p role="status" className="bg-raised px-4 py-2">{note}</p>}

      {tab === "edit" && (
        <>
          <div className="space-y-2 px-4 py-3">
            <p className="text-sm text-soft">{ORIGIN[lyrics.origin]}</p>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              Move every line
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void apply(api.editLyrics(song.id, 0, { shift: -0.2, all_lines: true }))}>Earlier</Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void apply(api.editLyrics(song.id, 0, { shift: 0.2, all_lines: true }))}>Later</Button>
            </div>
          </div>
          <ol className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
            {lyrics.lines.map((line, i) => {
              const text = lineText(line.words);
              return (
                <li key={`${line.words[0]!.start}-${text}`} className="flex items-center gap-1 py-1">
                  <Button size="sm" className="w-13 px-1 text-soft tabular-nums" aria-label={`Play from line ${i + 1}`} onClick={() => player.seek(line.words[0]!.start)}>{clock(line.words[0]!.start)}</Button>
                  <Input
                    aria-label={`Line ${i + 1}`}
                    title={line.heard ? "Heard in the recording, not in the lyrics you pasted" : undefined}
                    className={line.heard ? "border-dashed" : ""}
                    defaultValue={text}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    onBlur={(e) => { if (e.target.value.trim() !== text) void apply(api.editLyrics(song.id, i, { text: e.target.value })); }}
                  />
                  <Button size="sm" className="px-2" disabled={busy} aria-label={`Move line ${i + 1} earlier`} onClick={() => void apply(api.editLyrics(song.id, i, { shift: -0.1 }))}>−</Button>
                  <Button size="sm" className="px-2" disabled={busy} aria-label={`Move line ${i + 1} later`} onClick={() => void apply(api.editLyrics(song.id, i, { shift: 0.1 }))}>+</Button>
                </li>
              );
            })}
          </ol>
          <p className="border-t border-line px-4 py-2 text-sm text-soft">Clear a line to delete it. Changes save when you leave the line.</p>
        </>
      )}

      {tab === "paste" && (
        <form className="flex min-h-0 flex-1 flex-col gap-3 p-4" onSubmit={(e) => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get("text"));
          void apply(api.pasteLyrics(song.id, text), "Timed to the recording.").then(() => setTab("edit"));
        }}>
          <label htmlFor="sheet">Plain lyrics or an LRC file. A chorus written once is filled in from the recording.</label>
          <Textarea id="sheet" name="text" required className="min-h-40 flex-1" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={busy}>Use these lyrics</Button>
            <Button disabled={busy} onClick={() => void apply(api.restoreLyrics(song.id), "Back to what the computer heard.").then(() => setTab("edit"))}>Start over from the recording</Button>
          </div>
        </form>
      )}

      {tab === "share" && <Share song={song} attempt={attempt} apply={apply} busy={busy} />}
    </aside>
  );
}

type ShareProps = {
  song: Song;
  busy: boolean;
  attempt: (work: () => Promise<string | null>) => Promise<void>;
  apply: (work: Promise<Lyrics>, done?: string | null) => Promise<void>;
};

function Share({ song, busy, attempt, apply }: ShareProps) {
  const [found, setFound] = useState<SharedEntry[] | null>(null);
  const [rights, setRights] = useState<SharedEntry["rights"]>("unsure");
  const [proof, setProof] = useState(song.source.kind === "archive" ? song.source.url : "");

  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
      <section className="space-y-2">
        <h2 className="font-semibold">Get shared lyrics</h2>
        <Button variant="secondary" disabled={busy} onClick={() => void attempt(async () => { setFound(await api.findShared(song.id)); return null; })}>Look for this song</Button>
        {found?.length === 0 && <p>Nobody has shared this song yet.</p>}
        <ul>
          {found?.map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 py-1">
              <span className="flex-1">{entry.lines ? `Full lyrics, ${entry.lines.length} lines` : "Timings for your own words"} <span className="text-sm text-soft">{new Date(entry.created * 1000).toLocaleDateString()}</span></span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void apply(api.useShared(song.id, entry.id), "Now using the shared version.")}>Use</Button>
            </li>
          ))}
        </ul>
      </section>

      <form className="space-y-3 border-t border-line pt-5" onSubmit={(e) => {
        e.preventDefault();
        void attempt(async () => {
          await api.share(song.id, rights, proof);
          return rights === "unsure" ? "Shared the timings. The words stayed on this computer." : "Shared. Thank you.";
        });
      }}>
        <h2 className="font-semibold">Share your version</h2>
        <label className="block space-y-1">
          <span>Who owns these words?</span>
          <Select value={rights} onChange={(e) => setRights(e.target.value as SharedEntry["rights"])}>
            <option value="unsure">Someone else, or I am not sure</option>
            <option value="mine">I wrote them, or I have permission</option>
            <option value="open">They are public domain or openly licensed</option>
          </Select>
        </label>
        {rights === "open" && (
          <label className="block space-y-1">
            <span>Link to the page that shows the licence</span>
            <Input type="url" required value={proof} onChange={(e) => setProof(e.target.value)} />
          </label>
        )}
        <p className="text-sm text-soft">
          {rights === "unsure"
            ? "Only the timing of each word is sent, not the words. Other singers paste their own copy and it lines up at once."
            : "The words and their timing are sent, and anyone can read them. You are responsible for having the right to share them."}
        </p>
        <Button type="submit" variant="primary" disabled={busy}>{rights === "unsure" ? "Share timings" : "Share lyrics"}</Button>
      </form>
    </div>
  );
}
