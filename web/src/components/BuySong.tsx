import { language, t } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { WatchFolder } from "@/components/WatchFolder";
import { api, type StoreFind } from "@/lib/api";
import { countryName, useApp } from "@/lib/app";

const link = "inline-flex h-10 shrink-0 items-center rounded-md px-4 font-medium";

/** Shops that sell the song as a file the user keeps. */
export function BuySong({ title, artist, onOpen }: { title: string; artist: string; onOpen: (title: string, artist: string) => void }) {
  const { folder } = useApp();
  const [found, setFound] = useState<StoreFind | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.findInStores(title, artist).then(setFound, (e: Error) => setError(e.message)); }, [title, artist]);

  if (error) return <p role="alert" className="mt-2 mb-1 text-bad">{error}</p>;
  if (!found) return <p role="status" className="mt-2 mb-1 text-soft">{t("Looking in the iTunes Store…")}</p>;
  const { itunes, country, bandcamp } = found;
  return (
    <div className="mt-2 mb-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {itunes && (
          <a className={`${link} bg-text text-page hover:opacity-80`} href={itunes.url} target="_blank" rel="noreferrer" onClick={() => onOpen(itunes.title, itunes.artist)}>{t("iTunes Store, {0}", new Intl.NumberFormat(language, { style: "currency", currency: itunes.currency, currencyDisplay: "narrowSymbol" }).format(itunes.price))}
          </a>
        )}
        <a className={`${link} bg-raised hover:bg-line`} href={bandcamp} target="_blank" rel="noreferrer">{t("Search Bandcamp")}</a>
        {itunes && !itunes.same_name && <p className="text-soft">{t("Sold as “{0}” by {1}. Listen there first, to be sure.", itunes.title, itunes.artist)}</p>}
        {!itunes && <p className="text-soft">{t("Not found in the iTunes Store for {0}.", countryName(country))}{" "}<a className="underline hover:text-text" href="#/settings">{t("Change country")}</a></p>}
      </div>
      {!folder?.path && <div className="rounded-md bg-side p-4"><WatchFolder /></div>}
      <p className="text-sm text-soft">{t("These shops sell files you keep. Song Toolbox earns nothing from them.")}</p>
    </div>
  );
}
