import { language, t } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { api, clock, type Lyrics, type SharedEntry, type Song } from "@/lib/api";
import { useApp } from "@/lib/app";
import { player } from "@/lib/player";
import { lineText } from "@/lib/words";

const ORIGIN = {
  transcribed: t("Written down by the computer. Expect a few wrong words."),
  supplied: t("Your lyrics, timed to the recording."),
  shared: t("From the lyrics server."),
};

type Props = { song: Song; lyrics: Lyrics; onChange: (lyrics: Lyrics) => void; onListening: () => void };

export function LyricsPanel({ song, lyrics, onChange, onListening }: Props) {
  const [tab, setTab] = useState<"edit" | "paste" | "again" | "share">("edit");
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
    <aside aria-label={t("Lyrics editor")} className="flex min-h-0 flex-1 flex-col border-l border-line bg-side md:max-w-md">
      <div className="flex gap-5 border-b border-line px-4 pt-2">
        {(["edit", "paste", "again", "share"] as const).map((key) => (
          <Button key={key} size="sm" variant="tab" aria-pressed={tab === key} onClick={() => { setTab(key); setNote(null); }}>
            {{ edit: t("Fix words"), paste: t("Paste lyrics"), again: t("Listen again"), share: t("Share") }[key]}
          </Button>
        ))}
      </div>
      {note && <p role="status" className="bg-raised px-4 py-2">{note}</p>}

      {tab === "edit" && (
        <>
          <div className="space-y-2 px-4 py-3">
            <p className="text-sm text-soft">{ORIGIN[lyrics.origin]}</p>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {t("Move every line")}
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void apply(api.editLyrics(song.id, 0, { shift: -0.2, all_lines: true }))}>{t("Earlier")}</Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void apply(api.editLyrics(song.id, 0, { shift: 0.2, all_lines: true }))}>{t("Later")}</Button>
            </div>
          </div>
          <ol className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
            {lyrics.lines.map((line, i) => {
              const text = lineText(line.words);
              return (
                <li key={`${line.words[0]!.start}-${text}`} className="flex items-center gap-1 py-1">
                  <Button size="sm" className="w-13 px-1 text-soft tabular-nums" aria-label={t("Play from line {0}", i + 1)} onClick={() => player.seek(line.words[0]!.start)}>{clock(line.words[0]!.start)}</Button>
                  <Input
                    aria-label={t("Line {0}", i + 1)}
                    title={line.heard ? t("Heard in the recording, not in the lyrics you pasted") : undefined}
                    className={line.heard ? "border-dashed" : ""}
                    defaultValue={text}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    onBlur={(e) => { if (e.target.value.trim() !== text) void apply(api.editLyrics(song.id, i, { text: e.target.value })); }}
                  />
                  <Button size="sm" className="px-2" disabled={busy} aria-label={t("Move line {0} earlier", i + 1)} onClick={() => void apply(api.editLyrics(song.id, i, { shift: -0.1 }))}>−</Button>
                  <Button size="sm" className="px-2" disabled={busy} aria-label={t("Move line {0} later", i + 1)} onClick={() => void apply(api.editLyrics(song.id, i, { shift: 0.1 }))}>+</Button>
                </li>
              );
            })}
          </ol>
          <p className="border-t border-line px-4 py-2 text-sm text-soft">{t("Clear a line to delete it. Changes save when you leave the line.")}</p>
        </>
      )}

      {tab === "paste" && (
        <form className="flex min-h-0 flex-1 flex-col gap-3 p-4" onSubmit={(e) => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get("text"));
          void apply(api.pasteLyrics(song.id, text), t("Timed to the recording.")).then(() => setTab("edit"));
        }}>
          <label htmlFor="sheet">{t("Plain lyrics or an LRC file. A chorus written once is filled in from the recording.")}</label>
          <Textarea id="sheet" name="text" required className="min-h-40 flex-1" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={busy}>{t("Use these lyrics")}</Button>
            <Button disabled={busy} onClick={() => void apply(api.restoreLyrics(song.id), t("Back to what the computer heard.")).then(() => setTab("edit"))}>{t("Start over from the recording")}</Button>
          </div>
        </form>
      )}

      {tab === "again" && <ListenAgain song={song} lyrics={lyrics} onListening={onListening} />}
      {tab === "share" && <Share song={song} attempt={attempt} apply={apply} busy={busy} />}
    </aside>
  );
}

