import { chosen, type Language, LANGUAGES, setLanguage, t } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { ServerForm } from "@/components/ServerForm";
import { WatchFolder } from "@/components/WatchFolder";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { api, noteName, type Settings } from "@/lib/api";
import { countryName } from "@/lib/app";
import { listen } from "@/lib/pitch";

const NOTE_CHOICES = Array.from({ length: 49 }, (_, i) => 36 + i);

export function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [hearing, setHearing] = useState<"voice_low" | "voice_high" | null>(null);
  const [heard, setHeard] = useState<number | null>(null);
  const [stores, setStores] = useState<{ home: string; countries: string[] } | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    api.settings().then(setSettings, (e: Error) => setNote(e.message));
    api.stores().then(setStores, () => {});
    return () => stopRef.current?.();
  }, []);
  if (!settings) return <p>{note}</p>;

  const save = (next: Settings, done: string) => {
    setSettings(next);
    api.saveSettings(next).then(() => setNote(done), (e: Error) => setNote(e.message));
  };

  const measure = async (which: "voice_low" | "voice_high") => {
    setHearing(which);
    setHeard(null);
    setNote(null);
    try {
      const { result, stop } = await listen(setHeard);
      stopRef.current = stop;
      const midi = await result;
      if (midi === null) setNote(t("No steady note was heard. Hold one note for two seconds, close to the microphone."));
      else save({ ...settings, [which]: midi }, t("Saved {0}.", noteName(midi)));
    } catch {
      setNote(t("The microphone is not available. Allow it in your browser, or pick the notes yourself."));
    }
    setHearing(null);
  };

  const row = (which: "voice_low" | "voice_high", label: string) => (
    <div className="flex flex-wrap items-end gap-3">
      <label className="w-40 text-sm">{label}
        <Select value={settings[which] === null ? "" : Math.round(settings[which])} onChange={(e) => save({ ...settings, [which]: Number(e.target.value) }, t("Saved."))}>
          <option value="" disabled>{t("Not set")}</option>
          {NOTE_CHOICES.map((n) => <option key={n} value={n}>{noteName(n)}</option>)}
        </Select>
      </label>
      <Button variant="secondary" disabled={hearing !== null} onClick={() => void measure(which)}>
        {hearing === which ? t("Listening… {0}", heard === null ? "" : noteName(heard)) : t("Sing it")}
      </Button>
    </div>
  );

  const backwards = settings.voice_low !== null && settings.voice_high !== null && settings.voice_low >= settings.voice_high;
  return (
    <div className="max-w-xl">
      <h1 className="mb-6 font-bold text-3xl">{t("Settings")}</h1>
      <h2 className="font-bold text-2xl">{t("My voice")}</h2>
      <p className="mt-1 mb-4 text-soft">{t("Sing the lowest and highest notes that feel easy. Song Toolbox then suggests a key for every song. The sound never leaves this computer.")}</p>
      <div className="space-y-3">{row("voice_low", t("Lowest easy note"))}{row("voice_high", t("Highest easy note"))}</div>
      {backwards && <p className="mt-2 text-bad">{t("The lowest note is above the highest one. Measure one of them again.")}</p>}
      <p role="status" className="min-h-8 py-2">{note}</p>

      <h2 className="mt-6 mb-3 font-bold text-2xl">{t("Music files")}</h2>
      <WatchFolder />
      {stores && (
        <label className="mt-5 block max-w-80">{t("Country I buy music in")}
          <Select className="mt-1" value={settings.country} onChange={(e) => save({ ...settings, country: e.target.value }, t("Saved."))}>
            <option value="">{t("{0}, from this computer", countryName(stores.home))}</option>
            {stores.countries.map((code) => [code, countryName(code)] as const).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </Select>
        </label>
      )}

      <h2 className="mt-10 font-bold text-2xl">{t("Music server")}</h2>
      <p className="mt-1 mb-3 text-soft">{t("Navidrome, Jellyfin, or any other that works with Subsonic apps. Its songs then show up when you search, and you can copy them here to sing.")}</p>
      <ServerForm />

      <h2 className="mt-10 mb-3 font-bold text-2xl">{t("This app")}</h2>
      <label className="block max-w-80">{t("Language")}
        <Select className="mt-1" value={chosen} onChange={(e) => setLanguage(e.target.value as Language | "")}>
          <option value="">{t("The same as this computer")}</option>
          {Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </Select>
      </label>
      <label className="mt-4 flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-text" checked={settings.updates} onChange={(e) => save({ ...settings, updates: e.target.checked }, t("Saved."))} />
        <span>{t("Tell me when a new version is out")} <span className="block text-sm text-soft">{t("Asks GitHub twice a day. Nothing about you or your music is sent.")}</span></span>
      </label>

      <h2 className="mt-10 font-bold text-2xl">{t("Lyrics server")}</h2>
      <p className="mt-1 mb-3 text-soft">{t("Optional. The address of a server where people share lyric timings. Nothing is sent until you press Share or Look for this song.")}</p>
      <form className="flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        save({ ...settings, server: String(new FormData(e.currentTarget).get("server")).trim() }, t("Saved."));
      }}>
        <Input name="server" type="url" aria-label={t("Lyrics server address")} placeholder="https://" defaultValue={settings.server} />
        <Button type="submit" variant="primary">{t("Save")}</Button>
      </form>
    </div>
  );
}
