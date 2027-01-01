import { t } from "@/lib/i18n";
import { Circle, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useTake } from "@/useTake";

type Props = { take: ReturnType<typeof useTake> };

export function TakeNote({ take }: Props) {
  const recording = take.state === "recording";
  if (!take.note && !recording) return null;
  return (
    <p role="status" className="flex flex-wrap items-center gap-3 bg-raised px-4 py-2 sm:px-6">
      {recording ? t("Recording. Wear headphones, so only your voice is recorded.") : take.note}
      {take.state === "unsaved" && <Button size="sm" variant="outline" onClick={() => void take.retry()}>{t("Try saving again")}</Button>}
    </p>
  );
}

export function RecordButton({ take, disabled = false }: Props & { disabled?: boolean }) {
  if (take.state === "recording") return <Button variant="primary" onClick={() => void take.stop()}><Square size={16} fill="currentColor" />{" "}{t("Stop")}</Button>;
  return <Button variant="outline" disabled={disabled || take.state !== "idle"} onClick={() => void take.begin()}><Circle size={16} fill="currentColor" /> {take.state === "saving" ? t("Saving…") : t("Record")}</Button>;
}