const languageNames = new Intl.DisplayNames(language, { type: "language" });
// Whisper uses an old code for Javanese.
const languageName = (code: string) => languageNames.of(code === "jw" ? "jv" : code) ?? code;

function ListenAgain({ song, lyrics, onListening }: { song: Song; lyrics: Lyrics; onListening: () => void }) {
  const { attempt, refresh } = useApp();
  const [codes, setCodes] = useState<string[]>([]);
  const [wanted, setWanted] = useState("");
  useEffect(() => void attempt(api.languages(), setCodes), [attempt]);
  return (
    <form className="space-y-4 p-4" onSubmit={(e) => {
      e.preventDefault();
      void attempt(api.listenAgain(song.id, wanted), () => { onListening(); void refresh(); });
    }}>
      <p>{t("The computer writes the words down again from the recording. Choosing the language helps when it guessed wrong.")}</p>
      <label className="block">{t("Language of the song")}
        <Select className="mt-1" value={wanted} onChange={(e) => setWanted(e.target.value)}>
          <option value="">{t("Let the computer decide")}</option>
          {codes.map((code) => [code, languageName(code)] as const).sort((a, b) => a[1].localeCompare(b[1], language)).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </Select>
      </label>
      {lyrics.language && <p className="text-sm text-soft">{t("Last time it heard {0}.", languageName(lyrics.language))}</p>}
      <Button type="submit" variant="primary">{t("Listen again")}</Button>
      <p className="text-sm text-soft">{t("This replaces the words you see now, with any changes you made to them. It usually takes a minute or two.")}</p>
    </form>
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
        <h2 className="font-semibold">{t("Get shared lyrics")}</h2>
        <Button variant="secondary" disabled={busy} onClick={() => void attempt(async () => { setFound(await api.findShared(song.id)); return null; })}>{t("Look for this song")}</Button>
        {found?.length === 0 && <p>{t("Nobody has shared this song yet.")}</p>}
        <ul>
          {found?.map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 py-1">
              <span className="flex-1">{entry.lines ? t("Full lyrics, {0} lines", entry.lines.length) : t("Timings for your own words")} <span className="text-sm text-soft">{new Date(entry.created * 1000).toLocaleDateString(language)}</span></span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void apply(api.useShared(song.id, entry.id), t("Now using the shared version."))}>{t("Use")}</Button>
            </li>
          ))}
        </ul>
      </section>

      <form className="space-y-3 border-t border-line pt-5" onSubmit={(e) => {
        e.preventDefault();
        void attempt(async () => {
          await api.share(song.id, rights, proof);
          return rights === "unsure" ? t("Shared the timings. The words stayed on this computer.") : t("Shared. Thank you.");
        });
      }}>
        <h2 className="font-semibold">{t("Share your version")}</h2>
        <label className="block space-y-1">
          <span>{t("Who owns these words?")}</span>
          <Select value={rights} onChange={(e) => setRights(e.target.value as SharedEntry["rights"])}>
            <option value="unsure">{t("Someone else, or I am not sure")}</option>
            <option value="mine">{t("I wrote them, or I have permission")}</option>
            <option value="open">{t("They are public domain or openly licensed")}</option>
          </Select>
        </label>
        {rights === "open" && (
          <label className="block space-y-1">
            <span>{t("Link to the page that shows the licence")}</span>
            <Input type="url" required value={proof} onChange={(e) => setProof(e.target.value)} />
          </label>
        )}
        <p className="text-sm text-soft">
          {rights === "unsure"
            ? t("Only the timing of each word is sent, not the words. Other singers paste their own copy and it lines up at once.")
            : t("The words and their timing are sent, and anyone can read them. You are responsible for having the right to share them.")}
        </p>
        <Button type="submit" variant="primary" disabled={busy}>{rights === "unsure" ? t("Share timings") : t("Share lyrics")}</Button>
      </form>
    </div>
  );
}
