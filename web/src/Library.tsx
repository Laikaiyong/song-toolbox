import { t } from "@/lib/i18n";
import { LayoutGrid, List } from "lucide-react";
import { useEffect, useState } from "react";
import { SongGrid, SongRows } from "@/components/Songs";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { api, type Song } from "@/lib/api";
import { go, useApp } from "@/lib/app";
import { Abilities } from "./Abilities";
import { AddMusic } from "./AddMusic";
import { useSaved } from "./useSaved";

const FILTERS: Record<string, { label: string; keep: (song: Song) => boolean }> = {
  all: { label: t("All"), keep: () => true },
  ready: { label: t("Ready to sing"), keep: (s) => s.status === "ready" },
  plain: { label: t("No karaoke yet"), keep: (s) => s.status !== "ready" },
  free: { label: t("Free music"), keep: (s) => s.source.kind === "archive" },
};
const byText = (key: "title" | "artist") => (a: Song, b: Song) => a[key].localeCompare(b[key]);
const SORTS: Record<string, { label: string; order: (a: Song, b: Song) => number }> = {
  added: { label: t("Newest first"), order: (a, b) => b.added - a.added },
  title: { label: t("Song name"), order: byText("title") },
  artist: { label: t("Artist"), order: byText("artist") },
};

export function Library() {
  const { songs } = useApp();
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useSaved("sort", "added");
  const [view, setView] = useSaved("view", "grid");

  if (songs.length === 0) {
    return (
      <div className="mx-auto max-w-xl pt-[12vh]">
        <h1 className="font-bold mb-3 text-3xl">{t("Add a song and sing it")}</h1>
        <p className="mb-6 text-lg text-soft">{t("Turn the singer down, move it to your key, follow the words, record yourself, or blend it with another song.")}</p>
        <AddMusic onPicked={() => {}} onSearch={() => go("search")} />
      </div>
    );
  }

  const shown = songs.filter(FILTERS[filter]!.keep).sort((SORTS[sort] ?? SORTS.added!).order);
  return (
    <>
      <Abilities />
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        {Object.entries(FILTERS).map(([key, { label, keep }]) => (key === "all" || songs.some(keep)) && (
          <Button key={key} size="sm" variant="tab" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</Button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <Select aria-label={t("Sort songs")} className="h-8! w-36! text-sm" value={sort} onChange={(e) => setSort(e.target.value)}>
            {Object.entries(SORTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <Button size="icon" aria-label={view === "grid" ? t("Show as a list") : t("Show as covers")} title={view === "grid" ? t("Show as a list") : t("Show as covers")} onClick={() => setView(view === "grid" ? "list" : "grid")}>
            {view === "grid" ? <List size={20} /> : <LayoutGrid size={20} />}
          </Button>
        </div>
      </div>
      {songs.some((s) => s.status === "downloading") && <Download />}
      {shown.length === 0 && <p className="text-soft">{t("No songs here now.")}{" "}<Button size="sm" variant="outline" onClick={() => setFilter("all")}>{t("Show all")}</Button></p>}
      {view === "grid" ? <SongGrid songs={shown} /> : <SongRows songs={shown} />}
    </>
  );
}

function Download() {
  const [size, setSize] = useState<{ done: number; total: number } | null>(null);
  useEffect(() => {
    const load = () => api.models().then(setSize, () => {});
    void load();
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, []);
  if (!size) return null;
  const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
  return (
    <div className="mb-6 bg-raised p-4">
      <p id="download" className="mb-2">{t("Downloading the karaoke tools. This happens once.")}{" "}<span className="tabular-nums">{t("{0} of {1} GB", gb(Math.min(size.done, size.total)), gb(size.total))}</span></p>
      <progress aria-labelledby="download" className="h-2 w-full accent-text" value={size.done} max={size.total} />
    </div>
  );
}
