import { useCallback, useEffect, useState } from "react";
import { api, type MusicFolder } from "./api";

/** The watched music folder. `onAdded` runs when songs from it have joined the library. */
export function useMusicFolder(onAdded: () => void) {
  const [folder, setFolder] = useState<MusicFolder | null>(null);
  const load = useCallback(() => api.folder().then(setFolder, () => {}), []);
  const watching = Boolean(folder?.path);
  useEffect(() => {
    void load();
    if (!watching) return;
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load, watching]);
  useEffect(() => { if (folder?.added) onAdded(); }, [folder?.added, onAdded]);
  return [folder, setFolder] as const;
}
