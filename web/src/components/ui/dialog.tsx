import { t } from "@/lib/i18n";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "./button";

type Props = { title: string; onClose: () => void; children: ReactNode };

export function Dialog({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="m-auto w-full max-w-lg rounded-md bg-page p-6 text-text"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-bold text-xl">{title}</h2>
        <Button size="icon" aria-label={t("Close")} onClick={onClose}><X /></Button>
      </div>
      {children}
    </dialog>
  );
}
