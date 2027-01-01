import { language, t } from "./i18n";
import { createContext, useContext, useEffect, useState } from "react";
import type { MusicFolder, Playlist, QueueEntry, Song } from "./api";

export type App = {
  songs: Song[];
  playlists: Playlist[];
  singers: QueueEntry[];
  folder: MusicFolder | null;
  setFolder: (folder: MusicFolder) => void;
  refresh: () => Promise<void>;
  setPlaylists: (playlists: Playlist[]) => void;
  setSingers: (singers: QueueEntry[]) => void;
  /** A short message at the bottom of the window. */
  say: (message: string) => void;
  /** Runs a request, and says so if it fails. */
  attempt: <T>(work: Promise<T>, then?: (result: T) => void) => Promise<void>;
  sing: (song: Song, singer?: string) => void;
  singNext: () => void;
  addMusic: () => void;
  closeAdding: () => void;
  bringPlaylists: () => void;
};

export const AppContext = createContext<App | null>(null);
export const useApp = () => useContext(AppContext)!;

/** The part of the address after #, so the back button works. */
export type Route = { page: string; id: string; query: string; online: boolean };

function read(): Route {
  const [path = "", search = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const [page = "", id = ""] = path.split("/");
  const params = new URLSearchParams(search);
  return { page: page || "songs", id, query: params.get("q") ?? "", online: params.has("online") };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => setRoute(read());
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return route;
}

export function go(path: string, replace = false) {
  if (replace) location.replace(`#/${path}`);
  else location.hash = `/${path}`;
}

export const WORKING: Partial<Record<Song["status"], string>> = {
  queued: t("Waiting its turn"),
  downloading: t("Getting ready"),
  splitting: t("Separating the voice"),
  listening: t("Writing down the words"),
  measuring: t("Finding the key"),
};

const countries = new Intl.DisplayNames(language, { type: "region" });
export const countryName = (code: string) => countries.of(code) ?? code;

export const FAVOURITES = "favourites";
