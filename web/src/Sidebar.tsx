import { t } from "@/lib/i18n";
import { Disc3, Download, Heart, Import, Library, type LucideIcon, MicVocal, Plus, Settings2, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { FAVOURITES, go, type Route, useApp } from "@/lib/app";

const PAGES: [string, string, LucideIcon][] = [
  ["songs", t("Songs"), Library],
  ["queue", t("Sing queue"), MicVocal],
  ["recordings", t("Recordings"), Disc3],
  ["mix", t("Mix"), SlidersHorizontal],
  ["settings", t("Settings"), Settings2],
];
const SUPPORT = "https://ko-fi.com/vandycklai";
const link = "flex items-center gap-3 rounded-md px-2.5 py-2 text-soft hover:text-text aria-[current]:bg-raised aria-[current]:font-medium aria-[current]:text-text";

const ASK_EVERY = 6 * 60 * 60 * 1000;

function useNewVersion() {
  const [newer, setNewer] = useState<{ version: string; url: string } | null>(null);
  useEffect(() => {
    const look = () => api.newVersion().then((found) => setNewer(found.newer), () => {});
    void look();
    const timer = setInterval(look, ASK_EVERY);
    return () => clearInterval(timer);
  }, []);
  return newer;
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={className}>
      <path d="M13 14v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3" fill="none" strokeWidth="3.5" className="stroke-accent" />
      <rect x="3" y="12" width="34" height="24" rx="5" className="fill-text" />
      {[5, 11, 15, 8, 5].map((height, i) => <rect key={i} x={8.6 + i * 5} y={24 - height / 2} width="2.8" height={height} rx="1.4" className="fill-side" />)}
    </svg>
  );
}

export function Sidebar({ route }: { route: Route }) {
  const { songs, playlists, singers, setPlaylists, attempt, bringPlaylists } = useApp();
  const newer = useNewVersion();
  const have = new Set(songs.map((s) => s.id));
  const here = (page: string, id = "") => (route.page === page && route.id === id ? "page" : undefined);
  const lists = [
    { id: FAVOURITES, name: t("Favourites"), count: songs.filter((s) => s.favourite).length },
    ...playlists.map((p) => ({ id: p.id, name: p.name, count: p.songs.filter((id) => have.has(id)).length + p.wanted.length })),
  ];
  const create = () => {
    const names = new Set(playlists.map((p) => p.name));
    let number = playlists.length + 1;
    while (names.has(t("My playlist {0}", number))) number++;
    void attempt(api.createPlaylist(t("My playlist {0}", number)), (made) => { setPlaylists([...playlists, made]); go(`playlist/${made.id}`); });
  };

  return (
    <nav aria-label={t("Main")} className="flex w-44 shrink-0 flex-col border-r border-line bg-side px-3 py-4 lg:w-56">
      <a href="#/songs" className="mb-5 flex items-center gap-1.5 px-1 font-bold whitespace-nowrap lg:gap-2 lg:px-2 lg:text-lg"><Logo className="h-6 w-6 shrink-0 lg:h-7 lg:w-7" />{" "}Song Toolbox</a>
      <ul className="space-y-0.5">
        {PAGES.map(([page, label, Icon]) => (
          <li key={page}>
            <a href={`#/${page}`} aria-current={here(page)} className={link}>
              <Icon size={18} className="shrink-0" /> {label}
              {page === "queue" && singers.length > 0 && <span aria-label={t("{0} waiting", singers.length)} className="ml-auto text-sm font-semibold text-accent">{singers.length}</span>}
            </a>
          </li>
        ))}
      </ul>
      <h2 className="mt-7 mb-1 px-2.5 text-sm font-medium">{t("Playlists")}</h2>
      <ul className="min-h-0 space-y-0.5 overflow-y-auto">
        {lists.map((list) => (
          <li key={list.id}>
            <a href={`#/playlist/${list.id}`} aria-current={here("playlist", list.id)} className={`${link} justify-between`}>
              <span className="truncate" title={list.name}>{list.name}</span>
              <span className="text-sm tabular-nums">{list.count}</span>
            </a>
          </li>
        ))}
      </ul>
      <Button size="sm" className="mt-1 self-start px-2.5! font-normal! text-soft" onClick={create}><Plus size={16} />{" "}{t("New playlist")}</Button>
      <Button size="sm" className="self-start px-2.5! font-normal! text-soft" onClick={bringPlaylists}><Import size={16} />{" "}{t("Bring playlists")}</Button>
      <span className="flex-1" />
      {newer && <a href={newer.url} target="_blank" rel="noreferrer" className={`${link} text-accent!`}><Download size={18} className="shrink-0" /> {t("Version {0} is out", newer.version)}</a>}
      <a href={SUPPORT} target="_blank" rel="noreferrer" className={`${link}`}><Heart size={18} className="shrink-0" />{" "}{t("Support us")}</a>
    </nav>
  );
}
