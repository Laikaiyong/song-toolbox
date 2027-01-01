import { t } from "@/lib/i18n";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useApp } from "@/lib/app";
import { shouldPrepare } from "@/lib/prepare";

export function AddLink({ start = "", onAdded }: { start?: string; onAdded: () => void }) {
  const { refresh, say } = useApp();
  const id = useId();
  const [link, setLink] = useState(start);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const song = await api.addFromLink(link);
      if (shouldPrepare(song)) await api.karaoke(song.id);
      await refresh();
      setLink("");
      say(t("{0} added.", song.title));
      onAdded();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <label htmlFor={id} className="mb-1.5 block">{start ? t("Link") : t("Or add from a link")}</label>
      <div className="flex gap-2">
        <Input id={id} inputMode="url" autoComplete="off" maxLength={4000} placeholder="https://example.com/song.mp3" aria-describedby={`${id}-note`} value={link} onChange={(e) => { setLink(e.target.value); setProblem(null); }} />
        <Button type="submit" variant="outline" disabled={busy || !link.trim()}>{busy ? t("Getting it…") : t("Add")}</Button>
      </div>
      <p id={`${id}-note`} role="status" className={`mt-1.5 text-sm ${problem ? "" : "text-soft"}`}>{problem ?? t("A link straight to a music or video file. Streaming services don’t work here.")}</p>
    </form>
  );
}
