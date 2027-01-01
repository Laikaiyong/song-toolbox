import traditional from "../i18n/zh-Hant.json";
import simplified from "../i18n/zh-Hans.json";

/** The English words are the keys, so a text without a translation does not compile. */
export type Text = keyof typeof simplified;
type Words = Record<string, string>;

export const LANGUAGES = { en: "English", "zh-Hans": "简体中文", "zh-Hant": "繁體中文" } as const;
export type Language = keyof typeof LANGUAGES;
const WORDS: Record<Language, Words> = { en: {}, "zh-Hans": simplified, "zh-Hant": traditional };

function fromSystem(): Language {
  for (const tag of navigator.languages) {
    const place = new Intl.Locale(tag).maximize();
    if (place.language === "zh" || place.language === "yue") return place.script === "Hant" ? "zh-Hant" : "zh-Hans";
    if (place.language === "en") return "en";
  }
  return "en";
}

const saved = localStorage.getItem("language");
export const chosen = saved && saved in LANGUAGES ? (saved as Language) : "";
export const language: Language = chosen || fromSystem();
document.documentElement.lang = language;
const words = WORDS[language];

/** Texts are read once when the page opens, so a change loads it again. */
export function setLanguage(next: Language | "") {
  if (next) localStorage.setItem("language", next);
  else localStorage.removeItem("language");
  location.reload();
}

const fill = (text: string, values: unknown[]) => text.replace(/\{(\d)\}/g, (_, i) => String(values[Number(i)] ?? ""));
export const t = (text: Text, ...values: unknown[]) => fill(words[text] ?? text, values);

/** "1 song" or "2 songs". Chinese has one form for both. */
export const count = (n: number, one: Text, many: Text) => t(n === 1 ? one : many, n.toLocaleString());

const shapes = Object.keys(words)
  .filter((text) => text.includes("{0}"))
  .map((text) => ({ text, shape: new RegExp(`^${text.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.+?)")}$`, "s") }));

/** A message from the engine, which always writes English. */
export function fromEngine(message: string): string {
  if (words[message]) return words[message];
  for (const { text, shape } of shapes) {
    const found = shape.exec(message);
    if (found) return fill(words[text]!, found.slice(1));
  }
  return message;
}
