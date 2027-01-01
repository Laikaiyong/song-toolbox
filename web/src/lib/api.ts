import { fromEngine, language, t } from "./i18n";
export type Analysis = {
  key: number;
  mode: "major" | "minor";
  bpm: number;
  first_beat: number;
  low: number | null;
  high: number | null;
};
export type Status = "added" | "queued" | "downloading" | "splitting" | "listening" | "measuring" | "ready" | "failed";
export type Song = {
  id: string;
  title: string;
  artist: string;
  duration: number;
  added: number;
  favourite: boolean;
  cover: boolean;
  source: { kind: "file" | "server" | "cd" } | { kind: "link"; url: string } | { kind: "archive"; url: string; licence: string };
  status: Status;
  error: string | null;
  analysis: Analysis | null;
};
export type Word = { text: string; start: number; end: number };
export type Line = { words: Word[]; heard: boolean };
export type Lyrics = { language: string; origin: "transcribed" | "supplied" | "shared"; lines: Line[] };
/** The words in Latin letters, line for line. */
export type Latin = { kind: "pinyin" | "jyutping" | "romaji" | "korean"; lines: Word[][] };
type VideoLook = { shape: "wide" | "tall"; latin: boolean };
export type SharedEntry = { id: number; rights: "mine" | "open" | "unsure"; lines: Line[] | null; created: number };
export type Settings = { voice_low: number | null; voice_high: number | null; server: string; country: string; updates: boolean };
export type MusicFolder = { path: string | null; prepare: boolean; open: boolean; left: number; added: number; locked: number; unreadable: number; suggestion: string | null; picker: boolean };
export type MusicServer = { kind: "Subsonic" | "Jellyfin"; url: string; user: string };
export type ServerSong = { id: string; title: string; artist: string; seconds: number };
export type Disc = { id: string; name: string; tracks: { number: number; title: string; seconds: number }[] };
export type DiscNames = { album: string; exact: boolean; tracks: { title: string; artist: string }[] };
export type StoreFind = { country: string; itunes: { title: string; artist: string; same_name: boolean; price: number; currency: string; url: string } | null; bandcamp: string };
export type ArchiveHit = { identifier: string; title: string; creator?: string | string[]; licenseurl: string };
export type ArchiveItem = {
  identifier: string;
  licence: string;
  tracks: { name: string; title: string; artist: string; seconds: number }[];
};
export type Video = { service: "youtube" | "vimeo" | "soundcloud"; url: string };
export type WantedSong = { id: string; title: string; artist: string; video: Video | null };
/** What the engine writes when a file names no artist. */
const UNKNOWN = "Unknown artist";

export type Playlist = { id: string; name: string; songs: string[]; wanted: WantedSong[] };
export type FoundList = { name: string; songs: { title: string; artist: string }[]; here: number };
export type Choice = { song_id: string } | { link: string };
export type QueueEntry = { id: string; singer: string; title: string; artist: string } & ({ song_id: string; video?: undefined } | { song_id?: undefined; video: Video });
export type Party = { url: string | null; qr: string | null };
export type Levels = { voice: number; backing: number; vocals: number; nudge: number; reverb: number; echo: number };
type Sung = { singer: string; start: number; rate: number; semitones: number };
/** A take sung to a video is the voice alone. */
export type SungTo = Omit<Sung, "start"> & ({ song_id: string } | { video: { link: string; title: string; artist: string } });
export type TakeDetails = SungTo & { start: number };
export type Take = Sung & {
  id: string;
  song_id: string | null;
  video?: Video | null;
  title: string;
  artist: string;
  duration: number;
  created: number;
  levels: Levels;
};
export type MixTrack = {
  id: string;
  semitones: number;
  rate: number;
  offset: number;
  vocals: number;
  backing: number;
  reverb: number;
  echo: number;
};

async function request(method: string, path: string, body?: unknown): Promise<Response> {
  const form = body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method,
    headers: body && !form ? { "content-type": "application/json" } : undefined,
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error(t("Song Toolbox is not running. Start it again, then reload this page."));
  });
  if (!response.ok) {
    const detail = await response.json().then((d) => d.detail, () => null);
    throw new Error(typeof detail === "string" ? fromEngine(detail) : t("That did not work. Check what you entered and try again."));
  }
  return response;
}

