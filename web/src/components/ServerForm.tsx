import { t } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type MusicServer } from "@/lib/api";
import { useApp } from "@/lib/app";

/** Connects the user's own music server. */
export function ServerForm() {
  const { attempt } = useApp();
  const [server, setServer] = useState<MusicServer | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void attempt(api.server(), setServer); }, [attempt]);

  if (server === undefined) return null;
  if (server) {
    return (
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1"><span className="font-medium">{t("Connected as {0}", server.user)}</span><span className="block truncate text-sm text-soft">{server.kind}, {server.url}</span></p>
        <Button size="sm" variant="outline" onClick={() => void attempt(api.disconnectServer(), () => setServer(null))}>{t("Disconnect")}</Button>
      </div>
    );
  }
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      setBusy(true);
      setError(null);
      api.connectServer(String(form.get("address")), String(form.get("user")), String(form.get("password")))
        .then(setServer, (problem: Error) => setError(problem.message))
        .finally(() => setBusy(false));
    }}>
      <label className="block">{t("Address")}<Input name="address" required maxLength={300} inputMode="url" autoComplete="off" placeholder="http://192.168.1.5:4533" className="mt-1" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">{t("User name")}<Input name="user" required maxLength={200} autoComplete="off" className="mt-1" /></label>
        <label className="block">{t("Password")}<Input name="password" type="password" maxLength={500} autoComplete="off" className="mt-1" /></label>
      </div>
      {error && <p role="alert" className="text-bad">{error}</p>}
      <Button type="submit" variant="primary" disabled={busy}>{busy ? t("Connecting…") : t("Connect")}</Button>
      <p className="text-sm text-soft">{t("Your password is used once and not kept.")}</p>
    </form>
  );
}
