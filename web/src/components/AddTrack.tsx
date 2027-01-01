import { t } from "@/lib/i18n";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api, type Song } from "@/lib/api";
import { useApp } from "@/lib/app";
import { shouldPrepare } from "@/lib/prepare";

/** Copies one song into the library, and gets it ready to sing if the user wants that. */
export function AddTrack({ title, add, disabled = false }: { title: string; add: () => Promise<Song>; disabled?: boolean }) {
  const { attempt, refresh, say } = useApp();
  const [state, setState] = useState<"new" | "adding" | "added">("new");
  return (
    <Button size="sm" variant="secondary" aria-label={t("Add {0}", title)} disabled={disabled || state !== "new"} onClick={() => {
      setState("adding");
      void attempt(add().then(
        (song) => {
          setState("added");
          say(t("{0} added to your songs.", title));
          return shouldPrepare(song) ? api.karaoke(song.id).then(refresh) : refresh();
        },
        (error) => { setState("new"); throw error; },
      ));
    }}><Download size={16} /> {{ new: t("Add"), adding: t("Adding…"), added: t("Added") }[state]}</Button>
  );
}
