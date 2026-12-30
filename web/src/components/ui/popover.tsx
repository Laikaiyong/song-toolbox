import { type ReactNode, useRef, useState } from "react";
import { Button } from "./button";

type Props = {
  label: string;
  icon: ReactNode;
  children: (close: () => void) => ReactNode;
  className?: string;
  panelClass?: string;
  disabled?: boolean;
};

/** A button that opens a small panel beside it. Escape or a click outside closes it. */
export function Popover({ label, icon, children, className, panelClass = "w-66", disabled }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const place = () => {
    const from = button.current!.getBoundingClientRect();
    const box = panel.current!;
    const below = from.bottom + 6;
    const fits = below + box.offsetHeight < innerHeight - 8;
    // Held by the edge nearest the button, so it can grow without covering it.
    box.style.top = fits ? `${below}px` : "auto";
    box.style.bottom = fits ? "auto" : `${innerHeight - from.top + 6}px`;
    box.style.left = `${Math.max(Math.min(from.right - box.offsetWidth, innerWidth - box.offsetWidth - 8), 8)}px`;
  };
  const close = () => panel.current?.hidePopover();

  return (
    <>
      <Button ref={button} size="icon" aria-label={label} title={label} aria-expanded={open} disabled={disabled} className={className} onClick={() => panel.current!.togglePopover()}>{icon}</Button>
      <div
        ref={panel}
        popover="auto"
        className={`fixed inset-auto m-0 max-h-[70vh] overflow-y-auto rounded-md border border-line bg-field p-1.5 text-text shadow-xl shadow-black/25 ${panelClass}`}
        onToggle={(e) => {
          const now = e.newState === "open";
          setOpen(now);
          if (now) requestAnimationFrame(place);
        }}
      >
        {open && children(close)}
      </div>
    </>
  );
}
