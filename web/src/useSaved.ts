import { useState } from "react";

export function useSaved(key: string, initial: string) {
  const [value, setValue] = useState(() => localStorage.getItem(key) ?? initial);
  return [value, (next: string) => { localStorage.setItem(key, next); setValue(next); }] as const;
}
