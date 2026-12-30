import { AudioLines, Disc3, Heart, Library, type LucideIcon, MicVocal, Plus, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { FAVOURITES, go, type Route, useApp } from "@/lib/app";

const PAGES: [string, string, LucideIcon][] = [
  ["songs", "Songs", Library],
  ["queue", "Sing queue", MicVocal],
  ["recordings", "Recordings", Disc3],
  ["mix", "Mix", SlidersHorizontal],
  ["settings", "My voice", AudioLines],
];
const SUPPORT = "https://github.com/Laikaiyong/hairbrush#support-hairbrush";
const link = "flex items-center gap-3 rounded-md px-2.5 py-2 text-soft hover:text-text aria-[current]:bg-raised aria-[current]:font-medium aria-[current]:text-text";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={className}>
      <g transform="rotate(40 20 20)">
        <rect x="17" y="21" width="6" height="19" rx="3" className="fill-accent" />
        <rect x="10" y="-2" width="20" height="24" rx="10" className="fill-text" />
        {[4, 10, 16].flatMap((y) => [15.5, 20, 24.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" className="fill-side" />))}
      </g>
    </svg>
  );
}

export function Sidebar({ route }: { route: Route }) {
  const { songs, playlists, singers, setPlaylists, attempt } = useApp();
  const have = new Set(songs.map((s) => s.id));
  const here = (page: string, id = "") => (route.page === page && route.id === id ? "page" : undefined);
  const lists = [
    { id: FAVOURITES, name: "Favourites", count: songs.filter((s) => s.favourite).length },
    ...playlists.map((p) => ({ id: p.id, name: p.name, count: p.songs.filter((id) => have.has(id)).length })),
  ];
  const create = () => {
    const names = new Set(playlists.map((p) => p.name));
    let number = playlists.length + 1;
    while (names.has(`My playlist ${number}`)) number++;
    void attempt(api.createPlaylist(`My playlist ${number}`), (made) => { setPlaylists([...playlists, made]); go(`playlist/${made.id}`); });
  };

  return (
    <nav aria-label="Main" className="flex w-44 shrink-0 flex-col border-r border-line bg-side px-3 py-4 lg:w-56">
      <a href="#/songs" className="mb-5 flex items-center gap-2 px-2 text-lg font-bold"><Logo className="h-7 w-7 shrink-0" /> Hairbrush</a>
      <ul className="space-y-0.5">
        {PAGES.map(([page, label, Icon]) => (
          <li key={page}>
            <a href={`#/${page}`} aria-current={here(page)} className={link}>
              <Icon size={18} className="shrink-0" /> {label}
              {page === "queue" && singers.length > 0 && <span aria-label={`${singers.length} waiting`} className="ml-auto text-sm font-semibold text-accent">{singers.length}</span>}
            </a>
          </li>
        ))}
      </ul>
      <h2 className="mt-7 mb-1 px-2.5 text-sm font-medium">Playlists</h2>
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
      <Button size="sm" className="mt-1 self-start px-2.5! font-normal! text-soft" onClick={create}><Plus size={16} /> New playlist</Button>
      <a href={SUPPORT} target="_blank" rel="noreferrer" className={`${link} mt-auto`}><Heart size={18} className="shrink-0" /> Support Hairbrush</a>
    </nav>
  );
}
