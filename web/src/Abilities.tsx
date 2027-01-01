import { t } from "@/lib/i18n";
import { AudioLines, Combine, MicVocal, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { go, useApp } from "@/lib/app";
import { useSaved } from "./useSaved";

/** Shows what the app adds to a song the user already has. Each one opens the real thing. */
export function Abilities() {
  const { songs, sing, attempt, refresh } = useApp();
  const [hidden, setHidden] = useSaved("abilities", "");
  if (hidden) return null;
  const song = songs.find((s) => s.status === "ready") ?? songs[0]!;
  const ready = song.status === "ready";
  const items = [
    {
      icon: MicVocal, title: t("Take over from the singer"),
      text: t("Turn the voice down, follow the words, and record yourself."),
      action: ready ? t("Sing {0}", song.title) : t("Get {0} ready", song.title),
      run: () => (ready ? sing(song) : void attempt(api.karaoke(song.id), refresh)),
    },
    { icon: AudioLines, title: t("Move songs to your key"), text: t("Sing two notes, and every song gets a key that fits you."), action: t("Find my key"), run: () => go("settings") },
    { icon: Combine, title: t("Blend songs together"), text: t("Up to three at once, matched in key and beat."), action: t("Make a mix"), run: () => go("mix") },
    { icon: Users, title: t("Sing with friends"), text: t("They pick songs on their phones, or paste a YouTube link."), action: t("Open the queue"), run: () => go("queue") },
  ];
  return (
    <section aria-labelledby="abilities" className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="abilities" className="text-xl font-bold">{t("Do more with your songs")}</h2>
        <Button size="icon" aria-label={t("Hide this")} title={t("Hide this")} onClick={() => setHidden("hidden")}><X size={18} /></Button>
      </div>
      <ul className="grid gap-x-8 gap-y-6 border-y border-line py-5 @lg:grid-cols-2 @4xl:grid-cols-4">
        {items.map(({ icon: Icon, title, text, action, run }) => (
          <li key={title} className="flex min-w-0 flex-col items-start">
            <Icon size={20} className="mb-2 text-accent" />
            <h3 className="font-semibold">{title}</h3>
            <p className="mt-0.5 mb-3 flex-1 text-sm text-soft">{text}</p>
            <Button size="sm" variant="outline" className="max-w-full" onClick={run}><span className="truncate">{action}</span></Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