const json = async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await request(method, path, body);
  return response.status === 204 ? (undefined as T) : response.json();
};

async function download(path: string, body: unknown, name: string) {
  const blob = await (await request("POST", path, body)).blob();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export const api = {
  songs: async () => (await json<Song[]>("GET", "/songs")).map((song) => (song.artist === UNKNOWN ? { ...song, artist: t(UNKNOWN) } : song)),
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return json<Song>("POST", "/songs", form);
  },
  addFromLink: (link: string) => json<Song>("POST", "/songs/from-link", { link }),
  update: (id: string, change: Partial<Pick<Song, "title" | "artist" | "favourite">>) => json<Song>("PATCH", `/songs/${id}`, change.artist === t(UNKNOWN) ? { ...change, artist: UNKNOWN } : change),
  remove: (id: string) => json<void>("DELETE", `/songs/${id}`),
  karaoke: (id: string) => json<Song>("POST", `/songs/${id}/karaoke`),
  lyrics: (id: string) => json<Lyrics | null>("GET", `/songs/${id}/lyrics`),
  pasteLyrics: (id: string, text: string) => json<Lyrics>("PUT", `/songs/${id}/lyrics`, { text }),
  latin: (id: string) => json<Latin | null>("GET", `/songs/${id}/latin`),
  melody: (id: string) => json<[number, number, number][]>("GET", `/songs/${id}/melody`),
  languages: () => json<string[]>("GET", "/languages"),
  listenAgain: (id: string, language: string) => json<Song>("POST", `/songs/${id}/listen`, { language }),
  songVideo: (song: Song, look: VideoLook & { semitones: number; vocals: number; reverb: number; echo: number }) => download(`/songs/${song.id}/video`, look, `${song.title}.mp4`),
  recordingVideo: (take: Take, look: VideoLook) => download(`/recordings/${take.id}/video`, look, `${take.title}${take.singer && ` by ${take.singer}`}.mp4`),
  newVersion: () => json<{ version: string; newer: { version: string; url: string } | null }>("GET", "/update"),
  editLyrics: (id: string, line: number, edit: { text?: string; shift?: number; all_lines?: boolean }) =>
    json<Lyrics>("PATCH", `/songs/${id}/lyrics/${line}`, edit),
  restoreLyrics: (id: string) => json<Lyrics>("DELETE", `/songs/${id}/lyrics`),
  findShared: (id: string) => json<SharedEntry[]>("GET", `/songs/${id}/shared`),
  useShared: (id: string, entry: number) => json<Lyrics>("POST", `/songs/${id}/shared/${entry}`),
  share: (id: string, rights: SharedEntry["rights"], proof: string) =>
    json<{ id: number }>("POST", `/songs/${id}/share`, { rights, proof }),
  fit: (id: string) => json<{ semitones: number | null }>("GET", `/songs/${id}/fit`),
  match: (lead: string, other: string) =>
    json<{ rate: number; semitones: number; offset: number }>("GET", `/match?lead=${lead}&other=${other}`),
  settings: () => json<Settings>("GET", "/settings"),
  saveSettings: (settings: Settings) => json<Settings>("PUT", "/settings", settings),
  folder: () => json<MusicFolder>("GET", "/folder"),
  watchFolder: (path: string, prepare: boolean) => json<MusicFolder>("PUT", "/folder", { path, prepare }),
  forgetFolder: () => json<MusicFolder>("DELETE", "/folder"),
  pickFolder: () => json<{ path: string | null }>("POST", "/folder/pick"),
  server: () => json<MusicServer | null>("GET", "/server"),
  connectServer: (address: string, user: string, password: string) => json<MusicServer>("PUT", "/server", { address, user, password }),
  disconnectServer: () => json<void>("DELETE", "/server"),
  searchServer: (q: string) => json<ServerSong[]>("GET", `/server/songs?${new URLSearchParams({ q })}`),
  addFromServer: (id: string) => json<Song>("POST", "/server/songs", { id }),
  discs: () => json<Disc[]>("GET", "/discs"),
  discNames: (disc: string) => json<DiscNames | null>("GET", `/discs/${disc}/names`),
  addFromDisc: (disc: string, number: number, title: string, artist: string) => json<Song>("POST", `/discs/${disc}/tracks/${number}`, { title, artist }),
  stores: () => json<{ home: string; countries: string[] }>("GET", "/stores"),
  findInStores: (title: string, artist: string) => json<StoreFind>("GET", `/stores/find?${new URLSearchParams({ title, artist })}`),
  searchArchive: (q: string) => json<ArchiveHit[]>("GET", `/archive?q=${encodeURIComponent(q)}`),
  archiveItem: (id: string) => json<ArchiveItem>("GET", `/archive/${encodeURIComponent(id)}`),
  addArchive: (identifier: string, name: string) => json<Song>("POST", "/archive", { identifier, name }),
  export: (tracks: MixTrack[], format: string, title: string) =>
    download("/export", { tracks, format, title }, `${title}.${format}`),
  models: () => json<{ done: number; total: number }>("GET", "/models"),
  queue: () => json<QueueEntry[]>("GET", "/queue"),
  joinQueue: (pick: Choice, singer = "") => json<QueueEntry[]>("POST", "/queue", { ...pick, singer }),
  moveInQueue: (id: string, step: -1 | 1) => json<QueueEntry[]>("POST", `/queue/${id}/move`, { step }),
  leaveQueue: (id: string) => json<QueueEntry[]>("DELETE", `/queue/${id}`),
  playlists: () => json<Playlist[]>("GET", "/playlists"),
  createPlaylist: (name: string) => json<Playlist>("POST", "/playlists", { name }),
  readLists: (from: File | string) => {
    const form = new FormData();
    form.append(typeof from === "string" ? "text" : "file", from);
    return json<FoundList[]>("POST", "/playlists/read", form);
  },
  bringLists: (lists: FoundList[]) => json<{ added: string[]; playlists: Playlist[] }>("POST", "/playlists/bring", { lists }),
  linkWanted: (id: string, wanted: string, link: string) => json<Playlist[]>("PUT", `/playlists/${id}/wanted/${wanted}`, { link }),
  soldAs: (id: string, wanted: string, title: string, artist: string) => json<void>("PUT", `/playlists/${id}/wanted/${wanted}/sold-as`, { title, artist }),
  dropWanted: (id: string, wanted: string) => json<Playlist[]>("DELETE", `/playlists/${id}/wanted/${wanted}`),
  renamePlaylist: (id: string, name: string) => json<Playlist[]>("PATCH", `/playlists/${id}`, { name }),
  removePlaylist: (id: string) => json<Playlist[]>("DELETE", `/playlists/${id}`),
  addToPlaylist: (id: string, song: string) => json<Playlist[]>("PUT", `/playlists/${id}/songs/${song}`),
  takeOutOfPlaylist: (id: string, song: string) => json<Playlist[]>("DELETE", `/playlists/${id}/songs/${song}`),
  party: () => json<Party>("GET", "/party"),
  openParty: () => json<Party>("POST", "/party"),
  closeParty: () => json<Party>("DELETE", "/party"),
  recordings: () => json<Take[]>("GET", "/recordings"),
  addRecording: (voice: Blob, details: TakeDetails) => {
    const form = new FormData();
    form.append("file", voice, "voice.wav");
    form.append("details", JSON.stringify(details));
    return json<Take>("POST", "/recordings", form);
  },
  recordingLevels: (id: string, levels: Levels) => json<Take>("PUT", `/recordings/${id}/levels`, levels),
  removeRecording: (id: string) => json<void>("DELETE", `/recordings/${id}`),
  exportRecording: (take: Take, format: string) =>
    download(`/recordings/${take.id}/export`, { format }, `${take.title}${take.singer && ` by ${take.singer}`}.${format}`),
};

const NOTES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", language === "de" ? "H" : "B"];
export const noteName = (midi: number) => `${NOTES[((Math.round(midi) % 12) + 12) % 12]}${Math.floor(Math.round(midi) / 12) - 1}`;
export const keyName = (a: Analysis, shift = 0) => t(a.mode === "major" ? "{0} major" : "{0} minor", NOTES[(((a.key + shift) % 12) + 12) % 12]);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
